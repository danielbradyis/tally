# References for the labelled weaker comparison (sexgender.js, weaker). Run from tally/:
#   python3 -I tools/session-tester/test/make_weaker_refs.py
# statsmodels OLS end ~ side + start (the coefficient of side), NumPy for the change and the start gap.
import json, os
import numpy as np, pandas as pd, statsmodels, scipy
import statsmodels.formula.api as smf
here = os.path.dirname(os.path.abspath(__file__))
cases = json.load(open(os.path.join(here, 'fixtures', 'weaker-cases.json')))
out = {'versions': {'statsmodels': statsmodels.__version__, 'scipy': scipy.__version__, 'numpy': np.__version__}, 'cases': {}}
for name, c in cases.items():
    df = pd.DataFrame([{'side': 0, 'x': o['x'], 'y': o['y']} for o in c['g0']] + [{'side': 1, 'x': o['x'], 'y': o['y']} for o in c['g1']])
    fit = smf.ols('y ~ side + x', data=df).fit()
    a, b = df[df.side == 0], df[df.side == 1]
    pooled = np.sqrt(((len(a) - 1) * a.x.var(ddof=1) + (len(b) - 1) * b.x.var(ddof=1)) / (len(a) + len(b) - 2))
    out['cases'][name] = {'adjusted': float(fit.params['side']), 'slope': float(fit.params['x']),
        'change': float((b.y - b.x).mean() - (a.y - a.x).mean()), 'startGap': float((b.x.mean() - a.x.mean()) / pooled)}
json.dump(out, open(os.path.join(here, 'fixtures', 'weaker-refs.json'), 'w'), indent=1)
print('wrote weaker-refs.json', len(out['cases']), 'cases')
