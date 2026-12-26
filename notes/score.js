/* Recognises famous public domain pieces and lines the real sheet music up with the recording. */
const Q = 48;
function openSong(s) { if (s.g_) return s.g_; const G = []; let a = 0; for (let i = 0; i < s.n.length; i += 3) { a += s.n[i]; const g = G[G.length - 1]; if (g && a - g.q < 3) g.n.push([s.n[i + 1], s.n[i + 2]]); else G.push({ q: a, n: [[s.n[i + 1], s.n[i + 2]]] }); } return s.g_ = G; }
/* Follow the recording through the score. Both are lists of moments; skipped or repeated sections are allowed as jumps. */
function follow(H, G, jump = 14) {
  const n = H.length, m = G.length, S = new Float32Array(m), B = new Int32Array(n * m), best = [], bestAt = [], hs = H.map(h => new Set(h.n)); let P = new Float32Array(m), C = new Float32Array(m);
  const gs = G.map(g => [...new Set(g.n.map(x => x[0]))]);
  for (let i = 0; i < n; i++) {
    const h = hs[i], pv = i ? best[i - 1] : 0, pa = i ? bestAt[i - 1] : -1; let b = -1, ba = 0;
    for (let j = 0; j < m; j++) { let k = 0; const g = gs[j]; for (let x = 0; x < g.length; x++) if (h.has(g[x])) k++; const u = k ? 2 * k / (h.size + g.length) : 0;
      /* stay (extra sound heard), step on, or skip a few moments of the score */
      let v = i ? P[j] - .25 : 0, f = i ? j + 1 : 0; for (let d = 1; d <= 5 && d <= j; d++) { const w = P[j - d] - (d - 1) * .22 + u - (k ? 0 : .3); if (i && w > v) { v = w; f = j - d + 1; } } const w = (i ? pv - jump : 0) + u; if (w > v) { v = w; f = i ? -(pa + 2) : 0; }
      if (!i) { v = u; f = 0; } C[j] = v; B[i * m + j] = f; if (v > b) { b = v; ba = j; } }
    best.push(b); bestAt.push(ba); [P, C] = [C, P]; }
  /* walk back */
  const path = new Int32Array(n), cut = new Uint8Array(n); let j = bestAt[n - 1]; for (let i = n - 1; i >= 0; i--) { path[i] = j; const f = B[i * m + j]; if (!i) break; if (f < 0) { cut[i] = 1; j = -f - 2; } else j = f - 1; }
  let hit = 0, tot = 0; for (let i = 0; i < n; i++) { const g = new Set(gs[path[i]]), fresh = !i || cut[i] || path[i] !== path[i - 1]; for (const x of hs[i]) { tot++; if (fresh && g.has(x)) hit++; } }
  return { path, cut, fit: hit / (tot || 1), hits: hit };
}
function moments(notes) { const H = []; for (const n of notes) { const h = H[H.length - 1]; if (h && n.t - h.t < .06) h.n.push(n.m); else H.push({ t: n.t, n: [n.m] }); } return H; }
/* Which song is it? Needs a clear winner, otherwise it says nothing. */
function nameSong(notes) {
  const H = moments(notes); if (H.length < 30) return null; const step = Math.max(0, Math.floor((H.length - 160) / 2)), bits = H.length <= 200 ? [H] : [H.slice(0, 100), H.slice(step, step + 100), H.slice(-100)];
  const R = SONGS.map(s => { const G = openSong(s); let h = 0, w = 0; for (const b of bits) { const f = follow(b, G, 20); h += f.fit * b.length; w += b.length; } return { s, fit: h / w }; }).sort((a, b) => b.fit - a.fit); return { ...R[0], next: R[1].fit, sure: R[0].fit > .68 && R[0].fit - R[1].fit > .2 };
}
/* The song as this person played it: every score note with its time in the recording, plus the bars. */
function lineUp(notes, s) {
  const H = moments(notes), G = openSong(s), f = follow(H, G), E = [], bars = [], segs = []; let a = 0; for (let i = 1; i <= H.length; i++) if (i === H.length || f.cut[i]) { segs.push([a, i]); a = i; }
  const B = []; { let q = s.p, k = 0; if (q) B.push([0, q, 0]); const end = G[G.length - 1].q; while (q <= end) { while (k + 1 < s.s.length && s.s[k + 1][0] <= q) k++; const [, x, y] = s.s[k], L = x * 4 / y * Q; B.push([q, q + L, y === 8 && x % 3 === 0 && x > 3 ? x / 3 : y === 8 ? x : L / Q]); q += L; } }
  for (const [x, z] of segs) {
    const an = []; for (let i = x; i < z; i++) { const g = G[f.path[i]], hit = H[i].n.filter(p => g.n.some(v => v[0] === p)).length; if (hit && (!an.length || g.q > an[an.length - 1].q)) an.push({ q: g.q, t: H[i].t }); } if (an.length < 8) continue;
    /* drop anchors that would make the music lurch */
    for (let r = 0; r < 3; r++) for (let i = an.length - 2; i > 0; i--) { const p = an[i - 1], c = an[i], n = an[i + 1], e = p.t + (n.t - p.t) * (c.q - p.q) / (n.q - p.q), gap = n.t - p.t; if (Math.abs(c.t - e) > Math.max(.12, gap * .3)) an.splice(i, 1); }
    const at = q => { let i = 0, j = an.length - 1; if (q <= an[0].q) { const d = an[Math.min(6, j)], v = (d.t - an[0].t) / (d.q - an[0].q); return an[0].t - (an[0].q - q) * v; } if (q >= an[j].q) { const d = an[Math.max(0, j - 6)], v = (an[j].t - d.t) / (an[j].q - d.q); return an[j].t + (q - an[j].q) * v; } while (j - i > 1) { const m = i + j >> 1; if (an[m].q <= q) i = m; else j = m; } return an[i].t + (an[j].t - an[i].t) * (q - an[i].q) / (an[j].q - an[i].q); };
    const q0 = an[0].q - (an[0].q <= G[Math.min(3, G.length - 1)].q ? an[0].q : 0), q1 = an[an.length - 1].q; const base = bars.length;
    for (const [u, v, n] of B) if (v > q0 && u <= q1) bars.push({ u, v, n, t0: at(u), t1: at(v), first: bars.length === base, pick: !n });
    for (const g of G) if (g.q >= q0 && g.q <= q1) { const t = at(g.q); if (t < -.05) continue; let b = base; while (b < bars.length - 1 && bars[b].v <= g.q) b++; for (const [m, d] of g.n) E.push({ t: Math.max(0, t), d: Math.max(.08, at(g.q + d) - t), m, a: .5, p: 1, q: E.length ? 0 : 0, sq: g.q, bar: b, x: (g.q - bars[b].u) / (bars[b].v - bars[b].u), id: base + ':' + g.q }); }
  }
  return { notes: E, bars, fit: f.fit };
}
