// Keep reading ahead while paused, holding only a rolling queue of audio
// in memory. A small optional local cache survives closing the tab.
(()=>{
const studioAPI=globalThis.browser ?? chrome;
const onEventPage=typeof lectorController==='function';
let engine, pending, current, audio, timer, watchdog, idle, suspended, owner, voiceId;
const cache=new Map();
// One short, silent opening separate from the playing or paused article.
// It borrows the same worker only when the narration queue has enough audio.
let preview, producingPreview, previewIdle;
function discardPreview() {
  clearTimeout(previewIdle);
  if (preview?.player) URL.revokeObjectURL(preview.player.src);
  if (producingPreview) resetEngine();
  preview=null;
}
function previewNext() {
  const job=preview;
  if (!job || job.loading || pending) return;
  let seconds=0;
  for (const text of job.lines) {
    const clip=job.clips.get(keyOf(job.voice,text));
    if (clip && !job.player && text===job.lines[0]) {
      // Prime the browser decoder and seek to the bookmark without playing.
      job.player=prime(job,clip);
    }
    if (!clip && seconds<12) return generate(job.voice,text,job.rate,job);
    if (!clip) break;
    seconds+=clip.duration*clip.speed/job.rate;
  }
  clearTimeout(previewIdle);
  previewIdle=setTimeout(()=>{if(!current && !pending) resetEngine();},20000);
}
async function prepare(msg) {
  if ((current || suspended)?.owner===msg.owner) return;
  discardPreview();
  clearTimeout(idle);
  const job=preview={...msg,clips:new Map(),loading:true};
  if (msg.article) {
    await Promise.all(msg.lines.map(async text=>{
      const key=keyOf(msg.voice,text);
      const clip=await LectorClips.get(msg.article,key).catch(()=>null);
      if (clip && preview===job) job.clips.set(key,clip);
    }));
  }
  if (preview===job) {
    job.loading=false;
    render();
  }
}
const keyOf=(voice,text)=>voice+'\n'+text;
function send(job,type,at) {
  if (job!==current) return;
  if (onEventPage) lectorController(job.job,type,at);
  else studioAPI.runtime.sendMessage({to:'controller',job:job.job,type,at}).catch(()=>stop());
}
function resetEngine() {
  clearTimeout(watchdog);
  engine?.terminate();
  engine=pending=producingPreview=null;
}
function stop(retain=false) {
  clearTimeout(idle);
  clearInterval(timer);
  if (audio) audio.pause();
  if(retain && current) {
    suspended={...current, time:audio?.currentTime || 0};
    // Keep the prepared clips, even after unloading the model to save memory.
    renderSoon();
    idle=setTimeout(()=>{if(!current && !pending) resetEngine();},120000);
  } else {
    suspended=null;
    idle=setTimeout(()=>{
      if (!onEventPage && !current && !suspended && !preview) studioAPI.runtime.sendMessage({to:'idle'}).catch(()=>{});
    },25000);
  }
  current=null;
  if(audio) {
    URL.revokeObjectURL(audio.src);
    audio=null;
  }
}
function fail(reason) {
  if (producingPreview) { discardPreview(); renderSoon(); return; }
  console.error('Lector audio engine',reason);
  if (current) send(current,'error');
  stop();
  resetEngine();
}
function renderSoon() {
  queueMicrotask(render);
}
function render() {
  const job=current || suspended;
  if (!job) return previewNext();
  if (job.loading) return;
  const {voice,lines,rate}=job;
  const first=cache.get(job.key);
  let ready=0, seconds=0;
  for (const text of lines) {
    const clip=cache.get(keyOf(voice,text));
    if(!clip) break;
    seconds+=clip.duration*clip.speed/rate;
    ready++;
  }
  // Start cached jumps immediately. On a cold start, bank several seconds
  // of narration so a long second sentence doesn't cause a playback gap.
  if (current && !audio && first &&
      (job.quick || job.warm || ready===lines.length || ready>=4 || (ready>=2 && seconds>=7))) {
    play(job,first);
  }
  // With playback stopped the synthesizer can build a deeper reserve.
  const goal = suspended ? 120 : 65;
  if (!pending && preview && (seconds>=20 || ready===lines.length)) previewNext();
  if (pending || ready===lines.length || seconds>=goal) {
    if (suspended && !pending) {
      clearTimeout(idle);
      idle=setTimeout(()=>{if(!current) resetEngine();},35000);
    }
    return;
  }
  generate(voice,lines[ready],rate,null);
}
function generated(worker,data) {
  if(worker!==engine || pending!==data.key) return;
  clearTimeout(watchdog);
  const destination=producingPreview;
  pending=producingPreview=null;
  if (destination) {
    if (data.error) discardPreview();
    else if (preview===destination) destination.clips.set(data.key,
      {blob:wav(data.audio,data.rate),duration:data.audio.length/(data.rate||24000),times:data.times,speed:data.speed});
    return render();
  }
  if(data.error) {
    if(current?.key===data.key) return fail(data.error);
    if(current && !audio && cache.has(current.key)) play(current,cache.get(current.key));
    return;
  }
  cache.set(data.key,{blob:wav(data.audio,data.rate),duration:data.audio.length/(data.rate||24000),times:data.times,speed:data.speed});
  const target = current || suspended;
  if (target?.article && target.lines.some(t=>keyOf(target.voice,t)===data.key))
    LectorClips.put(target.article,data.key,cache.get(data.key)).catch(()=>{});
  trim(target);
  render();
}
function generate(voice,text,rate,opening) {
  const key=keyOf(voice,text);
  producingPreview=opening;
  if (!engine) {
    const worker=engine=new Worker('ai/engine.mjs',{type:'module'});
    worker.onerror=e=>{if(worker===engine) fail(e.message)};
    worker.onmessage=({data})=>generated(worker,data);
  }
  pending=key;
  watchdog=setTimeout(()=>fail('The local voice timed out'),60000);
  // Generate less audio at higher reading speeds. Use pitch-preserving playback
  // for the remaining speed change and for previously cached clips.
  engine.postMessage({voice,key,text,speed:Math.min(1.35,Math.max(1,rate))});
}
function trim(job) {
  if(cache.size<=47) return;
  const keep=new Set(job?.lines.map(t=>keyOf(job.voice,t)));
  for(const key of cache.keys()) {
    if(!keep.has(key)) cache.delete(key);
    if(cache.size<=47) break;
  }
}
function wav(samples,rate=24000) {
  const size=samples.length*2;
  const data=new ArrayBuffer(44+size);
  const view=new DataView(data);
  const tag=(i,s)=>[...s].forEach((ch,j)=>view.setUint8(i+j,ch.charCodeAt(0)));
  const u32=(i,x)=>view.setUint32(i,x,true);
  const u16=(i,x)=>view.setUint16(i,x,true);
  tag(0,'RIFF'); u32(4,size+36); tag(8,'WAVEfmt '); u32(16,16);
  u16(20,1); u16(22,1); u32(24,rate); u32(28,rate*2); u16(32,2); u16(34,16);
  tag(36,'data'); u32(40,size);
  const pcm=new Int16Array(data,44);
  for(let i=0;i<samples.length;i++) pcm[i]=Math.round(32767*Math.max(-1,Math.min(1,samples[i])));
  return new Blob([data],{type:'audio/wav'});
}
function prime(job,{blob,times,speed}) {
  const a=new Audio();
  a.preload='auto';
  a.preservesPitch=true;
  a.src=URL.createObjectURL(blob);
  a.playbackRate=job.rate/speed;
  const start=Math.max(0,times.findLastIndex(w=>w.at<=job.offset));
  // Skip excess leading silence. Seek inside already rendered audio when jumping.
  a.currentTime=job.time || Math.max(0,times[start].time-(start?0.035:0.115));
  return a;
}
function play(job,clip) {
  const {times,speed}=clip;
  const a=audio=job.player || prime(job,clip);
  job.player=null;
  a.playbackRate=job.rate/speed;
  let next=Math.max(0,times.findLastIndex(w=>w.at<=job.offset));
  function tick() {
    if (current!==job || a.paused) return;
    let last;
    while(next<times.length && times[next].time<=a.currentTime+0.055) last=times[next++];
    if(last) send(job,'word',last.at);
  }
  a.onplaying=()=>{
    if(current!==job) return;
    send(job,'start');
    clearInterval(timer);
    timer=setInterval(tick,28);
    tick();
  };
  a.onended=()=>{
    if(current!==job) return;
    send(job,'end');
    stop();
  };
  a.play().catch(e=>{if(current===job) fail(e.message)});
}
// Fetch the current and upcoming clips concurrently. Bound storage
// latency and fall back to local synthesis on a cache miss or a storage error.
async function restore(job) {
  const load = async line => {
    const key = keyOf(job.voice,line);
    if (cache.has(key)) return;
    const clip = await LectorClips.get(job.article,key).catch(()=>null);
    if (clip && (current===job || suspended?.job===job.job)) cache.set(key,clip);
  };
  await Promise.race([
    Promise.all(job.lines.slice(0,8).map(load)),
    new Promise(resolve=>setTimeout(resolve,130))
  ]);
  const target = current || suspended;
  if (target?.job!==job.job) return;
  target.loading=false;
  target.warm=cache.has(target.key);
  render();
}
function handleStudio(msg,sender,reply) {
  if (sender.tab && !msg.release) return;
  if(msg.to!=='studio') return;
  if (msg.preview && !sender.tab) {
    prepare(msg).catch(()=>{if (preview?.owner===msg.owner) discardPreview();});
    reply(true);
    return;
  }
  if (msg.cancelOpening && !sender.tab) {
    if (preview?.owner===msg.cancelOpening) {
      discardPreview();
      if (!current && !suspended) { resetEngine(); stop(); }
      else render();
    }
    reply(true);
    return;
  }
  if (msg.noCache && !sender.tab) {
    if (current) current.article=null;
    if (suspended) suspended.article=null;
    reply(true);
    return;
  }
  if(msg.release || msg.removed!==undefined) {
    const source=sender.documentId ?? (sender.tab?.id+'/'+msg.pageId);
    if (preview && (preview.tabId===msg.removed || (msg.release && preview.owner===source))) {
      discardPreview();
      if (!current && !suspended) { resetEngine(); stop(); }
    }
    const job=current || suspended;
    if(job && (msg.removed===job.tabId || (msg.release && job.owner===source))) {
      stop();
      cache.clear();
      resetEngine();
      renderSoon();
    }
    reply(true);
    return;
  }
  if(msg.stop) {
    if(current?.job===msg.job) stop(msg.retain);
    reply(true);
    return;
  }
  if(sender.tab || !msg.lines) return;
  const key=keyOf(msg.voice,msg.lines[0]);
  const time=msg.resume && suspended?.key===key && suspended.owner===msg.owner &&
    suspended.index===msg.index ? suspended.time : 0;
  stop();
  clearTimeout(idle);
  if(owner!==msg.owner || voiceId!==msg.voice) {
    cache.clear();
    owner=msg.owner;
    voiceId=msg.voice;
  }
  let player;
  if (preview?.owner===msg.owner && preview.voice===msg.voice) {
    if (preview.lines[0]===msg.lines[0] && preview.offset===msg.offset && !time) {
      player=preview.player;
      preview.player=null;
    }
    // Promote only matching text. A click mid-render adopts the running job
    // instead of starting the model or the first sentence over.
    for (const text of msg.lines.slice(0,4)) {
      const id=keyOf(msg.voice,text), clip=preview.clips.get(id);
      if (!clip) continue;
      cache.set(id,clip);
      if (msg.article) LectorClips.put(msg.article,id,clip).catch(()=>{});
    }
    if (producingPreview && msg.lines.slice(0,4).some(t=>keyOf(msg.voice,t)===pending))
      producingPreview=null;
    discardPreview();
  } else if (preview && (preview.owner===msg.owner || owner!==preview.owner && !cache.has(key))) {
    discardPreview();
  }
  current={...msg,key,time,player,warm:cache.has(key)};
  trim(current);
  // Avoid waiting for irrelevant work after a seek or a voice change.
  if(!current.warm && pending && pending!==key) resetEngine();
  if (current.article && !current.warm && current.quick) {
    current.loading=true;
    restore(current);
  } else render();
  reply(true);
}
if (onEventPage) globalThis.lectorStudio=handleStudio;
studioAPI.runtime.onMessage.addListener(handleStudio);
})();
