/* Lays the tab out like a printed page. The same drawing goes on screen (SVG) and into the PDF. */
const digits = s => String(s).length * .556;
/* bars: [{ label, beats, cols: [{ u: 0..1, n: [{ s, f }] }] }] */
function sheetRows(bars, W, { sp, step }) {
  const need = bars.map(b => Math.max(4, b.cols.length + 1) * step + 24).sort((a, b) => a - b), per = Math.max(1, Math.min(4, Math.floor((W - 14) / (need[Math.floor(need.length * .85)] || W)))), rows = [], bw = (W - 14) / per;
  for (let i = 0; i < bars.length; i += per) rows.push(bars.slice(i, i + per).map((b, q) => ({ b, x: 14 + q * bw, w: bw, i: i + q }))); return rows;
}
const inBar = (c, u) => c.x + 14 + u * (c.w - 22);
/* Where each column of numbers goes: spaced by time, but never on top of each other. */
function columns(c, fs) {
  const L = c.b.cols.map(k => ({ k, x: inBar(c, k.u), h: Math.max(...k.n.map(n => digits(n.f))) * fs / 2 + 1.2 })), end = c.x + c.w - 3; for (let i = 1; i < L.length; i++) L[i].x = Math.max(L[i].x, L[i - 1].x + L[i - 1].h + L[i].h); for (let i = L.length - 1; i >= 0; i--) { const m = i === L.length - 1 ? end - L[i].h : L[i + 1].x - L[i + 1].h - L[i].h; L[i].x = Math.min(L[i].x, m); } return L;
}
/* One line of music as simple shapes. top is the height above the first string. */
function rowInk(row, W, { sp, fs }) {
  const out = [], top = 20, y = s => top + (5 - s) * sp, line = (a, b, c, d, w, g) => out.push({ k: 'l', a, b, c, d, w, g }), text = (x, Y, s, size, o = {}) => out.push({ k: 't', x, y: Y, s: String(s), size, ...o });
  for (let s = 0; s < 6; s++) text(0, y(s) + fs * .33, 'EADGBe'[s], fs * .9, { bold: 1 });
  for (const c of row) { for (let s = 0; s < 6; s++) line(c.x, y(s), c.x + c.w, y(s), .7, .65); line(c.x, y(5), c.x, y(0), 1.2, .1); line(c.x + c.w, y(5), c.x + c.w, y(0), 1.2, .1); text(c.x + 2, top - 7, c.b.label, fs * .85, { g: .4 }); for (let k = 0; k < c.b.beats; k++) text(inBar(c, k / c.b.beats), y(0) + fs * 1.35, k + 1, fs * .85, { mid: 1, g: .4 });
    for (const { k, x } of columns(c, fs)) for (const n of k.n) text(x, y(n.s) + fs * .35, n.f, fs, { mid: 1, bold: 1, bg: 1 }); }
  return { ink: out, h: top + 5 * sp + fs * 1.35 + 9 };
}
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), grey = g => `rgb(${Array(3).fill(Math.round((g || 0) * 255))})`;
function rowSvg(row, W, o, i) {
  const { ink, h } = rowInk(row, W, o); return `<svg class="rw" data-i="${i}" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" aria-hidden="true">` + ink.map(q => q.k === 'l' ? `<path d="M${q.a} ${q.b}L${q.c} ${q.d}" stroke="${grey(q.g)}" stroke-width="${q.w}"/>` : (q.bg ? `<rect x="${q.x - digits(q.s) * q.size / 2 - 1}" y="${q.y - q.size * .85}" width="${digits(q.s) * q.size + 2}" height="${q.size}" fill="#fff"/>` : '') + `<text x="${q.x}" y="${q.y}" font-size="${q.size}"${q.bold ? ' font-weight="700"' : ''}${q.mid ? ' text-anchor="middle"' : ''} fill="${grey(q.g)}">${esc(q.s)}</text>`).join('') + '</svg>';
}
/* Writes a real PDF, with no outside help, so it works offline. */
function makePdf({ title, lines, bars }) {
  const W = 612, H = 792, M = 34, O = { sp: 10, fs: 9.5, step: 11.5 }, rows = sheetRows(bars, W - 2 * M, O), pages = []; let c = '', y = 0; const lat = s => [...s.normalize('NFC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')].filter(x => x.charCodeAt(0) < 256).join('').replace(/[\\()]/g, '\\$&'), f = v => +v.toFixed(2), put = (x, Y, s, size, bold, g = 0) => c += `${f(g)} g BT /F${bold ? 2 : 1} ${f(size)} Tf ${f(x)} ${f(H - Y)} Td (${lat(s)}) Tj ET\n`;
  const close = () => { put(W / 2 - 4, H - 24, String(pages.length + 1), 9, 0, .3); pages.push(c); c = ''; };
  put(M, 50, title, title.length > 40 ? 17 : 22, 1); y = 68; for (const l of lines) { let r = ''; for (const w of l.split(' ')) { if (r && (r + ' ' + w).length > 98) { put(M, y, r, 10.5, 0); y += 14; r = w; } else r = r ? r + ' ' + w : w; } put(M, y, r, 10.5, 0); y += 14; } y += 6;
  for (const r of rows) { const { ink, h } = rowInk(r, W - 2 * M, O); if (y + h > H - 38) { close(); y = 36; } for (const q of ink) if (q.k === 'l') c += `${f(q.g)} G ${q.w} w ${f(M + q.a)} ${f(H - y - q.b)} m ${f(M + q.c)} ${f(H - y - q.d)} l S\n`; else { const w = digits(q.s) * q.size, x = M + q.x - (q.mid ? w / 2 : 0); if (q.bg) c += `1 g ${f(x - 1)} ${f(H - y - q.y - 1)} ${f(w + 2)} ${f(q.size * .9)} re f\n`; put(x, y + q.y, q.s, q.size, q.bold, q.g || 0); } y += h + 6; }
  close();
  const n = pages.length, obj = [`<</Type/Catalog/Pages 2 0 R>>`, `<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}]>>`, `<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>`, `<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>`, `<</Title(${lat(title)})/Producer(Note finder)>>`];
  pages.forEach((p, i) => obj.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${7 + i * 2} 0 R>>`, `<</Length ${p.length}>>stream\n${p}endstream`));
  let s = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const at = []; obj.forEach((o, i) => { at.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = s.length; s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n` + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${obj.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${x}\n%%EOF`;
  return { bytes: Uint8Array.from(s, ch => ch.charCodeAt(0)), pages: n };
}
