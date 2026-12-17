# The I value of optimal designs (job stats-g3-s3, 10 Dec 2026; fix round 1: the region I-criterion). NumPy only, from the
# definition (Atkinson, Donev and Tobias 2007, ch. 10): when the candidates are the grid of each factor's settings,
#   I = trace(W (X'X)^-1), W = E[f(x) f(x)'] for x uniform over the box [min, max] of each factor.
# W is found here by Gauss-Legendre quadrature with 5 nodes per factor (exact for polynomials of degree <= 9 in each factor,
# enough for a quadratic model), independently of the closed-form moments the engine uses.
# Exhaustive optima are over every multiset of candidates. Writes refs-g3s3-ivalue.json beside this file.
# Run: <venv>/bin/python -I make_refs_g3s3_ivalue.py   (NumPy 2.5.5). MIT License, Copyright (c) 2026 Daniel Brady.
import itertools, json, os
from math import comb
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
JOB18 = os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-18-2026-12-09')

def terms_of(levels, model):
    k = len(levels); t = [(i,) for i in range(k)]
    if model != 'linear': t += list(itertools.combinations(range(k), 2))
    if model == 'quadratic': t += [(i, i) for i in range(k) if len(set(levels[i])) >= 3]
    return t

def rows(points, terms):
    return np.array([[1.0] + [np.prod([p[i] for i in t]) for t in terms] for p in points])

def region_w(levels, terms):
    # Gauss-Legendre on each factor's [lo, hi], tensor product; weights sum to 1 (the uniform distribution)
    x, w = np.polynomial.legendre.leggauss(5)
    nodes, wts = [], []
    for l in levels:
        lo, hi = min(l), max(l)
        nodes.append(lo + (x + 1) * (hi - lo) / 2); wts.append(w / 2)
    pts = list(itertools.product(*nodes)); ww = np.array([np.prod(c) for c in itertools.product(*wts)])
    F = rows(pts, terms)
    return F.T @ (F * ww[:, None])

def grid(levels):
    return [list(p) for p in itertools.product(*levels)]

def exhaustive(F, n, W):
    combs = np.array(list(itertools.combinations_with_replacement(range(F.shape[0]), n))); p = F.shape[1]
    Ms = np.einsum('sni,snj->sij', F[combs], F[combs])
    ok = np.linalg.matrix_rank(Ms) == p
    combs, Ms = combs[ok], Ms[ok]
    iv = np.einsum('sij,ji->s', np.linalg.inv(Ms), W)
    return combs, iv, np.linalg.slogdet(Ms)[1]

def ival(F, r, W):
    M = F[r].T @ F[r]
    return float(np.trace(np.linalg.inv(M) @ W))

out = {'made': 'make_refs_g3s3_ivalue.py, NumPy ' + np.__version__}

# 1. D-optimal designs that are unique: their region I value
cases = []
for factors, model, runs in [({'A': [-1, -0.5, 0, 0.5, 1]}, 'quadratic', 3),
                             ({'A': [-1, 1], 'B': [-1, 1], 'C': [-1, 1]}, 'interaction', 8)]:
    lv = list(factors.values()); t = terms_of(lv, model); cand = grid(lv); F = rows(cand, t); W = region_w(lv, t)
    combs, iv, ld = exhaustive(F, runs, W)
    best = np.flatnonzero(ld > ld.max() - 1e-9)
    assert len(best) == 1, 'not unique'
    cases.append({'factors': factors, 'model': model, 'runs': runs, 'design': [cand[j] for j in combs[best[0]]], 'I': float(iv[best[0]])})
out['cases'] = cases

# 2. Region I of every D-optimal design (every multiset reaching the largest det, keyed by its sorted rows; the test looks up
#    the engine's D design) and the exhaustive I-optimum: 2 factors quadratic 8 runs (coded and in raw units), and two 3-factor cases.
region = []
for name, factors, model, runs in [('q2n8', {'A': [-1, 0, 1], 'B': [-1, 0, 1]}, 'quadratic', 8),
                                   ('q2n8raw', {'A': [10, 20, 30], 'B': [0, 0.5, 1]}, 'quadratic', 8),
                                   ('i3n8', {'A': [-1, 1], 'B': [-1, 1], 'C': [-1, 1]}, 'interaction', 8),
                                   ('l3n5', {'A': [-1, 0, 1], 'B': [-1, 0, 1], 'C': [-1, 0, 1]}, 'linear', 5)]:
    lv = list(factors.values()); t = terms_of(lv, model); F = rows(grid(lv), t); W = region_w(lv, t)
    combs, iv, ld = exhaustive(F, runs, W)
    cand = grid(lv); top = np.flatnonzero(ld > ld.max() - 1e-9)
    iofd = {';'.join(sorted(','.join(repr(float(v)) for v in cand[j]) for j in combs[s])): float(iv[s]) for s in top}
    region.append({'name': name, 'factors': factors, 'model': model, 'runs': runs, 'IofD': iofd,
                   'Iopt': float(iv.min()), 'multisets': comb(F.shape[0] + runs - 1, runs)})
out['region'] = region

# 3. Batch 18 (refs-sb18.json holds the old candidate-average I): the region I of the engine's A and G designs (their rows
#    are unchanged; engine-answers-sb18.json), and the exhaustive region-I optimum where it can be listed.
E = json.load(open(os.path.join(JOB18, 'engine-answers-sb18.json')))
sb18 = []
for o in E['opt']:
    inp = o['input']; lv = list(inp['factors'].values()); t = terms_of(lv, inp.get('model', 'quadratic'))
    F = rows(grid(lv), t); W = region_w(lv, t); n = inp['runs']
    rec = {'name': o['name'], 'criterion': o['criterion']}
    if o['criterion'] != 'I': rec['I'] = ival(F, o['result']['rowIndex'], W)
    elif comb(F.shape[0] + n - 1, n) <= 700000:
        _, iv, _ = exhaustive(F, n, W); rec['exhaustiveOptimum'] = float(iv.min())
    sb18.append(rec)
out['sb18'] = sb18

with open(os.path.join(HERE, 'refs-g3s3-ivalue.json'), 'w') as f:
    json.dump(out, f, indent=1)
print(json.dumps(region, indent=1))
