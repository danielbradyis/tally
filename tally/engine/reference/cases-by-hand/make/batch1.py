# 1.2 (mean and geometric mean intervals), 1.7 Shapiro-Wilk on residuals, 2.8 rank analysis beside the primary,
# 5.2 Games-Howell and Holm on Welch pairs, 6.1 raw difference and ratio with interval.
import math, numpy as np, scipy.stats as st, pingouin as pg, pandas as pd
from refkit import *

A = [4.1, 5.2, 6.3, 5.5, 4.8, 6.9]; B = [7.2, 9.9, 8.1, 6.6, 9.4, 8.8, 7.7]; C = [5.9, 6.1, 7.3, 8.4, 6.2, 5.0, 7.0, 6.4]
X = [4.1, 5.2, 6.3, 5.5, 4.8, 6.9, 7.4, 3.9, 5.1]
SK = [0.31, 0.42, 0.55, 0.61, 0.78, 1.9, 2.4, 6.5, 14.2, 0.47, 0.52]          # edge: strongly skewed
T1 = [3, 3, 4, 5, 5, 5, 7]; T2 = [5, 6, 6, 8, 9]                                # edge: ties, small and unequal
g = lambda *v: [{'name': 'g%d' % (i + 1), 'values': x} for i, x in enumerate(v)]
RV = rver(); SV = pyver('scipy')

# ---- 1.2 -------------------------------------------------------------------------------------------------------------
cases = []
for tag, x in [('ordinary', X), ('skewed', SK), ('n2', [3.5, 9.25])]:
    o = r('t <- t.test(x); l <- t.test(log(x)); out <- list(lo = t$conf.int[1], hi = t$conf.int[2], mean = unname(t$estimate), glo = exp(l$conf.int[1]), ghi = exp(l$conf.int[2]), gm = exp(unname(l$estimate)))', x=x)
    cases.append(case('mean.ci.' + tag, 'mean with its 95% t interval', {'values': x}, 'R', 'R', RV, 't.test(x)$conf.int', {'mean': o['mean'], 'lower': o['lo'], 'upper': o['hi']},
                      'onesample', [{'name': 'x', 'values': x}, {'value': 0}], {'mean': 'effect.estimate', 'lower': 'effect.ci.0', 'upper': 'effect.ci.1'}, script='batch1.py'))
    cases.append(case('geometric.mean.ci.' + tag, 'geometric mean with its 95% interval (t interval of the logs, back-transformed)', {'values': x}, 'R', 'R', RV, 'exp(t.test(log(x))$conf.int)',
                      {'geometric mean': o['gm'], 'lower': o['glo'], 'upper': o['ghi']}, 'logonesample', [{'name': 'x', 'values': x}, {'value': 1}],
                      {'geometric mean': 'effect.estimate', 'lower': 'effect.ci.0', 'upper': 'effect.ci.1'}, script='batch1.py'))
CASES_12 = cases

# ---- 1.7 -------------------------------------------------------------------------------------------------------------
cases = []
# Every group has at least 4k values (k groups): below that the engine does not run this check (engine/results residualCheck;
# docs/jobs/engine-review-2026-11-29/verify-out-smallnorm/REPORT.md). The data and values of 1.7.json were checked again in R 4.3.3 by
# docs/jobs/engine-review-2026-11-29/verify-out-refs-1.7/refs-1.7.R, which also holds the fourth case of the file (a check that flags,
# 12 v 12 skewed values; not made here). The small groups (6 v 7) are an engine unit test: engine/results/test/engine-fix-3a.test.mjs.
A8 = A + [5.0, 6.1]; B8 = B + [8.4]; A12 = A8 + [4.4, 5.8, 6.6, 5.3]; B12 = B8 + [7.0, 9.1, 8.6, 10.3]; C12 = C + [6.8, 5.5, 7.9, 6.6]
for tag, gs in [('two.groups', [A8, B8]), ('three.groups', [A12, B12, C12]), ('ties', [T1 + [4], T2 + [6, 7, 9]])]:
    o = r('z <- unlist(lapply(gs, function(v) (v - mean(v)) / sd(v))); s <- shapiro.test(z); out <- list(W = unname(s$statistic), p = s$p.value)', gs=gs)
    fn = 'welch' if len(gs) == 2 else 'welchanova'
    cases.append(case('shapiro.residuals.' + tag, 'Shapiro-Wilk W and P on the residuals standardised within each group', {'groups': gs}, 'R', 'R', RV,
                      'shapiro.test(unlist(lapply(groups, function(v) (v - mean(v)) / sd(v))))', {'W': (o['W'], tol(1e-7)), 'p': (o['p'], tol(1e-5, 1e-9))}, fn, [g(*gs), {}],
                      {'W': 'checks.0.value', 'p': 'checks.0.p'}, script='batch1.py'))
CASES_17 = cases

# ---- 2.8 -------------------------------------------------------------------------------------------------------------
cases = []
for tag, gs, died in [('deaths.low', [A, B], [1, 2]), ('deaths.one.group', [A, B], [0, 3]), ('ties', [T1, T2], [2, 1])]:
    low = min(min(v) for v in gs) - 1
    x = gs[0] + [low] * died[0]; y = gs[1] + [low] * died[1]
    exact = len(set(x + y)) == len(x + y)
    o = r('w <- wilcox.test(y, x, exact = %s, correct = FALSE); out <- list(U = unname(w$statistic), p = w$p.value)' % ('TRUE' if exact else 'FALSE'), x=x, y=y)
    exp = {'U': o['U']}
    if exact: exp['p'] = o['p']
    else:   # ties: R has no exact P with ties; SciPy's permutation distribution of U is the exact conditional P
        res = st.permutation_test((y, x), lambda a, b: st.mannwhitneyu(a, b).statistic, permutation_type='independent', n_resamples=np.inf, alternative='two-sided')
        exp['p'] = res.pvalue
    cases.append(case('rank.beside.welch.' + tag, 'Mann-Whitney on worst ranks beside Welch t (every death takes one value below all survivors)', {'groups': gs, 'died': died, 'worst value used for the reference': low},
                      'R' if exact else 'SciPy', 'R' if exact else 'SciPy', RV if exact else SV, 'wilcox.test(y, x, exact = TRUE)' if exact else 'scipy.stats.permutation_test((y, x), mannwhitneyu statistic, n_resamples = inf); U from R wilcox.test',
                      exp, 'welch', [g(*gs), {'missing': {'counts': died, 'reason': 'died', 'worse': 'low'}}], {'U': 'sensitivity.result.U', 'p': 'sensitivity.result.p'}, script='batch1.py'))
CASES_28 = cases

# ---- 5.2 -------------------------------------------------------------------------------------------------------------
cases = []
for tag, gs in [('ordinary', [A, B, C]), ('ties.unequal', [T1, T2, [1, 2, 2, 9, 4, 6]]), ('four.groups', [A, B, C, X])]:
    df = pd.DataFrame({'y': sum(gs, []), 'g': sum(([i] * len(v) for i, v in enumerate(gs)), [])})
    gh = pg.pairwise_gameshowell(df, dv='y', between='g')
    k = len(gs); pairs = [(j, i) for i in range(k) for j in range(i + 1, k)]   # Tally's order: [1,0], [2,0], [2,1], ...
    o = r('p <- pairwise.t.test(y, factor(gr), pool.sd = FALSE, p.adjust.method = "holm")$p.value; u <- pairwise.t.test(y, factor(gr), pool.sd = FALSE, p.adjust.method = "none")$p.value; out <- list(holm = p, raw = u)', y=df.y.tolist(), gr=df.g.tolist())
    order = pairs
    exp, read = {}, {}
    for n, (j, i) in enumerate(order):
        row = gh[(gh.A == i) & (gh.B == j)].iloc[0]
        nm = 'g%d-g%d' % (j + 1, i + 1)
        exp['Games-Howell q ' + nm] = abs(row['T']) * math.sqrt(2); read['Games-Howell q ' + nm] = 'sensitivity.result.pairs.%d.q' % n
        exp['Games-Howell df ' + nm] = row['df']; read['Games-Howell df ' + nm] = 'sensitivity.result.pairs.%d.df' % n
        exp['Games-Howell p ' + nm] = (row['pval'], tol(1e-6, 1e-9)); read['Games-Howell p ' + nm] = 'sensitivity.result.pairs.%d.p' % n
        exp['Welch pair p ' + nm] = o['raw'][j - 1][i]; read['Welch pair p ' + nm] = 'effect.pairs.%d.p' % n
        exp['Holm p ' + nm] = o['holm'][j - 1][i]; read['Holm p ' + nm] = 'effect.pairs.%d.pHolm' % n
    cases.append(case('games.howell.holm.' + tag, 'Welch t for each pair with Holm (R) and Games-Howell q, df and P (pingouin)', {'groups': gs}, 'Python', 'pingouin, R', pyver('pingouin') + ', ' + RV,
                      'pingouin.pairwise_gameshowell(df, dv, between); pairwise.t.test(y, g, pool.sd = FALSE, p.adjust.method = "holm")', exp, 'welchanova', [g(*gs), {}], read, script='batch1.py'))
    # check that Tally lists the pairs in this order
    cases[-1]['data']['pair order'] = [[j, i] for j, i in order]
CASES_52 = cases

# ---- 6.1 -------------------------------------------------------------------------------------------------------------
cases = []
for tag, x, y in [('ordinary', A, B), ('ties.unequal', T1, T2), ('skewed', SK, [v * 2.5 for v in X])]:
    o = r('w <- t.test(y, x); s <- t.test(y, x, var.equal = TRUE); l <- t.test(log(y), log(x)); out <- list(d = mean(y) - mean(x), wl = w$conf.int[1], wh = w$conf.int[2], sl = s$conf.int[1], sh = s$conf.int[2], ratio = exp(mean(log(y)) - mean(log(x))), rl = exp(l$conf.int[1]), rh = exp(l$conf.int[2]))', x=x, y=y)
    cases.append(case('difference.welch.' + tag, 'difference of means (second minus first) with the Welch t interval', {'groups': [x, y]}, 'R', 'R', RV, 't.test(y, x)$conf.int',
                      {'difference': o['d'], 'lower': o['wl'], 'upper': o['wh']}, 'welch', [g(x, y), {}], {'difference': 'effect.estimate', 'lower': 'effect.ci.0', 'upper': 'effect.ci.1'}, script='batch1.py'))
    cases.append(case('difference.student.' + tag, 'difference of means with the pooled-variance t interval', {'groups': [x, y]}, 'R', 'R', RV, 't.test(y, x, var.equal = TRUE)$conf.int',
                      {'difference': o['d'], 'lower': o['sl'], 'upper': o['sh']}, 'student', [g(x, y), {}], {'difference': 'effect.estimate', 'lower': 'effect.ci.0', 'upper': 'effect.ci.1'}, script='batch1.py'))
    cases.append(case('ratio.geometric.means.' + tag, 'ratio of geometric means with its interval (Welch t on natural logs, back-transformed)', {'groups': [x, y]}, 'R', 'R', RV, 'exp(t.test(log(y), log(x))$conf.int)',
                      {'ratio': o['ratio'], 'lower': o['rl'], 'upper': o['rh']}, 'logwelch', [g(x, y), {}], {'ratio': 'effect.estimate', 'lower': 'effect.ci.0', 'upper': 'effect.ci.1'}, script='batch1.py'))
CASES_61 = cases

if __name__ == '__main__':
    import batch1_median
    write('1.2', 'CI of mean, median, geometric mean', CASES_12 + batch1_median.CASES)
    write('1.7', 'Shapiro-Wilk on residuals', CASES_17)
    write('2.8', 'Rank analysis beside the primary', CASES_28)
    write('5.2', 'Games-Howell, Holm on Welch pairs', CASES_52)
    write('6.1', 'Raw difference with interval, ratio', CASES_61)
