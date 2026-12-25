'use strict';
/* Рендер із трасуванням променів у шейдері (WebGL2).
   1) растровий G-буфер; 2) промені крізь BVH: тінь місяця, тінь локальних вогнів, відображення, відбите світло, туман;
   3) накопичення в часі та фільтр à-trous; 4) PBR-збирання; 5) частинки; 6) TAA, світіння, тонмапінг. */

const LAYERS = 12, MAXL = 12, MAXC = 64, MAXG = 10, MAXZ = 12;
const QUALITY = [
  { name: 'Низька', px: .55e6, rt: .4, gi: 0, hs: 0, it: 3 }, { name: 'Середня', px: 1.05e6, rt: .5, gi: 1, hs: 0, it: 4 },
  { name: 'Висока', px: 2.1e6, rt: .5, gi: 1, hs: 1, it: 4 }, { name: 'Ультра', px: 3.7e6, rt: .67, gi: 1, hs: 1, it: 4 },
];
const tex2 = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
const mrt = (w, h, n, o = {}) => { const t = new THREE.WebGLMultipleRenderTargets(w, h, n, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, ...o }); return t; };

/* ---------- Спільні уніформи ---------- */
const nul = () => ({ value: null });
const U = {
  tA: nul(), tB: nul(), tMap: nul(), tNode: nul(), tTri: nul(), time: { value: 0 }, frame: { value: 0 }, night: { value: 0 }, ecl: { value: 0 }, wet: { value: .75 },
  moonD: { value: V(.55, .5, .67).normalize() }, moonC: { value: new THREE.Color() }, amb: { value: new THREE.Color() }, fogC: { value: new THREE.Color() }, fogK: { value: .0085 },
  lp: { value: Array.from({ length: MAXL }, () => new THREE.Vector4()) }, lc: { value: Array.from({ length: MAXL }, () => V()) }, ln: { value: 0 },
  ca: { value: Array.from({ length: MAXC }, () => new THREE.Vector4()) }, cb: { value: Array.from({ length: MAXC }, () => new THREE.Vector4()) }, cg: { value: Array.from({ length: MAXG }, () => new THREE.Vector4()) }, cr: { value: Array.from({ length: MAXG }, () => new THREE.Vector4()) }, gn: { value: 0 },
  zn: { value: 0 }, zo: { value: Array.from({ length: MAXZ }, () => new THREE.Vector4()) }, zk: { value: Array.from({ length: MAXZ }, () => new THREE.Vector4()) },
  eye: { value: V() }, ivp: { value: new THREE.Matrix4() }, pvp: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, rres: { value: new THREE.Vector2() }, rtOn: { value: 1 },
};

const G_NOISE = `
float h1(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=0.,w=.5;for(int i=0;i<5;i++){a+=w*vn(p);p=p*2.03+17.;w*=.5;}return a;}`;
const G_SKY = `uniform vec3 moonD,moonC,amb,fogC;uniform float time,night,ecl;
vec3 skyLow(vec3 d){float y=max(d.y,0.);vec3 c=mix(fogC*1.5,amb*.55,smoothstep(0.,.55,y));float m=max(dot(d,moonD),0.);return c+moonC*(.05*pow(m,6.)+.35*pow(m,90.));}
vec3 skyFull(vec3 d){vec3 c=skyLow(d);float y=max(d.y,.015);vec2 p=d.xz/(y+.16)*1.1+time*.006;float k=fbm(p),k2=fbm(p*2.3+k*2.+4.),cl=smoothstep(.34,.72,k*.65+k2*.4);
  float m=max(dot(d,moonD),0.);float disk=smoothstep(.99925,.99945,m);float cr=fbm(d.xy*60.);vec3 stars=vec3(step(.9985,h1(floor(d.xz/(d.y+.3)*260.)))*.5)*smoothstep(.1,.5,d.y);
  if(ecl>.5){vec3 X=normalize(cross(moonD,vec3(0,1,0))),Y=cross(X,moonD);vec2 e=vec2(dot(d,X),dot(d,Y))/.108;float r=length(e);disk=0.;if(m>0.){float cra=fbm(e*2.6+3.)*.7+fbm(e*7.)*.4,in_=smoothstep(1.,.985,r),lit=smoothstep(.35,1.05,length(e-vec2(-.3,-.12)));c=mix(c,vec3(.3,.022,.016)*(.2+cra*1.3)*(.25+1.5*lit)+vec3(1.7,.2,.12)*pow(lit*smoothstep(.55,1.,r),3.),in_);c+=vec3(1.,.1,.06)*(exp(-abs(r-1.)*9.)*.3+exp(-max(r-1.,0.)*1.7)*.045);}}
  c+=(stars+disk*moonC*(5.+4.*cr))*(1.-cl*.94);vec3 cc=mix(amb*.32,fogC*1.3,.5)+moonC*(.022+.5*pow(m,28.)+.09*pow(m,5.))*(1.15-k2);if(ecl>.5){float g=pow(m,40.);cc=cc*(.5+1.3*k2)+vec3(.3,.022,.016)*g*(1.4-k);return mix(c,cc,cl*smoothstep(-.02,.1,d.y)*(.93-.62*smoothstep(.9925,.9955,m)));}return mix(c,cc,cl*smoothstep(-.02,.13,d.y)*.93);}`;
const G_LIGHT = `uniform vec4 lp[${MAXL}];uniform vec3 lc[${MAXL}];uniform int ln;
vec3 lightAt(int i,vec3 P,vec3 N,out vec3 L){L=lp[i].xyz-P;float d2=dot(L,L);L/=sqrt(d2);float r=1./(d2+.35),w=clamp(1.-d2/(lp[i].w*lp[i].w),0.,1.);return lc[i]*(r*w*w*max(dot(N,L),0.));}`;
// Земля: карта покриття (стежка, калюжі, трава) плюс рельєф текстур
const G_GROUND = `uniform sampler2D tMap;
vec4 cover(vec2 p){return texture(tMap,p/264.+.5);}`;

/* Типова точність sampler2D у GLSL ES — lowp: на мобільних відеокартах вона псує HDR-буфери, тому задаємо highp усюди.
   bad() ловить NaN/Inf за бітами: інакше один такий піксель лишився б в історії кадрів і розповзався. */
const G_PRE = `precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;
bool bad(vec4 v){return any(equal(floatBitsToUint(v)&uvec4(0x7f800000u),uvec4(0x7f800000u)));}
vec4 ok(vec4 v){return bad(v)?vec4(0):v;}
`;
/* ---------- G-буфер ---------- */
const SCALE = '0.31,0.29,0.22,0.36,0.42,0.5,0.8,0.9,1.1,0.9,1.1,1.2', ROUGH = '0.62,0.78,0.72,0.62,0.92,0.85,0.44,0.95,0.55,0.55,0.55,0.36';
const VS_G = `precision highp float;precision highp int;
in vec3 position,normal;in float mat;in vec4 tint;uniform vec3 eye;out vec3 vP,vN,vW;out vec4 vT;flat out float vM;out vec3 r0,r1,r2;
uniform mat4 modelMatrix,viewMatrix,projectionMatrix;uniform float time;
#ifdef INST
in mat4 instanceMatrix;
#endif
#ifdef SKIN
in vec4 skinIndex,skinWeight;uniform highp sampler2D boneTexture;uniform mat4 bindMatrix,bindMatrixInverse;
mat4 bone(float i){int s=textureSize(boneTexture,0).x,j=int(i)*4,x=j%s,y=j/s;return mat4(texelFetch(boneTexture,ivec2(x,y),0),texelFetch(boneTexture,ivec2(x+1,y),0),texelFetch(boneTexture,ivec2(x+2,y),0),texelFetch(boneTexture,ivec2(x+3,y),0));}
#endif
void main(){mat4 M=modelMatrix;
#ifdef INST
M=M*instanceMatrix;
#endif
#ifdef SKIN
M=M*bindMatrixInverse*(bone(skinIndex.x)*skinWeight.x+bone(skinIndex.y)*skinWeight.y+bone(skinIndex.z)*skinWeight.z+bone(skinIndex.w)*skinWeight.w)*bindMatrix;
#endif
float s=length(M[0].xyz);vec3 p=position;
#ifdef GRASS
vec3 base=(M*vec4(0,0,0,1)).xyz;float w=sin(time*1.7+base.x*.4+base.z*.3)*.5+sin(time*3.9+base.x*1.3)*.25;p.x+=w*p.y*p.y*.28;p.y*=smoothstep(1.2,3.2,distance(base,eye));
#endif
vP=p*s;vN=normal;mat3 R=mat3(M)/s;r0=R[0];r1=R[1];r2=R[2];vec4 W=M*vec4(p,1.);vW=W.xyz;vT=tint;vM=mat;gl_Position=projectionMatrix*viewMatrix*W;}`;
const FS_G = `precision highp float;precision highp int;precision highp sampler2DArray;
in vec3 vP,vN,vW;in vec4 vT;flat in float vM;in vec3 r0,r1,r2;layout(location=0)out vec4 g0;layout(location=1)out vec4 g1;layout(location=2)out vec4 g2;
uniform sampler2DArray tA,tB;uniform float wet,dyn,time;uniform vec3 eye,flash,dye;const float SC[12]=float[](${SCALE}),RO[12]=float[](${ROUGH});
${G_NOISE}
${G_GROUND}
vec3 dx,dy;
void tri(float l,vec3 p,vec3 n,float sc,out vec3 a,out vec3 g,out float h){vec3 w=pow(abs(n),vec3(7.));w/=w.x+w.y+w.z;vec3 q=p*sc,X=dx*sc,Y=dy*sc;a=vec3(0);g=vec3(0);h=0.;vec3 b;
 if(w.x>.04){a+=w.x*textureGrad(tA,vec3(q.zy,l),X.zy,Y.zy).rgb;b=textureGrad(tB,vec3(q.zy,l),X.zy,Y.zy).rgb;b.xy=b.xy*2.-1.;g+=w.x*vec3(0,b.y,b.x);h+=w.x*b.z;}
 if(w.y>.04){a+=w.y*textureGrad(tA,vec3(q.xz,l),X.xz,Y.xz).rgb;b=textureGrad(tB,vec3(q.xz,l),X.xz,Y.xz).rgb;b.xy=b.xy*2.-1.;g+=w.y*vec3(b.x,0,b.y);h+=w.y*b.z;}
 if(w.z>.04){a+=w.z*textureGrad(tA,vec3(q.xy,l),X.xy,Y.xy).rgb;b=textureGrad(tB,vec3(q.xy,l),X.xy,Y.xy).rgb;b.xy=b.xy*2.-1.;g+=w.z*vec3(b.x,b.y,0);h+=w.z*b.z;}
 a*=a;}
void main(){dx=dFdx(vP);dy=dFdy(vP);vec3 n=normalize(vN),a,g;float h,ro,me=0.;vec3 em=vec3(0);mat3 R=mat3(r0,r1,r2);
#ifdef GROUND
 vec4 c=cover(vW.xz);vec3 a1,g1_,a2,g2_;float h1_,h2_,far=distance(vW,eye);
 tri(3.,vP,n,SC[3],a,g,h);ro=.6;tri(4.,vP,n,SC[4],a1,g1_,h1_);float k=smoothstep(-.12,.12,c.b*1.5-.55+(h1_-h)*.5);a=mix(a,a1,k);g=mix(g,g1_,k);h=mix(h,h1_,k);ro=mix(ro,.9,k);
 tri(0.,vP,n,SC[0],a2,g2_,h2_);k=smoothstep(-.1,.1,c.r*1.6-.75+(h2_-h)*.55);a=mix(a,a2,k);g=mix(g,g2_,k);h=mix(h,h2_,k);ro=mix(ro,.5,k);
 float cl=smoothstep(.86,.7,n.y+(h-.5)*.12);if(cl>.01){tri(2.,vP,n,SC[2],a1,g1_,h1_);a=mix(a,a1,cl);g=mix(g,g1_,cl);ro=mix(ro,.7,cl);h=mix(h,h1_,cl);}
 a*=.72+.56*fbm(vP.xz*.21);vec3 N=normalize(n+g*1.15);float damp=wet*smoothstep(.2,.9,n.y);ro=mix(ro,.3,damp*.55);a*=1.-damp*.38;
 float pd=smoothstep(.02,.1,c.g-.42-h*.36)*smoothstep(.965,.99,n.y);
 if(pd>0.){vec2 rp=vec2(0);if(far<26.)for(int i=0;i<3;i++){vec2 q=vW.xz*(1.7+float(i)*.6)+float(i)*7.3,ic=floor(q);float t0=fract(time*(.8+.1*float(i))+h1(ic+float(i)));vec2 v=fract(q)-.5-(vec2(h1(ic+3.),h1(ic+9.))-.5)*.4;float r=length(v),w=sin((r-t0*.45)*52.)*smoothstep(.07,0.,abs(r-t0*.45))*(1.-t0);rp+=v/(r+.01)*w*.16;}
  N=normalize(mix(N,normalize(vec3(rp.x,1.,rp.y)),pd));ro=mix(ro,.025,pd);a=mix(a,a*.28,pd);}
 g0=vec4(sqrt(a),vT.a);g1=vec4(N,ro);g2=vec4(0,0,0,0);
#else
 int m=int(vM+.5);vec3 t=vT.rgb*2.;
 if(m==12){g0=vec4(0,0,0,1);g1=vec4(normalize(R*n),1);float fl=.82+.18*sin(time*13.+vW.x*3.)*sin(time*7.7);em=t*t*dye*(m==12?1.9:0.)*fl;g2=vec4(em,dyn);return;}
 tri(float(m),vP,n,SC[m],a,g,h);a*=(dyn>.5?pow(t,vec3(1.3)):t*t)*dye;ro=RO[m]+(.5-h)*.4;if(m==6){me=smoothstep(.42,.52,a.b/(a.r+a.g+a.b+.001)*1.45);ro+=.32*(1.-me);me*=.9;}if(m==11)me=.92;
 vec3 N=normalize(R*normalize(n+g*(m==7?.5:.95)));float up=smoothstep(.25,.95,N.y);
 if(dyn<.5){float ms=smoothstep(.5,.72,fbm(vW.xz*.5+vW.y*.35)*.8+up*.22);if(m<3)a=mix(a,vec3(.03,.036,.015)*(.5+h),ms*.7);}
 float damp=wet*(.35+.65*up)*(m==7||m==10?.45:1.);ro=clamp(mix(ro,.16,damp*.62*smoothstep(.75,.3,h)),.05,1.);a*=1.-damp*.3*(1.-me);
#ifdef GRASS
 a=vT.rgb*vT.rgb;N=normalize(mix(vec3(0,1,0),N,.35));ro=.75;
#endif
 g0=vec4(sqrt(clamp(a,0.,1.)),vT.a);g1=vec4(N,ro);g2=vec4(flash*(.35+a),me*.49+dyn);
#endif
}`;

/* ---------- Трасування ---------- */
const G_TRACE = `uniform highp sampler2D tNode,tTri;uniform vec4 ca[${MAXC}],cb[${MAXC}],cg[${MAXG}],cr[${MAXG}];uniform int gn;
vec4 nf(int i){return texelFetch(tNode,ivec2(i&2047,i>>11),0);} vec4 tf(int i){return texelFetch(tTri,ivec2(i&2047,i>>11),0);}
float bx(vec3 a,vec3 b,vec3 o,vec3 v,float m){vec3 p=(a-o)*v,q=(b-o)*v,l=min(p,q),h=max(p,q);float n=max(max(l.x,l.y),max(l.z,0.)),f=min(min(h.x,h.y),min(h.z,m));return n<=f?n:1e9;}
float capT(vec3 ro,vec3 rd,vec3 pa,vec3 pb,float r){vec3 ba=pb-pa,oa=ro-pa;float baba=dot(ba,ba),bard=dot(ba,rd),baoa=dot(ba,oa),rdoa=dot(rd,oa),oaoa=dot(oa,oa),a=baba-bard*bard,b=baba*rdoa-baoa*bard,c=baba*oaoa-baoa*baoa-r*r*baba,h=b*b-a*c;
 if(h>=0.){float t=(-b-sqrt(h))/a,y=baoa+t*bard;if(y>0.&&y<baba)return t;vec3 oc=y<=0.?oa:ro-pb;b=dot(rd,oc);c=dot(oc,oc)-r*r;h=b*b-c;if(h>0.)return -b-sqrt(h);}return -1.;}
// Рухомі тіла представлені капсулами вздовж кісток
bool dynHit(vec3 o,vec3 d,inout float tm,bool any,out int id){id=-1;for(int g=0;g<gn;g++){vec3 q=cg[g].xyz-o;float b=dot(q,d);if(dot(q,q)-b*b>cg[g].w*cg[g].w||b<-cg[g].w)continue;int s=int(cr[g].w)&255,e=int(cr[g].w)>>8;for(int i=s;i<e;i++){float t=capT(o,d,ca[i].xyz,cb[i].xyz,ca[i].w);if(t>.02&&t<tm){tm=t;id=g*256+i;if(any)return true;}}}return id>=0;}
bool trace(vec3 o,vec3 d,float tm,bool any,out float tt,out int tr){vec3 v=1./(d+vec3(1e-7)*(step(0.,d)*2.-1.));int st[28];int sp=0,c=0;tt=tm;tr=-1;
 for(int it=0;it<260;it++){
  if(c>=0){vec4 a=nf(c*4),b=nf(c*4+1),e=nf(c*4+2),f=nf(c*4+3);float l=bx(a.xyz,b.xyz,o,v,tt),r=bx(e.xyz,f.xyz,o,v,tt);int L=int(a.w),R=int(e.w);
   if(l<1e8&&r<1e8){if(l<=r){st[sp++]=R;c=L;}else{st[sp++]=L;c=R;}continue;}if(l<1e8){c=L;continue;}if(r<1e8){c=R;continue;}}
  else{int k=-c,s=k>>3,n=k&7;for(int i=0;i<n;i++){vec3 A=tf((s+i)*3).xyz,E=tf((s+i)*3+1).xyz,F=tf((s+i)*3+2).xyz,p=cross(d,F);float D=dot(E,p);if(abs(D)<1e-9)continue;D=1./D;vec3 q=o-A;float u=dot(q,p)*D;if(u<0.||u>1.)continue;q=cross(q,E);float w=dot(d,q)*D;if(w<0.||u+w>1.)continue;float t=dot(F,q)*D;if(t>1e-3&&t<tt){tt=t;tr=s+i;if(any)return true;}}}
  if(sp==0)break;c=st[--sp];}
 return tr>=0;}
bool occl(vec3 o,vec3 d,float m){float t;int i;if(dynHit(o,d,m,true,i))return true;return trace(o,d,m,true,t,i);}`;
const FS_RT = `precision highp float;precision highp int;precision highp sampler2DArray;in vec2 uv;layout(location=0)out vec4 o0;layout(location=1)out vec4 o1;layout(location=2)out vec4 o2;
uniform highp sampler2D tD;uniform sampler2D t0,t1,t2;uniform sampler2DArray tA;uniform mat4 ivp;uniform vec3 eye;uniform float frame,rtOn;uniform int gi,hs;const float SC[12]=float[](${SCALE});
${G_NOISE}
${G_SKY}
${G_LIGHT}
${G_GROUND}
${G_TRACE}
uint sd;float rnd(){sd=sd*747796405u+2891336453u;uint w=((sd>>((sd>>28u)+4u))^sd)*277803737u;return float((w>>22u)^w)/4294967296.;}
vec3 cosH(vec3 n){float a=rnd()*6.2832,z=rnd()*2.-1.;return normalize(n+vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z)*.999);}
vec3 shade(vec3 o,vec3 d,float t,int tr,int id,bool refl){vec3 P=o+d*t,N,a,em=vec3(0);
 if(id>=0){int g=id/256,i=id&255;vec3 A=ca[i].xyz,B=cb[i].xyz-A;N=normalize(P-A-B*clamp(dot(P-A,B)/dot(B,B),0.,1.));a=cr[g].rgb*(.7+.5*h1(floor(P.xy*9.)));if(cb[i].w>0.)em=vec3(1.9,.9,.3)*cb[i].w;}
 else{vec4 A=tf(tr*3),E=tf(tr*3+1),F=tf(tr*3+2);N=normalize(cross(E.xyz,F.xyz));if(dot(N,d)>0.)N=-N;int c=int(E.w);vec3 tn=vec3(float(c>>16),float((c>>8)&255),float(c&255))/127.5;int m=int(A.w);
  if(m==12)em=tn*tn*2.*(refl?1.:0.);vec3 q=abs(N);
  if(m==20){vec4 k=cover(P.xz);float l=q.y<.78?2.:k.r>.5?0.:k.b>.4?4.:3.;vec2 w=q.y>.6?P.xz:q.x>q.z?P.zy:P.xy;a=textureLod(tA,vec3(w*SC[int(l)],l),3.).rgb;a*=a*.75;}
  else if(m<12){vec2 w=q.y>q.x&&q.y>q.z?P.xz:q.x>q.z?P.zy:P.xy;a=textureLod(tA,vec3(w*SC[m],m),3.).rgb;a*=a*tn*tn*.85;}else a=vec3(0);a*=F.w;}
 vec3 L,c=amb*(.35+.35*N.y);float s=max(dot(N,moonD),0.);if(s>0.){if(hs==1&&occl(P+N*.03,moonD,70.))s=0.;c+=moonC*s*(hs==1?1.:.55);}
 for(int i=0;i<ln;i++)c+=lightAt(i,P,N,L);return em+a*c;}
void run(){ivec2 px=ivec2(uv*vec2(textureSize(tD,0)));float z=texelFetch(tD,px,0).r;vec4 q=ivp*vec4(uv*2.-1.,z*2.-1.,1.);vec3 P=q.xyz/q.w,V=P-eye;float D=length(V);V/=D;
 uvec2 ip=uvec2(gl_FragCoord.xy);sd=ip.x*1973u+ip.y*9277u+uint(frame)*26699u;sd=(sd^61u)^(sd>>16u);sd*=9u;sd^=sd>>4u;sd*=668265261u;
 float ft=rnd()*min(D,55.);float fv=rtOn>.5?(occl(eye+V*ft,moonD,60.)?0.:1.):.6;o0=vec4(0);o1=vec4(0,0,0,fv);o2=vec4(0);if(z>=1.)return;
 vec4 g=texelFetch(t1,px,0);vec3 N=normalize(g.xyz);float ro=g.w,ao=texelFetch(t0,px,0).a;vec3 o=P+N*(.018+D*.0016)-V*.01,L;
 // Без трасування — пласке освітлення для порівняння
 if(rtOn<.5){vec3 s=vec3(0);for(int i=0;i<ln;i++)s+=lightAt(i,P,N,L);vec3 R=reflect(V,N);o0=vec4(s,1.);o1=vec4(skyLow(R)*.5,fv);o2=vec4(amb*(.6+.4*N.y)*ao,0);return;}
 float r1=rnd(),r2=rnd()*6.2832;vec3 T=normalize(cross(moonD,vec3(.3,.1,1))),B=cross(moonD,T);vec3 md=normalize(moonD+(T*cos(r2)+B*sin(r2))*sqrt(r1)*.017);
 float mv=dot(N,moonD)>0.?(occl(o,md,130.)?0.:1.):0.;
 float w[${MAXL}],W=0.;for(int i=0;i<ln;i++){vec3 c=lightAt(i,P,N,L);w[i]=dot(c,vec3(.3,.5,.2));W+=w[i];}
 if(W>1e-4){float k=rnd()*W;int j=0;for(int i=0;i<ln;i++){j=i;k-=w[i];if(k<=0.)break;}vec3 c=lightAt(j,P,N,L);vec3 tp=lp[j].xyz+(vec3(rnd(),rnd(),rnd())-.5)*.26,dl=tp-o;float dd=length(dl);if(!occl(o,dl/dd,dd-.22))o0.rgb=min(c*W/max(w[j],1e-5),vec3(30.));}
 o0.a=mv;float t;int tr,id;
 if(gi==1){vec3 d=cosH(N);t=45.;bool a=dynHit(o,d,t,false,id),b=trace(o,d,t,false,t,tr);if(b)id=-1;o2.rgb=a||b?min(shade(o,d,t,tr,id,false),vec3(4.)):skyLow(d);}else{o2.rgb=amb*(.55+.45*N.y)*ao;if(rnd()<.5){vec3 d=cosH(N);o2.rgb*=occl(o,d,5.)?.25:1.25;}}
 vec3 rc=vec3(0);if(ro<.62){float a=ro*ro;vec3 R=reflect(V,N);if(ro>.04){float u=rnd()*.92,f=rnd()*6.2832,ct=sqrt((1.-u)/(1.+(a*a-1.)*u)),s=sqrt(1.-ct*ct);vec3 X=normalize(cross(abs(N.y)<.9?vec3(0,1,0):vec3(1,0,0),N)),Y=cross(N,X);R=reflect(V,normalize(X*cos(f)*s+Y*sin(f)*s+N*ct));}if(dot(R,N)<.01)R=normalize(R+N*(.02-dot(R,N)));
  t=90.;bool h=dynHit(o,R,t,false,id),b=trace(o,R,t,false,t,tr);if(b)id=-1;if(h||b){rc=min(shade(o,R,t,tr,id,true),vec3(9.));rc=mix(fogC,rc,exp(-t*.014));}else{rc=ro<.1?skyFull(R):skyLow(R);t=90.;}o2.a=t;}
 else rc=o2.rgb*.6;o1.rgb=rc;}
void main(){run();o0=ok(o0);o1=ok(o1);o2=ok(o2);}`;

/* ---------- Накопичення й фільтр ---------- */
const FS_TEMP = `precision highp float;in vec2 uv;layout(location=0)out vec4 o0;layout(location=1)out vec4 o1;layout(location=2)out vec4 o2;layout(location=3)out vec4 o3;
uniform highp sampler2D tD;uniform sampler2D t1,t2,r0,r1,r2,h0,h1,h2,h3;uniform mat4 ivp,pvp;uniform vec3 eye;uniform float reset;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec2 s=vec2(textureSize(r0,0));ivec2 fp=ivec2(uv*vec2(textureSize(tD,0)));float z=texelFetch(tD,fp,0).r;vec4 q=ivp*vec4(uv*2.-1.,z*2.-1.,1.);vec3 P=q.xyz/q.w;float D=distance(P,eye);
 vec4 a=texelFetch(r0,p,0),b=texelFetch(r1,p,0),c=texelFetch(r2,p,0);bool dy=texelFetch(t2,fp,0).a>=.5;float ro=texelFetch(t1,fp,0).a;
 vec4 m=vec4(0),mm=vec4(0),n=vec4(0),nn=vec4(0);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 e=clamp(p+ivec2(x,y),ivec2(0),ivec2(s)-1);vec4 v=texelFetch(r0,e,0);m+=v;mm+=v*v;v=texelFetch(r1,e,0);n+=v;nn+=v*v;}m/=9.;n/=9.;vec4 sd=sqrt(max(mm/9.-m*m,0.)),se=sqrt(max(nn/9.-n*n,0.));
 vec4 pp=pvp*vec4(P,1.);vec2 u=pp.xy/pp.w*.5+.5;if(dy&&D<9.)u=mix(u,uv,.85);float len=0.;vec4 A=a,B=b,C=c;
 if(reset<.5&&all(greaterThan(u,vec2(0)))&&all(lessThan(u,vec2(1)))&&pp.w>0.){vec2 f=u*s-.5;ivec2 i=ivec2(floor(f));f=fract(f);float W=0.;vec4 x0=vec4(0),x1=vec4(0),x2=vec4(0);float l=0.;float E=pp.w;
  for(int k=0;k<4;k++){ivec2 d=ivec2(k&1,k>>1),e=i+d;if(any(lessThan(e,ivec2(0)))||any(greaterThanEqual(e,ivec2(s))))continue;vec4 h=texelFetch(h3,e,0);float w=(d.x==1?f.x:1.-f.x)*(d.y==1?f.y:1.-f.y);if(z<1.&&abs(h.x-E)>.04*E+.12)w=0.;x0+=w*texelFetch(h0,e,0);x1+=w*texelFetch(h1,e,0);x2+=w*texelFetch(h2,e,0);l+=w*h.y;W+=w;}
  if(W>.05&&!bad(x0)&&!bad(x1)&&!bad(x2)){x0/=W;x1/=W;x2/=W;len=clamp(l/W,0.,40.);x0=clamp(x0,m-sd*1.6-.004,m+sd*1.6+.004);vec3 rr=clamp(x1.rgb,n.rgb-se.rgb*1.4,n.rgb+se.rgb*1.4);x1.rgb=ro<.3?rr:x1.rgb;float k=1./(len+1.);A=mix(x0,a,max(k,dy?.16:.07));B=mix(x1,b,vec4(vec3(max(k,ro<.1?.2:.08)),max(k,.05)));C=mix(x2,c,max(k,dy?.1:.035));}}
 o0=A;o1=B;o2=C;vec4 cp=pvp*vec4(P,1.);o3=vec4(D,min(len+1.,40.),0,0);}`;
const FS_ATR = `precision highp float;in vec2 uv;layout(location=0)out vec4 o0;layout(location=1)out vec4 o1;layout(location=2)out vec4 o2;uniform sampler2D r0,r1,r2,t1,h3;uniform int stp;
void main(){ivec2 p=ivec2(gl_FragCoord.xy),s=textureSize(r0,0);vec2 fs=vec2(textureSize(t1,0));vec4 g=texture(t1,uv);vec4 H=texelFetch(h3,p,0);vec4 a=texelFetch(r0,p,0),b=texelFetch(r1,p,0),c=texelFetch(r2,p,0);if(dot(g.xyz,g.xyz)<.1){float f=b.a,w=1.;for(int k=0;k<8;k++){ivec2 e=clamp(p+ivec2[](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1),ivec2(1,1),ivec2(-1,1),ivec2(1,-1),ivec2(-1,-1))[k]*stp,ivec2(0),s-1);f+=texelFetch(r1,e,0).a;w++;}o0=a;o1=vec4(b.rgb,f/w);o2=c;return;}
 float w0=1.,w1=1.,w2=1.,wf=1.;float la=dot(a.rgb,vec3(.4));vec4 A=a,C=c;vec3 Bc=b.rgb;float F=b.a;float young=1.+6./(H.y+1.);
 for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){if(x==0&&y==0)continue;ivec2 e=p+ivec2(x,y)*stp;if(any(lessThan(e,ivec2(0)))||any(greaterThanEqual(e,s)))continue;vec4 n=texture(t1,(vec2(e)+.5)/vec2(s));float D=texelFetch(h3,e,0).x,k=(x==0||y==0?.6:.36),wd=exp(-abs(D-H.x)/(.012*H.x*float(stp)+.03));float w=k*wd*pow(max(dot(n.xyz,g.xyz),0.),24.);
  vec4 q=texelFetch(r0,e,0);float d=abs(dot(q.rgb,vec3(.4))-la);float u=w*exp(-d/(.35*la*young+.03))*exp(-abs(q.a-a.a)/(.22*young));A+=u*q;w0+=u;q=texelFetch(r2,e,0);C+=w*q;w2+=w;
  q=texelFetch(r1,e,0);float v=w*smoothstep(.05,.3,g.a)*exp(-abs(n.a-g.a)*9.);Bc+=v*q.rgb;w1+=v;F+=k*q.a;wf+=k;}
 o0=A/w0;o1=vec4(Bc/w1,F/wf);o2=C/w2;}`;

/* ---------- Збирання ---------- */
const FS_COMP = `precision highp float;precision highp int;in vec2 uv;out vec4 col;uniform highp sampler2D tD;uniform sampler2D t0,t1,t2,r0,r1,r2,h3;uniform mat4 ivp;uniform vec3 eye;uniform float fogK,rtOn;uniform vec4 zo[${MAXZ}],zk[${MAXZ}];uniform int zn;
${G_NOISE}
${G_SKY}
${G_LIGHT}
float ggx(vec3 N,vec3 V,vec3 L,float a){vec3 H=normalize(V+L);float nh=max(dot(N,H),0.),nl=max(dot(N,L),0.),nv=max(dot(N,V),.05),d=nh*nh*(a*a-1.)+1.;return a*a/(3.1416*d*d)*nl/(4.*mix(nl*nv,1.,a*.5)+.08);}
void main(){float z=texture(tD,uv).r;vec4 q=ivp*vec4(uv*2.-1.,z*2.-1.,1.);vec3 P=q.xyz/q.w,V=P-eye;float D=length(V);V/=D;vec4 g=texture(t1,uv);vec3 N=g.xyz,c;
 // Білатеральне збільшення
 vec2 s=vec2(textureSize(r0,0)),f=uv*s-.5;ivec2 i=ivec2(floor(f));f=fract(f);vec4 A=vec4(0),B=vec4(0),C=vec4(0);float W=0.;for(int k=0;k<4;k++){ivec2 d=ivec2(k&1,k>>1),e=clamp(i+d,ivec2(0),ivec2(s)-1);float w=(d.x==1?f.x:1.-f.x)*(d.y==1?f.y:1.-f.y)+.002;if(z<1.){float dd=texelFetch(h3,e,0).x;vec3 n=texture(t1,(vec2(e)+.5)/s).xyz;w*=exp(-abs(dd-D)/(.02*D+.03))*pow(max(dot(n,N),0.),8.)+1e-4;}A+=w*texelFetch(r0,e,0);B+=w*texelFetch(r1,e,0);C+=w*texelFetch(r2,e,0);W+=w;}A/=W;B/=W;C/=W;
 if(z>=1.){c=skyFull(V);D=130.;}else{N=normalize(N);vec4 a=texture(t0,uv),e=texture(t2,uv);vec3 al=a.rgb*a.rgb;float ro=g.a,me=fract(e.a*2.)*1.02,al2=max(ro*ro,.006);if(e.a>=.5)me=(e.a-.5)/.5>1.?(e.a-1.)/.49:(e.a-.5)*2.;me=clamp(e.a>=.99?(e.a-1.)/.49:e.a/.49,0.,1.);
  vec3 F0=mix(vec3(.04),al,me),H=-V,L;float nv=max(dot(N,H),0.);vec3 F=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
  vec3 df=al*(1.-me)*(A.rgb+moonC*A.a*max(dot(N,moonD),0.)+C.rgb*(.4+.6*a.a));vec3 sp=min(moonC*A.a*ggx(N,H,moonD,al2)*2.2*smoothstep(.05,.14,ro),vec3(14.))*F,un=vec3(0),sl=vec3(0);
  for(int k=0;k<ln;k++){vec3 li=lightAt(k,P,N,L);un+=li;float nl=max(dot(N,L),.03);sl+=li/nl*min(ggx(N,H,L,al2),18.);}
  float vis=clamp(dot(A.rgb,vec3(1))/(dot(un,vec3(1))+1e-3),0.,1.);sp+=sl*F*vis;
  float rf=mix(1.,.5,ro);c=df+sp+B.rgb*F*rf*(ro<.62?1.:.5)*mix(1.,a.a,.6)+e.rgb;
  // Знаки на землі: попередження про удар, коло маяка, хвилі
  if(N.y>.35)for(int k=0;k<zn;k++){vec2 d=P.xz-zo[k].xy;float r=length(d),R=zo[k].z;if(r>R+1.6||abs(P.y-zk[k].w)>7.)continue;float an=atan(d.x,d.y),n=fbm(d*1.6+zk[k].z),cr=smoothstep(.06,.0,abs(fbm(d*.85+zk[k].z*3.)-.48)),t=zo[k].w,y=zk[k].x,m=0.;
   if(y<.5){float in_=smoothstep(R,R-.2,r);m=smoothstep(.22,.0,abs(r-R+n*.12))*1.6+in_*cr*(.25+2.2*t)+in_*smoothstep(.28,0.,abs(r-R*t))*.6;c+=vec3(1.9,.22,.06)*m*(.55+n)*(.5+t);}
   else if(y<1.5){float ar=(an+3.1416)/6.2832;m=smoothstep(.14,.0,abs(r-R))+.5*smoothstep(.07,0.,abs(r-R+.55))+smoothstep(.09,0.,abs(abs(r-R+.28)-.13))*step(.55,h1(vec2(floor(ar*96.),3.)));c+=(ar<t?vec3(2.3,1.15,.35):vec3(.16,.26,.42))*m*(.5+n);}
   else{m=smoothstep(1.1,0.,abs(r-R));c+=vec3(2.1,.55,.13)*m*m*(.4+n*1.6);}}
 }
 // Туман: висотний, з місячними променями та ореолами вогнів
 float hy=V.y*D,k0=exp(-max(eye.y-4.,0.)*.055),od=fogK*D*k0*(abs(hy)>.01?(1.-exp(-hy*.055))/(hy*.055):1.);if(z>=1.)od*=.55;float tr=exp(-max(od,0.));float mu=dot(V,moonD),ph=.25+1.5*pow(max(mu,0.),6.);
 vec3 fog=fogC+moonC*ph*B.a*.2;for(int k=0;k<ln;k++){vec3 l=lp[k].xyz-eye;float b=dot(l,V),h=sqrt(max(dot(l,l)-b*b,.12));c+=lc[k]*(atan((D-b)/h)+atan(b/h))/h*.0016*tr;}
 col=ok(vec4(clamp(c*tr+fog*(1.-tr),vec3(0.),vec3(60.)),1.));}`;

const VS_Q = `in vec3 position;out vec2 uv;void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
const FS_TAA = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D c0,hist;uniform highp sampler2D tD;uniform sampler2D t2;uniform mat4 ivp,pvp;uniform vec2 res;uniform float reset;
vec3 y(vec3 c){c=c/(1.+max(c.r,max(c.g,c.b)));return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,c.g-.5*(c.r+c.b));}vec3 iy(vec3 v){float g=v.x+v.z*.5,t=v.x-v.z*.5;vec3 c=vec3(t+v.y*.5,g,t-v.y*.5);return c/max(1.-max(c.r,max(c.g,c.b)),.002);}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec3 c=y(texelFetch(c0,p,0).rgb),m=vec3(0),mm=vec3(0);float zz=1.;ivec2 bp=p;for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){ivec2 e=clamp(p+ivec2(i,j),ivec2(0),ivec2(res)-1);vec3 v=y(texelFetch(c0,e,0).rgb);m+=v;mm+=v*v;float d=texelFetch(tD,e,0).r;if(d<zz){zz=d;bp=e;}}m/=9.;vec3 s=sqrt(max(mm/9.-m*m,0.));
 vec4 q=ivp*vec4(uv*2.-1.,zz*2.-1.,1.);q=pvp*vec4(q.xyz/q.w,1.);vec2 u=q.xy/q.w*.5+.5;bool dy=texelFetch(t2,bp,0).a>=.5;float a=.09;if(dy)a=.35;if(reset>.5||any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1)))||q.w<0.)a=1.;
 vec4 hh=texture(hist,u);if(bad(hh)){hh=vec4(0);a=1.;}vec3 h=clamp(y(hh.rgb),m-s*1.15,m+s*1.15);o=ok(vec4(iy(mix(h,c,a)),1.));}`;
const FS_DOWN = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D c0;uniform float first;void main(){vec2 t=1./vec2(textureSize(c0,0));vec3 c=vec3(0);for(int i=0;i<4;i++)c+=texture(c0,uv+t*(vec2(i&1,i>>1)*2.-1.)).rgb;c=c*.25;if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.35,2.2,l);c=min(c,vec3(12.));}o=vec4(c,1.);}`;
const FS_UP = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D c0;void main(){vec2 t=1./vec2(textureSize(c0,0));vec3 c=texture(c0,uv).rgb*4.;c+=2.*(texture(c0,uv+vec2(t.x,0)).rgb+texture(c0,uv-vec2(t.x,0)).rgb+texture(c0,uv+vec2(0,t.y)).rgb+texture(c0,uv-vec2(0,t.y)).rgb);c+=texture(c0,uv+t).rgb+texture(c0,uv-t).rgb+texture(c0,uv+vec2(t.x,-t.y)).rgb+texture(c0,uv+vec2(-t.x,t.y)).rgb;o=vec4(c/16.,1.);}`;
const FS_OUT = `precision highp float;in vec2 uv;out vec4 o;uniform sampler2D c0,b0;uniform float expo,time,hurt;uniform vec2 res;
vec3 aces(vec3 x){x=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);}
void main(){vec2 t=1./res,d=uv-.5;vec3 c=texture(c0,uv).rgb,n=texture(c0,uv+vec2(t.x,0)).rgb+texture(c0,uv-vec2(t.x,0)).rgb+texture(c0,uv+vec2(0,t.y)).rgb+texture(c0,uv-vec2(0,t.y)).rgb;c=max(c+(c-n*.25)*.28,0.);c+=texture(b0,uv).rgb*.16;
 c*=expo*(1.-dot(d,d)*.95);c=aces(c);c=pow(c,vec3(1./2.2));float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,.93);c=mix(c,c*vec3(1.25,.55,.5),hurt*smoothstep(.25,.75,length(d)));vec3 p=fract(vec3(uv.xyx*res.xyx)*.1031+fract(time)*7.);p+=dot(p,p.yzx+33.33);c+=(fract((p.x+p.y)*p.z)-.5)*.022;o=vec4(c,1.);}`;

/* ---------- Частинки ---------- */
const VS_P = `precision highp float;in vec3 position;in vec4 a0,a1,a2;out vec2 q;out vec4 vc;out float ty,sd,vd;uniform mat4 viewMatrix,projectionMatrix;
void main(){vec4 v=viewMatrix*vec4(a0.xyz,1.);float r=a2.x;vec2 p=position.xy;q=p;ty=a2.y;sd=a2.z;vc=a1;if(ty>1.5&&ty<2.5){p.y=p.y*2.1+.95;v.xy+=p*a0.w;}else if(ty>2.5){vec3 up=mat3(viewMatrix)*vec3(0,1,0);p*=vec2(.1,1.);v.xyz+=vec3(p.x,0,0)*a0.w+up*(position.y+1.)*a0.w;}else{float c=cos(r),s=sin(r);v.xy+=mat2(c,s,-s,c)*p*a0.w;}vd=-v.z;gl_Position=projectionMatrix*v;}`;
const FS_P = `precision highp float;in vec2 q;in vec4 vc;in float ty,sd,vd;out vec4 o;uniform highp sampler2D tD;uniform vec2 res;uniform float time;uniform vec2 nf;
${G_NOISE}
void main(){float z=texture(tD,gl_FragCoord.xy/res).r;z=2.*nf.x*nf.y/(nf.y+nf.x-(z*2.-1.)*(nf.y-nf.x));float soft=clamp((z-vd)*(ty<.5?1.6:9.),0.,1.);if(soft<=0.)discard;float r=length(q);
 if(ty<.5){float n=fbm(q*1.7+sd*9.),a=smoothstep(1.,.15,r+(n-.5)*1.1)*vc.a*soft;o=vec4(vc.rgb*a,a);}
 else if(ty<1.5){float a=(exp(-r*r*7.)*.35+smoothstep(.22,.0,r)*2.)*soft*smoothstep(1.,.6,r);o=vec4(vc.rgb*a*vc.a,0.);}
 else if(ty<2.5){float y=q.y*.5+.5;vec2 p=vec2(q.x*(1.15+y*1.5),y);float n=fbm(vec2(p.x*2.2+sd*7.,y*2.4-time*2.6+sd*13.)),w=(1.-y)*(.75+.25*y);float b=smoothstep(0.,.45,w-abs(p.x+(n-.5)*y*1.3)*.62-n*.55*y);b*=smoothstep(0.,.12,y);o=vec4(mix(vec3(1.7,.28,.03),vec3(2.8,1.7,.7),b*b)*b*vc.rgb*vc.a*soft,b*.25);}
 else{float a=smoothstep(1.,0.,abs(q.x))*smoothstep(1.,-.8,q.y)*soft;o=vec4(vc.rgb*a*a*vc.a,0.);}}`;
const VS_R = `precision highp float;in vec3 position;uniform mat4 viewMatrix,projectionMatrix;uniform vec3 eye;uniform float time;out float a;void main(){float i=float(gl_InstanceID);vec3 h=fract(sin(vec3(i*12.98,i*78.23,i*37.71))*43758.5);vec3 b=vec3(26.,15.,26.),p=vec3(h.x*b.x+time*1.4,h.y*b.y-time*(15.+h.z*5.),h.z*b.z);p=mod(p-eye,b)-b*.5+eye;vec4 v=viewMatrix*vec4(p,1.);vec3 up=mat3(viewMatrix)*vec3(.09,1.,0);a=smoothstep(.6,2.5,-v.z)*smoothstep(13.,5.,-v.z);v.xyz+=up*position.y*.24+vec3(position.x*.0045*(1.+-v.z*.1),0,0);gl_Position=projectionMatrix*v;}`;
const FS_R = `precision highp float;in float a;out vec4 o;uniform vec3 moonC,amb;void main(){o=vec4((moonC*.13+amb*.5)*a,a*.05);}`;

/* ---------- BVH: поділ за SAH із 12 кошиками ---------- */
function buildBVH(P, meta) { // P: 9 чисел на трикутник; meta: матеріал, колір, затінення
  const n = P.length / 9, mn = new Float32Array(n * 3), mx = new Float32Array(n * 3), id = new Uint32Array(n), node = [], K = 12;
  for (let i = 0; i < n; i++) { id[i] = i; for (let a = 0; a < 3; a++) { const x = P[i * 9 + a], y = P[i * 9 + 3 + a], z = P[i * 9 + 6 + a]; mn[i * 3 + a] = Math.min(x, y, z); mx[i * 3 + a] = Math.max(x, y, z); } }
  const bounds = (s, e) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let k = s; k < e; k++) { const i = id[k] * 3; for (let a = 0; a < 3; a++) { if (mn[i + a] < b[a]) b[a] = mn[i + a]; if (mx[i + a] > b[a + 3]) b[a + 3] = mx[i + a]; } } return b; };
  const area = b => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; }, bb = new Float64Array(K * 6), bc = new Int32Array(K), ra = new Float64Array(K);
  const split = (s, e) => {
    let c0 = [1e9, 1e9, 1e9], c1 = [-1e9, -1e9, -1e9]; for (let k = s; k < e; k++) { const i = id[k] * 3; for (let a = 0; a < 3; a++) { const c = mn[i + a] + mx[i + a]; if (c < c0[a]) c0[a] = c; if (c > c1[a]) c1[a] = c; } }
    let best = 1e30, ax = -1, at = 0;
    for (let a = 0; a < 3; a++) {
      const w = c1[a] - c0[a]; if (w < 1e-6) continue; const f = K * .9999 / w; bc.fill(0); for (let q = 0; q < K; q++) for (let j = 0; j < 3; j++) { bb[q * 6 + j] = 1e9; bb[q * 6 + 3 + j] = -1e9; }
      for (let k = s; k < e; k++) { const i = id[k] * 3, q = ((mn[i + a] + mx[i + a] - c0[a]) * f) | 0, o = q * 6; bc[q]++; for (let j = 0; j < 3; j++) { if (mn[i + j] < bb[o + j]) bb[o + j] = mn[i + j]; if (mx[i + j] > bb[o + 3 + j]) bb[o + 3 + j] = mx[i + j]; } }
      let b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], c = 0; const grow = q => { for (let j = 0; j < 3; j++) { b[j] = Math.min(b[j], bb[q * 6 + j]); b[j + 3] = Math.max(b[j + 3], bb[q * 6 + 3 + j]); } c += bc[q]; };
      for (let q = K - 1; q > 0; q--) { grow(q); ra[q] = area(b) * c; } b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; c = 0; for (let q = 0; q < K - 1; q++) { grow(q); const cost = area(b) * c + ra[q + 1]; if (c && c < e - s && cost < best) { best = cost; ax = a; at = c0[a] + (q + 1) / f; } }
    }
    if (ax < 0) return (s + e) >> 1; let i = s, j = e - 1; while (i <= j) { const q = id[i] * 3 + ax; if (mn[q] + mx[q] < at) i++; else { const t = id[i]; id[i] = id[j]; id[j--] = t; } } return i > s && i < e ? i : (s + e) >> 1;
  };
  const rec = (s, e) => { if (e - s <= 4) return -(s * 8 + e - s); const me = node.length / 16; for (let i = 0; i < 16; i++) node.push(0); const m = split(s, e), a = bounds(s, m), b = bounds(m, e), l = rec(s, m), r = rec(m, e); [a[0], a[1], a[2], l, a[3], a[4], a[5], 0, b[0], b[1], b[2], r, b[3], b[4], b[5], 0].forEach((x, i) => node[me * 16 + i] = x); return me; };
  rec(0, n); const tx = (d, len) => { const h = Math.ceil(len / 4 / 2048), f = new Float32Array(2048 * h * 4); f.set(d); const t = new THREE.DataTexture(f, 2048, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const T = new Float32Array(n * 12); for (let k = 0; k < n; k++) { const i = id[k] * 9, o = k * 12; for (let a = 0; a < 3; a++) { T[o + a] = P[i + a]; T[o + 4 + a] = P[i + 3 + a] - P[i + a]; T[o + 8 + a] = P[i + 6 + a] - P[i + a]; } for (let a = 0; a < 3; a++) T[o + 3 + a * 4] = meta[id[k] * 3 + a]; }
  U.tNode.value = tx(node, node.length); U.tTri.value = tx(T, T.length); return { tris: n, nodes: node.length / 16 };
}

/* ---------- Конвеєр ---------- */
class Gfx {
  constructor(cv) {
    const r = this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false }); r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setClearColor(0, 0);
    const gl = r.getContext(); this.ok = r.capabilities.isWebGL2 && gl.getExtension('EXT_color_buffer_float') && gl.getParameter(gl.MAX_DRAW_BUFFERS) >= 4; gl.getExtension('OES_texture_float_linear');
    this.q = 1; this.k = 1; this.scene = new THREE.Scene(); this.fx = new THREE.Scene(); this.reset = 1; this.expo = { value: 2.3 }; this.hurt = { value: 0 }; this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4();
    this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); this.tri.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.tri); this.qc = new THREE.Camera(); this.particles(); this.programs();
  }
  mat(vs, fs, u, o = {}) { return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;' + vs, fragmentShader: G_PRE + fs, uniforms: u, depthTest: false, depthWrite: false, ...o }); }
  surface(def, own = {}) { return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS_G, fragmentShader: G_PRE + FS_G, defines: Object.fromEntries(def.map(d => [d, 1])), side: def.includes('GRASS') ? THREE.DoubleSide : THREE.FrontSide, uniforms: { tA: U.tA, tB: U.tB, tMap: U.tMap, wet: U.wet, time: U.time, eye: U.eye, dyn: { value: def.includes('SKIN') || def.includes('DYN') ? 1 : 0 }, flash: { value: V() }, dye: { value: V(1, 1, 1) }, ...own } }); }
  programs() {
    const s = ['ivp', 'eye', 'time', 'night', 'ecl', 'moonD', 'moonC', 'amb', 'fogC', 'lp', 'lc', 'ln', 'rtOn'].reduce((o, k) => (o[k] = U[k], o), {}), t = (...k) => Object.fromEntries(k.map(x => [x, nul()])), { mat } = this;
    this.RT = mat(VS_Q, FS_RT, { ...s, ...t('tD', 't0', 't1', 't2'), tA: U.tA, tMap: U.tMap, tNode: U.tNode, tTri: U.tTri, ca: U.ca, cb: U.cb, cg: U.cg, cr: U.cr, gn: U.gn, frame: U.frame, gi: { value: 1 }, hs: { value: 0 } });
    this.TP = mat(VS_Q, FS_TEMP, { ...t('tD', 't1', 't2', 'r0', 'r1', 'r2', 'h0', 'h1', 'h2', 'h3'), ivp: U.ivp, pvp: U.pvp, eye: U.eye, reset: { value: 1 } });
    this.AT = mat(VS_Q, FS_ATR, { ...t('r0', 'r1', 'r2', 't1', 'h3'), stp: { value: 1 } }); this.CO = mat(VS_Q, FS_COMP, { ...s, ...t('tD', 't0', 't1', 't2', 'r0', 'r1', 'r2', 'h3'), fogK: U.fogK, zo: U.zo, zk: U.zk, zn: U.zn });
    this.TA = mat(VS_Q, FS_TAA, { ...t('c0', 'hist', 'tD', 't2'), ivp: U.ivp, pvp: U.pvp, res: U.res, reset: { value: 1 } }); this.DN = mat(VS_Q, FS_DOWN, { ...t('c0'), first: { value: 0 } }); this.UP = mat(VS_Q, FS_UP, t('c0'), { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.OU = mat(VS_Q, FS_OUT, { ...t('c0', 'b0'), expo: this.expo, time: U.time, hurt: this.hurt, res: U.res });
  }
  particles() {
    const n = this.pn = 1400, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.pa = [0, 1, 2].map(i => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('a' + i, a); return a; });
    const blend = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }; this.pu = { tD: nul(), res: U.res, time: U.time, nf: { value: new THREE.Vector2() } };
    this.pm = new THREE.Mesh(g, this.mat(VS_P, FS_P, this.pu, blend)); this.pm.frustumCulled = false; this.fx.add(this.pm); this.pc = 0;
    const rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 0, 1, 0], 3)); rg.instanceCount = touch ? 500 : 1500; this.rain = new THREE.Mesh(rg, this.mat(VS_R, FS_R, { eye: U.eye, time: U.time, moonC: U.moonC, amb: U.amb }, { ...blend, side: THREE.DoubleSide })); this.rain.frustumCulled = false; this.fx.add(this.rain);
  }
  // Типи: 0 — дим, 1 — іскра, 2 — полум’я, 3 — стовп світла
  puff(type, x, y, z, size, r, g, b, a, rot = 0, seed = 0) { const i = this.pc; if (i >= this.pn) return; this.pc++; this.pa[0].array.set([x, y, z, size], i * 4); this.pa[1].array.set([r, g, b, a], i * 4); this.pa[2].array.set([rot, type, seed, 0], i * 4); }
  resize(w, h) {
    const Q = QUALITY[this.q], s = Math.min(Math.min(devicePixelRatio || 1, 2), Math.sqrt(Q.px / (w * h))) * this.k, W = this.W = Math.max(64, Math.round(w * s)), H = this.H = Math.max(64, Math.round(h * s)), rw = Math.round(W * Q.rt), rh = Math.round(H * Q.rt);
    this.r.setPixelRatio(1); this.r.setSize(W, H, false); (this.all || []).forEach(t => t.dispose()); const G = this.G = mrt(W, H, 3, { depthBuffer: true }); G.texture[0].type = THREE.UnsignedByteType; G.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.R = mrt(rw, rh, 3); this.H2 = [mrt(rw, rh, 4), mrt(rw, rh, 4)]; this.A2 = [mrt(rw, rh, 3), mrt(rw, rh, 3)]; this.C = tex2(W, H); this.T2 = [tex2(W, H), tex2(W, H)]; this.BL = [1, 2, 3, 4, 5].map(i => tex2(Math.max(2, W >> i), Math.max(2, H >> i))); this.all = [G, this.R, ...this.H2, ...this.A2, this.C, ...this.T2, ...this.BL]; U.res.value.set(W, H); U.rres.value.set(rw, rh); this.reset = 1;
  }
  pass(m, to, u) { for (const k in u) m.uniforms[k].value = u[k]; this.tri.material = m; this.r.setRenderTarget(to); this.r.render(this.qs, this.qc); }
  render(cam) {
    const { r, G } = this, Q = QUALITY[this.q], f = ++U.frame.value, e = cam.projectionMatrix.elements, hal = (i, b) => { let x = 0, k = 1 / b; while (i) { x += (i % b) * k; i = (i / b) | 0; k /= b; } return x; }, j = f % 8 + 1;
    cam.updateMatrixWorld(); cam.updateProjectionMatrix(); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.pvp.value.copy(this.reset ? this.vp : this.prev);
    const vpj = cam.projectionMatrix.clone(); e[8] += (hal(j, 2) - .5) * 2 / this.W; e[9] += (hal(j, 3) - .5) * 2 / this.H; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); U.ivp.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); U.eye.value.copy(cam.position);
    const D = G.depthTexture, [g0, g1, g2] = G.texture; r.setRenderTarget(G); r.clear(); r.render(this.scene, cam);
    const i = f & 1, H = this.H2[i], P = this.H2[1 - i]; this.pass(this.RT, this.R, { tD: D, t0: g0, t1: g1, t2: g2, gi: Q.gi, hs: Q.hs });
    this.pass(this.TP, H, { tD: D, t1: g1, t2: g2, r0: this.R.texture[0], r1: this.R.texture[1], r2: this.R.texture[2], h0: P.texture[0], h1: P.texture[1], h2: P.texture[2], h3: P.texture[3], reset: this.reset });
    let src = H; for (let k = 0; k < Q.it; k++) { const to = this.A2[k & 1]; this.pass(this.AT, to, { r0: src.texture[0], r1: src.texture[1], r2: src.texture[2], t1: g1, h3: H.texture[3], stp: 1 << k }); src = to; }
    this.pass(this.CO, this.C, { tD: D, t0: g0, t1: g1, t2: g2, r0: src.texture[0], r1: src.texture[1], r2: src.texture[2], h3: H.texture[3] });
    this.pu.tD.value = D; this.pu.nf.value.set(cam.near, cam.far); this.pm.geometry.instanceCount = this.pc; this.pm.visible = this.pc > 0; for (const a of this.pa) { a.clearUpdateRanges?.(); a.needsUpdate = true; } this.pc = 0; r.setRenderTarget(this.C); r.render(this.fx, cam);
    const O = this.T2[i]; this.pass(this.TA, O, { c0: this.C.texture, hist: this.T2[1 - i].texture, tD: D, t2: g2, reset: this.reset });
    this.BL.forEach((b, k) => this.pass(this.DN, b, { c0: k ? this.BL[k - 1].texture : O.texture, first: k ? 0 : 1 })); for (let k = this.BL.length - 1; k > 0; k--) this.pass(this.UP, this.BL[k - 1], { c0: this.BL[k].texture });
    this.pass(this.OU, null, { c0: O.texture, b0: this.BL[0].texture }); cam.projectionMatrix.copy(vpj); this.prev.copy(this.vp); this.reset = 0;
  }
}
async function loadTextures(onStep) {
  const N = touch ? 512 : 1024, A = new Uint8Array(N * N * 4 * LAYERS), Bt = new Uint8Array(N * N * 4 * LAYERS), cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < LAYERS; i++) for (const k of [0, 1]) { const im = new Image(); im.src = TEXTURES[i][k]; await im.decode(); c.drawImage(im, 0, 0, N, N); (k ? Bt : A).set(c.getImageData(0, 0, N, N).data, i * N * N * 4); if (k) await onStep((i + 1) / LAYERS); }
  for (const [u, d] of [[U.tA, A], [U.tB, Bt]]) { const t = new THREE.DataArrayTexture(d, N, N, LAYERS); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = touch ? 2 : 6; t.needsUpdate = true; u.value = t; } window.TEXTURES = null;
}
