# Makes refs.json from SciPy and statsmodels (run: python3 -I test/make_refs.py). Seeded; no network.
import json, numpy as np
from scipy import stats
import statsmodels.api as sm
from statsmodels.stats.proportion import proportion_confint
rng = np.random.default_rng(20261119)
out = {"versions": {"numpy": np.__version__, "scipy": __import__("scipy").__version__, "statsmodels": sm.__version__}}
# shares
cases = [(0,10),(10,10),(1,10),(7,12),(3,40),(39,40),(50,100),(2,1000),(1,1),(0,1)]
out["share"] = [{"k":k,"n":n,"level":lv,
  "wilson": [float(v) for v in proportion_confint(k,n,alpha=1-lv,method="wilson")],
  "cp": [float(v) for v in proportion_confint(k,n,alpha=1-lv,method="beta")]} for k,n in cases for lv in (0.95,0.9)]
# scatter
def scat(x,y,level,simul):
    X=sm.add_constant(x); m=sm.OLS(y,X).fit(); n=len(x)
    at=np.linspace(x.min(),x.max(),7)
    pr=m.get_prediction(sm.add_constant(at)).summary_frame(alpha=1-level)
    ci=pr[["mean_ci_lower","mean_ci_upper"]].values; pi=pr[["obs_ci_lower","obs_ci_upper"]].values
    if simul:
        w=np.sqrt(2*stats.f.ppf(level,2,n-2)); t=stats.t.ppf(1-(1-level)/2,n-2)
        se=pr["mean_se"].values; fit=pr["mean"].values
        ci=np.c_[fit-w*se,fit+w*se]
    sp=stats.spearmanr(x,y); pe=stats.pearsonr(x,y); pci=pe.confidence_interval(level)
    ci_=m.conf_int(alpha=1-level)
    rho=sp.statistic; z=np.arctanh(rho); se=np.sqrt((1+rho**2/2)/(n-3)); w=stats.norm.ppf(1-(1-level)/2)*se
    return {"x":x.tolist(),"y":y.tolist(),"level":level,"simul":simul,"at":at.tolist(),"fit":pr["mean"].tolist(),
      "ci":ci.tolist(),"pi":pi.tolist(),"intercept":float(m.params[0]),"slope":float(m.params[1]),
      "seSlope":float(m.bse[1]),"seIntercept":float(m.bse[0]),"ciSlope":ci_[1].tolist(),"ciIntercept":ci_[0].tolist(),
      "pSlope":float(m.pvalues[1]),"r2":float(m.rsquared),"sigma":float(np.sqrt(m.scale)),
      "pearson":[float(pe.statistic),float(pci.low),float(pci.high)],
      "spearman":[float(rho),float(sp.pvalue),float(np.tanh(z-w)),float(np.tanh(z+w))]}
out["scatter"]=[]
for n,tie in ((12,False),(40,False),(25,True),(5,False)):
    x=rng.normal(10,3,n); y=2+0.7*x+rng.normal(0,2,n)
    if tie: x=np.round(x); y=np.round(y)
    for lv,sm_ in ((0.95,False),(0.95,True),(0.9,False)): out["scatter"].append(scat(x,y,lv,sm_))
# Bland-Altman
out["ba"]=[]
for n,prop,lg in ((20,0.0,False),(50,0.15,False),(9,0.3,False),(30,0.0,True)):
    truth=rng.uniform(5,50,n); a=truth+rng.normal(0,1.5,n); b=truth*(1+prop*0.1)+0.8+rng.normal(0,1.5,n)
    if lg: a=np.abs(a)+1; b=np.abs(b)+1
    A,Bv=(np.log(a),np.log(b)) if lg else (a,b)
    d=A-Bv; mm=(A+Bv)/2; md=d.mean(); s=d.std(ddof=1); lv=0.95
    t=stats.t.ppf(0.975,n-1); k=stats.norm.ppf(0.975); se=s*np.sqrt(1/n+k*k/(2*(n-1)))
    m=sm.OLS(d,sm.add_constant(mm)).fit(); ci=m.conf_int()
    out["ba"].append({"a":a.tolist(),"b":b.tolist(),"log":lg,"meanDiff":float(md),"sd":float(s),
      "ciMean":[float(md-t*s/np.sqrt(n)),float(md+t*s/np.sqrt(n))],"limits":[float(md-k*s),float(md+k*s)],
      "ciLower":[float(md-k*s-t*se),float(md-k*s+t*se)],"ciUpper":[float(md+k*s-t*se),float(md+k*s+t*se)],
      "pb":{"slope":float(m.params[1]),"intercept":float(m.params[0]),"se":float(m.bse[1]),"ci":ci[1].tolist(),"p":float(m.pvalues[1]),"r2":float(m.rsquared)}})
# time summary
def medci(v,level):
    v=np.sort(v); n=len(v); best=None
    for l in range(n//2,0,-1):
        cov=1-2*stats.binom.cdf(l-1,n,0.5)
        if cov>=level-1e-12: best=(float(v[l-1]),float(v[n-l]),float(cov)); break
    return best
out["time"]=[]
for n in (1,2,5,6,7,10,20,31):
    v=np.round(rng.lognormal(1,0.6,n),3)
    for lv in (0.95,0.9):
        mci=None
        if n>1: mci=[float(x) for x in stats.t.interval(lv,n-1,loc=v.mean(),scale=stats.sem(v))]
        out["time"].append({"values":v.tolist(),"level":lv,"mean":float(v.mean()),"meanCi":mci,
          "sd":float(v.std(ddof=1)) if n>1 else None,"median":float(np.median(v)),"medCi":medci(v,lv),
          "q":[float(np.quantile(v,.25)),float(np.quantile(v,.75))]})
# holder summary: per-group t (SciPy) and pooled SD from OLS on group dummies (statsmodels)
import statsmodels.api as sm
out["holder"]=[]
for sizes in ((3,3,3),(3,5,8),(4,6),(10,3,7,5)):
    for kind in ("mean","share"):
        for lv in (0.95,0.9):
            groups=[]
            for gi,n in enumerate(sizes):
                hs=[]
                for _ in range(n):
                    m=int(rng.integers(1,6))
                    hs.append((rng.integers(0,2,m) if kind=="share" else np.round(rng.normal(5+gi,1+gi,m),3)).tolist())
                groups.append(hs)
            hv=[np.array([np.mean(h) for h in hs]) for hs in groups]
            per=[[float(x) for x in stats.t.interval(lv,len(v)-1,loc=v.mean(),scale=stats.sem(v))] for v in hv]
            y=np.concatenate(hv); X=np.zeros((len(y),len(hv))); r=0
            for j,v in enumerate(hv): X[r:r+len(v),j]=1; r+=len(v)
            fit=sm.OLS(y,X).fit()
            out["holder"].append({"kind":kind,"level":lv,"groups":groups,"at":[float(v.mean()) for v in hv],
              "perGroup":per,"pooled":fit.conf_int(alpha=1-lv).tolist(),"pooledDf":float(fit.df_resid)})
json.dump(out,open("test/refs.json","w"))
print({k:len(v) for k,v in out.items() if k!="versions"})
