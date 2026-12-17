# Reference values for row 10.25 (a fitted nonlinear parameter against a stated value), written apart from nls.mjs.
# Run: python3 engine/nls/test/make_refs_paramtest.py  (NumPy, SciPy; writes refs-paramtest-py.json)
# The four-parameter log-logistic curve f = c + (d - c) / (1 + (x / e)^b) is fitted by scipy.optimize.least_squares
# (trust-region, numerical 3-point Jacobian); SE from s^2 (J'J)^-1; the Wald t and its p from scipy.stats.t; the
# extra sum-of-squares F from a second least_squares fit with the parameter held at the value, p from scipy.stats.f.
# Michaelis-Menten (Puromycin, treated; Bates and Watts 1988, table A1.3) the same way.
import json, os
import numpy as np
from scipy import optimize, stats
import scipy

here = os.path.dirname(os.path.abspath(__file__))
rules = json.load(open(os.path.join(here, '../../../docs/research/2026-11-16 R reference values/refs-rules.json')))['cases']
case = lambda cid: (next(c for c in rules if c['id'] == cid) if isinstance(rules, list) else rules[cid])['inputs']

def ll4(th, x):
    b, c, d, e = th
    with np.errstate(divide='ignore', over='ignore'):
        return c + (d - c) / (1 + np.where(x > 0, (x / e) ** b, 0.0 if b > 0 else np.inf))
def mm(th, x): return th[0] * x / (th[1] + x)

def fit(f, names, x, y, start, held=None):
    free = [i for i, n in enumerate(names) if not (held and n in held)]
    full = lambda u: np.array([held[n] if (held and n in held) else u[free.index(i)] for i, n in enumerate(names)], float)
    r = optimize.least_squares(lambda u: y - f(full(u), x), [start[i] for i in free], jac='3-point', xtol=1e-15, ftol=1e-15, gtol=1e-15, max_nfev=20000)
    return full(r.x), float((r.fun ** 2).sum()), r.jac

def tests(f, names, x, y, start, asks):
    x, y = np.asarray(x, float), np.asarray(y, float)
    th, rss, J = fit(f, names, x, y, start); df = len(x) - len(names)
    se = np.sqrt(np.diag(rss / df * np.linalg.inv(J.T @ J)))
    out = {'estimates': dict(zip(names, map(float, th))), 'se': dict(zip(names, map(float, se))), 'rss': rss, 'df': df, 'tests': []}
    for name, value in asks:
        i = names.index(name); t = (th[i] - value) / se[i]
        th0, rss0, _ = fit(f, names, x, y, list(th), {name: value})
        F = (rss0 - rss) / (rss / df)
        one = {'parameter': name, 'value': value, 'wald_t': float(t), 'wald_p': float(2 * stats.t.sf(abs(t), df)), 'rss0': rss0, 'F': float(F), 'profile_p': float(stats.f.sf(F, 1, df))}
        if th[i] > 0 and value > 0:
            tl = np.log(th[i] / value) / (se[i] / th[i]); one['log_t'] = float(tl); one['log_p'] = float(2 * stats.t.sf(abs(tl), df))
        out['tests'].append(one)
    return out

rye = case('G3.ryegrass.1')
puro_x = [0.02, 0.02, 0.06, 0.06, 0.11, 0.11, 0.22, 0.22, 0.56, 0.56, 1.10, 1.10]
puro_y = [76, 47, 97, 107, 123, 139, 159, 152, 191, 201, 207, 200]
out = {'made_by': 'make_refs_paramtest.py', 'versions': {'scipy': scipy.__version__, 'numpy': np.__version__},
  'ryegrass': {'model': 'LL4', 'x': rye['conc'], 'y': rye['rootl'], **tests(ll4, ['b', 'c', 'd', 'e'], rye['conc'], rye['rootl'], [3, 0.5, 7.8, 3], [('e', 3.5), ('e', 2.5), ('b', 1.0), ('b', 3.0), ('c', 0.0), ('d', 8.0), ('d', 7.0)])},
  'puromycin': {'model': 'MM', 'x': puro_x, 'y': puro_y, **tests(mm, ['Vm', 'K'], puro_x, puro_y, [200, 0.05], [('K', 0.05), ('K', 0.1), ('Vm', 200.0), ('Vm', 230.0)])}}
json.dump(out, open(os.path.join(here, 'refs-paramtest-py.json'), 'w'), indent=1)
for k in ['ryegrass', 'puromycin']:
    print(k, {n: round(v, 5) for n, v in out[k]['estimates'].items()}, 'rss', round(out[k]['rss'], 6), 'df', out[k]['df'])
    for t in out[k]['tests']: print('  ', t['parameter'], t['value'], 'wald p', round(t['wald_p'], 5), 'F', round(t['F'], 4), 'profile p', round(t['profile_p'], 5))
