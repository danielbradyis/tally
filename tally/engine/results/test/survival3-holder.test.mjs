// tally/engine/results/survival3.mjs with shared holders (CHOOSER-GAPS.md section 6) against R survival coxph with
// cluster(holder) (estimates, model and robust SE, robust Wald, log-likelihoods), made by make_refs_survival3_holder.R into
// refs-survival3-holder.json with its simulated data (2 conditions in 12 vials with deaths; 3 conditions in 9 vials).
// The few-cluster rule (cluster.small) is Tally's own and is checked in survival/test; here only its wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../survival3.mjs';

const unbox = o => Array.isArray(o) ? (o.length === 1 && typeof o[0] !== 'object' ? o[0] : o.map(unbox)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unbox(v)])) : o;
const arr = v => (Array.isArray(v) ? v : [v]);
const REF = unbox(JSON.parse(readFileSync(new URL('./refs-survival3-holder.json', import.meta.url))));
const V = await load();
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const cols = (d, keep = ['time', 'event', 'subject', 'condition', 'period', 'holder', 'died']) => Object.fromEntries(keep.map(k => [k, d[k]]));
const run = (set, order, opts = {}, keep) => V.crossovertime(cols(REF[set].data, keep), { order, ...opts });

function compare(r, e, label) {
  assert.equal(r.ok, true, label + ': ' + r.reason);
  arr(e.coef).forEach((c, i) => near(label + ' coef ' + i, r.cox.coefficients[i], c, 1e-8, 1e-10));
  arr(e.se).forEach((s, i) => near(label + ' model SE ' + i, r.cox.se[i], s, 1e-8));
  arr(e.robustSe).forEach((s, i) => near(label + ' robust SE ' + i, r.cluster.se[i], s, 1e-8));
  near(label + ' loglik', r.cox.logLik, e.loglik, 1e-10); near(label + ' loglik reduced', r.cox.logLikReduced, e.loglikReduced, 1e-10);
  near(label + ' robust Wald', r.cluster.wald.chisq ?? r.cluster.wald.statistic ?? r.cluster.wald.value, arr(e.robustWald)[0], 1e-7);
  assert.equal(r.cox.nEvents, e.nevent);
}

test('two conditions in shared holders, subjects recognisable: R estimates and robust SE at 1e-8; cluster.small is the main test', () => {
  const r = run('two', ['A', 'B'], { sesoi: 1.25 });
  compare(r, REF.two.ref, 'two');
  assert.equal(r.cox.strata, 'subject'); assert.equal(r.cluster.G, 12); assert.equal(r.counts.holders, 12);
  assert.equal(r.test.method, 'cox_efron_cluster_cr2_t'); assert.equal(r.test.statistic, 't');
  assert.equal(r.effect.method, 'cox_efron_cluster_cr2_t');
  assert.equal(r.effect.p, r.cluster.small.p[0]); assert.equal(r.test.p, r.effect.p); assert.equal(r.effect.df, r.cluster.small.df[0]);
  assert.equal(r.lr.information, true); assert.equal(r.lr.method, 'likelihood_ratio');
  assert.equal(r.cluster.wald.information, true); assert.equal(r.effect.profile.information, true);
  assert.ok(r.effect.ci[0] < r.effect.estimate && r.effect.estimate < r.effect.ci[1]);
  assert.match(r.resultClass, /^C[1-7]$/);
  assert.deepEqual(r.cautions.map(c => c.id), ['carry_over_assumed_not_testable', 'hazard_ratio_cause_specific_survivors', 'hazard_ratio_conditional']);
  assert.deepEqual(r.counts.holdersByOrder.map(o => o.holders), [6, 6]);
});

test('subjects not recognisable: strata by holder, subject column not needed; equals R strata(holder) + cluster(holder)', () => {
  const r = run('two', ['A', 'B'], { subjectsRecognisable: false }, ['time', 'event', 'condition', 'period', 'holder', 'died']);
  compare(r, REF.two.refHolder, 'by holder');
  assert.equal(r.cox.strata, 'holder'); assert.equal(r.counts.unit, 'holder'); assert.equal(r.cox.nStrata, 12);
  assert.equal(r.cautions[2].on, 'holder');
  assert.equal(V.crossovertime(cols(REF.two.data, ['time', 'event', 'condition', 'period']), { subjectsRecognisable: false }).reason, 'holder_needed');
});

test('three conditions in holders: R at 1e-8; Holm over the CR2 P values, the main P the smallest Holm P', () => {
  const r = run('three', ['A', 'B', 'C']);
  compare(r, REF.three.ref, 'three');
  const each = r.effect.each;
  assert.equal(r.test.method, 'cox_efron_cluster_cr2_t_holm_min');
  assert.equal(r.test.p, Math.min(...each.map(e => e.pHolm)));
  each.forEach((e, i) => assert.equal(e.p, r.cluster.small.p[i]));
  assert.equal(r.resultClass, r.test.p < 0.05 ? 'C0_difference' : 'C0_inconclusive');
});

test('deaths counted by condition and order; Fisher exact P equals R', () => {
  const r = run('two', ['A', 'B']);
  assert.ok(r.deaths.total > 0);
  assert.equal(r.deaths.byCondition.reduce((s, v) => s + v, 0), r.deaths.total);
  near('Fisher by order', r.deaths.test.p, REF.two.fisher, 1e-9);
  assert.equal(r.deaths.differByOrder, REF.two.fisher < 0.05);
  assert.deepEqual(r.warnings, REF.two.fisher < 0.05 ? ['deaths_differ_by_order'] : []);
  // a clear difference: 1 of 30 against 9 of 30 deaths (R fisher.test P stored), no holders
  const time = [], event = [], subject = [], condition = [], period = [], died = [];
  for (let i = 0; i < 60; i++) {
    const ab = i < 30, dies = ab ? i < 1 : i < 39;
    for (let p = 1; p <= 2; p++) {
      time.push(5 + ((i * 7 + p * 3) % 11)); subject.push('s' + i); period.push(p); condition.push((p === 1) === ab ? 'A' : 'B');
      const d = dies && p === 2 ? 1 : 0; died.push(d); event.push(d ? 0 : (i + p) % 4 ? 1 : 0);
    }
  }
  const w = V.crossovertime({ time, event, subject, condition, period, died }, { order: ['A', 'B'] });
  assert.equal(w.ok, true);
  assert.deepEqual(w.deaths.byOrder.map(o => [o.started, o.died]), [[30, 1], [30, 9]]);
  near('Fisher fixed', w.deaths.test.p, REF.fisherFixed.p, 1e-9);
  assert.ok(w.deaths.test.p < 0.05); assert.deepEqual(w.warnings, ['deaths_differ_by_order']);
  assert.equal(w.test.method, 'likelihood_ratio'); // no holders: the LR test stays the main test
});

test('deaths in period 1: the unit keeps its full order (no false warning, holders not split)', () => {
  // no holders: 20 subjects per order, 2 die in period 1 in each order (no period-2 row)
  const time = [], event = [], subject = [], condition = [], period = [], died = [];
  for (let i = 0; i < 40; i++) {
    const ab = i < 20, dies = i % 20 < 2;
    for (let p = 1; p <= (dies ? 1 : 2); p++) {
      time.push(4 + ((i * 5 + p * 3) % 13)); subject.push('s' + i); period.push(p); condition.push((p === 1) === ab ? 'A' : 'B');
      died.push(dies ? 1 : 0); event.push(dies ? 0 : (i + p) % 3 ? 1 : 0);
    }
  }
  const r = V.crossovertime({ time, event, subject, condition, period, died }, { order: ['A', 'B'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.deaths.byOrder.map(o => [o.order.join(''), o.started, o.died]), [['AB', 20, 2], ['BA', 20, 2]]);
  assert.equal(r.deaths.test.p, 1); assert.deepEqual(r.warnings, []);
  // holders: every subject of v1 dies in period 1; v1 stays in order A then B (6 + 6 holders)
  const d = REF.two.data, keepRow = d.holder.map((h, i) => h !== 'v1' || d.period[i] === 1);
  const pick = (col) => col.filter((_, i) => keepRow[i]);
  const data = { ...Object.fromEntries(['time', 'subject', 'condition', 'period', 'holder'].map(k => [k, pick(d[k])])),
    event: pick(d.event.map((e, i) => (d.holder[i] === 'v1' ? 0 : e))), died: pick(d.died.map((v, i) => (d.holder[i] === 'v1' ? 1 : v))) };
  const h = V.crossovertime(data, { order: ['A', 'B'] });
  assert.equal(h.ok, true, h.reason);
  assert.deepEqual(h.counts.holdersByOrder.map(o => [o.order.join(''), o.holders]), [['AB', 6], ['BA', 6]]);
  assert.ok(h.deaths.byOrder[0].died >= 6); assert.equal(h.deaths.byOrder[0].started, 36); // v1's 6 deaths stay in order A then B
  // three conditions, a subject seen in one period whose order cannot be told apart: refused when deaths are counted
  const t3 = { time: [5, 6, 7, 5, 6, 7, 4], event: [1, 1, 1, 1, 1, 1, 0], subject: ['a', 'a', 'a', 'b', 'b', 'b', 'c'],
    condition: ['A', 'B', 'C', 'A', 'C', 'B', 'A'], period: [1, 2, 3, 1, 2, 3, 1], died: [0, 0, 0, 0, 0, 0, 1] };
  assert.equal(V.crossovertime(t3).reason, 'order_ambiguous');
  // a subject seen only in period 2 is not a prefix of any order: refused, not guessed
  const late = { ...t3, condition: [...t3.condition.slice(0, 6), 'B'], period: [...t3.period.slice(0, 6), 2], died: [0, 0, 0, 0, 0, 0, 1] };
  assert.equal(V.crossovertime(late).reason, 'order_ambiguous');
  // condition names containing the old separator
  const gt = V.crossovertime({ ...data, condition: data.condition.map(c => c + '>x') }, { order: ['A>x', 'B>x'] });
  assert.deepEqual(gt.counts.holdersByOrder.map(o => o.order), [['A>x', 'B>x'], ['B>x', 'A>x']]);
});

test('refusals with holders', () => {
  const d = REF.two.data, base = cols(d);
  const R = (data, o = {}) => V.crossovertime(data, { order: ['A', 'B'], ...o });
  // fewer than 5 holders: keep v1..v4
  const keep = (f) => Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.filter((_, i) => f(i))]));
  const four = R(keep(i => ['v1', 'v2', 'v3', 'v4'].includes(d.holder[i])));
  assert.equal(four.reason, 'fewer_than_5_holders'); assert.equal(four.resultClass, 'C7');
  // one order with a single holder: drop v2, v4, v6, v8, v10 (order BA keeps v12 only)
  assert.equal(R(keep(i => !['v2', 'v4', 'v6', 'v8', 'v10'].includes(d.holder[i]))).reason, 'fewer_than_2_holders_in_an_order');
  // one order only (condition confounded with period): named before the engine's rank_lost
  assert.equal(R({ ...base, condition: d.period.map(p => (p === 1 ? 'A' : 'B')) }).reason, 'fewer_than_2_holders_in_an_order');
  // v1 (order A then B) has its first row moved into v2 (order B then A): two conditions in v2's first period
  assert.equal(d.holder[0], 'v1'); assert.equal(d.condition[0], 'A');
  assert.equal(R({ ...base, holder: d.holder.map((h, i) => (i === 0 ? 'v2' : h)) }).reason, 'holder_mixed_conditions');
  const moved = d.holder.map((h, i) => (d.subject[i] === 'v1s1' && d.period[i] === 2 ? 'v3' : h));
  assert.equal(R({ ...base, holder: moved }).reason, 'subject_in_two_holders');
  assert.equal(R({ ...base, holder: d.holder.map((h, i) => (i ? h : '')) }).reason, 'missing_label');
  assert.equal(R({ ...base, died: d.died.map((_, i) => (d.event[i] ? 1 : 0)) }).reason, 'died_with_event');
  assert.equal(R({ ...base, died: d.died.map(() => 2) }).reason, 'died_not_0_or_1');
  assert.equal(R(base, { subjectsRecognisable: 'no' }).reason, 'bad_subjects_recognisable');
  assert.equal(R({ ...base, event: d.event.map(() => 0), died: undefined }).reason, 'no_events');
});

test('deliberate error: a robust SE off by 1e-6 relative is caught', () => {
  const r = run('two', ['A', 'B']);
  const bad = { ...REF.two.ref, robustSe: arr(REF.two.ref.robustSe).map(s => s * (1 + 1e-6)) };
  assert.throws(() => compare(r, bad, 'bad'), /robust SE/);
});
