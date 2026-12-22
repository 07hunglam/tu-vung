// Chạy: node test_backend.js
const A = require("assert"), S = require("./static/session.js"), B = require("./web/backend.js");
const K = "tu-vung:progress";
let m, full;
const reset = () => { m = new Map(); full = () => false; };
globalThis.localStorage = {
  getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k),
  setItem: (k, v) => { if (full(k)) throw new Error("QuotaExceededError"); m.set(k, String(v)); },
};
// Nếu có khóa không được nhả, Node thoát giữa chừng với mã 0; hẹn giờ này biến nó thành lỗi
const alive = setTimeout(() => { console.error("test bị treo"); process.exit(1); }, 10000);
(async () => {
  // Trống, ghi rồi đọc, không sửa object truyền vào, bản trước nằm trong .bak
  reset(); A.deepStrictEqual(await B.read(), {});
  const s = { words: { a: 1 } };
  A.deepStrictEqual(await B.write(s), { rev: 1 }); A.deepStrictEqual(s, { words: { a: 1 } });
  A.deepStrictEqual(await B.read(), { words: { a: 1 }, rev: 1 });
  await B.write({ words: { b: 1 }, rev: 1 }); A.strictEqual(JSON.parse(m.get(K + ".bak")).rev, 1);
  await A.rejects(B.write({ rev: 1 }), (e) => e.stale === true); A.strictEqual((await B.read()).rev, 2);

  // Hai tab cùng mở: không mất thay đổi của tab nào
  reset();
  const tab = async () => { let st = { words: {}, ...(await B.read()) }; return S.createStore({ load: B.read, send: async (x) => (await B.write(x)).rev, get: () => st, set: (x) => { st = x; } }); };
  const t1 = await tab(), t2 = await tab();
  t1.change((x) => ({ ...x, one: 1 })); t2.change((x) => ({ ...x, two: 2 }));
  await Promise.all([t1.save(), t2.save()]);
  const both = await B.read(); A.strictEqual(both.one, 1); A.strictEqual(both.two, 2);

  // Bản chính hỏng: lấy .bak, báo cho người dùng, giữ bản hỏng, lần ghi sau không đè .bak tốt bằng rác
  const w = { words: {} }, bak = '{"words":{},"rev":4,"x":1}';
  A.strictEqual(B.problem, "");
  for (const junk of ["{hỏng", "[]", "null", "{}", '{"words":null}']) {
    reset(); m.set(K, junk); m.set(K + ".bak", bak);
    A.deepStrictEqual(await B.read(), JSON.parse(bak)); A.strictEqual(m.get(K + ".hong"), junk); A.match(B.problem, /lùi về/);
    await B.write({ ...w, rev: 4, x: 2 }); A.strictEqual(m.get(K + ".bak"), bak); A.strictEqual((await B.read()).rev, 5);
  }
  reset(); m.set(K, "{hỏng"); A.deepStrictEqual(await B.read(), {}); A.match(B.problem, /không còn bản dự phòng/);

  // Đang bật đồng bộ mà bản chính hỏng hoặc mất: mốc so sánh phải bị xóa, mã thì giữ
  for (const junk of ["{hỏng", null]) {
    reset(); if (junk) m.set(K, junk); m.set("tu-vung:sync", '{"code":"C","base":{"words":{}},"sent":{}}'); await B.read();
    const { reset: mark, ...l } = JSON.parse(m.get("tu-vung:sync")); A.deepStrictEqual(l, { code: "C", base: null }); A(mark);
  }

  // Không giữ được bản hỏng thì không ghi đè nó
  reset(); full = (k) => k === K + ".hong"; m.set(K, "{hỏng");
  await A.rejects(B.write(w), /không ghi đè/); A.strictEqual(m.get(K), "{hỏng");

  // Hết chỗ: bản chính cũ còn nguyên; chỉ .bak hết chỗ thì vẫn lưu
  reset(); await B.write({ ...w, x: 1 }); full = (k) => k === K;
  await A.rejects(B.write({ ...w, rev: 1, x: 2 }), /đầy/); A.strictEqual((await B.read()).x, 1);
  full = (k) => k === K + ".bak"; await B.write({ ...w, rev: 1, x: 3 }); A.strictEqual((await B.read()).x, 3);

  // Đăng xuất: tab khác vừa lưu thì không xóa; xóa rồi thì tab cũ (nạp lại module, còn nhớ lượt trước) không đọc hay ghi đè được dữ liệu của người sau
  reset(); await B.write(w); A.strictEqual(await B.wipe(0), false); A(m.has(K));
  delete require.cache[require.resolve("./web/backend.js")]; const old = require("./web/backend.js"); await old.read();
  A.strictEqual(await B.wipe(1), true); A(!m.has(K) && !m.has(K + ".bak") && !m.has(K + ".hong"));
  delete require.cache[require.resolve("./web/backend.js")]; const next = require("./web/backend.js"); await next.read(); await next.write({ ...w, x: "người sau" });
  await A.rejects(old.write({ ...w, rev: 1, x: "người trước" }), (e) => /đã đổi/.test(e.message) && !e.stale); await A.rejects(old.read(), /đã đổi/); A.strictEqual((await next.read()).x, "người sau");

  // Trình duyệt chặn hẳn localStorage
  globalThis.localStorage = { getItem() { throw new Error("denied"); } };
  await A.rejects(B.read(), /chặn/);
  clearTimeout(alive);
  console.log("backend web: đạt");
})().catch((e) => { console.error(e); process.exit(1); });
