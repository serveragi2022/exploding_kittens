// Audio engine – everything is synthesised with WebAudio (no audio files, nothing licensed).
// Buses: sfx + music -> master (compressor), with a shared room reverb.
let ctx = null, master, sfxBus, musicBus, verb;
let muted = false, musicOn = true;
if (typeof window !== "undefined") {
  muted = localStorage.getItem("ek_muted") === "1";
  musicOn = localStorage.getItem("ek_music") !== "0";
}

function ac() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    ctx = new A();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = muted ? 0 : 1; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
    verb = ctx.createConvolver(); verb.buffer = impulse(1.8);
    const vg = ctx.createGain(); vg.gain.value = 0.28; verb.connect(vg).connect(master);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
function impulse(sec) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  return b;
}
function out(node, bus, wet = 0) { node.connect(bus); if (wet) { const g = ctx.createGain(); g.gain.value = wet; node.connect(g).connect(verb); } }
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }

/* ---------- instruments ---------- */
function osc({ f, f2, type = "sine", t = 0, dur = 0.2, vol = 0.1, a = 0.005, bus, wet = 0.1, cutoff, q = 1 }) {
  const c = ac(); if (!c) return;
  const when = c.currentTime + Math.max(0, t);
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, when);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, when + dur);
  let n = o;
  if (cutoff) { const fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = cutoff; fl.Q.value = q; o.connect(fl); n = fl; }
  n.connect(g); env(g, when, a, vol, dur); out(g, bus || sfxBus, wet);
  o.start(when); o.stop(when + a + dur + 0.05);
}
function noise({ t = 0, dur = 0.2, vol = 0.2, type = "bandpass", f = 1200, f2, q = 1, bus, wet = 0, a = 0.003 }) {
  const c = ac(); if (!c) return;
  const when = c.currentTime + Math.max(0, t), n = Math.floor(c.sampleRate * (dur + a + 0.05));
  const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; fl.type = type; fl.frequency.setValueAtTime(f, when); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, when + dur);
  s.connect(fl).connect(g); env(g, when, a, vol, dur); out(g, bus || sfxBus, wet); s.start(when);
}
// marimba-ish mallet: sine + 4th harmonic, quick decay
function mallet(f, t, vol = 0.09, bus, dur = 0.35) { osc({ f, t, vol, dur, bus, wet: 0.18 }); osc({ f: f * 4, t, vol: vol * 0.18, dur: dur * 0.3, bus }); }
function pluck(f, t, vol = 0.08, bus) { osc({ f, t, vol, dur: 0.25, type: "triangle", cutoff: 2400, bus, wet: 0.12 }); }
// cartoon meow: sawtooth through two "vowel" filters with a pitch glide
function meow(t = 0, base = 620, vol = 0.12) {
  const c = ac(); if (!c) return;
  const when = c.currentTime + t, o = c.createOscillator(), g = c.createGain();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(base, when); o.frequency.linearRampToValueAtTime(base * 1.55, when + 0.16); o.frequency.exponentialRampToValueAtTime(base * 0.85, when + 0.5);
  const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f1.type = "bandpass"; f2.type = "bandpass";
  f1.frequency.setValueAtTime(700, when); f1.frequency.linearRampToValueAtTime(1100, when + 0.2); f1.Q.value = 5;
  f2.frequency.setValueAtTime(1800, when); f2.frequency.linearRampToValueAtTime(2600, when + 0.2); f2.Q.value = 7;
  o.connect(f1).connect(g); o.connect(f2).connect(g);
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vol, when + 0.05); g.gain.setValueAtTime(vol, when + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.55);
  out(g, sfxBus, 0.15); o.start(when); o.stop(when + 0.6);
}
const N = (m) => 440 * Math.pow(2, (m - 69) / 12); // midi -> Hz
const arp = (notes, step, fn = mallet, vol) => notes.forEach((m, i) => fn(N(m), i * step, vol));
const shimmer = (f, t) => osc({ f, t, dur: 0.5, vol: 0.05, wet: 0.6 });

/* ---------- sound effects ---------- */
export const sfx = {
  click: () => osc({ f: 900, dur: 0.05, type: "triangle", vol: 0.05 }),
  select: () => osc({ f: 1300, f2: 1700, dur: 0.06, vol: 0.05 }),
  draw: () => { noise({ dur: 0.12, f: 2500, f2: 5000, vol: 0.12 }); osc({ f: 380, f2: 620, dur: 0.12, type: "triangle", vol: 0.06, t: 0.04 }); },
  play: () => { noise({ dur: 0.1, f: 1800, f2: 600, vol: 0.14 }); osc({ f: 180, f2: 90, dur: 0.12, vol: 0.12, t: 0.06 }); },
  shuffle: () => { for (let i = 0; i < 14; i++) noise({ t: i * 0.045, dur: 0.035, f: 3000 + (i % 3) * 800, q: 2, vol: 0.12 }); noise({ t: 0.66, dur: 0.12, f: 900, vol: 0.18 }); },
  turn: () => arp([72, 76, 79, 84], 0.07, mallet, 0.1),
  nope: () => { osc({ f: 330, dur: 0.14, type: "square", vol: 0.06, cutoff: 1400 }); osc({ f: 247, dur: 0.3, type: "square", vol: 0.06, cutoff: 1200, t: 0.16 }); },
  boom: () => {
    music.duck(2500);
    noise({ dur: 1.4, f: 1800, f2: 80, type: "lowpass", vol: 0.5, wet: 0.3 });
    osc({ f: 140, f2: 30, dur: 1.2, type: "sawtooth", vol: 0.25, cutoff: 600 });
    osc({ f: 60, f2: 25, dur: 1.4, vol: 0.4 });
  },
  implode: () => { music.duck(2000); noise({ dur: 0.9, f: 200, f2: 6000, vol: 0.25, a: 0.6 }); osc({ f: 60, f2: 900, dur: 0.8, type: "sawtooth", vol: 0.08, a: 0.5, cutoff: 1500 }); osc({ f: 50, dur: 0.5, vol: 0.3, t: 0.85 }); },
  defuse: () => { noise({ dur: 0.05, f: 5000, vol: 0.2 }); noise({ t: 0.08, dur: 0.05, f: 4500, vol: 0.2 }); arp([67, 72, 76, 79, 84], 0.08, pluck, 0.09); },
  steal: () => arp([64, 63, 64, 67], 0.09, (f, t) => osc({ f, t, dur: 0.1, type: "triangle", vol: 0.08, cutoff: 1800 })),
  win: () => { music.duck(4000); arp([60, 64, 67, 72, 67, 72, 76, 79, 84], 0.11, mallet, 0.11); [60, 64, 67, 72].forEach((m) => osc({ f: N(m), t: 1.0, dur: 1.4, type: "triangle", vol: 0.05, wet: 0.4 })); },
  lose: () => arp([67, 66, 65, 60], 0.22, (f, t) => osc({ f, f2: f * 0.97, t, dur: 0.3, type: "triangle", vol: 0.08 })),
  alert: () => { osc({ f: 880, dur: 0.12, type: "square", vol: 0.06, cutoff: 2500 }); osc({ f: 660, dur: 0.12, type: "square", vol: 0.06, cutoff: 2500, t: 0.14 }); osc({ f: 880, dur: 0.2, type: "square", vol: 0.07, cutoff: 2500, t: 0.28 }); },
  tick: () => osc({ f: 1400, dur: 0.04, type: "square", vol: 0.04, cutoff: 3000 }),
  emote: () => osc({ f: 700, f2: 1100, dur: 0.08, vol: 0.06 }),
  error: () => osc({ f: 180, dur: 0.15, type: "square", vol: 0.04, cutoff: 900 }),
  meow: () => meow(0, 560 + Math.random() * 160),
  card: (type) => (CARD_SFX[type] || sfx.play)(),
};

const CARD_SFX = {
  attack: () => { noise({ dur: 0.25, f: 600, f2: 3000, vol: 0.2 }); osc({ f: 120, f2: 50, dur: 0.25, vol: 0.3, t: 0.2 }); },
  attack_2x: () => { CARD_SFX.attack(); setTimeout(CARD_SFX.attack, 220); },
  targeted_attack: () => { osc({ f: 1600, f2: 400, dur: 0.25, type: "triangle", vol: 0.06 }); osc({ f: 100, f2: 50, dur: 0.2, vol: 0.3, t: 0.25 }); },
  personal_attack: () => CARD_SFX.attack(),
  attack_of_the_dead: () => { osc({ f: 110, f2: 80, dur: 0.9, type: "sawtooth", vol: 0.08, cutoff: 500, a: 0.2 }); CARD_SFX.attack(); },
  skip: () => { noise({ dur: 0.3, f: 800, f2: 6000, vol: 0.15 }); osc({ f: 300, f2: 1200, dur: 0.25, type: "triangle", vol: 0.06 }); },
  super_skip: () => { noise({ dur: 0.7, f: 300, f2: 8000, vol: 0.2 }); osc({ f: 200, f2: 2000, dur: 0.6, type: "sawtooth", vol: 0.05, cutoff: 3000 }); },
  favor: () => { meow(0, 700); arp([79, 83], 0.12, mallet, 0.06); },
  shuffle: () => sfx.shuffle(),
  see_future: () => arp([84, 88, 91, 96, 91], 0.06, shimmer),
  see_future_5: () => arp([84, 88, 91, 96, 100, 96, 91], 0.05, shimmer),
  clairvoyance: () => arp([84, 88, 91, 96, 91], 0.06, shimmer),
  alter_future: () => { noise({ dur: 0.6, f: 2000, f2: 8000, vol: 0.08, wet: 0.5 }); arp([72, 79, 84, 91], 0.08, shimmer); },
  alter_future_5: () => CARD_SFX.alter_future(),
  share_future: () => { arp([84, 88, 91, 96, 91], 0.06, shimmer); osc({ f: 500, dur: 0.15, type: "square", vol: 0.03, cutoff: 1200, t: 0.4 }); },
  reveal_future: () => { osc({ f: 440, f2: 460, dur: 0.5, type: "sawtooth", vol: 0.06, cutoff: 1800 }); osc({ f: 554, dur: 0.5, type: "sawtooth", vol: 0.05, cutoff: 1800 }); },
  reverse: () => { noise({ dur: 0.4, f: 6000, f2: 400, vol: 0.12 }); osc({ f: 1200, f2: 250, dur: 0.4, type: "triangle", vol: 0.06 }); },
  draw_bottom: () => { osc({ f: 220, f2: 110, dur: 0.25, vol: 0.12 }); osc({ f: 330, f2: 150, dur: 0.2, type: "triangle", vol: 0.05, t: 0.05 }); },
  swap_top_bottom: () => { osc({ f: 300, f2: 900, dur: 0.2, type: "triangle", vol: 0.06 }); osc({ f: 900, f2: 300, dur: 0.2, type: "triangle", vol: 0.06, t: 0.2 }); },
  bury: () => { noise({ dur: 0.15, f: 400, vol: 0.25, type: "lowpass" }); noise({ t: 0.2, dur: 0.15, f: 350, vol: 0.25, type: "lowpass" }); osc({ f: 80, dur: 0.2, vol: 0.2, t: 0.38 }); },
  garbage_collection: () => { [0, 0.1, 0.17].forEach((t, i) => osc({ f: 700 + i * 260, t, dur: 0.25, type: "square", vol: 0.04, cutoff: 3500, q: 8 })); noise({ dur: 0.3, f: 3000, vol: 0.1, t: 0.05 }); },
  potluck: () => { for (let i = 0; i < 6; i++) osc({ f: 300 + Math.random() * 500, f2: 900, t: i * 0.08, dur: 0.06, vol: 0.06 }); },
  ill_take_that: () => osc({ f: 120, f2: 1800, dur: 0.4, type: "sawtooth", vol: 0.05, cutoff: 2500, q: 10 }),
  tower_of_power: () => arp([60, 67, 72, 76, 79], 0.1, (f, t) => osc({ f, t, dur: 0.35, type: "sawtooth", vol: 0.05, cutoff: 2200, wet: 0.3 })),
  feed_the_dead: () => { osc({ f: 150, f2: 90, dur: 0.6, type: "sawtooth", vol: 0.06, cutoff: 600 }); meow(0.4, 420, 0.08); },
  grave_robber: () => sfx.steal(),
  godcat: () => [60, 64, 67, 72, 76].forEach((m) => osc({ f: N(m), dur: 1.2, type: "triangle", vol: 0.04, a: 0.2, wet: 0.7 })),
  devilcat: () => [36, 42, 48].forEach((m) => osc({ f: N(m), dur: 1, type: "sawtooth", vol: 0.06, cutoff: 700, a: 0.1, wet: 0.4 })),
  raising_heck: () => { noise({ dur: 0.8, f: 400, f2: 3000, vol: 0.2 }); CARD_SFX.devilcat(); },
  armageddon: () => { noise({ dur: 1.6, f: 120, type: "lowpass", vol: 0.4, a: 0.3 }); osc({ f: 45, dur: 1.6, vol: 0.35, a: 0.3 }); },
  nope: () => sfx.nope(),
  // cat cards: each one meows a little differently
  tacocat: () => meow(0, 640),
  hairy_potato: () => meow(0, 480, 0.1),
  rainbow_cat: () => { meow(0, 760); arp([84, 88, 91], 0.06, mallet, 0.04); },
  cattermelon: () => meow(0, 700),
  beard_cat: () => meow(0, 420, 0.1),
  feral_cat: () => { meow(0, 520); noise({ dur: 0.3, f: 1500, vol: 0.1, t: 0.4 }); },
};

/* ---------- background music: an original, swingy "kitchen lounge" loop ---------- */
const BPM = 104, STEP = 60 / BPM / 4; // 16th notes
const CHORDS = [[53, 57, 60, 64], [50, 53, 57, 60], [55, 58, 62, 65], [48, 52, 55, 58]]; // Fmaj7 Dm7 Gm7 C7
const SCALE = [65, 67, 69, 70, 72, 74, 76, 77, 79];
let timer = null, step = 0, nextT = 0, intensity = 0, motif = makeMotif();

function makeMotif() {
  const hits = [0, 3, 6, 8, 10, 14].filter(() => Math.random() > 0.2);
  return hits.length ? hits : [0, 6, 10];
}
function scheduleStep(i, t) {
  const bar = Math.floor(i / 16) % 4, s = i % 16, ch = CHORDS[bar];
  const T = t - ctx.currentTime + (s % 2 ? STEP * 0.18 : 0); // swing the off-beats
  // drums
  if (s === 0 || s === 8 || (s === 10 && bar % 2)) osc({ f: 110, f2: 40, t: T, dur: 0.18, vol: 0.22, bus: musicBus, wet: 0 });
  if (s === 4 || s === 12) noise({ t: T, dur: 0.12, f: 1800, q: 0.8, vol: 0.12, bus: musicBus, wet: 0.1 });
  if (s % 2 === 0 || intensity > 0.5) noise({ t: T, dur: 0.03, type: "highpass", f: 7000, vol: s % 4 === 2 ? 0.06 : 0.035, bus: musicBus });
  // walking bass
  if (s % 4 === 0) osc({ f: N(ch[0] - 12 + [0, 7, 12, 10][s / 4]), t: T, dur: STEP * 3.2, type: "triangle", vol: 0.16, cutoff: 700, bus: musicBus, wet: 0 });
  // soft chord stabs
  if (s === 2 || s === 7 || s === 11) ch.forEach((m) => osc({ f: N(m), t: T, dur: STEP * 1.6, vol: 0.03, bus: musicBus, wet: 0.25 }));
  // mallet melody from chord tones
  if (motif.includes(s)) {
    const tones = SCALE.filter((m) => ch.some((c) => (m - c) % 12 === 0));
    mallet(N(tones[(s + bar * 3) % tones.length] + (Math.random() < 0.15 ? 2 : 0)), T, 0.07, musicBus);
  }
  // tension layer when the bomb is likely
  if (intensity > 0.35 && s % 4 === 3) osc({ f: N(ch[1] + 12), t: T, dur: STEP, type: "square", vol: 0.012 + intensity * 0.02, cutoff: 1600, bus: musicBus });
  if (s === 15 && bar === 3) motif = makeMotif();
}

export const music = {
  start() {
    const c = ac(); if (!c || timer || !musicOn) return;
    musicBus.gain.cancelScheduledValues(c.currentTime);
    musicBus.gain.setTargetAtTime(0.55, c.currentTime, 0.8);
    nextT = c.currentTime + 0.1;
    timer = setInterval(() => { while (nextT < ctx.currentTime + 0.15) { scheduleStep(step, nextT); step++; nextT += STEP; } }, 25);
  },
  stop() {
    if (!timer || !ctx) return;
    musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    clearInterval(timer); timer = null;
  },
  setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); },
  duck(ms = 1500) { // dip the music under big moments
    if (!ctx || !timer) return;
    musicBus.gain.setTargetAtTime(0.12, ctx.currentTime, 0.05);
    musicBus.gain.setTargetAtTime(0.55, ctx.currentTime + ms / 1000, 0.5);
  },
};

export function setMuted(v) { muted = v; if (sfxBus) sfxBus.gain.value = v ? 0 : 1; try { localStorage.setItem("ek_muted", v ? "1" : "0"); } catch {} }
export function isMuted() { return muted; }
export function setMusicOn(v) { musicOn = v; try { localStorage.setItem("ek_music", v ? "1" : "0"); } catch {} if (v) music.start(); else music.stop(); }
export function isMusicOn() { return musicOn; }
