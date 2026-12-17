import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentsOf, parseTap } from './test-all.mjs';

test('segmentsOf splits on && only', () => {
  assert.deepEqual(segmentsOf('node --test a.mjs && node --test b.mjs c.mjs && node x.mjs'), ['node --test a.mjs', 'node --test b.mjs c.mjs', 'node x.mjs']);
  assert.deepEqual(segmentsOf(''), []);
});

test('parseTap reads the totals and the failed names', () => {
  const out = 'ok 1 - a\nnot ok 2 - the old window\n  not ok 3 - nested one\n# tests 3\n# pass 1\n# fail 2\n';
  assert.deepEqual(parseTap(out), { tests: 3, pass: 1, fail: 2, failed: ['the old window', 'nested one'] });
  assert.equal(parseTap('no summary here').tests, null);
});
