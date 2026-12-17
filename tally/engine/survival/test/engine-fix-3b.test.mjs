// Faults confirmed against R in docs/jobs/engine-review-2026-11-29 (verify-out-edge2, -eng2, -q88; re-checked in
// verify-out-recheck1/REPORT.md) and fixed in job engine-fix-3b. The R values (R 4.3.3, survival 3.5.8) are those
// recorded in those folders' *-R.out and *_r.json files; the script that made each is named in the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const sv = createSurvival({ la, dist });
const near = (got, want, label, rel = 1e-7) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('survival.mjs basehaz: a -1/1 column is not centred (coxph nocenter = c(-1, 0, 1); surv2.R)', () => {
  const fit = sv.cox({ time: [1, 2, 3, 4, 5, 6, 7, 8], event: [1, 1, 0, 1, 1, 1, 0, 1], x: { x: [-1, 1, 1, 1, -1, 1, 1, -1] } }, {});
  const R = [0.12630856, 0.27185868, 0.27185868, 0.47348788, 0.72322842, 1.06134942, 1.06134942, 2.01679262];
  sv.basehaz(fit, { centered: true }).hazard.forEach((h, i) => near(h, R[i], 'hazard ' + i));
});
test('survival.mjs km at a time before the first: survival 1 with limits 1, 1 (summary.survfit; surv2.R)', () => {
  const a = sv.km({ time: [2, 3, 5, 7], event: [1, 0, 1, 1] }, { at: [1, 2.5] }).groups[0].at;
  assert.deepEqual([a[0].survival, a[0].se, a[0].lower, a[0].upper], [1, 0, 1, 1]);
  near(a[1].lower, 0.1279469, 'lower'); near(a[1].upper, 0.9605486, 'upper');
});
test('survival.mjs logrank: a group never at risk at an event time is left out (survdiff; surv2.R)', () => {
  const l = sv.logrank({ time: [1, 1, 5, 6, 7, 8, 9, 10], event: [0, 0, 1, 1, 1, 1, 1, 1], group: ['a', 'a', 'b', 'b', 'b', 'c', 'c', 'c'] });
  near(l.statistic, 5.0516605, 'chisq'); assert.equal(l.df, 1); near(l.p, 0.0246023, 'p', 1e-6); assert.equal(l.groupsNeverAtRisk, 1);
});
test('survival.mjs zph: unchanged when a constant is added to the times (cox.zph, lung; zph.R)', () => {
  const d = json('engine-fix-3b-zph-lung.json');
  // offset 1e9: R's default (timefix) ties the times within 1.5e-8 of their mean size, and so does Tally
  for (const [o, age, sex] of [[0, 0.1417476, 2.7184011], [1e6, 0.1417476, 2.7184011], [1e9, 0.137773, 1.211066]]) {
    const fit = sv.cox({ time: d.time.map((v) => v + o), event: d.event, x: { age: d.age, sex: d.sex } }, { ties: 'efron' });
    const z = sv.zph(fit, { transform: 'identity' });
    near(z.table[0].statistic, age, 'age at ' + o, 2e-6); near(z.table[1].statistic, sex, 'sex at ' + o, 2e-6);
  }
});
test('survival.mjs near-equal times are one time in km, logrank and Cox (aeqSurv; q88 t1_ties.R)', () => {
  let s = 0; for (let k = 0; k < 10; k++) s += 0.1;
  const D = {
    S1: { time: [0.1 + 0.2, 0.3, 0.5, 0.7 + 0.1, 0.8, 1.0, 1.2, 1.5], event: [1, 1, 1, 1, 0, 1, 1, 0], group: [1, 2, 1, 2, 1, 2, 1, 2], x: [0.5, 1.2, -0.3, 0.8, 0.1, 1.5, -0.7, 0.9] },
    S2: { time: [3 * 1.1, 3.3, 1.1 * 1.1, 1.21, 2.0, 3.3, 4.1, 1.21, 2.5, 5.0], event: [1, 1, 1, 1, 1, 0, 1, 1, 0, 1], group: [1, 1, 2, 2, 1, 2, 1, 2, 1, 2], x: [1, 0, 2, 1, 0, 3, 1, 2, 0, 1] },
    S3: { time: [0.3, 0.1 + 0.2, s, 1, 2.2 + 1.1, 3.3, 0.5, 2.0], event: [0, 1, 1, 1, 1, 1, 1, 0], group: [1, 2, 1, 2, 1, 2, 2, 1], x: [0.2, 1.1, 0.4, 0.9, -0.5, 1.3, 0.7, 0.0] },
  };
  // survfit distinct times, survdiff chisq, coxph (Efron) coefficient
  const R = { S1: [6, 0.051129879023054076, 0.13298731960693488], S2: [6, 0.005257521176126923, -0.09634601811398373], S3: [5, 1.6744186046511635, 0.43890449903602674] };
  for (const [nm, d] of Object.entries(D)) {
    const km = sv.km({ time: d.time, event: d.event });
    assert.equal(km.groups[0].time.length, R[nm][0], nm + ' distinct times'); assert.ok(km.nearEqualTimes > 0);
    near(sv.logrank({ time: d.time, event: d.event, group: d.group }).statistic, R[nm][1], nm + ' chisq', 1e-9);
    near(sv.cox({ time: d.time, event: d.event, x: { x: d.x } }, { ties: 'efron' }).coefficients[0], R[nm][2], nm + ' coef', 1e-7);
  }
});

// ---- parametric, tobit, discrete, cif, interval, maxt, frailty
const { createParametric } = await import('../parametric.mjs'), { createTobit } = await import('../tobit.mjs');
const { createDiscrete } = await import('../discrete.mjs'), { createCompetingRisks } = await import('../cif.mjs');
const { createInterval } = await import('../interval.mjs'), { loadMaxT } = await import('../maxt.mjs'), { createFrailty } = await import('../frailty.mjs');

test('parametric.mjs: equal times with a fixed scale, and as many rows as parameters, are fitted (survreg; surv2.R)', () => {
  const ps = createParametric({ dist });
  for (const o of [{ family: 'exponential' }, { family: 'weibull', scale: 1 }]) {
    const f = ps.fit({ t: [5, 5, 5], e: [1, 1, 0] }, { time: 't', event: 'e', ...o });
    near(f.coefficients[0].coef, 2.014903, 'intercept'); near(f.coefficients[0].se, 0.7071068, 'se'); near(f.logLik, -6.029806, 'logLik', 1e-6);
  }
  const w = ps.fit({ t: [1, 3], e: [1, 1] }, { time: 't', event: 'e', family: 'weibull' });
  near(w.coefficients[0].coef, 0.82102045, 'weibull'); near(w.scale.value, 0.45787774, 'weibull scale'); near(w.logLik, -2.723148, 'logLik', 1e-6);
  const l = ps.fit({ t: [1, 3], e: [1, 1] }, { time: 't', event: 'e', family: 'lognormal' });
  near(l.coefficients[0].coef, 0.54930614, 'lognormal'); near(l.scale.value, 0.54930614, 'lognormal scale');
  // kept: fewer than 2 failures is refused (parametric.mjs header, NIST/SEMATECH 8.4.1.2); survreg gives 1.386294
  assert.equal(ps.fit({ t: [4], e: [1] }, { time: 't', event: 'e', family: 'exponential' }).reason, 'too-few-failures');
});
test('tobit.mjs: exact fit inside the limits contradicted by a value at a limit is fitted; long columns run (survreg; tobit.R)', () => {
  const t = createTobit({ dist }), get = (f) => [...f.coefficients.map((c) => c.estimate ?? c.coef), f.scale ?? f.sigma];
  const want = (f, R) => get(f).forEach((v, i) => near(v, R[i], 'value ' + i, 2e-6));
  want(t.tobit([0, 0, 5, 5, 5], {}, { left: 0 }), [2.0196501, 3.8602784]);
  want(t.tobit([0, 0, 3, 4, 5, 6], { x: [1, 2, 3, 4, 5, 6] }, { left: 0 }), [-2.5342021, 1.5087300, 0.68279978]);
  want(t.tobit([0, 0, 0, 5], {}, { left: 0 }), [-4.1707873, 6.7715535]);
  // nothing contradicts the exact fit: still refused (sigma goes to 0)
  assert.ok(t.tobit([-1, 0, 3, 4, 5, 6], { x: [-1, 0, 3, 4, 5, 6] }, { left: 0 }).error ?? t.tobit([-1, 0, 3, 4, 5, 6], { x: [-1, 0, 3, 4, 5, 6] }, { left: 0 }).ok === false);
  let s = 1; const rn = () => { let u = 0; for (let i = 0; i < 12; i++) { s = (s * 16807) % 2147483647; u += s / 2147483647; } return u - 6; };
  const x = [], y = []; for (let i = 0; i < 150000; i++) { const xi = rn(); x.push(xi); y.push(Math.max(0, 1 + xi + rn())); }
  get(t.tobit(y, { x }, { left: 0 })).forEach((v, i) => near(v, 1, 'long column ' + i, 2e-2)); // was RangeError; the data are 1 + x + noise of SD 1
});
test('discrete.mjs: a long column runs and a far-out row is not separation (glm; surv1-r1.R)', () => {
  const dt = createDiscrete({ dist }), time = [], event = [];
  for (let k = 1; k <= 10; k++) for (let i = 0; i < 4000; i++) { time.push(k); event.push(((k - 1) * 4000 + i) % 2 === 0 ? 1 : 0); }
  assert.equal(dt.fit({ time, event }, {}).ok, true);
  const x = [-12, 0, 0, 0, 0, 1, 1, 1, 1], f = dt.fit({ time: x.map(() => 1), event: [0, 0, 0, 0, 1, 1, 1, 1, 0], x: { x } }, {});
  near(f.coefficients[0].coef, 2.197225, 'x', 1e-6); near(f.coefficients[0].se, 1.632993, 'se', 1e-6);
  // true separation is still refused
  assert.equal(dt.fit({ time: [1, 1, 1, 1, 1, 1], event: [0, 0, 0, 1, 1, 1], x: { x: [1, 2, 3, 4, 5, 6] } }, {}).ok, false);
});
test('cif.mjs: cuminc read past the last follow-up time is not a number (cmprsk timepoints NA; surv1-r1.R)', () => {
  const at = createCompetingRisks({ la, dist }).cuminc({ time: [1, 2, 3, 4, 5], status: [1, 2, 1, 0, 0] }, { at: [3, 5, 10] }).curves[0].at;
  near(at[1].estimate, 0.4, 'at 5'); near(at[1].se, 0.2587362, 'se at 5', 1e-6);
  assert.ok(Number.isNaN(at[2].estimate) && at[2].beyondFollowUp);
});
test('interval.mjs: level order, missing group, Weibull start; maxt.mjs null corr (interval-edge.R)', async () => {
  const ic = createInterval({ dist });
  const L = { left: [0, 1, 2, 0, 1, 2, 0, 1, 2], right: [1, 2, 3, 2, 3, 4, 3, 4, 5] }, g1 = [2, 2, 2, 10, 10, 10, '1a', '1a', '1a'], perm = [6, 7, 8, 0, 1, 2, 3, 4, 5];
  const d2 = { left: perm.map((i) => L.left[i]), right: perm.map((i) => L.right[i]), group: perm.map((i) => g1[i]) };
  // factor(c(2, 10, "1a")): levels "10", "1a", "2" in either row order
  for (const d of [{ ...L, group: g1 }, d2]) assert.deepEqual(ic.test(d).groups.map((g) => String(g.group)), ['10', '1a', '2']);
  const a = ic.parametric({ ...L, group: g1 }, { model: 'lognormal' }), b = ic.parametric(d2, { model: 'lognormal' });
  a.coefficients.forEach((c, i) => near(c.coef, b.coefficients[i].coef, 'coef ' + i, 1e-8));
  assert.throws(() => ic.npmle({ left: [0, 2, 4, 1, 3], right: [3, 5, Infinity, 4, 6], group: ['a', 'a', 'b', 'b', null] }), /group\[4\] is missing/);
  const w = ic.parametric({ left: [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 1000], right: [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, Infinity] }, { model: 'weibull' });
  near(w.coefficients[0].coef, 1.4149376, 'intercept'); near(w.scale, 4.2417126, 'scale'); near(w.logLik, -27.21984904, 'logLik');
  // kept: test() default scores 'logrank2', method 'score' (interval.mjs header; ictest's default is logrank1 + pclt): the result names both
  const t = ic.test({ ...L, group: g1 }); assert.equal(t.scores, 'logrank2'); assert.equal(t.method, 'score');
  const M = await loadMaxT(); assert.ok(Number.isNaN(M.maxtCdf(2, null, 10, 2).value)); assert.ok(Number.isNaN(M.maxtCdf(2, undefined, 10, 2).value));
});
test('frailty.mjs: dense df at 5 clusters (coxph; frailty-g5.R); weighted Efron ties state their convention (05-frailty-weights.R)', () => {
  const fr = createFrailty({ la, dist }), d = json('engine-fix-3b-frailty-g5.json');
  const f = fr.fit({ time: d.time, event: d.event, cluster: d.cluster, x: { x: d.x } }, {});
  near(f.df.coefficients[0], 0.966373, 'df coef', 1e-6); near(f.df.frailty, 3.447876, 'df frailty', 1e-6); near(f.df.total, 4.414249, 'df total', 1e-6); near(f.aicR, 188.4262, 'aicR', 1e-6);
  const rows = json('engine-fix-3b-frailty-weights.json'), col = (k) => rows.map((r) => r[k]), rep = (k) => rows.flatMap((r) => Array(r.w).fill(r[k]));
  const W = fr.fit({ time: col('t'), event: col('e'), cluster: col('id'), x: { x: col('x') }, weights: col('w') }, { ties: 'efron' });
  // kept: Efron ties with weights use the mean death weight, R's coxph(weights =) form (NOTES-FRAILTY-2.md "weights" and "Efron with weights");
  // it is not the fit on the rows written out (coxph on those: coef 0.720009, here 0.698945): the result says which
  assert.equal(W.weightedTies, 'efron-mean-death-weight'); near(W.coefficients[0], 0.698945, 'weighted Efron', 1e-5); assert.equal(typeof rep, 'function');
});
