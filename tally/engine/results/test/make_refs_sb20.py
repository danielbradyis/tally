# References for statistics batch 20 (9 Dec 2026): sb20.test.mjs reads refs-sb20.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas with NumPy, SciPy and statsmodels, independently of
# the JavaScript (glmm.mjs, onfarm.mjs were not read for this file; only their documented outputs are matched).
# Run: <venv>/bin/python -I make_refs_sb20.py   (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0)
# Data: tally/docs/jobs/stats-batch-20-2026-12-09/data-sb20.json (made by make_data.mjs there, before any reference; the
# engine's answers were saved in engine-answers-sb20.json first).
#
# GLMM (Breslow and Clayton 1993): y_i | u ~ f(y_i; eta_i), eta = X b + offset + Z Lambda u, u ~ N(0, I).
#   Exact marginal likelihood (one random intercept): each cluster's integral of prod_i f(y_i | sigma u) phi(u) du by
#     scipy.integrate.quad (relative tolerance 1e-13), maximised by BFGS on central-difference gradients.
#   Laplace (Tierney and Kadane 1986; Pinheiro and Bates 1995, eq. 7): log L = sum log f(y | u^) - |u^|^2 / 2
#     - log det(I + Lambda' Z' W Z Lambda) / 2, u^ the joint mode over all random effects by dense Newton steps, W the
#     observed information -d^2 log f / d eta^2. Densities from scipy.stats (poisson, binom, nbinom with n = theta,
#     p = theta / (theta + mu)); W checked against second differences of those densities.
#   SEs: inverse of the central-difference Hessian of -log L in (b, log sd, ..., log theta), fixed-effect block.
# Zero variance: statsmodels GLM (Poisson) and a bounded maximisation of the Laplace likelihood over sd >= 0.
# MAIHDA (Evans et al. 2018; Merlo 2018): continuous by statsmodels MixedLM (REML); stratum predictions and their
#   prediction-error variances from the mixed-model equations C = [[X'WX, X'WZ], [Z'WX, Z'WZ + I / s2u]] inverted whole
#   (Henderson 1975); binary by the Laplace fit above, W the binomial weights at the mode; AUC by scipy mannwhitneyu.
# On-farm (Piepho et al. 2011): statsmodels MixedLM REML with farm groups and a treatment-by-farm variance component
#   (vc_formula); the unreplicated two-treatment case by the paired t on farm differences (scipy.stats).
import json, math, os
import numpy as np
from scipy import stats, optimize, integrate, special
import statsmodels.api as sm
import pandas as pd
import warnings
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-20-2026-12-09', 'data-sb20.json')))
import sys
OUT = os.path.join(HERE, 'refs-sb20.json')
PARTS = sys.argv[1:] or ['glmm', 'maihda', 'onfarm']   # parts to (re)make; the others are kept from refs-sb20.json
R = json.load(open(OUT)) if os.path.exists(OUT) and sys.argv[1:] else {}

def logpmf(fam, y, m, eta, theta):
    if fam == 'poisson': return stats.poisson.logpmf(y, np.exp(eta))
    if fam == 'binomial': return stats.binom.logpmf(y, m, special.expit(eta))
    mu = np.exp(eta); return stats.nbinom.logpmf(y, theta, theta / (theta + mu))

def derivs(fam, y, m, eta, theta):   # d log f / d eta and the observed information
    if fam == 'poisson': mu = np.exp(eta); return y - mu, mu
    if fam == 'binomial': p = special.expit(eta); return y - m * p, m * p * (1 - p)
    mu = np.exp(eta); return theta * (y - mu) / (theta + mu), (y + theta) * theta * mu / (theta + mu) ** 2

def design(case):
    y = np.array(case['y'], float); n = len(y)
    cols, names = [np.ones(n)], ['(Intercept)']
    for k, v in case.get('x', {}).items(): cols.append(np.array(v, float)); names.append(k)
    for k, v in case.get('factors', {}).items():
        lv = sorted(set(map(str, v)))
        for l in lv[1:]: cols.append(np.array([1.0 if str(t) == l else 0.0 for t in v])); names.append(k + ':' + l)
    m = np.array(case['trials'], float) if 'trials' in case else np.ones(n)
    return y, m, np.column_stack(cols), names

def groupings(case):
    gs = list(case['groups'].items()); out = []
    for k, (name, v) in enumerate(gs):
        lab = [str(t) for t in v]
        if k == 1 and case.get('nested'):
            first = [str(t) for t in gs[0][1]]; lab = [a + '/' + b for a, b in zip(first, lab)]
        lv = sorted(set(lab)); idx = {l: i for i, l in enumerate(lv)}
        out.append((name, np.array([idx[l] for l in lab]), len(lv)))
    return out

class Model:
    def __init__(self, case, fam):
        self.fam = fam; self.y, self.m, self.X, self.names = design(case); self.g = groupings(case)
        self.slope = np.array(case['x'][case['slope']], float) if 'slope' in case else None
        self.p = self.X.shape[1]; self.n = len(self.y)
        self.nre = sum(3 if (k == 0 and self.slope is not None) else 1 for k in range(len(self.g)))
        self.npar = self.p + self.nre + (1 if fam == 'negative_binomial' else 0)
        self.u = None
    def unpack(self, psi):
        b = psi[:self.p]; at = self.p; lams = []
        for k in range(len(self.g)):
            if k == 0 and self.slope is not None: lams.append(np.array([[math.exp(psi[at]), 0], [psi[at + 1], math.exp(psi[at + 2])]])); at += 3
            else: lams.append(np.array([[0.0 if psi[at] == -np.inf else math.exp(psi[at])]])); at += 1
        th = math.exp(psi[at]) if self.fam == 'negative_binomial' else None
        return b, lams, th
    def ZL(self, lams):   # dense Z Lambda
        blocks = []
        for k, (name, idx, nl) in enumerate(self.g):
            L = lams[k]; q = L.shape[0]
            Z = np.zeros((self.n, nl * q))
            for i in range(self.n):
                z = np.array([1.0]) if q == 1 else np.array([1.0, self.slope[i]])
                Z[i, idx[i] * q:(idx[i] + 1) * q] = z @ L
            blocks.append(Z)
        return np.hstack(blocks)
    def laplace(self, psi, want=False):
        b, lams, th = self.unpack(psi); A = self.ZL(lams); q = A.shape[1]
        fx = self.X @ b
        u = np.zeros(q) if self.u is None or len(self.u) != q else self.u.copy()
        def h(u): return np.sum(logpmf(self.fam, self.y, self.m, fx + A @ u, th)) - u @ u / 2
        for it in range(100):
            eta = fx + A @ u; d1, w = derivs(self.fam, self.y, self.m, eta, th)
            g = A.T @ d1 - u; H = np.eye(q) + A.T @ (w[:, None] * A)
            step = np.linalg.solve(H, g)
            if np.max(np.abs(step)) < 1e-12: break
            h0, t = h(u), 1.0
            while h(u + t * step) < h0 - 1e-13 * abs(h0) and t > 1e-10: t /= 2
            u = u + t * step
        self.u = u
        eta = fx + A @ u; d1, w = derivs(self.fam, self.y, self.m, eta, th)
        H = np.eye(q) + A.T @ (w[:, None] * A)
        val = np.sum(logpmf(self.fam, self.y, self.m, eta, th)) - u @ u / 2 - np.linalg.slogdet(H)[1] / 2
        if want: return val, u, A, eta, w, lams
        return val
    def exact(self, psi):   # one random intercept: quad per cluster
        b, lams, th = self.unpack(psi); s = lams[0][0, 0]; name, idx, nl = self.g[0]
        fx = self.X @ b; tot = 0.0
        for j in range(nl):
            r = idx == j; yj, mj, fj = self.y[r], self.m[r], fx[r]
            g = lambda t: np.sum(logpmf(self.fam, yj, mj, fj + s * t, th)) - t * t / 2
            mode = optimize.minimize_scalar(lambda t: -g(t), bracket=(-1, 1)).x; gm = g(mode)
            val, err = integrate.quad(lambda t: math.exp(g(t) - gm), mode - 40, mode + 40, points=[mode], epsabs=0, epsrel=1e-13, limit=400)
            tot += gm + math.log(val) - 0.5 * math.log(2 * math.pi)
        return tot

def cgrad(f, x, h=1e-5):
    g = np.zeros(len(x))
    for i in range(len(x)):
        e = np.zeros(len(x)); e[i] = h * max(1, abs(x[i])); g[i] = (f(x + e) - f(x - e)) / (2 * e[i])
    return g
def chess(f, x, h):
    k = len(x); H = np.zeros((k, k)); f0 = f(x); hs = [h * max(1, abs(v)) for v in x]
    for a in range(k):
        ea = np.zeros(k); ea[a] = hs[a]
        H[a, a] = (f(x + ea) - 2 * f0 + f(x - ea)) / hs[a] ** 2
        for c in range(a):
            ec = np.zeros(k); ec[c] = hs[c]
            H[a, c] = H[c, a] = (f(x + ea + ec) - f(x + ea - ec) - f(x - ea + ec) + f(x - ea - ec)) / (4 * hs[a] * hs[c])
    return H

def fit(model, which, hh):
    f = (lambda x: -model.laplace(x)) if which == 'laplace' else (lambda x: -model.exact(x))
    glm = sm.GLM(model.y if model.fam != 'binomial' else np.column_stack([model.y, model.m - model.y]), model.X,
                 family=sm.families.Binomial() if model.fam == 'binomial' else sm.families.Poisson()).fit()
    x0 = np.concatenate([glm.params, np.full(model.nre, math.log(0.5)) if model.slope is None else np.r_[math.log(0.5), 0, math.log(0.2), np.full(model.nre - 3, math.log(0.5))]])
    if model.fam == 'negative_binomial': x0 = np.r_[x0, math.log(3)]
    r = optimize.minimize(f, x0, jac=lambda x: cgrad(f, x), method='BFGS', options={'gtol': 1e-7, 'maxiter': 2000})
    x = r.x
    for it in range(5):   # Newton polish
        H = chess(f, x, hh); g = cgrad(f, x); step = np.linalg.solve(H, g)
        if np.max(np.abs(step)) < 1e-9: break
        if f(x - step) <= f(x): x = x - step
        else: break
    H = chess(f, x, hh); V = np.linalg.inv(H)
    p = model.p; b, lams, th = model.unpack(x)
    out = {'beta': list(b), 'se': list(np.sqrt(np.diag(V)[:p])), 'logLik': -f(x)}
    vc = []
    for L in lams:
        S = L @ L.T
        vc.append(float(math.sqrt(S[0, 0])) if L.shape[0] == 1 else [float(math.sqrt(S[0, 0])), float(math.sqrt(S[1, 1])), float(S[0, 1] / math.sqrt(S[0, 0] * S[1, 1]))])
    out['sd'] = vc
    if th is not None: out['theta'] = th
    out['k'] = model.npar
    return out, x

def check_w(model):   # the observed information against second differences of the scipy densities
    eta = np.linspace(-2, 2, 7); y = np.array([0, 1, 3, 2, 5, 1, 4.0]); m = np.full(7, 6.0); th = 2.5
    for fam in ['poisson', 'binomial', 'negative_binomial']:
        d1, w = derivs(fam, y, m, eta, th); h = 1e-4
        num = -(logpmf(fam, y, m, eta + h, th) - 2 * logpmf(fam, y, m, eta, th) + logpmf(fam, y, m, eta - h, th)) / h ** 2
        num1 = (logpmf(fam, y, m, eta + h, th) - logpmf(fam, y, m, eta - h, th)) / (2 * h)
        assert np.allclose(w, num, rtol=1e-5) and np.allclose(d1, num1, rtol=1e-7), fam
check_w(None)

# 7.13: exact (quad) and Laplace for the one-intercept cases; Laplace for crossed, nested, slope
def part_glmm():
    R['glmm'] = {}
    for key, fam in [('pois', 'poisson'), ('binom', 'binomial'), ('negbin', 'negative_binomial')]:
        M = Model(D[key], fam)
        lap, _ = fit(M, 'laplace', 1e-4); M.u = None
        ex, _ = fit(M, 'exact', 1e-3)
        R['glmm'][key] = {'laplace': lap, 'exact': ex}
        print(key, lap['logLik'], ex['logLik'])
    for key in ['crossed', 'nested', 'slope']:
        M = Model(D[key], 'poisson'); lap, _ = fit(M, 'laplace', 1e-4)
        R['glmm'][key] = {'laplace': lap}; print(key, lap['logLik'], lap['sd'])
    # zero variance: statsmodels GLM, and the Laplace likelihood maximised over sd >= 0 (bounded, sd itself as the parameter)
    M = Model(D['zero'], 'poisson')
    glm = sm.GLM(M.y, M.X, family=sm.families.Poisson()).fit()
    def lap_sd(x):
        psi = np.r_[x[:M.p], math.log(x[M.p]) if x[M.p] > 0 else -np.inf]; return -M.laplace(psi)
    rb = optimize.minimize(lap_sd, np.r_[glm.params, 0.3], method='L-BFGS-B', bounds=[(None, None)] * M.p + [(0, 5)], options={'ftol': 1e-15, 'gtol': 1e-10})
    R['glmm']['zero'] = {'glm': {'beta': list(glm.params), 'se': list(glm.bse), 'logLik': float(glm.llf)}, 'laplaceSdMax': float(rb.x[M.p]), 'laplaceAtMax': float(-rb.fun)}
    print('zero', glm.llf, rb.x)

# statsmodels MixedLM by REML: of its optimisers (bfgs, nm then bfgs, powell), the fit with the largest REML log-likelihood
# (lbfgs stopped at a zero variance with an infinite criterion on these data, so it is left out)
def best_fit(model):
    best = None
    for meth in [['bfgs'], ['nm', 'bfgs'], ['powell']]:
        try: r = model.fit(reml=True, method=meth, maxiter=5000)
        except Exception: continue
        if np.isfinite(r.llf) and (best is None or r.llf > best.llf): best = r
    return best

# 7.16 MAIHDA
def strata_codes(case):
    keys = list(case['strata'].keys()); n = len(case['y'])
    lab = ['\0'.join(str(case['strata'][k][i]) for k in keys) for i in range(n)]
    order = []; idx = {}
    for l in lab:
        if l not in idx: idx[l] = len(order); order.append(l)
    return keys, np.array([idx[l] for l in lab]), order
def pev(X, codes, J, w, s2u, beta, b):
    n, p = X.shape; Z = np.zeros((n, J)); Z[np.arange(n), codes] = 1
    C = np.block([[X.T @ (w[:, None] * X), X.T @ (w[:, None] * Z)], [Z.T @ (w[:, None] * X), Z.T @ (w[:, None] * Z) + np.eye(J) / s2u]])
    Ci = np.linalg.inv(C); rows = []
    for j in range(J):
        x = X[np.argmax(codes == j)]
        a = np.r_[x, np.eye(J)[j]]; e = np.r_[np.zeros(p), np.eye(J)[j]]
        rows.append({'predicted': float(x @ beta + b[j]), 'se': float(math.sqrt(a @ Ci @ a)), 'effectSe': float(math.sqrt(e @ Ci @ e))})
    pev.betaCov = Ci[:p, :p]   # (X'V^-1 X)^-1 for a continuous outcome (W = I / s2e): the GLS covariance of the fixed effects
    return rows
def part_maihda():
    R['maihda'] = {}
    case = D['maihdaCont']; keys, codes, order = strata_codes(case); J = len(order)
    df = pd.DataFrame({k: case['strata'][k] for k in keys}); df['y'] = case['y']; df['s'] = codes
    out = {}
    for nm, formula in [('null', 'y ~ 1'), ('main', 'y ~ ' + ' + '.join('C(%s)' % k for k in keys))]:
        md = best_fit(sm.MixedLM.from_formula(formula, groups='s', data=df))
        s2u = float(md.cov_re.iloc[0, 0]); s2e = float(md.scale)
        X = md.model.exog; beta = np.array(md.fe_params)
        re = md.random_effects; b = np.array([float(re[j].iloc[0]) for j in range(J)])
        rows = pev(X, codes, J, np.full(len(df), 1 / s2e), s2u, beta, b)
        # fixed-effect SEs: the GLS covariance (X'V^-1 X)^-1 at the REML variances (Harville 1977), from the inverted
        # mixed-model equations; statsmodels' bse_fe (inverse observed information of all parameters jointly) kept beside it
        out[nm] = {'beta': list(beta), 'se': list(np.sqrt(np.diag(pev.betaCov))), 'seStatsmodels': list(md.bse_fe), 's2u': s2u, 's2e': s2e, 'vpc': s2u / (s2u + s2e), 'b': list(b), 'rows': rows, 'logLik': float(md.llf)}
    out['pcv'] = (out['null']['s2u'] - out['main']['s2u']) / out['null']['s2u']
    R['maihda']['cont'] = out
    print('maihda cont', out['null']['vpc'], out['pcv'])
    case = D['maihdaBin']; keys, codes, order = strata_codes(case); J = len(order)
    out = {}
    for nm in ['null', 'main']:
        c2 = {'y': case['y'], 'groups': {'s': ['s%03d' % c for c in codes]}}
        if nm == 'main': c2['factors'] = case['strata']
        M = Model(c2, 'binomial'); lap, x = fit(M, 'laplace', 1e-4)
        val, u, A, eta, w, lams = M.laplace(x, True)
        s = lams[0][0, 0]; b = s * u; beta = np.array(lap['beta'])
        # M sorts the stratum codes as numbers 0..J-1, in the order of first appearance: the same order
        rows = pev(M.X, codes, J, w, s * s, beta, b)
        pred = np.array([rows[c]['predicted'] for c in codes]); y = np.array(case['y'])
        U = stats.mannwhitneyu(pred[y == 1], pred[y == 0]).statistic
        out[nm] = {'beta': list(beta), 'se': lap['se'], 's2u': s * s, 'vpc': s * s / (s * s + math.pi ** 2 / 3), 'rows': rows, 'logLik': lap['logLik'],
                   'auc': float(U / ((y == 1).sum() * (y == 0).sum()))}
    out['pcv'] = (out['null']['s2u'] - out['main']['s2u']) / out['null']['s2u']
    R['maihda']['bin'] = out
    print('maihda bin', out['null']['vpc'], out['pcv'], out['null']['auc'])

# 7.20 on-farm
def part_onfarm():
    case = D['farmRep']; df = pd.DataFrame(case)
    md = best_fit(sm.MixedLM.from_formula("y ~ C(treatment, Treatment('control'))", groups='farm', re_formula='1', vc_formula={'tf': '0 + C(treatment)'}, data=df))
    s2f = float(md.cov_re.iloc[0, 0]); s2tf = float(md.vcomp[0]); s2e = float(md.scale)
    nt, nf = 3, 8; dfk = (nt - 1) * (nf - 1)
    eff = []
    for t in ['newA', 'newB']:
        name = "C(treatment, Treatment('control'))[T.%s]" % t
        d = float(md.fe_params[name]); se = float(md.bse_fe[name]); s2D = 2 * s2tf; q = stats.t.ppf(0.975, dfk); sp = math.sqrt(se * se + s2D)
        farms = []
        for f in sorted(set(case['farm']), key=lambda s: int(s[4:])):
            re = md.random_effects[f]
            farms.append({'farm': f, 'predicted': d + float(re['tf[C(treatment)[%s]]' % t]) - float(re['tf[C(treatment)[control]]'])})
        eff.append({'treatment': t, 'estimate': d, 'se': se, 'df': dfk, 'ci': [d - q * se, d + q * se], 'pi': [d - q * sp, d + q * sp],
                    'plug': float(stats.norm.cdf(d / math.sqrt(s2D))), 'predictive': float(stats.t.cdf(d / sp, dfk)), 'farms': farms})
    R['onfarm'] = {'rep': {'s2f': s2f, 's2tf': s2tf, 's2e': s2e, 'effects': eff}}
    print('farm rep', s2f, s2tf, s2e, [e['estimate'] for e in eff])
    case = D['farmPair']; f = case['farm']; fl = list(dict.fromkeys(f))
    dd = np.array([[v for v, t, g in zip(case['y'], case['treatment'], f) if g == h and t == 'new'][0] - [v for v, t, g in zip(case['y'], case['treatment'], f) if g == h and t == 'standard'][0] for h in fl])
    J = len(dd); tt = stats.ttest_1samp(dd, 0); sdd = dd.std(ddof=1); q = stats.t.ppf(0.975, J - 1); half = q * sdd * math.sqrt(1 + 1 / J)
    R['onfarm']['pair'] = {'estimate': float(dd.mean()), 'se': float(sdd / math.sqrt(J)), 'df': J - 1, 'p': float(tt.pvalue),
                           'pi': [float(dd.mean() - half), float(dd.mean() + half)], 'plug': float(stats.norm.cdf(dd.mean() / sdd)),
                           'predictive': float(stats.t.cdf(dd.mean() / (sdd * math.sqrt(1 + 1 / J)), J - 1)), 'observed': list(dd)}

for part in PARTS: globals()['part_' + part]()
json.dump(R, open(OUT, 'w'), indent=1)
print('written')
