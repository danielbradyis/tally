// tally/engine/results/survival3.mjs against R survival coxph (numbers only), made by make_refs_survival3.R into
// refs-survival3.json, which also stores the three simulated crossover data sets (3 conditions in 3 periods; 4 in 4 with one
// subject on two periods, one on one period and one with no event; 2 in 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../survival3.mjs';

// write_json without auto_unbox: every value is an array; single numbers are unboxed here
const unbox = o => Array.isArray(o) ? (o.length === 1 && typeof o[0] !== 'object' ? o[0] : o.map(unbox)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unbox(v)])) : o;
const arr = v => (Array.isArray(v) ? v : [v]);
const REF = unbox(JSON.parse(readFileSync(new URL('./refs-survival3.json', import.meta.url))));
const V = await load();
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const run = (set, order, opts = {}) => {
  const d = REF[set].data;
  return V.crossovertime({ time: d.time, event: d.event, subject: d.subject, condition: d.condition, period: d.period }, { order, ...opts });
};

function compare(r, e, K1) {
  assert.equal(r.ok, true);
  arr(e.coef).forEach((c, i) => near('coef ' + i, r.cox.coefficients[i], c, 1e-6, 1e-8));
  arr(e.se).forEach((s, i) => near('se ' + i, r.cox.se[i], s, 1e-6));
  near('loglik', r.cox.logLik, e.loglik, 1e-9);
  near('loglik reduced', r.cox.logLikReduced, e.loglikReduced, 1e-9);
  assert.equal(r.test.df, K1); assert.equal(r.test.method, 'likelihood_ratio');
  near('LR', r.test.value, e.lr, 1e-6, 1e-9); near('LR P', r.test.p, e.lrP, 1e-5, 1e-12);
  near('Wald', r.wald.value, e.wald, 1e-6); near('Wald P', r.wald.p, e.waldP, 1e-5, 1e-12);
  const each = K1 === 1 ? [r.effect] : r.effect.each;
  each.forEach((q, j) => {
    near('HR ' + j, q.estimate, Math.exp(arr(e.coef)[j]), 1e-6);
    near('profile lower ' + j, q.ci[0], arr(e.profLower)[j], 1e-5); near('profile upper ' + j, q.ci[1], arr(e.profUpper)[j], 1e-5);
    near('profile LR ' + j, q.lr.statistic, arr(e.profLr)[j], 1e-5, 1e-9); near('profile P ' + j, q.p, arr(e.profP)[j], 1e-5, 1e-12);
    near('Holm ' + j, q.pHolm, arr(e.holm)[j], 1e-5, 1e-12);
  });
  const ph = r.checks.find(c => c.id === 'proportional_hazards');
  near('zph', ph.value, e.zph, 1e-5); assert.equal(ph.df, e.zphDf);
  assert.equal(r.cox.nEvents, e.nevent);
}

test('three conditions in three periods: Cox stratified by subject, LR for condition (2 df), profile HRs, Holm', () => {
  const r = run('three', ['A', 'B', 'C']);
  compare(r, REF.three.ref, 2);
  assert.equal(r.follow.adjustment, 'holm'); assert.equal(r.follow.size, 2);
  assert.deepEqual(r.periods, ['1', '2', '3']);
  assert.ok(['C0_difference', 'C0_inconclusive'].includes(r.resultClass));
  assert.equal(r.resultClass, r.test.p < 0.05 ? 'C0_difference' : 'C0_inconclusive');
});

test('four conditions with incomplete subjects: uninformative subjects kept, numbers equal R', () => {
  const r = run('four', ['A', 'B', 'C', 'D']);
  compare(r, REF.four.ref, 3);
  assert.deepEqual(r.counts.uninformative, { onePeriod: REF.four.ref.onePeriod, noEvent: REF.four.ref.noEvent });
  assert.equal(REF.four.ref.onePeriod, 1); assert.ok(REF.four.ref.noEvent >= 1);
  assert.equal(r.counts.subjects, 32);
});

test('two conditions: one hazard ratio, no Holm, class from the interval', () => {
  const r = run('two', ['A', 'B'], { sesoi: 1.25 });
  compare(r, REF.two.ref, 1);
  assert.equal(r.follow, null); assert.equal(r.effect.pHolm, r.effect.p);
  assert.match(r.resultClass, /^C[1-5]$/);
});

test('reference order changes the hazard ratios but not the overall test', () => {
  const a = run('three', ['A', 'B', 'C']), b = run('three', ['B', 'A', 'C']);
  near('same LR', b.test.value, a.test.value, 1e-8);
  near('inverse HR', b.effect.each[0].estimate, 1 / a.effect.each[0].estimate, 1e-6);
});

test('refusals', () => {
  const d = REF.three.data, base = { time: d.time, event: d.event, subject: d.subject, condition: d.condition, period: d.period };
  const R = (data, o) => V.crossovertime(data, o);
  assert.equal(R(null).reason, 'values_not_numbers');
  assert.equal(R({ ...base, time: d.time.slice(1) }).reason, 'columns_differ_in_length');
  assert.equal(R({ ...base, event: d.event.map(() => 2) }).reason, 'event_not_0_or_1');
  assert.equal(R({ ...base, subject: d.subject.map((s, i) => (i ? s : '')) }).reason, 'missing_label');
  assert.equal(R(base, { order: ['A', 'B'] }).reason, 'order_not_the_groups');
  assert.equal(R(base, { level: 1.2 }).reason, 'bad_level');
  assert.equal(R(base, { periods: ['1', '2'] }).reason, 'bad_periods');
  assert.equal(R({ ...base, condition: d.condition.map(() => 'A') }).reason, 'wrong_number_of_groups');
  assert.equal(R({ ...base, period: d.period.map(() => 1) }).reason, 'duplicate_period');
  // every subject on one period
  const one = { time: [5, 7, 9], event: [1, 1, 0], subject: ['a', 'b', 'c'], condition: ['A', 'B', 'C'], period: [1, 1, 1] };
  const f = R(one); assert.equal(f.reason, 'fewer_than_2_periods'); assert.equal(f.resultClass, 'C7');
  assert.equal(R({ ...base, event: d.event.map(() => 0) }).reason, 'no_events');
  // events only in subjects with a single period
  const inf = { time: [5, 9, 7, 9], event: [1, 0, 0, 0], subject: ['a', 'b', 'b', 'c'], condition: ['A', 'A', 'B', 'B'], period: [1, 1, 2, 1] };
  assert.equal(R(inf).reason, 'no_informative_subjects');
  // condition confounded with period (every subject in the same sequence): singular design
  const conf = { ...base, condition: d.period.map(p => 'ABC'[p - 1]) };
  const c = R(conf); assert.equal(c.ok, false); assert.equal(c.reason, 'rank_lost'); assert.equal(c.resultClass, 'C7');
});
