"use strict";
// Chỗ lưu tiến độ của bản web: localStorage của từng người. Cùng giao diện với static/backend.js. Kiểm tra: node test_backend.js
const Backend = (() => {
  const KEY = "tu-vung:progress", BAK = KEY + ".bak", BROKEN = KEY + ".hong", SYNC = "tu-vung:sync", TURN = "tu-vung:luot"; // TURN đổi sau mỗi lần đăng xuất
  const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const parse = (raw) => { try { const s = JSON.parse(raw); return isObj(s) && isObj(s.words) ? s : null; } catch { return null; } };
  let problem = "", turn;
  // Tab cũ còn giữ tiến độ của người vừa đăng xuất thì không được đọc hay ghi tiếp vào dữ liệu của người sau
  function guard() {
    const now = localStorage.getItem(TURN);
    if (turn === undefined) turn = now;
    if (now !== turn) throw new Error("Tài khoản trên trình duyệt này đã đổi, hãy tải lại trang");
  }
  const quiet = (fn) => { try { fn(); } catch { /* bản phụ, hỏng cũng không sao */ } };
  function load() {
    let raw, bak;
    try { raw = localStorage.getItem(KEY); bak = localStorage.getItem(BAK); } catch { throw new Error("Trình duyệt đang chặn lưu dữ liệu"); }
    const s = parse(raw);
    if (s) return { state: s, raw };
    const old = parse(bak);
    // Bản chính mất hoặc hỏng: đồng bộ phải quên mốc so sánh, nếu không phần thiếu bị hiểu là "đã xóa" và lan sang máy khác
    quiet(() => { const l = JSON.parse(localStorage.getItem(SYNC)); if (l && l.base) localStorage.setItem(SYNC, JSON.stringify({ code: l.code, at: l.at, base: null, reset: Math.random() })); });
    if (raw !== null) {
      quiet(() => localStorage.setItem(BROKEN, raw)); // giữ lại bản hỏng, không để lần ghi sau xóa mất
      problem = old ? "Tiến độ trong trình duyệt bị hỏng nên đã lùi về bản lưu ngay trước đó." : "Tiến độ trong trình duyệt bị hỏng và không còn bản dự phòng. Nếu có file đã xuất, hãy nhập lại trong Cài đặt.";
    }
    return { state: old || {}, raw: null, broken: raw };
  }
  function put(state) {
    guard();
    const cur = load(), rev = cur.state.rev || 0;
    if ((state.rev || 0) !== rev) throw Object.assign(new Error("tab khác đã lưu bản mới hơn, hãy tải lại trang"), { stale: true });
    if (cur.broken && localStorage.getItem(BROKEN) !== cur.broken) throw new Error("Bộ nhớ trình duyệt đã đầy, chưa giữ được bản cũ nên không ghi đè");
    if (cur.raw) try { localStorage.setItem(BAK, cur.raw); } catch { quiet(() => localStorage.removeItem(BAK)); } // hết chỗ thì nhường cho bản chính
    try { localStorage.setItem(KEY, JSON.stringify({ ...state, rev: rev + 1 })); } catch { throw new Error("Bộ nhớ trình duyệt đã đầy hoặc bị chặn"); }
    return { rev: rev + 1 };
  }
  let asked = false;
  return {
    read: async () => { const { state } = load(); guard(); return state; },
    get problem() { return problem; }, // khác rỗng khi vừa phải bỏ bản hỏng
    async write(state) {
      const locks = typeof navigator !== "undefined" && navigator.locks;
      const attempt = () => { try { return { ok: put(state) }; } catch (error) { return { error }; } };
      // Khóa để hai tab không ghi chen nhau. Lỗi chỉ được ném ra ngoài khóa: Node 26 không nhả khóa nếu ném bên trong
      const { ok, error } = locks ? await locks.request("tu-vung", attempt) : attempt();
      if (error) throw error;
      if (!asked) { asked = true; try { navigator.storage.persist().catch(() => {}); } catch { /* trình duyệt cũ */ } }
      return ok;
    },
    // Đăng xuất: xóa tiến độ khỏi trình duyệt này, để người dùng chung máy không thấy
    // rev là bản vừa gửi lên server; tab khác đã lưu bản mới hơn thì không xóa, trả false
    async wipe(rev) {
      const go = () => {
        if ((load().state.rev || 0) !== (rev || 0)) return false;
        localStorage.setItem(TURN, String(Math.random()));
        for (const k of [KEY, BAK, BROKEN]) localStorage.removeItem(k);
        return true;
      };
      return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("tu-vung", go) : go();
    },
    where: "Tiến độ nằm trong trình duyệt này, không gửi đi đâu trừ khi bạn đăng nhập. Nếu chưa đăng nhập thì đổi máy, xóa dữ liệu trình duyệt hoặc dùng cửa sổ ẩn danh sẽ mất. Safari có thể tự xóa nếu lâu không mở trang, nên hãy xuất file thường xuyên.",
    saveHint: "Kiểm tra trình duyệt có đang ở chế độ ẩn danh hoặc hết dung lượng không.",
    loadHint: "Thử tải lại trang. Nếu vẫn lỗi, kiểm tra trình duyệt có cho trang này lưu dữ liệu không.",
    notice: "Tiến độ chỉ lưu trong trình duyệt này.",
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = Backend;
