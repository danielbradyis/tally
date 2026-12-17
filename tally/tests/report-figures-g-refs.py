# Independent reference for the per-pair Hedges' g and its 95% CI (job report-figures, 5 Dec 2026). SciPy only: the
# noncentral t inverted with brentq (Steiger and Fouladi 1997), J the exact gamma factor (Hedges 1981).
# Welch's ANOVA pairs: the two groups' own pooled SD, df n1 + n2 - 2; one-way ANOVA pairs: root MSE of all groups, df N - k.
# Run from tally/: python3 tests/report-figures-g-refs.py > tests/report-figures-g-refs.json
# MIT License, Copyright (c) 2026 Daniel Brady.
import csv, json, math, os, sys
import numpy as np, scipy
from scipy import stats, optimize, special

here = os.path.dirname(os.path.abspath(__file__))
rows = list(csv.reader(open(os.path.join(here, '..', 'docs', 'design', 'figure-style-compare-2026-11-19', 'src', 'silkworm-example.csv'))))[1:]
order = ['Leaf', 'Blend', 'Pellet']
silk = [[float(r[3]) / float(r[2]) * 100 for r in rows if r[1] == g] for g in order]
cocoon = [[float(r[2]) for r in rows if r[1] == g] for g in order]
toy = [[1, 2, 3, 4, 5.5], [2, 4, 5, 6, 7], [3, 3.5, 6, 8, 9, 10]]

def J(df): return math.exp(special.gammaln(df / 2) - math.log(math.sqrt(df / 2)) - special.gammaln((df - 1) / 2))
def nc_limits(t, df):
    f = lambda nc, q: stats.nct.cdf(t, df, nc) - q
    lo = optimize.brentq(f, t - 50, t + 50, args=(0.975,), xtol=1e-12)
    hi = optimize.brentq(f, t - 50, t + 50, args=(0.025,), xtol=1e-12)
    return lo, hi
def g_of(diff, sp, df, n1, n2):
    k = math.sqrt(1 / n1 + 1 / n2); t = diff / (sp * k); j = J(df); lo, hi = nc_limits(t, df)
    return {'g': diff / sp * j, 'lower': lo * k * j, 'upper': hi * k * j}
def pairs(gs, how):
    out = []
    N = sum(len(g) for g in gs); mse = sum(((np.array(g) - np.mean(g)) ** 2).sum() for g in gs) / (N - len(gs))
    for i in range(len(gs)):
        for j in range(i + 1, len(gs)):
            a, b = np.array(gs[i]), np.array(gs[j]); n1, n2 = len(a), len(b)
            if how == 'welchanova':
                df = n1 + n2 - 2; sp = math.sqrt(((n1 - 1) * a.var(ddof=1) + (n2 - 1) * b.var(ddof=1)) / df)
            else:
                df = N - len(gs); sp = math.sqrt(mse)
            out.append(dict(of=[j, i], **g_of(b.mean() - a.mean(), sp, df, n1, n2)))
    return out
cases = []
for name, gs in [('silk', silk), ('cocoon', cocoon), ('toy', toy)]:
    for how in ['welchanova', 'anova']: cases.append({'name': name, 'test': how, 'groups': gs, 'pairs': pairs(gs, how)})
cases.append({'name': 'toy', 'test': 'logwelchanova', 'groups': toy, 'pairs': pairs([list(np.log(g)) for g in toy], 'welchanova')})
json.dump({'tool': 'SciPy ' + scipy.__version__ + ', NumPy ' + np.__version__, 'cases': cases}, sys.stdout, indent=1)
