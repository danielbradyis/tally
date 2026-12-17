# Own simulation of the "better set-up" power figures.
# Model: total SD 5; sex takes 0.2 of the variance (males +4.472 over females, +-2.236 about mean 25);
# of the remaining 20, a share icc lies between sites (random site effect), rest is residual.
# Effect +6 on side B. Values rounded to whole numbers and clipped to 15..35.
import numpy as np, sys
from scipy.stats import mannwhitneyu
rng=np.random.default_rng(20261112)
SD=5.0; mu=25.0; eff=6.0
half=np.sqrt(0.2*SD**2)          # 2.236
rest=SD**2*(1-0.2)              # 20
def sexvec(n): return np.where(np.arange(n)%2==0,-half,half)  # alternate F,M
def sim_cluster(k,m,icc,R,clip=True,method="auto"):
    n=k*m; hits=0
    s=sexvec(n)
    for _ in range(R):
        means=[]
        for side in (0,1):
            site=np.repeat(rng.normal(0,np.sqrt(icc*rest),k),m)
            y=mu+eff*side+s+site+rng.normal(0,np.sqrt((1-icc)*rest),n)
            y=np.round(y)
            if clip: y=np.clip(y,15,35)
            means.append(y.reshape(k,m).mean(1))
        p=mannwhitneyu(means[1],means[0],alternative="two-sided",method=method).pvalue
        hits+=p<0.05
    return hits/R
def sim_within(icc,R,clip=True,method="auto"):
    n=12; hits=0; s=sexvec(n)
    lev=(np.arange(n)//2)%2      # s=1: floor(j/2) mod 2
    for _ in range(R):
        se=rng.normal(0,np.sqrt(icc*rest),2)
        ys=[]
        for side in (0,1):
            y=mu+eff*side+s+se[lev]+rng.normal(0,np.sqrt((1-icc)*rest),n)
            y=np.round(y)
            if clip: y=np.clip(y,15,35)
            ys.append(y)
        hits+=mannwhitneyu(ys[1],ys[0],alternative="two-sided",method=method).pvalue<0.05
    return hits/R
R=int(sys.argv[1]) if len(sys.argv)>1 else 20000
res={}
res["P1"]=sim_cluster(2,6,0.05,R)
res["P2"]=sim_cluster(4,3,0.05,R)
res["P3"]=sim_cluster(6,2,0.05,R)
res["P4"]=sim_cluster(4,3,0.01,R)
res["P5"]=sim_cluster(4,3,0.2,R)
res["P6"]=sim_within(0.05,R)
for k,v in res.items(): print(k,f"{100*v:.1f}%  MCSE {100*np.sqrt(v*(1-v)/R):.2f}")
# sensitivity: asymptotic MWU for P2,P3,P6
print("asympt P2",sim_cluster(4,3,0.05,R//4,method="asymptotic"))
print("asympt P3",sim_cluster(6,2,0.05,R//4,method="asymptotic"))
print("asympt P6",sim_within(0.05,R//4,method="asymptotic"))
