import json, tempfile, unittest
from pathlib import Path
from storage_router import route,sha,LIMIT
class Repo:
 def __init__(self,name,size=0):self.name=name;self.size=size;self.files={};self.uploads={}
 def upload(self,files):self.uploads.update(files)
class RoutingTest(unittest.TestCase):
 def test_image_pdf_and_state(self):
  a='assets/uploads/wp-test.jpg';b='assets/uploads/wp-test.pdf';p='2027/01/01/test/index.html'
  body=f'<img src="../../../../{a}"><iframe src="../../../../{b}#view=FitH"></iframe>'.encode()
  state={'posts':{'1':{'localBlob':sha(body)},'2':{'localBlob':'old'}}}
  files={a:b'image',b:b'pdf',p:body,'data/wp-sync-state.json':json.dumps(state).encode()}
  first=Repo('ltlskt-media-01',LIMIT);second=Repo('ltlskt-media-02');docs=Repo('ltlskt-documents')
  with tempfile.TemporaryDirectory() as d:
   result=route(files,Path(d),lambda n:[first,second] if 'ltlskt-media-01' in n else [docs])
  self.assertEqual(second.uploads,{a:b'image'});self.assertEqual(docs.uploads,{b:b'pdf'})
  self.assertNotIn(a,result);self.assertNotIn(b,result)
  self.assertIn(b'ltlskt-media-02/assets/uploads/wp-test.jpg',result[p]);self.assertIn(b'ltlskt-documents/assets/uploads/wp-test.pdf#view=FitH',result[p])
  self.assertEqual(json.loads(result['data/wp-sync-state.json'])['posts']['1']['localBlob'],sha(result[p]));self.assertEqual(json.loads(result['data/wp-sync-state.json'])['posts']['2']['localBlob'],'old')
 def test_verified_lossless_pair_only(self):
  a='assets/uploads/wp-old.jpg';first=Repo('ltlskt-media-01')
  first.files[a]={'sha':sha(b'optimized')}
  with tempfile.TemporaryDirectory() as d:
   root=Path(d);(root/'scripts').mkdir()
   (root/'scripts/legacy-optimized-shas.json').write_text(json.dumps({a:{'source':sha(b'original'),'destination':sha(b'optimized')}}))
   self.assertEqual(route({a:b'original'},root,lambda n:[first]),{})
   self.assertEqual(first.uploads,{})
   with self.assertRaises(RuntimeError):route({a:b'unverified'},root,lambda n:[first])
 def test_no_capacity(self):
  with tempfile.TemporaryDirectory() as d:
   with self.assertRaises(RuntimeError):route({'assets/uploads/wp-a.jpg':b'abc'},Path(d),lambda n:[Repo(n[0],LIMIT)])
if __name__=='__main__':unittest.main()
