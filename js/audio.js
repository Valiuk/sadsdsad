'use strict';
// Увесь звук синтезується: жодних аудіофайлів.
const Sound = {
  ctx: null, muted: false, heat: 0, last: {},
  start() {
    if (this.ctx) return void this.ctx.resume();
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), out = this.out = c.createGain(), comp = c.createDynamicsCompressor(); out.gain.value = this.muted ? 0 : .5; out.connect(comp).connect(c.destination);
    const b = this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = c.currentTime + .2; this.step = 0; setInterval(() => this.music(), 200);
  },
  mute() { this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : .5; return this.muted; },
  tone(f, f2, dur, vol, type = 'sine', at = 0, attack = .004) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(f2, 20), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + .02);
  },
  noise(dur, vol, freq, type = 'lowpass') {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * .2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * .4); s.stop(t + dur);
  },
  play(n) {
    if (!this.ctx || this.muted) return; const t = this.ctx.currentTime; if (t - (this.last[n] || 0) < .045) return; this.last[n] = t;
    switch (n) {
      case 'shoot': this.tone(rand(820, 920), 260, .09, .07, 'triangle'); break;
      case 'hit': this.noise(.05, .08, 3200, 'highpass'); break;
      case 'crit': this.tone(1500, 900, .1, .07, 'square'); break;
      case 'boom': this.noise(.5, .4, 900); this.tone(120, 38, .4, .3); break;
      case 'dash': this.noise(.25, .16, 2600, 'bandpass'); break;
      case 'star': this.tone(1200, 2000, .16, .05); break;
      case 'jump': this.tone(230, 430, .12, .07); break;
      case 'hurt': this.tone(190, 80, .22, .22, 'sawtooth'); break;
      case 'kill': this.tone(300, 70, .16, .1, 'triangle'); break;
      case 'item': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, .4, .09, 'triangle', i * .07)); break;
      case 'chest': this.noise(.15, .12, 700); this.tone(200, 420, .22, .12, 'triangle'); break;
      case 'no': this.tone(150, 110, .16, .13, 'square'); break;
      case 'level': [392, 587, 784].forEach((f, i) => this.tone(f, f, .5, .08, 'sine', i * .09)); break;
      case 'bell': [220, 440, 663, 1190].forEach((f, i) => this.tone(f, f * .995, 2.4 - i * .4, .15 / (i + 1))); break;
      case 'boss': this.tone(70, 42, 1.6, .4, 'sawtooth', 0, .2); this.noise(1.2, .2, 400); break;
      case 'over': [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * .98, .8, .12, 'triangle', i * .25)); break;
    }
  },
  // Імпровізований пустельний блюз: бас, тупіт і випадкові гітарні фрази в мінорній пентатоніці
  pluck(f, vol, at, dur = .7) { this.tone(f * 1.012, f, dur, vol, 'triangle', at); this.tone(f * 2.02, f * 2, dur * .45, vol * .35, 'sawtooth', at); },
  music() {
    if (!this.ctx || this.muted) return; const c = this.ctx; if (this.next < c.currentTime) this.next = c.currentTime + .05;
    const hz = n => 82.4 * 2 ** (n / 12), pent = [0, 3, 5, 6, 7, 10, 12, 15], roots = [0, 0, -2, 3];
    while (this.next < c.currentTime + .5) {
      const at = this.next - c.currentTime, s = this.step++, root = roots[(s >> 4) % 4], q = s % 16;
      if ([0, 3, 6, 10].includes(q)) this.pluck(hz(root + (q === 10 ? 7 : 0)) / 2, .17, at, .5);
      if (q % 8 === 0 || (this.heat && q % 4 === 0)) this.tone(95, 38, .16, .2, 'sine', at); if (q % 8 === 4) this.tone(210, 120, .07, .06, 'square', at);
      if ((s >> 4) % 2 && Math.random() < (this.heat ? .6 : .38)) { const f = hz(pick(pent) + 12); this.tone(f * .94, f, .1, .03, 'triangle', at); this.pluck(f, .055, at + .03); }
      if (this.heat && s % 2 === 0) this.tone(hz(root) / 2, hz(root) / 2, .11, .05, 'sawtooth', at);
      this.next += this.heat ? .125 : .18;
    }
  },
};
