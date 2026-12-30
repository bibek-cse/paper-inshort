"""Burn timed word highlights into a slide presentation without browser frame capture."""
from pathlib import Path
import subprocess

def clock(t):
    n=round(100*t)
    return f'{n//360000}:{n//6000%60:02}:{n//100%60:02}.{n%100:02}'

def captions(rows):
    header="""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: Talk,DejaVu Sans,51,&H00FFFFFF,&H00FFFFFF,&H00142008,&H00000000,-1,0,0,0,100,100,0,0,1,1,0,4,148,120,0,1
[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
"""
    lines=[]
    for r in rows:
        words=r['text'].replace('{','').replace('}','').replace(chr(92),'').split()
        times=r['words']
        if len(times)!=len(words):times=[r['at']+(r['until']-r['at'])*i/len(words) for i in range(len(words))]
        start=0
        for i,w in enumerate(words):
            if i-start>=8 or len(' '.join(words[start:i+1]))>58:start=i
            text=' '.join(words[start:i])+r' {\c&H00A3EAFF&}'+w
            end=times[i+1] if i+1<len(times) else r['until']
            if end>times[i]:
                lines.append(f"Dialogue: 0,{clock(times[i])},{clock(end)},Talk,,0,0,0,,{{\\pos(148,920)}}{text}")
    return header+'\n'.join(lines)+'\n'

def encode(d,rows,sound,total,out):
    (d/'captions.ass').write_text(captions(rows))
    print('Encoding',len(rows),'scenes and',round(total,2),'seconds',flush=True)
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-threads','1','-f','concat','-safe','0','-i','slides.txt',
       '-i',str(Path(sound).resolve()),'-filter_threads','2','-vf',
       "fps=12,format=yuv420p,drawbox=x=114:y=863:w=8:h=115:color=0xa9b6ff:t=fill:enable='lt(t,"+str(total-4.8)+")',ass=captions.ass",
       '-af','apad=pad_dur=4.8,aresample=48000','-t',str(total),'-c:v','libx264','-preset','ultrafast','-tune','zerolatency',
       '-threads','4','-crf','18','-c:a','aac','-b:a','144k','-movflags','+faststart',str(out)],cwd=d,check=True)
