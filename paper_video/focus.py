"""Decide which part of the original PDF the camera shows while each sentence is spoken.

Everything here is geometry and word matching on the paper itself. A place is only marked when the
match is unambiguous. Otherwise the camera shows the wider passage, table or figure without a claim.
"""
import csv, io, math, re, shutil, subprocess
from collections import Counter

ACTS = dict(hook='The question', problem='The problem', gap='The problem', idea='The idea', new='The idea',
            arch='Inside the model', math='Inside the model', training='How it learns', evaluation='The evidence',
            result='The evidence', ablation='Under pressure', robust='Under pressure', limit='The weak spots', end='Back to the question')
TABLES = ('evaluation', 'result', 'ablation', 'robust')

PAUSE = 1.7                                                               # silence before a new act, for its title card


def acts(scenes):
    """Name the act of every scene. A subject that returns later stays in the running act instead of reopening an old one."""
    seen, now = [], None
    for s in scenes:
        act = ACTS.get(s['k'], 'The paper')
        if act not in seen: seen.append(act); now = act
        s['act'] = now
    for s, following in zip(scenes, scenes[1:]):
        if following['act'] != s['act']: s['pause'] = PAUSE
    return scenes


# ---------------------------------------------------------------- spoken words
ONES = {w: i for i, w in enumerate('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split())}
TENS = {w: 10 * i for i, w in enumerate('- - twenty thirty forty fifty sixty seventy eighty ninety'.split()) if w != '-'}
SPOKEN = [('Forgery GPT', 'ForgeryGPT'), ('Diff Forensics', 'DiffForensics'), ('I M D 2020', 'IMD2020'), ('NIST sixteen', 'NIST16'),
          ('A U C', 'AUC'), ('F one', 'F1'), ('U Net', 'U-Net'), ('Adam W', 'AdamW'), ('Vicuna seven B', 'Vicuna-7B')]


def bare(s): return re.sub(r'[^a-z0-9]', '', s.lower())


def timed(speech, words, times, until):
    """Give every word of the punctuated script the moment it is spoken."""
    import difflib
    script = speech.split()
    if not script: return []
    a, b = [bare(w) for w in script], [bare(w) for w in words]
    at = [None] * len(a)
    for i, j, n in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(n): at[i + k] = times[j + k]
    start = times[0] if times else 0
    if at[0] is None: at[0] = start
    i = 0
    while i < len(at):
        if at[i] is None:
            j = i
            while j < len(at) and at[j] is None: j += 1
            z = at[j] if j < len(at) else until
            for k in range(i, j): at[k] = at[i - 1] + (z - at[i - 1]) * (k - i + 1) / (j - i + 1)
            i = j
        i += 1
    return list(zip(script, at))


def number(words):
    """'ninety one point four' -> '91.4'. None when the words are not one plain number."""
    w = [x for x in words if x != 'and']
    if 'point' in w:
        i = w.index('point'); head, tail = number(w[:i]) if i else '0', w[i + 1:]
        if head is None or not tail: return None
        if all(x in ONES and ONES[x] < 10 for x in tail): return head + '.' + ''.join(str(ONES[x]) for x in tail)
        return None
    if len(w) == 2 and w[0] == w[1] == 'twenty': return '2020'
    total = part = 0; last = None
    for x in w:
        if x in ONES:
            if last == 'one' or (last == 'ten' and not 0 < ONES[x] < 10): return None
            part += ONES[x]; last = 'one'
        elif x in TENS:
            if last in ('one', 'ten'): return None
            part += TENS[x]; last = 'ten'
        elif x == 'hundred': part = max(1, part) * 100; last = None
        elif x == 'thousand': total += max(1, part) * 1000; part = 0; last = None
        else: return None
    return str(total + part)


def tidy(tokens):
    """Spoken forms become the written forms a reader expects: 91.4%, AUC, F1, Figure 2."""
    known = set(ONES) | set(TENS) | {'hundred', 'thousand', 'point', 'and'}
    out, i = [], 0
    while i < len(tokens):
        j = i
        while j < len(tokens) and bare(tokens[j][0]) in known:
            j += 1
            if re.search(r'[.,;:?!]$', tokens[j - 1][0]): break
        while j > i and bare(tokens[j - 1][0]) == 'and': j -= 1
        run = [bare(t[0]) for t in tokens[i:j]]
        value = number(run) if run and run[0] != 'and' else None
        after = bare(tokens[j][0]) if j < len(tokens) else ''
        before = bare(out[-1][0]) if out else ''
        if value is not None and (len(run) > 1 or after == 'percent' or before in ('figure', 'table', 'stage', 'equation', 'quality')):
            tail = re.search(r'[.,;:?!]*$', tokens[j - 1][0])[0]
            text = f'{int(value):,}' if value.isdigit() and int(value) > 9999 else value
            if after == 'percent':
                tail = re.search(r'[.,;:?!]*$', tokens[j][0])[0]; text += '%'; j += 1
            out.append((text + tail, tokens[i][1])); i = j
        else:
            out.append(tokens[i]); i += 1
    for said, written in SPOKEN:
        parts = said.split(); i = 0
        while i + len(parts) <= len(out):
            got = [re.sub(r'[.,;:?!]+$', '', t[0]) for t in out[i:i + len(parts)]]
            if [g.lower() for g in got] == [p.lower() for p in parts]:
                tail = re.search(r'[.,;:?!]*$', out[i + len(parts) - 1][0])[0]
                out[i:i + len(parts)] = [(written + tail, out[i][1])]
            i += 1
    return out


def beats(tokens, until, least=3.2, most=9.5):
    """One camera idea per sentence. Very short sentences join the next one, long ones split at a comma."""
    rows, cur = [], []
    for n, (w, t) in enumerate(tokens):
        cur.append((w, t)); end = tokens[n + 1][1] if n + 1 < len(tokens) else until
        if re.search(r'[.?!]["”’)]?$', w) and end - cur[0][1] >= least: rows.append(cur); cur = []
    if cur:
        if rows and until - cur[0][1] < least: rows[-1] += cur
        else: rows.append(cur)
    out = []
    for n, row in enumerate(rows):
        end = rows[n + 1][0][1] if n + 1 < len(rows) else until
        cuts = [i for i, (w, t) in enumerate(row[:-3], 1) if w[-1] in ',;:.?!' and row[i][1] - row[0][1] >= least and end - row[i][1] >= least]
        if end - row[0][1] > most and cuts:
            i = min(cuts, key=lambda i: abs(row[i][1] - (row[0][1] + end) / 2)); out += [row[:i], row[i:]]
        else: out.append(row)
    return out


# ---------------------------------------------------------------- the printed page
STOP = set('the a an and or of to in on for with by from is are was were be been it its this that these those as at into than then we our they their you your can could how what which who when where why not no only one two three also each every more most does do did has have had if but about them his her there here use used using will would may might between over under both such same paper authors author reported report reports shows show figure table model method models'.split())


def stem(w):
    w = bare(w)
    for end in ('izations', 'ization', 'ations', 'ation', 'ings', 'ing', 'ies', 'ers', 'ed', 'es', 'er', 's'):
        if w.endswith(end) and len(w) - len(end) >= 4: return w[:-len(end)]
    return w


def terms(text): return {stem(w) for w in re.findall(r"[A-Za-z][A-Za-z0-9-]+", text) if len(w) > 2 and w.lower() not in STOP}


def union(boxes):
    b = list(boxes)
    return [min(x[0] for x in b), min(x[1] for x in b), max(x[2] for x in b), max(x[3] for x in b)]


def pad(b, x, y=None): y = x if y is None else y; return [b[0] - x, b[1] - y, b[2] + x, b[3] + y]
def inside(b, r, slack=2): return b[0] >= r[0] - slack and b[1] >= r[1] - slack and b[2] <= r[2] + slack and b[3] <= r[3] + slack


CAPTION = re.compile(r'(Fig(?:ure)?\.?|FIG(?:URE)?\.?|Table|TABLE|Tab\.)\s*([A-Z]?\d{1,2}|[IVX]{1,5})\s*(?:[.:|–—]|$|(?=[A-Z]{2,}))')
NUMERIC = re.compile(r'^[(~<>≤≥±+-]*\d*[.,]?\d+(?:[.,]\d+)?[%×x†‡*)KMG]*(?:±[\d.]+)?$')


class Sheet:
    """One page of the paper: passages, captions, tables and figures with their places in points."""
    def __init__(self, page):
        self.page, self.n = page, page.number + 1
        self.w, self.h = page.rect.width, page.rect.height
        self.words = [(list(w[:4]), w[4], w[5], w[6]) for w in page.get_text('words')]
        blocks = {}
        for box, text, b, l in self.words: blocks.setdefault(b, {}).setdefault(l, []).append((box, text))
        self.blocks = []
        for b, lines in blocks.items():
            rows = [lines[k] for k in sorted(lines)]; flat = [w for r in rows for w in r]
            text = ' '.join(t for _, t in flat); nums = sum(bool(NUMERIC.match(t)) for _, t in flat) / len(flat)
            prose = len(rows) >= 2 and len(flat) / len(rows) >= 5 and nums < .25
            self.blocks.append(dict(box=union(x for x, _ in flat), rows=rows, text=text, prose=prose, cap=CAPTION.match(text)))
        heights = sorted(b[3] - b[1] for b, *_ in self.words) or [10]
        self.body = heights[len(heights) // 2]
        self._places = self._sentences = self._labels = None

    def column(self, box):
        """Left and right edge of the column, or of the full text width, that a caption belongs to."""
        solid = [b['box'] for b in self.blocks if b['prose']] or [[self.w * .1, 0, self.w * .9, self.h]]
        left, right, mid = min(b[0] for b in solid), max(b[2] for b in solid), self.w / 2
        single = [b for b in solid if b[2] - b[0] > .62 * (right - left)]
        centre = (box[0] + box[2]) / 2
        if len(single) * 2 > len(solid) or abs(centre - mid) < .055 * self.w or box[2] - box[0] > .57 * self.w: return left - 4, right + 4
        return (left - 4, mid - 3) if centre < mid else (mid + 3, right + 4)

    @property
    def places(self):
        """{('table','3'): dict(box, caption, rows), ('figure','2'): ...}"""
        if self._places is None:
            self._places = {}
            for b in self.blocks:
                if not b['cap']: continue
                kind = 'table' if b['cap'][1][0:3].lower() == 'tab' else 'figure'
                got = self._table(b) if kind == 'table' else self._figure(b)
                if got and (kind, b['cap'][2]) not in self._places: self._places[kind, b['cap'][2]] = dict(got, caption=b['box'], page=self.n, kind=kind)
        return self._places

    def _rows(self, x0, x1, y0, y1):
        picked = sorted((w for w in self.words if w[0][0] >= x0 - 2 and w[0][2] <= x1 + 2 and w[0][1] >= y0 - 1 and w[0][3] <= y1 + 1), key=lambda w: (w[0][1] + w[0][3]) / 2)
        rows = []
        for box, text, *_ in picked:
            mid = (box[1] + box[3]) / 2
            if rows and abs(mid - rows[-1]['mid']) < .45 * (box[3] - box[1]): rows[-1]['cells'].append((box, text))
            else: rows.append(dict(mid=mid, cells=[(box, text)]))
        for r in rows: r['cells'].sort(key=lambda c: c[0][0]); r['box'] = union(c[0] for c in r['cells'])
        return rows

    def _table(self, b):
        x0, x1 = self.column(b['box']); best = None
        walls = [o['box'] for o in self.blocks if o is not b and (o['cap'] or o['prose']) and o['box'][2] > x0 + 5 and o['box'][0] < x1 - 5]
        for down in (True, False):
            if down: a, z = b['box'][3], min([w[1] for w in walls if w[1] >= b['box'][3] - 2] + [self.h * .95])
            else: a, z = max([w[3] for w in walls if w[3] <= b['box'][1] + 2] + [self.h * .05]), b['box'][1]
            rows = self._rows(x0, x1, a, z); keep = []
            for r in rows if down else rows[::-1]:
                edge = keep[-1]['box'] if keep else b['box']
                if (r['box'][1] - edge[3] if down else edge[1] - r['box'][3]) > 2.6 * self.body: break
                keep.append(r)
            data = lambda r: len(r['cells']) > 1 and any(NUMERIC.match(t) for _, t in r['cells'][1:])
            while down and keep and not data(keep[-1]): keep.pop()
            score = sum(bool(NUMERIC.match(t)) for r in keep for _, t in r['cells'])
            if score >= 4 and len(keep) >= 2 and (best is None or score > best[0]):
                keep.sort(key=lambda r: r['mid']); best = (score, dict(box=union(r['box'] for r in keep), rows=keep))
        return best and best[1]

    def _figure(self, b):
        x0, x1 = self.column(b['box']); y = b['box'][1]
        tops = [o['box'][3] for o in self.blocks if o is not b and (o['cap'] or o['prose'] and len(o['text']) > 200) and o['box'][3] < y and o['box'][2] > x0 + 5 and o['box'][0] < x1 - 5]
        region = [x0, max(tops + [self.h * .045]), x1, y - 1]
        ink = [list(i['bbox']) for i in self.page.get_image_info()] + [list(d['rect']) for d in self.page.get_drawings()]
        ink = [i for i in ink if i[2] - i[0] > 12 and i[3] - i[1] > 8 and i[0] < x1 and i[2] > x0 and i[1] < region[3] and i[3] > region[1]]
        if not ink or region[3] - region[1] < 45: return None
        core = pad(union(ink), 14)
        box = union(ink + [w[0] for w in self.words if inside(w[0], region) and inside(w[0], core)])
        return dict(box=[max(region[0], box[0]), max(region[1], box[1]), min(region[2], box[2]), min(region[3], box[3])])

    @property
    def sentences(self):
        if self._sentences is None:
            self._sentences = []
            for b in self.blocks:
                if not b['prose'] or b['cap']: continue
                cur = []
                for row in b['rows']:
                    for box, text in row:
                        cur.append((box, text))
                        if re.search(r'[a-z0-9)\]][.?!]$', text) and not re.search(r'\b(al|Fig|Eq|vs|e\.g|i\.e|etc)\.$', text): self._add(cur, b); cur = []
                self._add(cur, b)
        return self._sentences

    def _add(self, words, block):
        if len(words) < 6: return
        lines = []
        for box, text in words:
            if lines and abs(lines[-1][-1][0][1] - box[1]) < 3 and box[0] >= lines[-1][-1][0][0]: lines[-1].append((box, text))
            else: lines.append([(box, text)])
        text = re.sub(r'(\w)- (\w)', r'\1\2', ' '.join(t for _, t in words))
        self._sentences.append(dict(text=text, lines=lines, block=block['box'], terms=terms(text)))

    def labels(self, place):
        """Words printed inside a figure, joined into labels. Uses the PDF text, or OCR when the figure is a picture."""
        key = tuple(round(v) for v in place['box']); self._labels = self._labels or {}
        if key not in self._labels:
            found = [(b, t) for b, t, *_ in self.words if inside(b, place['box'])]
            if len(found) < 4: found = read(self.page, place['box'])
            self._labels[key] = join(found)
        return self._labels[key]


def read(page, box):
    if not shutil.which('tesseract'): return []
    import pymupdf
    zoom = min(5, 3400 / max(box[2] - box[0], box[3] - box[1]))
    png = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=pymupdf.Rect(box), alpha=False).tobytes('png')
    try: text = subprocess.run(['tesseract', '-', '-', '--psm', '11', 'tsv'], input=png, capture_output=True, timeout=90, check=True).stdout.decode()
    except (subprocess.SubprocessError, OSError): return []
    out = []
    for r in csv.DictReader(io.StringIO(text), delimiter='\t', quoting=csv.QUOTE_NONE):
        word = (r.get('text') or '').strip()
        if len(bare(word)) < 2 or float(r['conf']) < 55: continue
        x, y, w, h = (int(r[k]) / zoom for k in ('left', 'top', 'width', 'height'))
        if h < 40: out.append(([box[0] + x, box[1] + y, box[0] + x + w, box[1] + y + h], word))
    return out


def join(words):
    lines = []
    for box, text in sorted(words, key=lambda w: (round((w[0][1] + w[0][3]) / 6), w[0][0])):
        for l in lines:
            h = l['box'][3] - l['box'][1]
            if abs((l['box'][1] + l['box'][3]) / 2 - (box[1] + box[3]) / 2) < .5 * h and -1 <= box[0] - l['box'][2] < .75 * h:
                l['box'] = union([l['box'], box]); l['text'] += ' ' + text; break
        else: lines.append(dict(box=list(box), text=text))
    lines.sort(key=lambda l: l['box'][1]); out = []
    for l in lines:
        for o in out:
            h = l['box'][3] - l['box'][1]; cx = lambda b: (b[0] + b[2]) / 2
            if o['n'] < 3 and 0 <= l['box'][1] - o['box'][3] < .55 * h and abs(cx(l['box']) - cx(o['box'])) < 1.2 * h:
                o['box'] = union([o['box'], l['box']]); o['text'] += ' ' + l['text']; o['n'] += 1; break
        else: out.append(dict(l, n=1))
    return [o for o in out if terms(o['text'])]


# ---------------------------------------------------------------- choosing the shot
def values(token):
    """How a spoken number may be printed: 91.4% -> 91.4, .914, 0.914"""
    token = token.strip('()').rstrip('.,;:?!')
    if not re.fullmatch(r'\d[\d,]*(?:\.\d+)?%?', token): return []                    # IMD2020 is a name, not a number
    v = re.sub(r'[^\d.]', '', token)
    if '.' not in v and len(v) < 3 and not token.endswith('%'): return []
    out = {v}
    try: f = float(v)
    except ValueError: return []
    if '%' in token or 1 < f <= 100 and '.' in v:
        places = len(v.split('.')[1]) + 2 if '.' in v else 2
        s = f'{f / 100:.{places}f}'; out |= {s, s.lstrip('0')}
    out |= {x + '0' for x in out if '.' in x}                                       # 0.53 may be printed as .530
    if f < 1: out |= {x.lstrip('0') for x in out}
    return out


def cell(text): return re.sub(r'[^\d.]', '', text).strip()


def row_label(row):
    name = []
    for box, text in row['cells']:
        if NUMERIC.match(text) and name: break
        if re.fullmatch(r'\[[\d, ]+\]|[✓✔✗×-]|[(\[]?\d{4}[)\]]?', text): continue
        name.append((box, text))
        if len(name) == 4: break
    return name


def cells(tokens, place, name):
    """Printed cells for the numbers in this sentence. A number printed in several rows counts only when one row is named."""
    said, out = terms(' '.join(t for t, _ in tokens)), []
    named = lambda row, words: bool(terms(' '.join(t for _, t in row_label(row))) & words)
    for n, (word, at) in enumerate(tokens):
        small = re.fullmatch(r'\d\d[.,;:?!]*', word); want = {word[:2]} if small else values(word)
        if not want: continue
        hits = [(r, c) for r in place['rows'] for c in r['cells'] if cell(c[1]) in want]
        told = [h for h in hits if named(h[0], said)] or ([] if small else [h for h in hits if named(h[0], {stem(name), 'ours', 'propos'})])
        if len(hits) > 1 or small: hits = told
        if len(hits) != 1: continue
        (r, c), label, unit = hits[0], row_label(hits[0][0]), []
        if '%' not in word and not re.search(r'[.,;:?!]$', word):
            for w, _ in tokens[n + 1:n + 5]:
                if re.search(r'\d', w) or not unit and bare(w) in STOP: unit = []; break
                unit.append(w.rstrip('.,;:?!'))
                if w[-1] in '.,;:?!': break
            else: unit = []
        text = re.sub(r'(?i)^\(?ours\)?$', name, ' '.join(t for _, t in label)[:34])
        out.append(dict(at=at, box=c[0], row=r['box'], value=re.sub(r'[.,;:?!]+$', '', word), label=' · '.join(filter(None, [text, ' '.join(unit)])), label_box=union(b for b, _ in label) if label else None))
    return out


def lines_for(sentence, said, most=4):
    """The few printed lines of a passage that carry the spoken point."""
    lines = sentence['lines']
    if len(lines) > most:
        weight = [len(terms(' '.join(t for _, t in l)) & said) for l in lines]
        i = max(range(len(lines) - most + 1), key=lambda i: (sum(weight[i:i + most]), -i)); lines = lines[i:i + most]
    return [union(b for b, _ in l) for l in lines]


def equation(sheet, no):
    for box, text, *_ in sheet.words:
        if text != f'({no})': continue
        x0, x1 = sheet.column(box)
        if box[2] > x1 - 25: return [x0 + 2, box[1] - 1.6 * sheet.body, x1 - 2, box[3] + 1.6 * sheet.body]


class Finder:
    def __init__(self, doc, name, fig=None):
        self.doc, self.name, self.sheets, self.used = doc, name, {}, Counter()
        self.fig = fig
        df = Counter(); n = 0
        for i in range(len(doc)):
            for s in self.sheet(i + 1).sentences: df.update(s['terms']); n += 1
        self.idf = lambda t: math.log((n + 1) / (df[t] + .5))
        self.where = {}
        for i in range(len(doc)):
            for key in self.sheet(i + 1).places: self.where.setdefault(key, i + 1)

    def sheet(self, n):
        if n not in self.sheets: self.sheets[n] = Sheet(self.doc[n - 1])
        return self.sheets[n]

    def title(self):
        s = self.sheet(1); spans = [(sp['size'], list(sp['bbox'])) for b in s.page.get_text('dict')['blocks'] for l in b.get('lines', []) if abs(l['dir'][0] - 1) < .01 for sp in l['spans'] if sp['text'].strip()]
        top = [x for x in spans if x[1][1] < s.h * .4]; size = max(x[0] for x in top)
        rows = []
        for _, b in sorted((x for x in top if x[0] > size - .8), key=lambda x: x[1][1]):
            if rows and abs(rows[-1][1] - b[1]) < 5: rows[-1] = union([rows[-1], b])
            else: rows.append(b)
        return dict(page=1, kind='title', box=pad(union(rows), 14, 40), marks=[dict(type='ink', boxes=rows)])

    def table(self, tokens, place, first):
        got = cells(tokens, place, self.name)
        if not got: return dict(page=place['page'], kind='table', box=pad(place['box'], 6), marks=[], facts=[])
        marks = [dict(type='ink', boxes=[pad(b, 3, 1.2)], at=min(g['at'] for g in got if g['row'] == b)) for b in {tuple(g['row']): g['row'] for g in got}.values()]
        marks += [dict(type='ring', boxes=[pad(g['box'], 4, .4)], at=g['at']) for g in got]
        tight = union([g['box'] for g in got] + [g['label_box'] for g in got if g['label_box']])
        wide = place['box']; need = wide[2] - wide[0] + 12 if wide[2] - wide[0] < 300 else max(170, tight[2] - tight[0] + 24); mid = (tight[0] + tight[2]) / 2
        x0 = max(wide[0] - 6, min(mid - need / 2, wide[2] + 6 - need)); high = max(95, tight[3] - tight[1] + 60); cy = (tight[1] + tight[3]) / 2
        box = [x0, max(wide[1] - 6, cy - high / 2), min(wide[2] + 6, x0 + need), min(wide[3] + 6, cy + high / 2)]
        facts = [dict(value=g['value'], label=g['label'], at=g['at']) for g in got if g['label']]
        return dict(page=place['page'], kind='table', box=box, marks=marks, facts=facts[:3])

    def figure(self, tokens, place, first):
        labels = self.sheet(place['page']).labels(place); found = []
        spoken = [(stem(t), at) for t, at in tokens if len(bare(t)) > 2 and t.lower() not in STOP]
        for l in labels:
            want = terms(l['text']); hit = [at for w, at in spoken if w in want]; got = want & {w for w, _ in spoken}
            if not got or len(got) < .6 * len(want): continue
            if len(want) == 1 and (len(next(iter(want))) < 4): continue
            found.append((len(got) + sum(map(len, got)) / 100, min(hit), l))
        found.sort(key=lambda f: (-f[0], f[1])); keep = []
        for score, at, l in found:
            if any(terms(l['text']) <= terms(k[2]['text']) for k in keep): continue
            keep.append((score, at, l))
        keep = sorted(keep[:3], key=lambda k: k[1]); fig = place['box']; w, h = fig[2] - fig[0], fig[3] - fig[1]
        whole = dict(page=place['page'], kind='figure', box=pad(fig, 5), marks=[dict(type='box', boxes=[pad(l['box'], 4, 3)], at=at) for _, at, l in keep])
        if first or not keep: return whole
        u = union(l['box'] for *_, l in keep); uw, uh = max(u[2] - u[0] + .16 * w, .46 * w), h + 10 if w > 1.9 * h else max(u[3] - u[1] + .3 * h, .62 * h)
        if uw > .8 * w: return whole
        cx, cy = (u[0] + u[2]) / 2, (u[1] + u[3]) / 2
        uh = min(uh, h + 10); x0, y0 = max(fig[0] - 5, min(cx - uw / 2, fig[2] + 5 - uw)), max(fig[1] - 5, min(cy - uh / 2, fig[3] + 5 - uh))
        return dict(whole, box=[x0, y0, x0 + uw, min(fig[3] + 5, y0 + uh)])

    def passage(self, tokens, pages, evidence='', loose=False):
        said = terms(' '.join(t for t, _ in tokens)); best = None; proof = bare(evidence)
        weight = sum(self.idf(t) for t in said) or 1
        for n in pages:
            for i, s in enumerate(self.sheet(n).sentences):
                same = said & s['terms']
                score = sum(self.idf(t) for t in same) / weight / (1 + max(0, len(s['terms']) - 14) / 40) if len(same) > 1 else 0
                if proof and (proof in bare(s['text'])): score += .3
                score -= .22 * self.used[n, i]
                if best is None or score > best[0]: best = (score, n, i, s)
        if not best or best[0] < .2 and not loose: return None
        score, n, i, s = best; sheet = self.sheet(n)
        if score < .2: col = sheet.column(s['block']); u = union(lines_for(s, said)); return dict(page=n, kind='text', box=[col[0], u[1] - 7 * sheet.body, col[1], u[3] + 7 * sheet.body], marks=[])
        self.used[n, i] += 1
        boxes = lines_for(s, said | terms(evidence)); col = sheet.column(s['block']); u = union(boxes)
        return dict(page=n, kind='text', box=[col[0], u[1] - 3.2 * sheet.body, col[1], u[3] + 3.2 * sheet.body], marks=[dict(type='ink', boxes=[pad(b, 1.5, .4) for b in boxes])])

    def shot(self, scene, tokens, first, last):
        """scene may carry region=dict(page, kind, box): a crop that was already checked by hand."""
        k, page = scene['k'], scene['page']; text = ' '.join(t for t, _ in tokens); region = scene.get('region')
        if region and region['kind'] == 'table' and 'rows' not in region:
            b = region['box']; region = dict(region, rows=self.sheet(region['page'])._rows(b[0], b[2], b[1], b[3]))
        if k == 'hook' and first and not region: return self.title()
        if region: return getattr(self, region['kind'])(tokens, region, first) if region['kind'] != 'equation' else dict(page=region['page'], kind='equation', box=region['box'], marks=[dict(type='box', boxes=[pad(region['box'], -4)])])
        if k == 'arch' and self.fig:
            got = self.figure(tokens, self.fig, first)
            if first or got['marks']: return got
            return self.passage(tokens, [page], scene.get('evidence', '')) or got
        named = re.search(r'(Figure|Fig\.|Table|Equations?|Eq\.)\s*([A-Z]?\d+|[IVX]+)\b', text + ' ' + scene.get('note', '') + ' ' + scene.get('title', ''))
        if named and named[1].startswith('Eq'):
            box = equation(self.sheet(page), named[2])
            if box: return dict(page=page, kind='equation', box=box, marks=[dict(type='box', boxes=[pad(box, -4)])])
        if named and not named[1].startswith('Eq'):
            key = ('table' if named[1] == 'Table' else 'figure', named[2])
            if key in self.where:
                n = self.where[key]; return getattr(self, key[0])(tokens, self.sheet(n).places[key], first)
        tables = [p for n in (page, page - 1, page + 1) if 0 < n <= len(self.doc) for (kind, _), p in self.sheet(n).places.items() if kind == 'table']
        if k in TABLES:
            for p in tables:
                if cells(tokens, p, self.name): return self.table(tokens, p, first)
        got = self.passage(tokens, [page], scene.get('evidence', '') if first else '')
        if got: return got
        if k in TABLES and tables and tables[0]['page'] == page: return self.table(tokens, tables[0], first)
        if k in ('arch', 'math', 'idea', 'new') and self.fig: return self.figure(tokens, self.fig, first)
        if not last or last['page'] != page or last['scene'] != scene['i']: return self.passage(tokens, [page], loose=True)


def roam(shot, n):
    """The same place for several sentences: look around inside it instead of holding still. Nothing is marked."""
    x0, y0, x1, y1 = shot['box']; w, h = x1 - x0, y1 - y0
    if shot['kind'] in ('figure', 'table'):
        side = w > 1.25 * h; part = (n - 1) % 3
        if part == 2: return shot
        if side: box = [x0, y0, x0 + .56 * w, y1] if part == 0 else [x1 - .56 * w, y0, x1, y1]
        else: box = [x0, y0, x1, y0 + .6 * h] if part == 0 else [x0, y1 - .6 * h, x1, y1]
        return dict(shot, box=box)
    return dict(shot, box=pad(shot['box'], 0, 34)) if n % 2 else shot


def direct(doc, rows, name, fig=None):
    """rows: narrated scenes with word times. Returns one shot per spoken idea."""
    find, shots, last, still, home = Finder(doc, name, fig), [], None, 0, None
    for scene in rows:
        end = scene['until'] - scene.get('pause', 0)
        tokens = tidy(timed(scene['speech'], scene['text'].split(), scene['words'], end))
        parts = beats(tokens, end)
        for n, part in enumerate(parts):
            got = find.shot(scene, part, n == 0, last)
            if not got: got = dict(home, marks=[], facts=[]) if last else find.title()
            same = home and home['page'] == got['page'] and max(abs(a - b) for a, b in zip(home['box'], got['box'])) < 6
            boxes = lambda s: [m['boxes'] for m in s['marks']]
            fresh = got['marks'] and not (same and boxes(home) == boxes(got))
            still = 0 if fresh or not same else still + 1
            if not same or fresh: home = got
            if still: got = roam(dict(got, marks=[]), still)
            last = dict(got, facts=got.get('facts', []), start=scene['at'] if n == 0 else part[0][1], end=parts[n + 1][0][1] if n + 1 < len(parts) else end,
                        tokens=part, act=scene['act'], k=scene['k'], title=scene['title'], note=scene.get('note', ''), scene=scene['i'])
            shots.append(last)
    return shots
