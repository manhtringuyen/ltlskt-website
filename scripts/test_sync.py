import copy,datetime as dt,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import sync_wordpress as s
from lxml import html

class SyncTests(unittest.TestCase):
    def test_sanitize(self):
        w={"link":"https://ltlskt-dhxd.com/2026/12/30/test/","content":{"rendered":'<p onclick="alert(1)">Nội dung <a href="javascript:alert(1)">x</a></p><script>bad</script><a href="https://drive.google.com/file/d/abc/view">Drive</a><div class="wp-block-file"><object data="bad"></object><a href="https://ltlskt.wordpress.com/wp-content/uploads/a.pdf">PDF</a></div>'}}
        def fake(u,root,files):files["assets/uploads/a.pdf"]=b"%PDF";return "assets/uploads/a.pdf"
        b=s.sanitize(w,"2026/12/30/test/index.html",Path("."),{}, {},fake)
        a=html.tostring(b,encoding="unicode")
        self.assertNotIn("onclick",a);self.assertNotIn("javascript:",a);self.assertNotIn("<script",a)
        self.assertIn("https://drive.google.com/file/d/abc/view",a)
        self.assertIn('src="../../../../assets/uploads/a.pdf#view=FitH"',a)
    def test_external_proxy(self):
        self.assertIsNone(s.media_url("https://i0.wp.com/example.org/wp-content/uploads/test.jpg"))
        self.assertEqual(s.media_url("https://i0.wp.com/ltlskt.wordpress.com/wp-content/uploads/test.jpg"),"https://ltlskt.wordpress.com/wp-content/uploads/test.jpg")
    def test_manifest_hash(self):
        self.assertEqual(s.blobsha(b"hello\n"),"ce013625030ba8dba906f756967f9e9ca394464a")
if __name__=="__main__":unittest.main()
