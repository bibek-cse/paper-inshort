"""Persistent per-format queue. One new public upload per scheduled slot."""
import json,os,re,subprocess,sys,time
from pathlib import Path
from pacing import DAY,RETRY,allowed,daily,paced,record,report
import myvoice   # first: takes the voice sample out of the environment
from render import FIRST,KINDS,ROOT,original,render,discover

CHANNEL='UCDFJlNWVwFaiMCMAC1nMenQ'
SOURCE=Path('reels-out')
STATE=Path('yt-state')
LOG=STATE/'paper-videos.json'
POSTS=STATE/'youtube.json'   # the list of the app and of the single Short job
OUT=Path('films')
BASE='https://www.youtube.com/watch?v='
HOLDS,LONG=12,40*60   # held papers, or seconds, after which a run stops. The Shorts wait while it works.
REUSE=('CC BY 4.0','CC0','CC0 1.0')   # the same licences evidence.py accepts
MUSIC='Music: Sneaky Snitch by Kevin MacLeod (incompetech.com), CC BY 4.0 https://creativecommons.org/licenses/by/4.0/'

def save(state,posts=None):
    LOG.write_text(json.dumps(state,indent=2,sort_keys=True)+'\n')
    names=[LOG.name]
    if posts is not None:
        POSTS.write_text(json.dumps(posts,ensure_ascii=False,indent=1))
        names.append(POSTS.name)
    def git(*args):subprocess.run(['git','-C',str(STATE),*args],check=True)
    git('add',*names)
    git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m','Checkpoint paper video queue','--',*names)
    git('push','origin','HEAD:youtube')

def queue(items,state,legacy,now,only=''):
    seen=set()
    prior=set(legacy.get('posts',{}))|set(legacy.get('held',{}).values())
    # Count committed full uploads only. Retries and quota pauses cannot
    # accidentally advance the rotation. After the pilot, take the oldest first.
    completed=sum(bool(v.get('full')) for v in state.values() if isinstance(v,dict))
    oldest=completed%2==1
    def order(item):
        sid=item['id']
        row=state.get(sid,{})
        added=int(item.get('added') or 0)
        partial=bool(row.get('full'))
        # A paper whose app short tells the whole story comes first: its Short can follow at once.
        return (not partial, sid!=FIRST, not item.get('w'), added if partial or oldest else -added,sid)
    for x in sorted(items,key=order):
        sid=x['id']
        if not re.fullmatch(r'[a-zA-Z0-9_-]+',sid) or x.get('kind')!='paper' or sid in seen:continue
        seen.add(sid)
        if only and sid!=only:continue
        row=state.get(sid,{})
        if row.get('after',0)>now or row.get('pending'):continue
        if sid in prior and not legacy.get('posts',{}).get(sid,{}).get('vid'):continue
        for kind in KINDS:
            if kind=='education' and sid in prior:continue
            if not row.get(kind):
                if kind=='education' and not x.get('w'):break   # the app is still rewriting this story: the Short waits for it
                yield sid,kind
                break

def verify_full(r,path,duration):
    """Never publish a cut without the core of the paper, or an unrelated paper, as the full video."""
    from technical import CORE,LEAST,VOICE
    from evidence import Hold,pdf_source
    story=path.with_suffix('.story.json')
    if not story.is_file() or duration<LEAST[1]:
        raise Hold('Missing technical video or story')
    doc=json.loads(story.read_text())
    meta=r.get('technical',{})
    if not meta or any(doc.get(k)!=meta.get(k) for k in ('pdf','voice','figure','page','chapters')):
        raise Hold('Story does not match current render')
    if doc.get('pdf')!=pdf_source(r) or doc.get('voice')!=VOICE or not doc.get('chapters'):
        raise Hold('Check source, narration and chapters')
    scenes=doc.get('scenes',[])
    if not set(CORE).issubset({x.get('k') for x in scenes}):
        raise Hold('Missing technical chapter')
    if not doc.get('figure') or not doc.get('page') or not any(
        s.get('k')=='arch' and s.get('visual')=='architecture'
        and s.get('figure_page')==doc['page'] for s in scenes):
        raise Hold('Missing original architecture scene')

def metadata(r,kind,full,fig,example=None):
    name=r['name'].strip()
    title={'full':name+' Explained | How It Works, Results and Limitations',
           'education':name+' in Brief | The Research Explained #Shorts',
           'teaser':r.get('hook','').strip()+' | '+name+' #Shorts'}[kind]
    if r['id']==FIRST:
        title={'full':'ForgeryGPT Explained | How AI Finds Edited Pixels, Architecture and Ablations',
               'education':'How ForgeryGPT Finds Edited Pixels in a Photo #Shorts',
               'teaser':'Can AI Explain a Fake Photo? The ForgeryGPT Challenge #Shorts'}[kind]
    prefix=('Explore the method and evidence behind '+name+'.' if kind=='full' else
            'Watch the full '+name+' breakdown on @PaperInShort\n'+BASE+full)
    text=[prefix,r['t'],r.get('au'),r.get('url') or r.get('page')]
    if kind=='full' and r.get('technical'):
        info=r['technical']
        text.extend([info['pdf'],f"Original architecture: Figure {info['figure']}, page {info['page']}. Reproduced PDF excerpts and crops. {r['lic']}",info['chapters']])
        example=fig=None
    if example:text.append(f"Figure {example[1]} from the paper, resized or cropped. {r.get('lic')}")
    if fig:text.append(f"Figure {fig[1]} from the paper, resized. {r.get('lic')}")
    if r['id']==FIRST and kind!='teaser':text.append('Charts adapted from Zhang et al., Tables I and II.')
    if r.get("technical") or fig or example or r['id']==FIRST:text.append('https://creativecommons.org/licenses/by/4.0/' if r.get('lic')=='CC BY 4.0' else 'https://creativecommons.org/publicdomain/zero/1.0/')
    text+=['Explore the app https://bibek-cse.github.io/paper-inshort/',
           'Subscribe https://www.youtube.com/@PaperInShort?sub_confirmation=1',
           'Narrated by Emma (synthetic voice) · PaperInShort'+('. '+MUSIC if (r.get('technical') or {}).get('music') else '') if kind=='full' else 'Edited PaperInShort narration. '+MUSIC,
           '#PaperInShort #AIResearch'+(' #Shorts' if kind!='full' else ''),
           'PaperInShort/'+r['id']+'/'+kind]
    own=bool((r.get('technical') or {}).get('own') if kind=='full' else r.get('au_',{}).get('en',{}).get('mine'))
    if own:text[-3]=text[-3].replace('Narrated by Emma (synthetic voice) · PaperInShort',myvoice.CREDIT).replace('Edited PaperInShort narration.',myvoice.CREDIT+'.')
    clean=lambda s:re.sub(r'[<>\x00-\x09]','',s)
    return dict(title=clean(title)[:99],description=clean('\n\n'.join(filter(None,text)))[:4500],categoryId='27',defaultLanguage='en',tags=[clean(name)[:60],'PaperInShort','AI research','paper explained'],**({'own':True} if own else {}))

def account():
    sys.path.insert(0,str(ROOT/'scripts/youtube'))
    import channel
    api=channel.login(Path('yt-login'))
    channel.verify(api)
    channels=api.channels().list(part='id,contentDetails',mine=True).execute()['items']
    if len(channels)!=1 or channels[0]['id']!=CHANNEL:raise RuntimeError('Wrong channel')
    return api,channels[0]['contentDetails']['relatedPlaylists']['uploads']

def recover(api,playlist,state,legacy=None):
    pending={f'PaperInShort/{sid}/{row["pending"]}':row for sid,row in state.items() if isinstance(row,dict) and row.get('pending')}
    if not pending:return
    data=api.playlistItems().list(part='snippet',playlistId=playlist,maxResults=50).execute()
    for x in data['items']:
        sn=x['snippet']
        key=sn.get('description','').strip().split('\n')[-1]
        if key in pending:
            row=pending.pop(key)
            kind=row.pop('pending')
            row[kind]=sn['resourceId']['videoId']
            if kind=='full':row['cover_pending']=True
            sid=key.split('/')[1]
            record(state,sid,kind,int(time.time()))
            if kind=='education' and legacy is not None:
                from whole_short import register
                register(legacy,sid,row[kind],time.time(),dict(title=sn.get('title',''),arch=1))
                save(state,legacy)
            else:save(state)
    if pending:print('::warning::Uncertain uploads held for reconciliation. Inspect paper-videos.json before clearing pending.')

def upload(api,path,details,state,sid,kind,legacy=None,entry=None):
    from googleapiclient.http import MediaFileUpload
    from googleapiclient.errors import HttpError
    row=state[sid]
    details=dict(details)
    world,own=details.pop('world',None),details.pop('own',False)
    status={'privacyStatus':'public','selfDeclaredMadeForKids':False}
    if entry:status.update(containsSyntheticMedia=True,embeddable=True)
    if own:status['containsSyntheticMedia']=True   # a cloned voice is declared
    body={'snippet':details,'status':status}
    if world:body['localizations']=world
    media=MediaFileUpload(str(path),mimetype='video/mp4',resumable=True,chunksize=8*1024*1024)
    now=int(time.time())
    if not allowed(state,now,False)[0]:return
    notify=kind=='full' and sum(t>now-DAY for t in state.get('full_times',[]))<3
    req=api.videos().insert(part=','.join(body),notifySubscribers=notify,
        body=body,media_body=media)
    row['pending']=kind
    save(state)
    try:
        resp=None
        while resp is None:_,resp=req.next_chunk(num_retries=2)
    except HttpError as e:
        if any(code in e.content for code in [b'uploadLimitExceeded',b'quotaExceeded',b'dailyLimitExceeded']):
            del row['pending']
            now=int(time.time())
            state['cooldown']=now+RETRY
            daily(state,now)['limited']=True
            report(state,now)
            save(state)
            print('::warning::YouTube limit reached. Retry in a later slot.')
            return
        raise
    row[kind]=resp['id']
    if kind=='full':row['cover_pending']=True
    del row['pending']
    record(state,sid,kind,int(time.time()))
    report(state,int(time.time()))
    if entry:
        from whole_short import register
        register(legacy,sid,row[kind],time.time(),entry)
        save(state,legacy)
    else:save(state)
    print('Uploaded',kind,BASE+row[kind])
    if kind=='full':
        from thumbnails import attach
        attach(api,state,sid,path.with_suffix('.jpg'))
    else:
        print('Studio related video:',BASE+row['full'])
        if os.environ.get('GITHUB_STEP_SUMMARY'):
            with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
                print(f"Set [Related video](https://studio.youtube.com/video/{row[kind]}/edit) to [the explainer]({BASE}{row['full']}).",file=f)

def main():
    preview=os.getenv('MODE','preview')=='preview'
    only=os.getenv('ONLY','')
    formats=[k for k in KINDS if os.getenv('FORMAT','all') in ('all','',k)]
    items=json.loads((SOURCE/'reels.json').read_text())['items']
    entries={x['id']:x for x in items}
    state,legacy={},{}
    now=int(time.time())
    if not preview:
        if os.getenv('GITHUB_REF')!='refs/heads/main':raise RuntimeError('Publish from main only')
        legacy=json.loads((STATE/'youtube.json').read_text())
        if LOG.exists():state=json.loads(LOG.read_text())
        scheduled=paced()
        if not report(state,now,scheduled):return
        api,playlist=account()
        recover(api,playlist,state,legacy)
        if not allowed(state,int(time.time()),scheduled)[0]:return
    from evidence import Hold
    deferred=0
    for sid,kind in queue(items,state,legacy,now,only):
        if kind=='full' and not only and entries[sid].get('lic') not in REUSE:continue   # its figures may not be shown: no slot and no hold for it
        row=state.setdefault(sid,{})
        if not preview and kind!='full':
            remote=api.videos().list(part='status,snippet',id=row['full']).execute()['items']
            if not remote or remote[0]['snippet']['channelId']!=CHANNEL or remote[0]['status']['privacyStatus']!='public' or remote[0]['status']['uploadStatus']!='processed':
                print('Waiting for public explainer',sid)
                # A processing video must not block another eligible set.
                continue
        try:
            r=json.loads((SOURCE/'r'/(sid+'.json')).read_text())
            if r['id']!=sid:raise ValueError('Mismatched paper')
            sound=SOURCE/'a'/(sid+'-en.mp3')
            wanted=formats if preview else [kind]
            if wanted!=['full'] and not sound.exists():raise ValueError('Missing recording')
            fig=example=None
            if 'teaser' in wanted:
                discover(r)
                fig=original(r)
                example=original(r,'result')
            OUT.mkdir(exist_ok=True)
            entry=None
            for variant in wanted:
                if variant=='education':
                    from whole_short import make
                    path,details,entry=make(entries[sid],row.get('full','PREVIEW'),legacy,SOURCE,Path('atlas-in'))
                    path.with_suffix('.json').write_text(json.dumps(details,indent=2,ensure_ascii=False))
                    continue
                path=OUT/(sid+'-'+variant+'.mp4')
                duration=render(r,sound,variant,path,fig,example)
                if variant=='full':
                    verify_full(r,path,duration)
                details=metadata(r,variant,row.get('full','PREVIEW'),fig,example)
                path.with_suffix('.json').write_text(json.dumps(details,indent=2))
        except Hold as exc:
            if preview:raise
            row['after']=now+7*86400
            row['review']=str(exc)[:140]
            print('::warning::Held for source review',sid,row['review'])
            deferred+=1
            save(state)   # at once: a run that is stopped later must not try the same paper again
            if only or deferred>=HOLDS or time.time()-now>LONG:return
            continue
        except Exception:
            if not preview:
                row['after']=now+86400
                save(state)
            raise
        if not preview:
            row.pop('review',None)
            upload(api,path,details,state,sid,kind,legacy,entry if kind=='education' else None)
        return
    if preview:raise RuntimeError('No matching paper in feed')
    print('No eligible uploads')

if __name__=='__main__':main()

