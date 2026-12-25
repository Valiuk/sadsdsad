'use strict';
// Скелетні моделі, їхні пози та капсули, якими тіла бачать промені.
const LOWER = { hero: .28, ghoul: .4, wraith: .35, bellman: .32, knight: .35, elder: .44, mother: .37, snuffer: .52 };
const FOE_MODEL = { beetle: 'ghoul', moth: 'wraith', snail: 'bellman', stag: 'knight', queen: 'mother', elder: 'elder', snuffer: 'snuffer' };
const FOE_SCALE = { beetle: 1.32, moth: 1.25, snail: 1.55, stag: 1.75, queen: 2.8, elder: 2.95, snuffer: 3.5 }, FOE_LIFT = { moth: -1.2, queen: -1.35 };

function rig(gfx, name) {
  const J = {}, list = MODELS[name].bones, rest = {}, bones = list.map(([k, p, at]) => { const b = J[k] = new THREE.Bone(); rest[k] = at; b.rotation.order = 'YXZ'; b.position.set(...at); if (p) { b.position.sub(V(...rest[p])); J[p].add(b); } b.home = b.position.clone(); return b; });
  const m = new THREE.SkinnedMesh(mesh(name), gfx.surface(['SKIN'])); m.add(bones[0]); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones)); m.frustumCulled = false; m.J = J; m.lower = LOWER[name]; m.kind = name; m.st = {}; return m;
}

/* ---------- Двокісткова інверсна кінематика (у просторі батька верхньої кістки) ---------- */
const kD = V(), kH = V(), kE = V(), kL = V(), kR = V(), kQ = new THREE.Quaternion(), DOWN = V(0, -1, 0), kT = V();
function reach(up, lo, L2, target, hint) {
  const L1 = lo.home.length(); kD.subVectors(target, up.position); const d = clamp(kD.length(), .05, (L1 + L2) * .998); kD.normalize(); const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  kH.copy(hint).addScaledVector(kD, -hint.dot(kD)).normalize(); kE.copy(kD).multiplyScalar(a).addScaledVector(kH, h); kL.copy(kD).multiplyScalar(d).sub(kE).normalize();
  up.quaternion.setFromUnitVectors(kR.copy(lo.home).normalize(), kE.normalize()); kQ.setFromUnitVectors(DOWN, kL); lo.quaternion.copy(up.quaternion).invert().multiply(kQ);
}
const elbow = { L: V(-.7, -1, -.5), R: V(.7, -1, -.5) }, knee = V(0, 0, 1);
const grip = (m, s, z) => { const w = m.J.wpn; w.updateMatrix(); reach(m.J['up' + s], m.J['lo' + s], m.lower, kT.set(0, 0, z).applyMatrix4(w.matrix), elbow[s]); };

/* ---------- Герой ---------- */
function poseHero(m, o, dt) {
  const { J, st } = m, e = r => 1 - Math.exp(-dt * r); for (const k of ['run', 'aim', 'air', 'fall']) st[k] ||= 0; st.run = lerp(st.run, o.move, e(12)); st.aim = lerp(st.aim, o.aim ? 1 : 0, e(18)); st.air = lerp(st.air, o.air ? 1 : 0, e(12));
  const a = o.phase, A = st.aim, c = 1 - A, r = st.run * (1 - st.air), br = Math.sin(o.t * 1.7) * .012, bob = Math.abs(Math.sin(a)) * .06 * r - (o.squash || 0) * .2 - .03 * A;
  J.root.position.y = J.root.home.y + bob; J.root.rotation.set(0, Math.sin(a) * .12 * r, 0); J.torso.rotation.set(.04 + r * .2 * (1 - A * .5) + br + (o.dash ? .45 : 0), -Math.sin(a) * .2 * r * c - .3 * A, o.lean * -.1); const lean = J.torso.rotation.x;
  J.head.rotation.set(-lean * .8 - o.pitch * .5 * A, .3 * A + c * (1 - r) * Math.sin(o.t * .6) * .22, 0);
  for (const [s, x, f] of [['L', -1, a], ['R', 1, a + Math.PI]]) { const up = Math.max(0, Math.sin(f)), y = .09 + up * .3 * r, z = Math.cos(f) * .4 * r + (1 - r) * x * .1; kT.set(x * .13, lerp(y, .42 + (x > 0 ? .2 : 0), st.air), lerp(z, x * .22, st.air)); kT.y -= J.root.position.y; reach(J['th' + s], J['sh' + s], .41, kT, knee); }
  // Посох: на прицілі горизонтально, інакше ліхтар піднято над плечем
  J.wpn.position.set(lerp(-.27, -.2, A), lerp(.16 + Math.sin(a * 2) * .02 * r, .4, A), lerp(.24, .26, A) - (o.kick || 0) * .1); J.wpn.rotation.set(lerp(-1.02 - lean + Math.sin(o.t * 1.3) * .02, -o.pitch - lean + .02 - (o.kick || 0) * .1, A), lerp(-.42, .3, A), 0);
  if (o.menu) { J.wpn.position.set(-.3, -.02, .12); J.wpn.rotation.set(.42 + Math.sin(o.t * .8) * .015, -.95, 0); J.torso.rotation.y = -.16; J.head.rotation.y = -.12; }
  if (o.menu) { grip(m, 'R', .02); J.upL.rotation.set(.12, 0, -.2); J.loL.rotation.set(-.3, 0, 0); } else grip(m, 'L', -.12); if (o.menu); else if (A > .02) { grip(m, 'R', .3); kQ.copy(J.upR.quaternion); const q2 = J.loR.quaternion.clone(); free(); J.upR.quaternion.slerp(kQ, A); J.loR.quaternion.slerp(q2, A); } else free();
  function free() { J.upR.rotation.set(-Math.sin(a) * .7 * r - .08, 0, .12 + st.air * .5); J.loR.rotation.set(-.25 - r * .7, 0, 0); }
  const fl = .06 + r * .42 + st.air * .5 + (o.dash ? .7 : 0); ['cape1', 'cape2', 'cape3'].forEach((k, i) => J[k].rotation.set(fl * (i ? .28 : .62) - lean * (i ? 0 : 1) + Math.sin(o.t * (3 + r * 4) - i * .9) * (.03 + r * .05), 0, Math.sin(o.t * 1.9 - i) * .03 + (o.menu ? .13 + Math.sin(o.t * 2.6 - i) * .05 : 0)));
}

/* ---------- Вороги: s — фаза кроку, w — замах, q — удар після замаху ---------- */
const walk = (J, s, k, lift = 1.5) => { for (const [n, f] of [['L', s], ['R', s + Math.PI]]) { J['th' + n].rotation.x = -Math.sin(f) * k - k * .25; J['sh' + n].rotation.x = Math.max(0, Math.cos(f)) * k * lift + k * .3; } J.root.position.y = J.root.home.y - k * .05 + Math.abs(Math.sin(s)) * .05 * k; };
const arm = (J, n, ux, uz, lx) => { J['up' + n].rotation.set(ux, 0, n === 'L' ? -uz : uz); J['lo' + n].rotation.set(lx, 0, 0); };
const tail = (J, e, a0, k) => ['t1', 't2', 't3'].forEach((n, i) => J[n]?.rotation.set(a0 * (i ? .6 : 1) + Math.sin(e.t * 1.8 - i * .8) * k, 0, Math.sin(e.t * 1.3 - i) * k * .6));
const heavy = (m, e, s, w, q, v) => { // двобій важкою зброєю
  const { J } = m, ru = e.rush > 0 ? 1 : 0; e.ru = lerp(e.ru || 0, ru, .2); const k = clamp(v, 0, 1); walk(J, s, (.12 + .5 * k) * (1 - w * .6)); J.torso.rotation.set(.08 + e.ru * .5 - w * .28 + q * .45, Math.sin(s) * .1 * k + w * .35 - q * .3, 0); J.head.rotation.set(-J.torso.rotation.x * .7, -J.torso.rotation.y * .7, Math.sin(e.t * .9) * .05);
  const h = J.wpn.home, up = clamp(w * 1.1, 0, 1), low = Math.max(q, e.ru); J.wpn.position.set(h.x * (1 - .55 * Math.max(up, low)), h.y + .28 + up * .62 - low * .1, h.z + .16 + low * .25 - up * .1); J.wpn.rotation.set(lerp(lerp(-1.15, -2.35, up), -.02 + q * .35, low), lerp(-.25, 0, up), 0); grip(m, 'R', 0); grip(m, 'L', .38);
};
const POSE = {
  beetle(m, e, s, w, q, v) { const { J } = m, k = clamp(v, 0, 1); walk(J, s * 1.5, .2 + .55 * k); const f = e.rush > 0 ? 1 : 0; J.torso.rotation.set(.18 + k * .25 + f * .3 - w * .3, Math.sin(s * 1.5) * .18, Math.sin(e.t * 2.3) * .05); J.head.rotation.set(-.3 - k * .2 + w * .2, 0, Math.sin(e.t * 3.1) * .16); for (const [n, d] of [['L', 0], ['R', 1.6]]) arm(J, n, -.45 - k * .5 + Math.sin(e.t * 2.7 + d + s) * .22 - w * 1.5 - f * 1.1, .16 + w * .5, -.55 - Math.sin(e.t * 3.4 + d) * .15 + f * .4); },
  moth(m, e, s, w) { const { J } = m, a = Math.sin(e.t * 1.5); J.root.position.y = J.root.home.y + a * .06; J.torso.rotation.set(.16 - w * .35, a * .08, 0); J.head.rotation.set(-.1 - w * .35, 0, a * .12); arm(J, 'L', -.55 + a * .12 - w * 1.5, .3 + w * .5, -.7 + w * .3); arm(J, 'R', -.75 - a * .12 - w * 1.5, .3 + w * .5, -.5 + w * .3); tail(J, e, .16 + w * .1, .1); },
  snail(m, e, s, w, q, v) { const { J } = m, k = clamp(v * 1.6, 0, 1); walk(J, s * 1.3, .1 + .32 * k, 1.1); J.root.rotation.z = Math.sin(s * 1.3) * .09 * k; J.torso.rotation.set(-.04 + w * .5 - q * .28, 0, Math.sin(e.t * 1.1) * .04); J.head.rotation.set(w * -.3, 0, Math.sin(e.t * 1.6) * .1); arm(J, 'L', -.15 - w * .6, .22 + w * .25, -.35); arm(J, 'R', -.15 - w * .6, .22 + w * .25, -.35); },
  stag: heavy, elder: heavy,
  queen(m, e, s, w) { const { J } = m, f = Math.sin(e.t * 3.1), g = Math.sin(e.t * 3.1 - .9); J.root.position.y = J.root.home.y - f * .1; J.torso.rotation.set(.1 - w * .4, 0, 0); J.head.rotation.set(-.05 + w * .3, Math.sin(e.t * .8) * .15, 0); for (const [n, x] of [['L', -1], ['R', 1]]) { J['wa' + n].rotation.set(0, x * .12, x * (f * .32 + .02 + w * .3)); J['wb' + n].rotation.set(0, x * .1, x * (g * .34 - .1)); J['wc' + n].rotation.z = x * (f * .15 + w * .2); } arm(J, 'L', -.35 - w * 1.9, .35 + w * .3, -.6); arm(J, 'R', -.5 - w * 1.9, .35 + w * .3, -.45); tail(J, e, .14 + w * .15, .09); },
  snuffer(m, e, s, w, q) { const { J } = m, a = Math.sin(e.t * .9); J.root.position.y = J.root.home.y + a * .015; J.torso.rotation.set(.08 - w * .2 + q * .3, a * .06 + w * .25, a * .025); J.head.rotation.set(.05 - w * .25, -a * .1, a * .05); tail(J, e, .02, .03); const h = J.wpn.home, up = Math.min(1, w); J.wpn.position.set(h.x * (1 - .3 * up), h.y + .3 + up * .5 - q * .15, h.z + .2 + q * .2); J.wpn.rotation.set(lerp(lerp(-1.32, -1.9, up), -.15, q), -.12, 0); grip(m, 'R', 0); arm(J, 'L', -.35 - w * 1.8 + a * .08, .2 + w * .45, -.5 + w * .3); },
};

/* ---------- Капсули для променів: [кістка, зсув, кістка, зсув, радіус, світіння] ---------- */
const limb = (r, l) => ['L', 'R'].flatMap(s => [['up' + s, 0, 'lo' + s, 0, r], ['lo' + s, 0, 'lo' + s, [0, -l, 0], r * .8]]), legs = (r, l) => ['L', 'R'].flatMap(s => [['th' + s, 0, 'sh' + s, 0, r], ['sh' + s, 0, 'sh' + s, [0, -l, 0], r * .8]]);
const CAPS = {
  hero: [['root', 0, 'torso', [0, .42, 0], .15], ['head', [0, .1, 0], 'head', [0, .2, 0], .12], ...limb(.06, .3), ...legs(.075, .4), ['cape2', 0, 'cape3', [0, -.3, 0], .13], ['wpn', [0, 0, -.7], 'wpn', [0, 0, .7], .018]],
  ghoul: [['root', 0, 'head', 0, .13], ['head', [0, .1, .1], 'head', [0, .16, .06], .1], ['upL', 0, 'loL', [0, -.4, 0], .05], ['upR', 0, 'loR', [0, -.4, 0], .05], ...legs(.06, .36).filter((_, i) => i < 4)], wraith: [['t2', 0, 'torso', [0, .4, 0], .15], ['head', 0, 'head', [0, .2, 0], .11], ['upL', 0, 'loL', [0, -.35, 0], .04], ['upR', 0, 'loR', [0, -.35, 0], .04], ['t3', 0, 't2', 0, .2]],
  bellman: [['root', [0, .15, .1], 'torso', [0, .3, .08], .32], ['head', [0, .1, .06], 'head', [0, .1, .08], .12], ['torso', [0, .5, -.33], 'torso', [0, 1.1, -.46], .22], ['shL', [0, -.35, 0], 'thL', 0, .1], ['shR', [0, -.35, 0], 'thR', 0, .1]], knight: [['root', 0, 'torso', [0, .5, 0], .22], ['head', [0, .1, 0], 'head', [0, .3, 0], .12], ...limb(.09, .4), ['shL', [0, -.45, 0], 'thL', 0, .1], ['shR', [0, -.45, 0], 'thR', 0, .1]],
  elder: [['root', 0, 'torso', [0, .5, 0], .26], ['head', [0, .15, .08], 'head', [0, 0, .4], .1], ...limb(.09, .5), ['shL', [0, -.45, 0], 'thL', 0, .11], ['shR', [0, -.45, 0], 'thR', 0, .11], ['wpn', [0, -.18, 1.13], 'wpn', [0, .18, 1.13], .17]], mother: [['t2', 0, 'torso', [0, .5, 0], .17], ['head', [0, .1, 0], 'head', [0, .2, 0], .13], ['waL', 0, 'wbL', 0, .16], ['waR', 0, 'wbR', 0, .16], ['t3', 0, 't2', 0, .27]],
  snuffer: [['t2', [0, -.3, 0], 'root', 0, .36], ['root', 0, 'torso', [0, .7, 0], .25], ['head', [0, .22, 0], 'head', [0, .5, 0], .26], ['upL', 0, 'loL', [0, -.5, 0], .1], ['upR', 0, 'loR', [0, -.5, 0], .1]],
};
const REFLECT = { hero: [.05, .04, .04], ghoul: [.16, .13, .1], wraith: [.06, .065, .08], bellman: [.15, .14, .09], knight: [.06, .06, .065], elder: [.12, .09, .07], mother: [.09, .05, .045], snuffer: [.05, .045, .055] };
const cA = V(), cB = V(), cM = V();
class Bodies { // заповнює капсули щокадру
  begin() { this.g = this.c = 0; }
  add(m, s) { const list = CAPS[m.kind]; if (this.g >= MAXG || this.c + list.length > MAXC) return; const s0 = this.c; cM.set(0, 0, 0); for (const [a, oa, b, ob, r] of list) { m.J[a].localToWorld(oa ? cA.set(...oa) : cA.set(0, 0, 0)); m.J[b].localToWorld(ob ? cB.set(...ob) : cB.set(0, 0, 0)); if (cA.distanceToSquared(cB) < 1e-4) cB.y += .02; U.ca.value[this.c].set(cA.x, cA.y, cA.z, r * s); U.cb.value[this.c++].set(cB.x, cB.y, cB.z, 0); cM.add(cA).add(cB); } this.close(s0, cM.divideScalar(list.length * 2), REFLECT[m.kind]); }
  solid(p, y0, y1, r, em, col) { if (this.g >= MAXG || this.c >= MAXC) return; U.ca.value[this.c].set(p.x, p.y + y0, p.z, r); U.cb.value[this.c++].set(p.x, p.y + y1, p.z, em); this.close(this.c - 1, cM.set(p.x, p.y + (y0 + y1) / 2, p.z), col); }
  close(s0, c, col) { let R = 0; for (let i = s0; i < this.c; i++) { const a = U.ca.value[i], b = U.cb.value[i]; R = Math.max(R, Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) + a.w, Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) + a.w); } U.cg.value[this.g].set(c.x, c.y, c.z, R); U.cr.value[this.g++].set(...col, s0 + this.c * 256); }
  end() { U.gn.value = this.g; }
}
