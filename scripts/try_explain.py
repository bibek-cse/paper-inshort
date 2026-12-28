"""Downloads the real model (392 MB) and explains papers from the feed in Chromium, through the app's own code.
Prints what the app would show, next to the abstract, so a person can judge the writing."""
import json, os, sys, time
from pathlib import Path
from test_app import Handler, ThreadingHTTPServer, sync_playwright, threading

root = Path(__file__).resolve().parents[1]
data = json.loads((root / 'data/live.json').read_text())
rows = data if isinstance(data, list) else next(v for v in data.values() if isinstance(v, list) and v and isinstance(v[0], dict))
picks = [p for p in rows if p.get('type', 'paper') == 'paper' and len(p.get('abstract') or '') > 500]
picks = picks[::max(1, len(picks) // 5)][:5]
assert picks, 'no abstracts in data/live.json'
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
        r = page.evaluate(RUN, [{k: paper.get(k) for k in ('id', 'title', 'abstract')}, level])
        good += len(r['said']) >= 2
        out += [f"### {paper['title']} · {level}", f"First sentence after {r['first']} s, done after {r['all']} s, left out: {r['left']}", '', ' '.join(r['said']) or '(nothing)', '', '<details><summary>Abstract</summary>\n\n' + paper['abstract'][:1500] + '\n</details>', '']
        print('\n'.join(out[-7:]), flush=True)
    browser.close(); server.shutdown()
if os.environ.get('GITHUB_STEP_SUMMARY'):
    Path(os.environ['GITHUB_STEP_SUMMARY']).write_text('\n'.join(out))
sys.exit(good < len(picks) - 1)
