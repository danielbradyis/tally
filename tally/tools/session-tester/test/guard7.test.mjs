// Guard 7 (19 November 2026): one value per subject under each condition (no summary). A blank is missing, never 0:
// the subject is left out of the within-subject analysis and counted; any other text stops it, naming the value.
// Paths: crossover3 (and its Greenhouse-Geisser epsilon), Friedman, paired t, Wilcoxon. Run from tally/:
//   node --test tools/session-tester/test/guard7.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
const { A } = load();
const line = (r, start) => (r.lines.find(l => l[0].startsWith(start)) || [])[1];
const LEFT = 'individuals left out for want of a value';
const ords = ['A, B, C', 'B, C, A', 'C, A, B', 'A, C, B', 'B, A, C', 'C, B, A'];
const rows = Array.from({ length: 12 }, (_, i) => [ords[i % 6], 5 + i % 3 + (i * 7 % 5) / 3, 6 + (i * 3 % 4), 7 + i % 2 + (i * 5 % 3) / 2]);
const three = r => ({ columns: ['order', 'A', 'B', 'C'], rows: r });
const two = r => ({ columns: ['A', 'B'], rows: r.map(q => [q[1], q[2]]) });
const withBlank = () => { const r = rows.map(q => q.slice()); r[5][1] = ''; return r; };
const withText = () => { const r = rows.map(q => q.slice()); r[3][1] = 'n/a'; return r; };

for (const [id, data, sides, keys] of [
  ['crossover3', three, ['A', 'B', 'C'], ['F for condition', 'Greenhouse-Geisser epsilon', 'p', 'mean by condition']],
  ['friedman', three, ['A', 'B', 'C'], ['chi-square', 'p', 'median by condition']],
  ['pairedt', two, ['A', 'B'], ['mean difference', 'p']],
  ['wilcoxon', two, ['A', 'B'], ['p']],
]) {
  test(`${id}: a blank leaves that one out and is counted, never read as 0`, () => {
    const r = A.run(data(withBlank()), sides, { id, name: id }), ref = A.run(data(rows.filter((_, i) => i !== 5)), sides, { id, name: id });
    assert.ok(r.ok, r.message); assert.ok(ref.ok, ref.message);
    assert.equal(line(r, LEFT), 1);
    for (const k of keys) assert.deepEqual(line(r, k), line(ref, k), k);
  });
  test(`${id}: text that is not a number stops the analysis, naming it`, () => {
    const r = A.run(data(withText()), sides, { id, name: id });
    assert.equal(r.ok, false); assert.match(r.message, /"n\/a" is not a number/);
  });
}
