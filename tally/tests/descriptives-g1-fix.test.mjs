// Descriptives, Group 1 additions, fix round 1 (9 Dec 2026): the numbers the reviews found wrong, at module level.
// 1. a transform is applied to every value BEFORE a holder's (cage's) mean is taken; 2. a row marked out stays out of every extra table;
// 3. the linearising plot counts and numbers only the pairs it transformed. Run from tally/: node --test tests/descriptives-g1-fix.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx);
let sheet = { cols: [], rows: 0 };
ctx.TallyApp = { table: () => sheet };
for (const f of ['stats.js', 'families/registry.js', 'charts.js', 'descriptives.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { load } = await import(pathToFileURL(path.join(here, '..', 'engine', 'results', 'index.mjs')).href);
const E = await load(), S = ctx.Stats, D = ctx.TallyDescriptives;
const plain = x => JSON.parse(JSON.stringify(x));

test('a transform comes before the holder mean: cage 1 = 1 and 100, cage 2 = 10 and 10, log10 gives 1.000 (not 1.352)', async () => {
  const row = (value, holder) => ({ group: 'A', value: String(value), holder });
  const d = { order: ['A'], holder: 'cage', rows: [row(1, 'c1'), row(100, 'c1'), row(10, 'c2'), row(10, 'c2'), row(0, 'c3')] };
  const t = await D.applyTransform(d, E, 'log10');
  const g = plain(D.groupsOf(S, t))[0];
  assert.deepEqual(g.values.map(v => +v.toFixed(9)), [1, 1], 'the cage means of the log values');
  assert.equal(S.mean(g.values).toFixed(3), '1.000');
  assert.equal(g.missing, 1, 'the one dropped row (log of 0) is counted as a row, not a holder');
  assert.equal(plain(D.groupsOf(S, d))[0].values.length, 3, 'without a transform the holders are as before');
});

const mk = (cols) => { sheet = { rows: cols[0][1].length, cols: cols.map(([name, v]) => ({ name, cells: v.map(String) })) }; };

test('a row marked out stays out of Table 1, the ratio, the summaries and the linearising plot', async () => {
  mk([['Group', ['A', 'A', 'A', 'A', 'B', 'B']], ['Weight', [1, 2, 3, 4, 5, 6]], ['Age', [10, 11, 12, 13, 14, 15]], ['Sale', [5, 5, 5, 5, 5, 5]]]);
  const p = { id: 'fix-marks' }, st = D.state(p); st.a = 'Age'; st.b = 'Sale';
  const R = { decimals: 2, groupCol: 'Group', measureCol: 'Weight', skip: new Set([0]), transform: 'none' };
  const ex = await D.extras(p, R, E, { table1: true, rowcol: true, ratio: true });
  const t1 = ex.find(x => x.key === 'table1');
  assert.deepEqual(plain(t1.columns), ['', 'A (n = 3)', 'B (n = 2)', 'All (n = 5)']);
  assert.ok(!t1.rows.some(r => /Weight/.test(r[0])), 'the measurement is in the summary, not repeated');
  assert.equal(ex.find(x => x.key === 'rowcol').rows.find(r => r[0] === 'Age')[1], '5');
  assert.ok(!ex.find(x => x.key === 'rowcol').rows.some(r => r[0] === 'Row 1'), 'the left-out row has no row line');
  assert.equal(ex.find(x => x.key === 'ratio').rows[0][1], '5');
});

test('the linearising plot numbers the pairs it transformed, with their sheet rows', async () => {
  mk([['x', [1, 2, 3, 0]], ['y', [10, 50, 100, 5]]]);
  const p = { id: 'fix-lin' }, st = D.state(p); st.plot = 'hill'; st.ymax = '100'; st.x = 'x'; st.y = 'y';
  const [lin] = await D.extras(p, { decimals: 2, groupCol: '', skip: new Set(), transform: 'none' }, E, { linear: true });
  assert.match(lin.results, /^2 pairs were transformed/);
  assert.deepEqual(plain(lin.rows.map(r => r[0])), ['1', '2']);
  assert.ok(lin.notes.some(n => /2 rows could not be transformed/.test(n)), lin.notes.join('|'));
  /* a blank cell: the row is left out and said */
  mk([['x', [1, 2, '', 4]], ['y', [10, 50, 100, 70]]]);
  const [l2] = await D.extras(p, { decimals: 2, groupCol: '', skip: new Set(), transform: 'none' }, E, { linear: true });
  assert.deepEqual(plain(l2.rows.map(r => r[0])), ['1', '2', '4']);
  assert.ok(l2.notes.some(n => /1 rows without both values/.test(n)));
});

test('on a transformed scale there is no geometric mean or CV; a missing SE shows a dash, never an empty bracket', async () => {
  const R = await D.compute([{ name: 'g', values: [1, 2, 3, 4, 5, 9] }], { S, E });
  const o = { core: true, geo: true, cv: true, robust: true };
  assert.ok(D.rows(Object.assign(R, { transform: 'none', decimals: 1 }), o).rows.some(r => /Geometric/.test(r[0])));
  assert.ok(!D.rows(Object.assign(R, { transform: 'log10' }), o).rows.some(r => /Geometric|CV/.test(r[0])));
  R.groups[0].robust = { huber: { location: 5, scale: 1 }, biweight: { location: 5, se: null }, trimmed: null, winsor: null };
  const bw = D.rows(R, o).rows.find(r => /biweight/.test(r[0]));
  assert.equal(bw[1], '5.00 (–)');
});

test('wide unpaired sheet: a mark on one cell leaves only that cell out of the column summaries (Treated stays n = 10)', async () => {
  const C = [4.1, 5.2, 5.9, 6.3, 7.7, 8.1, 9.4, 15.2, 5.5, 6.1], T = [7.2, 8.8, 9.1, 10.4, 11.0, 12.3, 9.9, 8.5, 10.1, 9.6];
  mk([['Control', C], ['Treated', T]]);
  const p = { id: 'fix-wide' };
  const R = { decimals: 1, groupCol: '', measureCol: '', skip: new Set(), skipCells: new Set(['2\u0000Control']), transform: 'none' };
  const [rc] = await D.extras(p, R, E, { rowcol: true });
  const t = plain(rc.rows).find(r => r[0] === 'Treated'), c = plain(rc.rows).find(r => r[0] === 'Control');
  assert.deepEqual([t[1], t[2], t[3]], ['10', '96.90', '9.69']);
  assert.equal(c[1], '9');
  assert.ok(plain(rc.rows).some(r => r[0] === 'Row 3' && r[1] === '1'), 'the row keeps its Treated value');
});
