// Вивантажує острів із браузерної версії (js/world.js) для Unity: рельєф, розстановку, вогні, перешкоди.
const fs = require('fs'), path = require('path'), vm = require('vm'), R = path.join(__dirname, '..');
const ctx = vm.createContext({ console, matchMedia: () => ({ matches: false }), document: { getElementById: () => null }, atob: s => Buffer.from(s, 'base64').toString('binary') }); ctx.window = ctx; ctx.self = ctx;
const src = ['lib/three.min.js', 'js/util.js', 'js/data.js', 'assets/models.js', 'js/world.js'].map(f => fs.readFileSync(path.join(R, f), 'utf8')).join('\n;\n');
vm.runInContext(src + `\n;const U = { tMap: {} }; const fake = { scene: { add() {} }, surface: () => new THREE.MeshBasicMaterial() }; const w = new World(fake, true);
globalThis.OUT = { size: SIZE, grid: GRID, cell: CELL, H: Array.from(w.H, x => +x.toFixed(3)), idx: w.landIdx, inst: Object.fromEntries(Object.entries(w.inst).map(([k, l]) => [k, l.map(m => { const p = V(), q = new THREE.Quaternion(), s = V(); m.decompose(p, q, s); return [...p.toArray(), ...q.toArray(), s.x].map(x => +x.toFixed(4)); })])),
 fires: w.fires.map(f => f.toArray()), beacons: w.beaconPos.map(f => f.toArray()), spawn: w.spawnPos.toArray(), cover: Array.from(w.map), col: w.colliders };`, ctx);
fs.writeFileSync(process.argv[2], JSON.stringify(ctx.OUT)); console.log(Object.entries(ctx.OUT.inst).map(([k, l]) => k + ':' + l.length).join(' '), 'fires', ctx.OUT.fires.length);
