"""Run with the installed Lector helper's venv Python."""
import os
from pathlib import Path
import sys
sys.path.insert(0,os.getenv('LECTOR_LANGUAGES',str(Path.home()/'Library/Application Support/Lector/Languages')))
from alignment import align
from host import speak

def check(english,persian,pairs):
    a,b=english.split(),persian.split()
    data=align(a,persian)
    for i,j in pairs:
        assert data['forward'][i]==j,(a[i],data)
        assert data['backward'][j]==i,(b[j],data)
    for i,word in enumerate(b):
        if not any(c.isalnum() for c in word):
            assert data['backward'][i] is None
            assert i not in data['forward']

check('I read the book yesterday.', 'من دیروز کتاب را خواندم.', [(0,0),(1,4),(3,2),(4,1)])
check('The cat drinks milk.', 'گربه شیر می‌نوشد.', [(1,0),(2,2),(3,1)])
check('The cat drinks milk.', 'گربه ، شیر می‌نوشد.', [(2,3),(3,2)])
phrase=align('Come on, we must go on.'.split(), 'زود باش، باید ادامه بدهیم.')
assert all(i in (0,1) for i in phrase['backward'][:2]),phrase
assert all(i in (4,5) for i in phrase['backward'][-2:]),phrase
print('Reordered verbs, subjects, objects, phrasal verbs and punctuation passed')
text='بیا ، باید ادامه بدهیم.'
audio=speak(text,'fa')
assert len(audio['times'])==4 and all(text[t['at']].isalnum() for t in audio['times'])
assert audio['pcm'] and all(a['time']<b['time'] for a,b in zip(audio['times'],audio['times'][1:]))
print('Persian voice and word timestamps passed')
