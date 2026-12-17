# References for statistics batch 18 (9 Dec 2026): sb18.test.mjs reads refs-sb18.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas with NumPy, SciPy, statsmodels and patsy,
# independently of the JavaScript (the engine's answers were saved first: tally/docs/jobs/stats-batch-18-2026-12-09).
# Run: <venv>/bin/python -I make_refs_sb18.py   (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0, patsy 1.0.3)
# Design properties of searched designs (criteria, local optimality) are recomputed here for the engine's designs, which
# are read from engine-answers-sb18.json; optima of small problems come from exhaustive search.
import json, os, itertools, math
import numpy as np
import pandas as pd
import statsmodels.api as sm
import statsmodels.formula.api as smf
from scipy.optimize import linprog

HERE = os.path.dirname(os.path.abspath(__file__))
JOB = os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-18-2026-12-09')
D = json.load(open(os.path.join(JOB, 'data-sb18.json')))
E = json.load(open(os.path.join(JOB, 'engine-answers-sb18.json')))
R = {}

# ---- 3.14 extreme vertices: general vertex enumeration of {x : L <= x <= U, sum x = 1} in the q - 1 free coordinates
# (every set of q - 1 independent inequalities solved as equalities, kept when feasible), then the face lattice as the
# closure under intersection of the vertices' active sets; a face's dimension is q - 1 - rank of its active normals.
def ev_ref(c):
    L, U = np.array(c['lower'], float), np.array(c['upper'], float); q = len(L)
    # inequalities a.y <= b in y = x[:q-1]; x_q = 1 - sum y
    A, b = [], []
    for i in range(q - 1):
        e = np.zeros(q - 1); e[i] = 1
        A.append(-e); b.append(-L[i]); A.append(e); b.append(U[i])
    one = np.ones(q - 1)
    A.append(one); b.append(1 - L[q - 1]); A.append(-one); b.append(U[q - 1] - 1)
    A, b = np.array(A), np.array(b)
    verts = {}
    for S in itertools.combinations(range(len(A)), q - 1):
        M = A[list(S)]
        if abs(np.linalg.det(M)) < 1e-12: continue
        y = np.linalg.solve(M, b[list(S)])
        if np.all(A @ y <= b + 1e-9):
            x = np.append(y, 1 - y.sum())
            verts[tuple(np.round(x, 9))] = x
    V = sorted(verts.values(), key=lambda v: tuple(v))
    act = [frozenset(np.where(np.abs(A @ v[:q - 1] - b) <= 1e-9)[0]) for v in V]
    closed = set(act); frontier = set(act)
    while frontier:
        new = set()
        for s in frontier:
            for t in act:
                u = s & t
                if u and u not in closed: new.add(u)
        closed |= new; frontier = new
    faces = {}
    for s in closed:
        d = (q - 1) - np.linalg.matrix_rank(A[sorted(s)])
        vs = tuple(i for i, a in enumerate(act) if s <= a)
        if d >= 1 and len(vs) >= d + 1: faces.setdefault(d, set()).add(vs)
    out = {'vertices': [v.tolist() for v in V], 'faces': {'0': len(V)}}
    cents = []
    for d in sorted(faces):
        out['faces'][str(d)] = len(faces[d])
        if d <= c.get('faceCentroids', 0):
            cs = sorted([np.mean([V[i] for i in vs], axis=0).tolist() for vs in faces[d]])
            cents += [{'dimension': d, 'proportions': x} for x in cs]
    out['centroids'] = cents
    out['overall'] = np.mean(V, axis=0).tolist()
    return out
R['ev'] = [ev_ref(c) for c in D['ev']]
# McLean and Anderson (1966) and Cornell (2002) ch. 4: the published flare vertices (magnesium, sodium nitrate, strontium nitrate, binder)
R['flarePublished'] = [[0.40, 0.10, 0.47, 0.03], [0.40, 0.10, 0.42, 0.08], [0.60, 0.10, 0.27, 0.03], [0.60, 0.10, 0.22, 0.08],
                       [0.40, 0.47, 0.10, 0.03], [0.40, 0.42, 0.10, 0.08], [0.60, 0.27, 0.10, 0.03], [0.60, 0.22, 0.10, 0.08]]

# ---- 3.14 mixture-process fit: Scheffe terms crossed with process terms (Cornell 2002 ch. 7), statsmodels OLS
def scheffe_cols(X, names, model):
    cols = {n: X[:, i] for i, n in enumerate(names)}
    q = len(names)
    if model in ('quadratic', 'special_cubic', 'cubic'):
        for i, j in itertools.combinations(range(q), 2): cols[names[i] + ':' + names[j]] = X[:, i] * X[:, j]
    if model == 'cubic':
        for i, j in itertools.combinations(range(q), 2): cols[names[i] + ':' + names[j] + ':(' + names[i] + '-' + names[j] + ')'] = X[:, i] * X[:, j] * (X[:, i] - X[:, j])
    if model in ('special_cubic', 'cubic'):
        for i, j, k in itertools.combinations(range(q), 3): cols[names[i] + ':' + names[j] + ':' + names[k]] = X[:, i] * X[:, j] * X[:, k]
    return cols
def mp_ref(d, mm, pm):
    names = list(d['x']); X = np.array([d['x'][n] for n in names]).T; y = np.array(d['y'])
    zn = list(d['z']); Z = np.array([d['z'][n] for n in zn]).T
    mc = scheffe_cols(X, names, mm)
    zc = {'': np.ones(len(y))}
    for k, n in enumerate(zn): zc[n] = Z[:, k]
    if pm == 'interaction':
        for a, b2 in itertools.combinations(range(len(zn)), 2): zc[zn[a] + ':' + zn[b2]] = Z[:, a] * Z[:, b2]
    cols = {}
    for tn, tv in zc.items():
        for mn, mv in mc.items(): cols[(mn + '*' + tn) if tn else mn] = mv * tv
    Xd = pd.DataFrame(cols)
    f = sm.OLS(y, Xd).fit()
    sst = float(((y - y.mean()) ** 2).sum()); p = Xd.shape[1]
    # pure error from repeated design rows
    key = [tuple(np.round(r, 9)) for r in Xd.values]
    g = pd.Series(y).groupby(pd.Series(key).astype(str))
    pe_ss = float(sum(((v - v.mean()) ** 2).sum() for _, v in g)); pe_df = int(sum(len(v) - 1 for _, v in g))
    lof_df = int(f.df_resid) - pe_df
    return {'names': list(Xd.columns), 'coef': f.params.tolist(), 'se': f.bse.tolist(), 'p': f.pvalues.tolist(), 'rss': float(f.ssr),
            'modelF': ((sst - f.ssr) / (p - 1)) / (f.ssr / f.df_resid), 'r2': 1 - f.ssr / sst,
            'lofF': ((f.ssr - pe_ss) / lof_df) / (pe_ss / pe_df) if pe_df > 0 and lof_df > 0 else None, 'peDf': pe_df}
R['mpFit'] = mp_ref(D['mp'], 'quadratic', 'main')
R['mpFitInt'] = mp_ref(D['mp'], 'linear', 'interaction')

# ---- 3.14 response trace: Cox (1971) and Piepel (1983) directions; the range of the deviation by linear programming
def trace_ref(d, model, direction, ref, points):
    names = list(d['x']); X = np.array([d['x'][n] for n in names]).T; y = np.array(d['y']); q = len(names)
    cols = scheffe_cols(X, names, model)
    f = sm.OLS(y, pd.DataFrame(cols)).fit()
    def pred(x): return float(sum(f.params[k] * v[0] for k, v in scheffe_cols(np.array([x]), names, model).items()))
    lo, hi = X.min(0), X.max(0)
    s = np.array(ref) if ref is not None else np.unique(np.round(X, 9), axis=0).mean(0)
    out = []
    for i in range(q):
        a = np.array([1.0 if j == i else (-s[j] / (1 - s[i]) if direction == 'cox' else -1.0 / (q - 1)) for j in range(q)])
        # min and max of D subject to lo <= s + D a <= hi
        A_ub = np.concatenate([a, -a])[:, None]; b_ub = np.concatenate([hi - s, s - lo])
        dmin = linprog([1], A_ub=A_ub, b_ub=b_ub, bounds=[(None, None)], method='highs').x[0]
        dmax = linprog([-1], A_ub=A_ub, b_ub=b_ub, bounds=[(None, None)], method='highs').x[0]
        dev = np.linspace(dmin, dmax, points)
        out.append({'deviation': dev.tolist(), 'predicted': [pred(s + t * a) for t in dev]})
    return {'reference': s.tolist(), 'coef': f.params.tolist(), 'traces': out}
R['traceCox'] = trace_ref(D['yarn'], 'quadratic', 'cox', None, 21)
R['tracePiepel'] = trace_ref(D['yarn'], 'quadratic', 'piepel', [0.2, 0.3, 0.5], 11)
R['traceFlare'] = trace_ref(D['flareTrace'], 'linear', 'cox', None, 9)

# ---- 3.14 dynamic Taguchi: Taguchi, Chowdhury and Wu (2005) ch. 5: S_T, S_beta, S_e, V_e, SN and sensitivity per run
def dyn_ref(d, model):
    M = np.array(d['signal'], float); r = len(M); out = []
    for yrow in d['y']:
        yv = np.array(yrow, float)
        if model == 'zero_point':
            mc, yc, df = M, yv, r - 1
        else:
            mc, yc, df = M - M.mean(), yv - yv.mean(), r - 2
        rM = (mc ** 2).sum(); Lx = (mc * yc).sum(); ST = (yc ** 2).sum(); Sb = Lx ** 2 / rM; Ve = (ST - Sb) / df
        out.append({'beta': Lx / rM, 'vE': Ve, 'sn': 10 * math.log10((Sb - Ve) / rM / Ve), 'sensitivity': 10 * math.log10((Sb - Ve) / rM),
                    'snPlain': 10 * math.log10((Lx / rM) ** 2 / Ve)})
    df_ = pd.DataFrame(out)
    tables = {}
    for key in ['sn', 'beta', 'sensitivity']:
        rows = []
        for fn, col in d['factors'].items():
            means = df_[key].groupby(pd.Series(col)).mean()
            lv = sorted(set(col)) if all(isinstance(v, (int, float)) for v in col) else list(dict.fromkeys(col))
            rows.append({'factor': fn, 'means': [float(means[l]) for l in lv], 'delta': float(means.max() - means.min())})
        tables[key] = rows
    return {'perRun': out, 'tables': tables}
R['dyn'] = dyn_ref(D['dyn'], 'zero_point')
R['dynRef'] = dyn_ref(D['dyn'], 'linear_equation')   # Taguchi's linear equation (was named reference_point in the engine before fix round 1)

# ---- 3.21 A-, I-, G-optimal designs (Atkinson, Donev and Tobias 2007 ch. 10): criteria of the engine's designs, the
# exhaustive optimum over all multisets of candidates for the small problems, and single-swap local optimality.
def model_rows(cand, names, model):
    k = len(names); terms = [(i,) for i in range(k)]
    if model != 'linear': terms += list(itertools.combinations(range(k), 2))
    if model == 'quadratic': terms += [(i, i) for i in range(k) if len(set(c[i] for c in cand)) >= 3]
    return np.array([[1.0] + [np.prod([c[i] for i in t]) for t in terms] for c in cand])
def crit(F, rows, W):
    M = F[rows].T @ F[rows]
    if np.linalg.matrix_rank(M) < F.shape[1]: return None
    Mi = np.linalg.inv(M); d = np.einsum('ij,jk,ik->i', F, Mi, F)
    return {'A': float(np.trace(Mi)), 'I': float(np.trace(Mi @ W)), 'G': float(d.max()), 'logdet': float(np.linalg.slogdet(M)[1])}
R['opt'] = []
for o in E['opt']:
    inp = o['input']; names = list(inp['factors']); levels = [inp['factors'][n] for n in names]
    cand = list(itertools.product(*levels)); F = model_rows(cand, names, inp.get('model', 'quadratic')); N, p = F.shape
    W = F.T @ F / N; n = inp['runs']; crt = o['criterion']
    rows = o['result']['rowIndex']; c = crit(F, rows, W)
    rec = {'name': o['name'], 'criterion': crt, 'A': c['A'], 'I': c['I'], 'G': c['G'], 'logdet': c['logdet'],
           'dEff': 100 * math.exp(c['logdet'] / p) / n, 'gEff': 100 * p / (n * c['G'])}
    # local optimality: no single swap of a design row for a candidate improves the criterion by more than 1e-9 relative
    best = c[crt]; improved = 0
    for i in range(n):
        for j in range(N):
            r2 = list(rows); r2[i] = j; c2 = crit(F, r2, W)
            if c2 is not None and c2[crt] < best * (1 - 1e-9): improved += 1
    rec['swapsThatImprove'] = improved
    if math.comb(N + n - 1, n) <= 700000:
        # exhaustive: all multisets, vectorised
        combs = np.array(list(itertools.combinations_with_replacement(range(N), n)))
        Ms = np.einsum('sni,snj->sij', F[combs], F[combs])
        ok = np.linalg.matrix_rank(Ms) == p
        Mi = np.linalg.inv(Ms[ok])
        if crt == 'A': vals = np.trace(Mi, axis1=1, axis2=2)
        elif crt == 'I': vals = np.einsum('sij,ji->s', Mi, W)
        else: vals = np.einsum('ki,sij,kj->sk', F, Mi, F).max(1)
        rec['exhaustiveOptimum'] = float(vals.min()); rec['multisets'] = int(len(combs))
    R['opt'].append(rec)

# ---- 3.25 DSD by exchange: max |det C| over all c x c zero-diagonal +-1 matrices for c = 3, 4, 5 (exhaustive), the bound
# det(C'C) <= (c - 1)^c reached by conference matrices (even c where one exists; none of order 22: Belevitch 1950, 21 is
# not a sum of two squares), and the main-effects properties recomputed from the engine's designs.
def maxdet(c):
    off = [(i, j) for i in range(c) for j in range(c) if i != j]; best = 0.0
    total = 2 ** len(off); chunk = 1 << 16
    for start in range(0, total, chunk):
        idx = np.arange(start, min(total, start + chunk))
        bits = ((idx[:, None] >> np.arange(len(off))) & 1) * 2 - 1
        Cs = np.zeros((len(idx), c, c))
        for k, (i, j) in enumerate(off): Cs[:, i, j] = bits[:, k]
        best = max(best, float(np.abs(np.linalg.det(Cs)).max()))
    return round(best)
R['dsdMaxDet'] = {str(c): maxdet(c) for c in (3, 4, 5)}
R['dsd'] = []
for d in E['dsd']:
    X = np.array(d['result']['design'], float); n, m = X.shape
    S = X.T @ X; corr = S / np.sqrt(np.outer(np.diag(S), np.diag(S)))
    Xf = np.column_stack([np.ones(n), X])
    R['dsd'].append({'m': d['m'], 'method': d['method'], 'runs': n, 'logDetCtC': float(np.linalg.slogdet(S / 2)[1]),
                     'dEff': 100 * math.exp(np.linalg.slogdet(Xf.T @ Xf)[1] / (m + 1)) / n,
                     'maxAbsCorr': float(np.max(np.abs(corr - np.diag(np.diag(corr))))), 'bound': m * math.log((n - 1) / 2 - 1)})   # Hadamard: each kept column of C has squared length c - 1, c = (n - 1) / 2

# ---- 3.29 conjoint: statsmodels OLS with effects (Sum) coding through patsy; respondent intercepts; importances
def cj_ref(d, with_resp, level=0.95):
    df = pd.DataFrame({'y': d['ratings'], **d['attributes']})
    lv = {a: (sorted(set(v)) if all(isinstance(x, (int, float)) for x in v) else list(dict.fromkeys(v))) for a, v in d['attributes'].items()}
    terms = ' + '.join(f'C({a}, Sum, levels={lv[a]!r})' for a in lv)
    if with_resp:
        df['resp'] = d['respondent']; f = smf.ols('y ~ 0 + C(resp) + ' + terms, df).fit()
    else:
        f = smf.ols('y ~ ' + terms, df).fit()
    pw, imp = [], []
    for a in lv:
        cols = [c for c in f.params.index if c.startswith(f'C({a}, Sum')]
        est = list(f.params[cols]) + [-f.params[cols].sum()]
        se = list(f.bse[cols])
        cvec = np.zeros(len(f.params)); cvec[[list(f.params.index).index(c) for c in cols]] = -1
        se.append(float(np.sqrt(cvec @ f.cov_params().values @ cvec)))
        for l, e, s in zip(lv[a], est, se): pw.append({'attribute': a, 'level': l, 'estimate': float(e), 'se': s})
        imp.append(max(est) - min(est))
    tot = sum(imp)
    out = {'partWorths': pw, 'importance': [100 * v / tot for v in imp], 'r2': float(f.rsquared), 'df': float(f.df_resid)}
    if with_resp:
        per = []
        for r in dict.fromkeys(d['respondent']):
            sub = df[df.resp == r]; g = smf.ols('y ~ ' + terms, sub).fit(); rng = []
            for a in lv:
                cols = [c for c in g.params.index if c.startswith(f'C({a}, Sum')]
                est = list(g.params[cols]) + [-g.params[cols].sum()]; rng.append(max(est) - min(est))
            per.append([100 * v / sum(rng) for v in rng])
        out['respondentImportance'] = per
        out['meanImportance'] = np.mean(per, axis=0).tolist()
    return out
R['cj'] = cj_ref(D['cj'], True)
one = {'ratings': D['cj']['ratings'][:18], 'attributes': {k: v[:18] for k, v in D['cj']['attributes'].items()}}
R['cjOne'] = cj_ref(one, False)

with open(os.path.join(HERE, 'refs-sb18.json'), 'w') as fh:
    json.dump(R, fh, default=lambda o: o.item())
print('ok')
