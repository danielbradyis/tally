import pandas as pd, numpy as np, io
from scipy import stats
from statsmodels.stats.multitest import multipletests
txt=open('prompt1.txt').read().split('<<< DATASET\n')[1].split('>>>')[0]
df=pd.read_csv(io.StringIO(txt),sep='\t')
for col in ['result 1','also 1']:
    sm=df.groupby(['side','holder','sex'])[col].mean().unstack('sex')
    hv=sm.mean(axis=1).reset_index(name='v')
    a=hv[hv.side=='side A'].v.values; b=hv[hv.side=='side B'].v.values
    print(col, 'holder values', hv.v.round(4).tolist())
    r=stats.ttest_ind(b,a,equal_var=False)
    ci=r.confidence_interval(0.95)
    va,vb=a.var(ddof=1)/4,b.var(ddof=1)/4
    dfw=(va+vb)**2/(va**2/3+vb**2/3)
    print(len(a),len(b),'means %.6g %.6g'%(a.mean(),b.mean()),'SD %.6g %.6g'%(a.std(ddof=1),b.std(ddof=1)),
          'diff %.6g'%(b.mean()-a.mean()),'CI %.6g %.6g'%(ci.low,ci.high),'t %.6g df %.6g p %.6g'%(r.statistic,dfw,r.pvalue))
    if col=='also 1': print('holm',multipletests([r.pvalue],method='holm')[1])
# sensitivity: mixed model
import statsmodels.formula.api as smf
d=df.rename(columns={'result 1':'y'})
m=smf.mixedlm('y~side+sex',d,groups='holder').fit(reml=True); print(m.summary())
