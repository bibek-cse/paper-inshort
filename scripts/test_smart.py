"""Installed PWA, upgrade, recovery and offline checks without external models."""
from test_app import Handler, ThreadingHTTPServer, sync_playwright, threading, os, expect

def check(browser, origin):
    page = browser.new_page(viewport={'width':360,'height':800})
    page.set_default_timeout(15000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    # Exercise the actual Cache API and service worker. Small streamed fixtures
    # model interruption and retries. Deliberately invalid weights test fallback.
    page.add_init_script("""(()=>{
      const original = window.fetch.bind(window);
      window.fetch = async (u,opts) => {
        if(typeof u==='string' && /wllama.wasm|\\.gguf$/.test(u)){
          const key = u.endsWith('.wasm')?'wasm':u.includes('MiniLM')?'mini':'gemma';
          localStorage[key]=String(1+Number(localStorage[key]||0));
          return new Response(key==='gemma'&&localStorage[key]==='1'?'xx':'xxxx');
        }
        return original(u,opts);
      };
    })()""")
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    page.goto(origin+'/')
    page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    page.evaluate("navigator.serviceWorker.controller ? true : new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',()=>r(true),{once:true}))")
    assert not page.evaluate('localStorage.wasm')
    page.evaluate("Object.values(PaperEdge.files).forEach(f=>f[1]=4)")
    page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
    if page.locator('#diskSheet').is_visible(): page.locator('#diskSheet [data-close]').first.click()
    expect(page.locator('#edgeProgress')).to_contain_text('interrupted',timeout=10000)
    assert page.evaluate("caches.open(PaperEdge.store).then(c=>c.keys()).then(k=>k.length)") == 2
    page.click('#btnSettings')
    page.click('#edgeSettings')
    expect(page.locator('#edgeMode')).to_contain_text('FunctionGemma',timeout=10000)
    assert page.evaluate('[localStorage.wasm,localStorage.mini,localStorage.gemma]') == ['1','1','2']
    page.reload()
    page.click('#btnSearch')
    page.click('#edgeSearch')
    expect(page.locator('#edgeMode')).to_contain_text('Smart · Auto · FunctionGemma')
    assert page.evaluate('[localStorage.wasm,localStorage.mini,localStorage.gemma]') == ['1','1','2']
    page.click('#edgeClose')
    page.context.set_offline(True)
    page.goto(origin+'/?source=pwa')
    expect(page.locator('#feed .reel').first).to_be_visible()
    page.click('#btnSettings')
    page.click('#edgeSettings')
    expect(page.locator('#edgeMode')).to_contain_text('Smart · Auto')
    page.fill('#edgeDialog input','Compare watermarking papers')
    page.click('#edgeDialog button[type=submit]')
    expect(page.locator('#edgeStatus')).to_contain_text('Local fallback · compare')
    expect(page.locator('.edgeLink')).to_have_count(2)
    page.goto(origin+'/classic.html#jobs')
    expect(page.locator('#jobsBoard')).to_be_visible()
    assert not errors, errors
    print('Installed setup, interrupted transfer, reuse, offline fallback and old shortcut passed')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port))
        browser.close()
        server.shutdown()
