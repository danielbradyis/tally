// TA-E-9: index.mjs load() never rejects. Bytes that are not WebAssembly make every part's loader throw; load() still resolves,
// lists every id in `unavailable`, and each id (and alias) returns the internal_error refusal instead of throwing. A load with a
// part unavailable is not cached: the next load() with good bytes (from disk) gives every id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, META, ALIASES } from '../index.mjs';

test('failed part loaders give internal_error refusals, and the next load() tries again', async () => {
  const bad = new Uint8Array([0, 1, 2, 3]);
  const B = await load({ linalgBytes: bad, distBytes: bad });
  assert.deepEqual([...B.unavailable].sort(), Object.keys(META).sort());
  for (const id of [...Object.keys(META), ...Object.keys(ALIASES)]) {
    const r = B[id]([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [4, 5, 6] }]);
    assert.equal(r.ok, false, id); assert.equal(r.reason, 'internal_error', id); assert.equal(r.analysis, ALIASES[id] || id, id);
    assert.match(r.detail, /^load_failed: /, id);
  }
  const A = await load();
  assert.notStrictEqual(A, B);
  assert.deepEqual(A.unavailable, []);
  assert.equal(A.welch([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [4, 5, 7] }]).ok, true);
  assert.strictEqual(await load(), A);
});
