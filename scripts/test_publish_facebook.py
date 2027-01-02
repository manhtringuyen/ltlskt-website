import unittest
from publish_facebook import process, payload, queued
P={"title":"Bài mới","summary":"Tóm tắt","source":"github","path":"2027/01/02/bai-moi/index.html","facebookPublishRequested":True}
class Tests(unittest.TestCase):
    def test_only_opt_in(self):
        self.assertEqual(queued([P,{**P,"source":"facebook"},{**P,"facebookPublishRequested":False}],{}),[P])
        self.assertTrue(payload(P)["link"].endswith(P["path"]))
    def test_claim_failure_never_posts(self):
        state={"posts":{}}
        def fail(s):raise RuntimeError("git failed")
        with self.assertRaises(RuntimeError):process(state,[P],"fake",fail,lambda p:True,lambda *_:self.fail("unexpected post"))
    def test_no_repeat_after_uncertain(self):
        state={"posts":{}}
        statuses=[]
        def save(s):statuses.append(s["posts"][P["path"]]["status"])
        def publish(*_):
            self.assertEqual(statuses,["claimed"])
            return {"status":"uncertain"}
        process(state,[P],"fake",save,lambda p:True,publish)
        process(state,[P],"fake",save,lambda p:True,lambda *_:self.fail("duplicate"))
        self.assertEqual(statuses,["claimed","uncertain"])
    def test_wait_until_live(self):
        state={"posts":{}}
        process(state,[P],"fake",lambda *_:self.fail("claimed early"),lambda p:False,lambda *_:self.fail("posted early"))
        self.assertFalse(state["posts"])
