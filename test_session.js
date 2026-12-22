// Chạy: node test_session.js
const A = require("assert"), S = require("./static/session.js");
function rngOf(seed) { return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648); }
const words = {};
for (let i = 0; i < 30; i++) words["w" + i] = { w: "word" + i, pos: i % 3 ? "noun" : "verb", vi: "nghĩa " + (i % 25), en: "def " + i, ex: `Please say word${i} again.` };
const pool = Object.keys(words), ids = ["w0", "w1", "w2", "w3", "w4"];
const mk = (o = {}) => S.createSession({ words, ids, mode: "review", settings: S.DEFAULTS, pool, rng: rngOf(7), ...o });
const good = (s) => { const c = s.current(); return c.options ? c.options.findIndex((o) => o.ok) : c.word.w; };
const bad = (s) => { const c = s.current(); return c.options ? c.options.findIndex((o) => !o.ok) : "sai"; };

// Đúng hết: từng lượt đủ 5 từ, theo thứ tự nghĩa, từ, nghe, viết
let s = mk(), seen = [];
while (!s.done) { seen.push(s.current().type); A(s.answer(good(s)).correct); s.next(); }
A.deepStrictEqual(seen, S.STAGES.flatMap((t) => Array(5).fill(t)));
A.deepStrictEqual(s.results(), { right: ids, wrong: [] });
A.strictEqual(s.progress(), 1);

// Sai: giữ nguyên bước, quay lại cuối hàng, tiến độ không tăng
s = mk(); s.answer(bad(s)); A.strictEqual(s.answer(good(s)).correct, false, "không trả lời lại được"); s.next();
A.strictEqual(s.progress(), 0); A.strictEqual(s.current().id, "w1");
for (let i = 0; i < 4; i++) { s.answer(good(s)); s.next(); }
A.strictEqual(s.current().id, "w0"); A.strictEqual(s.current().type, "meaning");
for (let i = 0; i < 2; i++) { while (s.current().id !== "w0") { s.answer(good(s)); s.next(); } s.answer(bad(s)); s.next(); }
while (!s.done) { s.answer(good(s)); s.next(); }
A.deepStrictEqual(s.results().wrong, ["w0"]); A.strictEqual(s.results().right.length, 4);

// Sai đúng 2 lần vẫn tính là đúng
s = mk({ ids: ["w0"] }); for (let i = 0; i < 2; i++) { s.answer(bad(s)); s.next(); }
while (!s.done) { s.answer(good(s)); s.next(); }
A.deepStrictEqual(s.results(), { right: ["w0"], wrong: [] });
A.deepStrictEqual(S.INTERVALS, [1, 3, 7, 14, 30, 60]);

// Từ mới: có thẻ giới thiệu, lần viết đầu được nhìn từ
s = mk({ mode: "new" }); A.strictEqual(s.current().type, "intro");
while (s.current().type !== "write") { s.answer(good(s)); s.next(); }
A.strictEqual(s.current().copy, true);

// Lựa chọn: 4 đáp án khác nhau, đúng một đáp án đúng, không lẫn nghĩa của chính từ đó
for (let n = 1; n <= 500; n++) {
  s = mk({ rng: rngOf(n), ids: ["w" + (n % 30)] });
  for (const t of ["meaning", "word", "cloze"]) {
    const c = s.current(); A.strictEqual(c.type, t);
    A.strictEqual(new Set(c.options.map((o) => S.norm(o.text))).size, 4);
    A.strictEqual(c.options.filter((o) => o.ok).length, 1);
    for (const o of c.options) if (!o.ok) A(![c.word.vi, c.word.en, c.word.w].includes(o.text));
    s.answer(good(s)); s.next();
  }
}

// Bỏ qua từ, bỏ phần nghe
s = mk(); A.strictEqual(s.skip(), "w0"); s.skipListening(); seen = [];
while (!s.done) { seen.push(s.current().type); s.answer(good(s)); s.next(); }
A(!seen.includes("listen")); A(!s.results().right.includes("w0")); A.strictEqual(seen.length, 16);
s = mk({ ids: ["w0"] }); s.skip(); A(s.done); A.deepStrictEqual(s.results(), { right: [], wrong: [] });
s = mk({ settings: { ...S.DEFAULTS, review: { listen: 1 } } }); s.skipListening(); A(s.done);
A.deepStrictEqual(s.results(), { right: [], wrong: [] }, "chưa trả lời gì thì không lên level");

// Level và lịch ôn
const now = new Date(2026, 11, 22, 23, 30).getTime(), day = (d) => new Date(2026, 11, 22 + d).getTime();
let st = { words: { a: { lv: 1, due: 0, n: 1 }, b: { lv: 6, due: 5, n: 9 }, c: { lv: 5, due: now + 1, n: 3 } }, skipped: { z: true } };
const before = JSON.stringify(st);
A.deepStrictEqual(S.dueIds(st, ["b", "a", "c", "z", "a"], now), ["a", "b"]);
A.deepStrictEqual(S.newIds(st, ["a", "q", "z"]), ["q"]);
const r = S.applyResult(st, { right: ["a", "b", "q"], wrong: ["c"] }, now);
A.strictEqual(JSON.stringify(st), before, "không sửa state cũ");
A.deepStrictEqual(r.words.a, { lv: 2, due: day(3), n: 2 }); A.deepStrictEqual(r.words.b, { lv: 6, due: day(60), n: 10 });
A.deepStrictEqual(r.words.q, { lv: 1, due: day(1), n: 1 }); A.strictEqual(r.words.c.lv, 1);
A.strictEqual(r.days["2026-12-22"], 4); A.strictEqual(S.streak(r, now), 1); A.strictEqual(S.streak(r, day(1)), 1); A.strictEqual(S.streak(r, day(2)), 0);

{
  const W1 = { a: { w: "cat", vi: "mèo", en: "pet", pos: "noun" } }, c = S.createSession({ words: W1, ids: ["a"], mode: "review", settings: { ...S.DEFAULTS, review: { meaning: 0, word: 0, listen: 0, write: 1 } } });
  A.deepStrictEqual(c.results().right, []); c.answer("dog"); A.deepStrictEqual(c.results().right, []); c.next();
  c.answer("cat"); A.deepStrictEqual(c.results().right, ["a"]); c.next(); A.deepStrictEqual(c.results().right, ["a"]);
}

// Điền vào câu: che được thì hỏi câu, không thì quay về chọn từ
A.strictEqual(S.clozeOf({ w: "run", ex: "I must run." }), ""); A.strictEqual(S.clozeOf({ w: "run", ex: "He ran to school yesterday." }), ""); A.strictEqual(S.clozeOf({ w: "run", ex: "" }), "");
A.strictEqual(S.clozeOf({ w: "stop", ex: "The bus stopped near my house." }), "The bus ___ near my house.");
{
  const W = { a: { w: "cat", vi: "mèo", en: "pet", pos: "noun", ex: "" } }, one = { ...S.DEFAULTS, practice: { cloze: 1 } };
  A.strictEqual(S.createSession({ words: W, ids: ["a"], mode: "practice", settings: one }).current().type, "word");
  const c = S.createSession({ words, ids: ["w0"], mode: "practice", settings: one, pool }); A.strictEqual(c.current().prompt, "Please say ___ again.");
  c.answer(bad(c)); c.next(); c.answer(good(c)); c.next(); A.deepStrictEqual(c.results(), { right: [], wrong: ["w0"] }, "luyện thêm: sai một lần là sai"); A.strictEqual(c.wrongOf("w0"), 1);
}

// Luyện thêm: có tính ngày học và điểm từng dạng, không đổi mức nhớ hay lịch ôn
{
  const p = S.applyResult(st, { right: ["a"], wrong: ["c"], miss: { a: 0, c: 1 }, marks: { "cloze/1": 1, "cloze/0": 1 } }, now, { practice: true });
  A.deepStrictEqual(p.words, st.words); A.strictEqual(p.days["2026-12-22"], 2); A.deepStrictEqual(p.miss, { c: 1 }); A.deepStrictEqual(S.hardIds(p), []);
  const q = S.applyResult(p, { right: [], wrong: ["c"], miss: { c: 9 }, marks: { "cloze/0": 2 } }, now, { practice: true });
  A.strictEqual(q.miss.c, 6); A.deepStrictEqual(S.hardIds(q), ["c"]); A.deepStrictEqual(S.hardIds({ ...q, skipped: { c: true } }), []);
  A.deepStrictEqual(S.accuracy(q, now, 30).cloze, { right: 1, total: 4 }); A.strictEqual(S.accuracy(q, day(30), 30).cloze.total, 0); A.strictEqual(S.accuracy(q, day(29), 30).cloze.total, 4);
  A.deepStrictEqual(S.applyResult(q, { right: [], wrong: [] }, day(91)).marks, {}); A.strictEqual(S.applyResult({ miss: { c: 1 } }, { right: ["c"], wrong: [], miss: { c: 0 } }, now).miss.c, undefined);
}
// Số liệu
{
  const f = S.forecast({ words: { a: { due: 0 }, b: { due: now }, c: { due: day(1) }, d: { due: day(13) }, e: { due: day(14) }, z: { due: 0 } }, skipped: { z: true } }, ["a", "a", "b", "c", "d", "e", "z", "la"], now, 14);
  A.deepStrictEqual(f.map((x) => x.n), [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  const H = { days: { "2026-12-22": 4, "2026-12-20": 1, "2026-12-08": 9 } }, l = S.history(H, now, 14);
  A.strictEqual(l.length, 14); A.strictEqual(l[13].n, 4); A.strictEqual(l[11].n, 1); A.strictEqual(l.reduce((x, y) => x + y.n, 0), 5);
  A.strictEqual(S.longest({ days: { "2026-12-31": 1, "2027-01-01": 2, "2027-01-02": 1, "2027-01-05": 1, "2027-01-06": 0 } }), 3); A.strictEqual(S.longest({}), 0);
  const B = (x, sets = [{ ids: ["w0", "w1"] }]) => S.badges(x, sets, words).filter((y) => y.done).map((y) => y.id);
  A.deepStrictEqual(B({}), []); A.deepStrictEqual(B({ words: { w0: {}, la: {} } }), []); A.deepStrictEqual(B({ words: { w0: {}, w1: {} }, best: { match: 19999 } }), ["set", "match"]);
  A.deepStrictEqual(B({ words: Object.fromEntries(pool.slice(2, 12).map((i) => [i, {}])), best: { match: 20000 } }), ["w10"]);
}

// Định nghĩa không được lộ từ
A.strictEqual(S.hide("If you negotiate, negotiating is what negotiators do.", "negotiate"), "If you ___, ___ is what ___ do.");
A.strictEqual(S.hide("You run; running a car is not caring.", "run"), "You ___; ___ a car is not caring.");
A.strictEqual(S.hide("A neural network is software.", "neural network"), "A ___ is software.");
A.strictEqual(S.hide("A vehicle, unlike care or cart.", "car"), "A vehicle, unlike care or cart.");

for (const [w, keep] of [["note", "not"], ["play", "place plan plant"], ["stay", "start state stand"], ["they", "the then"], ["copy", "copper cope"], ["star", "stare staring start"], ["plan", "plane plant"]])
  A.strictEqual(S.hide(keep, w), keep, w);
for (const [w, forms] of [["try", "tries tried trying"], ["die", "dies died dying"], ["stop", "stopped stopping stops"], ["visit", "visited visitor visiting"], ["note", "notes noted noting"], ["play", "plays played player"], ["happy", "happiness happily"], ["bus", "buses"], ["agree", "agreeing agreed agreement"], ["simple", "simply"], ["true", "truly"], ["travel", "travelled traveler"]])
  A.strictEqual(S.hide(forms, w), forms.split(" ").map(() => "___").join(" "), w);

// So đáp án, gợi ý
A.strictEqual(S.norm("  Don\u2019t   STOP "), "don't stop");
A.strictEqual(S.hint("program", 1), "p_o_r_m"); A.strictEqual(S.hint("program", 2), "progra_"); A.strictEqual(S.mask("a bc"), "* **");

// Lưu tiến độ: server giả có rev như server.py
(async () => {
  let disk = { rev: 0, words: {}, days: {}, starred: {}, skipped: {} }, mode = "ok";
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const tab = () => {
    const t = { state: copy(disk) };
    t.store = S.createStore({
      load: async () => copy(disk), get: () => t.state, set: (x) => { t.state = x; },
      send: async (x) => {
        x = copy(x);
        if (mode === "down") throw new Error("down");
        if ((x.rev || 0) !== disk.rev) throw Object.assign(new Error("stale"), { stale: true });
        disk = { ...x, rev: disk.rev + 1 };
        if (mode === "lost") throw new Error("mất phản hồi");
        return disk.rev;
      },
    });
    t.right = (id) => t.store.change((x) => S.applyResult(x, { right: [id], wrong: [] }, now));
    return t;
  };
  const one = tab(), two = tab();
  one.right("a"); one.store.save(); one.right("b"); await one.store.save(); // hai từ xong sát nhau
  A.deepStrictEqual([disk.words.a.lv, disk.words.b.lv, disk.days["2026-12-22"]], [1, 1, 2]);
  two.right("a"); two.store.change((x) => { x.skipped.z = true; }); two.store.change((x) => { x.starred.y = true; }); // tab cũ: giữ cả kết quả, bỏ qua lẫn sao
  await two.store.save();
  A.deepStrictEqual([disk.words.a.lv, disk.words.b.lv, disk.skipped, disk.starred], [2, 1, { z: true }, { y: true }]);
  mode = "lost"; two.right("c"); await A.rejects(two.store.save()); // đã ghi nhưng mất phản hồi
  mode = "ok"; two.right("d"); await two.store.save();
  A.deepStrictEqual([disk.words.c, disk.words.d.lv, disk.days["2026-12-22"]], [{ lv: 1, due: day(1), n: 1 }, 1, 5]);
  mode = "down"; two.right("e"); await A.rejects(two.store.save()); two.right("f"); await A.rejects(two.store.save()); // server tắt rồi bật lại
  mode = "ok"; await two.store.save(); await two.store.save();
  A.deepStrictEqual([disk.words.e.n, disk.words.f.n, disk.days["2026-12-22"]], [1, 1, 7]);
  A.deepStrictEqual(two.state, disk);
  A.equal(S.askVi({ w: "judo", vi: "võ judo", en: "a sport" }), "võ ___");
A.equal(S.askVi({ w: "radio", vi: "radio", en: "a radio plays sound" }), "a ___ plays sound");
A.equal(S.askVi({ w: "an", vi: "sự an ủi, bàn án", en: "x" }), "sự ___ ủi, bàn án");
console.log("session.js: OK");
})().catch((e) => { console.error(e); process.exit(1); });
