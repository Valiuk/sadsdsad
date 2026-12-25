'use strict';
// Комікс-шейдер, злиття геометрії та всі 3D-моделі. Контур — вивернута оболонка в тій самій сітці,
// тому кожна деталь малюється за один виклик, а товщина лінії трохи росте з відстанню.

const GEO = (() => {
  const rough = (g, amp, seed) => { // нерівні камені й крони
    g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = noise2(seed), v = V();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (n(v.x * 2.3 + v.y * 1.7 + 9, v.z * 2.3 - v.y + 9) - .5) * amp; p.setXYZ(i, v.x * k, v.y * (1 + (k - 1) * .4), v.z * k); }
    g.computeVertexNormals(); return g;
  };
  return {
    box: new THREE.BoxGeometry(1, 1, 1), ball: new THREE.IcosahedronGeometry(1, 2), gem: new THREE.OctahedronGeometry(1, 0), cone: new THREE.ConeGeometry(1, 1, 10), spike: new THREE.ConeGeometry(1, 1, 5),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 14), taper: new THREE.CylinderGeometry(.6, 1, 1, 14), hex: new THREE.CylinderGeometry(1, 1, 1, 6), wedge: new THREE.CylinderGeometry(.55, 1, 1, 4, 1).rotateY(Math.PI / 4), ring: new THREE.TorusGeometry(1, .16, 7, 18),
    rock: rough(new THREE.IcosahedronGeometry(1, 1), .75, 3), leaf: rough(new THREE.IcosahedronGeometry(1, 2), .55, 8), mesa: rough(new THREE.CylinderGeometry(1, 1.12, 1, 11, 3), .4, 5),
  };
})();

const COMIC_GLSL = `float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.y*7.13);}
  float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){return ns(p)*.5+ns(p*2.1+7.)*.3+ns(p*4.3+3.)*.2;}
  // Чорнильні тріщини: тонкі лінії рівня шуму з розривами
  float crack(vec2 p,float w){float k=fb(p);w=min(w,fwidth(k)*2.4+.0004);return smoothstep(w,w*.3,abs(k-.5))*smoothstep(.42,.6,ns(p*1.7+20.));}
  float hatch(vec2 p,float f){return smoothstep(.45,.8,sin((p.x+p.y)*f+ns(p*2.)*2.6));}`;
const U = { tint: { value: new THREE.Color(1, 1, 1) }, fogc: { value: new THREE.Color() }, ink: { value: new THREE.Color(INK_HEX) }, sun: { value: V(-.72, .68, -.3).normalize() } };
function comic({ grit = 1, scale = 1 } = {}) {
  const lit = THREE.UniformsUtils.clone(THREE.UniformsLib.lights);
  return new THREE.ShaderMaterial({ lights: true, vertexColors: true, uniforms: { ...lit, ...U, flash: { value: 0 }, dye: { value: new THREE.Color(1, 1, 1) }, grit: { value: grit }, ps: { value: scale } },
    vertexShader: `attribute float w;varying vec3 vP,vL,vN,vC;varying float vW,vD;
      #include <common>
      #include <shadowmap_pars_vertex>
      void main(){vP=position;vL=normal;vC=color;vW=w;mat4 M=modelMatrix;
        #ifdef USE_INSTANCING
        M=modelMatrix*instanceMatrix;
        #endif
        #ifdef USE_INSTANCING_COLOR
        if(w<=0.)vC*=instanceColor;
        #endif
        vec4 worldPosition=M*vec4(position,1.);vN=normalize(mat3(M)*(normal/max(vec3(dot(M[0].xyz,M[0].xyz),dot(M[1].xyz,M[1].xyz),dot(M[2].xyz,M[2].xyz)),vec3(1e-5))));
        float d=distance(worldPosition.xyz,cameraPosition);if(w>0.)worldPosition.xyz+=vN*w*(1.+d*.028);
        vec4 mv=viewMatrix*worldPosition;vD=-mv.z;gl_Position=projectionMatrix*mv;vec3 transformedNormal=mat3(viewMatrix)*vN;
        #include <shadowmap_vertex>
      }`,
    fragmentShader: `varying vec3 vP,vL,vN,vC;varying float vW,vD;uniform vec3 tint,fogc,ink,sun,dye;uniform float flash,grit,ps;
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      ${COMIC_GLSL}
      void main(){vec3 c=vC;float fog=smoothstep(55.,225.,vD)*.85;
        if(vW>.0001)c=ink;else if(vW<-.5)c=vC*1.08;else{
          vec3 n=normalize(vN),a=abs(vL);vec2 p=(a.y>a.x&&a.y>a.z?vP.xz:a.x>a.z?vP.zy:vP.xy)*ps+vP.y*.13;
          float l=dot(n,sun);l=min(l,mix(-.2,1.,getShadowMask()))+(ns(p*5.)-.5)*.12;float near=smoothstep(60.,12.,vD);
          float s=l>.58?1.12:l>.08?.92:.6;c*=dye;c=mix(c*c,c,.86);
          c*=s;if(l<=.08)c=mix(c,c*vec3(.72,.74,1.15),.8);
          c*=.84+.32*fb(p*2.2);c=mix(c,c*1.35+.05,smoothstep(.66,.7,fb(p*3.1+11.))*.55*step(.08,l));
          float k=crack(p*1.15,.013)*.9;k=max(k,hatch(p,17.)*step(l,.08)*.62*near);k=max(k,hatch(p.yx*vec2(1.,-1.)+3.,21.)*smoothstep(.17,.09,l)*step(.08,l)*.5*near);
          c=mix(c,ink,clamp(k*grit,0.,1.));
          c*=tint;}
        c=mix(c,vec3(1.,.95,.8),flash*(vW>.0001?.15:.75));c=mix(c,fogc,fog);gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` });
}
const MAT = { solid: comic(), world: comic({ scale: .8 }) };

// Деталь: [форма, колір, позиція, масштаб, поворот, світиться]
function merge(parts, ink = .045) {
  const P = [], N = [], C = [], W = [], c = new THREE.Color(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = V(), w = V();
  for (const [g, color, p, s, r = [0, 0, 0], glow] of parts) {
    const src = GEO[g], geo = src.index ? src.toNonIndexed() : src, a = geo.attributes.position, n = geo.attributes.normal, avg = {}, S = typeof s === 'number' ? [s, s, s] : s;
    m.compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...S)); nm.getNormalMatrix(m); c.set(color);
    const key = i => Math.round(a.getX(i) * 99) + ',' + Math.round(a.getY(i) * 99) + ',' + Math.round(a.getZ(i) * 99), put = (i, W0) => { v.fromBufferAttribute(a, i).applyMatrix4(m); P.push(v.x, v.y, v.z); W.push(W0); };
    for (let i = 0; i < a.count; i++) { w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); (avg[key(i)] ||= V()).add(w); put(i, glow ? -1 : 0); N.push(w.x, w.y, w.z); C.push(c.r, c.g, c.b); }
    if (ink) { const t = Math.min(ink, Math.min(...S) * .4); for (let i = 0; i < a.count; i += 3) for (const q of [i, i + 2, i + 1]) { put(q, t); w.copy(avg[key(q)]).normalize(); N.push(w.x, w.y, w.z); C.push(0, 0, 0); } }
  }
  const o = new THREE.BufferGeometry(); for (const [k, d, z] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['w', W, 1]]) o.setAttribute(k, new THREE.Float32BufferAttribute(d, z)); return o;
}
const solid = (geo, mat = MAT.solid) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m; };
const model = (parts, ink) => solid(merge(parts, ink));

/* ---------- Кістяк ---------- */
// Двокісткова IK: верхня й нижня ланки дивляться вниз по −Y
const DOWN = V(0, -1, 0), kd = V(), kp = V(), ke = V();
function ik(up, lo, s, t, L1, L2, hint) {
  kd.subVectors(t, s); const d = clamp(kd.length(), .05, (L1 + L2) * .999); kd.normalize(); const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  kp.copy(hint).addScaledVector(kd, -hint.dot(kd)).normalize(); ke.copy(s).addScaledVector(kd, a).addScaledVector(kp, h);
  up.position.copy(s); up.quaternion.setFromUnitVectors(DOWN, kp.subVectors(ke, s).normalize()); lo.position.copy(ke); lo.quaternion.setFromUnitVectors(DOWN, kp.copy(s).addScaledVector(kd, d).sub(ke).normalize());
}

/* ---------- Ліхтарник ---------- */
const BRASS = 0xd99a3a, STEEL = 0x6f7f86, RUST = 0xa8492a, LEATHER = 0x6b3f2a, COAT = 0x2c6f78, SCARF = 0xe0442f, BONE = 0xe8d6b0, FLAME = 0xffb02e, DARK = 0x33282c;
function heroRig() {
  const g = new THREE.Group(), body = new THREE.Group(), J = {}; g.add(body);
  J.torso = model([
    ['wedge', COAT, [0, .32, 0], [.36, .72, .27]], ['box', COAT, [0, .74, 0], [.78, .3, .44]], ['box', 0x3d8a90, [0, .52, .23], [.44, .56, .08]], ['box', DARK, [0, .02, 0], [.62, .13, .46]], ['box', BRASS, [0, .02, .25], [.17, .16, .06]],
    ['box', LEATHER, [.05, .5, .26], [.13, .92, .06], [0, 0, .72]], ['box', LEATHER, [.05, .5, -.24], [.13, .92, .06], [0, 0, -.72]],
    ['box', LEATHER, [-.36, -.03, .04], [.16, .24, .28]], ['box', LEATHER, [.35, -.05, -.06], [.15, .22, .24]], ['cyl', 0x4fae8c, [.2, .02, -.28], [.09, .28, .09]], ['cyl', 0xd9583a, [-.04, .02, -.3], [.09, .28, .09]], ['cyl', BRASS, [.2, .18, -.28], [.05, .07, .05]], ['cyl', BRASS, [-.04, .18, -.3], [.05, .07, .05]],
    ['hex', STEEL, [-.5, .84, 0], [.23, .13, .23], [0, 0, .5]], ['hex', RUST, [-.55, .73, 0], [.21, .1, .21], [0, 0, .75]], ['spike', BONE, [-.6, .98, 0], [.05, .2, .05], [0, 0, .5]],
    ['ring', SCARF, [0, .94, .01], [.25, .22, .62], [PI2, 0, 0]], ['ring', 0xb8301f, [0, .86, .03], [.28, .24, .5], [PI2 + .12, 0, 0]],
  ]);
  J.head = model([
    ['cyl', DARK, [0, .06, 0], [.27, .1, .27]], ['cyl', FLAME, [0, .33, 0], [.2, .42, .2], [0, 0, 0], 1], ['cone', 0xfff0b0, [0, .32, 0], [.215, .3, .215], [0, 0, 0], 1],
    ...[0, 1, 2, 3, 4, 5].map(i => ['box', STEEL, [Math.sin((i + .5) * TAU / 6) * .25, .33, Math.cos((i + .5) * TAU / 6) * .25], [.045, .48, .045], [0, (i + .5) * TAU / 6, 0]]), ['ring', STEEL, [0, .22, 0], [.26, .26, .22], [PI2, 0, 0]],
    // Очі-щілини на заслінці
    ['box', DARK, [0, .4, .235], [.4, .17, .07]], ['box', 0xfff3b8, [-.09, .4, .275], [.12, .05, .02], [0, 0, -.22], 1], ['box', 0xfff3b8, [.09, .4, .275], [.12, .05, .02], [0, 0, .22], 1],
    ['cone', RUST, [0, .68, 0], [.42, .26, .42]], ['cyl', RUST, [0, .55, 0], [.43, .05, .43]], ['cyl', STEEL, [.02, .84, 0], [.08, .12, .08]], ['ring', STEEL, [.02, .95, 0], .1], ['box', BRASS, [.2, .68, .2], [.16, .13, .03], [-.6, .75, 0]],
  ]); J.head.position.y = .98;
  J.up = [-1, 1].map(s => model([['cyl', COAT, [0, -.18, 0], [.125, .4, .125]], ['ball', COAT, [0, 0, 0], .15], ...(s > 0 ? [['ring', SCARF, [0, -.2, 0], [.13, .13, .3], [PI2, 0, 0]]] : [])]));
  J.lo = [-1, 1].map(s => model([['cyl', 0x3d8a90, [0, -.12, 0], [.12, .24, .12]], ['cyl', LEATHER, [0, -.25, 0], [.135, .15, .135]], ['box', LEATHER, [0, -.39, 0], [.15, .17, .17]]]));
  J.th = [-1, 1].map(() => model([['cyl', DARK, [0, -.24, 0], [.145, .5, .145]], ['box', LEATHER, [0, -.2, 0], [.3, .07, .3]]]));
  J.sh = [-1, 1].map(s => model([['cyl', DARK, [0, -.18, 0], [.12, .4, .12]], ['cyl', LEATHER, [0, -.35, 0], [.16, .28, .16]], ['box', LEATHER, [0, -.53, .08], [.23, .15, .44]], ['box', DARK, [0, -.6, .08], [.25, .05, .46]], ['hex', s > 0 ? RUST : STEEL, [0, -.02, .12], [.12, .08, .12], [PI2, 0, 0]]]));
  J.tail = [-1, 1].map(s => { const t = model([['wedge', COAT, [0, -.36, 0], [.24, .78, .05], [0, 0, s * .05]], ['box', 0x3d8a90, [0, -.7, 0], [.4, .07, .1], [0, 0, s * .05]], ['box', RUST, [s * .06, -.42, -.05], [.16, .16, .03], [0, 0, .2]]]); t.position.set(s * .17, .04, -.2); J.torso.add(t); return t; });
  let par = J.torso; J.scarf = [0, 1, 2].map(i => { const t = model([['box', i % 2 ? 0xb8301f : SCARF, [0, -.17, 0], [.2 + i * .03, .36, .05]]]); t.position.set(i ? 0 : .12, i ? -.32 : .9, i ? 0 : -.25); par.add(t); par = t; return t; });
  // Іскромет: саморобна рушниця з лінзою від маяка
  J.gun = model([
    ['box', LEATHER, [0, -.04, -.32], [.11, .2, .42], [.18, 0, 0]], ['box', DARK, [0, .02, .06], [.15, .2, .5]], ['box', RUST, [0, .13, .08], [.13, .07, .42]], ['cyl', STEEL, [0, .05, .56], [.065, .6, .065], [PI2, 0, 0]], ['cyl', STEEL, [0, -.07, .48], [.045, .44, .045], [PI2, 0, 0]],
    ['cyl', BRASS, [0, .03, .84], [.13, .16, .13], [PI2, 0, 0]], ['cyl', 0xffe9a0, [0, .03, .925], [.095, .03, .095], [PI2, 0, 0], 1], ['cyl', 0x7fe0c0, [0, .26, .05], [.075, .28, .075], [PI2, 0, 0], 1], ['ring', BRASS, [0, .26, -.08], [.09, .09, .2]], ['ring', BRASS, [0, .26, .18], [.09, .09, .2]],
    ['box', LEATHER, [0, -.17, -.06], [.09, .22, .1], [.3, 0, 0]], ['box', LEATHER, [0, -.16, .34], [.08, .17, .1]], ['box', 0xe8c23a, [.085, .03, .06], [.02, .1, .26]],
  ]);
  J.torso.add(J.head, ...J.up, ...J.lo, J.gun); body.add(J.torso, ...J.th, ...J.sh); g.J = J; g.body = body; g.scale.setScalar(1.12); return g;
}
const hA = V(), hB = V(), hS = V(), kneeHint = V(0, 0, 1), elbowHint = V();
function poseHero(g, o, dt) {
  const { J } = g, k = 1 - Math.exp(-dt * 14), run = o.move, a = o.phase, st = g.st ||= { run: 0, aim: 0, air: 0, kick: 0 };
  st.run = lerp(st.run, run, k); st.aim = lerp(st.aim, o.aim ? 1 : 0, 1 - Math.exp(-dt * 20)); st.air = lerp(st.air, o.air ? 1 : 0, k); st.kick = Math.max(0, (o.kick || 0)); const r = st.run * (1 - st.air);
  const bob = Math.abs(Math.sin(a)) * .1 * r + Math.sin(o.t * 2.2) * .012 * (1 - r) - (o.squash || 0) * .22; J.torso.position.set(0, 1.12 + bob, 0);
  J.torso.rotation.set(.05 + r * .22 * (1 - st.aim * .6) + (o.dash ? .35 : 0), Math.sin(a) * .16 * r - st.aim * .35, o.lean * -.14); J.head.rotation.set(-r * .14 - st.aim * o.pitch * .5, st.aim * .3 + (1 - r) * Math.sin(o.t * .7) * .12, 0);
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, f = a + (i ? Math.PI : 0); hS.set(s * .16, 1.12 + bob, 0);
    hA.set(s * .19, .6 + Math.max(0, Math.sin(f)) * .42 * r, Math.cos(f) * .52 * r + (1 - r) * s * -.1); hB.set(s * .2, .74 + (i ? .22 : 0), i ? .3 : -.25); hA.lerp(hB, st.air); hA.y -= .01;
    ik(J.th[i], J.sh[i], hS, hA, .48, .5, kneeHint);
  }
  const aim = st.aim, c = 1 - aim; // Рушниця: на прицілі або впоперек корпусу
  J.gun.position.set(-.2 * aim - .02 * c, .62 * aim + (.3 + Math.sin(a * 2) * .03 * r) * c, .5 * aim + .42 * c - st.kick * .16); J.gun.rotation.set(-o.pitch * aim + .28 * c - st.kick * .12 - .05 * aim, .35 * aim + 1.05 * c, -.15 * c);
  J.gun.updateMatrix(); for (const i of [0, 1]) { const s = i ? 1 : -1; hS.set(s * .43, .78, 0); hA.set(0, i ? -.2 : -.16, i ? .34 : -.05).applyMatrix4(J.gun.matrix); elbowHint.set(s * .8, -1, -.3); ik(J.up[i], J.lo[i], hS, hA, .37, .4, elbowHint); }
  J.tail.forEach((t, i) => t.rotation.set(-(.08 + r * .55 + st.air * .5 + Math.sin(a * 2 + i) * .13 * r), 0, (i ? 1 : -1) * .06)); J.scarf.forEach((t, i) => t.rotation.set(i ? -.08 - Math.sin(o.t * 7 - i) * (.1 + r * .22) : -.25 - r * .95 - st.air * .5, 0, Math.sin(o.t * 4 - i) * .13));
}

/* ---------- Вороги: сітки спільні, матеріал свій ---------- */
const both = f => [-1, 1].flatMap(f);
const bugLegs = (set, c) => [0, 1, 2].map(i => ({ s: (i + set) % 2 ? 1 : -1, z: .75 - i * .7 })).flatMap(({ s, z }) => [['taper', c, [s * .82, .85, z], [.12, .75, .12], [0, 0, s * 1.05]], ['spike', STEEL, [s * 1.3, .42, z * 1.15], [.13, 1.05, .13], [Math.PI, 0, s * .22]]]);
const FOE_PARTS = {
  beetle: {
    body: [[0, 0, 0], [['ball', 0x7a3f8c, [0, 1.02, -.35], [.85, .62, 1.05]], ['wedge', RUST, [0, 1.45, -.3], [.55, .22, .85]], ['box', 0x4a2458, [0, 1.58, -.3], [.09, .2, 1.5]], ...both(s => [['spike', BONE, [s * .45, 1.65, -.1], [.13, .55, .13], [0, 0, -s * .5]], ['spike', BONE, [s * .5, 1.5, -.8], [.13, .5, .13], [-.5, 0, -s * .6]], ['ball', 0xffd23a, [s * .24, 1.02, 1.12], [.13, .11, .1], [0, 0, 0], 1], ['box', 0x4a2458, [s * .24, 1.17, 1.12], [.32, .08, .2], [0, 0, s * .4]]]), ['ball', 0x5c2f6e, [0, .88, .72], [.52, .42, .48]], ['hex', STEEL, [0, 1.22, .68], [.32, .1, .32]]]],
    a: [[0, 0, 0], bugLegs(0, 0x5c2f6e)], b: [[0, 0, 0], bugLegs(1, 0x5c2f6e)],
    jl: [[-.22, .72, 1.05], [['spike', BONE, [-.08, 0, .32], [.12, .75, .12], [1.45, 0, -.35]], ['spike', BONE, [.02, 0, .3], [.06, .25, .06], [0, 0, -1.3]]]], jr: [[.22, .72, 1.05], [['spike', BONE, [.08, 0, .32], [.12, .75, .12], [1.45, 0, .35]], ['spike', BONE, [-.02, 0, .3], [.06, .25, .06], [0, 0, 1.3]]]],
  },
  moth: {
    body: [[0, 0, 0], [['leaf', 0xc9b48c, [0, .1, .15], [.5, .46, .5]], ['ball', 0x7d6248, [0, -.08, -.5], [.3, .3, .5]], ['ball', 0xb8472f, [0, -.2, -.95], [.24, .24, .42], [.3, 0, 0]], ['spike', BONE, [0, -.33, -1.45], [.09, .5, .09], [-1.9, 0, 0]], ['ball', 0x7d6248, [0, .12, .62], [.34, .32, .28]], ...both(s => [['ball', 0x9dff6a, [s * .2, .18, .78], [.17, .2, .13], [0, 0, 0], 1], ['spike', 0x7d6248, [s * .22, .62, .68], [.06, .75, .16], [.35, 0, -s * .55]], ['spike', STEEL, [s * .2, -.5, .25], [.06, .55, .06], [2.8, 0, s * .2]]]), ['cyl', RUST, [0, -.08, .92], [.09, .3, .09], [PI2, 0, 0]]]],
    ...Object.fromEntries(both(s => [[s < 0 ? 'wl' : 'wr', [[s * .3, .25, .1], [['wedge', 0xc98a4a, [s * .85, 0, .15], [.75, .05, .62], [0, s * .25, 0]], ['wedge', 0x96502f, [s * .62, -.03, -.6], [.5, .05, .42], [0, -s * .3, 0]], ['cyl', 0xffd23a, [s * .95, .04, .2], [.24, .04, .24]], ['cyl', DARK, [s * .95, .06, .2], [.12, .05, .12]], ['box', DARK, [s * .8, .04, .58], [1.4, .08, .09], [0, s * .2, 0]]]]]])),
  },
  snail: {
    body: [[0, 0, 0], [['ball', 0x4f9a5c, [0, .32, .15], [.85, .36, 1.7]], ['ball', 0x6fbf6a, [0, .28, 1.2], [.6, .34, .7]], ['ball', 0xb8472f, [0, 1.35, -.45], [.98, 1.05, 1.1]], ...both(s => [['ring', BONE, [s * .82, 1.35, -.45], [.62, .62, .9], [0, PI2, 0]], ['ring', BONE, [s * .97, 1.35, -.45], [.3, .3, .7], [0, PI2, 0]]]), ['box', STEEL, [0, 1.6, .5], [.85, .5, .12], [-.45, 0, 0]], ['box', STEEL, [0, 1.35, -1.48], [.7, .6, .1], [.2, 0, 0]], ...[0, 1, 2].map(i => ['spike', BONE, [0, 1.3 + i * .35, -1.5 + i * .2], [.1, .4, .1], [-1.2, 0, 0]])]],
    neck: [[0, .45, 1.35], [['taper', 0x6fbf6a, [0, .45, .1], [.36, 1.1, .36], [.15, 0, 0]], ['ball', 0x6fbf6a, [0, 1, .22], [.4, .36, .42]], ['box', DARK, [0, .85, .56], [.42, .1, .14]], ...both(s => [['cyl', 0x4f9a5c, [s * .22, 1.5, .25], [.07, .7, .07], [0, 0, -s * .22]], ['ball', 0xffd23a, [s * .3, 1.9, .27], .19, [0, 0, 0], 1], ['ball', DARK, [s * .3, 1.9, .43], [.07, .11, .06]], ['spike', BONE, [s * .16, .82, .6], [.05, .24, .05], [Math.PI, 0, 0]]])]],
    gun: [[0, 2.2, -.45], [['cyl', DARK, [0, .5, .15], [.42, 1.3, .42], [.25, 0, 0]], ['ring', RUST, [0, 1.12, .3], [.46, .46, .8], [PI2 + .25, 0, 0]], ['ring', BRASS, [0, .35, .1], [.45, .45, .6], [PI2 + .25, 0, 0]], ['cyl', 0xff8a2e, [0, 1.15, .31], [.3, .05, .3], [.25, 0, 0], 1], ['hex', STEEL, [0, -.05, 0], [.62, .25, .62]]]],
  },
  stag: bruiser(0x2f6f86, 0x1f4a5c, BONE, 0x8affc0),
  elder: bruiser(0x8a3f2c, 0x5c2a24, 0xf0ddb0, 0xff4a3a, true),
  queen: {
    body: [[0, 0, 0], [['leaf', 0xf0d8a8, [0, .5, .3], [1.5, 1.2, 1.3]], ['wedge', RUST, [0, .55, 1.15], [.75, 1, .35], [.2, 0, 0]], ['gem', 0x9dff6a, [0, .6, 1.52], [.28, .42, .16], [0, 0, 0], 1], ...both(s => [['hex', STEEL, [s * 1.35, 1.05, .3], [.6, .3, .6], [0, 0, -s * .7]], ['spike', BONE, [s * 1.75, 1.6, .3], [.18, 1.1, .18], [0, 0, -s * .7]]])]],
    tail: [[0, .1, -.6], [['ball', 0x8c2f4a, [0, -.2, -.6], [.95, .9, 1.05]], ['ball', 0xb8472f, [0, -.75, -1.6], [.8, .76, .95]], ['ball', 0x8c2f4a, [0, -1.55, -2.35], [.62, .6, .8]], ['spike', BONE, [0, -2.5, -2.8], [.28, 1.7, .28], [2.7, 0, 0]], ...[0, 1, 2].map(i => ['ring', BRASS, [0, -.45 - i * .55, -1.1 - i * .5], [.86 - i * .12, .86 - i * .12, .7], [.4 + i * .15, 0, 0]])]],
    head: [[0, 1.3, 1], [['ball', 0x7d4a3a, [0, .3, .2], [.72, .72, .66]], ...both(s => [['ball', 0xff4a7a, [s * .4, .42, .55], [.32, .42, .26], [0, 0, -s * .3], 1], ['spike', 0x7d4a3a, [s * .6, 1.6, .1], [.12, 1.9, .4], [.1, 0, -s * .5]], ['spike', BONE, [s * .22, -.32, .72], [.11, .75, .11], [2.7, 0, -s * .3]]]), ...[-2, -1, 0, 1, 2].map(i => ['spike', BRASS, [i * .24, 1.15 - Math.abs(i) * .1, .2], [.14, 1 - Math.abs(i) * .15, .14], [0, 0, -i * .16]]), ['ring', BRASS, [0, .78, .2], [.62, .56, .9], [PI2, 0, 0]]]],
    ...Object.fromEntries(both(s => [[s < 0 ? 'wl' : 'wr', [[s * 1, .9, 0], [['wedge', 0xd9583a, [s * 2.9, 0, .7], [2.5, .09, 1.9], [0, s * .3, 0]], ['cyl', 0xf2b04a, [s * 3.1, .07, .8], [1.05, .06, 1.05]], ['cyl', DARK, [s * 3.1, .1, .8], [.62, .07, .62]], ['cyl', 0x9dff6a, [s * 3.1, .13, .8], [.3, .08, .3], [0, 0, 0], 1], ['box', DARK, [s * 2.6, .06, 2], [5, .2, .2], [0, s * .27, 0]], ...[0, 1, 2].map(i => ['box', DARK, [s * (2 + i), .06, 1.1 - i * .5], [2.6, .13, .11], [0, s * (-.1 - i * .3), 0]])]]], [s < 0 ? 'xl' : 'xr', [[s * .9, .4, -.7], [['wedge', 0x8c2f4a, [s * 1.8, 0, -.7], [1.55, .08, 1.15], [0, -s * .4, 0]], ['cyl', 0xf2b04a, [s * 1.9, .06, -.8], [.5, .06, .5]], ['spike', BONE, [s * 2.7, 0, -1.8], [.15, 1.1, .15], [-PI2, 0, -s * .4]]]]], [s < 0 ? 'al' : 'ar', [[s * .9, -.2, .9], [['cyl', 0x7d4a3a, [s * .25, -.6, .2], [.17, 1.3, .17], [-.3, 0, s * .4]], ['spike', STEEL, [s * .5, -1.6, .75], [.2, 1.5, .2], [2.5, 0, 0]]]]]])),
  },
  snuffer: {
    body: [[0, 0, 0], [['taper', 0x33283f, [0, 2.7, 0], [1.7, 5.2, 1.5]], ['leaf', 0x4a3a58, [0, 5.3, 0], [1.5, .75, 1.1]], ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => ['wedge', i % 2 ? 0x33283f : 0x4a3a58, [Math.sin(i * TAU / 8) * 1.35, .75, Math.cos(i * TAU / 8) * 1.2], [.55, 1.8, .16], [-.25 * Math.cos(i * TAU / 8), i * TAU / 8, .1]]), ['box', RUST, [0, 3.5, 1.02], [.5, 3.4, .14], [-.12, 0, 0]], ...[0, 1, 2, 3].map(i => ['hex', BRASS, [0, 2.3 + i * .75, 1.2 - i * .08], [.16, .1, .16], [PI2, 0, 0]]), ...both(s => [['hex', BRASS, [s * 1.35, 5.45, 0], [.75, .35, .75], [0, 0, -s * .5]], ['spike', BONE, [s * 1.7, 6.1, 0], [.18, 1.1, .18], [0, 0, -s * .5]], ['cyl', BONE, [s * .9, 2.4, 1.1], [.16, .7, .16]], ['cone', 0x6affd0, [s * .9, 2.95, 1.1], [.12, .4, .12], [0, 0, 0], 1]]), ['ring', STEEL, [0, 2.75, 0], [1.42, 1.3, .8], [PI2, 0, 0]]]],
    head: [[0, 5.9, .25], [['ball', 0xcfc0a8, [0, .35, .1], [.72, .7, .7]], ['box', 0x2a1418, [0, .1, .68], [.85, .32, .25]], ...[-2, -1, 0, 1, 2].flatMap(i => [['spike', BONE, [i * .16, .2, .82], [.08, .2, .06], [Math.PI, 0, 0]], ['spike', BONE, [i * .16, 0, .82], [.08, .2, .06]]]), ...both(s => [['ball', 0x6affd0, [s * .28, .5, .72], [.2, .1, .1], [0, 0, s * .3], 1]]), ['cone', BRASS, [0, 2.05, 0], [1.6, 3, 1.6], [-.06, 0, 0]], ['cyl', 0x8f5a24, [0, .68, 0], [1.68, .22, 1.68]], ['ring', RUST, [0, 1.5, 0], [1.05, 1.05, .7], [PI2, 0, 0]], ['ball', BRASS, [0, 3.6, -.05], .28], ['box', 0x8f5a24, [.6, 1.7, .72], [.5, .6, .06], [-.45, .65, 0]], ['ring', STEEL, [0, 3.95, -.05], .22]]],
    ...Object.fromEntries(both(s => [[s < 0 ? 'al' : 'ar', [[s * 1.5, 5.3, .1], [['cyl', 0x33283f, [s * .5, -1, .1], [.34, 2.2, .34], [0, 0, s * .45]], ['ball', RUST, [s * 1, -2, .1], .42], ['cyl', 0x4a3a58, [s * 1, -3, .55], [.28, 2, .28], [-.45, 0, 0]], ['cyl', BRASS, [s * 1, -3.8, .95], [.36, .4, .36], [-.45, 0, 0]], ...[-1, 0, 1].map(i => ['spike', BONE, [s * 1 + i * .24, -4.6, 1.35], [.12, 1.3, .12], [Math.PI - .45, 0, i * .2]])]]]])),
  },
};
// Двоногі рогачі: звичайний і старий бос із молотом
function bruiser(c, dark, horn, eye, old) {
  const arm = s => [['ball', c, [0, 0, 0], [.55, .5, .5]], ['cyl', dark, [s * .15, -.6, 0], [.3, 1, .3], [0, 0, s * .15]], ['hex', RUST, [s * .28, -1.15, .05], [.42, .4, .42]], ['cyl', c, [s * .28, -1.5, .12], [.38, .8, .38], [-.2, 0, 0]], ['box', dark, [s * .28, -2.05, .25], [.68, .55, .68]], ...[-1, 0, 1].map(i => ['spike', horn, [s * .28 + i * .22, -2.15, .7], [.1, .4, .1], [PI2, 0, 0]]), ['spike', horn, [s * .35, .45, 0], [.16, .7, .16], [0, 0, -s * .4]]];
  const leg = s => [['cyl', dark, [0, -.45, 0], [.38, 1, .38]], ['hex', STEEL, [0, -.65, .3], [.28, .14, .28], [PI2, 0, 0]], ['box', dark, [0, -1.12, .18], [.7, .45, 1]], ['spike', horn, [0, -1.15, .8], [.12, .4, .12], [PI2, 0, 0]]];
  return {
    body: [[0, 1.3, 0], [['ball', c, [0, 1.15, -.1], [1.2, 1.15, .92]], ['ball', dark, [0, .35, 0], [.85, .65, .7]], ['wedge', 0xd9a85a, [0, .85, .55], [.62, 1.3, .35]], ['box', dark, [0, .85, .92], [.9, .07, .08]], ['box', dark, [0, 1.15, .88], [.8, .07, .08]], ['wedge', RUST, [0, 1.6, -.75], [.85, 1.2, .35], [-.15, 0, 0]], ...both(s => [['spike', horn, [s * .4, 1.9, -1.05], [.17, .8, .17], [-1.1, 0, -s * .3]]]), ['box', LEATHER, [0, .15, .05], [1.5, .25, 1.35]], ['ring', BRASS, [0, .15, .72], .22],
      ...(old ? [['leaf', 0x7f9a3a, [-.75, 2, -.2], [.65, .38, .6]], ['leaf', 0x92ad45, [.8, 1.95, -.3], [.55, .35, .55]], ...[[-.9, 2.5, .1, .3], [-.55, 2.55, -.35, .22], [.85, 2.45, -.1, .28]].flatMap(([x, y, z, r]) => [['cyl', 0xf0ddb0, [x, y - .1, z], [r * .35, .5, r * .35]], ['cone', 0xe0442f, [x, y + .2, z], [r, r, r]]])] : [])]],
    head: [[0, 3.1, .55], [['ball', c, [0, 0, 0], [.62, .55, .6]], ['box', dark, [0, .22, .4], [1, .16, .35], [.25, 0, 0]], ...both(s => [['ball', eye, [s * .25, .04, .52], [.13, .1, .09], [0, 0, 0], 1], ['spike', horn, [s * .75, .5, .15], [.2, 1.3, .2], [.3, 0, -s * 1.05]], ['spike', horn, [s * 1.28, 1.15, .4], [.16, 1.3, .16], [.45, 0, s * .1]], ['spike', horn, [s * 1.05, .95, .45], [.1, .6, .1], [.9, 0, s * .5]], ['spike', BONE, [s * .2, -.3, .52], [.09, .4, .09], [old ? 2.6 : .3, 0, 0]]]), ['box', 0x2a1418, [0, -.24, .48], [.55, .18, .2]], ...(old ? [['cone', 0xf0ead8, [0, -.85, .45], [.5, 1.3, .3], [Math.PI - .15, 0, 0]], ['cone', 0xd9d0b8, [-.3, -.65, .42], [.28, .9, .22], [Math.PI - .1, 0, -.25]], ['cone', 0xd9d0b8, [.3, -.65, .42], [.28, .9, .22], [Math.PI - .1, 0, .25]]] : [])]],
    al: [[-1.25, 2.95, 0], arm(-1)], ar: [[1.25, 2.95, 0], [...arm(1), ...(old ? [['cyl', LEATHER, [.28, -2.05, 1.1], [.14, 3.6, .14], [PI2, 0, 0]], ['rock', STEEL, [.28, -2.05, 2.9], [.8, .75, .6]], ['spike', BONE, [.28, -1.1, 2.9], [.18, .7, .18]], ['ring', RUST, [.28, -2.05, 2.5], [.4, .4, .9]]] : [])]],
    ll: [[-.55, 1.3, 0], leg(-1)], lr: [[.55, 1.3, 0], leg(1)],
  };
}
const FOE_SCALE = { beetle: 1, moth: 1.15, snail: 1.1, stag: 1.12, elder: 2, queen: 1.35, snuffer: 1.12 }, FOE_GEO = {};
const foeGeo = t => FOE_GEO[t] ||= Object.fromEntries(Object.entries(FOE_PARTS[t]).map(([k, [p, parts]]) => [k, { p, g: merge(parts, FOES[t].boss ? .06 : .045) }]));
function foeRig(type) { const g = new THREE.Group(), mat = g.mat = comic(), J = g.J = {}; for (const [k, { p, g: geo }] of Object.entries(foeGeo(type))) { const m = J[k] = solid(geo, mat); m.position.set(...p); m.home = m.position.clone(); g.add(m); } return g; }
const POSE = {
  beetle(J, e, s, w) { const a = Math.sin(s * 2.2); J.a.rotation.set(a * .1, a * .3, 0); J.b.rotation.set(-a * .1, -a * .3, 0); J.body.position.y = Math.abs(a) * .08 - w * .15; J.body.rotation.x = -w * .22; const o = w * .6 + Math.sin(e.t * 6) * .08; J.jl.rotation.y = -o; J.jr.rotation.y = o; J.jl.position.y = J.jr.position.y = .72 + J.body.position.y + w * .3; },
  moth(J, e, s, w) { const f = Math.sin(e.t * 19) * .75; J.wl.rotation.z = -f - .15; J.wr.rotation.z = f + .15; J.body.rotation.x = .15 - w * .5; },
  snail(J, e, s, w) { const a = Math.sin(e.t * 3); J.body.scale.set(1 - a * .03, 1, 1 + a * .06); J.neck.rotation.set(a * .06 - w * .3, 0, Math.sin(e.t * 1.7) * .08); J.gun.rotation.x = w * .2; J.gun.position.y = 2.2 - w * .4; },
  walker(J, e, s, w) { const a = Math.sin(s * 1.1), up = Math.abs(a) * .1; J.ll.rotation.x = a * .75; J.lr.rotation.x = -a * .75; for (const k of ['body', 'head', 'al', 'ar']) J[k].position.y = J[k].home.y + up; J.body.rotation.set(.12 - w * .25, a * .08, 0); J.head.rotation.set(.1 - w * .3, 0, Math.sin(e.t * 1.3) * .06); J.al.rotation.set(-a * .55 - w * 2.5, 0, -.12); J.ar.rotation.set(a * .4 - w * 2.5, 0, .12); if (e.rush > 0) { J.head.rotation.x = .75; J.body.rotation.x = .5; } },
  queen(J, e, s, w) { const f = Math.sin(e.t * 7) * .5; J.wl.rotation.z = -f - .25; J.wr.rotation.z = f + .25; const q = Math.sin(e.t * 7 - .8) * .45; J.xl.rotation.z = -q; J.xr.rotation.z = q; J.tail.rotation.x = Math.sin(e.t * 1.8) * .14 + w * .45; J.head.rotation.set(w * -.3, Math.sin(e.t) * .1, 0); J.al.rotation.x = J.ar.rotation.x = -w * 1.4 + Math.sin(e.t * 2) * .1; },
  snuffer(J, e, s, w) { const a = Math.sin(e.t * 1.6); J.body.rotation.set(.04, 0, a * .03); J.head.rotation.set(-w * .22, a * .12, a * .05); J.head.position.y = J.head.home.y + a * .08; J.al.rotation.set(-w * 2.3 + a * .12, 0, -w * .5); J.ar.rotation.set(-w * 2.3 - a * .12, 0, w * .5); },
};
POSE.stag = POSE.elder = POSE.walker;

/* ---------- Предмети ---------- */
const c0 = [0, 0, 0], ITEM_PARTS = {
  wick: [['cyl', BONE, [0, -.15, 0], [.13, .8, .13]], ['ring', RUST, [0, -.3, 0], [.15, .15, .4], [PI2, 0, 0]], ['cone', FLAME, [0, .45, 0], [.17, .45, .17], c0, 1]],
  pot: [['taper', 0xc9683a, c0, [.48, .6, .48], [Math.PI, 0, 0]], ['ring', BRASS, [0, .3, 0], [.48, .48, .5], [PI2, 0, 0]], ['ring', STEEL, [0, .42, 0], [.42, .3, .3]]],
  boots: [-.2, .2].flatMap(x => [['cyl', LEATHER, [x, .1, -.1], [.15, .6, .15]], ['box', LEATHER, [x, -.25, .05], [.28, .22, .58]], ['wedge', BONE, [x * 1.9, .2, -.15], [.05, .4, .25], [0, 0, x * -2]]]),
  lens: [['cyl', 0x8fe8ff, c0, [.4, .1, .4], [PI2, 0, 0], 1], ['ring', BRASS, c0, .43], ['cyl', LEATHER, [.38, -.42, 0], [.08, .5, .08], [0, 0, .75]]],
  wax: [['hex', 0xf2b82e, c0, [.42, .3, .42], [PI2, 0, 0]], ['hex', 0xb8791f, [0, 0, .12], [.24, .12, .24], [PI2, 0, 0]], ['ball', 0xffd86a, [.2, -.42, .1], .13]],
  resin: [['spike', 0x4a2a1c, [0, .1, 0], [.25, 1, .25], [0, 0, .4]], ['ball', 0xff7a2e, [.2, -.3, 0], .22, c0, 1]],
  button: [['cyl', STEEL, c0, [.45, .13, .45], [PI2, 0, 0]], ...[-1, 1].flatMap(x => [-1, 1].map(y => ['cyl', DARK, [x * .14, y * .14, .05], [.07, .1, .07], [PI2, 0, 0]]))],
  needle: [['spike', STEEL, [0, -.1, 0], [.08, 1.2, .08], [Math.PI, 0, 0]], ['ring', STEEL, [0, .58, 0], .13], ['cyl', SCARF, [0, .2, 0], [.2, .25, .2]]],
  coin: [['cyl', BRASS, c0, [.42, .11, .42], [PI2, 0, 0]], ['gem', 0xffe08a, [0, 0, .06], [.18, .24, .06]]],
  feather: [['wedge', 0x7fd0d8, [0, .1, 0], [.24, .95, .05]], ['cyl', BONE, [0, -.1, .02], [.035, 1.3, .035]]],
  storm: [['cyl', 0x4a90c8, [0, -.1, 0], [.3, .6, .3]], ['cyl', 0x4a90c8, [0, .32, 0], [.12, .3, .12]], ['cyl', LEATHER, [0, .52, 0], [.13, .15, .13]], ['gem', 0xfff08a, [0, -.1, .22], [.14, .32, .16], [0, 0, .3], 1]],
  leech: [-1, 1].flatMap(s => [['ball', SCARF, [s * .18, .14, 0], [.27, .27, .2]]]).concat([['cone', SCARF, [0, -.22, 0], [.4, .6, .2], [Math.PI, 0, 0]], ['ring', BONE, c0, [.42, .3, .5], [PI2 + .4, 0, 0]]]),
  bloom: [...[0, 1, 2, 3, 4].map(i => ['ball', 0xe05a3a, [Math.sin(i * TAU / 5) * .3, Math.cos(i * TAU / 5) * .3, 0], [.2, .2, .1]]), ['ball', DARK, [0, 0, .06], .2], ['ball', FLAME, [0, 0, .2], .1, c0, 1]],
  glass: [['cone', 0xa8e8e0, [0, .22, 0], [.3, .45, .3], [Math.PI, 0, 0]], ['cone', 0xf2c84a, [0, -.22, 0], [.3, .45, .3]], ['cyl', RUST, [0, .48, 0], [.36, .09, .36]], ['cyl', RUST, [0, -.48, 0], [.36, .09, .36]]],
  mirror: [['wedge', 0x8fd8e8, c0, [.42, .8, .09], [0, 0, Math.PI]], ['box', BRASS, [0, .42, 0], [.88, .12, .16]], ['gem', 0xffffff, [0, .05, .08], [.14, .2, .06], c0, 1]],
  swarm: [[0, .3, 0], [-.3, -.1, .1], [.28, -.22, -.1]].flatMap(p => [['ball', 0xd8ff7a, p, .15, c0, 1], ['wedge', BONE, [p[0], p[1] + .16, p[2] - .05], [.2, .04, .1]]]),
  heart: [['taper', 0xf0ddc0, [0, -.1, 0], [.28, .75, .28]], ['cyl', RUST, [0, -.1, 0], [.25, .2, .25]], ['ball', 0xfff0a0, [0, .38, 0], .17, c0, 1], ['cone', RUST, [0, .62, 0], [.28, .25, .28]]],
  moon: [['rock', 0xe8e4d0, c0, [.42, .46, .3]], ['spike', 0xfff8d0, [.35, .3, 0], [.1, .5, .1], [0, 0, -.8], 1]],
  twin: [-1, 1].flatMap(s => [['ball', s < 0 ? DARK : 0x9a6ae0, [s * .2, .32, s * .08], .18], ['cone', s < 0 ? DARK : 0x9a6ae0, [s * .2, -.12, s * .08], [.26, .7, .2]]]),
  eclipse: [['ball', DARK, c0, .33], ['ring', 0xffb02e, c0, .42, c0, 1], ...[0, 1, 2, 3, 4, 5].map(i => ['spike', BRASS, [Math.sin(i * TAU / 6) * .58, Math.cos(i * TAU / 6) * .58, 0], [.08, .25, .08], [0, 0, -i * TAU / 6]])],
};
const ITEM_GEO = {}, itemMesh = id => solid(ITEM_GEO[id] ||= merge(ITEM_PARTS[id], .035));

const PROPS = {
  chest: () => model([['box', 0xc9782e, [0, .45, 0], [1.7, .85, 1.1]], ['wedge', 0xc9782e, [0, 1.02, 0], [1.2, .32, .8]], ['box', STEEL, [-.62, .55, 0], [.18, 1.1, 1.2]], ['box', STEEL, [.62, .55, 0], [.18, 1.1, 1.2]], ['box', DARK, [0, .7, .57], [.5, .42, .12]], ['box', 0x7dff8a, [0, .74, .65], [.3, .1, .04], c0, 1], ['cyl', DARK, [-.95, .45, 0], [.08, .5, .08], [PI2, 0, 0]], ['cyl', DARK, [.95, .45, 0], [.08, .5, .08], [PI2, 0, 0]]]),
  coffer: () => model([['box', COAT, [0, .7, 0], [2.4, 1.3, 1.5]], ['wedge', 0x3d8a90, [0, 1.55, 0], [1.7, .4, 1.05]], ...[-1, 1].flatMap(s => [['box', BRASS, [s * .9, .8, 0], [.24, 1.7, 1.62]], ['hex', STEEL, [s * .9, 1.2, .82], [.14, .08, .14], [PI2, 0, 0]], ['spike', BONE, [s * 1.1, 1.8, 0], [.13, .5, .13], [0, 0, -s * .4]]]), ['hex', DARK, [0, .9, .78], [.42, .16, .42], [PI2, 0, 0]], ['gem', 0xff5a3a, [0, .9, .9], .2, c0, 1]]),
  altar: () => model([['mesa', 0x7a5a6a, [0, .5, 0], [1, 1.1, 1]], ['hex', 0x9a7a86, [0, 1.12, 0], [1.05, .22, 1.05]], ['box', RUST, [0, 1.75, -.1], [1, 1.2, .5]], ['box', DARK, [0, 1.85, .17], [.75, .45, .08]], ...[-1, 0, 1].map(i => ['box', 0xffd23a, [i * .23, 1.85, .22], [.16, .28, .04], c0, 1]), ['cyl', STEEL, [.65, 2, -.1], [.05, .7, .05], [0, 0, -.3]], ['ball', SCARF, [.76, 2.36, -.1], .13]]),
  nest: () => model([['cyl', LEATHER, [0, 1, 0], [.12, 2, .12], [0, 0, .06]], ['box', LEATHER, [.1, 1.4, 0], [.9, .1, .1], [0, 0, .5]], ['hex', BRASS, [0, 2.05, 0], [.5, .12, .5]], ['cyl', 0xd8ff7a, [0, 2.42, 0], [.33, .62, .33], c0, 1], ...[0, 1, 2, 3].map(i => ['box', DARK, [Math.sin(i * PI2) * .36, 2.42, Math.cos(i * PI2) * .36], [.07, .68, .07]]), ['cone', RUST, [0, 2.95, 0], [.62, .45, .62]]]),
};
function beaconModel() {
  const g = model([
    ['mesa', 0x9a5a3a, [0, .3, 0], [4.3, 1.1, 4.3]], ['hex', 0xb8845a, [0, 1.05, 0], [3.4, .5, 3.4]], ['taper', 0xe8d6b0, [0, 6, 0], [2.5, 10, 2.5]], ['cyl', 0xc93f28, [0, 4.2, 0], [2.26, 1.5, 2.26]], ['cyl', 0xc93f28, [0, 8, 0], [1.88, 1.4, 1.88]],
    ['box', STEEL, [1.5, 6.2, 1.2], [1.3, 1, .2], [-.12, .9, .1]], ['box', RUST, [-1.35, 5.8, 1.35], [1.2, .8, .2], [-.12, -.8, -.15]], ['box', RUST, [-.2, 9.6, 1.6], [1.1, .7, .16], [-.1, 0, .1]], ...[0, 1, 2, 3, 4, 5, 6].map(i => ['box', STEEL, [2.3 - i * .11, 2.4 + i * 1.1, -.3], [.14, .1, .8]]), ['box', LEATHER, [0, 2.35, 2.35], [1.25, 2.1, .5]], ['box', DARK, [0, 3.45, 2.3], [1.6, .22, .5]],
    ['hex', DARK, [0, 11.1, 0], [2.3, .4, 2.3]], ...[0, 1, 2, 3, 4, 5].flatMap(i => [['cyl', DARK, [Math.sin(i * TAU / 6) * 1.45, 12.5, Math.cos(i * TAU / 6) * 1.45], [.1, 2.8, .1]], ['cyl', STEEL, [Math.sin(i * TAU / 6) * 2.1, 11.8, Math.cos(i * TAU / 6) * 2.1], [.06, 1.1, .06]]]), ['ring', STEEL, [0, 12.3, 0], [2.1, 2.1, .4], [PI2, 0, 0]],
    ['cone', 0xc93f28, [0, 14.8, 0], [2.3, 2, 2.3]], ['cyl', STEEL, [0, 16.6, 0], [.08, 2.2, .08]], ['wedge', RUST, [.5, 17, 0], [.5, .6, .05], [0, 0, -PI2]],
  ], .09);
  const lamp = new THREE.Mesh(GEO.ball, new THREE.MeshBasicMaterial({ color: 0x5a4a48 })); lamp.position.y = 12.5; g.add(lamp);
  const cone = new THREE.CylinderGeometry(.5, 7, 60, 20, 1, true); cone.translate(0, -30, 0); cone.rotateX(-PI2);
  const beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.position.y = 12.5; beam.visible = false; g.add(beam);
  g.userData = { lamp, beam }; return g;
}
// Рослини й уламки. r — радіус перешкоди, top — висота плаского верху, на який можна стати
const DECOR = [
  { n: 26, r: .55, s: [1, 1.6], far: 97, parts: [['taper', 0x7a4a34, [0, 1.2, 0], [.42, 2.6, .42], [0, 0, .12]], ['cyl', 0x7a4a34, [.45, 3, 0], [.2, 1.9, .2], [0, 0, -.7]], ['cyl', 0x7a4a34, [-.6, 3, .1], [.18, 1.6, .18], [0, 0, .6]], ['leaf', 0x5f8a3a, [1.5, 3.9, 0], [1.8, .62, 1.5]], ['leaf', 0x7aa33f, [-1.3, 3.7, .2], [1.45, .55, 1.3]], ['leaf', 0x5f8a3a, [.1, 4.6, -.3], [1.5, .55, 1.4]]] },
  { n: 20, r: .5, s: [.9, 1.5], far: 97, parts: [['taper', 0x5c3a30, [0, 1.6, 0], [.36, 3.4, .36], [.08, 0, -.1]], ['cyl', 0x5c3a30, [.6, 3, 0], [.13, 1.9, .13], [0, 0, -.8]], ['cyl', 0x5c3a30, [-.5, 3.4, .1], [.14, 1.8, .14], [.2, 0, .55]], ['cyl', 0x5c3a30, [1.35, 3.9, 0], [.08, 1, .08], [0, 0, -.1]], ['cyl', 0x5c3a30, [-.2, 4.1, -.4], [.09, 1.4, .09], [-.5, 0, 0]], ['leaf', 0xe0882e, [-1, 4.4, .3], [.8, .6, .7]], ['leaf', 0xc9582e, [1.5, 4.5, 0], [.7, .5, .6]]] },
  { n: 26, r: .5, s: [.7, 1.4], far: 97, parts: [['cyl', 0x3f8a6a, [0, 1.5, 0], [.4, 3, .4]], ['ball', 0x3f8a6a, [0, 3, 0], .4], ['cyl', 0x3f8a6a, [.65, 1.7, 0], [.22, .9, .22], [0, 0, PI2]], ['cyl', 0x3f8a6a, [1, 2.2, 0], [.24, 1.1, .24]], ['cyl', 0x3f8a6a, [-.6, 1.2, 0], [.2, .8, .2], [0, 0, PI2]], ['cyl', 0x3f8a6a, [-.9, 1.7, 0], [.22, 1.1, .22]], ['ball', 0xff7a4a, [0, 3.45, 0], [.22, .16, .22]], ['ball', 0xff7a4a, [1, 2.8, 0], [.18, .13, .18]], ...[.6, 1.2, 1.9, 2.5].flatMap((y, i) => [0, 1, 2].map(j => ['spike', BONE, [Math.sin(j * 2.1 + i) * .45, y, Math.cos(j * 2.1 + i) * .45], [.04, .3, .04], [Math.cos(j * 2.1 + i) * 1.5, 0, -Math.sin(j * 2.1 + i) * 1.5]]))] },
  { n: 30, r: 1.4, top: 1.45, s: [.7, 1.7], far: 95, parts: [['rock', 0xb8663c, [0, .4, 0], [1.75, 1.15, 1.5]], ['rock', 0xc97f4a, [1.2, .2, .8], [.85, .65, .8], [0, 1, 0]], ['rock', 0xa3552f, [-1, .15, -.8], [.6, .5, .6]]] },
  { n: 16, r: 2.6, top: 4.1, s: [.8, 1.4], far: 95, parts: [['mesa', 0xa3522f, [0, 1.1, 0], [2.3, 2.8, 2.3]], ['mesa', 0xc97a42, [0, 2.9, 0], [2, 1.2, 2], [0, 1, 0]], ['mesa', 0xd99a5a, [0, 3.75, 0], [2.6, .7, 2.6], [0, 2, 0]], ['leaf', 0x7aa33f, [1.4, 4.1, .9], [.7, .3, .6]]] },
  { n: 10, r: 2, top: 1.5, s: [.9, 1.2], far: 92, gap: 5, parts: [['hex', RUST, [0, .8, 0], [1.05, 3.6, 1.05], [PI2, 0, .2]], ['ring', STEEL, [0, .8, 1], [1.08, 1.08, .7]], ['ring', STEEL, [0, .8, -1], [1.08, 1.08, .7]], ['box', 0xe8c23a, [.7, 1.4, 0], [.9, .06, 1.2], [0, 0, -.65]], ['cyl', 0x3d7a80, [1.9, .55, .8], [.5, 1.1, .5]], ['cyl', BONE, [1.9, .6, .8], [.52, .25, .52]], ['box', LEATHER, [-1.7, .45, .7], [.95, .9, .95], [0, .4, 0]], ['box', STEEL, [-1.5, 1.05, .6], [.6, .4, .6], [0, .9, 0]]] },
  { n: 12, r: .3, s: [.9, 1.3], far: 92, parts: [['cyl', LEATHER, [0, 1.6, 0], [.1, 3.3, .1], [.05, 0, .06]], ['box', 0xe8c23a, [.25, 2.7, .1], [1.5, .45, .1], [0, 0, .12]], ['spike', 0xe8c23a, [1.15, 2.82, .1], [.32, .35, .07], [0, 0, -1.45]], ['box', BONE, [-.2, 2.05, .1], [1.2, .38, .1], [0, 0, -.14]], ['box', DARK, [.2, 2.7, .16], [.9, .08, .03], [0, 0, .12]], ['rock', 0xb8663c, [0, .1, 0], [.45, .3, .45]]] },
];
const TUFT = [['spike', 0x9aa83a, [0, .4, 0], [.1, .95, .05], [0, 0, .1]], ['spike', 0x7f9434, [.2, .3, .05], [.09, .75, .05], [0, .6, -.45]], ['spike', 0xb8b04a, [-.2, .3, 0], [.09, .7, .05], [0, -.5, .5]], ['spike', 0x7f9434, [.02, .28, .2], [.08, .65, .05], [.55, 0, 0]]];
