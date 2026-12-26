"""Smoke-test real slide navigation and phone layouts without external services."""
from test_app import Handler,ThreadingHTTPServer,sync_playwright,threading,os,expect

def check(browser,origin):
    p=browser.new_page(viewport={'width':320,'height':680},service_workers='block',reduced_motion='reduce')
    p.set_default_timeout(10000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    p.goto(origin+'/')
    expect(p.locator('.brand')).to_have_text('PaperInShot')
    expect(p.locator('#scholar')).to_have_count(1)
    p.click('[data-go=discover]')
    p.click('[data-go=paper]')
    p.evaluate('''()=>{
        RR.figures=async()=>{
            const sources=[['900','360','Diagram'],['120','120','A'],['120','120','B']].map(([w,h,label])=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><text y="65%">'+label+'</text></svg>'));
            return {id:'test',figs:[{src:sources[0],srcs:sources,n:1,caption:'Example graphical overview. Panel test.'}],ctxOf:{1:'Example.'},tables:[]}
        }
    }''')
    p.locator('.reel [data-act=open]').first.click()
    def jump(name):
        p.locator('#chapters').get_by_text(name,exact=True).first.click()
        expect(p.locator('#chapters [aria-current=step]')).to_have_text(name)
        assert p.locator('#deckStage .slide').evaluate('s=>s.scrollWidth<=s.clientWidth+1'),name
    expect(p.locator('#deckStage .slide')).to_have_attribute('data-shade','dark')
    # The original architecture figure precedes the problem when it is available.
    jump('Fig. 1')
    expect(p.locator('#deckStage .slide')).to_have_attribute('data-shade','light')
    jump('Problem')
    expect(p.locator('#deckStage .slide')).to_have_attribute('data-shade','dark')
    jump('Fig. 1')
    expect(p.locator('.figureTitle')).to_have_text('Example graphical overview')
    expect(p.locator('.panelPicker button')).to_have_count(3)
    p.click('.panelPicker button:nth-child(3)')
    p.click('.ffwrap img:not([hidden])')
    expect(p.locator('#zoom .lb-count')).to_have_text('3 / 3')
    p.keyboard.press('Escape')
    for w in [320,390,1280]:
        p.set_viewport_size({'width':w,'height':800})
        for title in ['Overview','Problem','Example','Idea','Steps','Method','Results','Limits','Source']:
            jump(title)
        jump('Example')
        p.click('.lessonDemo button')
        expect(p.locator('.lessonDemo button')).to_have_attribute('aria-pressed','true')
    p.click('#deckClose')
    p.set_viewport_size({'width':390,'height':820})
    p.click('[data-go=discover]')
    p.click('[data-go=concept]')
    p.locator('.reel [data-open]').first.click()
    expect(p.locator('.storyMark')).to_be_visible()
    p.click('#deckNext')
    expect(p.locator('#chapters button').nth(1)).to_have_attribute('aria-current','step')
    assert not errors,errors
    print('Shared paper and concept reader passed at mobile and desktop widths')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port))
        browser.close()
        server.shutdown()
