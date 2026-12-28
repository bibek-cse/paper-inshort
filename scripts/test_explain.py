"""Explain simply, with a stand-in for the engine: setup text, live sentences, the check, stop, memory of the level."""
from test_app import Handler, ThreadingHTTPServer, sync_playwright, threading, os, expect

ENGINE = """export class Wllama{
  cacheManager={delete:async()=>{window.removed=1}};
  async loadModelFromUrl(u,o){window.calls=(window.calls||0)+1;if(window.fail)throw Error('no');o.progressCallback({loaded:1,total:2})}
  async exit(){window.exits=(window.exits||0)+1}
  async createCompletion(o){window.asked=o.prompt;const words=window.answer.split(/(?<= )/);
    return (async function*(){for(const text of words){if(window.slow)await new Promise(r=>setTimeout(r,60));yield {choices:[{text}]}}})()}
}"""

# The page's security policy blocks wait_for_function.
until = 'async k=>{for(let i=0;i<80;i++){if(window[k]===1)return;await new Promise(r=>setTimeout(r,50))}throw Error(k)}'

def check(browser, origin):
    page = browser.new_page(viewport={'width': 360, 'height': 800}, service_workers='block')
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
    page.route('**/wllama-4.1.0.js', lambda r: r.fulfill(body=ENGINE, content_type='text/javascript'))
    page.goto(origin + '/')
    page.evaluate("""async()=>{
      await (await caches.open('pis-explain-v1')).put(PaperExplain.runtime,new Response('x'));
      window.answer='Fake pictures are hard to spot. The method reads 32 bits. It reaches 99% on LAION. It works after crops. And then it';
      window.dk={it:{id:'t1',type:'paper',title:'Fixture',abstract:'We hide 32 bits in a picture and read them after crops. '.repeat(6)},fig:null};
      PaperAgents.open(dk,'Brief')}""")
    box = page.locator('#scholar .explain')
    expect(box).to_contain_text('392 MB once')
    box.get_by_text('Download and explain').click()
    expect(box).to_contain_text('1 sentence was left out')
    expect(box.locator('p')).to_have_text('Fake pictures are hard to spot. The method reads 32 bits. It works after crops.')
    assert page.evaluate("window.exits===1 && asked.includes('someone new to the field')")
    # Another level is remembered, and a written explanation opens again without the model.
    box.get_by_text('Expert', exact=True).click()
    expect(box.locator('p')).to_have_count(0)
    box.get_by_role('button', name='Explain simply').click()
    expect(box.locator('p')).to_contain_text('32 bits')
    page.reload()
    page.evaluate("window.dk={it:{id:'t1',type:'paper',title:'Fixture',abstract:'We hide 32 bits in a picture and read them after crops. '.repeat(6)},fig:null};PaperAgents.open(dk,'Brief')")
    expect(box.locator('[aria-pressed=true]')).to_have_text('Expert')
    expect(box.locator('p')).to_contain_text('32 bits')
    assert page.evaluate('!window.calls')
    if os.environ.get('SHOT'): page.screenshot(path=os.environ['SHOT'])
    # New evidence that arrives while it writes must not wipe the answer; closing stops the model.
    page.evaluate("window.answer='One plain sentence about crops. '.repeat(40);window.slow=1")
    box.get_by_text('Write it again').click()
    expect(box.locator('p')).to_contain_text('One plain sentence')
    page.evaluate("dk.text={evidenceText:'A new passage arrives while the model writes.'};PaperAgents.index(dk)")
    expect(box.get_by_text('Stop', exact=True)).to_be_visible()
    page.evaluate('PaperAgents.close()')
    page.evaluate(until, 'exits')
    page.evaluate("window.slow=0;window.fail=1;PaperAgents.open(dk,'Brief')")
    box.get_by_text('Write it again').click()
    expect(box).to_contain_text('could not run here')
    box.get_by_text('Remove the model').click()
    page.evaluate(until, 'removed')
    expect(box.get_by_text('Remove the model')).to_be_hidden()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    # No abstract: no card.
    page.evaluate("PaperAgents.close();PaperAgents.open({it:{id:'t2',type:'paper',title:'Short',abstract:'Too short.'},fig:null},'Brief')")
    expect(box).to_have_count(0)
    assert not errors, errors
    print('Explain simply passed')

if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as engine:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser, 'http://127.0.0.1:' + str(server.server_port))
        browser.close()
        server.shutdown()
