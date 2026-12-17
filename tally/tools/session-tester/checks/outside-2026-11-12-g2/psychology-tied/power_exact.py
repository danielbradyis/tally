# Same model as power.py, but the rank test on site means uses the exact permutation
# distribution of the mid-rank sum (correct with ties). 20,000 runs per figure.
import numpy as np
from itertools import combinations
from scipy.stats import rankdata, mannwhitneyu
rng=np.random.default_rng(99)
half=np.sqrt(5); rest=20.0
def gen(k,m,icc):
    n=k*m; s=np.where(np.arange(n)%2==0,-half,half); out=[]
    for side in (0,1):
        y=25+6*side+s+np.repeat(rng.normal(0,np.sqrt(icc*rest),k),m)+rng.normal(0,np.sqrt((1-icc)*rest),n)
        out.append(np.clip(np.round(y),15,35).reshape(k,m).mean(1))
    return out
combos={k:np.array(list(combinations(range(2*k),k))) for k in (2,4,6)}
def pexact(a,b):
    k=len(a); r=rankdata(np.r_[a,b]); E=k*(2*k+1)/2
    sums=r[combos[k]].sum(1); return np.mean(np.abs(sums-E)>=abs(r[:k].sum()-E)-1e-9)
R=20000
for lab,k,m,icc in [("P1",2,6,.05),("P2",4,3,.05),("P3",6,2,.05),("P4",4,3,.01),("P5",4,3,.2)]:
    h=sum(pexact(*gen(k,m,icc))<0.05 for _ in range(R)); v=h/R
    print(lab,f"{100*v:.1f}% MCSE {100*np.sqrt(v*(1-v)/R):.2f}")
# P6 without continuity correction
lev=(np.arange(12)//2)%2; s=np.where(np.arange(12)%2==0,-half,half); h=0
for _ in range(R):
    se=rng.normal(0,np.sqrt(.05*rest),2)
    ys=[np.clip(np.round(25+6*side+s+se[lev]+rng.normal(0,np.sqrt(.95*rest),12)),15,35) for side in (0,1)]
    h+=mannwhitneyu(ys[1],ys[0],method="asymptotic",use_continuity=False).pvalue<0.05
print("P6 nocc",h/R)
