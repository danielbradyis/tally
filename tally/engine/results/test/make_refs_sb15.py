# Reference values for statistics batch 15 (design of experiments), written independently of the JavaScript: mixture
# model fits by statsmodels OLS, robust-design summaries by NumPy and statsmodels OLS. Run with NumPy, SciPy and
# statsmodels; writes refs-sb15.json beside this file. Design checks (lattice points, D-criterion, conference-matrix and
# concurrence properties) are computed here from first principles and compared in sb15.test.mjs.
import json, itertools, os
import numpy as np
import statsmodels.api as sm

out = {}

# --- 3.14 Scheffe quadratic: Cornell (2002), yarn elongation, Table 2.3 (published fit 11.7, 9.4, 16.4, 19.0, 11.4, -9.6)
x = {'A': [1, 1, .5, .5, .5, 0, 0, 0, 0, 0, .5, .5, .5, 0, 0], 'B': [0, 0, .5, .5, .5, 1, 1, .5, .5, .5, 0, 0, 0, 0, 0],
     'C': [0, 0, 0, 0, 0, 0, 0, .5, .5, .5, .5, .5, .5, 1, 1]}
y = [11, 12.4, 15, 14.8, 16.1, 8.8, 10, 10, 9.7, 11.8, 17.7, 16.4, 16.6, 16.8, 16]


def scheffe(X, model):
    X = np.asarray(X, float)
    q = X.shape[1]
    cols = [X[:, i] for i in range(q)]
    if model != 'linear':
        cols += [X[:, i] * X[:, j] for i, j in itertools.combinations(range(q), 2)]
    if model == 'cubic':
        cols += [X[:, i] * X[:, j] * (X[:, i] - X[:, j]) for i, j in itertools.combinations(range(q), 2)]
    if model in ('special_cubic', 'cubic'):
        cols += [X[:, i] * X[:, j] * X[:, k] for i, j, k in itertools.combinations(range(q), 3)]
    return np.column_stack(cols)


def fit(X, y):
    r = sm.OLS(np.asarray(y, float), X).fit()
    yy = np.asarray(y, float)
    sst = float(((yy - yy.mean()) ** 2).sum())
    ci = r.conf_int(0.05)
    return {'coef': r.params.tolist(), 'se': r.bse.tolist(), 'p': r.pvalues.tolist(), 'lo': ci[:, 0].tolist(), 'hi': ci[:, 1].tolist(),
            'rss': float(r.ssr), 'sst': sst, 'F': float(((sst - r.ssr) / (X.shape[1] - 1)) / (r.ssr / r.df_resid)), 'df': float(r.df_resid)}


Xc = np.column_stack([x['A'], x['B'], x['C']])
out['cornell'] = {'x': x, 'y': y, 'quadratic': fit(scheffe(Xc, 'quadratic'), y)}
# a 4-component simplex-centroid with replicates, special cubic and cubic fits (random responses, seed 15)
rng = np.random.default_rng(15)
pts = []
for s in range(1, 5):
    for S in itertools.combinations(range(4), s):
        p = [0.0] * 4
        for i in S:
            p[i] = 1 / s
        pts.append(p)
pts += [[.25] * 4, [.5, .5, 0, 0], [0, 0, .5, .5], [1, 0, 0, 0], [.625, .125, .125, .125], [.125, .625, .125, .125], [.125, .125, .625, .125], [.125, .125, .125, .625]]
X4 = np.array(pts)
y4 = (10 * X4[:, 0] + 8 * X4[:, 1] + 12 * X4[:, 2] + 9 * X4[:, 3] + 6 * X4[:, 0] * X4[:, 1] + rng.normal(0, 0.5, len(pts))).round(3)
out['mix4'] = {'x': {k: X4[:, i].tolist() for i, k in enumerate('PQRS')}, 'y': y4.tolist(),
               'special_cubic': fit(scheffe(X4, 'special_cubic'), y4), 'linear': fit(scheffe(X4, 'linear'), y4)}
# pure error of mix4 under the linear model
keys = {}
for row, v in zip(map(tuple, X4.round(9)), y4):
    keys.setdefault(row, []).append(v)
out['mix4']['pureSS'] = float(sum(((np.array(a) - np.mean(a)) ** 2).sum() for a in keys.values()))
out['mix4']['pureDf'] = int(sum(len(a) - 1 for a in keys.values()))

# --- 3.14 robust design: an L8 inner array (3 factors) crossed with 4 outer runs
inner = np.array(list(itertools.product([-1, 1], repeat=3)), float)
Y = (20 + 2 * inner[:, [0]] - inner[:, [1]] + rng.normal(0, 1, (8, 4)) * np.exp(0.4 * inner[:, [2]])).round(3)
m, v = Y.mean(1), Y.var(1, ddof=1)
Xi = sm.add_constant(inner)
rm, rv = sm.OLS(m, Xi).fit(), sm.OLS(np.log(v), Xi).fit()
out['robust'] = {'factors': {k: inner[:, i].tolist() for i, k in enumerate(['temp', 'time', 'speed'])}, 'y': Y.tolist(), 'mean': m.tolist(), 'var': v.tolist(),
                 'meanCoef': rm.params.tolist(), 'meanSe': rm.bse.tolist(), 'lnVarCoef': rv.params.tolist(), 'lnVarSe': rv.bse.tolist(), 'lnVarP': rv.pvalues.tolist(),
                 'snrLarger': (-10 * np.log10((1 / Y ** 2).mean(1))).tolist(), 'snrSmaller': (-10 * np.log10((Y ** 2).mean(1))).tolist(),
                 'snrNominal': (10 * np.log10(m ** 2 / v)).tolist()}

# --- 3.21 D-optimal: the largest log det(X'X) over every multiset of n candidate rows (exhaustive search)
def model_rows(cands, kind):
    rows = []
    for c in cands:
        k = len(c)
        r = [1.0] + list(c)
        if kind in ('interaction', 'quadratic'):
            r += [c[i] * c[j] for i, j in itertools.combinations(range(k), 2)]
        if kind == 'quadratic':
            r += [c[i] ** 2 for i in range(k)]
        rows.append(r)
    return np.array(rows)


def best_logdet(levels, kind, n):
    cands = list(itertools.product(*levels))
    F = model_rows(cands, kind)
    best = -np.inf
    for S in itertools.combinations_with_replacement(range(len(cands)), n):
        X = F[list(S)]
        s, ld = np.linalg.slogdet(X.T @ X)
        if s > 0 and ld > best:
            best = ld
    return float(best)


g3 = [-1, 0, 1]
out['dopt'] = [
    {'factors': {'A': [-1, -0.5, 0, 0.5, 1]}, 'model': 'quadratic', 'runs': 3, 'best': best_logdet([[-1, -0.5, 0, 0.5, 1]], 'quadratic', 3)},
    {'factors': {'A': g3, 'B': g3}, 'model': 'quadratic', 'runs': 6, 'best': best_logdet([g3, g3], 'quadratic', 6)},
    {'factors': {'A': g3, 'B': g3}, 'model': 'quadratic', 'runs': 8, 'best': best_logdet([g3, g3], 'quadratic', 8)},
    {'factors': {'A': [-1, 1], 'B': [-1, 1], 'C': [-1, 1]}, 'model': 'interaction', 'runs': 8, 'best': best_logdet([[-1, 1]] * 3, 'interaction', 8)},
    {'factors': {'A': g3, 'B': [-1, 1], 'C': [-1, 1]}, 'model': 'linear', 'runs': 6, 'best': best_logdet([g3, [-1, 1], [-1, 1]], 'linear', 6)},
]

# --- 3.25 definitive screening: Paley conference matrix (q prime) by the Legendre symbol (Euler's criterion), fold-over
# plus centre run; the main-effects fit by statsmodels OLS, and the requested-term fit
def legendre(a, q):
    a %= q
    return 0 if a == 0 else (1 if pow(a, (q - 1) // 2, q) == 1 else -1)


def conference(q):
    n = q + 1
    C = np.zeros((n, n), int)
    C[0, 1:] = 1
    C[1:, 0] = 1 if q % 4 == 1 else -1
    for i in range(q):
        for j in range(q):
            C[i + 1, j + 1] = legendre(i - j, q)
    assert (C.T @ C == (n - 1) * np.eye(n, dtype=int)).all()
    return C


out['conference'] = {str(q + 1): conference(q).tolist() for q in (5, 7, 11, 13)}
C6 = conference(5)
D = np.vstack([C6, -C6, np.zeros((1, 6), int)]).astype(float)
yd = (5 + 3 * D[:, 0] - 2 * D[:, 2] + 1.5 * D[:, 0] ** 2 + rng.normal(0, 0.5, 13)).round(3)
rme = sm.OLS(yd, sm.add_constant(D)).fit()
Xq = np.column_stack([np.ones(13), D, D[:, 0] ** 2, D[:, 0] * D[:, 2]])
rq = sm.OLS(yd, Xq).fit()
out['dsd'] = {'factors': {k: D[:, i].tolist() for i, k in enumerate('ABCDEF')}, 'y': yd.tolist(),
              'main': {'coef': rme.params.tolist(), 'se': rme.bse.tolist(), 'p': rme.pvalues.tolist(), 'F': float(rme.fvalue), 'rss': float(rme.ssr)},
              'quad': {'coef': rq.params.tolist(), 'se': rq.bse.tolist(), 'p': rq.pvalues.tolist(), 'rss': float(rq.ssr)}}

# --- 3.15 alpha designs: the alpha(0,1) array a[i][j] = i j mod s, its blocks, concurrences and efficiency factor
import pandas as pd
import statsmodels.formula.api as smf


def alpha01(s, k, r):
    blocks = []
    for j in range(r):
        for l in range(s):
            blocks.append((j, [i * s + (i * j + l) % s for i in range(k)]))
    v = s * k
    N = np.zeros((v, len(blocks)))
    for b, (_, ts) in enumerate(blocks):
        N[ts, b] = 1
    A = np.eye(v) - N @ N.T / (r * k)
    ev = np.sort(np.linalg.eigvalsh(A))[1:]
    NN = N @ N.T
    conc = {}
    for a in range(v):
        for b in range(a + 1, v):
            conc[int(NN[a, b])] = conc.get(int(NN[a, b]), 0) + 1
    return blocks, float((v - 1) / (1 / ev).sum()), {str(c): n for c, n in conc.items()}


out['alpha'] = []
for s, k, r in [(5, 4, 2), (5, 4, 3), (7, 5, 3), (7, 7, 4), (11, 6, 3)]:
    _, E, conc = alpha01(s, k, r)
    out['alpha'].append({'v': s * k, 'k': k, 'r': r, 'E': E, 'conc': conc})

blocks, _, _ = alpha01(5, 4, 3)
rows = []
for b, (j, ts) in enumerate(blocks):
    for t in ts:
        rows.append({'rep': j + 1, 'block': b % 5 + 1, 'blk': f'{j + 1}_{b % 5 + 1}', 't': t + 1})
df = pd.DataFrame(rows)
beff = rng.normal(0, 0.8, 15)
df['y'] = (20 + 0.2 * df['t'] + df['rep'] * 0.5 + beff[[(r - 1) * 5 + b - 1 for r, b in zip(df['rep'], df['block'])]] + rng.normal(0, 0.5, len(df))).round(3)
fx = smf.ols('y ~ 0 + C(t) + C(blk, Sum)', df).fit()
red = smf.ols('y ~ 0 + C(blk)', df).fit()
V = fx.cov_params().values[:20, :20]
seds = [np.sqrt(V[i, i] + V[j, j] - 2 * V[i, j]) for i in range(20) for j in range(i + 1, 20)]
Fv = ((red.ssr - fx.ssr) / 19) / (fx.ssr / fx.df_resid)
mx = smf.mixedlm('y ~ 0 + C(t) + C(rep, Sum)', df, groups=df['blk']).fit(reml=True, method=['bfgs'], gtol=1e-10)
# GLS covariance of the fixed effects at the REML variances: (X' V^-1 X)^-1, V = s2 I + tau2 Z Z'
Xf = np.asarray(mx.model.exog)
Z = pd.get_dummies(df['blk']).values.astype(float)
Vy = mx.scale * np.eye(len(df)) + float(mx.cov_re.values[0, 0]) * Z @ Z.T
Vm = np.linalg.inv(Xf.T @ np.linalg.solve(Vy, Xf))[:20, :20]
sedm = [np.sqrt(Vm[i, i] + Vm[j, j] - 2 * Vm[i, j]) for i in range(20) for j in range(i + 1, 20)]
out['alphaFit'] = {'y': df['y'].tolist(), 'treatment': df['t'].tolist(), 'block': df['block'].tolist(), 'replicate': df['rep'].tolist(),
                   'fixed': {'means': fx.params.values[:20].tolist(), 'se': fx.bse.values[:20].tolist(), 'sedMean': float(np.mean(seds)), 'sedMax': float(np.max(seds)),
                             'F': float(Fv), 'df2': float(fx.df_resid), 'sigma2': float(fx.scale)},
                   'random': {'means': mx.fe_params.values[:20].tolist(), 'se': np.sqrt(np.diag(Vm)).tolist(), 'sedMean': float(np.mean(sedm)),
                              'blockVar': float(mx.cov_re.values[0, 0]), 'sigma2': float(mx.scale)}}

# --- 3.15 augmented design: 3 checks in each of 4 blocks, 10 new entries; OLS with treatment coding, the four SEDs
aug = []
news = [f'n{i}' for i in range(1, 11)]
for b in range(4):
    for c in ['c1', 'c2', 'c3']:
        aug.append({'block': b + 1, 't': c})
    for e in news[b::4]:
        aug.append({'block': b + 1, 't': e})
da = pd.DataFrame(aug)
da['y'] = (10 + da['block'] * 0.7 + da['t'].map(lambda s: int(s[1:]) % 7 * 0.3) + rng.normal(0, 0.4, len(da))).round(3)
fa = smf.ols('y ~ C(block) + C(t, Treatment("c1"))', da).fit()
names = list(fa.params.index)
tl = ['c1'] + [n.split('[T.')[1][:-1] for n in names if n.startswith('C(t')]
Cv = fa.cov_params().values
def tcoef(t):
    v = np.zeros(len(names))
    if t != 'c1':
        v[names.index(f'C(t, Treatment("c1"))[T.{t}]')] = 1
    return v
# least-squares means: intercept + mean block effect + treatment effect
lsm = {}
for t in tl:
    w = tcoef(t)
    w[0] = 1
    for b in range(2, 5):
        w[names.index(f'C(block)[T.{b}]')] += 1 / 4
    lsm[t] = float(w @ fa.params.values)
blk_of = {e: int(da[da['t'] == e]['block'].iloc[0]) for e in news}
kinds = {'checks': [], 'sameBlock': [], 'differentBlocks': [], 'newVsCheck': []}
for a, b in itertools.combinations(tl, 2):
    d = tcoef(a) - tcoef(b)
    vv = float(d @ Cv @ d)
    ca, cb = a.startswith('c'), b.startswith('c')
    kinds['checks' if ca and cb else 'newVsCheck' if ca or cb else 'sameBlock' if blk_of[a] == blk_of[b] else 'differentBlocks'].append(vv)
out['augmented'] = {'y': da['y'].tolist(), 'treatment': da['t'].tolist(), 'block': da['block'].tolist(), 'lsmeans': lsm,
                    'sed': {k: float(np.sqrt(np.mean(v))) for k, v in kinds.items()}, 'sigma2': float(fa.scale), 'df': float(fa.df_resid)}

# --- 3.24 p-rep: the counts a balanced allocation must have (duplicated entries, plots per block, duplicates per block)
out['prep'] = []
for e, frac, b, c in [(100, 0.25, 4, 0), (57, 0.2, 5, 2), (10, 0.5, 3, 1), (400, 0.3, 12, 3), (9, 1.0, 2, 0)]:
    d = max(1, int(np.floor(frac * e + 0.5)))
    tot = e + d
    sizes = sorted([tot // b + (1 if i < tot % b else 0) + c for i in range(b)])
    dups = sorted([2 * d // b + (1 if i < (2 * d) % b else 0) for i in range(b)])
    out['prep'].append({'entries': e, 'fraction': frac, 'blocks': b, 'checks': c, 'd': d, 'sizes': sizes, 'dups': dups})

#SB15MORE

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb15.json'), 'w') as f:
    json.dump(out, f, indent=0)
