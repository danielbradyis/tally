// Tests for ancova.mjs: ancova, additive, fourpl. Every number is checked against an independent tool:
//   R 4.3.3 car 3.1.2 and emmeans 1.10.0 (G7.ancova.1, refs-2.json; numbers only), statsmodels 0.15.0 (REF below,
//   made by the Python script at the end of this file: OLS, anova_lm typ 2, t_test, HC3), and own SciPy against R nls
//   (G3.fit4pl.1, refs-nls.json); SciPy 1.18.1 least_squares for the LL3 sensitivity.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../ancova.mjs';

const dir = new URL('../../../docs/research/2026-11-16%20R%20reference%20values/', import.meta.url);
const cases = f => JSON.parse(readFileSync(new URL(f, dir))).cases;
const G7 = cases('refs-2.json').find(c => c.id === 'G7.ancova.1');
const FPL = cases('refs-nls.json').find(c => c.id === 'G3.fit4pl.1');
const REF = {"additive": {"data": {"y": [18.35, 21.24, 25.04, 20.98, 23.45, 22.05, 23.41, 27.92, 25.34, 22.34, 22.07, 24.28, 22.18, 21.59, 13.7, 24.03, 18.45, 26.42, 25.25, 30.96, 20.19, 32.5, 15.67, 24.89], "group": ["A", "A", "A", "A", "A", "A", "A", "B", "B", "B", "B", "B", "B", "B", "B", "B", "C", "C", "C", "C", "C", "C", "C", "C"], "sex": ["F", "M", "F", "F", "F", "M", "M", "M", "M", "M", "M", "M", "M", "F", "F", "F", "M", "F", "M", "F", "F", "M", "F", "F"], "batch": ["b2", "b2", "b3", "b1", "b3", "b1", "b2", "b1", "b3", "b1", "b2", "b3", "b2", "b1", "b1", "b3", "b1", "b2", "b1", "b2", "b2", "b1", "b1", "b1"], "start": [17.5, 19.1, 23.6, 18.1, 24.7, 20.2, 22.1, 21.8, 21.1, 20.0, 18.6, 19.4, 17.6, 20.5, 12.2, 19.7, 12.7, 21.3, 18.6, 27.4, 17.0, 27.6, 12.5, 19.9]}, "F": 11.993117882623281, "p": 0.0005641473382510041, "dfRes": 17.0, "B": {"est": 1.8223352263919805, "se": 0.7040651281716492, "p": 0.019137138732604433, "lo": 0.3368876511662249, "hi": 3.307782801617736}, "C": {"est": 3.536308222031333, "se": 0.7234135512332195, "p": 0.00013849960313513563, "lo": 2.010039042423767, "hi": 5.062577401638899}, "CminusB": {"est": 1.7139729956393523, "p": 0.031491801009228076}, "sexM": 1.628067276344126, "slope": 0.9763037963857522, "hc3": {"B": {"se": 0.8907789062064366, "p": 0.05657128011421092}, "C": {"se": 0.8668538543568164, "p": 0.0007806226163999076}}, "adjMeans": {"A": 21.208721539676716, "B": 23.031056766068698, "C": 24.74502976170805}}, "ancovaLog": {"data": {"y": [8.62, 15.91, 19.72, 10.36, 19.41, 15.73, 16.27, 14.81, 12.95, 16.02, 14.94, 18.28, 19.53, 16.87, 11.56, 14.51, 23.8, 9.52], "group": ["ctl", "ctl", "ctl", "ctl", "ctl", "ctl", "ctl", "ctl", "trt", "trt", "trt", "trt", "trt", "trt", "trt", "trt", "trt", "trt"], "x": [18.68, 20.88, 35.97, 13.45, 23.84, 24.97, 23.79, 36.5, 15.32, 14.95, 13.2, 21.44, 23.16, 21.19, 10.44, 18.25, 26.51, 10.78]}, "ratio": 1.3257206755439306, "lo": 1.085696609691719, "hi": 1.6188088770616165, "t": 3.0088730419134064, "p": 0.008812054056585306, "df": 15.0, "slope": 0.6784624921052484, "slopesF": 0.34603881824025695, "slopesP": 0.5657336582889367, "hc3se": 0.10195916166721077, "geoAdj": {"ctl": 12.817625208186577, "trt": 16.99259074986603}, "raw": {"est": 3.9494300648780607, "lo": 0.7140209405682874, "hi": 7.184839189187834}}, "g7hc3": {"B": {"est": 2.325665286508452, "se": 1.255218218205677, "p": 0.07872670928216421, "pOls": 0.07817985088333583}, "C": {"est": 2.0445203486013037, "se": 1.4628375564178053, "p": 0.17753294138055056, "pOls": 0.09766225155875137}}, "ll3": {"b": 0.9559549794362181, "d": 101.57097134231059, "e": 2.2574777133277255, "rss": 207.46236743860615}};
const M = await load();
const close = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test('ancova, three groups: G7.ancova.1 against R car (F, p, slope, slopes F) and emmeans (adjusted means, SE) at 1e-9', () => {
  const r = M.ancova(G7.args[0], { group: 'g' }), e = G7.expect;
  assert.equal(r.ok, true);
  close(r.test.value, e['g.F'], 1e-9, 'g.F'); close(r.test.p, e['g.p'], 1e-9, 'g.p');
  const x = r.model.rows.find(q => q.term === 'x'); close(x.F, e['x.F'], 1e-9, 'x.F'); close(x.p, e['x.p'], 1e-9, 'x.p');
  close(r.model.slopes[0].estimate, e.slope, 1e-9, 'slope');
  const hs = r.checks.find(c => c.id === 'homogeneity_of_slopes');
  close(hs.value, e['slopes.F'], 1e-9, 'slopes.F'); close(hs.p, e['slopes.p'], 1e-9, 'slopes.p'); assert.equal(hs.outcome, 'no_clear_difference');
  r.adjustedMeans.rows.forEach((m, i) => { close(m.estimate, e['adjMean.' + i], 1e-9, 'adjMean'); close(m.se, e['adjMean.se.' + i], 1e-9, 'adjMean.se'); });
  // contrasts against A: the treatment coefficients (statsmodels), Holm over 2; HC3 sensitivity
  const [b, c] = r.effect.contrasts;
  close(b.estimate, REF.g7hc3.B.est, 1e-9, 'B-A'); close(b.p, REF.g7hc3.B.pOls, 1e-9, 'p B-A'); close(c.p, REF.g7hc3.C.pOls, 1e-9, 'p C-A');
  const lo = Math.min(b.p, c.p), h2 = [Math.min(1, 2 * lo), Math.min(1, Math.max(2 * lo, Math.max(b.p, c.p)))];
  close(b.pHolm, b.p <= c.p ? h2[0] : h2[1], 1e-12, 'Holm B'); close(c.pHolm, c.p < b.p ? h2[0] : h2[1], 1e-12, 'Holm C');
  assert.equal(r.effect.family.size, 2); assert.equal(r.sensitivity.id, 'hc3');
  const s = r.sensitivity.result.contrasts;
  close(s[0].se, REF.g7hc3.B.se, 1e-9, 'HC3 se B'); close(s[0].p, REF.g7hc3.B.p, 1e-9, 'HC3 p B');
  close(s[1].se, REF.g7hc3.C.se, 1e-9, 'HC3 se C'); close(s[1].p, REF.g7hc3.C.p, 1e-9, 'HC3 p C');
});

test('ancova, two groups on logs: ratio, interval, t, slope, slopes F, geometric adjusted means, raw-scale sensitivity (statsmodels)', () => {
  const R = REF.ancovaLog, r = M.ancova(R.data, { log: true });
  assert.equal(r.ok, true); assert.equal(r.scale, 'log'); assert.equal(r.covariate.scale, 'log');
  close(r.effect.estimate, R.ratio, 1e-9, 'ratio'); close(r.effect.ci[0], R.lo, 1e-9, 'lo'); close(r.effect.ci[1], R.hi, 1e-9, 'hi');
  close(r.test.value, R.t, 1e-9, 't'); close(r.test.p, R.p, 1e-9, 'p'); assert.equal(r.test.df, R.df);
  close(r.test.F, R.t * R.t, 1e-9, 't squared is F');
  close(r.model.slopes[0].estimate, R.slope, 1e-9, 'slope');
  const hs = r.checks[0]; close(hs.value, R.slopesF, 1e-9, 'slopes F'); close(hs.p, R.slopesP, 1e-9, 'slopes p');
  close(r.adjustedMeans.rows[0].estimate, R.geoAdj.ctl, 1e-9, 'geo adj ctl'); close(r.adjustedMeans.rows[1].estimate, R.geoAdj.trt, 1e-9, 'geo adj trt');
  assert.equal(r.resultClass, 'C0_difference');
  assert.equal(r.sensitivity.id, 'raw_scale');
  const raw = r.sensitivity.result.effect; close(raw.estimate, R.raw.est, 1e-9, 'raw'); close(raw.ci[0], R.raw.lo, 1e-9, 'raw lo'); close(raw.ci[1], R.raw.hi, 1e-9, 'raw hi');
  assert.equal(r.sensitivity.sameClass, true);
  // with a SESOI of ratio 1.5 the interval crosses it: C2
  assert.equal(M.ancova(R.data, { log: true, sesoi: 1.5 }).resultClass, 'C2');
  // without log, the sealed sensitivity is HC3 on the same model
  assert.equal(M.ancova(R.data, {}).sensitivity.id, 'hc3');
});

test('additive: Type II F, adjusted differences, every pair, block size, emmeans grid means, HC3 (statsmodels)', () => {
  const R = REF.additive, o = { blocks: ['sex', 'batch'], start: 'start' };
  const r = M.additive(R.data, o);
  assert.equal(r.ok, true);
  close(r.test.value, R.F, 1e-9, 'F'); close(r.test.p, R.p, 1e-9, 'p'); assert.deepEqual(r.test.df, [2, R.dfRes]);
  for (const [i, l] of [[0, 'B'], [1, 'C']]) { const c = r.effect.contrasts[i];
    close(c.estimate, R[l].est, 1e-9, l); close(c.se, R[l].se, 1e-9, l + ' se'); close(c.p, R[l].p, 1e-9, l + ' p'); close(c.ci[0], R[l].lo, 1e-9, l + ' lo'); close(c.ci[1], R[l].hi, 1e-9, l + ' hi'); }
  close(r.model.slopes[0].estimate, R.slope, 1e-9, 'start slope');
  close(r.blocks.used.find(b => b.col === 'sex').difference, R.sexM, 1e-9, 'sex M - F'); assert.equal(r.blocks.used.find(b => b.col === 'batch').difference, null);
  for (const m of r.adjustedMeans.rows) close(m.estimate, R.adjMeans[m.name], 1e-9, 'adj ' + m.name);
  r.sensitivity.result.contrasts.forEach((s, i) => { const l = 'BC'[i]; close(s.se, R.hc3[l].se, 1e-9, 'HC3 se ' + l); close(s.p, R.hc3[l].p, 1e-9, 'HC3 p ' + l); });
  const pr = M.additive(R.data, { ...o, follow: 'pairs' });
  assert.equal(pr.effect.family.size, 3);
  const cb = pr.effect.contrasts.find(c => c.of[0] === 'C' && c.of[1] === 'B'); close(cb.estimate, R.CminusB.est, 1e-9, 'C-B'); close(cb.p, R.CminusB.p, 1e-9, 'C-B p');
  // HC3 for C - B uses the covariance term (statsmodels 0.15.0 t_test on the HC3 fit)
  const hb = pr.sensitivity.result.contrasts.find(c => c.of[0] === 'C' && c.of[1] === 'B'); close(hb.se, 0.885612613148796, 1e-9, 'HC3 se C-B'); close(hb.p, 0.06976079285846576, 1e-9, 'HC3 p C-B');
  // Holm over the planned 3
  const ps = pr.effect.contrasts.map(c => c.p).sort((a, b) => a - b), h = [3 * ps[0], Math.max(3 * ps[0], 2 * ps[1]), Math.max(3 * ps[0], 2 * ps[1], ps[2])].map(v => Math.min(1, v));
  assert.deepEqual(pr.effect.contrasts.map(c => c.pHolm).sort((a, b) => a - b).map(v => +v.toPrecision(12)), h.map(v => +v.toPrecision(12)));
});

test('additive: the 5-df rule for further covariates, one-level blocks, and refusals', () => {
  const R = REF.additive, d = { ...R.data, extra: R.data.start.map((v, i) => v * (1 + (i % 3) / 10)), one: R.data.y.map(() => 'x') };
  const r = M.additive(d, { blocks: ['sex', 'batch', 'one'], start: 'start', covariates: ['extra'] });
  assert.equal(r.ok, true); assert.deepEqual(r.blocks.unused, ['one']);
  // 24 units, terms 1 + 1 + 2 + 1 + 2 = 7, one more leaves 16 df: kept
  assert.deepEqual(r.covariatesDropped, []); assert.equal(r.model.slopes.length, 2);
  const small = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => i % 2 === 0)]));
  const s = M.additive(small, { blocks: ['sex', 'batch'], start: 'start', covariates: ['extra'] });
  assert.equal(s.ok, true); assert.deepEqual(s.covariatesDropped, ['extra']);
  assert.equal(M.additive(R.data, {}).reason, 'nothing_to_allow_for');
  assert.equal(M.additive(R.data, { blocks: ['sex'], start: 'start', logCovariates: 'yes' }).reason, 'bad_log_covariates');
  assert.equal(M.additive(R.data, { blocks: ['sex'], start: 'start', log: true, logCovariates: true }).start.scale, 'log');
  assert.equal(M.additive(R.data, { blocks: ['sex'], start: 'start', log: true, logCovariates: false }).start.scale, 'raw');
  assert.equal(M.additive({ ...R.data, val: R.data.y, y: R.data.start }, { response: 'val', blocks: ['sex'], start: 'y' }).reason, 'bad_columns');
  assert.equal(M.additive({ ...R.data, y: R.data.y.map((v, i) => (i ? v : 'a')) }, { blocks: ['sex'] }).reason, 'values_not_numbers');
  assert.equal(M.additive({ ...R.data, sex: R.data.sex.map((v, i) => (i ? v : '')) }, { blocks: ['sex'] }).reason, 'missing_values');
  assert.equal(M.additive(R.data, { blocks: ['nope'] }).reason, 'bad_columns');
  assert.equal(M.additive(R.data, { blocks: ['sex'], control: 'Z' }).reason, 'bad_control');
  assert.equal(M.additive(R.data, { blocks: ['sex'], log: true, start: 'start' }).ok, true);
  // a block that is the group under another name is aliased
  assert.equal(M.additive({ ...R.data, copy: R.data.group.slice() }, { blocks: ['copy'] }).reason, 'aliased_terms');
});

test('ancova refusals and checks', () => {
  const d = G7.args[0];
  assert.equal(M.ancova(d, {}).reason, 'bad_columns'); // no 'group' column
  assert.equal(M.ancova({ ...d, x: d.x.map(() => 1) }, { group: 'g' }).reason, 'covariate_has_no_spread');
  assert.equal(M.ancova({ ...d, y: d.y.map(v => -v) }, { group: 'g', log: true }).reason, 'log_needs_positive_values');
  assert.equal(M.ancova({ g: ['A', 'B', 'B'], x: [1, 2, 3], y: [1, 2, 4] }, { group: 'g' }).reason, 'fewer_than_2_units');
  assert.equal(M.ancova({ g: d.g.map(() => 'A'), x: d.x, y: d.y }, { group: 'g' }).reason, 'wrong_number_of_groups');
  assert.equal(M.ancova({ ...d, x: d.x.slice(1) }, { group: 'g' }).reason, 'columns_differ_in_length');
  assert.equal(M.ancova(d, { group: 'g', levels: ['A', 'B'] }).reason, 'bad_levels');
  const r = M.ancova(d, { group: 'g', control: 'C' });
  assert.deepEqual(r.levels, ['C', 'A', 'B']); assert.deepEqual(r.effect.contrasts[0].of, ['A', 'C']);
  close(r.effect.contrasts[0].estimate, -REF.g7hc3.C.est, 1e-9, 'A - C');
  // slopes that differ: y depends on x in group B only
  const x = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6], g = x.map((_, i) => (i < 6 ? 'A' : 'B')), y = x.map((v, i) => (i < 6 ? 5 + [0.1, -0.2, 0.15, -0.1, 0.2, -0.05][i] : 2 * v + [0.1, -0.1, 0.2, -0.2, 0.05, 0][i - 6]));
  assert.equal(M.ancova({ g, x, y }, { group: 'g' }).checks[0].outcome, 'slopes_differ');
  assert.equal(M.ancova(null).ok, false); assert.equal(M.ancova(d, 'junk').ok, false);
});

test('fourpl: G3.fit4pl.1 EC50 and profile interval (SciPy, R nls), curve estimates, LL3 sensitivity (SciPy)', () => {
  const r = M.fourpl({ dose: FPL.inputs.x, y: FPL.inputs.y }), e = FPL.expect;
  assert.equal(r.ok, true); assert.equal(r.effect.reported, true);
  close(r.effect.estimate, e.e, 1e-6, 'EC50');
  close(r.effect.ci[0], e['e.lo'], 1e-5, 'EC50 lo'); close(r.effect.ci[1], e['e.hi'], 1e-5, 'EC50 hi');
  for (const k of ['b', 'c', 'd']) close(r.curve.estimates[k], e[k], 1e-6, k);
  close(r.curve.rss, e.rss, 1e-6, 'rss');
  assert.equal(r.checks.find(c => c.id === 'ec50_within_doses').outcome, 'inside');
  const s = r.sensitivity.result; close(s.estimates.e, REF.ll3.e, 1e-6, 'LL3 e'); close(s.rss, REF.ll3.rss, 1e-6, 'LL3 rss'); close(s.ec50.estimate, REF.ll3.e, 1e-6, 'LL3 EC50');
  assert.equal(r.sensitivity.sameClass, true);
});

test('fourpl: refuses to report an EC50 the data cannot pin down; refusals', () => {
  // the curve has barely started falling by the highest dose (true EC50 = 50, doses to 3)
  const dose = [0.01, 0.01, 0.03, 0.03, 0.1, 0.1, 0.3, 0.3, 1, 1, 3, 3], noise = [1.2, -0.8, 0.5, -1.1, 0.9, -0.4, 1.3, -0.6, -0.9, 0.7, 0.4, -1.2];
  const y = dose.map((x, i) => 100 / (1 + x / 50) + noise[i]);
  const r = M.fourpl({ dose, y });
  assert.equal(r.ok, true); assert.equal(r.effect.reported, false); assert.equal(r.effect.estimate, null);
  assert.equal(r.effect.reason, 'ec50_not_pinned'); assert.deepEqual(r.effect.unreported.ciState, ['value', 'open']);
  assert.equal(M.fourpl({ dose: [1, 2, 3, 4], y: [1, 2, 3, 4] }).reason, 'fewer_than_5_doses');
  assert.equal(M.fourpl({ dose: [-1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5] }).reason, 'negative_dose');
  assert.equal(M.fourpl({ dose: [1, 2], y: [1] }).reason, 'columns_differ_in_length');
  assert.equal(M.fourpl({ dose: [1, 2, 3, 4, 'a'], y: [1, 2, 3, 4, 5] }).reason, 'values_not_numbers');
  assert.equal(M.fourpl(null).reason, 'bad_columns');
});

/* The script that made REF (statsmodels 0.15.0, SciPy 1.18.1, NumPy 2.5.3, pandas; run with python3):
import json, numpy as np, pandas as pd, statsmodels.formula.api as smf, statsmodels.api as sm, scipy
from statsmodels.stats.anova import anova_lm
from scipy.optimize import least_squares
out={}
rng=np.random.default_rng(2611)
# additive: 3 groups unbalanced (7,9,8), sex (2), batch (3), start covariate
n=[7,9,8]; g=sum([[l]*k for l,k in zip('ABC',n)],[]); N=len(g)
sex=list(rng.choice(['F','M'],N)); batch=list(rng.choice(['b1','b2','b3'],N))
start=np.round(rng.normal(20,4,N),1)
eff={'A':0,'B':1.5,'C':3.0}
y=np.round(5+0.8*start+np.array([eff[v] for v in g])+np.where(np.array(sex)=='M',2,0)+np.array([{'b1':0,'b2':-1,'b3':1}[b] for b in batch])+rng.normal(0,1.5,N),2)
df=pd.DataFrame(dict(y=y,group=g,sex=sex,batch=batch,start=start))
m=smf.ols('y ~ C(group) + C(sex) + C(batch) + start',df).fit()
a2=anova_lm(m,typ=2)
r={'data':{k:(list(map(float,v)) if k in('y','start') else list(v)) for k,v in df.items()}}
r['F']=a2.loc['C(group)','F']; r['p']=a2.loc['C(group)','PR(>F)']; r['dfRes']=m.df_resid
ci=m.conf_int()
for l in 'BC':
    k=f'C(group)[T.{l}]'; r[l]={'est':m.params[k],'se':m.bse[k],'p':m.pvalues[k],'lo':ci.loc[k,0],'hi':ci.loc[k,1]}
c=np.zeros(len(m.params)); c[list(m.params.index).index('C(group)[T.C]')]=1; c[list(m.params.index).index('C(group)[T.B]')]=-1
t=m.t_test(c); r['CminusB']={'est':float(t.effect[0]),'p':float(t.pvalue)}
r['sexM']=m.params['C(sex)[T.M]']; r['slope']=m.params['start']
h=m.get_robustcov_results(cov_type='HC3')
names=list(m.params.index); r['hc3']={l:{'se':float(h.bse[names.index(f'C(group)[T.{l}]')]),'p':float(h.pvalues[names.index(f'C(group)[T.{l}]')])} for l in 'BC'}
# emmeans-style adjusted means: average predictions over the sex x batch grid, start at its mean
am={}
for l in 'ABC':
    grid=pd.DataFrame([dict(group=l,sex=s,batch=b,start=df.start.mean()) for s in ['F','M'] for b in ['b1','b2','b3']])
    am[l]=float(m.predict(grid).mean())
r['adjMeans']=am
out['additive']=r
# ancova two groups on logs (log y, log x)
n2=[8,10]; g2=['ctl']*8+['trt']*10; x2=np.round(np.exp(rng.normal(3,0.3,18)),2)
y2=np.round(np.exp(0.5+0.7*np.log(x2)+np.where(np.array(g2)=='trt',0.25,0)+rng.normal(0,0.15,18)),2)
d2=pd.DataFrame(dict(y=np.log(y2),group=g2,x=np.log(x2)))
m2=smf.ols('y ~ C(group) + x',d2).fit(); k='C(group)[T.trt]'; ci2=m2.conf_int()
mi=smf.ols('y ~ C(group) * x',d2).fit(); cmp=anova_lm(m2,mi)
h2=m2.get_robustcov_results(cov_type='HC3')
out['ancovaLog']={'data':{'y':list(map(float,y2)),'group':g2,'x':list(map(float,x2))},'ratio':float(np.exp(m2.params[k])),'lo':float(np.exp(ci2.loc[k,0])),'hi':float(np.exp(ci2.loc[k,1])),
  't':float(m2.tvalues[k]),'p':float(m2.pvalues[k]),'df':m2.df_resid,'slope':float(m2.params['x']),'slopesF':float(cmp.F[1]),'slopesP':float(cmp['Pr(>F)'][1]),
  'hc3se':float(h2.bse[list(m2.params.index).index(k)]), 'geoAdj':{l:float(np.exp(m2.predict(pd.DataFrame(dict(group=[l],x=[d2.x.mean()])))[0])) for l in ['ctl','trt']}}
# raw-scale sensitivity for the log case
m3=smf.ols('y ~ C(group) + x',pd.DataFrame(dict(y=y2,group=g2,x=x2))).fit(); out['ancovaLog']['raw']={'est':float(m3.params[k]),'lo':float(m3.conf_int().loc[k,0]),'hi':float(m3.conf_int().loc[k,1])}
# G7 HC3 (statsmodels) for the 3-group ancova
G7=json.load(open('/home/user/Oscail/tally/docs/research/2026-11-16 R reference values/refs-2.json'))
G7=[c for c in (G7 if isinstance(G7,list) else G7['cases']) if c['id']=='G7.ancova.1'][0]['args'][0]
m7=smf.ols('y ~ C(g) + x',pd.DataFrame(G7)).fit(); h7=m7.get_robustcov_results(cov_type='HC3'); nm=list(m7.params.index)
out['g7hc3']={l:{'est':float(m7.params[f'C(g)[T.{l}]']),'se':float(h7.bse[nm.index(f'C(g)[T.{l}]')]),'p':float(h7.pvalues[nm.index(f'C(g)[T.{l}]')]),'pOls':float(m7.pvalues[f'C(g)[T.{l}]'])} for l in 'BC'}
# LL3 on G3.fit4pl.1 data (SciPy least_squares), e
x=np.array([0.01,0.01,0.03,0.03,0.1,0.1,0.3,0.3,1,1,3,3,10,10,30,30,100,100.]); yy=np.array([97.9,99.3,104.4,101.4,92.5,97.4,89.3,91.6,66.4,71.9,41.9,45.9,18,18.6,4.1,15.3,0.1,9.2])
f3=least_squares(lambda p: p[1]/(1+np.exp(p[0]*(np.log(x)-np.log(p[2]))))-yy,[1,100,2],method='lm',xtol=1e-15,ftol=1e-15,gtol=1e-15)
out['ll3']={'b':f3.x[0],'d':f3.x[1],'e':f3.x[2],'rss':float(np.sum(f3.fun**2))}
print(json.dumps(out,default=float))
*/
/* Added after the review (appended to the script above, run the same way):
hcb = h.t_test(c); print(json.dumps({'se': float(np.asarray(hcb.sd).ravel()[0]), 'p': float(np.asarray(hcb.pvalue).ravel()[0])}))
*/

// No upper plateau (y = 10 + 3 sqrt(dose)): LL4 runs off to e ~ 5e5, which nls flags status 'boundary', reason 'notIdentifiable'.
const FLAT = { dose: [0, 0, 0, 0.3, 0.3, 0.3, 1, 1, 1, 3, 3, 3, 10, 10, 10, 30, 30, 30, 100, 100, 100],
  y: [10.4, 9.7, 10.1, 11.14, 11.84, 11.94, 12.9, 13.5, 12.8, 15.3, 14.8, 15.5, 19.69, 19.19, 19.49, 26.83, 26.23, 26.33, 40.3, 39.6, 40.1] };
test('fourpl: a non-identifiable curve (no upper plateau) is shown flagged, with no EC50 and no interval', () => {
  const r = M.fourpl(FLAT);
  assert.equal(r.ok, true);
  assert.equal(r.curve.status, 'boundary'); assert.equal(r.curve.reportable, false); assert.equal(r.curve.reason, 'curve_not_identifiable');
  assert.equal(r.curve.identifiability.kind, 'runaway'); assert.equal(r.curve.validated, 'selfOnly');
  assert.ok(r.curve.information.estimates.e > 1000 * 100); assert.ok(r.curve.information.se.e > 0);
  assert.equal(r.curve.estimates, undefined); assert.equal(r.curve.ec50.estimate, null); assert.equal(r.curve.ec50.ci, undefined);
  assert.equal(r.effect.reported, false); assert.equal(r.effect.estimate, null); assert.equal(r.effect.reason, 'curve_not_identifiable'); assert.equal(r.effect.unreported, null);
  assert.equal(r.checks.find(c => c.id === 'ec50_within_doses').outcome, 'not_computable');
  // a reportable fit passes nls's own validated value through
  assert.equal(M.fourpl({ dose: FPL.inputs.x, y: FPL.inputs.y }).curve.validated, 'reference');
});

// ancova2: two factors with a start value, three seeded datasets (refs-ancova2.json, made by make_refs_ancova2.R: R lm with contr.sum,
// car::Anova type 3, emmeans at the covariate mean, mvtnorm::pmvt (TVPACK) for Dunnett, sandwich HC3). Estimates 1e-8, P 1e-6 (relative, floor 1).
const A2 = JSON.parse(readFileSync(new URL('./refs-ancova2.json', import.meta.url))).cases;
for (const c of A2) test(`ancova2, ${c.id}: Type III table, interaction, adjusted means, contrasts, Holm, Dunnett, slopes checks, sensitivity (R)`, () => {
  const r = M.ancova2(c.data, { by: 'sex', log: c.log, eachLevel: c.eachLevel });
  assert.equal(r.ok, true, r.reason);
  const E = 1e-8, P = 1e-6;
  assert.equal(r.test.residualDf, c.residualDf); close(r.test.sigma, c.sigma, E, 'sigma');
  const term = { group: 'group', by: 'sex', 'group:by': 'group:sex', x: 'x' };
  for (const q of c.anova) { const m = r.test.rows.find(w => w.term === term[q.term]);
    assert.equal(m.df, q.df); close(m.ss, q.ss, E, 'ss ' + q.term); close(m.F, q.F, E, 'F ' + q.term); close(m.p, q.p, P, 'p ' + q.term); }
  assert.equal(r.effect.report === 'simple_effects', c.simple);
  assert.equal(r.interaction.present, c.anova[2].p < 0.05);
  close(r.model.slope.estimate, c.slope, E, 'slope'); close(r.covariate.overallMean, c.xMean, E, 'x mean');
  assert.equal(r.adjustedMeans.rows.length, c.means.length);
  r.adjustedMeans.rows.forEach((m, i) => { const q = c.means[i]; assert.equal(m.group, q.group); if (c.simple) assert.equal(m.sex, q.by);
    close(c.log ? m.logEstimate : m.estimate, q.estimate, E, 'mean'); close(m.se, q.se, E, 'mean se');
    const ci = c.log ? m.ci.map(Math.log) : m.ci; close(ci[0], q.lower, E, 'mean lo'); close(ci[1], q.upper, E, 'mean hi'); });
  assert.equal(r.effect.contrasts.length, c.contrasts.length); assert.equal(r.effect.family.size, c.contrasts.length);
  r.effect.contrasts.forEach((m, i) => { const q = c.contrasts[i];
    assert.equal(m.of.join(' - '), q.contrast); if (c.simple) assert.equal(m.at.sex, q.by);
    close(c.log ? m.logEstimate : m.estimate, q.estimate, E, 'est'); close(m.se, q.se, E, 'se');
    const ci = c.log ? m.ci.map(Math.log) : m.ci; close(ci[0], q.lower, E, 'lo'); close(ci[1], q.upper, E, 'hi');
    close(m.t, q.t, E, 't'); assert.equal(m.df, q.df); close(m.p, q.p, P, 'p'); close(m.pHolm, q.pHolm, P, 'Holm'); close(m.pDunnett, q.pDunnett, P, 'Dunnett');
    close(m.critical, q.critical, E, 'Dunnett critical');
    const sc = c.log ? m.simultaneousCi.map(Math.log) : m.simultaneousCi; close(sc[0], q.estimate - q.critical * q.se, E, 'sim lo'); close(sc[1], q.estimate + q.critical * q.se, E, 'sim hi'); });
  assert.equal(r.adjustedMeans.at, c.log ? 'covariate_at_geometric_mean' : 'covariate_at_mean');
  const sl = r.checks.filter(k => k.id === 'homogeneity_of_slopes');
  assert.deepEqual(sl.map(k => k.term), ['group:x', 'sex:x']);
  sl.forEach((k, i) => { close(k.value, c.slopes[i].F, E, 'slopes F'); close(k.p, c.slopes[i].p, P, 'slopes p'); assert.deepEqual(k.df, c.slopes[i].df); });
  if (c.log) {
    assert.equal(r.sensitivity.id, 'raw_scale');
    const raw = M.ancova2(c.data, { by: 'sex', eachLevel: c.eachLevel });
    assert.deepEqual(r.sensitivity.result.effect.contrasts.map(q => q.estimate), raw.effect.contrasts.map(q => q.estimate));
    assert.equal(r.sensitivity.result.effect.contrasts.length, r.effect.contrasts.length);
  } else {
    assert.equal(r.sensitivity.id, 'hc3');
    r.sensitivity.result.contrasts.forEach((m, i) => { const q = c.hc3[i];
      close(m.estimate, q.estimate, E, 'hc3 est'); close(m.se, q.se, E, 'hc3 se'); close(m.p, q.p, P, 'hc3 p'); close(m.ci[0], q.lower, E, 'hc3 lo'); close(m.ci[1], q.upper, E, 'hc3 hi'); });
  }
});

test('ancova2: refusals and the averaged route', () => {
  const c = A2[0];
  assert.equal(M.ancova2(c.data, {}).reason, 'bad_columns');
  assert.equal(M.ancova2({ ...c.data, sex: c.data.sex.map(() => 'F') }, { by: 'sex' }).reason, 'a_factor_has_one_level');
  const drop = c.data.group.map((g, i) => !(g === 'A' && c.data.sex[i] === 'M'));
  const cut = Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, v.filter((_, i) => drop[i])]));
  assert.equal(M.ancova2(cut, { by: 'sex' }).reason, 'empty_cell');
  assert.equal(M.ancova2({ ...c.data, y: c.data.y.map((v, i) => (i ? v : -1)) }, { by: 'sex', log: true }).reason, 'log_needs_positive_values');
  assert.equal(M.ancova2({ ...c.data, x: c.data.x.map(() => 3) }, { by: 'sex' }).reason, 'covariate_has_no_spread');
  // no interaction and eachLevel not asked: one contrast per line, averaged over sex with equal weights
  const r = M.ancova2(c.data, { by: 'sex' });
  assert.equal(r.effect.reason, c.simple ? 'interaction_present' : 'no_interaction');
  assert.equal(M.ancova2(c.data, { by: 'sex', eachLevel: true }).effect.reason, 'asked_each_level');
  assert.equal(M.ancova2(c.data, { by: 'sex', control: 'B' }).effect.family.control, 'B');
});
