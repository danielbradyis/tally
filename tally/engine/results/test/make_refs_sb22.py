# References for statistics batch 22 (9 Dec 2026): sb22.test.mjs reads refs-sb22.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas with NumPy, SciPy, statsmodels, linearmodels (NCSA)
# and networkx (BSD), independently of the JavaScript (causal.mjs ivGmm, dagadjust.mjs, userfit.mjs, curvelik.mjs and
# ../../nls/expr.mjs, scoring.mjs were not read for this file; only their documented outputs are matched).
# Run: <venv>/bin/python -I make_refs_sb22.py   (NumPy, SciPy, statsmodels, linearmodels 7.1, networkx 3.7)
# Data: tally/docs/jobs/stats-batch-22-2026-12-09/data-sb22.json (made by make_data.mjs there; the engine's answers were saved
# in engine-answers-sb22.json first).
#
# 9.15 GMM: linearmodels IVGMM (weight robust, cov_type robust, not debiased): iter_limit 1 (one step, which is 2SLS; checked
#   against IV2SLS) and the default two-step; j_stat. First stage: statsmodels OLS, partial F by compare_f_test.
# 9.17 adjustment sets: networkx is_d_separator in the graph with the arrows out of the exposure removed, for every subset of
#   the observed nodes that are not descendants of the exposure (brute force); minimal = no valid proper subset. Paths:
#   networkx all_simple_paths on the undirected skeleton, classified and blocked by the textbook definition.
# 10.9 user equations: scipy.optimize.curve_fit (method lm, tolerances 1e-15) on the equations written by hand in Python from
#   the same starting values; SEs sqrt(diag(pcov)) (s^2 (J'J)^-1); t intervals.
# 10.24 Poisson curves: the Poisson negative log-likelihood minimised by scipy (Nelder-Mead then BFGS), polished by Fisher
#   scoring with a central-difference Jacobian; SEs from the inverse of J' diag(1 / mu) J; quasi SEs times sqrt(X^2 / (n - p)).
#   The exponential with exposure is also statsmodels GLM (Poisson, log link, offset log t): a = exp(b0), SE(a) by the delta
#   method.
# 10.11 robust: scipy.optimize.least_squares(loss='cauchy', f_scale=RSDR) (its rho(z) = ln(1 + z), z = (r / f_scale)^2, the
#   Lorentzian), RSDR = numpy percentile 68.27 (linear) of |r| x N / (N - K), alternated until RSDR is stable; ROUT steps 3
#   and 4 of Motulsky and Brown (2006) with scipy.stats.t; curve_fit on the values not flagged.
import json, os, itertools
import numpy as np
import pandas as pd
from scipy import stats, optimize
import statsmodels.api as sm
import networkx as nx
from linearmodels.iv import IVGMM, IV2SLS
import warnings
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-22-2026-12-09', 'data-sb22.json')))
OUT = os.path.join(HERE, 'refs-sb22.json')
R = {}

# ---------------------------------------------------------------- 9.15
def gmm(d):
    df = pd.DataFrame({'y': d['y']})
    ex = d.get('exogenous', {}); en = d['endogenous']; ins = d['instruments']
    for k, v in {**ex, **en, **ins}.items(): df[k] = v
    df['const'] = 1.0
    exo = df[['const'] + list(ex)]
    m = IVGMM(df['y'], exo, df[list(en)], df[list(ins)])
    r1 = m.fit(cov_type='robust', iter_limit=1); r2 = m.fit(cov_type='robust')
    tsls = IV2SLS(df['y'], exo, df[list(en)], df[list(ins)]).fit()
    print("one-step vs IV2SLS max rel diff", float(np.max(np.abs(r1.params.values - tsls.params.values) / np.abs(tsls.params.values))))
    fs = []
    for e in en:
        full = sm.OLS(df[e], df[['const'] + list(ex) + list(ins)]).fit(); red = sm.OLS(df[e], exo).fit()
        F, p, _ = full.compare_f_test(red)
        fs.append({'name': e, 'F': float(F), 'p': float(p), 'r2': float(full.rsquared)})
    out = {'one': {'b': r1.params.values.tolist(), 'se': r1.std_errors.values.tolist()},
           'two': {'b': r2.params.values.tolist(), 'se': r2.std_errors.values.tolist()}, 'firstStage': fs}
    if len(ins) > len(en):
        out['J'] = float(r2.j_stat.stat); out['Jp'] = float(r2.j_stat.pval); out['Jdf'] = int(r2.j_stat.df)
    else:
        out['J'] = None
    return out
R['gmm'] = {k: gmm(D[k]) for k in ['gmmA', 'gmmAunits', 'gmmB', 'gmmC']}

# ---------------------------------------------------------------- 9.17
def parse(arrows):
    E = []
    import re
    for a in arrows:   # 'A -> B', 'B <- A' and chains 'A -> B -> C'
        parts = re.split(r'\s*(->|<-)\s*', a)
        for i in range(1, len(parts), 2):
            l, r = parts[i - 1].strip(), parts[i + 1].strip()
            E.append((l, r) if parts[i] == '->' else (r, l))
    return E
def dag(c):
    G = nx.DiGraph(); G.add_edges_from(parse(c['arrows']))
    x, y, lat = c['exposure'], c['outcome'], set(c.get('latent', []))
    de = nx.descendants(G, x)
    B = G.copy(); B.remove_edges_from(list(G.out_edges(x)))
    cand = sorted(v for v in G.nodes if v not in (x, y) and v not in de and v not in lat)
    valid = [frozenset(S) for k in range(len(cand) + 1) for S in itertools.combinations(cand, k) if nx.is_d_separator(B, {x}, {y}, set(S))]
    minimal = sorted([sorted(S) for S in valid if not any(T < S for T in valid)], key=lambda a: (len(a), '\0'.join(a)))
    med = sorted(v for v in de if v != y and v in nx.ancestors(G, y))
    out = {'sets': minimal, 'mediators': med, 'descendants': sorted(de)}
    Z = set(c['adjust']) if c.get('adjust') is not None else (set(minimal[0]) if minimal else None)
    if Z is not None:
        U = G.to_undirected(as_view=True); paths = []
        for p in nx.all_simple_paths(U, x, y):
            dirs = [1 if G.has_edge(p[i], p[i + 1]) else -1 for i in range(len(p) - 1)]
            kind = 'causal' if all(d == 1 for d in dirs) else ('backdoor' if dirs[0] == -1 else 'other')
            blocked = []
            for i in range(1, len(p) - 1):
                if dirs[i - 1] == 1 and dirs[i] == -1:   # collider
                    if not (({p[i]} | nx.descendants(G, p[i])) & Z): blocked.append(p[i])
                elif p[i] in Z: blocked.append(p[i])
            txt = p[0] + ''.join((' -> ' if dirs[i] == 1 else ' <- ') + p[i + 1] for i in range(len(dirs)))
            paths.append({'text': txt, 'kind': kind, 'open': not blocked, 'blockedBy': sorted(blocked)})
        suff = not (Z & de) and nx.is_d_separator(B, {x}, {y}, Z)
        out['checked'] = {'set': sorted(Z), 'sufficient': bool(suff), 'paths': sorted(paths, key=lambda r: r['text'])}
    return out
R['dag'] = [dag(c) for c in D['dag']]

# ---------------------------------------------------------------- 10.9
UE = {
    'ueA': (['b', 't', 'm', 's'], lambda x, b, t, m, s: b + (t - b) / (1 + np.exp((m - x) / s))),
    'ueB': (['a', 'k', 'c'], lambda x, a, k, c: a * np.exp(-k * x) + c),
    'ueC': (['Vmax', 'Km'], lambda x, V, K: V * x / (K + x)),
    'ueD': (['A', 'n', 'K', 'base'], lambda x, A, n, K, base: A * x ** n / (K ** n + x ** n) + base),
}
R['ue'] = {}
for k, (names, f) in UE.items():
    d = D[k]; x = np.array(d['x'], float); y = np.array(d['y'], float)
    p0 = [d['starts'][nm] for nm in names]
    b, cov = optimize.curve_fit(f, x, y, p0=p0, method='lm', xtol=1e-15, ftol=1e-15, gtol=1e-15, maxfev=100000)
    rss = float(np.sum((y - f(x, *b)) ** 2)); df = len(y) - len(b); tq = stats.t.ppf(0.975, df); se = np.sqrt(np.diag(cov))
    R['ue'][k] = {'names': names, 'b': b.tolist(), 'se': se.tolist(), 'rss': rss, 'df': df,
                  'lo': (b - tq * se).tolist(), 'hi': (b + tq * se).tolist(), 'r2': 1 - rss / float(np.sum((y - y.mean()) ** 2))}

# ---------------------------------------------------------------- 10.24
def ll4(x, b, c, d, e):
    with np.errstate(divide='ignore'):
        t = b * (np.log(x) - np.log(e))
    return c + (d - c) / (1 + np.exp(t))
MODELS = {'LL4': (ll4, 4), 'EXP': (lambda x, a, k: a * np.exp(k * x), 2), 'MM': (lambda x, V, K: V * x / (K + x), 2),
          'EXP3': (lambda x, a, k, c: c + a * np.exp(k * x), 3), 'LINE': (lambda x, a, b: a + b * x, 2)}
def jac(f, x, th):
    J = np.zeros((len(x), len(th)))
    for j in range(len(th)):
        h = 1e-6 * max(abs(th[j]), 1e-3); tp = np.array(th, float); tm = np.array(th, float); tp[j] += h; tm[j] -= h
        J[:, j] = (f(x, *tp) - f(x, *tm)) / (2 * h)
    return J
def poisson(d):
    f, p = MODELS[d['form']]; x = np.array(d['x'], float); y = np.array(d['y'], float)
    t = np.array(d.get('exposure', [1] * len(x)), float)
    def nll(th):
        mu = t * f(x, *th)
        if not np.all(np.isfinite(mu)) or np.any(mu <= 0): return 1e300
        return float(np.sum(mu - y * np.log(mu)))
    # least-squares start on the rates, then the likelihood
    starts = {'LL4': [-1, 1, float(np.max(y / t)), float(np.median(x))], 'EXP': [float(y[0] / t[0]) + 1, -0.1], 'MM': [float(np.max(y / t)), float(np.median(x))]}[d['form']]
    th0, _ = optimize.curve_fit(f, x, y / t, p0=starts, maxfev=100000)
    th = optimize.minimize(nll, th0, method='Nelder-Mead', options={'xatol': 1e-12, 'fatol': 1e-14, 'maxiter': 200000, 'maxfev': 200000}).x
    th = optimize.minimize(nll, th, method='BFGS', options={'gtol': 1e-12}).x
    for _ in range(100):   # Fisher scoring polish
        mu = t * f(x, *th); J = t[:, None] * jac(f, x, th)
        I = J.T @ (J / mu[:, None]); g = J.T @ ((y - mu) / mu); step = np.linalg.solve(I, g); th = th + step
        if np.max(np.abs(step) / (np.abs(th) + 1e-12)) < 1e-14: break
    if d['form'] == 'LL4' and th[1] > th[2]: th = np.array([-th[0], th[2], th[1], th[3]])
    mu = t * f(x, *th); J = t[:, None] * jac(f, x, th); I = J.T @ (J / mu[:, None]); cov = np.linalg.inv(I)
    X2 = float(np.sum((y - mu) ** 2 / mu)); df = len(y) - p
    with np.errstate(divide='ignore', invalid='ignore'):
        dev = float(2 * np.sum(np.where(y > 0, y * np.log(y / mu), 0) - (y - mu)))
    ll = float(np.sum(stats.poisson.logpmf(y.astype(int), mu)))
    se = np.sqrt(np.diag(cov))
    return {'b': th.tolist(), 'se': se.tolist(), 'seQuasi': (se * np.sqrt(X2 / df)).tolist(), 'deviance': dev, 'pearson': X2, 'df': df, 'logLik': ll,
            'devianceP': float(stats.chi2.sf(dev, df)), 'pearsonP': float(stats.chi2.sf(X2, df))}
R['po'] = {k: poisson(D[k]) for k in ['poA', 'poB', 'poC']}
d = D['poB']; xt = np.array(d['x'], float)
g = sm.GLM(np.array(d['y'], float), sm.add_constant(xt), family=sm.families.Poisson(), offset=np.log(np.array(d['exposure'], float))).fit(tol=1e-14)
R['po']['poB_glm'] = {'a': float(np.exp(g.params[0])), 'k': float(g.params[1]), 'seA': float(np.exp(g.params[0]) * g.bse[0]), 'seK': float(g.bse[1]), 'deviance': float(g.deviance)}

# ---------------------------------------------------------------- 10.11
def robust(d, q=0.01):
    f, K = MODELS[d['form']]; x = np.array(d['x'], float); y = np.array(d['y'], float); n = len(y)
    starts = {'LL4': [-1, float(np.min(y)), float(np.max(y)), float(np.median(x))], 'EXP3': [float(y[0] - y[-1]), -0.3, float(y[-1])], 'LINE': [float(y[0]), 0.0]}[d['form']]
    if d['form'] == 'LINE':   # centred x for the least-squares start and the fits (years far from 0)
        xm = x.mean(); fl = lambda xx, a, b: a + b * (xx - xm)
        th, _ = optimize.curve_fit(fl, x, y, p0=[float(y.mean()), 0.0]); fit_f = fl
    else:
        th, _ = optimize.curve_fit(f, x, y, p0=starts, maxfev=100000); fit_f = f
    rsdr = lambda r: float(np.percentile(np.abs(r), 68.27)) * n / (n - K)
    sc = rsdr(y - fit_f(x, *th))
    for _ in range(200):
        th = optimize.least_squares(lambda t_: y - fit_f(x, *t_), th, loss='cauchy', f_scale=sc, xtol=1e-15, ftol=1e-15, gtol=1e-15, max_nfev=100000).x
        sn = rsdr(y - fit_f(x, *th))
        if abs(sn - sc) <= 1e-13 * sc: sc = sn; break
        sc = sn
    if d['form'] == 'LINE':
        # least_squares stops short on a line far from x = 0 with a large mean (the gradient at its answer is 10 times that
        # at the engine's; first run of this file, 9 Dec 2026): redone by exact reweighted least squares in centred x, from
        # the least-squares line, as the documented scheme: with RSDR fixed, the closed-form weighted fit with
        # w = 1 / (1 + (r / RSDR)^2) repeated to its fixed point (the Lorentzian optimum); then RSDR from those residuals;
        # the two repeated until RSDR is stable. (Updating RSDR inside every reweighting step has the same joint fixed point;
        # the nested order is the documented scheme.)
        u = x - xm; th = np.array([y.mean(), np.sum(u * y) / np.sum(u * u)]); sc = rsdr(y - fit_f(x, *th))
        for _ in range(500):
            for _ in range(100000):
                r = y - fit_f(x, *th); w = 1 / (1 + (r / sc) ** 2)
                uw = np.sum(w * u) / np.sum(w); yw = np.sum(w * y) / np.sum(w)
                b = np.sum(w * (u - uw) * (y - yw)) / np.sum(w * (u - uw) ** 2); a0 = yw - b * uw
                new = np.array([a0, b]); stop = np.all(np.abs(new - th) <= 1e-15 * (np.abs(new) + 1)); th = new
                if stop: break
            sn = rsdr(y - fit_f(x, *th))
            if abs(sn - sc) <= 1e-14 * sc: sc = sn; break
            sc = sn
    r = y - fit_f(x, *th); a = np.abs(r); df = n - K
    pv = 2 * stats.t.sf(a / sc, df)
    order = np.argsort(a, kind='stable'); flag = np.zeros(n, bool)
    for i in range(max(1, int(np.floor(0.7 * n))), n + 1):
        k = order[i - 1]
        if pv[k] < q * (n - (i - 1)) / n: flag = a >= a[k]; break
    keep = ~flag
    b2, cov2 = optimize.curve_fit(fit_f, x[keep], y[keep], p0=th, method='lm', xtol=1e-15, ftol=1e-15, gtol=1e-15, maxfev=100000)
    se2 = np.sqrt(np.diag(cov2))
    if d['form'] == 'LINE':   # back to a + b x; the refit by closed-form OLS (curve_fit was imprecise here, 1.4e-7 in the slope)
        th = np.array([th[0] - th[1] * xm, th[1]])
        xk, yk = x[keep], y[keep]; uk = xk - xk.mean(); bk = np.sum(uk * (yk - yk.mean())) / np.sum(uk * uk); ak = yk.mean() - bk * xk.mean()
        s2 = np.sum((yk - ak - bk * xk) ** 2) / (len(yk) - 2); seb = np.sqrt(s2 / np.sum(uk * uk)); sea = np.sqrt(s2 * (1 / len(yk) + xk.mean() ** 2 / np.sum(uk * uk)))
        b2 = np.array([ak, bk]); se2 = np.array([sea, seb])
    if d['form'] == 'LL4':
        if th[1] > th[2]: th = np.array([-th[0], th[2], th[1], th[3]])
        if b2[1] > b2[2]: b2 = np.array([-b2[0], b2[2], b2[1], b2[3]]); se2 = se2[[0, 2, 1, 3]]
    return {'b': th.tolist(), 'rsdr': sc, 'flagged': (np.nonzero(flag)[0] + 1).tolist(), 'p': pv.tolist(), 'clean': b2.tolist(), 'cleanSe': se2.tolist()}
R['ro'] = {k: robust(D[k]) for k in ['roA', 'roB', 'roC']}

json.dump(R, open(OUT, 'w'), indent=0)
print('written', OUT)
