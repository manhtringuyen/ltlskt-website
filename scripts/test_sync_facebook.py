import datetime as dt,json,tempfile,unittest,shutil
from pathlib import Path
from sync_facebook import PAGE,CONFIG,STATE,classify,wordpress_link,synchronize,build_body,TZ,clean_token
from storage_router import route,sha
HERE=Path(__file__).resolve().parent.parent
def p(**kwargs):
    return {'id':PAGE+'_12345','message':'Bài công khai gốc','created_time':'2027-01-02T01:00:00+00:00','permalink_url':'https://www.facebook.com/'+PAGE+'/posts/12345','from':{'id':PAGE},'is_published':True,'is_hidden':False,'privacy':{'value':'EVERYONE'},**kwargs}
class FacebookTests(unittest.TestCase):
    def test_token_cleaning(self):
        self.assertEqual(clean_token('  EAAfake\r\nTest  '),'EAAfakeTest')
        self.assertEqual(clean_token('{"access_token":"abc"}'),'')
    def test_wordpress_exclusion(self):
        for val in ['https://ltlskt-dhxd.com/bai','WWW.LTLSKT.WORDPRESS.COM/a','https://l.facebook.com/l.php?u=https%3A%2F%2Fltlskt-dhxd.com%2Fabc','https://i0.wp.com/ltlskt.files.wordpress.com/a','https://manhtringuyen.github.io/ltlskt-website/2027/01/02/bai-moi/']:
            self.assertTrue(wordpress_link(val));self.assertEqual(classify(p(message=val)),'wordpress')
        self.assertEqual(classify(p(attachments={'data':[{'type':'link','target':{'url':'https://ltlskt.wordpress.com/abc'}}]})),'wordpress')
        self.assertEqual(classify(p(message='https://example.org')),'eligible')
    def test_fail_closed(self):
        for patch in [{'is_hidden':True},{'is_published':False},{'privacy':{'value':'FRIENDS'}},{'privacy':{}},{'from':{'id':'wrong'}}]:
            self.assertEqual(classify(p(**patch)),'not-public')
        self.assertEqual(classify(p(attachments={'data':[{'type':'share','media_type':'link'}]})),'shared')
        self.assertEqual(classify(p(message='https://bit.ly/unknown')),'shared')
    def test_native_photo_and_no_reimport(self):
        photo={'media_type':'photo','type':'photo','media':{'image':{'src':'https://scontent.fbcdn.net/a.jpg'}}}
        item=p(attachments={'data':[photo]})
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            for path in ('index.html','tin-tuc/index.html','scripts/article-template.html',CONFIG,STATE):
                (root/path).parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(HERE/path,root/path)
            for path,data in [('data/posts.json',[]),('data/trash.json',{'items':[],'purged':[]})]:(root/path).write_text(json.dumps(data))
            now=dt.datetime(2027,1,2,tzinfo=TZ)
            staged,counts=synchronize(root,[item,p(id=PAGE+'_12346',message='https://ltlskt-dhxd.com/x')],now,lambda _: (b'image','jpg'))
            self.assertEqual(counts['new'],1);self.assertEqual(counts['wordpress'],1)
            class Repo:
                name='ltlskt-media-01';files={};size=0
                def upload(self,files):self.files={k:{'sha':sha(v)} for k,v in files.items()}
            result=route(staged,root,lambda names:[Repo()],state_path=STATE)
            post=json.loads(result['data/posts.json'])[0];self.assertIn(b'ltlskt-media-01/assets/uploads/fb-',result[post['path']])
            for path,b in result.items():(root/path).parent.mkdir(parents=True,exist_ok=True);(root/path).write_bytes(b)
            again,counts=synchronize(root,[item],now,lambda _: (b'image','jpg'))
            self.assertEqual(counts['new'],0);self.assertEqual(counts['duplicate'],1)
if __name__=='__main__':unittest.main()
