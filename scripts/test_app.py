"""Run from the repository root after installing Playwright and Chromium."""
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

def check(browser,origin):
    page=browser.new_page(viewport={'width':390,'height':844},service_workers='block')
    page.set_default_timeout(15000)
    page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin) else route.abort())
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto(origin+'/#jobs')
    page.click('[data-kind=All]')
    page.locator('#jobsBoard article summary').first.click()
    page.locator('select[data-track]').first.select_option(label='Applied')
    page.click('[data-kind=Tracked]')
    expect(page.locator('#jobsBoard article')).to_have_count(1)
    page.click('#jsetup')
    page.fill('#jdob','2000-01-01')
    page.click('#japply')
    page.click('[data-go=discover]')
    page.click('[data-go=paper]')
    page.locator('.reel [data-act=open]').first.click()
    page.click('#proofOpen')
    # Generate a synthetic text PDF on this machine, with no external assets.
    sample=browser.new_page()
    sample.set_content('<p>We propose a local computer vision method with transparent evidence for every prediction. Our approach uses two encoders and a novel loss function.</p>')
    page.set_input_files('#proof input[type=file]',dict(name='example.pdf',mimeType='application/pdf',buffer=sample.pdf()))
    expect(page.locator('.proofState')).to_contain_text('pages processed',timeout=15000)
    page.fill('#proof input[type=search]','computer vision')
    expect(page.locator('#proof article').first).to_contain_text('Page 1')
    page.click('#proof button.ghost')
    for _ in range(18):
        if page.locator('.slide.arch').count():
            break
        page.click('#deckNext')
    arch=page.locator('.slide.arch')
    expect(arch).to_be_visible()
    expect(arch.locator('.figbox.none')).to_have_count(0)
    page.click('#deckClose')
    # Keep the fixture separate from asynchronous reader refreshes.
    page.evaluate("""() => {
        const el=document.createElement('div');
        el.id='method-test';
        el.className='slide arch';
        el.style.cssText='position:fixed;inset:0;background:white;z-index:99999';
        document.body.appendChild(el);
        const lines = [
            'In the first stage, an audio encoder extracts representations from a sequence of overlapping time windows and compares these with the reference samples.',
            'In the second stage, a language model generates a description of the detected changes.'
        ];
        el.innerHTML=MethodView.paper({methodLines:lines},{});
    }""")
    arch=page.locator('#method-test')
    expect(arch.locator('.methodMap.linked li')).to_have_count(2)
    arch.locator('summary').first.click()
    expect(arch.locator('details[open] p')).to_contain_text('reference samples.')
    assert arch.evaluate('el => el.scrollWidth <= el.clientWidth')
    assert page.evaluate("""() => !MethodView.paper({methodLines:[
        'An encoder processes samples.', 'A detector identifies artifacts.'
    ]},{}).includes('methodMap linked')""")
    arch.evaluate('el=>el.remove()')
    page.evaluate("document.querySelectorAll('.reel [data-act=save]')[0].click()")
    page.evaluate("document.querySelectorAll('.reel [data-act=save]')[1].click()")
    page.click('#dock [data-go=saved]')
    cards=page.locator('.libRows article')
    cards.first.locator('summary').click()
    cards.first.locator('textarea').fill('Check findings')
    cards.first.locator('details button').click()
    cards.first.locator('input[type=checkbox]').check()
    cards.nth(1).locator('input[type=checkbox]').check()
    page.get_by_role('button',name='Compare',exact=True).click()
    expect(page.locator('.libCompare article')).to_have_count(2)
    with page.expect_download() as draft:
        page.get_by_role('button',name='BibTeX',exact=True).click()
    assert draft.value.path().read_text().count('@misc{')==2
    assert page.locator('body').evaluate('(el)=>el.scrollWidth')<=390
    page.set_viewport_size({'width':1366,'height':850})
    page.click('[data-tab=jobs]')
    expect(page.locator('#jobsBoard')).to_be_visible()
    assert not errors,errors
    print('Jobs, PDF, notes, comparison, export and desktop navigation passed')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server, sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port))
        from test_acm import check as check_acm
        check_acm(browser,"http://127.0.0.1:"+str(server.server_port))
        browser.close()
        server.shutdown()
