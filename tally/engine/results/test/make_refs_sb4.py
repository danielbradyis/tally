# Reference values for statistics batch 4 (8 Dec 2026): curves (catalogue 10.6, 10.7, 10.8, 10.11, 10.18).
# Independent of Tally's code: each model is written here from its published equation and fitted by SciPy
# least_squares (Levenberg-Marquardt, xtol = ftol = gtol = 1e-15) from several starts near the generating values (and,
# for the segmental line, from every breakpoint of a fine grid); the lowest sum of squares wins. Standard errors from
# the analytic Jacobian at the solution, s^2 (J'J)^-1. Schild by statsmodels OLS; runs test P by enumerating every
# arrangement of the signs; replicates test by SciPy's F distribution.
# Run: <venv>/bin/python make_refs_sb4.py  (writes refs-sb4.json beside this file). MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os, itertools
import numpy as np, scipy, statsmodels
from scipy.optimize import least_squares
from scipy import stats
import statsmodels.api as sm

rng = np.random.default_rng(20261208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}}
LN10 = math.log(10)

def wrap(p):
    r = (p + math.pi) % (2 * math.pi) - math.pi
    return r + 2 * math.pi if r <= -math.pi else r

# model: (f(x, th) -> y, jac(x, th) -> n x p)
def sig(t): return 0.5 * (1 + np.tanh(-t / 2))   # 1 / (1 + exp(t)), stable

M = {}
M['LORENTZ'] = (lambda x, p: p[0] / (1 + ((x - p[1]) / p[2]) ** 2),
                lambda x, p: np.column_stack([1 / (1 + ((x - p[1]) / p[2]) ** 2),
                                              p[0] * 2 * (x - p[1]) / p[2] ** 2 / (1 + ((x - p[1]) / p[2]) ** 2) ** 2,
                                              p[0] * 2 * (x - p[1]) ** 2 / p[2] ** 3 / (1 + ((x - p[1]) / p[2]) ** 2) ** 2]))
def boltz(x, p): return p[0] + (p[1] - p[0]) * sig((p[2] - x) / p[3])
def boltzj(x, p):
    h = sig((p[2] - x) / p[3]); d = p[1] - p[0]; dh = -h * (1 - h)
    return np.column_stack([1 - h, h, d * dh / p[3], d * dh * (-(p[2] - x) / p[3] ** 2)])
M['BOLTZMANN'] = (boltz, boltzj)
def seg(x, p): return np.where(x < p[3], p[0] + p[1] * (x - p[3]), p[0] + p[2] * (x - p[3]))
def segj(x, p):
    L = x < p[3]
    return np.column_stack([np.ones_like(x), np.where(L, x - p[3], 0), np.where(L, 0, x - p[3]), np.where(L, -p[1], -p[2])])
M['SEGLINE'] = (seg, segj)
M['SINE'] = (lambda x, p: p[0] + p[1] * np.sin(2 * np.pi * x / p[2] + p[3]),
             lambda x, p: np.column_stack([np.ones_like(x), np.sin(2 * np.pi * x / p[2] + p[3]),
                                           -p[1] * np.cos(2 * np.pi * x / p[2] + p[3]) * 2 * np.pi * x / p[2] ** 2, p[1] * np.cos(2 * np.pi * x / p[2] + p[3])]))
def sd(x, p): return p[0] + p[1] * np.exp(-p[2] * x) * np.sin(2 * np.pi * x / p[3] + p[4])
def sdj(x, p):
    E = np.exp(-p[2] * x); th = 2 * np.pi * x / p[3] + p[4]
    return np.column_stack([np.ones_like(x), E * np.sin(th), -p[1] * x * E * np.sin(th), -p[1] * E * np.cos(th) * 2 * np.pi * x / p[3] ** 2, p[1] * E * np.cos(th)])
M['SINEDAMP'] = (sd, sdj)
M['LQ'] = (lambda x, p: np.exp(-(p[0] * x + p[1] * x * x)),
           lambda x, p: np.column_stack([-x * np.exp(-(p[0] * x + p[1] * x * x)), -x * x * np.exp(-(p[0] * x + p[1] * x * x))]))
M['VONB'] = (lambda x, p: p[0] * (1 - np.exp(-p[1] * (x - p[2]))),
             lambda x, p: np.column_stack([1 - np.exp(-p[1] * (x - p[2])), p[0] * (x - p[2]) * np.exp(-p[1] * (x - p[2])), -p[0] * p[1] * np.exp(-p[1] * (x - p[2]))]))
M['BINDTOTAL'] = (lambda x, p: p[0] * x / (p[1] + x) + p[2] * x,
                  lambda x, p: np.column_stack([x / (p[1] + x), -p[0] * x / (p[1] + x) ** 2, x]))
M['SAT1'] = (lambda x, p: p[0] * x / (p[1] + x), lambda x, p: np.column_stack([x / (p[1] + x), -p[0] * x / (p[1] + x) ** 2]))
def comp(x, p): return p[0] + (p[1] - p[0]) / (1 + 10 ** (x - p[2]))
def compj(x, p):
    h = 1 / (1 + 10 ** (x - p[2]))
    return np.column_stack([1 - h, h, (p[1] - p[0]) * h * (1 - h) * LN10])
M['COMPETE1'] = (comp, compj)
M['ASSOC'] = (lambda x, p: p[0] * (1 - np.exp(-p[1] * x)), lambda x, p: np.column_stack([1 - np.exp(-p[1] * x), p[0] * x * np.exp(-p[1] * x)]))
M['DISSOC'] = (lambda x, p: (p[0] - p[1]) * np.exp(-p[2] * x) + p[1],
               lambda x, p: np.column_stack([np.exp(-p[2] * x), 1 - np.exp(-p[2] * x), -(p[0] - p[1]) * x * np.exp(-p[2] * x)]))

def canon(name, p):
    p = list(p)
    if name == 'BOLTZMANN' and p[3] < 0: p = [p[1], p[0], p[2], -p[3]]
    if name in ('SINE', 'SINEDAMP'):
        if p[1] < 0: p[1] = -p[1]; p[-1] += math.pi
        p[-1] = wrap(p[-1])
    return p

def fit(name, x, y, starts):
    f, j = M[name]
    best = None
    for s in starts:
        try:
            r = least_squares(lambda p: f(x, p) - y, s, jac=lambda p: j(x, p), method='lm', xtol=1e-15, ftol=1e-15, gtol=1e-15, max_nfev=200000)
        except Exception:
            continue
        if np.all(np.isfinite(r.x)) and (best is None or r.cost < best.cost): best = r
    p = np.array(canon(name, best.x))
    res = y - f(x, p); rss = float(res @ res); n, k = len(x), len(p); df = n - k
    J = j(x, p); cov = rss / df * np.linalg.inv(J.T @ J)
    return {'estimates': p.tolist(), 'se': np.sqrt(np.diag(cov)).tolist(), 'cov': cov.tolist(), 'rss': rss, 'df': df, 'residuals': res.tolist()}

def jitter(p, k=12, s=0.15):
    p = np.array(p, float)
    return [p] + [p * (1 + s * rng.standard_normal(p.size)) for _ in range(k)]

def noisy(f, x, true, sd, rel=False):
    m = f(x, np.array(true, float))
    e = rng.standard_normal(x.size) * sd
    return np.round(m * (1 + e) if rel else m + e, 6)

forms = []
def add(name, x, true, sd, rel=False, starts=None):
    x = np.array(x, float); y = noisy(M[name][0], x, true, sd, rel)
    r = fit(name, x, y, starts(x, y) if starts else jitter(true))
    forms.append({'form': name, 'x': x.tolist(), 'y': y.tolist(), **{k: r[k] for k in ('estimates', 'se', 'rss', 'df')}})

xs = np.arange(0, 12.5, 0.5)
add('LORENTZ', xs, [3, 5, 1.2], 0.08)
add('LORENTZ', np.linspace(-4, 6, 21), [-12, 1.3, 0.8], 0.4)
add('BOLTZMANN', xs, [1, 5, 6, 1.5], 0.12)
add('BOLTZMANN', np.linspace(-80, 40, 25), [-100, -2, -30, -9], 3)
def segstarts(x, y):
    out = []
    for c in np.linspace(np.unique(x)[1], np.unique(x)[-2], 400):
        X = np.column_stack([np.ones_like(x), np.minimum(x - c, 0), np.maximum(x - c, 0)])
        b = np.linalg.lstsq(X, y, rcond=None)[0]; out.append((float(((y - X @ b) ** 2).sum()), [b[0], b[1], b[2], c]))
    out.sort(key=lambda t: t[0]); return [np.array(o[1]) for o in out[:10]]
add('SEGLINE', xs, [2, 0.5, 2, 5.3], 0.25, starts=segstarts)
add('SEGLINE', np.linspace(10, 40, 16), [50, -1.5, 0.2, 23.7], 1.0, starts=segstarts)
add('SINE', xs, [2, 1.5, 4.3, 0.7], 0.12)
add('SINE', np.linspace(0, 48, 25), [36.8, 0.6, 24, -2.1], 0.1)
add('SINEDAMP', xs, [2, 1.5, 0.1, 4.3, 0.7], 0.1)
add('SINEDAMP', np.linspace(0, 30, 31), [0, 10, 0.05, 7.5, 2.0], 0.5)
add('LQ', np.array([0, 1, 2, 3, 4, 5, 6, 8, 10], float), [0.2, 0.03], 0.05, rel=True)
add('LQ', np.array([0, 0, 2, 2, 4, 4, 6, 6, 8, 8], float), [0.35, 0.012], 0.06, rel=True)
add('VONB', np.arange(1, 16, 1.0), [60, 0.25, -0.8], 1.5)
add('VONB', np.array([1, 1, 2, 2, 3, 3, 4, 5, 6, 7, 9, 11], float), [420, 0.18, -0.3], 12)
add('BINDTOTAL', np.array([0.25, 0.5, 1, 2, 4, 8, 12, 16, 24, 32], float), [100, 3, 2], 2)
add('COMPETE1', np.arange(-11, -5.75, 0.5), [5, 100, -8.6], 2)
out['forms'] = forms

# 10.6 binding
bind = {}
x = np.array([0.5, 1, 2, 4, 8, 16, 32, 64], float); y = noisy(M['SAT1'][0], x, [103, 5.5], 2)
r = fit('SAT1', x, y, jitter([103, 5.5])); bind['saturation'] = {'x': x.tolist(), 'y': y.tolist(), 'Bmax': r['estimates'][0], 'Kd': r['estimates'][1], 'seBmax': r['se'][0], 'seKd': r['se'][1], 'rss': r['rss'], 'df': r['df']}
x = np.array([0.25, 0.5, 1, 2, 4, 8, 12, 16, 24, 32], float); y = noisy(M['BINDTOTAL'][0], x, [250, 1.5, 4], 4)
r = fit('BINDTOTAL', x, y, jitter([250, 1.5, 4])); bind['total'] = {'x': x.tolist(), 'y': y.tolist(), 'estimates': r['estimates'], 'se': r['se'], 'rss': r['rss']}
lx = np.arange(-11, -5.75, 0.5); y = noisy(M['COMPETE1'][0], lx, [300, 4200, -8.3], 80)
r = fit('COMPETE1', lx, y, jitter([300, 4200, -8.3])); L, Kd = 2.0, 0.7
tq = stats.t.ppf(0.975, r['df'])
bind['competitive'] = {'x': lx.tolist(), 'y': y.tolist(), 'radioligand': L, 'kd': Kd, 'estimates': r['estimates'], 'se': r['se'], 'rss': r['rss'],
    'IC50': 10 ** r['estimates'][2], 'logKi': r['estimates'][2] - math.log10(1 + L / Kd), 'Ki': 10 ** (r['estimates'][2] - math.log10(1 + L / Kd)),
    'KiLower': 10 ** (r['estimates'][2] - tq * r['se'][2] - math.log10(1 + L / Kd)), 'KiUpper': 10 ** (r['estimates'][2] + tq * r['se'][2] - math.log10(1 + L / Kd))}
t = np.array([0, 1, 2, 3, 5, 7, 10, 15, 20, 30, 45, 60], float); y = noisy(M['ASSOC'][0], t, [1000, 0.12], 15)
r = fit('ASSOC', t, y, jitter([1000, 0.12])); lig, koff = 2.0, 0.04; kob, skob = r['estimates'][1], r['se'][1]
bind['association'] = {'x': t.tolist(), 'y': y.tolist(), 'ligand': lig, 'koff': koff, 'Ymax': r['estimates'][0], 'kob': kob, 'seYmax': r['se'][0], 'seKob': skob, 'rss': r['rss'],
    'kon': (kob - koff) / lig, 'seKon': skob / lig, 'kd': koff / ((kob - koff) / lig), 'seKd': koff * lig * skob / (kob - koff) ** 2, 'halfTime': math.log(2) / kob}
y = noisy(M['DISSOC'][0], t, [900, 100, 0.08], 12)
r = fit('DISSOC', t, y, jitter([900, 100, 0.08]))
bind['dissociation'] = {'x': t.tolist(), 'y': y.tolist(), 'Y0': r['estimates'][0], 'NS': r['estimates'][1], 'koff': r['estimates'][2], 'se': r['se'], 'rss': r['rss'], 'halfLife': math.log(2) / r['estimates'][2]}
out['binding'] = bind

# 10.7 Schild (statsmodels OLS of log10(DR - 1) on log10[B])
schild = []
for B, DR in [([1e-8, 3e-8, 1e-7, 3e-7, 1e-6], [2.1, 4.3, 11.5, 29, 105]),
              ([1e-9, 1e-9, 1e-8, 1e-8, 1e-7, 1e-7, 1e-6], [1.6, 1.9, 5.2, 7.8, 41, 55, 380])]:
    X = sm.add_constant(np.log10(B)); Y = np.log10(np.array(DR) - 1); m = sm.OLS(Y, X).fit()
    a, b = m.params; tt = m.t_test((np.array([[0, 1.0]]), np.array([1.0])))
    d = Y - np.log10(B); ttp = stats.ttest_1samp(d, 0)
    schild.append({'antagonist': B, 'doseRatio': DR, 'slope': b, 'seSlope': m.bse[1], 'intercept': a, 'seIntercept': m.bse[0], 'pA2': a / b,
                   'slopeLower': m.conf_int()[1][0], 'slopeUpper': m.conf_int()[1][1], 'tOne': float(tt.tvalue.item()), 'pOne': float(tt.pvalue),
                   'pKB': d.mean(), 'sePKB': d.std(ddof=1) / math.sqrt(d.size), 'pKBLower': ttp.confidence_interval(0.95).low, 'pKBUpper': ttp.confidence_interval(0.95).high})
out['schild'] = schild

# 10.11 runs test (exact, by enumeration) and replicates test, on the residuals of a fitted Michaelis-Menten curve
def runs_count(s): return 1 + sum(1 for i in range(1, len(s)) if s[i] != s[i - 1])
def runs_p(R, m, n):
    N, le, tot = m + n, 0, 0
    for pos in itertools.combinations(range(N), m):
        s = [-1] * N
        for i in pos: s[i] = 1
        tot += 1; le += runs_count(s) <= R
    return le / tot
checks = []
for xr, bump in [([1, 1, 1, 2, 2, 2, 4, 4, 4, 8, 8, 8, 16, 16, 16], 0.6), ([0.5, 1, 1, 2, 3, 3, 5, 8, 8, 12, 16, 16, 20], 0.0)]:
    xr = np.array(xr, float); y = noisy(M['SAT1'][0], xr, [10, 3], 0.25) + np.where(xr == 4, bump, 0)
    r = fit('SAT1', xr, y, jitter([10, 3])); res = np.array(r['residuals'])
    order = np.argsort(xr, kind='stable'); s = [1 if res[i] > 0 else -1 for i in order if res[i] != 0]
    m_, n_ = s.count(1), s.count(-1); R = runs_count(s)
    groups = {}
    for xv, yv in zip(xr, y): groups.setdefault(xv, []).append(yv)
    sspe = sum(((np.array(g) - np.mean(g)) ** 2).sum() for g in groups.values()); k = len(groups); dfpe = len(xr) - k; dflof = k - 2
    sslof = r['rss'] - sspe; F = (sslof / dflof) / (sspe / dfpe)
    checks.append({'x': xr.tolist(), 'y': y.tolist(), 'Vm': r['estimates'][0], 'K': r['estimates'][1], 'rss': r['rss'], 'runs': R, 'positive': m_, 'negative': n_,
                   'pRuns': runs_p(R, m_, n_), 'ssPureError': sspe, 'dfPureError': dfpe, 'ssLackOfFit': sslof, 'dfLackOfFit': dflof, 'F': F, 'pF': stats.f.sf(F, dflof, dfpe)})
out['checks'] = checks

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb4.json'), 'w') as fh:
    json.dump(out, fh, indent=1)
print('ok')
