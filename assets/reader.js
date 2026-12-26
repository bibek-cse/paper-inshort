// Shared story presentation for the classic and Scholar readers.
window.Reader=(()=>{
  const make=(tag,cls,text)=>{
    const n=document.createElement(tag);n.className=cls;
    if(text!=null)n.textContent=text;
    return n;
  };
  const labels={abstract:'Abstract',hook:'Question',problem:'Problem',litreview:'Prior work',contrib:'Contribution',idea:'Idea',versus:'Comparison',algo:'Algorithm',terms:'Glossary',stats:'Results',findings:'Findings',chips:'Datasets',eli5:'Example',limits:'Limits',conclusion:'Conclusion',related:'Related',quiz:'Quiz',guide:'Reading guide',peers:'More papers',loading:'Updates',glance:'Details',lookfor:'Checklist',like:'Analogy',steps:'Steps',deep:'Details',eg:'Example',now:'Challenges',news:'News',base:'Basics',wiki:'Background',papers:'Papers',videos:'Videos',sources:'Sources'};
  function label(s){
    if(s.cover)return 'Overview';
    if(s.src)return 'Source';
    if(s.gallery)return 'Figures';
    if(s.arch)return 'Method';
    if(s.type==='figfull')return 'Fig. '+s.fig.n;
    if(s.table)return 'Table '+s.table.n;
    return s.short||labels[s.learn||s.type]||s.title||'Details';
  }
  const examples={
    '2411.07231':'Imagine a collage made from two marked photos. Which pixels belong to each original, and can their messages still be read?',
    '2401.17264':'In a long recording, only one phrase is synthetic. Can a detector locate that phrase instead of flagging the whole recording?',
    '2303.15435':'Can the generator leave a signature in every picture it produces, even before the picture is saved?',
    '2212.10957':'A pasted object might look natural. Does the noise around it still match the rest of the photo?',
    '2302.10174':'If a detector has only seen one kind of generator, what happens when a different model makes the test images?',
    '1901.08971':'Would a detector still find the same edited face after the video has been compressed?',
    '1801.07698':'Two portraits of one person can look very different. How can their feature vectors still point in similar directions?',
    '2110.01200':'A synthetic voice might sound convincing overall. What do its frequency patterns and timing reveal together?'
  };
  // Small interactive examples illustrate concepts. They never replace a source figure.
  const problemTitles={
    '2411.07231':'One picture can carry several messages',
    '2401.17264':'A single edited phrase can change the story',
    '2303.15435':'A signature can start inside the generator',
    '2212.10957':'A convincing edit can leave a noise mismatch',
    '2302.10174':'New generators can fool familiar detectors',
    '1901.08971':'Compression changes the clues',
    '1801.07698':'Different views, same identity',
    '2110.01200':'A voice leaves clues in both timing and frequency'
  };
  const demos={
    '2411.07231':['Regions','Show messages','Two pictures share a canvas. The extractor looks for a separate message in each region.','Photo A','Photo B','Mark A','Mark B','A whole-image label would lose the boundary between these messages.'],
    '2401.17264':['Speech','Find the mark','One phrase in this example comes from a generator that adds an AudioSeal watermark.','First phrase','Next phrase','No mark','Marked','An unmarked phrase could still be synthetic. This test looks for a specific watermark.'],
    '2303.15435':['Images','Inspect signatures','Imagine two different images from the same modified decoder.','Portrait','Landscape','Key A','Key A','The shared signature can link very different outputs to the same decoder.'],
    '2212.10957':['Regions','Inspect noise','Imagine a patch pasted into a photo under similar lighting.','Background','Inserted patch','Pattern A','Pattern B','A mismatch suggests where to inspect. The confidence map helps judge how much to trust it.'],
    '2302.10174':['Images','Reveal sources','Suppose a detector is trained on real photos and GAN images.','Training set','New test set','GAN','Diffusion','Testing on the second generator asks whether the learned distinction transfers.'],
    '1901.08971':['Clips','Compare edits','Consider two versions of the same manipulated clip.','Version A','Version B','Light compression','Heavy compression','Compression can hide editing traces. Holding the clip fixed isolates that effect.'],
    '1801.07698':['Portraits','Compare directions','Imagine two views of the same person represented by unit vectors.','Front view','Side view','Direction A','Near A','Training encourages a small angle within one identity and a larger separation from other identities.'],
    '2110.01200':['Audio','Inspect clues','A short recording can be examined along two dimensions.','Frequency','Time','Which bands?','Which moments?','Combining the two views helps connect unusual sounds to when they occur.']
  };
  function demo(d){
    const el=make('aside','readNote lessonDemo');
    const caption=make('p','',d[2]),grid=make('div','miniPair'),toggle=make('button','',d[1]);
    const cards=[0,1].map(i=>{
      const card=make('div','');
      const sample=make('div','sample');
      for(let j=0;j<40;j++)sample.append(make('i',''));
      card.append(sample,make('span','',d[3+i]));grid.append(card);return card;
    });
    toggle.setAttribute('aria-pressed','false');
    toggle.onclick=()=>{
      const reveal=toggle.getAttribute('aria-pressed')!=='true';
      toggle.setAttribute('aria-pressed',String(reveal));el.classList.toggle('reveal',reveal);
      toggle.textContent=reveal?'Reset example':d[1];
      cards.forEach((c,i)=>c.lastChild.textContent=d[(reveal?5:3)+i]);
      caption.textContent=d[reveal?7:2];
    };
    caption.setAttribute('aria-live','polite');
    el.append(make('strong','','Illustration · '+d[0]),grid,caption,toggle);
    return el;
  }
  function sections(dk,body){
    const notes=dk.it.slides||[],list=body.slice();
    const find=title=>notes.find(x=>x.title===title);
    const add=(title,short)=>({...find(title),short,note:true});
    const problem=find('Why do we need this?');
    if(problem){
      const at=list.findIndex(s=>s.type==='hook');
      if(at>=0)list[at]={...add(problem.title,'Problem'),title:'Why this matters'};
      const more=[add("Explain like I'm new",'Example'),add("What's new",'Idea'),add('Key points','Steps')].filter(x=>x.text||x.points?.length);
      list.splice(Math.max(0,at+1),0,...more);
      const limits=list.findIndex(s=>s.type==='limits'&&!s.text);
      if(limits>=0&&find('Limitations')?.text)list[limits]=add('Limitations','Limits');
    }
    if(!list.some(x=>x.type==='stats'||x.type==='table')&&find('Main results'))list.splice(list.findIndex(x=>x.arch)+1,0,{type:'stats',title:'Reported results',results:true});
    return list.filter(x=>x.type!=='glance').map(s=>{
      if(s.type!=='stats'||s.points?.length||s.stats?.length)return s;
      return {...s,text:dk.sc?.tables.length?'See the extracted tables for row-by-row results.':dk.loading?'Looking for reported values in the paper…':'No numerical result was identified in the available text. Check the original tables and plots.'};
    });
  }
  function progress(dk){
    const bar=document.querySelector('#chapters'),names=dk.slides.map(label);
    const key=JSON.stringify(names);
    if(bar.dataset.key!==key){
      bar.dataset.key=key;
      bar.replaceChildren(...names.map((l,i)=>{
        const b=make('button','',l); b.dataset.index=i;b.title=l;b.setAttribute('aria-label',(i+1)+' · '+l);return b;
      }));
    }
    const active=bar.children[dk.i];
    if(!active)return;
    for(const el of bar.children)el.setAttribute('aria-current',el===active?'step':'false');
    const x=active.offsetLeft-(bar.clientWidth-active.offsetWidth)/2;
    bar.scrollTo({left:x,behavior:dk.lastSection!=null&&dk.lastSection!==dk.i&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
    dk.lastSection=dk.i;
    document.querySelector('#deckPrev').disabled=dk.i===0;
    const next=document.querySelector('#deckNext');
    next.textContent=dk.i===names.length-1?'✓':'→';
    next.setAttribute('aria-label',dk.i===names.length-1?'Finish reading':'Next slide');
    document.querySelector('#upcoming').textContent=names[dk.i+1]?'Next · '+names[dk.i+1]:'End of story';
  }
  // Decorative linework for each section, independent of the research figures.
  function art(domain){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 160 88');svg.setAttribute('aria-hidden','true');
    const audio=/voice|audio/.test(domain);
    for(let i=0;i<22;i++){
      const line=document.createElementNS(svg.namespaceURI,'path');
      const a=12*Math.sin(i*.32);
      line.setAttribute('d',audio?'M0 '+(30+i)+' Q48 '+(-48+i*7)+' 80 44 T160 '+(30+i):
        'M0 '+(64+i)+' C42 '+(60+a)+' 65 '+(-44+i*4)+' 102 '+(31+i)+' S145 '+(63-i*3)+' 175 '+(14+i));
      line.setAttribute('opacity',.38+i*.022);svg.append(line);
    }
    return svg;
  }
  const terms=[
    [/\bAUC\b/i,'AUC','For ROC AUC, 0.5 corresponds to random ranking and 1 to perfect ranking. Check whether the paper reports ROC or precision–recall AUC.'],
    [/\bEER\b/,'Equal error rate','At this threshold, false acceptances and false rejections occur at the same rate. Lower is better under the same protocol.'],
    [/\bIoU\b/i,'Intersection over union','Divide the area shared by the predicted and reference masks by the total area covered by either mask.'],
    [/\bPSNR\b/,'PSNR','A higher value means less pixel error for the same image range. It does not measure whether a watermark survives an edit.'],
    [/\bSSIM\b/,'Structural similarity','SSIM compares local brightness, contrast and structure. A value of 1 indicates a perfect match.'],
    [/segmentation|per.pixel|pixel.level/i,'Pixel-level prediction','Instead of one answer for the image, the model makes a prediction at each location. The resulting map shows where the signal appears.'],
    [/ablation/i,'Ablation study','Change one component and repeat the evaluation. The difference helps isolate what that component contributes.'],
    [/embedding/i,'Embedding','A vector that represents an input. Similar inputs can be compared by measuring the distance or angle between their vectors.'],
    [/encoder/i,'Encoder','Converts an input into features that another part of the model can use.'],
    [/attention/i,'Attention','A model assigns different weights to pieces of information before combining them. The weights depend on the current query.'],
    [/watermark/i,'Watermark','A signal embedded in an image or recording. A detector can look for the signal and, in some systems, recover a message.'],
    [/cross.dataset/i,'Cross-dataset testing','Training and testing use different datasets. This checks whether a model transfers beyond its original data.']
  ];
  function note(title,copy,fold=false){
    const el=make(fold?'details':'aside','readNote');
    el.append(make(fold?'summary':'strong','',title),make('p','',copy));return el;
  }
  const prompts=[
    [/watermark/i,'What survives an edit?','Imagine cropping the image. Recovering a message, locating the marked region and preserving image quality are three different tests. Check which ones the authors ran.'],
    [/deepfake|fake image|manipulat|forger/i,'What happens on a new source?','A detector can learn clues from the camera or generator used during training. Look for results on a different dataset and check whether identities overlap.'],
    [/audio|voice|speech/i,'Would this transfer to another microphone?','A recording device can leave patterns in audio. Check whether training and testing used the same equipment, speakers or languages.'],
    [/face|biometric|signature verification/i,'What kind of error matters here?','Accepting the wrong person and rejecting the right person have different costs. Look for the operating threshold and both error rates.'],
    [/segment|locali[sz]/i,'How precise is the location?','Finding the right image is only the first step. Compare predicted regions with reference masks and check small regions separately.'],
    [/transformer|attention|language model/i,'What does the extra computation buy?','Check whether models used the same input length, training data and compute budget. A larger model can change the comparison.']
  ];
  // Multi-image figures can include legend symbols. Keep all originals, but only
  // give the selected panel the large canvas. Never crop or stretch the artwork.
  function fitPanels(wrap){
    const images=[...wrap.querySelectorAll('img[data-zoom]')];
    if(wrap.nextElementSibling?.matches('.panelPicker'))wrap.nextElementSibling.remove();
    wrap.classList.add('panelCanvas');
    if(images.length<=1){if(images[0])images[0].hidden=false;return;}
    const rail=make('div','panelPicker');
    rail.setAttribute('role','group');rail.setAttribute('aria-label','Figure panels');
    let chosen=false;
    function select(i){
      images.forEach((img,j)=>{
        img.hidden=j!==i;
        rail.children[j].setAttribute('aria-pressed',String(i===j));
      });
    }
    function auto(){
      if(chosen||!rail.isConnected||!images.every(im=>im.complete))return;
      const area=im=>im.naturalWidth*im.naturalHeight;
      const largest=images.reduce((a,b)=>area(a)>=area(b)?a:b);
      if(area(largest)>area(images[0])*5)select(images.indexOf(largest));
    }
    images.forEach((img,i)=>{
      const b=make('button','');
      b.setAttribute('aria-label','Show panel '+(i+1)+' of '+images.length);
      const thumb=img.cloneNode(false);
      thumb.removeAttribute('data-zoom');thumb.removeAttribute('data-n');thumb.alt='';thumb.hidden=false;
      b.append(thumb,make('span','',String(i+1)));
      b.onclick=()=>{chosen=true;select(i);};
      rail.append(b);if(!img.complete)img.addEventListener('load',auto,{once:true});
    });
    wrap.after(rail);select(0);auto();
  }
  function opening(it,code){
    if(examples[code])return examples[code];
    const title=String(it.title||'').trim();
    if(title.endsWith('?'))return '';
    const prompt=prompts.find(([pattern])=>pattern.test(title));
    if(prompt)return prompt[1];
    const name=RR.methodName(it);
    if(name&&name!=='this paper'&&name.length<30)return 'What changes when researchers use '+name+'?';
    if(/survey|review/i.test(title))return 'Where do the studies agree, and what is still open?';
    if(/benchmark|dataset/i.test(title))return 'What can this dataset reveal that earlier tests missed?';
    return 'What problem are the authors trying to solve?';
  }
  function figureTitle(s,it){
    const caption=String(s.fig?.caption||'').replace(/\s+/g,' ').trim();
    const first=caption.split(/(?:[.!?]\s+|\s+\([aA]\)\s*)/)[0].replace(/[.:]$/,'');
    if(first.length>=6&&first.length<=85&&!/[$\\]/.test(first)&&!/^overview$/i.test(first))return first;
    const name=RR.methodName(it);
    const topic=name&&name!=='this paper'?name:'the method';
    if(/ablation/i.test(caption))return 'Which parts make a difference?';
    if(/comparison|performance|results/i.test(caption))return 'How do the results compare?';
    if(/pipeline|architecture|framework|overview/i.test(caption))return 'How does '+topic+' work?';
    return 'Figure '+s.fig.n+' · '+String(it.title||'').split(':')[0].slice(0,66);
  }
  // Caption-specific reading cues. Claims about the paper stay in attributed excerpts.
  function explainFigure(g,context){
    const c=g.caption||'';
    const cues=[
      [/roc\b|true positive rate/i,'Pick one false-positive rate. Read up to each curve to compare how many positives each method detects.'],
      [/ablation/i,'Find the full model. Compare it with a version missing one component, keeping the dataset and metric fixed.'],
      [/heat ?map|grad-?cam|attention map/i,'Match each highlighted region to the input. Check the color scale before comparing intensities.'],
      [/qualitative|visual comparison/i,'Follow one example across all methods. Compare the same detail with the reference if one is shown.'],
      [/architecture|pipeline|framework|workflow|block diagram/i,'Start at the input and follow one path to the output. At each junction, check which features are combined.'],
      [/accuracy|performance|curve|comparison|results/i,'Check the units and whether higher or lower is better. Compare methods under the same conditions.']
    ];
    const guide=note('How to read Figure '+g.n,cues.find(([re])=>re.test(c))?.[1]||'Match the labels to the caption. What changes between examples, and what stays fixed?');
    guide.classList.add('figureGuide');
    const panels=[...c.matchAll(/\(([a-h])\)\s*([^()]{4,220}?)(?=\s*\([a-h]\)|$)/gi)];
    if(panels.length>=2&&panels[0][1].toLowerCase()==='a'){
      for(const [,id,copy] of panels.slice(0,4))guide.append(make('p','','('+id+') '+copy.trim()));
    }
    if(context&&typeof context==='string'&&context.trim()!==c.trim()){
      guide.append(make('strong','','From the paper'+(g.mentionPage?' · p. '+g.mentionPage:'')),make('p','',context));
    }
    return guide;
  }
  function decorate(sl,dk){
    const s=dk.slides[dk.i],it=dk.it,kind=label(s);
    const color=s.results||s.table||s.type==='stats'?'mint':s.arch||s.type==='figfull'||s.learn==='steps'?'focus':s.type==='quiz'||s.short==='Example'?'amber':'accent';
    sl.dataset.tone=color;
    if(it.type==='paper')sl.dataset.shade=dk.i%2?'light':'dark';
    if(sl.classList.contains('methodOnly'))return;   // the diagram stands alone
    const strip=make('div','storyMark');
    strip.append(make('span','storyIndex',String(dk.i+1).padStart(2,'0')),make('span','storyKind',s.type==='figfull'?'Original figure '+s.fig.n:s.note===true?'Reading notes':s.cover?(it.type==='paper'?'Paper brief':it.type==='idea'?'Research idea':'Concept brief'):kind),art(it.domain));
    sl.prepend(strip);
    const code=String(it.id).replace('arxiv-','');
    if(s.type==='figfull'){
      const title=make('h3','figureTitle',figureTitle(s,it));
      sl.querySelector('.ff-kicker')?.replaceWith(title);
      if(it.type==='paper'){
        sl.querySelector('.ff-hint')?.after(explainFigure(s.fig,s.fig.mention||s.note));
        sl.querySelector('.ff-note')?.remove();
      }
    }
    if(s.short==='Problem'&&problemTitles[code])sl.querySelector('h3').textContent=problemTitles[code];
    if(s.short==='Example'&&demos[code])sl.append(demo(demos[code]));
    if(s.cover){
      const lead=sl.querySelector(':scope > p:not(.hint,.cover-auth,.cover-inst,.readst)');
      if(lead?.textContent.trim())lead.classList.add('storyLead');else lead?.remove();
      if(it.type==='paper'){
        if(s.visualFig){
          const b=make('button','mini-btn figureJump','Explain Figure '+s.visualFig.n+'  →');
          b.onclick=()=>document.querySelector('#chapters button[title="Fig. '+s.visualFig.n+'"]')?.click();
          sl.querySelector('.figbox')?.after(b);
        }
        const hook=opening(it,code);
        if(!s.visualFig&&hook&&hook!==s.text)sl.querySelector('h3')?.after(make('p','openingHook',hook));
        const info=make('details','readNote credits');
        info.append(make('summary','','Authors & publication details'));
        for(const n of sl.querySelectorAll(':scope > .cover-auth,:scope > .cover-inst,:scope > .hint'))info.append(n);
        sl.append(info);
      }
      if(it.like&&it.like!==s.text)sl.append(note('Think of it this way',it.like));
    }
    if(s.type==='hook'||s.short==='Limits'){
      const prompt=prompts.find(([re])=>re.test(it.title+' '+(it.abstract||'')+' '+it.domain));
      if(prompt)sl.append(note('Reading question · '+prompt[1],prompt[2]));
    }
    if(s.type==='abstract'){
      const parts=sl.querySelectorAll('.abs > span');
      const names={prob:'Problem',idea:'Main idea',meth:'How it works',res:'Findings'};
      parts.forEach((el,i)=>{el.dataset.role=names[s.parts[i].r]||'Context';});
    }
    if(s.arch&&!dk.fig?.arch&&dk.it.slides?.some(x=>x.flow?.length)&&!sl.querySelector('.methodMap')){
      const stages=dk.it.slides.find(x=>x.flow?.length);
      const block=make('div','readingFlow');
      block.innerHTML=MethodView.render(stages.flow,true,'Reading notes · simplified steps');
      sl.querySelector('.methodNote')?.remove();sl.querySelector('h3')?.after(block);
    }
    if(s.type==='stats'&&dk.sc?.hits.Protocol.length){
      const r=dk.sc.hits.Protocol.find(x=>!s.points?.includes(x.text)&&!x.src.startsWith('Table'));
      if(r)sl.append(note('Evaluation excerpt · '+r.src,r.text));
    }
    if(s.type==='stats'&&!s.points?.length&&!s.stats?.length){
      const pts=it.slides?.find(x=>x.title==='Main results')?.points;
      if(pts?.length)sl.append(note('Reading notes · check the original',pts.join(' • ')));
    }
    if(s.type==='table')sl.append(note('Compare like with like','Read down one metric column. Check the dataset, split and training setup before comparing two rows.',true));

    if(s.note&&s.short==='Idea'&&it.slides?.length){
      const flow=it.slides.find(x=>x.flow?.length)?.flow;
      if(flow?.length>1){
        const pair=make('div','ideaPair');
        pair.append(note('Start with',flow[0]),note('End with',flow[flow.length-1]));sl.append(pair);
      }
    }
    const copy=Array.from(sl.children).filter(x=>!x.matches('.storyMark,.readNote,.scAction')).map(x=>x.textContent).join(' ');
    const gloss=terms.find(([re])=>re.test(copy));
    if(gloss&&!s.cover&&s.short!=='Example'&&!['terms','quiz','gallery','related'].includes(s.type)&&!s.src&&!s.gallery){
      const detail=note('In simple words · '+gloss[1],gloss[2],true);
      if(s.short==='Problem'||s.type==='idea')detail.open=true;
      sl.append(detail);
    }
    if(s.type==='quiz'&&dk.quizPick!=null&&it.inshort)sl.append(note('Remember the idea',it.inshort));
    if(s.learn==='deep'&&it.eg)sl.append(note('Example',it.eg,true));
  }
  return {sections,progress,decorate,fitPanels};
})();
