# Per-sex-variance version of the two-way contrasts (Welch-Satterthwaite df), for comparison with Tally's pooled results
import io, numpy as np, pandas as pd
from scipy import stats
txt=open('prompt2.txt').read().split('<<< DATASET\n')[1].split('\n>>>')[0]
d=pd.read_csv(io.StringIO(txt),sep='\t'); d.columns=['id','side','sex','y1','y2']
for y in ['y1','y2']:
    g=d.groupby(['side','sex'])[y]; m=g.mean(); n=g.count(); ss=g.apply(lambda s:((s-s.mean())**2).sum())
    v={}; 
    for s in ['female','male']:
        vs=(ss[('side A',s)]+ss[('side B',s)])/(n[('side A',s)]+n[('side B',s)]-2)
        v[s]=(vs*(1/n[('side A',s)]+1/n[('side B',s)]), n[('side A',s)]+n[('side B',s)]-2)
    e={s:m[('side B',s)]-m[('side A',s)] for s in v}
    def rep(name,est,parts,coef):
        V=sum(c*c*v[s][0] for s,c in zip(parts,coef)); df=V**2/sum((c*c*v[s][0])**2/v[s][1] for s,c in zip(parts,coef))
        se=np.sqrt(V); t=stats.t.ppf(.975,df); p=2*stats.t.sf(abs(est/se),df)
        print(y,name,f'est {est:.6g} CI {est-t*se:.6g} {est+t*se:.6g} t^2 {(est/se)**2:.6g} df {df:.4g} p {p:.6g}')
    rep('avg',(e['female']+e['male'])/2,['female','male'],[.5,.5])
    rep('female',e['female'],['female'],[1]); rep('male',e['male'],['male'],[1])
    rep('interaction',e['female']-e['male'],['female','male'],[1,-1])
