// The Name box, the fx formula bar, row drag-selection and corner select-all in the built page (Tally.html), in Chromium.
// The bar writes only to the cell it was loaded for, and only when the user typed (two data-loss bugs, 10 Dec 2026).
// Run from tally/: node build.mjs && node --test tests/formula-bar-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE, chromium } from './browse-helpers.mjs';
import { dashFirst } from './start-dashboard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(here, '..', 'docs', 'jobs', 'ux-formula-bar-2026-12-10');
const sheet = () => ({ name: 'worms', rows: 6, cols: [
  { name: 'Worm', cells: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'] },
  { name: 'Diet', cells: ['Leaf', 'Leaf', 'Leaf', 'Pellet', 'Pellet', 'Pellet'] },
  { name: 'Mass', cells: ['1.2', '1.4', '1.1', '2.0', '2.3', '1.9'] }] });

async function open() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(t => { window.TallyApp.setTable(t, 'new'); window.TallyApp.show('data'); }, sheet());
  await p.waitForSelector('#data .gwrap .gc');
  return { b, p };
}
const cell = (p, r, c) => p.evaluate(([r, c]) => window.TallyApp.table().cols[c].cells[r], [r, c]);
const pick = (p, r, c, o) => p.click(`#data .gc[data-r="${r}"][data-c="${c}"]`, o);
const BAR = '#data .gf-in', REF = '#data .gf-ref';
/* the new sheet is padded with blank columns and rows; whole rows and select-all reach the table's last column and row */
const last = p => p.evaluate(() => { const t = window.TallyApp.table(); let s = '', n = t.cols.length - 1; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return [s, t.rows]; });

test('typed in the bar for A1, then a click on B2: A1 gets the text, B2 is unchanged', async () => {
  const { b, p } = await open();
  try {
    await pick(p, 0, 0); await p.click(BAR); await p.fill(BAR, 'Z9');
    await pick(p, 1, 1);
    assert.equal(await cell(p, 0, 0), 'Z9'); assert.equal(await cell(p, 1, 1), 'Leaf');
    assert.equal(await p.inputValue(BAR), 'Leaf', 'the bar shows the new cell');
    await p.keyboard.press('Control+z');
    assert.equal(await cell(p, 0, 0), 'W1', 'undo restores A1');
  } finally { await b.close(); }
});

test('the bar focused on A1 without typing, then a click on B2: nothing changes', async () => {
  const { b, p } = await open();
  try {
    await pick(p, 0, 0); await p.click(BAR);
    await pick(p, 1, 1);
    assert.equal(await cell(p, 0, 0), 'W1'); assert.equal(await cell(p, 1, 1), 'Leaf');
  } finally { await b.close(); }
});

test('Enter commits to A1 only; A2 is unchanged and becomes the selected cell', async () => {
  const { b, p } = await open();
  try {
    await pick(p, 0, 0); await p.click(BAR); await p.fill(BAR, 'Z9'); await p.keyboard.press('Enter');
    assert.equal(await cell(p, 0, 0), 'Z9'); assert.equal(await cell(p, 1, 0), 'W2');
    assert.equal(await p.textContent(REF), 'A2'); assert.equal(await p.inputValue(BAR), 'W2');
  } finally { await b.close(); }
});

test('Escape cancels: the cell keeps its text and the bar shows it again', async () => {
  const { b, p } = await open();
  try {
    await pick(p, 0, 2); await p.click(BAR); await p.fill(BAR, '99'); await p.keyboard.press('Escape');
    assert.equal(await cell(p, 0, 2), '1.2'); assert.equal(await p.inputValue(BAR), '1.2');
    await pick(p, 2, 2);
    assert.equal(await cell(p, 0, 2), '1.2', 'nothing written after Escape');
  } finally { await b.close(); }
});

test('the Name box shows the cell and the range', async () => {
  const { b, p } = await open();
  try {
    await pick(p, 1, 1); assert.equal(await p.textContent(REF), 'B2');
    await pick(p, 3, 2, { modifiers: ['Shift'] }); assert.equal(await p.textContent(REF), 'B2:C4');
    await pick(p, 4, 2);
    await p.screenshot({ path: path.join(SHOTS, 'formula-bar-name-box.png') });
  } finally { await b.close(); }
});

test('a drag down the row numbers selects whole rows', async () => {
  const { b, p } = await open();
  try {
    const mid = r => p.evaluate(r => { const x = document.querySelector(`#data .gn[data-r="${r}"]`).getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2]; }, r);
    const a = await mid(1), z = await mid(3);
    await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(z[0], z[1], { steps: 5 }); await p.mouse.up();
    const [lc] = await last(p);
    assert.equal(await p.textContent(REF), `A2:${lc}4`);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#data .gn.sel-row').length), 3);
    await p.screenshot({ path: path.join(SHOTS, 'rows-selected-by-drag.png') });
  } finally { await b.close(); }
});

test('the corner selects every cell', async () => {
  const { b, p } = await open();
  try {
    await pick(p, 2, 1);
    const box = await p.evaluate(() => { const x = document.querySelector('#data .gcorner').getBoundingClientRect(); return [x.left + 3, x.top + 3]; });
    await p.mouse.click(...box);
    const [lc, n] = await last(p);
    assert.equal(await p.textContent(REF), `A1:${lc}${n}`);
  } finally { await b.close(); }
});
