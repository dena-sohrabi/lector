// Keep offsets in the original text nodes. No wrapping, reparenting or HTML replacement.
const LectorArticle = (() => {
  const skip = [
    'script','style','noscript','template','svg','canvas','video','audio','iframe','dialog',
    'nav','aside','footer','button','input','select','textarea','form','pre','figure figcaption',
    '[role="navigation"]','[role="menu"]','[role="dialog"]','[role="banner"]','[role="contentinfo"]',
    '[aria-hidden="true"]','[hidden]','[contenteditable]:not([contenteditable=false])',
    '.byline','.share','.social-share','.related-posts','.newsletter','.advertisement','.comments',
    '[itemprop="author"]','[role="doc-noteref"]','sup.reference','sup:has(a[href^="#"])'
  ].join(',');
  const primary = '[itemprop="articleBody"],.entry-content,.post-content,.article-body,.post-body,.story-body,article';
  const block = 'address,article,blockquote,br,dd,div,dl,dt,figcaption,h1,h2,h3,h4,h5,h6,header,hr,li,main,ol,p,section,td,th,tr,ul';
  const pg = /(^|\.)paulgraham\.com$/i.test(location.hostname);
  const isDate = /^(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}$/i;

  function findRoot(force) {
    if (!document.body || document.designMode === 'on' || document.body.isContentEditable) return;
    if (pg) {
      // The essays are old table layouts with an image heading and BR-separated text.
      const font = [...document.querySelectorAll('td > font[face]')].find(el =>
        el.textContent.length > 200 && el.querySelector('br') &&
        el.querySelectorAll('a').length * 40 < el.textContent.length);
      if (font) return font;
    }
    const candidates = new Map();
    function add(el, score) {
      if (el) candidates.set(el, (candidates.get(el) || 0) + score);
    }
    for (const el of document.querySelectorAll(primary + ',main,[role=main]')) add(el, 0);
    for (const p of [...document.querySelectorAll('p,blockquote')].slice(0, 2500)) {
      const n = p.textContent.trim().length;
      if (n < 45 || p.closest(skip + ',a') || p.isContentEditable) continue;
      let el = p.parentElement;
      for (const factor of [1, .77, .55, .4, .25, .15]) {
        if (!el) break;
        add(el, factor * Math.min(800, n));
        el = el.parentElement;
      }
    }
    let best, high = force ? 0 : 210;
    for (const [el, n] of candidates) {
      if (el.closest(skip) || el.isContentEditable) continue;
      const semantic = el.matches(primary);
      let score = n * (semantic ? 1.65 : el.matches('main,[role=main]') ? 1.25 : 1);
      if (semantic && !n && el.childElementCount < 200) score = Math.min(350, el.textContent.length * .55);
      if (score <= high || !el.getClientRects().length) continue;
      const links = [...el.querySelectorAll('a')].reduce((sum, a) => sum + a.textContent.length, 0);
      if (links > el.textContent.length * .46) continue;
      if (!force && el.querySelectorAll('article').length > 2) continue;
      best = el;
      high = score;
    }
    return best || (force && (document.querySelector('main') || document.body));
  }

  // Keep the original token numbers for speech timestamps and bookmarks.
  // A phrase is one painted range even across an inline element or line wrap.
  const particles = [
    [/^(?:go|goes|going|went|gone|come|comes|came|coming)$/, /^(?:on|out|back|in|up|over|through|away|off|down|along|across|around)$/],
    [/^(?:carry|carries|carried|carrying|keep|keeps|keeping|kept|move|moves|moved|moving|hold|holds|holding|held|hang|hangs|hanging|hung)$/, /^on$/],
    [/^(?:take|takes|taking|took|taken|put|puts|putting|turn|turns|turning|turned|get|gets|got|gotten|getting)$/, /^(?:on|off|up|down|out|over|back|away)$/],
    [/^(?:give|gives|giving|gave|given|look|looks|looking|looked|pick|picks|picking|picked|set|sets|setting|bring|brings|bringing|brought)$/, /^(?:up|out)$/],
    [/^(?:find|finds|finding|found|work|works|worked|working|figure|figures|figuring|figured|run|runs|ran|running|point|points|pointed|pointing)$/, /^out$/]
  ];
  function phraseRanges(text,tokens) {
    const ranges=[];
    for(let i=0;i<tokens.length-1;i++) {
      const [a,b]=tokens[i], [c,d]=tokens[i+1];
      if(!/^\s+$/.test(text.slice(b,c))) continue;
      const verb=text.slice(a,b).toLowerCase();
      const next=text.slice(c,d).toLowerCase().replace(/[^a-z]+$/,'');
      if(particles.some(([v,particle])=>v.test(verb) && particle.test(next))) {
        ranges[i]=ranges[i+1]=[i,i+1];
        i++;
      }
    }
    return ranges;
  }

  function build(root, limitChunks = Infinity) {
    const lang = root.closest('[lang]')?.lang || (pg ? 'en-US' : navigator.language);
    let locale;
    try { locale = Intl.getCanonicalLocales(lang)[0]; } catch { locale = navigator.language; }
    const sentences = new Intl.Segmenter(locale, {granularity:'sentence'});
    const words = new Intl.Segmenter(locale, {granularity:'word'});
    const chunks = [];
    const positions = new WeakMap();
    let raw = '', parts = [], count = 0;
    function flush() {
      if (raw.trim() && !(pg && isDate.test(raw.trim()))) {
        const first = chunks.length;
        for (const {index, segment} of sentences.segment(raw)) {
          if (chunks.length >= limitChunks) break;
          let start = index + segment.length - segment.trimStart().length;
          const limit = index + segment.trimEnd().length;
          const text = raw.slice(start, limit);
          const tokens = [];
          for (const w of words.segment(text)) {
            if (!w.isWordLike) continue;
            // Keep speech offsets and bookmark numbering tied to words.
            // Extend only their painted and clickable ends, even across inline tags.
            const endOfWord = w.index + w.segment.length;
            const trailing = text.slice(endOfWord).match(/^[.,!?;:…。，、！？：；؟،؛۔‽‼⁇⁈⁉"'’”»›\p{Pe}\p{Pf}]+/u);
            tokens.push([w.index, endOfWord + (trailing?.[0].length || 0)]);
          }
          const phrases=phraseRanges(text,tokens);
          // Keep normal sentences intact. Only split unusually long ones at
          // word boundaries, never on a comma alone or inside a verb pair.
          const sentenceFirst=chunks.length;
          for(let first=0;first<tokens.length && chunks.length<limitChunks;) {
            const from=first ? tokens[first][0] : 0;
            let next=tokens.length;
            if(text.length-from>400) {
              next=first+1;
              while(next<tokens.length && tokens[next][1]-from<=360) next++;
              if(phrases[next]?.[0]===next-1) next=next>first+1 ? next-1 : next+1;
            }
            const end=next===tokens.length ? text.length : tokens[next][0];
            const local=tokens.slice(first,next).map(([a,b])=>[a-from,b-from]);
            const groups=phrases.slice(first,next).map(([a,b])=>[a-first,b-first]);
            chunks.push({parts,start:start+from,text:text.slice(from,end).trimEnd(),
                         tokens:local,groups,before:count,sentenceStart:index});
            count+=local.length;
            first=next;
          }
          for(let i=sentenceFirst;i<chunks.length;i++) {
            chunks[i].sentenceFirst=sentenceFirst;
            chunks[i].sentenceLast=chunks.length-1;
          }
        }
        for (const part of parts) positions.set(part.node, {base:part.base, first, last:chunks.length});
      }
      raw = '';
      parts = [];
    }
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.length || (!raw && !node.data.trim())) return;
        parts.push({node, base:raw.length});
        raw += node.data.replace(/\s/g, ' ');
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches(skip) || node.isContentEditable) return;
        if (pg && node.tagName === 'FONT' && /^\[\d+\]$/.test(node.textContent.trim())) return;
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
        const boundary = node.matches(block);
        if (boundary) flush();
        for (const child of node.childNodes) {
          if (chunks.length >= limitChunks) break;
          visit(child);
        }
        if (boundary) flush();
      }
    }
    visit(root);
    flush();
    function range(chunk, from = 0, to = chunk.text.length) {
      const a = chunk.start + from, b = chunk.start + to;
      const left = chunk.parts.findLast(p => p.base <= a);
      const right = chunk.parts.findLast(p => p.base < b);
      if (!left?.node.isConnected || !right?.node.isConnected ||
          a - left.base > left.node.length || b - right.base > right.node.length) return null;
      const r = new Range();
      r.setStart(left.node, a - left.base);
      r.setEnd(right.node, b - right.base);
      return r;
    }
    function sentenceRange(chunk) {
      const first=chunks[chunk.sentenceFirst],last=chunks[chunk.sentenceLast];
      return range(first,0,last.start+last.text.length-first.start);
    }
    function hit(x, y) {
      const point = document.caretPositionFromPoint?.(x, y);
      const caret = point ? {startContainer:point.offsetNode,startOffset:point.offset}
        : document.caretRangeFromPoint?.(x, y);
      if (!caret) return;
      const info = positions.get(caret.startContainer);
      if (!info) return;
      const offset = info.base + caret.startOffset;
      for (let i = info.first; i < info.last; i++) {
        const chunk = chunks[i];
        if (chunk.start + chunk.text.length < offset) continue;
        const pos = offset - chunk.start;
        const token = chunk.tokens.findIndex(([,end]) => end >= pos);
        const j = token < 0 ? chunk.tokens.length - 1 : token;
        // A caret can also snap to the nearest line from a click in the margin.
        const r = range(chunk, ...chunk.tokens[j]);
        if (r && [...r.getClientRects()].some(b => x >= b.left-5 && x <= b.right+5 && y >= b.top-2 && y <= b.bottom+2))
          return [i, j];
      }
    }
    return {chunks, count, range, sentenceRange, hit, locale, root};
  }
  return {findRoot, build};
})();
