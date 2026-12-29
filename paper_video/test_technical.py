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
    def test_reference_story(self):
        rows=[s.split('|') for s in (HERE/'forgerygpt.tsv').read_text().splitlines()]
        self.assertTrue(set(SECTIONS)<={x[0] for x in rows})
        self.assertGreater(sum(len(x[4].split()) for x in rows),1200)
        self.assertTrue(any(x[0]=='arch' and x[1]=='4' for x in rows))
if __name__=='__main__':unittest.main()
