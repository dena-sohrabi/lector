"""Supply unwritten Persian linking vowels to the narrator only."""
from functools import cache
from pathlib import Path
import re
import unicodedata


@cache
def ezafe():
    import onnxruntime as rt
    from sentencepiece import SentencePieceProcessor
    root = Path(__file__).parent / 'ez'
    sp = SentencePieceProcessor(model_file=str(root / 'spiece.model'))
    options = rt.SessionOptions()
    options.intra_op_num_threads = 2
    session = rt.InferenceSession(str(root / 'model_quantized.onnx'), options,
                                  providers=['CPUExecutionProvider'])
    return sp, session


def pronounce(text, voice=None):
    import numpy as np
    # Keep offsets in the original text for time alignment. Only the synthesis
    # input sees the added kasra / hamza. Each surface word may span many pieces.
    words = text.split()
    if len(words) < 2:
        return text
    sp, session = ezafe()
    ids = [2]
    spans = []
    for word in words:
        plain = ''.join(c for c in unicodedata.normalize('NFKD',word)
                        if unicodedata.category(c) != 'Mn').replace('\u200c', '[ZWNJ]')
        start = len(ids)
        ids.extend(sp.encode(plain))
        spans.append((start,len(ids)))
    ids.append(3)
    if len(ids) > 512:
        return text
    tokens = np.array([ids], np.int64)
    logits = session.run(None, {'input_ids':tokens,'attention_mask':np.ones_like(tokens),
                                'token_type_ids':np.zeros_like(tokens)})[0][0]
    for index,(a,b) in enumerate(spans[:-1]):
        word = words[index]
        if not word[-1].isalpha() or not re.search('[آ-ی]$',word) or word.endswith(('ای','وی','\u200cی','ا','آ')):
            continue
        if not any(score[1] > score[0]+0.7 for score in logits[a:b]):
            continue
        # A silent final heh takes /ye/, a consonant heh takes /e/.
        silent = word.endswith('ه')
        if silent and voice:
            endings = voice.phonemize(word)
            silent = bool(endings and ''.join(endings[-1]).endswith(('e','eː')))
        words[index] += 'ٔ' if silent else 'ِ'
    return ' '.join(words)
