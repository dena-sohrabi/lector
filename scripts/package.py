"""Build the installable Lector archive without local editor or OS metadata."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
src = root / 'extension'
assert (src / 'manifest.json').exists()
with ZipFile(root / 'Lector.zip', 'w', compression=ZIP_DEFLATED) as archive:
    for file in sorted(src.rglob('*')):
        if file.is_file() and not any(part.startswith('.') for part in file.relative_to(src).parts):
            archive.write(file, Path('Lector') / file.relative_to(src))
    for name in ['LICENSE', 'SOURCES.md', 'PRIVACY.md']:
        archive.write(root / name, Path('Lector') / name)
    # Keep the optional helper outside the unpacked browser extension. Only ship
    # its installer and source files, never a local environment or model cache.
    for name in ['README.md', 'alignment.py', 'assets.json', 'download.py', 'host.py',
                 'install.sh', 'persian.py', 'prose.py', 'register.py', 'requirements.txt']:
        archive.write(root / 'languages' / name, Path('languages') / name)
    archive.write(root / 'languages' / 'README.md', 'README.md')
