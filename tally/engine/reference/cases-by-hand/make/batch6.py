# 22.4 run rules (Rspc: Nelson rule flags; spc: run length with run rules; Champ and Woodall 1987 for the four Western Electric rules),
# 22.5 capability (qcc), 22.6 Pareto (qcc) and run chart (qicharts2, DescTools).
import random
from refkit import *
CALL = 'engine/reference/call.mjs'; SC = 'batch6.py'

# ---- 22.4 ------------------------------------------------------------------------------------------------------------
S1 = [0.2, -0.5, 1.2, 3.4, 0.1, 2.3, 2.6, 0.4, 1.3, 1.6, 1.2, 1.9, 0.3, 0.2, 0.4, 0.6, 0.1, 0.9, 0.7, 0.3, 0.2, 0.8, -0.4, -1.2, 0.3, 0.5, 0.9, 1.4, 1.8, 2.2, 2.7, 0.1, -0.3, 0.2, -0.4, 0.5, -0.6, 0.7, -0.8, 0.3, -0.2, 0.4, -0.1, 0.6, -0.5, 0.2, -0.9, 0.1]
rnd = random.Random(101); S2 = [round(50 + 2 * rnd.gauss(0, 1) + (3.2 if 25 <= i < 37 else 0) - (0.25 * (i - 45) if i >= 45 else 0), 2) for i in range(60)]
S3 = [round(rnd.gauss(0, 1), 2) for _ in range(40)]      # edge: an in-control series
NEL = ['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8']
c224 = []
for tag, x, cl, sg in [('each.rule.fires', S1, 0, 1), ('shift.then.drift', S2, 50, 2), ('in.control', S3, 0, 1)]:
    o = r('suppressPackageStartupMessages(library(Rspc)); e <- EvaluateRules(x, type = "i", whichRules = 1:8, lcl = cl - 3 * sg, cl = cl, ucl = cl + 3 * sg, returnAllSelectedRules = TRUE); out <- lapply(1:8, function(k) as.list(which(e[[paste0("Rule", k)]] == 1) - 1))', x=x, cl=cl, sg=sg)
    exp, read = {}, {}
    for k, idx in zip(NEL, o):
        exp['%s: number of points flagged' % k] = len(idx); read['%s: number of points flagged' % k] = 'rules.%s.length' % k
        for j, v in enumerate(idx[:6]): exp['%s: flagged point %d (0-based position)' % (k, j + 1)] = v; read['%s: flagged point %d (0-based position)' % (k, j + 1)] = 'rules.%s.%d' % (k, j)
    c224.append(case('nelson.rules.' + tag, 'the eight Nelson run rules on an individuals chart with stated centre and sigma: which points each rule flags', {'values': x, 'centre': cl, 'sigma': sg}, 'R', 'R, Rspc', rver('Rspc'),
        'Rspc::EvaluateRules(x, type = "i", whichRules = 1:8, lcl, cl, ucl, returnAllSelectedRules = TRUE); positions as which(Rule == 1) - 1', exp, 'runRules', [x, {'center': cl, 'sigma': sg, 'ruleSet': 'nelson'}], read, module='engine/qc/index.mjs', load=False, tolerance=tol(0, 0), script=SC))
for ty, ids, what in [('1', ['WE1'], 'one point beyond 3 sigma'), ('12', ['WE1', 'WE2'], 'with 2 of 3 beyond 2 sigma'), ('13', ['WE1', 'WE3'], 'with 4 of 5 beyond 1 sigma'), ('14', ['WE1', 'WE4'], 'with 8 in a row on one side')]:
    for shift in (0, 0.5, 1, 2):
        o = r('suppressPackageStartupMessages(library(spc)); out <- list(arl = xshewhartrunsrules.arl(shift, type = ty))', shift=shift, ty=ty)
        c224.append(case('run.length.rules.%s.shift.%g' % (ty, shift), 'average run length of a Shewhart chart, %s, mean shifted by %g sigma' % (what, shift), {'rules': ids, 'shift': shift}, 'R', 'R, spc', rver('spc'),
            'spc::xshewhartrunsrules.arl(mu = %g, type = "%s")' % (shift, ty), {'average run length': o['arl']}, 'qc', ['arl.runs', {'ruleIds': ids, 'shift': shift}], {'average run length': 'arl'}, module=CALL, tolerance=tol(1e-7), script=SC))
c224.append(case('run.length.western.electric.published', 'in-control average run length with the four Western Electric rules together', {'rules': ['WE1', 'WE2', 'WE3', 'WE4'], 'shift': 0}, 'published', 'published values',
    'Champ CW, Woodall WH (1987) Exact results for Shewhart control charts with supplementary runs rules. Technometrics 29: 393-399, rules 1, 2, 3 and 4 together: 91.75', 'Champ and Woodall 1987, Table 1 (two decimals printed)',
    {'average run length': (91.75, tol(0, 0.005))}, 'qc', ['arl.runs', {'ruleSet': 'westernElectric', 'shift': 0}], {'average run length': 'arl'}, module=CALL, script=SC))

# ---- 22.5 capability --------------------------------------------------------------------------------------------------
def subgroups(m, n, mu, sd, seed, drift=0.0):
    rnd = random.Random(seed); return [[round(mu + drift * i + rnd.gauss(0, sd), 3) for _ in range(n)] for i in range(m)]
c225 = []
TQ = tol(3e-4)   # qcc takes d2 from a table printed to 3 decimals (2.326 for n = 5); Tally computes d2 exactly, so the within-sigma indices agree to about 4 digits
for tag, data, lsl, usl, tgt in [('twenty.subgroups.of.5', subgroups(20, 5, 10.0, 0.2, 111), 9.3, 10.8, 10.0), ('off.centre.drifting', subgroups(12, 4, 74.01, 0.01, 112, drift=0.0015), 73.95, 74.05, 74.0), ('four.subgroups.of.3', subgroups(4, 3, 5.0, 0.5, 113), 3.0, 7.5, 5.5)]:
    o = r('''suppressPackageStartupMessages(library(qcc)); m <- if (is.matrix(data)) data else do.call(rbind, data); q <- qcc(m, type = "xbar", plot = FALSE); w <- process.capability(q, spec.limits = c(lsl, usl), target = tgt, print = FALSE)
q2 <- qcc(m, type = "xbar", std.dev = sd(as.vector(m)), plot = FALSE); v <- process.capability(q2, spec.limits = c(lsl, usl), target = tgt, print = FALSE)
out <- list(w = unname(w$indices[, 1]), wl = unname(w$indices[, 2]), wu = unname(w$indices[, 3]), v = unname(v$indices[, 1]), vl = unname(v$indices[, 2]), vu = unname(v$indices[, 3]), sw = q$std.dev)''', data=data, lsl=lsl, usl=usl, tgt=tgt)
    w, v = o['w'], o['v']   # rows: Cp, Cp_l, Cp_u, Cp_k, Cpm
    c225.append(case('capability.' + tag, 'process capability: Cp, Cpl, Cpu, Cpk, Cpm from the within-subgroup sigma (R-bar / d2) and Pp, Ppl, Ppu, Ppk from the overall SD, with the chi-square interval of Cp and Pp (qcc tabulates d2 to 3 decimals, so the within-sigma values are compared at 3e-4)',
        {'subgroups': data, 'lsl': lsl, 'usl': usl, 'target': tgt}, 'R', 'R, qcc', rver('qcc'), 'qcc::process.capability(qcc(x, type = "xbar"), spec.limits, target); for Pp the same with std.dev = sd(all values)',
        {'within sigma': (o['sw'], TQ), 'Cp': (w[0], TQ), 'Cpl': (w[1], TQ), 'Cpu': (w[2], TQ), 'Cpk': (w[3], TQ), 'Cpm': (w[4], TQ), 'Cp lower': (o['wl'][0], TQ), 'Cp upper': (o['wu'][0], TQ), 'Pp': v[0], 'Ppl': v[1], 'Ppu': v[2], 'Ppk': v[3], 'Pp lower': o['vl'][0], 'Pp upper': o['vu'][0]},
        'qc', ['capability', data, {'lsl': lsl, 'usl': usl, 'target': tgt}],
        {'within sigma': 'sigmaWithin', 'Cp': 'Cp', 'Cpl': 'Cpl', 'Cpu': 'Cpu', 'Cpk': 'Cpk', 'Cpm': 'Cpm', 'Cp lower': 'ci.Cp.0', 'Cp upper': 'ci.Cp.1', 'Pp': 'Pp', 'Ppl': 'Ppl', 'Ppu': 'Ppu', 'Ppk': 'Ppk', 'Pp lower': 'ci.Pp.0', 'Pp upper': 'ci.Pp.1'}, module=CALL, tolerance=tol(1e-8, 1e-10), script=SC))

# ---- 22.6 Pareto and run chart ------------------------------------------------------------------------------------------
c226 = []
for tag, names, counts in [('five.causes', ['scratch', 'dent', 'stain', 'crack', 'other'], [42, 17, 8, 25, 3]), ('ties.and.zero', ['a', 'b', 'c', 'd', 'e', 'f'], [10, 10, 0, 31, 4, 10])]:
    o = r('suppressPackageStartupMessages(library(qcc)); x <- counts; names(x) <- names_; p <- pareto.chart(x, plot = FALSE); out <- list(name = rownames(p), freq = unname(p[, 1]), cum = unname(p[, 2]), pct = unname(p[, 3]), cumpct = unname(p[, 4]))', counts=counts, names_=names)
    exp, read = {'total': sum(counts)}, {'total': 'total'}
    # qcc orders ties as they were given, Tally by name; the percentages of tied rows are equal, so each row is read at its own rank
    for i in range(len(names)):
        exp['row %d count' % (i + 1)] = o['freq'][i]; read['row %d count' % (i + 1)] = 'rows.%d.count' % i
        exp['row %d percent' % (i + 1)] = o['pct'][i]; read['row %d percent' % (i + 1)] = 'rows.%d.pct' % i
        exp['row %d cumulative percent' % (i + 1)] = o['cumpct'][i]; read['row %d cumulative percent' % (i + 1)] = 'rows.%d.cumpct' % i
    c226.append(case('pareto.' + tag, 'Pareto table: counts in falling order, percent and cumulative percent', {'names': names, 'counts': counts}, 'R', 'R, qcc', rver('qcc'), 'qcc::pareto.chart(x, plot = FALSE)', exp, 'pareto', [names, counts], read,
        module='engine/qc/index.mjs', load=False, tolerance=tol(1e-10, 1e-10), script=SC))
Y1 = [12, 15, 11, 14, 13, 18, 19, 17, 20, 21, 16, 22, 19, 23, 18, 25, 24, 22, 26, 21]
rnd = random.Random(121); Y2 = [round(30 + rnd.gauss(0, 3) + (6 if i >= 14 else 0), 1) for i in range(28)]; Y3 = [round(rnd.gauss(100, 5), 1) for _ in range(12)]
for tag, y in [('rising.series', Y1), ('shift.at.15', Y2), ('twelve.points', Y3)]:
    o = r('''suppressPackageStartupMessages({library(qicharts2); library(DescTools)}); s <- summary(qic(y, chart = "run")); med <- median(y); u <- y[y != med]
out <- list(useful = s$n.useful, longest = s$longest.run, longestMax = s$longest.run.max, crossings = s$n.crossings, crossingsMin = s$n.crossings.min, median = med, pFew = RunsTest(u > med, exact = TRUE, alternative = "less")$p.value)''', y=y)
    c226.append(case('run.chart.' + tag, 'run chart about the median: useful points, longest run and its limit, crossings and their limit (Anhoej rules); exact P of too few runs (Wald-Wolfowitz)', {'values': y}, 'R', 'R, qicharts2, DescTools', rver('qicharts2', 'DescTools'),
        'summary(qicharts2::qic(y, chart = "run")); DescTools::RunsTest(u > median, exact = TRUE, alternative = "less") on the points off the median',
        {'median': o['median'], 'useful points': o['useful'], 'longest run': o['longest'], 'longest run limit': o['longestMax'], 'crossings': o['crossings'], 'crossings limit': o['crossingsMin'], 'exact P, too few runs': o['pFew']}, 'run_chart', [y, {}],
        {'median': 'centre.value', 'useful points': 'anhoj.useful', 'longest run': 'anhoj.longestRun', 'longest run limit': 'anhoj.longestRunLimit', 'crossings': 'anhoj.crossings', 'crossings limit': 'anhoj.crossingsLimit', 'exact P, too few runs': 'aboutCentre.clustering.pExact'}, tolerance=tol(1e-8, 1e-12), script=SC))

if __name__ == '__main__':
    write('22.4', 'Run rules, Westgard', c224); write('22.5', 'Capability Cp, Cpk, Pp, Ppk', c225); write('22.6', 'Pareto, run chart', c226)
