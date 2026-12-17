# 9.3 difference-in-differences with staggered adoption and 9.4 Callaway-Sant'Anna against R did; 9.8 probability weights (did weightsname)
# and the Kish effective number of units (WeightIt::ESS). Imported by batch5.py.
import json, os, subprocess
from refkit import *
from batch5 import panel, tally, CALL
SC = 'batch5_did.py'; DV = rver('did')
RCS = '''suppressPackageStartupMessages(library(did)); dd <- data.frame(id = id, t = t, y = y, g = g%s)
a <- att_gt(yname = "y", tname = "t", idname = "id", gname = "g", data = dd, control_group = "%s", est_method = "dr", bstrap = FALSE, cband = FALSE, base_period = "varying"%s)
s <- aggte(a, type = "simple", bstrap = FALSE, cband = FALSE, na.rm = TRUE); dy <- aggte(a, type = "dynamic", bstrap = FALSE, cband = FALSE, na.rm = TRUE)
out <- list(g = a$group, t = a$t, att = a$att, se = a$se, simple = s$overall.att, simpleSe = s$overall.se, dyn = dy$overall.att, dynSe = dy$overall.se, e = dy$egt, eatt = dy$att.egt, ese = dy$se.egt)'''
def cs(tag, d, control, weighted=False, n_cells=14):
    o = r(RCS % (', w = w' if weighted else '', control, ', weightsname = "w"' if weighted else ''), **d)
    opts = {'controlGroup': control}
    got = tally('did', ['attGt', d, opts])
    assert got['ok'], got
    exp, read = {}, {}
    for g, t, att, se in list(zip(o['g'], o['t'], o['att'], o['se']))[:n_cells]:
        idx = [i for i, c in enumerate(got['cells']) if c['g'] == g and c['t'] == t]
        if len(idx) != 1: continue
        exp['cohort %d, period %d' % (g, t)] = (att, tol(1e-6, 1e-9)); read['cohort %d, period %d' % (g, t)] = 'cells.%d.att' % idx[0]
        exp['se: cohort %d, period %d' % (g, t)] = (se, tol(1e-6, 1e-9)); read['se: cohort %d, period %d' % (g, t)] = 'cells.%d.se' % idx[0]
    what = "Callaway-Sant'Anna group-time effects (doubly robust, %s controls, varying base period)%s with influence-function standard errors" % ('not-yet-treated' if control == 'notyettreated' else 'never-treated', ', sampling weights' if weighted else '')
    call = 'did::att_gt(control_group = "%s", est_method = "dr", bstrap = FALSE, base_period = "varying"%s)' % (control, ', weightsname = "w"' if weighted else '')
    out = [case(tag + '.cells', what, d, 'R', 'R, did', DV, call, exp, 'did', ['attGt', d, opts], read, module=CALL, script=SC)]
    for ty, key in (('simple', 'simple'), ('dynamic', 'dyn')):
        out.append(case('%s.aggregate.%s' % (tag, ty), what + ': the %s aggregate (every cohort has 20 or more units, where Tally reports the influence-function standard error as R did does)' % ty, d, 'R', 'R, did', DV, call + '; did::aggte(type = "%s", bstrap = FALSE)' % ty,
            {'overall effect': (o[key], tol(1e-6, 1e-9)), 'influence-function se': (o[key + 'Se'], tol(1e-6, 1e-9))}, 'didAggregate', [d, opts, ty, {}], {'overall effect': 'overall.att', 'influence-function se': 'overall.se'}, module=CALL, script=SC))
    return out
P1 = panel(100, 7, [0, 3, 4, 6], 141); P2 = panel(120, 6, [0, 0, 3, 5], 142); PW = panel(100, 7, [0, 3, 4, 6], 143, weights=True)
C93 = []
C94 = cs('callaway.santanna.not.yet.treated', P1, 'notyettreated') + cs('callaway.santanna.never.treated', P2, 'nevertreated')
C98 = cs('probability.weights', PW, 'notyettreated', weighted=True, n_cells=10)
# Kish effective number of units
for tag, d in [('lognormal.weights', PW), ('one.dominant.weight', {**panel(40, 6, [0, 3, 5], 144, weights=True)})]:
    if tag == 'one.dominant.weight':
        T = 6; d['w'] = [60.0 if i < T else w for i, w in enumerate(d['w'])]   # edge: one unit carries most of the weight
    T = len(set(d['t'])); wu = d['w'][::T]
    o = r('suppressPackageStartupMessages(library(WeightIt)); out <- list(ess = ESS(w))', w=wu)
    C98.append(case('kish.effective.units.' + tag, 'Kish effective number of units under uneven sampling weights, (sum w)^2 / sum w^2, one weight per unit', {'unit weights': wu, 'panel': d}, 'R', 'R, WeightIt', rver('WeightIt'), 'WeightIt::ESS(w)',
        {'effective units': o['ess']}, 'event_imputation', [d, {}], {'effective units': 'effectiveUnits'}, script=SC))
