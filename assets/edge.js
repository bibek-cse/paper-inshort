// Installed clients prepare Smart after startup. Web visits prepare it on first use.
window.PaperEdge = (() => {
  const store = 'pis-edge-v1';
  const files = {
    wasm: ['https://cdn.jsdelivr.net/npm/@wllama/wllama@2.3.7/esm/single-thread/wllama.wasm',2158740],
    mini: ['https://huggingface.co/second-state/All-MiniLM-L6-v2-Embedding-GGUF/resolve/544f204f2eaa2d71361ffc74d6df7170285b286a/all-MiniLM-L6-v2-Q8_0.gguf',25008064],
    gemma: ['https://huggingface.co/unsloth/functiongemma-270m-it-GGUF/resolve/1de0f7fc7cae0062012c2e91ef02e642c161aa57/functiongemma-270m-it-Q4_0.gguf',241587424]
  };
  const tools = {find:'Search research papers', compare:'Compare papers side by side', save:'Save relevant papers to my library'};
  async function route(engine, query) {
    // Constrain decoding to one tool name. The model never supplies code or URLs.
    const declarations = Object.entries(tools).map(([name,desc]) =>
      '<start_function_declaration>declaration:'+name+'{description:<escape>'+desc+'<escape>}<end_function_declaration>').join('');
    const prompt = '<start_of_turn>developer\nYou are a model that can do function calling with the following functions'+declarations+
      '<end_of_turn>\n<start_of_turn>user\n'+query.replace(/[<>]/g,'')+'<end_of_turn>\n<start_of_turn>model\n<start_function_call>call:';
    const answer = (await engine.createCompletion(prompt,{nPredict:1,sampling:{temp:0}})).trim();
    return Object.hasOwn(tools,answer) ? answer : null;
  }

  async function install(cache, name, signal, report) {
    const [url,size] = files[name];
    if (await cache.match(url)) return;
    const response = await fetch(url,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
    if (!response.ok || !response.body) throw Error('Download unavailable. Check your connection and retry.');
    let bytes=0, last=-1;
    const stream = response.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        const pct = Math.floor(100*bytes/size);
        if (pct!==last) report('Downloading '+({wasm:'runtime',mini:'MiniLM',gemma:'FunctionGemma'})[name]+' · '+pct+'%');
        last=pct;
        controller.enqueue(chunk);
      },
      flush() { if (bytes!==size) throw Error('Incomplete model download'); }
    }));
    await cache.put(url,new Response(stream,{headers:{'Content-Type':name==='wasm'?'application/wasm':'application/octet-stream'}}));
  }

  async function infer(cache, name, action) {
    const {Wllama} = await import('./vendor/wllama-2.3.7.js');
    const runtime = await (await cache.match(files.wasm[0])).blob();
    const digest = await crypto.subtle.digest('SHA-256',await runtime.arrayBuffer());
    if (Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')!=='529c780d43cb57cb9ac7ef4c42e16463afb0b2dec4ecaae9a6df8179c435fd71')
      throw Error('Runtime integrity check failed');
    const url = URL.createObjectURL(runtime);
    const engine = new Wllama({'single-thread/wllama.wasm':url},{suppressNativeLog:true});
    try {
      const blob=await (await cache.match(files[name][0])).blob();
      if (blob.size!==files[name][1]) throw Error('Model incomplete');
      await engine.loadModel([blob],{n_threads:1,n_ctx:name==='mini'?256:512,n_batch:128,embeddings:name==='mini'});
      return await action(engine);
    } finally {
      try { if (engine.isModelLoaded()) await engine.exit(); } finally { URL.revokeObjectURL(url); }
    }
  }

  function attach({papers,open,save,esc}) {
    const dialog = document.createElement('dialog');
    dialog.id='edgeDialog';
    dialog.className='sheet-card';
    dialog.setAttribute('aria-labelledby','edgeTitle');
    dialog.innerHTML=`<div class="sheet-head"><h3 id="edgeTitle">On-device research</h3>
      <button class="icon-btn" id="edgeClose" aria-label="Close">✕</button></div>
      <p class="hint" id="edgeMode"></p>
      <form class="sform"><input type="search" required maxlength="160" aria-label="Private research command" placeholder="Find watermarking papers">
      <button type="submit">Run</button></form>
      <p class="hint small">Try “Compare audio deepfake papers” or “Save watermarking papers”.</p>
      <p class="hint small">Searches loaded and saved papers. Commands stay here. Open a paper to access its online sources.</p>
      <p id="edgeStatus" role="status" class="hint"></p><button class="ghost" id="edgeStop" hidden>Cancel</button>
      <div id="edgeResults" class="mini-list"></div>
      <details><summary>Smart downloads</summary>
      <p class="hint small">MiniLM, FunctionGemma and the runtime use about 269 MB. Downloads from Hugging Face and jsDelivr start automatically. Wi-Fi recommended.</p>
      <p class="hint" id="edgeProgress" role="status"></p>
      <button class="ghost wide" id="edgeRetry" hidden>Resume setup</button>
      <button class="ghost wide" id="edgePause" hidden>Pause downloads</button>
      <p class="hint small">FunctionGemma selects an action. It may make mistakes and needs extra free RAM. <a href="https://ai.google.dev/gemma/terms" target="_blank" rel="noopener noreferrer">Gemma terms ↗</a></p>
      <button class="ghost wide" id="edgeRemove">Remove local models</button></details>`;
    document.body.append(dialog);
    const el = s=>dialog.querySelector(s);
    const status = text=>{el('#edgeStatus').textContent=text};
    const out=el('#edgeResults'), input=el('input');
    // Up to 96 normalized vectors (144 KiB plus keys), discarded on page exit.
    const vectors=new Map();
    let cache, mini=false, gemma=false, job, setup, controller, optedOut=false;
    const progress=text=>{
      el('#edgeProgress').textContent=text;
      const title=gemma?'Smart · Auto · Ready':'Smart · Auto · '+text;
      for(const id of ['edgeSettings','edgeSearch']){
        const button=document.getElementById(id);
        if(button)button.title=title;
      }
    };
    function paused(){
      try{return optedOut || localStorage.getItem('pis.edge.paused')==='1';}catch{return optedOut;}
    }
    function pause(value){
      optedOut=value;
      try{if(value)localStorage.setItem('pis.edge.paused','1');else localStorage.removeItem('pis.edge.paused');}catch{}
      if(value)controller?.abort();
    }
    function updateUI(){
      el('#edgeMode').textContent='Smart · Auto · '+(gemma?'FunctionGemma + MiniLM':mini?'MiniLM ready':'Keyword search available');
      el('#edgeRetry').hidden=!!controller || gemma;
      el('#edgePause').hidden=!controller || gemma;
      el('#edgeRemove').hidden=!mini || !!controller;
      if(!gemma)el('details').open=true;
    }
    async function loadState(){
      cache=await caches.open(store);
      const urls=new Set(Object.values(files).map(([url])=>url));
      const keys=new Set((await cache.keys()).map(r=>r.url));
      for(const key of keys)if(!urls.has(key))await cache.delete(key);
      mini=keys.has(files.wasm[0]) && keys.has(files.mini[0]);
      gemma=mini && keys.has(files.gemma[0]);
      updateUI();
      return Object.keys(files).filter(k=>!keys.has(files[k][0]));
    }
    async function prepare(){
      const missing=await loadState();
      if(!missing.length)return progress('Both models are installed.');
      if(paused())return progress('Automatic download paused.');
      if(!navigator.onLine)return progress('Offline. Setup will continue when you reconnect.');
      if(navigator.connection?.saveData && !forceDownload)return progress('Data Saver is on. Tap Resume setup to download now.');
      const needed=missing.reduce((sum,k)=>sum+files[k][1],0);
      const disk=await navigator.storage?.estimate?.().catch(()=>null);
      if(disk && disk.quota-disk.usage < needed+5000000)return progress('Free at least '+Math.ceil(needed/1000000+5)+' MB and retry.');
      controller=new AbortController();
      updateUI();
      const signal=controller.signal;
      for(const name of missing){
        signal.throwIfAborted();
        await install(cache,name,signal,progress);
        await loadState();
      }
      progress('Both models are installed.');
      if(gemma)el('details').open=false;
    }
    let forceDownload=false;
    function ensure(){
      if(setup)return setup;
      progress('Checking installed models…');
      setup=Promise.resolve().then(()=>navigator.locks?.request ?
        navigator.locks.request(store,prepare) : prepare()).catch(e=>{
        progress(paused()?'Automatic download paused.':e.name==='QuotaExceededError'?
          'Insufficient storage. Free space and retry.':'Setup interrupted. Check your connection and browser storage, then resume.');
      }).finally(()=>{controller=null;setup=null;updateUI();});
      return setup;
    }
    el('#edgeRetry').onclick=()=>{pause(false);forceDownload=true;ensure();};
    el('#edgePause').onclick=()=>pause(true);
    el('#edgeRemove').onclick=async()=>{
      pause(true);
      vectors.clear();
      await caches.delete(store);
      await loadState();
      progress('Models removed. Tap Resume setup to restore them.');
    };
    let active=false;
    function start(){
      active=true;
      return ensure();
    }
    addEventListener('online',()=>{if(active && !paused())ensure();});
    addEventListener('appinstalled',start);
    if(window.PaperInShotNative || navigator.standalone || matchMedia('(display-mode: standalone)').matches ||
       new URLSearchParams(location.search).get('source')==='pwa'){
      if(window.requestIdleCallback)requestIdleCallback(start,{timeout:1800});
      else setTimeout(start,400);
    }
    async function run(fn) {
      if(job)return;
      job=new AbortController();
      const signal=job.signal;
      const controls=dialog.querySelectorAll('form button, form input, #edgeRemove');
      controls.forEach(b=>b.disabled=true);
      el('#edgeStop').hidden=false;
      out.replaceChildren();
      try { await fn(signal); }
      catch(e) {
        out.replaceChildren();
        status(signal.aborted?'Cancelled.':e.name==='QuotaExceededError'?'Insufficient storage. Free space or use Lite.':'Could not complete this task. Check storage and connectivity and try again.');
      } finally {
        controls.forEach(b=>b.disabled=false);
        el('#edgeStop').hidden=true;
        job=null;
      }
    }
    function cancel(){if(job){job.abort();status('Stopping after the current operation…');}}
    el('#edgeClose').onclick=()=>dialog.close();
    dialog.onclose=cancel;
    el('#edgeStop').onclick=cancel;
    async function search(signal) {
      // Do not wait on the downloads. A cold launch can already have usable weights.
      if(!cache)await loadState().catch(()=>{});
      const query=input.value.trim();
      if(!query)return status('Enter a topic.');
      const words=query.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w=>!['papers','compare','save','find','please','on','about','the','show','and','me','my','to','library'].includes(w))||[];
      if(!words.length)return status('Include a research topic.');
      const source=[...new Map(papers().filter(p=>p?.type==='paper' && p.title).map(p=>[p.id,p])).values()];
      const year=query.match(/\b20\d\d\b/)?.[0];
      const venue=query.match(/\b(CVPR|ICCV|ICLR|ECCV|NeurIPS|ICML|AAAI|IJCAI|TPAMI|ACM MM|ICDAR)\b/i)?.[0];
      const rows=[];
      for(const p of source){
        if(year && String(p.year||p.date||'').slice(0,4)!==year)continue;
        if(venue && !(p.venueShort+' '+p.venue).toLowerCase().includes(venue.toLowerCase()))continue;
        const title=p.title.toLowerCase(), snippet=(p.abstract||p.inshort||'').slice(0,500).toLowerCase();
        const hits=words.reduce((sum,w)=>sum+(title.includes(w)?3:snippet.includes(w)?1:0),0);
        if(hits || mini || venue || year)rows.push({p,hits});
      }
      if(!rows.length)return status('No local matches. Try a broader topic or load more papers.');
      rows.sort((a,b)=>b.hits-a.hits);
      const pool=rows.slice(0, navigator.deviceMemory <= 4 ? 10 : 20);
      // Show matching titles immediately during CPU inference.
      if(mini){
        for(const {p} of pool.filter(r=>r.hits).slice(0,3)){
          const preview=document.createElement('p');
          preview.className='hint small';
          preview.textContent=p.title;
          out.append(preview);
        }
      }
      let tool=null;
      if(gemma){
        status('FunctionGemma is choosing an action…');
        try {tool=await infer(cache,'gemma',e=>route(e,query));} catch {tool=null;}
        signal.throwIfAborted();
      }
      const routed=!!tool;
      if(!tool)tool=/^(?:compare|contrast)\b/i.test(query)?'compare':/^(?:save|shortlist|bookmark)\b/i.test(query)?'save':'find';
      let semantic=false;
      if(mini){
        status('Loading MiniLM…');
        try {
          await infer(cache,'mini',async engine=>{
            const embed=async text=>{
              signal.throwIfAborted();
              const ids=await engine.tokenize(text,false);
              await engine.kvClear();
              return engine.embeddings([engine.getBOS(),...ids.slice(0,94),engine.getEOS()]);
            };
            const vector=await embed(words.join(' '));
            for(const [i,row] of pool.entries()){
              status('MiniLM · matching '+(i+1)+' of '+pool.length);
              const key=row.p.title+' '+(row.p.abstract||row.p.inshort||'').slice(0,180);
              let v=vectors.get(key);
              if(!v){
                v=Float32Array.from(await embed(key));
                if(vectors.size>=96)vectors.delete(vectors.keys().next().value);
                vectors.set(key,v);
              }
              row.sim=v.reduce((sum,x,j)=>sum+x*vector[j],0);
            }
          });
          semantic=true;
          pool.sort((a,b)=>b.sim-a.sim);
        } catch {signal.throwIfAborted();}
      }
      signal.throwIfAborted();
      out.replaceChildren();
      const result=pool.filter(r=>semantic||r.hits||venue||year).slice(0,tool==='compare'?2:5);
      status((routed?'FunctionGemma':'Local fallback')+' · '+tool+' · '+
        (semantic?'MiniLM ranked '+pool.length+' candidates':mini?'MiniLM unavailable · keyword matches':'Keyword matches')+
        (result.length?'':' · No matches'));
      for(const {p} of result){
        const card=document.createElement('article');
        card.className='mini';
        card.innerHTML=`<button class="edgeLink">${esc(p.title)}</button><p class="hint small">${esc(p.venueShort||p.venue||'')} ${esc(p.year||'')}</p>`;
        card.querySelector('button').onclick=()=>{dialog.close();open(p)};
        if(tool==='compare'){
          const excerpt=document.createElement('p');
          excerpt.textContent=p.abstract?'Abstract · '+p.abstract.slice(0,450)+(p.abstract.length>450?'…':''):p.inshort?'Brief · '+p.inshort:'Abstract unavailable';
          card.append(excerpt);
        }
        if(tool==='save'){
          const button=document.createElement('button');
          button.className='ghost';
          button.textContent='Save to Library';
          button.onclick=()=>{ save(p); button.textContent='Saved'; button.disabled=true; };
          card.append(button);
        }
        out.append(card);
      }
    }
    el('form').onsubmit=e=>{e.preventDefault();input.blur();run(search)};
    return ()=>{dialog.showModal();if(!job){status('');out.replaceChildren();}start();};
  }
  return {attach,files,store,install,infer,route};
})();
