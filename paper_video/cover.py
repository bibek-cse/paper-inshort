"""Render a channel poster from a verified PDF figure. No remote artwork."""
import fitz
import skia
from cinema import NIGHT,INK,CORAL,MINT,paint,rect,width,write,fit
from evidence import architecture,document,pdf_source

def poster(r,doc,fig,dest):
    pilot=r['id']=='p-2410-10238' and pdf_source(r).endswith('2410.10238v4')
    surface=skia.Surface(1920,1080)
    c=surface.getCanvas()
    c.clear(NIGHT)
    if pilot:
        page=doc[10]
        box=fitz.Rect(79.3,297.4,123,323.8)
        if not any(box in fitz.Rect(x['bbox']) for x in page.get_image_info()):
            raise ValueError('Figure 9 image changed')
    else:
        page=doc[fig['page']-1]
        box=fitz.Rect(fig['box']) & page.rect
        target=[870,175,1850,905]
        c.drawRoundRect(rect([840,145,1880,935]),32,32,paint(INK))
    scale=min(2200/box.width,1900/box.height)
    raw=page.get_pixmap(matrix=fitz.Matrix(scale,scale),clip=box).tobytes('png')
    image=skia.Image.MakeFromEncoded(raw)
    if pilot:
        c.drawImageRect(image,rect([645,131,1955,922]),skia.SamplingOptions(skia.FilterMode.kLinear))
        c.save()
        c.rotate(-13,1320,232)
        c.drawOval(rect([1130,122,1510,342]),paint(0xffff542e,Style=skia.Paint.kStroke_Style,StrokeWidth=20))
        c.restore()
        for i,line in enumerate(['SPOT','THE','FAKE']):
            write(c,line,54,370+202*i,201,900,CORAL if i==2 else INK)
        write(c,'ForgeryGPT',69,951,80,800,MINT)
    else:
        c.drawImageRect(image,skia.Matrix.MakeRectToRect(rect([0,0,image.width(),image.height()]),rect(target),skia.Matrix.kCenter_ScaleToFit).mapRect(rect([0,0,image.width(),image.height()])),skia.SamplingOptions(skia.FilterMode.kLinear))
        words=r['name'].strip().split()
        size,lines=fit(words,900,730,3,range(180,44,-2))
        if any(width(w,size,900)>730 for w in words) or sum(map(len,lines))!=len(words):
            words=['THE','MODEL']
            size,lines=fit(words,900,730,2,range(166,48,-2))
        write(c,'INSIDE',62,315,108,800,MINT)
        for i,line in enumerate(lines):
            write(c,' '.join(words[j] for j,_ in line),57,355+size*(i+1),size,900,INK)
        write(c,'HOW IT WORKS',64,970,82,850,CORAL)
    x=write(c,'Paper',66,107,60,820,INK)
    write(c,'InShort',66+x,107,60,820,CORAL)
    for quality in (94,86,76):
        jpg=bytes(surface.makeImageSnapshot().encodeToData(skia.kJPEG,quality))
        if 1024<len(jpg)<2000000:
            dest.write_bytes(jpg)
            return
    raise ValueError('Poster exceeds upload limit')

def rebuild(r,dest):
    with document(r) as doc:
        poster(r,doc,architecture(doc,r),dest)
