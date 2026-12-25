const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
(async () => {
  const engine=process.argv[2] || 'chromium';
  const b = await (engine==='chromium' ? chromium.launch({channel:engine}) : require('playwright')[engine].launch());
  try {
    const p = await b.newPage({reducedMotion:'reduce'});
    await p.setContent(`<html lang="en"><style>p{font:24px/1.5 Georgia;margin:10px}</style>
      <article><p>1. <strong>Really</strong>?</p><p>Yes, it <i>works</i>.</p>
      <p>She asked, “Why?!”</p><p>Wait… (done).</p><p>Price 3.14.</p>
      <p>Another sentence! Now what?</p></article></html>`);
    for (const f of ['article.js','highlights.js']) {
      const code=fs.readFileSync(path.resolve(__dirname,'../extension',f),'utf8');
      await p.addScriptTag({content:code.replace("mode:'closed'","mode:'open'")});
    }
    const result = await p.evaluate(async()=>{
      const a = LectorArticle.build(document.querySelector('article'));
      const ink = createLectorInk();
      const labels=[];
      for (const [i,c] of a.chunks.entries()) {
        for (const [j,pair] of c.tokens.entries()) {
          const word = a.range(c,...pair);
          labels.push(word.toString());
          ink.show(a.range(c),word,lectorPalettes[0].slice(1));
          await new Promise(requestAnimationFrame);
          const box = document.querySelector('lector-ink').shadowRoot.lastElementChild.getBoundingClientRect();
          const bound = word.getBoundingClientRect();
          if (box.right < bound.right || box.left > bound.left) throw Error('Clipped '+word);
          const hit = a.hit(bound.right-1,bound.top+bound.height/2);
          if (!hit || hit[0]!==i || hit[1]!==j) throw Error('Incorrect click target '+word);
        }
      }
      return labels;
    });
    console.log(result);
    assert.deepEqual(result,['1.','Really?','Yes,','it','works.','She','asked,','Why?!”','Wait…','done).','Price','3.14.','Another','sentence!','Now','what?']);
    const phrases=await p.evaluate(()=>{
      const root=document.querySelector('article');
      root.innerHTML='<p>Come <i>on</i>, we must go on. Go, on the other hand, is a verb.</p>'+
        '<p>'+'before '.repeat(50)+'then come on and '+'after '.repeat(23)+'.</p>'+
        '<p>'+'word '.repeat(28)+'hello, '+'word '.repeat(24)+'go on.</p>';
      const a=LectorArticle.build(root);
      return a.chunks.map(c=>c.groups.flatMap(([l,r],i)=>l===i?[a.range(c,c.tokens[l][0],c.tokens[r][1]).toString()]:[]));
    });
    assert.deepEqual(phrases,[['Come on,','go on.'],[],[],['come on'],['go on.']]);
    console.log('Verb pairs stay together across inline tags and speech boundaries');
  } finally {await b.close()}
})();
