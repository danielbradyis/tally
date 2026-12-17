import numpy as np
from scipy import stats
rng=np.random.default_rng(20261112)
R=50000; n=24
side=np.r_[np.zeros(12),np.ones(12)]; sex=np.tile([0,1],12)  # alternate F,M
X=np.c_[np.ones(n),side,sex]; XtXi=np.linalg.inv(X.T@X); P=XtXi@X.T; H=X@P
dfr=n-3; c=np.sqrt(XtXi[1,1])
Z1=rng.standard_normal((R,n)); Zi=rng.standard_normal((R,n))  # common noise
def pvals(Y):
    b=Y@P.T; res=Y-Y@H.T; s2=(res**2).sum(1)/dfr
    t=b[:,1]/(np.sqrt(s2)*c); return 2*stats.t.sf(abs(t),dfr)
def gen(Z,delta_sd,sd,share,mean,dp=2):
    d=2*np.sqrt(share)*sd; se=np.sqrt(1-share)*sd
    Y=mean+delta_sd*sd*side+(sex-0.5)*d+se*Z
    return np.round(Y,dp)
def p1(eff=6,sd=5,share=0.2,a=0.025):
    return (pvals(gen(Z1,eff/sd,sd,share,25))<a).mean()
def fam(eff_sd,r,share=0.2):
    Z2=r*Z1+np.sqrt(1-r*r)*Zi
    pa=pvals(gen(Z1,eff_sd,5,share,25)); pb=pvals(gen(Z2,eff_sd,1.5,share,11))
    return (np.minimum(pa,pb)*2<0.05).mean()  # Holm: any rejection iff min p < a/2
se=lambda p:100*np.sqrt(p*(1-p)/R)
out={}
out['P1']=p1()
out['P2']=fam(0,0.5)
out['P3 r0']=fam(1.2,0.0); out['P3 r0.8']=fam(1.2,0.8)
out['P4 3.75']=p1(sd=3.75); out['P4 7.5']=p1(sd=7.5)
out['P5 0']=p1(share=0); out['P5 0.4']=p1(share=0.4)
for e in [1.5,3,4.5,6,7.5,9,12]: out[f'P6 {e}']=p1(eff=e)
for k,v in out.items(): print(k, f'{100*v:.2f}%  MCSE {se(v):.2f}')
a,b=out['P6 6'],out['P6 7.5']; za,zb,z=stats.norm.ppf([a,b,0.8])
print('P7 sim', 6+1.5*(z-za)/(zb-za))
# exact noncentral t check for P1 family (no rounding)
def exact(eff,sd=5,share=0.2,a=0.025):
    ncp=eff/(np.sqrt(1-share)*sd*c); tc=stats.t.ppf(1-a/2,dfr)
    return stats.nct.sf(tc,dfr,ncp)+stats.nct.cdf(-tc,dfr,ncp)
for e in [1.5,3,4.5,6,7.5,9,12]: print('exact',e,round(100*exact(e),2))
print('exact sd3.75',100*exact(6,3.75),'sd7.5',100*exact(6,7.5),'sh0',100*exact(6,share=0),'sh0.4',100*exact(6,share=0.4))
from scipy.optimize import brentq
print('P7 exact', brentq(lambda e: exact(e)-0.8,4,9))
