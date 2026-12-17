"""Independent reference for novice-cases.mjs (SciPy 1.18 only; written from the published formulas, not from the engine).
Run: python3 novice-ref.py > novice-ref.out.json
 t designs: smallest n with the exact noncentral-t power >= target (alpha / pairs for several comparisons)
 holders: t on holder means, SD sqrt((1 + ((cv^2 + 1) m - 1) icc) / m)  (Eldridge, Ashby and Kerry 2006; cv 0.4 is the planning value)
 anova: noncentral F, lambda = f^2 k n, df (k - 1, k (n - 1));  2x2 interaction: lambda = n D^2 / (4 sd^2), df (1, 4 (n - 1))
 regression: lambda = f2 N, df (u, N - p - 1);  proportions: pooled z then Fleiss-Tytun-Ury 1980;  Cohen's h inverted by arcsine
 counts: Wald log rate ratio, n = (za + zb)^2 (1/mu1 + 1/mu2) / ln(RR)^2 (Zhu and Lakkis 2014, method 1)
 survival: Schoenfeld events, n = events / mean event share;  correlation: Fisher z with the bias term r / (2 (n - 1));
 spearman: Bonett and Wright 2000 variance (1 + r^2 / 2) / (n - 3);  equivalence: two one-sided t tests, exact by integration over the pooled SD
"""
import json, math
from scipy import stats, integrate

za = lambda a: stats.norm.ppf(1 - a / 2)

def first(f, start=2):
    n = start
    while not f(n): n += 1
    return n

def t_power(n, d, alpha, kind):
    df = 2 * n - 2 if kind == 'two' else n - 1
    nc = d * math.sqrt(n / 2) if kind == 'two' else d * math.sqrt(n)
    tc = stats.t.ppf(1 - alpha / 2, df)
    return stats.nct.sf(tc, df, nc) + stats.nct.cdf(-tc, df, nc)
t_n = lambda d, alpha, kind, power=0.8: first(lambda n: t_power(n, d, alpha, kind) >= power)

def holder_n(d, m, icc, cv=0.4):
    f = math.sqrt((1 + ((cv ** 2 + 1) * m - 1) * icc) / m); return t_n(d / f, 0.05, 'two')

def f_power(lam, d1, d2, alpha=0.05):
    return stats.ncf.sf(stats.f.ppf(1 - alpha, d1, d2), d1, d2, lam)

def prop_n(p1, p2, alpha=0.05, power=0.8):
    pb = (p1 + p2) / 2
    n = (za(alpha) * math.sqrt(2 * pb * (1 - pb)) + stats.norm.ppf(power) * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2
    return math.ceil(n / 4 * (1 + math.sqrt(1 + 4 / (n * abs(p1 - p2)))) ** 2 - 1e-9)

def h_to_p2(p1, h):
    phi = math.asin(math.sqrt(p1)) + h / 2
    return math.sin(phi) ** 2 if phi <= math.pi / 2 else math.sin(max(math.asin(math.sqrt(p1)) - h / 2, 0)) ** 2

def surv_n(c, t, alpha=0.05, power=0.8):
    hr = math.log(1 - t) / math.log(1 - c)
    ev = 4 * (za(alpha) + stats.norm.ppf(power)) ** 2 / math.log(hr) ** 2
    return math.ceil(ev / ((c + t) / 2) / 2 - 1e-9)

def cor_power(r, n, alpha=0.05):   # as R pwr.r.test: critical r from the t distribution, Fisher z with the bias term r / (2 (n - 1))
    t = stats.t.ppf(1 - alpha / 2, n - 2); rc = t / math.sqrt(t * t + n - 2)
    zr = math.atanh(r) + r / (2 * (n - 1)); zc = math.atanh(rc)
    return stats.norm.cdf((zr - zc) * math.sqrt(n - 3)) + stats.norm.cdf((-zr - zc) * math.sqrt(n - 3))

def spearman_power(r, n, alpha=0.05):
    z = math.atanh(r); s0 = 1 / math.sqrt(n - 3); s1 = math.sqrt((1 + r * r / 2) / (n - 3)); c = za(alpha) * s0
    return stats.norm.sf((c - z) / s1) + stats.norm.cdf((-c - z) / s1)

def tost_power(n, margin, alpha=0.05):
    df = 2 * n - 2; c = stats.t.ppf(1 - alpha, df); delta = margin / math.sqrt(2 / n)
    def f(s):  # s = pooled SD / sigma
        w = max(0.0, stats.norm.cdf(delta - c * s) - stats.norm.cdf(c * s - delta))
        if s <= 0: return 0.0
        return w * math.exp(math.log(2) + (df / 2) * math.log(df / 2) - math.lgamma(df / 2) + (df - 1) * math.log(s) - df * s * s / 2)   # density of s = sqrt(chi2 / df)
    return integrate.quad(f, 0.3, 2.0, limit=400)[0]

out = {}
D = [0.3, 0.5, 0.8, 1.0]
def conv(name, values, nf, extra=None, marked=None):
    out[name] = dict(n=[nf(v) for v in values], values=values)
    if extra: out[name]['extra'] = [extra(v) for v in values]
conv('conv_two_groups', D, lambda d: t_n(d, 0.05, 'two'))
conv('conv_three_groups_bonf', D, lambda d: t_n(d, 0.05 / 3, 'two'))
conv('conv_paired', D, lambda d: t_n(d, 0.05, 'one'))
conv('conv_one', D, lambda d: t_n(d, 0.05, 'one'))
conv('conv_holders', D, lambda d: holder_n(d, 5, 0.2))
conv('conv_several', [0.1, 0.25, 0.4], lambda f: first(lambda n: f_power(f * f * 4 * n, 3, 4 * (n - 1)) >= 0.8))
conv('conv_interaction', [0.25, 0.5, 0.75, 1.0], lambda D_: first(lambda n: f_power(n * D_ ** 2 / 4, 1, 4 * (n - 1)) >= 0.8))
H = [0.2, 0.35, 0.5, 0.8]
conv('conv_props', H, lambda h: prop_n(0.3, h_to_p2(0.3, h)), lambda h: h_to_p2(0.3, h))
conv('conv_props_default', H, lambda h: prop_n(0.5, h_to_p2(0.5, h)), lambda h: h_to_p2(0.5, h))
conv('conv_counts', [1.25, 1.5, 2.0], lambda rr: math.ceil((za(0.05) + stats.norm.ppf(0.8)) ** 2 * (1 / 2 + 1 / (2 * rr)) / math.log(rr) ** 2 - 1e-9), lambda rr: 2 * rr)
conv('conv_survival', [0.4, 0.5, 0.7], lambda hr: surv_n(0.4, 1 - 0.6 ** hr), lambda hr: 1 - 0.6 ** hr)
R = [0.2, 0.3, 0.5]
conv('conv_correlation', R, lambda r: first(lambda n: cor_power(r, n) >= 0.8, 4))
conv('conv_spearman', R, lambda r: first(lambda n: spearman_power(r, n) >= 0.8, 5))
conv('conv_regression', [0.02, 0.15, 0.35], lambda f2: first(lambda N: f_power(f2 * N, 3, N - 3 - 1) >= 0.8, 6), lambda f2: f2 / (1 + f2))
conv('conv_equivalence', [0.3, 0.5, 0.8], lambda m: first(lambda n: tost_power(n, m) >= 0.8))
out['sd_table'] = dict(n=[t_n(2 / s, 0.05, 'two') for s in (2, 4, 6)], sd=[2, 4, 6])
out['paired_r'] = dict(n=[t_n(1.5 / (3 * math.sqrt(2 * (1 - r))), 0.05, 'one') for r in (0.3, 0.5, 0.7)], sd=[3 * math.sqrt(2 * (1 - r)) for r in (0.3, 0.5, 0.7)])
out['icc'] = dict(n=[holder_n(1, 5, i) for i in (0.05, 0.2, 0.5)])
hold = [holder_n(1, m, 0.2) for m in (1, 5, 20, 50)]
out['holder_return'] = dict(holders=hold, subjects=[h * m for h, m in zip(hold, (1, 5, 20, 50))])
def bisect(f, lo, hi):
    for _ in range(200):
        mid = (lo + hi) / 2
        if f(mid): hi = mid
        else: lo = mid
    return hi
out['detect_groups'] = dict(detectable=2 * bisect(lambda d: t_power(10, d, 0.05, 'two') >= 0.8, 0, 3))
out['detect_paired'] = dict(detectable=3 * bisect(lambda d: t_power(12, d, 0.05, 'one') >= 0.8, 0, 3))
def prop_power(p1, p2, n, alpha=0.05):
    pb = (p1 + p2) / 2; c = za(alpha) * math.sqrt(2 * pb * (1 - pb)); s = math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)); dd = abs(p2 - p1) * math.sqrt(n)
    return stats.norm.sf((c - dd) / s) + stats.norm.cdf((-c - dd) / s)
out['detect_props'] = dict(detectable=bisect(lambda p2: prop_power(0.3, p2, 40) >= 0.8, 0.3, 1 - 1e-9) - 0.3)
out['detect_cor'] = dict(detectable=bisect(lambda r: cor_power(r, 30) >= 0.8, 1e-6, 0.999))
print(json.dumps(out))
