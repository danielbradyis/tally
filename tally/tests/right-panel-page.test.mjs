// Job right-panel-build, steps 1 to 6 (26 Nov 2026; the manager's corrections of 26 Nov after step 2: the sheet fills
// its space, the toolbar stays, text-size buttons): the right panel beside the datasheet in the built page
// (Tally.html), in Chromium at 1440 x 900: the opening cards, the title row after a paste, the switch, Undo and Redo,
// Daniel's layout points (one text size on a card, no writing under 13 px, nothing cut), and pasted text shown as text.
// Run from tally/: node build.mjs && node --test tests/right-panel-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// Since 29 Nov 2026 new data wait for the user to confirm the column names in the right panel (panel.js drawArrive):
// each paste here is confirmed with the panel's own Confirm button, as the user would.
// The guided panel opens by default here (TALLY_GUIDE_DEFAULT, quick.js): since 8 Dec 2026 it opens from "Check which test to use".
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const PJ = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'right-panel-pictures', 'panel.json'), 'utf8'));
const d = PJ.data, TSV = [d.columns.join('\t'), ...d.plant.map((p, i) => [p, d.feed[i], d.h1[i], d.h2[i] ?? '', d.h3[i] ?? ''].join('\t'))].join('\n');

async function open() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Plant growth', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel .rp-card');
  return { b, p, errors };
}
const card = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-card'); return { id: c.dataset.card, lines: [...c.querySelectorAll('p')].map(x => x.textContent) }; });
const heads = p => p.evaluate(() => [...document.querySelectorAll('#data .gh .n')].map(x => x.textContent));

test('an empty sheet: the panel says "Paste your raw data into the spreadsheet."; "Label the data" is on; the headers are empty', async () => {
  const { b, p, errors } = await open();
  try {
    assert.deepEqual(await card(p), { id: 'P0', lines: [PJ.nodes.P0.q] });
    const r = await p.evaluate(() => ({ sw: [...document.querySelectorAll('#rpanel .rp-swb')].map(x => [x.textContent, x.getAttribute('aria-pressed')]), ur: [...document.querySelectorAll('#rpanel .rp-ur')].map(x => x.textContent), name: document.getElementById('rpanel').getAttribute('aria-label') }));
    assert.deepEqual(r, { sw: [['Label the data', 'true'], ['Choose test', 'false']], ur: ['Undo', 'Redo'], name: 'Label the data' });
    const h = await heads(p);
    assert.ok(h.length >= 4 && h.every(x => x === ''), JSON.stringify(h));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('after a paste: row 1 is the title row (the measurement and its unit, the date under it), rows are numbered 1 to 20, and the panel says nothing of its own above the question', async () => {
  /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "Now let's label the data. 5 columns, 12 rows... That's just extra text"; "you write the unit after the measurement ... I don't want to see this in the build" */
  const SHOWN = ['Plant', 'Feed', 'Height (cm)', 'Height (cm)', 'Height (cm)'];
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TSV);
    assert.deepEqual((await heads(p)).slice(0, 5), SHOWN);
    assert.deepEqual(await p.evaluate(() => [[...document.querySelectorAll('#data .gh .w')].slice(2, 5).map(x => x.textContent), window.TallyApp.table().cols.slice(0, 5).map(c => c.name)]), [['3 Mar', '17 Mar', '31 Mar'], d.columns], 'the dates on the second line; the names as typed are kept');
    assert.ok((await heads(p)).slice(5).every(x => x === ''), 'the columns added to fill the space have no title');
    assert.deepEqual(await card(p), { id: 'P1', lines: [] });
    assert.deepEqual(await p.evaluate(() => window.TallyPanel.extent(window.TallyApp.table())), { cols: 5, rows: 20 }, 'the empty columns and rows that fill the space are not counted');
    const r = await p.evaluate(() => ({ nums: [...document.querySelectorAll('#data .grow:not(.ghost) .gn')].map(x => x.textContent), first: [...document.querySelectorAll('#data .gc[data-r="0"] .v')].map(x => x.textContent), letters: [...document.querySelectorAll('#data .gh .cl')].map(x => x.textContent), units: window.TallyApp.table().meta.cols.map(c => c.unit), msg: document.getElementById('msg').hidden }));
    assert.ok(r.nums.length >= 20); assert.deepEqual(r.nums, Array.from({ length: r.nums.length }, (_, i) => String(i + 1)));
    assert.deepEqual(r.first.slice(0, 5), ['P01', 'A', '4.8', '10.1', '16.2']);
    assert.deepEqual(r.letters.slice(0, 5), ['A', 'B', 'C', 'D', 'E']);
    assert.deepEqual(r.units.slice(0, 5), ['', '', 'cm', 'cm', 'cm']);
    assert.equal(r.msg, true, 'the count is said once, in the panel');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('Undo and Redo in the panel work on the sheet, and the panel follows; Ctrl+Z in the sheet does the same', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TSV);
    await p.click('#rpanel .rp-ur[data-do="undo"]');
    assert.equal((await card(p)).id, 'P0'); assert.ok((await heads(p)).every(x => x === ''));
    await p.click('#rpanel .rp-ur[data-do="redo"]');
    assert.equal((await card(p)).id, 'P1'); assert.deepEqual(await p.evaluate(() => window.TallyApp.table().cols.slice(0, 5).map(c => c.name)), d.columns);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): the title row shows the measurement and unit, so the names are read from the table */
    await p.focus('#data .gwrap'); await p.keyboard.press('Control+z');
    assert.equal((await card(p)).id, 'P0');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('typing a value starts the labelling card too; a title typed in the header gives its unit', async () => {
  const { b, p, errors } = await open();
  try {
    await p.click('#data .gc[data-r="0"][data-c="0"]');
    await p.keyboard.type('4.8'); await p.keyboard.press('Enter');
    assert.deepEqual(await card(p), { id: 'P1', lines: [] });   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): no "Now let's label the data", no counts */
    /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it": on a titled sheet a double-click on a title opens the title rows, and Rename is on the right-click menu */
    await p.click('#data .gh[data-c="0"]', { button: 'right' }); await p.click('text="Rename column"');
    await p.keyboard.type('Height (mm)'); await p.keyboard.press('Enter');
    assert.deepEqual((await heads(p))[0], 'Height (mm)');
    assert.equal(await p.evaluate(() => window.TallyApp.table().meta.cols[0].unit), 'mm');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the switch is two buttons, always there; "Choose test" opens the test chooser the program has today, and the datasheet comes back on "Label the data"', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TSV);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#rpanel .rp-swb')].map(x => [x.tagName, x.textContent, x.getAttribute('aria-pressed')])), [['BUTTON', 'Label the data', 'true'], ['BUTTON', 'Choose test', 'false']]);
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): "Choose test" opens the Result page, never the old Analyse page */
    const r = await p.evaluate(() => ({ result: !document.getElementById('result').hidden, analyse: !document.getElementById('analyse').hidden, data: document.getElementById('data').hidden, chooser: document.getElementById('result').textContent.trim().length > 0, cols: window.TallyApp.table().cols.slice(0, 5).map(c => c.name) }));
    assert.deepEqual(r, { result: true, analyse: false, data: true, chooser: true, cols: d.columns });
    await p.evaluate(() => window.TallyApp.show('data'));
    assert.equal(await p.evaluate(() => !document.getElementById('data').hidden && document.querySelector('#rpanel .rp-swb[data-mode="label"]').getAttribute('aria-pressed')), 'true');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('layout at 1440 x 900: one text size on a card, no writing under 13 px, nothing cut; the sheet fills its space, with its toolbar in one line', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TSV);
    const r = await p.evaluate(() => {
      const px = e => parseFloat(getComputedStyle(e).fontSize), box = e => e.getBoundingClientRect(), vis = e => !!(e.offsetWidth || e.offsetHeight);
      const P = document.getElementById('rpanel'), data = document.getElementById('data'), wrap = data.querySelector('.gwrap'), rail = document.getElementById('rail'), tools = data.querySelector('.gtools');
      const texts = [...P.querySelectorAll('*'), ...rail.querySelectorAll('*'), ...wrap.querySelectorAll('*'), ...tools.querySelectorAll('*')].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()));
      const cut = [...P.querySelectorAll('button, p, h1, .ans'), ...rail.querySelectorAll('button, h2'), ...tools.querySelectorAll('button')].filter(e => vis(e) && (e.scrollWidth > e.clientWidth + 1 || box(e).right > innerWidth + .5 || box(e).bottom > innerHeight + .5)).map(e => e.textContent);
      const ur = [...P.querySelectorAll('.rp-ur')].map(e => [Math.round(box(e).height), px(e)]);
      const one = sel => [...new Set([...P.querySelectorAll(sel)].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(px))];
      wrap.focus();
      return { intro: one('.rp-card *'), question: one('.rp-q *'), card: px(P.querySelector('.rp-card p') || P.querySelector('.rp-q h1')), q: px(P.querySelector('.rp-q h1')), min: Math.min(...texts.map(px)), small: texts.filter(e => px(e) < 13).map(e => e.className + ':' + e.textContent).slice(0, 5), cut,
        ur, sameUr: ur[0][0] === ur[1][0] && ur[0][1] === ur[1][1], round: ['.gtitle', '.gtools', '.glegend', '.gstrip'].map(s => vis(data.querySelector(s))), tools: [...tools.querySelectorAll('button')].filter(vis).map(e => e.textContent), toolNames: [...tools.querySelectorAll('button')].filter(vis).map(e => [e.getAttribute('aria-label'), e.title]), toolsH: Math.round(box(tools).height), info: tools.querySelector('.ginfo').textContent.length > 0,
        scrollX: document.documentElement.scrollWidth > innerWidth, scrollY: document.documentElement.scrollHeight > innerHeight, bodyFits: P.querySelector('.rp-body').scrollHeight <= P.querySelector('.rp-body').clientHeight + 1,
        panel: [Math.round(box(P).left), Math.round(box(P).right)], sheet: [Math.round(box(wrap).left), Math.round(box(wrap).right), Math.round(box((document.querySelector('#data .glfoot') || wrap)).bottom)], railRight: Math.round(box(rail).right), ring: getComputedStyle(wrap).outlineStyle,
        colsShown: [...wrap.querySelectorAll('.gh')].filter(e => box(e).right <= box(wrap).right).length, rowsShown: [...wrap.querySelectorAll('.grow:not(.ghost)')].filter(e => box(e).bottom <= box(wrap).bottom).length,
        rowH: Math.round(box(data.querySelector('.grow')).height), nav: px(rail.querySelector('.nv')), rail: Math.round(box(rail).width), sw: px(P.querySelector('.rp-swb')) };
    });
    assert.equal(r.intro.length, 0, 'no opening line above the question: ' + r.intro);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): the opening line is gone, and the question itself has its size ("your actual question is much smaller than the text for now let's label the data") */
    assert.equal(r.question.length, 1, 'one text size on the question, its answers and its buttons: ' + r.question);
    assert.ok(r.min >= 13, `smallest writing ${r.min} px: ${r.small}`);
    assert.deepEqual(r.cut, []);
    assert.ok(r.bodyFits, 'the card fits the panel without scrolling');
    assert.ok(r.sameUr, 'Undo and Redo the same size: ' + JSON.stringify(r.ur));
    assert.deepEqual(r.round, [false, true, false, false], 'the toolbar stays; title, key and animals line are not drawn round the sheet');
    assert.deepEqual(r.tools, ['+ Rows', '+ Col'], 'Undo and Redo are in the panel only; the add buttons are compact');
    assert.deepEqual(r.toolNames, [['Add 10 rows', 'Add 10 rows'], ['Add a column', 'Add a column']], 'the full words stay as the accessible name and the tooltip');
    assert.ok(r.toolsH <= 36 && r.info, `the toolbar is one slim line (${r.toolsH} px) with the selection\'s numbers`);
    assert.equal(r.scrollX || r.scrollY, false);
    /* the sheet fills the space between the left list and the panel (manager, 26 Nov) */
    /* 4 Dec 2026: the sheet's footer (one Done, Daniel) sits under it, so the sheet and its footer fill to the bottom edge */
    assert.ok(r.sheet[0] - r.railRight <= 24 && r.panel[0] - r.sheet[1] <= 20 && 900 - r.sheet[2] <= 20, JSON.stringify([r.railRight, r.sheet, r.panel]));
    /* changed 28 Nov 2026 on Daniel's words of that day (docs/design/raw/2026-11-28-daniel-stop-tiny-pictures-get-this-done-move-on-session_01UZiJVAbohQ48K6TXTY7iBC.txt, Q140): the label rows are open after a paste (design title-row-b), so the columns and rows in view are counted once they are closed with "Done"; the same numbers as before */
    await p.click('#data .glfoot [data-act=done]');
    const v = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), wrap = document.querySelector('#data .gwrap'); return { colsShown: [...wrap.querySelectorAll('.gh')].filter(e => box(e).right <= box(wrap).right).length, rowsShown: [...wrap.querySelectorAll('.grow:not(.ghost)')].filter(e => box(e).bottom <= box(wrap).bottom).length }; });
    assert.ok(v.colsShown >= 6 && v.rowsShown >= 28, `${v.colsShown} columns and ${v.rowsShown} rows in view`);
    assert.equal(r.ring, 'none', 'no frame round the whole sheet when it has the keyboard');
    assert.ok(r.panel[1] <= 1440);
    /* his 24 Nov points against the released pictures (rp.css: rows 40 px, card text 27 px, left list 15 px in 216 px) */
    assert.ok(r.rowH < 40, `rows ${r.rowH} px, drawn 40`);
    assert.ok(r.card >= 15, `card text ${r.card} px`);   /* desktop sizes since Daniel's 8 Dec 2026 mandate ("no oversized text"); was drawn 27 */
    assert.ok(r.q >= 15, `question and answers ${r.q} px`);   /* desktop sizes since 8 Dec 2026 (was drawn 19) */
    assert.ok(r.nav >= 13 && r.rail >= 1000, `top bar tabs ${r.nav} px across ${r.rail} px`);   /* the left list became the navy top bar (8 Dec 2026) */
    assert.ok(r.sw > 15, `switch ${r.sw} px, drawn 15`);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('text size (W1): the two A buttons in the left list make every size larger or smaller, and the choice is kept', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TSV);
    const m = () => p.evaluate(() => ({ rem: parseFloat(getComputedStyle(document.documentElement).fontSize), row: document.querySelector('#data .grow').getBoundingClientRect().height, card: parseFloat(getComputedStyle(document.querySelector('#rpanel .rp-q h1')).fontSize), off: [...document.querySelectorAll('#rail .tsz button')].map(x => x.disabled), kept: localStorage.getItem('tally.textsize'), name: document.querySelector('#rail .tsz').getAttribute('aria-label') }));
    const a = await m();
    assert.deepEqual(a.off, [false, false]); assert.equal(a.name, 'Text size');
    await p.click('#rail .tsz button:last-child');
    const big = await m();
    assert.ok(Math.abs(big.rem / a.rem - 1.1) < 0.01 && big.row > a.row && big.card > a.card, JSON.stringify([a, big]));
    await p.click('#rail .tsz button:last-child');
    assert.deepEqual((await m()).off, [false, true], 'the largest size');
    assert.equal((await m()).kept, '3');
    for (let i = 0; i < 3; i++) await p.click('#rail .tsz button:first-child');
    const small = await m();
    assert.ok(small.rem < a.rem); assert.deepEqual(small.off, [true, false]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('titles and cells from a paste are shown as text, in the sheet and nowhere as an element', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(() => window.Grid.paste('<img id="x1" src=x onerror="window.__hit=1">\t<b id="x2">bold</b> (<i id="x3">cm</i>)\n<svg id="x4" onload="window.__hit=1">\t2'));
    await p.waitForTimeout(100);
    const r = await p.evaluate(() => ({ made: ['x1', 'x2', 'x3', 'x4'].filter(i => document.getElementById(i)), hit: !!window.__hit, head: document.querySelector('#data .gh[data-c="1"] .n').textContent, unit: window.TallyApp.table().meta.cols[1].unit, card: document.querySelector('#rpanel .rp-card').textContent }));
    assert.deepEqual(r, { made: [], hit: false, head: '<b id="x2">bold</b> (<i id="x3">cm</i>)', unit: '', card: '' });   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): no opening line */   /* markup in the brackets is not a unit */
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
