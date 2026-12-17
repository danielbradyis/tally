# Sensitivity of P3 (6 sites a side, 2 each, icc 0.05) to the rank-test p-value method and clipping
import numpy as np
from scipy.stats import mannwhitneyu, rankdata, norm, nct, t as tdist
rng=np.random.default_rng(7)
half=np.sqrt(5); rest=20.0
def gen(k,m,icc,clip=True):
    n=k*m; s=np.where(np.arange(n)%2==0,-half,half); out=[]
    for side in (0,1):
        y=25+6*side+s+np.repeat(rng.normal(0,np.sqrt(icc*rest),k),m)+rng.normal(0,np.sqrt((1-icc)*rest),n)
        y=np.round(y)
        if clip: y=np.clip(y,15,35)
        out.append(y.reshape(k,m).mean(1))
    return out
def exact_perm_p(a,b):
    # exact permutation distribution of rank sum with mid-ranks (handles ties)
    from itertools import combinations
    r=rankdata(np.r_[a,b]); n1=len(a); N=len(r)
    obs=r[:n1].sum(); E=n1*(N+1)/2
    sums=np.array([r[list(c)].sum() for c in combinations(range(N),n1)])
    return np.mean(np.abs(sums-E)>=abs(obs-E)-1e-9)
R=20000
for label,fn in [("asym cc",lambda a,b:mannwhitneyu(b,a,method="asymptotic",use_continuity=True).pvalue),
                 ("asym nocc",lambda a,b:mannwhitneyu(b,a,method="asymptotic",use_continuity=False).pvalue),
                 ("exact(no-tie formula)",lambda a,b:mannwhitneyu(b,a,method="exact").pvalue)]:
    h=0
    for _ in range(R):
        a,b=gen(6,2,0.05); h+=fn(a,b)<0.05
    print("P3",label,h/R)
h=0;RR=4000
for _ in range(RR):
    a,b=gen(6,2,0.05); h+=exact_perm_p(a,b)<0.05
print("P3 exact perm midranks",h/RR,"runs",RR)
h=0
for _ in range(R):
    a,b=gen(6,2,0.05,clip=False); h+=mannwhitneyu(b,a,method="asymptotic").pvalue<0.05
print("P3 noclip asym",h/R)
# noncentral t reference for a t-test on site means (the prompt's check formula, sex ignored)
for k,m,icc in [(2,6,.05),(4,3,.05),(6,2,.05),(4,3,.01),(4,3,.2)]:
    v=25*(icc+(1-icc)/m); df=2*k-2; ncp=6/np.sqrt(v*2/k); c=tdist.ppf(.975,df)
    print(k,m,icc,"nct t-test power",1-nct.cdf(c,df,ncp)+nct.cdf(-c,df,ncp))
