import unittest, json, os, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from publish import queue,metadata
from render import FIRST,plan,KINDS,TARGET
class Series(unittest.TestCase):
    items=[dict(id=FIRST,kind='paper'),dict(id='second',kind='paper'),dict(id='ignored',kind='arch')]
    def stage(self,row,legacy=None):
        return next(queue(self.items,{FIRST:row},legacy or {},100))
    def test_order(self):
        self.assertEqual(self.stage({}),(FIRST,'full'))
        self.assertEqual(self.stage({'full':'f'}),(FIRST,'education'))
        self.assertEqual(self.stage({'full':'f','education':'s'}),(FIRST,'teaser'))
        self.assertEqual(self.stage(dict.fromkeys(KINDS,'v')),('second','full'))
    def test_holds(self):
        for row in ({'after':200},{'pending':'full'}):
            self.assertEqual(self.stage(row),('second','full'))
        self.assertEqual(self.stage({},dict(held={'video':FIRST})),('second','full'))
        self.assertEqual(self.stage({'full':'f'},dict(posts={FIRST:{'vid':'old'}})),(FIRST,'teaser'))
    def test_edits(self):
        lines=[dict(en='A clear research finding',k=k) for k in 'hook abs problem gap idea like arch arch why new result result limit end'.split()]
        rows=[[j,j*8+.2,j*8+7.8,[j*8+i+.2 for i in range(4)]] for j in range(len(lines))]
        r=dict(id='other',lines=lines,au_={'en':{'l':rows}},name='Method',t='Research',hook='Why?')
        for k in KINDS:
            cut=plan(r,k)
            self.assertLessEqual(cut[-1]['until'],TARGET[k])
            self.assertEqual(cut[0]['k'],'hook')
            if k=='teaser':self.assertNotIn('result',[x['k'] for x in cut])
            if k!='full':self.assertIn('watch?v=full_id',metadata(r,k,'full_id',None)['description'])
if __name__=='__main__':unittest.main()
