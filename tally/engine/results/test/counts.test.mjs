// Tests for results/counts.mjs (nbtwoway). References: test/refs-counts.json from test/make_refs_counts.R
// (R 4.3.3, MASS::glm.nb 7.3-60, emmeans 1.10.0): interaction LR (anova of nested glm.nb fits, theta re-estimated
// in each), emmeans trt.vs.ctrl rate ratios (Wald, conditional SE), profile limits with theta re-estimated
// (glm.nb with an offset and uniroot), one-coefficient LR tests, Holm (p.adjust), theta and its SE, the Poisson
// fallback, quasi-Poisson anova(test = "F") and its profile limits (t cutoff), the Pearson ratio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, LR_MIN_CELL } from '../counts.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-counts.json', import.meta.url)));
const C = await load();
const set = name => R.sets.find(s => s.name === name);
const cols = d => ({ y: d.data.y, A: d.data.A, B: d.data.B, ...(d.data.exposure ? { days: d.data.exposure } : {}) });
const opts = (d, extra = {}) => ({ response: 'y', factor: 'A', by: 'B', ...(d.data.exposure ? { exposure: 'days' } : {}), eachLevel: d.eachLevel, ...extra });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const find = (rows, q) => rows.find(c => c.of[0] === q.target && (q.at == null ? c.at === undefined : c.at.B === q.at));

// Under LR_MIN_CELL units in the smallest cell nbtwoway withholds its P, intervals and interaction verdict; the numbers of
// the chi-squared route are kept under `unadjusted` (information), and U reads them so that R still checks them.
const U = r => (r && r.unadjusted ? { ...r, ...r.unadjusted } : r);
const HELD = [{ id: 'lr_liberal_small_samples', on: 'interaction_test' }, { id: 'lr_liberal_small_samples', on: 'effect' }];
function againstR(d) {
  const res = U(C.nbtwoway(cols(d), opts(d))), w = d.name;
  assert.equal(res.ok, true, w + ' ' + res.reason);
  assert.equal(res.model.family, d.family === 'nb' ? 'negative_binomial' : 'poisson');
  if (d.family === 'nb') { near(res.model.theta, d.theta, 1e-5, w + ' theta'); near(res.model.seTheta, d.seTheta, 1e-4, w + ' SE theta'); }
  else { assert.equal(res.model.theta, null); assert.deepEqual(res.model.fallback, { from: 'negative_binomial', to: 'poisson', trigger: 'theta_infinite', planned: true }); }
  near(res.model.logLik, d.logLik, 1e-8, w + ' logLik');
  near(res.interaction.value, d.interaction.lr, 1e-5, w + ' interaction LR');
  assert.equal(res.interaction.df, d.interaction.df);
  near(res.interaction.p, d.interaction.p, 1e-5, w + ' interaction p');
  assert.equal(res.effect.report, d.simple ? 'simple_effects' : 'main_effect');
  assert.equal(res.effect.contrasts.length, d.contrasts.length);
  for (const q of d.contrasts) {
    const c = find(res.effect.contrasts, q), v = w + ' ' + q.target + '@' + q.at;
    assert.ok(c, v + ' missing');
    // emmeans (Wald, conditional SE) and the recoded glm.nb fit agree on the estimate; profile from uniroot.
    near(c.logEstimate, q.logEstimate, 1e-6, v + ' estimate'); near(c.logEstimate, q.profLogEstimate, 1e-6, v + ' estimate (recoded)');
    near(c.se, q.se, 1e-5, v + ' SE'); near(c.z, q.z, 1e-5, v + ' z');
    near(Math.log(c.waldCi[0]), q.waldLower, 1e-5, v + ' Wald lower'); near(Math.log(c.waldCi[1]), q.waldUpper, 1e-5, v + ' Wald upper');
    near(Math.log(c.ci[0]), q.profLower, 1e-5, v + ' profile lower'); near(Math.log(c.ci[1]), q.profUpper, 1e-5, v + ' profile upper');
    near(c.value, q.lr, 1e-5, v + ' LR'); near(c.p, q.p, 1e-5, v + ' p'); near(c.pHolm, q.pHolm, 1e-5, v + ' Holm');
  }
  // Quasi-Poisson sensitivity.
  const s = res.sensitivity.result;
  assert.ok(s, w + ' sensitivity ' + res.sensitivity.reason);
  near(s.dispersion, d.quasi.dispersion, 1e-7, w + ' quasi dispersion');
  near(s.interaction.value, d.quasi.F, 1e-6, w + ' quasi F'); assert.deepEqual(s.interaction.df, [d.quasi.df1, d.quasi.df2]);
  near(s.interaction.p, d.quasi.p, 1e-6, w + ' quasi p');
  assert.equal(s.contrasts.length, d.quasi.contrasts.length);
  for (const q of d.quasi.contrasts) {
    const c = find(s.contrasts, q), v = w + ' quasi ' + q.target + '@' + q.at;
    near(c.logEstimate, q.logEstimate, 1e-6, v + ' estimate'); near(c.se, q.se, 1e-5, v + ' SE');
    near(Math.log(c.ci[0]), q.lower, 1e-5, v + ' lower'); near(Math.log(c.ci[1]), q.upper, 1e-5, v + ' upper');
    near(c.value, q.F, 1e-5, v + ' F'); near(c.p, q.p, 1e-5, v + ' p');
  }
  near(res.checks.find(k => k.id === 'overdispersion').value, d.pearsonRatio, 1e-6, w + ' Pearson ratio');
  return res;
}

test('interaction present: simple effects at each level of B, against R', () => {
  const r = againstR(set('interaction'));
  assert.equal(r.interaction.present, true); assert.equal(r.effect.reason, 'interaction_present');
  assert.deepEqual(r.cautions, HELD);
  assert.equal(r.effect.family.size, 4);
});
test('no interaction: effect averaged over B (emmeans), against R', () => {
  const r = againstR(set('additive'));
  assert.equal(r.interaction.present, false); assert.equal(r.effect.reason, 'no_interaction');
});
test('eachLevel asked: simple effects without an interaction', () => {
  const r = againstR(set('additive_each'));
  assert.equal(r.effect.reason, 'asked_each_level'); assert.equal(r.effect.family.size, 6);
});
test('exposure: log offset, rate ratios, unequal cells', () => {
  const r = againstR(set('exposure'));
  assert.equal(r.model.offset, 'log_exposure'); assert.equal(r.effect.measure, 'rate_ratio');
  assert.equal(r.checks.find(k => k.id === 'units_per_cell').outcome, 'unequal_cells');
});
test('theta at its boundary in the interaction model: Poisson, named', () => { assert.deepEqual(againstR(set('poisson_fallback')).cautions, HELD); });

test('refusals', () => {
  const d = set('interaction'), base = cols(d), o = opts(d);
  const why = (data, oo = o) => C.nbtwoway(data, oo).reason;
  assert.equal(why({ ...base, y: base.y.map((v, i) => (i === 0 ? 1.5 : v)) }), 'values_not_counts');
  assert.equal(why({ ...base, y: base.y.map((v, i) => (i === 0 ? -1 : v)) }), 'values_not_counts');
  assert.equal(why({ ...base, y: base.y.map((v, i) => (base.A[i] === 'd2' && base.B[i] === 'y' ? 0 : v)) }), 'all_zero_cell');
  const keep = base.y.map((_, i) => !(base.A[i] === 'd1' && base.B[i] === 'x'));
  assert.equal(why(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.filter((_, i) => keep[i])]))), 'empty_cell');
  assert.equal(why({ ...base, y: base.y.map(() => 3) }), 'no_spread');
  assert.equal(why({ ...base, A: base.A.map(() => 'ctl') }), 'a_factor_has_one_level');
  assert.equal(why(base, { ...o, control: 'none' }), 'bad_control');
  assert.equal(why(base, { ...o, sesoi: 0.8 }), 'bad_sesoi');
  assert.equal(why(base, { ...o, by: 'A' }), 'bad_columns');
  assert.equal(why({ ...base, B: base.B.slice(1) }), 'columns_differ_in_length');
  assert.equal(why({ ...base, A: base.A.map((v, i) => (i === 2 ? '' : v)) }), 'missing_values');
  assert.equal(why({ ...base, days: base.y.map(() => 0) }, { ...o, exposure: 'days' }), 'exposure_not_positive');
  // One unit per cell: no residual df.
  const one = { y: [3, 5, 8, 2], A: ['a', 'a', 'b', 'b'], B: ['u', 'v', 'u', 'v'] };
  assert.equal(why(one, { response: 'y', factor: 'A', by: 'B' }), 'no_residual_df');
  assert.equal(C.nbtwoway(null, o).ok, false);
});

test('control and labels: a chosen control reorders the levels; same likelihood', () => {
  const d = set('interaction'), r = C.nbtwoway(cols(d), opts(d, { control: 'd1' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.levels.A, ['d1', 'ctl', 'd2']);
  near(r.model.logLik, d.logLik, 1e-8, 'logLik with another control');
  assert.ok(r.effect.contrasts.every(c => c.of[1] === 'd1'));
});

test('small cells: no P, no interval and no interaction verdict; estimates at every level; the chi-squared numbers only as information', () => {
  const d = set('additive'), r = C.nbtwoway(cols(d), opts(d));
  assert.equal(r.ok, true); assert.equal(LR_MIN_CELL, Infinity); // withheld at every size (NOTES.md)
  assert.equal(r.test, null); assert.equal(r.testReason, 'lr_liberal_small_samples'); assert.deepEqual(r.cautions, HELD);
  assert.equal(r.interaction.p, null); assert.equal(r.interaction.present, null); assert.equal(r.interaction.shown, null); assert.ok(r.interaction.value >= 0);
  assert.equal(r.effect.report, 'simple_effects'); assert.equal(r.effect.reason, 'interaction_test_withheld'); assert.equal(r.effect.interval, null);
  assert.equal(r.effect.contrasts.length, (r.levels.A.length - 1) * r.levels.B.length); assert.equal(r.effect.family.size, r.effect.contrasts.length);
  for (const c of r.effect.contrasts) {
    assert.ok(c.estimate > 0 && Number.isFinite(c.se) && c.at.B != null);
    for (const k of ['ci', 'ciOpen', 'waldCi', 'p', 'shown', 'pHolm', 'pHolmShown', 'interval']) assert.equal(c[k], null, k);
    assert.equal(c.reason, 'lr_liberal_small_samples'); assert.equal(c.resultClass, 'C7'); assert.equal('z' in c, false); assert.equal('value' in c, false);
  }
  assert.deepEqual(r.sensitivity, { id: 'quasi_poisson', basis: 'ta_g11_1', result: null, reason: 'lr_liberal_small_samples' });
  const u = r.unadjusted;
  assert.equal(u.basis, 'information'); assert.equal(u.anticonservative, true); assert.equal(u.effect.report, 'main_effect'); assert.ok(u.interaction.p > 0 && u.sensitivity.result);
  // the estimates of the headline are the simple effects of the same model: they equal those of the eachLevel run
  const e = C.nbtwoway(cols(d), opts(d, { eachLevel: true }));
  assert.equal(e.effect.reason, 'asked_each_level');
  e.unadjusted.effect.contrasts.forEach((c, i) => near(r.effect.contrasts[i].logEstimate, c.logEstimate, 1e-12, 'simple effect ' + i));
});
