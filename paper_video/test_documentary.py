"""The edit must point at the right place on the page, and at nothing when it is not sure."""
import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pymupdf
import cinema, focus, technical
from evidence import Hold

PROSE = ['The proposed detector links local traces with language. It reads the', 'photograph twice and compares both results before it answers. Earlier', 'systems returned a score without any reason for the final decision.',
         'Compression removes the high frequency noise that many forensic', 'filters depend on. This limits their use on shared photographs.']


def paper():
    """A two-column page with prose, a captioned table and a labelled figure."""
    doc = pymupdf.open(); p = doc.new_page(width=612, height=792)
    p.insert_text((90, 80), 'TraceNet: Reading Edited Photographs', fontsize=17)
    for i, l in enumerate(PROSE): p.insert_text((50, 200 + 12 * i), l, fontsize=8)
    for i, l in enumerate(PROSE): p.insert_text((318, 500 + 12 * i), l.replace('detector', 'dataset'), fontsize=8)
    p.insert_text((110, 420), 'Table 1: Accuracy on three datasets.', fontsize=8)
    for i, row in enumerate((('Model', 'Acc', 'F1'), ('BaseNet', '71.2', '0.640'), ('OldNet', '80.4', '0.655'), ('TraceNet', '80.4', '0.791'))):
        for x, t in zip((60, 150, 220), row): p.insert_text((x, 440 + 13 * i), t, fontsize=8)
    for x, t in ((330, 'Image Encoder'), (450, 'Mask Decoder')):
        p.draw_rect((x - 8, 230, x + 80, 270)); p.insert_text((x, 253), t, fontsize=8)
    p.insert_text((320, 300), 'Figure 2: Overview of the TraceNet architecture.', fontsize=8)
    return pymupdf.open(stream=doc.tobytes(), filetype='pdf')


def scene(k, speech, page=1, note='', **more):
    words = speech.split()
    return dict(k=k, page=page, title='A title', note=note, speech=speech, text=speech, words=[.2 + .35 * i for i in range(len(words))], at=0, until=.6 + .35 * len(words), i=0, **more)


class Focus(unittest.TestCase):
    def setUp(self): self.doc = paper()
    def shots(self, *scenes):
        t = 0
        for i, s in enumerate(scenes): s.update(i=i, at=s['at'] + t, until=s['until'] + t, words=[w + t for w in s['words']]); t = s['until']
        fig = focus.Sheet(self.doc[0]).places['figure', '2']
        return focus.direct(self.doc, focus.acts(list(scenes)), 'TraceNet', fig)

    def test_passage(self):
        s, = self.shots(scene('problem', 'Earlier systems returned only a score, without any reason for the decision.'))
        self.assertEqual(s['kind'], 'text'); u = focus.union(s['marks'][0]['boxes'])
        self.assertTrue(u[2] < 306 and 200 < u[1] and u[3] < 235, u)

    def test_figure_part(self):
        s = self.shots(scene('arch', 'First, the image encoder reads the photograph from left to right.'))[-1]
        self.assertEqual(s['kind'], 'figure'); box = s['marks'][0]['boxes'][0]
        self.assertTrue(320 < box[0] < 335 and box[2] < 400, box)

    def test_cell(self):
        s = self.shots(scene('result', 'In the first table TraceNet reports an accuracy of 80.4 percent overall.'))[-1]
        self.assertEqual([f['label'].split(' ·')[0] for f in s['facts']], ['TraceNet'])
        self.assertEqual(len([m for m in s['marks'] if m['type'] == 'ring']), 1)

    def test_uncertain_number_is_not_marked(self):
        place = focus.Sheet(self.doc[0]).places['table', '1']
        self.assertEqual(focus.cells([('80.4%', 1), ('on', 2), ('average', 3)], place, 'Unrelated'), [])
        self.assertEqual(focus.cells([('99.9%', 1)], place, 'TraceNet'), [])

    def test_names_units_and_zeros(self):
        """Faults seen on the real ForgeryGPT tables."""
        self.assertEqual(focus.values('IMD2020,'), []); self.assertIn('.530', focus.values('0.53.')); self.assertIn('.914', focus.values('91.4%'))
        place = focus.Sheet(self.doc[0]).places['table', '1']
        got = focus.cells([(w, i) for i, w in enumerate('BaseNet falls from 71.2 to 0.64.'.split())], place, 'TraceNet')
        self.assertEqual([(g['value'], g['label']) for g in got], [('71.2', 'BaseNet'), ('0.64', 'BaseNet')])

    def test_camera_never_rests_long(self):
        """Many sentences about one figure still give changing views, and nothing is marked."""
        s = self.shots(scene('arch', 'Nothing here names a single part of it at all so far. Another remark follows without any name for a good while. A third remark goes on for a little bit longer again. The fourth remark is also quite general and rather long.'))
        self.assertGreaterEqual(len(s), 3)
        for a, b in zip(s, s[1:]): self.assertNotEqual((a['page'], a['box']), (b['page'], b['box']))
        self.assertEqual([m for x in s for m in x['marks']], [])

    def test_spoken_forms(self):
        say = lambda t: ' '.join(w for w, _ in focus.tidy([(w, i) for i, w in enumerate(t.split())]))
        self.assertEqual(say('Forgery GPT reports a pixel A U C of ninety one point four percent.'), 'ForgeryGPT reports a pixel AUC of 91.4%.')
        self.assertEqual(say('On I M D twenty twenty, F one falls from zero point five three six to zero point four three two.'), 'On IMD2020, F1 falls from 0.536 to 0.432.')
        self.assertEqual(say('seventy six thousand and thirteen forged pairs'), '76,013 forged pairs')
        self.assertEqual(say('two thousand and forty eight tokens in one epoch'), '2048 tokens in one epoch')
        self.assertEqual(say('Return to Figure two. Two paths and three planes.'), 'Return to Figure 2. Two paths and three planes.')

    def test_words_keep_time(self):
        got = focus.timed('A mask, then words.', ['A', 'mask', 'then', 'words'], [1, 2, 3, 4], 5)
        self.assertEqual(got, [('A', 1), ('mask,', 2), ('then', 3), ('words.', 4)])

    def test_acts_do_not_reopen(self):
        rows = focus.acts([dict(k=k) for k in 'hook problem gap result robust evaluation limit'.split()])
        self.assertEqual([r['act'] for r in rows][-3:], ['Under pressure', 'Under pressure', 'The weak spots'])
        self.assertEqual([('pause' in r) for r in rows], [True, False, True, True, False, True, False])

    def test_reviewed_script(self):
        """Every scene of the hand-checked script finds a shot, and changed tables stop the film."""
        doc = pymupdf.open()
        for n in range(1, 13):
            p = doc.new_page(width=612, height=792); [p.insert_text((50, 520 + 12 * i), l, fontsize=8) for i, l in enumerate(PROSE)]
            for name, page, at in (('TABLE I LOCALIZATION', 8, (60, 60)), ('TABLE II DETECTION', 9, (60, 60)), ('TABLE III ABLATION', 9, (60, 225)), ('TABLE IV VOCABULARY', 9, (60, 345)), ('TABLE VI ROBUSTNESS', 10, (320, 225))):
                if n == page:
                    p.insert_text(at, name, fontsize=8)
                    for i, row in enumerate((('Method', 'AUC', 'F1'), ('DiffForensics', '.911', '.510'), ('ForgeryGPT', '.914', '.530'))): [p.insert_text((at[0] + 80 * j, at[1] + 16 + 12 * i), t, fontsize=8) for j, t in enumerate(row)]
        rows = [l.split('|') for l in (technical.HERE / 'forgerygpt.tsv').read_text().splitlines()]
        scenes = [scene(k, s, int(p), n) for k, p, t, n, s in rows]; fig = dict(kind='figure', page=4, number=2, box=[40, 40, 570, 300])
        technical.regions(doc, scenes, fig); t = 0
        for i, s in enumerate(focus.acts(scenes)): s.update(i=i, at=t, until=s['until'] + t, words=[w + t for w in s['words']]); t = s['until']
        shots = focus.direct(doc, scenes, 'ForgeryGPT', fig)
        self.assertEqual({s['scene'] for s in shots}, set(range(len(scenes))))
        facts = [f for s in shots for f in s['facts']]
        self.assertIn(('91.4%', 'ForgeryGPT'), [(f['value'], f['label']) for f in facts]); self.assertIn(('91.1', 'DiffForensics'), [(f['value'], f['label']) for f in facts])
        self.assertRaises(Hold, technical.regions, pymupdf.open(stream=paper().tobytes(), filetype='pdf'), [dict(k='result', page=1, note='Table I · changed')], fig)


class Camera(unittest.TestCase):
    def test_film(self):
        """The camera never jumps, and a drawn frame shows the page, the marker and the words."""
        import numpy as np, skia, tempfile
        doc = paper(); rows = [scene('hook', 'Can you trust this photograph at all?'), scene('problem', 'Earlier systems returned only a score, without any reason for the final decision.')]
        t = 0
        for i, s in enumerate(focus.acts(rows)):
            pause = s.get('pause', 0); s.update(i=i, at=t, until=s['until'] + t + pause, words=[w + t for w in s['words']]); t = s['until']
        with tempfile.TemporaryDirectory() as d:
            pdf = Path(d) / 'p.pdf'; doc.save(pdf); shots = focus.direct(doc, rows, 'TraceNet')
            film = cinema.Film(cinema.edit(rows, shots, 'TraceNet', [(612, 792)], pdf, t + cinema.TAIL))
            self.assertEqual([s['kind'] for s in film.shots], ['title', 'card', 'text', 'card'])
            last = film.camera(0)
            for n in range(1, int(film.total * 30)):
                now = film.camera(n / 30); self.assertLess(max(abs(now[0] - last[0]), abs(now[1] - last[1])) * min(now[2], last[2]), 170); self.assertLess(abs(np.log(now[2] / last[2])), .25); last = now
            px = np.zeros((cinema.H, cinema.W, 4), np.uint8); s = skia.Surface(px, colorType=skia.kRGBA_8888_ColorType); film.draw(s.getCanvas(), rows[1]['until'] - .3)
            yellow = (px[..., 0] > 225) & (px[..., 1] > 190) & (px[..., 2] < 130)
            self.assertGreater(yellow.sum(), 9000); self.assertGreater((px[:, :700, :3].min(2) > 200).sum(), 3000)


if __name__ == '__main__': unittest.main()
