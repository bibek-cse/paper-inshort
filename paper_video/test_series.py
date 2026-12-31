import unittest, json, os, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from publish import queue,metadata
from render import FIRST,plan,KINDS,TARGET
class Series(unittest.TestCase):
    items=[dict(id=FIRST,kind='paper',w=1),dict(id='second',kind='paper',w=1),dict(id='ignored',kind='arch')]
    def stage(self,row,legacy=None):
        return next(queue(self.items,{FIRST:row},legacy or {},100))
    def test_thumbnail_queue(self):
        from thumbnails import pending
        state={FIRST:dict(full="aZ15LydDcaI"),"prior":dict(full="untouched"),"new":dict(full="v",cover_pending=True),"short":dict(teaser="s")}
        self.assertEqual(list(pending(state)),[FIRST,"new"])
        state[FIRST]["thumbnail"]="aZ15LydDcaI"
        state["new"]["cover_after"]=10**11
        self.assertEqual(list(pending(state)),[])
    def test_thumbnail_cannot_insert_or_change_another_channel(self):
        from unittest.mock import MagicMock,patch
        from tempfile import TemporaryDirectory
        import thumbnails
        api=MagicMock()
        state={FIRST:dict(full='verified',cover_pending=True)}
        lookup=api.videos.return_value.list.return_value.execute
        remote=dict(id='verified',snippet=dict(channelId='wrong'))
        lookup.return_value={'items':[remote]}
        send=api.thumbnails.return_value.set.return_value.execute
        denied=Exception()
        denied.resp=MagicMock(status=403)
        denied.content=b'{"error":{"errors":[{"reason":"forbidden"}]}}'
        send.side_effect=[denied,{'items':[{}]}]
        with TemporaryDirectory() as directory,patch('builtins.print'),patch.object(thumbnails,'save'),patch.dict(sys.modules,{'googleapiclient.http':MagicMock()}):
            path=Path(directory)/'test.jpg'
            path.write_bytes(bytes.fromhex('ffd8')+bytes(2048))
            self.assertFalse(thumbnails.attach(api,state,FIRST,path))
            api.thumbnails.assert_not_called()
            remote['snippet']['channelId']=thumbnails.CHANNEL
            self.assertFalse(thumbnails.attach(api,state,FIRST,path))
            self.assertEqual(state[FIRST]['cover_error'],'403 forbidden')
            self.assertEqual(list(thumbnails.pending(state)),[])
            self.assertEqual(list(thumbnails.pending(state,manual=True)),[FIRST])
            self.assertTrue(thumbnails.attach(api,state,FIRST,path))
            self.assertEqual(state[FIRST],dict(full='verified',thumbnail='verified'))
            self.assertEqual(list(thumbnails.pending(state,manual=True)),[])
            api.videos.return_value.insert.assert_not_called()

    def test_order(self):
        self.assertEqual(self.stage({}),(FIRST,'full'))
        self.assertEqual(self.stage({'full':'f'}),(FIRST,'education'))
        self.assertEqual(self.stage({'full':'f','education':'s'}),(FIRST,'teaser'))
        self.assertEqual(self.stage(dict.fromkeys(KINDS,'v')),('second','full'))
    def test_backlog_rotation(self):
        feed=[dict(id=str(i),kind='paper',added=i,w=1) for i in range(1,6)]
        done=dict.fromkeys(KINDS,'v')
        state={FIRST:done}
        def pick():return next(queue(feed,state,{},100))
        self.assertEqual(pick(),('1','full'))
        state['1']={'full':'f'}
        self.assertEqual(pick(),('1','education'))
        state['1']=done
        self.assertEqual(pick(),('5','full'))
        state['5']=done
        state['2']={'after':200}
        self.assertEqual(pick(),('3','full'))
    def test_short_waits_for_the_whole_story(self):
        feed=[dict(id='part',kind='paper',added=9),dict(id='whole',kind='paper',added=1,w=1)]
        state={FIRST:dict.fromkeys(KINDS,'v'),'z':dict.fromkeys(KINDS,'v')}
        self.assertEqual(next(queue(feed,state,{},100)),('whole','full'))
        state['part']={'full':'f'}
        self.assertEqual(next(queue(feed,state,{},100)),('whole','full'))
        feed[0]['w']=1
        self.assertEqual(next(queue(feed,state,{},100)),('part','education'))
    def test_whole_short_reaches_the_app(self):
        import publish,types,tempfile
        from unittest.mock import MagicMock,patch
        from whole_short import register,linked
        api=MagicMock()
        api.videos().insert().next_chunk.return_value=(None,{'id':'NEWVIDEO001'})
        api.videos().insert.reset_mock()
        api.videos().insert.return_value.next_chunk.return_value=(None,{'id':'NEWVIDEO001'})
        state={'second':{'full':'f'}};legacy={'posts':{'old':{'vid':'x','at':5}},'held':{}}
        with tempfile.TemporaryDirectory() as d,patch.dict(sys.modules,{'googleapiclient.http':types.SimpleNamespace(MediaFileUpload=MagicMock()),
              'googleapiclient.errors':types.SimpleNamespace(HttpError=RuntimeError)}),patch.object(publish,'STATE',Path(d)),patch.object(publish,'LOG',Path(d)/'paper-videos.json'),\
              patch.object(publish,'POSTS',Path(d)/'youtube.json'),patch.object(publish.subprocess,'run') as git,patch('builtins.print'),patch.dict(os.environ,{'YT_PER_DAY':'','YT_SERIES_PAUSED':'0'}):
            publish.upload(api,Path('x.mp4'),dict(title='T',description='D',world={'hi':{'title':'t'}}),state,'second','education',legacy,dict(title='T',dom='cv',arch=1))
            saved=json.loads((Path(d)/'youtube.json').read_text())
            self.assertIn('youtube.json',git.call_args_list[-2].args[0])
        body=api.videos().insert.call_args.kwargs
        self.assertEqual(body['part'],'snippet,status,localizations')
        self.assertNotIn('world',body['body']['snippet'])
        self.assertTrue(body['body']['status']['containsSyntheticMedia'])
        self.assertEqual(saved['posts']['second']['vid'],'NEWVIDEO001')
        self.assertGreater(saved['posts']['second']['at'],0)
        self.assertEqual(saved['posts']['old'],{'vid':'x','at':5})
        self.assertEqual(state['second'],{'full':'f','education':'NEWVIDEO001'})
        self.assertEqual(next(queue(self.items,{FIRST:dict.fromkeys(KINDS,'v'),**state},legacy,100)),('second','teaser'))
        register(legacy,'old','other',99,{})
        self.assertEqual(legacy['posts']['old']['vid'],'x')
        self.assertIn('watch?v=abc\n🔔',linked('a\n🔔 b','abc'))
    def test_holds(self):
        for row in ({'after':200},{'pending':'full'}):
            self.assertEqual(self.stage(row),('second','full'))
        self.assertEqual(self.stage({},dict(held={'video':FIRST})),('second','full'))
        self.assertEqual(self.stage({'full':'f'},dict(posts={FIRST:{'vid':'old'}})),(FIRST,'teaser'))
    def test_edits(self):
        lines=[dict(en='A clear research finding',k=k) for k in 'hook abs problem gap idea like arch arch why new result result limit end'.split()]
        rows=[[j,j*8+.2,j*8+7.8,[j*8+i+.2 for i in range(4)]] for j in range(len(lines))]
        r=dict(id='other',lines=lines,au_={'en':{'l':rows}},name='Method',t='Research',hook='Why?')
        self.assertRaises(ValueError,plan,r,'full')
        for k in TARGET:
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
            self.assertEqual(state[FIRST],{'full':'verified','cover_pending':True})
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

class Holds(unittest.TestCase):
    def run_main(self,clock,feed):
        """main() with every paper rejected. Returns (tried papers, state on disk after each hold)."""
        import publish,tempfile
        from evidence import Hold
        from unittest.mock import MagicMock,patch
        tried,saved=[],[]
        def reject(r,*a):
            tried.append(r['id']);clock[0]+=clock[1]
            raise Hold('no')
        with tempfile.TemporaryDirectory() as d:
            d=Path(d);(d/'r').mkdir();(d/'a').mkdir()
            (d/'reels.json').write_text(json.dumps(dict(items=feed)))
            (d/'youtube.json').write_text('{"posts":{}}')
            (d/'paper-videos.json').write_text(json.dumps({FIRST:dict.fromkeys(KINDS,'v')}))
            for x in feed:(d/'r'/(x['id']+'.json')).write_text(json.dumps(x))
            with patch.object(publish,'SOURCE',d),patch.object(publish,'STATE',d),patch.object(publish,'LOG',d/'paper-videos.json'),patch.object(publish,'OUT',d/'films'),\
                 patch.object(publish,'account',return_value=(MagicMock(),'u')),patch.object(publish,'recover'),patch.object(publish,'render',reject),\
                 patch.object(publish,'save',lambda state,posts=None:saved.append(sum('after' in v for v in state.values() if isinstance(v,dict)))),\
                 patch.object(publish.time,'time',lambda:clock[0]),patch('builtins.print'),\
                 patch.dict(os.environ,dict(MODE='publish',GITHUB_REF='refs/heads/main',ONLY='',FORMAT='all',GITHUB_EVENT_NAME='workflow_dispatch',PACED='',YT_PER_DAY='',YT_SERIES_PAUSED='')):
                publish.main()
        return tried,saved
    def test_licence_and_long_runs(self):
        feed=[dict(id='p%02d'%i,kind='paper',w=1,added=i,lic='CC BY 4.0' if i%2 else '') for i in range(30)]
        tried,saved=self.run_main([1798740000,900],feed)
        self.assertEqual(tried,['p01','p03','p05'])       # no paper without a licence, and a stop after 40 minutes
        self.assertEqual(saved,[1,2,3])                   # every hold is kept at once
        tried,_=self.run_main([1798740000,1],feed)
        self.assertEqual(len(tried),12)

class Pacing(unittest.TestCase):
    def test_six_a_day_spread_out(self):
        from pacing import allowed,record,DAY,IST
        from datetime import datetime
        from unittest.mock import patch
        start=int(datetime(2027,1,1,0,41,tzinfo=IST).timestamp())
        state={'daily':dict(date='2026-12-31',target=4,finished=[],uploads=2)}
        with patch.dict(os.environ,{'YT_PER_DAY':'3','YT_SERIES_PAUSED':'0'}):
            for day in range(4):
                hours=[]
                for hour in range(24):
                    now=start+day*DAY+hour*3600
                    if allowed(state,now)[0]:
                        record(state,str(day)+str(len(hours)//3),KINDS[len(hours)%3],now)
                        hours.append(hour)
                self.assertEqual(hours,[0,4,8,12,16,20])
                self.assertFalse(allowed(state,now,False)[0])
    def test_old_target_shrinks_today(self):
        from pacing import allowed,daily,IST
        from datetime import datetime
        now=int(datetime(2027,1,1,22,0,tzinfo=IST).timestamp())
        state={'daily':dict(date='2027-01-01',target=4,finished=[],uploads=6)}
        self.assertFalse(allowed(state,now)[0])
        self.assertEqual(daily(state,now)['target'],2)
    def test_both_jobs_fit_the_limit_of_youtube(self):
        import re
        from pacing import MAXIMUM
        text=(Path(__file__).parents[1]/'.github/workflows/youtube.yml').read_text()
        shorts=int(re.search(r"YT_PER_DAY \|\| '(\d+)'",text)[1])
        self.assertLessEqual(MAXIMUM*3+shorts,10)
    def test_clock_is_paced(self):
        from pacing import paced
        from unittest.mock import patch
        for event,flag,want in (('schedule','',True),('workflow_dispatch','false',False),('workflow_dispatch','true',True)):
            with patch.dict(os.environ,{'GITHUB_EVENT_NAME':event,'PACED':flag}):self.assertEqual(paced(),want)
    def test_limit_and_reduction(self):
        from pacing import daily,allowed,DAY
        state={}
        d=daily(state,100000)
        d.update(limited=True)
        state['cooldown']=100100
        self.assertFalse(allowed(state,100010)[0])
        self.assertEqual(daily(state,100000+DAY)['target'],2)
    def test_pause_and_rolling(self):
        from pacing import allowed
        from unittest.mock import patch
        with patch.dict(os.environ,{'YT_SERIES_PAUSED':'1'}):
            self.assertFalse(allowed({},1000)[0])
        self.assertFalse(allowed({'recent':[1000]*21},1001)[0])
    def test_partial_day(self):
        from pacing import record,daily,DAY
        state={}
        daily(state,100000)
        record(state,'paper','full',100000)
        record(state,'paper','education',100001)
        self.assertFalse(state['daily']['finished'])
        self.assertEqual(daily(state,100000+DAY)['target'],2)

if __name__=='__main__':unittest.main()

