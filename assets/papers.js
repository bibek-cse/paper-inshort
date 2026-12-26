// Personal PDF library. A reading card, URL or login page never counts as a PDF.
window.PaperPDF=(()=>{
  'use strict';
  const RR=window.RR,D=RR.disk,db=D.pdfDB,limit=60*1024*1024;
  const native=typeof window.PaperInShotNative?.pdfRequest==='function';
  const pending=new Map(),states=new Map(),active=new Map(),jobs=[];
  let catalog={},seq=0,running=false;
  const ready=D.ready.then(async()=>{catalog=await db.read('catalog')||{};}).catch(()=>{});
  const identity=p=>String(p.doi?'doi:'+p.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,''):p.id).trim().toLowerCase();
  async function hash(key){
    const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('');
  }
  const enabled=()=>localStorage.getItem('pis.campus.pdf')!=='off';
  const gated=p=>p.type==='paper'&&!p.oa&&!p.arxiv&&!/^arxiv[-:]/.test(p.id);   // saved automatically on campus
  const MB=n=>(n/1048576).toFixed(1)+' MB';
  const publisher=/^(?:dl\.acm\.org|ieeexplore\.ieee\.org|link\.springer\.com|www\.nature\.com|onlinelibrary\.wiley\.com|www\.sciencedirect\.com|www\.mdpi\.com)$/;
  function mm(p){
    const venue=[p.venueShort,p.venue].join(' ');
    return /^doi:10\.1145\/\d+\.\d+$/.test(identity(p)) &&
      /\b(?:ACM\s*MM|ACM (?:International Conference on )?Multimedia|MM ['’]?\d{2})\b/i.test(venue) &&
      !/\b(?:retrieval|asia|workshops?)\b/i.test(venue);
  }
  const official=p=>'https://dl.acm.org/doi/pdf/'+identity(p).slice(4);
  function sources(p){
    const doi=(p.doi||'').trim();
    const out=mm(p)?[official(p)]:[p.publisherPdf];
    if(/^10\.1145\/[\d.]+$/i.test(doi))out.push('https://dl.acm.org/doi/pdf/'+doi);
    if(/^10\.1007\/[-\w.()]+$/i.test(doi))out.push('https://link.springer.com/content/pdf/'+doi+'.pdf');
    const ieee=String(p.landing||p.url||'').match(/^https:\/\/ieeexplore\.ieee\.org\/document\/(\d+)/i);
    if(ieee)out.push('https://ieeexplore.ieee.org/stamp/stamp.jsp?tp=&arnumber='+ieee[1]);
    out.push(p.pdf);
    if(p.arxiv&&/^[\d.]+(?:v\d+)?$/.test(p.arxiv))out.push('https://arxiv.org/pdf/'+p.arxiv);
    return [...new Set(out.filter(u=>{
      if(!u)return false;
      try{
        const x=new URL(u);
        return x.protocol==='https:'&&!x.username&&!x.password&&!x.port&&
          (publisher.test(x.hostname)||/^(?:arxiv\.org|export\.arxiv\.org|openaccess\.thecvf\.com|openreview\.net|aclanthology\.org|proceedings\.mlr\.press|www\.isca-archive\.org|proceedings\.neurips\.cc|papers\.nips\.cc|www\.ijcai\.org)$/.test(x.hostname));
      }catch{return false;}
    }))].slice(0,3);
  }
  async function* candidates(p){
    if(!mm(p)){yield* sources(p);return;}
    const first=official(p);
    yield first;
    paint(p,'Checking ACM and open repositories…',true);
    yield first+'?download=true';
    // The first attempt can finish before the feed has resolved an author's copy.
    const seen=new Set([first,first+'?download=true']);
    const allowed=url=>{
      if(!url||seen.has(url))return false;
      try{
        const u=new URL(url);
        if(u.protocol!=='https:'||u.port||u.username||u.password||
           !/^(?:arxiv\.org|export\.arxiv\.org|openreview\.net|aclanthology\.org|openaccess\.thecvf\.com)$/.test(u.hostname))return false;
        seen.add(url);return true;
      }catch{return false;}
    };
    for(const url of sources(p))if(allowed(url))yield url;
    const matches=[
      RR.openLocations(p).catch(()=>[]),
      RR.ensureArxiv(p).then(id=>/^\d{4}\.\d{4,5}(v\d+)?$/.test(id)?['https://arxiv.org/pdf/'+id]:[]).catch(()=>[])
    ];
    for(const match of matches)for(const url of [...await match,...sources(p)])if(allowed(url)){
      yield url;
      if(seen.size>=7)return;
    }
  }
  function bridge(op,id,url=''){
    return new Promise((resolve,reject)=>{
      const token=String(Date.now())+String(++seq);
      const timer=setTimeout(()=>{pending.delete(token);reject(Error('Timed out'));},op==='import'?300000:90000);
      pending.set(token,result=>{
        clearTimeout(timer);
        if(result.error)reject(Error(result.error));else resolve(result);
      });
      try{window.PaperInShotNative.pdfRequest(token,op,id,url);}
      catch(e){pending.delete(token);clearTimeout(timer);reject(e);}
    });
  }
  function receive(token,data){const fn=pending.get(token);pending.delete(token);fn?.(data);}
  async function valid(file){
    if(!file||file.size<10||file.size>limit)return false;
    return (await file.slice(0,5).text())==='%PDF-'&&(await file.slice(-2048).text()).includes('%%EOF');
  }
  async function fetchFile(url){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);
    try{
      const res=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
      if(res.status!==200||/html/i.test(res.headers.get('content-type')||'')||Number(res.headers.get('content-length'))>limit)throw Error('PDF unavailable');
      const reader=res.body.getReader(),parts=[];
      let size=0;
      while(true){
        const chunk=await reader.read();if(chunk.done)break;
        size+=chunk.value.byteLength;
        if(size>limit)throw Error('PDF too large');
        parts.push(chunk.value);
      }
      const blob=new Blob(parts,{type:'application/pdf'});
      if(!await valid(blob))throw Error('PDF unavailable');
      return blob;
    }finally{clearTimeout(timeout);controller.abort();}
  }
  /* A free copy to read figures from: the one already saved here, else an open-access download that is not kept. */
  async function openCopy(p,max=limit){
    if(mm(p)){
      await ready;
      const id=await hash(identity(p)), info=await lookup(id);
      if(!info.bytes||info.bytes>max)return null;
      const url=catalog[identity(p)]?.source||official(p);
      if(!native)return {blob:info.file,url};
      if(typeof window.PaperInShotNative.acmReader!=='function')return null;
      const parts=[];
      for(let offset=0;offset<info.bytes;){
        const {chunk}=await bridge('acmRead',id,identity(p)+'@'+offset);
        const bytes=Uint8Array.from(atob(chunk),x=>x.charCodeAt(0));
        if(!bytes.length||offset+bytes.length>info.bytes)return null;
        parts.push(bytes);offset+=bytes.length;
      }
      const blob=new Blob(parts,{type:'application/pdf'});
      return await valid(blob)?{blob,url}:null;
    }
    await ready;
    const list=sources(p),url=list.find(u=>u.includes('arxiv.org'))||list[0]||'';
    try{
      if(!native){const have=await lookup(await hash(identity(p)));if(have.file&&have.file.size<=max)return {blob:have.file,url};}
    }catch{}
    if(!RR.isOpen(p)||!navigator.onLine)return null;
    for(const u of [...new Set([url,...list])].filter(u=>u&&!publisher.test(new URL(u).hostname))){
      const blob=await fetchFile(u).catch(()=>null);
      if(blob&&blob.size<=max)return {blob,url:u};
    }
    return null;
  }
  async function folder(create=false){
    if(D.state!=='on'||!D.dir)return null;
    return D.dir.getDirectoryHandle('PaperInShot-PDFs',{create});
  }
  async function lookup(id){
    if(native)return bridge('check',id);
    let file;
    try{const dir=await folder();if(dir)file=await (await dir.getFileHandle(id+'.pdf')).getFile();}
    catch(e){if(e.name!=='NotFoundError')throw e;}
    if(await valid(file))return {where:'Selected folder',bytes:file.size,file};
    file=await db.read(id);
    return await valid(file)?{where:'Browser',bytes:file.size,file}:{};
  }
  async function saveFile(id,file){
    if(!await valid(file))throw Error('Select a complete PDF up to 60 MB.');
    const dir=await folder(true);
    if(dir){
      const handle=await dir.getFileHandle(id+'.pdf',{create:true});
      const stream=await handle.createWritable();
      try{await stream.write(file);await stream.close();}
      catch(e){await stream.abort().catch(()=>{});throw e;}
    }else{
      const used=Object.values(catalog).reduce((n,r)=>n+(r.where==='Browser'?r.bytes:0),0);
      if(used+file.size>512*1024*1024)throw Error('Browser PDF limit reached. Connect a folder or remove a PDF.');
      await db.write(id,file);
    }
    const saved=await lookup(id);
    if(!saved.bytes)throw Error('Could not verify saved PDF');
    return saved;
  }
  async function record(p,info){
    const k=identity(p);
    if(info.bytes){
      const {id,title,authors,year,date,domain,venue,venueShort,doi,arxiv,oa,url,type}=p;
      catalog[k]={source:info.source||catalog[k]?.source,where:info.where,bytes:info.bytes,it:{id,title,authors,year,date,domain,venue,venueShort,doi,arxiv,oa,url,type}};
    }else delete catalog[k];
    await db.write('catalog',catalog);
  }
  function paint(p,text,busy=false){
    const key=identity(p);
    states.set(key,{text,busy});
    if(states.size>150)states.delete(states.keys().next().value);
    document.querySelectorAll('[data-paper-file]').forEach(el=>{
      if(el.dataset.paperFile===key)draw(el,p);
    });
    const overview=document.getElementById('pdfTotal');if(overview)overview.textContent=total();
  }
  async function run(p,op,file){
    await ready;
    const k=identity(p),id=await hash(k);
    let info=await lookup(id);
    if(native&&!info.bytes&&catalog[k]?.where==='SD card'&&info.card===false){
      paint(p,'Reconnect your SD card to open this PDF.');return;
    }
    if(!info.bytes&&catalog[k]?.where==='Selected folder'&&D.state!=='on'){
      paint(p,'Reconnect your folder in Profile to read this PDF.');return;
    }
    if(info.bytes&&op==='remove'){
      if(native)info=await bridge('remove',id);
      else if(confirm('Delete this PDF? Your notes will stay.')){
        if(info.where==='Selected folder')await (await folder()).removeEntry(id+'.pdf');
        else await db.remove(id);
        info={};
      }
      await record(p,info);paint(p,'');return;
    }
    if(info.bytes&&op==='open'){
      if(native)await bridge('open',id);
      else{
        const a=document.createElement('a'),href=URL.createObjectURL(info.file);
        a.href=href;a.download=(p.title||'paper').replace(/[^\w .-]/g,'').slice(0,85)+'.pdf';
        a.click();setTimeout(()=>URL.revokeObjectURL(href),60000);
      }
    }
    if(!info.bytes&&op==='import'){
      info=native?await bridge('import',id):await saveFile(id,file);
    }else if(!info.bytes&&['auto','save'].includes(op)&&navigator.onLine){
      for await(const url of candidates(p)){
        if(op==='auto'&&(!enabled()||navigator.connection?.saveData))break;
        paint(p,'Saving PDF…',true);
        if(native){
          try{info=await bridge('save',id,url);}
          catch(e){if(e.message!=='PDF unavailable')throw e;continue;}
        }else{
          const blob=await fetchFile(url).catch(()=>null);
          if(!blob)continue;
          info=await saveFile(id,blob);
        }
        if(info.bytes){info.source=url;break;}
      }
    }
    if(info.bytes){
      if(catalog[k]?.where!==info.where||catalog[k]?.bytes!==info.bytes)await record(p,info);
      if(!D.index[p.id])D.save({it:p,sum:RR.quickSummary(p)}).catch(()=>{});
      paint(p,'');
      if(mm(p)&&['import','save'].includes(op))document.dispatchEvent(new CustomEvent('mm-ready',{detail:k}));
      if(!mm(p)&&op!=='open'&&op!=='check')document.dispatchEvent(new CustomEvent('pdf-ready',{detail:k}));
      return;
    }
    if(catalog[k])await record(p,{});
    paint(p,op==='check'?'':!navigator.onLine?'Offline · import a downloaded PDF.':mm(p)?'PDF not saved. Read online in ACM eReader or import the downloaded file.':'No readable PDF. Open the publisher, then import your permitted download.');
  }
  async function drain(){
    if(running)return;
    running=true;
    try{
      while(jobs.length){
        const {p,op,file,done}=jobs.shift();
        try{await run(p,op,file);}
        catch(e){
          const msg=e.name==='QuotaExceededError'?'Storage full':e.name==='NotAllowedError'?'Reconnect the folder in Profile':e.message;
          paint(p,msg||'Could not save the PDF.');
        }finally{active.delete(identity(p));done();}
      }
    }finally{running=false;}
  }
  function queue(p,op,file){
    const key=identity(p);
    if(active.has(key))return active.get(key);
    if(jobs.length>=8){paint(p,'Queue full. Try again shortly.');return Promise.resolve();}
    const promise=new Promise(done=>jobs.push({p,op,file,done}));
    active.set(key,promise);
    paint(p,op==='check'?'Checking offline copy…':'Queued…',true);
    drain();return promise;
  }
  async function visit(p){
    await ready;
    const auto=(mm(p)||gated(p)&&RR.campus.on)&&enabled()&&!navigator.connection?.saveData&&navigator.onLine;
    if(!auto&&!catalog[identity(p)])return;
    return queue(p,auto?'auto':'check');
  }
  const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
  function draw(el,p){
    const key=identity(p),meta=catalog[key],state=states.get(key);
    const text=state?.text||(meta?'PDF · '+meta.where+' · '+MB(meta.bytes):'Keep a PDF for offline reading');
    const status=node('span',text);status.setAttribute('role','status');
    el.replaceChildren(status);
    if(mm(p)){
      const a=node('a','ACM eReader ↗');
      a.href=official(p).replace('/doi/pdf/','/doi/epdf/');a.target='_blank';a.rel='noopener noreferrer';el.append(a);
    }
    if(state?.busy)return;
    const button=(text,op)=>{
      const b=node('button',text);b.type='button';b.onclick=()=>queue(p,op);el.append(b);
    };
    if(meta){button(native?'Open PDF':'Download copy','open');button('Remove','remove');return;}
    if(sources(p).length)button('Save PDF','save');
    if(native)button('Import PDF','import');
    else{
      const input=node('input','');input.type='file';input.accept='application/pdf';input.hidden=true;
      input.onchange=()=>{if(input.files[0])queue(p,'import',input.files[0]);};
      const b=node('button','Import PDF');b.type='button';b.onclick=()=>input.click();el.append(input,b);
    }
    const url=RR.readUrl(p);
    if(url){const a=node('a','Publisher ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';el.append(a);}
  }
  function mount(parent,p){
    if(p.type!=='paper')return;
    const el=node('div','');el.className='paperFile';el.dataset.paperFile=identity(p);
    draw(el,p);parent.append(el);
    ready.then(()=>{if(el.isConnected)draw(el,p);});
  }
  function total(){
    const all=Object.values(catalog);
    return all.length+' PDFs · '+MB(all.reduce((sum,x)=>sum+x.bytes,0))+' · '+all.filter(x=>x.where==='SD card').length+' on SD';
  }
  function settings(){
    return '<h4>Offline PDFs</h4><p class="hint" id="pdfTotal">'+total()+'</p>'+
      '<label class="toggle"><input type="checkbox" id="campusPDF" '+(enabled()?'checked':'')+'> Save ACM MM papers I open and subscription papers on campus</label>'+
      '<p class="hint small">'+(native?'Removable SD card first, otherwise device storage. App files are removed on uninstall.':'Connect a folder below or use browser storage (512 MB PDF limit).')+' Up to 60 MB per file. Save only permitted personal copies. If login is required, download from the publisher and use Import PDF.</p>';
  }
  document.addEventListener('change',e=>{if(e.target.id==='campusPDF')localStorage.setItem('pis.campus.pdf',e.target.checked?'on':'off');});
  return {mm,identity,openCopy,canSave:p=>sources(p).length>0,receive,queue,visit,mount,settings,ready,has:p=>!!catalog[identity(p)],list:()=>Object.values(catalog).map(r=>r.it)};
})();
