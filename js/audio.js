'use strict';
// Увесь звук синтезується: жодних аудіофайлів.
const Sound = {
  ctx: null, muted: false, heat: 0, last: {},
  start() {
    if (this.ctx) return void this.ctx.resume();
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), out = this.out = c.createGain(), comp = c.createDynamicsCompressor(); out.gain.value = this.muted ? 0 : .5; out.connect(comp).connect(c.destination);
    const b = this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 3, c.sampleRate); for (const k of [0, 1]) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3; } const hall = this.hall = c.createConvolver(), hg = c.createGain(); hall.buffer = ir; hg.gain.value = .55; hall.connect(hg).connect(out);
    const w = c.createBufferSource(), wf = c.createBiquadFilter(), wg = c.createGain(); w.buffer = b; w.loop = true; wf.type = 'bandpass'; wf.frequency.value = 1900; wf.Q.value = .4; wg.gain.value = .035; w.connect(wf).connect(wg).connect(out); w.start(); // дощ
    this.next = c.currentTime + .2; this.step = 0; setInterval(() => this.music(), 200);
  },
  mute() { this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : .5; return this.muted; },
  tone(f, f2, dur, vol, type = 'sine', at = 0, attack = .004) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(f2, 20), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(this.out); if (dur > .3) g.connect(this.hall); o.start(t); o.stop(t + dur + .02);
  },
  noise(dur, vol, freq, type = 'lowpass') {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * .2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * .4); s.stop(t + dur);
  },
  play(n) {
    if (!this.ctx || this.muted) return; const t = this.ctx.currentTime; if (t - (this.last[n] || 0) < .045) return; this.last[n] = t;
    switch (n) {
      case 'shoot': this.tone(rand(420, 480), 120, .14, .07, 'triangle'); this.noise(.12, .07, 1500, 'bandpass'); break;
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
  // Похмурий ембієнт: гул, далекий хор у фригійському ладі, поодинокі дзвони; у бою вступають барабани
  voice(f, vol, at, dur) { const c = this.ctx, t = c.currentTime + at, g = c.createGain(), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(260, t); l.frequency.linearRampToValueAtTime(820, t + dur * .5); l.frequency.linearRampToValueAtTime(240, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * .4); g.gain.linearRampToValueAtTime(.0001, t + dur); for (const d of [-7, 0, 6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d + rand(-2, 2); o.connect(l); o.start(t); o.stop(t + dur + .05); } l.connect(g); g.connect(this.out); g.connect(this.hall); },
  music() {
    if (!this.ctx || this.muted) return; const c = this.ctx; if (this.next < c.currentTime) this.next = c.currentTime + .05;
    const hz = n => 73.42 * 2 ** (n / 12), roots = [0, 0, 1, -2, 0, 3, 1, 0], mode = [0, 1, 3, 5, 7, 8, 10];
    while (this.next < c.currentTime + .5) {
      const at = this.next - c.currentTime, s = this.step++, root = roots[(s >> 4) % 8], q = s % 16;
      if (q === 0) { this.voice(hz(root) / 2, .07, at, 7.5); this.voice(hz(root + 7), .022, at + .4, 6.8); this.voice(hz(root + pick([12, 15])), .016, at + 1.2, 5.5); }
      if (q === 8 && Math.random() < .55) this.voice(hz(pick(mode) + 12), .014, at, 3.6); if (!this.heat && q === 4 && Math.random() < .3) for (const [k, v] of [[1, .03], [2.76, .014], [5.4, .006]]) this.tone(hz(12) * k, hz(12) * k * .998, 4, v, 'sine', at);
      if (this.heat) { if ([0, 3, 6, 8, 11, 14].includes(q)) this.tone(q % 8 ? 88 : 66, 32, .45, q % 8 ? .16 : .3, 'sine', at); if (q % 4 === 2) this.voice(hz(root) / 2, .045, at, .5); }
      this.next += this.heat ? .23 : .42;
    }
  },
};
