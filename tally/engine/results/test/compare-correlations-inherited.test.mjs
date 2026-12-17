// Job group-doors-units, step 4 (26 Nov 2026). Polish item left by the review of polish-psych (JOB-LOG, 26 Nov: "inherited-
// prototype marker (JSON cannot trigger)"): compare_correlations (8.34) knows the no-shared-variable case by the fields
// r34, r14, r24 or m. The front door checks the input's own keys (index.mjs, compareCorrelations); the file reads a field by
// its value, so a field that an object inherits is read too. Input read from JSON never has inherited fields. This test
// pins what happens for an object made in code: the answer is the one for all the fields that are read, exactly as when
// they are the object's own; it is never the overlapping test on part of the fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
test('compare_correlations: marker fields that an object inherits are read as given: the same result as own fields', async () => {
  const own = { r12: 0.5, r13: 0.3, r23: 0.4, n: 60 }, markers = { r34: 0.45, r14: 0.2, r24: 0.25 };
  const inherited = await A.compare_correlations(Object.assign(Object.create(markers), own), {}), all = await A.compare_correlations({ ...own, ...markers }, {});
  assert.equal(all.ok, true, all.reason); assert.equal(all.kind, 'dependent_nonoverlapping');
  assert.deepEqual(inherited, all);
  assert.equal((await A.compare_correlations(own, {})).kind, 'dependent_overlapping');
});
