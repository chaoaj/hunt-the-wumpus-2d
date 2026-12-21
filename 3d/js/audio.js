// All sound is made on the spot with the Web Audio API. There are no audio files.
export class Sound {
  constructor() { this.volume = 0.7; this.ctx = null; this.next = 0; }
  // Browsers only allow sound after a click or key press, so this is called from the Start button.
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC(); this.out = c.createGain(); this.out.gain.value = this.volume; const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, noise = this.noise = c.createBuffer(1, len, c.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.5; this.verb.connect(vg); vg.connect(this.out);
    this.wind = this.loop('bandpass', 420, 0.6, 0.05); this.cave = this.loop('lowpass', 160, 1, 0); this.next = c.currentTime + 2.5;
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
  fall() { this.hiss(600, 2.6, 0.25, 'bandpass', 200, 0.8); this.tone(400, 60, 2.4, 0.08, 'sine', 0.8); }
  hurt() { this.tone(200, 80, 0.3, 0.3, 'square', 0.2); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.piano(f, 0.2, i * 0.16)); [262, 392].forEach(f => this.piano(f, 0.18, 0.8)); }
  lose() { [392, 349, 311, 233].forEach((f, i) => this.piano(f, 0.16, i * 0.32)); }
  piano(f, vol, at = 0) { [[1, 1, 2.6], [2, 0.35, 1.6], [3.01, 0.14, 1], [4.02, 0.06, 0.6]].forEach(([m, v, l]) => this.tone(f * m, f * m * 0.999, l, vol * v, 'sine', 0.9, at)); }
  // Wind that follows your height and speed, and a few piano notes now and then, never the same twice.
  update(high, indoors, danger) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.wind.g.setTargetAtTime((0.035 + high * 0.13) * (1 - indoors * 0.85) * (0.8 + 0.4 * Math.sin(t * 0.4)), t, 0.4); this.wind.f.setTargetAtTime(380 + high * 420 + Math.sin(t * 0.23) * 120, t, 0.5); this.cave.g.setTargetAtTime(indoors * 0.14, t, 0.6);
    if (t > this.next) {
      const scale = danger ? [110, 130.8, 146.8, 155.6, 220] : [220, 246.9, 293.7, 329.6, 440, 493.9, 587.3, 659.3, 880], n = danger ? 2 : 1 + Math.floor(Math.random() * 4); let i = Math.floor(Math.random() * scale.length);
      for (let k = 0; k < n; k++) { this.piano(scale[i], 0.05 + Math.random() * 0.035, k * (0.22 + Math.random() * 0.3)); i = Math.max(0, Math.min(scale.length - 1, i + Math.floor(Math.random() * 5) - 2)); }
      this.next = t + (danger ? 1.6 : 4 + Math.random() * 7);
    }
  }
}
