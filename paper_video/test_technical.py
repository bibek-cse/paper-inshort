import unittest
from evidence import Hold,pdf_source,document
from technical import SECTIONS,HERE
class SourceTests(unittest.TestCase):
    def test_rejects_unapproved(self):
        for paper in ({'arxiv':'../fake'},{'arxiv':'https://invalid'}):
            self.assertRaises(Hold,pdf_source,paper)
        self.assertRaises(Hold,document,{'lic':'unknown'})
    def test_base_story(self):
        """Every line needs its sentence in the PDF. A line without it is left out, a lost core part stops the film."""
        import story
        source='the unified detector reads speech and music clips with one frozen encoder'
        texts=['Abstract. We show that '+source+' and reaches 95.5% accuracy.','Another page about nothing.']
        line=lambda k,en,s=source:dict(k=k,en=en,q=[dict(s=s,sec='\u00a72.1 Method')])
        r=dict(lines=[dict(k='hook',en='Can one model hear every fake?'),line('abs','It reads all clips.'),line('problem','Fakes spread.'),line('idea','One encoder.','Notably, '+source+' overall'),
            line('arch','The encoder reads clips.'),line('why','One encoder is enough.'),dict(k='table',en='Table 4 of the paper shows the main results.',tab=4),line('result','It reaches 95.5% accuracy.'),
            line('result','It reaches 99.9% accuracy.'),line('new','An invented claim.','this sentence was never printed in the paper at all'),dict(k='hidden',en='We found no test on unseen data.'),dict(k='plot',en='Ahead in 9 of 9.')])
        got=story.base(r,texts,lambda *a:None)
        self.assertEqual([x['k'] for x in got],['hook','problem','idea','arch','math','result','limit'])
        self.assertEqual({x['page'] for x in got},{1})
        self.assertEqual(got[2]['evidence'],source)
        self.assertEqual(got[1]['note'],'Section 2.1 \u00b7 Method')
        said=' '.join(x['speech'] for x in got)
        for gone in ('99.9','invented','9 of 9'):self.assertNotIn(gone,said)
        self.assertRaises(Hold,story.base,r,['A PDF of something else.'],lambda *a:None)
    def test_added_scenes(self):
        """The larger model may add scenes, but nothing it does can stop the film or bring in a false number."""
        import story
        page='We train the detector on 237850 samples from the official training dataset for five epochs. Each batch of the dataset holds speech and music clips together. The learning rate of the training decays after every epoch.'
        speech='The detector learns from 237850 samples of the official training dataset. Each batch holds speech and music clips together, so the training never sees one type alone. The learning rate decays after every epoch, and this keeps the later training steps small and steady.'
        good=dict(proof=1,title='How the detector learns',speech=speech);log=lambda *a:None
        known=story.sentences([page],'train|dataset')
        self.assertEqual([p for p,_ in known],[1,1,1])
        self.assertEqual(story.check('training',good,known,[page],set())['page'],1)
        for bad in (dict(speech=speech.replace('237850','500000')),dict(speech=speech.replace('detector','ResNet detector')),dict(proof=9),dict(speech='Too short.'),
                    dict(speech='Bananas ripen quickly inside warm kitchens while gardeners water tulips beside quiet rivers every single morning before breakfast and nobody complains about muddy boots anymore because summer holidays finally arrived yesterday afternoon again.')):
            self.assertRaises(Hold,story.check,'training',dict(good,**bad),known,[page],set())
        self.assertRaises(Hold,story.check,'training',good,known,[page],{'howthedetectorlearns'})
        r=dict(t='Paper');scenes=[dict(k='hook',speech='Why?',title='Q')]
        def judge(*flags):
            return lambda prompt,tokens=0,schema=None:dict(checks=[dict(n=i,supported=f) for i,f in enumerate(flags,1)]) if 'checks' in schema['required'] else good
        yes,no=judge(True,True,True),judge(True,False,False)
        self.assertEqual([s['k'] for s in story.extra(r,scenes,[page],yes,log)],['training'])
        cut=story.extra(r,scenes,[page],judge(True,True,False),log)[0]['speech']      # only the sentence that adds something goes
        self.assertTrue(cut.startswith('The detector learns') and cut.endswith('one type alone.'),cut)
        self.assertEqual(story.extra(r,scenes,[page],judge(False,True,True),log),[])
        def dead(*a,**k):raise TimeoutError()
        def odd(*a,**k):return []
        for ask in (no,dead,odd):self.assertEqual(story.extra(r,scenes,[page],ask,log),[])
        clock=iter(range(0,10**6,10**4))
        self.assertEqual(story.extra(r,scenes,[page],yes,log,clock=lambda:next(clock)),[])
    def test_voice_entries_with_two_words(self):
        """The voice reported '95.58% Macro-F1' as one entry, which stopped the film of Beyond Speech."""
        from narrate import single
        from focus import timed
        events=single([(0.1,'It'),(0.4,'achieved'),(0.9,'95.58% Macro-F1'),(1.6,'today')])
        self.assertEqual([w for _,w in events],['It','achieved','95.58%','Macro-F1','today'])
        got=timed('It achieved 95.58% Macro-F1 today.',[w for _,w in events],[t for t,_ in events],2)
        self.assertEqual([t for _,t in got],[0.1,0.4,0.9,0.9,1.6])
    def test_publish_gate(self):
        import tempfile,json
        from pathlib import Path
        from technical import VOICE
        from publish import verify_full
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'demo.mp4'
            r={'arxiv':'2601.12345'}
            details=dict(voice=VOICE,pdf=pdf_source(r),figure=2,page=4,chapters='00:00 Start')
            r['technical']=details
            scenes=[dict(k=k,visual='architecture' if k=='arch' else 'page1',figure_page=4) for k in SECTIONS]
            manifest=path.with_suffix('.story.json')
            self.assertRaises(Hold,verify_full,r,path,600)
            manifest.write_text(json.dumps(dict(**details,scenes=scenes)))
            verify_full(r,path,600)
            self.assertRaises(Hold,verify_full,r,path,90)
            verify_full(r,path,110)
            manifest.write_text(json.dumps(dict(**details,scenes=[x for x in scenes if x['k']!='arch'])))
            self.assertRaises(Hold,verify_full,r,path,600)
            self.assertRaises(Hold,verify_full,dict(r,arxiv='2601.98765'),path,600)
    def test_reference_story(self):
        rows=[s.split('|') for s in (HERE/'forgerygpt.tsv').read_text().splitlines()]
        self.assertTrue(set(SECTIONS)<={x[0] for x in rows})
        self.assertGreater(sum(len(x[4].split()) for x in rows),1200)
        self.assertTrue(any(x[0]=='arch' and x[1]=='4' for x in rows))
if __name__=='__main__':unittest.main()
