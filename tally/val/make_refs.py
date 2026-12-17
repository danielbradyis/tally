"""Reference values for Tally's statistics engine (tally/source/web/stats.js).

Writes tests/refs.json: each case names an engine function, its arguments and the values SciPy (and, where
R's method is the one Tally follows, R) gives for them. tests/stats.test.mjs runs every case through the
engine. The file is committed, so the tests run without this environment.

Validation only: SciPy, NumPy and R check Tally and are never bundled with it (docs/DECISIONS.md,
2026-10-18, "Validation tools may be installed; they are not dependencies").
Run from tally/:  val/.venv/Scripts/python.exe -I val/make_refs.py
MIT License, Copyright (c) 2026 Daniel Brady.
"""
import itertools
import json
import math
import pathlib
import os
import subprocess
import sys

import numpy as np
import scipy
from scipy import special, stats

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / 'tests' / 'refs.json'
RSCRIPT = pathlib.Path(os.environ.get('RSCRIPT') or 'C:/Program Files/R/R-4.5.1/bin/Rscript.exe')

cases = []


def f(v):
    """A float for JSON (infinities as strings)."""
    v = float(v)
    if math.isinf(v):
        return 'Infinity' if v > 0 else '-Infinity'
    if math.isnan(v):
        raise ValueError('NaN reference')
    return v


def add(fn, args, expect, tol=None, source='SciPy ' + scipy.__version__, note=''):
    c = {'fn': fn, 'args': args, 'expect': {k: f(v) for k, v in expect.items()}, 'source': source}
    if tol:
        c['tol'] = tol
    if note:
        c['note'] = note
    cases.append(c)


def lst(a):
    return [float(v) for v in a]


# ---------- data ----------
rows = [l.split(',') for l in (ROOT / 'source/web/examples/silkworm.csv').read_text().strip().splitlines()[1:]]


def silk(sex, diet, day):
    return [float(r[4]) for r in rows if r[1] == sex and r[2] == diet and r[3] == str(day)]


rng = np.random.default_rng(20261023)
D = {
    'mc12': silk('Male', 'Control', 12), 'mx12': silk('Male', 'Compound X', 12),
    'fc12': silk('Female', 'Control', 12), 'fx12': silk('Female', 'Compound X', 12),
    'mc6': silk('Male', 'Control', 6), 'mx6': silk('Male', 'Compound X', 6),
    'fc6': silk('Female', 'Control', 6), 'fx6': silk('Female', 'Compound X', 6),
    'mc3': silk('Male', 'Control', 3),
    'norm20': lst(np.round(rng.normal(10, 2, 20), 6)), 'norm25': lst(np.round(rng.normal(11, 3, 25), 6)),
    'logn15': lst(np.round(rng.lognormal(0, 1, 15), 6)), 'logn12': lst(np.round(rng.lognormal(0.4, 1, 12), 6)),
    'big1': lst(np.round(rng.normal(0, 1, 400), 6)), 'big2': lst(np.round(rng.normal(0.1, 1.5, 300), 6)),
}

# ---------- special functions ----------
for x in [1e-8, 0.1, 0.5, 1, 1.5, 2, 2.5, 3.7, 9.99, 10, 25.3, 100, 1e4, 1e6]:
    add('lnGamma', [x], {'value': special.gammaln(x)}, {'rtol': 1e-13, 'atol': 1e-14})
for a, b, x in [(0.5, 0.5, 0.3), (2, 3, 0.4), (10, 0.5, 0.99), (0.5, 10, 0.01), (50, 60, 0.45), (2.94, 0.5, 0.62), (1, 1, 0.7), (300, 2, 0.999)]:
    add('ibeta', [a, b, x], {'value': special.betainc(a, b, x)}, {'rtol': 1e-12, 'atol': 1e-15})
for a, x in [(0.5, 0.1), (0.5, 3), (1, 2), (2.5, 1), (10, 15), (30, 20), (100, 120)]:
    add('gammaQ', [a, x], {'value': special.gammaincc(a, x)}, {'rtol': 1e-12, 'atol': 1e-15})
for z in [-38, -20, -8, -5, -2, -1, -0.3, 0, 0.3, 1, 1.96, 3, 6, 10, 20, 37]:
    add('normSf', [z], {'value': stats.norm.sf(z)}, {'rtol': 1e-13, 'atol': 1e-300})
for p in [1e-300, 1e-100, 1e-20, 1e-10, 1e-5, 0.001, 0.025, 0.1, 0.3, 0.5, 0.7, 0.975, 0.999999]:
    add('normInv', [p], {'value': stats.norm.ppf(p)}, {'rtol': 1e-13, 'atol': 1e-14})
for df in [1, 2, 2.5, 5.8823529412, 10, 30, 1000]:
    for t in [-50, -3, -1, 0, 0.5, 2, 10, 100]:
        add('tSf', [t, df], {'value': stats.t.sf(t, df)}, {'rtol': 1e-11, 'atol': 1e-300})
    for p in [0.0005, 0.025, 0.2, 0.975, 0.9999]:
        add('tInv', [p, df], {'value': stats.t.ppf(p, df)}, {'rtol': 1e-10, 'atol': 1e-12})
for F, d1, d2 in [(0.5, 3, 20), (2.7, 3, 20), (40, 1, 5), (1.1, 10, 1000), (0.01, 2, 2), (7.3, 3, 9.4)]:
    add('fSf', [F, d1, d2], {'value': stats.f.sf(F, d1, d2)}, {'rtol': 1e-11, 'atol': 1e-300})
for x, k in [(0.1, 1), (3.84, 1), (10, 3), (50, 3), (5, 10), (200, 100)]:
    add('chi2Sf', [x, k], {'value': stats.chi2.sf(x, k)}, {'rtol': 1e-11, 'atol': 1e-300})

# ---------- descriptive statistics ----------
for name in ['mc12', 'mx6', 'norm20', 'logn15', 'big1', 'mc3']:
    x = np.array(D[name])
    n = len(x)
    sem = x.std(ddof=1) / math.sqrt(n)
    tc = stats.t.ppf(0.975, n - 1)
    add('describe', [D[name]], {
        'n': n, 'mean': x.mean(), 'variance': x.var(ddof=1), 'sd': x.std(ddof=1), 'sem': sem,
        'median': np.median(x), 'q1': np.quantile(x, 0.25), 'q3': np.quantile(x, 0.75),
        'skewness': stats.skew(x, bias=False), 'kurtosis': stats.kurtosis(x, bias=False),
        'ci.0': x.mean() - tc * sem, 'ci.1': x.mean() + tc * sem,
    }, note=name)

# ---------- t tests ----------
pairs = [([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]), (D['mc12'], D['mx12']), (D['norm20'], D['norm25']), (D['logn15'], D['logn12']), (D['big1'], D['big2'])]
for x, y in pairs:
    for alt in ['two-sided', 'less', 'greater']:
        r = stats.ttest_ind(x, y, equal_var=False, alternative=alt)
        ci = r.confidence_interval(0.95)
        e = {'t': r.statistic, 'df': r.df, 'p': r.pvalue}
        if alt == 'two-sided':
            e.update({'ci.0': ci.low, 'ci.1': ci.high})
        add('welch', [x, y, {'alternative': alt}], e)
        r = stats.ttest_ind(x, y, equal_var=True, alternative=alt)
        add('studentT', [x, y, {'alternative': alt}], {'t': r.statistic, 'df': r.df, 'p': r.pvalue})
xb = lst(np.round(rng.normal(20, 4, 15), 4))
xa = lst(np.round(np.array(xb) + rng.normal(0.8, 1.2, 15), 4))
for x, y in [(xa, xb), (D['mx12'], D['mc12'])]:
    r = stats.ttest_rel(x, y)
    ci = r.confidence_interval(0.95)
    add('pairedT', [x, y], {'t': r.statistic, 'df': r.df, 'p': r.pvalue, 'ci.0': ci.low, 'ci.1': ci.high})
r = stats.ttest_1samp(D['norm20'], 9.5)
add('oneSampleT', [D['norm20'], {'mu': 9.5}], {'t': r.statistic, 'p': r.pvalue})

# ---------- Mann-Whitney ----------
def mw(x, y, method, alt='two-sided', **kw):
    r = stats.mannwhitneyu(x, y, method=method, alternative=alt, **kw)
    return {'U1': r.statistic, 'p': r.pvalue}


add('mannWhitney', [[1, 2, 3], [4, 5, 6]], mw([1, 2, 3], [4, 5, 6], 'exact'), note='report: exact p = 0.1')
add('mannWhitney', [[1, 2], [3, 4]], mw([1, 2], [3, 4], 'exact'), note='report: exact p = 1/3 (statrs exact-tail defect)')
add('mannWhitney', [[1, 2], [3, 4, 5]], mw([1, 2], [3, 4, 5], 'exact'))
add('mannWhitney', [[3, 4, 5], [1, 2]], mw([3, 4, 5], [1, 2], 'exact'), note='order reversed')
nt1, nt2 = lst(np.round(rng.normal(0, 1, 8), 6)), lst(np.round(rng.normal(0.8, 1, 11), 6))
for alt in ['two-sided', 'less', 'greater']:
    add('mannWhitney', [nt1, nt2, {'alternative': alt}], mw(nt1, nt2, 'exact', alt))
    add('mannWhitney', [D['norm20'], D['norm25'], {'alternative': alt}], mw(D['norm20'], D['norm25'], 'asymptotic', alt, use_continuity=True))
add('mannWhitney', [[1, 2, 2], [2, 3, 4], {'method': 'asymptotic'}], mw([1, 2, 2], [2, 3, 4], 'asymptotic', use_continuity=True), note='report: U1 = 1, p = 0.1641597285')
add('mannWhitney', [D['mc12'], D['mx12']], mw(D['mc12'], D['mx12'], 'exact'))
tA, tB = lst(rng.integers(1, 11, 30)), lst(rng.integers(2, 12, 35))
add('mannWhitney', [tA, tB], mw(tA, tB, 'asymptotic', use_continuity=True), note='ties, large: asymptotic')


def perm_mwu(x, y, alt='two-sided'):
    """Every relabelling; two-sided is twice the smaller one-sided P, capped at 1 (R wilcox.test 4.5 on, SciPy permutation_test)."""
    pooled = np.array(x + y, float)
    r2 = np.round(2 * stats.rankdata(pooled)).astype(np.int64)
    n1, N = len(x), len(pooled)
    E = n1 * (N + 1)
    d_obs = int(r2[:n1].sum()) - E
    le = ge = tot = 0
    for c in itertools.combinations(range(N), n1):
        d = int(r2[list(c)].sum()) - E
        tot += 1
        le += d <= d_obs
        ge += d >= d_obs
    u1 = stats.mannwhitneyu(x, y).statistic
    p = le / tot if alt == 'less' else ge / tot if alt == 'greater' else min(1.0, 2 * min(le, ge) / tot)
    return {'U1': u1, 'p': p}


pA, pB = lst(rng.integers(1, 7, 9)), lst(rng.integers(2, 8, 9))
for alt in ['two-sided', 'less', 'greater']:
    add('mannWhitney', [pA, pB, {'alternative': alt}], perm_mwu(pA, pB, alt), source='Python enumeration', note='ties: every relabelling')
mA, mB = lst(rng.integers(1, 6, 9)), lst(rng.integers(2, 7, 15))
ex = perm_mwu(mA, mB)
cases.append({'fn': 'mannWhitney', 'args': [mA, mB], 'source': 'Python enumeration', 'montecarlo': True, 'expect': {'p': ex['p'], 'U1': float(ex['U1'])},
              'note': 'ties, 1.3 million relabellings: Monte Carlo must land within 4 standard errors of the exact value'})

# ---------- Wilcoxon signed-rank ----------
d10 = lst(np.round(rng.normal(0.5, 1, 10), 6))
d30 = lst(np.round(rng.normal(0.3, 1, 30), 6))
for d in [d10, d30]:
    for alt in ['two-sided', 'less', 'greater']:
        r = stats.wilcoxon(d, method='exact', alternative=alt)
        add('wilcoxon', [d, None, {'alternative': alt}], {'p': r.pvalue})
d60 = lst(np.round(rng.normal(0.2, 1, 60), 1))
r = stats.wilcoxon(d60, method='approx', correction=True, zero_method='wilcox')
add('wilcoxon', [d60], {'p': r.pvalue, 'z': abs(r.zstatistic)}, note='ties and zeros, large: asymptotic')


def perm_wsr(d, alt='two-sided'):
    d = np.array([v for v in d if v != 0], float)
    r2 = np.round(2 * stats.rankdata(np.abs(d))).astype(np.int64)
    alln = int(r2.sum())
    obs = 2 * int(r2[d > 0].sum()) - alln
    hits = 0
    for signs in itertools.product([0, 1], repeat=len(d)):
        s = int(sum(r for r, g in zip(r2, signs) if g))
        dd = 2 * s - alln
        if (alt == 'less' and dd <= obs) or (alt == 'greater' and dd >= obs) or (alt == 'two-sided' and abs(dd) >= abs(obs)):
            hits += 1
    return {'p': hits / 2 ** len(d), 'Wplus': float(np.sum(stats.rankdata(np.abs(d))[d > 0]))}


d12 = lst(np.round(rng.normal(0.4, 1, 13), 1))
for alt in ['two-sided', 'greater']:
    add('wilcoxon', [d12, None, {'alternative': alt}], perm_wsr(d12, alt), source='Python enumeration', note='ties and zeros: every sign flip')
add('wilcoxon', [xa, xb], {'p': stats.wilcoxon(np.array(xa) - np.array(xb), method='exact').pvalue}, note='paired x, y')

# ---------- more than two groups ----------
G4 = [D['mc12'], D['mx12'], D['fc12'], D['fx12']]
G3 = [lst(np.round(rng.normal(5, 1, n), 5)) for n in (7, 12, 9)]
G3[2] = lst(np.array(G3[2]) + 1.1)
GT = [lst(rng.integers(1, 6, n)) for n in (8, 10, 7)]
for G in [G4, G3]:
    r = stats.f_oneway(*G)
    add('anova', [G], {'F': r.statistic, 'p': r.pvalue})
    r = stats.kruskal(*G)
    add('kruskal', [G], {'H': r.statistic, 'p': r.pvalue})
    r = stats.levene(*G, center='median')
    add('brownForsythe', [G], {'F': r.statistic, 'p': r.pvalue})
r = stats.kruskal(*GT)
add('kruskal', [GT], {'H': r.statistic, 'p': r.pvalue}, note='ties')
G6 = [D['mc6'], D['mx6'], D['fc6'], D['fx6']]
r = stats.levene(*G6, center='median')
add('brownForsythe', [G6], {'F': r.statistic, 'p': r.pvalue}, note='report: Day 6, four cells, p = 0.4198')
try:
    for G in [G4, G3]:
        r = stats.f_oneway(*G, equal_var=False)
        add('welchAnova', [G], {'F': r.statistic, 'p': r.pvalue})
except TypeError:
    pass

# ---------- Shapiro-Wilk (SciPy: low-accuracy normal functions inside, so a looser tolerance) ----------
SWD = {'mx6': D['mx6'], 'mc12': D['mc12'], 'n3': [1.0, 2.0, 4.0], 'n4': [2.1, 3.3, 3.4, 7.9], 'n5': [5.0, 5.5, 6.1, 6.2, 9.7],
       'n7': lst(np.round(rng.normal(0, 1, 7), 5)), 'n11': lst(np.round(rng.lognormal(0, 1, 11), 5)), 'n12': lst(np.round(rng.normal(0, 1, 12), 5)),
       'n20': D['norm20'], 'n50': lst(np.round(rng.uniform(0, 1, 50), 6)), 'n100': lst(np.round(rng.lognormal(0, 0.5, 100), 6)),
       'n500': lst(np.round(rng.normal(0, 1, 500), 6)), 'n2000': lst(np.round(rng.standard_t(5, 2000), 6)), 'n5000': lst(np.round(rng.normal(3, 1, 5000), 6))}
for name, x in SWD.items():
    r = stats.shapiro(x)
    add('shapiroWilk', [x], {'W': r.statistic, 'p': r.pvalue}, {'rtol': 2e-5, 'atol': 1e-12}, note=name)

# ---------- relationships ----------
cx = lst(np.round(rng.normal(10, 2, 30), 5))
cy = lst(np.round(0.6 * np.array(cx) + rng.normal(0, 1.5, 30), 5))
r = stats.pearsonr(cx, cy)
ci = r.confidence_interval(0.95)
add('pearson', [cx, cy], {'r': r.statistic, 'p': r.pvalue, 'ci.0': ci.low, 'ci.1': ci.high})
# Spearman (no ties, n = 30): R's cor.test, whose p for 10 <= n <= 1290 is AS 89's Edgeworth series (R section below)
r = stats.linregress(cx, cy)
add('linreg', [cx, cy], {'slope': r.slope, 'intercept': r.intercept, 'seSlope': r.stderr, 'seIntercept': r.intercept_stderr, 'p': r.pvalue, 'r2': r.rvalue ** 2})

# ---------- R: Shapiro-Wilk as Tally computes it, Welch's ANOVA, exact rank tests, Holm ----------
def rvec(x):
    return 'c(' + ','.join(repr(float(v)) for v in x) + ')'


rcases = []
lines = ['options(digits = 17)', 'out <- function(k, v) cat(k, sprintf("%.17g", v), "\\n", sep = "\\t")']
for i, (name, x) in enumerate(SWD.items()):
    lines.append(f's <- shapiro.test({rvec(x)}); out("sw{i}.W", s$statistic); out("sw{i}.p", s$p.value)')
    rcases.append(('shapiroWilk', [x], f'sw{i}', ['W', 'p'], {'rtol': 1e-9, 'atol': 1e-14}, name))
for i, G in enumerate([G4, G3]):
    lines.append(f'v <- list({",".join(rvec(g) for g in G)}); y <- unlist(v); g <- factor(rep(seq_along(v), lengths(v)))')
    lines.append(f'o <- oneway.test(y ~ g, var.equal = FALSE); out("wa{i}.F", o$statistic); out("wa{i}.p", o$p.value); out("wa{i}.df2", o$parameter[2])')
    rcases.append(('welchAnova', [G], f'wa{i}', ['F', 'p', 'df2'], None, ''))
lines.append(f'w <- wilcox.test({rvec(nt1)}, {rvec(nt2)}, exact = TRUE); out("mw.p", w$p.value)')
rcases.append(('mannWhitney', [nt1, nt2], 'mw', ['p'], None, 'exact, no ties'))
lines.append(f'w <- wilcox.test({rvec(d10)}, exact = TRUE); out("sr.p", w$p.value)')
rcases.append(('wilcoxon', [d10], 'sr', ['p'], None, 'exact, no ties'))
hp = [0.01, 0.04, 0.03, 0.005, 0.2]
lines.append(f'h <- p.adjust({rvec(hp)}, "holm"); for (i in seq_along(h)) out(paste0("holm.", i - 1), h[i])')
rcases.append(('holm', [hp], 'holm', [str(i) for i in range(5)], None, ''))
lines.append(f's <- cor.test({rvec(cx)}, {rvec(cy)}, method = "spearman"); out("sp.rho", s$estimate); out("sp.p", s$p.value)')
rcases.append(('spearman', [cx, cy], 'sp', ['rho', 'p'], None, 'no ties, n = 30 (AS 89 Edgeworth series; below 0.001, so the bound)'))
lines.append('cat("R", R.version$major, R.version$minor, "\\n", sep = "\\t")')
rver = 'R (not run)'
if RSCRIPT.exists():
    script = HERE / 'r_cases.R'
    script.write_text('\n'.join(lines) + '\n')
    res = subprocess.run([str(RSCRIPT), '--vanilla', str(script)], capture_output=True, text=True, check=True)
    vals = {}
    for line in res.stdout.splitlines():
        parts = line.strip().split('\t')
        if parts[0] == 'R':
            rver = f'R {parts[1]}.{parts[2]}'
        elif len(parts) == 2:
            vals[parts[0]] = float(parts[1])
    script.unlink()
    for fn, args, key, fields, tol, note in rcases:
        exp = {fld: vals[f'{key}.{fld}'] for fld in fields}
        if fn == 'holm':
            exp = {'value.' + k: v for k, v in exp.items()}
        if fn == 'spearman' and exp['p'] < 0.001:
            exp['p'] = 0.001   # Tally reports the bound 0.001 (pBound '<') where AS 89 is below 0.001 (job O)
        add(fn, args, exp, tol, source=rver, note=note)
else:
    print('R not found: R cases skipped', file=sys.stderr)

OUT.write_text(json.dumps({
    'made_by': 'tally/val/make_refs.py',
    'versions': {'scipy': scipy.__version__, 'numpy': np.__version__, 'python': sys.version.split()[0], 'r': rver},
    'cases': cases,
}, indent=1))
print(f'{len(cases)} cases written to {OUT.relative_to(ROOT)} ({rver}, SciPy {scipy.__version__})')
