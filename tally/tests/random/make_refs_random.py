"""Seeded random reference cases for Tally's statistics engine (Job H, 11 November 2026).

Draws many random inputs (smallest allowed sizes to large, ties, equal values, negative and zero values,
unequal groups, extreme p values) from a fixed seed, computes each result with SciPy or statsmodels, and
writes ../refs-random.json for tests/random.test.mjs. No Tally code is used or copied; where a library
has no function for a quantity, the textbook definition is written out here and says so (source "formula").

Run from tally/ (any Python 3.10+ with scipy, statsmodels, numpy, pandas):
    python -I tests/random/make_refs_random.py
MIT License, Copyright (c) 2026 Daniel Brady.
"""
import json, math, sys, os, itertools, warnings, shutil, subprocess, tempfile
import numpy as np
from fractions import Fraction
import mpmath as mp
import pandas as pd
import scipy
from scipy import stats, special, optimize
import statsmodels
import statsmodels.api as sm
import statsmodels.formula.api as smf
from statsmodels.stats.multitest import multipletests
from statsmodels.stats.oneway import anova_oneway
from statsmodels.stats.proportion import proportion_confint, confint_proportions_2indep
from statsmodels.stats.inter_rater import cohens_kappa
from statsmodels.stats.contingency_tables import mcnemar as sm_mcnemar, cochrans_q
from statsmodels.stats.anova import AnovaRM
from statsmodels.duration.survfunc import SurvfuncRight, survdiff

warnings.filterwarnings('ignore')
SEED = 20261111
R = np.random.default_rng(SEED)


def section(name):
    """Each section draws from its own generator, so adding cases to one section leaves every other section's data unchanged."""
    global R
    R = np.random.default_rng([SEED, sum(ord(ch) * 31 ** i for i, ch in enumerate(name)) % 2 ** 32])

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'refs-random.json')
cases = []

# ---------- tolerances (docs/statistics-verification.md). The first five were set before any comparison; T_BIGDF,
# the normal-tail band and the studentized-range tail band were added after disagreements had been
# settled with mpmath or exact fractions (each comment says which side was wrong). ----------
T_SPECIAL = dict(rtol=1e-11, atol=1e-300)   # special functions: both sides are double-precision series
T_CLOSED = dict(rtol=1e-9, atol=1e-12)      # closed-form statistics (sums, means, t, F, chi-square)
T_P = dict(rtol=1e-8, atol=1e-300)          # p values: relative, so tiny p values are checked too
T_OFFSET = dict(rtol=1e-6, atol=1e-9)       # data near 1e6 with spread 1e-2: condition number about 1e8, so about 2e-8 relative in any
                                            # double-precision method (the t statistic there is checked against exact fractions)
T_BIGDF = dict(rtol=5e-9, atol=1e-300)     # t and F with a df above 10,000: Tally's known limit (log-gamma cancellation); SciPy agrees with mpmath
# (T_TINV_TAIL, a looser band for tInv below p = 1e-6, was removed when fault F3 was fixed, job O, 11 November 2026)
T_ITER = dict(rtol=1e-6, atol=1e-10)        # iterative: root finding, quadrature (studentized range), curve fits


def enc(v):
    """JSON-safe number or array: infinities and NaN as strings."""
    if isinstance(v, (list, tuple, np.ndarray)):
        return [enc(u) for u in v]
    if v is None or isinstance(v, (str, bool)):
        return v
    v = float(v)
    if math.isnan(v):
        return 'NaN'
    if math.isinf(v):
        return 'Infinity' if v > 0 else '-Infinity'
    return v


def add(fn, args, expect, source, note, tol=T_CLOSED, ptol=T_P, **extra):
    c = dict(fn=fn, args=args, expect={k: enc(v) for k, v in expect.items()}, tol=tol, ptol=ptol, source=source, note=note)
    c.update(extra)
    cases.append(c)


def refuse(fn, args, why):
    cases.append(dict(fn=fn, args=args, refuse=True, note=why))


def fl(a):
    return [float(v) for v in a]


# Spearman's p: R's cor.test route (verified in R's source, stats/R/cor.test.R and stats/src/prho.c), exact with
# tied ranks for n <= 9, and one change agreed in job O (pipeline/tally-v1/QUESTIONS.md, 11 November 2026). Without
# ties: exact for n <= 20 (R: n <= 9); AS 89's Edgeworth series for 21 <= n <= 1290 as R, but reported as the bound
# 0.001 (pBound true) where it is below 0.001; with ties above 9, or n > 1290, the t approximation. References: n <= 9 by
# enumerating every ordering; 10..20 from the exact distribution of sum i*pi(i) counted here (whole numbers);
# 21..1290 from R itself (Rscript on PATH, or RSCRIPT); the t route from SciPy's spearmanr (R's formula).
RSCRIPT = os.environ.get('RSCRIPT') or shutil.which('Rscript') or 'C:/Program Files/R/R-4.5.1/bin/Rscript.exe'
_DIST = {}


def exact_dist_t(n):
    """Counts of T = sum (i + 1)(pi(i) + 1) over all permutations, by dynamic programming over the values used."""
    if n not in _DIST:
        lo = n * (n + 1) * (n + 2) // 6
        m = n * (n + 1) * (2 * n + 1) // 6 + 1
        cur = {0: np.zeros(m, np.int64)}
        cur[0][0] = 1
        for i in range(n):
            nxt = {}
            for mask, arr in cur.items():
                for j in range(n):
                    if mask >> j & 1:
                        continue
                    d = (i + 1) * (j + 1)
                    a = nxt.get(mask | 1 << j)
                    if a is None:
                        a = nxt[mask | 1 << j] = np.zeros(m, np.int64)
                    a[d:] += arr[:m - d]
            cur = nxt
        c = next(iter(cur.values()))
        assert int(c.sum()) == math.factorial(n) and not c[:lo].any()
        _DIST[n] = [int(v) for v in c]
    return _DIST[n]


def exact_dist_p(x, y):
    """Two-sided exact p without ties: twice the smaller tail of T (T is symmetric), from whole-number counts."""
    n = len(x)
    rx, ry = stats.rankdata(x), stats.rankdata(y)
    t = int(round(float(np.dot(rx, ry))))
    c = exact_dist_t(n)
    low, high = sum(c[:t + 1]), sum(c[t:])
    return stats.pearsonr(rx, ry).statistic, min(1.0, float(Fraction(2 * min(low, high), math.factorial(n))))


def exact_spearman_p(x, y):
    """Two-sided exact p over every ordering of the y ranks, as |rho*| >= |rho|. Without ties the null is symmetric,
    so this equals R's doubled tail; with ties it is the |statistic - mean| rule of R's coin package."""
    n = len(x)
    rx, ry = stats.rankdata(x), stats.rankdata(y)
    rho = stats.pearsonr(rx, ry).statistic
    perms = np.array(list(itertools.permutations(ry)), dtype=float)   # every ordering of the y ranks (tied ranks too)
    dx = rx - rx.mean()
    r_all = ((perms - perms.mean(1, keepdims=True)) @ dx) / (np.sqrt(((perms - perms.mean(1, keepdims=True)) ** 2).sum(1)) * np.sqrt((dx ** 2).sum()))
    return rho, float(np.mean(np.abs(r_all) >= abs(rho) - 1e-12))


def r_spearman_p(x, y):
    """p value from R's cor.test(method = "spearman") with its defaults."""
    script = 'options(warn = -1); x <- c(%s); y <- c(%s); cat(sprintf("%%.17g", cor.test(x, y, method = "spearman")$p.value))' % (
        ','.join(repr(float(v)) for v in x), ','.join(repr(float(v)) for v in y))
    with tempfile.NamedTemporaryFile('w', suffix='.R', delete=False) as f:
        f.write(script)
    try:
        return float(subprocess.run([RSCRIPT, '--vanilla', f.name], capture_output=True, text=True, check=True).stdout.strip())
    finally:
        os.unlink(f.name)


def add_spearman(x, y, note, tol=None):
    """One Spearman case with the reference for the route Tally takes."""
    n = len(x)
    s = stats.spearmanr(x, y)
    if not np.isfinite(s.statistic):
        return
    tol = tol or T_CLOSED
    ties = len(set(x)) < n or len(set(y)) < n
    if n <= 9:
        rho, pex = exact_spearman_p(x, y)
        src = 'exact: every ordering of the tied ranks (n <= 9)' if ties else 'exact: every permutation of the ranks (as R cor.test, n < 10)'
        add('spearman', [x, y], {'rho': rho, 'p': pex}, src, note, tol=tol, ptol=dict(rtol=1e-9, atol=1e-12))
    elif ties or n > 1290:
        add('spearman', [x, y], {'rho': s.statistic, 'p': s.pvalue}, 'scipy.stats.spearmanr (t approximation: ties above n = 9, or n > 1290)', note, tol=tol, ptol=dict(rtol=1e-7, atol=1e-14))
    elif n <= 20:
        rho, pex = exact_dist_p(x, y)
        add('spearman', [x, y], {'rho': rho, 'p': pex}, 'exact: whole-number counts of every permutation (10 <= n <= 20)', note, tol=tol, ptol=dict(rtol=1e-9, atol=1e-15))
    else:
        pr = r_spearman_p(x, y)
        ex = {'rho': s.statistic, 'p': pr} if pr >= 0.001 else {'rho': s.statistic, 'p': 0.001, 'pBound': True}
        add('spearman', [x, y], ex, 'R cor.test (AS 89 Edgeworth series, no ties, 21 <= n <= 1290; the bound 0.001 below that)', note, tol=tol, ptol=dict(rtol=1e-9, atol=1e-14))


# ---------- random data ----------
KINDS = ['normal', 'integers', 'rounded', 'skewed', 'zeros', 'negative', 'offset', 'wide']


def sample(n, kind=None):
    kind = kind or KINDS[R.integers(len(KINDS))]
    if kind == 'normal':
        x = R.normal(R.uniform(-50, 50), 10 ** R.uniform(-2, 2), n)
    elif kind == 'integers':
        x = R.integers(-4, 6, n).astype(float)
    elif kind == 'rounded':
        x = np.round(R.normal(R.uniform(-5, 5), 1.5, n), 1)
    elif kind == 'skewed':
        x = R.lognormal(0, 1.2, n)
    elif kind == 'zeros':
        x = np.where(R.random(n) < 0.6, 0.0, np.round(R.normal(0, 3, n), 2))
    elif kind == 'negative':
        x = -R.exponential(5, n)
    elif kind == 'offset':
        x = 1e6 + np.round(R.normal(0, 1e-2, n), 5)
    else:  # wide: values over many orders of magnitude, both signs
        x = R.choice([-1, 1], n) * 10 ** R.uniform(-3, 4, n)
    return fl(x), kind


def exact_t(x, y, mu, pooled):
    """Two-sample t from exact rational sums (mpmath square root): the reference for data near 1e6, where SciPy is the weaker side."""
    X, Y = [Fraction(v) for v in x], [Fraction(v) for v in y]
    n1, n2 = len(X), len(Y)
    m1, m2 = sum(X) / n1, sum(Y) / n2
    s1, s2 = sum((v - m1) ** 2 for v in X), sum((v - m2) ** 2 for v in Y)
    var = (s1 + s2) / (n1 + n2 - 2) * (Fraction(1, n1) + Fraction(1, n2)) if pooled else s1 / (n1 - 1) / n1 + s2 / (n2 - 1) / n2
    mp.mp.dps = 40
    return float((mp.mpf((m1 - m2 - Fraction(mu)).numerator) / (m1 - m2 - Fraction(mu)).denominator) / mp.sqrt(mp.mpf(var.numerator) / var.denominator))


def tol_for(kind):
    return T_OFFSET if kind == 'offset' else T_CLOSED


def ptol_for(kind):
    return dict(rtol=1e-5, atol=1e-300) if kind == 'offset' else T_P


def has_spread(*gs):
    return all(len(g) > 1 and np.var(g) > 0 for g in gs)


SIZES = [2, 3, 4, 5, 7, 10, 15, 30, 80, 300, 2000]
ALTS = ['two-sided', 'less', 'greater']


def logu(lo, hi):
    return float(10 ** R.uniform(math.log10(lo), math.log10(hi)))


# ======================= special functions =======================
section('special functions')
for _ in range(150):
    x = logu(1e-8, 1e8)
    add('lnGamma', [x], {'value': special.gammaln(x)}, 'scipy.special.gammaln', f'x={x:.4g}', tol=dict(rtol=1e-13, atol=1e-13))
for _ in range(200):
    a, b, x = logu(0.05, 2e3), logu(0.05, 2e3), float(R.random())
    add('ibeta', [a, b, x], {'value': special.betainc(a, b, x)}, 'scipy.special.betainc', f'a={a:.3g} b={b:.3g} x={x:.3g}', tol=dict(rtol=1e-10, atol=1e-300))
for _ in range(150):
    a, x = logu(0.05, 1e3), logu(1e-3, 2e3)
    add('gammaP', [a, x], {'value': special.gammainc(a, x)}, 'scipy.special.gammainc', f'a={a:.3g} x={x:.3g}', tol=dict(rtol=1e-10, atol=1e-300))
    add('gammaQ', [a, x], {'value': special.gammaincc(a, x)}, 'scipy.special.gammaincc', f'a={a:.3g} x={x:.3g}', tol=dict(rtol=1e-10, atol=1e-300))
for _ in range(150):
    z = float(R.uniform(-38, 38))
    tl = dict(rtol=1e-13, atol=1e-300) if abs(z) < 20 else dict(rtol=5e-13, atol=1e-300)   # SciPy is 2e-13 from mpmath beyond 20 SD
    add('normSf', [z], {'value': stats.norm.sf(z)}, 'scipy.stats.norm.sf', f'z={z:.4g}', tol=tl)
    add('normCdf', [z], {'value': stats.norm.cdf(z)}, 'scipy.stats.norm.cdf', f'z={z:.4g}', tol=tl)
    add('normPdf', [z], {'value': stats.norm.pdf(z)}, 'scipy.stats.norm.pdf', f'z={z:.4g}', tol=dict(rtol=1e-12, atol=1e-300))
for _ in range(150):
    p = logu(1e-300, 0.5) if R.random() < 0.5 else 1 - logu(1e-15, 0.5)
    add('normInv', [p], {'value': stats.norm.ppf(p)}, 'scipy.stats.norm.ppf', f'p={p:.4g}', tol=dict(rtol=1e-13, atol=1e-14))
for _ in range(250):
    t, df = float(R.choice([-1, 1]) * logu(1e-4, 1e3)), logu(0.2, 1e6)
    T_SPECIAL_T = T_SPECIAL if df <= 1e4 else T_BIGDF
    add('tSf', [t, df], {'value': stats.t.sf(t, df)}, 'scipy.stats.t.sf', f't={t:.4g} df={df:.4g}', tol=T_SPECIAL_T)
    add('tCdf', [t, df], {'value': stats.t.cdf(t, df)}, 'scipy.stats.t.cdf', f't={t:.4g} df={df:.4g}', tol=T_SPECIAL_T)
    add('tTwoSided', [t, df], {'value': 2 * stats.t.sf(abs(t), df)}, '2 x scipy.stats.t.sf(|t|)', f't={t:.4g} df={df:.4g}', tol=T_SPECIAL_T)
    add('tPdf', [t, df], {'value': stats.t.pdf(t, df)}, 'scipy.stats.t.pdf', f't={t:.4g} df={df:.4g}', tol=dict(rtol=1e-11, atol=1e-300) if df <= 1e4 else T_BIGDF)
for _ in range(200):
    p, df = (logu(1e-12, 0.5) if R.random() < 0.6 else float(R.uniform(0.5, 1 - 1e-9))), logu(0.5, 1e6)
    add('tInv', [p, df], {'value': stats.t.ppf(p, df)}, 'scipy.stats.t.ppf', f'p={p:.4g} df={df:.4g}',
        tol=T_BIGDF if df > 1e4 else dict(rtol=1e-10, atol=1e-12))
for _ in range(40):
    p, df = logu(1e-100, 1e-12), logu(1, 1e3)
    v = stats.t.ppf(p, df)
    if np.isfinite(v):
        add('tInv', [p, df], {'value': v}, 'scipy.stats.t.ppf (deep tail; agrees with mpmath)', f'deep tail p={p:.3g} df={df:.4g}', tol=dict(rtol=1e-12, atol=0))
for _ in range(200):
    f, d1, d2 = logu(1e-3, 1e3), logu(0.5, 1e4), logu(0.5, 1e5)
    pf, src = stats.f.sf(f, d1, d2), 'scipy.stats.f.sf'
    if pf < 1e-100:   # SciPy is 2.4e-3 off at 4.7e-281 (F 34.2, df 44.1 and 34,545); mpmath at 50 digits instead
        mp.mp.dps = 50
        pf, src = float(mp.betainc(mp.mpf(d2) / 2, mp.mpf(d1) / 2, 0, mp.mpf(d2) / (d2 + d1 * mp.mpf(f)), regularized=True)), 'mpmath betainc, 50 digits'
    add('fSf', [f, d1, d2], {'value': pf}, src, f'F={f:.4g} df={d1:.4g},{d2:.4g}', tol=T_SPECIAL if max(d1, d2) <= 1e4 else T_BIGDF)
for _ in range(200):
    x, k = logu(1e-3, 3e3), logu(0.5, 2e3)
    add('chi2Sf', [x, k], {'value': stats.chi2.sf(x, k)}, 'scipy.stats.chi2.sf', f'x={x:.4g} df={k:.4g}', tol=T_SPECIAL)
for n in [0, 1, 2, 5, 10, 30, 52, 60, 100, 500, 1030]:
    for k in sorted({0, 1, n // 3, n // 2, n} & set(range(n + 1))):
        add('choose', [n, k], {'value': special.comb(n, k, exact=False)}, 'scipy.special.comb', f'C({n},{k})', tol=dict(rtol=1e-12, atol=0))
        add('lnChoose', [n, k], {'value': special.gammaln(n + 1) - special.gammaln(k + 1) - special.gammaln(n - k + 1)}, 'scipy.special.gammaln', f'lnC({n},{k})', tol=dict(rtol=1e-12, atol=1e-11))
for n in [2, 3, 5, 8, 16, 24, 40]:
    xs, ws = np.polynomial.legendre.leggauss(n)
    add('gaussLegendre', [n], {'x': xs[::-1], 'w': ws[::-1]}, 'numpy.polynomial.legendre.leggauss', f'n={n}', tol=dict(rtol=1e-12, atol=1e-14))

# ======================= descriptive statistics =======================
section('descriptive statistics')
for n in SIZES + [1, 3, 6, 50, 1000]:
    for _ in range(3):
        x, kind = sample(n)
        a = np.array(x)
        tl = tol_for(kind)
        ex = {'n': n, 'mean': a.mean(), 'sum': math.fsum(x), 'min': a.min(), 'max': a.max(), 'median': np.median(a),
              'q1': np.percentile(a, 25), 'q3': np.percentile(a, 75)}
        if n > 1:
            sd = a.std(ddof=1)
            ex.update({'variance': a.var(ddof=1), 'sd': sd, 'sem': stats.sem(a)})
            h = stats.t.ppf(0.975, n - 1) * stats.sem(a)
            ex.update({'ci.0': a.mean() - h, 'ci.1': a.mean() + h})
            if a.mean() != 0:
                ex['cv'] = sd / abs(a.mean())
        if np.var(a) > 0 and kind != 'offset':   # skewness and kurtosis of near-constant data are rounding noise in both tools
            if n > 2:
                ex['skewness'] = stats.skew(a, bias=False)
            if n > 3:
                ex['kurtosis'] = stats.kurtosis(a, bias=False)
        if a.min() > 0:
            ex['geomean'] = stats.gmean(a)
        add('describe', [x], ex, 'numpy, scipy.stats (skew/kurtosis bias=False, gmean, sem, t.ppf)', f'{kind} n={n}', tol=tl)
        add('mean', [x], {'value': a.mean()}, 'numpy.mean', f'{kind} n={n}', tol=tl)
        if n > 1:
            add('variance', [x], {'value': a.var(ddof=1)}, 'numpy.var ddof=1', f'{kind} n={n}', tol=tl)
            add('sd', [x], {'value': a.std(ddof=1)}, 'numpy.std ddof=1', f'{kind} n={n}', tol=tl)
        for p in ([0, 0.1, 0.25, 0.5, 0.9, 1] if n <= 300 else []):   # large samples: describe covers the quartiles
            add('quantile', [x, p], {'value': np.quantile(a, p, method='linear')}, 'numpy.quantile linear (type 7)', f'{kind} n={n} p={p}', tol=tl)
        rk = stats.rankdata(a)
        add('rank', [x], {'ranks': rk}, 'scipy.stats.rankdata average', f'{kind} n={n}', tol=dict(rtol=0, atol=0))
add('describe', [[]], {'n': 0, 'mean': None}, 'by definition', 'empty')
x = [3.0] * 7
add('describe', [x], {'n': 7, 'mean': 3, 'sd': 0, 'variance': 0, 'skewness': None, 'kurtosis': None, 'geomean': 3}, 'by definition', 'all equal')

# ======================= t tests =======================
section('t tests')
for _ in range(160):
    n1 = int(R.choice(SIZES[:-1]))
    n2 = n1 if R.random() < 0.35 else int(R.choice(SIZES[:-1]))   # equal sizes often, so the paired t test is well covered
    kind = KINDS[R.integers(len(KINDS))]
    x, _k = sample(n1, kind)
    y, _k = sample(n2, kind)
    if R.random() < 0.3:   # a real shift, for small p values
        y = fl(np.array(y) + R.choice([1, 10, 100]) * (np.std(x) + 1e-9))
    alt, mu, conf = ALTS[R.integers(3)], float(R.choice([0, 0, 0, 0.5, -2])), float(R.choice([0.95, 0.95, 0.9, 0.99]))
    opts = {'alternative': alt, 'mu': mu, 'conf': conf}
    note = f'{kind} n={n1},{n2} {alt} mu={mu} conf={conf}'
    if n1 < 2 or n2 < 2 or (np.var(x) == 0 and np.var(y) == 0):
        if n1 < 2 or n2 < 2 or (np.var(x) == 0 and np.var(y) == 0):
            refuse('welch', [x, y, opts], 'n < 2 or no spread: SciPy gives NaN')
            refuse('studentT', [x, y, opts], 'n < 2 or no spread: SciPy gives NaN')
        continue
    xa = np.array(x) - mu
    for fn, ev in (('welch', False), ('studentT', True)):
        r = stats.ttest_ind(xa, y, equal_var=ev, alternative=alt)
        ci = r.confidence_interval(conf)
        add(fn, [x, y, opts], {'t': exact_t(x, y, mu, ev) if kind == 'offset' else r.statistic, 'df': r.df, 'p': r.pvalue, 'ci.0': ci.low + mu, 'ci.1': ci.high + mu,
                               'diff': np.mean(x) - np.mean(y)}, f'scipy.stats.ttest_ind equal_var={ev}', note, tol=tol_for(kind), ptol=ptol_for(kind))
    if np.var(x) == 0:
        refuse('oneSampleT', [x, opts], 'no spread')
        continue
    r = stats.ttest_1samp(x, mu, alternative=alt)
    ci = r.confidence_interval(conf)
    add('oneSampleT', [x, opts], {'t': r.statistic, 'df': r.df, 'p': r.pvalue, 'ci.0': ci.low - mu, 'ci.1': ci.high - mu},
        'scipy.stats.ttest_1samp', f'{kind} n={n1} {alt} mu={mu}', tol=tol_for(kind), ptol=ptol_for(kind))
    if n1 == n2:
        d = np.array(x) - np.array(y)
        if np.var(d) > 0:
            r = stats.ttest_rel(x, np.array(y) + mu, alternative=alt)
            ci = r.confidence_interval(conf)
            add('pairedT', [x, y, opts], {'t': r.statistic, 'df': r.df, 'p': r.pvalue, 'ci.0': ci.low, 'ci.1': ci.high},
                'scipy.stats.ttest_rel', note, tol=tol_for(kind), ptol=ptol_for(kind))
refuse('welch', [[1.0], [2.0, 3.0]], 'n = 1')
refuse('welch', [[2.0, 2.0, 2.0], [5.0, 5.0]], 'zero variance in both groups')
refuse('studentT', [[4.0, 4.0], [4.0, 4.0]], 'zero variance')
refuse('oneSampleT', [[7.5]], 'n = 1')
refuse('oneSampleT', [[7.5, 7.5, 7.5]], 'zero variance')
refuse('pairedT', [[1.0, 2.0, 3.0], [1.0, 2.0]], 'unmatched lengths')
refuse('pairedT', [[1.0, 2.0, 3.0], [0.0, 1.0, 2.0]], 'every difference equal')

# ======================= Mann-Whitney =======================
section('Mann-Whitney')


def mw_method(x, y):
    N = len(x) + len(y)
    allv = np.array(x + y)
    ties = len(np.unique(allv)) < N
    small = min(len(x), len(y))
    total = math.comb(N, len(x))
    if not ties and small <= 8:
        return 'exact'
    if ties and total <= 200000:
        return 'permutation'
    if ties and small < 10:
        return 'montecarlo'
    return 'asymptotic'


def mw_perm_p(x, y, alt):
    """Exact permutation p by enumeration (by definition), for groups SciPy's permutation test refuses (n = 1)."""
    rk = stats.rankdata(x + y)
    n1, N = len(x), len(x) + len(y)
    obs = rk[:n1].sum() - n1 * (N + 1) / 2
    le = ge = tot = 0
    for c in itertools.combinations(range(N), n1):
        d = rk[list(c)].sum() - n1 * (N + 1) / 2
        tot += 1
        le += d <= obs + 1e-9
        ge += d >= obs - 1e-9
    return le / tot if alt == 'less' else ge / tot if alt == 'greater' else min(1.0, 2 * min(le, ge) / tot)


mw_plan = [(1, 1), (1, 5), (2, 2), (3, 4), (5, 5), (8, 8), (8, 40), (4, 9), (6, 7), (9, 9), (10, 12), (20, 25), (40, 60), (200, 150), (1000, 900)]
for (n1, n2) in mw_plan:
    for kind in ['normal', 'integers', 'rounded', 'zeros', 'skewed']:
        x, _ = sample(n1, kind)
        y, _ = sample(n2, kind)
        if R.random() < 0.3:
            y = fl(np.array(y) + 2 * (np.std(x + y) + 0.5))
        alt = ALTS[R.integers(3)]
        meth = mw_method(x, y)
        if len(np.unique(x + y)) == 1:
            add('mannWhitney', [x, y, {'alternative': alt}], {'p': 1, 'U1': n1 * n2 / 2}, 'by definition (all values tied)', f'{kind} all tied')
            continue
        u1 = stats.mannwhitneyu(x, y, method='asymptotic').statistic
        note = f'{kind} n={n1},{n2} {alt} ({meth})'
        if meth == 'exact':
            r = stats.mannwhitneyu(x, y, alternative=alt, method='exact')
            add('mannWhitney', [x, y, {'alternative': alt}], {'U1': u1, 'p': r.pvalue}, 'scipy.stats.mannwhitneyu exact', note, tol=T_CLOSED, ptol=dict(rtol=1e-10, atol=1e-300))
        elif meth == 'permutation':
            if min(n1, n2) < 2 or alt == 'two-sided':
                pv, src = mw_perm_p(x, y, alt), 'enumeration of every relabelling, two-sided as twice the smaller tail (R wilcox.test, SciPy)'
            else:
                pv, src = stats.mannwhitneyu(x, y, alternative=alt, method=stats.PermutationMethod(n_resamples=np.inf)).pvalue, 'scipy.stats.mannwhitneyu every relabelling'
            add('mannWhitney', [x, y, {'alternative': alt}], {'U1': u1, 'p': pv}, src, note, tol=T_CLOSED, ptol=dict(rtol=1e-10, atol=1e-300))
        elif meth == 'montecarlo':
            if math.comb(n1 + n2, n1) > 3e6:
                continue
            pv = mw_perm_p(x, y, alt) if alt == 'two-sided' else stats.mannwhitneyu(x, y, alternative=alt, method=stats.PermutationMethod(n_resamples=np.inf)).pvalue
            add('mannWhitney', [x, y, {'alternative': alt}], {'U1': u1, 'p': pv}, 'every relabelling (Tally Monte Carlo)', note, montecarlo=True)
        else:
            for cc in (True, False):
                r = stats.mannwhitneyu(x, y, alternative=alt, method='asymptotic', use_continuity=cc)
                add('mannWhitney', [x, y, {'alternative': alt, 'continuity': cc}], {'U1': u1, 'p': r.pvalue}, f'scipy.stats.mannwhitneyu asymptotic continuity={cc}', note)
# extra Monte Carlo cases: ties, smaller group under 10, more than 200,000 relabellings
for (n1, n2) in [(5, 40), (6, 30), (7, 22)]:
    x, _ = sample(n1, 'integers')
    y, _ = sample(n2, 'integers')
    add('mannWhitney', [x, y], {'U1': stats.mannwhitneyu(x, y).statistic, 'p': mw_perm_p(x, y, 'two-sided')}, 'scipy.stats.mannwhitneyu every relabelling (Tally Monte Carlo)', f'integers n={n1},{n2} (montecarlo)', montecarlo=True)
refuse('mannWhitney', [[], [1.0, 2.0]], 'empty group')

# ======================= Wilcoxon signed-rank =======================
section('Wilcoxon signed-rank')
for n in [1, 2, 3, 5, 6, 9, 12, 15, 20, 21, 30, 50, 51, 80, 300, 1500]:
    for kind in ['rounded', 'integers', 'normal', 'zeros']:
        dec = {'rounded': 1, 'integers': 0, 'normal': 4, 'zeros': 2}[kind]
        x = fl(np.round(R.normal(R.uniform(-1, 2), 2, n), dec))
        y = fl(np.round(R.normal(0, 2, n), dec)) if kind != 'zeros' else fl(np.where(R.random(n) < 0.4, x, np.round(R.normal(0, 2, n), dec)))
        if kind == 'integers':
            x, y = fl(np.round(x)), fl(np.round(y))
        d = np.round(np.array(x) - np.array(y), dec)
        nz = d[d != 0]
        alt = ALTS[R.integers(3)]
        note = f'{kind} n={n} {alt}'
        if len(nz) == 0:
            refuse('wilcoxon', [x, y], 'every difference zero')
            continue
        ties = len(np.unique(np.abs(nz))) < len(nz)
        m = len(nz)
        meth = 'exact' if not ties and m <= 50 else 'permutation' if ties and m <= 20 else 'asymptotic'
        rk = stats.rankdata(np.abs(nz))
        wp = rk[nz > 0].sum()
        ex = {'Wplus': wp, 'n': m, 'zeros': n - m}
        if meth == 'exact':
            r = stats.wilcoxon(nz, alternative=alt, method='exact')
            add('wilcoxon', [x, y, {'alternative': alt}], dict(ex, p=r.pvalue), 'scipy.stats.wilcoxon exact', note + ' exact', ptol=dict(rtol=1e-10, atol=1e-300))
        elif meth == 'permutation':
            r = stats.wilcoxon(nz, alternative=alt, method=stats.PermutationMethod(n_resamples=np.inf))
            add('wilcoxon', [x, y, {'alternative': alt}], dict(ex, p=r.pvalue), 'scipy.stats.wilcoxon every sign flip', note + ' permutation', ptol=dict(rtol=1e-10, atol=1e-300))
        else:
            for cc in (True, False):
                r = stats.wilcoxon(nz, alternative=alt, method='approx', correction=cc, zero_method='wilcox')
                add('wilcoxon', [x, y, {'alternative': alt, 'continuity': cc}], dict(ex, p=r.pvalue), f'scipy.stats.wilcoxon approx correction={cc}', note + ' asymptotic')
refuse('wilcoxon', [[1.0, 2.0, 3.5], [1.0, 2.0, 3.5]], 'every difference zero')
refuse('wilcoxon', [[0.3, 0.3], None, {'mu': 0.3}], 'every value equals mu')
# one sample against mu
for n in [6, 18, 40, 200]:
    x = fl(np.round(R.normal(3, 2, n), 2))
    mu = 2.5
    d = np.round(np.array(x) - mu, 2)
    nz = d[d != 0]
    ties = len(np.unique(np.abs(nz))) < len(nz)
    meth = 'exact' if not ties and len(nz) <= 50 else 'permutation' if ties and len(nz) <= 20 else 'approx'
    r = stats.wilcoxon(nz, method=stats.PermutationMethod(n_resamples=np.inf)) if meth == 'permutation' else stats.wilcoxon(nz, method=meth, correction=True) if meth == 'approx' else stats.wilcoxon(nz, method=meth)
    add('wilcoxon', [x, None, {'mu': mu}], {'p': r.pvalue, 'n': len(nz)}, f'scipy.stats.wilcoxon {meth} on x - mu', f'one sample n={n} mu={mu}')

# ======================= several groups =======================
section('several groups')
for _ in range(70):
    k = int(R.choice([2, 3, 3, 4, 6, 10]))
    kind = KINDS[R.integers(len(KINDS))]
    ns = [int(R.choice([2, 3, 5, 8, 20, 60, 300])) for _ in range(k)]
    gs = [sample(n, kind)[0] for n in ns]
    if R.random() < 0.3:
        gs = [fl(np.array(g) + i * 3 * (np.std(gs[0]) + 0.1)) for i, g in enumerate(gs)]
    note = f'{kind} k={k} n={ns}'
    tl, pt = tol_for(kind), ptol_for(kind)
    if all(np.var(g) == 0 for g in gs):
        refuse('anova', [gs], 'no spread within any group')
    else:
        r = stats.f_oneway(*gs)
        G = [[Fraction(v) for v in g] for g in gs]
        allv = [v for g in G for v in g]
        gm = sum(allv) / len(allv)
        ssb = sum(len(g) * (sum(g) / len(g) - gm) ** 2 for g in G)
        ssw = sum(sum((v - sum(g) / len(g)) ** 2 for v in g) for g in G)
        Fx = (ssb / (k - 1)) / (ssw / (sum(ns) - k))
        # exact rational sums of squares, p from SciPy's F distribution at the exact F; SciPy's f_oneway as a cross-check
        add('anova', [gs], {'F': float(Fx), 'p': stats.f.sf(float(Fx), k - 1, sum(ns) - k), 'df1': k - 1, 'df2': sum(ns) - k, 'ssb': float(ssb), 'ssw': float(ssw),
                            'eta2': float(ssb / (ssb + ssw))}, 'exact fractions; scipy.stats.f.sf', note, tol=tol_for(kind), ptol=pt)
        if kind != 'offset':
            add('anova', [gs], {'F': r.statistic, 'p': r.pvalue}, 'scipy.stats.f_oneway', note, tol=tl, ptol=pt)
    if all(np.var(g) > 0 for g in gs):
        r = anova_oneway(gs, use_var='unequal', welch_correction=True)
        add('welchAnova', [gs], {'F': r.statistic, 'p': r.pvalue, 'df1': r.df[0], 'df2': r.df[1]}, 'statsmodels anova_oneway use_var=unequal', note, tol=tl, ptol=pt)
    else:
        refuse('welchAnova', [gs], 'a group with no spread')
    if len(np.unique(np.concatenate(gs))) > 1:
        r = stats.kruskal(*gs)
        add('kruskal', [gs], {'H': r.statistic, 'p': r.pvalue, 'df': k - 1}, 'scipy.stats.kruskal', note, tol=tl, ptol=pt)
    dev = [np.abs(np.array(g) - np.median(g)) for g in gs]
    if any(np.var(d) > 0 for d in dev):
        r = stats.levene(*gs, center='median')
        if np.isfinite(r.statistic):
            add('brownForsythe', [gs], {'F': r.statistic, 'p': r.pvalue}, 'scipy.stats.levene center=median', note, tol=tl, ptol=pt)
    if all(len(g) >= 2 for g in gs) and sum(np.var(g) for g in gs) > 0 and kind != 'offset':
        tk = stats.tukey_hsd(*gs)
        ci = tk.confidence_interval(0.95)
        ex = {}
        q = -1
        for i in range(k):
            for j in range(i + 1, k):
                q += 1
                ex[f'pairs.{q}.diff'] = -tk.statistic[i, j]
                ex[f'pairs.{q}.p'] = tk.pvalue[i, j]
                ex[f'pairs.{q}.ci.0'] = -ci.high[i, j]
                ex[f'pairs.{q}.ci.1'] = -ci.low[i, j]
        add('tukeyHSD', [gs], ex, 'scipy.stats.tukey_hsd', note, tol=dict(rtol=1e-6, atol=1e-9), ptol=dict(rtol=1e-5, atol=1e-9))
    if all(np.var(g) > 0 for g in gs) and kind != 'offset':
        ex = {}
        q = 0
        for i in range(k):
            for j in range(i + 1, k):
                vi, vj = np.var(gs[i], ddof=1) / ns[i], np.var(gs[j], ddof=1) / ns[j]
                se = math.sqrt(vi + vj)
                dfw = (vi + vj) ** 2 / (vi ** 2 / (ns[i] - 1) + vj ** 2 / (ns[j] - 1))
                diff = np.mean(gs[j]) - np.mean(gs[i])
                crit = stats.studentized_range.ppf(0.95, k, dfw) / math.sqrt(2)
                ex[f'pairs.{q}.diff'] = diff
                ex[f'pairs.{q}.df'] = dfw
                ex[f'pairs.{q}.p'] = stats.studentized_range.sf(abs(diff) / se * math.sqrt(2), k, dfw)
                ex[f'pairs.{q}.ci.0'] = diff - crit * se
                ex[f'pairs.{q}.ci.1'] = diff + crit * se
                q += 1
        add('gamesHowell', [gs], ex, 'formula (Games and Howell 1976) with scipy.stats.studentized_range', note, tol=dict(rtol=1e-6, atol=1e-9), ptol=dict(rtol=1e-5, atol=1e-9))
refuse('anova', [[[1.0, 2.0]]], 'one group')
refuse('anova', [[[1.0], [2.0]]], 'no more values than groups')
refuse('anova', [[[1.0, 1.0], [2.0, 2.0]]], 'no spread within groups')
refuse('welchAnova', [[[1.0, 2.0], [3.0]]], 'a group of 1')
refuse('kruskal', [[[4.0, 4.0], [4.0, 4.0, 4.0]]], 'all values tied')
refuse('brownForsythe', [[[1.0, 2.0], [5.0]]], 'a group of 1')
refuse('brownForsythe', [[[1.0, 3.0], [5.0, 9.0]]], 'every value at equal distance from its median')
refuse('tukeyHSD', [[[1.0, 1.0], [2.0, 2.0]]], 'no spread within groups')
refuse('gamesHowell', [[[1.0, 2.0], [3.0]]], 'a group of 1')

# ======================= studentized range =======================
section('studentized range')
for _ in range(120):
    k, df = int(R.integers(2, 21)), float(R.choice([2, 3, 5, 10, 30, 120, 1e4, logu(2, 500)]))
    q = float(R.uniform(0.3, 9))
    p = stats.studentized_range.sf(q, k, df)
    if p > 1e-8:
        # below 1e-4 SciPy's own quadrature is the weaker side (checked with mpmath: q 8.655, k 20, df 1e4)
        add('ptukeyUpper', [q, k, df], {'value': p}, 'scipy.stats.studentized_range.sf', f'q={q:.3g} k={k} df={df:.4g}', tol=dict(rtol=1e-6, atol=1e-12) if p > 1e-4 else dict(rtol=5e-5, atol=1e-12))
for _ in range(40):
    k, df, p = int(R.integers(2, 21)), float(R.choice([3, 5, 10, 30, 120, logu(2, 500)])), float(R.choice([0.9, 0.95, 0.99, 0.999]))
    add('qtukey', [p, k, df], {'value': stats.studentized_range.ppf(p, k, df)}, 'scipy.stats.studentized_range.ppf', f'p={p} k={k} df={df:.4g}', tol=dict(rtol=1e-6, atol=1e-10))

# ======================= Shapiro-Wilk =======================
section('Shapiro-Wilk')
for n in [3, 3, 4, 5, 6, 7, 11, 12, 20, 50, 200, 1000, 5000]:
    for kind in (['normal', 'skewed', 'integers', 'wide', 'offset'] if n < 5000 else ['normal', 'skewed']):
        x, _ = sample(n, kind)
        if np.ptp(x) == 0:
            refuse('shapiroWilk', [x], 'constant')
            continue
        r = stats.shapiro(x)
        add('shapiroWilk', [x], {'W': r.statistic, 'p': r.pvalue}, 'scipy.stats.shapiro (AS R94)', f'{kind} n={n}',
            tol=dict(rtol=1e-6, atol=1e-9) if kind == 'offset' else dict(rtol=1e-9, atol=1e-12), ptol=dict(rtol=1e-5, atol=1e-12) if kind == 'offset' else dict(rtol=1e-7, atol=1e-14))
refuse('shapiroWilk', [[1.0, 2.0]], 'n = 2')
refuse('shapiroWilk', [[5.0, 5.0, 5.0, 5.0]], 'constant')

# ======================= correlation and regression =======================
section('correlation and regression')
for n in [3, 4, 5, 8, 20, 100, 1000]:
    for _ in range(5):
        kind = KINDS[R.integers(len(KINDS))]
        x, _ = sample(n, kind)
        rho = R.uniform(-1, 1)
        noise, _ = sample(n, kind)
        y = fl(rho * (np.array(x) - np.mean(x)) + np.array(noise))
        line = R.random() < 0.15
        if line:
            y = fl(2.5 * np.array(x) - 4)   # an exact line (up to rounding): SEs, p and intervals are rounding noise, so not compared
        if np.var(x) == 0 or np.var(y) == 0:
            refuse('pearson', [x, y], 'constant')
            continue
        tl = tol_for(kind)
        r = stats.pearsonr(x, y)
        ex = {'r': r.statistic, 'p': r.pvalue}
        if n > 3 and abs(r.statistic) < 1 - 1e-12:
            ci = r.confidence_interval(0.95)
            ex.update({'ci.0': ci.low, 'ci.1': ci.high})
        add('pearson', [x, y], ex, 'scipy.stats.pearsonr', f'{kind} n={n}', tol=tl, ptol=dict(rtol=1e-7, atol=1e-14))
        if np.isfinite(stats.spearmanr(x, y).statistic):
            add_spearman(x, y, f'{kind} n={n}', tol=tl)
        lr = stats.linregress(x, y)
        tq = stats.t.ppf(0.975, n - 2)
        # exact rational sums (SciPy's linregress as a cross-check of slope, intercept and r2)
        X, Y = [Fraction(v) for v in x], [Fraction(v) for v in y]
        mx, my = sum(X) / n, sum(Y) / n
        sxx = sum((a - mx) ** 2 for a in X); sxy = sum((a - mx) * (b - my) for a, b in zip(X, Y)); syy = sum((b - my) ** 2 for b in Y)
        sl = sxy / sxx; ic = my - sl * mx; sse = syy - sl * sxy
        mp.mp.dps = 40
        s_ = mp.sqrt(mp.mpf(sse.numerator) / sse.denominator / (n - 2))
        seS = float(s_ / mp.sqrt(mp.mpf(sxx.numerator) / sxx.denominator))
        seI = float(s_ * mp.sqrt(mp.mpf(1) / n + mp.mpf((mx * mx / sxx).numerator) / (mx * mx / sxx).denominator))
        ex = {'slope': float(sl), 'intercept': float(ic), 'r2': lr.rvalue ** 2}
        if not line:
            ex.update({'seSlope': seS, 'seIntercept': seI, 'p': (2 * stats.t.sf(abs(float(sl) / seS), n - 2) if seS > 0 else 0.0),
                       'ciSlope.0': float(sl) - tq * seS, 'ciSlope.1': float(sl) + tq * seS, 'ciIntercept.0': float(ic) - tq * seI, 'ciIntercept.1': float(ic) + tq * seI})
        add('linreg', [x, y], ex, 'exact fractions (mpmath square roots), scipy.stats.t; r2 from scipy.stats.linregress', f'{kind} n={n}', tol=dict(rtol=1e-7, atol=1e-9) if kind != 'offset' else T_OFFSET, ptol=dict(rtol=1e-7, atol=1e-14))
# Spearman's exact p for small samples without ties (R's cor.test default below n = 10): every permutation of the
# ranks, two-sided as |rho*| >= |rho| (the null distribution is symmetric, so this equals R's doubled tail).
for n in [3, 4, 5, 6, 7, 8, 9]:
    for _ in range(3):
        x = fl(R.permutation(n) + R.uniform(0, 0.5, n))
        y = fl(np.array(x) * R.choice([-1, 1]) * R.uniform(0, 1) + R.normal(0, 1, n))
        rx, ry = stats.rankdata(x), stats.rankdata(y)
        if len(set(ry)) < n:
            continue
        rho, pex = exact_spearman_p(x, y)
        add('spearman', [x, y], {'rho': rho, 'p': pex}, 'exact: every permutation of the ranks (as R cor.test, n < 10)', f'exact n={n}', ptol=dict(rtol=1e-9, atol=1e-12))
add('spearman', [[1.0, 2.0, 3.0, 4.0], [2.0, 5.0, 7.0, 9.0]], {'rho': 1.0, 'p': 1 / 12}, 'exact: every permutation of the ranks (as R cor.test, n < 10)', 'job H example: perfect order, n = 4', ptol=dict(rtol=1e-9, atol=1e-12))
refuse('pearson', [[1.0, 2.0], [3.0, 4.0]], 'n = 2')
refuse('pearson', [[1.0, 2.0, 3.0], [3.0, 3.0, 3.0]], 'constant y')
refuse('spearman', [[1.0, 1.0, 1.0, 1.0], [1.0, 2.0, 3.0, 4.0]], 'constant x')
refuse('linreg', [[2.0, 2.0, 2.0], [1.0, 2.0, 3.0]], 'constant x')
refuse('linreg', [[1.0, 2.0], [1.0, 2.0]], 'n = 2')
# Spearman for 10 <= n <= 1290 without ties (R's Edgeworth range), the edges of each route, and ties; own generator
section('spearman routes')
for n in [10, 11, 12, 13, 15, 20, 21, 30, 50, 200, 1290, 1291]:
    for _ in range(3):
        x = fl(R.normal(0, 1, n))
        y = fl(np.array(x) * R.uniform(-1, 1) + R.normal(0, 1, n))
        add_spearman(x, y, f'route n={n}')
# strong order: the exact far tail (10 <= n <= 20) and the 0.001 bound where AS 89 breaks down (n >= 21)
for n in [10, 16, 20, 21, 25, 40]:
    x = fl(np.arange(n) + R.uniform(0, 0.5, n))
    y = list(x)
    i = int(R.integers(n - 1))
    y[i], y[i + 1] = y[i + 1], y[i]
    add_spearman(x, fl(y), f'strong n={n}')
for n in [4, 5, 6, 7, 8, 9, 10, 40]:
    x = fl(np.round(R.normal(0, 2, n)))
    y = fl(np.array(x) + np.round(R.normal(0, 2, n)))
    add_spearman(x, y, f'ties n={n}')

# ======================= multiple comparisons =======================
section('multiple comparisons')
for m in [1, 2, 3, 5, 10, 50]:
    for _ in range(4):
        p = fl(np.where(R.random(m) < 0.3, 10 ** R.uniform(-12, -1, m), R.random(m)))
        if R.random() < 0.3:
            p[-1] = p[0]
        add('holm', [p], {'value': multipletests(p, method='holm')[1]}, 'statsmodels multipletests holm', f'm={m}', tol=dict(rtol=1e-12, atol=1e-15))
        add('bonferroni', [p], {'value': multipletests(p, method='bonferroni')[1]}, 'statsmodels multipletests bonferroni', f'm={m}', tol=dict(rtol=1e-12, atol=1e-15))

# ======================= repeated measures =======================
section('repeated measures')
for _ in range(40):
    n, k = int(R.choice([2, 3, 4, 6, 10, 25, 80])), int(R.choice([2, 3, 4, 6]))
    kind = R.choice(['normal', 'integers', 'rounded'])
    base = R.normal(0, 3, (n, 1))
    m = base + R.normal(0, 1, (n, k)) + R.choice([0, 0.5, 2]) * np.arange(k)
    if kind == 'integers':
        m = np.round(m)
    elif kind == 'rounded':
        m = np.round(m, 1)
    m = [fl(r) for r in m]
    note = f'{kind} n={n} k={k}'
    df = pd.DataFrame([(i, j, m[i][j]) for i in range(n) for j in range(k)], columns=['s', 'c', 'y'])
    a = AnovaRM(df, 'y', 's', within=['c']).fit().anova_table
    F, d1, d2 = a['F Value'].iloc[0], a['Num DF'].iloc[0], a['Den DF'].iloc[0]
    if np.isfinite(F) and F < 1e12:
        M = np.array(m)
        Cm = np.linalg.qr(np.vstack([np.ones(k), np.eye(k)[:-1] - np.eye(k)[1:]]).T)[0][:, 1:]   # orthonormal contrasts
        Sg = Cm.T @ np.cov(M, rowvar=False) @ Cm
        eps = min(1.0, max(1 / (k - 1), np.trace(Sg) ** 2 / ((k - 1) * np.trace(Sg @ Sg))))
        add('rmAnova', [m], {'F': F, 'df1': d1, 'df2': d2, 'pUncorrected': a['Pr > F'].iloc[0], 'epsilon': eps, 'p': stats.f.sf(F, eps * d1, eps * d2)},
            'statsmodels AnovaRM; Greenhouse-Geisser epsilon from orthonormal contrasts (formula)', note, tol=dict(rtol=1e-8, atol=1e-12))
    if k >= 3:
        r = stats.friedmanchisquare(*[np.array(m)[:, j] for j in range(k)])
        if np.isfinite(r.statistic):
            add('friedman', [m], {'chi2': r.statistic, 'p': r.pvalue, 'df': k - 1}, 'scipy.stats.friedmanchisquare', note)
refuse('rmAnova', [[[1.0, 2.0]]], 'one individual')
refuse('rmAnova', [[[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]]], 'every individual changed by the same amount')
refuse('friedman', [[[2.0, 2.0, 2.0], [5.0, 5.0, 5.0]]], 'all tied within individuals')

# ======================= two-way ANOVA (Type III, sum-to-zero) =======================
section('two-way ANOVA (Type III, sum-to-zero)')
for _ in range(30):
    a_, b_ = int(R.choice([2, 2, 3, 4])), int(R.choice([2, 3, 3, 5]))
    sizes = R.integers(1, 9, (a_, b_)) if R.random() < 0.6 else np.full((a_, b_), int(R.integers(2, 6)))
    eff = R.normal(0, 1, (a_, b_)) * R.choice([0, 1, 3])
    cells = [[fl(np.round(eff[i, j] + R.normal(0, 1, sizes[i, j]), 3)) for j in range(b_)] for i in range(a_)]
    rows = [(i, j, v) for i in range(a_) for j in range(b_) for v in cells[i][j]]
    if len(rows) - a_ * b_ < 1:
        refuse('twoWayAnova', [cells], 'no replication')
        continue
    df = pd.DataFrame(rows, columns=['A', 'B', 'y'])
    t3 = sm.stats.anova_lm(smf.ols('y ~ C(A, Sum) * C(B, Sum)', df).fit(), typ=3)
    ex = {}
    for key, row in (('A', 'C(A, Sum)'), ('B', 'C(B, Sum)'), ('AB', 'C(A, Sum):C(B, Sum)')):
        ex.update({f'{key}.ss': t3.loc[row, 'sum_sq'], f'{key}.df': t3.loc[row, 'df'], f'{key}.F': t3.loc[row, 'F'], f'{key}.p': t3.loc[row, 'PR(>F)']})
    ex['residual.ss'] = t3.loc['Residual', 'sum_sq']
    add('twoWayAnova', [cells], ex, 'statsmodels ols C(A, Sum)*C(B, Sum), anova_lm typ=3', f'{a_}x{b_} sizes={sizes.flatten().tolist()}', tol=dict(rtol=1e-8, atol=1e-10), ptol=dict(rtol=1e-7, atol=1e-14))
refuse('twoWayAnova', [[[[1.0], [2.0]], [[3.0], [4.0]]]], 'one value per cell')
refuse('twoWayAnova', [[[[1.0, 2.0], []], [[3.0], [4.0]]]], 'empty cell')
refuse('twoWayAnova', [[[[1.0, 1.0], [2.0, 2.0]], [[3.0, 3.0], [4.0, 4.0]]]], 'no spread within cells')

# ======================= least squares =======================
section('least squares')
for _ in range(25):
    n, p = int(R.integers(3, 60)), int(R.integers(1, 6))
    if p >= n:
        continue
    X = np.column_stack([np.ones(n), R.normal(0, 1, (n, p - 1))]) if p > 1 else np.ones((n, 1))
    y = X @ R.normal(0, 2, p) + R.normal(0, 1, n)
    res = y - X @ np.linalg.lstsq(X, y, rcond=None)[0]
    add('residualSS', [[fl(r) for r in X], fl(y)], {'value': float(res @ res)}, 'numpy.linalg.lstsq', f'n={n} p={p}', tol=dict(rtol=1e-9, atol=1e-12))

# ======================= counts =======================
section('counts')
for _ in range(60):
    n = int(R.choice([1, 2, 5, 10, 40, 300, 5000]))
    k = int(R.integers(0, n + 1)) if R.random() < 0.8 else int(R.choice([0, n]))
    conf = float(R.choice([0.95, 0.9, 0.99]))
    lo, hi = proportion_confint(k, n, alpha=1 - conf, method='wilson')
    add('wilson', [k, n, {'conf': conf}], {'estimate': k / n, 'ci.0': lo, 'ci.1': hi}, 'statsmodels proportion_confint wilson', f'k={k} n={n}', tol=dict(rtol=1e-10, atol=1e-14))
    p0 = float(R.choice([0.5, 0.1, 0.25, 0.9, 0.013]))
    alt = ALTS[R.integers(3)]
    r = stats.binomtest(k, n, p0, alternative=alt)
    add('binomialTest', [k, n, p0, {'alternative': alt}], {'p': r.pvalue}, 'scipy.stats.binomtest', f'k={k} n={n} p0={p0} {alt}', ptol=dict(rtol=1e-9, atol=1e-300))
for _ in range(80):
    big = int(R.choice([3, 10, 40, 200, 2000]))
    t = [[int(R.integers(0, big)) for _ in range(2)] for _ in range(2)]
    if R.random() < 0.15:
        t[0][int(R.integers(2))] = 0
    a, b, c, d = t[0][0], t[0][1], t[1][0], t[1][1]
    if not (a + b) or not (c + d) or not (a + c) or not (b + d):
        refuse('fisherExact', [t], 'empty row or column')
        continue
    alt = ALTS[R.integers(3)]
    r = stats.fisher_exact(t, alternative=alt)
    orr = stats.contingency.odds_ratio(t, kind='conditional')
    ci = orr.confidence_interval(0.95, alternative=alt)
    lo2, hi2 = confint_proportions_2indep(a, a + b, c, c + d, method='newcomb', compare='diff', alpha=0.05)
    ex = {'p': r.pvalue, 'oddsRatio': orr.statistic, 'ci.0': ci.low, 'ci.1': ci.high}
    if alt == 'two-sided':
        ex.update({'diff': a / (a + b) - c / (c + d), 'diffCi.0': lo2, 'diffCi.1': hi2})
    add('fisherExact', [t, {'alternative': alt}], ex, 'scipy.stats.fisher_exact; scipy odds_ratio conditional; statsmodels newcomb', f'{t} {alt}', tol=dict(rtol=1e-6, atol=1e-10), ptol=dict(rtol=1e-9, atol=1e-300))
    add('mcnemar', [t], {'p': sm_mcnemar(np.array(t), exact=True).pvalue}, 'statsmodels mcnemar exact', f'{t}', ptol=dict(rtol=1e-9, atol=1e-300))
for _ in range(50):
    r_, c_ = int(R.integers(2, 6)), int(R.integers(2, 6))
    big = int(R.choice([4, 20, 100, 3000]))
    t = [[int(R.integers(0, big)) for _ in range(c_)] for _ in range(r_)]
    tt = np.array(t)
    if (tt.sum(0) == 0).any() or (tt.sum(1) == 0).any():
        refuse('chiSquare', [t], 'empty margin')
        continue
    r = stats.chi2_contingency(t, correction=False)
    add('chiSquare', [t], {'chi2': r.statistic, 'p': r.pvalue, 'df': r.dof, 'minExpected': r.expected_freq.min(),
                           'cramersV': stats.contingency.association(tt, method='cramer', correction=False)}, 'scipy.stats.chi2_contingency correction=False; association', f'{r_}x{c_}')
for _ in range(40):
    k = int(R.integers(2, 8))
    obs = [int(v) for v in R.integers(0, int(R.choice([5, 50, 1000])), k)]
    probs = fl(R.uniform(0.05, 1, k))
    if sum(obs) == 0:
        refuse('chiSquareGof', [obs, probs], 'no counts')
        continue
    e = np.array(probs) / sum(probs) * sum(obs)
    r = stats.chisquare(obs, e)
    add('chiSquareGof', [obs, probs], {'chi2': r.statistic, 'p': r.pvalue, 'df': k - 1}, 'scipy.stats.chisquare', f'k={k} N={sum(obs)}')
for _ in range(40):
    n, k = int(R.choice([2, 3, 8, 30, 200])), int(R.choice([2, 3, 5]))
    m = (R.random((n, k)) < R.uniform(0.1, 0.9, k)).astype(int)
    rows = m.sum(1)
    if not ((rows > 0) & (rows < k)).any():
        refuse('cochranQ', [m.tolist()], 'no individual varies')
        continue
    r = cochrans_q(m)
    add('cochranQ', [m.tolist()], {'Q': r.statistic, 'p': r.pvalue, 'df': k - 1}, 'statsmodels cochrans_q', f'n={n} k={k}')
for _ in range(40):
    k = int(R.choice([2, 3, 4, 6]))
    n = int(R.choice([5, 20, 100, 1000]))
    agree = R.uniform(0, 0.9)
    r1 = R.integers(0, k, n)
    r2 = np.where(R.random(n) < agree, r1, R.integers(0, k, n))
    t = np.zeros((k, k), int)
    for i, j in zip(r1, r2):
        t[i, j] += 1
    if (t.sum(0) > 0).sum() < 2 and (t.sum(1) > 0).sum() < 2:
        continue  # both raters in one category: kappa is 0 / 0 (Tally returns NaN with a reason; tests/stats-fixes.test.mjs)
    if (t.sum(0) > 0).sum() < 2 or (t.sum(1) > 0).sum() < 2:
        # one coder used a single category: kappa is 0 by construction and both SEs are exactly 0 (Fleiss, Cohen and
        # Everitt 1969), so z is 0 / 0. statsmodels returns rounding noise here (se ~1e-8; z NaN or 0 by arithmetic
        # order), so the reference is the analytic value: no test, no interval (QUESTIONS.md, 18 November 2026).
        for wt in ('none', 'linear'):
            add('cohenKappa', [t.tolist(), {'weights': wt}], {'kappa': 0.0, 'se': 0.0, 'se0': 0.0, 'z': float('nan'), 'p': float('nan'),
                                                              'ci.0': float('nan'), 'ci.1': float('nan')}, 'analytic (one coder, one category)', f'k={k} n={n} {wt} one coder one category', tol=dict(rtol=0, atol=0))
        continue
    for wt in ('none', 'linear'):
        r = cohens_kappa(t, wt=None if wt == 'none' else 'linear', return_results=True)
        add('cohenKappa', [t.tolist(), {'weights': wt}], {'kappa': r.kappa, 'se': r.std_kappa, 'se0': r.std_kappa0, 'z': r.z_value,
                                                          'p': r.pvalue_two_sided, 'ci.0': r.kappa_low, 'ci.1': r.kappa_upp}, f'statsmodels cohens_kappa wt={wt}', f'k={k} n={n} {wt}', tol=dict(rtol=1e-9, atol=1e-12))
refuse('wilson', [3, 2], 'k > n')
refuse('wilson', [0, 0], 'n = 0')
refuse('binomialTest', [1, 4, 1.0], 'p0 = 1')
refuse('fisherExact', [[[1, 2], [3]]], 'not 2 x 2')
refuse('fisherExact', [[[1.5, 2], [3, 4]]], 'not whole numbers')
refuse('chiSquare', [[[1, 2], [-1, 4]]], 'negative count')
refuse('cochranQ', [[[1, 1], [0, 0], [1, 1]]], 'no individual varies')

# ======================= agreement =======================
section('agreement')
for n in [3, 4, 10, 40, 300]:
    for _ in range(3):
        a = R.normal(50, 10, n)
        b = a + R.normal(R.uniform(-2, 2), R.uniform(0.1, 3), n) + R.choice([0, 0.05]) * a
        a, b = fl(np.round(a, 2)), fl(np.round(b, 2))
        d = np.array(b) - np.array(a)
        s, bias, z, tq = d.std(ddof=1), d.mean(), stats.norm.ppf(0.975), stats.t.ppf(0.975, n - 1)
        seL = s * math.sqrt(1 / n + z * z / (2 * (n - 1)))
        lr = stats.linregress((np.array(a) + np.array(b)) / 2, d)
        add('blandAltman', [a, b], {'bias': bias, 'sd': s, 'loa.0': bias - z * s, 'loa.1': bias + z * s, 'biasCi.0': bias - tq * s / math.sqrt(n),
                                    'biasCi.1': bias + tq * s / math.sqrt(n), 'loaCi.0.0': bias - z * s - tq * seL, 'loaCi.1.1': bias + z * s + tq * seL,
                                    'trend.slope': lr.slope, 'trend.p': lr.pvalue}, 'formula (Bland and Altman 1999) with numpy, scipy.stats.t, linregress', f'n={n}', tol=dict(rtol=1e-8, atol=1e-10))
refuse('blandAltman', [[1.0, 2.0], [1.0, 3.0]], 'n = 2')

# ======================= survival =======================
section('survival')


def surv_data(n, cens, ties):
    t = R.exponential(10, n)
    if ties:
        t = np.ceil(t)
    e = (R.random(n) > cens).astype(int)
    return fl(t), [int(v) for v in e]


for _ in range(30):
    n = int(R.choice([1, 2, 5, 12, 40, 200]))
    times, events = surv_data(n, R.choice([0, 0.2, 0.5]), R.random() < 0.5)
    if sum(events) == 0:
        continue
    sf = SurvfuncRight(np.array(times), np.array(events))
    ex = {}
    for i, (tt, sp, se, nr, ne) in enumerate(zip(sf.surv_times, sf.surv_prob, sf.surv_prob_se, sf.n_risk, sf.n_events)):
        ex[f'steps.{i}.t'], ex[f'steps.{i}.surv'], ex[f'steps.{i}.atRisk'], ex[f'steps.{i}.events'] = tt, sp, nr, ne
        if 0 < sp < 1 and nr > ne:
            ex[f'steps.{i}.se'] = se
            w = stats.norm.ppf(0.975) * (se / sp) / abs(math.log(sp))   # log-log interval, Kalbfleisch and Prentice
            ex[f'steps.{i}.ci.0'], ex[f'steps.{i}.ci.1'] = sp ** math.exp(w), sp ** math.exp(-w)
    if not np.any(np.abs(sf.surv_prob - 0.5) < 1e-9):
        below = np.where(sf.surv_prob < 0.5)[0]
        ex['median'] = sf.surv_times[below[0]] if len(below) else math.inf
    add('kaplanMeier', [times, events], ex, 'statsmodels SurvfuncRight (Greenwood); log-log interval by formula', f'n={n}', tol=dict(rtol=1e-10, atol=1e-12))
for _ in range(30):
    k = int(R.choice([2, 2, 3, 4]))
    gs, T, E, G = [], [], [], []
    for g in range(k):
        n = int(R.choice([2, 5, 15, 60]))
        t, e = surv_data(n, R.choice([0, 0.3]), R.random() < 0.5)
        t = fl(np.array(t) * R.choice([1, 1.5, 3]))
        gs.append({'times': t, 'events': e})
        T += t; E += e; G += [g] * n
    if sum(E) == 0:
        refuse('logRank', [gs], 'no events')
        continue
    chi2, p = survdiff(np.array(T), np.array(E), np.array(G))
    add('logRank', [gs], {'chi2': chi2, 'p': stats.chi2.sf(chi2, k - 1)}, 'statsmodels survdiff (log-rank); p by scipy chi2.sf', f'k={k}', tol=dict(rtol=1e-9, atol=1e-12))
refuse('kaplanMeier', [[1.0, -2.0], [1, 1]], 'negative time')
refuse('kaplanMeier', [[1.0, 2.0], [1, 2]], 'event marker 2')
refuse('logRank', [[{'times': [1.0, 2.0], 'events': [0, 0]}, {'times': [3.0], 'events': [0]}]], 'no events')

# ======================= four-parameter logistic =======================
section('four-parameter logistic')


def fourpl(x, b, t, l, h):
    return b + (t - b) / (1 + 10 ** ((l - x) * h))


tries = 0
while sum(1 for c in cases if c['fn'] == 'fourPL') < 25 and tries < 400:
    tries += 1
    levels = int(R.choice([6, 8, 10, 12]))
    reps = int(R.choice([1, 2, 3]))
    lx = np.linspace(-3, 3, levels)
    true = [R.uniform(-10, 10), R.uniform(50, 150), R.uniform(-1.5, 1.5), R.choice([-1, 1]) * R.uniform(0.6, 2.5)]
    x = np.repeat(lx, reps)
    y = fourpl(x, *true) + R.normal(0, R.uniform(0.5, 6), len(x))
    best = None
    for st in [true, [y.min(), y.max(), 0, 1], [y.max(), y.min(), 0, 1], [y.min(), y.max(), 0, -1]]:
        try:
            p, cov = optimize.curve_fit(fourpl, x, y, p0=st, maxfev=20000, xtol=1e-15, ftol=1e-15, gtol=1e-15)
        except Exception:
            continue
        sse = float(((y - fourpl(x, *p)) ** 2).sum())
        if best is None or sse < best[2]:
            best = (p, cov, sse)
    if best is None:
        continue
    p, cov, sse = best
    if p[0] > p[1]:
        p = [p[1], p[0], p[2], -p[3]]
        perm = [1, 0, 2, 3]
        cov = cov[np.ix_(perm, perm)]
    se = np.sqrt(np.diag(cov))
    df = len(x) - 4
    tq = stats.t.ppf(0.975, df)
    sst = float(((y - y.mean()) ** 2).sum())
    pe = stats.f.sf(((sst - sse) / 3) / (sse / df), 3, df)
    corr = cov[2, 3] / (se[2] * se[3])
    # only clearly identifiable fits (each refusal threshold missed by a wide margin), so the reference expects a result
    if not (pe < 1e-4 and lx.min() + 0.5 < p[2] < lx.max() - 0.5 and tq * se[2] < 0.5 and abs(corr) < 0.99 and abs(p[3]) < 8):
        continue
    conc = fl(10 ** x)
    add('fourPL', [conc, fl(y)], {'bottom': p[0], 'top': p[1], 'logEC50': p[2], 'hill': p[3], 'sse': sse, 'se.bottom': se[0], 'se.top': se[1],
                                  'se.logEC50': se[2], 'se.hill': se[3], 'ciLogEC50.0': p[2] - tq * se[2], 'ciLogEC50.1': p[2] + tq * se[2]},
        'scipy.optimize.curve_fit (best of 4 starts, tolerances 1e-15)', f'levels={levels} reps={reps}', tol=dict(rtol=1e-5, atol=1e-5 * abs(p[1] - p[0])), sseAtMost=sse)
# Fault F1, kept as a fixed case (found by the random draw of 11 November 2026): one concentration on the slope
F1_ARGS = [[0.001,0.001,0.015848931924611134,0.015848931924611134,0.25118864315095796,0.25118864315095796,3.981071705534969,3.981071705534969,63.0957344480193,63.0957344480193,1000,1000],[82.68042213827948,83.68062824628137,83.66744841664888,83.33438804349997,83.68396306240273,84.73903234148,43.8889705567901,42.515318999310566,-3.1898672289726737,-3.374634272666221,-3.7518250801391417,-5.372405957291807]]
x1, y1 = np.log10(F1_ARGS[0]), np.array(F1_ARGS[1])
best = None
for st in [[-4, 83.7, 0.63, -2], [y1.min(), y1.max(), 0, 1], [y1.max(), y1.min(), 0, 1], [y1.min(), y1.max(), 0, -1], [-4, 84, 0.6, -6]]:
    pp, cov = optimize.curve_fit(fourpl, x1, y1, p0=st, maxfev=20000, xtol=1e-15, ftol=1e-15, gtol=1e-15)
    sse1 = float(((y1 - fourpl(x1, *pp)) ** 2).sum())
    if best is None or sse1 < best[2]:
        best = (pp, cov, sse1)
pp, cov, sse1 = best
if pp[0] > pp[1]:
    pp = [pp[1], pp[0], pp[2], -pp[3]]
add('fourPL', F1_ARGS, {'logEC50': pp[2], 'hill': pp[3], 'sse': sse1}, 'scipy.optimize.curve_fit (best of 5 starts)', 'fault F1 fixed case', tol=dict(rtol=1e-5, atol=1e-6), knownFault='F1')
refuse('fourPL', [[1.0, 2.0, 3.0, 4.0], [1.0, 2.0, 3.0, 4.0]], 'fewer than 5 concentrations')
refuse('fourPL', [[1.0, 10.0, 100.0, 1000.0, 1e4, 1e5], [5.0, 5.0, 5.0, 5.0, 5.0, 5.0]], 'no effect (flat)')

# ======================= smoothing =======================
section('smoothing')
for n in [2, 5, 30, 500]:
    x, kind = sample(n, R.choice(['normal', 'skewed', 'rounded']))
    a = np.array(x)
    s = a.std(ddof=1)
    iqr = np.percentile(a, 75) - np.percentile(a, 25)
    spread = min(s, iqr / 1.34) or s
    bw = 0.9 * spread * n ** -0.2
    at = fl(np.linspace(a.min() - 1, a.max() + 1, 15))
    kd = stats.gaussian_kde(a, bw_method=bw / s)
    add('kde', [x, at, bw], {'value': kd(at)}, 'scipy.stats.gaussian_kde with the same bandwidth', f'{kind} n={n}', tol=dict(rtol=1e-9, atol=1e-15))
    add('bandwidth', [x], {'value': bw}, "formula (Silverman's rule, 0.9 min(sd, IQR/1.34) n^-1/5) with numpy", f'{kind} n={n}', tol=dict(rtol=1e-12, atol=1e-15))

out = {'about': 'Seeded random reference cases for Tally statistics (tests/random/make_refs_random.py). Do not edit by hand.',
       'seed': SEED, 'versions': {'python': sys.version.split()[0], 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'numpy': np.__version__, 'pandas': pd.__version__},
       'cases': cases}
with open(OUT, 'w') as f:
    json.dump(out, f, allow_nan=False, separators=(',', ':'))
by = {}
for c in cases:
    by[c['fn']] = by.get(c['fn'], 0) + 1
print(len(cases), 'cases;', sum(1 for c in cases if c.get('refuse')), 'refusals')
print(by)
