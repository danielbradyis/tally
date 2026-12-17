# References for the statistics batch 22 fixes (9 Dec 2026): sb22.test.mjs reads refs-sb22fix.json.
# MIT, Copyright (c) 2026 Daniel Brady. From the published formulas with NumPy and mpmath (BSD), independently of the
# JavaScript (causal.mjs and curvelik.mjs were not read for this file).
# Run: <venv>/bin/python -I make_refs_sb22fix.py   (NumPy, mpmath)
#
# Weak instruments with two endogenous columns (the science review's case, 9 Dec 2026): n = 500, z1, z2, v1, v2, u standard
#   normal (NumPy default_rng(20261209)), e1 = z1 + z2 + v1, e2 = z1 + z2 + 0.02 z1 + v2, y = 0.5 e1 + 0.5 e2 + u + 0.5 v1;
#   a second case adds an exogenous w = 0.3 z1 + normal. Cragg-Donald (1993) statistic as Stock and Yogo (2005) eq. 3.6:
#   with M_W the residual maker of [1, exogenous], X = M_W [e1 e2], Zt = M_W [z1 z2], P = Zt (Zt'Zt)^-1 Zt',
#   Sigma = X'(I - P)X / (n - kz), statistic = min eig(Sigma^-1 X'PX) / K2.
# Robust line roC (data-sb22.json): the Lorentzian optimum of sum ln(1 + (r / RSDR)^2) with RSDR = P68 x N / (N - K), found in
#   50-digit arithmetic by Newton's method on the exact gradient and Hessian (RSDR fixed) alternated with the RSDR update
#   until both are stable to 1e-30.
# Robust 4PL roA: the same, with the gradient and Hessian by mpmath's numerical differentiation at 40 digits, from the
#   reference of make_refs_sb22.py (scipy least_squares, which stops short here: its gradient 1.5e-8 against 3e-10 at the
#   engine's answer after this fix).
import json, os
import numpy as np
import mpmath as mp

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-22-2026-12-09', 'data-sb22.json')))
OUT = os.path.join(HERE, 'refs-sb22fix.json')
R = {}

rng = np.random.default_rng(20261209)
n = 500
z1, z2, v1, v2, u, wn = (rng.standard_normal(n) for _ in range(6))
e1 = z1 + z2 + v1
e2 = z1 + z2 + 0.02 * z1 + v2
y = 0.5 * e1 + 0.5 * e2 + u + 0.5 * v1
w = 0.3 * z1 + wn

def cragg_donald(X, Z, W):
    MW = np.eye(n) - W @ np.linalg.solve(W.T @ W, W.T)
    Xt, Zt = MW @ X, MW @ Z
    P = Zt @ np.linalg.solve(Zt.T @ Zt, Zt.T)
    kz = W.shape[1] + Z.shape[1]
    S = Xt.T @ (np.eye(n) - P) @ Xt / (n - kz)
    return float(np.min(np.linalg.eigvals(np.linalg.solve(S, Xt.T @ P @ Xt)).real) / Z.shape[1])

X, Z, one = np.column_stack([e1, e2]), np.column_stack([z1, z2]), np.ones((n, 1))
R['weak'] = {'y': y.tolist(), 'e1': e1.tolist(), 'e2': e2.tolist(), 'z1': z1.tolist(), 'z2': z2.tolist(), 'w': w.tolist(),
             'cd': cragg_donald(X, Z, one), 'cdW': cragg_donald(X, Z, np.column_stack([one, w]))}

mp.mp.dps = 50
def lorentz_line(x, y):
    N, K = len(y), 2
    x = [mp.mpf(v) for v in x]; y = [mp.mpf(v) for v in y]
    xm = sum(x) / N; uu = [v - xm for v in x]; ym = sum(y) / N
    b = sum(a * (c - ym) for a, c in zip(uu, y)) / sum(a * a for a in uu); a0 = ym
    def rsdr(a0, b):
        r = sorted(abs(c - a0 - b * t) for t, c in zip(uu, y))
        h = mp.mpf('0.6827') * (N - 1); lo = int(mp.floor(h)); f = h - lo
        return (r[lo] + f * (r[lo + 1] - r[lo])) * N / (N - K)
    sc = rsdr(a0, b)
    for _ in range(500):
        for _ in range(200):
            g0 = g1 = h00 = h01 = h11 = mp.mpf(0)
            for t, c in zip(uu, y):
                r = c - a0 - b * t; z2_ = (r / sc) ** 2; d = 1 + z2_
                psi = 2 * r / (sc * sc * d)                 # -d/d(fit) of ln(1 + z^2)
                dpsi = 2 * (1 - z2_) / (sc * sc * d * d)    # d psi / d r
                g0 += psi; g1 += psi * t; h00 += dpsi; h01 += dpsi * t; h11 += dpsi * t * t
            det = h00 * h11 - h01 * h01
            da = (h11 * g0 - h01 * g1) / det; db = (h00 * g1 - h01 * g0) / det
            a0 += da; b += db
            if abs(da) + abs(db) < mp.mpf('1e-40'): break
        sn = rsdr(a0, b)
        if abs(sn - sc) < mp.mpf('1e-30'): sc = sn; break
        sc = sn
    return {'a': float(a0 - b * xm), 'b': float(b), 'rsdr': float(sc)}

R['roC'] = lorentz_line(D['roC']['x'], D['roC']['y'])

def lorentz_ll4(x, y, th):
    mp.mp.dps = 40
    x = [mp.mpf(v) for v in x]; y = [mp.mpf(v) for v in y]; N, K = len(y), 4
    f = lambda t, b, c, d, e: c + (d - c) / (1 + (t / e) ** b)
    def rsdr(th):
        r = sorted(abs(c - f(t, *th)) for t, c in zip(x, y))
        h = mp.mpf('0.6827') * (N - 1); lo = int(mp.floor(h)); fr = h - lo
        return (r[lo] + fr * (r[lo + 1] - r[lo])) * N / (N - K)
    obj = lambda th, sc: sum(mp.log(1 + ((c - f(t, *th)) / sc) ** 2) for t, c in zip(x, y))
    sh = lambda th, i, a: [th[k] + (a if k == i else 0) for k in range(4)]
    th = [mp.mpf(v) for v in th]; sc = rsdr(th)
    for _ in range(100):
        for _ in range(30):
            g = mp.matrix([mp.diff(lambda a: obj(sh(th, i, a), sc), 0) for i in range(4)])
            H = mp.matrix(4, 4)
            for i in range(4):
                for j in range(4):
                    H[i, j] = mp.diff(lambda a: obj(sh(th, i, a), sc), 0, 2) if i == j else mp.diff(lambda a, b: obj(sh(sh(th, i, a), j, b), sc), (0, 0), (1, 1))
            dl = mp.lu_solve(H, -g); th = [th[k] + dl[k] for k in range(4)]
            if mp.norm(dl) < mp.mpf('1e-30'): break
        sn = rsdr(th)
        if abs(sn - sc) < mp.mpf('1e-28'): sc = sn; break
        sc = sn
    if th[1] > th[2]: th = [-th[0], th[2], th[1], th[3]]
    return {'b': [float(v) for v in th], 'rsdr': float(sc)}

REF22 = json.load(open(os.path.join(HERE, 'refs-sb22.json')))
R['roA'] = lorentz_ll4(D['roA']['x'], D['roA']['y'], REF22['ro']['roA']['b'])
json.dump(R, open(OUT, 'w'), indent=0)
print('written', OUT, R['weak']['cd'], R['weak']['cdW'], R['roC'], R['roA'])
