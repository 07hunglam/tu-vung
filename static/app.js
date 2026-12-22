"use strict";
const LV = ["Quên", "Khó", "Chưa ổn", "Tạm ổn", "Tốt", "Nhớ sâu"];
const POS_VI = { noun: "danh từ", verb: "động từ", adjective: "tính từ", adverb: "trạng từ", preposition: "giới từ", pronoun: "đại từ", determiner: "từ hạn định", conjunction: "liên từ", interjection: "thán từ", number: "số từ", phrase: "cụm từ", name: "tên riêng" };
const app = document.getElementById("app"), toastEl = document.getElementById("toast");
let WORDS = {}, SETS = [], state = {}, onKey = null, onLeave = null;

// ---------- tiện ích ----------
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e[k] = v;
    else if (k === "class") e.className = v;
    else if (k === "value" || k === "checked" || k === "disabled") e[k] = v;
    else if (k === "style") e.style.cssText = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const SITE = document.title;
// Tên trang theo tiêu đề đang mở, để phân biệt các tab và các bước trong lịch sử trình duyệt
const show = (...kids) => {
  app.replaceChildren(...kids.flat(9).filter(Boolean));
  const t = app.querySelector("h1");
  document.title = t ? `${t.textContent} | ${SITE}` : SITE;
};
document.getElementById("skip").onclick = () => app.focus();
let toastTimer;
function toast(msg) { toastEl.textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toastEl.textContent = ""), 3500); }
const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const clone = (x) => JSON.parse(JSON.stringify(x));

function fill(s) {
  const d = clone(Session.DEFAULTS), t = s.settings || {};
  return { words: {}, skipped: {}, starred: {}, mySets: [], days: {}, marks: {}, miss: {}, best: {}, custom: [], ...s, settings: { ...d, ...t, new: { ...d.new, ...t.new }, review: { ...d.review, ...t.review } } };
}
// Mọi thay đổi tiến độ đi qua change(); sửa thẳng state thì sẽ mất khi có hai tab
const store = Session.createStore({
  load: async () => fill(await Backend.read()),
  send: async (s) => (await Backend.write(s)).rev,
  get: () => state,
  set: (s) => { state = s; syncCustom(); },
});
const change = store.change;
// Đồng bộ nhiều máy chỉ có ở bản web (web/sync.js)
const Sync = typeof createSync === "undefined" ? null : createSync({
  get: () => state, change, save: store.save, fill, defaults: Session.DEFAULTS, intervals: Session.INTERVALS,
  onChange: () => { sidebar(); if (/^(#\/)?$/.test(location.hash)) home(); if (location.hash === "#/account" && !Account.name && document.querySelector("[data-me]")) account(); }, // trang khác có thể đang gõ dở, để yên
});
const Account = Sync && createAccount({ sync: Sync });
const save = async () => { await store.save(); if (Sync) Sync.touch(); };
const setFlag = (key, id, on) => change((s) => { if (on) s[key][id] = true; else delete s[key][id]; });
const saveQuiet = () => save().catch((e) => toast("Chưa lưu được: " + e.message + (e.stale ? "." : ". " + Backend.saveHint)));

const customSets = () => state.custom.map((c) => ({ id: c.id, name: c.name, group: "Bộ tự tạo", desc: "Bạn tự tạo", ids: Object.keys(c.words), custom: true }));
const allSets = () => [...customSets(), ...SETS];
const setOf = (id) => allSets().find((s) => s.id === id);
const mySets = () => allSets().filter((s) => s.custom || state.mySets.includes(s.id));
const myIds = () => [...new Set(mySets().flatMap((s) => s.ids))];
function syncCustom() { for (const c of state.custom) Object.assign(WORDS, c.words); }

// ---------- phát âm ----------
let voices = [];
const loadVoices = () => { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; };
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function speak(text, lang = "en-US", rate = 0.9) {
  if (!window.speechSynthesis) return toast("Trình duyệt này không có giọng đọc.");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const en = voices.filter((v) => v.lang.replace("_", "-").startsWith("en"));
  if (voices.length && !en.length) return toast("Máy chưa có giọng đọc tiếng Anh. Cài thêm giọng tiếng Anh trong phần cài đặt của máy.");
  u.voice = en.find((v) => v.lang.replace("_", "-") === lang && /natural|google/i.test(v.name)) || en.find((v) => v.lang.replace("_", "-") === lang) || en[0] || null; if (u.voice && lang === "en-GB" && !/GB$/.test(u.voice.lang)) toast("Máy chưa có giọng Anh-Anh nên đang đọc giọng " + u.voice.lang + ". Edge có sẵn giọng này.");
  u.lang = lang; u.rate = rate;
  speechSynthesis.speak(u);
}

// ---------- mảnh giao diện dùng chung ----------
// Hình trong DOODLES là chuỗi cố định, không bao giờ chứa dữ liệu
function art(name, cls = "") {
  const e = h("span", { class: "art " + cls, "aria-hidden": "true" });
  e.innerHTML = DOODLES[name];
  return e;
}
const title = (text, pic) => h("div", { class: "title" }, h("h1", null, text), pic && art(pic));
const lvOf = (id) => (state.words[id] || {}).lv || 0;
// Từ tiếng Anh tô dạ quang theo mức nhớ; mức 0 là chưa học
const hl = (w, lv, cls = "") => h("span", { class: `hl ${lv ? "" : "new "}${cls}`, lang: "en", style: lv && `--c:var(--l${lv})` }, w);
const posTag = (x) => h("span", { class: "tag" }, POS_VI[x.pos] || x.pos);
const ipaRow = (x) => h("div", { class: "row ipa" }, [["UK", x.uk, "en-GB"], ["US", x.us, "en-US"]].map(([n, t, l]) =>
  h("span", { class: "row" }, h("button", { type: "button", "aria-label": `Nghe giọng ${n}: ${x.w}`, onclick: () => speak(x.w, l) }, art("sound"), n), t || "")));
const info = (x) => [h("p", null, h("b", null, x.vi)), x.en !== x.vi && h("p", { class: "dim" }, x.en), x.ex && h("p", { class: "ex" }, x.ex, x.exvi && h("br"), x.exvi)];
function starBtn(id) {
  const b = h("button", { type: "button", class: "icon" });
  const draw = () => { const on = !!state.starred[id]; b.replaceChildren(art(on ? "starOn" : "starOff")); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", "Đánh dấu " + WORDS[id].w); };
  b.onclick = (e) => { e.stopPropagation(); setFlag("starred", id, !state.starred[id]); draw(); saveQuiet(); };
  draw();
  return b;
}
function lvTag(id) {
  const p = state.words[id];
  if (state.skipped[id]) return h("span", { class: "tag" }, "Đã bỏ qua");
  return h("span", { class: "tag row" }, p && h("i", { class: "lv", style: `background:var(--l${p.lv})` }), p ? `Lv.${p.lv}` : "Chưa học");
}
function wordCard(id) {
  const x = WORDS[id];
  const skip = h("button", { type: "button" });
  const card = h("article", { class: "card word" });
  const draw = () => {
    skip.textContent = state.skipped[id] ? "Học lại từ này" : "Bỏ qua";
    card.replaceChildren(h("div", { class: "row between" }, h("h3", null, hl(x.w, lvOf(id))), starBtn(id)), h("div", { class: "row" }, posTag(x), x.lv && h("span", { class: "tag" }, x.lv), lvTag(id)), ipaRow(x), ...info(x).filter(Boolean), h("div", { class: "row", style: "margin-top:auto" }, skip));
    [...card.querySelectorAll(".row")].forEach((r) => r.childNodes.forEach((n) => n.nodeType === 3 && !n.data && n.remove()));
  };
  skip.onclick = () => { setFlag("skipped", id, !state.skipped[id]); draw(); saveQuiet(); };
  draw();
  return card;
}
function wordList(ids, empty) {
  const box = h("div", { class: "grid" }), more = h("button", { type: "button" }, "Xem thêm");
  let n = 0;
  more.onclick = () => { box.append(...ids.slice(n, n + 60).map(wordCard)); n += 60; more.hidden = n >= ids.length; };
  more.onclick();
  return ids.length ? [box, h("p", { style: "margin-top:16px" }, more)] : [h("p", { class: "dim" }, empty)];
}
function toggleMine(s) {
  const on = !state.mySets.includes(s.id);
  change((st) => { st.mySets = st.mySets.filter((x) => x !== s.id).concat(on ? s.id : []); });
  saveQuiet(); sidebar();
}
const coverOf = (s) => (allSets().findIndex((x) => x.id === s.id) + 1) % 6 + 1;
function setCard(s) {
  const b = h("button", { type: "button" });
  const draw = () => { const on = state.mySets.includes(s.id); b.textContent = on ? "Bỏ khỏi kho" : "Thêm vào kho"; b.className = on ? "" : "on"; };
  b.onclick = () => { toggleMine(s); draw(); };
  draw();
  const c = counts(s.ids), learned = c.reduce((x, y) => x + y, 0);
  return h("article", { class: "setcard" }, h("div", { class: "cover", style: `--cover:var(--c${coverOf(s)})` }, h("h3", null, h("a", { href: "#/set/" + s.id }, s.name)), h("p", { class: "peek", lang: "en" }, s.ids.slice(0, 4).map((i) => WORDS[i].w).join(", "))),
    h("div", { class: "strip", "aria-hidden": "true" }, c.map((n, i) => n > 0 && h("i", { style: `background:var(--l${i + 1});width:${(n / s.ids.length) * 100}%` }))),
    h("p", null, `${s.ids.length} từ, đã học ${learned}`), h("div", { class: "row" }, !s.custom && b, h("a", { class: "btn", href: "#/set/" + s.id }, "Mở")));
}
function counts(ids) {
  const c = Array(6).fill(0);
  for (const i of ids) if (state.words[i] && !state.skipped[i]) c[state.words[i].lv - 1]++;
  return c;
}
function chart(ids) {
  const c = counts(ids), sum = c.reduce((a, b) => a + b, 0), max = Math.max(1, ...c);
  return h("ul", { class: "levels" }, c.map((n, i) => h("li", { class: n ? "" : "none" }, h("span", null, `Lv.${i + 1} ${LV[i]}`), h("div", { "aria-hidden": "true" }, h("i", { style: `background:var(--l${i + 1});width:${(n / max) * 100}%` })), h("span", null, sum ? `${n} (${Math.round((n / sum) * 100)}%)` : "0"))));
}

// ---------- các trang ----------
// Từ đến hạn trước, rồi từ đã học, rồi từ sắp học. Chưa học gì thì lấy sáu từ B1 làm mẫu cho sáu mức
function wall(learned, ids, now) {
  const item = (i, lv, note) => h("li", null, h("button", { type: "button", "aria-label": "Nghe: " + WORDS[i].w, onclick: () => speak(WORDS[i].w) }, hl(WORDS[i].w, lv, "sweep")), note);
  const short = (l) => l.filter((i) => WORDS[i].w.length < 13);
  if (!learned.length) return h("ul", { class: "wall" }, Session.shuffle(short(setOf("b1").ids), Math.random).slice(0, 6).map((i, n) => item(i, n + 1, LV[n])));
  const due = Session.dueIds(state, learned, now), rest = Session.shuffle(learned.filter((i) => !state.skipped[i]), Math.random);
  return h("ul", { class: "wall" }, [...new Set(short([...due.slice(0, 40), ...rest.slice(0, 40), ...Session.newIds(state, ids).slice(0, 40)]))].slice(0, 9).map((i) => item(i, lvOf(i))));
}
function home() {
  const ids = myIds(), now = Date.now(), learned = learnedIds();
  const due = Session.dueIds(state, learned, now).length, fresh = Session.newIds(state, ids).length, streak = Session.streak(state, now);
  const any = learned.length > 0;
  const head = due ? `${due} từ đang chờ bạn ôn` : any ? "Hôm nay không còn từ nào đến hạn" : "Học từ mới, ôn đúng lúc sắp quên";
  const sub = due ? "Trả lời đúng thì từ lên một mức và lâu hơn mới phải ôn lại." : any ? "Học thêm từ mới, hoặc nghỉ." : "Mỗi từ được tô theo mức nhớ của bạn, từ Quên đến Nhớ sâu.";
  const day = new Intl.DateTimeFormat("vi-VN", { weekday: "long" }).format(now), d = new Date(now);
  show(Backend.problem && h("div", { class: "card err", role: "alert", style: "margin-bottom:20px" }, Backend.problem + " ", h("a", { href: "#/settings" }, "Mở Cài đặt")), h("p", { class: "date" }, `${day}, ngày ${d.getDate()} tháng ${d.getMonth() + 1} năm ${d.getFullYear()}`),
    h("section", { class: "hero" },
      h("div", null, h("h1", null, head), h("p", null, sub), any && streak > 1 && h("p", null, `Bạn đã học ${streak} ngày liền.`),
        h("div", { class: "row" }, any && h("button", { type: "button", class: due ? "cta" : "ghost", disabled: !due, onclick: () => go("#/learn?mode=review") }, "Luyện tập"),
          h("button", { type: "button", class: due ? "ghost" : "cta", onclick: () => go(ids.length ? "#/learn?mode=new" : "#/explore") }, ids.length ? `Học từ mới (còn ${fresh})` : "Chọn bộ từ đầu tiên"))),
      h("div", { class: "scene" }, wall(learned, ids, now), art("plane", "plane"), art("star", "star"), art("bulb", "bulb"), art(due || !any ? "happy" : "sleep", "pal"))),
    h("div", { class: "duo" }, weekCard(now), wordOfDay(now)), any && practiceNotes(),
    h("section", null, h("div", { class: "row between" }, h("h2", null, `${vn(learned.length)} từ đã học`), h("div", { class: "row" }, h("a", { href: "#/stats" }, "Thống kê"), h("a", { href: "#/learned" }, "Các từ đã học"), h("a", { href: "#/skipped" }, "Các từ bỏ qua"))), chart(learned)),
    h("section", null, h("div", { class: "row between" }, h("h2", null, "Kho từ của bạn"), h("a", { href: "#/explore" }, "Khám phá bộ từ")), mySets().length ? h("div", { class: "grid" }, mySets().map(setCard)) : h("div", { class: "row" }, art("sleep", "small"), h("p", null, "Kho đang trống. Vào Khám phá bộ từ để thêm."))),
    Backend.notice && !(Sync && Sync.code) && h("p", { class: "dim" }, (Sync && Sync.error || Backend.notice) + " ", h("a", { href: Sync ? "#/account" : "#/settings" }, Sync ? "Đăng nhập để học trên nhiều máy" : "Sao lưu")),
    Account && h("p", { class: "dim" }, h("a", { href: "#/sources" }, "Nguồn và giấy phép")));
  document.title = SITE;
}
function explore() {
  const box = h("div"), q = h("input", { type: "search", placeholder: "Tìm bộ từ, ví dụ: TOEIC, B2, du lịch", "aria-label": "Tìm bộ từ" });
  const draw = () => {
    const k = fold(q.value), groups = {};
    for (const s of allSets()) if (fold(s.name + " " + s.group).includes(k)) (groups[s.group] = groups[s.group] || []).push(s);
    box.replaceChildren(...Object.entries(groups).map(([g, l]) => h("section", null, h("h2", null, g), h("div", { class: "grid" }, l.map(setCard)))));
    if (!box.firstChild) box.append(h("p", { class: "dim" }, "Không có bộ từ nào khớp."));
  };
  q.oninput = draw; draw();
  show(title("Khám phá bộ từ", "books"), h("p", null, q), h("p", { style: "margin-bottom:28px" }, h("a", { href: "#/custom" }, "Tự tạo bộ từ của bạn")), box);
}
function setPage(id) {
  const s = setOf(id);
  if (!s) return show(h("h1", null, "Không tìm thấy bộ từ"), h("a", { href: "#/explore" }, "Về trang khám phá"));
  const now = Date.now(), due = Session.dueIds(state, s.ids, now).length, fresh = Session.newIds(state, s.ids).length;
  const q = h("input", { type: "search", placeholder: "Tìm trong bộ này", "aria-label": "Tìm trong bộ này" });
  const lv = h("select", { "aria-label": "Lọc theo level" }, h("option", { value: "" }, "Mọi level"), h("option", { value: "0" }, "Chưa học"), LV.map((n, i) => h("option", { value: i + 1 }, `Lv.${i + 1} ${n}`)));
  const star = h("button", { type: "button", "aria-pressed": "false" }, art("starOn"), "Từ đánh dấu"), box = h("div");
  let only = false;
  const draw = () => {
    const k = fold(q.value.trim());
    const l = s.ids.filter((i) => (!only || state.starred[i]) && (lv.value === "" || ((state.words[i] || {}).lv || 0) === +lv.value) && (!k || fold(WORDS[i].w + "\n" + WORDS[i].vi).includes(k)));
    box.replaceChildren(...wordList(l, "Không có từ nào khớp bộ lọc."));
  };
  q.oninput = lv.onchange = draw;
  star.onclick = () => { only = !only; star.classList.toggle("on", only); star.setAttribute("aria-pressed", only); draw(); };
  draw();
  const mine = h("button", { type: "button", onclick: () => { toggleMine(s); setPage(id); } }, state.mySets.includes(id) ? "Bỏ khỏi kho" : "Thêm vào kho");
  show(title(s.name), h("p", { class: "dim" }, `${s.ids.length} từ. Nguồn: ${s.desc}`),
    h("div", { class: "row", style: "margin-bottom:20px" }, h("button", { type: "button", class: "primary", disabled: !due, onclick: () => go(`#/learn?mode=review&set=${id}`) }, `Ôn tập ${due} từ`),
      h("button", { type: "button", disabled: !fresh, onclick: () => go(`#/learn?mode=new&set=${id}`) }, `Học từ mới (còn ${fresh})`), h("a", { class: "btn", href: "#/flash/" + id }, "Flashcards"), !s.custom && mine),
    h("section", null, chart(s.ids)),
    h("div", { class: "row", style: "margin-bottom:16px;flex-wrap:nowrap" }, q, h("div", { style: "flex:none" }, lv)), h("p", null, star), box);
}
function learn(params) {
  const extra = params.get("mode") === "practice" && Object.hasOwn(PRACTICE, params.get("kind")) && PRACTICE[params.get("kind")];
  const s = !extra && params.get("set") && setOf(params.get("set")), mode = extra ? "practice" : params.get("mode") === "new" ? "new" : "review", now = Date.now();
  const cfg = extra ? { ...state.settings, practice: extra.plan } : state.settings, name = extra ? extra.name : s ? s.name : mode === "new" ? "Học từ mới" : "Luyện tập";
  const base = extra ? extra.ids() : s ? s.ids : mode === "new" ? myIds() : Object.keys(state.words).filter((i) => WORDS[i]);
  let ids = extra ? (extra === PRACTICE.hard ? base : Session.shuffle(base, Math.random)) : mode === "new" ? Session.newIds(state, base) : Session.dueIds(state, base, now);
  if (mode === "new" && cfg.randomNew) ids = Session.shuffle(ids, Math.random);
  ids = ids.slice(0, mode === "new" ? cfg.newMax : cfg.reviewMax);
  const back = s ? "#/set/" + s.id : "#/";
  if (!ids.length) return show(art("sleep", "big"), h("h1", null, extra ? extra.name : mode === "new" ? "Hết từ mới" : "Không còn từ đến hạn"), h("p", null, extra ? extra.empty : mode === "new" ? "Bạn đã học hết từ trong phần này." : "Quay lại khi có từ đến hạn, hoặc học thêm từ mới."), h("a", { class: "btn", href: back }, "Quay lại"));
  const ses = Session.createSession({ words: WORDS, ids, mode, settings: cfg, pool: base.length >= 20 ? base : Object.keys(WORDS) });
  const had = new Set(myBadges().filter((b) => b.done).map((b) => b.id));
  const fillBar = h("i"), slot = h("div"), head = h("h2", { style: "margin:0" });
  const skip = h("button", { type: "button", onclick: () => { const id = ses.skip(); if (id) { setFlag("skipped", id, true); saveQuiet(); step(); } } }, "Bỏ qua từ này");
  show(h("div", { class: "study" }, h("div", { class: "row between" }, h("h1", { style: "margin:0" }, name), h("a", { class: "btn", href: back }, "Thoát")),
    h("div", { class: "bar", role: "progressbar", "aria-label": "Tiến độ phiên học", "aria-valuemin": 0, "aria-valuemax": 100 }, fillBar), h("div", { class: "row between" }, head, skip), slot), art("ruler", "desk-l"), art("books", "desk-r"));
  const barEl = fillBar.parentNode;

  const saved = new Set();
  let marks = {}; // kết quả từng dạng bài, ghi cùng lúc với từ vừa xong
  // Lưu ngay khi xong từng từ, thoát giữa chừng không mất
  // Câu đã trả lời của từ chưa xong cũng vào thống kê, kể cả khi thoát giữa chừng
  function flushMarks() {
    if (!Object.keys(marks).length) return false;
    const res = { right: [], wrong: [], marks }, now = Date.now();
    marks = {}; change((s) => Session.applyResult(s, res, now));
    return true;
  }
  onLeave = () => { if (flushMarks()) saveQuiet(); };
  function commit() {
    const all = ses.results(), res = { right: all.right.filter((i) => !saved.has(i)), wrong: all.wrong.filter((i) => !saved.has(i)) };
    if (!res.right.length && !res.wrong.length) return;
    [...res.right, ...res.wrong].forEach((i) => saved.add(i));
    res.miss = Object.fromEntries([...res.right, ...res.wrong].map((i) => [i, ses.wrongOf(i)])); res.marks = marks; marks = {};
    const now = Date.now();
    change((s) => Session.applyResult(s, res, now, { practice: !!extra }));
    if (!ses.done) saveQuiet();
  }
  function step() {
    commit();
    const pct = Math.round(ses.progress() * 100);
    fillBar.style.transform = `scaleX(${pct / 100})`; barEl.setAttribute("aria-valuenow", pct);
    if (ses.done) return finish();
    const c = ses.current(), x = c.word;
    onKey = null; skip.disabled = false;
    const say = (rate) => speak(x.w, "en-US", rate);
    if (c.type === "intro") {
      head.textContent = "Từ mới";
      const b = h("button", { type: "button", class: "primary wide", onclick: () => { ses.answer(); ses.next(); step(); } }, "Tiếp tục");
      slot.replaceChildren(h("div", { class: "ask" }, h("p", { class: "w" }, hl(x.w, lvOf(c.id))), h("p", null, posTag(x)), ipaRow(x), h("p", { class: "m", style: "margin-top:14px" }, x.vi), x.en !== x.vi && h("p", null, x.en), x.ex && h("p", { class: "dim" }, x.ex)), b);
      b.focus(); if (cfg.autoSpeak) say(0.9);
      return;
    }
    if (c.options) {
      head.textContent = c.type === "meaning" ? "Chọn nghĩa đúng" : c.type === "cloze" ? "Chọn từ điền vào câu" : "Chọn từ đúng";
      const btns = c.options.map((o, i) => h("button", { type: "button", onclick: () => pick(i) }, h("kbd", null, i + 1), h("span", null, o.text)));
      const pick = (i) => {
        if (ses.answered || !btns[i]) return;
        const r = ses.answer(i);
        btns.forEach((b, j) => { b.disabled = true; const m = c.options[j].ok ? "right" : j === i && "wrong"; if (m) { b.classList.add(m); b.append(art(m === "right" ? "ok" : "no", "mark")); } });
        feedback(r);
      };
      slot.replaceChildren(h("div", { class: "ask" }, c.type === "meaning" ? [h("p", { class: "w" }, hl(x.w, lvOf(c.id))), h("p", null, posTag(x)), ipaRow(x)] : [h("p", { class: "m", lang: c.type === "cloze" ? "en" : null }, c.prompt), c.type === "cloze" && h("p", null, "Nghĩa cần điền: ", Session.askVi(x)), h("p", { style: "margin:0" }, posTag(x))].filter(Boolean)), h("div", { class: "opts" }, btns));
      onKey = (e) => { if (/^[1-4]$/.test(e.key)) { e.preventDefault(); pick(+e.key - 1); } };
      if (c.type === "meaning" && cfg.autoSpeak) say(0.9);
      app.focus({ preventScroll: true });
      return;
    }
    head.textContent = c.type === "listen" ? "Nghe và viết lại" : c.copy ? "Chép lại từ" : "Điền từ";
    let lvl = 0;
    const m = h("span", { class: "mask" }, Session.mask(x.w));
    const inp = h("input", { type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", lang: "en", "aria-label": "Gõ từ tiếng Anh", placeholder: "Gõ từ tiếng Anh" });
    const send = h("button", { class: "primary", type: "submit" }, "Trả lời");
    const hintBtn = h("button", { type: "button", onclick: () => { lvl = Math.min(2, lvl + 1); m.textContent = Session.hint(x.w, lvl); inp.focus(); } }, "Gợi ý");
    const form = h("form", { class: "typing", onsubmit: (e) => { e.preventDefault(); if (ses.answered || !inp.value.trim()) return; inp.disabled = send.disabled = hintBtn.disabled = true; feedback(ses.answer(inp.value)); } }, inp, send);
    const hints = h("div", { class: "row", style: "margin-bottom:14px" }, h("span", null, "Từ cần viết: ", m), hintBtn);
    if (c.type === "listen") slot.replaceChildren(h("div", null, h("div", { class: "listen" }, h("button", { type: "button", class: "cta", onclick: () => { say(0.9); inp.focus(); } }, art("sound"), "Tốc độ bình thường"), h("button", { type: "button", class: "ghost", onclick: () => { say(0.5); inp.focus(); } }, art("sound"), "Tốc độ chậm")),
      hints, form, h("p", { style: "margin-top:14px" }, h("button", { type: "button", onclick: () => { if (!ses.answered) { ses.skipListening(); step(); } } }, "Không thể nghe lúc này"))));
    else slot.replaceChildren(...[h("div", { class: "ask" }, c.copy && h("p", { class: "w" }, hl(x.w, lvOf(c.id))), h("p", { class: "m" }, c.copy ? x.vi : Session.askVi(x)), x.en !== x.vi && h("p", null, c.copy ? x.en : Session.hide(x.en, x.w)), h("p", { style: "margin:0" }, posTag(x))), !c.copy && hints, form, c.copy && h("p", { class: "dim", style: "margin-top:10px" }, "Lần đầu bạn nhìn từ và chép lại, các lần sau từ sẽ bị ẩn.")].filter(Boolean));
    inp.focus();
    if (c.type === "listen") say(0.9);
  }
  function feedback(r) {
    const k = `${ses.current().type}/${+r.correct}`; marks[k] = (marks[k] || 0) + 1;
    commit();
    skip.disabled = true;
    const b = h("button", { type: "button", class: "primary", onkeydown: (e) => { if (e.repeat) e.preventDefault(); }, onclick: () => { if (!ses.answered) return; ses.next(); step(); } }, "Tiếp tục");
    const box = h("div", { class: "card fb " + (r.correct ? "ok" : "no"), role: "status" }, art(r.correct ? "happy" : "oops", "pal"), h("div", { class: "word" }, h("strong", null, r.correct ? "Chính xác" : "Chưa chính xác"), h("div", { class: "row" }, hl(r.word.w, lvOf(ses.current().id), "sweep"), posTag(r.word), ipaRow(r.word)), info(r.word)), b);
    slot.append(box);
    if (cfg.autoSpeak && ses.current().type !== "meaning") speak(r.word.w);
    // chờ nhả phím: Enter đang giữ để nộp bài không được bấm luôn nút Tiếp tục
    const arm = () => { b.focus({ preventScroll: true }); box.scrollIntoView({ block: "nearest" }); };
    setTimeout(arm, 250);
  }
  function finish() {
    onKey = null; flushMarks();
    const res = ses.results();
    const msg = h("div", { "aria-live": "polite" });
    const trySave = () => save().then(() => msg.replaceChildren(), (e) => msg.replaceChildren(h("div", { class: "card err" }, h("p", null, "Chưa lưu được kết quả: " + e.message + `. Đừng đóng trang này. ${Backend.saveHint} Rồi bấm Thử lưu lại.`), h("button", { type: "button", onclick: trySave }, "Thử lưu lại"))));
    trySave();
    const list = (l) => l.length ? h("ol", { class: "res" }, l.map((i) => h("li", null, hl(WORDS[i].w, lvOf(i)), lvTag(i)))) : h("p", { class: "dim" }, "Không có từ nào.");
    const good = res.right.length, total = good + res.wrong.length;
    const remark = !total ? "Chưa chấm từ nào trong phiên này." : good === total ? "Đúng hết. Giữ phong độ nhé!" : good * 2 >= total ? "Khá tốt. Xem lại mấy từ sai rồi học tiếp." : extra ? "Cần luyện thêm. Xem lại các từ sai nhé." : "Cần ôn thêm. Các từ sai sẽ sớm gặp lại.";
    const again = h("button", { type: "button", class: "primary", onclick: () => learn(params) }, "Học tiếp");
    show(h("div", { class: "study" }, h("h1", null, "Kết quả luyện tập"),
      h("div", { class: "marks" }, h("div", null, h("h2", null, "Điểm"), h("p", { class: "score", "aria-label": `Đúng ${good} trên ${total} từ` }, `${good}/${total}`, art("ring"))), h("div", null, h("h2", null, "Lời phê"), h("p", { class: "remark" }, remark)), art(good * 2 >= total ? "happy" : "oops", "pal")), msg, newSlips(had), h("div", { class: "row", style: "margin-bottom:20px" }, again, h("a", { class: "btn", href: "#/" }, "Trở về trang chính")),
      h("div", { class: "grid" }, h("section", { class: "card" }, h("h2", null, "Danh sách đúng"), h("p", { class: "dim" }, extra ? "Trả lời đúng ngay từ lần đầu." : "Lên một level, ôn lại sau lâu hơn."), list(res.right)), h("section", { class: "card" }, h("h2", null, "Danh sách sai"), h("p", { class: "dim" }, extra ? "Sai ít nhất một lần. Mức nhớ giữ nguyên." : "Sai từ 3 lần trong phiên, về Lv.1."), list(res.wrong)))));
    again.focus();
  }
  step();
}
function flash(id) {
  const s = setOf(id);
  if (!s) return setPage(id);
  let ids = s.ids.filter((i) => !state.skipped[i]), n = 0, back = false;
  if (!ids.length) return show(h("h1", null, s.name), h("p", null, "Mọi từ trong bộ này đã bị bỏ qua."), h("a", { class: "btn", href: "#/set/" + id }, "Quay lại"));
  const slot = h("div");
  const move = (d) => { n = Math.max(0, Math.min(ids.length - 1, n + d)); back = false; draw(); };
  const flip = () => { back = !back; draw(); };
  const draw = () => {
    const x = WORDS[ids[n]];
    const card = h("button", { type: "button", class: "flash", onclick: flip, "aria-label": back ? `Mặt sau: ${x.vi}. ${x.en}` : `Mặt trước: ${x.w}. Bấm để lật` }, back ? [h("span", { class: "m" }, x.vi), x.en !== x.vi && h("span", null, x.en), x.ex && h("span", { class: "dim" }, x.ex)] : [h("span", { class: "w" }, hl(x.w, lvOf(ids[n]))), posTag(x), h("span", { class: "dim" }, x.us || x.uk)]);
    slot.replaceChildren(card, h("div", { class: "row between", style: "margin-top:16px" }, h("button", { type: "button", disabled: n === 0, onclick: () => move(-1) }, art("prev"), "Trước"), h("span", null, `${n + 1}/${ids.length}`), h("button", { type: "button", disabled: n === ids.length - 1, onclick: () => move(1) }, "Sau", art("next"))),
      h("div", { class: "row", style: "margin-top:16px;justify-content:center" }, ipaRow({ ...x, uk: "", us: "" }), starBtn(ids[n])));
    card.focus({ preventScroll: true });
  };
  onKey = (e) => { if (e.key === "ArrowRight") move(1); else if (e.key === "ArrowLeft") move(-1); };
  show(h("div", { class: "study desk" }, h("div", { class: "row between", style: "margin-bottom:16px" }, h("h1", { style: "margin:0" }, s.name), h("div", { class: "row" }, h("button", { type: "button", onclick: () => { ids = Session.shuffle(ids, Math.random); n = 0; back = false; draw(); } }, "Xáo trộn"), h("a", { class: "btn", href: "#/set/" + id }, "Thoát"))), slot, h("p", { class: "dim keys", style: "margin-top:16px;text-align:center" }, "Space hoặc Enter để lật, phím ← → để chuyển thẻ.")), art("ruler", "desk-l"), art("books", "desk-r"));
  draw();
}
function search() {
  const box = h("div"), q = h("input", { type: "search", placeholder: "Gõ tiếng Anh hoặc tiếng Việt", "aria-label": "Tìm từ" });
  let t;
  const draw = () => {
    const k = fold(q.value.trim());
    if (k.length < 2) return box.replaceChildren(h("p", { class: "dim" }, "Gõ ít nhất 2 ký tự."));
    const rank = (x) => { const w = fold(x.w); return w === k ? 0 : w.startsWith(k) ? 1 : w.includes(k) ? 2 : fold(x.vi).includes(k) ? 3 : 9; };
    const l = Object.keys(WORDS).map((i) => [rank(WORDS[i]), i]).filter((r) => r[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 100).map((r) => r[1]);
    box.replaceChildren(...wordList(l, "Không tìm thấy từ nào."));
  };
  q.oninput = () => { clearTimeout(t); t = setTimeout(draw, 150); };
  draw(); show(title("Tìm từ", "lens"), h("p", null, q), box); q.focus();
}
function custom() {
  const name = h("input", { type: "text", maxlength: 80, required: true }), ta = h("textarea", { rows: 8, required: true, placeholder: "resilient | kiên cường | able to recover quickly | She is resilient.\nbank\nanalysis" });
  const pickSet = h("select", null, h("option", { value: "" }, "Bộ mới"), state.custom.map((c) => h("option", { value: c.id }, c.name))), msg = h("div", { role: "status" });
  const nameBox = h("label", null, "Tên bộ từ", name);
  pickSet.onchange = () => { nameBox.hidden = !!pickSet.value; name.required = !pickSet.value; };
  const byWord = {};
  for (const [i, x] of Object.entries(WORDS)) if (!i.startsWith("my:")) (byWord[Session.norm(x.w)] = byWord[Session.norm(x.w)] || x);
  const add = async (e) => {
    e.preventDefault();
    const bad = [], items = [];
    for (const line of ta.value.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const [w, vi = "", en = "", ex = ""] = line.split("|").map((x) => x.trim()), d = byWord[Session.norm(w)] || {};
      const x = { w, pos: d.pos || "phrase", uk: d.uk || "", us: d.us || "", vi: vi || d.vi || Session.hide(en, w), en: en || d.en || vi, ex: ex || d.ex || "", exvi: ex ? "" : d.exvi || "", lv: d.lv || "" };
      if (w && x.vi && x.en) items.push(x); else bad.push(w || line);
    }
    if (!items.length) return msg.replaceChildren(h("p", { class: "card err" }, "Chưa có từ nào dùng được. Từ không có trong từ điển cần thêm nghĩa: từ | nghĩa Việt."));
    const old = state.custom.find((z) => z.id === pickSet.value), c = { id: old ? old.id : "my-" + Date.now().toString(36), name: old ? old.name : name.value.trim() };
    const words = Object.fromEntries(items.map((x) => [`my:${c.id}:${Session.norm(x.w)}`, x]));
    change((s) => { let t = s.custom.find((z) => z.id === c.id); if (!t) s.custom.push((t = { ...c, words: {} })); Object.assign(t.words, words); });
    sidebar();
    try { await save(); } catch (err) { custom(); return toast("Đã thêm nhưng chưa lưu được: " + err.message + `. ${Backend.saveHint} Lần lưu sau sẽ ghi cả bộ này.`); }
    custom();
    toast(`Đã thêm ${items.length} từ vào ${c.name}.` + (bad.length ? ` Thiếu nghĩa nên bỏ: ${bad.slice(0, 5).join(", ")}.` : ""));
  };
  const drop = (c) => { if (!confirm(`Xóa bộ "${c.name}" cùng tiến độ ${Object.keys(c.words).length} từ trong đó? Không hoàn tác được.`)) return; change((s) => { for (const i of Object.keys(c.words)) for (const k of ["words", "starred", "skipped", "miss"]) delete s[k][i]; s.custom = s.custom.filter((z) => z.id !== c.id); }); for (const i of Object.keys(c.words)) delete WORDS[i]; saveQuiet(); sidebar(); custom(); };
  show(title("Tự tạo bộ từ", "note"), h("form", { class: "card", style: "display:grid;gap:14px;margin-bottom:28px", onsubmit: add }, h("label", null, "Thêm vào", pickSet), nameBox, h("label", null, "Mỗi dòng một từ. Chỉ cần gõ từ nếu nó có trong từ điển; nếu không: từ | nghĩa Việt | định nghĩa Anh | ví dụ", ta), msg, h("div", null, h("button", { class: "primary" }, "Thêm từ"))),
    state.custom.length > 0 && h("section", null, h("h2", null, "Bộ đã tạo"), state.custom.map((c) => h("div", { class: "row between card", style: "margin-bottom:10px" }, h("a", { href: "#/set/" + c.id }, c.name), h("span", null, Object.keys(c.words).length + " từ"), h("button", { type: "button", onclick: () => drop(c) }, "Xóa bộ")))));
}
function account(mode = "login") {
  if (!Account) return home();
  const me = Account.name, msg = h("p", { role: "status" });
  // Chạy một việc khi bấm nút hoặc gửi form: khóa nút, hiện lỗi ngay dưới
  const act = (fn) => async (e) => {
    e.preventDefault();
    const b = e.submitter || (e.type === "submit" ? e.currentTarget.querySelector("button") : e.currentTarget);
    b.disabled = true; msg.textContent = "Đang xử lý…";
    try { msg.textContent = (await fn()) || ""; } catch (x) {
      msg.textContent = x.message;
      if (me && !Account.name) { sidebar(); if (location.hash === "#/account") account(); toast(x.message); } // vừa bị đăng xuất
    }
    b.disabled = false;
  };
  const after = (text) => { sidebar(); if (location.hash === "#/account") account(); toast(text); };
  const passBox = (label, kind) => {
    const input = h("input", { type: "password", name: "password", autocomplete: kind, required: true, maxlength: 200 });
    return { input, row: h("div", null, h("label", null, label, input), h("label", { class: "row", style: "margin-top:8px" }, h("input", { type: "checkbox", onchange: (e) => { input.type = e.target.checked ? "text" : "password"; } }), "Hiện mật khẩu")) };
  };
  const nameBox = h("input", { type: "text", name: "username", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 60 });
  const privacy = h("p", { class: "dim" }, "Mật khẩu không rời máy bạn, còn tiến độ được mã hóa trước khi gửi nên server không đọc được. Tiến độ trên server tự xóa sau 400 ngày không dùng. Địa chỉ IP chỉ được giữ dưới dạng băm, tối đa một ngày, để chặn lạm dụng.");
  if (!me) {
    const fresh = mode === "register", pass = passBox("Mật khẩu", fresh ? "new-password" : "current-password");
    return show(title(fresh ? "Tạo tài khoản" : "Đăng nhập", "note"),
      h("form", { class: "card", style: "display:grid;gap:16px;max-width:460px", onsubmit: act(async () => { const ok = await Account[mode](nameBox.value, pass.input.value); after(fresh ? "Đã tạo tài khoản." : ok ? "Đã đăng nhập, tiến độ hai bên đã gộp." : "Đã đăng nhập. Tiến độ chưa gộp xong, trang sẽ tự thử lại."); }) },
        Sync.error && h("p", null, Sync.error),
        h("p", null, fresh ? "Để học tiếp trên điện thoại hay máy tính khác. Tiến độ đang có trên máy này được giữ nguyên." : "Tiến độ đang có trên máy này sẽ được gộp vào tài khoản."),
        h("label", null, "Tên đăng nhập", nameBox), pass.row,
        fresh && h("p", null, "Mật khẩu cần ít nhất 8 ký tự. Trang không giữ email nên không gửi lại mật khẩu được, bạn nhớ lưu mật khẩu nhé."),
        h("button", { class: "primary" }, fresh ? "Tạo tài khoản" : "Đăng nhập"), msg,
        h("button", { type: "button", onclick: () => account(fresh ? "login" : "register") }, fresh ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Tạo mới")),
      privacy);
  }
  const pass = passBox("Mật khẩu mới", "new-password");
  nameBox.value = me; nameBox.readOnly = true; nameBox.hidden = true; // để trình quản lý mật khẩu biết đang đổi cho tài khoản nào
  show(title("Tài khoản", "note"),
    h("section", { class: "card", "data-me": "1" }, h("h2", null, "Xin chào, " + me),
      h("p", null, Sync.error || (Sync.at ? "Đồng bộ lần cuối: " + new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(Sync.at) : "Chưa đồng bộ lần nào.")),
      h("div", { class: "row" }, h("button", { type: "button", class: "primary", onclick: act(async () => { await Sync.flush(); after("Đã đồng bộ."); }) }, "Đồng bộ ngay"),
        h("button", { type: "button", onclick: act(async () => {
          if (!confirm("Đăng xuất khỏi máy này? Tiến độ được gửi lên tài khoản rồi xóa khỏi trình duyệt này.")) return;
          document.body.inert = true; // không cho học tiếp giữa chừng, kẻo mất phần đó
          try { await Account.logout(() => Backend.wipe(state.rev)); } catch (x) { document.body.inert = false; if (!Account.name) throw x; throw new Error("Chưa đăng xuất. " + x.message); }
          location.hash = "#/"; location.reload();
        }) }, "Đăng xuất")), msg),
    h("form", { class: "card", style: "display:grid;gap:16px;margin-top:28px", onsubmit: act(async () => { await Account.password(pass.input.value); after("Đã đổi mật khẩu."); }) },
      h("h2", null, "Đổi mật khẩu"), h("p", null, "Không cần mật khẩu cũ, nên bạn vẫn đổi được khi quên. Các máy khác sẽ phải đăng nhập lại."), nameBox, pass.row, h("div", null, h("button", null, "Đổi mật khẩu"))),
    h("section", { class: "card", style: "margin-top:28px" }, h("h2", null, "Xóa tài khoản"), h("p", null, "Xóa tài khoản và tiến độ trên server. Tiến độ trên máy này vẫn còn."),
      h("button", { type: "button", onclick: act(async () => { if (!confirm(`Xóa hẳn tài khoản "${me}"? Không hoàn tác được.`)) return; after((await Account.remove()) ? "Đã xóa tài khoản." : "Đã xóa tài khoản. Tiến độ đã mã hóa trên server chưa xóa được ngay, sẽ tự xóa sau 400 ngày."); }) }, "Xóa tài khoản")),
    privacy);
}
function settings() {
  const c = clone(state.settings), was = clone(c);
  // Chỉ ghi ô đã sửa: trong lúc mở trang này, đồng bộ có thể vừa mang cài đặt mới về
  const apply = (s) => {
    const t = clone(s.settings);
    for (const k of Object.keys(c)) if (typeof c[k] === "object") { for (const j of Object.keys(c[k])) if (c[k][j] !== was[k][j]) t[k][j] = c[k][j]; } else if (c[k] !== was[k]) t[k] = c[k];
    s.settings = t;
  };
  const num = (get, set, max, label) => h("input", { type: "number", min: +(max >= 50), max, value: get, "aria-label": label, onchange: (e) => { const v = Math.max(+(max >= 50), Math.min(max, Math.round(+e.target.value) || 0)); e.target.value = v; set(v); } });
  const names = TYPE_VI;
  const tick = (k, t) => h("label", { class: "row", style: "padding:6px 0" }, h("input", { type: "checkbox", checked: c[k], onchange: (e) => (c[k] = e.target.checked) }), t);
  const file = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Chọn file tiến độ" });
  file.onchange = async () => {
    try {
      const s = JSON.parse(await file.files[0].text()), obj = (x) => x && typeof x === "object" && !Array.isArray(x);
      if (!obj(s) || !obj(s.words) || !Object.values(s.words).every((p) => obj(p) && p.lv >= 1 && p.lv <= 6 && Number.isFinite(p.due)) || !["mySets", "custom"].every((k) => s[k] === undefined || Array.isArray(s[k])) || !["skipped", "starred", "days", "settings", "marks", "miss", "best"].every((k) => s[k] === undefined || obj(s[k])) || !["marks", "miss", "best"].every((k) => Object.values(s[k] || {}).every((n) => Number.isFinite(n) && n >= 0)) || !(s.custom || []).every((b) => obj(b) && obj(b.words) && Object.values(b.words).every((x) => obj(x) && x.w && x.vi && x.en))) throw new Error("không đúng định dạng");
      if (!confirm(`Thay tiến độ hiện tại (${Object.keys(state.words).length} từ) bằng file này (${Object.keys(s.words).length} từ)?` + (Account && Account.name ? " Bạn đang đăng nhập nên file sẽ được gộp với tiến độ trên server." : ""))) return;
      change((cur) => ({ ...fill(clone(s)), rev: cur.rev, log: cur.log })); if (Sync) Sync.rebase(); sidebar(); settings(); save().then(() => toast("Đã nhập tiến độ."), (x) => toast("Đã nhập nhưng chưa lưu được: " + x.message));
    } catch (e) { toast("Không nhập được: " + e.message); }
  };
  const dl = () => { const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(state)], { type: "application/json" })), download: `tu-vung-${Session.dayKey(Date.now())}.json` }); a.click(); URL.revokeObjectURL(a.href); };
  show(title("Cài đặt", "ruler"), h("form", { onsubmit: (e) => { e.preventDefault(); change(apply); save().then(() => toast("Đã lưu cài đặt."), (x) => toast("Chưa lưu được: " + x.message)); } },
    h("section", { class: "card" }, h("h2", null, "Mỗi phiên học"), h("table", null, h("thead", null, h("tr", null, h("td"), h("th", { scope: "col" }, "Từ mới"), h("th", { scope: "col" }, "Từ ôn lại"))), h("tbody", null,
      h("tr", null, h("th", { scope: "row" }, "Số từ tối đa"), h("td", null, num(c.newMax, (v) => (c.newMax = v), 50, "Số từ mới tối đa")), h("td", null, num(c.reviewMax, (v) => (c.reviewMax = v), 50, "Số từ ôn tối đa"))),
      h("tr", null, h("td", { colspan: 3, class: "dim" }, "Số lần làm mỗi dạng bài với một từ:")),
      Session.STAGES.map((t) => h("tr", null, h("th", { scope: "row" }, names[t]), ["new", "review"].map((m) => h("td", null, num(c[m][t], (v) => (c[m][t] = v), 5, `${names[t]}, ${m === "new" ? "từ mới" : "từ ôn"}`)))))))),
    h("section", { class: "card" }, h("h2", null, "Chung"), h("label", { class: "row", style: "padding:6px 0" }, num(c.goal, (v) => (c.goal = v), 200, "Mục tiêu mỗi ngày"), "từ mỗi ngày là mục tiêu"), tick("randomNew", "Chọn từ mới ngẫu nhiên"), tick("autoSpeak", "Tự động phát âm"), tick("rewriteFirst", "Lần đầu được nhìn từ để chép lại")),
    h("button", { class: "primary" }, "Lưu cài đặt")),
    h("section", { class: "card", style: "margin-top:28px" }, h("h2", null, "Sao lưu tiến độ"), h("p", { class: "dim" }, Backend.where), h("div", { class: "row" }, h("button", { type: "button", onclick: dl }, "Xuất file"), h("label", null, "Nhập file", file))),
    Account && h("p", { class: "dim", style: "margin-top:28px" }, h("a", { href: "#/sources" }, "Nguồn và giấy phép")));
}

function sources() {
  const ext = (href, text) => h("a", { href, target: "_blank", rel: "noopener" }, text), has = (id) => SETS.some((s) => s.id === id);
  const BY_SA = () => ext("https://creativecommons.org/licenses/by-sa/4.0/deed.vi", "CC BY-SA 4.0"), REPO = "https://github.com/openlanguageprofiles/olp-en-cefrj", NGSL = "https://www.newgeneralservicelist.com/";
  const list = (id, slug, name, by) => has(id) && h("li", null, ext(NGSL + slug, name), `, ${by} `, BY_SA(), ".");
  show(title("Nguồn và giấy phép", "books"),
    h("section", null, h("h2", null, "Danh sách từ"), h("ul", null,
      h("li", null, "Trình độ A1 đến B2 và các bộ theo chủ đề (cột Core Inventory trong cùng file): ", h("span", { lang: "en" }, "The CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of Foreign Studies. Retrieved from http://www.cefr-j.org/download.html on 1/20/2020."), " Lấy qua ", ext(REPO, "Open Language Profiles"), "."),
      h("li", null, "Trình độ C1, C2: ", ext(REPO, "Octanove Vocabulary Profile C1/C2 1.0"), ", Octanove Labs. ", BY_SA(), "."),
      list("toeic", "toeic-service-list", "TOEIC Service List 1.2", "Browne, C. & Culligan, B."),
      list("nawl", "new-academic-word-list", "New Academic Word List 1.2", "Browne, C., Culligan, B. & Phillips, J."),
      list("bsl", "business-service-list", "Business Service List 1.2", "Browne, C. & Culligan, B."))),
    h("section", null, h("h2", null, "Nghĩa, phiên âm, ví dụ"), h("p", null, ext("https://simple.wiktionary.org", "Simple English Wiktionary"), " và ", ext("https://vi.wiktionary.org", "Wiktionary tiếng Việt"), ", ", BY_SA(), ". Tác giả có trong lịch sử sửa đổi của từng mục từ. Dữ liệu được trích bằng Wiktextract, tải từ ", ext("https://kaikki.org", "kaikki.org"), ".")),
    h("section", null, h("h2", null, "Phần đã chỉnh sửa"), h("p", null, "Dữ liệu gốc đã được gộp, lọc và rút gọn. Nhiều nghĩa tiếng Việt và định nghĩa tiếng Anh do AI chọn hoặc viết lại, bộ CNTT do AI (Claude) soạn. Có thể còn sai sót.")),
    h("section", null, h("h2", null, "Dùng lại dữ liệu"), h("p", null, "File dữ liệu của trang này được chia sẻ theo ", BY_SA(), ": ", h("a", { href: "data.json", download: "tu-vung-data.json" }, "tải file dữ liệu"), ". Riêng phần CEFR-J thuộc bản quyền Tono Laboratory, TUFS, được dùng miễn phí nếu trích dẫn nguồn.")),
    document.documentElement.dataset.build === "web" && h("section", null, h("h2", null, "Phông chữ"), h("p", null, "Playpen Sans, ", h("a", { href: "fonts/OFL.txt" }, "SIL Open Font License 1.1"), ".")),
    h("p", { class: "dim" }, "TOEIC là nhãn hiệu của ETS. Trang này không liên kết với ETS hay các tác giả nêu trên."));
}

// ---------- điều hướng ----------
const go = (x) => { if (location.hash === x) route(); else location.hash = x; };
function sidebar() {
  const link = document.getElementById("acct");
  if (link && Account) link.lastChild.data = Account.name ? "Tài khoản" : "Đăng nhập";
  const l = mySets();
  document.getElementById("mine").replaceChildren(...(l.length ? [h("h2", null, `Bộ từ (${l.length})`), ...l.map((s) => h("a", { href: "#/set/" + s.id }, s.name))] : []));
  mark();
}
function mark() { for (const a of document.querySelectorAll("header a:not(.brand)")) if (a.getAttribute("href") === (location.hash || "#/")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
function route() {
  toastEl.textContent = "";
  onKey = null;
  if (onLeave) onLeave();
  onLeave = null;
  if (window.speechSynthesis) speechSynthesis.cancel();
  const [path, qs] = (location.hash.slice(1) || "/").split("?"), [, page, id] = path.split("/");
  const listPage = (t, ids, e) => show(title(t, "star"), wordList(ids, e));
  ({ "": home, explore, stats, match, search, custom, settings, sources, account: () => account(), set: () => setPage(id), flash: () => flash(id), learn: () => learn(new URLSearchParams(qs)),
    learned: () => listPage("Các từ đã học", Object.keys(state.words).filter((i) => WORDS[i]), "Chưa học từ nào."),
    skipped: () => listPage("Các từ bỏ qua", Object.keys(state.skipped).filter((i) => WORDS[i]), "Chưa bỏ qua từ nào.") }[page || ""] || home)();
  document.body.classList.toggle("focus", page === "learn" || page === "flash" || page === "match");
  mark(); window.scrollTo(0, 0);
}
// Chuyển trang xong thì con trỏ bàn phím vào nội dung mới, trừ khi trang đó đã tự đặt
function routed() { route(); if (!app.contains(document.activeElement)) app.focus({ preventScroll: true }); }
document.addEventListener("keydown", (e) => { if (onKey && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) onKey(e); });
(async () => {
  try {
    const [d, s] = await Promise.all([fetch("data.json").then((r) => { if (!r.ok) throw new Error("data.json: HTTP " + r.status); return r.json(); }), Backend.read()]);
    WORDS = d.words; SETS = d.sets; state = fill(s); syncCustom();
  } catch (e) {
    return show(h("div", { class: "card err" }, h("h1", null, "Không mở được dữ liệu"), h("p", null, e.message), h("p", null, Backend.loadHint)));
  }
  window.addEventListener("hashchange", routed);
  sidebar(); route();
  document.addEventListener("visibilitychange", () => { if (document.hidden && onLeave) onLeave(); }); // đóng tab hay chuyển app giữa phiên
  if (Sync) {
    const quiet = () => Sync.now().catch(() => {});
    let seen = Date.now();
    Account.settle().catch((x) => { if (Account.name) return; sidebar(); if (location.hash === "#/account") account(); toast(x.message); }).then(() => { if (Sync.code) quiet(); });
    // Đăng xuất hoặc đổi tài khoản ở tab khác: tab này còn giữ tiến độ cũ nên phải mở lại
    window.addEventListener("storage", (e) => { if (e.key === "tu-vung:luot") location.reload(); });
    window.addEventListener("online", () => { if (Sync.code) quiet(); });
    document.addEventListener("visibilitychange", () => {
      if (!Sync.code) return;
      if (document.hidden ? Sync.dirty : Date.now() - seen > 60000) quiet(); // rời trang thì gửi nốt, quay lại thì lấy bản mới
      seen = Date.now();
    });
  }
})();
