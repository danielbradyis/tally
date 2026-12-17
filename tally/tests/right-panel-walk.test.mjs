// Job right-panel-build, steps 3 to 6 (26 Nov 2026): the real page (Tally.html) in Chromium from the paste to the
// tests: the question engine's own screens one at a time in the panel, in the engine's words; the answers written as
// the hand-over's labels and read by TallyHandover.build (8 cages from 40 larvae); "Choose test"; the Plan page's
// place in the flow left as it was. Data: the hand-over's nested case (2 diets x 4 cages x 5 larvae) and the pictures'.
// Run from tally/: node build.mjs && node --test tests/right-panel-walk.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// Since 29 Nov 2026 new data wait for the user to confirm the column names in the right panel (panel.js drawArrive):
// each paste here is confirmed with the panel's own Confirm button, as the user would.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

/* the blank cells listed in the panel, by the sheet address each row shows, and its tick (blank-cells job, 5 Dec 2026: the address is a button to the cell, the tick beside it) */
const addr = p => p.$$eval('#rpanel .rp-cq .rp-cell .rp-at', es => es.map(e => e.textContent));
const tickAt = (p, a) => p.click(`#rpanel .rp-cell:has(.rp-at:text-is("${a}")) .ans.chk`);
const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const PJ = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'right-panel-pictures', 'panel.json'), 'utf8')), d = PJ.data;
const PLANTS = [d.columns.join('\t'), ...d.plant.map((p, i) => [p, d.feed[i], d.h1[i], d.h2[i] ?? '', d.h3[i] ?? ''].join('\t'))].join('\n');
const LARVAE = (() => { const rows = ['Larva\tDiet\tCage\tMass (mg)'];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5].join('\t')); });
  return rows.join('\n'); })();

async function open(hash = '', name = 'Plant growth') {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE + hash);
  if (!hash) await p.evaluate(n => { const pr = window.TallyProjects.addProject(n, null); window.TallyShell.openProject(pr.id, 'data'); }, name);
  await p.waitForSelector('#rpanel .rp-card', { state: 'attached' });
  return { b, p, errors };
}
const field = async (p, id) => { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, id, '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary'); };
/* what the panel shows now */
const now = p => p.evaluate(() => {
  const T = window.TrialPlayer, id = T.flow()[T.state().at], main = document.querySelector('#rpanel #main'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight));
  return { view: ['data', 'analyse', 'questions', 'plan'].find(v => !document.getElementById(v).hidden), id, inPanel: !!main, h: main && main.querySelector('h1') ? main.querySelector('h1').textContent : null, engine: (T.shown(id) || {}).text,
    opts: main ? [...main.querySelectorAll('.ans')].map(e => e.dataset.opt) : [], text: !!(main && main.querySelector('#t-in')), num: !!(main && main.querySelector('#n-in')), pill: !!(main && main.querySelector('.pill')),
    intro: vis(document.querySelector('#rpanel .rp-card')), tick: vis(document.querySelector('#rpanel .rp-tick')), back: !!(main && main.querySelector('[data-act=back]:not([disabled])')),
    hiddenParts: main ? [...main.querySelectorAll('.where, [data-act=change], [data-act=return]')].filter(vis).length : 0, fits: document.querySelector('#rpanel .rp-body').scrollHeight <= document.querySelector('#rpanel .rp-body').clientHeight + 1 };
});
async function answer(p, s, pick = {}) {
  if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Diet');
  else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
  else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
  await p.click('#rpanel #main [data-act=next]');
}

/* the engine's questions, answered until the questions about the columns begin */
async function engineThrough(p, pick, check) {
  const seen = [];
  for (let i = 0; i < 40; i++) {
    const s = await now(p);
    if (!s.inPanel || s.view !== 'data' || (await col(p)).on) break;
    seen.push(s.id); if (check) check(s, i);
    await answer(p, s, pick);
    await p.waitForTimeout(30);
  }
  return seen;
}
/* the column question in the panel now */
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return { on: vis(c), id: c.dataset.card, h: vis(c) ? c.querySelector('h1').textContent : null, how: c.querySelector('p.soft') ? c.querySelector('p.soft').textContent : null,
  answers: [...c.querySelectorAll('.ans')].map(e => e.textContent), buttons: [...c.querySelectorAll('.btn')].map(e => [e.textContent, e.disabled]), view: ['data', 'analyse'].find(v => !document.getElementById(v).hidden), engine: vis(document.querySelector('#rpanel #main')),
  /* the card's Back / Next row at the panel's button size, left out (changed 5 Dec 2026 on Daniel's words: "Fix the oversized text in the right-panel menu"; checked in right-panel-fix-page) */
  sizes: [...new Set([...c.querySelectorAll('*')].filter(e => vis(e) && !e.closest('.row') && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(e => getComputedStyle(e).fontSize))], fits: document.querySelector('#rpanel .rp-body').scrollHeight <= document.querySelector('#rpanel .rp-body').clientHeight + 1 }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c, mod) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`, mod ? { modifiers: ['Control'] } : {}); await c4Next(p, was); };
const rowNo = (p, r, opt) => p.click(`#data .grow[aria-rowindex="${r + 2}"] .gn`, opt || {});
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
/* the blank-cell card cannot be left (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-blank-cells-too-cluttered-row-number-id-cells-too-wide-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "They can't leave them"; preview v2 approved: "Preview 2 is good to go"): where a test left the cells, each gets "I don't know", then Next */
const dontKnow = async p => { if (!(await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q.dataset.card === 'C13' && q.offsetWidth > 0 && !!q.querySelector('.rp-tbody'); }))) return; for (const s of await p.locator('#rpanel .rp-tbody select').all()) await s.selectOption('unknown'); await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };   /* only when the card asks (cells with a reason already are not asked again) */
const labels = p => p.evaluate(() => JSON.parse(JSON.stringify(window.TallyApp.table().meta.labels)));
/* added 28 Nov 2026 (job panel-reads-labels; Daniel's FLOW version 6): the questions on start day, place and who measured, asked before "Did any share", answered as one day, one room, one shelving unit, one shelf, a random design, one person */
async function runQs(p) { const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' /* one person: "Did one person take all the measurements ...?" (Daniel, 28 Nov) */ }; for (let i = 0; i < 8; i++) { const c = await col(p); if (!c.on || !say[c.id]) return; await pickAns(p, say[c.id]); } }
/* no word of another field on the whole page (the plant sheet: never mice, cages, larvae, vials ...) */
const FOREIGN = /\b(mouse|mice|cages?|larvae?|rearing box(es)?|fl(y|ies)|vials?|wells?|plates?|pupils?|class(es)?|participants?|players?|teams?|samples?)\b/i;
const foreign = p => p.evaluate(() => document.body.innerText).then(t => (t.match(new RegExp(FOREIGN, 'gi')) || []));
const SHOTS = process.env.RP_SHOTS ? path.join(here, '..', 'docs', 'jobs', 'right-panel-build') : null;
const shot = async (p, name) => { assert.deepEqual(await foreign(p), [], name + ': a word of another field on the screen'); if (SHOTS) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const through = async (p, built) => p.evaluate(async chosen => { const t = window.TallyApp.table(), A = await window.TallyEngine.ready;
  const run = window.TallyHandover.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells })), labels: JSON.parse(JSON.stringify(t.meta.labels)), chosen, options: {}, engine: A });
  return { run: run.ok ? run.unit : run, n: run.ok ? (await A[run.id](run.input, run.options)).units.n : null }; }, built);
const PLANTS12 = [d.columns.join('\t'), ...d.plant.slice(0, 12).map((pl, i) => [pl, i < 6 ? 'A' : 'B', d.h1[i], d.h2[i], d.h3[i] ?? ''].join('\t'))].join('\n');

test('the plant sheet start to finish: the engine\'s questions, then Daniel\'s questions about the columns in his words, the read-back, the tests; 12 plants are 12 units', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), PLANTS12);
    await field(p, 'plants');
    /* 1: the measurement columns, by clicking their titles */
    let c = await col(p);
    /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): no "Now let's label the data", no "5 columns, 12 rows"; the grey how-to line is a tip at the very bottom of the panel */
    assert.equal(await p.evaluate(() => document.querySelector('#rpanel .rp-card').textContent), '', 'nothing above the first question');
    assert.deepEqual([c.on, c.id, c.engine, c.h, c.how], [true, 'C1', false, 'Highlight the columns that hold the measurements you want to analyse.', null]);
    assert.match(await p.evaluate(() => document.querySelector('#rpanel .rp-tip').textContent), /^Click a column's title\. Hold Ctrl and click to add more\./);
    assert.deepEqual(c.buttons, [['Back', true], ['Done', true]], 'nothing before the first question; Done only once a column is highlighted');
    assert.ok((await labels(p)).cols.every(x => x.role === 'none'), 'nothing is labelled before the user points');
    await head(p, 2); await head(p, 3, true); await head(p, 4, true);
    assert.deepEqual((await labels(p)).cols.slice(0, 5).map(x => x.role), ['none', 'none', 'measure', 'measure', 'measure']);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .gh.rp-lit')].map(e => +e.dataset.c)), [2, 3, 4], 'the highlighted columns are lit');
    await shot(p, 'question-1-measurement-columns');
    await press(p, 'Done');
    /* 2: what differs */
    /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "You shouldn't have to ask this question at all. That should be locked in from the annotation of that top row ... So you can ask a clarifying question. ... column D was collected a week after column C" */
    c = await col(p); assert.equal(c.h, 'Column D was collected 2 weeks after column C, and column E 2 weeks after column D. Is this correct?');
    assert.deepEqual(c.answers, ['Yes', 'No']);
    await shot(p, 'question-2-what-differs');
    await pickAns(p, 'Yes');
    /* then the engine's own questions, in its words */
    const seen = await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }, (s, i) => { assert.equal(s.h, s.engine); assert.equal(s.intro, false); });
    assert.ok(seen.length >= 8 && !seen.includes('o_together') && !seen.includes('o_per_holder') && !seen.includes('o_unit'), seen.join(' '));
    await runQs(p);
    /* 3: his words, with the field's words */
    c = await col(p); assert.equal(c.h, 'Did any plant share a pot or water tray with other plants?'); assert.deepEqual(c.answers, ['Yes', 'No']);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "The plurals are wrong here. Did any plant share a pot or water tray? No comma." */
    assert.equal(c.sizes.length, 1, 'one text size on the card'); assert.ok(c.fits);
    await shot(p, 'question-3-shared');
    await pickAns(p, 'No');
    /* 4 and 6, asked once */
    /* changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): one line, no answer button */
    c = await col(p); assert.equal(c.h, 'Click the column of plant IDs.'); assert.deepEqual(c.answers, []);
    await shot(p, 'question-4-and-6-id-column');
    await head(p, 0);
    /* 7 is not asked */ /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "select the column that shows the different feeds. No, that's not a question I wrote."; the group column is the one titled with the answer "Feed" */
    assert.deepEqual((await labels(p)).cols.slice(0, 2).map(x => x.role), ['id', 'given']);
    /* 8: two empty cells in this sheet (rows 7 and 12 of the third height) */
    /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-polish-screenshots-review-tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "So 2 cells have no value. Next sentence. Next row. Leave them. Or select a reason." and "So it's A1. That's the box.": two sentences on two lines, no list of reasons, each cell named by its sheet address (tests/blank-cells-page.test.mjs) */
    /* changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the count in the heading, no Leave them, Next once each cell has a reason */
    c = await col(p); assert.equal(c.h, 'Why are these 2 cells blank?'); assert.deepEqual(await addr(p), ['E7', 'E12']); assert.deepEqual(c.buttons, [['Back', false], ['Next', true]]);
    await shot(p, 'question-8-empty-cells');
    /* 24 Nov: "show them what cells are left blank in a list on the right menu ... and let them type in the reason" */
    await p.selectOption('#rpanel .rp-all select', 'unknown'); await press(p, 'Next');   /* the All row gives both the same reason */
    /* 9: two questions in one card, as he wrote it; Yes leads to marking and a reason */
    c = await col(p); assert.equal(c.h, 'Is there any value you do not trust? Did any plant have any clear disease or damage?'); assert.deepEqual(c.answers, ['Yes', 'No']);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "Identify the plant and give reason. That's not a question."; "you shouldn't be removing values from a study ... without the user absolutely saying, yes, remove this" */
    await shot(p, 'question-9-not-trusted');
    await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.h, 'Which plant has a value you do not trust?'); assert.deepEqual(c.buttons, [['Back', false], ['Next', true]]);
    await rowNo(p, 2);
    await shot(p, 'question-9-identify-and-reason');
    await press(p, 'Next'); await p.fill('#rp-why', 'Damage'); await press(p, 'Next');
    assert.equal((await labels(p)).sheet.left, undefined, 'nothing is removed before the user says so');
    await pickAns(p, 'Yes, remove it from the analysis');
    assert.deepEqual((await labels(p)).sheet.left, [{ row: 2, why: 'left_out', text: 'Damage' }]);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .grow.rp-out')].map(e => +e.getAttribute('aria-rowindex') - 2)), [2], 'the row left out is struck through on the sheet');
    await p.click('#rpanel .rp-ur[data-do="undo"]');
    assert.equal((await labels(p)).sheet.left, undefined, 'Undo takes the mark away');
    /* 10: the read-back, in his sentence */
    c = await col(p); assert.equal(c.h, '12 plants, each in its own pot, none sharing a tray or water. 6 got Feed A and 6 got Feed B. Is this correct?'); assert.deepEqual(c.answers, ['Yes', 'No, change it']);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "don't write things like now... 12 plants, each in its own pot, none sharing a tray or water. 6 got feed A and 6 got feed B. Is this correct? That looks good to me." */
    await shot(p, 'question-10-read-back');
    const L = await labels(p);
    assert.deepEqual(L.sheet, { layout: 'wide', differs: 'when', differsAll: ['when'], together: false, conduct: { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'one' } });   /* changed 28 Nov 2026 on Daniel's FLOW version 6 (job panel-reads-labels): the record also holds how the study was run, as the walk's answers to the new questions write it; every earlier key and value is kept */
    /* the two cells given "I don't know" by the All row (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the All row offers the sheet's own reasons) */
    assert.deepEqual(L.cols.slice(0, 5), [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm' }, { role: 'measure', unit: 'cm' }, { role: 'measure', unit: 'cm', blanks: [{ row: 6, why: 'other', text: "I don't know" }, { row: 11, why: 'other', text: "I don't know" }] }]);
    const r = await through(p, { id: 'welch', factors: 'one' });
    assert.equal(r.run.level, 'one'); assert.equal(r.run.n, 12); assert.equal(r.n, 12, 'the number said back is the number analysed');
    /* "No, change it" asks again from the first; the answers are kept and can be changed */
    await pickAns(p, 'No, change it');
    assert.equal((await col(p)).id, 'C1');
    await press(p, 'Done'); await pickAns(p, 'Yes'); await runQs(p);
    assert.equal((await col(p)).id, 'C11', 'the engine\'s questions are not asked a second time');
    await pickAns(p, 'No'); await head(p, 0); await dontKnow(p); await pickAns(p, 'No');
    await pickAns(p, 'Yes');
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): the tests are on the Result page, never the old Analyse page */
    assert.deepEqual(await p.evaluate(() => [!document.getElementById('result').hidden, !document.getElementById('analyse').hidden]), [true, false], 'then the tests, on the Result page');
    await p.evaluate(() => window.TallyApp.show('data'));
    /* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): the figure's labels (C18) come after the read-back, so the datasheet shows them last, and Back goes to the read-back first */
    assert.equal((await col(p)).id, 'C18', 'back on the datasheet: the last question, the figure\'s labels');
    await press(p, 'Back'); assert.equal((await col(p)).id, 'C17', 'then the read-back');
    /* the blank-cell card with every cell answered is passed, Back as Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; no Leave them, so nothing to press there) */
    for (const id of ['C14', 'C4', 'C11']) { await press(p, 'Back'); assert.equal((await col(p)).id, id); }
    for (let i = 0; i < 8; i++) { await press(p, 'Back'); if ((await col(p)).id === 'C20') break; } assert.equal((await col(p)).id, 'C20');   /* added 28 Nov 2026 (job panel-reads-labels): back through the questions on who measured, the place and the start day, to the first of them */
    await press(p, 'Back');
    assert.equal((await now(p)).inPanel, true, 'Back from the first column question: the engine\'s last question');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('plants that shared pots: "Yes" always asks to select them; Done is off until a set is made; the made column is the unit: 12 pots from 20 plants', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), PLANTS);
    await field(p, 'plants');
    await head(p, 2); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'Yes');
    await head(p, 0);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): his order: 3 did any share, 4 the ID column, 5 select those that shared; the how-to is the tip at the bottom; a click adds a row and a second click takes it back */
    let c = await col(p);
    assert.deepEqual([c.id, c.h, c.how], ['C12', 'Select all the plants that shared a pot.', null]);
    assert.match(await p.evaluate(() => document.querySelector('#rpanel .rp-tip').textContent), /^Click a row number to choose it/);
    assert.deepEqual(c.buttons, [['Back', false], ['Next pot', true], ['Done', true]], 'nothing selected: neither Next nor Done');
    await rowNo(p, 0);
    assert.deepEqual((await col(p)).buttons.slice(1), [['Next pot', true], ['Done', true]], 'one row is not a shared pot');
    await rowNo(p, 0);   /* taken back, before the pots are selected one by one */
    for (const pot of d.pots.filter(x => x.length > 1)) { await rowNo(p, pot[0] - 1); for (const n of pot.slice(1)) await rowNo(p, n - 1, { modifiers: ['Control'] }); if (pot[0] === 5) await shot(p, 'question-5-select-those-that-shared'); await press(p, 'Next pot'); }
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .grow.rp-set')].length), 16, 'the sets made are marked on the sheet');
    await press(p, 'Done');
    const L = await labels(p), t = await p.evaluate(() => window.TallyApp.table().cols.map(x => [x.name, x.cells.slice(0, 20)]));
    assert.equal(t[5][0], 'Pot'); assert.equal(L.cols[5].role, 'holder'); assert.equal(new Set(t[5][1]).size, 12);
    assert.equal(t[5][1][4], t[5][1][7], 'rows 5 and 8, not next to each other, share one');
    assert.equal(L.sheet.together, true); assert.equal(L.sheet.reached, 'unknown');
    await p.click('#data .gh[data-c="5"] .n');
    assert.equal((await labels(p)).cols[5].role, 'holder', 'the made column cannot be pointed at as the IDs');
    c = await col(p); assert.equal(c.id, 'C14', 'the highlighted column has no empty cell, so that question is not asked');
    await pickAns(p, 'No');
    c = await col(p); assert.equal(c.h, '20 plants in 12 pots. 6 pots got Feed A and 6 pots got Feed B. Is this correct?');   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): "so 20 plants in 12 pots. 6 pots got feed A and 6 pots got feed B. Is this correct?", without "So" */
    await shot(p, 'question-10-read-back-shared');
    const r = await through(p, { id: 'welch', factors: 'one', summary: 'mean' });
    assert.equal(r.run.level, 'holder'); assert.equal(r.run.n, 12); assert.equal(r.run.rows, 20); assert.equal(r.n, 12);
    /* changed to "No": the made column goes, and each one counts because the user said so */
    await pickAns(p, 'No, change it'); await press(p, 'Done'); await runQs(p); await pickAns(p, 'No');
    const L2 = await labels(p);
    assert.equal(L2.sheet.together, false); assert.equal(L2.cols.some(x => x.role === 'holder'), false);
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols.some(x => x.name === 'Pot')), false);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('2 diets x 4 cages x 5 larvae in the page: a field that always keeps them together is asked to select them at once; 8 cages, and the Plan page\'s place is kept', async () => {
  const { b, p, errors } = await open('', 'Silkworm diets');
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), LARVAE);
    await field(p, 'silkworms');
    const flow = await p.evaluate(() => window.TrialPlayer.flow());
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' }); await runQs(p);
    await head(p, 0);   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): the ID column is his question 4, before the selecting; no "Select the column that shows the different ..." */
    /* changed 8 Dec 2026 (Daniel, TASK 1: "pre-fill and skip what the sheet clearly gives"): the sheet's own Cage column is the holder column,
       so "Select all the larvae that shared a rearing box" is not asked */
    let c = await col(p);
    assert.equal(c.id, 'C14');
    await pickAns(p, 'No');
    c = await col(p); assert.equal(c.h, '40 larvae in 8 rearing boxes. 4 rearing boxes got Diet Leaf and 4 rearing boxes got Diet Pellet. Is this correct?');
    const L = await labels(p);
    assert.deepEqual(L.cols.slice(0, 4).map(x => x.role), ['id', 'given', 'holder', 'measure'], 'the user\'s Cage column is read');
    const r = await through(p, { id: 'welch', factors: 'one', summary: 'mean' });
    assert.equal(r.run.level, 'holder'); assert.equal(r.run.n, 8); assert.equal(r.run.rows, 40); assert.equal(r.n, 8, '8 rearing boxes, never 40 larvae');
    await pickAns(p, 'Yes');
    await p.waitForTimeout(500);
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): the Result page, never the old Analyse page */
    const end = await p.evaluate(() => ({ result: !document.getElementById('result').hidden, analyse: !document.getElementById('analyse').hidden, at: window.TrialPlayer.flow()[window.TrialPlayer.state().at], home: !!document.querySelector('#questions > .pg.qf #main'), kept: JSON.stringify(window.TallyProjects.project().sheet.meta.labels) === JSON.stringify(window.TallyApp.table().meta.labels) }));
    assert.deepEqual(end, { result: true, analyse: false, at: flow[1], home: true, kept: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the Plan page still asks its own questions in its own place after the panel was used, and the panel takes them back', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), LARVAE);
    await field(p, 'silkworms');
    await head(p, 3); await press(p, 'Done');
    await answer(p, await now(p), { g_data: 'collected' });
    const inPanel = (await now(p)).id;
    await p.evaluate(() => window.TallyQuestions.open());
    const q = await p.evaluate(() => ({ view: !document.getElementById('questions').hidden, here: !!document.querySelector('#questions > .pg.qf #main'), panel: !!document.querySelector('#rpanel #main'), at: window.TrialPlayer.flow()[window.TrialPlayer.state().at], text: document.querySelector('#questions #main').textContent.trim().length > 0, kept: (window.TrialPlayer.state().answers.g_data || {}).id }));
    assert.deepEqual(q, { view: true, here: true, panel: false, at: 'open_s1', text: true, kept: 'collected' });
    await p.click('#questions #main [data-act=next]');
    const planAt = await p.evaluate(() => window.TrialPlayer.flow()[window.TrialPlayer.state().at]);
    await p.evaluate(() => window.TallyApp.show('data'));
    assert.equal((await now(p)).id, inPanel, 'the panel is on its own question again');
    await p.evaluate(() => window.TallyApp.show('plan'));
    assert.equal(await p.evaluate(() => window.TrialPlayer.flow()[window.TrialPlayer.state().at]), planAt, 'and the plan is where the user left it');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a page closed while the panel had the questions: on reopening, the Plan page is in its own place', async () => {
  const { b, p, errors } = await open();
  try {
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), LARVAE);
    await field(p, 'silkworms');
    await head(p, 3); await press(p, 'Done');
    await answer(p, await now(p), { g_data: 'collected' });
    const id = await p.evaluate(() => window.TallyProjects.currentId());
    await p.waitForTimeout(500);
    await p.reload(); await p.waitForFunction(() => window.TallyQuestions && window.TrialPlayer);
    await p.evaluate(i => window.TallyShell.openProject(i, 'questions'), id);
    assert.equal(await p.evaluate(() => window.TrialPlayer.flow()[window.TrialPlayer.state().at]), 'open_s1');
    await p.evaluate(() => window.TallyApp.show('data'));
    assert.equal((await now(p)).id, 'o_measures', 'and the panel is where it was');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the copy tick: an answer about one column of numbers, copied to the other columns when ticked', async () => {
  const run = encodeURIComponent(JSON.stringify({ g_data: { id: 'collected' }, o_measures: { ids: [], text: 'Height' } }));
  const { b, p, errors } = await open(`#sheet=new&name=Plant%20growth&field=mice&ask=o_kind&run=${run}&paste=${encodeURIComponent(PLANTS)}`);
  try {
    await p.waitForSelector('#rpanel .rp-cq h1');
    await head(p, 2); await head(p, 3, true); await head(p, 4, true); await press(p, 'Done'); await pickAns(p, 'Yes');   /* changed 27 Nov 2026 on Daniel's words of that day (docs/jobs/right-panel-fix/WORDS.md, file F27): the dates are in the title row: only the clarifying question */
    const s = await now(p);
    assert.equal(s.id, 'o_kind'); assert.equal(s.h, s.engine); assert.equal(s.tick, true);
    const sorts = () => p.evaluate(() => ({ sort: window.TallyApp.table().meta.labels.cols.slice(0, 5).map(c => c.sort || ''), lit: [...new Set([...document.querySelectorAll('#data .gc.on')].map(e => +e.dataset.c))].sort(), words: document.querySelector('#rpanel .rp-tick').textContent, ticked: document.querySelector('#rp-copy').checked }));
    assert.deepEqual(await sorts(), { sort: ['', '', '', '', ''], lit: [2], words: 'Copy to other columns', ticked: false });
    await p.click('#rpanel #main .ans[data-opt="number"]');
    assert.deepEqual((await sorts()).sort, ['', '', 'number', '', ''], 'without the tick: the column asked about');
    await p.click('#rp-copy');
    assert.deepEqual(await sorts(), { sort: ['', '', 'number', 'number', 'number'], lit: [2, 3, 4], words: 'Copy to other columns', ticked: true });
    await p.click('#rp-copy');
    assert.deepEqual((await sorts()).sort, ['', '', 'number', '', '']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('with one column of numbers there is no tick; on an empty sheet no question is asked', async () => {
  const { b, p, errors } = await open();
  try {
    assert.equal(await p.evaluate(() => !!document.querySelector('#rpanel #main') || !!document.querySelector('#rpanel #qf-pack')), false, 'nothing is asked before there are data');
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]').click()), LARVAE);
    await field(p, 'mice');
    await head(p, 3); await press(p, 'Done');
    for (let i = 0; i < 6; i++) { const s = await now(p); assert.equal(s.tick, false, s.id); await answer(p, s, { g_data: 'collected', o_differs: 'yes' }); }
    await p.click('#rpanel .rp-ur[data-do="undo"]');   /* the click on the measurement column */
    assert.equal(await p.evaluate(() => window.TallyApp.table().meta.labels.cols.some(c => c.role === 'measure')), false, 'a label is undone like any other change');
    await p.click('#rpanel .rp-ur[data-do="undo"]');   /* the paste */
    assert.equal(await p.evaluate(() => !!document.querySelector('#rpanel #main')), false, 'the sheet is empty again: the opening card, no question');
    assert.equal(await p.evaluate(() => document.querySelector('#rpanel .rp-card').textContent), PJ.nodes.P0.q);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
