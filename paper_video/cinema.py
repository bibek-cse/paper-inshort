"""Documentary edit of a full paper: one moving camera over the original PDF pages.

Every page lies on one large desk. For each spoken idea the camera flies to the exact passage, table cell or
figure part chosen in focus.py, the marker draws on it, and the explanation is set beside it word by word.
draw(t) has no memory, so the film is cut into pieces and drawn in parallel.
"""
import json, math, os, pickle, random, subprocess, sys, tempfile
from functools import lru_cache
from pathlib import Path
import numpy as np
import skia

ROOT = Path(__file__).resolve().parents[1]
W, H, FPS, TAIL = 1920, 1080, 30, 6.0                                   # TAIL matches technical.py
NIGHT, INK, MIST, CORAL, MINT, MARKER = 0xFF081420, 0xFFF6FAFF, 0xFFA9BED0, 0xFFFF986F, 0xFF66EFD5, 0xFFFFDC5E
FLY, LEAD = 1.15, .3                                                      # seconds of a camera move, and how early it starts


def ease(x): x = min(1, max(0, x)); return x * x * x * (x * (6 * x - 15) + 10)
def out(x): x = min(1, max(0, x)); return 1 - (1 - x) ** 3
def ramp(t, a, d): return min(1, max(0, (t - a) / d)) if d else float(t >= a)
def tint(c, a): return (int(max(0, min(1, a)) * (c >> 24)) << 24) | (c & 0xFFFFFF)
def paint(c, a=1, **k): return skia.Paint(AntiAlias=True, Color=tint(c, a), **k)
def rect(b): return skia.Rect.MakeLTRB(*map(float, b))


# ---------------------------------------------------------------- type
@lru_cache(None)
def face(weight):
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont
    path = Path(tempfile.gettempdir()) / f'paperinshort-inter-{weight}.ttf'
    if not path.exists():
        f = TTFont(ROOT / 'assets/fonts/inter-latin-wght-normal.woff2'); f.flavor = None
        part = path.with_suffix(f'.{os.getpid()}'); instantiateVariableFont(f, {'wght': weight}).save(part); os.replace(part, path)
    return skia.Typeface.MakeFromFile(str(path))


@lru_cache(None)
def spare(ch): return skia.FontMgr().matchFamilyStyleCharacter('DejaVu Sans', skia.FontStyle.Bold(), ['en'], ord(ch))


@lru_cache(4096)
def runs(text, size, weight):
    """[(font, piece, x)] and the full width. Characters missing from Inter come from a system font."""
    parts, main = [], face(weight)
    for ch in text:
        tf = main if main.unicharToGlyph(ord(ch)) else spare(ch)
        if tf is None: continue
        if parts and parts[-1][0] is tf: parts[-1][1] += ch
        else: parts.append([tf, ch])
    x, done = 0, []
    for tf, s in parts:
        f = skia.Font(tf, size); f.setSubpixel(True); f.setEdging(skia.Font.Edging.kAntiAlias); f.setHinting(skia.FontHinting.kNone)
        done.append((f, s, x)); x += f.measureText(s)
    return done, x


def width(text, size, weight): return runs(text, size, weight)[1]


def write(c, text, x, y, size, weight, color, a=1, align=0):
    parts, w = runs(text, size, weight); x -= w * align
    for f, s, dx in parts: c.drawString(s, x + dx, y, f, paint(color, a))
    return w


def wrap(words, size, weight, room):
    """Word indexes per line."""
    space = width('a a', size, weight) - 2 * width('a', size, weight); lines, x = [[]], 0
    for i, w in enumerate(words):
        n = width(w, size, weight)
        if lines[-1] and x + n > room: lines.append([]); x = 0
        lines[-1].append((i, x)); x += n + space
    return lines


def fit(words, weight, room, most, sizes):
    for size in sizes:
        lines = wrap(words, size, weight, room)
        if len(lines) <= most and all(width(w, size, weight) <= room for w in words): return size, lines
    return size, lines[:most]


# ---------------------------------------------------------------- the desk
class Film:
    def __init__(self, plan):
        self.__dict__.update(plan); self.cache, self.prints = {}, {}
        n = len(self.sizes); cols = max(3, math.ceil(math.sqrt(n * 1.5)))
        rnd = random.Random(n); pw, ph = max(s[0] for s in self.sizes), max(s[1] for s in self.sizes)
        self.desk = [((i % cols) * (pw + 330) + rnd.uniform(-26, 26), (i // cols) * (ph + 250) + rnd.uniform(-22, 22) + 60 * (i % 2), math.radians(rnd.uniform(-1.6, 1.6))) for i in range(n)]
        self.pdf = None; self.takes = self._takes()

    # camera = centre of the view on the desk, zoom, turn
    def world(self, page, x, y):
        cx, cy, r = self.desk[page - 1]; w, h = self.sizes[page - 1]; dx, dy = x - w / 2, y - h / 2
        return cx + dx * math.cos(r) - dy * math.sin(r), cy + dx * math.sin(r) + dy * math.cos(r)

    def _takes(self):
        """Consecutive shots of the same place form one take, so the camera keeps gliding instead of restarting."""
        takes = []
        for s in self.shots:
            if s['kind'] == 'card':
                takes.append(dict(kind='card', start=s['start'], end=s['end'], page=s['page'], act=s['act'], no=s['no'], line=s['line'], side='all', shots=[s])); continue
            last = takes[-1] if takes else None
            if last and last['kind'] != 'card' and last['page'] == s['page'] and max(abs(a - b) for a, b in zip(last['box'], s['box'])) < 6:
                last['shots'].append(s); last['end'] = s['end']; continue
            takes.append(dict(kind=s['kind'], start=s['start'], end=s['end'], page=s['page'], box=s['box'], shots=[s]))
        for i, k in enumerate(takes):
            if k['kind'] == 'card': k['hold'] = self._wide(k['page'], .5 if k['act'] else .42, i); continue
            k.update(self._frame(k))
        return takes

    def _wide(self, page, zoom, i):
        x, y, r = self.desk[page - 1]; turn = math.radians((-3.2, 2.6)[i % 2])
        return lambda u: (x + 90 - 60 * u, y + 40, zoom * (1 + .05 * u), turn * (1 - .25 * u))

    def _frame(self, k):
        x0, y0, x1, y1 = k['box']; bw, bh = x1 - x0, y1 - y0; pw, ph = self.sizes[k['page'] - 1]
        narrow = bw < .6 * pw or k['kind'] in ('text', 'title') and bw < 420
        if k['kind'] == 'title' or bw / bh > 2.1 and not narrow: narrow = False
        if narrow:                                                          # explanation beside the paper
            left = (x0 + x1) / 2 <= pw / 2 + 4                              # the paper's outer margin faces the words
            area = (800, 100, 1850, 980) if left else (70, 100, 1090, 980); side = 'left' if left else 'right'
        else: area, side = (110, 70, 1810, 742), 'low'
        cap = dict(text=4.6, title=3.1, equation=5.6).get(k['kind'], 6.4)
        z = min((area[2] - area[0]) / bw, (area[3] - area[1]) / bh, cap); ax, ay = (area[0] + area[2]) / 2, (area[1] + area[3]) / 2
        fx, fy = self.world(k['page'], (x0 + x1) / 2, (y0 + y1) / 2); r = self.desk[k['page'] - 1][2]

        def hold(u):
            s = z * (.965 + .05 * u); dx, dy = (ax - W / 2) / s, (ay - H / 2) / s
            return fx - dx * math.cos(r) + dy * math.sin(r), fy - dx * math.sin(r) - dy * math.cos(r), s, r
        return dict(hold=hold, side=side, zoom=z, area=area)

    def _held(self, k, t): return k['hold'](min(1.15, max(0, (t - k['start'] + LEAD) / max(4, k['end'] - k['start']))))

    def index(self, t):
        i = 0
        while i + 1 < len(self.takes) and t >= self.takes[i + 1]['start'] - LEAD: i += 1
        return i

    def flight(self, i):
        """Long journeys take a little longer than a move inside one passage."""
        a, b = self.takes[i - 1], self.takes[i]
        room = b['end'] - b['start']; return min(FLY * (1.25 if a['page'] != b['page'] else .9), max(.6, room * .45))

    def camera(self, t):
        i = self.index(t); k = self.takes[i]; now = self._held(k, t)
        if not i: return now
        u = (t - k['start'] + LEAD) / self.flight(i)
        return now if u >= 1 else glide(self._held(self.takes[i - 1], t), now, ease(u))

    # pages -------------------------------------------------------------
    def texture(self, page, zoom):
        import pymupdf
        level = next(z for z in (1.2, 2.2, 3.4, 4.8, 6.6, 8) if z >= zoom or z == 8)
        if (page, level) not in self.prints:
            big = [k for k in self.prints if k[1] > 2.2]
            if level > 2.2 and len(big) >= 4: del self.prints[big[0]]
            self.pdf = self.pdf or pymupdf.open(self.pdf_path)
            pix = self.pdf[page - 1].get_pixmap(matrix=pymupdf.Matrix(level, level), alpha=False)
            a = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 3)
            rgba = np.dstack([a, np.full(a.shape[:2], 255, np.uint8)])
            self.prints[page, level] = skia.Image.fromarray(rgba, colorType=skia.kRGBA_8888_ColorType).withDefaultMipmaps()
        elif level > 2.2: self.prints[page, level] = self.prints.pop((page, level))
        return self.prints[page, level]

    @property
    def shade(self):
        if 'shade' not in self.cache:
            s = skia.Surface(260, 320); c = s.getCanvas()
            c.drawRect(skia.Rect.MakeXYWH(40, 40, 180, 240), skia.Paint(Color=0xFF000000, MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 13)))
            self.cache['shade'] = s.makeImageSnapshot()
        return self.cache['shade']

    def wash(self, c, name, a, shader):
        """A full-screen gradient, computed once. Skia needs 30 ms for each new one."""
        if name not in self.cache:
            s = skia.Surface(W, H); s.getCanvas().clear(0); s.getCanvas().drawPaint(skia.Paint(Shader=shader(), Dither=True)); self.cache[name] = s.makeImageSnapshot()
        c.drawImage(self.cache[name], 0, 0, skia.SamplingOptions(), skia.Paint(Alphaf=max(0, min(1, a))))

    def table_top(self, c, cam):
        x, y, s, r = cam
        self.wash(c, 'desk', 1, lambda: skia.GradientShader.MakeRadial((W * .72, H * .3), 1250, [0xFF1D3D5F, 0xFF0C1C2D, NIGHT], [0, .55, 1]))
        c.save(); self.look(c, cam); step = 60 if s > 1.2 else 120; reach = 1250 / s
        p = paint(0xFF9CC4E8, .07, StrokeWidth=1 / s, Style=skia.Paint.kStroke_Style)
        for g in range(int((x - reach) // step), int((x + reach) // step) + 1): c.drawLine(g * step, y - reach, g * step, y + reach, p)
        for g in range(int((y - reach) // step), int((y + reach) // step) + 1): c.drawLine(x - reach, g * step, x + reach, g * step, p)
        c.restore()

    def look(self, c, cam):
        x, y, s, r = cam; c.translate(W / 2, H / 2); c.scale(s, s); c.rotate(-math.degrees(r)); c.translate(-x, -y)

    def papers(self, c, cam):
        x, y, s, r = cam; reach = math.hypot(W, H) / 2 / s
        for i, (px, py, turn) in enumerate(self.desk):
            w, h = self.sizes[i]
            if math.hypot(px - x, py - y) > reach + math.hypot(w, h) / 2 + 20: continue
            c.save(); self.on_page(c, i + 1, cam)
            sx, sy = w / 180, h / 240
            c.drawImageRect(self.shade, skia.Rect.MakeXYWH(-40 * sx + 5, -40 * sy + 10, 260 * sx, 320 * sy), skia.SamplingOptions(skia.FilterMode.kLinear), paint(0xFF000000, .75))
            print_ = self.texture(i + 1, s); near = s * w / print_.width() > .62                                       # close to 1:1, smaller copies are not needed
            c.drawImageRect(print_, skia.Rect.MakeWH(w, h), skia.SamplingOptions(skia.FilterMode.kLinear, skia.MipmapMode.kNone if near else skia.MipmapMode.kLinear), skia.Paint(AntiAlias=True))
            c.restore()

    def on_page(self, c, page, cam):
        """From screen to the points of a page. A page the camera is square with is drawn without any rotation, which is much faster."""
        px, py, turn = self.desk[page - 1]; w, h = self.sizes[page - 1]; x, y, s, r = cam; dx, dy = px - x, py - y; net = turn - r
        c.translate(W / 2 + s * (dx * math.cos(r) + dy * math.sin(r)), H / 2 + s * (dy * math.cos(r) - dx * math.sin(r))); c.scale(s, s)
        if abs(net) > 1e-5: c.rotate(math.degrees(net))
        c.translate(-w / 2, -h / 2)

    # marks -------------------------------------------------------------
    def spotlight(self, c, k, a, cam):
        """The rest of the page steps back. The passage itself keeps the paper's own white."""
        if a <= 0: return
        w, h = self.sizes[k['page'] - 1]; b = k['box']
        lines = [x for sh in k['shots'] for m in sh['marks'] for x in m['boxes']]
        if k['kind'] == 'text' and lines: b = [b[0], min(l[1] for l in lines) - 5, b[2], max(l[3] for l in lines) + 5]
        path = skia.Path(); path.addRect(rect([-60, -60, w + 60, h + 60])); path.addRoundRect(rect(b), 3, 3); path.setFillType(skia.PathFillType.kEvenOdd)
        small = self.cache.setdefault('veil', skia.Surface(W // 4, H // 4)); v = small.getCanvas(); v.clear(0); v.save(); v.scale(.25, .25); self.on_page(v, k['page'], cam)
        v.drawPath(path, paint(NIGHT, a * (.62 if k['kind'] == 'text' else .5), MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 7 / cam[2]))); v.restore()
        c.save(); c.resetMatrix(); c.drawImageRect(small.makeImageSnapshot(), skia.Rect.MakeWH(W, H), skia.SamplingOptions(skia.FilterMode.kLinear)); c.restore()

    def marks(self, c, k, t, s):
        ready = k['start'] - LEAD + (self.flight(k['i']) if k['i'] else .5)
        for n, shot in enumerate(k['shots']):
            for m, mark in enumerate(shot['marks']):
                at = max(ready - .1, mark.get('at', shot['start'] + .15)); seed = 97 * n + 13 * m + k['page']
                if t < at: continue
                if mark['type'] == 'ink':
                    each = min(.62, max(.25, (shot['end'] - at) * .5 / len(mark['boxes'])))
                    for j, b in enumerate(mark['boxes']): marker(c, b, out(ramp(t, at + j * each, each * 1.1)), seed + j)
                else:
                    for b in mark['boxes']: pen(c, b, ease(ramp(t, at, .55)), seed + int(t * 6) % 3, s, mark['type'] == 'ring')

    # words -------------------------------------------------------------
    def beside(self, c, k, shot, t, a, first):
        left = k['side'] == 'left'; x, room = (84, 620) if left else (1216, 620); a_t = a * out(ramp(t, first, .5))
        self.wash(c, k['side'], a, lambda: skia.GradientShader.MakeLinear([(0, 0), (960, 0)] if left else [(W, 0), (W - 960, 0)], [tint(NIGHT, .97), tint(NIGHT, .94), tint(NIGHT, .5), tint(NIGHT, 0)], [0, .74, .87, 1]))
        y = 210
        write(c, shot['act'].upper(), x, y, 23, 750, CORAL, a_t); c.drawRect(skia.Rect.MakeXYWH(x, y + 20, 74 * out(ramp(t, first, .7)), 5), paint(CORAL, a))
        size, lines = fit(shot['title'].split(), 800, room, 3, (62, 56, 50, 45, 40)); y += 58 + size * .8
        words = shot['title'].split()
        for n, line in enumerate(lines):
            for i, dx in line: write(c, words[i], x + dx, y + 16 * (1 - a_t), size, 800, INK, a_t)
            y += size * 1.12
        y += 26; said = [w for w, _ in shot['tokens']]; b = a * out(ramp(t, shot['start'] - .1, .35))
        size, lines = fit(said, 500, room, 8 if not shot['facts'] else 5, (40, 37, 34, 31, 28)); y += size * .6
        self.speech(c, shot, t, x, y, size, lines, b); y += len(lines) * size * 1.36
        if shot['facts']: self.facts(c, shot, t, x, y + 26, room, a)
        elif shot['note']: self.note(c, shot['note'], x, 944, room, a_t)

    def below(self, c, k, shot, t, a, first):
        self.wash(c, 'low', a, lambda: skia.GradientShader.MakeLinear([(0, H - 440), (0, H)], [tint(NIGHT, 0), tint(NIGHT, .95), NIGHT], [0, .32, 1])); a_t = a * out(ramp(t, first, .5)); x = 110
        facts = shot['facts']; room = 1130 if facts else 1700
        write(c, shot['act'].upper(), x, 812, 23, 750, CORAL, a_t); n = width(shot['act'].upper(), 23, 750)
        write(c, shot['title'], x + n + 26, 812, 27, 750, INK, a_t)
        said = [w for w, _ in shot['tokens']]; size, lines = fit(said, 550, room, 4 if facts else 3, (45, 41, 38, 35, 32, 29))
        self.speech(c, shot, t, x, 812 + 30 + size, size, lines, a * out(ramp(t, shot['start'] - .1, .35)))
        if facts: self.facts(c, shot, t, 1330, 800, 480, a)

    def speech(self, c, shot, t, x, y, size, lines, a):
        """The spoken sentence. Words light up as Emma reaches them."""
        for n, line in enumerate(lines):
            for i, dx in line:
                w, at = shot['tokens'][i]; now = i + 1 < len(shot['tokens']) and at - .05 <= t < shot['tokens'][i + 1][1] - .05
                write(c, w, x + dx, y + n * size * 1.36, size, 550, MARKER if now else INK, a * (.34 + .66 * ramp(t, at - .1, .16)))

    def facts(self, c, shot, t, x, y, room, a):
        rows = shot['facts'][:2]; unit = all(f['value'].endswith('%') for f in rows)
        for f in rows:
            on = out(ramp(t, f['at'], .45))
            size = 92 if len(rows) == 1 else 66; v = f['value']; digits = v.rstrip('%').replace(',', '')
            write(c, v, x, y + size * .86, size, 800, MINT, a * on); w = width(v, size, 800)
            for s in (27, 24, 21, 18):
                if width(f['label'], s, 600) < room - w - 24: break
            write(c, f['label'], x + w + 22, y + size * .84, s, 600, MIST, a * on)
            y += size + 12
            if unit:
                c.drawRoundRect(skia.Rect.MakeXYWH(x, y, room, 9), 5, 5, paint(0xFF2B455F, a * on))
                c.drawRoundRect(skia.Rect.MakeXYWH(x, y, max(9, room * min(1, float(digits) / 100) * ease(ramp(t, f['at'], .9))), 9), 5, 5, paint(MINT, a * on))
                y += 30

    def note(self, c, text, x, y, room, a):
        size, lines = fit(text.split(), 550, room - 26, 2, (25, 23, 21)); words = text.split(); top = y - (len(lines) - 1) * size * 1.3
        c.drawRect(skia.Rect.MakeXYWH(x, top - size, 4, len(lines) * size * 1.3 + 2), paint(MINT, a))
        for n, line in enumerate(lines):
            for i, dx in line: write(c, words[i], x + 24 + dx, top + n * size * 1.3, size, 550, MIST, a)

    def card(self, c, k, t):
        a = ramp(t, k['start'] - LEAD + .1, .35) * (1 - ramp(t, k['end'] - LEAD, .35))
        if a <= 0: return
        c.drawPaint(paint(NIGHT, .7 * a))
        if not k['act']: return
        up = 1 - out(ramp(t, k['start'] + .1, .6)); y = 560
        size = next(s for s in (150, 132, 116, 100, 84, 70) if width(k['act'], s, 820) < 1660 or s == 70)
        if k['no']: write(c, k['no'], 124, y - size - 14, 40, 750, CORAL, a * (1 - up))
        c.save(); c.clipRect(skia.Rect.MakeLTRB(0, y - size * 1.1, W, y + size * .34)); write(c, k['act'], 116, y + up * size * 1.3, size, 820, INK, a); c.restore()
        c.drawRect(skia.Rect.MakeXYWH(124, y + size * .38, 210 * out(ramp(t, k['start'] + .25, .7)), 9), paint(CORAL, a))
        if k['line']:
            words = k['line'].split(); s, lines = fit(words, 500, 1500, 2, (42, 38, 34, 30))
            for n, line in enumerate(lines):
                for i, dx in line: write(c, words[i], 124 + dx, y + size * .38 + 82 + n * s * 1.3, s, 500, MIST, a * (1 - up))

    def closing(self, c, t):
        a = out(ramp(t, self.total - TAIL + .2, .7))
        if a <= 0: return
        c.drawPaint(paint(NIGHT, .86 * a)); write(c, 'Now read the original.', 124, 420, 104, 820, INK, a)
        write(c, 'Every page, figure and table you just saw is in the paper.', 128, 500, 38, 500, MIST, a)
        c.drawRect(skia.Rect.MakeXYWH(128, 548, 210 * a, 9), paint(CORAL, a))
        write(c, 'Subscribe for the next paper', 128, 652, 44, 750, CORAL, a); write(c, '@PaperInShort', 128, 712, 38, 600, INK, a)
        c.drawRoundRect(skia.Rect.MakeXYWH(1440, 330, 340, 340), 26, 26, paint(0xFFFFFFFF, a))
        qr = self.picture('assets/qr.png')
        c.drawImageRect(qr, skia.Rect.MakeXYWH(1460, 350, 300, 300), skia.SamplingOptions(skia.FilterMode.kLinear, skia.MipmapMode.kLinear), paint(0xFFFFFFFF, a))
        write(c, 'Open the free app', 1610, 724, 30, 600, INK, a, .5)

    def picture(self, name):
        if name not in self.cache: self.cache[name] = skia.Image.open(str(ROOT / name)).withDefaultMipmaps()
        return self.cache[name]

    def frame_line(self, c, k, t):
        """Quiet furniture: where this page comes from, and how far the story has come."""
        c.drawRoundRect(skia.Rect.MakeXYWH(72, 43, width('Paper', 26, 750) + width('InShort', 26, 750) + 80, 56), 18, 18, paint(NIGHT, .86))
        c.drawImageRect(self.picture('assets/icons/icon-96.png'), skia.Rect.MakeXYWH(84, 52, 38, 38), skia.SamplingOptions(skia.FilterMode.kLinear, skia.MipmapMode.kLinear), skia.Paint(AntiAlias=True))
        w = write(c, 'Paper', 134, 80, 26, 750, INK); write(c, 'InShort', 134 + w, 80, 26, 750, CORAL)
        if k['kind'] != 'card':
            text = f"{self.source}  ·  page {k['page']}"; n = width(text, 22, 600)
            c.drawRoundRect(skia.Rect.MakeXYWH(W - 84 - n - 32, 48, n + 32, 44), 22, 22, paint(NIGHT, .86)); write(c, text, W - 84 - 16, 77, 22, 600, INK, .92, 1)
        x, gap = 0, 8; span = self.total - TAIL
        for a, b in self.chapters:
            p = W * a / span, W * b / span
            c.drawRect(rect([p[0], H - 7, p[1] - gap, H]), paint(0xFFFFFFFF, .16))
            if t > a: c.drawRect(rect([p[0], H - 7, p[0] + (p[1] - gap - p[0]) * ramp(t, a, b - a), H]), paint(CORAL))

    # one frame ---------------------------------------------------------
    def draw(self, c, t):
        i = self.index(t); k = self.takes[i]
        for j, take in enumerate(self.takes[max(0, i - 1):i + 2], max(0, i - 1)): take['i'] = j
        cam, step = self.camera(t), self.camera(t + 1 / FPS)
        speed = math.hypot(step[0] - cam[0], step[1] - cam[1]) * cam[2] + abs(step[2] / cam[2] - 1) * 900
        blur = 1 if speed < 14 else 3 if speed < 60 else 5
        for n in range(blur):
            view = cam if blur == 1 else self.camera(t + .5 * n / blur / FPS)
            if n: c.saveLayer(None, skia.Paint(Alpha=round(255 / (n + 1))))
            self.table_top(c, view); self.papers(c, view)
            fade = {i: ramp(t, k['start'] - LEAD + (self.flight(i) * .55 if i else 0), .4)}
            if i: fade[i - 1] = 1 - ramp(t, k['start'] - LEAD, .3)
            c.drawPaint(paint(NIGHT, .36 * (1 - max(fade.values()))))                 # in flight the paper is dimmed too, so cuts never flash white
            for j, a in fade.items():
                take = self.takes[j]
                if take['kind'] == 'card' or a <= 0: continue
                c.save(); self.on_page(c, take['page'], view)
                if take['kind'] in ('text', 'table', 'figure', 'equation'): self.spotlight(c, take, a, view)
                self.marks(c, take, t, view[2]); c.restore()
            if n: c.restore()
        self.wash(c, 'corners', 1, lambda: skia.GradientShader.MakeRadial((W / 2, H / 2), 1180, [0x00000000, 0x00000000, 0x8C04090F], [0, .62, 1]))
        for j, a in fade.items():
            take = self.takes[j]
            if take['kind'] == 'card': self.card(c, take, t); continue
            if a <= 0: continue
            shot = next((s for s in reversed(take['shots']) if t >= s['start'] - .1), take['shots'][0])
            begin = next(s['start'] for s in self.shots if s['kind'] != 'card' and s['scene'] == shot['scene'])
            begin = begin + .1 if begin >= take['start'] else begin
            (self.below if take['side'] == 'low' else self.beside)(c, take, shot, t, a, begin)
        self.frame_line(c, k, t); self.closing(c, t)


def glide(a, b, u):
    """Van Wijk and Nuij's smooth zoom and pan: pull back, travel, push in."""
    if u <= 0: return a
    w0, w1 = W / a[2], W / b[2]; dx, dy = b[0] - a[0], b[1] - a[1]; d2 = dx * dx + dy * dy; rho = 1.25; r2 = rho * rho
    turn = a[3] + (b[3] - a[3]) * u
    if d2 < 1e-6 * w0 * w0: return b[0], b[1], W / (w0 * math.exp(u * math.log(w1 / w0))), turn
    d = math.sqrt(d2); b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d2) / (2 * w0 * r2 * d); b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d2) / (2 * w1 * r2 * d)
    r0, r1 = -math.asinh(b0), -math.asinh(b1); s = u * (r1 - r0)
    k = w0 / (r2 * d) * (math.cosh(r0) * math.tanh(s + r0) - math.sinh(r0))
    return a[0] + k * dx, a[1] + k * dy, W / (w0 * math.cosh(r0) / math.cosh(s + r0)), turn


def marker(c, b, u, seed):
    """A felt marker stroke: uneven edges, multiplied into the paper so the print stays readable."""
    if u <= 0: return
    rnd = random.Random(seed); x0, y0, x1, y1 = b; h = y1 - y0; n = 9; edge = x0 - 2 + (x1 - x0 + 4) * u
    xs = [x0 - 2 + (edge - x0 + 2) * i / n for i in range(n + 1)]; path = skia.Path(); path.moveTo(xs[0], y0 + rnd.uniform(-.04, .08) * h)
    for x in xs[1:]: path.lineTo(x, y0 + rnd.uniform(-.05, .05) * h)
    path.lineTo(edge + .12 * h, (y0 + y1) / 2)
    for x in xs[::-1]: path.lineTo(x, y1 + rnd.uniform(-.05, .05) * h)
    path.close(); c.drawPath(path, skia.Paint(AntiAlias=True, Color=MARKER, BlendMode=skia.BlendMode.kMultiply, PathEffect=skia.CornerPathEffect.Make(.18 * h)))


def pen(c, b, u, seed, s, ring):
    """A hand drawn box or ring that closes a little past its start."""
    if u <= 0: return
    rnd = random.Random(seed); x0, y0, x1, y1 = b; cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2; pts = []
    if ring:                                                               # wide, flat: the neighbouring rows stay readable
        rx, ry = rx * 1.12 + 1, ry * 1.06
        for i in range(41): a = -2.3 + 6.75 * i / 40; g = 1 + .035 * i / 40; pts.append((cx + rx * g * math.cos(a), cy + ry * g * math.sin(a)))
    else:
        corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0 - 1.2)]
        for (ax, ay), (bx, by) in zip(corners, corners[1:]): pts += [(ax + (bx - ax) * i / 10, ay + (by - ay) * i / 10) for i in range(10)]
        pts.append(corners[-1])
    j = .9 / s * 1.6; pts = [(x + rnd.uniform(-j, j), y + rnd.uniform(-j, j)) for x, y in pts]
    last = max(1, u * (len(pts) - 1)); path = skia.Path(); path.moveTo(*pts[0])
    for p in pts[1:int(last) + 1]: path.lineTo(*p)
    if int(last) < len(pts) - 1:
        (ax, ay), (bx, by) = pts[int(last)], pts[int(last) + 1]; f = last - int(last); path.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f)
    c.drawPath(path, skia.Paint(AntiAlias=True, Color=0xFFF0603A, Style=skia.Paint.kStroke_Style, StrokeWidth=5.5 / s, StrokeCap=skia.Paint.kRound_Cap, StrokeJoin=skia.Paint.kRound_Join, PathEffect=skia.CornerPathEffect.Make(5 / s)))


# ---------------------------------------------------------------- the edit
def edit(rows, shots, source, sizes, pdf_path, total):
    """Add a title card between acts, inside the pauses the narration leaves for them."""
    film, no, acts = [], 0, []
    for n, s in enumerate(shots):
        prev = shots[n - 1] if n else None
        if prev is None or prev['act'] != s['act']:
            acts.append(s['start'])
            if prev and s['start'] - prev['end'] > .8:
                no += 1; film.append(dict(kind='card', start=prev['end'], end=s['start'], page=s['page'], act=s['act'], no=f'{no:02d}', line=''))
                acts[-1] = prev['end']
        film.append(s)
    film.append(dict(kind='card', start=total - TAIL, end=total + 9, page=1, act='', no='', line=''))
    ends = acts[1:] + [total - TAIL]
    return dict(shots=film, source=source, sizes=sizes, pdf_path=str(pdf_path), total=total, chapters=list(zip(acts, ends)))


def piece(plan_file, a, b, path):
    film = Film(pickle.loads(Path(plan_file).read_bytes())); pixels = np.zeros((H, W, 4), np.uint8)
    surface = skia.Surface(pixels, colorType=skia.kRGBA_8888_ColorType); c = surface.getCanvas()          # Skia draws straight into this array
    enc = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                            '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-threads', '1', '-g', str(FPS * 2),
                            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-video_track_timescale', '30000', str(path)], stdin=subprocess.PIPE)
    for n in range(a, b):
        film.draw(c, n / FPS); surface.flushAndSubmit() if hasattr(surface, 'flushAndSubmit') else None; enc.stdin.write(pixels)
    enc.stdin.close()
    if enc.wait(): raise RuntimeError('encoder failed')


def still(plan, t, path):
    film = plan if isinstance(plan, Film) else Film(plan); s = skia.Surface(W, H); film.draw(s.getCanvas(), t); s.makeImageSnapshot().save(str(path), skia.kPNG)


def shoot(plan, sound, target, jobs=None):
    """Draw the film in parallel pieces and join it with the finished sound."""
    frames, jobs = round(plan['total'] * FPS), jobs or os.cpu_count() or 2; count = max(jobs, min(jobs * 4, frames // 300 or 1))
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp); (d / 'plan').write_bytes(pickle.dumps(plan)); cuts = [frames * i // count for i in range(count + 1)]; face(500), face(550), face(600), face(750), face(800), face(820)
        todo, live = list(range(count)), {}
        try:
            while todo or live:
                while todo and len(live) < jobs:
                    i = todo.pop(0); live[i] = subprocess.Popen([sys.executable, '-W', 'ignore', __file__, str(d / 'plan'), str(cuts[i]), str(cuts[i + 1]), str(d / f'{i}.mp4')])
                i, p = next(iter(live.items()))
                if p.wait(): raise RuntimeError(f'Drawing piece {i} failed')
                del live[i]; print('Drawn', f'{count - len(todo) - len(live)}/{count}', flush=True)
        finally:
            for p in live.values(): p.kill()
        (d / 'list.txt').write_text(''.join(f"file '{i}.mp4'\n" for i in range(count)))
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(d / 'list.txt'), '-i', str(sound), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                        '-af', 'apad', '-t', f"{plan['total']:.3f}", '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', str(target)], check=True)


if __name__ == '__main__': piece(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4])
