// Fix round (24 Nov 2026, review finding 3): an area over a shorter time is not comparable with an area over the
// whole time. The comparison (plain and incremental) uses only the subjects whose first and last reading are at the
// common span: the first-and-last time pair most subjects share (a tie goes to the longer span). The others keep
// their area in the table, are listed and counted as left out with the reason, and never enter a group mean or a test.
// Run: node --test engine/results/test/auc-span.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../auc.mjs';

const U = await load();
const O = { response: 'y', time: 't', subject: 's', group: 'g' };
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
function build(groups, times, value, stop = () => Infinity) {
  const d = { s: [], g: [], t: [], y: [] };
  for (const [g, n] of Object.entries(groups)) for (let i = 1; i <= n; i++) for (const t of times) { if (t > stop(g, i)) continue; d.s.push(g + i); d.g.push(g); d.t.push(t); d.y.push(value(g, i, t)); }
  return d;
}
const TIMES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], about10 = (g, i, t) => 10 + 0.05 * Math.sin(3 * i + t + (g === 'y' ? 1 : 0));

test('the reviewer\'s input: 4 + 4 subjects, value about 10, every subject of group y stops at t = 5: no test, with the reason; nothing called a difference', () => {
  const r = U.auc(build({ x: 4, y: 4 }, TIMES, about10, g => (g === 'y' ? 5 : 10)), O);
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.effect, null); assert.equal(r.resultClass, undefined);
  assert.equal(r.comparisonReason, 'fewer_than_2_units_with_the_common_time_span'); assert.equal(r.comparison.auc.ok, false); assert.equal(r.comparison.incremental.ok, false);
  assert.deepEqual(r.counts.commonSpan, [0, 10]); assert.deepEqual(r.counts.byGroup, [4, 0]); assert.equal(r.counts.shorterSpan, 4);
  assert.deepEqual(r.counts.leftOut.map(x => [x.subject, x.reason]), ['y1', 'y2', 'y3', 'y4'].map(s => [s, 'time_span_differs_from_common_span']));
  assert.ok(r.warnings.includes('subjects_left_out_time_span_differs')); assert.ok(r.notes.includes('compared_on_the_time_span_most_subjects_share_a_tie_goes_to_the_longer'));
  // the areas themselves stay in the table, with their span, marked as not compared
  const y1 = r.subjects.find(s => s.subject === 'y1'); close(y1.auc, 50, 'area over 0 to 5', 0.01); assert.equal(y1.lastTime, 5); assert.equal(y1.compared, false); assert.equal(y1.incremental, null);
  assert.equal(r.groups[1].auc.n, 0); assert.equal(r.groups[1].auc.mean, null); assert.ok(!JSON.stringify(r).includes('NaN'));
});
test('one subject of six stops early: left out, counted, n = 5; the test is the one on the other 11', () => {
  const full = build({ x: 6, y: 6 }, TIMES, (g, i, t) => about10(g, i, t) + (g === 'y' ? 0.4 : 0) + 0.1 * i), short = build({ x: 6, y: 6 }, TIMES, (g, i, t) => about10(g, i, t) + (g === 'y' ? 0.4 : 0) + 0.1 * i, (g, i) => (g === 'y' && i === 3 ? 6 : 10));
  const r = U.auc(short, O);
  assert.equal(r.ok, true); assert.deepEqual(r.counts.byGroup, [6, 5]); assert.deepEqual(r.groups.map(g => g.auc.n), [6, 5]); assert.deepEqual(r.groups.map(g => g.incremental.n), [6, 5]);
  assert.deepEqual(r.counts.leftOut, [{ subject: 'y3', group: 'y', points: 7, reason: 'time_span_differs_from_common_span' }]); assert.equal(r.counts.shorterSpan, 1);
  // the same test as on the data without that subject at all
  const without = { s: [], g: [], t: [], y: [] }; full.s.forEach((s, i) => { if (s !== 'y3') for (const k of Object.keys(without)) without[k].push(full[k][i]); });
  const w = U.auc(without, O);
  close(r.test.value, w.test.value, 't', 1e-12); close(r.test.df, w.test.df, 'df', 1e-12); close(r.test.p, w.test.p, 'p', 1e-12); close(r.groups[1].auc.mean, w.groups[1].auc.mean, 'mean', 1e-12);
  assert.equal(r.subjects.find(s => s.subject === 'y3').compared, false); assert.equal(r.subjects.find(s => s.subject === 'y2').compared, true);
});
test('a late first reading is treated the same way (left out of both comparisons); a missing MIDDLE reading keeps the span and stays in', () => {
  const d = build({ x: 5, y: 5 }, TIMES, (g, i, t) => about10(g, i, t) + 0.1 * i);
  const late = { ...d, y: d.y.map((v, i) => (d.s[i] === 'x2' && d.t[i] === 0 ? null : d.s[i] === 'y4' && d.t[i] === 5 ? null : v)) }, r = U.auc(late, O);
  assert.deepEqual(r.counts.byGroup, [4, 5]); assert.deepEqual(r.counts.leftOut.map(x => x.subject), ['x2']);
  assert.equal(r.subjects.find(s => s.subject === 'y4').compared, true); assert.equal(r.counts.fewerPointsThanFullest, 2);
  assert.equal(r.subjects.find(s => s.subject === 'x2').incrementalReason, 'first_reading_missing');
});
test('holders: a cage is the mean of its larvae that have the common span; a larva with a shorter span does not enter the cage mean', () => {
  const d = build({ a: 6, b: 6 }, [0, 2, 4, 6], (g, i, t) => 2 + (g === 'b' ? 0.9 : 0.5) * t + 0.2 * Math.sin(i * 1.7 + t), (g, i) => (g === 'a' && i === 1 ? 4 : 6));
  d.cage = d.s.map(s => s[0] + Math.ceil(Number(s.slice(1)) / 2));   // 3 cages a group, 2 larvae each
  const r = U.auc(d, { ...O, holder: 'cage' }), c = r.holders.find(h => h.holder === 'a1'), a2 = r.subjects.find(s => s.subject === 'a2');
  assert.deepEqual(r.counts.byGroup, [3, 3]); assert.equal(c.subjects, 1); close(c.auc, a2.auc, 'cage a1 is larva a2 alone', 1e-12);
});
test('the reference cases 7.2.auc.* are unchanged: every subject with an area has the common span', () => {
  for (const id of ['7.2.auc.1', '7.2.auc.edge']) {
    const c = REF.get(id), r = U.auc(c.args, { response: 'value', time: 'time', subject: 'subject', group: 'group' });
    close(r.test.value, -c.expect.welchAuc.t, 't'); close(r.test.p, c.expect.welchAuc.p, 'p'); assert.equal(r.counts.shorterSpan, 0); assert.deepEqual(r.counts.commonSpan, [0, 8]);
    assert.equal(r.groups[1].auc.n, c.expect.group2.auc.n);
  }
});
