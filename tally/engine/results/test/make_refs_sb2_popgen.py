# Reference values for statistics batch 2 (8 Dec 2026, population genetics): linkage, seqstats, genoqc.
# Independent of Tally's code: SciPy (direct maximum-likelihood search for phase-unknown haplotype frequencies),
# scikit-allel 1.3.13 (MIT: locate_unlinked, mean pairwise difference, Watterson's theta, Tajima's D), EggLib 3.6.1
# (GPLv3; only its numbers are compared, no code is copied: Fu and Li's D* and F*, R2, Fu's Fs, Hd), and textbook formulas
# and full enumeration written here for what no library gives.
# Needs: pip install numpy scipy scikit-allel egglib. Run: python make_refs_sb2_popgen.py (writes refs-sb2-popgen.json beside this file).
# MIT, Copyright (c) 2026 Daniel Brady.
import json, math, os
from fractions import Fraction
import numpy as np, scipy
from scipy import optimize, stats
import allel

rng = np.random.default_rng(20261209)
out = {'versions': {'numpy': np.__version__, 'scipy': scipy.__version__, 'scikit-allel': allel.__version__}}

# ---------------------------------------------------------------- 19.5 linkage disequilibrium
# Phase unknown: the margins fix the allele frequencies; the likelihood is a function of f11 alone. Maximise it by a dense
# grid then a bounded search (no EM).
def ld_ml(g1, g2):
    n = np.zeros((3, 3))
    for a, b in zip(g1, g2):
        if a is None or b is None: continue
        n[a, b] += 1
    N = n.sum(); pA = (2 * n[2].sum() + n[1].sum()) / (2 * N); pB = (2 * n[:, 2].sum() + n[:, 1].sum()) / (2 * N)
    lo, hi = max(0.0, pA + pB - 1), min(pA, pB)
    def hf(x): return np.array([x, pA - x, pB - x, 1 - pA - pB + x])   # f11 f10 f01 f00
    def nll(x):
        f = np.clip(hf(x), 1e-150, None)
        P = {}
        # genotype probabilities from haplotypes (allele 1 counted)
        for a in range(3):
            for b in range(3):
                pr = 0.0
                for h1 in range(4):
                    for h2 in range(4):
                        a1 = int(h1 < 2) + int(h2 < 2); b1 = int(h1 % 2 == 0) + int(h2 % 2 == 0)
                        if a1 == a and b1 == b: pr += f[h1] * f[h2]
                P[a, b] = pr
        return -sum(n[a, b] * math.log(P[a, b]) for a in range(3) for b in range(3) if n[a, b] > 0)
    xs = np.linspace(lo, hi, 4001); vals = [nll(x) for x in xs]; k = int(np.argmin(vals))
    a, b = xs[max(0, k - 1)], xs[min(len(xs) - 1, k + 1)]
    # refine: the root of the analytic score (each genotype probability is quadratic in x) inside the grid bracket
    s = np.array([1.0, -1.0, -1.0, 1.0])
    def score(x):
        f = hf(x); t = 0.0
        for ga in range(3):
            for gb in range(3):
                if n[ga, gb] == 0: continue
                P = dP = 0.0
                for h1 in range(4):
                    for h2 in range(4):
                        if int(h1 < 2) + int(h2 < 2) == ga and int(h1 % 2 == 0) + int(h2 % 2 == 0) == gb:
                            P += f[h1] * f[h2]; dP += s[h1] * f[h2] + f[h1] * s[h2]
                t += n[ga, gb] * dP / P
        return t
    eps = 1e-12 * max(hi - lo, 1e-300)
    if b == hi and score(hi - eps) >= 0: x = hi          # the maximum is at the edge of the allowed range
    elif a == lo and score(lo + eps) <= 0: x = lo
    elif score(a) > 0 > score(b): x = optimize.brentq(score, a, b, xtol=1e-16, rtol=1e-15)
    else: x = optimize.minimize_scalar(nll, bounds=(a, b), method='bounded', options={'xatol': 1e-13}).x
    return hf(x), int(N)

def ld_summary(f, H):
    pA, pB = f[0] + f[1], f[0] + f[2]
    D = f[0] - pA * pB
    Dmax = min(pA * (1 - pB), (1 - pA) * pB) if D >= 0 else min(pA * pB, (1 - pA) * (1 - pB))
    r2 = D * D / (pA * (1 - pA) * pB * (1 - pB))
    # VanLiere and Rosenberg 2008, closed form: minor allele frequencies a <= b give r2max = a(1-b)/((1-a)b)
    a, b = sorted([min(pA, 1 - pA), min(pB, 1 - pB)])
    r2max = a * (1 - b) / ((1 - a) * b)
    return {'D': D, 'Dprime': D / Dmax, 'r2': r2, 'r2max': r2max, 'chi2': H * r2, 'chi2P': stats.chi2.sf(H * r2, 1), 'h11': f[0]}

ld = []
for k, (n, rho) in enumerate([(40, 0.7), (60, 0.3), (25, -0.6), (80, 0.0)]):
    # haplotypes drawn with LD, paired at random into diplotypes, then phase forgotten
    pA, pB = rng.uniform(0.2, 0.7), rng.uniform(0.2, 0.7)
    Dt = rho * math.sqrt(pA * (1 - pA) * pB * (1 - pB))
    f = np.array([pA * pB + Dt, pA * (1 - pB) - Dt, (1 - pA) * pB - Dt, (1 - pA) * (1 - pB) + Dt]); f = np.clip(f, 0.01, None); f /= f.sum()
    h = rng.choice(4, size=2 * n, p=f)
    g1 = [int(h[2 * i] < 2) + int(h[2 * i + 1] < 2) for i in range(n)]
    g2 = [int(h[2 * i] % 2 == 0) + int(h[2 * i + 1] % 2 == 0) for i in range(n)]
    if k == 1: g1[3] = None; g2[7] = None
    fh, N = ld_ml(g1, g2)
    ld.append({'locus1': g1, 'locus2': g2, 'individuals': N, **ld_summary(fh, 2 * N)})
out['ld'] = ld
# phase known: direct counts
haps = [[int(a), int(b)] for a, b in zip(rng.integers(0, 2, 50), rng.integers(0, 2, 50))]
for i in range(15): haps[i][1] = haps[i][0]
c = np.zeros(4)
for a, b in haps: c[(1 - a) * 2 + (1 - b)] += 1
out['ldPhased'] = {'haplotypes': haps, **ld_summary(c / c.sum(), len(haps))}

# ---------------------------------------------------------------- 19.15 LD pruning (scikit-allel locate_unlinked)
pr = []
for (nind, nsnp, win, step, thr) in [(60, 120, 20, 5, 0.2), (40, 75, 10, 3, 0.1), (50, 33, 50, 5, 0.5)]:
    # correlated blocks of SNPs: each SNP copies a block's latent haplotypes with some noise
    G = np.zeros((nsnp, nind), dtype='i1')
    for j in range(nsnp):
        if j % 6 == 0: base = rng.integers(0, 2, (nind, 2))
        hap = base.copy(); flip = rng.random((nind, 2)) < 0.15; hap[flip] = 1 - hap[flip]
        G[j] = hap.sum(1)
    loc = allel.locate_unlinked(G, size=win, step=step, threshold=thr, blen=10 ** 6)
    pr.append({'genotypes': G.T.tolist(), 'window': win, 'step': step, 'r2': thr, 'kept': [int(i) for i in np.flatnonzero(loc)]})
# the first case again with 5% of genotypes missing (scikit-allel leaves an individual out of a pair when either is missing)
G = np.array(pr[0]['genotypes'], dtype='i1').T.copy(); G[rng.random(G.shape) < 0.05] = -1
loc = allel.locate_unlinked(G, size=20, step=5, threshold=0.2, blen=10 ** 6)
pr.append({'genotypes': [[None if v < 0 else int(v) for v in row] for row in G.T], 'window': 20, 'step': 5, 'r2': 0.2,
           'kept': [int(i) for i in np.flatnonzero(loc)]})
out['prune'] = pr

# ---------------------------------------------------------------- 19.13 diversity and 19.8 neutrality statistics
import warnings; warnings.filterwarnings('ignore')
import egglib
out['versions']['egglib'] = egglib.__version__

def make_seqs(n, L, extra_alleles=False, gaps=False):
    anc = rng.choice(list('ACGT'), L); s = np.array([anc.copy() for _ in range(n)])
    for i in range(n):   # private mutations (singletons)
        for j in rng.choice(L, int(rng.integers(1, 6)), replace=False): s[i, j] = rng.choice([c for c in 'ACGT' if c != anc[j]])
    for j in rng.choice(L, max(4, L // 25), replace=False):   # shared mutations
        alt = [c for c in 'ACGT' if c != anc[j]]; who = rng.choice(n, int(rng.integers(2, n - 1)), replace=False)
        s[who, j] = alt[0]
        if extra_alleles and rng.random() < 0.3: s[who[:1], j] = alt[1]
    s[1] = s[0]
    if not extra_alleles:   # keep every site biallelic (EggLib leaves sites with 3 or 4 alleles out by default)
        for j in range(L):
            u = list(dict.fromkeys(s[:, j]))
            if len(u) > 2: s[s[:, j] == u[2], j] = u[0]; s[s[:, j] == u[3] if len(u) > 3 else np.zeros(n, bool), j] = u[0]
    seqs = [''.join(r) for r in s]
    if gaps:
        seqs = [list(x) for x in seqs]
        for j in rng.choice(L, 7, replace=False): seqs[int(rng.integers(0, n))][j] = rng.choice(['-', 'N', 'R', '?'])
        seqs[2][5] = seqs[2][5].lower()
        seqs = [''.join(x) for x in seqs]
    return seqs

def textbook(seqs):
    n = len(seqs); a = np.array([list(x.upper()) for x in seqs])
    keep = [j for j in range(a.shape[1]) if all(c in 'ACGT' for c in a[:, j])]; a = a[:, keep]; L = len(keep)
    S = eta = es = 0; U = np.zeros(n)
    for j in range(L):
        u, c = np.unique(a[:, j], return_counts=True)
        if len(u) > 1:
            S += 1; eta += len(u) - 1
            for ui, ci in zip(u, c):
                if ci == 1: es += 1; U[np.flatnonzero(a[:, j] == ui)[0]] += 1
    k = np.mean([np.sum(a[i] != a[j]) for i in range(n) for j in range(i + 1, n)])   # brute force over every pair
    vk = (n + 1) * k / (3 * (n - 1)) + 2 * (n * n + n + 3) * k * k / (9 * n * (n - 1))
    _, hc = np.unique([''.join(r) for r in a], return_counts=True); x = hc / n
    s2, s3 = np.sum(x ** 2), np.sum(x ** 3)
    vHd = 2 / (n * (n - 1)) * (2 * (n - 2) * (s3 - s2 ** 2) + s2 - s2 ** 2)
    # scikit-allel: allele counts per site -> mean pairwise difference, Watterson, Tajima's D, haplotype diversity
    codes = np.array([[('ACGT').index(c) for c in r] for r in a]).T   # sites x sequences
    ac = allel.HaplotypeArray(codes).count_alleles(max_allele=3)
    pos = np.arange(1, L + 1)
    st = stirling(n); rise = math.prod(k + i for i in range(n)); K0 = len(hc)
    Sp = sum(st[j] * k ** j for j in range(K0, n + 1)) / rise
    an = sum(1 / i for i in range(1, n)); bn = sum(1 / i ** 2 for i in range(1, n)); an1 = an + 1 / n
    # Fu and Li D*, F* with Simonsen et al. 1995 constants (written here; equal to EggLib on biallelic data, cases 0-3)
    cn = 2 * (n * an - 2 * (n - 1)) / ((n - 1) * (n - 2))
    dn = cn + (n - 2) / (n - 1) ** 2 + 2 / (n - 1) * (1.5 - (2 * an1 - 3) / (n - 2) - 1 / n)
    vD = ((n / (n - 1)) ** 2 * bn + an ** 2 * dn - 2 * n * an * (an + 1) / (n - 1) ** 2) / (an ** 2 + bn); uD = n / (n - 1) * (an - n / (n - 1)) - vD
    vF = ((2 * n ** 3 + 110 * n ** 2 - 255 * n + 153) / (9 * n ** 2 * (n - 1)) + 2 * (n - 1) * an / n ** 2 - 8 * bn / n) / (an ** 2 + bn)
    uF = ((4 * n ** 2 + 19 * n + 3 - 12 * (n + 1) * an1) / (3 * n * (n - 1))) / an - vF
    fl = {'fuLiDstar': (n / (n - 1) * eta - an * es) / math.sqrt(uD * eta + vD * eta ** 2), 'fuLiFstar': float((k - (n - 1) / n * es) / math.sqrt(uF * eta + vF * eta ** 2))}
    return {**fl,'sequences': seqs, 'sitesUsed': L, 'S': S, 'eta': eta, 'singletons': es, 'haplotypes': int(len(hc)),
            'k': float(k), 'kAllel': float(np.sum(allel.mean_pairwise_difference(ac))), 'kVariance': vk, 'pi': float(k / L), 'piVariance': vk / L ** 2,
            'Hd': float(n / (n - 1) * (1 - s2)), 'HdAllel': float(allel.haplotype_diversity(allel.HaplotypeArray(codes))), 'HdVariance': float(vHd),
            'thetaW': S / an, 'thetaWPerSiteAllel': float(allel.watterson_theta(pos, ac, start=1, stop=L)), 'tajimaDAllel': float(allel.tajima_d(ac)),
            'R2': float(math.sqrt(np.sum((U - k / 2) ** 2) / n) / S),
            'fuFs': math.log(Sp / (1 - Sp)) if 0 < Sp < 1 else None}

def stirling(n):   # unsigned Stirling numbers of the first kind, exact integers
    s = [1]
    for i in range(1, n + 1):
        t = [0] * (i + 1)
        for j in range(1, i + 1): t[j] = s[j - 1] + ((i - 1) * s[j] if j < i else 0)
        s = t
    return s

def eggstats(seqs):
    aln = egglib.Align.create([('s%d' % i, x) for i, x in enumerate(seqs)], alphabet=egglib.alphabets.DNA)
    cs = egglib.stats.ComputeStats(); cs.add_stats('lseff', 'S', 'eta', 'Pi', 'thetaW', 'D', 'D*', 'F*', 'R2', 'Fs', 'Kt')
    r = cs.process_align(aln)
    return {'egg': {'S': r['S'], 'eta': r['eta'], 'k': r['Pi'], 'thetaW': r['thetaW'], 'tajimaD': r['D'], 'fuLiDstar': r['D*'], 'fuLiFstar': r['F*'],
                    'R2': r['R2'], 'fuFs': r['Fs'], 'haplotypes': r['Kt'], 'sitesUsed': r['lseff']}}

seq = []
for (n, L) in [(12, 300), (25, 500), (8, 120), (40, 800)]:
    s = make_seqs(n, L); seq.append({**textbook(s), **eggstats(s)})
for (n, L) in [(15, 400), (10, 200)]:   # sites with 3 alleles, gaps, N, an ambiguity code and a lower-case base
    s = make_seqs(n, L, extra_alleles=True, gaps=True); seq.append(textbook(s))
out['seq'] = seq

# ---------------------------------------------------------------- 19.14 genotype QC
def hwe_enum(aa, ab, bb):   # every possible heterozygote count for the allele counts, exact probabilities (Python integers)
    N = aa + ab + bb; nA = 2 * aa + ab; nB = 2 * N - nA
    pr = {}
    for h in range(nA % 2, min(nA, nB) + 1, 2):
        x, y = (nA - h) // 2, (nB - h) // 2
        pr[h] = Fraction(math.factorial(N) * 2 ** h * math.factorial(nA) * math.factorial(nB),
                         math.factorial(x) * math.factorial(h) * math.factorial(y) * math.factorial(2 * N))
    tot = sum(pr.values()); po = pr[ab]
    return float(min(Fraction(1), sum(v for v in pr.values() if v <= po * Fraction(10 ** 7 + 1, 10 ** 7)) / tot))

qc = []
for (nind, nsnp, miss) in [(120, 40, 0.01), (60, 25, 0.04)]:
    f = rng.uniform(0.002, 0.5, nsnp)
    G = np.array([rng.binomial(2, p, nind) for p in f]).T.astype(float)
    G[:5, 3] = 2; G[5:40, 3] = 0; G[40:60, 3] = 2     # an SNP far from HWE (few heterozygotes)
    G[0, :] = np.where(rng.random(nsnp) < 0.5, 1, G[0, :])   # an individual with many heterozygous calls
    G[rng.random(G.shape) < miss] = np.nan
    G[2, : nsnp // 3] = np.nan                       # an individual with a low call rate
    G[rng.random(nind) < 0.2, 7] = np.nan            # an SNP with a low call rate
    status = ['case' if i % 3 == 0 else 'control' for i in range(nind)]
    snps = []
    for j in range(nsnp):
        col = G[:, j]; ok = ~np.isnan(col); c = [int(np.sum(col == v)) for v in (0, 1, 2)]; called = int(ok.sum())
        p1 = (2 * c[2] + c[1]) / (2 * called)
        bys = []
        for s in ('case', 'control'):
            m = np.array([x == s for x in status]) & ok; cc = [int(np.sum(col[m] == v)) for v in (0, 1, 2)]
            bys.append(hwe_enum(*cc))
        snps.append({'callRate': called / nind, 'maf': min(p1, 1 - p1), 'hweP': hwe_enum(*c), 'hweCase': bys[0], 'hweControl': bys[1]})
    het = np.array([np.sum(G[i] == 1) / np.sum(~np.isnan(G[i])) for i in range(nind)])
    cr = np.array([np.sum(~np.isnan(G[i])) / nsnp for i in range(nind)])
    mu, sdv = het.mean(), het.std(ddof=1)
    qc.append({'genotypes': [[None if np.isnan(v) else int(v) for v in r] for r in G], 'status': status, 'snps': snps,
               'individualCallRate': cr.tolist(), 'heterozygosity': het.tolist(), 'hetMean': mu, 'hetSd': sdv,
               'hetOutliers': [int(i) for i in np.flatnonzero(np.abs(het - mu) > 3 * sdv)],
               'snpCallLow': [j for j, s in enumerate(snps) if s['callRate'] < 0.98], 'snpMafLow': [j for j, s in enumerate(snps) if s['maf'] < 0.01],
               'snpHwe': [j for j, s in enumerate(snps) if s['hweP'] < 1e-6], 'indCallLow': [int(i) for i in np.flatnonzero(cr < 0.98)]})
out['qc'] = qc

json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs-sb2-popgen.json'), 'w'), indent=1)
