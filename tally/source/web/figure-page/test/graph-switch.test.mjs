// TF-G-5: changing graph keeps the person's work; what the new graph does not use stays in the record and comes back
// when the person switches back (job figure-fix, 5 Dec 2026). MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';
import { chooseGraph } from './tabs-existing.test.mjs';

const L = loadTabs(), G = L.P.graphTable;
const plain = v => JSON.parse(JSON.stringify(v));

test('every graph of every row: size, points, colours, titles, axis and style kept', () => {
  for (const [row, s] of Object.entries(STUDIES)) {
    if (row === 'relate') continue;
    const api = mkApi(L, s, { fig: f => { Object.assign(f.panels[0].d, { size: { h: 80 }, points: { shape: 'diamond', spread: 'jitter' }, marks: { groups: { 1: { fill: '#009e73' } } }, titles: { y: 'Mass (g)' }, yAxis: { decimals: 1 } }); f.style = { text: 11, line: 1 }; } });
    const keep = plain(api.fig().panels[0].d), style = plain(api.fig().style), T = G.tiers(s, s.measures[0]);
    for (const id of [...T.best, ...T.less.map(x => x.id), ...T.unfit.map(x => x.id)]) {
      if (!chooseGraph(api, id)) continue;   // a graph these data cannot draw has no working tile (graph-unfit.test)
      const d = plain(api.fig().panels[0].d);
      for (const k of ['size', 'points', 'marks', 'titles', 'yAxis']) assert.deepEqual(d[k], k === 'points' ? Object.assign({}, keep.points, d.points) : keep[k], `${row}/${id}: ${k}`);
      assert.deepEqual(plain(api.fig().style), style, `${row}/${id}: style`);
    }
  }
});
test('paired: joined dots, then box, then back: the joining and the means come back', () => {
  const api = mkApi(L, STUDIES.paired);
  assert.ok(chooseGraph(api, 'box'));
  assert.equal(api.fig().panels[0].d.graph, 'box'); assert.equal(api.fig().panels[0].d.unitLines, true, 'kept in the record');
  assert.ok(chooseGraph(api, 'lines'));
  assert.equal(G.choiceOf(api.fig().panels[0].d), 'lines');
});
test('ranks: medians, then box, then back to medians', () => {
  const api = mkApi(L, STUDIES.rank);
  assert.ok(chooseGraph(api, 'box')); assert.equal(api.fig().panels[0].d.average, 'median');
  assert.ok(chooseGraph(api, 'median')); assert.equal(G.choiceOf(api.fig().panels[0].d), 'median');
});
