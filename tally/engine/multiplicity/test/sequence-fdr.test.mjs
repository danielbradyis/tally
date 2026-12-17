// S2: 5.7 fixed sequence (hand computation: running maximum) and 5.8 Benjamini-Yekutieli (statsmodels fdr_by),
// two-stage Benjamini-Krieger-Yekutieli (statsmodels fdrcorrection_twostage bky, maxiter 1, alpha 0.05 and 0.1),
// Storey q values with lambda = 0.5 (numpy hand computation, and one worked by hand below).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixedSequence, benjaminiYekutieli, benjaminiKriegerYekutieli, storeyQ, benjaminiHochberg } from '../index.mjs';
import { ref, maxDiff, families, invariantFaults, BAD_INPUTS } from './common.mjs';

const TOL = 1e-12, S = { family: 'screening' }, worst = {};
const note = (k, d) => { worst[k] = Math.max(worst[k] || 0, d); };

for (const c of ref.cases) {
  if (c.kind === 'fixed') test(`${c.id} matches the hand computation`, () => {
    const out = fixedSequence(c.p), d = maxDiff(out.adjusted, c.adjusted); note('fixed', d);
    assert.ok(d <= TOL); assert.deepEqual(out.reject, c.reject05);
  });
  if (c.method === 'fdr_by') test(`${c.id} matches statsmodels`, () => {
    const out = benjaminiYekutieli(c.p, S), d = maxDiff(out.adjusted, c.adjusted); note('BY', d);
    assert.ok(d <= TOL, `max diff ${d}`); assert.deepEqual(out.reject, c.reject05);
  });
  if (c.kind === 'bky') test(`${c.id} matches statsmodels`, () => {
    const out = benjaminiKriegerYekutieli(c.p, { ...S, alpha: c.alpha }), d = maxDiff(out.adjusted, c.adjusted); note('BKY', d);
    assert.ok(d <= TOL, `max diff ${d}`); assert.deepEqual(out.reject, c.reject);
    // statsmodels returns m minus the final rejections as its m0; the m0 the procedure uses is m - r1 (stage 1)
    assert.equal(c.p.length - out.reject.filter(Boolean).length, c.m0); assert.equal(out.m0Estimate, c.p.length - out.stage1Rejections);
  });
  if (c.kind === 'storey') test(`${c.id} matches the numpy computation`, () => {
    const out = storeyQ(c.p, S);
    if (c.pi0 === 0) { assert.equal(out.reason, 'pi0_zero'); return; }
    const d = maxDiff(out.q, c.q); note('Storey', Math.max(d, Math.abs(out.pi0 - c.pi0)));
    assert.ok(d <= TOL); assert.ok(Math.abs(out.pi0 - c.pi0) <= 1e-15);
  });
}

test('Storey q values worked by hand: pi0 = 2 / (6 x 0.5) = 2/3, q = 2/3 x BH', () => {
  const out = storeyQ([0.001, 0.01, 0.03, 0.2, 0.7, 0.9], S);
  assert.ok(Math.abs(out.pi0 - 2 / 3) < 1e-15);
  [0.004, 0.02, 0.04, 0.2, 0.56, 0.6].forEach((w, i) => assert.ok(Math.abs(out.q[i] - w) < 1e-15, `${i}: ${out.q[i]}`));
  assert.deepEqual(out.tuning, { pi0: 'fixed lambda', lambda: 0.5 });
  assert.deepEqual(out.reject, [true, true, true, false, false, false]);
});

test('fixed sequence stops at the first non-rejection; later small p values are not rejected', () => {
  const out = fixedSequence([0.01, 0.03, 0.2, 0.001]);
  assert.deepEqual(out.adjusted, [0.01, 0.03, 0.2, 0.2]);
  assert.deepEqual(out.reject, [true, true, false, false]);
  assert.equal(out.stoppedAt, 2);
  assert.equal(fixedSequence([0.01, 0.02]).stoppedAt, null);
  assert.equal(out.controls, 'family-wise error rate');
});

test('the FDR methods say false discovery rate and refuse a family not marked as screening', () => {
  for (const f of [benjaminiYekutieli, benjaminiKriegerYekutieli, storeyQ]) {
    const out = f([0.01, 0.6, 0.9], S);
    assert.equal(out.controls, 'false discovery rate'); assert.equal(out.readAs, 'leads to confirm');
    assert.equal(f([0.01, 0.6], {}).reason, 'fdr_needs_screening_family');
    assert.equal(f([0.01, 0.6]).reason, 'fdr_needs_screening_family');
  }
});

test('invariants on 400 random families', () => {
  const faults = [];
  for (const p of families(400, 11)) {
    const by = benjaminiYekutieli(p, S).adjusted, bh = benjaminiHochberg(p, S).adjusted;
    faults.push(...invariantFaults(p, by).map((f) => 'BY ' + f));
    p.forEach((v, i) => { if (by[i] < bh[i] - 1e-15) faults.push(`BY ${by[i]} < BH ${bh[i]}`); });
    // BKY and Storey scale BH down by an estimate of m0 / m, so a value may fall below its raw P (by design);
    // they stay in [0, 1] and monotone, and Storey q <= BH
    for (const [name, a] of [['BKY', benjaminiKriegerYekutieli(p, S).adjusted], ['Storey', (storeyQ(p, S).q || [])]]) {
      faults.push(...invariantFaults(p, a).filter((f) => !f.includes('below raw')).map((f) => name + ' ' + f));
    }
    const st = storeyQ(p, S);
    if (st.ok) p.forEach((v, i) => { if (st.q[i] > bh[i] + 1e-15) faults.push(`Storey ${st.q[i]} > BH ${bh[i]}`); });
    // fixed sequence: >= raw, in [0, 1], never decreasing along the sequence
    const fs = fixedSequence(p).adjusted;
    fs.forEach((v, i) => { if (v < p[i] || v > 1 || (i && v < fs[i - 1])) faults.push(`fixed sequence at ${i}`); });
  }
  assert.deepEqual(faults.slice(0, 5), []);
});

test('ties, p = 0 and p = 1', () => {
  for (const f of [benjaminiYekutieli, benjaminiKriegerYekutieli, storeyQ]) {
    const a = f([0.02, 0.02, 0, 1, 0.7], S).adjusted;
    assert.equal(a[0], a[1]); assert.equal(a[2], 0); assert.ok(a[3] <= 1);
  }
  assert.deepEqual(fixedSequence([0, 1, 0]).adjusted, [0, 1, 1]);
});

test('bad input is refused, never thrown', () => {
  for (const f of [fixedSequence, benjaminiYekutieli, benjaminiKriegerYekutieli, storeyQ]) {
    for (const [p, reason] of BAD_INPUTS) {
      let out; assert.doesNotThrow(() => { out = f(p, S); });
      assert.equal(out.ok, false); assert.equal(out.reason, reason);
    }
    for (const alpha of [0, 1, NaN]) assert.equal(f([0.1], { ...S, alpha }).reason, 'bad_alpha');
    for (const o of [null, 3]) assert.doesNotThrow(() => f([0.1], o));
  }
  assert.equal(storeyQ([0.01, 0.2], S).reason, 'pi0_zero');
});

test('largest differences from the references', () => { console.log('S2 max |diff|', JSON.stringify(worst)); });
