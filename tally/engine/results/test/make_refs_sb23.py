# References for statistics batch 23 (9 Dec 2026): sb23.test.mjs reads refs-sb23.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas and documented library functions, independently
# of the JavaScript (synthcontrol.mjs, survey.mjs, diagaccuracy.mjs, predperf.mjs were not read for this file;
# only their documented inputs and outputs are matched).
# Run: <venv>/bin/python -I make_refs_sb23.py   (NumPy, SciPy, pandas, statsmodels, scikit-learn; samplics 0.6
# compared only; pysyncon (MIT) as a second synthetic-control fit). The 9.6 part was removed on 10 Dec 2026 (licence audit).
# Data: tally/docs/jobs/stats-batch-23-2026-12-09/data-sb23.json (made by make_data.mjs there; the engine's answers were
# saved in engine-answers-sb23.json first, commit 3de821c2d).
#
# 9.5 synthetic control (Abadie, Diamond and Hainmueller 2010): predictors divided by their SD over all units (n - 1);
#   for diagonal V >= 0 (sum 1) W*(V) minimises (X1 - X0 W)' V (X1 - X0 W) + ridge |W|^2 over the simplex (ridge 1e-10 x
#   mean diagonal of X0' V X0, the engine's stated rule); W*(V) at the engine's own V solved exactly (SLSQP, NNLS and every
#   vertex as starts, each polished by the KKT equations with an active-set check of the multipliers, lowest objective kept); V searched by SciPy Nelder-Mead on softmax(theta) from 30 starts (equal, each predictor
#   e^2 and e^4, 20 random), the inner problem by NNLS on the augmented system; the best pre-period RMSPE found is the
#   reference the engine's own search must reach (the problem is not convex). pysyncon Synth (Nelder-Mead, equal start)
#   recorded as information.
# 9.9 survey: NumPy from Wolter (2007) and Lohr (2022): PSU totals of the linearised variable, with-replacement stratified
#   variance (1 - f_h) n_h / (n_h - 1) sum (z_hi - zbar_h)^2; domain = the indicator times the variable (no subsetting);
#   replicate variance sum c_r (t_r - t)^2 (brr 1/R, fay 1/(R (1 - rho)^2), jk1 (R - 1)/R, jkn (n_h - 1)/n_h); samplics
#   TaylorEstimator and ReplicateEstimator as a second check where they take the design. Regression: coefficients by
#   statsmodels WLS and GLM Binomial with freq_weights; linearisation (Binder 1983) V = A^-1 Vd A^-1 written here.
# 13.12: statsmodels proportion_confint (wilson, beta); likelihood ratios (Simel 1991), DOR (Woolf), predictive values
#   at a prevalence (Mercaldo 2007) from the formulas; the inconclusive range by brute force over every threshold from
#   the definition of Greiner et al. (1995); Hanley and McNeil (1982) AUC 0.893 (published) with scikit-learn and the
#   DeLong (1988) SE from the placement values.
# 13.15: Harrell's restricted cubic spline basis with statsmodels GLM Binomial (ICI, E50, E90, Emax of Austin and
#   Steyerberg 2019); bootstrap optimism (Harrell) with the resample indices from xoshiro128** 1.1 (Blackman and Vigna
#   2021, written here from the published description) seeded by SplitMix32, below(n) by rejection, as documented in
#   tally/engine/resampling/rng.mjs's stated algorithm; fits by statsmodels Logit, C by scikit-learn roc_auc_score.
import json, os, warnings
import numpy as np
import pandas as pd
from scipy import optimize, stats
import statsmodels.api as sm
from statsmodels.stats.proportion import proportion_confint
from sklearn.metrics import roc_auc_score
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-23-2026-12-09', 'data-sb23.json')))
E = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-23-2026-12-09', 'engine-answers-sb23.json')))
OUT = os.path.join(HERE, 'refs-sb23.json')
R = {}

# ---------------------------------------------------------------- 9.5
def sc_setup(d, op='mean'):
    Y = np.array(d['outcomes'], float); T0 = d['prePeriods']
    rows = [np.array(v, float) for v in d['covariates'].values()]
    if op == 'mean': rows.append(Y[:, :T0].mean(1))
    elif isinstance(op, list): rows += [Y[:, t] for t in op]
    X = np.array([r / r.std(ddof=1) for r in rows])
    return Y, T0, X

def kkt_polish(Q, c, w):
    J = len(c)
    for _ in range(50):   # KKT equations on the support; a negative weight leaves, a negative multiplier enters
        S = np.where(w > 1e-12)[0]
        K = np.block([[Q[np.ix_(S, S)], np.ones((len(S), 1))], [np.ones((1, len(S))), np.zeros((1, 1))]])
        sol = np.linalg.solve(K, np.concatenate([c[S], [1]]))
        z = np.zeros(J); z[S] = sol[:-1]
        if (z < 0).any():
            neg = S[z[S] < 0]; a = min(w[k] / (w[k] - z[k]) for k in neg); w = w + a * (z - w); w[w < 1e-14] = 0; w /= w.sum(); continue
        w = z; g = Q @ w - c; nu = -np.mean(g[S]); mult = g + nu
        out = [k for k in range(J) if w[k] == 0 and mult[k] < -1e-12 * max(1, np.abs(g).max())]
        if not out: return w, True
        k = min(out, key=lambda k: mult[k]); w = w.copy(); w[k] = 1e-9; w /= w.sum()
    return w, False

def inner_exact(X, tr, pool, v):
    """min 0.5 w'Qw - c'w on the simplex: SLSQP from the centre, NNLS and every vertex as starts, each polished by the
    KKT equations with an active-set check of the multipliers; the lowest objective is kept"""
    X0, X1 = X[:, pool], X[:, tr]
    Q = X0.T @ np.diag(v) @ X0; Q = Q + 1e-10 * np.mean(np.diag(Q)) * np.eye(len(pool)); c = X0.T @ np.diag(v) @ X1
    J = len(pool); f = lambda w: 0.5 * w @ Q @ w - c @ w
    r = optimize.minimize(f, np.ones(J) / J, jac=lambda w: Q @ w - c, method='SLSQP',
                          bounds=[(0, 1)] * J, constraints=[{'type': 'eq', 'fun': lambda w: w.sum() - 1, 'jac': lambda w: np.ones(J)}],
                          options={'ftol': 1e-16, 'maxiter': 1000})
    starts = [np.clip(r.x, 0, None), inner_fast(X, tr, pool, v)] + [np.eye(J)[k] for k in range(J)]
    best = None
    for w0 in starts:
        w0 = w0 / w0.sum(); w, ok = kkt_polish(Q, c, w0)
        if ok and (best is None or f(w) < f(best)): best = w
    return best

def inner_fast(X, tr, pool, v):
    X0, X1 = X[:, pool], X[:, tr]; sv = np.sqrt(v)
    Q = X0.T @ np.diag(v) @ X0; ridge = 1e-10 * np.mean(np.diag(Q)); M = 1e4 * np.sqrt(np.max(np.diag(Q)) + 1e-300)
    A = np.vstack([sv[:, None] * X0, np.sqrt(ridge) * np.eye(len(pool)), M * np.ones((1, len(pool)))])
    b = np.concatenate([sv * X1, np.zeros(len(pool)), [M]])
    w, _ = optimize.nnls(A, b, maxiter=5000); return w / w.sum()

def soft(th):
    z = np.concatenate([[0.0], th]); z = np.exp(z - z.max()); return z / z.sum()

def sc_search(Y, T0, X, tr, pool, seed):
    K = X.shape[0]
    loss = lambda th: np.mean((Y[tr, :T0] - inner_fast(X, tr, pool, soft(th)) @ Y[pool, :T0]) ** 2)
    if K == 1: return np.sqrt(loss(np.zeros(0))), np.ones(1)
    rng = np.random.default_rng(seed)
    starts = [np.zeros(K - 1)]
    for a in (2, 4):
        for r in range(K):
            s = np.zeros(K - 1)
            if r == 0: s[:] = -a
            else: s[r - 1] = a
            starts.append(s)
    starts += [rng.normal(0, 2, K - 1) for _ in range(20)]
    best = None
    for s in starts:
        o = optimize.minimize(loss, s, method='Nelder-Mead', options={'maxfev': 1500, 'xatol': 1e-9, 'fatol': 1e-15})
        if best is None or o.fun < best.fun: best = o
    o = optimize.minimize(loss, best.x, method='Nelder-Mead', options={'maxfev': 3000, 'xatol': 1e-10, 'fatol': 1e-16})
    if o.fun < best.fun: best = o
    return float(np.sqrt(best.fun)), soft(best.x)

def sc_ref(key, op='mean', placebo=True):
    d = D[key]; Y, T0, X = sc_setup(d, op); units = d['units']; tr = units.index(d['treated'])
    pool = [j for j in range(len(units)) if j != tr]
    e = E[key]; v = np.array([p['weight'] for p in e['predictorWeights']])
    w = inner_exact(X, tr, pool, v)
    out = {'weightsAtEngineV': w.tolist()}
    rm, V = sc_search(Y, T0, X, tr, pool, 1)
    out['bestPreRmspe'] = rm; out['bestV'] = V.tolist()
    if placebo:
        pl = []
        for j in pool:
            pp = [k for k in pool if k != j]
            pl.append({'unit': units[j], 'bestPreRmspe': sc_search(Y, T0, X, j, pp, 2)[0]})
        out['placebo'] = pl
    return out

R['sc'] = {'scA': sc_ref('scA'), 'scB': sc_ref('scB', D['scB']['outcomePredictors'], placebo=False)}
try:   # pysyncon (MIT), information only
    from pysyncon import Dataprep, Synth
    d = D['scA']; T = len(d['outcomes'][0]); rows = []
    for i, u in enumerate(d['units']):
        for t in range(T):
            rows.append({'unit': u, 'time': t, 'y': d['outcomes'][i][t], **{k: v[i] for k, v in d['covariates'].items()}})
    df = pd.DataFrame(rows)
    dp = Dataprep(foo=df, predictors=list(d['covariates'].keys()), predictors_op='mean', time_predictors_prior=range(0, 15),
                  special_predictors=[('y', range(0, 15), 'mean')], dependent='y', unit_variable='unit', time_variable='time',
                  treatment_identifier='region A', controls_identifier=[u for u in d['units'] if u != 'region A'], time_optimize_ssr=range(0, 15))
    s = Synth(); s.fit(dataprep=dp, optim_method='Nelder-Mead', optim_initial='equal')
    Z0, Z1 = dp.make_outcome_mats(time_period=range(0, 15))
    R['sc']['pysyncon'] = {'preRmspe': float(np.sqrt(np.mean((Z1 - Z0 @ s.W) ** 2)))}
except Exception as ex:
    R['sc']['pysyncon'] = {'error': str(ex)[:200]}

# ---------------------------------------------------------------- 9.9
def design_var(Z, strata, psu, fpcN=None):
    """Z: n x k per-row variables -> k x k with-replacement stratified PSU variance"""
    Z = np.atleast_2d(np.asarray(Z, float).T).T if np.ndim(Z) == 1 else np.asarray(Z, float)
    df = pd.DataFrame(Z); df['h'] = strata; df['p'] = [f'{a}|{b}' for a, b in zip(strata, psu)]
    tot = df.groupby(['h', 'p']).sum()
    V = np.zeros((Z.shape[1], Z.shape[1]))
    for h, g in tot.groupby(level=0):
        zz = g.values; nh = len(zz); d = zz - zz.mean(0)
        f = 0 if fpcN is None else nh / fpcN[h]
        V += (1 - f) * nh / (nh - 1) * d.T @ d
    return V

def svmean(y, w, I):
    W = (w * I).sum(); m = (w * I * y).sum() / W; return m, w * I * (y - m) / W

A = D['svA']; Bd = D['svB']; Cd = D['svC']
def arr(S, k): return np.array(S[k], float)
ya, wa, sa, pa = arr(A, 'y'), arr(A, 'w'), A['strata'], A['clusters']
fpcA = {h: N for h, N in zip(A['strata'], A['fpc'])}
sv = {}
m, z = svmean(ya, wa, np.ones(len(ya))); v = design_var(z, sa, pa, fpcA)[0, 0]
sv['meanFpc'] = {'estimate': m, 'se': float(np.sqrt(v))}
dfA = len(set(zip(sa, pa))) - len(set(sa)); sv['dfA'] = dfA
doms = list(dict.fromkeys(A['dom']))
sv['domMean'] = []; sv['domTotal'] = []; sv['domProp'] = []
for dname in doms:
    I = np.array([x == dname for x in A['dom']], float)
    m, z = svmean(ya, wa, I); sv['domMean'].append({'domain': dname, 'estimate': m, 'se': float(np.sqrt(design_var(z, sa, pa)[0, 0]))})
    t = (wa * I * ya).sum(); sv['domTotal'].append({'domain': dname, 'estimate': t, 'se': float(np.sqrt(design_var(wa * I * ya, sa, pa)[0, 0]))})
    cats = list(dict.fromkeys(A['cat'])); rows = []
    for cn in cats:
        yc = np.array([x == cn for x in A['cat']], float); m, z = svmean(yc, wa, I)
        rows.append({'category': cn, 'estimate': m, 'se': float(np.sqrt(design_var(z, sa, pa)[0, 0]))})
    sv['domProp'].append({'domain': dname, 'categories': rows})
# a domain of whole PSUs (P0 and P1 of every stratum): the indicator method, and subsetting (wrong) for contrast
Ip = np.array([c in ('P0', 'P1') for c in pa], float); m, z = svmean(ya, wa, Ip)
mS, zS = svmean(ya[Ip == 1], wa[Ip == 1], np.ones(int(Ip.sum())))
sv['domPsu'] = {'estimate': m, 'se': float(np.sqrt(design_var(z, sa, pa)[0, 0])), 'subsetSe': float(np.sqrt(design_var(zS, np.array(sa)[Ip == 1], np.array(pa)[Ip == 1])[0, 0]))}
# subsetting (wrong) for contrast: the first domain's rows alone
I0 = np.array([x == doms[0] for x in A['dom']]); m, z = svmean(ya[I0], wa[I0], np.ones(I0.sum()))
sv['domMeanSubsetWrongSe'] = float(np.sqrt(design_var(z, np.array(sa)[I0], np.array(pa)[I0])[0, 0]))
try:
    from samplics.estimation import TaylorEstimator
    te = TaylorEstimator('mean'); te.estimate(y=ya, samp_weight=wa, stratum=np.array(sa), psu=np.array([f'{a}|{b}' for a, b in zip(sa, pa)]), domain=np.array(A['dom']))
    sv['samplicsDomMean'] = {str(k): float(te.stderror[k]) for k in te.stderror}
except Exception as ex:
    sv['samplicsDomMean'] = {'error': str(ex)[:200]}

def rep_var(est_fn, reps, factors, full):
    return float(sum(c * (est_fn(np.array(wr, float)) - full) ** 2 for wr, c in zip(reps, factors)))
def jkn_factors(rs):
    cnt = pd.Series(rs).value_counts(); return [(cnt[h] - 1) / cnt[h] for h in rs]
fa = jkn_factors(A['jknStrata'])
mfull = (wa * ya).sum() / wa.sum()
sv['jknMean'] = {'estimate': mfull, 'se': np.sqrt(rep_var(lambda wr: (wr * ya).sum() / wr.sum(), A['jknReplicates'], fa, mfull)), 'df': len(A['jknReplicates']) - len(set(A['jknStrata']))}
sv['jknDomMean'] = []
for dname in doms:
    I = np.array([x == dname for x in A['dom']], float); mf = (wa * I * ya).sum() / (wa * I).sum()
    sv['jknDomMean'].append({'domain': dname, 'estimate': mf, 'se': np.sqrt(rep_var(lambda wr: (wr * I * ya).sum() / (wr * I).sum(), A['jknReplicates'], fa, mf))})
yb_, wb_ = arr(Bd, 'y'), arr(Bd, 'w'); Rb = len(Bd['brrReplicates'])
mb = (wb_ * yb_).sum() / wb_.sum()
sv['brrMean'] = {'estimate': mb, 'se': np.sqrt(rep_var(lambda wr: (wr * yb_).sum() / wr.sum(), Bd['brrReplicates'], [1 / Rb] * Rb, mb)), 'df': Rb - 1}
sv['fayMean'] = {'estimate': mb, 'se': np.sqrt(rep_var(lambda wr: (wr * yb_).sum() / wr.sum(), Bd['fayReplicates'], [1 / (Rb * 0.25)] * Rb, mb))}
tb = (wb_ * yb_).sum(); sv['brrTotal'] = {'estimate': tb, 'se': np.sqrt(rep_var(lambda wr: (wr * yb_).sum(), Bd['brrReplicates'], [1 / Rb] * Rb, tb))}
cats = list(dict.fromkeys(Bd['cat'])); sv['fayProp'] = []
for cn in cats:
    yc = np.array([x == cn for x in Bd['cat']], float); pf = (wb_ * yc).sum() / wb_.sum()
    sv['fayProp'].append({'category': cn, 'estimate': pf, 'se': np.sqrt(rep_var(lambda wr: (wr * yc).sum() / wr.sum(), Bd['fayReplicates'], [1 / (Rb * 0.25)] * Rb, pf))})
# BRR with these Hadamard half-samples equals the Taylor variance for 2 PSUs per stratum (linear estimators): check for the total
mz = design_var(wb_ * yb_, Bd['strata'], Bd['clusters'])[0, 0]; sv['brrTotalTaylor'] = float(np.sqrt(mz))
yc_, wc_ = arr(Cd, 'y'), arr(Cd, 'w'); Rc = len(Cd['jk1Replicates']); mc = (wc_ * yc_).sum() / wc_.sum()
sv['jk1Mean'] = {'estimate': mc, 'se': np.sqrt(rep_var(lambda wr: (wr * yc_).sum() / wr.sum(), Cd['jk1Replicates'], [(Rc - 1) / Rc] * Rc, mc)), 'df': Rc - 1}
sv['jk1DomMean'] = []
for dname in list(dict.fromkeys(Cd['dom'])):
    I = np.array([x == dname for x in Cd['dom']], float); mf = (wc_ * I * yc_).sum() / (wc_ * I).sum()
    sv['jk1DomMean'].append({'domain': dname, 'estimate': mf, 'se': np.sqrt(rep_var(lambda wr: (wr * I * yc_).sum() / (wr * I).sum(), Cd['jk1Replicates'], [(Rc - 1) / Rc] * Rc, mf))})
try:
    from samplics.estimation import ReplicateEstimator
    re_ = ReplicateEstimator('brr', 'mean', fay_coef=0.5).estimate(y=yb_, samp_weight=wb_, rep_weights=np.array(Bd['fayReplicates']).T)
    sv['samplicsFay'] = float(re_.stderror);
    re2 = ReplicateEstimator('jackknife', 'mean').estimate(y=yc_, samp_weight=wc_, rep_weights=np.array(Cd['jk1Replicates']).T)
    sv['samplicsJk1'] = float(re2.stderror)
except Exception as ex:
    sv['samplicsRep'] = {'error': str(ex)[:200]}

def reg_fit(y, X, w, logistic):
    keep = w > 0
    if logistic:
        r = sm.GLM(y[keep], X[keep], family=sm.families.Binomial(), freq_weights=w[keep]).fit(tol=1e-14, maxiter=200)
    else:
        r = sm.WLS(y[keep], X[keep], weights=w[keep]).fit()
    return np.asarray(r.params)
def reg_taylor(y, X, w, strata, psu, logistic, fpcN=None):
    b = reg_fit(y, X, w, logistic); eta = X @ b
    mu = 1 / (1 + np.exp(-eta)) if logistic else eta; vv = mu * (1 - mu) if logistic else np.ones_like(mu)
    Ainv = np.linalg.inv((X * (w * vv)[:, None]).T @ X)
    U = X * (w * (y - mu))[:, None]
    V = Ainv @ design_var(U, strata, psu, fpcN) @ Ainv
    return b, V
def reg_rep(y, X, w, reps, factors, logistic):
    b = reg_fit(y, X, w, logistic); V = np.zeros((len(b), len(b)))
    for wr, c in zip(reps, factors):
        d = reg_fit(y, X, np.array(wr, float), logistic) - b; V += c * np.outer(d, d)
    return b, V
def reg_out(b, V, df):
    se = np.sqrt(np.diag(V)); t = b / se
    return {'b': b.tolist(), 'se': se.tolist(), 'p': (2 * stats.t.sf(np.abs(t), df)).tolist(), 'df': df}
XA = np.column_stack([np.ones(len(ya)), arr(A, 'x1'), arr(A, 'x2')])
sv['lin'] = reg_out(*reg_taylor(ya, XA, wa, sa, pa, False), dfA - 2)
sv['linFpc'] = reg_out(*reg_taylor(ya, XA, wa, sa, pa, False, fpcA), dfA - 2)
sv['logit'] = reg_out(*reg_taylor(arr(A, 'yb'), XA, wa, sa, pa, True), dfA - 2)
sv['linJkn'] = reg_out(*reg_rep(ya, XA, wa, A['jknReplicates'], fa, False), len(A['jknReplicates']) - len(set(A['jknStrata'])) - 2)
XB = np.column_stack([np.ones(len(yb_)), arr(Bd, 'x1'), arr(Bd, 'x2')])
sv['fayLogit'] = reg_out(*reg_rep(arr(Bd, 'yb'), XB, wb_, Bd['fayReplicates'], [1 / (Rb * 0.25)] * Rb, True), Rb - 1 - 2)
XC = np.column_stack([np.ones(len(yc_)), arr(Cd, 'x1')])
sv['jk1Lin'] = reg_out(*reg_rep(yc_, XC, wc_, Cd['jk1Replicates'], [(Rc - 1) / Rc] * Rc, False), Rc - 1 - 1)
R['sv'] = json.loads(json.dumps(sv, default=float))

# ---------------------------------------------------------------- 13.12
def lr_ci(est, se2, zero, z):
    return None if zero else [float(np.exp(np.log(est) - z * np.sqrt(se2))), float(np.exp(np.log(est) + z * np.sqrt(se2)))]
da = []
z = stats.norm.ppf(0.975)
for t in D['daTables']:
    tp, fp, fn, tn = t['tp'], t['fp'], t['fn'], t['tn']; n1, n0 = tp + fn, tn + fp
    row = {}
    for meth, key in (('wilson', 'wilson'), ('beta', 'exact')):
        row[key] = {nm: [float(v) for v in proportion_confint(k, n, 0.05, method=meth)] for nm, k, n in
                    (('sensitivity', tp, n1), ('specificity', tn, n0), ('ppv', tp, tp + fp), ('npv', tn, tn + fn), ('accuracy', tp + tn, n1 + n0)) if n > 0}
    se, sp = tp / n1, tn / n0
    row['lrPositive'] = lr_ci(se / (1 - sp) if sp < 1 else 1, 1 / max(tp, 1) - 1 / n1 + 1 / max(fp, 1) - 1 / n0, tp == 0 or fp == 0, z)
    row['lrNegative'] = lr_ci((1 - se) / sp if se < 1 else 1, 1 / max(fn, 1) - 1 / n1 + 1 / max(tn, 1) - 1 / n0, fn == 0 or tn == 0, z)
    row['dor'] = lr_ci(tp * tn / (fp * fn) if fp * fn else 1, sum(1 / max(c, 1) for c in (tp, fp, fn, tn)), 0 in (tp, fp, fn, tn), z)
    p = 0.05
    if 0 < se < 1 and 0 < sp < 1:
        lp = np.log(p / (1 - p)) + np.log(se) - np.log(1 - sp); vp = (1 - se) / (se * n1) + sp / ((1 - sp) * n0)
        ln = np.log((1 - p) / p) + np.log(sp) - np.log(1 - se); vn = (1 - sp) / (sp * n0) + se / ((1 - se) * n1)
        ex = lambda x: float(1 / (1 + np.exp(-x)))
        row['atPrev'] = {'ppv': [ex(lp), ex(lp - z * np.sqrt(vp)), ex(lp + z * np.sqrt(vp))], 'npv': [ex(ln), ex(ln - z * np.sqrt(vn)), ex(ln + z * np.sqrt(vn))]}
    else:
        row['atPrev'] = None
    row['ppvBayes'] = se * p / (se * p + (1 - sp) * (1 - p))
    da.append(row)
R['da'] = da

def incon(score, outcome, positive, validity, lower=False):
    s = -np.array(score, float) if lower else np.array(score, float)
    pos = np.array([o == positive for o in outcome]); m, k0 = pos.sum(), (~pos).sum()
    th = list(np.unique(s)) + [np.inf]
    Se = [np.mean(s[pos] >= t) for t in th]; Sp = [np.mean(s[~pos] < t) for t in th]
    L = max(t for t, v in zip(th, Se) if v >= validity); U = min(t for t, v in zip(th, Sp) if v >= validity)
    ov = L < U
    zone = np.where(s >= U, 2, 0) if not ov else np.where(s < L, 0, np.where(s < U, 1, 2))
    cnt = {nm: [int(((zone == zz) & pos).sum()), int(((zone == zz) & ~pos).sum())] for zz, nm in ((0, 'below'), (1, 'inconclusive'), (2, 'above'))}
    back = lambda v: None if v == np.inf else float(-v if lower else v)
    return {'lower': back(L), 'upper': back(U), 'overlap': bool(ov), 'counts': cnt, 'shareInconclusive': float((zone == 1).mean())}
R['ir'] = {'A': [incon(D['irA']['score'], D['irA']['outcome'], 'disease', v) for v in (0.8, 0.9, 0.95)],
           'B': incon(D['irB']['score'], D['irB']['outcome'], 'disease', 0.85, lower=True)}

h = D['hanley']; ab, no = np.array(h['abnormal'], float), np.array(h['normal'], float)
psi = (ab[:, None] > no[None, :]) + 0.5 * (ab[:, None] == no[None, :])
V10, V01 = psi.mean(1), psi.mean(0)
R['hanley'] = {'aucPublished': 0.893, 'auc': float(roc_auc_score(np.r_[np.ones(len(ab)), np.zeros(len(no))], np.r_[ab, no])),
               'seDeLong': float(np.sqrt(V10.var(ddof=1) / len(ab) + V01.var(ddof=1) / len(no)))}

# ---------------------------------------------------------------- 13.15
def rcs(x, t):
    k = len(t); c = lambda v: np.where(v > 0, v ** 3, 0.0); cols = [x]
    for j in range(k - 2):
        cols.append((c(x - t[j]) - c(x - t[k - 2]) * (t[k - 1] - t[j]) / (t[k - 1] - t[k - 2]) + c(x - t[k - 1]) * (t[k - 2] - t[j]) / (t[k - 1] - t[k - 2])) / (t[k - 1] - t[0]) ** 2)
    return np.column_stack(cols)
QS = {3: [0.1, 0.5, 0.9], 4: [0.05, 0.35, 0.65, 0.95], 5: [0.05, 0.275, 0.5, 0.725, 0.95]}
p = np.array(D['ppA']['risk']); y = np.array(D['ppA']['outcome'], float); lp = np.log(p / (1 - p))
R['smooth'] = {}
for k in (3, 4, 5):
    t = np.quantile(lp, QS[k]); Xs = sm.add_constant(rcs(lp, t))
    r = sm.GLM(y, Xs, family=sm.families.Binomial()).fit(tol=1e-14, maxiter=200)
    pc = r.fittedvalues; d = np.abs(pc - p)
    g = np.linspace(lp.min(), lp.max(), 50); cg = 1 / (1 + np.exp(-(sm.add_constant(rcs(g, t), has_constant='add') @ r.params)))
    R['smooth'][str(k)] = {'ici': float(d.mean()), 'e50': float(np.median(d)), 'e90': float(np.quantile(d, 0.9)), 'emax': float(d.max()),
                           'curve10': [float(cg[10]), float(cg[40])]}

M32 = 0xffffffff
def rotl(x, k): return ((x << k) | (x >> (32 - k))) & M32
class Xoshiro:
    def __init__(self, seed):
        a = seed & M32; st = []
        for _ in range(4):
            a = (a + 0x9e3779b9) & M32; zz = a ^ (a >> 16); zz = (zz * 0x21f0aaad) & M32; zz ^= zz >> 15; zz = (zz * 0x735a2d97) & M32; zz ^= zz >> 15; st.append(zz)
        self.s = st
    def next(self):
        s = self.s; out = (rotl((s[1] * 5) & M32, 7) * 9) & M32; t = (s[1] << 9) & M32
        s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 11); return out
    def below(self, n):
        lim = 2 ** 32 - (2 ** 32 % n)
        while True:
            x = self.next()
            if x < lim: return x % n

def perf(lpv, yv):
    pv = 1 / (1 + np.exp(-lpv)); r = sm.Logit(yv, sm.add_constant(lpv)).fit(disp=0, method='newton', tol=1e-14, maxiter=100)
    return {'c': roc_auc_score(yv, pv), 'intercept': r.params[0], 'slope': r.params[1], 'brier': np.mean((pv - yv) ** 2)}
R['pv'] = {}
for key in ('pvA', 'pvB'):
    d = D[key]; yv = np.array(d['outcome'], float); X = sm.add_constant(np.column_stack(list(d['predictors'].values())))
    n = len(yv); b = sm.Logit(yv, X).fit(disp=0, method='newton', tol=1e-14, maxiter=100).params
    app = perf(X @ b, yv); rng = Xoshiro(d['seed']); opt = {k: 0.0 for k in app}; used = 0
    for _ in range(d['B']):
        idx = np.array([rng.below(n) for _ in range(n)])
        yb = yv[idx]
        if yb.min() == yb.max(): continue
        try: bb = sm.Logit(yb, X[idx]).fit(disp=0, method='newton', tol=1e-14, maxiter=100).params
        except Exception: continue
        pa, pt = perf(X[idx] @ bb, yb), perf(X @ bb, yv)
        for k in opt: opt[k] += pa[k] - pt[k]
        used += 1
    R['pv'][key] = {'used': used, 'apparent': {k: float(v) for k, v in app.items()}, 'optimism': {k: float(v / used) for k, v in opt.items()}, 'coef': b.tolist()}

json.dump(R, open(OUT, 'w'), indent=1, default=float)
print('written', OUT)
