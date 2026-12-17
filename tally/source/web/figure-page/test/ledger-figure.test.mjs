// The figure's counts and marks come from the one analysis ledger (16 Dec 2026): a time course never claims an all-group test it did not run,
// and a groups figure counts the rows the analysis counts.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const { F, P, ctx } = load();
for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js'), path.join(here, 'figure-page.js')]) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
}
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const words = c => c.map(x => x.text).join('');

function timeCourse() {
  const cols = C({
    Group: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'C'],
    'Day 1': ['1', '2', '3', '4', '9', '10', '11', '12', '5'],
    'Day 2': ['2', '3', '4', '5', '12', '13', '14', '15', '6'],
    'Day 3': ['3', '4', '5', '6', '15', '16', '17', '18', '7'],
  });
  const meta = [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }];
  return P.study.fromSheet({ cols, labels: { sheet: { layout: 'wide', timeCourse: { cols: [1, 2, 3], group: 0 } }, cols: meta }, engine: { unitRows } });
}

const J = x => JSON.parse(JSON.stringify(x));
const counts = r => J(r.items[0].data.series.map(sr => [sr.name, sr.points.map(q => q.n)]));

test('Stop 4: C (n = 1) stays drawn; the caption names the tested subset and the excluded group', () => {
  const st = timeCourse();
  assert.equal(st.ok, true);
  const r = P.model.draw(P.model.start(st).figures[0], st, F);
  assert.deepEqual(counts(r), [['A', [4, 4, 4]], ['B', [4, 4, 4]], ['C', [1, 1, 1]]]);
  const cap = words(r.caption);
  assert.match(cap, /Day 1 n = 9, Day 2 n = 9, Day 3 n = 9/);
  assert.match(cap, /A vs B only; C \(n = 1\) excluded from test/);
  assert.match(cap, /Welch\u2019s t-test/);
  assert.doesNotMatch(cap, /group comparison/);
  assert.doesNotMatch(cap, /ANOVA/);
});

test('time course with every group testable keeps the all-group wording; a group short on one day is named for that day', () => {
  const ok = P.study.fromSheet({
    cols: C({ Group: ['A', 'A', 'B', 'B', 'C', 'C'], 'Day 1': ['1', '2', '5', '6', '9', '10'], 'Day 2': ['2', '3', '6', '7', '10', '11'], 'Day 3': ['3', '4', '7', '8', '11', '12'] }),
    labels: { sheet: { layout: 'wide', timeCourse: { cols: [1, 2, 3], group: 0 } }, cols: [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }] }, engine: { unitRows },
  });
  assert.match(words(P.model.draw(P.model.start(ok).figures[0], ok, F).caption), /Holm-adjusted group comparison at each day/);
  const mixed = P.study.fromSheet({
    cols: C({ Group: ['A', 'A', 'B', 'B', 'C', 'C'], 'Day 1': ['1', '2', '5', '6', '9', ''], 'Day 2': ['2', '3', '6', '7', '10', '11'], 'Day 3': ['3', '4', '7', '8', '11', '12'] }),
    labels: { sheet: { layout: 'wide', timeCourse: { cols: [1, 2, 3], group: 0 } }, cols: [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }] }, engine: { unitRows },
  });
  const cap = words(P.model.draw(P.model.start(mixed).figures[0], mixed, F).caption);
  assert.match(cap, /Day 1: Welch\u2019s t-test, A vs B only; C \(n = 1\) excluded from test; Day 2, Day 3: Welch\u2019s ANOVA, all groups/);
});

function groupsFigure(group, left) {
  const cols = C({
    ID: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12'],
    Group: ['A', 'A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B', 'B'],
    Sex: ['F', 'M', 'F', 'M', 'F', 'M', 'F', 'M', 'F', 'M', 'F', 'M'],
    Weight: ['10', '11', '12', '13', '14', '15', '20', '21', '22', '23', '24', '25'],
  });
  const meta = [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'measure' }];
  return P.study.fromSheet({ cols, labels: { sheet: { layout: 'long', left }, cols: meta }, plotSpec: { figureOnly: true, mode: 'groups', cols: [3], group }, engine: { unitRows } });
}
const drawn = st => P.model.draw(P.model.start(st).figures[0], st, F);
const pts = r => J(r.items[0].data.series ? r.items[0].data.series.map(sr => sr.points.length) : r.items[0].data.groups.map(g => g.values.length));

test('groups figure: a mark on the Group cell gives 11 (5 + 6); split by Sex the same mark is ignored (12)', () => {
  const mark = [{ row: 1, col: 1, kind: 'out', reason: 'invalid assignment' }];
  const byGroup = drawn(groupsFigure(1, mark)), bySex = drawn(groupsFigure(2, mark));
  assert.match(words(byGroup.caption), /A n = 5, B n = 6/);
  assert.deepEqual(pts(byGroup), [5, 6]);
  assert.match(words(bySex.caption), /n = 6 per group/);
  assert.deepEqual(pts(bySex), [6, 6]);
});

test('groups figure: a mark on the ID cell leaves the row out under either split, as in the analysis', () => {
  const mark = [{ row: 1, col: 0, kind: 'out', reason: 'duplicate animal' }];
  assert.deepEqual(pts(drawn(groupsFigure(1, mark))), [5, 6]);
  assert.deepEqual(pts(drawn(groupsFigure(2, mark))), [6, 5]);
});

test('time course: a mark on the ID cell leaves that animal out of every day', () => {
  const st = P.study.fromSheet({
    cols: C({ ID: ['a', 'b', 'c', 'd', 'e', 'f'], Group: ['A', 'A', 'A', 'B', 'B', 'B'], 'Day 1': ['1', '2', '3', '5', '6', '7'], 'Day 2': ['2', '3', '4', '6', '7', '8'], 'Day 3': ['3', '4', '5', '7', '8', '9'] }),
    labels: { sheet: { layout: 'wide', timeCourse: { cols: [2, 3, 4], group: 1 }, left: [{ row: 1, col: 0, kind: 'out', reason: 'duplicate' }] }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }] }, engine: { unitRows },
  });
  const r = drawn(st);
  assert.deepEqual(counts(r), [['A', [2, 2, 2]], ['B', [3, 3, 3]]]);
  assert.match(words(r.caption), /Day 1 n = 5, Day 2 n = 5, Day 3 n = 5/);
});
