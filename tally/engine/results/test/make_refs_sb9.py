# Reference values for statistics batch 9 (8 Dec 2026, population ecology): matrix population models (18.11),
# Cormack-Jolly-Seber and Lincoln-Petersen (18.8), closed-population capture models and selection gradients (18.24),
# single-season occupancy (18.10), N-mixture (18.18) and conventional distance sampling (18.9).
# Independent of Tally's code: each likelihood is written here from the paper named beside it and maximised with
# scipy.optimize (several starts, tight tolerances); standard errors from a Richardson-extrapolated finite-difference
# Hessian written here; numpy.linalg.eig for the matrices; statsmodels OLS for the gradients; closed forms (Jolly-Seber
# estimators, the Euler-Lotka equation, the digamma score equations, the untruncated half-normal) as second references.
# Run: python make_refs_sb9.py (writes refs-sb9.json). MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os, warnings
warnings.filterwarnings('ignore')
import numpy as np, scipy, statsmodels
from scipy import optimize, special, integrate, stats
import statsmodels.api as sm

rng = np.random.default_rng(91208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}}

def hess(f, x, h0=1e-3):
    # Richardson extrapolation of central second differences (two step sizes, ratio 2)
    x = np.asarray(x, float); n = len(x)
    def H(h):
        M = np.zeros((n, n)); e = np.eye(n) * h * (1 + np.abs(x))
        f0 = f(x)
        for i in range(n):
            M[i, i] = (f(x + e[i]) - 2 * f0 + f(x - e[i])) / e[i, i] ** 2
            for j in range(i):
                M[i, j] = M[j, i] = (f(x + e[i] + e[j]) - f(x + e[i] - e[j]) - f(x - e[i] + e[j]) + f(x - e[i] - e[j])) / (4 * e[i, i] * e[j, j])
        return M
    return (4 * H(h0 / 2) - H(h0)) / 3

def fit(nll, starts):
    best = None
    for s in starts:
        for m in ('BFGS', 'Nelder-Mead'):
            r = optimize.minimize(nll, s, method=m, options={'gtol': 1e-10, 'maxiter': 20000} if m == 'BFGS' else {'xatol': 1e-12, 'fatol': 1e-14, 'maxiter': 40000, 'maxfev': 80000})
            if best is None or r.fun < best.fun: best = r
    r = optimize.minimize(nll, best.x, method='BFGS', options={'gtol': 1e-11})
    return r if r.fun <= best.fun else best

expit = special.expit

# ---------------------------------------------------------------- 18.11 matrix population models (Caswell 2001)
def eig_analysis(A):
    A = np.asarray(A, float); vals, W = np.linalg.eig(A); k = np.argmax(vals.real); lam = vals[k].real
    w = np.abs(W[:, k].real); w = w / w.sum()
    vals2, V = np.linalg.eig(A.T); k2 = np.argmax(vals2.real); v = np.abs(V[:, k2].real); v = v / v[0]
    S = np.outer(v, w) / (v @ w); E = A * S / lam
    # sensitivity a second way: d lambda / d a_ij by central differences of numpy's eigenvalue
    Sfd = np.zeros_like(A); h = 1e-6
    for i in range(len(A)):
        for j in range(len(A)):
            P = A.copy(); P[i, j] += h; M = A.copy(); M[i, j] -= h
            Sfd[i, j] = (np.max(np.linalg.eigvals(P).real) - np.max(np.linalg.eigvals(M).real)) / (2 * h)
    return {'A': A.tolist(), 'lambda': lam, 'w': w.tolist(), 'v': v.tolist(), 'S': S.tolist(), 'E': E.tolist(), 'Sfd': Sfd.tolist()}

teasel = [[0, 0, 0, 0, 0, 322.388], [0.966, 0, 0, 0, 0, 0], [0.013, 0.01, 0.125, 0, 0, 3.448],
          [0.007, 0, 0.125, 0.238, 0, 30.170], [0.008, 0, 0, 0.245, 0.167, 0.862], [0, 0, 0, 0.023, 0.750, 0]]
mp = {'teasel': eig_analysis(teasel)}
R = rng.uniform(0, 0.3, (7, 7)); R[0, 3:] = rng.uniform(0.5, 4, 4); R[R < 0.08] = 0
mp['random'] = eig_analysis(R)
# Leslie matrix: lambda is the root of the Euler-Lotka equation 1 = sum l_x m_x lambda^-x (Caswell 2001 section 4.5)
F = [0, 1.2, 2.5, 3.0, 1.0]; P = [0.6, 0.5, 0.4, 0.2]
L = np.zeros((5, 5)); L[0] = F; L[np.arange(1, 5), np.arange(4)] = P
lx = np.concatenate([[1], np.cumprod(P)])
# post-breeding census: first row F_x = s_0-free fertilities; lambda solves 1 = sum_x F_x l_x lambda^-(x+1)
lam_el = optimize.brentq(lambda lam: sum(F[x] * lx[x] * lam ** -(x + 1) for x in range(5)) - 1, 0.1, 10, xtol=1e-15)
mp['leslie'] = {**eig_analysis(L), 'eulerLotka': lam_el}
# individuals: stage at t, fate at t + 1, offspring (Caswell 2001 section 6.1); stratified bootstrap of individuals
stages = ['seedling', 'juvenile', 'adult']
trans = {0: [0.3, 0.4, 0.0, 0.3], 1: [0.0, 0.5, 0.3, 0.2], 2: [0.0, 0.0, 0.85, 0.15]}
ind = []
for s, n in ((0, 120), (1, 80), (2, 60)):
    for _ in range(n):
        f = rng.choice(4, p=trans[s]); off = int(rng.poisson(1.8)) if s == 2 else 0
        ind.append({'stage': stages[s], 'fate': 'dead' if f == 3 else stages[f], 'offspring': off})
def build(rows):
    A = np.zeros((3, 3))
    for j in range(3):
        rs = [r for r in rows if r['stage'] == stages[j]]; m = len(rs)
        for r in rs:
            if r['fate'] != 'dead': A[stages.index(r['fate']), j] += 1 / m
            A[0, j] += r['offspring'] / m
    return A
A_ind = build(ind)
by = [[r for r in ind if r['stage'] == s] for s in stages]
boot = []
for b in range(20000):
    rows = [x for g in by for x in (g[i] for i in rng.integers(0, len(g), len(g)))]
    boot.append(np.max(np.linalg.eigvals(build(rows)).real))
mp['individuals'] = {'stages': stages, 'rows': ind, **eig_analysis(A_ind), 'ci95': np.quantile(boot, [0.025, 0.975]).tolist()}
out['matrix'] = mp

# ---------------------------------------------------------------- 18.8 Cormack-Jolly-Seber (Lebreton et al. 1992 m-array)
def sim_cjs(k, new, phi, p):
    H = []
    for t in range(k - 1):
        for _ in range(new):
            h = [0] * k; h[t] = 1; alive = True
            for j in range(t + 1, k):
                alive = alive and rng.random() < phi[j - 1]
                if alive and rng.random() < p[j]: h[j] = 1
            H.append(''.join(map(str, h)))
    u, c = np.unique(H, return_counts=True)
    return list(map(str, u)), c.tolist()
def marray(H, F, k):
    m = np.zeros((k, k)); nev = np.zeros(k)
    for h, f in zip(H, F):
        c = [j for j in range(k) if h[j] == '1']
        for a, b in zip(c, c[1:]): m[a, b] += f
        nev[c[-1]] += f
    return m, nev
def cjs_nll(phi, p, m, nev, k):
    ll = 0
    for i in range(k - 1):
        for j in range(i + 1, k):
            pij = np.prod(phi[i:j]) * np.prod(1 - p[i + 1:j]) * p[j]
            ll += m[i, j] * np.log(pij)
        chi = 1 - sum(np.prod(phi[i:j]) * np.prod(1 - p[i + 1:j]) * p[j] for j in range(i + 1, k))
        ll += nev[i] * np.log(chi)
    return -ll
def cjs_const(x, m, nev, k): return cjs_nll(np.full(k - 1, expit(x[0])), np.full(k, expit(x[1])), m, nev, k)
def cjs_time(x, m, nev, k): return cjs_nll(expit(x[:k - 1]), np.concatenate([[0], expit(x[k - 1:]), [1]]), m, nev, k)
def cjs_ref(H, F, k):
    m, nev = marray(H, F, k); R = m.sum(1) + nev
    cst = sum(special.gammaln(R[i] + 1) - special.gammaln(nev[i] + 1) - special.gammaln(m[i] + 1).sum() for i in range(k - 1))
    o = {'histories': H, 'frequencies': F, 'k': k, 'm': m[:k - 1].tolist()}
    for name, f, npar in (('constant', cjs_const, 2), ('time', cjs_time, 2 * k - 3)):
        g = lambda x: f(x, m, nev, k)
        r = fit(g, [np.zeros(npar), np.full(npar, 1.0)])
        V = np.linalg.inv(hess(g, r.x)); est = expit(r.x); se = np.sqrt(np.diag(V)) * est * (1 - est)
        o[name] = {'est': est.tolist(), 'se': se.tolist(), 'logLik': -r.fun + cst}
    # Jolly-Seber closed forms (Seber 1982; equal the phi(t) p(t) estimates when interior)
    mi = m.sum(0); r_ = m.sum(1); z = np.zeros(k)
    for h, f in zip(H, F):
        c = [j for j in range(k) if h[j] == '1']
        for i in range(k):
            if h[i] == '0' and c[0] < i < c[-1]: z[i] += f
    Mh = np.zeros(k)
    for i in range(1, k - 1): Mh[i] = mi[i] + R[i] * z[i] / r_[i]
    o['jsPhi'] = [Mh[i + 1] / (Mh[i] - mi[i] + R[i]) for i in range(k - 2)]
    o['jsP'] = [mi[i] / Mh[i] for i in range(1, k - 1)]
    return o
H, Fq = sim_cjs(7, 60, [0.6, 0.55, 0.7, 0.5, 0.65, 0.6], [0, 0.7, 0.6, 0.8, 0.5, 0.75, 0.7])
out['cjs'] = cjs_ref(H, Fq, 7)
H2, F2 = sim_cjs(5, 200, [0.8] * 4, [0, 0.4, 0.4, 0.4, 0.4])
out['cjs2'] = cjs_ref(H2, F2, 5)
# Lincoln-Petersen, Chapman (1951) and Seber (1970)
def lp(n1, n2, m2):
    N = (n1 + 1) * (n2 + 1) / (m2 + 1) - 1; v = (n1 + 1) * (n2 + 1) * (n1 - m2) * (n2 - m2) / ((m2 + 1) ** 2 * (m2 + 2))
    return {'n1': n1, 'n2': n2, 'm2': m2, 'N': N, 'var': v, 'ci': [max(n1 + n2 - m2, N - 1.959963984540054 * v ** 0.5), N + 1.959963984540054 * v ** 0.5]}
out['lp'] = [lp(120, 150, 30), lp(45, 60, 7), lp(1000, 800, 0)]

# ---------------------------------------------------------------- 18.24 closed capture (Otis et al. 1978), selection gradients
def sim_closed(N, t, p, c=None):
    H = []
    for _ in range(N):
        h = []; seen = False
        for j in range(t):
            pr = c if (c is not None and seen) else p[j]
            x = int(rng.random() < pr); h.append(x); seen = seen or x
        if any(h): H.append(''.join(map(str, h)))
    u, cnt = np.unique(H, return_counts=True)
    return list(map(str, u)), cnt.tolist()
def closed_ref(H, F, t):
    X = np.array([[int(ch) for ch in h] for h in H]); f = np.array(F)
    M = f.sum(); n = (X * f[:, None]).sum(0); nd = n.sum()
    first = np.array([np.argmax(r) for r in X]); Md = sum(f[i] * (t - 1 - first[i]) for i in range(len(f)))   # sum_j M_j = sum over animals of the occasions after first capture
    md = nd - M
    lf = lambda N: special.gammaln(N + 1) - special.gammaln(N - M + 1)
    xl = lambda a, b: 0.0 if a == 0 else a * np.log(b)
    o = {'histories': H, 'frequencies': F}
    # full likelihoods in (log f0, logit probabilities), maximised by SciPy
    def m0(x): N = M + np.exp(x[0]); p = expit(x[1]); return -(lf(N) + xl(nd, p) + xl(t * N - nd, 1 - p))
    def mt(x): N = M + np.exp(x[0]); P = expit(x[1:]); return -(lf(N) + sum(xl(n[j], P[j]) + xl(N - n[j], 1 - P[j]) for j in range(t)))
    def mb(x):
        N = M + np.exp(x[0]); p = expit(x[1]); c = expit(x[2])
        return -(lf(N) + xl(M, p) + xl(t * N - Md - M, 1 - p) + xl(md, c) + xl(Md - md, 1 - c))
    for name, g, npar in (('M0', m0, 2), ('Mt', mt, t + 1), ('Mb', mb, 3)):
        r = fit(g, [np.r_[np.log(M / 2), np.zeros(npar - 1)], np.r_[np.log(M), np.full(npar - 1, -1.0)]])
        N = M + np.exp(r.x[0])
        # covariance in natural parameters (N, probabilities) from the Richardson Hessian of the log-likelihood there
        nat = np.r_[N, expit(r.x[1:])]
        def gn(y):
            if name == 'M0': return m0(np.r_[np.log(y[0] - M), special.logit(y[1])])
            if name == 'Mt': return mt(np.r_[np.log(y[0] - M), special.logit(y[1:])])
            return mb(np.r_[np.log(y[0] - M), special.logit(y[1:])])
        Hn = hess(gn, nat, 1e-4)
        if name == 'Mb': Hn = Hn[:2, :2]
        V = np.linalg.inv(Hn); se = math.sqrt(V[0, 0]); f0 = N - M; C = math.exp(1.959963984540054 * math.sqrt(math.log(1 + V[0, 0] / f0 ** 2)))
        o[name] = {'N': N, 'se': se, 'ci': [M + f0 / C, M + f0 * C], 'logLik': -r.fun, 'p': expit(r.x[1:]).tolist()}
    # second reference: the score in N (digamma) solved by brentq
    o['M0']['Nscore'] = optimize.brentq(lambda N: special.digamma(N + 1) - special.digamma(N - M + 1) + t * np.log(1 - nd / (t * N)), M + 1e-9, M * 1e4, xtol=1e-12, rtol=1e-15)
    o['Mt']['Nscore'] = optimize.brentq(lambda N: special.digamma(N + 1) - special.digamma(N - M + 1) + np.sum(np.log(1 - n / N)), M + 1e-9, M * 1e4, xtol=1e-12, rtol=1e-15)
    return o
H, Fq = sim_closed(200, 6, [0.25, 0.3, 0.2, 0.35, 0.3, 0.25])
out['closed'] = closed_ref(H, Fq, 6)
H, Fq = sim_closed(150, 5, [0.25] * 5, c=0.5)
out['closedB'] = closed_ref(H, Fq, 5)
# selection gradients: statsmodels OLS on relative fitness and standardised traits (Lande and Arnold 1983)
n = 150; Zr = rng.normal([10, 5, 2], [2, 1, 0.5], (n, 3)); Wf = np.maximum(0, 1 + 0.3 * (Zr[:, 0] - 10) / 2 - 0.2 * ((Zr[:, 1] - 5)) ** 2 + rng.normal(0, 0.5, n))
w = Wf / Wf.mean(); Zs = (Zr - Zr.mean(0)) / Zr.std(0, ddof=1)
lin = sm.OLS(w, sm.add_constant(Zs)).fit()
pairs = [(a, b) for a in range(3) for b in range(a, 3)]
Xq = np.column_stack([np.ones(n), Zs] + [Zs[:, a] * Zs[:, b] for a, b in pairs]); qf = sm.OLS(w, Xq).fit()
dbl = np.array([2 if a == b else 1 for a, b in pairs])
out['selection'] = {'fitness': Wf.tolist(), 'traits': Zr.tolist(), 'beta': lin.params[1:].tolist(), 'betaSe': lin.bse[1:].tolist(),
    'gamma': (qf.params[4:] * dbl).tolist(), 'gammaSe': (qf.bse[4:] * dbl).tolist()}

# ---------------------------------------------------------------- 18.10 occupancy (MacKenzie et al. 2002)
def occ_nll(b, a, Y, Xs, Xp):
    # Y: sites x surveys with nan for no survey; Xs: sites x (1 + covariates); Xp: sites x surveys x (1 + covariates)
    psi = expit(Xs @ b); P = expit(Xp @ a); ll = 0.0
    for i in range(Y.shape[0]):
        m = ~np.isnan(Y[i])
        if not m.any(): continue
        y = Y[i, m]; p = P[i, m]
        if y.max() > 0: ll += np.log(psi[i]) + np.sum(y * np.log(p) + (1 - y) * np.log(1 - p))
        else: ll += np.log(psi[i] * np.prod(1 - p) + 1 - psi[i])
    return -ll
S_, J_ = 120, 4
elev = rng.normal(0.5, 0.12, S_); forest = rng.uniform(0, 1, S_); date = rng.uniform(10, 16, (S_, J_))   # km; tens of days
psi_t = expit(0.3 + 6 * (elev - 0.5) + 1.2 * (forest - 0.5)); p_t = expit(-0.4 + 0.4 * (date - 13))
zocc = rng.random(S_) < psi_t
Y = (rng.random((S_, J_)) < p_t * zocc[:, None]).astype(float)
Y[rng.random((S_, J_)) < 0.08] = np.nan
date_nan = np.where(np.isnan(Y), np.nan, date)
occ = {'Y': [[None if np.isnan(v) else int(v) for v in r] for r in Y], 'elev': elev.tolist(), 'forest': forest.tolist(),
       'date': [[None if np.isnan(v) else float(v) for v in r] for r in date_nan]}
def occ_fit(Xs, Xp):
    kb = Xs.shape[1]; g = lambda x: occ_nll(x[:kb], x[kb:], Y, Xs, Xp)
    r = fit(g, [np.zeros(kb + Xp.shape[2]), np.r_[1.0, np.zeros(kb - 1), -0.5, np.zeros(Xp.shape[2] - 1)]])
    V = np.linalg.inv(hess(g, r.x, 1e-4))
    return {'est': r.x.tolist(), 'se': np.sqrt(np.diag(V)).tolist(), 'logLik': -r.fun}
ones = np.ones(S_)
occ['constant'] = occ_fit(ones[:, None], np.ones((S_, J_, 1)))
c = occ['constant']; ps = expit(c['est'][0]); occ['constant']['psiReal'] = [ps, c['se'][0] * ps * (1 - ps)]
dz = np.nan_to_num(date_nan, nan=0.0)
occ['covariates'] = occ_fit(np.column_stack([ones, elev, forest]), np.stack([np.ones((S_, J_)), dz, np.repeat(forest[:, None], J_, 1)], 2))
out['occupancy'] = occ

# ---------------------------------------------------------------- 18.18 N-mixture (Royle 2004)
def nmix_nll(x, Y, K):
    lam = np.exp(x[0]); p = expit(x[1]); ll = 0.0
    for row in Y:
        y = np.array([v for v in row if v is not None])
        if not len(y): continue
        Ns = np.arange(y.max(), K + 1)
        terms = stats.poisson.logpmf(Ns, lam) + stats.binom.logpmf(y[:, None], Ns[None, :], p).sum(0)
        ll += special.logsumexp(terms)
    return -ll
def nmix_ref(Y):
    K = max(v for r in Y for v in r if v is not None) + 200
    g = lambda x: nmix_nll(x, Y, K)
    r = fit(g, [np.array([1.0, 0.0]), np.array([2.0, -1.0])])
    V = np.linalg.inv(hess(g, r.x, 1e-4)); lam, p = np.exp(r.x[0]), expit(r.x[1])
    return {'counts': Y, 'K': K, 'lambda': lam, 'p': p, 'seLambda': math.sqrt(V[0, 0]) * lam, 'seP': math.sqrt(V[1, 1]) * p * (1 - p), 'logLik': -r.fun,
            'logLikK400': -nmix_nll(r.x, Y, K + 200)}
Nt = rng.poisson(6, 60); Yn = rng.binomial(Nt[:, None], 0.45, (60, 3)).astype(object)
Yn[5, 2] = None; Yn[17, 0] = None
out['nmix'] = nmix_ref([[None if v is None else int(v) for v in r] for r in Yn])

# ---------------------------------------------------------------- 18.9 distance sampling (Buckland et al. 2001, chapter 3)
def g_hn(x, th): return np.exp(-np.asarray(x) ** 2 / (2 * np.exp(th[0]) ** 2))
def g_hr(x, th):
    s, b = np.exp(th[0]), 1 + np.exp(th[1]); x = np.asarray(x, float)
    with np.errstate(divide='ignore'): return np.where(x == 0, 1.0, 1 - np.exp(-(x / s) ** (-b)))
def ds_area(g, th, w, point):
    f = (lambda x: x * g(x, th)) if point else (lambda x: g(x, th))
    return integrate.quad(f, 0, w, epsabs=0, epsrel=1e-13, limit=200)[0]
def ds_ref(xs, w, point, effort, nk=None):
    xs = np.array([x for x in xs if x <= w]); n = len(xs); L = sum(effort)
    o = {}
    for key, g, starts in (('half-normal', g_hn, [[math.log(w / 2)], [math.log(w / 5)]]), ('hazard-rate', g_hr, [[math.log(w / 2), 0.7], [math.log(w / 5), 0.0]])):
        def nll(th):
            a = ds_area(g, th, w, point)
            return -(np.sum(np.log(g(xs, th))) + (np.sum(np.log(xs)) if point else 0) - n * np.log(a))
        r = fit(nll, [np.array(s_, float) for s_ in starts])
        V = np.linalg.inv(hess(nll, r.x, 1e-4)); a = ds_area(g, r.x, w, point)
        da = np.array([(ds_area(g, r.x + h, w, point) - ds_area(g, r.x - h, w, point)) / (2 * 1e-5) for h in np.eye(len(r.x)) * 1e-5])
        varA = da @ V @ da
        D = n / (2 * math.pi * L * a) if point else n / (2 * L * a)
        if nk is not None:
            K = len(effort); varN = L / (K - 1) * sum(l * (c / l - n / L) ** 2 for l, c in zip(effort, nk))
        else: varN = n
        cvn2, cva2 = varN / n ** 2, varA / a ** 2; cv2 = cvn2 + cva2
        df = cv2 ** 2 / ((cvn2 ** 2 / (len(effort) - 1) if nk is not None else 0) + cva2 ** 2 / (n - len(r.x)))
        C = math.exp(stats.t.ppf(0.975, df) * math.sqrt(math.log(1 + cv2)))
        o[key] = {'theta': r.x.tolist(), 'thetaSe': np.sqrt(np.diag(V)).tolist(), 'logLik': -r.fun, 'area': a, 'D': D, 'se': D * math.sqrt(cv2), 'df': df, 'ci': [D / C, D * C]}
    return o
# lines: 12 transects, half-normal sigma 20 m, truncation at the 95th percentile of the distances
lens = rng.uniform(800, 1500, 12).round(1); dl, lab = [], []
for k, l in enumerate(lens):
    m = rng.poisson(l / 40)
    for x in np.abs(rng.normal(0, 20, m)): dl.append(round(float(x), 2)); lab.append('T%d' % (k + 1))
wl = float(np.quantile(dl, 0.95)); nkl = [sum(1 for x, t in zip(dl, lab) if x <= wl and t == 'T%d' % (k + 1)) for k in range(12)]
out['dsLine'] = {'distances': dl, 'transect': lab, 'transects': [{'name': 'T%d' % (k + 1), 'effort': float(l)} for k, l in enumerate(lens)], 'w': wl,
                 **ds_ref(dl, wl, False, lens.tolist(), nkl)}
# points: radial distances from a hazard-rate-like shape, 30 point visits in total, Poisson encounter variance
rp = []
while len(rp) < 90:
    r = 60 * math.sqrt(rng.random())
    if rng.random() < 1 - math.exp(-(r / 18) ** -3): rp.append(round(r, 2))
out['dsPoint'] = {'distances': rp, 'effort': 30, 'w': 50.0, **ds_ref(rp, 50.0, True, [30.0])}
# second reference: untruncated half-normal has sigma^2 = sum x^2 / n (lines), sum r^2 / (2 n) (points)
out['dsHnClosed'] = {'line': math.sqrt(np.mean(np.square(dl))), 'point': math.sqrt(np.mean(np.square(rp)) / 2)}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb9.json'), 'w') as fh:
    json.dump(out, fh, indent=1)
