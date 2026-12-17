# Reference numbers for tally/engine/ordinal (numbers only; statsmodels and SciPy are BSD).
# Run: python3 test/make-refs.py   (statsmodels 0.15.0, SciPy 1.18.1, NumPy 2.5.3) -> test/refs.json
# Routes, all different from the engine's Newton: statsmodels OrderedModel and MNLogit for
# estimates and standard errors; for profile limits, the partial model and term tests, the
# log-likelihood written here in NumPy and maximised by SciPy BFGS (then polished), with brentq
# for the limits; Brant from statsmodels Logit fits; separation labels from SciPy linprog.
import json, itertools, numpy as np, scipy, statsmodels, statsmodels.api as sm
from scipy import optimize, stats, special
from statsmodels.miscmodels.ordinal_model import OrderedModel
from statsmodels.tools.numdiff import approx_fprime, approx_hess3

rng = np.random.default_rng(20261119)
cdf = {'logit': special.expit, 'probit': stats.norm.cdf}

def ll_cum(th, y, Xc, J, link, w=None):
    # Xc: list of J-1 matrices (one per cut) so that the slopes may differ by cut; th = [cuts, slopes...]
    a = th[:J - 1]; F = cdf[link]; n = len(y); cum = np.ones((n, J + 1)); cum[:, 0] = 0
    for j in range(J - 1): cum[:, j + 1] = F(a[j] - Xc[j] @ th[J - 1:])
    p = cum[np.arange(n), y + 1] - cum[np.arange(n), y]
    if np.any(p <= 0) or not np.all(np.isfinite(p)): return -1e12
    return float(np.sum((1 if w is None else w) * np.log(p)))

def maximise(f, x0, fixed=None):
    free = [i for i in range(len(x0)) if fixed is None or i != fixed]
    def neg(v): x = np.array(x0, float); x[free] = v; return -f(x)
    v = optimize.minimize(neg, np.array(x0, float)[free], method='BFGS', options={'gtol': 1e-9, 'maxiter': 5000}).x
    for _ in range(4):  # Newton polish on numerical derivatives
        g = approx_fprime(v, neg, centered=True); H = approx_hess3(v, neg)
        if not (np.all(np.isfinite(H)) and np.all(np.isfinite(g))): break
        try: step = np.linalg.solve(H, g)
        except np.linalg.LinAlgError: break
        if neg(v - step) <= neg(v): v = v - step
    x = np.array(x0, float); x[free] = v
    return x, f(x)

def profile(f, est, llmax, k, se, level=0.95):
    q = stats.norm.ppf(1 - (1 - level) / 2)
    def g(c): x0 = est.copy(); x0[k] = c; return np.sqrt(max(0.0, 2 * (llmax - maximise(f, x0, k)[1]))) - q
    out = []
    for s in (-1, 1):
        b = est[k] + s * q * se
        while g(b) < 0: b = est[k] + 2 * (b - est[k])
        out.append(optimize.brentq(g, est[k], b, xtol=1e-11, rtol=1e-12))
    x0 = est.copy(); x0[k] = 0
    lr = 2 * (llmax - maximise(f, x0, k)[1])
    return out, [lr, float(stats.chi2.sf(lr, 1))]

def dummies(g, levels): return np.column_stack([(np.array(g) == l).astype(float) for l in levels[1:]])

def brant(y, X, J):
    Xc = sm.add_constant(X); fits = [sm.Logit((y > j).astype(float), Xc).fit(disp=0, tol=1e-12, maxiter=200) for j in range(J - 1)]
    p = X.shape[1]; pis = [f.predict(Xc) for f in fits]; inv = [np.linalg.inv((Xc.T * (pi * (1 - pi))) @ Xc) for pi in pis]
    V = np.zeros(((J - 1) * p, (J - 1) * p))
    for j in range(J - 1):
        for l in range(j, J - 1):
            C = inv[j] if j == l else inv[j] @ ((Xc.T * (pis[l] - pis[j] * pis[l])) @ Xc) @ inv[l]
            V[j*p:(j+1)*p, l*p:(l+1)*p] = C[1:, 1:]; V[l*p:(l+1)*p, j*p:(j+1)*p] = C[1:, 1:].T
    beta = np.concatenate([f.params[1:] for f in fits])
    def wald(cs):
        D = np.zeros(((J - 2) * len(cs), (J - 1) * p)); r = 0
        for j in range(1, J - 1):
            for c in cs: D[r, c] = 1; D[r, j * p + c] = -1; r += 1
        d = D @ beta; st = float(d @ np.linalg.solve(D @ V @ D.T, d)); return [st, len(d), float(stats.chi2.sf(st, len(d)))]
    return wald, [f.params[1:].tolist() for f in fits]

cases = []
def ordinal_case(cid, y, x, g, sex, link, term_cols, terms):
    J = int(y.max()) + 1
    G, S = dummies(g, ['a', 'b', 'c']), dummies(sex, ['f', 'm'])
    X = np.column_stack([x, G, S, G * S]) if 'g:sex' in terms else np.column_stack([x, G, S])
    p = X.shape[1]
    r0 = OrderedModel(y, X, distr=link).fit(method='bfgs', disp=0, gtol=1e-10, maxiter=2000)
    cuts = np.cumsum(np.concatenate([[r0.params[p]], np.exp(r0.params[p + 1:])]))
    f = lambda th: ll_cum(th, y, [X] * (J - 1), J, link)
    est, llmax = maximise(f, np.concatenate([cuts, r0.params[:p]]))
    cov = np.linalg.inv(approx_hess3(est, lambda t: -f(t))); se = np.sqrt(np.diag(cov))
    prof = [profile(f, est, llmax, J - 1 + c, se[J - 1 + c]) for c in range(p)]
    # term tests: refit without the columns of each testable term
    tt = {}
    for name, cs in term_cols.items():
        keep = [c for c in range(p) if c not in cs]; Xs = X[:, keep]
        fs = lambda th: ll_cum(th, y, [Xs] * (J - 1), J, link)
        _, lls = maximise(fs, np.concatenate([est[:J - 1], est[J - 1:][keep]]))
        st = 2 * (llmax - lls); tt[name] = [st, len(cs), float(stats.chi2.sf(st, len(cs)))]
    # partial models: the named columns get one slope per cut
    def relaxed(cs):
        rest = [c for c in range(p) if c not in cs]
        Xc = []
        for j in range(J - 1):
            Z = np.zeros((len(y), len(cs) * (J - 1) + len(rest)))
            for a, c in enumerate(cs): Z[:, a * (J - 1) + j] = X[:, c]
            Z[:, len(cs) * (J - 1):] = X[:, rest]; Xc.append(Z)
        st0 = np.concatenate([est[:J - 1], np.repeat(est[J - 1:][cs], J - 1), est[J - 1:][rest]])
        thr, llr = maximise(lambda th: ll_cum(th, y, Xc, J, link), st0)
        zeta = np.column_stack([thr[j] - Xc[j] @ thr[J - 1:] for j in range(J - 1)])
        crossing = bool(np.any(np.diff(zeta, axis=1) <= 0))  # cumulative probabilities out of order at a data row
        st = 2 * (llr - llmax); df = len(cs) * (J - 2); return [st, df, float(stats.chi2.sf(st, df)), crossing]
    all_terms = {'x': [0], 'g': [1, 2], 'sex': [3]}
    if 'g:sex' in terms: all_terms['g:sex'] = [4, 5]
    e = dict(thresholds=est[:J - 1].tolist(), coefficients=est[J - 1:].tolist(), seThresholds=se[:J - 1].tolist(), se=se[J - 1:].tolist(),
             logLik=llmax, logLikStatsmodels=float(r0.llf), profile=[q[0] for q in prof], lr1=[q[1] for q in prof], termTests=tt,
             poLR=relaxed(list(range(p))), poLRterms={k: relaxed(v) for k, v in all_terms.items()})
    if link == 'logit':
        wald, slopes = brant(y, X, J)
        e.update(brant=wald(list(range(p))), brantTerms={k: wald(v) for k, v in all_terms.items()}, brantSlopes=slopes)
    cases.append(dict(id=cid, kind='cumulative', model=dict(response='y', terms=terms, link=link, factors=dict(g=['a', 'b', 'c'], sex=['f', 'm'])),
                      data=dict(y=y.tolist(), x=x.tolist(), g=list(g), sex=list(sex)), expect=e,
                      tol=dict(coef=1e-6, se=1e-5, logLik=1e-10, profile=1e-6, stat=1e-6)))

n = 160
x = np.round(rng.normal(size=n), 3); g = rng.choice(['a', 'b', 'c'], n); sex = rng.choice(['f', 'm'], n)
eta = 0.9 * x + 0.7 * (g == 'b') - 0.5 * (g == 'c') + 0.4 * (sex == 'm') + 0.9 * (g == 'c') * (sex == 'm')
lat = eta + rng.logistic(size=n); y = np.digitize(lat, [-1.0, 0.3, 1.6])
ordinal_case('po.logit.interaction', y, x, g, sex, 'logit', {'x': [0], 'g:sex': [4, 5]}, ['x', 'g', 'sex', 'g:sex'])
ordinal_case('po.probit.interaction', y, x, g, sex, 'probit', {'x': [0], 'g:sex': [4, 5]}, ['x', 'g', 'sex', 'g:sex'])
# proportional odds broken on purpose: the slope of x changes sign across the cuts
u = rng.uniform(size=n); c1 = special.expit(-0.8 - 1.2 * x); c2 = np.maximum(c1 + 0.02, special.expit(0.9 + 0.6 * x)); c2 = np.minimum(c2, 0.995)
y2 = (u > c1).astype(int) + (u > c2).astype(int)
ordinal_case('po.logit.broken', y2, x, g, sex, 'logit', {'x': [0], 'g': [1, 2], 'sex': [3]}, ['x', 'g', 'sex'])

# separation: small random datasets labelled by linear programming
def label(A):
    P_ = A.shape[1]; m = A.shape[0]
    # any direction: maximise sum t, A d >= t, 0 <= t <= 1, |d| <= 1
    c = np.concatenate([np.zeros(P_), -np.ones(m)]); Aub = np.hstack([-A, np.eye(m)])
    r = optimize.linprog(c, A_ub=Aub, b_ub=np.zeros(m), bounds=[(-1, 1)] * P_ + [(0, 1)] * m, method='highs')
    if -r.fun < 1e-7: return 'none'
    c = np.concatenate([np.zeros(P_), [-1]]); Aub = np.hstack([-A, np.ones((m, 1))])
    r = optimize.linprog(c, A_ub=Aub, b_ub=np.zeros(m), bounds=[(-1, 1)] * P_ + [(0, 1)], method='highs')
    return 'complete' if -r.fun > 1e-7 else 'quasi'
def rows_cum(y, X, J):
    out = []
    for yi, xi in zip(y, X):
        for j, s in ((yi, 1), (yi - 1, -1)):
            if 0 <= j <= J - 2: r = np.zeros(J - 1 + X.shape[1]); r[j] = s; r[J - 1:] = -s * xi; out.append(r)
    return np.array(out)
def rows_mn(y, X, J):
    q_ = X.shape[1] + 1; out = []
    for yi, xi in zip(y, X):
        xx = np.concatenate([[1], xi])
        for k in range(J):
            if k == yi: continue
            r = np.zeros((J - 1) * q_)
            if yi > 0: r[(yi - 1) * q_: yi * q_] += xx
            if k > 0: r[(k - 1) * q_: k * q_] -= xx
            out.append(r)
    return np.array(out)
# multinomial
G, S = dummies(g, ['a', 'b', 'c']), dummies(sex, ['f', 'm'])
Xm = np.column_stack([np.ones(n), x, G, S, G * S])
B = np.array([[0.2, 0.8, 0.5, -0.4, 0.3, 0.0, 0.6], [-0.3, -0.6, 0.2, 0.7, -0.5, 0.8, 0.0]])
P = np.column_stack([np.zeros(n), Xm @ B[0], Xm @ B[1]]); P = np.exp(P); P /= P.sum(1, keepdims=True)
names = np.array(['none', 'mild', 'severe']); separated = None
while True:  # the first draw is kept as a separated case; the reference case must have a finite estimate (checked by linear programming)
    ym = np.array([rng.choice(3, p=pr) for pr in P]); lab = label(rows_mn(ym, Xm[:, 1:], 3))
    if lab == 'none': break
    if separated is None: separated = dict(y=names[ym].tolist(), label=lab)
mn = sm.MNLogit(ym, Xm).fit(method='newton', disp=0, tol=1e-13, maxiter=200)
q = Xm.shape[1]
def ll_mn(th, X=Xm):
    eta = np.column_stack([np.zeros(n), X @ th[:X.shape[1]], X @ th[X.shape[1]:]]); return float(np.sum(eta[np.arange(n), ym] - special.logsumexp(eta, axis=1)))
estm = mn.params.T.ravel() if hasattr(mn.params, 'T') else None
estm = np.asarray(mn.params).T.ravel(); sem = np.asarray(mn.bse).T.ravel()
pick = [1, 3, 6, q + 1, q + 4]
profm = {str(k): profile(ll_mn, estm, float(mn.llf), k, sem[k]) for k in pick}
keep = [0, 1, 2, 3, 4]; _, ll_noint = maximise(lambda th: ll_mn(th, Xm[:, keep]), np.concatenate([estm[:q][keep], estm[q:][keep]]))
keepx = [0, 2, 3, 4, 5, 6]; _, ll_nox = maximise(lambda th: ll_mn(th, Xm[:, keepx]), np.concatenate([estm[:q][keepx], estm[q:][keepx]]))
# the same model with 'severe' as the reference: coefficients are differences (exact identity)
cases.append(dict(id='mn.logit.interaction', kind='multinomial',
    model=dict(response='y', terms=['x', 'g', 'sex', 'g:sex'], levels=['none', 'mild', 'severe'], reference='none', factors=dict(g=['a', 'b', 'c'], sex=['f', 'm'])),
    data=dict(y=names[ym].tolist(), x=x.tolist(), g=list(g), sex=list(sex)),
    expect=dict(coefficients=np.asarray(mn.params).T.tolist(), se=np.asarray(mn.bse).T.tolist(), logLik=float(mn.llf), logLikNull=float(mn.llnull),
                lrOverall=[float(mn.llr), int(mn.df_model), float(mn.llr_pvalue)],
                profile={k: v[0] for k, v in profm.items()}, lr1={k: v[1] for k, v in profm.items()},
                termTests={'g:sex': [2 * (float(mn.llf) - ll_noint), 4, float(stats.chi2.sf(2 * (float(mn.llf) - ll_noint), 4))],
                           'x': [2 * (float(mn.llf) - ll_nox), 2, float(stats.chi2.sf(2 * (float(mn.llf) - ll_nox), 2))]}),
    tol=dict(coef=1e-8, se=1e-7, logLik=1e-11, profile=1e-6, stat=1e-6)))

sep = []
for i in range(240):
    nn = int(rng.integers(8, 22)); J = int(rng.integers(3, 5)); p = int(rng.integers(1, 3))
    X = rng.integers(-2, 3, size=(nn, p)).astype(float) if i % 2 else np.round(rng.normal(size=(nn, p)), 2)
    strength = [0.5, 2.5, 8.0][i % 3]
    yy = np.digitize(X @ np.full(p, strength) + rng.logistic(size=nn), np.linspace(-1.5, 1.5, J - 1))
    if len(set(yy)) < J or np.linalg.matrix_rank(np.column_stack([np.ones(nn), X])) < p + 1: continue
    sep.append(dict(y=yy.tolist(), X=X.tolist(), J=J, cumulative=label(rows_cum(yy, X, J)), multinomial=label(rows_mn(yy, X, J))))
json.dump(dict(mnSeparated=separated, made='statsmodels %s, SciPy %s, NumPy %s' % (statsmodels.__version__, scipy.__version__, np.__version__), cases=cases, separation=sep), open(__file__.replace('make-refs.py', 'refs.json'), 'w'), allow_nan=False)
from collections import Counter
print(len(cases), len(sep), Counter(s['cumulative'] for s in sep), Counter(s['multinomial'] for s in sep))
for c in cases: print(c['id'], {k: v for k, v in c['expect'].items() if k in ('logLik', 'poLR', 'poLRterms', 'brant')})
print(separated and separated['label'])
