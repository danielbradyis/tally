import pandas as pd, numpy as np, statsmodels.formula.api as smf
from statsmodels.stats.multitest import multipletests
d=pd.read_csv('data.tsv',sep='\t')
d.columns=['id','side','holder','y0','y1','g0','g1']
c=d.groupby(['holder','side'],as_index=False)[['y0','y1','g0','g1']].mean()
c['B']=(c.side=='side B').astype(int)
print(c.groupby('side').size())
for s,e in [('y0','y1'),('g0','g1')]:
    print(c.groupby('side')[[e,s]].mean().to_string(float_format=lambda x:f'{x:.6g}'))
    m=smf.ols(f'{e}~B+{s}',c).fit()
    ci=m.conf_int().loc['B']
    print('slope',m.params[s],'diff',m.params['B'],'ci',ci.values,'t',m.tvalues['B'],'df',m.df_resid,'p',m.pvalues['B'])
    print('holm', multipletests([m.pvalues['B']],method='holm')[1])
# cross-check: mouse-level mixed model
import statsmodels.api as sm
d['B']=(d.side=='side B').astype(int)
mm=smf.mixedlm('y1~B+y0',d,groups='holder').fit(reml=True)
print(mm.params['B'],mm.bse['B'])
