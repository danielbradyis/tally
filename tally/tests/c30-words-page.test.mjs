// Job c30-words (2 Dec 2026): question C30 in the built page at 1366 x 768, as three different fields would see it
// (mice and weight, plants and height, patients and blood pressure): why Tally asks, then the question with the user's
// own measure and subjects, then answers that say who measured which group. Words: Daniel, 30 Nov 2026
// (docs/design/raw/2026-11-30-daniel-answers-to-the-ten-approval-questions-less-confident-close-out-session_01UZiJVBUtkJCZjrFA8umiz5.txt line 7) and 2 Dec 2026
// (docs/design/raw/2026-12-02-daniel-c30-use-earlier-answers-ask-field-word-why-diff-panel-not-built-check-up-to-date-session_01UZiJVAZ31SkDs1S9pcysqa.txt).
// Run from tally/: node build.mjs && node --test tests/c30-words-page.test.mjs ; C30W_SHOTS=<folder> saves the pictures.
// MIT License, Copyright (c) 2026 Daniel Brady.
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
const SHOTS = process.env.C30W_SHOTS || null;
async function open(text, pack) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(8000); const errors = []; p.on('pageerror', e => errors.push(String(e)));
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
const head = (p, c) => p.click(`#data .gh[data-c="${c}"] .n`);
const pickAns = (p, text) => p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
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
const ENGINE = { g_data: 'collected', o_differs: 'yes' };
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

const WHY = 'Tally asks because if each person measured one group only, the person and the group cannot be told apart.';
const ANSWERS = ['Each person measured one group only', 'Some people measured one group only, others several', 'Each person measured several groups'];
/* 40 invented subjects, 5 to a holder, 4 holders to a group: [pack, id title, group title, holder title, measure title, group names, id prefix, expected measure and subjects in the question] */
const FIELDS = [
  ['mice', 'Mouse', 'Feed', 'Cage', 'Weight (g)', ['Chow', 'High fat'], 'M', 'weight', 'mice'],
  ['plants', 'Plant', 'Treatment', 'Pot', 'Height (cm)', ['Water', 'Fertiliser'], 'P', 'height', 'plants'],
  ['sports', 'Athlete', 'Programme', 'Squad', 'Blood pressure (mmHg)', ['Control', 'Training'], 'A', 'blood pressure', 'players'],
];
const sheetOf = f => { const rows = [[f[1], f[2], f[3], f[4]].join('\t')];
  f[5].forEach((g, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) rows.push([`${f[6]}${g[0]}${c + 1}-${i + 1}`, g, `${g[0]}${c + 1}`, 100 + 12 * k + 3 * c + i].join('\t')); });
  return rows.join('\n'); };
const rec = {};   /* the wording of each field, written to LOG.md by hand */
for (const f of FIELDS) {
  test(`C30 for ${f[0]}: why, then the question in the user's own words, then three answers that say who measured which group`, async () => {
    const { b, p, errors } = await open(sheetOf(f), f[0]);
    try {
      await head(p, 3); await press(p, 'Done');
      await engineThrough(p, ENGINE);
      for (let i = 0; i < 12; i++) {
        const c = await col(p);
        if (c.id === 'C30') break;
        if (c.id === 'C28' && c.part === 'who') { await p.fill('#rpanel .rp-cq #rp-who', 'AB, CD'); await press(p, 'Next'); continue; }
        if (c.id === 'C28') { await pickAns(p, 'No'); continue; }
        if (c.id === 'C24') { await pickAns(p, 'Yes, a random design'); continue; }
        if (['C20'].includes(c.id)) { await pickAns(p, 'No'); continue; }
        if (['C21', 'C22', 'C23'].includes(c.id)) { await pickAns(p, 'Yes'); continue; }
        if (c.id === 'C14') { await pickAns(p, 'No'); continue; }
        if (c.id === 'C4') { await head(p, 0); continue; }
        throw new Error('unexpected question ' + c.id);
      }
      const c = await col(p);
      assert.equal(c.id, 'C30');
      assert.deepEqual(c.lines, [WHY, `Did each person measure the ${f[7]} of the ${f[8]} in one group only, or in several?`]);
      assert.deepEqual(c.answers, ANSWERS);
      assert.equal(await p.evaluate(() => document.querySelectorAll('#rpanel .rp-cq .ans.on').length), 0, 'nothing is chosen in advance');
      assert.deepEqual(await cardChecks(p), CLEAN);
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `c30-${f[0]}.png`) });
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  });
}
