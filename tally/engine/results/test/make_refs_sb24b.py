# Reference answers for statistics batch 24b: conjoint AMCE with respondent-clustered standard errors, restricted pairs and
# marginal means (9.14); serial and second-stage moderated mediation (8.23).
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas only (no code from any R package):
#   9.14 Hainmueller, Hopkins and Yamamoto (2014) Political Analysis 22:1-30: the AMCE as least squares of the outcome on
#     dummy-coded attribute levels; for a restricted pair (A, B) the model adds the A x B interaction and the AMCE of a against
#     a0 is sum_b w_b [E(Y | a, b) - E(Y | a0, b)] over the levels b allowed with both a and a0, w_b the share of profiles with
#     B = b renormalised over those b. Here the interaction enters as one factor of the observed (A, B) cells (patsy
#     treatment coding, so the saturated A x B model), and each conditional difference is taken as the difference of two
#     design rows built by patsy for full hypothetical profiles: the answer does not depend on how the cells are coded.
#     Leeper, Hobolt and Tilley (2020) Political Analysis 28:207-221: marginal means, the mean outcome per level, SE from a
#     no-intercept regression on that attribute's level dummies.
#     Cluster-robust variance: statsmodels OLS cov_type 'cluster' (CR1, G/(G-1) (n-1)/(n-p)), respondent clusters; t and
#     intervals on G - 1 degrees of freedom (Cameron and Miller 2015), from SciPy's t distribution.
#   8.23 Hayes PROCESS model 6 (two serial mediators) and model 14 (second-stage moderation, products of mean-centred M and W),
#     every path by statsmodels OLS; indirect effects as products of coefficients (a1 b1, a2 b2, a1 d21 b2, their sum, the
#     three pairwise contrasts; index of moderated mediation a b3 and conditional indirect effects a (b + b3 (w - mean W))).
#     The engine's bootstrap uses its own seeded generator, which NumPy cannot reproduce, so: (1) every bootstrap quantity is
#     computed here for NumPy-drawn row indexes, for the test to feed the engine's checking door the same rows (exact); (2) a
#     NumPy percentile bootstrap of 20000 resamples gives intervals and bootstrap SEs to compare loosely with the engine's.
# Run: python make_refs_sb24b.py  (writes refs-sb24b.json beside it, from data-sb24b.json beside it)
import json, os, sys
import numpy as np, pandas as pd, scipy, statsmodels, patsy
import statsmodels.api as sm
import statsmodels.formula.api as smf
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'data-sb24b.json')))
OUT = os.path.join(HERE, 'refs-sb24b.json')
fl = lambda v: [float(u) for u in v]
R = {'versions': {'python': sys.version.split()[0], 'numpy': np.__version__, 'scipy': scipy.__version__,
                  'statsmodels': statsmodels.__version__, 'pandas': pd.__version__, 'patsy': patsy.__version__}}

# ---------------------------------------------------------------- 9.14
def first_levels(vals):
    if all(isinstance(v, (int, float)) for v in vals): return sorted(set(vals))
    seen = []
    for v in vals:
        if v not in seen: seen.append(v)
    return seen

def amce_ref(case, baselines=None, restricted=None, level=0.95):
    baselines = baselines or {}; restricted = restricted or []
    y = np.array(case['outcome'], float); attrs = case['attributes']; names = list(attrs)
    resp = [str(r) for r in case['respondent']]
    lv = {a: first_levels(attrs[a]) for a in names}
    for a in names:
        if a in baselines: b = baselines[a]; lv[a] = [b] + [v for v in lv[a] if v != b]
    # string columns with safe names (patsy treats strings as categories); level labels kept as text
    key = lambda v: repr(v)
    df = pd.DataFrame({'y': y})
    for j, a in enumerate(names): df['A%d' % j] = [key(v) for v in attrs[a]]
    col = {a: 'A%d' % j for j, a in enumerate(names)}
    paired = {}
    terms = []
    for A, B in restricted: paired[A] = (A, B); paired[B] = (A, B)
    for a in names:
        if a in paired: continue
        terms.append("C(%s, Treatment(reference=%r))" % (col[a], key(lv[a][0])))
    for A, B in restricted:
        cell = 'P_%s_%s' % (col[A], col[B])
        df[cell] = df[col[A]] + '|' + df[col[B]]
        terms.append("C(%s, Treatment(reference=%r))" % (cell, key(lv[A][0]) + '|' + key(lv[B][0])))
    Y, Xd = patsy.dmatrices('y ~ ' + ' + '.join(terms), df)
    fit = sm.OLS(np.asarray(Y)[:, 0], np.asarray(Xd)).fit(cov_type='cluster', cov_kwds={'groups': pd.factorize(pd.Series(resp))[0]})
    V = np.asarray(fit.cov_params()); bvec = np.asarray(fit.params); n = len(y); G = len(set(resp)); dfree = G - 1
    tq = stats.t.ppf(0.5 + level / 2, dfree)
    base_profile = {col[a]: key(lv[a][0]) for a in names}
    def row(profile):
        d = pd.DataFrame({k: [v] for k, v in profile.items()})
        for A, B in restricted: d['P_%s_%s' % (col[A], col[B])] = d[col[A]] + '|' + d[col[B]]
        return np.asarray(patsy.build_design_matrices([Xd.design_info], d)[0])[0]
    def combo(L):
        est = float(L @ bvec); se = float(np.sqrt(L @ V @ L)); t = est / se
        return {'estimate': est, 'se': se, 't': t, 'p': float(2 * stats.t.sf(abs(t), dfree)), 'interval': [est - tq * se, est + tq * se]}
    observed = {a: set(df[col[a]]) for a in names}
    out = []
    for a in names:
        for l in lv[a][1:]:
            if a not in paired:
                L = row({**base_profile, col[a]: key(l)}) - row(base_profile)
                out.append({'attribute': a, 'level': l, **combo(L)}); continue
            A, B = paired[a]; other = B if a == A else A
            cells = set(zip(df[col[a]], df[col[other]]))
            shared = [b for b in lv[other] if (key(l), key(b)) in cells and (key(lv[a][0]), key(b)) in cells]
            share = {b: float(np.mean(df[col[other]] == key(b))) for b in shared}; tot = sum(share.values())
            L = sum(share[b] / tot * (row({**base_profile, col[a]: key(l), col[other]: key(b)}) - row({**base_profile, col[other]: key(b)})) for b in shared)
            out.append({'attribute': a, 'level': l, 'restrictedBy': other, 'sharedLevels': shared, **combo(L)})
    mm = []
    for a in names:
        d2 = pd.DataFrame({'y': y, 'g': df[col[a]]})
        f2 = smf.ols('y ~ C(g) - 1', d2).fit(cov_type='cluster', cov_kwds={'groups': pd.factorize(pd.Series(resp))[0]})
        for l in lv[a]:
            nm = 'C(g)[%s]' % key(l); est = float(f2.params[nm]); se = float(f2.bse[nm])
            mm.append({'attribute': a, 'level': l, 'n': int((d2['g'] == key(l)).sum()), 'estimate': est, 'se': se, 'interval': [est - tq * se, est + tq * se]})
    return {'n': n, 'respondents': G, 'parameters': int(len(bvec)), 'df': dfree, 'rSquared': float(fit.rsquared),
            'intercept': float(row(base_profile) @ bvec), 'amce': out, 'marginalMeans': mm}

co = D['choiceOptions']
R['choice'] = amce_ref(D['choice'], co['baselines'], co['restricted'])
R['choiceUnrestricted'] = amce_ref(D['choice'], co['baselines'])
R['rating'] = amce_ref(D['rating'])

# ---------------------------------------------------------------- 8.23
def ols(yv, xs): return sm.OLS(yv, np.column_stack([np.ones(len(yv))] + list(xs))).fit()
def ce(r, j): return [float(r.params[j]), float(r.bse[j])]
def serial_q(x, m1, m2, y, cov, rows=None):
    s = slice(None) if rows is None else rows
    X = lambda *c: np.column_stack([np.ones(len(x[s]))] + [v[s] for v in c])
    a1 = np.linalg.lstsq(X(x, *cov), m1[s], rcond=None)[0][1]
    f2 = np.linalg.lstsq(X(x, m1, *cov), m2[s], rcond=None)[0]; a2, d21 = f2[1], f2[2]
    fy = np.linalg.lstsq(X(x, m1, m2, *cov), y[s], rcond=None)[0]; b1, b2 = fy[2], fy[3]
    ind = [a1 * b1, a2 * b2, a1 * d21 * b2]
    return np.array(ind + [sum(ind), ind[0] - ind[1], ind[0] - ind[2], ind[1] - ind[2]])
def second_q(x, w, ms, y, cov, at, prods, wbar, rows=None):
    s = slice(None) if rows is None else rows
    X = lambda *c: np.column_stack([np.ones(len(x[s]))] + [v[s] for v in c])
    fy = np.linalg.lstsq(X(x, w, *ms, *prods, *cov), y[s], rcond=None)[0]; K = len(ms); out = []
    for k, m in enumerate(ms):
        a = np.linalg.lstsq(X(x, *cov), m[s], rcond=None)[0][1]; b, b3 = fy[3 + k], fy[3 + K + k]
        out += [a * b3] + [a * (b + b3 * (v - wbar)) for v in at]
    return np.array(out)
def boot(fn, n, B=20000, seed=24):
    rng = np.random.default_rng(seed); idx = [rng.integers(0, n, n) for _ in range(B)]
    bt = np.array([fn(r) for r in idx])
    return {'lo': fl(np.quantile(bt, 0.025, axis=0)), 'hi': fl(np.quantile(bt, 0.975, axis=0)), 'bootSe': fl(bt.std(axis=0, ddof=1)),
            'checkRows': [[int(i) for i in r] for r in idx[:5]], 'checkValues': [fl(v) for v in bt[:5]]}

c = D['serial']; x = np.array(c['x'], float); y = np.array(c['y'], float)
m1, m2 = (np.array(v, float) for v in c['m'].values()); cov = [np.array(v, float) for v in c['covariates'].values()]
r1, r2, ry, rt = ols(m1, [x] + cov), ols(m2, [x, m1] + cov), ols(y, [x, m1, m2] + cov), ols(y, [x] + cov)
R['serial'] = {'paths': {'a1': ce(r1, 1), 'a2': ce(r2, 1), 'd21': ce(r2, 2), 'b1': ce(ry, 2), 'b2': ce(ry, 3), 'direct': ce(ry, 1), 'total': ce(rt, 1)},
               'point': fl(serial_q(x, m1, m2, y, cov)), **boot(lambda r: serial_q(x, m1, m2, y, cov, r), len(y))}

def second_ref(c, at=None):
    x, w, y = (np.array(c[k], float) for k in ('x', 'w', 'y'))
    ms = [np.array(v, float) for v in c['m'].values()] if isinstance(c['m'], dict) else [np.array(c['m'], float)]
    cov = [np.array(v, float) for v in c.get('covariates', {}).values()]
    wbar = w.mean(); prods = [(m - m.mean()) * (w - wbar) for m in ms]
    if at is None: at = [wbar - w.std(ddof=1), wbar, wbar + w.std(ddof=1)]
    K = len(ms); fy = ols(y, [x, w] + ms + prods + cov)
    return {'at': fl(at), 'meanW': float(wbar), 'a': [ce(ols(m, [x] + cov), 1) for m in ms],
            'b': [{'mAtMeanW': ce(fy, 3 + k), 'mw': ce(fy, 3 + K + k)} for k in range(K)], 'wAtMeanM': ce(fy, 2), 'direct': ce(fy, 1),
            'point': fl(second_q(x, w, ms, y, cov, at, prods, wbar)), **boot(lambda r: second_q(x, w, ms, y, cov, at, prods, wbar, r), len(y))}
R['second'] = second_ref(D['second'], [-1, 0, 1.5])
R['second1'] = second_ref(D['second1'])

json.dump(R, open(OUT, 'w'), indent=1)
print('written', OUT)
