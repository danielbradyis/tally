# Reference values for statistics batch 1 (8 Dec 2026): ratiostats, moses, audps, lmdiag, evalue, platequality, symmetry.
# Independent of Tally's code: NumPy, SciPy and statsmodels, and enumeration of every arrangement for the exact rank tests.
# Run: python make_refs_sb1.py  (writes refs-sb1.json beside this file). MIT, Copyright (c) 2026 Daniel Brady.
import json, itertools, math, os
import numpy as np, scipy, statsmodels
from scipy import stats
import statsmodels.api as sm
from statsmodels.stats.diagnostic import het_breuschpagan, het_white
from statsmodels.stats.stattools import durbin_watson
from statsmodels.stats.contingency_tables import SquareTable
from statsmodels.sandbox.stats.runs import runstest_2samp

rng = np.random.default_rng(20261208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}}

# 1.26 ratio statistics
rs = []
for k in range(3):
    den = np.round(rng.uniform(50, 500, 15 + 5 * k), 2); num = np.round(den * rng.normal(0.9, 0.12, den.size), 2)
    r = num / den; med = np.median(r)
    rs.append({'numerator': num.tolist(), 'denominator': den.tolist(), 'median': med, 'mean': r.mean(), 'weightedMean': num.sum() / den.sum(),
               'cod': 100 * np.mean(np.abs(r - med)) / med, 'prd': r.mean() / (num.sum() / den.sum()),
               'covMean': 100 * r.std(ddof=1) / r.mean(), 'covMedian': 100 * math.sqrt(((r - med) ** 2).sum() / (r.size - 1)) / med})
out['ratio'] = rs

# 2.12 Moses: enumerate every placement of the control ranks (no ties)
def moses_enum(m, n, h, s_obs):
    N = m + n; cnt = 0; tot = 0
    for c in itertools.combinations(range(1, N + 1), m):
        tot += 1
        if c[m - 1 - h] - c[h] + 1 <= s_obs: cnt += 1
    return cnt / tot
mo = []
for (m, n) in [(6, 7), (8, 5), (10, 9)]:
    C = np.round(rng.normal(10, 1, m), 3); E = np.concatenate([np.round(rng.normal(10, 4, n), 3)])
    allv = np.concatenate([C, E]); rk = stats.rankdata(allv); cr = np.sort(rk[:m])
    h = max(1, int(math.floor(0.05 * m)))
    s0 = int(round(cr[-1] - cr[0])) + 1; sh = int(round(cr[m - 1 - h] - cr[h])) + 1
    mo.append({'control': C.tolist(), 'other': E.tolist(), 'trim': h, 'span': s0, 'p': moses_enum(m, n, 0, s0), 'spanTrimmed': sh, 'pTrimmed': moses_enum(m, n, h, sh)})
out['moses'] = mo

# 2.12 Wald-Wolfowitz: exact by enumeration; ties -> fewest and most runs over every order of tied values
def runs(labels): return 1 + sum(1 for a, b in zip(labels, labels[1:]) if a != b)
def runs_p(m, n, r):
    N = m + n; cnt = tot = 0
    for c in itertools.combinations(range(N), m):
        lab = [0 if i in c else 1 for i in range(N)]; tot += 1
        if runs(lab) <= r: cnt += 1
    return cnt / tot
def runs_range(A, B):
    vals = sorted(set(A) | set(B)); blocks = []
    for v in vals: blocks.append([0] * A.count(v) + [1] * B.count(v))
    lo, hi = 10 ** 9, -1
    for combo in itertools.product(*[sorted(set(itertools.permutations(b))) for b in blocks]):
        lab = [x for blk in combo for x in blk]; r = runs(lab); lo = min(lo, r); hi = max(hi, r)
    return lo, hi
ww = []
cases = [([1.2, 3.4, 2.2, 5.1, 4.4, 0.7], [6.1, 7.3, 2.9, 8.8, 9.0]),
         ([1, 2, 2, 3, 5, 5, 7], [2, 4, 5, 6, 8, 9]),
         (np.round(rng.normal(0, 1, 8), 2).tolist(), np.round(rng.normal(0.8, 1, 7), 2).tolist())]
for A, B in cases:
    m, n = len(A), len(B); lo, hi = runs_range(list(A), list(B))
    N = m + n; mu = 2 * m * n / N + 1; v = 2 * m * n * (2 * m * n - N) / (N * N * (N - 1))
    z = lambda r: (r - mu + 0.5) / math.sqrt(v)
    rec = {'a': list(A), 'b': list(B), 'fewest': lo, 'most': hi, 'pFewest': runs_p(m, n, lo), 'pMost': runs_p(m, n, hi), 'zMost': z(hi), 'pNormalMost': stats.norm.cdf(z(hi))}
    if lo == hi:   # statsmodels as a second check of z (no ties): its correction is +0.5 when R < mean
        zs, ps = runstest_2samp(np.array(A, float), np.array(B, float), correction=True); rec['statsmodelsZ'] = zs
    ww.append(rec)
out['runs'] = ww

# 3.20 AUDPS (Simko and Piepho 2012)
def aud(t, y, mx):
    t = np.array(t, float); y = np.array(y, float); n = t.size; D = t[-1] - t[0]
    c = np.trapezoid(y, t); s = c + (y[0] + y[-1]) / 2 * D / (n - 1); dur = D * n / (n - 1)
    return {'audpc': c, 'audps': s, 'sAudpc': c / D, 'sAudps': s / dur, 'rAudpc': c / D / mx, 'rAudps': s / dur / mx}
out['audps'] = [{'times': [7, 14, 21, 28], 'values': [1, 5, 20, 45], 'max': 100, **aud([7, 14, 21, 28], [1, 5, 20, 45], 100)},
                {'times': [0, 3, 10, 12, 20], 'values': [0, 2.5, 10, 30, 60], 'max': 100, **aud([0, 3, 10, 12, 20], [0, 2.5, 10, 30, 60], 100)}]

# 8.29 residual checks
lm = []
for p in [1, 2]:
    n = 40; X = rng.normal(0, 1, (n, p)); y = 1 + X @ np.arange(1, p + 1) + rng.normal(0, 1 + 0.6 * np.abs(X[:, 0]), n)
    Xc = sm.add_constant(X); f = sm.OLS(y, Xc).fit(); e = f.resid
    k = het_breuschpagan(e, Xc, robust=True); o = het_breuschpagan(e, Xc, robust=False); w = het_white(e, Xc)
    lm.append({'y': y.tolist(), 'x': {f'x{j + 1}': X[:, j].tolist() for j in range(p)}, 'coef': f.params.tolist(), 'dw': durbin_watson(e),
               'bp': k[0], 'bpP': k[1], 'bpOrig': o[0], 'bpOrigP': o[1], 'white': w[0], 'whiteP': w[1], 'dfBP': p, 'dfWhite': int(p + p * (p + 1) / 2)})
out['lmdiag'] = lm

# 9.18 E-value (VanderWeele and Ding 2017)
def ev(rr): rr = 1 / rr if rr < 1 else rr; return rr + math.sqrt(rr * (rr - 1))
def conv(meas, x, rare):
    if meas == 'rr' or rare: return x
    if meas == 'or': return math.sqrt(x)
    return (1 - 0.5 ** math.sqrt(x)) / (1 - 0.5 ** math.sqrt(1 / x))
evs = []
for meas, est, lo, hi, rare in [('rr', 3.9, 1.8, 8.7, None), ('rr', 0.8, 0.71, 0.91, None), ('or', 2.5, 0.9, 6.0, False), ('or', 1.7, 1.2, 2.4, True), ('hr', 0.6, 0.45, 0.8, False)]:
    rr, l, u = conv(meas, est, rare), conv(meas, lo, rare), conv(meas, hi, rare)
    lim = 1.0 if l <= 1 <= u else (ev(l) if rr > 1 else ev(u))
    evs.append({'measure': meas, 'estimate': est, 'lower': lo, 'upper': hi, 'rare': rare, 'eValue': ev(rr), 'eValueLimit': lim})
d, se = 0.5, 0.15; rr = math.exp(0.91 * d); l = math.exp(0.91 * d - 1.78 * se)
evs.append({'measure': 'smd', 'estimate': d, 'se': se, 'eValue': ev(rr), 'eValueLimit': 1.0 if l <= 1 else ev(l)})
out['evalue'] = evs

# 11.2 plate quality: a 8 x 12 plate, controls in columns 1 and 12, samples elsewhere, a small column drift
wells = []
for r in range(1, 9):
    for c in range(1, 13):
        role = 'negative' if c == 1 else 'positive' if c == 12 else 'sample'
        base = 100 if role == 'negative' else 900 if role == 'positive' else 300
        val = base * (1 + 0.004 * r) + rng.normal(0, 25) + (40 if role == 'sample' and (r in (1, 8) or c in (2, 11)) else 0)
        wells.append({'row': r, 'column': c, 'value': round(float(val), 3), 'role': role})
P = np.array([w['value'] for w in wells if w['role'] == 'positive']); N_ = np.array([w['value'] for w in wells if w['role'] == 'negative'])
mad = lambda a: 1.4826 * np.median(np.abs(a - np.median(a)))
S = [w for w in wells if w['role'] == 'sample']; edge = lambda w: w['row'] in (1, 8) or w['column'] in (1, 12)
ed = np.array([w['value'] for w in S if edge(w)]); inn = np.array([w['value'] for w in S if not edge(w)])
lr_p_row = stats.linregress([w['row'] for w in wells if w['role'] == 'positive'], P)
tt = stats.ttest_ind(ed, inn, equal_var=False)
out['plate'] = {'wells': wells, 'zPrime': 1 - 3 * (P.std(ddof=1) + N_.std(ddof=1)) / abs(P.mean() - N_.mean()),
                'robustZPrime': 1 - 3 * (mad(P) + mad(N_)) / abs(np.median(P) - np.median(N_)), 'sb': P.mean() / N_.mean(),
                'sw': (abs(P.mean() - N_.mean()) - 3 * (P.std(ddof=1) + N_.std(ddof=1))) / P.std(ddof=1),
                'posRowSlope': lr_p_row.slope, 'posRowP': lr_p_row.pvalue, 'posRowPercent': 100 * lr_p_row.slope * 7 / P.mean(),
                'edgeRatio': ed.mean() / inn.mean(), 'edgeT': tt.statistic, 'edgeDf': tt.df, 'edgeP': tt.pvalue}

# 13.9 Bowker and Stuart-Maxwell
sym = []
for t in [[[20, 5, 2], [10, 30, 4], [1, 8, 25]], [[35, 12], [5, 48]], [[10, 2, 0, 1], [6, 15, 3, 0], [0, 4, 12, 5], [2, 1, 9, 20]]]:
    st = SquareTable(np.array(t, float), shift_zeros=False); b = st.symmetry(); h = st.homogeneity()
    sym.append({'table': t, 'bowker': b.statistic, 'bowkerP': b.pvalue, 'bowkerDf': int(b.df), 'sm': h.statistic, 'smP': h.pvalue, 'smDf': int(h.df)})
out['symmetry'] = sym

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb1.json'), 'w'), indent=1)
print('ok')
