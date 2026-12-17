import numpy as np
from scipy import stats
sd0=1.89737
sdU=sd0*np.sqrt(9/stats.chi2.ppf(0.2,9)); print('SD upper',sdU, sdU/sd0)
def sim(R=20000,k=6,m=4,eff=2.0,sd=sdU,icc=0.2,rho=0.5,cagerho=1.0,seed=1,mu=25,rnd=True):
    rng=np.random.default_rng(seed)
    n=2*k
    sb=np.sqrt(icc)*sd; sw=np.sqrt(1-icc)*sd
    u0=rng.standard_normal((R,n)); u1=cagerho*u0+np.sqrt(1-cagerho**2)*rng.standard_normal((R,n))
    e0=rng.standard_normal((R,n,m)); e1=rho*e0+np.sqrt(1-rho**2)*rng.standard_normal((R,n,m))
    B=np.r_[np.zeros(k),np.ones(k)]
    y0=mu+sb*u0[:,:,None]+sw*e0
    y1=mu+eff*B[None,:,None]+sb*u1[:,:,None]+sw*e1
    if rnd: y0=np.round(y0,2); y1=np.round(y1,2)
    x=y0.mean(2); y=y1.mean(2)
    X=np.stack([np.ones((R,n)),np.broadcast_to(B,(R,n)),x],2)
    XtX=np.einsum('rni,rnj->rij',X,X); Xty=np.einsum('rni,rn->ri',X,y)
    inv=np.linalg.inv(XtX); b=np.einsum('rij,rj->ri',inv,Xty)
    res=y-np.einsum('rni,ri->rn',X,b); df=n-3
    s2=(res**2).sum(1)/df; t=b[:,1]/np.sqrt(s2*inv[:,1,1])
    p=2*stats.t.sf(abs(t),df); pw=(p<0.05).mean()
    return pw, np.sqrt(pw*(1-pw)/R)
R=20000
for cr in [1.0,0.5,0.0]:
    print('cage corr',cr, sim(R=R,cagerho=cr))
print('---- all figures, cage effect shared start/end, 20000 runs, common seed')
f=lambda **kw: sim(R=R,seed=7,**kw)
out={}
out['P1']=f(); out['P2']=f(eff=0); out['P3']=f(sd=sd0); out['P4']=f(sd=0.6*sdU)
out['P5 0.05']=f(icc=0.05); out['P5 0.5']=f(icc=0.5)
out['P6 0.2']=f(rho=0.2); out['P6 0.9']=f(rho=0.9)
out['P7 k6']=f(k=6); out['P7 k5']=f(k=5)
for e in [0.5,1,1.5,2,2.5,3,4]: out[f'P8 {e}']=f(eff=e)
for k,v in out.items(): print(k, f'{100*v[0]:.1f}% (SE {100*v[1]:.2f})')
a,b=out['P8 1.5'][0],out['P8 2'][0]
za,zb=stats.norm.ppf(a),stats.norm.ppf(b); z=stats.norm.ppf(.8)
print('P9 probit interp', 1.5+0.5*(z-za)/(zb-za))
# finer: root-find by sim on grid
for e in [1.85,1.9,1.95,2.0]: print(e, f(eff=e))
# P2 compare with 5%
print('P2 tally 5.9 vs 5: 3SE=',300*np.sqrt(.05*.95/1000))
