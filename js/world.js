'use strict';
// Єдиний острів гри: рельєф, небо, море, декор.

/* ---------- Острів ---------- */
const SIZE = 264, CELL = 1.65, GRID = SIZE / CELL, ISLE = 104;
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
    const u = this.u = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, tint: U.tint, fogc: U.fogc, ink: U.ink, sun: U.sun, dark: { value: 0 }, time: { value: 0 },
      g0: { value: new THREE.Color(MAP.ground[0]) }, g1: { value: new THREE.Color(MAP.ground[1]) }, g2: { value: new THREE.Color(MAP.ground[2]) }, rock: { value: new THREE.Color(MAP.rock) }, b: { value: this.beaconPos } };
    // Земля: шари породи, чорнильні тріщини, штрихування на кручах і в тінях
    const land = new THREE.Mesh(geo, new THREE.ShaderMaterial({ lights: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...u },
      vertexShader: `varying vec3 w,n;varying float d;
        #include <common>
        #include <shadowmap_pars_vertex>
        void main(){w=position;n=normal;vec4 worldPosition=vec4(position,1.),m=viewMatrix*worldPosition;d=-m.z;gl_Position=projectionMatrix*m;vec3 transformedNormal=mat3(viewMatrix)*normal;
        #include <shadowmap_vertex>
        }`,
      fragmentShader: `varying vec3 w,n;varying float d;uniform vec3 g0,g1,g2,rock,ink,tint,fogc,sun,b[3];
        #include <common>
        #include <packing>
        #include <lights_pars_begin>
        #include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        ${COMIC_GLSL}
        void main(){vec3 m=normalize(n);float fine=ns(w.xz*2.6),edge=ns(w.xz*.7)*.09,near=smoothstep(75.,14.,d);
          vec3 c=mix(g0,g1,smoothstep(.49,.53,fb(w.xz*.05+w.y*.02)+edge*.4));
          float path=9.;for(int i=0;i<3;i++){vec2 q=w.xz-b[i].xz,e=normalize(b[i].xz);float t=clamp(dot(w.xz,e),0.,66.);path=min(path,min(length(w.xz-e*t+vec2(sin(t*.13),cos(t*.11))*5.*smoothstep(0.,20.,t)*smoothstep(66.,46.,t))-2.2,length(q)-8.5));}
          path=min(path,length(w.xz)-7.5);path+=(ns(w.xz*.8)-.5)*1.6;c=mix(c,g2,smoothstep(.12,-.12,path));
          float wash=fb(w.xz*.34);c*=wash>.56?1.1:wash>.42?.97:.84;c*=.9+.2*fb(w.xz*1.3);
          float ny=m.y+(fine-.5)*.05,aa=fwidth(ny)+.003,cliff=smoothstep(.80+aa,.80-aa,ny);
          float band=fract(w.y*.42+fb(w.xz*.12)*1.2);vec3 r=rock*(band<.3?1.25:band<.62?.95:.7)*(.85+.3*fb(vec2(w.x+w.z,w.y*3.)*.6));
          float side=w.x*m.z-w.z*m.x;r=mix(r,ink,smoothstep(.035,.012,min(abs(band-.3),abs(band-.62)))*.8*smoothstep(110.,40.,d));r=mix(r,ink,crack(vec2(side*.55,w.y*.18),.02)*.9);r=mix(r,ink,hatch(vec2(side*.7,w.y*.45),7.)*.3*near);c=mix(c,r,cliff);
          c=mix(c,ink,crack(w.xz*.27,.008)*.75*(1.-cliff)*smoothstep(120.,30.,d));c=mix(c,ink,smoothstep(.955,.975,ns(w.xz*1.4))*.65*near*(1.-cliff));
          float l=min(dot(m,sun),mix(-.2,1.,getShadowMask()))+(fine-.5)*.1;float s=l>.3?1.:.55;c*=s;if(l<=.3){c=mix(c,c*vec3(.75,.76,1.15),.8);c=mix(c,ink,hatch(w.xz*.62,9.)*.42*near);}
          c=mix(c,ink,smoothstep(aa*2.2,aa*1.1,abs(ny-.80))*.75*smoothstep(130.,40.,d));c=mix(c,ink,smoothstep(.09,.09-min(fwidth(path),.06),abs(path-.05))*.75*smoothstep(110.,30.,d)*(1.-cliff));
          c*=tint;c=mix(c,fogc,smoothstep(55.,225.,d)*.85);c=mix(c,fogc,smoothstep(-4.,-20.,w.y));gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })); land.receiveShadow = true; this.root.add(land);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;uniform vec3 top,mid,low,ink;uniform float dark,time;${COMIC_GLSL}
        float cl(float a,float y,vec2 o){return fb(vec2(a*2.6+time*.006,y*6.5)*1.3+o);}
        float cloud(float a,float y,vec2 o){return mix(cl(a,y,o),cl(a-6.28318,y,o),smoothstep(2.3,3.14159,a))-abs(y-.24)*1.15;}
        void main(){vec3 n=normalize(v);float y=n.y,a=atan(n.x,n.z);float wob=(fb(vec2(n.x*3.+n.z*2.,y*8.+n.z*2.))-.5)*.12;
          vec3 c=mix(mid,top,smoothstep(.08,.6,y+wob));c=mix(low,c,smoothstep(-.06,.2,y+wob));c*=.94+.12*fb(vec2(n.x*9.+n.z*5.,y*26.));
          vec3 m=normalize(vec3(-.84,.42,-.35));float r=distance(n,m)+wob*.05;c=mix(c,vec3(1.,.93,.7),smoothstep(.34,.33,r)*.28);c=mix(c,vec3(1.,.93,.7),smoothstep(.24,.232,r)*.35);c=mix(c,vec3(1.,.96,.82),smoothstep(.145,.14,r));c=mix(c,ink,smoothstep(.007,.003,abs(r-.143)));
          vec2 g=vec2(a*24.,y*30.),i=floor(g);vec2 f=fract(g)-.5;float s=step(.86,h2(i))*step(.18,y);c=mix(c,vec3(1.,.95,.75),s*smoothstep(.12,.08,abs(f.x)+abs(f.y)+.05*sin(time*2.+i.x))*dark);
          float k=cloud(a,y,vec2(0.))+.08*sin(a*5.);vec3 cc=mix(low,vec3(1.,.97,.88),.6*(1.-dark));cc*=mix(.86,1.,smoothstep(.0,.05,cloud(a,y,vec2(.12,-.16))+.08*sin(a*5.)-.36));
          float e=min(fwidth(k),.02)*1.5+.002;c=mix(c,cc,smoothstep(.42-e,.42+e,k));c=mix(c,ink,smoothstep(e*1.6,e*.6,abs(k-.42))*.92);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })); this.dome.renderOrder = -1; this.dome.frustumCulled = false; this.root.add(this.dome);
    // Мальоване море під островом
    this.sea = new THREE.Mesh(new THREE.CircleGeometry(500, 48).rotateX(-PI2), new THREE.ShaderMaterial({ uniforms: u,
      vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: `varying vec3 w;uniform vec3 top,low,fogc,ink;uniform float time;${COMIC_GLSL}
        void main(){vec2 p=w.xz*.045;float k=fb(p+vec2(time*.03,sin(time*.2)*.1)),r=length(w.xz);vec3 c=mix(top*.8,mix(top,low,.35),smoothstep(.46,.48,k));c=mix(c,vec3(1.,.96,.86),smoothstep(.016,.008,abs(k-.56)));
          c=mix(c,vec3(1.,.96,.86),smoothstep(2.5,1.5,abs(r-118.-ns(w.xz*.09)*16.-sin(time*.8)*2.)));c=mix(c,fogc,smoothstep(130.,420.,r));gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })); this.sea.position.y = -19; this.root.add(this.sea);
    // Світло задає шейдер, а це джерело потрібне лише для тіней
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -38; sc.right = sc.top = 38; sc.near = 1; sc.far = 190; this.sun.shadow.bias = -.0015; this.sun.shadow.normalBias = .12; this.root.add(this.sun, this.sun.target);
    this.colliders = [];
    this.beacons = this.beaconPos.map(p => { const m = beaconModel(); m.position.copy(p); m.rotation.y = Math.atan2(-p.x, -p.z); this.root.add(m); this.colliders.push({ x: p.x, z: p.z, r: 3.1, top: p.y + 11.4 }); return m; });
    this.decor(); this.setNight(0);
  }

  setNight(k) {
    const u = this.u, L = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), k), { day: d, night: n } = MAP;
    for (const q of ['top', 'mid', 'low', 'tint']) u[q].value.copy(L(d[q], n[q])); u.dark.value = k;
    u.fogc.value.copy(u.mid.value).lerp(u.low.value, .45); this.tint = u.tint.value;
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
    const field = (geo, n) => { const x = new THREE.InstancedMesh(geo, MAT.world, n); x.frustumCulled = false; x.receiveShadow = true; this.root.add(x); return x; };
    for (const k of DECOR) {
      const x = field(merge(k.parts, .06), k.n); x.castShadow = true;
      for (let i = 0; i < k.n; i++) { const p = this.spot(R, k.far, k.gap || 2.4), s = lerp(...k.s, R()); m.compose(p.clone().setY(p.y - .15), q.setFromAxisAngle(up, R() * TAU), V(s, s, s)); x.setMatrixAt(i, m); this.colliders.push({ x: p.x, z: p.z, r: k.r * s, top: p.y - .15 + (k.top || 5) * s, soft: !k.top }); }
    }
    const g = field(merge(TUFT, .025), 900); let k = 0;
    for (let t = 0; t < 8000 && k < 900; t++) { const x = (R() - .5) * 200, z = (R() - .5) * 200, y = this.ground(x, z); if (y < 1 || Math.abs(this.ground(x + 1, z) - y) > .5 || Math.hypot(x, z) < 8 || this.beaconPos.some(b => Math.hypot(x - b.x, z - b.z) < 10)) continue; const s = .7 + R() * .9; m.compose(V(x, y - .05, z), q.setFromAxisAngle(up, R() * TAU), V(s, s, s)); g.setMatrixAt(k++, m); }
    g.count = k;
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
  update(cam, at, t) {
    this.u.time.value = t; this.dome.position.copy(cam); const s = 76 / 1024; // крок, щоб край тіні не мерехтів
    this.sun.target.position.set(Math.round(at.x / s) * s, Math.round(at.y / s) * s, Math.round(at.z / s) * s); this.sun.position.copy(this.sun.target.position).addScaledVector(U.sun.value, 90);
    this.beacons.forEach(b => { if (b.userData.beam.visible) b.userData.beam.rotation.y = t * .5; });
  }
}
