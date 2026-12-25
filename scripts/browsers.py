"""Build browser-specific unpacked extensions and archives from one source."""
import argparse
import json
from pathlib import Path
from shutil import copy2, copytree, ignore_patterns
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
def build(target, dest):
    src = ROOT / 'extension'
    manifest = json.loads((src / 'manifest.json').read_text())
    if target != 'chromium':
        manifest.pop('minimum_chrome_version')
        manifest.pop('cross_origin_embedder_policy')
        manifest.pop('cross_origin_opener_policy')
        manifest['permissions'].remove('offscreen')
        manifest['permissions'].remove('nativeMessaging')
        manifest['content_scripts'][0]['js'].remove('translation.js')
        manifest['version']='1.5.0'
        manifest['description']='Listen to articles with five offline AI voices. Follow each word, click to skip and resume where you left off.'
        manifest['background'] = {'scripts':['clips.js','speech.js','studio.js'], 'persistent':False}
    if target == 'firefox':
        manifest['browser_specific_settings'] = {'gecko':{
            'id':'lector@dena-sohrabi.github.io', 'strict_min_version':'142.0',
            'data_collection_permissions':{'required':['none']}}}
    copytree(src,dest,ignore=ignore_patterns('.*','studio.html') if target != 'chromium' else ignore_patterns('.*'))
    for filename in ['LICENSE', 'SOURCES.md', 'PRIVACY.md']:
        copy2(ROOT / filename,dest)
    (dest/'manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('browser', choices=['chromium','firefox','safari'])
    parser.add_argument('output',type=Path,help='A new extension directory or a .zip file')
    args=parser.parse_args()
    if args.output.suffix != '.zip':
        build(args.browser,args.output)
        return
    with TemporaryDirectory() as tmp:
        dest=Path(tmp)/'Lector'
        build(args.browser,dest)
        with ZipFile(args.output,'w',ZIP_DEFLATED) as result:
            for file in sorted(dest.rglob('*')):
                if file.is_file():
                    base = dest if args.browser=='firefox' else dest.parent
                    result.write(file,file.relative_to(base))

if __name__=='__main__':
    main()
