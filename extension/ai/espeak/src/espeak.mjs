// Modified for Lector. Only local extension files are loaded.
import createEspeakModule from '../dist/wasm/espeak-ng.mjs';
import {
  espeakCHARS_AUTO,
  espeakPHONEMES_IPA,
  AUDIO_OUTPUT_SYNCHRONOUS,
  decodeTerminator,
} from './constants.mjs';

// The virtual filesystem path bucket files get written under (matches the
// path passed to espeak_Initialize below).
const ESPEAK_DATA_VIRTUAL_PATH = '/espeak-ng-data';

const isNode = typeof globalThis.process?.versions?.node === 'string' && globalThis.process?.type !== 'renderer';

let Module = null;
let manifest = null;
let dataDir = null; // base dir/URL for dist/data/ (bucket files + manifest.json)
let espeak_SetVoiceByName = null;
let espeak_TextToPhonemesWithTerminator = null;
const loadedBuckets = new Set();

// Fetches (browser) or reads (Node) one asset, returning its bytes.
async function readAsset(url) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(await readFile(url));
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

function virtualDirname(virtualPath) {
  const idx = virtualPath.lastIndexOf('/');
  return idx <= 0 ? '/' : virtualPath.slice(0, idx);
}

// Fetches/reads one bucket blob and writes each of its contained files into
// MEMFS at their original relative path under ESPEAK_DATA_VIRTUAL_PATH.
async function loadBucket(bucket) {
  const bytes = await readAsset(`${dataDir}/${bucket.path}`);
  for (const [relPath, { offset, length }] of Object.entries(bucket.files)) {
    const virtualPath = `${ESPEAK_DATA_VIRTUAL_PATH}/${relPath}`;
    Module.FS.mkdirTree(virtualDirname(virtualPath));
    Module.FS.writeFile(virtualPath, bytes.subarray(offset, offset + length));
  }
}

// In Node, defaults to this package's own installed `dist/` directory, so
// `initialize()` works with no arguments after `npm install`. There's no
// sensible default outside Node (no "install location" to resolve relative
// to) — browser/bundler callers must always pass an explicit distDir.
async function defaultDistDir() {
  if (!isNode) {
    throw new Error(
      'initialize() requires an explicit distDir argument outside Node.js ' +
        "(e.g. a URL to wherever this package's dist/ directory is served from)."
    );
  }
  const { fileURLToPath } = await import('node:url');
  return fileURLToPath(new URL('../dist', import.meta.url));
}

async function fetchManifest(dir) {
  const bytes = await readAsset(`${dir}/manifest.json`);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function initialize(distDir) {
  if (Module) return;

  const base = (distDir ?? (await defaultDistDir())).replace(/\/+$/, '');
  dataDir = `${base}/data`;

  manifest = await fetchManifest(dataDir);

  const loadedModule = await createEspeakModule({
    locateFile: (filename) => `${base}/wasm/${filename}`,
  });

  Module = loadedModule;
  await loadBucket(manifest.core);

  const init = Module.cwrap('espeak_Initialize', 'number', ['number', 'number', 'string', 'number']);
  const rc = init(AUDIO_OUTPUT_SYNCHRONOUS, 0, ESPEAK_DATA_VIRTUAL_PATH, 0);
  if (rc < 0) {
    throw new Error('Failed to initialize espeak-ng');
  }

  espeak_SetVoiceByName = Module.cwrap('espeak_SetVoiceByName', 'number', ['string']);
  espeak_TextToPhonemesWithTerminator = Module.cwrap(
    'espeak_TextToPhonemesWithTerminator',
    'string',
    ['number', 'number', 'number', 'number']
  );
}

function requireInitialized() {
  if (!Module) {
    throw new Error('espeak-ng is not initialized — call initialize(distDir) first.');
  }
}

/**
 * Mirrors espeakbridge.c's py_set_voice(voice), except async: sets the
 * active espeak-ng voice by name (e.g. "en-us", "es-419", "pt-br"), fetching
 * and mounting its bucket's language data on first use (a no-op on
 * subsequent calls for a voice in an already-loaded bucket). Throws/rejects
 * if the voice is unknown or wasn't bundled into this build.
 * @param {string} voice
 */
export async function setVoice(voice) {
  requireInitialized();

  const bucketName = manifest.voiceToBucket[voice];
  if (!bucketName) {
    throw new Error(`Unknown or unbundled voice: ${voice}`);
  }
  if (!loadedBuckets.has(bucketName)) {
    await loadBucket(manifest.buckets[bucketName]);
    loadedBuckets.add(bucketName);
  }

  if (espeak_SetVoiceByName(voice) !== 0 /* EE_OK */) {
    throw new Error(`Failed to set voice: ${voice}`);
  }
}

/**
 * Mirrors espeakbridge.c's py_get_phonemes(text): runs the
 * `while (text != NULL) { espeak_TextToPhonemesWithTerminator(...) }` loop
 * internally (using espeakCHARS_AUTO / espeakPHONEMES_IPA, matching both
 * piper-phonemize and espeakbridge.c) and returns one entry per clause. No
 * wasm pointers reach the caller — all heap allocation is freed before this
 * function returns. Synchronous — no I/O happens here.
 *
 * @param {string} text
 * @returns {Array<{ phonemes: string, terminator: string, isSentenceEnd: boolean }>}
 */
export function getPhonemes(text) {
  requireInitialized();

  const bytes = Module.lengthBytesUTF8(text) + 1;
  const textPtr = Module._malloc(bytes);
  Module.stringToUTF8(text, textPtr, bytes);

  const textPtrCell = Module._malloc(4); // holds the in/out `const void **textptr`
  Module.setValue(textPtrCell, textPtr, 'i32');
  const terminatorCell = Module._malloc(4); // holds the out `int *terminator`

  const results = [];
  try {
    while (Module.getValue(textPtrCell, 'i32') !== 0) {
      const phonemes = espeak_TextToPhonemesWithTerminator(
        textPtrCell,
        espeakCHARS_AUTO,
        espeakPHONEMES_IPA,
        terminatorCell
      );
      const terminator = Module.getValue(terminatorCell, 'i32');
      results.push({ phonemes: phonemes ?? '', ...decodeTerminator(terminator) });
    }
  } finally {
    Module._free(textPtr);
    Module._free(textPtrCell);
    Module._free(terminatorCell);
  }
  return results;
}
