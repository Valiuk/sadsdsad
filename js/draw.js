'use strict';
// Мальовані персонажі: чорнильний контур, що «дихає», гумові кінцівки, пласкі акварельні тіні.
// Координати: поле 200×200, ноги стоять на y = 190.

const INK = '#2b1a16';
class Pen {
  constructor(ctx, seed) { this.c = ctx; this.r = rng(seed); ctx.lineJoin = ctx.lineCap = 'round'; }
  j(a) { return (this.r() - .5) * a; }
  path(pts, closed = true, jit = 1.1) {
    const c = this.c, p = pts.map(([x, y]) => [x + this.j(jit), y + this.j(jit)]), n = p.length; c.beginPath();
    if (closed) { c.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2); for (let i = 0; i < n; i++) { const b = p[(i + 1) % n]; c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + b[0]) / 2, (p[i][1] + b[1]) / 2); } c.closePath(); }
    else { c.moveTo(...p[0]); for (let i = 1; i < n - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); c.lineTo(...p[n - 1]); }
  }
  // Заливка + тінь справа знизу + контур
  paint(fill, lw = 4, shade = 7) {
    const c = this.c; c.fillStyle = fill; c.fill();
    if (shade) { c.save(); c.clip(); c.strokeStyle = 'rgba(70,25,50,.24)'; c.lineWidth = shade * 2; c.translate(-1, -2); c.setLineDash([]); c.stroke(); c.strokeStyle = fill; c.lineWidth = shade * 2.4; c.translate(-shade * .9, -shade * .9); c.stroke(); c.restore(); }
    if (lw) { c.strokeStyle = INK; c.lineWidth = lw + this.j(.7); c.stroke(); }
  }
  shape(pts, fill, lw, shade) { this.path(pts); this.paint(fill, lw, shade); }
  // Гострокутна фігура
  poly(pts, fill, lw = 4, shade = 5) { const c = this.c; c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x + this.j(1), y + this.j(1))); c.closePath(); this.paint(fill, lw, shade); }
  ell(x, y, rx, ry, fill, rot = 0, lw = 4, shade = Math.min(rx, ry) * .28) {
    const p = [], n = 12, k = 1.035; for (let i = 0; i < n; i++) { const a = i / n * TAU, u = Math.cos(a) * rx * k, v = Math.sin(a) * ry * k; p.push([x + u * Math.cos(rot) - v * Math.sin(rot), y + u * Math.sin(rot) + v * Math.cos(rot)]); }
    this.path(p, true, Math.min(1.1, rx * .12)); this.paint(fill, lw, shade);
  }
  hose(x1, y1, x2, y2, bend, w, fill, lw = 3.6) {
    const c = this.c, mx = (x1 + x2) / 2 - (y2 - y1) * bend + this.j(1), my = (y1 + y2) / 2 + (x2 - x1) * bend + this.j(1);
    for (const [s, k] of [[INK, w + lw * 2], [fill, w]]) { c.strokeStyle = s; c.lineWidth = k; c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(mx, my, x2, y2); c.stroke(); }
  }
  line(pts, w = 3, color = INK) { this.path(pts, false, .8); this.c.strokeStyle = color; this.c.lineWidth = w; this.c.stroke(); }
  // Око з вирізаним клинцем
  eye(x, y, rx, ry, dx = 0, dy = 0, white = '#fff6e0') {
    this.ell(x, y, rx, ry, white, 0, 3, 0); const c = this.c, r = Math.min(rx, ry) * .62; c.fillStyle = INK; c.beginPath(); const X = x + dx * rx * .35, Y = y + dy * ry * .35; c.moveTo(X, Y); c.ellipse(X, Y, r, r * 1.35, 0, -.35, TAU - 1.15); c.closePath(); c.fill();
  }
  grin(x, y, w, h, teeth = 5, open = 0) {
    const c = this.c; c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x, y + h * .5 - open, x + w, y); c.quadraticCurveTo(x + w * .7, y + h * 1.5 + open, x, y + h * 1.5 + open); c.quadraticCurveTo(x - w * .7, y + h * 1.5 + open, x - w, y); c.closePath();
    c.fillStyle = open ? '#7a1f2c' : '#fff6e0'; c.fill(); c.save(); c.clip();
    if (open) { c.fillStyle = '#fff6e0'; for (let i = 0; i < teeth; i++) { const X = x - w + (i + .5) * w * 2 / teeth; c.beginPath(); c.moveTo(X - w / teeth, y - 4); c.lineTo(X, y + h * .75); c.lineTo(X + w / teeth, y - 4); c.fill(); } c.fillStyle = '#e8705e'; c.beginPath(); c.ellipse(x, y + h * 1.6 + open, w * .55, h * .6, 0, 0, TAU); c.fill(); }
    else { c.strokeStyle = INK; c.lineWidth = 2; for (let i = 1; i < teeth; i++) { const X = x - w + i * w * 2 / teeth; c.beginPath(); c.moveTo(X, y - 5); c.lineTo(X, y + h * 2); c.stroke(); } }
    c.restore(); c.strokeStyle = INK; c.lineWidth = 3.5; c.stroke();
  }
  boot(x, y, dir, fill) { this.shape([[x - 8 * dir, y - 9], [x + 3 * dir, y - 10], [x + 15 * dir, y - 5], [x + 16 * dir, y + 2], [x - 9 * dir, y + 2]], fill, 3.6, 3); }
  brow(x, y, w, tilt) { this.line([[x - w, y - tilt], [x + w, y + tilt]], 6); }
}

/* ---------- Ліхтарник ---------- */
function drawHero(c, o) {
  const p = new Pen(c, o.seed), run = o.move, a = o.phase, bob = run ? -Math.abs(Math.sin(a)) * 7 : Math.sin(o.t * 3) * 1.5, X = 100, back = o.back, dir = o.dir || 1;
  c.save(); c.translate(X, 190); c.rotate(o.lean * .16); if (o.air) c.scale(.93, 1.08); else if (o.squash) c.scale(1 + o.squash * .22, 1 - o.squash * .22); c.translate(-X, -190);
  const hipY = 146 + bob, coat = '#2f7f86', scarf = '#ef6a4c', dark = '#4a2f3c';
  const scarfWave = k => Math.sin(o.t * 9 + k) * (run ? 7 : 3), sx = back ? 1 : -1;
  const drawScarf = () => { for (const q of [0, 1]) p.shape([[96, 88 + bob], [104 + q * 5, 86 + bob], [118 * 1 + q * 7, 104 + bob + scarfWave(q)], [122 + q * 15 + (run ? 10 : 0), 122 + bob + scarfWave(q + 1)], [112 + q * 14 + (run ? 10 : 0), 128 + bob + scarfWave(q + 1)], [103, 108 + bob + scarfWave(q)]], q ? '#cf4c3c' : scarf, 3.4, 3); };
  if (!back) drawScarf();
  // Ноги
  for (const s of [-1, 1]) {
    const f = a + (s > 0 ? Math.PI : 0), lift = o.air ? 10 + s * 5 : run ? Math.max(0, Math.sin(f)) * 20 : 0, fx = X + s * 11 + (run ? Math.cos(f) * 13 * dir : 0);
    p.hose(X + s * 9, hipY, fx, 180 - lift, .12 * s, 7, dark); p.boot(fx, 188 - lift, run ? dir : s, '#8a4a34');
  }
  const swing = run ? Math.sin(a) * 14 : 0;
  const tip = o.shoot ? [152, 74 + bob] : [150, 122 + bob - swing * .5];
  const hand = o.shoot ? [138, 88 + bob] : [139, 118 + bob - swing * .4];
  const pole = () => {
    if (o.shoot) { p.hose(118, 104 + bob, ...tip, 0, 5, '#b97a45', 3); }
    else p.hose(hand[0] - 8, hand[1] + 42, hand[0] + 9, hand[1] - 58, .02, 5, '#b97a45', 3);
    const [x, y] = o.shoot ? tip : [hand[0] + 10, hand[1] - 62];
    p.line([[x - 6, y + 4], [x + 5, y + 5], [x + 10, y - 5], [x + 2, y - 10]], 5); star(c, x + 2, y - 3, o.shoot > .5 ? 17 : 7, '#ffd65c', p);
  };
  const armR = () => { p.hose(121, 101 + bob, hand[0], hand[1], o.shoot ? -.25 : .28, 9, coat); p.ell(hand[0], hand[1], 8, 7.5, '#fff3dc', 0, 3.4, 2); };
  const armL = () => { const h = o.dash ? [52, 88 + bob] : [60 - (run ? 4 : 0), 124 + bob + swing]; p.hose(79, 101 + bob, h[0], h[1], -.28, 9, coat); p.ell(h[0], h[1], 8, 7.5, '#fff3dc', 0, 3.4, 2); };
  armL(); if (back) { pole(); armR(); }
  // Пальто
  const flare = run ? Math.sin(a * 2) * 4 : 0;
  p.shape([[82, 88 + bob], [100, 84 + bob], [118, 88 + bob], [124, 116 + bob], [132 + flare, 152 + bob], [116, 158 + bob], [100, 153 + bob], [84, 158 + bob], [68 - flare, 152 + bob], [76, 116 + bob]], coat, 4.4, 9);
  if (back) { p.line([[100, 120 + bob], [101, 136 + bob], [100, 153 + bob]], 3.2); p.line([[84, 120 + bob], [100, 123 + bob], [116, 120 + bob]], 3.2); for (const x of [91, 109]) p.ell(x, 122 + bob, 3, 3, '#ffd65c', 0, 2.4, 0); }
  else { p.line([[100, 98 + bob], [98, 126 + bob], [100, 153 + bob]], 3); for (const y of [108, 122, 136]) p.ell(106, y + bob, 3.2, 3.2, '#ffd65c', 0, 2.4, 0); p.shape([[72, 126 + bob], [86, 126 + bob], [87, 142 + bob], [72, 143 + bob]], '#8a4a34', 3.4, 3); }
  p.shape([[78, 86 + bob], [100, 82 + bob], [122, 86 + bob], [121, 96 + bob], [100, 99 + bob], [79, 96 + bob]], scarf, 3.8, 3);
  if (back) drawScarf();
  // Ліхтар-голова: скло, полум’я-обличчя, дашок
  const hy = 56 + bob * 1.3 + (o.hurt ? p.j(6) : 0), g = c.createRadialGradient(100, hy, 5, 100, hy, 52); g.addColorStop(0, 'rgba(255,225,130,.55)'); g.addColorStop(1, 'rgba(255,225,130,0)'); c.fillStyle = g; c.fillRect(45, hy - 55, 110, 110);
  p.shape([[82, hy - 22], [100, hy - 24], [118, hy - 22], [125, hy], [119, hy + 23], [100, hy + 26], [81, hy + 23], [75, hy]], '#fff1c4', 4.2, 0);
  const fl = Math.sin(o.t * 11) * 2; p.shape([[100 + fl, hy - 20], [109, hy - 6], [114, hy + 8], [107, hy + 20], [93, hy + 20], [86, hy + 8], [92, hy - 5]], '#ffb43c', 2.6, 0);
  if (back) p.shape([[100 - fl, hy - 8], [105, hy + 4], [105, hy + 15], [95, hy + 15], [95, hy + 4]], '#ffe58a', 0, 0);
  else { for (const s of [-1, 1]) o.blink ? p.line([[100 + s * 7 - 4, hy + 3], [100 + s * 7 + 4, hy + 3]], 3) : p.eye(100 + s * 7, hy + 2, 5.2, 8, dir * .6, 0); if (o.hurt) p.ell(100, hy + 16, 4, 4, '#7a1f2c', 0, 2.4, 0); else p.line([[92, hy + 13], [100, hy + 18], [108, hy + 12]], 2.8); }
  for (const x of [80, 120]) p.line([[x, hy - 20], [x + (x > 100 ? 4 : -4), hy], [x, hy + 21]], 4.6);
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4; c.beginPath(); c.moveTo(85, hy - 12); c.quadraticCurveTo(82, hy - 4, 83, hy + 5); c.stroke();
  p.shape([[80, hy + 21], [120, hy + 21], [123, hy + 29], [77, hy + 29]], dark, 3.6, 0);
  p.shape([[70, hy - 19], [100, hy - 23], [130, hy - 19], [120, hy - 32], [108, hy - 41], [92, hy - 41], [80, hy - 32]], dark, 4, 0); p.line([[80, hy - 27], [92, hy - 35]], 3, '#8f6a78');
  c.strokeStyle = INK; c.lineWidth = 4.4; c.beginPath(); c.arc(100, hy - 47, 7, 0, TAU); c.stroke();
  if (!back) { pole(); armR(); }
  c.restore();
}
function star(c, x, y, r, fill, p) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - PI2, k = (i % 2 ? .48 : 1) * r + (p ? p.j(1.5) : 0); c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }

/* ---------- Вороги: f — фаза циклу 0..1, atk — кадр атаки ---------- */
const feet = (p, f, w, y, col, bootCol) => { for (const s of [-1, 1]) { const a = f * TAU + (s > 0 ? Math.PI : 0), l = Math.max(0, Math.sin(a)) * 13, x = 100 + s * w + Math.cos(a) * 5; p.hose(100 + s * w * .7, y, x, 180 - l, .15 * s, 7, col); p.boot(x, 188 - l, s, bootCol); } };
const DRAW = {
  beetle(p, f, atk) {
    const b = Math.sin(f * TAU * 2) * 4 + (atk ? -8 : 0); feet(p, f, 26, 150, '#4a2f55', '#c9563f');
    for (const s of [-1, 1]) { p.hose(100 + s * 40, 115 + b, 100 + s * (atk ? 78 : 66), (atk ? 70 : 138) + b + s * Math.sin(f * TAU) * 8, s * -.3, 8, '#4a2f55'); p.ell(100 + s * (atk ? 78 : 66), (atk ? 68 : 142) + b + s * Math.sin(f * TAU) * 8, 11, 10, '#fff3dc', 0, 3.6, 3); }
    p.ell(100, 112 + b, 54, 50, '#7f5aa0'); p.line([[100, 62 + b], [101, 72 + b], [100, 80 + b]], 4);
    for (const [x, y, r] of [[66, 88, 8], [134, 88, 8], [58, 112, 5], [142, 112, 5]]) p.ell(x, y + b, r, r, '#5b3d7c', 0, 0, 0);
    p.ell(100, 126 + b, 38, 32, '#e9c48f', 0, 3.6);
    for (const s of [-1, 1]) { p.eye(100 + s * 15, 108 + b, 12, 17, 0, .4); p.brow(100 + s * 16, 88 + b, 11, s * -5); p.line([[100 + s * 14, 66 + b], [100 + s * 24, 46 + b], [100 + s * 36, 48 + b]], 4); }
    p.grin(100, 130 + b, 25, 12, 6, atk ? 8 : 0); p.poly([[88, 128 + b], [94, 128 + b], [91, 140 + b]], '#fff6e0', 2.4, 0);
  },
  moth(p, f, atk) {
    const w = .55 + .45 * Math.sin(f * TAU), b = Math.sin(f * TAU) * -5;
    for (const s of [-1, 1]) { const q = (x, y) => [100 + s * (14 + x * (.45 + w * .55)), 98 + b + y - x * (w - .5) * .7]; p.shape([q(0, 6), q(22, 10), q(46, 26), q(40, 54), q(14, 46)], '#8f7a9c', 4, 6); p.shape([q(0, -8), q(30, -48), q(70, -46), q(74, -12), q(40, 16), q(4, 12)], '#b9a2b6', 4.2, 7); p.ell(...q(48, -20), 11 * (.5 + w * .5), 12, '#f0c36a', 0, 3.4, 2); p.ell(...q(48, -20), 4.5, 6, INK, 0, 0, 0); }
    p.shape([[86, 108 + b], [114, 108 + b], [112, 140 + b], [100, 158 + b], [88, 140 + b]], '#8f6f7a', 4); for (const y of [122, 134]) p.line([[88, y + b], [100, y + 4 + b], [112, y + b]], 3);
    const fur = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, r = i % 2 ? 26 : 35; fur.push([100 + Math.cos(a) * r, 96 + b + Math.sin(a) * r * .95]); } p.shape(fur, '#f0e2cc', 4, 6);
    for (const s of [-1, 1]) { p.eye(100 + s * 11, 92 + b, 10, 14, 0, .3); p.brow(100 + s * 12, 75 + b, 9, s * -4); p.line([[100 + s * 8, 66 + b], [100 + s * 14, 44 + b], [100 + s * 32, 34 + b]], 4); for (const k of [0, 1, 2]) p.line([[100 + s * (12 + k * 6), 52 - k * 6 + b], [100 + s * (22 + k * 6), 54 - k * 6 + b]], 2.6); }
    if (atk) p.ell(100, 113 + b, 9, 10, '#7a1f2c', 0, 3.4, 0); else p.line([[90, 110 + b], [100, 115 + b], [110, 109 + b]], 3.2);
  },
  snail(p, f, atk) {
    const s = Math.sin(f * TAU), sq = atk ? 10 : 0;
    p.shape([[28, 176], [44, 160], [100, 154], [156, 160], [176 + s * 5, 178], [150, 190], [60, 190], [24 - s * 4, 188]], '#6fae9c', 4.4, 7);
    p.shape([[92, 40 + sq], [138, 38 + sq], [134, 72 + sq], [98, 74 + sq]], '#5a4650', 4.4, 6); p.ell(115, 40 + sq, 25, 9, '#7d6470', 0, 4, 0); p.ell(115, 40 + sq, 16, 5, atk ? '#ffb43c' : INK, 0, 0, 0);
    p.ell(116, 116 + sq * .5, 50, 48 - sq * .4, '#d9685a'); p.line([[116, 114], [126, 108], [130, 120], [114, 130], [98, 116], [110, 94], [138, 98], [146, 126]].map(([x, y]) => [x, y + sq * .5]), 5);
    p.shape([[34, 168], [36, 122], [46, 104], [66, 104], [76, 122], [76, 166]], '#8cc7ae', 4.2, 6);
    for (const k of [-1, 1]) { p.hose(56 + k * 10, 108, 56 + k * 17 + s * 4, 74 - k * s * 3, k * .1, 6, '#8cc7ae'); p.eye(56 + k * 17 + s * 4, 68 - k * s * 3, 12, 14, .2, .3); }
    p.ell(42, 130, 5, 4, '#ef9a84', 0, 0, 0); p.ell(70, 130, 5, 4, '#ef9a84', 0, 0, 0); if (atk) p.ell(56, 140, 9, 9, '#7a1f2c', 0, 3.4, 0); else p.line([[44, 140], [54, 134], [68, 142]], 3.6);
  },
  stag(p, f, atk) {
    const b = Math.sin(f * TAU * 2) * 3; feet(p, f, 24, 150, '#27445a', '#5a3a35');
    for (const s of [-1, 1]) {
      p.shape([[100 + s * 14, 58 + b], [100 + s * 40, 48 + b], [100 + s * 56, 22 + b], [100 + s * 42, 4 + b], [100 + s * 44, 24 + b], [100 + s * 30, 36 + b], [100 + s * 10, 44 + b]], '#c98a50', 4.2, 4); p.shape([[100 + s * 44, 40 + b], [100 + s * 66, 34 + b], [100 + s * 74, 18 + b], [100 + s * 76, 36 + b], [100 + s * 56, 50 + b]], '#c98a50', 3.8, 3);
      const hx = 100 + s * (atk ? 70 : 72), hy = (atk ? 52 : 142) + b + Math.sin(f * TAU) * s * 7; p.hose(100 + s * 46, 96 + b, hx, hy, s * -.35, 15, '#3f7a8c', 4); p.ell(hx, hy, 18, 16, '#fff3dc', 0, 4, 4); for (const k of [-6, 0, 6]) p.line([[hx + k, hy + 2], [hx + k, hy + 11]], 2.6);
    }
    p.shape([[52, 92 + b], [72, 66 + b], [128, 66 + b], [148, 92 + b], [136, 146 + b], [100, 160 + b], [64, 146 + b]], '#3f7a8c', 4.6, 9);
    p.shape([[80, 116 + b], [100, 112 + b], [120, 116 + b], [116, 148 + b], [84, 148 + b]], '#e3b980', 3.6, 4); p.line([[100, 114 + b], [100, 148 + b]], 3);
    p.ell(100, 74 + b, 32, 28, '#4f94a2'); for (const s of [-1, 1]) { p.eye(100 + s * 12, 68 + b, 9, 11, 0, .3, '#ffe9a0'); p.brow(100 + s * 13, 55 + b, 12, s * -6); }
    p.grin(100, 82 + b, 21, 9, 6, atk ? 6 : 0);
  },
  queen(p, f, atk) {
    const w = .5 + .5 * Math.sin(f * TAU), b = Math.sin(f * TAU) * -3;
    for (const s of [-1, 1]) {
      const q = (x, y) => [100 + s * (10 + x * (.6 + w * .4)), 96 + b + y - x * (w - .5) * .35];
      p.shape([q(0, 14), q(30, 20), q(62, 46), q(48, 78), q(28, 66), q(20, 82), q(6, 50)], '#a83f5c', 3.4, 6); p.shape([q(0, -6), q(28, -62), q(66, -84), q(88, -60), q(82, -14), q(50, 20), q(6, 16)], '#e2795f', 3.6, 8);
      p.shape([q(14, -8), q(36, -48), q(62, -62), q(72, -44), q(62, -14), q(40, 6)], '#f3b36b', 2.6, 0); p.ell(...q(52, -34), 13, 15, '#fff0c8', 0, 3, 0); p.eye(...q(52, -34), 8, 10, 0, .3); for (const k of [0, 1, 2]) p.ell(...q(70 - k * 7, -64 + k * 28), 3.4, 3.4, '#fff0c8', 0, 0, 0);
    }
    p.shape([[88, 100 + b], [112, 100 + b], [122, 136 + b], [108, 172 + b], [100, 188 + b], [92, 172 + b], [78, 136 + b]], '#6f2f55', 3.6, 7); for (const y of [128, 144, 160]) p.line([[84 + (y - 128) * .2, y + b], [100, y + 5 + b], [116 - (y - 128) * .2, y + b]], 3, '#f3b36b');
    const fur = []; for (let i = 0; i < 22; i++) { const a = i / 22 * TAU, r = i % 2 ? 24 : 33; fur.push([100 + Math.cos(a) * r * 1.15, 102 + b + Math.sin(a) * r * .62]); } p.shape(fur, '#fff3dc', 3.4, 4);
    p.ell(100, 76 + b, 23, 25, '#f6dfc6', 0, 3.6); for (const s of [-1, 1]) { p.eye(100 + s * 9, 72 + b, 7.5, 11, 0, .2); for (const k of [0, 1, 2]) p.line([[100 + s * (12 + k * 2), 62 + k * 4 + b], [100 + s * (18 + k * 3), 56 + k * 5 + b]], 2.4); p.ell(100 + s * 15, 84 + b, 4, 3, '#ef8f7c', 0, 0, 0); p.line([[100 + s * 8, 50 + b], [100 + s * 20, 26 + b], [100 + s * 42, 20 + b], [100 + s * 42, 30 + b]], 3.2); const hx = 100 + s * (atk ? 48 : 34), hy = (atk ? 74 : 128) + b; p.hose(100 + s * 22, 106 + b, hx, hy, s * -.35, 6, '#6f2f55', 3); p.ell(hx, hy, 6, 6, '#fff3dc', 0, 3, 2); }
    if (atk) p.ell(100, 91 + b, 7, 7, '#7a1f2c', 0, 3, 0); else p.shape([[93, 89 + b], [97, 87 + b], [100, 89 + b], [103, 87 + b], [107, 89 + b], [100, 95 + b]], '#cf3f4c', 2.4, 0);
    p.poly([[82, 55 + b], [79, 32 + b], [90, 43 + b], [100, 26 + b], [110, 43 + b], [121, 32 + b], [118, 55 + b]], '#ffd65c', 3.6, 3); p.ell(100, 47 + b, 4, 5, '#ef6a4c', 0, 2.4, 0);
  },
  elder(p, f, atk) {
    const b = Math.sin(f * TAU * 2) * 2; feet(p, f, 22, 152, '#5a3040', '#4a2f2c');
    for (const s of [-1, 1]) {
      p.shape([[100 + s * 12, 62 + b], [100 + s * 38, 52 + b], [100 + s * 62, 28 + b], [100 + s * 58, 4 + b], [100 + s * 46, 24 + b], [100 + s * 28, 38 + b], [100 + s * 8, 46 + b]], '#ead2a4', 3.6, 4); p.shape([[100 + s * 48, 42 + b], [100 + s * 74, 40 + b], [100 + s * 86, 18 + b], [100 + s * 84, 44 + b], [100 + s * 58, 54 + b]], '#ead2a4', 3.4, 3); p.shape([[100 + s * 30, 40 + b], [100 + s * 32, 18 + b], [100 + s * 22, 10 + b], [100 + s * 22, 40 + b]], '#ead2a4', 3.2, 2);
      const hx = 100 + s * 72, hy = (atk ? 66 : 134) + b + (atk ? 0 : Math.sin(f * TAU) * s * 4); if (s > 0) p.hose(hx + 2, 188 - (atk ? 70 : 0), hx + 2, hy - 18, .04, 7, '#8a5a3c', 3.4); p.hose(100 + s * 42, 98 + b, hx, hy, s * -.3, 13, '#96483f', 3.6); p.ell(hx, hy, 13, 12, '#fff3dc', 0, 3.4, 3);
    }
    p.shape([[50, 98 + b], [66, 68 + b], [134, 68 + b], [150, 98 + b], [142, 146 + b], [100, 164 + b], [58, 146 + b]], '#96483f', 4, 10); p.shape([[50, 86 + b], [62, 68 + b], [82, 64 + b], [78, 78 + b], [66, 80 + b], [60, 92 + b]], '#8fa85a', 3, 3); p.shape([[150, 86 + b], [138, 68 + b], [120, 65 + b], [124, 80 + b], [138, 80 + b]], '#8fa85a', 3, 3);
    for (const [x, y, r] of [[60, 66, 9], [72, 60, 6], [142, 66, 8]]) { p.hose(x, y + b, x, y - r + b, 0, 4, '#fff0d8', 2.4); p.shape([[x - r, y - r + b], [x - r * .6, y - r * 2 + b], [x + r * .6, y - r * 2 + b], [x + r, y - r + b]], '#ef6a4c', 2.8, 0); }
    p.ell(100, 78 + b, 30, 26, '#b55f4c', 0, 3.8); for (const s of [-1, 1]) { p.eye(100 + s * 11, 72 + b, 8, 9, 0, .4, '#ffe9a0'); p.shape([[100 + s * 3, 64 + b], [100 + s * 12, 55 + b], [100 + s * 27, 58 + b], [100 + s * 24, 67 + b], [100 + s * 12, 64 + b]], '#fff3dc', 3, 2); }
    if (atk) p.ell(100, 98 + b, 11, 10, '#7a1f2c', 0, 3.4, 0);
    p.shape([[74, 90 + b], [90, 84 + b], [100, 89 + b], [110, 84 + b], [126, 90 + b], [128, 112 + b], [116, 128 + b], [109, 122 + b], [100, 144 + b], [90, 123 + b], [83, 127 + b], [72, 110 + b]].map(([x, y]) => [x, y + (atk ? 14 : 0)]), '#fff3dc', 3.6, 5); p.ell(100, 86 + b, 8, 6, '#d9685a', 0, 3, 2);
  },
  snuffer(p, f, atk) {
    const s0 = Math.sin(f * TAU), b = s0 * 3, c = p.c;
    for (const k of [0, 1, 2]) p.ell(100 + Math.sin(f * TAU + k * 2) * 8, 10 - k * 1 + k * 4, 5 + k * 2, 4 + k, '#8d8496', 0, 2.6, 0);
    for (const s of [-1, 1]) {
      const hx = 100 + s * (atk ? 80 : 60), hy = (atk ? 52 : 146) + b * s; p.hose(100 + s * 22, 92 + b, hx, hy, s * (atk ? .3 : -.3), 8, '#3f3450', 3.4); p.ell(hx, hy, 9, 9, '#fff3dc', 0, 3.2, 3);
      for (const k of [-1, 0, 1]) p.hose(hx + k * 5, hy + (atk ? -5 : 5), hx + k * 9, hy + (atk ? -17 : 17), 0, 3.6, '#fff3dc', 2.4);
    }
    p.shape([[82, 84 + b], [118, 84 + b], [126, 130 + b], [140 + s0 * 5, 188], [122, 182], [110, 191], [98, 182], [84, 191], [74, 182], [58 + s0 * 5, 188], [74, 130 + b]], '#3f3450', 4, 9);
    p.line([[100, 98 + b], [98, 140 + b], [101, 180]], 2.8, '#7d6a94'); for (const y of [112, 130, 148]) p.ell(107, y + b, 3.4, 3.4, '#e6a94e', 0, 2.4, 0);
    p.ell(100, 78 + b, 25, 22, '#cfc0cf', 0, 3.6); p.grin(100, 80 + b, 21, 9, 8, atk ? 7 : 0);
    p.poly([[62, 70 + b], [94, 20 + b], [106, 20 + b], [138, 70 + b]], '#dd9a44', 4, 9); p.ell(100, 70 + b, 40, 9, '#b8722f', 0, 3.8, 0); p.ell(100, 18 + b, 9, 7, '#f0bd64', 0, 3.4, 2);
    c.strokeStyle = 'rgba(255,240,190,.85)'; c.lineWidth = 4; c.beginPath(); c.moveTo(90, 32 + b); c.lineTo(76, 58 + b); c.stroke();
    for (const s of [-1, 1]) p.shape([[100 + s * 5, 54 + b], [100 + s * 22, 45 + b], [100 + s * 20, 60 + b], [100 + s * 9, 62 + b]], atk ? '#ff5a3c' : '#fff0a0', 3.2, 0);
    // Ланцюжок ковпака
    p.line([[136, 72 + b], [146, 84 + b], [140, 96 + b]], 2.6);
  },
};

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texture(cv) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function sprite(size, fn, w = 200, h = 200) { const cv = canvas(size * w / 200, size * h / 200), c = cv.getContext('2d'); c.scale(size / 200, size / 200); fn(c); return texture(cv); }
const FRAMES = {};
// 8 кадрів руху + 2 кадри атаки на кожного ворога
function drawFrames(type) { const n = FOES[type].boss ? 640 : 320; FRAMES[type] = []; for (let i = 0; i < 10; i++) FRAMES[type].push(sprite(n, c => DRAW[type](new Pen(c, i * 97 + 5), i < 8 ? i / 8 : (i - 8) * .5, i >= 8))); }

/* ---------- Рослини й дрібниці ---------- */
const FLORA = {
  tree(c, seed) {
    const p = new Pen(c, seed), cols = [['#e58b4c', '#f0b05c'], ['#c9604c', '#e58b5c'], ['#7f9f5c', '#a8b865']][seed % 3];
    p.shape([[86, 190], [94, 150], [84, 120], [92, 96], [108, 96], [104, 122], [112, 150], [118, 190]], '#8f5a44', 4, 6); p.hose(100, 128, 130, 100, -.2, 7, '#8f5a44'); p.line([[98, 148], [104, 143], [106, 150], [99, 155]], 2.6);
    for (const [x, y, r, k] of [[66, 84, 34, 0], [136, 84, 32, 0], [100, 50, 42, 0], [78, 60, 24, 1], [116, 66, 20, 1]]) { const pts = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, q = r * (i % 2 ? .93 : 1.12); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q * .86]); } p.shape(pts, cols[k], k ? 0 : 4, k ? 0 : 9); }
    for (let i = 0; i < 9; i++) { const x = 60 + p.r() * 80, y = 34 + p.r() * 54; p.line([[x - 5, y], [x, y + 4], [x + 5, y - 1]], 2.4); }
  },
  pine(c, seed) {
    const p = new Pen(c, seed); p.shape([[92, 190], [94, 150], [106, 150], [110, 190]], '#7d4d42', 4, 4); const lean = seed % 2 ? 9 : -7;
    [[60, 162, 112], [48, 126, 78], [35, 90, 42]].forEach(([w, y, t], i) => { const x = 100 + lean * i * .5; p.shape([[x - w, y], [x - w * .5, y - 5], [x - w * .2, y + 5], [x + w * .2, y - 3], [x + w * .5, y + 6], [x + w, y - 1], [x + w * .45, (y + t) / 2], [x + lean * .4, t - 16], [x - w * .45, (y + t) / 2]], ['#4f8a78', '#5f9c82', '#79b08c'][i], 4, 8); for (const k of [-.35, .1, .45]) p.line([[x + w * k - 5, y - 17], [x + w * k, y - 12], [x + w * k + 6, y - 18]], 2.4); });
  },
  lamp(c, seed) { // квітка-ліхтарик
    const p = new Pen(c, seed); p.hose(100, 190, 122, 84, -.28, 6, '#6f8f5a'); p.shape([[100, 168], [70, 150], [56, 160], [76, 174]], '#8fae66', 3.6, 3); p.shape([[112, 146], [140, 130], [152, 140], [128, 156]], '#8fae66', 3.6, 3);
    p.shape([[122, 78], [140, 92], [146, 122], [132, 116], [122, 126], [112, 116], [98, 122], [104, 92]], '#f3b34f', 4, 6); p.ell(122, 128, 5, 5, '#fff0b0', 0, 3, 0);
  },
  tuft(c, seed) { const p = new Pen(c, seed); for (const [x, h, l] of [[60, 70, -22], [84, 110, -10], [104, 130, 8], [124, 92, 18], [144, 62, 28]]) p.shape([[x - 8, 192], [x + l * .4 - 5, 192 - h * .6], [x + l, 190 - h], [x + l * .4 + 6, 192 - h * .5], [x + 9, 192]], x % 3 ? '#8fae5c' : '#b7b85f', 4, 0); if (seed % 2) p.ell(112, 58, 13, 12, '#ef8a5c', 0, 4, 3); },
};
const puffTex = () => sprite(128, c => { const p = new Pen(c, 3), a = []; for (let i = 0; i < 14; i++) { const t = i / 14 * TAU, r = i % 2 ? 74 : 92; a.push([100 + Math.cos(t) * r, 100 + Math.sin(t) * r]); } p.shape(a, '#ffffff', 10, 14); p.line([[70, 90], [84, 72], [104, 74]], 7); });
const starTex = () => sprite(128, c => { c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - PI2, k = i % 2 ? 42 : 90; c.lineTo(100 + Math.cos(a) * k, 100 + Math.sin(a) * k); } c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = INK; c.lineWidth = 11; c.stroke(); });
function itemTex(id) {
  const it = ITEMS[id]; return sprite(160, c => {
    const p = new Pen(c, 9); if (it.r === 2) star(c, 100, 100, 97, RARITY[2].color, p); else p.ell(100, 100, 84, 84, RARITY[it.r].color, 0, 9, 14);
    c.translate(100, 100); const s = it.r === 2 ? 3.6 : 4.7; c.scale(s, s); c.translate(-12, -12); c.fillStyle = INK; for (const m of it.icon.matchAll(/ d="([^"]+)"/g)) c.fill(new Path2D(m[1]), 'evenodd');
  });
}
