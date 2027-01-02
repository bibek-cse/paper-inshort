"""Diya's recording with timed captions for each chapter. With the VOICE_REFERENCE secret the owner reads some parts (myvoice.py)."""
import asyncio, json, subprocess, tempfile
from pathlib import Path
import myvoice

VOICE = 'en-US-EmmaMultilingualNeural'
MOST, MINUTES = 450, 50   # words he reads in one film, and the longest time his voice may take. One minute of it takes about a quarter of an hour.

def single(events):
    """One entry for every word. The voice sometimes reports two words as one, like '95.58% Macro-F1'."""
    return [(at,w) for at,text in events for w in text.split()]

async def speak(line, path):
    import edge_tts
    for attempt in range(3):
        try:
            voice = edge_tts.Communicate(line, VOICE, rate='-4%', boundary='WordBoundary')
            words = []
            with open(path,'wb') as f:
                async for event in voice.stream():
                    if event['type']=='audio':
                        f.write(event['data'])
                    elif event['type']=='WordBoundary':
                        words.append((event['offset']/1e7,event['text']))
            if not words or not path.stat().st_size:
                raise ValueError('Missing Emma speech or timing')
            return single(words)
        except Exception:
            if attempt==2: raise
            await asyncio.sleep(2**(attempt+1))

def sound(path):
    import numpy as np, wave
    with wave.open(str(path),'rb') as fp:return np.frombuffer(fp.readframes(fp.getnframes()),np.int16)/32768

def write(path,a):
    import numpy as np, wave
    with wave.open(str(path),'wb') as fp:
        fp.setnchannels(1);fp.setsampwidth(2);fp.setframerate(24000)
        fp.writeframes((np.clip(a,-1,1)*32767).astype(np.int16).tobytes())

def synthesize(scenes,out):
    rows=[]
    texts=[x['speech'] for x in scenes]
    his=myvoice.read(texts,myvoice.turns([x.get('k','') for x in scenes],[len(t.split()) for t in texts],MOST),MINUTES)
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        async def generate():
            pos=0
            paths=[]
            for i,scene in enumerate(scenes):
                print('Narrating chapter',i+1,'of',len(scenes),flush=True)
                audio=root/f'{i}.mp3'
                wav=root/f'{i}.wav'
                if i in his:
                    voice,words=his[i]
                    events=[(a,w) for w,a,_ in words]
                    audio=root/f'{i}-own.wav'
                    write(audio,voice)
                else:events=await speak(scene['speech'],audio)
                subprocess.run(['ffmpeg','-v','error','-i',str(audio),'-af',f"apad=pad_dur={scene.get('pause',0.42)}",'-ar','24000','-ac','1',str(wav)],check=True)
                import wave
                with wave.open(str(wav),'rb') as fp:
                    length=fp.getnframes()/fp.getframerate()
                if events[-1][0]>length or length<1:raise ValueError('Invalid speech timings')
                paths.append(f"file '{wav.name}'")
                rows.append(dict(scene,i=i,own=i in his,start=pos,at=pos,until=pos+length,stop=pos+length,
                                 text=' '.join(w for _,w in events),words=[pos+t for t,_ in events]))
                pos+=length
            if his:
                for i,a in myvoice.even({i:sound(root/f'{i}.wav') for i in range(len(scenes))},his).items():
                    if i in his:write(root/f'{i}.wav',a)
            listing=root/'clips.txt'
            listing.write_text('\n'.join(paths))
            subprocess.run(['ffmpeg','-y','-v','error','-f','concat','-i',str(listing),'-c','copy',str(out)],check=True)
        asyncio.run(generate())
    return rows

if __name__=='__main__':
    r=synthesize([dict(speech='Can a model show us which pixels changed and explain how it knows?')],Path('voice-test.wav'))
    print(VOICE,'checked',len(r[0]['words']),'timings')
