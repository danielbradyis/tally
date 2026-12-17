// Every combination of the chooser grid ends with a named test or a worded blocking answer, never empty
// (Daniel, 19 November 2026). See test/grid.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { run } from './grid.mjs';
test('the chooser grid: no combination ends empty, and every blocking answer has plain words', () => {
  const r = run(load().C);
  assert.equal(r.empty, 0, JSON.stringify(r.emptyWhy).slice(0, 2000));
  assert.equal(r.test + r.blocked, r.total);
});
