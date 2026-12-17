# Reference values for tests/descriptives.test.mjs, from SciPy and statsmodels (independent of Tally's code).
# Run: python3 -I tests/descriptives/make_refs.py > tests/descriptives/refs.json   (SciPy 1.18.1, statsmodels 0.15.0, NumPy)
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, math, sys
import numpy as np
from scipy import stats
from statsmodels.stats.diagnostic import normal_ad, lilliefors

GROUPS = {
    'Control': [4.2, 5.1, 3.8, 6.0, 4.9, 5.5, 4.4, 5.8, 4.7, 5.2],
    'Treated': [6.1, 7.4, 5.9, 8.2, 6.8, 7.0, 9.1, 6.5, 7.7, 6.3],
}

def median_ci(x, conf=0.95):
    # distribution-free interval from order statistics (as DescTools MedianCI method "exact"): k = qbinom(alpha/2, n, 0.5)
    s = sorted(x); n = len(s); k = int(stats.binom.ppf((1 - conf) / 2, n, 0.5))
    if k < 1: return None, None
    return [s[k - 1], s[n - k]], 1 - 2 * stats.binom.cdf(k - 1, n, 0.5)

def describe(x):
    a = np.array(x, float); n = len(a); m = a.mean(); sd = a.std(ddof=1); sem = sd / math.sqrt(n)
    tc = stats.t.ppf(0.975, n - 1); lg = np.log(a); lsd = lg.std(ddof=1); lm = lg.mean()
    ltc = tc * lsd / math.sqrt(n)
    mci, cover = median_ci(x)
    sw = stats.shapiro(a)
    ad_stat, ad_p = normal_ad(a)
    lil_d, lil_p = lilliefors(a, dist='norm', pvalmethod='approx')
    out = {
        'n': n, 'mean': m, 'sd': sd, 'sem': sem, 'ci': [m - tc * sem, m + tc * sem],
        'median': float(np.median(a)), 'q1': float(np.percentile(a, 25)), 'q3': float(np.percentile(a, 75)),
        'medianCI': mci, 'medianCICoverage': cover,
        'geomean': float(stats.gmean(a)), 'gsd': float(stats.gstd(a)), 'geoCI': [math.exp(lm - ltc), math.exp(lm + ltc)],
        'cv': 100 * sd / abs(m), 'min': float(a.min()), 'max': float(a.max()), 'range': float(a.max() - a.min()),
        'skewness': float(stats.skew(a, bias=False)), 'kurtosis': float(stats.kurtosis(a, bias=False)),
        'swW': float(sw.statistic), 'swP': float(sw.pvalue),
        'adA2': float(ad_stat), 'adP': float(ad_p), 'lilD': float(lil_d), 'lilP': float(lil_p),
    }
    if n >= 20:
        k2 = stats.normaltest(a); out['k2'] = float(k2.statistic); out['k2P'] = float(k2.pvalue)
    return out

x, y = (np.array(v) for v in GROUPS.values())
F = x.var(ddof=1) / y.var(ddof=1); d1, d2 = len(x) - 1, len(y) - 1
fp = 2 * min(stats.f.cdf(F, d1, d2), stats.f.sf(F, d1, d2))
three = [*GROUPS.values(), [3.1, 3.6, 2.9, 4.0, 3.3, 3.8, 3.5]]
bf = stats.levene(*three, center='median')
refs = {
    'source': 'SciPy %s, statsmodels (normal_ad: Stephens p; lilliefors pvalmethod approx: Dallal-Wilkinson)' % __import__('scipy').__version__,
    'groups': GROUPS,
    'each': {k: describe(v) for k, v in GROUPS.items()},
    'overall': describe(GROUPS['Control'] + GROUPS['Treated']),
    'ftest': {'F': F, 'df1': d1, 'df2': d2, 'p': fp, 'ci': [F / stats.f.ppf(0.975, d1, d2), F / stats.f.ppf(0.025, d1, d2)]},
    'three': three, 'brownForsythe': {'F': float(bf.statistic), 'p': float(bf.pvalue)},
    'medianCIsmall': {str(n): median_ci(list(range(1, n + 1)))[0] for n in (5, 6, 7, 10, 25, 100)},
}
json.dump(refs, sys.stdout, indent=1)
