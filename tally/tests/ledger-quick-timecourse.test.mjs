// MIT License, Copyright (c) 2026 Daniel Brady.
// The quick time-course result never silently drops a drawn group from a per-timepoint test (Stop 4, 16 Dec 2026):
// A (n = 4), B (n = 4), C (n = 1) on 3 days -> Welch's t-test of A and B, with C named as excluded. Run from tally/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const ctx = vm.createContext({ console, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, RegExp, Error,
  TALLY_T: { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)) }, UI: { el: () => ({}) }, TallyIcons: {} });
ctx.globalThis = ctx; ctx.window = ctx;
for (const f of ['stats.js', 'quick.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });

test('three groups, one with a single animal: the test is of the two testable groups and the third is named', () => {
  const g = ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'C'];
  const d = (k) => g.map((x, i) => String(10 + k + (x === 'B' ? 5 : 0) + (i % 4) * 0.3));
  const t = { rows: 9, cols: [{ name: 'Group', cells: g }, { name: 'Day 1', cells: d(1) }, { name: 'Day 2', cells: d(2) }, { name: 'Day 3', cells: d(3) }], meta: { cols: [{}, {}, {}, {}] } };
  const an = ctx.TallyTimeCourseView.analyse(t, { cols: [1, 2, 3], group: 0 });
  assert.equal(an.series.length, 3, 'C stays drawn');
  for (const pt of an.perTime) {
    assert.equal(pt.method, 'welch');
    assert.deepEqual([...pt.tested], ['A', 'B']);
    assert.deepEqual(JSON.parse(JSON.stringify(pt.excluded.map(e => [e.name, e.n]))), [['C', 1]]);
    assert.ok(Number.isFinite(pt.pAdj));
  }
});
