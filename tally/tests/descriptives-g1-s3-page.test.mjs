// Descriptives, batch S3 (job stats-g1-s3, 9 Dec 2026), in the built page (Tally.html), Chromium 1366 x 768: spread tests, spread against level, outlier
// flags and the assumption report, from a pasted sheet; every number is compared with the engine's answer for the same data.
// Run from tally/: node build.mjs && node --test tests/descriptives-g1-s3-page.test.mjs     (G1_SHOTS=1 saves screenshots)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from '../engine/results/index.mjs';
import { dashFirst } from './start-dashboard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'stats-g1-s3-2026-12-09', 'shots');
const { chromium } = createRequire(import.meta.url)('playwright');
const E = await load();
const A = [1.2, 1.4, 1.1, 1.5, 1.3, 9.0, 1.25, 1.35], B = [2.1, 2.5, 2.2, 2.9, 3.1, 2.4], C = [5, 7, 6, 9, 8, 12, 4];
const shot = async (p, name, key) => { if (process.env.G1_SHOTS !== '1') return; if (key) await p.locator(`[data-extra="${key}"]`).first().scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, name) }); };
const WIDE = ['A\tB\tC', ...Array.from({ length: 8 }, (_, i) => [A[i], B[i] ?? '', C[i] ?? ''].join('\t'))].join('\n');
const grp = (vs, names = 'ABC') => vs.map((v, i) => ({ name: names[i], values: v }));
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
const tick = async (p, k) => {
  if (!(await p.evaluate(() => document.querySelector('#qpane details.ds-more').open))) await p.click('#qpane summary');
  await p.check(`#qpane [data-opt="${k}"]`);
  await p.waitForFunction(k2 => { const e = document.querySelector(`#qpane [data-opt="${k2}"]`); return e && e.checked; }, k);
};
const extra = (p, key, root = '#qpane') => p.evaluate(([k, r]) => { const x = document.querySelector(`${r} [data-extra="${k}"]`); return x ? [...x.querySelectorAll('tr')].map(tr => [...tr.cells].map(c => c.textContent)) : null; }, [key, root]);

test('everything is off by default and grouped in More options', async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b, WIDE);
    for (const k of ['sp_bf', 'sp_lev', 'sp_bart', 'sp_bon', 'sp_lvl', 'ou_hamp', 'ou_grubbs', 'ou_rout', 'ou_dixon', 'assump']) assert.equal(await p.locator(`#qpane [data-opt="${k}"]`).isChecked(), false, k);
    assert.equal(await p.locator('#qpane [data-extra]').count(), 0);
    await p.click('#qpane summary');
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#qpane details.ds-more legend')].map(l => l.textContent)), ['Spread', 'Outliers', 'Assumptions', 'Tables from the datasheet']);
    await shot(p, '0-more-options.png');
  } finally { await b.close(); }
});

test('spread tests, spread against level, flags and assumption report on a wide sheet with groups of different size', async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b, WIDE);
    for (const k of ['sp_bf', 'sp_lev', 'sp_bart']) await tick(p, k);
    await p.waitForSelector('#qpane [data-extra="spread"] table');
    const bf = E.brown_forsythe_spread(grp([A, B, C])), lv = E.levene(grp([A, B, C])), ba = E.bartlett(grp([A, B, C])), P = x => x.toPrecision(2);
    const rs = await extra(p, 'spread');
    assert.deepEqual(rs.slice(0, 1), [['Test', 'Result']]);
    assert.deepEqual(rs[1], ['Brown-Forsythe', `F = ${bf.test.value.toFixed(2)}, df = 2, 18, P = ${P(bf.test.p)}`]);
    assert.deepEqual(rs[2], ['Levene', `F = ${lv.test.value.toFixed(2)}, df = 2, 18, P = ${P(lv.test.p)}`]);
    assert.deepEqual(rs[3], ['Bartlett', `K² = ${ba.test.value.toFixed(2)}, df = 2, P = ${P(ba.test.p)}`]);
    await shot(p, '1-spread-tests.png', 'spread');
    await tick(p, 'sp_lvl');
    await p.waitForSelector('#qpane .ds-fig[data-kind="sp_lvl"] svg');
    const sl = E.spread_versus_level(grp([A, B, C])), t = await extra(p, 'sp_lvl');
    assert.deepEqual(t[3], ['C', sl.groups[2].level.toFixed(3), sl.groups[2].spread.toFixed(3)]);
    assert.equal(await p.locator('#qpane .ds-fig[data-kind="sp_lvl"] figcaption').textContent(), `n = 8, 6, 7; slope ${sl.slope.toFixed(2)}; suggested power ${sl.power.toFixed(2)}`);
    await shot(p, '2-spread-level.png', 'sp_lvl');
    for (const k of ['ou_hamp', 'ou_grubbs', 'ou_rout', 'ou_dixon']) await tick(p, k);
    await p.waitForSelector('#qpane [data-extra="outliers"] table');
    const o = await extra(p, 'outliers');
    assert.deepEqual(o[0], ['Group', 'Row', 'Value', 'Hampel', 'Grubbs', 'ROUT', 'Dixon']);
    assert.deepEqual(o[1].slice(0, 3), ['A', '6', '9.00']); assert.equal(o[1][5], '\u2713');
    assert.equal(o.length, 2, 'one row for the one flagged value, a column for each method');
    await shot(p, '3-outliers.png', 'outliers');
    await tick(p, 'assump');
    await p.waitForSelector('#qpane [data-extra="assump"] table');
    const a = await extra(p, 'assump');
    assert.deepEqual(a[0], ['Check', 'Outcome']);
    assert.deepEqual(a.find(r => r[0] === 'Brown-Forsythe, equal spread').slice(1), [`F = ${bf.test.value.toFixed(2)}, P = ${P(bf.test.p)}; no difference in spread detected (alpha 0.05)`]);
    assert.equal(a.find(r => r[0] === 'Shapiro-Wilk, A')[1], 'Not run, fewer than 12 values');
    assert.ok(await p.evaluate(() => { const q = document.querySelector('#qpane'); return q.scrollWidth <= q.clientWidth + 1; }), 'the pane does not scroll sideways');
    await shot(p, '4-assumptions.png', 'assump');
    /* Result page and Report: tables, figure, methods, results */
    await p.evaluate(() => window.TallyShell.go('result'));
    await p.waitForSelector('#result [data-extra="outliers"] table');
    assert.ok(await extra(p, 'spread', '#result'));
    assert.equal(await p.locator('#result .ds-fig[data-kind="sp_lvl"] svg').count(), 1);
    const room = await p.evaluate(() => { const t = document.querySelector('#result [data-extra="sp_lvl"] table'), c = t.querySelector('caption'); return { w: t.getBoundingClientRect().width, lines: Math.round(c.getBoundingClientRect().height / parseFloat(getComputedStyle(c).lineHeight || 20)) }; });
    assert.ok(room.w >= 400, 'the spread-and-level table has room: ' + room.w); assert.equal(room.lines, 1, 'its title is on one line');
    await shot(p, '5-result.png');
    await p.evaluate(() => window.TallyShell.go('report'));
    await p.waitForSelector('.ds-report .ds-methods');
    const rep = await p.evaluate(() => document.querySelector('.ds-report').innerText);
    assert.match(rep, /Brown-Forsythe test \(Levene's test about the median\)/);
    assert.match(rep, /The tests of equal spread are in Table 2\. The spread and level of each group are in Table 3\. Values flagged: 1, listed in Table 4\. The assumption checks are in Table 5\./);
    for (const h of ['Spread. ', 'Outliers. ', 'Assumptions. ']) assert.ok(await p.locator('.ds-report .ds-methods-more', { hasText: h }).count() === 1, h);
    assert.match(rep, /Figure 2\. Spread against level: the natural log of the IQR/);
    assert.ok(!/significant/i.test(rep));
    await shot(p, '6-report.png');
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('a long sheet (group column) gives the same flags with the sheet row', async () => {
  const b = await chromium.launch();
  try {
    const text = ['Group\tValue', ...A.map(v => `A\t${v}`), ...B.map(v => `B\t${v}`)].join('\n');
    const p = await start(b, text);
    await tick(p, 'ou_grubbs'); await tick(p, 'sp_bon');
    await p.waitForSelector('#qpane [data-extra="outliers"] table');
    const o = await extra(p, 'outliers'), r = E.two_variances({ x: A, y: B });
    assert.deepEqual(o[1].slice(0, 4), ['A', '6', '9.00', o[1][3]]); assert.match(o[1][3], /^G = /);
    assert.deepEqual((await extra(p, 'spread'))[1], ['Bonett', `A / B: ratio of variances ${r.ratio.toFixed(2)} (95% CI ${r.bonett.ci[0].toFixed(2)} to ${r.bonett.ci[1].toFixed(2)}), P = ${r.bonett.p.toPrecision(2)}`]);
    assert.deepEqual(p.errors, []);
  } finally { await b.close(); }
});

test('keyboard: Tab reaches every new control, each has a visible label and a focus ring', async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b, WIDE);
    await p.click('#qpane summary');
    const want = ['sp_bf', 'sp_lev', 'sp_bart', 'sp_bon', 'sp_lvl', 'ou_hamp', 'ou_grubbs', 'ou_rout', 'ou_dixon', 'assump'];
    await p.waitForTimeout(800);
    await p.focus('#qpane [data-opt="sp_bf"]');
    const seen = new Set(['sp_bf']), rings = [];
    for (let i = 0; i < 40 && !want.every(k => seen.has(k)); i++) {
      await p.keyboard.press('Tab');
      const info = await p.evaluate(() => { const e = document.activeElement; if (!e || !e.closest('#qpane')) return null; const cs = getComputedStyle(e); return { key: e.dataset.opt || '', ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none' }; });
      if (info && info.key) { seen.add(info.key); rings.push([info.key, info.ring]); } else { await p.waitForTimeout(300); await p.focus('#qpane [data-opt="' + [...seen].pop() + '"]'); }
    }
    for (const k of want) assert.ok(seen.has(k), `Tab reaches ${k}`);
    for (const [k, ring] of rings) assert.ok(ring, `${k} shows a focus ring`);
    const unlabelled = await p.evaluate(() => [...document.querySelectorAll('#qpane [data-opt]')].filter(e => !(e.closest('label') && e.closest('label').textContent.trim().length > 0)).map(e => e.dataset.opt));
    assert.deepEqual(unlabelled, []);
  } finally { await b.close(); }
});

test('a refused check says why in words (a group of one value), and a keyboard focus ring is visible; both photographed', async () => {
  const b = await chromium.launch();
  try {
    const p = await start(b, ['A\tB', ...A.map((v, i) => `${v}\t${i ? '' : 3}`)].join('\n'));
    await tick(p, 'sp_bf'); await tick(p, 'ou_rout');
    await p.waitForSelector('#qpane [data-extra="spread"]');
    assert.match(await p.locator('#qpane [data-extra="spread"]').textContent(), /Not calculated: Every group needs at least 2 values; B has 1\./);
    await shot(p, '8-refused-one-group.png', 'spread');
    await p.focus('#qpane [data-opt="sp_bf"]'); await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement.dataset.opt), 'sp_lev');
    const ring = await p.evaluate(() => { const cs = getComputedStyle(document.activeElement); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none'; });
    assert.ok(ring, 'a focus ring');
    await p.evaluate(() => document.querySelector('#qpane details.ds-more').scrollIntoView());
    await shot(p, '9-focus-ring.png');
  } finally { await b.close(); }
});
