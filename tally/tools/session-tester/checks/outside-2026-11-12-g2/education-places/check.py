import pandas as pd, numpy as np
from scipy import stats
d=pd.read_csv('data.tsv',sep='\t')
for col in ['result 1','also 1']:
    m=d.groupby(['side','school','sex'])[col].mean().groupby(['side','school']).mean()
    a=m['side A'].values; b=m['side B'].values
    r=stats.ttest_ind(b,a,equal_var=False)
    ci=r.confidence_interval(0.95)
    print(col, len(a),len(b), a.mean(),b.mean(),a.std(ddof=1),b.std(ddof=1),b.mean()-a.mean(),ci.low,ci.high,r.statistic,r.df,r.pvalue)
    # cross-check via mixed model
import statsmodels.formula.api as smf
d.columns=['id','side','school','sex','y','z']
print(smf.mixedlm('y~side+sex',d,groups='school').fit(reml=True).summary())
