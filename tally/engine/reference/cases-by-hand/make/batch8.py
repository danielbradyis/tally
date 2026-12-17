# 26.3 cluster design effect (sjstats), 26.5 correlated yes/no generator settings (bindata), 26.6 SD from paper summaries (metafor),
# 26.8 minimum detectable effect, cluster trial (PowerUpR 1.1.0, from the CRAN archive: the current one needs a newer R), 26.9 ICC and its interval (ICC).
from refkit import *
CALL = 'engine/reference/call.mjs'; SC = 'batch8.py'
c263 = []
for m, icc in [(20, 0.05), (5, 0.2), (1, 0.3), (250, 0.01), (12.5, 0.10)]:   # m = 1: no clustering, design effect 1
    o = r('suppressPackageStartupMessages(library(sjstats)); out <- list(deff = design_effect(n = m, icc = icc))', m=m, icc=icc)
    c263.append(case('design.effect.m.%g.icc.%g' % (m, icc), 'cluster design effect 1 + (m - 1) ICC, equal cluster sizes', {'m': m, 'icc': icc}, 'R', 'R, sjstats', rver('sjstats'), 'sjstats::design_effect(n = m, icc)',
        {'design effect': o['deff']}, 'power', ['designEffect', {'m': m, 'icc': icc}], {'design effect': 'deff'}, module=CALL, tolerance=tol(1e-12, 1e-12), script=SC))
c265 = []
for tag, p, rho in [('two.outcomes', [0.3, 0.6], [[1, 0.25], [0.25, 1]]), ('three.outcomes', [0.2, 0.5, 0.7], [[1, 0.3, 0.1], [0.3, 1, 0.2], [0.1, 0.2, 1]]), ('negative.rare', [0.05, 0.4], [[1, -0.1], [-0.1, 1]])]:
    o = r('''suppressPackageStartupMessages({library(bindata); library(psych)}); cp <- bincorr2commonprob(p, rho); k <- length(p); sg <- diag(k)
for (i in 1:(k - 1)) for (j in (i + 1):k) { t <- matrix(c(cp[i, j], p[i] - cp[i, j], p[j] - cp[i, j], 1 - p[i] - p[j] + cp[i, j]), 2); sg[i, j] <- sg[j, i] <- tetrachoric(t, correct = FALSE)$rho }
out <- list(cp = cp, sigma = sg)''', p=p, rho=rho)
    exp, read = {}, {}
    for i in range(len(p)):
        for j in range(i + 1, len(p)):
            exp['P(both yes), outcomes %d and %d' % (i + 1, j + 1)] = o['cp'][i][j]; read['P(both yes), outcomes %d and %d' % (i + 1, j + 1)] = 'expected.bothOne.%d.%d' % (i, j)
            exp['correlation of the underlying normals, outcomes %d and %d' % (i + 1, j + 1)] = (o['sigma'][i][j], tol(0, 2e-4)); read['correlation of the underlying normals, outcomes %d and %d' % (i + 1, j + 1)] = 'latentCorrelation.%d.%d' % (i, j)
    v = [{'name': 'v%d' % (i + 1), 'p': q} for i, q in enumerate(p)]
    c265.append(case('correlated.binary.settings.' + tag, 'correlated yes/no outcomes (Emrich and Piedmonte 1991): the joint probability of each pair and the correlation of the underlying normal values that gives it (the tetrachoric correlation of the 2 x 2 table of probabilities)', {'p': p, 'correlation': rho},
        'R', 'R, bindata, psych', rver('bindata', 'psych'), 'bindata::bincorr2commonprob(margprob, bincorr); psych::tetrachoric(2 x 2 table of the joint probabilities, correct = FALSE)$rho', exp, 'generate_correlated_binary', [{'variables': v, 'correlation': rho, 'n': 4, 'seed': 1}, {}], read, tolerance=tol(1e-10, 1e-12), script=SC))
c266 = []
TW = tol(1e-2)   # with a range, metafor uses Wan's formula (9) for xi(n) (a normal-score approximation); Tally uses the exact expected range of n normal values (Wan's Table 2): the two agree to about 0.6% at n = 9 and closer for larger n
for tag, a in [('n40', {'min': 2, 'q1': 5, 'median': 7, 'q3': 10, 'max': 19, 'n': 40}), ('n9', {'min': 11.2, 'q1': 14.0, 'median': 15.5, 'q3': 18.1, 'max': 22.4, 'n': 9}), ('n400', {'min': 0.4, 'q1': 2.2, 'median': 3.1, 'q3': 4.4, 'max': 9.8, 'n': 400})]:
    o = r('''suppressPackageStartupMessages(library(metafor)); f <- function(...) { x <- conv.fivenum(..., n = n, method = "wan", test = FALSE); c(x$mean, x$sd) }
out <- list(iqr = f(q1 = q1, median = median, q3 = q3), range = f(min = min, median = median, max = max), five = f(min = min, q1 = q1, median = median, q3 = q3, max = max))''', **a)
    c266.append(case('median.quartiles.' + tag, 'mean and SD from a median with quartiles (Wan et al. 2014, scenario C2)', a, 'R', 'R, metafor', rver('metafor'), 'metafor::conv.fivenum(q1, median, q3, n, method = "wan", test = FALSE)',
        {'mean': o['iqr'][0], 'SD': o['iqr'][1]}, 'planning', ['sdFromSummary', {'form': 'median_iqr', **{k: a[k] for k in ('q1', 'median', 'q3', 'n')}}], {'mean': 'mean', 'SD': 'sd'}, module=CALL, tolerance=tol(1e-9, 1e-12), script=SC))
    c266.append(case('median.range.' + tag, 'mean and SD from a median with the range (Wan et al. 2014, scenario S1; metafor approximates xi(n), Tally uses its exact value: compared at 1%)', a, 'R', 'R, metafor', rver('metafor'), 'metafor::conv.fivenum(min, median, max, n, method = "wan", test = FALSE)',
        {'mean': o['range'][0], 'SD': (o['range'][1], TW)}, 'planning', ['sdFromSummary', {'form': 'median_range', **{k: a[k] for k in ('min', 'median', 'max', 'n')}}], {'mean': 'mean', 'SD': 'sd'}, module=CALL, tolerance=tol(1e-9, 1e-12), script=SC))
    c266.append(case('median.range.quartiles.' + tag, 'mean and SD from the five-number summary (Wan et al. 2014, scenario C3; the range part compared at 1% as above)', a, 'R', 'R, metafor', rver('metafor'), 'metafor::conv.fivenum(min, q1, median, q3, max, n, method = "wan", test = FALSE)',
        {'mean': o['five'][0], 'SD': (o['five'][1], TW)}, 'planning', ['sdFromSummary', {'form': 'median_range_iqr', **a}], {'mean': 'mean', 'SD': 'sd'}, module=CALL, tolerance=tol(1e-9, 1e-12), script=SC))
c268 = []
for tag, a in [('no.covariates', dict(J=40, n=25, icc=0.15)), ('pretest.at.both.levels', dict(J=24, n=18, icc=0.2, r2School=0.5, r2Pupil=0.3, P=0.4, schoolCovariates=1)), ('few.schools', dict(J=6, n=60, icc=0.05)), ('power.90.alpha.01', dict(J=80, n=10, icc=0.25, r2School=0.6, power=0.9, alpha=0.01, schoolCovariates=1))]:
    o = r('''suppressPackageStartupMessages(library(PowerUpR)); invisible(capture.output(m <- mdes.cra2(power = pw, alpha = al, two.tailed = TRUE, rho2 = icc, p = P, g2 = g, r21 = r1, r22 = r2, n = n, J = J)))
out <- list(mdes = m$mdes[1], df = m$df)''', pw=a.get('power', 0.8), al=a.get('alpha', 0.05), icc=a['icc'], P=a.get('P', 0.5), g=a.get('schoolCovariates', 0), r1=a.get('r2Pupil', 0), r2=a.get('r2School', 0), n=a['n'], J=a['J'])
    c268.append(case('mdes.cluster.' + tag, 'minimum detectable effect size of a cluster-randomised trial (schools assigned), with the share of variance explained at school and pupil level', a, 'R', 'R, PowerUpR', rver('PowerUpR'),
        'PowerUpR::mdes.cra2(power, alpha, two.tailed = TRUE, rho2, p, g2, r21, r22, n, J)', {'minimum detectable effect size': o['mdes'], 'df': o['df']}, 'power', ['mdesCluster', a], {'minimum detectable effect size': 'mdes', 'df': 'df'}, module=CALL, tolerance=tol(1e-8, 1e-10), script=SC))
c269 = []
for tag, y, lev in [('five.groups.unequal', [[4.1, 5.2, 6.0], [7.2, 6.6, 8.1, 7.7], [5.0, 5.9, 4.4], [9.1, 8.2, 7.9, 8.8, 9.5], [6.1, 5.5]], 0.95),
                    ('equal.groups', [[10.2, 11.4, 9.9, 10.8], [12.5, 13.1, 12.0, 11.7], [9.1, 10.0, 9.6, 8.8], [11.0, 11.9, 12.3, 10.5], [13.3, 12.2, 12.9, 13.8], [10.1, 9.4, 10.9, 10.3]], 0.95),
                    ('three.groups.level.90', [[5.1, 7.9, 6.2, 4.4, 8.8], [9.0, 8.2, 10.7], [7.4, 6.9, 5.8, 8.1, 6.6, 7.0, 5.5]], 0.90)]:
    o = r('suppressPackageStartupMessages(library(ICC)); if (is.matrix(y)) y <- split(y, row(y)); dat <- data.frame(grp = factor(rep(seq_along(y), sapply(y, length))), val = unlist(y)); i <- ICCest(grp, val, dat, alpha = 1 - lev, CI.type = "THD"); out <- list(icc = i$ICC, lo = i$LowerCI, hi = i$UpperCI, k = i$k)', y=y, lev=lev)
    c269.append(case('icc.range.' + tag, 'intraclass correlation from a one-way layout with its interval from the ANOVA F and the size n0 (the form the ICC package labels THD), level %g' % lev, {'groups': y, 'level': lev}, 'R', 'R, ICC', rver('ICC'),
        'ICC::ICCest(g, y, alpha, CI.type = "THD")', {'ICC': o['icc'], 'lower': o['lo'], 'upper': o['hi'], 'group size n0': o['k']}, 'power', ['iccRange', {'y': y, 'conf': lev, 'interval': 'searle_n0'}],
        {'ICC': 'icc', 'lower': 'lower', 'upper': 'upper', 'group size n0': 'groupSize'}, module=CALL, tolerance=tol(1e-9, 1e-12), script=SC))
if __name__ == '__main__':
    write('26.3', 'Cluster design effect', c263); write('26.5', 'Simulated data generators', c265); write('26.6', 'Mean and SD from paper summaries', c266); write('26.8', 'Minimum detectable effect, cluster', c268); write('26.9', 'ICC sensitivity range', c269)
