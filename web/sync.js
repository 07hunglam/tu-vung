"use strict";
// Đồng bộ nhiều máy. Mã bí mật do máy tự sinh, web/account.js cất nó trong hộp khóa bằng mật khẩu. Mã không gửi lên server ở dạng đọc được: từ mã suy ra id (gửi lên) và khóa AES (giữ lại). Kiểm tra: node test_sync.js
const createSync = (() => {
  const KEY = "tu-vung:sync", ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", LEN = 20; // 20 ký tự x 5 bit = 100 bit
  const DAY = 86400000, MAPS = ["skipped", "starred"];
  const enc = new TextEncoder(), dec = new TextDecoder();

  const newCode = () => [...crypto.getRandomValues(new Uint8Array(LEN))].map((b) => ABC[b & 31]).join("");
  const showCode = (c) => c.match(/.{4}/g).join("-");
  function readCode(text) {
    const c = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    return c.length === LEN && [...c].every((x) => ABC.includes(x)) ? c : null;
  }
  const sha = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  const idOf = async (code) => [...(await sha("tu-vung/id/" + code))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const keyOf = async (code) => crypto.subtle.importKey("raw", await sha("tu-vung/key/" + code), "AES-GCM", false, ["encrypt", "decrypt"]);
  const pipe = async (bytes, t) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(t)).arrayBuffer());
  async function seal(code, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), zip = await pipe(enc.encode(JSON.stringify(obj)), new CompressionStream("gzip"));
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(code), zip)), all = new Uint8Array(12 + body.length);
    all.set(iv); all.set(body, 12);
    let s = ""; for (let i = 0; i < all.length; i += 8192) s += String.fromCharCode(...all.subarray(i, i + 8192));
    return btoa(s);
  }
  async function open(code, text) {
    const all = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const zip = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, await keyOf(code), all.subarray(12));
    return JSON.parse(dec.decode(await pipe(new Uint8Array(zip), new DecompressionStream("gzip"))));
  }

  // ---------- gộp ba bên: base là bản hai máy cùng có lần trước, null là lần nối đầu tiên ----------
  const stable = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  const same = (a, b) => a === b || stable(a) === stable(b);
  function mergeMap(base, mine, theirs, clash) {
    const out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { // thứ tự theo server, để hai máy ra cùng một kết quả
      const b = base && Object.hasOwn(base, k) ? base[k] : undefined, m = Object.hasOwn(mine, k) ? mine[k] : undefined, t = Object.hasOwn(theirs, k) ? theirs[k] : undefined;
      let v;
      if (same(m, t) || same(t, b)) v = m;
      else if (same(m, b)) v = t;
      else if (m === undefined || t === undefined) v = m ?? t; // một bên xóa, một bên sửa: giữ bản sửa
      else v = clash(m, t, b);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  // Số câu theo ngày chỉ tăng: bên kia thấp hơn mốc chung là do một tab còn chạy bản cũ đẩy lại số cũ, nên lấy mốc chung.
  // Việc bỏ ngày cũ tính theo ngày mới nhất có trong dữ liệu, để hai máy ra cùng một kết quả
  function mergeMarks(b, m, t, first) {
    const up = (x) => { const o = { ...x }; for (const k of Object.keys(b)) o[k] = Math.max(o[k] || 0, b[k]); return o; };
    const all = Object.fromEntries(Object.entries(mergeMap(b, up(m), up(t), (x, y, z) => (first ? Math.max(x, y) : Math.max(x, y, x + y - (z || 0))))).filter(([k]) => /^\d{4}-\d\d-\d\d\//.test(k))), last = Object.keys(all).sort().pop();
    if (!last) return all;
    const [y, mo, d] = last.slice(0, 10).split("-").map(Number), oldest = new Date(Date.UTC(y, mo - 1, d - 90)).toISOString().slice(0, 10);
    return Object.fromEntries(Object.entries(all).filter(([k]) => k.slice(0, 10) >= oldest));
  }
  const flat = (list) => Object.fromEntries((list || []).map((c) => [c.id, c]));
  function merge(base, mine, theirs, intervals, defaults) {
    const B = base || { settings: defaults }, // lần nối đầu: cài đặt còn mặc định thì nhường bên đã chỉnh
       studied = (w) => w.due - intervals[w.lv - 1] * DAY;
    const latest = (m, t) => (studied(m) !== studied(t) ? (studied(m) > studied(t) ? m : t) : m.n >= t.n ? m : t); // lần học gần nhất thắng
    const out = { ...theirs, ...mine };
    out.words = mergeMap(B.words, mine.words, theirs.words, latest);
    for (const k of MAPS) out[k] = mergeMap(B[k], mine[k], theirs[k], (m) => m);
    out.days = mergeMap(B.days, mine.days, theirs.days, (m, t, b) => (base ? Math.max(m, t, m + t - (b || 0)) : Math.max(m, t)));
    // Bộ đếm: cộng phần mỗi máy thêm vào. miss được phép giảm nên không lấy max như days
    out.marks = mergeMarks(B.marks || {}, mine.marks || {}, theirs.marks || {}, !base);
    out.miss = mergeMap(B.miss, mine.miss || {}, theirs.miss || {}, (m, t, b) => (base ? Math.max(1, Math.min(6, m + t - (b || 0))) : Math.max(m, t)));
    const best = [mine, theirs, B].map((x) => (x.best || {}).match).filter((x) => x > 0);
    out.best = best.length ? { match: Math.min(...best) } : {}; // kỷ lục thời gian, càng nhỏ càng tốt
    const set = (l) => Object.fromEntries((l || []).map((x) => [x, true]));
    out.mySets = Object.keys(mergeMap(set(B.mySets), set(mine.mySets), set(theirs.mySets), (m) => m));
    out.custom = Object.values(mergeMap(flat(B.custom), flat(mine.custom), flat(theirs.custom), (m, t, b) => ({ ...t, ...m, words: mergeMap((b || {}).words, m.words, t.words, (x) => x) })));
    // Mốc lưu bởi bản cũ thiếu cài đặt mới: coi như mặc định, kẻo máy vừa cập nhật tưởng mình đã sửa rồi đè lên máy kia
    const bs = B.settings || {}, D = defaults || {};
    out.settings = mergeMap({ ...D, ...bs, new: { ...D.new, ...bs.new }, review: { ...D.review, ...bs.review } }, mine.settings, theirs.settings, (m) => m);
    return out;
  }
  const strip = ({ rev, log, ...rest }) => rest; // rev và log là chuyện riêng của từng trình duyệt

  const MSG = { 404: "Tiến độ này không còn trên server.", 413: "Tiến độ quá lớn để đồng bộ.", 429: "Đồng bộ quá nhiều lần, thử lại sau ít giờ.", 503: "Máy chủ đồng bộ chưa sẵn sàng." };
  // Trình duyệt chặn lưu trữ thì chạm vào localStorage đã ném lỗi, nên chỉ chạm khi cần
  const LAZY = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) };
  return function createSync({ get, change, save, fill, defaults, intervals, onChange = () => {}, storage = LAZY, http = (o) => fetch("/api/sync", o), wait = 8000, retry = 60000 }) {
    let error = "", timer = null, running = null, dirty = false, fails = 0;
    const link = () => { try { return JSON.parse(storage.getItem(KEY)); } catch { return null; } };
    const keep = (l) => { if (l) storage.setItem(KEY, JSON.stringify(l)); else storage.removeItem(KEY); };
    async function call(body) {
      let r;
      try { r = await http({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { throw new Error("Không có mạng, sẽ thử lại sau."); }
      if (!r.ok) {
        const gone = r.status === 404 && ((await r.json().catch(() => ({}))) || {}).error === "gone"; // 404 khác là server cài sai, đừng bỏ mã
        throw Object.assign(new Error((r.status === 404 ? gone && MSG[404] : MSG[r.status]) || "Máy chủ đồng bộ đang lỗi, sẽ thử lại sau."), { status: r.status, gone });
      }
      return r.json();
    }
    // Mỗi lúc chỉ một tab đồng bộ. Như web/backend.js: lỗi chỉ ném ra sau khi đã nhả khóa
    async function locked(fn) {
      const attempt = async () => { try { return { ok: await fn() }; } catch (error) { return { error }; } };
      const locks = typeof navigator !== "undefined" && navigator.locks;
      const r = locks ? await locks.request("tu-vung-sync", attempt) : await attempt();
      if (r.error) throw r.error;
      return r.ok;
    }
    const copy = (x) => JSON.parse(JSON.stringify(x));
    async function round(code) {
      const id = await idOf(code), mine = () => { const l = link(); return l && l.code === code ? l : null; }; // null: người dùng vừa ngắt hoặc đổi mã
      for (let i = 0; i < 5; i++) {
        change((s) => s); await save(); // lấy bản mới nhất trên đĩa, phòng tab khác vừa đồng bộ
        const got = await call({ op: "get", id }), theirs = fill(strip(await open(code, got.d))), before = stable(strip(get()));
        let l = mine();
        if (!l) return;
        const base = l.sent && same(fill(copy(l.sent)), theirs) ? l.sent : l.base; // lần gửi trước đã tới nơi mà mất phản hồi
        change((s) => ({ ...merge(base, strip(s), copy(theirs), intervals, defaults), rev: s.rev, log: s.log })); // copy: state bị sửa tại chỗ
        await save();
        const reset = l.reset; // rebase() hoặc web/backend.js đặt lại mốc giữa chừng thì làm lại, đừng ghi đè
        if (!(l = mine())) return;
        if (l.reset !== reset) continue;
        const now = copy(strip(get())), done = same(now, theirs);
        keep({ code, at: l.at, reset, base: theirs, sent: done ? undefined : now }); // máy này đã chứa đủ bản trên server
        if (stable(now) !== before) onChange();
        if (!done) {
          try { await call({ op: "put", id, v: got.v, d: await seal(code, now) }); } catch (e) { if (e.status === 409) continue; throw e; }
        }
        if (!(l = mine())) return;
        if (l.reset !== reset) continue;
        keep({ code, reset, base: now, at: Date.now() });
        return;
      }
      throw new Error("Máy khác đang đồng bộ, sẽ thử lại sau.");
    }
    async function run() {
      clearTimeout(timer); timer = null; dirty = false;
      let code;
      try {
        await locked(async () => { code = (link() || {}).code; if (code) await round(code); });
        error = ""; fails = 0;
      } catch (e) {
        error = e.message; dirty = true;
        if (e.gone && (link() || {}).code !== code) error = ""; // mã cũ đã xóa, người dùng đã sang mã mới
        else if (e.gone) { keep(null); dirty = false; error = "Máy này đã bị đăng xuất vì mật khẩu đã đổi, tài khoản đã xóa hoặc quá lâu không dùng. Tiến độ trên máy vẫn còn, bạn đăng nhập lại để tiếp tục."; onChange(); }
        else if (link()) timer = setTimeout(() => now().catch(() => {}), Math.min(30, 2 ** fails++) * retry);
        throw e;
      }
    }
    const now = () => (running = running || run().finally(() => { running = null; }));
    return {
      get code() { const l = link(); return l && showCode(l.code); },
      get at() { return (link() || {}).at; },
      get error() { return error; },
      get dirty() { return dirty; },
      now,
      touch() { if (!link()) return; dirty = true; clearTimeout(timer); timer = setTimeout(() => (running ? this.touch() : now().catch(() => {})), wait); }, // đang chạy dở thì hẹn lại, khỏi sót thay đổi mới
      seal, open,
      async create(text) {
        const code = text ? readCode(text) : newCode(), s = JSON.parse(JSON.stringify(strip(get())));
        await call({ op: "new", id: await idOf(code), d: await seal(code, s) });
        keep({ code, base: s, at: Date.now() }); error = "";
      },
      async join(text) {
        const code = readCode(text);
        if (!code) throw new Error("Mã gồm 20 chữ và số, bạn kiểm tra lại nhé.");
        try { await call({ op: "get", id: await idOf(code) }); } catch (e) { throw e.gone ? Object.assign(new Error("Không tìm thấy mã này."), { gone: true }) : e; }
        keep({ code, base: null });
        if (running) await running.catch(() => {});
        await now();
      },
      // Gửi hết thay đổi đang có, kể cả thay đổi vừa tới khi lượt trước đang chạy
      async flush() {
        if (running) await running.catch(() => {});
        if (link()) await now();
        if (!link()) throw new Error(error || "Máy này đã bị đăng xuất. Tiến độ trên máy vẫn còn, bạn đăng nhập lại để tiếp tục."); // đừng báo xong khi chưa gửi gì
      },
      get clean() { const l = link(); return !!l && !l.sent && !!l.base && same(l.base, strip(get())); }, // mọi thứ trên máy đã nằm trên server
      // Chuyển sang kho và mã mới rồi xóa kho cũ, nên máy nào còn giữ mã cũ đều bị ngắt. commit(mã mới, mã cũ) phải xong thì mới chuyển
      async rotate(commit) {
        await this.flush();
        const old = (link() || {}).code;
        if (!old) throw new Error("Máy này chưa bật đồng bộ.");
        const code = newCode(), s = JSON.parse(JSON.stringify(strip(get())));
        await call({ op: "new", id: await idOf(code), d: await seal(code, s) });
        await commit(showCode(code), showCode(old));
        if ((link() || {}).code === old) keep({ code, base: s, at: Date.now() });
        await call({ op: "del", id: await idOf(old) }).catch(() => {}); // không xóa được thì kho cũ tự hết hạn
      },
      rebase() { const l = link(); if (l) keep({ code: l.code, at: l.at, base: null, reset: Math.random() }); }, // lần tới gộp kiểu hợp, không suy ra "đã xóa"
      leave() { clearTimeout(timer); keep(null); error = ""; dirty = false; },
      async erase() { const l = link(); if (l) await call({ op: "del", id: await idOf(l.code) }); this.leave(); },
      merge, // cho test
    };
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = createSync;
