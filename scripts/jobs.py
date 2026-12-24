"""Read public career notices. Keep undocumented deadlines and eligibility unknown."""
import subprocess
import concurrent.futures, datetime as dt, json, re
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from bs4 import BeautifulSoup
from dateutil.parser import parse
import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/jobs.json'
NOW = dt.datetime.now(dt.timezone.utc)
TODAY = NOW.date()
def sources():
    for line in (ROOT/'scripts/job_sources.txt').read_text().splitlines():
        if not line or line.startswith('#'): continue
        if line.startswith('['):
            group, region = line[1:-1].split('|')
            continue
        name, url = line.rsplit(' ', 1)
        yield dict(org=name, group=group, region=region, url='https://'+url)

def clean(s):
    return ' '.join(s.split())

def download(url):
    with requests.get(url,timeout=(6,15),stream=True,headers={'User-Agent':'PaperInShot-Jobs/1.0 (+https://github.com/bibek-cse/paper-inshort)'}) as r:
        r.raise_for_status()
        data=bytearray()
        for part in r.iter_content(65536):
            data.extend(part)
            if len(data)>12_000_000: raise ValueError('large response')
        return bytes(data),r.url

DATE=r'(?:20\d\d[-/]\d\d?[-/]\d\d?|\d{1,2}(?:st|nd|rd|th)?[ ./,-]+(?:[a-z]{3,9}|\d\d?)[ ./,-]+20\d\d|[a-z]{3,9}\s+\d\d?(?:st|nd|rd|th)?[,]?\s*20\d\d)'
def dates(t):
    for s in re.findall(r'\b'+DATE+r'\b',t,re.I):
        try: yield parse(s,dayfirst=not s.startswith('20')).date().isoformat()
        except (ValueError,OverflowError): pass

def details(t,org):
    closing=re.search(r'(?:deadline|apply (?:before|by)|last date|closing date|closes on|applications? close)[^.;]{0,46}?('+DATE+r')',t,re.I)
    ds=list(dates(t))
    end=next(dates(closing[1]),'') if closing else ''
    if not end and ds and (org=='NTNU' or (org in ('POWERGRID','ISRO','HCL · Hindustan Copper') and len(ds)>=2)): end=ds[-1]
    if org=='IIT Hyderabad' and ds and 'rolling' not in t.lower(): end=ds[0]
    age=re.search(r'(?:maximum age|upper age(?: limit)?|age limit|not above|not exceeding)\D{0,15}(\d\d)\s*(?:years|yrs)\b',t,re.I)
    cutoff=re.search(r'(?:as (?:on|of)|reckoned on)\s*[:\-]?\s*('+DATE+')',t,re.I)
    born=re.search(r'born (?:on or )?after\s*('+DATE+')',t,re.I)
    if cutoff and (not age or abs(cutoff.start()-age.start())>150):cutoff=None
    gate='Unknown'
    if re.search(r'\bGATE\b',t):
        gate='Check GATE'
        if re.search(r'without GATE|GATE (?:is )?(?:optional|not (?:required|mandatory|compulsory))',t,re.I): gate='No GATE'
        elif re.search(r'through GATE|valid GATE|GATE (?:is )?(?:required|mandatory|compulsory)',t,re.I): gate='GATE route'
    return dict(end=end,gate=gate,limit=int(age[1]) if age else None,
                cutoff=next(dates(cutoff[1]),'') if cutoff else '',
                born=next(dates(born[1]),'') if born and 'on or' in born[0].lower() else '')

DOMAIN=r'biometric|deep.?fake|forensic|watermark|computer vision|image processing|multimedia|signal processing|face recognition|spoof|content authenticity|generat\w* (?:with|by) ai|synthetic media|document fraud|multimodal|machine learning|artificial intelligence|deep learning|computer science|electronics|electronic engineering|\b(?:ECE|CSE|AI|ML|DSP)\b'
ROLES=r'post[ -]?doc|research(?:er| attachment| fellow| intern| engineer| scientist| associate| assistant| scholar| officer)|professor|faculty (?:position|recruitment)|scientist|lecturer|polytechnic|fellowship|scholarship|internship|visiting scholar|technical (?:officer|assistant)|(?:trainee|project|junior|graduate|assistant|probationary|diploma) engineer|engineer trainee|technician|diploma|instructor|scientific (?:assistant|officer)|\bJRF\b|project associate|apprentice'
NOISE=r'result|short.?list|selected candidate|selection list|answer key|cut.off marks|admit card|roll no|merit list|interview (?:schedule|call|letter)|provisionally|cancell|document verification|syllabus|ineligible|archive|minutes of|tender|recruitment rules|guidelines for|annual report|seniority|fee structure|waiting list|list of (?:eligible|candidate|applicant)|final list|scores? of|written test held|postpon|award ceremony|exam schedule|screening test|objection|status of application'
def match(pattern,t):
    return bool(re.search(pattern,t,re.I))

def candidate(src,title,context,link):
    title=clean(title).replace('(jobbnorge.no)','').strip()
    if match(r'one.stop solution|^scholarships and fellowships$|^professor in charge|^faculty recruitment$|^apprenticeship opportunities$',title):return
    if src['org']=='NESAC' and '/2026/12/' in link and 'psc-rs-jrf' in link:return
    if not title or not link.startswith('https://') or len(link)>650: return
    t=clean(context)[:620] if title in clean(context) else title
    if len(title)<17 or match(r'^(?:click here|details|view|apply|download|advertisement|notification)\b.{0,18}$',title):
        title=t
    if match(r'^/|^is the |(?:^|\s)(?:admission|examinations?|semester|professor in charge|guidelines|marks|waitlist|dnb|partner universities|our .*office|form for|doctoral researcher in|phd student|selection process|ph\.?d\.? programme|faq|scheme 2025|research experience)\b',title):return
    if match(r'forms\.gle|docs\.google\.com/forms',link):return
    if match(r'scholars. portal|notification for admission|examination|for the external|curriculum|course|post graduate diploma|constitution of|degree programme|medical|hospital|regular executive cadre|walk-in.*(?:202[0-5])|corrigendum|selection outcome|doctoral programme',title):return
    month=re.search(r'/(\d{4})/(\d{2})/',link)
    if month and (int(month[1])*12+int(month[2]) < TODAY.year*12+TODAY.month-2):return
    if src['group']=='West Bengal' and not match(r'recruit|vacanc|appointment|professor|lecturer|instructor|engagement|invited|job opening|walk.in|advertisement|fellowship',t):return
    if not match('rolling',t):
        recent=[int(y) for y in re.findall(r'(?<!\d)(20[12]\d)(?!\d)',t+' '+urlsplit(link).path)]
        if recent and max(recent)<TODAY.year and TODAY.month>3:return
    if len(title)<16 or match(NOISE,title):return
    if not match(ROLES,title) and not (src['group']=='West Bengal' and match('engineering college|government college|technical education',title)):return
    if match(r'^(?:research (?:areas|program|publication)|faculty directory|faculty profile|our |about |how to |meet |more |explore |view all |list of |search |student life|former |alumni|eligibility|current openings|ph\.?d\.? (?:candidate|position|admission))',title):return
    if match(r'civil eng|mechanical eng|chemistry|mathematics|nurs(?:e|ing)|medical officer|physics|philosophy|ecology|oncology|biology|astronomy|quantum|geology|neuroscience|language teacher|climate|pharma|botany|zoology|sociology|agricultur|healthcare|clinical|veterinary|forest science|accountant|finance officer',title) and not match(DOMAIN,title):return
    if src['group'] in ('Industry','International') and not match(DOMAIN,t) and not match(r'research (?:intern|scientist|engineer)|post.?doctoral fellowship|scholarship|research fellowship|research attachment|researcher.*(?:vision|audio|security)',title):return
    if src['group']=='Institutes' and not match(DOMAIN,t) and not match(r'post.?doc|professor|faculty|technical assistant|research associate|research fellow',title):return
    info=details(t,src['org'])
    if info['end'] and info['end']<TODAY.isoformat():return
    ds=list(dates(t))
    if not info['end'] and ds and max(ds)<(TODAY-dt.timedelta(days=90)).isoformat():return
    return dict(org=src['org'],title=title[:230],url=link,context=t[:460] if t!=title else '',**info)

def entries(src,raw,url):
    if raw.lstrip().startswith(b'{'):
        for j in json.loads(raw)['jobs']:
            yield j['title'], j['title']+' · '+str(j.get('location','') if isinstance(j.get('location'),str) else (j.get('location') or {}).get('name','')),j.get('absolute_url') or j.get('jobUrl','')
        return
    soup=BeautifulSoup(raw,'html.parser')
    if not soup.select_one('a[href]') or match('captcha|just a moment|access denied|request rejected|redirecting|you are being redirected',soup.title.get_text() if soup.title else ''):
        raise ValueError('no readable page')
    for x in soup.select('nav,footer,script,style,header'): x.decompose()
    if src['org']=='ISRO':
        for row in soup.select('div.list'):
            # Older ISRO pages nest later entries under the first.
            cells=row.find_all('div',recursive=False)
            for i in range(0,len(cells)-5,6):
                chunk=cells[i:i+6]
                t=clean(' '.join(c.get_text(' ',strip=True) for c in chunk))
                a=chunk[-1].select_one('a[href]')
                if a and list(dates(t)):yield clean(chunk[1].get_text(' ',strip=True)),t,urljoin(url,a['href'])
        return
    for a in soup.select('a[href]'):
        href=a['href'].strip()
        if not href or href.startswith(('#','javascript:','mailto:')):continue
        link=urljoin(url,href)
        if link==url:continue
        title=clean(a.get_text(' ',strip=True))
        row=a.find_parent('tr') or a.find_parent('li') or a.find_parent('p')
        t=clean(row.get_text(' ',strip=True)) if row else title
        if len(t)>650 or (row and len(row.select('a'))>6): t=title
        if src['org']=='IIT Delhi' and 'ipdf_' in href.lower():
            title='Institute Postdoctoral Fellowship · '+href.split('/')[-1].replace('_',' ')
            t=title
        if not title:continue
        yield title,t,link
    if src['org'].endswith('postdocs') or src['org']=='IIT Guwahati':
        if match(r'post[ -]?doc|IPDF',soup.get_text(' ',strip=True)):
            yield 'Institute postdoctoral opportunities · programme page', '', url
    if src['org'] in ('JSPS','Humboldt','MSCA','OIST','A*STAR','TCS Research','SIPGA','IIT Kanpur'):
        title=clean(soup.title.get_text()) if soup.title else ''
        if src['org']=='IIT Kanpur' and 'Assistant Professor' in soup.get_text():title='Assistant Professor · Rolling advertisement'
        if src['org']=='A*STAR':title='Research attachment programme · ARAP for overseas PhD students'
        yield title,title,url

def scan(src,fetch):
    try:
        raw,url=fetch(src['url'])
        hits={}
        for title,t,link in entries(src,raw,url):
            hit=candidate(src,title,t,link)
            if hit: hits.setdefault(link,hit)
        src['state']='Read'
        return list(hits.values())
    except requests.HTTPError as e:src['state']='HTTP '+str(e.response.status_code)
    except Exception as e:src['state']='Check manually'
    return []

def notice_pages(raw):
    """Keep page boundaries. Limit OCR cost for scanned notices."""
    result=subprocess.run(['pdftotext','-l','20','-','-'],timeout=12,input=raw,
        stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True)
    pages=result.stdout.decode('utf8','replace').split('\f')
    if pages and not pages[-1].strip():pages.pop()
    for n,page in enumerate(pages[:20],1):
        text=clean(page)
        if len(text)<60 and n<=3:
            try:
                image=subprocess.run(['pdftoppm','-f',str(n),'-singlefile','-scale-to','1700','-gray','-'],
                    input=raw,capture_output=True,check=True,timeout=8)
                ocr=subprocess.run(['tesseract','stdin','stdout','-l','eng'],input=image.stdout,
                    capture_output=True,check=True,timeout=12)
                text=clean(ocr.stdout.decode('utf8','replace'))
                yield n,text,'OCR'
                continue
            except (OSError,subprocess.SubprocessError):pass
        if text:yield n,text,'PDF'

def facts(row,pages):
    snippets={}
    patterns={
      'Deadline':r'closing date|last date|application deadline|apply by|deadline for applications',
      'Age':r'age limit|maximum age|upper age|not above \d+ years|born on or after',
      'GATE':r'\bGATE\b',
      'Degree':r'Ph\.?\s?D\.? (?:degree|required|in)|doctoral degree|master.s degree|M\.?Tech\.?[/ ]|diploma in electronics|B\.?Tech\.?[/ ]',
      'Term':r'fixed.term|permanent position|contractual|tenure of|duration: permanent',
      'Pay':r'stipend|pay scale|remuneration|salary range|pay level',
      'Fee':r'application fee|examination fee'}
    info=[]
    for n,t,via in pages:
        if not t:continue
        info.append(details(t,'notice'))
        for k,pat in patterns.items():
            if k in snippets:continue
            m=re.search(pat,t,0 if k=='GATE' else re.I)
            if m:snippets[k]=dict(label=k,page=n,via=via,text=t[max(0,m.start()-36):m.end()+116])
    if not info:return
    row['checks']=list(snippets.values())
    for key in ['end','limit','gate','born','cutoff']:
        choices={d[key] for d in info if d[key] and d[key]!='Unknown'}
        if len(choices)==1 and row.get(key) in (None,'','Unknown'):
            row[key]=choices.pop()
    if not row.get('evidence'):
        row['evidence']=' … '.join(x['text'] for x in snippets.values() if x['label'] in ('Degree','Age','Term'))[:380]

def enrich(row,fetch,hosts):
    url=row['url']
    host=urlsplit(url).hostname
    norway=re.match(r'https://www\.jobbnorge\.no/en/available-jobs/job/(\d+)/',url)
    if norway:
        url='https://www.jobbnorge.no/en/available-jobs/joblisting/pdf/'+norway[1]
    elif host!=hosts[row['org']] or urlsplit(url).username:return
    elif not urlsplit(url).path.lower().endswith('.pdf') and row['org'] not in ('Dolby Research','Microsoft Research','IIT Delhi','NTU','NUS','RIKEN','IIT Bombay','IIT Kanpur','IIT Guwahati','IIT Roorkee','WBPSC','BEL','NESAC'):return
    try:
        raw,_=fetch(url)
        if raw.startswith(b'%PDF'):
            row['document']=url
            facts(row,notice_pages(raw))
        elif not norway:
            soup=BeautifulSoup(raw,'html.parser')
            for x in soup.select('header,nav,footer,script,style'):x.decompose()
            content=soup.select_one('[itemprop=description],.jobdescription,article,main') or soup
            text=clean(content.get_text(' ',strip=True))[:24000]
            if len(text)>300 and not match(r'access denied|just a moment|captcha',text[:250]):
                facts(row,[(0,text,'HTML')])
    except (OSError,requests.RequestException,subprocess.SubprocessError,ValueError):
        row['partial']=True

def validate(items,sites,previous):
    read=sum(s['state']=='Read' for s in sites)
    if read<max(30,len(sites)*.35) or len(items)<max(1,len(previous)*.4):
        raise RuntimeError('Coverage dropped sharply. Keeping prior feed.')
    for url,row in items.items():
        if not row['title'].strip() or not url.startswith('https://') or not urlsplit(url).hostname:
            raise ValueError('Invalid listing')
        if row.get('end'):dt.date.fromisoformat(row['end'])
    return read

# Notice-specific facts are tied to the exact advertisement and expire with it.
def verified(row):
    if row['url']=='https://www.idrbt.ac.in/wp-content/uploads/2026/12/PostDocMTech-Dec2026.pdf':
        row.update(title='Banking technology research · Postdoctoral and M.E./M.Tech positions',
            cutoff='2027-01-31',limits=[30,35],limit=35,
            evidence='M.E./M.Tech up to 30 years · postdoc up to 35 years on 31 January 2027. ECE, CSE, security and related disciplines. Full-time, on site, annually renewable for up to three years.')
    if row['org']=='POWERGRID' and 'CC/03/2026' in row['title']:
        row.update(limit=28,cutoff='2027-03-31',gate='GATE route',evidence='Electronics & Communication · GATE 2027 EC · 60% or equivalent. Check the application window in the detailed advertisement.')
    if row['url']=='https://www.isro.gov.in/NESACRecruitment25.html':
        row.update(title='NESAC · Project Associate I (PAI-03) · Electronics & Communication · 2 temporary posts',
                   evidence='Walk-in 8 January 2027 · Umiam · BTech 65% or 6.84 CGPA · UAV experience desirable. Check reporting time.',
                   end='2027-01-08',gate='No GATE',context='Walk-in interview · temporary')
    if row['org']=='BARC' and row['url'].rstrip('/')=='https://www.barcocesexam.in' and TODAY<=dt.date(2027,1,12):
        row.update(title='BARC OCES 2027 · Scientific Officer training · Electronics',end='2027-01-12',gate='No GATE',born='2001-08-01',limit=26,cutoff='2027-08-01',
                   evidence='Electronics OCES 2027 · CBT or GATE. Confirm General DOB threshold against engineering portal and applicable relaxations.')

def main(fetch=download):
    sites=list(sources())
    old=json.loads(OUT.read_text()) if OUT.exists() else {'items':[]}
    prev={x['url']:x for x in old['items']}
    items={}
    with concurrent.futures.ThreadPoolExecutor(10) as pool:
        for rows in pool.map(lambda s:scan(s,fetch),sites):
            for row in rows:
                url=row['url']
                row.update(first=prev.get(url,{}).get('first',TODAY.isoformat()),seen=TODAY.isoformat())
                items.setdefault(url,row)
        hosts={s['org']:urlsplit(s['url']).hostname for s in sites}
        notices=sorted(items.values(),key=lambda x:'.pdf' not in x['url'].lower())
        list(pool.map(lambda row:enrich(row,fetch,hosts),notices))
    for url,row in list(items.items()):
        verified(row)
        if url in prev and row['end'] and prev[url].get('end') and row['end']!=prev[url]['end']:
            row['previousEnd']=prev[url]['end']
        elif prev.get(url,{}).get('previousEnd') and row['end']==prev[url]['end']:
            row['previousEnd']=prev[url]['previousEnd']
        if row['end'] and row['end']<TODAY.isoformat(): del items[url]
    ok=validate(items,sites,prev)
    failed={s['org'] for s in sites if s['state']!='Read'}
    for url,row in prev.items():
        if match('one.stop solution',row['title']):continue
        if row['org'] in failed and row['seen']>=(TODAY-dt.timedelta(days=3)).isoformat() and (not row['end'] or row['end']>=TODAY.isoformat()):
            items.setdefault(url,row)
    for s in sites:
        s['count']=sum(x['org']==s['org'] for x in items.values())
    print(len(sites),'sources,',ok,'read,',len(items),'candidates')
    tmp=OUT.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(updated=NOW.isoformat(timespec='seconds'),sites=sites,items=list(items.values())),ensure_ascii=False,separators=(',',':'))+'\n')

    tmp.replace(OUT)

if __name__=='__main__': main()
