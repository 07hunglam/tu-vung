"""Chạy: python test_server.py"""
import http.client, json, re, subprocess, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).parent


class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        cls.f = Path(cls.dir.name) / "progress.json"
        cls.bak = cls.f.with_suffix(".bak.json")
        cls.p = subprocess.Popen([sys.executable, str(ROOT / "server.py"), "--port", "0", "--no-browser", "--data-dir", cls.dir.name],
                                 stdout=subprocess.PIPE, encoding="utf-8")
        cls.port = int(re.search(r":(\d+)/", cls.p.stdout.readline())[1])

    @classmethod
    def tearDownClass(cls):
        cls.p.terminate(); cls.p.wait(); cls.p.stdout.close(); cls.dir.cleanup()

    def req(self, m, path, body=None, **h):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        h = {k.replace("_", "-"): v for k, v in h.items()}
        if body is not None:
            h.setdefault("Content-Type", "application/json")
        c.request(m, path, body, h)
        r = c.getresponse()
        out = r.status, r.read()
        c.close()
        return out

    def test_state(self):
        self.assertEqual(self.req("GET", "/api/state"), (200, b"{}"))
        self.assertEqual(self.req("PUT", "/api/state", '{"a":"ngân hàng"}'.encode())[0], 200)
        self.assertEqual(json.loads(self.req("GET", "/api/state")[1]), {"a": "ngân hàng", "rev": 1})
        self.assertEqual(self.req("PUT", "/api/state", b'{"a":1}')[0], 409)  # tab cũ, thiếu rev
        self.assertEqual(self.req("PUT", "/api/state", b'{"a":2,"rev":1}')[0], 200)
        self.assertEqual(json.loads(self.bak.read_text("utf-8")), {"a": "ngân hàng", "rev": 1})
        before = self.f.read_bytes()
        for bad in (b"{", b"[1]"):
            self.assertEqual(self.req("PUT", "/api/state", bad)[0], 400)
        self.assertEqual(self.req("PUT", "/api/state", b"{}", Content_Type="text/plain")[0], 415)
        self.assertEqual(self.req("PUT", "/api/state", b"{}", Origin="http://evil.test")[0], 403)
        self.assertEqual(self.req("PUT", "/api/state", b"{}", Host="evil.test")[0], 403)
        self.assertEqual(self.req("PUT", "/api/state", None, Content_Type="application/json", Content_Length="99999999")[0], 413)
        self.assertEqual(self.f.read_bytes(), before)
        self.f.write_text("{hỏng", encoding="utf-8")
        good = self.bak.read_bytes()
        self.assertEqual(self.req("GET", "/api/state")[0], 500)
        self.assertEqual(self.req("PUT", "/api/state", b'{"rev":2}')[0], 500)
        self.assertEqual(self.f.read_text("utf-8"), "{hỏng")
        self.f.unlink()  # mất file chính nhưng còn bản sao: không được coi là chưa học gì
        self.assertEqual(self.req("GET", "/api/state")[0], 500)
        self.assertEqual(self.req("PUT", "/api/state", b"{}")[0], 500)
        self.assertEqual(self.bak.read_bytes(), good)

    def test_static(self):
        self.assertIn("Từ vựng của tôi", self.req("GET", "/")[1].decode())
        self.assertEqual(self.req("GET", "/", Host="evil.test")[0], 403)
        self.assertEqual(self.req("GET", "/api/state", Origin="http://evil.test")[0], 403)
        src = (ROOT / "server.py").read_text("utf-8")
        self.assertIn('Server(("127.0.0.1", a.port)', src)
        for p in ("/../server.py", "/%2e%2e/server.py", "/..%5cserver.py", "/progress.json"):
            code, body = self.req("GET", p)
            self.assertIn(code, (301, 404), p)
            self.assertNotIn(b"MAX_BODY", body, p)


if __name__ == "__main__":
    unittest.main()
