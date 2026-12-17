// Job engine-fix-4: the welchanova refusal has the same fields as every other refusal of the results module (ok, analysis, reason, counts; no `test`:
// brownforsythe.test.mjs asserts "no test numbers" on a refusal). A guard so the two cannot drift apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
const c1 = { values: [0.1, 0.1, 0.1] };

test('results.mjs: the welchanova no-spread refusal carries the fields of the welch and bartlett refusals', () => {
  const w = A.welchanova([c1, { values: [1, 2, 3] }, { values: [2, 4, 5] }]);
  const keys = r => Object.keys(r).filter(k => k !== 'analysis').sort().join();
  assert.equal(w.ok, false); assert.equal(w.reason, 'a_group_has_no_spread');
  assert.equal(keys(w), keys(A.bartlett([c1, { values: [1, 2, 3] }])));
  assert.equal(keys(w), keys(A.welch([c1, { values: [0.3, 0.3, 0.3] }])));
  assert.ok(!('test' in w) && w.counts);
});
