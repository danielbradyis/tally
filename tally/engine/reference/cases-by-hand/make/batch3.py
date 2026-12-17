# 13.5 Wilson, Clopper-Pearson, Poisson rate; 13.6 risk difference (Newcombe); 13.7 Cochran-Armitage; 13.11 cage as the unit
# for yes/no; 4.1 TOST; 5.3 Dunnett; 5.7 fixed sequence; 8.34 compare two correlations; 8.32 compare two models.
import random
from refkit import *
CALL = 'engine/reference/call.mjs'; RV = rver(); SC = 'batch3.py'
g = lambda *v: [{'name': 'g%d' % (i + 1), 'values': x} for i, x in enumerate(v)]

# ---- 13.5 ------------------------------------------------------------------------------------------------------------
c135 = []
for k, n, lev in [(7, 30, 0.95), (0, 12, 0.95), (25, 25, 0.95), (3, 1000, 0.95), (1, 2, 0.95)]:
    o = r('b <- binom.test(k, n, conf.level = lev); w <- prop.test(k, n, conf.level = lev, correct = FALSE); out <- list(cl = b$conf.int[1], ch = b$conf.int[2], wl = w$conf.int[1], wh = w$conf.int[2], p = binom.test(k, n, p = 0.5)$p.value)', k=k, n=n, lev=lev)
    c135.append(case('share.%d.of.%d' % (k, n), 'Clopper-Pearson and Wilson intervals of a share at level %g; exact two-sided P against 0.5 (as or less likely)' % lev, {'successes': k, 'trials': n, 'level': lev}, 'R', 'R', RV,
        'binom.test(k, n, conf.level)$conf.int; prop.test(k, n, conf.level, correct = FALSE)$conf.int; binom.test(k, n, p = 0.5)$p.value',
        {'Clopper-Pearson lower': o['cl'], 'Clopper-Pearson upper': o['ch'], 'Wilson lower': (o['wl'], tol(1e-8, 1e-10)), 'Wilson upper': (o['wh'], tol(1e-8, 1e-10)), 'P (as or less likely)': o['p']},
        'binomial', [{'successes': k, 'trials': n}, {'p0': 0.5}],
        {'Clopper-Pearson lower': 'proportion.ci.0', 'Clopper-Pearson upper': 'proportion.ci.1', 'Wilson lower': 'proportion.wilson.ci.0', 'Wilson upper': 'proportion.wilson.ci.1', 'P (as or less likely)': 'test.pMinlike'}, script=SC))
for x, T, lev in [(12, 340.5, 0.95), (0, 50, 0.95), (1, 0.75, 0.90), (250, 1200, 0.99)]:
    o = r('a <- poisson.test(x, T, conf.level = lev); b <- poisson.test(x, 1, conf.level = lev); out <- list(rl = a$conf.int[1], rh = a$conf.int[2], cl = b$conf.int[1], ch = b$conf.int[2], rate = unname(a$estimate))', x=x, T=T, lev=lev)
    c135.append(case('poisson.rate.%d.in.%g' % (x, T), 'Poisson rate with its exact (Garwood) interval at level %g, and the interval of the count' % lev, {'events': x, 'time': T, 'level': lev}, 'R', 'R', RV, 'poisson.test(x, T, conf.level)$conf.int; poisson.test(x, 1, conf.level)$conf.int',
        {'rate': o['rate'], 'rate lower': o['rl'], 'rate upper': o['rh'], 'count lower': o['cl'], 'count upper': o['ch']}, 'poissonrate', [{'events': x, 'time': T}, {'level': lev}],
        {'rate': 'rate.estimate', 'rate lower': 'rate.ci.0', 'rate upper': 'rate.ci.1', 'count lower': 'count.ci.0', 'count upper': 'count.ci.1'}, script=SC))

# ---- 13.6 ------------------------------------------------------------------------------------------------------------
c136 = []
yn = lambda k, n: [1] * k + [0] * (n - k)
for (k1, n1, k2, n2) in [(3, 12, 7, 10), (15, 120, 30, 100), (0, 9, 4, 11), (10, 10, 2, 14)]:
    o = r('suppressPackageStartupMessages(library(DescTools)); b <- BinomDiffCI(k2, n2, k1, n1, method = "score"); out <- list(est = b[1, 1], lo = b[1, 2], hi = b[1, 3])', k1=k1, n1=n1, k2=k2, n2=n2)
    c136.append(case('risk.difference.%d.%d.vs.%d.%d' % (k2, n2, k1, n1), 'risk difference (second group minus first) with the Newcombe hybrid score interval', {'yes': [k1, k2], 'n': [n1, n2]}, 'R', 'R, DescTools', rver('DescTools'),
        'DescTools::BinomDiffCI(x2, n2, x1, n1, method = "score")', {'risk difference': o['est'], 'lower': o['lo'], 'upper': o['hi']}, 'fisher', [g(yn(k1, n1), yn(k2, n2)), {}],
        {'risk difference': 'other.riskDifference.estimate', 'lower': 'other.riskDifference.ci.0', 'upper': 'other.riskDifference.ci.1'}, tolerance=tol(1e-8, 1e-10), script=SC))

# ---- 13.7 ------------------------------------------------------------------------------------------------------------
c137 = []
for tag, ev, tot, sc in [('three.doses', [2, 5, 9], [20, 20, 20], None), ('unequal.totals.scores', [1, 4, 6, 11], [15, 22, 18, 25], [0, 1, 3, 10]), ('few.events', [0, 1, 3], [8, 8, 8], None)]:
    s = sc or list(range(len(ev)))
    o = r('''suppressPackageStartupMessages(library(coin)); t <- prop.trend.test(ev, tot, score = s)
d <- data.frame(y = factor(unlist(mapply(function(e, n) c(rep(1, e), rep(0, n - e)), ev, tot)), levels = c(0, 1)), x = rep(s, tot))
ex <- pvalue(independence_test(x ~ y, d, distribution = "exact", alternative = "less"))
out <- list(chi2 = unname(t$statistic), p = t$p.value, pg = as.numeric(ex), stat = sum(s * ev))''', ev=ev, tot=tot, s=s)
    opts = {'method': 'exact'}
    if sc: opts['scores'] = sc
    c137.append(case('cochran.armitage.' + tag, 'Cochran-Armitage trend in proportions: chi-square and normal P (R prop.trend.test); exact conditional one-sided P that the share rises (coin)', {'events': ev, 'totals': tot, 'scores': s}, 'R', 'R, coin', rver('coin'),
        'prop.trend.test(events, totals, score); coin::independence_test(score ~ outcome, distribution = "exact", alternative = "less")',
        {'chi-square': o['chi2'], 'P (normal)': o['p'], 'exact P, rising': (o['pg'], tol(1e-8, 1e-12))}, 'cochranArmitage', [ev, tot, opts], {'chi-square': 'chi2', 'P (normal)': 'normal.p', 'exact P, rising': 'pGreater'}, module='engine/ranks/index.mjs', script=SC))

# ---- 13.11 -----------------------------------------------------------------------------------------------------------
def cages(sizes_a, sizes_b, pa, pb, seed):
    rnd = random.Random(seed); y, gg, h = [], [], []; k = 0
    for grp, sizes, p in (('ctrl', sizes_a, pa), ('trt', sizes_b, pb)):
        for n in sizes:
            k += 1; pc = min(0.95, max(0.05, p + rnd.uniform(-0.2, 0.2)))
            for _ in range(n): y.append(1 if rnd.random() < pc else 0); gg.append(grp); h.append('cage%02d' % k)
    return {'y': y, 'g': gg, 'h': h}
c1311 = []
for tag, d in [('cages.5.and.6', cages([8, 10, 7, 12, 9], [11, 6, 9, 10, 8, 12], 0.3, 0.6, 31)), ('cages.4.and.6.uneven', cages([4, 15, 6, 20], [5, 18, 9, 3, 12, 7], 0.4, 0.7, 32))]:
    o = r('s <- aggregate(y ~ h + g, data.frame(y = y, g = factor(g), h = h), mean); t <- t.test(s$y[s$g == "trt"], s$y[s$g == "ctrl"]); out <- list(d = unname(t$estimate[1] - t$estimate[2]), t = unname(t$statistic), df = unname(t$parameter), p = t$p.value, lo = t$conf.int[1], hi = t$conf.int[2])', **d)
    c1311.append(case('cage.shares.welch.' + tag, 'yes/no with the cage as the unit: the share of yes in each cage, Welch t on the unweighted cage shares', d, 'R', 'R', RV, 't.test on aggregate(y ~ cage + group, mean), Welch',
        {'difference of mean shares': o['d'], 't': o['t'], 'df': o['df'], 'p': o['p'], 'lower': o['lo'], 'upper': o['hi']}, 'holders', [d, {'response': 'y', 'group': 'g', 'holder': 'h'}],
        {'difference of mean shares': 'unequalVariance.effect.estimate', 't': 'unequalVariance.test.value', 'df': 'unequalVariance.test.df', 'p': 'unequalVariance.test.p', 'lower': 'unequalVariance.effect.ci.0', 'upper': 'unequalVariance.effect.ci.1'}, tolerance=tol(1e-7, 1e-10), script=SC))

# ---- 4.1 TOST --------------------------------------------------------------------------------------------------------
A = [4.1, 5.2, 6.3, 5.5, 4.8, 6.9]; B = [4.6, 5.9, 6.1, 5.6, 5.4, 6.8, 5.0]; P2 = [4.4, 5.0, 6.9, 5.1, 5.3, 6.6]
RT = 'f <- function(mu, alt) { t <- t.test(%s, mu = mu, alternative = alt); c(unname(t$statistic), t$p.value, unname(t$parameter)) }; lo <- f(L, "greater"); hi <- f(U, "less"); ci <- t.test(%s, conf.level = 0.95)$conf.int; out <- list(tl = lo[1], pl = lo[2], tu = hi[1], pu = hi[2], df = lo[3], cl = ci[1], ch = ci[2])'
READ = {'t against the lower margin': 'test.lower.value', 'P lower': 'test.lower.p', 't against the upper margin': 'test.upper.value', 'P upper': 'test.upper.p', 'df': 'test.df', 'interval lower': 'effect.ci.0', 'interval upper': 'effect.ci.1'}
def tost(tag, method, rargs, call, fn, args, data, extra, log=False):
    L_, U_ = args[1]['margins']
    o = r(RT % (rargs, rargs) + ('; out$cl <- exp(out$cl); out$ch <- exp(out$ch)' if log else ''), L=__import__('math').log(L_) if log else L_, U=__import__('math').log(U_) if log else U_, **extra)
    return case('tost.' + tag, method + ': two one-sided t tests against the margins, and the 95% interval (1 - 2 alpha, alpha 0.025)', data, 'R', 'R', RV, call,
        {'t against the lower margin': o['tl'], 'P lower': o['pl'], 't against the upper margin': o['tu'], 'P upper': o['pu'], 'df': o['df'], 'interval lower': o['cl'], 'interval upper': o['ch']}, fn, args, READ, script=SC)
c41 = [
    tost('welch', 'two groups, Welch', 'y, x', 't.test(y, x, mu = margin, alternative = "greater" | "less")', 'tost', [g(A, B), {'margins': [-1.5, 1.5]}], {'groups': [A, B], 'margins': [-1.5, 1.5]}, {'x': A, 'y': B}),
    tost('welch.not.equivalent', 'two groups, Welch, a difference outside the margins', 'y, x', 't.test(y, x, mu = margin, alternative)', 'tost', [g(A, [v + 2 for v in B]), {'margins': [-0.5, 0.5]}], {'groups': [A, [v + 2 for v in B]], 'margins': [-0.5, 0.5]}, {'x': A, 'y': [v + 2 for v in B]}),
    tost('student', 'two groups, pooled variance', 'y, x, var.equal = TRUE', 't.test(y, x, var.equal = TRUE, mu = margin, alternative)', 'tost', [g(A, B), {'margins': [-1.5, 1.5], 'welch': False}], {'groups': [A, B], 'margins': [-1.5, 1.5]}, {'x': A, 'y': B}),
    tost('paired', 'paired', 'y, x, paired = TRUE', 't.test(y, x, paired = TRUE, mu = margin, alternative)', 'pairedtost', [g(A, P2), {'margins': [-1, 1]}], {'first': A, 'second': P2, 'margins': [-1, 1]}, {'x': A, 'y': P2}),
    tost('one.sample', 'one sample against the value 5', 'x - 5', 't.test(x - 5, mu = margin, alternative)', 'onesampletost', [g(A), {'margins': [-1, 1], 'value': 5}], {'values': A, 'value': 5, 'margins': [-1, 1]}, {'x': A}),
    tost('log.ratio', 'two groups on natural logs, margins 0.8 to 1.25 as ratios', 'log(y), log(x)', 't.test(log(y), log(x), mu = log(margin), alternative); interval back-transformed', 'logtost', [g(A, B), {'margins': [0.8, 1.25]}], {'groups': [A, B], 'margins': [0.8, 1.25]}, {'x': A, 'y': B}, log=True),
]

# ---- 5.3 Dunnett ------------------------------------------------------------------------------------------------------
G0 = [4.1, 5.2, 6.3, 5.5, 4.8, 6.9]; G1 = [7.2, 9.9, 8.1, 6.6, 9.4, 8.8, 7.7]; G2 = [5.9, 6.1, 7.3, 8.4, 6.2, 5.0, 7.0, 6.4]; G3 = [6.6, 5.1, 7.9, 6.0]; G4 = [4.9, 6.2, 5.8, 7.4, 6.1]
c53 = []
for tag, gs in [('two.treatments', [G0, G1, G2]), ('four.treatments.unequal', [G0, G1, G2, G3, G4]), ('equal.n3', [[10.1, 11.4, 9.6], [12.9, 13.1, 11.8], [10.4, 12.2, 11.1], [14.0, 12.7, 13.9]])]:
    o = r('''suppressPackageStartupMessages({library(multcomp); library(mvtnorm)}); if (is.matrix(gs)) gs <- split(gs, row(gs))
dd <- data.frame(y = unlist(gs), g = factor(rep(seq_along(gs), sapply(gs, length)))); m <- glht(aov(y ~ g, dd), linfct = mcp(g = "Dunnett"))
set.seed(1); s <- summary(m, test = adjusted("single-step", maxpts = 1e6, abseps = 1e-7))
set.seed(1); q <- qmvt(0.95, tail = "both.tails", df = m$df, corr = cov2cor(vcov(m)), algorithm = GenzBretz(maxpts = 2e5, abseps = 1e-5))$quantile
est <- unname(coef(m)); se <- sqrt(diag(vcov(m)))
out <- list(t = unname(s$test$tstat), p = as.numeric(s$test$pvalues), crit = q, lo = unname(est - q * se), hi = unname(est + q * se), est = est)''', gs=gs)
    exp, read = {'critical value': (o['crit'], tol(3e-4))}, {'critical value': 'comparisons.0.critical'}
    for i in range(len(gs) - 1):
        nm = 'group %d - control' % (i + 1)
        for k, key, path, t in (('difference', 'est', 'estimate', tol()), ('t', 't', 't', tol()), ('Dunnett P', 'p', 'p', tol(0, 5e-6)), ('lower', 'lo', 'lower', tol(0, 1e-3)), ('upper', 'hi', 'upper', tol(0, 1e-3))):
            exp['%s, %s' % (k, nm)] = (L(o[key])[i], t); read['%s, %s' % (k, nm)] = 'comparisons.%d.%s' % (i, path)
    c53.append(case('dunnett.' + tag, 'Dunnett: each group against the control, two-sided, single-step adjusted P, critical value and simultaneous 95% intervals (multcomp integrates by quasi-Monte Carlo: its last digits vary)', {'groups (control first)': gs}, 'R', 'R, multcomp, mvtnorm', rver('multcomp', 'mvtnorm'),
        'multcomp::glht(aov(y ~ g), mcp(g = "Dunnett")); summary(test = adjusted("single-step")); mvtnorm::qmvt(0.95, tail = "both.tails", df, corr = cov2cor(vcov(m)))', exp, 'dunnett', [gs], read, module=CALL, script=SC))

# ---- 5.7 fixed sequence ----------------------------------------------------------------------------------------------
c57 = []
for tag, p in [('stops.at.third', [0.01, 0.03, 0.2, 0.001]), ('all.pass', [0.001, 0.02, 0.004, 0.049]), ('first.fails', [0.06, 0.001, 0.001]), ('ties.and.one', [0.03, 0.03, 1, 0.01, 0.02])]:
    o = r('suppressPackageStartupMessages(library(gMCPLite)); g <- fixedSequence(length(p)); res <- gMCP(g, p, alpha = 0.05); out <- list(adj = unname(res@adjPValues), rej = as.numeric(unname(res@rejected)))', p=p)
    exp = {'adjusted P %d' % (i + 1): v for i, v in enumerate(L(o['adj']))}
    c57.append(case('fixed.sequence.' + tag, 'fixed-sequence procedure: adjusted P of each hypothesis in the planned order (the graph that passes all weight to the next hypothesis)', {'p in the planned order': p, 'alpha': 0.05, 'rejected by the reference (1 = yes)': L(o['rej'])}, 'R', 'R, gMCPLite', rver('gMCPLite'),
        'gMCPLite::gMCP(fixedSequence(m), pvalues, alpha = 0.05)@adjPValues', exp, 'fixed_sequence', [p, {'alpha': 0.05}], {k: 'adjusted.%d' % i for i, k in enumerate(exp)}, script=SC))

# ---- 8.34 compare two correlations -----------------------------------------------------------------------------------
c834 = []; CV = rver('cocor')
for tag, a in [('independent', {'r1': 0.6, 'n1': 40, 'r2': 0.3, 'n2': 55}), ('independent.negative.small', {'r1': -0.45, 'n1': 8, 'r2': 0.62, 'n2': 11})]:
    o = r('suppressPackageStartupMessages(library(cocor)); c <- cocor.indep.groups(r1, r2, n1, n2); out <- list(z = c@fisher1925$statistic, p = c@fisher1925$p.value, lo = c@zou2007$conf.int[1], hi = c@zou2007$conf.int[2])', **a)
    c834.append(case('correlations.' + tag, 'two correlations from independent groups: Fisher z test and the Zou (2007) interval of the difference', a, 'R', 'R, cocor', CV, 'cocor::cocor.indep.groups(r1.jk, r2.hm, n1, n2): fisher1925, zou2007',
        {'z': o['z'], 'p': o['p'], 'lower': o['lo'], 'upper': o['hi']}, 'compare_correlations', [a, {}], {'z': 'statistic', 'p': 'p', 'lower': 'ci.0', 'upper': 'ci.1'}, script=SC))
for tag, a in [('shared.variable', {'r12': 0.5, 'r13': 0.3, 'r23': 0.4, 'n': 60}), ('shared.variable.small.n', {'r12': 0.71, 'r13': -0.12, 'r23': 0.08, 'n': 12})]:
    o = r('suppressPackageStartupMessages(library(cocor)); c <- cocor.dep.groups.overlap(r12, r13, r23, n); out <- list(z = c@steiger1980$statistic, p = c@steiger1980$p.value, lo = c@zou2007$conf.int[1], hi = c@zou2007$conf.int[2])', **a)
    c834.append(case('correlations.' + tag, 'two correlations that share a variable: Steiger (1980) z with the pooled correlation and the Zou (2007) interval', a, 'R', 'R, cocor', CV, 'cocor::cocor.dep.groups.overlap(r.jk, r.jh, r.kh, n): steiger1980, zou2007',
        {'z': o['z'], 'p': o['p'], 'lower': o['lo'], 'upper': o['hi']}, 'compare_correlations', [a, {}], {'z': 'statistic', 'p': 'p', 'lower': 'ci.0', 'upper': 'ci.1'}, script=SC))
for tag, a in [('no.shared.variable', {'r12': 0.5, 'r34': 0.2, 'r13': 0.3, 'r14': 0.25, 'r23': 0.35, 'r24': 0.4, 'n': 60}), ('no.shared.variable.small.n', {'r12': 0.66, 'r34': -0.3, 'r13': 0.1, 'r14': -0.2, 'r23': 0.15, 'r24': 0.05, 'n': 15})]:
    o = r('''suppressPackageStartupMessages(library(cocor)); c <- cocor.dep.groups.nonoverlap(r12, r34, r13, r14, r23, r24, n)
out <- list(zs = c@steiger1980$statistic, ps = c@steiger1980$p.value, zr = c@raghunathan1996$statistic, pr = c@raghunathan1996$p.value, zp = c@pearson1898$statistic, pp = c@pearson1898$p.value, lo = c@zou2007$conf.int[1], hi = c@zou2007$conf.int[2])''', **a)
    c834.append(case('correlations.' + tag, 'two correlations that share no variable: Steiger (1980), Raghunathan, Rosenthal and Rubin (1996) and Pearson and Filon (1898) z tests, Zou (2007) interval', a, 'R', 'R, cocor', CV,
        'cocor::cocor.dep.groups.nonoverlap(r.jk, r.hm, r.jh, r.jm, r.kh, r.km, n): steiger1980, raghunathan1996, pearson1898, zou2007',
        {'Steiger z': o['zs'], 'Steiger p': o['ps'], 'Raghunathan z': o['zr'], 'Raghunathan p': o['pr'], 'Pearson-Filon z': o['zp'], 'Pearson-Filon p': o['pp'], 'lower': o['lo'], 'upper': o['hi']}, 'compare_correlations', [a, {}],
        {'Steiger z': 'tests.steiger_1980_pooled.statistic', 'Steiger p': 'tests.steiger_1980_pooled.p', 'Raghunathan z': 'tests.raghunathan_1996.statistic', 'Raghunathan p': 'tests.raghunathan_1996.p', 'Pearson-Filon z': 'tests.pearson_filon_1898.statistic',
         'Pearson-Filon p': 'tests.pearson_filon_1898.p', 'lower': 'ci.0', 'upper': 'ci.1'}, script=SC))

# ---- 8.32 compare two models -----------------------------------------------------------------------------------------
rnd = random.Random(41); n = 30
x = [round(rnd.uniform(0, 10), 2) for _ in range(n)]; z = [round(rnd.gauss(5, 2), 2) for _ in range(n)]; f = [['a', 'b', 'c'][i % 3] for i in range(n)]
y = [round(2 + 0.8 * xi + 0.3 * zi + (1.5 if fi == 'c' else 0) + rnd.gauss(0, 1.2), 3) for xi, zi, fi in zip(x, z, f)]
yb = [1 if (0.5 * xi - 2.2 + rnd.gauss(0, 1.5)) > 0 else 0 for xi in x]
D = {'y': y, 'yb': yb, 'x': x, 'z': z, 'f': f}
c832 = []
for tag, small, big in [('one.term', ['x'], ['x', 'z']), ('factor.and.interaction', ['x', 'f'], ['x', 'f', 'x:f']), ('against.mean.only', [], ['x', 'z', 'f'])]:
    rf = lambda t: ' + '.join(t) if t else '1'
    o = r('dd <- data.frame(y = y, x = x, z = z, f = factor(f)); a <- anova(lm(y ~ %s, dd), lm(y ~ %s, dd)); out <- list(F = a$F[2], df = a$Df[2], dfr = a$Res.Df[2], p = a$`Pr(>F)`[2], ss = a$`Sum of Sq`[2])' % (rf(small), rf(big)), **D)
    c832.append(case('linear.models.' + tag, 'two nested linear models: F test of the larger against the smaller', {'data': D, 'smaller': rf(small), 'larger': rf(big)}, 'R', 'R', RV, 'anova(lm(y ~ %s), lm(y ~ %s))' % (rf(small), rf(big)),
        {'F': o['F'], 'df': o['df'], 'residual df': o['dfr'], 'p': o['p'], 'sum of squares': o['ss']}, 'lmCompare', [{'response': 'y', 'terms': small}, {'response': 'y', 'terms': big}, D], {'F': 'F', 'df': 'df', 'residual df': 'dfResidual', 'p': 'p', 'sum of squares': 'ss'}, module=CALL, script=SC))
for tag, small, big in [('one.term', ['x'], ['x', 'z']), ('two.terms', ['x'], ['x', 'z', 'f'])]:
    rf = lambda t: ' + '.join(t)
    o = r('''suppressPackageStartupMessages(library(lmtest)); d <- data.frame(yb = yb, x = x, z = z, f = factor(f)); g1 <- glm(yb ~ %s, binomial, d, control = glm.control(epsilon = 1e-12)); g2 <- glm(yb ~ %s, binomial, d, control = glm.control(epsilon = 1e-12))
a <- anova(g1, g2, test = "Chisq"); l <- lrtest(g1, g2); out <- list(dev = a$Deviance[2], df = a$Df[2], p = a$`Pr(>Chi)`[2], l1 = as.numeric(logLik(g1)), l2 = as.numeric(logLik(g2)), k1 = attr(logLik(g1), "df"), k2 = attr(logLik(g2), "df"), chi = l$Chisq[2], pl = l$`Pr(>Chisq)`[2])''' % (rf(small), rf(big)), **D)
    c832.append(case('logistic.models.' + tag, 'two nested logistic models: likelihood-ratio test', {'data': D, 'smaller': 'yb ~ ' + rf(small), 'larger': 'yb ~ ' + rf(big)}, 'R', 'R', RV, 'anova(glm(yb ~ %s, binomial), glm(yb ~ %s, binomial), test = "Chisq")' % (rf(small), rf(big)),
        {'likelihood-ratio chi-square': (o['dev'], tol(1e-7, 1e-9)), 'df': o['df'], 'p': (o['p'], tol(1e-7, 1e-10))}, 'glmCompare', [{'response': 'yb', 'terms': small, 'family': 'binomial'}, {'response': 'yb', 'terms': big, 'family': 'binomial'}, D],
        {'likelihood-ratio chi-square': 'statistic', 'df': 'df', 'p': 'p'}, module=CALL, script=SC))
    lr = {'small': {'logLik': o['l1'], 'npar': o['k1'], 'n': n}, 'big': {'logLik': o['l2'], 'npar': o['k2'], 'n': n}}
    c832.append(case('likelihood.ratio.from.logliks.' + tag, 'likelihood-ratio test from two maximised log-likelihoods and their numbers of parameters (the log-likelihoods are those of the two logistic fits in R)', lr, 'R', 'R, lmtest', rver('lmtest'), 'lmtest::lrtest(g1, g2)',
        {'chi-square': o['chi'], 'df': o['k2'] - o['k1'], 'p': o['pl']}, 'likelihood-ratio-test', [lr, {}], {'chi-square': 'statistic', 'df': 'df', 'p': 'p'}, script=SC))

if __name__ == '__main__':
    write('13.5', 'Wilson, Clopper-Pearson, Poisson rate', c135); write('13.6', 'Risk difference, Newcombe', c136); write('13.7', 'Cochran-Armitage', c137); write('13.11', 'Cage as unit, yes/no', c1311)
    write('4.1', 'TOST', c41); write('5.3', 'Dunnett exact', c53); write('5.7', 'Fixed-sequence', c57); write('8.34', 'Compare two correlations', c834); write('8.32', 'Compare two models', c832)
