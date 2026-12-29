"""Verify the PDF and locate its original method figure, including vector graphics."""
import base64, re, json
from pathlib import Path
import fitz, httpx

class Hold(ValueError):
    pass

def norm(s):
    return re.sub('[^a-z0-9]','',s.lower())

def pdf_source(r):
    key=r.get('arxiv') or ''
    if not re.fullmatch(r'\d{4}\.\d{4,5}(v\d+)?',key):raise Hold('No supported paper PDF')
    if key=='2410.10238':key+='v4'
    return 'https://arxiv.org/pdf/'+key

def document(r,local=None):
    if r.get('lic') not in ('CC BY 4.0','CC0','CC0 1.0'):
        raise Hold('Figure reuse permission requires review')
    if local:
        data=Path(local).read_bytes()
    else:
        with httpx.stream('GET',pdf_source(r),timeout=45) as response:
            response.raise_for_status()
            data=bytearray()
            for part in response.iter_bytes():
                data.extend(part)
                if len(data)>60_000_000:raise Hold('PDF exceeds processing capacity')
    doc=fitz.open(stream=bytes(data),filetype='pdf')
    if not 2<=len(doc)<=150:raise Hold('Review document length')
    paper=norm(doc[0].get_text())
    if not norm(r['t']) or norm(r['t']) not in paper:
        raise Hold('PDF title does not match app record')
    return doc

def pages(doc):
    result=[]
    for p in doc:
        text=' '.join(b[4].strip() for b in p.get_text('blocks') if b[6]==0)
        text=re.sub(r'(?<=[a-z])-\s*\n(?=[a-z])','',text)
        result.append(' '.join(text.split()))
    return result

def image(p,box):
    pix=p.get_pixmap(matrix=fitz.Matrix(3,3),clip=box,alpha=False)
    return 'data:image/png;base64,'+base64.b64encode(pix.tobytes('png')).decode()

def architecture(doc,r):
    hits=[]
    for p in doc:
        for b in p.get_text('blocks'):
            cap=' '.join(b[4].split())
            m=re.match(r'Fig(?:ure)?\.?\s*(\d+)(?:\s*[.:|–—-]\s*|\s+)(.+)',cap,re.I)
            if not m:continue
            lead=m[2][:205]
            if not re.search(r'architecture|overview|pipeline|framework|model structure|system design',lead,re.I):continue
            if re.search(r'comparison|prior work|existing methods|dataset|data generation|baseline architecture',lead,re.I):continue
            score=5*bool(norm(r['name']) and norm(r['name']) in norm(lead))+3*bool(re.search(r'architecture|our |proposed',lead,re.I))
            for candidate in r.get('figs') or []:
                hint=norm(candidate.get('c') or '')[:55]
                if candidate.get('k')=='method' and str(candidate.get('n'))==m[1] and len(hint)>=24 and hint in norm(cap):
                    score+=7
            if score<3:continue
            hits.append((score,p.number,int(m[1]),b[:4],cap))
    for _,idx,num,rect,cap in sorted(hits,key=lambda x:(-x[0],x[1])):
        p=doc[idx];x0,y,x1,_=rect
        if x1-x0 < .57*p.rect.width:
            x0,x1=(24,p.rect.width/2) if x0<p.rect.width*.48 else (p.rect.width/2,p.rect.width-24)
        else:x0,x1=24,p.rect.width-24
        above=[b[3] for b in p.get_text('blocks') if b[6]==0 and b[3]<y and b[2]>x0+5 and b[0]<x1-5 and len(b[4])>250 and b[4].count('\n')>=4]
        top=max([p.rect.height*.048]+above)
        region=fitz.Rect(x0,top,x1,y-2)
        ink=[fitz.Rect(z['bbox']) for z in p.get_image_info()]
        ink.extend(d['rect'] for d in p.get_drawings())
        if region.height<78 or not any(region.intersects(z) and z.width>15 and z.height>10 for z in ink):continue
        if region.height>p.rect.height*.77:continue
        return dict(src=image(p,region),page=idx+1,number=num,caption=cap)
    raise Hold('No verified architecture crop in original PDF')

def app_context(r):
    data=Path(__file__).resolve().parents[1]/'data'
    merged=dict(r)
    for filename in ('feed.json','live.json','cse.json'):
        file=data/filename
        if not file.exists():continue
        payload=json.loads(file.read_text())
        items=payload.get('items',[]) if isinstance(payload,dict) else payload
        if not isinstance(items,list):continue
        for item in items:
            if not isinstance(item,dict):continue
            same_id=r.get('arxiv') and r['arxiv']==item.get('arxiv')
            if not same_id and norm(item.get('title') or '')!=norm(r['t']):continue
            for key in ('slides','inshort','abstract'):
                if item.get(key) and not merged.get(key):merged[key]=item[key]
    return {k:merged[k] for k in ('t','name','abstract','lines','eqs','checks','tabs','chart','figs','slides','inshort') if merged.get(k)}
