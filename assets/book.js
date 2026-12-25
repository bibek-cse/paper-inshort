// Typeset only explicit math or reviewed equivalents of the bundled concept cards.
window.BookMath=(()=>{
  const lessons=[
    ['EER = FAR(τ*) = FRR(τ*)','@@\\mathrm{EER}=\\mathrm{FAR}(\\tau^*)=\\mathrm{FRR}(\\tau^*)@@'],
    ['L = ReLU( Σ_k α_k A^k ),  α_k = mean over pixels of ∂y_c/∂A^k  (A^k: k-th feature map, y_c: class score)', '@@L=\\operatorname{ReLU}\\!\\left(\\sum_k \\alpha_k A^k\\right)@@@@\\alpha_k=\\operatorname{mean}_{i,j}\\!\\left(\\frac{\\partial y_c}{\\partial A^k_{ij}}\\right)@@Here, $A^k$ is the $k$-th feature map and $y_c$ is the class score.'],
    ['Attention(Q,K,V) = softmax(QKᵀ / √d) V', '@@\\operatorname{Attention}(Q,K,V)=\\operatorname{softmax}\\!\\left(\\frac{QK^{\\mathsf T}}{\\sqrt{d}}\\right)V@@'],
    ['Loss = ‖ε − ε_θ(x_t, t)‖²', '@@\\mathcal{L}=\\left\\lVert\\varepsilon-\\varepsilon_\\theta(x_t,t)\\right\\rVert^2@@'],
    ['ℓ_i = −log( exp(sim(i,i)/τ) / Σ_j exp(sim(i,j)/τ) ),  τ = temperature', '@@\\ell_i=-\\log\\frac{\\exp(\\operatorname{sim}(i,i)/\\tau)}{\\sum_j\\exp(\\operatorname{sim}(i,j)/\\tau)}@@Here, $\\tau$ is the temperature.'],
    ['sim(z, p) = log( (‖z−p‖² + 1) / (‖z−p‖² + ε) )','@@\\operatorname{sim}(z,p)=\\log\\frac{\\lVert z-p\\rVert^2+1}{\\lVert z-p\\rVert^2+\\varepsilon}@@'],
    ['x_w = x + α · JND(x) ⊙ r   (r: watermark residual, α: strength)','@@x_w=x+\\alpha\\cdot\\operatorname{JND}(x)\\odot r@@Here, $r$ is the watermark residual and $\\alpha$ controls its strength.'],
    ['APCER = attacks classified as bona fide / all attacks;  BPCER = bona fide classified as attacks / all bona fide','@@\\mathrm{APCER}=\\frac{\\text{attacks classified as bona fide}}{\\text{all attacks}}@@@@\\mathrm{BPCER}=\\frac{\\text{bona fide classified as attacks}}{\\text{all bona fide}}@@']
  ];
  const pattern=/\$\$[\s\S]{1,3000}?\$\$|\\\[[\s\S]{1,3000}?\\\]|\\\([^\n]{1,1500}?\\\)|(?<![\\$])\$(?![\s$])(?:\\\$|[^$\n]){1,1500}?(?<![\s\\])\$(?!\$)|\\begin\{(equation\*?|align\*?|gather\*?)\}[\s\S]{1,3000}?\\end\{\1\}/g;
  function preserve(s,clean){
    return parts(String(s??''),clean);
  }
  function parts(s,clean){
    let out='',i=0;
    for(const m of s.matchAll(pattern)){out+=clean(s.slice(i,m.index))+m[0];i=m.index+m[0].length;}
    return out+clean(s.slice(i));
  }
  const plain=RR.tex;
  RR.tex=(s,edges)=>{
    const t=preserve(s,v=>plain(v,true));
    return edges?t:t.trim();
  };
  function render(node){
    if(!node.parentElement||node.parentElement.closest('.bookEq,.katex,code,pre,script,style,textarea,input,button,select,option,[contenteditable]'))return;
    let s=node.data;
    if(!s||s.length>10000)return;
    if(s.includes('=')&&node.parentElement.closest('#deckStage')){
      for(const [source,tex] of lessons){
        const replacement=()=>tex.replaceAll('@@',()=> '$$');
        s=s.replace(source,replacement).replace(source.replace(/ +/g,' '),replacement);
      }
    }
    if(!/[$\\]/.test(s))return;
    const fragment=document.createDocumentFragment();
    let start=0,count=0;
    for(const m of s.matchAll(pattern)){
      if(++count>35)break;
      const full=m[0],env=full.startsWith('\\begin');
      const display=env||full.startsWith('$$')||full.startsWith('\\[');
      const n=full.startsWith('$')&&!display?1:2;
      let tex=env?full:full.slice(n,-n).trim();
      if(!tex||/^\d[\d.,]*\s+(?:and|to|or)\s*/i.test(tex))continue;
      if(env)tex=tex.replace(/^\\begin\{equation\*?\}|\\end\{equation\*?\}$/g,'').replace(/\\(begin|end)\{align\*?\}/g,'\\$1{aligned}').replace(/\\(begin|end)\{gather\*?\}/g,'\\$1{gathered}');
      const el=document.createElement('span');
      el.className='bookEq'+(display?' bookBlock':'');
      try{
        katex.render(tex,el,{displayMode:display,trust:false,throwOnError:true,maxExpand:200,maxSize:8,strict:'ignore',output:'htmlAndMathml'});
      }catch{continue;}
      if(display){el.tabIndex=0;el.setAttribute('aria-label','Equation. Scroll horizontally if needed.');}
      fragment.append(s.slice(start,m.index),el);
      start=m.index+full.length;
    }
    if(start){fragment.append(s.slice(start));node.replaceWith(fragment);}
  }
  function scan(root){
    if(root.nodeType===3)return render(root);
    if(root.nodeType!==1||root.closest('.bookEq,.katex,script,style'))return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(render);
  }
  if(window.katex){
    const observer=new MutationObserver(records=>{
      for(const r of records)for(const node of r.addedNodes)if(node.isConnected)scan(node);
    });
    const watch=()=>{
      for(const root of document.querySelectorAll('#deckStage,#scholar,#proof,#feed')){
        observer.observe(root,{childList:true,subtree:true});
        scan(root);
      }
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch,{once:true});
    else watch();
  }
  return {preserve,lessons};
})();
