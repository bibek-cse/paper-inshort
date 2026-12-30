"""The second video of a set: the short of the app, told in full.

It is filmed, titled and described by the uploader of the app (scripts/youtube), and written into the same list, youtube.json.
So the app plays it from YouTube, the single Short job never posts that paper again, and covers, playlists and views work as before."""
import json, os, re, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MARK = 'PaperInShort/{}/education'

def uploader():
    folder = ROOT/'scripts/youtube'
    if not (folder/'post.py').is_file():
        raise RuntimeError('The code of the uploader is not open. Run .github/open.py first.')
    for p in (folder, ROOT/'scripts'):
        if str(p) not in sys.path: sys.path.insert(0, str(p))
    import post
    return post

def writer():
    """The model that writes titles and translations. Without it the spoken question is the title."""
    if os.getenv('OWN_LLM') != 'true':
        start = '''set -e
        sudo fallocate -l 10G /mnt/spare && sudo chmod 600 /mnt/spare && sudo mkswap -q /mnt/spare && sudo swapon /mnt/spare || true
        pkill -x ollama || true; sleep 2
        OLLAMA_CONTEXT_LENGTH=4096 OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 OLLAMA_NUM_PARALLEL=1 nohup ollama serve >/tmp/title-writer.log 2>&1 &
        for i in $(seq 30); do curl -sf localhost:11434/api/version && break; sleep 2; done
        ollama pull "$LLM_MODEL" >/dev/null 2>&1'''
        try: subprocess.run(['bash', '-c', start], check=True, timeout=1500)
        except Exception as e:
            print('::warning::No title writer, the spoken question is the title:', type(e).__name__)
            return None
    from reels.analyse import llm
    return llm

def linked(text, full):
    """The link to the full video, in front of the subscribe line."""
    line = '🎬 Full video: https://www.youtube.com/watch?v='+full+'\n'
    return text.replace('🔔', line+'🔔', 1) if '🔔' in text else text+'\n'+line

def make(x, full, legacy, reels, atlas, ask='start'):
    """Films one short. Returns (file, details for the upload, entry for youtube.json)."""
    from types import SimpleNamespace
    from evidence import Hold
    post = uploader()
    o = SimpleNamespace(reels=str(reels), atlas=str(atlas) if Path(atlas).is_dir() else None, lic=legacy.setdefault('lic', {}))
    if not post.ready(x): raise Hold('The app short is not ready for YouTube')
    if gone := post.missing(post.whole(o, x)): raise Hold('The app short leaves out: '+', '.join(gone))
    if not post.permitted(o, x, post.whole(o, x)): raise Hold('Figure reuse permission requires review')
    if ask == 'start': ask = writer()
    path, title, text, lic, question = post.made(o, x, ask, post.title.record(legacy.get('posts', {}).values()))
    text = linked(text, full)
    world = post.title.world(x, title, text, ask, print)
    details = dict(title=title, description=text+'\n'+MARK.format(x['id']), tags=post.title.tags(x), categoryId='28',
                   defaultLanguage='en', defaultAudioLanguage='en')
    entry = dict(title=title, dom=x['dom'], fig=lic, arch=1, q=question, qv=post.channel.ASKED)
    return Path(path), dict(details, world=world), entry

def register(legacy, sid, vid, now, entry):
    """The video in the list of the app. An entry that is there already stays."""
    posts = legacy.setdefault('posts', {})
    if not posts.get(sid, {}).get('vid') or not posts[sid].get('at'):
        posts[sid] = {**posts.get(sid, {}), **entry, 'vid': vid, 'at': int(now)}
