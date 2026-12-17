// Column-header selection in the built page (Tally.html), in Chromium: press the A header and drag to C selects A to C,
// shift-click extends, the keyboard still moves the selection; the add buttons are compact with full accessible names.
// Run from tally/: node build.mjs && node --test tests/grid-header-select-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dashFirst } from './start-dashboard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'ux-grid-header-2026-12-10');
const { chromium } = createRequire(import.meta.url)('playwright');

const table = () => ({ name: 'five', rows: 6, cols: ['A', 'B', 'C', 'D', 'E'].map((n, j) => ({ name: n, cells: Array.from({ length: 6 }, (_, r) => String(r * 5 + j)) })) });
async function open() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(t => { window.TallyApp.setTable(t, 'new'); window.TallyApp.show('data'); }, table());
  await p.waitForSelector('#data .gwrap .gc');
  return { b, p };
}
const lit = p => p.evaluate(() => [...document.querySelectorAll('#data .ghead .gh[data-c]')].filter(h => h.classList.contains('sel-col')).map(h => +h.dataset.c));
const centre = (p, c) => p.evaluate(c => { const r = document.querySelector(`#data .ghead .gh[data-c="${c}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 6 }; }, c);

test('press the A header and drag to C: columns A to C are selected', async () => {
  const { b, p } = await open();
  try {
    const a = await centre(p, 0), c = await centre(p, 2);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(c.x, c.y, { steps: 6 }); await p.mouse.up();
    assert.deepEqual(await lit(p), [0, 1, 2]);
    await p.screenshot({ path: path.join(SHOTS, 'three-columns-by-drag.png') });
    const d = await centre(p, 3);
    await p.mouse.move(d.x, d.y); await p.mouse.up();
    assert.deepEqual(await lit(p), [0, 1, 2], 'after release, moving over another header changes nothing');
  } finally { await b.close(); }
});

test('shift-click extends from the pressed header; a plain click starts again', async () => {
  const { b, p } = await open();
  try {
    const b1 = await centre(p, 1), d = await centre(p, 3);
    await p.mouse.click(b1.x, b1.y);
    assert.deepEqual(await lit(p), [1]);
    await p.keyboard.down('Shift'); await p.mouse.click(d.x, d.y); await p.keyboard.up('Shift');
    assert.deepEqual(await lit(p), [1, 2, 3]);
    await p.mouse.click(b1.x, b1.y);
    assert.deepEqual(await lit(p), [1]);
  } finally { await b.close(); }
});

test('the keyboard still moves and extends the selection after a header press', async () => {
  const { b, p } = await open();
  try {
    const a = await centre(p, 0);
    await p.mouse.click(a.x, a.y);
    await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('Shift+ArrowRight');
    assert.deepEqual(await lit(p), [0, 1, 2]);
    await p.keyboard.press('ArrowRight');
    const one = await lit(p);
    assert.equal(one.length, 1, 'a plain arrow collapses to one column: ' + one);
  } finally { await b.close(); }
});

test('the add buttons are compact, with the full words as name and tooltip', async () => {
  const { b, p } = await open();
  try {
    const r = await p.evaluate(() => [...document.querySelectorAll('#data .gtools .gadd')].map(e => [e.textContent, e.getAttribute('aria-label'), e.title]));
    assert.deepEqual(r, [['+ Rows', 'Add 10 rows', 'Add 10 rows'], ['+ Col', 'Add a column', 'Add a column']]);
    assert.equal(await p.getByRole('button', { name: 'Add 10 rows' }).count(), 1);
    assert.equal(await p.getByRole('button', { name: 'Add a column' }).count(), 1);
    await p.locator('#data .gtools').screenshot({ path: path.join(SHOTS, 'toolbar-buttons-strip.png') });
    await p.screenshot({ path: path.join(SHOTS, 'toolbar-buttons.png') });
  } finally { await b.close(); }
});
