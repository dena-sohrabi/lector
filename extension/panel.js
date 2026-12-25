function createLectorPanel() {
  const host = document.createElement('lector-player');
  host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;right:clamp(12px,2vw,28px)!important;bottom:clamp(14px,3vh,28px)!important;direction:ltr!important;color-scheme:light!important;';
  const shadow = host.attachShadow({mode:'closed'});
  const icon = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  const play = icon('<path fill="currentColor" d="M7.5 4.8Q6 4 6 6v12q0 2 1.5 1.2L19 12.9q1.6-.9 0-1.8Z"/>');
  const pause = icon('<path stroke-width="4.3" d="M8 5.6v12.8M16 5.6v12.8"/>');
  const previous = icon('<path d="M5 5v14"/><path fill="currentColor" d="M18 5.8q0-1.2-1.1-.6L7.8 11q-1.5 1 0 2l9.1 5.8q1.1.6 1.1-.6Z"/>');
  const wave = '<span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
  const button = (id, label, content) => '<button type="button" id="'+id+'" aria-label="'+label+'" title="'+label+'">'+content+'</button>';
  // Static template only. Site text and voice names are assigned via textContent.
  shadow.innerHTML = `
    <div id="shell" lang="en" role="region" aria-label="Lector article reader">
      <button type="button" id="move" hidden aria-label="Move player with arrow keys. Press Home to reset." title="Drag to move · Double-click to reset">
        ${icon('<path stroke-width="3.3" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>')}
      </button>
      ${button('listen','Listen to this article', play + '<span id="label">Listen</span>' + wave)}
      <div id="card" hidden>
        <div class="top">${wave}<strong id="title"></strong>
          ${button('close','Stop and collapse',icon('<path d="M6 6l12 12M6 18L18 6"/>'))}
        </div>
        <div id="options" hidden>
          <label for="voice">Reading voice</label>
          <select id="voice"></select>
          <label class="row">Follow as I listen<input id="follow" type="checkbox" checked></label>
          <label class="row cache">Keep reading line centered<input id="centerLine" type="checkbox"></label>
          <label class="row cache">Floating menu<input id="floating" type="checkbox"></label>
          <label class="row cache">Prepare audio on open<input id="preload" type="checkbox" checked></label>
          <label class="row cache">Save audio for faster resume<input id="quickResume" type="checkbox" checked></label>
          <label id="translationOption" class="row cache" hidden>Show translation button<input id="showTranslationButton" type="checkbox"></label>
          <div id="translationPrefs" hidden>
            <label class="row cache">Save translations<input id="saveTranslations" type="checkbox" checked aria-describedby="cacheNote"></label>
            <div class="hint" id="cacheNote">Turn off to clear saved translations on this device.</div>
          </div>
          <div class="row heading">Highlight colors<button type="button" id="resetColors">Reset</button></div>
          <div id="palette" role="group" aria-label="Highlight presets"></div>
          <div class="row pickers">
            <label><input id="sentenceColor" type="color" aria-label="Sentence highlight color">Sentence</label>
            <label><input id="wordColor" type="color" aria-label="Current word highlight color">Current word</label>
          </div>
          <button type="button" id="restart">Start over</button>
          <div class="hint">Click a word in the article to play from there.</div>
        </div>
        <div id="message" role="status" hidden></div>
        <input id="seek" type="range" min="0" max="100" step="1" value="0" aria-label="Reading position">
        <div class="row times"><span id="progress">0%</span><span id="remaining"></span></div>
        <div class="row controls">
          ${button('speed','Change reading speed','1×')}
          <div class="row center">
            ${button('prev','Previous sentence',previous)}
            ${button('toggle','Play',play)}
            ${button('next','Next sentence',previous)}
          </div>
          ${button('settings','Reading settings',icon('<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>'))}
        </div>
      </div>
    </div>`;
  const style = new CSSStyleSheet();
  style.replaceSync(`
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    #shell{font:14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;letter-spacing:normal;color:#252232;text-align:left;--accent:#7242d5}
    svg{width:20px;height:20px;flex-shrink:0}
    button{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;background:none;padding:0;border:none;border-radius:50%;font:inherit;color:inherit;width:34px;height:34px;transition:background .16s,transform .16s}
    button:hover{background:var(--active)}
    button:active{transform:scale(.94)}
    :focus-visible{outline:3px solid var(--focus);outline-offset:3px}
    #move{color:var(--ink);width:32px;height:40px;align-self:center;border-radius:16px;background:white;box-shadow:0 2px 10px #24143020}
    .floating #move,.floating #title{cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
    .floating:has(#card:not([hidden])) #move{position:absolute;z-index:1;left:11px;top:15px;height:28px;box-shadow:none;background:transparent;border-radius:9px}
    .floating:has(#card:not([hidden])) #move:hover,.floating #move:hover{background:var(--active)}
    .floating .top>.wave{visibility:hidden}
    .moving #move,.moving #title{cursor:grabbing}
    .moving #move{transform:none}
    .moving #card{box-shadow:0 10px 32px #24143029,0 2px 6px #24143015}
    #listen,#card{box-shadow:0 6px 24px #19112c21,0 1px 5px #19112c15}
    #listen,#toggle{background:var(--deep);color:white}
    #listen:hover,#toggle:hover{background:var(--hover)}
    #listen{width:auto;height:44px;padding:0 17px 0 13px;border-radius:26px;gap:7px;font-size:14px;font-weight:600;letter-spacing:-.15px}
    #listen svg{width:17px}
    .wave{display:inline-flex;align-items:center;gap:2px;height:22px;color:var(--accent)}
    #listen .wave{margin-left:5px;color:var(--wave)}
    .wave i{width:2.5px;height:6px;border-radius:3px;background:currentColor}
    .wave i:nth-child(2){height:13px;animation-delay:-.25s}
    .wave i:nth-child(3){height:19px;animation-delay:-.6s}
    .wave i:nth-child(4){height:11px;animation-delay:-.9s}
    .wave i:nth-child(5){animation-delay:-.4s}
    @media(prefers-reduced-motion:no-preference){
      #card:not([hidden]), #listen:not([hidden]){animation:appear .18s cubic-bezier(.2,.8,.25,1);transform-origin:bottom right}
      #options:not([hidden]){animation:appear .16s ease-out;transform-origin:top right}
      #toggle svg{animation:pop .15s ease-out}
      #palette button{transition:transform .15s, box-shadow .15s}
      @keyframes appear{from{opacity:0;transform:translateY(5px) scale(.98)}to{opacity:1;transform:none}}
      @keyframes pop{from{opacity:.55;transform:scale(.8)}to{opacity:1;transform:none}}
      .playing .wave i{animation-name:pulse;animation-duration:.65s;animation-iteration-count:infinite;animation-direction:alternate}
      @keyframes pulse{from{transform:scaleY(.5)}to{transform:scaleY(1.13)}}
    }
    @media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
    #card{background:linear-gradient(165deg,var(--wash),white 65%);border:1px solid var(--track);max-width:calc(100vw - 32px);width:326px;border-radius:22px;padding:14px 18px 17px;max-height:88vh;overflow:auto}
    .row,.top{display:flex;align-items:center;justify-content:space-between}
    .top{gap:10px;margin-bottom:5px;user-select:none;-webkit-user-select:none}
    strong{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px;font-weight:600;letter-spacing:-.2px}
    #close{width:27px;height:27px;color:#766f84;margin-right:-5px}
    #close svg{width:17px}
    #seek{cursor:pointer;appearance:none;background:transparent;height:18px;margin:2px 0 0;width:100%;display:block}
    #seek::-webkit-slider-runnable-track{height:4px;background:linear-gradient(to right,var(--accent) var(--pct,0%),var(--track) var(--pct,0%));border-radius:8px}
    #seek::-webkit-slider-thumb{appearance:none;width:11px;height:11px;margin-top:-3.5px;background:var(--accent);border-radius:50%}
    .times{font-size:11.5px;font-variant-numeric:tabular-nums;color:#716b7d;margin-top:1px}
    .controls{margin-top:5px}
    .center{gap:10px}
    #next svg{transform:scaleX(-1)}
    #toggle{width:46px;height:46px}
    #toggle svg{width:22px;height:22px}
    #speed,#settings{width:46px;border-radius:12px}
    #speed{font-size:13px;font-weight:600;background:var(--soft);color:var(--ink);height:29px}
    #settings{color:var(--ink)}
    #settings[aria-expanded=true],#speed:hover{background:var(--active);color:var(--ink)}
    #options{padding:10px 0 12px;border-block:1px solid var(--track);margin:10px 0;font-size:13px}
    select{display:block;width:100%;background:var(--soft);padding:8px 6px;border:1px solid var(--track);border-radius:8px;font:inherit;color:inherit;margin:5px 0 10px}
    input[type=checkbox]{appearance:none;display:flex;align-items:center;margin:0;padding:2px;width:32px;height:19px;border-radius:20px;background:#d3d0db;cursor:pointer}
    input[type=checkbox]:checked{background:var(--accent)}
    input[type=checkbox]:before{content:"";width:15px;height:15px;border-radius:50%;background:white;box-shadow:0 1px 3px #241d3633}
    input[type=checkbox]:checked:before{transform:translateX(13px)}
    .cache{margin-top:9px}
    .heading{margin-top:13px;font-weight:550}
    #restart{border-radius:10px;height:30px;width:100%;margin-top:11px;color:var(--ink);background:var(--soft);font-weight:550}
    #restart:hover{background:var(--active)}
    #resetColors{height:22px;width:auto;padding:0 6px;border-radius:8px;color:var(--ink);font-size:12px;margin-right:-5px}
    #palette{display:flex;justify-content:space-between;margin:6px 0 11px;padding:0 2px}
    #palette button{width:29px;height:29px;background:linear-gradient(135deg,var(--tint) 48%,var(--swatch) 52%);box-shadow:inset 0 0 0 1px #241d360e}
    #palette button:hover{transform:scale(1.08)}
    #palette button[aria-pressed=true]{box-shadow:0 0 0 2px white,0 0 0 3.5px var(--ink)}
    .pickers{gap:7px;flex-wrap:wrap}
    .pickers label{display:flex;flex:1;align-items:center;gap:7px;background:var(--soft);padding:7px 9px;border-radius:11px;cursor:pointer;font-size:12px;white-space:nowrap}
    .pickers label:hover{background:var(--active)}
    input[type=color]{appearance:none;padding:0;border:none;border-radius:50%;background:none;cursor:pointer;width:18px;height:18px;flex-shrink:0}
    input[type=color]::-webkit-color-swatch-wrapper{padding:0}
    input[type=color]::-webkit-color-swatch{border:1px solid #241d361f;border-radius:50%}
    .hint,#message{font-size:12px;color:#716b7d;margin-top:7px;line-height:1.45}
    #message[data-busy]{color:var(--ink)} #message{color:#803256;margin-bottom:6px}
  `);
  shadow.adoptedStyleSheets = [style];
  const ui = {host, play, pause};
  for (const el of shadow.querySelectorAll('[id]')) ui[el.id] = el;
  return ui;
}

// Store fractions of available travel. The same anchor works for Listen, the
// expanded card and the taller settings view, even after a window resize.
function createLectorPlacement(ui, save, fit) {
  const {host,shell,move,title}=ui;
  const edge=12;
  let enabled=false, point=[1,1], drag;
  const clamp=v=>Math.max(0,Math.min(1,v));
  const style=(key,value)=>host.style.setProperty(key,value,'important');
  function travel() {
    return [Math.max(0,document.documentElement.clientWidth-host.offsetWidth-edge*2),
            Math.max(0,innerHeight-host.offsetHeight-edge*2)];
  }
  function place(pos=point) {
    if(!enabled) return;
    const [w,h]=travel();
    style('right',(edge+Math.round((1-pos[0])*w))+'px');
    style('bottom',(edge+Math.round((1-pos[1])*h))+'px');
    fit();
  }
  function commit(pos) {
    point=pos;
    place();
    save(point);
  }
  function finish(keep) {
    if(!drag) return;
    const {id,element,next}=drag;
    drag=null;
    shell.classList.remove('moving');
    if(element.hasPointerCapture(id)) element.releasePointerCapture(id);
    if(keep && next) commit(next);
    else place();
  }
  function refresh() { place(drag?.next || point); }
  const resize=new ResizeObserver(refresh);
  function update(active,saved) {
    if(drag && enabled===active) return;
    if(drag) finish(false);
    point=Array.isArray(saved) && saved.length===2 && saved.every(Number.isFinite) ? saved.map(clamp) : [1,1];
    if(enabled===active) return refresh();
    enabled=active;
    ui.floating.checked=enabled;
    move.hidden=!enabled;
    shell.classList.toggle('floating',enabled);
    if(enabled) {
      style('top','auto');
      style('width','max-content');
      resize.observe(host);
      window.addEventListener('resize',refresh);
      place();
    } else {
      resize.disconnect();
      window.removeEventListener('resize',refresh);
      host.style.removeProperty('width');
      style('right','clamp(12px,2vw,28px)');
      style('bottom','clamp(14px,3vh,28px)');
      fit();
    }
  }
  for(const element of [move,title]) {
    element.onpointerdown=e=>{
      if(!enabled || drag || !e.isPrimary || e.button!==0) return;
      e.preventDefault();
      move.focus({preventScroll:true});
      const rect=host.getBoundingClientRect();
      drag={element,id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};
      element.setPointerCapture(e.pointerId);
      shell.classList.add('moving');
    };
    element.onpointermove=e=>{
      if(e.pointerId!==drag?.id) return;
      const [w,h]=travel();
      const snap=(n,max,old)=>!max ? old : n<10 ? 0 : n>max-10 ? 1 : n/max;
      drag.next=[snap(e.clientX-drag.x-edge,w,point[0]),snap(e.clientY-drag.y-edge,h,point[1])];
      place(drag.next);
    };
    element.onpointerup=e=>{if(e.pointerId===drag?.id) finish(true)};
    element.onpointercancel=element.onlostpointercapture=e=>{if(e.pointerId===drag?.id) finish(false)};
  }
  move.onkeydown=e=>{
    if(!enabled || drag) return;
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta && e.key!=='Home') return;
    e.preventDefault();
    e.stopPropagation();
    const span=travel();
    commit(delta ? point.map((v,i)=>span[i]?clamp(v+delta[i]*(e.shiftKey?50:10)/span[i]):v) : [1,1]);
  };
  move.ondblclick=()=>commit([1,1]);
  move.onclick=e=>{if(e.detail===0) commit([1,1])};
  return {update,refresh,
    cancel(){if(!drag)return false;finish(false);return true},
    destroy(){finish(false);resize.disconnect();window.removeEventListener('resize',refresh)}
  };
}
