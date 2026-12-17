// Job stats-jobs-2 (3 Dec 2026): a number always above zero, held against a fixed value, is compared on the log scale
// (test-chooser row 22, logonesample), as groups are (Statistics policy 9.2). Before this job the fixed-value route
// (observed.js) never read the scale answers, so Tally never picked logonesample by itself (walk33 reached it only by
// switching). Reference: engine/results/test/refs-basic.json "logonesample" (SciPy 1.18.1, data.onelog against 2).
// Run from tally/: node --test tools/session-tester/test/log-fixed.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const here = import.meta.dirname, { C, O } = load();
const W = { subjects: 'plants', subject: 'plant', holder: 'pot', holders: 'pots', measure: 'height' };
const no = { grouped: false }, held = { grouped: true, H: 6, per: 4 };
const ch = (obs, scale) => C.choose({ differs: 'no', words: W, obs, kind: obs.kind, scale });

test('log scale: a number held against a value above zero picks the one-sample t test on log values (row 22)', () => {
  const c = ch({ route: 'fixed', kind: 'number', fixed: 2, holders: no }, 'log');
  assert.equal(c.id, 'logonesample'); assert.equal(c.label, 'row 22');
  assert.match(c.why, /^Height is always above zero/);
});
test('without the log answer nothing changes: row 21, and scores or counts stay ranked', () => {
  for (const scale of ['raw', 'ns', undefined]) assert.equal(ch({ route: 'fixed', kind: 'number', fixed: 2, holders: no }, scale).id, 'onesample', String(scale));
  assert.equal(ch({ route: 'fixed', kind: 'score', fixed: 2, holders: no }, 'log').id, 'wilcoxon1');
  assert.equal(ch({ route: 'fixed', kind: 'count', fixed: 2, holders: no }, 'log').id, 'wilcoxon1');
});
test('a value at or below zero cannot go on the log scale: row 21 with a caution', () => {
  const c = ch({ route: 'fixed', kind: 'number', fixed: 0, holders: no }, 'log');
  assert.equal(c.id, 'onesample'); assert.ok(c.cautions.some(t => /needs the fixed value to be above zero/.test(t)));
});
test('holders keep one mean per holder on the raw scale (one geometric mean per holder is not built)', () => {
  const c = ch({ route: 'fixed', kind: 'number', fixed: 2, holders: held }, 'log');
  assert.equal(c.label, 'C38, then row 21'); assert.ok(c.cautions.some(t => /no log version of this comparison for pots/.test(t)), 'the log scale is skipped without saying so');
});
test('the analysis against SciPy (refs-basic.json logonesample)', () => {
  const R = JSON.parse(readFileSync(resolve(here, '../../../engine/results/test/refs-basic.json'), 'utf8')), ref = R.logonesample, x = R.data.onelog;
  const c = ch({ route: 'fixed', kind: 'number', fixed: ref.value, holders: no }, 'log');
  const r = O.run({ columns: ['id', 'value'], rows: x.map((v, i) => ['P' + (i + 1), v]) }, c);
  assert.ok(r.ok, r.message);
  const get = k => r.lines.find(l => l[0] === k)[1], close = (a, b, w) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${w}: Tally ${a}, SciPy ${b}`);
  close(get('ratio to the fixed value (geometric mean / value)'), ref.ratio, 'ratio'); close(get('p'), ref.p, 'p');
  get('95% interval (ratio)').forEach((v, i) => close(v, ref.ci[i], 'ci ' + i));
});
test('no power statement for the log comparison (the simulation is on the raw scale)', () => {
  const c = ch({ route: 'fixed', kind: 'number', fixed: 2, holders: no }, 'log');
  const p = O.plan({ spec: { route: 'fixed', kind: 'number', n: 7, fixed: 2, delta: 0.5, sd: 0.8, seed: 1 }, choice: c, illustrative: false });
  assert.equal(p.ok, false); assert.match(p.why, /log scale/);
});
