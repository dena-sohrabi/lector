import {phonemize} from './phonemizer.mjs';
import vocab from './vocab.mjs';
import * as ort from './ort.wasm.min.mjs';

// Leave CPU time for the page and audio handoff while preparing the next line.
ort.env.wasm.numThreads = self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
  ? Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 8) / 4))) : 1;
ort.env.wasm.wasmPaths = new URL('./',import.meta.url).href;
ort.env.logLevel = 'error';
const model = ort.InferenceSession.create(new URL('./reader.onnx',import.meta.url).href, {
  executionProviders:['wasm'], graphOptimizationLevel:'all'
});
const styles = new Map();
const wordSplitter = new Intl.Segmenter('en',{granularity:'word'});
async function phones(text, accent) {
  const spoken = text.replace(/[’‘]/g,"'").replace(/\bChatGPT\b/gi,'Chat G P T')
    .replace(/\bOpenAI\b/gi,'Open A I').replace(/\bAI\b/g,'A I')
    .replace(/(?<=\d),(?=\d)/g,'').replace(/\$(\d+(?:\.\d+)?)/g,'$1 dollars')
    .replace(/\b(19|20)([1-9]\d)\b/g,'$1 $2').replace(/\s+/g,' ').trim();
  if (!spoken) return '';
  const ipa = (await phonemize(spoken,accent)).join(' ');
  return Array.from(ipa.replaceAll('r','ɹ').replaceAll('ʲ','j').replaceAll('x','k')
    .replaceAll('ɬ','l')).filter(ch=>Object.hasOwn(vocab,ch)).join('').trim();
}

// eSpeak can join two words or expand a number. Align individual pronunciations
// against the full phrase to keep its natural stress and locate the original words.
function align(a,b) {
  const n = a.length, m = b.length;
  const d = Array.from({length:n+1},()=>new Uint16Array(m+1));
  for (let i=0;i<=n;i++) d[i][0]=i;
  for (let j=0;j<=m;j++) d[0][j]=j;
  for(let i=1;i<=n;i++) for(let j=1;j<=m;j++)
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
  const map=[];
  let i=n,j=m;
  while (i || j) {
    map[i]=j;
    if(i && j && d[i][j]===d[i-1][j-1]+Number(a[i-1]!==b[j-1])) {i--;j--;}
    else if(i && d[i][j]===d[i-1][j]+1) i--;
    else j--;
  }
  map[0]=0;
  return map;
}
async function encode(text,accent) {
  let seq='', words=[];
  const punct=/(?:[;!?…—“”"()]|[.,:](?!\d)|\s[-–]\s)+/gu;
  let start=0;
  async function phrase(end) {
    const raw=text.slice(start,end);
    const tokens=[...wordSplitter.segment(raw)].filter(x=>x.isWordLike);
    if (!tokens.length) return;
    if (seq && (/^\s/.test(raw) || /[,:;.!?—]$/.test(seq))) seq+=' ';
    const full=await phones(raw,accent);
    let indices=Array.from(full.matchAll(/\S+/g),x=>x.index);
    if(indices.length!==tokens.length || /\d/.test(raw)) {
      let ref='';
      const starts=[];
      for (const t of tokens) {
        if(ref) ref+=' ';
        starts.push(ref.length);
        ref+=await phones(t.segment,accent);
      }
      const mapping = align(ref,full);
      indices=starts.map(i=>mapping[i]);
    }
    tokens.forEach((t,i)=>words.push({at:start+t.index,idx:1+seq.length+indices[i]}));
    seq+=full;
  }
  for(const match of text.matchAll(punct)) {
    await phrase(match.index);
    const sep=match[0].trim().replace(/[-–]/g,'—');
    seq+=sep;
    start=match.index+match[0].length;
  }
  await phrase(text.length);
  if(!seq || !words.length) throw Error('Empty pronunciation');
  return {seq,words};
}
async function synth(text,voice,speed) {
  const {seq,words}=await encode(text,voice[0]==='b'?'en':'en-us');
  if (seq.length>508) {
    const mid=words.find(w=>w.idx>250)?.at || Math.floor(text.length/2);
    const split=mid>0 && mid<text.length ? mid : Math.floor(text.length/2);
    if (!split) throw Error('Pronunciation too long');
    const a=await synth(text.slice(0,split),voice,speed), b=await synth(text.slice(split),voice,speed);
    const audio=new Float32Array(a.audio.length+b.audio.length);
    audio.set(a.audio); audio.set(b.audio,a.audio.length);
    return {audio,times:[...a.times,...b.times.map(w=>({at:w.at+split,time:w.time+a.audio.length/24000}))]};
  }
  if (!styles.has(voice)) {
    const file = await fetch(new URL(voice+'.bin',import.meta.url));
    styles.set(voice,new Float32Array(await file.arrayBuffer()));
  }
  const style=styles.get(voice);
  const slot=Math.min(seq.length,style.length/256-1)*256;
  const ids=BigInt64Array.from([0,...Array.from(seq,ch=>vocab[ch]),0],BigInt);
  const session=await model;
  const output=await session.run({
    input_ids:new ort.Tensor('int64',ids,[1,ids.length]),
    style:new ort.Tensor('float32',style.slice(slot,slot+256),[1,256]),
    speed:new ort.Tensor('float32',Float32Array.of(speed),[1])
  });
  const audio=output[session.outputNames[0]].data;
  const frames=output['/encoder/Gather_output_0'].data;
  const offsets=[0];
  for(const f of frames) offsets.push(offsets.at(-1)+Number(f));
  const secondsPerFrame=audio.length/24000/offsets.at(-1);
  const times=words.map(w=>({at:w.at,time:offsets[w.idx]*secondsPerFrame}));
  return {audio,times};
}
self.onmessage=async e=>{
  const {key,text,voice,speed=1}=e.data;
  try {
    const {audio,times}=await synth(text,voice,speed);
    self.postMessage({key,audio,times,speed},[audio.buffer]);
  } catch(error) {
    self.postMessage({key,error:String(error)});
  }
};
