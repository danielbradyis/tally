# Job last-routes (6 Dec 2026): the data and reference answers of tests/last-routes.test.mjs.
# Written from the published methods and the statsmodels documentation, never from Tally's code.
#  crossover3 with shared holders: one mean per holder and period, then OLS mean ~ holder + period + condition
#    (statsmodels OLS, the same least squares as R lm; Turner and others 2007, Arnup and others 2017).
#  coxinteraction against each control in turn: statsmodels PHReg (ties "efron") on the line and one control at a time,
#    time ~ given + line + given:line; the likelihood-ratio test of the interaction and its profile-likelihood 95% interval
#    (as R survival coxph with an LR test and a profile interval). The intersection-union rule (Berger 1982) is applied on top.
# Run from tally/tests/: python3 last-routes-refs.py > last-routes-refs.json    (statsmodels 0.15, NumPy, SciPy)
# MIT License, Copyright (c) 2026 Daniel Brady.
import json
import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from statsmodels.duration.hazard_regression import PHReg
from scipy import stats, optimize

rng = np.random.default_rng(20261206)

# ---- crossover3, shared holders: 6 holders in the 6 orders of A, B, C; 3 flies a holder and period (one holder-period has 2)
orders = ['ABC', 'BCA', 'CAB', 'ACB', 'BAC', 'CBA']
eff = {'A': 0.0, 'B': 0.8, 'C': 1.5}
rows = []
for h, o in enumerate(orders):
    hb = rng.normal(0, 0.6)
    for p, c in enumerate(o):
        pb = rng.normal(0, 0.3)
        n = 2 if (h == 3 and p == 1) else 3
        for i in range(n):
            rows.append({'holder': 'V%d' % (h + 1), 'fly': 'V%d-%d' % (h + 1, i + 1), 'cond': c, 'period': p + 1,
                         'y': round(10 + hb + pb + 0.2 * p + eff[c] + rng.normal(0, 0.5), 2)})
d = pd.DataFrame(rows)
m = d.groupby(['holder', 'period', 'cond'], as_index=False)['y'].mean()
fit = smf.ols('y ~ C(holder) + C(period) + C(cond)', data=m).fit()
aov = __import__('statsmodels.api', fromlist=['stats']).stats.anova_lm(fit, typ=2)
F = float(aov.loc['C(cond)', 'F']); df1 = int(aov.loc['C(cond)', 'df']); df2 = int(fit.df_resid); P = float(aov.loc['C(cond)', 'PR(>F)'])
names = list(fit.params.index)
def contrast(a, b):   # a minus b
    v = np.zeros(len(names))
    for c, s in ((a, 1), (b, -1)):
        if c != 'A': v[names.index('C(cond)[T.%s]' % c)] += s
    t = fit.t_test(v)
    ci = t.conf_int(0.05)[0]
    return {'of': [a, b], 'est': float(t.effect[0]), 'se': float(t.sd[0][0]), 'p': float(t.pvalue), 'ci': [float(ci[0]), float(ci[1])]}
# The main P and the pairs as crossover3 gives them (the standing rule, job last-routes 6 Dec 2026), worked by hand with NumPy:
# S = the OLS residuals' covariance between conditions (each holder's residuals by condition, summed over holders, divided by
# nu = residual df / (k - 1)); Greenhouse-Geisser epsilon = tr(M)^2 / ((k - 1) tr(M^2)) with M = H S H' on orthonormal
# contrasts H; F on epsilon-scaled df. Each pair: the OLS estimate, SE^2 = sum over holders of w_h' S w_h with w the
# weights X (X'X)^-1 c of that holder's readings by condition, t on nu df (Box 1954; Greenhouse and Geisser 1959).
X = np.asarray(fit.model.exog); res = np.asarray(fit.resid); k = 3; nu = fit.df_resid / (k - 1)
S = np.zeros((k, k))
for h in m.holder.unique():
    idx = np.where(m.holder.values == h)[0]; e = np.zeros(k)
    for i in idx: e['ABC'.index(m.cond.values[i])] = res[i]
    S += np.outer(e, e) / nu
H = np.array([[1 / np.sqrt(2), -1 / np.sqrt(2), 0], [1 / np.sqrt(6), 1 / np.sqrt(6), -2 / np.sqrt(6)]])
M = H @ S @ H.T; eps = min(1.0, max(1 / (k - 1), np.trace(M) ** 2 / ((k - 1) * np.trace(M @ M))))
pGG = float(stats.f.sf(F, eps * df1, eps * df2))
XtXi = np.linalg.inv(X.T @ X)
def gg_pair(a, b):
    c = np.zeros(len(names))
    for cc, sg in ((a, 1), (b, -1)):
        if cc != 'A': c[names.index('C(cond)[T.%s]' % cc)] += sg
    est = float(c @ fit.params.values); w = X @ XtXi @ c; se2 = 0.0
    for h in m.holder.unique():
        idx = np.where(m.holder.values == h)[0]; wh = np.zeros(k)
        for i in idx: wh['ABC'.index(m.cond.values[i])] = w[i]
        se2 += wh @ S @ wh
    se = np.sqrt(se2); q = stats.t.ppf(0.975, nu)
    return {'of': [a, b], 'est': est, 'se': float(se), 'df': float(nu), 'ci': [est - q * se, est + q * se], 'p': float(2 * stats.t.sf(abs(est / se), nu))}
c3gg = {'epsilon': float(eps), 'df': [eps * df1, eps * df2], 'p': pGG, 'pairs': [gg_pair('B', 'A'), gg_pair('C', 'A'), gg_pair('C', 'B')]}
c3 = {'gg': c3gg, 'rows': rows, 'holderMeans': m.to_dict('records'), 'F': F, 'df': [df1, df2], 'p': P,
      'pairs': [contrast('B', 'A'), contrast('C', 'A'), contrast('C', 'B')], 'holders': 6}

# ---- coxinteraction, the line against 2 controls in turn (no holders)
def surv(n, rate):
    t = rng.exponential(1 / rate, n); cens = rng.uniform(5, 25, n)
    return np.round(np.minimum(t, cens) + 0.01, 2), (t <= cens).astype(int)
cx = []
for line, base, drug in (('mut', 0.10, 2.6), ('ctrlA', 0.09, 1.1), ('ctrlB', 0.11, 1.3)):
    for given, mult in (('none', 1.0), ('drug', drug)):
        t, e = surv(30, base * mult)
        for ti, ei in zip(t, e): cx.append({'line': line, 'given': given, 'time': float(ti), 'event': int(ei)})
D = pd.DataFrame(cx)

def one(ctrl):
    s = D[D.line.isin(['mut', ctrl])].copy()
    s['g'] = (s.given == 'drug').astype(float); s['l'] = (s.line == 'mut').astype(float); s['gl'] = s.g * s.l
    X = s[['g', 'l', 'gl']].values; X0 = s[['g', 'l']].values
    full = PHReg(s.time.values, X, status=s.event.values, ties='efron').fit()
    red = PHReg(s.time.values, X0, status=s.event.values, ties='efron').fit()
    lr = 2 * (full.llf - red.llf)
    def prof(b):   # profile log likelihood with the interaction fixed at b
        r = PHReg(s.time.values, X0, status=s.event.values, ties='efron', offset=b * s.gl.values).fit()
        return 2 * (full.llf - r.llf) - stats.chi2.ppf(0.95, 1)
    b = full.params[2]
    lo = optimize.brentq(prof, b - 4 * full.bse[2], b, xtol=1e-12); hi = optimize.brentq(prof, b, b + 4 * full.bse[2], xtol=1e-12)
    return {'control': ctrl, 'coef': float(b), 'rhr': float(np.exp(b)), 'ci': [float(np.exp(lo)), float(np.exp(hi))], 'lr': float(lr), 'p': float(stats.chi2.sf(lr, 1))}
each = [one('ctrlA'), one('ctrlB')]
same = len({np.sign(e['coef']) for e in each}) == 1
cox = {'rows': cx, 'each': each, 'sameWay': same, 'iutP': max(e['p'] for e in each) if same else None}

print(json.dumps({'made': 'last-routes-refs.py; statsmodels ' + __import__('statsmodels').__version__, 'crossover3': c3, 'coxinteraction': cox}))
