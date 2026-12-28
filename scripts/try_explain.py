"""Downloads the real model (392 MB) and explains five arXiv papers in Chromium, through the app's own code.
Prints what the app would show, next to the abstract, so a person can judge the writing."""
import os, sys
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree
from test_app import Handler, ThreadingHTTPServer, sync_playwright, threading

IDS = '2411.07231,2212.10957,2401.17264,2302.10174,2110.01200'      # five of the starter papers
feed = ElementTree.fromstring(urlopen('https://export.arxiv.org/api/query?max_results=5&id_list=' + IDS, timeout=60).read())
A = '{http://www.w3.org/2005/Atom}'
picks = [dict(id=e.findtext(A + 'id'), title=' '.join(e.findtext(A + 'title').split()), abstract=' '.join(e.findtext(A + 'summary').split())) for e in feed.findall(A + 'entry')]
assert len(picks) == 5
RUN = """async([paper,level])=>{
  const t=performance.now(), said=[]; let first, status='';
  const left=await PaperExplain.write({type:'paper',...paper},level,{signal:new AbortController().signal,status:s=>status=s,say:s=>{first??=performance.now()-t;said.push(s)}});
  return {said,left,first:Math.round((first||0)/1e3),all:Math.round((performance.now()-t)/1e3)};
}"""
out, good = [], 0
with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as engine:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = engine.chromium.launch(channel=os.environ.get('CHANNEL') or None)
    page = browser.new_page(viewport={'width': 390, 'height': 844}, service_workers='block')
    page.set_default_timeout(600000)
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    page.evaluate("PaperExplain.interests=()=>['deepfake','watermark','forgery','detection']")
    for i, paper in enumerate(picks):
        level = ['New', 'Student', 'Expert'][i % 3]
        r = page.evaluate(RUN, [paper, level])
        good += len(r['said']) >= 2
        out += [f"### {paper['title']} · {level}", f"First sentence after {r['first']} s, done after {r['all']} s, left out: {r['left']}", '', ' '.join(r['said']) or '(nothing)', '', '<details><summary>Abstract</summary>\n\n' + paper['abstract'][:1500] + '\n</details>', '']
        print('\n'.join(out[-7:]), flush=True)
    browser.close(); server.shutdown()
if os.environ.get('GITHUB_STEP_SUMMARY'):
    Path(os.environ['GITHUB_STEP_SUMMARY']).write_text('\n'.join(out))
sys.exit(good < len(picks) - 1)
