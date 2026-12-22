"""Dựng dist/ rồi kiểm tra. Chạy: python test_web.py (kèm node test_backend.js, node test_sync.js, node test_session.js, python test_server.py)"""
import json, re, sys
import build_web

sys.stdout.reconfigure(encoding="utf-8")
build_web.main()
D = build_web.OUT
text = {p.relative_to(D).as_posix(): p.read_text(encoding="utf-8") for p in D.rglob("*") if p.suffix in (".js", ".html", ".css")}
for name, t in text.items():
    for bad in ("SVN-", "/api/state", "progress.json", "server.py"):
        assert bad not in t, (name, bad)
for ref in re.findall(r'(?:src|href)="([^"#:]+)"', text["index.html"]):
    assert (D / ref).is_file(), ref
fonts = re.findall(r"url\(([^)]+)\)", text["fonts/playpen.css"])
assert fonts and all((D / "fonts" / f).is_file() for f in fonts), fonts
d = json.loads((D / "data.json").read_text(encoding="utf-8"))
ids = {i for s in d["sets"] for i in s["ids"]}
assert not build_web.HIDDEN & {s["id"] for s in d["sets"]} and ids == d["words"].keys()
assert {"b1", "toeic", "it", "nawl", "bsl"} <= {s["id"] for s in d["sets"]}
v = json.loads((build_web.ROOT / "vercel.json").read_text(encoding="utf-8"))
assert v["outputDirectory"] == "dist" and "default-src 'self'" in json.dumps(v)
api = {p.name for p in (build_web.ROOT / "api").iterdir()}
assert api == {"_lib.js", "account.js", "sync.js"}, f"api/ có file lạ, Vercel sẽ biến nó thành địa chỉ công khai: {api}"
print("bản web: đạt")
