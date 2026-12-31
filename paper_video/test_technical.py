import unittest
from evidence import Hold,pdf_source,document
from technical import validate,SECTIONS,HERE
class SourceTests(unittest.TestCase):
    def test_rejects_unapproved(self):
        for paper in ({'arxiv':'../fake'},{'arxiv':'https://invalid'}):
            self.assertRaises(Hold,pdf_source,paper)
        self.assertRaises(Hold,document,{'lic':'unknown'})
    def test_number_and_page(self):
        texts=['The model reported accuracy of 80.4% on a held out split.']
        row=dict(page=1,evidence='model reported accuracy of',speech='The authors report 80.4% on this split. '+'word '*25,title='Evaluation',note='Held out test')
        self.assertEqual(validate(row,texts)['page'],1)
        self.assertRaises(Hold,validate,dict(row,note='90.5%'),texts)
        self.assertRaises(Hold,validate,dict(row,evidence='A completely invented quotation.'),texts)
        self.assertRaises(Hold,validate,dict(row,page=2),texts)
    def test_quotation_is_trimmed_to_what_is_printed(self):
        page='We train the unified detector on speech and music clips with a frozen encoder and a small head.'
        texts=['Nothing useful here at all.',page]
        row=dict(page=2,evidence='the unified detector on speech and music clips together',speech='word '*30,title='T',note='N')
        got=validate(dict(row),texts)
        self.assertEqual((got['evidence'],got['page']),('the unified detector on speech and music clips',2))
        self.assertEqual(validate(dict(row,page=1),texts)['page'],2)
        self.assertRaises(Hold,validate,dict(row,evidence='the unified detector on images and depth maps'),texts)
        self.assertRaises(Hold,validate,dict(row,page=1),['Empty.',page,page])
        self.assertRaises(Hold,validate,dict(row,note='91%'),texts)
    def test_only_rejected_scenes_are_written_again(self):
        import technical,itertools
        from unittest.mock import patch
        page='the challenge is that prior detectors handle only one audio type and fail on others. '
        asked=[]
        def writer(good):
            def model(prompt,schema):
                asked.append(list(schema['required']))
                return {k:dict(title=k[2:],note='n',speech='word '*30,page=1,evidence=page if good(i,len(asked)) else 'an invented quotation that is printed nowhere')
                        for i,k in enumerate(schema['required'])}
            return model
        r=dict(t='Paper',name='P',lines=[]);fig=dict(page=1,caption='c')
        with patch.object(technical,'app_context',lambda r:dict(lines=[])),patch('builtins.print'):
            with patch.object(technical,'model',writer(lambda i,n:n!=1 or i<3)):
                story=technical.generate(r,[page],fig)
            self.assertEqual([x['k'] for x in story][:5],['hook','problem','gap','idea','new'])
            self.assertEqual(len(story),18)
            self.assertEqual(asked[1],['4_idea','5_new'])
            self.assertEqual(len(asked),5)
            with patch.object(technical,'model',writer(lambda i,n:False)):
                self.assertRaises(Hold,technical.generate,r,[page],fig)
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
            self.assertRaises(Hold,verify_full,r,path,110)
            manifest.write_text(json.dumps(dict(**details,scenes=[x for x in scenes if x['k']!='arch'])))
            self.assertRaises(Hold,verify_full,r,path,600)
            self.assertRaises(Hold,verify_full,dict(r,arxiv='2601.98765'),path,600)
    def test_reference_story(self):
        rows=[s.split('|') for s in (HERE/'forgerygpt.tsv').read_text().splitlines()]
        self.assertTrue(set(SECTIONS)<={x[0] for x in rows})
        self.assertGreater(sum(len(x[4].split()) for x in rows),1200)
        self.assertTrue(any(x[0]=='arch' and x[1]=='4' for x in rows))
if __name__=='__main__':unittest.main()
