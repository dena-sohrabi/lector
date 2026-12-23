// One local bookmark per unfinished article. Never persist URLs, titles, or prose.
const LectorPosition = (() => {
  let lastHref, normalized;
  function page() {
    const href = location.href;
    if (href === lastHref) return normalized;
    const u = new URL(href);
    if (!/^#!?\//.test(u.hash)) u.hash = '';
    for (const name of [...u.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|msclkid|mc_cid|mc_eid)$/i.test(name)) u.searchParams.delete(name);
    }
    if (!u.port && ['paulgraham.com','www.paulgraham.com'].includes(u.hostname)) {
      u.hostname = 'paulgraham.com';
      u.protocol = 'https:';
    }
    lastHref = href;
    normalized = u.href;
    return normalized;
  }

  // Match a passage even if the publisher added a heading above it.
  function fingerprint(chunk) {
    if (!chunk) return null;
    if (chunk.signature !== undefined) return chunk.signature;
    const text = chunk.text.replace(/\s+/g,' ').trim();
    let h = 2166136261;
    for (let i=0; i<text.length; i++) h = Math.imul(h ^ text.charCodeAt(i),16777619);
    return chunk.signature = h >>> 0;
  }
  function locate(article, saved) {
    if (!saved) return [0,0];
    const {chunks} = article;
    let best = -1, distance = Infinity;
    const matches = c => c && saved.token >= 0 && saved.token < c.tokens.length &&
      fingerprint(c) === saved.passage;
    if (matches(chunks[saved.index]) && chunks[saved.index].before + saved.token === saved.word)
      return [saved.index,saved.token];
    for (let i=0; i<chunks.length; i++) {
      if (!matches(chunks[i])) continue;
      const d = Math.abs(chunks[i].before + saved.token - saved.word);
      if (d < distance) { best = i; distance = d; }
    }
    return best < 0 ? [0,0] : [best,saved.token];
  }

  async function read(url) {
    if (chrome.extension.inIncognitoContext) return {};
    try {
      // The service worker has Web Crypto even when the article uses HTTP.
      const key = await chrome.runtime.sendMessage({to:'position',url});
      if (key) return {key, saved:(await chrome.storage.local.get(key))[key]};
    } catch { /* Playback is still available if storage is unavailable. */ }
    return {};
  }
  function write(place, article, index, token, finished=false) {
    if (!place?.key) return;
    const chunk = article.chunks[index];
    const word = chunk.before + token;
    const saved = finished || !word ? undefined : {
      index, token, word, count:article.count, passage:fingerprint(chunk)
    };
    if (!saved && !place.saved) return;
    if (saved && saved.word === place.saved?.word && saved.passage === place.saved.passage &&
        saved.count === place.saved.count && saved.token === place.saved.token) return;
    place.saved = saved;
    const op = saved ? chrome.storage.local.set({[place.key]:saved}) : chrome.storage.local.remove(place.key);
    op.catch(()=>{});
  }
  return {page, read, locate, write};
})();
