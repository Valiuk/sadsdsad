"""Процедурні безшовні PBR-текстури: 12 матеріалів, колір + (нормаль XY, висота). Результат: assets/textures.js"""
import numpy as np, io, base64, os
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, map_coordinates
N=1024; R=np.random.default_rng(7); Y,X=np.mgrid[0:N,0:N]/N
def spec(beta=2.,ax=1.,ay=1.,lo=1,hi=512):
    fx=np.fft.fftfreq(N)*N*ax; fy=np.fft.fftfreq(N)*N*ay; f=np.hypot(*np.meshgrid(fx,fy)); f[0,0]=1
    a=f**(-beta/2); a[(f<lo)|(f>hi)]=0; a[0,0]=0
    n=np.fft.ifft2(np.fft.fft2(R.normal(size=(N,N)))*a).real; n=(n-n.mean())/n.std(); return n
u=lambda n,k=2.2: np.clip(n/(2*k)+.5,0,1)
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def worley(n,jit=1.,warp=.0,seed=0,sy=1.):
    r=np.random.default_rng(seed); g=int(n**.5); gy,gx=np.mgrid[0:g,0:g]; p=np.c_[((gx+.5+(gy%2)*.5*(jit<1)+(r.random((g,g))-.5)*jit)/g).ravel()%1,((gy+.5+(r.random((g,g))-.5)*jit)/g).ravel()%1]
    P=np.concatenate([p+[i,j] for i in(-1,0,1) for j in(-1,0,1)]); w1,w2=(spec(2.6),spec(2.6)) if warp else (0,0)
    q=np.c_[(X+warp*w1).ravel(),(Y+warp*w2).ravel()]; d,i=cKDTree(P).query(q,k=2); return (d[:,0]*g).reshape(N,N),(d[:,1]*g).reshape(N,N),(i[:,0]%len(p)).reshape(N,N)
def mix(a,b,t): return a+(b-a)*t[...,None]
C=lambda *c: np.array(c,float)/255*np.ones((N,N,1))
def pack(col,h,s):
    h=np.clip(h,0,1); dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s; l=np.sqrt(dx*dx+dy*dy+1)
    ao=np.clip(1+(h-gaussian_filter(h,14,mode='wrap'))*2.2,.45,1.12); col=np.clip(col*ao[...,None],0,1)
    return col,np.dstack([-dx/l*.5+.5,-dy/l*.5+.5,h])
T={}
fine=gaussian_filter(u(spec(1.3)),.8,mode='wrap')*1.15-.075; mid=u(spec(2.2)); big=u(spec(3.2)); grime=ss(.45,.75,mid)
# 0 бруківка
a,b,i=worley(81,.75,.008,1); e=b-a; r=R.random(200)[i]; h=ss(.03,.3,e)*(.62+.25*r)+.1*mid+.06*fine; c=mix(C(74,72,70),C(112,106,98),r); c=mix(c,C(46,42,36),1-ss(.03,.16,e)); c=mix(c,C(52,58,38),ss(.62,.8,big)*.6); T['flag']=pack(c*(.7+.5*fine[...,None]),h,34)
# 1 мурування
rows=8; ry=Y*rows; k=np.floor(ry).astype(int); off=np.array([.0,.45,.2,.7,.1,.55,.3,.8])[k%8]; w=np.array([4,3,4,5,3,4,5,3])[k%8]; rx=((X+off)%1)*w; fx,fy=rx%1,ry%1
wx=.004*spec(2.4); ex=np.minimum(fx,1-fx)/w*rows*1.; ey=np.minimum(fy,1-fy); e=np.minimum(ex,ey)+wx*4; r=R.random((8,8))[k%8,np.floor(rx).astype(int)%8]; h=ss(.01,.1,e)*(.6+.2*r)+.14*mid+.1*fine-.25*ss(.68,.8,u(spec(1.8)))
c=mix(C(92,88,82),C(128,120,108),r); c=mix(c,C(44,40,36),1-ss(.01,.06,e)); c=mix(c,C(48,50,40),ss(.5,.78,big)*.65); T['masonry']=pack(c*(.62+.6*fine[...,None])*(.8+.35*mid[...,None]),h,34)
# 2 скеля
q=u(spec(2.3)); rid=1-np.abs(q*2-1); a,b,i=worley(36,1,.03,3); h=.45*q+.3*rid**3+.25*ss(0,.25,b-a)*.6+.1*fine; T['rock']=pack(mix(C(58,56,56),C(104,98,92),q)*(.6+.65*fine[...,None]),h,42)
# 3 багно
a,b,i=worley(900,1,.004,4); peb=ss(.42,.2,a)*(R.random(1000)[i]>.72); h=.55*mid+.18*fine+.35*peb*np.sqrt(np.clip(1-(a/.42)**2,0,1)); c=mix(C(44,34,26),C(74,59,44),mid); c=mix(c,C(96,90,82),peb); T['mud']=pack(c*(.7+.5*fine[...,None]),h,30)
# 4 суха трава й мох
s1=np.maximum(spec(1.6,ax=.25,ay=2.),spec(1.6,ax=2.,ay=.25)); s2=np.maximum(spec(1.5,ax=.6,ay=1.6),s1*.8); f=u(s2,2.6); h=f*.8+.2*mid; c=mix(C(34,34,20),C(110,100,62),f**1.6); c=mix(c,C(48,58,28),ss(.5,.72,big)*.7); T['grass']=pack(c,h,26)
# 5 кора
q=spec(2.1,ax=1.,ay=5.); rid=1-np.abs(np.clip(q/2,-1,1)); h=.7*(1-rid**2.5)+.2*fine+.1*mid; T['bark']=pack(mix(C(34,28,24),C(92,80,68),h),h,40)
# 6 залізо
rust=ss(.48,.68,u(spec(2.)+.5*spec(1.2))); sc=np.clip(1-np.abs(spec(1.2,ax=.2,ay=5))*2.2,0,1)*.5+np.clip(1-np.abs(spec(1.2,ax=4,ay=.3))*3,0,1)*.4; dent=u(spec(3.,hi=30)); h=.6*dent+.12*fine*rust+.1*rust-.05*sc+.2; c=mix(C(92,92,96),C(128,128,130),sc); c=mix(c,C(74,44,28),rust*.8); T['iron']=pack(c*(.75+.35*mid[...,None]),h,16)
# 7 тканина
wv=np.sin(X*2*np.pi*128)*np.sin(Y*2*np.pi*128); fold=u(spec(3.4,hi=12)); h=.5*fold+.16*(wv*.5+.5)+.15*fine+.1; c=mix(C(120,116,112),C(176,170,162),fold); c=mix(c,C(64,56,50),grime*.6); T['cloth']=pack(c*(.75+.35*fine[...,None])*(.92+.1*wv[...,None]),h,18)
# 8 мертва шкіра
a,b,i=worley(1600,1,.006,5); vein=np.clip(1-np.abs(spec(2.4))*7,0,1); h=.5*mid+.18*ss(0,.3,b-a)+.2*vein+.12*fine; c=mix(C(122,110,98),C(160,146,128),mid); c=mix(c,C(82,56,60),vein*.55); c=mix(c,C(76,36,32),ss(.66,.82,u(spec(2.6)))*.7); T['skin']=pack(c*(.8+.3*fine[...,None]),h,24)
# 9 кістка
cr=np.clip(1-np.abs(spec(2.,ax=1.,ay=2.4))*9,0,1); h=.5*mid+.15*fine-.3*cr+.3; c=mix(C(176,160,130),C(206,194,166),mid); c=mix(c,C(70,54,38),np.clip(cr*.8+grime*.45,0,1)); T['bone']=pack(c,h,22)
# 10 шкіряне спорядження
a,b,i=worley(2500,1,.004,6); h=.4*mid+.28*ss(0,.4,b-a)+.12*fine; c=mix(C(62,42,30),C(104,74,50),mid); c=mix(c,C(134,104,76),ss(.68,.85,u(spec(1.7)))*.5); T['leather']=pack(c*(.75+.4*fine[...,None]),h,20)
# 11 латунь
h=.6*dent+.14*fine+.1; c=mix(C(150,112,58),C(196,156,92),mid); c=mix(c,C(54,58,44),ss(.5,.75,u(spec(2.1)))*.75); T['brass']=pack(c,h,14)
if os.environ.get('UNITY'): # текстури для HDRP: колір, нормаль, маска (метал, AO, деталь, гладкість)
    RO=[.62,.78,.72,.62,.92,.85,.44,.95,.55,.55,.55,.36]; o=os.environ['UNITY']; sv=lambda n,a,q:Image.fromarray((np.clip(a,0,1)[::-1]*255+.5).astype('uint8')).save(f'{o}/{n}.jpg',quality=q,subsampling=0)
    for i,(k,(c,n)) in enumerate(T.items()):
        h=n[...,2]; xy=n[...,:2]*2-1; z=np.sqrt(np.clip(1-(xy**2).sum(2),0,1)); ro=RO[i]+(.5-h)*.4; me=np.zeros_like(h)
        if k=='iron': me=ss(.42,.52,(c[...,2]/(c.sum(2)+.001))*1.45); ro+=.32*(1-me); me*=.9
        if k=='brass': me+=.92
        ro=ro*(1-.3*ss(.75,.3,h)*(k not in('cloth','skin','bone'))) # волога в заглибинах
        sv(k+'_c',c,93); sv(k+'_n',np.dstack([n[...,0],n[...,1],z*.5+.5]),94); sv(k+'_m',np.dstack([me,ss(.0,.55,h)*.6+.4,h*0+.5]),92); Image.fromarray((np.dstack([me,ss(.0,.55,h)*.6+.4,h*0+.5,np.clip(1-ro,.03,.95)])[::-1].clip(0,1)*255).astype('uint8'),'RGBA').save(f'{o}/{k}_m.png'); os.remove(f'{o}/{k}_m.jpg'); np.save(f'{os.environ["TMPH"]}/{k}_h.npy',h.astype('f4'))
    raise SystemExit
def enc(a,q): f=io.BytesIO(); Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).save(f,'WEBP',quality=q,method=6); return 'data:image/webp;base64,'+base64.b64encode(f.getvalue()).decode()
here=os.path.dirname(os.path.abspath(__file__)); import json,sys
json.dump([[enc(c,50),enc(n,40)] for c,n in T.values()],open(here+'/../assets/textures.js','w')); s=open(here+'/../assets/textures.js').read(); open(here+'/../assets/textures.js','w').write('window.TEXTURES='+s+';')
print({k:[int(v[0].mean()*255)] for k,v in T.items()},len(s)//1024,'KB')
if len(sys.argv)>1: Image.fromarray((np.clip(np.vstack([np.hstack([v[0][::3,::3] for v in list(T.values())[j:j+6]]) for j in(0,6)]),0,1)*255).astype('uint8')).save(sys.argv[1])
