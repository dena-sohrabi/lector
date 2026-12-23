(() => {
  if (!document.body || !(document instanceof HTMLDocument)) return;
  const ink=createLectorInk();
  const speeds = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2];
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
  function browsing() {
    if (playing) {
      if (performance.now() < followingUntil) window.scrollTo({top:scrollY,behavior:'instant'});
      followingUntil = 0;
      holdScrollUntil = performance.now() + 5000;
    }
  }
  window.addEventListener('wheel', browsing, {passive:true});
  window.addEventListener('touchmove', browsing, {passive:true});
  window.addEventListener('keydown', e => {
    if (['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)) browsing();
  });
  const readers = [
    ['af_heart','Heart · American'],['af_bella','Bella · American'],
    ['am_michael','Michael · American'],['bf_emma','Emma · British'],['bm_george','George · British']
  ].map(([voiceName,label])=>({voiceName,label}));
  let waiting, timeout;
  const prefs = {speed:1, follow:true, quickResume:true, narrator:'', colors:lectorPalettes[0].slice(1)};
  const stored = chrome.storage.local.get(prefs).then(data => Object.assign(prefs,data));
  function save(key, value) {
    prefs[key] = value;
    chrome.storage.local.set({[key]:value});
  }
  function status(text = '', loading = false) {
    if(loading) ui.message.dataset.busy='true';
    else delete ui.message.dataset.busy;
    ui.message.textContent = text;
    ui.message.hidden = !text;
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
    ui.quickResume.checked = prefs.quickResume;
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
      deep:tone(48,20), hover:tone(52,29), accent:tone(61,41), ink:tone(58,30),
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
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area !== 'local') return;
    if (place?.key && changes[place.key] && ui?.card.hidden) {
      place.saved = changes[place.key].newValue;
      if (article && (!finished || place.saved)) [index,token] = LectorPosition.locate(article,place.saved);
      if (place.saved) finished = false;
      listenLabel();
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
    const inset = 'clamp(14px,3vh,28px)';
    ui.host.style.setProperty('top',atTop ? inset : 'auto','important');
    ui.host.style.setProperty('bottom',atTop ? 'auto' : inset,'important');
  }
  function mark() {
    const chunk = article.chunks[index];
    const r = article.range(chunk,...chunk.tokens[token]);
    if (!r) {
      pause();
      clearMarks();
      article = null;
      status('The page changed. Press play to reload the article.');
      return false;
    }
    ink.show(article.range(chunk),r,prefs.colors);
    if (prefs.follow && !document.hidden && performance.now() >= Math.max(holdScrollUntil,followingUntil)) {
      const b = r.getBoundingClientRect();
      const panel = ui.host.getBoundingClientRect();
      const bottom = b.right > panel.left - 10 ? innerHeight - panel.height - 44 : innerHeight * .82;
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
    resumePoint=retain;
    serial++;
    playing = false;
    clearInterval(keepAlive);
    clearTimeout(waiting);
    clearTimeout(timeout);
    if(ui.message.dataset.busy) status();
    if (port) {
      const old = port;
      port = null;
      try { old.postMessage({stop:true,retain}); old.disconnect(); } catch {}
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
  function speak() {
    if (!playing) return;
    if (!port) {
      port = chrome.runtime.connect({name:'lector'});
      const current = port;
      port.onMessage.addListener(receive);
      port.onDisconnect.addListener(() => {
        if (port === current) failed();
      });
      keepAlive = setInterval(() => port?.postMessage({keepAlive:true}), 20000);
    }
    const chunk = article.chunks[index];
    const offset=token ? chunk.tokens[token][0] : 0;
    if (!mark()) return;
    remember();
    clearTimeout(waiting);
    clearTimeout(timeout);
    timeout=setTimeout(()=>failed('The voice took too long to start. Press play to retry.'),105000);
    waiting=setTimeout(()=>status('Preparing audio with ' + chosen.label.split(' · ')[0] + '…',true),550);
    try {
      port.postMessage({id:++serial, text:chunk.text, voice:chosen.voiceName, index,
        upcoming:article.chunks.slice(index+1,index+41).map(c=>c.text),
        article:prefs.quickResume ? place?.key : null, quick:resumePoint || index>0 || token>0,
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
    article = root && LectorArticle.build(root);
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
    if (finished) { index = token = 0; finished = false; }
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
    followingUntil = holdScrollUntil = 0;
    resumePoint=false;
    finished = false;
    index = i;
    token = j;
    remember();
    status();
    if (resume) start();
    else { mark(); controls(); }
  }
  async function open(play) {
    const panel = ui;
    await ready;
    if (ui !== panel || !ui.card.hidden) return;
    ui.listen.hidden = true;
    ui.card.hidden = false;
    ui.title.textContent = root?.querySelector('h1')?.innerText || document.querySelector('h1')?.innerText || document.title || 'Lector';
    ui.title.title = ui.title.textContent;
    if (play) start();
    else if (load()) { controls(); progress(); }
  }
  function release() {
    try { chrome.runtime.sendMessage({to:'studio',release:true}).catch(()=>{}); } catch {}
  }
  function collapse() {
    release();
    pause();
    dock(false);
    followingUntil = holdScrollUntil = 0;
    clearMarks();
    ui.card.hidden = true;
    ui.listen.hidden = false;
    ui.options.hidden = true;
    ui.settings.setAttribute('aria-expanded','false');
    status();
  }
  function mount() {
    const panel = ui = createLectorPanel();
    ready = LectorPosition.read(url).then(result => {
      if (ui !== panel) return;
      place = result;
      listenLabel();
    });
    document.documentElement.append(ui.host);
    controls();
    colorControls();
    ui.voice.replaceChildren(...readers.map(v=>new Option(v.label,v.voiceName)));
    stored.then(() => { if (ui) { controls(); chooseVoice(); applyColors(prefs.colors); } });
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
      ui.settings.setAttribute('aria-expanded',String(!ui.options.hidden));
    };
    ui.voice.onchange = () => {
      resumePoint=false;
      save('narrator',ui.voice.value);
      chooseVoice();
      if (playing) start();
    };
    ui.quickResume.onchange = () => save('quickResume',ui.quickResume.checked);
    ui.follow.onchange = () => {
      save('follow',ui.follow.checked);
      if (prefs.follow && article && !finished) mark();
    };
    ui.shell.onkeydown = e => {
      if (e.key === 'Escape') {
        if (!ui.options.hidden) ui.settings.click();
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
    if (ui) { collapse(); ui.host.remove(); }
    place = ready = article = root = ui = chosen = null;
    index = token = 0;
    finished = dragging = false;
  }
  chrome.runtime.onMessage.addListener(message => {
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
  window.addEventListener('pagehide', () => { if (ui) { release(); pause(); } });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && playing && article) mark();
  });
})();
