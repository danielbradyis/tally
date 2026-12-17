# Reference P values of the Brunner-Munzel test (row 2.15; job stats-g2-s2, 10 Dec 2026). For each case of
# refs-superiority-bm-r.json (R 4.3.3, package brunnermunzel 2.0: estimate, standard error and df), the statistic
# W = (estimate - 1/2) / se and the two-sided P = I_{df / (df + W^2)}(df / 2, 1/2), the regularised incomplete beta
# function of mpmath at 50 digits, independent of the engine's Boost t distribution. Cases with no se (no spread of the
# placements: the groups do not overlap, or every value is tied) have no test.
# Run: python3 make_refs_brunnermunzel_p.py (needs mpmath) > refs-brunnermunzel-p.json. MIT, Copyright (c) 2026 Daniel Brady.
import json, os, mpmath
mpmath.mp.dps = 50
here = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(here, 'refs-superiority-bm-r.json')))['cases']
out = {}
for k, c in R.items():
    se, df, est = c.get('bm_package_se'), c.get('bm_package_df'), c.get('bm_package_estimate')
    if se is None or df is None or not (se > 0):
        out[k] = {'test': None}
        continue
    w = (mpmath.mpf(est) - mpmath.mpf('0.5')) / mpmath.mpf(se)
    d = mpmath.mpf(df)
    p = mpmath.betainc(d / 2, mpmath.mpf('0.5'), 0, d / (d + w * w), regularized=True)
    out[k] = {'estimate': est, 'se': se, 'df': df, 'statistic': float(w), 'p': float(p)}
print(json.dumps({'made': 'python3 make_refs_brunnermunzel_p.py', 'mpmath': mpmath.__version__, 'from': 'refs-superiority-bm-r.json (R 4.3.3, brunnermunzel 2.0)', 'cases': out}, indent=1))
