"""Gộp các nguồn từ vựng mở trong raw/ thành static/data.json. Chạy: python build.py"""
import csv, gzip, json, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).parent
RAW = ROOT / "raw"
sys.stdout.reconfigure(encoding="utf-8")

POS = {"noun": "noun", "verb": "verb", "adj": "adjective", "adv": "adverb", "prep": "preposition",
       "pron": "pronoun", "det": "determiner", "conj": "conjunction", "intj": "interjection",
       "num": "number", "phrase": "phrase", "name": "name", "article": "determiner"}
LIST_POS = {"n": "noun", "v": "verb", "adj": "adjective", "adv": "adverb", "prep": "preposition"}
LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]

# Nghĩa chỉ dạng từ, không phải nghĩa để học
FORM_EN = re.compile(r"\b(plural|past tense|past participle|present participle|third[- ]person|comparative|"
                     r"superlative|alternative spelling|short(ened)? form|abbreviation) ?(form)?\b", re.I)
FORM_VI = re.compile(r"(số nhiều|quá khứ|phân từ|hiện tại|ngôi thứ|so sánh hơn|so sánh nhất|dạng viết|cách viết|xem thêm|^xem )", re.I)
BAD_EN = {"slang", "vulgar", "offensive", "Slang", "Vulgar", "old, no longer used", "Internet slang", "derogatory"}
# Nhãn chuyên ngành / hiếm trong ngoặc: "Bộm (nhiếp ảnh)" không phải nghĩa chính của abandon
DOMAIN_VI = re.compile(r"\((?:[^)]*\b)?(nhiếp ảnh|ho[áa] học|quân sự|hàng hải|pháp lý|y học|thực vật|động vật|toán|vật lý|"
                       r"âm nhạc|kỹ thuật|ngành|điện học|kiến trúc|thể dục|thể thao|sử học|từ hiếm|từ cổ|từ lóng|thông tục|"
                       r"tôn giáo|địa chất|địa lý|sinh vật|giải phẫu|ngôn ngữ|triết học|đánh bài|sân khấu|tiếng lóng|"
                       r"thơ ca|ê[- ]?cốt|thương nghiệp|chính trị|săn bắn|nghĩa cổ|nghĩa hiếm|từ mỹ|tin học)[^)]*\)", re.I)


def rows(fn):
    b = (RAW / fn).read_bytes()
    try:
        t = b.decode("utf-8-sig")
    except UnicodeDecodeError:  # TSL có "résumé" mã hóa cp1252
        t = b.decode("cp1252")
    return csv.DictReader(t.splitlines())


def clean_vi(g):
    g = re.sub(r"^\s*[,;.]\s*", "", g)
    g = re.sub(r"\s+([,;.)])", r"\1", g)
    g = re.sub(r"\(\s*\.{2,}\s*\)|\.{3,}", "…", g).strip(" .;,")
    return g[:1].lower() + g[1:] if g[1:2].islower() or g[1:2] == " " else g


def candidates(senses):
    """[(nghĩa, là_nghĩa_chuyên_ngành)]"""
    gs = []
    for s in senses:
        raw = " ".join(" ".join(s.get("glosses") or []).split())
        if not raw or FORM_VI.search(raw) or s.get("form_of"):
            continue
        g = clean_vi(raw)
        if 1 < len(g) <= 110 and not g.startswith(("như ", "(như)")) and g not in (x for x, _ in gs):
            gs.append((g, bool(DOMAIN_VI.search(raw) or s.get("topics"))))
    return gs


def default_vi(gs):
    common = [g for g, dom in gs if not dom] or [g for g, _ in gs]
    if not common:
        return ""
    out = common[0]
    if len(common) > 1 and len(out) + len(common[1]) <= 70:
        out += "; " + common[1]
    return out


def ipa(sounds):
    uk = us = plain = ""
    for s in sounds or []:
        v = re.sub(r"ˈə(?![ʊr˞ː])", "ə", s.get("ipa", ""))  # schwa không bao giờ mang trọng âm chính
        if not v:
            continue
        v = "/" + v.strip("/[] ") + "/"
        t = s.get("tags", [])
        if "UK" in t:
            uk = uk or v
        elif "US" in t:
            us = us or v
        elif not t:
            plain = plain or v
    return uk or plain, us or plain


def entries(name):
    with gzip.open(RAW / name, "rt", encoding="utf-8") as f:
        for line in f:
            if '"lang_code": "en"' in line:
                d = json.loads(line)
                if d.get("lang_code") == "en" and d.get("word") and d.get("pos") in POS:
                    yield d, POS[d["pos"]]


def load_en():
    out, sound = {}, {}
    for d, pos in entries("simple-extract.jsonl.gz"):
        w = d["word"]
        u, a = ipa(d.get("sounds"))
        old = sound.get(w, ("", ""))
        sound[w] = (old[0] or u, old[1] or a)
        if (w, pos) in out:
            continue
        for s in d.get("senses", []):
            g = " ".join(" ".join(s.get("glosses") or []).split())
            if (len(g) < 3 or " needs someone to" in g or len(g) > 220 or FORM_EN.search(g) or s.get("form_of")
                    or BAD_EN & set(s.get("raw_tags", []) + s.get("tags", []))):
                continue
            ex = [" ".join(e["text"].split()) for e in s.get("examples", []) if 8 < len(e.get("text", "")) <= 160]
            out[w, pos] = (g, ex[0] if ex else "")
            break
    return out, sound


def load_vi():
    senses, ex = defaultdict(list), {}
    for d, pos in entries("vi-extract.jsonl.gz"):
        k = d["word"], pos
        senses[k] += d.get("senses", [])
    out = {}
    for k, ss in senses.items():
        g = candidates(ss)
        if g:
            out[k] = g
            for s in ss:
                for e in s.get("examples", []):
                    if e.get("translation") and len(e.get("text", "").split()) >= 3:
                        ex.setdefault(k, (" ".join(e["text"].split()), " ".join(e["translation"].split()).strip(" .")))
    return out, ex


def load_picks(vi):
    """picks/*.txt: 'id|1,3' chọn nghĩa thứ 1 và 3; 'id|=nghĩa // định nghĩa Anh' là viết lại (phần Anh tùy chọn); 'id|-' là bỏ từ."""
    out = {}
    for f in sorted((ROOT / "picks").glob("out_*.txt")):
        for line in f.read_text(encoding="utf-8-sig").splitlines():
            i, _, v = line.strip().partition("|")
            if not v:
                continue
            if v == "-" or v[0] == "=":
                out[i] = v  # giữ dấu "=" để biết là nghĩa viết tay
            else:
                gs = [g for g, _ in vi.get(tuple(i.rsplit("#", 1)), [])][:9]
                out[i] = "; ".join(gs[int(n) - 1] for n in v.split(",") if 0 < int(n) <= len(gs))
    return out


def write_todo(todo, size=600):
    (ROOT / "picks").mkdir(exist_ok=True)
    items = list(todo.items())
    for n in range(0, len(items), size):
        lines = [f"{i} | {d[:130]} | " + " ".join(f"{j}) {g[:80]}" for j, g in enumerate(gs, 1)) for i, (d, gs) in items[n:n + size]]
        (ROOT / "picks" / f"in_{n // size:02}.txt").write_text("\n".join(lines), encoding="utf-8")
    print(len(items), "từ cần chọn nghĩa,", -(-len(items) // size), "file")


def main():
    en, sound = load_en()
    vi, viex = load_vi()
    picks = load_picks(vi)
    by_word = defaultdict(list)
    for w, pos in en:
        by_word[w].append(pos)
    words, sets, missing, todo = {}, [], {}, {}
    level = {}
    lists = {l: [] for l in LEVELS}
    topics = defaultdict(list)
    for fn in ("cefrj-vocabulary-profile-1.5.csv", "octanove-vocabulary-profile-c1c2-1.0.csv"):
        for r in rows(fn):
            for w in r["headword"].split("/"):
                w = w.strip()
                k = w, r["pos"].strip()
                if w and k not in level:
                    level[k] = r["CEFR"]
                    lists[r["CEFR"]].append(k)
                    if r.get("CoreInventory 1"):
                        topics[r["CoreInventory 1"].strip().capitalize()].append(k)

    def add(w, pos, en_def=None):
        k = w, pos
        d, ex = en.get(k, (en_def, ""))
        if not d:
            return None
        i = f"{w}#{pos}"
        todo[i] = (d, [g for g, _ in vi.get(k, [])][:9])
        meaning = picks.get(i) or default_vi(vi.get(k, []))
        if not meaning or meaning == "-":
            return None
        meaning, _, own = meaning.partition(" // ")
        d = re.sub(r"\s*\{[\[{].*$", "", d)  # rác mẫu Wiktionary
        hand, meaning = meaning.startswith("="), meaning.lstrip("=").strip()
        if own:
            d, ex = own, ""  # ví dụ cũ có thể thuộc nghĩa khác
        if meaning.count("(") != meaning.count(")"):  # ngoặc lệch sót từ Wiktionary
            meaning = re.sub(r"\s+", " ", re.sub(r"[()]", " ", meaning)).strip(" ,;")
        if i not in words:
            uk, us = sound.get(w, ("", ""))
            exvi = ""
            if not ex and not hand and k in viex:
                ex, exvi = viex[k]
            words[i] = dict(w=w, pos=pos, uk=uk, us=us, vi=meaning, en=d, ex=ex, exvi=exvi, lv=level.get(k, ""))
        return i

    def make(sid, name, group, desc, keys):
        ids = list(dict.fromkeys(filter(None, (add(*k) for k in keys))))
        missing[name] = f"{len(ids)}/{len(keys)}"
        if len(ids) >= 10:
            sets.append(dict(id=sid, name=name, group=group, desc=desc, ids=ids))

    # CNTT: tự soạn, giữ riêng id để không lẫn nghĩa phổ thông
    it_all, cur, it_sets = [], None, []
    for line in open(ROOT / "it_terms.txt", encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("="):
            cur = (line[1:].strip(), [])
            it_sets.append(cur)
            continue
        w, pos, v, d, ex = (x.strip() for x in line.split("|"))
        i = f"it:{w}#{pos}"
        assert i not in words, i
        parts = [sound.get(p, ("", "")) for p in w.split()]
        uk, us = ("/" + " ".join(p[n].strip("/") for p in parts) + "/" if all(p[n] for p in parts) else "" for n in (0, 1))
        words[i] = dict(w=w, pos=pos, uk=uk, us=us, vi=v, en=d, ex=ex, exvi="", lv=level.get((w, pos), ""))
        cur[1].append(i)
        it_all.append(i)
    src = "Claude soạn, IPA từ Simple English Wiktionary"
    sets.append(dict(id="it", name="Từ vựng CNTT (tất cả)", group="Chuyên ngành CNTT", desc=src, ids=it_all))
    for n, (name, ids) in enumerate(it_sets, 1):
        sets.append(dict(id=f"it{n}", name=f"CNTT: {name}", group="Chuyên ngành CNTT", desc=src, ids=ids))

    def from_words(ws, defs={}):
        ks = []
        for w in ws:
            d = defs.get(w)
            if d and d[0]:
                ks.append((w, d[0], d[1]))
            elif by_word.get(w):
                ks.append((w, by_word[w][0]))
            else:
                ks.append((w, "?"))
        return ks

    col = lambda fn: [r["Word"].strip() for r in rows(fn) if r["Word"].strip()]
    nawl = {}
    for r in rows("NAWL_12_with_en_definitions.csv"):
        nawl[r["Meanings"].strip()] = (LIST_POS.get(r["POS"].strip().rstrip("."), ""), r["English Definition"].strip())
    make("toeic", "TOEIC Service List", "Luyện thi", "TSL 1.2, Browne & Culligan", from_words(col("TSL_12_stats.csv")))
    make("nawl", "Từ vựng học thuật (NAWL)", "Luyện thi", "NAWL 1.2, Browne, Culligan & Phillips; hợp IELTS và môn học bằng tiếng Anh", from_words(nawl, nawl))
    make("bsl", "Tiếng Anh thương mại", "Luyện thi", "BSL 1.2, Browne & Culligan", from_words(col("BSL_120_stats.csv")))
    for l in LEVELS:
        make(l.lower(), f"Trình độ {l}", "Theo trình độ CEFR", "CEFR-J 1.5" if l < "C" else "Octanove C1/C2 1.0", lists[l])
    vn = {"Work and jobs": "Công việc và nghề nghiệp", "Education": "Giáo dục", "Objects and rooms": "Đồ vật và phòng ốc",
          "News, lifestyles and current affairs": "Tin tức và đời sống", "Food and drink": "Ăn uống",
          "Things in the town, shops and shopping": "Thành phố và mua sắm", "Travel and services vocab": "Du lịch và dịch vụ",
          "Hobbies and pastimes": "Sở thích", "Family life": "Gia đình", "Clothes": "Quần áo", "Leisure activities": "Giải trí",
          "Books and literature": "Sách và văn học", "Media": "Truyền thông", "Shopping": "Mua sắm",
          "Personal information": "Thông tin cá nhân", "Ways of travelling": "Phương tiện đi lại", "Arts": "Nghệ thuật"}
    for n, (t, ks) in enumerate(topics.items()):
        if t in vn:
            make("t-" + re.sub(r"\W+", "-", t.lower()), vn[t], "Theo chủ đề", "CEFR-J 1.5", ks)

    if "--todo" in sys.argv:
        write_todo(todo)
    for i, x in words.items():
        assert x["w"] and x["vi"] and x["en"], i
    assert len({s["id"] for s in sets}) == len(sets)
    (ROOT / "static").mkdir(exist_ok=True)
    out = ROOT / "static" / "data.json"
    out.write_text(json.dumps(dict(words=words, sets=sets), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    n = len(words)
    pct = lambda f: f"{sum(bool(x[f]) for x in words.values()) * 100 // n}%"
    print(f"{n} từ, {len(sets)} bộ, {out.stat().st_size // 1024} KB; IPA UK {pct('uk')}, US {pct('us')}, ví dụ {pct('ex')}")
    print(missing)


if __name__ == "__main__":
    main()
