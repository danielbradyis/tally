# Independent reference numbers for tests/figures/graphs.test.mjs (block F3), from NumPy and SciPy, not from stats.js.
# Run from tally/:  python3 tests/figures/make-graph-refs.py   (NumPy 2.x, SciPy 1.x; used only to write refs-graphs.json)
# Mean and 95% CI: t interval, scipy.stats.t.ppf(0.975, n - 1). SD: numpy.std(ddof=1). Quartiles: numpy.percentile,
# method 'linear' (Hyndman and Fan type 7). Box whiskers: Tukey, furthest value within 1.5 IQR of the box.
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, os
import numpy as np
from scipy import stats

SETS = {
    'chow': [92, 101, 98, 110, 87, 95, 104, 99, 99, 93],
    'high-fat': [131, 142, 128, 150, 137, 145, 139, 139, 133, 148],
    'skewed': [1.2, 1.4, 1.5, 1.5, 1.7, 1.9, 2.0, 2.2, 2.6, 3.1, 4.8, 9.5, -3.0],
    'tied': [5, 5, 5, 5, 5, 5],
    'two': [3.25, 7.5],
    'one': [42.0],
    'negative': [-0.004, -0.0011, 0.0023, -0.0035, 0.0007, -0.002, 0.001],
}

def ref(x):
    a = np.array(x, dtype=float); n = a.size
    out = {'n': int(n), 'mean': float(a.mean()), 'median': float(np.median(a))}
    q1, q3 = np.percentile(a, [25, 75], method='linear')
    out['q1'], out['q3'] = float(q1), float(q3)
    iqr = q3 - q1
    inside = a[(a >= q1 - 1.5 * iqr) & (a <= q3 + 1.5 * iqr)]
    out['whiskerLo'], out['whiskerHi'] = float(min(inside.min(), q1)), float(max(inside.max(), q3))
    out['beyond'] = int(n - inside.size)
    if n > 1:
        sd = float(a.std(ddof=1)); out['sd'] = sd
        h = float(stats.t.ppf(0.975, n - 1)) * sd / np.sqrt(n)
        out['ciLo'], out['ciHi'] = float(a.mean() - h), float(a.mean() + h)
    return out

def kde_ref(x):
    # Silverman's rule of thumb (R bw.nrd0), recomputed here; density from scipy.stats.gaussian_kde at 128 even heights
    a = np.array(x, dtype=float); n = a.size; sd = a.std(ddof=1)
    q1, q3 = np.percentile(a, [25, 75], method='linear')
    bw = 0.9 * min(sd, (q3 - q1) / 1.34) * n ** -0.2
    at = np.linspace(a.min(), a.max(), 128)
    return {'bw': float(bw), 'at': at.tolist(), 'density': stats.gaussian_kde(a, bw_method=bw / sd)(at).tolist()}

here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, 'refs-graphs.json'), 'w') as f:
    json.dump({'tool': f'NumPy {np.__version__}, SciPy {__import__("scipy").__version__}', 'sets': SETS,
               'refs': {k: ref(v) for k, v in SETS.items()},
               'kde': {k: kde_ref(SETS[k]) for k in ['chow', 'high-fat', 'skewed', 'two', 'negative']}}, f, indent=1)
