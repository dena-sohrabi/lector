"""Local bilingual word links. Indices always refer to the displayed tokens."""
from functools import cache
from pathlib import Path
import re
import unicodedata

import numpy as np


@cache
def model():
    import onnxruntime as rt
    root = Path(__file__).parent / 'align'
    vocab = {s.rstrip('\n'): i for i,s in enumerate((root/'vocab.txt').open(encoding='utf8'))}
    opts = rt.SessionOptions()
    opts.intra_op_num_threads = 2
    session = rt.InferenceSession(str(root/'model.onnx'), opts, providers=['CPUExecutionProvider'])
    return vocab, session


def pieces(word, vocab):
    if len(word) > 100:
        return [vocab['[UNK]']]
    ids = []
    start = 0
    while start < len(word):
        for end in range(len(word), start, -1):
            piece = ('##' if start else '') + word[start:end]
            if piece in vocab:
                ids.append(vocab[piece])
                start = end
                break
        else:
            return [vocab['[UNK]']]
    return ids


def encode(words, vocab):
    ids, owners = [vocab['[CLS]']], []
    for index, word in enumerate(words):
        word = ''.join(c for c in unicodedata.normalize('NFC', word)
                       if unicodedata.category(c) not in ('Cf', 'Mn'))
        for unit in re.findall(r'\w+|[^\w\s]',word):
            tokens = pieces(unit,vocab)
            ids.extend(tokens)
            # Punctuation supplies context but can never win an alignment.
            owners.extend([index if unit[0].isalnum() else -1]*len(tokens))
    return ids+[vocab['[SEP]']], np.array(owners)


def align(source, text, lang='fa'):
    if not source:
        return None
    target = text.split()
    vocab, session = model()
    a, left = encode(source, vocab)
    b, right = encode(target, vocab)
    size = max(len(a),len(b))
    if size > 512 or not np.any(left>=0) or not np.any(right>=0):
        return None
    ids = np.zeros((2,size),dtype=np.int64)
    ids[0,:len(a)], ids[1,:len(b)] = a,b
    hidden = session.run(None, {'input_ids':ids,'attention_mask':(ids!=0).astype(np.int64)})[0]
    hidden /= np.maximum(np.linalg.norm(hidden,axis=-1,keepdims=True),1e-8)
    scores = hidden[0,1:len(a)-1] @ hidden[1,1:len(b)-1].T
    # Pool subwords back to the original indices, including joined Persian forms.
    pairs = np.full((len(source)+1,len(target)+1), -1.0)
    np.maximum.at(pairs,(left[:,None],right[None,:]),scores)
    pairs = pairs[:-1,:-1]
    src, dst = np.unique(left[left>=0]),np.unique(right[right>=0])
    sim = pairs[np.ix_(src,dst)]
    sim = sim - .45*(sim.mean(axis=0,keepdims=True)+sim.mean(axis=1,keepdims=True))
    forward, backward = [None]*len(source), [None]*len(target)
    for i,j in enumerate(sim.argmax(axis=1)):
        forward[src[i]] = int(dst[j])
    for j,i in enumerate(sim.argmax(axis=0)):
        backward[dst[j]] = int(src[i])
    # Persian has no directly corresponding definite article. Prefer the
    # noun/adjective over a spurious link to an English determiner.
    if lang == 'fa':
        for i in range(len(source)-2,-1,-1):
            if source[i].lower() in ('a','an','the') and forward[i+1] is not None:
                forward[i] = forward[i+1]
                for j,k in enumerate(backward):
                    if k == i:
                        backward[j] = i+1
    return {'forward':forward,'backward':backward}
