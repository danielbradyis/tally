// Batch 4, step 0 (24 Nov 2026): the existing ISO 13528 algorithm A (robust.mjs) at MAD = 0 and with outliers, before
// batch 4 reuses it. With constants 'exact' its fixed point is Huber's proposal 2 at k = 1.5 (clamped mean, and
// sum psi^2 = (n - 1) / 1.13339^2), so it is also held against MASS::hubers(y, k = 1.5) of the batch 4 references
// (results/test/refs-batch4.json, cases 1.5.mest.*; the stored mu, s are the exact root, not the 30-pass default).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { algorithmA } from '../robust.mjs';

const REF = new Map(JSON.parse(readFileSync(new URL('../../results/test/refs-batch4.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);

for (const id of ['1.5.mest.clean', '1.5.mest.outliers']) test(id + ': algorithm A with exact constants equals MASS::hubers(k = 1.5), the exact root', () => {
  const c = REF.get(id), e = c.expect.hubersK15, a = algorithmA(c.args.y, { constants: 'exact' });
  assert.equal(a.error, undefined); assert.equal(a.converged, true);
  near(a.xRobust, e.mu, 1e-7, 'mu'); near(a.sRobust, e.s, 1e-7, 's');
  // the fixed point itself: x* is the mean of the clamped values and s* is 1.13339 times their SD
  const y = c.args.y, d = 1.5 * a.sRobust, cl = y.map(v => Math.min(a.xRobust + d, Math.max(a.xRobust - d, v))), m = cl.reduce((s, v) => s + v, 0) / y.length;
  near(m, a.xRobust, 1e-10, 'mean of clamped'); near(1.1333926554624869 * Math.sqrt(cl.reduce((s, v) => s + (v - m) ** 2, 0) / (y.length - 1)), a.sRobust, 1e-10, 'scaled SD of clamped');
});

test('with two far outliers the robust mean stays between the median and the mean, near the bulk', () => {
  const c = REF.get('1.5.mest.outliers'), a = algorithmA(c.args.y, { constants: 'exact' });
  assert.ok(a.xRobust > Math.min(c.expect.median, c.expect.mean) && a.xRobust < Math.max(c.expect.median, c.expect.mean));
  assert.ok(Math.abs(a.xRobust - c.expect.median) < Math.abs(a.xRobust - c.expect.mean));
});

test('MAD = 0 (more than half the values tied): refused as scale_zero, never a number', () => {
  const y = REF.get('1.5.mest.tied').args.y;
  assert.deepEqual(algorithmA(y), { error: 'scale_zero' });
  assert.deepEqual(algorithmA(y, { constants: 'exact' }), { error: 'scale_zero' });
  assert.deepEqual(algorithmA([4, 4, 4, 4]), { error: 'scale_zero' });
});
