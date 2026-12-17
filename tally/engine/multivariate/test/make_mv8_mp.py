# Set 8 reference: nearly collinear responses. Exact answers for the double-precision inputs, by
# mpmath at 60 digits (independent of Tally's code and of R; R's own manova and lda form X'X, so
# at correlations beyond about 1 - 1e-8 R itself is off by more than 1e-8). Writes mv8_mp.json.
# Run: python3 -I test/make_mv8_mp.py   (numpy for the data, mpmath for the arithmetic)
import json, os, numpy as np, mpmath as mp
mp.mp.dps = 60
rng = np.random.default_rng(20261119)

def M(A): return mp.matrix([[mp.mpf(float(v)) for v in r] for r in A])
def centre(A):
    n = A.rows; out = A.copy()
    for j in range(A.cols):
        m = sum(A[i, j] for i in range(n)) / n
        for i in range(n): out[i, j] = A[i, j] - m
    return out
def geneig(H, E):  # eigenvalues of E^-1 H, descending, by Cholesky of E at 60 digits
    L = mp.cholesky(E); Li = L ** -1
    C = Li * H * Li.T; C = (C + C.T) / 2
    w, V = mp.eigsy(C)
    order = sorted(range(len(w)), key=lambda i: -w[i])
    vecs = Li.T * V
    return [w[i] for i in order], [[vecs[r, i] for i in order] for r in range(vecs.rows)]

def make(n, p, one_minus_r, groups, shift):
    # columns: z, z + eps * u (correlation about 1 - one_minus_r), then independent columns
    z = rng.standard_normal(n); u = rng.standard_normal(n)
    eps = np.sqrt(2 * one_minus_r)
    cols = [z, z + eps * u] + [rng.standard_normal(n) for _ in range(p - 2)]
    Y = np.column_stack(cols) * 3.0 + 10.0
    g = np.array([i % groups for i in range(n)])
    for k in range(groups):  # group effect along the small direction and the shared one
        Y[g == k, 1] += shift * eps * k
        Y[g == k, 0] += 0.3 * k
    return Y, g

cases = []
for i, omr in enumerate([1e-6, 1e-8, 1e-10, 1e-12]):
    for p, groups in [(2, 3), (3, 4)]:
        n = 30
        Y, g = make(n, p, omr, groups, 1.5)
        Ym = M(Y)
        # within (E) and between (H) from exact arithmetic on the given doubles
        idx = [[r for r in range(n) if g[r] == k] for k in range(groups)]
        W = mp.zeros(p, p); B = mp.zeros(p, p); gm = [sum(Ym[r, j] for r in range(n)) / n for j in range(p)]
        for rows in idx:
            mk = [sum(Ym[r, j] for r in rows) / len(rows) for j in range(p)]
            for r in rows:
                d = [Ym[r, j] - mk[j] for j in range(p)]
                for a in range(p):
                    for b in range(p): W[a, b] += d[a] * d[b]
            for a in range(p):
                for b in range(p): B[a, b] += len(rows) * (mk[a] - gm[a]) * (mk[b] - gm[b])
        lam, vec = geneig(B, W)
        q = groups - 1; s = min(p, q); lam = lam[:s]
        wilks = mp.mpf(1); pillai = mp.mpf(0); hl = mp.mpf(0)
        for l in lam: wilks /= 1 + l; pillai += l / (1 + l); hl += l
        # LDA scaling: a' S a = 1, S = W / (n - g); sign: largest |entry| positive
        root = mp.sqrt(n - groups); scal = []
        for j in range(s):
            v = [vec[r][j] * root for r in range(p)]
            big = max(range(p), key=lambda r: abs(v[r]))
            if v[big] < 0: v = [-x for x in v]
            scal.append([float(x) for x in v])
        # Hotelling two sample on groups 0 and 1, and one sample on the whole data (mu = 10)
        X1 = [r for r in range(n) if g[r] == 0]; X2 = [r for r in range(n) if g[r] == 1]
        def sub(rows): return mp.matrix([[Ym[r, j] for j in range(p)] for r in rows])
        A1, A2 = sub(X1), sub(X2)
        C1, C2 = centre(A1), centre(A2)
        v2 = len(X1) + len(X2) - 2
        S2 = (C1.T * C1 + C2.T * C2) / v2
        d = mp.matrix([sum(A1[r, j] for r in range(A1.rows)) / A1.rows - sum(A2[r, j] for r in range(A2.rows)) / A2.rows for j in range(p)])
        D2 = (d.T * mp.lu_solve(S2, d))[0]
        C = centre(Ym); S1 = C.T * C / (n - 1)
        m1 = mp.matrix([sum(Ym[r, j] for r in range(n)) / n - 10 for j in range(p)])
        T1 = n * (m1.T * mp.lu_solve(S1, m1))[0]
        cases.append({ 'id': f'collinear-{omr:g}-p{p}-g{groups}', 'oneMinusR': omr, 'Y': Y.tolist(), 'g': g.tolist(),
            'eigenvalues': [float(l) for l in lam], 'wilks': float(wilks), 'pillai': float(pillai), 'hotellingLawley': float(hl),
            'scaling': [[scal[j][r] for j in range(s)] for r in range(p)], 'D2': float(D2), 'T2one': float(T1) })
json.dump({ 'note': 'mpmath 60 digits on the double inputs; see make_mv8_mp.py', 'cases': cases },
          open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mv8_mp.json'), 'w'), indent=0)
print(len(cases), 'cases')
