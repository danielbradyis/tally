import numpy as np, pandas as pd, io, re
from scipy import stats
import statsmodels.formula.api as smf, statsmodels.api as sm
txt=open('prompt2.txt').read()
block=txt.split('<<< DATASET\n')[1].split('>>>')[0]
df=pd.read_csv(io.StringIO(block),sep='\t')
df.columns=['id','side','sex','y1','y2']
for y in ['y1','y2']:
    print('=====',y)
    # (a) pooled
    m=smf.ols(f'{y}~C(side,Sum)*C(sex,Sum)',df).fit()
    a=sm.stats.anova_lm(m,typ=3); print(a)
    g=df.groupby(['side','sex'])[y]; mu=g.mean(); v=g.var(); n=g.count()
    s2=m.mse_resid; dfr=m.df_resid; t=stats.t.ppf(.975,dfr)
    dF=mu[('side B','female')]-mu[('side A','female')]; dM=mu[('side B','male')]-mu[('side A','male')]
    def ci(est,se,d): tt=stats.t.ppf(.975,d); return est,est-tt*se,est+tt*se,2*stats.t.sf(abs(est/se),d)
    seF=np.sqrt(s2*(1/6+1/6)); print('pooled avg',ci((dF+dM)/2,seF/np.sqrt(2),dfr)); print('pooled F',ci(dF,seF,dfr)); print('pooled M',ci(dM,seF,dfr)); print('pooled int',ci(dF-dM,seF*np.sqrt(2),dfr))
    # (b) per-sex spread: pooled variance within each sex (df 10 each)
    vs={s: (v[('side A',s)]+v[('side B',s)])/2 for s in ['female','male']}
    print('per-sex var',vs, 'ratio sd', np.sqrt(vs['female']/vs['male']))
    seFs=np.sqrt(vs['female']*(2/6)); seMs=np.sqrt(vs['male']*(2/6))
    print('sep F (df10)',ci(dF,seFs,10)); print('sep M (df10)',ci(dM,seMs,10))
    def ws(c):  # c weights on female,male variance of contrast
        var=c[0]**2*seFs**2+c[1]**2*seMs**2
        d=var**2/((c[0]**2*seFs**2)**2/10+(c[1]**2*seMs**2)**2/10); return np.sqrt(var),d
    se,d=ws((.5,.5)); print('sep avg',ci((dF+dM)/2,se,d),'df',d, 'F',((dF+dM)/2/se)**2)
    se,d=ws((1,1)); print('sep int',ci(dF-dM,se,d),'df',d,'F',((dF-dM)/se)**2)
    # sex main effect
    sexF=(mu[('side A','female')]+mu[('side B','female')])/2; sexM=(mu[('side A','male')]+mu[('side B','male')])/2
    se,d=ws((.5,.5)); print('sep sex F',((sexF-sexM)/se)**2,'df',d,2*stats.t.sf(abs(sexF-sexM)/se,d))
    # also with df 20 (WLS with known-weight style)
    for lab,est,c in [('avg',(dF+dM)/2,(.5,.5)),('int',dF-dM,(1,1)),('F',dF,(1,0)),('M',dM,(0,1)),('sex',sexF-sexM,(.5,.5))]:
        se,_=ws(c); print('  df20',lab,ci(est,se,20),'F',(est/se)**2)
    # WLS using per-sex variance weights
    w=df.sex.map({k:1/vv for k,vv in vs.items()})
    mw=smf.wls(f'{y}~C(side,Sum)*C(sex,Sum)',df,weights=w).fit()
    print(mw.f_test('C(side, Sum)[S.side A]=0'))
