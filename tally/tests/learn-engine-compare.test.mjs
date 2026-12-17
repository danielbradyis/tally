// Job learn-engine step 1 (1 Dec 2026): the statistics of every Learn lesson, from the old page engine (stats.js) and from the
// main engine, on the lesson's starting dots and on moved dots. The only differences allowed are those with a cause in
// docs/jobs/learn-engine/MAP.md, "Differences": the label of the Mann-Whitney method, and the Mann-Whitney p of two groups of
// 18 weighings with values shared between the groups (the engine's exact p, checked against SciPy in
// engine/results/test/results.test.mjs; the old engine used the normal approximation).
// Run from tally/: node --test tests/learn-engine-compare.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { everything } from './learn-engine-compare.mjs';

const rows = everything();
const KNOWN = [/^\.mw\.how$/, /^\.mw\.p$/];
for (const lesson of [...new Set(rows.map(r => r.lesson))]) {
  test(`Learn lesson ${lesson}: main engine and old engine agree on the lesson's numbers`, () => {
    for (const r of rows.filter(x => x.lesson === lesson)) {
      for (const d of r.diffs) {
        const ok = KNOWN.some(k => k.test(d.path)) && (d.path !== '.mw.p' || (r.lesson === 'independence' && r.label === 'every weighing'));
        assert.ok(ok, `${r.lesson} ${r.kind} ${r.label} ${d.path}: engine ${d.engine}, old ${d.old}`);
      }
    }
  });
}
