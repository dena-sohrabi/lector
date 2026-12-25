"""Fetch pinned local model data. Only verified files are moved into place."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib, json, subprocess, sys
root = Path(sys.argv[1])
files = json.loads(Path(__file__).with_name('assets.json').read_text())
def valid(path, digest, size):
    if not path.exists() or path.stat().st_size != size:
        return False
    h = hashlib.sha256() if len(digest) == 64 else hashlib.sha1(f'blob {size}\0'.encode())
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest() == digest
def fetch(key):
    url, digest, size = files[key]
    dest = root / key
    if valid(dest, digest, size):
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + '.part')
    subprocess.run(['curl', '--proto', '=https','--retry','3','-fsSL',url,'-o',str(part)],check=True)
    if not valid(part,digest,size):
        raise ValueError(f'Invalid download for {key}')
    part.replace(dest)
    print('Verified',key,flush=True)
with ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(fetch,files))
