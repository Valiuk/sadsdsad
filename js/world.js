'use strict';
// Єдиний острів: рельєф, руїни абатства, цвинтарі, три маяки. Уся нерухома геометрія потрапляє і в растр, і в BVH.
const SIZE = 264, CELL = 1.65, GRID = SIZE / CELL, ISLE = 104;
const b64 = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
const MESH = {};
function mesh(name) { // розпакування моделі
  if (MESH[name]) return MESH[name]; const m = MODELS[name], q = b64(m.v, Uint16Array), pos = new Float32Array(q.length); for (let i = 0; i < q.length; i++) { const a = i % 3; pos[i] = m.lo[a] + (m.hi[a] - m.lo[a]) * q[i] / 65535; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b64(m.n, Int8Array), 3, true)); g.setAttribute('tint', new THREE.BufferAttribute(b64(m.c, Uint8Array), 4, true)); g.setAttribute('mat', new THREE.BufferAttribute(b64(m.m, Uint8Array), 1, false)); g.setIndex(new THREE.BufferAttribute(b64(m.t, Uint16Array), 1));
  if (m.bones) { g.setAttribute('skinIndex', new THREE.BufferAttribute(b64(m.bi, Uint8Array), 4, false)); g.setAttribute('skinWeight', new THREE.BufferAttribute(b64(m.bw, Uint8Array), 4, true)); } return MESH[name] = g;
}

class World {
  constructor(gfx, quality) {
    this.gfx = gfx; const R = this.R = rng(MAP.seed), n = this.n = noise2(MAP.seed); this.colliders = []; this.inst = {}; this.fires = [];
    this.spawnPos = V(0, 0, 0); this.beaconPos = [0, 1, 2].map(i => { const a = .5 + i * TAU / 3; return V(Math.sin(a) * 66, 0, Math.cos(a) * 66); }); const flats = [this.spawnPos, ...this.beaconPos];
    const raw = (x, z) => { const r = Math.hypot(x, z), edge = ISLE + (n(x * .03 + 50, z * .03 + 50) - .5) * 34, step = 4.2; let h = n(x * .024 + 90, z * .024 + 90) * 17 + n(x * .06 + 99, z * .06 + 40) * 3; const f = h / step, k = Math.floor(f); h = lerp(h, (k + smooth(.5, .98, f - k)) * step, .72); return h + (n(x * .22, z * .22) - .5) * .5 - smooth(edge - 14, edge + 8, r) * 46; };
    for (const p of flats) p.y = Math.max(raw(p.x, p.z), 5); const A0 = this.vista = 1.32, cl = this.edge = V(Math.sin(A0) * 92, 0, Math.cos(A0) * 92); cl.y = clamp(raw(cl.x, cl.z), 8, 14);
    const height = (x, z) => { let h = raw(x, z); for (const p of flats) h = lerp(p.y, h, smooth(12, 25, Math.hypot(x - p.x, z - p.z))); { const f = (x - cl.x) * Math.sin(A0) + (z - cl.z) * Math.cos(A0), s = Math.abs((x - cl.x) * Math.cos(A0) - (z - cl.z) * Math.sin(A0)); h = lerp(cl.y + Math.min(0, f + 1) * .03 - Math.max(0, f - 2.5) * 3.4, h, Math.max(smooth(8, 17, s), smooth(-8, -17, f), smooth(9, 22, f))); } return h; };
    const N = GRID + 1, H = this.H = new Float32Array(N * N), pos = new Float32Array(N * N * 3), tint = new Uint8Array(N * N * 4).fill(255), idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, q = j * N + i; H[q] = height(x, z); pos.set([x, H[q], z], q * 3); if (i < GRID && j < GRID && Math.hypot(x, z) < ISLE + 26) idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); geo.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); geo.setAttribute('mat', new THREE.BufferAttribute(new Uint8Array(N * N), 1)); this.landIdx = idx; this.landPos = pos;
    const land = new THREE.Mesh(geo, gfx.surface(['GROUND'])); land.frustumCulled = false; gfx.scene.add(land); this.cover(); this.decor(quality);
  }
  pathDist(x, z) { let p = 9; for (const b of this.beaconPos) { const l = Math.hypot(b.x, b.z), ex = b.x / l, ez = b.z / l, t = clamp(x * ex + z * ez, 0, 66), k = smooth(0, 20, t) * smooth(66, 46, t) * 5; p = Math.min(p, Math.hypot(x - ex * t + Math.sin(t * .13) * k, z - ez * t + Math.cos(t * .11) * k) - 2.2, Math.hypot(x - b.x, z - b.z) - 10); } return Math.min(p, Math.hypot(x, z) - 11); }
  cover() { // карта: R — бруківка, G — калюжі, B — трава
    const S = 512, d = new Uint8Array(S * S * 4), n = this.n; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = (i + .5) / S * SIZE - SIZE / 2, z = (j + .5) / S * SIZE - SIZE / 2, p = this.pathDist(x, z), w = n(x * .7 + 60, z * .7 + 60), path = smooth(1.2, -.9, p + (w - .5) * 2.2), q = n(x * .16 + 200, z * .16 + 90) * .7 + n(x * .42 + 10, z * .42 + 70) * .3; d.set([path * 255, smooth(.38, .74, q + path * .07) * 255, clamp(smooth(.32, .62, n(x * .07 + 140, z * .07 + 33) * .7 + w * .3) - path, 0, 1) * 255, 255], (j * S + i) * 4); }
    const t = new THREE.DataTexture(d, S, S); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.tMap.value = t; this.map = d;
  }
  put(name, x, z, yaw = 0, s = 1, o = {}) {
    const y = o.y ?? this.ground(x, z) - (o.sink ?? .12), m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tx || 0, yaw, o.tz || 0, 'YXZ')), V(s, s, s)); (this.inst[name] ||= []).push(m);
    if (o.r) this.colliders.push({ x, z, r: o.r * s, top: y + (o.top || 5) * s, soft: !!o.soft }); if (o.wide) for (let k = -o.wide; k <= o.wide; k += .8) this.colliders.push({ x: x + Math.cos(yaw) * k * s, z: z - Math.sin(yaw) * k * s, r: .55 * s, top: y + (o.top || 5) * s }); return y;
  }
  brazier(x, z) { const y = this.put('brazier', x, z, this.R() * TAU, 1.15, { r: .55, top: 1.3, sink: .02 }); this.fires.push(V(x, y + 1.62, z)); }
  arch(x, z, yaw, s = 1) { this.put('arch', x, z, yaw, s); for (const k of [-2.2, 2.2]) this.colliders.push({ x: x + Math.cos(yaw) * k * s, z: z - Math.sin(yaw) * k * s, r: .8 * s, top: this.ground(x, z) + 6 }); }

  decor(quality) {
    const R = this.R, B = this.beaconPos;
    // Абатство довкола старту: неф, у якому бракує половини стін
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) this.put(i === 1 && s < 0 || i === 2 && s > 0 ? 'pillarb' : 'pillar', s * 6.2, -9 + i * 6, R() * TAU, 1.05, { r: .85, top: 6 });
    this.put('wallw', -11, -8, PI2, 1.1, { wide: 3.4, top: 6 }); this.put('wallw', -11, .2, PI2, 1.1, { wide: 3.4, top: 6 }); this.put('wallb', 11, -5, -PI2, 1.1, { wide: 2.8, top: 4 }); this.put('wallb', 11, 11, -PI2, 1, { wide: 2.8, top: 4 }); this.put('wallw', -4, -15.5, 0, 1.15, { wide: 3.4, top: 6 }); this.put('wallb', 5, -15.5, .06, 1.1, { wide: 2.8, top: 4 });
    this.arch(0, 14.5, 0, 1.05); this.arch(0, 2.6, 0, 1.15); this.brazier(-3.2, 9); this.brazier(3.6, -10.5); this.put('mourner', 4.4, 16.5, .4, 1.2, { r: .8, top: 3.4 }); this.put('mourner', -4.6, 16.5, -.4, 1.2, { r: .8, top: 3.4 });
    // Маяки
    B.forEach((b, i) => {
      const f = Math.atan2(-b.x, -b.z), at = (a, r) => [b.x + Math.sin(f + a) * r, b.z + Math.cos(f + a) * r]; this.put('tower', b.x, b.z, f, 1, { y: b.y - .1, r: 4.1, top: 11.4 }); this.brazier(...at(.62, 9)); this.brazier(...at(-.62, 9));
      for (const a of [1.5, -1.5, 2.6]) this.put(a > 2 ? 'wallw' : 'wallb', ...at(a, 15), f + a, 1.1, { wide: 2.9, top: 4 }); for (const a of [1.02, -1.02]) this.put('mourner', ...at(a, 11.5), f + a * .4, 1.25, { r: .8, top: 3.4 }); this.arch(...at(0, 17), f, 1.1);
      for (let k = 0; k < 16; k++) { const a = 1.9 + R() * 2.5, r = 8 + R() * 11, [x, z] = at(a, r); if (!this.free(x, z, .8)) continue; this.put('grave' + (R() * 3 | 0), x, z, f + (R() - .5) * .7, .9 + R() * .5, { r: .4, top: 1.2, sink: .15, tz: (R() - .5) * .25 }); }
      for (const a of [2.1, 2.45, 3.6, 3.95]) this.put('fence', ...at(a, 19.5), f + a, 1.1, { wide: 1.5, top: 2 });
    });
    // Обрій: замок на скелі посеред моря. Звідси ж знято головне меню.
    const A = this.vista, D = (a, r, h = 0) => V(Math.sin(A + a) * r, h, Math.cos(A + a) * r); const top = this.edge;
    const crag = (a, r, s, base) => { const p = D(a, r); this.put('mesa', p.x, p.z, a * 40 + r, s, { y: base - 4.05 * s }); return p; }, keep = (a, r, s, base, yaw = 0) => { const p = D(a, r); this.put('castle', p.x, p.z, A + a + Math.PI + yaw, s, { y: base }); };
    crag(.1, 200, 8.6, 13); crag(.2, 214, 7, 7); crag(-.01, 210, 7, 5); keep(.1, 200, 1.05, 13.5); crag(.17, 156, 4.6, -1); keep(.17, 156, .5, -.6, .3); crag(-.13, 182, 5.5, 2); keep(-.13, 182, .52, 2.3, -.4); crag(.05, 142, 3.4, -12); keep(.05, 142, .4, -11.6, .2); crag(-.3, 170, 7, 20); crag(.4, 178, 7, 14); keep(.4, 178, .45, 14, .5);
    for (const [a, r, h, s, y] of [[-.02, 196, 7, 1.15, .1], [.24, 200, 9, 1.1, -.1], [-.2, 172, 1, .8, .5], [.27, 160, -4, .8, .3]]) { const p = D(a, r); this.put('viaduct', p.x, p.z, A + a + y, s, { y: h }); }
    const loc = (x, z) => V(top.x + Math.sin(A) * z - Math.cos(A) * x, 0, top.z + Math.cos(A) * z + Math.sin(A) * x); this.loc = loc; for (const [n, x, z, s, sink] of [['rock0', -3.4, -.6, .8, .7], ['rock1', 4.3, .8, .62, .9], ['rock0', 1.9, 1.9, .5, .4], ['rock1', -6.2, 1.4, 1.1, .9]]) { const p = loc(x, z); this.put(n, p.x, p.z, x * 3, s, { sink: sink * s, r: 1.2, top: 1.1 }); }
    { let p = loc(5, 2.2); this.put('banner', p.x, p.z, A + Math.PI - .25, .8, { sink: .3 }); p = loc(5.1, .4); const y = this.ground(p.x, p.z); this.put('rock0', p.x, p.z, .4, .7, { sink: .45, r: 1.3, top: 1 }); this.put('brazier', p.x, p.z, 1, .85, { y: y + .42 }); this.fires.push(V(p.x, y + 1.62, p.z)); p = loc(-5.2, -.5); this.put('tree1', p.x, p.z, 2.2, 1.15, { r: .45, soft: true }); }
    // Розкидані дерева, скелі, руїни
    const field = (names, n, s0, s1, o) => { for (let i = 0; i < n; i++) { const p = this.spot(R, o.far || 96, o.gap || 1.8), s = lerp(s0, s1, R()); this.put(names[R() * names.length | 0], p.x, p.z, R() * TAU, s, { ...o, tx: (o.tilt || 0) * (R() - .5), tz: (o.tilt || 0) * (R() - .5) }); } };
    field(['mesa'], 15, .8, 1.25, { r: 2.7, top: 4.1, sink: .5, gap: 4 }); field(['wallb', 'wallw'], 9, .9, 1.15, { wide: 2.8, top: 4, gap: 5, far: 88 }); field(['pillarb', 'pillar', 'pillarb'], 15, .9, 1.2, { r: .8, top: 3.4, gap: 3 });
    field(['rock0', 'rock1'], 38, .6, 1.7, { r: 1.35, top: 1.35, sink: .35, gap: 2.4, tilt: .5 }); field(['tree0', 'tree1', 'tree2'], 44, .9, 1.55, { r: .45, soft: true, sink: .1, gap: 2.2 }); field(['grave0', 'grave1', 'grave2'], 55, .8, 1.35, { r: .4, top: 1.2, sink: .12, tilt: .35, gap: 1 }); field(['fence'], 9, 1, 1.15, { wide: 1.5, top: 2, gap: 3 }); for (let i = 0; i < 9; i++) { const p = this.spot(R, 84, 2.4); this.brazier(p.x, p.z); }
    const mat = this.gfx.surface(['INST']); for (const [k, l] of Object.entries(this.inst)) { const m = new THREE.InstancedMesh(mesh(k), mat, l.length); l.forEach((x, i) => m.setMatrixAt(i, x)); m.frustumCulled = false; this.gfx.scene.add(m); }
    // Суха трава: лише растр
    const P = [], Nn = [], T = [], M = [], c = quality ? 7 : 4; for (let i = 0; i < c; i++) { const a = i * 2.4, r = .1 + .09 * (i % 3), x = Math.sin(a) * r, z = Math.cos(a) * r, h = .42 + .3 * ((i * 7) % 5) / 5, w = .017, lx = Math.sin(a) * h * .5, lz = Math.cos(a) * h * .5, cx = Math.cos(a) * w, cz = -Math.sin(a) * w; const v = [[x - cx, 0, z - cz], [x + cx, 0, z + cz], [x + lx * .35 + cx * .7, h * .6, z + lz * .35 + cz * .7], [x + lx * .35 - cx * .7, h * .6, z + lz * .35 - cz * .7], [x + lx, h, z + lz]]; for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { P.push(...v[k]); Nn.push(Math.sin(a) * .4, .8, Math.cos(a) * .4); const g = .3 + v[k][1] * .55; T.push(255 * g * 1., 255 * g * .92, 255 * g * .56, 90 + v[k][1] * 220); M.push(4); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(T.map(x => clamp(x, 0, 255))), 4, true)); g.setAttribute('mat', new THREE.BufferAttribute(new Uint8Array(M), 1)); const max = quality ? 24000 : 7000, im = new THREE.InstancedMesh(g, this.gfx.surface(['INST', 'GRASS']), max), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0); let k = 0;
    for (let t = 0; t < max * 6 && k < max; t++) { const x = (R() - .5) * 205, z = (R() - .5) * 205, y = this.ground(x, z), j = ((z + SIZE / 2) / SIZE * 512 | 0) * 512 + ((x + SIZE / 2) / SIZE * 512 | 0); if (y < .6 || this.map[j * 4 + 2] < 70 + R() * 120 || this.map[j * 4 + 1] > 150 || Math.abs(this.ground(x + 1, z) - y) > .75) continue; const s = .5 + R() * .62; m.compose(V(x, y - .03, z), q.setFromAxisAngle(up, R() * TAU), V(s, s, s)); im.setMatrixAt(k++, m); } im.count = k; im.frustumCulled = false; this.gfx.scene.add(im);
  }
  bake() { // усе нерухоме — у BVH
    let n = this.landIdx.length / 3; for (const [k, l] of Object.entries(this.inst)) n += mesh(k).index.count / 3 * l.length; const P = new Float32Array(n * 9), M = new Float32Array(n * 3), v = V(); let o = 0;
    for (let i = 0; i < this.landIdx.length; i += 3, o++) { for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) P[o * 9 + k * 3 + a] = this.landPos[this.landIdx[i + k] * 3 + a]; M.set([20, 0, 1], o * 3); }
    for (const [name, l] of Object.entries(this.inst)) { const g = mesh(name), ix = g.index.array, p = g.attributes.position, c = g.attributes.tint.array, mt = g.attributes.mat.array, w = new Float32Array(p.count * 3); for (const x of l) { for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(x).toArray(w, i * 3); } for (let i = 0; i < ix.length; i += 3, o++) { const q = ix[i]; for (let k = 0; k < 3; k++) { const s = ix[i + k] * 3; P[o * 9 + k * 3] = w[s]; P[o * 9 + k * 3 + 1] = w[s + 1]; P[o * 9 + k * 3 + 2] = w[s + 2]; } M.set([mt[q], c[q * 4] * 65536 + c[q * 4 + 1] * 256 + c[q * 4 + 2], c[q * 4 + 3] / 255], o * 3); } } }
    return this.bvh = buildBVH(P, M);
  }
  // З плином ночі місяць наливається кров’ю
  setNight(k) { const L = (a, b, s) => [0, 1, 2].map(i => lerp(a[i], b[i], k) * s); U.night.value = k; U.moonC.value.setRGB(...L([.5, .66, 1], [1.05, .3, .2], 1.15)); U.amb.value.setRGB(...L([.075, .1, .16], [.12, .055, .07], 1)); U.fogC.value.setRGB(...L([.026, .037, .057], [.05, .021, .025], 1)); }
  free(x, z, gap) { return !this.colliders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + gap); }
  spot(R = Math.random, far = 88, gap = 2.4) {
    for (let i = 0; i < 120; i++) { const a = R() * TAU, r = Math.sqrt(R()) * far, x = Math.sin(a) * r, z = Math.cos(a) * r, y = this.ground(x, z); if (y < 1.5 || Math.abs(this.ground(x + 1.5, z) - y) + Math.abs(this.ground(x, z + 1.5) - y) > 1.2 || Math.hypot(x, z) < 19 || this.edge && Math.hypot(x - this.edge.x, z - this.edge.z) < 11 || this.pathDist(x, z) < .8 + gap * .3) continue; if (this.beaconPos.some(b => Math.hypot(x - b.x, z - b.z) < 13) || !this.free(x, z, gap)) continue; return V(x, y, z); }
    return V(12, this.ground(12, 6), 6);
  }
  ground(x, z) {
    const fx = clamp((x + SIZE / 2) / CELL, 0, GRID - .001), fz = clamp((z + SIZE / 2) / CELL, 0, GRID - .001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, N = GRID + 1, q = j * N + i, H = this.H;
    return u + v < 1 ? H[q] + (H[q + 1] - H[q]) * u + (H[q + N] - H[q]) * v : H[q + N + 1] + (H[q + N] - H[q + N + 1]) * (1 - u) + (H[q + 1] - H[q + N + 1]) * (1 - v);
  }
  // Опора під ногами з урахуванням скель, на які можна застрибнути
  floor(x, z, feet) {
    let h = this.ground(x, z);
    for (const c of this.colliders) if (!c.soft && c.top > h && feet >= c.top - .6 && Math.hypot(c.x - x, c.z - z) < c.r + .25) h = c.top;
    return h;
  }
  push(p, r, feet) {
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z, m = c.r + r; if (Math.abs(dx) > m || Math.abs(dz) > m || feet >= c.top - .6) continue;
      const d = Math.hypot(dx, dz) || .01; if (d < m) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
    }
  }
}
