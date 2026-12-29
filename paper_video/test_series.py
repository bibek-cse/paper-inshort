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
    def test_table(self):
        from render import result_table
        r={'tabs':[dict(lab='II',raw=[[{'t':'Method','r':2},{'t':'Test','c':2}],
           [{'t':'EER (%)'},{'t':'DCF'}],[{'t':'Model A'},{'t':'2.82'},{'t':'0.081'}],
           [{'t':'Model B'},{'t':'4.64'},{'t':'0.291'}]])]}
        self.assertEqual(result_table(r,'EER is 2.82%')['label'],'Test EER (%)')
        self.assertIsNone(result_table(r,'EER is 7.99%'))
    def test_reconcile(self):
        from unittest.mock import MagicMock,patch
        import publish
        a=MagicMock()
        a.playlistItems().list().execute.return_value={'items':[{'snippet':{
           'description':'PaperInShort/'+FIRST+'/full','resourceId':{'videoId':'verified'}}}]}
        state={FIRST:{'pending':'full'}}
        with patch.object(publish,'save') as save:
            publish.recover(a,'uploads',state)
            save.assert_called_once()
            self.assertEqual(state[FIRST],{'full':'verified'})
    def test_upload_limit(self):
        import publish,sys,types
        from unittest.mock import MagicMock,patch
        class Error(Exception):
            content=b'uploadLimitExceeded'
        api=MagicMock()
        api.videos().insert().next_chunk.side_effect=Error()
        state={FIRST:{},'recent':[]}
        with patch.dict(sys.modules,{'googleapiclient.http':types.SimpleNamespace(MediaFileUpload=MagicMock()),
              'googleapiclient.errors':types.SimpleNamespace(HttpError=Error)}),patch.object(publish,'save') as save:
            with patch('builtins.print'):
                publish.upload(api,'test.mp4',{},state,FIRST,'full')
            self.assertEqual(save.call_count,2)
            self.assertNotIn('pending',state[FIRST])
            self.assertGreater(state['cooldown'],0)
            self.assertNotIn('full',state[FIRST])
if __name__=='__main__':unittest.main()
