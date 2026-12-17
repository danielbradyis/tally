// Job right-panel-fix (27 Nov 2026), in the real page (Tally.html) in Chromium: the screen review's findings
// (docs/jobs/right-panel-build/REVIEW-screen-1.md: keyboard picking, never colour alone, no grey lines in the card)
// and Daniel's points of 27 Nov on the 11 question screens (docs/jobs/right-panel-fix/WORDS.md, file F27), from the
// paste to the result, with the plant sheet and with larvae in cages.
// Run from tally/: node build.mjs && node --test tests/right-panel-fix-page.test.mjs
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
/* the plant sheet: 12 plants, Feed A and B, height on two dates; one empty cell */
const PLANTS = ['Plant\tFeed\tHeight 3 Mar (cm)\tHeight 17 Mar (cm)', ...Array.from({ length: 12 }, (_, i) => [`P${i + 1}`, i < 6 ? 'A' : 'B', 10 + i, i === 6 ? '' : 14 + i].join('\t'))].join('\n');
const LARVAE = (() => { const rows = ['Larva\tDiet\tCage\tMass (mg)'];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5].join('\t')); });
  return rows.join('\n'); })();
const SHOTS = process.env.RP_SHOTS || null;

async function open(text = PLANTS, pack = 'plants', size = { width: 1440, height: 900 }) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dsf || 1 });   // dsf: screenshots for Daniel at 2 (polish, 5 Dec 2026)
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Plant growth', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel', { state: 'attached' });
  if (text) { await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), text); if (pack) { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, pack, '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary'); } }
  return { b, p, errors };
}
/* the question about the columns in the panel now */
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), tip = document.querySelector('#rpanel .rp-tip');
  return { on: vis(c), id: c.dataset.card, h: vis(c) && c.querySelector('h1') ? c.querySelector('h1').textContent : null, text: vis(c) ? c.innerText : '',
    answers: [...c.querySelectorAll('.ans')].filter(vis).map(e => e.textContent), buttons: [...c.querySelectorAll('.btn')].filter(vis).map(e => [e.textContent, e.disabled]),
    tip: vis(tip) ? tip.textContent : '', count: c.querySelector('.rp-count') ? c.querySelector('.rp-count').textContent : '',
    view: ['data', 'analyse', 'result', 'questions', 'plan'].find(v => !document.getElementById(v).hidden) }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c, mod) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`, mod ? { modifiers: ['Control'] } : {}); await c4Next(p, was); };
const rowNo = (p, r) => p.click(`#data .grow[aria-rowindex="${r + 2}"] .gn`);
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
/* the blank cells listed in the panel, by the sheet address each row shows, and its tick (blank-cells job, 5 Dec 2026: the address is a button to the cell, the tick beside it) */
const addr = p => p.$$eval('#rpanel .rp-cq .rp-cell .rp-at', es => es.map(e => e.textContent));
const tickAt = (p, a) => p.click(`#rpanel .rp-cell:has(.rp-at:text-is("${a}")) .ans.chk`);
/* the blank-cell card cannot be left (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-blank-cells-too-cluttered-row-number-id-cells-too-wide-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "They can't leave them"; preview v2 approved: "Preview 2 is good to go"): where a test left the cells, each gets "I don't know", then Next */
const dontKnow = async p => { if (!(await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q.dataset.card === 'C13' && q.offsetWidth > 0 && !!q.querySelector('.rp-tbody'); }))) return; for (const s of await p.locator('#rpanel .rp-tbody select').all()) await s.selectOption('unknown'); await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };   /* only when the card asks (cells with a reason already are not asked again) */
const labels = p => p.evaluate(() => JSON.parse(JSON.stringify(window.TallyApp.table().meta.labels)));
const shot = async (p, name) => { if (!SHOTS) return; await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
/* the engine's own questions, answered until a question about the columns shows again */
async function engineThrough(p, pick = {}) {
  for (let i = 0; i < 40; i++) {
    if ((await col(p)).on) return;
    const s = await p.evaluate(() => { const T = window.TrialPlayer, main = document.querySelector('#rpanel #main'); return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt), text: !!main.querySelector('#t-in'), num: !!main.querySelector('#n-in'), pill: !!main.querySelector('.pill') }; });
    if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Feed');
    else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
    else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
    await p.click('#rpanel #main [data-act=next]');
    await p.waitForTimeout(30);
  }
  throw new Error('the engine\'s questions did not end');
}

/* added 28 Nov 2026 (job panel-reads-labels; Daniel's FLOW version 6): the questions on start day, place and who measured, asked before "Did any share", answered as one day, one room, one shelving unit, one shelf, a random design, one person */
async function runQs(p) { const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' /* one person: "Did one person take all the measurements ...?" (Daniel, 28 Nov) */ }; for (let i = 0; i < 8; i++) { const c = await col(p); if (!c.on || !say[c.id]) return; await pickAns(p, say[c.id]); } }

/* ---------- the screen review ---------- */

test('screen 1: the measurement columns can be picked without a pointer: arrow keys to a column, Enter or Space to pick it, and again to take it back', async () => {
  const { b, p, errors } = await open();
  try {
    assert.equal((await col(p)).id, 'C1');
    await p.focus('#data .gwrap');
    await p.keyboard.press('Control+Home'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Enter');
    assert.deepEqual((await labels(p)).cols.slice(0, 4).map(x => x.role), ['none', 'none', 'measure', 'none']);
    await p.keyboard.press('ArrowRight'); await p.keyboard.press(' ');
    assert.deepEqual((await labels(p)).cols.slice(0, 4).map(x => x.role), ['none', 'none', 'measure', 'measure'], 'a second column is added, the first kept');
    /* changed 28 Nov 2026 on Daniel's words of that day (docs/design/raw/2026-11-28-daniel-stop-tiny-pictures-get-this-done-move-on-session_01UZiJVAbohQ48K6TXTY7iBC.txt, Q140): the label rows inside the sheet have boxes (design title-row-b); a box is allowed only there, none in the data cells */
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#data .gwrap input, #data .gwrap textarea')].every(e => e.closest('.glab, .gcorner'))), true, 'Enter picked the column: no cell is being edited');
    await p.keyboard.press(' ');
    assert.deepEqual((await labels(p)).cols.slice(0, 4).map(x => x.role), ['none', 'none', 'measure', 'none'], 'the same key takes it back');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('screen 2: a chosen column is never shown by colour alone: a tick in its title, and the panel counts what is chosen', async () => {
  const { b, p } = await open();
  try {
    await head(p, 2); await head(p, 3, true);
    const marks = await p.evaluate(() => [...document.querySelectorAll('#data .gh.rp-lit')].map(e => [+e.dataset.c, getComputedStyle(e, '::before').content]));
    assert.deepEqual(marks.map(m => m[0]), [2, 3]);
    for (const m of marks) assert.match(m[1], /✓/, 'a tick, not a tint alone');
    assert.equal((await col(p)).count, '2 columns chosen');
  } finally { await b.close(); }
});

test('screen 3: no grey line inside the question card and no count of columns and rows; the how-to is a tip at the very bottom of the panel', async () => {
  const { b, p } = await open();
  try {
    const c = await col(p);
    assert.equal(c.h, 'Highlight the columns that hold the measurements you want to analyse.');
    assert.doesNotMatch(await p.evaluate(() => document.getElementById('rpanel').innerText), /\d+ columns?, \d+ rows?|Now let/);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#rpanel .rp-cq .soft').length), 0, 'no grey how-to line in the card');
    assert.match(c.tip, /Click a column/);
    const g = await p.evaluate(() => { const r = e => e.getBoundingClientRect(), panel = r(document.getElementById('rpanel')), tip = r(document.querySelector('#rpanel .rp-tip')), card = r(document.querySelector('#rpanel .rp-cq'));
      return { below: tip.top >= card.bottom, atBottom: panel.bottom - tip.bottom < 40, grey: getComputedStyle(document.querySelector('#rpanel .rp-tip')).color !== getComputedStyle(document.querySelector('#rpanel .rp-cq h1')).color }; });
    assert.deepEqual(g, { below: true, atBottom: true, grey: true });
  } finally { await b.close(); }
});

/* ---------- Daniel's points of 27 Nov 2026, in the page ---------- */
const lines = p => p.evaluate(() => [...document.querySelectorAll('#rpanel .rp-cq h1 .rp-line')].map(e => e.textContent));
const titleRow = (p, c) => p.evaluate(j => { const h = document.querySelector(`#data .gh[data-c="${j}"]`); return [h.querySelector('.n').textContent, h.querySelector('.w').textContent]; }, c);
/* every text of the card in one size, and that size large */
const sizes = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e.offsetWidth || e.offsetHeight), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  /* changed 5 Dec 2026 on Daniel's words (polish raw file): "Fix the oversized text in the right-panel menu so values are clearly readable": the blank-cell list (.rp-cell) is at card-text size and the card's Back / Leave / Next row (.row) at the panel's button size, both checked by the polish tests below; the question and its answers keep one large size */
  return [...new Set([...c.querySelectorAll('*')].filter(e => vis(e) && !e.closest('.rp-cells') && !e.closest('.row') && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) / rem * 100) / 100))]; });
/* the hand-over as the Result and Report pages call it */
const handed = p => p.evaluate(async () => { const t = window.TallyApp.table(), A = await window.TallyEngine.ready, H = window.TallyHandover;
  const run = H.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(JSON.parse(JSON.stringify(window.TallySheet.metaOf(t)))), chosen: { id: 'welch', factors: 'one' }, options: {}, engine: A });
  return run.ok ? { ok: true, level: run.unit.level, n: run.unit.n, rows: run.unit.rows, left: run.left.map(x => [x.why, x.count]) } : { ok: false, reason: run.reason, detail: run.detail }; });
const seenH = [];
const see = async p => { const c = await col(p); seenH.push(...(await lines(p))); assert.deepEqual((await sizes(p)).length, 1, c.id + ': one text size on the card: ' + JSON.stringify(await sizes(p))); assert.ok((await sizes(p))[0] >= 1.06, c.id + ': the question and its answers at the panel\'s one size (16 px since Daniel\'s 8 Dec 2026 mandate, "no oversized text anywhere"; was 1.7 rem) as large as the old opening line ("Why is everything so small?")'); return c; };
/* the plant sheet up to his question 3 */
async function toSharing(p) {
  await head(p, 2); await head(p, 3, true); await press(p, 'Done');
  await pickAns(p, 'Yes');
  await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
}

test('the plant sheet start to finish in Daniel\'s words of 27 Nov: large questions high in the panel, the title row read first, "Leave it" moves on, a flagged plant is kept, the read-back broken into lines, then the Result page', async () => {
  const { b, p, errors } = await open();
  try {
    /* 1 */
    let c = await see(p);
    assert.deepEqual([c.id, c.h, c.answers, c.buttons], ['C1', 'Highlight the columns that hold the measurements you want to analyse.', ['All of them'], [['Done', true]]], 'no Back on the first question');
    assert.deepEqual(await titleRow(p, 2), ['Height (cm)', '3 Mar'], 'the measurement, then its unit; the date on the next line');
    assert.equal(await p.evaluate(() => /Height 3 Mar \(cm\)/.test(document.getElementById('data').innerText)), false, 'never "Height 3 Mar (cm)"');
    const top = await p.evaluate(() => { const r = e => e.getBoundingClientRect(); return r(document.querySelector('#rpanel .rp-cq h1')).top - r(document.querySelector('#rpanel .rp-top')).bottom; });
    assert.ok(top < 60, 'the question is high in the panel: ' + top);
    await shot(p, 'build-1-measurement-columns-empty');
    await pickAns(p, 'All of them');
    /* changed 8 Dec 2026 (Daniel's live test: "All of them" marked the group column as a measurement, and "Looks right" ended at "Mark a group
       column and a measurement column"): "All of them" takes the columns of numbers only */
    assert.deepEqual((await labels(p)).cols.slice(0, 4).map(x => x.role), ['none', 'none', 'measure', 'measure'], '"All of them" takes the columns of numbers');
    await head(p, 2); await head(p, 3, true);
    assert.deepEqual((await labels(p)).cols.slice(0, 4).map(x => x.role), ['none', 'none', 'measure', 'measure']);
    await shot(p, 'build-1-measurement-columns');
    await press(p, 'Done');
    /* 2: the title row says it; only a clarifying question */
    c = await see(p);
    assert.deepEqual([c.id, await lines(p), c.answers], ['C2', ['Column D was collected 2 weeks after column C.', 'Is this correct?'], ['Yes', 'No']]);
    await shot(p, 'build-2-what-differs');
    await pickAns(p, 'Yes');
    assert.deepEqual([(await labels(p)).sheet.differs, (await labels(p)).sheet.differsAll], ['when', ['when']]);
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    /* 3 */
    c = await see(p);
    assert.deepEqual([c.id, c.h, c.answers], ['C11', 'Did any plant share a pot or water tray with other plants?', ['Yes', 'No']]);
    assert.equal(c.tip, '', 'no tip where nothing is pointed at');
    await shot(p, 'build-3-shared');
    await pickAns(p, 'No');
    /* 4 */
    c = await see(p);
    /* the ID question on one line, no answer button (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html; and design/raw/2026-12-05-daniel-blank-cells-too-cluttered-row-number-id-cells-too-wide-...: "They can't leave them") */
    assert.deepEqual([c.id, c.h, c.answers], ['C4', 'Click the column of plant IDs.', []]);
    await shot(p, 'build-4-id-column');
    await head(p, 0);
    assert.deepEqual((await labels(p)).cols.slice(0, 4).map(x => x.role), ['id', 'given', 'measure', 'measure'], 'the group column is not asked for: it is the one titled with the answer "Feed"');
    /* 8: empty cells */
    c = await see(p);
    /* the empty cell in a table, Cell | Value | Reason; it cannot be left; Next once it has a reason; tinted on the sheet (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html; and design/raw/2026-12-05-daniel-blank-cells-too-cluttered-row-number-id-cells-too-wide-...: "They can't leave them") */
    assert.deepEqual([c.id, c.h, await addr(p), c.buttons], ['C13', 'Why is this cell blank?', ['D7'], [['Back', false], ['Next', true]]], 'the empty cell is listed in the panel; Next waits for its reason');
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#data .gc.rp-blank')].map(e => [+e.dataset.r, +e.dataset.c, getComputedStyle(e).backgroundColor])), [[6, 3, 'rgb(253, 241, 220)']], 'and tinted on the sheet');
    await shot(p, 'build-8-empty-cells');
    await p.selectOption('#rpanel .rp-cell select', 'died');
    await shot(p, 'build-8b-empty-cells-reason');
    await press(p, 'Next');
    assert.deepEqual((await labels(p)).cols[3].blanks, [{ row: 6, why: 'died', text: 'Plant died' }]);
    /* 9: a value not trusted */
    c = await see(p);
    assert.deepEqual([c.id, c.h, c.answers], ['C14', 'Is there any value you do not trust? Did any plant have any clear disease or damage?', ['Yes', 'No']]);
    await shot(p, 'build-9-not-trusted');
    await pickAns(p, 'Yes');
    c = await see(p);
    assert.deepEqual([c.id, c.h, c.buttons], ['C15', 'Which plant has a value you do not trust?', [['Back', false], ['Next', true]]], 'a real question, and nothing to press until a plant is chosen');
    await rowNo(p, 2);
    assert.equal((await col(p)).count, '1 plant chosen');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#data .grow[aria-rowindex="4"] .gn'), '::after').content), '"✓"', 'the chosen row has a tick, not a tint alone');
    await shot(p, 'build-9b-which-plant');
    await press(p, 'Next');
    c = await see(p); assert.equal(c.h, 'What is the reason?');
    await p.fill('#rp-why', 'Disease'); await press(p, 'Next');
    c = await see(p);
    assert.deepEqual([c.h, c.answers], ['Should P3 be removed from the analysis?', ['No, keep it in the analysis', 'Yes, remove it from the analysis']]);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#rpanel .rp-cq .ans.on').length), 0, 'nothing is chosen in advance');
    await shot(p, 'build-9c-remove-or-keep');
    await pickAns(p, 'No, keep it in the analysis');
    const L = await labels(p);
    assert.deepEqual([L.sheet.flagged, L.sheet.left], [[{ row: 2, text: 'Disease' }], undefined], 'flagged with its reason, and kept');
    assert.deepEqual(await handed(p), { ok: true, level: 'one', n: 12, rows: 12, left: [] }, 'the flagged plant is still in the analysis');
    /* 10: the read-back */
    c = await see(p);
    assert.deepEqual([c.id, await lines(p), c.answers], ['C17', ['12 plants, each in its own pot, none sharing a tray or water.', '6 got Feed A and 6 got Feed B.', 'Is this correct?'], ['Yes', 'No, change it']]);
    const rb = await p.evaluate(() => { const r = e => e.getBoundingClientRect(), ls = [...document.querySelectorAll('#rpanel .rp-cq h1 .rp-line')].map(r), as = [...document.querySelectorAll('#rpanel .rp-cq .ans')].map(r), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      return { betweenLines: (ls[1].top - ls[0].bottom) / rem, toAnswers: (as[0].top - ls[2].bottom) / rem, betweenAnswers: (as[1].top - as[0].bottom) / rem, size: parseFloat(getComputedStyle(document.querySelector('#rpanel .rp-cq h1 .rp-line')).fontSize) / rem }; });
    assert.ok(rb.betweenLines >= 1 && rb.toAnswers >= 1.5 && rb.betweenAnswers >= 0.7, 'a gap between the sentences, a larger one before the answers, the answers apart: ' + JSON.stringify(rb));
    assert.ok(rb.size > 1.1 && rb.size < 1.4, 'the read-back a little larger than the other cards: ' + rb.size);   /* the panel's sizes since 8 Dec 2026 (one size 1.0625 rem; was 1.7) */
    await shot(p, 'build-10-read-back');
    for (const h of seenH) assert.doesNotMatch(h, /^(Now|So)\b|Now let/, h);
    await pickAns(p, 'Yes');
    /* two feeds and two dates: there is no test for both, so none is offered and nothing is preset (never the dates compared with the feeds pooled); the reason is said in the panel */
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): "Choose test" opens the Result page, never the old Analyse page */
    assert.equal(await p.evaluate(() => ['data', 'analyse', 'result'].find(v => !document.getElementById(v).hidden)), 'result', '"Choose test" opens the Result page');
    assert.deepEqual(await p.evaluate(() => { const s = window.Wizard.state; return [s.question, s.design, s.layout, [...s.wide], s.group]; }), [null, null, null, [], null], 'nothing is preset: the feeds are never dropped for the user');
    /* the reason is said where the user now is, on the Result page (same change of 28 Nov 2026, Daniel's "yes, update the seven checks"): the old chooser stayed blank and the panel held the reason */
    assert.match(await p.evaluate(() => document.getElementById('result').innerText), /same measurement on 2 dates[\s\S]*nothing is run here\./, 'the Result page says why no test is offered');
    assert.equal(await p.evaluate(() => document.querySelectorAll('#result .trow').length), 0, 'no test is offered');
    await p.evaluate(() => window.TallyApp.show('data'));
    /* the Result page, which runs without a chosen test, never gives a result for one date alone */
    await p.evaluate(() => window.TallyApp.show('result'));
    const res = await p.evaluate(() => ({ text: document.getElementById('result').innerText, run: document.querySelectorAll('#result .trow').length, result: window.TallyProjects.project().result }));
    assert.match(res.text, /2 dates/); assert.match(res.text, /Height 3 Mar \(cm\), Height 17 Mar \(cm\)/); assert.deepEqual([res.run, res.result], [0, null], 'nothing is run on one date alone');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('plants that shared pots: what is chosen is said and marked, a pot made is listed and can be taken back; 12 plants in 10 pots are 10; Undo takes the panel back and nothing is run on half-labelled data', async () => {
  const { b, p, errors } = await open();
  try {
    await toSharing(p);
    await pickAns(p, 'Yes');
    await head(p, 0);
    let c = await see(p);
    assert.deepEqual([c.id, c.h, c.answers, c.buttons], ['C12', 'Select all the plants that shared a pot.', ['A column says which pot'], [['Back', false], ['Next pot', true], ['Done', true]]]);
    assert.match(c.tip, /^Click a row number to choose it, and click it again to take it back\./);
    assert.deepEqual(await handed(p), { ok: false, reason: 'label_missing', detail: 'together' }, 'until the pots are known, nothing is run');
    await rowNo(p, 0); await rowNo(p, 1);
    assert.equal((await col(p)).count, 'Pot 1: P1, P2', 'a second click adds: no key to hold; what is chosen is said once, as the pot it will be');
    await shot(p, 'build-5-select-those-that-shared');
    await rowNo(p, 1); assert.equal((await col(p)).count, 'Pot 1: P1', 'a click on a chosen row takes it back');
    await rowNo(p, 1);
    await press(p, 'Next pot');
    c = await col(p);
    assert.match(c.text, /Pot 1: P1, P2/);
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#data .grow[aria-rowindex="2"] .gn'), '::after').content), '"①"', 'the rows of pot 1 carry its number, in a ring');
    /* by keyboard: the rows of the second pot */
    await p.focus('#data .gwrap'); await p.keyboard.press('Control+Home'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); await p.keyboard.press(' ');
    assert.equal((await col(p)).count, 'Pot 2: P3, P4');
    assert.equal((await col(p)).text.match(/P3, P4/g).length, 1, 'said once');
    /* Shift and Enter: from the last row chosen to this one */
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Shift+Enter');
    assert.equal((await col(p)).count, 'Pot 2: P3, P4, P5, P6');
    await p.keyboard.press('Enter'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter');
    assert.equal((await col(p)).count, 'Pot 2: P3, P4');
    await shot(p, 'build-5b-second-pot');
    await press(p, 'Done');
    const L = await labels(p);
    assert.deepEqual([L.sheet.together, L.cols.slice(0, 5).map(x => x.role)], [true, ['id', 'given', 'measure', 'measure', 'holder']]);
    assert.deepEqual(await handed(p), { ok: true, level: 'holder', n: 10, rows: 12, left: [] });
    /* Undo: the pots go, and the panel asks for them again */
    await p.click('#rpanel .rp-ur[data-do="undo"]');
    c = await col(p);
    assert.equal(c.id, 'C12', 'the panel is back at the question the Undo unanswered');
    assert.equal((await handed(p)).ok, false, 'and nothing is run: never 12 plants counted one by one');
    await p.click('#rpanel .rp-ur[data-do="redo"]');
    assert.deepEqual((await handed(p)).n, 10);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('larvae in cages (Checking work 4), with the sheet\'s own Cage column: the column is pointed at, 8 cages are the units on the way to the Result page, never 40; the column deleted: asked again, and nothing is run', async () => {
  const { b, p, errors } = await open(LARVAE, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' }); await runQs(p);
    let c = await col(p);
    assert.equal(c.id, 'C4'); assert.equal(c.h, 'Click the column of larva IDs.');   /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go") */
    await head(p, 0);
    /* changed 8 Dec 2026 (Daniel, TASK 1: "pre-fill and skip what the sheet clearly gives"): the sheet's own Cage column is the holder
       column at once, listed under "Already answered from your design or sheet"; "Who shared" is not asked */
    assert.ok(await p.evaluate(() => !!document.querySelector('#rpanel .rp-sum li[data-key="C12"]')), 'the Cage column is in the summary');
    let L = await labels(p);
    assert.deepEqual([L.sheet.together, L.cols.slice(0, 4)], [true, [{ role: 'id' }, { role: 'given' }, { role: 'holder', own: true }, { role: 'measure', unit: 'mg' }]]);
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols.length >= 4 && window.TallyApp.table().cols[2].name), 'Cage', 'the user\'s own column is used, none is added');
    assert.deepEqual(await handed(p), { ok: true, level: 'holder', n: 8, rows: 40, left: [] });
    c = await col(p); assert.equal(c.id, 'C14'); await pickAns(p, 'No');
    assert.match((await lines(p))[0], /^40 larvae in 8 /);
    assert.match((await lines(p))[1], /^4 .+ got Diet Leaf and 4 .+ got Diet Pellet\.$/);
    await shot(p, 'build-11-read-back-shared');
    await pickAns(p, 'Yes');
    /* "Choose test": the Result page, told by the labels that the cage is what is counted: 4 cage means a diet, never 20 larvae, and no question about repeats */
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): the Result page, never the old Analyse page; the 4 cage means a diet are read below from the result that is run, where the old chooser's own state was read */
    assert.equal(await p.evaluate(() => ['data', 'analyse', 'result'].find(v => !document.getElementById(v).hidden)), 'result');
    assert.doesNotMatch(await p.evaluate(() => document.getElementById('result').innerText), /appears? in more than one group|the same .{0,40} more than once/i, 'no question about repeats');
    await shot(p, 'build-choose-test-cages');
    /* the Result page: the test is run on the 8 cages, and every count and the figure show cages, never 40 larvae */
    await p.evaluate(() => window.TallyApp.show('result'));
    assert.match(await p.evaluate(() => document.querySelector('#result table.ydata').innerText), /Cage: how many per group[\s\S]*4 and 4/);
    await p.click('#result .trow'); await p.click('#result .btn.primary, #result button.primary');
    await p.waitForFunction(() => { const pr = window.TallyProjects.project(); return !!(pr && pr.result); }, null, { timeout: 20000 });
    const res = await p.evaluate(() => { const R = window.TallyProjects.project().result; return { unit: R.handover.unit, test: R.primary.test, n: R.primary.result.groups.map(g => g.n), fig: R.data.groups.map(g => g.values.length), means: R.data.groups.map(g => g.values), holder: R.data.holder, text: document.getElementById('result').innerText }; });
    assert.deepEqual([res.unit.level, res.unit.n, res.unit.rows, res.test, res.n, res.fig, res.holder], ['holder', 8, 40, 'welch', [4, 4], [4, 4], 'Cage']);
    assert.deepEqual(res.means, [[101, 104, 107, 110], [113, 114, 115, 116]], 'what is analysed is the mean of each cage');
    assert.match(res.text, /Each dot is one cage, the mean of its/); assert.match(res.text, /n = 4 per (?!group)[a-z]+/);   // "per" the user's own column, never the fixed word "group" (job figure-words: "it must be built from the answers")
    assert.doesNotMatch(res.text, /n = 20|\b40\b/, 'no count of the larvae as units anywhere on the page');
    await shot(p, 'build-result-cages');
    /* back on the datasheet, the Cage column is deleted */
    await p.evaluate(() => { window.TallyApp.show('data'); window.Grid.deleteCol(2); });
    await p.waitForTimeout(50);
    c = await col(p);
    assert.equal(c.id, 'C12', 'who shared is asked again');
    assert.deepEqual(await handed(p), { ok: false, reason: 'label_missing', detail: 'holder' }, 'and never 40 larvae one by one');
    /* "Choose test" offers no test while the cages are not known, and says why; the Result page runs nothing */
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    assert.deepEqual(await p.evaluate(() => [['data', 'analyse', 'result'].find(v => !document.getElementById(v).hidden), /No test is offered/.test(document.getElementById('rpanel').innerText)]), ['data', true]);
    await p.evaluate(() => window.TallyApp.show('result'));
    const run = await p.evaluate(async () => { const b = [...document.querySelectorAll('#result button')].find(x => /run/i.test(x.textContent)); if (b) { b.click(); await new Promise(r => setTimeout(r, 600)); } const pr = window.TallyProjects.project(); return { result: pr.result && pr.result.handover ? pr.result.handover.unit : null, text: document.getElementById('result').innerText }; });
    assert.ok(run.result === null || run.result.n !== 40, 'no result counts 40: ' + JSON.stringify(run.result));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('a plant not trusted leaves the analysis only on "Yes, remove it from the analysis": then 11 are analysed, the row is crossed on the sheet, and it stays in the record with its reason; "Take back" brings it back', async () => {
  const { b, p } = await open();
  try {
    await toSharing(p); await pickAns(p, 'No'); await head(p, 0); await dontKnow(p);
    await pickAns(p, 'Yes'); await rowNo(p, 4); await press(p, 'Next'); await p.fill('#rp-why', 'Damage'); await press(p, 'Next');
    assert.deepEqual([(await labels(p)).sheet.left, (await labels(p)).sheet.flagged], [undefined, undefined], 'nothing is removed or flagged before the answer');
    await pickAns(p, 'Yes, remove it from the analysis');
    assert.deepEqual((await labels(p)).sheet.left, [{ row: 4, why: 'left_out', text: 'Damage' }]);
    assert.deepEqual(await handed(p), { ok: true, level: 'one', n: 11, rows: 11, left: [['left_out', 1]] }, 'left out of the analysis, and counted with its reason');
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[2].cells[4]), '14', 'the value itself is never deleted from the sheet');
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#data .grow[aria-rowindex="6"] .gn'), '::after').content), '"✕"');
    assert.deepEqual(await lines(p), ['11 plants, each in its own pot, none sharing a tray or water.', '5 got Feed A and 6 got Feed B.', 'Is this correct?']);
    await press(p, 'Back');
    let c = await col(p); assert.equal(c.id, 'C15'); assert.match(c.text, /P5: Damage\. Removed from the analysis\./);
    await shot(p, 'build-9d-removed-listed');
    await press(p, 'Take back');
    assert.equal((await labels(p)).sheet.left, undefined);
    assert.equal((await handed(p)).n, 12);
  } finally { await b.close(); }
});

test('"What differs" is asked only when the title row does not say, and several answers can hold at once; "No" to the clarifying question asks it too', async () => {
  const { b, p } = await open(['Plant\tFeed\tHeight (cm)\tWidth (cm)', ...Array.from({ length: 6 }, (_, i) => [`P${i + 1}`, i < 3 ? 'A' : 'B', 10 + i, 4 + i].join('\t'))].join('\n'));
  try {
    await head(p, 2); await head(p, 3, true); await press(p, 'Done');
    let c = await col(p);
    assert.deepEqual([c.id, c.h, c.answers, c.buttons], ['C2', 'What differs between Height and Width?', ['The date or time', 'What was measured', 'The treatment or group', 'A difference the plants had before the study'], [['Back', false], ['Done', true]]]);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#rpanel .rp-cq .ans')].map(e => [e.getAttribute('role'), e.getAttribute('aria-checked')])), Array(4).fill(['checkbox', 'false']), 'not exclusive: each is a tick box, none ticked in advance');
    await pickAns(p, 'The date or time'); await pickAns(p, 'What was measured');
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#rpanel .rp-cq .ans')].map(e => e.getAttribute('aria-checked'))), ['true', 'true', 'false', 'false']);
    assert.match(await p.evaluate(() => getComputedStyle(document.querySelector('#rpanel .rp-cq .ans.chk.on'), '::after').borderBottomWidth), /^[1-9]/, 'a drawn tick, not colour alone');
    assert.deepEqual([(await labels(p)).sheet.differsAll, (await labels(p)).sheet.differs], [['when', 'measurements'], 'measurements']);
    await shot(p, 'build-2b-what-differs-asked');
    await pickAns(p, 'The date or time');
    assert.deepEqual((await labels(p)).sheet.differsAll, ['measurements'], 'a second click takes an answer back');
    await press(p, 'Done');
    assert.equal((await col(p)).on, false, 'on to the engine\'s questions');
  } finally { await b.close(); }
  const o = await open();
  try {
    await head(o.p, 2); await head(o.p, 3, true); await press(o.p, 'Done');
    await pickAns(o.p, 'No');
    const c = await col(o.p);
    assert.equal(c.h, 'What differs between Height on 3 Mar and Height on 17 Mar?');
    assert.equal((await labels(o.p)).sheet.differs, undefined);
  } finally { await o.b.close(); }
});

test('the title row shows what the viewer chose: the unit can be hidden and shown again, and the choice is kept; the title as typed comes back for renaming', async () => {
  const { b, p } = await open();
  try {
    assert.deepEqual(await titleRow(p, 3), ['Height (cm)', '17 Mar']);
    await p.click('#data .gh[data-c="3"] .n', { button: 'right' });
    await p.click('text="Hide the units"');
    assert.deepEqual(await titleRow(p, 3), ['Height', '17 Mar']);
    assert.equal(await p.evaluate(() => localStorage.getItem('tally.titlerow')), '{"unit":false,"date":true}');
    await p.click('#data .gh[data-c="3"] .n', { button: 'right' });
    await p.click('text="Show the units"');
    assert.deepEqual(await titleRow(p, 3), ['Height (cm)', '17 Mar']);
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[3].name), 'Height 17 Mar (cm)', 'the title as typed is kept');
  } finally { await b.close(); }
});

/* removed 8 Dec 2026 (job stats-first-ui): the left project list is now the top bar, with nothing to fold; the panel's width handle is covered by the guided panel's other tests */
test('measurements side by side for plants that shared pots: "Choose test" offers no test (the chooser cannot count pots there) and says so; two different measurements: the Result page shows the analysed one and no line about the other (the user\'s choice)', async () => {
  const { b, p } = await open();
  try {
    await toSharing(p); await pickAns(p, 'Yes'); await head(p, 0);
    await rowNo(p, 0); await rowNo(p, 1); await press(p, 'Done');
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    const r = await p.evaluate(() => [['data', 'analyse', 'result'].find(v => !document.getElementById(v).hidden), document.querySelector('#rpanel .rp-note') ? document.querySelector('#rpanel .rp-note').textContent : '']);
    assert.equal(r[0], 'data'); assert.match(r[1], /No test is offered/); assert.match(r[1], /pots/);
  } finally { await b.close(); }
  const o = await open(['Plant\tFeed\tHeight (cm)\tWidth (cm)', ...Array.from({ length: 6 }, (_, i) => [`P${i + 1}`, i < 3 ? 'A' : 'B', 10 + i, 4 + i].join('\t'))].join('\n'));
  try {
    const p = o.p;
    await head(p, 2); await head(p, 3, true); await press(p, 'Done'); await pickAns(p, 'What was measured'); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    await p.evaluate(() => window.TallyApp.show('result'));
    /* the columns analysed are the user's choice: no line says which ones are not (Daniel, 30 Nov 2026: "no red line in the figures or results") */
    const txt = await p.evaluate(() => document.getElementById('result').innerText);
    assert.match(txt, /Height/);
    assert.doesNotMatch(txt, /is analysed here|Not analysed:/);
  } finally { await o.b.close(); }
});

test('review 2, code 1: the data fingerprint counts the cage when cages are counted (version 2): a larva moved to another cage changes it; a sheet without holders keeps its version 1 record', async () => {
  const { b, p } = await open(LARVAE, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' }); await runQs(p);
    await head(p, 0);
    await pickAns(p, (await col(p)).answers[0]); await head(p, 2);
    const rec = () => p.evaluate(async () => { const r = window.TallyResult.dataRecord(window.TallyProjects.project()); return { version: r.version, holder: r.holder, row: r.rows[0], sha: (await window.TallySeal.fingerprint(r)).sha256 }; });
    const a = await rec();
    assert.deepEqual([a.version, a.holder, a.row], [2, 'Cage', ['L1-1', 'Leaf', '100', '', '', 'L1']]);
    await p.evaluate(() => { window.TallyApp.table().cols[2].cells[0] = 'L2'; });   /* larva L1-1 moved to cage L2 */
    const moved = await rec();
    assert.notEqual(moved.sha, a.sha, 'the fingerprint follows the cage');
    await p.evaluate(() => { window.TallyApp.table().cols[2].cells[0] = 'L1'; });
    assert.equal((await rec()).sha, a.sha);
  } finally { await b.close(); }
  const o = await open();
  try {
    const p = o.p;
    await head(p, 2); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    const r = await p.evaluate(async () => { const x = window.TallyResult.dataRecord(window.TallyProjects.project()), t = window.TallyApp.table();
      const v1 = { kind: 'tally-data', version: 1, measure: 'Height 3 Mar (cm)', group: 'Feed', rows: Array.from({ length: 12 }, (_, i) => [t.cols[0].cells[i], t.cols[1].cells[i], t.cols[2].cells[i], '', '']) };
      return { same: JSON.stringify(x) === JSON.stringify(v1), a: (await window.TallySeal.fingerprint(x)).sha256, b: (await window.TallySeal.fingerprint(v1)).sha256, keys: Object.keys(x) }; });
    assert.deepEqual([r.same, r.a === r.b, r.keys], [true, true, ['kind', 'version', 'measure', 'group', 'rows']], 'no holder: the version 1 record, field for field, and the same fingerprint as before');
  } finally { await o.b.close(); }
});

test('review 2, code 4 in the page: a Cage column numbered 1 to 4 within each diet: the chooser gets 4 cages a diet and is not asked whether cage 1 of Leaf is cage 1 of Pellet; the Result page counts 4 and 4', async () => {
  const text = LARVAE.split('\n').map((l, i) => { if (!i) return l; const c = l.split('\t'); c[2] = c[2].slice(1); return c.join('\t'); }).join('\n');
  const { b, p, errors } = await open(text, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' }); await runQs(p);
    await head(p, 0);   /* the Cage column is read from the sheet (8 Dec 2026, TASK 1): "who shared" is not asked */
    assert.deepEqual(await handed(p), { ok: true, level: 'holder', n: 8, rows: 40, left: [] });
    await pickAns(p, 'No');
    assert.match((await lines(p))[0], /^40 larvae in 8 /);
    await pickAns(p, 'Yes');
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): "Choose test" opens the Result page, never the old Analyse page; the same is guarded there: cage 1 of Leaf and cage 1 of Pellet are different cages, read from the labels and not asked, 8 cages and 4 a diet in the result that is run */
    assert.equal(await p.evaluate(() => ['data', 'analyse', 'result'].find(v => !document.getElementById(v).hidden)), 'result');
    assert.equal(/appears? in more than one group/.test(await p.evaluate(() => document.getElementById('result').innerText)), false, 'the Result page does not ask whether cage 1 of Leaf is cage 1 of Pellet');
    assert.match(await p.evaluate(() => document.querySelector('#result table.ydata').innerText), /4 and 4/);
    await p.waitForTimeout(600);   /* the shell's late save of the sheet clears a result (shell.js tableChanged, 400 ms) */
    await p.click('#result .trow'); await p.click('#result .btn.primary, #result button.primary');
    await p.waitForFunction(() => { const pr = window.TallyProjects.project(); return !!(pr && pr.result); }, null, { timeout: 60000 });
    const res = await p.evaluate(() => { const R = window.TallyProjects.project().result; return { level: R.handover.unit.level, units: R.handover.unit.n, rows: R.handover.unit.rows, n: R.primary.result.groups.map(g => g.n), fig: R.data.groups.map(g => g.values.length) }; });
    assert.deepEqual(res, { level: 'holder', units: 8, rows: 40, n: [4, 4], fig: [4, 4] }, 'the cages of different diets are different cages: 8 cages, never 4 and never 40');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* job polish-1 (28 Nov 2026; docs/jobs/polish-1/DISPROOF.md faults 1 and 2): two feeds and two dates, where the chooser
   refuses and still opens the Result page (open: true). Fault 2: the check "nothing is preset" in the plant test above
   reads Wizard.state, which "Choose test" no longer writes; it is kept as it is (only Daniel's words change a test),
   and this one checks the Result page itself. Fault 1: the chooser's reason stays on the panel. */
test('polish-1: two feeds and two dates: the Result page presets nothing (no test chosen, nothing to run, no result), and the panel keeps the reason no test is offered', async () => {
  const { b, p, errors } = await open();
  try {
    await toSharing(p);
    let c = await col(p); assert.equal(c.id, 'C11'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C4'); await head(p, 0);
    for (let i = 0; i < 6; i++) {
      c = await col(p); if (!c.on || c.view !== 'data') break;
      if (c.id === 'C13') await dontKnow(p);
      else if (c.id === 'C14') await pickAns(p, 'No');
      else if (c.id === 'C17') { await pickAns(p, 'Yes'); break; }
      else throw new Error('an unexpected question: ' + c.id);
    }
    assert.equal(await p.evaluate(() => ['data', 'analyse', 'result'].find(v => !document.getElementById(v).hidden)), 'result', '"Choose test" opens the Result page');
    const r = await p.evaluate(() => { const host = document.getElementById('result'), pr = window.TallyProjects.project(), f = pr.plan && pr.plan.answers && pr.plan.answers.flow;
      return { text: host.innerText, rows: host.querySelectorAll('.trow').length, cards: host.querySelectorAll('.acard').length, run: [...host.querySelectorAll('button')].some(e => /Run test/.test(e.textContent)), choice: (f && f.choice) || null, result: pr.result || null }; });
    assert.deepEqual([r.rows, r.cards, r.run, r.choice, r.result], [0, 0, false, null, null], 'nothing is preset on the Result page: ' + r.text.slice(0, 300));
    assert.doesNotMatch(r.text, /You chose/);
    await p.evaluate(() => window.TallyApp.show('data'));
    const note = await p.evaluate(() => { const n = document.querySelector('#rpanel .rp-note'); return n && !n.hidden ? n.textContent : ''; });
    assert.match(note, /cannot yet compare the groups of Feed[\s\S]*No test is offered\./, 'the panel keeps the reason');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* Part B must-have 6 (5 Dec 2026; design 03b-blank-cell, released to build by Daniel on 21 Nov): the blank cells listed in
   the right panel, each fixed there: a value typed in or a reason from the 03b list. PB_SHOTS=<folder> writes 04-cell-list.png.
   Changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): one table, Cell | Value | Reason; what is typed or chosen is kept and
   written by Next once every cell has a value or a reason ("They can't leave them"). */
test('Part B: the blank-cell list: each cell takes a value or a reason (03b) where it is listed; Next writes them', async () => {
  const two = PLANTS.split('\n').map((l, i) => (i === 3 ? l.replace(/\t[\d.]+$/, '\t') : l)).join('\n');   // P3 and P7 blank in Height 17 Mar
  const { b, p, errors } = await open(two);
  try {
    await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
    await pickAns(p, 'Yes');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    assert.equal((await col(p)).id, 'C13');
    assert.deepEqual(await addr(p), ['D3', 'D7']);
    const opts = await p.$$eval('#rpanel .rp-tbody .rp-cell:first-child select option', os => os.filter(o => !o.disabled && !o.hidden).map(o => o.textContent));
    /* changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-start-polish-species-names-plant-wording-...): "welfare end point - for a plant is probably wrong, you'll need to use vocabulary suitable for plants" */
    assert.deepEqual(opts, ['Plant died', 'Plant was damaged or diseased', 'The measurement was lost', 'Removed (type why)', 'Other (type it)', "I don't know"]);
    if (process.env.PB_SHOTS) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: path.join(process.env.PB_SHOTS, '04-cell-list.png') }); }
    await p.selectOption('#rpanel .rp-tbody .rp-cell:nth-child(2) select', 'lost');
    await p.fill('#rpanel .rp-tbody .rp-cell:nth-child(1) .rp-val', '16.5');
    await press(p, 'Next');
    assert.deepEqual((await labels(p)).cols[3].blanks.map(x => [x.row, x.why, x.text]), [[6, 'other', 'The measurement was lost']]);
    assert.equal(await p.evaluate(() => window.TallyApp.table().cols[3].cells[2]), '16.5');
    assert.notEqual((await col(p)).id, 'C13');
    /* Undo takes the value back (the panel's next question writes its labels as one more step, so at most two) */
    assert.ok((await p.evaluate(() => { const out = []; for (let i = 0; i < 2; i++) { window.Grid.undo(); out.push(window.TallyApp.table().cols[3].cells[2]); } return out; })).includes(''));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review defect 4 (5 Dec 2026): moving through a reason list with the arrow keys must not write anything. Changed 5 Dec 2026 on Daniel's words,
   design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): nothing is written until Next, so the arrow keys only change the choice shown; the focus stays in the list */
test('Part B: the reason list writes nothing until Next, and keeps the focus', async () => {
  const two = PLANTS.split('\n').map((l, i) => (i === 3 ? l.replace(/\t[\d.]+$/, '\t') : l)).join('\n');
  const { b, p, errors } = await open(two);
  try {
    await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
    await pickAns(p, 'Yes');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    await p.focus('#rpanel .rp-tbody .rp-cell:first-child select');
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
    assert.deepEqual(await addr(p), ['D3', 'D7'], 'moving through the list takes nothing');
    assert.deepEqual((await labels(p)).cols[3].blanks || [], [], 'nothing written');
    assert.equal(await p.evaluate(() => document.activeElement.classList.contains('rp-why1')), true, 'and the focus stays');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* polish (5 Dec 2026), Daniel: "Fix the oversized text in the right-panel menu so values are clearly readable" and "Remove 'Reached its
   welfare end point' from plant sheets": the blank-cell table at card-text size, every reason whole in its list, no welfare words on a plant
   sheet. Changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html): the table rows (no tick). */
test('polish: the blank-cell list reads at card size, each reason whole, and a plant sheet offers plant words', async () => {
  const two = PLANTS.split('\n').map((l, i) => (i === 3 ? l.replace(/\t[\d.]+$/, '\t') : l)).join('\n');
  const { b, p, errors } = await open(two, 'plants', { width: 1440, height: 900 });
  try {
    await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
    await pickAns(p, 'Yes');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    assert.equal((await col(p)).id, 'C13');
    const r = await p.evaluate(() => {
      const px = e => parseFloat(getComputedStyle(e).fontSize), cell = document.querySelector('#rpanel .rp-tbody .rp-cell');
      const sel = cell.querySelector('select'), opts = [...sel.options].map(o => o.textContent);
      return { item: px(cell.querySelector('.rp-at')), value: px(cell.querySelector('.rp-val')), reason: px(sel), opts };
    });
    for (const k of ['item', 'value', 'reason']) assert.ok(r[k] >= 15 && r[k] <= 21, `${k}: ${r[k]} px`);
    assert.ok(!r.opts.some(o => /welfare|end point/i.test(o)), r.opts.join(' | '));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review of the polish screenshots (5 Dec 2026): the card's buttons sat cut off at the panel's bottom, in oversized words. Daniel (5 Dec):
   "Fix the oversized text in the right-panel menu so values are clearly readable". The buttons are the panel's normal button size and wholly in
   view at 1440x900 and 1366x768; the question keeps the size Daniel set on 27 Nov. Changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html):
   Back and Next, no Leave them ("They can't leave them"). */
test('polish: the blank-cell card\'s Back and Next are whole and in view at the panel\'s button size', async () => {
  const two = PLANTS.split('\n').map((l, i) => (i === 3 ? l.replace(/\t[\d.]+$/, '\t') : l)).join('\n');
  for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
    const { b, p, errors } = await open(two, 'plants', size);
    try {
      await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
      await pickAns(p, 'Yes');
      await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
      await pickAns(p, 'No'); await head(p, 0);
      assert.equal((await col(p)).id, 'C13');
      const r = await p.evaluate(() => {
        const panel = document.getElementById('rpanel').getBoundingClientRect(), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const btns = [...document.querySelectorAll('#rpanel .rp-cq .row .btn')].filter(e => !e.hidden && (e.offsetWidth || e.offsetHeight));
        const swb = document.querySelector('#rpanel .rp-swb'), normal = swb ? parseFloat(getComputedStyle(swb).fontSize) : 17;
        return { words: btns.map(e => e.textContent), whole: btns.every(e => { const x = e.getBoundingClientRect(); if (!(x.top >= panel.top - 0.5 && x.bottom <= panel.bottom + 0.5 && x.bottom <= innerHeight + 0.5)) return false;
          for (let a = e.parentElement; a; a = a.parentElement) { const st = getComputedStyle(a); if (st.overflowY !== 'visible' || st.overflowX !== 'visible') { const c = a.getBoundingClientRect(); if (x.top < c.top - 0.5 || x.bottom > c.bottom + 0.5) return false; } } return true; }),
          px: btns.map(e => parseFloat(getComputedStyle(e).fontSize)), normal, q: parseFloat(getComputedStyle(document.querySelector('#rpanel .rp-cq h1')).fontSize) / rem };
      });
      assert.deepEqual(r.words, ['Back', 'Next'], JSON.stringify(size));
      assert.ok(r.whole, 'whole and in view at ' + JSON.stringify(size));
      for (const x of r.px) assert.ok(Math.abs(x - r.normal) < 0.6, `button ${x} px, the panel's buttons ${r.normal} px`);
      assert.ok(r.q >= 1.06, 'the question keeps its size: ' + r.q + ' rem');   /* 1.0625 rem since 8 Dec 2026 (was 1.7) */
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});

/* round 3 (Daniel, 5 Dec 2026: "it's not clear why the header row is highlighted, but you're talking about empty cells in the right panel
   window"): the open column's box in the title rows shows only while the panel asks about columns; while it asks about cells or rows,
   only the cells or rows it is about are marked */
test('polish: the title rows\' column box shows while the panel asks about columns, never while it asks about blank cells or rows', async () => {
  const two = PLANTS.split('\n').map((l, i) => (i === 3 ? l.replace(/\t[\d.]+$/, '\t') : l)).join('\n');
  const { b, p, errors } = await open(two);
  const boxed = () => p.evaluate(() => { const h = document.querySelector('#data .gh.lb-open'), c = document.querySelector('#data .glab .lc.open'); return { head: !!h && getComputedStyle(h).boxShadow !== 'none', cells: !!c && parseFloat(getComputedStyle(c).borderLeftWidth) > 0 }; });
  try {
    assert.equal((await col(p)).id, 'C1');
    assert.deepEqual(await boxed(), { head: true, cells: true }, 'a question about columns: the box shows');
    await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
    await pickAns(p, 'Yes');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    assert.equal((await col(p)).id, 'C13');
    assert.deepEqual(await boxed(), { head: false, cells: false }, 'blank cells: no column box');
    assert.equal(await p.locator('#data .gc.rp-blank').count(), 2, 'only the blank cells are marked');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* review (5 Dec 2026): the card that confirms newly pasted columns (P2) is drawn without the cells focus: after the blank-cell card, a new
   paste must bring the column box back, as must going back to a question about columns */
test('polish: after the blank-cell card, new data pasted (the card that confirms the columns) shows the column box again', async () => {
  const two = PLANTS.split('\n').map((l, i) => (i === 3 ? l.replace(/\t[\d.]+$/, '\t') : l)).join('\n');
  const { b, p, errors } = await open(two);
  const focus = () => p.evaluate(() => document.body.classList.contains('rp-cellfocus'));
  try {
    await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
    await pickAns(p, 'Yes');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
    await pickAns(p, 'No'); await head(p, 0);
    assert.equal((await col(p)).id, 'C13'); assert.equal(await focus(), true);
    /* new data brought into the sheet (as a paste on an empty sheet does: TallySheet.arrive): the panel asks to confirm the column names (P2) */
    /* the new data as a paste on an empty sheet brings it in (grid.js paste: TallySheet.arrive), then the panel is drawn again */
    await p.evaluate(text => { const t = window.TallyApp.table(); window.TallySheet.arrive(t, text.split('\n').map(l => l.split('\t')), '\t'); window.TallyApp.changed(); window.TallyApp.columnsChanged(); if (window.TallyPanel && window.TallyPanel.refresh) window.TallyPanel.refresh(); }, PLANTS);
    await p.waitForSelector('#rpanel [data-act="confirm"]');
    assert.equal(await focus(), false, 'the confirm card asks about columns: the column box shows');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
