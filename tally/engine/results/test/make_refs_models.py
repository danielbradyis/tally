# References for models.mjs from statsmodels 0.15.0 and SciPy 1.18.1 (the R numbers are in the test,
# copied from r-check/output.txt). Run: python3 make_refs_models.py > refs-models.json
import json, sys, numpy as np, pandas as pd
import statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm
from scipy import stats
D = sys.argv[1] if len(sys.argv) > 1 else '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/'
b = pd.read_csv(D + 'ex2b-tag-rnai.csv'); b['lr'] = np.log(b.TAG_ug / b.protein_ug)
drop = ['B01', 'B08', 'B15', 'B30']          # unbalanced: four samples removed
u = b[~b['sample'].isin(drop)].copy(); u['batch'] = u.batch.astype(str)
f2 = smf.ols('lr ~ C(genotype) * C(sex) + C(batch)', u).fit()
f3 = smf.ols('lr ~ C(genotype, Sum) * C(sex, Sum) + C(batch, Sum)', u).fit()
t2, t3 = anova_lm(f2, typ=2), anova_lm(f3, typ=3)
row = lambda t, k: {'F': float(t.loc[k, 'F']), 'p': float(t.loc[k, 'PR(>F)'])}
out = {'unbalanced': {'drop': drop,
  'type2': {'genotype': row(t2, 'C(genotype)'), 'sex': row(t2, 'C(sex)'), 'interaction': row(t2, 'C(genotype):C(sex)'), 'batch': row(t2, 'C(batch)')},
  'type3': {'genotype': row(t3, 'C(genotype, Sum)'), 'sex': row(t3, 'C(sex, Sum)'), 'interaction': row(t3, 'C(genotype, Sum):C(sex, Sum)'), 'batch': row(t3, 'C(batch, Sum)')}}}
fem = b[b.sex == 'F']; g = {k: fem[fem.genotype == k].lr.values for k in ['Cg>+', '+>lipX-RNAi', 'Cg>lipX-RNAi']}
w = []
for c in ['Cg>+', '+>lipX-RNAi']:
    r = stats.ttest_ind(g['Cg>lipX-RNAi'], g[c], equal_var=False); ci = r.confidence_interval(0.95)
    w.append({'control': c, 't': float(r.statistic), 'df': float(r.df), 'p': float(r.pvalue), 'ratio': float(np.exp(g['Cg>lipX-RNAi'].mean() - g[c].mean())), 'lo': float(np.exp(ci.low)), 'hi': float(np.exp(ci.high))})
out['welchFemales'] = w
out['meta'] = {'scipy': __import__('scipy').__version__, 'statsmodels': __import__('statsmodels').__version__, 'data': 'invented fly examples (seed 20261117), not measured'}
print(json.dumps(out, indent=1))
