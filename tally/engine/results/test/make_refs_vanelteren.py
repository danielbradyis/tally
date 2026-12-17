# Reference values for vanElterenInterval (tables.mjs), written from the formulas in README.md "van Elteren interval",
# independently of the JavaScript: placements from mid-ranks (Brunner and Munzel 2000 rank form), roots by scipy brentq,
# quantiles from scipy.stats. Run: python3 -I test/make_refs_vanelteren.py > test/refs-vanelteren-py.json
# MIT, Copyright (c) 2026 Daniel Brady.
import json
import numpy as np
from scipy import optimize, stats

def ranks_placements(y, x):
    y, x = np.asarray(y, float), np.asarray(x, float)
    allr = stats.rankdata(np.concatenate([y, x]))  # mid-ranks in the pooled stratum
    ry, rx = stats.rankdata(y), stats.rankdata(x)
    m, n = len(y), len(x)
    py = (allr[:m] - ry) / n          # share of x below each y, ties half
    px = 1 - (allr[m:] - rx) / m      # share of y above each x, ties half
    return py, px, py.mean()

def v_n5(t, m, n):
    ns = (m + n) / 2
    return t * (1 - t) / (m * n) * (1 + (ns - 1) * (1 - t) / (2 - t) + (ns - 1) * t / (1 + t))

def interval(strata, level=0.95, quantile='t'):
    parts = [(np.asarray(y, float), np.asarray(x, float)) for y, x in strata if len(y) * len(x) > 0]
    w = np.array([len(y) * len(x) / (len(y) + len(x) + 1) for y, x in parts]); c = w / w.sum()
    pl = [ranks_placements(y, x) for y, x in parts]
    th = np.array([t for _, _, t in pl])
    def pooled(side):  # within-stratum SS of that side's placements (size >= 2) plus SS of the single placements across strata
        ss, df, ones = 0.0, 0, []
        for q in pl:
            a = q[side]
            if len(a) >= 2: ss += np.sum((a - a.mean()) ** 2); df += len(a) - 1
            else: ones.append(a[0])
        if len(ones) >= 2: o = np.array(ones); ss += np.sum((o - o.mean()) ** 2); df += len(ones) - 1
        return (ss / df if df > 0 else np.nan), df
    (s2y, dfy), (s2x, dfx) = pooled(0), pooled(1)
    vbm = dfden = apy = apx = 0.0
    for k, (y, x) in enumerate(parts):
        m, n = len(y), len(x); py, px, _ = pl[k]
        if (m < 2 and dfy == 0) or (n < 2 and dfx == 0):
            vbm += c[k] ** 2 * v_n5(th[k], m, n); continue
        if m >= 2: ay = c[k] ** 2 * np.var(py, ddof=1) / m; vbm += ay; dfden += ay ** 2 / (m - 1)
        else: apy += c[k] ** 2 * s2y / m
        if n >= 2: ax = c[k] ** 2 * np.var(px, ddof=1) / n; vbm += ax; dfden += ax ** 2 / (n - 1)
        else: apx += c[k] ** 2 * s2x / n
    vbm += apy + apx
    if apy > 0: dfden += apy ** 2 / dfy
    if apx > 0: dfden += apx ** 2 / dfx
    est = float(np.clip(c @ th, 0, 1))
    if np.all(th == 1): est = 1.0
    if np.all(th == 0): est = 0.0
    v5 = lambda t: sum(c[k] ** 2 * v_n5(t, len(y), len(x)) for k, (y, x) in enumerate(parts))
    a = (1 + level) / 2
    df = vbm ** 2 / dfden if dfden > 0 else float('inf')
    inside = 0 < est < 1
    kappa = max(1.0, vbm / v5(est)) if inside and v5(est) > 0 else 1.0
    q = stats.t.ppf(a, max(df, 1)) if (quantile == 't' and inside and vbm > 0 and np.isfinite(df)) else stats.norm.ppf(a)
    if quantile == 't' and inside and vbm > 0 and not np.isfinite(df): q = stats.norm.ppf(a)
    f = lambda t: (t - est) ** 2 - q * q * kappa * v5(t)
    # at estimate 1 (or 0) f is 0 at the estimate itself, so the bracket stops just short of it
    lo = 0.0 if est <= 0 else optimize.brentq(f, 0, est - 1e-13 if est >= 1 else est, xtol=1e-15, rtol=1e-15)
    hi = 1.0 if est >= 1 else optimize.brentq(f, est + 1e-13 if est <= 0 else est, 1, xtol=1e-15, rtol=1e-15)
    return {'estimate': est, 'ci': [lo, hi], 'se': float(np.sqrt(vbm)), 'kappa': kappa, 'df': (df if np.isfinite(df) and vbm > 0 else None)}

rng = np.random.default_rng(20261119)
cases = {}
def add(name, strata, **kw):
    cases[name] = {'strata': [[list(map(float, y)), list(map(float, x))] for y, x in strata], **kw,
                   'expect': interval(strata, kw.get('level', 0.95))}
add('k2_continuous', [(rng.normal(0.8, 1, 6), rng.normal(0, 1, 7)), (rng.normal(1.5, 2, 12), rng.normal(0.5, 1, 9))])
add('k3_five_point_ties', [(rng.integers(1, 6, m), rng.integers(0, 4, n)) for m, n in [(5, 10), (10, 5), (6, 6)]])
add('k5_uneven_singleton', [(rng.integers(0, 4, m), rng.integers(0, 3, n)) for m, n in [(1, 4), (4, 1), (3, 10), (10, 3), (6, 6)]])
add('k3_one_separated', [([5, 6, 7], [1, 2]), (rng.normal(1, 1, 8), rng.normal(0, 1, 8)), ([2, 2, 3, 3], [2, 3, 3, 4])])
add('k2_all_separated', [([5, 6, 7], [1, 2]), ([9, 9], [1, 3, 4])])
add('k2_all_below', [([1, 2], [5, 6, 7]), ([0, 0, 1], [3, 4])])
add('k6_all_1_to_3', [(rng.normal(0.7, 2, 1), rng.normal(0, 1, 3)) for _ in range(6)])
add('k3_one_singleton_alone', [([4.0], [1.0, 2.0, 5.0]), ([3, 3, 4], [2, 3]), ([1, 5, 6, 2], [0, 4, 4])])
add('k4_binary', [(rng.integers(0, 2, m), rng.integers(0, 2, n)) for m, n in [(8, 6), (5, 9), (12, 12), (3, 4)]])
add('k3_level90', [(rng.poisson(3, m), rng.poisson(1.5, n)) for m, n in [(4, 6), (9, 7), (15, 15)]], level=0.9)
# the strata2 data of test/tables.test.mjs (REF.vanelteren): group 2 (y) against group 1 (x)
add('tables_test_strata2', [([7, 6, 9, 8, 6, 7], [3, 5, 4, 6, 5]), ([15, 13, 16, 12, 17], [10, 12, 11, 14]), ([3, 4, 2, 5, 4], [1, 2, 2, 3])])
add('k1_one_y_nothing_to_pool', [([3], [1, 2, 5, 6])])  # a group of 1 with nothing to pool: V_N5 plug-in
add('k1_single', [(rng.normal(0.5, 3, 10), rng.normal(0, 1, 30))])
print(json.dumps({'script': 'test/make_refs_vanelteren.py', 'scipy': __import__('scipy').__version__, 'numpy': np.__version__, 'cases': cases}, indent=1))
