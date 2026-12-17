# Reference values for tests/bonett.test.mjs: Bonett's (2006) test and interval for a ratio of two variances, written here from
# the paper's formulas with SciPy's own parts (scipy.stats.trim_mean, scipy.stats.norm, scipy.optimize.brentq); no Tally code.
#   Bonett DG (2006). Robust confidence interval for a ratio of standard deviations. Applied Psychological Measurement 30:432-439.
#   trimmed means m_i with trim 1 / (2 sqrt(n_i - 4)); pooled kurtosis g = (n1 + n2) sum_ij (y_ij - m_i)^4 / (sum_ij (y_ij - mean_i)^2)^2;
#   se^2 = sum_i (g - (n_i - 3) / n_i) / (n_i - 1); c(z) = [n1 / (n1 - z)] / [n2 / (n2 - z)];
#   interval exp(ln(c(z) s1^2 / s2^2) -+ z se), z = Phi^-1(0.975); P: the alpha whose interval has the ratio 1 as an end (as Minitab),
#   two-sided P = 2 min(one-sided P).
# Checked by the science review (8 Dec 2026): the interval and kurtosis equal the first step of statpsych ci.ratio.sd2 (Bonett's own R
# code, before its refinement) to about 1e-15 in all four cases. The engine's interval is the 2006 one, for testing equal variances.
# Run: python3 -I tests/descriptives/make_bonett_refs.py > tests/descriptives/bonett-refs.json   (SciPy 1.18.1)
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, math, sys
import numpy as np
from scipy import stats, optimize

def bonett(x, y, ratio0=1.0, level=0.95):
    x, y = np.asarray(x, float), np.asarray(y, float); n1, n2 = len(x), len(y)
    v1, v2 = x.var(ddof=1), y.var(ddof=1)
    m1 = stats.trim_mean(x, 1 / (2 * math.sqrt(n1 - 4))); m2 = stats.trim_mean(y, 1 / (2 * math.sqrt(n2 - 4)))
    g = (n1 + n2) * (np.sum((x - m1) ** 4) + np.sum((y - m2) ** 4)) / (np.sum((x - x.mean()) ** 2) + np.sum((y - y.mean()) ** 2)) ** 2
    se = math.sqrt((g - (n1 - 3) / n1) / (n1 - 1) + (g - (n2 - 3) / n2) / (n2 - 1))
    lnc = lambda z: math.log(n1 / (n1 - z)) - math.log(n2 / (n2 - z))
    est = v1 / v2; z = stats.norm.ppf(1 - (1 - level) / 2)
    ci = [math.exp(math.log(est) + lnc(z) - z * se), math.exp(math.log(est) + lnc(z) + z * se)]
    # one-sided P values: the z at which the lower (upper) end of the interval equals ratio0
    hu = lambda z: math.log(est / ratio0) + lnc(z) - z * se
    hl = lambda z: -(math.log(est / ratio0) + lnc(z)) - z * se
    def root(h):
        a, b = (0.0, 0.05) if h(0) > 0 else (-0.05, 0.0)
        step = 0.05 if h(0) > 0 else -0.05
        while h(a) * h(b) > 0: a, b = (b, b + step) if step > 0 else (a + step, a)
        return optimize.brentq(h, a, b, xtol=1e-14)
    pu, pl = stats.norm.sf(root(hu)), stats.norm.sf(root(hl))
    return {'ratio': est, 'pooledKurtosis': g, 'se': se, 'ci': ci, 'p': min(1.0, 2 * min(pu, pl)), 'pGreater': pu, 'pLess': pl}

rng = np.random.default_rng(20261208)
CASES = {
    'descriptives': ([4.2, 5.1, 3.8, 6.0, 4.9, 5.5, 4.4, 5.8, 4.7, 5.2], [6.1, 7.4, 5.9, 8.2, 6.8, 7.0, 9.1, 6.5, 7.7, 6.3]),
    'unequal_n_heavy_tails': (np.round(rng.standard_t(3, 15) * 2 + 10, 3).tolist(), np.round(rng.standard_t(3, 23) + 10, 3).tolist()),
    'skewed': (np.round(rng.lognormal(0, 0.8, 12), 4).tolist(), np.round(rng.lognormal(0, 0.4, 30), 4).tolist()),
    'small_n5_n6': ([2.1, 2.9, 3.4, 3.8, 5.0], [1.0, 4.2, 6.6, 2.5, 7.9, 3.3]),
}
out = {'source': 'Bonett (2006) from the paper, with SciPy %s parts' % __import__('scipy').__version__, 'cases': {}}
for k, (x, y) in CASES.items(): out['cases'][k] = {'x': list(x), 'y': list(y), **bonett(x, y)}
json.dump(out, sys.stdout, indent=1)
