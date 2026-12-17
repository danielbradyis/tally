# Independent reference numbers for tests/figures/graphs-more.test.mjs (block F3 task 2), from NumPy and SciPy, not
# from stats.js. Run from tally/:  python3 tests/figures/make-graph-refs-2.py   (writes refs-graphs-2.json)
# Paired differences: scipy.stats.ttest_rel(...).confidence_interval(0.95). Difference of two independent means:
# scipy.stats.ttest_ind(..., equal_var=False).confidence_interval(0.95) (Welch). Holder dots: holder means by
# numpy.mean, then the side's mean and t interval of the holder means (scipy.stats.t.ppf), and numpy.std(ddof=1).
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, os
import numpy as np
from scipy import stats

SETS = {
    'chow': [92, 101, 98, 110, 87, 95, 104, 99, 99, 93],
    'high-fat': [131, 142, 128, 150, 137, 145, 139, 139, 133, 148],
    'skewed': [1.2, 1.4, 1.5, 1.5, 1.7, 1.9, 2.0, 2.2, 2.6, 3.1, 4.8, 9.5, -3.0],
    'two': [3.25, 7.5],
    'negative': [-0.004, -0.0011, 0.0023, -0.0035, 0.0007, -0.002, 0.001],
}
PAIRS = [('chow', 'high-fat'), ('high-fat', 'chow')]
WELCH = [('high-fat', 'chow'), ('skewed', 'chow'), ('two', 'chow'), ('negative', 'two')]
HOLDERS = {   # side -> holders (cages), made-up values
    'Control': [[4.1, 4.5, 3.9, 4.8], [5.2, 5.0, 5.6], [3.6, 3.8, 4.0, 4.2, 3.7]],
    'Treated': [[6.3, 6.9, 6.1], [5.4, 5.8, 6.0, 5.5], [7.2, 7.0], [6.6, 6.4, 6.8, 7.1]],
}

def ci_of(a):
    a = np.array(a, dtype=float); n = a.size; m = float(a.mean()); sd = float(a.std(ddof=1))
    h = float(stats.t.ppf(0.975, n - 1)) * sd / np.sqrt(n)
    return {'n': int(n), 'mean': m, 'sd': sd, 'ciLo': m - h, 'ciHi': m + h}

out = {'tool': f'NumPy {np.__version__}, SciPy {__import__("scipy").__version__}', 'sets': SETS, 'holders': HOLDERS,
       'paired': {}, 'welch': {}, 'holderRefs': {}}
for a, b in PAIRS:
    r = stats.ttest_rel(SETS[b], SETS[a]); ci = r.confidence_interval(0.95)
    d = np.array(SETS[b], float) - np.array(SETS[a], float)
    out['paired'][f'{b}-{a}'] = {'mean': float(d.mean()), 'ciLo': float(ci.low), 'ciHi': float(ci.high), 'n': int(d.size)}
for b, a in WELCH:
    r = stats.ttest_ind(SETS[b], SETS[a], equal_var=False); ci = r.confidence_interval(0.95)
    out['welch'][f'{b}-{a}'] = {'diff': float(np.mean(SETS[b]) - np.mean(SETS[a])), 'ciLo': float(ci.low), 'ciHi': float(ci.high), 'df': float(r.df)}
for side, hs in HOLDERS.items():
    means = [float(np.mean(h)) for h in hs]
    out['holderRefs'][side] = dict(ci_of(means), holderMeans=means, median=float(np.median(means)),
                                   q1=float(np.percentile(means, 25, method='linear')), q3=float(np.percentile(means, 75, method='linear')))
here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, 'refs-graphs-2.json'), 'w') as f:
    json.dump(out, f, indent=1)
