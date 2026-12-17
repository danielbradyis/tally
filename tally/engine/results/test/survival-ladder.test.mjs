// results/survival.mjs through the engine's Cox fallback ladder (sv.coxLadder; NOTES-COX-2.md "Firth fallback"), against
// R 4.3.3, survival 3.5.8 and coxphf 1.13.4 (refs-survival-ladder-r.json, made by make_refs_survival_ladder.R):
// monotone likelihood (a group with no deaths) goes to Firth with Breslow ties (coxphf, pl = TRUE; tiesChanged with tied
// deaths); with strata or clusters Firth is refused and the score test at 0 is used (coxph iter.max = 0 $score, $rscore).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../survival.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-survival-ladder-r.json', import.meta.url)));
const V = await load();
const near = (label, got, want, rel, abs = 1e-12) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, R ${want}`);
const rows = (keep) => R.data.filter(keep);
const cols = (rs, tk = 'time', extra = {}) => ({ time: rs.map(r => r[tk]), event: rs.map(r => r.event), group: rs.map(r => r.group), ...extra });
const two = rows(r => r.group !== 'b');
const ORDER = { order: ['a', 'c'] };

test('kaplanmeier, monotone likelihood with tied deaths: Firth (Breslow) estimate, profile interval and P match coxphf; tiesChanged', () => {
  const r = V.kaplanmeier(cols(two), ORDER), F = R.firthTied, e = r.effect;
  assert.equal(r.ok, true); assert.equal(r.cox.rung, 'firth'); assert.equal(r.cox.ties, 'breslow');
  assert.deepEqual(r.cox.steps, [{ rung: 'planned', reason: 'monotone_likelihood' }]);
  assert.equal(e.rung, 'firth'); assert.equal(e.tiesChanged, true); assert.equal(e.pMethodDiffers, false); assert.equal(e.method, 'cox_firth_breslow_profile');
  near('log HR', Math.log(e.estimate), F.coef, 1e-8); near('lower', e.ci[0], F.lower, 1e-7); near('upper', e.ci[1], F.upper, 1e-7); near('P', e.p, F.p, 1e-6);
  assert.equal(e.resultClass, 'C0_difference'); assert.equal(r.resultClass, 'C0_difference'); // classes from the interval, as before
  assert.equal(r.test.method, 'log_rank'); near('log-rank', r.test.value, R.logrankTwo, 1e-9); // the main test is unchanged
  assert.equal(r.checks[0].outcome, 'not_computed');
});

test('kaplanmeier, monotone likelihood with no tied times: Firth matches coxphf, tiesChanged false', () => {
  const r = V.kaplanmeier(cols(two, 'tc'), ORDER), F = R.firthUntied;
  assert.equal(r.cox.rung, 'firth'); assert.equal(r.effect.tiesChanged, false); assert.equal(r.cox.tiesChanged, false);
  near('log HR', Math.log(r.effect.estimate), F.coef, 1e-8); near('lower', r.effect.ci[0], F.lower, 1e-7); near('upper', r.effect.ci[1], F.upper, 1e-7); near('P', r.effect.p, F.p, 1e-6);
});

test('kaplanmeier, three groups with one monotone: Firth limits at the Bonferroni level 0.975 match coxphf (alpha = 0.025)', () => {
  const r = V.kaplanmeier(cols(R.data), { order: ['a', 'b', 'c'] }), F = R.firth3;
  assert.equal(r.cox.rung, 'firth'); near('level', r.effect.level, 0.975, 1e-15);
  r.effect.each.forEach((e, i) => {
    near('log HR ' + i, Math.log(e.estimate), F.coef[i], 1e-8); near('lower ' + i, e.ci[0], F.lower[i], 1e-7); near('upper ' + i, e.ci[1], F.upper[i], 1e-7);
    near('P ' + i, e.p, F.p[i], 1e-6); assert.equal(e.adjusted, 'bonferroni');
  });
});

test('kaplanmeier with vial clusters, monotone: Firth refused, the robust score statistic at 0 (Efron, coxph rscore) is the main test, its P by cluster permutation (survival-perm.test.mjs), chi-squared P beside it', () => {
  const vial = two.map(r => r.vial), r = V.kaplanmeier(cols(two, 'time', { cluster: vial }), ORDER);
  assert.equal(r.cox.rung, 'score_test'); assert.deepEqual(r.cox.steps.map(s => s.reason), ['monotone_likelihood', 'firth_not_available']);
  assert.equal(r.test.method, 'cox_robust_score_permutation'); assert.equal(r.test.df, 1);
  assert.equal(r.cox.scoreTest.method, 'cox_robust_score_at_zero'); assert.equal(r.cox.scoreTest.basis, 'unscaled_chi_squared');
  near('rscore', r.test.value, [R.cluster.statistic].flat(2)[0], 1e-9); near('chi-squared P', r.test.approximate.p, [R.cluster.p].flat(2)[0], 1e-8);
  near('chi-squared P on cox', r.cox.scoreTest.p, [R.cluster.p].flat(2)[0], 1e-8);
  assert.equal(r.effect.estimate, null); assert.equal(r.effect.ci, null); assert.equal(r.effect.reason, 'no_finite_estimate');
  assert.equal(r.resultClass, 'C7'); assert.equal(r.logrank.information, true);
  const r3 = V.kaplanmeier(cols(R.data, 'time', { cluster: R.data.map(q => q.vial) }), { order: ['a', 'b', 'c'] });
  assert.equal(r3.test.df, 2); assert.equal(r3.test.joint, true); assert.equal(r3.test.clusters, 10); assert.equal(r3.test.approximate.information, true);
  assert.equal(r3.resultClass, 'C0_difference'); r3.effect.each.forEach(q => assert.equal(q.resultClass, 'C7')); // overall class from the joint permutation P
  near('rscore 3 groups', r3.test.value, R.cluster3.statistic, 1e-9); near('chi-squared P 3 groups', r3.test.approximate.p, R.cluster3.p, 1e-8);
});

test('stratlogrank, monotone: Firth refused, the score test at 0 is information, the stratified log-rank stays the test (R)', () => {
  const r = V.stratlogrank(cols(two, 'time', { strata: two.map(q => q.st) }), ORDER);
  assert.equal(r.cox.rung, 'score_test'); assert.equal(r.cox.scoreTest.method, 'cox_score_at_zero');
  near('score', r.cox.scoreTest.value, R.strata.statistic, 1e-9); near('score P', r.cox.scoreTest.p, R.strata.p, 1e-8);
  assert.equal(r.test.method, 'stratified_log_rank'); near('stratified log-rank', r.test.value, R.stratLogrank, 1e-9);
  assert.equal(r.effect.reason, 'no_finite_estimate'); assert.equal(r.resultClass, 'C7');
});

test('coxinteraction, a cell with no deaths: Firth on both parametrisations matches coxphf; penalised LR test of the interaction', () => {
  const e = R.ixData, F = R.ixFirth, F2 = R.ixFirth2;
  const r = V.coxinteraction({ time: e.map(q => q.time), event: e.map(q => q.event), treatment: e.map(q => q.tr), within: e.map(q => q.bg) }, { treatmentLevels: ['s', 't'], withinLevels: ['u', 'w'] });
  assert.equal(r.cox.rung, 'firth'); assert.equal(r.effect.rung, 'firth'); assert.equal(r.cox.ties, 'breslow'); assert.equal(r.effect.method, 'cox_firth_breslow_profile');
  F.coef.forEach((b, a) => near('coef ' + a, r.cox.coefficients[a], b, 1e-8));
  near('ratio of HRs', Math.log(r.effect.estimate), F.coef[2], 1e-8); near('lower', r.effect.ci[0], F.lower[2], 1e-7); near('upper', r.effect.ci[1], F.upper[2], 1e-7);
  near('P', r.test.p, F.p[2], 1e-6); assert.equal(r.test.method, 'penalised_likelihood_ratio');
  r.follow.effects.forEach((q, j) => { near('simple ' + j, Math.log(q.estimate), F2.coef[j + 1], 1e-8); near('simple lower ' + j, q.ci[0], F2.lower[j + 1], 1e-7);
    near('simple upper ' + j, q.ci[1], F2.upper[j + 1], 1e-7); near('simple P ' + j, q.p, F2.p[j + 1], 1e-6); });
});

test('ordinary data stay on the planned Efron fit and report rung planned', () => {
  const r = V.kaplanmeier(cols(R.data.filter(q => q.group !== 'c')), { order: ['a', 'b'] });
  assert.equal(r.cox.rung, 'planned'); assert.deepEqual(r.cox.steps, []); assert.equal(r.cox.tiesChanged, false); assert.equal(r.effect.method, 'cox_efron_profile');
});

test('fewer than 5 clusters, monotone: the point estimate comes from the ladder (Firth, coxphf), no interval, no test', () => {
  const r = V.kaplanmeier(cols(two, 'time', { cluster: two.map(q => 'k' + (q.st)) }), ORDER);
  assert.equal(r.test, null); assert.equal(r.resultClass, 'C7'); assert.equal(r.effect.reason, 'fewer_than_5_clusters'); assert.equal(r.effect.rung, 'firth');
  near('Firth log HR', Math.log(r.effect.estimate), R.firthTied.coef, 1e-8); assert.equal(r.effect.ci, null);
});
