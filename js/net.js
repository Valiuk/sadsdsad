'use strict';
/* Кооператив на двох. На claude.ai гравці зустрічаються в кімнаті сторінки (Room) за коротким кодом;
   деінде, зокрема з локального файлу, браузери з’єднуються напряму (WebRTC), а коди передаються вручну.
   Господар рахує ворогів, скрині та маяки; кожен гравець сам рахує свій рух, здоров’я та влучання. */
const Net = {
  pc: null, ev: null, st: null, on: false, host: false, seen: 0, out: 0, hits: {}, dead: new Set(),
  get guest() { return this.on && !this.host; },
  async pack(o) { const b = new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw')), u = new Uint8Array(await new Response(b).arrayBuffer()); return 'LH1.' + btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  async unpack(s) { s = s.replace(/\s+/g, ''); const i = s.indexOf('LH1.'); if (i < 0) throw 0; const b = atob(s.slice(i + 4).replace(/-/g, '+').replace(/_/g, '/')), u = Uint8Array.from(b, c => c.charCodeAt(0)); return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()); },
  open() {
    this.close(); const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] });
    this.ev = pc.createDataChannel('ev', { negotiated: true, id: 1 }); this.st = pc.createDataChannel('st', { negotiated: true, id: 2, ordered: false, maxRetransmits: 0 });
    this.ev.onopen = () => { this.on = true; this.seen = performance.now(); coopReady(); }; this.ev.onclose = () => this.pc === pc && this.lost(); for (const c of [this.ev, this.st]) c.onmessage = m => { this.seen = performance.now(); try { recv(JSON.parse(m.data)); } catch (e) { console.warn('coop', e); } };
    pc.onconnectionstatechange = () => { if (this.pc === pc && pc.connectionState === 'failed') this.on ? this.lost() : coopFail(); }; return pc;
  },
  gather(pc) { return new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 4000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }; }); },
  async invite() { const pc = this.open(); this.host = true; await pc.setLocalDescription(await pc.createOffer()); await this.gather(pc); return this.pack({ t: 'offer', s: pc.localDescription.sdp }); },
  async answer(code) { const d = await this.unpack(code); if (d.t !== 'offer') throw 0; const pc = this.open(); this.host = false; await pc.setRemoteDescription({ type: 'offer', sdp: d.s }); await pc.setLocalDescription(await pc.createAnswer()); await this.gather(pc); return this.pack({ t: 'answer', s: pc.localDescription.sdp }); },
  async accept(code) { const d = await this.unpack(code); if (d.t !== 'answer') throw 0; await this.pc.setRemoteDescription({ type: 'answer', sdp: d.s }); },
  close() { const pc = this.pc; this.pc = null; this.on = false; if (pc) pc.close(); Room.leave(); }, lost() { if (!this.on) return; this.close(); coopLost(); },
  send(...a) { if (Room.r) return Room.send(a); if (this.on && this.ev.readyState === 'open') this.ev.send(JSON.stringify(a)); }, state(o) { if (Room.r) return void (Room.st[o[0]] = o); if (this.on && this.st.readyState === 'open' && this.st.bufferedAmount < 60000) this.st.send(JSON.stringify(o)); },
};
/* Кімната claude.ai. Усе йде через presence: його може надсилати кожен, хто має доступ до сторінки, навіть глядач.
   Presence зберігає лише останнє значення, тому події стоять у черзі з номерами, доки другий бік не підтвердить їх. */
const Room = {
  api: undefined, r: null, code: '', peer: null, q: [], seq: 0, got: 0, n: 0, st: {}, gone: 0, timer: 0,
  size: o => new TextEncoder().encode(JSON.stringify(o)).length,
  async find() { if (this.api === undefined) { this.api = null; try { this.api = window.claude ? await claude.use('room') : null; } catch { } } return this.api; },
  async enter(code, host) {
    Net.close(); const r = await this.api.join('lh-' + code); Object.assign(this, { r, code, peer: null, q: [], seq: 0, got: 0, n: 0, st: {}, gone: 0 }); Net.host = host;
    const dead = () => { if (this.r !== r) return; Net.on ? Net.lost() : (this.leave(), coopFail()); }; r.onPeers(c => this.r === r && this.hear(c.peers), dead); this.timer = setInterval(() => this.flush(), 50); this.flush();
  },
  leave() { clearInterval(this.timer); const r = this.r; this.r = null; this.peer = null; if (r) r.leave().catch(() => { }); },
  // Постріли напарника — лише прикраса: якщо черга росте, їх можна пропустити
  send(a) { if ((a[0] === 'tr' || a[0] === 'mine') && this.q.length > 12) return; if (a[0] === 'start') this.st = {}; this.q.push([++this.seq, a]); },
  flush() {
    if (!this.r) return; const e = []; let left = 1500; for (const m of this.q) { left -= this.size(m) + 1; if (left < 0 && e.length) break; e.push(m); }
    let w = this.st.w || null; if (w) { const F = w[w.length - 1], out = []; let k = 2000; for (let i = 0; i < F.length; i++) { const f = F[(this.n * 7 + i) % F.length]; k -= this.size(f) + 1; if (k < 0) break; out.push(f); } w = [...w.slice(0, -1), out]; }
    this.r.presence({ v: 1, r: Net.host ? 'h' : 'g', to: this.peer, n: ++this.n, a: this.got, e, p: this.st.p || null, w }).catch(x => console.warn('coop', x));
    if (this.peer && Net.on) { if (this.gone && performance.now() - this.gone > 4000 || performance.now() - Net.seen > 12000) Net.lost(); }
  },
  hear(peers) {
    const me = peers.find(p => p.sameTab); if (!me) return; const others = peers.filter(p => !p.sameTab && p.presence.v === 1);
    if (!this.peer) {
      const o = others.find(p => p.presence.r === (Net.host ? 'g' : 'h') && (Net.host ? !p.presence.to : p.presence.to === me.peer));
      if (!o) { if (!Net.host && others.some(p => p.presence.r === 'h' && p.presence.to)) coopSay('У цій кімнаті вже грають двоє.', 1); return; }
      this.peer = o.peer; Net.on = true; Net.seen = performance.now(); this.flush(); coopReady();
    }
    const o = others.find(p => p.peer === this.peer); if (!o) { this.gone = this.gone || performance.now(); return; } this.gone = 0; const d = o.presence; if (d.n === this.ln) return; this.ln = d.n; Net.seen = performance.now();
    this.q = this.q.filter(m => m[0] > (+d.a || 0)); const run = m => { try { recv(m); } catch (e) { console.warn('coop', e); } };
    for (const m of Array.isArray(d.e) ? d.e : []) if (m[0] > this.got) { this.got = m[0]; run(m[1]); if (!this.r) return; }
    if (Array.isArray(d.w)) run(d.w); if (Array.isArray(d.p)) run(d.p);
  },
};
const r2 = x => Math.round(x * 100) / 100, r3 = v => [r2(v.x), r2(v.y), r2(v.z)], v3 = a => V(+a[0] || 0, +a[1] || 0, +a[2] || 0), TYPES = Object.keys(FOES);
let mate = null; // напарник: { p, v, yaw, … }
const alive = () => mate && !mate.down;
const tell = (...a) => { if (Net.on) Net.send(...a); };
// Подія від господаря, яку він сам уже виконав
const cast = (...a) => { if (Net.on && Net.host) Net.send(...a); };

/* ---------- Плавний рух: показуємо чужі тіла трохи в минулому, між двома відомими точками ---------- */
const Clock = {
  off: null, late: 0, delay: .15, t: 0, reset() { this.off = null; this.late = 0; this.delay = .15; this.t = 0; },
  hear(t) { const d = performance.now() / 1000 - t; if (this.off === null || Math.abs(d - this.off) > 3) { this.off = d; this.late = 0; } this.off = Math.min(d, this.off + .0004); this.late = Math.max(d - this.off, this.late * .985); },
  tick(dt) { if (this.off === null) return; this.delay += (clamp(this.late + .09, .11, .4) - this.delay) * Math.min(1, dt * 1.5); this.t = performance.now() / 1000 - this.off - this.delay; },
};
const track = (o, t, x, y, z) => { const L = o.trk ||= [], n = L[L.length - 1]; if (n && t <= n[0]) return; if (n && Math.hypot(x - n[1], z - n[3]) > 9) L.length = 0; L.push([t, x, y, z]); if (L.length > 24) L.shift(); };
function follow(o, out) {
  const L = o.trk, t = Clock.t; if (!L || !L.length) return; while (L.length > 2 && L[1][0] <= t) L.shift(); const a = L[0], b = L[1]; if (!b) return void out.set(a[1], a[2], a[3]);
  const k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1 + .12 / (b[0] - a[0])); out.set(lerp(a[1], b[1], k), lerp(a[2], b[2], Math.min(k, 1)), lerp(a[3], b[3], k));
}
/* ---------- Надсилання стану ---------- */
function netTick(dt) {
  if (!Net.on || !G) return; if ((Net.out -= dt) > 0) return; Net.out = .055;
  const me = ['p', ...r3(G.p), ...r3(G.v), r2(G.yaw), r2(look.pitch), G.shoot > 0 ? 1 : 0, G.ground ? 1 : 0, G.dash > 0 ? 1 : 0, G.down ? 1 : 0, r2(Math.max(0, G.hp) / S.hp), G.lvl, Math.round(performance.now()) / 1000]; Net.state(me);
  if (Net.host) Net.state(['w', r2(G.t), G.active, r2(G.charge), G.lit, G.loop, Math.round(performance.now()) / 1000, G.foes.filter(e => !e.dead).map(e => [e.id, TYPES.indexOf(e.type), e.elite === 'ember' ? 1 : e.elite === 'frost' ? 2 : 0, r2(e.p.x), r2(e.p.y), r2(e.p.z), Math.round(e.hp), Math.round(e.max), e.wind > 0 ? 1 : 0, e.rush > 0 ? 1 : 0, r2(e.yaw), e.burn > 0 ? 1 : 0])]);
  else for (const id in Net.hits) { Net.send('hit', +id, r2(Net.hits[id])); delete Net.hits[id]; }
  if (performance.now() - Net.seen > 9000) Net.lost();
}
/* ---------- Приймання ---------- */
const byId = id => G.foes.find(e => e.id === id), thingById = id => G.things.find(t => t.id === id);
function puppet(id, a) { const e = spawn(TYPES[a[1]], V(+a[3], +a[4], +a[5]), [null, 'ember', 'frost'][a[2]] || null); e.id = id; e.net = V(+a[3], +a[4], +a[5]); e.p.copy(e.net); if (e.d.boss) G.boss.push(e); return e; }
function recv(m) {
  const [k, ...a] = m;
  if (k === 'start') { if (Net.guest) { const L = Array.isArray(a[0]) ? a[0] : []; mate = null; Net.dead.clear(); Net.hits = {}; newRun(); L.slice(0, 200).forEach(t => PROP[t[1]] && (addThing(t[1], v3(t[2]), +t[3], +t[4], 0, t[5] ? 1 : 0).id = t[0])); mode = 'play'; sub = ''; show(); lock(); softWarn(); } return; }
  if (k === 'bye') return Net.lost(); if (!G) return;
  if (k === 'p') { const n = a.map(Number); if (n.some(x => !isFinite(x))) return; if (!mate) mate = { p: V(n[0], n[1], n[2]), v: V(), to: V(), yaw: n[6], phase: 0, hp: 1 }; Clock.hear(n[14]); track(mate, n[14], n[0], n[1], n[2]); mate.v.set(n[3], n[4], n[5]); Object.assign(mate, { ty: n[6], pitch: n[7], aim: n[8], ground: n[9], dash: n[10], down: n[11], hp: n[12], lvl: n[13] }); return; }
  if (k === 'tr') { G.tracers.length < 80 && G.tracers.push({ a: v3(a[0]), b: v3(a[1]), t: 0, life: clamp(+a[2], .03, .4), zig: a[3] ? 1 : 0 }); return; }
  if (k === 'mine') { const o = a[0]; shot({ p: v3(o.p), v: v3(o.v), g: +o.g || 0, mine: 1, ghost: 1, home: o.home ? 1 : 0, star: o.star ? 1 : 0, aoe: +o.aoe || 0, r: clamp(+o.r, .1, 1), col: /^#[0-9a-f]{6}$/i.test(o.col) ? o.col : '#ff8030', life: 5, mul: 0 }); return; }
  if (k === 'take') { const d = G.drops.find(d => d.k === a[0]); if (d) { G.drops = G.drops.filter(x => x !== d); gone(d.m); take(d); } return; }
  if (Net.host) { // прохання гостя
    if (k === 'hit') { const e = byId(a[0]); if (e && !e.dead) { e.hp -= Math.max(0, +a[1] || 0); e.flash = .09; e.seen = 4; if (e.hp <= 0) kill(e); } }
    if (k === 'burn') { const e = byId(a[0]); if (e) { e.burn = 3; e.burnD = Math.max(+a[1] || 0, e.burn > 0 ? e.burnD || 0 : 0); } }
    if (k === 'use') { const t = thingById(a[0]); if (!t || t.used) return tell('refund', +a[1] || 0); openThing(t, true); }
    if (k === 'beacon' && G.active < 0 && !G.beacons[a[0]] && world.beaconPos[a[0]]) ignite(a[0]);
    return;
  }
  if (k === 'w') {
    G.t = +a[0]; G.active = +a[1]; G.charge = +a[2]; G.loop = +a[4]; const st = +a[5]; if (!isFinite(st)) return; Clock.hear(st); Sound.heat = G.active >= 0 ? 1 : 0; const now = performance.now();
    for (const f of a[6]) { const id = +f[0]; if (Net.dead.has(id) || !TYPES[f[1]]) continue; const e = byId(id) || puppet(id, f); track(e, st, +f[3], +f[4], +f[5]); e.hp = +f[6]; e.max = +f[7]; e.wind = f[8] ? 1 : 0; e.rush = f[9] ? 1 : 0; e.ny = +f[10]; e.burn = f[11] ? 1 : 0; e.last = now; }
    for (const e of [...G.foes]) if (now - (e.last || now) > 1500) { gone(e.m); e.dead = 1; G.boss = G.boss.filter(b => b !== e); } return;
  }
  switch (k) {
    case 'kill': { Net.dead.add(a[0]); const e = byId(a[0]); if (e) kill(e); break; }
    case 'hurt': hurt(+a[0] || 0, a[1]); break;
    case 'shot': { const o = a[0]; shot({ ...o, p: v3(o.p), v: v3(o.v), col: /^#[0-9a-f]{6}$/i.test(o.col) ? o.col : '#ff5a20' }); break; }
    case 'zone': zone(...a.slice(0, 5).map(Number), a[5]); break; case 'wave': wave(v3(a[0]), +a[1], +a[2], +a[3]); break;
    case 'thing': { const t = thingById(a[0]); if (t) { t.cost = +a[1]; t.used = a[2] ? 1 : 0; if (t.used) t.m.material = usedMat; Sound.play('chest'); } break; }
    case 'add': if (PROP[a[1]]) addThing(a[1], v3(a[2]), +a[3], +a[4]).id = a[0]; break;
    case 'drop': if (ITEMS[a[1]]) { const d = drop(a[1], v3(a[2]), +a[3]); d.k = a[0]; } break;
    case 'pal': G.pals++; num(G.p.clone().setY(G.p.y + 3), 'Душа йде за тобою', '#a0e0ff'); break; case 'refund': G.gold += Math.max(0, +a[0] || 0); break;
    case 'lit': G.beacons[a[0]] = 1; G.lit = +a[1]; G.active = -1; lightBeacon(a[0], true); litFx(world.beaconPos[a[0]]); break;
    case 'relight': G.lit = 0; G.beacons = [0, 0, 0]; [0, 1, 2].forEach(i => lightBeacon(i, false)); G.things = G.things.filter(t => !t.used || (gone(t.m), false)); if (G.ended) { G.ended = false; resume(); } break;
    case 'ban': banner(String(a[0]).slice(0, 80), String(a[1] || '').slice(0, 120)); break; case 'boss': Sound.play('boss'); G.shake = .6; break; case 'over': over(!!a[0]); break;
  }
}
function moveMate(dt) {
  Clock.tick(dt); if (!mate) return; const k = 1 - Math.exp(-dt * 14); follow(mate, mate.p); mate.yaw += Math.atan2(Math.sin(mate.ty - mate.yaw), Math.cos(mate.ty - mate.yaw)) * k; mate.phase += Math.hypot(mate.v.x, mate.v.z) * dt * 1.05;
  // Підняти пораненого: досить постояти поруч
  if (G.down) { if (!mate.down && mate.p.distanceTo(G.p) < 3.2) { G.rev = (G.rev || 0) + dt / 3.5; if (G.rev >= 1) standUp(.45); } else G.rev = Math.max(0, (G.rev || 0) - dt * .4); if (mate.down && Net.host && !G.ended) { cast('over', 0); over(false); } }
}
function movePuppet(e, dt) { e.t += dt; e.flash -= dt; e.seen -= dt; if (e.born > 0) e.born -= dt; tv.copy(e.p); follow(e, e.p); if (dt > 0) { e.v.x = lerp(e.v.x, (e.p.x - tv.x) / dt, .2); e.v.z = lerp(e.v.z, (e.p.z - tv.z) / dt, .2); } if (e.burn && Math.random() < dt * 9) bit('fire', center(e), { s: .55, v: V(0, 3, 0), g: 0 }); }
function standUp(k) { G.down = 0; G.rev = 0; G.hp = S.hp * k; G.inv = 2.5; Sound.play('level'); boom(G.p.clone().setY(G.p.y + 1), 4); }

/* ---------- Вікно з’єднання ---------- */
const coopSay = (t, bad) => { $('coopmsg').textContent = t; $('coopmsg').classList.toggle('bad', !!bad); }, coopShow = id => { for (const s of ['c-pick', 'c-host', 'c-join', 'c-ready', 'c-rhost', 'c-rjoin']) $(s).hidden = s !== id; };
async function coopOpen() {
  if (Net.on) return coopReady(); if (Room.r) Room.leave(); coopShow('c-pick'); const hosted = !!window.claude, b = [$('c-make'), $('c-enter')]; $('c-ip').hidden = hosted;
  if (!hosted) return coopSay(window.RTCPeerConnection && window.CompressionStream ? '' : 'Цей браузер не підтримує пряме з’єднання. Онови його або відкрий гру в іншому.', 1);
  b.forEach(x => x.disabled = true); coopSay('Шукаємо зв’язок…'); const ok = await Room.find(); b.forEach(x => x.disabled = !ok);
  if (sub === 'coop' && !Room.r) coopSay(ok ? '' : NOROOM, !ok);
}
const NOROOM = 'Тут зв’язку немає. Обоє маєте увійти в Claude, а власник сторінки має запросити друга кнопкою «Поділитися»: самого публічного посилання не досить.';
function coopReady() { Clock.reset(); sub = 'coop'; show('coop'); coopShow('c-ready'); $('c-go').hidden = !Net.host; coopSay(Net.host ? 'Друг під’єднався. Можна вирушати.' : 'З’єднано. Гру почне господар.'); Sound.start(); }
function coopFail() { if (sub === 'coop') { coopShow('c-pick'); coopSay('З’єднатися не вдалося. ' + (window.claude ? NOROOM : 'Мережа когось із вас може блокувати прямі з’єднання: спробуйте іншу, наприклад мобільний інтернет.'), 1); } }
function coopLost() { mate = null; if (!G || mode === 'title') { if (sub === 'coop') { coopShow('c-pick'); coopSay('Друг від’єднався.', 1); } return; } if (mode === 'over') { $('again').hidden = false; return; } G.foes.forEach(e => { e.cd = rand(1, 2); e.wind = e.rush = 0; e.go = null; }); if (G.down) return over(false); banner('Друг від’єднався', 'Далі ти сам. Світ лишається таким, як був'); }
{
  const code = async (b, f, area) => { b.disabled = true; try { $(area).value = await f(); coopSay(''); return true; } catch (e) { coopSay('Код не підходить. Скопіюй його повністю й спробуй ще раз.', 1); return false; } finally { b.disabled = false; } };
  const enter = async (b, c, host) => { b.disabled = true; coopSay('Заходимо…'); try { await Room.enter(c, host); if (!Net.on) coopSay(host ? 'Чекаємо на друга…' : 'Шукаємо господаря з цим кодом…'); return true; } catch (x) { coopSay(x && x.code === 'upstream_error' ? 'Сервер не відповів. Спробуй ще раз.' : NOROOM, 1); } finally { b.disabled = false; } };
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
  $('c-rgo').onsubmit = e => { e.preventDefault(); const c = $('c-rin').value.toLowerCase().replace(/[^a-z0-9]/g, ''); if (c.length !== 6) return coopSay('У коді має бути 6 латинських літер і цифр.', 1); enter($('c-rbtn'), c, false); };
  $('c-make').onclick = async e => { if (window.claude) { const c = newCode(); if (await enter(e.target, c, true) && !Net.on) { $('c-code').value = c.toUpperCase(); coopShow('c-rhost'); } return; } coopSay('Готуємо код…'); if (await code(e.target, () => Net.invite(), 'c-offer')) { $('c-ans').value = ''; coopShow('c-host'); } }; $('c-enter').onclick = () => { if (window.claude) { coopSay(''); coopShow('c-rjoin'); $('c-rin').focus(); return; } $('c-in').value = $('c-reply').value = ''; $('c-back').hidden = true; coopSay(''); coopShow('c-join'); $('c-in').focus(); };
  $('c-link').onclick = async e => { if (await code(e.target, async () => { await Net.accept($('c-ans').value); return $('c-offer').value; }, 'c-offer')) { coopSay('З’єднуємося…'); const pc = Net.pc; setTimeout(() => Net.pc === pc && !Net.on && coopFail(), 25000); } };
  $('c-next').onclick = async e => { coopSay('Готуємо відповідь…'); if (await code(e.target, () => Net.answer($('c-in').value), 'c-reply')) { $('c-back').hidden = false; coopSay('Чекаємо, поки друг вставить твою відповідь.'); } };
  for (const [b, a] of [['c-copy1', 'c-offer'], ['c-copy2', 'c-reply'], ['c-copy3', 'c-code']]) $(b).onclick = async () => { const t = $(a); let ok = false; try { await navigator.clipboard.writeText(t.value); ok = true; } catch { t.focus(); t.select(); try { ok = document.execCommand('copy'); } catch { } } $(b).textContent = ok ? 'Скопійовано' : 'Виділено, скопіюй вручну'; setTimeout(() => $(b).textContent = 'Скопіювати', 2200); };
  $('c-go').onclick = () => start();
}
