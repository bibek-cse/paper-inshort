"""The automatic diagram list: found by the scan, shown on the card and the Method slide before the paper is read."""
import json, os, sys, tempfile
from pathlib import Path
import diagrams
from test_app import Handler, ThreadingHTTPServer, sync_playwright, threading, expect

fig = lambda n, cap, src: f'<figure class="ltx_figure"><img src="{src}"><figcaption>Figure {n}: {cap}</figcaption></figure>'
PAGES = {
    'https://arxiv.org/html/2411.07231': fig(1, 'Ablation on the network architecture.', 'x1.png') + fig(2, 'Architecture of our model.', 'x2.png'),
    'https://ar5iv.labs.arxiv.org/html/1901.08971': fig(1, 'Overview of our pipeline.', '/html/1901.08971/assets/a.png'),
}
paper = lambda i, **k: dict(id='arxiv-' + i, arxiv=i, type='paper', title='Paper ' + i, authors='A. Author', abstract='', **k)
PNG = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="260"><rect width="900" height="260" fill="#8af"/></svg>'

def main():
    chromium = os.environ.get('CHROMIUM')
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as engine:
        diagrams.FOUND, diagrams.CHECKED = Path(tmp) / 'a.json', Path(tmp) / 'b.json'
        asked = []
        def get(url): asked.append(url); return (200, PAGES[url]) if url in PAGES else (404, '')
        papers = [paper('2411.07231'), paper('1901.08971'), paper('2401.17264')]
        found, later = diagrams.run(engine, get, gap=0, papers=papers, chromium=chromium)
        assert [found[k]['n'] for k in ('arxiv-2411.07231', 'arxiv-1901.08971')] == [2, 1], found
        assert found['arxiv-2411.07231']['k'] == 'Architecture' and found['arxiv-2411.07231']['s'] == ['https://arxiv.org/html/2411.07231/x2.png'], found
        assert list(later) == ['arxiv-2401.17264'] and later['arxiv-2401.17264'] > diagrams.day(), later
        n = len(asked); diagrams.run(engine, get, gap=0, papers=papers, chromium=chromium)
        assert len(asked) == n, 'known papers were asked again'
        # a busy source ends the run and marks nothing as missing
        found2, later2 = diagrams.run(engine, lambda u: (429, ''), gap=0, papers=[paper('2303.15435'), paper('2302.10174')], chromium=chromium)
        assert found2 == found and later2 == later, later2
        # the matching service is down (it is blocked here): the exact title finds the open copy
        feed = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2411.07231v2</id><title>Watermark anything with\n localized messages</title></entry></feed>'
        look = lambda t: diagrams.by_title(t, lambda u: (200, feed))
        assert look('Watermark Anything with Localized Messages') == ('2411.07231', True) and look('Watermark Anything with Global Messages') == ('', True)
        assert diagrams.by_title('Watermark Anything with Localized Messages', lambda u: (503, '')) == ('', False)

        listing = diagrams.FOUND.read_text()
        with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            origin = f'http://127.0.0.1:{server.server_port}'
            browser = engine.chromium.launch(executable_path=chromium)
            page = browser.new_page(viewport={'width': 390, 'height': 844}, service_workers='block'); page.set_default_timeout(15000)
            errors, reads = [], []; page.on('pageerror', lambda e: errors.append(str(e)))
            def net(r):
                u = r.request.url
                if u.split('?')[0].endswith('/data/diagrams.json'): return r.fulfill(body=listing, content_type='application/json')
                if u.startswith(origin): return r.continue_()
                if u.endswith('/x2.png') or u.endswith('/a.png'): return r.fulfill(body=PNG, content_type='image/svg+xml')
                if '/html/' in u: reads.append(u)
                return r.abort()
            page.route('**/*', net)
            page.goto(origin + '/'); page.wait_for_timeout(1500)
            page.evaluate("()=>{RR.figures=()=>new Promise(()=>{});RR.s2=()=>new Promise(()=>{});location.hash='#/r/arxiv-2411.07231'}")     # the paper itself never arrives
            page.locator('#chapters button', has_text='Method').first.click()
            slide = page.locator('#deckStage .methodOnly')
            expect(slide).to_contain_text('Figure 2'); expect(slide.locator('img.placed.turned')).to_have_count(1)
            if len(sys.argv) > 1: page.screenshot(path=sys.argv[1] + '/auto.png')
            page.click('#deckClose')
            assert not any('2411.07231' in u or '1901.08971' in u for u in reads), reads      # cards use the list, not the page reader
            assert not errors, errors
            browser.close(); server.shutdown()
    print('Automatic diagrams: scan, recheck, busy source, card and Method slide passed')

if __name__ == '__main__': main()
