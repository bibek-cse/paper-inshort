"""Who reads which part, and what happens without the secret. No model is needed."""
import os, subprocess, sys, tempfile, unittest, wave
from pathlib import Path
from unittest import mock
import numpy as np
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import myvoice, narrate

SHORT = 'hook abs problem problem gap gap arch arch arch arch why table chart plot result result new new hidden end'.split()
tone = lambda g: np.sin(np.arange(24000) / 20).astype(np.float32) * g


class Voices(unittest.TestCase):
    def test_turns_follow_the_parts(self):
        self.assertEqual(myvoice.turns(SHORT), [0, 1, 6, 7, 8, 9, 10, 16, 17, 19])
        self.assertEqual(myvoice.turns([]), [])

    def test_a_long_film_has_a_limit(self):
        sizes = [20] * len(SHORT); his = myvoice.turns(SHORT, sizes, 100)
        self.assertEqual(his, [0, 1, 16, 17, 19])

    def test_the_sample_leaves_the_environment(self):
        code = "import myvoice, os; print(myvoice.SAMPLE, 'VOICE_REFERENCE' in os.environ)"
        out = subprocess.run([sys.executable, '-c', code], cwd=HERE, env=dict(os.environ, VOICE_REFERENCE='abc'), capture_output=True, text=True).stdout
        self.assertEqual(out.split(), ['abc', 'False'])
        self.assertEqual(myvoice.read(['Hello.'], [0], 1), {})

    def test_film_with_two_voices(self):
        async def speak(line, path):
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=220:d=1.5,volume=.8', str(path)], check=True)
            return [(.1 * j, w) for j, w in enumerate(line.split())]
        scenes = [dict(k='hook', speech='Can it work?'), dict(k='problem', speech='It is hard.'), dict(k='end', speech='Now it works.')]
        mine = {0: (tone(.05), [('Can', 0, .2), ('it', .2, .4), ('work?', .4, .9)]), 2: (tone(.9), [('Now', 0, .2), ('it', .2, .4), ('works.', .4, .9)])}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(narrate, 'speak', speak), mock.patch.object(myvoice, 'read', lambda *a: mine):
            out = Path(d) / 'v.wav'; rows = narrate.synthesize(scenes, out); a = narrate.sound(out)
            self.assertEqual([r['own'] for r in rows], [True, False, True])
            self.assertAlmostEqual(rows[-1]['until'], len(a) / 24000, 2)
            parts = [myvoice.level(a[int(r['at'] * 24000):int(r['until'] * 24000)]) for r in rows]
            self.assertLess(max(parts) / min(parts), 1.1)
            self.assertEqual(rows[2]['text'], 'Now it works.')

    def test_credit_and_declaration(self):
        import publish
        r = dict(id='p-1', name='X', t='X: a paper', lines=[], lic='CC BY 4.0', hook='Why?')
        old = publish.metadata(r, 'teaser', 'v', None); new = publish.metadata(dict(r, au_=dict(en=dict(mine=[0]))), 'teaser', 'v', None)
        self.assertNotIn('own', old); self.assertIn('Edited PaperInShort narration.', old['description'])
        self.assertTrue(new['own']); self.assertIn(myvoice.CREDIT + '. Music:', new['description'])
        full = publish.metadata(dict(r, technical=dict(own=4, music=True, pdf='https://arxiv.org/pdf/1', figure=1, page=2, chapters='00:00 Start')), 'full', 'v', None)
        self.assertIn(myvoice.CREDIT + '. Music:', full['description']); self.assertNotIn('Emma', full['description'])


if __name__ == '__main__': unittest.main()
