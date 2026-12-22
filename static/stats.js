"use strict";
// Trang Thống kê, bảng chuyên cần, phiếu bé ngoan, luyện thêm và trò nối từ. Phần tính toán nằm ở session.js; h, art, state... ở app.js
const TYPE_VI = { meaning: "Chọn nghĩa", word: "Chọn từ", cloze: "Điền vào câu", listen: "Nghe", write: "Viết" };
const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], CEFR = ["a1", "a2", "b1", "b2", "c1", "c2"];
const learnedIds = () => Object.keys(state.words).filter((i) => WORDS[i]);
const vn = (n) => n.toLocaleString("vi-VN");
const dm = (d) => `${d.getDate()}/${d.getMonth() + 1}`;
const myBadges = () => Session.badges(state, SETS, WORDS);
const goalOf = () => Math.max(1, state.settings.goal || 10);

// ---------- luyện thêm: tính ngày học, không đổi mức nhớ và lịch ôn ----------
const active = () => learnedIds().filter((i) => !state.skipped[i]);
const PRACTICE = {
  hard: { name: "Từ hay sai", pic: "oops", plan: { meaning: 1, word: 1, write: 1 }, ids: () => Session.hardIds(state).filter((i) => WORDS[i]), say: (n) => (n ? `${vn(n)} từ bạn sai nhiều lần` : "Chưa có từ nào sai nhiều lần"), empty: "Chưa có từ nào bạn sai nhiều lần." },
  cloze: { name: "Điền vào câu", pic: "note", plan: { cloze: 1 }, ids: () => active().filter((i) => Session.clozeOf(WORDS[i])), say: () => "Chọn từ hợp với câu ví dụ", empty: "Các từ đã học chưa có câu ví dụ dùng được." },
  listen: { name: "Luyện nghe", pic: "ear", plan: { listen: 1 }, ids: active, say: () => "Nghe rồi gõ lại từ đã học", empty: "Học vài từ trước rồi quay lại luyện nghe." },
};
function practiceNotes() {
  const note = (href, name, pic, text, off) => h(off ? "div" : "a", { class: "sticky" + (off ? " off" : ""), href: off ? null : href }, art(pic), h("b", null, name), h("span", null, text));
  const best = (state.best || {}).match, enough = active().length >= 6;
  return h("section", null, h("h2", null, "Luyện thêm"), h("div", { class: "stickies" },
    Object.entries(PRACTICE).map(([k, p]) => { const n = p.ids().length; return note("#/learn?mode=practice&kind=" + k, p.name, p.pic, p.say(n), !n); }),
    note("#/match", "Nối từ", "link", !enough ? "Cần ít nhất 6 từ đã học" : best ? `Kỷ lục ${secs(best)}` : "Nối 6 từ với nghĩa, có tính giờ", !enough)),
    h("p", { class: "dim" }, "Ba kiểu đầu được tính vào mục tiêu ngày. Không kiểu nào làm đổi mức nhớ hay lịch ôn."));
}

// ---------- trang chính ----------
function weekCard(now) {
  const goal = goalOf(), today = state.days[Session.dayKey(now)] || 0, dow = (new Date(now).getDay() + 6) % 7, past = Session.history(state, now, dow + 1);
  const days = Array.from({ length: 7 }, (_, i) => {
    const n = i <= dow ? past[i].n : 0, w = WEEKDAY[(i + 1) % 7];
    return h("li", { class: i === dow ? "now" : i > dow ? "later" : "", "aria-label": `${w}: ${i > dow ? "chưa tới" : n + " từ"}` }, h("span", null, w), h("div", null, n >= goal ? art("starOn") : n > 0 ? art("ok") : null), h("small", null, i > dow ? "" : vn(n)));
  });
  const next = myBadges().filter((b) => !b.done && b.have).sort((a, b) => b.have / b.need - a.have / a.need)[0];
  return h("section", null, h("h2", null, "Chuyên cần tuần này"), h("div", { class: "card" }, h("ol", { class: "week" }, days),
    h("div", { class: "goal" }, h("div", { class: "bar", role: "progressbar", "aria-label": "Mục tiêu hôm nay", "aria-valuemin": 0, "aria-valuemax": goal, "aria-valuenow": Math.min(goal, today) }, h("i", { style: `transform:scaleX(${Math.min(1, today / goal)})` })),
      h("p", null, today >= goal ? `Đạt mục tiêu hôm nay: ${vn(today)} trên ${vn(goal)} từ.` : `Hôm nay ${vn(today)} trên ${vn(goal)} từ.`, " ", h("a", { href: "#/settings" }, "Đổi mục tiêu"))),
    next && h("a", { class: "nextslip", href: "#/stats" }, art("badge"), h("span", null, h("b", null, "Phiếu bé ngoan sắp đạt"), `${next.name}, đang ở ${howFar(next)}`))));
}
// Cả ngày cùng một từ, máy nào cũng ra từ đó
function wordOfDay(now) {
  const ids = [...setOf("b1").ids, ...setOf("b2").ids].filter((i) => WORDS[i].ex), seed = [...Session.dayKey(now)].reduce((x, c) => (x * 31 + c.charCodeAt(0)) >>> 0, 7);
  return h("section", null, h("h2", null, "Từ của hôm nay"), wordCard(ids[(Math.imul(seed, 2654435761) >>> 0) % ids.length]));
}

// ---------- biểu đồ ----------
// Ghi chú nổi khi rê chuột hoặc chạm; mọi con số cũng có trong bảng số liệu bên dưới biểu đồ
function tips(box) {
  const tip = h("div", { class: "tip", hidden: true, "aria-hidden": "true" });
  const at = (e) => {
    const m = e.target.closest("[data-tip]");
    if (!m || !box.contains(m)) return (tip.hidden = true);
    tip.textContent = m.dataset.tip; tip.hidden = false;
    const a = m.getBoundingClientRect(), b = box.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(b.width - w, a.left - b.left + a.width / 2 - w / 2)) + "px";
    tip.style.top = a.top - b.top - tip.offsetHeight - 6 + "px";
  };
  box.addEventListener("pointerover", at); box.addEventListener("click", at);
  box.addEventListener("pointerleave", () => { tip.hidden = true; });
  box.append(tip);
  return box;
}
const dataTable = (cols, rows) => h("details", { class: "data" }, h("summary", null, "Xem bảng số liệu"), h("div", null, rows.length ? h("table", null, h("thead", null, h("tr", null, cols.map((c) => h("th", { scope: "col" }, c)))), h("tbody", null, rows.map((r) => h("tr", null, r.map((c, i) => h(i ? "td" : "th", i ? null : { scope: "row" }, c)))))) : h("p", { class: "dim" }, "Chưa có số liệu.")));
// Cột theo ngày: chỉ ghi số ở cột cao nhất và cột hôm nay
function columns(list, { unit, goal, today, label }) {
  const max = Math.max(5, goal ? goal * 1.15 : 0, ...list.map((x) => x.n)), top = list.reduce((b, x, i) => (x.n > list[b].n ? i : b), 0);
  const plot = tips(h("div", { class: "cols", role: "img", "aria-label": label }, goal && h("div", { class: "ref", style: `bottom:${(goal / max) * 100}%` }, h("span", null, `Mục tiêu ${vn(goal)}`)),
    list.map((x, i) => h("div", { class: "slot", "data-tip": `${WEEKDAY[x.date.getDay()]} ${dm(x.date)}: ${vn(x.n)} ${unit}` }, x.n > 0 && (i === top || i === today) && h("b", null, vn(x.n)), h("i", { class: x.n ? "" : "none", style: `height:${(x.n / max) * 100}%` })))));
  return [plot, h("div", { class: "axis", "aria-hidden": "true" }, list.map((x, i) => h("span", { class: i === today ? "now" : "" }, i === today ? "Nay" : x.date.getDate())))];
}
// Lịch tô ô ly: mỗi ô một ngày, tô đậm dần theo mục tiêu
const HEAT = ["Không học", "Dưới nửa mục tiêu", "Từ nửa mục tiêu", "Đạt mục tiêu", "Gấp đôi trở lên"];
function heat(now, weeks) {
  const goal = goalOf(), dow = (new Date(now).getDay() + 6) % 7, list = Session.history(state, now, (weeks - 1) * 7 + dow + 1);
  const step = (n) => (!n ? 0 : n * 2 < goal ? 1 : n < goal ? 2 : n < goal * 2 ? 3 : 4);
  const months = [];
  let shown = -1;
  for (let w = 0; w < weeks; w++) { const m = list[w * 7].date.getMonth(); if (m !== shown) { if (months.length && w - months[months.length - 1][0] < 3) months.pop(); months.push([w, m]); } shown = m; } // tháng đầu chỉ có một hai cột thì nhường chỗ cho tháng sau
  const studied = list.filter((x) => x.n);
  return [h("div", { class: "heat", style: `--w:${weeks}` }, h("div", { class: "months", "aria-hidden": "true" }, months.map(([w, m]) => h("span", { style: `grid-column:${w + 1}` }, "Th" + (m + 1)))),
    h("div", { class: "dows", "aria-hidden": "true" }, h("span", null, "T2"), h("span", null, "T4"), h("span", null, "T6"), h("span", null, "CN")),
    tips(h("div", { class: "cells", role: "img", "aria-label": `Lịch học ${weeks} tuần qua: học ${studied.length} ngày` }, list.map((x) => h("i", { class: "h" + step(x.n), "data-tip": `${WEEKDAY[x.date.getDay()]} ${dm(x.date)}: ${x.n ? vn(x.n) + " từ" : "không học"}` }))))),
    h("ul", { class: "key" }, HEAT.map((t, i) => h("li", null, h("i", { class: "h" + i }), t))),
    dataTable(["Ngày", "Số từ"], studied.reverse().map((x) => [`${dm(x.date)}/${x.date.getFullYear()}`, vn(x.n)]))];
}
const meters = (rows) => h("ul", { class: "levels meters" }, rows.map((r) => h("li", { title: r.tip }, h("span", null, r.name), h("div", { "aria-hidden": "true" }, h("i", { class: r.pct ? "" : "none", style: `width:${r.pct}%` })), h("span", null, r.text))));
const howFar = (b) => (!b.need ? "Chưa nhận" : b.unit ? `${b.have}${b.unit}` : `${vn(b.have)}/${vn(b.need)}`);
function badgeSlip(b) {
  return h("li", { class: "slip" + (b.done ? " got" : "") }, art("badge"), h("b", null, b.name), h("span", null, b.done ? "Đã nhận" : howFar(b)));
}
function stats() {
  const now = Date.now(), ids = learnedIds(), goal = goalOf();
  if (!ids.length) return show(title("Thống kê", "chart"), h("p", null, "Học xong từ đầu tiên là trang này có số liệu."), h("a", { class: "btn", href: "#/explore" }, "Chọn bộ từ"));
  const past = Session.history(state, now, 14), next = Session.forecast(state, ids, now, 14), acc = Session.accuracy(state, now, 30), deep = ids.filter((i) => lvOf(i) >= 4).length;
  const types = Session.STAGES.filter((t) => acc[t].total), weak = types.length > 1 && types.reduce((a, b) => (acc[a].right / acc[a].total <= acc[b].right / acc[b].total ? a : b));
  const cover = CEFR.map(setOf).filter(Boolean).map((s) => { const n = s.ids.filter((i) => state.words[i]).length; return { s, n, pct: (n / s.ids.length) * 100 }; });
  const all = myBadges(), got = all.filter((b) => b.done), fact = (v, t) => h("li", null, h("b", null, v), h("span", null, t));
  const sum = (l) => l.reduce((x, y) => x + y.n, 0), busy = next.reduce((a, b) => (b.n > a.n ? b : a));
  show(title("Thống kê", "chart"),
    h("ul", { class: "facts" }, fact(vn(ids.length), "từ đã học"), fact(vn(deep), "từ ở mức Tạm ổn trở lên"), fact(`${Session.streak(state, now)} ngày`, "chuỗi hiện tại"), fact(`${Session.longest(state)} ngày`, "chuỗi dài nhất")),
    h("section", null, h("h2", null, "Lịch học"), h("div", { class: "card plain" }, heat(now, 22))),
    h("div", { class: "duo" },
      h("section", null, h("h2", null, "14 ngày qua"), h("div", { class: "card plain" }, h("p", null, `Bạn học ${vn(sum(past))} lượt từ, trung bình ${vn(Math.round(sum(past) / 14))} mỗi ngày.`), columns(past, { unit: "từ", goal, today: 13, label: "Số từ học mỗi ngày trong 14 ngày qua" }), dataTable(["Ngày", "Số từ"], past.map((x) => [dm(x.date), vn(x.n)])))),
      h("section", null, h("h2", null, "14 ngày tới"), h("div", { class: "card plain" }, h("p", null, !sum(next) ? "Hai tuần tới không có từ nào đến hạn ôn." : busy === next[0] ? `Hôm nay có ${vn(busy.n)} từ cần ôn, nhiều nhất trong hai tuần.` : `Nhiều nhất là ngày ${dm(busy.date)}, ${vn(busy.n)} từ cần ôn.`), columns(next, { unit: "từ cần ôn", today: 0, label: "Số từ đến hạn ôn mỗi ngày trong 14 ngày tới" }), dataTable(["Ngày", "Từ cần ôn"], next.map((x) => [dm(x.date), vn(x.n)]))))),
    h("div", { class: "duo" },
      h("section", null, h("h2", null, "Tỉ lệ đúng 30 ngày qua"), h("div", { class: "card plain" }, types.length ? [weak && acc[weak].right < acc[weak].total && h("p", null, `Bạn hay sai nhất ở dạng ${TYPE_VI[weak]}.`),
        meters(types.map((t) => { const { right, total } = acc[t], pct = Math.round((right / total) * 100); return { name: TYPE_VI[t], pct, text: `${pct}%`, tip: `Đúng ${vn(right)} trên ${vn(total)} câu` }; })), dataTable(["Dạng bài", "Đúng", "Tổng số câu"], types.map((t) => [TYPE_VI[t], vn(acc[t].right), vn(acc[t].total)]))] : h("p", null, "Phần này bắt đầu đếm từ phiên học tiếp theo của bạn."))),
      h("section", null, h("h2", null, "Độ phủ theo trình độ"), h("div", { class: "card plain" }, h("p", null, "Phần đã học trong bộ từ của từng trình độ."),
        meters(cover.map(({ s, n, pct }) => ({ name: h("a", { href: "#/set/" + s.id }, s.id.toUpperCase()), pct, text: pct > 0 && pct < 1 ? "dưới 1%" : Math.floor(pct) + "%", tip: `${vn(n)} trên ${vn(s.ids.length)} từ` }))), dataTable(["Trình độ", "Đã học", "Tổng số từ"], cover.map(({ s, n }) => [s.id.toUpperCase(), vn(n), vn(s.ids.length)]))))),
    h("section", null, h("div", { class: "row between" }, h("h2", null, "Mức nhớ"), h("a", { href: "#/learned" }, "Các từ đã học")), chart(ids)),
    h("section", null, h("h2", null, `Phiếu bé ngoan (${got.length}/${all.length})`), h("ul", { class: "slips" }, all.map(badgeSlip))));
}

// ---------- nối từ ----------
const secs = (ms) => (ms / 1000).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " giây";
function match() {
  const ids = [], seen = new Set(), had = new Set(myBadges().filter((b) => b.done).map((b) => b.id));
  for (const i of Session.shuffle(active(), Math.random)) {
    const w = Session.norm(WORDS[i].w), v = Session.norm(WORDS[i].vi);
    if (seen.has("w" + w) || seen.has("v" + v)) continue; // hai từ trùng nghĩa thì không biết nối vào đâu
    seen.add("w" + w).add("v" + v);
    if (ids.push(i) === 6) break;
  }
  if (ids.length < 6) return show(art("sleep", "big"), h("h1", null, "Chưa đủ từ để chơi"), h("p", null, "Trò này cần ít nhất 6 từ đã học, mỗi từ một nghĩa khác nhau."), h("a", { class: "btn", href: "#/" }, "Trở về trang chính"));
  let picked = null, left = 6, slips = 0;
  const start = performance.now(), clock = h("span", { "aria-hidden": "true" }, "0 giây"), live = h("p", { role: "status", class: "dim" }, "Chọn một từ và nghĩa của nó.");
  const timer = setInterval(() => { if (!clock.isConnected) return clearInterval(timer); clock.textContent = Math.floor((performance.now() - start) / 1000) + " giây"; }, 250);
  const tap = (b, side, id) => {
    if (!picked || picked.side === side) {
      if (picked) { picked.b.classList.remove("on"); picked.b.setAttribute("aria-pressed", false); }
      picked = picked && picked.b === b ? null : { b, side, id };
      if (picked) { b.classList.add("on"); b.setAttribute("aria-pressed", true); }
      if (picked && side === "w" && state.settings.autoSpeak) speak(WORDS[id].w);
      return;
    }
    const a = picked; picked = null;
    a.b.classList.remove("on"); a.b.setAttribute("aria-pressed", false);
    if (a.id !== id) {
      slips++; live.textContent = "Chưa khớp, thử lại nhé.";
      for (const x of [a.b, b]) { x.classList.remove("miss"); void x.offsetWidth; x.classList.add("miss"); setTimeout(() => x.classList.remove("miss"), 600); }
      return;
    }
    for (const x of [a.b, b]) { x.classList.remove("miss"); x.classList.add("right"); x.disabled = true; }
    live.textContent = `Đúng: ${WORDS[id].w} là ${WORDS[id].vi}.`;
    if (!--left) { const time = performance.now() - start; clearInterval(timer); setTimeout(() => { if (clock.isConnected) end(time); }, 500); return; }
    const next = [...board.querySelectorAll("button:not(:disabled)")][0];
    if (document.activeElement === document.body && next) next.focus({ preventScroll: true });
  };
  const col = (side) => h("div", null, Session.shuffle(ids, Math.random).map((id) => { const b = h("button", { type: "button", "aria-pressed": "false", lang: side === "w" ? "en" : null }, side === "w" ? WORDS[id].w : WORDS[id].vi); b.onclick = () => tap(b, side, id); return b; }));
  const board = h("div", { class: "board" }, col("w"), col("v"));
  show(h("div", { class: "study" }, h("div", { class: "row between" }, h("h1", { style: "margin:0" }, "Nối từ"), h("div", { class: "row" }, clock, h("a", { class: "btn", href: "#/" }, "Thoát"))), board, live));
  function end(time) {
    const old = (state.best || {}).match, t = Math.round(time);
    if (!old || t < old) { change((s) => { s.best = { ...s.best, match: Math.min(t, (s.best || {}).match || Infinity) }; }); saveQuiet(); }
    const again = h("button", { type: "button", class: "primary", onclick: match }, "Chơi ván nữa");
    show(h("div", { class: "study" }, h("h1", null, `Nối xong trong ${secs(t)}`), h("p", null, !old ? "Đây là kỷ lục đầu tiên của bạn." : t < old ? `Kỷ lục mới, nhanh hơn ${secs(old - t)}.` : `Kỷ lục của bạn là ${secs(old)}.`, slips ? ` Nối nhầm ${slips} lần.` : " Không nhầm lần nào."), newSlips(had),
      h("div", { class: "row", style: "margin-bottom:20px" }, again, h("a", { class: "btn", href: "#/" }, "Trở về trang chính")), h("ol", { class: "res" }, ids.map((i) => h("li", null, hl(WORDS[i].w, lvOf(i)), WORDS[i].vi)))));
    again.focus();
  }
}
// Phiếu vừa nhận trong lượt này; had là các phiếu có từ trước
function newSlips(had) {
  const l = myBadges().filter((b) => b.done && !had.has(b.id));
  return l.length > 0 && h("section", null, h("h2", null, l.length > 1 ? "Bạn vừa nhận phiếu bé ngoan" : "Bạn vừa nhận một phiếu bé ngoan"), h("ul", { class: "slips fresh" }, l.map(badgeSlip)));
}
