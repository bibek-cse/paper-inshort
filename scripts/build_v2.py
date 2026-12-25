"""Render the opt-in reader with the same navigation as the stable app."""
from pathlib import Path
import json
p = Path('index.html').read_text()
p = p.replace('<title>PaperInShot', '<title>PaperInShot v2').replace('manifest.json','v2.webmanifest')
p = p.replace('assets/evidence.js?v=20261224r','assets/evidence.js?v=2')
p = p.replace('</head>', '<link rel="stylesheet" href="assets/scholar.css?v=2">\n</head>')
p = p.replace('Paper<b>InShot</b>', 'Paper<b>InShot</b><small>v2</small>')
p = p.replace('<div class="top-actions">','<div class="top-actions"><a id="stable" href="./" aria-label="Return to v1">← v1</a>')
p = p.replace('<script src="assets/app.js?v=20261224r">','''<dialog id="scholar" aria-labelledby="scTitle"></dialog>
<script src="assets/scholar.js?v=2"></script>
<script src="assets/app.js?v=2">''')
assert 'id="scholar"' in p
Path('v2.html').write_text(p)
m = json.loads(Path('manifest.json').read_text())
m.update(id='./v2.html',start_url='./v2.html',name='PaperInShot v2 · Scholar',short_name='InShot v2')
for shortcut in m.get("shortcuts",[]): shortcut["url"]=shortcut["url"].replace("./#", "./v2.html#")
Path('v2.webmanifest').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
