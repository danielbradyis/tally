# Independent check of the two-row cases in r_ffh.json (2 x C tables): every table with the same margins, by
# meet in the middle (columns split in two halves, each half listed in full with NumPy; for each split of the
# first row's total, the second half sorted by log probability and searched). "As or less likely" with the same
# relative allowance 1e-7. Writes ffh_2row.json. Run: python3 test/make_ffh_2row.py (NumPy only; about 10 s).
import json, math, os
import numpy as np
here = os.path.dirname(os.path.abspath(__file__))
ref = json.load(open(os.path.join(here, 'r_ffh.json')))
LF = np.array([math.lgamma(k + 1) for k in range(20001)])
lc = lambda n, k: LF[n] - LF[k] - LF[n - k]
out = []
for case in ref['cases']:
    t = np.array(case['table'])
    if t.shape[0] != 2 and t.shape[1] != 2: continue
    if t.shape[0] != 2: t = t.T
    c = t.sum(0); r1 = int(t[0].sum()); N = int(t.sum()); C = len(c); h = C // 2
    sizes = [int(np.prod([min(cj, r1) + 1 for cj in part])) for part in (c[:h], c[h:])]
    if max(sizes) > 3e7: continue
    def side(cols):
        g = np.meshgrid(*[np.arange(0, min(cj, r1) + 1) for cj in cols], indexing='ij')
        return sum(x.ravel() for x in g), sum(lc(cj, x.ravel()) for cj, x in zip(cols, g))
    sA, lA = side(c[:h]); sB, lB = side(c[h:])
    lnorm = lc(N, r1); lobs = sum(lc(c[j], t[0][j]) for j in range(C)); lim = lobs + math.log1p(1e-7)
    o = np.lexsort((lB, sB)); sB, lB = sB[o], lB[o]
    starts = np.searchsorted(sB, np.arange(r1 + 2))
    parts = []
    for s in range(r1 + 1):
        a = lA[sA == s]
        if a.size == 0: continue
        lo, hi = starts[r1 - s], starts[r1 - s + 1]
        if lo == hi: continue
        b = lB[lo:hi]; bm = b[-1]; cum = np.concatenate([[0.0], np.cumsum(np.exp(b - bm))])
        k = np.searchsorted(b, lim - a, side='right')
        parts.append(float(np.sum(np.exp(a + bm - lnorm) * cum[k])))  # a + bm <= lnorm: no overflow
    p = min(1.0, math.fsum(parts))
    out.append({'id': case['id'], 'table': case['table'], 'p': p, 'rP': case['p']})
    print(case['id'], p, case['p'])
json.dump({'source': 'NumPy ' + np.__version__ + ', every table listed (meet in the middle), make_ffh_2row.py', 'cases': out}, open(os.path.join(here, 'ffh_2row.json'), 'w'), indent=1)
