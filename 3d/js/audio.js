// All sound is made on the spot with the Web Audio API. There are no audio files.

// The main theme: 12 measures of 4/4, then round again. Notes are MIDI numbers (69 is the A at 440 Hz).
// Each measure has a chord, low to high, and a tune of [beat, note, loudness]. The last four leave room for the valley.
const BEAT = 60 / 76, BAR = BEAT * 4, hz = n => 440 * 2 ** ((n - 69) / 12);
const THEME = [
  [[45, 52, 59, 60], [[0, 76, 1], [2, 74, .7], [3, 72, .8]]], [[41, 48, 57, 64], [[0, 69, .9], [2.5, 71, .5]]],
  [[48, 55, 62, 64], [[1, 72, .7], [2, 74, .8], [3, 76, .9]]], [[43, 50, 59, 64], [[0, 74, 1], [3, 71, .6]]],
  [[45, 52, 60, 64], [[0, 72, .8], [1.5, 76, .8], [2, 81, 1]]], [[40, 47, 55, 62], [[0, 79, .9], [2.5, 76, .7]]],
  [[41, 48, 57, 60], [[1, 76, .7], [2, 72, .7], [3, 74, .8]]], [[40, 47, 57, 59], [[0, 71, .9]]],
  [[45, 52, 59, 60], []], [[43, 50, 59, 62], [[2, 74, .5], [3, 71, .5]]], [[41, 48, 57, 64], []], [[40, 47, 57, 59], [[2, 64, .5], [3, 71, .5]]],
];
export class Sound {
  constructor() { this.volume = 0.7; this.ctx = null; this.next = 0; this.bar = 0; this.since = {}; }
  // Browsers only allow sound after a click or key press, so this is called from the Start button.
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC(); this.out = c.createGain(); this.out.gain.value = this.volume; const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, noise = this.noise = c.createBuffer(1, len, c.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.5; this.verb.connect(vg); vg.connect(this.out);
    this.wind = this.loop('bandpass', 420, 0.6, 0.05); this.cave = this.loop('lowpass', 160, 1, 0); this.next = c.currentTime + 1.5;
    // A pit breathes: a low rush of air, and a hollow note like wind across the neck of a bottle.
    this.pit = this.loop('bandpass', 260, 1.1, 0); this.moan = this.loop('bandpass', 392, 26, 0); this.dank = this.loop('lowpass', 95, 2, 0);
  }
  loop(type, f, q, g) { const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), gn = c.createGain(); s.buffer = this.noise; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gn.gain.value = g; s.connect(fl); fl.connect(gn); gn.connect(this.out); s.start(); return { f: fl.frequency, g: gn.gain }; }
  setVolume(v) { this.volume = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  tone(f0, f1, len, vol, type = 'sine', wet = 0, at = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.verb); } o.start(t); o.stop(t + len + 0.02);
  }
  hiss(f, len, vol, type = 'bandpass', f1 = f, wet = 0, at = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; fl.type = type; fl.Q.value = 1.2; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.03, len / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(fl); fl.connect(g); g.connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.verb); } s.start(t, Math.random()); s.stop(t + len + 0.02);
  }
  step(run, stone) { this.hiss(stone ? 1500 : 900, 0.09, 0.05 + run * 0.04, 'bandpass', stone ? 700 : 400, stone ? 0.6 : 0); }
  draw() { this.hiss(500, 0.5, 0.035, 'bandpass', 1300); this.tone(130, 210, 0.45, 0.02, 'triangle'); }
  shoot(p) { this.tone(260, 90, 0.16, 0.2 * p, 'triangle'); this.hiss(3200, 0.28, 0.13 * p, 'bandpass', 900); }
  thunk() { this.tone(180, 70, 0.12, 0.25, 'triangle'); this.hiss(1800, 0.05, 0.12); }
  lock() { this.tone(660, 990, 0.09, 0.06, 'triangle'); }
  pick() { this.tone(784, 784, 0.14, 0.08, 'triangle', 0.4); this.tone(1175, 1175, 0.2, 0.08, 'triangle', 0.4, 0.08); }
  land(v) { this.tone(110, 45, 0.18, Math.min(0.3, v * 0.03)); this.hiss(500, 0.12, 0.08, 'lowpass'); }
  jump() { this.hiss(700, 0.13, 0.05); }
  sail(on) { this.hiss(on ? 500 : 1000, 0.3, 0.12, 'bandpass', on ? 1400 : 300); }
  explore() { [392, 587, 784, 988].forEach((f, i) => this.piano(f, 0.13, i * 0.13)); }
  smell() { this.tone(98, 92, 1.6, 0.12, 'sawtooth', 0.8); }
  rustle() { for (let i = 0; i < 9; i++) this.hiss(2600 + Math.random() * 1500, 0.06, 0.05, 'bandpass', 1800, 0.7, i * 0.085); }
  cold() { this.hiss(300, 2.2, 0.16, 'bandpass', 900, 0.8); }
  bats() { for (let i = 0; i < 22; i++) { this.hiss(1800 + Math.random() * 2000, 0.07, 0.09, 'bandpass', 1200, 0.3, i * 0.06); if (i % 3 === 0) this.tone(4200 + Math.random() * 1500, 3000, 0.05, 0.025, 'sine', 0.3, i * 0.07); } }
  roar(far = 0) { const k = 1 - far * 0.65; this.tone(120, 42, 1.7, 0.42 * k, 'sawtooth', 0.9); this.tone(74, 38, 1.9, 0.4 * k, 'square', 0.9); this.hiss(500, 1.6, 0.35 * k, 'lowpass', 130, 0.9); }
  stomp(near) { this.tone(62, 30, 0.26, 0.42 * near); this.hiss(180, 0.2, 0.25 * near, 'lowpass'); }
  fall() { this.hiss(500, 5.4, 0.30, 'bandpass', 1300, 0.8); this.tone(400, 48, 5.2, 0.08, 'sine', 0.8); for (let i = 0; i < 9; i++) this.hiss(900 - i * 60, 0.12, 0.13 * (1 - i * 0.09), 'lowpass', 300, 0.9, 0.7 + i * 0.42 + Math.random() * 0.2); }      // rushing air, and rocks knocking off the walls
  hurt() { this.tone(200, 80, 0.3, 0.3, 'square', 0.2); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.piano(f, 0.2, i * 0.16)); [262, 392].forEach(f => this.piano(f, 0.18, 0.8)); }
  lose() { [392, 349, 311, 233].forEach((f, i) => this.piano(f, 0.16, i * 0.32)); }
  piano(f, vol, at = 0) { [[1, 1, 2.6], [2, 0.35, 1.6], [3.01, 0.14, 1], [4.02, 0.06, 0.6]].forEach(([m, v, l]) => this.tone(f * m, f * m * 0.999, l, vol * v, 'sine', 0.9, at)); }
  // A reedy low voice for the wumpus: two buzzing notes a hair apart, muffled as if from the back of a cave.
  reed(f0, f1, len, vol, at) {
    const c = this.ctx, t = c.currentTime + at, fl = c.createBiquadFilter(), g = c.createGain(), w = c.createGain(); fl.type = 'lowpass'; fl.Q.value = 3; fl.frequency.setValueAtTime(260, t); fl.frequency.linearRampToValueAtTime(720, t + len * 0.3); fl.frequency.linearRampToValueAtTime(140, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.09, len * 0.3)); g.gain.setValueAtTime(vol, t + len * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + len); fl.connect(g); g.connect(this.out); w.gain.value = 0.9; g.connect(w); w.connect(this.verb);
    for (const k of [0.994, 1.007]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * k, t); o.frequency.exponentialRampToValueAtTime(f1 * k, t + len); o.connect(fl); o.start(t); o.stop(t + len + 0.02); }
  }
  // A quick, dry pluck that can sit to the left or right, for the bats.
  pluck(f, vol, pan, at) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), w = c.createGain(); if (p.pan) p.pan.value = pan; o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.03, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17); o.connect(g); g.connect(p); p.connect(this.out); w.gain.value = 0.55; p.connect(w); w.connect(this.verb); o.start(t); o.stop(t + 0.2);
  }
  // One measure of the theme, plus a cue for anything lurking one trail away. at: seconds until the measure starts.
  measure(at, senses, danger) {
    const beat = b => at + b * BEAT + Math.random() * 0.018, n = this.bar++;
    if (danger) { [33, 33, 34, 33, 33, 36, 34, 33].forEach((m, i) => this.reed(hz(m), hz(m) * 0.99, 0.32, i % 4 ? 0.05 : 0.085, at + i * BEAT / 2)); if (n % 2) this.piano(hz(63), 0.05, beat(2)); return; }
    const [chord, tune] = THEME[n % THEME.length]; chord.forEach((m, i) => this.piano(hz(m), i ? 0.017 : 0.030, beat(i * 0.5))); tune.forEach(([b, m, v]) => this.piano(hz(m), 0.050 * v, beat(b)));
    // Each cue starts in the first measure after you sense the danger, then keeps its own count.
    const due = (k, every) => { if (!senses.includes(k)) { delete this.since[k]; return false; } return (n - (this.since[k] ??= n)) % every === 0; };
    if (due('wumpus', 3)) [[1, 40, 39, .55], [1.5, 39, 39, .3], [1.75, 38, 38, .3], [2, 34, 33, 1.5]].forEach(([b, a, z, l]) => this.reed(hz(a), hz(z), l * BEAT + 0.12, 0.075, at + b * BEAT));      // a slithering run down to a sour low note
    if (due('bat', 4)) [88, 89, 88, 84, 87, 88, 83, 84, 81, 82, 81, 0, 88, 89, 93].forEach((m, i) => { if (m) this.pluck(hz(m), 0.042 * (0.7 + 0.3 * (i % 2)), Math.sin(i * 1.1) * 0.8, at + (2 + i * 0.125) * BEAT); });      // a fluttering figure that darts from side to side
  }
  // high: how far up you are. senses: what is one trail away from the cave you are in or beside, if you have found that out.
  update(high, indoors, danger, senses = []) {
    if (!this.ctx) return; const t = this.ctx.currentTime, pit = senses.includes('pit') ? 1 : 0, foul = senses.includes('wumpus') && !danger ? 1 : 0, breath = 0.5 + 0.5 * Math.sin(t * 0.62) * Math.sin(t * 0.23 + 1);
    this.wind.g.setTargetAtTime((0.035 + high * 0.13) * (1 - indoors * 0.85) * (0.8 + 0.4 * Math.sin(t * 0.4)), t, 0.4); this.wind.f.setTargetAtTime(380 + high * 420 + Math.sin(t * 0.23) * 120, t, 0.5); this.cave.g.setTargetAtTime(indoors * 0.14, t, 0.6);
    this.pit.g.setTargetAtTime(pit * (0.10 + 0.16 * breath), t, 0.7); this.pit.f.setTargetAtTime(210 + 190 * breath, t, 0.6); this.moan.g.setTargetAtTime(pit * (0.10 + 0.42 * breath * breath), t, 0.8); this.moan.f.setTargetAtTime(330 + 75 * breath, t, 0.9); this.dank.g.setTargetAtTime(foul * 0.16, t, 1.5);
    if (this.next < t) this.next = t + 0.1;                      // after a pause, pick up at the next measure
    while (this.next < t + 0.3) { this.measure(this.next - t, senses, danger); this.next += BAR; }
  }
}
