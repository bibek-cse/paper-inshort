// On-device search. Only the explicit install buttons can fetch model weights.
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
      <div class="segs"><button class="seg on" data-tool="find">Find</button><button class="seg" data-tool="compare">Compare</button><button class="seg" data-tool="save">Shortlist</button><button class="seg" data-tool="auto" hidden>Auto</button></div>
      <p class="hint small">Searches loaded and saved papers. Commands stay here. Open a paper to access its online sources.</p>
      <p id="edgeStatus" role="status" class="hint"></p><button class="ghost" id="edgeStop" hidden>Cancel</button>
      <div id="edgeResults" class="mini-list"></div>
      <details><summary>Manage models</summary>
      <p class="hint small">Optional downloads from Hugging Face and jsDelivr. Use Wi-Fi. Shared runtime adds about 2.4 MB. Your browser may evict stored files.</p>
      <button class="ghost wide" id="edgeMini">Install MiniLM Q8 · 25 MB</button>
      <button class="ghost wide" id="edgeGemma">Add FunctionGemma Q4 · 242 MB</button>
      <p class="hint small">FunctionGemma selects an action. It may make mistakes and needs extra free RAM. <a href="https://ai.google.dev/gemma/terms" target="_blank" rel="noopener noreferrer">Gemma terms ↗</a></p>
      <button class="ghost wide" id="edgeRemove">Remove local models</button></details>`;
    document.body.append(dialog);
    const el = s=>dialog.querySelector(s);
    const status = text=>{el('#edgeStatus').textContent=text};
    const out=el('#edgeResults'), input=el('input');
    // Up to 96 normalized vectors (144 KiB plus keys), discarded on page exit.
    const vectors=new Map();
    let cache, mini=false, gemma=false, mode='find', job;
    function select(value) {
      mode=value;
      dialog.querySelectorAll('[data-tool]').forEach(b=>{
        b.classList.toggle('on',b.dataset.tool===mode);
        b.setAttribute('aria-pressed',String(b.dataset.tool===mode));
      });
    }
    async function refresh() {
      try {
        cache=await caches.open(store);
        const has = async key=>!!await cache.match(files[key][0]);
        mini=await has('wasm') && await has('mini');
        gemma=mini && await has('gemma');
      } catch { cache=null; mini=gemma=false; }
      el('#edgeMode').textContent=gemma?'Smart · FunctionGemma + MiniLM':mini?'Semantic · MiniLM':'Lite · keyword search';
      el('#edgeMini').hidden=mini || !cache;
      el('#edgeGemma').hidden=!mini || gemma;
      el('#edgeRemove').hidden=!cache || !(await cache.keys()).length;
      el('[data-tool=auto]').hidden=!gemma;
      el('details').open=!mini;
      if(!cache) status('Model storage unavailable in this browser. Lite search still works.');
      select(gemma?'auto':'find');
    }
    async function run(fn) {
      if(job)return;
      job=new AbortController();
      const signal=job.signal;
      const controls=dialog.querySelectorAll('button:not(#edgeStop):not(#edgeClose), input');
      controls.forEach(b=>b.disabled=true);
      el('#edgeStop').hidden=false;
      out.replaceChildren();
      try { await fn(signal); }
      catch(e) {
        status(signal.aborted?'Cancelled.':e.name==='QuotaExceededError'?'Insufficient storage. Free space or use Lite.':'Could not complete this task. Check storage and connectivity or remove models to use Lite.');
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
    dialog.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>select(b.dataset.tool));
    function download(name) {
      return run(async signal=>{
        status('Preparing download…');
        await import('./vendor/wllama-2.3.7.js');
        await install(cache,'wasm',signal,status);
        await install(cache,name,signal,status);
        await refresh();
        status(name==='mini'?'Semantic search ready. Open Manage models for Auto mode.':'Auto mode ready. Try “Compare audio deepfake papers”.');
      });
    }
    el('#edgeMini').onclick=()=>download('mini');
    el('#edgeGemma').onclick=()=>download('gemma');
    el('#edgeRemove').onclick=()=>run(async()=>{
      vectors.clear();
      await caches.delete(store);
      await refresh();
      status('Model downloads removed. Your papers are unchanged.');
    });

    async function search(signal) {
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
      let tool=mode;
      if(mode==='auto'){
        status('FunctionGemma is choosing an action…');
        try {tool=await infer(cache,'gemma',e=>route(e,query));} catch {tool=null;}
        signal.throwIfAborted();
      }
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
      const result=pool.filter(r=>semantic||r.hits||venue||year).slice(0,tool==='compare'?2:5);
      status((mode==='auto'?(tool?'FunctionGemma · '+tool:'Routing unavailable · Find')+' · ':'')+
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
    return async ()=>{dialog.showModal();if(!job){status('');out.replaceChildren();await refresh();}};
  }
  return {attach,files,store,install,infer,route};
})();
