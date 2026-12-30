"""Independent YouTube cover checkpoint. A thumbnail failure never inserts a video."""
import json, os, re, time
from publish import CHANNEL,FIRST,LOG,OUT,SOURCE,account,save

def pending(state,manual=False):
    for sid,row in state.items():
        if not isinstance(row,dict) or not row.get('full') or not re.fullmatch(r'[A-Za-z0-9_-]+',sid):
            continue
        if row.get('thumbnail')==row['full'] or (not manual and row.get('cover_after',0)>time.time()):
            continue
        if row.get('cover_pending') or (sid==FIRST and row['full']=='aZ15LydDcaI'):
            yield sid

def attach(api,state,sid,path):
    row=state[sid]
    vid=row['full']
    try:
        from googleapiclient.http import MediaFileUpload
        if not path.exists():
            from cover import rebuild
            r=json.loads((SOURCE/'r'/(sid+'.json')).read_text())
            if r['id']!=sid:raise ValueError('Record mismatch')
            path.parent.mkdir(parents=True,exist_ok=True)
            rebuild(r,path)
        if not 1024<path.stat().st_size<2000000 or not path.read_bytes().startswith(b'\xff\xd8'):
            raise ValueError('Invalid JPEG')
        remote=api.videos().list(part='snippet',id=vid).execute()['items']
        if len(remote)!=1 or remote[0]['snippet']['channelId']!=CHANNEL or remote[0]['id']!=vid:
            raise ValueError('Upload identity mismatch')
        media=MediaFileUpload(str(path),mimetype='image/jpeg')
        response=api.thumbnails().set(videoId=vid,media_body=media).execute(num_retries=2)
        if not response.get('items'):raise RuntimeError('No YouTube confirmation')
    except Exception as exc:
        status=getattr(getattr(exc,'resp',None),'status',0)
        reason=type(exc).__name__
        if isinstance(exc,ImportError):print("Missing renderer dependency",str(exc)[:150])
        try:reason=json.loads(exc.content)['error']['errors'][0]['reason']
        except Exception:pass
        row.update(cover_pending=True,cover_error=f'{status} {reason}',cover_after=int(time.time())+(21600 if status==403 else 3600))
        print('::warning::Thumbnail pending',vid,status,reason)
        if status==403 and reason=='forbidden':
            print('::warning::Check custom thumbnails under YouTube Studio > Channel > Feature eligibility and channel authorization. https://www.youtube.com/verify')
    else:
        row['thumbnail']=vid
        for k in ('cover_after','cover_pending','cover_error'):row.pop(k,None)
        print('YouTube accepted thumbnail',vid)
    save(state)
    return row.get('thumbnail')==vid

if __name__=='__main__':
    if os.environ.get('GITHUB_REF')!='refs/heads/main':raise RuntimeError('Main only')
    state=json.loads(LOG.read_text())
    ids=list(pending(state,manual=os.getenv('GITHUB_EVENT_NAME')=='workflow_dispatch'))[:4]
    if ids:
        api,_=account()
        results=[attach(api,state,sid,OUT/(sid+'-full.jpg')) for sid in ids]
        if not all(results):raise SystemExit('Check thumbnail permissions or retry status')
