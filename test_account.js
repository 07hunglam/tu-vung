// Chạy: node test_account.js. Đi qua đúng api/*.js. Redis là bản giả, hoặc bản thật nếu đặt KV_REST_API_URL (khi đó thử cả giới hạn lượt)
const A = require("assert"), S = require("./static/session.js"), createSync = require("./web/sync.js"), createAccount = require("./web/account.js");
const api = { "/api/sync": require("./api/sync.js"), "/api/account": require("./api/account.js") };
const alive = setTimeout(() => { console.error("test bị treo"); process.exit(1); }, 55000);
const REAL = !!process.env.KV_REST_API_URL, db = new Map(); let raw = "";
if (!REAL) {
  process.env.KV_REST_API_URL = "http://redis.gia"; process.env.KV_REST_API_TOKEN = "t";
  globalThis.fetch = async (u, o) => { // viết lại hai đoạn LUA bằng JS
    const [, , n, ...x] = JSON.parse(o.body), key = x[0], a = x.slice(n), cur = db.get(key), op = a[0]; let r;
    if (key.startsWith("acct:")) {
      const [, h, s, b, p, np] = a;
      if (op === "login") r = ["ok", ...(cur ? [cur.h, cur.s, cur.b] : ["", "", ""])];
      else if (op === "register") { if (cur) r = ["taken"]; else { db.set(key, { h, s, b, p: np }); r = ["ok"]; } }
      else if (!cur && op === "delete") r = ["ok"];
      else if (!cur || cur.p !== p) r = ["denied"];
      else if (op === "check") r = ["ok"];
      else { if (op === "delete") db.delete(key); else db.set(key, { h, s, b, p: np }); r = ["ok"]; }
    } else {
      const [, v, d] = a;
      if (op === "del") { db.delete(key); r = ["ok"]; }
      else if (op === "new") { if (cur) r = ["stale"]; else { db.set(key, { v: "1", d }); r = ["ok", "1"]; } }
      else if (!cur) r = ["gone"];
      else if (op === "get") r = ["ok", cur.v, cur.d];
      else if (cur.v !== v) r = ["stale"];
      else { db.set(key, { v: String(+v + 1), d }); r = ["ok", String(+v + 1)]; }
    }
    return { ok: true, status: 200, json: async () => ({ result: r }) };
  };
}
const RUN = Math.random().toString(36).slice(2, 8);
const post = async (path, body, ip = RUN, headers = {}) => {
  const res = { statusCode: 0, setHeader() {}, end(t) { this.text = t; } };
  await api[path]({ method: "POST", headers: { host: "x.app", "content-type": "application/json", "x-real-ip": ip, ...headers }, body }, res);
  return { ok: res.statusCode === 200, status: res.statusCode, json: async () => JSON.parse(res.text) };
};
const clone = (x) => JSON.parse(JSON.stringify(x)), T = Date.now();
const fill = (s) => ({ words: {}, skipped: {}, starred: {}, mySets: [], days: {}, custom: [], ...s, settings: { ...clone(S.DEFAULTS), ...s.settings } });
function device(ip) {
  const box = new Map(), d = { box, net: true, st: fill({}), lose: null };
  const http = (path) => async (o) => { if (!d.net) throw new Error("offline"); raw += o.body; const b = JSON.parse(o.body), r = await post(path, b, ip); if (d.limit === b.op) return { ok: false, status: 429, json: async () => ({ error: "limit" }) }; if (d.lose === b.op) { d.lose = null; if (d.cut) d.net = false; throw new Error("mất phản hồi"); } return r; };
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) };
  d.sync = createSync({ get: () => d.st, change: (f) => { d.st = f(d.st) || d.st; }, save: async () => {}, fill, defaults: S.DEFAULTS, intervals: S.INTERVALS, storage, wait: 1e6, retry: 1e6, http: http("/api/sync") });
  d.acc = createAccount({ sync: d.sync, storage, http: http("/api/account") });
  d.learn = (w) => { d.st = S.applyResult(d.st, { right: [w], wrong: [] }, T); };
  d.words = () => Object.keys(d.st.words).sort();
  return d;
}
const N = "lan." + RUN, P1 = "mèo ăn cá 99", P2 = "chó ăn xương 88";
(async () => {
  const a = device(), b = device();
  // Kiểm đầu vào ngay trên máy, chưa gửi gì
  for (const [n, p, re] of [["ab", P1, /Tên đăng nhập/], ["có dấu", P1, /Tên đăng nhập/], [N, "ngan", /8 ký tự/], [N, "12345678", /dễ đoán/], [N, "aaaaaaaaaa", /dễ đoán/], [N, "", /chưa nhập/]]) await A.rejects(a.acc.register(n, p), re);
  A.strictEqual(raw, "");
  // Đăng ký, đăng nhập ở máy hai (tên gõ hoa, thừa khoảng trắng): gộp tiến độ hai bên
  a.learn("run#verb"); await a.acc.register(N, P1); A.strictEqual(a.acc.name, N);
  b.learn("cat#noun"); await A.rejects(b.acc.login(N, "sai mật khẩu"), /Sai tên/); await A.rejects(b.acc.login("khong.co." + RUN, P1), /Sai tên/);
  A.strictEqual(b.acc.name, null); A.strictEqual(b.sync.code, null); A.deepStrictEqual(b.words(), ["cat#noun"]);
  await b.acc.login(" " + N.toUpperCase() + " ", P1); await a.sync.now();
  A.deepStrictEqual(a.words(), ["cat#noun", "run#verb"]); A.deepStrictEqual(b.words(), a.words());
  // Tên trùng: báo rõ, thử tên khác thì được
  const c = device(); await A.rejects(c.acc.register(N, P2), /đã có người dùng/); A.strictEqual(c.acc.name, null); A.strictEqual(c.sync.code, null, "đăng ký hỏng thì không đồng bộ ngầm");
  await c.acc.register(N + "2", P2); await A.rejects(c.acc.register(N + "3", P2), /đang đăng nhập/); A.deepStrictEqual(c.words(), []);
  // Đổi mật khẩu trên máy đang đăng nhập: máy kia bị đăng xuất nhưng giữ tiến độ, mật khẩu cũ hết dùng được
  b.learn("dog#noun"); a.learn("egg#noun"); await a.acc.password(P2); await a.sync.now(); A.strictEqual(a.acc.name, N);
  await A.rejects(b.sync.now()); A.strictEqual(b.acc.name, null); A.match(b.sync.error, /đăng xuất/); A(b.words().includes("dog#noun"));
  await A.rejects(b.acc.login(N, P1), /Sai tên/); await b.acc.login(N, P2); await a.sync.now();
  A.deepStrictEqual(a.words(), ["cat#noun", "dog#noun", "egg#noun", "run#verb"]); A.deepStrictEqual(b.words(), a.words());
  // Mất đúng một phản hồi lúc đổi mật khẩu hoặc đăng ký: tự dò ra là đã xong
  a.lose = "password"; await a.acc.password(P1); a.learn("ice#noun"); await a.sync.now();
  const a2 = device(); A.strictEqual(await a2.acc.login(N, P1), true); A.deepStrictEqual(a2.words(), a.words());
  const e = device(); e.learn("fox#noun"); e.lose = "register"; await e.acc.register(N + "4", P1); A.strictEqual(e.acc.name, N + "4");
  // Mất hẳn mạng sau khi server đã đổi mật khẩu, rồi học tiếp: không đăng xuất mất được, đăng nhập lại là đủ
  for (const how of ["logout", "settle", "remove", "password"]) {
    const m = device(), p = how + "-cu-12345", q = how + "-moi-12345", n = N + "." + how; await m.acc.register(n, p);
    m.lose = "password"; m.cut = true; await A.rejects(m.acc.password(q), /chưa rõ/); m.net = true; m.cut = false; m.learn("jam#noun");
    await A.rejects(how === "password" ? m.acc.password(q) : m.acc[how](), /đăng xuất/); A.strictEqual(m.acc.name, null, how); A(m.words().includes("jam#noun"));
    await m.acc.login(n, q); const z = device(); await z.acc.login(n, q); A.deepStrictEqual(z.words(), ["jam#noun"], how);
  }
  // Mất phản hồi rồi lần dò bị chặn lượt: vẫn coi là chưa rõ, mở lại trang thì hỏi server
  const lm = device(); await lm.acc.register(N + ".lm", P1); lm.lose = "password"; lm.limit = "login"; await A.rejects(lm.acc.password(P2), /chưa rõ/); lm.limit = null; await A.rejects(lm.acc.settle(), /đăng xuất/); await lm.acc.login(N + ".lm", P2);
  // Mất hẳn mạng lúc đăng ký: rời ra, đăng nhập sau vẫn được
  const r = device(); r.learn("kit#noun"); r.lose = "register"; r.cut = true; await A.rejects(r.acc.register(N + "5", P1)); A.strictEqual(r.sync.code, null); r.net = true; await r.acc.login(N + "5", P1); A.deepStrictEqual(r.words(), ["kit#noun"]);
  // Máy đã bị đăng xuất từ xa mà bấm Đăng xuất: báo lỗi, không xóa gì
  const v = device(); await v.acc.login(N, P1); await a.acc.password(P2); v.learn("log#noun"); let wiped = false;
  await A.rejects(v.sync.now()); await A.rejects(v.sync.flush()); await A.rejects(v.acc.logout(async () => (wiped = true))); A(!wiped); await v.acc.login(N, P2); await a.acc.password(P1); await A.rejects(v.sync.now()); await a2.sync.now().catch(() => {}); await a2.acc.login(N, P1);
  A(a2.words().includes("log#noun"));
  // Có thay đổi mới đúng lúc đăng xuất: gửi thêm lần nữa rồi mới xóa
  const y = device(); await y.acc.login(N, P1); let tries = 0; await y.acc.logout(async () => { if (++tries === 1) { y.learn("map#noun"); return false; } return true; }); A.strictEqual(tries, 2); await a2.sync.now(); A(a2.words().includes("map#noun"));
  // Đăng xuất: gửi nốt rồi mới rời. Mất mạng thì chưa đăng xuất
  a2.learn("hen#noun"); a2.net = false; await A.rejects(a2.acc.logout()); A.strictEqual(a2.acc.name, N);
  a2.net = true; await a2.acc.logout(); A.strictEqual(a2.acc.name, null); A.strictEqual(a2.sync.code, null);
  const f = device(); await f.acc.login(N, P1); A(f.words().includes("hen#noun"));
  // Kho đã hết hạn mà tài khoản còn: đăng nhập vẫn được, gửi lại từ máy
  const g = device(); g.learn("ant#noun"); await f.sync.erase(); await g.acc.login(N, P1); A.strictEqual(g.acc.name, N); await f.acc.login(N, P1); A(f.words().includes("ant#noun"));
  // Xóa tài khoản: không đăng nhập lại được, tiến độ trên máy còn
  await g.acc.remove(); A.strictEqual(g.acc.name, null); A(g.words().length); await A.rejects(f.sync.now()); await A.rejects(f.acc.login(N, P1), /Sai tên/);
  // Xóa tài khoản mất phản hồi: bấm lại là xong
  e.lose = "delete"; await A.rejects(e.acc.remove()); A.strictEqual(await e.acc.remove(), true); A.strictEqual(e.acc.name, null);
  // Người lạ không có khóa thì không đổi mật khẩu hay xóa được; đầu vào bậy và trang lạ bị chặn
  const x = "a".repeat(64), box = "A".repeat(80), u = require("crypto").createHash("sha256").update("tu-vung/user/" + N + "2").digest("hex");
  A.strictEqual((await post("/api/account", { op: "delete", u, proof: x })).status, 401);
  A.strictEqual((await post("/api/account", { op: "check", u, proof: x })).status, 401);
  A.strictEqual((await post("/api/account", { op: "password", u, auth: x, box, proof: x, next: x })).status, 401);
  for (const bad of [{}, { op: "login", u }, { op: "register", u, auth: x, box: "<x>", next: x }, { op: "register", u, auth: x, box: "A".repeat(2000), next: x }, { op: "delete", u }, { op: "eval", u, auth: x }, { op: "login", u: { a: 1 }, auth: x }]) A.strictEqual((await post("/api/account", bad)).status, 400, JSON.stringify(bad));
  A.strictEqual((await post("/api/account", { op: "login", u, auth: x }, RUN, { origin: "https://evil.example" })).status, 403);
  await c.sync.now(); // tài khoản của c không hề hấn
  // Không gửi mật khẩu, tên, khóa hay nội dung
  for (const s of [P1, P2, N, c.sync.code, c.sync.code.replace(/-/g, ""), "run#verb"]) A(!raw.includes(s), s);
  if (REAL) { // dò mật khẩu bị chặn sau 20 lần, IP khác vẫn vào được
    const codes = []; for (let i = 0; i < 22; i++) codes.push((await post("/api/account", { op: "login", u, auth: x }, "ke-gian-" + RUN)).status);
    A.deepStrictEqual([codes[19], codes[20]], [401, 429]); const h = device("ip-khac-" + RUN); await h.acc.login(N + "2", P2);
  }
  clearTimeout(alive); console.log("tài khoản: đạt" + (REAL ? " (Redis chạy Lua thật)" : "")); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
