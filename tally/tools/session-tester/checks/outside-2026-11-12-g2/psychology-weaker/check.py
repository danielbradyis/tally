import pandas as pd, numpy as np, statsmodels.formula.api as smf
d=pd.read_csv('data.tsv',sep='\t'); d['change']=d.end-d.start
g=d.groupby('side')
print(g.size()); print(g.end.mean()); print(g.end.std(ddof=1)); print(g.end.median()); print(g.end.min(),g.end.max())
m=g.end.mean(); print('6',m['side B']-m['side A'])
print('7',g.start.mean()); c=g.change.mean(); print('8',c); print('9',c['side B']-c['side A'])
f=smf.ols('end~C(side)+start',d).fit(); print('10',f.params)
s=g.start; sp=np.sqrt(((s.var(ddof=1)*(s.size()-1)).sum())/(len(d)-2))
print('11',(s.mean()['side B']-s.mean()['side A'])/sp)
