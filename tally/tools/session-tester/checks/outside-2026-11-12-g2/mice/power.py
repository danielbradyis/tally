# Own simulation of the design described in prompt 2 (not Tally's generator).
import numpy as np
from scipy import stats
R=20000; rng=np.random.default_rng(20261112)
nc,m=12,4
side=np.repeat([0,1],6); sex=np.tile([0,1],6)   # cages alternate F,M within each side
Z_u=rng.standard_normal((R,nc)); Z0=rng.standard_normal((R,nc,m)); Z1=rng.standard_normal((R,nc,m))
def power(eff=6,sd=5,icc=0.2,rho=0.5,ssex=0.2):
    half=np.sqrt(ssex)*sd               # sexes at +-half, balanced: variance share ssex
    rest=(1-ssex)*sd**2
    su=np.sqrt(icc*rest); se=np.sqrt((1-icc)*rest)
    e0=se*Z0; e1=se*(rho*Z0+np.sqrt(1-rho**2)*Z1)
    base=25+(2*sex-1)*half
    u=su*Z_u
    y0=np.round(base[None,:,None]+u[:,:,None]+e0,2)
    y1=np.round(base[None,:,None]+eff*side[None,:,None]+u[:,:,None]+e1,2)
    x0=y0.mean(2); yb=y1.mean(2)
    X=np.empty((R,nc,4)); X[:,:,0]=1; X[:,:,1]=side; X[:,:,2]=sex; X[:,:,3]=x0
    XtX=np.einsum('rij,rik->rjk',X,X); Xty=np.einsum('rij,ri->rj',X,yb)
    b=np.linalg.solve(XtX,Xty[...,None])[...,0]
    res=yb-np.einsum('rij,rj->ri',X,b); s2=(res**2).sum(1)/(nc-4)
    v=np.linalg.inv(XtX)[:,1,1]*s2
    p=2*stats.t.sf(np.abs(b[:,1]/np.sqrt(v)),nc-4)
    return (p<0.05).mean()
def f(x): return f"{100*x:.1f}% (MC SE {100*np.sqrt(x*(1-x)/R):.2f})"
print('P1',f(power()))
print('P2',f(power(eff=0)))
print('P3',f(power(sd=3.75)),f(power(sd=7.5)))
print('P4',f(power(icc=0.05)),f(power(icc=0.5)))
print('P5',f(power(rho=0.2)),f(power(rho=0.9)))
print('P6',f(power(ssex=0)),f(power(ssex=0.4)))
curve={e:power(eff=e) for e in [1.5,3,4.5,6,7.5,9,12]}
print('P7',{e:f(v) for e,v in curve.items()})
a,b=curve[3],curve[4.5]; za,zb=stats.norm.ppf([a,b])
print('P8 probit', 3+1.5*(stats.norm.ppf(0.8)-za)/(zb-za))
# fine search
from scipy.optimize import brentq
print('P8 root', brentq(lambda e: power(eff=e)-0.8,3,4.5,xtol=1e-3))
