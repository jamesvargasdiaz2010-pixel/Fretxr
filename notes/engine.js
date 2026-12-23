/* File -> audio -> notes -> guitar tab. No page code in here, so the full app can reuse it as it is. */
const RATE = 22050, WIN = 43844, LAP = 7680, HOP = WIN - LAP, FPS = 86, clock = () => performance.now();
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], noteName = m => NOTE[m % 12] + (Math.floor(m / 12) - 1);

/* ---------- 1. open any audio or video file ---------- */
async function pullAudio(file, maxSecs) { /* copies the AAC sound out of a video, a packet at a time, so big videos never fill the memory */
  const V = Vendor, input = new V.Input({ formats: V.ALL_FORMATS, source: new V.BlobSource(file) }), tr = await input.getPrimaryAudioTrack(); if (!tr) throw new Error('this video has no sound'); const cfg = await tr.getDecoderConfig(), codec = cfg?.codec || ''; if (!/^mp4a/.test(codec)) throw new Error('sound type ' + (codec || 'unknown'));
  const d = cfg.description ? new Uint8Array(cfg.description.buffer || cfg.description, cfg.description.byteOffset || 0, cfg.description.byteLength) : null, R = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]; let ot = d ? d[0] >> 3 : 2, ri = d ? (d[0] & 7) << 1 | d[1] >> 7 : R.indexOf(cfg.sampleRate), ch = d ? d[1] >> 3 & 15 : cfg.numberOfChannels; if (ot === 5 || ot === 29 || ot > 4) ot = 2; if (ri < 0 || ri > 11) throw new Error('odd sample rate');
  const out = [], first = await tr.getFirstTimestamp(); for await (const p of new V.EncodedPacketSink(tr).packets()) { if (p.timestamp - first > maxSecs + 1) break; const n = p.data.length + 7; out.push(new Uint8Array([255, 241, ot - 1 << 6 | ri << 2 | ch >> 2, (ch & 3) << 6 | n >> 11, n >> 3 & 255, (n & 7) << 5 | 31, 252]), p.data); }
  return { buf: await new Blob(out).arrayBuffer(), full: await tr.computeDuration() };
}
async function decodeBytes(buf) {
  try { return await new OfflineAudioContext(1, 1, RATE).decodeAudioData(buf.slice(0)); } catch (e) { const C = window.AudioContext || window.webkitAudioContext, c = new C(); try { return await c.decodeAudioData(buf); } finally { c.close(); } }
}
async function openFile(file, maxSecs) {
  const video = /^video/.test(file.type) || /\.(mov|mp4|m4v|webm|mkv)$/i.test(file.name || ''), whole = async () => decodeBytes(await file.arrayBuffer()), log = []; let b, long = 0; const pull = async () => { const r = await pullAudio(file, maxSecs); long = r.full; return decodeBytes(r.buf); };
  for (const [n, f] of video ? [['pulled from video', pull], ['whole file', whole]] : [['whole file', whole], ['pulled from container', pull]]) { try { b = await f(); log.push(n + ': ok'); break; } catch (e) { log.push(n + ': ' + (e?.message || e?.name || 'failed')); } }
  if (!b) { const e = new Error('Could not read the sound in this file'); e.log = log; throw e; }
  const full = Math.max(long, b.duration), n = Math.min(b.length, Math.floor(maxSecs * b.sampleRate)), ch = Math.min(2, b.numberOfChannels), mix = new Float32Array(n);
  for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) mix[i] += d[i] / ch; }
  if (b.sampleRate === RATE) return { pcm: mix, full, log };
  const o = new OfflineAudioContext(1, Math.ceil(n / b.sampleRate * RATE), RATE), s = o.createBufferSource(), m = o.createBuffer(1, n, b.sampleRate); m.getChannelData(0).set(mix); s.buffer = m; s.connect(o.destination); s.start(); return { pcm: (await o.startRendering()).getChannelData(0), full, log };
}

/* ---------- 2. listen for notes ---------- */
let model = null;
async function loadModel(backend) {
  const { tf, loadGraphModel, json, bin } = Vendor; let ok = false; for (const b of backend ? [backend] : ['webgl', 'cpu']) { try { ok = await tf.setBackend(b); if (ok) break; } catch (e) {} } if (!ok) throw new Error('no way to run the note finder'); await tf.ready();
  const w = json.weightsManifest.flatMap(g => g.weights), data = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  model = await loadGraphModel({ load: async () => ({ modelTopology: json.modelTopology, weightSpecs: w, weightData: data, format: json.format, generatedBy: json.generatedBy, convertedBy: json.convertedBy, userDefinedMetadata: json.userDefinedMetadata }) }); return tf.getBackend();
}
async function listen(pcm, tick, live = () => true) {
  const { tf } = Vendor, frames = [], onsets = [], total = Math.floor(pcm.length * FPS / RATE), src = new Float32Array(pcm.length + LAP / 2); src.set(pcm, LAP / 2); const n = Math.ceil(src.length / HOP);
  for (let i = 0; i < n; i++) {
    if (!live()) throw new Error('stopped'); const x = new Float32Array(WIN); x.set(src.subarray(i * HOP, i * HOP + WIN));
    const out = tf.tidy(() => model.execute(tf.tensor3d(x, [1, WIN, 1]), ['Identity_1', 'Identity_2']).map(r => tf.squeeze(tf.slice(r, [0, 15, 0], [1, r.shape[1] - 30, -1]), [0])));
    const [f, o] = await Promise.all(out.map(t => t.array())); tf.dispose(out); for (let k = 0; k < f.length && frames.length < total; k++) { frames.push(f[k]); onsets.push(o[k]); } tick((i + 1) / n); await new Promise(r => setTimeout(r));
  }
  return { frames, onsets };
}
/* Every spot that might be the start of a note, with what is going on around it: nearby times, octaves, overtones, other strings. */
const REL = [12, -12, 19, -19, 24, -24, 7, -7, 28, 5, -5, 1, -1];
function candidates({ frames: F, onsets: O }) {
  const T = F.length, K0 = 19, K1 = 67, out = [], at = (A, t, k) => t < 0 || t >= T || k < 0 || k > 87 ? 0 : A[t][k], avg = (t0, t1, k) => { let s = 0; for (let t = t0; t <= t1; t++) s += at(F, t, k); return s / (t1 - t0 + 1); }, top = (t, k) => Math.max(at(O, t - 2, k), at(O, t - 1, k), at(O, t, k), at(O, t + 1, k), at(O, t + 2, k));
  const sum = [], mx = []; for (let t = 0; t < T; t++) { let s = 0, m = 0; for (let k = 10; k < 80; k++) { s += O[t][k]; if (O[t][k] > m) m = O[t][k]; } sum.push(s); mx.push(m); }
  const last = new Int32Array(88).fill(-999), lastV = new Float32Array(88);
  for (let t = 0; t < T; t++) for (let k = K0; k <= K1; k++) {
    const o = O[t][k], rise = avg(t + 1, t + 4, k) - avg(t - 5, t - 2, k), pk = o >= .1 && o >= at(O, t - 1, k) && o > at(O, t + 1, k) && o >= at(O, t - 2, k) && o >= at(O, t + 2, k); if (!pk) continue;
    const f = [o, at(O, t - 1, k), at(O, t + 1, k), at(O, t - 3, k), at(O, t + 3, k), k, avg(t, t + 2, k), avg(t + 3, t + 8, k), avg(t + 9, t + 20, k), avg(t - 3, t - 1, k), avg(t - 10, t - 4, k), rise, sum[t], mx[t], Math.max(mx[t - 2] || 0, mx[t - 1] || 0, mx[t + 1] || 0, mx[t + 2] || 0), t - last[k] > 200 ? 200 : t - last[k], lastV[k]];
    for (const r of REL) f.push(top(t, k + r), avg(t + 1, t + 6, k + r));
    let n = 0, lo = 99, act = 0; for (let j = 10; j < 80; j++) { if (top(t, j) > .35) { n++; if (j < lo) lo = j; } if (F[t][j] > .35) act++; } f.push(n, k - lo, act); let d = 0; while (d < 90 && at(F, t + 1 + d, k) > .28) d++; f.push(d);
    out.push({ i: t, k, f }); if (o > .3) { last[k] = t; lastV[k] = o; }
  }
  return out;
}

function judge(f) { let s = 0; for (const [F, H, L, R, V] of TREES) { let i = 0; do i = f[F[i]] <= H[i] ? L[i] : R[i]; while (i > 0); s += V[-i - 1]; } return 1 / (1 + Math.exp(-s)); }
/* sure: how confident the checker must be before a note is kept (0 to 1). */
function pickNotes(raw, { sure = .42 } = {}) {
  const all = raw.scored ||= candidates(raw).map(c => ({ i: c.i, k: c.k, p: judge(c.f) })).filter(c => c.p > .08), kept = all.filter(c => c.p >= sure), F = raw.frames, next = {};
  for (let j = kept.length - 1; j >= 0; j--) { const c = kept[j], end = Math.min(F.length, next[c.k] ?? 1e9); let e = c.i + 4, low = 0, s = 0, n = 0; for (; e < end && low < 4; e++) { low = F[e][c.k] < .28 ? low + 1 : 0; } e = Math.min(end, e - low); for (let t = c.i; t < Math.min(e, c.i + 12); t++) { s += F[t]?.[c.k] || 0; n++; } c.len = Math.max(3, e - c.i); c.a = n ? s / n : .3; next[c.k] = c.i; }
  return Vendor.noteFramesToTime(kept.map(c => ({ startFrame: c.i, durationFrames: c.len, pitchMidi: c.k + 21, amplitude: c.a }))).map((n, j) => ({ t: n.startTimeSeconds, d: n.durationSeconds, m: n.pitchMidi, a: n.amplitude, p: kept[j].p })).sort((a, b) => a.t - b.t || a.m - b.m);
}

/* ---------- 3. choose strings and frets ---------- */
const STD = [40, 45, 50, 55, 59, 64];
/* Costs, tuned against how six real guitarists fingered the same notes. */
const TW = {"move":0.75,"jump":2.84,"low":0.01,"high":0.16,"open":0.13,"openHi":0.28,"str":0.63,"span":1.28,"skip":1.64,"rest":0.23,"same":1.01,"comf":3};
/* Close together: moving the hand or stretching past four frets costs far more than anything else. */
const TIGHT = { ...TW, move: 3, jump: 8, rest: .8, span: 4, str: .15, skip: .6, open: 0, openHi: 3, high: .1, same: .6, low: .06, far: 3 };
/* Drops shaky notes that would drag the hand far away and straight back: those are nearly always overtones. */
function dropStrays(notes) { return notes.filter((n, i) => { if (!(n.p < .62)) return true; const near = notes.filter((q, j) => j !== i && Math.abs(q.t - n.t) < .8 && !(q.p < .62)); return near.length < 3 || n.m <= Math.max(...near.map(q => q.m)) + 7; }); }
/* Every way to finger these notes at once, each with every place the hand could be. */
function shapes(ms, tune, capo, W = TW) {
  const all = [], go = (i, used, fr) => {
    if (i < ms.length) { for (let s = 0; s < tune.length; s++) { const f = ms[i] - tune[s] - capo; if (!(used >> s & 1) && f >= 0 && f <= 20 - capo) { fr.push([s, f]); go(i + 1, used | 1 << s, fr); fr.pop(); } } return; }
    const f = fr.map(x => x[1]).filter(Boolean), lo = f.length ? Math.min(...f) : 0, hi = f.length ? Math.max(...f) : 0; if (hi - lo > (lo > 11 ? 5 : 4) || f.filter(x => x > lo).length > 3) return;
    const ss = fr.map(x => x[0]).sort((a, b) => a - b), skip = ss.slice(1).reduce((t, x, k) => t + x - ss[k] - 1, 0), op = fr.length - f.length;
    all.push({ fr: fr.slice(), lo, hi, str: ss.reduce((a, b) => a + b, 0) / ss.length, c: W.span * Math.max(0, hi - lo - 2) + W.skip * skip + W.open * op });
  }; go(0, 0, []); all.sort((a, b) => a.c + a.lo * .1 - b.c - b.lo * .1); const out = [];
  for (const s of all.slice(0, 24)) { if (!s.hi) { out.push({ ...s, p: 0 }); continue; } for (let p = Math.max(1, s.hi - 4); p <= s.lo; p++) out.push({ ...s, p, c: s.c + (s.hi - p > 3 ? W.span : 0) + W.low * Math.abs(p - W.comf) + W.high * Math.max(0, p - 10) + (p > 5 ? W.openHi * s.fr.filter(x => !x[1]).length : 0) }); } return out;
}
function makeTab(notes, { tune = STD, capo = 0, W = TW } = {}) {
  const sl = [], memo = {}; for (const n of notes) { const L = sl[sl.length - 1]; if (L && n.t - L.t < .035 && !L.n.some(q => q.m === n.m)) L.n.push(n); else sl.push({ t: n.t, n: [n] }); }
  const T = []; for (const s of sl) { s.n.sort((a, b) => b.a - a.a); s.n.length = Math.min(6, s.n.length); let c; while (s.n.length && !(c = memo[s.n.map(x => x.m)] ||= shapes(s.n.map(x => x.m), tune, capo, W)).length) s.n.pop(); if (s.n.length) T.push({ ...s, c: c.map(x => ({ ...x })) }); }
  let prev = null; for (const s of T) { const gap = prev ? s.t - prev.t : 9, ease = gap > 1 ? W.rest : 1, twin = prev ? s.n.map(x => prev.n.findIndex(q => q.m === x.m)) : [];
    for (const b of s.c) { if (!prev) { b.v = b.c; b.q = -1; b.at = b.p; continue; } b.v = Infinity; for (let i = 0; i < prev.c.length; i++) { const a = prev.c[i], at = b.p || a.at, mv = a.at && at ? Math.abs(at - a.at) : 0; let v = a.v + b.c + ease * (W.move * mv + (mv > 3 ? W.jump : 0)) + W.str * Math.abs(b.str - a.str); if (W.far && !b.p && a.at > 4 && gap < 1.5) v += W.far * (a.at - 4); if (gap < .6) for (let k = 0; k < twin.length; k++) if (twin[k] >= 0 && a.fr[twin[k]][0] !== b.fr[k][0]) v += W.same; if (v < b.v) { b.v = v; b.q = i; b.at = at; } } } prev = s; }
  if (T.length) { let i = T[T.length - 1].c.reduce((b, x, k, l) => x.v < l[b].v ? k : b, 0); for (let k = T.length - 1; k >= 0; k--) { const b = T[k].c[i]; T[k].n.forEach((n, j) => { n.s = b.fr[j][0]; n.f = b.fr[j][1]; }); i = b.q; } }
  return notes.filter(n => n.s != null);
}

/* ---------- sound ---------- */
function pluck(m, secs, sr) { /* one plucked string */
  const N = Math.floor(sr * secs), y = new Float32Array(N), P = sr / (440 * 2 ** ((m - 69) / 12)) - .5, L = Math.floor(P), k = P - L; let l = 0, pk = 0, seed = 7 + m * 131; for (let i = 0; i < N; i++) { let r = 0; if (i < L) { seed = seed * 16807 % 2147483647; l = l * .5 + (seed / 1073741823 - 1) * .5; r = l; } const a = y[i - L] || 0, b = y[i - L - 1] || 0, c = y[i - L - 2] || 0; y[i] = r + .4985 * (a * (1 - k) + b * k + b * (1 - k) + c * k); pk = Math.max(pk, Math.abs(y[i])); }
  for (let i = 0; i < N; i++) y[i] *= Math.min(1, (N - i) / (sr * .04)) / pk; return y;
}
/* A riff with a known answer, to test the note finder on any device. */
const RIFF = [[0, 40], [.35, 52], [.7, 55], [1.05, 59], [1.4, 64], [1.75, 59], [2.1, 55], [2.45, 52], [2.8, 45], [3.15, 57], [3.5, 60], [3.85, 64], [4.2, 60], [4.55, 57], [4.9, 48], [4.9, 55], [4.9, 60], [4.9, 64], [5.9, 50], [5.9, 57], [5.9, 62], [5.9, 66], [6.9, 43], [6.9, 59], [6.9, 67], [7.9, 64], [8.1, 67], [8.3, 69], [8.5, 71], [8.7, 69], [8.9, 67], [9.1, 64]];
function riffAudio() { const o = new Float32Array(RATE * 11); for (const [t, m] of RIFF) { const p = pluck(m, 1.6, RATE), a = Math.floor(t * RATE + 4000); for (let i = 0; i < p.length && a + i < o.length; i++) o[a + i] += p[i] * .22; } return o; }
function grade(notes) { const left = RIFF.map(([t, m]) => [t + 4000 / RATE, m]); let hit = 0; for (const n of notes) { const i = left.findIndex(([t, m]) => m === n.m && Math.abs(t - n.t) < .06); if (i >= 0) { left.splice(i, 1); hit++; } } return { hit, of: RIFF.length, extra: notes.length - hit }; }
