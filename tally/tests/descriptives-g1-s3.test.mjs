// Descriptives, Group 1 batch S3 (job stats-g1-s3, 9 Dec 2026): checks of spread (1.9), outlier flags (1.12, 1.13), the assumption report (1.11) and the
// spread-versus-level plot (1.25), at module level (the numbers equal the engine's own answer for the same values; flags carry sheet rows; paired, one-group and
// marked-out cases). The built page is tested in descriptives-g1-s3-page.test.mjs. Run from tally/: node --test tests/descriptives-g1-s3.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx);
ctx.TallyApp = { table: () => ({ cols: [], rows: 0 }) };
for (const f of ['stats.js', 'families/registry.js', 'charts.js', 'descriptives.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { load } = await import(pathToFileURL(path.join(here, '..', 'engine', 'results', 'index.mjs')).href);
const E = await load(), S = ctx.Stats, D = ctx.TallyDescriptives;
const plain = x => JSON.parse(JSON.stringify(x));
const A = [1.2, 1.4, 1.1, 1.5, 1.3, 9.0, 1.25, 1.35], B = [2.1, 2.5, 2.2, 2.9, 3.1, 2.4], C = [5, 7, 6, 9, 8, 12, 4];
const rowsOf = (name, v, from = 0) => v.map((x, i) => ({ row: from + i, group: name, value: String(x), holder: '', mark: null }));
const gather = (cols, extra = {}) => Object.assign({ order: cols.map(c => c[0]), rows: cols.flatMap(([n, v, from]) => rowsOf(n, v, from)), holder: '' }, extra);
const record = async d => Object.assign(await D.compute(D.groupsOf(S, d), { S, E, paired: !!d.paired }), { decimals: 2, unit: '', skip: new Set(), skipCells: new Set(), transform: 'none', holder: d.holder || '', extras: [] });
const run = async (d, opts) => { const R = await record(d), p = { id: 'x' + Math.random() }; return D.extras(p, R, E, Object.fromEntries(opts.map(k => [k, true]))); };
const cell = (ex, key, test) => plain(ex.find(x => x.key === key).rows.find(r => r[0] === test));

test('1.9 spread tests equal the engine for the same groups', async () => {
  const ex = await run(gather([['A', A], ['B', B], ['C', C]]), ['sp_bf', 'sp_lev', 'sp_bart']);
  const x = ex.find(q => q.key === 'spread'), g = [A, B, C].map((v, i) => ({ name: 'ABC'[i], values: v }));
  const bf = E.brown_forsythe_spread(g), lv = E.levene(g), ba = E.bartlett(g);
  assert.equal(cell(ex, 'spread', 'Brown-Forsythe')[1], `F = ${bf.test.value.toFixed(2)}, df = 2, 18, P = ${bf.test.p.toPrecision(2)}`);
  assert.equal(cell(ex, 'spread', 'Levene')[1], `F = ${lv.test.value.toFixed(2)}, df = 2, 18, P = ${lv.test.p.toPrecision(2)}`);
  assert.equal(cell(ex, 'spread', 'Bartlett')[1], `K² = ${ba.test.value.toFixed(2)}, df = 2, P = ${ba.test.p.toPrecision(2)}`);
  assert.match(x.methods, /Brown-Forsythe test \(Levene's test about the median\).*Levene's test about the mean.*Bartlett's test/);
  assert.ok(!/significant/i.test(JSON.stringify(plain(x))));
});

test('1.9 Bonett: two groups only, names its direction, and says why for three or for fewer than 5 values', async () => {
  const two = await run(gather([['A', A], ['B', B]]), ['sp_bon']);
  const r = E.two_variances({ x: A, y: B });
  assert.equal(cell(two, 'spread', 'Bonett')[1], `A / B: ratio of variances ${r.ratio.toFixed(2)} (95% CI ${r.bonett.ci[0].toFixed(2)} to ${r.bonett.ci[1].toFixed(2)}), P = ${r.bonett.p.toPrecision(2)}`);
  const three = await run(gather([['A', A], ['B', B], ['C', C]]), ['sp_bon']);
  assert.equal(three[0].rows.length, 0);
  assert.match(three[0].notes.join(' '), /compares two groups; there are 3/);
  const few = await run(gather([['A', [1, 2, 3, 4]], ['B', [2, 3, 5, 9]]]), ['sp_bon']);
  assert.match(few[0].notes.join(' '), /Bonett: not calculated, each group needs at least 5 values/);
});

test('spread checks never pool: one group, paired conditions and a group of one value are refused in words', async () => {
  const one = await run(gather([['A', A]]), ['sp_bf', 'sp_lvl']);
  assert.ok(one.every(x => x.rows.length === 0 && /one\./.test(x.notes.join(' '))), JSON.stringify(plain(one.map(x => x.notes))));
  const pr = await run(gather([['A', A.slice(0, 6)], ['B', B]], { paired: true }), ['sp_bart', 'assump']);
  assert.ok(pr.every(x => x.rows.length === 0 && /same units|paired/i.test(x.notes.join(' '))), JSON.stringify(plain(pr.map(x => x.notes))));
  const tiny = await run(gather([['A', [1]], ['B', B]]), ['sp_lev']);
  assert.match(tiny[0].notes.join(' '), /at least 2 values; A has 1/);
});

const ALL4 = ['ou_hamp', 'ou_grubbs', 'ou_rout', 'ou_dixon'];
test('1.12 and 1.13 one row per flagged value, one column per method, sheet row, never removed, each equal to the engine', async () => {
  /* group A starts at sheet row 3 (rows 1 and 2 of its column are blank): the flagged 9.0 is the sixth value, on row 8 */
  const ex = await run(gather([['A', A, 2], ['B', B, 0], ['C', C, 0]]), ALL4);
  const t = ex.find(x => x.key === 'outliers'), rows = plain(t.rows);
  assert.deepEqual(plain(t.columns), ['Group', 'Row', 'Value', 'Hampel', 'Grubbs', 'ROUT', 'Dixon']);
  const g3 = [{ name: 'A', values: A }, { name: 'B', values: B }, { name: 'C', values: C }];
  const h = E.outliers(g3, { method: 'hampel' }), g = E.outliers(g3, { method: 'grubbs' }), dx = E.dixon_ratio({ values: A });
  assert.equal(E.rout({ values: A }).flagged[0], 6, 'the engine counts from 1');
  assert.deepEqual(rows, [['A', '8', '9.00', `robust z = ${h.flagged[0].statisticValue.toFixed(1)}`, `G = ${g.flagged[0].statisticValue.toFixed(2)} (critical ${g.flagged[0].critical.toFixed(2)})`, '✓',
    `${dx.flagged[0].statistic} = ${dx.flagged[0].statisticValue.toFixed(2)} (critical ${Number(dx.critical.toPrecision(3))})`]]);
  assert.match(t.results, /^Values flagged: 1, listed in \{T\}\.$/);
  assert.match(t.methods, /^Outliers\. Values were checked by .*ROUT.*Q = 1%.*A flagged value is not removed/);
  assert.equal(D.groupsOf(S, gather([['A', A, 2]]))[0].values.length, 8, 'no value was removed');
});

test('outlier wording counts only the groups that were checked, and each skip says why (all four methods)', async () => {
  /* [1,2] and [3,4]: ROUT needs 3 values, Dixon 3 to 30, Hampel and Grubbs 3: nothing was checked, so nothing is "None flagged" */
  const two = (await run(gather([['A', [1, 2]], ['B', [3, 4]]]), ALL4)).find(x => x.key === 'outliers');
  assert.equal(two.rows.length, 0); assert.equal(two.results, '');
  assert.ok(!/None flagged|flagged none|No value was flagged by/.test(JSON.stringify(plain(two))), JSON.stringify(plain(two.notes)));
  assert.match(two.notes.join(' '), /ROUT: A not checked, it has too few values/); assert.match(two.notes.join(' '), /Dixon: A not checked, it has fewer than 3 values/);
  assert.match(two.notes.join(' '), /Not checked: no group had enough values/);
  /* Hampel with B = [5,5,5,5,9,10] (MAD 0): B is not checked, because most values are equal, and the count is of A only */
  const mad = (await run(gather([['A', [1, 2, 3, 4, 20]], ['B', [5, 5, 5, 5, 9, 10]], ['C', [3, 3, 3]]]), ['ou_hamp'])).find(x => x.key === 'outliers');
  assert.match(mad.notes.join(' '), /Hampel: B not checked, the median absolute deviation is 0, because most values are equal/);
  assert.match(mad.notes.join(' '), /Hampel: C not checked, every value in the group is equal/);
  assert.deepEqual(plain(mad.rows), [['A', '5', '20.00', 'robust z = 11.5']]);
  assert.ok(!/too few values/.test(mad.notes.join(' ')));
  /* ROUT on [5,5,5,5,9,10] and [3,3,3]: robust_spread_zero and no_spread worded */
  const ro = (await run(gather([['A', [5, 5, 5, 5, 9, 10]], ['B', [3, 3, 3]], ['C', [1, 2, 3, 4, 20]]]), ['ou_rout', 'ou_dixon'])).find(x => x.key === 'outliers');
  assert.match(ro.notes.join(' '), /Dixon: B not checked, every value in the group is equal/);
  assert.match(ro.notes.join(' '), /ROUT: B not checked, most values are equal, so the robust spread is 0/);
  /* a method that ran and found nothing is said once, by name */
  const clean = (await run(gather([['A', [1, 2, 3, 4, 5]], ['B', [2, 3, 4, 5, 6]]]), ['ou_hamp'])).find(x => x.key === 'outliers');
  assert.equal(clean.rows.length, 0); assert.match(clean.notes.join(' '), /No value was flagged by Hampel\./); assert.equal(clean.results, 'No value was flagged.');
});

test('outlier rows ignore a value marked out, so the row number is still the sheet row; holders are named, not numbered', async () => {
  const d = gather([['A', A, 0]]); d.rows[2].mark = { kind: 'out' };           /* sheet row 3 is marked out */
  const R = await record(d); assert.equal(R.groups[0].n, 7); assert.deepEqual(plain(R.groups[0].where), ['1', '2', '4', '5', '6', '7', '8']);
  const ex = await D.extras({ id: 'm' }, R, E, { ou_hamp: true }); assert.equal(ex[0].rows[0][0], '6', 'the 9.0 stays on sheet row 6');
  assert.deepEqual(plain(ex[0].columns), ['Row', 'Value', 'Hampel'], 'one group: no group column');
  const h = gather([['A', A.slice(0, 6), 0]], { holder: 'cage' }); h.rows.forEach((r, i) => { r.holder = 'c' + (i % 3); });
  const Rh = await record(h), exh = await D.extras({ id: 'h' }, Rh, E, { ou_grubbs: true });
  assert.equal(exh[0].columns[0], 'Cage');
  if (exh[0].rows.length) assert.match(exh[0].rows[0][0], /^c\d$/);
  const hv = gather([['A', [1, 1.1, 1.2, 1.3, 1.1, 0.9, 1.2, 50], 0]], { holder: 'cage' }); hv.rows.forEach((r, i) => { r.holder = 'c' + i; });
  const ehv = await D.extras({ id: 'h2' }, await record(hv), E, { ou_grubbs: true });
  assert.equal(ehv[0].rows[0][0], 'c7');
});

test('1.11 the assumption report words the engine outcomes in two columns and never says normal or significant', async () => {
  const ex = await run(gather([['A', A], ['B', B], ['C', C]]), ['assump']), t = ex[0];
  assert.deepEqual(plain(t.columns), ['Check', 'Outcome']);
  assert.ok(t.rows.every(r => /^Not run, fewer than 12 values$/.test(r[1]) || r[0].startsWith('Brown-Forsythe')), JSON.stringify(plain(t.rows)));
  assert.equal(t.rows.find(r => r[0] === 'Brown-Forsythe, equal spread')[1], 'F = 1.28, P = 0.30; no difference in spread detected (alpha 0.05)');
  const big = Array.from({ length: 30 }, (_, i) => 10 + Math.sin(i * 1.7) * 3 + i * 0.05), skew = Array.from({ length: 30 }, (_, i) => Math.exp(i / 5));
  const t2 = (await run(gather([['Even', big], ['Skewed', skew]]), ['assump']))[0], sw = v => S.shapiroWilk(v);
  const e = t2.rows.find(r => r[0] === 'Shapiro-Wilk, Even'), k = t2.rows.find(r => r[0] === 'Shapiro-Wilk, Skewed');
  assert.match(e[1], new RegExp(`^W = ${sw(big).W.toFixed(3)}, P`));
  assert.match(k[1], /; departure from a normal distribution detected \(alpha 0\.05\)$/);
  assert.match(e[1], /; (no d|d)eparture from a normal distribution detected/);
  assert.equal(t2.results, 'The assumption checks are in {T}.', 'the Results sentence points to the table and repeats no value');
  assert.ok(!/is normal|are normal|significant|shows that/i.test(t2.results + t2.methods + JSON.stringify(plain(t2.rows))));
});

test('1.25 spread against level: the table, a short legend and the figure come from the engine', async () => {
  const ex = await run(gather([['A', A], ['B', B], ['C', C]]), ['sp_lvl']), t = ex[0], r = E.spread_versus_level([A, B, C].map((v, i) => ({ name: 'ABC'[i], values: v })));
  assert.deepEqual(plain(t.columns), ['Group', 'Median', 'IQR, weighted quartiles']);
  assert.deepEqual(plain(t.rows[2]), ['C', r.groups[2].level.toFixed(3), r.groups[2].spread.toFixed(3)]);
  assert.equal(t.fig.caption, `n = 8, 6, 7; slope ${r.slope.toFixed(2)}; suggested power ${r.power.toFixed(2)}`, 'a short legend, no method text');
  assert.match(t.fig.report, /natural log of the IQR against the natural log of the median/);
  const svg = t.fig.draw(ctx.Charts.THEMES.light, 420, 280).svg;
  assert.match(svg, /^<svg/); assert.equal((svg.match(/<line /g) || []).length > 0, true);
  for (const n of ['A', 'B', 'C']) assert.ok(svg.includes(`>${n}</text>`), `label ${n}`);
  const unit = await D.extras({ id: 'u' }, Object.assign(await record(gather([['A', A], ['B', B], ['C', C]])), { unit: 'g' }), E, { sp_lvl: true, ou_hamp: true });
  assert.deepEqual(plain(unit.find(x => x.key === 'sp_lvl').columns), ['Group', 'Median (g)', 'IQR, weighted quartiles (g)']);
  assert.match(unit.find(x => x.key === 'outliers').columns[2], /^Value \(g\)$/);
  const evil = await run(gather([['<b>x</b>', A], ['B', B], ['C', C]]), ['sp_lvl']);
  assert.ok(!evil[0].fig.draw(ctx.Charts.THEMES.light, 420, 280).svg.includes('<b>x'), 'a group name is escaped in the figure');
});

test('the Report: Results only point to the tables, each fact once, and Methods are split by group', async () => {
  const R = await record(gather([['A', A], ['B', B], ['C', C]])); R.extras = await D.extras({ id: 'rp' }, R, E, { sp_bf: true, sp_lvl: true, ou_hamp: true, assump: true });
  const o = { core: true, sp_bf: true, sp_lvl: true, ou_hamp: true, assump: true };
  const res = D.results(R, o);
  assert.match(res, /The tests of equal spread are in Table 2\. The spread and level of each group are in Table 3\. Values flagged: 1, listed in Table 4\. The assumption checks are in Table 5\./);
  assert.ok(!/F = 1\.28|robust z|slope/.test(res), 'no value of a table is restated');
  const parts = D.methods(R, o, 'dots').split(/(?<=\.) (?=Spread\.|Outliers\.|Assumptions\.)/);
  assert.ok(parts.length >= 4, parts.length + ' parts');
});
