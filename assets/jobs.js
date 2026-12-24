// Jobs are public. Matching, saves, read state and birth date stay on this device.
const Jobs = (() => {
  const read = (key, def) => { try { return JSON.parse(localStorage.getItem('jobs.'+key)) ?? def; } catch { return def; } };
  const put = (key, value) => { try { localStorage.setItem('jobs.'+key,JSON.stringify(value)); } catch {} };
  const html = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const link = s => /^https:\/\//i.test(s) ? html(s) : '#';
  const today = () => new Date().toLocaleDateString('sv-SE');
  const fmt = d => new Date(d+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
  const primary = /biometric|forensic|watermark|deep.?fake|anti.?spoof|face recognition|media integrity|generated (with|by) ai|synthetic media|document fraud/i;
  const related = /computer vision|signal processing|image processing|multimodal|audio|multimedia|video|machine learning|artificial intelligence|computer science|electronics|\b(ai|ece|cse|ml|dsp)\b/i;
  const groups=['Top picks','All','New','Saved','Dated','During PhD','After PhD','Tracked','Postdocs','Funding & internships','Faculty','West Bengal','Science','PSU','Diploma','Institutes','International','Industry','Sources'];
  let prefs=read('settings',{dob:'',keys:'biometric, deepfake, forensics, watermarking, computer vision',gate:'Prefer no GATE'});
  let saved=read('saved',{}), seen=new Set(read('seen',[])), data, active='Top picks',query='',region='',sort='Best match',ageOnly=false,container,limit=24;
  const box=()=>document.getElementById('jobsBoard');
  const siteMap=new Map();
  const native=window.PaperInShotNative?.toggleAlerts ? window.PaperInShotNative : null;
  const tracked=read('tracker',{});
  function saveJobs(){
    put('saved',saved);put('tracker',tracked);
    native?.alertOptions(JSON.stringify({keys:prefs.keys,gate:prefs.gate,saved:Object.keys(saved)}));
  }
  function fit(x,t,tags){
    const reasons=[];
    const post=!x.limits&&(/post.?doc/i.test(x.title)||/Ph\.?D\.? (?:degree in|required)/i.test(t));
    if(x.end)tags.push('Dated');
    if(tracked[x.url])tags.push('Tracked');
    if(post){
      tags.push('After PhD');
      if(prefs.stage!=='PhD awarded')reasons.push(prefs.award&&x.end&&x.end<prefs.award?'Closes before planned PhD award':'Verify PhD award requirement');
    }else if(/research attachment|research intern|visiting scholar|doctoral internship/i.test(t)){
      tags.push('During PhD');reasons.push('Check visiting student rules');
    }
    const fields=(prefs.fields||'').split(',').map(k=>k.trim().toLowerCase()).filter(k=>k.length>=2&&t.toLowerCase().includes(k));
    if(fields.length)reasons.push('Mentions '+fields.join(', '));
    if(x.gate==='GATE route'&&prefs.exam==='No valid score')reasons.push('GATE score needed');
    if(x.previousEnd)reasons.push('Previously due '+fmt(x.previousEnd));
    return {reasons,boost:(fields.length?14:0)+(tags.includes('During PhD')&&prefs.stage==='PhD in progress'?20:0)-(prefs.exam==='No valid score'&&x.gate==='GATE route'?40:0)};
  }
  function evidence(x,match){
    const rows=(x.checks||[]).map(c=>'<p><b>'+html(c.label)+'</b> · <a target="_blank" rel="noopener noreferrer" href="'+link(x.document||x.url)+(c.page?'#page='+Number(c.page):'')+'">'+html(c.via)+(c.page?' p. '+Number(c.page):'')+' ↗</a><br>'+html(c.text)+'</p>').join('');
    return '<div class="fitNote">'+html(match.reasons.join(' · '))+'</div><details><summary>Evidence & application status</summary><p>'+html(x.evidence||x.context||'Check the official notice for details.')+'</p>'+rows+'<p>First found '+fmt(x.first)+' · Last seen '+fmt(x.seen)+'. Verify eligibility at source.</p><label>Track application <select data-track="'+html(x.url)+'">'+opts(['Untracked','Shortlisted','Preparing','Applied','Interview','Offer','Closed'],tracked[x.url])+'</select></label></details>';
  }
  function age(x) {
    const dob=prefs.dob;
    if (!x.limit && !x.born) return {label:'Age unverified'};
    let label=x.born?'Born on or after '+fmt(x.born):'Max '+x.limit+(x.cutoff?' on '+fmt(x.cutoff):' · check cutoff');
    if (x.limits) label='M.E. ≤ '+x.limits[0]+' · postdoc ≤ '+x.limits[1]+' on '+fmt(x.cutoff);
    if (!dob || !(x.born || x.cutoff)) return {label};
    const years=x.cutoff ? Number(x.cutoff.slice(0,4))-Number(dob.slice(0,4))-(x.cutoff.slice(5)<dob.slice(5)?1:0) : null;
    const over=x.born ? dob<x.born : years>x.limit;
    if(x.limits&&years>x.limits[0]&&!over)return {label:label+' · age '+years+' · check M.E. relaxation'};
    return {label:label+(years===null?'':' · age '+years)+(over?' · check relaxation':' · within listed limit'),over};
  }
  function rank(x) {
    const s=siteMap.get(x.org)||{}, t=[x.title,x.context,x.evidence].join(' '), all=x.org+' '+s.region+' '+t;
    const tags=[s.group], a=age(x);
    const post=/post[- ]?doc/i.test(t), fund=/scholarship|research attachment|internship|research intern|visiting (?:research|scholar)|fellowship|stipend/i.test(t);
    if(post)tags.push('Postdocs');
    if(fund)tags.push('Funding & internships');
    if(/professor|faculty|lecturer/i.test(t))tags.push('Faculty');
    if(/technician|diploma|apprentice|polytechnic|junior engineer/i.test(t))tags.push('Diploma');
    if(/durgapur|iiest|kalyani|kharagpur|kolkata|west bengal|shibpur/i.test(all))tags.push('West Bengal');
    const key=prefs.keys.split(',').map(k=>k.trim().toLowerCase()).find(k=>k && all.toLowerCase().includes(k));
    let score=(primary.test(t)?100:0)+(related.test(t)?24:0)+(key?45:0)+(post?25:0)+(fund?17:0);
    if(/Japan|Norway|Malaysia|Singapore/.test(s.region))score+=18;
    if(/^(IIT (Bombay|Delhi|Kanpur|Kharagpur|Madras|Guwahati|Roorkee)|Dolby|TCS|DRDO|ISRO|IDRBT|RBI|NIC|HCL|BEL|A\*STAR|JSPS)/.test(x.org))score+=22;
    if(tags.includes('West Bengal'))score+=32;
    if(['Science','PSU'].includes(s.group))score+=12;
    if(tags.includes('Diploma'))score+=12;
    if(s.state!=='Read')score-=15;
    if(x.end)score+=12;
    if(prefs.gate==='Prefer no GATE')score+=x.gate==='GATE route'?-25:x.gate==='No GATE'?14:0;
    const match=fit(x,t,tags);score+=match.boost;
    if(a.over)score-=90;
    if(!seen.has(x.url))tags.push('New');
    if(saved[x.url])tags.push('Saved');
    return {x,s,all,t,tags,score,a,key,match};
  }
  function list() {
    const keys=query.toLowerCase().trim().split(/\s+/);
    const archive=['Saved','Tracked'].includes(active);
    const entries=archive?[...data.items,...Object.values(saved).filter(x=>x?.url&&!data.items.some(r=>r.url===x.url))]:data.items;
    const found=entries.map(rank).filter(({x,s,all,tags,score,a})=>
      (archive||!x.end||x.end>=today()) && (!region||s.region===region) && keys.every(k=>all.toLowerCase().includes(k)) &&
      (archive||!ageOnly||!a.over) && (active==='Top picks'?score>=32:active==='All'||tags.includes(active)) &&
      (archive||((prefs.gate!=='No GATE stated'||x.gate==='No GATE') && (prefs.gate!=='Hide GATE routes'||x.gate!=='GATE route'))));
    return found.sort((a,b)=>(sort==='Deadline'?(a.x.end||'9999').localeCompare(b.x.end||'9999'):sort==='Newest'?b.x.first.localeCompare(a.x.first):0)||b.score-a.score||a.x.org.localeCompare(b.x.org));
  }
  function badge() {
    const b=document.getElementById('jobCount');
    if(!data||!b)return;
    const n=data.items.map(rank).filter(r=>r.score>=32&&r.tags.includes('New')&&(!r.x.end||r.x.end>=today())&&!r.a.over&&(prefs.gate!=='No GATE stated'||r.x.gate==='No GATE')&&(prefs.gate!=='Hide GATE routes'||r.x.gate!=='GATE route')).length;
    const dock=document.querySelector('#dock [data-go=jobs]');
    if(dock){dock.dataset.new=n?'yes':'no';dock.setAttribute('aria-label','Jobs, '+n+' unread matches');}
    b.hidden=!n;b.textContent=n>99?'99+':n;b.title=n+' unread matches';
  }
  function paint() {
    const root=box(); if(!root||!data)return;
    const at=q=>root.querySelector(q);
    at('.jfilters').innerHTML=groups.map(g=>`<button aria-pressed="${active===g}" data-kind="${g}">${g}</button>`).join('');
    const sites=active==='Sources';
    const rows=sites?data.sites.filter(s=>(!region||region===s.region)&&[s.org,s.group,s.region,s.state].join(' ').toLowerCase().includes(query.toLowerCase())):list();
    at('.jnum').textContent=rows.length+(sites?' sources':' leads');
    at('#jread').hidden=sites;
    at('#jsort').hidden=sites;
    const portals=data.sites.filter(s=>!sites&&(!region||s.region===region)&&
      (query?s.org.toLowerCase().includes(query.toLowerCase()):active===s.group||(active==='Postdocs'&&s.org.endsWith('postdocs'))||
      (active==='Diploma'&&/WBPSC|WB polytechnics|technical education|Copper|ECIL|ISRO|BEL/.test(s.org))));
    at('.jquick').replaceChildren();
    if(portals.length){
      at('.jquick').innerHTML=portals.slice(0,7).map(s=>'<a href="'+link(s.url)+'" target="_blank" rel="noopener noreferrer">'+html(s.org)+' ↗</a>').join('');
    }
    at('.jrows').innerHTML=rows.slice(0,limit).map(r=>{
      if(sites)return `<a class="jsite" target="_blank" rel="noopener noreferrer" href="${link(r.url)}"><strong>${html(r.org)} ↗</strong><span>${html(r.region)} · ${html(r.group)}</span><small>${r.state==='Read'?r.count+' leads':'Check manually · '+html(r.state)}</small></a>`;
      const {x,s,tags,a,key,t}=r;
      const fresh=tags.includes('New'), keep=tags.includes('Saved'), old=s.state!=='Read';
      return `<article><div class="jorg">${fresh?'<i title="Unread"></i>':''}${html(x.org)} · ${html(s.region)}
       <button data-save="${html(x.url)}" aria-pressed="${keep}">${keep?'★ Saved':'☆ Save'}</button></div>
       <h3>${html(x.title)}</h3><div class="jtags">${[key||t.match(primary)?.[0]||t.match(related)?.[0],...tags.filter(v=>!['New','Saved'].includes(v)),x.gate==='Unknown'?'GATE unverified':x.gate].filter(Boolean).slice(0,6).map(v=>'<span>'+html(v)+'</span>').join('')}</div>
       ${evidence(x,r.match)}
       <small class="${a.over?'jwarn':''}">${html(a.label)}${old?' · Last seen '+fmt(x.seen):''}</small>
       <footer><span>${x.end?(x.context.includes('Walk-in interview')?'Interview ':'Closing date ')+fmt(x.end):'Verify dates'}</span>
       <a href="${link(x.url)}" target="_blank" rel="noopener noreferrer" data-notice>View notice ↗</a></footer></article>`;
    }).join('')||'<p>No matching leads. Try All, clear filters or check Sources for notices published outside the feed.</p>';
    at('#jmore').hidden=rows.length<=limit;
  }
  const opts=(arr,val)=>arr.map(x=>'<option '+(x===val?'selected':'')+'>'+html(x)+'</option>').join('');
  function show(feed) {
    container=feed;
    if(box())return;
    feed.scrollTop=0;
    if(!data){feed.innerHTML='<div class="loader">Checking job feed…</div>'; refresh(); return;}
    feed.innerHTML=`<section id="jobsBoard">
      <div class="jhead"><h2>Opportunities</h2><button id="jsetup">My filters</button></div>
      <div class="jhealth"></div>
      <div id="jsettings" hidden>
        <label>Date of birth · stored only on this device<input type="date" id="jdob" max="${today()}" value="${html(prefs.dob)}"></label>
        <label>Doctoral status<select id="jstage">${opts(['PhD in progress','Thesis submitted','PhD awarded','Other'],prefs.stage)}</select></label>
        <label>Expected PhD award<input type="date" id="jaward" value="${html(prefs.award)}"></label>
        <label>Degree fields · comma separated<input id="jfields" value="${html(prefs.fields??'ECE, electronics, computer science, CSE, diploma')}"></label>
        <label>GATE status<select id="jexam">${opts(['Unspecified','No valid score','Valid score'],prefs.exam)}</select></label>
        <label>Priority keywords · comma separated<input id="jkeys" value="${html(prefs.keys)}"></label>
        <label>GATE<select id="jgate">${opts(['Prefer no GATE','Hide GATE routes','No GATE stated','Show all'],prefs.gate)}</select></label>
        <label><input type="checkbox" id="jage" ${ageOnly?'checked':''}> Hide above listed age limit</label>
        <p>Only explicit cutoffs are compared. Check relaxations, required degree, PhD award date and employment terms in each notice. Unknown GATE requirements do not mean exempt.</p>
        <button id="japply">Apply filters</button>
        <button id="jalerts">Job alerts</button><p id="jmessage"></p></div>
      <div class="jsearch"><input type="search" placeholder="Search jobs, labs, skills…" aria-label="Search jobs" value="${html(query)}"><select id="jregion" aria-label="Region"><option value="">All regions</option>${opts([...new Set(data.sites.map(s=>s.region))].sort(),region)}</select></div>
      <div class="jfilters"></div><div class="jline"><b class="jnum"></b><select aria-label="Sort" id="jsort">${opts(['Best match','Deadline','Newest'],sort)}</select><button id="jread">Mark read</button></div>
      <div class="jquick"></div><div class="jrows"></div><button id="jmore">Show more</button></section>`;
    const root=box(), at=q=>root.querySelector(q), reset=()=>{limit=24;paint();};
    const message=at('#jmessage');
    const describe=()=>{
      if(native){
        const on=native.alertsEnabled();
        at('#jalerts').textContent=on?'Turn off alerts':'Enable alerts';
        message.textContent=on?'Android background alerts on · keyword and GATE matches, plus saved deadlines at 7, 3 and 1 days.':'Android alerts off. Allow notifications to receive updates while closed.';
        return;
      }
      message.textContent=read('alerts',false)?'Alerts on while the app is open.':'Alerts off. The Jobs badge works in every browser.';};
    window.onJobPermission=describe;
    describe();
    at('#jalerts').onclick=async()=>{
      if(native){saveJobs();native.toggleAlerts(!native.alertsEnabled());return;}
      if(read('alerts',false)){put('alerts',false);describe();return;}
      try{
        if(!('Notification' in window)||!navigator.serviceWorker?.controller)throw Error();
        if(await Notification.requestPermission()!=='granted')throw Error();
        put('alerts',true);describe();
      }catch{message.textContent='Notifications unavailable or blocked here. Check the Jobs badge for updates.';}
    };
    at('#jsetup').onclick=()=>at('#jsettings').hidden=!at('#jsettings').hidden;
    at('#japply').onclick=()=>{
      prefs={stage:at('#jstage').value,award:at('#jaward').value,fields:at('#jfields').value,exam:at('#jexam').value,dob:at('#jdob').value,keys:at('#jkeys').value,gate:at('#jgate').value};
      put('settings',prefs);saveJobs();ageOnly=at('#jage').checked;put('age',ageOnly);at('#jsettings').hidden=true;reset();badge();
    };
    at('.jsearch input').oninput=e=>{query=e.target.value;reset();};
    at('#jregion').onchange=e=>{region=e.target.value;reset();};
    at('#jsort').onchange=e=>{sort=e.target.value;reset();};
    at('#jmore').onclick=()=>{limit+=30;paint();};
    at('#jread').onclick=()=>{list().forEach(r=>seen.add(r.x.url));put('seen',[...seen].slice(-4000));paint();badge();};
    root.onchange=e=>{
      const url=e.target.dataset.track;
      if(!url)return;
      if(e.target.value==='Untracked')delete tracked[url];
      else{tracked[url]=e.target.value;saved[url]=data.items.find(x=>x.url===url)||saved[url];}
      saveJobs();paint();
    };
    root.onclick=e=>{
      const b=e.target.closest('button,a');if(!b)return;
      if(b.dataset.kind){active=b.dataset.kind;reset();}
      if(b.dataset.save){const u=b.dataset.save;if(saved[u]){if(tracked[u]&&!confirm('Remove saved lead and application status?'))return;delete saved[u];delete tracked[u];}else saved[u]=data.items.find(x=>x.url===u);saveJobs();paint();}
      if(b.hasAttribute('data-notice')){seen.add(b.getAttribute('href'));put('seen',[...seen].slice(-4000));badge();setTimeout(paint,200);}
    };
    health();paint();
  }
  function health() {
    if(!box())return;
    const when=new Date(data.updated), n=data.sites.filter(s=>s.state==='Read').length;
    box().querySelector('.jhealth').innerHTML=`<button data-kind="Sources">${n}/${data.sites.length} pages read ↗</button> · ${when.toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}${Date.now()-when>864e5?' · Stale feed':''}<br>Verify eligibility in the notice.`;
  }
  let loading;
  function refresh() {
    if(loading)return loading;
    // Actions commits may precede a Pages rebuild. Prefer the newest available copy.
    const get=url=>fetch(url,{cache:'no-cache',signal:window.AbortSignal?.timeout?.(10000)}).then(r=>r.json());
    const urls=['data/jobs.json'];
    if(location.hostname==='bibek-cse.github.io')urls.push('https://raw.githubusercontent.com/bibek-cse/paper-inshort/main/data/jobs.json');
    loading=Promise.allSettled(urls.map(get)).then(results=>{
      const d=results.map(r=>r.value).filter(d=>d?.updated && d?.sites?.length && Array.isArray(d.items)).sort((a,b)=>b.updated.localeCompare(a.updated))[0];
      if(!d||!Array.isArray(d.items)||!d.sites?.length)throw Error();
      if(data && data.updated>d.updated)return;
      const previous=new Set(read('known',[]));
      data=d;data.sites.forEach(s=>siteMap.set(s.org,s));badge();
      const matches=data.items.map(rank).filter(r=>r.score>=32&&!r.a.over&&(!r.x.end||r.x.end>=today())&&
        !seen.has(r.x.url)&&!previous.has(r.x.url)&&(prefs.gate!=='No GATE stated'||r.x.gate==='No GATE')&&
        (prefs.gate!=='Hide GATE routes'||r.x.gate!=='GATE route'));
      if(!native&&previous.size&&matches.length&&read('alerts',false)&&window.Notification?.permission==='granted'){
        navigator.serviceWorker?.getRegistration().then(reg=>reg?.showNotification('PaperInShot Jobs',{
          body:matches.length+' new research and career matches',tag:'pis-jobs',data:{tab:'jobs'}
        })).catch(()=>{});
      }
      for(const x of data.items)if(saved[x.url])saved[x.url]=x;
      saveJobs();
      put('known',[...new Set([...previous,...data.items.map(x=>x.url)])].slice(-4000));
      if(document.body.classList.contains('jobs-mode')&&container){if(!box())show(container);else{health();paint();}}
    }).catch(()=>{
      if(!document.body.classList.contains('jobs-mode'))return;
      if(box())box().querySelector('.jhealth').textContent='Offline · showing the last available feed';
      else if(container)container.innerHTML='<div class="empty">Job feed unavailable. Tap refresh to retry.</div>';
    }).finally(()=>loading=null);
    return loading;
  }
  function start(){
    window.addEventListener('job-permission',()=>{if(box())window.onJobPermission?.();});
    ageOnly=read('age',false);refresh();
    setInterval(()=>{if(!document.hidden)refresh();},1800000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  }
  return {start,show,refresh};
})();
