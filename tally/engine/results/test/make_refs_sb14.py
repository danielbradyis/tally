# Statistics batch 14 (8 Dec 2026): reference values for sb14.test.mjs, written from the papers, independently of the JS.
# Run: python make_refs_sb14.py  (NumPy, SciPy). Writes refs-sb14.json beside this file.
import json, os, sys
import numpy as np
from scipy import stats, optimize

OUT = {}
here = os.path.dirname(os.path.abspath(__file__))
part = sys.argv[1:] or None
if os.path.exists(os.path.join(here, 'refs-sb14.json')):
    OUT = json.load(open(os.path.join(here, 'refs-sb14.json')))


def want(k):
    return part is None or k in part


# ---- 3.26 stability: Eberhart and Russell 1966, Shukla 1972, Wricke 1962, Purchase et al. 2000 ----
def stability(geno, env, y):
    gs = list(dict.fromkeys(geno)); es = list(dict.fromkeys(env))
    g, e = len(gs), len(es)
    cells = {}
    for a, b, v in zip(geno, env, y):
        cells.setdefault((a, b), []).append(v)
    M = np.array([[np.mean(cells[(a, b)]) for b in es] for a in gs])
    resid = [v - np.mean(cells[(a, b)]) for a, b, v in zip(geno, env, y)]
    dfe = sum(len(c) - 1 for c in cells.values())
    s2e = float(np.sum(np.square(resid)) / dfe) if dfe > 0 else None
    r = stats.hmean([len(c) for c in cells.values()])
    envmean = M.mean(0); grand = M.mean(); I = envmean - grand
    out = []
    Z = M - M.mean(1, keepdims=True) - envmean[None, :] + grand
    W = (Z ** 2).sum(1)
    U, s, Vt = np.linalg.svd(Z)
    ss = s ** 2
    for i in range(g):
        X = np.column_stack([np.ones(e), envmean])
        coef, *_ = np.linalg.lstsq(X, M[i], rcond=None)
        b = coef[1]
        dev = M[i] - M[i].mean() - b * I
        devms = float(dev @ dev / (e - 2))
        se = np.sqrt(devms / (I @ I))
        t = (b - 1) / se
        lr = stats.linregress(envmean, M[i])
        sh = g / ((g - 2) * (e - 1)) * W[i] - W.sum() / ((g - 1) * (g - 2) * (e - 1))
        p1 = U[i, 0] * np.sqrt(s[0]); p2 = U[i, 1] * np.sqrt(s[1])
        asv = np.sqrt((ss[0] / ss[1] * p1) ** 2 + p2 ** 2)
        out.append(dict(mean=M[i].mean(), slope=b, intercept=coef[0], r2=lr.rvalue ** 2, se=se, t=t, p=2 * stats.t.sf(abs(t), e - 2),
                        devms=devms, s2d=None if s2e is None else devms - s2e / r,
                        F=None if s2e is None else devms / (s2e / r), Fp=None if s2e is None else stats.f.sf(devms / (s2e / r), e - 2, dfe),
                        W=W[i], shukla=sh, ipca1abs=abs(p1), ipca2abs=abs(p2), asv=asv))
    return dict(genotypes=out, ss=list(ss[:min(g - 1, e - 1)]), s2e=s2e, r=r)


if want('stability'):
    rng = np.random.default_rng(326)
    g, e = 7, 5
    G = rng.normal(0, 2, g); En = rng.normal(0, 5, e); B = rng.normal(1, 0.3, g)
    geno, env, y = [], [], []
    for i in range(g):
        for j in range(e):
            for rep in range(2 if (i + j) % 3 else 3):   # unbalanced replicates
                geno.append('G%d' % i); env.append('E%d' % j)
                y.append(round(float(50 + G[i] + B[i] * En[j] + rng.normal(0, 1)), 3))
    ref = stability(geno, env, y)
    # a cell-mean-only version (one row per cell)
    g2, e2, y2 = [], [], []
    rng2 = np.random.default_rng(3261)
    for i in range(5):
        for j in range(4):
            g2.append('A%d' % i); e2.append(j); y2.append(round(float(rng2.normal(10 + j * (1 + 0.2 * i), 1)), 3))
    OUT['stability'] = dict(geno=geno, env=env, y=y, ref=ref, geno2=g2, env2=e2, y2=y2, ref2=stability(g2, e2, y2))


# ---- 3.27 dispersion effects: Box and Meyer 1986; ln s of replicates (Bartlett and Kendall 1946) ----
if want('dispersion'):
    import itertools
    rng = np.random.default_rng(327)
    # a 2^(5-1) design, E = ABCD, 16 runs; location A, B, AB; dispersion on C
    base = np.array(list(itertools.product([-1, 1], repeat=4)))[:, ::-1]
    D = np.column_stack([base, base.prod(1)])
    y = 10 + 3 * D[:, 0] - 2 * D[:, 1] + 1.5 * D[:, 0] * D[:, 1] + rng.normal(0, 1, 16) * np.exp(0.6 * D[:, 2])
    y = np.round(y, 4)
    X = np.column_stack([np.ones(16), D[:, 0], D[:, 1], D[:, 0] * D[:, 1]])
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    e = y - X @ beta
    terms = ['A', 'B', 'C', 'D', 'E', 'A:C', 'B:D']
    col = {'A': D[:, 0], 'B': D[:, 1], 'C': D[:, 2], 'D': D[:, 3], 'E': D[:, 4]}
    def c(t):
        v = np.ones(16)
        for p in t.split(':'): v = v * col[p]
        return v
    bm = []
    for t in terms:
        cc = c(t)
        sp = float(np.sum(e[cc > 0] ** 2)); sm = float(np.sum(e[cc < 0] ** 2))
        bm.append(dict(term=t, ssPlus=sp, ssMinus=sm, fStar=np.log(sp / sm)))
    # default model: all main effects
    X2 = np.column_stack([np.ones(16), D]); b2, *_ = np.linalg.lstsq(X2, y, rcond=None); e2 = y - X2 @ b2
    bm2 = [float(np.log(np.sum(e2[D[:, j] > 0] ** 2) / np.sum(e2[D[:, j] < 0] ** 2))) for j in range(5)]
    # replicated 2^3, 4 replicates
    D3 = np.array(list(itertools.product([-1, 1], repeat=3)))[:, ::-1]
    reps = [list(np.round(5 + D3[i, 0] + rng.normal(0, 1, 4) * np.exp(0.5 * D3[i, 1]), 4)) for i in range(8)]
    lns = [float(np.log(np.std(r, ddof=1))) for r in reps]
    eff = [float(np.mean(np.array(lns)[D3[:, j] > 0]) - np.mean(np.array(lns)[D3[:, j] < 0])) for j in range(3)]
    ab = D3[:, 0] * D3[:, 1]
    eff.append(float(np.mean(np.array(lns)[ab > 0]) - np.mean(np.array(lns)[ab < 0])))
    OUT['dispersion'] = dict(design=D.tolist(), y=list(y), location=['A', 'B', 'A:B'], terms=terms, boxMeyer=bm, residuals=list(e), coef=list(beta),
                             defaultF=bm2, design3=D3.tolist(), reps=reps, lnS=lns, effects=eff)


# ---- 5.15 Williams 1971, 1972 and Shirley 1977: isotonic means by scikit-learn PAVA, the null by NumPy simulation ----
def williams_null(r, df, B, rng):
    k = len(r) - 1; r = np.asarray(r, float)
    out = []
    m = rng.normal(size=(B, k + 1)) / np.sqrt(r)
    s = np.ones(B) if df is None else np.sqrt(rng.chisquare(df, B) / df)
    for i in range(1, k + 1):
        best = np.full(B, -np.inf); sw = 0; sv = np.zeros(B)
        for u in range(i, 0, -1):
            sw += r[u]; sv = sv + r[u] * m[:, u]; best = np.maximum(best, sv / sw)
        out.append(np.sort((best - m[:, 0]) / (s * np.sqrt(1 / r[i] + 1 / r[0]))))
    return out


def top_iso(vals, w):
    from sklearn.isotonic import IsotonicRegression
    if len(vals) == 1: return vals[0]
    return IsotonicRegression().fit(np.arange(len(vals)), vals, sample_weight=w).predict([len(vals) - 1])[0]


if want('williams'):
    from sklearn.isotonic import IsotonicRegression
    rng = np.random.default_rng(515)
    sizes = [8, 6, 6, 7, 6]
    shift = [0, 0.2, 1.0, 0.8, 2.0]
    groups = [list(np.round(10 + sh + rng.normal(0, 1, n), 3)) for n, sh in zip(sizes, shift)]
    k = len(groups) - 1; N = sum(sizes)
    means = np.array([np.mean(g) for g in groups]); r = np.array(sizes, float)
    df = N - (k + 1); s2 = sum(np.sum((np.array(g) - np.mean(g)) ** 2) for g in groups) / df
    iso = IsotonicRegression().fit(np.arange(k), means[1:], sample_weight=r[1:]).predict(np.arange(k))
    tb = [(top_iso(means[1:i + 1], r[1:i + 1]) - means[0]) / np.sqrt(s2 * (1 / r[i] + 1 / r[0])) for i in range(1, k + 1)]
    null = williams_null(sizes, df, 1000000, np.random.default_rng(5151))
    crit = [float(np.quantile(n, 0.95)) for n in null]
    p = [float((np.sum(n >= t) + 1) / (len(n) + 1)) for n, t in zip(null, tb)]
    # Shirley: re-rank control and doses 1..i at each step
    sw = []
    for i in range(1, k + 1):
        pool = np.concatenate(groups[:i + 1]); rk = stats.rankdata(pool); Np = len(pool)
        cuts = np.cumsum([0] + sizes[:i + 1]); mr = np.array([rk[cuts[j]:cuts[j + 1]].mean() for j in range(i + 1)])
        V = np.sum((rk - (Np + 1) / 2) ** 2) / (Np - 1)
        sw.append((top_iso(mr[1:], r[1:i + 1]) - mr[0]) / np.sqrt(V * (1 / r[i] + 1 / r[0])))
    nullS = williams_null(sizes, None, 1000000, np.random.default_rng(5152))
    critS = [float(np.quantile(n, 0.95)) for n in nullS]
    pS = [float((np.sum(n >= t) + 1) / (len(n) + 1)) for n, t in zip(nullS, sw)]
    OUT['williams'] = dict(groups=groups, iso=list(iso), tbar=tb, s=np.sqrt(s2), df=df, crit=crit, p=p, shirley=sw, critS=critS, pS=pS,
                           table05=[1.645, 1.716, 1.739, 1.750, 1.756])   # Williams (1971) table 1, df infinite, alpha 0.05, k = 1..5


# ---- 9.9 survey estimation: Wolter 2007 ch. 6, Cochran 1977; samplics TaylorEstimator (MIT) as a second check ----
def svy(y, w, strata, clusters, fpcN, kind, lonely='adjust'):
    y = np.asarray(y, float); w = np.asarray(w, float); n = len(y)
    W = w.sum(); mean = (w * y).sum() / W
    zrow = w * y if kind == 'total' else w * (y - mean) / W
    keys = list(zip(strata, clusters))
    psus = {}
    for k, z in zip(keys, zrow): psus[k] = psus.get(k, 0.0) + z
    hs = list(dict.fromkeys(strata))
    allz = np.array(list(psus.values())); grand = allz.mean()
    V = 0.0
    for h in hs:
        zh = np.array([v for (s, c), v in psus.items() if s == h]); nh = len(zh)
        f = 0.0 if fpcN is None else nh / fpcN[h]
        if nh > 1: V += (1 - f) * nh / (nh - 1) * np.sum((zh - zh.mean()) ** 2)
        elif lonely == 'adjust': V += (1 - f) * (zh[0] - grand) ** 2
    df = len(psus) - len(hs)
    est = (w * y).sum() if kind == 'total' else mean
    s2 = n / (n - 1) * np.sum(w * (y - mean) ** 2) / W
    srs = W * W * s2 / n if kind == 'total' else s2 / n
    se = np.sqrt(V); t = stats.t.ppf(0.975, df)
    return dict(est=est, se=se, lower=est - t * se, upper=est + t * se, deff=V / srs, df=df)


if want('survey'):
    rng = np.random.default_rng(99)
    strata, clusters, y, w, yb, cat = [], [], [], [], [], []
    for h in range(4):
        for c in range(3 + h % 2):
            m = rng.integers(3, 8)
            for j in range(m):
                strata.append('s%d' % h); clusters.append('c%d' % c)
                yy = round(float(20 + 3 * h + rng.normal(0, 2) + 0.5 * c), 3); y.append(yy)
                w.append(round(float(rng.uniform(5, 30)), 2)); yb.append(int(yy > 24)); cat.append(['a', 'b', 'c'][int(rng.integers(0, 3))])
    Nh = {'s0': 10, 's1': 12, 's2': 6, 's3': 20}
    fpc = [Nh[s] for s in strata]
    res = {}
    for kind in ['mean', 'total']:
        res[kind] = svy(y, w, strata, clusters, None, kind)
        res[kind + 'Fpc'] = svy(y, w, strata, clusters, Nh, kind)
    res['prop'] = [svy([1.0 if c == k else 0.0 for c in cat], w, strata, clusters, None, 'mean') for k in ['a', 'b', 'c']]
    res['srs'] = svy(y, w, ['all'] * len(y), list(range(len(y))), None, 'mean')
    # lonely PSU: stratum s4 with one cluster
    st2 = strata + ['s4'] * 3; cl2 = clusters + ['c0'] * 3; y2 = y + [30.0, 31.5, 29.0]; w2 = w + [10.0, 12.0, 9.0]
    res['lonelyAdjust'] = svy(y2, w2, st2, cl2, None, 'mean', 'adjust'); res['lonelyRemove'] = svy(y2, w2, st2, cl2, None, 'mean', 'remove')
    # samplics: the same designs
    from samplics.estimation import TaylorEstimator
    from samplics.utils.types import PopParam
    PP = dict(mean=PopParam.mean, total=PopParam.total, proportion=PopParam.prop)
    psu = [s + ':' + c for s, c in zip(strata, clusters)]
    chk = {}
    for kind in ['mean', 'total']:
        e = TaylorEstimator(PP[kind]); e.estimate(y=np.array(y), samp_weight=np.array(w), stratum=np.array(strata), psu=np.array(psu))
        chk[kind] = dict(est=float(e.point_est), se=float(e.stderror))
        e = TaylorEstimator(PP[kind]); e.estimate(y=np.array(y), samp_weight=np.array(w), stratum=np.array(strata), psu=np.array(psu),
                                               fpc={h: 1 - len(set(c for s, c in zip(strata, clusters) if s == h)) / Nh[h] for h in Nh})
        chk[kind + 'Fpc'] = dict(est=float(e.point_est), se=float(e.stderror))
    e = TaylorEstimator(PP['proportion']); e.estimate(y=np.array(cat), samp_weight=np.array(w), stratum=np.array(strata), psu=np.array(psu))
    chk['prop'] = dict(est={str(k): float(v) for k, v in e.point_est.items()}, se={str(k): float(v) for k, v in e.stderror.items()})
    OUT['survey'] = dict(y=y, w=w, strata=strata, clusters=clusters, fpc=fpc, cat=cat, ref=res, samplics=chk,
                         lonely=dict(y=y2, w=w2, strata=st2, clusters=cl2))


# ---- 9.5 synthetic control: Abadie, Diamond and Hainmueller 2010; SciPy SLSQP, polished by the KKT equations on its support ----
def synth_w(x1, X0):
    # exact: every support S, the equality-constrained least squares on S (KKT), the best with all weights > 0
    import itertools
    J = X0.shape[1]
    f = lambda w: np.sum((x1 - X0 @ w) ** 2)
    best, bw = np.inf, None
    for k in range(1, J + 1):
        for S in itertools.combinations(range(J), k):
            S = list(S); A = X0[:, S]
            K = np.zeros((k + 1, k + 1)); K[:-1, :-1] = 2 * A.T @ A; K[:-1, -1] = 1; K[-1, :-1] = 1
            try: sol = np.linalg.solve(K, np.concatenate([2 * A.T @ x1, [1]]))
            except np.linalg.LinAlgError: continue
            if (sol[:-1] > 0).all():
                w = np.zeros(J); w[S] = sol[:-1]
                if f(w) < best: best, bw = f(w), w
    # SciPy SLSQP as a check
    r = optimize.minimize(f, np.full(J, 1 / J), method='SLSQP', bounds=[(0, 1)] * J, constraints=[{'type': 'eq', 'fun': lambda w: w.sum() - 1}], options=dict(ftol=1e-15, maxiter=2000))
    assert r.fun >= best * (1 - 1e-6), (r.fun, best)
    return bw


if want('synth'):
    rng = np.random.default_rng(95)
    J, T, T0 = 9, 30, 20
    trend = np.cumsum(rng.normal(0, 1, (J, T)), 1) + rng.normal(0, 5, (J, 1)) + 50
    true_w = np.array([0.5, 0.3, 0.2] + [0] * (J - 3))
    treated = true_w @ trend + rng.normal(0, 0.4, T) + np.concatenate([np.zeros(T0), np.linspace(2, 6, T - T0)])
    Y = np.round(np.vstack([treated, trend]), 4)
    units = ['T'] + ['D%d' % j for j in range(J)]
    w = synth_w(Y[0, :T0], Y[1:, :T0].T)
    synth = w @ Y[1:]; gap = Y[0] - synth
    pre = np.sqrt(np.mean(gap[:T0] ** 2)); post = np.sqrt(np.mean(gap[T0:] ** 2))
    ratios = [post / pre]
    for d in range(1, J + 1):
        pool = [k for k in range(1, J + 1) if k != d]
        wd = synth_w(Y[d, :T0], Y[pool, :T0].T); gd = Y[d] - wd @ Y[pool]
        ratios.append(np.sqrt(np.mean(gd[T0:] ** 2)) / np.sqrt(np.mean(gd[:T0] ** 2)))
    rank = 1 + sum(r > ratios[0] for r in ratios)
    OUT['synth'] = dict(outcomes=Y.tolist(), units=units, T0=T0, w=list(w), gap=list(gap), pre=pre, post=post, ratios=ratios, rank=int(rank), p=rank / (J + 1))


# ---- 8.21 GAM: natural cubic spline in the truncated-power basis (Hastie, Tibshirani and Friedman 2009, eq. 5.4-5.5),
# penalty int f''^2 by Simpson's rule per knot interval (exact: f'' is linear there); GCV (Wood 2017 4.6) and REML (Wood 2011) ----
def gam_ref(x, y, Z, k, method):
    n = len(y); u = np.unique(x); knots = np.quantile(u, np.linspace(0, 1, k))
    K = k
    def d(j, t):   # j 0-based, j <= K-2
        return (np.maximum(t - knots[j], 0) ** 3 - np.maximum(t - knots[K - 1], 0) ** 3) / (knots[K - 1] - knots[j])
    def d2(j, t):
        return (6 * np.maximum(t - knots[j], 0) - 6 * np.maximum(t - knots[K - 1], 0)) / (knots[K - 1] - knots[j])
    def basis(t):
        return np.column_stack([t] + [d(j, t) - d(K - 2, t) for j in range(K - 2)])
    def basis2(t):
        return np.column_stack([np.zeros_like(t)] + [d2(j, t) - d2(K - 2, t) for j in range(K - 2)])
    Om = np.zeros((K - 1, K - 1))
    for i in range(K - 1):
        a, b = knots[i], knots[i + 1]; pts = np.array([a, (a + b) / 2, b]); B2 = basis2(pts)
        Om += (b - a) / 6 * (np.outer(B2[0], B2[0]) + 4 * np.outer(B2[1], B2[1]) + np.outer(B2[2], B2[2]))
    Bx = basis(np.asarray(x, float)); means = Bx.mean(0); Bc = Bx - means
    X = np.column_stack([np.ones(n)] + ([np.asarray(Z, float).T] if Z is not None else []) + [Bc])
    off = X.shape[1] - (K - 1); p = X.shape[1]
    S = np.zeros((p, p)); S[off:, off:] = Om
    ev = np.linalg.eigvalsh(Om); rk = int(np.sum(ev > 1e-10 * ev.max())); ldS = np.sum(np.log(ev[ev > 1e-10 * ev.max()]))
    XtX = X.T @ X; Xty = X.T @ y
    def fit(lam):
        M = XtX + lam * S; beta = np.linalg.solve(M, Xty); e = y - X @ beta
        Ainv = np.linalg.inv(M); tauv = np.diag(Ainv @ XtX)
        return beta, e @ e, tauv, M, Ainv
    def crit(r):
        lam = np.exp(r); beta, rss, tauv, M, _ = fit(lam); tau = tauv.sum()
        if method == 'GCV': return n * rss / (n - tau) ** 2
        Dp = rss + lam * beta @ S @ beta; Mp = p - rk
        return (n - Mp) / 2 * (1 + np.log(2 * np.pi * Dp / (n - Mp))) + np.linalg.slogdet(M)[1] / 2 - (rk * r + ldS) / 2
    grid = np.linspace(-15, 25, 401); vals = [crit(g) for g in grid]; i = int(np.argmin(vals))
    r = optimize.minimize_scalar(crit, bracket=(grid[max(i - 1, 0)], grid[i], grid[min(i + 1, 400)]), tol=1e-12).x
    lam = np.exp(r); beta, rss, tauv, M, Ainv = fit(lam); tau = tauv.sum()
    sig2 = rss / (n - tau)
    tg = np.linspace(u[0], u[-1], 100); Bg = basis(tg) - means; fg = Bg @ beta[off:]
    seg = np.sqrt(np.einsum('ij,jk,ik->i', Bg, Ainv[off:, off:] * sig2, Bg))
    return dict(lam=lam, edf=tauv[off:].sum(), tau=tau, scale=sig2, gcv=n * rss / (n - tau) ** 2 if method == 'GCV' else None,
                coef=list(beta[:off]), se=list(np.sqrt(np.diag(Ainv)[:off] * sig2)), fitted=list(X @ beta), smooth=list(fg), smoothSe=list(seg))


if want('gam'):
    rng = np.random.default_rng(821)
    n = 200; x = np.round(rng.uniform(0, 10, n), 4); z = np.round(rng.normal(0, 1, n), 4)
    y = np.round(np.sin(x / 1.6) * 3 + 0.8 * z + rng.normal(0, 0.7, n), 4)
    OUT['gam'] = dict(x=list(x), y=list(y), z=list(z),
                      reml=gam_ref(x, y, [z], 10, 'REML'), gcv=gam_ref(x, y, [z], 10, 'GCV'), gcv6=gam_ref(x, y, None, 6, 'GCV'))


def dump():
    def clean(o):
        if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)): return [clean(v) for v in o]
        if isinstance(o, np.ndarray): return clean(o.tolist())
        if isinstance(o, (np.floating,)): return float(o)
        if isinstance(o, (np.integer,)): return int(o)
        return o
    json.dump(clean(OUT), open(os.path.join(here, 'refs-sb14.json'), 'w'), indent=0)


dump()
