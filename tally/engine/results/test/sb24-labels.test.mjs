// Row 10.7 labelling points (STATS-DECISIONS 10 Dec 2026, batch 24): written before the fix (job g10-s1, 14 Dec 2026).
// A biphasic or bell fit to one-phase data is refused as not identifiable, not as budget_exhausted; a weakly_identified warning
// when the fraction is near 0 or 1, a log-scale SE is large, or a Hill slope sits at its cap. Labels only: no number changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';
const A = await load();
const lcg = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const gauss = r => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const doses = [1e-9, 3e-9, 1e-8, 3e-8, 1e-7, 3e-7, 1e-6, 3e-6, 1e-5, 3e-5, 1e-4];
const make = (seed, f, sd = 3, reps = 2, par = {}) => {
  const r = lcg(seed), P = Object.assign({ b: 5, t: 95, l1: -7.5, n1: 1, l2: -5, n2: 1 }, par), x = [], y = [];
  for (const c of doses) for (let k = 0; k < reps; k++) { const X = Math.log10(c);
    x.push(c); y.push(P.b + (P.t - P.b) * (f / (1 + 10 ** ((P.l1 - X) * P.n1)) + (1 - f) / (1 + 10 ** ((P.l2 - X) * P.n2))) + sd * gauss(r)); }
  return { x, y };
};
test('one-phase data: biphasic and bell fits are refused as not_identifiable or, when a fit does finish, labelled weakly_identified; never budget_exhausted', () => {
  for (const seed of [7, 8, 9]) {
    const d = make(seed, 1, 3, 2, { l1: -6.5 });
    for (const id of ['dose_biphasic', 'dose_bell']) {
      const r = A[id](d, {});
      assert.notEqual(r.reason, 'budget_exhausted', `${id} seed ${seed}`);
      if (r.ok) assert.ok(r.warnings.includes('weakly_identified'), `${id} seed ${seed}: ${JSON.stringify(r.warnings)}`);
      else assert.equal(r.reason, 'not_identifiable', `${id} seed ${seed}: ${r.reason}`);
    }
  }
  for (const seed of [7, 8]) for (const id of ['dose_biphasic', 'dose_bell']) assert.equal(A[id](make(seed, 1, 3, 2, { l1: -6.5 }), {}).reason, 'not_identifiable', `${id} ${seed}`);
});
test('a step too sharp for any start (two real phases) keeps its own refusal: one phase does not explain it', () => {
  const r = A.dose_biphasic(make(31, 0.5, 0.3, 3, { n1: 80, n2: 80, l1: -7.25, l2: -5.25 }), {});
  assert.equal(r.ok, false);
  assert.notEqual(r.reason, 'not_identifiable');
});
test('genuinely two-phase data still fits and carries no weakly_identified warning', () => {
  const d = make(21, 0.5, 1, 3), r = A.dose_biphasic(d, {});
  assert.equal(r.ok, true, r.reason);
  assert.ok(!r.warnings.includes('weakly_identified'), JSON.stringify(r.warnings));
});
test('a fraction near 1, a fraction or Hill slope with a large SE, gives weakly_identified', () => {
  const near1 = A.dose_biphasic(make(51, 0.97, 0.3, 3, { l1: -7.5, l2: -5.5 }), {});
  assert.equal(near1.ok, true, near1.reason);
  assert.ok(near1.warnings.includes('weakly_identified'), JSON.stringify(near1.warnings));
  const wide = A.dose_biphasic(make(52, 0.98, 0.2, 3, { l1: -7.5, l2: -5.5, n2: 1.5 }), {});
  assert.equal(wide.ok, true, wide.reason);
  assert.ok(wide.warnings.includes('weakly_identified'), 'fraction SE ' + wide.parameters[2].se);
  const bellFlat = A.dose_bell(make(9, 1, 3, 2, { l1: -6.5 }), {});
  assert.equal(bellFlat.ok, true, bellFlat.reason);
  assert.ok(bellFlat.warnings.includes('weakly_identified'), 'Hill SE above its estimate');
});
