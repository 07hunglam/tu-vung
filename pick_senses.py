"""Chọn nghĩa Việt khớp nhất với định nghĩa Anh bằng model embedding đa ngữ (chạy trên máy).
Đọc picks/in_*.txt (tạo bởi build.py --todo), ghi picks/out_auto.txt.
Chạy: python pick_senses.py <thư mục chứa model.onnx và tokenizer.json>   (cần: onnxruntime "tokenizers<1" numpy)"""
import re, sys
from pathlib import Path
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer

sys.stdout.reconfigure(encoding="utf-8")
P = Path(__file__).parent / "picks"
M = Path(sys.argv[1])
tok = Tokenizer.from_file(str(M / "tokenizer.json"))
tok.enable_truncation(64)
tok.enable_padding(pad_id=1, pad_token="<pad>")
net = ort.InferenceSession(str(M / "model.onnx"))
need = {i.name for i in net.get_inputs()}


def embed(texts):
    order = sorted(range(len(texts)), key=lambda i: len(texts[i]))
    out = [None] * len(texts)
    for a in range(0, len(order), 64):
        idx = order[a:a + 64]
        enc = tok.encode_batch([texts[i] for i in idx])
        feed = {"input_ids": np.array([e.ids for e in enc], np.int64), "attention_mask": np.array([e.attention_mask for e in enc], np.int64)}
        if "token_type_ids" in need:
            feed["token_type_ids"] = np.zeros_like(feed["input_ids"])
        h = net.run(None, feed)[0]
        m = feed["attention_mask"][..., None]
        v = (h * m).sum(1) / m.sum(1)
        v /= np.linalg.norm(v, axis=1, keepdims=True)
        for i, x in zip(idx, v):
            out[i] = x
    return np.array(out)


rows = []
for f in sorted(P.glob("in_*.txt")):
    for line in f.read_text(encoding="utf-8").splitlines():
        i, d, c = line.split(" | ", 2)
        c = re.sub(r"^\s*1\) ", "", c)
        cands, n = [], 2
        while c:
            a, sep, c = c.partition(f" {n}) ")
            cands.append(re.sub(r"\([^)]*\)?", "", a).strip(" ;,") or a)
            n += 1
        if cands and cands[0].strip():
            rows.append((i, d, cands))
uniq = {}
for i, d, c in rows:
    for t in (d, i.rsplit("#", 1)[0], *c):
        uniq.setdefault(t, len(uniq))
E = embed(list(uniq))
out, weak = [], []
for i, d, c in rows:
    C = E[[uniq[t] for t in c]]
    # định nghĩa quyết định chính, bản thân từ hỗ trợ, nghĩa đứng trước trong từ điển được ưu tiên nhẹ
    s = 0.6 * C @ E[uniq[d]] + 0.4 * C @ E[uniq[i.rsplit("#", 1)[0]]] - 0.012 * np.arange(len(c))
    o = np.argsort(-s)
    pick = [o[0]]
    if len(o) > 1 and s[o[1]] > s[o[0]] - 0.06 and s[o[1]] > 0.45 and len(c[o[0]]) + len(c[o[1]]) < 60:
        pick.append(o[1])
    out.append(f"{i}|{','.join(str(k + 1) for k in pick)}")
    weak.append((float(s[o[0]]), i))
(P / "out_auto.txt").write_text("\n".join(out), encoding="utf-8")
(P / "weak.txt").write_text("\n".join(f"{s:.3f}\t{i}" for s, i in sorted(weak)), encoding="utf-8")
print(len(out), "từ;", sum(s < 0.4 for s, _ in weak), "từ điểm dưới 0.4")
