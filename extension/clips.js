// Device-only, bounded fast-resume cache. Keys contain no URL or article text.
// The audio itself can contain private material. Never persist private-window jobs.
const LectorClips = (() => {
  const maxBytes = 24 * 1024 * 1024, lifetime = 24 * 60 * 60 * 1000;
  let database;
  function open() {
    return database ??= new Promise((resolve,reject)=>{
      const req = indexedDB.open('lector-resume',1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('audio');
        req.result.createObjectStore('index');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => reject(req.error || Error('Storage unavailable'));
    });
  }
  async function key(article, line) {
    const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(line));
    return article + '/' + Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function transaction(db,mode) {
    const tx = db.transaction(['index','audio'],mode);
    return [tx.objectStore('index'),tx.objectStore('audio')];
  }
  // Serialize metadata updates with the audio writes. Never read old blobs just
  // to check the cache size. Readers ignore stale entries even before pruning.
  async function put(article,line,clip) {
    if (!article || clip.blob.size>maxBytes) return;
    const id = await key(article,line);
    const [index,audio] = transaction(await open(),'readwrite');
    const now = Date.now();
    const meta = {id,article,at:now,bytes:clip.blob.size};
    index.put(meta,id);
    audio.put(clip,id);
    index.getAll().onsuccess = e => {
      let total = 0, count = 0;
      for (const row of e.target.result.sort((a,b)=>b.at-a.at)) {
        if (row.at < now-lifetime || total+row.bytes > maxBytes || count >= 32) {
          index.delete(row.id); audio.delete(row.id);
        } else { total+=row.bytes; count++; }
      }
    };
  }
  async function get(article,line) {
    const id = await key(article,line);
    const [index,audio] = transaction(await open(),'readonly');
    return new Promise((resolve,reject)=>{
      const meta = index.get(id);
      meta.onerror = () => reject(meta.error);
      meta.onsuccess = () => {
        if (!meta.result || meta.result.at < Date.now()-lifetime) return resolve(null);
        const item = audio.get(id);
        item.onsuccess = () => resolve(item.result);
        item.onerror = () => reject(item.error);
      };
    });
  }
  async function clear(article) {
    const [index,audio] = transaction(await open(),'readwrite');
    if (!article) { index.clear(); audio.clear(); return; }
    index.getAll().onsuccess = e => {
      for (const row of e.target.result) if (row.article===article) {
        index.delete(row.id); audio.delete(row.id);
      }
    };
  }
  return {put,get,clear};
})();
