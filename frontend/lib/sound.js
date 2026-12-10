// Tiny synthesised sound effects (WebAudio) – zero asset downloads.
let ctx = null;
let muted = false;
if (typeof window !== "undefined") muted = localStorage.getItem("ek_muted") === "1";

function ac() {
  if (typeof window === "undefined") return null;
  if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
function tone(freq, dur, type = "sine", vol = 0.07, delay = 0, slideTo) {
  const c = ac(); if (!c || muted) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.15) {
  const c = ac(); if (!c || muted) return;
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); const g = c.createGain(); g.gain.value = vol;
  s.buffer = buf; s.connect(g).connect(c.destination); s.start();
}
export const sfx = {
  click: () => tone(520, 0.06, "triangle", 0.05),
  shuffle: () => { for (let i = 0; i < 8; i++) tone(900 + (i % 2) * 200, 0.03, "square", 0.025, i * 0.06); },
  play: () => { tone(440, 0.09, "triangle"); tone(660, 0.1, "triangle", 0.06, 0.07); },
  draw: () => tone(300, 0.1, "sine", 0.06, 0, 500),
  turn: () => { tone(660, 0.12, "sine", 0.06); tone(880, 0.16, "sine", 0.06, 0.1); },
  nope: () => { tone(220, 0.25, "sawtooth", 0.06, 0, 110); },
  boom: () => { noise(0.7, 0.25); tone(120, 0.6, "sawtooth", 0.12, 0, 40); },
  defuse: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, "triangle", 0.07, i * 0.08)); },
  win: () => { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, "triangle", 0.08, i * 0.12)); },
  error: () => tone(160, 0.15, "square", 0.04),
};
export function setMuted(v) { muted = v; try { localStorage.setItem("ek_muted", v ? "1" : "0"); } catch {} }
export function isMuted() { return muted; }
