"use strict";
// Đăng nhập bằng tên và mật khẩu. Mật khẩu không rời máy: từ nó suy ra auth (gửi lên để kiểm) và secret (giữ lại để mở hộp khóa).
// Trong hộp là mã của web/sync.js, nên đăng nhập xong là đồng bộ như thường. Kiểm tra: node test_account.js
const createAccount = (() => {
  const USER = "tu-vung:user", ROUNDS = 600000, enc = new TextEncoder();
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  const COMMON = /^(.)\1+$|^(0?123456789?0?|12345678\d*|87654321|password\d*|matkhau\d*|qwerty\w*|iloveyou|abc12345\d*)$/i;
  function check(name, pass, fresh) {
    const n = name.trim().toLowerCase();
    if (!/^[a-z0-9._@+-]{3,60}$/.test(n)) throw new Error("Tên đăng nhập gồm 3 đến 60 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới.");
    if (!pass) throw new Error("Bạn chưa nhập mật khẩu.");
    if (fresh && pass.length < 8) throw new Error("Mật khẩu cần ít nhất 8 ký tự.");
    if (fresh && (COMMON.test(pass) || pass.toLowerCase() === n)) throw new Error("Mật khẩu này quá dễ đoán, hãy chọn mật khẩu khác.");
    return n;
  }
  async function keys(name, pass) {
    const raw = await crypto.subtle.importKey("raw", enc.encode(pass.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    const master = hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("tu-vung|" + name), iterations: ROUNDS }, raw, 256));
    return { auth: await sha("auth/" + master), secret: await sha("box/" + master) };
  }
  const userId = (name) => sha("tu-vung/user/" + name), proofOf = (code) => sha("tu-vung/proof/" + code);
  const MSG = { denied: "Sai tên đăng nhập hoặc mật khẩu.", taken: "Tên này đã có người dùng. Nếu là bạn, hãy bấm Đăng nhập.", limit: "Thử quá nhiều lần, bạn chờ một lúc rồi thử lại nhé." };

  return function createAccount({ sync, storage = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) }, http = (o) => fetch("/api/account", o) }) {
    async function call(body) {
      let r;
      try { r = await http({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { throw new Error("Không có mạng, bạn thử lại sau nhé."); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(MSG[j.error] || "Máy chủ đang lỗi, bạn thử lại sau nhé."), { kind: j.error });
      return j;
    }
    const me = () => { try { return sync.code ? storage.getItem(USER) : null; } catch { return null; } };
    const DOUBT = USER + ":doi"; // đã gửi yêu cầu đổi mật khẩu mà chưa rõ server nhận chưa
    const sure = (e) => e.kind && e.kind !== "store"; // server trả lời rõ là từ chối, khác với mất mạng giữa chừng
    // Mất phản hồi: thử đăng nhập xem hộp trên server đã chứa mã này chưa. null là vẫn chưa biết
    async function landed(n, k, code) {
      try { return (await sync.open(k.secret, (await call({ op: "login", u: await userId(n), auth: k.auth })).box)).code === code; } catch (e) { return sure(e) && e.kind !== "limit" ? false : null; } // bị chặn lượt cũng là chưa biết
    }
    const kicked = () => { sync.leave(); storage.removeItem(DOUBT); return new Error("Máy này đã bị đăng xuất vì mật khẩu đã đổi hoặc tài khoản đã xóa. Tiến độ trên máy vẫn còn, bạn đăng nhập lại để tiếp tục."); };
    // Hỏi server xem mã máy này giữ còn là mã của tài khoản không. Không còn thì rời ra, giữ nguyên tiến độ trên máy
    async function verify() {
      const n = me();
      if (!n) throw new Error("Bạn cần đăng nhập trước.");
      try { await call({ op: "check", u: await userId(n), proof: await proofOf(sync.code) }); } catch (e) { throw e.kind === "denied" ? kicked() : e; }
      storage.removeItem(DOUBT);
    }
    return {
      get name() { return me(); },
      async register(name, pass) {
        if (me()) throw new Error("Máy này đang đăng nhập rồi.");
        const n = check(name, pass, true), k = await keys(n, pass), made = !sync.code;
        if (made) await sync.create();
        const code = sync.code;
        try { await call({ op: "register", u: await userId(n), auth: k.auth, box: await sync.seal(k.secret, { code }), next: await proofOf(code) }); } catch (e) {
          const ok = sure(e) ? false : await landed(n, k, code);
          // Không thành thì đừng để máy này đồng bộ ngầm khi chưa đăng nhập. Chưa rõ thì chỉ rời ra, kho để nguyên cho lần đăng nhập sau
          if (!ok && made) { if (ok === false) await sync.erase().catch(() => sync.leave()); else sync.leave(); }
          if (!ok) throw e;
        }
        storage.setItem(USER, n);
      },
      // Trả về true nếu tiến độ hai bên đã gộp xong
      async login(name, pass) {
        const n = check(name, pass), k = await keys(n, pass);
        const { code } = await sync.open(k.secret, (await call({ op: "login", u: await userId(n), auth: k.auth })).box);
        let merged = true;
        try { await sync.join(code); } catch (e) {
          if (e.gone) await sync.create(code); // tài khoản còn mà tiến độ trên server đã hết hạn: gửi lại từ máy này
          else if (sync.code !== code) throw e; // đã nối nhưng chưa gộp xong thì vẫn tính là đăng nhập, sync tự thử lại
          else merged = false;
        }
        storage.setItem(USER, n);
        return merged;
      },
      // Máy đang đăng nhập đặt được mật khẩu mới mà không cần mật khẩu cũ, để cứu người quên. Các máy khác phải đăng nhập lại
      async password(pass) {
        const n = me();
        if (!n) throw new Error("Bạn cần đăng nhập trước.");
        check(n, pass, true);
        const k = await keys(n, pass), u = await userId(n);
        await sync.rotate(async (code, old) => {
          storage.setItem(DOUBT, "1");
          try { await call({ op: "password", u, auth: k.auth, box: await sync.seal(k.secret, { code }), proof: await proofOf(old), next: await proofOf(code) }); } catch (e) {
            if (e.kind === "denied") throw kicked();
            const ok = sure(e) ? false : await landed(n, k, code);
            if (ok === false) storage.removeItem(DOUBT);
            if (!ok) throw ok === null ? new Error("Mất mạng giữa chừng nên chưa rõ mật khẩu đã đổi chưa. Nếu lát nữa máy này bị đăng xuất, bạn đăng nhập lại bằng mật khẩu mới.") : e;
          }
        });
        storage.removeItem(DOUBT);
      },
      // Lần đổi mật khẩu trước chưa rõ kết quả thì hỏi lại khi mở trang
      async settle() { if (me() && storage.getItem(DOUBT)) await verify(); },
      // Chỉ rời tài khoản khi mọi thứ đã nằm trên server. wipe() xóa dữ liệu trên máy, trả false nếu vừa có thay đổi mới
      async logout(wipe = async () => true) {
        for (let i = 0; i < 3; i++) {
          await verify(); await sync.flush();
          if (sync.clean && (await wipe())) { sync.leave(); storage.removeItem(USER); return; }
        }
        throw new Error("Tiến độ vẫn đang thay đổi, có thể ở tab khác. Bạn đóng tab đó rồi thử lại nhé.");
      },
      // Trả về false nếu tài khoản đã xóa mà kho tiến độ thì chưa (không ai mở được nữa, tự hết hạn)
      async remove() {
        const n = me();
        if (!n) throw new Error("Bạn cần đăng nhập trước.");
        try { await call({ op: "delete", u: await userId(n), proof: await proofOf(sync.code) }); } catch (e) { throw e.kind === "denied" ? kicked() : e; }
        storage.removeItem(USER);
        try { await sync.erase(); return true; } catch { sync.leave(); return false; }
      },
    };
  };
})();
if (typeof module !== "undefined" && module.exports) module.exports = createAccount;
