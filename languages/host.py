"""Lector's private, stdin/stdout-only language worker. No network or text logs."""
import base64
import functools
import json
from pathlib import Path
import re
import struct
import sys
import time

ROOT = Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
LANGS = {'fa':'pes_Arab', 'ar':'arb_Arab', 'es':'spa_Latn', 'de':'deu_Latn', 'fr':'fra_Latn'}
HEADER = struct.Struct('=I')


@functools.cache
def translator():
    import ctranslate2
    from sentencepiece import SentencePieceProcessor
    directory = ROOT / 'translation'
    sp = SentencePieceProcessor(model_file=str(directory / 'sentencepiece.bpe.model'))
    model = ctranslate2.Translator(str(directory), device='cpu', compute_type='int8',
                                   inter_threads=1, intra_threads=4)
    return sp, model


def translate(lines, lang, context=""):
    if not isinstance(lines, list) or not 1 <= len(lines) <= 8:
        raise ValueError()
    if any(not isinstance(s, str) or not s.strip() or len(s)>512 for s in lines):
        raise ValueError()
    if lang == 'fa':
        from prose import engine
        try:
            # The first batch includes the heading and opening together.
            # Extra metadata here can be mistaken for another passage.
            context = context[:720] if isinstance(context,str) else ''
            heading = context.partition('\n')[0]
            opening = heading == 'Essay title: '+lines[0]
            nearby = heading if opening else context
            segments = [' '.join(line.split()) for line in lines]
            started = time.monotonic()
            try:
                values = engine.translate(segments,nearby)
            except (ValueError, KeyError, TypeError, IndexError, RuntimeError):
                if time.monotonic()-started > 29 or not nearby:
                    raise
                # A malformed response can still have the expected array length.
                # Remove the surrounding text and try the same original strings.
                values = engine.translate(segments,heading if heading != nearby else '',
                                          timeout=30)
            return {'lines':values, 'quality':'prose'}
        except (RuntimeError, ValueError, OSError, KeyError, TypeError, IndexError):
            # Leave room for the smaller CPU model on low-memory devices.
            engine.stop()
    sp, model = translator()
    tokens = [['eng_Latn'] + sp.encode(s, out_type=str) + ['</s>'] for s in lines]
    results = model.translate_batch(
        tokens, target_prefix=[[LANGS[lang]] for _ in tokens], beam_size=3,
        max_input_length=0, max_decoding_length=256, no_repeat_ngram_size=4)
    values = []
    for result in results:
        s = sp.decode(result.hypotheses[0][1:]).strip()
        if lang == 'fa':
            s = s.translate(str.maketrans('يك','یک'))
            s = re.sub(r'\b(ن?می) (?=[آ-ی])', r'\1' + chr(8204), s)
        if lang in ('fa','ar'):
            s = re.sub(r' +([،؛؟.!:])', r'\1', s.replace('?', '؟'))
        if not s:
            raise ValueError('Empty translation')
        values.append(s)
    return {'lines':values, 'quality':'standard'}


@functools.lru_cache(maxsize=1)
def voice(lang):
    from piper_tts import PiperVoice
    directory = {'fa': ROOT/'gyro', 'fa-mana': ROOT/'mana',
                 'fa-ganji': ROOT/'voices'/'fa'}.get(lang, ROOT/'voices'/lang)
    return PiperVoice.load(directory / 'voice.onnx', include_alignments=True)


def speak(text, lang):
    if not isinstance(text, str) or not text.strip() or len(text)>1200:
        raise ValueError()
    text = text.replace('[[','  ').replace(']]','  ')
    narrator = voice(lang)
    spoken = text
    config = None
    if lang in ('fa','fa-mana','fa-ganji'):
        from persian import pronounce
        from piper_tts import SynthesisConfig
        spoken = pronounce(text, narrator)
        config = SynthesisConfig(length_scale={'fa':1.06, 'fa-mana':1.10}.get(lang,1.0),
                                 noise_scale=.50,noise_w_scale=.58,sentence_silence=.15)
    chunks = list(narrator.synthesize(spoken, config, include_alignments=True))
    rate = chunks[0].sample_rate
    pcm = bytearray()
    starts = []
    for chunk in chunks:
        sample = len(pcm)//2
        beginning = True
        for a in chunk.phoneme_alignments or ():
            if a.phoneme == ' ':
                beginning = True
            elif beginning and a.phoneme not in ('_', '^', '$', ',', '.', '!', '?', ':', ';'):
                starts.append(sample/rate)
                beginning = False
            sample += a.num_samples
        pcm.extend(chunk.audio_int16_bytes)
    if not pcm:
        raise ValueError()
    # Map spoken group boundaries onto written words. Numbers and abbreviations
    # sometimes expand, so interpolate over the measured timings in that case.
    words = [m for m in re.finditer(r'\S+',text) if any(c.isalnum() for c in m.group())]
    times = []
    if not starts:
        starts = [0]
    duration = len(pcm)/2/rate
    count = len(starts)
    starts.append(duration)
    for i, word in enumerate(words):
        pos = i*count/len(words)
        j = int(pos)
        at = len(text[:word.start()].encode('utf-16-le'))//2
        times.append({'at':at,'time':round(starts[j]+(starts[j+1]-starts[j])*(pos-j),4)})
    return {'rate':rate,'times':times or [{'at':0,'time':0}], 'pcm':base64.b64encode(pcm).decode('ascii')}


def write(obj):
    raw = json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    sys.stdout.buffer.write(HEADER.pack(len(raw))+raw)
    sys.stdout.buffer.flush()


def process(msg):
    lang = msg.get('lang')
    if msg['op']=='speech' and lang in ('fa-ganji','fa-mana'):
        return speak(msg['text'],lang)
    if lang not in LANGS:
        raise ValueError()
    if msg['op']=='translate':
        result = translate(msg['lines'],lang,msg.get('context',''))
        result['lines'] = [re.sub(r'\s+([،؛؟,.!?])',r'\1',s).strip() for s in result['lines']]
        words = msg.get('words')
        if isinstance(words,list) and len(words)==len(result['lines']):
            try:
                from alignment import align
                result['links'] = [align(tokens,text,lang) for tokens,text in zip(words,result['lines'])]
            except Exception:
                # A missing or incompatible local aligner should leave sentence playback intact.
                result['links'] = []
        return result
    if msg['op']=='speech':
        return speak(msg['text'],lang)
    raise ValueError()


def main():
    while header := sys.stdin.buffer.read(4):
        size, = HEADER.unpack(header)
        if not 0 < size <= 65536:
            return
        msg = json.loads(sys.stdin.buffer.read(size))
        try:
            result = process(msg)
            # Chromium native messaging caps each response at 1 MiB.
            while len(result.get('pcm','')) > 640000:
                write({'id':msg['id'],'part':result['pcm'][:640000]})
                result['pcm'] = result['pcm'][640000:]
            write({'id':msg['id'],**result})
        except Exception as exc:
            write({'id':msg['id'],'error':type(exc).__name__})


if __name__ == '__main__':
    main()
