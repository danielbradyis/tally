import numpy as np
from scipy import stats
rng=np.random.default_rng(20261112)
SD=5.; MU=25.; EFF=6.; RHO=.65
dsex=np.sqrt(.2*SD**2)*2   # 4.472
def ols_p(X,y):
    # X: (R,n,k) y:(R,n); p for column 1
    XtX=np.einsum('rni,rnj->rij',X,X); Xty=np.einsum('rni,rn->ri',X,y)
    inv=np.linalg.inv(XtX); b=np.einsum('rij,rj->ri',inv,Xty)
    res=y-np.einsum('rnk,rk->rn',X,b); n,k=X.shape[1],X.shape[2]; df=n-k
    s2=(res**2).sum(1)/df; se=np.sqrt(s2*inv[:,1,1]); t=b[:,1]/se
    return 2*stats.t.sf(abs(t),df)
def gen(R,nper,sites_per_side,icc,site_same=True):
    N=24; side=np.repeat([0,1],12); sex=np.tile([0,1],12)  # alternate F,M, first side first
    j=np.tile(np.arange(12),2); site=side*sites_per_side + j//nper
    rest=.8*SD**2; vs=icc*rest; ve=rest-vs
    nsite=2*sites_per_side
    u=rng.normal(0,np.sqrt(vs),(R,nsite))
    u2=u if site_same else rng.normal(0,np.sqrt(vs),(R,nsite))
    z1=rng.normal(size=(R,N)); z2=RHO*z1+np.sqrt(1-RHO**2)*rng.normal(size=(R,N))
    base=MU+dsex*(sex-.5)
    st=base+u[:,site]+np.sqrt(ve)*z1
    en=base+u2[:,site]+EFF*side+np.sqrt(ve)*z2
    return side,sex,site,st,en,nsite
def cluster(R,nper,sps,icc,site_same=True):
    side,sex,site,st,en,ns=gen(R,nper,sps,icc,site_same)
    S=np.zeros((R,ns));E=np.zeros((R,ns));T=np.zeros(ns)
    for c in range(ns):
        m=site==c; T[c]=side[m][0]
        sm=[];em=[]
        for sx in (0,1):
            mm=m&(sex==sx)
            if mm.any(): sm.append(st[:,mm].mean(1)); em.append(en[:,mm].mean(1))
        S[:,c]=np.mean(sm,0); E[:,c]=np.mean(em,0)
    X=np.stack([np.ones((R,ns)),np.broadcast_to(T,(R,ns)),S],2)
    return (ols_p(X,E)<.05).mean()
def p6(R,icc):
    N=24; side=np.repeat([0,1],12); sex=np.tile([0,1],12); j=np.tile(np.arange(12),2)
    site=(j//2)%2  # s=1
    rest=.8*SD**2; vs=icc*rest; ve=rest-vs
    u=rng.normal(0,np.sqrt(vs),(R,2))
    z1=rng.normal(size=(R,N)); z2=RHO*z1+np.sqrt(1-RHO**2)*rng.normal(size=(R,N))
    base=MU+dsex*(sex-.5)
    st=base+u[:,site]+np.sqrt(ve)*z1; en=base+u[:,site]+EFF*side+np.sqrt(ve)*z2
    X=np.stack([np.ones((R,N)),np.broadcast_to(side,(R,N)).astype(float),np.broadcast_to(sex,(R,N)).astype(float),np.broadcast_to(site,(R,N)).astype(float),st],2)
    return (ols_p(X,en)<.05).mean()
R=40000
for lab,(nper,sps,icc) in {'P1':(6,2,.05),'P2':(3,4,.05),'P3':(2,6,.05),'P4':(3,4,.01),'P5':(3,4,.2)}.items():
    a=cluster(R,nper,sps,icc); b=cluster(R,nper,sps,icc,False)
    print(lab,'same site effect start/end: %.4f'%a,' independent site effects: %.4f'%b, 'MCSE %.4f'%np.sqrt(a*(1-a)/R))
for icc in (0,.05):
    a=p6(R,icc); print('P6 icc',icc,'%.4f'%a)
