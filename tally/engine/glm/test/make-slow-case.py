# Remakes the expected values in slow-case.json: python3 make-slow-case.py   (SciPy 1.18.1)
# Two complementary log-log fits (0/1 outcome, three predictors, a wide offset) from the reviewers'
# random sweeps of 19 November 2026, on which Fisher scoring creeps (step ratio up to 0.97). The
# reference is the likelihood maximised directly: BFGS, Nelder-Mead, then a root of the score
# equations to 1e-13. No model-fitting code is used.
import json, os
import numpy as np
from scipy import optimize
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'slow-case.json')
doc = json.load(open(path))
for c in doc['cases']:
    d, m = c['data'], c['model']
    y = np.array(d[m['response']], float); off = np.array(d[m['offset']]); X = np.column_stack([np.ones(len(y))] + [d[k] for k in m['terms']])
    def nll(b):
        t = np.exp(X @ b + off)
        return -np.sum(np.where(y == 1, np.log(-np.expm1(-t)), -t))
    def score(b):
        t = np.exp(X @ b + off)
        return X.T @ np.where(y == 1, t * np.exp(-t) / -np.expm1(-t), -t)
    r = optimize.minimize(nll, np.zeros(X.shape[1]), method='BFGS', options=dict(gtol=1e-10))
    r = optimize.minimize(nll, r.x, method='Nelder-Mead', options=dict(xatol=1e-12, fatol=1e-14, maxiter=100000, maxfev=100000))
    s = optimize.root(score, r.x, method='hybr', tol=1e-13)
    assert np.max(np.abs(score(s.x))) < 1e-9 and nll(s.x) <= r.fun + 1e-12
    c['expect'] = dict(coefficients=[float(v) for v in s.x], negLogLik=float(nll(s.x)))
    print(c['id'], s.x, nll(s.x))
json.dump(doc, open(path, 'w'), indent=1)
