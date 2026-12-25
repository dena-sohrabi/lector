// Drive the real reader with fixed alignment links and word timestamps.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'lector-bilingual-'));
const extension=path.join(temp,'extension');
fs.cpSync(path.resolve(__dirname,'../extension'),extension,{recursive:true});
const edit=(file,find,replace)=>{
  const p=path.join(extension,file);
  fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(find,replace));
};
edit('panel.js',"mode:'closed'","mode:'open'");
edit('highlights.js','passage=sentence; activeWord=word;', 'layer.dataset.word=word?.toString()||"";layer.dataset.sentence=sentence.toString(); passage=sentence; activeWord=word;');
edit('speech.js','    narrate(item,msg);',
  "    globalThis.spoken=[msg.voice,msg.text];globalThis.advance=at=>route(item,'word',at);route(item,'start');");
edit('languages.js',/    localTranslate\(.+/,[
  "    const respond=()=>done({lines:msg.lines.map(s=>'زود باش، باید ادامه بدهیم.'),",
  "      links:msg.lines.map(()=>({forward:[0,1,2,2,3,3],backward:[0,1,3,5,5]}))});",
  "    if(globalThis.started)globalThis.deliver=respond;else respond();",
  "    globalThis.started=true;"
].join('\n'));
(async()=>{
 const ctx=await chromium.launchPersistentContext(path.join(temp,'profile'),{channel:'chromium',headless:true,
   args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--mute-audio']});
 try {
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
   await sw.evaluate(()=>chrome.storage.local.set({preload:false,showTranslationButton:true}));
   const p=ctx.pages()[0], ui=id=>p.locator('lector-player #'+id);
   const phrase='Come on, we must go on.';
   await ctx.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',
      body:'<html lang="en"><title>'+phrase+'</title><article>'+('<p>'+phrase+'</p>').repeat(17)+'</article></html>'}):r.abort());
   await p.goto('https://example.test/reader');
   await ui('quickTranslate').click();
   await ui('languageMenu').locator('[data-code="fa"]').click();
   await ui('translationText').waitFor();
   assert(await ui('transMore').isVisible());
   assert.equal(await ui('translationText').evaluate(n=>n.scrollHeight===n.clientHeight),true);
   assert.equal(await ui('readIn').count(),0);
   await ui('toggle').click();
   await p.waitForTimeout(150);
   const [voice,spoken]=await sw.evaluate(()=>globalThis.spoken);
   assert.match(voice,/^[ab][fm]_/);
   assert.equal(spoken,phrase);
   const ink=p.locator('lector-ink');
   for(const [at,expected] of [[0,'Come on'],[5,'Come on'],[9,'we'],[12,'must'],[17,'go on.'],[20,'go on.']]) {
     await sw.evaluate(at=>globalThis.advance(at),at);
     await p.waitForFunction(text=>document.querySelector('lector-ink')?.dataset.word===text,expected,{timeout:3000});
     assert.equal(await ink.getAttribute('data-sentence'),phrase);
     assert.equal(await ink.getAttribute('data-word'),expected);
     assert.equal(await ui('translationText').locator('.line.active').textContent(),'زود باش، باید ادامه بدهیم.');
     assert.equal(await ui('translationText').locator('.word.active').count(),0);
   }
   await sw.evaluate(()=>globalThis.deliver());
   await ui('translationText').locator('.line.fresh').first().waitFor();
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   await ui('translate').click();
   await ui('translation').waitFor({state:'hidden'});
   assert(await ui('card').isVisible());
   assert.equal(await ink.getAttribute('data-word'),'go on.');
   await ui('translate').click();
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   assert.equal(await ink.getAttribute('data-word'),'go on.');
   await ui('settings').click();
   assert(await ui('wordColor').isVisible());
   await ui('settings').click();
   await ui('next').click();
   assert.equal(await ui('translationText').locator('.line.active').getAttribute('data-index'),'1');
   assert.equal(await ink.getAttribute('data-word'),'Come on');
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   console.log('English cursor, translated sentence, phrase grouping, panel toggle, colors and next sentence passed');
 } finally {await ctx.close();fs.rmSync(temp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
