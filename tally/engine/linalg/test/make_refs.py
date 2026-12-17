"""Reference values for test/linalg.test.mjs, by mpmath at 50 digits. Development only.
Run from tally/engine/linalg:  python3 test/make_refs.py   (writes test/refs.json)
Every matrix is taken exactly as the doubles the engine receives."""
import json, random
from mpmath import mp, mpf, matrix, svd_r, eigsy, cholesky, inverse, sqrt

mp.dps = 50
rnd = random.Random(20261118)
F = float

def hilbert(n, p): return [[1.0 / (i + j + 1) for j in range(p)] for i in range(n)]
def vander(xs, deg): return [[x ** d for d in range(deg + 1)] for x in xs]
def rand(n, p): return [[rnd.uniform(-1, 1) for _ in range(p)] for _ in range(n)]
def col(m, j): return [r[j] for r in m]
def with_cols(m, *cols): return [list(r) + [c[i] for c in cols] for i, r in enumerate(m)]

def near(eps):
    b = rand(12, 2)
    return with_cols(b, [b[i][0] + b[i][1] + eps * rnd.uniform(-1, 1) for i in range(12)])

ints = [[1, 2, 0], [1, 0, 3], [1, 5, 1], [1, 4, 4], [1, 7, 2], [1, 3, 6]]
ints = [[float(v) for v in r] for r in ints]
dummies = [[1.0, float(g == 0), float(g == 1), float(g == 2), float(i)] for i, g in enumerate([0, 0, 0, 1, 1, 1, 2, 2, 2])]
scaled = [[v * s for v, s in zip(r, [1e-3, 1.0, 1e3, 1e2])] for r in rand(15, 4)]

RECT = {
    'hilbert-4': hilbert(4, 4), 'hilbert-6': hilbert(6, 6), 'hilbert-8': hilbert(8, 8), 'hilbert-10': hilbert(10, 10),
    'hilbert-10x5': hilbert(10, 5), 'hilbert-12x7': hilbert(12, 7),
    'vandermonde-10-deg5': vander([i / 9 for i in range(10)], 5),
    'vandermonde-20-deg8': vander([i / 19 for i in range(20)], 8),
    'vandermonde-1to12-deg6': vander([float(i) for i in range(1, 13)], 6),
    'near-deficient-1e-6': near(1e-6), 'near-deficient-1e-9': near(1e-9), 'near-deficient-1e-11': near(1e-11),
    'deficient-duplicate-column': with_cols(ints, col(ints, 1)),
    'deficient-sum-column': with_cols(ints, [r[1] + r[2] for r in ints]),
    'deficient-dummy-trap': dummies,
    'deficient-zero-column': with_cols(ints, [0.0] * 6),
    'deficient-rank-1': [[float((i + 1) * (j + 1)) for j in range(4)] for i in range(7)],
    'deficient-wide-3x5': [[float(v) for v in r] for r in [[1, 2, 3, 4, 5], [2, 1, 0, 1, 2], [0, 3, 1, 4, 1]]],
    'random-5x3': rand(5, 3), 'random-8x8': rand(8, 8), 'random-30x6': rand(30, 6), 'random-40x10': rand(40, 10),
    'scaled-columns-15x4': scaled, 'one-by-one': [[3.5]], 'column-9x1': rand(9, 1),
}
RANK = {'deficient-duplicate-column': 3, 'deficient-sum-column': 3, 'deficient-dummy-trap': 4,
        'deficient-zero-column': 3, 'deficient-rank-1': 1, 'deficient-wide-3x5': 3}

def spd(n):
    b = rand(n + 3, n)
    return [[sum(b[k][i] * b[k][j] for k in range(n + 3)) + (1.0 if i == j else 0.0) for j in range(n)] for i in range(n)]
def sym(n):
    b = rand(n, n)
    return [[b[max(i, j)][min(i, j)] for j in range(n)] for i in range(n)]
def pascal(n):
    m = [[1.0] * n for _ in range(n)]
    for i in range(1, n):
        for j in range(1, n): m[i][j] = m[i - 1][j] + m[i][j - 1]
    return m
def wilkinson(n):
    h = (n - 1) // 2
    return [[float(abs(i - h)) if i == j else (1.0 if abs(i - j) == 1 else 0.0) for j in range(n)] for i in range(n)]

SYM = {
    'sym-hilbert-4': hilbert(4, 4), 'sym-hilbert-6': hilbert(6, 6), 'sym-hilbert-8': hilbert(8, 8), 'sym-hilbert-10': hilbert(10, 10),
    'sym-spd-5': spd(5), 'sym-spd-12': spd(12), 'sym-pascal-8': pascal(8),
    'sym-lehmer-7': [[min(i, j) / max(i, j) for j in range(1, 8)] for i in range(1, 8)],
    'sym-moler-6': [[float(i + 1) if i == j else float(min(i, j) - 1) for j in range(6)] for i in range(6)],
    'sym-wilkinson-21': wilkinson(21),
    'sym-indefinite-6': sym(6), 'sym-negative-definite-4': [[-v for v in r] for r in spd(4)],
    'sym-singular-2': [[1.0, 1.0], [1.0, 1.0]],
    'sym-repeated-eigenvalues-4': [[2.0, 0, 0, 0], [0, 2.0, 0, 0], [0, 0, 2.0, 0], [0, 0, 0, 5.0]],
    'sym-wide-scale-diagonal': [[1e-10, 0, 0], [0, 1.0, 0], [0, 0, 1e10]], 'sym-one-by-one': [[4.0]],
}

def M(a): return matrix([[mpf(v) for v in r] for r in a])
def rows(m): return [[F(m[i, j]) for j in range(m.cols)] for i in range(m.rows)]

def pivoted_r(X):
    """Householder-free reference: modified Gram-Schmidt with column pivoting at 50 digits
    (largest remaining column norm, lowest index on a tie). Returns perm and |R| rows."""
    n, p = X.rows, X.cols
    cols = [[X[i, j] for i in range(n)] for j in range(p)]
    perm, R = list(range(p)), [[mpf(0)] * p for _ in range(min(n, p))]
    for k in range(min(n, p)):
        norms = [sum(v * v for v in cols[j]) for j in range(k, p)]
        best = k + max(range(len(norms)), key=lambda t: (norms[t], -t))
        cols[k], cols[best] = cols[best], cols[k]; perm[k], perm[best] = perm[best], perm[k]
        for r in R[:k]: r[k], r[best] = r[best], r[k]
        nk = sqrt(sum(v * v for v in cols[k]))
        R[k][k] = nk
        if nk == 0: break
        q = [v / nk for v in cols[k]]
        for j in range(k + 1, p):
            d = sum(a * b for a, b in zip(q, cols[j]))
            R[k][j] = d
            cols[j] = [a - d * b for a, b in zip(cols[j], q)]
    return perm, [[F(abs(v)) for v in r] for r in R]

out = {'digits': mp.dps, 'rect': [], 'sym': []}
for name, a in RECT.items():
    n, p = len(a), len(a[0])
    beta0 = [1.0 + 0.5 * j for j in range(p)]
    y = [sum(a[i][j] * beta0[j] for j in range(p)) + 0.1 * rnd.uniform(-1, 1) for i in range(n)]
    X, Y = M(a), matrix([mpf(v) for v in y])
    U, S, V = svd_r(X, full_matrices=False)
    s = [S[i] for i in range(len(S))]
    rank = RANK.get(name, min(n, p))
    assert sum(1 for v in s if v > s[0] * mpf(10) ** -30) == rank, name
    Ur = U[:, :rank]
    fitted = Ur * (Ur.T * Y)
    resid = Y - fitted
    G = X.T * X
    perm, absR = pivoted_r(X)
    e = {'name': name, 'x': a, 'y': y, 'rank': rank, 'cond': F(s[0] / s[rank - 1]), 's': [F(v) for v in s],
         'residuals': [F(v) for v in resid], 'rss': F(sum(v * v for v in resid)), 'xtx': rows(G), 'pivot': perm, 'absR': absR}
    if rank == p:
        Vr = V.T  # svd_r returns V transposed
        beta = Vr * matrix([(Ur.T * Y)[i] / s[i] for i in range(p)])
        e['coefficients'] = [F(v) for v in beta]
        e['xtxInv'] = rows(inverse(G))
    out['rect'].append(e)
for name, a in SYM.items():
    A = M(a)
    ev = sorted(eigsy(A, eigvals_only=True))
    e = {'name': name, 'a': a, 'values': [F(v) for v in ev], 'pd': bool(ev[0] > mpf(10) ** -30 * max(abs(v) for v in ev))}
    e['cond'] = F(max(abs(ev[0]), abs(ev[-1])) / min(abs(v) for v in ev)) if all(v != 0 for v in ev) else None
    if e['pd']: e['L'] = rows(cholesky(A))
    out['sym'].append(e)
json.dump(out, open('test/refs.json', 'w'), separators=(',', ':'))
print(len(out['rect']), 'rectangular and', len(out['sym']), 'symmetric matrices written')
