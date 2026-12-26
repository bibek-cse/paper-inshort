"""Generate the default Scholar reader and compatibility URL from the classic shell."""
from pathlib import Path
import json, html
p = Path('classic.html').read_text()
for name in ('learn',):
    p = p.replace(f'assets/{name}.js?v=20261224r',f'assets/{name}.js?v=book6')

p = p.replace('</head>', '<link rel="stylesheet" href="assets/vendor/katex/katex.min.css">\n<link rel="stylesheet" href="assets/book.css?v=book6">\n</head>')
p = p.replace('<script src="assets/learn.js', '''<script src="assets/vendor/katex/katex.min.js"></script>
<script src="assets/pdffig.js?v=book6"></script>\n<script src="assets/formula.js?v=book6"></script>
<script src="assets/book.js?v=book6"></script>
<script src="assets/learn.js''')
p = p.replace('</head>', '<link rel="stylesheet" href="assets/scholar.css?v=2">\n</head>')
p = p.replace('<script src="assets/app.js?v=math3">','''<dialog id="scholar" aria-labelledby="scTitle"></dialog>
<script src="assets/scholar.js?v=book6"></script>
<script src="assets/app.js?v=math3">''')
assert 'id="scholar"' in p
# Keep a small first-run collection even on slow connections.
items = [x for x in json.loads(Path('data/feed.json').read_text())['items'] if x['type']=='paper']
seed = html.escape(json.dumps(items,ensure_ascii=False),quote=False)
p = p.replace('<dialog id="scholar"', '<template id="offlinePapers">'+seed+'</template>\n<dialog id="scholar"')
Path('index.html').write_text(p)
Path('v2.html').write_text(p.replace('manifest.json','v2.webmanifest'))
m = json.loads(Path('manifest.json').read_text())
m.update(id='./v2.html',start_url='./v2.html?source=pwa',name='PaperInShot',short_name='PaperInShot')
for shortcut in m.get("shortcuts",[]): shortcut["url"]=shortcut["url"].replace("./#", "./v2.html#")
Path('v2.webmanifest').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
