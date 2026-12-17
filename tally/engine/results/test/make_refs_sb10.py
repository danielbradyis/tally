# Reference values for statistics batch 10 (8 Dec 2026): isolation by distance (19.7), genomic relationship matrix and
# GBLUP (19.12), genotype PCA with Tracy-Widom statistics (19.11), effective population size (19.6), phylogenetic signal
# and PGLS (18.12). Independent of Tally's code: NumPy, SciPy, statsmodels, scikit-allel and DendroPy, with the formulas
# written from the papers. Run: python make_refs_sb10.py (writes refs-sb10.json beside it).
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os, itertools
import numpy as np, scipy, statsmodels
from scipy import stats, optimize, special
import statsmodels.api as sm
import allel
import dendropy

rng = np.random.default_rng(101208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'scikit-allel': allel.__version__, 'dendropy': dendropy.__version__}}

# ---------------------------------------------------------------- 19.7 isolation by distance (Rousset 1997)
def sim_pops(k, n_per, L, coords, scale, miss=0.0):
    d = np.sqrt(((coords[:, None, :] - coords[None, :, :]) ** 2).sum(-1))
    S = np.exp(-d / scale) + 1e-9 * np.eye(k)
    Lc = np.linalg.cholesky(S)
    base = rng.normal(0, 1, L)
    field = (Lc @ rng.normal(0, 0.9, (k, L)))
    p = 1 / (1 + np.exp(-(base[None, :] + field)))
    G = []; pop = []
    for a in range(k):
        for _ in range(n_per):
            G.append(rng.binomial(2, p[a]).astype(float)); pop.append('P' + str(a + 1))
    G = np.array(G)
    if miss: G[rng.random(G.shape) < miss] = np.nan
    return G, pop, d

def wc_components(G, idx_a, idx_b):
    # scikit-allel Weir and Cockerham components for two populations; diploid calls from allele counts
    n, L = G.shape
    calls = np.full((L, n, 2), -1, dtype=int)
    for i in range(n):
        for l in range(L):
            v = G[i, l]
            if not np.isnan(v):
                calls[l, i] = [0, 0] if v == 0 else ([0, 1] if v == 1 else [1, 1])
    a, b, c = allel.weir_cockerham_fst(calls, [list(idx_a), list(idx_b)], max_allele=1)
    a = np.nan_to_num(a[:, 0]); b = np.nan_to_num(b[:, 0]); c = np.nan_to_num(c[:, 0])  # allele 0 (as both alleles for a biallelic locus)
    return a, a + b + c

def hudson_components(G, idx_a, idx_b):
    # Bhatia et al. 2013 equation 10, haploid copies; a locus needs two typed individuals in each population
    num = []; den = []
    for l in range(G.shape[1]):
        xa = G[idx_a, l]; xa = xa[~np.isnan(xa)]; xb = G[idx_b, l]; xb = xb[~np.isnan(xb)]
        if len(xa) < 2 or len(xb) < 2: num.append(0.0); den.append(0.0); continue
        p1, p2, n1, n2 = xa.mean(), xb.mean(), len(xa), len(xb)
        num.append((p1 - p2) ** 2 - p1 * (1 - p1) / (n1 - 1) - p2 * (1 - p2) / (n2 - 1)); den.append(p1 * (1 - p2) + p2 * (1 - p1))
    return np.array(num), np.array(den)

def ibd_ref(G, pop, names, D, dim, comp, B, level, mantel):
    k = len(names); idx = {nm: [i for i, p in enumerate(pop) if p == nm] for nm in names}
    pairs = [(a, b) for a in range(k) for b in range(a + 1, k)]
    NU = []; DE = []
    for a, b in pairs:
        nu, de = comp(G, idx[names[a]], idx[names[b]]); NU.append(nu); DE.append(de)
    NU = np.array(NU); DE = np.array(DE)
    F = NU.sum(1) / DE.sum(1); y = F / (1 - F)
    x = np.array([math.log(D[a, b]) if dim == 2 else D[a, b] for a, b in pairs])
    fit = sm.OLS(y, sm.add_constant(x)).fit()
    L = G.shape[1]; br = np.random.default_rng(5); sl = []
    for _ in range(B):
        w = np.bincount(br.integers(0, L, L), minlength=L)
        Fb = (NU * w).sum(1) / (DE * w).sum(1); yb = Fb / (1 - Fb)
        sl.append(np.polyfit(x, yb, 1)[0])
    al = (1 - level) / 2
    r = {'fst': F.tolist(), 'slope': fit.params[1], 'intercept': fit.params[0], 'interval': np.quantile(sl, [al, 1 - al]).tolist(),
         'bootSd': float(np.std(sl))}
    if mantel:
        r0 = np.corrcoef(x, y)[0, 1]; hits = 0; cnt = 0
        for perm in itertools.permutations(range(k)):
            xm = np.array([math.log(D[perm[a], perm[b]]) if dim == 2 else D[perm[a], perm[b]] for a, b in pairs])
            cnt += 1; hits += np.corrcoef(xm, y)[0, 1] >= r0 - 1e-12
        r['mantelR'] = r0; r['mantelP'] = hits / cnt
    return r

coords = rng.uniform(0, 10, (6, 2))
G, pop, D = sim_pops(6, 15, 80, coords, 4.0, miss=0.03)
names = ['P' + str(a + 1) for a in range(6)]
ibd = {'genotypes': [[None if np.isnan(v) else int(v) for v in r] for r in G], 'population': pop, 'populations': names, 'coordinates': coords.tolist()}
ibd['twoD'] = ibd_ref(G, pop, names, D, 2, wc_components, 10000, 0.95, True)
# one-dimensional habitat, haploid data (Hudson), distances given
coords1 = np.sort(rng.uniform(0, 50, 6))[:, None]
Gh, poph, D1 = sim_pops(6, 12, 70, coords1, 15.0)
Gh = (Gh >= 1).astype(float)
ibd['haploid'] = {'genotypes': Gh.astype(int).tolist(), 'population': poph, 'distances': D1.tolist(),
                  'ref': ibd_ref(Gh, poph, names, D1, 1, hudson_components, 10000, 0.9, True)}
out['ibd'] = ibd

# ---------------------------------------------------------------- 19.12 VanRaden 2008 method 1 GRM and GBLUP
def vanraden(M, freqs=None):
    M = np.array(M, dtype=float)
    p = np.nanmean(M, 0) / 2 if freqs is None else np.array(freqs)
    keep = (p > 0) & (p < 1)
    Z = M[:, keep] - 2 * p[keep]
    Z[np.isnan(Z)] = 0.0
    return Z @ Z.T / (2 * np.sum(p[keep] * (1 - p[keep])))

def reml_full(K, y):
    # REML (Patterson and Thompson 1971) on (sigma_g^2, sigma_e^2) directly, X = 1, maximised by scipy
    n = len(y); X = np.ones((n, 1))
    def nll(th):
        sg, se = np.exp(th); V = sg * K + se * np.eye(n)
        Vi = np.linalg.inv(V); XVX = X.T @ Vi @ X
        P = Vi - Vi @ X @ np.linalg.inv(XVX) @ X.T @ Vi
        return 0.5 * (np.linalg.slogdet(V)[1] + np.linalg.slogdet(XVX)[1] + y @ P @ y + (n - 1) * math.log(2 * math.pi))
    best = None
    for s0 in [(0.0, 0.0), (1.0, -1.0), (-1.0, 1.0)]:
        r = optimize.minimize(nll, np.array(s0) + math.log(np.var(y) / 2), method='Nelder-Mead', options={'xatol': 1e-12, 'fatol': 1e-14, 'maxiter': 20000})
        if best is None or r.fun < best.fun: best = r
    sg, se = np.exp(best.x)
    return sg, se, -best.fun

def blup(K, y, train, delta):
    yt = y[train]; V = K[np.ix_(train, train)] + delta * np.eye(len(train)); Vi = np.linalg.inv(V)
    one = np.ones(len(train)); mu = one @ Vi @ yt / (one @ Vi @ one)
    return mu, K[:, train] @ Vi @ (yt - mu)

n_ind, n_mk = 60, 300
pf = rng.uniform(0.05, 0.95, n_mk)
fam = rng.integers(0, 6, n_ind)
fp = np.clip(pf[None, :] + rng.normal(0, 0.15, (6, n_mk)), 0.01, 0.99)
M = rng.binomial(2, fp[fam]).astype(float)
M[:, 7] = 2.0  # a marker the same in everyone
Mm = M.copy(); Mm[rng.random(M.shape) < 0.02] = np.nan; Mm[:, 7] = 2.0
K = vanraden(Mm)
beta = rng.normal(0, 0.15, n_mk); gtrue = (M - M.mean(0)) @ beta
y = 10 + gtrue + rng.normal(0, gtrue.std() * 0.9, n_ind)
train = np.arange(n_ind)[np.arange(n_ind) % 6 != 0]
sg, se, llr = reml_full(K[np.ix_(train, train)], y[train])
mu_r, bv_r = blup(K, y, train, se / sg)
mu_g, bv_g = blup(K, y, train, (1 - 0.4) / 0.4)
freqs = rng.uniform(0.1, 0.9, n_mk)
out['grm'] = {'genotypes': [[None if np.isnan(v) else int(v) for v in r] for r in Mm], 'G': K.tolist(), 'Gfreq': vanraden(Mm, freqs).tolist(), 'freqs': freqs.tolist(),
              'phenotype': [float(y[i]) if i in set(train.tolist()) else None for i in range(n_ind)],
              'reml': {'sigmaG2': sg, 'sigmaE2': se, 'h2': sg / (sg + se), 'llFull': llr, 'mu': mu_r, 'bv': bv_r.tolist()},
              'given': {'h2': 0.4, 'mu': mu_g, 'bv': bv_g.tolist()}}

# ---------------------------------------------------------------- 19.11 genotype PCA (Patterson, Price and Reich 2006)
def tw1_cdf(s, nodes=80):
    # Ferrari and Spohn 2005: F1(s) = det(I - K), K(x, y) = Ai(x + y + s) on (0, inf); Gauss-Legendre (Bornemann 2010)
    x, w = np.polynomial.legendre.leggauss(nodes); L = 16 - min(s, 0)
    u = L / 2 * (x + 1); sw = np.sqrt(L / 2 * w)
    K = special.airy(u[:, None] + u[None, :] + s)[0]
    return float(np.linalg.det(np.eye(nodes) - sw[:, None] * K * sw[None, :]))

def patterson(C, freq='posterior', ncomp=10):
    C = np.array(C, dtype=float); typed = ~np.isnan(C)
    cnt = typed.sum(0); ssum = np.nansum(C, 0)
    var = np.array([np.nanmax(C[:, j]) > np.nanmin(C[:, j]) for j in range(C.shape[1])])
    C = C[:, var]; typed = typed[:, var]; cnt = cnt[var]; ssum = ssum[var]
    mu = ssum / cnt; p = (1 + ssum) / (2 + 2 * cnt) if freq == 'posterior' else ssum / (2 * cnt)
    M = (C - mu) / np.sqrt(p * (1 - p)); M[~typed] = 0
    X = M @ M.T / M.shape[1]
    lam, U = np.linalg.eigh(X); lam = lam[::-1]; U = U[:, ::-1]
    r = int(np.sum(lam > 1e-10 * lam[0])); lam = lam[:r]
    scores = U[:, :ncomp] * np.sqrt(lam[:ncomp] * M.shape[1])
    tw = []
    for k in range(min(ncomp, r - 2)):
        t = lam[k:]; m = len(t); s1 = t.sum(); s2 = (t ** 2).sum()
        npr = (m + 2) * s1 ** 2 / (m * s2 - s1 ** 2)   # Patterson et al. 2006 eq. 10 with m eigenvalues (EIGENSOFT dotwcalc)
        l = m * t[0] / s1; a = math.sqrt(npr - 1) + math.sqrt(m)
        mu_ = a * a / npr; sg = a / npr * (1 / math.sqrt(npr - 1) + 1 / math.sqrt(m)) ** (1 / 3)
        xx = (l - mu_) / sg; tw.append({'x': xx, 'p': 1 - tw1_cdf(xx), 'n': npr})
    return lam, scores, tw

npc, mpc = 45, 400
grp = np.repeat([0, 1, 2], 15)
pb = rng.uniform(0.1, 0.9, mpc); pg = np.clip(pb[None, :] + rng.normal(0, 0.12, (3, mpc)), 0.02, 0.98)
Cpc = rng.binomial(2, pg[grp]).astype(float); Cpc[:, 3] = 0
Cm = Cpc.copy(); Cm[rng.random(Cm.shape) < 0.02] = np.nan; Cm[:, 3] = 0
lam, sc, tw = patterson(Cm, 'posterior', 6)
lam2, sc2, _ = patterson(Cpc, 'sample', 4)
ga = allel.GenotypeArray(np.array([[[0, 0] if v == 0 else ([0, 1] if v == 1 else [1, 1]) for v in row] for row in Cpc.T], dtype=int))
ac = ga.to_n_alt()
keepv = (ac.min(1) < ac.max(1))
coords, model = allel.pca(ac[keepv], n_components=4, scaler='patterson')
out['pca'] = {'genotypes': [[None if np.isnan(v) else int(v) for v in r] for r in Cm], 'complete': Cpc.astype(int).tolist(),
              'eigenvalues': lam.tolist(), 'scores': sc.tolist(), 'tw': tw, 'eigenvaluesSample': lam2.tolist(), 'scoresSample': sc2.tolist(),
              'allelCoords': coords.tolist(), 'twTable': {'0.4501': 0.90, '0.9793': 0.95, '2.0234': 0.99}, 'twAt': {str(v): 1 - tw1_cdf(v) for v in [-2.0, 0.0, 1.0, 3.0, 6.0]}}

# ---------------------------------------------------------------- 19.6 effective population size
def wf(N, L, gens, p0):
    H = (rng.random((N, 2, L)) < p0).astype(int)
    for _ in range(gens):
        par = rng.integers(0, N, (N, 2)); pick = rng.integers(0, 2, (N, 2, L))
        H = np.stack([np.take_along_axis(H[par[:, 0]], pick[:, 0][:, None, :], 1)[:, 0],
                      np.take_along_axis(H[par[:, 1]], pick[:, 1][:, None, :], 1)[:, 0]], 1)
    return H

def wf_from(H, gens):
    N, _, L = H.shape
    for _ in range(gens):
        par = rng.integers(0, N, (N, 2)); pick = rng.integers(0, 2, (N, 2, L))
        H = np.stack([np.take_along_axis(H[par[:, 0]], pick[:, 0][:, None, :], 1)[:, 0], np.take_along_axis(H[par[:, 1]], pick[:, 1][:, None, :], 1)[:, 0]], 1)
    return H

def counts(H, S):
    idx = rng.choice(H.shape[0], S, replace=False); return H[idx].sum(1).astype(float)

# temporal: Waples 1989, plan 2 (and plan 1 with census N)
Lt = 150; p0 = rng.uniform(0.1, 0.9, Lt)
H0 = wf(80, Lt, 0, p0); s0 = counts(H0, 40)
st = counts(wf_from(H0, 6), 35)
s0[rng.random(s0.shape) < 0.03] = np.nan
def temporal(s0, st, t, plan=2, N=None, level=0.95):
    x = np.nanmean(s0, 0) / 2; y = np.nanmean(st, 0) / 2
    c0 = (~np.isnan(s0)).sum(0); ct = (~np.isnan(st)).sum(0)
    d = (x + y) / 2 - x * y; use = d > 0
    Fc = (x[use] - y[use]) ** 2 / d[use]; F = Fc.mean(); L = use.sum()
    S0 = L / np.sum(1 / c0[use]); St = L / np.sum(1 / ct[use])
    corr = 1 / (2 * S0) + 1 / (2 * St) - (1 / N if plan == 1 else 0)
    ne = lambda f: t / (2 * (f - corr)) if f > corr else None
    al = 1 - level
    return {'F': F, 'ne': ne(F), 'lo': ne(L * F / stats.chi2.ppf(al / 2, L)), 'hi': ne(L * F / stats.chi2.ppf(1 - al / 2, L)), 'S0': S0, 'St': St}
out['neTemporal'] = {'sample0': [[None if np.isnan(v) else int(v) for v in r] for r in s0], 'sampleT': st.astype(int).tolist(), 'generations': 6,
                     'plan2': temporal(s0, st, 6), 'plan1': temporal(s0, st, 6, 1, 500)}

# LD: Waples and Do 2008 with Burrows composite r (Weir 1979) from genotype counts
Hl = wf(60, 80, 40, rng.uniform(0.2, 0.8, 80))
def ld_ne(C, pcrit=None, level=0.95):
    n, m = C.shape; typed = (~np.isnan(C)).sum(0); cp = np.nansum(C, 0); p = cp / (2 * typed); maf = np.minimum(p, 1 - p)
    Sbar = typed.mean()
    if pcrit is not None: keep = (maf >= pcrit) & (maf > 0)
    elif Sbar > 25: keep = maf >= 0.02
    else: keep = np.minimum(cp, 2 * typed - cp) >= 2
    loci = np.where(keep)[0]; r2 = []; inv = []
    for a, b in itertools.combinations(loci, 2):
        ok = ~np.isnan(C[:, a]) & ~np.isnan(C[:, b]); xa = C[ok, a]; xb = C[ok, b]; k = ok.sum()
        pA = xa.mean() / 2; pB = xb.mean() / 2
        delta = k / (k - 1) * (np.sum(xa * xb) / (2 * k) - 2 * pA * pB)
        DA = np.mean(xa == 2) - pA ** 2; DB = np.mean(xb == 2) - pB ** 2
        den = (pA * (1 - pA) + DA) * (pB * (1 - pB) + DB)
        if den <= 0: continue
        r2.append(delta ** 2 / den); inv.append(1 / k)
    r2m = np.mean(r2); S = len(inv) / np.sum(inv); npairs = len(r2)
    E = 1 / S + 3.19 / S ** 2 if S >= 30 else 0.0018 + 0.907 / S + 4.44 / S ** 2
    def ne(rr):
        x = rr - E
        if x <= 0: return None
        return (1 / 3 + math.sqrt(max(1 / 9 - 2.76 * x, 0))) / (2 * x) if S >= 30 else (0.308 + math.sqrt(max(0.308 ** 2 - 2.08 * x, 0))) / (2 * x)
    al = 1 - level
    return {'r2': r2m, 'S': S, 'pairs': npairs, 'ne': ne(r2m), 'lo': ne(npairs * r2m / stats.chi2.ppf(al / 2, npairs)), 'hi': ne(npairs * r2m / stats.chi2.ppf(1 - al / 2, npairs)), 'loci': int(len(loci))}
Cld = counts(Hl, 45); Cld2 = counts(Hl, 20)
Cldm = Cld.copy(); Cldm[rng.random(Cldm.shape) < 0.03] = np.nan
out['neLd'] = {'big': Cldm.tolist(), 'small': Cld2.astype(int).tolist(), 'refBig': ld_ne(Cldm), 'refSmall': ld_ne(Cld2), 'refPcrit': ld_ne(Cldm, 0.05)}
out['neLd']['big'] = [[None if (isinstance(v, float) and math.isnan(v)) else int(v) for v in r] for r in Cldm]

# ---------------------------------------------------------------- 18.12 phylogenetic signal and PGLS
def tree_cov(newick, names):
    # DendroPy reads the tree; C[i][j] = length from the root to the most recent common ancestor
    t = dendropy.Tree.get(data=newick, schema='newick', preserve_underscores=True, rooting='force-rooted')
    t.calc_node_root_distances()
    leaf = {l.taxon.label: l for l in t.leaf_node_iter()}
    n = len(names); C = np.zeros((n, n))
    for i in range(n):
        for j in range(n):
            a = leaf[names[i]]; b = leaf[names[j]]
            C[i, j] = a.root_distance if i == j else t.mrca(taxa=[a.taxon, b.taxon]).root_distance
    return C

def blomberg_k(C, y):
    n = len(y); Ci = np.linalg.inv(C); one = np.ones(n)
    a = one @ Ci @ y / (one @ Ci @ one); r = y - a
    return (r @ r / (r @ Ci @ r)) / ((np.trace(C) - n / (one @ Ci @ one)) / (n - 1))

def pagel_ll(C, X, y, lam):
    Cl = C * lam; np.fill_diagonal(Cl, np.diag(C))
    res = sm.GLS(y, X, sigma=Cl).fit()
    return res.llf, res

def pagel_ml(C, X, y):
    grid = np.linspace(0, 1, 201); ll = [pagel_ll(C, X, y, g)[0] for g in grid]; k = int(np.argmax(ll))
    if k in (0, 200): return grid[k], ll[k]
    r = optimize.minimize_scalar(lambda g: -pagel_ll(C, X, y, g)[0], bounds=(grid[k - 1], grid[k + 1]), method='bounded', options={'xatol': 1e-12})
    return r.x, -r.fun

def rand_tree(n, labels):
    # random coalescent-like ultrametric tree written by hand as Newick
    nodes = [(lab, 0.0) for lab in labels]; h = 0.0
    while len(nodes) > 1:
        h += rng.exponential(1.0 / len(nodes))
        i, j = sorted(rng.choice(len(nodes), 2, replace=False))
        (a, ha), (b, hb) = nodes[i], nodes[j]
        new = ('(%s:%.6f,%s:%.6f)' % (a, h - ha, b, h - hb), h)
        nodes = [x for k, x in enumerate(nodes) if k not in (i, j)] + [new]
    return nodes[0][0] + ';'

# small tree (exact permutation P), quoted label and a comment, one tip without data
small = "((('sp a':1.0,sp_b:1.0):0.5,sp_c:1.5)[a comment]:1.0,((sp_d:0.7,sp_e:0.7):1.2,(sp_f:1.4,sp_g:0.3):0.5):0.6,sp_x:2.0):0.0;"
snames = ['sp a', 'sp_b', 'sp_c', 'sp_d', 'sp_e', 'sp_f', 'sp_g']
Cs = tree_cov(small, snames)
ys = np.array([1.2, 1.5, 2.1, 4.0, 3.6, 5.2, 4.4])
Ks = blomberg_k(Cs, ys)
# exact P: all 7! = 5040 orders; with permutations 9999 >= 5039 Tally also enumerates them all
cnt = 0; hits = 0
for perm in itertools.permutations(range(7)):
    cnt += 1; hits += blomberg_k(Cs, ys[list(perm)]) >= Ks - 1e-12
labs = ['t' + str(i) for i in range(40)]
big = rand_tree(40, labs)
Cb = tree_cov(big, labs)
yb = np.linalg.cholesky(Cb + 1e-12 * np.eye(40)) @ rng.normal(0, 1, 40) * 0.8 + rng.normal(0, 0.5 * np.sqrt(np.mean(np.diag(Cb))), 40) + 2
xb = np.linalg.cholesky(Cb + 1e-12 * np.eye(40)) @ rng.normal(0, 1, 40)
x2 = rng.normal(0, 1, 40)
yr = 1.5 + 0.7 * xb - 0.3 * x2 + np.linalg.cholesky(Cb + 1e-12 * np.eye(40)) @ rng.normal(0, 0.5, 40) + rng.normal(0, 0.3 * np.sqrt(np.mean(np.diag(Cb))), 40)
one = np.ones((40, 1))
lam, llm = pagel_ml(Cb, one, yb)
ll0 = pagel_ll(Cb, one, yb, 0.0)[0]; ll1 = pagel_ll(Cb, one, yb, 1.0)[0]
Xr = np.column_stack([np.ones(40), xb, x2])
g_bm = sm.GLS(yr, Xr, sigma=Cb).fit()
lam_r, ll_r = pagel_ml(Cb, Xr, yr)
g_ml = pagel_ll(Cb, Xr, yr, lam_r)[1]
g_half = pagel_ll(Cb, Xr, yr, 0.5)[1]
ci = g_bm.conf_int(0.05)
out['phylo'] = {'small': small, 'smallSpecies': snames, 'smallY': ys.tolist(), 'smallC': Cs.tolist(), 'smallK': Ks, 'smallP': hits / cnt,
                'big': big, 'bigSpecies': labs, 'bigC': Cb.tolist(), 'bigY': yb.tolist(), 'bigK': blomberg_k(Cb, yb),
                'lambda': lam, 'lambdaLl': llm, 'lr0': 2 * (llm - ll0), 'lr1': 2 * (llm - ll1),
                'x1': xb.tolist(), 'x2': x2.tolist(), 'yr': yr.tolist(),
                'bm': {'coef': g_bm.params.tolist(), 'se': g_bm.bse.tolist(), 'p': g_bm.pvalues.tolist(), 'lo': ci[:, 0].tolist(), 'hi': ci[:, 1].tolist(), 'llf': g_bm.llf},
                'ml': {'lambda': lam_r, 'coef': g_ml.params.tolist(), 'se': g_ml.bse.tolist(), 'llf': ll_r},
                'half': {'coef': g_half.params.tolist(), 'se': g_half.bse.tolist()}}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb10.json'), 'w') as fh:
    json.dump(out, fh, indent=1)
print('written')
