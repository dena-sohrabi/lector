const {chromium}=require('playwright');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'lector-opening-'));
const extension=path.join(temp,'extension');
fs.cpSync(path.resolve(__dirname,'../extension'),extension,{recursive:true});
function expose(file,needle,code) {
  const name=path.join(extension,file), src=fs.readFileSync(name,'utf8');
  assert(src.includes(needle));
  fs.writeFileSync(name,src.replace(needle,code));
}
expose('panel.js',"mode:'closed'","mode:'open'");
expose('speech.js','if(active!==item) return;',`if(active!==item) return;
  if (type==='start') console.log('audio-start');`);
expose('speech.js',"importScripts('clips.js');",`importScripts('clips.js');
chrome.runtime.onMessage.addListener(m=>{if(m.test) console.log(m.test)});`);
expose('studio.js','  const job=preview=',"  chrome.runtime.sendMessage({test:'prepare '+msg.voice+' '+msg.lines[0]});\n  const job=preview=");
expose('studio.js','  const clip=job.clips.get(keyOf(job.voice,text));',`  const clip=job.clips.get(keyOf(job.voice,text));
    if (clip && !job.reported) {job.reported=true; chrome.runtime.sendMessage({test:'first-ready'});}`);
expose('studio.js','  engine.postMessage({voice,key,text,',`  chrome.runtime.sendMessage({test:'render '+text});
  engine.postMessage({voice,key,text,`);
const sample='<article><p>At six the whole street belongs to the baker. He props the door open with a bag of flour, and the smell of warm bread drifts up to the windows of the flats above.</p><p>For years I thought I got up early because I liked the quiet. Then the bakery closed for a week and I found myself sleeping until eight.</p></article>';
(async()=>{
 const ctx=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--mute-audio']});
 try {
   const events=[],errors=[],t0=Date.now();
   ctx.on('weberror',e=>errors.push(e.error()));
   ctx.on('console',m=>{if(/^(audio-start|prepare |first-ready|render )/.test(m.text())) {
     const t=Date.now(); events.push({t,text:m.text()});console.log(t-t0,m.text().slice(0,55));
   }});
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
   await sw.evaluate(()=>chrome.storage.local.set({narrator:'bf_emma'}));
   await ctx.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:sample}):r.abort());
   const p=ctx.pages()[0], ui=id=>p.locator('lector-player #'+id);
   async function waitFor(text,n=0,limit=60000) {
     const end=Date.now()+limit;
     while(Date.now()<end) {
       const match=events.slice(n).find(e=>e.text.startsWith(text));
       if(match) return match.t;
       await p.waitForTimeout(35);
     }
     throw Error('Timed out waiting for '+text);
   }
   await p.goto('https://example.test/essay');
   await waitFor('prepare bf_emma At six');
   await waitFor('first-ready');
   await p.waitForTimeout(Number(process.env.HOLD_MS || 200));
   assert(!events.some(e=>e.text==='audio-start'));
   assert.equal(await p.locator('lector-ink').count(),0);
   assert.equal(await p.evaluate(()=>scrollY),0);
   assert(await ui('card').isHidden());
   assert.deepEqual(await sw.evaluate(()=>chrome.storage.local.get(null)),{narrator:'bf_emma'});
   assert.equal(await sw.evaluate(async()=> (await indexedDB.databases()).length),0);
   await ui('listen').evaluate(button=>button.addEventListener('click',()=>window.clickedAt=Date.now(),{once:true}));
   await ui('listen').click();
   const t=await p.evaluate(()=>window.clickedAt);
   const latency=await waitFor('audio-start',0,4000)-t;
   console.log('Prepared click to audio (ms)',latency);
   assert(latency<2000);
   assert.equal(events.filter(e=>e.text.startsWith('render At six')).length,1);
   await ui('seek').evaluate(e=>{e.value=13;e.dispatchEvent(new Event('change'))});
   await ui('toggle').click();
   await p.waitForTimeout(300);
   let n=events.length;
   await p.reload();
   await waitFor('prepare bf_emma He props',n);
   await waitFor('first-ready',n);
   assert(!events.slice(n).some(e=>e.text==='audio-start'));
   await ui('listen').click();
   await waitFor('audio-start',n,4000);
   assert(+(await ui('seek').inputValue())>=13);
   await ui('toggle').click();
   await ui('settings').click();
   await ui('preload').uncheck();
   await p.waitForTimeout(150);
   n=events.length;
   await p.goto('https://example.test/other');
   await ui('listen').waitFor();
   await p.waitForTimeout(600);
   assert(!events.slice(n).some(e=>e.text.startsWith('prepare ')));
   assert.deepEqual(errors,[]);
   console.log('Opening, silent preparation, resume, opt-out PASSED');
 } finally {await ctx.close();fs.rmSync(temp,{recursive:true,force:true})}
})();
