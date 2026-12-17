# Reference numbers for Tukey and Dunnett through emm.mjs (development only; SciPy 1.18.1, NumPy).
# Design: emm-refs.json U1 (unbalanced 3 x 2 with a covariate; emmeans of A, B averaged, x at its mean).
# Correlations of the contrasts come from X'X built here with treatment coding, not from emm.mjs.
# Tukey: p = studentized_range.sf(sqrt(2)|t|, 3, df) with R emmeans' own t and df (U1.pairs).
# Dunnett (control a1, 2 comparisons): multivariate t by SciPy randomised QMC, 2e6 points, 8 runs.
import json, numpy as np
from scipy import stats
here = __file__.rsplit('/', 1)[0]
U = json.load(open(here + '/emm-refs.json'))['U1']
d = U['data']; A = np.array(d['A']); B = np.array(d['B']); x = np.array(d['x'], float); y = np.array(d['y'], float)
la = sorted(set(A)); lb = sorted(set(B)); n = len(y)
def row(a, b, xv):
    return [1] + [float(a == la[1]), float(a == la[2])] + [float(b == lb[1])] + [float(a == la[1] and b == lb[1]), float(a == la[2] and b == lb[1])] + [xv]
X = np.array([row(A[i], B[i], x[i]) for i in range(n)])
XtXi = np.linalg.inv(X.T @ X); beta = XtXi @ X.T @ y
df = n - X.shape[1]; s2 = ((y - X @ beta) ** 2).sum() / df
Lm = np.array([np.mean([row(a, b, x.mean()) for b in lb], axis=0) for a in la])  # equal weight over B
def contrast(pairs):
    C = np.array([Lm[i] - Lm[j] for i, j in pairs]); est = C @ beta
    V = s2 * C @ XtXi @ C.T; se = np.sqrt(np.diag(V)); return est, se, V / np.outer(se, se)
out = {'source': 'SciPy 1.18.1 (studentized_range, multivariate_t QMC), NumPy; design U1 of emm-refs.json', 'df': int(df)}
est, se, R = contrast([(0, 1), (0, 2), (1, 2)])
t = est / se; Rt = {'t': list(t)}
out['tukey'] = {'p': [float(stats.studentized_range.sf(np.sqrt(2) * abs(v), 3, df)) for v in t],
                'crit': float(stats.studentized_range.isf(0.05, 3, df) / np.sqrt(2))}
est, se, R = contrast([(1, 0), (2, 0)])
t = est / se
def cdf2(c, runs=8):
    v = []
    for s in range(runs):
        mt = stats.multivariate_t(shape=R, df=df, seed=s)
        v.append(mt.cdf(np.full(2, c), lower_limit=np.full(2, -c), maxpts=2_000_000, random_state=s))
    return float(np.mean(v)), float(np.std(v) / np.sqrt(runs))
out['dunnett'] = {'corr': float(R[0, 1]), 't': list(map(float, t)), 'p': [], 'pSE': []}
for v in t:
    m, e = cdf2(abs(v)); out['dunnett']['p'].append(1 - m); out['dunnett']['pSE'].append(e)
from scipy.optimize import brentq
out['dunnett']['crit'] = brentq(lambda c: cdf2(c)[0] - 0.95, 2.0, 3.0, xtol=1e-5)
# general correlation: three custom contrasts of the six A x B means (A fastest): a1b1-a2b1, a2b1-a3b1, a1b2-a2b2.
# No shared control and no redundant contrast, so the engine uses its seeded quasi-Monte Carlo path.
L6 = np.array([row(a, b, x.mean()) for b in lb for a in la])
C3 = np.array([L6[0] - L6[1], L6[1] - L6[2], L6[3] - L6[4]]); est3 = C3 @ beta
V3 = s2 * C3 @ XtXi @ C3.T; se3 = np.sqrt(np.diag(V3)); R3 = V3 / np.outer(se3, se3)
def cdf3(c, runs=8):
    v = [stats.multivariate_t(shape=R3, df=df, seed=s).cdf(np.full(3, c), lower_limit=np.full(3, -c), maxpts=3_000_000, random_state=s) for s in range(runs)]
    return float(np.mean(v)), float(np.std(v) / np.sqrt(runs))
out['maxt3'] = {'corr': R3.tolist(), 't': list(map(float, est3 / se3)), 'p': [], 'pSE': []}
for v in est3 / se3:
    m, e = cdf3(abs(v)); out['maxt3']['p'].append(1 - m); out['maxt3']['pSE'].append(e)
out['maxt3']['crit'] = brentq(lambda c: cdf3(c)[0] - 0.95, 2.0, 3.5, xtol=1e-5)
json.dump(out, open(here + '/emm-mvt-refs.json', 'w'), indent=1)
print(json.dumps(out, indent=1))
