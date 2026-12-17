# 10.1 4PL, 5PL, IC50 (R nls, car, drc); 10.12 weighted fit (R nls); 10.20 agricultural dose response (drc, multcomp); 10.22 profile-likelihood intervals (R confint of nls).
import math, random
from refkit import *
CALL = 'engine/reference/call.mjs'; SC = 'batch4.py'; DRC = rver('drc')
def curve(doses, reps, b, c, d, e, sd, seed, f=1.0):
    rnd = random.Random(seed); x, y = [], []
    for dose in doses:
        for _ in range(reps):
            mu = c + (d - c) / (1 + math.exp(b * (math.log(dose) - math.log(e)))) ** f if dose > 0 else (d if b > 0 else c)
            x.append(dose); y.append(round(mu + rnd.gauss(0, sd), 3))
    return x, y
T6 = tol(2e-6, 1e-9)
F4 = 'y ~ c + (d - c) / (1 + exp(b * (log(x) - log(e))))'; F5 = 'y ~ c + (d - c) / (1 + exp(b * (log(x) - log(e))))^f'
# R nls (here through minpack.lm::nlsLM, the same model object) gives the Gauss-Newton standard errors Tally reports (drc takes its standard errors from a numerical Hessian, a different
# definition, so drc is used for the estimates only); car::deltaMethod gives the standard error of a dose from the same covariance.
RD = '''suppressPackageStartupMessages({library(drc); library(car); library(minpack.lm)}); m <- nlsLM(%s, start = st, control = nls.lm.control(ftol = 1e-15, ptol = 1e-15, maxiter = 1000)); s <- coef(summary(m))
ed <- function(p) { q <- if (coef(m)[["b"]] > 0) p / (100 - p) else (100 - p) / p; unlist(deltaMethod(m, sprintf("e * %%.17g^(1 / b)", q))[1:2]) }
dm <- if (four) drm(y ~ x, fct = LL.4(), control = drmc(relTol = 1e-12, maxIt = 5000)) else NULL
out <- list(est = unname(s[, 1]), se = unname(s[, 2]), sigma = summary(m)$sigma, rss = deviance(m), ed = if (four) sapply(c(10, 50, 90), ed) else NA, drc = if (four) unname(coef(dm)) else NA, drced = if (four) unname(ED(dm, c(10, 50, 90), display = FALSE)[, 1]) else NA)'''
c101 = []
for tag, model, form, names, start, (x, y) in [
        ('4pl.falling', 'LL4', F4, 'bcde', {'b': 1.4, 'c': 8, 'd': 100, 'e': 4.2}, curve([0.1, 0.3, 1, 3, 10, 30, 100], 3, 1.4, 8, 100, 4.2, 3.0, 51)),
        ('4pl.rising', 'LL4', F4, 'bcde', {'b': -1.8, 'c': 5, 'd': 60, 'e': 7.5}, curve([0.5, 1, 2, 4, 8, 16, 32, 64], 2, -1.8, 5, 60, 7.5, 2.0, 52)),
        ('4pl.six.points', 'LL4', F4, 'bcde', {'b': 1.1, 'c': 2, 'd': 50, 'e': 22}, curve([1, 3, 10, 30, 100, 300], 1, 1.1, 2, 50, 22, 1.0, 53)),          # edge: 2 residual df
        # two minima: R nls is started at the one with the smaller residual sum of squares (99.85 against 102.98), which is the fit Tally reports (with the caution severalMinima)
        ('5pl.asymmetric.two.minima', 'LL5', F5, 'bcdef', {'b': -1.7, 'c': 100, 'd': 5.7, 'e': 4.8, 'f': 0.63}, curve([0.1, 0.3, 1, 3, 10, 30, 100, 300], 4, 1.2, 5, 100, 6.0, 1.5, 54, f=1.8)),
        ('5pl.asymmetric.clear', 'LL5', F5, 'bcdef', {'b': 2.0, 'c': 10, 'd': 90, 'e': 3.0, 'f': 0.4}, curve([0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000], 3, 2.0, 10, 90, 3.0, 1.0, 55, f=0.4))]:
    four = model == 'LL4'
    o = r(RD % form, x=x, y=y, st=start, four=four)
    exp, read = {}, {}
    for i, nm in enumerate(names):
        exp[nm] = (o['est'][i], T6); read[nm] = 'estimates.' + nm; exp['se ' + nm] = (o['se'][i], tol(2e-5)); read['se ' + nm] = 'se.' + nm
    exp['residual SD'] = (o['sigma'], T6); read['residual SD'] = 'sigma'; exp['residual sum of squares'] = (o['rss'], T6); read['residual sum of squares'] = 'rss'
    c101.append(case(tag, 'log-logistic curve (%d parameters): estimates, Gauss-Newton standard errors, residual SD' % len(names), {'x': x, 'y': y, 'start given to R': start}, 'R', 'R, minpack.lm', rver('minpack.lm'), 'minpack.lm::nlsLM(%s); coef(summary(m))' % form, exp, 'nlsFit', [model, x, y, {}], read, module=CALL, script=SC))
    if four:
        c101.append(case(tag + '.drc', 'the same curve by drc (its optimiser stops near 1e-5): estimates', {'x': x, 'y': y}, 'R', 'R, drc', DRC, 'drc::drm(y ~ x, fct = LL.4())', {nm: (o['drc'][i], tol(3e-4, 2e-3)) for i, nm in enumerate(names)}, 'nlsFit', [model, x, y, {}], {nm: 'estimates.' + nm for nm in names}, module=CALL, script=SC))
        for i, p in enumerate([10, 50, 90]):
            c101.append(case('%s.ic50.ed%d' % (tag, p), 'the dose giving %d%% of the effect (ED%d; ED50 is the IC50) with its delta-method standard error; the same dose by drc' % (p, p), {'x': x, 'y': y}, 'R', 'R, car, drc', rver('car', 'drc'), 'car::deltaMethod(nls fit, "e * q^(1 / b)"); drc::ED(m, %d)' % p,
                {'ED%d' % p: (o['ed'][0][i], T6), 'ED%d se' % p: (o['ed'][1][i], tol(2e-5)), 'ED%d by drc' % p: (o['drced'][i], tol(3e-4))}, 'nlsEd', [model, x, y, {}, p],
                {'ED%d' % p: 'estimate', 'ED%d se' % p: 'se', 'ED%d by drc' % p: 'estimate'}, module=CALL, script=SC))

# ---- 10.12 weighted fit, 10.22 profile intervals ----------------------------------------------------------------------
PX = [0.02, 0.02, 0.06, 0.06, 0.11, 0.11, 0.22, 0.22, 0.56, 0.56, 1.1, 1.1]; PY = [76, 47, 97, 107, 123, 139, 159, 152, 191, 201, 207, 200]
rnd = random.Random(61); SDY = [4, 4, 5, 5, 6, 6, 8, 8, 10, 10, 11, 11]
BX = [1, 2, 3, 4, 5, 7, 9, 12]; BY = [8.3, 10.3, 19.0, 16.0, 15.6, 19.8, 21.1, 22.9]
FORM = {'MM': ('y ~ Vm * x / (K + x)', 'list(Vm = 200, K = 0.1)', ['Vm', 'K']), 'RISE': ('y ~ A * (1 - exp(-k * x))', 'list(A = 20, k = 0.5)', ['A', 'k']),
        'LL4': ('y ~ c + (d - c) / (1 + exp(b * (log(x) - log(e))))', 'list(b = 1.2, c = 8, d = 100, e = 4)', ['b', 'c', 'd', 'e'])}
RN = 'm <- nls(%s, start = %s, %s control = nls.control(tol = 1e-8, maxiter = 500, minFactor = 1e-12, warnOnly = TRUE)); s <- coef(summary(m)); out <- list(est = unname(s[, 1]), se = unname(s[, 2]), sigma = summary(m)$sigma, rss = deviance(m), df = df.residual(m))'
c1012 = []
LX, LY = curve([0.1, 0.3, 1, 3, 10, 30, 100], 3, 1.4, 8, 100, 4.2, 3.0, 51)
for tag, model, x, y, w in [('michaelis.menten.inverse.variance', 'MM', PX, PY, [round(1 / s ** 2, 6) for s in SDY]), ('michaelis.menten.counts', 'MM', PX, PY, [1, 1, 2, 2, 1, 1, 3, 3, 1, 1, 2, 2]),
                            ('4pl.one.over.y.squared', 'LL4', LX, LY, [round(1 / v ** 2, 8) for v in LY]), ('rise.one.heavy.point', 'RISE', BX, BY, [1, 1, 1, 1, 50, 1, 1, 1])]:
    f, st, names = FORM[model]
    o = r(RN % (f, st, 'weights = w,'), x=x, y=y, w=w)
    exp, read = {}, {}
    for i, nm in enumerate(names):
        exp[nm] = (o['est'][i], T6); read[nm] = 'estimates.' + nm; exp['se ' + nm] = (o['se'][i], tol(2e-5)); read['se ' + nm] = 'se.' + nm
    exp['weighted residual sum of squares'] = (o['rss'], T6); read['weighted residual sum of squares'] = 'rss'
    exp['residual SD (its square is the reduced chi-square when the weights are 1 / variance)'] = (o['sigma'], T6); read['residual SD (its square is the reduced chi-square when the weights are 1 / variance)'] = 'sigma'
    exp['df'] = o['df']; read['df'] = 'df'
    c1012.append(case('weighted.' + tag, 'weighted least-squares curve fit: estimates, standard errors, weighted residual sum of squares, residual SD', {'x': x, 'y': y, 'weights': w}, 'R', 'R', rver(), 'nls(%s, weights = w); coef(summary(m)); deviance(m); summary(m)$sigma' % f,
        exp, 'nlsFit', [model, x, y, {'weights': w}], read, module=CALL, script=SC))
c1022 = []
TP = tol(3e-3)   # R's confint interpolates the profile with a spline between a few points: its limits are good to about 3 digits
for tag, model, x, y, lev in [('michaelis.menten', 'MM', PX, PY, 0.95), ('rise', 'RISE', BX, BY, 0.95), ('4pl', 'LL4', LX, LY, 0.95), ('michaelis.menten.level.99', 'MM', PX, PY, 0.99)]:
    f, st, names = FORM[model]
    o = r('suppressPackageStartupMessages(library(MASS)); m <- nls(%s, start = %s, control = nls.control(tol = 1e-8, maxiter = 500, minFactor = 1e-12, warnOnly = TRUE)); ci <- confint(m, level = lev); out <- list(lo = unname(ci[, 1]), hi = unname(ci[, 2]))' % (f, st), x=x, y=y, lev=lev)
    for i, nm in enumerate(names):
        if o['lo'][i] is None or o['hi'][i] is None or isinstance(o['lo'][i], str) or isinstance(o['hi'][i], str): continue   # R found no limit on one side
        c1022.append(case('profile.%s.%s' % (tag, nm), 'profile-likelihood interval of %s at level %g' % (nm, lev), {'x': x, 'y': y, 'model': f, 'level': lev}, 'R', 'R, MASS', rver('MASS'), 'confint(nls(%s), level)' % f,
            {'lower': (o['lo'][i], TP), 'upper': (o['hi'][i], TP)}, 'nlsProfile', [model, x, y, {}, nm, {'level': lev}], {'lower': 'lo.value', 'upper': 'hi.value'}, module=CALL, script=SC))

# ---- 10.20 agricultural dose response ---------------------------------------------------------------------------------
c1020 = []
def field(doses, blocks, b, c, d, e, sd, seed):
    rnd = random.Random(seed); be = [rnd.gauss(0, 3) for _ in range(blocks)]; D = {'dose': [], 'y': [], 'block': []}
    for dose in doses:
        for k in range(blocks):
            mu = c + (d - c) / (1 + math.exp(b * (math.log(dose) - math.log(e)))) if dose > 0 else d
            D['dose'].append(dose); D['y'].append(round(mu + be[k] + rnd.gauss(0, sd), 2)); D['block'].append('b%d' % (k + 1))
    return D
for tag, d, st in [('six.doses.four.blocks', field([0, 1, 3, 10, 30, 100], 4, 1.3, 6, 100, 9.5, 3.5, 71), {'b': 1.3, 'c': 6, 'd': 100, 'e': 9.5}), ('five.doses.three.blocks', field([0, 5, 20, 80, 320], 3, 1.0, 10, 55, 40, 2.0, 72), {'b': 1.0, 'c': 10, 'd': 55, 'e': 40})]:
    k = len(set(d['dose'])) - 1
    o = r('''suppressPackageStartupMessages({library(drc); library(multcomp)}); library(minpack.lm); x <- dose; m <- nlsLM(y ~ c + (d - c) / (1 + exp(b * (log(x) - log(e)))), start = st, control = nls.lm.control(ftol = 1e-15, ptol = 1e-15, maxiter = 1000)); s <- coef(summary(m)); ci <- s["e", 1] + c(-1, 1) * qt(0.975, df.residual(m)) * s["e", 2]; e <- matrix(c(s["e", 1], s["e", 2], ci), 1)
dd <- data.frame(y = y, dose = factor(dose), block = factor(block)); g <- glht(lm(y ~ dose + block, dd), linfct = mcp(dose = "Dunnett")); set.seed(1); u <- summary(g, test = adjusted("single-step", maxpts = 1e6, abseps = 1e-7))
out <- list(est = unname(s[, 1]), se = unname(s[, 2]), ed = e[1, 1], edse = e[1, 2], edlo = e[1, 3], edhi = e[1, 4], dt = unname(u$test$tstat), dp = as.numeric(u$test$pvalues), dest = unname(u$test$coefficients))''', st=st, **d)
    exp = {'b': (o['est'][0], T6), 'c': (o['est'][1], T6), 'd': (o['est'][2], T6), 'ED50': (o['ed'], T6), 'ED50 se': (o['edse'], tol(2e-5)), 'ED50 t interval lower': (o['edlo'], tol(2e-5)), 'ED50 t interval upper': (o['edhi'], tol(2e-5))}
    read = {'b': 'curve.estimates.b', 'c': 'curve.estimates.c', 'd': 'curve.estimates.d', 'ED50': 'effect.estimate', 'ED50 se': 'effect.wald.se', 'ED50 t interval lower': 'effect.wald.natural.0', 'ED50 t interval upper': 'effect.wald.natural.1'}
    for i in range(k):
        nm = 'dose %g against 0' % sorted(set(d['dose']))[i + 1]
        exp['difference, ' + nm] = L(o['dest'])[i]; read['difference, ' + nm] = 'comparisons.contrasts.%d.estimate' % i
        exp['t, ' + nm] = L(o['dt'])[i]; read['t, ' + nm] = 'comparisons.contrasts.%d.t' % i
        exp['Dunnett P, ' + nm] = (L(o['dp'])[i], tol(0, 5e-6)); read['Dunnett P, ' + nm] = 'comparisons.contrasts.%d.pDunnett' % i
    c1020.append(case('field.dose.response.' + tag, 'dose response in blocks: four-parameter log-logistic curve with ED50, its Gauss-Newton standard error and t interval (R nls), and each dose against dose 0 by Dunnett in y ~ dose + block (multcomp)', d, 'R', 'R, minpack.lm, multcomp', rver('minpack.lm', 'multcomp'),
        'minpack.lm::nlsLM(y ~ c + (d - c) / (1 + exp(b * (log(dose) - log(e))))); coef(summary(m)); multcomp::glht(lm(y ~ factor(dose) + block), mcp(dose = "Dunnett"))', exp, 'doseresponse', [d, {}], read, script=SC))

if __name__ == '__main__':
    write('10.1', '4PL, 5PL, IC50', c101); write('10.12', 'Weighted fit, reduced chi-square', c1012); write('10.22', 'Profile-likelihood intervals', c1022); write('10.20', 'Agricultural dose response', c1020)
