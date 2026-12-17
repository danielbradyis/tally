// Job trial-panel (28 Nov 2026), job 2 of docs/jobs/full-picture/PAGE.md section 5: "Choose test" opens the new Result
// page (design analyse A2), never the old Analyse page, so there is one answer to "which test". In the built page
// (Tally.html), in Chromium at 1440 x 900.
//   1. mice, each on its own: the last question answered "Yes" opens the Result page; the switch does the same;
//   2. larvae inside cages (Checking work 4): the Result page reached from "Choose test" counts 8 cages, never 40 larvae;
//   4. job 5: the title row says which column holds the ID and which the group: "What is it called?" and the ID question
//      are never asked, the rest is; without the labels both are asked (docs/jobs/trial-panel/CUTS.md).
//   3. a sheet nobody has labelled: the Result page as it is, with its own line; cages not known: no test is offered.
// Run from tally/: node build.mjs && node --test tests/trial-panel-page.test.mjs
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
const MICE = ['Mouse\tGroup\tWeight (g)', ...Array.from({ length: 12 }, (_, i) => [`M${i + 1}`, i < 6 ? 'Control' : 'Treated', (20 + (i % 6) * 0.7 + (i < 6 ? 0 : 3)).toFixed(1)].join('\t'))].join('\n');
const LARVAE = (() => { const rows = ['Larva\tDiet\tCage\tMass (mg)'];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5].join('\t')); });
  return rows.join('\n'); })();

async function open(text, pack) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Trial', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel', { state: 'attached' });
  if (text) { await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), text); if (pack) { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, pack, '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary'); } }
  return { b, p, errors };
}
const VIEWS = ['home', 'data', 'analyse', 'result', 'questions', 'plan'];
const view = p => p.evaluate(v => v.filter(x => document.getElementById(x) && !document.getElementById(x).hidden), VIEWS);
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight));
  return { on: vis(c), id: c.dataset.card, h: vis(c) && c.querySelector('h1') ? c.querySelector('h1').textContent : null, answers: [...c.querySelectorAll('.ans')].filter(vis).map(e => e.textContent) }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`); await c4Next(p, was); };
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
async function engineThrough(p, pick) {
  const seen = [];
  for (let i = 0; i < 40; i++) {
    if ((await col(p)).on) return seen;
    const s = await p.evaluate(() => { const T = window.TrialPlayer, main = document.querySelector('#rpanel #main'); return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt), text: !!main.querySelector('#t-in'), num: !!main.querySelector('#n-in'), pill: !!main.querySelector('.pill') }; });
    seen.push(s.id);
    if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Group');
    else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
    else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
    await p.click('#rpanel #main [data-act=next]');
    await p.waitForTimeout(30);
  }
  throw new Error('the engine\'s questions did not end');
}
/* the questions on start day, place and who measured: one day, one room, one unit, one shelf, a random design, one person */
async function runQs(p) { const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' }; for (let i = 0; i < 8; i++) { const c = await col(p); if (!c.on || !say[c.id]) return; await pickAns(p, say[c.id]); } }
/* the questions about the columns that are left, answered until the read-back: nobody shared, column `id` names each one, every value trusted */
async function toReadBack(p, id, seen = []) {
  for (let i = 0; i < 8; i++) {
    const c = await col(p);
    seen.push(c.id);
    if (c.id === 'C17') return c;
    if (c.id === 'C11' || c.id === 'C14') await pickAns(p, 'No');
    else if (c.id === 'C4') await head(p, id);
    else throw new Error('a question this walk does not know: ' + c.id + ' ' + c.h);
  }
  throw new Error('the read-back was not reached');
}
/* the shell keeps the sheet 400 ms after its last change and forgets the result then (shell.js tableChanged): the run
   waits for that, as a person does, so the result it reads is not the one the late save clears */
const runResult = async p => {
  await p.waitForTimeout(600);
  await p.click('#result .trow'); await p.click('#result .btn.primary, #result button.primary');
  await p.waitForFunction(() => { const pr = window.TallyProjects.project(); return !!(pr && pr.result); }, null, { timeout: 60000 });
  return p.evaluate(() => { const R = window.TallyProjects.project().result; return { unit: R.handover.unit, test: R.primary.test, n: R.primary.result.groups.map(g => g.n), text: document.getElementById('result').innerText }; });
};

test('job 2, mice each on their own: "Yes" at the read-back opens the Result page with the left list, never the old Analyse page; the switch "Choose test" does the same; the planned test runs on 12 mice', async () => {
  const { b, p, errors } = await open(MICE, 'mice');
  try {
    await head(p, 2); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Group' }); await runQs(p);
    const c = await toReadBack(p, 0);
    assert.match(c.h, /^12 mice/);
    await pickAns(p, 'Yes');
    assert.deepEqual(await view(p), ['result'], 'the Result page, and no other page, is shown');
    const page = await p.evaluate(() => ({ rail: !!document.querySelector('#rail') && !document.getElementById('rail').hidden && document.getElementById('rail').offsetWidth > 0, wizard: document.getElementById('analyse').hidden, pick: !!document.querySelector('#result .trow'), stop: (document.querySelector('#result .qerr, #result [data-stop]') || {}).textContent || '' }));
    assert.deepEqual(page, { rail: true, wizard: true, pick: true, stop: '' }, 'the new left list stays, the old wizard stays hidden, and the planned test can be picked');
    /* back on the datasheet, the switch at the top of the panel leads to the same page */
    await p.evaluate(() => window.TallyApp.show('data'));
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    assert.deepEqual(await view(p), ['result']);
    const r = await runResult(p);
    assert.deepEqual([r.unit.level, r.unit.n, r.n], ['one', 12, [6, 6]], '12 mice, 6 a group');
    assert.deepEqual(await view(p), ['result']);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('job 2, larvae inside cages (Checking work 4): the Result page reached from "Choose test" runs on 8 cages, 4 a diet, never 40 larvae; with the Cage column deleted no test is offered and the panel says why', async () => {
  const { b, p, errors } = await open(LARVAE, 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' }); await runQs(p);
    let c = await col(p);
    if (c.id === 'C4') { await head(p, 0); c = await col(p); }
    /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1: "pre-fill and skip what the sheet clearly gives") */
    assert.equal(c.id, 'C14'); await pickAns(p, 'No');
    c = await col(p); assert.match(c.h, /^40 larvae in 8 /);
    await pickAns(p, 'Yes');
    assert.deepEqual(await view(p), ['result']);
    const r = await runResult(p);
    assert.deepEqual([r.unit.level, r.unit.n, r.unit.rows, r.n], ['holder', 8, 40, [4, 4]]);
    assert.doesNotMatch(r.text, /n = 20|\b40\b/, 'no count of the larvae as units anywhere on the page');
    /* the Cage column deleted: what is counted is not known, so "Choose test" stays on the datasheet and says why */
    await p.evaluate(() => { window.TallyApp.show('data'); window.Grid.deleteCol(2); });
    await p.waitForTimeout(50);
    await p.click('#rpanel .rp-swb[data-mode="test"]');
    assert.deepEqual(await view(p), ['data']);
    assert.match(await p.evaluate(() => document.querySelector('#rpanel .rp-note').textContent), /No test is offered\./);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('job 2, a sheet nobody has labelled: "Choose test" opens the Result page as it is, which says in its own line what it needs; the old Analyse page is never shown', async () => {
  const { b, p, errors } = await open(MICE, null);
  try {
    await p.evaluate(() => window.TallyPanel && document.querySelector('#rpanel .rp-swb[data-mode="test"]').click());
    assert.deepEqual(await view(p), ['result']);
    assert.equal(await p.evaluate(() => document.getElementById('result').innerText.trim().length > 0), true);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('job 5, mice: the title row says column A holds the ID and column B the group: "What is it called?" and the ID column are never asked, whether anything was given still is, and 12 mice reach the Result page; without those labels both questions are asked', async () => {
  for (const labelled of [true, false]) {
    const { b, p, errors } = await open(MICE, 'mice');
    try {
      if (labelled) await p.evaluate(() => { const t = window.TallyApp.table(); window.TallySheet.setLabel(t, 0, 'holds', 'id'); window.TallySheet.setLabel(t, 1, 'holds', 'group'); window.TallyApp.changed(); });
      await head(p, 2); await press(p, 'Done');
      const eng = await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Group' }); await runQs(p);
      const cols = []; const c = await toReadBack(p, 0, cols);
      assert.ok(eng.includes('o_differs'), 'whether some got something the others did not is asked either way');
      assert.equal(eng.includes('o_given'), !labelled, '"What is it called?" asked: ' + eng.join(' '));
      assert.equal(cols.includes('C4'), !labelled, 'the ID column asked: ' + cols.join(' '));
      assert.equal(c.h, '12 mice, each in its own cage. 6 got Group Control and 6 got Group Treated. Is this correct?');
      assert.equal(await p.evaluate(() => window.TrialPlayer.state().answers.o_given), 'Group');
      assert.deepEqual(await p.evaluate(() => window.TallyApp.table().meta.labels.cols.slice(0, 3).map(x => x.role)), ['id', 'given', 'measure']);
      await pickAns(p, 'Yes');
      assert.deepEqual(await view(p), ['result']);
      const r = await runResult(p);
      assert.deepEqual([r.unit.level, r.unit.n, r.n], ['one', 12, [6, 6]]);
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
});
