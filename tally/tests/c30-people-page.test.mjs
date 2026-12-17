// Job c30-people (28 Nov 2026) in the built page (Tally.html) in Chromium at 1440 x 900, start to finish: who
// measured, in Daniel's design of 28 Nov (docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt, item 1).
// (1) "No": the box of initials, kept in the title row; Back and "No" again: the box starts from the title row and is
//     edited; each person measured one group only: the Result run carries the warning, 8 rearing boxes are counted.
// (2) "Yes": nothing more about who measured is asked.
// Run from tally/: node build.mjs && node --test tests/c30-people-page.test.mjs
// C30P_SHOTS=<folder>: the picture is saved there (docs/jobs/c30-people/).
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
const SHOTS = process.env.C30P_SHOTS || null;
/* 40 larvae, 5 to a cage, 4 cages to a diet (invented) */
const larvae = () => { const rows = [['Larva', 'Diet', 'Cage', 'Mass (mg)'].join('\t')];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5].join('\t')); });
  return rows.join('\n'); };
async function open(text, pack) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Invented study', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel', { state: 'attached' });
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), text);
  /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, pack, '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
  return { b, p, errors };
}
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), box = c.querySelector('input.in');
  return { on: vis(c), id: c.dataset.card, part: c.dataset.part, lines: [...c.querySelectorAll('h1 .rp-line')].map(e => e.textContent), box: vis(box) ? box.value : null,
    answers: [...c.querySelectorAll('.ans')].filter(vis).map(e => e.textContent), buttons: [...c.querySelectorAll('.btn')].filter(vis).map(e => [e.textContent, e.disabled]) }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`); await c4Next(p, was); };
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
const labels = p => p.evaluate(() => JSON.parse(JSON.stringify(window.TallyApp.table().meta.labels)));
const measuredBy = p => p.evaluate(() => { const t = window.TallyApp.table(); return t.cols.map((_, c) => window.TallySheet.labelValue(t, c, 'by')).slice(0, 4); });
async function engineThrough(p, pick = {}) {
  for (let i = 0; i < 40; i++) {
    if ((await col(p)).on) return;
    const s = await p.evaluate(() => { const T = window.TrialPlayer, main = document.querySelector('#rpanel #main'); return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt), text: !!main.querySelector('#t-in'), num: !!main.querySelector('#n-in'), pill: !!main.querySelector('.pill') }; });
    if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Diet');
    else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
    else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
    await p.click('#rpanel #main [data-act=next]');
    await p.waitForTimeout(30);
  }
  throw new Error('the engine\'s questions did not end');
}
const ENGINE = { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' };
const handed = p => p.evaluate(async () => { const t = window.TallyApp.table(), A = await window.TallyEngine.ready, H = window.TallyHandover;
  const run = H.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(JSON.parse(JSON.stringify(window.TallySheet.metaOf(t)))), chosen: { id: 'welch', factors: 'one' }, options: {}, engine: A });
  return run.ok ? { ok: true, level: run.unit.level, n: run.unit.n, warnings: run.warnings, notes: run.notes.map(x => x.code) } : { ok: false, reason: run.reason, detail: run.detail }; });
/* DESIGN-SYSTEM.md checks on the card, the box too: nothing cut or wider than the panel, Lexend, no small writing, one size, no grey line */
/* the card's Back / Next row at the panel's button size is left out (changed 5 Dec 2026 on Daniel's words: "Fix the oversized text in the right-panel menu"; checked in right-panel-fix-page) */
const cardChecks = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), r = document.getElementById('rpanel').getBoundingClientRect(), vis = e => !!(e.offsetWidth || e.offsetHeight), els = [...c.querySelectorAll('h1, .ans, .btn, input.in')].filter(vis), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), h = getComputedStyle(c.querySelector('h1')).color;
  return { cut: els.filter(e => (e.tagName !== 'INPUT' && e.scrollWidth > e.clientWidth + 1) || e.getBoundingClientRect().right > r.right + .5).map(e => e.textContent), small: els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 13).length, font: /Segoe UI|system-ui|sans-serif/.test(getComputedStyle(c.querySelector('h1')).fontFamily)   /* the suite's UI font since 8 Dec 2026 (was Lexend) */, scroll: document.documentElement.scrollWidth > innerWidth,
    sizes: new Set([...c.querySelectorAll('*')].filter(e => vis(e) && !e.closest('.row') && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) / rem * 100))).size,
    grey: [...c.querySelectorAll('h1 .rp-line')].filter(e => vis(e) && getComputedStyle(e).color !== h).length }; });
const CLEAN = { cut: [], small: 0, font: true, scroll: false, sizes: 1, grey: 0 };
async function toWho(p) {
  await head(p, 3); await press(p, 'Done');
  await engineThrough(p, ENGINE);
  let c = await col(p); assert.equal(c.id, 'C20'); await pickAns(p, 'No');
  c = await col(p); assert.equal(c.id, 'C21'); await pickAns(p, 'Yes');
  c = await col(p); assert.equal(c.id, 'C22'); await pickAns(p, 'Yes');
  c = await col(p); assert.equal(c.id, 'C23'); await pickAns(p, 'Yes');
  c = await col(p); assert.equal(c.id, 'C24'); await pickAns(p, 'Yes, a random design');
  c = await col(p);
  assert.deepEqual([c.id, c.part, c.lines, c.answers, c.box], ['C28', '', ['Did one person take all the measurements from all the larvae?'], ['Yes', 'No'], null]);
  assert.equal(await p.evaluate(() => document.querySelectorAll('#rpanel .rp-cq .ans.on').length), 0, 'nothing is chosen in advance');
  assert.deepEqual(await cardChecks(p), CLEAN);
}

test('"No", start to finish: "Who took the measurements?" with one box; two sets of initials go to the title row; Back and "No" again starts the box from the title row and it is edited; each person on one group only: the warning, and 8 rearing boxes', async () => {
  const { b, p, errors } = await open(larvae(), 'silkworms');
  try {
    await toWho(p);
    await pickAns(p, 'No');
    let c = await col(p);
    assert.deepEqual([c.id, c.part, c.lines, c.answers, c.box, c.buttons], ['C28', 'who', ['Who took the measurements?', 'List all their initials, for example AB, CD.'], [], '', [['Back', false], ['Next', true]]]);
    assert.deepEqual(await cardChecks(p), CLEAN);
    await p.fill('#rpanel .rp-cq #rp-who', 'A.B.');
    assert.deepEqual((await col(p)).buttons, [['Back', false], ['Next', true]], 'one person is not "No": Next waits for a second');
    await p.fill('#rpanel .rp-cq #rp-who', 'A.B., <img src=x onerror="window.__hit=1">');
    c = await col(p); assert.deepEqual(c.buttons, [['Back', false], ['Next', false]]);
    if (SHOTS) { await p.fill('#rpanel .rp-cq #rp-who', 'A.B., CD'); await p.screenshot({ path: path.join(SHOTS, 'who-took-the-measurements.png') }); await p.fill('#rpanel .rp-cq #rp-who', 'A.B., <img src=x onerror="window.__hit=1">'); }
    await press(p, 'Next');
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers], ['C30', ['Tally asks because if each person measured one group only, the person and the group cannot be told apart.', 'Did each person measure the mass of the larvae in one group only, or in several?'], ['Each person measured one group only', 'Some people measured one group only, others several', 'Each person measured several groups']]);
    assert.deepEqual(await measuredBy(p), ['', '', '', 'AB, <img src=x onerror="window__hit=1">'], 'kept in the title row of the measurement column, full stops taken away');
    assert.equal(await p.evaluate(() => window.__hit || document.querySelectorAll('#rpanel img, #data img').length), 0, 'the text is shown as text, never run');
    /* Back: the answer given is shown; "No" again: the box starts from the title row; it is edited */
    await press(p, 'Back'); c = await col(p); assert.deepEqual([c.id, c.part], ['C28', '']);
    assert.equal(await p.evaluate(() => document.querySelector('#rpanel .rp-cq .ans.on').textContent), 'No');
    await pickAns(p, 'No');
    c = await col(p); assert.deepEqual([c.part, c.box, c.buttons[1]], ['who', 'AB, <img src=x onerror="window__hit=1">', ['Next', false]]);
    await p.fill('#rpanel .rp-cq #rp-who', 'AB, CD');
    await press(p, 'Next');
    c = await col(p); assert.equal(c.id, 'C30');
    assert.deepEqual(await measuredBy(p), ['', '', '', 'AB, CD']);
    /* the title row's own box, typed by hand, is what the box starts from next time */
    await p.evaluate(() => { const t = window.TallyApp.table(); window.TallySheet.setLabel(t, 3, 'by', 'AB, CD, EF'); window.TallyApp.changed(); });
    await press(p, 'Back'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.box, 'AB, CD, EF');
    await press(p, 'Next');
    c = await col(p); assert.equal(c.id, 'C30');
    assert.deepEqual(await measuredBy(p), ['', '', '', 'AB, CD, EF'], 'nothing changed: nothing rewritten');
    await pickAns(p, 'Each person measured one group only');
    c = await col(p); assert.equal(c.id, 'C4'); await head(p, 0);
    /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1: "pre-fill and skip what the sheet clearly gives") */
    c = await col(p); assert.equal(c.id, 'C14'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C17'); await pickAns(p, 'Yes');
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'several', whoPerGroup: true });
    const run = await handed(p);
    /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each person one group only is refused, no test */
    assert.deepEqual([run.ok, run.reason], [false, 'measurer_tied_to_groups'], JSON.stringify(run));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('"Yes", start to finish: one person; nothing more about who measured is asked, nothing is written in the title row, no line about who measured; 8 rearing boxes', async () => {
  const { b, p, errors } = await open(larvae(), 'silkworms');
  try {
    await toWho(p);
    await pickAns(p, 'Yes');
    let c = await col(p); assert.equal(c.id, 'C4', 'straight on'); await head(p, 0);
    /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1: "pre-fill and skip what the sheet clearly gives") */
    c = await col(p); assert.equal(c.id, 'C14'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C17'); await pickAns(p, 'Yes');
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'one' });
    assert.deepEqual(await measuredBy(p), ['', '', '', '']);
    const run = await handed(p);
    assert.deepEqual([run.ok, run.level, run.n, run.warnings, run.notes.includes('several_people_measured')], [true, 'holder', 8, [], false], JSON.stringify(run));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* found by the older page walk (tests/panel-reads-labels-page.test.mjs, "an empty title row"): the box was left open,
   empty, after the names were typed in the title row by hand. A permanent test, written before its fix. */
test('"No", then the names typed in the title row by hand while the box is open: the title row has answered, the box is not left behind, and the follow-up is asked', async () => {
  const { b, p, errors } = await open(larvae(), 'silkworms');
  try {
    await toWho(p);
    await pickAns(p, 'No');
    let c = await col(p); assert.deepEqual([c.part, c.box], ['who', '']);
    const typeBy = v => p.evaluate(x => { const t = window.TallyApp.table(); window.Grid.record('Label'); window.TallySheet.setLabel(t, 3, 'by', x); window.TallyApp.changed(); window.TallyApp.columnsChanged(); }, v);
    await typeBy('AB, CD');
    c = await col(p); assert.equal(c.id, 'C30', 'two names in the title row: the panel goes on');
    assert.deepEqual(await measuredBy(p), ['', '', '', 'AB, CD']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
