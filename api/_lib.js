"use strict";
// Phần chung của các hàm trong api/ (Vercel bỏ qua file bắt đầu bằng gạch dưới). Lưu ở Upstash Redis.
const { createHmac } = require("crypto");
const LUA_HIT = `
local function hit(key, ttl, max)
  local n = redis.call('INCR', key)
  if n == 1 then redis.call('EXPIRE', key, ttl) end
  return n > tonumber(max)
end`;
const CODE = { gone: 404, stale: 409, taken: 409, denied: 401, limit: 429 };
const HEX = (x) => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
const B64 = (x, max) => typeof x === "string" && x.length <= max && /^[A-Za-z0-9+/]{20,}={0,2}$/.test(x);

// run(body, { ip, evalLua, fail }) trả object để gửi về; fail(tên lỗi) để dừng
const endpoint = (run) => async (req, res) => {
  const reply = (code, obj) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); };
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (req.method !== "POST") return reply(405, { error: "method" });
  const origin = req.headers.origin;
  if (origin && origin.replace(/^https?:\/\//, "") !== req.headers.host) return reply(403, { error: "origin" });
  if (!/^application\/json\b/.test(req.headers["content-type"] || "")) return reply(415, { error: "type" });
  let body;
  try { body = req.body; } catch { return reply(400, { error: "json" }); }
  if (!body || typeof body !== "object") return reply(400, { error: "input" });
  if (!url || !token) return reply(503, { error: "config" });
  // IP chỉ dùng để chặn lạm dụng: băm có khóa, tự xóa sau tối đa một ngày
  const ip = createHmac("sha256", token).update(String(req.headers["x-real-ip"] || "")).digest("hex").slice(0, 24);
  const fail = (error, code) => { throw Object.assign(new Error(error), { reply: code || CODE[error] || 400 }); };
  async function evalLua(lua, keys, args) {
    const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000), body: JSON.stringify(["EVAL", lua, keys.length, ...keys, ...args.map(String)]) });
    const { result } = await r.json();
    if (!r.ok || !Array.isArray(result) || (result[0] !== "ok" && !CODE[result[0]])) throw new Error("store " + r.status);
    if (result[0] !== "ok") fail(result[0]);
    return result.slice(1);
  }
  try { reply(200, await run(body, { ip, evalLua, fail })); } catch (e) {
    if (e.reply) return reply(e.reply, { error: e.message });
    console.error("api:", e.message); // không ghi id hay dữ liệu vào log
    reply(502, { error: "store" });
  }
};
module.exports = { endpoint, LUA_HIT, HEX, B64 };
