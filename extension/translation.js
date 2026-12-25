// Translation stays in the reader's closed shadow tree. No page HTML is copied.
function createLectorTranslation(ui, controller) {
  const api=globalThis.browser ?? chrome;
  const langs={
    fa:['Persian','فارسی','آ'], es:['Spanish','Español','ñ'], ar:['Arabic','العربية','ع'],
    fr:['French','Français','é'], de:['German','Deutsch','ß']
  };
  const make=(tag,parent,id,text)=>{
    const node=document.createElement(tag);
    if(id) { node.id=id; ui[id]=node; }
    if(text) node.textContent=text;
    parent.append(node);
    return node;
  };
  const svg=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const languageIcon=svg('M2 5h12M8 2v3M5 8c1 3 3.5 6 6 7.5M12 5c-.8 5-4 9-9.5 12M12 21l5-12 5 12m-8.5-3.5h7');
  const label=(el,text)=>{el.title=text; el.setAttribute('aria-label',text)};
  const button=(parent,id,name,icon)=>{
    const b=make('button',parent,id);
    b.type='button';
    label(b,name);
    if(icon) b.innerHTML=icon;
    return b;
  };
  const quick=button(ui.shell,'quickTranslate','Translate article',languageIcon);
  ui.listen.before(quick);
  const icon=button(ui.card,'translate','Translate article',languageIcon);
  icon.hidden=quick.hidden=true;
  ui.close.before(icon);
  const panel=make('section',ui.shell,'translation');
  panel.setAttribute('aria-label','Translation');
  panel.hidden=true;
  ui.card.before(panel);
  const head=make('div',panel,'transHead');
  const choose=button(head,'chooseLanguage','Choose translation language',languageIcon);
  const name=make('span',choose,'languageName','Choose language');
  choose.insertAdjacentHTML('beforeend',svg('M6 9l6 6 6-6'));
  const close=button(head,'closeTranslation','Close translation',svg('M6 6l12 12M18 6 6 18'));
  const list=make('div',panel,'languageMenu');
  choose.setAttribute('aria-controls',list.id);
  for(const [code,[english,native]] of Object.entries(langs)){
    const row=button(list,null,english);
    row.dataset.code=code;
    make('span',row,null,english);
    make('span',row,null,native).lang=code;
    row.onclick=()=>begin(code);
  }
  const body=make('div',panel,'transBody');
  const content=make('div',body,'translationText');
  const loading=make('div',body,'transLoading');
  const canvas=make('canvas',loading,'letters');
  canvas.width=680; canvas.height=312;
  canvas.setAttribute('aria-hidden','true');
  const more=make('div',content,'transMore');
  for(const el of [loading,more]) {
    el.setAttribute('role','status');
    el.setAttribute('aria-label','Translating');
  }
  for(let i=0;i<3;i++) make('i',more);
  const warning=make('div',panel,'translationWarning');
  warning.hidden=true;
  const retry=button(panel,'translationRetry','Retry translation');
  retry.textContent='Try again';
  const style=new CSSStyleSheet();
  style.replaceSync(`
    #shell{--reader-font:"Lector Allo","Lector Vazirmatn",-apple-system,sans-serif;font-family:var(--reader-font);font-optical-sizing:auto;display:flex;align-items:flex-end;justify-content:flex-end;gap:9px}
    #quickTranslate{width:44px;height:44px;box-shadow:0 6px 24px #19112c21,0 1px 5px #19112c15;color:var(--ink);background:white;border:1px solid var(--track)}
    #quickTranslate:hover,#translate[aria-expanded=true]{background:var(--soft)}
    #shell:has(#card:not([hidden])) #quickTranslate{display:none}
    #translate,#closeTranslation{width:28px;height:28px;border-radius:9px;color:var(--ink)}
    #closeTranslation{color:#716b7d}
    #translate svg{width:19px}
    #closeTranslation svg{width:17px}
    #translation{position:absolute;bottom:calc(100% + 14px);right:0;width:326px;max-width:calc(100vw - 32px);height:min(610px,var(--room));display:flex;flex-direction:column;background:linear-gradient(155deg,var(--wash),white 42%);border:1px solid var(--track);border-radius:21px;box-shadow:0 7px 26px #24143018,0 2px 6px #2414300d;isolation:isolate;overflow:hidden}
    #translation.below{top:calc(100% + 14px);bottom:auto}
    #translation.beside{top:var(--side-top);bottom:auto;right:calc(100% + 14px)}
    #translation.beside.after{left:calc(100% + 14px);right:auto}
    #shell.moving #translation{transition:none}
    #translation.menu{height:min(282px,var(--room))}
    #shell:has(#options:not([hidden])) #translation{display:none}
    #transHead{display:flex;align-items:center;gap:2px;padding:9px 11px 8px;flex-shrink:0}
    #chooseLanguage{width:auto;margin-right:auto;font-size:14px;letter-spacing:-.2px;font-weight:600;gap:8px;padding:0 9px;border-radius:11px}
    #chooseLanguage svg:first-child{width:19px;color:var(--accent)}
    #chooseLanguage svg:last-child{width:14px;color:#766f84}
    #languageMenu{margin:0 10px 12px;overflow:auto;overscroll-behavior:contain}
    #languageMenu button{border-radius:11px;width:100%;height:43px;justify-content:space-between;padding:0 12px;gap:10px}
    #languageMenu button span:last-child{color:#716b7d;font-size:13px;font-family:var(--reader-font)}
    #languageMenu button[aria-pressed=true]{background:var(--soft);font-weight:600}
    #languageMenu button[aria-pressed=true] span:first-child:after{content:' ✓';color:var(--accent)}
    #translation.menu #transBody,#translation.menu #transMore,#translation.menu #translationRetry{display:none}
    #transBody{min-height:0;flex:1;position:relative;margin:0 0 9px;overflow:hidden;border-radius:0 0 20px 20px}
    #translationText{height:100%;position:relative;overflow:auto;overscroll-behavior:contain;scrollbar-width:none;padding:7px 20px 23px;text-align:start;overflow-wrap:anywhere;mask-image:linear-gradient(transparent,black 6px,black calc(100% - 19px),transparent);font:16px/1.62 var(--reader-font)}
    #translationText[dir=rtl]{font:17px/1.94 var(--reader-font)}
    #translationText h2{font:600 22px/1.45 var(--reader-font);margin:0 0 10px;letter-spacing:normal}
    #translationText p{margin:0 0 .76em}
    #translationText p:not(:has(.word)){display:none}
    #translationText .line{cursor:pointer;border-radius:4px;box-decoration-break:clone;-webkit-box-decoration-break:clone;transition:background .16s}
    #translationText .line:hover{background:var(--soft)}
    #translationText .line.active{background:var(--sentence);box-shadow:2px 0 var(--sentence),-2px 0 var(--sentence)}
    #transLoading{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:8px;padding:0 12px 19px;color:var(--ink);text-align:center;font-size:13px;font-weight:500}
    #letters{width:min(270px,100%);height:auto;max-height:70%;object-fit:contain}
    #transMore{display:flex;align-items:center;justify-content:center;gap:4px;width:42px;height:24px;border-radius:14px;background:var(--soft);margin:3px 0 0}
    #transMore i{width:5px;height:5px;background:var(--accent);border-radius:50%}
    #translationWarning{font-size:11.5px;line-height:1.4;color:#70677c;padding:0 18px 12px;text-align:center}
    #translationRetry{width:auto;padding:0 14px;margin:0 auto 16px;background:var(--active);color:var(--ink);border-radius:14px}
    @media(prefers-reduced-motion:no-preference){
      #translation{transition:height .25s cubic-bezier(.2,.8,.2,1)}
      #translationText:not([hidden]){animation:translated .33s ease-out}
      #translationText .line.fresh .word{animation:wordReveal .34s ease-out backwards;animation-delay:var(--delay)}
      #transMore i{animation:pulseDot 1.15s ease-in-out infinite}
      #transMore i:nth-child(2){animation-delay:.14s}
      #transMore i:nth-child(3){animation-delay:.28s}
      @keyframes pulseDot{0%,60%,100%{opacity:.42;transform:none}30%{opacity:1;transform:translateY(-3px)}}
      @keyframes wordReveal{from{opacity:0;filter:blur(3px)}to{opacity:1;filter:none}}
      @keyframes translated{from{opacity:0;transform:translateY(6px);filter:blur(3px)}to{opacity:1;transform:none;filter:none}}
    }
  `);
  const tree=ui.shell.getRootNode();
  tree.adoptedStyleSheets=[...tree.adoptedStyleSheets,style];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const fonts=[];
  let fetchingFonts=false;
  async function loadFonts() {
    if(fetchingFonts || fonts.length) return;
    fetchingFonts=true;
    try {
      const data=await api.runtime.sendMessage({to:'readerFonts'});
      if(!data || !ui.host.isConnected) return;
      for(const [i,name] of ['Lector Allo','Lector Vazirmatn'].entries()) {
        const bytes=Uint8Array.from(atob(data[i]),c=>c.charCodeAt(0));
        const face=new FontFace(name,bytes,{weight:'100 900',display:'swap'});
        fonts.push(face);
        document.fonts.add(face);
        face.load().catch(()=>{});
      }
    } catch { /* The system fonts remain usable if the extension reloads. */ }
    finally { fetchingFonts=false; }
  }
  let frame;
  function animate(code) {
    cancelAnimationFrame(frame);
    canvas.hidden=false;
    const ctx=canvas.getContext('2d',{willReadFrequently:true}),start=performance.now();
    const dots=letter=>{
     ctx.clearRect(0,0,680,312);ctx.font='600 190px "Lector Allo", "Lector Vazirmatn", Georgia, Tahoma, serif';ctx.textAlign='center';ctx.textBaseline='alphabetic';
     const box=ctx.measureText(letter);ctx.fillStyle='#000';ctx.fillText(letter,340,156+(box.actualBoundingBoxAscent-box.actualBoundingBoxDescent)/2);
     const data=ctx.getImageData(0,0,680,312).data,points=[];
     for(let y=0;y<312;y+=3)for(let x=0;x<680;x+=3)if(data[(y*680+x)*4+3]>95)points.push([x,y]);
     return points.length?points:[[340,156]];
    };
    const source=dots('A'),dest=dots(langs[code][2]),r=Math.random;
    const particles=Array.from({length:2200},(_,i)=>[source[i%source.length],dest[Math.floor(r()*dest.length)],r(),r(),r(),r()]);
    const inks=['#641338','#9c2450','#c64676','#ed809a','#e8a467','#985787'];
    function draw(now){
     const f=reduced.matches ? .87 : ((now-start)%2450)/2450;ctx.clearRect(0,0,680,312);
     for(const [a,b,u,v,w,k] of particles){
      let x=Math.min(1,Math.max(0,(f-.09-.24*u)/.49));x=x*x*(3-2*x);
      const cloud=Math.sin(x*Math.PI),sweep=6.28*(v+f);
      const px=a[0]+(b[0]-a[0])*x+cloud*(460*(v-.5)+46*Math.sin(sweep));
      const py=a[1]+(b[1]-a[1])*x+cloud*(138*(w-.5)+53*Math.sin(10*v-7*f))+(Math.sin(8*f+3*u)*3);
      ctx.fillStyle=inks[Math.floor(k*(2+3.99*cloud))];ctx.globalAlpha=(.55+w*.45)*(1-.32*cloud)*Math.min(1,f*12,(1-f)*10);ctx.beginPath();ctx.arc(px,py,1.1+k*1.65,0,Math.PI*2);ctx.fill()
     }
     ctx.globalAlpha=1;if(!reduced.matches) frame=requestAnimationFrame(draw);
    }
    frame=requestAnimationFrame(draw);
  }

  let job, running=false, highlighted, hold=0, reveal;
  function fit() {
    const box=ui.host.getBoundingClientRect();
    const below=ui.floating.checked && innerHeight-box.bottom>box.top;
    let room=ui.floating.checked ? (below?innerHeight-box.bottom:box.top)-26 : innerHeight-box.height-70;
    // In a short landscape window a language row might not fit vertically.
    const right=document.documentElement.clientWidth-box.right;
    const beside=ui.floating.checked && room<155 && Math.max(box.left,right)>=352;
    panel.classList.toggle('below',below && !beside);
    panel.classList.toggle('beside',beside);
    panel.classList.toggle('after',beside && right>box.left);
    if(beside) {
      room=innerHeight-24;
      panel.style.setProperty('--side-top',(12-box.top)+'px');
    }
    panel.style.setProperty('--room',Math.max(0,room)+'px');
  }
  const resize=new ResizeObserver(fit);
  resize.observe(ui.card);
  const textSize=new ResizeObserver(()=>{
    if(ui.floating.checked && job && !panel.hidden && !content.hidden && ui.options.hidden)
      sync(controller.position().index,true);
  });
  textSize.observe(content);
  window.addEventListener('resize',fit);
  function menu(show) {
    panel.classList.toggle('menu',show);
    choose.setAttribute('aria-expanded',String(show));
    list.hidden=!show;
    for(const row of list.children) row.setAttribute('aria-pressed',String(row.dataset.code===job?.lang));
  }
  let motion, closing=false;
  function show(visible,animatePanel=false) {
    motion?.cancel();
    closing=false;
    const wasHidden=panel.hidden;
    if(visible) {
      loadFonts();
      panel.hidden=false;
    }
    icon.setAttribute('aria-expanded',String(visible));
    if(visible) {
      controller.bottom();
      if(!ui.options.hidden) ui.settings.click();
      fit();
    } else {
      cancelAnimationFrame(frame);
      clearTimeout(reveal);
    }
    if(!animatePanel || reduced.matches || wasHidden===!visible) {
      panel.hidden=!visible;
      return;
    }
    closing=!visible;
    const a=icon.getBoundingClientRect(),b=panel.getBoundingClientRect();
    const below=panel.classList.contains('below'), origin=below?'right top':'right bottom';
    const x=a.left+a.width/2-b.right,y=a.top+a.height/2-(below?b.top:b.bottom);
    const small={opacity:0,transform:'translate('+x+'px,'+y+'px) scale(.08,.04)',transformOrigin:origin};
    const full={opacity:1,transform:'none',transformOrigin:origin};
    motion=panel.animate(visible?[small,full]:[full,small],{
      duration:visible?320:220,easing:visible?'cubic-bezier(.18,.86,.27,1)':'cubic-bezier(.4,0,.7,.25)'});
    motion.onfinish=()=>{
      panel.hidden=!visible;
      closing=false;
      motion=null;
    };
  }
  function toggle() {
    if(icon.hidden) return;
    if(!panel.hidden && !closing) return hide();
    if(!controller.load()) return;
    if(job && job.article!==controller.article()) clear();
    menu(!job);
    show(true,true);
    if(job) {
      controller.mark();
      if(!job.error && content.hidden) animate(job.lang);
      render();
      pump();
    }
  }
  function hide() {
    show(false,true);
    if(job) controller.mark();
    if(job?.error) clear();
    icon.focus({preventScroll:true});
  }
  quick.onclick=async()=>{await controller.open(); if(!ui.card.hidden) toggle()};
  icon.onclick=toggle;
  close.onclick=hide;
  choose.onclick=()=>menu(list.hidden || !job);
  retry.onclick=()=>begin(job.lang);
  for(const event of ['wheel','touchmove']) content.addEventListener(event,()=>{hold=performance.now()+4500},{passive:true});
  function clear() {
    cancelAnimationFrame(frame);clearTimeout(reveal);
    job=highlighted=null;
    content.replaceChildren();
  }
  function begin(lang) {
    if(!controller.load()) return;
    clear();
    const article=controller.article();
    const title=controller.title().trim().slice(0,320);
    const include=!!title && article.chunks[0].text.trim()!==title;
    job={lang,article,lines:new Array(article.chunks.length),count:0,groups:[],
      title:include?title:null,created:performance.now()};
    name.textContent=langs[lang][0];
    menu(false);
    content.lang=lang;
    delete content.dataset.model;
    name.removeAttribute('title');
    content.dir=['fa','ar'].includes(lang)?'rtl':'ltr';
    content.scrollTop=0;hold=0;
    warning.hidden=true;
    loading.hidden=false;
    content.hidden=retry.hidden=more.hidden=true;
    if(include) job.heading=make('h2',content);
    let p;
    job.elements=article.chunks.map((chunk,i)=>{
      if(!i || chunk.parts!==article.chunks[i-1].parts) p=make('p',content);
      else p.append(' ');
      job.groups.push({text:chunk.text,index:i});
      const line=make('span',p);
      line.className='line';line.dataset.index=i;
      return line;
    });
    content.append(more);
    animate(lang);
    controller.mark();
    job.key=controller.cacheKey();
    if(job.key) restore(job);
    else pump();
  }
  // Stable per-passage keys allow a new bookmark or batch order on each visit.
  // Title and neighboring prose distinguish contextual Persian translations.
  function rowFor(j,i) {
    if(i<0) return [j.title,'heading'];
    const c=j.article.chunks[i];
    return [c.text,c.tokens,j.lang==='fa'?[j.title,j.groups[i-1]?.text,j.groups[i+1]?.text]:null];
  }
  function quality(j,value) {
    if(j.lang!=='fa') return;
    if(value==='standard') j.fallback=true;
    content.dataset.model=j.fallback?'standard':'prose';
    name.title=j.fallback?'Using the smaller local translator for some passages':'On this Mac · Qwen3.5';
  }
  async function restore(j) {
    j.restoring=true;
    try {
      const current=controller.position().index,n=j.groups.length;
      const order=Array.from({length:n},(_,i)=>(i+current)%n);
      if(j.title) order.unshift(-1);
      for(let start=0;start<order.length;start+=96) {
        const batch=order.slice(start,start+96);
        const saved=await api.runtime.sendMessage({to:'translationLookup',article:j.key,lang:j.lang,
          rows:batch.map(i=>rowFor(j,i))});
        if(job!==j || !saved?.length) break;
        for(const [k,i] of batch.entries()) {
          const item=saved[k];
          if(!item?.text?.trim()) continue;
          if(i<0) j.heading.textContent=item.text;
          else fill(j,i,item.text,item.links,true);
          quality(j,item.quality);
        }
        if(!start && j.lines[current]) {
          j.restored=true;
          render();
        }
      }
    } catch { /* Continue translating any missing passages. */ }
    finally {
      j.restoring=false;
      if(job===j) {render();pump()}
    }
  }
  function fill(j,i,text,links,restored=false) {
    const line=j.elements[i];
    // Word links are only for click-to-seek. The sentence is the visual unit.
    for(const [k,m] of [...text.matchAll(/\S+/gu)].entries()) {
      if(k) line.append(' ');
      const el=make('span',line,null,m[0]);
      el.className='word';
      el.style.setProperty('--delay',Math.min(450,k*19)+'ms');
      const token=links?.backward?.[k];
      if(Number.isInteger(token)) el.dataset.token=token;
    }
    j.lines[i]=true;
    if(!restored && !content.hidden && !reduced.matches) {
      line.classList.add('fresh');
      setTimeout(()=>line.classList.remove('fresh'),850);
    }
    j.count++;
  }
  function render() {
    if(!job || panel.hidden || closing) return;
    const current=controller.position();
    const j=job;
    const left=j.lines.length-j.count;
    more.hidden=!left || !!j.error;
    warning.hidden=!j.error || !j.count;
    warning.textContent=warning.hidden?'':'Local translation unavailable. Check the Lector language helper.';
    retry.hidden=!j.error;
    if(j.error && !j.count) {
      loading.hidden=true;
      more.hidden=true;
      content.hidden=false;
      content.replaceChildren();
      const msg=make('div',content,null,'The local language helper didn’t respond. Check its installation and try again.');
      msg.dir='ltr';msg.lang='en';msg.style.font='14px/1.5 -apple-system,sans-serif';
      cancelAnimationFrame(frame);return;
    }
    if(!j.lines[current.index] && !j.error && content.hidden) return;
    const delay=reduced.matches || j.error || j.restored?0:650-(performance.now()-j.created);
    if(delay>0) {
      clearTimeout(reveal);
      reveal=setTimeout(()=>{if(job===j) render()},delay+12);
      return;
    }
    cancelAnimationFrame(frame);
    const fresh=content.hidden;
    loading.hidden=true;
    content.hidden=false;
    sync(current.index,fresh);
  }
  // Start at the bookmark, then read ahead. Fill earlier passages afterwards.
  // Only one batch at a time per tab, even on rapid language changes.
  async function pump() {
    if(running) return;
    running=true;
    try {
      while(job && !job.restoring && !job.error && !panel.hidden && !closing &&
            (job.count<job.lines.length || (job.title && !job.heading.textContent))) {
        const j=job,n=j.groups.length,current=controller.position().index,batch=[];
        const start=current;
        const title=!!j.title && !j.heading.textContent;
        const max=j.count?4:2;
        for(let k=0;k<n && batch.length<max;k++) {
          const group=j.groups[(start+k)%n];
          if(j.lines[group.index]) continue;
          if(j.lang==='fa' && batch.length && (group.index!==batch.at(-1).index+1 ||
             batch.reduce((sum,g)=>sum+g.text.length,0)+group.text.length>480)) break;
          batch.push(group);
        }
        const lines=batch.map(g=>g.text);
        const firstGroup=batch[0]?.index ?? 0;
        const context=j.lang==='fa'?[
          j.title && 'Essay title: '+j.title,
          firstGroup>0 && 'Previous: '+j.groups[firstGroup-1].text,
          j.groups[firstGroup+batch.length] && 'Next: '+j.groups[firstGroup+batch.length].text
        ].filter(Boolean).join('\n').slice(0,720):'';
        const words=batch.map(({index})=>{
          const c=j.article.chunks[index];
          return c.tokens.map(([a,b])=>c.text.slice(a,b));
        });
        if(title) { lines.unshift(j.title);words.unshift([]); }
        const ask=async lines=>{
          const rows=j.key ? batch.map(g=>rowFor(j,g.index)) : undefined;
          if(title && rows) rows.unshift(rowFor(j,-1));
          const reply=await api.runtime.sendMessage({to:'translate',lang:j.lang,lines,words,context,article:j.key,rows});
          if(!reply?.lines || reply.lines.length!==lines.length || reply.lines.some(s=>!s?.trim()))
            throw Error('Translation failed');
          if(job===j) quality(j,reply.quality);
          return reply;
        };
        try {
          const result=await ask(lines);
          if(job!==j) continue;
          if(title) j.heading.textContent=result.lines[0];
          for(const [k,group] of batch.entries()) {
            const row=k+Number(title);
            fill(j,group.index,result.lines[row],result.links?.[row]);
          }
        } catch {
          if(job!==j) continue;
          j.error=true;
          render();
          break;
        }
        render();
      }
    } finally { running=false; }
  }
  function sync(index,force=false) {
    if(!job) return;
    const line=job.lines[index], current=job.elements[index];
    if(!current) return;
    const changed=current!==highlighted;
    if(changed) {
      if(highlighted) {
        const previous=job.article.chunks[+highlighted.dataset.index];
        for(let i=previous.sentenceFirst;i<=previous.sentenceLast;i++) job.elements[i].classList.remove('active');
      }
      highlighted=current;
      const chunk=job.article.chunks[index];
      for(let i=chunk.sentenceFirst;i<=chunk.sentenceLast;i++) job.elements[i].classList.add('active');
    }
    if(!line) { current.dataset.waiting='true'; return; }
    const ready=changed || force || current.dataset.waiting;
    if(!panel.hidden && !content.hidden && list.hidden && ready && performance.now()>hold) {
      delete current.dataset.waiting;
      const y=index===0?0:current.offsetTop-(content.clientHeight-current.offsetHeight)/2;
      content.scrollTo({top:Math.max(0,y),behavior:force || reduced.matches?'instant':'smooth'});
    }
  }
  content.onclick=e=>{
    const span=e.target.closest('.line');
    if(!span || !job || !getSelection()?.isCollapsed) return;
    const i=+span.dataset.index;
    hold=0;
    controller.jump(i,Number(e.target.dataset.token)||0);
  };
  function reset() { show(false);clear();menu(false); }
  return {sync,
    showButtons(visible) {
      icon.hidden=quick.hidden=!visible;
      if(!visible && (job || !panel.hidden)) {
        const refresh=!!job && !panel.hidden && !closing;
        reset();
        if(refresh) controller.mark();
      }
    },
    get reading(){return !!job && !panel.hidden && !closing},
    get shown(){return !panel.hidden},
    escape(){if(!list.hidden && job) menu(false);else hide()},
    reset,
    destroy(){motion?.cancel();fonts.forEach(f=>document.fonts.delete(f));resize.disconnect();textSize.disconnect();window.removeEventListener('resize',fit);clear()},
    seek(){hold=0},
    fit};
}
