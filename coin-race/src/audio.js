// Весь звук синтезируется, файлов нет.
export class Sound {
  constructor() { this.muted = false; try { this.muted = localStorage.getItem('di-mute') === '1'; } catch {} }
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      const c = this.ctx = new A();
      this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.7; this.out.connect(c.destination);
      this.eng = c.createGain(); this.eng.gain.value = 0;
      const f = this.filter = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320;
      this.o1 = c.createOscillator(); this.o1.type = 'sawtooth';
      this.o2 = c.createOscillator(); this.o2.type = 'triangle';
      this.o1.connect(f); this.o2.connect(f); f.connect(this.eng); this.eng.connect(this.out);
      this.o1.start(); this.o2.start();
    } catch { this.ctx = null; }
  }
  toggle() {
    this.muted = !this.muted;
    try { localStorage.setItem('di-mute', this.muted ? '1' : '0'); } catch {}
    if (this.out) this.out.gain.value = this.muted ? 0 : 0.7;
    return this.muted;
  }
  engine(k, on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, gear = (k * 4) % 1, hz = 52 + k * 40 + gear * 34;
    this.o1.frequency.setTargetAtTime(hz, t, 0.06); this.o2.frequency.setTargetAtTime(hz * 2.01, t, 0.06);
    this.filter.frequency.setTargetAtTime(260 + k * 520, t, 0.1);
    this.eng.gain.setTargetAtTime(on ? 0.075 : 0, t, 0.12);
  }
  tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  }
  coin(n) { const f = 880 * Math.pow(2, [0, 2, 4, 7, 9, 12][n % 6] / 12); this.tone(f, f, 0.09, 0.10, 'triangle'); this.tone(f * 1.5, f * 1.5, 0.16, 0.08, 'triangle', 0.05); }
  power() { [0, 4, 7, 12].forEach((s, i) => this.tone(523 * 2 ** (s / 12), 523 * 2 ** (s / 12), 0.2, 0.12, 'triangle', i * 0.06)); }
  beep(hi) { this.tone(hi ? 880 : 440, hi ? 880 : 440, hi ? 0.4 : 0.15, 0.16, 'square'); }
  crash() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, n = c.sampleRate * 0.4, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = 1400; g.gain.value = 0.5; s.buffer = b; s.connect(f); f.connect(g); g.connect(this.out); s.start();
    this.tone(150, 40, 0.35, 0.35);
  }
}
