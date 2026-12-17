import io,pandas as pd,numpy as np,statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm
from statsmodels.stats.multitest import multipletests
txt=open('prompt2.txt').read().split('<<< DATASET\n')[1].split('>>>')[0]
d=pd.read_csv(io.StringIO(txt),sep='\t')
d.columns=['id','side','holder','batch','y1','a1']
for col in ['y1','a1']:
    b=d.groupby(['holder','side','batch'],as_index=False)[col].mean()
    print(col, b.groupby('side')[col].agg(['count','mean']).to_dict(), b.groupby('batch').size().to_dict())
    m=smf.ols(f'{col} ~ C(side, Treatment("side A")) + C(batch)',b).fit()
    print(m.params.to_string())
    a=anova_lm(m,typ=2); print(a)
    ci=m.conf_int(); ps=[]
    for k in m.params.index[1:3]:
        print(k, m.params[k], ci.loc[k].values, m.tvalues[k], m.df_resid, m.pvalues[k]); ps.append(m.pvalues[k])
    print('holm',multipletests(ps,method='holm')[1])
