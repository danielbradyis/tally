import numpy as np
from scipy import stats
def tpow(n,d,a):
    df=2*n-2; ncp=d*np.sqrt(n/2); c=stats.t.ppf(1-a/2,df)
    return stats.nct.sf(c,df,ncp)+stats.nct.cdf(-c,df,ncp)
def tn(d,a,p=.8):
    n=2
    while tpow(n,d,a)<p: n+=1
    return n,tpow(n,d,a)
def fpow(k,n,f,a=.05):
    df1=k-1;df2=k*n-k;lam=f*f*k*n;c=stats.f.ppf(1-a,df1,df2)
    return stats.ncf.sf(c,df1,df2,lam)
def fn(k,f,p=.8):
    n=2
    while fpow(k,n,f)<p: n+=1
    return n,fpow(k,n,f)
print('t a.05',tn(.5,.05)); print('t a/3',tn(.5,.05/3)); print('t a/2',tn(.5,.025))
print('F k3 f.25',fn(3,.25))
f=np.sqrt(np.var([0,.25,.5])); print('f for 0,.25,.5',f,fn(3,f))
f=np.sqrt(np.var([0,0,.5])); print('f for 0,0,.5',f,fn(3,f))
print('pair power at n53, a/3',tpow(53,.5,.05/3))
