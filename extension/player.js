(() => {
  if (!document.body || !(document instanceof HTMLDocument)) return;
  const api=globalThis.browser ?? chrome;
  // Some browsers omit MessageSender.documentId. Distinguish navigations in the same tab.
  const pageId=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const ink=createLectorInk();
  const speeds = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2];
  let translation, placement;
  let ui, article, port, keepAlive, chosen, resumePoint = false;
  let index = 0, token = 0, serial = 0, playing = false, finished = false, dragging = false;
  let url = LectorPosition.page(), dismissed = false, root, place, ready;
  function remember() {
    if (article) LectorPosition.write(place, article, index, token, finished);
  }
  function listenLabel() {
    const saved = place?.saved;
    const word = article ? article.chunks[index].before + token : saved?.word;
    const count = article?.count || saved?.count;
    const percent = word ? Math.floor(word * 100 / count) : 0;
    const label = finished ? 'Replay' : word ? 'Resume' : 'Listen';
    ui.label.textContent = label === 'Resume' && percent ? label + ' · ' + percent + '%' : label;
    ui.listen.title = label === 'Listen' ? 'Listen to this article' :
      finished ? 'Replay this article' : 'Resume at ' + percent + '%';
    ui.listen.setAttribute('aria-label',ui.listen.title);
  }
  let holdScrollUntil = 0, followingUntil = 0;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let centerTarget, recenterTimer;
  function resetCenter() {
    clearTimeout(recenterTimer);
    if (centerTarget && performance.now()<centerTarget.until) {
      const area=centerTarget.area;
      area.scrollTo({top:area.scrollTop,behavior:'instant'});
    }
    centerTarget=null;
  }
  function recenter() {
    if (playing && prefs.follow && prefs.centerLine && article && !document.hidden) {
      holdScrollUntil=0;
      mark();
    }
  }
  function browsing(e) {
    if(e.target===ui?.host) return;
    if (playing) {
      if (prefs.follow && prefs.centerLine) {
        resetCenter();
        holdScrollUntil=performance.now()+400;
        recenterTimer=setTimeout(recenter,420);
        return;
      }
      if (performance.now() < followingUntil) window.scrollTo({top:scrollY,behavior:'instant'});
      followingUntil = 0;
      holdScrollUntil = performance.now() + 5000;
    }
  }
  window.addEventListener('wheel', browsing, {passive:true});
  window.addEventListener('touchmove', browsing, {passive:true});
  window.addEventListener('keydown', e => {
    if (['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)) browsing(e);
  });
  window.addEventListener('resize',recenter);
  const readers = [
    ['af_heart','Heart · American'],['af_bella','Bella · American'],
    ['am_michael','Michael · American'],['bf_emma','Emma · British'],['bm_george','George · British']
  ].map(([voiceName,label])=>({voiceName,label}));
  let waiting, timeout;
  const prefs = {speed:1, showTranslationButton:false, saveTranslations:true, floating:false, menuPosition:[1,1], follow:true, centerLine:false, quickResume:true, preload:true, narrator:'', colors:lectorPalettes[0].slice(1)};
  const stored = api.storage.local.get(prefs).then(data => Object.assign(prefs,data));
  function save(key, value) {
    prefs[key] = value;
    api.storage.local.set({[key]:value});
  }
  function status(text = '', loading = false) {
    if(loading) ui.message.dataset.busy='true';
    else delete ui.message.dataset.busy;
    ui.message.textContent = text;
    ui.message.hidden = !text;
  }
  function applyTranslationButton() {
    if(!translation) return;
    const visible=prefs.showTranslationButton===true;
    ui.showTranslationButton.checked=visible;
    ui.translationPrefs.hidden=!visible || !!api.extension?.inIncognitoContext;
    translation.showButtons(visible);
  }
  function controls() {
    ui.shell.classList.toggle('playing', playing);
    const label = playing ? 'Pause' : finished ? 'Replay' : 'Play';
    ui.toggle.title = label;
    ui.toggle.setAttribute('aria-label',label);
    ui.toggle.innerHTML = playing ? ui.pause : ui.play;
    listenLabel();
    ui.speed.textContent = prefs.speed + '×';
    ui.follow.checked = prefs.follow;
    ui.centerLine.checked = prefs.centerLine;
    ui.quickResume.checked = prefs.quickResume;
    ui.saveTranslations.checked = prefs.saveTranslations;
    ui.preload.checked = prefs.preload;
  }
  function progress(at) {
    if (!article?.count) return;
    if (dragging && at == null) return;
    const total = article.count;
    const pos = at ?? (finished ? total : article.chunks[index].before + token);
    const pct = Math.floor(pos * 100 / total);
    ui.progress.textContent = pct + '%';
    ui.remaining.textContent = pos === total ? 'Finished' :
      'About ' + Math.ceil((total - pos) / (180 * prefs.speed)) + ' min left';
    if (!dragging) ui.seek.value = Math.min(pos, total - 1);
    ui.seek.style.setProperty('--pct',(pos * 100 / total) + '%');
    ui.seek.setAttribute('aria-valuetext',pct + '%');
  }
  function clearMarks() { ink.clear(); }
  function applyColors(pair) {
    prefs.colors=pair;
    ink.recolor(pair);
    if (!ui) return;
    // Use the word hue for controls and a wash of the sentence color for
    // the card. Fixed lightness keeps custom white, black or neon colors usable.
    const [sentence,word] = pair;
    const [r,g,b] = word.slice(1).match(/../g).map(v => parseInt(v,16)/255);
    const max = Math.max(r,g,b), min = Math.min(r,g,b), d = max-min;
    const hue = 60 * (!d ? 0 : max===r ? (g-b)/d : max===g ? 2+(b-r)/d : 4+(r-g)/d);
    const chroma = d ? Math.min(1,d/(1-Math.abs(max+min-1))) : 0;
    const tone = (s,l) => 'hsl('+hue+' '+(s*chroma)+'% '+l+'%)';
    const theme = {
      sentence,word,deep:tone(48,20), hover:tone(52,29), accent:tone(61,41), ink:tone(58,30),
      wave:tone(95,81), focus:tone(68,64), soft:tone(70,96), active:tone(78,91),
      track:tone(40,90), wash:'color-mix(in srgb,'+sentence+' 9%,white)'
    };
    for (const [key,value] of Object.entries(theme)) ui.shell.style.setProperty('--'+key,value);
    ui.sentenceColor.value=pair[0];
    ui.wordColor.value=pair[1];
    [...ui.palette.children].forEach((button,i)=>{
      const [,sentence,word]=lectorPalettes[i];
      button.setAttribute('aria-pressed',String(sentence===pair[0] && word===pair[1]));
    });
  }
  api.storage.onChanged.addListener((changes,area)=>{
    if (area !== 'local') return;
    if (place?.key && changes[place.key] && ui?.card.hidden) {
      place.saved = changes[place.key].newValue;
      if (article && (!finished || place.saved)) [index,token] = LectorPosition.locate(article,place.saved);
      if (place.saved) finished = false;
      listenLabel();
    }
    if (changes.floating || changes.menuPosition) {
      if(changes.floating) prefs.floating=!!changes.floating.newValue;
      if(changes.menuPosition) prefs.menuPosition=changes.menuPosition.newValue || [1,1];
      placement?.update(prefs.floating,prefs.menuPosition);
    }
    if (changes.follow || changes.centerLine) {
      if (changes.follow) prefs.follow = changes.follow.newValue !== false;
      if (changes.centerLine) prefs.centerLine = !!changes.centerLine.newValue;
      if (ui) {
        ui.follow.checked = prefs.follow;
        ui.centerLine.checked = prefs.centerLine;
      }
      if (!prefs.centerLine || !prefs.follow) resetCenter();
      else recenter();
    }
    if (changes.preload) {
      prefs.preload = changes.preload.newValue !== false;
      if (ui) ui.preload.checked = prefs.preload;
      if (!prefs.preload) cancelPreview();
      else prepareOpening();
    }
    if (changes.narrator && ui?.card.hidden) {
      prefs.narrator = changes.narrator.newValue;
      chooseVoice();
      prepareOpening();
    }
    if (changes.showTranslationButton) {
      prefs.showTranslationButton=changes.showTranslationButton.newValue===true;
      applyTranslationButton();
    }
    if (changes.saveTranslations) {
      prefs.saveTranslations=changes.saveTranslations.newValue!==false;
      if(ui) ui.saveTranslations.checked=prefs.saveTranslations;
    }
    if (changes.quickResume) {
      prefs.quickResume = changes.quickResume.newValue !== false;
      if (ui) ui.quickResume.checked = prefs.quickResume;
    }
    if (changes.colors) applyColors(changes.colors.newValue || lectorPalettes[0].slice(1));
  });
  function colorControls() {
    function commit(pair) {
      applyColors(pair);
      save('colors',pair);
    }
    for (const [name,sentence,word] of lectorPalettes) {
      const button=document.createElement('button');
      button.type='button';
      button.title=name;
      button.setAttribute('aria-label',name+' highlights');
      button.style.setProperty('--swatch',word);
      button.style.setProperty('--tint',sentence);
      button.onclick=()=>commit([sentence,word]);
      ui.palette.append(button);
    }
    for (const picker of [ui.sentenceColor,ui.wordColor]) {
      const read=()=>[ui.sentenceColor.value,ui.wordColor.value];
      picker.oninput=()=>applyColors(read());
      picker.onchange=()=>commit(read());
    }
    ui.resetColors.onclick=()=>commit(lectorPalettes[0].slice(1));
    applyColors(prefs.colors);
  }
  function dock(atTop) {
    if(prefs.floating) return;
    if (translation?.shown) atTop=false;
    const inset = 'clamp(14px,3vh,28px)';
    ui.host.style.setProperty('top',atTop ? inset : 'auto','important');
    ui.host.style.setProperty('bottom',atTop ? 'auto' : inset,'important');
  }
  function centerReadingLine(range) {
    const rect=range.getBoundingClientRect();
    if (!rect.height) return;
    // Scroll the pane that owns the line. Measure only its visible part.
    const page=document.scrollingElement || document.documentElement;
    let area=page, start=0, end=innerHeight;
    for (let el=range.startContainer.parentElement; el && el!==page; el=el.parentElement) {
      if (el.scrollHeight<=el.clientHeight || !/(auto|scroll|overlay)/.test(getComputedStyle(el).overflowY)) continue;
      const top=el.getBoundingClientRect().top+el.clientTop;
      if (top>=innerHeight || top+el.clientHeight<=0) continue;
      area=el;
      start=Math.max(0,top);
      end=Math.min(innerHeight,top+el.clientHeight);
      break;
    }
    const delta=(rect.top+rect.bottom-start-end)/2;
    const top=Math.max(0,Math.min(area.scrollTop+delta,area.scrollHeight-area.clientHeight));
    const distance=Math.abs(top-area.scrollTop);
    // Word boundaries can fire several times during a single smooth scroll.
    // Keep the existing animation when the next word is on the same line.
    const repeated=centerTarget?.area===area && Math.abs(centerTarget.top-top)<3 &&
      performance.now()<centerTarget.until;
    if (distance>2 && !repeated) {
      const smooth=motion.matches && distance<end-start;
      centerTarget={area,top,until:performance.now()+(smooth?550:0)};
      area.scrollTo({top,behavior:smooth?'smooth':'instant'});
    }
    if (ui.options.hidden) {
      const panel=ui.host.getBoundingClientRect();
      const bottom=rect.bottom-(top-area.scrollTop);
      dock(rect.right>=panel.left && bottom>=innerHeight-panel.height-32 && bottom-rect.height>panel.height+32);
    }
  }
  function mark() {
    const chunk = article.chunks[index];
    const [first,last]=chunk.groups?.[token] || [token,token];
    const from=chunk.tokens[first][0], to=chunk.tokens[last][1];
    // Commas stay clickable but never lead or finish a word highlight.
    const trailing=chunk.text.slice(from,to).match(/[,،、，]+$/u);
    const r = article.range(chunk,from,to-(trailing?.[0].length || 0));
    if (!r) {
      pause();
      clearMarks();
      article = null;
      translation?.reset();
      status('The page changed. Press play to reload the article.');
      return false;
    }
    // The English cursor always follows narration. The pane follows the sentence.
    const passage=translation?.reading ? article.sentenceRange(chunk) : article.range(chunk);
    ink.show(passage,r,prefs.colors);
    translation?.sync(index);
    if (prefs.centerLine && prefs.follow && !document.hidden && performance.now()>=holdScrollUntil) {
      centerReadingLine(r);
    } else if (!prefs.centerLine && prefs.follow && !document.hidden && performance.now() >= Math.max(holdScrollUntil,followingUntil)) {
      const b = r.getBoundingClientRect();
      const panel = ui.host.getBoundingClientRect();
      const overlaps=b.right>panel.left-10 && b.left<panel.right+10;
      const bottom = !overlaps ? innerHeight*.82 : !prefs.floating ? innerHeight-panel.height-44 :
        panel.top>innerHeight*.45 ? panel.top-20 : innerHeight*.82;
      if (b.height && (b.top < Math.min(115,innerHeight * .2) || b.bottom > bottom)) {
        const y = Math.max(50, Math.min(innerHeight * .38, bottom / 2));
        const top = Math.max(0, Math.min(scrollY + b.top - y,document.documentElement.scrollHeight - innerHeight));
        const distance = Math.abs(top-scrollY);
        if (distance > 2) {
          const smooth = motion.matches && distance < innerHeight;
          if (smooth) followingUntil = performance.now() + 550;
          window.scrollTo({top,behavior:smooth ? 'smooth' : 'instant'});
        }
      }
      // At the end of a page there may be no room to scroll past the player.
      const line = r.getBoundingClientRect();
      if (line.right >= panel.left && line.bottom >= innerHeight - panel.height - 32 && line.top > panel.height + 32)
        dock(true);
      else if (line.top < innerHeight - panel.height - 56)
        dock(false);
    }
    progress();
    return true;
  }
  function pause(retain = false) {
    clearTimeout(recenterTimer);
    resumePoint=retain;
    serial++;
    playing = false;
    clearInterval(keepAlive);
    keepAlive=null;
    clearTimeout(waiting);
    clearTimeout(timeout);
    if(ui.message.dataset.busy) status();
    if (port) {
      const old = port;
      port = null;
      try { old.postMessage({stop:true,retain}); } catch {}
    }
    controls();
  }
  function failed(reason) {
    pause();
    status(reason || 'Speech stopped. Try another voice or press play again.');
  }
  function receive(event) {
    if (event.id !== serial || !playing) return;
    if (event.type === 'start') {
      clearTimeout(waiting);
      clearTimeout(timeout);
      status();
    } else if (event.type === 'word') {
      const chunk = article.chunks[index];
      const offset = event.at;
      const j = chunk.tokens.findIndex(([,end]) => end > offset);
      if (j >= 0) { token = j; if (mark()) remember(); }
    } else if (event.type === 'end') {
      if (index + 1 < article.chunks.length) {
        index++;
        token = 0;
        speak();
      } else {
        finished = true;
        remember();
        pause();
        clearMarks();
        progress();
      }
    } else if (['interrupted','cancelled'].includes(event.type)) pause();
    else if (event.type === 'error') failed('Could not play the AI voice. Try another voice in settings.');
  }
  function connectPlayer() {
    if (port) return;
    const link=port=api.runtime.connect({name:'lector'});
    link.onMessage.addListener(receive);
    link.onDisconnect.addListener(()=>{
      if (port!==link) return;
      port=null;
      if (playing) failed();
    });
  }
  function speak() {
    if (!playing) return;
    connectPlayer();
    keepAlive ??= setInterval(() => port?.postMessage({keepAlive:true}), 20000);
    const chunk = article.chunks[index];
    const offset=token ? chunk.tokens[token][0] : 0;
    if (!mark()) return;
    remember();
    clearTimeout(waiting);
    clearTimeout(timeout);
    timeout=setTimeout(()=>failed('The voice took too long to start. Press play to retry.'),105000);
    waiting=setTimeout(()=>status('Preparing audio with ' + chosen.label.split(' · ')[0] + '…',true),550);
    try {
      port.postMessage({pageId,id:++serial, text:chunk.text, voice:chosen.voiceName, index,
        upcoming:article.chunks.slice(index+1,index+41).map(c=>c.text),
        article:prefs.quickResume ? place?.key : null, quick:prefs.preload || resumePoint || index>0 || token>0,
        offset, rate:prefs.speed, resume:resumePoint});
      resumePoint=false;
    } catch { failed(); }
  }
  function chooseVoice() {
    chosen=readers.find(v=>v.voiceName===prefs.narrator) || readers[0];
    ui.voice.value=chosen.voiceName;
  }
  function load() {
    if (article?.root.isConnected) return true;
    if (!root?.isConnected) root = LectorArticle.findRoot(true);
    article = preparedArticle?.root===root ? preparedArticle : root && LectorArticle.build(root);
    clearPreparedArticle();
    index = token = 0;
    finished = false;
    if (!article?.count) {
      article = null;
      status('No readable article found on this page.');
      return false;
    }
    [index,token] = LectorPosition.locate(article, place?.saved);
    ui.seek.max = Math.max(0,article.count - 1);
    progress();
    return true;
  }
  async function start() {
    status();
    if (!load()) return;
    if (finished) { translation?.seek(); index = token = 0; finished = false; }
    playing = true;
    controls();
    const request = ++serial;
    try {
      await stored;
      if (request !== serial || !playing) return;
      if (!chosen) chooseVoice();
      speak();
    } catch {
      if (request === serial) failed('Reload this page to reconnect Lector.');
    }
  }
  function jump(i, j = 0, resume = playing) {
    translation?.seek();
    followingUntil = holdScrollUntil = 0;
    resumePoint=false;
    finished = false;
    index = i;
    token = article.chunks[i].groups?.[j]?.[0] ?? j;
    remember();
    status();
    if (resume) start();
    else { mark(); controls(); }
  }
  function articleTitle() {
    return root?.querySelector('h1')?.innerText || document.querySelector('h1')?.innerText || document.title || 'Lector';
  }
  async function open(play) {
    const panel = ui;
    await ready;
    if (ui !== panel || !ui.card.hidden) return;
    ui.listen.hidden = true;
    ui.card.hidden = false;
    placement.refresh();
    ui.title.textContent = articleTitle();
    ui.title.title = ui.title.textContent;
    if (play) start();
    else if (load()) { controls(); progress(); }
  }
  function release() {
    cancelPreview();
    try { api.runtime.sendMessage({to:'studio',pageId,release:true}).catch(()=>{}); } catch {}
  }
  function collapse() {
    translation?.reset();
    resetCenter();
    release();
    pause();
    dock(false);
    followingUntil = holdScrollUntil = 0;
    clearMarks();
    ui.card.hidden = true;
    ui.listen.hidden = false;
    ui.options.hidden = true;
    placement.refresh();
    ui.settings.setAttribute('aria-expanded','false');
    status();
  }
  // Index long articles during idle time so Play doesn't have to scan the DOM.
  // Never reuse stale text ranges after an article edit or a tab change.
  let preparedArticle, idleIndex;
  const edits = new MutationObserver(clearPreparedArticle);
  function clearPreparedArticle() {
    if (idleIndex) (window.cancelIdleCallback || window.clearTimeout)(idleIndex);
    idleIndex=preparedArticle=null;
    edits.disconnect();
  }
  function keepIndex(snapshot) {
    preparedArticle=snapshot;
    edits.observe(snapshot.root,{subtree:true,childList:true,characterData:true,
      attributes:true,attributeFilter:['class','style','hidden','aria-hidden','contenteditable']});
  }
  // Never call load(), mark(), or remember() for speculative work.
  let previewSerial=0;
  function cancelPreview() {
    previewSerial++;
    clearPreparedArticle();
    if (port && !playing) {
      try { port.disconnect(); } catch {}
      port=null;
    }
    try { api.runtime.sendMessage({to:'opening',pageId,cancel:true}).catch(()=>{}); } catch {}
  }
  async function prepareOpening() {
    const ticket=++previewSerial, panel=ui;
    clearPreparedArticle();
    if (!panel || document.hidden || api.extension?.inIncognitoContext) return;
    try {
      await Promise.all([stored,ready]);
      if (ticket!==previewSerial || ui!==panel || !prefs.preload || document.hidden ||
          !panel.card.hidden || !root?.isConnected || url!==LectorPosition.page()) return;
      const snapshot=LectorArticle.build(root,place?.saved ? Infinity : 4);
      if (!snapshot.count) return;
      const [i,j]=LectorPosition.locate(snapshot,place?.saved);
      const offset=j ? snapshot.chunks[i].tokens[j][0] : 0;
      const lines=snapshot.chunks.slice(i,i+4).map(c=>c.text);
      if (place?.saved || snapshot.chunks.length<4) keepIndex(snapshot);
      else idleIndex=(window.requestIdleCallback || window.setTimeout)(()=>{
        idleIndex=null;
        if (ticket===previewSerial && ui===panel && panel.card.hidden && !document.hidden &&
            root?.isConnected && url===LectorPosition.page()) keepIndex(LectorArticle.build(root));
      });
      // Set up the playback channel ahead of the click, without a keepalive.
      connectPlayer();
      await api.runtime.sendMessage({to:'opening',pageId,voice:chosen.voiceName,rate:prefs.speed,offset,
        article:prefs.quickResume && place?.saved ? place.key : null,lines});
    } catch { /* An early click or an unavailable worker can always use normal playback. */ }
  }
  function mount() {
    const panel = ui = createLectorPanel();
    ready = LectorPosition.read(url).then(result => {
      if (ui !== panel) return;
      place = result;
      listenLabel();
    });
    document.documentElement.append(ui.host);
    if(typeof createLectorTranslation==='function') {
      ui.translationOption.hidden=false;
      ui.showTranslationButton.onchange=()=>{
        save('showTranslationButton',ui.showTranslationButton.checked);
        applyTranslationButton();
      };
      ui.saveTranslations.onchange=()=>save('saveTranslations',ui.saveTranslations.checked);
      translation=createLectorTranslation(ui,{
        cacheKey:()=>prefs.saveTranslations ? place?.key : null,
        open:()=>open(false), load, article:()=>article, title:articleTitle,
        position:()=>({index,token}), bottom:()=>dock(false),
        mark:()=>{if(!finished) mark()},
        jump:(i,j)=>jump(i,j,true)
      });
    }
    placement=createLectorPlacement(ui,pos=>save('menuPosition',pos),()=>translation?.fit());
    ui.floating.onchange=()=>{
      save('floating',ui.floating.checked);
      placement.update(prefs.floating,prefs.menuPosition);
    };
    controls();
    colorControls();
    ui.voice.replaceChildren(...readers.map(v=>new Option(v.label,v.voiceName)));
    stored.then(() => {
      if (ui!==panel) return;
      controls(); chooseVoice(); applyColors(prefs.colors);
      applyTranslationButton();
      placement.update(prefs.floating,prefs.menuPosition);
    });
    prepareOpening();
    ui.listen.onclick = () => open(true);
    ui.close.onclick = collapse;
    ui.toggle.onclick = () => playing ? pause(true) : start();
    ui.restart.onclick = () => {
      if (!load()) return;
      ui.settings.click();
      jump(0);
    };
    ui.prev.onclick = () => load() && jump(Math.max(0,index - 1));
    ui.next.onclick = () => load() && jump(Math.min(article.chunks.length - 1,index + 1));
    ui.seek.oninput = () => { if (load()) { dragging = true; progress(+ui.seek.value); } };
    ui.seek.onpointercancel = () => { dragging = false; progress(); };
    ui.seek.onchange = () => {
      dragging = false;
      if (!load()) return;
      const pos = +ui.seek.value;
      const i = article.chunks.findLastIndex(c => c.before <= pos);
      jump(i, pos - article.chunks[i].before);
    };
    ui.speed.onclick = () => {
      save('speed',speeds[(speeds.indexOf(prefs.speed)+1) % speeds.length]);
      controls();
      progress();
      if (playing) start();
    };
    ui.settings.setAttribute('aria-expanded','false');
    ui.settings.onclick = () => {
      ui.options.hidden = !ui.options.hidden;
      placement.refresh();
      ui.settings.setAttribute('aria-expanded',String(!ui.options.hidden));
    };
    ui.voice.onchange = () => {
      resumePoint=false;
      save('narrator',ui.voice.value);
      chooseVoice();
      if (playing) start();
    };
    ui.preload.onchange = () => save('preload',ui.preload.checked);
    ui.quickResume.onchange = () => save('quickResume',ui.quickResume.checked);
    function setFollowing(follow,centerLine) {
      resetCenter();
      followingUntil=holdScrollUntil=0;
      Object.assign(prefs,{follow,centerLine});
      ui.follow.checked=follow;
      ui.centerLine.checked=centerLine;
      api.storage.local.set({follow,centerLine});
      if (follow && article && !finished) mark();
    }
    ui.follow.onchange=()=>setFollowing(ui.follow.checked,ui.follow.checked && prefs.centerLine);
    ui.centerLine.onchange=()=>setFollowing(ui.centerLine.checked || prefs.follow,ui.centerLine.checked);
    ui.shell.onkeydown = e => {
      if (e.key === 'Escape') {
        if(placement.cancel()) return;
        if (!ui.options.hidden) ui.settings.click();
        else if(translation?.shown) translation.escape();
        else collapse();
      }
    };
  }
  document.addEventListener('click', e => {
    if (!ui || ui.card.hidden || !article || !e.isTrusted || e.defaultPrevented ||
        e.button || e.detail !== 1 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
        !getSelection()?.isCollapsed || !(e.target instanceof Element) ||
        e.target.closest('lector-player,a[href],button,label,input,select,textarea,summary,[role=button],[role=link],[contenteditable]')) return;
    const hit = article.hit(e.clientX, e.clientY);
    if (hit) jump(...hit,true);
  });
  function unmount() {
    if (ui) { collapse(); placement.destroy(); placement=null; translation?.destroy(); translation=null; ui.host.remove(); }
    place = ready = article = root = ui = chosen = null;
    index = token = 0;
    finished = dragging = false;
  }
  api.runtime.onMessage.addListener(message => {
    if (message !== 'toggle-lector') return;
    if (ui) { dismissed = true; unmount(); }
    else { dismissed = false; root = LectorArticle.findRoot(true); mount(); open(false); }
  });
  function detect() {
    const next = LectorPosition.page();
    if (url !== next || (root && !root.isConnected)) {
      unmount();
      url = next;
      dismissed = false;
    }
    if (!ui && !dismissed && (root = LectorArticle.findRoot(false))) mount();
  }
  detect();
  window.addEventListener('hashchange', detect);
  window.addEventListener('popstate', detect);
  let timer;
  const observer = new MutationObserver(() => {
    if (url === LectorPosition.page() && (dismissed || (ui && root?.isConnected))) return;
    if (!timer) timer = setTimeout(() => { timer = null; detect(); }, 750);
  });
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('pagehide', () => {
    if (!ui) return;
    // Disconnect here so the background never sends an acknowledgement to a closed document.
    const leaving=port;
    port=null;
    try { leaving?.disconnect(); } catch {}
    release();
    pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ui?.card.hidden) cancelPreview();
    else if (!document.hidden && playing && article) mark();
    else if (!document.hidden && ui?.card.hidden) prepareOpening();
  });
})();
