# References for statistics batch 23, fix round 1 (9 Dec 2026): sb23.test.mjs reads refs-sb23fix.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from Abadie, Diamond and Hainmueller (2010) JASA 105:493, section 2.3, and the
# engine's documented problem statement only (synthcontrol.mjs's search code was not used): a global search for the
# predictor weights V of every fit (the treated unit and each placebo unit in turn treated, the other donors as its pool).
# Run: <venv>/bin/python -I make_refs_sb23fix.py   (NumPy, SciPy)
# Data: tally/docs/jobs/stats-batch-23-2026-12-09/data-sb23.json (scA, scAunits, scB).
#
# Problem (as documented): predictors = covariates plus the outcome predictors ('mean' or the listed pre-period columns),
#   each centred on its mean and divided by its SD over all units (n - 1) (centring leaves the fit unchanged, as W sums to
#   1, but sets the ridge's scale, which decides W when a predictor weight is near 1e-10). For diagonal V >= 0, sum V = 1, W*(V) minimises
#   (X1 - X0 W)' V (X1 - X0 W) + ridge |W|^2 over the simplex, ridge = 1e-10 x the mean diagonal of X0' V X0; V minimises
#   the pre-period outcome MSPE of W*(V). Inner problem solved exactly: NNLS on the augmented system as the start, then the
#   KKT equations on the support with an active-set check of every multiplier. Outer search (the problem is not convex):
#   differential evolution on V = softmax(theta) (theta in [-25, 25]^(K-1), which reaches weights of 1e-11) and on
#   V = theta^2 / sum theta^2 (theta in [0, 1]^K); every vertex V = e_r; Nelder-Mead in theta^2 from every vertex, every
#   near-vertex (1 - eps) e_r + eps e_s (eps 1e-4, 1e-6, 1e-8, 1e-10), the equal weights and 20 random points; the best
#   three restarted until they stop improving. The lowest pre-period MSPE found is the reference.
# Placebo rank as Abadie et al. (2010): the number of units (the treated unit included) whose post/pre RMSPE ratio is
#   at least the treated unit's; P = rank / units.
import json, os, warnings
import numpy as np
from scipy import optimize
warnings.filterwarnings('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-23-2026-12-09', 'data-sb23.json')))
OUT = os.environ.get('SB23FIX_OUT') or os.path.join(HERE, 'refs-sb23fix.json')


def setup(d, op):
    Y = np.array(d['outcomes'], float); T0 = d['prePeriods']
    rows = [np.array(v, float) for v in d['covariates'].values()]
    if op == 'mean': rows.append(Y[:, :T0].mean(1))
    elif isinstance(op, list): rows += [Y[:, t] for t in op]
    return Y, T0, np.array([(r - r.mean()) / r.std(ddof=1) for r in rows])


def qp(Q, c, w0):
    """min 0.5 w'Qw - c'w on the simplex from the feasible w0: KKT on the support, a negative weight leaves, a negative
    multiplier enters; returns the optimum (or None)"""
    J = len(c); w = w0.copy()
    for _ in range(200):
        S = np.where(w > 0)[0]
        A = np.block([[Q[np.ix_(S, S)], np.ones((len(S), 1))], [np.ones((1, len(S))), np.zeros((1, 1))]])
        sol = np.linalg.solve(A, np.concatenate([c[S], [1.0]]))
        z = np.zeros(J); z[S] = sol[:-1]
        if (z[S] <= 0).any():
            neg = S[z[S] <= 0]; a = min(w[k] / (w[k] - z[k]) for k in neg)
            w = w + a * (z - w); w[w <= 1e-15] = 0; w /= w.sum(); continue
        w = z; g = Q @ w - c; nu = -np.mean(g[S]); mult = g + nu
        scale = max(np.abs(c).max(), np.abs(g).max(), 1e-300)
        out = [k for k in range(J) if w[k] == 0 and mult[k] < -1e-12 * scale]
        if not out: return w
        k = min(out, key=lambda k: mult[k]); w = w * (1 - 1e-9); w[k] = 1e-9
    return None


class Fit:
    def __init__(self, Y, T0, X, tr, pool):
        self.Y, self.T0, self.X, self.tr, self.pool = Y, T0, X, tr, pool
        self.X0, self.X1 = X[:, pool], X[:, tr]

    def W(self, v):
        v = np.maximum(v, 0); v = v / v.sum(); J = len(self.pool)
        Q = (self.X0.T * v) @ self.X0; ridge = 1e-10 * np.mean(np.diag(Q)); Q = Q + ridge * np.eye(J); c = (self.X0.T * v) @ self.X1
        M = 1e4 * np.sqrt(np.max(np.diag(Q)))
        A = np.vstack([np.sqrt(v)[:, None] * self.X0, np.sqrt(ridge) * np.eye(J), M * np.ones((1, J))])
        b = np.concatenate([np.sqrt(v) * self.X1, np.zeros(J), [M]])
        w0, _ = optimize.nnls(A, b, maxiter=5000)
        w0 = w0 / w0.sum() if w0.sum() > 0 else np.ones(J) / J
        w = qp(Q, c, w0)
        if w is None: w = w0
        return w

    def mspe(self, v):
        w = self.W(v); g = self.Y[self.tr, :self.T0] - w @ self.Y[self.pool, :self.T0]
        return float(np.mean(g ** 2))

    def result(self, v):
        w = self.W(v); g = self.Y[self.tr] - w @ self.Y[self.pool]
        pre = np.sqrt(np.mean(g[:self.T0] ** 2)); post = np.sqrt(np.mean(g[self.T0:] ** 2))
        return {'preRmspe': float(pre), 'postRmspe': float(post), 'ratio': float(post / pre), 'V': (v / v.sum()).tolist(), 'W': w.tolist()}


def soft(th):
    z = np.concatenate([[0.0], th]); z = np.exp(z - z.max()); return z / z.sum()


def sq(th):
    a = np.sum(th ** 2); return th ** 2 / a if a > 0 else None


def search(F, K, seed):
    rng = np.random.default_rng(seed)
    best = [np.inf, None]
    def note(v, f):
        if f < best[0]: best[0], best[1] = f, np.array(v)
    fs = lambda th: F.mspe(soft(th))
    fq = lambda th: np.inf if sq(th) is None else F.mspe(sq(th))
    for r in range(K):
        e = np.eye(K)[r]; note(e, F.mspe(e))
    o = optimize.differential_evolution(fs, [(-25, 25)] * (K - 1), seed=seed, maxiter=300, popsize=20, tol=1e-12, polish=False)
    note(soft(o.x), o.fun)
    o = optimize.differential_evolution(fq, [(0, 1)] * K, seed=seed + 1, maxiter=300, popsize=20, tol=1e-12, polish=False)
    if sq(o.x) is not None: note(sq(o.x), o.fun)
    starts = [np.ones(K) / K] + [np.eye(K)[r] for r in range(K)]
    for eps in (1e-4, 1e-6, 1e-8, 1e-10):
        for r in range(K):
            for s in range(K):
                if s != r: v = (1 - eps) * np.eye(K)[r] + eps * np.eye(K)[s]; starts.append(v)
    starts += [rng.dirichlet(np.ones(K)) for _ in range(20)]
    runs = []
    for v in starts:
        o = optimize.minimize(fq, np.sqrt(v), method='Nelder-Mead', options={'maxfev': 2000, 'xatol': 1e-12, 'fatol': 1e-18, 'initial_simplex': None})
        runs.append(o); note(sq(o.x), o.fun)
    runs.sort(key=lambda o: o.fun)
    for o0 in runs[:3]:
        cur = o0
        for _ in range(20):
            o = optimize.minimize(fq, cur.x, method='Nelder-Mead', options={'maxfev': 3000, 'xatol': 1e-13, 'fatol': 1e-19})
            better = o.fun < cur.fun * (1 - 1e-12)
            if o.fun < cur.fun: cur = o
            if not better: break
        note(sq(cur.x), cur.fun)
    return best[1]


def ref(key, op):
    d = D[key]; Y, T0, X = setup(d, op); units = d['units']; tr = units.index(d['treated']); K = X.shape[0]
    donors = [j for j in range(len(units)) if j != tr]
    fits = [(tr, donors)] + [(j, [k for k in donors if k != j]) for j in donors]
    rows = []
    for i, (t, pool) in enumerate(fits):
        F = Fit(Y, T0, X, t, pool); v = search(F, K, 11 + i)
        rows.append({'unit': units[t], **F.result(v)})
        print(key, units[t], rows[-1]['preRmspe'], rows[-1]['ratio'], flush=True)
    rank = sum(1 for r in rows if r['ratio'] >= rows[0]['ratio'])
    return {'main': rows[0], 'placebo': rows[1:], 'rank': rank, 'p': rank / len(rows)}


if __name__ == '__main__':
    import sys   # optional: the data sets to run (default all three); each run merges its keys into the output file
    keys = sys.argv[1:] or ['scA', 'scAunits', 'scB']
    R = {k: ref(k, D[k].get('outcomePredictors', 'mean')) for k in keys}
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    old.update(R); json.dump({k: old[k] for k in sorted(old)}, open(OUT, 'w'), indent=1)
    print('wrote', OUT)
