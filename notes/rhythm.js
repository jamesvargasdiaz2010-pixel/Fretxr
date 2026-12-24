/* Notes -> beats, BPM, bars and note lengths. Uses Beat This! (Foscarin, Schlueter and Widmer, 2024, MIT) to hear the pulse, then keeps it steady. */
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
/* How likely a beat is at each moment (86 steps a second): mostly the beat model's opinion, plus a little from where notes start. */
function pulse(raw, notes, hear) {
  const T = raw.onsets.length, v = new Float32Array(T); for (const n of notes) { const c = Math.round(n.t * FPS); for (let d = -2; d <= 2; d++) if (v[c + d] !== undefined) v[c + d] = Math.min(1.2, v[c + d] + (.2 + n.a * .5) * [1, .6, .2][Math.abs(d)]); }
  const at = (L, t) => { const x = t / FPS * 50, i = Math.floor(x), f = x - i; const g = z => 1 / (1 + Math.exp(-(L[z] ?? -9))); return g(i) * (1 - f) + g(i + 1) * f; }, o = new Float32Array(T); for (let t = 0; t < T; t++) o[t] = TP.note * v[t] + 4 * Math.max(at(hear.beat, t), .6 * at(hear.beat, t) + .6 * at(hear.bar, t)); return o;
}
const TEMPI = Array.from({ length: 78 }, (_, i) => 42 * 2 ** (i / 32)); /* 42 to 223 BPM */
/* The tempo can drift: best path through the likely tempos, one guess a second. */
function tempoPath(p, hint) {
  const T = p.length, win = 520, hop = 86, S = []; for (let c = 0; c < T; c += hop) {
    const a = Math.max(0, Math.min(c - win, T - 2 * win)), b = Math.min(T, a + 2 * win), m = []; const ac = L => { let s = 0, i0 = Math.floor(L), f = L - i0, n = 0; for (let t = a; t + i0 + 1 < b; t++) { s += p[t] * (p[t + i0] * (1 - f) + p[t + i0 + 1] * f); n++; } return n > 30 ? s / n : 0; };
    let z = 0; for (let t = a; t < b; t++) z += p[t] * p[t]; z = z / (b - a) + 1e-6; let mean = 0; for (let t = a; t < b; t++) mean += p[t]; mean = (mean / (b - a)) ** 2; const memo = {}, q = L => memo[L.toFixed(1)] ??= (ac(L) - mean) / z;
    for (const bpm of TEMPI) { const L = 60 * FPS / bpm, pri = Math.exp(-.5 * (Math.log2(bpm / (hint || TP.mid)) / (hint ? .12 : TP.wide)) ** 2); m.push((q(L) + TP.two * q(L * 2) + TP.four * q(L * 4) + TP.half * q(L / 2) + .15 * q(L * 3)) * .5 + TP.prior * Math.log(pri + 1e-9)); } S.push(m); }
  const N = TEMPI.length, D = [S[0].slice()], B = []; for (let i = 1; i < S.length; i++) { const d = [], b = []; for (let j = 0; j < N; j++) { let v = -1e9, w = j; for (let k = Math.max(0, j - 6); k <= Math.min(N - 1, j + 6); k++) { const x = D[i - 1][k] - TP.drift * (j - k) ** 2; if (x > v) { v = x; w = k; } } d.push(v + S[i][j]); b.push(w); } D.push(d); B.push(b); }
  let j = D[D.length - 1].reduce((b, x, k, l) => x > l[b] ? k : b, 0); const path = [j]; for (let i = B.length - 1; i >= 0; i--) path.unshift(j = B[i][j]); return path.map(k => TEMPI[k]);
}
const TP = { mid: 135, wide: .387, prior: .176, two: .255, four: .874, half: .454, drift: .111, tight: 97.2, note: .48 };
/* Beats: evenly spaced by the local tempo, but pulled onto the moments where notes start. */
function findBeats(raw, notes, hear, hint) {
  const p = pulse(raw, notes, hear), T = p.length; if (T < 260 || notes.length < 4) return []; const path = tempoPath(p, hint), per = t => { const x = t / 86, i = Math.min(path.length - 1, Math.floor(x)), j = Math.min(path.length - 1, i + 1), f = Math.min(1, x - i); return 60 * FPS / (path[i] * (1 - f) + path[j] * f); };
  const C = new Float32Array(T), B = new Int32Array(T).fill(-1); for (let t = 0; t < T; t++) { const P = per(t); let v = 0, w = -1; for (let s = Math.max(0, Math.round(t - 1.8 * P)); s <= t - .55 * P; s++) { const x = C[s] - TP.tight * Math.log2((t - s) / P) ** 2; if (x > v) { v = x; w = s; } } C[t] = p[t] + v; B[t] = w; }
  let e = T - 1; const P = per(T - 1); for (let t = Math.max(0, Math.round(T - 1 - P)); t < T; t++) if (C[t] > C[e]) e = t; const b = []; for (let t = e; t >= 0; t = B[t]) b.unshift(t / FPS); return b;
}
/* Beats per bar and where bar one starts: bars tend to begin on bass notes, louder hits and chord changes. */
function findBars(beats, notes, hear, per) {
  const N = beats.length, f = []; const mid = med(notes.map(n => n.m)); let last = null; for (let i = 0; i < N; i++) { const a = beats[i], b = beats[i + 1] ?? a + .5, L = b - a, on = notes.filter(n => Math.abs(n.t - a) < Math.min(.09, L * .2)), inb = notes.filter(n => n.t >= a - .05 && n.t < b - .05), ch = new Float32Array(12); for (const n of notes) if (n.t < b && n.t + n.d > a) ch[n.m % 12] += Math.min(b, n.t + n.d) - Math.max(a, n.t); const z = Math.hypot(...ch) || 1; let d = 0; if (last) for (let k = 0; k < 12; k++) d += Math.abs(ch[k] / z - last[k]); last = ch.map(x => x / z); const lo = on.length ? Math.min(...on.map(n => n.m)) : 99; const x = Math.round(a * 50); let db = 0; for (let k = -3; k <= 3; k++) db = Math.max(db, 1 / (1 + Math.exp(-(hear.bar[x + k] ?? -9)))); f.push([on.reduce((s, n) => s + n.a, 0), on.length ? Math.max(0, mid - lo) / 12 : 0, d, on.length ? Math.max(...on.map(n => n.d)) / L : 0, db]); }
  for (let c = 0; c < 5; c++) { const m = f.reduce((s, x) => s + x[c], 0) / N, s = Math.sqrt(f.reduce((s, x) => s + (x[c] - m) ** 2, 0) / N) || 1; f.forEach(x => x[c] = (x[c] - m) / s); } const v = f.map(x => BW[0] * x[0] + BW[1] * x[1] + BW[2] * x[2] + BW[3] * x[3] + BW[5] * x[4]);
  let best = { s: -1e9 }; for (const m of per ? [per] : [4, 3]) for (let o = 0; o < m; o++) { let s = 0, n = 0; for (let i = o; i < N; i += m) { s += v[i]; n++; } s = s / Math.sqrt(n || 1) - (m === 3 ? BW[4] : 0); if (s > best.s) best = { s, per: m, off: o }; } return best;
}
const BW = [.08, 0, .8, .51, 1.5, .68];

/* ---------- the beat model ---------- */
let beatNet = null;
/* The picture of the sound the model expects: 50 columns a second, 128 pitch bands. */
function soundPicture(pcm) {
  const N = 1024, HP = 441, M = 128, T = 1 + Math.floor(pcm.length / HP), out = new Float32Array(T * M), h2m = f => f >= 1000 ? 15 + Math.log(f / 1000) / (Math.log(6.4) / 27) : f / (200 / 3), m2h = m => m >= 15 ? 1000 * Math.exp(Math.log(6.4) / 27 * (m - 15)) : m * 200 / 3, a = h2m(30), b = h2m(11000), pt = Array.from({ length: M + 2 }, (_, i) => m2h(a + (b - a) * i / (M + 1))), fb = [];
  for (let m = 0; m < M; m++) { const w = []; for (let k = 0; k <= N / 2; k++) { const f = k * RATE / N, v = Math.min((f - pt[m]) / (pt[m + 1] - pt[m]), (pt[m + 2] - f) / (pt[m + 2] - pt[m + 1])); if (v > 0) w.push(k, v); } fb.push(w); }
  const win = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), re = new Float64Array(N), im = new Float64Array(N), c = new Float64Array(N / 2), d = new Float64Array(N / 2), rev = new Uint16Array(N), mag = new Float64Array(N / 2 + 1), L = pcm.length, S = Math.sqrt(N); for (let i = 0; i < N / 2; i++) { c[i] = Math.cos(-2 * Math.PI * i / N); d[i] = Math.sin(-2 * Math.PI * i / N); } for (let i = 1, j = 0; i < N; i++) { let q = N >> 1; for (; j & q; q >>= 1) j ^= q; j ^= q; rev[i] = j; }
  for (let t = 0; t < T; t++) { const s = t * HP - N / 2; for (let i = 0; i < N; i++) { let p = s + i; if (p < 0) p = -p; if (p >= L) p = 2 * L - 2 - p; re[rev[i]] = (pcm[p] || 0) * win[i]; im[i] = 0; } for (let len = 2; len <= N; len <<= 1) { const h = len >> 1, st = N / len; for (let i = 0; i < N; i += len) for (let k = 0; k < h; k++) { const x = i + k, y = x + h, wr = c[k * st], wi = d[k * st], u = re[y] * wr - im[y] * wi, v = re[y] * wi + im[y] * wr; re[y] = re[x] - u; im[y] = im[x] - v; re[x] += u; im[x] += v; } }
    for (let k = 0; k <= N / 2; k++) mag[k] = Math.hypot(re[k], im[k]) / S; for (let m = 0; m < M; m++) { const w = fb[m]; let q = 0; for (let k = 0; k < w.length; k += 2) q += mag[w[k]] * w[k + 1]; out[t * M + m] = Math.log1p(1000 * q); } }
  return { T, data: out };
}
async function hearBeats(pcm, tick = () => {}) {
  if (!beatNet) { ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('./', location.href).href; beatNet = await ort.InferenceSession.create('beat.onnx', { executionProviders: ['wasm'] }); }
  const { T, data } = soundPicture(pcm), beat = new Float32Array(T).fill(-9), bar = new Float32Array(T).fill(-9), C = 1500, E = 6, n = Math.ceil((T + E) / (C - 2 * E)); let i = 0;
  for (let a = -E; a < T - E; a += C - 2 * E) { const x = new Float32Array(C * 128), i0 = Math.max(0, a), i1 = Math.min(T, a + C); x.set(data.subarray(i0 * 128, i1 * 128), (i0 - a) * 128); const r = await beatNet.run({ input_spectrogram: new ort.Tensor('float32', x, [1, C, 128]) }); const lo = Math.max(0, a + E), hi = Math.min(T, a + C - E); for (let t = lo; t < hi; t++) { beat[t] = r.beat.data[t - a]; bar[t] = r.downbeat.data[t - a]; } tick(++i / n); await new Promise(q => setTimeout(q)); }
  return { beat, bar };
}

/* ---------- time <-> beats ---------- */
/* A ruler made from the beats, stretched past both ends so every note has a place on it. */
function makeRuler(beats, end) {
  const b = [...beats], g = med(b.slice(1, 9).map((x, i) => x - b[i])) || .5, z = med(b.slice(-8).map((x, i, l) => i ? x - l[i - 1] : 0).slice(1)) || g; let add = 0; while (b[0] > .04) { b.unshift(b[0] - g); add++; } while (b[b.length - 1] < end + .1) b.push(b[b.length - 1] + z);
  return { b, add, pos(t) { let l = 0, h = b.length - 2; while (l < h) { const m = l + h + 1 >> 1; if (b[m] <= t) l = m; else h = m - 1; } return l + (t - b[l]) / (b[l + 1] - b[l]); }, time(p) { const i = Math.max(0, Math.min(b.length - 2, Math.floor(p))); return b[i] + (p - i) * (b[i + 1] - b[i]); }, bpm: 60 / med(b.slice(1).map((x, i) => x - b[i])) };
}
/* Snaps notes to the nearest quarter or third of a beat (12 ticks to a beat) and works out how long each lasts. */
function snap(notes, ruler) {
  const G = []; for (const n of notes) { const g = G[G.length - 1]; if (g && n.t - g.t < .07 && !g.n.some(q => q.s === n.s)) g.n.push(n); else G.push({ t: n.t, n: [n] }); } for (const g of G) g.p = ruler.pos(g.t);
  const by = {}; for (const g of G) (by[Math.floor(g.p + .12)] ||= []).push(g); let trip = 0, tot = 0;
  for (const k in by) { const L = by[k], er = (n, w) => L.reduce((s, g) => { const x = (g.p - k) * n, r = Math.round(x); return s + Math.abs(x - r) / n + (r % n ? w : 0); }, 0), e2 = er(2, .012), e4 = er(4, .03), e3 = er(3, .035), off = L.some(g => { const f = g.p - k; return f > .2 && f < .85; }); const q = Math.min(e2, e4, e3) === e3 && off ? 3 : Math.min(e2, e4) === e2 ? 2 : 4; if (off) { tot++; if (q === 3) trip++; } L.forEach(g => { g.q = q; g.k = (+k) * 12 + Math.round((g.p - k) * q) * (12 / q); }); }
  const out = []; for (const g of G) { const p = out[out.length - 1]; if (p && g.k <= p.k) { if (g.k === p.k && !g.n.some(n => p.n.some(q => q.s === n.s))) { p.n.push(...g.n); continue; } g.k = p.k + (g.q === 3 || p.q === 3 ? 2 : 3); } out.push(g); }
  const V = [48, 36, 24, 18, 16, 12, 9, 8, 6, 4, 3, 2]; out.forEach((g, i) => { const d = (out[i + 1]?.k ?? g.k + 24) - g.k; g.v = V.find(v => v <= d) || 2; for (const n of g.n) n.k = g.k; }); return { G: out, trip: tot ? trip / tot : 0 };
}
/* How uneven the beat is: near 0 for a click track, high for free, stretchy playing. */
const sway = b => { const d = b.slice(1).map((x, i) => Math.log2(x - b[i])), e = d.slice(1).map((x, i) => Math.abs(x - d[i])); return e.length ? e.reduce((a, c) => a + c, 0) / e.length : 0; };
