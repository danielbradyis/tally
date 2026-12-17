import io, numpy as np, pandas as pd
from scipy import stats
from statsmodels.stats.multitest import multipletests
txt=open('prompt2.txt').read().split('<<< DATASET\n')[1].split('>>>')[0]
df=pd.read_csv(io.StringIO(txt),sep='\t')
out={}
for col in ['result 1','also 1']:
    m=df.groupby(['side','holder','sex'])[col].mean().groupby(['side','holder']).mean()
    a=m['side A'].values; b=m['side B'].values
    r=stats.ttest_ind(b,a,equal_var=False)
    ci=r.confidence_interval(0.95)
    va,vb=a.var(ddof=1)/4,b.var(ddof=1)/4
    dfw=(va+vb)**2/(va**2/3+vb**2/3)
    print(col,'per-holder',dict(m.round(4)))
    print(' n',len(a),len(b),'means %.6g %.6g'%(a.mean(),b.mean()),'SD %.6g %.6g'%(a.std(ddof=1),b.std(ddof=1)))
    print(' diff %.6g CI %.6g %.6g t %.6g df %.6g (manual %.6g) p %.6g'%(b.mean()-a.mean(),ci.low,ci.high,r.statistic,r.df,dfw,r.pvalue))
    out[col]=r.pvalue
print('Holm also1',multipletests([out['also 1']],method='holm')[1])
# plain class means for comparison
for col in ['result 1']:
    m=df.groupby(['side','holder'])[col].mean(); a=m['side A'];b=m['side B']
    print('plain means', stats.ttest_ind(b,a,equal_var=False))
# mixed model for reference
import statsmodels.formula.api as smf
d2=df.rename(columns={'result 1':'y'})
print(smf.mixedlm('y~side+sex',d2,groups=d2['holder']).fit(reml=True).summary())
