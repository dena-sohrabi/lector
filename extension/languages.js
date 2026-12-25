// Only the extension's own service worker holds the native connections.
importScripts('translation-cache.js');
const languageCodes = new Set(['fa','es','ar','de','fr']);
function localChannel(op) {
  let link, idle, id=0;
  const requests=new Map();
  function close(port) {
    if(link!==port) return;
    link=null;
    clearTimeout(idle);
    for(const entry of requests.values()) {
      clearTimeout(entry.timer);
      entry.done({error:'offline'});
    }
    requests.clear();
    port.disconnect();
  }
  function connect() {
    const port=chrome.runtime.connectNative('org.lector.languages');
    port.onDisconnect.addListener(()=>{
      void chrome.runtime.lastError;
      close(port);
    });
    port.onMessage.addListener(msg=>{
      if(link!==port) return;
      const item=requests.get(msg.id);
      if(!item) return;
      if(msg.part) { item.parts.push(msg.part); return; }
      clearTimeout(item.timer);
      requests.delete(msg.id);
      if(item.parts.length) msg.pcm=item.parts.join('')+msg.pcm;
      item.done(msg);
      if(!requests.size) idle=setTimeout(()=>close(port),65000);
    });
    return port;
  }
  return (payload,done)=>{
    clearTimeout(idle);
    try {
      const port=link??=connect();
      const seq=++id;
      requests.set(seq,{done,parts:[],timer:setTimeout(()=>close(port),90000)});
      port.postMessage({...payload,op,id:seq});
    } catch {
      if(link) close(link);
      else done({error:'offline'});
    }
  };
}
const localTranslate=localChannel('translate');
chrome.runtime.onMessage.addListener((msg,sender,done)=>{
  if(sender.id!==chrome.runtime.id || !msg) return;
  const cacheable=sender.tab && !sender.tab.incognito && !chrome.extension?.inIncognitoContext &&
    typeof msg.article==='string' && /^position:[a-f0-9]{64}$/.test(msg.article) && languageCodes.has(msg.lang);
  if(msg.to==='translationLookup' && sender.tab) {
    if(!cacheable || !Array.isArray(msg.rows) || msg.rows.length>96) {done([]);return}
    LectorTranslations.lookup(msg.article,msg.lang,msg.rows).then(done,()=>done([]));
    return true;
  }
  if(msg.to==='translate' && languageCodes.has(msg.lang) && sender.tab && Array.isArray(msg.lines) && msg.lines.length<=8 &&
     msg.lines.every(s=>typeof s==='string' && s.length<=512)) {
    const words=Array.isArray(msg.words) && msg.words.length===msg.lines.length &&
      msg.words.every(row=>Array.isArray(row) && row.length<=256 &&
        row.every(s=>typeof s==='string') && row.join('').length<=512) ? msg.words : undefined;
    const stamp=LectorTranslations.generation;
    const receive=async reply=>{
      if(cacheable && Array.isArray(msg.rows) && msg.rows.length===msg.lines.length) {
        try {await LectorTranslations.put(msg.article,msg.lang,msg.rows,reply,stamp)} catch { /* Optional storage. */ }
      }
      done(reply);
    };
    localTranslate({lang:msg.lang,lines:msg.lines,words,context:typeof msg.context==='string'?msg.context.slice(0,720):''},receive);
    return true;
  }
});

// Deliver packaged fonts as bytes, so an article's font-src policy cannot
// block them. No font files or arbitrary extension URLs are exposed to pages.
chrome.runtime.onMessage.addListener((msg,sender,done)=>{
  if(msg?.to!=='readerFonts' || sender.id!==chrome.runtime.id || !sender.tab) return;
  Promise.all(['AlloVariable','Vazirmatn'].map(async name=>{
    const response=await fetch(chrome.runtime.getURL('fonts/'+name+'.woff2'));
    const bytes=new Uint8Array(await response.arrayBuffer());
    let binary='';
    for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(binary);
  })).then(done,()=>done(null));
  return true;
});
