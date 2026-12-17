# Reference values for statistics batch 6 (8 Dec 2026): log-linear models (8.26), LOWESS and natural cubic regression
# splines (8.22), mediation (8.23), quantile regression (8.16), beta regression (8.14).
# Independent of Tally's code: NumPy, SciPy, pandas and statsmodels. Run: python make_refs_sb6.py (writes refs-sb6.json).
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os, sys
import numpy as np, scipy, pandas as pd, statsmodels
import statsmodels.api as sm, statsmodels.formula.api as smf
from scipy import stats

rng = np.random.default_rng(61208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'pandas': pd.__version__, 'statsmodels': statsmodels.__version__}}

# 8.26 log-linear models: statsmodels GLM Poisson on the long table, terms by formula
def loglin(table, names, gens, compare=None):
    t = np.asarray(table, float); idx = np.indices(t.shape).reshape(t.ndim, -1).T
    d = pd.DataFrame({'f_' + n: ['L%d' % i for i in idx[:, k]] for k, n in enumerate(names)}); d['y'] = t.reshape(-1)
    def fit(g):
        rhs = ' + '.join(' * '.join('C(f_%s)' % v for v in gg.split(':')) for gg in g)
        f = smf.glm('y ~ ' + rhs, d, family=sm.families.Poisson()).fit(tol=1e-13, maxiter=200)
        return {'g2': f.deviance, 'x2': f.pearson_chi2, 'df': int(round(f.df_resid)), 'p': stats.chi2.sf(f.deviance, f.df_resid),
                'pX2': stats.chi2.sf(f.pearson_chi2, f.df_resid), 'llf': f.llf, 'aic': f.aic, 'fitted': f.fittedvalues.tolist(), 'k': int(round(f.df_model)) + 1}
    r = {'table': t.tolist(), 'names': names, 'model': gens, 'fit': fit(gens)}
    if compare:
        c = fit(compare); r['compare'] = compare; r['cfit'] = c
        small, big = (r['fit'], c) if r['fit']['k'] < c['k'] else (c, r['fit'])
        r['lr'] = {'g2': small['g2'] - big['g2'], 'df': big['k'] - small['k'], 'p': stats.chi2.sf(small['g2'] - big['g2'], big['k'] - small['k'])}
    return r
t3 = rng.poisson(lam=np.array([[[20, 8, 5], [9, 14, 6]], [[4, 16, 9], [7, 6, 12]], [[11, 5, 7], [13, 3, 10]]]))
t4 = rng.poisson(lam=12, size=(2, 3, 2, 2)) + np.arange(24).reshape(2, 3, 2, 2) % 5
out['loglin'] = [loglin([[25, 10], [8, 30]], ['A', 'B'], ['A', 'B']),
                 loglin(t3.tolist(), ['X', 'Y', 'Z'], ['X:Y', 'Z'], ['X:Y', 'X:Z', 'Y:Z']),
                 loglin(t4.tolist(), ['A', 'B', 'C', 'D'], ['A:B:C', 'D'], ['A:B', 'C', 'D'])]
# with an empty cell (not a zero margin)
t5 = t3.copy(); t5[0, 1, 2] = 0
out['loglin'].append(loglin(t5.tolist(), ['X', 'Y', 'Z'], ['X:Y', 'X:Z', 'Y:Z']))

# 8.22 LOWESS: statsmodels.nonparametric.lowess (delta 0, returned in x order); natural cubic regression spline: the cardinal
# natural-spline basis of scipy.interpolate.CubicSpline (bc_type natural) at the knots, fitted by numpy.linalg.lstsq
from statsmodels.nonparametric.smoothers_lowess import lowess as sm_lowess
from scipy.interpolate import CubicSpline
def lw(x, y, frac, it):
    r = sm_lowess(y, x, frac=frac, it=it, delta=0.0, return_sorted=True)
    return {'x': list(map(float, x)), 'y': list(map(float, y)), 'frac': frac, 'it': it, 'sx': r[:, 0].tolist(), 'sy': r[:, 1].tolist()}
x1 = np.round(rng.uniform(0, 10, 60), 3); y1 = np.round(np.sin(x1) + rng.normal(0, 0.3, 60), 3); y1[[5, 17]] += 4   # two outliers
x2 = np.round(rng.uniform(1, 5, 40), 1); y2 = np.round(2 + x2 ** 1.5 + rng.normal(0, 0.5, 40), 2)   # tied x
out['lowess'] = [lw(x1, y1, 2 / 3, 3), lw(x1, y1, 0.3, 0), lw(x1, y1, 0.25, 2), lw(x2, y2, 0.5, 3)]
def ns(x, y, K=None, knots=None):
    if knots is None: knots = np.quantile(x, np.linspace(0, 1, K))
    knots = np.asarray(knots, float)
    B = CubicSpline(knots, np.eye(len(knots)), bc_type='natural')(x)
    c, *_ = np.linalg.lstsq(B, y, rcond=None); f = B @ c
    g = np.linspace(x.min(), x.max(), 101)
    return {'x': x.tolist(), 'y': y.tolist(), 'K': None if K is None else K, 'knots': knots.tolist(), 'fitted': f.tolist(), 'rss': float(((y - f) ** 2).sum()),
            'grid': (CubicSpline(knots, np.eye(len(knots)), bc_type='natural')(g) @ c).tolist()}
out['spline'] = [ns(x1, y1, K=4), ns(x1, y1, K=7), ns(x2, y2, knots=[1, 2, 3, 4, 5])]

# 8.23 mediation: statsmodels OLS for the paths; bootstrap a b from resample indices drawn here (exact check of the engine's
# refit), and a NumPy percentile bootstrap (B 20000) for the distribution check of the seeded engine
def med(n, cov):
    x = np.round(rng.normal(0, 1, n), 3); C = np.round(rng.normal(0, 1, (n, cov)), 3)
    m = np.round(0.5 * x + (C @ np.linspace(0.3, -0.2, cov) if cov else 0) + rng.normal(0, 1, n), 3)
    y = np.round(0.4 * m + 0.2 * x + (C @ np.linspace(-0.1, 0.25, cov) if cov else 0) + rng.normal(0, 1, n), 3)
    Xa = sm.add_constant(np.column_stack([x, C])); Xb = sm.add_constant(np.column_stack([x, m, C]))
    fa, fb, fc = sm.OLS(m, Xa).fit(), sm.OLS(y, Xb).fit(), sm.OLS(y, Xa).fit()
    def ab(idx):
        ca = np.linalg.lstsq(Xa[idx], m[idx], rcond=None)[0]; cb = np.linalg.lstsq(Xb[idx], y[idx], rcond=None)[0]; return ca[1] * cb[2]
    idx = rng.integers(0, n, (300, n)); boot = [ab(i) for i in idx]
    big = np.array([ab(i) for i in rng.integers(0, n, (20000, n))])
    a, b, sa, sb = fa.params[1], fb.params[2], fa.bse[1], fb.bse[2]
    return {'x': x.tolist(), 'm': m.tolist(), 'y': y.tolist(), 'cov': C.T.tolist(), 'a': a, 'sa': sa, 'pa': fa.pvalues[1], 'b': b, 'sb': sb, 'pb': fb.pvalues[2],
            'direct': fb.params[1], 'sdirect': fb.bse[1], 'total': fc.params[1], 'stotal': fc.bse[1],
            'sobelSe': math.sqrt(b * b * sa * sa + a * a * sb * sb), 'indices': idx.tolist(), 'boot': boot,
            'ci': np.percentile(big, [2.5, 97.5]).tolist(), 'bootSe': float(big.std(ddof=1))}
out['mediation'] = [med(80, 0), med(60, 2)]

# 8.16 quantile regression: the linear programme min tau 1'u + (1 - tau) 1'v, X b + u - v = y, u, v >= 0, by SciPy linprog
# (HiGHS); the Powell kernel sandwich written here from Koenker (2005) and R quantreg's documented 'ker' rule; statsmodels QuantReg
from scipy.optimize import linprog
from statsmodels.regression.quantile_regression import QuantReg
def qr(X, y, tau):
    n, p = X.shape
    c = np.concatenate([np.zeros(p), np.full(n, tau), np.full(n, 1 - tau)])
    A = np.hstack([X, np.eye(n), -np.eye(n)])
    res = linprog(c, A_eq=A, b_eq=y, bounds=[(None, None)] * p + [(0, None)] * (2 * n), method='highs',
                  options={'primal_feasibility_tolerance': 1e-10, 'dual_feasibility_tolerance': 1e-10})
    b = res.x[:p]; e = y - X @ b
    z = stats.norm.ppf; x0 = z(tau)
    h = n ** (-1 / 3) * z(0.975) ** (2 / 3) * ((1.5 * stats.norm.pdf(x0) ** 2) / (2 * x0 ** 2 + 1)) ** (1 / 3)
    while tau - h <= 0 or tau + h >= 1: h /= 2
    hh = (z(tau + h) - z(tau - h)) * min(np.std(e, ddof=1), (np.quantile(e, 0.75) - np.quantile(e, 0.25)) / 1.34)
    f = stats.norm.pdf(e / hh) / hh
    Ji = np.linalg.inv((X * f[:, None]).T @ X); V = tau * (1 - tau) * Ji @ (X.T @ X) @ Ji
    se = np.sqrt(np.diag(V)); t = b / se; df = n - p
    sm_b = QuantReg(y, X).fit(q=tau, max_iter=20000, p_tol=1e-12).params
    return {'X': X[:, 1:].T.tolist(), 'y': y.tolist(), 'tau': tau, 'beta': b.tolist(), 'objective': float(res.fun), 'se': se.tolist(),
            'p': (2 * stats.t.sf(np.abs(t), df)).tolist(), 'ci': [(b - stats.t.ppf(0.975, df) * se).tolist(), (b + stats.t.ppf(0.975, df) * se).tolist()],
            'smBeta': sm_b.tolist(), 'bandwidth': hh}
n = 120; xa = np.round(rng.uniform(0, 10, n), 2); xb = np.round(rng.normal(0, 1, n), 2)
yq = np.round(1 + 0.5 * xa - 0.8 * xb + (0.3 + 0.15 * xa) * rng.standard_t(4, n), 3)
X1 = np.column_stack([np.ones(n), xa, xb]); X0 = np.column_stack([np.ones(n), xa])
out['quantreg'] = [qr(X1, yq, 0.5), qr(X1, yq, 0.1), qr(X0, yq, 0.75), qr(X1, yq, 0.9)]

# heavily tied data (degenerate vertices; the solution may not be unique: the objective is compared then)
xt = rng.integers(0, 4, (80, 2)).astype(float); yt = np.round(xt.sum(1) + rng.uniform(0, 2, 80))
Xt = np.column_stack([np.ones(80), xt])
out['quantregTies'] = [qr(Xt, yt, 0.5), qr(Xt, yt, 0.3)]

# 8.14 beta regression: statsmodels BetaModel (logit mean, log precision, Newton to a tight tolerance); the expected information
# of Ferrari and Cribari-Neto (2004) written here with scipy.special.polygamma at statsmodels' estimate
from statsmodels.othermod.betareg import BetaModel
from scipy.special import polygamma, digamma as dg
def br(X, y):
    m = BetaModel(y, X); f = m.fit(method='newton', maxiter=500, tol=1e-14, disp=0)
    f = m.fit(start_params=f.params, method='bfgs', maxiter=2000, gtol=1e-12, disp=0) if not np.all(np.isfinite(f.params)) else f
    b, phi = f.params[:-1], math.exp(f.params[-1]); eta = X @ b; mu = 1 / (1 + np.exp(-eta)); t = mu * (1 - mu)
    ta, tc = polygamma(1, mu * phi), polygamma(1, (1 - mu) * phi)
    w = phi * (ta + tc) * t ** 2; c = phi * (ta * mu - tc * (1 - mu)); d = ta * mu ** 2 + tc * (1 - mu) ** 2 - polygamma(1, phi)
    K = np.zeros((X.shape[1] + 1,) * 2); K[:-1, :-1] = phi * (X * w[:, None]).T @ X; K[:-1, -1] = K[-1, :-1] = X.T @ (t * c); K[-1, -1] = d.sum()
    V = np.linalg.inv(K); se = np.sqrt(np.diag(V))
    score = np.abs(m.score(f.params)).max()
    return {'X': X[:, 1:].T.tolist(), 'y': y.tolist(), 'beta': b.tolist(), 'phi': phi, 'llf': f.llf, 'se': se[:-1].tolist(), 'sePhi': se[-1], 'smBse': f.bse.tolist(), 'maxScore': float(score)}
n = 70; xb1 = np.round(rng.uniform(-1, 1, n), 3); xb2 = np.round(rng.normal(0, 1, n), 3)
mu = 1 / (1 + np.exp(-(0.3 + 0.8 * xb1 - 0.4 * xb2))); yb = np.clip(np.round(rng.beta(mu * 15, (1 - mu) * 15), 4), 1e-4, 1 - 1e-4)
out['betareg'] = [br(np.column_stack([np.ones(n), xb1, xb2]), yb), br(np.column_stack([np.ones(n), xb1]), yb)]

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb6.json'), 'w') as fh:
    json.dump(out, fh, indent=1)
