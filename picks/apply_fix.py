"""picks/fix_src.txt ('từ loại nghĩa', '-' = bỏ từ) -> picks/out_fix.txt, đè lên out_auto.txt"""
from pathlib import Path
P = Path(__file__).parent
POS = {"n": "noun", "v": "verb", "a": "adjective", "p": "preposition"}
out = []
for l in (P / "fix_src.txt").read_text(encoding="utf-8").splitlines():
    if l.strip():
        w, p, m = l.split(" ", 2)
        out.append(f"{w.replace('_', ' ')}#{POS.get(p, p)}|{'-' if m == '-' else '=' + m}")
(P / "out_fix.txt").write_text("\n".join(out), encoding="utf-8")
print(len(out), "nghĩa sửa tay")
