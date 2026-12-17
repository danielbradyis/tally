# References for tests/dead-paths.test.mjs (job dead-paths, 6 Dec 2026): paired t, Wilcoxon signed-rank (exact) and Friedman on the vial means
# of the test's data (8 vials, 3 flies each, every fly measured under each condition). SciPy. Run: python3 tests/dead-paths-refs.py > tests/dead-paths-refs.json
# MIT License, Copyright (c) 2026 Daniel Brady.
import json
import numpy as np
from scipy import stats

def value(v, i, c):  # the same formula as vialData() in tests/dead-paths.test.mjs
    return round(100 + v * 2 + i * 0.7 + [0, 0.35, 0.3][c] + (v % 3) * 0.17 * (c > 0) + v * v * 0.013 * c + ((v * 7 + i * i * 3 + c * 5 + v * v) % 13) * 0.29, 4)

def means(k):
    return [[np.mean([value(v, i, c) for i in range(3)]) for v in range(8)] for c in range(k)]

out = {}
b, a = means(2)
t = stats.ttest_rel(a, b)
d = np.array(a) - np.array(b)
ci = stats.t.interval(0.95, len(d) - 1, loc=d.mean(), scale=d.std(ddof=1) / np.sqrt(len(d)))
out['pairedt'] = {'t': float(t.statistic), 'p': float(t.pvalue), 'mean': float(d.mean()), 'ci': [float(ci[0]), float(ci[1])]}
w = stats.wilcoxon(a, b, method='exact')
out['wilcoxon'] = {'V': float(sum(r for r, x in zip(stats.rankdata(abs(d)), d) if x > 0)), 'p': float(w.pvalue)}
m3 = means(3)
f = stats.friedmanchisquare(*m3)
out['friedman'] = {'chisq': float(f.statistic), 'p': float(f.pvalue)}

# SEV: several results, two main results (Mass, Welch; Climbed, Fisher), one change is enough: Holm across the two (same data as sevData())
mass = {'Control': [101.2, 99.8, 103.4, 100.9, 98.7, 102.2, 101.5, 99.1, 100.4, 102.8],
        'Drug': [103.9, 102.7, 105.1, 101.8, 104.4, 103.2, 106.0, 102.1, 104.8, 103.5]}
climbed = {'Control': [1, 0, 0, 1, 0, 0, 1, 0, 0, 0], 'Drug': [1, 1, 0, 1, 1, 1, 0, 1, 1, 1]}
w = stats.ttest_ind(mass['Drug'], mass['Control'], equal_var=False)
tab = [[sum(climbed['Control']), 10 - sum(climbed['Control'])], [sum(climbed['Drug']), 10 - sum(climbed['Drug'])]]
f = stats.fisher_exact(tab)
ps = [float(w.pvalue), float(f.pvalue)]
order = sorted(range(2), key=lambda i: ps[i]); adj = [0, 0]; run = 0
for r, i in enumerate(order):
    run = max(run, min(1, (2 - r) * ps[i])); adj[i] = run
out['several'] = {'welchP': ps[0], 'fisherP': ps[1], 'holm': adj, 'decision': min(adj)}
length = {'Control': [2.31, 2.45, 2.28, 2.52, 2.39, 2.41, 2.36, 2.48, 2.33, 2.44], 'Drug': [2.38, 2.51, 2.47, 2.42, 2.55, 2.40, 2.49, 2.53, 2.37, 2.46]}
lp = float(stats.ttest_ind(length['Drug'], length['Control'], equal_var=False).pvalue)
def holm(ps):
    order = sorted(range(len(ps)), key=lambda i: ps[i]); adj = [0] * len(ps); run = 0
    for r, i in enumerate(order):
        run = max(run, min(1, (len(ps) - r) * ps[i])); adj[i] = run
    return adj
out['cases'] = {'lengthP': lp,
  'one_main': {'main': ps[0], 'secondary': holm([ps[1], lp])},
  'all': {'decision': max(ps[0], lp)},
  'any': {'holm': holm([ps[0], ps[1], lp]), 'decision': min(holm([ps[0], ps[1], lp]))}}
# E4: a category with two questions: the generalised CMH test (general association) of Group stratified by Sex, by the Landis, Heyman and
# Koch (1978) formula written out here (numpy), on the data of e4Data() in tests/dead-paths.test.mjs
E4 = {('Control', 'Female'): ['red'] * 6 + ['green'] * 4 + ['blue'] * 2, ('Drug', 'Female'): ['red'] * 2 + ['green'] * 5 + ['blue'] * 5,
      ('Control', 'Male'): ['red'] * 5 + ['green'] * 5 + ['blue'] * 2, ('Drug', 'Male'): ['red'] * 3 + ['green'] * 3 + ['blue'] * 6}
cats = ['red', 'green', 'blue']; groups = ['Control', 'Drug']
D = np.zeros((len(groups) - 1) * (len(cats) - 1)); V = np.zeros((len(D), len(D)))
for sex in ['Female', 'Male']:
    n = np.array([[E4[(g, sex)].count(c) for c in cats] for g in groups], float); N = n.sum(); r = n.sum(1); c = n.sum(0)
    e = np.outer(r, c) / N
    D += (n - e)[:-1, :-1].ravel()
    Vr = (np.diag(r) * N - np.outer(r, r))[:-1, :-1]; Vc = (np.diag(c) * N - np.outer(c, c))[:-1, :-1]
    V += np.kron(Vr, Vc) / (N * N * (N - 1))
Q = float(D @ np.linalg.solve(V, D)); dfq = (len(groups) - 1) * (len(cats) - 1)
out['e4'] = {'Q': Q, 'df': dfq, 'p': float(stats.chi2.sf(Q, dfq))}
print(json.dumps(out, indent=1))
