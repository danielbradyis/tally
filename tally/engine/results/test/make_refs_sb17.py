# References for statistics batch 17 (9 Dec 2026): sb17.test.mjs reads refs-sb17.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas with NumPy, SciPy and statsmodels, independently of
# the JavaScript (gxe.mjs was not read). Data: tally/docs/jobs/stats-batch-17-2026-12-09/data-sb17.json (seeded, made first).
# Run: <venv>/bin/python -I make_refs_sb17.py   (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0)
import json, math, os, warnings
import numpy as np
import pandas as pd
from scipy import stats, optimize
import statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-17-2026-12-09', 'data-sb17.json')))
R = {'data': D}

def frame(d):
    return pd.DataFrame({'gen': d['genotype'], 'env': d['environment'], 'rep': d['replicate'], 'y': d['y']})

def order(vals):   # labels in order of first appearance
    out = []
    for v in vals:
        if v not in out: out.append(v)
    return out

def cell_means(df):
    G, E = order(df.gen), order(df.env)
    M = df.groupby(['gen', 'env']).y.mean().unstack().loc[G, E].to_numpy()
    return G, E, M

# ---------------------------------------------------------------- AMMI (Gauch 1988; Zobel, Wright and Gauch 1988; Gollob 1968)
# Sums of squares from statsmodels OLS (sequential, balanced data: env, rep within env, gen, gen x env); interaction matrix
# from the cell means, its SVD by NumPy; axis k: SS r s_k^2, df g + e - 1 - 2k, F against the error mean square.
def ammi(d, with_rep=True):
    df = frame(d)
    form = 'y ~ C(env) + C(env):C(rep) + C(gen) + C(gen):C(env)' if with_rep else 'y ~ C(env) + C(gen) + C(gen):C(env)'
    tab = anova_lm(smf.ols(form, df).fit(), typ=1)
    G, E, M = cell_means(df)
    g, e = M.shape; r = len(df) // (g * e)
    Z = M - M.mean(1, keepdims=True) - M.mean(0, keepdims=True) + M.mean()
    U, s, Vt = np.linalg.svd(Z)
    K = min(g - 1, e - 1)
    mse, dfe = tab.loc['Residual', 'mean_sq'], tab.loc['Residual', 'df']
    ax = []
    for k in range(K):
        ss, dfk = r * s[k] ** 2, g + e - 1 - 2 * (k + 1)
        F = ss / dfk / mse
        ax.append({'s': s[k], 'ss': ss, 'df': dfk, 'F': F, 'p': stats.f.sf(F, dfk, dfe),
                   'gscore': list(U[:, k] * math.sqrt(s[k])), 'escore': list(Vt[k] * math.sqrt(s[k]))})
    names = {'C(env)': 'environments', 'C(env):C(rep)': 'replicates_within_environments', 'C(gen)': 'genotypes', 'C(gen):C(env)': 'interaction', 'Residual': 'error'}
    anova = {names[k]: {'df': float(tab.loc[k, 'df']), 'ss': float(tab.loc[k, 'sum_sq'])} for k in tab.index}
    if with_rep:   # environments against replicates within environments
        a, b = anova['environments'], anova['replicates_within_environments']
        anova['environments']['F'] = (a['ss'] / a['df']) / (b['ss'] / b['df']); anova['environments']['p'] = stats.f.sf(anova['environments']['F'], a['df'], b['df'])
    for k in ['genotypes', 'interaction'] + ([] if with_rep else ['environments']):
        a = anova[k]; a['F'] = (a['ss'] / a['df']) / mse; a['p'] = stats.f.sf(a['F'], a['df'], dfe)
    return {'anova': anova, 'ipca': ax, 'interactionSS': r * float((Z ** 2).sum())}

R['ammiRep'] = ammi(D['met'], True)
R['ammiNoRep'] = ammi(D['met'], False)
# cell means only: SVD of the same interaction, no error
G_, E_, M_ = cell_means(frame(D['met']))
Z_ = M_ - M_.mean(1, keepdims=True) - M_.mean(0, keepdims=True) + M_.mean()
R['ammiMeans'] = {'s': list(np.linalg.svd(Z_, compute_uv=False)[:4])}

# ---------------------------------------------------------------- GGE biplot (Yan et al. 2000; Yan 2002)
def gge(d, scaling='none', f=0.5):
    G, E, M = cell_means(frame(d))
    X = M - M.mean(0, keepdims=True)
    if scaling == 'sd': X = X / X.std(0, ddof=1, keepdims=True)
    U, s, Vt = np.linalg.svd(X, full_matrices=False)
    K = min(M.shape[0] - 1, M.shape[1])
    return {'s': list(s[:K]), 'share': list(s[:K] ** 2 / (s ** 2).sum()),
            'gcoord': (U[:, :K] * s[:K] ** f).tolist(), 'ecoord': (Vt[:K].T * s[:K] ** (1 - f)).tolist()}
R['ggeSym'] = gge(D['met'])
R['ggeGen'] = gge(D['met'], f=1.0)
R['ggeEnvSd'] = gge(D['met'], 'sd', 0.0)

# ---------------------------------------------------------------- Finlay and Wilkinson (1963)
def fw(d, log=False, level=0.95):
    G, E, M = cell_means(frame(d))
    if log: M = np.log(M)
    x = M.mean(0); e = len(x); X = np.column_stack([np.ones(e), x]); out = []
    tq = stats.t.ppf(1 - (1 - level) / 2, e - 2)
    for row in M:
        coef, rss, *_ = np.linalg.lstsq(X, row, rcond=None)
        res = row - X @ coef; ms = float(res @ res) / (e - 2)
        se = math.sqrt(ms / float(((x - x.mean()) ** 2).sum())); t = (coef[1] - 1) / se
        out.append({'a': coef[0], 'b': coef[1], 'se': se, 'ci': [coef[1] - tq * se, coef[1] + tq * se], 't': t, 'p': 2 * stats.t.sf(abs(t), e - 2),
                    'r2': 1 - float(res @ res) / float(((row - row.mean()) ** 2).sum()), 'ms': ms})
    return out
R['fw'] = fw(D['met'])
R['fwLog'] = fw(D['met'], True, 0.9)

# ---------------------------------------------------------------- WAASB (Olivoto et al. 2019)
# statsmodels MixedLM, REML: fixed replicate within environment (or environment), crossed random genotype and genotype x
# environment as variance components in one group; BLUPs of the interaction; NumPy SVD; eq. 3 of the paper.
def waasb(d, with_rep=True, wY=50.0):
    df = frame(d); df['ge'] = df.gen + ':' + df.env; df['one'] = 1
    df['fx'] = df.env + ':' + df.rep if with_rep else df.env
    md = smf.mixedlm('y ~ C(fx)', df, groups='one', re_formula='0', vc_formula={'g': '0 + C(gen)', 'ge': '0 + C(ge)'})
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        fit = None
        for meth in (['bfgs'], ['lbfgs'], ['powell', 'bfgs']):
            f_ = md.fit(reml=True, method=meth, maxiter=5000, gtol=1e-12) if meth != ['powell', 'bfgs'] else md.fit(reml=True, method=meth, maxiter=5000)
            if fit is None or f_.llf > fit.llf: fit = f_
    vc = dict(zip(md.exog_vc.names, fit.vcomp))
    re = fit.random_effects[1]
    G, E = order(df.gen), order(df.env)
    B = np.array([[re['ge[C(ge)[%s:%s]]' % (g, e)] for e in E] for g in G])
    gb = [re['g[C(gen)[%s]]' % g] for g in G]
    U, s, Vt = np.linalg.svd(B, full_matrices=False)
    ep = s ** 2 / (s ** 2).sum()
    sc = U * np.sqrt(s)
    W = (np.abs(sc * ep).sum(1)) / ep.sum()
    gm = cell_means(df)[2].mean(1)
    rY = (gm - gm.min()) / (gm.max() - gm.min()) * 100
    rW = (W.max() - W) / (W.max() - W.min()) * 100
    return {'vg': vc['g'], 'vge': vc['ge'], 've': fit.scale, 'reml_llf': fit.llf, 'blupG': gb, 'blupGE': B.tolist(), 's': list(s), 'ep': list(ep),
            'waasb': list(W), 'waasby': list((rY * wY + rW * (100 - wY)) / 100)}
R['waasb'] = waasb(D['met'], True)
R['waasbNoRep'] = waasb(D['met'], False, 65.0)

# ---------------------------------------------------------------- FA(k) by REML (Smith, Cullis and Thompson 2001)
# Dense n x n: V = Z (Lambda Lambda' + Psi (x) I_g) Z' + R, R diagonal with one variance per environment.
# -2 log L_R = (n - p) log 2 pi + log|V| + log|X'V^-1 X| + y'Py (Patterson and Thompson 1971; P = V^-1 - V^-1 X (X'V^-1X)^-1 X'V^-1).
# Gradient d/d theta = tr(P dV) - y'P dV P y. Parameters on their own scale (Lambda lower trapezoid free, Psi_j >= 0,
# sigma2_j > 0), L-BFGS-B with bounds from 12 starts (moment start and random perturbations), then the best is kept.
def fa_ref(d, k, seed=1):
    df = frame(d)
    G, E = order(df.gen), order(df.env)
    gi = np.array([G.index(v) for v in df.gen]); ej = np.array([E.index(v) for v in df.env])
    fl = order(list(zip(df.env, df.rep)))
    X = np.zeros((len(df), len(fl))); X[np.arange(len(df)), [fl.index(t) for t in zip(df.env, df.rep)]] = 1
    y = df.y.to_numpy(); n, p = X.shape; e = len(E)
    idx = [(j, l) for j in range(e) for l in range(k) if l <= j]
    same_g = gi[:, None] == gi[None, :]
    def parts(th):
        L = np.zeros((e, k))
        for a, (j, l) in enumerate(idx): L[j, l] = th[a]
        psi = th[len(idx):len(idx) + e]; s2 = th[len(idx) + e:]
        return L, psi, s2
    def crit_grad(th):
        L, psi, s2 = parts(th)
        Gm = L @ L.T + np.diag(psi)
        V = np.where(same_g, Gm[ej][:, ej], 0.0) + np.diag(s2[ej])
        try: C = np.linalg.cholesky(V)
        except np.linalg.LinAlgError: return 1e300, np.zeros_like(th)
        Vi = np.linalg.inv(V); A = X.T @ Vi @ X
        Ai = np.linalg.inv(A); P = Vi - Vi @ X @ Ai @ X.T @ Vi; Py = P @ y
        crit = (n - p) * math.log(2 * math.pi) + 2 * np.log(np.diag(C)).sum() + np.linalg.slogdet(A)[1] + y @ Py
        grad = np.zeros_like(th)
        def dterm(dV): return np.sum(P * dV) - Py @ dV @ Py
        for a, (j, l) in enumerate(idx):
            dG = np.zeros((e, e)); dG[j, :] += L[:, l]; dG[:, j] += L[:, l]
            grad[a] = dterm(np.where(same_g, dG[ej][:, ej], 0.0))
        for j in range(e):
            m = (ej == j)
            grad[len(idx) + j] = dterm(np.where(same_g & m[:, None] & m[None, :], 1.0, 0.0))
            grad[len(idx) + e + j] = np.sum(np.diag(P)[m]) - np.sum(Py[m] ** 2)
        return crit, grad
    # moment start: within-cell variance per environment, covariance of genotype cell means
    cm = df.groupby(['gen', 'env']).y.mean().unstack().loc[G, E]
    w = df.groupby(['gen', 'env']).y.var(ddof=1).groupby('env').mean().loc[E].to_numpy()
    S = cm.cov().to_numpy() - np.diag(w / 2)
    ev, evec = np.linalg.eigh(S); o_ = np.argsort(ev)[::-1][:k]
    L0 = evec[:, o_] * np.sqrt(np.maximum(ev[o_], 1e-2))
    if k == 2:
        c, s_ = L0[0] / np.hypot(*L0[0]); L0 = L0 @ np.array([[c, -s_], [s_, c]])
    psi0 = np.maximum(np.diag(S) - (L0 ** 2).sum(1), 0.1 * np.abs(np.diag(S)))
    th0 = np.concatenate([[L0[j, l] for j, l in idx], psi0, w])
    rng = np.random.default_rng(seed)
    bounds = [(None, None)] * len(idx) + [(0, None)] * e + [(1e-8, None)] * e
    best = None
    for st in range(12):
        t0 = th0 if st == 0 else th0 * np.exp(0.4 * rng.standard_normal(th0.size))
        r = optimize.minimize(crit_grad, t0, jac=True, method='L-BFGS-B', bounds=bounds, options={'ftol': 1e-15, 'gtol': 1e-10, 'maxiter': 20000, 'maxcor': 30})
        if best is None or r.fun < best.fun: best = r
    vals = []
    L, psi, s2 = parts(best.x)
    Gm = L @ L.T + np.diag(psi)
    # BLUPs: u = (G (x) I) Z' P y, as the e-vector per genotype
    V = np.where(same_g, Gm[ej][:, ej], 0.0) + np.diag(s2[ej]); Vi = np.linalg.inv(V); A = X.T @ Vi @ X
    beta = np.linalg.solve(A, X.T @ Vi @ y); q = Vi @ (y - X @ beta)
    wsum = np.zeros((len(G), e)); np.add.at(wsum, (gi, ej), q)
    U = wsum @ Gm
    return {'criterion': float(best.fun), 'G': Gm.tolist(), 'LL': (L @ L.T).tolist(), 'psi': list(psi), 's2': list(s2), 'blup': U.tolist(),
            'converged': bool(best.success), 'grad_max': float(np.max(np.abs(best.jac * (best.x > 1e-10) + best.jac * (np.arange(best.x.size) < len(idx)) * (best.x <= 1e-10)))),
            'npar': len(idx) + 2 * e}
R['fa1'] = fa_ref(D['fa'], 1)
R['fa2'] = fa_ref(D['fa'], 2)
R['fa2Missing'] = fa_ref(D['faMissing'], 2)
R['fa1Four'] = fa_ref(D['fa1'], 1)

def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (np.floating, np.integer)): return float(o)
    if isinstance(o, np.bool_): return bool(o)
    return o
json.dump(clean(R), open(os.path.join(HERE, 'refs-sb17.json'), 'w'))
for k in ['fa1', 'fa2', 'fa2Missing', 'fa1Four']: print(k, R[k]['criterion'], R[k]['converged'], R[k]['psi'])
print('waasb', R['waasb']['vg'], R['waasb']['vge'], R['waasb']['ve'])
