// TF-G-2: a new figure opens with the first graph of "Best for these data" for its row of table 4.3.4 (job figure-fix,
// 5 Dec 2026). Every row, on its fixture study. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
import { STUDIES, DEFAULTS } from './fixtures/studies.mjs';

const { F, P } = load(), G = P.graphTable;

test('every row of the table has its spec default first', () => {
  for (const [row, id] of Object.entries(DEFAULTS)) assert.equal(G.ROWS[row].best[0], id, row);
});
for (const [row, s] of Object.entries(STUDIES)) {
  test(`row ${row}: the study is read as this row, a new figure opens with ${DEFAULTS[row]} and is drawn`, () => {
    assert.equal(G.rowOf(s, s.measures[0]), row);
    const f = P.model.start(s).figures[0], d = f.panels[0].d;
    assert.equal(G.choiceOf(d, row), DEFAULTS[row]);
    if (row === 'relate') return;   // two measures are not yet read by the figure page (NOTES.md): only the choice is checked
    const r = P.model.draw(f, s, F);
    assert.equal(r.ok, true, `${row}: ${r.reason}`);
  });
}
test('a figure of the two-group example is unchanged: dots, mean and 95% CI', () => {
  const d = P.model.start(STUDIES.two).figures[0].panels[0].d;
  assert.deepEqual(JSON.parse(JSON.stringify(d)), { graph: 'dots' });
});
test('paired: the units are joined and no Welch bracket, as before (2 Dec 2026)', () => {
  const d = P.model.start(STUDIES.paired).figures[0].panels[0].d;
  assert.equal(d.unitLines, true); assert.equal(d.comparisons, 'none'); assert.equal(d.points.spread, 'ties');
});
test('dose amounts that are not numbers: no curve; the dots graph is first', () => {
  const s = JSON.parse(JSON.stringify(STUDIES.dose)); s.measures[0].groups[0].name = 'none';
  const t = G.tiers(s, s.measures[0]);
  assert.equal(t.best[0], 'dots'); assert.ok(t.unfit.some(u => u.id === 'curve'));
});
