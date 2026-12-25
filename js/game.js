'use strict';
const cam = new THREE.PerspectiveCamera(58, 1, .12, 420), hud = $('over'), hc = hud.getContext('2d');
let gfx, world, scene, heroMesh, mateMesh, bodies, propMat, usedMat, relicMat;

function resize() { const w = innerWidth, h = innerHeight; cam.aspect = w / h; cam.fov = w < h ? 74 : 58; cam.updateProjectionMatrix(); gfx?.resize(w, h); const d = Math.min(devicePixelRatio || 1, 2); hud.width = w * d; hud.height = h * d; hc.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', resize);
const tv = V(), tw = V(), hex = {}, col3 = c => hex[c] ||= new THREE.Color(c).convertSRGBToLinear().toArray();

/* ---------- Джерела світла: щокадру лишаються найважливіші ---------- */
let lights = [];
const light = (x, y, z, r, R, G_, B, k = 1) => lights.push({ x, y, z, r, c: [R * k, G_ * k, B * k], w: k * (R + G_ + B) / (30 + (x - cam.position.x) ** 2 + (y - cam.position.y) ** 2 + (z - cam.position.z) ** 2) * (r / 14) });
function sendLights() { lights.sort((a, b) => b.w - a.w); const n = U.ln.value = Math.min(MAXL, lights.length); for (let i = 0; i < n; i++) { const l = lights[i]; U.lp.value[i].set(l.x, l.y, l.z, l.r); U.lc.value[i].set(...l.c); } }
const glow = [0, 0, 0]; function lit(p) { const m = U.moonC.value, a = U.amb.value; glow[0] = m.r * .1 + a.r * .7; glow[1] = m.g * .1 + a.g * .7; glow[2] = m.b * .1 + a.b * .7; for (let i = 0; i < Math.min(8, lights.length); i++) { const l = lights[i], d = (l.x - p.x) ** 2 + (l.y - p.y) ** 2 + (l.z - p.z) ** 2, k = .1 / (d + 1) * clamp(1 - d / (l.r * l.r), 0, 1); glow[0] += l.c[0] * k; glow[1] += l.c[1] * k; glow[2] += l.c[2] * k; } return glow; }
const spk = (p, s, c, a = 1) => { const q = col3(c); gfx.puff(1, p.x, p.y, p.z, s, q[0] * 3, q[1] * 3, q[2] * 3, a); };

/* ---------- Стан ---------- */
let G = null, mode = 'title', T = 0;
let S = {};
const keys = {}, mouse = { fire: false, alt: false }, look = { yaw: 0, pitch: .05 }, stick = { x: 0, y: 0 };
let sens = 1, best = 0; try { sens = +localStorage.lampSens || 1; best = +localStorage.lampBest || 0; } catch { }

const gone = m => { scene.remove(m); if (m.isSkinnedMesh) { m.skeleton.dispose(); m.material.dispose(); } };
function clearRun() { if (G) for (const l of [G.foes, G.drops, G.things, G.corpses]) l.forEach(x => gone(x.m)); }

function newRun() {
  leaveTitle();
  clearRun();
  G = { t: 0, p: world.spawnPos.clone(), v: V(), safe: world.spawnPos.clone(), ground: true, jumps: 0, hp: 0, shield: 0, since: 9, inv: 0, dash: 0, dashDir: V(), slow: 0, burn: 0, hurt: 0,
    gold: 0, xp: 0, lvl: 1, kills: 0, items: {}, pals: 0, cd: [0, 0, 0, 0], shoot: 0, phase: 0, squash: 0, lean: 0, yaw: .5, kick: 0, shake: 0,
    foes: [], shots: [], bits: [], tracers: [], drops: [], things: [], zones: [], waves: [], later: [], nums: [], corpses: [], credits: 14, wave: 3,
    lit: 0, loop: 0, charge: 0, active: -1, boss: [], beacons: [0, 0, 0], ended: false };
  [0, 1, 2].forEach(i => lightBeacon(i, false)); stats(); G.hp = S.hp; if (!Net.guest) stock(17); G.live = 1; if (Net.on) { G.p.x += Net.host ? 1 : -1; mate = null; } look.yaw = .5; look.pitch = .02;
  document.querySelectorAll('#bag button').forEach(x => x.remove()); renderBag();
  banner(MAP.name, 'Запали три маяки, поки місяць не напився крові');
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
function bit(kind, p, o = {}) { if (G && G.bits.length < 900) G.bits.push({ kind, p: p.clone(), v: o.v || V(rand(-3, 3), rand(1, 5), rand(-3, 3)), g: o.g ?? 6, t: 0, life: o.life || rand(.35, .7), s: o.s || .5, col: o.col || (kind === 'star' ? '#ffd9a0' : 'smoke'), rot: rand(TAU), spin: rand(-6, 6), grow: o.grow ?? 0 }); }
function burst(p, n, col, sp = 6, s = .55, kind = 'puff') { for (let i = 0; i < n; i++) bit(kind, p, { col, s: (kind === 'star' ? Math.min(s, .16) : s) * rand(.6, 1.4), v: V(rand(-1, 1), rand(-.3, 1), rand(-1, 1)).normalize().multiplyScalar(sp * rand(.4, 1)), g: kind === 'star' ? 9 : 1, life: rand(.3, .65) }); }
function boom(p, r, col = '#ff9030') { Sound.play('boom'); bit('star', p, { v: V(), g: 0, s: r * 1.5, life: .16, col: '#ffb060', grow: 3 }); bit('light', p, { v: V(), g: 0, s: r * 4, life: .45, col }); for (let i = 0; i < 9; i++) bit('fire', p, { v: V(rand(-1, 1), rand(.1, 1), rand(-1, 1)).multiplyScalar(r * 1.5), g: -2, s: r * rand(.3, .55), life: rand(.25, .5) }); burst(p, 7 + r, 'smoke', r * 1.7, r * .55); burst(p, 14, '#ff9a40', r * 3.4, .16, 'star'); G.shake = Math.max(G.shake, clamp(1.2 - p.distanceTo(G.p) / 30, 0, .5)); }
const num = (p, txt, col, big) => { if (G.nums.length < 60) G.nums.push({ p: p.clone(), txt, col, big, t: 0, x: rand(-16, 16) }); };

/* ---------- Шкода ---------- */
const center = (e, out = V()) => out.set(e.p.x, e.p.y + e.d.y, e.p.z);
function hit(e, mul, { proc = 1, col } = {}) {
  if (e.dead) return; let d = S.dmg * mul; const c = center(e), crit = Math.random() < S.crit;
  if (e.hp > e.max * .85) d *= 1 + cnt('needle') * .45; if (crit) d *= S.critMul;
  e.hp -= d; if (Net.guest) { Net.hits[e.id] = (Net.hits[e.id] || 0) + d; e.hp = Math.max(1, e.hp); } e.flash = .09; e.seen = 4; Sound.play(crit ? 'crit' : 'hit'); num(c.clone().setY(c.y + e.d.r), Math.round(d), col || (crit ? '#f0b050' : '#e6dcc6'), crit);
  if (cnt('leech')) heal(cnt('leech') * proc, true);
  if (proc) {
    const ch = (id, k) => cnt(id) && Math.random() < k * proc;
    if (ch('resin', cnt('resin') * .12)) scorch(e);
    if (ch('storm', .18)) { let from = c, seen = [e]; for (let i = 0; i < 1 + cnt('storm') * 2; i++) { const n = nearest(from, 15, seen); if (!n) break; const to = center(n); G.tracers.push({ a: from.clone(), b: to, t: 0, life: .16, zig: 1 }); hit(n, .7, { proc: 0, col: '#90c0ff' }); seen.push(n); from = to; } }
    if (ch('swarm', .11)) shot({ p: G.p.clone().setY(G.p.y + 2.6), v: V(rand(-5, 5), 10, rand(-5, 5)), mul: 1.8 * cnt('swarm'), mine: 1, home: 1, r: .28, col: '#a0e0ff', life: 4, proc: 0 });
    if (cnt('moon')) area(c, 4 + cnt('moon'), .45 * cnt('moon') * mul, 0, e);
  }
  if (e.hp <= 0) kill(e);
}
const scorch = e => { e.burn = 3; e.burnD = S.dmg * .5; if (Net.guest) Net.send('burn', e.id, e.burnD); };
function area(p, r, mul, proc = 0, skip) { for (const e of [...G.foes]) if (e !== skip && !e.dead && center(e, tv).distanceTo(p) < r + e.d.r) hit(e, mul, { proc }); bit('light', p, { v: V(), g: 0, s: r * 2, life: .2, col: '#ffa050' }); }
function kill(e, quiet) {
  if (e.dead) return; e.dead = 1; if (e.id !== undefined) cast('kill', e.id); const c = center(e); if (e.m) G.corpses.push({ m: e.m, t: 0, y: e.p.y, vy: 0, fly: e.d.fly, r: e.d.r, x: e.p.x, z: e.p.z }); while (G.corpses.length > 9) gone(G.corpses.shift().m); Sound.play('kill'); burst(c, e.d.boss ? 30 : 6, 'smoke', e.d.boss ? 9 : 3, e.d.r * .9); burst(c, e.d.boss ? 60 : 12, '#ff7a30', 7, .12, 'star');
  if (quiet) return; G.kills++; const k = coeff(), g = Math.max(1, Math.round(e.d.cost * .62 * k ** 1.05 * S.gold * (e.elite ? 2.5 : 1) * (e.d.boss ? .6 : 1))); G.gold += g; num(c, '+' + g, '#d9a441'); xp(e.d.cost * .6 * k * (e.elite ? 2 : 1));
  if (cnt('bloom')) G.later.push({ t: .12, f: () => { boom(c, 3.5); area(c, 6 + cnt('bloom'), 1.8 * cnt('bloom')); } });
  if (e.d.boss) { boom(c, 7); G.boss = G.boss.filter(b => b !== e); if (!G.boss.length) banner(e.d.name + ' подолано', G.charge < 100 ? 'Лишилося розпалити маяк' : ''); }
}
function xp(n) { G.xp += n; let need; while (G.xp >= (need = xpNeed())) { G.xp -= need; G.lvl++; stats(); heal(S.hp * .2); Sound.play('level'); burst(G.p.clone().setY(G.p.y + 1.5), 14, '#f0b050', 8, .6, 'star'); num(G.p.clone().setY(G.p.y + 4), 'Рівень ' + G.lvl, '#f0b050', 1); } }
const xpNeed = () => 22 * 1.42 ** (G.lvl - 1);
function heal(n, quiet) { if (G.down) return; const h = Math.min(n, S.hp - G.hp); if (h <= 0) return; G.hp += h; if (!quiet && h > 4) num(G.p.clone().setY(G.p.y + 3.5), '+' + Math.round(h), '#9db880'); }
function hurt(d, elite) {
  if (G.inv > 0 || G.ended || G.down) return; d *= 100 / (100 + S.armor); G.since = 0; G.hurt = .3; G.shake = Math.max(G.shake, .3); Sound.play('hurt'); if (elite === 'ember') G.burn = 3; if (elite === 'frost') G.slow = 2;
  const s = Math.min(G.shield, d); G.shield -= s; G.hp -= d - s; $('ouch').style.opacity = .75;
  if (G.hp <= 0) { if (cnt('heart')) { G.items.heart--; if (!G.items.heart) delete G.items.heart; renderBag(); G.hp = S.hp * .7; G.inv = 3; boom(G.p.clone().setY(G.p.y + 1), 7); area(G.p, 16, 8); banner('Серце маяка спалахнуло', 'Ти знову на ногах'); } else if (alive()) { G.down = 1; G.rev = 0; G.hp = 0; mouse.fire = mouse.alt = false; banner('Ти впав', 'Друг може підняти тебе: хай постоїть поруч'); } else { if (Net.on) { if (Net.host) cast('over', 0); else return void (G.down = 1); } over(false); } }
}
function nearest(p, r, skip = []) { let b = null, bd = r; for (const e of G.foes) { if (e.dead || skip.includes(e)) continue; const d = center(e, tv).distanceTo(p) - e.d.r; if (d < bd) { bd = d; b = e; } } return b; }

/* ---------- Снаряди, зони, хвилі ---------- */
const wire = o => { const { go, ...q } = o; return { ...q, p: r3(o.p), v: r3(o.v) }; };
function shot(o) { if (Net.on && !o.ghost) { if (o.mine) Net.send('mine', wire(o)); else cast('shot', wire(o)); } if (G.shots.length < 500) G.shots.push({ r: .4, life: 6, g: 0, dmg: 0, mul: 0, t: 0, ...o }); }
const zone = (x, z, r, t, dmg, elite) => { cast('zone', r2(x), r2(z), r, r2(t), r2(dmg), elite); G.zones.push({ x, z, r, t, max: t, dmg, elite }); };
const wave = (p, max, dmg, speed = 17) => { cast('wave', r3(p), max, dmg, speed); G.waves.push({ x: p.x, z: p.z, y: p.y, r: 1, max, dmg, speed }); };
function lob(from, to, time, o) { const v = to.clone().sub(from).divideScalar(time); v.y += 11 * time; shot({ p: from.clone(), v, g: 22, life: time + .6, ...o }); }

/* ---------- Герой ---------- */
const fwd = (o = V()) => o.set(Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), Math.cos(look.yaw) * Math.cos(look.pitch));
function aim() {
  const o = cam.position, d = fwd(), skip = o.distanceTo(tv.copy(G.p).setY(G.p.y + 1.5)) - .3; let far = 130, foe = null;
  for (let t = skip; t < 130; t += 1.2) { tv.copy(o).addScaledVector(d, t); if (tv.y < world.ground(tv.x, tv.z) || world.colliders.some(c => !c.soft && tv.y < c.top && Math.hypot(c.x - tv.x, c.z - tv.z) < c.r)) { far = t; break; } }
  let score = 1e9; for (const e of G.foes) { if (e.dead) continue; center(e, tv).sub(o); const t = tv.dot(d); if (t < skip || t > far + e.d.r + 1) continue; const off = Math.sqrt(Math.max(0, tv.lengthSq() - t * t)) - e.d.r - (touch ? 1 + t * .11 : .35 + t * .008); if (off < 0 && t + off * 5 < score) { score = t + off * 5; foe = e; } }
  return { foe, p: foe ? center(foe) : o.clone().addScaledVector(d, far) };
}
const muzzle = () => { const r = V(-Math.cos(look.yaw), 0, Math.sin(look.yaw)); return G.p.clone().addScaledVector(r, .1).addScaledVector(fwd(), 1.38).add(V(0, 1.58, 0)); };
function spark(mul) { const a = aim(); G.kick = 1; bit('star', muzzle(), { v: V(), g: 0, s: .8, life: .07, col: '#ffb060', grow: 2 }); G.tracers.push({ a: muzzle(), b: a.p.clone(), t: 0, life: clamp(a.p.distanceTo(G.p) / 170, .05, .3) }); tell('tr', r3(muzzle()), r3(a.p), r2(clamp(a.p.distanceTo(G.p) / 170, .05, .3))); if (a.foe) { hit(a.foe, mul); burst(a.p.clone().lerp(cam.position, .04), 5, '#ffa040', 6, .09, 'star'); } else { bit('puff', a.p, { s: .5, v: V(0, 1, 0), g: 0, life: .4 }); burst(a.p, 3, '#ffa040', 4, .08, 'star'); } bit('light', a.p.clone().lerp(cam.position, .03), { v: V(), g: 0, s: 3, life: .12, col: '#ffa050' }); }
function skill(i) {
  if (G.cd[i] > 0 || G.ended || G.down) return; G.cd[i] = HERO.skills[i].cd * S.cdr;
  if (i === 1) { G.shoot = .35; const a = aim(), m = muzzle(), v = a.p.sub(m), d = v.length(); v.normalize().multiplyScalar(38); v.y += Math.min(d, 60) * .24; shot({ p: m, v, g: 18, mine: 1, mul: 3.8, aoe: 6.5, burn: 1, r: .35, col: '#ff8030', life: 5, proc: 1 }); Sound.play('dash'); }
  if (i === 2) { const m = moveDir(); if (!m.lengthSq()) m.copy(fwd()).setY(0).normalize(); G.dashDir.copy(m); G.dash = .22; G.inv = Math.max(G.inv, .4); G.v.y = Math.max(G.v.y, 2); burst(G.p.clone().setY(G.p.y + .6), 7, 'smoke', 5, .8); Sound.play('dash'); }
  if (i === 3) for (let k = 0; k < 14; k++) G.later.push({ t: k * .06, f: () => { G.shoot = .2; Sound.play('star'); shot({ p: G.p.clone().setY(G.p.y + 3), v: V(rand(-9, 9), rand(12, 18), rand(-9, 9)), mine: 1, home: 1, star: 1, mul: 1.7, r: .45, col: '#f0b050', life: 5, proc: .5 }); } });
}
function moveDir() {
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y, r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x, s = Math.sin(look.yaw), c = Math.cos(look.yaw);
  const v = V(s * f - c * r, 0, c * f + s * r); if (v.lengthSq() > 1) v.normalize(); return v;
}
function jump() {
  if (mode !== 'play' || G.ended || G.down) return; if (G.ground) G.jumps = 0; else if (G.jumps === 0) G.jumps = 1; if (G.jumps >= S.jumps) return;
  if (G.jumps) burst(G.p, 6, 'smoke', 4, .6); G.jumps++; G.v.y = 11.5; G.ground = false; Sound.play('jump');
}
function hero(dt) {
  if (G.down) { G.v.x = G.v.z = 0; G.dash = 0; } const m = G.down ? V() : moveDir(), firing = mouse.fire && !G.down, sprint = (keys.ShiftLeft || keys.ShiftRight || (touch && Math.hypot(stick.x, stick.y) > .92)) && !firing;
  let sp = S.speed * (sprint ? 1.42 : 1) * (G.slow > 0 ? .6 : 1); const k = 1 - Math.exp(-dt * (G.ground ? 13 : 5));
  if (G.dash > 0) { G.dash -= dt; G.v.x = G.dashDir.x * 40; G.v.z = G.dashDir.z * 40; if (G.dash <= 0) { G.v.x *= .3; G.v.z *= .3; } bit('puff', G.p.clone().setY(G.p.y + 1.3), { s: 1, v: V(), g: 0, life: .25 }); }
  else { G.v.x = lerp(G.v.x, m.x * sp, k); G.v.z = lerp(G.v.z, m.z * sp, k); }
  G.v.y -= 27 * dt; const was = G.p.y; G.p.addScaledVector(G.v, dt); world.push(G.p, .5, was);
  const h = world.floor(G.p.x, G.p.z, was);
  if (G.p.y <= h || (G.ground && G.v.y <= 0 && G.p.y - h < .55)) { if (!G.ground && G.v.y < -9) { G.squash = 1; burst(G.p, 4, 'smoke', 4, .5); } G.p.y = h; G.v.y = 0; G.ground = true; G.jumps = 0; if (h > 1) G.safe.copy(G.p); } else G.ground = false;
  if (G.p.y < -17) { burst(G.p, 14, 'smoke', 9, .9); G.inv = 0; hurt(S.hp * .2); G.p.copy(G.safe).lerp(world.spawnPos, .12); G.p.y = world.floor(G.p.x, G.p.z, 60) + 3; G.v.set(0, 0, 0); G.inv = 1.5; }
  // Таймери
  for (let i = 1; i < 4; i++) G.cd[i] = Math.max(0, G.cd[i] - dt); for (const q of ['inv', 'slow', 'hurt', 'shoot']) G[q] = Math.max(0, G[q] - dt); G.squash = Math.max(0, G.squash - dt * 5); G.since += dt;
  if (!G.down) heal(S.regen * dt * (G.since > 6 ? 2.2 : 1), true); if (G.since > 5) G.shield = Math.min(S.shield, G.shield + S.shield * dt * .6);
  if (G.burn > 0) { G.burn -= dt; if (!G.down) G.hp = Math.max(1, G.hp - S.hp * .022 * dt); if (Math.random() < dt * 12) bit('fire', G.p.clone().setY(G.p.y + 1.5), { s: .4, v: V(0, 3, 0), g: 0 }); }
  G.cd[0] -= dt; if (firing && G.cd[0] <= 0) { G.cd[0] = 1 / S.rate; G.shoot = .55; Sound.play('shoot'); spark(1); for (let i = 0; i < cnt('twin'); i++) G.later.push({ t: .07 * (i + 1), f: () => spark(.6) }); }
  if (mouse.alt) skill(1);
  // Світляки-супутники
  if (G.pals) { G.palT = (G.palT || 0) - dt * G.pals; if (G.palT <= 0) { const p = G.p.clone().setY(G.p.y + 3.4), n = nearest(p, 34); G.palT = .75; if (n) shot({ p, v: center(n).sub(p).normalize().multiplyScalar(30), mine: 1, home: 1, mul: .75, r: .22, col: '#a0e0ff', life: 3, proc: 0 }); } }
  // Анімація
  const hv = Math.hypot(G.v.x, G.v.z), side = -G.v.x * Math.cos(look.yaw) + G.v.z * Math.sin(look.yaw), ahead = G.v.x * Math.sin(look.yaw) + G.v.z * Math.cos(look.yaw); G.phase += hv * dt * 1.05; if (G.ground && hv > 3 && Math.random() < dt * (sprint ? 9 : 4)) bit('puff', G.p, { s: .45, v: V(0, 1.2, 0), g: 0, col: 'smoke', life: .3 });
  G.lean = lerp(G.lean, clamp(side / 11, -1, 1), 1 - Math.exp(-dt * 10)); G.kick = Math.max(0, G.kick - dt * 9);
  const want = G.shoot > 0 || hv < 1.5 ? look.yaw : Math.atan2(G.v.x, G.v.z), turnBy = Math.atan2(Math.sin(want - G.yaw), Math.cos(want - G.yaw)); if (hv > 1.5 || G.shoot > 0 || Math.abs(turnBy) > .9) G.yaw += turnBy * (1 - Math.exp(-dt * 16));
  poseHero(heroMesh, { t: T, phase: ahead < -2 && G.shoot > 0 ? -G.phase : G.phase, move: clamp(hv / 7, 0, 1), air: !G.ground, aim: G.shoot > 0, pitch: look.pitch, kick: G.kick, squash: G.squash, dash: G.dash > 0, lean: G.shoot > 0 ? G.lean : 0 }, dt);
}

/* ---------- Вороги ---------- */
function spawn(type, p, elite) {
  const d = FOES[type], L = foeLevel() - 1, bossK = d.boss ? 1 + G.loop * .8 + G.lit * .25 : 1, hp = d.hp * (1 + L * .3) * (elite ? 3.2 : 1) * bossK * (Net.on ? 1.65 : 1);
  const m = rig(gfx, FOE_MODEL[type]); if (elite) { const c = new THREE.Color(ELITES[elite].color); m.material.uniforms.dye.value.set(c.r, c.g, c.b).multiplyScalar(1.3); } scene.add(m);
  const e = { id: G.nid = (G.nid || 0) + 1, type, d, m, p: p.clone(), v: V(), hp, max: hp, dmg: d.dmg * (1 + L * .17) * (elite ? 1.4 : 1), elite, cd: rand(1, 2.5), wind: 0, act: '', t: rand(9), k: 0, step: 0, w: 0, yaw: Math.atan2(G.p.x - p.x, G.p.z - p.z), flash: 0, atk: 0, burn: 0, seen: 0, born: .4, side: Math.random() < .5 ? -1 : 1, size: d.size * (elite ? 1.2 : 1) };
  if (d.fly) e.p.y = world.ground(p.x, p.z) + d.fly; G.foes.push(e); burst(center(e), d.boss ? 24 : 6, 'smoke', d.boss ? 12 : 5, d.r * .8); return e;
}
function near(min, max) { for (let i = 0; i < 24; i++) { const a = rand(TAU), r = rand(min, max), o = alive() && i % 2 ? mate.p : G.p, x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; if (world.ground(x, z) > 1.5) return V(x, world.ground(x, z), z); } return world.spot(); }
function director(dt) {
  const k = coeff(); G.credits += dt * (1.15 + .85 * k) * (Net.on ? 1.45 : 1) * (G.active >= 0 ? 1.35 : 1); if ((G.wave -= dt) > 0) return; G.wave = rand(4, 8); if (G.foes.length > 26) { G.credits = Math.min(G.credits, 60 * k); return; }
  const types = ['beetle', 'beetle', 'moth', 'snail', 'stag'].filter(t => k >= (FOES[t].min || 0) && FOES[t].cost <= G.credits), base = types.length && pick(types); if (!base) return;
  const at = near(20, 38); for (let i = 0; i < 6 && G.foes.length < 30; i++) { let c = FOES[base].cost, elite = null; if (k > 1.9 && G.credits > c * 4.5 && Math.random() < .5) { elite = pick(Object.keys(ELITES)); c *= 4; } if (c > G.credits) break; G.credits -= c; spawn(base, V(at.x + rand(-5, 5), at.y, at.z + rand(-5, 5)), elite); }
}
function foeShot(e, from, dir, sp, o = {}) { shot({ p: from.clone(), v: dir.clone().normalize().multiplyScalar(sp), dmg: e.dmg, elite: e.elite, r: .42, col: '#ff5a20', life: 6, ...o }); }
let A = { p: V(), v: V() }; const strike = (d, el) => A === mate ? cast('hurt', d, el) : hurt(d, el);
function foe(e, dt) {
  A = alive() && (G.down || mate.p.distanceToSquared(e.p) < G.p.distanceToSquared(e.p)) ? mate : G; e.A = A;
  e.t += dt; e.cd -= dt; e.flash -= dt; e.seen -= dt; e.atk -= dt; if (e.born > 0) { e.born -= dt; return; }
  if (e.burn > 0) { e.burn -= dt; e.hp -= e.burnD * dt * 2; if (Math.random() < dt * 9) bit('fire', center(e), { s: .55, v: V(0, 3, 0), g: 0 }); if (e.hp <= 0) return kill(e); }
  const to = V(A.p.x - e.p.x, 0, A.p.z - e.p.z), dist = to.length() || .01; to.divideScalar(dist); const mv = V(), sp = e.d.speed * (e.elite ? 1.12 : 1), c = center(e), me = A.p.clone().setY(A.p.y + 1.4), touchD = Math.hypot(dist, Math.max(0, Math.abs(me.y - c.y) - e.d.r));
  if (e.wind > 0) { e.wind -= dt; e.atk = .1; if (e.wind <= 0) e.go?.(); }
  else if (e.rush > 0) { e.rush -= dt; e.atk = .1; mv.copy(e.rd).multiplyScalar(e.rs); if (touchD < e.d.r + 1 && !e.hitP) { e.hitP = 1; strike(e.dmg, e.elite); } if (e.d.r > 1.5 && Math.random() < dt * 20) bit('puff', e.p, { s: 1.2, v: V(0, 2, 0), g: 0, col: 'smoke' }); }
  else if (e.d.boss) boss(e, dt, to, dist, mv, me, c);
  else if (e.type === 'beetle') { mv.copy(to).multiplyScalar(dist > 1.6 ? sp : 0); if (dist < 7 && e.cd < 0) { e.cd = rand(1.6, 2.4); e.wind = .42; e.go = () => { e.rush = .42; e.rs = 16; e.rd = to.clone(); e.hitP = 0; e.v.y = 6; }; } }
  else if (e.type === 'moth') { const w = clamp((dist - 15) / 5, -1, 1); mv.copy(to).multiplyScalar(w * sp).add(V(to.z, 0, -to.x).multiplyScalar(e.side * sp * .6)); if (dist < 34 && e.cd < 0) { e.cd = rand(2.2, 3.4); e.wind = .5; e.go = () => foeShot(e, center(e), A.p.clone().setY(A.p.y + 1.4).sub(center(e)), 19); } }
  else if (e.type === 'snail') { if (dist > 18) mv.copy(to).multiplyScalar(sp); if (dist < 42 && e.cd < 0) { e.cd = rand(3.2, 4.4); e.wind = .5; e.go = () => { const a = A.p.clone().addScaledVector(V(A.v.x, 0, A.v.z), .4), y = world.ground(a.x, a.z); a.y = Math.max(y, 0); lob(e.p.clone().setY(e.p.y + 3.8), a, 1.35, { r: .6, col: '#ff6a20', dud: 1 }); zone(a.x, a.z, 4.2, 1.35, e.dmg, e.elite); Sound.play('dash'); }; } }
  else if (e.type === 'stag') { mv.copy(to).multiplyScalar(dist > 3.4 ? sp : 0); if (e.cd < 0) { if (dist < 7) { e.cd = 2.8; e.wind = .85; zone(e.p.x + to.x * 2.5, e.p.z + to.z * 2.5, 6.5, .85, e.dmg, e.elite); } else if (dist < 30) { e.cd = 4; e.wind = .7; e.go = () => { e.rush = .95; e.rs = 25; e.rd = V(A.p.x - e.p.x, 0, A.p.z - e.p.z).normalize(); e.hitP = 0; }; } } }
  // Рух
  for (const o of G.foes) if (o !== e && !o.dead) { const x = e.p.x - o.p.x, z = e.p.z - o.p.z, m = (e.d.r + o.d.r) * .85, q = x * x + z * z; if (q < m * m && q > .001 && e.d.r <= o.d.r + .1) { const l = Math.sqrt(q); mv.x += x / l * 5; mv.z += z / l * 5; } }
  if (e.stun > 0) { e.stun -= dt; mv.set(0, 0, 0); } e.v.x = lerp(e.v.x, mv.x, 1 - Math.exp(-dt * 8)); e.v.z = lerp(e.v.z, mv.z, 1 - Math.exp(-dt * 8)); const ox = e.p.x, oz = e.p.z; e.p.x += e.v.x * dt; e.p.z += e.v.z * dt;
  if (e.d.fly) { const h = Math.max(world.ground(e.p.x, e.p.z), 0) + e.d.fly + Math.sin(e.t * 2) * .7; e.p.y = lerp(e.p.y, h, 1 - Math.exp(-dt * 2)); }
  else { if (world.ground(e.p.x, e.p.z) < 0) { e.p.x = ox * .995; e.p.z = oz * .995; } world.push(e.p, Math.min(e.d.r, 1.6), e.p.y); e.v.y -= 25 * dt; e.p.y += e.v.y * dt; const h = world.ground(e.p.x, e.p.z); if (e.p.y < h || e.v.y <= 0 && e.p.y - h < .7) { e.p.y = h; e.v.y = 0; } }
}
// Кожен бос має власний набір атак; після половини здоров’я темп зростає
function boss(e, dt, to, dist, mv, me, c) {
  const mad = e.hp < e.max * .5, sp = e.d.speed; const w = clamp((dist - (e.type === 'queen' ? 20 : e.type === 'elder' ? 5 : 13)) / 5, -1, 1); mv.copy(to).multiplyScalar(w * sp); if (e.type !== 'elder') mv.add(V(to.z, 0, -to.x).multiplyScalar(e.side * sp * .5)); if (Math.random() < dt * .15) e.side *= -1;
  if (e.cd > 0) return; e.k++; e.cd = mad ? 1.9 : 2.9; const ring = (n, s, off = 0, y = 0) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + off; foeShot(e, center(e).setY(y || A.p.y + 1.3), V(Math.sin(a), 0, Math.cos(a)), s, { r: .55, col: '#ff4a18' }); } Sound.play('star'); };
  const rain = (n, r) => { for (let i = 0; i < n; i++) G.later.push({ t: i * .16, f: () => { const x = A.p.x + (i ? rand(-9, 9) : 0), z = A.p.z + (i ? rand(-9, 9) : 0); if (world.ground(x, z) > -2) zone(x, z, r, 1, e.dmg); } }); };
  const fan = (rows) => { for (let r = 0; r < rows; r++) G.later.push({ t: r * .22, f: () => { if (e.dead) return; const d = A.p.clone().setY(A.p.y + 1.3).sub(center(e)).normalize(); for (let i = -2; i < 3; i++) foeShot(e, center(e), d.clone().applyAxisAngle(V(0, 1, 0), i * .14), 21, { col: '#ff9030' }); Sound.play('shoot'); } }); };
  e.wind = .7;
  if (e.type === 'queen') { const k = e.k % 4; e.go = k === 1 ? () => fan(mad ? 5 : 3) : k === 2 ? () => { ring(18, 11); if (mad) G.later.push({ t: .5, f: () => ring(18, 11, .17) }); } : k === 3 ? () => rain(mad ? 9 : 6, 4) : () => { for (let i = 0; i < 3; i++) if (G.foes.length < 30) spawn('moth', near(12, 22)); }; }
  else if (e.type === 'elder') { const k = e.k % 3; if (k === 1) { e.wind = .9; e.go = () => { e.rush = 1.2; e.rs = 29; e.rd = V(A.p.x - e.p.x, 0, A.p.z - e.p.z).normalize(); e.hitP = 0; }; } else if (k === 2) e.go = () => { Sound.play('boom'); G.shake = .4; wave(e.p, 34, e.dmg); if (mad) G.later.push({ t: .65, f: () => wave(e.p, 34, e.dmg) }); }; else e.go = () => { for (let i = 0; i < (mad ? 9 : 6); i++) { const x = A.p.x + (i ? rand(-10, 10) : 0), z = A.p.z + (i ? rand(-10, 10) : 0), t = 1.2 + i * .1; lob(e.p.clone().setY(e.p.y + 7), V(x, Math.max(world.ground(x, z), 0), z), t, { r: .9, col: '#ff6a20', dud: 1 }); zone(x, z, 4, t, e.dmg); } }; }
  else { const k = e.k % 5; e.go = k === 1 ? () => { ring(24, 13); G.later.push({ t: .4, f: () => ring(24, 13, .13) }); } : k === 2 ? () => rain(mad ? 12 : 8, 4.5) : k === 3 ? () => { burst(c, 26, 'smoke', 10, 1.6); const p = near(7, 12); e.p.copy(p); burst(center(e), 26, 'smoke', 10, 1.6); wave(p, 30, e.dmg, 15); Sound.play('boom'); } : k === 4 ? () => fan(mad ? 6 : 4) : () => { for (let i = 0; i < (mad ? 44 : 28); i++) G.later.push({ t: i * .07, f: () => { if (e.dead) return; for (const s of [0, Math.PI]) { const a = i * .42 + s; foeShot(e, center(e).setY(A.p.y + 1.3), V(Math.sin(a), 0, Math.cos(a)), 12, { r: .5, col: '#40e0b0' }); } } }); }; }
}

/* ---------- Маяки, скрині, предмети ---------- */
const beaconOn = [0, 0, 0]; function lightBeacon(i, on) { beaconOn[i] = on ? 1 : 0; }
const PROP = { chest: 'chest', coffer: 'reliquary', altar: 'altar', nest: 'cage' }, BASE = { chest: 25, coffer: 62, altar: 18, nest: 45 }, LABEL = { chest: 'Відчинити скриню', coffer: 'Відчинити релікварій', altar: 'Принести жертву', nest: 'Звільнити душу' };
function stock(n) { const k = coeff() ** 1.2, bag = ['chest', 'chest', 'chest', 'chest', 'coffer', 'altar', 'nest', 'chest']; for (let i = 0; i < n; i++) { const kind = i ? bag[i % bag.length] : 'chest', p = i < 2 ? near(13, 24) : world.spot(), _ = addThing(kind, p, Math.round(BASE[kind] * k)); } }
function addThing(kind, p, cost, yaw = rand(TAU), tries = 0, used = 0) { const m = new THREE.Mesh(mesh(PROP[kind]), used ? usedMat : propMat); m.position.copy(p); m.scale.setScalar(kind === 'chest' ? .95 : 1.1); m.rotation.y = yaw; scene.add(m); G.things.push({ kind, p, m, cost, tries, used, id: G.nid = (G.nid || 0) + 1 }); const t = G.things[G.things.length - 1]; if (G.live) cast('add', t.id, kind, r3(p), cost, r2(yaw)); return t; }
function roll(w) { let r = Math.random(), t = r < w[2] ? 2 : r < w[2] + w[1] ? 1 : 0; return pick(Object.keys(ITEMS).filter(i => ITEMS[i].r === t)); }
function drop(id, p, dir) { const m = new THREE.Mesh(mesh('relic'), relicMat[ITEMS[id].r]); m.frustumCulled = false; scene.add(m); const a = dir ?? rand(TAU), k = 'd' + (G.nid = (G.nid || 0) + 1); cast('drop', k, id, r3(p), r2(a)); G.drops.push({ id, k, m, t: 0, p: p.clone().setY(p.y + 1.5), v: V(Math.sin(a) * 4, 11, Math.cos(a) * 4) }); return G.drops[G.drops.length - 1]; }
function take(d) { G.items[d.id] = cnt(d.id) + 1; stats(); renderBag(); Sound.play('item'); burst(d.p, 8, RARITY[ITEMS[d.id].r].color, 6, .6, 'star'); const it = ITEMS[d.id]; $('got').innerHTML = `<svg viewBox="0 0 24 24" style="color:${RARITY[it.r].color}">${it.icon}</svg><div><b>${it.name}</b><span>${it.desc}</span></div>`; $('got').classList.add('on'); clearTimeout(take.h); take.h = setTimeout(() => $('got').classList.remove('on'), 3400); }
let target = null;
function findTarget() {
  target = null; let bd = 4; for (const t of G.things) { const d = t.p.distanceTo(G.p); if (!t.used && d < bd) { bd = d; target = t; } }
  if (G.active < 0) world.beaconPos.forEach((p, i) => { if (!G.beacons[i] && Math.hypot(p.x - G.p.x, p.z - G.p.z) < 7) target = { kind: 'beacon', i }; });
}
function ignite(i) {
  G.active = i; G.charge = 0; Sound.play('bell'); Sound.heat = 1; const list = G.loop ? [BOSSES[G.lit], pick(BOSSES)] : [BOSSES[G.lit]];
  G.later.push({ t: 1.2, f: () => { Sound.play('boss'); cast('boss'); G.shake = .6; for (const b of list) G.boss.push(spawn(b, near(17, 24))); say(FOES[list[0]].name, FOES[list[0]].sub); } });
}
const say = (a, b = '') => { cast('ban', a, b); banner(a, b); };
function interact() {
  if (mode !== 'play' || !target || G.ended || G.down) return; const t = target;
  if (t.kind === 'beacon') return Net.guest ? Net.send('beacon', t.i) : ignite(t.i);
  if (G.gold < t.cost) { Sound.play('no'); num(t.p.clone().setY(t.p.y + 2.5), 'Бракує золота', '#c8604c'); return; }
  G.gold -= t.cost; if (Net.guest) { Net.send('use', t.id, t.cost); if (t.kind !== 'altar') t.used = 1; } else openThing(t);
}
function openThing(t, byMate) {
  Sound.play('chest'); burst(t.p.clone().setY(t.p.y + 1), 8, '#f0b050', 7, .6, 'star');
  if (t.kind === 'chest') { drop(roll([.77, .21, .02]), t.p); t.used = 1; } if (t.kind === 'coffer') { drop(roll([.05, .78, .17]), t.p); t.used = 1; }
  if (t.kind === 'nest') { t.used = 1; if (byMate) tell('pal'); else { G.pals++; num(t.p.clone().setY(t.p.y + 3), 'Душа йде за тобою', '#a0e0ff'); } }
  if (t.kind === 'altar') { if (Math.random() < .5) { drop(roll([.58, .36, .06]), t.p); t.tries++; } else num(t.p.clone().setY(t.p.y + 3), 'Нічого', '#a09888'); t.cost = Math.round(t.cost * 1.35); if (t.tries >= 2) t.used = 1; }
  if (t.used) t.m.material = usedMat; cast('thing', t.id, t.cost, t.used ? 1 : 0);
}
const RAD = 21;
function beacons(dt) {
  if (G.active < 0) return; const p = world.beaconPos[G.active], at = o => Math.hypot(p.x - o.p.x, p.z - o.p.z) < RAD, inside = !G.down && at(G) || alive() && at(mate); G.inside = inside; if (Net.guest) return; if (inside && G.charge < 100) { G.charge = Math.min(100, G.charge + dt * 100 / 50); if (G.charge === 100) { Sound.play('bell'); say('Полум’я розгорілося', G.boss.length ? 'Тепер здолай боса' : ''); } }
  if (G.charge >= 100 && !G.boss.length && !G.later.length) {
    const i = G.active; G.beacons[i] = 1; G.active = -1; G.lit++; cast('lit', i, G.lit); lightBeacon(i, true); G.foes.forEach(e => kill(e, false)); G.foes = []; litFx(p);
    const f = p.clone().add(V(-p.x, 0, -p.z).normalize().multiplyScalar(6.5)); drop(roll([0, 1, 0]), f, 0); drop(roll([0, .8, .2]), f, 2.1); drop(roll([0, 0, 1]), f, 4.2);
    if (G.lit === 3) { if (!G.loop) return void G.later.push({ t: 4, f: () => { cast('over', 1); over(true); } }); say('Коло замкнулося', 'Маяки знову згасли'); G.later.push({ t: 3, f: relight }); }
    else { say(`Маяк горить: ${G.lit} з 3`, 'На острові з’явилися нові скрині'); stock(9); save('cp' + G.lit); }
  }
}
function litFx(p) { Sound.heat = 0; Sound.play('bell'); boom(p.clone().setY(p.y + 12), 9); G.shots = G.shots.filter(s => s.mine); if (G.down) standUp(.6); heal(S.hp * .5); }
function relight() { cast('relight'); G.loop++; G.lit = 0; G.beacons = [0, 0, 0]; [0, 1, 2].forEach(i => lightBeacon(i, false)); G.things = G.things.filter(t => !t.used || (scene.remove(t.m), false)); stock(12); }

/* ---------- Оновлення ---------- */
function step(dt) {
  G.t += dt; hero(dt); moveMate(dt); netTick(dt); if (!G) return; if (!G.ended && !Net.guest) director(dt); for (const e of [...G.foes]) if (!e.dead) Net.guest && e.net ? movePuppet(e, dt) : foe(e, dt); G.foes = G.foes.filter(e => !e.dead);
  for (const l of [...G.later]) if ((l.t -= dt) <= 0) { G.later.splice(G.later.indexOf(l), 1); l.f(); }
  const me = G.p.clone().setY(G.p.y + 1.5);
  G.shots = G.shots.filter(s => {
    s.life -= dt; s.t += dt; s.v.y -= s.g * dt; if (s.home && s.t > .3) { const n = nearest(s.p, 60); if (n) { const sp = Math.min(34, s.v.length() + 60 * dt); s.v.lerp(center(n).sub(s.p).normalize().multiplyScalar(sp), 1 - Math.exp(-dt * 9)).setLength(sp); } }
    s.p.addScaledVector(s.v, dt); let end = s.life <= 0, land = !end && !(s.home && s.t < .5) && s.p.y < world.ground(s.p.x, s.p.z);
    if (s.mine) { const e = G.foes.find(e => !e.dead && center(e, tv).distanceTo(s.p) < e.d.r + s.r + .1); if (e || land) { if (s.ghost) { if (s.aoe) boom(s.p, s.aoe * .6); else burst(s.p, 3, s.col, 5, .5, 'star'); return false; } if (s.aoe) { boom(s.p, s.aoe * .6, '#ff5a20'); for (const q of G.foes) if (!q.dead && center(q, tv).distanceTo(s.p) < s.aoe + q.d.r) scorch(q); area(s.p, s.aoe, s.mul, 1); } else { if (e) hit(e, s.mul, { proc: s.proc }); burst(s.p, 3, s.col, 5, .5, 'star'); } return false; } }
    else if (!s.dud && s.p.distanceTo(me) < s.r + .75) { hurt(s.dmg, s.elite); burst(s.p, 4, s.col, 5, .5); return false; }
    if (land) { if (!s.dud) burst(s.p, 2, s.col, 3, .4); return false; } return !end;
  });
  G.zones = G.zones.filter(z => { if ((z.t -= dt) > 0) return true; const y = world.ground(z.x, z.z); boom(V(z.x, y + .8, z.z), z.r * .5); if (Math.hypot(G.p.x - z.x, G.p.z - z.z) < z.r && Math.abs(G.p.y - y) < 3.5) hurt(z.dmg, z.elite); return false; });
  G.waves = G.waves.filter(w => { w.r += w.speed * dt; const d = Math.hypot(G.p.x - w.x, G.p.z - w.z); if (!w.hit && Math.abs(d - w.r) < .9 && G.p.y - world.ground(G.p.x, G.p.z) < .9) { w.hit = 1; hurt(w.dmg); } return w.r < w.max; });
  G.drops = G.drops.filter(d => { d.t += dt; d.v.y -= 24 * dt; d.p.addScaledVector(d.v, dt); const h = world.ground(d.p.x, d.p.z) + 1.3; if (d.p.y < h) { d.p.y = h; d.v.set(0, 0, 0); } if (d.t > .7 && !G.down && d.p.distanceTo(me) < 2.4) { take(d); tell('take', d.k); scene.remove(d.m); return false; } return true; });
  G.corpses = G.corpses.filter(c => { c.t += dt; if (c.fly && (c.y > world.ground(c.x, c.z) + 1.2 || c.t < .1)) { c.vy -= 14 * dt; c.y = Math.max(world.ground(c.x, c.z) + 1.2, c.y + c.vy * dt); } if (c.t > 5) { gone(c.m); return false; } return true; });
  beacons(dt); findTarget(); world.setNight(clamp((G.t / 60 / 14) * .5 + (G.lit + G.loop * 3) * .24, 0, 1)); G.shake = Math.max(0, G.shake - dt * 1.4);
}
const RT = V(); let camLen = 9;
function camera(dt) {
  const f = fwd(tw), portrait = innerWidth < innerHeight; RT.set(-Math.cos(look.yaw), 0, Math.sin(look.yaw)); const c = cam.position.copy(G.p); c.y += 2.15; c.addScaledVector(RT, portrait ? .45 : 1.15).addScaledVector(f, -5.2);
  const g = Math.max(world.ground(c.x, c.z), world.floor(c.x, c.z, 1e3) < G.p.y + 3 ? world.floor(c.x, c.z, 1e3) : -99) + .35; if (c.y < g) c.y = g; const k = calm ? 0 : G.shake; c.x += rand(-k, k); c.y += rand(-k, k) * .8; 
  // Камера не заходить за стіни
  tv.copy(G.p).y += 1.9; const back = V().subVectors(c, tv), L = back.length(); back.divideScalar(L); let ok = L; for (let t = .8; t < L; t += .25) { const x = tv.x + back.x * t, y = tv.y + back.y * t, z = tv.z + back.z * t; if (world.colliders.some(q => !q.soft && y < q.top && Math.hypot(q.x - x, q.z - z) < q.r + .25)) { ok = Math.max(1.1, t - .3); break; } } camLen = ok < camLen ? ok : lerp(camLen, ok, 1 - Math.exp(-dt * 6)); if (camLen < L) c.copy(tv).addScaledVector(back, camLen);
  cam.lookAt(tv.copy(c).add(f));
}
function flame(x, y, z, s, seed) { gfx.puff(2, x, y, z, s, 1, 1, 1, 1, 0, seed); gfx.puff(2, x + s * .25, y - s * .1, z + s * .2, s * .7, 1, 1, 1, 1, 0, seed + 3); gfx.puff(1, x, y + s * .2, z, s * 2.4, .5, .16, .03, .35); if (Math.random() < .09) embers.push({ p: V(x + rand(-s, s) * .3, y, z + rand(-s, s) * .3), v: V(rand(-.4, .4), rand(1, 2.4), rand(-.4, .4)), t: 0 }); }
let embers = [];
const fallen = (m, d, dt) => { m.fall = lerp(m.fall || 0, d ? 1 : 0, 1 - Math.exp(-dt * 7)); m.rotation.x = -m.fall * PI2 * .95; m.position.y += m.fall * .2; };
function drawMate(dt) {
  mateMesh.visible = !!(G && mate); if (!mateMesh.visible) return; const m = mate; mateMesh.position.copy(m.p); mateMesh.rotation.y = m.yaw; fallen(mateMesh, m.down, dt);
  poseHero(mateMesh, { t: T + 3, phase: m.phase, move: m.down ? 0 : clamp(Math.hypot(m.v.x, m.v.z) / 7, 0, 1), air: !m.ground, aim: !!m.aim && !m.down, pitch: m.pitch, kick: 0, squash: 0, dash: !!m.dash, lean: 0 }, Math.max(dt, .001)); mateMesh.updateMatrixWorld(); mateMesh.J.wpn.localToWorld(tw.set(0, 0, .92)); light(tw.x, tw.y, tw.z, 16, .4, .68, 1, m.aim ? 13 : 10); gfx.puff(1, tw.x, tw.y, tw.z, .42, .3, .5, .9, .5);
}
function render(dt) {
  const eye = cam.position; lights = []; U.time.value = T; const fl = i => .86 + .1 * Math.sin(T * 9.1 + i * 7) + .07 * Math.sin(T * 17.3 + i * 3);
  world.fires.forEach((f, i) => { const d = f.distanceToSquared(eye); if (d > 8000) return; light(f.x, f.y + .15, f.z, 15, 1, .42, .12, 17 * fl(i)); if (d < 5000) flame(f.x, f.y, f.z, .52, i); });
  world.beaconPos.forEach((b, i) => { if (!beaconOn[i]) return; const y = b.y + 13; light(b.x, y + .8, b.z, 48, 1, .5, .17, 150 * fl(i + 40)); flame(b.x, y + .5, b.z, 1.7, i + 40); gfx.puff(1, b.x, y + 1, b.z, 11, .5, .2, .05, .35); });
  if (G) {
    heroMesh.visible = !(G.ended && G.hp <= 0) && (G.inv <= 0 || G.dash > 0 || Math.floor(T * 14) % 2 === 0) && camLen > 1.2; heroMesh.position.copy(G.p); heroMesh.rotation.y = G.yaw; fallen(heroMesh, G.down, dt);
    for (const e of G.foes) {
      const d = e.d, m = e.m, grow = e.born > 0 ? 1 - e.born / .4 : 1, aim_ = (e.A || G).p, want = Net.guest && e.net ? e.ny ?? e.yaw : e.rush > 0 && e.rd ? Math.atan2(e.rd.x, e.rd.z) : Math.atan2(aim_.x - e.p.x, aim_.z - e.p.z), k = FOE_SCALE[e.type] * (e.size / d.size), v = Math.hypot(e.v.x, e.v.z);
      e.yaw += Math.atan2(Math.sin(want - e.yaw), Math.cos(want - e.yaw)) * (1 - Math.exp(-dt * 7)); if (e.ww > 0 && e.wind <= 0) e.sw = 1; e.ww = e.wind; e.sw = Math.max(0, (e.sw || 0) - dt * 1.7); e.w = lerp(e.w, e.wind > 0 ? 1 : 0, 1 - Math.exp(-dt * (e.wind > 0 ? 7 : 20))); e.step += v * dt * 2.1 / k;
      m.position.copy(e.p); m.position.y += (FOE_LIFT[e.type] || 0) * k - (1 - grow) * d.size * (d.fly ? 0 : .8); m.rotation.y = e.yaw; m.scale.setScalar(k * (d.fly ? .3 + .7 * grow : 1)); POSE[e.type](m, e, e.step, e.w, smooth(0, .7, e.sw), v / (d.speed * .8)); m.material.uniforms.flash.value.setScalar(e.flash > 0 ? d.boss ? .12 : .5 : 0);
      if (e.elite) { const c = e.elite === 'ember' ? [1, .3, .08] : [.25, .55, 1]; light(e.p.x, e.p.y + d.y + .5, e.p.z, 8, ...c, 5); if (Math.random() < dt * 9) bit('star', center(e), { col: e.elite === 'ember' ? '#ff6a20' : '#80b8ff', s: .12, v: V(rand(-1, 1), 2.4, rand(-1, 1)), g: 0 }); }
      if (d.boss) { const c = e.type === 'elder' ? [1, .12, .05] : e.type === 'queen' ? [1, .35, .1] : [.2, .9, .7]; light(e.p.x + Math.sin(e.yaw) * 2, e.p.y + d.y + d.size * .3, e.p.z + Math.cos(e.yaw) * 2, 18, ...c, 9 + e.w * 30); }
      if (e.type === 'moth') light(e.p.x, e.p.y + .3, e.p.z, 6, .3, .8, 1, 1.2 + e.w * 7);
    }
    for (const c of G.corpses) { const k = smooth(0, .75, c.t); c.m.position.set(c.x, c.y - smooth(2.6, 5, c.t) * c.r * 1.6 + (c.fly ? -1.1 : .25) * k, c.z); c.m.rotation.x = -k * k * PI2 * .97; c.m.material.uniforms.flash.value.setScalar(0); }
    for (const s of G.shots) {
      const c = col3(s.col); if (s.dud) { gfx.puff(0, s.p.x, s.p.y, s.p.z, s.r * 1.3, .05, .04, .035, .95, s.t * 5, s.r); flame(s.p.x, s.p.y, s.p.z, s.r * .7, s.t); light(s.p.x, s.p.y, s.p.z, 9, 1, .4, .1, 5); if (Math.random() < dt * 22) bit('puff', s.p, { s: .5, v: V(), g: 0, life: .6 }); continue; }
      const z = s.r * (s.star || s.mine ? 1 : 1.5); spk(s.p, z * 1.9, s.col, .9); tw.copy(s.v).normalize(); for (let i = 1; i < 5; i++) { tv.copy(s.p).addScaledVector(tw, -i * z * .7); gfx.puff(1, tv.x, tv.y, tv.z, z * (1.7 - i * .3), c[0] * 2, c[1] * 2, c[2] * 2, .5 - i * .09); } light(s.p.x, s.p.y, s.p.z, 7, ...c, s.mine ? 4 : 5);
    }
    G.tracers = G.tracers.filter(q => { q.t += dt; const k = q.t / q.life; if (k > 1) return false; if (q.zig) { const n = Math.min(40, Math.ceil(q.a.distanceTo(q.b) * 4)); for (let i = 0; i <= n; i++) spk(tv.lerpVectors(q.a, q.b, i / n).add(tw.set(rand(-.25, .25), rand(-.25, .25), rand(-.25, .25))), .16, '#90c0ff', 1); tv.lerpVectors(q.a, q.b, .5); light(tv.x, tv.y, tv.z, 12, .4, .7, 1, 14); } else { const l = q.a.distanceTo(q.b); for (let i = 0; i < 16; i++) { const u = k - i * .14 / l * 3; if (u < 0) break; spk(tv.lerpVectors(q.a, q.b, u), .2 - i * .008, '#ffb060', 1 - i / 16); } tv.lerpVectors(q.a, q.b, k); light(tv.x, tv.y, tv.z, 9, 1, .5, .18, 9); } return true; });
    G.bits = G.bits.filter(b => {
      b.t += dt; const k = b.t / b.life; if (k > 1) return false; b.v.y -= b.g * dt; b.p.addScaledVector(b.v, dt); const s = b.s, p = b.p, c = b.col === 'smoke' ? null : col3(b.col);
      if (b.kind === 'light') light(p.x, p.y, p.z, s * 2.2 + 3, ...c, s * 7 * (1 - k)); else if (b.kind === 'fire') flame(p.x, p.y, p.z, s * (1 - k * .6), b.rot); else if (b.kind === 'star') spk(p, s * (b.grow ? .6 + k : 1.3 - k), b.col, 1 - k * k);
      else { b.v.multiplyScalar(1 - dt * 2.5); const g = lit(p), a = (1 - k) * .42; c ? gfx.puff(0, p.x, p.y, p.z, s * (.6 + k), c[0] * .7 + g[0] * .3, c[1] * .7 + g[1] * .3, c[2] * .7 + g[2] * .3, a, b.rot + k * .4, b.rot) : gfx.puff(0, p.x, p.y, p.z, s * (.7 + k * 1.1), g[0] * .3 + U.fogC.value.r * .8, g[1] * .3 + U.fogC.value.g * .75, g[2] * .28 + U.fogC.value.b * .65, a * .8, b.rot + k * .4, b.rot); } return true;
    });
    for (const d of G.drops) { const c = col3(RARITY[ITEMS[d.id].r].color); d.m.position.copy(d.p).setY(d.p.y + Math.sin(d.t * 2.2) * .1); d.m.rotation.y = d.t * 1.4; light(d.p.x, d.p.y, d.p.z, 8, ...c, 5); gfx.puff(3, d.p.x, d.p.y - 1.3, d.p.z, 3.4, ...c, .8); if (Math.random() < dt * 5) bit('star', d.p, { s: .1, col: RARITY[ITEMS[d.id].r].color, v: V(rand(-.6, .6), 1.6, rand(-.6, .6)), g: 0, life: 1 }); }
    for (const t of G.things) { if (t.used || t.p.distanceToSquared(eye) > 1200) continue; const y = t.p.y; if (t.kind === 'altar') light(t.p.x, y + 1.9, t.p.z, 7, 1, .5, .15, 2.6 * fl(t.p.x)); else if (t.kind === 'nest') light(t.p.x, y + 2.3, t.p.z, 9, .3, .85, 1, 3.5); else if (t.kind === 'coffer') light(t.p.x + Math.sin(t.m.rotation.y) * 1.2, y + .9, t.p.z + Math.cos(t.m.rotation.y) * 1.2, 7, 1, .2, .08, 2.8); else light(t.p.x + Math.sin(t.m.rotation.y), y + .9, t.p.z + Math.cos(t.m.rotation.y), 5, 1, .55, .2, .8); }
    for (let i = 0; i < Math.min(G.pals, 10); i++) { const a = T * 1.6 + i / G.pals * TAU; tw.set(G.p.x + Math.sin(a) * 1.4, G.p.y + 2.5 + Math.sin(T * 3 + i) * .25, G.p.z + Math.cos(a) * 1.4); spk(tw, .3, '#a0e0ff'); light(tw.x, tw.y, tw.z, 5, .4, .8, 1, .8); }
    let n = 0; const Z = (x, z, r, t, kind, seed) => { if (n >= MAXZ) return; U.zo.value[n].set(x, z, r, t); U.zk.value[n++].set(kind, 0, seed, world.ground(x, z)); }; if (G.active >= 0) { const p = world.beaconPos[G.active]; Z(p.x, p.z, RAD, G.charge / 100, 1, 1); } for (const w of G.waves) { Z(w.x, w.z, w.r, 0, 2, w.max); } for (const z of G.zones) Z(z.x, z.z, z.r, 1 - z.t / z.max, 0, (z.x * 7.3) % 5); U.zn.value = n;
  } else { U.zn.value = 0; heroMesh.rotation.x = heroMesh.fall = 0; }
  drawMate(dt);
  embers = embers.filter(e => { e.t += dt / 1.8; e.p.addScaledVector(e.v, dt); e.v.x += rand(-2, 2) * dt; e.v.z += rand(-2, 2) * dt; spk(e.p, .045, '#ff7a28', 1 - e.t); return e.t < 1 && embers.length < 160; });
  scene.updateMatrixWorld(); heroMesh.J.wpn.localToWorld(tw.set(0, 0, .92)); if (heroMesh.visible) light(tw.x, tw.y, tw.z, 17, 1, .56, .22, (G && G.shoot > 0 ? 17 : 13) * fl(3)); if (heroMesh.visible) gfx.puff(1, tw.x, tw.y, tw.z, .42, .8, .36, .1, .5);
  bodies.begin(); if (heroMesh.visible) bodies.add(heroMesh, heroMesh.scale.x); if (mateMesh.visible) bodies.add(mateMesh, mateMesh.scale.x); if (G) { const near = [...G.foes.filter(e => e.m.visible && e.born <= 0).map(e => [e.p.distanceToSquared(eye) - (e.d.boss ? 900 : 0), e]), ...G.things.map(t => [t.p.distanceToSquared(eye) + 30, 0, t])].sort((a, b) => a[0] - b[0]).slice(0, 9); for (const [, e, t] of near) if (e) bodies.add(e.m, e.m.scale.x); else if (t.kind === 'nest') bodies.solid(t.p, 1.8, 2.6, .36, .05, [.05, .06, .07]); else bodies.solid(t.p, .42, .8, .5, 0, t.kind === 'chest' ? [.1, .07, .04] : [.16, .13, .08]); } bodies.end();
  sendLights(); gfx.hurt.value = lerp(gfx.hurt.value, G && (G.hurt > 0 || G.hp < S.hp * .25) ? 1 : 0, .15); gfx.render(cam);
}

/* ---------- Інтерфейс ---------- */
const set = (id, v) => { const e = $(id); if (e._v !== v) { e._v = v; e.textContent = v; } }, bar = (id, k) => { const v = (clamp(k, 0, 1) * 100).toFixed(1) + '%', e = $(id); if (e._w !== v) { e._w = v; e.style.width = v; } };
const time = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function banner(a, b) { const e = $('banner'), t = document.createElement('b'), u = document.createElement('span'); t.textContent = a; u.textContent = b || ''; e.replaceChildren(t, u); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function renderBag() { const h = Object.entries(G.items).sort((a, b) => ITEMS[b[0]].r - ITEMS[a[0]].r).map(([id, n]) => `<i style="color:${RARITY[ITEMS[id].r].color}"><svg viewBox="0 0 24 24">${ITEMS[id].icon}</svg>${n > 1 ? `<em>${n}</em>` : ''}</i>`).join(''); $('bag').innerHTML = h; }
const bagList = () => Object.entries(G.items).map(([id, n]) => { const i = ITEMS[id]; return `<li><svg viewBox="0 0 24 24" style="color:${RARITY[i.r].color}">${i.icon}</svg><div><b>${i.name}${n > 1 ? ' ×' + n : ''}</b><span>${i.desc}</span></div></li>`; }).join('') || '<li><div><span>Поки порожньо. Предмети лежать у скринях.</span></div></li>';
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
  for (const e of G.foes) if (e.seen > 0 && !e.d.boss) { const p = pr(center(e).setY(e.p.y + (e.d.fly ? e.size * .4 : e.size * 1.02))); if (!p.ok) continue; const W = 44 + e.d.r * 8; hc.fillStyle = 'rgba(8,7,6,.75)'; hc.fillRect(p.x - W / 2 - 1, p.y - 2, W + 2, 5); hc.fillStyle = e.elite ? '#86a9c9' : '#a3261c'; hc.fillRect(p.x - W / 2, p.y - 1, W * clamp(e.hp / e.max, 0, 1), 3); }
  G.nums = G.nums.filter(n => { n.t += dt; if (n.t > .85) return false; const p = pr(n.p), k = n.t / .85; if (!p.ok) return true; hc.globalAlpha = k > .7 ? (1 - k) / .3 : 1; hc.font = `${(n.big ? 28 : 20) * (k < .15 ? 1.4 - k * 2.6 : 1)}px Forum,serif`; hc.lineWidth = 3; hc.strokeStyle = 'rgba(8,7,6,.8)'; hc.strokeText(n.txt, p.x + n.x, p.y - k * 46); hc.fillStyle = n.col; hc.fillText(n.txt, p.x + n.x, p.y - k * 46); hc.globalAlpha = 1; return true; });
  if (mate) { const q = pr(tw.copy(mate.p).setY(mate.p.y + (mate.down ? 1.2 : 2.7)).clone()); if (q.ok && q.x > 0 && q.x < w) { const y = clamp(q.y, 90, h - 120); hc.font = '16px Forum,serif'; hc.lineWidth = 3; hc.strokeStyle = 'rgba(8,7,6,.8)'; hc.fillStyle = mate.down ? '#e0604c' : '#a9c8e6'; const n = mate.down ? 'Підніми друга' : 'Друг'; hc.strokeText(n, q.x, y - 8); hc.fillText(n, q.x, y - 8); hc.fillStyle = 'rgba(8,7,6,.75)'; hc.fillRect(q.x - 27, y - 2, 54, 5); hc.fillStyle = '#7fa6c9'; hc.fillRect(q.x - 26, y - 1, 52 * clamp(mate.hp, 0, 1), 3); } }
  if (G.down) { hc.strokeStyle = 'rgba(8,7,6,.7)'; hc.lineWidth = 7; hc.beginPath(); hc.arc(w / 2, h * .6, 30, 0, TAU); hc.stroke(); hc.strokeStyle = '#d98a3a'; hc.lineWidth = 4; hc.beginPath(); hc.arc(w / 2, h * .6, 30, -PI2, -PI2 + TAU * clamp(G.rev || 0, 0, 1)); hc.stroke(); }
  world.beaconPos.forEach((b, i) => { if (G.beacons[i] || (G.active >= 0 && G.active !== i)) return; const d = Math.hypot(b.x - G.p.x, b.z - G.p.z); if (d < 16) return; const q = b.clone().setY(b.y + 19); tw.copy(q).sub(cam.position); if (tw.dot(fwd()) < 1) return; const p = pr(q); if (p.x < -20 || p.x > w + 20) return; const y = clamp(p.y, 84, h - 150); hc.beginPath(); hc.moveTo(p.x - 9, y - 9); hc.lineTo(p.x + 9, y - 9); hc.lineTo(p.x, y + 5); hc.closePath(); hc.fillStyle = '#d98a3a'; hc.lineWidth = 3; hc.strokeStyle = 'rgba(8,7,6,.8)'; hc.stroke(); hc.fill(); hc.font = '15px Forum,serif'; hc.strokeText(Math.round(d) + ' м', p.x, y - 16); hc.fillStyle = '#d8cfbd'; hc.fillText(Math.round(d) + ' м', p.x, y - 16); });
  if (mode === 'play') { const x = w / 2, y = h / 2; for (const [l, c] of [[3.4, 'rgba(8,7,6,.6)'], [1.4, '#e6dcc6']]) { hc.strokeStyle = c; hc.lineWidth = l; hc.beginPath(); hc.arc(x, y, 9 + G.shoot * 8, 0, TAU); hc.stroke(); hc.beginPath(); hc.arc(x, y, .6, 0, TAU); hc.stroke(); } }
}
const show = id => { for (const s of ['title', 'pause', 'end', 'coop', 'settings', 'credits', 'saves', 'bye']) $(s).hidden = s !== id; $('play').hidden = mode !== 'play'; };
let locked = false;
function lock() { if (touch) return; try { const r = $('view').requestPointerLock(); r?.catch?.(() => { }); } catch { } }
const softWarn = () => soft && banner('Гра йде без відеокарти', 'Увімкни апаратне прискорення в налаштуваннях браузера');
function start() { if (Net.guest) return; Sound.start(); newRun(); if (Net.on) Net.send('start', G.things.map(t => [t.id, t.kind, r3(t.p), t.cost, r2(t.m.rotation.y), t.used])); mode = 'play'; sub = ''; show(); lock(); softWarn(); }
/* ---------- Збереження: «auto» — поточний забіг, «cp1»/«cp2» — після маяків ---------- */
let mem = {}; const store = { get(k) { try { return JSON.parse(localStorage['lampSave_' + k] || 'null'); } catch { return mem[k] || null; } }, set(k, v) { mem[k] = v; try { v ? localStorage['lampSave_' + k] = JSON.stringify(v) : localStorage.removeItem('lampSave_' + k); } catch { } } };
function save(slot = 'auto') {
  if (!G || Net.on || G.ended || G.hp <= 0 || G.lit > 2) return; const s = { when: Date.now(), p: G.p.toArray(), things: G.things.map(t => [t.kind, t.p.toArray(), t.cost, t.m.rotation.y, t.tries, t.used ? 1 : 0]), drops: G.drops.map(d => [d.id, d.p.toArray()]) };
  for (const k of ['t', 'hp', 'gold', 'xp', 'lvl', 'kills', 'items', 'pals', 'lit', 'loop', 'beacons', 'credits']) s[k] = G[k]; store.set(slot, s);
}
function loadRun(slot) {
  const s = store.get(slot); if (!s) return; Sound.start(); newRun(); G.things.forEach(t => gone(t.m)); G.things = []; const { p, things, drops, when, ...rest } = s; Object.assign(G, JSON.parse(JSON.stringify(rest))); G.p.fromArray(p); if (G.p.y < world.ground(p[0], p[2])) G.p.y = world.ground(p[0], p[2]); G.safe.copy(G.p); stats(); G.hp = Math.min(s.hp, S.hp); things.forEach(t => addThing(t[0], V(...t[1]), t[2], t[3], t[4], t[5])); drops.forEach(d => drop(d[0], V(...d[1]))); G.beacons.forEach((b, i) => lightBeacon(i, b)); G.inv = 2; renderBag(); banner(MAP.name, `Маяки: ${G.lit} з 3`); mode = 'play'; show(); lock(); gfx.reset = 1;
}
setInterval(() => mode === 'play' && save(), 15000); addEventListener('pagehide', () => mode !== 'title' && save());
function pause() { if (mode !== 'play' || G.ended) return; save(); mode = 'pause'; mouse.fire = mouse.alt = false; for (const k in keys) keys[k] = false; $('items').innerHTML = bagList(); show('pause'); if (document.pointerLockElement) document.exitPointerLock(); }
function resume() { mode = 'play'; show(); lock(); }
function over(win) {
  if (G.ended) return; G.ended = true; G.win = win; if (!Net.on) store.set('auto', null); mouse.fire = mouse.alt = false; Sound.heat = 0; Sound.play(win ? 'bell' : 'over'); if (!win) { G.hp = 0; boom(G.p.clone().setY(G.p.y + 1.5), 5); } const score = Math.round(G.kills * 10 + (G.lit + G.loop * 3) * 1000 + G.t); const rec = score > best; if (rec) { best = score; try { localStorage.lampBest = best; } catch { } }
  setTimeout(() => { if (!G?.ended) return; mode = 'over'; if (document.pointerLockElement) document.exitPointerLock(); $('endt').textContent = win ? 'Світанок настав' : 'Полум’я згасло'; $('ends').textContent = win ? 'Три маяки горять, і кораблі знову бачать берег.' : `Ніч дійшла до стадії «${$('night').textContent}».`; $('stats').innerHTML = [['Час', time(G.t)], ['Маяки', G.lit + G.loop * 3], ['Вороги', G.kills], ['Рівень', G.lvl], ['Предмети', Object.values(G.items).reduce((a, b) => a + b, 0)], [rec ? 'Новий рекорд' : 'Рахунок', score]].map(([a, b]) => `<div><dd>${b}</dd><dt>${a}</dt></div>`).join(''); $('more').hidden = !win || Net.guest; $('again').hidden = Net.guest; show('end'); }, win ? 600 : 1500);
}
$('again').onclick = start; $('resume').onclick = resume; const leave = () => { if (Net.on) { Net.send('bye'); const pc = Net.pc; Net.on = false; mate = null; const r = Room.r; let n = 0; const t = setInterval(() => { if (Net.pc !== pc || Room.r !== r) return clearInterval(t); if (++n > 20 || n > 3 && !(r && Room.q.length)) { clearInterval(t); Net.close(); } }, 100); } }; $('quit').onclick = () => { save(); leave(); title(); }; $('home').onclick = () => { leave(); title(); };
$('more').onclick = () => { G.ended = false; relight(); resume(); banner('Безкінечна ніч', 'Маяки згасли, а боси зібрали друзів'); };
const all = (q, f) => document.querySelectorAll(q).forEach(f), muteTxt = () => all('.mute', b => b.textContent = Sound.muted ? 'Увімкнути звук' : 'Вимкнути звук'); all('.mute', b => b.onclick = () => { Sound.mute(); muteTxt(); });
all('.sens', s => s.value = sens); all('.sens', s => s.oninput = e => { sens = +e.target.value; all('.sens', q => q.value = sens); try { localStorage.lampSens = sens; } catch { } });
$('skills').innerHTML = HERO.skills.map((s, i) => `<div data-s="${i}"><u id="cd${i}"></u><svg viewBox="0 0 24 24">${['<path d="M12 1l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z"/>', '<path d="M9 1h6v5l4 5v11H5V11l4-5z"/>', '<path d="M2 5h9l-2 3H2zM1 10h8l-2 3H1zM3 15h6l-2 3H3zM12 3l10 9-10 9 3-9z"/>', '<path d="M17 1l2 5 5 1-4 3 1 5-4-3-5 3 2-5-4-4h5zM10 11L2 22M6 9l-5 7M15 16l-4 6" stroke="currentColor" stroke-width="2.4"/>'][i]}</svg><b id="ct${i}"></b><kbd>${s.key}</kbd></div>`).join('');
$('how').innerHTML = [['WASD', 'біг, Shift — швидше'], ['Пробіл', 'стрибок'], ...HERO.skills.map(s => [s.key, s.name.toLowerCase()]), ['E', 'взаємодія'], ['Esc', 'пауза й предмети']].map(([k, v]) => `<li><kbd>${k}</kbd>${v}</li>`).join('');

addEventListener('keydown', e => { if (ready && mode === 'title') menuKey(e); if (mode === 'pause' && !e.repeat && (e.code === 'KeyP' || e.code === 'Tab')) { e.preventDefault(); return resume(); } if (mode !== 'play') return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; keys[e.code] = true; if (e.code === 'Space') jump(); if (e.code === 'KeyE') interact(); if (e.code === 'KeyQ') skill(2); if (e.code === 'KeyR') skill(3); if (e.code === 'KeyF') skill(1); if (['Escape', 'KeyP', 'Tab'].includes(e.code)) pause(); if (e.code === 'KeyM') { Sound.mute(); muteTxt(); } });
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

/* ---------- Головне меню ---------- */
let sub = '', sure = false, onMenu = 1;
const items = [...document.querySelectorAll('#menu button')], ACT = {
  cont: () => loadRun('auto'), fresh: () => { if (store.get('auto') && !sure) { sure = true; $('fresh').textContent = 'Стерти забіг?'; return; } start(); },
  saves: () => { const L = [['auto', 'Поточний забіг'], ['cp1', 'Після першого маяка'], ['cp2', 'Після другого маяка']].map(([k, n]) => [k, n, store.get(k)]).filter(x => x[2]); $('slots').innerHTML = L.map(([k, n, s]) => `<li><button data-k="${k}"><b>${n}</b><span>${time(s.t)}, рівень ${s.lvl}, маяки ${s.lit} з 3, ${new Date(s.when).toLocaleString('uk', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></button></li>`).join('') || '<li>Збережень ще немає. Гра зберігається сама: під час забігу та після кожного маяка.</li>'; all('#slots button', b => b.onclick = () => loadRun(b.dataset.k)); open_('saves'); },
  settings: () => open_('settings'), credits: () => open_('credits'), coop: () => { open_('coop'); coopOpen(); }, bye: () => { window.close(); open_('bye'); },
};
function open_(id) { sub = id; show(id); $(id).querySelector('button,select')?.focus(); }
function closeSub() { const f = sub; sub = ''; show('title'); items.find(b => b.dataset.a === f)?.focus(); }
function sel(i) { onMenu = i; items.forEach((b, k) => b.classList.toggle('on', k === i)); if (items[i].dataset.a !== 'fresh' && sure) { sure = false; $('fresh').textContent = 'Нова гра'; } }
items.forEach((b, i) => { b.onclick = () => { sel(i); ACT[b.dataset.a](); }; b.onpointerenter = b.onfocus = () => b.disabled || sel(i); }); all('.back', b => b.onclick = closeSub);
function menuKey(e) {
  if (sub) { if (e.code === 'Escape') closeSub(); return; } const d = { ArrowDown: 1, KeyS: 1, ArrowUp: -1, KeyW: -1 }[e.code]; if (d) { e.preventDefault(); let i = onMenu; do i = (i + d + items.length) % items.length; while (items[i].disabled); items[i].focus(); }
  if (e.code === 'Enter' && document.activeElement === document.body) { e.preventDefault(); items[onMenu].click(); }
}
const crows = Array.from({ length: 8 }, (_, i) => ({ x: Math.random(), y: .1 + .3 * Math.random(), s: 5 + (i % 4) * 2.2, v: .006 + Math.random() * .007, f: Math.random() * 9 }));
function crowsDraw() { const w = innerWidth, h = innerHeight; hc.clearRect(0, 0, w, h); hc.strokeStyle = '#070608'; hc.lineCap = 'round'; for (const c of crows) { const x = ((c.x + T * c.v) % 1.1 - .05) * w, y = (c.y + Math.sin(T * .3 + c.f) * .015) * h, a = Math.sin(T * 6 + c.f) * (Math.sin(T * .7 + c.f) > 0 ? 1 : .15), s = c.s; if (x < w * (w > h ? .38 : .6)) continue; hc.lineWidth = s * .28; hc.beginPath(); hc.moveTo(x - s * 1.5, y - s * a * .8); hc.quadraticCurveTo(x - s * .6, y - s * (.35 + a * .3), x, y); hc.quadraticCurveTo(x + s * .6, y - s * (.35 + a * .3), x + s * 1.5, y - s * a * .8); hc.stroke(); } }

/* ---------- Титул і головний цикл ---------- */
const MOON = U.moonD.value.clone();
function title() {
  mode = 'title'; sub = ''; show('title'); $('best').textContent = best ? `Рекорд: ${best}` : ''; clearRun(); G = null; [0, 1, 2].forEach(i => lightBeacon(i, 0)); const has = !!store.get('auto'); items[0].disabled = !has; sure = false; $('fresh').textContent = 'Нова гра'; sel(has ? 0 : 1);
  const w = innerWidth > innerHeight, a = world.vista + (w ? .1 : .06); U.ecl.value = 1; U.moonD.value.set(Math.sin(a - .06), .27, Math.cos(a - .06)).normalize(); U.moonC.value.setRGB(.5, .27, .25); U.amb.value.setRGB(.085, .09, .102); U.fogC.value.setRGB(.034, .035, .041); U.fogK.value = .0105; gfx.expo.value = 2; gfx.reset = 1;
}
function leaveTitle() { U.ecl.value = 0; U.fogK.value = .0085; gfx.expo.value = 2.3; U.moonD.value.copy(MOON); gfx.reset = 1; }
function titleShot() {
  const wide = innerWidth > innerHeight, h = world.loc(wide ? .15 : .3, 0), c = world.loc(wide ? .35 : .2, wide ? -5.4 : -7), A = world.vista; h.y = world.ground(h.x, h.z); c.y = Math.max(h.y + 1.5, world.ground(c.x, c.z) + .8) + Math.sin(T * .4) * .04; cam.position.copy(c); cam.position.x += Math.sin(T * .21) * .1;
  look.yaw = A + (wide ? .02 : .04); look.pitch = wide ? .07 : .02; cam.lookAt(tv.copy(cam.position).add(fwd())); heroMesh.visible = true; heroMesh.position.copy(h); heroMesh.rotation.y = A - .12; camLen = 9;
  poseHero(heroMesh, { t: T, phase: 0, move: 0, air: false, aim: false, pitch: 0, kick: 0, squash: 0, dash: false, lean: 0, menu: 1 }, 1 / 60);
}
let last = 0, slow = 0, frames = 0, auto = true, rt = 1, ready = false;
let fn = 0, ft = 0, fw = 0;
function frame(now) {
  if (!ready) return; requestAnimationFrame(frame); const raw = (now - last) / 1000; fn++; ft += raw; fw = Math.max(fw, raw); if (ft > .7) { fps = fn / ft; worst = fw; fn = ft = fw = 0; if (!$('diag').hidden) diag(); }
  const dt = Math.min(raw, .05); last = now; const live = mode === 'play' || Net.on && (mode === 'pause' || mode === 'over' && !G.ended); if (live || mode !== 'pause') T += dt;
  if (mode === 'title') titleShot(); else { if (live) { const n = Net.on ? clamp(Math.ceil(raw / .05), 1, 5) : 1, d = Net.on ? Math.min(raw, .25) / n : dt; for (let i = 0; i < n && G; i++) step(d); if (G) ui(); } camera(dt); }
  const q = live || mode === 'over' ? dt : 0; render(mode === 'title' ? dt : q); mode === 'title' ? crowsDraw() : overlay(q);
  // Автоматична якість: спершу роздільність, далі рівень
  if (!auto || document.hidden || raw > 1.5) return void (slow = frames = 0); slow += raw; if (++frames < 45 && !(slow > 1 && frames > 3)) return; const f = slow / frames; slow = frames = 0;
  if (f > 1 / 38) { // дуже повільно — одразу на найнижчий рівень, а якщо й цього замало, вимикаємо промені
    if (f > 1 / 20 && gfx.q) { gfx.q = 0; gfx.k = 1; } else if (gfx.k > .72) gfx.k *= f > 1 / 20 ? .7 : .85; else if (gfx.q) { gfx.q--; gfx.k = 1; } else if (rt) { rt = 0; gfx.k = .85; if (mode === 'play') banner('Промені вимкнено', 'Щоб гра йшла плавно. Клавіша T поверне їх'); } else if (gfx.k > .45) gfx.k *= .85; else return; resize(); quality(); } else if (f < 1 / 56 && gfx.k < 1 && Math.random() < .12) { gfx.k = Math.min(1, gfx.k * 1.1); resize(); }
}
/* ---------- Діагностика: що бачить відеокарта гравця ---------- */
const errs = []; addEventListener('error', e => errs.length < 6 && errs.push(String(e.message || 'не завантажився файл').slice(0, 160))); addEventListener('unhandledrejection', e => errs.length < 6 && errs.push(String(e.reason?.message || e.reason).slice(0, 160)));
let gpu = '', soft = false, fps = 0, worst = 0;
function readGpu() {
  const gl = gfx.r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); soft = /swiftshader|llvmpipe|software|basic render/i.test(gpu); $('softgl').hidden = !soft;
  gfx.r.debug.onShaderError = (g, p, v, f) => errs.length < 6 && errs.push('шейдер: ' + (g.getShaderInfoLog(f) || g.getShaderInfoLog(v) || g.getProgramInfoLog(p) || '?').slice(0, 220));
  $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; save(); try { localStorage.lampQ = 0; localStorage.lampR = 0; } catch { } $('loadt').textContent = 'Відеокарта не витримала навантаження. Після перезапуску графіка буде простішою.'; $('reload').hidden = false; $('load').hidden = false; document.exitPointerLock?.(); });
}
function diag() {
  $('diag').textContent = [`Відеокарта: ${gpu}${soft ? ' (ПРОГРАМНИЙ РЕЖИМ, прискорення вимкнено)' : ''}`, `Кадрів за секунду: ${fps.toFixed(0)}, найдовший кадр ${(worst * 1000).toFixed(0)} мс`, `Картинка ${gfx.W}×${gfx.H}, якість ${QUALITY[gfx.q].name.toLowerCase()}${auto ? ' (авто)' : ''}, промені ${rt ? 'є' : 'ні'}`,
    `Кооп: ${Net.on ? (Net.host ? 'господар' : 'гість') + (Room.r ? ', кімната' : ', напряму') + `, затримка ${(Clock.delay * 1000).toFixed(0)} мс, тиша ${((performance.now() - Net.seen) / 1000).toFixed(1)} с, черга ${Room.q.length}` : 'ні'}`, `Браузер: ${navigator.userAgent}`, `Помилки: ${errs.join(' | ') || 'немає'}`].join('\n');
}
function diagToggle() { const d = $('diag'); d.hidden = !d.hidden; if (!d.hidden) diag(); }
all('.dgo', b => b.onclick = diagToggle); $('reload').onclick = () => location.reload(); addEventListener('keydown', e => { if (e.code === 'KeyI' && ready && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) diagToggle(); });
/* ---------- Якість і трасування ---------- */
function setRt(v) { rt = v; try { localStorage.lampR = v; } catch { } quality(); }
function quality(set) {
  if (set !== undefined) { auto = set === 'auto'; gfx.k = 1; gfx.q = auto ? (touch ? 0 : 1) : +set; resize(); try { localStorage.lampQ = set; } catch { } }
  document.querySelectorAll('.qsel').forEach(s => { s.value = auto ? 'auto' : gfx.q; s.options[0].textContent = `Авто (${QUALITY[gfx.q].name.toLowerCase()})`; }); document.querySelectorAll('.rsel').forEach(s => { s.checked = !!rt; }); U.rtOn.value = rt; gfx.reset = 1;
}
document.querySelectorAll('.qsel').forEach(s => { s.innerHTML = '<option value="auto">Авто</option>' + QUALITY.map((q, i) => `<option value="${i}">${q.name}</option>`).join(''); s.onchange = () => quality(s.value); }); document.querySelectorAll('.rsel').forEach(s => s.onchange = () => setRt(s.checked ? 1 : 0));
addEventListener('keydown', e => { if (e.code === 'KeyT' && ready && !e.repeat) { setRt(1 - rt); if (mode === 'play') banner(rt ? 'Промені ввімкнено' : 'Промені вимкнено', ''); } });

// Якщо вкладку сховано, спільний світ не повинен завмерти
let hid = 0; setInterval(() => { const n = performance.now(); if (Net.on && G && document.hidden && mode !== 'over' && mode !== 'title') { for (let k = Math.min(40, (n - hid) / 50 | 0); k > 0 && G; k--) step(.05); last = n; } hid = n; }, 250);
async function boot() {
  const say = async (t, k) => { $('loadt').textContent = t; $('loadb').style.width = k * 100 + '%'; await new Promise(r => setTimeout(r, 20)); };
  try {
    gfx = new Gfx($('view')); if (!gfx.ok) throw 0; readGpu();
    await loadTextures(k => say('Тешемо каміння', k * .5)); await say('Зводимо абатство', .55); scene = gfx.scene; world = new World(gfx, !touch); await say('Розкладаємо шлях променів', .7); world.bake();
    heroMesh = rig(gfx, 'hero'); heroMesh.scale.setScalar(1.12); scene.add(heroMesh); mateMesh = rig(gfx, 'hero'); mateMesh.scale.setScalar(1.12); mateMesh.visible = false; mateMesh.material.uniforms.dye.value.set(.62, .85, 1.25); scene.add(mateMesh); bodies = new Bodies(); const dyed = (k, c, d) => { const m = gfx.surface(d ? ['DYN'] : []); m.uniforms.dye.value.set(...c).multiplyScalar(k); return m; }; propMat = dyed(1, [1, 1, 1]); usedMat = dyed(.3, [1, 1, 1]); relicMat = RARITY.map(r => dyed(1.6, col3(r.color), 1)); Object.values(FOE_MODEL).forEach(mesh);
    let q = 'auto'; try { q = localStorage.lampQ || 'auto'; if (localStorage.lampR === '0') rt = 0; } catch { } await say('Запалюємо ліхтар', .9); title(); quality(q); titleShot(); render(0); $('load').hidden = true; ready = true; muteTxt(); last = performance.now(); requestAnimationFrame(frame);
  } catch (e) { $('loadt').textContent = 'Не вдалося запустити графіку. Потрібен браузер із WebGL2 та ввімкнене апаратне прискорення.'; if (e) console.error(e); }
}
boot();
