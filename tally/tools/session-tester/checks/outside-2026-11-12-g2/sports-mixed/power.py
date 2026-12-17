import numpy as np
from scipy import stats
R=20000
sexvec=np.tile([0,1],12)          # F,M alternating in creation order (matches dataset)
hold=np.repeat(np.arange(8),3); arm=(hold>=4).astype(float)
def power(delta=6,sd=5,icc=0.2,sexshare=0.2,R=R,seed=1):
    rng=np.random.default_rng(seed)
    vsex=sexshare*sd**2; d=2*np.sqrt(vsex)     # males d above females, var of +-d/2 = d^2/4
    rest=sd**2-vsex; vh=icc*rest; ve=rest-vh
    u=rng.standard_normal((R,8))*np.sqrt(vh)
    e=rng.standard_normal((R,24))*np.sqrt(ve)
    y=25+delta*arm+d*(sexvec-0.5)+u[:,hold]+e
    y=np.round(y,2)
    y=y.reshape(R,8,3); s=sexvec.reshape(8,3)
    fm=np.where(s==0,1,0); mm=1-fm
    fmean=(y*fm).sum(2)/fm.sum(1); mmean=(y*mm).sum(2)/mm.sum(1)
    v=(fmean+mmean)/2
    p=stats.ttest_ind(v[:,4:],v[:,:4],axis=1,equal_var=False).pvalue
    return (p<0.05).mean()
se=lambda p:np.sqrt(p*(1-p)/R)
res={}
res['P1']=power()
res['P2']=power(delta=0)
res['P3 3.75']=power(sd=3.75); res['P3 7.5']=power(sd=7.5)
res['P4 0.05']=power(icc=0.05); res['P4 0.5']=power(icc=0.5)
res['P5 0']=power(sexshare=0); res['P5 0.4']=power(sexshare=0.4)
for dl in [1.5,3,4.5,6,7.5,9,12]: res[f'P6 {dl}']=power(delta=dl)
for k,v in res.items(): print(k, '%.1f%% (SE %.2f)'%(100*v,100*se(v)))
# P7: probit interpolation between 7.5 and 9
a,b=res['P6 7.5'],res['P6 9']; za,zb=stats.norm.ppf(a),stats.norm.ppf(b); z=stats.norm.ppf(0.8)
print('P7', 7.5+(z-za)/(zb-za)*1.5)
# finer: search
import scipy.optimize as so
f=lambda dl: power(delta=dl,R=40000,seed=7)-0.8
print('P7 root',so.brentq(f,7,8.5,xtol=0.01))
