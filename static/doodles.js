"use strict";
// Hình vẽ tay bằng nét bút: mỗi hình là SVG cố định, mảng tô màu lệch nhẹ khỏi nét viền như tô dạ quang.
// Class f1..f6 là sáu màu dạ quang, xem style.css.
const DOODLES = (() => {
  const s = (box, body) => `<svg class="doodle" viewBox="${box}" aria-hidden="true">${body}</svg>`;
  // Cây bút chì: chỉ đổi mặt và tay
  const pencil = (face, arms) => s("0 0 120 170", `<path class="f3" d="M38 40 87 37 90 121 41 124Z"/><path class="f1" d="M36 21Q36 11 47 10L77 9Q87 10 87 20L87 29 37 31Z"/><path class="f0" d="M42 124 90 121 67 158Z"/>
    <path d="M35 40Q34 82 37 122M85 38Q87 80 86 120M35 40Q60 36 85 38M35 40 35 21Q36 10 47 10L74 9Q85 10 85 21L85 38M35 30Q60 27 85 29M37 122 62 158 86 120M37 122Q45 114 53 121Q61 113 69 120Q78 112 86 120"/><path class="k" d="M55 148 62 158 69 147Q62 144 55 148Z"/>${arms}<g class="face">${face}</g>`);
  const eyes = '<path class="k" d="M49 66a3 4 0 1 0 .1 0ZM72 65a3 4 0 1 0 .1 0Z"/>';
  return {
    happy: pencil(eyes + '<path d="M51 82Q61 95 72 81"/><path class="c" d="M43 80h5M77 78h5"/>', '<path d="M36 86Q20 82 14 64M14 64l-6-3M14 64l1-8M14 64l6-5M86 84Q101 80 107 62M107 62l-6-4M107 62l1-8M107 62l7-3"/>'),
    oops: pencil(eyes + '<path d="M53 90Q61 80 70 89M44 58l9-4M77 57l-9-4"/><path class="f6" d="M95 44q-8 11 0 14q8-3 0-14Z"/>', '<path d="M36 88Q24 96 21 110M86 86Q99 94 101 108"/>'),
    sleep: pencil('<path d="M46 70q5 5 10 0M67 69q5 5 10 0M56 85q5 4 10 0"/>', '<path d="M36 90Q28 100 38 106M86 88Q95 98 84 104M97 40h11l-11 13h11M108 16h8l-8 10h8"/>'),
    plane: s("0 0 150 70", '<path class="f6" d="M90 34 146 10 122 60 110 42Z"/><path d="M88 32 144 7 120 58 107 40ZM107 40 144 7M107 40l-1 17 8-9"/><path class="dash" d="M4 48Q22 20 40 40T78 42"/>'),
    star: s("0 0 48 48", '<path class="f3" d="M26 7l6 12 13 2-10 9 3 13-12-7-12 7 3-13L7 21l13-2Z"/><path d="M24 5l5.5 12.5L43 19 32.5 28 36 41.5 24 34.5 12 41.5 15.5 28 5 19 18.5 17.5Z"/>'),
    bulb: s("0 0 56 66", '<path class="f3" d="M30 12a17 17 0 0 0-9 31v7h18v-7a17 17 0 0 0-9-31Z"/><path d="M28 10a17 17 0 0 0-9 31q2 3 2 8h15q0-5 2-8a17 17 0 0 0-10-31ZM22 55h13M24 61h8M23 28q3 5 5 0q3 5 6 0M28 2V-1M6 10l-3-3M50 10l3-3"/>'),
    books: s("0 0 110 84", '<path class="f1" d="M16 60h80v17H16Z"/><path class="f6" d="M8 40h78v17H8Z"/><path class="f4" d="M24 20h70v17H24Z"/><path d="M14 58h80q-5 9 0 18H14q-7-9 0-18ZM22 62h70M22 71h69M84 39H6q7 8 0 18h78q6-9 0-18ZM24 57V39M32 57V39M22 19h70q-5 9 0 18H22q-7-9 0-18ZM30 23h59M30 32h59M50 19q-2-13 10-14q2 12-10 14Z"/>'),
    lens: s("0 0 80 80", '<path class="f6" d="M35 12a22 22 0 1 0 .1 0Z"/><path class="f2" d="M52 52l6-5 18 19-7 8Z"/><path d="M33 9a23 23 0 1 0 .1 0ZM49 49l5 5M54 49l20 20q1 6-5 5L49 54ZM21 27q4-7 12-7"/>'),
    ruler: s("0 0 130 48", '<path class="f2" d="M6 18 124 8 127 34 9 44Z"/><path d="M4 15 122 5 125 32 7 42ZM16 14l1 12M28 13l.6 7M40 12l1 12M52 11l.6 7M64 10l1 12M76 9l.6 7M88 8l1 12M100 7l.6 7M112 6l1 12"/>'),
    note: s("0 0 80 86", '<path class="f5" d="M12 14 66 9 72 74 18 79Z"/><path d="M10 11 64 7 69 60 57 76 15 77ZM69 60 56 62 57 76M21 27l36-3M22 39l36-3M23 51l24-2M34 2v13"/>'),
    chart: s("0 0 100 76", '<path class="f6" d="M20 42h15v24H20Z"/><path class="f3" d="M45 26h15v40H45Z"/><path class="f1" d="M70 12h15v54H70Z"/><path d="M8 5Q10 38 8 69Q50 66 95 69M18 67 19 40Q26 38 34 40L33 67M43 67 43 24Q51 22 59 24L58 67M68 67 69 10Q76 8 84 10L83 67"/>'),
    ear: s("0 0 80 80", '<path class="f5" d="M16 44h14v26H16ZM52 44h14v26H52Z"/><path d="M12 48Q8 10 40 9Q72 10 68 48M14 42q8-2 15 0q2 13 0 27q-8 3-15 0q-3-13 0-27ZM51 42q8-2 15 0q3 13 0 27q-8 3-15 0q-3-13 0-27Z"/>'),
    link: s("0 0 80 80", '<path class="f2" d="M8 12h22v18H8Z"/><path class="f4" d="M50 50h22v18H50Z"/><path d="M6 11q12-2 23 0q1 9 0 18q-11 2-23 0q-1-9 0-18ZM6 50q12-2 23 0q1 9 0 18q-11 2-23 0q-1-9 0-18ZM50 11q12-2 23 0q1 9 0 18q-11 2-23 0q-1-9 0-18ZM50 50q12-2 23 0q1 9 0 18q-11 2-23 0q-1-9 0-18ZM31 21Q42 24 48 57"/>'),
    badge: s("0 0 60 64", '<path class="f1" d="M20 38 12 60 22 55 28 62 32 42ZM40 38 48 60 39 55 33 62 29 42Z"/><path class="f3" d="M30 5a20 20 0 1 0 .1 0Z"/><path d="M30 4a20 20 0 1 0 .1 0ZM18 41 11 60 21 56 27 63 31 45M42 41 49 60 40 56 34 63M22 25q4 4 6 8q5-10 12-14"/>'),
    ok: s("0 0 40 36", '<path d="M5 19q6 4 9 12Q21 13 36 4"/>'),
    no: s("0 0 40 36", '<path d="M8 6q12 10 24 25M31 5Q18 16 7 31"/>'),
    ring: s("0 0 140 92", '<path d="M96 9Q38-3 14 27Q-7 63 49 82Q104 95 129 57Q143 18 82 8Q58 5 40 13"/>'),
    starOn: '<svg viewBox="0 0 24 24"><path style="fill:var(--l3)" d="M12 3l2.7 6 6.3.7-4.7 4.3 1.3 6.5L12 17.2 6.4 20.5 7.7 14 3 9.7 9.3 9Z"/></svg>',
    starOff: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 6 6.3.7-4.7 4.3 1.3 6.5L12 17.2 6.4 20.5 7.7 14 3 9.7 9.3 9Z"/></svg>',
    sound: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M21 12.5Q12 11 4 12M10 5.5Q7 9.5 3.5 12 8 14 10.5 18.5"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M3 12.5Q12 11 20 12M14 5.5Q17 9.5 20.5 12 16 14 13.5 18.5"/></svg>',
  };
})();
