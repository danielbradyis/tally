// Step 0 of job hedges-allelic (26 November 2026): tests of the existing code that clusterg.mjs and
// allelicrich.mjs build on, before any new code. References: docs/jobs/hedges-allelic/refs-existing.json,
// made by make_refs_existing.py (exact fractions and SciPy 1.18.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hurlbert } from '../diversity.mjs';
import { lgamma } from '../../glm/glm.mjs';
import { load } from '../basic.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/hedges-allelic/refs-existing.json', import.meta.url), 'utf8'));
const rel = (got, want) => (want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want));

test('diversity.hurlbert: expected classes in a subsample match exact fractions (19 values)', () => {
  assert.equal(refs.hurlbert.length, 19);
  for (const c of refs.hurlbert) assert.ok(rel(hurlbert(c.counts, c.n).richness, c.richness) <= 1e-12, `${JSON.stringify(c.counts)} n=${c.n}: got ${hurlbert(c.counts, c.n).richness}, want ${c.richness}`);
});

test('diversity.hurlbert: the whole sample gives the observed count, one draw gives 1', () => {
  assert.equal(hurlbert([10, 6, 3, 1], 20).richness, 4);
  assert.ok(Math.abs(hurlbert([10, 6, 3, 1], 1).richness - 1) < 1e-14);
});

test('glm.lgamma matches SciPy gammaln at whole and fractional arguments (10 values)', () => {
  assert.equal(refs.lgamma.length, 10);
  for (const c of refs.lgamma) assert.ok(Math.abs(lgamma(c.x) - c.value) <= 1e-10 * Math.max(1, Math.abs(c.value)), `lgamma(${c.x}): got ${lgamma(c.x)}, want ${c.value}`);
});

test('basic.student: Hedges g of two independent groups matches J(df) d from SciPy', async () => {
  const B = await load(), s = refs.student;
  const r = B.student([{ name: 'a', values: s.a }, { name: 'b', values: s.b }]);
  let found = null;
  JSON.stringify(r, (k, v) => { if (v && typeof v === 'object' && v.kind === 'hedges_g') found = v; return v; });
  assert.ok(found, 'student returns a hedges_g effect');
  // student reports group 2 minus group 1 (basic.mjs, 'of: [1, 0]'); the reference is a minus b
  assert.ok(rel(found.estimate, -s.g) <= 1e-10, `g: got ${found.estimate}, want ${-s.g}`);
});
