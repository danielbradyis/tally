import numpy as np, sys
from scipy import stats
rng=np.random.default_rng(20261111)
SD=5.0; DELTA=6.0; BASE=25.0; SEXSH=0.2
sexhalf=np.sqrt(SEXSH)*SD  # 2.236; male-female gap 4.47
def gen(k,m,icc,R,clip=True,rnd=True,sexmode='alt',sexon=True):
    """returns arrays A,B of shape (R,k,m)"""
    rest=SD**2*(1-SEXSH) if sexon else SD**2
    out=[]
    for side in (0,1):
        site=rng.normal(0,np.sqrt(icc*rest),(R,k,1))
        e=rng.normal(0,np.sqrt((1-icc)*rest),(R,k,m))
        if sexmode=='alt':
            idx=np.arange(k*m).reshape(k,m)+side*0
            sx=np.where(idx%2==0,-1,1)[None]*np.ones((R,1,1))
        else:  # random 6F/6M per side
            sx=np.array([rng.permutation([-1]*(k*m//2)+[1]*(k*m//2)).reshape(k,m) for _ in range(R)])
        y=BASE+DELTA*side+(sexhalf*sx if sexon else 0)+site+e
        if rnd: y=np.round(y)
        if clip: y=np.clip(y,15,35)
        out.append(y)
    return out
def mwu_sitemeans(A,B,method='auto'):
    a=A.mean(2); b=B.mean(2)
    p=stats.mannwhitneyu(a,b,axis=1,alternative='two-sided',method=method).pvalue
    return p
def power(k,m,icc,R=20000,method='auto',**kw):
    A,B=gen(k,m,icc,R,**kw)
    if k==1:
        p=stats.mannwhitneyu(A.reshape(R,-1),B.reshape(R,-1),axis=1,alternative='two-sided',method=method).pvalue
    else:
        p=mwu_sitemeans(A,B,method)
    pw=np.mean(p<0.05); return pw, np.sqrt(pw*(1-pw)/R)
def nct(k,m,icc,sd2):
    v=sd2*(icc+(1-icc)/m); se=np.sqrt(2*v/k); df=2*k-2
    if df<1: return float('nan')
    tc=stats.t.ppf(0.975,df); nc=DELTA/se
    return stats.nct.sf(tc,df,nc)+stats.nct.cdf(-tc,df,nc)
tally={'P1':0.0,'P2':.350,'P3':.792,'P4':.360,'P5':.301,'P6':.771}
setups={'P1':(2,6,.05),'P2':(4,3,.05),'P3':(6,2,.05),'P4':(4,3,.01),'P5':(4,3,.2),'P6':(1,24,0.0)}
def P6(R=20000,method='auto',**kw):
    A,B=gen(1,12,0.0,R,**kw)
    p=stats.mannwhitneyu(A.reshape(R,-1),B.reshape(R,-1),axis=1,alternative='two-sided',method=method).pvalue
    pw=np.mean(p<0.05); return pw,np.sqrt(pw*(1-pw)/R)
variants={
 'base (sex alt, round, clip, MWU auto)':dict(),
 'no clip':dict(clip=False),
 'no rounding, no clip':dict(clip=False,rnd=False),
 'sex random within side':dict(sexmode='rand'),
 'no sex effect':dict(sexon=False),
}
res={}
for vn,kw in variants.items():
    print('==',vn)
    for P,(k,m,icc) in setups.items():
        pw,se=P6(**kw) if P=='P6' else power(k,m,icc,**kw)
        res[(vn,P)]=(pw,se)
        print(P,f'{pw:.4f} se {se:.4f}')
print('== P6 MWU method variants (base)')
for meth in ['asymptotic','exact']:
    try: print(meth,P6(method=meth))
    except Exception as e: print(meth,e)
print('== noncentral t (site means, t-test df=2k-2; P6 df=22)')
for P,(k,m,icc) in setups.items():
    if P=='P6':
        for sd2 in (25,20): print(P,sd2,stats.nct.sf(stats.t.ppf(.975,22),22,DELTA/np.sqrt(2*sd2/12))*1+stats.nct.cdf(-stats.t.ppf(.975,22),22,DELTA/np.sqrt(2*sd2/12)))
    else:
        print(P,'SD^2=25:',round(nct(k,m,icc,25),4),' SD^2=20 (sex removed):',round(nct(k,m,icc,20),4))
