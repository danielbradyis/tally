// The figure page in Chromium: the ... menu, Undo and Redo, the grid. Builds the page first.
// Needs Playwright (npm i --no-save playwright; npx playwright install chromium). MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../../../../tests/start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { here } from './load.mjs';

let chromium = null;
for (const from of [import.meta.url, '/opt/node-tools/x.js']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* next */ } }
execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'ignore' });
const url = pathToFileURL(path.join(here, 'figure-page.html')).href;

async function open(hash = '') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await (await dashFirst(p)).goto(url + hash);
  return { b, p, errors };
}
const skip = chromium ? false : 'Playwright is not installed';

test('the ... menu: New figure, Undo, Redo, Escape', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('.more');
    assert.ok(await p.isVisible('.menu'));
    await p.click('.menu >> text=New figure');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures.length), 2);
    assert.match(await p.textContent('.cap b'), /^Figure 2\. Silk productivity of silkworm larvae on three diets\.$/);
    await p.click('.foot >> text=Undo');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures.length), 1);
    await p.click('.foot >> text=Redo');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures.length), 2);
    await p.click('.more'); await p.keyboard.press('Escape');
    assert.equal(await p.isVisible('.menu'), false);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Grid shows a guide through each panel\'s 0,0; the start-up address is checked', { skip }, async () => {
  const { b, p, errors } = await open('#view=%3Cscript%3E&tab=nope&zoom=12345&menu');
  try {
    assert.equal(await p.evaluate(() => window.figurePage.ui.view), 'screen');
    assert.equal(await p.evaluate(() => window.figurePage.ui.tab), 'graph');
    await p.click('.menu >> text=Grid');
    assert.equal(await p.locator('.guides line.o').count(), 4, 'a cross at each of the two origins');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Reset: two steps, Cancel keeps everything, Reset leaves nothing to undo', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('.more'); await p.click('.menu >> text=Grid');
    await p.click('.menu >> text=New figure');
    await p.click('.more'); await p.click('.menu >> text=Figure 2'); await p.click('.menu >> .sub >> text=Figure 1');
    await p.click('.more'); await p.click('.menu >> text=Lock origin');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures[0].layout.lockOrigin), true);
    await p.click('.more'); await p.click('.menu >> text=Reset figure');
    assert.equal(await p.textContent('.dlg h3'), 'Reset Figure 1?');
    assert.equal(await p.isDisabled('.dlg .acts >> text=Reset figure'), true, 'not until the box is ticked');
    await p.click('.dlg >> text=Cancel');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures[0].layout.lockOrigin), true, 'Cancel changes nothing');
    await p.click('.more'); await p.click('.menu >> text=Reset figure');
    await p.check('#tfp-sure');
    await p.click('.dlg .acts >> text=Reset figure');
    const st = await p.evaluate(() => window.figurePage.state);
    assert.equal(st.figures[0].layout.lockOrigin, undefined);
    assert.equal(st.figures.length, 2, 'only this figure is reset');
    assert.equal(await p.isDisabled('.foot >> text=Undo'), true);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('right panel: each control changes the figure; one style for all panels; Table, Duplicate, Copy and Paste format', { skip }, async () => {
  const { b, p, errors } = await open();
  try {
    const sizes = () => p.evaluate(() => [...document.querySelectorAll('.fig svg.g [data-el="y-labels"] text')].map(t => +t.getAttribute('font-size')));
    await p.click('.tabs >> text=Page & Looks');   // Text moved to Page & Looks (job figure-fix, 5 Dec 2026)
    await p.fill('[aria-label="Text"]', '9'); await p.press('[aria-label="Text"]', 'Enter');
    assert.ok((await sizes()).every(s => Math.abs(s - 9) < 0.01), 'tick numbers 9 pt in both panels');
    await p.click('.fig [data-el="figure"][data-item="1"]', { position: { x: 4, y: 4 } });   // the corner: with the y title no longer grown (Daniel 1 Dec) a point lay under the centre
    await p.click('.tabs >> text=Graph & Stats');   // job figure-fix, 5 Dec 2026
    await p.click('[data-graph="box"]');   // the graph picker replaced the Graph list; three groups: box under Other graphs (job figure-fix, 5 Dec 2026)
    const st = await p.evaluate(() => window.figurePage.state.figures[0]);
    assert.equal(st.panels[1].d.graph, 'box'); assert.equal(st.panels[0].d.graph, 'dots');
    await p.click('.tabs >> text=Page & Looks');   // Key is on Page & Looks (Daniel, 4 Dec 2026)
    await p.click('[aria-label="Key"]');
    await p.click('.tabs >> text=Axes & Labels');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures[0].key.show), true);
    await p.click('[aria-label="Caption"]');
    assert.equal(await p.locator('.cap').count(), 0);
    await p.click('.tbar >> text=Table');
    assert.equal(await p.locator('table.nums tbody tr:not(.sub)').count(), 6, 'three diets in each of two panels');
    await p.click('.tbar >> text=Copy format');
    await p.click('.tbar >> text=Duplicate');
    assert.equal(await p.evaluate(() => window.figurePage.state.figures.length), 2);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Axes: range, ticks and decimals reach the axis; a range that hides values is refused; Share y axis', { skip }, async () => {
  const { b, p, errors } = await open('#tab=axes&panel=1');
  try {
    const labels = i => p.evaluate(k => [...document.querySelectorAll(`.fig [data-el="figure"][data-item="${k}"] [data-el="y-labels"] text`)].map(t => t.textContent), i);
    /* cocoon weight's axis starts at 1.5 since 5 Dec 2026 (Daniel: "your y-axis starts at 1.6 and there's a value on 1.6, so it should not start at 1.6 but 1.5") */
    assert.deepEqual(await labels(1), ['1.5', '1.6', '1.7', '1.8', '1.9', '2.0']);
    await p.fill('[aria-label="Decimals"]', '2'); await p.press('[aria-label="Decimals"]', 'Enter');
    assert.equal((await labels(1))[0], '1.50');
    await p.fill('[aria-label="Axis start"]', '1.7'); await p.press('[aria-label="Axis start"]', 'Enter');
    assert.match(await p.textContent('.stat'), /would hide some values/);
    assert.equal((await labels(1))[0], '1.50', 'the figure is as before');
    assert.equal(await p.isDisabled('[aria-label="Share y axis"]'), true, 'no other panel measures cocoon weight');
    await p.click('.tabs >> text=Graph'); await p.selectOption('[aria-label="Measure"]', 'silk');
    await p.click('.tabs >> text=Axes');
    await p.fill('[aria-label="Axis end"]', '20'); await p.press('[aria-label="Axis end"]', 'Enter');
    await p.click('[aria-label="Share y axis"]');
    const [a, c] = [await labels(0), await labels(1)];
    assert.deepEqual(a, c, 'one y axis for both');
    assert.equal(a[a.length - 1], '20.00');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Break: switching it on draws the break (G-3); a break that would hide values is taken back', { skip }, async () => {
  const { b, p, errors } = await open('#tab=axes&panel=1');
  try {
    await p.click('[aria-label="Break"]');
    assert.equal(await p.locator('.fig [data-el="figure"][data-item="1"] [data-el="axis-break"]').count(), 1);
    /* cocoon weight's axis starts at 1.5 since 5 Dec 2026 (Daniel: "your y-axis starts at 1.6 and there's a value on 1.6, so it should not start at 1.6 but 1.5") */
    assert.equal(await p.inputValue('[aria-label="Break to"]'), '1.5');
    await p.fill('[aria-label="Break to"]', '1.7'); await p.press('[aria-label="Break to"]', 'Enter');
    assert.match(await p.textContent('.stat'), /would hide some values/);
    assert.equal(await p.inputValue('[aria-label="Break to"]'), '1.5');
    await p.click('[aria-label="Break"]');
    assert.equal(await p.locator('[data-el="axis-break"]').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Page tab: layout 2 x 2, add a panel in the empty cell, then a single column', { skip }, async () => {
  const { b, p, errors } = await open('#tab=page');
  try {
    await p.fill('[aria-label="Rows"]', '2'); await p.press('[aria-label="Rows"]', 'Enter');
    await p.fill('[aria-label="Columns"]', '2'); await p.press('[aria-label="Columns"]', 'Enter');
    await p.selectOption('[aria-label="Empty cell"]', 'shell');
    assert.equal(await p.locator('.fig [data-el="figure"]').count(), 3);
    await p.selectOption('[aria-label="Size"]', '89');
    await p.fill('[aria-label="Columns"]', '1'); await p.press('[aria-label="Columns"]', 'Enter');
    const st = await p.evaluate(() => window.figurePage.state.figures[0]);
    assert.equal(st.layout.width, 89); assert.equal(st.panels.length, 2, 'a 2 x 1 grid keeps two panels');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('A4 page view (G-5): the figure drawn at the page width, caption below, footer; the figure record keeps its own width', { skip }, async () => {
  const { b, p, errors } = await open('#view=a4&tab=page');
  try {
    assert.equal(await p.locator('.sheetp').count(), 1);
    assert.equal(await p.getAttribute('.sheetp .fig svg.g', 'width'), '170mm');
    assert.equal(await p.locator('.sheetp .fig [data-el="figure"]').count(), 2, 'A and B side by side on the full row');
    assert.match(await p.textContent('.pfoot'), /Silkworm diets\s*Page 1 of 1/);
    await p.selectOption('[aria-label="Figure width"]', '89');
    assert.equal(await p.getAttribute('.sheetp .fig svg.g', 'width'), '89mm');
    assert.equal(await p.locator('.sheetp .fig [data-el="figure"]').count(), 2, 'one column: B goes under A');
    await p.selectOption('[aria-label="Caption"]', 'none');
    assert.equal(await p.locator('.sheetp .pcap').count(), 0);
    assert.equal(await p.evaluate(() => window.figurePage.state.figures[0].layout.width), 89);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Publication view (G-6): a journal page, the figure at one column (89 mm) with the journal text size, or across both', { skip }, async () => {
  const { b, p, errors } = await open('#view=publication&tab=page');
  try {
    assert.equal(await p.getAttribute('.sheetp .fig svg.g', 'width'), '89mm');
    const tick = () => p.evaluate(() => +document.querySelector('.sheetp [data-el="y-labels"] text').getAttribute('font-size'));
    assert.equal(await tick(), 11);
    await p.fill('[aria-label="Text size"]', '8'); await p.press('[aria-label="Text size"]', 'Enter');
    assert.equal(await tick(), 8);
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.sheetp .pcap i')).display), 'inline', 'the italic P stays in the sentence');
    await p.selectOption('[aria-label="Figure width"]', 'two');
    assert.equal(await p.getAttribute('.sheetp .fig svg.g', 'width'), '183mm');
    const sheet = await p.locator('.sheetp').boundingBox(), cap = await p.locator('.sheetp .pcap').boundingBox();
    assert.ok(cap.y + cap.height <= sheet.y + sheet.height, 'the caption is on the page');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
