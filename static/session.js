// Luật ôn từ vựng, không đụng DOM. Kiểm tra: node test_session.js
(function (root) {
  "use strict";
  const DAY = 86400000;
  const INTERVALS = [1, 3, 7, 14, 30, 60]; // ngày chờ sau khi đạt Lv.1..6, chỉnh ở đây nếu muốn thưa/dày hơn
  const MAX_WRONG = 3;
  const STAGES = ["meaning", "word", "cloze", "listen", "write"];
  const KEEP_MARKS = 90; // số ngày giữ kết quả từng dạng bài, để dữ liệu đồng bộ không phình mãi
  const MAX_MISS = 6, HARD = 2;
  const DEFAULTS = {
    newMax: 5, reviewMax: 5, goal: 10,
    new: { meaning: 1, word: 1, cloze: 0, listen: 1, write: 1 },
    review: { meaning: 1, word: 1, cloze: 1, listen: 1, write: 1 },
    randomNew: true, autoSpeak: true, rewriteFirst: true,
  };

  const norm = (s) => String(s).normalize("NFC").replace(/[\u2018\u2019\u02bc]/g, "'").trim().replace(/\s+/g, " ").toLowerCase();
  const mask = (w) => w.replace(/[^\s]/g, "*");
  function hint(w, level) {
    if (level <= 0) return mask(w);
    if (level === 1) return w.split(" ").map((p) => [...p].map((c, i) => (i % 2 ? "_" : c)).join("")).join(" ");
    return w.slice(0, -1) + "_";
  }
  // Che từ gốc và biến thể thường gặp trong định nghĩa Anh, kẻo định nghĩa lộ đáp án
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const TAIL = "ing|ings|ed|er|ers|or|ors|ion|ions|ation|ations|able";
  function forms(p) {
    if (p.length < 3) return esc(p) + "(?:e?s)?";
    if (/ie$/i.test(p)) return esc(p.slice(0, -2)) + "(?:ie[sdr]?|ying)";
    if (/ee$/i.test(p)) return esc(p) + "(?:s|d|ing|able|ment|ments|r|rs)?";
    if (/[lu]e$/i.test(p)) return esc(p.slice(0, -1)) + `(?:e(?:s|ly|ment|ments|ness)?|l?y|${TAIL})`;
    if (/e$/i.test(p)) return esc(p.slice(0, -1)) + `(?:e(?:s|ly|ment|ments|ness)?|${TAIL})`;
    if (/[^aeiou]y$/i.test(p)) return esc(p.slice(0, -1)) + "(?:y|ying|ies|ied|ier|iers|iest|ily|iness)";
    const twice = esc(p) + esc(p.slice(-1)) + "(?:ing|ings|ed|er|ers|able)";
    const once = esc(p) + "(?:s|es|ly|ness|ment|ments|" + TAIL + ")?";
    // run, stop: phải gấp đôi phụ âm cuối, nên "car" không che "care"
    if (/^[^aeiou]*[aeiou][^aeiouwxy]$/i.test(p)) return `(?:${twice}|${esc(p)}(?:s|ly|ness|ment|ments${/[sz]$/i.test(p) ? "|es" : ""})?)`;
    return `(?:${twice}|${once})`;
  }
  const hide = (text, w) => text.replace(new RegExp("(?<![a-zà-ỹ])" + w.split(" ").map(forms).join("\\s+") + "(?![a-zà-ỹ])", "gi"), "___");
  // Nghĩa Việt dùng làm câu hỏi: "võ judo" thành "võ ___"; che xong không còn chữ nào thì hỏi bằng định nghĩa Anh
  const askVi = (w) => { const v = hide(w.vi, w.w); return /[a-zà-ỹ]/i.test(v) ? v : hide(w.en, w.w); };
  // Câu ví dụ đã che từ, hoặc "" nếu không che được (biến thể lạ như ran) hay câu quá ngắn để đoán
  function clozeOf(w) {
    const t = w.ex ? hide(w.ex, w.w) : "";
    return t.includes("___") && t.replace(/___/g, " ").split(/\s+/).filter((x) => /[a-z]/i.test(x)).length >= 3 ? t : "";
  }
  function shuffle(a, rng) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const dayStart = (t) => new Date(t).setHours(0, 0, 0, 0);
  function dayKey(t) {
    const d = new Date(t), p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function options(words, id, kind, near, pool, rng) {
    const me = words[id];
    const mine = new Set([norm(me.vi), norm(me.en)]);
    const answer = kind !== "meaning" ? me.w : rng() < 0.5 ? me.vi : hide(me.en, me.w);
    const seen = new Set([norm(answer)]);
    const out = [{ text: answer, ok: true }];
    const take = (ids) => {
      for (const o of ids) {
        if (out.length === 4) return;
        const x = words[o];
        if (!x || norm(x.w) === norm(me.w) || mine.has(norm(x.vi)) || mine.has(norm(x.en))) continue;
        const text = kind !== "meaning" ? x.w : rng() < 0.5 ? x.vi : hide(x.en, x.w);
        if (seen.has(norm(text))) continue;
        seen.add(norm(text));
        out.push({ text, ok: false });
      }
    };
    const samePos = (ids) => shuffle(ids.filter((o) => words[o] && words[o].pos === me.pos), rng);
    take(samePos(near));
    if (out.length < 4) take(samePos(pool));
    if (out.length < 4) take(shuffle(near.concat(pool), rng));
    return shuffle(out, rng);
  }

  // mode "practice": luyện thêm, sai một lần là tính sai
  function createSession({ words, ids, mode, settings, pool = [], rng = Math.random }) {
    const maxWrong = mode === "practice" ? 1 : MAX_WRONG;
    const counts = settings[mode];
    const plan = STAGES.flatMap((s) => Array(counts[s] || 0).fill(s));
    if (!plan.length) plan.push("meaning");
    if (mode === "new") plan.unshift("intro");
    const st = {};
    for (const id of ids) st[id] = { left: plan.slice(), wrong: 0, wrote: false, passed: 0 };
    let queue = ids.slice(), cur = null, answered = null;
    const finished = [], skipped = [];
    const total = () => (ids.length - skipped.length) * plan.length;

    function load() {
      answered = null;
      // bỏ hết phần nghe mà chưa làm được bài nào thì không tính là đã học
      while (queue.length && !st[queue[0]].left.length) (st[queue[0]].passed ? finished : skipped).push(queue.shift());
      if (!queue.length) return (cur = null);
      const id = queue[0], w = words[id];
      let type = st[id].left[0];
      if (type === "cloze" && !clozeOf(w)) type = "word"; // từ không có câu ví dụ dùng được
      cur = { id, type, word: w };
      if (type === "meaning" || type === "word" || type === "cloze") {
        if (type === "cloze") cur.prompt = clozeOf(w);
        cur.options = options(words, id, type, ids.filter((x) => x !== id), pool, rng);
        if (type === "word") cur.prompt = rng() < 0.5 ? askVi(w) : hide(w.en, w.w);
      }
      if (type === "write") cur.copy = mode === "new" && settings.rewriteFirst && !st[id].wrote;
    }
    load();

    return {
      get done() { return cur === null; },
      get answered() { return answered; },
      current: () => cur,
      // meaning/word: value là chỉ số lựa chọn; listen/write: chuỗi đã gõ; intro: bỏ qua value
      answer(value) {
        if (!cur || answered) return answered;
        const ok = cur.type === "intro" ? true : cur.options ? !!(cur.options[value] || {}).ok : norm(value) === norm(cur.word.w);
        if (!ok) st[cur.id].wrong++;
        return (answered = { correct: ok, word: cur.word });
      },
      next() {
        if (!cur || !answered) return;
        const id = queue.shift(), s = st[id];
        if (answered.correct) {
          if (s.left[0] === "write") s.wrote = true;
          if (s.left[0] !== "intro") s.passed++;
          s.left.shift();
        }
        if (s.left.length) queue.push(id);
        else finished.push(id);
        load();
      },
      skip() {
        if (!cur) return;
        const id = queue.shift();
        skipped.push(id);
        load();
        return id;
      },
      skipListening() {
        for (const id of queue) st[id].left = st[id].left.filter((x) => x !== "listen");
        load();
      },
      progress() {
        if (!cur) return 1;
        const left = queue.reduce((n, id) => n + st[id].left.length, 0);
        return total() ? 1 - left / total() : 1;
      },
      // tính cả từ vừa trả lời đúng bài cuối mà chưa bấm Tiếp tục
      results() {
        const last = answered && answered.correct && cur.type !== "intro" && st[cur.id].left.length === 1;
        const all = last ? [...finished, cur.id] : finished;
        return { right: all.filter((id) => st[id].wrong < maxWrong), wrong: all.filter((id) => st[id].wrong >= maxWrong) };
      },
      wrongOf: (id) => st[id].wrong,
    };
  }

  // Lưu tiến độ. Mỗi thay đổi là một hàm phát lại được: tab khác đã lưu trước (409) thì lấy bản mới rồi phát lại phần chưa lưu.
  // Mỗi lần ghi để lại mã trong state.log, để nhận ra lần ghi đã xuống đĩa mà mất phản hồi, khỏi cộng hai lần.
  function createStore({ load, send, get, set }) {
    let pending = [], tries = [], chain = Promise.resolve();
    async function put() {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2), n = pending.length, s = get();
      s.log = [...(s.log || []), id].slice(-20);
      tries.push({ id, n });
      const rev = await send(s);
      get().rev = rev; pending.splice(0, n); tries = [];
    }
    async function run() {
      if (!pending.length) return;
      try { return await put(); } catch (e) { if (!e.stale) throw e; }
      const fresh = await load();
      pending.splice(0, Math.max(0, ...tries.filter((t) => (fresh.log || []).includes(t.id)).map((t) => t.n)));
      tries = [];
      set(pending.reduce((s, fn) => fn(s) || s, fresh));
      if (pending.length) await put();
    }
    return {
      change(fn) { set(fn(get()) || get()); pending.push(fn); },
      save: () => (chain = chain.catch(() => {}).then(run)),
    };
  }

  const dayAt = (now, n) => { const d = new Date(dayStart(now)); d.setDate(d.getDate() + n); return d; };
  // results.miss: {id: số lần sai trong phiên}; results.marks: {"dạng bài/1 hoặc 0": số câu}. practice: không đổi mức nhớ và lịch ôn
  function applyResult(state, results, now, { practice = false } = {}) {
    const out = { ...state, words: { ...(state.words || {}) }, days: { ...(state.days || {}) }, marks: { ...(state.marks || {}) }, miss: { ...(state.miss || {}) } };
    for (const [id, n] of Object.entries(results.miss || {})) {
      const v = n ? Math.min(MAX_MISS, (out.miss[id] || 0) + n) : (out.miss[id] || 0) - 1; // làm trọn không sai thì bớt một
      if (v > 0) out.miss[id] = v; else delete out.miss[id];
    }
    for (const [k, n] of Object.entries(results.marks || {})) { const key = dayKey(now) + "/" + k; out.marks[key] = (out.marks[key] || 0) + n; }
    const oldest = dayKey(dayAt(now, -KEEP_MARKS));
    for (const k of Object.keys(out.marks)) if (k.slice(0, 10) < oldest) delete out.marks[k];
    const put = (id, lv) => {
      const n = ((out.words[id] || {}).n || 0) + 1;
      const due = new Date(dayStart(now));
      due.setDate(due.getDate() + INTERVALS[lv - 1]);
      out.words[id] = { lv, due: due.getTime(), n };
    };
    if (!practice) {
      for (const id of results.right) put(id, Math.min(6, ((out.words[id] || {}).lv || 0) + 1));
      for (const id of results.wrong) put(id, 1);
    }
    const n = results.right.length + results.wrong.length;
    if (n) out.days[dayKey(now)] = (out.days[dayKey(now)] || 0) + n;
    return out;
  }

  const live = (state, id) => !(state.skipped || {})[id];
  const dueIds = (state, ids, now) =>
    [...new Set(ids)].filter((id) => live(state, id) && (state.words || {})[id] && state.words[id].due <= now)
      .sort((a, b) => state.words[a].due - state.words[b].due);
  const newIds = (state, ids) => [...new Set(ids)].filter((id) => live(state, id) && !(state.words || {})[id]);
  function streak(state, now) {
    const days = state.days || {};
    const d = new Date(dayStart(now));
    if (!days[dayKey(d)]) d.setDate(d.getDate() - 1); // hôm nay chưa học thì chuỗi chưa mất
    let n = 0;
    while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---------- số liệu cho trang Thống kê ----------
  const hardIds = (state) => Object.keys(state.miss || {}).filter((id) => state.miss[id] >= HARD && live(state, id)).sort((a, b) => state.miss[b] - state.miss[a]);
  // n ngày gần nhất, ngày cuối là hôm nay
  const history = (state, now, n) => Array.from({ length: n }, (_, i) => { const d = dayAt(now, i - n + 1); return { date: d, n: (state.days || {})[dayKey(d)] || 0 }; });
  // Số từ đến hạn n ngày tới; ngày đầu là hôm nay, gồm cả từ quá hạn
  function forecast(state, ids, now, n) {
    const out = Array.from({ length: n }, (_, i) => ({ date: dayAt(now, i), n: 0 })), ends = out.map((_, i) => dayAt(now, i + 1).getTime());
    for (const id of new Set(ids)) {
      const w = (state.words || {})[id];
      if (!w || !live(state, id)) continue;
      const i = ends.findIndex((e) => w.due < e);
      if (i >= 0) out[i].n++;
    }
    return out;
  }
  function longest(state) {
    let best = 0, run = 0, next = "";
    for (const k of Object.keys(state.days || {}).filter((x) => state.days[x] > 0).sort()) {
      run = k === next ? run + 1 : 1; best = Math.max(best, run);
      const [y, m, d] = k.split("-").map(Number); next = dayKey(new Date(y, m - 1, d + 1));
    }
    return best;
  }
  function accuracy(state, now, n) {
    const from = dayKey(dayAt(now, 1 - n)), out = Object.fromEntries(STAGES.map((t) => [t, { right: 0, total: 0 }]));
    for (const [k, v] of Object.entries(state.marks || {})) {
      const [day, type, ok] = k.split("/");
      if (day < from || !out[type]) continue;
      out[type].total += v; if (ok === "1") out[type].right += v;
    }
    return out;
  }
  // Phiếu bé ngoan suy ra từ tiến độ, không lưu riêng. best: kỷ lục nối từ, mili giây
  function badges(state, sets, words) {
    const learned = Object.keys(state.words || {}).filter((id) => words[id]).length, run = longest(state), days = Object.values(state.days || {}).filter((n) => n > 0).length;
    const full = Math.max(0, ...sets.map((s) => s.ids.filter((id) => (state.words || {})[id]).length / s.ids.length)), match = (state.best || {}).match || 0;
    const step = (have, need) => ({ have: Math.min(have, need), need, done: have >= need });
    return [
      ...[10, 50, 100, 300, 1000].map((n) => ({ id: "w" + n, name: `Học ${n.toLocaleString("vi-VN")} từ`, ...step(learned, n) })),
      ...[3, 7, 30].map((n) => ({ id: "s" + n, name: `Học ${n} ngày liền`, ...step(run, n) })),
      ...[20, 100].map((n) => ({ id: "d" + n, name: `Đủ ${n} buổi học`, ...step(days, n) })),
      { id: "set", name: "Học hết một bộ từ", unit: "%", ...step(Math.floor(full * 100), 100) },
      { id: "match", name: "Nối từ dưới 20 giây", have: 0, need: 0, done: match > 0 && match < 20000 },
    ];
  }

  const api = { DAY, INTERVALS, DEFAULTS, STAGES, norm, mask, hint, hide, askVi, shuffle, createSession, applyResult, createStore, dueIds, newIds, streak, dayKey, clozeOf, hardIds, history, forecast, longest, accuracy, badges };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Session = api;
})(this);
