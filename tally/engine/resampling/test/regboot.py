# Independent reference for regboot.mjs (NumPy lstsq refits, statsmodels HC covariances; no shared code).
#   python3 regboot.py data          writes regboot-data.json (seeded heteroskedastic data, n 30)
#   python3 regboot.py ref draws.json  writes refs-regboot.json from the engine's raw draws (row numbers
#     for the residual scheme, weights v_i for the wild scheme; written by test/regboot-dump.mjs):
#     modified and centred residuals, transforms, every refit, classical and HC variances and the
#     intervals (Davison and Hinkley eq. 5.8 order statistics) are recomputed here.
#   Exact laws: for the first 10 rows, Var*(b*) of the Rademacher wild bootstrap over all 2^10 sign
#   vectors equals the statsmodels HC0 / HC2 / HC3 covariance (transform none / HC2 / HC3);
#   the residual bootstrap has Var*(b*) = mean(r_c^2) (X'X)^-1.
import json, sys, numpy as np, statsmodels.api as sm
from scipy.stats import norm
if sys.argv[1] == 'data':
    rng = np.random.default_rng(271); n = 30
    x = rng.uniform(0, 3, n); g = (np.arange(n) % 3 == 0).astype(float)
    y = 1 + 0.5 * x + 0.3 * g + rng.standard_normal(n) * (0.4 + 0.5 * x)
    json.dump({'x': [round(v, 4) for v in x], 'g': g.tolist(), 'y': [round(v, 4) for v in y]}, open('regboot-data.json', 'w')); sys.exit()
d = json.load(open('regboot-data.json')); draws = json.load(open(sys.argv[2]))
X = np.column_stack([np.ones(30), d['x'], d['g']]); y = np.array(d['y']); n, p = X.shape
fit = sm.OLS(y, X).fit(); b = fit.params; e = fit.resid; A = np.linalg.inv(X.T @ X); h = np.diag(X @ A @ X.T)
def oq(s, q):
    R = len(s); pos = (R + 1) * q; k = int(np.floor(pos))
    if abs(pos - round(pos)) < 1e-9 * pos: return s[int(round(pos)) - 1]
    zl, zu, zp = norm.ppf(k / (R + 1)), norm.ppf((k + 1) / (R + 1)), norm.ppf(q)
    return s[k - 1] + (zp - zl) / (zu - zl) * (s[k] - s[k - 1])
def hcv(f, typ): return np.diag(getattr(f, 'cov_' + typ))
import statsmodels
out = {'source': 'test/regboot.py, NumPy ' + np.__version__ + ', statsmodels ' + statsmodels.__version__, 'cases': []}
for c in draws:
    D = np.array(c['draws']); R = len(D)
    if c['scheme'] == 'residual':
        r = e / np.sqrt(1 - h); pool = r - r.mean(); E = pool[D]; v0 = fit.scale * np.diag(A)
    else:
        f = {'none': e, 'HC2': e / np.sqrt(1 - h), 'HC3': e / (1 - h)}[c['transform']]; E = D * f; v0 = hcv(fit, c['hc'])
    T = np.zeros((R, p)); V = np.zeros((R, p))
    for k in range(R):
        ys = X @ b + E[k]; fk = sm.OLS(ys, X).fit()
        T[k] = np.linalg.lstsq(X, ys, rcond=None)[0]
        V[k] = fk.scale * np.diag(A) if c['scheme'] == 'residual' else hcv(fk, c['hc'])
    res = []
    for j in range(p):
        s = np.sort(T[:, j]); z = np.sort((T[:, j] - b[j]) / np.sqrt(V[:, j])); se = np.sqrt(v0[j])
        lo, hi = oq(s, 0.025), oq(s, 0.975)
        res.append({'estimate': b[j], 'se': se, 'bootSe': T[:, j].std(ddof=1), 'percentile': [lo, hi], 'basic': [2 * b[j] - hi, 2 * b[j] - lo],
                    'studentised': [b[j] - se * oq(z, 0.975), b[j] - se * oq(z, 0.025)]})
    out['cases'].append({**{k: c[k] for k in c if k != 'draws'}, 'coefficients': res})
# exact laws on the first 10 rows (intercept and x)
X10 = X[:10, :2]; y10 = y[:10]; f10 = sm.OLS(y10, X10).fit(); A10 = np.linalg.inv(X10.T @ X10); h10 = np.diag(X10 @ A10 @ X10.T)
r10 = f10.resid / np.sqrt(1 - h10); pool10 = r10 - r10.mean()
out['exact'] = {'x': X10[:, 1].tolist(), 'y': y10.tolist(), 'HC0': f10.cov_HC0.tolist(), 'HC2': f10.cov_HC2.tolist(), 'HC3': f10.cov_HC3.tolist(),
                'residualVar': (np.mean(pool10 ** 2) * A10).tolist(), 'HC1t': (fit.params / np.sqrt(np.diag(fit.cov_HC1))).tolist()}
json.dump(out, open('refs-regboot.json', 'w'), indent=1, default=float)
print('ok', len(out['cases']))
