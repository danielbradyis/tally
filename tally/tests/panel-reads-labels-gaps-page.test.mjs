// Job panel-reads-labels-gaps (28 Nov 2026) in the built page (Tally.html) in Chromium at 1440 x 900, start to finish.
// (1) Larvae in cages, two rooms a diet, the room's own condition was what was given (C29 Yes): the read-back counts
//     and names the rooms, and the Result page analyses the 4 rooms.
// (2) A sheet of rows, two people, each measuring one diet only: one more Yes / No, and the Result page says it.
// Run from tally/: node build.mjs && node --test tests/panel-reads-labels-gaps-page.test.mjs
// PRLG_SHOTS=<folder>: the pictures are saved there (docs/jobs/panel-reads-labels-gaps/).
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
const SHOTS = process.env.PRLG_SHOTS || null;
/* 40 larvae, 5 to a cage, 4 cages to a diet (invented); `room`: with a Room column, two rooms a diet; `who`: with a "Measured by" column */
const larvae = ({ room = false, who = null } = {}) => { const rows = [['Larva', 'Diet', ...(room ? ['Room'] : []), 'Cage', 'Mass (mg)', ...(who ? ['Measured by'] : [])].join('\t')];
  ['Leaf', 'Pellet'].forEach((diet, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${diet[0]}${c + 1}-${i + 1}`, diet, ...(room ? ['R' + (1 + k * 2 + (c % 2))] : []), `${diet[0]}${c + 1}`, 100 + 12 * k + 3 * c - 2 * k * c + ((i * 7 + c * 3 + k) % 5) * 0.5, ...(who ? [who(k, c)] : [])].join('\t')); });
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
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), tip = document.querySelector('#rpanel .rp-tip');
  return { on: vis(c), id: c.dataset.card, part: c.dataset.part, lines: [...c.querySelectorAll('h1 .rp-line')].map(e => e.textContent),
    answers: [...c.querySelectorAll('.ans')].filter(vis).map(e => e.textContent), buttons: [...c.querySelectorAll('.btn')].filter(vis).map(e => [e.textContent, e.disabled]), tip: vis(tip) ? tip.textContent : '' }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`); await c4Next(p, was); };
/* changed 6 Dec 2026 on Daniel's words (design/raw/2026-12-06-daniel-build-v4-cell-bold-italic-underline-strike-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "build v4"): once the read-back is right, the panel asks whether the figure's labels are right (C18); where a test answered the read-back Yes, the labels are taken as they come ("Looks right") */
const pickAns = async (p, text) => { const was = await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return q && (q.offsetWidth || q.offsetHeight) ? q.dataset.card : null; }); await p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
  if (was === 'C17' && text === 'Yes' && await p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C18'; })) await p.click('#rpanel .rp-cq .btn >> text="Looks right"'); };
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
const labels = p => p.evaluate(() => JSON.parse(JSON.stringify(window.TallyApp.table().meta.labels)));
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
/* DESIGN-SYSTEM.md checks 1, 2, 5 on the card: nothing cut or wider than the panel, Lexend, no small writing, one size, no grey line */
/* the card's Back / Next row at the panel's button size is left out (changed 5 Dec 2026 on Daniel's words: "Fix the oversized text in the right-panel menu"; checked in right-panel-fix-page) */
const cardChecks = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), r = document.getElementById('rpanel').getBoundingClientRect(), vis = e => !!(e.offsetWidth || e.offsetHeight), els = [...c.querySelectorAll('h1, .ans, .btn')].filter(vis), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), h = getComputedStyle(c.querySelector('h1')).color;
  return { cut: els.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > r.right + .5).map(e => e.textContent), small: els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 13).length, font: /Segoe UI|system-ui|sans-serif/.test(getComputedStyle(c.querySelector('h1')).fontFamily)   /* the suite's UI font since 8 Dec 2026 (was Lexend) */, scroll: document.documentElement.scrollWidth > innerWidth,
    sizes: new Set([...c.querySelectorAll('*')].filter(e => vis(e) && !e.closest('.row') && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).map(e => Math.round(parseFloat(getComputedStyle(e).fontSize) / rem * 100))).size,
    grey: [...c.querySelectorAll('h1 .rp-line')].filter(e => vis(e) && getComputedStyle(e).color !== h).length }; });
const CLEAN = { cut: [], small: 0, font: true, scroll: false, sizes: 1, grey: 0 };
/* the picture of the sheet and the panel: the left project list folded away, cropped to the first rows and the card */
async function shotPanel(p, name) {
  if (!SHOTS) return;
  await p.evaluate(() => { window.TallyPanel.setRail(false, false); return document.fonts.ready; }); await p.waitForTimeout(120);
  const clip = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), w = box(document.querySelector('#data .gwrap')), r = box(document.getElementById('rpanel')), foot = box(document.querySelector('#rpanel .rp-cq .row') || document.querySelector('#rpanel .rp-cq .answers')), rows = [...document.querySelectorAll('#data .grow')].filter(g => !g.classList.contains('ghost')).map(g => box(g).bottom);
    const top = Math.min(w.top, r.top), bottom = Math.max(foot.bottom + 10, Math.max(...rows.slice(0, 12)) + 1); return { x: Math.floor(w.left), y: Math.floor(top), width: Math.ceil(r.right - w.left), height: Math.ceil(bottom - top) }; });
  assert.ok(clip.width >= 1200, 'the picture is at least 1200 px wide: ' + clip.width);
  await p.screenshot({ path: path.join(SHOTS, name), clip });
  await p.evaluate(() => window.TallyPanel.setRail(true, false)); await p.waitForTimeout(80);
}
/* the Result page where nothing can be tested (J6 point 6): -> what it shows */
async function described(p) {
  await p.evaluate(() => window.TallyApp.show('result'));
  await p.waitForSelector('#result .tied');
  return p.evaluate(() => { const h = document.getElementById('result'), q = s => h.querySelector(s); return { h1: q('h1').textContent, why: q('.why').textContent, prelim: !!q('.prelim'), rows: [...h.querySelectorAll('table.desc tbody tr')].map(r => [r.children[0].textContent, r.children[1].textContent]), tests: h.querySelectorAll('.trow').length }; });
}
/* run the planned test on the Result page; -> what it shows */
async function result(p, name) {
  await p.evaluate(() => window.TallyApp.show('result'));
  await p.click('#result .trow'); await p.click('#result .btn.primary, #result button.primary');
  await p.waitForFunction(() => { const pr = window.TallyProjects.project(); return !!(pr && pr.result); }, null, { timeout: 20000 });
  await p.waitForSelector('#result .rcols');
  const res = await p.evaluate(() => { const R = window.TallyProjects.project().result, w = [...document.querySelectorAll('#result .warnline[data-warn]')];
    return { head: document.querySelector('#result .rtab thead th:nth-child(2)').textContent, legend: (document.querySelector('#result figcaption, #result .rcols .cap, #result .rcols p:last-of-type') || {}).textContent || document.querySelector('#result .rcols').innerText, unit: [R.handover.unit.level, R.handover.unit.n], n: R.primary.result.groups.map(g => g.n), lines: w.map(e => e.textContent), kids: w.map(e => e.children.length), small: w.filter(e => parseFloat(getComputedStyle(e).fontSize) < 13).length, cut: w.filter(e => e.scrollWidth > e.clientWidth + 1).length,
      styles: new Set([...document.querySelectorAll('#result .warnline')].map(e => getComputedStyle(e).fontSize + getComputedStyle(e).color)).size }; });
  if (SHOTS && name) {
    await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(150);
    await p.evaluate(() => document.fonts.ready);
    const clip = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), pg = box(document.querySelector('#result .pg')), kids = [...document.querySelectorAll('#result .pg > *')].map(box).filter(b => b.width); return { x: Math.floor(Math.min(...kids.map(b => b.left))) - 12, y: Math.max(0, Math.floor(pg.top) - 8), width: Math.ceil(Math.max(...kids.map(b => b.right)) - Math.min(...kids.map(b => b.left))) + 24, height: Math.ceil(Math.min(innerHeight, Math.max(...kids.map(b => b.bottom))) - Math.max(0, pg.top)) + 8 }; });
    assert.ok(clip.width >= 1200, 'the picture is at least 1200 px wide: ' + clip.width);
    await p.screenshot({ path: path.join(SHOTS, name), clip });
    await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(120);
  }
  return res;
}

test('gap 1, start to finish: larvae in cages, two rooms a diet, "Yes" the diet needed a room of its own: the read-back names the rooms ("2 rooms got Diet Leaf ..."), and the Result page analyses 4 rooms, never 8 rearing boxes or 40 larvae', async () => {
  const { b, p, errors } = await open(larvae({ room: true }), 'silkworms');
  try {
    await head(p, 4); await press(p, 'Done');
    await engineThrough(p, ENGINE);
    let c = await col(p); assert.equal(c.id, 'C20'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C21'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C26'); await pickAns(p, 'A column says which room'); await head(p, 2);
    c = await col(p); assert.equal(c.id, 'C27'); await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.id, 'C28'); await pickAns(p, 'Yes');   /* one person: Daniel's words of 28 Nov, docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt item 1; tests/c30-people.test.mjs P1 */
    c = await col(p); assert.equal(c.id, 'C4', 'one person: who measured each group is not asked'); await head(p, 0);
    /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1: "pre-fill and skip what the sheet clearly gives") */
    c = await col(p); assert.equal(c.id, 'C29'); await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.id, 'C14'); await pickAns(p, 'No');
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers], ['C17', ['40 larvae in 8 rearing boxes.', '2 rooms got Diet Leaf and 2 rooms got Diet Pellet.', 'Is this correct?'], ['Yes', 'No, change it']]);
    assert.deepEqual(await cardChecks(p), CLEAN);
    const run = await handed(p);
    assert.deepEqual([run.ok, run.level, run.n], [true, 'bigger', 4], JSON.stringify(run));
    assert.deepEqual(await p.evaluate(() => { const rb = window.TallyPanel.columns.readback(window.TallyApp.table()); return [rb.k, rb.level, rb.holders, rb.groups.map(g => g.count)]; }), [4, 'bigger', 8, [2, 2]], 'the number said back is the number analysed');
    await shotPanel(p, 'readback-rooms.png');
    await pickAns(p, 'Yes');
    const res = await result(p, 'result-rooms-counted.png');
    assert.deepEqual([res.unit, res.n], [['bigger', 4], [2, 2]]);
    /* a fault found by this walk's picture and fixed (result.js): the page counted the 2 rooms a diet and called them "Animals", "one animal" */
    assert.equal(res.head, 'Room', 'the count is headed with what was counted');
    const text = await p.evaluate(() => document.querySelector('#result .rcols').innerText);
    assert.match(text, /Each dot is one room, the mean of its /); assert.doesNotMatch(text, /Each dot is one animal|n = 2 animals/);
    /* "No" to the room question instead: the cages are counted again, in the read-back and the hand-over alike */
    await p.evaluate(() => window.TallyApp.show('data'));
    for (let i = 0; i < 6 && (await col(p)).id !== 'C29'; i++) await press(p, 'Back');
    await pickAns(p, 'No');
    for (let i = 0; i < 4 && (await col(p)).id !== 'C17'; i++) { c = await col(p); if (c.id === 'C14') await pickAns(p, 'No'); else await press(p, 'Next'); }
    c = await col(p);
    assert.deepEqual([c.id, c.lines.slice(0, 2)], ['C17', ['40 larvae in 8 rearing boxes.', '4 rearing boxes got Diet Leaf and 4 rearing boxes got Diet Pellet.']]);
    const run2 = await handed(p);
    assert.deepEqual([run2.level, run2.n], ['holder', 8]);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('gap 2, start to finish: a sheet of rows, "No" not one person measured, their initials typed, "Yes" each person measured one group only: one question in one text size, and the Result page says it in one plain line with the result; 8 rearing boxes are counted', async () => {
  const { b, p, errors } = await open(larvae(), 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, ENGINE);
    let c = await col(p); assert.equal(c.id, 'C20'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C21'); await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.id, 'C22'); await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.id, 'C23'); await pickAns(p, 'Yes');
    c = await col(p); assert.equal(c.id, 'C24'); await pickAns(p, 'Yes, a random design');
    /* who measured: Daniel's words of 28 Nov, docs/design/raw/2026-11-28-daniel-answers-q159-to-q162-...txt item 1; tests/c30-people.test.mjs P1 */
    c = await col(p); assert.equal(c.id, 'C28'); await pickAns(p, 'No');
    c = await col(p); assert.deepEqual([c.id, c.part, c.lines], ['C28', 'who', ['Who took the measurements?', 'List all their initials, for example AB, CD.']]);
    await p.fill('#rpanel .rp-cq #rp-who', 'AB, CD');
    await press(p, 'Next');
    c = await col(p);
    assert.deepEqual([c.id, c.lines, c.answers, c.tip], ['C30', ['Tally asks because if each person measured one group only, the person and the group cannot be told apart.', 'Did each person measure the mass of the larvae in one group only, or in several?'], ['Each person measured one group only', 'Some people measured one group only, others several', 'Each person measured several groups'], '']);
    assert.deepEqual(await cardChecks(p), CLEAN);
    await shotPanel(p, 'who-measured-each-group.png');
    await pickAns(p, 'Each person measured one group only');
    c = await col(p); assert.equal(c.id, 'C4', 'then the questions go on as before (silkworms are always kept together: sharing is not asked)');
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'several', whoPerGroup: true });
    /* Back shows the answer given */
    await press(p, 'Back'); c = await col(p); assert.equal(c.id, 'C30');
    assert.equal(await p.evaluate(() => document.querySelector('#rpanel .rp-cq .ans.on').textContent), 'Each person measured one group only');
    await pickAns(p, 'Each person measured one group only');
    c = await col(p); assert.equal(c.id, 'C4'); await head(p, 0);
    /* C12 not asked: the sheet's own Cage column is read (8 Dec 2026, TASK 1: "pre-fill and skip what the sheet clearly gives") */
    c = await col(p); assert.equal(c.id, 'C14'); await pickAns(p, 'No');
    c = await col(p); assert.equal(c.id, 'C17'); await pickAns(p, 'Yes');
    const run = await handed(p);
    /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test; the Result page describes the values */
    assert.deepEqual([run.ok, run.reason], [false, 'measurer_tied_to_groups'], JSON.stringify(run));
    const res = await described(p);
    assert.deepEqual(res, { h1: 'Your data, described', why: 'No test was run: each person measured one group only, so a difference between the groups cannot be told from who measured.', prelim: true, rows: [['Leaf', '4'], ['Pellet', '4']], tests: 0 }, 'the cages counted in the description');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('gap 2: a "Measured by" column on the sheet, each person on one diet only: neither question about who measured is asked, and the Result page still says it; names typed as markup are shown as text', async () => {
  const { b, p, errors } = await open(larvae({ who: k => (k ? '<img src=x onerror="window.__hit=1">' : 'Aoife') }), 'silkworms');
  try {
    await head(p, 3); await press(p, 'Done');
    await engineThrough(p, ENGINE);
    const seen = [];
    const walk = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C14: 'No' };
    for (let i = 0; i < 14; i++) {
      const c = await col(p); seen.push(c.id);
      if (c.id === 'C17') break;
      if (c.id === 'C4') await head(p, 0); else if (c.id === 'C12') { await pickAns(p, c.answers[0]); await head(p, 2); } else await pickAns(p, walk[c.id]);
    }
    assert.deepEqual(seen, ['C20', 'C21', 'C22', 'C23', 'C24', 'C4', 'C14', 'C17'], 'C28 and C30 are not asked; C12 neither: the Cage column is read (8 Dec 2026)');
    assert.deepEqual((await labels(p)).sheet.conduct, { start: 'one', rooms: 'one', unit: 'one', shelf: 'one', placed: 'random', measurers: 'several', whoPerGroup: true });
    assert.equal((await labels(p)).cols[4].role, 'none', 'the column of who measured is not taken for anything else');
    await pickAns(p, 'Yes');
    const res = await described(p);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): every level one group is refused, no test; the Result page describes the values */
    assert.deepEqual([res.why, res.rows, res.tests], ['No test was run: each person measured one group only, so a difference between the groups cannot be told from who measured.', [['Leaf', '4'], ['Pellet', '4']], 0]);
    assert.equal(await p.evaluate(() => window.__hit || document.querySelectorAll('#rpanel img, #result img').length), 0, 'the text is shown as text, never run');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
