const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict');
// Exercise a real offline voice, close Chromium and verify warm playback in a new process.
const {join} = require('node:path');
const temp = fs.mkdtempSync(join(require('node:os').tmpdir(),'lector-test-'));
const path=join(temp,'extension');
fs.cpSync(join(__dirname,'../extension'),path,{recursive:true});
const controller=path+'/speech.js';
fs.writeFileSync(controller,fs.readFileSync(controller,'utf8').replace('if(active!==item) return;', 'if(active!==item) return; if(type==="start") console.log("playing-now");'));
const panel=path+'/panel.js';
fs.writeFileSync(panel,fs.readFileSync(panel,'utf8').replace("mode:'closed'","mode:'open'"));
const data=join(temp,'profile');
let starts=[],ctx,p,sw,errors=[],url='https://example.test/article';
const ui=id=>p.locator('lector-player #'+id);
async function init() {
 ctx=await chromium.launchPersistentContext(data,{headless:true,channel:'chromium',viewport:{width:980,height:735},args:['--disable-extensions-except='+path,'--load-extension='+path,'--mute-audio']});
 ctx.on('console',m=>{if(m.text()==='playing-now') starts.push(Date.now())}); ctx.on('weberror',e=>{errors.push(e.error());console.log(e.error())});
 ctx.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED')&&!m.text().includes('insecure favicon'))console.log(m.text().slice(-180));});
 const sample = '<article><p>At six the whole street belongs to the baker. He props the door open with a bag of flour, and the smell of warm bread drifts up to the windows of the flats above.</p><p>For years I thought I got up early because I liked the quiet. Then the bakery closed for a week and I found myself sleeping until eight.</p></article>';
 await ctx.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html; charset=utf-8',body:sample}):r.abort());
 sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
}
const saved=()=>sw.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k])=>k.startsWith('position:')));
async function open(u=url, label='Resume'){
 p=await ctx.newPage();await p.goto(u); await p.locator('lector-player #label').filter({hasText:label}).waitFor({timeout:6000});
 console.log('opened',await ui('label').innerText());
 assert(await ui('card').isHidden());
 assert.equal(await p.locator('lector-ink').count(),0);
}
(async()=>{
try {
 await init();await open(url+'?utm_source=abc#start','Listen');
 await ui('listen').click();
 await p.waitForFunction(()=>Number(document.querySelector('lector-player').shadowRoot.querySelector('#seek').value)>=4,null,{timeout:85000});
 await ui('toggle').click();
 const at=+(await ui('seek').inputValue());
 console.log('actual narration paused',at,await saved());

 const storedClips=()=>sw.evaluate(async()=>new Promise((res,rej)=>{
  let o=indexedDB.open('lector-resume');o.onsuccess=()=>{let r=o.result.transaction('index').objectStore('index').getAll();r.onsuccess=()=>res(r.result.map(x=>x.bytes)); r.onerror=()=>rej(r.error)};
 }));
 // The first clip can play before the second is generated. Pausing should
 // continue preparing the next one without waiting for another click.
 for(let i=0;i<200 && (await storedClips()).length<2;i++) await p.waitForTimeout(200);
 console.log('cached bytes',await storedClips());
 assert((await storedClips()).length>=2);
 await p.close();await ctx.close();
 await init();await open();
 let n=starts.length,t=Date.now();
 await ui('listen').click();
 for(let i=0;i<80&&starts.length===n;i++)await p.waitForTimeout(50);
 assert(starts.length>n);
 console.log('actual playback after restart (ms)',starts[n]-t);
 assert(starts[n]-t<3500);
 assert(+(await ui('seek').inputValue())>=at);
 await ui('toggle').click();await ui('settings').click();await ui('quickResume').uncheck();
 await p.waitForTimeout(1000);
 assert.deepEqual(await storedClips(),[]);
 console.log('opt-out clears cache. PASSED');
 assert.deepEqual(errors,[]);
}finally{await ctx?.close();fs.rmSync(temp,{recursive:true,force:true})}})();
