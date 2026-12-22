"use strict";
// Tài khoản: tên đăng nhập (đã băm) giữ một hộp khóa chứa khóa của kho tiến độ. Server không nhận mật khẩu, chỉ nhận
// auth suy ra từ mật khẩu, và không mở được hộp. proof chứng minh máy đang giữ khóa, dùng để đặt lại mật khẩu và xóa.
const { randomBytes, scryptSync, createHash, timingSafeEqual } = require("crypto");
const { endpoint, LUA_HIT, HEX, B64 } = require("./_lib.js");
const TRY_USER = 20, TRY_IP = 300, TRY_ALL = 100, // thử một tên: từ một IP, một IP thử mọi tên, mọi IP thử một tên
   NEW_PER_DAY = 60, NEW_ALL = 500; // tài khoản mới mỗi ngày theo IP và cho cả trang
const LUA = LUA_HIT + `
local op, h, s, b, p, np = ARGV[1], ARGV[2], ARGV[3], ARGV[4], ARGV[5], ARGV[6]
if hit(KEYS[2], 3600, ARGV[7]) then return {'limit'} end
if op == 'login' then
  if hit(KEYS[3], 3600, ARGV[8]) or hit(KEYS[6], 3600, ARGV[11]) then return {'limit'} end
  local r = redis.call('HMGET', KEYS[1], 'h', 's', 'b')
  return {'ok', r[1] or '', r[2] or '', r[3] or ''}
end
if op == 'register' then
  if redis.call('EXISTS', KEYS[1]) == 1 then return {'taken'} end
  if hit(KEYS[4], 86400, ARGV[9]) or hit(KEYS[5], 86400, ARGV[10]) then return {'limit'} end
  redis.call('HSET', KEYS[1], 'h', h, 's', s, 'b', b, 'p', np)
  return {'ok'}
end
if op == 'delete' and redis.call('EXISTS', KEYS[1]) == 0 then return {'ok'} end
if redis.call('HGET', KEYS[1], 'p') ~= p then return {'denied'} end
if op == 'check' then return {'ok'} end
if op == 'delete' then redis.call('DEL', KEYS[1]) else redis.call('HSET', KEYS[1], 'h', h, 's', s, 'b', b, 'p', np) end
return {'ok'}`;
const hash = (auth, salt) => scryptSync(auth, salt, 32).toString("hex");
const sha = (x) => createHash("sha256").update(x).digest("hex");

module.exports = endpoint(async ({ op, u, auth, box, proof, next }, { ip, evalLua, fail }) => {
  const writes = op === "register" || op === "password";
  if (!["login", "register", "password", "check", "delete"].includes(op) || !HEX(u)) fail("input");
  if ((op === "login" || writes) && !HEX(auth)) fail("input");
  if (writes && (!B64(box, 1000) || !HEX(next))) fail("input");
  if (["password", "check", "delete"].includes(op) && !HEX(proof)) fail("input");
  const salt = writes ? randomBytes(16).toString("hex") : "";
  const r = await evalLua(LUA, ["acct:" + u, "tryip:" + ip, "try:" + u + ip, "reg:" + ip, "reg:all", "tryall:" + u],
    [op, writes ? hash(auth, salt) : "", salt, writes ? box : "", proof ? sha(proof) : "", writes ? sha(next) : "", TRY_IP, TRY_USER, NEW_PER_DAY, NEW_ALL, TRY_ALL]);
  if (op !== "login") return {};
  // Tên không tồn tại cũng băm một lần, để thời gian trả lời không lộ tên nào có thật
  const [h, s, b] = r, got = Buffer.from(hash(auth, s || "0"), "hex"), want = Buffer.from(h || "0".repeat(64), "hex");
  if (!timingSafeEqual(got, want) || !h) fail("denied");
  return { box: b };
});
