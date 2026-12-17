# Reference values for row 6.5 (rank-biserial correlation, Cliff's delta), written apart from superiority.mjs.
# Run: python3 engine/results/test/make_refs_rankbiserial.py  (NumPy, SciPy; writes refs-rankbiserial-py.json)
# Estimates come from SciPy's own routines: mannwhitneyu (U), somersd (Somers' D of the values on the group, which is
# Cliff's delta) and wilcoxon (the signed-rank sum). Intervals: Cliff's from the published formulas with NumPy sums
# over the sign matrix; the matched-pairs score interval by brentq roots of the score equation (not the closed form);
# Fisher z directly.
import json, os
import numpy as np
from scipy import stats, optimize
import scipy

here = os.path.dirname(os.path.abspath(__file__))
sup = json.load(open(os.path.join(here, 'refs-superiority.json')))
out = {'made_by': 'make_refs_rankbiserial.py', 'versions': {'scipy': scipy.__version__, 'numpy': np.__version__}, 'two': {}, 'paired': {}}

def cliff(y, x, level=0.95):
    y, x = np.asarray(y, float), np.asarray(x, float); n, m = len(y), len(x)
    D = np.sign(y[:, None] - x[None, :]); d = D.mean()
    s2 = (m * m * ((D.mean(axis=1) - d) ** 2).sum() + n * n * ((D.mean(axis=0) - d) ** 2).sum() - ((D - d) ** 2).sum()) / (n * m * (n - 1) * (m - 1))
    v = max(s2, (1 - d * d) / (n * m - 1)); z = stats.t.ppf((1 + level) / 2, n + m - 2)   # t on n + m - 2 df (fix round, 29 Nov 2026)
    if abs(d) >= 1 or v <= 0: return d, s2, v, None
    k = z * np.sqrt(v) * np.sqrt((1 - d * d) ** 2 + z * z * v); den = 1 - d * d + z * z * v
    return d, s2, v, [(d - d ** 3 - k) / den, (d - d ** 3 + k) / den]

# published example: the documented example of R effsize cliff.delta (numbers only): -0.25, [-0.7265846, 0.3890062]
_t, _c = [10, 10, 20, 20, 20, 30, 30, 30, 40, 50], [10, 20, 30, 40, 40, 50]; _d, _, _, _ci = cliff(_t, _c)
assert abs(_d + 0.25) < 1e-12 and abs(_ci[0] + 0.7265846) < 5e-8 and abs(_ci[1] - 0.3890062) < 5e-8, _ci
out['published'] = {'effsize_example': {'treatment': _t, 'control': _c, 'delta': -0.25, 'ci': [-0.7265846, 0.3890062], 'quantile_df': 14}}
for cid in ['continuous_5_5', 'continuous_8_12', 'ties_five_point', 'ties_poisson', 'ties_30_30', 'separated']:
    c = sup[cid]; a, b = c['a'], c['b']   # the engine's order: second group (b) against the first (a)
    U = stats.mannwhitneyu(b, a, alternative='two-sided').statistic
    som = stats.somersd([0] * len(a) + [1] * len(b), a + b).statistic
    d, s2, v, ci = cliff(b, a); _, _, _, ci90 = cliff(b, a, 0.90)
    out['two'][cid] = {'a': a, 'b': b, 'U_scipy': float(U), 'r_from_U': float(2 * U / (len(a) * len(b)) - 1), 'somers_d_scipy': float(som),
                       'cliff_unbiased_variance': float(s2), 'cliff_variance_used': float(v), 'cliff_ci': ci and [float(t) for t in ci], 'cliff_ci_90': ci90 and [float(t) for t in ci90]}

def paired(d, level=0.95):
    d = np.asarray(d, float); nz = d[d != 0]; n = len(nz)
    w = stats.wilcoxon(nz, alternative='greater', method='approx', correction=False)   # statistic: the sum of the ranks of the positive differences
    tplus = float(w.statistic); total = n * (n + 1) / 2; p = tplus / total; r = 2 * p - 1
    res = {'d': [float(t) for t in d], 'n': n, 'zeros': int(len(d) - n), 't_plus_scipy': tplus, 'r': float(r)}
    v0 = (2 * n + 1) / (6 * n * (n + 1)); z = stats.norm.ppf((1 + level) / 2)
    res['fisher_z'] = None if abs(r) >= 1 else [float(np.tanh(np.arctanh(r) - z * 2 * np.sqrt(v0))), float(np.tanh(np.arctanh(r) + z * 2 * np.sqrt(v0)))]
    def roots(q, kap):
        f = lambda t: (p - t) ** 2 - q * q * kap * 4 * t * (1 - t) * v0
        lo = 0.0 if p <= 0 else optimize.brentq(f, 0, p if p < 1 else 1 - 1e-9, xtol=1e-15, rtol=1e-15)   # at p = 1 the equation also holds at t = 1 itself
        hi = 1.0 if p >= 1 else optimize.brentq(f, p if p > 0 else 1e-9, 1, xtol=1e-15, rtol=1e-15)
        return [float(2 * lo - 1), float(2 * hi - 1)]
    res['score'] = roots(z, 1.0)
    if 0 < p < 1:
        S = nz[:, None] + nz[None, :]; H = (S > 0) + 0.5 * (S == 0); np.fill_diagonal(H, 0)
        h1 = H.sum(axis=1) / (n - 1); vu = 4 * h1.var(ddof=1) / n; kap = max(1.0, vu / (4 * p * (1 - p) * v0))
        res['kappa'] = float(kap); res['score_u'] = roots(stats.t.ppf((1 + level) / 2, n - 1), kap)
    else:
        res['kappa'] = 1.0; res['score_u'] = res['score']
    return res

rng = np.random.default_rng(20261128)
sets = {'normal_12': rng.normal(0.6, 1, 12), 'skew_9': np.exp(rng.normal(0, 1, 9)) - 1.2, 'ties_zeros_15': np.round(rng.normal(0.5, 1.5, 15)),
        'mixture_20': np.where(rng.random(20) < 0.8, rng.normal(1, 0.2, 20), rng.normal(-3, 0.5, 20)), 'all_positive_6': np.abs(rng.normal(1, 1, 6)) + 0.1,
        'small_3': np.array([1.5, -0.5, 2.0])}
for k, d in sets.items():
    out['paired'][k] = paired(np.round(d, 6)); out['paired'][k]['score_u_90'] = paired(np.round(d, 6), 0.90)['score_u']
json.dump(out, open(os.path.join(here, 'refs-rankbiserial-py.json'), 'w'), indent=1)
print({k: (round(v['r_from_U'], 4), v['cliff_ci']) for k, v in out['two'].items()})
print({k: (v['n'], v['zeros'], round(v['r'], 4), round(v['kappa'], 3), v['score_u']) for k, v in out['paired'].items()})
