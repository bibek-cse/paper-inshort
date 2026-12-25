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
  const F=window.Formula;
  function preserve(s,clean){
    return parts(String(s??''),clean);
  }
  function parts(s,clean){
    let out='',i=0;
    for(const m of s.matchAll(pattern)){out+=clean(s.slice(i,m.index))+m[0];i=m.index+m[0].length;}
    return out+clean(s.slice(i));
  }
  /* The page reader delivers LaTeX without $…$. Mark it here, once, so every later step sees a formula instead of loose symbols.
     A formula followed by its number "(3)", or alone on its line, is a displayed equation. */
  function delimit(s){
    if(!/\\[A-Za-z]|[\^_]\{/.test(s))return s;
    let out='',i=0;
    for(const r of F.find(s)){
      if(!/\\[A-Za-z]|[\^_]\{/.test(r.raw)||r.start<i)continue;
      let tex=r.tex,end=r.end,no='';
      const glued=tex.match(/^([\s\S]*(?:\\right.|\\end\{[a-z]+\*?\}))\((\d{1,3}[a-z]?)\)$/);
      if(glued){tex=glued[1];no=glued[2];}
      const tail=s.slice(end,end+14).match(/^(?:\\[,;: ])*\s*[.,;]?\s*\((\d{1,3}[a-z]?|[A-Z]\.?\d{1,2})\)(?=\s|$|[A-Z\\])/);
      if(!no&&tail&&/[=<>~]|\\(?:le|ge|in|sim|approx|sum|frac|min|max)/.test(tex)){no=tail[1];end+=tail[0].length;}
      const alone=/(?:^|\n)\s*$/.test(s.slice(Math.max(0,r.start-6),r.start))&&/^\s*[.,;]?\s*(?:\n|$)/.test(s.slice(end,end+8))&&s.includes('\n');
      const display=no||alone&&/=|\\frac|\\sum/.test(tex);
      out+=s.slice(i,r.start)+(display?'$$'+tex+(no?'\\tag{'+no+'}':'')+'$$'+(no?'\n':''):'$'+tex+'$');
      i=end;
    }
    return out+s.slice(i);
  }
  const plain=RR.tex;
  const inside=f=>f.replace(/^\$\$?|\$\$?$|^\\[([]|\\[)\]]$/g,'');
  RR.texPlain=(s,edges)=>plain(String(s??'').replace(pattern,m=>inside(m).replace(/\\tag\{[^}]*\}/g,'')),edges);
  RR.tex=(s,edges)=>{
    // a displayed equation followed by its number: keep the number with it
    s=String(s??'').replace(/\$\$((?:(?!\$\$)[\s\S]){3,3000}?)\$\$\s*\((\d{1,3}[a-z]?|[A-Z]\.?\d{1,2})\)/g,(m,t,n)=>t.includes('\\tag{')?m:'$$'+t+'\\tag{'+n+'}$$\n');
    const t=preserve(preserve(s,delimit),v=>plain(v,true));
    return edges?t:t.trim();
  };
  const flat=s=>String(s??'').replace(pattern,m=>plain(inside(m).replace(/\\tag\{[^}]*\}/g,'')));
  /* Shorten text without cutting a formula in two. Returns null when no formula sits on the cut. */
  function cut(s,n){
    s=String(s||'');
    if(s.length<=n||!/[$\\]/.test(s))return null;
    for(const m of s.matchAll(pattern)){
      const end=m.index+m[0].length;
      if(m.index>=n)break;
      if(end>n)return (end-n<=90||m.index<n*.35?s.slice(0,end):s.slice(0,m.index).trimEnd())+' …';
    }
    return null;
  }

  // ---------------------------------------------------------------- typeset
  const macros={'\\mathbbm':'\\mathbb','\\mathds':'\\mathbb','\\bm':'\\boldsymbol','\\mathbcal':'\\mathcal','\\coloneqq':'\\mathrel{:=}'};
  const tidy=tex=>tex.replace(/(\\begin\{array\})\[[^\]]*\]/g,'$1').replace(/\\(?:display|text)style(?![A-Za-z])\s*/g,'').replace(/\\(?:nonumber|notag|allowbreak|@add@centering)(?![A-Za-z])/g,'').replace(/\\label\{[^}]*\}/g,'').replace(/(?:\\[,;: ]|\s)*[.,;]\s*$/,'').trim();
  function typeset(tex,display){
    const no=(tex.match(/\\tag\{([^}]*)\}/)||[])[1];
    tex=tidy(tex.replace(/\\tag\{[^}]*\}/g,''));
    const el=document.createElement('span');
    el.className='bookEq'+(display?' bookBlock':'');
    try{
      katex.render(tex,el,{displayMode:!!display,trust:false,throwOnError:true,maxExpand:200,maxSize:8,strict:'ignore',output:'htmlAndMathml',macros:{...macros}});
    }catch{
      const t=plain(tex);                        // unusual LaTeX: readable symbols, never raw code
      if(/\\[A-Za-z]/.test(t)||!t)return null;
      el.className='eqPlain';el.textContent=t;return el;
    }
    el.dataset.tex=tex;
    if(display){
      el.tabIndex=0;el.setAttribute('aria-label','Equation'+(no?' '+no:'')+'. Scroll horizontally if needed.');
      if(no)el.dataset.no=no;
    }
    return el;
  }
  const NOEDIT='.bookEq,.eqPlain,.eqEasy,.katex,code,pre,script,style,textarea,input,button,select,option,[contenteditable]';
  function render(node){
    if(!node.parentElement||node.parentElement.closest(NOEDIT))return;
    let s=node.data;
    if(!s||s.length>10000)return;
    if(s.includes('=')&&node.parentElement.closest('#deckStage')){
      for(const [source,tex] of lessons){
        const replacement=()=>tex.replaceAll('@@',()=> '$$');
        s=s.replace(source,replacement).replace(source.replace(/ +/g,' '),replacement);
      }
    }
    const parent=node.parentElement,fragment=document.createDocumentFragment(),made=[];
    let start=0,count=0;
    const text=t=>{                              // formulas that were already flattened to "x^w=(V,A)" or "x_t = (1−t)x₀"
      let i=0;
      if(!parent.closest('a'))for(const r of F.find(t)){
        if(++count>35)break;
        const el=typeset(r.tex,false);if(!el)continue;
        fragment.append(t.slice(i,r.start),el);made.push(el);i=r.end;
      }
      fragment.append(t.slice(i));
    };
    for(const m of s.matchAll(pattern)){
      if(++count>35)break;
      const full=m[0],env=full.startsWith('\\begin');
      const display=env||full.startsWith('$$')||full.startsWith('\\[');
      const n=full.startsWith('$')&&!display?1:2;
      let tex=env?full:full.slice(n,-n).trim();
      if(!tex||/^\d[\d.,]*\s+(?:and|to|or)\s*/i.test(tex))continue;
      if(env)tex=tex.replace(/^\\begin\{equation\*?\}|\\end\{equation\*?\}$/g,'').replace(/\\(begin|end)\{align\*?\}/g,'\\$1{aligned}').replace(/\\(begin|end)\{gather\*?\}/g,'\\$1{gathered}');
      const el=typeset(tex,display);if(!el)continue;
      text(s.slice(start,m.index));
      fragment.append(el);made.push(el);
      start=m.index+full.length;
    }
    text(s.slice(start));
    if(!made.length)return;
    node.replaceWith(fragment);
    for(const el of made)if(!el.classList.contains('bookBlock')&&el.dataset.tex?.length>24&&el.scrollWidth>el.clientWidth+3)el.classList.add('wide');
    for(const el of made)try{explain(el);}catch(e){console.warn('Equation note skipped',e);}
  }

  // ---------------------------------------------------------------- the same formula in everyday words
  const NS=t=>t.normalize('NFKC').replace(/[⋆∗]/g,'*').replace(/−/g,'-');
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const REL={'=':'equals',':=':'is defined as','≔':'is defined as','≤':'is at most','≥':'is at least','<':'is less than','>':'is greater than','≈':'is about','≠':'is not equal to','≡':'is the same as','∝':'grows in step with','∈':'is in','∉':'is not in','→':'leads to','∼':'is drawn from','⊂':'is part of','⊆':'is part of','≪':'is far below','≫':'is far above','↦':'becomes','⇒':'means that'};
  const OP={'+':'plus','-':'minus','±':'plus or minus','⋅':'times','·':'times','×':'times','*':'times','⊙':'times, position by position,','/':'divided by','⊕':'combined with','⊗':'combined with','∘':'applied after','∪':'joined with','∩':'overlapping with','∣':'given','|':'given','∥':'compared with','mod':'modulo','…':'…','⋯':'…',':':':',';':';','→':'to'};
  const FN={log:'the log of',ln:'the natural log of',exp:'e to the power of',sin:'the sine of',cos:'the cosine of',tan:'the tangent of',tanh:'tanh of',max:'the largest of',min:'the smallest of',argmax:'the choice that gives the largest',argmin:'the choice that gives the smallest','arg max':'the choice that gives the largest','arg min':'the choice that gives the smallest',softmax:'softmax of',ReLU:'ReLU of',sim:'the similarity of',mean:'the average of',KL:'the KL distance of',round:'the rounded value of',lim:'the limit of',Pr:'the probability of'};
  const HAT={'^':'hat','ˆ':'hat','~':'tilde','˜':'tilde','∼':'tilde','‾':'bar','ˉ':'bar','¯':'bar','→':'vector','⃗':'vector','˙':'dot'};
  const raw=n=>n.textContent.replace(/[\u2061\u200b]/g,'').trim();
  const tag=n=>n.localName, txt=n=>NS(n.textContent).replace(/[\u2061\u200b]/g,'').trim();
  const GROUP=/^(?:mrow|mstyle|mpadded|semantics|math|menclose|mphantom)$/;
  // \mathrm{EER} arrives as three separate letters: join upright letters back into one name
  function joinNames(math){
    math.querySelectorAll('mi[mathvariant=normal]').forEach(n=>{
      if(!n.isConnected&&!n.parentNode||!/^[A-Za-z]$/.test(raw(n)))return;
      for(let x=n.nextElementSibling;x&&tag(x)==='mi'&&x.getAttribute('mathvariant')==='normal'&&/^[A-Za-z]$/.test(raw(x));x=n.nextElementSibling){n.textContent=raw(n)+raw(x);x.remove();}
    });
    return math;
  }
  const kids=n=>{const o=[];for(const c of n.children){if(/^annotation/.test(tag(c))||tag(c)==='mspace')continue;if(GROUP.test(tag(c)))o.push(...kids(c));else if(txt(c)||/^(?:mfrac|msqrt|mroot|mtable)$/.test(tag(c)))o.push(c);}return o;};
  const list=n=>GROUP.test(tag(n))?kids(n):[n];
  const isOp=n=>tag(n)==='mo'||tag(n)==='mi'&&/^[\/|∣‖∥!]$/.test(txt(n));
  const face=n=>tag(n)==='mi'?n.getAttribute('mathvariant')||'':'';
  const base=n=>/^(?:msub|msup|msubsup|munder|mover|munderover)$/.test(tag(n))?n.children[0]:n;
  const scripts=n=>{const c=n.children;switch(tag(n)){case 'msub':case 'munder':return [c[1],null];case 'msup':case 'mover':return [null,c[1]];case 'msubsup':case 'munderover':return [c[1],c[2]];}return [null,null];};
  const isMo=(n,c)=>n&&isOp(n)&&(c==null||txt(n)===c);
  const isNum=n=>n&&tag(n)==='mn';
  const power=t=>t==='2'?'squared':t==='3'?'cubed':'';
  const CHANCE=b=>{const f=face(b),c=txt(b);return f==='double-struck'?c==='E'?'the average of':c==='P'?'the chance that':'':f==='script'&&c==='N'?'the normal (bell-curve) distribution of':'';};
  class Skip extends Error{}

  function reader(meaning,used){
    const told=new Set();
    const mark=(b,lo,hi)=>'<var>'+esc(b)+(lo?'<sub>'+esc(lo)+'</sub>':'')+(hi?'<sup>'+esc(hi)+'</sup>':'')+'</var>';
    function named(b,lo,hi,show=b){
      const v=mark(show,lo,hi),key=b+(lo?'_'+lo:'')+(hi?'^'+hi:'');
      const m=told.has(key)?null:meaning(key);told.add(key);
      if(m)used.add(key);
      return m?'<b>the '+esc(m)+'</b> ('+v+')':v;
    }
    const join=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' and '+l[l.length-1];
    function split(list){const o=[[]];for(const n of list){if(isMo(n,',')||isMo(n,';'))o.push([]);else o[o.length-1].push(n);}return o.filter(x=>x.length);}
    const symbolic=n=>/^(?:mi|mtext)$/.test(tag(base(n)))||(tag(base(n))==='mover'&&tag(base(base(n)))==='mi')||GROUP.test(tag(base(n)))&&kids(base(n)).every(x=>/^(?:mi|mtext)$/.test(tag(x)));
    function one(n){
      const t=tag(n);
      if(t==='mn')return txt(n);
      if(t==='mi'){const s=txt(n);if(CHANCE(n))return CHANCE(n);return FN[s]||(s.length>1&&!/^\p{L}$/u.test(s)?esc(s):named(s,'','',raw(n)));}
      if(t==='mtext')return esc(txt(n));
      if(GROUP.test(t))return seq(kids(n));
      if(t==='mfrac'){
        const a=list(n.children[0]),b=list(n.children[1]);
        if(/^0/.test(n.getAttribute('linethickness')||''))return 'the number of ways to choose '+seq(b)+' out of '+seq(a);
        if(/^[∂d]$/.test(txt(a[0]))&&/^[∂d]$/.test(txt(b[0]))&&b.length>1)return 'how fast '+(a.length>1?seq(a.slice(1)):'it')+' changes with '+seq(b.slice(1));
        const A=seq(a),B=seq(b);
        return a.length>2||b.length>2?'['+A+'] divided by ['+B+']':A+' divided by '+B;
      }
      if(t==='msqrt')return 'the square root of '+seq(kids(n));
      if(t==='mtable'||t==='mroot')throw new Skip;
      const b=base(n),[lo,hi]=scripts(n);
      if(t==='mover'&&HAT[txt(hi)])return named(txt(b)+' '+HAT[txt(hi)]);
      if(tag(b)==='mover'&&HAT[txt(b.children[1])])return named(txt(b.children[0])+' '+HAT[txt(b.children[1])],lo&&txt(lo),hi&&txt(hi));
      const w=txt(b),H=hi?txt(hi):'',L=lo?txt(lo):'';
      if(CHANCE(b))return CHANCE(b);
      if(FN[w])return L&&/^log$/.test(w)?'the base-'+esc(L)+' log of':L&&/^(?:arg ?)?(?:max|min)$/.test(w)?(/^arg/.test(w)?'the '+mark(L)+' that gives the '+(/max/.test(w)?'largest':'smallest')+' value of':'the '+(/max/.test(w)?'largest':'smallest')+' value, over every '+mark(L)+', of'):FN[w];
      if(w==='∇')return 'the slope of';
      if(H&&/^(?:⊤|T)$/.test(H))return (L?named(w,L,'',raw(b)):one(b))+' transposed';
      if(H&&(isNum(hi)||/^-?\d+$/.test(H)))return (L?named(w,L,'',raw(b)):one(b))+(/^-/.test(H)&&isNum(b)?'<sup>'+esc(H)+'</sup>':' '+(power(H)||'to the power '+esc(H)));
      if(H&&(isNum(b)||w==='e'&&!L))return (w==='e'?mark('e'):one(b))+' to the power ('+seq(list(hi))+')';
      if(!symbolic(n))throw new Skip;
      return named(w,L,H,raw(b));
    }
    // index of the bracket that closes the one at i
    function close(l,i){
      const o=txt(l[i]);
      if(/^[∥|∣‖]$/.test(o)){for(let j=i+1;j<l.length;j++)if(txt(base(l[j]))===o)return j;return -1;}
      let d=0;for(let j=i;j<l.length;j++){const c=txt(base(l[j]));if(!isOp(base(l[j])))continue;if(/^[([{]$/.test(c))d++;else if(/^[)\]}]$/.test(c)&&!--d)return j;}
      return -1;
    }
    const mixed=l=>l.some(x=>isMo(x,'+')||isMo(x,'-')||tag(x)==='mfrac');
    function seq(l){
      const out=[];let prev=null;       // prev: what kind of thing came just before
      for(let i=0;i<l.length;i++){
        const n=l[i],b=base(n),s=txt(b);
        if(isOp(b)){
          if(/^[∑∏]$/.test(s)){
            const [lo,hi]=scripts(n),r=lo?list(lo):[];let over='';
            if(r.length){const eq=r.findIndex(x=>isMo(x,'='));
              over=eq>0&&hi?' (for '+seq(r.slice(0,eq))+' from '+seq(r.slice(eq+1))+' to '+seq(list(hi))+')':' (over every '+seq(r)+')';}
            if(prev?.startsWith('atom'))out.push('times');
            out.push((s==='∑'?'the sum':'the product')+over+' of');prev='of';continue;
          }
          if(s==='∫'){out.push('the total (integral) of');prev='of';continue;}
          if(s==='∇'){out.push('the slope of');prev='of';continue;}
          if(s==='∂')throw new Skip;
          const norm=/^[∥‖]$/.test(s)&&prev!=='atom'||/^[|∣]$/.test(s)&&prev!=='atom'&&close(l,i)>0;
          if(/^[([{]$/.test(s)||norm){
            const j=close(l,i);if(j<0)throw new Skip;
            const inner=l.slice(i+1,j),partsOf=split(inner),[lo,hi]=scripts(l[j]);
            let w;
            if(norm)w=(/[∥‖]/.test(s)?'the size of ':'the absolute value of ')+(inner.length>1?'('+seq(inner)+')':seq(inner));
            else if(s==='{')w='the set of '+join(partsOf.map(seq));
            else if(prev==='fn'||prev==='word')w=(prev==='word'?'of ':'')+(partsOf.length===1&&(inner.length>2||mixed(inner))?'('+seq(inner)+')':join(partsOf.map(seq)));
            else if(prev==='of')w='('+seq(inner)+')';
            else if(partsOf.length===2&&!prev?.startsWith('atom')){
              w=s==='['&&partsOf.every(p=>p.length===1&&isNum(p[0]))?'the range '+partsOf.map(seq).join(' to '):'the pair of '+join(partsOf.map(seq));
            }
            else if(partsOf.length>2&&!prev?.startsWith('atom'))w='the group '+join(partsOf.map(seq));
            else{const letter=prev==='atom'&&i&&symbolic(l[i-1]),call=letter&&(/^[fghσφψΦFGDEHPpq]$/.test(txt(base(l[i-1])))||!inner.some(x=>isMo(x,'+')||isMo(x,'-')));
              w=(call||letter&&partsOf.length>1?'of ':prev==='atom'?'times ':'')+(partsOf.length>1||call&&!mixed(inner)?join(partsOf.map(seq)):'('+seq(inner)+')');}
            const H=hi?txt(hi):'';if(H)w+=' '+(power(H)||(/^(?:⊤|T)$/.test(H)?'transposed':'to the power '+esc(H)));
            out.push(w);prev='atomg';i=j;continue;
          }
          if(s===':'&&isMo(l[i+1],'=')){out.push('is defined as');prev='op';i++;continue;}
          if(s==='='&&i&&txt(l[i+1]||n)==='O'&&isMo(l[i+2],'(')){out.push('grows no faster than');prev='of';i++;continue;}
          if(REL[s]&&s!=='→'&&prev?.startsWith('atom')&&out.some(x=>/^(?:, which )?(?:equals|is defined as)$/.test(x))){out.push(', which '+REL[s]);prev='op';continue;}
          if(REL[s]&&!(s==='→'&&prev!=='atom'&&prev!=='atomg')){out.push(REL[s]);prev='op';continue;}
          if(s==='-'&&(!prev||prev==='op'||prev==='of')){out.push('minus');prev='op';continue;}
          if(s==="'"||s==='′'||s==='.'||s==='')continue;
          if(s===','){out.push(',');prev='op';continue;}
          if(OP[s]){out.push(OP[s]);prev='op';continue;}
          if(FN[s]){out.push(one(n));prev='fn';continue;}
          throw new Skip;
        }
        if(s==='arg'&&/^(?:min|max)$/.test(txt(base(l[i+1]||n)))){
          const lo=scripts(l[i+1])[0]||scripts(n)[0];
          out.push('the '+(lo?mark(txt(lo)):'choice')+' that gives the '+(/max/.test(txt(base(l[i+1])))?'largest':'smallest')+' value of');prev='of';i++;continue;
        }
        if(/^[.,;:!]$/.test(txt(n)))continue;
        if(isNum(n)&&txt(n)==='1'&&isMo(l[i+1],'{')){
          const j=close(l,i+1);if(j<0)throw new Skip;
          if(prev?.startsWith('atom'))out.push('times');
          out.push('(1 if '+seq(l.slice(i+2,j))+', otherwise 0)');prev='atomg';i=j;continue;
        }
        if(txt(n)==='Δ'&&l[i+1]&&symbolic(l[i+1])){if(prev?.startsWith('atom'))out.push('times');out.push('the change in');prev='of';continue;}
        const w=one(n);
        const fn=FN[txt(b)]!=null||!!CHANCE(b),call=isMo(l[i+1],'(')||isMo(l[i+1],'[');
        if((prev==='atom'||prev==='atomg')&&!/^\s*$/.test(w))out.push('times');
        out.push(w);
        prev=fn?'fn':w==='the slope of'?'of':call&&/^(?:mi|mtext)$/.test(tag(b))&&txt(b).length>1?'word':'atom';
      }
      return out.join(' ').replace(/ ,/g,',').replace(/\s+/g,' ').trim();
    }
    return math=>seq(kids(math));
  }

  // ---------------------------------------------------------------- what each symbol stands for, only from the source's own sentences
  const SUPC='⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵀᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ',SUBC='₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ';
  const CMD={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'θ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',ell:'l',star:'*',ast:'*',prime:"'",top:'⊤',in:'∈',times:'×'};
  function canon(tex){
    let t=tex;
    for(let k=0;k<3;k++)t=t.replace(/\\(?:mathrm|text|textrm|mathbf|boldsymbol|bm|mathit|mathsf|operatorname|textbf|textit|mathcal|mathbb|mathbbm|mathfrak|mathscr)\s*\{([^{}]*)\}/g,'$1');
    t=t.replace(/\\(hat|widehat|tilde|widetilde|bar|overline|vec|dot)\s*\{([^{}]*)\}/g,(m,h,x)=>x+'\u00a0'+h.replace('wide','').replace('overline','bar').replace('vec','vector'));
    t=t.replace(/\\([A-Za-z]+)\s?/g,(m,n)=>CMD[n]??'').replace(/\\./g,'').replace(/\^(\{[^{}]*\}|.)_(\{[^{}]*\}|.)/gu,'_$2^$1').replace(/[{}\s]/g,'');
    return NS(t.replace(/\u00a0/g,'~')).replace(/~/g,' ');
  }
  function canonText(s){
    s=preserve(s,v=>{let o='',i=0;for(const r of F.find(v)){o+=v.slice(i,r.start)+canon(r.tex);i=r.end;}return o+v.slice(i);});
    s=s.replace(pattern,m=>canon(inside(m).replace(/\\tag\{[^}]*\}/g,'')));
    s=s.replace(new RegExp('['+SUPC+']+','g'),m=>'^'+NS(m)).replace(new RegExp('['+SUBC+']+','g'),m=>'_'+NS(m));
    return NS(s).replace(/\[([^\]]+)\]\(https?:[^)]*\)/g,'$1').replace(/\s+/g,' ');
  }
  const STOP='the|a|an|of|to|in|on|at|by|for|and|or|with|from|that|which|where|when|as|is|are|be|let|let us|given|same|each|every|all|any|our|its|their|this|these|we|us|both|such|then|than|two|following|denoted|define|denote|use|set|via|using|not|also|respectively|into|image of';
  const TRIM=new RegExp('^(?:(?:'+STOP+')\\s+)+|(?:\\s+(?:'+STOP+'))+$','gi');
  function phrase(p){
    p=String(p||'').split(/[,.;:()$=|\[\]∈<>]| and (?=\S*[_^]|[A-Za-zα-ωΑ-Ω](?: |$))| (?:that|which|where|when|whose|while|is|are|was|as|used|after|before|during|so|we|and then|such) /)[0].replace(TRIM,'').replace(TRIM,'').trim();
    const w=p.split(' ');if(w.length>9)p=w.slice(0,9).join(' ').replace(TRIM,'');
    return /[A-Za-z]{3}/.test(p)&&p.length<=70&&!/[\\^_{}]|^\w$/.test(p)&&!/^(?:called|given|computed|defined|obtained|added|learned|trained|calculated|applied|higher|lower|larger|smaller|available|shown|usually|often)\b/i.test(p)?p:null;
  }
  function define(key,text){
    const S=key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),A="(?<![A-Za-z0-9_^'*\\\\])",Z="(?![A-Za-z0-9_^'*(])",one=A+S+Z;
    if(!text.includes(key))return null;
    const art='(?: called)?(?= (?:the|a|an|its|our) )',verb='(?:denotes|represents|refers to|stands for|indicates|means|gathers|controls|is'+art+')',verbs='(?:denote|represent|refer to|stand for|indicate|are'+art+')';
    const each=(re,pick)=>{let n=0;for(const m of text.matchAll(new RegExp(re.source,re.flags.replace('g','')+'g'))){const p=pick(m);if(p)return p;if(++n>7)break;}return null;};
    let p;
    const O="([A-Za-zα-ωΑ-Ω][A-Za-z0-9_^'*]{0,12})",V2='(?:are|denote|represent|refer to|stand for|indicate|mean)';
    for(const [re,at] of [[one+' and '+O+',? '+V2+' ([^.;]{3,140})',0],[A+O+' and '+S+',? '+V2+' ([^.;]{3,140})',1]]){
      const m=text.match(new RegExp(re));if(!m||/^(?:the|a|an)$/.test(m[1]))continue;
      const list=m[2].split(/,? respectively|[,(]/)[0].split(/ and /);
      const p=phrase(list.length===2?list[at]:m[2]);
      if(p)return p;
    }
    for(const at of [one+'(?: ?∈ ?[^\\s,]+)?,? '+verb,'(?<! and )'+one+' '+verbs])if(p=each(new RegExp(at+' ([^.;]{3,120})'),m=>phrase(m[1])))return p;
    if(p=each(new RegExp('\\b[Tt]he ([a-z][a-z -]{2,40}) is '+S+'(?= ?=)'),m=>phrase(m[1])))return p;
    if(p=each(new RegExp('(?:[(,;:.] ?|where )'+S+' ?[:=] ?((?:the |a |an )?[a-z][a-z]{2,}[a-z -]{0,60})'),m=>phrase(m[1])))return p;
    if(p=each(new RegExp('(?:the|a|an) ([a-z][a-z -]{2,50}?) (?:(?:is|are) )?(?:denoted|represented|written|given|indexed)(?: (?:by|as))? '+S+Z,'i'),m=>phrase(m[1])))return p;
    return each(new RegExp('\\b(?:the|a|an|each|every|input|given|its|our|original) ((?:[A-Za-z][a-z-]+ ){1,4})'+S+Z),m=>{
      const bits=m[1].split(new RegExp(' ('+STOP+')(?= )','i')).map(b=>b.trim()).filter(Boolean),q=bits.some(b=>/^(?:that|which|where|when|to|we|us|as|is|are|be|by|and|or|then|than|if|via|using)$/i.test(b))?null:phrase(bits.pop());
      return q&&q.split(' ').length<=4&&!/(?:ing|ed|ly|computes|uses|gives|has|pair|set|tuple|function|functions|term|terms|variable|variables|equation|parameter|vector|value|values|same|other|most|than|if|via|number)$/.test(q)?q:null;
    });
  }
  let source=null,sourceText='',sourceCanon=null;
  /* Tell the reader which paper or lesson is open, so symbols can be looked up in its text. */
  function about(dk){
    if(!dk?.it)return;
    const id=[dk.it.id,dk.it.abstract?.length,dk.fig?.id,!!dk.text,dk.pages?.length].join('|');
    if(id===source)return;
    source=id;sourceCanon=null;
    const it=dk.it,add=[it.abstract,it.inshort,it.deep,it.eg,dk.fig?.method];
    for(const s of it.slides||[])add.push(s.text,...(s.points||[]));
    for(const x of [dk.fig,dk.text])add.push(x?.evidenceText);
    for(const p of dk.pages||[])add.push(p.text);
    sourceText=add.filter(x=>typeof x==='string').join('\n').slice(0,150000);
  }
  function lookup(local){
    const near=canonText(local),memo=new Map();
    return key=>{
      if(memo.has(key))return memo.get(key);
      let r=null;
      if(/^[A-Za-zα-ωΑ-Ω]/u.test(key)&&!/^(?:e|i|j|O|R|a|I)$/.test(key)){
        const tryAll=k=>define(k,near)||define(k,sourceCanon??(sourceCanon=canonText(sourceText)));
        r=tryAll(key);
      }
      memo.set(key,r);return r;
    };
  }

  const SIGNS=[
    [/∑/,'∑','add up one value for every item'],[/∏/,'∏','multiply one value for every item'],[/⊙/,'⊙','multiply matching positions, one by one'],
    [/[∥‖]/,'‖ ‖','the size of what is inside: 0 means nothing, bigger means more'],[/arg ?min/,'arg min','the choice that makes the value smallest'],[/arg ?max/,'arg max','the choice that makes the value largest'],
    [/softmax/,'softmax','turns scores into shares that add up to 1'],[/ReLU/,'ReLU','keeps positive values and turns negatives into 0'],[/𝔼|\\mathbb\{E\}/,'𝔼','the average over many samples'],
    [/∇/,'∇','the direction in which a value grows fastest'],[/∂/,'∂','a small change'],[/\blog|\bln/,'log','grows slowly: it shrinks big numbers to a small scale'],[/KL/,'KL','how different two probability patterns are'],
    [/⊤|ᵀ/,'⊤','flip rows and columns'],[/∼/,'∼','picked at random from']
  ];
  const AREA='#deckStage,#scholar,#proof';
  function explain(el){
    if(!el.classList.contains('bookEq')||!el.closest(AREA)||el.closest('.eqRaw,button,summary,h1,h2,h3,h4,figcaption,.ff-cap,table,.quiz,.cover-venue,.algo'))return;
    let math=el.querySelector('math');if(!math)return;
    math=joinNames(math.cloneNode(true));
    const display=el.classList.contains('bookBlock'),all=kids(math),rel=all.findIndex(n=>/^[=≤≥≈<>∝≔]$/.test(txt(n)));
    if(all.length>90)return;
    const rhs=all.slice(rel+1).filter(n=>tag(n)!=='mo');
    if(!display&&(rel<1||rhs.every(n=>isNum(base(n)))))return;            // "α = 0.3" needs no explanation
    const host=display?el:el.closest('p,li,blockquote,.prob,.lit,.term,.abs > span,.bubble')||el.parentElement;
    const scope=el.closest('.slide,article,details,.readNote')||host;
    if(scope.querySelectorAll('.eqEasy').length>=(display?4:2)||[...scope.querySelectorAll('.eqEasy')].some(x=>x.dataset.tex===el.dataset.tex))return;
    const own=(el.closest('p,li,blockquote,article,.prob')||host).textContent.length<4000?textOf(el.closest('p,li,blockquote,article,.prob')||host):'';
    const find=lookup(own);
    const used=new Set();let words='';
    try{words=reader(find,used)(math);}catch(e){if(!(e instanceof Skip))throw e;}
    const count=words.replace(/<[^>]+>/g,'').split(' ').length;
    if(count>60){words='';used.clear();}
    // one row per symbol, in reading order
    const rows=[],seen=new Set();
    let labels=false,quoted=false;
    math.querySelectorAll('mi,msub,msup,msubsup').forEach(n=>{
      if(n.closest('annotation'))return;
      const up=n.parentElement.closest('msub,msup,msubsup');
      if(up&&up.children[0].contains(n))return;                             // the whole symbol was handled already
      const b=base(n),[lo,hi]=scripts(n),w=txt(b),H=hi?txt(hi):'',L=lo?txt(lo):'';
      if(FN[w]||!w||tag(b)==='mo'||tag(b)==='mn')return;
      const hiName=H&&!isNum(hi)&&!/^(?:⊤|T|[-+\d].*)$/.test(H)?H:'';
      if(L||hiName)labels=true;
      for(const [k,html] of [[w+(L?'_'+L:'')+(hiName?'^'+hiName:''),'<var>'+esc(raw(b))+(L?'<sub>'+esc(L)+'</sub>':'')+(hiName?'<sup>'+esc(hiName)+'</sup>':'')+'</var>'],[w,'<var>'+esc(raw(b))+'</var>']]){
        if(k===w&&/[A-Za-z]{2}/.test(L+' '+hiName))break;                // y^dec is not y
        if(seen.has(k))break;seen.add(k);
        const m=find(k);if(m){if(!used.has(k))rows.push([html,m]);quoted=true;break;}
      }
    });
    const seenText=math.textContent;
    const signs=SIGNS.filter(([re])=>re.test(NS(seenText).replace(/[\u2061\s]/g,''))).slice(0,3).map(([,s,m])=>['<span class="sign">'+esc(s)+'</span>',m]);
    if(!words&&!rows.length&&!signs.length)return;
    const first=!scope.querySelector('.eqNote');
    const card=document.createElement('span');
    card.className='eqEasy';card.dataset.tex=el.dataset.tex;card.setAttribute('role','note');
    card.innerHTML='<span class="eqHead">In plain words'+(el.dataset.no?' · Equation '+esc(el.dataset.no):'')+'</span>'+
      (display?'':'<span class="eqBig"></span>')+
      (words?'<span class="eqSay">'+words.replace(/^(<b>)?([a-z])/,(m,b,c)=>(b||'')+c.toUpperCase())+'.</span>':'')+
      (rows.length||signs.length?'<span class="eqRows">'+[...rows.slice(0,7),...signs].map(([a,b])=>'<span class="eqKey">'+a+'</span><span>'+(a.includes('sign')?b:esc(b))+'</span>').join('')+'</span>':'')+
      (first&&(quoted||labels)?'<span class="eqNote">'+[quoted?'Symbol meanings are quoted from this source.':'',labels?'A small raised or lowered letter is usually a label, sometimes a power.':''].filter(Boolean).join(' ')+'</span>':'');
    if(display)el.after(card);
    else{card.querySelector('.eqBig').append(typeset(el.dataset.tex,false));host.append(card);}
  }
  function textOf(node){                         // text with each formula once, as LaTeX
    let o='';
    for(const c of node.childNodes){
      if(c.nodeType===3)o+=c.data;
      else if(c.nodeType!==1||c.classList.contains('eqEasy'))continue;
      else if(c.dataset?.tex!=null)o+='$'+c.dataset.tex+'$';
      else o+=textOf(c)+' ';
    }
    return o;
  }

  function scan(root){
    if(root.nodeType===3)return render(root);
    if(root.nodeType!==1||root.closest('.bookEq,.eqEasy,.katex,script,style'))return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(render);
  }
  if(window.katex){
    const observer=new MutationObserver(records=>{
      for(const r of records)for(const node of r.addedNodes)if(node.isConnected)scan(node);
    });
    const watch=()=>{
      for(const root of document.querySelectorAll('#deckStage,#scholar,#proof,#feed,#lightbox,.lb-cap')){
        observer.observe(root,{childList:true,subtree:true});
        scan(root);
      }
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch,{once:true});
    else watch();
  }
  /* true when the text holds a real equation, not only a symbol such as "x" or "n = 32" */
  const equation=s=>[...String(s||'').matchAll(pattern)].some(m=>{const t=inside(m[0]).replace(/\\tag\{[^}]*\}/g,'').replace(/[_^]\{[^{}]*\}/g,'');
    const k=t.search(/=|\\(?:leq?|geq?|approx|propto|coloneqq)(?![a-z])/);return k>0&&/[A-Za-z]/.test(t.slice(k+1).replace(/^\\[a-z]+/,'').replace(/\\(?:times|cdot|%|text|mathrm)/g,''));});
  return {equation,preserve,lessons,cut,flat,about,define,canonText};
})();
