# 2.9 nested t and nested one-way, 7.5 linear mixed model with Kenward-Roger, 7.9 variance components and ICC,
# 3.7 block fixed or random, 3.19 between-within ANOVA (error strata), 2.15 Brunner-Munzel, 6.2 Cohen d, Hedges g, d_z.
import random
from refkit import *
CALL = 'engine/reference/call.mjs'
OPT = {'response': 'y', 'group': 'g', 'holder': 'h'}
def nested(groups, holders, rows, seed, sd_h=1.2, sd_e=0.7, shift=1.0):
    rnd = random.Random(seed); y, g, h = [], [], []; k = 0
    for gi in range(groups):
        for _ in range(holders[gi]):
            k += 1; u = rnd.gauss(0, sd_h)
            for _ in range(rows if isinstance(rows, int) else rows[(k - 1) % len(rows)]):
                y.append(round(6 + shift * gi + u + rnd.gauss(0, sd_e), 3)); g.append('g%d' % gi); h.append('h%02d' % k)
    return {'y': y, 'g': g, 'h': h}
N2 = nested(2, [4, 4], 3, 11); N2b = nested(2, [5, 3], 4, 12); N3 = nested(3, [4, 4, 3], 3, 13); NU = nested(2, [5, 5], [2, 3, 4], 14)
SING = nested(2, [4, 4], 3, 15, sd_h=0.0)
LME = rver('lme4', 'pbkrtest', 'emmeans')
RKR = '''suppressPackageStartupMessages({library(lme4); library(pbkrtest); library(emmeans)})
d <- data.frame(y = y, g = factor(g), h = factor(h)); m <- lmer(y ~ g + (1 | h), d, REML = TRUE, control = lmerControl(optCtrl = list(xtol_abs = 1e-10, ftol_abs = 1e-12)))
p <- as.data.frame(summary(pairs(emmeans(m, "g", lmer.df = "kenward-roger"), reverse = TRUE, adjust = "none"), infer = TRUE))
k <- KRmodcomp(m, update(m, . ~ . - g))$stats; v <- as.data.frame(VarCorr(m))
hm <- aggregate(y ~ h + g, d, mean); tt <- if (nlevels(d$g) == 2) t.test(y ~ g, hm, var.equal = TRUE) else NULL
out <- list(est = p$estimate, se = p$SE, df = p$df, t = p$t.ratio, p = p$p.value, lo = p$lower.CL, hi = p$upper.CL, F = k$Fstat, ddf = k$ddf, pF = k$p.value,
  vh = v$vcov[1], ve = v$vcov[2], icc = v$vcov[1] / sum(v$vcov), logLik = as.numeric(logLik(m)), b = unname(fixef(m)), singular = isSingular(m),
  tmeans = if (is.null(tt)) NA else unname(-tt$statistic), dfmeans = if (is.null(tt)) NA else unname(tt$parameter), pmeans = if (is.null(tt)) NA else tt$p.value)'''
T5 = tol(1e-5, 1e-7)   # lmer's optimiser stops near 1e-7 in the variance components
def kr(d):
    o = r(RKR, **d)
    for k in ('est', 'se', 'df', 't', 'p', 'lo', 'hi', 'b'): o[k] = L(o[k])
    return o
c29, c75, c79 = [], [], []
for tag, d in [('balanced', N2), ('holders.5.and.3', N2b)]:
    o = kr(d)
    c29.append(case('nestedT.kr.' + tag, 'nested t: difference between groups with holders as the unit (REML, Kenward-Roger)', d, 'R', 'R, lme4, pbkrtest, emmeans', LME,
        'emmeans(lmer(y ~ g + (1 | h)), "g", lmer.df = "kenward-roger"), pairs', {'difference': (o['est'][0], T5), 'se': (o['se'][0], T5), 'df': (o['df'][0], tol(1e-4)), 't': (o['t'][0], T5), 'p': (o['p'][0], T5), 'lower': (o['lo'][0], T5), 'upper': (o['hi'][0], T5)},
        'holders', [d, OPT], {'difference': 'effect.estimate', 'se': 'effect.se', 'df': 'test.df', 't': 'test.value', 'p': 'test.p', 'lower': 'effect.ci.0', 'upper': 'effect.ci.1'}, script='batch2.py'))
    c29.append(case('nestedT.holder.means.' + tag, 'nested t: Student t on the holder means (equal rows per holder: the same test)', d, 'R', 'R', rver(), 't.test(y ~ g, aggregate(y ~ h + g, d, mean), var.equal = TRUE)',
        {'t': (o['tmeans'], T5), 'df': (o['dfmeans'], tol(1e-4)), 'p': (o['pmeans'], T5)}, 'holders', [d, OPT], {'t': 'test.value', 'df': 'test.df', 'p': 'test.p'}, script='batch2.py'))
o = kr(N3)
c29.append(case('nested.one-way.kr', 'nested one-way: F for three groups with holders as the unit (Kenward-Roger), and each pair', N3, 'R', 'R, lme4, pbkrtest, emmeans', LME, 'pbkrtest::KRmodcomp(lmer(y ~ g + (1 | h)), lmer(y ~ 1 + (1 | h)))',
    {'F': (o['F'], T5), 'denominator df': (o['ddf'], tol(1e-4)), 'p': (o['pF'], T5), 'pair 1 difference': (o['est'][0], T5), 'pair 1 se': (o['se'][0], T5), 'pair 1 p': (o['p'][0], T5)},
    'holders', [N3, OPT], {'F': 'test.value', 'denominator df': 'test.df.1', 'p': 'test.p', 'pair 1 difference': 'effect.pairs.0.estimate', 'pair 1 se': 'effect.pairs.0.se', 'pair 1 p': 'effect.pairs.0.p'}, script='batch2.py'))
for tag, d in [('balanced', N2), ('three.groups', N3)]:
    o = kr(d)
    c75.append(case('lmm.fit.' + tag, 'linear mixed model, REML: fixed coefficients, log-likelihood, variance components', d, 'R', 'R, lme4', LME, 'lmer(y ~ g + (1 | h), REML = TRUE): fixef, logLik, VarCorr',
        {'intercept': (o['b'][0], T5), 'coefficient 2': (o['b'][1], T5), 'REML log-likelihood': (o['logLik'], T5), 'holder variance': (o['vh'], tol(1e-4, 1e-7)), 'residual variance': (o['ve'], tol(1e-4, 1e-7))},
        'holders', [d, OPT], {'intercept': 'fit.coefficients.0', 'coefficient 2': 'fit.coefficients.1', 'REML log-likelihood': 'fit.logLik', 'holder variance': 'varianceComponents.0.variance', 'residual variance': 'varianceComponents.1.variance'}, script='batch2.py'))
o = kr(N2b)
c75.append(case('lmm.kr.unequal', 'Kenward-Roger standard error, df, t and P of the group difference (5 and 3 holders)', N2b, 'R', 'R, lme4, pbkrtest, emmeans', LME, 'emmeans(m, "g", lmer.df = "kenward-roger"); pbkrtest',
    {'se': (o['se'][0], T5), 'df': (o['df'][0], tol(1e-4)), 't': (o['t'][0], T5), 'p': (o['p'][0], T5)}, 'holders', [N2b, OPT], {'se': 'effect.se', 'df': 'test.df', 't': 'test.value', 'p': 'test.p'}, script='batch2.py'))
o = kr(SING)
assert o['singular'], 'the singular case must be singular in lme4'
c75.append(case('lmm.singular', 'a fit on the boundary (holder variance 0; lme4 isSingular TRUE): the variance components and the coefficients', SING, 'R', 'R, lme4', LME, 'lmer(y ~ g + (1 | h)); isSingular(m) is TRUE; VarCorr, fixef',
    {'holder variance': (o['vh'], tol(0, 1e-6)), 'residual variance': (o['ve'], tol(1e-5)), 'coefficient 2': (o['b'][1], T5)}, 'holders', [SING, OPT],
    {'holder variance': 'varianceComponents.0.variance', 'residual variance': 'varianceComponents.1.variance', 'coefficient 2': 'fit.coefficients.1'}, script='batch2.py'))
for tag, d in [('balanced', N2), ('three.groups', N3), ('rows.differ', NU)]:
    o = kr(d)
    c79.append(case('variance.components.' + tag, 'variance between holders, within holders, and the intraclass correlation (REML)', d, 'R', 'R, lme4', LME, 'as.data.frame(VarCorr(lmer(y ~ g + (1 | h))))$vcov; ICC = holder / (holder + residual)',
        {'holder variance': (o['vh'], tol(1e-4, 1e-7)), 'residual variance': (o['ve'], tol(1e-4, 1e-7)), 'ICC': (o['icc'], tol(1e-4, 1e-7))}, 'holders', [d, OPT],
        {'holder variance': 'varianceComponents.0.variance', 'residual variance': 'varianceComponents.1.variance', 'ICC': 'icc.estimate'}, script='batch2.py'))
# ICC of raters (Shrout and Fleiss 1979 data, and a set with a missing-free 3 x 8 table)
PSY = rver('psych')
for tag, cols in [('shrout.fleiss', [[9, 6, 8, 7, 10, 6], [2, 1, 4, 1, 5, 2], [5, 3, 6, 2, 6, 4], [8, 2, 8, 6, 9, 7]]), ('three.raters', [[4.1, 5.0, 6.2, 3.3, 7.9, 5.5, 6.1, 4.4], [4.4, 5.6, 6.0, 3.9, 8.4, 5.2, 6.8, 4.1], [3.6, 5.1, 6.9, 3.0, 7.2, 5.9, 6.0, 4.9]])]:
    o = r('suppressPackageStartupMessages(library(psych)); i <- ICC(t(cols), lmer = FALSE)$results; out <- list(icc = i$ICC, lo = i$`lower bound`, hi = i$`upper bound`, F = i$F, p = i$p)', cols=cols)
    c79.append(case('icc.raters.' + tag, 'intraclass correlation of raters: ICC(2,1), ICC(3,1), ICC(2,k) with intervals and F', {'raters (columns)': cols}, 'R', 'R, psych', PSY, 'psych::ICC(x, lmer = FALSE)$results rows ICC2, ICC3, ICC2k',
        {'ICC(2,1)': o['icc'][1], 'ICC(2,1) lower': o['lo'][1], 'ICC(2,1) upper': o['hi'][1], 'ICC(3,1)': o['icc'][2], 'ICC(3,1) lower': o['lo'][2], 'ICC(3,1) upper': o['hi'][2], 'ICC(2,k)': o['icc'][4], 'F': o['F'][1], 'p': o['p'][1]},
        'icc', [[{'name': 'r%d' % (i + 1), 'values': c} for i, c in enumerate(cols)], {}],
        {'ICC(2,1)': 'forms.agreement_single.estimate', 'ICC(2,1) lower': 'forms.agreement_single.ci.0', 'ICC(2,1) upper': 'forms.agreement_single.ci.1', 'ICC(3,1)': 'forms.consistency_single.estimate', 'ICC(3,1) lower': 'forms.consistency_single.ci.0',
         'ICC(3,1) upper': 'forms.consistency_single.ci.1', 'ICC(2,k)': 'forms.agreement_average.estimate', 'F': 'forms.agreement_single.test.value', 'p': 'forms.agreement_single.test.p'}, tolerance=tol(1e-7, 1e-10), script='batch2.py'))

# ---- 3.7 block fixed or random ----------------------------------------------------------------------------------------
RC = {'block': sum(([b] * 4 for b in ['b1', 'b2', 'b3', 'b4', 'b5']), []), 'trt': ['T1', 'T2', 'T3', 'T4'] * 5, 'y': [13.2, 13.34, 14.41, 13.31, 13.27, 13.93, 14.92, 13.36, 12.28, 13.14, 13.34, 11.2, 12.23, 12.6, 13.5, 11.78, 11.48, 12.02, 12.63, 11.88]}
RC3 = {'block': sum(([b] * 3 for b in ['b1', 'b2', 'b3']), []), 'trt': ['T1', 'T2', 'T3'] * 3, 'y': [21.5, 24.1, 27.9, 18.2, 22.8, 23.3, 25.0, 26.4, 31.7]}   # edge: three blocks only
c37 = []
for tag, d in [('five.blocks', RC), ('three.blocks', RC3)]:
    o = r('''suppressPackageStartupMessages({library(lme4); library(pbkrtest); library(emmeans)}); d <- data.frame(y = y, trt = factor(trt), block = factor(block))
a <- anova(lm(y ~ block + trt, d)); m <- lmer(y ~ trt + (1 | block), d); k <- KRmodcomp(m, update(m, . ~ . - trt))$stats; v <- as.data.frame(VarCorr(m)); e <- as.data.frame(emmeans(m, "trt", lmer.df = "kenward-roger"))
out <- list(Ft = a["trt", "F value"], pt = a["trt", "Pr(>F)"], Fb = a["block", "F value"], pb = a["block", "Pr(>F)"], mse = a["Residuals", "Mean Sq"], F = k$Fstat, ddf = k$ddf, p = k$p.value, vb = v$vcov[1], ve = v$vcov[2], m1 = e$emmean[1], se1 = e$SE[1], df1 = e$df[1])''', **d)
    c37.append(case('block.fixed.' + tag, 'randomised blocks, block as a fixed term: F and P of treatment and of block, residual mean square', d, 'R', 'R', rver(), 'anova(lm(y ~ block + trt))',
        {'treatment F': o['Ft'], 'treatment p': o['pt'], 'block F': o['Fb'], 'block p': o['pb'], 'residual mean square': o['mse']}, 'rcbd', [d, {}],
        {'treatment F': 'trt.F', 'treatment p': 'trt.p', 'block F': 'block.F', 'block p': 'block.p', 'residual mean square': 'mse'}, module=CALL, script='batch2.py'))
    c37.append(case('block.random.' + tag, 'randomised blocks, block as a random term (REML, Kenward-Roger): F, df and P of treatment, variance components, first mean with its standard error and df', d, 'R', 'R, lme4, pbkrtest, emmeans', LME,
        'm <- lmer(y ~ trt + (1 | block)); KRmodcomp; VarCorr; emmeans(m, "trt", lmer.df = "kenward-roger")',
        {'treatment F': (o['F'], T5), 'denominator df': (o['ddf'], T5), 'treatment p': (o['p'], T5), 'block variance': (o['vb'], tol(1e-4)), 'residual variance': (o['ve'], tol(1e-4)), 'mean 1': (o['m1'], T5), 'mean 1 se': (o['se1'], tol(1e-4)), 'mean 1 df': (o['df1'], tol(1e-3))},
        'rcbd', [d, {'random': True}], {'treatment F': 'trt.F', 'denominator df': 'trt.ddf', 'treatment p': 'trt.p', 'block variance': 'variance.block', 'residual variance': 'variance.residual', 'mean 1': 'means.0.estimate', 'mean 1 se': 'means.0.se', 'mean 1 df': 'means.0.df'}, module=CALL, script='batch2.py'))

# ---- 3.19 between-within (split plot in time) -------------------------------------------------------------------------
def bw(na, nb, seed):
    rnd = random.Random(seed); y, G, T, S = [], [], [], []; s = 0
    for g, n in (('a', na), ('b', nb)):
        for _ in range(n):
            s += 1; u = rnd.gauss(0, 1.0)
            for ti, t in enumerate(['t1', 't2', 't3']):
                y.append(round(6 + u + ti * (1.0 if g == 'a' else 2.4) + rnd.gauss(0, 0.8), 2)); G.append(g); T.append(t); S.append('s%02d' % s)
    return {'y': y, 'G': G, 'T': T, 'S': S}
c319 = []
for tag, d in [('balanced', bw(4, 4, 21)), ('groups.5.and.3', bw(5, 3, 22))]:
    o = r('''d <- data.frame(y = y, G = factor(G), T = factor(T), S = factor(S)); s <- summary(aov(y ~ G * T + Error(S), d)); b <- s[[1]][[1]]; w <- s[[2]][[1]]
out <- list(FG = b[1, "F value"], pG = b[1, "Pr(>F)"], ssG = b[1, "Sum Sq"], dfe1 = b[2, "Df"], FT = w[1, "F value"], pT = w[1, "Pr(>F)"], FGT = w[2, "F value"], pGT = w[2, "Pr(>F)"], ssGT = w[2, "Sum Sq"], dfe2 = w[3, "Df"], mse2 = w[3, "Mean Sq"])''', **d)
    c319.append(case('between.within.aov.' + tag, 'mixed between-within ANOVA: group tested between subjects, time and group by time within subjects (error strata, no sphericity correction)', d, 'R', 'R', rver(), 'summary(aov(y ~ G * T + Error(S)))',
        {'group F': o['FG'], 'group p': o['pG'], 'group SS': o['ssG'], 'subject error df': o['dfe1'], 'time F': o['FT'], 'time p': o['pT'], 'group:time F': o['FGT'], 'group:time p': o['pGT'], 'group:time SS': o['ssGT'], 'within error df': o['dfe2'], 'within error mean square': o['mse2']},
        'splitPlotAov', [{'response': 'y', 'terms': ['G', 'T', 'G:T'], 'error': 'S'}, d],
        {'group F': 'strata.0.rows.0.F', 'group p': 'strata.0.rows.0.p', 'group SS': 'strata.0.rows.0.ss', 'subject error df': 'strata.0.residual.df', 'time F': 'strata.1.rows.0.F', 'time p': 'strata.1.rows.0.p', 'group:time F': 'strata.1.rows.1.F',
         'group:time p': 'strata.1.rows.1.p', 'group:time SS': 'strata.1.rows.1.ss', 'within error df': 'strata.1.residual.df', 'within error mean square': 'strata.1.residual.ms'}, module=CALL, tolerance=tol(1e-8, 1e-10), script='batch2.py'))

# ---- 2.15 Brunner-Munzel ----------------------------------------------------------------------------------------------
A = [4.1, 5.2, 6.3, 7.5, 4.8, 6.9]; B = [7.2, 9.9, 8.1, 6.6, 9.4, 8.8, 7.7]
c215 = []
for tag, x, y in [('ordinary', A, B), ('ties.five.point', [1, 2, 2, 3, 3, 3, 4, 5, 2, 3], [2, 3, 4, 4, 5, 5, 3, 4, 5, 1, 4]), ('n3.and.9', [2.2, 3.9, 3.1], [3.0, 4.4, 5.1, 2.9, 6.3, 5.8, 4.9, 3.6, 7.0])]:
    o = r('suppressPackageStartupMessages(library(brunnermunzel)); b <- brunnermunzel.test(x, y); out <- list(est = unname(b$estimate), lo = b$conf.int[1], hi = b$conf.int[2], df = unname(b$parameter), t = unname(b$statistic), p = b$p.value)', x=x, y=y)
    c215.append(case('brunner.munzel.' + tag, 'Brunner-Munzel: P(X < Y) + P(X = Y) / 2 with its t interval and Satterthwaite df', {'x': x, 'y': y}, 'R', 'R, brunnermunzel', rver('brunnermunzel'), 'brunnermunzel::brunnermunzel.test(x, y)',
        {'estimate': o['est'], 'lower': o['lo'], 'upper': o['hi'], 'df': o['df']}, 'superiority', [y, x, {'level': 0.95, 'method': 'brunner_munzel_t'}], {'estimate': 'estimate', 'lower': 'ci.0', 'upper': 'ci.1', 'df': 'df'}, module=CALL, script='batch2.py'))
    c215[-1]['data']['statistic and P of the R test, for the record (Tally gives the interval, not this P)'] = [o['t'], o['p']]

# ---- 6.2 Cohen d, Hedges g, d_z ---------------------------------------------------------------------------------------
g = lambda *v: [{'name': 'g%d' % (i + 1), 'values': x} for i, x in enumerate(v)]
P1 = [4.1, 5.2, 6.3, 5.5, 4.8, 6.9]; P2 = [5.2, 5.9, 8.1, 5.6, 6.4, 6.8]
c62 = []
ES = rver('effectsize')
for tag, x, y in [('ordinary', A, B), ('unequal.n', [3, 3, 4, 5, 5, 5, 7], [5, 6, 6, 8, 9]), ('small.effect', [10.1, 12.3, 9.8, 11.4, 10.9, 12.0, 11.1, 9.5], [10.6, 12.1, 10.2, 11.9, 11.3, 12.4, 10.8, 10.0])]:
    o = r('suppressPackageStartupMessages(library(effectsize)); h <- hedges_g(y, x); out <- list(g = h$Hedges_g, lo = h$CI_low, hi = h$CI_high)', x=x, y=y)
    for fn in ('welch', 'student'):
        c62.append(case('hedges.g.%s.%s' % (fn, tag), "Hedges' g (pooled SD, exact correction) with its noncentral-t interval", {'groups': [x, y]}, 'R', 'R, effectsize', ES, 'effectsize::hedges_g(y, x)',
            {'g': o['g'], 'lower': (o['lo'], tol(1e-5)), 'upper': (o['hi'], tol(1e-5))}, fn, [g(x, y), {}], {'g': 'standardised.estimate', 'lower': 'standardised.ci.0', 'upper': 'standardised.ci.1'}, script='batch2.py'))
for tag, x, y in [('ordinary', P1, P2), ('n4', [12.0, 15.5, 11.2, 14.8], [13.1, 15.0, 13.9, 16.2])]:
    o = r('suppressPackageStartupMessages(library(effectsize)); h <- hedges_g(y, x, paired = TRUE); out <- list(g = h$Hedges_g, lo = h$CI_low, hi = h$CI_high)', x=x, y=y)
    c62.append(case('dz.paired.' + tag, 'd_z of paired values (mean difference over the SD of the differences, small-sample correction) with its noncentral-t interval', {'first': x, 'second': y}, 'R', 'R, effectsize', ES, 'effectsize::hedges_g(y, x, paired = TRUE)',
        {'d_z': o['g'], 'lower': (o['lo'], tol(1e-5)), 'upper': (o['hi'], tol(1e-5))}, 'pairedt', [g(x, y), {}], {'d_z': 'standardised.estimate', 'lower': 'standardised.ci.0', 'upper': 'standardised.ci.1'}, script='batch2.py'))

if __name__ == '__main__':
    write('2.9', 'Nested t, nested one-way', c29); write('7.5', 'Linear mixed model, KR, singular named', c75); write('7.9', 'Variance components, ICC', c79)
    write('3.7', 'Block fixed or random', c37); write('3.19', 'Mixed between-within ANOVA, GG', c319); write('2.15', 'Brunner-Munzel', c215); write('6.2', 'Cohen d, Hedges g, d_z', c62)
