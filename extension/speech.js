if (typeof importScripts==='function') { importScripts('clips.js'); importScripts('languages.js'); }
const api=globalThis.browser ?? chrome;
const localStudio=typeof document!=='undefined';
const ownerOf=(sender,msg)=>sender.documentId ?? (sender.tab.id+'/'+msg.pageId);
async function sendStudio(msg) {
  if (!localStudio) return api.runtime.sendMessage(msg);
  // Firefox and Safari have an event page with a DOM. Dispatch locally because
  // runtime.sendMessage does not deliver messages back to its own page.
  let response;
  globalThis.lectorStudio(msg,{},value=>{response=value});
  return response;
}
function lectorController(job,type,at) {
  if (active?.job===job) route(active,type,at);
}
api.storage.onChanged.addListener((changes,area)=>{
  if (area !== 'local') return;
  if (changes.quickResume?.newValue === false) {
    sendStudio({to:'studio',noCache:true}).catch(()=>{});
    LectorClips.clear().catch(()=>{});
  }
  for (const [key,change] of Object.entries(changes)) {
    if (key.startsWith('position:') && !change.newValue) LectorClips.clear(key).catch(()=>{});
  }
});

api.action.onClicked.addListener(tab => {
  api.tabs.sendMessage(tab.id, 'toggle-lector').catch(() => {});
});

const neural=new Set(['af_heart','af_bella','am_michael','bf_emma','bm_george']);
let creating;
async function ensureStudio() {
  if (localStudio) return;
  if (creating) return creating;
  creating=(async()=>{
    const contexts=await api.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
    if(!contexts.length) await api.offscreen.createDocument({
      url:'studio.html', reasons:['AUDIO_PLAYBACK','WORKERS'],
      justification:'Run a dedicated worker to synthesize local narration, play the audio and synchronize highlighting.'
    });
  })();
  try { await creating; } finally { creating=null; }
}

// Opening an article is a hint, never a request to interrupt playback.
let opening;
api.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (msg.to!=='opening' || !sender.tab || sender.tab.incognito) return;
  const owner=ownerOf(sender,msg), tabId=sender.tab.id;
  if (msg.cancel) {
    if (opening?.owner===owner) opening=null;
    sendStudio({to:'studio',cancelOpening:owner}).catch(()=>{});
    reply(true);
    return;
  }
  if (!neural.has(msg.voice) || !msg.lines?.length || active?.owner===owner) return;
  const hint=opening={owner,tabId};
  ensureStudio().then(()=>{
    if (opening!==hint) return false;
    return sendStudio({to:'studio',preview:true,owner,tabId,
      lines:msg.lines.slice(0,4),offset:msg.offset,article:msg.article,voice:msg.voice,rate:msg.rate});
  }).then(reply,()=>reply(false));
  return true;
});

let active;
function interrupt(retain=false) {
  const old=active;
  active=null;
  if(!old) return;
  sendStudio({to:'studio',stop:true,retain,job:old.job}).catch(()=>{});
}
function route(item,type,at) {
  if(active!==item) return;
  if(['end','interrupted','cancelled','error'].includes(type)) active=null;
  try { item.port.postMessage({id:item.id,type,at}); }
  catch { if(active===item) interrupt(); }
}
api.runtime.onMessage.addListener((msg,sender)=>{
  if(localStudio) return;
  if(msg.to==='idle' && sender.url===api.runtime.getURL('studio.html') && !active) {
    api.offscreen.closeDocument().catch(()=>{});
  }
  if(msg.to==='controller' && sender.url===api.runtime.getURL('studio.html') && active?.job===msg.job)
    route(active,msg.type,msg.at);
});
async function narrate(item,msg) {
  try {
    await ensureStudio();
    if(active!==item) return;
    const ok=await sendStudio({to:'studio',job:item.job,voice:msg.voice,
      article:item.port.sender.tab.incognito ? null : msg.article,
      quick:msg.quick,lines:[msg.text,...msg.upcoming],rate:msg.rate,offset:msg.offset,index:msg.index,
      owner:item.owner,tabId:item.port.sender.tab.id,resume:msg.resume});
    if(!ok) throw Error('Could not start local audio');
  } catch(e) { console.error(e.message); route(item,'error'); }
}
api.runtime.onConnect.addListener(port=>{
  if(port.name!=='lector'||!port.sender.tab) return;
  function stop() { if(active?.port===port) interrupt(); }
  port.onDisconnect.addListener(stop);
  port.onMessage.addListener(msg=>{
    if(msg.stop) {
      // Firefox may discard the final message if the sender disconnects first.
      if(active?.port===port) interrupt(msg.retain);
      port.disconnect();
      return;
    }
    if(msg.keepAlive || !msg.text) return;
    const owner=ownerOf(port.sender,msg);
    if(opening?.owner===owner) opening=null;
    if(active && active.port!==port) {
      try {active.port.postMessage({type:'interrupted',id:active.id});} catch {}
    }
    interrupt();
    const item=active={port,owner,id:msg.id,job:crypto.randomUUID()};
    if(!neural.has(msg.voice)) return route(item,'error');
    narrate(item,msg);
  });
});

api.tabs.onRemoved.addListener(tabId=>{
  if(opening?.tabId===tabId) opening=null;
  sendStudio({to:'studio',removed:tabId}).catch(()=>{});
});

api.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (msg.to !== 'position' || !sender.tab || sender.tab.incognito || typeof msg.url !== 'string') return;
  crypto.subtle.digest('SHA-256',new TextEncoder().encode(msg.url)).then(bytes=>{
    const hex = Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');
    reply('position:'+hex);
  }).catch(()=>reply(null));
  return true;
});
