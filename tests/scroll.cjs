const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
(async () => {
  const engine=process.argv[2] || 'chromium';
  const b = await (engine==='chromium' ? chromium.launch({channel:engine}) : require('playwright')[engine].launch());
  try {
    const p = await b.newPage({viewport:{width:960,height:680}});
    for (const nested of [false,true]) {
      await p.goto('about:blank');
      await p.setContent(`<style>body{margin:0}article{font:24px/1.6 Georgia;padding:300px 60px 1600px}
        main{${nested?'height:550px;position:relative;overflow:auto;':''}}</style>
        <main><article>Keep the <span>highlight</span> together with the text.</article></main>`);
      await p.addScriptTag({content:fs.readFileSync(path.resolve(__dirname,'../extension/highlights.js'),'utf8').replace("mode:'closed'","mode:'open'")});
      const result = await p.evaluate(async nested=>{
        const text = document.querySelector('span').firstChild;
        const phrase = new Range(), word = new Range();
        phrase.selectNodeContents(document.querySelector('article'));
        word.selectNodeContents(text);
        const ink = createLectorInk();
        ink.show(phrase,word,lectorPalettes[2].slice(1));
        const frame = () => new Promise(requestAnimationFrame);
        await frame();
        const layer = document.querySelector('lector-ink');
        const box = layer.shadowRoot.lastElementChild;
        const scroller = nested ? document.querySelector('main') : window;
        let delta=0, baseline, replaced=false;
        for (let i=0;i<80;i++) {
          scroller.scrollTo(0,(i*53)%610);
          // Check synchronously, before a scroll listener has a chance to repaint.
          const diff=box.getBoundingClientRect().top-word.getBoundingClientRect().top;
          baseline ??= diff;
          delta = Math.max(delta,Math.abs(diff-baseline));
          await frame();
          if (box!==layer.shadowRoot.lastElementChild) replaced=true;
        }
        ink.clear();
        return {nested,delta,replaced};
      },nested);
      console.log(result);
      assert(result.delta<0.5 && !result.replaced);
    }
  } finally { await b.close(); }
})();
