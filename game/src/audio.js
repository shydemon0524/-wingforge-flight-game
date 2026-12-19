// Synthesized WebAudio: engine hum tied to throttle, chimes, booms. No files.
let ctx = null, master = null, engineOsc = null, engineGain = null, muted = false;

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(master);
    engineOsc.start();
  } catch { ctx = null; }
}
export function setEngine(throttle, speed, on) {
  if (!ctx || !engineOsc) return;
  engineOsc.frequency.value = 48 + throttle * 95 + speed * 0.22;
  engineGain.gain.value = muted || !on ? 0 : 0.028 + throttle * 0.05;
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }
export const isMuted = () => muted;

function tone(freq, dur, type = 'sine', vol = 0.22, slide = 0) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = 0.3, freq = 800) {
  if (!ctx || muted) return;
  const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(master); src.start();
}
export const sfx = {
  ring: (combo) => { tone(660 + combo * 60, 0.18, 'sine', 0.25); tone(990 + combo * 60, 0.28, 'sine', 0.18); },
  bullseye: () => { [880, 1174, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.25), i * 70)); },
  miss: () => tone(220, 0.25, 'sine', 0.14, -90),
  lock: () => tone(1320, 0.09, 'square', 0.08),
  fire: () => { noise(0.35, 0.25, 2400); tone(300, 0.3, 'sawtooth', 0.1, 500); },
  boom: () => { noise(0.7, 0.45, 500); tone(70, 0.6, 'sine', 0.4, -40); },
  hit: () => { noise(0.2, 0.3, 900); tone(140, 0.2, 'square', 0.15, -60); },
  pickup: () => { tone(784, 0.12, 'triangle', 0.2); setTimeout(() => tone(1046, 0.18, 'triangle', 0.2), 80); },
  alarm: () => tone(980, 0.14, 'square', 0.07),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.25), i * 140)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.45, 'triangle', 0.22), i * 170)),
};
