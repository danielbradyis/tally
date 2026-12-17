// Tests for results/repeated.mjs (mmrm). References: ../../mixed/test/repeated-refs.json (R 4.3.3, mmrm 0.3.19, each fit
// polished by nlminb; made by ../../mixed/test/make-repeated-refs.R on simulated data from a fixed seed): set A, 60
// subjects, 4 visits with drop-out, y ~ base + arm * visit. kr = "Kenward-Roger-Linear", kr2 = "Kenward-Roger", sat =
// Satterthwaite; `one[j]` the one-coefficient test of column j; vcovAdj the adjusted covariance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, ROLE } from '../repeated.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const REF = JSON.parse(readFileSync(new URL('../../mixed/test/repeated-refs.json', import.meta.url))).sets.A;
const M = await load(), dist = await loadDist(), M_t = df => dist.tInv(0.975, df);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const opts = (extra = {}) => ({ response: 'y', group: 'arm', time: 'visit', subject: 'id', covariates: ['base'], times: REF.levels, ...extra });
const run = (extra, data = REF.data) => M.mmrm(data, opts(extra));

test('unstructured, Kenward-Roger linear: interaction F, contrasts, coefficients and covariance against mmrm', () => {
  const c = REF.cases.unstructured, r = run();
  assert.equal(r.ok, true); assert.equal(r.analysis, 'mmrm');
  near(r.test.value, c.kr.F, 1e-6, 'F'); near(r.test.df[1], c.kr.ddf, 1e-6, 'ddf'); assert.equal(r.test.df[0], c.kr.ndf);
  near(r.test.p, c.kr.p, 1e-6, 'p'); assert.equal(r.test.method, 'kenward-roger'); assert.equal(r.dfFallback, null);
  r.fit.coefficients.forEach((v, j) => near(v, c.coefficients[j], 1e-6, 'coefficient ' + j));
  r.covariance.matrix.forEach((row, i) => row.forEach((v, j) => near(v, c.Sigma[i][j], 1e-6, `Sigma ${i},${j}`)));
  near(-2 * r.fit.logLik, c.m2logLikREML, 1e-9, 'REML criterion');
  // B against A at the first visit is the arm coefficient (column 2): mmrm df_1d.
  const p0 = r.effect.pairs[0];
  assert.equal(p0.time, 'V1'); near(p0.estimate, c.coefficients[2], 1e-6, 'V1 estimate');
  near(p0.se, c.one[2].se, 1e-6, 'V1 SE'); near(p0.df, c.one[2].df, 1e-6, 'V1 df'); near(p0.t, c.one[2].t, 1e-6, 'V1 t');
  near(p0.ci[1] - p0.ci[0], 2 * M_t(p0.df) * c.one[2].se, 1e-6, 'V1 width');
  // At the last visit: armB + armB:visitV4, SE from mmrm's adjusted covariance.
  const pl = r.effect.pairs[r.effect.atLastTime.pairs[0]], w = [2, 8], V = c.vcovAdj;
  assert.equal(pl.time, 'V4');
  near(pl.estimate, c.coefficients[2] + c.coefficients[8], 1e-6, 'V4 estimate');
  near(pl.se, Math.sqrt(V[2][2] + V[8][8] + 2 * V[2][8]), 1e-6, 'V4 SE');
  // Holm across the 4 visits decides the class; emmeans differences equal the pairs.
  assert.equal(r.effect.family.size, 4);
  const emm = (g, t) => r.emmeans.find(e => e.group === g && e.time === t).estimate;
  r.effect.pairs.forEach(q => near(emm('B', q.time) - emm('A', q.time), q.estimate, 1e-9, 'emmeans ' + q.time));
  assert.equal(typeof r.resultClass, 'string');
  // Deliberate error: the unadjusted SE is not the Kenward-Roger SE.
  assert.ok(Math.abs(p0.se - c.seUnadj[2]) > 1e-5);
});

test('second-order Kenward-Roger and Satterthwaite by name, against mmrm', () => {
  const c = REF.cases.unstructured;
  const k2 = run({ kenwardRoger: 'second-order' });
  near(k2.test.value, c.kr2.F, 1e-6, 'KR2 F'); near(k2.test.df[1], c.kr2.ddf, 1e-6, 'KR2 ddf');
  near(k2.effect.pairs[0].se, c.one[2].se2, 1e-6, 'KR2 SE'); assert.equal(k2.model.kenwardRoger, 'second-order');
  const s = run({ df: 'satterthwaite' });
  near(s.test.value, c.sat.F, 1e-6, 'sat F'); near(s.test.df[1], c.sat.ddf, 1e-6, 'sat ddf'); assert.equal(s.test.method, 'satterthwaite');
  near(s.effect.pairs[0].se, c.one[2].satSe, 1e-6, 'sat SE'); near(s.effect.pairs[0].df, c.one[2].satDf, 1e-6, 'sat df');
});

test('other patterns: interaction F against mmrm (AR(1), Toeplitz, compound symmetry, heterogeneous, exponential)', () => {
  for (const st of ['ar1', 'ar1-heterogeneous', 'toeplitz', 'compound-symmetry', 'compound-symmetry-heterogeneous']) {
    const c = REF.cases[st], r = run({ structure: st });
    assert.equal(r.ok, true, st + ' ' + r.reason + ' ' + r.engineReason); assert.equal(r.model.residualCovariance, st);
    near(r.test.value, c.kr.F, 1e-6, st + ' F'); near(r.test.df[1], c.kr.ddf, 1e-6, st + ' ddf');
    near(r.effect.pairs[0].se, c.one[2].se, 1e-6, st + ' SE');
  }
  // Exponential over numeric times: the visit labels replaced by the times (1, 2, 4, ...); same fixed part.
  const tOf = new Map(REF.data.visit.map((v, i) => [v, REF.data.t[i]]));
  const d = { ...REF.data, visit: REF.data.t };
  const c = REF.cases.exponential, r = M.mmrm(d, opts({ structure: 'exponential', times: REF.levels.map(v => tOf.get(v)) }));
  assert.equal(r.ok, true, r.reason);
  near(r.test.value, c.kr.F, 1e-6, 'exp F'); near(r.test.df[1], c.kr.ddf, 1e-6, 'exp ddf');
  assert.equal(run({ structure: 'exponential' }).reason, 'exponential_needs_numeric_times');
});

test('the last-visit contrast does not depend on the coding of time (visits in reverse order, unstructured)', () => {
  const a = run(), b = run({ times: [...REF.levels].reverse() });
  const pa = a.effect.pairs.find(q => q.time === 'V4'), pb = b.effect.pairs.find(q => q.time === 'V4');
  near(pb.estimate, pa.estimate, 1e-7, 'estimate'); near(pb.se, pa.se, 1e-6, 'SE'); near(pb.df, pa.df, 1e-6, 'df');
  near(b.test.value, a.test.value, 1e-6, 'F');
});

test('role, missing readings, log scale with its raw-scale sensitivity, refusals', () => {
  const r = run();
  assert.deepEqual(r.role, ROLE); assert.equal(r.role.main, false); assert.equal(r.role.as, 'sensitivity');
  assert.equal(r.counts.subjects, 60); assert.ok(r.counts.incompleteSubjects > 0);
  assert.equal(r.sensitivity.reason, 'none_named_for_complete_data');
  // A blank reading is left out and counted; the answer is unchanged.
  const d = Object.fromEntries(Object.entries(REF.data).map(([k, v]) => [k, [...v, k === 'y' ? null : v[0]]]));
  const m = M.mmrm(d, opts());
  assert.equal(m.counts.missingReadings, 1); near(m.test.value, r.test.value, 1e-12, 'with a blank');
  const pos = { ...REF.data, y: REF.data.y.map(v => v + 20) }, lg = M.mmrm(pos, opts({ log: true }));
  assert.equal(lg.ok, true); assert.equal(lg.scale, 'log'); assert.equal(lg.effect.kind, 'ratio');
  assert.ok(lg.effect.pairs.every(q => q.ci[0] > 0 && q.seLog > 0 && !('se' in q)));
  assert.equal(lg.sensitivity.id, 'raw_scale'); assert.equal(typeof lg.sensitivity.sameClass, 'boolean');
  const why = (extra, data) => run(extra, data).reason;
  assert.equal(why({ structure: 'nope' }), 'bad_structure');
  assert.equal(why({ kenwardRoger: 'x' }), 'bad_kenward_roger');
  assert.equal(why({ df: 'x' }), 'bad_df_method');
  assert.equal(why({ control: 'Z' }), 'bad_control');
  assert.equal(why({ group: 'id' }), 'bad_columns');
  assert.equal(why({}, { ...REF.data, arm: REF.data.arm.slice(1) }), 'columns_differ_in_length');
  assert.equal(why({}, { ...REF.data, y: REF.data.y.map((v, i) => (i ? v : 'x')) }), 'values_not_numbers');
  assert.equal(why({}, { ...REF.data, arm: REF.data.arm.map((v, i) => (i === 1 ? (v === 'A' ? 'B' : 'A') : v)) }), 'group_varies_within_subject');
  assert.equal(why({}, { ...REF.data, visit: REF.data.visit.map((v, i) => (i === 1 ? REF.data.visit[0] : v)) }), 'two_readings_at_one_time');
  assert.equal(why({ log: true }, { ...REF.data, y: REF.data.y.map(v => v - 100) }), 'log_needs_positive_values');
  assert.equal(why({ times: ['V1'] }, { ...REF.data, visit: REF.data.visit.map(() => 'V1'), id: REF.data.id.map((v, i) => v + '_' + i) }), 'a_factor_has_one_level');
  // A fit the engine refuses: a reading constant within every subject leaves no residual spread (boundary or not fitted).
  const flat = M.mmrm({ ...REF.data, y: REF.data.id.map(s => String(s).length) }, opts());
  assert.equal(flat.ok, false); assert.equal(flat.reason, 'model_not_fitted'); assert.ok(['boundary', 'no-convergence'].includes(flat.engineReason), flat.engineReason);
});
