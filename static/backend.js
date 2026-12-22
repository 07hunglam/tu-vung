"use strict";
// Chỗ lưu tiến độ của bản chạy trên máy: progress.json qua server.py. Bản web thay file này bằng web/backend.js
const Backend = (() => {
  const call = async (opt) => {
    const r = await fetch("/api/state", opt), j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || "HTTP " + r.status), { stale: r.status === 409 });
    return j;
  };
  return {
    read: () => call(),
    write: (s) => call({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) }),
    where: "Tiến độ nằm trong progress.json cạnh server.py. Bản trước đó là progress.bak.json.",
    saveHint: "Kiểm tra cửa sổ server còn mở không.",
    loadHint: "App chưa ghi đè gì. Nếu progress.json hỏng, đổi tên progress.bak.json thành progress.json rồi tải lại trang.",
    problem: "",
    notice: "",
  };
})();
