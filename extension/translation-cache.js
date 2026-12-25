// Only the extension worker opens this database. No source text or URLs are keys.
const LectorTranslations=(()=>{
  let database, generation=0;
  const limit=12000;
  function open(){
    if(!database) database=new Promise((resolve,reject)=>{
      const req=indexedDB.open('lector-translations',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('passages').createIndex('at','at');
      req.onerror=req.onblocked=()=>reject(req.error || Error('Storage unavailable'));
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>{db.close();database=null};
        resolve(db);
      };
    }).catch(e=>{database=null;throw e});
    return database;
  }
  async function key(article,lang,row){
    // Token boundaries affect click-to-seek. Persian also depends on nearby text.
    const input=JSON.stringify([1,article,lang,row]);
    return crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
  }
  function complete(tx){
    return new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error || Error('Cache unavailable'));
    });
  }
  async function enabled(){
    return (await chrome.storage.local.get({saveTranslations:true})).saveTranslations;
  }
  async function lookup(article,lang,rows){
    const stamp=generation;
    if(!await enabled()) return [];
    const ids=await Promise.all(rows.map(row=>key(article,lang,row)));
    const db=await open();
    if(stamp!==generation) return [];
    const tx=db.transaction('passages','readonly'),out=new Array(ids.length);
    ids.forEach((id,i)=>{
      const req=tx.objectStore('passages').get(id);
      req.onsuccess=()=>{out[i]=req.result};
    });
    await complete(tx);
    return stamp===generation ? out : [];
  }
  async function put(article,lang,rows,reply,stamp){
    if(stamp!==generation || !await enabled()) return;
    if(!Array.isArray(reply?.lines) || reply.lines.length!==rows.length ||
       !reply.lines.every(s=>typeof s==='string' && s.trim() && s.length<=4096)) return;
    const ids=await Promise.all(rows.map(row=>key(article,lang,row)));
    const db=await open();
    if(stamp!==generation) return;
    const tx=db.transaction('passages','readwrite'),store=tx.objectStore('passages');
    ids.forEach((id,i)=>{
      const backward=reply.links?.[i]?.backward;
      const links=Array.isArray(backward) && backward.length<=1024 ? {backward} : undefined;
      store.put({text:reply.lines[i],links,quality:reply.quality==='prose'?'prose':'standard',at:Date.now()},id);
    });
    const count=store.count();
    count.onsuccess=()=>{
      let remove=count.result-limit;
      if(remove<=0) return;
      const req=store.index('at').openKeyCursor();
      req.onsuccess=()=>{
        const cursor=req.result;
        if(!cursor) return;
        store.delete(cursor.primaryKey);
        if(--remove>0) cursor.continue();
      };
    };
    await complete(tx);
  }
  async function clear(){
    generation++;
    const db=await open();
    const tx=db.transaction('passages','readwrite');
    tx.objectStore('passages').clear();
    await complete(tx);
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local' && changes.saveTranslations?.newValue===false) clear().catch(()=>{});
  });
  return {lookup,put,get generation(){return generation}};
})();
