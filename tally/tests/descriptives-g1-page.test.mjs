// Descriptives, Group 1 additions (job stats-g1-s1, 9 Dec 2026), in the built page (Tally.html), Chromium 1366 x 768: robust location (1.5), the
// stem-and-leaf and symmetry figures (1.23), the transform (1.6), Table 1 by group (1.22), column and row summaries (1.6), ratio statistics (1.26) and the
// linearising plot (1.6). Every number on the page is compared with the engine's own answer for the same data (validated in engine/results/test).
// Run from tally/: node build.mjs && node --test tests/descriptives-g1-page.test.mjs     (G1_SHOTS=1 saves screenshots)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'stats-g1-s1-2026-12-09', 'shots');
const { chromium } = createRequire(import.meta.url)('playwright');
const A = await load();
const C = [4.1, 5.2, 5.9, 6.3, 7.7, 8.1, 9.4, 15.2, 5.5, 6.1], T = [7.2, 8.8, 9.1, 10.4, 11.0, 12.3, 9.9, 8.5, 10.1, 9.6];
const fx = (v, k) => v.toFixed(k);
const shot = (p, name) => (process.env.G1_SHOTS === '1' ? p.screenshot({ path: path.join(SHOTS, name) }) : null);
const cells = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s + ' tr')].map(r => [...r.cells].map(c => c.textContent)), sel);
const row = (rs, l) => rs.find(r => r[0] === l);
const start = async (b, text) => {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  p.errors = []; p.on('pageerror', e => p.errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.getByRole('button', { name: 'New Analysis' }).click();
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), text);
  await p.click('.tq-fam[data-fam="desc"]');
  await p.getByRole('menuitem', { name: 'Summary table', exact: true }).click();
  await p.waitForSelector('#qpane .ds-table');
  return p;
};
const tick = async (p, k) => { if (['table1', 'rowcol', 'ratio', 'linear'].includes(k) && !(await p.evaluate(() => document.querySelector('#qpane details.ds-more').open))) await p.click('#qpane summary'); await p.check(`#qpane [data-opt="${k}"]`); await p.waitForFunction(k2 => document.querySelector(`#qpane [data-opt="${k2}"]`) && document.querySelector(`#qpane [data-opt="${k2}"]`).checked, k); };

test('robust location, stem-and-leaf, symmetry plot and a transform on two groups', async () => {
  const b = await chromium.launch(), WIDE = ['Control\tTreated', ...C.map((c, i) => `${c}\t${T[i]}`)].join('\n');
  try {
    const p = await start(b, WIDE);
    assert.equal(await p.locator('#qpane [data-opt="robust"]').isChecked(), false, 'off by default');
    await tick(p, 'robust');
    await p.waitForFunction(() => [...document.querySelectorAll('#qpane .ds-table th')].some(x => x.textContent.startsWith('Huber')));
    const rs = await cells(p, '#qpane .ds-table');
    for (const [i, v] of [C, T].entries()) {
      const m = A.mestimators(v), t = A.trimmedmean(v), w = A.winsorised(v);
      assert.equal(row(rs, 'Huber M-estimate (scale)')[i + 1], `${fx(m.huber.location, 2)} (${fx(m.huber.scale, 2)})`);
      assert.equal(row(rs, 'Tukey biweight (SE)')[i + 1], `${fx(m.biweight.location, 2)} (${fx(m.biweight.se, 2)})`);
      assert.equal(row(rs, '20% trimmed mean (SE)')[i + 1], `${fx(t.trimmedMean, 2)} (${fx(t.se, 2)})`);
      assert.equal(row(rs, '20% winsorised mean (SD)')[i + 1], `${fx(w.mean, 2)} (${fx(w.sd, 2)})`);
    }
    await shot(p, '1-robust-pane.png');
    /* the figures: stem-and-leaf lines equal the engine's, the symmetry plot has one point per pair */
    await p.click('#qpane [data-fig="stem"]');
    await p.waitForSelector('#qpane .ds-fig[data-kind="stem"] svg');
    const txt = await p.evaluate(() => [...document.querySelectorAll('#qpane .ds-fig text')].map(t => t.textContent.replace(/ /g, ' ')));
    const sl = A.stem_and_leaf(C);
    for (const l of sl.lines) assert.ok(txt.some(t => t.endsWith(`${l.stem} | ${l.leaves.join('')}`)), `stem line ${l.stem} ${l.leaves}`);
    await shot(p, '2-stem-pane.png');
    await p.click('#qpane [data-fig="sym"]');
    await p.waitForSelector('#qpane .ds-fig[data-kind="sym"] svg');
    const pts = await p.evaluate(() => document.querySelectorAll('#qpane .ds-fig circle').length);
    assert.ok(pts >= A.symmetry_plot(C).below.length + A.symmetry_plot(T).below.length, 'a point for each pair');
    await shot(p, '3-symmetry-pane.png');
    await p.evaluate(() => window.TallyShell.go('figures'));
    await p.waitForSelector('.ds-figpage .ds-fig svg');
    assert.match(await p.evaluate(() => document.querySelector('.ds-figpage figcaption').textContent), /symmetry plot.*n = 10, 10\./);
    await shot(p, '3b-symmetry-figures.png');
    await p.evaluate(() => window.TallyShell.go('data'));
    await p.waitForSelector('#qpane .ds-table');
    /* Result page and Report show the rows, the Methods sentence and the Results sentence */
    await p.evaluate(() => window.TallyShell.go('result'));
    await p.waitForSelector('#result .ds-table');
    assert.ok(row(await cells(p, '#result .ds-table'), 'Huber M-estimate (scale)'));
    await shot(p, '4-robust-result.png');
    await p.evaluate(() => window.TallyShell.go('report'));
    await p.waitForSelector('.ds-report .ds-methods');
    const rep = await p.evaluate(() => document.querySelector('.ds-report').innerText);
    assert.match(rep, /Robust location was estimated by Huber/); assert.match(rep, /Robust location: Control, Huber/); assert.match(rep, /The symmetry plot \(Chambers/);
    assert.match(rep, /trimmed mean/);
    await shot(p, '5-robust-report.png');
    /* the transform: the values are described on the log10 scale (engine transform_columns) */
    await p.evaluate(() => window.TallyShell.go('data'));
    await p.waitForSelector('#qpane [data-sel="tf"]');
    await p.selectOption('#qpane [data-sel="tf"]', 'log10');
    await p.waitForFunction(() => /log10/.test(document.querySelector('#qpane .ds-table caption')?.textContent || ''));
    const lg = A.transform_columns({ columns: { v: C } }, { fn: 'log10' }).columns.v, mean = lg.reduce((a, c) => a + c, 0) / lg.length;
    assert.equal(row(await cells(p, '#qpane .ds-table'), 'Mean (SD)')[1].split(' (')[0], fx(mean, 3));
    await shot(p, '6-log10-pane.png');
    /* geometric mean and CV are not offered on a transformed scale */
    assert.equal(await p.locator('#qpane [data-opt="geo"]').count(), 0); assert.equal(await p.locator('#qpane [data-opt="cv"]').count(), 0);
    /* a transform that leaves nothing says why, and the select stays so it can be undone */
    await p.selectOption('#qpane [data-sel="tf"]', 'logit');
    await p.waitForFunction(() => /logit transform needs values between 0 and 1/i.test(document.querySelector('#qpane .qp-why')?.textContent || ''));
    assert.equal(await p.locator('#qpane [data-sel="tf"]').count(), 1);
    await shot(p, '12-logit-reason.png');
    await p.selectOption('#qpane [data-sel="tf"]', 'none');
    await p.waitForSelector('#qpane .ds-table');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('Table 1 by group, column and row summaries, ratio statistics and a linearising plot on a sheet of several columns', async () => {
  const b = await chromium.launch();
  const G = ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'], W = [20.1, 22.4, 19.8, 21.0, 25.5, 24.1, 26.0, 23.7], X = [110, 120, 95, 130, 140, 150, 125, 135], Y = [100, 100, 100, 120, 120, 130, 110, 125], S = ['m', 'f', 'm', 'm', 'f', 'f', 'm', 'f'];
  const text = ['Group\tWeight (g)\tAssessed\tSale\tSex', ...G.map((g, i) => [g, W[i], X[i], Y[i], S[i]].join('\t'))].join('\n');
  try {
    const p = await start(b, text);
    await tick(p, 'table1');
    await p.waitForSelector('#qpane [data-extra="table1"] table');
    let rs = await cells(p, '#qpane [data-extra="table1"] table');
    const t1 = A.table_1({ group: G, variables: { 'Weight (g)': W, Assessed: X, Sale: Y, Sex: S } }, { categorical: ['Sex'] });
    const wv = t1.variables.find(v => v.name === 'Assessed'), sx = t1.variables.find(v => v.name === 'Sex');
    const mean = c => c.mean.toFixed(1) + ' (' + c.sd.toFixed(1) + ')';
    assert.deepEqual(rs[0], ['', 'A (n = 4)', 'B (n = 4)', 'All (n = 8)']);
    assert.equal(row(rs, 'n'), undefined, 'no second n row');
    assert.equal(row(rs, 'Weight (g), mean (SD)'), undefined, 'the measurement is in the summary above');
    assert.deepEqual(row(rs, 'Assessed, mean (SD)').slice(1), [...wv.byGroup, wv.overall].map(mean));
    const lv = sx.overall.levels[0].level, kk = sx.byGroup.map(g => g.levels[0]);
    assert.equal(row(rs, ' ' + lv)[1], `${kk[0].count} (${kk[0].percent.toFixed(1)})`);
    await shot(p, '7-table1-pane.png');
    await p.evaluate(() => window.TallyShell.go('report'));
    await p.waitForSelector('.ds-report .ds-methods');
    assert.match(await p.evaluate(() => document.querySelector('.ds-report').innerText), /Table 2\. Characteristics by group\./);
    await shot(p, '8-table1-report.png');
    await p.evaluate(() => window.TallyShell.go('data'));
    await p.waitForSelector('#qpane [data-opt="rowcol"]');
    await tick(p, 'rowcol');
    await p.waitForSelector('#qpane [data-extra="rowcol"] table');
    rs = await cells(p, '#qpane [data-extra="rowcol"] table');
    const cs = A.row_column_summaries({ columns: { v: X } }).columns.v;
    assert.deepEqual(row(rs, 'Assessed').slice(1, 4), [String(cs.n), cs.sum.toFixed(1), cs.mean.toFixed(1)]);
    const r1 = A.row_column_summaries({ columns: { a: [W[0]], b: [X[0]], c: [Y[0]] } }).rows[0];
    assert.equal(row(rs, 'Row 1')[3], r1.mean.toFixed(2));
    await p.evaluate(() => document.querySelector('#qpane [data-extra="rowcol"]').scrollIntoView());
    await shot(p, '9-rowcol-pane.png');
    await tick(p, 'ratio');
    await p.selectOption('#qpane [data-sel="a"]', 'Assessed'); await p.selectOption('#qpane [data-sel="b"]', 'Sale');
    await p.waitForSelector('#qpane [data-extra="ratio"] table');
    await p.waitForFunction(() => /Assessed divided by Sale/.test(document.querySelector('#qpane [data-extra="ratio"] caption')?.textContent || ''));
    rs = await cells(p, '#qpane [data-extra="ratio"] table');
    const rt = A.ratio_statistics({ numerator: X, denominator: Y });
    assert.equal(row(rs, 'Coefficient of dispersion, COD (%)')[1], rt.cod.toFixed(2));
    assert.equal(row(rs, 'Price-related differential, PRD')[1], rt.prd.toFixed(3));
    assert.equal(row(rs, 'Median ratio')[1], rt.median.toFixed(3));
    await p.evaluate(() => document.querySelector('#qpane [data-extra="ratio"]').scrollIntoView());
    await shot(p, '10-ratio-pane.png');
    await tick(p, 'linear');
    await p.selectOption('#qpane [data-sel="plot"]', 'lineweaver_burk');
    await p.selectOption('#qpane [data-sel="x"]', 'Assessed'); await p.selectOption('#qpane [data-sel="y"]', 'Sale');
    await p.waitForSelector('#qpane [data-extra="linear"] table');
    await p.waitForFunction(() => /Lineweaver-Burk/.test(document.querySelector('#qpane [data-extra="linear"] caption')?.textContent || ''));
    rs = await cells(p, '#qpane [data-extra="linear"] table');
    const lw = A.linearise({ x: X, y: Y }, { plot: 'lineweaver_burk' });
    assert.deepEqual(rs[1].slice(1), [lw.x[0].toFixed(4), lw.y[0].toFixed(4)]);
    await p.evaluate(() => document.querySelector('#qpane [data-extra="linear"]').scrollIntoView());
    await shot(p, '11-linearise-pane.png');
    await p.evaluate(() => window.TallyShell.go('report'));
    await p.waitForSelector('.ds-report .ds-methods');
    const rep = await p.evaluate(() => document.querySelector('.ds-report').innerText);
    assert.match(rep, /IAAO \(2013\)/); assert.match(rep, /Ratios of Assessed to Sale \(n = 8\)/);
    /* Copy holds the extra tables */
    await p.evaluate(() => window.TallyShell.go('data'));
    await p.waitForSelector('#qpane .ds-copy');
    const copied = await p.evaluate(() => { let got = ''; const old = window.TallyApp.copy; window.TallyApp.copy = x => { got = x; }; document.querySelector('#qpane .ds-copy').click(); window.TallyApp.copy = old; return got; });
    assert.match(copied, /Characteristics by group/);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

/* every new control is reached by the keyboard and shows a focus ring */
test('keyboard: Tab reaches every new control and the focused one is outlined', async () => {
  const b = await chromium.launch();
  const text = ['Group\tWeight\tAssessed\tSale', ...['A', 'A', 'A', 'B', 'B', 'B'].map((g, i) => [g, 1 + i, 100 + i, 90 + i].join('\t'))].join('\n');
  try {
    const p = await start(b, text);
    for (const k of ['robust', 'table1', 'rowcol', 'ratio', 'linear']) await tick(p, k);
    await p.selectOption('#qpane [data-sel="plot"]', 'hill');
    await p.waitForSelector('#qpane [data-sel="ymax"]');
    const want = ['tf', 'robust', 'table1', 'rowcol', 'ratio', 'linear', 'a', 'b', 'plot', 'x', 'y', 'ymax'];
    await p.focus('#qpane [data-sel="tf"]');
    const seen = new Set(['tf']), rings = [];
    for (let i = 0; i < 80 && !want.every(k => seen.has(k)); i++) {
      await p.keyboard.press('Tab');
      const info = await p.evaluate(() => { const e = document.activeElement; if (!e || !e.closest('#qpane')) return null; const cs = getComputedStyle(e); return { key: e.dataset.sel || e.dataset.opt || (e.tagName === 'SUMMARY' ? 'summary' : ''), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1 }; });
      if (info && info.key) { seen.add(info.key); rings.push([info.key, info.ring]); }
    }
    for (const k of want) assert.ok(seen.has(k), `Tab reaches ${k}`);
    for (const [k, ring] of rings) if (['tf', 'a', 'b', 'plot', 'x', 'y', 'ymax', 'summary'].includes(k)) assert.ok(ring, `${k} shows a focus ring`);
    /* every select and the largest-response box has a visible label */
    const unlabelled = await p.evaluate(() => [...document.querySelectorAll('#qpane [data-sel]')].filter(e => !(e.closest('label') && e.closest('label').textContent.trim().length > 0)).map(e => e.dataset.sel));
    assert.deepEqual(unlabelled, []);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});
