# Second reference for results/mixed.mjs: statsmodels MixedLM (REML) on the same seeded data as refs-mixed.json.
# Run from tally/engine/results/test: python3 make_refs_mixed_sm.py -> refs-mixed-sm.json (statsmodels 0.15.0).
import json, numpy as np, pandas as pd, statsmodels.formula.api as smf
R = json.load(open('refs-mixed.json')); out = {}
def fit(formula, df, group):
    m = smf.mixedlm(formula, df, groups=df[group]).fit(reml=True, method=['powell', 'bfgs'], maxiter=5000)
    return {'fe': m.fe_params.tolist(), 'names': list(m.fe_params.index), 'varGroup': float(m.cov_re.iloc[0, 0]), 'sigma2': float(m.scale), 'llf': float(m.llf)}
a = pd.DataFrame(R['A']['data']).dropna(subset=['y']); a['t'] = a['t'].astype(str)
out['A'] = fit("y ~ C(g, Treatment('chow')) * t + start", a, 's')
d = pd.DataFrame(R['D']['data']); out['D'] = fit("y ~ C(g, Treatment('ctrl'))", d, 'h')
e = pd.DataFrame(R['E']['data']); out['E'] = fit("y ~ C(g, Treatment('veh'))", e, 'h')
json.dump(out, open('refs-mixed-sm.json', 'w'), indent=1)
