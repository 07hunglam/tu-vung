"""Dựng bản web tĩnh vào dist/ từ static/ và web/. Chạy: python build_web.py. Vercel tự chạy lệnh này mỗi lần push (xem vercel.json); api/ được Vercel dựng riêng"""
import json, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC, WEB, OUT = ROOT / "static", ROOT / "web", ROOT / "dist"
HIDDEN = set()  # id các bộ từ không đưa lên bản web
LICENSE = ("CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/. Đã gộp, lọc, rút gọn và viết lại một phần bằng AI từ: "
           "The CEFR-J Wordlist Version 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies (http://www.cefr-j.org/download.html), bản quyền Tono Laboratory, TUFS, dùng miễn phí nếu trích dẫn; "
           "Octanove Vocabulary Profile C1/C2 1.0, Octanove Labs (https://github.com/openlanguageprofiles/olp-en-cefrj); "
           "TOEIC Service List 1.2, Browne & Culligan (https://www.newgeneralservicelist.com/toeic-service-list); "
           "New Academic Word List 1.2, Browne, Culligan & Phillips (https://www.newgeneralservicelist.com/new-academic-word-list); "
           "Business Service List 1.2, Browne & Culligan (https://www.newgeneralservicelist.com/business-service-list); "
           "Simple English Wiktionary (https://simple.wiktionary.org); Wiktionary tiếng Việt (https://vi.wiktionary.org), trích qua https://kaikki.org")
PEN = '"Playpen Sans", "Segoe UI", system-ui, sans-serif'
ICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="8" y="4" width="48" height="56" rx="7" fill="#2748b8"/><rect x="18" y="14" width="30" height="20" rx="3" fill="#fff"/><path d="M23 21h20M23 27h13" stroke="#c4233c" stroke-width="3" stroke-linecap="round"/></svg>"""


NAV_SOURCES = '    <a href="#/sources"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 1 0 .1 0ZM12 11v6M12 7.4v.2"/></svg>Nguồn</a>\n'
NAV_ACCOUNT = '    <a href="#/account" id="acct"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a4 4 0 1 0 .1 0ZM4.5 20.5q1-6.5 7.5-6.5t7.5 6.5"/></svg>Đăng nhập</a>\n'  # menu điện thoại đủ 6 ô (Tự tạo bộ từ ẩn ở đó, mở từ Khám phá), nên Nguồn chuyển xuống trang chính và Cài đặt


def swap(text, old, new):
    if text.count(old) != 1:
        sys.exit(f"Cần đúng một chỗ khớp, thấy {text.count(old)}: {old}")
    return text.replace(old, new)


def data():
    d = json.loads((SRC / "data.json").read_text(encoding="utf-8"))
    sets = [s for s in d["sets"] if s["id"] not in HIDDEN]
    used = {i for s in sets for i in s["ids"]}
    assert used <= d["words"].keys(), "bộ từ trỏ tới từ không tồn tại"
    for sid, name in (("nawl", "New Academic Word List"), ("bsl", "Business Service List")):
        if sid not in HIDDEN and name not in LICENSE:
            sys.exit(f"Mở bộ {sid} thì phải thêm {name} vào LICENSE")
    return dict(license=LICENSE, words={i: x for i, x in d["words"].items() if i in used}, sets=sets)


def main():
    read = lambda p: p.read_text(encoding="utf-8")
    css, n = re.subn(r"(?m)^  --pen: .*;$", f"  --pen: {PEN};", read(SRC / "style.css"))
    if n != 1:
        sys.exit("Không thấy đúng một dòng --pen trong style.css")
    html = read(SRC / "index.html")
    html = swap(html, '<html lang="vi">', '<html lang="vi" data-build="web">')
    html = swap(html, "<title>Từ vựng của tôi</title>", '<title>Từ vựng tiếng Anh</title>\n<meta name="description" content="Học và ôn từ vựng tiếng Anh có nghĩa tiếng Việt, từ A1 đến C2, TOEIC và CNTT. Miễn phí, không cần tài khoản.">\n<meta name="theme-color" content="#2748b8" media="(prefers-color-scheme: light)">\n<meta name="theme-color" content="#5b3a22" media="(prefers-color-scheme: dark)">')
    html = swap(html, '<link rel="icon" href="data:,">', '<link rel="icon" href="icon.svg" type="image/svg+xml">\n<link rel="stylesheet" href="fonts/playpen.css">')
    html = swap(html, '<script src="backend.js"></script>', '<script src="backend.js"></script>\n<script src="sync.js"></script>\n<script src="account.js"></script>')
    html = swap(html, NAV_SOURCES, NAV_ACCOUNT)
    d = data()
    dump = lambda o, **k: json.dumps(o, ensure_ascii=False, **k)
    files = {"index.html": html, "style.css": css, "icon.svg": ICON, "data.json": dump(d, separators=(",", ":"))}
    copies = {n: SRC / n for n in ("app.js", "stats.js", "session.js", "doodles.js")} | {"backend.js": WEB / "backend.js", "sync.js": WEB / "sync.js", "account.js": WEB / "account.js"}
    copies |= {f"fonts/{p.name}": p for p in (WEB / "fonts").iterdir()}
    (OUT / "fonts").mkdir(parents=True, exist_ok=True)
    for name, text in files.items():
        (OUT / name).write_text(text, encoding="utf-8", newline="\n")
    for name, p in copies.items():
        shutil.copyfile(p, OUT / name)
    extra = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*") if p.is_file() and p.relative_to(OUT).parts[0] not in (".vercel", ".env.local", ".gitignore")} - files.keys() - copies.keys()
    if extra:
        print("CẢNH BÁO, file lạ trong dist/:", sorted(extra))
    print(f"dist/: {len(d['words'])} từ, {len(d['sets'])} bộ, data.json {(OUT / 'data.json').stat().st_size // 1024} KB")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
