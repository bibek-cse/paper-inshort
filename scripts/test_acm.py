"""Offline browser regression for ACM MM download, extraction and result slides."""
from test_diagrams import SHEET, until

def check(browser,origin):
    page=browser.new_page(service_workers='block',viewport={'width':390,'height':844})
    page.set_content(SHEET.replace('<p>','<p>Figure 1 shows how the embedder writes a mark into each frame. ',1)+'<h3 style="break-before:page">Table 1: Accuracy on the test split</h3><p>Baseline 81.2% Proposed 91.3%</p>')
    pdf=page.pdf(prefer_css_page_size=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    calls=[]
    url='https://dl.acm.org/doi/pdf/10.1145/123.456'
    def route(r):
        if r.request.url.startswith(origin): return r.continue_()
        if r.request.url==url:
            calls.append(url)
            return r.fulfill(body=pdf,content_type='application/pdf',headers={'Access-Control-Allow-Origin':'*'})
        return r.abort()
    page.route('**/*',route)
    page.goto(origin+'/')
    until(page,'()=>!!window.PaperPDF && !!window.PaperAgents')
    page.evaluate("""async()=>{
      await PaperPDF.ready;
      RR.campus.on=false;
      window.paper={type:'paper',id:'mm-check',venueShort:'ACM MM',doi:'10.1145/123.456',
        title:'Joint marks for talking videos',domain:'cv',abstract:'We present an architecture for video watermarking.',oa:true};
      if(PaperPDF.mm({...paper,venue:'ACM Multimedia Asia'}))throw Error('Wrong venue');
      RR.fetchById=async()=>paper;
      RR.s2=RR.related=RR.figures=RR.paperText=async()=>null;
      history.pushState({},'', '#/r/mm-check');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }""")
    until(page,"()=>[...document.querySelectorAll('#chapters button')].some(b=>b.title.startsWith('PDF p.'))")
    assert page.locator('#chapters button').nth(1).get_attribute('title')=='Fig. 1'
    until(page,"()=>document.querySelector('#deckStage .cover img[data-zoom]')?.naturalWidth>0")
    page.locator('.figureJump').click()
    until(page,"()=>document.querySelector('#deckStage .figureGuide')?.textContent.includes('embedder writes a mark')")
    assert page.locator('#chapters button[title="Fig. 1"]').count()==1
    page.locator('#chapters button[title^="PDF p."]').first.click()
    until(page,"()=>document.querySelector('#deckStage img[data-zoom]')?.naturalWidth>0")
    assert page.locator('#deckStage a[href*="#page="]').first.get_attribute('href').startswith(url+'#page=')
    page.locator('#deckStage img[data-zoom]').first.click()
    assert 'Table 1' in page.locator('#zoom .lb-cap').inner_text()
    assert page.evaluate("""async()=>{
      await PaperPDF.visit(paper);
      const fig=PdfFigures.merge(null,await PdfFigures.saved(paper),null,paper);
      return fig.arch?.n===1 && fig.resultPages.length===1 && !fig.figs.some(f=>f.resultPage);
    }""")
    assert len(calls)==1 and not errors,(calls,errors)
    page.close()
    print('ACM MM automatic PDF, architecture, result page, zoom and reuse passed')

    # ACM PDF unavailable, no metadata providers reachable. Licensed figures must still appear.
    page=browser.new_page(service_workers='block',viewport={'width':390,'height':844})
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',route)
    page.goto(origin+'/#/r/doi%3A10.1145%2F3767308.3836542')
    until(page,"()=>document.querySelector('#deckStage .cover img[data-zoom]')?.naturalWidth>0")
    assert page.locator('#chapters button').nth(1).get_attribute('title')=='Fig. 1'
    assert page.locator('#deckStage a[href*="/doi/epdf/"]').count()>=1
    page.locator('.figureJump').click()
    until(page,"()=>document.querySelector('.figureGuide')?.textContent.includes('reconstruction error')")
    page.locator('#chapters button[title="Fig. 2"]').click()
    until(page,"()=>document.querySelector('.ffwrap img')?.naturalWidth>0")
    page.locator('#chapters button[title="Table 5"]').click()
    assert '99.65' in page.locator('#deckStage table').inner_text()
    page.locator('#chapters button[title="Table 7"]').click()
    assert '81.6' in page.locator('#deckStage table').inner_text()
    assert not errors,errors
    page.close()
    print('REPSR fallback with no remote content: cover, both figures and tables 5/7 passed')
