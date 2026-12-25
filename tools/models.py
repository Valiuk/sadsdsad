"""Моделі «ліпляться» з полів відстаней (SDF), перетворюються на сітки, спрощуються й отримують кістки. Результат: assets/models.js"""
import numpy as np, os, json, base64, sys
from multiprocessing import Pool
from skimage.measure import marching_cubes
import fast_simplification
FLAG,MASON,ROCK,MUD,GRASS,BARK,IRON,CLOTH,SKIN,BONE,LEATHER,BRASS,GLOW=range(13)
f4=np.float32; A=lambda *v:np.array(v,f4)
def hsh(i,j,k,s): n=(i*374761393+j*668265263+k*2147483647%1000003*1274126177+s*144269)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffff).astype(f4)/65535
def noise(p,s=0):
    q=np.floor(p); f=(p-q).astype(f4); f=f*f*(3-2*f); i,j,k=(q.astype(np.int64)).T; r=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1): r=r+hsh(i+a,j+b,k+c,s)*(f[:,0] if a else 1-f[:,0])*(f[:,1] if b else 1-f[:,1])*(f[:,2] if c else 1-f[:,2])
    return r*2-1
def fbm(p,o=4,s=0): return sum(noise(p*2**i,s+i)*.5**i for i in range(o))/1.6
def rot(x=0,y=0,z=0):
    cx,sx,cy,sy,cz,sz=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z)
    return (np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])@np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])).astype(f4)
L=lambda p:np.sqrt((p*p).sum(1))
def loc(P,c,r): p=P-A(*c); return p@rot(*r) if any(r) else p
def ell(c,r,ro=(0,0,0)): R_=A(*r); return lambda P:(lambda p:(lambda k0,k1:k0*(k0-1)/np.maximum(k1,1e-6))(L(p/R_),L(p/(R_*R_))))(loc(P,c,ro))
def cap(a,b,r1,r2=None):
    a,b=A(*a),A(*b); r2=r1 if r2 is None else r2; d=b-a; dd=d@d
    def f(P): t=np.clip(((P-a)@d)/dd,0,1); return L(P-a-t[:,None]*d)-(r1+(r2-r1)*t)
    return f
def box(c,h,ro=(0,0,0),r=.01): H=A(*h)-r; return lambda P:(lambda q:L(np.maximum(q,0))+np.minimum(q.max(1),0)-r)(np.abs(loc(P,c,ro))-H)
def cyl(c,rad,h,ro=(0,0,0),r2=None,n=0):
    r2=rad if r2 is None else r2
    def f(P):
        p=loc(P,c,ro); t=np.clip(p[:,1]/(2*h)+.5,0,1); R_=rad+(r2-rad)*t; q=np.hypot(p[:,0],p[:,2])
        if n: a=np.arctan2(p[:,2],p[:,0]); s=2*np.pi/n; q=q*np.cos((a+s/2)%s-s/2)
        x,y=q-R_,np.abs(p[:,1])-h; return np.minimum(np.maximum(x,y),0)+np.hypot(np.maximum(x,0),np.maximum(y,0))
    return f
def tor(c,R0,r,ro=(0,0,0),sq=(1,1)): return lambda P:(lambda p:np.hypot(np.hypot(p[:,0]/sq[0],p[:,2]/sq[1])-R0,p[:,1])-r)(loc(P,c,ro))
def curve(pts,r1,r2):
    seg=[cap(pts[i],pts[i+1],r1+(r2-r1)*i/(len(pts)-1),r1+(r2-r1)*(i+1)/(len(pts)-1)) for i in range(len(pts)-1)]
    return lambda P:np.min([s(P) for s in seg],0)
def robe(y0,y1,r0,r1,z=0,folds=9,amp=.12,thick=.03,sx=1.,sz=.8,open_=0,tatter=.12,seed=0,bow=1.3):
    """Конічна тканина зі складками та рваним краєм: y0 — низ, y1 — верх"""
    def f(P):
        x,y,zz=P[:,0]/sx,P[:,1],(P[:,2]-z)/sz; t=np.clip((y1-y)/(y1-y0),0,1); a=np.arctan2(x,zz); q=np.stack([np.sin(a)*2,np.cos(a)*2,y*0+seed],1)
        R_=r1+(r0-r1)*t**bow; R_=R_*(1+amp*t*(np.sin(a*folds+noise(q*1.3,seed)*3+t*1.5)*.6+.55*noise(q*3+np.stack([0*a,0*a,y*1.5],1),seed+3))); d=np.abs(np.hypot(x,zz)-R_)*.75*min(sx,sz)-thick
        low=y0+tatter*(noise(q*4,seed+9)+.6*np.abs(noise(q*11,seed+5))); d=np.maximum(d,np.maximum(low-y,y-y1)*.8)
        return np.maximum(d,(np.cos(a)-np.cos(open_))*.25) if open_ else d
    return f
def smin(a,b,k): 
    if k<=0: return np.minimum(a,b)
    h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
DETAIL=float(os.environ.get('DETAIL',1)) # для Unity сітки густіші
class M:
    def __init__(s,lo,hi,vox,tris,disp=(.0,8),bones=None,sigma=.035,rough=None): s.lo,s.hi,s.vox,s.tris,s.disp,s.bones,s.sigma=lo,hi,vox*DETAIL**-.4,int(tris*DETAIL),disp,bones or {},sigma; s.P=[]
    def add(s,f,mat,tint=(1,1,1),k=.02,bone=None,op=1,d=None): s.P.append((f,mat,tint,k,bone,op,d)); return s
    def both(s,g,*a,bone=None,**kw):
        for x in(-1,1): s.add(g(x),*a,bone=bone and bone+('L' if x<0 else 'R'),**kw)
        return s
    def ev(s,P,full=False):
        d=np.full(len(P),9.,f4); al=[]; n=fbm(P*s.disp[1],4,11)*s.disp[0] if s.disp[0] else 0
        for f,mat,tint,k,bone,op,dd in s.P:
            v=f(P).astype(f4); v=v-n*(1 if dd is None else dd); al.append(v if op>0 else np.full(len(P),9.,f4)); d=smin(d,v,k) if op>0 else -smin(-d,v,k)
        return (d,al) if full else d
    def build(s):
        lo,hi=A(*s.lo),A(*s.hi); n=np.ceil((hi-lo)/s.vox).astype(int)+1; ax=[lo[i]+np.arange(n[i])*s.vox for i in range(3)]; G=np.empty(n,f4)
        for x0 in range(0,n[0],12): g=np.stack(np.meshgrid(ax[0][x0:x0+12],ax[1],ax[2],indexing='ij'),-1).reshape(-1,3).astype(f4); G[x0:x0+12]=s.ev(g).reshape(-1,n[1],n[2])
        G=np.pad(G,1,constant_values=1); v,t,_,_=marching_cubes(G,0,spacing=(s.vox,)*3); v=(v+lo-s.vox).astype(f4); t=t[:,::-1].astype(np.int32)
        if len(t)>s.tris: v,t=fast_simplification.simplify(v,t,target_count=s.tris,agg=4)
        v=v.astype(f4); e=s.vox*.7; nr=np.stack([s.ev(v+A(*o)*e)-s.ev(v-A(*o)*e) for o in np.eye(3)],1); nr/=np.maximum(L(nr)[:,None],1e-6)
        fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); 
        if (fn*nr[t[:,0]]).sum()<0: t=t[:,::-1]; fn=-fn
        ln=np.maximum(L(fn),1e-9); t=t[ln>1e-7]
        ao=np.ones(len(v),f4); H=(hi-lo).max()
        for q in(.02,.05,.12): h=q*max(1.6,H*.4); ao-=np.clip(h-s.ev(v+nr*h),0,h)/h*.3
        _,al=s.ev(v,True); al=np.abs(np.array(al)); w=al.argmin(0); mat=np.array([p[1] for p in s.P])[w]; tint=np.array([p[2] for p in s.P],f4)[w]
        out=dict(v=v,n=nr,t=t,m=mat,c=np.clip(tint,0,1.99)/2,ao=np.clip(ao,.15,1))
        if s.bones:
            nm=list(s.bones); D=np.full((len(nm),len(v)),9.,f4)
            for p,a in zip(s.P,al):
                b=p[4] or nm[0]
                if isinstance(b,tuple): # ланцюжок: (назви, рівні y)
                    ys=np.array(b[1]); x=np.clip(np.interp(-v[:,1],-ys,np.arange(len(ys))),0,len(ys)-1)
                    for i,q in enumerate(b[0]): D[nm.index(q)]=np.minimum(D[nm.index(q)],a+np.maximum(0,np.abs(x-i)-.15)*.09)
                elif p[5]>0: D[nm.index(b)]=np.minimum(D[nm.index(b)],a)
            W=np.exp(-(D-D.min(0))/s.sigma); ix=np.argsort(-W,0)[:4]; ww=np.take_along_axis(W,ix,0) if len(nm)>=4 else np.pad(np.take_along_axis(W,ix,0),((0,4-len(ix)),(0,0))); ix=np.pad(ix,((0,4-len(ix)),(0,0))); ww/=ww.sum(0); out.update(bi=ix.T,bw=ww.T)
        return out
LIB={}
def reg(f): LIB[f.__name__]=f; return f
mir=lambda f:(f(-1),f(1))
# ---------- Тіло ----------
def body(m,b,g=1.,mat=SKIN,tint=(1,1,1),hands=True,feet=True,legs=True,claw=0.,k=.05):
    """b — суглоби (x для правого боку), g — товщина м’язів"""
    hip,kn,an,sh,el,wr=[A(*b[q]) for q in('hip','knee','ankle','sh','elbow','wrist')]; py=hip[1]; sy=sh[1]; z=b.get('hunch',0)
    m.add(ell((0,py+.05,0),(.15*g,.12,.11*g)),mat,tint,k,'root').add(cap((0,py+.05,0),(0,sy-.2,z*.6),.085*g,.1*g),mat,tint,k,'torso').add(ell((0,sy-.14,z*.8+.01),(.17*g,.21,.13*g)),mat,tint,k,'torso')
    for i in range(5): m.add(tor((0,sy-.27+i*.05,z*.8+.01),.142*g+.012*i*(i<3),.011,(.25,0,0),(1.05,.82)),mat,tint,.03,'torso')
    for x in(-1,1):
        s='L' if x<0 else 'R'; q=lambda p,dx=0,dy=0,dz=0:(x*(p[0]+dx),p[1]+dy,p[2]+dz)
        m.add(ell(q(sh,.0,-.02),(.075*g,.085*g,.075*g)),mat,tint,k,'up'+s).add(cap(q(sh),q(el),.052*g,.038*g),mat,tint,k,'up'+s).add(ell(q((sh+el)/2,0,.02,.018),(.045*g,.1,.047*g)),mat,tint,.03,'up'+s).add(cap(q(el),q(wr),.042*g,.026*g),mat,tint,.03,'lo'+s).add(ell(q(el*.75+wr*.25),(.043*g,.09,.045*g)),mat,tint,.03,'lo'+s)
        m.add(cap((x*.03,sy-.02,z),q(sh,-.03),.05*g,.055*g),mat,tint,k,'torso')
        if hands:
            m.add(box(q(wr,0,-.05,.0),(.018,.045,.036),r=.014),mat,tint,.025,'lo'+s)
            for i in range(4): z0=-.03+i*.02; a=q(wr,0,-.09,z0); c=q(wr,.006,-.135-.01*(i in(1,2))-claw*.05,z0*1.15+.008); e=q(wr,-.02,-.17-claw*.16,z0*1.2+.02+claw*.05); m.add(cap(a,c,.0095),mat,tint,.012,'lo'+s).add(cap(c,e,.009,.0035 if claw else .007),BONE if claw else mat,(.5,.45,.4) if claw else tint,.006,'lo'+s)
            m.add(cap(q(wr,-.01,-.03,.03),q(wr,-.03,-.09,.065),.011,.008),mat,tint,.015,'lo'+s)
        if legs: m.add(cap(q(hip),q(kn),.08*g,.052*g),mat,tint,k,'th'+s).add(cap(q(kn),q(an),.05*g,.033*g),mat,tint,.03,'sh'+s).add(ell(q(kn*.7+an*.3,0,0,-.03),(.045*g,.11,.05*g)),mat,tint,.03,'sh'+s)
        if legs and feet: m.add(cap(q(an,0,-.03,-.02),q(an,.01,-an[1]+.03,.14),.035,.026),mat,tint,.03,'sh'+s)
def skull(m,y,z,s=1.,tint=(1,1,1),mat=BONE,jaw=.0,bone='head',teeth=True):
    q=lambda x,a,b:(x*s,y+a*s,z+b*s)
    m.add(ell(q(0,.08,0),(.078*s,.09*s,.1*s)),mat,tint,.02,bone).add(ell(q(0,.0,.055),(.05*s,.06*s,.05*s)),mat,tint,.03,bone)
    for x in(-1,1): m.add(ell(q(x*.045,.015,.055),(.022*s,.015*s,.03*s)),mat,tint,.02,bone).add(cap(q(x*.055,.075,.085),q(x*.008,.068,.105),.013*s),mat,tint,.015,bone).add(cap(q(x*.055,-.03-jaw*.3,.0),q(x*.018,-.085-jaw,.075),.014*s),mat,tint,.02,bone)
    m.add(cap(q(-.02,-.085-jaw,.078),q(.02,-.085-jaw,.078),.014*s),mat,tint,.02,bone)
    for x in(-1,1): m.add(ell(q(x*.031,.045,.105),(.021*s,.019*s,.032*s)),mat,tint,.01,bone,-1)
    m.add(ell(q(0,.01,.115),(.01*s,.017*s,.025*s)),mat,tint,.008,bone,-1)
    if teeth:
        for i in range(-3,4): m.add(cap(q(i*.011,-.032,.096-abs(i)*.005),q(i*.011,-.055,.098-abs(i)*.005),.0055*s,.003*s),BONE,(1.1,1.05,.9),.003,bone).add(cap(q(i*.0105,-.075-jaw,.088-abs(i)*.004),q(i*.0105,-.052-jaw,.09-abs(i)*.004),.005*s,.003*s),BONE,(1,.95,.8),.003,bone)
def eyes(m,y,z,dx,r,c,bone='head'): m.both(lambda x:ell((x*dx,y,z),(r,r*.7,r)),GLOW,c,k=0,d=0); m.P[-2]=m.P[-2][:4]+(bone,)+m.P[-2][5:]; m.P[-1]=m.P[-1][:4]+(bone,)+m.P[-1][5:]
def bones(b,extra=(),legs=True):
    o={'root':(None,(0,b['hip'][1],0)),'torso':('root',(0,b['hip'][1]+.05,0)),'head':('torso',b['neck'])}
    for s,x in(('L',-1),('R',1)):
        for n,j,p in(('up','sh','torso'),('lo','elbow','torso'),('th','hip','root'),('sh','knee','root')):
            if legs or n in('up','lo'): v=b[j]; o[n+s]=(p,(x*v[0],v[1],v[2]))
    o.update(extra); return o
HB=dict(hip=(.1,.95,0),knee=(.11,.5,.01),ankle=(.11,.09,0),sh=(.21,1.47,0),elbow=(.22,1.17,0),wrist=(.22,.89,0),neck=(0,1.55,0))
def band(m,x,a,b,r,mat,tint,bone,n=3):
    for i in range(n): t=(i+.5)/n; c=[a[j]+(b[j]-a[j])*t for j in range(3)]; m.add(tor((x*c[0],c[1],c[2]),r,.012),mat,tint,.008,bone)
@reg
def hero():
    b=HB; ex={'cape1':('torso',(0,1.5,-.12)),'cape2':('cape1',(0,1.05,-.2)),'cape3':('cape2',(0,.6,-.26)),'wpn':('torso',(0,1.2,.3))}
    m=M((-.62,-.02,-.62),(.62,2.12,1.62),.0125,17000,(.006,14),bones(b,ex),.03); dk=(.34,.33,.36); st=(.62,.62,.66)
    body(m,b,1.05,LEATHER,(.6,.55,.5))
    m.add(ell((0,1.3,.02),(.2,.24,.16)),IRON,st,.02,'torso').add(cap((0,1.5,.16),(0,1.1,.185),.012),IRON,st,.03,'torso')
    for i in range(4): m.add(tor((0,1.12-i*.045,.0),.165+.012*i,.02,(0,0,0),(1.05,.85)),IRON,(.5,.5,.54),.008,'torso')
    m.add(tor((0,.985,0),.175,.026,(0,0,0),(1.05,.85)),LEATHER,(.8,.7,.6),.01,'root').add(box((0,.985,.155),(.035,.035,.015)),BRASS,k=.005,bone='root')
    m.add(robe(.38,1.02,.36,.17,0,11,.13,.014,1,.8,0,.1,2),CLOTH,(.32,.27,.25),.01,(('root','thL'),(1.,.4)))
    m.P[-1]=m.P[-1][:4]+('root',)+m.P[-1][5:]
    for x in(-1,1):
        s='L' if x<0 else 'R'
        for i in range(3): m.add(ell((x*(.245+.018*i),1.5-.05*i,0),(.105-.008*i,.06,.115-.008*i),(0,0,-x*.45)),IRON,st if i else (.75,.72,.68),.004,'up'+s)
        m.add(cyl((x*.22,1.02,0),.052,.1,r2=.066),IRON,st,.008,'lo'+s).add(ell((x*.225,1.17,-.02),(.06,.05,.06)),IRON,st,.008,'lo'+s)
        m.add(cyl((x*.11,.3,.005),.058,.17,r2=.074),IRON,(.5,.5,.54),.01,'sh'+s).add(ell((x*.11,.51,.045),(.062,.07,.05)),IRON,st,.008,'sh'+s).add(ell((x*.12,.05,.07),(.056,.05,.145)),IRON,(.45,.45,.5),.02,'sh'+s)
        m.add(box((x*.2,.93,.08),(.05,.065,.04)),LEATHER,(.75,.6,.5),.01,'root')
    # Голова: каптур і ґратчаста маска з жаром усередині
    m.add(ell((0,1.7,.0),(.09,.13,.1)),IRON,(.18,.17,.17),.02,'head').add(ell((0,1.7,.055),(.06,.085,.055)),GLOW,(1.99,.75,.2),0,'head',d=0)
    for i in range(-3,4): m.add(cap((i*.021,1.6,.106-abs(i)*.007),(i*.021,1.8,.1-abs(i)*.007),.0068),IRON,(.7,.66,.62),0,'head',d=0)
    for y in(1.61,1.7,1.79): m.add(tor((0,y,.012),.092,.009,(0,0,0),(.86,1.02)),BRASS,(.7,.65,.6),.004,'head',d=0)
    m.add(lambda P:np.maximum(np.abs(ell((0,1.72,-.015),(.142,.205,.165))(P))-.013,(P[:,2]-.075-.03*np.abs(P[:,1]-1.7))),CLOTH,(.3,.26,.25),.02,'head').add(ell((0,1.86,-.12),(.06,.05,.12),(-.5,0,0)),CLOTH,(.3,.26,.25),.06,'head')
    m.add(robe(1.33,1.6,.3,.12,-.01,8,.12,.016,1,.8,0,.05,4,.8),CLOTH,(.32,.27,.26),.03,'torso')
    def cape(P): x,y,z=P.T; t=np.clip((1.52-y)/1.35,0,1); w=.2+.24*t; q=np.stack([x*3,y*.8,0*x],1); z0=-.17-.17*t+(x/w)**2*(.1+.04*t)+.045*(.3+t)*np.sin(x*26+noise(q,3)*3)+.03*noise(q*2,8); low=.14+.09*noise(q*4,2)+.1*np.abs(noise(q*9,6)); return np.maximum(np.abs(z-z0)*.6-.013,np.maximum(np.abs(x)-w-.03*noise(q*3+5,1),np.maximum(low-y,y-1.54))*.8)
    m.add(cape,CLOTH,(.26,.21,.21),.012,(('torso','cape1','cape2','cape3'),(1.52,1.2,.75,.3)),d=.4)
    # Посох-ліхтар уздовж +Z
    m.add(cap((0,1.2,-.5),(0,1.2,1.02),.017,.02),BARK,(.7,.55,.45),0,'wpn').add(cyl((0,1.2,-.5),.026,.05,(np.pi/2,0,0)),IRON,k=0,bone='wpn')
    for z in(.95,.6,.02): m.add(tor((0,1.2,z),.022,.009,(np.pi/2,0,0)),BRASS,k=0,bone='wpn')
    m.add(cyl((0,1.2,1.08),.075,.018,(np.pi/2,0,0)),BRASS,k=.004,bone='wpn').add(cyl((0,1.2,1.36),.08,.016,(np.pi/2,0,0)),BRASS,k=.004,bone='wpn').add(cyl((0,1.2,1.44),.012,.07,(np.pi/2,0,0),.07),IRON,(.6,.6,.6),.004,'wpn').add(ell((0,1.2,1.22),(.05,.05,.1)),GLOW,(1.99,1.1,.42),0,'wpn',d=0)
    for i in range(6): a=i*np.pi/3; m.add(cap((np.sin(a)*.074,1.2+np.cos(a)*.074,1.08),(np.sin(a)*.074,1.2+np.cos(a)*.074,1.36),.0075),IRON,(.7,.68,.66),0,'wpn',d=0)
    return m
@reg
def ghoul(): # Гнилець
    b=dict(hip=(.1,.86,-.06),knee=(.13,.47,.06),ankle=(.12,.09,-.04),sh=(.21,1.24,.14),elbow=(.24,.86,.14),wrist=(.24,.46,.14),neck=(0,1.3,.22),hunch=.16)
    m=M((-.5,-.02,-.4),(.5,1.72,.62),.0125,7000,(.012,11),bones(b),.035); t=(.78,.74,.66); body(m,b,.92,SKIN,t,claw=1); skull(m,1.36,.3,1.18,(.82,.76,.66),SKIN,.045); eyes(m,1.41,.4,.037,.012,(1.6,.55,.12)); m.add(cap((0,1.24,.14),(0,1.38,.27),.052),SKIN,t,.04,'head')
    for i in range(8): t0=i/7; m.add(cap((0,.92+.36*t0,-.13+.17*t0),(0,.94+.38*t0,-.2+.17*t0),.022,.006),BONE,(.7,.65,.55),.02,'torso')
    m.add(robe(.52,.92,.24,.15,-.03,7,.2,.012,1,.85,0,.16,5),CLOTH,(.3,.24,.18),.01,'root'); m.add(curve([(.1,1.32,.05),(.17,1.2,.24),(0,1.05,.27),(-.16,.98,.15)],.018,.02),CLOTH,(.35,.25,.2),.02,'torso'); m.add(tor((.24,.6,.14),.036,.012),IRON,(.8,.7,.6),.004,'loR').add(cap((.27,.6,.14),(.3,.38,.12),.01),IRON,(.7,.6,.5),0,'loR'); return m
@reg
def wraith(): # Плакальниця (центр моделі біля y=1.3)
    b=dict(hip=(.1,.95,0),knee=(.1,.5,0),ankle=(.1,.1,0),sh=(.18,1.46,.02),elbow=(.2,1.13,.02),wrist=(.2,.78,.02),neck=(0,1.52,.03),hunch=.05)
    ex={'t1':('root',(0,.95,0)),'t2':('t1',(0,.6,0)),'t3':('t2',(0,.25,0))}; m=M((-.55,-.35,-.5),(.55,1.98,.5),.0135,7500,(.008,12),bones(b,ex,False),.04)
    body(m,b,.7,SKIN,(.8,.82,.88),legs=False,claw=.8); skull(m,1.62,.05,1.05,(.8,.8,.84),BONE,.07); eyes(m,1.67,.135,.033,.013,(.5,1.5,1.9))
    m.add(robe(-.25,1.5,.36,.14,0,8,.24,.013,1,.85,0,.28,7),CLOTH,(.33,.34,.4),.015,(('torso','root','t1','t2','t3'),(1.5,1.,.7,.3,-.1)))
    m.add(lambda P:np.maximum(np.abs(ell((0,1.68,-.02),(.14,.2,.16))(P))-.011,P[:,2]-.07-.05*np.abs(P[:,0])*4),CLOTH,(.4,.4,.46),.02,'head')
    def veil(P): x,y,z=P.T; t=np.clip((1.75-y)/1.3,0,1); w=.13+.2*t; q=np.stack([x*3,y,0*x],1); return np.maximum(np.abs(z+.16+.14*t-(x/w)**2*.08-.04*np.sin(x*30+noise(q,1)*3)*t)*.6-.011,np.maximum(np.abs(x)-w,np.maximum(.45+.3*noise(q*5,4)-y,y-1.78)))
    m.add(veil,CLOTH,(.42,.42,.48),.015,(('head','torso','t1'),(1.7,1.4,.8))); return m
@reg
def bellman(): # Дзвонар: роздутий труп із кадилом-мортирою на спині
    b=dict(hip=(.16,.8,0),knee=(.19,.43,.03),ankle=(.19,.09,0),sh=(.36,1.4,.05),elbow=(.44,1.04,.05),wrist=(.44,.72,.05),neck=(0,1.5,.2),hunch=.1)
    m=M((-.75,-.02,-.75),(.75,2.3,.7),.0165,9000,(.016,8),bones(b),.045); t=(.72,.72,.55); body(m,b,1.45,SKIN,t); m.add(ell((0,1.02,.12),(.4,.42,.38)),SKIN,t,.1,'torso').add(ell((0,.9,.36),(.2,.2,.12)),SKIN,(.85,.55,.5),.1,'torso'); skull(m,1.52,.28,1.12,(.9,.85,.7),SKIN,.03); eyes(m,1.57,.375,.035,.011,(1.3,1.5,.2)); m.add(cap((0,1.38,.12),(0,1.52,.24),.09),SKIN,t,.06,'head')
    for i in range(5): m.add(curve([(-.3+.1*i,1.25-.12*i,.36+.09*np.sin(i)),(-.22+.1*i,1.14-.12*i,.46)],.012,.008),IRON,(.6,.5,.4),.0,'torso')
    m.add(cyl((0,1.55,-.36),.2,.34,(-.25,0,0),.27),BRASS,(.6,.62,.55),.02,'torso').add(cyl((0,1.9,-.46),.21,.2,(-.25,0,0)),BRASS,(.5,.5,.5),.01,'torso',-1).add(cyl((0,1.72,-.41),.2,.03,(-.25,0,0)),GLOW,(1.3,.5,.1),0,'torso',d=0)
    for y,z in((1.3,-.3),(1.55,-.36),(1.84,-.44)): m.add(tor((0,y,z),.235+.02*(y-1.3)/.5,.022,(-.25,0,0)),IRON,(.7,.6,.55),.005,'torso')
    m.add(tor((0,1.25,.03),.42,.022,(.55,.5,.25),(1,.95)),IRON,(.7,.6,.5),0,'torso').add(robe(.34,.92,.42,.36,0,9,.16,.014,1,.9,0,.14,8),CLOTH,(.34,.28,.2),.01,'root'); return m
def antlers(m,y,z,s,tint,bone='head'):
    for x in(-1,1):
        q=lambda a,b_,c:(x*a*s,y+b_*s,z+c*s); m.add(curve([q(.05,0,0),q(.2,.12,-.06),q(.36,.34,-.04),q(.38,.6,.06),q(.3,.82,.1)],.034*s,.01*s),BONE,tint,.02,bone)
        for a,c in(((.2,.12,-.06),(.24,.34,.14)),((.33,.28,-.05),(.56,.42,.02)),((.38,.48,0),(.52,.72,.06)),((.12,.06,-.03),(.14,.12,.24))): m.add(curve([q(*a),q((a[0]+c[0])/2+.03,(a[1]+c[1])/2-.01,(a[2]+c[2])/2),q(*c)],.024*s,.005*s),BONE,tint,.015,bone)
def armor(m,b,g,st,rim):
    sy=b['sh'][1]; hy=b['hip'][1]; m.add(ell((0,sy-.17,.02),(.25*g,.28,.2*g)),IRON,st,.02,'torso').add(cap((0,sy,.18*g),(0,sy-.36,.21*g),.016),IRON,st,.04,'torso')
    for i in range(4): m.add(tor((0,sy-.36-i*.05,0),.2*g+.012*i,.024,(0,0,0),(1.05,.88)),IRON,st,.008,'torso')
    for x in(-1,1):
        s='L' if x<0 else 'R'; sh,el,wr,kn,an=b['sh'],b['elbow'],b['wrist'],b['knee'],b['ankle']
        for i in range(4): m.add(ell((x*(sh[0]+.03*g+.022*i),sh[1]+.05-.055*i,sh[2]),(.145*g-.012*i,.065,.155*g-.01*i),(0,0,-x*.5)),IRON,st,.004,'up'+s).add(tor((x*(sh[0]+.05*g+.022*i),sh[1]+.02-.055*i,sh[2]),.135*g-.01*i,.009,(0,0,-x*.5)),BRASS,rim,.004,'up'+s)
        for i in range(2): m.add(cap((x*(sh[0]+.05*g+.05*i),sh[1]+.1-.03*i,sh[2]-.04),(x*(sh[0]+.12*g+.09*i),sh[1]+.27-.06*i,sh[2]-.08),.03,.004),IRON,st,.02,'up'+s)
        m.add(cyl((x*(el[0]+wr[0])/2,(el[1]+wr[1])/2,(el[2]+wr[2])/2),.062*g,abs(el[1]-wr[1])*.42,r2=.085*g),IRON,st,.01,'lo'+s).add(ell((x*el[0],el[1],el[2]-.02),(.085*g,.07,.085*g)),IRON,st,.01,'lo'+s).add(ell((x*wr[0],wr[1]-.07,wr[2]),(.05*g,.075,.065*g)),IRON,st,.01,'lo'+s)
        m.add(cyl((x*(kn[0]+an[0])/2,(kn[1]+an[1])/2,.01),.07*g,abs(kn[1]-an[1])*.42,r2=.092*g),IRON,st,.01,'sh'+s).add(ell((x*kn[0],kn[1]+.01,kn[2]+.05),(.08*g,.09,.07*g)),IRON,st,.01,'sh'+s).add(ell((x*an[0],.055,.09),(.075*g,.06,.18*g)),IRON,st,.02,'sh'+s).add(cyl((x*(b['hip'][0]+kn[0])/2,(hy+kn[1])/2,.01),.095*g,abs(hy-kn[1])*.36,r2=.115*g),IRON,st,.02,'th'+s)
@reg
def knight(): # Рогатий лицар
    b=dict(hip=(.14,1.0,0),knee=(.17,.53,.02),ankle=(.17,.09,0),sh=(.31,1.62,.02),elbow=(.35,1.25,.02),wrist=(.35,.9,.02),neck=(0,1.72,.05),hunch=.04); ex={'wpn':('torso',(.35,.85,.1))}
    m=M((-.8,-.02,-.55),(.8,2.75,1.95),.0165,13000,(.01,9),bones(b,ex),.035); st=(.46,.45,.48); body(m,b,1.2,LEATHER,(.5,.45,.4)); armor(m,b,1.18,st,(.6,.5,.4))
    m.add(robe(.36,1.04,.42,.24,0,10,.16,.014,1,.85,0,.2,9),CLOTH,(.36,.1,.09),.01,'root'); m.add(ell((0,1.84,.07),(.105,.15,.13)),IRON,st,.02,'head').add(cap((0,1.98,.17),(0,1.72,.215),.018),IRON,st,.05,'head').add(box((0,1.86,.2),(.075,.011,.05)),IRON,(.05,.05,.05),.003,'head',-1); eyes(m,1.86,.165,.035,.012,(.3,1.7,1.)); antlers(m,1.93,.04,.98,(.72,.66,.55))
    m.add(tor((0,1.63,.03),.17,.05,(0,0,0),(1.2,1)),LEATHER,(.35,.3,.26),.05,'torso',d=2.5)
    m.add(cap((.35,.85,-.2),(.35,.85,1.3),.022),BARK,(.6,.5,.4),0,'wpn').add(ell((.35,.85,1.42),(.045,.34,.2)),IRON,(.8,.8,.82),.01,'wpn').add(ell((.35,.85,1.62),(.09,.28,.15)),IRON,(.8,.8,.8),.004,'wpn',-1).add(cap((.35,.85,1.3),(.35,.85,1.85),.03,.004),IRON,(.8,.8,.82),.02,'wpn'); return m
@reg
def elder(): # Старий Ловчий: кінський череп, шкури, молот-плаха
    b=dict(hip=(.15,1.05,0),knee=(.19,.56,.04),ankle=(.19,.1,0),sh=(.36,1.7,.1),elbow=(.42,1.24,.1),wrist=(.42,.8,.1),neck=(0,1.76,.2),hunch=.12); ex={'wpn':('torso',(.42,.74,.15)),'cape1':('torso',(0,1.7,-.1)),'cape2':('cape1',(0,1.1,-.25)),'cape3':('cape2',(0,.6,-.3))}
    m=M((-.98,-.02,-.72),(.98,2.98,1.75),.018,17000,(.018,8),bones(b,ex),.045); t=(.6,.52,.46); body(m,b,1.45,SKIN,t,claw=.6); m.add(ell((0,1.55,-.02),(.36,.26,.27)),SKIN,t,.12,'torso').add(ell((0,1.22,.1),(.23,.28,.17)),SKIN,t,.1,'torso')
    # Череп звіра
    c=(.86,.8,.68); m.add(ell((0,1.93,.26),(.12,.13,.15)),BONE,c,.03,'head').add(cap((0,1.9,.34),(0,1.72,.62),.085,.045),BONE,c,.05,'head').add(cap((0,1.76,.28),(0,1.6,.54),.045,.03),BONE,c,.03,'head').both(lambda x:ell((x*.075,1.94,.37),(.032,.036,.05)),BONE,c,.01,op=-1).both(lambda x:ell((x*.025,1.73,.655),(.012,.025,.03)),BONE,c,.01,op=-1); eyes(m,1.94,.345,.07,.02,(1.9,.25,.08))
    for i in range(6): m.both(lambda x:cap((x*.04,1.79-.024*i,.42+.036*i),(x*.045,1.73-.024*i,.4+.036*i),.011,.004),BONE,c,.004)
    m.P=[p[:4]+('head',)+p[5:] if p[1]==BONE and p[4] is None else p for p in m.P]; antlers(m,2.02,.2,1.12,(.78,.7,.56)); m.add(cap((0,1.66,.02),(0,1.88,.2),.12,.1),SKIN,t,.06,'head')
    m.add(tor((0,1.68,.04),.27,.1,(.15,0,0),(1.25,1)),LEATHER,(.3,.24,.2),.08,'torso',d=3.2)
    def pelt(P): x,y,z=P.T; t=np.clip((1.72-y)/1.4,0,1); w=.36+.12*t; q=np.stack([x*4,y*2,0*x],1); return np.maximum(np.abs(z+.24+.16*t-(x/w)**2*.14-.04*noise(q,4))*.6-.04,np.maximum(np.abs(x)-w-.08*noise(q*2,3),np.maximum(.3+.25*noise(q*3,2)-y,y-1.75))*.8)
    m.add(pelt,LEATHER,(.3,.24,.2),.03,(('torso','cape1','cape2','cape3'),(1.7,1.4,.9,.45)),d=2.2).add(robe(.42,1.12,.42,.28,0,10,.2,.018,1,.85,0,.22,3),LEATHER,(.4,.32,.26),.01,'root')
    for i in range(5): a=-.7+i*.35; m.add(ell((np.sin(a)*.3,1.08,np.cos(a)*.27),(.045,.055,.045)),BONE,(.7,.64,.54),.01,'root')
    m.add(cap((.42,.74,-.45),(.42,.74,1.2),.034),BARK,(.6,.48,.4),0,'wpn').add(box((.42,.74,1.28),(.17,.3,.17),(0,0,0),.03),ROCK,(.8,.78,.76),.02,'wpn',d=1.6)
    for y in(.56,.92): m.add(box((.42,y,1.28),(.185,.025,.185)),IRON,(.7,.6,.5),.0,'wpn')
    return m
@reg
def mother(): # Матір Попелу: крилата кістяна жінка (центр y≈1.4)
    b=dict(hip=(.1,1.0,0),knee=(.1,.55,0),ankle=(.1,.1,0),sh=(.19,1.56,.02),elbow=(.21,1.2,.02),wrist=(.21,.83,.02),neck=(0,1.62,.03),hunch=.03); ex={'t1':('root',(0,1.0,0)),'t2':('t1',(0,.55,0)),'t3':('t2',(0,.1,0))}
    for s,x in(('L',-1),('R',1)): ex['wa'+s]=('torso',(x*.1,1.52,-.1)); ex['wb'+s]=('wa'+s,(x*.95,1.86,-.2)); ex['wc'+s]=('torso',(x*.09,1.35,-.1))
    m=M((-2.3,-.55,-.65),(2.3,2.55,.5),.0195,20000,(.01,9),bones(b,ex,False),.05); t=(.8,.74,.72); body(m,b,.82,SKIN,t,legs=False,claw=.9); skull(m,1.74,.06,1.1,(.95,.9,.8),BONE,.05); eyes(m,1.79,.15,.034,.014,(1.99,.5,.12))
    for i in range(11): a=(i-5)*.3; m.add(cap((np.sin(a)*.09,1.83+np.cos(a)*.03,-.01),(np.sin(a)*(.3+.05*(i%2)),1.86+np.cos(a)*(.36+.1*(i%2)),-.06),.013,.003),BONE,(.7,.62,.5),.01,'head')
    m.add(robe(-.4,1.12,.5,.15,0,10,.26,.017,1,.8,0,.3,6),CLOTH,(.42,.12,.1),.015,(('root','t1','t2','t3'),(1.1,.75,.35,-.1))).add(robe(1.0,1.58,.17,.14,0,9,.1,.014,1,.85,0,.05,2),CLOTH,(.28,.12,.12),.02,'torso')
    for x,s in((-1,'L'),(1,'R')):
        J=[(x*.1,1.52,-.1),(x*.95,1.86,-.2),(x*2.1,2.35,-.3)]; m.add(cap(J[0],J[1],.05,.035),BONE,(.7,.6,.5),.03,'wa'+s).add(cap(J[1],J[2],.034,.01),BONE,(.7,.6,.5),.02,'wb'+s)
        for i in range(17): # пір’я з попелу
            f=(i+1)/17; p=np.array(J[0])+(np.array(J[1])-J[0])*min(1,f*2) if f<.5 else np.array(J[1])+(np.array(J[2])-J[1])*(f*2-1); ln=.55+.75*np.sin(f*2.6); q=p+np.array([x*(.12+.55*f*f),-ln,-.08]); c=(p+q)/2; d=q-p; an=np.arctan2(x*d[0],-d[1])*x; g=.2+.12*(i%3); m.add(ell(tuple(c+np.array([0,0,.012*(i%3)])),(.058,ln*.54,.017),(0,0,an)),CLOTH,(g,g*.9,g*.88),.012,('wa' if f<.5 else 'wb')+s,d=1.4)
        for i in range(8): f=i/7; m.add(ell((x*(.3+.62*f),1.18-.32*f,-.17),(.05,.36+.08*f,.016),(0,0,x*(.5+.45*f))),CLOTH,(.18,.15,.15),.012,'wc'+s,d=1.4)
    return m
@reg
def snuffer(): # Гасильник: велетень у рясі під ковпаком-гасилом
    b=dict(hip=(.14,1.15,0),knee=(.14,.6,0),ankle=(.14,.1,0),sh=(.3,1.95,.03),elbow=(.36,1.42,.03),wrist=(.36,.9,.03),neck=(0,2.02,.1),hunch=.06); ex={'t1':('root',(0,1.15,0)),'t2':('t1',(0,.6,0)),'wpn':('torso',(.36,.85,.1))}
    m=M((-.85,-.02,-.7),(.85,3.12,1.35),.0185,18000,(.01,9),bones(b,ex,False),.045); body(m,b,1.12,SKIN,(.62,.6,.6),legs=False,claw=1.2); cl=(.22,.2,.24)
    m.add(robe(.0,1.98,.62,.22,0,12,.17,.018,1,.85,0,.12,3,1.1),CLOTH,cl,.02,(('torso','root','t1','t2'),(1.9,1.25,.8,.2))).add(robe(1.55,2.06,.44,.14,0,9,.13,.02,1.05,.8,0,.09,5,.8),CLOTH,(.3,.1,.1),.03,'torso')
    for x in(-1,1): s='L' if x<0 else 'R'; m.add((lambda x:lambda P:(lambda t,q:np.maximum(np.abs(np.hypot(P[:,0]-x*(.3+.06*t),(P[:,2]-.03))-(.08+.11*t**1.5)*(1+.1*np.sin(np.arctan2(P[:,2],P[:,0]-x*.35)*7)))-.014,np.maximum(1.05+.1*noise(P*7,3)-P[:,1],P[:,1]-1.98)))(np.clip((1.95-P[:,1])/.9,0,1),0))(x),CLOTH,cl,.02,'x'); m.P[-1]=m.P[-1][:4]+((('up'+s,'lo'+s),(1.7,1.2)),)+m.P[-1][5:]
    skull(m,2.14,.13,1.25,(.75,.72,.68),BONE,.05); eyes(m,2.195,.235,.039,.015,(.45,1.9,1.35))
    m.add(lambda P:(lambda p,r:np.maximum(np.abs(r-(.07+.27*np.clip((.75-p)/.75,0,1)**.8))*.8-.016,np.maximum(-p,p-.72)))(P[:,1]-2.24,np.hypot(P[:,0],P[:,2]-.05)),BRASS,(.6,.56,.5),.0,'head').add(cyl((0,2.96,.05),.075,.03),BRASS,(.6,.56,.5),.02,'head').add(tor((0,3.03,.05),.045,.012,(np.pi/2,0,0)),IRON,k=0,bone='head').add(tor((0,2.25,.05),.34,.02),IRON,(.6,.5,.45),.01,'head').add(tor((0,2.5,.05),.245,.014),IRON,(.6,.5,.45),.01,'head')
    for i in range(7): a=i*2*np.pi/7+.3; m.add(curve([(np.sin(a)*.34,2.24,.05+np.cos(a)*.34),(np.sin(a)*.35,2.05+.04*(i%2),.05+np.cos(a)*.35)],.009,.009),IRON,(.7,.6,.5),0,'head').add(cyl((np.sin(a)*.35,2.0+.04*(i%2),.05+np.cos(a)*.35),.03,.035,r2=.01),BRASS,(.7,.65,.5),0,'head')
    m.add(cap((.36,.85,-.7),(.36,.85,.95),.024),IRON,(.6,.55,.5),0,'wpn').add(cyl((.36,.85,1.12),.16,.16,(np.pi/2,0,0),.04),BRASS,(.7,.62,.5),.01,'wpn'); m.P[-1]=m.P[-1][:1]+m.P[-1][1:]; return m
# ---------- Архітектура й природа ----------
S1=(.95,.93,.9)
@reg
def pillar():
    m=M((-1,-.3,-1),(1,6.3,1),.045,1500,(.05,2.2)); m.add(cyl((0,.1,0),.85,.35,n=8),MASON,S1,.02).add(cyl((0,.6,0),.7,.18,n=8,r2=.55),MASON,S1,.02).add(cyl((0,3,0),.42,2.6),MASON,S1,.02)
    for i in range(8): a=i*np.pi/4; m.add(cyl((np.sin(a)*.42,3,np.cos(a)*.42),.11,2.6),MASON,S1,.03)
    return m.add(cyl((0,5.45,0),.55,.22,r2=.8,n=8),MASON,S1,.02).add(cyl((0,5.8,0),.85,.14,n=8),MASON,S1,.02)
@reg
def pillarb():
    m=pillar(); m.tris=1200; m.add(lambda P:-(P[:,1]-(3.1+P[:,0]*1.1+P[:,2]*.6+.5*fbm(P*1.5,3,4))),MASON,S1,.05,op=-1); return m.add(ell((.75,.05,.6),(.42,.32,.36),(.3,.5,0)),MASON,S1,.02).add(ell((-.7,.0,.7),(.25,.2,.28)),MASON,S1,.02)
def lancet(x,w,y0,y1): # стрілчастий отвір
    def f(P): p=np.abs(P[:,0]-x); y=P[:,1]; r=w*2.2; return np.maximum(np.where(y>y1,np.hypot(p+(r-w),y-y1)-r,p-w),y0-y)
    return f
def wallbase(w,h,seed,broken=.9):
    m=M((-w/2-.35,-.6,-.75),(w/2+.35,h+.7,.75),.05,3200,(.05,2.)); m.add(box((0,h/2-.3,0),(w/2,h/2+.3,.34),r=.03),MASON,S1,.02).add(box((0,.2,0),(w/2+.05,.5,.5),r=.05),MASON,S1,.03).add(box((0,h*.62,0),(w/2,.09,.42)),MASON,S1,.02)
    for x in(-w/2+.35,w/2-.35): m.add(box((x,h*.42,.42),(.32,h*.42+.3,.26)),MASON,S1,.02).add(box((x,h*.84,.38),(.32,.12,.2),(.5,0,0)),MASON,S1,.02)
    m.cut=lambda P:-(P[:,1]-(h*(.86)-broken*h*np.abs(noise(np.stack([P[:,0]*.45+seed,P[:,0]*0,P[:,0]*0],1),seed))*1.15-.35*fbm(P*1.7,3,seed))); return m
@reg
def wallw(): # стіна з вікнами й ажуром
    m=wallbase(7,6.4,3,.55)
    for x in(-1.55,1.55): m.add(lancet(x,.62,1.5,3.6),MASON,S1,.05,op=-1)
    m.add(m.cut,MASON,S1,.05,op=-1)
    for x in(-1.55,1.55): m.add(box((x,2.9,0),(.06,1.45,.1)),MASON,S1,.03).add(tor((x,4.05,0),.27,.055,(np.pi/2,0,0)),MASON,S1,.03)
    return m
@reg
def wallb(): m=wallbase(6,4.4,8,.95); m.tris=2400; m.add(m.cut,MASON,S1,.05,op=-1); return m.add(ell((1.1,.0,.9),(.5,.35,.3),(.2,.4,.3)),MASON,S1,.02)
@reg
def arch():
    m=M((-3.1,-.5,-.9),(3.1,7.6,.9),.05,3400,(.05,2.2))
    for x in(-2.2,2.2): m.add(box((x,2,0),(.55,2.5,.5),r=.04),MASON,S1,.02).add(box((x,.1,0),(.72,.5,.68),r=.05),MASON,S1,.02).add(box((x,4.2,0),(.7,.14,.62)),MASON,S1,.02); [m.add(cyl((x+q*.42,2.2,.5),.12,2),MASON,S1,.03) for q in(-1,1)]
    def ring(P): p=np.abs(P[:,0]); r=3.9; d=np.abs(np.hypot(p+(r-2.2),P[:,1]-4.25)-r)-.42; return np.maximum(np.maximum(d,np.abs(P[:,2])-.42),4.1-P[:,1])
    m.add(ring,MASON,S1,.02).add(lambda P:np.maximum(ring(P)+.22,np.abs(P[:,2])-.55),MASON,S1,.03); return m.add(cap((0,7.2,0),(0,7.5,0),.16,.05),MASON,S1,.1)
def tomb(i):
    m=M((-.6,-.35,-.35),(.6,1.75,.35),.03,420,(.03,3)); r=(0,0,.09*(-1)**i)
    if i==0: m.add(box((0,.45,0),(.38,.75,.11),r,.03),ROCK,S1,.02).add(cyl((.0,1.2,0),.38,.11,(np.pi/2,0,0)),ROCK,S1,.02).add(box((0,.95,.12),(.04,.25,.03)),ROCK,S1,op=-1).add(box((0,1.02,.12),(.14,.04,.03)),ROCK,S1,op=-1)
    if i==1: m.add(box((0,.7,0),(.12,.95,.1),r,.03),ROCK,S1,.02).add(box((0,1.15,0),(.42,.11,.09),r,.03),ROCK,S1,.02).add(tor((0,1.15,0),.27,.05,(np.pi/2,0,0)),ROCK,S1,.02).add(box((0,-.1,0),(.4,.22,.28)),ROCK,S1,.03)
    if i==2: m.add(box((.05,.4,0),(.42,.7,.13),(.12,0,-.22),.03),ROCK,S1,.02).add(ell((.5,.0,.1),(.2,.14,.2)),ROCK,S1,.02)
    return m
for _i in range(3): LIB[f'grave{_i}']=(lambda i:lambda:tomb(i))(_i)
@reg
def mourner(): # статуя
    m=M((-.7,-.3,-.7),(.7,3.3,.75),.03,3200,(.03,3)); m.add(box((0,.2,0),(.6,.5,.6),r=.04),ROCK,S1,.02).add(box((0,.75,0),(.5,.1,.5)),ROCK,S1,.03); f=lambda g:(lambda P:g(P-A(0,.8,0)))
    m.add(f(robe(0,1.75,.46,.2,0,10,.17,.05,1,.85,0,.0,4)),ROCK,S1,.04).add(cyl((0,1.6,0),.3,.75,r2=.2),ROCK,S1,.05).add(ell((0,2.35,.02),(.24,.26,.2)),ROCK,S1,.08).add(ell((0,2.78,.08),(.15,.19,.17)),ROCK,S1,.06).add(ell((0,2.74,.23),(.085,.12,.09)),ROCK,S1,.03,op=-1)
    for x in(-1,1): m.add(curve([(x*.24,2.45,.0),(x*.33,2.05,.16),(x*.06,2.1,.4)],.09,.06),ROCK,S1,.05)
    return m
def dead(seed):
    def f():
        r=np.random.default_rng(seed); segs=[]
        def grow(p,d,l,rad,dep):
            q=p
            for _ in range(3): d=d+r.normal(size=3)*.2+np.array([0,.05,0]); d/=np.linalg.norm(d); n=q+d*l/3; segs.append((q,n,rad,rad*.86)); q=n; rad*=.86
            if dep<4:
                for _ in range(3 if dep in(0,1) else 2): v=d*.75+r.normal(size=3)*.62; v[1]=v[1]*.7+.12; v/=np.linalg.norm(v); grow(q,v,l*r.uniform(.6,.85),rad*r.uniform(.6,.78),dep+1)
        grow(np.array([0,-.3,0.]),np.array([.08*(-1)**seed,1,.06]),2.9,.33,0)
        for i in range(6): a=i*1.05; segs.append((np.array([0,.35,0]),np.array([np.sin(a)*.95,-.25,np.cos(a)*.95]),.2,.07))
        P=np.array([s[:2] for s in segs]).reshape(-1,3); lo=P.min(0)-.4; hi=P.max(0)+.3; m=M(lo,hi,.055,3000,(.05,2.5)); a=np.array([s[0] for s in segs],f4); b=np.array([s[1] for s in segs],f4); r1=np.array([s[2] for s in segs],f4); r2=np.array([s[3] for s in segs],f4)
        def d(Q):
            o=np.full(len(Q),9.,f4)
            for i in range(len(a)):
                bb=np.all((Q>np.minimum(a[i],b[i])-.5)&(Q<np.maximum(a[i],b[i])+.5),1)
                if bb.any(): q=Q[bb]; e=b[i]-a[i]; t=np.clip(((q-a[i])@e)/(e@e),0,1); v=L(q-a[i]-t[:,None]*e)-np.maximum(r1[i]+(r2[i]-r1[i])*t,.03); o[bb]=smin(o[bb],v,.06)
            return o
        return m.add(d,BARK,(.75,.7,.68),0,d=.6)
    return f
for _i in range(3): LIB[f'tree{_i}']=dead(_i+3)
def stone(seed,s,flat=0):
    def f():
        r=np.random.default_rng(seed); h=A(*s); m=M(-h*1.35-A(0,.4,0),h*1.35,max(h.max()*2/70,.03),1300 if flat else 700,(.13*h.max(),1.5/h.max()*1.4)); pl=[(lambda v:v/np.linalg.norm(v))(r.normal(size=3)*A(1,.7,1)) for _ in range(13)]; k=[r.uniform(.66,.95) for _ in pl]
        def d(P): q=P/h; return np.maximum(np.max([q@v.astype(f4)-c for v,c in zip(pl,k)],0),L(q)-1.08)*h.min()
        m.add(d,ROCK,S1,0)
        if flat: m.add(lambda P:-(P[:,1]-flat),ROCK,S1,.12,op=-1)
        return m
    return f
LIB['rock0']=stone(1,(1.7,1.4,1.5)); LIB['rock1']=stone(5,(1.3,1.9,1.2)); LIB['mesa']=stone(9,(3.4,5.2,3.4),4.1)
@reg
def fence():
    m=M((-1.7,-.2,-.12),(1.7,2.0,.12),.022,900,(.004,6)); 
    for i in range(9): x=-1.5+i*.375; h=1.6+.06*(i%2); m.add(cap((x,-.2,0),(x+.03*np.sin(i*7),h,.02*np.sin(i*3)),.024),IRON,(.6,.5,.45),0).add(cap((x,h,0),(x,h+.22,0),.045,.004),IRON,(.6,.5,.45),.01)
    return m.add(cap((-1.65,.35,0),(1.65,.38,0),.03),IRON,(.6,.5,.45),.01).add(cap((-1.65,1.35,0),(1.65,1.3,0),.03),IRON,(.6,.5,.45),.01)
@reg
def brazier():
    m=M((-.6,-.05,-.6),(.6,1.6,.6),.022,1300,(.006,6)); I=(.55,.48,.44)
    for i in range(3): a=i*2.094; m.add(curve([(np.sin(a)*.5,0,np.cos(a)*.5),(np.sin(a)*.16,.55,np.cos(a)*.16),(np.sin(a)*.36,1.1,np.cos(a)*.36)],.035,.03),IRON,I,.02)
    m.add(lambda P:np.maximum(np.abs(ell((0,1.35,0),(.46,.42,.46))(P))-.03,P[:,1]-1.32),IRON,I,.02).add(tor((0,1.32,0),.45,.035),IRON,I,.01).add(tor((0,.55,0),.17,.025),IRON,I,.01).add(ell((0,1.2,0),(.4,.14,.4)),GLOW,(1.9,.55,.1),0,d=9)
    for i in range(6): a=i*1.05; m.add(cap((np.sin(a)*.3,1.18,np.cos(a)*.3),(-np.sin(a)*.12,1.42,np.cos(a)*.1),.045,.035),BARK,(.2,.16,.14),.01)
    return m
@reg
def chest():
    m=M((-.95,-.05,-.65),(.95,1.3,.75),.024,1700,(.008,5)); w=(.75,.6,.48); m.add(box((0,.4,0),(.8,.4,.52),r=.03),BARK,w,.01).add(cyl((0,.8,0),.5,.8,(0,0,np.pi/2)),BARK,w,.01).add(box((0,.8,.0),(.84,.012,.56)),BARK,w,.01,op=-1)
    for x in(-.62,0,.62): m.add(cyl((x,.8,0),.535,.06,(0,0,np.pi/2)),IRON,(.7,.6,.55),.004).add(box((x,.4,0),(.06,.42,.55)),IRON,(.7,.6,.55),.004)
    m.add(box((0,.75,.55),(.15,.17,.05)),BRASS,(.8,.75,.7),.01).add(box((0,.72,.61),(.02,.05,.03)),GLOW,(1.6,.9,.3),0,d=0); return m
@reg
def reliquary():
    m=M((-1.2,-.05,-.85),(1.2,2.3,.9),.03,2400,(.012,4)); m.add(box((0,.15,0),(1.1,.2,.75),r=.04),MASON,S1,.02).add(box((0,.75,0),(.92,.5,.58),r=.03),BRASS,(.7,.65,.55),.01).add(box((0,1.5,0),(.95,.35,.35),(0,0,0),.02),BRASS,(.7,.65,.55),.3)
    for x in(-.6,0,.6): m.add(lancet(x,.17,.45,.8),BRASS,(.3,.3,.3),.02,op=-1); m.P[-1]=((lambda g:lambda P:np.maximum(g(P),np.abs(P[:,2]-.58)-.07))(m.P[-1][0]),)+m.P[-1][1:]; m.add(ell((x,.75,.53),(.09,.17,.02)),GLOW,(1.9,.35,.15),0,d=0)
    for x in(-.92,.92): m.add(cap((x,.35,.55),(x,1.7,.55),.06),BRASS,(.8,.7,.6),.02).add(cap((x,1.7,.55),(x,2.1,.55),.06,.005),BRASS,(.8,.7,.6),.02)
    return m
@reg
def altar():
    m=M((-1.1,-.05,-.8),(1.1,1.8,.8),.03,1800,(.03,3)); m.add(box((0,.45,0),(.75,.5,.45),r=.05),ROCK,S1,.05).add(box((0,1.02,0),(1,.12,.62),r=.04),ROCK,(1.0,.6,.55),.03)
    for i,(x,z,h) in enumerate([(-.8,.35,.35),(-.68,.42,.22),(.8,.3,.4),(.66,.45,.18),(.85,-.3,.28)]): m.add(cyl((x,1.12+h/2,z),.05,h/2),BONE,(1.3,1.2,1),.015).add(ell((x,1.17+h,z),(.018,.045,.018)),GLOW,(1.99,1.2,.4),0,d=0)
    m.add(ell((0,1.2,0),(.26,.08,.26)),BRASS,(.6,.55,.5),.01).add(ell((0,1.27,0),(.2,.07,.2)),GLOW,(.5,.02,.02),0,d=0); return m
@reg
def cage(): # клітка з душею
    m=M((-.8,-.05,-.8),(.8,3.7,.8),.028,1900,(.006,5)); I=(.6,.5,.44); m.add(cap((-.6,0,0),(-.6,3.5,0),.08),BARK,(.7,.6,.5),.02).add(cap((-.65,3.4,0),(.35,3.4,0),.06),BARK,(.7,.6,.5),.02).add(cap((-.6,2.7,0),(-.05,3.38,0),.045),BARK,(.7,.6,.5),.02).add(cap((.25,2.75,0),(.25,3.4,0),.018),IRON,I,0)
    for i in range(8): a=i*np.pi/4; q=lambda r,y:(.25+np.sin(a)*r,y,np.cos(a)*r); m.add(curve([q(.06,2.75),q(.34,2.5),q(.36,1.7),q(.3,1.5)],.02,.02),IRON,I,0)
    for y in(2.5,2.1,1.7): m.add(tor((.25,y,0),.35,.02),IRON,I,.01)
    return m.add(cyl((.25,1.5,0),.32,.03),IRON,I,.01).add(ell((.25,2.05,0),(.1,.13,.1)),GLOW,(.6,1.7,1.9),0,d=0)
@reg
def relic(): # предмет, що лежить на землі: оправлений камінь
    m=M((-.42,-.5,-.2),(.42,.55,.2),.013,1100,(.004,9)); m.add(tor((0,0,0),.27,.045,(np.pi/2,0,0)),BRASS,k=.01).add(tor((0,.38,0),.07,.022,(np.pi/2,0,0)),BRASS,k=.02).add(ell((0,0,0),(.21,.21,.1)),GLOW,(1,1,1),0,d=0)
    for i in range(6): a=i*np.pi/3; m.add(cap((np.sin(a)*.24,np.cos(a)*.24,.0),(np.sin(a)*.4,np.cos(a)*.4,0),.035,.006),BRASS,k=.015).add(cap((np.sin(a)*.27,np.cos(a)*.27,.07),(np.sin(a)*.12,np.cos(a)*.12,.1),.016,.01),BRASS,k=.01)
    return m
@reg
def tower():
    m=M((-5,-1.2,-5),(5,19.5,5),.085,9000,(.08,1.3)); m.add(cyl((0,-.1,0),4.6,.8,n=8),MASON,S1,.06).add(cyl((0,.9,0),3.7,.4,n=8,r2=3.3),MASON,S1,.06).add(cyl((0,6,0),2.75,5.4,r2=1.95,n=8),MASON,S1,.05)
    for i in range(8):
        a=i*np.pi/4+np.pi/8; s,c=np.sin(a),np.cos(a); m.add(box((s*2.95,2.4,c*2.95),(.32,2.4,.55),(0,a,0),.05),MASON,S1,.04).add(box((s*2.6,5.2,c*2.6),(.26,1.2,.4),(-.25,a,0),.05),MASON,S1,.04).add(cap((s*2.95,4.8,c*2.95),(s*2.95,6.1,c*2.95),.2,.02),MASON,S1,.05)
        m.add(box((s*2.05,13.2,c*2.05),(.17,1.6,.17),(0,a,0),.03),MASON,S1,.03).add(cap((s*2.35,14.7,c*2.35),(s*2.4,16.4,c*2.4),.24,.02),MASON,S1,.06).add(cap((s*2.3,10.9,c*2.3),(s*3.05,11.4,c*3.05),.2,.1),MASON,S1,.05)
    for y,r in((3.9,2.75),(7.6,2.4),(11.3,2.5)): m.add(cyl((0,y,0),r,.14,n=8),MASON,S1,.04)
    m.add(cyl((0,11.55,0),2.6,.16,n=8),MASON,S1,.03).add(cyl((0,14.85,0),2.4,.25,n=8),MASON,S1,.03).add(cyl((0,16.8,0),2.15,1.8,r2=.1,n=8),IRON,(.5,.48,.5),.03).add(cap((0,18.4,0),(0,19.3,0),.07,.02),IRON,(.6,.5,.45),0).add(tor((0,18.8,0),.24,.04,(np.pi/2,0,0)),IRON,(.6,.5,.45),0)
    m.add(lambda P:np.maximum(lancet(0,.75,.9,2.7)(P),-(P[:,2]-1.7)),MASON,(.4,.4,.4),.05,op=-1).add(lambda P:np.maximum(lancet(0,.36,5.2,6.4)(P),-(P[:,2]-1.7)),MASON,S1,.05,op=-1).add(box((0,2,2.25),(.75,1.4,.08)),BARK,(.6,.5,.42),0)
    for y in(1.3,2.2): m.add(box((0,y,2.36),(.75,.06,.05)),IRON,(.6,.5,.45),0)
    return m.add(lambda P:np.maximum(np.abs(ell((0,12.7,0),(.95,.7,.95))(P))-.06,P[:,1]-12.6),IRON,(.5,.45,.42),.02)
@reg
def castle(): # замок на обрії; вікна світяться
    m=M((-15,-3,-12),(15,44,12),.2,15000,(.12,.9)); I=(.42,.4,.44); W=(1.9,.62,.16)
    def tw(x,z,r,h,sp):
        m.add(cyl((x,h/2-1.5,z),r,h/2+1.5,n=8,r2=r*.86),MASON,S1,.1).add(cyl((x,h,z),r*1.16,r*.22+.15,n=8),MASON,S1,.15).add(cyl((x,h+sp/2,z),r*1.02,sp/2,r2=.05,n=8),MASON,I,.05)
        for i in range(4): a=i*np.pi/2+.4; m.add(cap((x+np.sin(a)*r*1.1,h,z+np.cos(a)*r*1.1),(x+np.sin(a)*r*1.12,h+r*1.3,z+np.cos(a)*r*1.12),.22,.04),MASON,I,.05)
        for k in range(int(h//4)):
            for s in(-1,1):
                if (k*7+int(x*3)+s)%3: m.add(box((x+.25*r*((k%3)-1),2.5+k*3.6,z+s*r*.93),(.17,.5,.2)),GLOW,W,0,d=0)
    for a in((0,0,3.1,24,15),(-3.6,1.6,1.7,19,10),(3.7,1.2,1.8,21,11),(1.8,-3.2,1.4,17,9),(-7.2,.4,1.9,12.5,8.5),(7.4,-.4,2.0,14,9),(-10.8,1.8,1.5,8.5,7),(10.9,1.4,1.5,9.5,7),(-5.2,4.6,1.2,9,6),(5.4,4.8,1.2,10,6.5),(0,5.4,1.3,8,6),(-13,-1,1.1,6,5),(13,-1.6,1.1,6.5,5)): tw(*a)
    m.add(box((0,4,0),(7.5,6,3.6)),MASON,S1,.1).add(box((0,1,1),(12,4,3.6)),MASON,S1,.1).add(box((0,9,0),(4.2,4.5,2.8)),MASON,S1,.1)
    for x in np.arange(-11.5,12,1.3): m.add(box((x,5.3,4.3),(.33,.5,.3)),MASON,S1,.02)
    for x in(-9,-3,3,9): m.add(lancet(x,.7,1,2.2),MASON,S1,.05,op=-1); m.P[-1]=((lambda g:lambda P:np.maximum(g(P),3.9-P[:,2]))(m.P[-1][0]),)+m.P[-1][1:]
    return m
@reg
def viaduct():
    m=M((-13,-9,-1.6),(13,9,1.6),.16,3600,(.09,1.2)); m.add(box((0,-.5,0),(12.8,8.2,.8)),MASON,S1,.05).add(box((0,7.4,0),(12.9,.35,1.15)),MASON,S1,.05)
    for x in(-10.2,-5.1,0,5.1,10.2): m.add(lancet(x,1.75,-20,4),MASON,S1,.08,op=-1)
    for x in(-12.75,-7.65,-2.55,2.55,7.65,12.75): m.add(box((x,-1,0),(.45,8,1.2)),MASON,S1,.05).add(cap((x,7.6,0),(x,9,0),.3,.04),MASON,S1,.05)
    return m
@reg
def banner(): # рваний стяг
    m=M((-1.5,-.1,-.4),(1.5,6.9,.4),.03,3600,(.006,6)); m.add(cap((-1.1,0,0),(-1.1,6.4,0),.055),BARK,(.6,.5,.42),.0).add(cap((-1.1,6.4,0),(-1.1,6.8,0),.07,.005),IRON,(.7,.6,.5),.01).add(cap((-1.3,6.1,0),(1.25,6.1,0),.04),IRON,(.6,.5,.45),.01)
    def cl(P): x,y,z=P.T; t=np.clip((6.1-y)/4.4,0,1); q=np.stack([x*2.2,y*.5,0*x],1); low=2.1+1.1*noise(np.stack([x*2.6,0*x,0*x],1),4)+.7*np.abs(noise(np.stack([x*7,0*x,0*x],1),7)); return np.maximum(np.maximum(np.abs(z-.13*t*np.sin(x*4+y*1.1+noise(q,2)*2))*.75-.02,np.maximum(np.abs(x-.08)-1.05-.07*noise(q*4,3),np.maximum(low-y,y-6.12))*.8),-9)
    m.add(cl,CLOTH,(.62,.12,.1),0)
    on=lambda g:lambda P:np.maximum(g(P),np.abs(cl(P))-.035); w=(1.2,1.05,.9)
    m.add(on(lambda P:np.abs(np.hypot(P[:,0]-.08,P[:,1]-4.7)-.42)-.035),CLOTH,w,0,d=0)
    for i in range(8): a=i*np.pi/4; l=.78 if i%2==0 else .56; m.add(on(lambda P,a=a,l=l:(lambda u,v:np.maximum(np.abs(v)-.07*(1-np.clip(u/l,0,1)),np.maximum(-u,u-l)))((P[:,0]-.08)*np.sin(a)+(P[:,1]-4.7)*np.cos(a),(P[:,0]-.08)*np.cos(a)-(P[:,1]-4.7)*np.sin(a))),CLOTH,w,0,d=0)
    return m
def job(n):
    o=LIB[n]().build() if n not in() else 0; m=LIB[n](); v=o['v']; lo,hi=v.min(0),v.max(0); q=np.round((v-lo)/np.maximum(hi-lo,1e-6)*65535).astype('<u2'); b64=lambda a:base64.b64encode(a.tobytes()).decode()
    r=dict(lo=[round(float(x),4) for x in lo],hi=[round(float(x),4) for x in hi],nv=len(v),nt=len(o['t']),v=b64(q),n=b64(np.round(o['n']*127).astype('i1')),t=b64(o['t'].astype('<u2' if len(v)<65536 else '<u4')),c=b64(np.c_[np.round(o['c']*255),np.round(o['ao']*255)].astype('u1')),m=b64(o['m'].astype('u1')))
    if m.bones: w=np.round(o['bw']*255).astype(int); w[:,0]+=255-w.sum(1); r.update(bi=b64(o['bi'].astype('u1')),bw=b64(np.clip(w,0,255).astype('u1')),bones=[[k,p,[round(float(x),3) for x in q]] for k,(p,q) in m.bones.items()])
    print(n,r['nv'],r['nt'],flush=True); return n,r
if __name__=='__main__':
    here=os.path.dirname(os.path.abspath(__file__)); f=os.environ.get('OUT') or here+'/../assets/models.js'; only=sys.argv[1:]; old=json.loads(open(f).read()[14:-1]) if only and os.path.exists(f) else {}
    names=sorted(only or LIB,key=lambda n:-LIB[n]().tris)
    with Pool(4) as p: old.update(dict(p.imap_unordered(job,names,1)))
    open(f,'w').write('window.MODELS='+json.dumps(old,separators=(',',':'))+';'); print(sum(r['nt'] for r in old.values()),'tris',os.path.getsize(f)//1024,'KB')
