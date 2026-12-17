# Independent reference for the standardised effect sizes added by job effect-gaps (5 Dec 2026; NOTES in
# docs/jobs/effect-gaps-2026-12-05/NOTES.md). SciPy for the noncentral t (brentq on scipy.stats.nct; Steiger and Fouladi 1997)
# and the exact J (Hedges 1981); statsmodels OLS for the adjusted differences and their SEs (not Tally's lm or emmeans).
#   (a) rmanova and logrmanova pairs: Hedges' g_z on each pair's differences, df n - 1.
#   (b) mixed ANOVA, groups at each occasion: Hedges' g on the occasion's SD pooled over the groups, df N - g.
#   (c) ANCOVA and additive model: adjusted difference over the unadjusted pooled within-group SD, times J(N - k); CI
#       J (d +/- t(0.975, residual df) SE), SE^2 = (SE / SD)^2 + d^2 / (2 (N - k)).
# Run from tally/: python3 tests/effect-gaps-refs.py > tests/effect-gaps-refs.json
# MIT License, Copyright (c) 2026 Daniel Brady.
import json, math, os, sys
import numpy as np, scipy, statsmodels
import statsmodels.formula.api as smf
from scipy import stats, optimize, special

here = os.path.dirname(os.path.abspath(__file__))
def J(df): return math.exp(special.gammaln(df / 2) - math.log(math.sqrt(df / 2)) - special.gammaln((df - 1) / 2))
def nc_limits(t, df):
    f = lambda nc, q: stats.nct.cdf(t, df, nc) - q
    def root(q):   # widen the bracket from the t outwards until the cdf changes sign (scipy's nct is NaN far out)
        w = 1.0
        while not (f(t - w, q) > 0 and f(t + w, q) < 0): w *= 1.5
        return optimize.brentq(f, t - w, t + w, args=(q,), xtol=1e-13)
    return root(0.975), root(0.025)

# (a) repeated measures: 8 units under 4 conditions (all positive, for the log test too)
rm = [[12.1, 11.4, 14.0, 13.2, 10.8, 12.9, 13.5, 11.9], [13.0, 12.6, 14.9, 13.1, 12.2, 13.8, 14.6, 12.4],
      [14.2, 12.9, 16.1, 15.0, 12.5, 14.4, 15.9, 13.7], [12.4, 12.0, 14.8, 13.9, 11.0, 13.6, 13.4, 12.8]]
def rm_pairs(Y, control=None):
    n, k = len(Y[0]), len(Y); out = []
    lst = [(j, control) for j in range(k) if j != control] if control is not None else [(j, i) for i in range(k) for j in range(i + 1, k)]
    for j, i in lst:
        d = np.array(Y[j]) - np.array(Y[i]); sd = d.std(ddof=1); t = d.mean() / (sd / math.sqrt(n)); lo, hi = nc_limits(t, n - 1); jj = J(n - 1); kk = 1 / math.sqrt(n)
        out.append({'of': [j, i], 'g': d.mean() / sd * jj, 'lower': lo * kk * jj, 'upper': hi * kk * jj})
    return out
cases = {'rmanova': {'groups': rm, 'pairs': rm_pairs(rm)}, 'rmanovaControl': {'groups': rm, 'control': 0, 'pairs': rm_pairs(rm, 0)},
         'logrmanova': {'groups': rm, 'pairs': rm_pairs([list(np.log(g)) for g in rm])}}

# (b) mixed ANOVA: two of the mixed-ANOVA reference sets (engine/results/test/mixedanova-refs.json), units without every occasion left out
mref = json.load(open(os.path.join(here, '..', 'engine', 'results', 'test', 'mixedanova-refs.json')))
def mixed(set_id):
    s = mref['sets'][set_id]; d = s['data']; occ = s['occasions']; units = {}
    for y, g, o, u in zip(d['response'], d['group'], d['occasion'], d['unit']):
        units.setdefault(u, {'g': g, 'y': {}})['y'][o] = y
    used = [u for u in units.values() if all(isinstance(u['y'].get(o), (int, float)) for o in occ)]
    lv = list(dict.fromkeys(u['g'] for u in used)); N = len(used); v = N - len(lv); out = []
    for o in occ:
        xs = [np.array([u['y'][o] for u in used if u['g'] == g]) for g in lv]
        s2 = sum(((x - x.mean()) ** 2).sum() for x in xs) / v
        for a in range(len(lv)):
            for b in range(a + 1, len(lv)):
                est = xs[b].mean() - xs[a].mean(); kk = math.sqrt(1 / len(xs[a]) + 1 / len(xs[b])); t = est / math.sqrt(s2) / kk; lo, hi = nc_limits(t, v); jj = J(v)
                out.append({'occasion': o, 'of': [b, a], 'g': est / math.sqrt(s2) * jj, 'lower': lo * kk * jj, 'upper': hi * kk * jj})
    return {'set': set_id, 'contrasts': out}
cases['mixed3'] = mixed('bal_3g_4t'); cases['mixedMissing'] = mixed('miss_2g_7t')

# (c) ANCOVA and additive model
def adjusted(df, formula, group, levels, log=False):
    df = {k: list(v) for k, v in df.items()}
    if log: df['y'] = list(np.log(df['y']))
    fit = smf.ols(formula, data=df).fit(); N = len(df['y']); k = len(levels); dfw = N - k
    ys = [np.array([y for y, g in zip(df['y'], df[group]) if g == l]) for l in levels]
    sw = math.sqrt(sum(((x - x.mean()) ** 2).sum() for x in ys) / dfw); jw = J(dfw); tq = stats.t.ppf(0.975, fit.df_resid); out = []
    for l in levels[1:]:
        name = 'C(%s)[T.%s]' % (group, l); est, se = fit.params[name], fit.bse[name]; d = est / sw; sed = math.sqrt((se / sw) ** 2 + d * d / (2 * dfw))
        out.append({'of': [l, levels[0]], 'diff': est, 'g': d * jw, 'lower': (d - tq * sed) * jw, 'upper': (d + tq * sed) * jw, 'sd': sw})
    return out
g7 = [c for c in json.load(open(os.path.join(here, '..', 'docs', 'research', '2026-11-16 R reference values', 'refs-2.json')))['cases'] if c['id'] == 'G7.ancova.1'][0]['args'][0]
cases['ancova3'] = {'data': g7, 'options': {'group': 'g'}, 'contrasts': adjusted(g7, 'y ~ C(g) + x', 'g', ['A', 'B', 'C'])}
src = open(os.path.join(here, '..', 'engine', 'results', 'test', 'ancova.test.mjs')).read()
REF = json.loads(src.split('const REF = ', 1)[1].split(';\n', 1)[0])
ad = REF['additive']['data']
cases['additive'] = {'data': ad, 'options': {'group': 'group', 'blocks': ['sex', 'batch'], 'start': 'start'}, 'contrasts': adjusted(ad, 'y ~ C(group) + C(sex) + C(batch) + start', 'group', ['A', 'B', 'C'])}
al = dict(REF['ancovaLog']['data']); al_log = dict(al); al_log['x'] = list(np.log(al['x']))
cases['ancovaLog'] = {'data': al, 'options': {'group': 'group', 'log': True}, 'contrasts': adjusted(al_log, 'y ~ C(group) + x', 'group', ['ctl', 'trt'], log=True)}
json.dump({'tool': 'SciPy ' + scipy.__version__ + ', NumPy ' + np.__version__ + ', statsmodels ' + statsmodels.__version__, 'cases': cases}, sys.stdout, indent=1)
