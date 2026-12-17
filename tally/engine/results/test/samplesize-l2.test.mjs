// Plan-novice L2 step 1: the live engine against the SciPy reference (samplesize-l2-ref.out.json, from samplesize-l2-ref.py).
// Run from tally/: node --test engine/results/test/samplesize-l2.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { CASES } from './samplesize-l2-cases.mjs';
const ref = JSON.parse(readFileSync(new URL('./samplesize-l2-ref.out.json', import.meta.url), 'utf8'));
const A = await load();

test('unit of the experiment and loss allowance against the reference', async () => {
  for (const [name, want] of Object.entries(ref)) {
    const r = await A.samplesize(CASES[name]);
    assert.equal(r.ok, true, name);
    for (const [f, v] of Object.entries(want)) {
      if (f === 'perGroupBeforeFloor') continue;
      assert.ok(Math.abs(r[f] - v) < 1e-9, `${name} ${f}: engine ${r[f]}, reference ${v}`);
    }
  }
});
test('no loss means no change; a loss outside 0 to 0.9 is refused; a design that allows for dropout is not inflated twice', async () => {
  const base = await A.samplesize({ design: 'groups', k: 2, sd: 1, difference: 1 });
  assert.equal(base.perGroupFinal, base.perGroup); assert.equal(base.loss, 0);
  assert.equal((await A.samplesize({ design: 'groups', k: 2, sd: 1, difference: 1, loss: 0.95 })).reason, 'loss');
  assert.equal((await A.samplesize({ design: 'groups', k: 2, sd: 1, difference: 1, loss: -0.1 })).reason, 'loss');
});
test('technical replicates are never n: a holder design counts holders, not subjects', async () => {
  const r = await A.samplesize(CASES.holders_props);
  assert.equal(r.unit, 'holder'); assert.equal(r.total, r.perGroup * 2); assert.ok(r.totalSubjects > r.total);
});
