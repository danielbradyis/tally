import pandas as pd, numpy as np, statsmodels.formula.api as smf
from statsmodels.stats.multitest import multipletests
d=pd.read_csv('data.tsv',sep='\t')
d.columns=['id','side','holder','sex','y0','y1','g0','g1']
c=d.groupby(['holder','side','sex'],as_index=False)[['y0','y1','g0','g1']].mean()
print(c.groupby('side').size(), c.groupby('sex').size())
for a,b in [('y0','y1'),('g0','g1')]:
    print('mean end by side',c.groupby('side')[b].mean().round(6).to_dict())
    print('mean start by side',c.groupby('side')[a].mean().round(6).to_dict())
    m=smf.ols(f'{b} ~ C(side) + C(sex) + {a}',c).fit()
    k='C(side)[T.side B]'
    print(m.params.round(6).to_dict()); print('ci',m.conf_int().loc[k].values,'t',m.tvalues[k],'df',m.df_resid,'p',m.pvalues[k])
    # mixed model, for interest
    mm=smf.mixedlm(f'{b} ~ C(side)+C(sex)+{a}',d,groups='holder').fit(reml=True)
    print('mixed', mm.params[k], mm.pvalues[k])
