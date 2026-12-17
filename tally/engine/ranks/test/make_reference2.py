# SciPy, statsmodels and brute-force references for assoc.mjs, series.mjs, blocks.mjs and strata.mjs.
# Run: python3 make_reference2.py  (writes reference2.json beside it). SciPy 1.18.1, statsmodels 0.15.0.
# Brute force: every within-block permutation listed, probabilities as exact fractions.
import json, itertools, math
from fractions import Fraction
import numpy as np
from scipy import stats
from statsmodels.stats.contingency_tables import StratifiedTable

rng = np.random.default_rng(20261119)
cases = []
def add(id, fn, source, args, expect, tol): cases.append(dict(id=id, fn=fn, source=source, args=args, expect=expect, tol=tol))

# Kendall tau-b and Somers' d (SciPy)
for id, x, y in [('sp.tau.ties.25', rng.integers(0, 6, 25), rng.integers(0, 6, 25)),
                 ('sp.tau.exact.9', [4, 1, 7, 3, 9, 2, 8, 5, 6], [3, 2, 9, 1, 8, 4, 7, 6, 5])]:
    x, y = [float(v) for v in x], [float(v) for v in y]
    r = stats.kendalltau(x, y, variant='b')
    add(id, 'kendallTauB', 'SciPy kendalltau', dict(x=x, y=y), {'tauB.estimate': r.statistic, 'test.p': r.pvalue}, 1e-10)
tab = [[10, 5, 2], [4, 8, 6], [1, 3, 9]]
r = stats.somersd(np.array(tab))
add('sp.somers.3x3', 'ordinalAssociation', 'SciPy somersd', dict(table=tab), {'somersD.colGivenRow.estimate': r.statistic}, 1e-12)

# Theil-Sen without ties (SciPy theilslopes, method 'separate')
for id, n, conf in [('sp.ts.30', 30, 0.95), ('sp.ts.18.c90', 18, 0.90)]:
    y = [float(v) for v in np.round(np.arange(n) * 0.4 + rng.normal(0, 2, n), 6)]
    r = stats.theilslopes(y, np.arange(1, n + 1), alpha=conf)
    add(id, 'theilSen', 'SciPy theilslopes', dict(y=y, conf=conf),
        {'slope': r.slope, 'intercept': r.intercept, 'ci.0': r.low_slope, 'ci.1': r.high_slope}, 1e-12)

# Breslow-Day and Tarone (statsmodels)
for id, st in [('sm.bd.3', [[[20, 15], [10, 25]], [[12, 10], [8, 20]], [[30, 9], [12, 14]]]),
               ('sm.bd.4.hetero', [[[25, 5], [10, 20]], [[8, 12], [14, 9]], [[3, 20], [15, 7]], [[18, 6], [9, 11]]])]:
    t = StratifiedTable([np.array(s) for s in st])
    a, b = t.test_equal_odds(adjust=False), t.test_equal_odds(adjust=True)
    add(id, 'breslowDay', 'statsmodels test_equal_odds', dict(strata=st),
        {'chi2': a.statistic, 'p': a.pvalue, 'chi2Tarone': b.statistic, 'pTarone': b.pvalue, 'oddsRatioMH': t.oddsratio_pooled}, 1e-9)

# Exact Friedman: brute force over every within-block ordering
def friedman_brute(data):
    k = len(data[0])
    blocks = [stats.rankdata(r) for r in data]
    perms = [sorted(set(itertools.permutations([Fraction(v).limit_denominator(4) for v in b]))) for b in blocks]
    def ss(cols): return sum(c * c for c in cols)
    obs = ss([sum(Fraction(b[j]).limit_denominator(4) for b in blocks) for j in range(k)])
    tot, hit = 0, 0
    for combo in itertools.product(*perms):
        cols = [sum(p[j] for p in combo) for j in range(k)]
        tot += 1; hit += ss(cols) >= obs
    return float(Fraction(hit, tot)), stats.friedmanchisquare(*np.array(data).T)
for id, data in [('bf.friedman.5x3', [[1.2, 3.4, 2.2], [2.0, 2.9, 3.1], [0.8, 2.5, 1.9], [1.5, 1.4, 2.8], [2.2, 3.9, 3.0]]),
                 ('bf.friedman.4x4', [[3, 1, 4, 2], [2, 1, 4, 3], [1, 3, 4, 2], [2, 1, 3, 4]]),
                 ('bf.friedman.ties.5x3', [[1, 2, 2], [3, 1, 3], [1, 2, 3], [2, 2, 3], [1, 3, 2]])]:
    p, fr = friedman_brute(data)
    add(id, 'friedmanExact', 'brute force (exact fractions); SciPy friedmanchisquare', dict(data=data), {'p': p, 'chi2': fr.statistic, 'pChi2': fr.pvalue}, 1e-12)

json.dump(dict(meta=dict(scipy='1.18.1', statsmodels='0.15.0', made='2026-11-19'), cases=cases), open('reference2.json', 'w'), indent=1)
print(len(cases))
