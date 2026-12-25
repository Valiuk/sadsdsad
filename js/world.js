'use strict';
const INK_HEX = 0x2b1a16;
// Допоміжна математика, геометрія з контуром та єдиний острів гри.

const TAU = Math.PI * 2, PI2 = Math.PI / 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function noise2(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return lerp(lerp(h(X, Y), h(X + 1, Y), u), lerp(h(X, Y + 1), h(X + 1, Y + 1), u), v);
  };
}

/* ---------- Геометрія з кольорових деталей ---------- */
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1), ball: new THREE.IcosahedronGeometry(1, 2), gem: new THREE.OctahedronGeometry(1, 0),
  cone: new THREE.ConeGeometry(1, 1, 14), cyl: new THREE.CylinderGeometry(1, 1, 1, 28), taper: new THREE.CylinderGeometry(.6, 1, 1, 28), ring: new THREE.TorusGeometry(1, .16, 8, 20),
};
// Деталь: [форма, колір, позиція, масштаб, поворот]. inflate > 0 дає роздуту копію для чорнильного контуру.
function merge(parts, inflate = 0) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = V(), w = V();
  for (const [g, color, p, s, r = [0, 0, 0]] of parts) {
    const src = GEO[g], geo = src.index ? src.toNonIndexed() : src, a = geo.attributes.position, n = geo.attributes.normal, avg = {};
    m.compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? V(s, s, s) : V(...s)); nm.getNormalMatrix(m); c.set(color);
    const key = i => [a.getX(i), a.getY(i), a.getZ(i)].map(x => Math.round(x * 200)).join();
    if (inflate) for (let i = 0; i < a.count; i++) { w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); (avg[key(i)] ||= V()).add(w); }
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m); w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      if (inflate) v.addScaledVector(avg[key(i)].clone().normalize(), inflate);
      pos.push(v.x, v.y, v.z); nor.push(w.x, w.y, w.z); col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [k, d] of [['position', pos], ['normal', nor], ['color', col]]) out.setAttribute(k, new THREE.Float32BufferAttribute(d, 3));
  return out;
}
const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 200, 255]), 4, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const MAT = { toon: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }), ink: new THREE.MeshBasicMaterial({ color: INK_HEX, side: THREE.BackSide }) };
function model(parts, ink = .07) { const g = new THREE.Group(); g.add(new THREE.Mesh(merge(parts), MAT.toon), new THREE.Mesh(merge(parts, ink), MAT.ink)); return g; }

const PROPS = {
  chest: () => model([['box', 0xb5673c, [0, .45, 0], [1.6, .9, 1.1]], ['cyl', 0xcf7f48, [0, .9, 0], [.55, 1.6, .55], [0, 0, PI2]], ['box', 0xffd65c, [-.5, .7, 0], [.16, 1.5, 1.18]], ['box', 0xffd65c, [.5, .7, 0], [.16, 1.5, 1.18]], ['box', 0xfff0c8, [0, .85, .6], [.34, .4, .12]]]),
  coffer: () => model([['box', 0x2f7f86, [0, .65, 0], [2.2, 1.3, 1.5]], ['cyl', 0x4fa39c, [0, 1.3, 0], [.75, 2.2, .75], [0, 0, PI2]], ['box', 0xffd65c, [-.85, .8, 0], [.24, 1.7, 1.6]], ['box', 0xffd65c, [.85, .8, 0], [.24, 1.7, 1.6]], ['ball', 0xef6a4c, [0, 1.25, .8], .26]]),
  altar: () => model([['taper', 0x8f6a8c, [0, .55, 0], [1.1, 1.1, 1.1]], ['cyl', 0xb58fae, [0, 1.15, 0], [.95, .2, .95]], ['ring', 0xffd65c, [0, 2.2, 0], .6], ['gem', 0xef6a4c, [0, 2.2, 0], [.24, .4, .24]]]),
  nest: () => model([['cyl', 0x8a5a3c, [0, .9, 0], [.14, 1.8, .14]], ['ball', 0xd9a45c, [0, 2, 0], [.7, .75, .7]], ['cone', 0xef6a4c, [0, 2.95, 0], [.95, .75, .95]], ['ball', 0x2b1a16, [0, 2, .55], [.26, .3, .2]], ['ball', 0xf4ff9a, [0, 1.95, .68], .13]]),
};
function beaconModel() {
  const g = model([
    ['cyl', 0xb58a6c, [0, .4, 0], [4.4, .8, 4.4]], ['cyl', 0xcfa580, [0, 1, 0], [3.5, .6, 3.5]], ['taper', 0xfff0d8, [0, 6, 0], [2.5, 10, 2.5]],
    ['cyl', 0xe2604a, [0, 4.2, 0], [2.3, 1.5, 2.3]], ['cyl', 0xe2604a, [0, 8, 0], [1.92, 1.4, 1.92]], ['cyl', 0x4a2f3c, [0, 11.1, 0], [2.2, .35, 2.2]],
    ['cone', 0xe2604a, [0, 14.9, 0], [2.2, 2.1, 2.2]], ['ball', 0xffd65c, [0, 16.1, 0], .35], ...[0, 1, 2, 3, 4, 5].map(i => ['cyl', 0x4a2f3c, [Math.sin(i * TAU / 6) * 1.4, 12.5, Math.cos(i * TAU / 6) * 1.4], [.09, 2.8, .09]]),
    ['cyl', 0x8a4a34, [0, 2.3, 2.3], [.75, .5, 1.1], [PI2, 0, 0]], ['cyl', 0x5fa6a2, [0, 6.1, 1.95], [.45, .4, .45], [PI2, 0, 0]],
  ], .1);
  const lamp = new THREE.Mesh(GEO.ball, new THREE.MeshBasicMaterial({ color: 0x6f5a60 })); lamp.position.y = 12.5; g.add(lamp);
  const cone = new THREE.CylinderGeometry(.5, 7, 60, 20, 1, true); cone.translate(0, -30, 0); cone.rotateX(-PI2);
  const beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.position.y = 12.5; beam.visible = false; g.add(beam);
  g.userData = { lamp, beam }; return g;
}

/* ---------- Острів ---------- */
const SIZE = 264, CELL = 1.65, GRID = SIZE / CELL, ISLE = 104;
const NOISE_GLSL = `float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.y*7.13);}
  float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){return ns(p)*.5+ns(p*2.1+7.)*.3+ns(p*4.3+3.)*.2;}`;

class World {
  constructor(scene) {
    this.root = new THREE.Group(); scene.add(this.root); this.scene = scene;
    const R = this.R = rng(MAP.seed), n = noise2(MAP.seed);
    this.spawnPos = V(0, 0, 0); this.beaconPos = [0, 1, 2].map(i => { const a = .5 + i * TAU / 3; return V(Math.sin(a) * 66, 0, Math.cos(a) * 66); });
    const flats = [this.spawnPos, ...this.beaconPos];
    const raw = (x, z) => {
      const r = Math.hypot(x, z), edge = ISLE + (n(x * .03 + 50, z * .03 + 50) - .5) * 34, step = 4.2;
      let h = n(x * .024 + 90, z * .024 + 90) * 17 + n(x * .06 + 99, z * .06 + 40) * 3; const f = h / step, k = Math.floor(f); h = lerp(h, (k + smooth(.6, .98, f - k)) * step, .85);
      return h - smooth(edge - 14, edge + 8, r) * 46;
    };
    for (const p of flats) p.y = Math.max(raw(p.x, p.z), 5);
    const height = (x, z) => { let h = raw(x, z); for (const p of flats) h = lerp(p.y, h, smooth(9, 21, Math.hypot(x - p.x, z - p.z))); return h; };
    const N = GRID + 1, H = this.H = new Float32Array(N * N), pos = new Float32Array(N * N * 3), idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, q = j * N + i; H[q] = height(x, z); pos.set([x, H[q], z], q * 3);
      if (i < GRID && j < GRID && Math.hypot(x, z) < ISLE + 26) idx.push(q, q + N, q + 1, q + 1, q + N, q + N + 1);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const u = this.u = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, tint: { value: new THREE.Color() }, fogc: { value: new THREE.Color() }, dark: { value: 0 }, time: { value: 0 },
      g0: { value: new THREE.Color(MAP.ground[0]) }, g1: { value: new THREE.Color(MAP.ground[1]) }, g2: { value: new THREE.Color(MAP.ground[2]) }, rock: { value: new THREE.Color(MAP.rock) }, ink: { value: new THREE.Color(INK_HEX) }, b: { value: this.beaconPos } };
    // Акварельна земля: пласкі плями, чорнильна лінія вздовж уступів, штрихування на кручах
    this.root.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u,
      vertexShader: 'varying vec3 w,n;varying float d;void main(){w=position;n=normal;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}',
      fragmentShader: `varying vec3 w,n;varying float d;uniform vec3 g0,g1,g2,rock,ink,tint,fogc,b[3];${NOISE_GLSL}
        void main(){vec3 m=normalize(n);float wash=fb(w.xz*.16),fine=ns(w.xz*2.6),edge=ns(w.xz*.7)*.09;
          vec3 c=mix(g0,g1,smoothstep(.47,.53,fb(w.xz*.05+w.y*.02)+edge*.4));
          float path=9.;for(int i=0;i<3;i++){vec2 q=w.xz-b[i].xz,e=normalize(b[i].xz);float t=clamp(dot(w.xz,e),0.,66.);path=min(path,min(length(w.xz-e*t+vec2(sin(t*.13),cos(t*.11))*5.*smoothstep(0.,20.,t)*smoothstep(66.,46.,t))-2.2,length(q)-8.5));}
          path=min(path,length(w.xz)-7.5);path+=(ns(w.xz*.8)-.5)*1.6;c=mix(c,g2,smoothstep(.12,-.12,path));
          c*=.86+.26*wash+.05*fine;
          float ny=m.y+(fine-.5)*.05,aa=fwidth(ny)+.012,cliff=smoothstep(.80+aa,.80-aa,ny);
          vec3 r=rock*(.8+.4*fb(vec2(w.x+w.z,w.y*3.)*.35));float hatch=sin((w.x-w.z)*3.4+w.y*2.2+ns(w.xz)*3.);r=mix(r,ink,smoothstep(.72,.9,hatch)*.55*smoothstep(75.,25.,d));c=mix(c,r,cliff);
          float lit=dot(m,normalize(vec3(.5,.7,.5)));c*=mix(vec3(.66,.6,.74),vec3(1.),smoothstep(.42,.5,lit+edge));
          float fade=smoothstep(120.,30.,d);c=mix(c,ink,smoothstep(aa+.02,aa*.4,abs(ny-.80))*.6*fade);c=mix(c,ink*1.6,smoothstep(.13,.05,abs(path-.05))*.55*fade*(1.-cliff));
          c*=tint;c=mix(c,fogc,smoothstep(45.,215.,d)*.92);c=mix(c,fogc,smoothstep(-3.,-20.,w.y));gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;uniform vec3 top,mid,low,ink;uniform float dark,time;${NOISE_GLSL}
        float cl(float a,float y,vec2 o){return fb(vec2(a*2.6+time*.006,y*6.5)*1.3+o);}
        float cloud(float a,float y,vec2 o){return mix(cl(a,y,o),cl(a-6.28318,y,o),smoothstep(2.3,3.14159,a))-abs(y-.24)*1.15;}
        void main(){vec3 n=normalize(v);float y=n.y,a=atan(n.x,n.z);float wob=(fb(vec2(n.x*3.+n.z*2.,y*8.+n.z*2.))-.5)*.12;
          vec3 c=mix(mid,top,smoothstep(.08,.6,y+wob));c=mix(low,c,smoothstep(-.06,.2,y+wob));c*=.94+.12*fb(vec2(n.x*9.+n.z*5.,y*26.));
          vec3 m=normalize(vec3(-.35,.40,.8));float r=distance(n,m)+wob*.05;c=mix(c,vec3(1.,.93,.7),smoothstep(.34,.33,r)*.28);c=mix(c,vec3(1.,.93,.7),smoothstep(.24,.232,r)*.35);c=mix(c,vec3(1.,.96,.82),smoothstep(.145,.14,r));c=mix(c,ink,smoothstep(.007,.003,abs(r-.143)));
          vec2 g=vec2(a*24.,y*30.),i=floor(g);vec2 f=fract(g)-.5;float s=step(.86,h2(i))*step(.18,y);c=mix(c,vec3(1.,.95,.75),s*smoothstep(.12,.08,abs(f.x)+abs(f.y)+.05*sin(time*2.+i.x))*dark);
          float k=cloud(a,y,vec2(0.))+.08*sin(a*5.);vec3 cc=mix(low,vec3(1.,.97,.88),.6*(1.-dark));cc*=mix(.86,1.,smoothstep(.0,.05,cloud(a,y,vec2(.12,-.16))+.08*sin(a*5.)-.36));
          float e=min(fwidth(k),.02)*1.5+.002;c=mix(c,cc,smoothstep(.42-e,.42+e,k));c=mix(c,ink,smoothstep(e*1.6,e*.6,abs(k-.42))*.7);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })); this.dome.renderOrder = -1; this.dome.frustumCulled = false; this.root.add(this.dome);
    // Мальоване море під островом
    this.sea = new THREE.Mesh(new THREE.CircleGeometry(500, 48).rotateX(-PI2), new THREE.ShaderMaterial({ uniforms: u,
      vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: `varying vec3 w;uniform vec3 top,low,fogc,ink;uniform float time;${NOISE_GLSL}
        void main(){vec2 p=w.xz*.045;float k=fb(p+vec2(time*.03,sin(time*.2)*.1)),r=length(w.xz);vec3 c=mix(top*.8,mix(top,low,.35),smoothstep(.46,.48,k));c=mix(c,vec3(1.,.96,.86),smoothstep(.016,.008,abs(k-.56)));
          c=mix(c,vec3(1.,.96,.86),smoothstep(2.5,1.5,abs(r-118.-ns(w.xz*.09)*16.-sin(time*.8)*2.)));c=mix(c,fogc,smoothstep(130.,420.,r));gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })); this.sea.position.y = -19; this.root.add(this.sea);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xd8b8c8, 1.9); this.sun = new THREE.DirectionalLight(0xffffff, 2.6); this.sun.position.set(50, 70, 50); this.root.add(this.hemi, this.sun);
    scene.fog = new THREE.Fog(0, 45, 235);
    this.colliders = []; this.boards = []; this.tinted = [];
    this.beacons = this.beaconPos.map(p => { const m = beaconModel(); m.position.copy(p); m.rotation.y = Math.atan2(-p.x, -p.z); this.root.add(m); this.colliders.push({ x: p.x, z: p.z, r: 3.1, top: p.y + 11.4 }); return m; });
    this.decor(); this.setNight(0);
  }

  setNight(k) {
    const u = this.u, L = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), k), { day: d, night: n } = MAP;
    for (const q of ['top', 'mid', 'low', 'tint']) u[q].value.copy(L(d[q], n[q])); u.dark.value = k;
    u.fogc.value.copy(u.mid.value).lerp(u.low.value, .45); this.scene.fog.color.copy(u.fogc.value); this.tint = u.tint.value;
    this.sun.color.copy(L(d.sun, n.sun)); this.sun.intensity = 2.6 * lerp(d.light, n.light, k); this.hemi.color.copy(this.tint); this.hemi.intensity = lerp(1.9, 1.5, k);
    for (const m of this.tinted) m.color.copy(this.tint);
  }

  // Випадкове місце на рівному суходолі
  spot(R = Math.random, far = 88, gap = 2.4) {
    for (let i = 0; i < 90; i++) {
      const a = R() * TAU, r = Math.sqrt(R()) * far, x = Math.sin(a) * r, z = Math.cos(a) * r, y = this.ground(x, z);
      if (y < 1.5 || Math.abs(this.ground(x + 1.5, z) - y) + Math.abs(this.ground(x, z + 1.5) - y) > 1.2 || Math.hypot(x, z) < 11) continue;
      if (this.beaconPos.some(b => Math.hypot(x - b.x, z - b.z) < 12) || this.colliders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + gap)) continue;
      return V(x, y, z);
    }
    return V(12, this.ground(12, 6), 6);
  }

  decor() {
    const R = this.R, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0);
    const mat = t => { const x = new THREE.MeshBasicMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide }); this.tinted.push(x); return x; };
    // Мальовані дерева завжди повернуті до камери
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, .45, 0);
    for (const [k, n, r, a, b, seed] of [['tree', 22, .6, 9, 13, 3], ['tree', 18, .6, 8, 12, 4], ['tree', 14, .6, 8, 12, 5], ['pine', 20, .6, 9, 15, 6], ['pine', 18, .6, 8, 13, 7], ['lamp', 26, .3, 3.5, 6, 8]]) {
      const inst = new THREE.InstancedMesh(plane, mat(sprite(512, c => FLORA[k](c, seed))), n), list = []; inst.frustumCulled = false;
      for (let i = 0; i < n; i++) { const p = this.spot(R, 97, 1.6), s = lerp(a, b, R()); list.push({ p: p.setY(p.y - .1), s, f: R() < .5 ? -1 : 1 }); this.colliders.push({ x: p.x, z: p.z, r, top: p.y + s, soft: true, sh: s * .22 }); }
      this.boards.push({ inst, list }); this.root.add(inst);
    }
    // Скелі та гриби-платформи
    for (const k of [
      { n: 26, r: 1.4, top: 1.55, parts: [['ball', 0xb98068, [0, .5, 0], [1.6, 1.1, 1.4], [.2, .5, 0]], ['ball', 0xcf9a7c, [1, .3, .7], [.8, .6, .8]]] },
      { n: 15, r: 2.6, top: 4.1, parts: [['taper', 0xfff0d8, [0, 1.6, 0], [1.1, 3.6, 1.1]], ['cyl', 0xf3cf9c, [0, 3.25, 0], [2.3, .3, 2.3]], ['cyl', 0xd9583f, [0, 3.75, 0], [2.7, .8, 2.7]], ...[[1.4, .5], [-1, 1.5], [-.8, -1.4], [1, -1.5]].map(([x, z]) => ['cyl', 0xfff0d8, [x, 4.13, z], [.5, .06, .5]])] },
    ]) {
      const sets = [new THREE.InstancedMesh(merge(k.parts), MAT.toon, k.n), new THREE.InstancedMesh(merge(k.parts, .08), MAT.ink, k.n)];
      for (let i = 0; i < k.n; i++) { const p = this.spot(R, 95, 3), s = .8 + R() * .6; m.compose(p.clone().setY(p.y - .15), q.setFromAxisAngle(up, R() * TAU), V(s, s, s)); sets.forEach(x => x.setMatrixAt(i, m)); this.colliders.push({ x: p.x, z: p.z, r: k.r * s, top: p.y - .15 + k.top * s }); }
      sets.forEach(x => { x.frustumCulled = false; this.root.add(x); });
    }
    for (const seed of [1, 2]) {
      const g = new THREE.InstancedMesh(plane, mat(sprite(128, c => FLORA.tuft(c, seed))), 420); let k = 0;
      for (let t = 0; t < 4000 && k < 420; t++) { const x = (R() - .5) * 200, z = (R() - .5) * 200, y = this.ground(x, z); if (y < 1 || Math.abs(this.ground(x + 1, z) - y) > .5 || Math.hypot(x, z) < 8 || this.beaconPos.some(b => Math.hypot(x - b.x, z - b.z) < 23 && Math.hypot(x, z) < 66)) continue; const s = .8 + R() * .9; m.compose(V(x, y - .05, z), q.setFromAxisAngle(up, R() * TAU), V(s, s, s)); g.setMatrixAt(k++, m); }
      g.count = k; g.frustumCulled = false; this.root.add(g);
    }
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
  update(cam, yaw, t) {
    this.u.time.value = t; this.dome.position.copy(cam);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), s = V();
    for (const { inst, list } of this.boards) { list.forEach((o, i) => { q.setFromAxisAngle(up, Math.atan2(cam.x - o.p.x, cam.z - o.p.z)); const k = 1 + Math.sin(t * 1.6 + o.p.x) * .015; inst.setMatrixAt(i, m.compose(o.p, q, s.set(o.s * o.f / k, o.s * k, o.s))); }); inst.instanceMatrix.needsUpdate = true; }
    this.beacons.forEach(b => { if (b.userData.beam.visible) b.userData.beam.rotation.y = t * .5; });
  }
}
