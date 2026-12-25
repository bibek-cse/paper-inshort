"""Offline storage with local publisher fixtures and a simulated Android bridge."""
from test_app import Handler,ThreadingHTTPServer,sync_playwright,threading,os,expect

def check(browser,origin):
    page=browser.new_page(service_workers='block')
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    page.goto(origin+'/')
    pdf=list(page.pdf())
    page.evaluate("""async data=>{
        await PaperPDF.ready;
        window.example={type:'paper',title:'Test paper',doi:'10.1145/123.99',id:'acm-test',venue:'ACM',abstract:'A test.'};
        window.sample=new Blob([new Uint8Array(data)],{type:'application/pdf'});
        const original=fetch;
        window.calls=0;
        window.fetch=(u,...args)=>String(u).startsWith('https://dl.acm.org/doi/pdf/')?
          Promise.resolve(new Response(++calls===1?'<html>Sign in</html>':sample)):original(u,...args);
        RR.campus.on=true;
        localStorage.setItem('pis.campus.pdf','off');
        await PaperPDF.visit(example);
        if(calls)throw Error('Disabled auto-save');
        localStorage.removeItem('pis.campus.pdf');
        await PaperPDF.visit(example);
        if(PaperPDF.has(example)||calls!==1)throw Error('Login response');
        await Promise.all([PaperPDF.visit(example),PaperPDF.visit({...example,id:'other'})]);
        await PaperPDF.visit(example);
        if(!PaperPDF.has(example)||calls!==2)throw Error('Duplicate download');
        const second={...example,doi:'10.1145/124',id:'second'};
        await PaperPDF.queue(second,'import',sample.slice(0,50));
        if(PaperPDF.has(second))throw Error('Partial file');
        RR.disk.dir=await navigator.storage.getDirectory();
        RR.disk.state='on';
        await PaperPDF.queue(second,'import',sample);
        if(!PaperPDF.has(second)||!PaperPDF.settings().includes('2 PDFs'))throw Error('Folder import');
        await RR.disk.dir.getDirectoryHandle('PaperInShot-PDFs');
    }""",pdf)
    page.reload()
    page.context.set_offline(True)
    page.evaluate("""async()=>{
        await PaperPDF.ready;
        const papers=PaperPDF.list();
        const p=papers.find(x=>x.id==='acm-test');
        await PaperPDF.visit(p);
        PaperLibrary(document.body,[...papers,{...p,id:'empty',doi:'10.1145/999'}],()=>{});
    }""")
    page.get_by_text('Offline PDFs',exact=True).click()
    expect(page.locator('.libRows article')).to_have_count(2)
    with page.expect_download(timeout=5000) as download:
        page.get_by_text('Download copy',exact=True).first.click()
    assert list(download.value.path().read_bytes())==pdf
    page.close()
    page=browser.new_page(service_workers='block')
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
    page.add_init_script("""window.PaperInShotNative={pdfRequest(token,op,id,url){
        const saved=op==='save' && /^[a-f0-9]{64}$/.test(id) && url.startsWith('https://dl.acm.org/');
        setTimeout(()=>PaperPDF.receive(token,saved?{where:'SD card',bytes:2048}:{}),1);
    }}""")
    page.goto(origin+'/')
    page.evaluate("""async()=>{
        const p={type:'paper',title:'Mock Android',doi:'10.1145/999',id:'android'};
        PaperPDF.mount(document.body,p);
        await PaperPDF.queue(p,'save');
    }""")
    expect(page.locator('.paperFile')).to_contain_text('SD card')
    page.close()
    print('PDF checks, deduplication, folder import, offline retrieval and simulated SD passed')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as engine:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=engine.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
        check(browser,'http://127.0.0.1:'+str(server.server_port))
        browser.close()
        server.shutdown()
