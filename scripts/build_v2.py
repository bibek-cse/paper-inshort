"""Render the opt-in reader with the same navigation as the stable app."""
from pathlib import Path
import json, html
p = Path('index.html').read_text()
p = p.replace(p[p.index('<a class="tryScholar"'):p.index('</a>',p.index('<a class="tryScholar"'))+4],'')
for name in ('api','learn'):
    p = p.replace(f'assets/{name}.js?v=20261224r',f'assets/{name}.js?v=book1')
p = p.replace('<title>PaperInShot', '<title>PaperInShot v2').replace('manifest.json','v2.webmanifest')
p = p.replace('</head>', '<link rel="stylesheet" href="assets/vendor/katex/katex.min.css">\n<link rel="stylesheet" href="assets/book.css?v=book1">\n</head>')
p = p.replace('<script src="assets/learn.js', '''<script src="assets/vendor/katex/katex.min.js"></script>
<script src="assets/book.js?v=book1"></script>
<script src="assets/learn.js''')
p = p.replace('</head>', '<link rel="stylesheet" href="assets/scholar.css?v=2">\n</head>')
p = p.replace('Paper<b>InShot</b>', 'Paper<b>InShot</b><small>v2</small>')
p = p.replace('<div class="top-actions">','<div class="top-actions"><a id="stable" href="./" aria-label="Return to v1">← v1</a>')
p = p.replace('<script src="assets/app.js?v=20261224r">','''<dialog id="scholar" aria-labelledby="scTitle"></dialog>
<script src="assets/scholar.js?v=book1"></script>
<script src="assets/app.js?v=book1">''')
assert 'id="scholar"' in p
# Keep a small first-run collection even on slow connections.
items = [x for x in json.loads(Path('data/feed.json').read_text())['items'] if x['type']=='paper']
seed = html.escape(json.dumps(items,ensure_ascii=False),quote=False)
p = p.replace('<dialog id="scholar"', '<template id="offlinePapers">'+seed+'</template>\n<dialog id="scholar"')
Path('v2.html').write_text(p)
m = json.loads(Path('manifest.json').read_text())
m.update(id='./v2.html',start_url='./v2.html',name='PaperInShot v2 · Scholar',short_name='InShot v2')
for shortcut in m.get("shortcuts",[]): shortcut["url"]=shortcut["url"].replace("./#", "./v2.html#")
Path('v2.webmanifest').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
