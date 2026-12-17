// Plan-novice L2 step 2 (M1): the live engine's paper forms against the SciPy reference (papers-ref.out.json).
// Run from tally/: node --test engine/planning/test/papers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../results/index.mjs';
import { CASES } from './papers-cases.mjs';
const ref = JSON.parse(readFileSync(new URL('./papers-ref.out.json', import.meta.url), 'utf8'));
const A = await load();
test('every paper form agrees with the reference to 1e-9 (relative)', async () => {
  for (const [name, want] of Object.entries(ref)) {
    const r = await A.planpaper(CASES[name]);
    assert.equal(r.ok, true, name);
    const got = { ...r, sdUpper: r.browne && r.browne.upper };
    for (const [f, v] of Object.entries(want)) assert.ok(Math.abs(got[f] - v) <= 1e-9 * Math.max(1, Math.abs(v)), `${name} ${f}: engine ${got[f]}, reference ${v}`);
  }
});
test('warnings and refusals', async () => {
  const w = async n => (await A.planpaper(CASES[n]));
  assert.deepEqual((await w('pooled_2x')).warnings, ['sds_differ_size_with_larger', 'log_scale_may_suit']);
  assert.deepEqual((await w('pooled_equal')).warnings, []);
  assert.ok((await w('paired_r_unknown')).warnings.includes('higher_r_needs_fewer'));
  const wc = await w('wells_no_unit_n'); assert.equal(wc.askUnitN, true); assert.ok(wc.warnings.includes('paper_n_counted_wells')); assert.equal(wc.browne, undefined);
  assert.ok((await w('wells_counted')).warnings.includes('paper_n_counted_wells'));
  for (const n of ['asym_ci', 'log_ci']) { const r = await w(n); assert.equal(r.ok, false); assert.equal(r.reason, 'interval_not_symmetric'); assert.equal(r.route, 'log_ratio'); }
  assert.equal((await A.planpaper({ form: 'pct', percent: 120 })).ok, false);
  assert.equal((await A.planpaper({ form: 'nonsense' })).ok, false);
  assert.equal((await A.planpaper(null)).ok, false);
});
