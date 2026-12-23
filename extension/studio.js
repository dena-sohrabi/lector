// Keep reading ahead while paused, holding only a rolling queue of audio
// in memory. A small optional local cache survives closing the tab.
let engine, pending, current, audio, timer, watchdog, idle, suspended, owner, voiceId;
const cache=new Map();
const keyOf=(voice,text)=>voice+'\n'+text;
function send(job,type,at) {
  if (job===current)
    chrome.runtime.sendMessage({to:'controller',job:job.job,type,at}).catch(()=>stop());
}
function resetEngine() {
  clearTimeout(watchdog);
  engine?.terminate();
  engine=pending=null;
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
      if (!current && !suspended) chrome.runtime.sendMessage({to:'idle'}).catch(()=>{});
    },25000);
  }
  current=null;
  if(audio) {
    URL.revokeObjectURL(audio.src);
    audio=null;
  }
}
function fail(reason) {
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
  if (!job || job.loading) return;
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
  if (pending || ready===lines.length || seconds>=goal) {
    if (suspended && !pending) {
      clearTimeout(idle);
      idle=setTimeout(()=>{if(!current) resetEngine();},35000);
    }
    return;
  }
  const text=lines[ready], key=keyOf(voice,text);
  if (!engine) {
    const worker=engine=new Worker('ai/engine.mjs',{type:'module'});
    worker.onerror=e=>{if(worker===engine) fail(e.message)};
    worker.onmessage=({data})=>{
      if(worker!==engine || pending!==data.key) return;
      clearTimeout(watchdog);
      pending=null;
      if(data.error) {
        if(current?.key===data.key) return fail(data.error);
        if(current && !audio && cache.has(current.key)) play(current,cache.get(current.key));
        return;
      }
      cache.set(data.key,{blob:wav(data.audio),duration:data.audio.length/24000,times:data.times,speed:data.speed});
      const target = current || suspended;
      if (target?.article && target.lines.some(t=>keyOf(target.voice,t)===data.key))
        LectorClips.put(target.article,data.key,cache.get(data.key)).catch(()=>{});
      trim(target);
      render();
    };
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
function wav(samples) {
  const size=samples.length*2;
  const data=new ArrayBuffer(44+size);
  const view=new DataView(data);
  const tag=(i,s)=>[...s].forEach((ch,j)=>view.setUint8(i+j,ch.charCodeAt(0)));
  const u32=(i,x)=>view.setUint32(i,x,true);
  const u16=(i,x)=>view.setUint16(i,x,true);
  tag(0,'RIFF'); u32(4,size+36); tag(8,'WAVEfmt '); u32(16,16);
  u16(20,1); u16(22,1); u32(24,24000); u32(28,48000); u16(32,2); u16(34,16);
  tag(36,'data'); u32(40,size);
  const pcm=new Int16Array(data,44);
  for(let i=0;i<samples.length;i++) pcm[i]=Math.round(32767*Math.max(-1,Math.min(1,samples[i])));
  return new Blob([data],{type:'audio/wav'});
}
function play(job,{blob,times,speed}) {
  const a=audio=new Audio();
  a.preload='auto';
  a.preservesPitch=true;
  a.src=URL.createObjectURL(blob);
  a.playbackRate=job.rate/speed;
  const start=Math.max(0,times.findLastIndex(w=>w.at<=job.offset));
  // Skip excess leading silence. Seek inside already rendered audio when jumping.
  a.currentTime=job.time || Math.max(0,times[start].time-(start?0.035:0.115));
  let next=start;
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
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg.to!=='studio') return;
  if (msg.noCache && !sender.tab) {
    if (current) current.article=null;
    if (suspended) suspended.article=null;
    reply(true);
    return;
  }
  if(msg.release || msg.removed!==undefined) {
    const job=current || suspended;
    if(job && (msg.removed===job.tabId || (msg.release && job.owner===sender.documentId))) {
      stop();
      cache.clear();
      resetEngine();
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
  current={...msg,key,time,warm:cache.has(key)};
  trim(current);
  // Avoid waiting for irrelevant work after a seek or a voice change.
  if(!current.warm && pending && pending!==key) resetEngine();
  if (current.article && !current.warm && current.quick) {
    current.loading=true;
    restore(current);
  } else render();
  reply(true);
});
