# Reference numbers for ordinal2 with a covariate, a start value, a block and holders (results/ordinal.mjs).
# Run from tally/engine/results:  python3 test/make_refs_ordinal_options.py > test/refs-ordinal-options.json
# Tools: NumPy, SciPy, statsmodels (BSD; reference tools only). Written out from the formulas, independently of the engine:
#  - the proportional-odds likelihood, its analytic score per row and a Newton fit (Hessian by central differences of
#    the score); the estimate is checked here against statsmodels OrderedModel to 1e-6;
#  - likelihood-ratio tests by refitting without the column(s); profile limits by root finding on the profile likelihood
#    (the coefficient held fixed through an offset);
#  - holders: CR2-type adjustment in score space, B_g = (I - O_g C)^(-1/2) taken as the matrix power of the
#    non-symmetric matrix itself (scipy.linalg.fractional_matrix_power), O_g the holder's share of the information, C the
#    inverse information; V = C sum_g (B_g s_g)(B_g s_g)' C; Bell-McCaffrey df and the HTZ eta by brute force over all
#    pairs of holders from Cov(s_g, s_h) = [g = h] O_g - O_g C O_h (Bell and McCaffrey 2002; Pustejovsky and Tipton 2018);
#    the design df from the same formulas with O_g = X_g'X_g (linear model, intercept and the slope columns);
#  - unequal holders: each df times min(1, sat(m_g v_g) / sat(v_g)), sat(w) = (sum w)^2 / sum w^2, v_g = L'C O_g C L, m_g the
#    holder's size; several rows together take the smallest factor, and F and P are recomputed on the lowered eta; the design df is
#    held to 3 after the same factor (the test applies that gate from `designDf` and `sizeFactor` given here);
#  - leverage of a holder: the largest eigenvalue of Cd Od_g in the linear model of the design (Od_g = X_g'X_g, Cd the
#    inverse of X'X, X the intercept and the slope columns; no outcome; numpy eig of the non-symmetric product); `leverage`
#    of a test is the largest among holders carrying more than 0.01 of the variance of some contrast in the span of its
#    rows in that linear model (the same whatever the reference level; the test withholds above 0.6);
#  - the plain sandwich with G / (G - 1) (as sandwich::vcovCL(type = 'HC0', cadjust = TRUE)).
# test/make_refs_ordinal_options.R gives the R route (ordinal::clm, sandwich::vcovCL) for the same data.
import json, sys, warnings
import numpy as np
from scipy import stats, optimize, linalg
from statsmodels.miscmodels.ordinal_model import OrderedModel
warnings.simplefilter('ignore')   # statsmodels BFGS stops on its own tolerance; the agreement is asserted below

def dist(link):
    d = stats.logistic if link == 'logit' else stats.norm
    return d.cdf, d.pdf

def rowscores(th, y, X, J, link, off):
    """log-likelihood per row and its gradient per row; th = thresholds (J-1), then slopes."""
    F, f = dist(link); n, p = X.shape; a = th[:J - 1]; eta = X @ th[J - 1:] + off
    up = np.where(y < J - 1, a[np.minimum(y, J - 2)] - eta, np.inf); lo = np.where(y > 0, a[np.maximum(y - 1, 0)] - eta, -np.inf)
    P = F(up) - F(lo); fu = np.where(np.isfinite(up), f(up), 0.0); fl = np.where(np.isfinite(lo), f(lo), 0.0)
    U = np.zeros((n, J - 1 + p))
    for i in range(n):
        if y[i] < J - 1: U[i, y[i]] += fu[i] / P[i]
        if y[i] > 0: U[i, y[i] - 1] -= fl[i] / P[i]
    U[:, J - 1:] = -((fu - fl) / P)[:, None] * X
    return np.log(P), U

def info(th, y, X, J, link, off, rows=None):
    """observed information (minus the Hessian) of the rows given, by central differences of the analytic score."""
    P = len(th); H = np.zeros((P, P)); sel = slice(None) if rows is None else rows
    for k in range(P):
        h = 1e-5 * max(1.0, abs(th[k])); e = np.zeros(P); e[k] = h
        g1 = rowscores(th + e, y[sel], X[sel], J, link, off[sel])[1].sum(0); g0 = rowscores(th - e, y[sel], X[sel], J, link, off[sel])[1].sum(0)
        H[:, k] = -(g1 - g0) / (2 * h)
    return (H + H.T) / 2

def fit(y, X, J, link, off=None):
    n, p = X.shape; off = np.zeros(n) if off is None else off
    F, _ = dist(link); d = stats.logistic if link == 'logit' else stats.norm
    cum = np.cumsum(np.bincount(y, minlength=J))[:-1] / n
    th = np.concatenate([d.ppf(cum), np.zeros(p)])
    for it in range(200):
        ll, U = rowscores(th, y, X, J, link, off); g = U.sum(0); H = info(th, y, X, J, link, off)
        step = np.linalg.solve(H, g); t = 1.0
        while True:
            new = th + t * step
            if np.all(np.diff(new[:J - 1]) > 0):
                l2 = rowscores(new, y, X, J, link, off)[0].sum()
                if np.isfinite(l2) and l2 >= ll.sum() - 1e-12: break
            t /= 2
            if t < 1e-10: raise RuntimeError('no step')
        th = new
        if np.max(np.abs(t * step)) < 1e-11: break
    ll, U = rowscores(th, y, X, J, link, off)
    assert np.max(np.abs(U.sum(0))) < 1e-7, 'score not zero'
    return dict(th=th, ll=ll.sum(), U=U, H=info(th, y, X, J, link, off), off=off)

def columns(d, coding, ref=None):
    """design columns and names. coding 'treatment' (B reference `ref` or its first level) or 'sum' (B sum to zero)."""
    A = np.array(d['A']); B = np.array(d['B']); lvA = [d['control']] + sorted(set(d['A']) - {d['control']}); lvB = sorted(set(d['B']))
    cols, names = [], []
    for t in lvA[1:]: cols.append((A == t) * 1.0); names.append('A' + t)
    if coding == 'sum': others = lvB[:-1]
    else: r = ref if ref is not None else lvB[0]; others = [b for b in lvB if b != r]
    for b in others:
        v = (B == b) * 1.0
        if coding == 'sum': v = v - (B == lvB[-1]) * 1.0
        cols.append(v); names.append('B' + b)
        for t in lvA[1:]: cols.append((A == t) * v); names.append('A' + t + ':B' + b)
    for c in d.get('covariates', []): cols.append(np.array(d[c], float)); names.append(c)
    for k in d.get('blocks', []):
        col = np.array(d[k]); lv = sorted(set(d[k]))
        for l in lv[1:]: cols.append((col == l) * 1.0); names.append(k + l)
    return np.column_stack(cols), names, lvA, lvB

def lr_drop(y, X, names, J, link, drop, full):
    keep = [i for i, nme in enumerate(names) if nme not in drop]
    small = fit(y, X[:, keep], J, link); stat = 2 * (full['ll'] - small['ll'])
    return dict(statistic=stat, df=len(drop), p=float(stats.chi2.sf(stat, len(drop))))

def profile(y, X, names, J, link, name, full, level=0.95):
    j = names.index(name); keep = [i for i in range(len(names)) if i != j]; b = full['th'][J - 1 + j]
    se = np.sqrt(np.linalg.inv(full['H'])[J - 1 + j, J - 1 + j]); crit = stats.chi2.ppf(level, 1)
    def dev(v): return 2 * (full['ll'] - fit(y, X[:, keep], J, link, off=v * X[:, j])['ll']) - crit
    out = []
    for sign in (-1, 1):
        w = 1.0
        while dev(b + sign * w * 2 * se) < 0: w *= 2
        out.append(optimize.brentq(dev, b, b + sign * w * 2 * se, xtol=1e-12, rtol=1e-13))
    return out

def contrast_rows(d, y, J, link, simple):
    """each level of A against the control: at each level of B (simple) or averaged over them (B sum to zero)."""
    rows = []
    lvB = sorted(set(d['B']))
    for r in (lvB if simple else [None]):
        X, names, lvA, _ = columns(d, 'treatment' if simple else 'sum', r)
        f = fit(y, X, J, link); cov = np.linalg.inv(f['H'])
        for t in lvA[1:]:
            j = J - 1 + names.index('A' + t); lo, hi = profile(y, X, names, J, link, 'A' + t, f)
            lr = lr_drop(y, X, names, J, link, ['A' + t], f)
            rows.append(dict(of=[t, d['control']], at=r, logEstimate=f['th'][j], se=float(np.sqrt(cov[j, j])), lower=lo, upper=hi, lr=lr['statistic'], p=lr['p']))
    return rows

def holm(p):
    p = np.array(p); o = np.argsort(p); m = len(p); adj = np.zeros(m); run = 0
    for k, i in enumerate(o): run = max(run, (m - k) * p[i]); adj[i] = min(1, run)
    return adj.tolist()

def plain(d, link):
    y = np.array([d['levels'].index(v) for v in d['y']]); J = len(d['levels'])
    X, names, lvA, lvB = columns(d, 'treatment'); f = fit(y, X, J, link)
    if link == 'logit':   # the fit itself against statsmodels
        sm = OrderedModel(y, X, distr='logit').fit(method='bfgs', disp=False, maxiter=2000, gtol=1e-10)
        assert abs(sm.llf - f['ll']) < 1e-6 and np.max(np.abs(np.asarray(sm.params)[:X.shape[1]] - f['th'][J - 1:])) < 2e-5, 'statsmodels disagrees'
    inter = lr_drop(y, X, names, J, link, [nm for nm in names if ':' in nm], f)
    cov = np.linalg.inv(f['H']); adj = []
    for c in d.get('covariates', []):
        j = J - 1 + names.index(c); adj.append(dict(term=c, logEstimate=f['th'][j], se=float(np.sqrt(cov[j, j])), **lr_drop(y, X, names, J, link, [c], f)))
    for k in d.get('blocks', []): adj.append(dict(term=k, **lr_drop(y, X, names, J, link, [nm for nm in names if nm.startswith(k) and nm != k], f)))
    out = dict(logLik=f['ll'], thresholds=f['th'][:J - 1].tolist(), interaction=inter, adjustedFor=adj)
    for key, simple in (('simple', True), ('main', False)):
        rows = contrast_rows(d, y, J, link, simple)
        for r, a in zip(rows, holm([r['p'] for r in rows])): r['pHolm'] = a
        out[key] = rows
    return out

def mpow(M, e):
    R = linalg.fractional_matrix_power(M, e); assert np.max(np.abs(R.imag)) < 1e-9 if np.iscomplexobj(R) else True
    return R.real

def cr2(Om, C, S, beta, L):
    """Om: G x P x P shares; C: P x P; S: G x P score sums; L: q x P contrast rows. CR2 covariance, eta, F, P."""
    G, P = S.shape; L = np.atleast_2d(L); q = L.shape[0]; I = np.eye(P)
    B = [mpow(I - Om[g] @ C, -0.5) for g in range(G)]
    V = sum(np.outer(C @ B[g] @ S[g], C @ B[g] @ S[g]) for g in range(G))
    W = [L @ C @ B[g] for g in range(G)]                      # z_g = W_g s_g
    Psi = [[W[g] @ ((Om[g] if g == h else 0) - Om[g] @ C @ Om[h]) @ W[h].T for h in range(G)] for g in range(G)]
    Ob = sum(Psi[g][g] for g in range(G)); Li = np.linalg.inv(np.linalg.cholesky(Ob))
    tot = 0.0
    for g in range(G):
        for h in range(G):
            M = Li @ Psi[g][h] @ Li.T
            for s in range(q):
                for t in range(q): tot += M[s, s] * M[t, t] + M[s, t] * M[t, s]
    eta = q * (q + 1) / tot
    if beta is None: return dict(eta=float(eta))            # the design df: no outcome, no test
    est = L @ beta; Q = float(est @ np.linalg.solve(L @ V @ L.T, est)); d2 = eta - q + 1; Fv = d2 / (eta * q) * Q
    return dict(V=V, eta=float(eta), Q=Q, F=float(Fv), df1=q, df2=float(d2), p=float(stats.f.sf(Fv, q, d2)))

def clustered(d, link):
    y = np.array([d['levels'].index(v) for v in d['y']]); J = len(d['levels'])
    X, names, lvA, lvB = columns(d, 'treatment'); f = fit(y, X, J, link); th = f['th']; P = len(th); C = np.linalg.inv(f['H'])
    hs = sorted(set(d['holder']), key=d['holder'].index); h = np.array(d['holder']); G = len(hs); off = np.zeros(len(y))
    S = np.array([f['U'][h == g].sum(0) for g in hs]); Om = np.array([info(th, y, X, J, link, off, rows=np.where(h == g)[0]) for g in hs])
    assert np.max(np.abs(Om.sum(0) - f['H'])) < 1e-6
    hc0 = G / (G - 1) * C @ (S.T @ S) @ C
    Xd = np.column_stack([np.ones(len(y)), X]); Od = np.array([Xd[h == g].T @ Xd[h == g] for g in hs]); Cd = np.linalg.inv(Xd.T @ Xd)
    full = [None] * (J - 1) + names
    def row(pairs):
        L = np.zeros(P)
        for k, v in pairs: L[full.index(k)] += v
        return L
    sizes = np.array([np.sum(h == g) for g in hs], float)
    levs = np.array([np.max(np.linalg.eigvals(Cd @ Od[g]).real) for g in range(G)])   # on the design: no outcome
    def leverage(rows):
        # a holder's largest share of the variance of any contrast in the span of the rows, in the linear model of the
        # design: the largest eigenvalue of (R Cd R')^(-1) R Cd Od_g Cd R' (scipy eig of the non-symmetric product)
        Rm = np.atleast_2d(np.array(rows, float)); Rm = np.column_stack([np.zeros(len(Rm)), Rm[:, J - 1:]]); Mi = np.linalg.inv(Rm @ Cd @ Rm.T)
        share = np.array([np.max(linalg.eigvals(Mi @ Rm @ Cd @ Od[g] @ Cd @ Rm.T).real) for g in range(G)]); keep = levs[share > 0.01]
        return float(keep.max()) if len(keep) else 0.0
    def size_factor(L):
        v = np.array([L @ C @ Om[g] @ C @ L for g in range(G)]); sat = lambda w: w.sum() ** 2 / (w ** 2).sum()
        return min(1.0, sat(sizes * v) / sat(v))
    def one(L, of=None, at=None):
        r = cr2(Om, C, S, th, L); est = float(L @ th); se = float(np.sqrt(L @ r['V'] @ L)); t = est / se; sf = size_factor(L); r['eta'] *= sf
        dd = cr2(Od, Cd, np.zeros((G, P - J + 2)), None, np.concatenate([[0.0], L[J - 1:]]))['eta']
        q = stats.t.ppf(0.975, r['eta'])
        return dict(of=of, at=at, sizeFactor=sf, leverage=leverage(L), logEstimate=est, se=se, seModel=float(np.sqrt(L @ C @ L)), df=r['eta'], designDf=dd, t=t, p=float(2 * stats.t.sf(abs(t), r['eta'])), lower=est - q * se, upper=est + q * se,
                    sePlain=float(np.sqrt(L @ hc0 @ L)))
    def joint(rows):
        Lm = np.array(rows); r = cr2(Om, C, S, th, Lm)
        dd = cr2(Od, Cd, np.zeros((G, P - J + 2)), None, np.column_stack([np.zeros(len(rows)), Lm[:, J - 1:]]))['eta']
        q = len(rows); sf = min(size_factor(L) for L in Lm); eta = r['eta'] * sf; d2 = eta - q + 1; Fv = d2 / (eta * q) * r['Q']
        return dict(sizeFactor=sf, leverage=leverage(Lm), F=float(Fv), df1=q, df2=float(d2), eta=float(eta), designDf=dd, p=float(stats.f.sf(Fv, q, d2)))
    out = dict(logLik=f['ll'], holders=G, interaction=joint([row([('A' + t + ':B' + b, 1)]) for t in lvA[1:] for b in lvB[1:]]),
               plainCovDiag=np.diag(hc0).tolist(), covNames=[str(i) for i in range(J - 1)] + names)
    out['simple'] = [one(row([('A' + t, 1)] + ([('A' + t + ':B' + r, 1)] if r != lvB[0] else [])), [t, d['control']], r) for r in lvB for t in lvA[1:]]
    out['main'] = [one(row([('A' + t, 1)] + [('A' + t + ':B' + b, 1 / len(lvB)) for b in lvB[1:]]), [t, d['control']]) for t in lvA[1:]]
    adj = []
    for c in d.get('covariates', []): adj.append(dict(term=c, **one(row([(c, 1)]))))
    for k in d.get('blocks', []): adj.append(dict(term=k, **joint([row([(nm, 1)]) for nm in names if nm.startswith(k) and nm != k])))
    out['adjustedFor'] = adj
    return out

def make(seed, lvA, hPer, m, sd, beta, within=False, cov=False, block=False, cuts=(-1.0, 0.0, 1.0), holders=True):
    rng = np.random.default_rng(seed); d = dict(y=[], A=[], B=[], holder=[], x=[], blk=[]); hid = 0
    for ai, a in enumerate(lvA):
        for b in ([None] if within else ['f', 'm']):
            for k in range(hPer):
                hid += 1; e = sd * rng.normal(); n = int(rng.integers(m[0], m[1] + 1))
                for i in range(n):
                    bb = b if b is not None else ('f' if rng.random() < 0.5 else 'm'); x = round(float(rng.normal(10, 2)), 2); bl = ['p', 'q', 'r'][int(rng.integers(0, 3))]
                    lat = e + beta[ai] + (0.4 if bb == 'm' else 0) + (0.3 * (x - 10) if cov else 0) + (0.5 if block and bl == 'r' else 0) + rng.logistic()
                    d['y'].append(int(1 + sum(lat > c for c in cuts))); d['A'].append(a); d['B'].append(bb); d['holder'].append('h%d' % hid); d['x'].append(x); d['blk'].append(bl)
    d['levels'] = sorted(set(d['y'])); d['control'] = lvA[0]; d['covariates'] = ['x'] if cov else []; d['blocks'] = ['blk'] if block else []
    if not holders: del d['holder']
    return d

cases = {
    'cov_block': make(11, ['ctl', 'trt'], 6, (5, 5), 0, [0, 0.9], cov=True, block=True, holders=False),
    'start_3x2': make(12, ['ctl', 'lo', 'hi'], 5, (4, 6), 0, [0, 0.4, 1.1], cov=True, holders=False),
    'holders_2x2_cov': make(13, ['ctl', 'trt'], 5, (3, 6), 1.0, [0, 0.8], cov=True),
    'holders_3x2_within_block': make(14, ['ctl', 'lo', 'hi'], 6, (4, 8), 0.8, [0, 0.3, 1.0], within=True, block=True, cuts=(-1.0, 0.0, 1.0, 2.0)),
    'holders_few': make(15, ['ctl', 'trt'], 2, (3, 5), 1.0, [0, 0.5]),
}
out = {'tools': {'numpy': np.__version__, 'scipy': __import__('scipy').__version__, 'statsmodels': __import__('statsmodels').__version__}, 'cases': {}}
for name, d in cases.items():
    ref = {}
    if 'holder' in d:
        ref['logit'] = clustered(d, 'logit'); ref['probit'] = clustered(d, 'probit')
    else:
        ref['logit'] = plain(d, 'logit'); ref['probit'] = plain(d, 'probit')
    out['cases'][name] = {'data': d, 'ref': ref}
    print(name, 'done', file=sys.stderr)
json.dump(out, sys.stdout, indent=0)
