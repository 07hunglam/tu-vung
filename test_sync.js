// Chạy: node test_sync.js. Hai máy giả lập, đi qua đúng api/sync.js; Redis là bản giả, hoặc bản thật nếu đặt KV_REST_API_URL
const A = require("assert"), S = require("./static/session.js"), createSync = require("./web/sync.js"), handler = require("./api/sync.js");
const alive = setTimeout(() => { console.error("test bị treo"); process.exit(1); }, 50000);
const REAL = !!process.env.KV_REST_API_URL, realFetch = globalThis.fetch;
const db = new Map(); let raw = "", maxLen = 0;
if (!REAL) {
  process.env.KV_REST_API_URL = "http://redis.gia"; process.env.KV_REST_API_TOKEN = "t";
  globalThis.fetch = async (u, o) => { // viết lại LUA bằng JS
    const [, , , key, , , , op, v, d] = JSON.parse(o.body), cur = db.get(key); let r;
    if (op === "del") { db.delete(key); r = ["ok"]; }
    else if (op === "new") { if (cur) r = ["stale"]; else { db.set(key, { v: "1", d }); r = ["ok", "1"]; } }
    else if (!cur) r = ["gone"];
    else if (op === "get") r = ["ok", cur.v, cur.d];
    else if (cur.v !== v) r = ["stale"];
    else { db.set(key, { v: String(+v + 1), d }); r = ["ok", String(+v + 1)]; }
    return { ok: true, status: 200, json: async () => ({ result: r }) };
  };
}
const api = async (body, headers = {}, method = "POST") => {
  const res = { statusCode: 0, setHeader() {}, end(t) { this.text = t; } };
  await handler({ method, headers: { host: "x.app", "content-type": "application/json", "x-real-ip": "1.2.3.4", ...headers }, body }, res);
  return { ok: res.statusCode === 200, status: res.statusCode, json: async () => JSON.parse(res.text) };
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const fill = (s) => ({ words: {}, skipped: {}, starred: {}, mySets: [], days: {}, custom: [], ...s, settings: { ...clone(S.DEFAULTS), ...s.settings } });
const DAY = 86400000, T = new Date(2026, 11, 22, 10).getTime();
async function device(init = {}) {
  const box = new Map(), d = { net: true, hook: null };
  d.box = box; d.crash = (x) => { disk = { ...clone(fill(x)), rev: disk.rev }; st = clone(disk); };
  let disk = clone(fill(init)), st = clone(disk);
  const store = S.createStore({ load: async () => clone(disk), send: async (x) => { if ((x.rev || 0) !== (disk.rev || 0)) throw Object.assign(new Error("stale"), { stale: true }); disk = { ...clone(x), rev: (x.rev || 0) + 1 }; return disk.rev; }, get: () => st, set: (x) => { st = x; } });
  d.sync = createSync({ get: () => st, change: store.change, save: store.save, fill, defaults: S.DEFAULTS, intervals: S.INTERVALS, storage: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) }, wait: 20, retry: 100000,
    http: async (o) => { if (!d.net) throw new Error("offline"); const b = JSON.parse(o.body); raw += o.body; maxLen = Math.max(maxLen, o.body.length); if (d.hook) await d.hook(b); const r = await api(b); if (d.lose === b.op) { d.lose = null; throw new Error("mất phản hồi"); } return r; } });
  d.do = async (fn) => { store.change(fn); await store.save(); };
  d.learn = (id, ok, day) => d.do((s) => S.applyResult(s, ok ? { right: [id], wrong: [] } : { right: [], wrong: [id] }, T + day * DAY));
  Object.defineProperty(d, "st", { get: () => st });
  return d;
}
const core = ({ rev, log, ...s }) => s;
(async () => {
  // Tạo mã, máy hai nhập mã (gõ thường, có khoảng trắng): gộp cả hai, không mất gì
  const a = await device(), b = await device();
  await a.learn("run#verb", true, 0); await a.do((s) => ({ ...s, mySets: ["b1"], custom: [{ id: "my-1", name: "Bí mật", words: { "my:my-1:x": { w: "x", vi: "x", en: "x" } } }], settings: { ...s.settings, newMax: 9 } }));
  await b.learn("cat#noun", true, 0); await b.do((s) => ({ ...s, mySets: ["it"] }));
  await a.sync.create(); const code = a.sync.code; A.match(code, /^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);
  await b.sync.join(" " + code.toLowerCase().replace(/-/g, " ")); await a.sync.now();
  A.deepStrictEqual(core(a.st), core(b.st)); A.deepStrictEqual(Object.keys(a.st.words).sort(), ["cat#noun", "run#verb"]);
  A.deepStrictEqual([...a.st.mySets].sort(), ["b1", "it"]); A.strictEqual(b.st.settings.newMax, 9); A.strictEqual(b.st.custom.length, 1);

  // Server không thấy mã lẫn nội dung
  for (const leak of [code, code.replace(/-/g, ""), "run#verb", "Bí mật", "newMax"]) A(!raw.includes(leak), leak);

  // Cùng một từ, hai máy học ngoại tuyến: lần học gần nhất thắng dù kết quả thấp hơn; số từ trong ngày cộng đúng
  await a.learn("run#verb", true, 1); await b.learn("run#verb", false, 2); await a.learn("dog#noun", true, 3); await b.learn("sun#noun", true, 3); await b.learn("sky#noun", true, 3);
  await a.sync.now(); await b.sync.now(); await a.sync.now();
  A.deepStrictEqual(core(a.st), core(b.st)); A.strictEqual(a.st.words["run#verb"].lv, 1); A.strictEqual(a.st.days[S.dayKey(T + 3 * DAY)], 3);
  const still = clone(core(a.st)); for (let i = 0; i < 3; i++) { await a.sync.now(); await b.sync.now(); } A.deepStrictEqual(core(b.st), still, "đồng bộ lặp lại không đổi gì");

  // Điểm từng dạng bài, từ hay sai, kỷ lục: hai máy ngoại tuyến cùng thêm thì cộng đúng, không cộng hai lần
  const ex = (d, miss, marks, best) => d.do((s) => ({ ...S.applyResult(s, { right: [], wrong: [], miss, marks }, T), best: { match: best } }));
  await ex(a, { "dog#noun": 3 }, { "word/1": 2 }, 30000); await a.sync.now(); await b.sync.now(); A.strictEqual(b.st.miss["dog#noun"], 3);
  await ex(a, { "dog#noun": 0 }, { "word/1": 1 }, 25000); await ex(b, { "dog#noun": 2 }, { "word/1": 4 }, 18000);
  for (let i = 0; i < 2; i++) { await a.sync.now(); await b.sync.now(); }
  A.deepStrictEqual(core(a.st), core(b.st)); A.strictEqual(a.st.marks[S.dayKey(T) + "/word/1"], 7); A.strictEqual(a.st.miss["dog#noun"], 4); A.strictEqual(a.st.best.match, 18000);

  // Tab còn chạy bản cũ đẩy lại số cũ: không kéo lùi thống kê và kỷ lục, hai chiều ra cùng kết quả
  {
    const M = (b, m, t) => a.sync.merge(b && fill(b), fill(m), fill(t), S.INTERVALS, S.DEFAULTS), d0 = "2026-12-22/word/1", now2 = { marks: { [d0]: 5, "2026-12-22/listen/0": 2 }, best: { match: 9000 } };
    const back = M(now2, now2, { marks: { [d0]: 3 }, best: { match: 30000 } }); A.deepStrictEqual([back.marks, back.best], [now2.marks, now2.best]);
    A.strictEqual(M({ marks: { [d0]: 5 } }, { marks: { [d0]: 6 } }, { marks: { [d0]: 3 } }).marks[d0], 6); A.strictEqual(M({ marks: { [d0]: 5 } }, { marks: { [d0]: 6 } }, {}).marks[d0], 6);
    A.deepStrictEqual(M({ marks: { "2026-09-22/word/1": 1, "2026-09-23/word/1": 1 } }, { marks: { [d0]: 1 } }, { marks: { "2026-09-22/word/1": 1, "2026-09-23/word/1": 1 } }).marks, { "2026-09-23/word/1": 1, [d0]: 1 }, "quá 90 ngày thì bỏ");
    A.deepStrictEqual(M({ marks: { "2026-09-23/word/1": 1 } }, { marks: { "2026-09-23/word/1": 1, [d0]: 1 } }, { marks: { "2026-09-23/word/1": 1 } }).marks, { "2026-09-23/word/1": 1, [d0]: 1 });
    A.deepStrictEqual(M(null, { marks: { abc: 1, [d0]: 1 } }, {}).marks, { [d0]: 1 }, "khóa lạ trong file sửa tay");
    // Mốc do bản cũ lưu không có goal và cloze: máy vừa cập nhật không được đè cài đặt máy kia đã chỉnh
    const { goal, ...oldS } = clone(S.DEFAULTS); delete oldS.new.cloze; delete oldS.review.cloze;
    const theirs = { ...clone(S.DEFAULTS), goal: 30, review: { ...S.DEFAULTS.review, listen: 3 } }, r = a.sync.merge({ ...fill({}), settings: oldS }, fill({}), fill({ settings: theirs }), S.INTERVALS, S.DEFAULTS);
    A.strictEqual(r.settings.goal, 30); A.strictEqual(r.settings.review.listen, 3);
  }

  // Xóa lan sang máy kia: bỏ sao, bỏ khỏi kho, xóa bộ tự tạo
  await a.do((s) => ({ ...s, starred: { "dog#noun": true } })); await a.sync.now(); await b.sync.now(); A(b.st.starred["dog#noun"]);
  await b.do((s) => ({ ...s, starred: {}, mySets: s.mySets.filter((x) => x !== "it"), custom: [] })); await b.sync.now(); await a.sync.now();
  A.deepStrictEqual(a.st.starred, {}); A.deepStrictEqual(a.st.mySets, ["b1"]); A.deepStrictEqual(a.st.custom, []);

  // Ghi chen giữa lúc đọc và ghi: thử lại, không mất bên nào
  await a.learn("one#noun", true, 4); await b.learn("two#noun", true, 4);
  let once = true; a.hook = async (m) => { if (m.op === "put" && once) { once = false; await b.sync.now(); } };
  // hai máy thật không chung khóa; ở đây chung tiến trình nên tạm bỏ khóa
  const locks = navigator.locks; Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
  await a.sync.now(); a.hook = null; await b.sync.now();
  A(a.st.words["two#noun"] && b.st.words["one#noun"]); A(!once);

  // Học tiếp đúng lúc đang đồng bộ
  a.hook = async (m) => { if (m.op === "get") { a.hook = null; await a.learn("mid#noun", true, 5); a.sync.touch(); } };
  await a.sync.now(); await new Promise((r) => setTimeout(r, 200)); await b.sync.now(); A(b.st.words["mid#noun"]);
  a.hook = async (m) => { if (m.op === "put") { a.hook = null; await a.learn("late#noun", true, 5); a.sync.touch(); } };
  await a.learn("x#noun", true, 5); await a.sync.now(); await new Promise((r) => setTimeout(r, 200)); await b.sync.now(); A(b.st.words["late#noun"]);
  Object.defineProperty(navigator, "locks", { value: locks, configurable: true });

  // Gửi tới nơi nhưng mất phản hồi, rồi đổi ý: không sống lại, không mất
  const star = (on) => (s) => { const x = { ...s.starred }; if (on) x["run#verb"] = true; else delete x["run#verb"]; return { ...s, starred: x }; };
  for (const on of [true, false]) {
    await a.do(star(on)); a.lose = "put"; await A.rejects(a.sync.now()); await a.do(star(!on)); await a.sync.now(); await b.sync.now();
    A.strictEqual(!!a.st.starred["run#verb"], !on); A.strictEqual(!!b.st.starred["run#verb"], !on);
    await a.do(star(!on)); await a.sync.now(); if (on) { await a.do(star(true)); await a.sync.now(); await b.sync.now(); }
  }

  // Máy hỏng dữ liệu (web/backend.js xóa mốc): lấy lại đủ từ server, máy kia không mất gì
  const full = clone(core(b.st)); a.crash({}); a.sync.rebase(); await a.sync.now(); await b.sync.now();
  A.deepStrictEqual(b.st.words, full.words); A.deepStrictEqual(a.st.words, full.words);

  // Nhập file cũ khi đang đồng bộ: gộp, không lùi máy kia
  await a.do((s) => ({ ...fill({ words: { "run#verb": { lv: 3, due: T - 90 * DAY, n: 1 } } }), rev: s.rev, log: s.log })); a.sync.rebase(); await a.sync.now(); await b.sync.now(); A.deepStrictEqual(b.st.words, full.words);

  // Server cài sai trả 404 lạ: giữ mã
  const odd = createSync({ get: () => a.st, change() {}, save: async () => {}, fill, defaults: S.DEFAULTS, intervals: S.INTERVALS, storage: { getItem: (k) => a.box.get(k) ?? null, setItem() {}, removeItem() { A.fail("không được bỏ mã"); } }, retry: 1e6, http: async () => ({ ok: false, status: 404, json: async () => { throw new Error("html"); } }) });
  await A.rejects(odd.now(), /đang lỗi/); A(odd.code);

  // Ngắt máy đúng lúc đang đồng bộ thì không tự nối lại
  const e = await device(); await e.sync.join(code);
  for (const op of ["get", "put"]) { await e.learn("e" + op + "#noun", true, 5); e.hook = async (m) => { if (m.op === op) { e.hook = null; e.sync.leave(); } }; await e.sync.now(); A.strictEqual(e.sync.code, null, op); await e.sync.join(code); }

  // Nhập file đúng lúc đang gửi: vẫn gộp, không xóa của máy kia
  const all = Object.keys(b.st.words);
  for (const op of ["get", "put"]) {
    await a.learn("im" + op + "#noun", true, 5); all.push("im" + op + "#noun");
    a.hook = async (m) => { if (m.op === op) { a.hook = null; await a.do((s) => ({ ...fill({ words: { "file#noun": { lv: 1, due: T, n: 1 } } }), rev: s.rev, log: s.log })); a.sync.rebase(); } };
    await a.sync.now(); await a.sync.now(); await b.sync.now(); if (op === "get") all.pop(); // từ chỉ có ở máy a và bị chính file thay trước khi gửi
    for (const w of [...all, "file#noun"]) A(b.st.words[w] && a.st.words[w], op + " " + w);
  }

  // Xóa mã cũ khi lượt cũ còn chạy, rồi tạo mã mới: mã mới còn nguyên
  const f = await device(); await f.sync.create(); let made;
  f.hook = async (m) => { if (m.op === "get") { f.hook = null; await f.sync.erase(); await f.sync.create(); made = f.sync.code; } };
  await f.sync.now().catch(() => {}); A.strictEqual(f.sync.code, made); A.strictEqual(f.sync.error, ""); await f.sync.erase();

  // Mất mạng: báo lỗi, tiến độ còn nguyên, có mạng lại thì gửi đủ
  a.net = false; await a.learn("net#noun", true, 6); await A.rejects(a.sync.now(), /mạng/); A(a.sync.dirty && a.st.words["net#noun"]);
  a.net = true; await a.sync.now(); await b.sync.now(); A(b.st.words["net#noun"]); A.strictEqual(a.sync.error, "");

  // Mã sai và mã đã xóa
  const c = await device(); await A.rejects(c.sync.join("abc"), /20 chữ/); await A.rejects(c.sync.join("0".repeat(20)), /Không tìm thấy/); A.strictEqual(c.sync.code, null);
  const kept = clone(core(b.st)); await a.sync.erase(); A.strictEqual(a.sync.code, null); await A.rejects(b.sync.now()); A.strictEqual(b.sync.code, null); A.match(b.sync.error, /vẫn còn/); A.deepStrictEqual(core(b.st), kept);

  // Cả 8.000 từ vẫn dưới giới hạn
  const words = {}; for (let i = 0; i < 8020; i++) words["word" + (i * 7919) + "#noun"] = { lv: 1 + (i * 31) % 6, due: T + ((i * 137) % 60) * DAY, n: i % 13 + 1 };
  const big = await device({ words }); await big.sync.create(); console.log("8.020 từ sau khi nén và mã hóa:", Math.round(maxLen / 1000), "KB"); const t0 = Date.now(); await big.sync.now(); await big.sync.erase(); A(Date.now() - t0 < 5000);

  // Đầu vào xấu
  const id = "a".repeat(64);
  for (const [want, body, hd, m] of [[405, {}, {}, "GET"], [415, {}, { "content-type": "text/plain" }], [403, {}, { origin: "https://evil.com" }], [400, null], [400, { op: "x", id }], [400, { op: "get", id: "../" }], [400, { op: "get", id: [id] }], [400, { op: "put", id, v: -1, d: "A".repeat(40) }], [400, { op: "put", id, v: 1, d: "<script>" + "A".repeat(40) }], [413, { op: "put", id, v: 1, d: "A".repeat(150001) }], [404, { op: "get", id }], [404, { op: "put", id, v: 1, d: "A".repeat(40) }]])
    A.strictEqual((await api(body, hd, m)).status, want, JSON.stringify([want, body && body.op]));
  if (REAL) { // chặn lạm dụng theo IP
    let last; for (let i = 0; i < 601; i++) last = await api({ op: "get", id }, { "x-real-ip": "9.9.9.9" });
    A.strictEqual(last.status, 429); A.strictEqual((await api({ op: "get", id }, { "x-real-ip": "8.8.8.8" })).status, 404);
  }
  globalThis.fetch = async () => { throw new Error("down"); }; const err = console.error; console.error = () => {}; A.strictEqual((await api({ op: "get", id })).status, 502); console.error = err;
  clearTimeout(alive); console.log("đồng bộ: đạt" + (REAL ? " (Redis chạy Lua thật)" : "")); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
