"""Independent NumPy simulations of the power of the follow-up comparisons and of several main results (11 November
2026), for test/family.test.mjs. Written from the methods, not from the tester's code: SciPy's Welch t test,
statsmodels' Holm, and correlated normal results drawn with NumPy. Run from tally/:
    python3 -I tools/session-tester/test/make_family_power_refs.py
Writes test/fixtures/family-power-refs.json. Never shipped."""
import json, pathlib, numpy as np, scipy.stats as ss
from statsmodels.stats.multitest import multipletests
here = pathlib.Path(__file__).resolve().parent / 'fixtures'
R = 20000; rng = np.random.default_rng(20261111)
def control(n, eff, sd):
    hits = np.zeros(len(eff) - 1); anyh = 0
    for _ in range(R):
        g = [rng.normal(e, sd, n) for e in eff]
        p = [ss.ttest_ind(g[j], g[0], equal_var=False).pvalue for j in range(1, len(eff))]
        a = multipletests(p, method='holm')[1]; hits += a < 0.05; anyh += (a < 0.05).any()
    return {'each': list(hits / R), 'any': anyh / R}
def several(n, d, m, r, rule):
    cov = np.full((m, m), r) + np.eye(m) * (1 - r); first = allh = bonf = 0
    for _ in range(R):
        a = rng.multivariate_normal(np.zeros(m), cov, n); b = rng.multivariate_normal(np.full(m, d), cov, n)
        p = np.array([ss.ttest_ind(b[:, j], a[:, j], equal_var=False).pvalue for j in range(m)])
        bonf += p[0] < 0.05 / m; allh += (p < 0.05).all()
    return {'bonf': bonf / R, 'all': allh / R}
out = {'runs': R, 'control': {'n': 8, 'effects': [0, 1, 1], 'sd': 1, **control(8, [0, 1, 1], 1)},
       'several': {'n': 12, 'd': 0.9, 'm': 2, 'r': 0.5, **several(12, 0.9, 2, 0.5, 'all')}}
(here / 'family-power-refs.json').write_text(json.dumps(out, indent=1)); print(out)
