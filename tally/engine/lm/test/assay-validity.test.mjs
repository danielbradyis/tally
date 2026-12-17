// Fix round (24 Nov 2026, review finding 1): an assay whose slope cannot be told from 0 (Fieller's g >= 1) is never
// reported valid; a slope that is exactly 0 (to rounding) is refused, so no potency number is shown.
// Run: node --test engine/lm/test/assay-validity.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../boost-dist.mjs';
import { createLm } from '../lm.mjs';
import { createAssay } from '../assay.mjs';
import { load } from '../../results/index.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const assay = createAssay({ lm: createLm({ la, dist }), dist }), A = await load();
const REF = new Map(JSON.parse(readFileSync(here('../../results/test/refs-batch3.json'), 'utf8')).cases.map(c => [c.id, c]));
const prep = [...Array(6).fill('S'), ...Array(6).fill('T')], dose = [1, 1, 2, 2, 3, 3, 1, 1, 2, 2, 3, 3];
const FLAT = { prep, dose, response: [5.0, 5.3, 5.2, 4.9, 5.1, 4.95, 6.0, 6.2, 7.1, 6.9, 8.0, 8.2] };   // the standard does not respond to dose
const ZERO = { prep, dose, response: [5, 5.2, 5.2, 5, 5.1, 5.1, 6.0, 6.2, 7.0, 7.2, 8.0, 8.2] };          // standard flat at 5.1 and the test line 5.1 + dose: the fitted standard slope is 0

test('slope ratio, flat standard (g about 20): never valid; validity.slope failed with the reason; no limits', () => {
  const r = assay.slopeRatio(FLAT.prep, FLAT.dose, FLAT.response, { standard: 'S' });
  assert.equal(r.status, 'ok'); assert.ok(r.fieller.g >= 1, 'g ' + r.fieller.g);
  assert.equal(r.valid, false); assert.equal(r.validity.slope, 'failed'); assert.equal(r.validityReason, 'slope_not_distinguishable_from_zero'); assert.equal(r.limits, null);
  const f = A.sloperatio(FLAT, { standard: 'S' });
  assert.equal(f.ok, true); assert.equal(f.valid, false); assert.equal(f.validity.slope, 'failed'); assert.equal(f.effect.ci, null);
});
test('slope ratio, standard slope exactly 0: refused, no potency number', () => {
  const r = assay.slopeRatio(ZERO.prep, ZERO.dose, ZERO.response, { standard: 'S' });
  assert.equal(r.status, 'failed'); assert.equal(r.reason, 'slopeIsZero'); assert.ok(!('potency' in r));
  const f = A.sloperatio(ZERO, { standard: 'S' });
  assert.equal(f.ok, false); assert.equal(f.reason, 'slope_is_zero'); assert.ok(!('effect' in f)); assert.ok(!JSON.stringify(f).includes('NaN'));
});
test('parallel line, the same guard: g >= 1 is never valid; a common slope of exactly 0 is refused', () => {
  const flat = { prep, dose, response: [5, 7, 6.5, 4.8, 5.2, 7.1, 6, 4.5, 7.3, 5.1, 5.6, 6.9] };
  const r = assay.parallelLine(flat.prep, flat.dose, flat.response, { standard: 'S' });
  assert.equal(r.status, 'ok'); assert.ok(r.fieller.g >= 1); assert.equal(r.valid, false); assert.equal(r.validity.slope, 'failed'); assert.equal(r.validityReason, 'slope_not_distinguishable_from_zero');
  // doses 1, 2, 4 (even steps in log dose), the same mean at the lowest and highest dose of each preparation: common slope 0
  const zero = { prep, dose: dose.map(d => (d === 3 ? 4 : d)), response: [5, 5.2, 6, 6.4, 5.2, 5, 7, 7.4, 8, 8.2, 7.4, 7] };
  const z = assay.parallelLine(zero.prep, zero.dose, zero.response, { standard: 'S' });
  assert.equal(z.status, 'failed'); assert.equal(z.reason, 'slopeIsZero'); assert.ok(!('potency' in z));
  assert.equal(A.parallelline(zero, { standard: 'S' }).reason, 'slope_is_zero');
});
test('a normal assay is still valid and carries no slope failure', () => {
  for (const [id, fn] of [['10.16.parallel.1', 'parallelLine'], ['10.16.slopeRatio.1', 'slopeRatio']]) {
    const a = REF.get(id).args, r = assay[fn](a.prep, a.dose, a.response, { standard: 'S' });
    assert.equal(r.valid, true); assert.equal(r.validity.slope, undefined); assert.equal(r.validityReason, undefined); assert.ok(r.fieller.g < 1); assert.ok(r.limits.every(Number.isFinite));
  }
});
