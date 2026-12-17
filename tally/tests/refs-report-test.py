# Reference answers for tests/report-test.test.mjs (job report-test, 29 Nov 2026), from SciPy and NumPy only.
# Run: python3 -I tests/refs-report-test.py   (in tally/; writes tests/refs-report-test.json). Never shipped.
# Data: source/web/examples/silkworm-diets.csv (18 larvae, 3 diets): cocoon weight (g), and silk productivity (%) =
# silk shell weight / cocoon weight x 100. SciPy has no Dunn's test and no Hodges-Lehmann interval, so those are
# worked here from their definitions with SciPy's rank, normal and t functions (Dunn 1964 on joint ranks, no ties in
# these data; Holm's step-down adjustment kept monotone; the Hodges-Lehmann estimate as the median of all pairwise
# differences with the exact interval from the null distribution of U, counted over every split of the ranks).
# MIT License, Copyright (c) 2026 Daniel Brady.
import csv, json, itertools, os, sys
import numpy as np
import scipy
from scipy import stats

here = os.path.dirname(os.path.abspath(__file__))
rows = list(csv.DictReader(open(os.path.join(here, '..', 'source', 'web', 'examples', 'silkworm-diets.csv'), encoding='utf-8')))
ORDER = ['Leaf', 'Blend', 'Pellet']
def values(measure, groups):
    out = []
    for g in groups:
        r = [x for x in rows if x['Diet'] == g]
        c = np.array([float(x['Cocoon (g)']) for x in r]); s = np.array([float(x['Silk shell (g)']) for x in r])
        out.append(c if measure == 'cocoon' else np.round(s / c * 100, 6))   # the datasheet keeps a calculated column to 6 decimals, and the engine reads the datasheet
    return out

def holm(ps):
    order = np.argsort(ps); m = len(ps); adj = np.empty(m); run = 0.0
    for rank, i in enumerate(order):
        run = max(run, min(1.0, (m - rank) * ps[i])); adj[i] = run
    return [float(x) for x in adj]

def u_cdf(n1, n2):
    counts = {}
    for c in itertools.combinations(range(n1 + n2), n1):
        u = sum(c) - n1 * (n1 - 1) // 2
        counts[u] = counts.get(u, 0) + 1
    total = sum(counts.values()); cum = 0; cdf = []
    for u in range(n1 * n2 + 1):
        cum += counts.get(u, 0); cdf.append(cum / total)
    return cdf

def shift(later, earlier):
    d = np.sort(np.subtract.outer(later, earlier).ravel()); cdf = u_cdf(len(later), len(earlier))
    k = max(i + 1 for i in range(len(cdf)) if cdf[i] <= 0.025)   # the largest k with P(U <= k - 1) <= 0.025
    return {'estimate': float(np.median(d)), 'ci': [float(d[k - 1]), float(d[len(d) - k])]}

def pairs_of(k, control):
    return [(0, j) for j in range(1, k)] if control else [(i, j) for i in range(k) for j in range(i + 1, k)]

def welch_family(v, control=False):
    out = {'means': [{'mean': float(np.mean(x)), 'ci': [float(q) for q in stats.t.interval(0.95, len(x) - 1, loc=np.mean(x), scale=stats.sem(x))]} for x in v]}
    ps, prs = [], []
    for i, j in pairs_of(len(v), control):
        r = stats.ttest_ind(v[j], v[i], equal_var=False); ci = r.confidence_interval(0.95)
        ps.append(float(r.pvalue)); prs.append({'i': i, 'j': j, 'diff': float(np.mean(v[j]) - np.mean(v[i])), 'ci': [float(ci.low), float(ci.high)], 't': float(r.statistic), 'df': float(r.df)})
    for q, a in zip(prs, holm(ps) if len(v) > 2 else ps): q['p'] = a
    out['pairs'] = prs
    return out

def kruskal(v, control=False):
    h = stats.kruskal(*v); allv = np.concatenate(v); ranks = stats.rankdata(allv); n = len(allv)
    idx = np.cumsum([0] + [len(x) for x in v]); mr = [float(np.mean(ranks[idx[i]:idx[i + 1]])) for i in range(len(v))]
    ps, prs = [], []
    for i, j in pairs_of(len(v), control):
        se = np.sqrt(n * (n + 1) / 12 * (1 / len(v[i]) + 1 / len(v[j])))
        ps.append(float(2 * stats.norm.sf(abs(mr[j] - mr[i]) / se))); prs.append(dict({'i': i, 'j': j}, **shift(v[j], v[i])))
    for q, a in zip(prs, holm(ps)): q['p'] = a
    # epsilon squared (Tomczak and Tomczak 2014): H (n + 1) / (n^2 - 1) = H / (n - 1)
    return {'H': float(h.statistic), 'df': len(v) - 1, 'p': float(h.pvalue), 'epsilon2': float(h.statistic / (n - 1)), 'medians': [float(np.median(x)) for x in v], 'pairs': prs}

def mannwhitney(v):
    r = stats.mannwhitneyu(v[1], v[0], alternative='two-sided', method='exact')
    # probability of superiority: U of the later group over n1 n2 (ties count half)
    return {'U': float(r.statistic), 'p': float(r.pvalue), 'superiority': float(r.statistic / (len(v[0]) * len(v[1]))), 'medians': [float(np.median(x)) for x in v], 'pairs': [dict({'i': 0, 'j': 1}, **shift(v[1], v[0]))]}

out = {'made_with': 'SciPy %s, NumPy %s, Python %s' % (scipy.__version__, np.__version__, sys.version.split()[0]), 'script': 'tests/refs-report-test.py', 'order': ORDER, 'cases': {}}
for m in ['silk', 'cocoon']:
    v3, v2 = values(m, ORDER), values(m, ORDER[:2])
    out['cases'][m] = {'welch': welch_family(v2), 'welchanova': welch_family(v3), 'welchanova_control': welch_family(v3, True),
                       'mannwhitney': mannwhitney(v2), 'kruskal': kruskal(v3), 'kruskal_control': kruskal(v3, True)}

# ---- tied cases (fix round, science review of 29 Nov 2026): the typical difference is 0 and the groups still differ ----
# Leaf 12 x 1.70; Blend 7 x 1.70 and 5 x 1.80; Pellet 11 x 1.70 and 1 x 1.60 (cocoon weight, g).
# The Hodges-Lehmann estimate of Blend against Leaf is 0 although Blend holds every higher value: the direction is
# read from the ranks (U against n1 n2 / 2; Dunn's z), never from the sign of that estimate.
L = np.array([1.7] * 12); B = np.array([1.7] * 7 + [1.8] * 5); Pe = np.array([1.7] * 11 + [1.6])
def hl(later, earlier): return float(np.median(np.subtract.outer(later, earlier).ravel()))
# Mann-Whitney with ties, exact: with two distinct values U depends only on how many of the five 1.80 fall in Blend
# (hypergeometric); two-sided P = the chance of a U at least as far from n1 n2 / 2 as the one seen
r = stats.mannwhitneyu(B, L, alternative='two-sided', method='asymptotic')
def u_given(x):   # U of Blend over Leaf when x of the five 1.80 are in Blend: each beats the 1.70 of Leaf, ties count half
    blend = [1.8] * x + [1.7] * (12 - x); leaf = [1.8] * (5 - x) + [1.7] * (7 + x)
    return sum((b > a) + 0.5 * (b == a) for b in blend for a in leaf)
seen = u_given(5); pm = stats.hypergeom(24, 5, 12)
p_exact = float(sum(pm.pmf(x) for x in range(6) if abs(u_given(x) - 72) >= abs(seen - 72) - 1e-12))
tied_mw = {'U': float(r.statistic), 'p': p_exact, 'superiority': float(r.statistic / 144), 'medians': [float(np.median(L)), float(np.median(B))], 'estimate': hl(B, L), 'higher': 'Blend'}
assert seen == r.statistic
# Kruskal-Wallis with ties (SciPy corrects H for ties), Dunn's test on joint ranks with the tie-corrected variance, Holm
v = [L, B, Pe]; h = stats.kruskal(*v); allv = np.concatenate(v); ranks = stats.rankdata(allv); n = len(allv)
_, counts = np.unique(allv, return_counts=True); var = n * (n + 1) / 12 - float(np.sum(counts ** 3 - counts)) / (12 * (n - 1))
mr = [float(np.mean(ranks[i * 12:(i + 1) * 12])) for i in range(3)]
def dunn(which):
    ps, prs = [], []
    for i, j in which:
        z = (mr[j] - mr[i]) / np.sqrt(var * (1 / 12 + 1 / 12)); ps.append(float(2 * stats.norm.sf(abs(z))))
        prs.append({'i': i, 'j': j, 'z': float(z), 'estimate': hl(v[j], v[i])})
    for q, a in zip(prs, holm(ps)): q['p'] = a
    return prs
prs = dunn([(0, 1), (0, 2), (1, 2)])
out['tied'] = {'groups': {'Leaf': L.tolist(), 'Blend': B.tolist(), 'Pellet': Pe.tolist()}, 'mannwhitney': tied_mw,
               'kruskal': {'H': float(h.statistic), 'df': 2, 'p': float(h.pvalue), 'epsilon2': float(h.statistic / (n - 1)), 'medians': [float(np.median(x)) for x in v], 'pairs': prs, 'pairs_control': dunn([(0, 1), (0, 2)])}}
json.dump(out, open(os.path.join(here, 'refs-report-test.json'), 'w', encoding='utf-8'), indent=1)
print('written', len(out['cases']), 'measures x', len(out['cases']['silk']), 'cases')
