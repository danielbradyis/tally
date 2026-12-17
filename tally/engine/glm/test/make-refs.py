# Makes refs.json for the GLM tests: python3 make-refs.py   (statsmodels 0.15.0, SciPy 1.18.1, NumPy)
# R could not be installed here, so the references are statsmodels (BSD) fits run to 1e-14, and
# SciPy for what statsmodels has not: profile limits (brentq on refits with an offset), Firth
# (the penalised log-likelihood maximised through its complex-step gradient, not the modified
# score the engine uses), and the theta information (numerical second derivative of
# scipy.stats.nbinom). The one R case is the fly quasi-binomial output already in the repository.
import csv, json, os
import numpy as np
import statsmodels.api as sm
from statsmodels.discrete.discrete_model import NegativeBinomial
from scipy import optimize, stats

HERE = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(20261118)
L = sm.families.links
cases = []
Q95 = stats.chi2.ppf(0.95, 1)


def add(cid, model, data, expect, tol, source, note=''):
    def clean(v):
        if isinstance(v, dict): return {k: clean(x) for k, x in v.items()}
        if isinstance(v, (list, tuple, np.ndarray)): return [clean(x) for x in v]
        if isinstance(v, (np.floating, float)): return float(v)
        if isinstance(v, (np.integer,)): return int(v)
        return v
    cases.append(dict(id=cid, model=model, data=clean(data), expect=clean(expect), tol=tol, source=source, note=note))


def glm(y, X, fam, **kw):
    fitkw = {k: kw.pop(k) for k in ('scale', 'use_t') if k in kw}
    return sm.GLM(y, X, family=fam, **kw).fit(maxiter=2000, tol=1e-13, tol_criterion='params', **fitkw)


def base(r):
    return dict(coefficients=r.params, se=r.bse, p=r.pvalues, deviance=r.deviance, pearsonChi2=r.pearson_chi2,
                nullDeviance=r.null_deviance, dfResidual=int(r.df_resid))


def profile_limits(dev, est, se, q, n):
    """Limits of each coefficient: roots of dev(j, b) - dev_hat = q, by brentq from the estimate outwards."""
    out = []
    for j in range(n):
        lim = []
        for sign in (-1, 1):
            f = lambda b: dev(j, b) - q
            step = 2 * se[j]
            while f(est[j] + sign * step) < 0: step *= 2
            lim.append(optimize.brentq(f, est[j], est[j] + sign * step, xtol=1e-13, rtol=1e-13))
        out.append(lim)
    return out


# ---- 1. grouped binomial, three links, a factor and a covariate ------------------------------------
n = 12
x = np.round(np.linspace(0.2, 3.5, n) + rng.normal(0, 0.2, n), 2)
g = np.array(['a', 'b', 'c'] * 4)
trials = rng.integers(12, 40, n)
eta = -1.6 + 0.9 * x + (g == 'b') * 0.5 - (g == 'c') * 0.4
succ = rng.binomial(trials, 1 / (1 + np.exp(-eta)))
X = np.column_stack([np.ones(n), x, g == 'b', g == 'c']).astype(float)
data = dict(x=x, g=list(g), s=succ, m=trials)
for name, link in (('logit', L.Logit()), ('probit', L.Probit()), ('cloglog', L.CLogLog())):
    r = glm(np.column_stack([succ, trials - succ]), X, sm.families.Binomial(link))
    e = base(r); e['logLik'] = r.llf
    if name == 'logit':
        e['residualsDeviance'] = r.resid_deviance; e['residualsPearson'] = r.resid_pearson
        e['leverage'] = r.get_influence(observed=False).hat_matrix_diag; e['fitted'] = r.mu
    add('glm.binom.' + name + '.grouped', dict(response='s', trials='m', terms=['x', 'g'], family='binomial', link=name), data, e,
        dict(rel=1e-8, abs=1e-10), 'statsmodels 0.15.0 GLM Binomial (IRLS, tol 1e-14)')
fw = rng.integers(1, 4, n)
r = sm.GLM(np.column_stack([succ, trials - succ]), X, family=sm.families.Binomial(), freq_weights=fw).fit(maxiter=2000, tol=1e-13, tol_criterion='params')
add('glm.binom.logit.weights', dict(response='s', trials='m', terms=['x', 'g'], family='binomial', weights='w'), dict(**data, w=fw),
    dict(coefficients=r.params, se=r.bse, deviance=r.deviance, logLik=r.llf, pearsonChi2=r.pearson_chi2), dict(rel=1e-8, abs=1e-10),
    'statsmodels 0.15.0 GLM Binomial with freq_weights', 'the weight multiplies each row\'s trials and log-likelihood')

# ---- 2. the fly climbing data: quasi-binomial, t reference (SETTLED.md point 3) --------------------
src = os.path.join(HERE, '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex1-climbing.csv')
rows = list(csv.DictReader(open(src)))
dose = [r['dose_uM'] for r in rows]; day = [r['day'] for r in rows]
cl = np.array([int(r['trial1']) + int(r['trial2']) + int(r['trial3']) for r in rows]); att = np.array([3 * int(r['flies_tested']) for r in rows])
levels = sorted(set(dose), key=float)
Xf = np.column_stack([np.ones(len(rows))] + [[d == l for d in dose] for l in levels[1:]] + [[d == '2' for d in day]]).astype(float)
# statsmodels' own X2 scale leaves the trials out for a two-column binomial (it gives 0.058), so the
# dispersion, standard errors and p are formed here from its fit: Pearson chi-squared / residual df
r = glm(np.column_stack([cl, att - cl]), Xf, sm.families.Binomial())
phi = float(np.sum(att * (cl / att - r.mu) ** 2 / (r.mu * (1 - r.mu))) / r.df_resid)
qse = r.bse * np.sqrt(phi)
qp = 2 * stats.t.sf(np.abs(r.params / qse), r.df_resid); qpn = 2 * stats.norm.sf(np.abs(r.params / qse))
add('glm.quasibinomial.fly', dict(response='climbed', trials='attempts', terms=['dose', 'day'], family='binomial', dispersion='estimate',
                                  factors=dict(dose=levels, day=['1', '2'])),
    dict(dose=dose, day=day, climbed=cl, attempts=att),
    dict(coefficients=r.params, se=qse, p=qp, dispersion=phi, dfResidual=int(r.df_resid), pNormal=qpn,
         R=dict(dispersion=1.695818, coefficients=[1.3440544, -0.2247313, -0.7571834, -1.3759768, -2.9810368, -3.0088318, 0.3490078],
                se=[0.2313372, 0.3004082, 0.2861801, 0.2783613, 0.3090731, 0.3103894, 0.1633360],
                p=[8.061516e-07, 4.586777e-01, 1.150344e-02, 1.346542e-05, 4.192020e-12, 3.626830e-12, 3.863380e-02])),
    dict(rel=1e-8, abs=1e-12, relR=1e-5), 'statsmodels 0.15.0 GLM Binomial with the Pearson dispersion and t by NumPy and SciPy; R 4.3.3 glm quasibinomial (printed output, r-check/output.txt)',
    'pNormal is the normal-reference p, kept for the deliberate-error check; R stops IRLS at 1e-8, so its printed dispersion and p hold to about 1e-5')

# ---- 3. binary logistic: profile limits, likelihood-ratio and Wald tests --------------------------
n = 60
x1 = np.round(rng.normal(0, 1, n), 3); x2 = np.round(rng.uniform(0, 4, n), 3); x3 = np.round(rng.normal(2, 1.5, n), 3)
yb = rng.binomial(1, 1 / (1 + np.exp(-(-1 + 0.9 * x1 + 0.5 * x2 - 0.2 * x3))))
X = np.column_stack([np.ones(n), x1, x2, x3])
r = glm(yb, X, sm.families.Binomial())
def dev_b(j, b):
    keep = [k for k in range(4) if k != j]
    return glm(yb, X[:, keep], sm.families.Binomial(), offset=b * X[:, j]).deviance - r.deviance
small = glm(yb, X[:, :2], sm.families.Binomial())
e = base(r); e['logLik'] = r.llf
e['profile'] = profile_limits(dev_b, r.params, r.bse, Q95, 4)
e['lr'] = [dev_b(j, 0.0) for j in range(4)]; e['lrP'] = [stats.chi2.sf(v, 1) for v in e['lr']]
e['compare'] = dict(difference=small.deviance - r.deviance, df=2, p=stats.chi2.sf(small.deviance - r.deviance, 2))
w = r.wald_test(np.array([[0, 0, 1, 0], [0, 0, 0, 1.0]]), scalar=True)
e['wald'] = dict(W=float(w.statistic), p=float(w.pvalue))
e['wald95'] = [[r.params[j] - 1.959963984540054 * r.bse[j], r.params[j] + 1.959963984540054 * r.bse[j]] for j in range(4)]
add('glm.binary.logit.profile', dict(response='y', terms=['x1', 'x2', 'x3'], family='binomial'), dict(y=yb, x1=x1, x2=x2, x3=x3), e,
    dict(rel=1e-8, abs=1e-10, relProfile=1e-7), 'statsmodels 0.15.0 GLM; SciPy 1.18.1 brentq on offset refits (profile)')
rp = sm.Probit(yb, X).fit(disp=0, method='newton', tol=1e-13, maxiter=200)
rg = glm(yb, X, sm.families.Binomial(L.Probit()))
add('glm.binary.probit.information', dict(response='y', terms=['x1', 'x2', 'x3'], family='binomial', link='probit'), dict(y=yb, x1=x1, x2=x2, x3=x3),
    dict(coefficients=rg.params, se=rg.bse, seObserved=rp.bse, logLik=rg.llf), dict(rel=1e-8, abs=1e-10),
    'statsmodels 0.15.0 GLM Binomial probit (expected information) and Probit (observed information)',
    'seObserved is for the deliberate-error check: the engine reports expected-information standard errors (IRLS)')

# ---- 4. Poisson with offset; weights; quasi-Poisson -----------------------------------------------
n = 30
xc = np.round(rng.uniform(0, 2, n), 3); tr = np.array(['ctl', 'low', 'high'] * 10); eff = rng.integers(1, 6, n).astype(float)
mu = eff * np.exp(0.3 + 0.7 * xc + (tr == 'low') * 0.3 + (tr == 'high') * 0.8)
yc = rng.negative_binomial(4, 4 / (4 + mu))
X = np.column_stack([np.ones(n), xc, tr == 'high', tr == 'low']).astype(float)  # levels sort as ctl, high, low
off = np.log(eff)
dataP = dict(y=yc, x=xc, tr=list(tr), off=off)
r = glm(yc, X, sm.families.Poisson(), offset=off)
def dev_p(j, b):
    keep = [k for k in range(4) if k != j]
    return glm(yc, X[:, keep], sm.families.Poisson(), offset=off + b * X[:, j]).deviance - r.deviance
e = base(r); e['logLik'] = r.llf; e['aic'] = r.aic
e['profile'] = profile_limits(dev_p, r.params, r.bse, Q95, 4)
e['residualsDeviance'] = r.resid_deviance; e['residualsPearson'] = r.resid_pearson; e['leverage'] = r.get_influence(observed=False).hat_matrix_diag
add('glm.poisson.offset', dict(response='y', terms=['x', 'tr'], family='poisson', offset='off'), dataP, e,
    dict(rel=1e-8, abs=1e-10, relProfile=1e-7), 'statsmodels 0.15.0 GLM Poisson; SciPy brentq (profile)')
rq = glm(yc, X, sm.families.Poisson(), offset=off, scale='X2', use_t=True)
sq = glm(yc, X[:, :2], sm.families.Poisson(), offset=off)
F = (sq.deviance - r.deviance) / 2 / rq.scale
tq = stats.t.ppf(0.975, rq.df_resid) ** 2
def dev_q(j, b): return dev_p(j, b) / rq.scale
e = dict(coefficients=rq.params, se=rq.bse, p=rq.pvalues, dispersion=rq.scale, dfResidual=int(rq.df_resid),
         compare=dict(F=F, df1=2, df2=int(rq.df_resid), p=stats.f.sf(F, 2, rq.df_resid)),
         profile=profile_limits(dev_q, rq.params, rq.bse, tq, 4))
add('glm.quasipoisson.offset', dict(response='y', terms=['x', 'tr'], family='poisson', offset='off', dispersion='estimate'), dataP, e,
    dict(rel=1e-8, abs=1e-10, relProfile=1e-7), 'statsmodels 0.15.0 GLM Poisson, scale X2, use_t; F and profile by SciPy on its deviances',
    'profile cutoff: deviance difference / dispersion = t(0.975, df)^2')
fw = rng.integers(1, 5, n)
r = sm.GLM(yc, X, family=sm.families.Poisson(), offset=off, freq_weights=fw).fit(maxiter=2000, tol=1e-13, tol_criterion='params')
add('glm.poisson.weights', dict(response='y', terms=['x', 'tr'], family='poisson', offset='off', weights='w'), dict(**dataP, w=fw),
    dict(coefficients=r.params, se=r.bse, deviance=r.deviance, logLik=r.llf, pearsonChi2=r.pearson_chi2), dict(rel=1e-8, abs=1e-10),
    'statsmodels 0.15.0 GLM Poisson with freq_weights')

# ---- 5. gamma (log, inverse) and inverse Gaussian (inverse squared, log), prior weights -----------
n = 36
xg = np.round(rng.uniform(1, 5, n), 3); gg = np.array(['p', 'q'] * 18); wv = rng.integers(1, 5, n).astype(float)
mug = np.exp(0.5 + 0.3 * xg + (gg == 'q') * 0.4)
yg = np.round(rng.gamma(6, mug / 6), 4)
X = np.column_stack([np.ones(n), xg, gg == 'q']).astype(float)
dataG = dict(y=yg, x=xg, g=list(gg), w=wv)
for fam, name, links in ((sm.families.Gamma, 'gamma', (('log', L.Log()), ('inverse', L.InversePower()))),
                         (sm.families.InverseGaussian, 'inverseGaussian', (('inverseSquared', L.InverseSquared()), ('log', L.Log())))):
    for lname, link in links:
        f = fam(link)
        r = glm(yg, X, f, var_weights=wv, use_t=True)
        e = base(r); e['dispersion'] = r.scale
        e['logLik'] = float(f.loglike(yg, r.mu, var_weights=wv, scale=r.scale))
        e['aic'] = r.aic   # statsmodels: -2 llf + 2 (df_model + 1), the scale not counted (equals -2 logLik + 2 * 3 here)
        small = glm(yg, X[:, :2], fam(link), var_weights=wv)
        Fv = (small.deviance - r.deviance) / r.scale
        e['compare'] = dict(F=Fv, df1=1, df2=int(r.df_resid), p=stats.f.sf(Fv, 1, r.df_resid))
        if lname == 'log':
            def dev_g(j, b, f=f, r=r):
                keep = [k for k in range(3) if k != j]
                return (glm(yg, X[:, keep], f, var_weights=wv, offset=b * X[:, j]).deviance - r.deviance) / r.scale
            e['profile'] = profile_limits(dev_g, r.params, r.bse, stats.t.ppf(0.975, r.df_resid) ** 2, 3)
        add('glm.' + name + '.' + lname, dict(response='y', terms=['x', 'g'], family=name, link=lname, weights='w'), dataG, e,
            dict(rel=1e-8, abs=1e-10, relProfile=1e-7), 'statsmodels 0.15.0 GLM ' + name + ' with var_weights, Pearson scale, use_t',
            'log-likelihood at the Pearson dispersion')

# ---- 6. negative binomial: theta by maximum likelihood -------------------------------------------
X = np.column_stack([np.ones(30), xc, tr == 'high', tr == 'low']).astype(float)
def nbfit(y, Xm, offset):
    m = NegativeBinomial(y, Xm, loglike_method='nb2', offset=offset)
    r0 = m.fit(disp=0, method='bfgs', maxiter=2000, gtol=1e-10)
    return m.fit(start_params=r0.params, disp=0, method='newton', maxiter=200, tol=1e-14)
r = nbfit(yc, X, off)
alpha = r.params[-1]; theta = 1 / alpha
rg = glm(yc, X, sm.families.NegativeBinomial(alpha=alpha), offset=off)
def nbll(th): return stats.nbinom.logpmf(yc, th, th / (th + rg.mu)).sum()
h = 1e-3 * theta
d2 = (-nbll(theta + 2 * h) + 16 * nbll(theta + h) - 30 * nbll(theta) + 16 * nbll(theta - h) - nbll(theta - 2 * h)) / (12 * h * h)
def dev_nb(j, b):
    keep = [k for k in range(4) if k != j]
    return 2 * (r.llf - nbfit(yc, X[:, keep], off + b * X[:, j]).llf)
e = dict(coefficients=r.params[:-1], theta=theta, logLik=r.llf, aic=r.aic, se=rg.bse, seJoint=r.bse[:-1], seTheta=1 / np.sqrt(-d2),
         deviance=rg.deviance, pearsonChi2=rg.pearson_chi2, nullDeviance=rg.null_deviance,
         profile=profile_limits(dev_nb, r.params[:-1], rg.bse, Q95, 4), lr=[dev_nb(j, 0.0) for j in range(4)])
add('glm.negbin.offset', dict(response='y', terms=['x', 'tr'], family='negativeBinomial', offset='off'), dataP, e,
    dict(rel=1e-7, abs=1e-9, relProfile=2e-6, relTheta=1e-6),
    'statsmodels 0.15.0 NegativeBinomial (NB2, joint maximum likelihood, Newton to 1e-14) and GLM at that alpha; SciPy nbinom and brentq',
    'se is conditional on theta; seJoint from the joint observed information; profile limits re-estimate theta at every point')
rf = glm(yc, X, sm.families.NegativeBinomial(alpha=0.5), offset=off)
add('glm.negbin.fixedTheta', dict(response='y', terms=['x', 'tr'], family='negativeBinomial', offset='off', theta=2, dispersion='fixed'), dataP,
    dict(coefficients=rf.params, se=rf.bse, deviance=rf.deviance, pearsonChi2=rf.pearson_chi2, logLik=rf.llf), dict(rel=1e-8, abs=1e-10),
    'statsmodels 0.15.0 GLM NegativeBinomial(alpha = 0.5)')

# ---- 7. Firth's penalised likelihood (independent route: complex-step gradient of the objective) ---
def firth(y, X, kind, off=None, fixed=None):
    """Maximises l + 0.5 log det(X'WX); `fixed` = (j, b) holds one coefficient. Returns (beta, pl)."""
    n, p = X.shape
    off = np.zeros(n) if off is None else off
    held = {} if fixed is None else dict(fixed) if isinstance(fixed, list) else {fixed[0]: fixed[1]}
    free = [k for k in range(p) if k not in held]
    def full(bf):
        b = np.zeros(p, dtype=complex); b[free] = bf
        for k, v in held.items(): b[k] = v
        return b
    def pl(bf):
        eta = X @ full(bf) + off
        if kind == 'logit':
            l = np.sum(y * eta - np.log1p(np.exp(eta))); w = np.exp(eta) / (1 + np.exp(eta)) ** 2
        else:
            l = np.sum(y * eta - np.exp(eta)); w = np.exp(eta)
        return l + 0.5 * np.log(np.linalg.det(X.T @ (w[:, None] * X)))
    grad = lambda bf: np.array([np.imag(pl(np.asarray(bf, dtype=complex) + 1e-30j * np.eye(len(free))[k])) / 1e-30 for k in range(len(free))])
    # BFGS on the objective first (safe far from the maximum), then a root of the gradient to polish
    # The penalised likelihood with one coefficient held can have more than one local maximum (it has on the
    # separated data), and the profile is the highest: several starts, the best kept.
    best = None
    srng = np.random.default_rng(7)
    for st in [np.zeros(len(free))] + [srng.normal(0, 6, len(free)) for _ in range(14)]:
        s0 = optimize.minimize(lambda bf: -float(np.real(pl(np.asarray(bf, dtype=complex)))), st, jac=lambda bf: -grad(bf),
                               method='BFGS', options=dict(gtol=1e-8, maxiter=2000))
        s = optimize.root(grad, s0.x, method='hybr', tol=1e-14)
        x = s.x if np.max(np.abs(grad(s.x))) <= np.max(np.abs(grad(s0.x))) else s0.x
        if np.max(np.abs(grad(x))) < 1e-9 and (best is None or np.real(pl(x)) > best[1]): best = (x, float(np.real(pl(x))))
    assert best is not None
    return np.real(full(best[0])), best[1]

def firth_case(cid, y, X, kind, model, data, const=0.0, off=None):
    p = X.shape[1]
    b, plhat = firth(y, X, kind, off)
    eta = X @ b + (0 if off is None else off)
    w = np.exp(eta) / (1 + np.exp(eta)) ** 2 if kind == 'logit' else np.exp(eta)
    se = np.sqrt(np.diag(np.linalg.inv(X.T @ (w[:, None] * X))))
    stat = lambda j, v: 2 * (plhat - firth(y, X, kind, off, fixed=(j, v))[1])
    e = dict(coefficients=b, se=se, penalizedLogLik=plhat + const, lr=[stat(j, 0.0) for j in range(p)],
             profile=profile_limits(lambda j, v: stat(j, v), b, se, Q95, p))
    if p >= 4 and kind == 'logit':  # the last two coefficients held at 0 together: the penalised likelihood-ratio test on 2 df
        d2 = 2 * (plhat - firth(y, X, kind, off, fixed=[(p - 2, 0.0), (p - 1, 0.0)])[1])
        e['compare'] = dict(difference=d2, df=2, p=float(stats.chi2.sf(d2, 2)))
    add(cid, model, data, e, dict(rel=1e-7, abs=1e-9, relProfile=1e-6),
        'SciPy 1.18.1: root of the complex-step gradient of l + 0.5 log det(X\'WX); brentq for the penalised profile',
        'se from (X\'WX)^-1 at the estimate (Heinze and Schemper 2002); profile and tests on the penalised likelihood')

xs = np.array([1, 2, 3, 4, 5, 6, 7, 8.0]); zs = np.array([1, 0, 1, 1, 0, 0, 1, 0.0]); ys = np.array([0, 0, 0, 0, 1, 1, 1, 1.0])
firth_case('glm.firth.logit.separated', ys, np.column_stack([np.ones(8), zs, xs]), 'logit',
           dict(response='y', terms=['z', 'x'], family='binomial', firth=True), dict(y=ys, z=zs, x=xs))
firth_case('glm.firth.logit.binary', yb.astype(float), np.column_stack([np.ones(60), x1, x2, x3]), 'logit',
           dict(response='y', terms=['x1', 'x2', 'x3'], family='binomial', firth=True), dict(y=yb, x1=x1, x2=x2, x3=x3))
yz = np.array([0, 0, 0, 0, 0, 3, 1, 4, 2, 6, 5, 9, 7, 4, 8.0]); gz = np.array(['a'] * 5 + ['b'] * 5 + ['c'] * 5); xz = np.round(rng.uniform(0, 1, 15), 3)
Xz = np.column_stack([np.ones(15), gz == 'b', gz == 'c', xz]).astype(float)
from scipy.special import gammaln
firth_case('glm.firth.poisson.zeroGroup', yz, Xz, 'poisson', dict(response='y', terms=['g', 'x'], family='poisson', firth=True),
           dict(y=yz, g=list(gz), x=xz), const=-float(gammaln(yz + 1).sum()))

json.dump(dict(made='make-refs.py; statsmodels %s, SciPy %s, NumPy %s' % (sm.__version__, __import__('scipy').__version__, np.__version__),
               cases=cases), open(os.path.join(HERE, 'refs.json'), 'w'), indent=1)
print(len(cases), 'cases')
