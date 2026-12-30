"""Emma in front, the channel's music far behind her. It dips while she speaks and lifts in the pauses."""
import os, subprocess
from pathlib import Path

TRACK = 'Sneaky_Snitch.ogg'                                               # the same piece as every PaperInShort short


def score(voice, seconds, target):
    """Returns True when the music is in the mix, so the description credits it."""
    bed = Path(os.getenv('MUSIC_DIR') or 'music') / TRACK
    run = lambda *a: subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', *map(str, a)], check=True)
    speech = 'aresample=48000,highpass=f=70,loudnorm=I=-16:TP=-2:LRA=9,aresample=48000,pan=stereo|c0=c0|c1=c0,apad'
    if not bed.is_file():
        print('::warning::Music file not found. This film has narration only.')
        run('-i', voice, '-af', speech, '-t', f'{seconds:.3f}', target); return False
    run('-i', voice, '-stream_loop', '-1', '-i', bed, '-filter_complex',
        f'[0]{speech},asplit=2[v][key];[1]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-31:TP=-9:LRA=7,aresample=48000,'
        f'afade=t=in:d=1.2,afade=t=out:st={seconds - 3:.2f}:d=3[m];[m][key]sidechaincompress=threshold=.03:ratio=5:attack=80:release=900[duck];'
        '[v][duck]amix=inputs=2:normalize=0:duration=first,alimiter=limit=.93[a]', '-map', '[a]', '-t', f'{seconds:.3f}', target)
    return True
