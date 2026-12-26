#!/usr/bin/env python3
# Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
"""Find the original method diagram of every paper in the feed and list it in data/diagrams.json.

The app's own paper and figure code (assets/api.js) runs here in a headless browser, so the papers and the choice of figure are the same as on a phone.
Only links, figure numbers and short captions are stored. The pictures stay on the paper's own page.
data/diagrams-checked.json remembers papers without a web figure, so they are looked at again later, not on every run.
"""
import argparse, datetime as dt, json, os, re, threading, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOUND, CHECKED = ROOT / 'data' / 'diagrams.json', ROOT / 'data' / 'diagrams-checked.json'
UA = {'User-Agent': 'PaperInShotBot/2.0 (+https://bibek-cse.github.io/paper-inshort/; figure links)'}
TODAY = dt.date.today()
KEEP, KEEP_DAYS, RECHECK, RETRY = 2000, 90, 7, 1           # entries, days after a paper left the feed, days until a new look
HOSTS = ('https://arxiv.org/html/', 'https://ar5iv.labs.arxiv.org/', 'https://media.springernature.com/')
CORS = {'access-control-allow-origin': '*'}
day = lambda n=0: (TODAY + dt.timedelta(days=n)).isoformat()

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

def grab(url):
    """(status, text) of a page. A redirect to another site means the page does not exist there."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
            if urllib.parse.urlsplit(r.url).netloc != urllib.parse.urlsplit(url).netloc: return 404, ''
            return r.status, r.read(12_000_000).decode('utf-8', 'replace')
    except urllib.error.HTTPError as e: return e.code, ''
    except Exception: return 503, ''

# only the data layer of the app: no feed, no pictures, no second set of requests
SHEET = '<!doctype html><title>scan</title>' + ''.join(f'<script src="/assets/{f}.js"></script>' for f in ('vendor/js-yaml.min', 'venues', 'api', 'vendor/katex/katex.min', 'formula', 'book'))
ATOM = '{http://www.w3.org/2005/Atom}'
plain = lambda t: re.sub(r'[^a-z0-9]+', '', (t or '').lower())
def by_title(title, get):
    """(arXiv id, asked) of the paper with exactly this title. Used when the matching service is busy."""
    words = ' '.join(re.findall(r'[A-Za-z0-9]+', title or ''))
    if len(plain(title)) < 20: return '', True
    status, body = get('https://export.arxiv.org/api/query?' + urllib.parse.urlencode({'search_query': f'ti:"{words}"', 'max_results': 5}))
    try: entries = ET.fromstring(body).findall(ATOM + 'entry') if status == 200 else None
    except ET.ParseError: entries = None
    if entries is None: return '', False
    for e in entries:
        m = re.search(r'/abs/(\d{4}\.\d{4,5})', e.findtext(ATOM + 'id') or '')
        if m and plain(e.findtext(ATOM + 'title')) == plain(title): return m[1], True
    return '', True
LIST = """async () => {
  const all = new Map(), add = L => (L || []).forEach(p => { if (p?.id && p.type === 'paper' && !all.has(p.id)) all.set(p.id, p); });
  add((await (await fetch('data/feed.json')).json()).items);
  for (const d of Object.keys(RR.DOMAINS)) { try { add(await RR.domainPapers(d, { force: true })); } catch (e) {} }
  try { add(await RR.hfTrending()); } catch (e) {}
  return [...all.values()];
}"""
FIND = """async p => {
  RR.resetDown(); RR.setFocus(p.id);
  const f = await RR.figures(p).catch(() => null), g = f?.arch;
  return { busy: !f && RR.readState.get(p.id) === 'busy', arxiv: p.arxiv || '',
    fig: g && (g.src || g.srcs?.length) ? { n: g.n, s: g.srcs?.length ? g.srcs : [g.src], c: RR.mdCut(String(g.caption || ''), 220), k: g.kind || '' } : null };
}"""

def run(engine, get=grab, limit=300, minutes=40, gap=3.0, papers=None, chromium=None):
    found = json.loads(FOUND.read_text())['items'] if FOUND.exists() else {}
    later = json.loads(CHECKED.read_text())['later'] if CHECKED.exists() else {}
    end, state = time.time() + minutes * 60, {'stop': False}
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        browser = engine.chromium.launch(executable_path=chromium)
        page = browser.new_page(service_workers='block'); page.set_default_timeout(60000)

        def net(route):
            url, kind = route.request.url, route.request.resource_type
            if url == origin + '/scan': return route.fulfill(body=SHEET, content_type='text/html; charset=utf-8')
            if url.startswith(origin): return route.continue_()
            if kind in ('image', 'media', 'font'): return route.abort()
            page_url = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query).get('url', [''])[0] if 'allorigins' in url else url
            if page_url.startswith('https://arxiv.org/html/') and page_url == url or page_url.startswith('https://ar5iv.labs.arxiv.org/html/'):
                status, body = get(page_url)
                if status in (403, 429) or status >= 500: state['stop'] = 'arxiv.org/html' in page_url
                return route.fulfill(status=status, headers=CORS, content_type='text/html; charset=utf-8', body=body)
            if 'arxiv.org' in url and ('r.jina.ai' in url or 'allorigins' in url):      # already asked directly
                return route.fulfill(status=404, headers=CORS, body='')
            return route.continue_()
        page.route('**/*', net)
        page.goto(origin + '/scan')
        assert page.evaluate('()=>!!(window.RR?.domainPapers&&RR.figures&&window.BookMath)'), 'the app code did not load'
        papers = papers if papers is not None else page.evaluate(LIST)
        print(len(papers), 'papers in the feed')
        todo = []
        for p in papers:
            e = found.get(p['id'])
            if e:
                if e['t'] < day(-7): e['t'] = day()
                if e['k']: continue                       # a named diagram is final
            if later.get(p['id'], '') <= day(): todo.append(p)
        new = asked = 0
        for p in todo[:limit]:
            if time.time() > end or state['stop']: break
            asked += 1
            try: got = page.evaluate(FIND, p)
            except Exception as e: print('skipped', p['id'], str(e)[:80]); later[p['id']] = day(RETRY); continue
            if got['busy'] and not got['arxiv'] and not state['stop']:
                page.wait_for_timeout(int(gap * 1000))
                p['arxiv'], known = by_title(p.get('title'), get)
                if p['arxiv']: page.wait_for_timeout(int(gap * 1000)); got = page.evaluate(FIND, p)
                elif known: got['busy'] = False
            if state['stop']: break                       # the source asks us to slow down: continue on the next run
            fig = got['fig']
            if fig and all(s.startswith(HOSTS) for s in fig['s']):
                new += p['id'] not in found
                found[p['id']] = {**fig, 'a': got['arxiv'], 'd': p.get('doi') or '', 't': day()}
                later.pop(p['id'], None)
                if not fig['k']: later[p['id']] = day(RECHECK * 4)
            else: later[p['id']] = day(RETRY if got['busy'] else RECHECK)
            page.wait_for_timeout(int(gap * 1000))
        browser.close(); server.shutdown()
    keep = sorted((x for x in found.items() if x[1]['t'] >= day(-KEEP_DAYS)), key=lambda x: x[1]['t'], reverse=True)[:KEEP]
    later = {k: v for k, v in later.items() if v >= day(-KEEP_DAYS)}
    write = lambda path, key, d: path.write_text('{"' + key + '":{\n' + ',\n'.join(json.dumps(k) + ':' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in sorted(d.items())) + '\n}}\n', encoding='utf-8')
    write(FOUND, 'items', dict(keep)); write(CHECKED, 'later', later)
    print(f'{asked} looked up · {new} new diagrams · {len(keep)} in total · {max(0, len(todo) - asked)} left for the next run' + (' · stopped early: arXiv is busy' if state['stop'] else ''))
    return dict(keep), later

if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    a = argparse.ArgumentParser(); a.add_argument('--limit', type=int, default=300); a.add_argument('--minutes', type=float, default=40); a = a.parse_args()
    with sync_playwright() as engine: run(engine, limit=a.limit, minutes=a.minutes, chromium=os.environ.get('CHROMIUM'))
