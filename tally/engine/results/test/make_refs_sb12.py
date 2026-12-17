# References for statistics batch 12 (8 Dec 2026): sb12.test.mjs reads refs-sb12.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from SciPy, statsmodels and NumPy, independently of the JavaScript.
# Run: <venv>/bin/python make_refs_sb12.py   (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0)
import json, math, os
import numpy as np
from scipy import stats, optimize
from statsmodels.stats.diagnostic import normal_ad

R = {}

# 1.20 distribution fit report
x = np.array([2.1, 3.4, 1.9, 5.6, 2.8, 4.4, 3.1, 2.2, 6.8, 3.9, 2.6, 3.3, 4.9, 1.5, 2.9, 3.7, 2.4, 8.1, 3.0, 2.7])
n = len(x)
fams = {
    'normal': (stats.norm, {}, lambda p: {'mean': p[0], 'sd': p[1]}),
    'lognormal': (stats.lognorm, {'floc': 0}, lambda p: {'meanlog': math.log(p[2]), 'sdlog': p[0]}),
    'exponential': (stats.expon, {'floc': 0}, lambda p: {'scale': p[1]}),
    'gamma': (stats.gamma, {'floc': 0}, lambda p: {'shape': p[0], 'scale': p[2]}),
    'weibull': (stats.weibull_min, {'floc': 0}, lambda p: {'shape': p[0], 'scale': p[2]}),
    'logistic': (stats.logistic, {}, lambda p: {'location': p[0], 'scale': p[1]}),
    'gumbel': (stats.gumbel_r, {}, lambda p: {'location': p[0], 'scale': p[1]}),
    'gumbel_min': (stats.gumbel_l, {}, lambda p: {'location': p[0], 'scale': p[1]}),
}
out = {}
for name, (d, kw, named) in fams.items():
    p = d.fit(x, **kw)
    # polish the fit: maximise the log-likelihood again from SciPy's answer (Nelder-Mead on the free parameters, tight)
    free = [i for i in range(len(p)) if not (kw.get('floc') is not None and i == len(p) - 2)]
    def nll(v):
        q = list(p)
        for j, i in enumerate(free): q[i] = v[j]
        if q[-1] <= 0 or (len(q) == 3 and q[0] <= 0): return 1e300
        return -np.sum(d.logpdf(x, *q))
    m = optimize.minimize(nll, [p[i] for i in free], method='Nelder-Mead', options={'xatol': 1e-13, 'fatol': 1e-15, 'maxiter': 20000, 'maxfev': 40000})
    q = list(p)
    for j, i in enumerate(free): q[i] = m.x[j]
    ll = float(np.sum(d.logpdf(x, *q)))
    k = len(free)
    ks = stats.kstest(x, d.cdf, args=tuple(q)).statistic
    fx = np.sort(x); i = np.arange(1, n + 1)
    # A^2 at the polished parameters (D'Agostino and Stephens 1986 eq. 4.2), and SciPy's own goodness_of_fit statistic
    ad = float(-n - np.sum((2 * i - 1) * (d.logcdf(fx, *q) + d.logsf(fx[::-1], *q))) / n)
    gof = stats.goodness_of_fit(d, x, known_params={'loc': 0} if 'floc' in kw else None, statistic='ad', n_mc_samples=99, rng=1)
    out[name] = {'parameters': {kk: float(v) for kk, v in named(q).items()}, 'll': ll, 'aic': 2 * k - 2 * ll, 'bic': k * math.log(n) - 2 * ll,
                 'ks': float(ks), 'ad': ad, 'adScipy': float(gof.statistic)}
ad2, pval = normal_ad(x)
out['normal']['adCase3'] = float(ad2); out['normal']['p'] = float(pval)
out['normal']['andersonNorm'] = float(stats.anderson(x, 'norm', method='interpolate').statistic)
out['exponential']['andersonExpon'] = float(stats.anderson(x, 'expon', method='interpolate').statistic)
pp = (np.arange(1, n + 1) - 0.375) / (n + 0.25)
out['weibull']['expected'] = list(map(float, stats.weibull_min.ppf(pp, out['weibull']['parameters']['shape'], 0, out['weibull']['parameters']['scale'])))
out['gamma']['expected'] = list(map(float, stats.gamma.ppf(pp, out['gamma']['parameters']['shape'], 0, out['gamma']['parameters']['scale'])))
R['distfit'] = {'x': list(map(float, x)), 'fams': out}

# 1.23 stem-and-leaf (Velleman and Hoaglin's line count, decimal arithmetic) and symmetry-plot points
from decimal import Decimal, ROUND_DOWN
def stem_leaf(vals, width=None):
    n = len(vals); D = [Decimal(repr(v)) for v in vals]
    if width is None:
        L = max(1, math.floor(10 * math.log10(n))); w = (max(D) - min(D)) / L
        k = w.adjusted()   # exponent of the leading digit
        cands = [Decimal(c) * Decimal(10) ** kk for kk in (k, k + 1) for c in (1, 2, 5)]
        W = min(c for c in cands if c >= w)
    else:
        W = Decimal(repr(width))
    lead = int(W.normalize().as_tuple().digits[0]); k = W.adjusted()
    unit = Decimal(10) ** (k - 1) if lead == 1 else Decimal(10) ** k
    lps = 1 if lead == 1 else 10 // lead
    lines = {}
    for d in D:
        a = int((abs(d) / unit).quantize(Decimal(1), rounding=ROUND_DOWN))
        stem, leaf = divmod(a, 10); part = leaf // (10 // lps)
        key = (-(stem * lps + part) - 1) if d < 0 else stem * lps + part
        lines.setdefault(key, []).append(leaf)
    out = []
    for key in range(min(lines), max(lines) + 1):
        neg = key < 0; line = -key - 1 if neg else key
        out.append({'stem': ('-' if neg else '') + str(line // lps), 'part': line % lps, 'leaves': sorted(lines.get(key, []))})
    return {'lineWidth': float(W), 'leafUnit': float(unit), 'lines': out}
sl1 = [12.3, 15.8, 21.4, 22.0, 23.9, 27.5, 31.2, 33.3, 34.1, 38.6, 41.0, 44.4, 47.7, 52.9, 18.1, 26.6, 29.2, 35.5, 36.8, 2.1]
sl2 = [-0.3, 0.3, -1.25, 1.7, 0.05, -0.04, 2.6, -2.2, 0.9, 1.1, 0.0, -0.7]
sl3 = list(range(100, 300, 7))
R['stem'] = {'cases': [{'x': v, 'w': w, **stem_leaf(v, w)} for v, w in [(sl1, None), (sl2, None), (sl2, 0.5), (sl3, None), (sl1, 2)]]}
sy = np.sort(np.array(sl1)); m = np.median(sy); h = len(sy) // 2
R['symplot'] = {'x': sl1, 'median': float(m), 'below': list(map(float, m - sy[:h])), 'above': list(map(float, sy[::-1][:h] - m))}

# 1.25 spread versus level
rng = np.random.default_rng(12)
groups = [list(map(float, np.round(rng.lognormal(mu, 0.5, size=sz), 3))) for mu, sz in [(0.5, 9), (1.2, 12), (2.0, 8), (2.7, 11), (3.1, 10)]]
def hinge(v):
    v = sorted(v); n = len(v); m = (n + 1) // 2
    return float(np.median(v[:m])), float(np.median(v[n - m:]))
res = {}
for how in ['weighted', 'hinges', 'sd']:
    lv = [float(np.median(g)) for g in groups]
    if how == 'weighted': sp = [float(np.diff(np.percentile(g, [25, 75], method='weibull'))[0]) for g in groups]
    elif how == 'hinges': sp = [hinge(g)[1] - hinge(g)[0] for g in groups]
    else: sp = [float(np.std(g, ddof=1)) for g in groups]
    lr = stats.linregress(np.log(lv), np.log(sp))
    res[how] = {'level': lv, 'spread': sp, 'slope': float(lr.slope), 'intercept': float(lr.intercept), 'power': float(1 - lr.slope)}
R['spread'] = {'groups': groups, **res}

# 1.17 multiple-response sets, counted with collections.Counter
from collections import Counter
rng = np.random.default_rng(117)
N = 40
dich = {nm: [int(v) for v in rng.integers(0, 2, N)] for nm in ['news', 'radio', 'web', 'friends']}
dich['news'][3] = None
for r in (5, 17):
    for nm in dich: dich[nm][r] = 0
grp = [['a', 'b', 'c'][i % 3] for i in range(N)]; grp[7] = None
codes = ['red', 'blue', 'green', 'amber']
cat = [[codes[v] if v < 4 else None for v in rng.integers(0, 6, N)] for _ in range(3)]
def mr(sets, rows, exclude=True):
    c = Counter(); valid = 0
    for r in rows:
        s = sets[r]; valid += bool(s); c.update(s)
    tot = sum(c.values()); base = valid if exclude else len(rows)
    return {'validCases': valid, 'totalResponses': tot, 'counts': c, 'base': base}
dsets = [{nm for nm in dich if dich[nm][r] == 1} for r in range(N)]
csets = [{cat[j][r] for j in range(3) if cat[j][r] is not None} for r in range(N)]
def pack(res, order):
    return {'validCases': res['validCases'], 'totalResponses': res['totalResponses'], 'base': res['base'],
            'responses': [res['counts'][k] for k in order], 'pctResp': [100 * res['counts'][k] / res['totalResponses'] for k in order],
            'pctCases': [100 * res['counts'][k] / res['base'] for k in order]}
dorder = list(dich); corder = sorted({v for col in cat for v in col if v is not None})
R['mr'] = {'dich': dich, 'group': grp, 'cat': cat,
           'dAll': pack(mr(dsets, range(N)), dorder), 'dAllInclude': pack(mr(dsets, range(N), False), dorder),
           'dBy': {g: pack(mr(dsets, [r for r in range(N) if grp[r] == g]), dorder) for g in ['a', 'b', 'c']},
           'cAll': pack(mr(csets, range(N)), corder), 'corder': corder}

# 1.14 impossible-value rules
ages = [34, 51, -2, 29, 130, 45.5, None, 'x', 61, 0]
sex = ['F', 'M', 'F', 'f', 'M', None, 'F', 'X', 'M', 'F']
ids = ['A12', 'B07', 'A1-3', 'C99', 'a12', 'B08', 'B09', 'Z00', 'A_1', 'C10']
rules = [{'column': 'age', 'min': 0, 'max': 120, 'integer': True}, {'column': 'sex', 'allowed': ['F', 'M']},
         {'column': 'id', 'characters': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 'name': 'id letters'}]
def apply(rule, vals):
    out = []
    for i, v in enumerate(vals):
        if v is None: continue
        ch = []
        if 'min' in rule or 'max' in rule or rule.get('integer'):
            if not isinstance(v, (int, float)) or isinstance(v, bool): ch.append('not_a_number')
            else:
                if 'min' in rule and v < rule['min']: ch.append('below_min')
                if 'max' in rule and v > rule['max']: ch.append('above_max')
                if rule.get('integer') and v != int(v): ch.append('not_integer')
        if 'allowed' in rule and v not in rule['allowed']: ch.append('not_allowed')
        if 'characters' in rule and any(c not in rule['characters'] for c in str(v)): ch.append('bad_characters')
        if ch: out.append({'row': i + 1, 'checks': ch})
    return out
cols = {'age': ages, 'sex': sex, 'id': ids}
# 11.5 CFU: FDA BAM chapter 3 worked example (1:100 plates 232 and 244, 1:1000 plates 33 and 28: 537 / 0.022 = 24,409,
# reported 24,000) and a hand-worked ISO 7218 sum (one plate each, 1:100 168 and 1:1000 14: 182 / (1.1 x 0.01)).
def poisson_ci(C, W, level=0.95):
    a = 1 - level
    lo = 0.0 if C == 0 else stats.chi2.ppf(a / 2, 2 * C) / 2
    return [float(lo / W), float(stats.chi2.ppf(1 - a / 2, 2 * C + 2) / 2 / W)]
R['cfu'] = {'bam': {'plates': [{'dilution': 0.01, 'count': 232}, {'dilution': 0.01, 'count': 244}, {'dilution': 0.001, 'count': 33}, {'dilution': 0.001, 'count': 28},
                                {'dilution': 0.0001, 'count': 2}, {'dilution': 0.0001, 'count': 4}],
                    'cfu': 537 / 0.022, 'reported': 24000, 'ci': poisson_ci(537, 0.022)},
            'iso': {'plates': [{'dilution': 0.1, 'count': 'tntc'}, {'dilution': 0.01, 'count': 168}, {'dilution': 0.001, 'count': 14}],
                    'cfu': 182 / (1.1 * 0.01), 'reported': 17000, 'ci': poisson_ci(182, 0.011)}}
# OD calibration: OLS by statsmodels, the inverse prediction limits as the roots of
# (y0 - a - b u)^2 - t^2 s^2 (1/m + 1/n + (u - ubar)^2 / Suu) = 0 by numpy.roots
import statsmodels.api as sm
cells = np.array([0.5, 1, 2, 4, 6, 8, 10, 12]) * 1e8
od = np.array([0.061, 0.118, 0.231, 0.452, 0.688, 0.905, 1.122, 1.35])
def invpred(u, y, y0s, level=0.95):
    fit = sm.OLS(y, sm.add_constant(u)).fit(); a, b = fit.params; n = len(u); s2 = fit.scale
    t = stats.t.ppf(1 - (1 - level) / 2, n - 2); ub = u.mean(); suu = ((u - ub) ** 2).sum()
    res = []
    for y0s_ in y0s:
        m = len(y0s_); y0 = np.mean(y0s_)
        # expand: (y0 - a)^2 - 2 b (y0 - a) u + b^2 u^2 - t^2 s2 (1/m + 1/n) - t^2 s2 (u^2 - 2 ub u + ub^2) / suu
        c2 = b * b - t * t * s2 / suu
        c1 = -2 * b * (y0 - a) + 2 * t * t * s2 * ub / suu
        c0 = (y0 - a) ** 2 - t * t * s2 * (1 / m + 1 / n) - t * t * s2 * ub * ub / suu
        r = np.sort(np.roots([c2, c1, c0]).real)
        res.append({'est': float((y0 - a) / b), 'ci': list(map(float, r))})
    return {'a': float(a), 'b': float(b), 's': float(np.sqrt(s2)), 'r2': float(fit.rsquared), 'unknowns': res}
unk = [[0.5], [0.80, 0.83, 0.79], [0.07]]
R['od'] = {'x': list(cells), 'y': list(od), 'unknowns': unk, 'linear': invpred(cells, od, unk)}
lg = invpred(np.log10(cells), od, unk)
lg['est'] = [10 ** v['est'] for v in lg['unknowns']]; lg['ci'] = [[10 ** c for c in v['ci']] for v in lg['unknowns']]
R['od']['log'] = lg
R['rules'] = {'columns': [{'name': k, 'values': v} for k, v in cols.items()], 'rules': rules, 'flags': [apply(r, cols[r['column']]) for r in rules]}

# 10.15 benchmark dose (Hill exponent at most 18, as US EPA BMDS). Natural parameters; the fit by L-BFGS-B from a grid of starts polished by Nelder-Mead; the profile
# at a given BMD by SLSQP with the BMD written as an equality constraint (not a reparametrisation), from the fit and from
# the fit with each parameter halved or doubled; limits by brentq.
from scipy.special import expit, logit
CHI = stats.chi2.ppf(0.90, 1)
def best_of(fun, starts, bounds):
    best = None
    for s in starts:
        r = optimize.minimize(fun, s, method='L-BFGS-B', bounds=bounds, options={'ftol': 1e-15, 'gtol': 1e-12, 'maxiter': 10000})
        r = optimize.minimize(fun, r.x, method='Nelder-Mead', options={'xatol': 1e-12, 'fatol': 1e-14, 'maxiter': 40000, 'maxfev': 80000})
        if best is None or r.fun < best.fun: best = r
    return best
def profile_limits(nll, bmd_of, xhat, bounds):
    llmax = -nll(xhat); lb_hat = math.log(bmd_of(xhat))
    def prof(lb):
        best = None
        cons = {'type': 'eq', 'fun': lambda p: math.log(max(bmd_of(p), 1e-300)) - lb}
        for s in [xhat] + [[v * f if i == j else v for i, v in enumerate(xhat)] for j in range(len(xhat)) for f in (0.5, 2)]:
            s = np.clip(s, [b[0] if b[0] is not None else -np.inf for b in bounds], [b[1] if b[1] is not None else np.inf for b in bounds])
            r = optimize.minimize(nll, s, method='SLSQP', constraints=[cons], bounds=bounds, options={'ftol': 1e-15, 'maxiter': 2000})
            if r.success and abs(cons['fun'](r.x)) < 1e-9 and (best is None or r.fun < best.fun): best = r
        return -best.fun
    f = lambda lb: 2 * (llmax - prof(lb)) - CHI
    lo = optimize.brentq(f, lb_hat - 3, lb_hat, xtol=1e-12)
    hi = optimize.brentq(f, lb_hat, lb_hat + 3, xtol=1e-12)
    return math.exp(lo), math.exp(hi)
qd = np.array([0, 10, 30, 100, 300.]); qn = np.array([50] * 5); qy = np.array([2, 5, 13, 30, 45])
def q_nll(p):
    g, a, b = p
    P = np.where(qd > 0, g + (1 - g) * expit(a + b * np.log(np.where(qd > 0, qd, 1))), g)
    P = np.clip(P, 1e-300, 1 - 1e-16)
    return -np.sum(qy * np.log(P) + (qn - qy) * np.log1p(-P))
q_bmd = lambda p: math.exp(min(700.0, (logit(0.1) - p[1]) / p[2]))
qb = [(1e-9, 0.999), (-50, 50), (1e-3, 50)]
qfit = best_of(q_nll, [[0.05, a, b] for a in (-8, -5, -2) for b in (0.5, 1, 2)], qb)
qlo, qhi = profile_limits(q_nll, q_bmd, qfit.x, qb)
R['bmdQ'] = {'groups': [{'dose': float(d), 'n': int(n), 'affected': int(y)} for d, n, y in zip(qd, qn, qy)],
             'bmd': q_bmd(qfit.x), 'bmdl': qlo, 'bmdu': qhi, 'll': float(-qfit.fun), 'g': float(qfit.x[0]), 'a': float(qfit.x[1]), 'b': float(qfit.x[2])}
cd = np.array([0, 3, 10, 30, 100, 300.]); cm = np.array([10.2, 10.0, 9.1, 7.6, 6.1, 5.6]); cs = np.array([1.1, 1.0, 1.2, 0.9, 1.0, 0.8]); cn = np.array([10] * 6)
def c_nll(p, d=cd, m=cm, s=cs, n=cn):
    a, c, h, k = p
    mu = a + c * np.where(d > 0, (d / k) ** h / (1 + (d / k) ** h), 0)
    rss = np.sum((n - 1) * s ** 2 + n * (m - mu) ** 2); N = n.sum()
    return N / 2 * (math.log(2 * math.pi * rss / N) + 1)
def c_bmd(p, q=0.05):
    a, c, h, k = p; r = q * abs(a) / abs(c)
    return k * (r / (1 - r)) ** (1 / h) if r < 1 else float('nan')
cb = [(None, None), (-100, -0.6), (0.05, 18), (0.01, 1e4)]
cfit = best_of(c_nll, [[10, c, h, k] for c in (-5, -8) for h in (1, 2) for k in (10, 50)], cb)
clo, chi_ = profile_limits(c_nll, c_bmd, cfit.x, cb)
R['bmdC'] = {'groups': [{'dose': float(d), 'mean': float(m), 'sd': float(s), 'n': int(n)} for d, m, s, n in zip(cd, cm, cs, cn)],
             'bmd': c_bmd(cfit.x), 'bmdl': clo, 'bmdu': chi_, 'll': float(-cfit.fun), 'params': list(map(float, cfit.x))}
# the same model from one value per subject (the log-likelihood depends on the dose means and sums of squares only)
rng = np.random.default_rng(1015)
sd_ = np.concatenate([np.full(8, d) for d in cd]); sy_ = np.round(np.concatenate([rng.normal(m, 1.0, 8) for m in cm]), 2)
gm = np.array([sy_[sd_ == d].mean() for d in cd]); gs = np.array([sy_[sd_ == d].std(ddof=1) for d in cd]); gn = np.array([8] * 6)
sfun = lambda p: c_nll(p, cd, gm, gs, gn)
sfit = best_of(sfun, [[10, c, h, k] for c in (-5, -8) for h in (1, 2) for k in (10, 50)], [(None, None), (-100, -0.6), (0.05, 18), (0.01, 1e4)])
slo, shi = profile_limits(sfun, c_bmd, sfit.x, [(None, None), (-100, -0.6), (0.05, 18), (0.01, 1e4)])
R['bmdS'] = {'dose': list(map(float, sd_)), 'response': list(map(float, sy_)), 'bmd': c_bmd(sfit.x), 'bmdl': slo, 'bmdu': shi, 'll': float(-sfit.fun)}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb12.json'), 'w') as f:
    json.dump(R, f, indent=1)
