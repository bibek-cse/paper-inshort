"""The owner's own voice, sharing a video with Diya. How it is set up: paper_video/MY-VOICE.md.

The cloning model, its checks and its watermark are the ones of NewsInShorts (ownvoice.py there, checked out in NIS_DIR). It gets
the sentences and the sample and no keys. A line that fails a check is read by Diya, and without the secret she reads everything."""
import os, sys
from pathlib import Path

SAMPLE = os.environ.pop('VOICE_REFERENCE', '').strip()      # taken out at once, so no program started later can see it
CREDIT = 'Voice by Diya and PaperInShort'
# Parts of a paper that belong together. The speaker changes from one part to the next, never in the middle of an explanation.
PART = {k: part for part, kinds in dict(open='hook abs', problem='problem gap', method='idea like arch why math training',
        proof='table chart plot result evaluation ablation robust', limit='limit hidden').items() for k in kinds.split()}


def turns(kinds, sizes=None, most=None):
    """The lines he reads: he opens the video, then every second part is his, and so is the last line.
    With `most`, Diya takes over sooner in his longest parts, until he has about that many words."""
    parts = []
    for i, k in enumerate(kinds):
        name = PART.get(k, k)
        if not parts or parts[-1][0] != name: parts.append((name, []))
        parts[-1][1].append(i)
    his = [list(rows) for _, rows in parts[::2]]
    if not his: return []
    size = lambda rows: sum(sizes[i] for i in rows)
    while most and size(sum(his, [])) > most and len(big := max(his, key=size)) > 1: big.pop()
    return sorted({*sum(his, []), len(kinds) - 1})


def read(texts, his, minutes):
    """{line: (sound at 24 kHz, [(word, start, end)])} for the lines that came out well."""
    nis = os.environ.get('NIS_DIR', '')
    if not SAMPLE or not his or not nis: return {}
    try:
        if nis not in sys.path: sys.path.insert(0, nis)
        from newsinshorts import ownvoice as own
        own.SAMPLE, own.PROBLEM = own.unpack(SAMPLE)
        if own.PROBLEM: print('::error::' + own.PROBLEM, file=sys.stderr)
        os.environ['NIS_MY_VOICE'] = 'mix'; own.settings()['minutes'] = minutes
        own.choose, own.lines_for = lambda story: 'mix', lambda kind, count: set(his)      # the parts above instead of the news pattern
        made = own.cast(dict(lang='en', beats=[dict(text=t) for t in texts]), [.98] * len(texts))
        return {i: (a, w) for i, (a, w) in made.items() if len(w) == len(texts[i].split())}
    except Exception as e:
        print('::warning::My voice was not used:', type(e).__name__, str(e)[:160], file=sys.stderr); return {}


def level(a):
    """Loudness of the spoken parts only."""
    import numpy as np
    f = np.sqrt((a[:len(a) // 480 * 480].reshape(-1, 480) ** 2).mean(1)) if len(a) >= 480 else np.zeros(1); f = f[f > .01]
    return float(np.sqrt((f ** 2).mean())) if len(f) else 0.


def even(sounds, his):
    """Both speakers equally loud: {line: sound} with his lines at the level of hers."""
    import numpy as np
    hers = [level(a) for i, a in sounds.items() if i not in his]; want = float(np.median(hers)) if hers else 0
    return {i: a * (want / level(a)) if i in his and want and level(a) else a for i, a in sounds.items()}
