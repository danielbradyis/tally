# Reference values for statistics batch 3 (8 Dec 2026; file name sb2 for the second batch built in this session):
# typical error (6.8), Box-Cox (8.20), cell counts (11.4), MPN (11.9), decision curve (13.14), RERI (13.16).
# Independent of Tally's code: NumPy, SciPy and statsmodels. Run: python make_refs_sb2.py (writes refs-sb2.json).
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os
import numpy as np, scipy, statsmodels
from scipy import stats, optimize
import statsmodels.api as sm

rng = np.random.default_rng(81208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}}

# 6.8 typical error (Hopkins 2000)
t1 = np.round(rng.normal(50, 8, 14), 2); t2 = np.round(t1 + rng.normal(0.5, 1.5, 14), 2)
d = t2 - t1; n = d.size; df = n - 1; te = d.std(ddof=1) / math.sqrt(2)
ci = [te * math.sqrt(df / stats.chi2.ppf(0.975, df)), te * math.sqrt(df / stats.chi2.ppf(0.025, df))]
tl = (np.log(t2) - np.log(t1)).std(ddof=1) / math.sqrt(2)
tq = stats.t.ppf(0.975, df) * d.std(ddof=1) / math.sqrt(n)
trt = rng.normal(5, 4, 20); ctl = rng.normal(1, 2.5, 18)
out['te'] = {'trial1': t1.tolist(), 'trial2': t2.tolist(), 'te': te, 'ci': ci, 'cv': 100 * (math.exp(tl) - 1),
             'cvCi': [100 * (math.exp(tl * math.sqrt(df / stats.chi2.ppf(0.975, df))) - 1), 100 * (math.exp(tl * math.sqrt(df / stats.chi2.ppf(0.025, df))) - 1)],
             'meanChange': d.mean(), 'meanCi': [d.mean() - tq, d.mean() + tq], 'swc': 0.2 * t1.std(ddof=1),
             'treatment': trt.tolist(), 'control': ctl.tolist(), 'sdIr': math.sqrt(trt.std(ddof=1) ** 2 - ctl.std(ddof=1) ** 2)}

# 8.20 Box-Cox: one column (SciPy) and a model response (profile likelihood with statsmodels OLS)
y1 = rng.lognormal(1, 0.6, 40)
lam1, (lo1, hi1) = stats.boxcox(y1, alpha=0.05)[1:]
x = rng.uniform(0, 10, 50); y2 = (2 + 0.5 * x + rng.normal(0, 0.4, 50)) ** 2
X = sm.add_constant(x)
def llf(l):
    z = np.log(y2) if abs(l) < 1e-12 else (y2 ** l - 1) / l
    rss = sm.OLS(z, X).fit().ssr
    return -len(y2) / 2 * math.log(rss / len(y2)) + (l - 1) * np.log(y2).sum()
r = optimize.minimize_scalar(lambda l: -llf(l), bounds=(-5, 5), method='bounded', options={'xatol': 1e-12})
lam2 = r.x; cut = llf(lam2) - stats.chi2.ppf(0.95, 1) / 2
lo2 = optimize.brentq(lambda l: llf(l) - cut, -5, lam2, xtol=1e-12); hi2 = optimize.brentq(lambda l: llf(l) - cut, lam2, 5, xtol=1e-12)
out['boxcox'] = {'y1': y1.tolist(), 'lambda1': lam1, 'ci1': [lo1, hi1], 'llf1': stats.boxcox_llf(lam1, y1),
                 'x': x.tolist(), 'y2': y2.tolist(), 'lambda2': lam2, 'ci2': [lo2, hi2]}

# 11.4 cell counts
sq = [52, 47, 55, 49]; tm = np.array([0, 24, 48, 72, 96.]); cnt = 1e5 * np.exp(0.03 * tm) * np.exp(rng.normal(0, 0.05, 5))
lr = stats.linregress(tm, np.log(cnt)); tq = stats.t.ppf(0.975, 3)
L, D = 180, 20; p = L / (L + D); z = stats.norm.ppf(0.975)
lo, hi = sm.stats.proportion_confint(L, L + D, alpha=0.05, method='wilson')
out['cells'] = {'squares': sq, 'dilution': 2, 'cellsPerMl': np.mean(sq) * 2 * 1e4, 'live': L, 'dead': D, 'viability': p, 'viabilityCi': [lo, hi],
                'passages': [{'seeded': 5e5, 'harvested': 2.1e6}, {'seeded': 5e5, 'harvested': 1.7e6}],
                'pd': [math.log2(2.1e6 / 5e5), math.log2(1.7e6 / 5e5)], 'counts': {'t1': 0, 'n1': 2e5, 't2': 48, 'n2': 7.5e5},
                'td2': 48 * math.log(2) / math.log(7.5e5 / 2e5), 'times': tm.tolist(), 'curveCounts': cnt.tolist(),
                'tdCurve': math.log(2) / lr.slope, 'tdCi': [math.log(2) / (lr.slope + tq * lr.stderr), math.log(2) / (lr.slope - tq * lr.stderr)],
                'seedVolume': 3e5 / (np.mean(sq) * 2 * 1e4)}

# 11.9 MPN: maximum likelihood by brentq on the score
def mpn(levels):
    nv = sum(n * v for n, p, v in levels)
    score = lambda ll: sum(p * v / (1 - math.exp(-math.exp(ll) * v)) for n, p, v in levels if p) - nv
    lam = math.exp(optimize.brentq(score, -30, 30, xtol=1e-14))
    I = sum(n * v * v * math.exp(-lam * v) / (1 - math.exp(-lam * v)) for n, p, v in levels)
    se = 1 / (lam * math.sqrt(I)); z = stats.norm.ppf(0.975)
    return lam, [lam * math.exp(-z * se), lam * math.exp(z * se)]
mp = []
for pat in [(3, 1, 0), (2, 0, 0), (3, 2, 1), (3, 3, 0), (1, 0, 0)]:
    lv = [(3, pat[0], 0.1), (3, pat[1], 0.01), (3, pat[2], 0.001)]; lam, ci = mpn(lv)
    mp.append({'levels': [{'tubes': a, 'positive': b, 'volume': c} for a, b, c in lv], 'mpn': lam, 'ci': ci})
lv = [(5, 5, 10), (5, 3, 1), (5, 1, 0.1)]; lam, ci = mpn(lv)
mp.append({'levels': [{'tubes': a, 'positive': b, 'volume': c} for a, b, c in lv], 'mpn': lam, 'ci': ci})
out['mpn'] = mp

# 13.14 decision curve
yy = rng.binomial(1, 0.3, 200); risk = np.clip(0.3 + 0.25 * (yy - 0.3) + rng.normal(0, 0.15, 200), 0, 1)
th = [0.05, 0.1, 0.2, 0.3, 0.5, 0.8]; prev = yy.mean(); rows = []
for pt in th:
    tp = int(((risk >= pt) & (yy == 1)).sum()); fp = int(((risk >= pt) & (yy == 0)).sum())
    rows.append({'nb': tp / 200 - fp / 200 * pt / (1 - pt), 'all': prev - (1 - prev) * pt / (1 - pt)})
out['dca'] = {'outcome': yy.tolist(), 'risk': risk.tolist(), 'thresholds': th, 'rows': rows}

# 13.16 RERI: statsmodels Logit, then the delta method with numerical gradients
N = 600; a = rng.binomial(1, 0.4, N); b = rng.binomial(1, 0.5, N); age = rng.normal(0, 1, N)
eta = -2 + 0.6 * a + 0.5 * b + 0.5 * a * b + 0.3 * age; yv = rng.binomial(1, 1 / (1 + np.exp(-eta)))
Xr = np.column_stack([np.ones(N), a, b, a * b, age]); f = sm.Logit(yv, Xr).fit(disp=0, tol=1e-12)
bb = f.params[1:4]; V = f.cov_params()[1:4, 1:4]
def fun(bv):
    r11, r10, r01 = math.exp(bv.sum()), math.exp(bv[0]), math.exp(bv[1])
    R = r11 - r10 - r01 + 1
    return np.array([R, R / r11, math.log((r11 - 1) / (r10 + r01 - 2))])
f0 = fun(bb); G = np.zeros((3, 3)); h = 1e-6
for j in range(3):
    e = np.zeros(3); e[j] = h; G[:, j] = (fun(bb + e) - fun(bb - e)) / (2 * h)
se = np.sqrt(np.diag(G @ V @ G.T)); z = stats.norm.ppf(0.975)
out['reri'] = {'outcome': yv.tolist(), 'a': a.tolist(), 'b': b.tolist(), 'age': age.tolist(), 'coef': f.params.tolist(),
               'estimates': {'a': bb[0], 'b': bb[1], 'ab': bb[2]}, 'covariance': V.tolist(),
               'reri': f0[0], 'reriCi': [f0[0] - z * se[0], f0[0] + z * se[0]], 'ap': f0[1], 'apCi': [f0[1] - z * se[1], f0[1] + z * se[1]],
               's': math.exp(f0[2]), 'sCi': [math.exp(f0[2] - z * se[2]), math.exp(f0[2] + z * se[2])]}

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb2.json'), 'w'), indent=1)
print('ok', lam1, lam2, [m['mpn'] for m in mp])
