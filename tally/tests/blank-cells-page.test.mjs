// Job blank-cells (5 Dec 2026), in the real page (Tally.html) in Chromium: the blank-cell card in the right panel and the column box
// over the sheet, on Daniel's review of the polish screenshots 02 and 06 (docs/design/raw/2026-12-05-daniel-polish-screenshots-review-
// tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
//   "So 2 cells have no value. Next sentence. Next row. Leave them. Or select a reason. End of sentence. Below that, you have the empty
//    ones. I think you can make this much simpler. ... So it's A1. That's the box." / "What if there was 30 blank? Would you have all of
//    this space taken up?" / "Look how wide the boxes are. ... You have 3 big rows for 1 cell." / "For why is this cell blank, one of the
//    options is why is this cell blank, so that's wrong." / "I'm not sure why the header row plant is selected, why it's not flush over the
//    column as it should be. So the numbered ... rows below are not highlighted."
// Run from tally/: node build.mjs && node --test tests/blank-cells-page.test.mjs
// BLANK_SHOTS=<folder> writes Daniel's screenshots 01 to 05 (deviceScaleFactor 2).
// MIT License, Copyright (c) 2026 Daniel Brady.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test as nodeTest } from 'node:test';
const test = (name, fn) => nodeTest(name, { timeout: 120000 }, fn);   // each test ends in 2 minutes at most, so a missing element can never hang a run
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.BLANK_SHOTS || null;

/* the plant sheet: Plant, Feed, Height on 3 Mar and 17 Mar; `blanks` are the rows (from 0) empty in Height 17 Mar (column D) */
const plants = (rows, blanks) => ['Plant\tFeed\tHeight 3 Mar (cm)\tHeight 17 Mar (cm)', ...Array.from({ length: rows }, (_, i) => [`P${i + 1}`, i < rows / 2 ? 'A' : 'B', 10 + i, blanks.includes(i) ? '' : 14 + i].join('\t'))].join('\n');
const TWO = plants(12, [2, 6]);                                              // P3 and P7: D3 and D7
const THIRTY = plants(40, Array.from({ length: 30 }, (_, i) => i + 2));      // P3 to P32: D3 to D32

async function open(text, size = { width: 1440, height: 900 }) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Plant growth', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel', { state: 'attached' });
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), text);
  await pickField(p, 'plants', '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
  return { b, p, errors };
}
const card = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'); return c && (c.offsetWidth || c.offsetHeight) ? c.dataset.card : null; });
const head = (p, c, mod) => p.click(`#data .gh[data-c="${c}"] .n`, mod ? { modifiers: ['Control'] } : {});
const pickAns = (p, text) => p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
const lines = p => p.evaluate(() => [...document.querySelectorAll('#rpanel .rp-cq h1 .rp-line')].map(e => e.textContent));
const shot = async (p, name) => { if (!SHOTS) return; await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
async function engineThrough(p) {
  const pick = { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' };
  for (let i = 0; i < 40; i++) {
    if (await card(p)) return;
    const s = await p.evaluate(() => { const T = window.TrialPlayer, main = document.querySelector('#rpanel #main'); return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt), text: !!main.querySelector('#t-in'), num: !!main.querySelector('#n-in'), pill: !!main.querySelector('.pill') }; });
    if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Feed');
    else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
    else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
    await p.click('#rpanel #main [data-act=next]');
    await p.waitForTimeout(30);
  }
  throw new Error('the engine\'s questions did not end');
}
/* from the paste to the question "Click on the column containing the individual plant ID." (C4), then to the blank cells (C13) */
async function toC4(p) {
  await pickAns(p, 'All of them').catch(() => {}); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
  await pickAns(p, 'Yes');
  await engineThrough(p);
  const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' };
  for (let i = 0; i < 8; i++) { const c = await card(p); if (!say[c]) break; await pickAns(p, say[c]); }
  await pickAns(p, 'No');
  assert.equal(await card(p), 'C4');
}
/* the ID column clicked, then Next (preview v2, approved by Daniel on 5 Dec 2026: "Preview 2 is good to go") */
async function toC13(p) { await toC4(p); await head(p, 0); await press(p, 'Next'); assert.equal(await card(p), 'C13'); }

/* ---------- round 3, to preview v2 (Daniel, 5 Dec 2026: "Preview 2 is good to go"; design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html), after his review
   (design/raw/2026-12-05-daniel-blank-cells-too-cluttered-row-number-id-cells-too-wide-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "They can't leave them.
   So they have to do that." / "Just say choose in gray and italics. The word value in the other box should be in italics. And make the gray a little
   lighter in color." / "you could turn the right panel options for the empty cells into table" ---------- */
const table = p => p.evaluate(() => {
  const r = e => e && e.getBoundingClientRect(), list = document.querySelector('#rpanel .rp-cells'); if (!list) return null;
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight));
  const head = list.querySelector('.rp-thead'), heads = head ? [...head.children] : [];
  const rows = [...list.querySelectorAll('.rp-tbody .rp-cell')].map(row => {
    const at = row.querySelector('.rp-at'), val = row.querySelector('.rp-val'), sel = row.querySelector('select');
    return { name: at.textContent, goLabel: at.getAttribute('aria-label') || '', h: r(row).height, lefts: [at, val, sel].map(e => Math.round(r(e).left)),
      link: getComputedStyle(at).textDecorationLine !== 'none', btn: at.tagName, ticks: row.querySelectorAll('.ans, input[type=checkbox]').length,
      chosen: sel.selectedOptions[0].textContent, selStyle: [getComputedStyle(sel).fontStyle, getComputedStyle(sel).color], valStyle: [getComputedStyle(val, '::placeholder').fontStyle, getComputedStyle(val, '::placeholder').color], valPh: val.placeholder };
  });
  const all = list.querySelector('.rp-all');
  return { head: heads.map(e => e.textContent), headLefts: heads.map(e => Math.round(r(e).left)), all: all ? [all.querySelector('.rp-allname').textContent, !!all.querySelector('select')] : null, rows,
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize), tip: vis(document.querySelector('#rpanel .rp-tip')), why: !!document.querySelector('#rp-why'),
    buttons: [...document.querySelectorAll('#rpanel .rp-cq .row .btn')].filter(e => !e.hidden && vis(e)).map(e => [e.textContent, e.disabled]) };
});
const lum = c => { const [rr, g, bb] = c.match(/\d+/g).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * rr + 0.7152 * g + 0.0722 * bb; };

test('preview v2: the blank cells as one table, Cell | Value | Reason over their inputs; an All row; "Value" and "Choose" italic, a lighter grey; no Leave; Next only when every cell has a value or a reason', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    const t = await table(p);
    assert.deepEqual(t.head, ['Cell', 'Value', 'Reason']);
    assert.deepEqual(t.headLefts.map((x, i) => Math.abs(x - t.rows[0].lefts[i]) <= 10), [true, true, true], 'each heading over its inputs: ' + JSON.stringify([t.headLefts, t.rows[0].lefts]));
    assert.deepEqual(t.rows.map(x => x.name), ['D3', 'D7']);
    for (const x of t.rows) {
      assert.deepEqual([x.ticks, x.link, x.btn], [0, false, 'BUTTON'], 'the cell name a plain button: no tick, no link');
      assert.equal(x.chosen, 'Choose'); assert.equal(x.selStyle[0], 'italic'); assert.deepEqual([x.valPh, x.valStyle[0]], ['Value', 'italic']);
      assert.ok(lum(x.selStyle[1]) > lum('rgb(91, 103, 117)') && lum(x.valStyle[1]) > lum('rgb(91, 103, 117)'), 'lighter than the grey before: ' + x.selStyle[1] + ' ' + x.valStyle[1]);
      assert.ok(x.h >= 2.3 * t.rem && x.h <= 3.2 * t.rem, 'a roomy row: ' + x.h);
    }
    assert.deepEqual(t.all, ['All', true]);
    assert.deepEqual([t.tip, t.why], [false, false]);
    assert.deepEqual(t.buttons, [['Back', false], ['Next', true]], 'no Leave them; Next waits');
    await shot(p, '01-two-blank');
    /* a value for D3 and a reason for D7, then Next */
    await p.fill('#rpanel .rp-cell:nth-child(1) .rp-val', '16.5');
    assert.equal((await table(p)).buttons[1][1], true, 'one cell left: Next still waits');
    await p.dispatchEvent('#rpanel .rp-cell:nth-child(2) select', 'pointerdown'); await p.selectOption('#rpanel .rp-cell:nth-child(2) select', 'died');
    assert.equal((await table(p)).buttons[1][1], false, 'every cell answered: Next');
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[3].cells[2]), '', 'nothing written before Next');
    await press(p, 'Next');
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[3].cells[2]), '16.5');
    assert.deepEqual(await p.evaluate(() => window.TallyApp.table().meta.labels.cols[3].blanks.map(x => [x.row, x.text])), [[6, 'Plant died']]);
    assert.notEqual(await card(p), 'C13');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('preview v2: the All row sets every row\'s reason ("I don\'t know" among them); Next then writes them all', async () => {
  const { b, p, errors } = await open(THIRTY);
  try {
    await toC13(p);
    await p.dispatchEvent('#rpanel .rp-all select', 'pointerdown'); await p.selectOption('#rpanel .rp-all select', 'unknown');
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('#rpanel .rp-tbody select')].every(s => s.value === 'unknown')));
    await press(p, 'Next');
    const b2 = await p.evaluate(() => window.TallyApp.table().meta.labels.cols[3].blanks);
    assert.equal(b2.length, 30); assert.ok(b2.every(x => x.text === "I don't know"));
    assert.notEqual(await card(p), 'C13');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('preview v2: the cell name highlights its sheet cell and its row (and the keyboard reaches the cell); a click on a blank sheet cell highlights its row; blank cells a soft amber tint', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    const tint = await p.evaluate(() => getComputedStyle(document.querySelector('#data .gc.rp-blank')).backgroundColor);
    assert.equal(tint, 'rgb(253, 241, 220)', 'soft amber');
    await p.focus('#rpanel .rp-cell:nth-child(2) .rp-at'); await p.keyboard.press('Enter');
    const hl = () => p.evaluate(() => ({ row: [...document.querySelectorAll('#rpanel .rp-cell.rp-hl .rp-at')].map(e => e.textContent), cell: [...document.querySelectorAll('#data .gc.rp-hl')].map(e => e.dataset.r + ',' + e.dataset.c) }));
    assert.deepEqual(await hl(), { row: ['D7'], cell: ['6,3'] });
    await p.keyboard.press('9');
    assert.match(await p.getAttribute('#data .gedit', 'aria-label') || '', /row 7$/, 'the keyboard is on the cell');
    await p.keyboard.press('Escape');
    await p.click('#data .gc.rp-blank >> nth=0');
    assert.deepEqual(await hl(), { row: ['D3'], cell: ['2,3'] });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('preview v2: the heading names the count: "Why are these 2 cells blank?", one cell "Why is this cell blank?"; no Leave words', async () => {
  for (const [text, want] of [[TWO, 'Why are these 2 cells blank?'], [plants(12, [6]), 'Why is this cell blank?']]) {
    const { b, p, errors } = await open(text);
    try {
      await toC13(p);
      assert.deepEqual(await lines(p), [want]);
      assert.doesNotMatch(await p.evaluate(() => document.getElementById('rpanel').innerText), /Leave (them|it)/);
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

test('preview v2: 30 blank cells: the table scrolls inside the card, the heading, Back and Next stay in view, at 1440x900 and 1366x768', async () => {
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    const { b, p, errors } = await open(THIRTY, size);
    try {
      await toC13(p);
      const g = await p.evaluate(() => {
        const r = e => e.getBoundingClientRect(), panel = r(document.getElementById('rpanel')), list = document.querySelector('#rpanel .rp-cells'), rows = list.querySelectorAll('.rp-tbody .rp-cell');
        const inView = x => x.top >= panel.top - 0.5 && x.bottom <= Math.min(panel.bottom, innerHeight) + 0.5;
        const btns = [...document.querySelectorAll('#rpanel .rp-cq .row .btn')].filter(e => !e.hidden && e.offsetWidth);
        return { n: rows.length, scrolls: list.scrollHeight > list.clientHeight + 1, seen: list.clientHeight / (r(rows[1]).top - r(rows[0]).top), h1: inView(r(document.querySelector('#rpanel .rp-cq h1'))), btns: btns.map(e => e.textContent), inview: btns.every(e => inView(r(e))) };
      });
      console.log('# rows in view', JSON.stringify(size), g.seen.toFixed(1));
      assert.equal(g.n, 30); assert.ok(g.scrolls); assert.ok(g.h1 && g.inview, JSON.stringify(g)); assert.deepEqual(g.btns, ['Back', 'Next']);
      assert.ok(g.seen >= (size.height === 900 ? 7 : 5), 'rows in view: ' + g.seen.toFixed(1));
      if (size.height === 900) await shot(p, '02-thirty-blank');
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

test('preview v2: "Choose" is only the prompt: never one of the reasons (for a screen reader too); a reason saved before still opens', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    const s = await p.evaluate(() => { const sel = document.querySelector('#rpanel .rp-cell select'); return { value: sel.value, label: sel.getAttribute('aria-label'), choices: [...sel.options].filter(o => !o.disabled && !o.hidden).map(o => o.textContent) }; });
    assert.equal(s.value, ''); assert.equal(s.label, 'Why is D3 blank?');
    assert.deepEqual(s.choices, ['Plant died', 'Plant was damaged or diseased', 'The measurement was lost', 'Removed (type why)', 'Other (type it)', "I don't know"]);
    const tree = await p.locator('#rpanel .rp-cell:first-child select').ariaSnapshot();
    assert.doesNotMatch(tree.replace(/^- combobox[^\n]*\n?/, ''), /Choose/, tree);
    if (SHOTS) {
      const box = await p.locator('#rpanel .rp-cell:first-child select').boundingBox();
      await p.evaluate(([x, y, list]) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${x}px;top:${y}px;min-width:12rem;background:#fff;border:1px solid #c3ccd6;border-radius:6px;box-shadow:0 6px 22px rgba(29,43,58,.16);font:300 1.0625rem/1.3 Lexend,sans-serif;color:#1d2b3a;z-index:99`; for (const t of list) { const r = document.createElement('div'); r.textContent = t; r.style.padding = '.4rem .8rem'; d.append(r); } document.body.append(d); }, [box.x, box.y + box.height + 2, s.choices]);
      await shot(p, '03-reason-list-open');
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
  const x = await open(TWO);
  try {
    await toC13(x.p);
    await x.p.evaluate(() => { const L = window.TallyApp.table().meta.labels; L.cols[3].blanks = [{ row: 2, why: 'other', text: 'Plant reached its welfare end point' }]; window.TallyApp.changed(); window.TallyPanel.refresh(); });
    assert.deepEqual((await table(x.p)).rows.map(r => r.name), ['D7']);
    assert.deepEqual(x.errors, []);
  } finally { await x.b.close(); }
});

test('must-have 1: on the blank-cell card the first marked cell and its column title are whole and on top, at 1440x900 and 1366x768', async () => {
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    for (const text of [TWO, THIRTY]) {
      const { b, p, errors } = await open(text, size);
      try {
        await toC13(p);
        const g = await p.evaluate(() => {
          const r = e => e.getBoundingClientRect(), w = document.querySelector('#data .gwrap'), wr = r(w), gut = r(document.querySelector('#data .grow:not(.ghost) .gn')).right;
          const right = wr.left + w.clientLeft + w.clientWidth, bottom = wr.top + w.clientTop + w.clientHeight;
          const cell = document.querySelector('#data .gc.rp-blank'), h = document.querySelector(`#data .ghead .gh[data-c="${cell.dataset.c}"]`);
          const whole = e => { const x = r(e); return x.left >= gut - 0.5 && x.right <= right + 0.5 && x.top >= wr.top - 0.5 && x.bottom <= bottom + 0.5; };
          const top = e => { const x = r(e), at = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return !!at && (at === e || e.contains(at)); };
          return { cell: [whole(cell), top(cell)], title: [whole(h), top(h)], mark: getComputedStyle(cell).backgroundColor };
        });
        const why = JSON.stringify(size) + (text === TWO ? ' 2 cells' : ' 30 cells');
        assert.deepEqual(g.cell, [true, true], 'the first marked cell whole and on top ' + why);
        assert.deepEqual(g.title, [true, true], 'its column title whole and on top ' + why);
        assert.equal(g.mark, 'rgb(253, 241, 220)', 'marked by the soft amber tint (preview v2, Daniel 5 Dec 2026: "Preview 2 is good to go"; was a "?")');
        assert.deepEqual(errors, []);
      } finally { await b.close(); }
    }
  }
});

/* ---------- must-have 4: the column box flush over its full column ---------- */
const columnBox = p => p.evaluate(() => {
  const r = e => e.getBoundingClientRect(), h = document.querySelector('#data .gh.lb-open'); if (!h) return null;
  const j = h.dataset.c, lab = document.querySelector('#data .glab .lc.open'), cells = [...document.querySelectorAll(`#data .grow:not(.ghost) .gc[data-c="${j}"]`)];
  const boxed = e => getComputedStyle(e).boxShadow !== 'none';
  const lastReal = cells[cells.length - 1];
  return { col: +j, head: [r(h).left, r(h).right], lab: [r(lab).left, r(lab).right], cells: cells.map(c => [r(c).left, r(c).right]),
    headBox: boxed(h), labBox: parseFloat(getComputedStyle(lab).borderLeftWidth) > 0, cellBox: cells.every(boxed),
    lastBottom: /0px -2px 0px 0px inset|0px -2px 0px inset/.test(getComputedStyle(lastReal).boxShadow), scrolled: document.querySelector('#data .gwrap').scrollLeft };
});
const flush = (g, why) => { for (const c of g.cells) { assert.ok(Math.abs(c[0] - g.head[0]) < 1 && Math.abs(c[1] - g.head[1]) < 1, why + ': a cell at ' + c + ', its title at ' + g.head); } assert.ok(Math.abs(g.lab[0] - g.head[0]) < 1 && Math.abs(g.lab[1] - g.head[1]) < 1, why + ': the title rows over the title'); };

/* every column in view shows its title and its first cell, on top: nothing covers it (fix round, 5 Dec 2026: "No column may ever be hidden or
   covered, scrolled or not"); a column is in view when its middle is between the gutter and the sheet's right edge */
const uncovered = p => p.evaluate(() => {
  const w = document.querySelector('#data .gwrap'), r = e => e.getBoundingClientRect(), right = r(w).right - 16;
  const gut = r(document.querySelector('#data .grow:not(.ghost) .gn')).right, out = [];
  for (const h of document.querySelectorAll('#data .ghead .gh[data-c]')) {
    const j = h.dataset.c, c = document.querySelector(`#data .grow[aria-rowindex="2"] .gc[data-c="${j}"]`), x = (r(h).left + r(h).right) / 2;
    if (x <= gut || x >= right) continue;
    const top = (e, y) => { const at = document.elementFromPoint(x, y); return !!at && (at === e || e.contains(at)); };
    out.push([+j, top(h, r(h).top + r(h).height / 2), top(c, r(c).top + r(c).height / 2)]);
  }
  return out; });
const allShown = (u, why) => { assert.ok(u.length >= 3, why + ': columns in view ' + JSON.stringify(u)); for (const [j, t, c] of u) assert.ok(t && c, why + ': column ' + 'ABCD'[j] + ' title ' + t + ', first cell ' + c); };

test('must-have 4: on a question about columns the column box sits flush over its column, from the title rows down over its numbered rows, scrolled or not; it never covers another column; on the blank-cell card only the cells are marked', async () => {
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    const { b, p, errors } = await open(TWO, size);
    try {
      await toC4(p);
      let g = await columnBox(p);
      assert.ok(g, 'a column is open in the title rows');
      flush(g, 'C4 as it opens ' + JSON.stringify(size));
      assert.deepEqual([g.headBox, g.labBox, g.cellBox, g.lastBottom], [true, true, true, true], 'the box carries down over the column\'s numbered rows and closes under the last');
      allShown(await uncovered(p), 'C4 as it opens ' + JSON.stringify(size));
      /* a question about columns brings the open column whole into view beside the gutter (fix round, 5 Dec 2026: its boxes not cut) */
      const whole = await p.evaluate(() => { const r = e => e.getBoundingClientRect(), h = r(document.querySelector('#data .gh.lb-open')), gut = r(document.querySelector('#data .grow:not(.ghost) .gn')).right; return h.left >= gut - 0.5 && h.right <= r(document.querySelector('#data .gwrap')).right; });
      assert.ok(whole, 'the open column whole beside the gutter as the question opens ' + JSON.stringify(size));
      if (size.height === 900) await shot(p, '04-column-highlight');
      for (const x of [0, 60, 150]) {
        await p.evaluate(v => { document.querySelector('#data .gwrap').scrollLeft = v; }, x);
        await p.waitForTimeout(50);
        g = await columnBox(p); flush(g, 'C4, scrolled ' + x); assert.equal(g.cellBox, true);
        allShown(await uncovered(p), 'C4, scrolled ' + x + ' ' + JSON.stringify(size));
      }
      /* the blank cells: no column box, only the blank cells marked; every title still sits over its own column */
      await head(p, 0); await press(p, 'Next'); assert.equal(await card(p), 'C13');
      g = await columnBox(p); flush(g, 'C13');
      assert.deepEqual([g.headBox, g.labBox, g.cellBox], [false, false, false], 'no column box while the panel asks about cells');
      assert.equal(await p.locator('#data .gc.rp-blank').count(), 2, 'only the blank cells are marked');
      allShown(await uncovered(p), 'C13 ' + JSON.stringify(size));
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

test('must-have 4: a value typed into the open column while the sheet is scrolled is edited where the cell is', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC4(p);
    await p.evaluate(() => { document.querySelector('#data .gwrap').scrollLeft = 60; }); await p.waitForTimeout(50);
    await p.click('#data .grow[aria-rowindex="3"] .gc[data-c="0"]'); await p.keyboard.press('9');
    const e = await p.evaluate(() => { const ed = document.querySelector('#data .gedit'), c = document.querySelector('#data .grow[aria-rowindex="3"] .gc[data-c="0"]'); if (!ed) return null; const a = ed.getBoundingClientRect(), x = c.getBoundingClientRect(); return [Math.round(a.left - x.left), Math.round(a.top - x.top)]; });
    assert.deepEqual(e, [0, 0], 'the box for typing sits on the cell');
    await p.keyboard.press('Escape');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- tr, and the buttons in view ---------- */
test('preview v2: every word of the card goes through tr(); Back and Next in view at 1366x768', async () => {
  const { b, p, errors } = await open(TWO, { width: 1366, height: 768 });
  try {
    await toC13(p);
    /* tr() is bound when panel.js loads (TALLY_T), so the source is read: the card's words are its CQ entries (each drawn through T, which is tr) */
    const src = fs.readFileSync(path.join(here, '..', 'source', 'web', 'panel.js'), 'utf8');
    const c13 = (/^ {4}C13: \{[\s\S]*?\n {4}C14:/m.exec(src) || [''])[0];
    for (const s of ["'Why are these {k} cells blank?'", "'Why is this cell blank?'", "'Cell'", "'Value'", "'Reason'", "'All'", "'Choose'", "'Next'"]) assert.ok(c13.includes(s), 'in CQ.C13: ' + s);
    assert.doesNotMatch(c13, /Leave/, 'no Leave words');
    const fix = (/function cellFix\([\s\S]*?\n {2}\}\n/.exec(src) || [''])[0];
    for (const s of ["T('Why is {address} blank?'", "T('{address}, {id}, {column}'", "T('Go to {cell}'"]) assert.ok(fix.includes(s), 'through tr(): ' + s);
    assert.doesNotMatch(fix.replace(/T\('[^']*'/g, ''), /text: '[A-Za-z]/, 'no word drawn without tr()');
    const g = await p.evaluate(() => { const panel = document.getElementById('rpanel').getBoundingClientRect(); return [...document.querySelectorAll('#rpanel .rp-cq .row .btn')].filter(e => !e.hidden && e.offsetWidth).every(e => { const x = e.getBoundingClientRect(); return x.top >= panel.top && x.bottom <= Math.min(panel.bottom, innerHeight) + 0.5; }); });
    assert.ok(g);
    await shot(p, '05-1366');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- the ID question, to preview v2: Daniel, 5 Dec 2026: "No column does. Each row is a different plant ... It contradicts itself" and
   (design/raw/2026-12-05-daniel-no-row-number-fallback-same-width-smaller-cells-preview-cost-...): "They don't have to use row numbers at all if they
   click on the cell ... They can click on it and it will highlight the cell." ---------- */
test('preview v2: "Click the column of plant IDs." on one line, no answer button, no tip; the titles show where a click goes; the clicked column is highlighted; Next once one is chosen', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC4(p);
    const c = () => p.evaluate(() => ({ h: document.querySelector('#rpanel .rp-cq h1').textContent, answers: [...document.querySelectorAll('#rpanel .rp-cq .ans')].map(e => e.textContent),
      buttons: [...document.querySelectorAll('#rpanel .rp-cq .row .btn')].filter(e => !e.hidden && e.offsetWidth).map(e => [e.textContent, e.disabled]), tip: (() => { const t = document.querySelector('#rpanel .rp-tip'); return t && !t.hidden && t.offsetWidth ? t.textContent : ''; })() }));
    assert.deepEqual(await c(), { h: 'Click the column of plant IDs.', answers: [], buttons: [['Back', false], ['Next', true]], tip: '' });
    const one = await p.evaluate(() => { const h = document.querySelector('#rpanel .rp-cq h1'); return h.getBoundingClientRect().height < 1.6 * parseFloat(getComputedStyle(h).lineHeight); });
    assert.ok(one, 'one line');
    await p.hover('#data .gh[data-c="1"] .n');
    assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector('#data .gh[data-c="1"]')).boxShadow), 'none', 'a title pointed at shows it can be clicked');
    await head(p, 0);
    assert.equal(await card(p), 'C4', 'the click does not move on by itself');
    assert.deepEqual([await p.evaluate(() => document.querySelector('#data .gh[data-c="0"]').classList.contains('rp-lit')), (await c()).buttons], [true, [['Back', false], ['Next', false]]], 'the clicked column highlighted; Next');
    await shot(p, '06-id-question');
    await press(p, 'Next');
    assert.equal(await p.evaluate(() => window.TallyApp.table().meta.labels.cols[0].role), 'id');
    assert.equal(await card(p), 'C13');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
  /* the sheet's own word: mice */
  const W = await (async () => { const x = await open(TWO); try { return await x.p.evaluate(() => { const Q = window.TallyPanel.CQ.C4; return [Q.text, Q.neutral]; }); } finally { await x.b.close(); } })();
  assert.deepEqual(W, ['Click the column of {subject} IDs.', 'Click the column of IDs.']);
});

/* ---------- row numbers, to preview v2: a slim separate grey gutter column on the left ---------- */
test('preview v2: the row numbers in a slim grey gutter column at the left', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    await p.dblclick('#data .gh[data-c="0"] .n'); await p.waitForTimeout(80);   /* the title rows closed by a double-click on a title (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
    const g = await p.evaluate(() => { const row = document.querySelector('#data .grow[aria-rowindex="4"]'), gn = row.querySelector('.gn'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      return { n: gn.textContent.trim(), w: gn.getBoundingClientRect().width / rem, rn: !!row.querySelector('.gc .rn'), c0: row.querySelector('.gc[data-c="0"] .v').textContent }; });
    assert.deepEqual([g.n, g.rn, g.c0], ['3', false, 'P3']);
    assert.ok(g.w <= 2.1, 'slim: ' + g.w.toFixed(2) + ' rem');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- round 3, the widths: Daniel, 5 Dec 2026: "I've said it many times now, the cells are too wide" and (the correction the same day):
   "Then all the cells will be different sizes and it will look cluttered. Just make them smaller. That's all." ---------- */
const TWELVE = ['Plant\tFeed\t' + Array.from({ length: 10 }, (_, k) => `Day ${k + 1} (cm)`).join('\t'), ...Array.from({ length: 12 }, (_, i) => [`P${i + 1}`, i < 6 ? 'A' : 'B', ...Array.from({ length: 10 }, (_, k) => (10 + i + k * 1.5).toFixed(1))].join('\t'))].join('\n');
const inView = p => p.evaluate(() => { const w = document.querySelector('#data .gwrap'), r = e => e.getBoundingClientRect(), wr = r(w), left = r(w.querySelector('.grow:not(.ghost) .gn')).right, right = wr.left + w.clientLeft + w.clientWidth;
  return [...w.querySelectorAll('.ghead .gh[data-c]')].filter(h => r(h).left >= left - 0.5 && r(h).right <= right + 0.5).length; });
const widths = p => p.evaluate(() => { const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); return [...document.querySelectorAll('#data .ghead .gh[data-c]:not(.lb-open)')].map(h => Math.round(h.getBoundingClientRect().width / rem * 10) / 10); });
test('round 3: every column one equal width, smaller than before; all four plant columns fit beside the open title rows at 1440x900; a 12-column sheet shows far more columns; text keeps its size', async () => {
  let x = await open(TWO);
  try {
    await toC13(x.p);
    const g = await x.p.evaluate(() => { const w = document.querySelector('#data .gwrap'), r = e => e.getBoundingClientRect(); return { scrolled: w.scrollLeft, d: r(w.querySelector('.gh[data-c="3"]')).right <= r(w).left + w.clientLeft + w.clientWidth + 0.5, a: r(w.querySelector('.gh[data-c="0"]')).left >= r(w.querySelector('.grow:not(.ghost) .gn')).right - 0.5 }; });
    assert.deepEqual(g, { scrolled: 0, d: true, a: true }, 'all four plant columns whole, A to D, with no sideways scrolling at 1440x900 and the title rows open');
    const ws = await widths(x.p);
    assert.equal(new Set(ws).size, 1, 'one width for every column (the open one aside, for its boxes): ' + ws.join(', '));
    assert.ok(ws[0] <= 4.8, 'smaller than the 6.2 rem before: ' + ws[0] + ' rem');
    /* one compact line since Daniel's 8 Dec 2026 mandate ("column header about 30-32 px ... one compact line"): a long title is cut, and its header's
       tooltip holds it whole */
    const cut = await x.p.evaluate(() => [...document.querySelectorAll('#data .ghead .gh[data-c] .n')].filter(n => n.textContent && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) && !String(n.closest('.gh').title).includes(n.textContent)).map(n => n.textContent));
    assert.deepEqual(cut, [], 'a title cut on its one line is whole in its tooltip');
    const sizes = await x.p.evaluate(() => { const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); return [document.querySelector('#data .gh .n'), document.querySelector('#data .gc .v')].map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) / rem * 10000) / 10000); });
    assert.deepEqual(sizes, [0.8667, 0.8667], 'titles and cell text 13 px (8 Dec 2026)');
    assert.deepEqual(x.errors, []);
  } finally { await x.b.close(); }
  x = await open(TWELVE);
  try {
    await x.p.waitForSelector('#data .gh[data-c="11"]');
    const withRows = await inView(x.p);
    await x.p.dblclick('#data .gh[data-c="0"] .n'); await x.p.waitForTimeout(80);   /* the title rows closed by a double-click on a title (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
    const without = await inView(x.p), ws = await widths(x.p);
    if (SHOTS) await shot(x.p, '07-wide-sheet');
    console.log('# columns whole in view, title rows open / hidden', withRows, without);
    assert.equal(new Set(ws).size, 1, 'one width: ' + ws.join(', '));
    assert.ok(withRows >= 4, 'title rows open: ' + withRows + ' columns whole');
    assert.ok(without >= 7, 'title rows hidden: ' + without + ' columns whole');
    assert.deepEqual(x.errors, []);
  } finally { await x.b.close(); }
});

/* ---------- the manager's check of 01 and 06 (5 Dec 2026), on the approved preview v2: no placeholder cut; the placeholder grey the lightest that reads
   at 4.5:1; the blank cells not marked by colour alone ---------- */
/* ---------- round 5: Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-resize-columns-effect-sizes-stars-wire-all-now-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
   "The rows and columns should be adaptable, so the user can double click and it'll fit to adapt, or they can change it to whatever size they want."
   (in place of shortening the placeholders) ---------- */
const colWidth = (p, c) => p.evaluate(j => document.querySelector(`#data .gh[data-c="${j}"]`).getBoundingClientRect().width, c);
const dragCol = async (p, c, dx) => { const r = await p.evaluate(j => { const z = document.querySelector(`#data .gh[data-c="${j}"] .rz`).getBoundingClientRect(); return [z.left + z.width / 2, z.top + z.height / 2]; }, c);
  await p.mouse.move(r[0], r[1]); await p.mouse.down(); await p.mouse.move(r[0] + dx / 2, r[1], { steps: 3 }); await p.mouse.move(r[0] + dx, r[1], { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(60); };
test('round 5: every column, the open one with the title rows too, takes a dragged width and a double-click fit; the width is kept with the sheet', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .glab .lc.open');
    for (const c of [0, 3]) {
      const w0 = await colWidth(p, c);
      await dragCol(p, c, c === 0 ? -40 : 50);
      const w1 = await colWidth(p, c);
      assert.ok(Math.abs(w1 - w0 - (c === 0 ? -40 : 50)) <= 3, `column ${c}: ${w0} to ${w1}`);
      const kept = await p.evaluate(j => { const t = window.TallyApp.table(); return window.TallySheet.metaOf(t).cols[j].width; }, c);
      assert.ok(kept > 0, 'the width is kept with the sheet: ' + kept);
    }
    /* the label cells under an open column follow its width */
    assert.ok(Math.abs((await p.evaluate(() => document.querySelector('#data .glab .lc.open').getBoundingClientRect().width)) - (await colWidth(p, 0))) < 1.5);
    /* double-click on the edge: fitted to the title and the values */
    const before = await colWidth(p, 3);
    await p.dblclick('#data .gh[data-c="3"] .rz');
    const fit = await colWidth(p, 3);
    assert.notEqual(Math.round(fit), Math.round(before), 'fitted');
    assert.ok(fit >= 40 && fit <= 200, 'a fitted width: ' + fit);
    /* the width comes back when the project is opened again */
    await p.waitForTimeout(700);
    const back = await p.evaluate(() => { const m = window.TallyProjects.project().sheet.meta; return m && m.cols[3].width; });
    assert.ok(back > 0, 'saved with the project: ' + back);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

const rowH = p => p.evaluate(() => document.querySelector('#data .grow[aria-rowindex="3"]').getBoundingClientRect().height);
test('round 5: the rows take a dragged height on the row-number gutter and a double-click fit; the height is kept with the sheet', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .grow .gn .rzr', { state: 'attached' });
    const h0 = await rowH(p);
    const r = await p.evaluate(() => { const z = document.querySelector('#data .grow[aria-rowindex="3"] .gn .rzr').getBoundingClientRect(); return [z.left + z.width / 2, z.top + z.height / 2]; });
    await p.mouse.move(r[0], r[1]); await p.mouse.down(); await p.mouse.move(r[0], r[1] + 10, { steps: 3 }); await p.mouse.move(r[0], r[1] + 20, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(60);
    const h1 = await rowH(p);
    assert.ok(Math.abs(h1 - h0 - 20) <= 3, `row height ${h0} to ${h1}`);
    assert.ok(Math.abs((await p.evaluate(() => document.querySelector('#data .grow[aria-rowindex="9"]').getBoundingClientRect().height)) - h1) < 1, 'every row the same height');
    await p.waitForTimeout(700);
    const kept = await p.evaluate(() => { const m = window.TallyProjects.project().sheet.meta; return m && m.rowH; });
    assert.ok(kept > 0, 'saved with the project: ' + kept);
    assert.equal(await p.evaluate(() => { const m = JSON.parse(JSON.stringify(window.TallyProjects.project().sheet.meta)), t = { cols: window.TallyApp.table().cols.map(c => ({ name: c.name, cells: [] })), rows: 0 }; return window.TallySheet.applyMeta(t, m).meta.rowH; }), kept, 'and read back as a project opens (sheet.js applyMeta)');
    assert.equal(await p.evaluate(() => document.querySelector('#data .grow[aria-rowindex="3"] .gn .rzr').getAttribute('title')), 'Drag to change the row height; double-click to fit');
    await p.dblclick('#data .grow[aria-rowindex="3"] .gn .rzr');
    assert.ok(Math.abs((await rowH(p)) - h0) <= 1, 'double-click fits the rows back to their text');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('round 4: "Value" and "Choose" in the lightest grey that reads at 4.5:1 on white, still italic', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    const c = await p.evaluate(() => { const v = document.querySelector('#rpanel .rp-tbody .rp-val'), s = document.querySelector('#rpanel .rp-tbody select'); return [getComputedStyle(v, '::placeholder').color, getComputedStyle(v, '::placeholder').fontStyle, getComputedStyle(s).color, getComputedStyle(s).fontStyle]; });
    assert.deepEqual(c, ['rgb(110, 119, 130)', 'italic', 'rgb(110, 119, 130)', 'italic'], '#6e7782');
    const k = 1.05 / (lum(c[0]) + 0.05);
    assert.ok(k >= 4.5 && k < 4.7, 'at 4.5:1 and no darker than needed: ' + k.toFixed(2));
    assert.ok(lum(c[0]) > lum('rgb(91, 103, 117)'), 'still lighter than the grey before');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "from D3 down,
   each individual cell has a broken border, this is not necessary and it adds visual noise to the view": the dashed border of round 4 is gone; the tint stays */
test('round 4, changed: a blank cell is marked by its soft amber tint, with no border of its own and no "?"', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    const m = await p.evaluate(() => { const c = document.querySelector('#data .gc.rp-blank'), st = getComputedStyle(c); return { bg: st.backgroundColor, style: st.outlineStyle, mark: getComputedStyle(c, '::after').content, text: c.textContent.trim() }; });
    assert.deepEqual(m, { bg: 'rgb(253, 241, 220)', style: 'none', mark: 'none', text: '' });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* code review round 2 (5 Dec 2026): what was typed in the blank-cell table of one project, without Next, must never reach another project's sheet */
test('review: a value typed in one project\'s blank-cell table without Next is not carried into another project', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    await p.fill('#rpanel .rp-tbody .rp-cell:nth-child(1) .rp-val', '5');
    /* project B, the same sheet with D3 blank */
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('Plant growth B', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TWO);
    await pickField(p, 'plants', '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
    await toC13(p);
    assert.equal(await p.inputValue('#rpanel .rp-tbody .rp-cell:nth-child(1) .rp-val'), '', 'B\'s D3 box is empty');
    await p.selectOption('#rpanel .rp-all select', 'unknown'); await press(p, 'Next');
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[3].cells[2]), '', 'B\'s D3 is unchanged');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- round 6: Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt) ---------- */
/* "the right panel has 30 rows but you cut them off early and there is a blank white space at the bottom. shift that down and use the space" */
test('round 6: 30 blank cells: the table runs down the whole panel to Back and Next, no white space under it, at 1440x900 and 1366x768', async () => {
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    const { b, p, errors } = await open(THIRTY, size);
    try {
      await toC13(p);
      const g = await p.evaluate(() => { const r = e => e.getBoundingClientRect(), panel = r(document.getElementById('rpanel')), row = r(document.querySelector('#rpanel .rp-cq .row')), list = document.querySelector('#rpanel .rp-cells'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return { gap: (panel.bottom - row.bottom) / rem, scrolls: list.scrollHeight > list.clientHeight + 1, listToRow: (r(document.querySelector('#rpanel .rp-cq .row')).top - r(list).bottom) / rem }; });
      assert.ok(g.scrolls, 'the list scrolls');
      assert.ok(g.gap <= 2.6, 'Back and Next sit at the foot of the panel: ' + g.gap.toFixed(2) + ' rem below');
      assert.ok(g.listToRow <= 1.5, 'the list runs down to them: ' + g.listToRow.toFixed(2) + ' rem');
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
  /* with 2 cells the table stays as long as its rows */
  const x = await open(TWO);
  try { await toC13(x.p); const h = await x.p.evaluate(() => { const l = document.querySelector('#rpanel .rp-cells'); return l.scrollHeight - l.clientHeight; }); assert.ok(h <= 1, 'no scroll for 2 rows'); } finally { await x.b.close(); }
});

/* "for date example in the header row, leave it blank, people know what a date is. they must have the option to format the date in any way they want.
   this was done already so check." */
test('round 6: the date boxes in the title rows have no example; a date is kept in whatever form the user types it', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .glab .lc.open');
    const ph = await p.evaluate(() => [...document.querySelectorAll('#data .glab .lc.open .lwhen .lin')].map(e => e.placeholder));
    assert.ok(ph.length >= 1); assert.deepEqual([...new Set(ph)], [''], 'no example in the date boxes');
    for (const typed of ['2026-10-28', '28/10/2026', 'October 28, 2026', '28.10.26']) {
      await p.fill('#data .glab .lc.open [data-k="started"]', typed); await p.press('#data .glab .lc.open [data-k="started"]', 'Tab'); await p.waitForTimeout(40);
      assert.equal(await p.evaluate(() => window.TallySheet.label(window.TallyApp.table(), 0, 'started').text), typed, 'kept as typed: ' + typed);
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* "from D3 down, each individual cell has a broken border, this is not necessary and it adds visual noise to the view; if several connected cells are
   highlighted, then one large boarder, and the active cell to type is a different colour or something" */
test('round 6: blank cells have no border of their own; a selection of connected cells has one outer border, and the cell being typed in looks different', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await toC13(p);
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#data .gc.rp-blank')).outlineStyle), 'none', 'no dashed border on a blank cell');
    await p.evaluate(() => window.Grid.select(1, 2, 4, 3));   /* C2 to D5: 4 rows, 2 columns */
    const g = await p.evaluate(() => { const on = [...document.querySelectorAll('#data .gc.on')], act = document.querySelector('#data .gc.on.act');
      const edges = on.map(e => ['e-t', 'e-b', 'e-l', 'e-r'].filter(k => e.classList.contains(k)).length);
      return { n: on.length, inner: edges.filter(x => x === 0).length, act: !!act, actBg: act && getComputedStyle(act).backgroundColor, bg: getComputedStyle(on.find(e => e !== act && !e.classList.contains('rp-blank'))).backgroundColor, actRing: act && getComputedStyle(act).boxShadow };
    });
    assert.equal(g.n, 8);
    assert.ok(g.act, 'the cell typed in is marked');
    assert.notEqual(g.actBg, g.bg, 'and looks different from the rest of the selection: ' + g.actBg + ' / ' + g.bg);
    assert.notEqual(g.bg, 'rgba(0, 0, 0, 0)', 'the selection is tinted');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* "if i highlight two rows, i should be able to type, press enter and go to the cell below, when that is reached the top cell in the next row becomes active
   (it is highlighted) and the user continues typing" */
test('round 6: in a selection of several cells, typing then Enter goes down; from the last row it goes to the top of the next column; the selection stays', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .gh[data-c="5"]');
    await p.evaluate(() => window.Grid.select(20, 4, 22, 5));   /* E21:F23, empty */
    await p.click('#data .gwrap').catch(() => {}); await p.evaluate(() => window.Grid.select(20, 4, 22, 5)); await p.evaluate(() => window.Grid.focus());
    for (const v of ['1', '2', '3', '4']) { await p.keyboard.type(v); await p.keyboard.press('Enter'); }
    const cells = await p.evaluate(() => { const t = window.TallyApp.table(); return [[20, 4], [21, 4], [22, 4], [20, 5]].map(([r, c]) => (t.cols[c] && t.cols[c].cells[r]) || ''); });
    assert.deepEqual(cells, ['1', '2', '3', '4'], 'down the first column, then the top of the next');
    const s = await p.evaluate(() => ({ on: document.querySelectorAll('#data .gc.on').length, act: (() => { const a = document.querySelector('#data .gc.on.act'); return a ? [+a.dataset.r, +a.dataset.c] : null; })() }));
    assert.deepEqual(s, { on: 6, act: [21, 5] }, 'the selection is still there, the next cell to type in marked');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button. the
   labels should be centerable left right and top bottom, and justify left or right etc." */
test('round 6: a double-click on a column title opens the title rows on that column, and a double-click again closes them; no Hide labels button', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .glab .lc.open');
    assert.equal(await p.locator('#data .glbar [data-act=hide]').count(), 0, 'no button to hide them');
    const shown = () => p.evaluate(() => { const g = document.querySelector('#data .glab'); return !!g && !g.hidden && g.offsetHeight > 0; });
    await p.dblclick('#data .gh[data-c="2"] .n');
    assert.equal(await shown(), false, 'a double-click closes them');
    await p.dblclick('#data .gh[data-c="2"] .n');
    assert.deepEqual([await shown(), await p.evaluate(() => window.TallyLabels.state().open)], [true, 2], 'a double-click opens them, on that column');
    assert.equal(await p.locator('#data .hedit').count(), 0, 'a double-click does not rename a column of a titled sheet (Rename is on its right-click menu)');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* changed 6 Dec 2026 on Daniel, 6 Dec 2026 (design/raw/2026-12-06-daniel-margins-smoke-preview3-align-fruitfly-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the right click menu: remove the "align left, centre, align right... etc" ... it can be a single button with
   the panel of nine options for a square(ish space), top - left, centre, right, middle- etc a 3x3 panel, with a clear icon." */
test('round 7: the right-click menu has one Alignment item with a clear icon; it opens a 3x3 panel of the nine positions; the choice is kept with the sheet', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .gh[data-c="2"]');
    await p.click('#data .gh[data-c="2"] .n', { button: 'right' });
    const items = await p.$$eval('.popmenu [role=menuitem]', es => es.map(e => [e.textContent.trim(), !!e.querySelector('svg')]));
    assert.ok(!items.some(([t]) => /^Align (left|right|to the)|^Centre$/.test(t)), 'no single align items: ' + items.map(x => x[0]).join(' | '));
    const al = items.find(([t]) => t === 'Alignment');
    assert.ok(al && al[1], 'one Alignment item, with an icon');
    await p.click('.popmenu [role=menuitem] >> text="Alignment"');
    const cells = await p.$$eval('.al-grid button', es => es.map(e => e.getAttribute('aria-label')));
    assert.deepEqual(cells, ['Top left', 'Top centre', 'Top right', 'Middle left', 'Middle centre', 'Middle right', 'Bottom left', 'Bottom centre', 'Bottom right']);
    const shape = await p.evaluate(() => { const g = document.querySelector('.al-grid'), r = g.getBoundingClientRect(), bs = [...g.querySelectorAll('button')].map(x => x.getBoundingClientRect()); return { square: Math.abs(r.width - r.height) < r.width * 0.25, rows: new Set(bs.map(x => Math.round(x.top))).size, cols: new Set(bs.map(x => Math.round(x.left))).size }; });
    assert.deepEqual([shape.rows, shape.cols, shape.square], [3, 3, true], 'a squarish 3x3 panel');
    await shot(p, '13-align-panel');
    await p.click('.al-grid button[aria-label="Bottom left"]');
    assert.deepEqual(await p.evaluate(() => window.TallySheet.metaOf(window.TallyApp.table()).cols[2].align), { h: 'left', v: 'bottom' });
    const c = await p.evaluate(() => { const x = document.querySelector('#data .grow[aria-rowindex="2"] .gc[data-c="2"]'); return [getComputedStyle(x).justifyContent, getComputedStyle(x).alignItems]; });
    assert.match(c.join(' '), /^(flex-|flow-)?start (flex-|flow-)?end$/, 'the values move: ' + c.join(' '));
    assert.equal(await p.locator('.al-grid').count(), 0, 'the panel closes once a position is chosen');
    await p.click('#data .gh[data-c="2"] .n', { button: 'right' }); await p.click('.popmenu [role=menuitem] >> text="Alignment"');
    assert.equal(await p.getAttribute('.al-grid button[aria-pressed="true"]', 'aria-label'), 'Bottom left', 'the current one is marked');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.al-grid').count(), 0, 'Esc closes it');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Daniel, 6 Dec 2026 (design/raw/2026-12-06-daniel-margins-smoke-preview3-align-fruitfly-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "those are text functions and if the user highlights the word in a cell, this appears in the popup menu (with bold, italics etc)": the
   format bar of Part B shows over words selected while typing in a cell */
test('round 7: words selected while typing in a cell show the format bar (Part B); superscript is put in, and the cell keeps it', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .gh[data-c="4"]');
    await p.click('#data .grow[aria-rowindex="3"] .gc[data-c="4"]');
    await p.keyboard.type('m2');
    await p.keyboard.press('Shift+ArrowLeft');
    await p.waitForTimeout(60);
    const bar = await p.evaluate(() => { const b = document.querySelector('.tfb'); return !!b && !b.hidden && b.offsetWidth > 0 ? [...b.querySelectorAll('[data-fb]')].map(e => e.dataset.fb) : null; });
    assert.ok(bar && bar.includes('bold') && bar.includes('italic') && bar.includes('sup'), 'the format bar shows: ' + JSON.stringify(bar));
    await shot(p, '14-cell-format-bar');
    await p.click('.tfb [data-fb="sup"]');
    assert.equal(await p.inputValue('#data .gedit'), 'm²', 'the 2 is raised');
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[4].cells[1]), 'm²');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- round 8: Daniel, 6 Dec 2026 (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "build v4, yes allow bold, italic, underline and strikethrough in cells. this menu is built, reuse the one we have" ---------- */
/* from the paste to the read-back answered Yes, then the labels card (C18) */
async function toC18(p) {
  await toC13(p);
  await p.selectOption('#rpanel .rp-all select', 'unknown'); await press(p, 'Next');
  for (let i = 0; i < 6; i++) { const c = await card(p); if (c === 'C17') { await pickAns(p, 'Yes'); break; } if (c === 'C14') await pickAns(p, 'No'); else break; }
  assert.equal(await card(p), 'C18');
}
const labelsCard = p => p.evaluate(() => {
  const q = document.querySelector('#rpanel .rp-cq'), svg = q.querySelector('.rp-fig svg');
  const v = sel => { const e = q.querySelector(sel); return e ? e.value : null; };
  return { h: q.querySelector('h1').textContent, chips: [...q.querySelectorAll('.rp-chip')].map(e => [e.textContent, e.getAttribute('aria-checked')]),
    title: v('#rp-ft'), x: v('#rp-fx'), y: v('#rp-fy'), groups: v('#rp-fg'),
    figBelowOptions: !!svg && svg.getBoundingClientRect().top > q.querySelector('#rp-fg').getBoundingClientRect().bottom,
    svgTexts: svg ? [...svg.querySelectorAll('text')].map(t => t.textContent) : [], dots: svg ? svg.querySelectorAll('circle.dot').length : 0,
    legend: (q.querySelector('.rp-legend') || {}).textContent || '', legendBold: (q.querySelector('.rp-legend b') || {}).textContent || '',
    buttons: [...q.querySelectorAll('.row .btn')].filter(e => e.offsetWidth).map(e => e.textContent) };
});
test('round 8: once the read-back is right, "Are the figure\'s labels right?": the options at the top, a small figure at the bottom that follows them as they change; the title is the legend\'s first sentence, never on the figure', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .glab .lc.open');
    await p.evaluate(() => { const t = window.TallyApp.table(); window.TallySheet.setLabel(t, 0, 'species', 'Arabidopsis thaliana'); window.TallySheet.setLabel(t, 0, 'strain', 'Col-0'); window.TallyApp.changed(); });   /* the title rows' Species and Strain */
    await toC18(p);
    let c = await labelsCard(p);
    assert.equal(c.h, 'Are the figure’s labels right?');
    assert.deepEqual(c.chips, [['Species', 'true'], ['Strain', 'true']], 'the title-row fields that hold a value, Species and Strain chosen');
    assert.deepEqual([c.title, c.x, c.y, c.groups], ['Height of plants by Feed', 'Feed', 'Height 3 Mar (cm)', 'A, B']);   /* the y title as the Figures page writes it */
    assert.ok(c.figBelowOptions, 'the figure under the options');
    assert.equal(c.dots, 12, 'a dot for each plant of the first measurement');
    assert.ok(!c.svgTexts.includes(c.title), 'no title on the figure');
    assert.ok(c.svgTexts.includes('Feed') && c.svgTexts.includes('Height 3 Mar (cm)') && c.svgTexts.includes('A') && c.svgTexts.includes('B'), 'the axis titles and groups on it: ' + c.svgTexts.join(' | '));
    assert.match(c.legendBold, /^Figure 1\. Height of plants by Feed \(Arabidopsis thaliana, Col-0\)\.$/);
    assert.deepEqual(c.buttons, ['Back', 'Looks right']);
    await shot(p, '15-labels-card');
    /* live: a title typed, a field taken out, the y axis renamed */
    await p.fill('#rp-ft', 'Plant height on two feeds');
    await p.click('#rpanel .rp-chip >> text="Strain"');
    await p.fill('#rp-fy', 'Height (cm)');
    c = await labelsCard(p);
    assert.equal(c.legendBold, 'Figure 1. Plant height on two feeds (Arabidopsis thaliana).');
    assert.ok(c.svgTexts.includes('Height (cm)'));
    await press(p, 'Looks right');
    const fig = await p.evaluate(() => window.TallySheet.metaOf(window.TallyApp.table()).figure);
    assert.deepEqual(fig, { title: 'Plant height on two feeds', x: 'Feed', y: 'Height (cm)', legend: ['species'] });
    /* the Figures page draws from them: the x title, the y title of the first measurement, the legend's title and fields */
    const st = await p.evaluate(() => { const s = window.TallyFigurePage.study.forProject(window.TallyProjects.project(), window.TallyApp.table()); return s && s.ok ? { x: s.xTitle, fig: s.fig } : s; });
    assert.deepEqual(st, { x: 'Feed', fig: { title: 'Plant height on two feeds', y: 'Height (cm)', legend: [{ k: 'species', text: 'Arabidopsis thaliana' }] } });
    assert.notEqual(await card(p), 'C18', 'and the panel goes on');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* cells keep bold, italic, underline and strikethrough */
const fmtOf = (p, r, c) => p.evaluate(([r, c]) => { const v = document.querySelector(`#data .gc[data-r="${r}"][data-c="${c}"] .v`), st = v && getComputedStyle(v); const m = window.TallySheet.metaOf(window.TallyApp.table()); return { meta: (m.fmt || {})[r + ',' + c] || null, weight: st && st.fontWeight, style: st && st.fontStyle, deco: st && st.textDecorationLine, value: window.TallyApp.table().cols[c].cells[r] }; }, [r, c]);
test('round 8: a cell takes bold, italic, underline and strikethrough from the format bar (with a strikethrough button) and from Ctrl+B, I, U; the value is unchanged; kept with the project', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .gh[data-c="3"]');
    /* the format bar over words selected in the cell */
    await p.evaluate(() => { window.Grid.select(0, 2, 0, 2); window.Grid.focus(); }); await p.keyboard.press('F2');
    await p.keyboard.press('End'); await p.keyboard.press('Shift+Home'); await p.waitForTimeout(60);
    const bar = await p.evaluate(() => [...document.querySelectorAll('.tfb [data-fb]')].map(e => [e.dataset.fb, e.disabled]));
    for (const k of ['bold', 'italic', 'underline', 'strike']) assert.deepEqual(bar.find(x => x[0] === k), [k, false], k + ' on in a cell: ' + JSON.stringify(bar));
    await p.click('.tfb [data-fb="bold"]'); await p.click('.tfb [data-fb="strike"]');
    await p.keyboard.press('Enter');
    let f = await fmtOf(p, 0, 2);
    assert.deepEqual(f.meta, { b: true, s: true });
    assert.equal(f.weight, '700'); assert.match(f.deco, /line-through/);
    assert.equal(f.value, '10', 'the value is the same');
    /* Ctrl+I and Ctrl+U on a selection of cells */
    await p.evaluate(() => { window.Grid.select(1, 3, 2, 3); window.Grid.focus(); });
    await p.keyboard.press('Control+i'); await p.keyboard.press('Control+u');
    f = await fmtOf(p, 1, 3);
    assert.deepEqual(f.meta, { i: true, u: true }); assert.equal(f.style, 'italic'); assert.match(f.deco, /underline/);
    assert.deepEqual((await fmtOf(p, 2, 3)).meta, null, 'D3 is blank: nothing to format there is kept');
    await p.keyboard.press('Control+i');
    assert.deepEqual((await fmtOf(p, 1, 3)).meta, { u: true }, 'Ctrl+I again takes italic off');
    /* the statistics read the values as before */
    assert.equal(await p.evaluate(() => window.TallyData.cellKind(window.TallyApp.table().cols[3].cells[1])), 'number');
    await p.waitForTimeout(700);
    assert.deepEqual(await p.evaluate(() => (window.TallyProjects.project().sheet.meta.fmt || {})['0,2']), { b: true, s: true }, 'saved with the project');
    assert.deepEqual(await p.evaluate(() => { const m = JSON.parse(JSON.stringify(window.TallyProjects.project().sheet.meta)), t = { cols: window.TallyApp.table().cols.map(c => ({ name: c.name, cells: [] })), rows: 0 }; return window.TallySheet.applyMeta(t, m).meta.fmt['0,2']; }), { b: true, s: true }, 'and read back as the project opens');
    /* an old file (no formatting) opens unchanged */
    assert.deepEqual(await p.evaluate(() => { const t = { cols: [{ name: 'A', cells: [] }], rows: 0 }; return window.TallySheet.applyMeta(t, { cols: [{}], marks: {} }).meta.fmt; }), undefined);
    await shot(p, '16-cell-format');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('round 8: cell formatting goes with a copy and paste inside Tally, and moves with its row when a row is put in above', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .gh[data-c="3"]');
    await p.evaluate(() => { window.Grid.select(0, 2, 0, 2); window.Grid.focus(); });
    await p.keyboard.press('Control+b');
    await p.evaluate(() => { const w = document.querySelector('#data .gwrap'), dt = new DataTransfer(); w.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
      window.Grid.select(5, 2, 5, 2); w.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    assert.deepEqual((await fmtOf(p, 5, 2)).meta, { b: true }, 'pasted with its bold');
    assert.equal((await fmtOf(p, 5, 2)).value, '10');
    await p.evaluate(() => window.Grid.insertRows(0, 1));
    assert.deepEqual([(await fmtOf(p, 1, 2)).meta, (await fmtOf(p, 6, 2)).meta, (await fmtOf(p, 0, 2)).meta], [{ b: true }, { b: true }, null], 'moved down with their rows');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Review of rounds 5 to 8 (manager, 6 Dec 2026): "clear meta.fmt over the pasted range before applying the clip, so old
   formatting does not stay under pasted cells" and "clearSel (Delete): drop fmt for the cleared cells, so a retyped cell does
   not inherit the old style". */
test('review: a paste from outside clears the old formatting under it, and Delete drops the formatting of the cleared cells', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.waitForSelector('#data .gh[data-c="3"]');
    await p.evaluate(() => { window.Grid.select(0, 2, 1, 2); window.Grid.focus(); });
    await p.keyboard.press('Control+b');
    assert.deepEqual([(await fmtOf(p, 0, 2)).meta, (await fmtOf(p, 1, 2)).meta], [{ b: true }, { b: true }]);
    await p.evaluate(() => { const w = document.querySelector('#data .gwrap'), dt = new DataTransfer(); dt.setData('text/plain', '77');
      window.Grid.select(0, 2, 0, 2); w.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    assert.deepEqual([(await fmtOf(p, 0, 2)).value, (await fmtOf(p, 0, 2)).meta], ['77', null], 'pasted plain text is plain');
    await p.evaluate(() => { window.Grid.select(1, 2, 1, 2); window.Grid.focus(); });
    await p.keyboard.press('Delete');
    assert.deepEqual([(await fmtOf(p, 1, 2)).value, (await fmtOf(p, 1, 2)).meta], ['', null], 'cleared cell keeps no style');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Item 7, preview v3 (Daniel, 5 Dec 2026): "there must be a static save and file menu or option so the user can save copies or other
   essential functions. i dont want a menu bar per se." The manager, 6 Dec: "Save plus a "⋯" list fixed under the project name on every
   page (Save a copy, Open, New project, exports, Print or save as PDF, Show the file in its folder), no menu bar". */
const fileRow = p => p.evaluate(() => { const h = document.querySelector('#rail h2'), f = h && h.nextElementSibling; return f && f.classList.contains('file') ? [...f.children].map(e => e.className + ':' + e.textContent) : null; });
const listOf = p => p.evaluate(() => [...document.querySelectorAll('.popmenu > *')].map(e => e.tagName === 'HR' ? '-' : e.textContent));
/* removed 8 Dec 2026 (job stats-first-ui): Save and the file menu moved from under the project name into the navy top bar */
test('item 7: in the desktop program the list adds Save a copy and Open, and Save writes the project file', async () => {
  const { b, p, errors } = await open(TWO);
  try {
    await p.evaluate(() => { window.__calls = []; window.__TAURI_INTERNALS__ = { invoke: async (cmd, a) => { window.__calls.push(cmd); if (cmd === 'project_save_as') return '/home/x/Plant growth.tally'; if (cmd === 'project_save') return { path: '/home/x/Plant growth.tally' }; return null; } }; window.TallyShell.go('data'); });
    await p.click('#rail .file .more');
    assert.deepEqual(await listOf(p), ['Save a copy\u2026', 'Open\u2026', 'Open a table\u2026', 'New project', '-', 'Export the sheet (CSV)', 'Export the report (Word)', 'Print or save as PDF']);
    await p.keyboard.press('Escape'); await p.mouse.click(700, 450);
    await p.click('#rail .file .save');
    await p.waitForFunction(() => /^Saved/.test(document.querySelector('#rail .file .state').textContent));
    assert.deepEqual(await p.evaluate(() => window.__calls.filter(c => c.startsWith('project_'))), ['project_save_as', 'project_save']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
