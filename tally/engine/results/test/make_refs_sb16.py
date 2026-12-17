# References for statistics batch 16 (9 Dec 2026): sb16.test.mjs reads refs-sb16.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from SciPy, statsmodels, NumPy and the primary papers, independently of the JavaScript.
# Run: <venv>/bin/python -I make_refs_sb16.py   (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0)
import json, math, os
import numpy as np
from scipy import stats, optimize

R = {}

# 1.9 Brown-Forsythe spread test (Levene on absolute deviations from the median): scipy.stats.levene(center='median')
bf_cases = [
    [[9.1, 10.4, 8.7, 11.2, 9.9, 10.1, 12.5], [7.2, 13.8, 6.1, 14.9, 10.0, 8.3], [10.2, 10.5, 9.8, 10.1, 10.4, 9.9, 10.0, 10.3]],
    [[1.2, 3.4, 2.2, 5.1, 2.8], [4.4, 4.1, 6.3, 2.9, 5.5, 3.3, 4.8], [0.5, 9.7, 3.3, 7.1, 1.9, 6.6], [2.0, 2.4, 2.1, 2.2]],
]
R['bf'] = []
for g in bf_cases:
    r = stats.levene(*g, center='median')
    k, N = len(g), sum(len(v) for v in g)
    R['bf'].append({'groups': g, 'F': float(r.statistic), 'p': float(r.pvalue), 'df': [k - 1, N - k]})

# 1.9 Bonett (2006) interval and test for a ratio of two variances, coded here from the paper (Bonett DG 2006, Applied
# Psychological Measurement 30:432-439, equations for the pooled kurtosis, its standard error and the small-sample constant c),
# separately from tests/descriptives/make_bonett_refs.py: trimmed means by explicit sorting, P by bisection.
def tmean(a, t):
    s = sorted(a); g = int(math.floor(len(s) * t)); s = s[g:len(s) - g]; return sum(s) / len(s)
def bonett(x, y, ratio0=1.0, level=0.95, alternative='two-sided'):
    n1, n2 = len(x), len(y); mx, my = sum(x) / n1, sum(y) / n2
    ss1 = sum((v - mx) ** 2 for v in x); ss2 = sum((v - my) ** 2 for v in y)
    v1, v2 = ss1 / (n1 - 1), ss2 / (n2 - 1)
    m1 = tmean(x, 1 / (2 * math.sqrt(n1 - 4))); m2 = tmean(y, 1 / (2 * math.sqrt(n2 - 4)))
    gam = (n1 + n2) * (sum((v - m1) ** 4 for v in x) + sum((v - m2) ** 4 for v in y)) / (ss1 + ss2) ** 2
    se = math.sqrt((gam - (n1 - 3) / n1) / (n1 - 1) + (gam - (n2 - 3) / n2) / (n2 - 1))
    est = v1 / v2
    lnc = lambda z: math.log(n1 / (n1 - z)) - math.log(n2 / (n2 - z))
    lower = lambda z: math.exp(math.log(est) + lnc(z) - z * se)
    upper = lambda z: math.exp(math.log(est) + lnc(z) + z * se)
    a = 1 - level
    if alternative == 'two-sided': z = stats.norm.ppf(1 - a / 2); ci = [lower(z), upper(z)]
    elif alternative == 'greater': z = stats.norm.ppf(1 - a); ci = [lower(z), None]
    else: z = stats.norm.ppf(1 - a); ci = [0.0, upper(z)]
    def solve(f):   # the z in (-min n, min n) where f changes sign, by bisection
        lo, hi = -min(n1, n2) + 1e-9, min(n1, n2) - 1e-9
        flo = f(lo)
        for _ in range(200):
            mid = (lo + hi) / 2
            if (f(mid) > 0) == (flo > 0): lo, flo = mid, f(mid)
            else: hi = mid
        return (lo + hi) / 2
    zg = solve(lambda z: math.log(est / ratio0) + lnc(z) - z * se)        # lower end equals ratio0
    zl = solve(lambda z: -(math.log(est / ratio0) + lnc(z)) - z * se)     # upper end equals ratio0
    pg, pl = float(stats.norm.sf(zg)), float(stats.norm.sf(zl))
    p = min(1.0, 2 * min(pg, pl)) if alternative == 'two-sided' else pg if alternative == 'greater' else pl
    return {'ratio': est, 'kurtosis': gam, 'se': se, 'ci': ci, 'p': p}
bx = [12.1, 9.8, 14.2, 11.0, 8.7, 13.5, 10.9, 15.8, 9.1, 12.6, 11.4]
by = [10.2, 10.9, 9.7, 10.4, 11.8, 10.0, 9.4, 10.6, 10.1]
R['bonett'] = []
for opt in [{}, {'alternative': 'greater', 'level': 0.9, 'ratio': 1.5}, {'alternative': 'less', 'level': 0.99, 'ratio': 4}]:
    R['bonett'].append({'x': bx, 'y': by, 'options': opt,
        **bonett(bx, by, ratio0=opt.get('ratio', 1.0), level=opt.get('level', 0.95), alternative=opt.get('alternative', 'two-sided'))})

# 1.13 ROUT (Motulsky and Brown 2006, BMC Bioinformatics 7:123), coded here from the paper for one column (K = 1): the centre
# minimises sum ln(1 + (r / RSDR)^2) (equation 8) with RSDR = P68 N / (N - K) (equation 1; NumPy percentile 68.27); for each
# RSDR the minimum is found by a global grid over [min, max] polished by SciPy's brentq on the derivative; repeated from the
# least-squares fit until the centre is fixed. Outliers: the paper's steps 3 and 4 (only the 30% furthest residuals tested,
# alpha_i = Q (N - (i - 1)) / N, two-sided t P on N - K df, the first i with P < alpha_i and all further are outliers).
def rout_ref(x, q=0.01):
    x = np.asarray(x, float); N = len(x); K = 1
    rsdr = lambda c: np.percentile(np.abs(x - c), 68.27) * N / (N - K)
    c = float(np.mean(x))
    for _ in range(1000):
        s = rsdr(c)
        obj = lambda m: float(np.sum(np.log1p(((x - m) / s) ** 2)))
        grid = np.linspace(x.min(), x.max(), 4001); vals = [obj(g) for g in grid]; j = int(np.argmin(vals))
        h = grid[1] - grid[0]
        # polish: the root of the objective's derivative beside the grid minimum (brentq; a value-only search stops near sqrt(eps))
        dobj = lambda m: float(np.sum((x - m) / (s * s + (x - m) ** 2)))
        m = optimize.brentq(dobj, grid[j] - h, grid[j] + h, xtol=1e-15, rtol=1e-15, maxiter=500)
        if abs(m - c) <= 1e-12 * (abs(c) + s): c = float(m); break
        c = float(m)
    s = rsdr(c)
    res = np.abs(x - c)
    p = 2 * stats.t.sf(res / s, N - K)
    rank = np.argsort(res, kind='stable'); out = np.zeros(N, bool)
    for i in range(max(1, int(0.70 * N)), N + 1):
        k = rank[i - 1]
        if p[k] < q * (N - (i - 1)) / N:
            out = res >= res[k]; break
    keep = x[~out]
    return {'x': list(map(float, x)), 'q': q, 'centre': c, 'rsdr': float(s), 'p': list(map(float, p)),
            'flagged': [int(i) + 1 for i in np.nonzero(out)[0]], 'keptMean': float(keep.mean()), 'keptSd': float(keep.std(ddof=1))}
rng = np.random.default_rng(16)
big = np.round(rng.normal(50, 4, 200), 3); big[[7, 50, 120]] = [80.0, 15.5, 71.2]
R['rout'] = [
    rout_ref([10.2, 9.8, 10.5, 11.1, 9.4, 10.0, 10.7, 9.9, 10.3, 25.0, 10.1, 9.6, 10.8, 10.4, 9.7, 3.1, 10.2, 10.6, 9.5, 10.0]),
    rout_ref([4.1, 5.3, 2.2, 6.8, 5.0, 3.9, 4.4, 7.1, 5.6, 4.8, 5.1, 4.6]),
    rout_ref([21.0, 22.4, 19.8, 20.5, 23.1, 20.9, 21.7, 29.5, 20.2, 22.0], q=0.05),
    rout_ref(big, q=0.01),
]

# 1.20 Gaussian fit to a histogram: scipy.optimize.curve_fit (Levenberg-Marquardt, MINPACK) on bin centres and counts,
# standard errors from its covariance (absolute_sigma False); the binning of values by numpy.histogram.
def gauss(t, a, m, s): return a * np.exp(-(t - m) ** 2 / (2 * s * s))
def hg_ref(centres, counts):
    c = np.asarray(counts, float); x = np.asarray(centres, float)
    m0 = np.sum(c * x) / c.sum(); s0 = math.sqrt(np.sum(c * (x - m0) ** 2) / c.sum())
    p, cov = optimize.curve_fit(gauss, x, c, p0=[c.max(), m0, s0], method='lm', ftol=1e-15, xtol=1e-15, gtol=1e-15, maxfev=100000)
    p[2] = abs(p[2])
    return {'centres': list(map(float, x)), 'counts': list(map(float, c)), 'amplitude': float(p[0]), 'mean': float(p[1]), 'sd': float(p[2]),
            'se': list(map(float, np.sqrt(np.diag(cov)))), 'rss': float(np.sum((c - gauss(x, *p)) ** 2))}
R['hg'] = [hg_ref([1, 2, 3, 4, 5, 6, 7, 8, 9], [2, 5, 11, 19, 24, 18, 12, 4, 1]),
           hg_ref([-2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], [3, 9, 20, 26, 17, 8, 2])]
hv = np.round(np.random.default_rng(20).normal(12.0, 2.5, 500), 2); he = np.linspace(4, 20, 17)
hc, _ = np.histogram(hv, bins=he)
R['hgValues'] = {'values': list(map(float, hv)), 'edges': list(map(float, he)), 'nOutside': int(np.sum((hv < he[0]) | (hv > he[-1]))),
                 **hg_ref((he[:-1] + he[1:]) / 2, hc)}

# 1.24 Bartlett-Box F: Box (1949) F approximation of the M statistic, general p as in Rencher and Christensen (2012)
# section 7.3.2, evaluated at p = 1 variable; P by scipy.stats.f.sf. Bartlett's chi-square M / (1 + c1) is checked here
# against scipy.stats.bartlett before it is written.
def bbox_ref(groups, p=1):
    k = len(groups); v = np.array([len(g) - 1 for g in groups], float); V = v.sum()
    s2 = np.array([np.var(g, ddof=1) for g in groups]); sp2 = np.sum(v * s2) / V
    M = V * math.log(sp2) - np.sum(v * np.log(s2))
    c1 = (np.sum(1 / v) - 1 / V) * (2 * p * p + 3 * p - 1) / (6 * (p + 1) * (k - 1))
    c2 = (np.sum(1 / v ** 2) - 1 / V ** 2) * (p - 1) * (p + 2) / (6 * (k - 1))
    f1 = (k - 1) * p * (p + 1) / 2; f2 = (f1 + 2) / abs(c2 - c1 ** 2)
    if c2 > c1 ** 2: b = f1 / (1 - c1 - f1 / f2); F = M / b
    else: b = f2 / (1 - c1 + 2 / f2); F = f2 * M / (f1 * (b - M))
    chi = M / (1 + c1); sb = stats.bartlett(*groups)
    assert abs(chi - sb.statistic) <= 1e-10 * max(1, sb.statistic)
    return {'groups': groups, 'M': float(M), 'c1': float(c1), 'F': float(F), 'df1': float(f1), 'df2': float(f2), 'p': float(stats.f.sf(F, f1, f2)),
            'chi': float(sb.statistic), 'chiP': float(sb.pvalue)}
R['bbox'] = [bbox_ref(bf_cases[0]), bbox_ref(bf_cases[1]),
             bbox_ref([[5.1, 4.9, 5.3, 5.0, 5.2, 4.8, 5.1, 5.0, 4.7, 5.4], [5.0, 5.6, 4.4, 5.9, 4.2, 5.3, 4.8, 5.7, 4.5, 5.1]])]

# 1.11 assumption report: the Shapiro-Wilk W and P it carries, from scipy.stats.shapiro, for three groups of 12 or more.
sw_groups = [[4.1, 5.3, 2.2, 6.8, 5.0, 3.9, 4.4, 7.1, 5.6, 4.8, 5.1, 4.6, 5.9],
             [1.0, 1.1, 1.3, 1.2, 1.6, 2.0, 2.9, 4.4, 7.5, 12.8, 1.4, 1.05],
             [10.2, 9.8, 10.5, 11.1, 9.4, 10.0, 10.7, 9.9, 10.3, 10.1, 9.6, 10.8, 10.4, 9.7]]
R['sw'] = [{'values': g, 'W': float(stats.shapiro(g).statistic), 'p': float(stats.shapiro(g).pvalue)} for g in sw_groups]

# 1.14 sealed rules: the canonical JSON (RFC 8785; for these integers, short texts and key names it equals sorted keys, no
# spaces, UTF-8) and its SHA-256 by hashlib, independently of tally/seal/seal.mjs.
import hashlib
seal_rules = [{'column': 'age', 'min': 0, 'max': 120, 'integer': True, 'name': 'age range'},
              {'column': 'sex', 'allowed': ['F', 'M']}, {'column': 'id', 'characters': 'ABC0123456789'}]
seal_rec = {'outcome': ['weight'], 'rules': seal_rules, 'version': 1}
canon = json.dumps(seal_rec, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
R['seal'] = {'rules': seal_rules, 'outcome': 'weight', 'canonical': canon, 'sha256': hashlib.sha256(canon.encode('utf-8')).hexdigest()}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb16.json'), 'w') as f:
    json.dump(R, f)
