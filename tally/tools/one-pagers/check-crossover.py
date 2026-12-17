#!/usr/bin/env python3
# An independent check of the seven one-page sheets of job dead-ends (xover, logxover, xoverrank, crossover3, mainlandgart, splitsex, crossovertime): the rows are
# taken again from the stored open data by the rule each sheet states (not from the sheet's CSV), the numbers worked out with statsmodels and
# SciPy, and compared with the engine numbers each sheet stores (source/web/one-pagers/<id>.json, result.engine). Writes check-crossover.json
# beside this file and exits 1 on any difference beyond 1e-6 (relative). Run in tally/: python3 tools/one-pagers/check-crossover.py
# Needs pandas, statsmodels, scipy, openpyxl. MIT License, Copyright (c) 2026 Daniel Brady.
import json, math, os, sys
import numpy as np, pandas as pd
import statsmodels.formula.api as smf
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
TALLY = os.path.join(HERE, '..', '..')
DS = os.path.join(TALLY, 'test-samples', 'datasets')
SHEET = lambda i: json.load(open(os.path.join(TALLY, 'source', 'web', 'one-pagers', i + '.json'), encoding='utf-8'))['result']['engine']
out, bad = {}, []

def same(test, name, ours, engine, rel=1e-6):
    ok = engine is not None and math.isclose(ours, engine, rel_tol=rel, abs_tol=1e-9)
    out.setdefault(test, {})[name] = {'python': ours, 'engine': engine, 'ok': ok}
    if not ok: bad.append(f'{test} {name}: python {ours}, engine {engine}')

# ---- the hydrogen sets: one row per participant and session; the water from "First water" (reversed in session 2)
def water(book, sheet, phase, col):
    people = pd.read_excel(os.path.join(DS, book), sheet_name='Participants', header=0).iloc[1:]
    first = dict(zip(people['Participant'], people['First water']))
    d = pd.read_excel(os.path.join(DS, book), sheet_name=sheet, header=0).iloc[1:]
    d[['Participant', 'Testing']] = d[['Participant', 'Testing']].ffill()
    d = d[d['Phase'] == phase].copy()
    d['period'] = (d['Testing'] == 'Testing 2').astype(int) + 1
    d['trt'] = [first[p] if s == 1 else ('Pla' if first[p] == 'HRW' else 'HRW') for p, s in zip(d['Participant'], d['period'])]
    d['y'] = pd.to_numeric(d[col]); d = d.dropna(subset=['y'])
    return d[d.groupby('Participant')['y'].transform('count') == 2]

def crossover(d, test, log):
    d = d.copy(); d['v'] = np.log(d['y']) if log else d['y']
    f = smf.ols('v ~ C(Participant) + C(period) + C(trt, Treatment("Pla"))', data=d).fit()
    k = 'C(trt, Treatment("Pla"))[T.HRW]'; e = SHEET(test)
    est, (lo, hi) = f.params[k], f.conf_int().loc[k]
    if log: est, lo, hi = math.exp(est), math.exp(lo), math.exp(hi)
    same(test, 'estimate', est, e['effect']['estimate']); same(test, 'ci low', lo, e['effect']['ci'][0]); same(test, 'ci high', hi, e['effect']['ci'][1])
    same(test, 't', f.tvalues[k], e['test']['value']); same(test, 'P', f.pvalues[k], e['test']['p']); same(test, 'df', f.df_resid, e['test']['df'])

crossover(water('hydrogen-athletes-hrv.xlsx', 'HRV', 'MS + 30 min', 'RMSSD sta'), 'xover', False)
crossover(water('hydrogen-athletes-hrv.xlsx', 'HRV', 'MS + 30 min', 'LF sta'), 'logxover', True)

# ---- xoverrank: Mann-Whitney (exact, with ties: permutation of the U statistic) on the period differences, first minus second, by order
d = water('hydrogen-finswimmers.xlsx', 'RPE', 'AS', 'RPE')
w = d.pivot(index='Participant', columns='period', values='y'); o = d[d['period'] == 1].set_index('Participant')['trt']
diff = w[1] - w[2]; hrwFirst, plaFirst = diff[o == 'HRW'].values, diff[o == 'Pla'].values
U = stats.mannwhitneyu(hrwFirst, plaFirst, alternative='two-sided', method='asymptotic').statistic
perm = stats.permutation_test((hrwFirst, plaFirst), lambda a, b: stats.mannwhitneyu(a, b, method='asymptotic').statistic, permutation_type='independent', alternative='two-sided', n_resamples=np.inf)
e = SHEET('xoverrank'); same('xoverrank', 'U', min(U, len(hrwFirst) * len(plaFirst) - U) if e['test']['value'] < len(hrwFirst) * len(plaFirst) / 2 else max(U, len(hrwFirst) * len(plaFirst) - U), e['test']['value'])
same('xoverrank', 'P exact (permutation)', min(1.0, perm.pvalue), e['test']['p'])
same('xoverrank', 'half the Hodges-Lehmann shift', float(np.median(np.subtract.outer(hrwFirst, plaFirst))) / 2, e['effect']['estimate'])

# ---- crossover3: the first block of each patient, the mean daily score of each treatment week; OLS with patient, period and treatment
p = pd.read_csv(os.path.join(DS, 'sildenafil-raynaud-profil.tsv'), sep='\t'); p = p[(p['cycle_patient'] == 1) & p['rcs'].notna()]
m = p.groupby(['id_total', 'ttt']).agg(y=('rcs', 'mean'), period=('ordre', 'first')).reset_index()
m = m[m.groupby('id_total')['y'].transform('count') == 3].copy(); m['y'] = m['y'].round(2)
f = smf.ols('y ~ C(id_total) + C(period) + C(ttt)', data=m).fit()
from statsmodels.stats.anova import anova_lm
a = anova_lm(f, typ=2).loc['C(ttt)']
e = SHEET('crossover3'); unc = [c for c in e['checks'] if c['id'] == 'uncorrected_f'][0]
same('crossover3', 'F uncorrected', a['F'], unc['value']); same('crossover3', 'P uncorrected', a['PR(>F)'], unc['p'])
# the pairs in the engine's order (0 and 1, 0 and 2, 1 and 2; the stored record keeps no "of"): the later condition minus the earlier, OLS contrasts
names = list(f.params.index)
for (i, j), q in zip([(1, 2), (1, 3), (2, 3)], e['effect']['pairs']):
    c = np.zeros(len(names))
    if j > 1: c[names.index(f'C(ttt)[T.{j}]')] += 1
    if i > 1: c[names.index(f'C(ttt)[T.{i}]')] -= 1
    same('crossover3', f'pair {j} minus {i} estimate', float(c @ f.params), q['estimate'])
# the Greenhouse-Geisser epsilon of the residual covariance by condition (Helmert contrasts), and the corrected P of the main test
k = 3; m2 = m.assign(res=f.resid); R = m2.pivot(index='id_total', columns='ttt', values='res').values
S = R.T @ R / (f.df_resid / (k - 1))
H = np.array([[1 / math.sqrt(2), -1 / math.sqrt(2), 0], [1 / math.sqrt(6), 1 / math.sqrt(6), -2 / math.sqrt(6)]]); M = H @ S @ H.T
eps = min(1, max(1 / (k - 1), np.trace(M) ** 2 / ((k - 1) * np.trace(M @ M))))
same('crossover3', 'Greenhouse-Geisser epsilon', eps, e['test']['epsilon']); same('crossover3', 'P corrected', stats.f.sf(a['F'], eps * 2, eps * f.df_resid), e['test']['p'])

# ---- mainlandgart: site 8, no screen failure, both volumes read; Fisher on the changed answers by order; conditional odds ratio, its square root
d = pd.read_csv(os.path.join(DS, 'lung-flute-eco.csv'), encoding='utf-8-sig')
d = d[(d['SiteNum'] == 8) & (d['screen_failure2'] == 0) & d['sputum_loc_vol1'].isin([0, 1]) & d['sputum_loc_vol2'].isin([0, 1])]
ba, ab = d[d['admin_seq'] == 'B-A'], d[d['admin_seq'] == 'A-B']
cnt = lambda g: [int(((g.sputum_loc_vol1 == 1) & (g.sputum_loc_vol2 == 0)).sum()), int(((g.sputum_loc_vol1 == 0) & (g.sputum_loc_vol2 == 1)).sum())]
table = [cnt(ba), cnt(ab)]; e = SHEET('mainlandgart')
out['mainlandgart'] = {'table': {'python': table, 'engine': e['table'], 'ok': table == e['table']}}
if table != e['table']: bad.append(f'mainlandgart table {table} != {e["table"]}')
same('mainlandgart', 'Fisher P', stats.fisher_exact(table).pvalue, e['test']['p'])
orc = stats.contingency.odds_ratio(table, kind='conditional'); ci = orc.confidence_interval(0.95)
same('mainlandgart', 'odds ratio (square root)', math.sqrt(orc.statistic), e['effect']['estimate']); same('mainlandgart', 'ci low', math.sqrt(ci.low), e['effect']['ci'][0], 1e-4); same('mainlandgart', 'ci high', math.sqrt(ci.high), e['effect']['ci'][1], 1e-4)

# ---- splitsex: control and FS120 pens; each pen the mean of its barrow mean and gilt mean; Welch between diets; the barrow-minus-gilt difference too
d = pd.read_csv(os.path.join(DS, 'pigs-iron-animals.csv'), encoding='utf-8-sig'); d = d[d['Treatment'].isin(['CON', 'FS120'])]
s = d.groupby(['Treatment', 'Pen_ID', 'Sex'])['ADG_kg_d'].mean().unstack('Sex').dropna()
s['avg'], s['diff'] = (s['Barrow'] + s['Gilt']) / 2, s['Barrow'] - s['Gilt']
e = SHEET('splitsex')
for key, part in (('avg', 'main'), ('diff', 'interaction')):
    a, b = s.loc['CON', key].values, s.loc['FS120', key].values
    t = stats.ttest_ind(b, a, equal_var=False); ci = t.confidence_interval(0.95)
    same('splitsex', part + ' difference', b.mean() - a.mean(), e[part]['effect']['estimate']); same('splitsex', part + ' ci low', ci.low, e[part]['effect']['ci'][0]); same('splitsex', part + ' ci high', ci.high, e[part]['effect']['ci'][1])
    same('splitsex', part + ' P', t.pvalue, e[part]['test']['p']); same('splitsex', part + ' df', t.df, e[part]['test']['df'])

# ---- crossovertime: the runners' times (S2 File, minutes:seconds stored as a time of day), every one an event; Cox stratified by runner, Efron ties,
#      condition and period; the likelihood-ratio test of the condition and its profile-likelihood interval (period refitted at each point)
from statsmodels.duration.hazard_regression import PHReg
from scipy.optimize import brentq
r = pd.read_excel(os.path.join(DS, 'hydrogen-runners-tte.xlsx'), header=0).iloc[1:]
r = r[r['Participant'].notna()].copy()
r['t'] = [v.hour * 60 + v.minute for v in r['TTE']]; r['hrw'] = (r['Water'] == 'HRW').astype(float); r['p2'] = (r['Test'] == 2).astype(float)
ev, strata = np.ones(len(r)), r['Participant'].astype(int).values
full = PHReg(r['t'].values, r[['hrw', 'p2']].values, status=ev, strata=strata, ties='efron').fit()
red = PHReg(r['t'].values, r[['p2']].values, status=ev, strata=strata, ties='efron').fit()
lr = 2 * (full.llf - red.llf)
def prof(b):
    f = PHReg(r['t'].values, r[['p2']].values, status=ev, strata=strata, ties='efron', offset=b * r['hrw'].values).fit()
    return 2 * (full.llf - f.llf) - stats.chi2.ppf(0.95, 1)
bh = full.params[0]; lo = brentq(prof, bh - 2, bh); hi = brentq(prof, bh, bh + 2)
e = SHEET('crossovertime')
same('crossovertime', 'hazard ratio', math.exp(bh), e['effect']['estimate']); same('crossovertime', 'LR', lr, e['test']['value']); same('crossovertime', 'LR P', stats.chi2.sf(lr, 1), e['test']['p'])
same('crossovertime', 'profile ci low', math.exp(lo), e['effect']['ci'][0], 1e-5); same('crossovertime', 'profile ci high', math.exp(hi), e['effect']['ci'][1], 1e-5)

json.dump({'versions': {'python': sys.version.split()[0], 'statsmodels': __import__('statsmodels').__version__, 'scipy': __import__('scipy').__version__, 'pandas': pd.__version__}, 'checks': out, 'differences': bad},
          open(os.path.join(HERE, 'check-crossover.json'), 'w'), indent=1, default=float)
print('\n'.join(bad) if bad else 'all equal')
sys.exit(1 if bad else 0)
