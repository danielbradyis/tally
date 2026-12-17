import io, numpy as np, pandas as pd, statsmodels.formula.api as smf, statsmodels.api as sm
from scipy import stats
txt=open('prompt2.txt').read().split('<<< DATASET\n')[1].split('\n>>>')[0]
d=pd.read_csv(io.StringIO(txt),sep='\t'); d.columns=['id','side','sex','y1','y2']
for y in ['y1','y2']:
    print('=====',y)
    print(d.groupby('side')[y].agg(['count','mean']).to_string())
    m=smf.ols(f'{y}~C(side,Sum)*C(sex,Sum)',d).fit()
    print(sm.stats.anova_lm(m,typ=3))
    print('resid df',m.df_resid)
    # cell means
    cm=d.groupby(['side','sex'])[y].agg(['mean','var','count'])
    print(cm)
    s2=m.mse_resid; t=stats.t.ppf(.975,20)
    mu={k:cm.loc[k,'mean'] for k in cm.index}
    eF=mu[('side B','female')]-mu[('side A','female')]; eM=mu[('side B','male')]-mu[('side A','male')]
    for name,est,se in [('avg',(eF+eM)/2,np.sqrt(s2*4/6/4)),('F',eF,np.sqrt(s2*2/6)),('M',eM,np.sqrt(s2*2/6)),('int',eF-eM,np.sqrt(s2*4/6))]:
        print('pooled',name,est,est-t*se,est+t*se,2*stats.t.sf(abs(est/se),20))
    # separate variance per sex (WLS with sex-specific variance)
    vs=d.groupby('sex').apply(lambda g: (g[y]-g.groupby('side')[y].transform('mean')).pow(2).sum()/(len(g)-2))
    print('per-sex var',vs.to_dict())
    w=1/d.sex.map(vs)
    mw=smf.wls(f'{y}~C(side,Sum)*C(sex,Sum)',d,weights=w).fit()
    print(mw.wald_test_terms(scalar=True) if hasattr(mw,'wald_test_terms') else '')
    for name,est,v,df in [('F',eF,vs['female']*2/6,10),('M',eM,vs['male']*2/6,10)]:
        se=np.sqrt(v);tt=stats.t.ppf(.975,df);print('sepvar',name,est,est-tt*se,est+tt*se)
    vavg=(vs['female']*2/6+vs['male']*2/6)/4
    # Welch-Satterthwaite df
    a=vs['female']*2/6;b=vs['male']*2/6
    dfw=(a+b)**2/(a**2/10+b**2/10)
    print('sepvar avg',(eF+eM)/2,np.sqrt(vavg),dfw, 'int se',np.sqrt(a+b))
