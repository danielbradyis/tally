# Reference for nbreg's theta-by-side test (NOTES.md, "nbreg: theta by side, step 4"), written from its definition with
# SciPy and statsmodels only (no Tally code): common-theta fit by statsmodels' discrete NegativeBinomial (joint ML, as
# MASS::glm.nb); each side's theta at its one-sided profile-likelihood lower limit at those means (2 x drop = 1);
# the model with a theta per observation fitted by maximising scipy.stats.nbinom.logpmf; LR / max(1, X2 / (n - p - K))
# on F(., n - p - K); profile limits where LR(b) / scale = t(0.975, n - p - K)^2 with theta and scale held.
# Run: python3 make_refs_nbreg_sides.py > refs-nbreg-sides.json   (SciPy 1.14.1, statsmodels 0.15.0, NumPy 2.2.6)
# MIT License, Copyright (c) 2026 Daniel Brady.
import json
import numpy as np
import scipy, statsmodels
from scipy import optimize, stats
import statsmodels.api as sm

def nbll(y, mu, th):
    return float(np.sum(stats.nbinom.logpmf(y, th, th / (th + mu))))

def fit_obs(y, X, off, th):
    def f(b):
        mu = np.exp(off + X @ b)
        return -nbll(y, mu, th)
    def g(b):
        mu = np.exp(off + X @ b)
        return -X.T @ ((y - mu) / (1 + mu / th))
    b0 = np.zeros(X.shape[1]); b0[0] = np.log((y.sum() + 0.5) / np.exp(off).sum())
    r = optimize.minimize(f, b0, jac=g, method='BFGS', options={'gtol': 1e-11, 'maxiter': 10000})
    b = r.x
    for _ in range(50):  # Newton polish on the exact information
        mu = np.exp(off + X @ b); w = mu / (1 + mu / th)
        step = np.linalg.solve(X.T @ (w[:, None] * X), X.T @ ((y - mu) / (1 + mu / th)))
        b = b + step
        if np.max(np.abs(step)) < 1e-13: break
    mu = np.exp(off + X @ b)
    return b, -f(b), float(np.sum((y - mu) ** 2 / (mu + mu * mu / th))), np.sqrt(np.diag(np.linalg.inv(X.T @ ((mu / (1 + mu / th))[:, None] * X))))

def theta_lower(y, mu):
    l = lambda t: nbll(y, mu, np.exp(t))
    r = optimize.minimize_scalar(lambda t: -l(t), bounds=(np.log(1e-6), np.log(1e8)), method='bounded', options={'xatol': 1e-12})
    top, tmax = -r.fun, r.x
    return float(np.exp(optimize.brentq(lambda t: 2 * (top - l(t)) - 1, np.log(1e-6), tmax, xtol=1e-14)))

def case(y, exposure, side, K, cov=None):
    y = np.array(y, float); off = np.log(np.array(exposure, float)); side = np.array(side); n = len(y)
    cols = [np.ones(n)] + [(side == k).astype(float) for k in range(1, K)] + ([np.array(cov, float)] if cov is not None else [])
    X = np.column_stack(cols); p = X.shape[1]
    m = sm.NegativeBinomial(y, X, offset=off).fit(disp=0, method='newton', maxiter=200, tol=1e-12)
    theta = 1 / m.params[-1]; assert theta >= 1, theta  # the cases are on the estimate route
    mu0 = np.exp(off + X @ m.params[:-1])
    thetas = [theta_lower(y[side == k], mu0[side == k]) for k in range(K)]
    th = np.array([thetas[k] for k in side])
    b, L, X2, se = fit_obs(y, X, off, th)
    dfK = n - p - K; sc = max(1.0, X2 / dfK); cut = stats.t.ppf(0.975, dfK) ** 2
    keep = [a for a in range(p) if a not in range(1, K)]
    _, L0, _, _ = fit_obs(y, X[:, keep], off, th)
    lr = max(0.0, 2 * (L - L0)); f = lr / (K - 1) / sc
    ratios = []
    for j in range(1, K):
        rest = [a for a in range(p) if a != j]
        lrb = lambda bb: 2 * (L - fit_obs(y, X[:, rest], off + bb * X[:, j], th)[1])
        F = lrb(0.0) / sc
        g = lambda bb: lrb(bb) / sc - cut
        lo = optimize.brentq(g, b[j] - 50 * se[j], b[j], xtol=1e-12); hi = optimize.brentq(g, b[j], b[j] + 50 * se[j], xtol=1e-12)
        ratios.append({'estimate': float(np.exp(b[j])), 'f': F, 'p': float(stats.f.sf(F, 1, dfK)), 'ci': [float(np.exp(lo)), float(np.exp(hi))]})
    return {'y': y.astype(int).tolist(), 'exposure': list(exposure), 'side': side.tolist(), **({'cov': list(cov)} if cov is not None else {}),
            'commonTheta': float(theta), 'thetas': thetas, 'scale': sc, 'referenceDf': dfK, 'lr': lr, 'f': f, 'p': float(stats.f.sf(f, K - 1, dfK)), 'ratios': ratios}

rng = np.random.default_rng(20261120)
def draw(ns, thetas, rate=3.0, rr=None, cov=False):
    y, e, s, x = [], [], [], []
    for k, (m, t) in enumerate(zip(ns, thetas)):
        for _ in range(m):
            ex = round(float(rng.uniform(0.5, 3)), 3); xv = round(float(rng.normal()), 3)
            mu = rate * ex * (rr[k] if rr else 1) * (np.exp(0.4 * xv) if cov else 1)
            y.append(int(rng.negative_binomial(t, t / (t + mu)))); e.append(ex); s.append(k); x.append(xv)
    return y, e, s, (x if cov else None)

out = {'versions': {'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'numpy': np.__version__}}
specs = {'two': ([6, 14], [0.8, 6], [1, 1.6], False), 'three': ([6, 8, 10], [1.5, 4, 8], [1, 1.5, 0.8], False), 'cov': ([8, 10], [2, 6], [1, 1.3], True)}
for key, (ns, ths, rr, cv) in specs.items():
    for attempt in range(200):
        y, e, s, x = draw(ns, ths, rr=rr, cov=cv)
        try:
            out[key] = case(y, e, s, len(ns), x); break
        except AssertionError:
            continue
print(json.dumps(out, indent=1))
