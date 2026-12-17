# Independent reference for studentblock.mjs (NumPy, no shared code). Remakes refs-studentblock.json
# (run in test/). Exact bootstrap laws by enumerating every choice of k blocks (N^k equally likely
# resamples): the CDF of T* at a grid, P(T* infinite); sigma^2 and Bbar; Politis and Romano (1994)
# Lemma 1 for the stationary bootstrap variance.
import json, itertools, numpy as np
rng = np.random.default_rng(1119)
def series(n, phi):
    e = rng.standard_normal(n + 50); x = np.zeros(n + 50)
    for i in range(1, n + 50): x[i] = phi * x[i - 1] + e[i]
    return [round(float(v), 3) for v in x[50:]]
grid = [-4, -3, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3, 4]
cases = []
for cid, n, l, typ in [('circ8', 8, 2, 'circular'), ('mov9', 9, 3, 'moving'), ('mov10', 10, 2, 'moving'), ('circ11', 11, 3, 'circular'), ('mov12l4', 12, 4, 'moving')]:
    x = np.array(series(n, 0.4)); circ = typ == 'circular'
    N = n if circ else n - l + 1; k = n // l; n1 = k * l
    B = np.array([np.mean([x[(i + j) % n] for j in range(l)]) for i in range(N)])
    Bbar = B.mean(); sigma2 = l * ((B - Bbar) ** 2).mean()
    T = []
    for c in itertools.product(range(N), repeat=k):
        b = B[list(c)]
        if np.all(b == b[0]): m, s = b[0], 0.0  # equal block means: s* = 0 exactly (no rounding of the mean)
        else: m = b.mean(); s = np.sqrt(l * ((b - m) ** 2).mean())
        if s * s <= l * (64 * np.finfo(float).eps * np.abs(b).max()) ** 2: s = 0.0
        num = np.sqrt(n1) * (m - Bbar)
        T.append((np.inf * np.sign(num) if num != 0 else 0.0) if s == 0 else num / s)
    T = np.array(T)
    cases.append({'id': cid, 'x': x.tolist(), 'type': typ, 'blockLength': l, 'atoms': len(T), 'Bbar': Bbar, 'sigma2': sigma2,
                  'grid': grid, 'cdf': [float((T <= g).mean()) for g in grid], 'pInf': float(np.isinf(T).mean())})
# stationary: Lemma 1 written straight from the paper
xs = np.array(series(60, 0.5)); st = []
for b in [1, 2.5, 3.7, 8]:
    n = len(xs); p = 1 / b; m = xs.mean(); C = [((xs[: n - i] - m) * (xs[i:] - m)).sum() / n for i in range(n)]
    st.append({'b': b, 'sigma2': C[0] + 2 * sum(((1 - i / n) * (1 - p) ** i + (i / n) * (1 - p) ** (n - i)) * C[i] for i in range(1, n))})
json.dump({'source': 'test/studentblock.py, NumPy ' + np.__version__, 'cases': cases, 'stationary': {'x': xs.tolist(), 'values': st}}, open('refs-studentblock.json', 'w'), indent=1)
for c in cases: print(c['id'], c['atoms'], c['pInf'], c['cdf'][6])
