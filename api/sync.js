"use strict";
// Kho tiến độ: giữ khối dữ liệu đã mã hóa sẵn trên máy người dùng, không có khóa để đọc
const { endpoint, LUA_HIT, HEX, B64 } = require("./_lib.js");
const TTL = 400 * 86400, MAX = 150000, PER_HOUR = 600, NEW_PER_DAY = 60, NEW_ALL = 500; // hai số cuối: kho mới mỗi ngày theo IP (cả lớp chung wifi) và cho cả trang
// Một lệnh nguyên tử: đếm lượt, so phiên bản rồi mới ghi, nên hai máy ghi cùng lúc không đè nhau
const LUA = LUA_HIT + `
local op, ver, data, ttl = ARGV[1], ARGV[2], ARGV[3], ARGV[4]
if hit(KEYS[2], 3600, ARGV[5]) then return {'limit'} end
if op == 'del' then redis.call('DEL', KEYS[1]) return {'ok'} end
local v = redis.call('HGET', KEYS[1], 'v')
if op == 'new' then
  if v then return {'stale'} end
  if hit(KEYS[3], 86400, ARGV[6]) or hit(KEYS[4], 86400, ARGV[7]) then return {'limit'} end
  v = '0'
elseif not v then return {'gone'}
elseif op == 'get' then
  redis.call('EXPIRE', KEYS[1], ttl)
  return {'ok', v, redis.call('HGET', KEYS[1], 'd')}
elseif v ~= ver then return {'stale'} end
local nv = string.format('%d', tonumber(v) + 1)
redis.call('HSET', KEYS[1], 'v', nv, 'd', data)
redis.call('EXPIRE', KEYS[1], ttl)
return {'ok', nv}`;

module.exports = endpoint(async ({ op, id, v = 0, d = "" }, { ip, evalLua, fail }) => {
  if (!["get", "new", "put", "del"].includes(op) || !HEX(id) || !Number.isSafeInteger(v) || v < 0 || typeof d !== "string") fail("input");
  if (d.length > MAX) fail("size", 413);
  if ((op === "new" || op === "put") && !B64(d, MAX)) fail("input");
  const [ver, data] = await evalLua(LUA, ["sync:" + id, "rl:" + ip, "new:" + ip, "new:all"], [op, v, d, TTL, PER_HOUR, NEW_PER_DAY, NEW_ALL]);
  return { v: Number(ver || 0), d: data };
});
