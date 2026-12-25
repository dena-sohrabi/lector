// Integration test with the installed native helper and a disposable Chromium profile.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const helper=path.join(process.env.LECTOR_LANGUAGES||path.join(require('node:os').homedir(),'Library/Application Support/Lector/Languages'),'lector-languages');
assert(fs.existsSync(helper),'Install the Lector language helper first');
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'lector-language-'));
const extension=path.join(temp,'extension'),profile=path.join(temp,'profile');
fs.cpSync(path.resolve(__dirname,'../extension'),extension,{recursive:true});
const worker=path.join(extension,'languages.js');
fs.writeFileSync(worker,fs.readFileSync(worker,'utf8').replace('    localTranslate({lang:',"    if(globalThis.offline){globalThis.calls++;done({error:'offline'});return true}\n    localTranslate({lang:"));
const panel=path.join(extension,'panel.js');
fs.writeFileSync(panel,fs.readFileSync(panel,'utf8').replace("mode:'closed'","mode:'open'"));
const id=require('node:crypto').createHash('sha256').update(fs.realpathSync(extension)).digest('hex').slice(0,32).replace(/./g,x=>String.fromCharCode(97+parseInt(x,16)));
const directory=path.join(profile,'NativeMessagingHosts');
fs.mkdirSync(directory,{recursive:true});
const name='org.lector.languages';
fs.writeFileSync(path.join(directory,name+'.json'),JSON.stringify({
  name,description:'Lector test',path:helper,type:'stdio',allowed_origins:['chrome-extension://'+id+'/']
}));
const sample='<html lang="en"><title>The last ferry</title><article><p>The last ferry left the harbor before sunset. We stayed on the beach for a few minutes, watching the birds flying high above the trees.</p><p>We went back to the house just before the rain started. My brother was already sitting at the kitchen table, reading the newspaper.</p><p>After the storm we waited until the last lights faded from the far side of the water, where the fishermen had been working all day to repair the boats that had broken loose during the night and drifted out to sea.</p></article></html>';
(async()=>{
 const ctx=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--mute-audio']});
 const p=ctx.pages()[0], ui=id=>p.locator('lector-player #'+id);
 try {
   const errors=[];
   ctx.on('weberror',e=>errors.push(e.error()));
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
   assert.equal(new URL(sw.url()).hostname,id);
   await sw.evaluate(()=>chrome.storage.local.set({showTranslationButton:true}));
   await ctx.route('**/*',r=>r.request().resourceType()==='document'?r.fulfill({contentType:'text/html',body:sample}):r.abort());
   await p.goto('https://example.test/translation');
   await ui('quickTranslate').click();
   for(const button of ['quickTranslate','translate']){
     assert.equal(await ui(button).textContent(),'');
     assert.equal(await ui(button).getAttribute('aria-label'),'Translate article');
   }
   const select=lang=>ui('languageMenu').locator('[data-code="'+lang+'"]').click();
   await select('fa');
   assert.equal(await ui('transLoading').innerText(),'');
   assert.equal(await ui('expandTranslation').count(),0);
   await ui('translationText').waitFor({timeout:90000});
   assert.equal(await ui('transMore').innerText(),'');
   assert.equal(await ui('transMore').locator('i').count(),3);
   assert(await ui('transMore').isVisible());
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   assert.equal(await ui('translationText').locator('.line.active').count(),1);
   const fonts=await p.evaluate(async()=>{await document.fonts.ready;return [...document.fonts].filter(f=>f.family.includes('Lector')).map(f=>[f.family,f.status])});
   console.log(fonts);
   assert.equal(fonts.filter(f=>f[1]==='loaded').length,2);
   assert.match(await ui('translationText').textContent(),/[آ-ی]/);
   console.log('Sample Persian heading',await ui('translationText').locator('h2').textContent());
   assert.equal(await ui('translationText').getAttribute('dir'),'rtl');
   const rect=await ui('translation').boundingBox(),card=await ui('card').boundingBox();
   assert(Math.abs(card.y-rect.y-rect.height-14)<1 && card.width===rect.width);
   assert(rect.height>450);
   if(process.env.LECTOR_EXPECT_PROSE) {
     await ui('transMore').waitFor({state:'hidden',timeout:90000});
     assert.equal(await ui('translationText').getAttribute('data-model'),'prose');
   } else {
     await ui('translationText').locator('p:last-of-type .line:last-child .word').first().waitFor({timeout:90000});
   }
   assert.equal(await ui('translationText').locator('p:last-of-type .line').count(),1);
   assert.equal(await ui('translationText').locator('.line:empty').count(),0);
   await p.mouse.move(20,20);
   await ui('translationText').locator('.line.fresh').first().waitFor({state:'detached'});
   if(process.env.LECTOR_PREVIEW) await p.screenshot({path:process.env.LECTOR_PREVIEW,clip:{x:885,y:0,width:395,height:720}});
   console.log('Icon, panel and Persian translation passed');
   // With the helper unavailable a second visit must still restore every passage.
   const translated=await ui('translationText').textContent();
   const model=await ui('translationText').getAttribute('data-model');
   await sw.evaluate(()=>{globalThis.calls=0;globalThis.offline=true});
   await p.reload();
   await ui('quickTranslate').click();
   await select('fa');
   await ui('translationText').waitFor({timeout:5000});
   await ui('transMore').waitFor({state:'hidden',timeout:5000});
   assert.equal(await ui('translationText').textContent(),translated);
   assert.equal(await ui('translationText').getAttribute('data-model'),model);
   assert.equal(await sw.evaluate(()=>globalThis.calls),0);
   await sw.evaluate(()=>{globalThis.offline=false});
   console.log('Full Persian article restored without the helper',model);
   assert.equal(await ui('readIn').count(),0);
   assert.equal(await ui('title').textContent(),'The last ferry');
   await ui('settings').click();
   assert.equal(await ui('voice').locator('option').count(),5);
   assert.match(await ui('voice').inputValue(),/^[ab][fm]_/);
   await ui('settings').click();
   await ui('toggle').click();
   await p.waitForFunction(()=>+document.querySelector('lector-player').shadowRoot.getElementById('seek').value>0,null,{timeout:30000});
   await ui('toggle').click();
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   const at=Number(await ui('translationText').locator('.line.active').getAttribute('data-index'));
   await ui('next').click();
   assert.equal(await ui('translationText').locator('.line.active').getAttribute('data-index'),String(at+1));
   await ui('translate').click();
   await ui('translation').waitFor({state:'hidden'});
   assert(await ui('card').isVisible() && await ui('translation').isHidden());
   await ui('translate').click();
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   assert.equal(await ui('translationText').locator('.line.active').count(),1);
   assert.equal(await ui('voice').locator('option').count(),5);
   assert.equal(await ui('readTranslation').count(),0);
   console.log('English narration with sentence highlighting and panel toggle passed');
   await ui('chooseLanguage').click();
   await select('es');
   await ui('translationText').waitFor({timeout:90000});
   await ui('transMore').waitFor({state:'hidden',timeout:90000});
   assert.match(await ui('translationText').textContent(),/puerto/i);
   assert.equal(await ui('translationText').getAttribute('dir'),'ltr');
   assert.equal(await ui('translationText').locator('.word.active').count(),0);
   assert.equal(await ui('translationText').locator('.line.active').count(),1);
   assert.equal(await ui('readIn').count(),0);
   await ui('close').click();
   assert(await ui('quickTranslate').isVisible());
   assert.deepEqual(errors,[]);
   console.log('Spanish, RTL reset and close passed');
 } catch(e) {
   if(await p.locator('lector-player').count()) console.error((await p.locator('lector-player').evaluate(el=>el.shadowRoot.getElementById('shell').innerText).catch(()=>'' )).slice(-600));
   throw e;
 } finally {await ctx.close();fs.rmSync(temp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
