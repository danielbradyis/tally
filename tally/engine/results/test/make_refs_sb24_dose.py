# References for statistics batch 24 (9 Dec 2026), row 10.7: sb24.test.mjs reads refs-sb24-dose.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas with NumPy and SciPy, independently of the
# JavaScript (dosecurves.mjs was not read for this file; only its documented model forms and outputs are matched).
# Run: <venv>/bin/python -I make_refs_sb24_dose.py   (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0)
# Data: tally/docs/jobs/stats-batch-24-2026-12-09/data-sb24-dose.json; the engine's answers were saved first
# (engine-answers-sb24-dose.json, commit 29bed0ae2).
#
# Models (X = log10 dose, a dose of 0 taken as the limit at X = -inf):
#   biphasic  Y = bottom + (top - bottom) [f / (1 + 10^((L1 - X) h1)) + (1 - f) / (1 + 10^((L2 - X) h2))], L1 < L2
#   bell      Y = base + (peak - base) / (1 + 10^((L1 - X) h1)) + (final - peak) / (1 + 10^((L2 - X) h2)), L1 < L2
#   operational (Black and Leff 1983) E = basal + (Em - basal) tau^n A^n / ((A + KA)^n + tau^n A^n), shared basal, Em, KA, n;
#     tau per curve; Em fixed when given. EC50 = KA / ((2 + tau^n)^(1/n) - 1) (Black and Leff 1983).
# Global search: scipy differential_evolution over the nonlinear parameters (L1, h1, L2, h2, f / log KA, n, log tau) with the
# linear parameters profiled out by numpy lstsq (variable projection), then all parameters polished by scipy least_squares
# (xtol, ftol, gtol 1e-15) in natural units, from the DE point and from 30 random starts; the lowest RSS kept.
# Covariance s^2 (J'J)^-1 with J by complex-step differentiation (statsmodels approx_fprime_cs); delta-method SEs by complex
# step on the derived quantities.
import json, os
import numpy as np
from scipy import optimize
from statsmodels.tools.numdiff import approx_fprime_cs

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '../../../docs/jobs/stats-batch-24-2026-12-09/data-sb24-dose.json')))
LN10 = np.log(10)

def logx(x):
    x = np.asarray(x, float)
    with np.errstate(divide='ignore'):
        return np.where(x > 0, np.log10(np.where(x > 0, x, 1)), -np.inf)

def sigm(L, h, X):   # 1 / (1 + 10^((L - X) h)); 0 at X = -inf; complex-safe
    out = np.zeros(len(X), dtype=np.result_type(L, h, complex if np.iscomplexobj(L) or np.iscomplexobj(h) else float))
    m = np.isfinite(X)
    out[m] = 1 / (1 + 10 ** ((L - X[m]) * h))
    return out

def fit_general(model, nl_bounds, linear_basis, y, n_lin, extra_constraint=lambda nl: True, seed=7):
    def vp(nl):
        if not extra_constraint(nl):
            return 1e30
        B = linear_basis(nl)
        c, *_ = np.linalg.lstsq(B, y, rcond=None)
        r = y - B @ c
        return float(r @ r)
    best = None
    for s in range(3):
        de = optimize.differential_evolution(vp, nl_bounds, seed=seed + s, tol=1e-12, maxiter=3000, popsize=40, polish=True)
        if best is None or de.fun < best.fun:
            best = de
    nl0 = best.x
    c0, *_ = np.linalg.lstsq(linear_basis(nl0), y, rcond=None)
    th0 = np.concatenate([c0, nl0])
    res = lambda th: y - model(th)
    cands = [th0]
    rng = np.random.default_rng(seed)
    for _ in range(30):
        nl = np.array([rng.uniform(a, b) for a, b in nl_bounds])
        if not extra_constraint(nl):
            continue
        c, *_ = np.linalg.lstsq(linear_basis(nl), y, rcond=None)
        cands.append(np.concatenate([c, nl]))
    out = None
    for th in cands:
        try:
            ls = optimize.least_squares(res, th, xtol=1e-15, ftol=1e-15, gtol=1e-15, max_nfev=20000, method='lm')
        except Exception:
            continue
        if not extra_constraint(ls.x[n_lin:]):
            continue
        q = float(ls.fun @ ls.fun)
        if out is None or q < out[1]:
            out = (ls.x, q)
    return out

def covariance(model, th, y):
    J = approx_fprime_cs(th, lambda t: model(t))
    r = y - model(th).real
    n, p = J.shape
    s2 = float(r @ r) / (n - p)
    return s2 * np.linalg.inv(J.real.T @ J.real), s2

def dm(fn, th, V):
    g = approx_fprime_cs(th, lambda t: np.atleast_1d(fn(t))).ravel()
    return float(fn(th).real), float(np.sqrt(g @ V @ g))

refs = {}
# ---- biphasic and bell
for key, bell in [('biphasic', False), ('bell', True), ('bell2', True)]:
    d = D[key]
    X = logx(d['x']); y = np.array(d['y'], float)
    lo, hi = X[np.isfinite(X)].min(), X[np.isfinite(X)].max()
    nlb = [(lo - 2, hi + 2), (0.05, 10), (lo - 2, hi + 2), (0.05, 10)] + ([] if bell else [(0.001, 0.999)])
    def basis(nl, bell=bell, X=X):
        s1, s2 = sigm(nl[0], nl[1], X).real, sigm(nl[2], nl[3], X).real
        if bell:
            return np.column_stack([1 - s1, s1 - s2, s2])
        S = nl[4] * s1 + (1 - nl[4]) * s2
        return np.column_stack([1 - S, S])
    nlin = 3 if bell else 2
    # theta: bell [base, peak, final, L1, h1, L2, h2]; biphasic [bottom, top, L1, h1, L2, h2, f]
    def model(th, bell=bell, X=X):
        if bell:
            b, pk, fi, L1, h1, L2, h2 = th
            return b + (pk - b) * sigm(L1, h1, X) + (fi - pk) * sigm(L2, h2, X)
        b, t, L1, h1, L2, h2, f = th
        return b + (t - b) * (f * sigm(L1, h1, X) + (1 - f) * sigm(L2, h2, X))
    ok = lambda nl: nl[0] < nl[2] and nl[1] > 0 and nl[3] > 0 and (bell or 0 < nl[4] < 1)
    th, q = fit_general(model, nlb, basis, y, nlin, ok)
    V, s2 = covariance(model, th, y)
    se = np.sqrt(np.diag(V))
    order = [0, 1, 2, 3, 4, 5, 6] if bell else [0, 1, 6, 2, 3, 4, 5]   # engine order: bottom, top, fraction1, L1, h1, L2, h2
    refs[key] = {'estimate': [float(th[i]) for i in order], 'se': [float(se[i]) for i in order], 'rss': q}

# ---- operational model
def op_fit(curves, em_fixed=None):
    X = np.concatenate([logx(c['x']) for c in curves]); y = np.concatenate([np.array(c['y'], float) for c in curves])
    cj = np.concatenate([np.full(len(c['x']), j) for j, c in enumerate(curves)])
    J = len(curves)
    lo, hi = X[np.isfinite(X)].min(), X[np.isfinite(X)].max()
    def g_of(k, n, taus, X=X):
        A = np.where(np.isfinite(X), 10.0 ** np.where(np.isfinite(X), X, 0), 0)
        KA = 10 ** k; tau = 10 ** np.asarray(taus)[cj]
        num = (tau * A) ** n
        return num / ((A + KA) ** n + num)
    nlb = [(lo - 2, hi + 2), (0.2, 5)] + [(-3, 4)] * J
    if em_fixed is None:
        basis = lambda nl: np.column_stack([1 - g_of(nl[0], nl[1], nl[2:]), g_of(nl[0], nl[1], nl[2:])])
        def model(th):
            b, em, k, n = th[:4]
            return b + (em - b) * g_of(k, n, th[4:])
        nlin = 2
        yy = y
        th, q = fit_general(model, nlb, basis, yy, nlin)
    else:
        basis = lambda nl: (1 - g_of(nl[0], nl[1], nl[2:]))[:, None]
        def lin_y(nl):
            return y - em_fixed * g_of(nl[0], nl[1], nl[2:])
        # variable projection with the fixed Em: y - Em g = basal (1 - g)
        def vp(nl):
            B = basis(nl); yy = lin_y(nl)
            c, *_ = np.linalg.lstsq(B, yy, rcond=None)
            r = yy - B @ c; return float(r @ r)
        best = min((optimize.differential_evolution(vp, nlb, seed=7 + s, tol=1e-12, maxiter=3000, popsize=40) for s in range(3)), key=lambda r: r.fun)
        c0, *_ = np.linalg.lstsq(basis(best.x), lin_y(best.x), rcond=None)
        def model(th):
            b, k, n = th[:3]
            return b + (em_fixed - b) * g_of(k, n, th[3:])
        ls = optimize.least_squares(lambda t: y - model(t), np.concatenate([c0, best.x]), xtol=1e-15, ftol=1e-15, gtol=1e-15, method='lm', max_nfev=20000)
        th, q = ls.x, float(ls.fun @ ls.fun)
    V, s2 = covariance(model, th, y)
    se = np.sqrt(np.diag(V))
    iK = 2 if em_fixed is None else 1; iN = iK + 1; iT = iN + 1
    curves_out = []
    for j in range(J):
        logec = lambda t, j=j: t[iK] - np.log10((2 + 10 ** (t[iN] * t[iT + j])) ** (1 / t[iN]) - 1)
        emaxf = lambda t, j=j: t[0] + ((t[1] if em_fixed is None else em_fixed) - t[0]) * 10 ** (t[iN] * t[iT + j]) / (1 + 10 ** (t[iN] * t[iT + j]))
        ratio = lambda t, j=j: t[iT + j] - t[iK]
        curves_out.append({'logEC50': dm(logec, th, V), 'emax': dm(emaxf, th, V), 'logTauOverKA': dm(ratio, th, V)})
    return {'estimate': th.tolist(), 'se': se.tolist(), 'rss': q, 'curves': curves_out}

refs['operational'] = op_fit(D['operational']['curves'])
refs['partial'] = op_fit(D['partial']['curves'], D['partial']['em'])
json.dump(refs, open(os.path.join(HERE, 'refs-sb24-dose.json'), 'w'), indent=1)
print(json.dumps({k: v['rss'] for k, v in refs.items()}))
