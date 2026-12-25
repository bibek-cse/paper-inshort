// Saved-paper workspace. Notes and project membership never leave the device here.
window.PaperLibrary = (feed, papers, open) => {
  const node=(tag,text,cls)=>{
    const el=document.createElement(tag);el.textContent=text||'';if(cls)el.className=cls;return el;
  };
  const key='rr_library_notes_v1';
  let records={};
  try{records=JSON.parse(localStorage.getItem(key))||{};}catch{}
  const chosen=new Set();
  const root=node('section',null,'library'),top=node('div',null,'libRow'),controls=node('div',null,'libRow');
  const rows=node('div',null,'libRows'),status=node('p','','hint'),query=node('input'),project=node('select');
  const compare=node('button','Compare'),bib=node('button','BibTeX'),notes=node('button','Notes');
  const results=node('section',null,'libCompare');
  const projects=()=>{
    const val=project.value;
    project.replaceChildren(new Option('All projects',''));
    const names=papers.map(x=>records[x.id]?.project).filter(Boolean);
    for(const name of [...new Set(names)].sort())project.add(new Option(name,name));
    if(names.includes(val))project.value=val;
  };
  query.type='search';query.placeholder='Find a paper or note';query.setAttribute('aria-label',query.placeholder);
  project.setAttribute('aria-label','Project');
  const pdfOnly=node('button','Offline PDFs');
  pdfOnly.setAttribute('aria-pressed','false');
  pdfOnly.onclick=()=>{pdfOnly.setAttribute('aria-pressed',String(pdfOnly.getAttribute('aria-pressed')!=='true'));draw();};
  top.append(query,project);controls.append(pdfOnly,compare,bib,notes);
  root.append(node('h2','Research library'),top,controls,status,results,rows);
  feed.replaceChildren(root);feed.scrollTop=0;
  const filtered=()=>papers.filter(x=>{
    const data=records[x.id]||{};
    return (pdfOnly.getAttribute('aria-pressed')!=='true'||PaperPDF.has(x))&&(!project.value||project.value===data.project)&&[x.title,x.authors,x.venue,data.project,data.notes].join(' ').toLowerCase().includes(query.value.trim().toLowerCase());
  });
  const selected=()=>filtered().filter(x=>chosen.has(x.id));
  function counts(){
    const n=selected().length;
    status.textContent=filtered().length+' saved · '+n+' selected · select 2–4 to compare. Exports use the selection or all visible items.';
    compare.disabled=n<2||n>4;
  }
  function draw(){
    results.replaceChildren();counts();rows.replaceChildren();
    const list=filtered();
    let visible=0;
    const more=node('button','Show more papers');
    function batch(){
    more.remove();
    for(const x of list.slice(visible,visible+30)){
      const card=node('article'),heading=node('div',null,'libRow'),check=node('input'),button=node('button',x.title,'libLink');
      check.type='checkbox';check.checked=chosen.has(x.id);check.setAttribute('aria-label','Select '+x.title);
      check.onchange=()=>{check.checked?chosen.add(x.id):chosen.delete(x.id);results.replaceChildren();counts();};
      button.onclick=()=>open(x);heading.append(check,button);
      const edit=node('details'),name=node('input'),body=node('textarea'),save=node('button','Save notes');
      name.placeholder='Project name';name.setAttribute('aria-label',name.placeholder);name.value=records[x.id]?.project||'';
      body.placeholder='Findings, limitations and next experiments';body.setAttribute('aria-label',body.placeholder);body.value=records[x.id]?.notes||'';
      const summary=node('summary',name.value||'Project and notes');
      save.onclick=()=>{
        records[x.id]={project:name.value.trim(),notes:body.value};
        try{localStorage.setItem(key,JSON.stringify(records));projects();summary.textContent=records[x.id].project||'Project and notes';save.textContent='Saved';}
        catch{save.textContent='Storage full · export notes';}
      };
      name.oninput=body.oninput=()=>save.textContent='Save notes';
      edit.append(summary,name,body,save);
      card.append(heading,node('small',[x.venueShort||x.venue,x.year||x.date?.slice(0,4),x.domain].filter(Boolean).join(' · ')),edit);
      PaperPDF.mount(card,x);
      rows.append(card);
    }
    visible+=30;
    if(visible<list.length)rows.append(more);
    }
    more.onclick=batch;batch();
    if(!rows.children.length)rows.append(node('p',papers.length?'No matching papers.':'Tap the star on a paper to save it here.'));
  }
  compare.onclick=()=>{
    results.replaceChildren();
    for(const x of selected()){
      const card=node('article'),a=node('a','Open source ↗');
      const source=window.RR.safeUrl(x.url||x.pdf||(x.doi?'https://doi.org/'+x.doi:''));
      card.append(node('b',x.title),node('p',[x.venueShort||x.venue,x.year].filter(Boolean).join(' · ')),
        node('p',x.abstract||x.inshort||'No abstract available.'),node('p',records[x.id]?.notes||'No personal notes.'));
      if(source){a.href=source;a.target='_blank';a.rel='noopener noreferrer';card.append(a);}
      results.append(card);
    }
  };
  function exportFile(text,name){
    const link=node('a');link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  }
  const target=()=>selected().length?selected():filtered();
  const tidy=value=>String(value).replace(/[{}\\]/g,'').replace(/[%&#_$]/g,'\\$&').replace(/\s+/g,' ');
  bib.onclick=()=>{
    const lines=target().filter(x=>x.type==='paper').map((x,i)=>{
      const fields={title:x.title,author:Array.isArray(x.authors)?x.authors.join(' and '):x.authors?.replace(/, /g,' and '),year:x.year||x.date?.slice(0,4),doi:x.doi,url:x.url||x.pdf,note:x.venue||x.venueShort};
      return '@misc{pis'+(i+1)+',\n'+Object.entries(fields).filter(([,v])=>v).map(([k,v])=>'  '+k+' = {'+tidy(v)+'}').join(',\n')+'\n}';
    });
    if(!lines.length){status.textContent='Select at least one paper.';return;}
    exportFile(lines.join('\n\n'),'PaperInShot.bib');status.textContent='Draft citations · check names, venue and DOI before submission.';
  };
  notes.onclick=()=>exportFile(target().map(x=>'## '+x.title+'\n\n'+(records[x.id]?.project||'')+'\n\n'+(records[x.id]?.notes||'')).join('\n\n'),'Research-notes.md');
  query.oninput=project.onchange=draw;projects();draw();
};
