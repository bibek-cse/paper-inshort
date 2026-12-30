"""Independent full-paper walkthroughs and two timed Short edits."""
import base64, json, os, re, subprocess, tempfile
from pathlib import Path
from urllib.parse import urlsplit, urljoin
import httpx
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
KINDS = ('full','education','teaser')
TARGET = dict(education=52, teaser=32)
FIRST = 'p-2410-10238'
LABEL = dict(training='Training',ablation='Ablation study',evaluation='Evaluation',robust='Robustness',hook='The question',abs='Overview',problem='Problem',gap='Research gap',
             idea='Core idea',like='Example',arch='Architecture',math='Method',why='Design',
             new='Novelty',table='Evaluation',chart='Results',result='Results',plot='Results',
             limit='Limitations',hidden='Limitations',end='Conclusion')
TONE = dict(idea='#b69bff',arch='#56b8ff',result='#4fdcaa',limit='#ff86bd',gap='#ffb44a',new='#cf8dff')
EDITS = dict(education=[0,1,6,7,13,17,18,19],teaser=[0,1,7,18,19])
def plan(r,kind):
    if kind not in TARGET:raise ValueError('Only Shorts use the timed app cut')
    rows={}
    for i,a,b,words in r['au_']['en']['l']:
        l=r['lines'][i]
        if not 0<=a<b or not words or l['k']=='table': continue
        text=l['en'].strip()
        if not text: continue
        k=l['k']
        if r['id']==FIRST:
            k={18:'limit',19:'end',20:'arch'}.get(i,k)
        n=len(text.split())
        if len(words)!=n:
            words=[a+(b-a)*j/n for j in range(n)]
        rows[i]=dict(i=i,k=k,text=text,start=max(0,a-.18),stop=b+.18,words=words)
    target=TARGET[kind]-2.12
    chosen=[]
    def duration(ids):
        return sum(rows[i]['stop']-rows[i]['start'] for i in ids)
    if r['id']==FIRST and all(i in rows for i in EDITS[kind]):
        chosen=EDITS[kind]
    else:
        groups=['hook','abs','idea','arch why math','result chart plot','limit hidden','end','gap problem','new']
        if kind=='teaser': groups=['hook','abs','idea','gap problem','limit hidden','like']
        def insert(i):
            if i not in chosen and duration(chosen+[i])<=target+2: chosen.append(i)
        for group in groups:
            match=[i for i,x in rows.items() if x['k'] in group.split()]
            if match:
                if 'result' in group:match.sort(key=lambda i:not bool(re.search(r'\d',rows[i]['text'])))
                insert(match[0])
        for i,x in rows.items():
            if kind=='teaser' and x['k'] not in 'hook abs problem gap idea like'.split():continue
            if duration(chosen)<target-2:insert(i)
        chosen.sort()
    if len(chosen)<2: raise ValueError('No usable timed narration')
    timeline=[]
    for i in chosen:
        x=rows[i].copy()
        if i and i-1 in rows and x["start"]<rows[i-1]["stop"]:x['start']=max(x['start'],(rows[i-1]['stop']+x['start'])/2)
        if i+1 in rows and x["stop"]>rows[i+1]["start"]:x['stop']=min(x['stop'],(rows[i+1]['start']+x['stop'])/2)
        x['at']=timeline[-1]['until'] if timeline else 0
        x['until']=x['at']+x['stop']-x['start']
        timeline.append(x)
    return timeline

def discover(r):
    """Look for a captioned architecture when the feed has no figure metadata."""
    if any(f.get('k')=='method' for f in r.get('figs') or []):return
    arxiv=r.get('arxiv','')
    if r.get('lic') not in ('CC BY 4.0','CC0','CC0 1.0') or not re.fullmatch(r'\d{4}\.\d{4,5}(v\d+)?',arxiv or ''):return
    from bs4 import BeautifulSoup
    url='https://arxiv.org/html/'+arxiv
    try:
        resp=httpx.get(url,timeout=12)
        resp.raise_for_status()
        dom=BeautifulSoup(resp.content,'html.parser')
        for f in dom.select('figure'):
            img,cap=f.find('img'),f.find('figcaption')
            if not img or not cap:continue
            text=cap.get_text(' ',strip=True)
            match=re.match(r'Fig(?:ure)?\.?\s*(\d+)',text,re.I)
            if not match or not re.search(r'architecture|proposed framework|overview of (our|the proposed)|model overview',text,re.I):continue
            r['figs']=(r.get('figs') or [])+[dict(k='method',n=match[1],s=[urljoin(url,img.get('src',''))])]
            break
    except httpx.HTTPError:pass

def result_table(r,line):
    # Keep original column labels. Do not infer merged columns or combine studies.
    for tab in r.get('tabs') or []:
        raw=tab.get('raw') or []
        if len(raw)<3:continue
        header=raw[0]
        if any(x.get('c',1)>1 for x in header):
            # Expand a single grouped header row only when the subheaders fully match.
            if sum(x.get('c',1) for x in header if x.get('c',1)>1)!=len(raw[1]):continue
            if any(x.get('c',1)==1 and x.get('r',1)!=2 for x in header):continue
            if any(cell.get('c',1)!=1 for cell in raw[1]):continue
            children=iter(raw[1])
            expanded=[]
            for cell in header:
                if cell.get('c',1)==1:expanded.append(cell)
                else:
                    for _ in range(cell['c']):expanded.append({'t':str(cell['t'])+' '+str(next(children)['t'])})
            raw=[expanded]+raw[2:]
        labels=[str(x.get('t','')) for x in raw[0]]
        if not 2<=len(labels)<=8 or not labels[0]:continue
        for j,col in enumerate(raw[0][1:],1):
            if col.get('c',1)!=1 or not labels[j] or len(labels[j])>50:continue
            if any(x.get('c',1)!=1 for x in raw[0][:j]):continue
            pairs=[]
            for row in raw[1:]:
                if len(row)<len(labels) or any(x.get('c',1)!=1 for x in row[:j+1]):continue
                value=str(row[j].get('t','')).strip()
                name=str(row[0].get('t','')).strip()
                if name and len(name)<=34 and re.fullmatch(r'\d*\.?(?:\d+)%?',value):
                    pairs.append([name,value])
            if len(pairs)<2:continue
            match=next((p for p in pairs if re.search(r'(?<![\d.])'+re.escape(p[1].rstrip('%'))+r'(?!\d)',line)),None)
            if match and '.' in match[1] and len(match[1])>=3 and re.search(r'[%A-Za-z]',labels[j]):
                return dict(label=labels[j],rows=[match]+[p for p in pairs if p!=match][:2],source=str(tab.get('lab',tab.get('n',''))))
    return None

def original(r,role="method"):
    # Never forward account credentials or arbitrary feed URLs to the browser.
    if r.get('lic') not in ('CC BY 4.0','CC0','CC0 1.0'):return None
    figures=r.get('figs') or []
    if r['id']==FIRST and role=='result':
        figures=[dict(k='result',n=9,s=['https://arxiv.org/html/2410.10238v4/multi-turn-dialog.png'])]
    for f in figures:
        if f.get('k')!=role:continue
        for url in f.get('s',[]):
            u=urlsplit(url)
            if u.scheme!='https' or u.netloc not in ('arxiv.org','ar5iv.labs.arxiv.org') or not u.path.endswith(('.png','.jpg','.jpeg')):continue
            try:
                with httpx.stream('GET',url,timeout=12) as resp:
                    resp.raise_for_status()
                    buf=bytearray()
                    for block in resp.iter_bytes():
                        buf.extend(block)
                        if len(buf)>12000000:raise ValueError('oversized figure')
                    if buf.startswith((b'\x89PNG',b'\xff\xd8')):
                        return ('data:image/'+('png' if buf[0]==137 else 'jpeg')+';base64,'+base64.b64encode(buf).decode(),f['n'])
            except (httpx.HTTPError,ValueError):continue

def run(*args):
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y',*map(str,args)],check=True)

def check(out,w,h,total):
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(out)]))['streams']
    if len(streams)!=2 or (streams[0]['width'],streams[0]['height'])!=(w,h) or streams[1]['codec_type']!='audio' or any(abs(float(x['duration'])-total)>.15 for x in streams):
        raise ValueError('Invalid export')

def documentary(r,out):
    """The full video: a moving camera over the original pages. See focus.py and cinema.py."""
    from technical import prepare
    from cinema import shoot
    film,sound=prepare(r,out)
    for s in film['shots']:
        if s['kind']=='card':print(f"--- {s['act'] or 'closing card'}");continue
        print(f"{s['start']:6.1f}s p{s['page']:<2} {s['kind']:8} {[round(v) for v in s['box']]} marks {[m['type'] for m in s['marks']]} {[(f['value'],f['label']) for f in s['facts']]} | {' '.join(w for w,_ in s['tokens'])[:90]}",flush=True)
    try:shoot(film,sound,out)
    finally:
        sound.unlink(missing_ok=True)
        Path(film['pdf_path']).unlink(missing_ok=True)
    check(out,1920,1080,film['total'])
    print('rendered',r['id'],'full',round(film['total'],1))
    return film['total']

def render(r,sound,kind,out,fig=None,example=None):
    from contextlib import ExitStack
    out=Path(out).resolve()
    out.parent.mkdir(exist_ok=True,parents=True)
    if kind=='full':return documentary(r,out)
    rows=plan(r,kind)
    for row in rows:
        if row['k']=='result':row['table']=result_table(r,row['text'])
    w,h=1080,1920
    tail=2.12
    total=rows[-1]['until']+tail
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        d=Path(tmp)
        pl=stack.enter_context(sync_playwright())
        browser=pl.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox'])
        stack.callback(browser.close)
        page=browser.new_page(viewport=dict(width=w,height=h))
        page.goto((ROOT/'paper_video/scene.html').as_uri())
        page.evaluate('o=>setup(o)',dict(name=r['name'],paper=r['id'],source=r.get('arxiv') or r.get('doi') or r.get('v'),kind=kind,fig=fig,example=example))
        page.evaluate('document.fonts.ready')
        frames=[]
        def snap(t,j,mode='normal'):
            page.evaluate('o=>scene(o)',dict(line=rows[j],label=LABEL.get(rows[j]['k'],rows[j]['k'].title()),mode=mode))
            fn='s%d.jpg'%len(frames)
            page.screenshot(path=str(d/fn),quality=95)
            frames.append((t,fn))
        for j,l in enumerate(rows):
            if l['at']>=total-4.8: break
            snap(l['at'],j)
            if j==0 and kind=='teaser':
                for n in (1,2):
                    if l['until']>n+.15:snap(n,j,str(3-n))
        snap(total-4.8,-1,'next')
        def playlist(name,items):
            with open(d/name,'w') as f:
                for (t,a),(e,_) in zip(items,items[1:]+[(total,None)]):
                    f.write(f"file '{a}'\nduration {e-t:.5f}\n")
                f.write("file '%s'\n"%items[-1][1])
        playlist('slides.txt',frames)
        audio=[]
        for j,l in enumerate(rows):
            length=l['stop']-l['start']
            audio.append(f"[0:a]atrim={l['start']}:{l['stop']},asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st={length-.065}:d=0.06[a{j}]")
        audio.append(''.join(f'[a{j}]' for j in range(len(rows)))+f'concat=n={len(rows)}:v=0:a=1,apad=pad_dur=2.12,aresample=48000[a]')
        run('-i',sound,'-filter_complex',';'.join(audio),'-map','[a]',d/'audio.wav')
        page.set_viewport_size(dict(width=w,height=300))
        page.evaluate('captions()')
        page.screenshot(path=str(d/'blank.png'),omit_background=True)
        caps=[(0,'blank.png')]
        for row in rows:
            for j,word in enumerate(row['words']):
                t=word-row['start']+row['at']-.04
                if t<=caps[-1][0] or t>=row['until']:continue
                page.evaluate('o=>caption(o)',dict(words=row['text'].split(),j=j,tone=TONE.get(row['k'],'#a9b6ff')))
                fn='c%d.png'%len(caps)
                page.screenshot(path=str(d/fn),omit_background=True)
                caps.append((t,fn))
        caps.append((total-tail,'blank.png'))
        playlist('words.txt',caps)
        streams=[]
        for path in ('slides.txt','words.txt'):
            streams.extend(['-threads',1,'-f','concat','-safe',0,'-i',d/path])
        filters=f"[0:v]fps=24,format=yuv420p[v];[1:v]fps=24,format=yuva420p[c];[v][c]overlay=0:1210[base];color=0xff966e:s={w}x8:r=24[bar];[base][bar]overlay=x='-W+W*t/{total}':y=H-8:shortest=1[out]"
        run(*streams,'-i',d/'audio.wav','-filter_complex_threads',2,'-filter_complex',filters,'-map','[out]','-map','2:a','-t',total,'-threads',4,'-c:v','libx264','-preset','veryfast','-crf',17,'-c:a','aac','-b:a','160k','-movflags','+faststart',out)
        check(out,w,h,total)
        print('rendered',r['id'],kind,round(total,1))
        return total
