# Reference values for statistics batch 13 (8 Dec 2026): GWAS by a mixed model (19.9), QTL mapping (19.10), isotope
# mixing (18.13), home range and resource selection (18.19), SMA group tests (18.16), independent contrasts (18.12).
# Independent of Tally's code: NumPy, SciPy, statsmodels and DendroPy, with each method written here from its paper.
# Run: python make_refs_sb13.py (writes refs-sb13.json beside it). MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os
import numpy as np, scipy, statsmodels
from scipy import stats, optimize
import statsmodels.api as sm

rng = np.random.default_rng(131208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}}

def L(a):
    a = np.asarray(a, dtype=float)
    return [None if np.isnan(v) else float(v) for v in a.ravel()] if a.ndim == 1 else [L(r) for r in a]

# ---------------------------------------------------------------- 19.9 GWAS, EMMAX (Kang et al. 2010)
def gwas_data():
    fam, sibs, m = 30, 5, 400
    chrom = np.repeat([1, 2, 3, 4], m // 4)
    p = rng.uniform(0.1, 0.9, m)
    G = []
    for f in range(fam):
        pa = rng.binomial(1, p, (2, m)); ma = rng.binomial(1, p, (2, m))
        for s in range(sibs):
            a = pa[rng.integers(0, 2, m), np.arange(m)]; b = ma[rng.integers(0, 2, m), np.arange(m)]
            G.append(a + b)
    G = np.array(G, dtype=float); n = G.shape[0]
    u = rng.normal(0, 0.15, m)
    cov = rng.normal(0, 1, n)
    y = (G - G.mean(0)) @ u + 0.8 * G[:, 10] - 0.6 * G[:, 250] + 0.5 * cov + rng.normal(0, 1.2, n)
    G[rng.random(G.shape) < 0.01] = np.nan
    y[[3, 40, 77, 101, 140]] = np.nan
    G[:, 5] = 1.0; G[0, 5] = np.nan   # one marker without variation
    return G, y, cov, chrom

def vanraden(Z, scale):
    return Z @ Z.T / scale

def reml_delta(K, y, X):
    n, p = X.shape
    def nll(ld):
        V = K + math.exp(ld) * np.eye(n)
        Vi = np.linalg.inv(V)
        XtViX = X.T @ Vi @ X
        b = np.linalg.solve(XtViX, X.T @ Vi @ y)
        r = y - X @ b
        s2 = r @ Vi @ r / (n - p)
        return 0.5 * ((n - p) * math.log(s2) + np.linalg.slogdet(V)[1] + np.linalg.slogdet(XtViX)[1])
    grid = np.linspace(-12, 12, 97)
    vals = [nll(v) for v in grid]
    k = int(np.argmin(vals))
    r = optimize.minimize_scalar(nll, bounds=(grid[max(k - 1, 0)], grid[min(k + 1, 96)]), method='bounded', options={'xatol': 1e-10})
    d = math.exp(r.x)
    V = K + d * np.eye(n); Vi = np.linalg.inv(V)
    b = np.linalg.solve(X.T @ Vi @ X, X.T @ Vi @ y); rr = y - X @ b
    sg = rr @ Vi @ rr / (n - p)
    return d, sg

def emmax(G, y, cov, chrom, loco):
    use = ~np.isnan(y)
    Gu, yu, cu = G[use], y[use], cov[use]
    n = len(yu)
    af = np.nanmean(Gu, 0) / 2
    keep = (af > 0) & (af < 1) & (np.nanstd(Gu, 0) > 0)
    Z = np.where(np.isnan(Gu), 0.0, Gu - 2 * af)
    Zk = Z[:, keep]; ak = af[keep]
    K = vanraden(Zk, np.sum(2 * ak * (1 - ak)))
    X = np.column_stack([np.ones(n), cu])
    d, sg = reml_delta(K, yu, X)
    res = []; cache = {}
    for j in range(G.shape[1]):
        if not keep[j]:
            res.append(None); continue
        if loco:
            if chrom[j] not in cache:
                other = keep & (chrom != chrom[j])
                cache[chrom[j]] = vanraden(Z[:, other], np.sum(2 * af[other] * (1 - af[other])))
            Kc = cache[chrom[j]]
        else:
            Kc = K
        fit = sm.GLS(yu, np.column_stack([X, Z[:, j]]), sigma=Kc + d * np.eye(n)).fit()
        res.append([fit.params[-1], fit.bse[-1], fit.tvalues[-1], fit.pvalues[-1]])
    ps = np.array([r[3] for r in res if r is not None])
    lam = np.median(stats.chi2.isf(ps, 1)) / stats.chi2.ppf(0.5, 1)
    return {'delta': d, 'sigmaG2': sg, 'h2': 1 / (1 + d), 'lambda': lam, 'df': n - 3, 'n': n,
            'beta': [None if r is None else r[0] for r in res], 'se': [None if r is None else r[1] for r in res],
            't': [None if r is None else r[2] for r in res], 'p': [None if r is None else r[3] for r in res]}

G, y, cov, chrom = gwas_data()
out['gwas'] = {'genotypes': L(G), 'phenotype': L(y), 'covariates': [[float(c)] for c in cov], 'chromosome': [int(c) for c in chrom],
               'plain': emmax(G, y, cov, chrom, False), 'loco': emmax(G, y, cov, chrom, True)}
def ols_scan(G, y, cov):
    use = ~np.isnan(y); Gu, yu, cu = G[use], y[use], cov[use]
    af = np.nanmean(Gu, 0) / 2
    res = []
    for j in range(G.shape[1]):
        x = Gu[:, j]
        if np.nanstd(x) == 0: res.append(None); continue
        x = np.where(np.isnan(x), 2 * af[j], x)
        f = sm.OLS(yu, np.column_stack([np.ones(len(yu)), cu, x])).fit()
        res.append([f.params[-1], f.bse[-1], f.tvalues[-1], f.pvalues[-1]])
    return {k: [None if r is None else r[i] for r in res] for i, k in enumerate(['beta', 'se', 't', 'p'])}
out['gwas']['ols'] = ols_scan(G, y, cov)
print('gwas', out['gwas']['plain']['h2'], out['gwas']['plain']['lambda'], out['gwas']['loco']['lambda'])

# ---------------------------------------------------------------- 19.10 QTL mapping (Haley and Knott 1992; Churchill and Doerge 1994)
def hald(d): return 0.5 * (1 - math.exp(-2 * d / 100))
def trans(cross, r):
    if cross == 'backcross': return np.array([[1 - r, r], [r, 1 - r]])
    s = 1 - r
    return np.array([[s * s, 2 * r * s, r * r], [r * s, s * s + r * r, r * s], [r * r, 2 * r * s, s * s]])
PRI = {'backcross': np.array([0.5, 0.5]), 'f2': np.array([0.25, 0.5, 0.25])}

def sim_cross(cross, n, chroms, qtl, miss):
    k = 2 if cross == 'backcross' else 3
    G = []; true_q = np.zeros((n, k))
    for i in range(n):
        row = []
        for c, pos in enumerate(chroms):
            pts = sorted(set(pos) | ({qtl[1]} if qtl[0] == c else set()))
            st = rng.choice(k, p=PRI[cross]); prev = pts[0]; vals = {}
            for x in pts:
                st = rng.choice(k, p=trans(cross, hald(x - prev))[st]); prev = x; vals[x] = st
            if qtl[0] == c: true_q[i, vals[qtl[1]]] = 1
            row += [vals[x] for x in pos]
        G.append(row)
    G = np.array(G, dtype=float)
    eff = np.array([0, 1.0]) if k == 2 else np.array([-0.8, 0.3, 0.8])
    y = true_q @ eff + rng.normal(0, 1, n)
    G[rng.random(G.shape) < miss] = np.nan
    y[[2, 9]] = np.nan
    return G, y

def hmm_probs(cross, g, mpos, x):
    # forward-backward over the markers plus the position x (exact posterior given all markers of the individual)
    k = 2 if cross == 'backcross' else 3
    pts = sorted(set(mpos) | {x}); idx = {v: i for i, v in enumerate(pts)}
    emit = np.ones((len(pts), k))
    for j, v in enumerate(mpos):
        if not np.isnan(g[j]):
            e = np.zeros(k); e[int(g[j])] = 1; emit[idx[v]] *= e
    f = np.zeros((len(pts), k)); b = np.ones((len(pts), k))
    f[0] = PRI[cross] * emit[0]
    for t in range(1, len(pts)): f[t] = (f[t - 1] @ trans(cross, hald(pts[t] - pts[t - 1]))) * emit[t]
    for t in range(len(pts) - 2, -1, -1): b[t] = trans(cross, hald(pts[t + 1] - pts[t])) @ (emit[t + 1] * b[t + 1])
    pr = f[idx[x]] * b[idx[x]]
    return pr / pr.sum()

def qtl_ref(cross, G, y, chroms, step, B):
    use = ~np.isnan(y); Gu, yu = G[use], y[use]; n = len(yu); k = 2 if cross == 'backcross' else 3
    tss = np.sum((yu - yu.mean()) ** 2)
    scan = []; designs = []; off = 0
    for c, pos in enumerate(chroms):
        cols = list(range(off, off + len(pos))); off += len(pos)
        grid = sorted(set(pos) | {pos[0] + s * step for s in range(1, 10000) if pos[0] + s * step < pos[-1] - 1e-9})
        for x in grid:
            P = np.array([hmm_probs(cross, Gu[i, cols], pos, x) for i in range(n)])
            Xd = P[:, [1]] if k == 2 else np.column_stack([P[:, 2] - P[:, 0], P[:, 1]])
            f = sm.OLS(yu, sm.add_constant(Xd, has_constant='add')).fit()
            scan.append({'chrom': c, 'x': x, 'lod': n / 2 * math.log10(tss / f.ssr), 'b': list(f.params[1:])})
            designs.append(sm.add_constant(Xd, has_constant='add'))
    single = []
    for j in range(G.shape[1]):
        ok = ~np.isnan(Gu[:, j]); gj = Gu[ok, j]; yj = yu[ok]
        Xd = (gj == 1).astype(float)[:, None] if k == 2 else np.column_stack([gj - 1, (gj == 1).astype(float)])
        f = sm.OLS(yj, sm.add_constant(Xd, has_constant='add')).fit()
        single.append({'n': int(ok.sum()), 'lod': ok.sum() / 2 * math.log10(np.sum((yj - yj.mean()) ** 2) / f.ssr), 'f': f.fvalue, 'p': f.f_pvalue})
    # permutation maxima (NumPy generator), with a bootstrap SE of the 0.95 quantile
    H = [np.linalg.pinv(D) for D in designs]
    mx = np.empty(B)
    for b in range(B):
        yp = rng.permutation(yu)
        best = min(np.sum((yp - D @ (h @ yp)) ** 2) for D, h in zip(designs, H))
        mx[b] = n / 2 * math.log10(tss / best)
    thr = float(np.quantile(mx, 0.95))
    bs = [np.quantile(rng.choice(mx, B), 0.95) for _ in range(200)]
    return {'scan': scan, 'single': single, 'threshold95': thr, 'thresholdSe': float(np.std(bs)), 'n': n}

chroms = [[0, 12, 25, 41, 60], [0, 18, 30, 52]]
for cross, n in [('backcross', 120), ('f2', 140)]:
    Gq, yq = sim_cross(cross, n, chroms, (0, 33.0), 0.06)
    out['qtl_' + cross] = {'genotypes': L(Gq), 'phenotype': L(yq), 'chromosome': [1] * 5 + [2] * 4, 'positions': [float(v) for c in chroms for v in c],
                           'ref': qtl_ref(cross, Gq, yq, chroms, 2.0, 10000)}
    print(cross, max(s['lod'] for s in out['qtl_' + cross]['ref']['scan']), out['qtl_' + cross]['ref']['threshold95'], out['qtl_' + cross]['ref']['thresholdSe'])

# ---------------------------------------------------------------- 18.13 isotope mixing (Phillips 2001; Phillips and Koch 2002)
# two isotopes (d13C, d15N), three sources, a trophic enrichment factor; plain mass balance by NumPy solve, and the
# concentration-weighted form solved in its original ratio form by SciPy fsolve (not the linearised system)
src = np.array([[-26.0, 4.0], [-18.0, 9.0], [-12.0, 2.5]]); tef = np.array([0.5, 3.0]); conc = np.array([[40.0, 2.0], [35.0, 8.0], [42.0, 4.0]])
mixes = np.array([[-19.0, 8.5], [-15.2, 7.1], [-28.0, 3.0]])
D = src + tef
plain_f = [list(np.linalg.solve(np.vstack([D.T, np.ones(3)]), np.append(mx, 1))) for mx in mixes]
def conc_f(mx):
    def eq(f):
        f = np.append(f, 1 - f.sum())
        return [np.sum(f * conc[:, j] * D[:, j]) / np.sum(f * conc[:, j]) - mx[j] for j in range(2)]
    f = optimize.fsolve(eq, [0.3, 0.3], xtol=1e-14)
    f = np.append(f, 1 - f.sum())
    shares = [list(f * conc[:, j] / np.sum(f * conc[:, j])) for j in range(2)]
    return {'f': list(f), 'shares': shares}
# one isotope, two sources by hand: f1 = (mix - d2) / (d1 - d2) = (-20 - -12) / (-26 - -12) = 8 / 14
out['isotope'] = {'sources': L(src), 'tef': list(tef), 'conc': L(conc), 'mixtures': L(mixes), 'plain': plain_f,
                  'conc_f': [conc_f(mx) for mx in mixes[:2]], 'hand': 8 / 14}
# grouping: five sources, two pairs averaged a priori
src5 = np.array([[-26.0, 4.0], [-25.0, 5.0], [-18.0, 9.0], [-12.0, 2.5], [-13.0, 3.5]])
G3 = np.array([src5[:2].mean(0), src5[2], src5[3:].mean(0)]) + tef
out['isotope']['src5'] = L(src5)
out['isotope']['grouped'] = list(np.linalg.solve(np.vstack([G3.T, np.ones(3)]), np.append(mixes[0], 1)))

# ---------------------------------------------------------------- 18.19 home range (Mohr 1947; Worton 1989) and RSF (Fieberg et al. 2021)
from scipy.spatial import ConvexHull
rh = np.random.default_rng(1819)
pts = np.vstack([rh.normal([0, 0], 120, (80, 2)), rh.normal([600, 200], 80, (50, 2)), rh.normal([200, 700], 200, (20, 2))])
def mcp_ref(P, pc):
    c = P.mean(0); d = np.hypot(*(P - c).T); keep = P[d <= np.quantile(d, pc / 100) * (1 + 1e-12)]
    return {'area': ConvexHull(keep).volume, 'kept': int(len(keep))}
def kde_ref(P, pc, h=None, cells=200):
    n = len(P)
    if h is None: h = math.sqrt(0.5 * (P[:, 0].var(ddof=1) + P[:, 1].var(ddof=1))) * n ** (-1 / 6)
    x0, y0 = P.min(0) - 4 * h; x1, y1 = P.max(0) + 4 * h
    side = max(x1 - x0, y1 - y0) / cells
    nx, ny = max(1, math.ceil((x1 - x0) / side - 1e-9)), max(1, math.ceil((y1 - y0) / side - 1e-9))
    gx = x0 + (np.arange(nx) + 0.5) * side; gy = y0 + (np.arange(ny) + 0.5) * side
    GX, GY = np.meshgrid(gx, gy)
    f = np.zeros_like(GX)
    for p in P: f += np.exp(-((GX - p[0]) ** 2 + (GY - p[1]) ** 2) / (2 * h * h))
    f /= 2 * math.pi * n * h * h
    v = np.sort(f.ravel())[::-1]; cs = np.cumsum(v)
    k = int(np.searchsorted(cs, pc / 100 * v.sum()) + 1)
    return {'area': k * side * side, 'h': h}
out['home'] = {'x': L(pts[:, 0]), 'y': L(pts[:, 1]), 'mcp95': mcp_ref(pts, 95), 'mcp100': mcp_ref(pts, 100), 'mcp50': mcp_ref(pts, 50),
               'kde95': kde_ref(pts, 95), 'kde50': kde_ref(pts, 50, h=60.0, cells=300),
               'one_point_95': 2 * math.pi * 100.0 ** 2 * math.log(20)}   # one location, h = 100: the 95% isopleth of a circular normal
# RSF: six animals, two covariates; used points drawn with selection exp(0.8 x1 - 0.5 x2) from each animal's available points
ua, aa, U, Av = [], [], [], []
for a in range(6):
    avail = rh.normal(0, 1, (4000, 2)) + rh.normal(0, 0.3, 2)
    b = np.array([0.8, -0.5]) + rh.normal(0, 0.15, 2)
    w = np.exp(avail @ b); idx = rh.choice(4000, 60, p=w / w.sum())
    U += list(avail[idx]); ua += ['A%d' % a] * 60
    Av += list(avail[:500]); aa += ['A%d' % a] * 500
U = np.array(U); Av = np.array(Av)
def rsf_fit(U, Av, W=5000.0):
    X = sm.add_constant(np.vstack([U, Av])); y = np.r_[np.ones(len(U)), np.zeros(len(Av))]
    f = sm.GLM(y, X, family=sm.families.Binomial(), var_weights=np.r_[np.ones(len(U)), np.full(len(Av), W)]).fit(tol=1e-12)
    return f.params[1:], f.bse[1:]
b, se = rsf_fit(U, Av)
# stability: every second available point (so the half does not follow the input order; science review)
bh, _ = rsf_fit(U, Av[::2])
ids = sorted(set(ua)); ua_a = np.array(ua); aa_a = np.array(aa)
draws = []
for _ in range(4000):
    pick = rh.choice(ids, len(ids))
    draws.append(rsf_fit(np.vstack([U[ua_a == k] for k in pick]), np.vstack([Av[aa_a == k] for k in pick]))[0])
draws = np.array(draws)
out['rsf'] = {'used': L(U), 'available': L(Av), 'usedAnimal': ua, 'availableAnimal': aa, 'beta': list(b), 'se': list(se),
              'stability': float(np.max(np.abs(bh - b) / np.abs(b))), 'ci': [list(np.quantile(draws[:, j], [0.025, 0.975])) for j in range(2)],
              'bootSd': list(draws.std(0))}
print('home', out['home']['mcp95'], out['home']['kde95'], 'rsf', b, out['rsf']['ci'])

# ---------------------------------------------------------------- 18.16 SMA between groups (Warton and Weber 2002; Warton et al. 2006)
# common slope by full constrained maximum likelihood of each group's bivariate normal (SciPy minimize over b and every
# group's variances in the rotated coordinates), likelihood ratio against the unconstrained fit; then scipy f_oneway
rs = np.random.default_rng(1816)
def sma_data(slopes, elevs, ns, shift):
    X, Y, g = [], [], []
    for k, (b, a, m, s0) in enumerate(zip(slopes, elevs, ns, shift)):
        t = rs.normal(s0, 1, m); x = t + rs.normal(0, 0.25, m); y = a + b * t + rs.normal(0, 0.25 * b, m)
        X += list(x); Y += list(y); g += ['G%d' % k] * m
    return np.array(X), np.array(Y), np.array(g)
def mvn_ll(d, S):
    Si = np.linalg.inv(S); return -0.5 * (len(d) * np.linalg.slogdet(S)[1] + np.einsum('ij,jk,ik->', d, Si, d))
def sma_ref(X, Y, g):
    gs = sorted(set(g), key=list(g).index); D = [np.column_stack([X[g == k] - X[g == k].mean(), Y[g == k] - Y[g == k].mean()]) for k in gs]
    full = sum(mvn_ll(d, d.T @ d / len(d)) for d in D)
    sl = [np.sqrt(d[:, 1].var() / d[:, 0].var()) for d in D]
    def nll(th):
        b = math.exp(th[0]); ll = 0
        for k, d in enumerate(D):
            vu, vv = math.exp(th[1 + 2 * k]), math.exp(th[2 + 2 * k])
            Ri = np.linalg.inv(np.array([[-b, 1], [b, 1]]))   # (u, v) = R (x, y)
            ll += mvn_ll(d, Ri @ np.diag([vu, vv]) @ Ri.T)
        return -ll
    best = None
    for b0 in np.linspace(min(sl), max(sl), 5):
        th0 = [math.log(b0)]
        for d in D:
            u = d[:, 1] - b0 * d[:, 0]; v = d[:, 1] + b0 * d[:, 0]; th0 += [math.log(u.var()), math.log(v.var())]
        r = optimize.minimize(nll, th0, method='BFGS', options={'gtol': 1e-10})
        if best is None or r.fun < best.fun: best = r
    b = math.exp(best.x[0]); lr_ml = 2 * (full + best.fun)
    # Warton et al. (2006) test statistic at the common slope: sum of (n_g - 2.5) (-log(1 - r_g^2)), r_g the correlation of
    # residual y - b x with fitted axis y + b x in group g (Bartlett-corrected; science review of batch 13)
    lr = 0.0
    for d in D:
        rg = np.corrcoef(d[:, 1] - b * d[:, 0], d[:, 1] + b * d[:, 0])[0, 1]; lr += -(len(d) - 2.5) * math.log(1 - rg * rg)
    elev = stats.f_oneway(*[Y[g == k] - b * X[g == k] for k in gs]); shift = stats.f_oneway(*[Y[g == k] + b * X[g == k] for k in gs])
    return {'b': b, 'lr': lr, 'p': float(stats.chi2.sf(lr, len(gs) - 1)), 'elevF': float(elev.statistic), 'elevP': float(elev.pvalue),
            'shiftF': float(shift.statistic), 'shiftP': float(shift.pvalue), 'slopes': [float(v) for v in sl]}
Xs, Ys, gsma = sma_data([0.75, 0.78, 0.72], [0.0, 0.4, 0.1], [30, 25, 40], [0, 0.5, 1.5])
Xd, Yd, gd = sma_data([0.5, 1.2], [0.0, 0.0], [40, 40], [0, 0])
out['sma'] = {'x': L(Xs), 'y': L(Ys), 'group': list(gsma), 'ref': sma_ref(Xs, Ys, gsma), 'xd': L(Xd), 'yd': L(Yd), 'gd': list(gd), 'refd': sma_ref(Xd, Yd, gd)}
print('sma', out['sma']['ref'], out['sma']['refd']['p'])

# ---------------------------------------------------------------- 18.12 independent contrasts (Felsenstein 1985), by DendroPy
import dendropy
from dendropy.model import continuous
out['versions']['dendropy'] = dendropy.__version__
newick = ('(((A:1.2,B:0.8):0.5,(C:0.3,(D:0.6,E:0.9):0.4):1.1):0.7,((F:1.5,(G:0.2,H:0.25):1.0):0.4,(I:0.7,(J:1.1,(K:0.5,L:0.45):0.3):0.2):0.6):0.9,'
          '(M:2.0,N:1.4):0.3);')
sp = list('ABCDEFGHIJKL')   # M and N have no data and are pruned; the root is then bifurcating
rp = np.random.default_rng(1812)
xv = rp.normal(0, 1, len(sp)); yv = 0.6 * xv + rp.normal(0, 0.5, len(sp))
def pic_ref(newick, sp, traits):
    taxa = dendropy.TaxonNamespace()
    tree = dendropy.Tree.get(data=newick, schema='newick', taxon_namespace=taxa, preserve_underscores=True)
    tree.prune_taxa_with_labels([t.label for t in taxa if t.label not in sp]); tree.suppress_unifurcations()
    if len(tree.seed_node.child_nodes()) == 1: tree.reroot_at_node(tree.seed_node.child_nodes()[0]); tree.suppress_unifurcations()
    cm = dendropy.ContinuousCharacterMatrix.from_dict({s: [float(t[i]) for t in traits] for i, s in enumerate(sp)}, taxon_namespace=taxa)
    pic = continuous.PhylogeneticIndependentContrasts(tree=tree, char_matrix=cm)
    res = []
    for c in range(len(traits)):
        ct = pic.contrasts_tree(character_index=c)
        d = {}
        for nd in ct.postorder_internal_node_iter():
            key = ','.join(sorted(l.taxon.label for l in nd.leaf_iter()))
            d[key] = {'std': nd.pic_contrast_standardized, 'raw': nd.pic_contrast_raw, 'var': nd.pic_contrast_variance}
        res.append({'contrasts': d, 'root': ct.seed_node.pic_state_value})
    return res, tree
pr, ptree = pic_ref(newick, sp, [yv, xv])
keys = list(pr[0]['contrasts'])
cy = np.array([pr[0]['contrasts'][k]['std'] for k in keys]); cx = np.array([pr[1]['contrasts'][k]['std'] for k in keys])
fo = sm.OLS(cy, cx).fit()
# Brownian-motion GLS slope with C from DendroPy's root-to-MRCA depths (the identity PIC slope = GLS slope)
pdm = ptree.phylogenetic_distance_matrix(); tx = {t.label: t for t in ptree.taxon_namespace if t.label in sp}
ptree.calc_node_root_distances()
C = np.array([[pdm.mrca(tx[a], tx[b]).root_distance for b in sp] for a in sp])
gl = sm.GLS(yv, sm.add_constant(xv), sigma=C).fit()
out['pic'] = {'tree': newick, 'species': sp, 'x': list(xv), 'y': list(yv),
              'contrasts': {k: {'y': pr[0]['contrasts'][k], 'x': pr[1]['contrasts'][k]} for k in keys}, 'rootY': pr[0]['root'], 'rootX': pr[1]['root'],
              'slope': float(fo.params[0]), 'se': float(fo.bse[0]), 't': float(fo.tvalues[0]), 'p': float(fo.pvalues[0]), 'glsSlope': float(gl.params[1])}
print('pic', out['pic']['slope'], out['pic']['glsSlope'], len(keys))

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb13.json'), 'w'))
