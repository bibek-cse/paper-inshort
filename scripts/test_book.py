"""Exercise the local KaTeX bundle, concept examples and v1/v2 navigation."""
from test_app import Handler,ThreadingHTTPServer,sync_playwright,threading,os,expect

def check(browser,origin):
    page=browser.new_page(viewport={'width':360,'height':800},service_workers='block')
    page.set_default_timeout(8000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    page.goto(origin+'/')
    page.click('[data-go=profile]')
    expect(page.locator('.tryScholar')).to_have_attribute('aria-pressed','true')
    page.click('#settingsSheet [data-close]')
    page.wait_for_load_state('load');assert page.evaluate('!!window.BookMath')
    page.evaluate(r"""()=>{
      const el=document.querySelector('#deckStage');
      for(const [src] of BookMath.lessons){
        const p=document.createElement('p');p.textContent=src;el.append(p);
      }
      const p=document.createElement('p');
      p.textContent=RR.tex(String.raw@For $x_i$, evaluate \[\frac{\sum_i x_i^2}{\sqrt{n}}\] and \(\alpha\)@);
      el.append(p);
    }""".replace('@',chr(96)))
    expect(page.locator('#deckStage .bookBlock')).to_have_count(11)
    expect(page.locator('#deckStage .bookEq math')).to_have_count(19)
    assert page.evaluate("""async()=>{await document.fonts.ready;return [...document.fonts].every(f=>f.status!=='error')}""")
    page.evaluate(r"""()=>{PaperAgents.open({it:{type:'paper',title:'Attention',abstract:RR.tex(String.raw@We propose an attention module. The output is $$Y=\operatorname{softmax}\left(\frac{QK^T}{\sqrt{d}}\right)V$$ for each head.@)}},'Method')}""".replace('@',chr(96)))
    page.locator('#scholar summary').first.click()
    expect(page.locator('#scholar .bookBlock math')).to_have_count(1)
    assert page.locator('#scholar section').evaluate('e=>e.scrollWidth<=e.clientWidth')
    page.keyboard.press('Escape')
    page.click('[data-go=profile]')
    page.click('#stable')
    page.wait_for_url(origin+'/classic.html')
    page.click('[data-go=profile]')
    expect(page.locator('#stable')).to_have_attribute('aria-pressed','true')
    assert not errors,errors
    print('Book math, local fonts, Scholar equations and version switching passed')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port))
        browser.close()
        server.shutdown()
