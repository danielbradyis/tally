// Tests for results/threefactor.mjs (nbthreeway, ordinal3, logit3, cox3). References: test/refs-threefactor.json from
// test/make_refs_threefactor.R (R 4.3.3; MASS::glm.nb, glm binomial, ordinal::clm and MASS::polr, survival::coxph;
// car::Anova type II and III likelihood ratio; profile limits by uniroot on refits; Holm by p.adjust; Firth by
// the penalised likelihood written out in R). Synthetic data only. Agreement asked for: 1e-6 (relative, 1 + |x|).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, NB_LR_MIN_CELL } from '../threefactor.mjs';
import { load as loadAll } from '../index.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-threefactor.json', import.meta.url)));
const T = await load();
const TOL = 1e-6;
// car::Anova on MASS::polr refits by BFGS and its deviances carry up to about 6e-4 of noise (seen on a statistic of
// 0.0026): the 1e-6 references for scores are the ordinal::clm refits (Newton); car on polr is a second check at 5e-3.
const POLR = 5e-3;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const by = d => (d.data.C ? ['B', 'C'] : 'B');
const cols = d => ({ A: d.data.A, B: d.data.B, ...(d.data.C ? { C: d.data.C } : {}), y: d.data.y ?? d.data.t,
  ...(d.data.exposure ? { days: d.data.exposure } : {}), ...(d.data.e ? { e: d.data.e } : {}), ...(d.data.strata ? { batch: d.data.strata } : {}) });
const opts = (d, extra = {}) => ({ response: 'y', factor: 'A', by: by(d), control: d.control, eachLevel: !!d.eachLevel, ...extra });
const rowsNear = (got, want, w, tol = TOL) => {
  assert.equal(got.length, want.length, w + ' rows');
  for (const q of want) {
    const r = got.find(x => x.term === q.term);
    assert.ok(r, w + ' term ' + q.term);
    assert.deepEqual([].concat(r.df)[0], q.df, w + ' df ' + q.term);
    near(r.value, q.value, tol, w + ' statistic ' + q.term); near(r.p, q.p, tol, w + ' p ' + q.term);
  }
};
const atNames = d => d.at.map(k => ['B', 'C'][k - 1]);
function contrastsNear(res, want, w, tf = Math.exp) {
  const got = res.contrasts;
  assert.equal(got.length, want.length, w + ' contrasts');
  for (const q of want) {
    const c = got.find(x => x.of[0] === q.target && (q.atB == null ? !x.at || x.at.B === undefined : x.at.B === q.atB) && (q.atC == null ? !x.at || x.at.C === undefined : x.at.C === q.atC));
    assert.ok(c, w + ' contrast ' + JSON.stringify([q.target, q.atB, q.atC]));
    const id = w + ' ' + q.target + '@' + (q.atB ?? '-') + ',' + (q.atC ?? '-');
    near(c.logEstimate, q.logEstimate, TOL, id + ' estimate'); near(c.estimate, tf(q.logEstimate), TOL, id + ' ratio');
    near(c.se, q.se, TOL, id + ' se');
    near(c.ci[0], tf(q.lower), TOL, id + ' lower'); near(c.ci[1], tf(q.upper), TOL, id + ' upper');
    near(c.value, q.value, TOL, id + ' statistic'); near(c.p, q.p, TOL, id + ' p'); near(c.pHolm, q.pHolm, TOL, id + ' Holm');
    assert.equal(c.interval, 'profile');
    assert.ok(c.waldCi[0] < c.estimate && c.estimate < c.waldCi[1], id + ' Wald');
  }
}
function againstR(res, d, { carTol = TOL } = {}) {
  const w = d.name;
  assert.equal(res.ok, true, w + ' ' + res.reason);
  assert.equal(res.test.type, 3); assert.equal(res.test.coding, 'sum_to_zero');
  rowsNear(res.test.rows, d.t3, w + ' type III');
  assert.equal(res.sensitivity.id, 'type_2'); rowsNear(res.sensitivity.result.rows, d.t2, w + ' type II');
  if (d.car) { rowsNear(res.test.rows, d.car.t3, w + ' car type III', carTol); rowsNear(res.sensitivity.result.rows, d.car.t2, w + ' car type II', carTol); }
  assert.equal(res.test.rows[0].term, d.data.C ? 'A:B:C' : 'A:B', w + ' highest order first');
  assert.equal(res.interaction.value, res.test.rows[0].value);
  assert.deepEqual(res.effect.at, atNames(d), w + ' where the effect is reported');
  assert.equal(res.effect.report, d.at.length ? 'simple_effects' : 'main_effect');
  assert.equal(res.effect.family.size, d.contrasts.length); assert.equal(res.effect.family.control, d.control);
  contrastsNear(res.effect, d.contrasts, w);
  if (d.simpleInteractions) {
    assert.equal(res.effect.simpleInteractions.length, d.simpleInteractions.length);
    for (const q of d.simpleInteractions) {
      const s = res.effect.simpleInteractions.find(x => x.at.C === q.atC);
      near(s.value, q.value, TOL, w + ' simple interaction at ' + q.atC); near(s.p, q.p, TOL, w + ' simple interaction p'); near(s.pHolm, q.pHolm, TOL, w + ' simple interaction Holm');
      assert.equal(s.df, q.df); assert.equal(s.term, 'A:B');
    }
  } else assert.equal(res.effect.simpleInteractions, undefined);
  if (d.data.C) assert.ok(res.cautions.some(c => c.id === 'three_way_interaction_low_power'), w + ' low power is a caution');
  return res;
}

// Under NB_LR_MIN_CELL units in the smallest cell nbthreeway withholds its P, intervals and interaction verdicts; the
// numbers of the chi-squared route are kept under `unadjusted` (information), and U reads them so that R still checks them.
const U = r => (r && r.unadjusted ? { ...r, ...r.unadjusted } : r);
for (const d of R.counts) test('nbthreeway against R: ' + d.name, () => {
  const res = againstR(U(T.nbthreeway(cols(d), opts(d, d.data.exposure ? { exposure: 'days' } : {}))), d), w = d.name;
  assert.equal(res.analysis, 'nb_three_way');
  if (d.family === 'nb') {
    assert.equal(res.model.family, 'negative_binomial'); assert.equal(res.model.fallback, null); assert.equal(res.model.thetaInTests, 're_estimated');
    near(res.model.theta, d.theta, 1e-5, w + ' theta'); near(res.model.seTheta, d.seTheta, 1e-4, w + ' SE theta');
    // Type II re-checked by formula fits in R, and car's value with theta held, beside the main test.
    for (const [t, v] of Object.entries(d.type2Formula)) near(res.sensitivity.result.rows.find(r => r.term === t).value, v, TOL, w + ' type II by formula ' + t);
    near(res.interaction.thetaHeld.value, d.thetaHeld.value, 1e-5, w + ' theta held LR'); near(res.interaction.thetaHeld.p, d.thetaHeld.p, 1e-5, w + ' theta held p');
    assert.ok(res.interaction.thetaHeld.value >= res.interaction.value - 1e-9, w + ' theta held is never smaller');
    assert.ok(res.cautions.some(c => c.id === 'lr_liberal_small_samples'));
  } else {
    assert.equal(res.model.family, 'poisson'); assert.equal(res.model.theta, null);
    assert.deepEqual(res.model.fallback, { from: 'negative_binomial', to: 'poisson', trigger: 'theta_infinite', planned: true });
    assert.equal(res.interaction.thetaHeld, undefined);
  }
  near(res.model.logLik, d.logLik, 1e-8, w + ' logLik');
  near(res.checks.find(c => c.id === 'overdispersion').value, d.pearsonRatio, TOL, w + ' Pearson ratio');
  const q = res.sensitivityFamily;
  assert.equal(q.id, 'quasi_poisson'); near(q.result.dispersion, d.quasi.dispersion, TOL, w + ' dispersion'); assert.equal(q.result.df, d.quasi.df);
  rowsNear(q.result.rows, d.quasi.t3, w + ' quasi type III');
  contrastsNear(q.result, d.quasi.contrasts, w + ' quasi');
  assert.equal(typeof q.sameClass, 'boolean');
});

for (const d of R.scores) test('ordinal3 against R: ' + d.name, () => {
  const res = againstR(T.ordinal3(cols(d), opts(d, { levels: d.scoreLevels })), d, { carTol: POLR }), w = d.name;
  assert.equal(res.analysis, 'ordinal_three_way'); assert.equal(res.effect.measure, 'cumulative_odds_ratio');
  near(res.model.logLik, d.logLik, 1e-8, w + ' logLik');
  d.thresholds.forEach((t, j) => near(res.model.thresholds[j], t, TOL, w + ' threshold ' + j));
  assert.deepEqual(res.scoreLevels, d.scoreLevels);
  // a factor column may be named like anything: its levels are kept
  const c0 = cols(d), named = T.ordinal3({ score: c0.A, B: c0.B, C: c0.C, y: c0.y }, opts(d, { factor: 'score', levels: d.scoreLevels }));
  assert.deepEqual(named.levels.score.slice().sort(), [...new Set(c0.A)].sort());
  assert.ok(['departure', 'no_departure', 'not_computable'].includes(res.checks.find(c => c.id === 'proportional_odds').outcome));
  assert.ok(res.checks.some(c => c.id === 'proportional_odds_brant'));
  const p = res.sensitivityLink;
  assert.equal(p.id, 'probit_link'); rowsNear(p.result.rows, d.probit.t3, w + ' probit type III');
  contrastsNear(p.result, d.probit.contrasts, w + ' probit', v => v);
});

for (const d of R.yesno) test('logit3 against R: ' + d.name, () => {
  const res = againstR(T.logit3(cols(d), opts(d)), d), w = d.name;
  assert.equal(res.analysis, d.data.C ? 'logit_three_way' : 'logit_two_way'); assert.equal(res.effect.measure, 'odds_ratio');
  near(res.model.deviance, d.deviance, TOL, w + ' deviance');
  if (d.firth) {
    assert.equal(res.model.method, 'firth'); assert.equal(res.test.method, 'penalised_likelihood_ratio');
    assert.equal(res.model.fallback.trigger, 'separation'); assert.equal(res.model.fallback.planned, true); assert.equal(res.model.fallback.zeroCells.length, 1);
    assert.ok(res.cautions.some(c => c.id === 'firth_fitted_toward_half'));
    // the plan may say refuse instead: then it is refused, never fitted another way
    const no = T.logit3(cols(d), opts(d, { onSeparation: 'refuse' }));
    assert.equal(no.ok, false); assert.equal(no.reason, 'separation'); assert.equal(no.fallback, 'none_planned');
  } else {
    assert.equal(res.model.method, 'ml'); assert.equal(res.model.fallback, null); near(res.model.logLik, d.logLik, 1e-8, w + ' logLik');
  }
  const e = res.checks.find(c => c.id === 'events_per_coefficient'), yes = d.data.y.reduce((s, v) => s + v, 0);
  assert.equal(e.events, Math.min(yes, d.data.y.length - yes)); assert.equal(e.coefficients, res.cells.length - 1);
});

for (const d of R.times) test('cox3 against R: ' + d.name, () => {
  const res = againstR(T.cox3(cols(d), opts(d, { event: 'e', ...(d.data.strata ? { strata: 'batch' } : {}) })), d), w = d.name;
  assert.equal(res.analysis, 'cox_three_way'); assert.equal(res.effect.measure, 'hazard_ratio'); assert.equal(res.model.ties, 'efron');
  near(res.model.logLik, d.logLik, 1e-8, w + ' logLik'); assert.equal(res.model.events, d.events);
  assert.ok(res.checks.some(c => c.id === 'proportional_hazards' && Number.isFinite(c.p)));
  for (const [t, v] of Object.entries(d.type2Formula)) near(res.sensitivity.result.rows.find(r => r.term === t).value, v, TOL, w + ' type II by formula ' + t);
  if (d.data.strata) assert.equal(res.model.strata, 2);
});

// ---- deliberate errors: each wrapper's test must fail on a wrong reference, and does not on the right one
const wrong = (d, edit) => { const c = JSON.parse(JSON.stringify(d)); edit(c); return c; };
test('deliberate error: a shifted reference is caught for every wrapper', () => {
  const cases = [
    [R.counts[0], d => U(T.nbthreeway(cols(d), opts(d)))], [R.scores[0], d => T.ordinal3(cols(d), opts(d, { levels: d.scoreLevels }))],
    [R.yesno[0], d => T.logit3(cols(d), opts(d))], [R.times[0], d => T.cox3(cols(d), opts(d, { event: 'e' }))]];
  for (const [d, run] of cases) {
    againstR(run(d), d, { carTol: POLR });
    assert.throws(() => againstR(run(d), wrong(d, c => { c.t3[0].value *= 1 + 5e-6; }), { carTol: POLR }), /statistic/, d.name + ' type III');
    assert.throws(() => againstR(run(d), wrong(d, c => { c.t2[2].p += 5e-6; }), { carTol: POLR }), / p /, d.name + ' type II');
    assert.throws(() => againstR(run(d), wrong(d, c => { c.contrasts[0].upper += 5e-6; }), { carTol: POLR }), /upper/, d.name + ' limit');
    assert.throws(() => againstR(run(d), wrong(d, c => { c.contrasts[1].pHolm *= 1.00001; }), { carTol: POLR }), /Holm/, d.name + ' Holm');
  }
});
test('deliberate error: changed data change the answer', () => {
  const d = R.times[0], c = cols(d); c.e = c.e.slice(); const i = c.e.indexOf(1); c.e[i] = 0;
  const a = T.cox3(cols(d), opts(d, { event: 'e' })), b = T.cox3(c, opts(d, { event: 'e' }));
  assert.ok(Math.abs(a.interaction.value - b.interaction.value) > 1e-6);
});

// ---- the reporting rule
const grid = (n, f) => { const A = [], B = [], C = [], v = []; let k = 0;
  for (const a of ['ctl', 'trt']) for (const b of ['f', 'm']) for (const c of ['x', 'z']) for (let i = 0; i < n; i++) { A.push(a); B.push(b); C.push(c); v.push(f(a, b, c, i, k++)); }
  return { A, B, C, y: v }; };
test('reporting rule: one two-way interaction -> each level of that factor, averaged over the other', () => {
  // yes share differs by A only where B = m; nothing depends on C
  const d = grid(40, (a, b, c, i) => (b === 'm' && a === 'trt' ? (i % 10 < 9 ? 1 : 0) : (i % 10 < 3 + (c === 'z' && i === 0 ? 0 : 0) ? 1 : 0)));
  const r = T.logit3(d, { response: 'y', factor: 'A', by: ['B', 'C'] });
  assert.equal(r.ok, true, r.reason); assert.equal(r.interaction.present, false);
  assert.deepEqual(r.effect.at, ['B']); assert.equal(r.effect.reason, 'interaction_present'); assert.equal(r.effect.contrasts.length, 2);
  assert.deepEqual(r.effect.contrasts.map(c => c.at), [{ B: 'f' }, { B: 'm' }]); assert.equal(r.effect.simpleInteractions, undefined);
  // the same data with the roles of the two `by` factors exchanged: reported at each level of the second
  const s = T.logit3({ ...d, B: d.C, C: d.B }, { response: 'y', factor: 'A', by: ['B', 'C'] });
  assert.deepEqual(s.effect.at, ['C']); near(s.effect.contrasts[1].estimate, r.effect.contrasts[1].estimate, 1e-8, 'same effect');
  // equal cells and no A:C or three-way effect in the data: the averaged odds ratio at B = f is 1
  near(r.effect.contrasts[0].estimate, 1, 1e-8, 'no effect at f');
});
test('labels: the factor names, any control, and the order of `by` are respected', () => {
  const d = R.yesno[0], c = cols(d), r0 = T.logit3(c, opts(d));
  const renamed = { Cage: c.A, 'A:B': c.B, Batch: c.C, out: c.y }, r = T.logit3(renamed, { response: 'out', factor: 'Cage', by: ['A:B', 'Batch'], control: d.control });
  assert.equal(r.interaction.term, 'Cage:A:B:Batch'); near(r.interaction.value, r0.interaction.value, 1e-12, 'same test');
  const flip = T.logit3(c, opts(d, { control: 'trt' }));
  flip.effect.contrasts.forEach((q, i) => { assert.deepEqual(q.of, ['ctl', 'trt']); near(q.estimate, 1 / r0.effect.contrasts[i].estimate, 1e-7, 'reciprocal'); near(q.p, r0.effect.contrasts[i].p, 1e-7, 'same p'); });
});

// ---- refusals
const base = () => grid(12, (a, b, c, i, k) => (k * 7 + i) % 5);
const O = { response: 'y', factor: 'A', by: ['B', 'C'] };
test('refusals shared by the four wrappers', () => {
  for (const [f, extra] of [[T.nbthreeway, {}], [T.ordinal3, {}], [T.logit3, {}], [T.cox3, { event: 'e' }]]) {
    const d = { ...base(), e: base().y.map(() => 1) }, o = { ...O, ...extra };
    if (f === T.logit3) d.y = d.y.map(v => v % 2);
    assert.equal(f(null, o).reason, 'bad_columns'); assert.equal(f(d, { ...o, by: ['B', 'B'] }).reason, 'bad_columns'); assert.equal(f(d, { ...o, by: ['B', 'C', 'A'] }).reason, 'bad_columns');
    assert.equal(f({ ...d, C: d.C.slice(1) }, o).reason, 'columns_differ_in_length');
    assert.equal(f({ ...d, B: d.B.map((v, i) => (i === 3 ? '' : v)) }, o).reason, 'missing_values');
    assert.equal(f({ ...d, C: d.C.map(() => 'x') }, o).reason, 'a_factor_has_one_level');
    assert.equal(f(d, { ...o, control: 'nobody' }).reason, 'bad_control'); assert.equal(f(d, { ...o, sesoi: 0.8 }).reason, 'bad_sesoi');
    // an empty cell: never a smaller model
    const keep = d.A.map((a, i) => !(a === 'trt' && d.B[i] === 'm' && d.C[i] === 'z')), cut = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
    const r = f(cut, o); assert.equal(r.ok, false); assert.equal(r.reason, 'empty_cell'); assert.equal(r.cells.filter(c => c.n === 0).length, 1);
  }
  for (const f of [T.nbthreeway, T.ordinal3, T.cox3]) assert.equal(f(base(), { ...O, by: 'B', event: 'e' }).reason, 'bad_columns');   // only logit3 takes one `by`
});
test('nbthreeway refusals', () => {
  const d = base();
  assert.equal(T.nbthreeway({ ...d, y: d.y.map(v => v + 0.5) }, O).reason, 'values_not_counts');
  assert.equal(T.nbthreeway({ ...d, days: d.y.map(() => 0) }, { ...O, exposure: 'days' }).reason, 'exposure_not_positive');
  assert.equal(T.nbthreeway({ ...d, y: d.y.map(() => 3) }, O).reason, 'no_spread');
  const z = T.nbthreeway({ ...d, y: d.y.map((v, i) => (d.A[i] === 'trt' && d.B[i] === 'f' && d.C[i] === 'x' ? 0 : v + 1)) }, O);
  assert.equal(z.reason, 'all_zero_cell'); assert.deepEqual(z.zeroCells, [{ A: 'trt', B: 'f', C: 'x' }]);
  const one = grid(1, (a, b, c, i, k) => k + 1); assert.equal(T.nbthreeway(one, O).reason, 'no_residual_df');
});
test('ordinal3 refusals', () => {
  const d = base();
  assert.equal(T.ordinal3({ ...d, y: d.y.map(v => 's' + v) }, O).reason, 'levels_needed');
  assert.equal(T.ordinal3({ ...d, y: d.y.map(v => 's' + v) }, { ...O, levels: ['s0', 's1'] }).reason, 'value_not_in_levels');
  assert.equal(T.ordinal3(d, { ...O, levels: [1, 1, 2] }).reason, 'bad_levels');
  assert.equal(T.ordinal3({ ...d, y: d.y.map(() => 2) }, O).reason, 'no_spread');
  assert.equal(T.ordinal3({ ...d, y: d.y.map(v => ({ v })) }, O).reason, 'values_not_scores');
  // one cell holds only the top score: no finite estimate, refused (the proportional-odds model has no planned fallback)
  const sep = T.ordinal3({ ...d, y: d.y.map((v, i) => (d.A[i] === 'trt' && d.B[i] === 'm' && d.C[i] === 'z' ? 4 : v % 4)) }, O);
  assert.equal(sep.ok, false); assert.equal(sep.reason, 'separation');
});
test('logit3: events per coefficient (refused below 5, caution below 10), yes/no values, separation plan', () => {
  // 2 x 2 x 2: 7 slopes. 34 events -> 4.86 refused; 35 -> 5 fitted with a caution; 70 -> no caution.
  const make = (n, yesTotal) => { let left = yesTotal; return grid(n, (a, b, c, i, k) => (left > 0 && (k * 5) % 3 !== 0 ? (left--, 1) : 0)); };
  const few = make(20, 34), r = T.logit3(few, O);
  assert.equal(r.ok, false); assert.equal(r.reason, 'too_few_events_per_coefficient'); assert.equal(r.events, 34); assert.equal(r.coefficients, 7); assert.equal(r.refuseBelow, 5);
  const spread = (n, share) => grid(n, (a, b, c, i) => ((i * 7919 + (a === 'trt' ? 3 : 0) + (b === 'm' ? 1 : 0)) % 100 < share * 100 ? 1 : 0));
  const mid = spread(10, 0.45), rm = T.logit3(mid, O), ev = rm.checks ? rm.checks.find(c => c.id === 'events_per_coefficient') : null;
  assert.equal(rm.ok, true, rm.reason); assert.ok(ev.value >= 5 && ev.value < 10, 'between 5 and 10: ' + ev.value); assert.equal(ev.outcome, 'few');
  assert.ok(rm.cautions.some(c => c.id === 'few_events_per_coefficient'));
  const big = spread(40, 0.45), rb = T.logit3(big, O);
  assert.equal(rb.checks.find(c => c.id === 'events_per_coefficient').outcome, 'ok'); assert.ok(!rb.cautions.some(c => c.id === 'few_events_per_coefficient'));
  // the two-factor model counts its own 3 slopes
  const two = T.logit3(mid, { response: 'y', factor: 'A', by: 'B' });
  assert.equal(two.analysis, 'logit_two_way'); assert.equal(two.checks.find(c => c.id === 'events_per_coefficient').coefficients, 3); assert.equal(two.cautions.length, 0);
  assert.equal(T.logit3({ ...mid, y: mid.y.map(v => v * 2) }, O).reason, 'values_not_yes_no');
  assert.equal(T.logit3({ ...mid, y: mid.y.map(() => 1) }, O).reason, 'no_spread');
  assert.equal(T.logit3(mid, { ...O, onSeparation: 'probit' }).reason, 'bad_on_separation');
  const lab = T.logit3({ ...mid, y: mid.y.map(v => (v ? 'dead' : 'alive')) }, { ...O, yes: 'dead' });
  near(lab.interaction.value, rm.interaction.value, 1e-12, 'labels with `yes`');
  assert.equal(T.logit3({ ...mid, y: mid.y.map(v => (v ? 'dead' : 'alive')) }, { ...O, yes: 'Dead' }).reason, 'yes_label_not_found');
  assert.equal(T.logit3({ ...mid, y: mid.y.map((v, i) => (i === 0 ? 'unknown' : v ? 'dead' : 'alive')) }, { ...O, yes: 'dead' }).reason, 'values_not_yes_no');
});
test('cox3 refusals: events per coefficient, a cell without events, bad values', () => {
  const d = grid(10, (a, b, c, i, k) => 1 + ((k * 37) % 53) + i / 10);
  const ev = n => d.y.map((_, k) => (k % 10 < n ? 1 : 0));   // n events in each cell of 10
  const r = T.cox3({ ...d, e: ev(4) }, { ...O, event: 'e' });   // 32 events / 7 = 4.57
  assert.equal(r.ok, false); assert.equal(r.reason, 'too_few_events_per_coefficient'); assert.equal(r.events, 32); assert.equal(r.coefficients, 7);
  const ok = T.cox3({ ...d, e: ev(6) }, { ...O, event: 'e' });  // 48 / 7 = 6.86: fitted, caution
  assert.equal(ok.ok, true, ok.reason); assert.ok(ok.cautions.some(c => c.id === 'few_events_per_coefficient')); assert.equal(ok.checks.find(c => c.id === 'events_per_coefficient').outcome, 'few');
  const none = T.cox3({ ...d, e: d.y.map((_, k) => (d.A[k] === 'trt' && d.B[k] === 'm' && d.C[k] === 'z' ? 0 : 1)) }, { ...O, event: 'e' });
  assert.equal(none.ok, false); assert.equal(none.reason, 'cell_without_events'); assert.deepEqual(none.zeroCells, [{ A: 'trt', B: 'm', C: 'z' }]);
  // every unit of one cell outlives every other unit: no finite hazard ratio, refused, never refitted another way
  const mono = { ...d, y: d.y.map((v, k) => (d.A[k] === 'trt' && d.B[k] === 'm' && d.C[k] === 'z' ? 1000 + k : v)), e: d.y.map(() => 1) };
  const m = T.cox3(mono, { ...O, event: 'e' }); assert.equal(m.ok, false); assert.equal(m.reason, 'monotone_likelihood');
  assert.equal(T.cox3({ ...d, e: d.y.map(() => 0) }, { ...O, event: 'e' }).reason, 'no_events');
  assert.equal(T.cox3({ ...d, e: d.y.map(() => 2) }, { ...O, event: 'e' }).reason, 'bad_event');
  assert.equal(T.cox3({ ...d, y: d.y.map(v => -v), e: ev(8) }, { ...O, event: 'e' }).reason, 'values_not_numbers');
  assert.equal(T.cox3(d, O).reason, 'bad_columns');
});

test('index: the four ids (and the two-factor logistic id) run through load() and never throw', async () => {
  const A = await loadAll();
  for (const id of ['nbthreeway', 'ordinal3', 'logit3', 'logit2', 'cox3']) assert.equal(typeof A[id], 'function', id);
  const d = R.yesno[2];
  near(A.logit2(cols(d), opts(d)).interaction.value, d.t3[0].value, TOL, 'logit2');
  assert.equal(A.cox3(undefined, undefined).ok, false); assert.equal(A.nbthreeway({}, {}).reason, 'bad_columns');
  near(A.ordinal3(cols(R.scores[0]), opts(R.scores[0], { levels: R.scores[0].scoreLevels })).interaction.value, R.scores[0].t3[0].value, TOL, 'ordinal3');
});

test('nbthreeway, small cells: no P, no interval, no interaction verdict; estimates at every combination; chi-squared numbers only as information', () => {
  const d = R.counts.find(x => x.name === 'nb_two_way_control') || R.counts[0], r = T.nbthreeway(cols(d), opts(d));
  assert.equal(r.ok, true, r.reason); assert.equal(NB_LR_MIN_CELL, Infinity); // withheld at every size (NOTES.md)
  assert.equal(r.test, null); assert.equal(r.testReason, 'lr_liberal_small_samples');
  assert.deepEqual(r.cautions.map(c => c.id + ':' + c.on), ['three_way_interaction_low_power:interaction_test', 'lr_liberal_small_samples:interaction_test', 'lr_liberal_small_samples:effect']);
  for (const k of ['p', 'shown', 'present', 'twoWay']) assert.equal(r.interaction[k], null, k);
  assert.ok(r.interaction.value >= 0); assert.equal('thetaHeld' in r.interaction, false);
  assert.equal(r.effect.report, 'simple_effects'); assert.deepEqual(r.effect.at, ['B', 'C']); assert.equal(r.effect.interval, null); assert.equal('simpleInteractions' in r.effect, false);
  assert.equal(r.effect.reason, d.eachLevel ? 'asked_each_level' : 'interaction_test_withheld');
  const combos = r.levels.B.length * r.levels.C.length * (r.levels.A.length - 1);
  assert.equal(r.effect.contrasts.length, combos); assert.equal(r.effect.family.size, combos);
  for (const c of r.effect.contrasts) {
    assert.ok(c.estimate > 0 && Number.isFinite(c.se) && c.at.B != null && c.at.C != null);
    for (const k of ['ci', 'ciOpen', 'waldCi', 'p', 'shown', 'pHolm', 'pHolmShown', 'interval']) assert.equal(c[k], null, k);
    assert.equal(c.reason, 'lr_liberal_small_samples'); assert.equal(c.resultClass, 'C7'); assert.equal('z' in c, false); assert.equal('value' in c, false);
  }
  assert.equal(r.sensitivity.result, null); assert.equal(r.sensitivity.reason, 'lr_liberal_small_samples');
  assert.equal(r.sensitivityFamily.result, null); assert.equal(r.sensitivityFamily.reason, 'lr_liberal_small_samples');
  const u = r.unadjusted;
  assert.equal(u.basis, 'information'); assert.equal(u.anticonservative, true); assert.ok(u.test.rows.length === 7 && u.interaction.p > 0 && u.sensitivity.result && u.sensitivityFamily.result);
  // the headline estimates are the simple effects of the same model: those of the eachLevel run
  const e = T.nbthreeway(cols(d), opts(d, { eachLevel: true }));
  e.unadjusted.effect.contrasts.forEach((c, i) => near(r.effect.contrasts[i].logEstimate, c.logEstimate, 1e-12, 'simple effect ' + i));
});
