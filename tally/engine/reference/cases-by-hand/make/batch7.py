# 15.1 scoring and Cronbach alpha (psych), 15.3 omega (lavaan, semTools) and split-half (psych), 15.9 item analysis (psych).
import random, math
from refkit import *
SC = 'batch7.py'; PSY = rver('psych')
def likert(n, loads, seed, lo=1, hi=5, flip=()):
    rnd = random.Random(seed); rows = []
    for _ in range(n):
        f = rnd.gauss(0, 1); row = []
        for j, l in enumerate(loads):
            v = min(hi, max(lo, round((lo + hi) / 2 + 1.1 * (l * f + math.sqrt(1 - l * l) * rnd.gauss(0, 1)))))
            row.append(lo + hi - v if j in flip else v)
        rows.append(row)
    return rows
Q1 = likert(60, [.8, .7, .6, .75, .65, .5], 131); Q2 = likert(40, [.7, .6, .65, .5], 134, flip=(1, 3)); Q3 = likert(200, [.5, .55, .6, .45, .7, .65, .6, .5], 133, lo=0, hi=1)   # Q3: right or wrong items
c151, c153, c159 = [], [], []
for tag, rows, rev, lo, hi in [('six.items', Q1, [], 1, 5), ('two.reverse.keyed', Q2, [1, 3], 1, 5), ('right.or.wrong', Q3, [], 0, 1)]:
    k = len(rows[0]); keys = [-1 if j in rev else 1 for j in range(k)]
    opt = {'reverse': rev, 'scaleMin': lo, 'scaleMax': hi} if rev else {}
    o = r('''suppressPackageStartupMessages(library(psych)); x <- as.data.frame(rows); names(x) <- paste0("i", seq_len(ncol(x)))
s <- scoreItems(keys, x, totals = FALSE, min = lo, max = hi); t <- scoreItems(keys, x, totals = TRUE, min = lo, max = hi); xr <- as.data.frame(reverse.code(keys, x, mini = lo, maxi = hi)); a <- alpha(xr)
sh <- splitHalf(xr, covar = TRUE)
out <- list(mean = as.numeric(s$scores[1:5]), sum = as.numeric(t$scores[1:5]), alpha = a$total$raw_alpha, std = a$total$std.alpha, avr = a$total$average_r, fl = a$feldt$lower.ci[[1]], fu = a$feldt$upper.ci[[1]],
  rawr = a$item.stats$raw.r, rdrop = a$item.stats$r.drop, imean = a$item.stats$mean, isd = a$item.stats$sd, adrop = a$alpha.drop$raw_alpha, shmax = sh$maxrb, shmin = sh$minrb, shmean = sh$meanr)''', rows=rows, keys=keys, lo=lo, hi=hi)
    exp = {}; read = {}
    for i in range(5):
        exp['respondent %d mean score' % (i + 1)] = o['mean'][i]; read['respondent %d mean score' % (i + 1)] = 'scores.%d.mean' % i
        exp['respondent %d sum score' % (i + 1)] = o['sum'][i]; read['respondent %d sum score' % (i + 1)] = 'scores.%d.sum' % i
    c151.append(case('scoring.' + tag, 'scale scores of the first five respondents: mean and sum of the items, reverse-keyed items turned round', {'rows': rows, 'reverse-keyed items (0-based)': rev, 'scale': [lo, hi]}, 'R', 'R, psych', PSY,
        'psych::scoreItems(keys, x, totals = FALSE | TRUE, min, max)$scores', exp, 'scale_scores', [{'rows': rows}, opt], read, tolerance=tol(1e-10, 1e-12), script=SC))
    c151.append(case('cronbach.alpha.' + tag, "Cronbach's alpha, standardised alpha, mean inter-item correlation, Feldt interval", {'rows': rows, 'reverse-keyed items (0-based)': rev, 'scale': [lo, hi]}, 'R', 'R, psych', PSY,
        'psych::alpha(psych::reverse.code(keys, x, mini, maxi))$total (raw_alpha, std.alpha, average_r); $feldt', {'alpha': o['alpha'], 'standardised alpha': o['std'], 'mean inter-item correlation': o['avr'], 'Feldt lower': o['fl'], 'Feldt upper': o['fu']},
        'cronbach_alpha', [{'rows': rows}, opt], {'alpha': 'alpha', 'standardised alpha': 'alphaStandardized', 'mean inter-item correlation': 'meanInterItemCorrelation', 'Feldt lower': 'interval.lower', 'Feldt upper': 'interval.upper'}, tolerance=tol(1e-9, 1e-12), script=SC))
    exp, read = {'alpha': o['alpha']}, {'alpha': 'alpha'}
    for j in range(k):
        for nm, key, path in (('mean', 'imean', 'mean'), ('SD', 'isd', 'sd'), ('item-total correlation', 'rawr', 'itemTotal'), ('item-rest correlation', 'rdrop', 'itemRest'), ('alpha if deleted', 'adrop', 'alphaIfDeleted')):
            exp['item %d %s' % (j + 1, nm)] = o[key][j]; read['item %d %s' % (j + 1, nm)] = 'items.%d.%s' % (j, path)
    c159.append(case('item.analysis.' + tag, 'item analysis: mean, SD, item-total and item-rest correlation of each item, alpha with the item left out', {'rows': rows, 'reverse-keyed items (0-based)': rev, 'scale': [lo, hi]}, 'R', 'R, psych', PSY,
        'psych::alpha(psych::reverse.code(keys, x, mini, maxi)): $item.stats (mean, sd, raw.r, r.drop), $alpha.drop$raw_alpha', exp, 'item_analysis', [{'rows': rows}, opt], read, tolerance=tol(1e-9, 1e-12), script=SC))
    if k % 2 == 0:
        c153.append(case('split.half.' + tag, 'split-half reliability over every split into two equal halves: largest, smallest and mean (Guttman form, 4 cov(a, b) / var(total))', {'rows': rows, 'reverse-keyed items (0-based)': rev, 'scale': [lo, hi]}, 'R', 'R, psych', PSY,
            'psych::splitHalf(x, covar = TRUE): maxrb, minrb, meanr', {'largest': o['shmax'], 'smallest': o['shmin'], 'mean': o['shmean']}, 'split_half', [{'rows': rows}, opt],
            {'largest': 'allSplits.guttman.max', 'smallest': 'allSplits.guttman.min', 'mean': 'allSplits.guttman.mean'}, tolerance=tol(1e-9, 1e-12), script=SC))
    # omega of one common factor by maximum likelihood (not for the 0/1 items: Tally and lavaan would both treat them as continuous, kept out here)
    if hi > 1:
        o2 = r('''suppressPackageStartupMessages({library(psych); library(lavaan); library(semTools)}); x <- as.data.frame(reverse.code(keys, as.data.frame(rows), mini = lo, maxi = hi)); names(x) <- paste0("i", seq_len(ncol(x)))
mod <- paste("F =~", paste(names(x), collapse = " + ")); ct <- list(rel.tol = 1e-14, iter.max = 10000); f <- cfa(mod, x, std.lv = TRUE, control = ct); fs <- cfa(mod, as.data.frame(scale(x)), std.lv = TRUE, control = ct)
out <- list(omega = as.numeric(compRelSEM(f, obs.var = FALSE)), std = as.numeric(compRelSEM(fs, obs.var = FALSE)), minpsi = min(diag(lavInspect(fs, "est")$theta)))''', rows=rows, keys=keys, lo=lo, hi=hi)
        if o2['minpsi'] <= 0.01: print('omega not stored for', tag, ': a boundary solution (Tally keeps uniquenesses at 0.005 or more, lavaan does not)'); continue
        c153.append(case('omega.' + tag, "McDonald's omega of one common factor fitted by maximum likelihood, on the items' own scale and standardised", {'rows': rows, 'reverse-keyed items (0-based)': rev, 'scale': [lo, hi]}, 'R', 'R, lavaan, semTools', rver('lavaan', 'semTools'),
            'semTools::compRelSEM(lavaan::cfa("F =~ i1 + ...", x, std.lv = TRUE), obs.var = FALSE); the same on scale(x)', {'omega': (o2['omega'], tol(2e-6)), 'omega standardised': (o2['std'], tol(2e-6))}, 'mcdonald_omega', [{'rows': rows}, opt],
            {'omega': 'omega', 'omega standardised': 'omegaStandardized'}, script=SC))
if __name__ == '__main__':
    write('15.1', 'Scoring, omega, Cronbach alpha', c151); write('15.3', 'Omega, split-half', c153); write('15.9', 'Item analysis', c159)
