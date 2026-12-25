"""Formulas must be typeset and explained whichever way the source delivered them."""
from test_app import Handler,ThreadingHTTPServer,sync_playwright,threading,os,expect

# A made-up paper in the form the page reader returns: LaTeX without $ marks, display equations followed by their number.
PAPER=r'''Title: Joint marks for talking videos

## 1 Introduction

However, existing detectors fail when only the sound track is replaced, because the pair x^{w}=(V,A) is checked as a whole, where V and A are the video track and the audio track respectively.

Our contributions are listed below.

* We define the marked clip x^{w}=(V^{w},A^{w}), where V^{w} is the marked video track and A^{w} is the marked audio track.

* We propose an embedder that computes x_{\text{m}}=x+\alpha\cdot\delta_{\theta}(x,m) for a message m, where \alpha is the watermark strength and \delta_{\theta} denotes the watermark signal.

* We introduce a 32-bit code of length n_{\text{bits}}=32 trained on 256\times 256 images.

## 3 Method

The clip length is T and the extractor reads the pair. Figure 1 shows the full pipeline of the proposed method with its embedder and its extractor.

The detection loss compares the score y_{i} with the label t_{i}, where N is the number of pixels:

\displaystyle\ell_{\text{det}}(\theta)\displaystyle=\frac{1}{N}\sum_{i=1}^{N}\left\|y_{i}-t_{i}\right\|^{2},(1)

The best threshold is \tau^{*}=\arg\min_{\tau}\mathcal{L}(\tau). We set \lambda=0.3 for all runs.

![Image 1](https://arxiv.org/html/2411.07231v2/x1.png)

Figure 1: Architecture. The embedder maps x to x^{w}=(V,A).

## 5 Conclusion

We showed that a joint mark x^{w}=(V,A) survives when one track is replaced, and that the loss \mathcal{L}=\mathcal{L}_{\text{det}}+\lambda\mathcal{L}_{\text{dec}} keeps both parts readable for every clip in our tests.
'''+('\n\nThe remaining text describes the data and the training setup in ordinary words.'*40)

def check(browser,origin,shots=None):
    page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block')
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def net(r):
        u=r.request.url
        if u.startswith(origin): return r.continue_()
        if 'r.jina.ai/https://arxiv.org/html' in u: return r.fulfill(status=200,content_type='text/plain',headers={'access-control-allow-origin':'*'},body=PAPER)
        return r.abort()
    page.route('**/*',net)
    page.goto(origin+'/')
    page.wait_for_load_state('load')

    # 1. the finder: formulas yes, ordinary text no
    found=page.evaluate("s=>Formula.find(s).map(x=>x.tex)",'The clip x^w=(V,A) has x_t = (1−t)x₀ + t·x₁ and O(n log n) cost.')
    assert found==['x^{w}=(V,A)','x_{t}=(1-t)x_{0}+t\\cdot x_{1}','O(n \\log n)'],found
    for text in ['See Fig. 3(a) and (Smith et al., 2024).','It costs US $5 or $1.73 billion.','CVPR (A*) or GPT-4 (V), F1 = 0.9, lr=0.1','file_name.py, data_x and https://a.b/x_t=(1,2)','CO₂ over 5 km², SHA-256, I/O, A/B test']:
        assert page.evaluate("s=>Formula.find(s)",text)==[],text
    # 2. raw LaTeX is marked once, simple symbols stay text, cuts never split a formula
    t=page.evaluate("s=>RR.tex(s)",r'Let x^{w}=(V,A) for 256\times 256 images.')
    assert t=='Let $x^{w}=(V,A)$ for 256×256 images.',t
    assert page.evaluate("s=>RR.tex(RR.tex(s))",r'Let x^{w}=(V,A).')=='Let $x^{w}=(V,A)$.'
    assert page.evaluate("()=>RR.mdCut('Some words before $x^{w}=(V,A)$ and after',22)").count('$')%2==0
    assert page.evaluate("()=>RR.mdPlain('Let $x^{w}=(V,A)$')")=='Let xʷ=(V,A)'

    # arXiv HTML: pieces of a displayed equation are joined, table cells keep their braces
    html='''<p class="ltx_para">The loss is <table class="ltx_equationgroup"><tr><td><math alttext="\\displaystyle L(x)"><mi>L</mi></math></td><td><math alttext="\\displaystyle=\\sum_{i}x_{i}^{2}"><mo>=</mo></math></td><td><span class="ltx_tag ltx_tag_equation">(4)</span></td></tr></table></p>'''
    joined=page.evaluate("h=>{const d=new DOMParser().parseFromString(h,'text/html');RR.mathSource(d);return d.body.textContent.replace(/\\s+/g,' ')}",html)
    assert '$$L(x) =\\sum_{i}x_{i}^{2}\\tag{4}$$' in joined,joined
    assert page.evaluate("s=>RR.texPlain(s)",r'$m\in\{0,1\}^{n_{\text{bits}}}$')=='m∈{0,1}^(n_bits)',page.evaluate("s=>RR.texPlain(s)",r'$m\in\{0,1\}^{n_{\text{bits}}}$')
    assert page.evaluate("()=>[BookMath.equation('for $n=32$'),BookMath.equation('a $x_{i}$'),BookMath.equation('$y=f(x)$')]")==[False,False,True]

    assert page.evaluate("()=>RR.tex('as: $$s=\\\\frac{a}{b}.$$ (1) The')")=='as: $$s=\\frac{a}{b}.\\tag{1}$$\n The',page.evaluate("()=>RR.tex('as: $$s=\\\\frac{a}{b}.$$ (1) The')")

    # 3. a paper, end to end
    page.evaluate("""()=>{location.hash='#/r/arxiv-2411.07231'}""")
    deck=page.locator('#deckStage')
    expect(page.locator('#chapters button').nth(10)).to_be_attached()
    expect(page.locator('#chapters')).to_contain_text('Contribution')
    page.wait_for_timeout(700)
    seen={}
    names=page.locator('#chapters button').all_inner_texts()
    for i,name in enumerate(names):
        page.locator('#chapters button').nth(i).click()
        page.wait_for_timeout(250)
        text=deck.inner_text()
        visible=deck.evaluate("""e=>{const c=e.cloneNode(true);c.querySelectorAll('.katex,.eqEasy').forEach(x=>x.remove());return c.textContent}""")
        assert '\\' not in visible and '^' not in visible and '$' not in visible,(name,visible)
        assert deck.locator('.slide').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),name
        if deck.locator('.eqEasy').count():
            seen[name]=deck.locator('.eqEasy').all_inner_texts()
            if shots: page.screenshot(path=f'{shots}/{i:02d}-{name}.png')
    if shots:
        for k,v in seen.items(): print('==',k); print('\n--\n'.join(v))
    joined=' '.join(' '.join(v) for v in seen.values()).replace('\n',' ')
    for part in ['the pair of','video track','audio track','watermark strength','Symbol meanings are quoted from this source']:
        assert part in joined,(part,joined)
    page.evaluate("()=>document.querySelector('#deckAsk').click()")
    panel=page.locator('#scholar')
    panel.locator('nav button',has_text='Method').click()
    panel.locator('summary',has_text='Equations in plain words').click()
    expect(panel.locator('.bookBlock math')).not_to_have_count(0)
    expect(panel).to_contain_text('Equation 1')
    expect(panel).to_contain_text('the sum (for i from 1 to')
    assert panel.locator('section').evaluate('e=>e.scrollWidth<=e.clientWidth')
    if shots:
        print('== scholar'); print('\n--\n'.join(panel.locator('.eqEasy').all_inner_texts()))
        panel.locator('.bookBlock').first.scroll_into_view_if_needed(); page.screenshot(path=f'{shots}/scholar.png')
    page.keyboard.press('Escape')

    # the bundled maths fonts must really load (the page policy once blocked them, which shrank sums and brackets)
    assert page.evaluate("async()=>{await document.fonts.load('20px KaTeX_Size2','∑');return [...document.fonts].some(f=>f.family.includes('KaTeX_Size2')&&f.status==='loaded')}")

    # 4. every bundled lesson formula
    page.evaluate("()=>{location.hash='';}")
    page.evaluate("""()=>{const el=document.querySelector('#deckStage');el.replaceChildren();document.querySelector('#deck').classList.remove('hidden');
      const s=document.createElement('div');s.className='slide';el.append(s);
      for(const [src] of BookMath.lessons){const p=document.createElement('article');p.textContent=src;s.append(p);}}""")
    page.wait_for_timeout(300)
    if shots:
        print('== lessons'); print('\n--\n'.join(deck.locator('.eqEasy').all_inner_texts()))
        page.screenshot(path=f'{shots}/lessons.png')
    assert deck.locator('.eqEasy').count()>=6
    assert not errors,errors
    print('Raw, flattened and marked formulas are typeset and explained')

if __name__=='__main__':
    import sys
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port),sys.argv[1] if len(sys.argv)>1 else None)
        browser.close()
        server.shutdown()
