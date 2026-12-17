// The data grid in the built page (Tally.html), in Chromium: the header and the row numbers stay in view when the
// sheet is scrolled, and the selection line shows count, sum, mean and SD as R gives them (selection-refs.json).
// Run from tally/: npm run test:grid-page   (builds first)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const REFS = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'sheet-basics', 'selection-refs.json'), 'utf8'));
const { chromium } = createRequire(import.meta.url)('playwright');

async function open(table) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(t => { window.TallyApp.setTable(t, 'new'); window.TallyApp.show('data'); }, table);
  await p.waitForSelector('#data .gwrap .gc');
  return { b, p };
}
const big = () => ({ name: 'wide', rows: 300, cols: Array.from({ length: 40 }, (_, j) => ({ name: `M${j + 1}`, cells: Array.from({ length: 300 }, (_, r) => String(r * 40 + j)) })) });
const frame = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

test('scrolled right and down, the header and the row numbers stay in view', async () => {
  const { b, p } = await open(big());
  try {
    await p.evaluate(() => { const w = document.querySelector('#data .gwrap'); w.scrollTop = 3000; w.scrollLeft = 2000; });
    await frame(p);
    const r = await p.evaluate(() => {
      const wr = document.querySelector('#data .gwrap'), b0 = wr.getBoundingClientRect(), w = { top: b0.top + wr.clientTop, left: b0.left + wr.clientLeft, right: b0.left + wr.clientLeft + wr.clientWidth }, box = s => document.querySelector(s).getBoundingClientRect();
      const top = Math.floor(document.querySelector('#data .gwrap').scrollTop / document.querySelector('#data .grow').offsetHeight) + 3;
      const row = [...document.querySelectorAll('#data .grow')].find(x => x.querySelector(`.gc[data-r="${top}"]`));
      const gn = row.querySelector('.gn').getBoundingClientRect();
      /* the sheet's inner edges (inside its border), where sticky parts stay; where the row's number is written: the row-number column, or (sheet M1) inside the first column's cell */
      const num = [...row.querySelectorAll('.gn, .rn')].find(x => x.textContent.trim() === String(top + 1));
      const nb = num ? num.getBoundingClientRect() : null;
      return { wTop: w.top, wLeft: w.left, wRight: w.right, head: box('#data .ghead').top, corner: box('#data .gcorner').left, gn: gn.left, gnW: gn.width,
        num: nb ? { left: nb.left, right: nb.right } : null };
    });
    assert.ok(Math.abs(r.head - r.wTop) < 1.5, `header top ${r.head} vs sheet top ${r.wTop}`);
    assert.ok(Math.abs(r.corner - r.wLeft) < 1.5, `corner ${r.corner} vs sheet left ${r.wLeft}`);
    assert.ok(Math.abs(r.gn - r.wLeft) < 1.5, `row-number column ${r.gn} vs sheet left ${r.wLeft}`);
    /* FINDING (step 0, 24 Nov): in sheet M1 the row number is drawn inside column A's cell (grid.js:221, class rn) and
       the row-number column is left empty (grid.js:212), so scrolled right the row numbers leave the screen. */
    assert.ok(r.num, 'the row number is drawn');
    assert.ok(r.num.left >= r.wLeft - 0.5 && r.num.right <= r.wRight + 0.5, `row number at ${r.num.left} to ${r.num.right}, sheet ${r.wLeft} to ${r.wRight}`);
  } finally { await b.close(); }
});

for (const [k, ref] of Object.entries(REFS)) {
  test(`selection line matches R: ${k}`, async () => {
    const { b, p } = await open({ name: k, rows: ref.cells.length, cols: [{ name: 'Value', cells: ref.cells }] });
    try {
      await p.click('#data .gc[data-r="0"][data-c="0"]');
      await p.click(`#data .gc[data-r="${ref.cells.length - 1}"][data-c="0"]`, { modifiers: ['Shift'] });
      const [line, want] = await p.evaluate(r => {
        const N = window.Charts.num;
        return [document.querySelector('#data .ginfo').textContent,
          ` · ${r.n} number${r.n === 1 ? '' : 's'}, sum ${N(r.sum)}, mean ${N(r.mean)}${r.n > 1 ? `, SD ${N(r.sd)}` : ''}`];
      }, ref);
      assert.ok(line.endsWith(want), `line "${line}" should end "${want}"`);
    } finally { await b.close(); }
  });
}

/* step 2 (TS-S-26): the keys in the page; the rule itself is tested in grid.test.mjs */
test('Ctrl+Down, Ctrl+Shift+Down, Ctrl+End, Ctrl+Home, Page Down in the page', async () => {
  const cells = ['1', '2', '3', '', '', '6', ...Array.from({ length: 94 }, (_, i) => String(i))];
  const { b, p } = await open({ name: 'k', rows: 100, cols: [{ name: 'A', cells }, { name: 'B', cells: cells.map((_, i) => i === 40 ? 'z' : '') }] });
  try {
    const cur = () => p.evaluate(() => { const c = document.querySelector('#data .gc.cur'); return c ? [+c.dataset.r, +c.dataset.c] : null; });
    const on = () => p.evaluate(() => document.querySelectorAll('#data .gc.on').length);
    await p.click('#data .gc[data-r="0"][data-c="0"]');
    await p.keyboard.press('Control+ArrowDown'); assert.deepEqual(await cur(), [2, 0]);
    await p.keyboard.press('Control+Shift+ArrowDown'); assert.deepEqual(await cur(), [2, 0], 'the active cell stays'); assert.equal(await on(), 4, 'rows 3 to 6 selected');
    await p.keyboard.press('Control+End'); await frame(p);
    assert.deepEqual(await p.evaluate(() => { const c = document.querySelector('#data .gc.cur'); return [+c.dataset.r, +c.dataset.c]; }), [99, 1]);
    await p.keyboard.press('Control+Home'); await frame(p); assert.deepEqual(await cur(), [0, 0]);
    await p.keyboard.press('PageDown'); await frame(p);
    const r = (await cur())[0]; assert.ok(r > 5, `Page Down moved to row ${r + 1}`);
    await p.keyboard.press('PageUp'); await frame(p); assert.deepEqual(await cur(), [0, 0]);
  } finally { await b.close(); }
});

/* step 3 (TS-S-28, TS-S-29): the edge of a header drags and fits; a double-click on the header text still renames */
test('column edge: drag widens, double-click fits the longest value; the name renames (right-click on a titled sheet)', async () => {
  const { b, p } = await open({ name: 'w', rows: 3, cols: [{ name: 'Worm', cells: ['W1', 'W2', 'W3'] }, { name: 'Diet', cells: ['Leaf', 'a much longer label than the rest', 'Pellet'] }, { name: 'C', cells: ['1', '2', '3'] }] });
  try {
    const w = c => p.evaluate(c => document.querySelector(`#data .gh[data-c="${c}"]`).getBoundingClientRect().width, c);
    const w0 = await w(2), z = await p.evaluate(() => { const r = document.querySelector('#data .gh[data-c="2"] .rz').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.move(...z); await p.mouse.down(); await p.mouse.move(z[0] + 60, z[1], { steps: 4 }); await p.mouse.up();
    assert.ok(Math.abs(await w(2) - (w0 + 60)) < 3, `dragged from ${w0} to ${await w(2)}`);
    await p.dblclick('#data .gh[data-c="1"] .rz');
    const fit = await w(1), text = await p.evaluate(() => { const v = [...document.querySelectorAll('#data .gc[data-c="1"] .v')].find(x => x.textContent.startsWith('a much')); return [v.scrollWidth, v.clientWidth]; });
    assert.equal(await p.locator('#data .hedit').count(), 0, 'a double-click on the edge does not rename');
    assert.ok(text[0] <= text[1], `the longest value fits (${text[0]} of ${text[1]} px, column ${fit})`);
    assert.ok(fit < 400, `not wider than it needs (${fit})`);
    await p.keyboard.press('Control+z');
    await p.click('#data .gc[data-r="0"][data-c="0"]'); await p.keyboard.press('Control+z');
    assert.ok(Math.abs(await w(2) - w0) < 1.5, 'both width changes undone');
    /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it": on a titled sheet a double-click on a title opens the title rows, and Rename is on the right-click menu */
    if (await p.evaluate(() => window.TallySheet.titled(window.TallyApp.table()))) { await p.click('#data .gh[data-c="0"] .n', { button: 'right' }); await p.click('text="Rename column"'); } else await p.dblclick('#data .gh[data-c="0"] .n');
    await p.fill('#data .hedit', 'Larva'); await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[0].name), 'Larva');
  } finally { await b.close(); }
});

/* step 4 (TS-S-30): the cells left out are counted on the line */
test('selection line counts the blank and NA cells it leaves out', async () => {
  const ref = REFS.cocoon;
  const { b, p } = await open({ name: 'c', rows: ref.cells.length, cols: [{ name: 'Value', cells: ref.cells }] });
  try {
    await p.click('#data .gc[data-r="0"][data-c="0"]');
    await p.click(`#data .gc[data-r="${ref.cells.length - 1}"][data-c="0"]`, { modifiers: ['Shift'] });
    const line = await p.textContent('#data .ginfo');
    assert.ok(line.includes(' · 1 blank, 1 NA · 6 numbers, '), line);
  } finally { await b.close(); }
});

/* step 5 (TS-S-31): a wrong-kind value is marked in the sheet, its text untouched */
test('wrong-kind values carry a quiet mark and keep their text', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => {
      const t = { name: 'k', rows: 3, cols: [{ name: 'Diet', cells: ['Leaf', 'Leaf', 'leaf '] }, { name: 'Weight (g)', cells: ['1.6', 'heavy', 'NA'] }] };
      window.TallySheet.applyMeta(t, { cols: [{ holds: 'Group' }, { holds: 'Measurement', unit: 'gram (g)' }], marks: {} });
      window.TallyApp.setTable(t, 'new'); window.TallyApp.show('data');
    });
    await p.waitForSelector('#data .gc');
    const odd = await p.evaluate(() => [...document.querySelectorAll('#data .gc.odd')].map(c => [+c.dataset.r, +c.dataset.c, c.querySelector('.v').textContent, c.title]));
    assert.deepEqual(odd.map(x => x.slice(0, 3)), [[1, 1, 'heavy'], [2, 0, 'leaf ']]);
    assert.ok(odd[1][3].includes('Leaf'), odd[1][3]);
    assert.deepEqual(await p.evaluate(() => window.TallyApp.table().cols.map(c => [...c.cells])), [['Leaf', 'Leaf', 'leaf '], ['1.6', 'heavy', 'NA']]);
  } finally { await b.close(); }
});

/* FINDING (step 6 walk-through, 24 Nov): typing "1.99" into a cell stored ".991" (the caret sat before the first
   key, grid.js startEdit), and Enter threw "The node to be removed is no longer a child" (the editor was removed
   twice: once by Enter, again by its own blur). */
test('typing into a cell keeps the keys in order, and Enter saves without an error', async () => {
  const { b, p } = await open({ name: 't', rows: 3, cols: [{ name: 'A', cells: ['', '', ''] }, { name: 'B', cells: ['', '', ''] }] });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  try {
    await p.click('#data .gc[data-r="1"][data-c="1"]');
    await p.keyboard.type('1.99'); await p.keyboard.press('Enter');
    await p.keyboard.type('W12'); await p.keyboard.press('Tab');
    assert.deepEqual(await p.evaluate(() => window.TallyApp.table().cols[1].cells.slice(1, 3)), ['1.99', 'W12']);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
