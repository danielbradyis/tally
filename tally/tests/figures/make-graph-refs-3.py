# F3 task 3: reference numbers for the crossover (paired `by`) graph, from NumPy and SciPy, not stats.js.
# Run from tally/:  python3 tests/figures/make-graph-refs-3.py   (writes refs-graphs-3.json)
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, os
import numpy as np, scipy
from scipy import stats

rng = np.random.default_rng(20261118)
n = 14
order = ['Placebo first' if k % 2 == 0 else 'Drug first' for k in range(n)]
placebo = np.round(rng.normal(120, 12, n), 1)
drug = np.round(placebo - 9 + np.where(np.array(order) == 'Drug first', 4, 0) + rng.normal(0, 5, n), 1)

def paired_ci(a, b):
    d = b - a
    m = float(np.mean(d))
    t = stats.ttest_rel(b, a)
    ci = t.confidence_interval(0.95)
    return {'n': int(len(d)), 'mean': m, 'lo': float(ci.low), 'hi': float(ci.high)}

out = {'numpy': np.__version__, 'scipy': scipy.__version__,
       'sides': {'Placebo': placebo.tolist(), 'Drug': drug.tolist()}, 'order': order,
       'all': paired_ci(placebo, drug), 'means': [float(np.mean(placebo)), float(np.mean(drug))], 'byLevel': {}}
for lev in ['Placebo first', 'Drug first']:
    m = np.array(order) == lev
    out['byLevel'][lev] = paired_ci(placebo[m], drug[m])
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-graphs-3.json'), 'w') as f:
    json.dump(out, f, indent=1)
print(out['all'], out['byLevel'])
