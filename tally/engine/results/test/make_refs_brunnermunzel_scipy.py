# SciPy's Brunner-Munzel test on the cases of refs-superiority.json (row 2.15; job stats-g2-s2, 10 Dec 2026), a second reference beside
# refs-brunnermunzel-p.json: scipy.stats.brunnermunzel(a, b, alternative='two-sided', distribution='t') gives the statistic and the P;
# the df is SciPy's documented Satterthwaite form, written out here from the placements (SciPy returns no df). Cases with no spread of the
# placements give SciPy no finite statistic and are stored as null. Made after the engine's answers were committed (d8d8977a5).
# Run: python3 make_refs_brunnermunzel_scipy.py > refs-brunnermunzel-scipy.json (needs scipy, BSD). MIT, Copyright (c) 2026 Daniel Brady.
import json, os, warnings
import numpy as np, scipy
from scipy import stats
here = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(here, 'refs-superiority.json')))
out = {}
for k, c in D.items():
    a, b = np.array(c['a'], float), np.array(c['b'], float)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        r = stats.brunnermunzel(a, b, alternative='two-sided', distribution='t')
    if not (np.isfinite(r.statistic) and np.isfinite(r.pvalue)):
        out[k] = {'test': None}
        continue
    n1, n2 = len(a), len(b)
    rk = stats.rankdata(np.concatenate([a, b])); r1, r2 = rk[:n1], rk[n1:]
    i1, i2 = stats.rankdata(a), stats.rankdata(b)
    s1 = np.sum((r1 - i1 - r1.mean() + (n1 + 1) / 2) ** 2) / (n1 - 1)
    s2 = np.sum((r2 - i2 - r2.mean() + (n2 + 1) / 2) ** 2) / (n2 - 1)
    df = (n1 * s1 + n2 * s2) ** 2 / ((n1 * s1) ** 2 / (n1 - 1) + (n2 * s2) ** 2 / (n2 - 1))
    out[k] = {'statistic': float(r.statistic), 'p': float(r.pvalue), 'df': float(df)}
print(json.dumps({'made': 'python3 make_refs_brunnermunzel_scipy.py', 'scipy': scipy.__version__, 'call': "stats.brunnermunzel(a, b, alternative='two-sided', distribution='t')", 'cases': out}, indent=1))
