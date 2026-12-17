# Reference values for statistics batch 8 (8 Dec 2026): multiple t tests (5.9), compact letter display (5.16), Tukey's
# non-additivity (3.29), plate normalisation and standard curves (11.1), B-score (11.3), curve area, smoothing and
# derivatives (10.13), drug combination synergy (10.19).
# Independent of Tally's code: NumPy, SciPy and statsmodels, each method written here from its paper.
# Run: python make_refs_sb8.py (writes refs-sb8.json). MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os, itertools
import numpy as np, scipy, statsmodels
from scipy import stats, optimize
import statsmodels.api as sm
from statsmodels.stats.multitest import multipletests

rng = np.random.default_rng(81208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}}
r2 = lambda a: [float(v) for v in np.round(a, 2)]

# 5.9 multiple t tests: scipy ttest_ind (Welch and Student), statsmodels multipletests (holm, fdr_bh)
rows = []
for i in range(40):
    shift = 1.5 if i % 5 == 0 else 0.0
    rows.append({'name': 'g%d' % i, 'group1': r2(rng.normal(10, 1, 4)), 'group2': r2(rng.normal(10 + shift, 1.3, 5))})
def mt(rows, equal):
    res = [stats.ttest_ind(r['group2'], r['group1'], equal_var=equal) for r in rows]
    p = np.array([x.pvalue for x in res])
    return {'t': [float(x.statistic) for x in res], 'df': [float(x.df) for x in res], 'p': p.tolist(),
            'holm': multipletests(p, method='holm')[1].tolist(), 'bh': multipletests(p, method='fdr_bh')[1].tolist(),
            'diff': [float(np.mean(r['group2']) - np.mean(r['group1'])) for r in rows]}
out['multit'] = {'rows': rows, 'welch': mt(rows, False), 'student': mt(rows, True)}

# 5.16 compact letters: Piepho (2004) insert and absorb, then sweep; sets of group indexes
def cld(k, different):
    cols = [set(range(k))]
    for i in range(k):
        for j in range(i + 1, k):
            if not different[i][j]: continue
            new = []
            for c in cols:
                if i in c and j in c: new += [c - {i}, c - {j}]
                else: new.append(c)
            keep = []
            for a, c in enumerate(new):
                if any(b != a and c <= d and (not d <= c or b < a) for b, d in enumerate(new)): continue
                keep.append(c)
            cols = keep
    for ci in range(len(cols)):
        for t in sorted(cols[ci]):
            others = [u for u in cols[ci] if u != t]
            if all(any(e != ci and t in d and u in d for e, d in enumerate(cols)) for u in others) and any(e != ci and t in d for e, d in enumerate(cols)):
                cols[ci] = cols[ci] - {t}
    cols = [c for c in cols if c]
    cols.sort(key=lambda c: (min(c), -len(c)))
    abc = 'abcdefghijklmnopqrstuvwxyz'
    letters = [''.join(abc[n] for n, c in enumerate(cols) if t in c) for t in range(k)]
    # the defining property: two groups share a letter exactly when they were not found different
    for i in range(k):
        for j in range(i + 1, k):
            assert (len(set(letters[i]) & set(letters[j])) > 0) == (not different[i][j])
    return letters
cases = []
for k, dens in [(4, None), (6, 0.5), (8, 0.4), (10, 0.6)]:
    if dens is None:
        D = [[False] * 4 for _ in range(4)]
        for i, j in [(0, 2), (0, 3), (1, 3)]: D[i][j] = D[j][i] = True
    else:
        # an interval-like structure from sorted means, so that letters are meaningful, plus random flips
        m = np.sort(rng.normal(0, 1, k)); D = [[False] * k for _ in range(k)]
        for i in range(k):
            for j in range(i + 1, k):
                d = abs(m[i] - m[j]) > 1.0 or rng.random() < dens * 0.2
                D[i][j] = D[j][i] = bool(d)
    cases.append({'k': k, 'different': D, 'letters': cld(k, D)})
out['cld'] = cases

# 3.29 Tukey non-additivity: OLS of y on row and column factors plus the squared additive fit (the 1-df term), F by
# statsmodels compare_f_test; slope and suggested power from the closed form
def tukey(T):
    T = np.array(T, float); r, c = T.shape
    y = T.ravel(); R = np.repeat(np.arange(r), c); C = np.tile(np.arange(c), r)
    X = np.column_stack([np.ones(r * c)] + [(R == i).astype(float) for i in range(1, r)] + [(C == j).astype(float) for j in range(1, c)])
    add = sm.OLS(y, X).fit(); q = add.fittedvalues ** 2
    full = sm.OLS(y, np.column_stack([X, q])).fit()
    F, p, _ = full.compare_f_test(add)
    g = T.mean(); ri = T.mean(1) - g; cj = T.mean(0) - g
    D = (T * np.outer(ri, cj)).sum() / ((ri ** 2).sum() * (cj ** 2).sum())
    return {'table': T.tolist(), 'F': float(F), 'p': float(p), 'dfRem': int(full.df_resid), 'slope': float(D), 'power': float(1 - D * g),
            'ssRemainder': float(full.ssr)}
T1 = (np.add.outer(rng.normal(20, 4, 5), rng.normal(0, 3, 4)) * 0 + np.exp(np.add.outer(np.log(rng.uniform(5, 30, 5)), np.log(rng.uniform(1, 4, 4)))) + rng.normal(0, 1, (5, 4)))
out['tukey'] = [tukey(np.round(T1, 2)), tukey(np.round(np.add.outer(rng.normal(10, 2, 3), rng.normal(0, 2, 6)) + rng.normal(0, 0.5, (3, 6)), 2))]

# 11.1 plate normalisation: percent of control per plate, mean and median of the control and blank wells
wells = []
for plate in (1, 2):
    lvl = 1000 * plate
    for i in range(4): wells.append({'plate': plate, 'role': 'control', 'value': float(np.round(rng.normal(lvl, 40), 1))})
    for i in range(3): wells.append({'plate': plate, 'role': 'blank', 'value': float(np.round(rng.normal(50, 5), 1))})
    for i in range(10): wells.append({'plate': plate, 'role': 'sample', 'value': float(np.round(rng.uniform(50, lvl), 1))})
def pnorm(wells, f):
    res = []
    for w in wells:
        c = f([v['value'] for v in wells if v['plate'] == w['plate'] and v['role'] == 'control'])
        b = f([v['value'] for v in wells if v['plate'] == w['plate'] and v['role'] == 'blank'])
        res.append(100 * (w['value'] - b) / (c - b))
    return res
out['pnorm'] = {'wells': wells, 'mean': pnorm(wells, np.mean), 'median': pnorm(wells, np.median)}

# 11.1 standard curve: SciPy curve_fit of the log-logistic curve (drc LL.4 / LL.5 form), inverse prediction, delta method
# by central differences on ln x0 (parameters and the mean response)
def ll(x, b, c, d, e, f=1.0):
    with np.errstate(divide='ignore', over='ignore'):
        t = b * (np.log(x) - np.log(e))
        return c + (d - c) / (1 + np.exp(t)) ** f
def inv(th, y0, five):
    b, c, d, e = th[:4]; f = th[4] if five else 1.0
    s = (y0 - c) / (d - c)
    if not (0 < s < 1): return None
    z = (1 / s) ** (1 / f) - 1
    return math.log(e) + math.log(z) / b
def stdcurve(x, y, unknowns, five, level=0.95, lloq=None, uloq=None):
    x = np.array(x, float); y = np.array(y, float)
    p0 = [-1.0, y.min(), y.max(), float(np.median(x[x > 0]))] + ([1.0] if five else [])
    th, pc = optimize.curve_fit(ll, x, y, p0=p0, maxfev=100000, xtol=1e-14, ftol=1e-14, gtol=1e-14)
    df = len(x) - len(th); s2 = ((y - ll(x, *th)) ** 2).sum() / df; t = stats.t.ppf((1 + level) / 2, df)
    pos = x[x > 0]; lo = lloq or pos.min(); hi = uloq or pos.max()
    res = []
    for u in unknowns:
        y0 = float(np.mean(u)); m = len(u); L = inv(th, y0, five)
        if L is None: res.append(None); continue
        g = np.zeros(len(th))
        for j in range(len(th)):
            h = 1e-6 * max(1, abs(th[j])); a = th.copy(); a[j] += h; bb = th.copy(); bb[j] -= h
            g[j] = (inv(a, y0, five) - inv(bb, y0, five)) / (2 * h)
        hy = 1e-6 * max(1, abs(y0)); gy = (inv(th, y0 + hy, five) - inv(th, y0 - hy, five)) / (2 * hy)
        se = math.sqrt(g @ pc @ g + gy * gy * s2 / m); x0 = math.exp(L)
        res.append({'estimate': x0, 'seLog': se, 'lo': math.exp(L - t * se), 'hi': math.exp(L + t * se),
                    'flag': 'below_lloq' if x0 < lo else 'above_uloq' if x0 > hi else None})
    return {'theta': th.tolist(), 'sigma': math.sqrt(s2), 'unknowns': res}
xs = [0, 0, 1, 1, 3, 3, 10, 10, 30, 30, 100, 100, 300, 300, 1000, 1000]
ys = [float(np.round(v, 3)) for v in ll(np.array(xs, float), -1.1, 0.08, 2.6, 60.0) + rng.normal(0, 0.04, len(xs))]
unk = [[0.5, 0.52], [1.2, 1.25, 1.18], [2.3], [0.1], [3.5], [2.55, 2.5]]
ys5 = [float(np.round(v, 3)) for v in ll(np.array(xs, float), -0.9, 0.1, 2.8, 80.0, 0.6) + rng.normal(0, 0.03, len(xs))]
out['stdcurve'] = {'x': xs, 'y': ys, 'unknowns': unk, 'll4': stdcurve(xs, ys, unk, False),
                   'y5': ys5, 'll5': stdcurve(xs, ys5, unk, True)}

# 11.3 B-score: Tukey's median polish (rows first; at most 10 sweeps; stop when the sum of |residuals| changes by less
# than 0.01 of itself), then residual / MAD (median |r - median r|)
def medpolish(Z, maxit=10, eps=0.01):
    z = Z.copy(); nr, nc = z.shape; r = np.zeros(nr); c = np.zeros(nc); t = 0.0; old = 0.0
    for it in range(maxit):
        rd = np.array([np.nanmedian(z[i]) if np.any(~np.isnan(z[i])) else 0.0 for i in range(nr)]); z -= rd[:, None]; r += rd
        d = np.median(c); c -= d; t += d
        cd = np.array([np.nanmedian(z[:, j]) if np.any(~np.isnan(z[:, j])) else 0.0 for j in range(nc)]); z -= cd[None, :]; c += cd
        d = np.median(r); r -= d; t += d
        new = np.nansum(np.abs(z))
        if new == 0 or abs(new - old) < eps * new: break
        old = new
    return z, t, r, c
bwells = []; bres = []
for plate in (1, 2):
    Z = 100 + np.add.outer(np.linspace(-8, 8, 8), np.linspace(-5, 10, 12)) + rng.normal(0, 3, (8, 12))
    Z[0, :] += 15; Z = np.round(Z, 2)
    if plate == 2: Z[3, 4] = np.nan
    z, t, r, c = medpolish(Z)
    res = z[~np.isnan(z)]; mad = np.median(np.abs(res - np.median(res)))
    for i in range(8):
        for j in range(12):
            if not np.isnan(Z[i, j]):
                bwells.append({'plate': plate, 'row': i + 1, 'column': j + 1, 'value': float(Z[i, j])}); bres.append(float(z[i, j] / mad))
out['bscore'] = {'wells': bwells, 'b': bres}

# 10.13 curve area: trapezoid of y - baseline; SE (Gagnon and Peterson 1998) sum of squared trapezoid weights times
# SEM^2; z interval by scipy.stats.norm; peaks found by inserting the baseline crossings and splitting into runs
def area(x, reps, baseline, minh, level=0.95):
    x = np.array(x, float); y = np.array([np.mean(r) for r in reps]); sem = np.array([np.std(r, ddof=1) / math.sqrt(len(r)) for r in reps])
    d = y - baseline; net = float(np.sum(np.diff(x) * (d[1:] + d[:-1]) / 2))
    w = np.zeros(len(x)); w[1:] += np.diff(x) / 2; w[:-1] += np.diff(x) / 2
    se = float(math.sqrt(np.sum(w ** 2 * sem ** 2))); z = stats.norm.ppf((1 + level) / 2)
    X = [x[0]]; D = [d[0]]
    for i in range(1, len(x)):
        if (d[i - 1] > 0) != (d[i] > 0) and d[i - 1] != d[i]:
            xc = x[i - 1] + (x[i] - x[i - 1]) * (0 - d[i - 1]) / (d[i] - d[i - 1])
            if xc != X[-1]: X.append(xc); D.append(0.0)
        X.append(x[i]); D.append(d[i])
    peaks = []; run = []
    for xi, di in zip(X, D):
        if di > 0: run.append((xi, di))
        else:
            if run: peaks.append((run, xi))
            run = []
    if run: peaks.append((run, None))
    res = []
    for run, endx in peaks:
        pts = list(run)
        # the run is bounded by zero points at its crossings (not at the curve's own ends)
        i0 = X.index(pts[0][0])
        if i0 > 0: pts = [(X[i0 - 1], 0.0)] + pts
        if endx is not None: pts = pts + [(endx, 0.0)]
        px = np.array([p[0] for p in pts]); pd = np.array([p[1] for p in pts])
        a = float(np.sum(np.diff(px) * (pd[1:] + pd[:-1]) / 2)); j = int(np.argmax([p[1] for p in run]))
        h = run[j][1]
        if h >= minh: res.append({'start': float(px[0]), 'end': float(px[-1]), 'x': float(run[j][0]), 'height': float(h), 'area': a})
    return {'x': x.tolist(), 'replicates': reps, 'net': net, 'se': se, 'lo': net - z * se, 'hi': net + z * se, 'peaks': res,
            'baseline': baseline, 'minHeight': minh}
xa = np.round(np.linspace(0, 20, 30) + rng.uniform(-0.2, 0.2, 30), 2)
truth = 3 * np.exp(-(xa - 5) ** 2 / 2) + 1.5 * np.exp(-(xa - 14) ** 2 / 3) + 0.3 * np.sin(xa * 3) + 0.4
reps = [r2(truth[i] + rng.normal(0, 0.3, 3)) for i in range(len(xa))]
out['area'] = [area(xa.tolist(), reps, 0.0, 0.0), area(xa.tolist(), reps, 0.8, 0.5)]
ys = np.round(np.sin(xa) * 5 + rng.normal(0, 1, len(xa)), 3)
def smooth(y, k):
    n = len(y); return [float(np.mean(y[max(0, i - k):min(n, i + k + 1)])) for i in range(n)]
def deriv(x, y):
    x = np.asarray(x); y = np.asarray(y); g = np.empty(len(y))
    g[0] = (y[1] - y[0]) / (x[1] - x[0]); g[-1] = (y[-1] - y[-2]) / (x[-1] - x[-2])
    g[1:-1] = (y[2:] - y[:-2]) / (x[2:] - x[:-2]); return g
out['smooth'] = {'x': xa.tolist(), 'y': ys.tolist(), 's2': smooth(ys, 2), 's5': smooth(ys, 5), 'd1': deriv(xa, ys).tolist(), 'd2': deriv(xa, deriv(xa, ys)).tolist()}

# 10.19 drug combination synergy. Bliss (1939) and HSA from the observed monotherapy means; Loewe from SciPy curve_fit
# log-logistic monotherapy curves, the isobole equation a/xA(y) + b/xB(y) = 1 solved by brentq; ZIP (Yadav et al. 2015)
# from conditional curves with lower plateau the fitted single-agent effect and upper plateau 100.
def llf(x, b, c, d, le):
    x = np.asarray(x, float)
    with np.errstate(divide='ignore', over='ignore', invalid='ignore'):
        t = b * (np.log(x) - le)
        h = 1 / (1 + np.exp(t))
    return c + (d - c) * h
def fit_free(x, y):
    best = None
    for b0 in (-1.0, -3.0, 1.0):
        for le0 in np.log(np.unique(np.asarray(x)[np.asarray(x) > 0])):
            try:
                th, _ = optimize.curve_fit(llf, x, y, p0=[b0, min(y), max(y), le0], maxfev=20000, xtol=1e-15, ftol=1e-15, gtol=1e-15)
            except RuntimeError:
                continue
            rss = np.sum((np.asarray(y) - llf(x, *th)) ** 2)
            if best is None or rss < best[0]: best = (rss, th)
    b, c, d, le = best[1]
    if c > d: b, c, d = -b, d, c
    return np.array([b, c, d, le])
def fit_fixed(x, y, lower):
    best = None
    for b0 in (-1.0, -3.0, 1.0, 3.0):
        for le0 in np.log(np.unique(np.asarray(x)[np.asarray(x) > 0])):
            g = lambda xx, b, le: llf(xx, b, lower, 100.0, le)
            try:
                th, _ = optimize.curve_fit(g, x, y, p0=[b0, le0], maxfev=20000, xtol=1e-15, ftol=1e-15, gtol=1e-15)
            except RuntimeError:
                continue
            rss = np.sum((np.asarray(y) - g(x, *th)) ** 2)
            if best is None or rss < best[0]: best = (rss, th)
    return best[1]
def synergy(rows):
    A = np.array([r['doseA'] for r in rows]); B = np.array([r['doseB'] for r in rows]); Y = np.array([r['response'] for r in rows])
    m = lambda a, b: float(np.mean(Y[(A == a) & (B == b)]))
    thA = fit_free(A[B == 0], Y[B == 0]); thB = fit_free(B[A == 0], Y[A == 0])
    fa = lambda x: float(llf(x, *thA)); fb = lambda x: float(llf(x, *thB))
    def dose(th, y):
        b, c, d, le = th; s = (d - c) / (y - c) - 1
        return math.exp(le + math.log(s) / b)
    cells = []
    aB = {b: fit_fixed(A[B == b], Y[B == b], fb(b)) for b in np.unique(B) if b > 0}
    bA = {a: fit_fixed(B[A == a], Y[A == a], fa(a)) for a in np.unique(A) if a > 0}
    for a in np.unique(A):
        for b in np.unique(B):
            if a == 0 or b == 0: continue
            y = m(a, b); ya = m(a, 0); yb = m(0, b)
            bl = ya + yb - ya * yb / 100; hs = max(ya, yb)
            lo = max(thA[1], thB[1]); hi = min(thA[2], thB[2])
            F = lambda e: a / dose(thA, e) + b / dose(thB, e) - 1
            try: lw = optimize.brentq(F, lo + (hi - lo) * 1e-12, hi - (hi - lo) * 1e-12, xtol=1e-14, rtol=1e-14)
            except ValueError: lw = None
            pa, pb = fa(a), fb(b); e = pa + pb - pa * pb / 100
            comb = (float(llf(a, aB[b][0], pb, 100.0, aB[b][1])) + float(llf(b, bA[a][0], pa, 100.0, bA[a][1]))) / 2
            cells.append({'doseA': float(a), 'doseB': float(b), 'observed': y, 'bliss': y - bl, 'hsa': y - hs,
                          'loewe': None if lw is None else y - lw, 'zip': comb - e})
    return {'thetaA': [thA[0], thA[1], thA[2], math.exp(thA[3])], 'thetaB': [thB[0], thB[1], thB[2], math.exp(thB[3])], 'cells': cells}
syn_rows = []
dosesA = [0, 0.1, 0.3, 1, 3, 10]; dosesB = [0, 0.5, 1.5, 5, 15, 50]
for a in dosesA:
    for b in dosesB:
        # a combination stronger than Bliss: the effect of each agent's dose boosted by the other's presence
        ea = (a * (1 + b / 20)) ** 1.2 / (1 + (a * (1 + b / 20)) ** 1.2); eb = (b / 5) / (1 + b / 5)
        for k in range(2):
            syn_rows.append({'doseA': a, 'doseB': b, 'response': float(np.round(100 * (ea + eb - ea * eb) * 0.95 + rng.normal(0, 2.5), 2))})
out['synergy'] = {'rows': syn_rows, **synergy(syn_rows)}

# @@MORE@@

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb8.json'), 'w') as f:
    json.dump(out, f, indent=1)
print('wrote refs-sb8.json', list(out))
