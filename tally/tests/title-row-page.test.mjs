// Job title-row-build (27 Nov 2026), design key title-row-b (docs/jobs/question-flow/title-row-window/TR-B.png): the
// label rows inside the datasheet, the Labels bar above it and the field of research window, in the built page
// (Tally.html) in Chromium at 1440 x 900. Step 0 first: the header the job builds on, as it is drawn after a paste.
// Run from tally/: node build.mjs && node --test tests/title-row-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// Since 29 Nov 2026 new data wait for the user to confirm the column names in the right panel (panel.js drawArrive):
// each paste here is confirmed with the panel's own Confirm button, as the user would.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
/* TR_SHOTS=<folder>: the walk at the end saves its pictures there (docs/jobs/title-row-build/) */
const SHOTS = process.env.TR_SHOTS || null;
/* the data of the design picture (style-b.html) */
const TRB = ['Mouse ID\tDiet\tWeight day 0 (g)\tWeight day 7 (g)\tWeight day 14 (g)',
  ...Array.from({ length: 8 }, (_, k) => { const i = k + 1; return [`M${String(i).padStart(2, '0')}`, i % 2 ? 'Low fat' : 'High fat', (21 + i * 0.2).toFixed(1), (22 + i * 0.3).toFixed(1), (23 + i * 0.4).toFixed(1)].join('\t'); })].join('\n');

/* Changed 1 Dec 2026 on Daniel's words (tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt): "most fields of research do not use a species/strain": the rows are drawn by rule only when the sheet's field is a
   living-things one. The tests below that draw or type into Species and Strain take a sheet whose word list is Mice (LIVING); what each asserts about the rows is unchanged. */
const LIVING = 'mice';
async function open(opts = {}) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  if (opts.home) return { b, c, p, errors };
  /* opts.field: the user's first tick is a study of that word list (a living thing), so the sheet, which has no pack of its own yet, is of a living field */
  if (opts.field) await p.evaluate(a => { if (a.includes('.')) return window.TallyField.choose(a); let id = null; for (const d of window.OSCAIL_FIELD_TREE.domains) for (const q of d.panels) for (const x of q.studies) if (!id && (x.pack || x.id) === a) id = x.id; if (!id) throw new Error('no study ' + a); window.TallyField.setFields([id]); }, opts.field);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Mouse diets', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel .rp-card');
  if (opts.paste !== false) await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TRB);
  return { b, c, p, errors };
}

/* ---------- step 0: what exists ---------- */

test('step 0: after a paste the header shows each title (measurement, unit; the date under it), a letter per column, and the rows are numbered from 1', async () => {
  const { b, p, errors } = await open();
  try {
    const r = await p.evaluate(() => ({
      n: [...document.querySelectorAll('#data .gh .n')].slice(0, 5).map(x => x.textContent),
      w: [...document.querySelectorAll('#data .gh .w')].slice(0, 5).map(x => x.textContent),
      cl: [...document.querySelectorAll('#data .gh .cl')].slice(0, 5).map(x => x.textContent),
      rows: [...document.querySelectorAll('#data .grow')].slice(0, 3).map(g => [...g.children].slice(0, 6).map(x => x.textContent)),
      head: document.querySelector('#data .ghead').getBoundingClientRect().top <= document.querySelector('#data .grow').getBoundingClientRect().top,
    }));
    assert.deepEqual(r.n, ['Mouse ID', 'Diet', 'Weight (g)', 'Weight (g)', 'Weight (g)']);
    assert.deepEqual(r.w, ['', '', 'day 0', 'day 7', 'day 14']);
    assert.deepEqual(r.cl, ['A', 'B', 'C', 'D', 'E']);
    assert.deepEqual(r.rows, [['1', 'M01', 'Low fat', '21.2', '22.3', '23.4'], ['2', 'M02', 'High fat', '21.4', '22.6', '23.8'], ['3', 'M03', 'Low fat', '21.6', '22.9', '24.2']]);
    assert.ok(r.head);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 0: file text in a title is shown as text, never run as markup', async () => {
  const { b, p, errors } = await open({ paste: false });
  try {
    await p.evaluate(() => window.Grid.paste('<img src=x onerror="window.__hit=1">\t<b>Diet</b>\nM01\tLow'));
    const r = await p.evaluate(() => ({ n: [...document.querySelectorAll('#data .gh .n')].slice(0, 2).map(x => x.textContent), img: document.querySelectorAll('#data .ghead img, #data .ghead b').length, hit: window.__hit || 0 }));
    assert.deepEqual(r, { n: ['<img src=x onerror="window.__hit=1">', '<b>Diet</b>'], img: 0, hit: 0 });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- step 1: the label rows inside the sheet ---------- */

/* New 1 Dec 2026 on Daniel's words (tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt):
   "most fields of research do not use a species/strain because that's mostly restricted to biology and Tally is for Everyone". A sheet with no field, and one whose field is no living thing
   (psychology, chemistry), have no Species and no Strain row; a living one (Mice) has both. */
test('step 1: Species and Strain rows are drawn only when the sheet\'s field calls for them: none with no field, none for psychology or chemistry, both for Mice', async () => {
  const names = async o => { const { b, p, errors } = await open(o); try { assert.deepEqual(errors, []); return (await rows(p)).map(x => x.name); } finally { await b.close(); } };
  for (const o of [{}, { field: 'psychology' }, { field: 'physical.chemistry' }]) {
    const n = await names(o);
    assert.ok(n.includes('Date started') && !n.includes('Species') && !n.includes('Strain or line'), JSON.stringify(o) + ': ' + n.join(', '));
  }
  const m = await names({ field: LIVING }); assert.ok(m.includes('Species') && m.includes('Strain or line'), m.join(', '));
});



/* what the label rows show: the gutter, and per row the text of each of the first five columns ("(grey)" for a copied answer; "[box]" for a box to fill in) */
const rows = p => p.evaluate(() => [...document.querySelectorAll('#data .glab .lrow')].map(r => {
  const g = r.querySelector('.lg'), tick = g.querySelector('input[type=checkbox]');
  return { name: g.querySelector('.lf > span') ? g.querySelector('.lf > span').textContent : g.textContent, rec: g.querySelector('.lrec') ? g.querySelector('.lrec').textContent : '', tick: tick ? tick.checked : null,
    cells: [...r.querySelectorAll('.lc')].slice(0, 5).map(c => c.querySelector('input, select') ? '[box]' : c.querySelector('.lv') ? c.querySelector('.lv').textContent + (c.querySelector('.lv.cp') ? ' (grey)' : '') : '') };
}));
const type = async (p, k, v) => { await p.fill(`#data .glab .lc.open [data-k="${k}"]`, v); await p.keyboard.press('Tab'); await p.waitForTimeout(40); };
const info = (p, c) => p.evaluate(j => JSON.parse(JSON.stringify(window.TallyApp.table().meta.cols[j])), c);
/* column A of the picture */
async function fillA(p) {
  await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'id');
  await type(p, 'one', 'mouse'); await type(p, 'species', 'Mus musculus'); await type(p, 'strain', 'C57BL/6J'); await type(p, 'started', '28 Oct 2026'); await type(p, 'kept', 'Room 2, rack 1');
}

test('step 1: after a paste the label rows open inside the sheet, between the titles and the data: one row per field in the order of the design, the first column open, only it with boxes', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    const r = await rows(p);
    assert.deepEqual(r.map(x => x.name), ['This column holds', 'One is called', 'More information', 'Species', 'Strain or line', 'Date started', 'Where kept', 'Measured by']);   /* no What was measured and no Notes row (header audit, 8 Dec 2026: nothing reads them) */
    assert.deepEqual(r.map(x => x.rec), ['', '', '', 'Recommended', 'Recommended', '', '', '']);
    assert.deepEqual(r.map(x => x.tick), [false, true, null, true, true, true, true, false], 'ticked for copying as in the picture');
    for (const x of r) assert.deepEqual(x.cells, x.tick === null ? ['', '', '', '', ''] : ['[box]', '', '', '', ''], x.name);
    const g = await p.evaluate(() => {
      const box = e => e.getBoundingClientRect(), wrap = document.querySelector('#data .gwrap'), head = box(wrap.querySelector('.ghead')), lab = box(wrap.querySelector('.glab')), first = box(wrap.querySelector('.grow'));
      const cols = [0, 1, 2, 3].map(c => { const h = box(wrap.querySelector(`.gh[data-c="${c}"]`)), cell = box(wrap.querySelector(`.grow .gc[data-c="${c}"]`)); return [...wrap.querySelectorAll('.glab .lrow')].every(r => { const l = box(r.querySelectorAll('.lc')[c]); return Math.abs(l.left - h.left) < 1 && Math.abs(l.width - h.width) < 1 && Math.abs(l.left - cell.left) < 1 && Math.abs(l.width - cell.width) < 1; }); });
      const gut = [...wrap.querySelectorAll('.glab .lg')].map(e => Math.round(box(e).width)), corner = wrap.querySelector('.gcorner'), all = corner.querySelector('input[type=checkbox]');
      return { between: Math.abs(lab.top - head.bottom) < 1.5 && Math.abs(first.top - lab.bottom) < 1.5, cols, gutter: [...new Set(gut)].length === 1 && Math.abs(gut[0] - box(corner).width) < 1 && Math.abs(gut[0] - box(wrap.querySelector('.grow .gn')).width) < 1,
        copy: corner.textContent, all: [all.checked, all.indeterminate], open: [...wrap.querySelectorAll('.gh.lb-open')].map(e => e.dataset.c), boxes: wrap.querySelectorAll('.glab .lc:not(.open) input, .glab .lc:not(.open) select').length,
        openW: box(wrap.querySelector('.gh.lb-open')).width > box(wrap.querySelector('.gh[data-c="1"]')).width, rowNo: wrap.querySelector('.grow .gn').textContent, state: window.TallyLabels.state().open };
    });
    /* changed 5 Dec 2026 (Daniel: "move the Copy / Copy selected buttons right beside the toggle ticks"): the corner holds the tick for all and the two Copy buttons */
    assert.deepEqual(g, { between: true, cols: [true, true, true, true], gutter: true, copy: 'Copy to allCopy to selected', all: [false, true], open: ['0'], boxes: 0, openW: true, rowNo: '1', state: 0 });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: an answer typed in the open column is kept with the column, stays out of the data cells, and Undo takes it back', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p);
    assert.deepEqual((await info(p, 0)).info, { holds: 'id', one: 'mouse', species: 'Mus musculus', strain: 'C57BL/6J', started: '28 Oct 2026', kept: 'Room 2, rack 1' });
    assert.deepEqual(await p.evaluate(() => [window.TallyApp.table().cols[0].cells[0], document.querySelectorAll('#data .gedit').length]), ['M01', 0], 'typing a label never types into a cell');
    /* the plural beside "One is called", worked out, and as typed */
    assert.equal(await p.inputValue('#data .glab .lc.open [data-k="many"]'), 'mice');
    await type(p, 'many', 'mouses'); assert.equal((await info(p, 0)).info.many, 'mouses');
    /* the list of "This column holds" speaks of what one is called */
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .glab [data-k="holds"] option')].map(o => o.textContent)), ['Choose', 'The ID of each mouse', 'The group each mouse was in', 'A measurement', 'A date or a time', 'Something else']);
    /* Enter goes to the next box and keeps what was typed; Escape leaves the box as it was */
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 2, rack 1'); await p.keyboard.press('Enter'); await p.waitForTimeout(40);
    assert.equal(await p.evaluate(() => document.activeElement.dataset.k), 'by');   /* Measured by is the last row since 8 Dec 2026 (no Notes) */
    await p.keyboard.type('Aoife'); await p.keyboard.press('Enter'); await p.waitForTimeout(40);
    await p.click('#data .glab .lc.open [data-k="by"]'); await p.keyboard.type(' checked twice'); await p.keyboard.press('Escape'); await p.waitForTimeout(40);
    assert.deepEqual([(await info(p, 0)).info.by, (await info(p, 0)).info.notes], ['Aoife', undefined]);
    await p.evaluate(() => window.Grid.undo()); assert.equal((await info(p, 0)).info.by, undefined, 'Undo takes the last answer back');
    await p.evaluate(() => window.Grid.redo()); assert.equal((await info(p, 0)).info.by, 'Aoife');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: a click on a column title opens that column: its own answers in the normal text, copied ones in grey, boxes only in the open one; a measurement column adds its four rows', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p);
    await p.evaluate(() => { const t = window.TallyApp.table(), X = window.TallySheet; X.copyLabels(t, 0, ['one', 'species'], X.usedCols(t), false); window.Grid.render(true); });
    await p.click('#data .gh[data-c="1"] .n');
    assert.equal(await p.evaluate(() => window.TallyLabels.state().open), 1);
    await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'group'); await p.waitForTimeout(40);
    await type(p, 'kept', 'Room 5');
    await p.click('#data .gh[data-c="2"] .n');
    let r = await rows(p);
    assert.deepEqual(r.find(x => x.name === 'This column holds').cells, ['The ID of each mouse', 'The group each mouse was in', '[box]', '', '']);
    assert.deepEqual(r.find(x => x.name === 'One is called').cells, ['mouse', 'mouse (grey)', '[box]', 'mouse (grey)', 'mouse (grey)']);
    assert.deepEqual(r.find(x => x.name === 'Where kept').cells, ['Room 2, rack 1', 'Room 5', '[box]', '', '']);
    assert.equal(await p.inputValue('#data .glab .lc.open [data-k="species"]'), 'Mus musculus', 'the open column shows a copied answer in its box');
    /* grey is lighter than a column's own answer, and not the only difference: it is thinner too */
    const look = await p.evaluate(() => { const own = getComputedStyle(document.querySelector('#data .glab .lv:not(.cp)')), cp = getComputedStyle(document.querySelector('#data .glab .lv.cp')); return { differs: own.color !== cp.color, own: own.fontWeight, cp: cp.fontWeight }; });
    assert.deepEqual(look, { differs: true, own: '400', cp: '300' });
    /* column C said to be a measurement: What was measured, Unit, Sort of number, Date measured, started from its title */
    await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'measure'); await p.waitForTimeout(40);
    r = await rows(p);
    assert.deepEqual(r.map(x => x.name), ['This column holds', 'One is called', 'Unit', 'Sort of number', 'Date measured', 'More information', 'Species', 'Strain or line', 'Date started', 'Where kept', 'Measured by']);
    assert.equal(r.find(x => x.name === 'Date measured').tick, false, 'Date measured is not ticked for copying');
    assert.deepEqual(await p.evaluate(() => ['unit', 'dmeasured'].map(k => document.querySelector(`#data .glab .lc.open [data-k="${k}"]`).value)), ['g', 'day 0']);
    await type(p, 'unit', 'kg');
    assert.deepEqual(await p.evaluate(() => [document.querySelector('#data .gh[data-c="2"] .n').textContent, window.TallyApp.table().cols[2].name]), ['Weight (kg)', 'Weight day 0 (kg)'], 'the unit typed in the row is the unit of the title');
    /* the calendar button is beside the date box */
    assert.equal(await p.evaluate(() => document.querySelectorAll('#data .glab .lrow[data-k="started"] .lcal, #data .glab .lrow[data-k="dmeasured"] .lcal').length), 2);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: the "Copy" box above the gutter ticks every row or none, and shows a dash when only some are ticked', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    const all = () => p.evaluate(() => { const a = document.querySelector('#data .gcorner input[type=checkbox]'); return [a.checked, a.indeterminate, [...document.querySelectorAll('#data .glab .lg input[type=checkbox]')].filter(x => x.checked).length]; });
    assert.deepEqual(await all(), [false, true, 5]);
    await p.click('#data .gcorner input[type=checkbox]'); assert.deepEqual(await all(), [true, false, 7]);
    await p.click('#data .gcorner input[type=checkbox]'); assert.deepEqual(await all(), [false, false, 0]);
    await p.click('#data .glab .lrow[data-k="species"] .lg input[type=checkbox]'); assert.deepEqual(await all(), [false, true, 1]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: text typed or loaded into a label is shown as text in every column, never run as markup; every word of the rows is at least 13 px and nothing is cut', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    const EVIL = '<img src=x onerror="window.__hit=1"><b>x</b>';
    await type(p, 'species', EVIL);
    await p.evaluate(() => { const t = window.TallyApp.table(), X = window.TallySheet; X.copyLabels(t, 0, ['species'], X.usedCols(t), false); window.Grid.render(true); });
    const r = await p.evaluate(() => ({ text: document.querySelector('#data .glab .lrow[data-k="species"] .lc[data-c="1"] .lv').textContent, tip: document.querySelector('#data .glab .lrow[data-k="species"] .lc[data-c="1"]').title, els: document.querySelectorAll('#data .glab img, #data .glab b').length, hit: window.__hit || 0 }));
    assert.deepEqual(r, { text: EVIL, tip: EVIL, els: 0, hit: 0 });
    const m = await p.evaluate(() => {
      const px = e => parseFloat(getComputedStyle(e).fontSize), vis = e => !!(e.offsetWidth || e.offsetHeight), wrap = document.querySelector('#data .gwrap');
      const texts = [...wrap.querySelectorAll('.glab *, .gcorner *')].filter(e => vis(e) && ([...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) || /^(INPUT|SELECT)$/.test(e.tagName)));
      const gut = [...wrap.querySelectorAll('.glab .lg .lf, .glab .lsec .lg')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent);
      return { min: Math.min(...texts.map(px)), cutNames: gut, pageScroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
    });
    assert.ok(m.min >= 13, `smallest writing ${m.min} px`);
    assert.deepEqual([m.cutNames, m.pageScroll], [[], false]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: the label answers are saved with the project and are there again after the page is loaded anew', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p);
    await p.evaluate(() => { const t = window.TallyApp.table(), X = window.TallySheet; window.Grid.record('Copy labels'); X.copyLabels(t, 0, ['one', 'species', 'strain', 'started', 'kept'], X.usedCols(t), false); window.TallyApp.changed ? window.TallyApp.changed() : 0; window.Grid.render(true); });
    await type(p, 'by', 'Aoife');
    await p.waitForTimeout(700);                                   /* the project is saved a short pause after an edit */
    await p.reload();
    await p.evaluate(() => { const pr = window.TallyProjects.load().projects.find(x => x.name === 'Mouse diets'); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel', { state: 'attached' });
    assert.deepEqual((await info(p, 0)).info, { holds: 'id', one: 'mouse', species: 'Mus musculus', strain: 'C57BL/6J', started: '28 Oct 2026', kept: 'Room 2, rack 1', by: 'Aoife' });
    assert.deepEqual([(await info(p, 4)).info, (await info(p, 4)).copied], [{ one: 'mouse', species: 'Mus musculus', strain: 'C57BL/6J', started: '28 Oct 2026', kept: 'Room 2, rack 1' }, ['one', 'species', 'strain', 'started', 'kept']]);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .gh .n')].slice(0, 5).map(x => x.textContent)), ['Mouse ID', 'Diet', 'Weight (g)', 'Weight (g)', 'Weight (g)']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- step 2: the bar above the sheet ---------- */

/* the words of the bar, left to right (the hint and Copy to selected are kept together as one group) */
const barOf = p => p.evaluate(() => { const b = document.querySelector('#data .glbar'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(b) ? [...b.children].filter(vis).flatMap(e => (e.classList.contains('lgrp') ? [...e.children] : [e])).map(e => e.textContent) : null; });
const ctrl = (p, c) => p.click(`#data .gh[data-c="${c}"] .n`, { modifiers: ['Control'] });
/* a click under a column, in its label cell of the row "Where kept" */
const under = (p, c, mod) => p.click(`#data .glab .lrow[data-k="kept"] .lc[data-c="${c}"]`, mod ? { modifiers: ['Control'] } : {});

/* Changed 4 Dec 2026 on Daniel's words (tally/docs/design/raw/2026-12-04-daniel-discard-sketch-start-part-a-real-app-session_01UZiJVASpD3iQbLyM1LR9LA.txt): "one Done button", kept in a quiet footer under the sheet, not in the bar */
/* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...): "move the Copy / Copy selected buttons right beside the toggle ticks that choose what is copied": the bar keeps Labels, Field and Hide labels; Copy to all and Copy to selected sit beside the Copy ticks (.lall) */
test('step 2: the bar reads Labels, Copy to all, Copy to selected (the Ctrl hint in grey italics is in the footer), Hide labels (Done is in the quiet footer); the hover words are Daniel\'s; nothing is cut', async () => {
  const { b, p, errors } = await open();
  try {
    assert.deepEqual(await barOf(p), ['Labels']);   /* no Field chip since 8 Dec 2026: the field is not asked */   /* no Hide labels button (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
    const r = await p.evaluate(() => {
      const bar = document.querySelector('#data .glbar'), q = s => bar.querySelector(s), box = e => e.getBoundingClientRect(), hint = document.querySelector('#data .glfoot .lhint'), cs = hint ? getComputedStyle(hint) : { fontStyle: null, color: null, fontSize: '13' }, wrap = document.querySelector('#data .gwrap');
      const cq = s => document.querySelector('#data .lall ' + s);
      return { all: cq('[data-act=all]').title, sel: cq('[data-act=selected]').title, selOff: cq('[data-act=selected]').disabled, italic: cs.fontStyle, grey: cs.color, hintPx: parseFloat(cs.fontSize),
        hintLeft: !hint,   /* Changed again 4 Dec 2026 on Daniel's words (AGENTS.md "No clutter", 21 Nov: "You have a real problem with cluttering things"): the grey hint is removed; the Ctrl sentence stays in the Copy to selected hover words. Earlier: ("the bar no longer wraps at 1280 px", Part A brief): the grey hint moved from the bar to the footer, left of Done */
        inside: [...bar.querySelectorAll('h2, .lfield, button')].every(e => box(e).left >= box(bar).left && box(e).right <= box(bar).right + .5 && e.scrollWidth <= e.clientWidth + 1), above: box(bar).bottom <= box(wrap).top, sameWidth: Math.abs(box(bar).width - box(wrap).width) < 1.5,
        min: Math.min(...[...bar.querySelectorAll('*')].map(e => parseFloat(getComputedStyle(e).fontSize))), done: getComputedStyle(document.querySelector('#data .glfoot [data-act=done]')).backgroundColor, inBar: !!q('[data-act=done]'), tools: !!document.querySelector('#data .gtools').offsetHeight,
        pageScroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight };
    });
    assert.deepEqual(r, { all: 'Copies to all column headers', sel: 'Copies to all highlighted column headers. Select several with Ctrl and click', selOff: true, italic: null, grey: null, hintPx: r.hintPx,
      hintLeft: true, inside: true, above: true, sameWidth: true, min: r.min, done: 'rgba(0, 0, 0, 0)', inBar: false, tools: true, pageScroll: false });
    assert.ok(r.min >= 13 && r.hintPx >= 13, `smallest writing ${r.min} px`);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 2: Copy to all copies the ticked rows of the open column to every column with data, in grey; the empty columns that fill the sheet get nothing', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p);
    await p.click('#data .lall [data-act=all]');
    const r = await rows(p);
    assert.deepEqual(r.find(x => x.name === 'One is called').cells, ['[box]', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)']);
    assert.deepEqual(r.find(x => x.name === 'Species').cells, ['[box]', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)']);
    assert.deepEqual(r.find(x => x.name === 'Where kept').cells.slice(1), new Array(4).fill('Room 2, rack 1 (grey)'));
    assert.deepEqual(r.find(x => x.name === 'This column holds').cells, ['[box]', '', '', '', ''], 'not ticked: not copied');
    assert.equal((await info(p, 5)).info, undefined, 'column F is empty: nothing copied to it');
    /* what is being typed is kept before the copy: no need to leave the box first */
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 3'); await p.click('#data .lall [data-act=all]');
    assert.deepEqual((await rows(p)).find(x => x.name === 'Where kept').cells.slice(1), new Array(4).fill('Room 3 (grey)'));
    /* one Undo takes the copy back */
    await p.evaluate(() => window.Grid.undo());
    assert.deepEqual((await rows(p)).find(x => x.name === 'Where kept').cells.slice(1), new Array(4).fill('Room 2, rack 1 (grey)'));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 2: Ctrl and click on titles selects several (a tick and a frame, not colour alone); Copy to selected copies to those only', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p);
    assert.equal(await p.evaluate(() => document.querySelector('#data .lall [data-act=selected]').disabled), true);
    await ctrl(p, 2); await ctrl(p, 3); await ctrl(p, 4);
    const s = await p.evaluate(() => ({ sel: [...document.querySelectorAll('#data .gh.lb-sel')].map(e => e.dataset.c), aria: [...document.querySelectorAll('#data .gh[aria-selected="true"]')].map(e => e.dataset.c), open: window.TallyLabels.state().open,
      tick: getComputedStyle(document.querySelector('#data .gh.lb-sel'), '::before').content, off: document.querySelector('#data .lall [data-act=selected]').disabled }));
    assert.deepEqual(s, { sel: ['2', '3', '4'], aria: ['0', '2', '3', '4'], open: 0, tick: '"✓"', off: false });
    await p.click('#data .lall [data-act=selected]');
    const r = await rows(p);
    assert.deepEqual(r.find(x => x.name === 'One is called').cells, ['[box]', '', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)']);
    assert.deepEqual(r.find(x => x.name === 'Strain or line').cells, ['[box]', '', 'C57BL/6J (grey)', 'C57BL/6J (grey)', 'C57BL/6J (grey)']);
    await ctrl(p, 3);
    assert.deepEqual(await p.evaluate(() => window.TallyLabels.state().picked), [2, 4], 'Ctrl and click again takes a column out');
    /* by keyboard: a title takes the focus; Enter opens its column, Ctrl and Enter selects it */
    await p.focus('#data .gh[data-c="1"]'); await p.keyboard.press('Control+Enter');
    assert.deepEqual(await p.evaluate(() => window.TallyLabels.state().picked), [1, 2, 4]);
    await p.focus('#data .gh[data-c="3"]'); await p.keyboard.press('Enter');
    assert.deepEqual(await p.evaluate(() => [window.TallyLabels.state().open, window.TallyLabels.state().picked, document.querySelectorAll('#data .gedit').length]), [3, [], 0]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 2: a double-click on a title takes the rows away and keeps the bar (a double-click brings them back); Done closes the bar; the column menu opens the rows again', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p);
    const view = () => p.evaluate(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), w = document.querySelector('#data .gwrap'); return { rows: w.querySelectorAll('.glab .lrow').length, lab: vis(w.querySelector('.glab')), gutter: Math.round(w.querySelector('.grow .gn').getBoundingClientRect().width) > 100, first: w.querySelector('.grow .gc').textContent }; });
    assert.deepEqual(await view(), { rows: 8, lab: true, gutter: true, first: 'M01' });
    /* the rows close and open by a double-click on a column title (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
    await p.dblclick('#data .gh[data-c="0"] .n');
    assert.deepEqual(await view(), { rows: 0, lab: false, gutter: false, first: 'M01' });
    assert.deepEqual(await barOf(p), ['Labels']);   /* no Field chip since 8 Dec 2026 */
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('tally.labelrows')).show), false, 'the choice is kept on this computer');
    await p.dblclick('#data .gh[data-c="0"] .n');
    assert.deepEqual(await view(), { rows: 8, lab: true, gutter: true, first: 'M01' });
    assert.equal(await p.inputValue('#data .glab .lc.open [data-k="species"]'), 'Mus musculus', 'hiding loses nothing');
    await p.click('#data .glfoot [data-act=done]');
    assert.deepEqual([await barOf(p), await view()], [null, { rows: 0, lab: false, gutter: false, first: 'M01' }]);
    assert.equal((await info(p, 0)).info.species, 'Mus musculus', 'Done keeps the answers');
    await p.click('#data .gh[data-c="1"] .n', { button: 'right' });
    await p.click('text="Label this column"');
    assert.deepEqual([await p.evaluate(() => window.TallyLabels.state().open), (await view()).rows, (await barOf(p))[0]], [1, 8, 'Labels']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 2: scrolled sideways, the gutter with the field names and the row numbers stays in view and over the columns; scrolled down, the label rows go with the data and the titles stay', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p); await p.click('#data .lall [data-act=all]');
    const r = await p.evaluate(async () => {
      const w = document.querySelector('#data .gwrap'), box = e => e.getBoundingClientRect(), tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      w.scrollLeft = 260; await tick();
      const gn = w.querySelector('.grow .gn'), lg = w.querySelector('.glab .lrow[data-k="species"] .lg'), wl = box(w).left;
      const top = (e, dx) => { const q = box(e); const hit = document.elementFromPoint(q.left + dx, q.top + q.height / 2); return !!hit && (hit === e || e.contains(hit)); };
      const side = { gn: Math.abs(box(gn).left - wl) < 3 && top(gn, 30) && gn.textContent === '1', lg: Math.abs(box(lg).left - wl) < 3 && top(lg, 60), name: lg.textContent };
      w.scrollLeft = 0; w.scrollTop = 600; await tick();
      const head = box(w.querySelector('.ghead')), lab = box(w.querySelector('.glab'));
      const down = { head: Math.abs(head.top - box(w).top) < 3, labGone: lab.bottom <= head.bottom + 1, row: [...w.querySelectorAll('.grow .gn')].some(e => box(e).top >= head.bottom - 1 && box(e).bottom <= box(w).bottom && e.textContent !== '') };
      w.scrollTop = 0; await tick();
      return { side, down, back: Math.abs(box(w.querySelector('.grow')).top - box(w.querySelector('.glab')).bottom) < 1.5 && w.querySelector('.grow .gn').textContent === '1' };
    });
    assert.deepEqual(r, { side: { gn: true, lg: true, name: 'SpeciesRecommended' }, down: { head: true, labGone: true, row: true }, back: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 2: while the right panel asks the user to point at column titles, a title still answers the panel; a click under a column, in its label cells, opens it, and with Ctrl selects it', async () => {
  const { b, p, errors } = await open();
  try {
    /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'mice', '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
    assert.equal(await p.evaluate(() => document.querySelector('#rpanel .rp-cq').dataset.card), 'C1');
    await p.click('#data .gh[data-c="2"] .n');
    assert.deepEqual(await p.evaluate(() => [window.TallyApp.table().meta.labels.cols[2].role, window.TallyLabels.state().open]), ['measure', 0], 'the title was the panel\'s answer; the open column stays');
    await under(p, 1);
    assert.deepEqual(await p.evaluate(() => [window.TallyLabels.state().open, window.TallyApp.table().meta.labels.cols.slice(0, 5).map(x => x.role)]), [0, ['none', 'measure', 'none', 'none', 'none']], 'changed 28 Nov 2026 (Q143 c): the click under a closed column is the panel\'s answer, as a click on its title; the column is not opened');
    await under(p, 3, true); await under(p, 4, true); await under(p, 1, true);
    assert.deepEqual(await p.evaluate(() => [window.TallyLabels.state().open, window.TallyLabels.state().picked, window.TallyApp.table().meta.labels.cols.slice(0, 5).map(x => x.role)]), [0, [], ['none', 'none', 'none', 'measure', 'measure']]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- fix round, 28 Nov 2026 (Daniel, Q140: docs/design/raw/2026-11-28-daniel-stop-tiny-pictures-get-this-done-move-on-...txt): the right panel folds while the label rows are in use ---------- */

const fold = p => p.evaluate(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), box = e => e.getBoundingClientRect(), w = document.querySelector('#data .gwrap'), strip = document.querySelector('#data .glfold');
  return { folded: document.body.classList.contains('lbfold'), panel: vis(document.getElementById('rpanel')), strip: vis(strip), stripW: vis(strip) ? Math.round(box(strip).width) : 0,
    cols: [...w.querySelectorAll('.gh')].filter(h => h.querySelector('.n').textContent && box(h).left >= box(w).left && box(h).right <= box(w).right + .5).length,
    cut: [...w.querySelectorAll('.glab .lv')].filter(e => e.scrollWidth > e.clientWidth + 1 && e.closest('.lc').title !== e.textContent).map(e => e.textContent),   /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-no-row-number-fallback-same-width-smaller-cells-preview-cost-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Then all the cells will be different sizes and it will look cluttered. Just make them smaller."; preview v2 approved: "Preview 2 is good to go"): every column one width, so a long copied answer may be cut, and is then read whole on its cell's tooltip */ fills: box(strip.hidden ? document.getElementById('rpanel') : strip).left - box(w).right <= 20 && 900 - box(vis(document.querySelector('#data .glfoot')) ? document.querySelector('#data .glfoot') : w).bottom <= 20,
    pageScroll: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight }; });

test('fix round: after the paste the panel is still there; once the label rows are used it folds to a thin strip: all five columns are in view at 1440 x 900 and no copied answer is cut', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    let f = await fold(p);
    assert.deepEqual([f.folded, f.panel, f.strip], [false, true, false], 'the question in the panel can be answered straight after the paste');
    await fillA(p); await under(p, 1); await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'group'); await p.waitForTimeout(40); await under(p, 0);
    await p.click('#data .lall [data-act=all]'); await p.waitForTimeout(80);
    f = await fold(p);
    assert.deepEqual(f, { folded: true, panel: false, strip: true, stripW: f.stripW, cols: 5, cut: [], fills: true, pageScroll: false });
    assert.ok(f.stripW >= 24 && f.stripW <= 60, `the strip is thin: ${f.stripW} px`);
    assert.deepEqual(await p.evaluate(() => { const s = document.querySelector('#data .glfold'); return [s.tagName, s.getAttribute('aria-label'), s.textContent, parseFloat(getComputedStyle(s).fontSize) >= 13]; }), ['BUTTON', 'Show the questions', 'Questions', true]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round: a click on a column title never folds the panel (the panel\'s own questions ask for clicks on titles); a click under the column, in the label rows, does', async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('#data .gh[data-c="1"] .n'); await p.waitForTimeout(80);
    assert.deepEqual([await p.evaluate(() => window.TallyLabels.state().open), (await fold(p)).folded, (await fold(p)).panel], [1, false, true]);
    await p.focus('#data .gh[data-c="1"]'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
    assert.deepEqual([await p.evaluate(() => window.TallyLabels.state().open), (await fold(p)).folded], [2, false]);
    await under(p, 0); await p.waitForTimeout(80);
    assert.deepEqual([await p.evaluate(() => window.TallyLabels.state().open), (await fold(p)).folded, (await fold(p)).panel], [0, true, false]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round: one click on the strip opens the panel again and it stays open; closing the rows (a double-click on a title) and Done unfold it too', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await type(p, 'species', 'Mus musculus'); await p.waitForTimeout(80);
    assert.deepEqual([(await fold(p)).folded, (await fold(p)).panel], [true, false]);
    await p.click('#data .glfold'); await p.waitForTimeout(80);
    let f = await fold(p);
    assert.deepEqual([f.folded, f.panel, f.strip, f.fills], [false, true, false, true]);
    assert.equal(await p.evaluate(() => document.getElementById('rpanel').contains(document.activeElement)), true, 'the keyboard is in the panel that was opened');
    await type(p, 'strain', 'C57BL/6J'); await p.waitForTimeout(80);
    assert.deepEqual([(await fold(p)).folded, (await fold(p)).panel], [false, true], 'opened by the user: it stays open');
    assert.equal((await info(p, 0)).info.strain, 'C57BL/6J');
    await b.close();
    for (const act of ['hide', 'done']) {
      const x = await open({ field: LIVING });
      await type(x.p, 'species', 'Mus musculus'); await x.p.waitForTimeout(80);
      assert.equal((await fold(x.p)).folded, true, act);
      if (act === 'done') await x.p.click('#data .glfoot [data-act=done]'); else await x.p.dblclick('#data .gh[data-c="0"] .n');   /* hide: a double-click on a title (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
      await x.p.waitForTimeout(80);
      f = await fold(x.p);
      assert.deepEqual([f.folded, f.panel, f.strip, f.fills, f.pageScroll], [false, true, false, true, false], act);
      assert.deepEqual(x.errors, []);
      await x.b.close();
    }
    assert.deepEqual(errors, []);
  } finally { await b.close().catch(() => {}); }
});

/* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-polish-screenshots-review-tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
   "why it's not flush over the column as it should be. So the numbered ... rows below are not highlighted", and the blank-cells manager's check of 5 Dec:
   "No column may ever be hidden or covered, scrolled or not ... flush highlight over the column without pinning is what Daniel asked for". The open
   column no longer stays pinned beside the gutter (pinned, it covered the column beside it); it scrolls with its column, and a box that takes the
   focus is brought clear of the gutter, so its boxes are still never cut while they are used (tests/blank-cells-page.test.mjs: nothing covered). */
test('fix round: scrolled sideways, the open column scrolls with its column, flush; a box that takes the focus is brought whole beside the gutter', async () => {
  const { b, p, errors } = await open({ field: LIVING });
  try {
    await fillA(p); await p.click('#data .lall [data-act=all]'); await p.waitForTimeout(80);
    await p.click('#data .glfold'); await p.waitForTimeout(80);                    /* the narrow sheet, panel open */
    const r = await p.evaluate(async () => {
      const w = document.querySelector('#data .gwrap'), box = e => e.getBoundingClientRect(), tick = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      w.scrollLeft = 400; await tick();
      const scrolled = w.scrollLeft > 100, h = box(w.querySelector('.gh.lb-open')), lc = box(w.querySelector('.glab .lc.open'));
      const inp = w.querySelector('.glab .lc.open [data-k="species"]'); inp.focus(); await tick();
      const gut = box(w.querySelector('.glab .lrow[data-k="species"] .lg')).right, q = box(inp), hit = document.elementFromPoint(q.left + 4, q.top + q.height / 2);
      return { scrolled, flush: Math.abs(h.left - lc.left) < 1 && Math.abs(h.right - lc.right) < 1, whole: q.left >= gut - .5 && q.right <= box(w).right, onTop: hit === inp };
    });
    assert.deepEqual(r, { scrolled: true, flush: true, whole: true, onTop: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- step 3: the field of research window at "Tally stats" ---------- */

/* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old grouped-window pin is replaced, not removed. */
const win = p => p.evaluate(() => { const d = document.querySelector('dialog.fwin'); if (!d || !d.open) return null; return { h: d.querySelector('h1').textContent,
  domains: [...d.querySelectorAll('[aria-level="1"]')].map(x => x.querySelector('.nm').textContent),
  buttons: [...d.querySelectorAll('.fbtn')].map(x => [x.textContent, x.disabled]), ticks: [...d.querySelectorAll('.fchip')].map(x => x.textContent) }; });
const DOMAINS = ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities'];
const tickIn = async (p, scope, path) => { for (const id of path.slice(0, -1)) { const e = p.locator(scope + ' [data-id="' + id + '"]'); if ((await e.getAttribute('aria-expanded')) === 'false') await e.locator('> .frow .nm').click(); } await p.click(scope + ' [data-id="' + path[path.length - 1] + '"] > .frow .bx'); };
const startStats = p => p.click('#home .dway[data-way="stats"]');   /* New Analysis since 8 Dec 2026 */
const onSheet = p => p.evaluate(() => ({ data: !document.getElementById('data').hidden, project: window.TallyProjects.project() ? window.TallyProjects.project().name : null }));

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window is no longer opened (Daniel: "that needs to go out") */
/* removed 8 Dec 2026 (job stats-first-ui): the field of research window and the Field chip are gone (Daniel, 8 Dec 2026) */

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window and the Field chip are gone (Daniel, 8 Dec 2026) */

/* ---------- step 4: the whole way, as a user goes it, with the real keys and the real paste ---------- */

test('step 4, start to finish: Tally stats, the field, paste with Ctrl+V, fill column A, Copy to all, Copy to selected C to E, Hide labels, Done, load the page anew: the labels are kept', async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const shot = async name => { if (!SHOTS) return; await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => window.TallyField.setFields(['LS2']));   /* the field set as before; it is no longer asked on screen (8 Dec 2026) */
    await startStats(p);
/* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old grouped-window pin is replaced, not removed. */
    await p.waitForSelector('#rpanel .rp-card');
    assert.equal(await barOf(p), null, 'an empty sheet: no label rows yet');
    /* the real paste */
    await p.evaluate(t => navigator.clipboard.writeText(t), TRB);
    await p.click('#data .grow .gc[data-c="0"]'); await p.keyboard.press('Control+V');
    await p.click('#rpanel [data-act="confirm"]');   /* the column names, as the detector suggests (29 Nov 2026) */
    await p.waitForSelector('#data .glab .lrow');
    assert.deepEqual(await p.evaluate(() => [window.TallyLabels.state().open, [...document.querySelectorAll('#data .gh .n')].slice(0, 5).map(x => x.textContent)]), [0, ['Mouse ID', 'Diet', 'Weight (g)', 'Weight (g)', 'Weight (g)']]);
    /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'mice', '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
    await shot('walk-2-after-paste');
    /* column A, typed with the keyboard from box to box */
    await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'id');
    await p.click('#data .glab .lc.open [data-k="one"]');
    await p.keyboard.type('mouse'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');   /* past the plural, which is worked out */
    await p.keyboard.type('Mus musculus'); await p.keyboard.press('Enter');
    await p.keyboard.type('C57BL/6J'); await p.keyboard.press('Enter');
    await p.keyboard.type('28 Oct 2026'); await p.keyboard.press('Enter');
    await p.keyboard.type('Room 2, rack 1'); await p.keyboard.press('Tab'); await p.waitForTimeout(60);
    assert.deepEqual((await info(p, 0)).info, { holds: 'id', one: 'mouse', species: 'Mus musculus', strain: 'C57BL/6J', started: '28 Oct 2026', kept: 'Room 2, rack 1' });
    /* column B says what it holds itself, then back to A. The panel is now asking the user to point at column titles,
       so a title answers the panel; a click under a column, in its label cells, opens it */
    await under(p, 1); await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'group'); await p.waitForTimeout(40);
    await under(p, 0);
    await p.click('#data .lall [data-act=all]');
    let r = await rows(p);
    assert.deepEqual(r.map(x => [x.name, ...x.cells]), [
      ['This column holds', '[box]', 'The group each mouse was in', '', '', ''],   /* column B's own answer, in the words of the picture */
      ['One is called', '[box]', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)', 'mouse (grey)'],
      ['More information', '', '', '', '', ''],
      ['Species', '[box]', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)'],
      ['Strain or line', '[box]', 'C57BL/6J (grey)', 'C57BL/6J (grey)', 'C57BL/6J (grey)', 'C57BL/6J (grey)'],
      ['Date started', '[box]', '28 Oct 2026 (grey)', '28 Oct 2026 (grey)', '28 Oct 2026 (grey)', '28 Oct 2026 (grey)'],
      ['Where kept', '[box]', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)', 'Room 2, rack 1 (grey)'],
      ['Measured by', '[box]', '', '', '', ''],
      ]);
    assert.equal((await barOf(p))[1], undefined);   /* no Field chip since 8 Dec 2026 */
    await shot('walk-3-copied-to-all');
    /* Copy to selected, C to E: a name for who measured, ticked by hand */
    await p.click('#data .glab .lc.open [data-k="by"]'); await p.keyboard.type('Aoife'); await p.keyboard.press('Tab');
    await p.click('#data .glab .lrow[data-k="by"] .lg input[type=checkbox]');
    await under(p, 2, true); await under(p, 3, true); await under(p, 4, true);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .gh.lb-sel')].map(e => e.dataset.c)), ['2', '3', '4']);
    await shot('walk-4-c-to-e-selected');
    await p.click('#data .lall [data-act=selected]');
    r = await rows(p);
    assert.deepEqual(r.find(x => x.name === 'Measured by').cells, ['[box]', '', 'Aoife (grey)', 'Aoife (grey)', 'Aoife (grey)']);
    /* the data under the rows is untouched */
    assert.deepEqual(await p.evaluate(() => window.TallyApp.table().cols.slice(0, 5).map(x => x.cells[7])), ['M08', 'High fat', '22.6', '24.4', '26.2']);
    await p.dblclick('#data .gh[data-c="0"] .n');   /* the rows closed by a double-click on a title (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
    assert.equal(await p.evaluate(() => document.querySelectorAll('#data .glab .lrow').length), 0);
    await shot('walk-5-labels-hidden');
    await p.click('#data .glfoot [data-act=done]');
    assert.equal(await barOf(p), null);
    await p.waitForTimeout(700);
    /* the page loaded anew */
    await p.reload();
    await p.evaluate(() => { const pr = window.TallyProjects.load().projects.find(x => x.name === 'Quick analysis'); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel', { state: 'attached' });
    assert.equal(await barOf(p), null, 'the rows do not open by themselves on a sheet that is opened again');
    await p.click('#data .gh[data-c="0"] .n', { button: 'right' }); await p.click('text="Label this column"');
    r = await rows(p);
    assert.deepEqual(r.find(x => x.name === 'Species').cells, ['[box]', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)', 'Mus musculus (grey)']);
    assert.deepEqual(r.find(x => x.name === 'Measured by').cells, ['[box]', '', 'Aoife (grey)', 'Aoife (grey)', 'Aoife (grey)']);
    assert.deepEqual(r.find(x => x.name === 'This column holds').cells, ['[box]', 'The group each mouse was in', '', '', '']);
    assert.deepEqual(await p.evaluate(() => ['holds', 'one', 'species', 'strain', 'started', 'kept', 'by'].map(k => document.querySelector(`#data .glab .lc.open [data-k="${k}"]`).value)), ['id', 'mouse', 'Mus musculus', 'C57BL/6J', '28 Oct 2026', 'Room 2, rack 1', 'Aoife']);
    await shot('walk-6-after-reload');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
