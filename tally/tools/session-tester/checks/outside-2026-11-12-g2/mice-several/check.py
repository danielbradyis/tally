import pandas as pd, numpy as np, io, statsmodels.formula.api as smf
from statsmodels.stats.multitest import multipletests
txt=open('prompt2.txt').read().split('<<< DATASET')[1].split('>>>')[0].strip()
df=pd.read_csv(io.StringIO(txt),sep='\t'); df.columns=['id','side','sex','r1','r2']
ps=[]
for r in ['r1','r2']:
    print(r, df.groupby('side')[r].agg(['count','mean']).to_dict(), df.groupby('sex')[r].count().to_dict())
    m=smf.ols(f'{r} ~ C(side) + C(sex)',df).fit()
    k='C(side)[T.side B]'
    print(' sex',m.params['C(sex)[T.male]'],'diff',m.params[k],'ci',m.conf_int().loc[k].values,'t',m.tvalues[k],'df',m.df_resid,'p',m.pvalues[k])
    ps.append(m.pvalues[k])
h=multipletests(ps,method='holm')[1]; print(ps,h,min(h))
