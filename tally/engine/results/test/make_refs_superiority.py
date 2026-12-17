# Reference values for the 'newcombe_5_bm' probability-of-superiority interval (superiority.mjs).
# Written independently of the JavaScript: the Brunner-Munzel (2000) variance and df in rank form (pooled and
# within-group midranks, not placements), checked against the R values in test/refs-superiority.json
# (brunnermunzel 2.0); Newcombe (2006) method 5 variance; roots by scipy.optimize.brentq; quantiles by scipy.stats.
# R was not installable in the session that wrote this (no network route to CRAN or the Ubuntu archive).
# Run: python3 test/make_refs_superiority.py > test/refs-superiority-py.json   (SciPy 1.18.1)
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os
import numpy as np
from scipy.stats import rankdata, t as tdist, norm
from scipy.optimize import brentq

HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, 'refs-superiority.json')))
rng = np.random.default_rng(20261119)
extra = {
    'near_ceiling_10_10': {'a': [round(v, 6) for v in rng.normal(0, 1, 10)], 'b': [round(v, 6) for v in rng.normal(2.6, 1, 10)]},
    'near_floor_12_6': {'a': [int(v) for v in rng.poisson(5, 12)], 'b': [int(v) for v in rng.poisson(1, 6)]},
    'sd_ratio_3_5_15': {'a': [round(v, 6) for v in rng.normal(0, 1, 15)], 'b': [round(v, 6) for v in rng.normal(1.5, 3, 5)]},
    'one_group_constant': {'a': [1, 1, 1, 1, 1], 'b': [0, 1, 2, 3, 4, 5]},
}

def bm(a, b):
    """theta = P(b > a) + 0.5 P(tie); variance and df from ranks (Brunner and Munzel 2000)."""
    a, b = np.asarray(a, float), np.asarray(b, float); n1, n2 = len(a), len(b)
    r = rankdata(np.concatenate([a, b])); r1, r2 = r[:n1], r[n1:]
    w1, w2 = rankdata(a), rankdata(b)
    th = (r2.mean() - (n2 + 1) / 2) / n1
    s1 = np.sum((r1 - w1 - r1.mean() + (n1 + 1) / 2) ** 2) / (n1 - 1)
    s2 = np.sum((r2 - w2 - r2.mean() + (n2 + 1) / 2) ** 2) / (n2 - 1)
    v1, v2 = s1 / (n1 * n2 ** 2), s2 / (n2 * n1 ** 2); v = v1 + v2
    df = v * v / (v1 * v1 / (n1 - 1) + v2 * v2 / (n2 - 1)) if v > 0 else math.nan
    return th, v, df

def vn5(t, m, n):
    ns = (m + n) / 2
    return t * (1 - t) / (m * n) * (1 + (ns - 1) * (1 - t) / (2 - t) + (ns - 1) * t / (1 + t))

def n5bm(a, b, level=0.95):
    m, n = len(b), len(a); th, v, df = bm(a, b)
    kappa = max(1.0, v / vn5(th, m, n)) if 0 < th < 1 else 1.0
    p = (1 + level) / 2
    q = tdist.ppf(p, max(df, 1.0)) if v > 0 else norm.ppf(p)
    # f(1) = 0 when th = 1 (and f(0) = 0 when th = 0): search inside, as in make_refs_superiority.R
    f = lambda x: (x - th) ** 2 - q * q * kappa * vn5(x, m, n)
    lo = 0.0 if th <= 0 else brentq(f, 0.0, min(th, 1 - 1e-9), xtol=1e-15, rtol=1e-15, maxiter=500)
    hi = 1.0 if th >= 1 else brentq(f, max(th, 1e-9), 1.0, xtol=1e-15, rtol=1e-15, maxiter=500)
    return th, v, df, kappa, q, [lo, hi]

num = lambda x: None if x is None or not math.isfinite(x) else x
out = {}
for cid, c in {**{k: {'a': v['a'], 'b': v['b']} for k, v in R.items()}, **extra}.items():
    th, v, df, kappa, q, ci = n5bm(c['a'], c['b'])
    if cid in R:  # the rank-form variance and df must equal R brunnermunzel
        rr = R[cid]
        if rr['se'] is not None: assert abs(math.sqrt(v) - rr['se']) < 1e-10 and abs(df - rr['df']) < 1e-8, cid
        assert abs(th - rr['estimate']) < 1e-12, cid
    out[cid] = {'a': c['a'], 'b': c['b'], 'estimate': th, 'var_bm': v, 'df': num(df), 'kappa': kappa, 'q': q,
                'newcombe_5_bm': ci, 'level90': n5bm(c['a'], c['b'], 0.90)[5]}
print(json.dumps(out, indent=0))
