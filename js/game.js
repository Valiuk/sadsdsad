'use strict';
const $ = id => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio || 1, touch ? 1.4 : 1.75);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .1, 900), hud = $('over'), hc = hud.getContext('2d');
const world = new World(scene);

function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 78 : 62; cam.updateProjectionMatrix(); const d = Math.min(devicePixelRatio || 1, 2); hud.width = w * d; hud.height = h * d; hc.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', resize); resize();

/* ---------- Миттєве малювання дрібних форм: щокадру списки заповнюються наново ---------- */
const basic = o => new THREE.MeshBasicMaterial({ fog: false, ...o });
class Batch {
  constructor(geo, mat, n) { this.m = new THREE.InstancedMesh(geo, mat, n); this.m.frustumCulled = false; this.max = n; this.n = 0; this.m.setColorAt(0, new THREE.Color()); scene.add(this.m); }
  add(mt, color) { if (this.n >= this.max) return; this.m.setMatrixAt(this.n, mt); this.m.setColorAt(this.n++, color); }
  flush() { this.m.count = this.n; this.m.visible = this.n > 0; this.m.instanceMatrix.needsUpdate = this.m.instanceColor.needsUpdate = true; this.n = 0; }
}
const quad = new THREE.PlaneGeometry(1, 1), disc = new THREE.CircleGeometry(1, 18).rotateX(-PI2);
const B = {
  ball: new Batch(GEO.ball, basic({}), 700), ink: new Batch(GEO.ball, basic({ side: THREE.BackSide }), 700),
  puff: new Batch(quad, basic({ map: puffTex(), alphaTest: .5 }), 700), star: new Batch(quad, basic({ map: starTex(), alphaTest: .5 }), 500),
  flat: new Batch(disc, basic({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 900),
  shade: new Batch(disc, basic({ transparent: true, opacity: .32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 200),
};
const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), ts = V(), tv = V(), tw = V(), tc = new THREE.Color(), inkC = new THREE.Color(INK_HEX), zAxis = V(0, 0, 1), I = new THREE.Quaternion();
const ball = (p, r, col, dir, len = 1) => { dir ? tq.setFromUnitVectors(zAxis, dir) : tq.copy(I); B.ball.add(tm.compose(p, tq, ts.set(r, r, r * len)), tc.set(col)); B.ink.add(tm.compose(p, tq, ts.set(r + .07, r + .07, r * len + .07)), inkC); };
const card = (b, p, s, col, rot = 0) => { tq.setFromAxisAngle(zAxis, rot).premultiply(cam.quaternion); B[b].add(tm.compose(p, tq, ts.set(s, s, s)), tc.set(col)); };
const mark = (b, x, z, r, col, lift = .12) => B[b].add(tm.compose(tv.set(x, world.ground(x, z) + lift, z), I, ts.set(r, 1, r)), tc.set(col));

/* ---------- Стан ---------- */
let G = null, mode = 'title', T = 0;
let S = {};
const keys = {}, mouse = { fire: false, alt: false }, look = { yaw: 0, pitch: .05 }, stick = { x: 0, y: 0 };
let sens = 1, best = 0; try { sens = +localStorage.lampSens || 1; best = +localStorage.lampBest || 0; } catch { }

const heroCv = canvas(400), heroCtx = heroCv.getContext('2d'), heroTex = texture(heroCv); heroTex.generateMipmaps = false; heroTex.minFilter = THREE.LinearFilter;
const heroMesh = new THREE.Mesh(quad, basic({ map: heroTex, alphaTest: .35, side: THREE.DoubleSide })); heroMesh.scale.setScalar(4.1); scene.add(heroMesh);
let heroTick = 0, heroFrame = 0;
function paintHero(o) { heroCtx.setTransform(2, 0, 0, 2, 0, 0); heroCtx.clearRect(0, 0, 200, 200); drawHero(heroCtx, { t: T, phase: 0, move: false, lean: 0, back: false, seed: 1 + Math.floor(T * 9) % 4, blink: T % 3.4 < .13, ...o }); heroTex.needsUpdate = true; }

function newRun() {
  if (G) { G.foes.forEach(e => scene.remove(e.m)); G.drops.forEach(d => scene.remove(d.m)); G.things.forEach(t => scene.remove(t.m)); }
  G = { t: 0, p: world.spawnPos.clone(), v: V(), safe: world.spawnPos.clone(), ground: true, jumps: 0, hp: 0, shield: 0, since: 9, inv: 0, dash: 0, dashDir: V(), slow: 0, burn: 0, hurt: 0,
    gold: 0, xp: 0, lvl: 1, kills: 0, items: {}, pals: 0, cd: [0, 0, 0, 0], shoot: 0, phase: 0, squash: 0, lean: 0, dir: 1, shake: 0,
    foes: [], shots: [], bits: [], tracers: [], drops: [], things: [], zones: [], waves: [], later: [], nums: [], credits: 14, wave: 3,
    lit: 0, loop: 0, charge: 0, active: -1, boss: [], beacons: [0, 0, 0], ended: false };
  world.beacons.forEach((b, i) => lightBeacon(i, false)); stats(); G.hp = S.hp; stock(17); look.yaw = .5; look.pitch = .02;
  document.querySelectorAll('#bag button').forEach(x => x.remove()); renderBag();
  banner(MAP.name, 'Запали три маяки, поки не настала чорна ніч');
}
const cnt = id => G.items[id] || 0;
const coeff = () => (1 + G.t / 60 * .2 * (1 + G.lit * .12 + G.loop * .4)) * 1.13 ** (G.lit + G.loop * 3);
const foeLevel = () => 1 + (coeff() - 1) / .34;
function stats() {
  const L = G.lvl - 1, old = S.hp;
  S = { hp: HERO.hp + L * 32 + cnt('pot') * 28, dmg: HERO.dmg + L * 2.5, speed: HERO.speed * (1 + cnt('boots') * .1), armor: HERO.armor + cnt('button') * 7, regen: HERO.regen + L * .22 + cnt('wax') * 1.4, rate: HERO.rate * (1 + cnt('wick') * .13), crit: .03 + cnt('lens') * .09 + cnt('eclipse') * .1, critMul: 2 + cnt('eclipse'), cdr: .88 ** cnt('glass'), shield: cnt('mirror') * 32, jumps: 1 + cnt('feather'), gold: 1 + cnt('coin') * .14 };
  if (old && S.hp > old && G.hp > 0) G.hp += S.hp - old;
}

/* ---------- Ефекти ---------- */
function bit(kind, p, o = {}) { if (G && G.bits.length < 900) G.bits.push({ kind, p: p.clone(), v: o.v || V(rand(-3, 3), rand(1, 5), rand(-3, 3)), g: o.g ?? 6, t: 0, life: o.life || rand(.35, .7), s: o.s || .5, col: o.col || '#fff6e0', rot: rand(TAU), spin: rand(-6, 6), grow: o.grow ?? 0 }); }
function burst(p, n, col, sp = 6, s = .55, kind = 'puff') { for (let i = 0; i < n; i++) bit(kind, p, { col, s: s * rand(.6, 1.4), v: V(rand(-1, 1), rand(-.3, 1), rand(-1, 1)).normalize().multiplyScalar(sp * rand(.4, 1)), g: kind === 'star' ? 9 : 1, life: rand(.3, .65) }); }
function boom(p, r, col = '#ffb43c') { Sound.play('boom'); bit('star', p, { v: V(), g: 0, s: r * 1.7, life: .16, col: '#fff0a8', grow: 3 }); burst(p, 8 + r, '#fff3dc', r * 2.4, r * .38); burst(p, 6, col, r * 3, r * .28); burst(p, 5, '#ffd65c', r * 3.4, .6, 'star'); G.shake = Math.max(G.shake, clamp(1.2 - p.distanceTo(G.p) / 30, 0, .5)); }
const num = (p, txt, col, big) => { if (G.nums.length < 60) G.nums.push({ p: p.clone(), txt, col, big, t: 0, x: rand(-16, 16) }); };

/* ---------- Шкода ---------- */
const center = (e, out = V()) => out.set(e.p.x, e.p.y + e.d.y, e.p.z);
function hit(e, mul, { proc = 1, col } = {}) {
  if (e.dead) return; let d = S.dmg * mul; const c = center(e), crit = Math.random() < S.crit;
  if (e.hp > e.max * .85) d *= 1 + cnt('needle') * .45; if (crit) d *= S.critMul;
  e.hp -= d; e.flash = .09; e.seen = 4; Sound.play(crit ? 'crit' : 'hit'); num(c.clone().setY(c.y + e.d.r), Math.round(d), col || (crit ? '#ffd65c' : '#fff6e0'), crit);
  if (cnt('leech')) heal(cnt('leech') * proc, true);
  if (proc) {
    const ch = (id, k) => cnt(id) && Math.random() < k * proc;
    if (ch('resin', cnt('resin') * .12)) { e.burn = 3; e.burnD = S.dmg * .5; }
    if (ch('storm', .18)) { let from = c, seen = [e]; for (let i = 0; i < 1 + cnt('storm') * 2; i++) { const n = nearest(from, 15, seen); if (!n) break; const to = center(n); G.tracers.push({ a: from.clone(), b: to, t: 0, life: .16, zig: 1 }); hit(n, .7, { proc: 0, col: '#8fd8ff' }); seen.push(n); from = to; } }
    if (ch('swarm', .11)) shot({ p: G.p.clone().setY(G.p.y + 2.6), v: V(rand(-5, 5), 10, rand(-5, 5)), mul: 1.8 * cnt('swarm'), mine: 1, home: 1, r: .28, col: '#d8ff8a', life: 4, proc: 0 });
    if (cnt('moon')) area(c, 4 + cnt('moon'), .45 * cnt('moon') * mul, 0, e);
  }
  if (e.hp <= 0) kill(e);
}
function area(p, r, mul, proc = 0, skip) { for (const e of [...G.foes]) if (e !== skip && !e.dead && center(e, tv).distanceTo(p) < r + e.d.r) hit(e, mul, { proc }); bit('puff', p, { v: V(), g: 0, s: r * .9, life: .14, grow: 2 }); }
function kill(e, quiet) {
  if (e.dead) return; e.dead = 1; const c = center(e); scene.remove(e.m); e.m.material.dispose(); Sound.play('kill'); burst(c, e.d.boss ? 40 : 9, '#fff3dc', e.d.boss ? 16 : 6, e.d.r * .75); burst(c, e.d.boss ? 20 : 4, '#ffd65c', 9, .5, 'star');
  if (quiet) return; G.kills++; const k = coeff(), g = Math.max(1, Math.round(e.d.cost * .62 * k ** 1.05 * S.gold * (e.elite ? 2.5 : 1) * (e.d.boss ? .6 : 1))); G.gold += g; num(c, '+' + g, '#ffc23c'); xp(e.d.cost * .6 * k * (e.elite ? 2 : 1));
  if (cnt('bloom')) G.later.push({ t: .12, f: () => { boom(c, 3.5); area(c, 6 + cnt('bloom'), 1.8 * cnt('bloom')); } });
  if (e.d.boss) { boom(c, 7); G.boss = G.boss.filter(b => b !== e); if (!G.boss.length) banner(e.d.name + ' подолано', G.charge < 100 ? 'Лишилося розпалити маяк' : ''); }
}
function xp(n) { G.xp += n; let need; while (G.xp >= (need = xpNeed())) { G.xp -= need; G.lvl++; stats(); heal(S.hp * .2); Sound.play('level'); burst(G.p.clone().setY(G.p.y + 1.5), 14, '#ffd65c', 8, .6, 'star'); num(G.p.clone().setY(G.p.y + 4), 'Рівень ' + G.lvl, '#ffd65c', 1); } }
const xpNeed = () => 22 * 1.42 ** (G.lvl - 1);
function heal(n, quiet) { const h = Math.min(n, S.hp - G.hp); if (h <= 0) return; G.hp += h; if (!quiet && h > 4) num(G.p.clone().setY(G.p.y + 3.5), '+' + Math.round(h), '#b9e08a'); }
function hurt(d, elite) {
  if (G.inv > 0 || G.ended) return; d *= 100 / (100 + S.armor); G.since = 0; G.hurt = .3; G.shake = Math.max(G.shake, .3); Sound.play('hurt'); if (elite === 'ember') G.burn = 3; if (elite === 'frost') G.slow = 2;
  const s = Math.min(G.shield, d); G.shield -= s; G.hp -= d - s; $('ouch').style.opacity = .75;
  if (G.hp <= 0) { if (cnt('heart')) { G.items.heart--; if (!G.items.heart) delete G.items.heart; renderBag(); G.hp = S.hp * .7; G.inv = 3; boom(G.p.clone().setY(G.p.y + 1), 7); area(G.p, 16, 8); banner('Серце маяка спалахнуло', 'Ти знову на ногах'); } else over(false); }
}
function nearest(p, r, skip = []) { let b = null, bd = r; for (const e of G.foes) { if (e.dead || skip.includes(e)) continue; const d = center(e, tv).distanceTo(p) - e.d.r; if (d < bd) { bd = d; b = e; } } return b; }

/* ---------- Снаряди, зони, хвилі ---------- */
function shot(o) { if (G.shots.length < 500) G.shots.push({ r: .4, life: 6, g: 0, dmg: 0, mul: 0, t: 0, ...o }); }
const zone = (x, z, r, t, dmg, elite) => G.zones.push({ x, z, r, t, max: t, dmg, elite });
const wave = (p, max, dmg, speed = 17) => G.waves.push({ x: p.x, z: p.z, y: p.y, r: 1, max, dmg, speed });
function lob(from, to, time, o) { const v = to.clone().sub(from).divideScalar(time); v.y += 11 * time; shot({ p: from.clone(), v, g: 22, life: time + 2, ...o }); }

/* ---------- Герой ---------- */
const fwd = (o = V()) => o.set(Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), Math.cos(look.yaw) * Math.cos(look.pitch));
function aim() {
  const o = cam.position, d = fwd(), skip = o.distanceTo(tv.copy(G.p).setY(G.p.y + 1.5)) - .5; let far = 130, foe = null;
  for (let t = skip; t < 130; t += 1.2) { tv.copy(o).addScaledVector(d, t); if (tv.y < world.ground(tv.x, tv.z) || world.colliders.some(c => !c.soft && tv.y < c.top && Math.hypot(c.x - tv.x, c.z - tv.z) < c.r)) { far = t; break; } }
  let score = 1e9; for (const e of G.foes) { if (e.dead) continue; center(e, tv).sub(o); const t = tv.dot(d); if (t < skip || t > far + e.d.r + 1) continue; const off = Math.sqrt(Math.max(0, tv.lengthSq() - t * t)) - e.d.r - (touch ? 1 + t * .11 : .35 + t * .008); if (off < 0 && t + off * 5 < score) { score = t + off * 5; foe = e; } }
  return { foe, p: foe ? center(foe) : o.clone().addScaledVector(d, far) };
}
const muzzle = () => { const r = V(-Math.cos(look.yaw), 0, Math.sin(look.yaw)); return G.p.clone().addScaledVector(r, 1.1).setY(G.p.y + 2.45); };
function spark(mul) { const a = aim(); G.tracers.push({ a: muzzle(), b: a.p.clone(), t: 0, life: clamp(a.p.distanceTo(G.p) / 170, .05, .3) }); if (a.foe) { hit(a.foe, mul); burst(a.p.clone().lerp(cam.position, .04), 2, '#ffd65c', 5, .45, 'star'); } else bit('puff', a.p, { s: .5, v: V(0, 1, 0), g: 0, life: .2 }); }
function skill(i) {
  if (G.cd[i] > 0 || G.ended) return; G.cd[i] = HERO.skills[i].cd * S.cdr;
  if (i === 1) { G.shoot = .35; const a = aim(), m = muzzle(), v = a.p.sub(m), d = v.length(); v.normalize().multiplyScalar(38); v.y += Math.min(d, 60) * .24; shot({ p: m, v, g: 18, mine: 1, mul: 3.8, aoe: 6.5, burn: 1, r: .5, col: '#ef6a4c', life: 5, proc: 1 }); Sound.play('dash'); }
  if (i === 2) { const m = moveDir(); if (!m.lengthSq()) m.copy(fwd()).setY(0).normalize(); G.dashDir.copy(m); G.dash = .22; G.inv = Math.max(G.inv, .4); G.v.y = Math.max(G.v.y, 2); burst(G.p.clone().setY(G.p.y + .6), 7, '#fff3dc', 5, .8); Sound.play('dash'); }
  if (i === 3) for (let k = 0; k < 14; k++) G.later.push({ t: k * .06, f: () => { G.shoot = .2; Sound.play('star'); shot({ p: G.p.clone().setY(G.p.y + 3), v: V(rand(-9, 9), rand(12, 18), rand(-9, 9)), mine: 1, home: 1, star: 1, mul: 1.7, r: .45, col: '#ffd65c', life: 5, proc: .5 }); } });
}
function moveDir() {
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y, r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x, s = Math.sin(look.yaw), c = Math.cos(look.yaw);
  const v = V(s * f - c * r, 0, c * f + s * r); if (v.lengthSq() > 1) v.normalize(); return v;
}
function jump() {
  if (mode !== 'play' || G.ended) return; if (G.ground) G.jumps = 0; else if (G.jumps === 0) G.jumps = 1; if (G.jumps >= S.jumps) return;
  if (G.jumps) burst(G.p, 6, '#fff3dc', 4, .6); G.jumps++; G.v.y = 11.5; G.ground = false; Sound.play('jump');
}
function hero(dt) {
  const m = moveDir(), firing = mouse.fire, sprint = (keys.ShiftLeft || keys.ShiftRight || (touch && Math.hypot(stick.x, stick.y) > .92)) && !firing;
  let sp = S.speed * (sprint ? 1.42 : 1) * (G.slow > 0 ? .6 : 1); const k = 1 - Math.exp(-dt * (G.ground ? 13 : 5));
  if (G.dash > 0) { G.dash -= dt; G.v.x = G.dashDir.x * 40; G.v.z = G.dashDir.z * 40; if (G.dash <= 0) { G.v.x *= .3; G.v.z *= .3; } bit('puff', G.p.clone().setY(G.p.y + 1.3), { s: 1, v: V(), g: 0, life: .25 }); }
  else { G.v.x = lerp(G.v.x, m.x * sp, k); G.v.z = lerp(G.v.z, m.z * sp, k); }
  G.v.y -= 27 * dt; const was = G.p.y; G.p.addScaledVector(G.v, dt); world.push(G.p, .5, was);
  const h = world.floor(G.p.x, G.p.z, was);
  if (G.p.y <= h || (G.ground && G.v.y <= 0 && G.p.y - h < .55)) { if (!G.ground && G.v.y < -9) { G.squash = 1; burst(G.p, 4, '#f3dcae', 4, .5); } G.p.y = h; G.v.y = 0; G.ground = true; G.jumps = 0; if (h > 1) G.safe.copy(G.p); } else G.ground = false;
  if (G.p.y < -17) { burst(G.p, 14, '#fff3dc', 9, .9); G.inv = 0; hurt(S.hp * .2); G.p.copy(G.safe).lerp(world.spawnPos, .12); G.p.y = world.floor(G.p.x, G.p.z, 60) + 3; G.v.set(0, 0, 0); G.inv = 1.5; }
  // Таймери
  for (let i = 1; i < 4; i++) G.cd[i] = Math.max(0, G.cd[i] - dt); for (const q of ['inv', 'slow', 'hurt', 'shoot']) G[q] = Math.max(0, G[q] - dt); G.squash = Math.max(0, G.squash - dt * 5); G.since += dt;
  heal(S.regen * dt * (G.since > 6 ? 2.2 : 1), true); if (G.since > 5) G.shield = Math.min(S.shield, G.shield + S.shield * dt * .6);
  if (G.burn > 0) { G.burn -= dt; G.hp = Math.max(1, G.hp - S.hp * .022 * dt); if (Math.random() < dt * 12) bit('puff', G.p.clone().setY(G.p.y + 1.5), { col: '#ff8a3c', s: .5, v: V(0, 3, 0), g: 0 }); }
  G.cd[0] -= dt; if (firing && G.cd[0] <= 0) { G.cd[0] = 1 / S.rate; G.shoot = .55; Sound.play('shoot'); spark(1); for (let i = 0; i < cnt('twin'); i++) G.later.push({ t: .07 * (i + 1), f: () => spark(.6) }); }
  if (mouse.alt) skill(1);
  // Світляки-супутники
  if (G.pals) { G.palT = (G.palT || 0) - dt * G.pals; if (G.palT <= 0) { const p = G.p.clone().setY(G.p.y + 3.4), n = nearest(p, 34); G.palT = .75; if (n) shot({ p, v: center(n).sub(p).normalize().multiplyScalar(30), mine: 1, home: 1, mul: .75, r: .22, col: '#d8ff8a', life: 3, proc: 0 }); } }
  // Мальована анімація: 24 кадри за секунду
  const hv = Math.hypot(G.v.x, G.v.z), side = -G.v.x * Math.cos(look.yaw) + G.v.z * Math.sin(look.yaw), ahead = G.v.x * Math.sin(look.yaw) + G.v.z * Math.cos(look.yaw); G.phase += hv * dt * 1.35; if (G.ground && hv > 3 && Math.random() < dt * (sprint ? 9 : 4)) bit('puff', G.p, { s: .45, v: V(0, 1.2, 0), g: 0, col: '#f3dcae', life: .3 });
  G.lean = lerp(G.lean, clamp(side / 11, -1, 1), 1 - Math.exp(-dt * 10)); if (Math.abs(side) > 1) G.dir = Math.sign(side);
  if ((heroTick -= dt) <= 0) { heroTick = 1 / 24; paintHero({ phase: G.phase, move: hv > 1.5 && G.ground, air: !G.ground, lean: G.lean + (G.dash > 0 ? Math.sign(side) * 1.5 : 0), back: G.shoot > 0 || ahead > -2, shoot: G.shoot, squash: G.squash, dash: G.dash > 0, hurt: G.hurt > 0, dir: G.dir }); }
}

/* ---------- Вороги ---------- */
const foePlane = new THREE.PlaneGeometry(1, 1).translate(0, .45, 0);
function spawn(type, p, elite) {
  const d = FOES[type]; if (!FRAMES[type]) drawFrames(type); const L = foeLevel() - 1, bossK = d.boss ? 1 + G.loop * .8 + G.lit * .25 : 1, hp = d.hp * (1 + L * .3) * (elite ? 3.2 : 1) * bossK;
  const mat = new THREE.MeshBasicMaterial({ map: FRAMES[type][0], alphaTest: .4, side: THREE.DoubleSide }), m = new THREE.Mesh(d.fly ? quad : foePlane, mat); scene.add(m);
  const e = { type, d, m, p: p.clone(), v: V(), hp, max: hp, dmg: d.dmg * (1 + L * .17) * (elite ? 1.4 : 1), elite, cd: rand(1, 2.5), wind: 0, act: '', t: rand(9), k: 0, flash: 0, atk: 0, burn: 0, seen: 0, born: .4, side: Math.random() < .5 ? -1 : 1, size: d.size * (elite ? 1.2 : 1) };
  if (d.fly) e.p.y = world.ground(p.x, p.z) + d.fly; G.foes.push(e); burst(center(e), d.boss ? 24 : 6, '#6f5a80', d.boss ? 12 : 5, d.r * .8); return e;
}
function near(min, max) { for (let i = 0; i < 24; i++) { const a = rand(TAU), r = rand(min, max), x = G.p.x + Math.sin(a) * r, z = G.p.z + Math.cos(a) * r; if (world.ground(x, z) > 1.5) return V(x, world.ground(x, z), z); } return world.spot(); }
function director(dt) {
  const k = coeff(); G.credits += dt * (1.15 + .85 * k) * (G.active >= 0 ? 1.35 : 1); if ((G.wave -= dt) > 0) return; G.wave = rand(4, 8); if (G.foes.length > 26) { G.credits = Math.min(G.credits, 60 * k); return; }
  const types = ['beetle', 'beetle', 'moth', 'snail', 'stag'].filter(t => k >= (FOES[t].min || 0) && FOES[t].cost <= G.credits), base = types.length && pick(types); if (!base) return;
  const at = near(20, 38); for (let i = 0; i < 6 && G.foes.length < 30; i++) { let c = FOES[base].cost, elite = null; if (k > 1.9 && G.credits > c * 4.5 && Math.random() < .5) { elite = pick(Object.keys(ELITES)); c *= 4; } if (c > G.credits) break; G.credits -= c; spawn(base, V(at.x + rand(-5, 5), at.y, at.z + rand(-5, 5)), elite); }
}
function foeShot(e, from, dir, sp, o = {}) { shot({ p: from.clone(), v: dir.clone().normalize().multiplyScalar(sp), dmg: e.dmg, elite: e.elite, r: .42, col: '#ef6a4c', life: 6, ...o }); }
function foe(e, dt) {
  e.t += dt; e.cd -= dt; e.flash -= dt; e.seen -= dt; e.atk -= dt; if (e.born > 0) { e.born -= dt; return; }
  if (e.burn > 0) { e.burn -= dt; e.hp -= e.burnD * dt * 2; if (Math.random() < dt * 9) bit('puff', center(e), { col: '#ff8a3c', s: .6, v: V(0, 3, 0), g: 0 }); if (e.hp <= 0) return kill(e); }
  const to = V(G.p.x - e.p.x, 0, G.p.z - e.p.z), dist = to.length() || .01; to.divideScalar(dist); const mv = V(), sp = e.d.speed * (e.elite ? 1.12 : 1), c = center(e), me = G.p.clone().setY(G.p.y + 1.4), touchD = Math.hypot(dist, Math.max(0, Math.abs(me.y - c.y) - e.d.r));
  if (e.wind > 0) { e.wind -= dt; e.atk = .1; if (e.wind <= 0) e.go?.(); }
  else if (e.rush > 0) { e.rush -= dt; e.atk = .1; mv.copy(e.rd).multiplyScalar(e.rs); if (touchD < e.d.r + 1 && !e.hitP) { e.hitP = 1; hurt(e.dmg, e.elite); } if (e.d.r > 1.5 && Math.random() < dt * 20) bit('puff', e.p, { s: 1.2, v: V(0, 2, 0), g: 0, col: '#f3dcae' }); }
  else if (e.d.boss) boss(e, dt, to, dist, mv, me, c);
  else if (e.type === 'beetle') { mv.copy(to).multiplyScalar(dist > 1.6 ? sp : 0); if (dist < 7 && e.cd < 0) { e.cd = rand(1.6, 2.4); e.wind = .42; e.go = () => { e.rush = .42; e.rs = 16; e.rd = to.clone(); e.hitP = 0; e.v.y = 6; }; } }
  else if (e.type === 'moth') { const w = clamp((dist - 15) / 5, -1, 1); mv.copy(to).multiplyScalar(w * sp).add(V(to.z, 0, -to.x).multiplyScalar(e.side * sp * .6)); if (dist < 34 && e.cd < 0) { e.cd = rand(2.2, 3.4); e.wind = .5; e.go = () => foeShot(e, center(e), G.p.clone().setY(G.p.y + 1.4).sub(center(e)), 19); } }
  else if (e.type === 'snail') { if (dist > 18) mv.copy(to).multiplyScalar(sp); if (dist < 42 && e.cd < 0) { e.cd = rand(3.2, 4.4); e.wind = .5; e.go = () => { const a = G.p.clone().addScaledVector(V(G.v.x, 0, G.v.z), .4), y = world.ground(a.x, a.z); a.y = Math.max(y, 0); lob(e.p.clone().setY(e.p.y + 3.8), a, 1.35, { r: .6, col: '#4a2f3c', dud: 1 }); zone(a.x, a.z, 4.2, 1.35, e.dmg, e.elite); Sound.play('dash'); }; } }
  else if (e.type === 'stag') { mv.copy(to).multiplyScalar(dist > 3.4 ? sp : 0); if (e.cd < 0) { if (dist < 7) { e.cd = 2.8; e.wind = .85; zone(e.p.x + to.x * 2.5, e.p.z + to.z * 2.5, 6.5, .85, e.dmg, e.elite); } else if (dist < 30) { e.cd = 4; e.wind = .7; e.go = () => { e.rush = .95; e.rs = 25; e.rd = V(G.p.x - e.p.x, 0, G.p.z - e.p.z).normalize(); e.hitP = 0; }; } } }
  // Рух
  for (const o of G.foes) if (o !== e && !o.dead) { const x = e.p.x - o.p.x, z = e.p.z - o.p.z, m = (e.d.r + o.d.r) * .85, q = x * x + z * z; if (q < m * m && q > .001 && e.d.r <= o.d.r + .1) { const l = Math.sqrt(q); mv.x += x / l * 5; mv.z += z / l * 5; } }
  if (e.stun > 0) { e.stun -= dt; mv.set(0, 0, 0); } e.v.x = lerp(e.v.x, mv.x, 1 - Math.exp(-dt * 8)); e.v.z = lerp(e.v.z, mv.z, 1 - Math.exp(-dt * 8)); const ox = e.p.x, oz = e.p.z; e.p.x += e.v.x * dt; e.p.z += e.v.z * dt;
  if (e.d.fly) { const h = Math.max(world.ground(e.p.x, e.p.z), 0) + e.d.fly + Math.sin(e.t * 2) * .7; e.p.y = lerp(e.p.y, h, 1 - Math.exp(-dt * 2)); }
  else { if (world.ground(e.p.x, e.p.z) < 0) { e.p.x = ox * .995; e.p.z = oz * .995; } world.push(e.p, Math.min(e.d.r, 1.6), e.p.y); e.v.y -= 25 * dt; e.p.y += e.v.y * dt; const h = world.ground(e.p.x, e.p.z); if (e.p.y < h || e.v.y <= 0 && e.p.y - h < .7) { e.p.y = h; e.v.y = 0; } }
}
// Кожен бос має власний набір атак; після половини здоров’я темп зростає
function boss(e, dt, to, dist, mv, me, c) {
  const mad = e.hp < e.max * .5, sp = e.d.speed; const w = clamp((dist - (e.type === 'queen' ? 20 : e.type === 'elder' ? 5 : 13)) / 5, -1, 1); mv.copy(to).multiplyScalar(w * sp); if (e.type !== 'elder') mv.add(V(to.z, 0, -to.x).multiplyScalar(e.side * sp * .5)); if (Math.random() < dt * .15) e.side *= -1;
  if (e.cd > 0) return; e.k++; e.cd = mad ? 1.9 : 2.9; const ring = (n, s, off = 0, y = 0) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + off; foeShot(e, center(e).setY(y || G.p.y + 1.3), V(Math.sin(a), 0, Math.cos(a)), s, { r: .55, col: '#e2795f' }); } Sound.play('star'); };
  const rain = (n, r) => { for (let i = 0; i < n; i++) G.later.push({ t: i * .16, f: () => { const x = G.p.x + (i ? rand(-9, 9) : 0), z = G.p.z + (i ? rand(-9, 9) : 0); if (world.ground(x, z) > -2) zone(x, z, r, 1, e.dmg); } }); };
  const fan = (rows) => { for (let r = 0; r < rows; r++) G.later.push({ t: r * .22, f: () => { if (e.dead) return; const d = G.p.clone().setY(G.p.y + 1.3).sub(center(e)).normalize(); for (let i = -2; i < 3; i++) foeShot(e, center(e), d.clone().applyAxisAngle(V(0, 1, 0), i * .14), 21, { col: '#ffb43c' }); Sound.play('shoot'); } }); };
  e.wind = .7;
  if (e.type === 'queen') { const k = e.k % 4; e.go = k === 1 ? () => fan(mad ? 5 : 3) : k === 2 ? () => { ring(18, 11); if (mad) G.later.push({ t: .5, f: () => ring(18, 11, .17) }); } : k === 3 ? () => rain(mad ? 9 : 6, 4) : () => { for (let i = 0; i < 3; i++) if (G.foes.length < 30) spawn('moth', near(12, 22)); }; }
  else if (e.type === 'elder') { const k = e.k % 3; if (k === 1) { e.wind = .9; e.go = () => { e.rush = 1.2; e.rs = 29; e.rd = V(G.p.x - e.p.x, 0, G.p.z - e.p.z).normalize(); e.hitP = 0; }; } else if (k === 2) e.go = () => { Sound.play('boom'); G.shake = .4; wave(e.p, 34, e.dmg); if (mad) G.later.push({ t: .65, f: () => wave(e.p, 34, e.dmg) }); }; else e.go = () => { for (let i = 0; i < (mad ? 9 : 6); i++) { const x = G.p.x + (i ? rand(-10, 10) : 0), z = G.p.z + (i ? rand(-10, 10) : 0), t = 1.2 + i * .1; lob(e.p.clone().setY(e.p.y + 7), V(x, Math.max(world.ground(x, z), 0), z), t, { r: .9, col: '#a56d56', dud: 1 }); zone(x, z, 4, t, e.dmg); } }; }
  else { const k = e.k % 5; e.go = k === 1 ? () => { ring(24, 13); G.later.push({ t: .4, f: () => ring(24, 13, .13) }); } : k === 2 ? () => rain(mad ? 12 : 8, 4.5) : k === 3 ? () => { burst(c, 26, '#6f5a80', 10, 1.6); const p = near(7, 12); e.p.copy(p); burst(center(e), 26, '#6f5a80', 10, 1.6); wave(p, 30, e.dmg, 15); Sound.play('boom'); } : k === 4 ? () => fan(mad ? 6 : 4) : () => { for (let i = 0; i < (mad ? 44 : 28); i++) G.later.push({ t: i * .07, f: () => { if (e.dead) return; for (const s of [0, Math.PI]) { const a = i * .42 + s; foeShot(e, center(e).setY(G.p.y + 1.3), V(Math.sin(a), 0, Math.cos(a)), 12, { r: .5, col: '#8f6fc0' }); } } }); }; }
}

/* ---------- Маяки, скрині, предмети ---------- */
function lightBeacon(i, on) { const u = world.beacons[i].userData; u.beam.visible = on; u.lamp.material.color.set(on ? 0xfff2b0 : 0x6f5a60); u.lamp.scale.setScalar(on ? 1.25 : 1); }
const BASE = { chest: 25, coffer: 62, altar: 18, nest: 45 }, LABEL = { chest: 'Відчинити скриню', coffer: 'Відчинити велику скриню', altar: 'Випробувати вдачу', nest: 'Прихистити світляка' };
function stock(n) { const k = coeff() ** 1.2, bag = ['chest', 'chest', 'chest', 'chest', 'coffer', 'altar', 'nest', 'chest']; for (let i = 0; i < n; i++) { const kind = i ? bag[i % bag.length] : 'chest', p = i < 2 ? near(13, 24) : world.spot(), m = PROPS[kind](); m.position.copy(p); m.rotation.y = rand(TAU); scene.add(m); G.things.push({ kind, p, m, cost: Math.round(BASE[kind] * k), tries: 0 }); } }
function roll(w) { let r = Math.random(), t = r < w[2] ? 2 : r < w[2] + w[1] ? 1 : 0; return pick(Object.keys(ITEMS).filter(i => ITEMS[i].r === t)); }
const TEX = {};
function drop(id, p, dir) { const m = new THREE.Mesh(quad, basic({ map: TEX[id] ||= itemTex(id), alphaTest: .5 })); m.scale.setScalar(1.7); scene.add(m); const a = dir ?? rand(TAU); G.drops.push({ id, m, t: 0, p: p.clone().setY(p.y + 1.5), v: V(Math.sin(a) * 4, 11, Math.cos(a) * 4) }); }
function take(d) { G.items[d.id] = cnt(d.id) + 1; stats(); renderBag(); Sound.play('item'); burst(d.p, 8, RARITY[ITEMS[d.id].r].color, 6, .6, 'star'); const it = ITEMS[d.id]; $('got').innerHTML = `<svg viewBox="0 0 24 24" style="background:${RARITY[it.r].color}">${it.icon}</svg><div><b>${it.name}</b><span>${it.desc}</span></div>`; $('got').classList.add('on'); clearTimeout(take.h); take.h = setTimeout(() => $('got').classList.remove('on'), 3400); }
let target = null;
function findTarget() {
  target = null; let bd = 4; for (const t of G.things) { const d = t.p.distanceTo(G.p); if (!t.used && d < bd) { bd = d; target = t; } }
  if (G.active < 0) world.beaconPos.forEach((p, i) => { if (!G.beacons[i] && Math.hypot(p.x - G.p.x, p.z - G.p.z) < 7) target = { kind: 'beacon', i }; });
}
function interact() {
  if (mode !== 'play' || !target || G.ended) return; const t = target;
  if (t.kind === 'beacon') { G.active = t.i; G.charge = 0; Sound.play('bell'); Sound.heat = 1; const list = G.loop ? [BOSSES[G.lit], pick(BOSSES)] : [BOSSES[G.lit]]; const p = world.beaconPos[t.i]; G.later.push({ t: 1.2, f: () => { Sound.play('boss'); G.shake = .6; for (const b of list) { const q = near(17, 24); G.boss.push(spawn(b, q)); } banner(FOES[list[0]].name, FOES[list[0]].sub); } }); zoneHint = 1; return; }
  if (G.gold < t.cost) { Sound.play('no'); num(t.p.clone().setY(t.p.y + 2.5), 'Бракує золота', '#ff9a84'); return; }
  G.gold -= t.cost; Sound.play('chest'); burst(t.p.clone().setY(t.p.y + 1), 8, '#ffd65c', 7, .6, 'star');
  if (t.kind === 'chest') { drop(roll([.77, .21, .02]), t.p); t.used = 1; } if (t.kind === 'coffer') { drop(roll([.05, .78, .17]), t.p); t.used = 1; }
  if (t.kind === 'nest') { G.pals++; t.used = 1; num(t.p.clone().setY(t.p.y + 3), 'Світляк летить з тобою', '#d8ff8a'); }
  if (t.kind === 'altar') { if (Math.random() < .5) { drop(roll([.58, .36, .06]), t.p); t.tries++; } else num(t.p.clone().setY(t.p.y + 3), 'Нічого', '#d9c8e0'); t.cost = Math.round(t.cost * 1.35); if (t.tries >= 2) t.used = 1; }
  if (t.used) t.m.children.forEach(m => { if (m.material === MAT.toon) m.material = MAT.used; });
}
let zoneHint = 0; MAT.used = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, color: 0x6f6472 });
const RAD = 21;
function beacons(dt) {
  if (G.active < 0) return; const p = world.beaconPos[G.active], inside = Math.hypot(p.x - G.p.x, p.z - G.p.z) < RAD; G.inside = inside; if (inside && G.charge < 100) { G.charge = Math.min(100, G.charge + dt * 100 / 50); if (G.charge === 100) { Sound.play('bell'); banner('Полум’я розгорілося', G.boss.length ? 'Тепер здолай боса' : ''); } }
  if (G.charge >= 100 && !G.boss.length && !G.later.length) {
    const i = G.active; G.beacons[i] = 1; G.active = -1; G.lit++; Sound.heat = 0; lightBeacon(i, true); Sound.play('bell'); boom(p.clone().setY(p.y + 12), 9); G.shots = G.shots.filter(s => s.mine); G.foes.forEach(e => kill(e, false)); G.foes = []; heal(S.hp * .5);
    const f = p.clone().add(V(-p.x, 0, -p.z).normalize().multiplyScalar(6.5)); drop(roll([0, 1, 0]), f, 0); drop(roll([0, .8, .2]), f, 2.1); drop(roll([0, 0, 1]), f, 4.2);
    if (G.lit === 3) { if (!G.loop) return void G.later.push({ t: 4, f: () => over(true) }); banner('Коло замкнулося', 'Маяки знову згасли'); G.later.push({ t: 3, f: relight }); }
    else { banner(`Маяк горить: ${G.lit} з 3`, 'На острові з’явилися нові скрині'); stock(9); }
  }
}
function relight() { G.loop++; G.lit = 0; G.beacons = [0, 0, 0]; [0, 1, 2].forEach(i => lightBeacon(i, false)); G.things = G.things.filter(t => !t.used || (scene.remove(t.m), false)); stock(12); }

/* ---------- Оновлення ---------- */
function step(dt) {
  G.t += dt; hero(dt); if (!G.ended) director(dt); for (const e of [...G.foes]) if (!e.dead) foe(e, dt); G.foes = G.foes.filter(e => !e.dead);
  for (const l of [...G.later]) if ((l.t -= dt) <= 0) { G.later.splice(G.later.indexOf(l), 1); l.f(); }
  const me = G.p.clone().setY(G.p.y + 1.5);
  G.shots = G.shots.filter(s => {
    s.life -= dt; s.t += dt; s.v.y -= s.g * dt; if (s.home && s.t > .3) { const n = nearest(s.p, 60); if (n) { const sp = Math.min(34, s.v.length() + 60 * dt); s.v.lerp(center(n).sub(s.p).normalize().multiplyScalar(sp), 1 - Math.exp(-dt * 9)).setLength(sp); } }
    s.p.addScaledVector(s.v, dt); let end = s.life <= 0, land = !end && !(s.home && s.t < .5) && s.p.y < world.ground(s.p.x, s.p.z);
    if (s.mine) { const e = G.foes.find(e => !e.dead && center(e, tv).distanceTo(s.p) < e.d.r + s.r + .1); if (e || land) { if (s.aoe) { boom(s.p, s.aoe * .6, '#ef6a4c'); for (const q of G.foes) if (!q.dead && center(q, tv).distanceTo(s.p) < s.aoe + q.d.r) { q.burn = 3; q.burnD = S.dmg * .5; } area(s.p, s.aoe, s.mul, 1); } else { if (e) hit(e, s.mul, { proc: s.proc }); burst(s.p, 3, s.col, 5, .5, 'star'); } return false; } }
    else if (!s.dud && s.p.distanceTo(me) < s.r + .75) { hurt(s.dmg, s.elite); burst(s.p, 4, s.col, 5, .5); return false; }
    if (land) { if (!s.dud) burst(s.p, 2, s.col, 3, .4); return false; } return !end;
  });
  G.zones = G.zones.filter(z => { if ((z.t -= dt) > 0) return true; const y = world.ground(z.x, z.z); boom(V(z.x, y + .8, z.z), z.r * .5); if (Math.hypot(G.p.x - z.x, G.p.z - z.z) < z.r && Math.abs(G.p.y - y) < 3.5) hurt(z.dmg, z.elite); return false; });
  G.waves = G.waves.filter(w => { w.r += w.speed * dt; const d = Math.hypot(G.p.x - w.x, G.p.z - w.z); if (!w.hit && Math.abs(d - w.r) < .9 && G.p.y - world.ground(G.p.x, G.p.z) < .9) { w.hit = 1; hurt(w.dmg); } return w.r < w.max; });
  G.drops = G.drops.filter(d => { d.t += dt; d.v.y -= 24 * dt; d.p.addScaledVector(d.v, dt); const h = world.ground(d.p.x, d.p.z) + 1.3; if (d.p.y < h) { d.p.y = h; d.v.set(0, 0, 0); } if (d.t > .7 && d.p.distanceTo(me) < 2.4) { take(d); scene.remove(d.m); d.m.material.dispose(); return false; } return true; });
  beacons(dt); findTarget(); world.setNight(clamp((G.t / 60 / 14) * .5 + (G.lit + G.loop * 3) * .24, 0, 1)); G.shake = Math.max(0, G.shake - dt * 1.4);
}
const RT = V();
function camera(dt) {
  const f = fwd(tw), portrait = innerWidth < innerHeight; RT.set(-Math.cos(look.yaw), 0, Math.sin(look.yaw)); const c = cam.position.copy(G.p); c.y += 3.1; c.addScaledVector(RT, portrait ? .7 : 1.7).addScaledVector(f, -7.2);
  const g = Math.max(world.ground(c.x, c.z), world.floor(c.x, c.z, 1e3) < G.p.y + 5 ? world.floor(c.x, c.z, 1e3) : -99) + .6; if (c.y < g) c.y = g; const k = calm ? 0 : G.shake; c.x += rand(-k, k); c.y += rand(-k, k) * .8; cam.lookAt(tv.copy(c).add(f));
}
function render(dt) {
  if (G) {
    heroMesh.visible = !(G.ended && G.hp <= 0) && (G.inv <= 0 || G.dash > 0 || Math.floor(T * 14) % 2 === 0); heroMesh.position.set(G.p.x, G.p.y + 1.86, G.p.z); heroMesh.rotation.set(0, look.yaw + Math.PI, 0); heroMesh.material.color.copy(world.tint).lerp(tc.set(0xffffff), .5);
    mark('shade', G.p.x, G.p.z, .95, INK);
    const fr = Math.floor(T * 14);
    for (const e of G.foes) {
      const d = e.d, m = e.m, dx = cam.position.x - e.p.x, dz = cam.position.z - e.p.z, a = Math.atan2(dx, dz), wob = Math.sin(e.t * 9) * .035, grow = e.born > 0 ? 1 - e.born / .4 : 1, wd = e.wind > 0 ? .14 : e.rush > 0 ? -.1 : 0, sx = e.size * (1 + wob + wd) * (e.v.x * Math.cos(a) - e.v.z * Math.sin(a) < 0 ? -1 : 1);
      m.position.copy(e.p); m.rotation.y = a; m.scale.set(sx * Math.max(.05, grow), e.size * (1 - wob - wd) * Math.max(.05, grow), 1); m.material.map = FRAMES[e.type][e.atk > 0 ? 8 + fr % 2 : (fr + (e.t * 0 | 0)) % 8];
      if (e.flash > 0) d.boss ? m.material.color.setRGB(1.5, 1.4, 1.3) : m.material.color.setRGB(6, 6, 5); else { m.material.color.copy(world.tint).lerp(tc.set(0xffffff), .35); if (e.elite) m.material.color.multiply(tc.set(ELITES[e.elite].color)).multiplyScalar(1.25); }
      mark('shade', e.p.x, e.p.z, d.r * 1.15, INK); if (e.elite && Math.random() < dt * 5) bit('puff', center(e), { col: e.elite === 'ember' ? '#ff8a3c' : '#c8f0ff', s: .5, v: V(0, 2.4, 0), g: 0 });
    }
    for (const q of G.things) mark('shade', q.p.x, q.p.z, 1.3, INK); for (const c of world.colliders) if (c.sh && Math.hypot(c.x - G.p.x, c.z - G.p.z) < 60) mark('shade', c.x, c.z, c.sh, INK, .06);
    for (const s of G.shots) { if (s.star) { card('star', s.p, 1.5, s.col, s.t * 9); continue; } const pulse = s.mine ? 1 : 1 + Math.sin(s.t * 18) * .12; ball(s.p, s.r * pulse, s.col, tw.copy(s.v).normalize(), s.dud ? 1 : 1.5); if (!s.mine && !s.dud) { tv.copy(s.p).lerp(cam.position, .012); card('puff', tv, s.r * 1.1, '#fff6e0'); } if (s.dud && Math.random() < dt * 22) bit('puff', s.p, { s: .5, v: V(), g: 0, life: .35 }); }
    G.tracers = G.tracers.filter(q => { q.t += dt; const k = q.t / q.life; if (k > 1) return false; if (q.zig) { for (let i = 0; i <= 10; i++) card('star', V().lerpVectors(q.a, q.b, i / 10).add(V(rand(-.4, .4), rand(-.4, .4), rand(-.4, .4))), .7, '#a8e4ff', rand(TAU)); } else { const dir = V().subVectors(q.b, q.a).normalize(); ball(V().lerpVectors(q.a, q.b, k), .16, '#ffd65c', dir, 6); } return true; });
    G.bits = G.bits.filter(b => { b.t += dt; const k = b.t / b.life; if (k > 1) return false; b.v.y -= b.g * dt; b.p.addScaledVector(b.v, dt); card(b.kind, b.p, b.s * (b.grow ? .6 + k * .6 : k < .2 ? .5 + k * 2.5 : 1.2 - k), b.col, b.rot + b.spin * b.t * .4); return true; });
    for (const z of G.zones) { const k = 1 - z.t / z.max, n = Math.round(z.r * 5); for (let i = 0; i < n; i++) { const a = i / n * TAU + T; mark('flat', z.x + Math.sin(a) * z.r, z.z + Math.cos(a) * z.r, .26, '#d23c30', .14); } for (let i = 0; i < n; i++) { const a = i / n * TAU - T; mark('flat', z.x + Math.sin(a) * z.r * k, z.z + Math.cos(a) * z.r * k, .2, '#fff0c8', .16); } }
    for (const w of G.waves) { const n = Math.min(80, Math.round(w.r * 5)); for (let i = 0; i < n; i++) { const a = i / n * TAU, x = w.x + Math.sin(a) * w.r, z = w.z + Math.cos(a) * w.r, y = world.ground(x, z); if (y > 0) card('puff', tv.set(x, y + .45, z), 1.15, i % 2 ? '#fff3dc' : '#ef8a5c', i); } }
    if (G.active >= 0) { const p = world.beaconPos[G.active], n = 90, on = G.charge / 100 * n; for (let i = 0; i < n; i++) { const a = i / n * TAU + T * .05; mark('flat', p.x + Math.sin(a) * RAD, p.z + Math.cos(a) * RAD, .42, i < on ? '#ffc23c' : '#fff6e0', .14); } }
    for (const d of G.drops) { d.m.position.copy(d.p).setY(d.p.y + Math.sin(d.t * 3) * .15); d.m.quaternion.copy(cam.quaternion); mark('shade', d.p.x, d.p.z, .7, INK); if (Math.random() < dt * 3) bit('star', d.p, { s: .4, col: RARITY[ITEMS[d.id].r].color, v: V(rand(-1, 1), 3, rand(-1, 1)), g: 2 }); }
    for (let i = 0; i < Math.min(G.pals, 10); i++) { const a = T * 1.6 + i / G.pals * TAU; ball(tw.set(G.p.x + Math.sin(a) * 1.8, G.p.y + 3.2 + Math.sin(T * 4 + i) * .3, G.p.z + Math.cos(a) * 1.8).clone(), .2, '#e8ff9a'); }
  }
  for (const b of Object.values(B)) b.flush(); world.update(cam.position, look.yaw, T); renderer.render(scene, cam);
}

/* ---------- Інтерфейс ---------- */
const set = (id, v) => { const e = $(id); if (e._v !== v) { e._v = v; e.textContent = v; } }, bar = (id, k) => { const v = (clamp(k, 0, 1) * 100).toFixed(1) + '%', e = $(id); if (e._w !== v) { e._w = v; e.style.width = v; } };
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function banner(a, b) { const e = $('banner'); e.innerHTML = `<b>${a}</b><span>${b || ''}</span>`; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function renderBag() { const h = Object.entries(G.items).sort((a, b) => ITEMS[b[0]].r - ITEMS[a[0]].r).map(([id, n]) => `<i style="background:${RARITY[ITEMS[id].r].color}"><svg viewBox="0 0 24 24">${ITEMS[id].icon}</svg>${n > 1 ? `<em>${n}</em>` : ''}</i>`).join(''); $('bag').innerHTML = h; }
const bagList = () => Object.entries(G.items).map(([id, n]) => { const i = ITEMS[id]; return `<li><svg viewBox="0 0 24 24" style="background:${RARITY[i.r].color}">${i.icon}</svg><div><b>${i.name}${n > 1 ? ' ×' + n : ''}</b><span>${i.desc}</span></div></li>`; }).join('') || '<li><div><span>Поки порожньо. Предмети лежать у скринях.</span></div></li>';
function ui() {
  set('hpt', `${Math.max(0, Math.ceil(G.hp))} / ${Math.round(S.hp)}${G.shield > 1 ? ' +' + Math.round(G.shield) : ''}`); bar('hp', G.hp / S.hp); bar('sh', G.shield / S.hp); bar('xp', G.xp / xpNeed()); set('lvl', G.lvl); set('gold', G.gold); set('time', time(G.t));
  const n = Math.log(coeff()) / Math.log(1.6), i = Math.min(NIGHT.length - 1, Math.floor(n)); set('night', NIGHT[i]); bar('nightbar', n - i); $('ouch').style.opacity = Math.max(G.hp < S.hp * .25 ? .35 : 0, $('ouch').style.opacity - .03);
  for (let k = 0; k < 4; k++) { const c = k ? G.cd[k] : 0; $('cd' + k).style.height = k ? clamp(c / (HERO.skills[k].cd * S.cdr), 0, 1) * 100 + '%' : 0; set('ct' + k, c > .05 ? Math.ceil(c) : ''); }
  let q = `Маяки: ${G.lit} з 3. Шукай наступний`; if (G.active >= 0) q = G.charge < 100 ? (G.inside ? `Розпалюємо маяк: ${Math.floor(G.charge)}%` : `Повернись у коло маяка: ${Math.floor(G.charge)}%`) : 'Здолай боса'; if (G.lit === 3) q = 'Усі маяки горять!'; set('quest', q);
  const b = G.boss; $('boss').hidden = !b.length; if (b.length) { set('bname', b.map(x => x.d.name).join(' і ')); bar('bhp', b.reduce((s, x) => s + Math.max(0, x.hp), 0) / b.reduce((s, x) => s + x.max, 0)); }
  const t = target; $('use').hidden = !t; if (t) { const l = t.kind === 'beacon' ? 'Запалити маяк' : LABEL[t.kind]; set('uset', l); set('usec', t.cost ? t.cost + ' золота' : ''); $('usec').className = t.cost > G.gold ? 'poor' : ''; }
}
function overlay(dt) {
  const w = innerWidth, h = innerHeight; hc.clearRect(0, 0, w, h); if (!G || mode === 'title' || mode === 'over') return; const pr = p => { tv.copy(p).project(cam); return { x: (tv.x + 1) / 2 * w, y: (1 - tv.y) / 2 * h, ok: tv.z < 1 }; };
  hc.lineJoin = 'round'; hc.textAlign = 'center';
  for (const e of G.foes) if (e.seen > 0 && !e.d.boss) { const p = pr(center(e).setY(e.p.y + (e.d.fly ? e.size * .45 : e.size * .95))); if (!p.ok) continue; const W = 44 + e.d.r * 8; hc.fillStyle = INK; hc.fillRect(p.x - W / 2 - 3, p.y - 5, W + 6, 11); hc.fillStyle = e.elite ? '#8fd8ff' : '#ef6a4c'; hc.fillRect(p.x - W / 2, p.y - 2, W * clamp(e.hp / e.max, 0, 1), 5); }
  G.nums = G.nums.filter(n => { n.t += dt; if (n.t > .85) return false; const p = pr(n.p), k = n.t / .85; if (!p.ok) return true; hc.globalAlpha = k > .7 ? (1 - k) / .3 : 1; hc.font = `${(n.big ? 28 : 20) * (k < .15 ? 1.4 - k * 2.6 : 1)}px Lobster,cursive`; hc.lineWidth = 5; hc.strokeStyle = INK; hc.strokeText(n.txt, p.x + n.x, p.y - k * 46); hc.fillStyle = n.col; hc.fillText(n.txt, p.x + n.x, p.y - k * 46); hc.globalAlpha = 1; return true; });
  world.beaconPos.forEach((b, i) => { if (G.beacons[i] || (G.active >= 0 && G.active !== i)) return; const d = Math.hypot(b.x - G.p.x, b.z - G.p.z); if (d < 16) return; const q = b.clone().setY(b.y + 19); tw.copy(q).sub(cam.position); if (tw.dot(fwd()) < 1) return; const p = pr(q); if (p.x < -20 || p.x > w + 20) return; const y = clamp(p.y, 84, h - 150); hc.beginPath(); hc.moveTo(p.x - 9, y - 9); hc.lineTo(p.x + 9, y - 9); hc.lineTo(p.x, y + 5); hc.closePath(); hc.fillStyle = '#ffd65c'; hc.lineWidth = 4; hc.strokeStyle = INK; hc.stroke(); hc.fill(); hc.font = '700 14px "Balsamiq Sans",sans-serif'; hc.strokeText(Math.round(d) + ' м', p.x, y - 16); hc.fillStyle = '#fff6e0'; hc.fillText(Math.round(d) + ' м', p.x, y - 16); });
  if (mode === 'play') { const x = w / 2, y = h / 2; for (const [l, c] of [[6, INK], [2.6, '#fff6e0']]) { hc.strokeStyle = c; hc.lineWidth = l; hc.beginPath(); hc.arc(x, y, 11 + G.shoot * 8, 0, TAU); hc.stroke(); hc.beginPath(); hc.arc(x, y, .6, 0, TAU); hc.stroke(); } }
}
const show = id => { for (const s of ['title', 'pause', 'end']) $(s).hidden = s !== id; $('play').hidden = mode !== 'play'; };
let locked = false;
function lock() { if (touch) return; try { const r = $('view').requestPointerLock(); r?.catch?.(() => { }); } catch { } }
function start() { Sound.start(); newRun(); mode = 'play'; show(); lock(); }
function pause() { if (mode !== 'play' || G.ended) return; mode = 'pause'; mouse.fire = mouse.alt = false; for (const k in keys) keys[k] = false; $('items').innerHTML = bagList(); show('pause'); if (document.pointerLockElement) document.exitPointerLock(); }
function resume() { mode = 'play'; show(); lock(); }
function over(win) {
  if (G.ended) return; G.ended = true; G.win = win; mouse.fire = mouse.alt = false; Sound.heat = 0; Sound.play(win ? 'bell' : 'over'); if (!win) { G.hp = 0; boom(G.p.clone().setY(G.p.y + 1.5), 5); } const score = Math.round(G.kills * 10 + (G.lit + G.loop * 3) * 1000 + G.t); const rec = score > best; if (rec) { best = score; try { localStorage.lampBest = best; } catch { } }
  setTimeout(() => { mode = 'over'; if (document.pointerLockElement) document.exitPointerLock(); $('endt').textContent = win ? 'Світло перемогло!' : 'Полум’я згасло'; $('ends').textContent = win ? 'Три маяки горять, і кораблі знову бачать берег.' : `Ніч дійшла до стадії «${$('night').textContent}».`; $('stats').innerHTML = [['Час', time(G.t)], ['Маяки', G.lit + G.loop * 3], ['Вороги', G.kills], ['Рівень', G.lvl], ['Предмети', Object.values(G.items).reduce((a, b) => a + b, 0)], [rec ? 'Новий рекорд' : 'Рахунок', score]].map(([a, b]) => `<div><dd>${b}</dd><dt>${a}</dt></div>`).join(''); $('more').hidden = !win; show('end'); }, win ? 600 : 1500);
}
$('start').onclick = start; $('again').onclick = start; $('resume').onclick = resume; $('quit').onclick = () => { mode = 'title'; title(); }; $('home').onclick = () => { mode = 'title'; title(); };
$('more').onclick = () => { G.ended = false; relight(); resume(); banner('Безкінечна ніч', 'Маяки згасли, а боси зібрали друзів'); };
const muteTxt = () => $('mute').textContent = Sound.muted ? 'Увімкнути звук' : 'Вимкнути звук'; $('mute').onclick = () => { Sound.mute(); muteTxt(); };
$('sens').value = sens; $('sens').oninput = e => { sens = +e.target.value; try { localStorage.lampSens = sens; } catch { } };
$('skills').innerHTML = HERO.skills.map((s, i) => `<div data-s="${i}"><u id="cd${i}"></u><svg viewBox="0 0 24 24">${['<path d="M12 1l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z"/>', '<path d="M9 1h6v5l4 5v11H5V11l4-5z"/>', '<path d="M2 5h9l-2 3H2zM1 10h8l-2 3H1zM3 15h6l-2 3H3zM12 3l10 9-10 9 3-9z"/>', '<path d="M17 1l2 5 5 1-4 3 1 5-4-3-5 3 2-5-4-4h5zM10 11L2 22M6 9l-5 7M15 16l-4 6" stroke="currentColor" stroke-width="2.4"/>'][i]}</svg><b id="ct${i}"></b><kbd>${s.key}</kbd></div>`).join('');
$('how').innerHTML = [['WASD', 'біг, Shift — швидше'], ['Пробіл', 'стрибок'], ...HERO.skills.map(s => [s.key, s.name.toLowerCase()]), ['E', 'взаємодія'], ['Esc', 'пауза й предмети']].map(([k, v]) => `<li><kbd>${k}</kbd>${v}</li>`).join('');

addEventListener('keydown', e => { if (mode === 'title' && e.code === 'Enter' && document.activeElement === document.body) start(); if (mode === 'pause' && !e.repeat && (e.code === 'KeyP' || e.code === 'Tab')) { e.preventDefault(); return resume(); } if (mode !== 'play') return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; keys[e.code] = true; if (e.code === 'Space') jump(); if (e.code === 'KeyE') interact(); if (e.code === 'KeyQ') skill(2); if (e.code === 'KeyR') skill(3); if (e.code === 'KeyF') skill(1); if (['Escape', 'KeyP', 'Tab'].includes(e.code)) pause(); if (e.code === 'KeyM') { Sound.mute(); muteTxt(); } });
addEventListener('keyup', e => keys[e.code] = false); addEventListener('blur', () => pause());
document.addEventListener('pointerlockchange', () => { const l = !!document.pointerLockElement; if (locked && !l) pause(); locked = l; });
const turn = (x, y, k) => { look.yaw -= x * k * sens; look.pitch = clamp(look.pitch - y * k * sens, -1.1, 1.1); };
if (!touch) {
  $('view').addEventListener('mousedown', e => { if (mode !== 'play') return; if (!locked) lock(); if (e.button === 0) mouse.fire = true; if (e.button === 2) mouse.alt = true; });
  addEventListener('mouseup', e => { if (e.button === 0) mouse.fire = false; if (e.button === 2) mouse.alt = false; });
  // Без захоплення курсора (деякі вбудовані вікна) камера все одно слухає мишу
  addEventListener('mousemove', e => { if (mode === 'play') turn(clamp(e.movementX, -200, 200), clamp(e.movementY, -200, 200), .0023); }); addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
} else {
  document.body.classList.add('touch'); let L = null, R = null; const v = $('view');
  v.addEventListener('pointerdown', e => { if (mode !== 'play') return; v.setPointerCapture(e.pointerId); if (e.clientX < innerWidth * .42 && !L) { L = { id: e.pointerId, x: e.clientX, y: e.clientY }; $('stick').style.cssText = `left:${L.x}px;top:${L.y}px;opacity:1`; } else if (!R) R = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
  v.addEventListener('pointermove', e => { if (L?.id === e.pointerId) { let x = (e.clientX - L.x) / 52, y = (e.clientY - L.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; $('nub').style.transform = `translate(${x * 40}px,${y * 40}px)`; } if (R?.id === e.pointerId) { turn(e.clientX - R.x, e.clientY - R.y, .006); R.x = e.clientX; R.y = e.clientY; } });
  const up = e => { if (L?.id === e.pointerId) { L = null; stick.x = stick.y = 0; $('nub').style.transform = ''; $('stick').style.opacity = 0; } if (R?.id === e.pointerId) R = null; }; v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
  document.querySelectorAll('#skills div').forEach(b => { const i = +b.dataset.s; b.addEventListener('pointerdown', e => { e.preventDefault(); if (i) skill(i); else { mouse.fire = !mouse.fire; b.classList.toggle('hold', mouse.fire); } }); });
  $('hop').addEventListener('pointerdown', jump); $('halt').addEventListener('click', pause);
}
$('use').addEventListener('pointerdown', e => { e.preventDefault(); interact(); });

/* ---------- Титул і головний цикл ---------- */
function title() { show('title'); $('best').textContent = best ? `Рекорд: ${best}` : ''; if (G) { G.foes.forEach(e => scene.remove(e.m)); G.drops.forEach(d => scene.remove(d.m)); G.things.forEach(t => scene.remove(t.m)); G = null; } hc.clearRect(0, 0, innerWidth, innerHeight); world.setNight(.12); world.beacons.forEach((b, i) => lightBeacon(i, i === 0)); }
function titleShot() {
  const b = world.beaconPos[0], back = V(-b.x, 0, -b.z).normalize(), side = V(back.z, 0, -back.x), wide = innerWidth > innerHeight, h = b.clone().addScaledVector(back, 15).addScaledVector(side, wide ? 2.6 : 0), c = h.clone().addScaledVector(back, wide ? 7.4 : 9.5).addScaledVector(side, wide ? -2.2 : 0); h.y = world.ground(h.x, h.z); c.y = world.ground(c.x, c.z) + 1.5; cam.position.copy(c); cam.position.y += Math.sin(T * .6) * .06;
  look.yaw = Math.atan2(-back.x, -back.z); look.pitch = wide ? .1 : -.13; cam.lookAt(tv.copy(c).add(fwd())); heroMesh.visible = true; heroMesh.position.set(h.x, h.y + 1.86, h.z); heroMesh.rotation.set(0, look.yaw + Math.PI, 0); heroMesh.material.color.set(0xffffff); mark('shade', h.x, h.z, 1, INK);
  if ((heroTick -= 1 / 60) <= 0) { heroTick = 1 / 24; paintHero({ dir: -1 }); }
}
let last = performance.now(), slow = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = Math.min(raw, .05); last = now; if (mode !== 'pause') T += dt;
  if (mode === 'title') titleShot(); else { if (mode === 'play') { step(dt); if (G) ui(); } camera(dt); }
  render(mode === 'pause' ? 0 : dt); overlay(mode === 'pause' ? 0 : dt);
  // Якщо кадри повільні, зменшуємо роздільність
  slow += raw; if (++frames === 50) { if (slow / 50 > 1 / 36 && ratio > .7 && !document.hidden) { ratio = Math.max(.7, ratio * .82); resize(); } slow = frames = 0; }
}
muteTxt(); title(); requestAnimationFrame(frame);
// Кадри ворогів малюються по одному, щоб титул з’явився миттєво
Object.keys(FOES).forEach((t, i) => setTimeout(() => FRAMES[t] || drawFrames(t), 300 + i * 120));
