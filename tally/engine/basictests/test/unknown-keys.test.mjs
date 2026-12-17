// basictests: a sample given as a record takes only values and holders; any other key (a misspelt holders) is refused, so
// the unit check is never silently dropped (register-blocks10 review round 1). Run: node --test engine/basictests/test/unknown-keys.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const T = await load();
const g1 = { values: [1, 2, 3, 4, 5], holders: ['m1', 'm2', 'm3', 'm4', 'm5'] };
const typo = k => ({ values: [2, 3, 5, 4, 1], [k]: ['m1', 'm6', 'm7', 'm8', 'm9'] });

test('a sample record with a key other than values and holders is refused (unknown_field)', () => {
  for (const k of ['holder', 'holdrs', 'Holders', 'units']) {
    for (const r of [T.twoVariances(g1, typo(k)), T.yuen(typo(k), g1), T.oneVariance(typo(k), { sd: 1 }), T.zTest(typo(k), { sigma: 1 })]) {
      assert.equal(r.ok, false, k); assert.equal(r.reason, 'unknown_field', k + ' ' + JSON.stringify(r)); assert.equal(r.field, k);
    }
  }
  assert.equal(T.twoVariances(g1, { values: [2, 3, 5, 4, 1], holders: ['m1', 'm6', 'm7', 'm8', 'm9'] }).reason, 'same_unit_in_both_groups');
  assert.equal(T.twoVariances(g1, { values: [2, 3, 5, 4, 1] }).ok, true);
});
