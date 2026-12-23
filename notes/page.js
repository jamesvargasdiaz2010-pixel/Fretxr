/* The test page: runs the engine, times it, draws the result and reports back. */
{
const $ = q => document.querySelector(q), MAX = 60; let raw = null, notes = [], pcm = null, view = 'tab', rep = {}, isRiff = false, ac = null, playing = null, raf = 0, job = 0, coll = null, docId = null;
const opts = () => { const s = $('#sens').value / 100; return { sure: s < .5 ? .85 - s * .86 : .42 - (s - .5) * .6 }; };
const busy = (t, p, k) => { $('#busy').hidden = false; $('#bt').textContent = t; $('#bp').textContent = p; $('#bar').style.width = k * 100 + '%'; };
const secs = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';

async function run(file, here) {
  const me = ++job, live = () => me === job; stop(); isRiff = !file; $('#out').hidden = true; rep = { when: new Date().toISOString(), phone: navigator.userAgent, source: here ? 'recorded here' : file ? 'recording' : 'built-in riff' }; docId = 'r' + Date.now(); document.querySelectorAll('[data-r]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch (e) {}
  try {
    let t = clock(); if (file) { rep.file = `${(file.name.split('.').pop() || '?').toLowerCase()}, ${file.type || 'no type'}, ${(file.size / 1e6).toFixed(1)} MB`; busy('Opening your file', 'Getting the sound out.', .04); const r = await openFile(file, MAX); if (!live()) return; pcm = r.pcm; rep.opened = r.log.join('; '); rep.length = secs(r.full * 1000) + (r.full > MAX ? `, used the first ${MAX}` : ''); } else { pcm = riffAudio(); rep.length = '11 s'; }
    rep.openTime = secs(clock() - t); if (!model) { busy('Getting the note finder ready', 'Only the first time.', .08); await new Promise(r => setTimeout(r, 30)); t = clock(); rep.runsOn = await loadModel(); rep.loadTime = secs(clock() - t); } else rep.runsOn = Vendor.tf.getBackend();
    t = clock(); const go = () => listen(pcm, k => busy('Listening for notes', `${Math.round(k * 100)}%. Keep this page open.`, .1 + k * .9), live); try { raw = await go(); } catch (e) { if (e.message === 'stopped' || Vendor.tf.getBackend() === 'cpu') throw e; rep.graphicsError = String(e.message || e).slice(0, 160); await loadModel('cpu'); rep.runsOn = 'cpu after graphics failed'; t = clock(); raw = await go(); }
    const ms = clock() - t; rep.listenTime = `${secs(ms)} for ${secs(pcm.length / RATE * 1000)} of sound`; rep.speed = `${(pcm.length / RATE * 1000 / ms).toFixed(1)}x real time`; $('#busy').hidden = true; $('#out').hidden = false; draw(true); report(); $('#out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { if (e.message !== 'stopped' && live()) { rep.error = String(e.message || e).slice(0, 200); if (e.log) rep.opened = e.log.join('; '); busy('That didn’t work', `${rep.error}. ${e.log ? 'Try a different file. ' : ''}Take a screenshot of this.`, 0); $('#bp').textContent += e.log ? ' (' + rep.opened + ')' : ''; report(); } } finally { try { lock?.release(); } catch (e) {} }
}

/* ---------- drawing ---------- */
const PX = 96, X = t => 46 + t * PX;
function draw(fresh) {
  const tight = $('#hand').value === 'tight', sp = $('#spot').value, got = pickNotes(raw, opts()), cost = { ...(tight ? TIGHT : TW), ...(sp === 'auto' ? {} : { comf: +sp, low: 1.2 }) }; notes = makeTab(tight ? dropStrays(got) : got, { W: cost }); const T = pcm.length / RATE, W = Math.ceil(X(T) + 40), sc = $('#sc'), keep = sc.scrollLeft; let h = '', H;
  if (view === 'tab') { H = 196; const y = s => 32 + (5 - s) * 27; for (let s = 0; s < 6; s++) h += `<path class="st" d="M36 ${y(s)}H${W}"/><text x="12" y="${y(s) + 5}">${'EADGBe'[s]}</text>`; for (const n of notes) { const w = String(n.f).length * 9 + 8; h += `<rect class="bgd" x="${X(n.t) - w / 2}" y="${y(n.s) - 11}" width="${w}" height="22"/><text x="${X(n.t)}" y="${y(n.s) + 5}" text-anchor="middle">${n.f}</text>`; } }
  else { const lo = Math.min(48, ...notes.map(n => n.m)) - 2, hi = Math.max(64, ...notes.map(n => n.m)) + 2, r = Math.max(9, Math.min(15, 260 / (hi - lo))); H = (hi - lo + 1) * r + 34; const y = m => 10 + (hi - m) * r; for (let m = lo; m <= hi; m++) if (m % 12 === 0) h += `<path class="st" d="M36 ${y(m) + r}H${W}"/><text class="sm" x="8" y="${y(m) + r - 1}">${noteName(m)}</text>`; for (const n of notes) h += `<rect class="n" x="${X(n.t)}" y="${y(n.m)}" width="${Math.max(5, n.d * PX - 2)}" height="${r - 1.5}" rx="3"/>`; }
  for (let t = 0; t <= T; t += 2) h += `<text class="sm" x="${X(t)}" y="${H - 6}" text-anchor="middle">${t}s</text>`; sc.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${notes.length} notes found">${h}<path class="cur" id="cur" d="M0 6V${H - 24}" transform="translate(-9 0)"/></svg>`; sc.scrollLeft = fresh ? 0 : keep;
  $('#sum').textContent = `${notes.length} note${notes.length === 1 ? '' : 's'} found`; rep.notes = notes.length; if (isRiff) { const g = grade(notes); rep.score = `${g.hit} of ${g.of} right, ${g.extra} extra`; } else delete rep.score;
}
const LBL = { source: 'Tested', file: 'File', length: 'Length', opened: 'Opening', openTime: 'Time to open', loadTime: 'Time to get ready', runsOn: 'Runs on', listenTime: 'Finding notes', speed: 'Speed', graphicsError: 'Graphics problem', notes: 'Notes', score: 'Score', rating: 'You said', error: 'Problem' };
let pend = 0; function report() { $('#rep').replaceChildren(...Object.keys(LBL).filter(k => rep[k] != null).flatMap(k => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = LBL[k]; b.textContent = rep[k]; return [a, b]; })); clearTimeout(pend); pend = setTimeout(async () => { if (!coll) return; try { await coll.doc(docId).set(JSON.parse(JSON.stringify({ ...rep, noteList: notes.slice(0, 150).map(n => `${n.t.toFixed(2)} ${noteName(n.m)} ${n.s}/${n.f}`).join(', ') }))); $('#sv').textContent = 'Saved, so Claude can read these numbers. Your recording was not saved.'; } catch (e) {} }, 700); }

/* ---------- playback ---------- */
function stop() { cancelAnimationFrame(raf); if (playing) { playing.n.forEach(s => { try { s.stop(); } catch (e) {} }); playing = null; } $('#pn').setAttribute('aria-pressed', 'false'); $('#po').setAttribute('aria-pressed', 'false'); $('#pn').textContent = 'Play the notes'; $('#po').textContent = 'Play the original'; }
function play(kind) {
  const was = playing?.kind; stop(); if (was === kind) return; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); const T = pcm.length / RATE; let from = Math.max(0, ($('#sc').scrollLeft) / PX); if (from > T - .5) from = 0; const t0 = ac.currentTime + .12, n = [], out = ac.createDynamicsCompressor(); out.connect(ac.destination); const cache = {};
  const add = (d, r, at, off, g) => { const b = ac.createBuffer(1, d.length, r), s = ac.createBufferSource(), v = ac.createGain(); b.getChannelData(0).set(d); s.buffer = b; v.gain.value = g; s.connect(v).connect(out); s.start(at, off); n.push(s); };
  if (kind === 'o') add(pcm, RATE, t0, from, 1); else for (const q of notes) if (q.t >= from - .02) add(cache[q.m] ||= pluck(q.m, 1.3, RATE), RATE, t0 + Math.max(0, q.t - from), 0, .2 + .35 * Math.min(1, q.a));
  playing = { kind, n }; const b = $(kind === 'o' ? '#po' : '#pn'); b.setAttribute('aria-pressed', 'true'); b.textContent = 'Stop';
  const f = () => { const t = from + ac.currentTime - t0, sc = $('#sc'); if (t > T) return stop(); $('#cur')?.setAttribute('transform', `translate(${X(Math.max(from, t))} 0)`); const w = sc.clientWidth; if (X(t) - sc.scrollLeft > w * .6) sc.scrollLeft = X(t) - w * .6; raf = requestAnimationFrame(f); }; f();
}
/* ---------- record right here ---------- */
let mic = null; window.busyNow = () => !!(mic || pcm || !$('#busy').hidden);
const tip = t => $('#tag').textContent = t;
function shutMic() { const m = mic; mic = null; if (!m) return; cancelAnimationFrame(m.raf); m.st.getTracks().forEach(t => t.stop()); m.ac.close().catch(() => {}); m.lock?.release?.().catch?.(() => {}); $('#live').hidden = true; $('#start').hidden = false; }
async function record() {
  if (mic || $('#rec').disabled) return; stop(); job++; $('#busy').hidden = true; if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return tip('Recording doesn’t work in this browser. Try Safari, or pick a file.'); $('#rec').disabled = true;
  try {
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
    const A = new (window.AudioContext || window.webkitAudioContext)(); A.resume(); let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { if (e.name !== 'OverconstrainedError') { A.close(); throw e; } st = await navigator.mediaDevices.getUserMedia({ audio: true }); } A.resume();
    const mr = new MediaRecorder(st, { audioBitsPerSecond: 192000 }), ch = [], an = A.createAnalyser(), buf = new Float32Array(1024), lv = [], m = mic = { st, ac: A, mr, keep: false }; an.fftSize = 1024; A.createMediaStreamSource(st).connect(an);
    mr.ondataavailable = e => e.data.size && ch.push(e.data); mr.onstop = () => { const keep = m.keep; shutMic(); if (keep && ch.length) { const type = (mr.mimeType || 'audio/mp4').split(';')[0]; run(new File(ch, 'recording.' + (/webm/.test(type) ? 'webm' : 'm4a'), { type }), true); } }; st.getAudioTracks()[0].onended = () => finish(true);
    mr.start(1000); const t0 = performance.now(); let peak = 0, last = 0; $('#start').hidden = true; $('#live').hidden = false; tip('Recording'); $('#hint').textContent = 'Play whenever you’re ready';
    try { m.lock = await navigator.wakeLock?.request('screen'); } catch (e) {}
    const f = () => { if (mic !== m) return; m.raf = requestAnimationFrame(f); const s = (performance.now() - t0) / 1000; an.getFloatTimeDomainData(buf); let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v)); peak = Math.max(peak, pk); if (s - last > .05) { last = s; lv.push(pk); }
      $('#clk').textContent = `0:${String(Math.min(MAX, Math.floor(s))).padStart(2, '0')}`; $('#hint').textContent = s > MAX - 10 ? `${Math.max(0, Math.ceil(MAX - s))} seconds left` : pk > .98 ? 'Too loud. Move the phone back a bit' : s > 4 && peak < .02 ? 'Very quiet. Move the phone closer' : s < 4 ? 'Play whenever you’re ready' : 'Sounds good';
      const c = $('#lv'), r = Math.min(3, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight, g = c.getContext('2d'); c.width = W * r; c.height = H * r; g.scale(r, r); g.fillStyle = '#24130a'; const a = lv.slice(-Math.floor(W / 6)); a.forEach((v, i) => { const h = Math.max(3, Math.min(1, Math.sqrt(v)) * H); g.fillRect(W - (a.length - i) * 6, (H - h) / 2, 3.5, h); }); if (s >= MAX) finish(true); }; f();
  } catch (e) { shutMic(); tip(e.name === 'NotAllowedError' ? 'The mic is blocked. Allow it for this site in your browser settings, then try again.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'Recording didn’t start. Try again, or pick a file.'); } finally { $('#rec').disabled = false; }
}
function finish(keep) { const m = mic; if (!m || m.mr.state === 'inactive') return; m.keep = keep; tip(keep ? 'Got it' : 'Thrown away. Try again whenever you like.'); m.mr.stop(); }
$('#rec').onclick = record; $('#end').onclick = () => finish(true); $('#toss').onclick = () => finish(false); document.addEventListener('visibilitychange', () => { if (document.hidden) finish(true); });

$('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f); }; $('#riff').onclick = () => run(null); $('#pn').onclick = () => play('n'); $('#po').onclick = () => play('o');
for (const [b, v] of [['#vt', 'tab'], ['#vp', 'piano']]) $(b).onclick = () => { stop(); view = v; $('#vt').setAttribute('aria-pressed', v === 'tab'); $('#vp').setAttribute('aria-pressed', v === 'piano'); draw(); };
try { const h = JSON.parse(localStorage.getItem('notes-hand')); if (h) { $('#hand').value = h[0]; $('#spot').value = h[1]; } } catch (e) {}
$('#hand').onchange = $('#spot').onchange = () => { stop(); try { localStorage.setItem('notes-hand', JSON.stringify([$('#hand').value, $('#spot').value])); } catch (e) {} draw(); report(); };
$('#sens').oninput = () => { stop(); draw(); report(); };
document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { document.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b)); rep.rating = b.dataset.r; report(); });
$('#cp').onclick = async e => { try { await navigator.clipboard.writeText(Object.keys(LBL).filter(k => rep[k] != null).map(k => LBL[k] + ': ' + rep[k]).join('\n')); e.target.textContent = 'Copied'; } catch (x) { e.target.textContent = 'Couldn’t copy. Take a screenshot'; } setTimeout(() => e.target.textContent = 'Copy results', 1800); };
(async () => { try { const db = await window.claude?.use?.('db'), u = await window.claude?.use?.('user'), id = db && u && await u.id(); if (id) { coll = db.collection('data/users/' + id); if (rep.when) report(); } } catch (e) {} })();
}
