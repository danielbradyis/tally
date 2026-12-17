# Job W (12 November 2026): references for test/jobw.test.mjs, from SciPy and NumPy, independent of Tally's stats.js.
# Run: python3 tools/session-tester/test/make_jobw_refs.py (from tally/); prints JSON pasted into the test.
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, numpy as np
from scipy import stats
# split plot: (side, holder, sex, value); holder B4 holds one sex only and is left out of both tests
SPLIT = [('A','A1','female',10.1),('A','A1','female',11.0),('A','A1','male',12.2),('A','A2','female',9.4),('A','A2','male',11.9),('A','A2','male',12.6),
         ('A','A3','female',10.8),('A','A3','male',11.1),('A','A4','female',9.9),('A','A4','male',13.0),
         ('B','B1','female',12.5),('B','B1','male',13.1),('B','B2','female',11.7),('B','B2','male',14.4),('B','B3','female',13.3),('B','B3','female',12.1),('B','B3','male',13.8),
         ('B','B4','male',15.0),('B','B4','male',14.2),('B','B5','female',12.0),('B','B5','male',12.9)]
def holder_vals(side):
    out = []
    for h in sorted({r[1] for r in SPLIT if r[0] == side}):
        f = [r[3] for r in SPLIT if r[1] == h and r[2] == 'female']; m = [r[3] for r in SPLIT if r[1] == h and r[2] == 'male']
        if f and m: out.append(((np.mean(f) + np.mean(m)) / 2, np.mean(f) - np.mean(m)))
    return out
a, b = holder_vals('A'), holder_vals('B')
w = stats.ttest_ind([x[0] for x in b], [x[0] for x in a], equal_var=False)
i = stats.ttest_ind([x[1] for x in b], [x[1] for x in a], equal_var=False)
ref = {'split': {'n': [len(a), len(b)], 'diff': float(np.mean([x[0] for x in b]) - np.mean([x[0] for x in a])), 't': float(w.statistic), 'p': float(w.pvalue), 'df': float(w.df),
       'idiff': float(np.mean([x[1] for x in b]) - np.mean([x[1] for x in a])), 'it': float(i.statistic), 'ip': float(i.pvalue), 'idf': float(i.df)}}
# shares per holder, sexes apart, a combination with one holder: OLS of the share on side and sex (no interaction)
SH = [('A','A1','female',[1,0,1]),('A','A2','male',[0,0,1]),('B','B1','female',[1,1,1]),('B','B2','male',[1,0,1]),('B','B3','female',[1,1,0])]
y = np.array([np.mean(v) for *_, v in SH]); X = np.array([[1, s == 'B', x == 'male'] for s, _, x, _ in SH], float)
beta, *_ = np.linalg.lstsq(X, y, rcond=None); res = y - X @ beta; dfr = len(y) - 3; s2 = res @ res / dfr
se = np.sqrt(s2 * np.linalg.inv(X.T @ X)[1, 1]); t = beta[1] / se
ref['fallback'] = {'diff': float(beta[1]), 't': float(t), 'df': dfr, 'p': float(2 * stats.t.sf(abs(t), dfr))}
print(json.dumps(ref))
