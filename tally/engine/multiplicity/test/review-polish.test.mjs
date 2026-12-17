// Review round 1, rows 11 and 12.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partialCorrelation, loadDist } from '../index.mjs';

await loadDist();
const x = [1, 2, 3, 4, 5, 6], y = [2, 1, 4, 3, 6, 5], z = [[3, 1, 4, 1, 5, 9]];

test('row 11: subject ids that are not a string or a finite number are refused as subject_bad', () => {
  for (const bad of [[{}, {}, {}, {}, {}, {}], [1, 2, 3, 4, 5, [6]], [1, 2, 3, 4, 5, NaN], [1, 2, 3, 4, 5, true]]) {
    assert.equal(partialCorrelation({ x, y, subject: bad }).reason, 'subject_bad', JSON.stringify(bad));
  }
  assert.equal(partialCorrelation({ x, y, subject: [1, 2, 3, 'a', 'b', 'c'] }).ok, true);
});

test('row 12: values near 1e200 give the same correlations as the same data at ordinary size', () => {
  const s = 1e200, ref = partialCorrelation({ x, y, z });
  const out = partialCorrelation({ x: x.map((v) => v * s), y: y.map((v) => v * s), z: z.map((c) => c.map((v) => v * s)) });
  assert.equal(out.ok, true, out.reason);
  for (const part of ['partial', 'semipartial']) assert.ok(Math.abs(out[part].r - ref[part].r) < 1e-12, part);
  assert.ok(Math.abs(out.partial.p - ref.partial.p) < 1e-12);
  const tiny = partialCorrelation({ x: x.map((v) => v * 1e-200), y, z });
  assert.ok(Math.abs(tiny.partial.r - ref.partial.r) < 1e-12);
});
