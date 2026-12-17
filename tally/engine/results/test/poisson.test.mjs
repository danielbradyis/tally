// Batch 3 (24 Nov 2026): exact Poisson interval for a count and a rate (Garwood) and the exact conditional rate ratio,
// against R 4.3.3 poisson.test: the 14 cases C24.1.* of refs-batch3.json (a copy of tally/docs/jobs/batch3/refs-batch3.json)
// and refs-poisson-extra.json (make_refs_poisson_extra.R: counts to 1e8, a null ratio other than 1, no events in group 2).
// Then rules that always hold, and every refusal. Run: node --test engine/results/test/poisson.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../basic.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const CASES = read('./refs-batch3.json').cases.filter(c => c.id.startsWith('C24.1.')), X = read('./refs-poisson-extra.json');
const P = await load();
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);

test('all 14 reference cases C24.1.* are read', () => assert.equal(CASES.length, 14));
for (const c of CASES.filter(c => c.fn === 'incidenceRate')) test(`poissonrate, ${c.id}: rate and Garwood limits as R poisson.test`, () => {
  const a = c.args, e = c.expect, r = P.poissonrate({ events: a.events, time: a.personTime }, { level: a.conf });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'poissonrate'); assert.equal(r.rate.level, a.conf);
  close(r.rate.estimate, e.rate, 'rate'); close(r.rate.ci[0], e.lower, 'lower'); close(r.rate.ci[1], e.upper, 'upper');
  if (a.events === 0) { assert.equal(r.rate.ci[0], 0, 'lower limit exactly 0'); assert.equal(r.count.ci[0], 0); }
  assert.equal(r.count.estimate, a.events); close(r.count.ci[1], e.upper * a.personTime, 'count upper');
});
for (const c of CASES.filter(c => c.fn === 'rateRatio')) test(`rateratio, ${c.id}: ratio, limits and two-sided P as R poisson.test`, () => {
  const a = c.args, e = c.expect, r = P.rateratio({ events: [a.events1, a.events2], time: [a.personTime1, a.personTime2] }, { level: a.conf });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'rateratio'); assert.deepEqual(r.effect.of, [0, 1]);
  close(r.effect.estimate, e.rateRatio, 'ratio'); close(r.effect.ci[0], e.lower, 'lower'); close(r.effect.ci[1], e.upper, 'upper'); close(r.test.pMinlike, e.p, 'p');
  if (a.events1 === 0) { assert.equal(r.effect.estimate, 0); assert.equal(r.effect.ci[0], 0, 'lower limit exactly 0'); }
});
test('poissonrate, extra R cases: counts of 1e6 and 1e8, 99% and 99.9%', () => {
  for (const e of X.rate) { const r = P.poissonrate({ events: e.events, time: e.time }, { level: e.conf }); close(r.rate.estimate, e.rate, 'rate'); close(r.rate.ci[0], e.lower, `lower, x ${e.events}`); close(r.rate.ci[1], e.upper, `upper, x ${e.events}`); }
});
test('rateratio, extra R cases: null ratio 2 and 0.25, no events in group 2 (no upper limit and no estimate: both null), ties, large counts', () => {
  for (const e of X.ratio) {
    const r = P.rateratio({ events: e.events, time: e.time }, { level: e.conf, ratio0: e.ratio0 });
    assert.equal(r.ok, true); close(r.test.pMinlike, e.p, `p, ${e.events}, r0 ${e.ratio0}`, 1e-8); close(r.effect.ci[0], e.lower, 'lower');
    if (e.upper === null) { assert.equal(r.effect.ci[1], null); assert.equal(r.effect.estimate, null); assert.equal(r.effect.open, 'upper'); } else { close(r.effect.ci[1], e.upper, 'upper'); close(r.effect.estimate, e.rateRatio, 'ratio'); }
  }
});

// ---- rules that always hold
test('Garwood limits rise with the count, hold the count, and the rate limits are the count limits over the time', () => {
  for (const level of [0.9, 0.95, 0.99]) {
    let last = [-1, -1];
    for (let x = 0; x <= 300; x++) {
      const c = P.poissonrate({ events: x }, { level }), r = P.poissonrate({ events: x, time: 37.5 }, { level });
      assert.ok(x === 0 ? c.count.ci[0] === 0 : c.count.ci[0] > last[0], `lower rises at ${x}`); assert.ok(c.count.ci[1] > last[1], `upper rises at ${x}`);
      assert.ok(c.count.ci[0] <= x && x < c.count.ci[1]);
      assert.deepEqual(c.rate, { ...c.count, per: 'unit_of_time_given' }, 'time 1: the rate is the count');
      assert.deepEqual(r.rate.ci, c.count.ci.map(v => v / 37.5)); assert.deepEqual(r.count.ci, c.count.ci);
      last = c.count.ci;
    }
  }
});
test('a wider level gives a wider interval; each limit puts exactly (1 - level) / 2 in the Poisson tail', async () => {
  const { load: loadBoost } = await import('../../distributions/module/tally_dist.mjs'), B = await loadBoost();
  for (const x of [0, 1, 4, 17, 250]) {
    const [a, b, c] = [0.9, 0.95, 0.99].map(level => P.poissonrate({ events: x }, { level }).count.ci);
    assert.ok(c[0] <= b[0] && b[0] <= a[0] && a[1] < b[1] && b[1] < c[1]);
    close(B.pois_cdf(x, b[1]), 0.025, `upper tail, x ${x}`, 1e-8);            // P(X <= x | upper) = 0.025
    if (x > 0) close(B.pois_sf(x - 1, b[0]), 0.025, `lower tail, x ${x}`, 1e-8);   // P(X >= x | lower) = 0.025
  }
});
test('rate ratio: swapping the groups (or naming the other group the control) inverts the ratio and its limits and keeps P', () => {
  for (const [ev, tm] of [[[17, 31], [1250.5, 1100.2]], [[2, 9], [480, 395.5]], [[0, 8], [300, 350]], [[5, 5], [10, 40]]]) for (const level of [0.9, 0.95]) {
    const r = P.rateratio({ events: ev, time: tm }, { level }), s = P.rateratio({ events: [ev[1], ev[0]], time: [tm[1], tm[0]] }, { level }), c = P.rateratio({ events: ev, time: tm }, { level, control: 0 });
    for (const q of [s, c]) {
      close(q.test.p, r.test.p, 'p', 1e-12);
      if (ev[0] === 0) { assert.equal(q.effect.estimate, null); assert.equal(q.effect.ci[1], null); assert.equal(q.effect.open, 'upper'); close(q.effect.ci[0], 1 / r.effect.ci[1], 'lower'); }
      else { close(q.effect.estimate, 1 / r.effect.estimate, 'ratio'); close(q.effect.ci[0], 1 / r.effect.ci[1], 'lower'); close(q.effect.ci[1], 1 / r.effect.ci[0], 'upper'); }
    }
    assert.deepEqual(c.effect.of, [1, 0]);
  }
});
test('rate ratio: the unit of time changes nothing when both groups use it; P does not depend on the level; the interval leaves out the null ratio only when the central P is small', () => {
  const a = P.rateratio({ events: [17, 31], time: [1250.5, 1100.2] }), b = P.rateratio({ events: [17, 31], time: [1250.5 * 365.25, 1100.2 * 365.25] }), c = P.rateratio({ events: [17, 31], time: [1250.5, 1100.2] }, { level: 0.5 });
  close(b.effect.estimate, a.effect.estimate, 'ratio', 1e-12); close(b.effect.ci[0], a.effect.ci[0], 'lower', 1e-12); close(b.effect.ci[1], a.effect.ci[1], 'upper', 1e-12); close(b.test.p, a.test.p, 'p', 1e-12);
  assert.equal(c.test.p, a.test.p);
  // testing the lower limit as the null ratio puts 0.025 in the upper tail: the limit is the inverted test
  const lo = P.rateratio({ events: [17, 31], time: [1250.5, 1100.2] }, { ratio0: a.effect.ci[0] });
  close(P.binomCentralP(17, 48, lo.test.nullShare), 0.05, 'central P at the lower limit', 1e-7);
});

// ---- refusals: a reason code, never a throw, never NaN
test('refusals', () => {
  const bad = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.reason, reason); assert.ok(!JSON.stringify(r).includes('NaN')); };
  for (const x of [-1, 2.5, '3', null, undefined, NaN, Infinity]) bad(P.poissonrate({ events: x }), 'bad_counts');
  bad(P.poissonrate(null), 'bad_counts'); bad(P.poissonrate(undefined), 'bad_counts');
  for (const t of [0, -2, NaN, Infinity, '5']) bad(P.poissonrate({ events: 3, time: t }), 'bad_time');
  for (const level of [0, 1, 95, -0.1, '0.95', NaN]) { bad(P.poissonrate({ events: 3 }, { level }), 'bad_level'); bad(P.rateratio({ events: [1, 2], time: [1, 1] }, { level }), 'bad_level'); }
  bad(P.poissonrate({ events: 2e8 }), 'count_too_large_for_exact');
  for (const ev of [[1], [1, 2, 3], [1, -1], [1.5, 2], 'ab', null, [1, NaN]]) bad(P.rateratio({ events: ev, time: [1, 1] }), 'bad_counts');
  bad(P.rateratio(undefined), 'bad_counts');
  for (const tm of [[1], [0, 1], [1, -1], null, [1, Infinity], [1, '1']]) bad(P.rateratio({ events: [1, 2], time: tm }), 'bad_time');
  for (const ratio0 of [0, -1, NaN, Infinity, '1']) bad(P.rateratio({ events: [1, 2], time: [1, 1] }, { ratio0 }), 'bad_null_ratio');
  bad(P.rateratio({ events: [1, 2], time: [1, 1] }, { control: 2 }), 'bad_control');
  bad(P.rateratio({ events: [0, 0], time: [1, 1] }), 'no_events');
  bad(P.rateratio({ events: [2e6, 1], time: [1, 1] }), 'counts_too_large_for_exact');
});
test('every number in an accepted result is a number, never NaN (an open limit or a missing estimate is null)', () => {
  const walk = (v, path) => { if (typeof v === 'number') assert.ok(!Number.isNaN(v), path); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path + '.' + k); };
  walk(P.poissonrate({ events: 0, time: 2 }), 'rate'); walk(P.rateratio({ events: [0, 3], time: [1, 2] }), 'ratio'); walk(P.rateratio({ events: [3, 0], time: [1, 2] }), 'ratio');
});
