# Statistics batch 11 (8 Dec 2026): references for sb11.test.mjs. Independent of the JavaScript: statsmodels 0.15.0,
# scikit-learn 1.9.1, linearmodels 7.1, NumPy and SciPy 1.18.1. Run: python make_refs_sb11.py > refs-sb11.json
import json, sys, warnings
import numpy as np
warnings.filterwarnings('ignore')
out = {}
L = lambda a: [float(v) for v in np.ravel(a)]


def clogit():
    from statsmodels.discrete.conditional_models import ConditionalLogit
    from statsmodels.duration.hazard_regression import PHReg
    rng = np.random.default_rng(810)
    sizes = [(4, 1)] * 25 + [(5, 2)] * 8 + [(5, 4)] * 3 + [(6, 3)] * 4
    g, y, x1, x2 = [], [], [], []
    for s, (n, m) in enumerate(sizes):
        a = rng.normal(size=n); b = rng.binomial(1, 0.4, size=n).astype(float)
        eta = 0.8 * a - 0.6 * b
        idx = list(range(n)); cases = []
        for _ in range(m):   # m cases drawn with probability proportional to exp(eta), one at a time
            w = np.exp(eta[idx]); k = rng.choice(len(idx), p=w / w.sum()); cases.append(idx.pop(k))
        for i in range(n):
            g.append(s); y.append(1.0 if i in cases else 0.0); x1.append(round(float(a[i]), 4)); x2.append(float(b[i]))
    for i in range(3):   # one set with no case: no information
        g.append(99); y.append(0.0); x1.append(0.1 * i); x2.append(1.0)
    X = np.column_stack([x1, x2])
    r = ConditionalLogit(np.array(y), X, groups=np.array(g)).fit(method='newton', maxiter=200, disp=0)
    ph = PHReg(np.ones(len(y)), X, status=np.array(y), strata=np.array(g), ties='breslow').fit(gtol=1e-12)
    return {'strata': g, 'y': y, 'x1': x1, 'x2': x2, 'coef': L(r.params), 'se': L(r.bse), 'llf': float(r.llf),
            'breslowCoef': L(ph.params), 'breslowSe': L(ph.bse), 'breslowLlf': float(ph.llf)}


def zeroinfl():
    import statsmodels.api as sm
    from statsmodels.discrete.count_model import ZeroInflatedPoisson, ZeroInflatedNegativeBinomialP
    from statsmodels.discrete.truncated_model import TruncatedLFPoisson
    rng = np.random.default_rng(815)
    n = 400
    x1 = np.round(rng.normal(size=n), 3); x2 = rng.binomial(1, 0.5, size=n).astype(float); z1 = np.round(rng.normal(size=n), 3)
    pi = 1 / (1 + np.exp(-(-0.7 + 0.9 * z1))); mu = np.exp(0.6 + 0.5 * x1 - 0.4 * x2)
    ynb = rng.negative_binomial(1 / 0.5, 1 / (1 + 0.5 * mu))   # NB2, alpha 0.5
    ypo = rng.poisson(mu)
    zero = rng.uniform(size=n) < pi
    yzinb = np.where(zero, 0, ynb).astype(float); yzip = np.where(zero, 0, ypo).astype(float)
    Xc = sm.add_constant(np.column_stack([x1, x2])); Xz = sm.add_constant(z1)

    def tight(model, start=None):
        r = model.fit(start_params=start, method='bfgs', maxiter=20000, gtol=1e-10, disp=0)
        r = model.fit(start_params=r.params, method='newton', maxiter=200, tol=1e-14, disp=0)
        assert r.mle_retvals['converged']
        return r
    zp = tight(ZeroInflatedPoisson(yzip, Xc, exog_infl=Xz, inflation='logit'))
    zn = tight(ZeroInflatedNegativeBinomialP(yzinb, Xc, exog_infl=Xz, inflation='logit', p=2))
    # hurdle: Logit of (y > 0) on the zero covariates, zero-truncated Poisson of the positive counts
    h = (yzip > 0).astype(float)
    lg = sm.Logit(h, Xz).fit(method='newton', maxiter=100, tol=1e-14, disp=0)
    tp = TruncatedLFPoisson(yzip[h == 1], Xc[h == 1], truncation=0)
    tr = tp.fit(method='newton', maxiter=200, tol=1e-14, disp=0)
    # standard errors from the observed information: the numerical Hessian (approx_hess3) of statsmodels' own log-likelihood.
    # statsmodels' analytic hessian() for the zero-inflated models (0.15.0) does not equal it (zip intercept of the zero part:
    # 0.191 against 0.218), so its bse is not used.
    from statsmodels.tools.numdiff import approx_hess3
    obs = lambda m, r: L(np.sqrt(np.diag(np.linalg.inv(-approx_hess3(np.asarray(r.params), m.loglike)))))
    zpm = ZeroInflatedPoisson(yzip, Xc, exog_infl=Xz, inflation='logit'); znm = ZeroInflatedNegativeBinomialP(yzinb, Xc, exog_infl=Xz, inflation='logit', p=2)
    return {'x1': L(x1), 'x2': L(x2), 'z1': L(z1), 'yzip': L(yzip), 'yzinb': L(yzinb),
            # statsmodels order: inflation (const, z1), count (const, x1, x2), alpha
            'zip': {'params': L(zp.params), 'bse': obs(zpm, zp), 'statsmodelsBse': L(zp.bse), 'llf': float(zp.llf)},
            'zinb': {'params': L(zn.params), 'bse': obs(znm, zn), 'statsmodelsBse': L(zn.bse), 'llf': float(zn.llf)},
            'hurdle': {'zero': L(lg.params), 'zeroSe': L(lg.bse), 'count': L(tr.params), 'countSe': L(tr.bse), 'llf': float(lg.llf + tr.llf)}}


def shrink_data():
    rng = np.random.default_rng(817)
    n, p = 120, 8
    F = rng.normal(size=(n, 3))
    X = F @ rng.normal(size=(3, p)) + 0.5 * rng.normal(size=(n, p))
    X = X * np.array([1, 10, 0.1, 1, 100, 1, 2, 5]) + np.array([0, 50, 0, 3, 1000, 0, -4, 0])
    X = np.round(X, 4)
    y = np.round(1.5 * X[:, 0] - 0.05 * X[:, 1] + 8 * X[:, 2] + 0.01 * X[:, 4] + rng.normal(size=n), 4)
    folds = rng.permutation(np.arange(n) % 5) + 1
    return X, y, folds


def cv_summary(sse, sizes):   # glmnet's cvm and cvsd, written out from its description
    sse = np.array(sse); sizes = np.array(sizes, float); N = sizes.sum()
    cvm = sse.sum(0) / N
    cvsd = np.sqrt((sizes[:, None] * (sse / sizes[:, None] - cvm) ** 2).sum(0) / N / (len(sizes) - 1))
    return cvm, cvsd


def penal():
    from sklearn.linear_model import ElasticNet, Lasso, Ridge
    from sklearn.preprocessing import StandardScaler
    X, y, folds = shrink_data(); n, p = X.shape

    def fit(Xt, yt, lam, a):
        sc = StandardScaler().fit(Xt); Z = sc.transform(Xt); m = len(yt)
        if a == 0: mod = Ridge(alpha=m * lam, tol=1e-14, solver='cholesky')
        elif a == 1: mod = Lasso(alpha=lam, tol=1e-14, max_iter=10 ** 7)
        else: mod = ElasticNet(alpha=lam, l1_ratio=a, tol=1e-14, max_iter=10 ** 7)
        mod.fit(Z, yt)
        coef = mod.coef_ / sc.scale_
        return float(mod.intercept_ - coef @ sc.mean_), coef
    out = {'X': [L(c) for c in X.T], 'y': L(y), 'folds': [int(v) for v in folds], 'cases': []}
    for a in (1.0, 0.5, 0.0):
        Z = StandardScaler().fit_transform(X)
        lmax = np.max(np.abs(Z.T @ (y - y.mean()))) / n / max(a, 0.001)
        lams = np.exp(np.linspace(np.log(lmax), np.log(lmax * 1e-3), 20))
        path = [fit(X, y, l, a) for l in lams]
        sse, sizes = [], []
        for k in range(1, 6):
            tr, te = folds != k, folds == k
            e = []
            for l in lams:
                b0, b = fit(X[tr], y[tr], l, a); e.append(float(((y[te] - b0 - X[te] @ b) ** 2).sum()))
            sse.append(e); sizes.append(int(te.sum()))
        cvm, cvsd = cv_summary(sse, sizes)
        iMin = int(np.argmin(cvm)); i1 = int(np.nonzero(cvm <= cvm[iMin] + cvsd[iMin])[0][0])
        out['cases'].append({'alpha': a, 'lambdas': L(lams), 'intercepts': [b0 for b0, _ in path], 'coefs': [L(b) for _, b in path],
                             'cvm': L(cvm), 'cvsd': L(cvsd), 'lambdaMin': float(lams[iMin]), 'lambda1se': float(lams[i1])})
    return out


def pcr():
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    from sklearn.decomposition import PCA
    from sklearn.linear_model import LinearRegression
    X, y, folds = shrink_data(); n, p = X.shape

    def fit(Xt, yt, k):
        pipe = make_pipeline(StandardScaler(), PCA(n_components=k, svd_solver='full'), LinearRegression()).fit(Xt, yt)
        sc, pca, lr = pipe.steps[0][1], pipe.steps[1][1], pipe.steps[2][1]
        coef = (lr.coef_ @ pca.components_) / sc.scale_
        return float(pipe.predict(np.zeros((1, p)))[0]), coef, pipe
    fits = {}
    for k in (1, 3, 5, 8):
        b0, b, pipe = fit(X, y, k)
        fits[k] = {'intercept': b0, 'coefs': L(b), 'r2': float(pipe.score(X, y)), 'varExplained': L(PCA(svd_solver='full').fit(StandardScaler().fit_transform(X)).explained_variance_ratio_)}
    sse, sizes = [], []
    for f in range(1, 6):
        tr, te = folds != f, folds == f
        sse.append([float(((y[te] - fit(X[tr], y[tr], k)[2].predict(X[te])) ** 2).sum()) for k in range(1, p + 1)]); sizes.append(int(te.sum()))
    cvm, cvsd = cv_summary(sse, sizes)
    return {'fits': fits, 'cvm': L(cvm), 'cvsd': L(cvsd), 'kBest': int(np.argmin(cvm)) + 1}


def iv():
    import statsmodels.api as sm
    from linearmodels.iv import IV2SLS
    rng = np.random.default_rng(97)
    n = 300
    z1, z2, z3 = rng.normal(size=(3, n)); w = rng.normal(size=n); u = rng.normal(size=n)
    d1 = 0.8 * z1 + 0.5 * z2 + 0.3 * w + u + rng.normal(size=n)
    d2 = 0.6 * z3 - 0.4 * z1 + 0.5 * rng.normal(size=n)
    y = 1 + 2 * d1 - 1 * d2 + 0.5 * w + u * (1 + 0.5 * np.abs(z1)) + rng.normal(size=n)
    r = lambda a: np.round(a, 4)
    z1, z2, z3, w, d1, d2, y = map(r, (z1, z2, z3, w, d1, d2, y))
    exog = sm.add_constant(w); endog = np.column_stack([d1, d2]); inst = np.column_stack([z1, z2, z3])
    cl = IV2SLS(y, exog, endog, inst).fit(cov_type='unadjusted', debiased=True)
    rb = IV2SLS(y, exog, endog, inst).fit(cov_type='robust', debiased=True)
    Z = np.column_stack([exog, inst])
    fs = []
    for d in (d1, d2):   # partial F of the excluded instruments, classical, by statsmodels OLS
        full = sm.OLS(d, Z).fit(); restr = sm.OLS(d, exog).fit()
        F, p, df = full.compare_f_test(restr)
        fs.append({'F': float(F), 'p': float(p), 'r2': float(full.rsquared)})
    return {'y': L(y), 'w': L(w), 'd1': L(d1), 'd2': L(d2), 'z1': L(z1), 'z2': L(z2), 'z3': L(z3),
            'coef': L(cl.params), 'se': L(cl.std_errors), 'p': L(cl.pvalues), 'seRobust': L(rb.std_errors),
            'sargan': float(cl.sargan.stat), 'sarganP': float(cl.sargan.pval), 'firstStage': fs}


def rdd():
    import statsmodels.api as sm
    rng = np.random.default_rng(96)
    n = 500
    x = np.round(rng.uniform(-2, 2, size=n), 4)
    y = np.round(0.5 + 0.8 * x + 0.3 * x ** 2 + 1.2 * (x >= 0.25) + rng.normal(scale=0.5 + 0.3 * (x > 0.25), size=n), 4)
    c, h = 0.25, 0.9
    out = {'x': L(x), 'y': L(y), 'cutoff': c, 'bandwidth': h}
    sides = {}
    for name, m in (('left', (x < c) & (np.abs(x - c) < h)), ('right', (x >= c) & (np.abs(x - c) < h))):
        d = x[m] - c; wts = 1 - np.abs(d) / h; X = sm.add_constant(d)
        rob = sm.WLS(y[m], X, weights=wts).fit(cov_type='HC1'); con = sm.WLS(y[m], X, weights=wts).fit()
        sides[name] = {'n': int(m.sum()), 'b': L(rob.params), 'varR': float(rob.cov_params()[0, 0]), 'varC': float(con.cov_params()[0, 0])}
    out['sides'] = sides
    out['estimate'] = sides['right']['b'][0] - sides['left']['b'][0]
    out['se'] = float(np.sqrt(sides['right']['varR'] + sides['left']['varR'])); out['seC'] = float(np.sqrt(sides['right']['varC'] + sides['left']['varC']))
    return out


def predperf():
    import statsmodels.api as sm
    from sklearn.metrics import roc_auc_score, brier_score_loss
    rng = np.random.default_rng(1315)
    n = 400
    lp = rng.normal(-0.5, 1.2, size=n)
    p = np.round(1 / (1 + np.exp(-lp)), 3)   # rounded: ties among the risks
    y = rng.binomial(1, 1 / (1 + np.exp(-(0.3 + 0.7 * lp)))).astype(float)
    auc = roc_auc_score(y, p)
    # DeLong's variance written pairwise (O(n^2)), from the definition
    cs, ct = p[y == 1], p[y == 0]
    psi = (cs[:, None] > ct[None, :]) + 0.5 * (cs[:, None] == ct[None, :])
    v10, v01 = psi.mean(1), psi.mean(0)
    se = float(np.sqrt(v10.var(ddof=1) / len(cs) + v01.var(ddof=1) / len(ct)))
    lg = np.log(p / (1 - p))
    citl = sm.GLM(y, np.ones((n, 1)), family=sm.families.Binomial(), offset=lg).fit(tol=1e-14)
    slope = sm.GLM(y, sm.add_constant(lg), family=sm.families.Binomial()).fit(tol=1e-14)
    return {'y': L(y), 'p': L(p), 'auc': float(auc), 'aucSe': se, 'brier': float(brier_score_loss(y, p)),
            'citl': float(citl.params[0]), 'citlSe': float(citl.bse[0]), 'slope': float(slope.params[1]), 'slopeSe': float(slope.bse[1]),
            'oe': float(y.sum() / p.sum())}


SECTIONS = {'clogit': clogit, 'zeroinfl': zeroinfl, 'penal': penal, 'pcr': pcr, 'iv': iv, 'rdd': rdd, 'predperf': predperf}

if __name__ == '__main__':
    for k, f in SECTIONS.items():
        out[k] = f()
    json.dump(out, sys.stdout, indent=0)
