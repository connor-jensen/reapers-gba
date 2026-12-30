// Loads the cartridge and runs it. The sound is the clock: the emulator stays a little ahead of it, and each picture waits until its own sound is heard.
const ROM = 'reapers.gba', BYTES = 28728320, AHEAD = .09;
const KEY = { A: 1, B: 2, SELECT: 4, START: 8, RIGHT: 16, LEFT: 32 };
const $ = id => document.getElementById(id), canvas = $('screen'), ctx = canvas.getContext('2d', { alpha: false });
let core, audio, node, held = 0, taps = 0, made = 0, played = 0, playedAt = 0, waiting = [], spare = [], hidden = false;
const stats = window.stats = { frames: 0, shown: 0, gaps: 0, busy: 0 };

const rom = (async () => {                                             // starts loading at once, so that the wait after the click is short
  const r = await fetch(ROM); if (!r.ok) throw Error('The cartridge did not load (' + r.status + ')');
  const all = new Uint8Array(BYTES), from = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await from.read(); if (done) break; all.set(value, n); n += value.length; $('bar').style.transform = `scaleX(${n / BYTES})`; }
  if (n !== BYTES) throw Error('The cartridge arrived incomplete');
  document.body.classList.add('loaded'); return all;
})();
rom.catch(fail);
function fail(e) { console.error(e); $('note').textContent = (e.message || 'Something went wrong') + '. Reload the page to try again.'; document.body.classList.remove('waiting'); document.body.classList.add('failed'); }

async function begin() {
  if (audio) return;
  audio = new AudioContext({ latencyHint: 'playback' }); audio.resume();         // must happen inside the click
  document.body.classList.add('waiting');
  try {
    const [data, c] = await Promise.all([rom, Core(), audio.audioWorklet.addModule('sound.js')]);
    const at = c._malloc(BYTES); c.HEAPU8.set(data, at);
    if (!c._start(at, BYTES, audio.sampleRate)) throw Error('The emulator did not start');
    core = c; window.core = c;
    node = new AudioWorkletNode(audio, 'out', { numberOfInputs: 0, outputChannelCount: [2] });
    node.port.onmessage = e => { played = e.data[0]; playedAt = performance.now(); if (e.data[1] && stats.frames > 60 && !hidden) stats.gaps++; pump(); };
    node.connect(audio.destination);
    document.body.classList.remove('waiting'); document.body.classList.add('on'); canvas.focus(); requestAnimationFrame(tick);
  } catch (e) { fail(e); }
}

function pump() {                                                        // the sound thread calls this some hundred times a second, also when the browser draws slowly
  const t0 = performance.now(), want = AHEAD * audio.sampleRate;
  for (let k = 0; k < 2 && made - played < want; k++) {
    const n = core._frame(held | taps); taps = 0; stats.frames++;
    const s = core._sound_at() >> 1; node.port.postMessage(core.HEAP16.slice(s, s + n * 2));
    const img = spare.pop() || ctx.createImageData(240, 160), p = core._pixels_at(); img.data.set(core.HEAPU8.subarray(p, p + 153600));
    waiting.push({ at: made, img }); made += n;
    if (waiting.length > 40) spare.push(waiting.shift().img);
    stats.busy += performance.now() - t0;
  }
}

function tick() {
  requestAnimationFrame(tick); stats.draws = (stats.draws || 0) + 1;
  const heard = played + ((performance.now() - playedAt) / 1000 - Math.min(audio.outputLatency || 0, .3)) * audio.sampleRate; let show;
  while (waiting.length && waiting[0].at <= heard) { if (show) spare.push(show); show = waiting.shift().img; }
  if (show) { ctx.putImageData(show, 0, 0); spare.push(show); stats.shown++; }
}

const keys = { Enter: 'START', ' ': 'START', Backspace: 'SELECT', Escape: 'SELECT', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT' };
addEventListener('keydown', e => {
  const k = keys[e.key]; if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ')) return;
  if (e.key === 'f' && core) return full();
  if (!k || !core) return; e.preventDefault(); if (!e.repeat) press(k);
});
function press(k) { taps |= KEY[k]; held |= KEY[k]; setTimeout(() => held &= ~KEY[k], 60); }          // a short press, long enough for the game to see it
function full() { const f = $('stage'); if (document.fullscreenElement) document.exitFullscreen(); else f.requestFullscreen?.().catch(() => {}); }
$('play').onclick = begin; canvas.onclick = () => core && press('START');
document.querySelectorAll('[data-key]').forEach(b => b.onclick = () => { if (core) press(b.dataset.key); });
if ($('stage').requestFullscreen) $('full').onclick = full; else $('full').remove();
document.addEventListener('visibilitychange', () => { if (!audio) return; hidden = document.hidden; hidden ? audio.suspend() : audio.resume(); });
