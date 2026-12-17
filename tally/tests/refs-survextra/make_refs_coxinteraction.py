# Independent reference for the coxinteraction walk and page test (job survival extras, 5 Dec 2026): statsmodels 0.15.0 PHReg
# (Breslow-Efron: ties="efron") on refs-threefactor.json times[0] without Diet: time ~ sex + treatment + sex:treatment, f and ctl the
# reference levels. Ratio of hazard ratios exp(b_int); each simple effect (treatment within each sex) by refitting with that sex as the
# reference; likelihood-ratio tests by dropping the term; profile-likelihood 95% limits by root finding on 2(llmax - ll(b fixed)) = 3.8415.
# Run from tally/: python3 tests/refs-survextra/make_refs_coxinteraction.py   MIT License, Copyright (c) 2026 Daniel Brady.
import json, os, numpy as np
from scipy.optimize import brentq
from scipy.stats import chi2
from statsmodels.duration.hazard_regression import PHReg
here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(here, '..', '..', 'engine', 'results', 'test', 'refs-threefactor.json')))['times'][0]['data']
t, e = np.array(d['t'], float), np.array(d['e'], int)
def design(ref_sex):
    s = np.array([1.0 if v != ref_sex else 0.0 for v in d['B']]); a = np.array([1.0 if v == 'trt' else 0.0 for v in d['A']])
    return np.column_stack([s, a, s * a])
def ll(X, offset=None, start=None):
    m = PHReg(t, X, status=e, ties='efron', offset=offset).fit(start_params=start); return m.llf, m.params
def edge(f, b, step):   # the first point, in steps of 0.1 from the estimate, where the profile crosses the limit
    x = b
    while f(x + step) < 0: x += step
    return brentq(f, x, x + step) if step > 0 else brentq(f, x + step, x)
def term(X, j):
    full, b = ll(X); rest = np.delete(X, j, axis=1); red, _ = ll(rest); lr = 2 * (full - red)
    prof = lambda v: 2 * (full - ll(rest, offset=v * X[:, j], start=np.delete(b, j))[0]) - chi2.ppf(0.95, 1)
    lo = edge(prof, b[j], -0.1); hi = edge(prof, b[j], 0.1)
    return {'coef': b[j], 'hr': float(np.exp(b[j])), 'lower': float(np.exp(lo)), 'upper': float(np.exp(hi)), 'lr': lr, 'p': float(chi2.sf(lr, 1))}
out = {'tool': 'statsmodels 0.15.0 PHReg, ties efron', 'interaction': term(design('f'), 2), 'treatmentIn': {'f': term(design('f'), 1), 'm': term(design('m'), 1)}}
ps = sorted([(out['treatmentIn'][k]['p'], k) for k in 'fm']); run = 0
for r, (p, k) in enumerate(ps): run = max(run, min(1, (2 - r) * p)); out['treatmentIn'][k]['pHolm'] = run
json.dump(out, open(os.path.join(here, 'refs-coxinteraction.json'), 'w'), indent=1); print(json.dumps(out, indent=1))
