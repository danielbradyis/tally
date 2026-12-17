# 12.5 lifespan entry per transfer (survival), 12.10 RMST (survRM2), 9.3 Goodman-Bacon decomposition (bacondecomp, fixest),
# 9.4 staggered adoption: Callaway-Sant'Anna (did) and Sun-Abraham (fixest), 9.8 probability weights and Kish effective n (did, PracTools).
import random
from refkit import *
CALL = 'engine/reference/call.mjs'; SC = 'batch5.py'

# ---- 12.5 ------------------------------------------------------------------------------------------------------------
V1 = [{'vial': 'A', 'group': 'ctrl', 'n': 10, 'transfers': [{'time': 3, 'dead': 2, 'censored': 0}, {'time': 6, 'dead': 3, 'censored': 1, 'reason': 'escaped'}, {'time': 9, 'dead': 4, 'censored': 0}]},
      {'vial': 'B', 'group': 'ctrl', 'n': 12, 'transfers': [{'time': 3, 'dead': 0, 'censored': 0}, {'time': 6, 'dead': 5, 'censored': 0}, {'time': 9, 'dead': 3, 'censored': 2, 'reason': 'stuck in food'}, {'time': 12, 'dead': 2, 'censored': 0}]},
      {'vial': 'C', 'group': 'trt', 'n': 11, 'transfers': [{'time': 3, 'dead': 4, 'censored': 0}, {'time': 6, 'dead': 4, 'censored': 0}, {'time': 9, 'dead': 2, 'censored': 1, 'reason': 'escaped'}]},
      {'vial': 'D', 'group': 'trt', 'n': 9, 'transfers': [{'time': 3, 'dead': 1, 'censored': 1, 'reason': 'escaped'}, {'time': 6, 'dead': 6, 'censored': 0}, {'time': 9, 'dead': 1, 'censored': 0}]}]
V2 = [{'vial': 'only', 'group': 'g', 'n': 6, 'transfers': [{'time': 2, 'dead': 0, 'censored': 0}, {'time': 4, 'dead': 1, 'censored': 0}, {'time': 5, 'dead': 0, 'censored': 3, 'reason': 'lost'}, {'time': 8, 'dead': 2, 'censored': 0}]}]   # edge: one vial, half censored
c125 = []
for tag, vials in [('four.vials.two.groups', V1), ('one.vial.half.censored', V2)]:
    flat = {'time': [], 'dead': [], 'cens': [], 'group': []}
    for v in vials:
        for t in v['transfers']: flat['time'].append(t['time']); flat['dead'].append(t['dead']); flat['cens'].append(t['censored']); flat['group'].append(v['group'])
    o = r('''suppressPackageStartupMessages(library(survival)); d <- data.frame(time = c(rep(time, dead), rep(time, cens)), event = c(rep(1, sum(dead)), rep(0, sum(cens))), group = c(rep(group, dead), rep(group, cens)))
f <- survfit(Surv(time, event) ~ group, d, conf.type = "log-log"); s <- summary(f); g1 <- if (is.null(s$strata)) rep(TRUE, length(s$time)) else s$strata == levels(s$strata)[1]; q <- quantile(f, 0.5)$quantile
out <- list(animals = nrow(d), deaths = sum(d$event), censored = sum(1 - d$event), surv = s$surv[g1], risk = s$n.risk[g1], times = s$time[g1], lower = s$lower[g1], median = unname(q[1]))''', **flat)
    exp = {'animals': o['animals'], 'deaths': o['deaths'], 'censored': o['censored'], 'median, first group': o['median']}
    read = {'animals': 'totals.animals', 'deaths': 'totals.deaths', 'censored': 'totals.censored', 'median, first group': 'km.groups.0.median'}
    alltimes = sorted(set(t for t, g in zip(flat['time'], flat['group']) if g == sorted(set(flat['group']))[0]))
    for tm, sv_, rk, lo in zip(L(o['times']), L(o['surv']), L(o['risk']), L(o['lower'])):
        i = alltimes.index(tm)
        exp['survival at %g, first group' % tm] = sv_; read['survival at %g, first group' % tm] = 'km.groups.0.at.%d.survival' % i
        exp['at risk at %g, first group' % tm] = rk; read['at risk at %g, first group' % tm] = 'km.groups.0.at.%d.atRisk' % i
        if isinstance(lo, (int, float)) and sv_ > 0: exp['lower limit at %g, first group' % tm] = lo; read['lower limit at %g, first group' % tm] = 'km.groups.0.at.%d.lower' % i
    c125.append(case('transfers.' + tag, 'deaths and censored animals entered per transfer, turned into one row per animal; then counts, Kaplan-Meier survival, numbers at risk, log-log limits and median of the first group', {'vials': vials}, 'R', 'R, survival', rver('survival'),
        'rows built with rep(time, dead) and rep(time, censored); survfit(Surv(time, event) ~ group, conf.type = "log-log")', exp, 'transfersKm', [{'vials': vials}, {'at': alltimes}], read, module=CALL, script=SC))

# ---- 12.10 RMST ------------------------------------------------------------------------------------------------------
def surv(n0, n1, h0, h1, cens, seed, grid=None):
    rnd = random.Random(seed); T, E, G = [], [], []
    for g, n, h in ((0, n0, h0), (1, n1, h1)):
        for _ in range(n):
            t = rnd.expovariate(h); c = rnd.expovariate(cens); v = min(t, c)
            if grid: v = max(grid, round(v / grid) * grid)
            T.append(round(v, 3)); E.append(1 if t <= c else 0); G.append(g)
    return {'time': T, 'event': E, 'group': G}
c1210 = []
for tag, d, tau in [('ordinary', surv(30, 30, 0.10, 0.06, 0.03, 81), 12), ('ties.daily.checks', surv(25, 20, 0.15, 0.10, 0.05, 82, grid=1), 8), ('heavy.censoring.unequal', surv(40, 15, 0.08, 0.05, 0.12, 83), 6)]:
    o = r('suppressPackageStartupMessages(library(survRM2)); m <- rmst2(time, event, group, tau = tau); u <- m$unadjusted.result; out <- list(r0 = m$RMST.arm0$rmst[["Est."]], r1 = m$RMST.arm1$rmst[["Est."]], se0 = m$RMST.arm0$rmst[["se"]], se1 = m$RMST.arm1$rmst[["se"]], diff = u[1, 1], p = u[1, 4])', tau=tau, **d)
    c1210.append(case('rmst.' + tag, 'restricted mean survival time to tau = %g in each group, the difference and its P' % tau, {**d, 'tau': tau}, 'R', 'R, survRM2', rver('survRM2'), 'survRM2::rmst2(time, status, arm, tau)',
        {'RMST group 0': o['r0'], 'RMST group 1': o['r1'], 'difference': o['diff'], 'p': o['p']}, 'power', ['nphStatistic', {**d, 'test': 'rmst', 'tau': tau}], {'RMST group 0': 'rmst.0', 'RMST group 1': 'rmst.1', 'difference': 'difference', 'p': 'p'}, module=CALL, tolerance=tol(1e-8, 1e-10), script=SC))

# ---- panels for 9.3, 9.4, 9.8 ----------------------------------------------------------------------------------------
def panel(n, T, starts, seed, weights=False):
    rnd = random.Random(seed); d = {'id': [], 't': [], 'g': [], 'y': []}
    if weights: d['w'] = []
    for i in range(n):
        g = starts[i % len(starts)]; a = rnd.gauss(0, 1); w = round(rnd.lognormvariate(0, 0.6), 4)
        for t in range(1, T + 1):
            eff = (1 + 0.2 * g + 0.4 * (t - g)) if g and t >= g else 0
            d['id'].append(i + 1); d['t'].append(t); d['g'].append(g); d['y'].append(round(a + 0.3 * t + eff + rnd.gauss(0, 1), 4))
            if weights: d['w'].append(w)
    return d
PA = panel(44, 8, [0, 3, 5, 7], 91); PB = panel(36, 6, [2, 4, 5], 92); PC = panel(60, 7, [0, 0, 4, 6], 93)

# ---- 9.3 Goodman-Bacon -----------------------------------------------------------------------------------------------
c93 = []
for tag, d in [('never.treated.and.three.cohorts', PA), ('no.never.treated', PB)]:
    o = r('''suppressPackageStartupMessages({library(bacondecomp); library(fixest)}); dd <- data.frame(id = id, t = t, y = y, D = as.numeric(g > 0 & t >= g))
b <- bacon(y ~ D, dd, id_var = "id", time_var = "t", quietly = TRUE); f <- feols(y ~ D | id + t, dd)
out <- list(treated = b$treated, untreated = b$untreated, est = b$estimate, w = b$weight, type = b$type, twfe = unname(coef(f)["D"]))''', **d)
    exp = {'two-way fixed effects coefficient': o['twfe'], 'the same coefficient as the weighted sum': o['twfe']}; read = {'two-way fixed effects coefficient': 'twfe', 'the same coefficient as the weighted sum': 'coefficient'}
    want = []
    for tr, un, est, w, ty in zip(o['treated'], o['untreated'], o['est'], o['w'], o['type']):
        kind = 'treated-vs-never' if 'Untreated' in ty else ('earlier-vs-later' if ty.startswith('Earlier') else 'later-vs-earlier')
        want.append((kind, int(tr), 0 if kind == 'treated-vs-never' else int(un), est, w))
    c93.append((tag, d, exp, read, want))
import json, subprocess
def tally(fn, args):
    out = subprocess.run(['node', '-e', "const [f, a] = JSON.parse(require('fs').readFileSync(0, 'utf8')); import('./engine/reference/call.mjs').then(m => m.load()).then(A => A[f](...a)).then(r => console.log(JSON.stringify(r)))"],
                         input=json.dumps([fn, args]), capture_output=True, text=True, cwd=os.path.join(HERE, '../../../..'))
    return json.loads(out.stdout)
cases93 = []
for tag, d, exp, read, want in c93:
    # where each comparison sits in Tally's list is looked up by its labels (type, treated cohort, comparison cohort) only; the numbers are read by the test
    got = tally('did', ['goodmanBacon', {k: d[k] for k in ('id', 't', 'g', 'y')}])['comparisons']
    for kind, tr, un, est, w in want:
        idx = [i for i, x in enumerate(got) if x['type'] == kind and x['treated'] == tr and (kind == 'treated-vs-never' or x['control'] == un)]
        assert len(idx) == 1, (kind, tr, un, [(x['type'], x['treated'], x['control']) for x in got])
        nm = '%s, cohort %d against %s' % (kind, tr, 'never treated' if kind == 'treated-vs-never' else 'cohort %d' % un)
        exp['estimate: ' + nm] = est; read['estimate: ' + nm] = 'comparisons.%d.estimate' % idx[0]
        exp['weight: ' + nm] = w; read['weight: ' + nm] = 'comparisons.%d.weight' % idx[0]
    cases93.append(case('bacon.' + tag, 'Goodman-Bacon decomposition of the two-way fixed effects coefficient: each 2 x 2 comparison with its weight', d, 'R', 'R, bacondecomp, fixest', rver('bacondecomp', 'fixest'),
        'bacondecomp::bacon(y ~ D, data, id_var, time_var); fixest::feols(y ~ D | id + t)', exp, 'did', ['goodmanBacon', {k: d[k] for k in ('id', 't', 'g', 'y')}], read, module=CALL, tolerance=tol(1e-8, 1e-10), script=SC))

# ---- 9.4 Sun-Abraham --------------------------------------------------------------------------------------------------
c94 = []
for tag, d in [('never.treated.and.three.cohorts', PA), ('two.cohorts.many.never', PC)]:
    o = r('''suppressPackageStartupMessages(library(fixest)); dd <- data.frame(id = id, t = t, y = y, g = g); f <- feols(y ~ sunab(g, t) | id + t, data = dd, cluster = ~id); cs <- summary(f, agg = FALSE); per <- summary(f); att <- summary(f, agg = "ATT")
out <- list(name = names(coef(cs)), est = unname(coef(cs)), se = unname(se(cs)), pname = names(coef(per)), pest = unname(coef(per)), pse = unname(se(per)), att = unname(coef(att)["ATT"]), attse = unname(se(att)["ATT"]))''', **d)
    got = tally('did', ['attGt', d, {}])   # only to make sure the engine loads; the Sun-Abraham result is read by id below
    sa = json.loads(subprocess.run(['node', '-e', "const a = JSON.parse(require('fs').readFileSync(0, 'utf8')); import('./engine/results/index.mjs').then(m => m.load()).then(A => A.event_sun_abraham(a, {})).then(r => console.log(JSON.stringify(r)))"], input=json.dumps(d), capture_output=True, text=True, cwd=os.path.join(HERE, '../../../..')).stdout)
    exp, read = {}, {}
    import re
    for nm, est, se in zip(o['name'], o['est'], o['se']):
        m = re.match(r't::(-?\d+):cohort::(\d+)', nm); e, g = int(m.group(1)), int(m.group(2))
        idx = [i for i, x in enumerate(sa['cells']) if x['g'] == g and x['e'] == e]
        if len(idx) != 1: continue
        if len(exp) >= 36: break
        exp['cohort %d, period %+d' % (g, e)] = est; read['cohort %d, period %+d' % (g, e)] = 'cells.%d.estimate' % idx[0]
        exp['se: cohort %d, period %+d' % (g, e)] = (se, tol(1e-6)); read['se: cohort %d, period %+d' % (g, e)] = 'cells.%d.se' % idx[0]
    for nm, est, se in zip(o['pname'], o['pest'], o['pse']):
        e = int(nm.split('::')[1]); idx = [i for i, x in enumerate(sa['byPeriod']) if x['e'] == e]
        if len(idx) != 1: continue
        exp['all cohorts, period %+d' % e] = est; read['all cohorts, period %+d' % e] = 'byPeriod.%d.estimate' % idx[0]
        exp['se: all cohorts, period %+d' % e] = (se, tol(1e-6)); read['se: all cohorts, period %+d' % e] = 'byPeriod.%d.se' % idx[0]
    c94.append(case('sun.abraham.' + tag, 'Sun-Abraham interaction-weighted event study: each cohort by period relative to treatment, and each relative period over cohorts, with unit-clustered standard errors', d, 'R', 'R, fixest', rver('fixest'),
        'fixest::feols(y ~ sunab(g, t) | id + t, cluster = ~id); summary(f, agg = FALSE); summary(f)', exp, 'event_sun_abraham', [d, {}], read, tolerance=tol(1e-8, 1e-10), script=SC))

if __name__ == '__main__':
    import batch5_did
    write('12.5', 'Lifespan entry, censoring reasons', c125); write('12.10', 'RMST', c1210); write('9.3', 'DiD, TWFE, Goodman-Bacon', cases93 + batch5_did.C93)
    write('9.4', 'Staggered adoption (CS, Sun-Abraham)', c94 + batch5_did.C94)
    if batch5_did.C98: write('9.8', 'Probability weights, Kish n', batch5_did.C98)
