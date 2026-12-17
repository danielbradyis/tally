// Job title-row-leftovers (28 Nov 2026), design key title-row-b: four leftovers of job title-row-build, in the built
// pages (Tally.html and Tally-stats.html) in Chromium at 1440 x 900. Step 1 first: what exists, before any new code.
// (a) the field of research window at "Use Tally stats" of Tally-stats.html; (b) the field as a quiet button in the
// Labels bar; (c) the Copy ticks kept with the sheet; (d) a click in a label cell while the panel asks for columns.
// Run from tally/: node build.mjs && node build-stats.mjs && node --test tests/title-row-leftovers-page.test.mjs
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
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href, STATS = pathToFileURL(path.join(here, '..', 'Tally-stats.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.TRL_SHOTS || null;
const TRB = ['Mouse ID\tDiet\tWeight day 0 (g)\tWeight day 7 (g)\tWeight day 14 (g)',
  ...Array.from({ length: 8 }, (_, k) => { const i = k + 1; return [`M${String(i).padStart(2, '0')}`, i % 2 ? 'Low fat' : 'High fat', (21 + i * 0.2).toFixed(1), (22 + i * 0.3).toFixed(1), (23 + i * 0.4).toFixed(1)].join('\t'); })].join('\n');
/* the hand-over's nested case: 2 diets x 4 cages x 5 larvae (tests/right-panel-walk.test.mjs) */
const LARVAE = (() => { const rows = ['Larva\tDiet\tCage\tMass (mg)'];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5].join('\t')); });
  return rows.join('\n'); })();

async function open(opts = {}) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  if (opts.store) await c.addInitScript(s => { if (!sessionStorage.getItem('trl-set')) { sessionStorage.setItem('trl-set', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, opts.store);
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; }); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(opts.stats ? STATS : PAGE);
  if (opts.stats || opts.home) return { b, c, p, errors };
  await p.evaluate(n => { const pr = window.TallyProjects.addProject(n, null); window.TallyShell.openProject(pr.id, 'data'); }, opts.name || 'Mouse diets');
  await p.waitForSelector('#rpanel .rp-card', { state: 'attached' });
  if (opts.paste !== false) await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), opts.paste || TRB);
  return { b, c, p, errors };
}
const field = async (p, id) => { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, id, '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary'); };
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c, mod) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`, mod ? { modifiers: ['Control'] } : {}); await c4Next(p, was); };
const under = async (p, c, mod, k = 'kept') => { const was = await onC4(p); await p.click(`#data .glab .lrow[data-k="${k}"] .lc[data-c="${c}"]`, mod ? { modifiers: ['Control'] } : {}); await c4Next(p, was); };   /* C4: then Next (preview v2, 5 Dec 2026) */
const card = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(c) ? { id: c.dataset.card, h: c.querySelector('h1').textContent } : null; });
const roles = p => p.evaluate(() => { const t = window.TallyApp.table(); return t.meta.labels ? t.meta.labels.cols.slice(0, 5).map(x => x.role) : null; });
const lab = p => p.evaluate(() => window.TallyLabels.state());
const folded = p => p.evaluate(() => document.body.classList.contains('lbfold'));
/* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old grouped-window pin is replaced, not removed. */
const win = p => p.evaluate(() => { const d = document.querySelector('dialog.fwin'); return d && d.open ? { h: d.querySelector('h1').textContent, buttons: [...d.querySelectorAll('.fbtn')].map(x => [x.textContent, x.disabled]), ticks: [...d.querySelectorAll('.fchip')].map(x => x.textContent), domains: [...d.querySelectorAll('[aria-level="1"]')].map(x => x.querySelector('.nm').textContent) } : null; });
const screen = p => p.evaluate(() => window.TS.app.screen);
const useCard = p => p.click('main .float.live >> nth=1');

/* ---------- step 1: what exists ---------- */

test('step 1: while the panel asks for the measurement columns, the boxes of the open column keep working: what is typed is the column\'s answer and no column is picked', async () => {
  const { b, p, errors } = await open();
  try {
    await field(p, 'mice');
    assert.equal((await card(p)).id, 'C1');
    const before = await roles(p);
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 2, rack 1'); await p.keyboard.press('Tab'); await p.waitForTimeout(60);
    assert.equal(await p.evaluate(() => window.TallySheet.labelValue(window.TallyApp.table(), 0, 'kept')), 'Room 2, rack 1');
    assert.deepEqual(await roles(p), before);
    assert.equal((await lab(p)).open, 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: while the panel asks nothing about columns (the field is not chosen yet), a click under a closed column opens it and Ctrl and click selects it', async () => {
  const { b, p, errors } = await open();
  try {
    assert.equal(await card(p), null);
    await under(p, 2); assert.equal((await lab(p)).open, 2);
    await under(p, 4, true); assert.deepEqual([(await lab(p)).open, (await lab(p)).picked], [2, [4]]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('step 1: Tally-stats.html: with a field already chosen on this computer, "Use Tally stats" opens the empty sheet at once', async () => {
  const { b, p, errors } = await open({ stats: true, store: { 'tally.field': JSON.stringify({ v: 1, field: 'life.plants', skipped: false }) } });
  try {
    assert.equal(await screen(p), 'start');
    assert.equal(await p.evaluate(() => document.querySelectorAll('main .float.live h2')[1].textContent), 'Use Tally stats');
    await useCard(p);
    assert.equal(await screen(p), 'empty');
    assert.equal(await p.evaluate(() => document.querySelectorAll('dialog[open]').length), 0);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- (a) the field of research window on Tally-stats.html ---------- */

/* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old grouped-window pin is replaced, not removed. */
const DOMAINS = ['Life Sciences', 'Physical Sciences and Engineering', 'Social Sciences and Humanities'];
const PLANTS = ['LS', 'LS9', 'plants'];   // domain, panel, study of the field tree (docs/jobs/chooser-network/TICKS.md, Placements)
const tickIn = async (p, scope, path) => { for (const id of path.slice(0, -1)) { const e = p.locator(scope + ' [data-id="' + id + '"]'); if ((await e.getAttribute('aria-expanded')) === 'false') await e.locator('> .frow .nm').click(); } await p.click(scope + ' [data-id="' + path[path.length - 1] + '"] > .frow .bx'); };
const choose = (p, path) => tickIn(p, 'dialog.fwin', path);
const clear = async p => { while (await p.locator('dialog.fwin .fchip').count()) await p.locator('dialog.fwin .fchip').first().click(); };   // the window keeps the ticks made before: a new field replaces them
const stored = p => p.evaluate(() => JSON.parse(localStorage.getItem('tally.field')));

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window is no longer opened (Daniel: "that needs to go out") */
test('(a) Tally-stats.html: Skip, or closing the window with Escape, goes on to the sheet with no field and the window does not come again; the keyboard opens it too; the other card never asks', async () => {
  for (const how of ['skip', 'escape']) {
    const { b, p, errors } = await open({ stats: true });
    try {
      await p.focus('main .float.live >> nth=1'); await p.keyboard.press('Enter');
      assert.equal((await win(p)).h, 'Which field of research do you work in?', how);
      if (how === 'skip') await p.click('dialog.fwin [data-act=skip]'); else await p.keyboard.press('Escape');
/* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old grouped-window pin is replaced, not removed. */
      assert.deepEqual([await win(p), await screen(p), await stored(p)], [null, 'empty', { v: 2, fields: [], skipped: true }], how);
      assert.equal(await p.evaluate(() => document.querySelectorAll('dialog').length), 0, how);
      await p.reload(); await useCard(p);
      assert.deepEqual([await win(p), await screen(p)], [null, 'empty'], how);
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  }
  const { b, p, errors } = await open({ stats: true });
  try {
    await p.click('main .float.live >> nth=0');
    assert.deepEqual([await win(p), await screen(p), await stored(p)], [null, 'empty', null], '"Analyse data I have collected" does not ask');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- (b) the field in the Labels bar is a quiet button that opens the window again ---------- */

const fieldBtn = p => p.evaluate(() => { const e = document.querySelector('#data .glbar [data-act=field]'), cs = e ? getComputedStyle(e) : null, bar = document.querySelector('#data .glbar');
  return e ? { tag: e.tagName, text: e.textContent, quiet: e.classList.contains('quiet') && !e.classList.contains('primary') && cs.backgroundColor !== 'rgb(47, 95, 138)', size: parseFloat(cs.fontSize) >= 13, fits: e.scrollWidth <= e.clientWidth + 1, once: (bar.textContent.match(/Field:/g) || []).length, focus: document.activeElement === e } : null; });
const run = p => p.evaluate(() => { const T = window.TrialPlayer, st = T.state(), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), id = window.TallyProjects.currentId();
  return { pack: st.pack, at: st.at, answers: JSON.stringify(st.answers || {}), saved: (JSON.parse(localStorage.getItem('tally.questions.v1.p.' + id) || '{}').pack) || null, h: [...document.querySelectorAll('#rpanel h1')].filter(vis).map(e => e.textContent).join(' | '), labels: JSON.stringify(window.TallyApp.table().meta.labels || null) }; });
const openField = p => p.click('#data .glbar [data-act=field]');
const rowsOf = p => p.evaluate(() => [...document.querySelectorAll('#data .glab .lrow[data-k]')].map(r => r.dataset.k));

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window and the Field chip are gone (Daniel, 8 Dec 2026: "that needs to go out") */

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window and the Field chip are gone (Daniel, 8 Dec 2026: "that needs to go out") */

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window and the Field chip are gone (Daniel, 8 Dec 2026: "that needs to go out") */

const boxes = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#data .glab [data-tick]')].map(e => [e.dataset.tick, e.checked])));
const savedTicks = (p, name) => p.evaluate(n => { const pr = window.TallyProjects.load().projects.find(x => x.name === n); return pr && pr.sheet && pr.sheet.meta ? pr.sheet.meta.ticks || null : null; }, name);
const again = async (p, name) => { await p.reload(); await p.evaluate(n => { const pr = window.TallyProjects.load().projects.find(x => x.name === n); window.TallyShell.openProject(pr.id, 'data'); }, name); await p.waitForSelector('#rpanel', { state: 'attached' }); await p.evaluate(() => { window.TallyLabels.start(0); window.Grid.render(true); }); };
const tickBox = (p, k) => p.click(`#data .glab [data-tick="${k}"]`);
const FIRST = { holds: false, one: true, started: true, kept: true, by: false };   /* no Notes row (header audit, 8 Dec 2026): the box of Measured by stands in for it below */
test('(c) a Copy box ticked or unticked is kept with the project: after the page is loaded anew the boxes are as the user left them, and Copy to all uses them; another project has the ticks of the design', async () => {
  const { b, p, errors } = await open();
  try {
    assert.deepEqual(await boxes(p), FIRST);
    assert.equal(await savedTicks(p, 'Mouse diets'), null, 'nothing is kept until a box is changed');
    await tickBox(p, 'kept'); await tickBox(p, 'by');
    const want = Object.assign({}, FIRST, { kept: false, by: true });
    assert.deepEqual(await boxes(p), want);
    await p.waitForTimeout(700);                                   /* the project is saved a short pause after a change */
    await again(p, 'Mouse diets');
    assert.deepEqual(await boxes(p), want);
    const kept = await savedTicks(p, 'Mouse diets');
    assert.deepEqual([kept.kept, kept.by, kept.one, kept.dmeasured], [false, true, true, false]);
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 2'); await p.fill('#data .glab .lc.open [data-k="by"]', 'AB'); await p.keyboard.press('Tab'); await p.waitForTimeout(60);
    await p.click('#data .lall [data-act=all]');   // 5 Dec 2026: beside the ticks (Daniel: "move the Copy / Copy selected buttons right beside the toggle ticks") await p.waitForTimeout(60);
    assert.deepEqual(await p.evaluate(() => ['kept', 'by'].map(k => window.TallySheet.label(window.TallyApp.table(), 1, k).text)), ['', 'AB']);
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('Other study', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), TRB);
    assert.deepEqual(await boxes(p), FIRST);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('(c) the box above the gutter ticks every row and that is kept too; Undo of an answer does not take a tick back', async () => {
  const { b, p, errors } = await open();
  try {
    await tickBox(p, 'by');
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 2'); await p.keyboard.press('Tab'); await p.waitForTimeout(60);
    await p.evaluate(() => window.Grid.undo()); await p.waitForTimeout(60);
    assert.deepEqual([await p.evaluate(() => window.TallySheet.labelValue(window.TallyApp.table(), 0, 'kept')), (await boxes(p)).by], ['', true]);
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 3'); await p.keyboard.press('Tab'); await p.waitForTimeout(700);
    await again(p, 'Mouse diets');
    assert.deepEqual([(await boxes(p)).by, await p.evaluate(() => window.TallySheet.labelValue(window.TallyApp.table(), 0, 'kept'))], [true, 'Room 3']);
    await p.click('#data #lb-all'); await p.waitForTimeout(700);
    /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt): six rows, not eight */
    assert.deepEqual(Object.values(await boxes(p)), new Array(5).fill(true));
    await again(p, 'Mouse diets');
    assert.deepEqual(Object.values(await boxes(p)), new Array(5).fill(true));
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('(c) ticks in a stored project that are not true or false, or not fields, are dropped on opening: the boxes are the design\'s and nothing runs', async () => {
  const { b, p, errors } = await open();
  try {
    await tickBox(p, 'kept'); await p.waitForTimeout(700);
    await p.evaluate(() => { const k = Object.keys(localStorage).find(x => { try { const o = JSON.parse(localStorage.getItem(x)); return o && Array.isArray(o.projects); } catch { return false; } });
      const s = JSON.parse(localStorage.getItem(k)), pr0 = s.projects.find(x => x.name === 'Mouse diets'), pr = s.v === 2 ? pr0.experiments[0] : pr0; pr.sheet.meta.ticks = { kept: '<img src=x onerror="window.__hit=1">', notes: 1, junk: true, by: true }; localStorage.setItem(k, JSON.stringify(s)); });
    await again(p, 'Mouse diets');
    assert.deepEqual(await boxes(p), Object.assign({}, FIRST, { by: true }));
    assert.deepEqual(await p.evaluate(() => [JSON.stringify(window.TallyApp.table().meta.ticks), window.__hit || 0]), ['{"by":true}', 0]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---------- (d) while the panel asks for columns, a click in a closed column's label cells answers the panel ---------- */

const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const rowNo = (p, r, opt) => p.click(`#data .grow[aria-rowindex="${r + 2}"] .gn`, opt || {});
const labelsOf = p => p.evaluate(() => JSON.stringify(window.TallyApp.table().meta.labels));
/* the engine's own questions, answered until a question about the columns is on view (tests/right-panel-walk.test.mjs) */
async function engineThrough(p, pick) {
  for (let i = 0; i < 40; i++) {
    const s = await p.evaluate(() => { const T = window.TrialPlayer, main = document.querySelector('#rpanel #main'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight));
      return { id: T.flow()[T.state().at], inPanel: vis(main), view: ['data', 'analyse'].find(v => !document.getElementById(v).hidden), opts: main ? [...main.querySelectorAll('.ans')].map(e => e.dataset.opt) : [], text: !!(main && main.querySelector('#t-in')), num: !!(main && main.querySelector('#n-in')), pill: !!(main && main.querySelector('.pill')) }; });
    if (!s.inPanel || s.view !== 'data' || await card(p)) break;
    if (s.text) await p.fill('#rpanel #main #t-in', pick[s.id] || 'Diet');
    else if (s.num) { await p.fill('#rpanel #main #n-in', '5'); if (s.pill) await p.click('#rpanel #main .pill'); }
    else await p.click(`#rpanel #main .ans[data-opt="${pick[s.id] || s.opts[0]}"]`);
    await p.click('#rpanel #main [data-act=next]'); await p.waitForTimeout(30);
  }
}
async function runQs(p) { const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' /* one person: "Did one person take all the measurements ...?" (Daniel, 28 Nov) */ }; for (let i = 0; i < 8; i++) { const c = await card(p); if (!c || !say[c.id]) return; await pickAns(p, say[c.id]); } }
const through = p => p.evaluate(async chosen => { const t = window.TallyApp.table(), A = await window.TallyEngine.ready;
  const run = window.TallyHandover.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells })), labels: JSON.parse(JSON.stringify(t.meta.labels)), chosen, options: {}, engine: A });
  return { level: run.ok ? run.unit.level : null, units: run.ok ? run.unit.n : null, rows: run.ok ? run.unit.rows : null, n: run.ok ? (await A[run.id](run.input, run.options)).units.n : null }; }, { id: 'welch', factors: 'one', summary: 'mean' });

test('(d) the measurement question: a click, and Ctrl and click, in a closed column\'s label cells picks the same columns as the same clicks on the titles; the column is not opened and the panel does not fold', async () => {
  const seq = [[2, false], [3, true], [4, true], [3, true], [1, true], [1, true]], got = {};
  for (const how of ['title', 'cell']) {
    const { b, p, errors } = await open();
    try {
      await field(p, 'mice');
      assert.equal((await card(p)).id, 'C1', how);
      const steps = [];
      for (const [c, mod] of seq) { if (how === 'title') await head(p, c, mod); else await under(p, c, mod); await p.waitForTimeout(40); steps.push(await roles(p)); }
      got[how] = { steps, labels: await labelsOf(p), card: await card(p), lab: await lab(p), folded: await folded(p), panel: await p.evaluate(() => !!document.getElementById('rpanel').offsetWidth) };
      assert.deepEqual([got[how].lab.open, got[how].lab.picked, got[how].folded, got[how].panel], [0, [], false, true], how);
      assert.deepEqual(errors, [], how);
    } finally { await b.close(); }
  }
  assert.deepEqual(got.title.steps[got.title.steps.length - 1], ['none', 'none', 'measure', 'none', 'measure']);
  assert.deepEqual(got.cell, got.title);
});

test('(d) every row of the label cells does it, the open column\'s cells never do, and once the panel asks no more for columns a click under a column opens it again', async () => {
  const { b, p, errors } = await open();
  try {
    await field(p, 'mice');
    await under(p, 3, false, 'holds'); await under(p, 4, true, 'species');   /* species, not notes: the Notes row is gone (header audit, 8 Dec 2026) */ await p.waitForTimeout(40);
    assert.deepEqual(await roles(p), ['none', 'none', 'none', 'measure', 'measure']);
    await p.click('#data .glab .lrow[data-k="by"] .lc.open', { position: { x: 3, y: 3 } }); await p.waitForTimeout(40);
    assert.deepEqual([await roles(p), (await lab(p)).open], [['none', 'none', 'none', 'measure', 'measure'], 0], 'the open column');
    await p.evaluate(() => window.TallyLabels.unfold()); await p.waitForTimeout(60);   /* a click in the open column is work on the labels: the panel had folded */
    await press(p, 'Done'); await p.waitForTimeout(60);
    assert.deepEqual([(await card(p)).id, await p.evaluate(() => window.TallyPanel.asksColumns())], ['C2', false], 'the next question does not ask for columns');
    await under(p, 1); await p.waitForTimeout(60);
    assert.deepEqual([(await lab(p)).open, await roles(p)], [1, ['none', 'none', 'none', 'measure', 'measure']]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('(d) while the panel is folded away it asks nothing: a click under a column opens that column', async () => {
  const { b, p, errors } = await open();
  try {
    await field(p, 'mice');
    await p.fill('#data .glab .lc.open [data-k="kept"]', 'Room 2'); await p.keyboard.press('Tab'); await p.waitForTimeout(80);
    assert.equal(await folded(p), true);
    await under(p, 2); await p.waitForTimeout(40);
    assert.deepEqual([(await lab(p)).open, await roles(p)], [2, ['none', 'none', 'none', 'none', 'none']]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('(d) larvae in cages: the measurement and the ID column pointed at in the label cells give the same labels as on the titles, and the hand-over counts 8 cages from 40 larvae either way', async () => {
  const got = {};
  for (const how of ['title', 'cell']) {
    const { b, p, errors } = await open({ name: 'Silkworm diets', paste: LARVAE });
    try {
      await p.evaluate(() => { window.TallyLabels.pick(1, false); });   /* column B open, so the ID column (A) is a closed one */
      const point = c => (how === 'title' ? head(p, c) : under(p, c));
      await field(p, 'silkworms');
      assert.equal((await card(p)).id, 'C1', how);
      await point(3); await press(p, 'Done');
      await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Diet' }); await runQs(p);
      assert.equal((await card(p)).id, 'C4', how);
      await point(0);
      /* changed 8 Dec 2026 (Daniel, TASK 1: "pre-fill and skip what the sheet clearly gives"): the sheet's own Cage column is the holder
         column at once; "Select all the larvae that shared a rearing box" is not asked */
      assert.equal((await card(p)).id, 'C14', how);
      await pickAns(p, 'No');
      assert.equal((await card(p)).h, '40 larvae in 8 rearing boxes. 4 rearing boxes got Diet Leaf and 4 rearing boxes got Diet Pellet. Is this correct?', how);
      got[how] = { roles: await roles(p), labels: await labelsOf(p), run: await through(p), open: (await lab(p)).open };
      assert.deepEqual(got[how].roles.slice(0, 4), ['id', 'given', 'holder', 'measure'], how);
      assert.deepEqual(got[how].run, { level: 'holder', units: 8, rows: 40, n: 8 }, how + ': 8 rearing boxes, never 40 larvae');
      assert.equal(got[how].open, 1, how + ': no column was opened by pointing');
      assert.deepEqual(errors, [], how);
    } finally { await b.close(); }
  }
  assert.deepEqual(got.cell, got.title);
});

/* ---------- the walk, start to finish, in both pages (TRL_SHOTS=<folder> saves its pictures) ---------- */

/* removed 8 Dec 2026 (job stats-first-ui): the field of research window and the Field chip are gone (Daniel, 8 Dec 2026: "that needs to go out") */
