# Reference values for statistics batch 5 (8 Dec 2026; file name sb3, the third batch built in this session): Hsu MCB
# (5.21), actuarial life table (12.8), row and column summaries and transforms (1.6), Table 1 (1.22), data checks (1.15).
# Independent of Tally's code: NumPy, SciPy and pandas. Run: python make_refs_sb3.py (writes refs-sb3.json).
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os
import numpy as np, scipy, pandas as pd
from scipy import stats

rng = np.random.default_rng(31208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'pandas': pd.__version__}}

# 5.21 Hsu MCB: one-sided Dunnett critical values by scipy.stats.multivariate_t (Genz), then the constrained intervals
def dcrit(ni, others, df, level):
    lam = np.sqrt(np.array(others) / (ni + np.array(others))); R = np.outer(lam, lam); np.fill_diagonal(R, 1)
    mv = stats.multivariate_t(loc=np.zeros(len(others)), shape=R, df=df)
    f = lambda d: mv.cdf(np.full(len(others), d), maxpts=5_000_000, random_state=1) - level
    from scipy.optimize import brentq
    return brentq(f, 0.5, 6, xtol=1e-7)
def mcb(groups, level=0.95):
    k = len(groups); n = np.array([len(g) for g in groups]); m = np.array([np.mean(g) for g in groups]); df = n.sum() - k
    s = math.sqrt(sum(((np.array(g) - np.mean(g)) ** 2).sum() for g in groups) / df)
    d = [dcrit(n[i], [n[j] for j in range(k) if j != i], df, level) for i in range(k)]
    se = lambda i, j: s * math.sqrt(1 / n[i] + 1 / n[j])
    up = [max(0, min(m[i] - m[j] + d[i] * se(i, j) for j in range(k) if j != i)) for i in range(k)]
    G = [i for i in range(k) if up[i] > 0]
    lo = [0 if G == [i] else min(0, min(m[i] - m[j] - d[j] * se(i, j) for j in G if j != i)) for i in range(k)]
    return {'groups': [list(map(float, g)) for g in groups], 'crit': d, 'lower': lo, 'upper': up, 'sd': s}
out['mcb'] = [mcb([np.round(rng.normal(mu, 2, 6), 2) for mu in (10, 12, 13.5, 11)]),
              mcb([np.round(rng.normal(mu, 1.5, nn), 2) for mu, nn in ((20, 5), (21, 8), (23, 6))])]

# 12.8 actuarial life table
t = np.round(rng.exponential(30, 60), 1); e = rng.binomial(1, 0.75, 60); br = [0, 10, 20, 30, 40, 60, 80]
rows = []; nE = len(t); S = 1; gw = 0
for j, b0 in enumerate(br):
    b1 = br[j + 1] if j + 1 < len(br) else np.inf
    inn = (t >= b0) & (t < b1); d = int((inn & (e == 1)).sum()); w = int((inn & (e == 0)).sum())
    ne = nE - w / 2; q = d / ne if ne > 0 else 0; p = 1 - q; Sp = S; S = Sp * p
    if ne > 0 and p > 0: gw += q / (ne * p)
    width = b1 - b0 if np.isfinite(b1) else None
    rows.append({'entering': nE, 'events': d, 'withdrawn': w, 'q': q, 'S': S, 'se': S * math.sqrt(gw), 'density': Sp * q / width if width else None,
                 'hazard': d / (width * (ne - d / 2)) if width else None})
    nE -= d + w
out['life'] = {'time': t.tolist(), 'event': e.tolist(), 'breaks': br, 'rows': rows}

# 1.6 transforms
c = {'a': [2.0, 4.0, 6.0, 10.0], 'b': [1.0, 0.5, 3.0, 8.0]}
A = np.array(c['a']); B = np.array(c['b'])
out['tr'] = {'columns': c, 'rowMeans': ((A + B) / 2).tolist(), 'fracColA': (A / A.sum()).tolist(), 'fracRowB': (B / (A + B)).tolist(),
             'normA': (100 * (A - A.min()) / (A.max() - A.min())).tolist(), 'baseB': (B - B[0]).tolist(), 'log10B': np.log10(B).tolist(),
             'logitB': [math.log(0.5 / 0.5) if False else None, 0.0, None, None],
             'scatchardX': [5.0, 9.0, 12.0], 'scatchardY': [5 / 1, 9 / 3, 12 / 8], 'hillX': np.log10([1, 3, 8]).tolist(), 'hillY': np.log10(np.array([5, 9, 12]) / (15 - np.array([5, 9, 12]))).tolist()}

# 1.22 Table 1 (pandas)
df = pd.DataFrame({'grp': rng.choice(['drug', 'placebo'], 40), 'age': np.round(rng.normal(50, 10, 40), 1), 'sex': rng.choice(['F', 'M'], 40)})
df.loc[3, 'age'] = np.nan; df.loc[7, 'sex'] = None
t1 = {}
for g, sub in df.groupby('grp'):
    a = sub['age'].dropna()
    t1[g] = {'n': int(a.size), 'missing': int(sub['age'].isna().sum()), 'mean': a.mean(), 'sd': a.std(ddof=1), 'median': a.median(),
             'q1': float(np.percentile(a, 25)), 'q3': float(np.percentile(a, 75)), 'F': int((sub['sex'] == 'F').sum()), 'sexN': int(sub['sex'].notna().sum())}
out['t1'] = {'group': df['grp'].tolist(), 'age': [None if np.isnan(v) else v for v in df['age']], 'sex': [v if isinstance(v, str) else None for v in df['sex']], 'byGroup': t1}

# 1.15 data checks: Benford first digits, last digits, copied columns
vals = np.round(rng.lognormal(3, 1.5, 500), 2)
fd = np.array([int(f'{abs(v):e}'[0]) for v in vals]); obs = np.array([(fd == d).sum() for d in range(1, 10)])
exp = np.log10(1 + 1 / np.arange(1, 10)); ch = stats.chisquare(obs, exp * obs.sum())
ld = np.array([int(round(abs(v) * 100)) % 10 for v in vals]); lobs = np.array([(ld == d).sum() for d in range(10)]); lch = stats.chisquare(lobs)
out['dc'] = {'values': vals.tolist(), 'counts': obs.tolist(), 'chi': ch.statistic, 'p': ch.pvalue, 'mad': float(np.mean(np.abs(obs / obs.sum() - exp))),
             'lastCounts': lobs.tolist(), 'lastChi': lch.statistic, 'lastP': lch.pvalue}

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb3.json'), 'w'), indent=1)
print('ok', [m['crit'] for m in out['mcb']])
