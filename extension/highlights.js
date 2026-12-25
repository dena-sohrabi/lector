// Paint the browser's real line fragments without splitting or wrapping article text.
const lectorPalettes = [
  ['Lilac', '#e9e1ff', '#b69aff'],
  ['Sky',   '#dcefff', '#81c5ff'],
  ['Mint',  '#d6f7e9', '#69dcb9'],
  ['Honey', '#fff1be', '#ffcf52'],
  ['Peach', '#ffe6d6', '#ffa579'],
  ['Rose',  '#ffe0ed', '#ff98be']
];

function createLectorInk() {
  const layer = document.createElement('lector-ink');
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText = 'all:initial!important;pointer-events:none!important;display:block!important;position:absolute!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:visible!important;z-index:2147483645!important;user-select:none!important;';
  const shadow = layer.attachShadow({mode:'closed'});
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let passage, activeWord, colors, frame, lastGeometry, fallbackScroller, previousWord;
  // Absolute coordinates move on the same compositor layer as the article.
  // Normal document scrolling never schedules a second, lagging repaint.
  function attachToText(node) {
    fallbackScroller?.removeEventListener('scroll',relayout);
    fallbackScroller = null;
    let host = document.documentElement, positioned;
    for (let el=node; el && el!==document.body && el!==document.documentElement; el=el.parentElement) {
      const css = getComputedStyle(el);
      if (css.position !== 'static' && css.display !== 'inline') positioned = el;
      if (css.position === 'fixed' || css.position === 'sticky' ||
          (/(auto|scroll|overlay)/.test(css.overflowY) && el.scrollHeight > el.clientHeight)) {
        if (positioned && !positioned.isContentEditable) host = positioned;
        else {
          fallbackScroller = el;
          el.addEventListener('scroll',relayout,{passive:true});
        }
        break;
      }
    }
    if (layer.parentElement !== host) host.append(layer);
  }
  const relayout = () => {
    if (passage && !frame) frame = requestAnimationFrame(paint);
  };
  const observer = new ResizeObserver(relayout);
  const shifts = globalThis.PerformanceObserver?.supportedEntryTypes?.includes('layout-shift')
    ? new PerformanceObserver(relayout) : null;

  function lines(range,origin) {
    if (!range?.startContainer.isConnected) return [];
    const result = [];
    // A single line may include multiple fragments from links, bold or italic runs.
    const fragments = [...range.getClientRects()].filter(r=>r.height && r.width);
    for(const r of fragments) {
      const row = result.find(l => Math.min(r.bottom,l.bottom)-Math.max(r.top,l.top) > .55*Math.min(l.bottom-l.top,r.height)
        && r.left <= l.right+2 && r.right >= l.left-2);
      if (!row) result.push({left:r.left,top:r.top,right:r.right,bottom:r.bottom});
      else {
        row.left=Math.min(row.left,r.left); row.top=Math.min(row.top,r.top);
        row.right=Math.max(row.right,r.right); row.bottom=Math.max(row.bottom,r.bottom);
      }
    }
    return result.map(r=>({
      left:r.left-origin.left, top:r.top-origin.top,
      right:r.right-origin.left, bottom:r.bottom-origin.top
    }));
  }

  function paint() {
    frame = 0;
    if (!passage) return;
    if (!passage.startContainer.isConnected) return clear();
    const parent=passage.startContainer.parentElement;
    const style=getComputedStyle(parent);
    const rgb=style.color.match(/[\d.]+/g)?.slice(0,3).map(Number) || [];
    const dark=rgb[0]*.21+rgb[1]*.72+rgb[2]*.07 > 155;
    const origin=layer.getBoundingClientRect();
    const rows=lines(passage,origin), words=lines(activeWord,origin);
    const changed = activeWord && previousWord && (previousWord.startContainer!==activeWord.startContainer ||
      previousWord.startOffset!==activeWord.startOffset);
    previousWord = activeWord;
    const signature=JSON.stringify([rows,words,colors,dark,style.lineHeight]);
    if (signature===lastGeometry) return;
    lastGeometry=signature;
    // Blend the whole group once, preserving the original glyphs and link behavior.
    layer.style.setProperty('mix-blend-mode',dark?'screen':'multiply','important');
    const oldWord = shadow.lastElementChild;
    const boxes=[];
    function pill(r,color,word) {
      const h=r.bottom-r.top, space=(parseFloat(style.lineHeight)||h)-h;
      const y=Math.min(2,Math.max(-.5,(space-2)/2));
      const x=Math.min(word?2.5:3.5,h*(word?.105:.16));
      const radius=Math.min(8,h*.32);
      const box=document.createElement('div');
      const channels=color.slice(1).match(/../g).map(v=>parseInt(v,16));
      const lightness=(.21*channels[0]+.72*channels[1]+.07*channels[2])/255;
      const alpha=dark?(word?.52:.22):Math.min(1,(word?.57:.25)/Math.max(.01,1-lightness));
      box.style.cssText='position:absolute;pointer-events:none;left:'+(r.left-x)+'px;top:'+(r.top-y)+'px;width:'+
        (r.right-r.left+2*x)+'px;height:'+(h+2*y)+'px;border-radius:'+radius+'px;background:'+color+';opacity:'+alpha;
      boxes.push(box);
      if (word && motion.matches && changed && oldWord && words.length===1) {
        const dx = parseFloat(oldWord.style.left) - (r.left-x);
        const dy = parseFloat(oldWord.style.top) - (r.top-y);
        const oldWidth = parseFloat(oldWord.style.width);
        if (Math.abs(dy)<h*.35 && Math.abs(dx)<oldWidth+18 && dx<=0) {
          box.style.transformOrigin='left center';
          box.animate([{transform:'translateX('+dx+'px) scaleX('+oldWidth/(r.right-r.left+2*x)+')'},
            {transform:'none'}], {duration:95,easing:'cubic-bezier(.2,.7,.25,1)'});
        } else {
          box.animate([{opacity:0},{opacity:alpha}],{duration:100,easing:'ease-out'});
        }
      }
    }
    for (const r of rows) pill(r,colors[0],false);
    for (const r of words) pill(r,colors[1],true);
    shadow.replaceChildren(...boxes);
  }
  function show(sentence,word,values) {
    if (!sentence) return clear();
    if (!passage) {
      window.addEventListener('resize',relayout);
      observer.observe(document.documentElement);
      shifts?.observe({type:'layout-shift'});
    }
    if (passage?.startContainer !== sentence.startContainer) {
      attachToText(sentence.startContainer.parentElement);
      observer.disconnect();
      observer.observe(document.documentElement);
      observer.observe(sentence.startContainer.parentElement);
    }
    passage=sentence; activeWord=word; colors=values;
    relayout();
  }
  function recolor(values) { colors=values; relayout(); }
  function clear() {
    if(frame) cancelAnimationFrame(frame);
    frame=0; passage=activeWord=lastGeometry=null;
    observer.disconnect(); shifts?.disconnect();
    fallbackScroller?.removeEventListener('scroll',relayout);
    fallbackScroller=previousWord=null;
    window.removeEventListener('resize',relayout);
    shadow.replaceChildren();
    layer.remove();
  }
  return {show,clear,recolor};
}
