importScripts('clips.js');
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area !== 'local') return;
  if (changes.quickResume?.newValue === false) {
    chrome.runtime.sendMessage({to:'studio',noCache:true}).catch(()=>{});
    LectorClips.clear().catch(()=>{});
  }
  for (const [key,change] of Object.entries(changes)) {
    if (key.startsWith('position:') && !change.newValue) LectorClips.clear(key).catch(()=>{});
  }
});

chrome.action.onClicked.addListener(tab => {
  chrome.tabs.sendMessage(tab.id, 'toggle-lector').catch(() => {});
});

const neural=new Set(['af_heart','af_bella','am_michael','bf_emma','bm_george']);
let creating;
async function ensureStudio() {
  if (creating) return creating;
  creating=(async()=>{
    const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
    if(!contexts.length) await chrome.offscreen.createDocument({
      url:'studio.html', reasons:['AUDIO_PLAYBACK','WORKERS'],
      justification:'Run a dedicated worker to synthesize local narration, play the audio and synchronize highlighting.'
    });
  })();
  try { await creating; } finally { creating=null; }
}

let active;
function interrupt(retain=false) {
  const old=active;
  active=null;
  if(!old) return;
  chrome.runtime.sendMessage({to:'studio',stop:true,retain,job:old.job}).catch(()=>{});
}
function route(item,type,at) {
  if(active!==item) return;
  if(['end','interrupted','cancelled','error'].includes(type)) active=null;
  try { item.port.postMessage({id:item.id,type,at}); }
  catch { if(active===item) interrupt(); }
}
chrome.runtime.onMessage.addListener((msg,sender)=>{
  if(msg.to==='idle' && sender.url===chrome.runtime.getURL('studio.html') && !active) {
    chrome.offscreen.closeDocument().catch(()=>{});
  }
  if(msg.to==='controller' && sender.url===chrome.runtime.getURL('studio.html') && active?.job===msg.job)
    route(active,msg.type,msg.at);
});
async function narrate(item,msg) {
  try {
    await ensureStudio();
    if(active!==item) return;
    const ok=await chrome.runtime.sendMessage({to:'studio',job:item.job,voice:msg.voice,
      article:item.port.sender.tab.incognito ? null : msg.article,
      quick:msg.quick,lines:[msg.text,...msg.upcoming],rate:msg.rate,offset:msg.offset,index:msg.index,
      owner:item.port.sender.documentId,tabId:item.port.sender.tab.id,resume:msg.resume});
    if(!ok) throw Error('Could not start local audio');
  } catch(e) { console.error(e.message); route(item,'error'); }
}
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='lector'||!port.sender.tab) return;
  function stop() { if(active?.port===port) interrupt(); }
  port.onDisconnect.addListener(stop);
  port.onMessage.addListener(msg=>{
    if(msg.stop) { if(active?.port===port) interrupt(msg.retain); return; }
    if(msg.keepAlive || !msg.text) return;
    if(active && active.port!==port) {
      try {active.port.postMessage({type:'interrupted',id:active.id});} catch {}
    }
    interrupt();
    const item=active={port,id:msg.id,job:crypto.randomUUID()};
    if(!neural.has(msg.voice)) return route(item,'error');
    narrate(item,msg);
  });
});

chrome.tabs.onRemoved.addListener(tabId=>{
  chrome.runtime.sendMessage({to:'studio',removed:tabId}).catch(()=>{});
});

chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (msg.to !== 'position' || !sender.tab || sender.tab.incognito || typeof msg.url !== 'string') return;
  crypto.subtle.digest('SHA-256',new TextEncoder().encode(msg.url)).then(bytes=>{
    const hex = Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');
    reply('position:'+hex);
  }).catch(()=>reply(null));
  return true;
});
