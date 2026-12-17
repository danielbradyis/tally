// Job figure-edit (fix round 3 Dec 2026, faults 6 and 7 of docs/jobs/trial-walk/FAULTS.md).
// Step 0 pins what exists: the caption of the dots graph and the figures' undo. Later tests: the caption says what each
// graph draws, and a title typed on the page can be undone after the page is drawn again from the sheet.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { load, here, web } from './load.mjs';
import { unitRows } from '../../../../engine/results/units.mjs';

const { F, P, S, ctx } = load();
for (const f of [path.join(web, 'handover.js'), path.join(here, 'study.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
const M = P.model, E = { unitRows };
const words = c => c.map(x => x.text).join('');
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const PLANTS = {
  Plant: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12'],
  Group: ['Control', 'Control', 'Control', 'Control', 'Control', 'Control', 'Fertiliser', 'Fertiliser', 'Fertiliser', 'Fertiliser', 'Fertiliser', 'Fertiliser'],
  'Height (cm)': ['10.1', '10.9', '9.8', '11.2', '10.4', '10.2', '12.9', '13.8', '12.2', '13.1', '12.5', '13.0'],
};
const own = () => P.study.fromSheet({ cols: C(PLANTS), labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] }, engine: E });
const withGraph = (study, graph) => { const pg = M.start(study), f = pg.figures[0]; for (const p of f.panels) p.d.graph = graph; return M.draw(f, study, F); };

test('step 0: the dots graph says the bracket beside the dots is the mean and 95% CI (example and own data)', () => {
  for (const s of [S, own()]) {
    const r = withGraph(s, 'dots');
    assert.equal(r.ok, true);
    assert.match(words(r.caption), /Bracket: mean and 95% CI\./);
  }
});

test('step 0: undo and redo of a figure change', () => {
  const pg = M.start(S), h = M.history(pg);
  assert.equal(h.canUndo, false);
  h.change(p => { p.figures[0].panels[0].d.graph = 'box'; });
  assert.equal(h.canUndo, true);
  assert.equal(h.undo(), true);
  assert.equal(pg.figures[0].panels[0].d.graph, 'dots');
  assert.equal(h.redo(), true);
  assert.equal(pg.figures[0].panels[0].d.graph, 'box');
});

/* Fault 7 (trial walk step 8): with Box and dots the caption still spoke of a bracket; the box was not explained.
   The caption says what each graph draws; the report and the Word file use this caption (report-page.js figure1). */
test('fault 7: Box and dots explains the box and says nothing of a bracket (example and own data)', () => {
  for (const s of [S, own()]) {
    const t = words(withGraph(s, 'box').caption);
    assert.doesNotMatch(t, /[Bb]racket beside/);
    assert.match(t, /Line in the box: median\. Box: quartiles\. Whiskers: the furthest values within 1\.5 times the height of the box\./);
  }
});
test('fault 7: Violin and dots, and Bar and dots, say what they draw', () => {
  for (const s of [S, own()]) {
    const v = words(withGraph(s, 'violin').caption);
    assert.doesNotMatch(v, /[Bb]racket beside/);
    assert.match(v, /Outline: how the values are spread\./);
    assert.match(words(withGraph(s, 'bardots').caption), /Bar and bracket: mean and 95% CI\./);
  }
});
test('fault 7: panels drawn as different graphs each say their own, by letter', () => {
  const pg = M.start(S), f = pg.figures[0];
  f.panels[1].d.graph = 'box';
  const t = words(M.draw(f, S, F).caption);
  assert.match(t, /A: Bracket: mean and 95% CI\. B: Line in the box: median\./);
});

/* Fault 6 (trial walk step 8): a y title typed with the sheet as its source is written to the sheet, and the host draws
   the page again; the new page started on the Graph tab with nothing to undo. The history now goes with the page,
   and a name change is undone by writing the old name back through the host. */
test('fault 6: the history survives the page being drawn again, and undoes the title in the sheet', () => {
  const pg = M.start(S), h = M.history(pg);
  h.change(p => { p.figures[0].panels[0].d.titles = {}; });
  h.tag({ kind: 'title', col: 2, was: 'Height (cm)', now: 'Plant height (cm)' });
  const again = M.clone(pg), h2 = M.history(again, h.saved());
  assert.equal(h2.canUndo, true);
  const u = h2.undo();
  assert.deepEqual(JSON.parse(JSON.stringify(u.name)), { kind: 'title', col: 2, was: 'Height (cm)', now: 'Plant height (cm)' });
  assert.equal(again.figures[0].panels[0].d.titles, undefined);
  assert.equal(h2.canRedo, true);
  assert.equal(h2.redo().name.now, 'Plant height (cm)');
  /* a saved history that is not one (a bad record) is not used */
  assert.equal(M.history(M.start(S), { back: 'x' }).canUndo, false);
});
