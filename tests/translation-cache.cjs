const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'lector-cache-'));
const extension=path.join(temp,'extension');
fs.cpSync(path.resolve(__dirname,'../extension'),extension,{recursive:true});
const edit=(file,find,replace)=>{
  const p=path.join(extension,file);
  fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(find,replace));
};
edit('panel.js',"mode:'closed'","mode:'open'");
edit('languages.js',"const localTranslate=localChannel('translate');",`
globalThis.requests=[];
function localTranslate(payload,respond){
  requests.push(...payload.lines);
  const lines=payload.lines.map(s=>payload.lang+' traduction '+s.split(' ')[0]);
  const reply={lines,quality:'standard',links:lines.map(()=>({backward:[0,2,4]}))};
  if(globalThis.delay) globalThis.deliver=()=>respond(reply);
  else respond(reply);
}`);
edit('languages.js','sender.tab && !sender.tab.incognito','sender.tab && !globalThis.privateTab && !sender.tab.incognito');
(async()=>{
 const ctx=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,
   args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--mute-audio']});
 try {
   const errors=[];
   ctx.on('weberror',e=>errors.push(e.error()));
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
   await sw.evaluate(()=>chrome.storage.local.set({preload:false}));
   const p=ctx.pages()[0], ui=id=>p.locator('lector-player #'+id);
   p.setDefaultTimeout(7500);
   let sentence='Martha took a basket from the stack near the door.';
   await ctx.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',
      body:'<html lang="en"><title>Shopping</title><article><p>Stores have changed greatly over the last century. '+sentence+'</p><p>People used to tell a clerk what they wanted. Then someone would gather the items while they waited.</p><p>Shopping became simpler when customers could pick their own items and pay for them at the end of the aisle.</p></article></html>'}):r.abort());
   const requests=()=>sw.evaluate(()=>globalThis.requests.splice(0));
   async function load(lang='es',slug='article',wait=true) {
     await p.goto('https://lector.test/'+slug);
     await ui('quickTranslate').click();
     await ui('languageMenu').locator('[data-code='+lang+']').click();
     if(!wait) return;
     await ui('translationText').waitFor();
     await ui('transMore').waitFor({state:'hidden'});
     assert.equal(await ui('translationText').locator('.line:empty').count(),0);
     assert.equal(await ui('translationText').locator('.line.active').count(),1);
     assert.equal(await ui('translationText').locator('.line .word').nth(1).getAttribute('data-token'),'2');
     return ui('translationText').textContent();
   }
   await load();
   const all=await requests();
   assert.equal(all.length,6);
   const cached=await load('es','article?utm_source=demo');
   assert.deepEqual(await requests(),[]);
   assert(cached.includes('Martha'));
   sentence='Rose took a basket from the stack near the door.';
   const revised=await load();
   assert(revised.includes('Rose') && !revised.includes('Martha'));
   assert.deepEqual(await requests(),[sentence]);
   await load('fr');
   assert.equal((await requests()).length,6);
   await load('es','other');
   assert.equal((await requests()).length,6);
   console.log('Reload, click mapping, edited passage, language and URL isolation passed');
   await sw.evaluate(()=>globalThis.privateTab=true);
   await load();
   assert.equal((await requests()).length,6);
   await load('es','private');
   await requests();
   await sw.evaluate(()=>globalThis.privateTab=false);
   await load('es','private');
   assert.equal((await requests()).length,6);
   await load();
   assert.deepEqual(await requests(),[]);
   await ui('settings').click();
   await ui('saveTranslations').uncheck();
   await p.waitForTimeout(100);
   await load();
   assert.equal((await requests()).length,6);
   await ui('settings').click();
   await ui('saveTranslations').check();
   await load();
   assert.equal((await requests()).length,6);
   await load();
   assert.deepEqual(await requests(),[]);
   console.log('Private tab bypass, clearing, disabling and re-enabling passed');
   await sw.evaluate(()=>globalThis.delay=true);
   await load('de','article',false);
   for(let i=0;i<60 && !(await sw.evaluate(()=>!!globalThis.deliver));i++) await p.waitForTimeout(50);
   await sw.evaluate(async()=>{
     await chrome.storage.local.set({saveTranslations:false});
     await new Promise(resolve=>setTimeout(resolve,80));
     await chrome.storage.local.set({saveTranslations:true});
     globalThis.delay=false;
     await globalThis.deliver();
   });
   await ui('translationText').waitFor();
   await ui('transMore').waitFor({state:'hidden'});
   await requests();
   await load('de');
   const missing=await requests();
   assert.deepEqual(missing,['Shopping',all[1],sentence]);
   assert.deepEqual(errors,[]);
   console.log('Stale writes blocked when clearing during a translation, partial article resumed');
 } finally {await ctx.close();fs.rmSync(temp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
