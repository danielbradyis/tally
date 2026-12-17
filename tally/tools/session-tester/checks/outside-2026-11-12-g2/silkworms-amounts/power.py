# Own simulation: 6 boxes (3 sides x 2), each side one box per egg batch, 3 larvae per box.
# Total SD sd; batch share sb (fixed shift between levels = 2*sqrt(sb)*sd); of the rest, holder share icc.
# Box means -> OLS y ~ side + batch (resid df 2); Holm over B-A, C-A.
import numpy as np
from scipy import stats
rng=np.random.default_rng(20261112)
R=40000
# design matrix on 6 boxes: order A1,A2,B1,B2,C1,C2
X=np.array([[1,0,0,0],[1,0,0,1],[1,1,0,0],[1,1,0,1],[1,0,1,0],[1,0,1,1]],float)
XtXi=np.linalg.inv(X.T@X); H=XtXi@X.T
side=np.array([0,0,1,1,2,2]); bat=np.array([0,1,0,1,0,1])
tc=stats.t
def sim(delta=6,sd=5,icc=0.2,sb=0.1,R=R,seed=1):
    r=np.random.default_rng(seed)
    shift=2*np.sqrt(sb)*sd
    rest=sd**2*(1-sb); vh=rest*icc; ve=rest*(1-icc)
    eff=np.where(side>0,delta,0.)
    mu=25+eff+bat*shift
    larv=mu[None,:,None]+r.normal(0,np.sqrt(vh),(R,6,1))+r.normal(0,np.sqrt(ve),(R,6,3))
    larv=np.round(larv,2)
    y=larv.mean(2)
    b=y@H.T
    res=y-b@X.T; s2=(res**2).sum(1)/2
    se=np.sqrt(s2[:,None]*np.diag(XtXi)[None,1:3])
    t=b[:,1:3]/se; p=2*tc.sf(np.abs(t),2)
    pmin=p.min(1); pmax=p.max(1)
    # Holm for 2: smaller adj = 2*pmin; larger adj = max(2*pmin, pmax)
    adj=np.empty_like(p)
    i=p.argmin(1); 
    adj_small=np.minimum(1,2*pmin); adj_large=np.maximum(adj_small,pmax)
    adj[np.arange(R),i]=adj_small; adj[np.arange(R),1-i]=adj_large
    sig=adj<0.05
    return sig[:,0].mean(),sig[:,1].mean(),sig.any(1).mean(),sig.all(1).mean()
def se(p,n=R): return 100*np.sqrt(p*(1-p)/n)
out=lambda v:' '.join(f'{100*x:.1f}%' for x in v)
print('P1/P3 delta6', out(sim()))
print('P2 null', out(sim(delta=0)))
print('P4 sd3.75', out(sim(sd=3.75)),' sd7.5',out(sim(sd=7.5)))
print('P5 icc.05', out(sim(icc=0.05)),' icc.5',out(sim(icc=0.5)))
print('P6 sb0', out(sim(sb=0)),' sb.2',out(sim(sb=0.2)))
curve={}
for dl in [1.5,3,4.5,6,7.5,9,12,18,24,36]:
    v=sim(delta=dl); curve[dl]=min(v[0],v[1]); print('P7',dl,out(v))
from scipy.stats import norm
a,b=24,36; pa,pb=curve[a],curve[b]
x=a+(norm.ppf(.8)-norm.ppf(pa))/(norm.ppf(pb)-norm.ppf(pa))*(b-a)
print('P8 probit interp',x)
# finer
for dl in [24,25,26,27]:
    print('fine',dl,out(sim(delta=dl)))
