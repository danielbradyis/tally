// Job panel-reads-labels (28 Nov 2026) in the built page (Tally.html) in Chromium at 1440 x 900: the right panel reads
// the title row's label answers and asks, in the words of docs/jobs/question-flow/FLOW.md versions 5 and 6, only what
// the title row left open. The walk: paste, fill the title row (one date started, two who measured), and the panel
// asks about the place only. Larvae in cages in rooms (Checking work 4): 8 cages are counted, with a warning.
// Run from tally/: node build.mjs && node --test tests/panel-reads-labels-page.test.mjs
// PRL_SHOTS=<folder>: the walk saves its picture there (docs/jobs/panel-reads-labels/).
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
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.PRL_SHOTS || null;
/* the data of the title row's design picture: 8 mice, two diets, weight on three days (invented) */
const MICE = ['Mouse ID\tDiet\tWeight day 0 (g)\tWeight day 7 (g)\tWeight day 14 (g)',
  ...Array.from({ length: 8 }, (_, k) => { const i = k + 1; return [`M${String(i).padStart(2, '0')}`, i % 2 ? 'Low fat' : 'High fat', (21 + i * 0.2).toFixed(1), (22 + i * 0.3).toFixed(1), (23 + i * 0.4).toFixed(1)].join('\t'); })].join('\n');
const LARVAE = (() => { const rows = ['Larva\tDiet\tCage\tMass (mg)'];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5].join('\t')); });
  return rows.join('\n'); })();
const REPLACED = ['s_place_done', 's_start_done', 'o_who_done'];

async function open(text, pack) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await seedSilk(p); await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Invented study', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel', { state: 'attached' });
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), text);
  /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, pack, '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
  return { b, p, errors };
}
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), tip = document.querySelector('#rpanel .rp-tip');
  return { on: vis(c), id: c.dataset.card, part: c.dataset.part, lines: [...c.querySelectorAll('h1 .rp-line')].map(e => e.textContent),
    answers: [...c.querySelectorAll('.ans')].filter(vis).map(e => e.textContent), buttons: [...c.querySelectorAll('.btn')].filter(vis).map(e => [e.textContent, e.disabled]),
    tip: vis(tip) ? tip.textContent : '', count: c.querySelector('.rp-count') ? c.querySelector('.rp-count').textContent : '',
    items: [...c.querySelectorAll('.rp-item > span')].map(e => e.textContent) }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c, mod) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`, mod ? { modifiers: ['Control'] } : {}); await c4Next(p, was); };
const rowNo = (p, r, shift) => p.click(`#data .grow[aria-rowindex="${r + 2}"] .gn`, shift ? { modifiers: ['Shift'] } : {});
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
const labels = p => p.evaluate(() => JSON.parse(JSON.stringify(window.TallyApp.table().meta.labels)));
/* the title row: a click under a column opens it; an answer typed in the open column */
const under = (p, c) => p.click(`#data .glab .lrow[data-k="kept"] .lc[data-c="${c}"]`);
const type = async (p, k, v) => { await p.fill(`#data .glab .lc.open [data-k="${k}"]`, v); await p.keyboard.press('Tab'); await p.waitForTimeout(40); };
/* the panel folds to a strip once the label rows are used: one click on the strip opens it again */
const unfold = async p => { if (await p.evaluate(() => document.body.classList.contains('lbfold'))) { await p.click('#data .glfold'); await p.waitForTimeout(80); } };
/* the engine's own questions, answered until a question about the columns shows again; -> the ids it asked */
async function engineThrough(p, pick = {}) {
  const asked = [];
  for (let i = 0; i < 40; i++) {
    if ((await col(p)).on) return asked;
    const s = await p.evaluate(() => { const T = window.TrialPlayer, main = document.querySelector('#rpanel #main'); return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt), text: !!main.querySelector('#t-in'), num: !!main.querySelector('#n-in'), pill: !!main.querySelector('.pill') }; });
    asked.push(s.id);
    if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Diet');
    else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
    else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
    await p.click('#rpanel #main [data-act=next]');
    await p.waitForTimeout(30);
  }
  throw new Error('the engine\'s questions did not end');
}
const ENGINE = { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' };
/* the hand-over as the result page calls it */
const handed = p => p.evaluate(async () => { const t = window.TallyApp.table(), A = await window.TallyEngine.ready, H = window.TallyHandover;
  const run = H.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(JSON.parse(JSON.stringify(window.TallySheet.metaOf(t)))), chosen: { id: 'welch', factors: 'one' }, options: {}, engine: A });
  return run.ok ? { ok: true, level: run.unit.level, n: run.unit.n, warnings: run.warnings, notes: run.notes.map(x => x.code) } : { ok: false, reason: run.reason, detail: run.detail }; });
/* every text of the card in one size */
/* the card's Back / Next row at the panel's button size is left out (changed 5 Dec 2026 on Daniel's words: "Fix the oversized text in the right-panel menu"; checked in right-panel-fix-page) */
const sizes = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e.offsetWidth || e.offsetHeight), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return [...new Set([...c.querySelectorAll('*')].filter(e => vis(e) && !e.closest('.row') && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) / rem * 100) / 100))]; });
/* grey text inside the card (the tip at the bottom of the panel is not in the card) */
const greys = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e.offsetWidth || e.offsetHeight), h = getComputedStyle(c.querySelector('h1')).color;
  return [...c.querySelectorAll('h1 .rp-line')].filter(e => vis(e) && getComputedStyle(e).color !== h).map(e => e.textContent); });

test('the walk, start to finish: paste, the title row filled (one date started, two who measured): the panel never asks the start day or who measured, only the place, one question at a time, in Daniel\'s words; the answers reach the hand-over\'s labels', async () => {
  const { b, p, errors } = await open(MICE, 'mice');
  try {
    /* the title row: column A says what it holds and when they started; copied to all. Columns C and D: who measured */
    await p.selectOption('#data .glab .lc.open [data-k="holds"]', 'id');
    await type(p, 'one', 'mouse'); await type(p, 'started', '28 Oct 2026');
    await p.click('#data .lall [data-act=all]');   // 5 Dec 2026: beside the ticks (Daniel: "move the Copy / Copy selected buttons right beside the toggle ticks") await p.waitForTimeout(60);
    await under(p, 2); await type(p, 'by', 'Aoife');
    await under(p, 3); await type(p, 'by', 'Ben');
    await under(p, 4); await type(p, 'by', 'Ben');
    assert.deepEqual(await p.evaluate(() => { const T = window.TallyPanel.columns.titleRow(window.TallyApp.table()); return [T.started.map(x => x.value), T.people, T.kept.length]; }), [['28 Oct 2026'], ['Aoife', 'Ben'], 0]);
    await unfold(p);
    /* the panel: the measurement columns, the title row says they differ in time */
    let c = await col(p); assert.equal(c.id, 'C1');
    await head(p, 2, true); await head(p, 3, true); await head(p, 4, true); await press(p, 'Done');
    c = await col(p); assert.equal(c.id, 'C2'); await pickAns(p, 'Yes');
    const asked = await engineThrough(p, ENGINE);
    assert.deepEqual(asked.filter(id => REPLACED.includes(id)), [], 'the engine\'s own three questions on place, start day and who measured are not asked: ' + asked.join(' '));
    assert.ok(asked.includes('o_differs') && asked.includes('o_given'));
    /* only the place is left */
    c = await col(p);
    assert.equal(c.id, 'C21', 'one date started in the title row: the start day is not asked');
    assert.deepEqual(c.lines, ['Were all the mice kept in one room or incubator?', '(for example, all in one climate chamber)']);
    assert.deepEqual(c.answers, ['Yes', 'No']);
    assert.equal((await sizes(p)).length, 1, 'one text size on the card');
    assert.deepEqual(await greys(p), [], 'no grey line in the card: the example is in the question\'s own text');
    assert.equal(c.tip, '');
    if (SHOTS) {
      /* the picture: the left project list folded away (the viewer's own control), so the sheet and the panel fill it */
      await under(p, 2);   /* column C open: the date started and the two who measured are in view */
      await p.evaluate(() => { window.TallyPanel.setRail(false, false); return document.fonts.ready; }); await p.waitForTimeout(80);
      await p.evaluate(() => { for (const e of document.querySelectorAll('#data .gwrap, #data .gwrap *')) if (e.scrollLeft) e.scrollLeft = 0; }); await p.waitForTimeout(80);
      const clip = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), w = box(document.querySelector('#data .gwrap')), r = box(document.getElementById('rpanel')), foot = box(document.querySelector('#rpanel .rp-cq .row')), rows = [...document.querySelectorAll('#data .grow')].filter(g => !g.classList.contains('ghost')).map(g => box(g).bottom);
        const top = Math.min(w.top, r.top), bottom = Math.max(foot.bottom + 10, Math.max(...rows.slice(0, 8)) + 1); return { x: Math.floor(w.left), y: Math.floor(top), width: Math.ceil(r.right - w.left), height: Math.ceil(bottom - top) }; });
      assert.ok(clip.width >= 1200, 'the picture is at least 1200 px wide: ' + clip.width);
      await p.screenshot({ path: path.join(SHOTS, 'walk-panel-reads-title-row.png'), clip });
      await p.evaluate(() => window.TallyPanel.setRail(true, false)); await p.waitForTimeout(80);
    }
    await pickAns(p, 'Yes');
    c = await col(p); assert.deepEqual([c.id, c.lines, c.answers], ['C22', ['Were they all on one shelving unit?'], ['Yes', 'No']]);
    await pickAns(p, 'Yes');
    c = await col(p); assert.deepEqual([c.id, c.lines, c.answers], ['C23', ['Were they all on the same shelf?'], ['Yes', 'No']]);
    await pickAns(p, 'No');
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers], ['C24', ['Were the cages placed using a random design, planned before they went on the shelf?'], ['Yes, a random design', 'No, no particular order', 'In a set order', 'Not known']]);
    /* the longest question (DESIGN-SYSTEM.md checks 1, 2, 5): nothing cut, nothing wider than the panel, Lexend, no small writing, one size */
    assert.deepEqual(await p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), r = document.getElementById('rpanel').getBoundingClientRect(), vis = e => !!(e.offsetWidth || e.offsetHeight), els = [...c.querySelectorAll('h1, .ans, .btn')].filter(vis);
      return { cut: els.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > r.right + .5).map(e => e.textContent), small: els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 13).length, font: /Segoe UI|system-ui|sans-serif/.test(getComputedStyle(c.querySelector('h1')).fontFamily)   /* the suite's UI font since 8 Dec 2026 (was Lexend) */, scroll: document.documentElement.scrollWidth > innerWidth }; }),
      { cut: [], small: 0, font: true, scroll: false });
    assert.equal((await sizes(p)).length, 1);
    await pickAns(p, 'In a set order');
    c = await col(p); assert.deepEqual([c.id, c.lines, c.answers], ['C25', ['Were the cages of each group kept together?'], ['Yes', 'No']]);
    await pickAns(p, 'Yes');
    /* who measured is not asked (two names in the title row): the next question is who shared */
    c = await col(p);
    assert.equal(c.id, 'C11'); assert.deepEqual(c.lines, ['Did any mouse share a cage with other mice?']);
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', unit: 'one', shelf: 'several', placed: 'order', together: true, measurers: 'several' });
    /* Back goes through the questions that were asked, and the answer given is shown */
    await press(p, 'Back'); c = await col(p); assert.equal(c.id, 'C25');
    assert.equal(await p.evaluate(() => document.querySelector('#rpanel .rp-cq .ans.on').textContent), 'Yes');
    await press(p, 'Back'); c = await col(p); assert.equal(c.id, 'C24');
    await pickAns(p, 'Yes, a random design');
    c = await col(p); assert.equal(c.id, 'C11', 'a random design: kept together is not asked');
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', unit: 'one', shelf: 'several', placed: 'random', measurers: 'several' });
    /* to the read-back and the tests */
    await pickAns(p, 'No');
    /* changed 28 Nov 2026 on Daniel's words of that day ("yes, update the seven checks", docs/design/raw/2026-11-28-daniel-yes-update-seven-checks-what-are-the-57-why-missed-powershell-did-not-work-session_01UZiJVAm1Lsjf6UMcQxsaF7.txt; job trial-panel, docs/jobs/trial-panel/CUTS.md): the title row says column A holds the ID, so the ID question (C4) is not asked and that column is the ID column */
    c = await col(p); assert.equal(c.id, 'C14', 'the ID column is read from the title row, not asked'); await pickAns(p, 'No');
    assert.equal((await labels(p)).cols[0].role, 'id', 'the column the title row calls the ID is the ID column');
    c = await col(p); assert.equal(c.id, 'C17');
    assert.equal(c.lines[0], '8 mice, each in its own cage.');
    /* the labels are kept with the project: there again after the sheet is left and opened */
    await p.evaluate(() => { window.TallyApp.show('plan'); window.TallyApp.show('data'); });
    assert.equal((await labels(p)).sheet.conduct.placed, 'random');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('an empty title row: start day, place and who measured are asked, in that order; "Yes" says where to fill it in, and an answer typed in the title row then settles the question', async () => {
  const { b, p, errors } = await open(MICE, 'mice');
  try {
    await head(p, 2, true); await head(p, 3, true); await press(p, 'Done');
    let c = await col(p); assert.equal(c.id, 'C2'); await pickAns(p, 'Yes');
    await engineThrough(p, ENGINE);
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers], ['C20', ['Did the experiment start on more than one day?', '(for example, not all the mice started on the same day)'], ['Yes', 'No']]);
    await pickAns(p, 'Yes');
    c = await col(p);
    assert.deepEqual([c.id, c.part, c.lines, c.buttons.map(x => x[0])], ['C20', 'fill', ['Fill "date started" in the title row.'], ['Back', 'Next']]);
    assert.equal((await labels(p)).sheet.conduct.start, 'several');
    await press(p, 'Next');
    c = await col(p); assert.equal(c.id, 'C21'); await pickAns(p, 'No');
    c = await col(p);
    assert.deepEqual([c.id, c.lines], ['C26', ['Which mice were in each room?']]);
    assert.deepEqual(c.buttons, [['Back', false], ['Next room', true], ['Done', true]]);
    await press(p, 'Back'); c = await col(p); assert.equal(c.id, 'C21');
    await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.id, 'C22'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C24', 'more than one shelving unit: the shelf is not asked'); await pickAns(p, 'Not known');
    c = await col(p);
    /* who measured: Daniel's words of 28 Nov, docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt item 1; tests/c30-people.test.mjs P1 */
    assert.deepEqual([c.id, c.lines, c.answers], ['C28', ['Did one person take all the measurements from all the mice?'], ['Yes', 'No']]);
    await pickAns(p, 'No');
    c = await col(p); assert.deepEqual([c.id, c.part, c.lines], ['C28', 'who', ['Who took the measurements?', 'List all their initials, for example AB, CD.']]);
    /* the names typed in the title row: the question is settled by the title row, and the panel is at the next one */
    await under(p, 2); await type(p, 'by', 'Aoife'); await under(p, 3); await type(p, 'by', 'Ben');
    await unfold(p);
    c = await col(p);
    assert.equal(c.id, 'C11');
    /* fix round 3: each of the two compared columns has its own measurer, which the record now says */
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'several', rooms: 'one', unit: 'several', placed: 'unknown', measurers: 'several', whoPerColumn: true });
    /* two dates typed in the title row: still "several", now from the title row */
    await under(p, 2); await type(p, 'started', '28 Oct 2026'); await under(p, 3); await type(p, 'started', '4 Nov 2026');
    assert.equal(await p.evaluate(() => window.TallyPanel.columns.known(window.TallyApp.table(), {}).start), 'several');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('larvae in cages, the cages in two rooms (Checking work 4): the rooms are marked on the sheet room by room and written as a column; 8 cages are the units, never 40 larvae, and the hand-over warns that each room held one diet only', async () => {
  const { b, p, errors } = await open(LARVAE, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, ENGINE);
    let c = await col(p);
    assert.deepEqual([c.id, c.lines[1]], ['C20', '(for example, not all the larvae started on the same day)']);
    await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C21'); await pickAns(p, 'No');
    c = await col(p); assert.deepEqual([c.id, c.lines], ['C26', ['Which larvae were in each room?']]);
    assert.match(c.tip, /^Click a row number/);
    /* room 1: the first 20 rows (a click, then Shift and a click); the rest are the last room */
    await rowNo(p, 0); await rowNo(p, 19, true);
    c = await col(p);
    assert.match(c.count, /^Room 1: row 1, row 2, /);
    assert.deepEqual(c.buttons, [['Back', false], ['Next room', false], ['Done', false]]);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#data .grow')].filter(g => g.querySelector('.gn') && g.querySelector('.gn').dataset.tag === '\u2713').length), 20, 'the rows chosen are marked on the sheet with a tick, not by colour alone');
    await press(p, 'Done');
    const sheet = await p.evaluate(() => { const t = window.TallyApp.table(), j = t.cols.findIndex(x => x.name === 'Room'); return { j, cells: t.cols[j].cells.slice(0, 41), role: t.meta.labels.cols[j] }; });
    assert.deepEqual([sheet.j, sheet.role, sheet.cells.slice(0, 20).every(v => v === '1'), sheet.cells.slice(20, 40).every(v => v === '2')], [4, { role: 'above' }, true, true]);
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers], ['C27', ['Were the conditions in the rooms the same (temperature, light, humidity)?'], ['Yes', 'No', 'Not known']]);
    await pickAns(p, 'No');   /* fix round 4: the conditions differed, so the pages have two lines to say */
    c = await col(p); assert.equal(c.id, 'C28'); await pickAns(p, 'Yes');   /* one person, in Daniel's words of 28 Nov ("Did one person take all the measurements ...?") */
    /* the ID, then the cages by the sheet's own column */
    c = await col(p); assert.equal(c.id, 'C4'); await head(p, 0);
    /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1: "pre-fill and skip what the sheet clearly gives") */
    /* fix round 3 (science review): every room held one diet only, so the panel asks whether the room itself was what was given */
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers], ['C29', ['Did Diet need a room of its own, for example a temperature or light setting?'], ['Yes', 'No']]);
    await pickAns(p, 'Yes');
    let asRoom = await handed(p);
    /* fix round 4: the room is the unit, and one room a diet is no replication: nothing is run, never 8 or 40 */
    assert.deepEqual(asRoom, { ok: false, reason: 'fewer_than_2_units_per_group', detail: { group: 'Leaf', units: 1, level: 'bigger' } });
    await press(p, 'Back'); await pickAns(p, 'No');
    /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test; the Result page describes the values */
    const run = await handed(p);
    assert.deepEqual([run.ok, run.reason, run.detail], [false, 'rooms_tied_to_groups', { column: 'Room' }], JSON.stringify(run));
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'several', conditions: 'differ', measurers: 'one' });
    c = await col(p); assert.equal(c.id, 'C14');
    /* the Result page says why in one plain line and describes the 8 cages, 4 a diet; no test is offered */
    await pickAns(p, 'No'); c = await col(p); assert.equal(c.id, 'C17'); await pickAns(p, 'Yes');
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.waitForSelector('#result .tied');
    const res = await p.evaluate(() => { const h = document.getElementById('result'); return { why: h.querySelector('.why').textContent, rows: [...h.querySelectorAll('table.desc tbody tr')].map(r => [r.children[0].textContent, r.children[1].textContent]), tests: h.querySelectorAll('.trow').length, red: [...h.querySelectorAll('*')].some(e => { const x = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(e).color); return !!x && +x[1] > 150 && +x[2] < 90 && +x[3] < 90; }) }; });
    assert.deepEqual(res, { why: 'No test was run: every room held one treatment group only, so a difference between the groups cannot be told from a difference between the rooms.', rows: [['Leaf', '4'], ['Pellet', '4']], tests: 0, red: false });
    if (SHOTS) {
      await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(120);   /* the picture only: wide enough to be read */
      await p.evaluate(() => document.fonts.ready);
      const clip = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), pg = box(document.querySelector('#result .pg')), kids = [...document.querySelectorAll('#result .pg > *')].map(box).filter(b => b.width); return { x: Math.floor(Math.min(...kids.map(b => b.left))) - 12, y: Math.max(0, Math.floor(pg.top) - 8), width: Math.ceil(Math.max(...kids.map(b => b.right)) - Math.min(...kids.map(b => b.left))) + 24, height: Math.ceil(Math.min(innerHeight, Math.max(...kids.map(b => b.bottom))) - Math.max(0, pg.top)) + 8 }; });
      await p.screenshot({ path: path.join(SHOTS, 'result-rooms-line.png'), clip });
      assert.ok(clip.width >= 1200, 'the picture is at least 1200 px wide: ' + clip.width);
      await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(120);
    }
    /* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): the figure's labels (C18) come after the read-back, so the datasheet shows them last, and Back goes to the read-back first */
    await p.evaluate(() => window.TallyApp.show('data')); await press(p, 'Back'); await p.waitForTimeout(40);
    if ((await col(p)).id === 'C17') { await press(p, 'Back'); await p.waitForTimeout(40); }
    c = await col(p); assert.equal(c.id, 'C14');
    /* the Room column deleted by the user: the answer is no longer borne out, and the question is asked again */
    await p.evaluate(() => { const t = window.TallyApp.table(), j = t.cols.findIndex(x => x.name === 'Room'); t.cols.splice(j, 1); t.meta.cols.splice(j, 1); t.meta.labels.cols.splice(j, 1); window.TallyApp.changed(); window.TallyApp.columnsChanged(); window.TallyPanel.refresh(); });
    c = await col(p); assert.equal(c.id, 'C26', 'no column says which room any more');
    assert.deepEqual((await handed(p)).warnings, ['rooms_not_allowed_for', 'room_conditions_differed'], 'and the hand-over still warns');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('text typed in the title row never reaches the panel as markup, and a link can open the sheet with its title row filled (for checks and pictures)', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    const bad = '<img src=x onerror="window.__hit=1">', info = { 0: { started: '28 Oct 2026', kept: bad }, 2: { by: bad + ' and <b>Ben</b>' }, 9999: { by: 'x' }, 3: { by: 7, nonsense: 'x', started: 'y'.repeat(500) } };
    const run = { g_data: { id: 'collected' }, o_differs: { id: 'yes' }, o_given: 'Diet' };
    const colq = { labels: { sheet: { layout: 'wide', differs: 'when' }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }] }, at: 'C22', ans: { C2: 'yes' }, sets: [] };
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE + '#sheet=new&name=Invented&field=mice&paste=' + encodeURIComponent(MICE) + '&run=' + encodeURIComponent(JSON.stringify(run)) + '&info=' + encodeURIComponent(JSON.stringify(info)) + '&col=' + encodeURIComponent(JSON.stringify(colq)));
    await p.waitForSelector('#rpanel .rp-cq h1');
    const c = await col(p);
    assert.deepEqual([c.id, c.lines], ['C22', ['Were they all on one shelving unit?']], 'one "Where kept": the room is not asked');
    assert.deepEqual(await p.evaluate(() => { const t = window.TallyApp.table(), m = t.meta.cols; return [m[0].info, m[2].info.by.length > 10, m[3].info || null, window.TallyPanel.columns.titleRow(t).people.length >= 2]; }), [{ started: '28 Oct 2026', kept: bad }, true, null, true]);
    assert.equal(await p.evaluate(() => window.__hit || document.querySelectorAll('#rpanel img, #rpanel b, #data .glab img, #data .glab b').length), 0, 'the text is shown as text, never run');
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', measurers: 'several' });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round 4: one room a diet with the room as the unit: the Result page runs nothing, shows no P value and says why in plain words', async () => {
  const { b, p, errors } = await open(LARVAE, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, ENGINE);
    await pickAns(p, 'No'); await pickAns(p, 'No');                      /* one start day; more than one room */
    await rowNo(p, 0); await rowNo(p, 19, true); await press(p, 'Done');
    await pickAns(p, 'Yes'); await pickAns(p, 'Yes');                    /* the same conditions; one person ("Did one person take all the measurements ...?", Daniel, 28 Nov) */
    await head(p, 0); let c;   /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1) */
    c = await col(p); assert.equal(c.id, 'C29'); await pickAns(p, 'Yes');
    await pickAns(p, 'No'); c = await col(p); assert.equal(c.id, 'C17');
    await p.evaluate(() => window.TallyApp.show('result'));
    const text = await p.evaluate(async () => { const b = [...document.querySelectorAll('#result .trow')][0]; if (b) b.click(); const go = document.querySelector('#result .btn.primary, #result button.primary'); if (go) go.click(); await new Promise(r => setTimeout(r, 1500)); return { text: document.getElementById('result').innerText, result: !!(window.TallyProjects.project().result) }; });
    assert.equal(text.result, false, 'no result is kept');
    assert.doesNotMatch(text.text, /P\s*=|P value/);
    assert.match(text.text, /No test was run: "Leaf" has only 1 to count, and a comparison needs at least 2 in each group\./);
    /* a fault found here and fixed: the failed run threw in the page and left "Run test" switched off */
    assert.equal(await p.evaluate(() => { const go = document.querySelector('#result .btn.primary'); return go ? go.disabled : null; }), false, 'the button can be pressed again');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix round 4: the Report page says the hand-over\'s warnings, one plain line each, once, above the report, in the warning-line style, never red; text only', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    /* the example study (18 larvae, each alone, three diets): labelled as the panel labels it, with what was said of how it was run */
    await p.evaluate(() => { const P = window.TallyProjects, pr = P.load().projects.find(x => x.example === 'silkdiets'); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#data .grow');
    await p.evaluate(() => { const t = window.TallyApp.table(), H = window.TallyHandover, X = window.TallySheet, old = H.forSheet(JSON.parse(JSON.stringify(X.metaOf(t))));
      t.meta.labels = X.cleanLabels({ sheet: { layout: 'long', together: false, conduct: { start: 'several', rooms: 'several', unit: 'several', measurers: 'several' } }, cols: old.cols.map(c => ({ role: c.role })) }, t.cols.length);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test;each group kept together in its own place is refused, so the two warning lines now come from several rooms and several start days */
      window.TallyApp.changed(); window.TallyApp.show('report'); });
    await p.waitForSelector('#report .warnline[data-warn]', { timeout: 30000 });
    const r = await p.evaluate(() => { const w = [...document.querySelectorAll('#report .warnline[data-warn]')]; return { lines: w.map(e => e.textContent), codes: w.map(e => e.dataset.warn), kids: w.map(e => e.children.length), size: Math.min(...w.map(e => parseFloat(getComputedStyle(e).fontSize))), cut: w.filter(e => e.scrollWidth > e.clientWidth + 1).length, wrote: document.getElementById('report').innerText.length > 500 }; });
    assert.deepEqual(r.lines, ['More than one room was used, and the result does not allow for the rooms.', 'The experiment started on more than one day, and the result does not allow for the start days.']);
    assert.deepEqual([r.codes, r.kids, r.cut, r.wrote], [['rooms_not_allowed_for', 'start_days_not_allowed_for'], [0, 0], 0, true]);
    assert.ok(r.size >= 13);
    /* never red (Daniel, 30 Nov 2026: "no red line in the figures or results ... it's the users choice"), and one size */
    assert.deepEqual(await p.evaluate(() => { const w = [...document.querySelectorAll('#report .warnline[data-warn]')], probe = document.createElement('i'); probe.style.color = 'var(--nl-red)'; document.body.append(probe); const red = getComputedStyle(probe).color; probe.remove(); return [w.some(e => getComputedStyle(e).color === red), new Set(w.map(e => getComputedStyle(e).fontSize)).size]; }), [false, 1]);
    if (SHOTS) {
      await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(200);
      await p.evaluate(() => document.fonts.ready);
      const clip = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), pg = box(document.querySelector('#report')), w = [...document.querySelectorAll('#report .warnline[data-warn]')].map(box); const top = Math.max(0, Math.floor(pg.top)); return { x: Math.floor(pg.left), y: top, width: Math.ceil(pg.width), height: Math.min(900 - top, Math.ceil(w[w.length - 1].bottom - top) + 420) }; });
      await p.screenshot({ path: path.join(SHOTS, 'report-warning-lines.png'), clip });
      assert.ok(clip.width >= 1200, 'the picture is at least 1200 px wide: ' + clip.width);
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------------- job polish-1 (28 Nov 2026; docs/jobs/panel-reads-labels/LATER.md items a and f) ---------------- */
test('polish-1 (a): one room a diet with the room as the unit: the Result page says the reason once, as it is, never "Could not run the test: No test was run: ..."', async () => {
  const { b, p, errors } = await open(LARVAE, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, ENGINE);
    await pickAns(p, 'No'); await pickAns(p, 'No');
    await rowNo(p, 0); await rowNo(p, 19, true); await press(p, 'Done');
    await pickAns(p, 'Yes'); await pickAns(p, 'Yes');
    await head(p, 0); let c;   /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1) */
    c = await col(p); assert.equal(c.id, 'C29'); await pickAns(p, 'Yes');
    await pickAns(p, 'No'); c = await col(p); assert.equal(c.id, 'C17');
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow'); await p.click('#result .btn.primary');
    await p.waitForFunction(() => { const e = document.querySelector('#result .qerr'); return !!(e && e.textContent); });
    assert.equal(await p.evaluate(() => document.querySelector('#result .qerr').textContent), 'No test was run: "Leaf" has only 1 to count, and a comparison needs at least 2 in each group.');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test('polish-1 (f): the hand-over\'s notes are said with the result on the Result page and above the Report, one plain line each, as text, apart from the warning lines', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => { const P = window.TallyProjects, pr = P.load().projects.find(x => x.example === 'silkdiets'); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#data .grow');
    await p.evaluate(() => { const t = window.TallyApp.table(), H = window.TallyHandover, X = window.TallySheet, old = H.forSheet(JSON.parse(JSON.stringify(X.metaOf(t))));
      t.meta.labels = X.cleanLabels({ sheet: { layout: 'long', together: false, conduct: { start: 'one', rooms: 'one', unit: 'several', placed: 'unknown', measurers: 'several' } }, cols: old.cols.map(c => ({ role: c.role })) }, t.cols.length);
      window.TallyApp.changed(); window.TallyApp.show('report'); });
    const want = await p.evaluate(() => { const N = window.TallyEngineAdapter.noteWords; return [N.placing_not_known, N.several_people_measured]; });
    await p.waitForSelector('#report .noteline[data-note]', { timeout: 30000 });
    const rep = await p.evaluate(() => [...document.querySelectorAll('#report .noteline[data-note]')].map(e => [e.dataset.note, e.textContent, e.children.length]));
    assert.deepEqual(rep, [['placing_not_known', want[0], 0], ['several_people_measured', want[1], 0]]);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#report .warnline[data-warn]').length), 0, 'a note is not a warning');
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow'); await p.click('#result .btn.primary');
    await p.waitForSelector('#result .noteline[data-note]', { timeout: 30000 });
    const res = await p.evaluate(() => [...document.querySelectorAll('#result .noteline[data-note]')].map(e => [e.dataset.note, e.textContent, e.children.length]));
    assert.deepEqual(res, [['placing_not_known', want[0], 0], ['several_people_measured', want[1], 0]]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
