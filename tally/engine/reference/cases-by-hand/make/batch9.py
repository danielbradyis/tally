# 24.4 discrete-time event history (R glm), 7.18 MMRM (mmrm, emmeans), 18.17 NOEC by Dunnett (multcomp), 9.13 interaction (R lm, car, emmeans),
# 11.6 blot as block on logs (R lm, emmeans), 18.23 BACI (R lm), 17.11 EOF analysis as principal components of a time-by-place table (R prcomp).
import math, random
from refkit import *
CALL = 'engine/reference/call.mjs'; SC = 'batch9.py'; RV = rver()

# ---- 24.4 ------------------------------------------------------------------------------------------------------------
def dt(n, T, h0, beta, seed):
    rnd = random.Random(seed); time, event, trt, age = [], [], [], []
    for i in range(n):
        g = i % 2; a = round(rnd.gauss(0, 1), 2); t = T; e = 0
        for k in range(1, T + 1):
            h = 1 / (1 + math.exp(-(math.log(h0 / (1 - h0)) + beta * g + 0.3 * a + 0.1 * k)))
            if rnd.random() < h: t, e = k, 1; break
            if rnd.random() < 0.05: t, e = k, 0; break
        time.append(t); event.append(e); trt.append(g); age.append(a)
    return {'time': time, 'event': event, 'x': {'trt': trt, 'age': age}}
c244 = []
for tag, d, link in [('logit', dt(120, 5, 0.15, 0.6, 151), 'logit'), ('cloglog', dt(120, 5, 0.15, 0.6, 151), 'cloglog'), ('logit.small', dt(30, 4, 0.25, -0.8, 152), 'logit')]:
    o = r('''pp <- do.call(rbind, lapply(seq_along(time), function(i) data.frame(period = 1:time[i], event = c(rep(0, time[i] - 1), event[i]), trt = trt[i], age = age[i])))
m <- glm(event ~ 0 + factor(period) + trt + age, binomial(link = lk), pp, control = glm.control(epsilon = 1e-12, maxit = 100)); s <- coef(summary(m))
out <- list(rows = nrow(pp), b = unname(s[c("trt", "age"), 1]), se = unname(s[c("trt", "age"), 2]), p = unname(s[c("trt", "age"), 4]), tb = unname(s[grep("period", rownames(s)), 1]), tse = unname(s[grep("period", rownames(s)), 2]))''',
          time=d['time'], event=d['event'], trt=d['x']['trt'], age=d['x']['age'], lk=link)
    exp = {'person-period rows': o['rows']}; read = {'person-period rows': 'personPeriods'}
    for i, nm in enumerate(['trt', 'age']):
        exp['coefficient ' + nm] = o['b'][i]; read['coefficient ' + nm] = 'coefficients.%d.coef' % i
        exp['se ' + nm] = o['se'][i]; read['se ' + nm] = 'coefficients.%d.se' % i
        exp['p ' + nm] = o['p'][i]; read['p ' + nm] = 'coefficients.%d.p' % i
    for i in range(len(o['tb'])):
        exp['period %d coefficient' % (i + 1)] = o['tb'][i]; read['period %d coefficient' % (i + 1)] = 'timeTerms.%d.coef' % i
        exp['period %d se' % (i + 1)] = o['tse'][i]; read['period %d se' % (i + 1)] = 'timeTerms.%d.se' % i
    c244.append(case('discrete.time.' + tag, 'discrete-time event history: one row per subject and period at risk, binomial model with a term for each period (%s link)' % link, d, 'R', 'R', RV,
        'glm(event ~ 0 + factor(period) + trt + age, binomial(link = "%s")) on the person-period rows' % link, exp, 'discrete_time', [d, {'link': link}], read, tolerance=tol(2e-6, 1e-8), script=SC))   # Tally's iteration stops near 1e-7

# ---- 7.18 MMRM -------------------------------------------------------------------------------------------------------
def long(n, visits, seed, miss=0.08):
    rnd = random.Random(seed); y, g, t, s = [], [], [], []
    for i in range(n):
        u = rnd.gauss(0, 1); grp = 'a' if i < n // 2 else 'b'
        for v in range(visits):
            if v > 0 and rnd.random() < miss: continue
            y.append(round(10 + 0.5 * v + (0.8 * v if grp == 'b' else 0) + u + rnd.gauss(0, 0.7 + 0.2 * v), 3)); g.append(grp); t.append('v%d' % v); s.append('s%02d' % i)
    return {'y': y, 'g': g, 't': t, 's': s}
c718 = []
O = {'response': 'y', 'group': 'g', 'time': 't', 'subject': 's'}
for tag, d in [('three.visits.missing', long(24, 3, 5)), ('four.visits.complete', long(30, 4, 161, miss=0)), ('three.visits.40.subjects', long(40, 3, 162, miss=0.15))]:
    nv = len(set(d['t']))
    o = r('''suppressPackageStartupMessages({library(mmrm); library(emmeans)}); dd <- data.frame(y = y, g = factor(g), t = factor(t), s = factor(s))
f <- mmrm(y ~ g * t + us(t | s), dd, method = "Kenward-Roger", vcov = "Kenward-Roger-Linear"); b <- coef(f); L <- matrix(0, sum(grepl(":", names(b))), length(b)); L[cbind(seq_len(nrow(L)), which(grepl(":", names(b))))] <- 1
i <- df_md(f, L); p <- as.data.frame(pairs(emmeans(f, ~ g | t), reverse = TRUE))
out <- list(F = i$f_stat, ddf = i$denom_df, p = i$p_val, est = p$estimate, se = p$SE, df = p$df, pp = p$p.value)''', **d)
    exp = {'group by time F': o['F'], 'denominator df': o['ddf'], 'p': o['p']}; read = {'group by time F': 'test.value', 'denominator df': 'test.df.1', 'p': 'test.p'}
    for v in range(nv):
        exp['difference at visit %d' % (v + 1)] = o['est'][v]; read['difference at visit %d' % (v + 1)] = 'effect.pairs.%d.estimate' % v
        exp['se at visit %d' % (v + 1)] = o['se'][v]; read['se at visit %d' % (v + 1)] = 'effect.pairs.%d.se' % v
        exp['df at visit %d' % (v + 1)] = (o['df'][v], tol(3e-4)); read['df at visit %d' % (v + 1)] = 'effect.pairs.%d.df' % v
        exp['p at visit %d' % (v + 1)] = o['pp'][v]; read['p at visit %d' % (v + 1)] = 'effect.pairs.%d.p' % v
    c718.append(case('mmrm.' + tag, 'mixed model for repeated measures, unstructured covariance, REML, Kenward-Roger (linear): group by visit F, and the group difference at each visit', d, 'R', 'R, mmrm, emmeans', rver('mmrm', 'emmeans'),
        'mmrm::mmrm(y ~ g * t + us(t | s), method = "Kenward-Roger", vcov = "Kenward-Roger-Linear"); mmrm::df_md(fit, interaction rows); emmeans::emmeans(fit, ~ g | t), pairs', exp, 'mmrm', [d, O], read, tolerance=tol(3e-4, 1e-7), script=SC))   # the two optimisers stop near 1e-5 of each other

# ---- 18.17 NOEC ------------------------------------------------------------------------------------------------------
c1817 = []
for tag, groups in [('effect.from.third', [(0, [10.1, 9.8, 10.4, 10.0]), (1, [9.9, 10.2, 9.7, 10.1]), (3, [9.1, 9.4, 8.8, 9.5]), (10, [7.2, 7.9, 7.5, 7.0])]),
                    ('no.effect', [(0, [5.2, 4.8, 5.5, 5.0, 4.9]), (0.5, [5.1, 5.3, 4.7, 5.2, 5.0]), (2, [4.9, 5.4, 5.0, 4.6, 5.1])]),
                    ('lowest.differs.unequal.n', [(0, [20.3, 21.1, 19.8, 20.6, 20.9, 20.0]), (2, [18.0, 17.4, 18.8, 17.9]), (4, [15.2, 16.1, 15.7, 14.9]), (8, [11.0, 12.2, 11.5, 10.8])])]:
    conc = [c for c, _ in groups]; vals = [v for _, v in groups]
    o = r('''suppressPackageStartupMessages(library(multcomp)); if (is.matrix(vals)) vals <- split(vals, row(vals)); dd <- data.frame(y = unlist(vals), g = factor(rep(conc, sapply(vals, length)), levels = conc)); m <- glht(aov(y ~ g, dd), linfct = mcp(g = "Dunnett"))
set.seed(1); s <- summary(m, test = adjusted("single-step", maxpts = 1e6, abseps = 1e-7)); p <- as.numeric(s$test$pvalues); sig <- p < 0.05; first <- if (any(sig)) min(which(sig)) else NA
out <- list(t = unname(s$test$tstat), p = p, diff = unname(s$test$coefficients), loec = if (is.na(first)) NA else conc[first + 1], noec = if (is.na(first)) conc[length(conc)] else if (first == 1) NA else conc[first])''', conc=conc, vals=vals)
    exp, read = {}, {}
    for i, c in enumerate(conc[1:]):
        exp['difference from control at %g' % c] = L(o['diff'])[i]; read['difference from control at %g' % c] = 'concentrations.%d.difference' % i
        exp['t at %g' % c] = L(o['t'])[i]; read['t at %g' % c] = 'concentrations.%d.t' % i
        exp['Dunnett P at %g' % c] = (L(o['p'])[i], tol(0, 5e-6)); read['Dunnett P at %g' % c] = 'concentrations.%d.p' % i
    if isinstance(o.get('noec'), (int, float)): exp['NOEC'] = o['noec']; read['NOEC'] = 'noec'
    if isinstance(o.get('loec'), (int, float)): exp['LOEC'] = o['loec']; read['LOEC'] = 'loec'
    c1817.append(case('noec.dunnett.' + tag, 'NOEC and LOEC: each concentration against the control by Dunnett (two-sided, single step); the LOEC is the lowest concentration with P below 0.05 in the reference, the NOEC the one below it',
        {'groups': [{'concentration': c, 'values': v} for c, v in groups]}, 'R', 'R, multcomp', rver('multcomp', 'mvtnorm'), 'multcomp::glht(aov(y ~ concentration), mcp(g = "Dunnett")); summary(test = adjusted("single-step"))', exp, 'noec',
        [[{'concentration': c, 'values': v} for c, v in groups], {}], read, script=SC))

# ---- 9.13, 11.6, 18.23: two factors ----------------------------------------------------------------------------------
def twofac(cells, seed, effects, sd=0.6, blocks=None, logscale=False):
    rnd = random.Random(seed); D = {'y': [], 'A': [], 'B': []}
    if blocks: D['K'] = []
    be = [rnd.gauss(0, 0.5) for _ in range(blocks or 0)]
    for (a, b), n in cells.items():
        for i in range(n):
            mu = effects[(a, b)] + (be[i % blocks] if blocks else 0) + rnd.gauss(0, sd)
            D['y'].append(round(math.exp(mu) if logscale else mu, 4)); D['A'].append(a); D['B'].append(b)
            if blocks: D['K'].append('k%d' % (i % blocks + 1))
    return D
RTW = '''suppressPackageStartupMessages({library(car); library(emmeans)}); dd <- data.frame(y = %s, A = factor(A), B = factor(B)%s); m <- lm(y ~ A * B%s, dd); s <- coef(summary(m)); k <- "A%s:B%s"; ci <- confint(m)[k, ]
a3 <- Anova(lm(y ~ A * B%s, dd, contrasts = list(A = contr.sum, B = contr.sum)), type = 3); e <- as.data.frame(summary(pairs(emmeans(m, ~ A | B), reverse = TRUE), infer = TRUE))
out <- list(b = s[k, 1], se = s[k, 2], t = s[k, 3], p = s[k, 4], lo = ci[[1]], hi = ci[[2]], F = a3["A:B", "F value"], pF = a3["A:B", "Pr(>F)"], est = e$estimate, elo = e$lower.CL, ehi = e$upper.CL, ep = e$p.value)'''
def inter(tag, method, d, la, lb, lev, block=False, log=False):
    """la, lb: the second level of each factor (R and Tally both order levels by name); lev: the levels of B."""
    o = r(RTW % ('log(y)' if log else 'y', ', K = factor(K)' if block else '', ' + K' if block else '', la, lb, ' + K' if block else ''), **d)
    tf = math.exp if log else (lambda v: v)
    out = []
    model = {'response': 'y', 'terms': ['A', 'B', 'A:B'] + (['K'] if block else [])}
    if not log:
        out.append(case(tag + '.interaction.coefficient', method + ': the interaction contrast (difference of differences) with its standard error, t and P', d, 'R', 'R', RV, 'coef(summary(lm(y ~ A * B%s)))["A%s:B%s", ]' % (' + K' if block else '', la, lb),
            {'interaction': o['b'], 'se': o['se'], 't': o['t'], 'p': o['p']}, 'lmFit', [model, d], {'interaction': 'coefficients.3', 'se': 'se.3', 't': 't.3', 'p': 'pValues.3'}, module=CALL, tolerance=tol(1e-8, 1e-10), script=SC))
    opt = {'response': 'y', 'factor': 'A', 'by': 'B'}
    if block: opt['block'] = 'K'
    exp = {'interaction F': o['F'], 'interaction p': o['pF']}; read = {'interaction F': 'interaction.F', 'interaction p': 'interaction.p'}
    if o['pF'] < 0.05:   # Tally reports the effect of A at each level of B when the interaction is present
        for i, lv in enumerate(lev):
            nm = ('ratio' if log else 'difference') + ' at B = ' + lv
            exp[nm] = tf(o['est'][i]); read[nm] = 'effect.contrasts.%d.estimate' % i
            exp[nm + ', lower'] = tf(o['elo'][i]); read[nm + ', lower'] = 'effect.contrasts.%d.ci.0' % i
            exp[nm + ', upper'] = tf(o['ehi'][i]); read[nm + ', upper'] = 'effect.contrasts.%d.ci.1' % i
            exp[nm + ', p'] = o['ep'][i]; read[nm + ', p'] = 'effect.contrasts.%d.p' % i
    out.append(case(tag + '.interaction.F.and.simple.effects', method + ': Type III F of the interaction; with an interaction present, the effect of the first factor at each level of the second with its 95% interval', d, 'R', 'R, car, emmeans', rver('car', 'emmeans'),
        'car::Anova(lm(%sy%s ~ A * B%s, contrasts = contr.sum), type = 3); emmeans::emmeans(m, ~ A | B), pairs, infer = TRUE' % ('log(' if log else '', ')' if log else '', ' + K' if block else ''), exp, 'logtwoway' if log else 'twoway', [d, opt], read, tolerance=tol(1e-8, 1e-10), script=SC))
    return out
E1 = {('a', 'u'): 5.5, ('a', 'v'): 8.5, ('b', 'u'): 7.0, ('b', 'v'): 13.0}; E0 = {('a', 'u'): 5.5, ('a', 'v'): 6.5, ('b', 'u'): 7.0, ('b', 'v'): 8.1}
c913 = inter('balanced.strong', 'two factors, balanced', twofac({k: 5 for k in E1}, 171, E1), 'b', 'v', ['u', 'v']) + \
       inter('unbalanced.strong', 'two factors, unequal cells', twofac({('a', 'u'): 6, ('a', 'v'): 4, ('b', 'u'): 5, ('b', 'v'): 7}, 172, E1), 'b', 'v', ['u', 'v']) + \
       inter('unbalanced.weak', 'two factors, unequal cells, a weak interaction', twofac({('a', 'u'): 6, ('a', 'v'): 4, ('b', 'u'): 5, ('b', 'v'): 7}, 173, E0), 'b', 'v', ['u', 'v'])
EL = {('ctrl', 'unstim'): 0.0, ('ctrl', 'stim'): 0.7, ('ko', 'unstim'): -0.1, ('ko', 'stim'): 0.1}
def blot(seed, n=4):
    d = twofac({k: n for k in EL}, seed, EL, sd=0.12, blocks=n, logscale=True); return d
c116 = inter('western.blot.block', 'band ratio analysed on logs with the blot as a block', blot(181), 'ko', 'unstim', ['stim', 'unstim'], block=True, log=True) + \
       inter('western.blot.block.three.blots', 'band ratio on logs, three blots', blot(182, n=3), 'ko', 'unstim', ['stim', 'unstim'], block=True, log=True)
EB = {('control', 'before'): 12.0, ('control', 'after'): 12.4, ('impact', 'before'): 11.8, ('impact', 'after'): 9.1}
def baci(seed, cells):
    d = twofac(cells, seed, {(a, b): EB[(a, b)] for a, b in cells}, sd=0.8); return d
c1823 = inter('baci', 'before-after control-impact: the site by period interaction is the effect', baci(191, {k: 6 for k in EB}), 'impact', 'before', ['after', 'before']) + \
        inter('baci.unequal', 'before-after control-impact, unequal numbers of surveys', baci(192, {('control', 'before'): 5, ('control', 'after'): 8, ('impact', 'before'): 4, ('impact', 'after'): 7}), 'impact', 'before', ['after', 'before'])

# ---- 17.11 EOF -------------------------------------------------------------------------------------------------------
rnd = random.Random(201); c1711 = []
def field(T, P, seed):
    rnd = random.Random(seed); X = []
    for t in range(T):
        a = math.sin(2 * math.pi * t / 12) * 3 + rnd.gauss(0, 0.5); b = rnd.gauss(0, 1.5)
        X.append([round(a * math.cos(0.5 * j) + b * math.sin(0.9 * j) + rnd.gauss(0, 0.4), 3) for j in range(P)])
    return X
for tag, X, scale in [('covariance', field(36, 6, 202), False), ('correlation', field(36, 6, 202), True), ('more.places.than.times', field(5, 8, 203), False)]:
    o = r('p <- prcomp(X, center = TRUE, scale. = sc); v <- p$sdev^2; out <- list(var = v, prop = v / sum(v), total = sum(v))', X=X, sc=scale)
    k = min(len(X) - 1, len(X[0])); exp = {'total variance': o['total']}; read = {'total variance': 'totalVariance'}
    for i in range(min(k, 5)):
        exp['variance of pattern %d' % (i + 1)] = (o['var'][i], tol(1e-9, 1e-10)); read['variance of pattern %d' % (i + 1)] = 'variances.%d' % i
        exp['share of variance, pattern %d' % (i + 1)] = (o['prop'][i], tol(1e-9, 1e-10)); read['share of variance, pattern %d' % (i + 1)] = 'proportion.%d' % i
    c1711.append(case('eof.' + tag, 'EOF analysis: principal components of a table of times (rows) by places (columns); the variance each pattern carries and its share (the patterns themselves have no fixed sign and are not compared here)', {'rows are times, columns are places': X, 'scaled': scale},
        'R', 'R', RV, 'prcomp(X, center = TRUE, scale. = %s)$sdev^2' % ('TRUE' if scale else 'FALSE'), exp, 'multivariate', ['pca', X, {'scale': scale}], read, module=CALL, script=SC))

if __name__ == '__main__':
    write('24.4', 'Discrete-time event history', c244); write('7.18', 'MMRM', c718); write('18.17', 'Ecotoxicity ECx, NOEC', c1817)
    write('9.13', 'Interaction with interval', c913); write('11.6', 'Western blot ratio, blot as block', c116); write('18.23', 'BACI', c1823); write('17.11', 'EOF analysis', c1711)
