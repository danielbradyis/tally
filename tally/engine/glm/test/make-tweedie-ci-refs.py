# Adds statsmodels' intervals to tweedie-ci-refs.json (job stats-g8-s1, 10 Dec 2026), after the engine answers were committed:
#   python -I make-tweedie-ci-refs.py tweedie-refs.json tweedie-ci-refs.json
# Each case: GLM(y, X, family=Tweedie(var_power=p, link=Log), offset, var_weights).fit(scale='X2', use_t=True, tol=1e-14),
# then conf_int(alpha=1 - level). Datasets, model terms and the factor coding (treatment against the first level) as tweedie-refs.json.
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, sys, platform
import numpy as np, scipy, statsmodels, statsmodels.api as sm

refs, out = sys.argv[1], sys.argv[2]
R = json.load(open(refs))
D = {d['id']: d for d in R['datasets']}
C = json.load(open(out))

def design(d):
    m, data = d['model'], d['data']
    cols = [np.ones(len(data[m['response']]))]
    for t in m['terms']:
        lv = (m.get('factors') or {}).get(t)
        if lv:
            for l in lv[1:]: cols.append(np.array([1.0 if str(v) == str(l) else 0.0 for v in data[t]]))
        else: cols.append(np.array(data[t], dtype=float))
    return np.column_stack(cols)

for c in C['cases']:
    d = D[c['dataset']]; m = d['model']; data = d['data']
    kw = {}
    if m.get('offset'): kw['offset'] = np.array(data[m['offset']], dtype=float)
    if m.get('weights'): kw['var_weights'] = np.array(data[m['weights']], dtype=float)
    fam = sm.families.Tweedie(var_power=c['power'], link=sm.families.links.Log())
    r = sm.GLM(np.array(data[m['response']], dtype=float), design(d), family=fam, **kw).fit(scale='X2', use_t=True, tol=1e-14, maxiter=2000)
    ci = np.asarray(r.conf_int(alpha=1 - c['level']))
    c['statsmodels'] = {'ci': [[float(a), float(b)] for a, b in ci], 'params': [float(v) for v in r.params], 'dfResidual': float(r.df_resid)}
C['versions'] = {'python': platform.python_version(), 'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}
C['settings'] = "GLM(...).fit(scale='X2', use_t=True, tol=1e-14); Tweedie link Log; var_weights for weights; conf_int(alpha=1 - level)"
json.dump(C, open(out, 'w'), indent=1); open(out, 'a').write('\n')
print('cases', len(C['cases']))
