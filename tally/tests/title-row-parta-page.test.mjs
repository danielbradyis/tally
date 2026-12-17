// Part A step 1 (4 Dec 2026), the title row in the built page (Tally.html) at 1280 x 800 and 1440 x 900.
// Daniel, 4 Dec 2026 (tally/docs/design/raw/2026-12-04-daniel-discard-sketch-start-part-a-real-app-session_01UZiJVASpD3iQbLyM1LR9LA.txt):
// "predictive units box, spreadsheet-style Copy, visible Unit row, "?" help in place, and one Done button".
// Run from tally/: npm run build && node --test tests/title-row-parta-page.test.mjs. TR_SHOTS=<folder> saves 01-title-row.png.
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const TRB = ['Mouse ID\tDiet\tWeight day 0 (g)\tWeight day 7 (g)\tWeight day 14 (g)',
  ...Array.from({ length: 8 }, (_, k) => { const i = k + 1; return [`M${String(i).padStart(2, '0')}`, i % 2 ? 'Low fat' : 'High fat', (21 + i * 0.2).toFixed(1), (22 + i * 0.3).toFixed(1), (23 + i * 0.4).toFixed(1)].join('\t'); })].join('\n');
async function open(width = 1440, height = 900) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: process.env.TR_SHOTS ? 2 : 1 }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Mouse diets', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel .rp-card');
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TRB);
  await p.waitForSelector('#data .glab .lrow');
  return { b, p, errors };
}
const openCol = (p, c) => p.click(`#data .gh[data-c="${c}"] .n`);
const unitVal = (p, c) => p.evaluate(c => window.TallyApp.table().meta.cols[c].unit || '', c);

test('the Unit row is visible at once for a measurement column, with no choice of "A measurement" first', async () => {
  const { b, p, errors } = await open();
  try {
    await openCol(p, 2); await p.waitForTimeout(60);
    assert.equal(await p.locator('#data .glab .lc.open [data-k="unit"]').count(), 1);
    assert.equal(await p.evaluate(() => window.TallyApp.table().meta.cols[2].info?.holds || ''), '', 'nothing was chosen');
    await openCol(p, 1); await p.waitForTimeout(60);
    assert.equal(await p.locator('#data .glab .lc.open [data-k="unit"]').count(), 0, 'a column of words has no Unit row');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('typing in Unit opens a list with real characters; a pick fills the box and the column', async () => {
  const { b, p, errors } = await open();
  try {
    await openCol(p, 3); await p.waitForTimeout(60);
    const box = '#data .glab .lc.open [data-k="unit"]';
    await p.fill(box, ''); await p.type(box, 'um');
    assert.equal((await p.locator('#data .glab .lsug li').first().textContent()), 'µm');
    assert.equal(await p.evaluate(() => { const r = document.querySelector('#data .glab .lsug li').getBoundingClientRect(); return document.elementFromPoint(r.left + 5, r.top + r.height / 2).tagName; }), 'LI', 'the list is on top of the rows below, not under them');
    await p.fill(box, 'mL-1');
    assert.equal((await p.locator('#data .glab .lsug li').first().textContent()), 'mL⁻¹');
    await p.fill(box, 'degC');
    await p.locator('#data .glab .lsug li').first().dispatchEvent('pointerdown');
    await p.waitForTimeout(60);
    assert.equal(await unitVal(p, 3), '°C');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('select columns, type once: all selected get it, in grey, and one Undo takes it back; Copy to all and Copy to selected stay', async () => {
  const { b, p, errors } = await open();
  try {
    const before = [await unitVal(p, 3), await unitVal(p, 4)];
    await openCol(p, 2); await p.click('#data .gh[data-c="3"] .n', { modifiers: ['Control'] }); await p.click('#data .gh[data-c="4"] .n', { modifiers: ['Control'] });
    await p.fill('#data .glab .lc.open [data-k="unit"]', 'kg'); await p.keyboard.press('Tab'); await p.waitForTimeout(80);
    assert.deepEqual([await unitVal(p, 2), await unitVal(p, 3), await unitVal(p, 4)], ['kg', 'kg', 'kg']);
    assert.deepEqual(await p.evaluate(() => [3, 4].map(c => window.TallySheet.label(window.TallyApp.table(), c, 'unit').copied)), [true, true]);
    assert.equal(await p.locator('#data .lall [data-act=all]').count(), 1); assert.equal(await p.locator('#data .lall [data-act=selected]').count(), 1);   // 5 Dec 2026: beside the ticks (Daniel: "move the Copy / Copy selected buttons right beside the toggle ticks")
    await p.evaluate(() => window.Grid.undo()); await p.waitForTimeout(60);
    assert.deepEqual([await unitVal(p, 3), await unitVal(p, 4)], before, 'one Undo takes the typed unit back from all');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('"?" beside a field opens a grey example in place, and closes again', async () => {
  const { b, p, errors } = await open();
  try {
    const q = '#data .glab .lrow[data-k="one"] .lq';
    assert.equal(await p.locator('#data .glab .lex').count(), 0);
    await p.click(q);
    const r = await p.evaluate(() => { const e = document.querySelector('#data .glab .lrow[data-k="one"] .lex'), cs = getComputedStyle(e); return { text: e.textContent, grey: cs.color, px: parseFloat(cs.fontSize) }; });
    assert.match(r.text, /^Such as /); assert.equal(r.grey, 'rgb(29, 43, 58)', 'changed 8 Dec 2026: in the text colour, in a tinted box (Daniel: the "?" showed no text he could see)'); assert.ok(r.px >= 13);
    await p.click(q); assert.equal(await p.locator('#data .glab .lex').count(), 0);
    await p.click('#data .glab .lc.open [data-k="one"]'); await p.keyboard.press('F1');
    assert.equal(await p.locator('#data .glab .lrow[data-k="one"] .lex').count(), 1, 'F1 in a box is the keyboard way to the question mark');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('one Done, in a quiet footer under the sheet, closes the labels', async () => {
  const { b, p, errors } = await open();
  try {
    assert.equal(await p.locator('#data [data-act=done]').count(), 1);
    const r = await p.evaluate(() => { const d = document.querySelector('#data .glfoot [data-act=done]'), w = document.querySelector('#data .gwrap'); return { below: d.getBoundingClientRect().top >= w.getBoundingClientRect().bottom, bg: getComputedStyle(d).backgroundColor }; });
    assert.deepEqual(r, { below: true, bg: 'rgba(0, 0, 0, 0)' });
    await p.click('#data .glfoot [data-act=done]'); await p.waitForTimeout(60);
    assert.equal(await p.locator('#data [data-act=done]').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('the bar stays on one line at 1280 px, with the panel open and folded', async () => {
  const { b, p, errors } = await open(1280, 800);
  try {
    for (const fold of [false, true]) {
      if (fold) await p.click('#data .glab .lc.open [data-k="one"]');
      await p.waitForTimeout(80);
      const r = await p.evaluate(() => { const bar = document.querySelector('#data .glbar'), tops = [...bar.children].map(e => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)); return { oneLine: Math.max(...tops) - Math.min(...tops) < 4, h: bar.getBoundingClientRect().height, fits: bar.scrollWidth <= bar.clientWidth + 1 }; });
      assert.deepEqual([r.oneLine, r.fits], [true, true], `fold ${fold}: ${JSON.stringify(r)}`);
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('screenshot: the sheet with the Unit row and the predictive list open', { skip: !process.env.TR_SHOTS }, async () => {
  const { b, p } = await open();
  try {
    await openCol(p, 2); await p.waitForTimeout(60);
    const box = '#data .glab .lc.open [data-k="unit"]';
    await p.fill(box, ''); await p.type(box, 'm'); await p.waitForTimeout(60);
    await p.screenshot({ path: path.join(process.env.TR_SHOTS, '01-title-row.png') });
  } finally { await b.close(); }
});
