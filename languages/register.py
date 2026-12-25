"""Install the private worker for one unpacked Chromium extension directory."""
import hashlib
import json
from pathlib import Path
import shlex
import shutil
import sys

home, directory, extension = [Path(p).expanduser().resolve() for p in sys.argv[1:]]
digest = hashlib.sha256(str(extension).encode()).hexdigest()[:32]
ext_id = ''.join(chr(97+int(ch,16)) for ch in digest)
home.mkdir(parents=True,exist_ok=True)
directory.mkdir(parents=True,exist_ok=True)
for file in ('host.py','persian.py','prose.py','alignment.py'):
    shutil.copy2(Path(__file__).with_name(file),home/file)
launcher=home/'lector-languages'
launcher.write_text('#!/bin/sh\nexec '+shlex.quote(str(home/'venv/bin/python'))+' -I -B '+shlex.quote(str(home/'host.py'))+'\n')
launcher.chmod(0o700)
name='org.lector.languages'
manifest = {'name':name,'description':'Lector offline translation and voices',
            'type':'stdio','path':str(launcher),'allowed_origins':['chrome-extension://'+ext_id+'/']}
dest=directory/(name+'.json')
if dest.exists() and json.loads(dest.read_text())!=manifest:
    raise SystemExit('A different Lector host is registered in this profile.')
dest.write_text(json.dumps(manifest,indent=2)+'\n')
print('Registered Lector languages for',ext_id)
