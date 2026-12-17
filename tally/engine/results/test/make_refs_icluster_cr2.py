# Independent reference for the few-cluster rule of results/icluster.mjs (QUESTIONS.md 19 November 2026,
# "icluster few vials: CR2"), written from the papers in NumPy, with no code from icluster.mjs or survival.mjs:
# - GEE part: its own glm fit (binomial cloglog with offset, IRLS) on rows rebuilt here from the edges, then CR2 in
#   RESIDUAL space (Bell and McCaffrey 2002: A_g = (I - H_gg)^(-1/2) on the working-weighted rows, as clubSandwich
#   for glm) and the Bell-McCaffrey df of each contrast from the full N x N (I - H) (Pustejovsky and Tipton 2018,
#   eq. for the Satterthwaite df with working model = identity). icluster.mjs works in score space; the two agree
#   exactly in theory, so this checks the algebra.
# - Design df: the same residual-space formula on the fly columns (intercept, within, treatment, interaction).
# - Weibull part: per-fly scores by central differences (Richardson) of each fly's log-likelihood at R's survreg
#   estimate, shares Omega_g = sum of u u', then the pseudo-linear residual-space form with X_g = Omega_g^(1/2),
#   e_g = Omega_g^(+1/2) s_g, bread M = the inverse of the per-fly minus Hessians summed (the observed information),
#   so H = X M X' is not idempotent and Var(e) = (I - H)(I - H)' (Pustejovsky and Tipton 2018 in general form).
#   Tolerance about 1e-6 for that part (finite differences, and R's estimate agrees with the engine's to about 1e-7).
# Inputs from refs-icluster.json only (R's data, bin edges and survreg estimates; nothing from the engine).
# P and 95% limits from mpmath's Student t (outside the engine's distribution code).
# Run from tally/engine/results/test: python3 make_refs_icluster_cr2.py (writes refs-icluster-cr2.json).
import json, math, os
import numpy as np
import mpmath as mp

here = os.path.dirname(os.path.abspath(__file__))
mp.mp.dps = 30

# Student t from mpmath (regularised incomplete beta), for P and the 95% limits.
def t_p(t, df): return float(mp.betainc(df / 2, mp.mpf(1) / 2, 0, df / (df + t * t), regularized=True))
def t_q(df): return float(mp.findroot(lambda x: mp.betainc(df / 2, mp.mpf(1) / 2, 0, df / (df + x * x), regularized=True) - mp.mpf('0.05'), 2.5))
def pci(coef, se, df):
    q = t_q(df); return {'p': t_p(coef / se, df), 'lower': coef - q * se, 'upper': coef + q * se}
REF = json.load(open(f'{here}/refs-icluster.json'))

def rows(L, R, e):
    out = []
    for i in range(len(L)):
        for j in range(1, len(e)):
            a, b = e[j - 1], e[j]
            if L[i] > a: out.append((i, j, 0, math.log(min(b, L[i]) - a)))
            if R[i] is not None and R[i] <= b: out.append((i, j, 1, math.log(R[i] - L[i]))); break
            if R[i] is None and L[i] <= b: break
    return out

def msqrt_inv(A):
    v, U = np.linalg.eigh((A + A.T) / 2)
    return U @ np.diag(1 / np.sqrt(v)) @ U.T

def psd_pow(A, f, tol=1e-12):
    v, U = np.linalg.eigh((A + A.T) / 2); mx = max(abs(v).max(), 0)
    g = np.array([f(x) if x > tol * mx else 0.0 for x in v])
    return U @ np.diag(g) @ U.T

def cr2_residual(Xt, et, groups, M):
    """Xt, et: weighted rows; groups: list of row-index arrays; M = bread. Returns V and a df(c) function.
    CR2 as in the score-space rule: A_g = (I - H_gg)^(-1/2); df from Cov(e) = (I - H)(I - H)', which is (I - H)
    when M = (X'X)^-1 (the GEE and design parts)."""
    N = Xt.shape[0]; H = Xt @ M @ Xt.T; IH = np.eye(N) - H
    A = [psd_pow(IH[np.ix_(g, g)], lambda l: 1 / math.sqrt(l), 0) for g in groups]
    meat = np.zeros((Xt.shape[1],) * 2)
    for g, Ag in zip(groups, A):
        u = Xt[g].T @ Ag @ et[g]; meat += np.outer(u, u)
    V = M @ meat @ M
    def df(c):
        gs = [IH[:, g] @ (Ag @ (Xt[g] @ (M @ c))) for g, Ag in zip(groups, A)]
        Gm = np.array(gs); S = Gm @ Gm.T
        return float(np.trace(S) ** 2 / (S * S).sum())
    return V, df

def design_df(cell, vial):
    X = np.array([[1, c >> 1, c & 1, (c >> 1) & (c & 1)] for c in cell], float)
    keys = list(dict.fromkeys(vial)); groups = [np.array([i for i, v in enumerate(vial) if v == k]) for k in keys]
    M = np.linalg.inv(X.T @ X); _, df = cr2_residual(X, np.zeros(len(cell)), groups, M)
    return lambda c: df(np.concatenate([[0.0], c]))

def weibull_ll(th, l, r, x):
    sig = math.exp(th[4]); eta = float(np.dot(x, th[:4]))
    S = lambda t: math.exp(-math.exp((math.log(t) - eta) / sig))
    if l == 0: return math.log(1 - S(r))
    if r is None: return math.log(S(l))
    return math.log(S(l) - S(r))

def grad(f, th, h=1e-4):
    g = np.zeros(len(th))
    for a in range(len(th)):
        def d(hh):
            e = np.zeros(len(th)); e[a] = hh; return (f(th + e) - f(th - e)) / (2 * hh)
        g[a] = (4 * d(h / 2) - d(h)) / 3
    return g

out = {'made': 'python3 make_refs_icluster_cr2.py', 'numpy': np.__version__, 'cases': []}
for c in REF['cases']:
    d = c['data']; L = d['lastAlive']; R = d['foundDead']
    w = [1 if v == 'mut' else 0 for v in d['within']]; t = [1 if v == 'yeast' else 0 for v in d['treatment']]
    cell = [2 * a + b for a, b in zip(w, t)]; vial = d['cluster']
    e = c['edges']; K = len(e) - 1; pp = rows(L, R, e)
    X = np.array([[1.0] + [1.0 if bj == j else 0.0 for j in range(2, K + 1)] + [w[i], t[i], w[i] * t[i]] for i, bj, _, _ in pp])
    y = np.array([q[2] for q in pp], float); off = np.array([q[3] for q in pp])
    b = np.zeros(X.shape[1]); b[0] = -3
    for _ in range(100):   # IRLS, cloglog
        eta = X @ b + off; mu = -np.expm1(-np.exp(eta)); dm = np.exp(eta - np.exp(eta)); v = mu * (1 - mu)
        W = dm * dm / v; z = eta - off + (y - mu) / dm
        nb = np.linalg.solve(X.T @ (W[:, None] * X), X.T @ (W * z))
        if np.max(abs(nb - b)) < 1e-13: b = nb; break
        b = nb
    eta = X @ b + off; mu = -np.expm1(-np.exp(eta)); dm = np.exp(eta - np.exp(eta)); v = mu * (1 - mu); W = dm * dm / v
    sw = np.sqrt(W); Xt = sw[:, None] * X; et = sw * (y - mu) / dm
    keys = list(dict.fromkeys(vial)); rv = [vial[q[0]] for q in pp]
    groups = [np.array([k for k, g in enumerate(rv) if g == key]) for key in keys]
    M = np.linalg.inv(Xt.T @ Xt); V, df = cr2_residual(Xt, et, groups, M)
    p = X.shape[1]; iw, it, iwt = p - 3, p - 2, p - 1
    def C(pairs):
        cc = np.zeros(p)
        for k, val in pairs: cc[k] = val
        return cc
    con = {'interaction': C([(iwt, 1)]), 'simple0': C([(it, 1)]), 'simple1': C([(it, 1), (iwt, 1)]), 'line0': C([(iw, 1)]), 'line1': C([(iw, 1), (iwt, 1)])}
    ddf = design_df(cell, vial)
    dcon = {'interaction': [0, 0, 1], 'simple0': [0, 1, 0], 'simple1': [0, 1, 1], 'line0': [1, 0, 0], 'line1': [1, 0, 1]}
    gee = {k: {'coef': float(cc @ b), 'se': float(math.sqrt(cc @ V @ cc)), 'df': df(cc), 'designDf': ddf(np.array(dcon[k], float))} for k, cc in con.items()}
    for g in gee.values():   # P and limits on the Bell-McCaffrey df, only where both df reach 3 (the rule)
        if min(g['df'], g['designDf']) >= 3: g.update(pci(g['coef'], g['se'], g['df']))
    # Weibull: per-fly scores and minus Hessians at the engine's estimate (th in the engine's cell coding)
    # survreg coding (Intercept, within, treatment, within:treatment) to cell coding (cells 1, 2, 3 = t, w, w and t)
    sc = c['survreg']['coefficients']; th = np.array([sc[0], sc[2], sc[1], sc[1] + sc[2] + sc[3], math.log(c['survreg']['scale'])]); q = 5
    xs = [np.array([1.0, cl == 1, cl == 2, cl == 3], float) for cl in cell]
    sums, shares, info = {}, {}, {}
    for i in range(len(L)):
        f = lambda th_, i=i: weibull_ll(th_, L[i], R[i], xs[i])
        u = grad(f, th); Hm = np.zeros((q, q))
        for a in range(q):
            ea = np.zeros(q); h = 1e-4; ea[a] = h
            Hm[a] = (grad(f, th + ea, 1e-4) - grad(f, th - ea, 1e-4)) / (2 * h)
        k = vial[i]; sums[k] = sums.get(k, 0) + u; shares[k] = shares.get(k, 0) + np.outer(u, u); info[k] = info.get(k, 0) + (-(Hm + Hm.T) / 2)
    Om = [shares[k] for k in keys]; s = [sums[k] for k in keys]
    # A vial whose flies share one cell has Omega_g of rank 2 (x and log scale); finite-difference noise in its
    # null directions (about 1e-8 relative) is cut at 1e-6 of the largest eigenvalue, as the exact rank requires.
    Xp = np.vstack([psd_pow(O, math.sqrt, 1e-6) for O in Om]); ep = np.concatenate([psd_pow(O, lambda l: 1 / math.sqrt(l), 1e-6) @ sg for O, sg in zip(Om, s)])
    gp = [np.arange(q * g, q * g + q) for g in range(len(Om))]
    Mw = np.linalg.inv(sum(info[k] for k in keys)); Vw, dfw = cr2_residual(Xp, ep, gp, Mw)
    sig = math.exp(th[4]); T3 = np.array([0, -1, -1, 1]); b3 = float(T3 @ th[:4])
    Lw = np.concatenate([-T3 / sig, [b3 / sig]])
    weib = {'coef': -b3 / sig, 'se': float(math.sqrt(Lw @ Vw @ Lw)), 'df': dfw(Lw), 'designDf': ddf(np.array([0, 0, 1.0]))}
    if min(weib['df'], weib['designDf']) >= 3: weib.update(pci(weib['coef'], weib['se'], weib['df']))
    out['cases'].append({'id': c['id'], 'glmCoefficients': b.tolist(), 'gee': gee, 'weibull': weib, 'cr2Cov': V.tolist()})
json.dump(out, open(f'{here}/refs-icluster-cr2.json', 'w'), indent=1)
print('written', [x['id'] for x in out['cases']])
