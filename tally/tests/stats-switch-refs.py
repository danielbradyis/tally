# Job stats-switch: reference answers from SciPy for tests/stats-switch-page.test.mjs.
# Written from SciPy's documentation and the published formulas, never from Tally's engine; run after the engine's own
# answers were saved and pushed (docs/jobs/stats-switch/engine-answers.json; Checking work 14). It reads only the "data"
# of that file, so both work on the same inputs.
# Run from tally/: python3 tests/stats-switch-refs.py   (SciPy 1.18.1, NumPy 2.5.5; writes tests/stats-switch-refs.json)
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, math, itertools
import numpy as np, scipy
from scipy import stats

data = json.load(open('docs/jobs/stats-switch/engine-answers.json'))['data']

def t_two(a, b, equal):
    # the second group minus the first, two-sided, 95% interval (scipy.stats.ttest_ind and its confidence_interval)
    r = stats.ttest_ind(b, a, equal_var=equal)
    ci = r.confidence_interval(0.95)
    return {'t': float(r.statistic), 'df': float(r.df), 'p': float(r.pvalue), 'difference': float(np.mean(b) - np.mean(a)), 'ci': [float(ci.low), float(ci.high)]}

def u_null(m, n):
    # exact null distribution of U without ties: counts of each U from the recursion of Mann and Whitney (1947)
    f = [[None] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        for j in range(n + 1):
            if i == 0 or j == 0: f[i][j] = np.array([1.0])
            else:
                c = np.zeros(i * j + 1); x = f[i - 1][j]; y = f[i][j - 1]
                c[j:j + len(x)] += x; c[:len(y)] += y; f[i][j] = c
    c = f[m][n]; return c / c.sum()

def mann_whitney(a, b):
    r = stats.mannwhitneyu(b, a, alternative='two-sided', method='exact')
    d = sorted(y - x for x in a for y in b)
    # Hodges-Lehmann shift and its exact interval (Bauer 1972, as R's wilcox.test documents it): the order statistics of
    # the pairwise differences at the lower alpha/2 quantile of U
    pmf = u_null(len(a), len(b)); cdf = np.cumsum(pmf)
    qu = int(np.searchsorted(cdf, 0.025 - 1e-12))   # smallest u with P(U <= u) >= 0.025
    if qu == 0: qu = 1
    ql = len(a) * len(b) - qu
    return {'U_second': float(r.statistic), 'U_first': float(len(a) * len(b) - r.statistic), 'p': float(r.pvalue), 'shift': float(np.median(d)), 'ci': [float(d[qu - 1]), float(d[ql])]}

def log_welch(a, b):
    r = t_two(np.log(a), np.log(b), False)
    return {'t': r['t'], 'df': r['df'], 'p': r['p'], 'ratio': math.exp(r['difference']), 'ci': [math.exp(r['ci'][0]), math.exp(r['ci'][1])]}

out = {'made_with': 'SciPy ' + scipy.__version__ + ', NumPy ' + np.__version__, 'answers': {}}
for name in ('plants', 'cageMeans', 'unequal'):
    a, b = (np.array(g['values'], dtype=float) for g in data[name])
    o = {'n': [len(a), len(b)], 'welch': t_two(a, b, False), 'student': t_two(a, b, True), 'mannwhitney': mann_whitney(list(a), list(b))}
    if name == 'plants': o['logwelch'] = log_welch(a, b)
    out['answers'][name] = o
g = [np.array(x['values'], dtype=float) for x in data['three']]
f1, f2, h = stats.f_oneway(*g), stats.f_oneway(*g, equal_var=False), stats.kruskal(*g)
N, k = sum(len(x) for x in g), len(g)
# Welch's ANOVA denominator degrees of freedom (Welch 1951)
w = [len(x) / np.var(x, ddof=1) for x in g]; lam = sum((1 - wi / sum(w)) ** 2 / (len(x) - 1) for wi, x in zip(w, g))
out['answers']['three'] = {'n': [len(x) for x in g], 'anova': {'F': float(f1.statistic), 'df': [k - 1, N - k], 'p': float(f1.pvalue)},
    'welchanova': {'F': float(f2.statistic), 'df': [k - 1, float((k * k - 1) / (3 * lam))], 'p': float(f2.pvalue)},
    'kruskal': {'H': float(h.statistic), 'df': k - 1, 'p': float(h.pvalue)}}
json.dump(out, open('tests/stats-switch-refs.json', 'w'), indent=1); open('tests/stats-switch-refs.json', 'a').write('\n')
print(json.dumps(out['answers']))
