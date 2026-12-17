// TF-G-3: every graph outside "Best" says in one plain sentence why it is where it is (job figure-fix, 5 Dec 2026).
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from './load.mjs';
import { STUDIES } from './fixtures/studies.mjs';

const { P } = load(), G = P.graphTable;
/* the walk's words no screen may use (tools/questions-walk.mjs, BANNED_ANYWHERE), read from the file itself */
const walk = fs.readFileSync(new URL('../../../../tools/questions-walk.mjs', import.meta.url), 'utf8');
const BANNED = new RegExp(/const BANNED_ANYWHERE = \/(.*)\/i;/.exec(walk)[1], 'i');

test('every row: each graph once, every one outside Best with one sentence', () => {
  for (const [row, R] of Object.entries(G.ROWS)) {
    const ids = [...R.best, ...R.less.map(x => x[0]), ...R.unfit.map(x => x[0])];
    assert.equal(new Set(ids).size, ids.length, `${row}: a graph listed twice`);
    for (const id of ids) assert.ok(G.CHOICES[id], `${row}: ${id} is not a built graph`);
    for (const [id, why] of [...R.less, ...R.unfit]) {
      assert.ok(typeof why === 'string' && why.length > 10, `${row}/${id}: no reason`);
      assert.match(why, /^[A-Z].*\.$/, `${row}/${id}: one sentence`);
      assert.equal((why.match(/\. /g) || []).length, 0, `${row}/${id}: more than one sentence`);
      assert.doesNotMatch(why, BANNED, `${row}/${id}: a word the walk refuses`);
    }
  }
});
/* the graphs the figures module draws for groups or amounts (the brief: dots, box, violin, bardots, bar, pairs, diff, hist, pie, scatter with a line or curve) */
const BUILT = ['dots', 'box', 'violin', 'bardots', 'bar', 'pairs', 'diff', 'hist', 'pie', 'scatter', 'fit', 'curve'];
test('every built graph is offered in every reachable row (none lost)', () => {
  for (const [row, s] of Object.entries(STUDIES)) {
    if (row === 'relate') continue;
    const t = G.tiers(s, s.measures[0]), graphs = [...t.best, ...t.less.map(x => x.id), ...t.unfit.map(x => x.id)].map(id => G.CHOICES[id].d.graph);
    assert.deepEqual(BUILT.filter(g => !graphs.includes(g)), [], row);
  }
});
test('values per group: a box under 5 and a violin or histogram under 10 do not fit (research, section 2)', () => {
  const s = JSON.parse(JSON.stringify(STUDIES.two)); for (const g of s.measures[0].groups) g.values = g.values.slice(0, 4);
  const t = G.tiers(s, s.measures[0]), why = id => (t.unfit.find(u => u.id === id) || {}).why;
  assert.equal(why('box'), G.REASONS.boxFew); assert.equal(why('violin'), G.REASONS.shapeFew); assert.equal(why('hist'), G.REASONS.shapeFew);
  assert.ok(!t.best.includes('box'));
});
