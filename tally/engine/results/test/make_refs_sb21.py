# References for statistics batch 21 (9 Dec 2026): sb21.test.mjs reads refs-sb21.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas with NumPy, SciPy and statsmodels, independently of
# the JavaScript (natresp.mjs, ordscale.mjs, dcor.mjs, gme.mjs, interact.mjs and the batch 21 part of mediation.mjs were not
# read for this file; only their documented outputs are matched).
# Run: <venv>/bin/python -I make_refs_sb21.py   (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0)
# Data: tally/docs/jobs/stats-batch-21-2026-12-09/data-sb21.json (made by make_data.mjs there; the engine's answers were saved in
# engine-answers-sb21.json first, commit 360a1b838).
#
# 8.31 natural response (Finney 1971 ch. 7): P = C + (1 - C) F(a + b x); the negative log-likelihood (scipy.stats.binom.logpmf)
#   minimised by L-BFGS-B with C in [0, 0.999], polished by Newton steps on numerical derivatives (statsmodels numdiff). Expected
#   information sum n g g' / (P (1 - P)) with g = dP/dtheta by central differences of P; EDp, delta SE; fiducial limits by
#   scipy brentq on (a + b t - q)^2 - c^2 var(a + b t). C at 0: statsmodels GLM (binomial, probit) on the dosed rows.
#   C = 0 fixed: statsmodels GLM must equal the two-parameter fit.
# 8.33 location-scale cumulative link (McCullagh 1980): log-likelihood sum log(F((th_k - x'b) e^-z'g) - F((th_k-1 - x'b) e^-z'g)),
#   BFGS then Newton polish on numerical derivatives; SEs from the inverse of the numerical Hessian (approx_hess3). The
#   location-only model also by statsmodels OrderedModel. LR test chi-square (scipy).
# 8.35 distance correlation (Szekely, Rizzo and Bakirov 2007; Szekely and Rizzo 2013, 2014): NumPy from the formulas
#   (double-centring; U-centring); permutation statistics for NumPy permutations, and a NumPy permutation P with 20000
#   permutations. GME (Golan, Judge and Miller 1996): the primal problem (maximise entropy subject to the data equations and
#   adding-up) by scipy SLSQP, and the dual by scipy BFGS; lambda recovered from the primal error weights
#   (w_1 / w_3 = exp(2 a lambda) for the support -a, 0, a); variance (sigma2 / psi^2) (X'X)^-1.
# 9.13 interaction: statsmodels OLS and Logit (formula y ~ x * C(g) + covariates), t_test / wald_test of the linear combinations,
#   f_test and wald_test of the interaction terms; Johnson-Neyman values by brentq on t(w)^2 - c^2.
# 8.23 mediation: statsmodels OLS for every path; bootstrap quantities for NumPy-drawn row indexes; a NumPy percentile bootstrap
#   (20000 resamples) for the seeded intervals.
import json, os
import numpy as np
from scipy import stats, optimize
import statsmodels.api as sm
import statsmodels.formula.api as smf
from statsmodels.tools.numdiff import approx_fprime, approx_hess3
from statsmodels.miscmodels.ordinal_model import OrderedModel
import pandas as pd
import warnings
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-21-2026-12-09', 'data-sb21.json')))
OUT = os.path.join(HERE, 'refs-sb21.json')
R = {}
fl = lambda a: [float(v) for v in np.ravel(a)]

def polish(f, x, it=30):
    x = np.array(x, float)
    for _ in range(it):
        g = approx_fprime(x, f, centered=True); H = approx_hess3(x, f)
        step = np.linalg.solve(H, g)
        t = 1.0
        while t > 1e-6 and not (f(x - t * step) <= f(x) + 1e-13 * abs(f(x))): t /= 2
        x = x - t * step
        if np.max(np.abs(t * step)) < 1e-12: break
    return x

# ---------------------------------------------------------------- 8.31
def F_of(link):
    return (stats.norm.cdf, stats.norm.ppf) if link == 'probit' else (stats.logistic.cdf, stats.logistic.ppf)
def natural(d, link='probit', scale='log10', fixed=None, ps=(50,), het=False, level=0.95):
    dose, n, r = (np.array(d[k], float) for k in ('dose', 'n', 'responders'))
    ctrl = dose == 0
    x = np.where(ctrl, 0.0, np.log10(np.where(ctrl, 1, dose)) if scale == 'log10' else np.log(np.where(ctrl, 1, dose)))
    F, Q = F_of(link)
    def P(th):
        a, b = th[0], th[1]; C = th[2] if fixed is None else fixed
        return np.where(ctrl, C, C + (1 - C) * F(a + b * x))
    nll = lambda th: -np.sum(stats.binom.logpmf(r, n, np.clip(P(th), 1e-300, 1 - 1e-16)))
    k = 3 if fixed is None else 2
    best = None
    for C0 in ([0.02, 0.1, 0.25] if k == 3 else [None]):
        x0 = [-2.0, 2.0] + ([C0] if k == 3 else [])
        res = optimize.minimize(nll, x0, method='L-BFGS-B', bounds=[(None, None), (None, None)] + ([(0, 0.999)] if k == 3 else []), options={'ftol': 1e-15, 'gtol': 1e-10, 'maxiter': 5000})
        if best is None or res.fun < best.fun: best = res
    th = best.x
    boundary = k == 3 and th[2] < 1e-7
    out = {}
    if boundary:   # C at 0: statsmodels GLM on the dosed rows
        m = ~ctrl
        glm = sm.GLM(np.column_stack([r[m], n[m] - r[m]]), sm.add_constant(x[m]), family=sm.families.Binomial(sm.families.links.Probit() if link == 'probit' else sm.families.links.Logit())).fit(tol=1e-14)
        out['glm'] = {'a': float(glm.params[0]), 'b': float(glm.params[1]), 'se': fl(glm.bse)}
        fixed, k = 0.0, 2
        th = polish(lambda t: -np.sum(stats.binom.logpmf(r, n, np.clip(np.where(ctrl, 0.0, F(t[0] + t[1] * x)), 1e-300, 1 - 1e-16))), glm.params)
    else:
        th = polish(nll, th)
    def Pk(t):
        if k == 2: return np.where(ctrl, fixed, fixed + (1 - fixed) * F(t[0] + t[1] * x))
        return P(t)
    Pv = Pk(th)
    G = np.zeros((len(x), k)); h = 1e-6
    for j in range(k):
        e = np.zeros(k); e[j] = h; G[:, j] = (Pk(th + e) - Pk(th - e)) / (2 * h)
    ok = Pv * (1 - Pv) > 0   # a control row with C = 0 carries no information and no chi-square term
    I = (G[ok] * (n[ok] / (Pv[ok] * (1 - Pv[ok])))[:, None]).T @ G[ok]
    V = np.linalg.inv(I)
    chi2 = float(np.sum((r[ok] - n[ok] * Pv[ok]) ** 2 / (n[ok] * Pv[ok] * (1 - Pv[ok])))); df = len(x) - k
    crit = stats.norm.ppf(1 - (1 - level) / 2); factor = 1.0
    if het:
        factor = max(chi2 / df, 1.0); crit = stats.t.ppf(1 - (1 - level) / 2, df); V = V * factor
    a, b = th[0], th[1]
    ed = []
    for p in ps:
        q = Q(p / 100); xp = (q - a) / b
        se = np.sqrt(V[0, 0] + 2 * xp * V[0, 1] + xp * xp * V[1, 1]) / abs(b)
        hf = lambda t: (a + b * t - q) ** 2 - crit ** 2 * (V[0, 0] + 2 * t * V[0, 1] + t * t * V[1, 1])
        lo = optimize.brentq(hf, xp - 50, xp, xtol=1e-14); hi = optimize.brentq(hf, xp, xp + 50, xtol=1e-14)
        ed.append({'p': p, 'x': float(xp), 'se': float(se), 'delta': [float(xp - crit * se), float(xp + crit * se)], 'fiducial': [float(lo), float(hi)]})
    out.update({'theta': fl(th), 'se': fl(np.sqrt(np.diag(V))), 'logLik': float(np.sum(stats.binom.logpmf(r, n, Pv))), 'chi2': chi2, 'df': df,
                'gofP': float(stats.chi2.sf(chi2, df)), 'factor': factor, 'ed': ed, 'boundary': bool(boundary)})
    return out
R['nr'] = {
    'A': natural(D['nrA'], ps=(10, 50, 90)), 'Alogit': natural(D['nrA'], link='logit'), 'Afixed': natural(D['nrA'], fixed=0.1),
    'B': natural(D['nrB'], link='logit', scale='ln', ps=(50, 90)), 'C': natural(D['nrC']),
    'D': natural(D['nrD']), 'Dhet': natural(D['nrD'], het=True),
}
# C fixed at 0 equals the ordinary GLM (statsmodels) on the dosed rows of nrB (no control rows there)
d = D['nrB']; xb = np.log(np.array(d['dose'])); nb = np.array(d['n'], float); rb = np.array(d['responders'], float)
g0 = sm.GLM(np.column_stack([rb, nb - rb]), sm.add_constant(xb), family=sm.families.Binomial()).fit(tol=1e-14)
R['nr']['Bzero'] = {'glm': {'a': float(g0.params[0]), 'b': float(g0.params[1]), 'se': fl(g0.bse)}, 'fit': natural(d, link='logit', scale='ln', fixed=0.0)}

# ---------------------------------------------------------------- 8.33
def ordscale(case, link='logit', levels=None):
    dat = case['data']; y = dat['y']
    lv = levels if levels is not None else sorted(set(y))
    yc = np.array([lv.index(v) for v in y]); J = len(lv); n = len(yc)
    cols, names, varof = [], [], []
    for k, v in dat.get('x', {}).items(): cols.append(np.array(v, float)); names.append(k); varof.append(k)
    for k, v in dat.get('factors', {}).items():
        levs = sorted(set(v))
        for l in levs[1:]: cols.append(np.array([1.0 if s == l else 0.0 for s in v])); names.append(f'{k}[{l}]'); varof.append(k)
    X = np.column_stack(cols); Z = np.column_stack([c for c, vv in zip(cols, varof) if vv in dat['scale']])
    p, s, K = X.shape[1], Z.shape[1], J - 1
    F = stats.norm.cdf if link == 'probit' else stats.logistic.cdf
    def nll(par, scale=True):
        th = par[:K]; b = par[K:K + p]; g = par[K + p:] if scale else np.zeros(s)
        if np.any(np.diff(th) <= 0): return 1e300
        eta = X @ b; sig = np.exp(Z @ g)
        up = np.where(yc < K, (np.r_[th, 0][np.minimum(yc, K - 1)] - eta) / sig, np.inf)
        lo = np.where(yc > 0, (th[np.maximum(yc - 1, 0)] - eta) / sig, -np.inf)
        pr = F(up) - F(lo)
        return -np.sum(np.log(pr))
    cum = np.cumsum(np.bincount(yc, minlength=J))[:-1] / n
    th0 = stats.norm.ppf(cum) if link == 'probit' else stats.logistic.ppf(cum)
    f_full = lambda par: nll(par, True)
    f_loc = lambda par: nll(np.r_[par, np.zeros(s)], True)
    full = optimize.minimize(f_full, np.r_[th0, np.zeros(p + s)], method='BFGS', options={'gtol': 1e-9, 'maxiter': 10000}).x
    full = polish(f_full, full)
    loc = optimize.minimize(f_loc, np.r_[th0, np.zeros(p)], method='BFGS', options={'gtol': 1e-9, 'maxiter': 10000}).x
    loc = polish(f_loc, loc)
    Vf = np.linalg.inv(approx_hess3(full, f_full))
    # statsmodels OrderedModel for the location-only model (the sign of its beta is ours: P(Y <= j) = F(th_j - x'b))
    om = OrderedModel(pd.Series(pd.Categorical([str(lv[i]) for i in yc], categories=[str(v) for v in lv], ordered=True)), pd.DataFrame(X, columns=names), distr=link).fit(method='bfgs', disp=False, maxiter=5000, gtol=1e-10)
    omth = om.model.transform_threshold_params(om.params)[1:-1]
    lr = 2 * (f_loc(loc) - f_full(full))
    return {'names': names, 'theta': fl(full[:K]), 'beta': fl(full[K:K + p]), 'gamma': fl(full[K + p:]), 'se': fl(np.sqrt(np.diag(Vf))),
            'logLik': float(-f_full(full)), 'logLikLocation': float(-f_loc(loc)), 'lr': float(lr), 'lrDf': s, 'lrP': float(stats.chi2.sf(lr, s)),
            'locBeta': fl(loc[K:]), 'orderedModel': {'beta': fl(om.params[:p]), 'theta': fl(omth), 'logLik': float(om.llf), 'bse': fl(om.bse[:p])}}
R['os'] = {'A': ordscale(D['osA'], 'logit', D['osA']['levels']), 'Aprobit': ordscale(D['osA'], 'probit', D['osA']['levels']),
           'B': ordscale(D['osB'], 'probit'), 'C': ordscale(D['osC'], 'logit')}

# ---------------------------------------------------------------- 8.35 distance correlation
def mat(v):
    if isinstance(v, dict): return np.column_stack([np.array(c, float) for c in v.values()])
    return np.array(v, float)[:, None]
def dmat(M): return np.sqrt(((M[:, None, :] - M[None, :, :]) ** 2).sum(-1))
def dc(a): return a - a.mean(0)[None, :] - a.mean(1)[:, None] + a.mean()
def uc(a):
    n = a.shape[0]; A = a - a.sum(0)[None, :] / (n - 2) - a.sum(1)[:, None] / (n - 2) + a.sum() / ((n - 1) * (n - 2)); np.fill_diagonal(A, 0); return A
def dcor_ref(case, nperm=20000, seed=7):
    X, Y = mat(case['x']), mat(case['y']); n = X.shape[0]
    a, b = dmat(X), dmat(Y); A, B = dc(a), dc(b)
    vxy, vxx, vyy = (A * B).mean(), (A * A).mean(), (B * B).mean()
    Ua, Ub = uc(a), uc(b); k = n * (n - 3)
    uxy, uxx, uyy = (Ua * Ub).sum() / k, (Ua * Ua).sum() / k, (Ub * Ub).sum() / k
    rs = uxy / np.sqrt(uxx * uyy); v = n * (n - 3) / 2; t = np.sqrt(v - 1) * rs / np.sqrt(1 - rs * rs)
    rng = np.random.default_rng(seed); T = n * vxy
    perms = [rng.permutation(n) for _ in range(nperm)]
    Tb = np.array([n * (A * B[np.ix_(pp, pp)]).mean() for pp in perms])
    return {'dcov': float(np.sqrt(vxy)), 'dcor': float(np.sqrt(vxy / np.sqrt(vxx * vyy))), 'dvarX': float(np.sqrt(vxx)), 'dvarY': float(np.sqrt(vyy)),
            'dcov2u': float(uxy), 'rstar': float(rs), 't': float(t), 'df': float(v - 1), 'tP': float(stats.t.sf(t, v - 1)),
            'T': float(T), 'permP': float((1 + np.sum(Tb >= T * (1 - 1e-12))) / (nperm + 1)),
            'perms': [[int(i) for i in pp] for pp in perms[:10]], 'permStats': fl(Tb[:10])}
R['dc'] = {k: dcor_ref(D[k], nperm=20000 if k != 'dcA' else 5000) for k in ('dcA', 'dcB', 'dcC')}

# ---------------------------------------------------------------- 8.35 GME
def gme_ref(case, M):
    dat = case['data']; y = np.array(dat['y'], float); names = list(dat['x'].keys())
    X = np.column_stack([np.ones(len(y))] + [np.array(dat['x'][k], float) for k in names]); n, K = X.shape
    c = np.array([case['support'][t] for t in ['intercept'] + names]); grid = np.linspace(-1, 1, M); Zs = c[:, None] * grid[None, :]
    a = 3 * np.std(y, ddof=1); v = np.array([-a, 0, a])
    # dual (Golan et al. 6.3), BFGS with the analytic-free numerical route then polish
    def dual(lam):
        s = X.T @ lam
        return lam @ y + np.sum(np.log(np.exp(-Zs * s[:, None]).sum(1))) + np.sum(np.log(np.exp(-np.outer(lam, v)).sum(1)))
    lam = optimize.minimize(dual, np.zeros(n), method='BFGS', options={'gtol': 1e-12, 'maxiter': 20000}).x
    lam = polish(dual, lam, 10)
    s = X.T @ lam; Pm = np.exp(-Zs * s[:, None]); Pm /= Pm.sum(1, keepdims=True); beta = (Pm * Zs).sum(1)
    W = np.exp(-np.outer(lam, v)); W /= W.sum(1, keepdims=True)
    # primal by SLSQP
    nv = K * M + n * 3
    def negent(u): u = np.clip(u, 1e-300, 1); return np.sum(u * np.log(u))
    def cons(u):
        p = u[:K * M].reshape(K, M); w = u[K * M:].reshape(n, 3)
        return np.r_[y - X @ (p * Zs).sum(1) - w @ v, p.sum(1) - 1, w.sum(1) - 1]
    u0 = np.r_[np.full(K * M, 1 / M), np.full(n * 3, 1 / 3)]
    pr = optimize.minimize(negent, u0, method='SLSQP', constraints=[{'type': 'eq', 'fun': cons}], bounds=[(1e-12, 1)] * nv, options={'ftol': 1e-15, 'maxiter': 2000})
    pp = pr.x[:K * M].reshape(K, M); wp = pr.x[K * M:].reshape(n, 3)
    betaP = (pp * Zs).sum(1); lamP = np.log(wp[:, 0] / wp[:, 2]) / (2 * a)
    def var_of(lm, Ww):
        s2 = np.mean(lm ** 2); vi = (Ww * v ** 2).sum(1) - (Ww @ v) ** 2; psi = np.mean(1 / vi)
        return s2 / psi ** 2 * np.linalg.inv(X.T @ X)
    V = var_of(lam, W); VP = var_of(lamP, wp)
    ent = -(Pm * np.log(Pm)).sum(1) / np.log(M)
    return {'beta': fl(beta), 'se': fl(np.sqrt(np.diag(V))), 'entropy': fl(ent), 'S': float(ent.mean()), 'primal': {'beta': fl(betaP), 'se': fl(np.sqrt(np.diag(VP))), 'success': bool(pr.success)}}
R['gme'] = {'A': gme_ref(D['gmeA'], 5), 'B': gme_ref(D['gmeB'], 3)}

# ---------------------------------------------------------------- 9.13
def ia_group(case, binary=False, ref=None):
    dat = case['data']; df = pd.DataFrame({'y': dat['y'], 'g': dat['group']})
    xs = dat['x']
    if isinstance(xs[0], str): df['x'] = [0.0 if v == ref else 1.0 for v in xs]
    else: df['x'] = np.array(xs, float)
    cov = list(dat.get('covariates', {}).keys())
    for k in cov: df[k] = dat['covariates'][k]
    levs = sorted(set(dat['group'])); df['g'] = pd.Categorical(df['g'], categories=levs)
    form = 'y ~ x * C(g)' + ''.join(' + ' + k for k in cov)
    res = (smf.logit(form, df).fit(disp=False, tol=1e-12, maxiter=200) if binary else smf.ols(form, df).fit())
    names = list(res.params.index)
    eff, diff = [], []
    for l in levs:
        L = np.zeros(len(names)); L[names.index('x')] = 1
        if l != levs[0]: L[names.index(f'x:C(g)[T.{l}]')] = 1
        t = res.t_test(L); eff.append({'group': l, 'estimate': float(np.ravel(t.effect)[0]), 'se': float(np.ravel(t.sd)[0]), 'p': float(np.ravel(t.pvalue)[0]), 'ci': fl(t.conf_int())})
    for l in levs[1:]:
        j = names.index(f'x:C(g)[T.{l}]'); diff.append({'group': l, 'estimate': float(res.params.iloc[j]), 'se': float(res.bse.iloc[j]), 'p': float(res.pvalues.iloc[j])})
    R_ = np.zeros((len(levs) - 1, len(names)))
    for i, l in enumerate(levs[1:]): R_[i, names.index(f'x:C(g)[T.{l}]')] = 1
    w = res.wald_test(R_, use_f=not binary, scalar=True)
    return {'effects': eff, 'differences': diff, 'joint': {'stat': float(w.statistic), 'p': float(w.pvalue)}}
def ia_mod(case, binary=False, at=None):
    dat = case['data']; df = pd.DataFrame({'y': dat['y'], 'x': dat['x'], 'w': dat['moderator']})
    res = smf.logit('y ~ x * w', df).fit(disp=False, tol=1e-12, maxiter=200) if binary else smf.ols('y ~ x * w', df).fit()
    names = list(res.params.index); w = np.array(dat['moderator'], float)
    if at is None: at = [w.mean() - w.std(ddof=1), w.mean(), w.mean() + w.std(ddof=1)]
    sl = []
    for a in at:
        L = np.zeros(len(names)); L[names.index('x')] = 1; L[names.index('x:w')] = a
        t = res.t_test(L); sl.append({'at': float(a), 'estimate': float(np.ravel(t.effect)[0]), 'se': float(np.ravel(t.sd)[0]), 'p': float(np.ravel(t.pvalue)[0])})
    crit = stats.norm.ppf(0.975) if binary else stats.t.ppf(0.975, res.df_resid)
    V = res.cov_params().values; i1, i3 = names.index('x'), names.index('x:w'); b = res.params.values
    h = lambda m: (b[i1] + b[i3] * m) ** 2 - crit ** 2 * (V[i1, i1] + 2 * m * V[i1, i3] + m * m * V[i3, i3])
    grid = np.linspace(-1e4, 1e4, 2000001); hv = h(grid); roots = []
    for i in np.nonzero(np.sign(hv[:-1]) != np.sign(hv[1:]))[0]: roots.append(float(optimize.brentq(h, grid[i], grid[i + 1], xtol=1e-13)))
    return {'slopes': sl, 'interaction': {'estimate': float(b[i3]), 'se': float(np.sqrt(V[i3, i3])), 'p': float(res.pvalues.iloc[i3])}, 'roots': roots, 'critical': float(crit)}
R['ia'] = {'A': ia_group(D['iaA'], ref='placebo'), 'B': ia_group(D['iaB'], binary=True), 'C': ia_mod(D['iaC'], at=[2, 5, 8]), 'D': ia_mod(D['iaD'], binary=True)}

# ---------------------------------------------------------------- 8.23
def ols(y, cols):
    X = sm.add_constant(np.column_stack(cols)); r = sm.OLS(y, X).fit(); return r
def med_quantities(x, w, ms, y, cov, at, rows=None):
    if rows is not None: x, y = x[rows], y[rows]; w = None if w is None else w[rows]; ms = [m[rows] for m in ms]; cov = [c[rows] for c in cov]
    yb = np.linalg.lstsq(np.column_stack([np.ones(len(y)), x] + ms + cov), y, rcond=None)[0]; b = yb[2:2 + len(ms)]
    out = []
    for k, m in enumerate(ms):
        if w is None: a = np.linalg.lstsq(np.column_stack([np.ones(len(y)), x] + cov), m, rcond=None)[0]; out.append(a[1] * b[k])
        else:
            a = np.linalg.lstsq(np.column_stack([np.ones(len(y)), x, w, x * w] + cov), m, rcond=None)[0]
            out += [a[3] * b[k]] + [(a[1] + a[3] * v) * b[k] for v in at]
    if w is None:
        out = out + [sum(out)] + [out[i] - out[j] for i in range(len(ms)) for j in range(i + 1, len(ms))]
    return np.array(out)
def med_ref(case, moderated, at=None, B=20000, seed=11):
    x = np.array(case['x'], float); y = np.array(case['y'], float)
    m = case['m']; ms = [np.array(v, float) for v in m.values()] if isinstance(m, dict) else [np.array(m, float)]
    cov = [np.array(v, float) for v in case.get('covariates', {}).values()]
    w = np.array(case['w'], float) if moderated else None
    if moderated and at is None: at = [w.mean() - w.std(ddof=1), w.mean(), w.mean() + w.std(ddof=1)]
    at = at or []
    paths = {}
    if moderated:
        paths['a'] = [{'x': [float(r.params[1]), float(r.bse[1])], 'w': [float(r.params[2]), float(r.bse[2])], 'xw': [float(r.params[3]), float(r.bse[3])]} for r in (ols(mm, [x, w, x * w] + cov) for mm in ms)]
    else:
        paths['a'] = [[float(r.params[1]), float(r.bse[1])] for r in (ols(mm, [x] + cov) for mm in ms)]
        rc = ols(y, [x] + cov); paths['total'] = [float(rc.params[1]), float(rc.bse[1])]
    rb = ols(y, [x] + ms + cov); paths['b'] = [[float(rb.params[2 + k]), float(rb.bse[2 + k])] for k in range(len(ms))]; paths['direct'] = [float(rb.params[1]), float(rb.bse[1])]
    point = med_quantities(x, w, ms, y, cov, at)
    rng = np.random.default_rng(seed); n = len(y)
    idx = [rng.integers(0, n, n) for _ in range(B)]
    boot = np.array([med_quantities(x, w, ms, y, cov, at, r) for r in idx])
    return {'paths': paths, 'point': fl(point), 'lo': fl(np.quantile(boot, 0.025, axis=0)), 'hi': fl(np.quantile(boot, 0.975, axis=0)), 'bootSe': fl(boot.std(axis=0, ddof=1)),
            'at': fl(at), 'checkRows': [[int(i) for i in r] for r in idx[:5]], 'checkValues': [fl(v) for v in boot[:5]]}
R['med'] = {'A': med_ref(D['medA'], False), 'B': med_ref(D['medB'], True, at=[0.5, 2, 3.5]), 'C': med_ref(D['medC'], True)}

json.dump(R, open(OUT, 'w'), indent=1)
print('written', OUT)
