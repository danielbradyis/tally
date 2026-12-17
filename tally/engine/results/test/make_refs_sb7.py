# Reference values for statistics batch 7 (8 Dec 2026, ecology): richness estimators and Hill numbers (18.3), beta
# diversity (18.4), ANOSIM, SIMPER and IndVal (18.6), model II regression (18.16), clr and Aitchison distance (18.20).
# Independent of Tally's code: scikit-bio (BSD) where it has the method, otherwise the published formulas written here
# in NumPy and SciPy, each from the paper named beside it. Run: python make_refs_sb7.py (writes refs-sb7.json).
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os
import numpy as np, scipy, skbio
from scipy import stats
from scipy.spatial import distance as ssd
import skbio.diversity.alpha as alpha

rng = np.random.default_rng(71208)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'skbio': skbio.__version__}}

# ---------------------------------------------------------------- 18.3 richness
Z = float(stats.norm.ppf(0.975))
def ff(c, k): return int(np.sum(c == k))
def cwj_entropy(c):   # Chao, Wang and Jost (2013) eq. 7, written as printed (sums done with mpmath-free float loops)
    c = c[c > 0]; n = int(c.sum()); f1, f2 = ff(c, 1), ff(c, 2)
    H = sum(x / n * sum(1.0 / k for k in range(int(x), n)) for x in c if x <= n - 1)
    A = 2 * f2 / ((n - 1) * f1 + 2 * f2) if f2 > 0 else (2 / ((n - 1) * (f1 - 1) + 2) if f1 > 0 else 1)
    if f1 > 0 and A < 1:
        r = np.arange(1, n, dtype=float)
        H += f1 / n * (1 - A) ** (1 - n) * (-math.log(A) - np.sum((1 - A) ** r / r))
    return H
def rich(c):
    c = np.asarray(c); cp = c[c > 0]; n = int(cp.sum()); S = len(cp); f1, f2 = ff(cp, 1), ff(cp, 2)
    o = {'counts': c.tolist(), 'S': S, 'chao1bc': alpha.chao1(c), 'chao1bcCi': list(alpha.chao1_ci(c, zscore=Z)) if f1 > 0 else None,
         'ace': alpha.ace(c, rare_threshold=10) if not (np.all(cp[cp <= 10] == 1)) else None,
         'jack1': S + f1 * (n - 1) / n, 'jack2': S + f1 * (2 * n - 3) / n - f2 * (n - 2) ** 2 / (n * (n - 1)),
         'hill': [S, float(math.exp(alpha.shannon(c, base=math.e))), float(alpha.inv_simpson(c))]}
    if f2 > 0:
        # classic Chao1 interval from Chao (1987) var = f2 (r^2/2 + r^3 + r^4/4), r = f1/f2, and the log-normal interval:
        # scikit-bio 0.7.4 chao1_ci(bias_corrected=False) gives 0.24 r^4 in place of r^4/4 (found here; not used)
        o['chao1'] = alpha.chao1(c, bias_corrected=False); r_ = f1 / f2; v = f2 * (r_ ** 2 / 2 + r_ ** 3 + r_ ** 4 / 4); T_ = o['chao1'] - S
        K = math.exp(Z * math.sqrt(math.log(1 + v / T_ ** 2))) if T_ > 0 else None
        o['chao1Ci'] = [S + T_ / K, S + T_ * K] if K else None
    # Chao et al. 2014 asymptotic Hill numbers and Chao and Jost 2012 coverage
    q0 = S + (n - 1) / n * (f1 * f1 / (2 * f2) if f2 > 0 else f1 * (f1 - 1) / 2)
    sxx = float(np.sum(cp * (cp - 1)))
    o['hillAsy'] = [q0, math.exp(cwj_entropy(cp)), n * (n - 1) / sxx if sxx > 0 else None]
    if f1 == 0: cov = 1.0
    elif f2 > 0: cov = 1 - f1 / n * ((n - 1) * f1 / ((n - 1) * f1 + 2 * f2))
    else: cov = 1 - f1 / n * ((n - 1) * (f1 - 1) / ((n - 1) * (f1 - 1) + 2))
    o['coverage'] = cov
    return o
sites = [rng.negative_binomial(0.6, 0.15, 60), rng.negative_binomial(0.3, 0.1, 120), np.array([1, 1, 1, 1, 1, 3, 4, 7, 12, 30, 0, 0]),
         np.array([2, 2, 3, 5, 8, 13, 21]), rng.poisson(rng.gamma(0.5, 8, 300))]
out['richness'] = [rich(s) for s in sites]
# skbio's hill(order=1) and hill(order=2) as a second check of the observed Hill numbers
out['richnessHillSkbio'] = [[float(alpha.hill(s, order=1)), float(alpha.hill(s, order=2))] for s in sites]
# incidence (Chao 1987; Lee and Chao 1994; Burnham and Overton), from the formulas
Y = (rng.random((12, 40)) < rng.beta(0.4, 3, 40)).astype(int)
inc = Y.sum(0); T = Y.shape[0]; S = int(np.sum(inc > 0)); q1, q2 = int(np.sum(inc == 1)), int(np.sum(inc == 2)); a = (T - 1) / T
infr = (inc > 0) & (inc <= 10); nInf = inc[infr].sum(); C = 1 - q1 / nInf; tInf = int(np.sum(Y[:, infr].sum(1) > 0))
g2 = max(infr.sum() / C * tInf / (tInf - 1) * np.sum(inc[infr] * (inc[infr] - 1)) / nInf ** 2 - 1, 0)
out['incidence'] = {'Y': Y.tolist(), 'chao2': S + a * q1 * q1 / (2 * q2) if q2 else None, 'chao2bc': S + a * q1 * (q1 - 1) / (2 * (q2 + 1)),
                    'ice': int(np.sum(inc > 10)) + infr.sum() / C + q1 / C * g2, 'jack1': S + q1 * a,
                    'jack2': S + q1 * (2 * T - 3) / T - q2 * (T - 2) ** 2 / (T * (T - 1)), 'S': S}

# ---------------------------------------------------------------- 18.4 beta diversity
# pairwise: SciPy jaccard and dice (Sorensen) on presence, braycurtis on amounts; Baselga (2010) from sets
X = rng.negative_binomial(0.5, 0.2, (7, 25)) * (rng.random((7, 25)) < 0.7); X[X.sum(1) == 0, 0] = 1
P = X > 0
sets = [set(np.flatnonzero(r)) for r in P]
def pair(i, j):
    a = len(sets[i] & sets[j]); b = len(sets[i] - sets[j]); c = len(sets[j] - sets[i]); sim = min(b, c) / (a + min(b, c)) if a + min(b, c) else 0.0
    return sim, (b + c) / (2 * a + b + c) - sim
n = len(X)
ST = len(set().union(*sets)); a = sum(len(s) for s in sets) - ST
bmin = sum(min(len(sets[i] - sets[j]), len(sets[j] - sets[i])) for i in range(n) for j in range(i))
bmax = sum(max(len(sets[i] - sets[j]), len(sets[j] - sets[i])) for i in range(n) for j in range(i))
out['beta'] = {'X': X.tolist(), 'jaccard': ssd.squareform(ssd.pdist(P, 'jaccard')).tolist(), 'sorensen': ssd.squareform(ssd.pdist(P, 'dice')).tolist(),
               'bray': ssd.squareform(ssd.pdist(X, 'braycurtis')).tolist(),
               'turnover': [[pair(i, j)[0] if i != j else 0 for j in range(n)] for i in range(n)],
               'nestedness': [[pair(i, j)[1] if i != j else 0 for j in range(n)] for i in range(n)],
               'multi': [bmin / (a + bmin), (bmin + bmax) / (2 * a + bmin + bmax) - bmin / (a + bmin), (bmin + bmax) / (2 * a + bmin + bmax)]}

# ---------------------------------------------------------------- 18.6 ANOSIM, SIMPER, IndVal
# Three groups of sites with shifted species means. ANOSIM R: scikit-bio anosim (Bray-Curtis by SciPy); P: R recomputed
# here (Clarke 1993) on a list of 199 permutations that is also given to Tally (object i takes the label of object perm[i]);
# and scikit-bio's own P with 999 permutations for a distribution check. SIMPER and IndVal: the formulas of Clarke (1993)
# and Dufrene and Legendre (1997) in NumPy, with the same permutation list for the IndVal P.
from skbio.stats.distance import anosim, DistanceMatrix
grp = np.repeat(['a', 'b', 'c'], [6, 5, 7]); mu = rng.gamma(1.0, 4, 12)
C = np.array([rng.poisson(mu * (1 + 1.2 * (g == 'b') * (np.arange(12) < 4) + 1.5 * (g == 'c') * (np.arange(12) >= 8))) for g in grp])
C[C.sum(1) == 0, 0] = 1
Dm = ssd.squareform(ssd.pdist(C, 'braycurtis'))
code = np.unique(grp, return_inverse=True)[1]
perms = [rng.permutation(len(grp)) for _ in range(199)]
iu = np.tril_indices(len(grp), -1); rk = stats.rankdata(Dm[iu]); M = len(rk)
def anosimR(lab):
    w = lab[iu[0]] == lab[iu[1]]
    return (rk[~w].mean() - rk[w].mean()) / (M / 2)
R0 = anosimR(code)
sk = anosim(DistanceMatrix(Dm), list(grp), permutations=999, seed=5)
pR = (sum(anosimR(code[p]) >= R0 - 1e-12 for p in perms) + 1) / 200
def simperRef(X, ia, ib):
    tot = X.sum(1); d = np.array([np.abs(X[i] - X[j]) / (tot[i] + tot[j]) for i in ia for j in ib])
    return {'avg': d.mean(0).tolist(), 'sd': d.std(0, ddof=1).tolist(), 'overall': float(d.mean(0).sum())}
ix = [np.flatnonzero(code == k) for k in range(3)]
def indval(lab):
    means = np.array([C[lab == k].mean(0) for k in range(3)]); A = means / means.sum(0)
    B = np.array([(C[lab == k] > 0).mean(0) for k in range(3)]); return 100 * A * B
IV = indval(code); best = IV.max(0)
pIV = [(sum(indval(code[p]).max(0)[j] >= best[j] - 1e-12 * max(1, best[j]) for p in perms) + 1) / 200 for j in range(12)]
grp2 = np.array(['a', 'b', 'c'])[rng.permutation(code)]; code2 = np.unique(grp2, return_inverse=True)[1]   # no effect: a P away from its floor
R2 = anosimR(code2); pR2 = (sum(anosimR(code2[p]) >= R2 - 1e-12 for p in perms) + 1) / 200
out['community2'] = {'groups': grp2.tolist(), 'R': R2, 'pR': pR2}
out['community'] = {'C': C.tolist(), 'groups': grp.tolist(), 'perms': [p.tolist() for p in perms], 'R': R0, 'Rskbio': float(sk['test statistic']),
                    'pR': pR, 'pSkbio999': float(sk['p-value']),
                    'simper': {'ab': simperRef(C, ix[0], ix[1]), 'ac': simperRef(C, ix[0], ix[2]), 'bc': simperRef(C, ix[1], ix[2])},
                    'indval': best.tolist(), 'indvalGroup': [['a', 'b', 'c'][k] for k in IV.argmax(0)], 'pIndval': pIV}

# ---------------------------------------------------------------- 18.16 model II regression
# Slopes: SMA sign(r) sy/sx; MA the leading eigenvector of the covariance matrix (numpy.linalg.eigh). Slope intervals: by
# inverting the residual-correlation test of Warton et al. (2006) numerically (scipy brentq), a route separate from the
# closed forms Tally uses. Slope tests: the same correlation tests (scipy.stats.pearsonr). Elevation: Warton et al. (2006)
# Var(a) = s_res^2/n + mean(x)^2 Var(b); its coverage is checked here by simulation (bivariate normal, n = 20, 4000 runs).
from scipy.optimize import brentq
def m2(x, y, b0=None, a0=None, level=0.95):
    x = np.asarray(x, float); y = np.asarray(y, float); n = len(x); C = np.cov(x, y); r = C[0, 1] / math.sqrt(C[0, 0] * C[1, 1])
    w, V = np.linalg.eigh(C); v = V[:, np.argmax(w)]; bma = v[1] / v[0]; bsma = np.sign(r) * math.sqrt(C[1, 1] / C[0, 0])
    al = 1 - level; res = {}
    for kind, b in (('sma', bsma), ('ma', bma)):
        def pv(bb):
            u = y - bb * x; ww = y + bb * x if kind == 'sma' else x + bb * y
            return stats.pearsonr(u, ww)[1]
        f = lambda bb: pv(bb) - al
        # SMA: the interval lies on b's side of 0, endpoints by ratio; MA: by angle
        if kind == 'sma':
            lo = brentq(f, b * 1e-6, b, xtol=1e-15, rtol=1e-14) if b > 0 else brentq(f, b, b * 1e-6, xtol=1e-15, rtol=1e-14)
            hi = brentq(f, b, b * 1e6, xtol=1e-15, rtol=1e-14) if b > 0 else brentq(f, b * 1e6, b, xtol=1e-15, rtol=1e-14)
            ci = sorted([lo, hi]); varb = b * b * (1 - r * r) / (n - 2)
        else:
            th = math.atan(b); g = lambda t: f(math.tan(t))
            ci = [math.tan(brentq(g, -math.pi / 2 + 1e-9, th, xtol=1e-15)), math.tan(brentq(g, th, math.pi / 2 - 1e-9, xtol=1e-15))]
            l1, l2 = max(w), min(w); varb = (1 + b * b) ** 2 / ((l1 / l2 + l2 / l1 - 2) * (n - 2))
        a = y.mean() - b * x.mean(); sres = np.var(y - b * x, ddof=1); se = math.sqrt(sres / n + x.mean() ** 2 * varb)
        t = stats.t.ppf(1 - al / 2, n - 2)
        o = {'slope': b, 'ci': ci, 'elevation': a, 'se': se, 'eci': [a - t * se, a + t * se]}
        if b0 is not None:
            u = y - b0 * x; ww = y + b0 * x if kind == 'sma' else x + b0 * y; rr, pp = stats.pearsonr(u, ww); o['test'] = [rr, pp]
        if a0 is not None: tt = (a - a0) / se; o['etest'] = [tt, 2 * stats.t.sf(abs(tt), n - 2)]
        res[kind] = o
    res['r'] = r; return res
lm = rng.uniform(0.5, 3, 25); lM = 0.8 * lm - 0.2 + rng.normal(0, 0.15, 25); lM += 0.1 * rng.normal(0, 1, 25)
mass = 10 ** lm; met = 10 ** lM
out['modelii'] = {'x': mass.tolist(), 'y': met.tolist(), 'fit': m2(lm, lM, b0=0.75, a0=0.0)}
xn = rng.normal(5, 2, 15); yn = -1.3 * xn + rng.normal(0, 2.5, 15)
out['modelii2'] = {'x': xn.tolist(), 'y': yn.tolist(), 'fit': m2(xn, yn, b0=-1.0, a0=1.0, level=0.9)}
cov = {'sma': 0, 'ma': 0}
bS = math.sqrt((0.64 * 2.25 + 0.09) / (2.25 + 0.09)); target = {'ma': 2.0, 'sma': 2 + 0.8 * 4 - bS * 4}   # population lines
for _ in range(4000):   # true points on y = 2 + 0.8 x, equal errors on both axes (MA estimates that line; SMA its own population line)
    u = rng.normal(4, 1.5, 20); xx = u + rng.normal(0, 0.3, 20); yy = 2 + 0.8 * u + rng.normal(0, 0.3, 20)
    f_ = m2(xx, yy)
    for k in cov: cov[k] += f_[k]['eci'][0] <= target[k] <= f_[k]['eci'][1]
out['modeliiCoverage'] = {k: v / 4000 for k, v in cov.items()}

# ---------------------------------------------------------------- 18.20 clr and Aitchison distance
# scikit-bio multi_replace (multiplicative replacement, Martin-Fernandez et al. 2003) and clr; Aitchison distance as SciPy's
# Euclidean distance between clr rows.
from skbio.stats.composition import multi_replace, clr as skclr
Z = rng.negative_binomial(1, 0.08, (6, 9)).astype(float); Z[Z.sum(1) == 0, 0] = 5
Zp = Z + 1   # no zeros
delta = 1e-3
cz = skclr(multi_replace(Z, delta=delta))
out['clr'] = {'X': Z.tolist(), 'delta': delta, 'clr': cz.tolist(), 'dist': ssd.squareform(ssd.pdist(cz)).tolist(),
              'Xp': Zp.tolist(), 'clrp': skclr(Zp / Zp.sum(1, keepdims=True)).tolist()}

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb7.json'), 'w') as fh:
    json.dump(out, fh, default=lambda v: v.item() if hasattr(v, 'item') else v.tolist())
