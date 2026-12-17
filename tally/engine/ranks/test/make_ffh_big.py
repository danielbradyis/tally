# Independent check of r x c cases newly inside the exact range (ranks-6): every table with the same margins is
# listed with NumPy, "as or less likely" with the same relative allowance 1e-7. Writes ffh_big.json.
#  - 2 x 5 (ffh.net.5, .6): first row x = (x1..x5), sum r1; cells x1, x2 listed as side A, x3, x4 as side B
#    (sorted by sum, then log probability), x5 looped; for each x5 and each A entry, the matching B run is searched.
#  - 3 x 3 (ffh.net.27, .28): column 1 (x11, x21) looped; for each, the 3 x 2 rest has x12, x22 free (a grid).
# Run: python3 test/make_ffh_big.py (NumPy only; a few minutes).
import json, math, os, sys
import numpy as np
here = os.path.dirname(os.path.abspath(__file__))
ref = json.load(open(os.path.join(here, 'r_ffh.json')))
LF = np.array([math.lgamma(k + 1) for k in range(20001)])
REL = math.log1p(1e-7)

def two_by_five(t):
    t = np.array(t)
    if t.shape[0] != 2: t = t.T
    c = [int(v) for v in t.sum(0)]; r1 = int(t[0].sum()); N = int(t.sum())
    lc = lambda n, k: LF[n] - LF[k] - LF[n - k]
    lnorm = lc(N, r1); lobs = sum(lc(c[j], int(t[0][j])) for j in range(5)); lim = lobs + REL
    g = lambda c1, c2: np.meshgrid(np.arange(min(c1, r1) + 1), np.arange(min(c2, r1) + 1), indexing='ij')
    a1, a2 = g(c[0], c[1]); sA = (a1 + a2).ravel(); lA = (lc(c[0], a1) + lc(c[1], a2)).ravel()
    b1, b2 = g(c[2], c[3]); sB = (b1 + b2).ravel(); lB = (lc(c[2], b1) + lc(c[3], b2)).ravel()
    o = np.lexsort((lB, sB)); sB, lB = sB[o], lB[o]
    starts = np.searchsorted(sB, np.arange(r1 + 2))
    # per sum s: cumulative exp(lB - max of the run) and the run max
    bmax = np.full(r1 + 1, -np.inf); cum = np.zeros(lB.size + 1)
    for s in range(r1 + 1):
        lo, hi = starts[s], starts[s + 1]
        if lo == hi: continue
        bmax[s] = lB[hi - 1]; cum[lo + 1:hi + 1] = np.cumsum(np.exp(lB[lo:hi] - bmax[s]))
    oA = np.argsort(sA, kind='stable'); sA, lA = sA[oA], lA[oA]; startA = np.searchsorted(sA, np.arange(r1 + 2))
    parts = []
    for x5 in range(min(c[4], r1) + 1):
        l5 = lc(c[4], x5)
        for s in range(r1 - x5 + 1):
            al, ah = startA[s], startA[s + 1]; need = r1 - x5 - s
            lo, hi = starts[need], starts[need + 1]
            if al == ah or lo == hi: continue
            a = lA[al:ah] + l5
            k = np.searchsorted(lB[lo:hi], lim - a, side='right')
            v = np.where(k > 0, cum[lo + k], 0.0)  # cum[lo + k]: sum of the run's first k terms (relative to its max)
            parts.append(float(np.sum(np.exp(a + bmax[need] - lnorm) * v)))
    return min(1.0, math.fsum(parts))

def three_by_three(t):
    t = np.array(t, dtype=np.int64); r = t.sum(1); c = t.sum(0); N = int(t.sum())
    K = sum(LF[v] for v in r) + sum(LF[v] for v in c) - LF[N]
    lobs = K - sum(LF[v] for v in t.ravel()); lim = lobs + REL
    parts = []
    for x11 in range(min(r[0], c[0]) + 1):
        for x21 in range(max(0, c[0] - x11 - r[2]), min(r[1], c[0] - x11) + 1):
            x31 = c[0] - x11 - x21
            if x31 < 0 or x31 > r[2]: continue
            base = K - LF[x11] - LF[x21] - LF[x31]
            x12, x22 = np.meshgrid(np.arange(min(r[0] - x11, c[1]) + 1), np.arange(min(r[1] - x21, c[1]) + 1), indexing='ij')
            x32 = c[1] - x12 - x22; x13 = r[0] - x11 - x12; x23 = r[1] - x21 - x22; x33 = r[2] - x31 - x32
            ok = (x32 >= 0) & (x13 >= 0) & (x23 >= 0) & (x33 >= 0) & (x13 + x23 + x33 == c[2])
            lp = base - LF[x12[ok]] - LF[x22[ok]] - LF[x32[ok]] - LF[x13[ok]] - LF[x23[ok]] - LF[x33[ok]]
            sel = lp[lp <= lim]
            if sel.size: parts.append(float(np.sum(np.exp(sel))))
    return min(1.0, math.fsum(parts))

out = []
for case in ref['cases']:
    if case['id'] in ('ffh.net.5', 'ffh.net.6'): p = two_by_five(case['table'])
    elif case['id'] in ('ffh.net.27', 'ffh.net.28'): p = three_by_three(case['table'])
    else: continue
    out.append({'id': case['id'], 'table': case['table'], 'p': p, 'rP': case['p']})
    print(case['id'], p, case['p'], flush=True)
json.dump({'source': 'NumPy ' + np.__version__ + ', every table listed, make_ffh_big.py', 'cases': out}, open(os.path.join(here, 'ffh_big.json'), 'w'), indent=1)
