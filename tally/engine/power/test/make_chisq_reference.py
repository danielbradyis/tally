"""Reference for engine/power/chisq.mjs (plan-novice L3b, 10 Dec 2026): SciPy noncentral chi-squared (ncx2), no engine code.
Run from tally/: python3 engine/power/test/make_chisq_reference.py   (writes chisq_reference.json beside it)
Power of the chi-square test of an r x c table: ncx2.sf(chi2.isf(alpha, df), df, n w^2); log-rank with k groups: lambda = D sum p (ln HR - mean)^2."""
import json, os, math
import numpy as np
from scipy import stats, optimize

here = os.path.dirname(os.path.abspath(__file__))
out = {'chisq': [], 'logrank': []}
for w, df, alpha, power in [(0.1, 1, .05, .8), (0.3, 1, .05, .8), (0.3, 4, .05, .8), (0.2, 3, .05, .9), (0.5, 6, .01, .8), (0.1, 6, .05, .8), (0.25, 2, .05, .95)]:
    crit = stats.chi2.isf(alpha, df)
    f = lambda n: stats.ncx2.sf(crit, df, n * w * w) - power
    nx = optimize.brentq(f, 1e-3, 1e7, xtol=1e-12, rtol=1e-14)
    n = math.ceil(nx - 1e-9)
    while stats.ncx2.sf(crit, df, (n - 1) * w * w) >= power:
        n -= 1
    out['chisq'].append({'w': w, 'df': df, 'alpha': alpha, 'power': power, 'nExact': nx, 'n': n})
for hr, alpha, power in [([1, .5], .05, .8), ([1, .7, .5], .05, .8), ([1, .8, .6, .5], .05, .9), ([1, .9, .9, .9, .6], .01, .8)]:
    k = len(hr)
    p = np.ones(k) / k
    lh = np.log(hr)
    v = float((p * (lh - (p * lh).sum()) ** 2).sum())
    df = k - 1
    crit = stats.chi2.isf(alpha, df)
    dx = optimize.brentq(lambda d: stats.ncx2.sf(crit, df, d * v) - power, 1e-3, 1e7, xtol=1e-12, rtol=1e-14)
    d = math.ceil(dx - 1e-9)
    while stats.ncx2.sf(crit, df, (d - 1) * v) >= power:
        d -= 1
    out['logrank'].append({'hazardRatios': hr, 'alpha': alpha, 'power': power, 'eventsExact': dx, 'events': d})
# Cohen's w from a table of chances: sqrt(sum (p - e)^2 / e)
t = np.array([[.2, .1, .05], [.1, .15, .4]])
e = np.outer(t.sum(1), t.sum(0))
out['w'] = {'probs': t.tolist(), 'w': float(math.sqrt(((t - e) ** 2 / e).sum()))}
json.dump(out, open(os.path.join(here, 'chisq_reference.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
