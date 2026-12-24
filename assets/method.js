// Local, source-linked method diagrams. Only explicit stage language implies an order.
window.MethodView = (() => {
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=v=>String(v||'').replace(/\s+/g,' ').trim();
  const verbs=/\s+(?:models?(?!\s+(?:generates?|predicts?|uses?|is|produces?|learns?|takes?|combines?|provides?|performs?|outputs?|extracts?|estimates?|classifies?|detects?|maps?)\b)|uses?|combines?|learns?|processes?|predicts?|identifies?|extracts?|detects?|captures?|is|are|operates?|maps?|produces?|performs?|generates?|integrates?|enables?|fuses?|provides?|estimates?|classifies?|transforms?|takes?|converts?)\s/i;
  const ordinal=/^(?:(?:in|at|during|for)\s+)?(?:the\s+)?(?:(?:first|second|third|fourth|last|final|next)\s+(?:phase|part|step|stage)|(?:stage|step|phase)\s*(?:one|two|three|\d+|I{1,3})\b|first(?:ly)?\b|second(?:ly)?\b|third(?:ly)?\b|next\b|then\b|finally\b)[\s,:.−–—-]*/i;
  const parts=[
    [/artifact.aware|forensic detector|forgery detection/i,'Artifact detection','audio'],
    [/spectrogram|audio|speech|waveform|acoustic/i,'Audio processing','audio'],
    [/embedding|feature extract|representation learning|encoder/i,'Feature extraction','layers'],
    [/cross.attention|attention|fusion|fuses?|combines?/i,'Feature interaction','merge'],
    [/image|visual|pixel|video|spatial/i,'Visual processing','image'],
    [/train|loss|optimis|optimiz|objective/i,'Training objective','target'],
    [/prediction|predicts?|classification|classifier|detection|detector/i,'Prediction','target'],
    [/decoder|generat|synthesis|reconstruction/i,'Generation','layers'],
    [/reasoning|language model|explanation|description/i,'Language processing','text'],
    [/dataset|annotation|samples|benchmark/i,'Data','layers']
  ];
  const paths={
    audio:'M3 10v4m3-8v12m3-15v18m3-13v8m3-11v14m3-11v8m3-6v4',
    layers:'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
    merge:'M3 4h3c6 0 5 8 11 8h4M3 20h3c6 0 5-8 11-8m0-4 4 4-4 4',
    image:'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8h1',
    target:'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l9-9M17 3h4v4',
    text:'M4 5h16M4 10h12M4 15h16M4 20h9',
    nodes:'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4'
  };
  const icon=k=>'<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
  function node(sentence,i){
    const text=clean(sentence),body=text.replace(ordinal,'').replace(/^(?:we (?:then |first )?(?:use|apply|introduce|propose|present|develop|employ) )?(?:an? |the |our )?/i,'');
    const [subject]=body.split(verbs);
    const kind=parts.find(([re])=>re.test(subject))||parts.find(([re])=>re.test(body));
    const short=body.length<=68;
    const label=short?body:subject.length<=60&&subject.length>=5&&!/[,:;!?]/.test(subject)&&!/^we\b|^it\b|^this\b/i.test(subject)?subject:kind?.[1]||('Method detail '+(i+1));
    const head=label.charAt(0).toUpperCase()+label.slice(1).replace(/[.;]$/,'');
    const result=body.match(/\b(?:enabling|yielding|producing|resulting in|to predict|to generate|to obtain|to estimate|to produce)\s+(?:the )?([^.;]{5,108})[.;]?$/i);
    const detail=!short&&result?result[1]:!short&&body.length<=166&&subject===label?body.slice(subject.length).trim().replace(/[.;]$/,''):'';
    return {text,head,detail,icon:kind?.[2]||'nodes'};
  }
  function render(items,ordered=true,source=''){
    if(!Array.isArray(items))return '';
    const list=[...new Set(items.filter(x=>typeof x==='string').map(clean).filter(Boolean))];
    if(!list.length)return '';
    return '<div class="methodMap'+(ordered&&list.length>1?' linked':'')+'">'+
      (source?'<div class="mapLabel">'+icon('nodes')+esc(source)+'</div>':'')+
      '<ol>'+list.map((s,i)=>{
        const p=node(s,i),same=p.text.replace(/[.;]$/,'').toLowerCase()===p.head.toLowerCase();
        const main='<span class="mapIcon">'+icon(p.icon)+'</span><span class="mapBody"><b>'+esc(p.head)+'</b>'+(p.detail?'<span>'+esc(p.detail)+'</span>':'')+'</span>';
        return '<li>'+(same?'<div class="mapNode">'+main+'</div>':'<details><summary class="mapNode">'+main+'<span class="mapToggle" aria-hidden="true"></span></summary><p>'+esc(p.text)+'</p></details>')+'</li>';
      }).join('')+'</ol></div>';
  }
  function paper(s,it){
    const candidates=(s.methodLines||[]).filter(x=>typeof x==='string'&&clean(x));
    const stages=candidates.filter(x=>ordinal.test(clean(x)));
    const ordered=s.methodAI||stages.length>=2;
    const items=s.methodAI?candidates:stages.length>=2?stages:candidates.filter(x=>!/\b(?:two|three|four|multi)[ -]stage (?:framework|method|approach|system)\b/i.test(x)||ordinal.test(x));
    if(items.length)return render(items,ordered,s.methodAI?'AI outline · check evidence':ordered?'Stages from the abstract':'Method highlights · abstract');
    const fallback=it.slides?.find(x=>x.flow?.length);
    if(fallback)return render(fallback.flow,true,'Paper summary');
    return '<div class="methodNote">'+icon('text')+'<div><b>Read the method in context</b><p>'+esc(it.abstract?.split(/(?<=[.!?])\s+/).find(x=>/propose|introduce|present|design|develop/i.test(x))||it.inshort||'The available text does not describe the architecture. Open the paper or choose a local PDF to inspect its methods.')+'</p></div></div>';
  }
  return {render,paper,icon};
})();
