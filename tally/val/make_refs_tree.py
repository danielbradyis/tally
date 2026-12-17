"""Reference values for the tests the decision tree added to Tally's engine (tally/docs/decision-tree.md).

Writes tests/refs-tree.json in the same form as refs.json (each case: an engine function, its arguments and
the values SciPy or R gives). A separate file, so the 273 original cases in refs.json keep the R version they
were made with. tests/stats.test.mjs runs both files.

Validation only: SciPy, NumPy and R are never bundled with Tally.
Run from tally/:  val/.venv/bin/python -I val/make_refs_tree.py   (Windows: val/.venv/Scripts/python.exe)
MIT License, Copyright (c) 2026 Daniel Brady.
"""
import json
import math
import pathlib
import shutil
import subprocess
import sys

import numpy as np
import scipy
from scipy import stats

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = ROOT / 'tests' / 'refs-tree.json'
RSCRIPT = shutil.which('Rscript') or 'C:/Program Files/R/R-4.5.1/bin/Rscript.exe'
SCIPY = 'SciPy ' + scipy.__version__

cases = []


def f(v):
    v = float(v)
    if math.isinf(v):
        return 'Infinity' if v > 0 else '-Infinity'
    if math.isnan(v):
        raise ValueError('NaN reference')
    return v


def add(fn, args, expect, tol=None, source=SCIPY, note=''):
    c = {'fn': fn, 'args': args, 'expect': {k: f(v) for k, v in expect.items()}, 'source': source}
    if tol:
        c['tol'] = tol
    if note:
        c['note'] = note
    cases.append(c)


def lst(a):
    return [float(v) for v in a]


rng = np.random.default_rng(20261028)


def rv(x):
    return 'c(' + ','.join(repr(float(v)) for v in x) + ')'


def rm(t):
    """An R matrix, row by row."""
    return f'matrix({rv([v for r in t for v in r])}, nrow = {len(t)}, byrow = TRUE)'
R = []   # (fn, args, R code giving a numeric vector, the fields it fills, tolerance, note)
RALT = {'two-sided': 'two.sided', 'less': 'less', 'greater': 'greater'}

# ---------- batch 1: one-sample Wilcoxon signed-rank against a value ----------
# Differences are rounded before ranking, as Tally does, so 1.3 - 1.1 and 1.1 - 0.9 tie as they should.
def wsr1(x, mu, alt='two-sided', method='auto'):
    d = np.round(np.array(x) - mu, 9)
    return stats.wilcoxon(d, alternative=alt, method=method)


w12 = lst(np.round(rng.normal(1.4, 0.5, 12), 3))
for alt in ['two-sided', 'less', 'greater']:
    r = wsr1(w12, 1.1, alt, 'exact')
    add('wilcoxon', [w12, None, {'mu': 1.1, 'alternative': alt}], {'p': r.pvalue}, note='one sample against 1.1, exact')
    R.append(('wilcoxon', [w12, None, {'mu': 1.1, 'alternative': alt}], f'wilcox.test(round({rv(w12)} - 1.1, 9), alternative = "{RALT[alt]}", exact = TRUE)$p.value', ['p'], None, 'one sample against 1.1, exact'))
dust = [0.9, 1.3, 1.5, 0.7, 1.6, 2.0, 1.25, 0.95]
dd = np.round(np.array(dust) - 1.1, 9)
r = stats.wilcoxon(dd, method=stats.PermutationMethod(n_resamples=np.inf))
add('wilcoxon', [dust, None, {'mu': 1.1}], {'p': r.pvalue, 'Wplus': float(np.sum(stats.rankdata(np.abs(dd))[dd > 0]))},
    source=SCIPY + ' (every sign flip, on rounded differences)', note='0.9 and 1.3 are both 0.2 from 1.1: a tie, not two values')
w40 = lst(np.round(rng.normal(102, 8, 40), 1))
r = stats.wilcoxon(np.round(np.array(w40) - 100, 9), method='approx', correction=True)
add('wilcoxon', [w40, None, {'mu': 100}], {'p': r.pvalue}, note='n = 40 with ties against 100: normal approximation with tie and continuity corrections')
lw = lst(np.round(rng.lognormal(0.2, 0.4, 14), 4))
r = stats.ttest_1samp(np.log(lw), math.log(1.0))
add('oneSampleT', [lst(np.log(lw)), {'mu': 0}], {'t': r.statistic, 'p': r.pvalue, 'ci.0': r.confidence_interval().low, 'ci.1': r.confidence_interval().high}, note='fold changes on logs against 1')
lx = [1.8, 2.6, 2.2, 3.1, 1.5, 2.9, 2.4]
r = stats.ttest_1samp(np.log(lx), math.log(2))
add('oneSampleT', [lst(np.log(lx)), {'mu': math.log(2)}], {'t': r.statistic, 'p': r.pvalue, 'ci.0': r.confidence_interval().low - math.log(2), 'ci.1': r.confidence_interval().high - math.log(2)}, note='values on logs against 2 (the wizard exponentiates diff and ci)')

# ---------- batch 2: proportions and counts ----------
from statsmodels.stats.contingency_tables import cochrans_q, mcnemar
from statsmodels.stats.proportion import confint_proportions_2indep, proportion_confint

SM = 'statsmodels ' + __import__('statsmodels').__version__
for k, n in [(0, 10), (1, 10), (5, 10), (17, 40), (40, 40), (3, 250)]:
    lo, hi = proportion_confint(k, n, method='wilson')
    add('wilson', [k, n], {'estimate': k / n, 'ci.0': lo, 'ci.1': hi}, source=SM)
    if 0 < k:
        R.append(('wilson', [k, n], f'prop.test({k}, {n}, correct = FALSE)$conf.int', ['ci.0', 'ci.1'], None, 'Wilson score interval'))

add('fisherExact', [[[65000, 65000], [65000, 65000]]], {'p': stats.fisher_exact([[65000, 65000], [65000, 65000]]).pvalue}, note='large counts: no stack overflow')
FT = [[[3, 1], [1, 3]], [[12, 5], [3, 15]], [[0, 10], [6, 4]], [[20, 30], [25, 25]], [[1, 9], [11, 3]], [[7, 0], [0, 7]], [[2, 7], [8, 2]], [[45, 55], [30, 70]]]
for t in FT:
    for alt in ['two-sided', 'less', 'greater']:
        e = {'p': stats.fisher_exact(t, alternative=alt).pvalue}
        if alt == 'two-sided':
            orr = stats.contingency.odds_ratio(t, kind='conditional')
            ci = orr.confidence_interval(0.95)
            e.update({'oddsRatio': orr.statistic, 'ci.0': ci.low, 'ci.1': ci.high})
            (a, b), (c, d) = t
            lo, hi = confint_proportions_2indep(a, a + b, c, c + d, method='newcomb', compare='diff')
            e.update({'diff': a / (a + b) - c / (c + d), 'diffCi.0': lo, 'diffCi.1': hi})
        add('fisherExact', [t, {'alternative': alt}], e, {'rtol': 1e-9, 'atol': 1e-12}, source=SCIPY + ' and ' + SM if alt == 'two-sided' else SCIPY, note=str(t))
        R.append(('fisherExact', [t, {'alternative': alt}], f'with(fisher.test({rm(t)}, alternative = "{RALT[alt]}"), p.value)',
                  ['p'], {'rtol': 1e-9, 'atol': 1e-12}, str(t)))
        if alt == 'two-sided':
            # R's uniroot stops at about 1e-4 on its own scale, which becomes up to about 1% after inversion; SciPy checks the interval tightly above
            R.append(('fisherExact', [t], f'with(fisher.test({rm(t)}), c(estimate, conf.int))', ['oddsRatio', 'ci.0', 'ci.1'], {'rtol': 2e-2, 'atol': 1e-9}, str(t) + ', odds ratio and interval (R solves loosely)'))

CT = [[[12, 5, 9], [3, 15, 8]], [[20, 15, 10], [10, 20, 15], [5, 10, 30]], [[30, 10], [20, 20], [10, 30], [25, 15]], [[3, 1, 0], [1, 4, 6]]]
for t in CT:
    r = stats.chi2_contingency(t, correction=False)
    add('chiSquare', [t], {'chi2': r.statistic, 'df': r.dof, 'p': r.pvalue, 'minExpected': r.expected_freq.min(), 'cramersV': stats.contingency.association(np.array(t), method='cramer')})
    R.append(('chiSquare', [t], f'suppressWarnings(with(chisq.test({rm(t)}, correct = FALSE), c(statistic, parameter, p.value)))', ['chi2', 'df', 'p'], None, str(t)))

for k, n, p0 in [(7, 20, 0.5), (3, 30, 0.25), (52, 100, 0.75), (0, 12, 0.1), (690, 1000, 0.75), (14, 16, 0.5)]:
    for alt in ['two-sided', 'less', 'greater']:
        add('binomialTest', [k, n, p0, {'alternative': alt}], {'p': stats.binomtest(k, n, p0, alternative=alt).pvalue}, note=f'{k} of {n} against {p0}')
        R.append(('binomialTest', [k, n, p0, {'alternative': alt}], f'binom.test({k}, {n}, {p0}, alternative = "{RALT[alt]}")$p.value', ['p'], None, f'{k} of {n} against {p0}'))

for t in [[[10, 5], [15, 20]], [[30, 2], [9, 59]], [[5, 0], [0, 5]], [[100, 12], [25, 63]], [[4, 7], [7, 4]]]:
    add('mcnemar', [t], {'p': mcnemar(t, exact=True).pvalue}, source=SM, note=str(t))
    b, c = t[0][1], t[1][0]
    if b + c:
        R.append(('mcnemar', [t], f'binom.test({b}, {b + c}, 0.5)$p.value', ['p'], None, str(t)))

for obs, pr in [([290, 110], [0.75, 0.25]), ([315, 108, 101, 32], [9 / 16, 3 / 16, 3 / 16, 1 / 16]), ([20, 30, 50], [0.2, 0.3, 0.5]), ([3, 9, 4], [1 / 3, 1 / 3, 1 / 3])]:
    n = sum(obs)
    r = stats.chisquare(obs, [n * q for q in pr])
    add('chiSquareGof', [obs, pr], {'chi2': r.statistic, 'p': r.pvalue, 'df': len(obs) - 1})
    R.append(('chiSquareGof', [obs, pr], f'suppressWarnings(with(chisq.test({rv(obs)}, p = {rv(pr)}), c(statistic, p.value)))', ['chi2', 'p'], None, str(obs)))

for nsub, k in [(12, 3), (20, 4), (9, 3)]:
    m = (rng.random((nsub, k)) < np.linspace(0.3, 0.7, k)).astype(int)
    m[0] = 1   # one subject the same in every condition, which carries no information
    mm = [[int(v) for v in r] for r in m]
    r = cochrans_q(np.array(mm))
    add('cochranQ', [mm], {'Q': r.statistic, 'p': r.pvalue, 'df': k - 1}, source=SM, note=f'{nsub} subjects, {k} conditions')
    R.append(('cochranQ', [mm], f'with(friedman.test({rm(mm)}), c(statistic, p.value))', ['Q', 'p'], None, "Friedman's test with ties on 0/1 data is Cochran's Q"))

# ---------- batch 3: the studentized range, Tukey-Kramer and Games-Howell ----------
SR = stats.studentized_range
for k in [2, 3, 5, 10, 20]:
    for df in [2, 5, 10, 30, 120, 1000, 'Infinity']:
        dfv = math.inf if df == 'Infinity' else df
        for q in [0.5, 1.5, 3, 4.5, 7, 12]:
            sf = SR.sf(q, k, dfv)
            if sf < 1e-12:
                continue
            # SciPy's own integration is good to about 1e-7 relative in the far tail (the exact k = 2 cases below show it)
            add('ptukeyUpper', [q, k, df], {'value': sf}, {'rtol': 1e-6, 'atol': 1e-14}, note=f'k {k}, df {df}')
            if df != 'Infinity' and df >= 10:
                # R's ptukey and qtukey lose accuracy below about 10 df (1% at df 2 against the exact k = 2 values), so R checks df >= 10 only, to 5e-4 (k 20, df 10 is still 2e-4 off; SciPy agrees with Tally to 1e-6)
                R.append(('ptukeyUpper', [q, k, df], f'ptukey({q}, {k}, {df}, lower.tail = FALSE)', ['value'], {'rtol': 5e-4, 'atol': 1e-12}, f'k {k}, df {df}'))
        if k == 2:
            # with two means the studentized range is |t| times √2, so the exact tail comes from the t distribution
            for q in [0.5, 3, 7, 12]:
                add('ptukeyUpper', [q, 2, df], {'value': 2 * (stats.t.sf(q / math.sqrt(2), dfv) if df != 'Infinity' else stats.norm.sf(q / math.sqrt(2)))},
                    {'rtol': 1e-11, 'atol': 1e-300}, source=SCIPY + ' (t distribution: Q = √2 |t| when k = 2)', note=f'k 2, df {df}, exact')
        if df != 'Infinity':
            add('qtukey', [0.95, k, df], {'value': SR.ppf(0.95, k, dfv)}, {'rtol': 1e-7}, note=f'k {k}, df {df}')
            # R's qtukey stops at eps = 1e-4, and is checked at df >= 10 as above
            if df >= 10:
                R.append(('qtukey', [0.95, k, df], f'qtukey(0.95, {k}, {df})', ['value'], {'rtol': 1e-4}, f'k {k}, df {df}'))

TG = [[lst(np.round(rng.normal(m, sd, n), 3)) for m, sd, n in spec] for spec in [
    [(10, 2, 8), (12, 2, 8), (13.5, 2, 8)],
    [(5, 1, 6), (5.4, 1.5, 9), (7, 3, 12), (6, 1, 7)],
    [(100, 15, 20), (110, 15, 18), (90, 30, 25), (105, 5, 10), (98, 12, 15)],
]]
for G in TG:
    r = stats.tukey_hsd(*G)
    ci = r.confidence_interval(0.95)
    k = len(G)
    e = {}
    for i in range(k):
        for j in range(i + 1, k):
            # Tally reports group j minus group i
            e.update({f'pair.{i}-{j}.diff': np.mean(G[j]) - np.mean(G[i]), f'pair.{i}-{j}.p': r.pvalue[j, i], f'pair.{i}-{j}.ci.0': ci.low[j, i], f'pair.{i}-{j}.ci.1': ci.high[j, i]})
    add('tukeyHSD', [G], e, {'rtol': 1e-6, 'atol': 1e-12}, note=f'{k} groups, every pair')
    vec = ','.join(rv(g) for g in G)
    R.append(('tukeyHSD', [G], f'{{v <- list({vec}); y <- unlist(v); g <- factor(rep(seq_along(v), lengths(v))); h <- TukeyHSD(aov(y ~ g))$g; as.vector(t(h[, c("diff", "lwr", "upr", "p adj")]))}}',
              [f'pair.{i}-{j}.{fld}' for i in range(k) for j in range(i + 1, k) for fld in ('diff', 'ci.0', 'ci.1', 'p')], {'rtol': 1e-4, 'atol': 1e-9}, f'{k} groups (R qtukey to 1e-4)'))
    # Games-Howell: Welch standard errors and degrees of freedom with the studentized range; computed here from SciPy's distribution
    e, rp = {}, []
    for i in range(k):
        for j in range(i + 1, k):
            a, b = np.array(G[i]), np.array(G[j])
            va, vb = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b)
            se, dfw = math.sqrt(va + vb), (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
            d = b.mean() - a.mean()
            q = abs(d) / (se / math.sqrt(2))
            crit = SR.ppf(0.95, k, dfw) / math.sqrt(2) * se
            e.update({f'pair.{i}-{j}.diff': d, f'pair.{i}-{j}.df': dfw, f'pair.{i}-{j}.p': SR.sf(q, k, dfw), f'pair.{i}-{j}.ci.0': d - crit, f'pair.{i}-{j}.ci.1': d + crit})
            rp.append(f'{{a <- {rv(G[i])}; b <- {rv(G[j])}; va <- var(a)/length(a); vb <- var(b)/length(b); df <- (va+vb)^2/(va^2/(length(a)-1)+vb^2/(length(b)-1)); ptukey(abs(mean(b)-mean(a))/sqrt((va+vb)/2), {k}, df, lower.tail = FALSE)}}')
    add('gamesHowell', [G], e, {'rtol': 1e-6, 'atol': 1e-12}, source=SCIPY + ' (studentized range, Games-Howell formula)', note=f'{k} groups, every pair')
    R.append(('gamesHowell', [G], 'c(' + ', '.join(rp) + ')', [f'pair.{i}-{j}.p' for i in range(k) for j in range(i + 1, k)], {'rtol': 1e-4, 'atol': 1e-12}, f'{k} groups, every pair (R ptukey to 1e-4; these pairs have df above 10)'))

# ---------- batch 4: repeated measures ----------
from statsmodels.stats.anova import AnovaRM
import pandas as pd


def rm_data(n, k, shift, spread, subj=1.0, digits=3):
    base = rng.normal(0, subj, (n, 1))
    m = base + np.array(shift)[None, :] + rng.normal(0, 1, (n, k)) * np.array(spread)[None, :]
    return [[float(v) for v in r] for r in np.round(10 + m, digits)]


RM = [rm_data(8, 3, [0, 0.5, 1.2], [1, 1, 1]), rm_data(12, 4, [0, 0.3, 0.2, 0.9], [0.5, 1, 1.5, 2.5]), rm_data(6, 5, [0, 1, 2, 1, 0], [1, 0.3, 1, 2, 1]), rm_data(20, 3, [0, 0.1, 0.2], [1, 1, 1])]
for m in RM:
    a = np.array(m)
    n, k = a.shape
    df = pd.DataFrame([(i, j, a[i, j]) for i in range(n) for j in range(k)], columns=['s', 'c', 'y'])
    t = AnovaRM(df, 'y', 's', within=['c']).fit().anova_table
    S_ = np.cov(a, rowvar=False)
    Cdc = S_ - S_.mean(0)[None, :] - S_.mean(1)[:, None] + S_.mean()
    eps = np.trace(Cdc) ** 2 / ((k - 1) * np.sum(Cdc * Cdc))
    F = float(t['F Value'].iloc[0])
    add('rmAnova', [m], {'F': F, 'df1': k - 1, 'df2': (n - 1) * (k - 1), 'pUncorrected': float(t['Pr > F'].iloc[0]), 'epsilon': eps,
                         'p': stats.f.sf(F, eps * (k - 1), eps * (n - 1) * (k - 1))}, {'rtol': 1e-9, 'atol': 1e-14}, source=SM + ' (AnovaRM) and NumPy (Greenhouse-Geisser epsilon)', note=f'{n} subjects, {k} conditions')
    R.append(('rmAnova', [m], f'{{a <- unclass(anova(lm({rm(m)} ~ 1), X = ~1, test = "Spherical")); c(a$F[1], a[["Pr(>F)"]][1], a[["G-G Pr"]][1])}}', ['F', 'pUncorrected', 'p'], {'rtol': 1e-7, 'atol': 1e-14}, f'{n} subjects, {k} conditions (R by the multivariate route, about 1e-9 apart on a near-zero F)'))
    r = stats.friedmanchisquare(*a.T)
    add('friedman', [m], {'chi2': r.statistic, 'p': r.pvalue, 'df': k - 1}, note=f'{n} subjects, {k} conditions')
    R.append(('friedman', [m], f'with(friedman.test({rm(m)}), c(statistic, p.value))', ['chi2', 'p'], None, f'{n} subjects, {k} conditions'))
FT2 = [[float(v) for v in r] for r in rng.integers(1, 6, (10, 4))]   # scores with many ties
r = stats.friedmanchisquare(*np.array(FT2).T)
add('friedman', [FT2], {'chi2': r.statistic, 'p': r.pvalue}, note='scores 1 to 5, ties')
R.append(('friedman', [FT2], f'with(friedman.test({rm(FT2)}), c(statistic, p.value))', ['chi2', 'p'], None, 'scores 1 to 5, ties'))

# ---------- batch 5: two-way ANOVA, Type III sums of squares with sum-to-zero coding ----------
import statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm


def two_way(a, b, sizes, effect, digits=3):
    """cells[i][j]: values for level i of A and level j of B."""
    cells = []
    for i in range(a):
        row = []
        for j in range(b):
            n = sizes[(i * b + j) % len(sizes)]
            row.append(lst(np.round(rng.normal(10 + effect(i, j), 1.5, n), digits)))
        cells.append(row)
    return cells


TW = [two_way(2, 2, [6], lambda i, j: 1.0 * i + 0.5 * j + 1.2 * i * j),
      two_way(2, 3, [5, 7, 4, 6, 8, 5], lambda i, j: 0.8 * i + 0.4 * j),
      two_way(3, 2, [4, 9, 6, 3, 7, 5], lambda i, j: 0.5 * i - 0.6 * j + 0.9 * (i == 2) * j),
      two_way(3, 4, [3, 4, 5], lambda i, j: 0.3 * i * j),
      two_way(2, 2, [1, 3, 2, 4], lambda i, j: i)]
TW.append([[lst(1e6 + np.round(rng.normal(0, 0.001, 4), 6)) for j in range(2)] for i in range(2)])   # a large offset with tiny noise
for cells in TW:
    rows = [(f'a{i}', f'b{j}', v) for i, r in enumerate(cells) for j, c in enumerate(r) for v in c]
    df = pd.DataFrame(rows, columns=['A', 'B', 'y'])
    t = anova_lm(smf.ols('y ~ C(A, Sum) * C(B, Sum)', data=df).fit(), typ=3)
    e = {}
    for key, name in [('A', 'C(A, Sum)'), ('B', 'C(B, Sum)'), ('AB', 'C(A, Sum):C(B, Sum)'), ('residual', 'Residual')]:
        e[f'{key}.ss'] = t.loc[name, 'sum_sq']
        e[f'{key}.df'] = t.loc[name, 'df']
        if key != 'residual':
            e[f'{key}.F'] = t.loc[name, 'F']
            e[f'{key}.p'] = t.loc[name, 'PR(>F)']
    sizes = [[len(c) for c in r] for r in cells]
    # the 1e6-offset case: statsmodels and R lose about 1e-7 relative there (Tally is within 3e-8 of an exact rational solution, per the batch 5 review)
    tol = {'rtol': 1e-5, 'atol': 1e-12} if cells is TW[-1] else {'rtol': 1e-9, 'atol': 1e-12}
    add('twoWayAnova', [cells], e, tol, source=SM + ' (anova_lm, typ 3, sum coding)', note=f'{len(cells)} x {len(cells[0])}, cell sizes {sizes}')
    ys = [v for _, _, v in rows]
    fa = ','.join(f'"{a}"' for a, _, _ in rows)
    fb = ','.join(f'"{b}"' for _, b, _ in rows)
    R.append(('twoWayAnova', [cells], f'{{y <- {rv(ys)}; A <- factor(c({fa})); B <- factor(c({fb})); d <- drop1(lm(y ~ A * B, contrasts = list(A = contr.sum, B = contr.sum)), . ~ ., test = "F"); c(d[["Sum of Sq"]][2:4], d[["F value"]][2:4], d[["Pr(>F)"]][2:4])}}',
              ['A.ss', 'B.ss', 'AB.ss', 'A.F', 'B.F', 'AB.F', 'A.p', 'B.p', 'AB.p'], tol if cells is TW[-1] else {'rtol': 1e-8, 'atol': 1e-12}, f'{len(cells)} x {len(cells[0])}, Type III by drop1 with contr.sum'))

# ---------- batch 6: survival ----------
def surv_data(n, scale, cens_scale, digits=0):
    t = rng.exponential(scale, n)
    c = rng.exponential(cens_scale, n)
    time = np.maximum(1, np.round(np.minimum(t, c), digits))   # whole days: ties, as in the lab
    return lst(time), [int(v) for v in (t <= c)]


SV = [surv_data(20, 30, 60), surv_data(35, 12, 40), surv_data(12, 50, 30), surv_data(60, 20, 1000)]
SV.append(([1, 2, 3, 4, 5, 6], [1, 1, 1, 0, 1, 0]))   # the curve sits at exactly 0.5 between days 3 and 5: R's median is the midpoint, 4
SV.append(([1, 2, 3, 4], [1, 1, 0, 0]))               # exactly 0.5 from day 2 to the end: median 2
SV.append(([1] + [20] * 19, [1] * 20))                # S falls to 0 at day 20: R gives no lower limit for the median
for times, events in SV:
    r = stats.ecdf(stats.CensoredData(uncensored=[t for t, e in zip(times, events) if e], right=[t for t, e in zip(times, events) if not e]))
    sf = r.sf
    ci = sf.confidence_interval(0.95, method='log-log')
    ev = sorted(set(t for t, e in zip(times, events) if e))
    e = {}
    for i, t in enumerate(ev):
        k = int(np.searchsorted(sf.quantiles, t))
        e[f'steps.{i}.t'] = t
        e[f'steps.{i}.surv'] = sf.probabilities[k]
        lo, hi = ci.low.probabilities[k], ci.high.probabilities[k]
        if 0 < sf.probabilities[k] < 1 and np.isfinite(lo) and np.isfinite(hi):
            e[f'steps.{i}.ci.0'] = lo
            e[f'steps.{i}.ci.1'] = hi
    add('kaplanMeier', [times, events], e, {'rtol': 1e-9, 'atol': 1e-12}, source=SCIPY + ' (ecdf, Greenwood log-log interval)', note=f'n {len(times)}, {sum(events)} events')
    tv, evv = rv(times), rv(events)
    R.append(('kaplanMeier', [times, events], f'{{s <- summary(survfit(Surv({tv}, {evv}) ~ 1, conf.type = "log-log")); c(s$surv, s$std.err[s$surv > 0])}}',
              [f'steps.{i}.surv' for i in range(len(ev))] + [f'steps.{i}.se' for i in range(len(ev)) if e[f'steps.{i}.surv'] > 0], {'rtol': 1e-9, 'atol': 1e-12}, f'n {len(times)}, survival and Greenwood SE'))
    R.append(('kaplanMeier', [times, events], f'{{s <- summary(survfit(Surv({tv}, {evv}) ~ 1, conf.type = "log-log")); m <- s$table; v <- m[c("median", "0.95LCL", "0.95UCL")]; v[is.na(v)] <- if (any(s$surv == 0)) NaN else Inf; v}}',
              ['median', 'medianCi.0', 'medianCi.1'], {'rtol': 1e-12, 'atol': 1e-12}, f'n {len(times)}, median and its interval (Infinity: not reached)'))

LR = [[([1, 2], [0, 0]), ([5, 6, 7], [1, 1, 0]), ([4, 5, 8], [1, 0, 1])],   # a group nobody is at risk in at any event time: dropped, df 1
      [SV[0], surv_data(18, 15, 60)], [surv_data(25, 10, 50), surv_data(25, 14, 50), surv_data(25, 25, 50)], [surv_data(15, 20, 40), surv_data(15, 20, 40)]]
for groups in LR:
    if len(groups) == 2:
        (t1, e1), (t2, e2) = groups
        cd = lambda t, e: stats.CensoredData(uncensored=[a for a, b in zip(t, e) if b], right=[a for a, b in zip(t, e) if not b])
        r = stats.logrank(cd(t1, e1), cd(t2, e2))
        add('logRank', [[{'times': t1, 'events': e1}, {'times': t2, 'events': e2}]], {'chi2': r.statistic ** 2, 'p': r.pvalue, 'df': 1}, note='two groups')
    tt = [v for t, _ in groups for v in t]
    ee = [v for _, e in groups for v in e]
    gg = [i for i, (t, _) in enumerate(groups) for _ in t]
    R.append(('logRank', [[{'times': t, 'events': e} for t, e in groups]], f'{{d <- survdiff(Surv({rv(tt)}, {rv(ee)}) ~ factor({rv(gg)})); c(d$chisq, pchisq(d$chisq, sum(d$exp > 0) - 1, lower.tail = FALSE), d$obs, d$exp)}}',
              ['chi2', 'p'] + [f'observed.{i}' for i in range(len(groups))] + [f'expected.{i}' for i in range(len(groups))], {'rtol': 1e-9, 'atol': 1e-12}, f'{len(groups)} groups'))

# ---------- batch 7: agreement ----------
import sklearn
from sklearn.metrics import cohen_kappa_score
from statsmodels.stats.inter_rater import cohens_kappa

SK = 'scikit-learn ' + sklearn.__version__
for t in [[[20, 5, 1], [3, 15, 4], [0, 2, 10]], [[40, 9], [6, 45]], [[11, 3, 0, 0], [2, 9, 4, 1], [0, 3, 12, 2], [0, 1, 2, 8]], [[5, 5], [5, 5]]]:
    for wt in [None, 'linear']:
        if wt and len(t) < 3:
            continue
        r = cohens_kappa(np.array(t), wt=wt)
        add('cohenKappa', [t, {'weights': wt or 'none'}], {'kappa': r['kappa'], 'se': r['std_kappa'], 'ci.0': r['kappa_low'], 'ci.1': r['kappa_upp'], 'z': r['z_value'], 'p': r['pvalue_two_sided']},
            {'rtol': 1e-9, 'atol': 1e-12}, source=SM + ' (Fleiss, Cohen and Everitt 1969 variances)', note=f'{len(t)} categories, weights {wt or "none"}')
        a = [i for i in range(len(t)) for j in range(len(t)) for _ in range(t[i][j])]
        b = [j for i in range(len(t)) for j in range(len(t)) for _ in range(t[i][j])]
        add('cohenKappa', [t, {'weights': wt or 'none'}], {'kappa': cohen_kappa_score(a, b, weights=wt)}, {'rtol': 1e-12, 'atol': 1e-14}, source=SK, note=f'{len(t)} categories, weights {wt or "none"}')

# Bland-Altman: bias, SD of differences, limits (bias ± 1.96 SD with z = Φ⁻¹(0.975)), and the approximate 95%
# intervals of Bland and Altman (1999): bias ± t s/√n, limits ± t s √(1/n + z²/(2(n − 1))). NumPy and SciPy.
for n, bias, sd_, prop in [(20, 0.5, 1.0, 0), (35, -2, 3, 0.05), (8, 0.1, 0.2, 0)]:
    a = rng.normal(50, 10, n)
    b = a + bias + prop * (a - 50) + rng.normal(0, sd_, n)
    a, b = lst(np.round(a, 2)), lst(np.round(b, 2))
    d = np.array(b) - np.array(a)
    m, s_ = d.mean(), d.std(ddof=1)
    z, tq = stats.norm.ppf(0.975), stats.t.ppf(0.975, n - 1)
    se_l = s_ * math.sqrt(1 / n + z * z / (2 * (n - 1)))
    lr_ = stats.linregress((np.array(a) + np.array(b)) / 2, d)
    add('blandAltman', [a, b], {'bias': m, 'sd': s_, 'loa.0': m - z * s_, 'loa.1': m + z * s_, 'biasCi.0': m - tq * s_ / math.sqrt(n), 'biasCi.1': m + tq * s_ / math.sqrt(n),
                               'loaCi.0.0': m - z * s_ - tq * se_l, 'loaCi.0.1': m - z * s_ + tq * se_l, 'loaCi.1.0': m + z * s_ - tq * se_l, 'loaCi.1.1': m + z * s_ + tq * se_l,
                               'trend.slope': lr_.slope, 'trend.p': lr_.pvalue}, {'rtol': 1e-9, 'atol': 1e-12},
        source=SCIPY + ' (Bland and Altman 1999 formulas; the trend is linregress of difference on mean)', note=f'n {n}')
    R.append(('blandAltman', [a, b], f'{{d <- {rv(b)} - {rv(a)}; mm <- ({rv(a)} + {rv(b)}) / 2; f <- summary(lm(d ~ mm))$coefficients; c(mean(d), sd(d), f[2, 1], f[2, 4])}}',
              ['bias', 'sd', 'trend.slope', 'trend.p'], None, f'n {n}'))

# ---------- batch 8: four-parameter logistic dose-response ----------
from scipy.optimize import curve_fit


def f4(x, B, T, L, h):
    return B + (T - B) / (1 + 10 ** ((L - x) * h))


DR = []
for conc, B, T, L, h, sd_, reps in [([0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100], 5, 100, 0.2, 1.2, 4, 3), ([1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4], 98, 3, -6.5, 0.9, 3, 2),
                                     ([0.1, 0.5, 1, 2, 5, 10, 20, 50], 0.05, 1.8, 0.6, 2.5, 0.08, 4), ([0.3, 1, 3, 10, 30, 100, 300], 10, 60, 1.3, 1, 5, 1)]:
    x = np.repeat(np.log10(conc), reps)
    y = np.round(f4(x, B, T, L, h) + rng.normal(0, sd_, len(x)), 4)
    DR.append((lst(np.repeat(conc, reps)), lst(y), [B, T, L, h]))
for conc, y, truth in DR:
    x = np.log10(conc)
    p, cov = curve_fit(f4, x, y, p0=truth, method='lm', ftol=1e-15, xtol=1e-15, gtol=1e-15, maxfev=100000)
    if p[0] > p[1]:   # Prism's form: bottom below top, a falling curve with a negative Hill slope (the same curve)
        p, cov = curve_fit(f4, x, y, p0=[p[1], p[0], p[2], -p[3]], method='lm', ftol=1e-15, xtol=1e-15, gtol=1e-15, maxfev=100000)
    se = np.sqrt(np.diag(cov))
    n = len(y)
    tq = stats.t.ppf(0.975, n - 4)
    add('fourPL', [conc, y], {'bottom': p[0], 'top': p[1], 'logEC50': p[2], 'hill': p[3], 'se.bottom': se[0], 'se.top': se[1], 'se.logEC50': se[2], 'se.hill': se[3],
                              'ciLogEC50.0': p[2] - tq * se[2], 'ciLogEC50.1': p[2] + tq * se[2], 'sse': float(np.sum((y - f4(x, *p)) ** 2))},
        {'rtol': 1e-6, 'atol': 1e-9}, source=SCIPY + ' (curve_fit, Levenberg-Marquardt, started at the true values)', note=f'n {n}')
    R.append(('fourPL', [conc, y], f'{{x <- log10({rv(conc)}); y <- {rv(y)}; m <- nls(y ~ B + (T - B) / (1 + 10^((L - x) * h)), start = list(B = {float(p[0])!r}, T = {float(p[1])!r}, L = {float(p[2])!r}, h = {float(p[3])!r}), control = nls.control(tol = 1e-8, maxiter = 1000, scaleOffset = 1, warnOnly = TRUE)); s <- summary(m)$coefficients; c(s[, 1], s[, 2])}}',
              ['bottom', 'top', 'logEC50', 'hill', 'se.bottom', 'se.top', 'se.logEC50', 'se.hill'], {'rtol': 1e-5, 'atol': 1e-9}, f'n {len(y)}, nls (Gauss-Newton from the SciPy optimum: confirms the minimum and gives its own standard errors)'))

# the batch 8 review's hard cases: SciPy from a grid of 9 EC50 starts by 16 Hill starts, best SSE, in Prism's form
DC = json.loads((ROOT / 'tests' / 'dose-cases.json').read_text())
for name, v in DC['fit'].items():
    x = np.log10(v['conc']); yraw = np.array(v['y'], float); ym = yraw.mean(); y = yraw - ym   # centred: SciPy loses precision at large offsets
    best = None
    for L0 in np.linspace(x.min(), x.max(), 9):
        for h0 in [-60, -30, -10, -4, -2, -1, -0.5, -0.3, 0.3, 0.5, 1, 2, 4, 10, 30, 60]:
            try:
                p, cov = curve_fit(f4, x, y, p0=[y.min(), y.max(), L0, h0], method='lm', ftol=1e-15, xtol=1e-15, gtol=1e-15, maxfev=100000)
            except Exception:
                continue
            s_ = float(np.sum((y - f4(x, *p)) ** 2))
            if best is None or s_ < best[0]:
                best = (s_, p, cov)
    s_, p, cov = best
    if p[0] > p[1]:
        p, cov = curve_fit(f4, x, y, p0=[p[1], p[0], p[2], -p[3]], method='lm', ftol=1e-15, xtol=1e-15, gtol=1e-15, maxfev=100000)
    se = np.sqrt(np.diag(cov))
    add('fourPL', [v['conc'], v['y']], {'bottom': p[0] + ym, 'top': p[1] + ym, 'logEC50': p[2], 'hill': p[3], 'se.logEC50': se[2], 'sse': float(np.sum((y - f4(x, *p)) ** 2))},
        {'rtol': 1e-5, 'atol': 1e-8}, source=SCIPY + ' (curve_fit, best of 144 starts)', note=f'review case {name}')

# ---------- R, second reference ----------
rver = 'R (not run)'
if pathlib.Path(RSCRIPT).exists():
    lines = ['options(digits = 17)', 'suppressMessages(library(survival))', 'out <- function(k, v) cat(k, sprintf("%.17g", v), "\\n", sep = "\\t")']
    for i, (fn, args, code, fields, tol, note) in enumerate(R):
        lines.append(f'v <- as.numeric({code}); for (j in seq_along(v)) out(paste0("r{i}.", j), v[j])')
    lines.append('cat("R", R.version$major, R.version$minor, "\\n", sep = "\\t")')
    script = HERE / 'r_tree.R'
    script.write_text('\n'.join(lines) + '\n')
    res = subprocess.run([str(RSCRIPT), '--vanilla', str(script)], capture_output=True, text=True)
    if res.returncode:
        sys.exit('R failed:\n' + res.stderr[-2000:])
    script.unlink()
    vals = {}
    for line in res.stdout.splitlines():
        parts = line.strip().split('\t')
        if parts[0] == 'R':
            rver = f'R {parts[1]}.{parts[2]}'
        elif len(parts) == 2:
            vals[parts[0]] = float(parts[1])
    for i, (fn, args, code, fields, tol, note) in enumerate(R):
        e = {fld: vals[f'r{i}.{j + 1}'] for j, fld in enumerate(fields)}
        add(fn, args, {k_: v for k_, v in e.items() if not math.isnan(v)}, tol, source=rver, note=note)   # R's NaN: not estimable, checked in stats.test.mjs
else:
    print('R not found: R cases skipped', file=sys.stderr)

OUT.write_text(json.dumps({
    'made_by': 'tally/val/make_refs_tree.py',
    'versions': {'scipy': scipy.__version__, 'numpy': np.__version__, 'python': sys.version.split()[0], 'r': rver},
    'cases': cases,
}, indent=1))
print(f'{len(cases)} cases written to {OUT.relative_to(ROOT)} ({rver}, SciPy {scipy.__version__})')
