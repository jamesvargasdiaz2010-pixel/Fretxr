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
/* Turns the raw guess into clean notes. on: how sure it must be that a note starts. */
function pickNotes({ frames, onsets }, { on = .65, hold = .3, min = 7, lo = 40, hi = 88, guess = false } = {}) {
  let v = Vendor.noteFramesToTime(Vendor.outputToNotesPoly(frames, onsets, on, hold, min, guess, null, null, false)).map(n => ({ t: n.startTimeSeconds, d: n.durationSeconds, m: n.pitchMidi, a: n.amplitude })).filter(n => n.m >= lo && n.m <= hi).sort((a, b) => a.t - b.t || a.m - b.m);
  /* a note an octave, a twelfth or two octaves above a louder one that starts with it is usually an overtone */
  v = v.filter(n => !v.some(q => q !== n && [12, 19, 24, 28].includes(n.m - q.m) && Math.abs(n.t - q.t) < .05 && n.a < q.a * .72));
  /* a string that is still ringing can look freshly picked when another one is hit: join it unless it got clearly louder */
  const out = []; for (const n of v) { const p = out.findLast(q => q.m === n.m); if (p && n.t - (p.t + p.d) < .06 && n.a < p.a * .72) p.d = n.t + n.d - p.t; else out.push({ ...n }); } return out;
}

/* ---------- 3. choose strings and frets ---------- */
const STD = [40, 45, 50, 55, 59, 64];
function shapes(ms, tune, capo) { /* every way to finger these notes at once */
  const out = [], go = (i, used, fr) => { if (i === ms.length) { const f = fr.map(x => x[1]).filter(Boolean), lo = f.length ? Math.min(...f) : 0, hi = f.length ? Math.max(...f) : 0; if (hi - lo > (lo > 11 ? 5 : 4)) return; if (f.filter(x => x > lo).length > 3) return; const ss = fr.map(x => x[0]).sort((a, b) => a - b), skip = ss.slice(1).reduce((s, x, k) => s + x - ss[k] - 1, 0), av = f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0;
      out.push({ fr: fr.slice(), pos: f.length ? lo : null, str: ss.reduce((a, b) => a + b, 0) / ss.length, c: .3 * Math.max(0, av - 5) + (hi - lo) ** 2 / 4 + .5 * skip - .4 * fr.filter(x => !x[1]).length + (hi > 15 ? 2 : 0) }); return; }
    for (let s = 0; s < tune.length; s++) { const f = ms[i] - tune[s] - capo; if (!(used >> s & 1) && f >= 0 && f <= 20 - capo) { fr.push([s, f]); go(i + 1, used | 1 << s, fr); fr.pop(); } } };
  go(0, 0, []); return out.sort((a, b) => a.c - b.c).slice(0, 64);
}
function makeTab(notes, { tune = STD, capo = 0 } = {}) {
  const sl = []; for (const n of notes) { const L = sl[sl.length - 1]; if (L && n.t - L.t < .035 && !L.n.some(q => q.m === n.m)) L.n.push(n); else sl.push({ t: n.t, n: [n] }); }
  const T = []; for (const s of sl) { s.n.sort((a, b) => b.a - a.a); s.n.length = Math.min(6, s.n.length); let c; while (s.n.length && !(c = shapes(s.n.map(x => x.m), tune, capo)).length) s.n.pop(); if (s.n.length) T.push({ ...s, c }); }
  let prev = null; for (const s of T) { const gap = prev ? s.t - prev.t : 9; for (const b of s.c) { if (!prev) { b.v = b.c; b.p = -1; b.at = b.pos ?? 0; continue; } b.v = Infinity; prev.c.forEach((a, i) => { const at = b.pos ?? a.at, mv = Math.abs(at - a.at), re = gap < .25 && b.fr.some((x, k) => { const j = prev.n.findIndex(q => q.m === s.n[k].m); return j >= 0 && a.fr[j][0] !== x[0]; }), v = a.v + b.c + (mv > 4 ? mv + 3 : mv) * (gap > 1.2 ? .4 : 1) + .3 * Math.abs(b.str - a.str) + (re ? 1.5 : 0); if (v < b.v) { b.v = v; b.p = i; b.at = at; } }); } prev = s; }
  if (T.length) { let i = T[T.length - 1].c.reduce((b, x, k, l) => x.v < l[b].v ? k : b, 0); for (let k = T.length - 1; k >= 0; k--) { const b = T[k].c[i]; T[k].n.forEach((n, j) => { n.s = b.fr[j][0]; n.f = b.fr[j][1]; }); i = b.p; } }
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
