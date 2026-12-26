"""Offline integration checks, including fixtures with ambiguous evidence."""
from test_app import Handler,ThreadingHTTPServer,sync_playwright,threading,os,expect

def check(browser,origin):
    page=browser.new_page(viewport={'width':360,'height':800},service_workers='block')
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) and not r.request.url.endswith('/data/feed.json') else r.abort())
    page.goto(origin+'/v2.html')
    page.wait_for_url(origin+'/')
    page.click('[data-go=discover]')
    page.click('[data-go=paper]')
    page.locator('.reel [data-act=ask]').first.click()
    panel=page.locator('#scholar')
    expect(panel).to_be_visible()
    for tab in ['Method','Results','Review','Ask']:
        panel.locator('nav button',has_text=tab).click()
    page.keyboard.press('Escape')
    page.click('#deckAsk')
    expect(panel).to_be_visible()
    page.evaluate("""()=>{
        PaperAgents.close();
        const g={n:1,caption:'Qualitative results',src:'data:image/png;base64,xxxx'};
        const arch={n:2,caption:'Our model architecture',src:'data:image/png;base64,xxxx'};
        const dk=window.fixture={it:{title:'Fixture',type:'paper',abstract:'First, the encoder extracts features. Then the decoder predicts masks. Accuracy is 95% on A. AUC reaches 95% on B.'},fig:{arch:g,figs:[g,arch],tables:[{n:3,caption:'Results on B',rows:[['Model','AUC'],['Baseline','80%'],['New','90%']]}]}};
        PaperAgents.open(dk,'Method')
    }""")
    expect(panel).to_contain_text('Original · Figure 2')
    panel.locator('nav button',has_text='Results').click()
    panel.get_by_text('80%',exact=True).click()
    panel.get_by_text('90%',exact=True).click()
    expect(panel).to_contain_text('10 percentage points')
    expect(panel).to_contain_text('95% on A')
    expect(panel).to_contain_text('95% on B')
    page.evaluate("""()=>{PaperAgents.close();fixture.fig={figs:[fixture.fig.figs[0]]};PaperAgents.open(fixture,'Method')}""")
    expect(panel).to_contain_text('Reconstructed steps')
    page.evaluate("""()=>{RR.settings.llm='gemini';RR.settings.llmKey='mock';RR.llm=async(task)=>task.includes('categories')?{tools:['Results','untrusted']}:{ids:[1000000,4],answer:'invented value'}}""")
    panel.locator('nav button',has_text='Ask').click()
    panel.locator('input').fill('AUC')
    panel.locator('form button').click()
    panel.get_by_text('Send to Gemini').click()
    expect(panel).to_contain_text('AI-selected evidence')
    expect(panel).not_to_contain_text('invented value')
    expect(panel).to_contain_text('Route · Results')
    expect(panel).not_to_contain_text('untrusted')
    page.evaluate('()=>{RR.llm=async()=>{throw Error()}}')
    panel.get_by_text('Send to Gemini').click()
    expect(panel).to_contain_text('Model unavailable')
    for width in [320,390,1280]:
        page.set_viewport_size({'width':width,'height':800})
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth')
    page.keyboard.press('Escape')
    page.click('#proofOpen')
    sample=browser.new_page()
    sample.set_content('<p>We propose a computer vision method with two novel encoders for scientific document analysis. We achieved 81% accuracy on Set A.</p>')
    page.set_input_files('#proof input[type=file]',dict(name='sample.pdf',mimeType='application/pdf',buffer=sample.pdf()))
    page.get_by_text('Open in Scholar',exact=True).click(timeout=15000)
    expect(panel).to_contain_text('Page 1')
    panel.locator('nav button',has_text='Results').click()
    expect(panel).to_contain_text('81% accuracy')
    panel.locator('nav button',has_text='Ask').click()
    panel.locator('input').fill('accuracy')
    panel.locator('form button').click()
    expect(panel).not_to_contain_text('Send to Gemini')
    page.keyboard.press('Escape')
    page.click('#deckClose')
    page.click('#btnSettings')
    expect(page.locator('[data-version]')).to_have_count(0)
    expect(page.locator('#edgeSettings')).to_be_visible()
    assert not errors,errors
    print('V2 navigation, figures, results, omission checks, model fallback and latest reader passed')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port))
        browser.close()
        server.shutdown()
