// Fix round (24 Nov 2026, review finding 2): a rate ratio with no events in the reference group has no finite estimate
// and no upper limit. No Infinity is returned (JSON turns it into null without saying why): the estimate is null with
// estimateReason, the open limit is null and named in effect.open, a warning is given, and the class is decided from
// the finite limit. A ratio of times so extreme that the conditional null share rounds to 0 or 1 is refused.
// Run: node --test engine/results/test/rateratio-open.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../basic.mjs';

const P = await load();
// all 12 events in one group: the Clopper-Pearson limit of the share is 0.025^(1/12) in closed form, so the ratio limit is q / (1 - q)
const Q12 = Math.pow(0.025, 1 / 12), LOW12 = Q12 / (1 - Q12);   // 2.7786, as R poisson.test(c(12, 0))
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
// every number a result promises survives JSON: null only where the result itself says why
function jsonSafe(r) {
  const j = JSON.parse(JSON.stringify(r)), e = j.effect;
  assert.ok(!JSON.stringify(r).includes('NaN'));
  assert.equal(e.estimate === null, 'estimateReason' in e, 'estimate null only with a reason');
  assert.equal(e.ci[1] === null, e.open === 'upper', 'upper limit null only when named open');
  assert.equal(typeof e.ci[0], 'number', 'lower limit is a number');
  assert.equal(typeof j.test.p, 'number'); assert.equal(typeof j.test.pMinlike, 'number');
  for (const g of j.groups) { assert.equal(typeof g.rate, 'number'); assert.equal(typeof g.events, 'number'); }
  const walk = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' = ' + v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path + '.' + k); };
  walk(r, 'r');   // no Infinity, no NaN anywhere in the object itself
}

test('events [12, 0], time [1, 1]: estimate null with the reason, upper limit open, lower limit 2.779 (R), a warning, and the class from the finite limit (a difference)', () => {
  const r = P.rateratio({ events: [12, 0], time: [1, 1] });
  assert.equal(r.ok, true); assert.equal(r.effect.estimate, null); assert.equal(r.effect.estimateReason, 'no_events_in_reference_group'); assert.equal(r.effect.open, 'upper');
  close(r.effect.ci[0], LOW12, 'lower', 1e-9); assert.equal(r.effect.ci[1], null);
  close(r.test.pMinlike, 0.00048828125, 'R P');   // 2 x 0.5^12
  assert.deepEqual(r.warnings, ['no_events_in_reference_group_ratio_has_no_upper_limit']);
  assert.equal(r.resultClass, 'C0_difference'); jsonSafe(r);
  assert.equal(P.rateratio({ events: [12, 0], time: [1, 1] }, { sesoi: 2 }).resultClass, 'C1'); assert.equal(P.rateratio({ events: [12, 0], time: [1, 1] }, { sesoi: 5 }).resultClass, 'C2');
  // too few events to exclude a ratio of 1: inconclusive, still no upper limit
  const few = P.rateratio({ events: [2, 0], time: [1, 1] }); assert.equal(few.resultClass, 'C0_inconclusive'); assert.equal(few.effect.open, 'upper'); assert.ok(few.effect.ci[0] < 1); jsonSafe(few);
});
test('the mirror, events [0, 12]: ratio 0, lower limit 0 named open, upper limit 1 / 2.779, a difference; and the control option turns each case into the other', () => {
  const r = P.rateratio({ events: [0, 12], time: [1, 1] });
  assert.equal(r.effect.estimate, 0); assert.equal(r.effect.ci[0], 0); assert.equal(r.effect.open, 'lower'); close(r.effect.ci[1], 1 / LOW12, 'upper', 1e-9);
  assert.deepEqual(r.warnings, ['no_events_in_first_group_ratio_has_no_lower_limit_above_0']); assert.equal(r.resultClass, 'C0_difference'); assert.equal('estimateReason' in r.effect, false); jsonSafe(r);
  const a = P.rateratio({ events: [0, 12], time: [1, 1] }, { control: 0 });   // group 2 over group 1: 12 / 0
  assert.equal(a.effect.estimate, null); assert.equal(a.effect.open, 'upper'); assert.equal(a.effect.ci[1], null); close(a.effect.ci[0], LOW12, 'lower', 1e-9); assert.deepEqual(a.effect.of, [1, 0]); jsonSafe(a);
  const b = P.rateratio({ events: [12, 0], time: [1, 1] }, { control: 0 });   // 0 / 12
  assert.equal(b.effect.estimate, 0); assert.equal(b.effect.open, 'lower'); assert.equal(b.effect.ci[0], 0); jsonSafe(b);
});
test('an ordinary ratio has no open side and no warning', () => {
  const r = P.rateratio({ events: [17, 31], time: [1250.5, 1100.2] });
  assert.equal('open' in r.effect, false); assert.equal('estimateReason' in r.effect, false); assert.deepEqual(r.warnings, []); jsonSafe(r);
});
test('times so far apart that the conditional null share rounds to 0 or 1, or their ratio overflows: refused with a reason', () => {
  for (const time of [[1e-200, 1e200], [1e200, 1e-200], [1e-160, 1e160], [1e160, 1e-160]]) {
    const r = P.rateratio({ events: [3, 4], time });
    assert.equal(r.ok, false, String(time)); assert.equal(r.reason, 'times_too_far_apart'); assert.ok(!/NaN|Infinity/.test(JSON.stringify(r)));
  }
  assert.equal(P.rateratio({ events: [3, 4], time: [1e-10, 1] }, { ratio0: 5e-324 }).reason, 'times_too_far_apart');
  assert.equal(P.rateratio({ events: [3, 4], time: [1e-6, 1e6] }).ok, true);
});
