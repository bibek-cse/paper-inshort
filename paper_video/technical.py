"""Full explainers are sourced independently of the duration-limited Shorts."""
import json
from pathlib import Path
from evidence import Hold,architecture,document,pages,app_context,pdf_source,norm
from narrate import synthesize,VOICE
from focus import Sheet,acts,direct,equation
from score import score
from story import CORE,tell

TAIL=6.0  # closing card
LEAST=(200,100)   # words and seconds. The reviewed script and scenes of the larger model are longer.

HERE=Path(__file__).parent
FIRST='p-2410-10238'
SECTIONS=('hook','problem','gap','idea','new','arch','math','training','evaluation','result','ablation','robust','limit','end')

def reviewed(doc,texts):
    anchors={4:['Mask Encoder','Image Encoder'],6:['76,013','Dice loss'],7:['48,000'],8:['.914','.911','.530','Vicuna-7B'],9:['.804','.791','.761','.536','.432'],10:['87.6','85.9','81%'],12:['hallucination']}
    for page,terms in anchors.items():
        if not all(term in texts[page-1] for term in terms):raise Hold('PDF changed. Recheck reviewed narration')
    scenes=[]
    for line in (HERE/'forgerygpt.tsv').read_text().splitlines():
        k,page,title,note,speech=line.split('|')
        scenes.append(dict(k=k,page=int(page),title=title,note=note,speech=speech))
    return scenes

def build(r,doc):
    texts=pages(doc)
    fig=architecture(doc,r)
    scenes=reviewed(doc,texts) if r['id']==FIRST else tell(r,texts)
    if not set(SECTIONS if r['id']==FIRST else CORE)<=set(x['k'] for x in scenes):raise Hold('Missing technical chapter')
    if sum(len(x['speech'].split()) for x in scenes)<LEAST[0]:raise Hold('Insufficient technical detail')
    return scenes,fig

def regions(doc,scenes,fig):
    """Places checked by hand for the reviewed ForgeryGPT script, version 4. focus.py finds the exact part inside them."""
    boxes={'Table I ':(43,40,569,228),'Table II ':(43,40,569,211),'Table III ':(43,212,569,331),
           'Table IV ':(43,332,569,433),'Table VI ':(306,212,569,375)}
    for scene in scenes:
        pg,note=scene['page'],scene['note']
        def at(kind,box):scene['region']=dict(page=pg,kind=kind,box=list(box))
        if pg==4:scene['region']=fig
        elif note.startswith('Five participants'):at('figure',(45,40,304,189))
        elif note.startswith('Equation 8'):at('equation',(308,310,569,430))
        elif pg==5 and scene['k']=='math':
            box=equation(Sheet(doc[4]),'3')
            if box:at('equation',box)
        elif pg in (5,7,11):at('figure',{5:(36,40,575,305),7:(36,40,575,327),11:(45,269,304,432)}[pg])
        for prefix,area in boxes.items():
            if note.startswith(prefix):
                if norm(prefix) not in norm(doc[pg-1].get_textbox(area)):raise Hold('Expected table missing from crop')
                at('table',area)

def prepare(r,out):
    """Script, narration and the shot list for the documentary edit."""
    from cinema import edit
    with document(r) as doc:
        scenes,fig=build(r,doc)
        tight=Sheet(doc[fig['page']-1]).places.get(('figure',str(fig['number'])))
        if tight:fig['box']=tight['box']
        if r['id']==FIRST:regions(doc,scenes,fig)
        from cover import poster
        poster(r,doc,fig,out.with_suffix(".jpg"))
        for scene in scenes:
            scene['visual']='architecture' if scene['k']=='arch' and scene.get('region',fig) is fig else 'page'+str(scene['page'])
            if scene['visual']=='architecture':scene['figure_page']=fig['page']
        track=out.with_suffix('.voice.wav')
        rows=synthesize(acts(scenes),track)
        if rows[-1]['until']<LEAST[1]:raise Hold('Incomplete long-form audio')
        total=rows[-1]['until']+TAIL
        shots=direct(doc,rows,r['name'],fig)
        source=out.with_suffix('.source.pdf')
        doc.save(source)
        plan=edit(rows,shots,r['name'],[(p.rect.width,p.rect.height) for p in doc],source,total)
    sound=out.with_suffix('.wav')
    music=score(track,total,sound)
    track.unlink()
    chapters=[]
    for row in rows:
        if not chapters or int(row['at'])-chapters[-1][0]>=12 and row['title']!=chapters[-1][1]:
            chapters.append((int(row['at']),row['title']))
    if rows[-1]['until']-chapters[-1][0]<10:chapters.pop()
    r['technical']=dict(pdf=pdf_source(r),voice=VOICE,figure=fig['number'],page=fig['page'],music=music,own=sum(row['own'] for row in rows),
        chapters='\n'.join(f'{t//60:02d}:{t%60:02d} {title}' for t,title in chapters))
    cuts=[{k:s.get(k) for k in ('start','end','act','kind','page','box','facts')}|{'marks':len(s['marks'])} for s in shots]
    out.with_suffix('.story.json').write_text(json.dumps(dict(**r['technical'],scenes=[{k:v for k,v in s.items() if k!='region'} for s in scenes],
        shots=cuts,app_fields=list(app_context(r))),indent=2,ensure_ascii=False))
    return plan,sound

