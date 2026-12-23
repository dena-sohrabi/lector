// Both English accents share a local dictionary. Each synthesis worker
// receives one request at a time, so it only needs one eSpeak instance.
import {initialize,setVoice,getPhonemes} from './espeak/src/espeak.mjs';
let initialized, current;
export async function phonemize(text,accent) {
  initialized ??= initialize(new URL('./espeak/dist',import.meta.url).href);
  await initialized;
  const name = accent === 'en' ? 'en-gb-x-rp' : 'en-us';
  if (name !== current) {
    await setVoice(name);
    current = name;
  }
  return getPhonemes(text).map(row=>row.phonemes.trim()).filter(Boolean);
}
