#!/usr/bin/env python3
"""Build an offline, single-entry Toy artifact; no npm install or network."""
import base64
import re
import shutil
import sys
from pathlib import Path
root = Path(__file__).resolve().parent
images = {}
for path in sorted((root / 'assets').iterdir()):
    kind = {'jpg':'image/jpeg','png':'image/png'}[path.suffix[1:]]
    images[path.name] = 'data:' + kind + ';base64,' + base64.b64encode(path.read_bytes()).decode('ascii')
css = (root / 'style.css').read_text().replace('./assets/cover.jpg', images['cover.jpg'])
names = {'game':['W','H','clamp','dist','catalog','acts','types','emptyInput','Game'],
         'art':['assetsReady','Art'],'sound':['Sound'],'main':[]}
js = ['"use strict";', 'const KIMI_ASSETS=' + repr({key: url for key,url in images.items() if key != 'cover.jpg'}) + ';']
for name, exports in names.items():
    code = (root / 'src' / (name + '.mjs')).read_text()
    code = re.sub(r"^import\{([^}]+)\}from './([a-z]+)\.mjs';$",r"const {\1}=KIMI_\2;",code,flags=re.M)
    code = re.sub(r'^export ', '', code, flags=re.M)
    code = code.replace("new URL('../assets/'+file,import.meta.url)", "KIMI_ASSETS[file]")
    assert not re.search(r'^import\b|^export\b|import\.meta',code,re.M), name
    js.append('const KIMI_'+name+'=(()=>{\n'+code+'\nreturn {'+','.join(exports)+'};\n})();')
html=(root/'index.html').read_text().replace('<link rel="stylesheet" href="./style.css">','<style>'+css+'</style>')
html=html.replace('<script type="module" src="./src/main.mjs"></script>','<script>'+re.sub(r'</script',r'<\\/script','\n'.join(js),flags=re.I)+'</script>')
assert './src/' not in html and './assets/' not in html
out=root/'dist';out.mkdir(exist_ok=True)
raw=html.encode();assert len(raw)<1_000_000, len(raw)
(out/'index.html').write_bytes(raw)
print(f'Toy entry: dist/index.html ({len(raw):,} bytes)')

if '--directory' in sys.argv:
    directory=root/'dist-directory'
    (directory/'src').mkdir(parents=True,exist_ok=True)
    (directory/'assets').mkdir(exist_ok=True)
    for p in (root/'assets').iterdir():
        shutil.copyfile(p, directory/'assets'/p.name)
    for p in (root/'src').glob('*.mjs'):
        (directory/'src'/(p.stem+'.js')).write_text(p.read_text().replace('.mjs', '.js'))
    (directory/'index.html').write_text((root/'index.html').read_text().replace('main.mjs','main.js'))
    shutil.copyfile(root/'style.css',directory/'style.css')
    print('Toy static-directory fallback: dist-directory/index.html')
