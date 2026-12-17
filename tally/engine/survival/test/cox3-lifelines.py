# Tarone-Ware reference for survival part Cox-3, read by cox3-r.test.mjs. lifelines (MIT) 0.30.3.
# Data: the row 12.1 sets simulated by test/cox3-r.R (stored in test/cox3-r.json).
# Run from tally/engine/survival:  python3 test/cox3-lifelines.py
import json, lifelines
from lifelines.statistics import multivariate_logrank_test
r = json.load(open('test/cox3-r.json'))
out = {'versions': {'lifelines': lifelines.__version__}}
for key in ('two', 'three'):
    d = r['rep121'][key]['data']
    t = [row['time'] for row in d]; g = [row['group'] for row in d]; e = [row['event'] for row in d]
    res = {}
    for w in ('tarone-ware', None):
        kw = {'weightings': w} if w else {}
        x = multivariate_logrank_test(t, g, e, **kw)
        res['tw' if w else 'logrank'] = {'statistic': float(x.test_statistic), 'p': float(x.p_value), 'df': int(x.degrees_of_freedom)}
    out[key] = res
json.dump(out, open('test/cox3-lifelines.json', 'w'), indent=1)
