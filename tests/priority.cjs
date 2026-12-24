const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
let on,queue=[],starts=0,live,requests=[];
const context=vm.createContext({
  Worker:class {
    postMessage(data){
      requests.push(data.text);
      queue.push(()=>this.onmessage({data:{...data,audio:new Float32Array(24000*5),times:[{at:0,time:.2}]}}));
    }
    terminate(){}
  },
  chrome:{runtime:{onMessage:{addListener:fn=>on=fn},sendMessage:async()=>{}}},
  Blob,URL,console,queueMicrotask,
  Audio:class {
    play(){live=this;starts++;this.onplaying();return Promise.resolve()}
    pause(){this.paused=true}
  },
  setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){}
});
vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../extension/studio.js'),'utf8').replace('})();', 'globalThis.cache=cache; })();'),context);
const send=options=>on({to:'studio',voice:'af_heart',job:'one',owner:'doc',tabId:12,index:0,
  lines:Array.from({length:41},(_,i)=>'Sentence '+i),rate:1,offset:0,...options},{},()=>{});
function drain() { for (let i=0;queue.length;i++){assert(i<60);queue.shift()();} }
send({preview:true,lines:['Sentence 0','Sentence 1']});
assert.equal(starts,0);
send({quick:true}); // User pressed Play before synthesis finished.
queue.shift()();
assert.equal(starts,1);
assert.deepEqual(requests,['Sentence 0','Sentence 1']);
const playing=live;
send({owner:'next',tabId:13,preview:true,lines:['Another article','Another sentence']});
drain();
assert.equal(live,playing);
assert.equal(starts,1);
assert(!live.paused);
assert(requests.indexOf('Another article')>=4);
assert.equal(vm.runInContext('cache.size',context),13);
live.currentTime=2.63;
send({stop:true,retain:true,job:'one'});
setImmediate(()=>{
  drain();
  assert.equal(vm.runInContext('cache.size',context),24);
  send({resume:true,job:'two'});
  assert.equal(live.currentTime,2.63);
  assert.equal(starts,2);
  send({owner:'next',tabId:13,job:'three',lines:['Another article','Another sentence']});
  assert.equal(starts,3);
  assert.equal(requests.filter(t=>t==='Another article').length,1);
  assert.equal(queue.length,0);
  send({removed:13});
  assert.equal(vm.runInContext('cache.size',context),0);
  console.log('Early Play, playback priority, paused reserve and tab switch passed');
});
