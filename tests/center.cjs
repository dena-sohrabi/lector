const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'lector-center-'));
const extension=path.join(temp,'extension');
fs.cpSync(path.resolve(__dirname,'../extension'),extension,{recursive:true});
for (const name of ['panel.js','highlights.js']) {
  const file=path.join(extension,name);
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace("mode:'closed'","mode:'open'"));
}
// Drive the real player and scroll code with deterministic narration boundaries.
const worker=path.join(extension,'speech.js');
fs.writeFileSync(worker,fs.readFileSync(worker,'utf8').replace('    narrate(item,msg);',
  "    route(item,'start');globalThis.advance=at=>route(item,'word',at);"));
(async()=>{
 const ctx=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,
   viewport:{width:1080,height:760},args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--mute-audio']});
 try {
   const errors=[];
   ctx.on('weberror',e=>errors.push(e.error()));
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
   await sw.evaluate(()=>chrome.storage.local.set({preload:false}));
   const p=ctx.pages()[0], ui=id=>p.locator('lector-player #'+id);
   let pane=false;
   await ctx.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:`<!doctype html>
     <style>body{margin:0} main{position:relative;${pane?'height:420px;overflow:auto;top:80px':''}}
     article{font:22px/36px Georgia;width:440px;margin-left:60px;padding:0 0 120px}p{margin:0 0 16px}</style>
     <main><article>${'<p>Each word should stay on its own line until the narrator reaches the next one and then the page scrolls to follow the words that come after it.</p>'.repeat(30)}</article></main>`})
     :r.abort());
   const centered=async()=>p.waitForFunction(pane=>{
     const mark=document.querySelector('lector-ink')?.shadowRoot.lastElementChild;
     if(!mark)return false;
     const b=mark.getBoundingClientRect(), main=document.querySelector('main').getBoundingClientRect();
     const mid=pane?main.top+main.height/2:innerHeight/2;
     return Math.abs((b.top+b.bottom)/2-mid)<2;
   },pane,{timeout:2500});
   const offset=()=>p.evaluate(nested=>nested?document.querySelector('main').scrollTop:scrollY,pane);
   const seek=value=>ui('seek').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('change'))},value);
   for(const nested of [false,true]) {
     pane=nested;
     await sw.evaluate(()=>chrome.storage.local.remove(['centerLine','follow']));
     await p.emulateMedia({reducedMotion:pane?'reduce':'no-preference'});
     await p.goto('https://example.test/'+(pane?'pane':'page'));
     await ui('listen').click();
     await ui('settings').click();
     assert.equal(await ui('centerLine').isChecked(),false);
     assert.equal(await offset(),0);
     await ui('centerLine').check();
     await ui('settings').click();
     const paragraph=await p.locator("article p").first().innerText();
     await seek(paragraph.split(" ").length*10);
     await centered();
     const start=await offset();
     assert(start>0);
     await sw.evaluate(()=>advance(7));await p.waitForTimeout(100);
     assert.equal(await offset(),start);
     await sw.evaluate(()=>advance(96));await centered();
     await p.waitForTimeout(400);await centered();
     assert((await offset())>start);
     await p.mouse.move(180,240);await p.mouse.wheel(0,160);
     await p.waitForTimeout(150);assert((await offset())>start+100);
     await centered();
     await p.reload();await ui('listen').click();await centered();
     await ui('settings').click();
     assert(await ui('centerLine').isChecked());
     await ui('follow').uncheck();
     assert(!await ui('centerLine').isChecked());
     const held=await offset();await seek(160);await p.waitForTimeout(350);
     assert.equal(await offset(),held);
     await ui('centerLine').check();assert(await ui('follow').isChecked());
     await centered();
     await seek(0);
     await p.waitForFunction(pane=>(pane?document.querySelector('main').scrollTop:scrollY)===0,pane,{timeout:2500});
     await seek(+await ui('seek').getAttribute('max'));
     await p.waitForFunction(pane=>{
       const el=pane?document.querySelector('main'):document.scrollingElement;
       return Math.abs(el.scrollHeight-el.clientHeight-el.scrollTop)<2;
     },pane,{timeout:2500});
     await ui('centerLine').uncheck();await p.reload();await ui('listen').click();await ui('settings').click();
     assert(!await ui('centerLine').isChecked());
     console.log(pane?'nested pane':'full page','centering, manual scroll, boundaries, follow and persistence passed');
   }
   assert.deepEqual(errors,[]);
 }finally{await ctx.close();fs.rmSync(temp,{recursive:true,force:true})}
})();
