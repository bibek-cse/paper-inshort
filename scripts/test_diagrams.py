"""Open-access papers must show their original diagram: from the web version, or cut out of the PDF."""
from test_app import Handler,ThreadingHTTPServer,sync_playwright,threading,os,expect

WORDS='The embedder writes a hidden mark into every frame and the extractor reads the message back after the clip was edited by another person. '
SHEET='''<style>@page{size:A4;margin:2cm}body{font:11pt/1.4 serif;margin:0}figure{margin:14px 0;text-align:center}figcaption{font-size:10pt;margin-top:8px}</style>
<h2>Joint marks for talking videos</h2><p>'''+WORDS*5+'''</p>
<figure><svg width="520" height="130"><g fill="#cfe0ff" stroke="#234"><rect x="5" y="25" width="140" height="80"/><rect x="190" y="25" width="140" height="80"/><rect x="375" y="25" width="140" height="80"/></g><g font-size="16"><text x="35" y="70">Embedder</text><text x="215" y="70">Augmenter</text><text x="410" y="70">Extractor</text></g></svg>
<figcaption>Figure 1: Architecture of the proposed model with its embedder, augmenter and extractor.</figcaption></figure>
<p>'''+WORDS*8+'''</p><figure><svg width="300" height="120"><path d="M5 115 Q60 10 295 5" stroke="blue" fill="none" stroke-width="3"/></svg><figcaption>Figure 2: ROC curves of all methods.</figcaption></figure><p>'''+WORDS*6+'</p>'

def until(page,script,seconds=20):   # the page policy forbids eval, which wait_for_function needs
    for _ in range(seconds*5):
        if page.evaluate(script): return
        page.wait_for_timeout(200)
    raise AssertionError('Timed out: '+script)

def check(browser,origin,shots=None):
    maker=browser.new_page(); maker.set_content(SHEET); pdf=maker.pdf(prefer_css_page_size=True); maker.close()
    context=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=2)
    page=context.new_page(); page.set_default_timeout(15000)
    errors=[]; asked=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def net(r):
        u=r.request.url
        if u.startswith(origin): return r.continue_()
        if u.startswith('https://arxiv.org/pdf/'):
            asked.append(u); return r.fulfill(status=200,content_type='application/pdf',headers={'access-control-allow-origin':'*'},body=pdf)
        return r.abort()
    context.route('**/*',net)
    page.goto(origin+'/'); until(page,'()=>!!navigator.serviceWorker.controller'); page.wait_for_timeout(1500)

    # 1. choosing the diagram and naming it honestly
    pick=lambda caps:page.evaluate("c=>{const g=RR.mainFigure(c.map((caption,i)=>({n:i+1,caption,src:'x'})));return g&&[g.n,g.kind]}",caps)
    assert pick(['Overview. (a) The embedder marks the image.','Results on COCO'])==[1,'Overview']
    assert pick(['Teaser of the task.','Our network architecture.','Overview of data'])==[2,'Architecture']
    assert pick(['Steps of the method. (a) We pre-train a model.'])==[1,'Overview']
    assert pick(['A fake face.','Qualitative results'])==[1,'Original figure']
    assert pick(['Qualitative results','ROC curves of all methods','Ablation of our framework'])in([3,'Architecture'],None)
    assert pick(['Qualitative results','ROC curves of all methods']) is None

    assert pick(['A fake face.','Ablation on the network architecture and pre-training data'])==[1,'Original figure']
    assert pick(['Our network architecture with ablation switches.'])==[1,'Architecture']

    # 2. who is open
    assert page.evaluate("()=>['10.1145/3767308.1','10.21437/interspeech.2026-1','10.1109/tpami.2026.1'].map(doi=>RR.isOpen({doi}))")==[True,True,False]

    # 3. Springer-style article pages
    md='**Fig. 1**\n\n[![Image 5: figure 1](https://media.springernature.com/lw685/springer-static/image/a_Fig1_HTML.png)](https://link.springer.com/x/figures/1)\n\nOverview of the proposed UMCL framework\n\n[Full size image](https://x)\n'
    got=page.evaluate("m=>RR.parseSpringer(m)",md)
    assert len(got)==1 and got[0]['caption'].startswith('Overview of the proposed') and '/full/springer-static' in got[0]['src'],got

    # 4. a paper without web figures: the PDF gives the diagram
    page.evaluate("()=>{location.hash='#/r/arxiv-2411.07231'}")
    expect(page.locator('#chapters')).to_contain_text('Fig. 1',timeout=60000)
    page.locator('#chapters button',has_text='Method').first.click()
    stage=page.locator('#deckStage')
    slide=stage.locator('.slide.methodOnly')
    expect(slide).to_contain_text('Figure 1')
    expect(slide.locator('.methodMap,details,h3,.storyMark')).to_have_count(0)      # the diagram alone
    img=stage.locator('.figimgs img').first
    until(page,"()=>{const i=document.querySelector('#deckStage .figimgs img');return !!i&&i.complete&&i.naturalWidth>400}")
    size=img.evaluate('i=>[i.naturalWidth,i.naturalHeight,i.src]')
    assert size[0]/size[1]>2.5 and '/figs/pdf/2411.07231-1.webp' in size[2],size       # only the drawing, no text around it
    # lengthwise on an upright phone and filling most of the slide; upright once the screen itself turns
    until(page,"()=>!!document.querySelector('.methodFig img.placed.turned')")
    box=img.bounding_box(); room=stage.bounding_box()
    assert box['height']>box['width'] and box['height']>room['height']*.8,(box,room)
    expect(slide.locator('.turnHint')).to_be_visible()
    if shots: page.screenshot(path=shots+'/deck.png')
    img.click()
    until(page,"()=>!!document.querySelector('#zoom:not(.hidden) img.turned')")
    full=page.locator('#zoom img').bounding_box()
    assert full['height']>full['width'] and full['height']>=box['height']*.95 and full['x']>=-1 and full['x']+full['width']<=391,full
    if shots: page.screenshot(path=shots+'/full.png')
    page.click('[data-lb=in]'); assert page.locator('#zoom img').bounding_box()['height']>full['height']*1.9
    assert page.evaluate("()=>{const s=document.querySelector('.lb-stage');s.scrollTo(0,0);return document.querySelector('#zoom img').getBoundingClientRect().top>=s.getBoundingClientRect().top-1}")   # every edge can be reached
    page.click('[data-lb=close]')
    page.set_viewport_size({'width':844,'height':390})
    until(page,"()=>!!document.querySelector('.methodFig img.placed:not(.turned)')")
    if shots: page.screenshot(path=shots+'/landscape.png')
    page.set_viewport_size({'width':390,'height':844})
    until(page,"()=>!!document.querySelector('.methodFig img.placed.turned')")
    page.click('#deckAsk'); page.locator('#scholar nav button',has_text='Method').click()
    expect(page.locator('#scholar')).to_contain_text('Original · Figure 1 · architecture')
    if shots: page.screenshot(path=shots+'/scholar.png')
    page.keyboard.press('Escape')

    # 5. after a restart it comes from this device, and the feed card shows it too
    before=len(asked)
    page.goto(origin+'/?again'); page.wait_for_timeout(1500)
    figs=page.evaluate("async()=>{const p={id:'arxiv-2411.07231',arxiv:'2411.07231'};const L=await PdfFigures.saved(p);return [L.length,(await fetch(L[0].src)).status]}")
    assert figs[0]>=1 and figs[1]==200,figs
    assert len(asked)==before,'PDF downloaded twice'
    # text wrapped around a figure, and two figures printed side by side
    import base64
    data=base64.b64encode(open('scripts/fixtures/figures.pdf','rb').read()).decode()
    got=page.evaluate("""async d=>{const L=await PdfFigures.extract(Uint8Array.from(atob(d),c=>c.charCodeAt(0)),null),out={};
      for(const f of L){const b=await createImageBitmap(f.blob);out[f.n]=[f.caption,b.width/b.height]}return out}""",data)
    assert got['1'][0]=='Proportion of well-identified users. Detection with FPR=10⁻⁶ is kept fixed for all users.',got['1']
    assert got['3'][0]=='FPR Empirical check.' and got['3'][1]<2.6 and got['2'][1]>3.5 and got['4'][1]<1.8 and got['5'][1]<1.8,got
    # 6. pictures that cannot be kept never enter the saved copy
    assert page.evaluate("()=>PdfFigures.storable({figs:[{n:1,src:'blob:x',caption:''}]})") is None
    assert not errors,errors
    context.close()
    print('Original diagrams: choice, open-access labels, PDF extraction and offline reuse passed')

if __name__=='__main__':
    import sys
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port),sys.argv[1] if len(sys.argv)>1 else None)
        browser.close()
        server.shutdown()
