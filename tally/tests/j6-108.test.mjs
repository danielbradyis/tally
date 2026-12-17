// J6 point 108 (Daniel's trial, 3 Dec 2026): "18 cells have no value ... Reason: subject died. Leave them. I couldn't
// enter the reason and click next, so I said leave them." The reason box took his words, but Next waited for him to
// tick each of the listed cells first, and nothing said so. Now a reason typed with no cell ticked is the reason for
// every cell listed, and the button says so ("Give all 3 this reason", after an independent check); ticking cells
// still gives a reason to those only, with Next.
// Fixture: the plant sheet of right-panel-fix-page.test.mjs with three empty cells (the walk to the question is the same).
// Run from tally/: node build.mjs && node --test tests/j6-108.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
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
const EMPTY = [6, 8, 10];
const PLANTS = ['Plant\tFeed\tHeight 3 Mar (cm)\tHeight 17 Mar (cm)', ...Array.from({ length: 12 }, (_, i) => [`P${i + 1}`, i < 6 ? 'A' : 'B', 10 + i, EMPTY.includes(i) ? '' : 14 + i].join('\t'))].join('\n');
const SHOTS = process.env.J6_SHOTS || null;

async function open() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; window.TALLY_GUIDE_DEFAULT = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(() => { const pr = window.TallyProjects.addProject('Plant growth', null); window.TallyShell.openProject(pr.id, 'data'); });
  await p.waitForSelector('#rpanel', { state: 'attached' });
  await p.evaluate(t => (window.Grid.paste(t), window.document.querySelector('#rpanel [data-act="confirm"]')?.click()), PLANTS);
  await pickField(p, 'plants', '#rpanel #qf-pack'); await p.click('#rpanel #qf-pack .btn.primary');
  return { b, p, errors };
}
const col = p => p.evaluate(() => { const c = document.querySelector('#rpanel .rp-cq'), vis = e => !!(e && (e.offsetWidth || e.offsetHeight));
  return { on: vis(c), id: c.dataset.card, h: vis(c) && c.querySelector('h1') ? c.querySelector('h1').textContent : null,
    answers: [...c.querySelectorAll('.ans')].filter(vis).map(e => e.textContent), buttons: [...c.querySelectorAll('.btn')].filter(vis).map(e => [e.textContent, e.disabled]) }; });
/* the ID question (C4) no longer moves on by a click alone: the column clicked is highlighted, then Next (changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt: "Preview 2 is good to go"; the preview: docs/jobs/blank-cells-2026-12-05/preview-v2.html) */
const onC4 = p => p.evaluate(() => { const q = document.querySelector('#rpanel .rp-cq'); return !!q && (q.offsetWidth > 0 || q.offsetHeight > 0) && q.dataset.card === 'C4'; });
const c4Next = async (p, was) => { if (was && await onC4(p)) await p.click('#rpanel .rp-cq .btn[data-act="Next"]'); };
const head = async (p, c, mod) => { const was = await onC4(p); await p.click(`#data .gh[data-c="${c}"] .n`, mod ? { modifiers: ['Control'] } : {}); await c4Next(p, was); };
const pickAns = (p, text) => p.click(`#rpanel .rp-cq .ans >> text="${text}"`);
const press = (p, text) => p.click(`#rpanel .rp-cq .btn >> text="${text}"`);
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
async function runQs(p) { const say = { C20: 'No', C21: 'Yes', C22: 'Yes', C23: 'Yes', C24: 'Yes, a random design', C28: 'Yes' }; for (let i = 0; i < 8; i++) { const c = await col(p); if (!c.on || !say[c.id]) return; await pickAns(p, say[c.id]); } }
async function toEmptyCells(p) {
  await pickAns(p, 'All of them'); await head(p, 2); await head(p, 3, true); await press(p, 'Done');
  await pickAns(p, 'Yes');
  await engineThrough(p, { g_data: 'collected', o_differs: 'yes', o_given: 'Feed' }); await runQs(p);
  await pickAns(p, 'No');
  await head(p, 0);
  const c = await col(p); assert.equal(c.id, 'C13', JSON.stringify(c));
  return c;
}
const why = p => p.evaluate(() => { const b = (window.TallyApp.table().meta.labels.cols[3].blanks || []); return [6, 8, 10].map(r => { const x = b.find(y => y.row === r); return x ? x.text : null; }); });

/* changed 5 Dec 2026 on Daniel's words, design/raw/2026-12-05-daniel-preview-2-good-to-go-session_01UZiJVCuHyTSv8Uu18GMX1r.txt ("Preview 2 is good to go"; the design: docs/jobs/blank-cells-2026-12-05/preview-v2.html) and design/raw/2026-12-05-daniel-blank-cells-too-cluttered-row-number-id-cells-too-wide-...: "They can't leave them": the typed reason box and the ticks are gone; the table's All row gives every
   cell listed the same reason, and Next writes it (point 108 still holds: one reason for every cell, then Next) */
test('108: one reason for every empty cell: the All row, then Next; every empty cell listed gets the reason', async () => {
  const { b, p, errors } = await open();
  try {
    await toEmptyCells(p);
    assert.equal(await p.locator('#rpanel .rp-tbody .rp-cell').count(), 3);
    await p.selectOption('#rpanel .rp-all select', 'died');
    const next = (await col(p)).buttons.find(x => x[0] === 'Next');
    assert.deepEqual(next, ['Next', false], 'Next once every cell has its reason');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'j6-108-reason-typed.png') });
    await press(p, 'Next');
    assert.deepEqual(await why(p), ['Plant died', 'Plant died', 'Plant died']);
    assert.notEqual((await col(p)).id, 'C13', 'the question is answered');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('108: a reason for one cell only: Next waits until every cell has a value or a reason; nothing is written before Next', async () => {
  const { b, p, errors } = await open();
  try {
    await toEmptyCells(p);
    await p.selectOption('#rpanel .rp-tbody .rp-cell:first-child select', 'lost');
    assert.deepEqual((await col(p)).buttons.find(x => x[0] === 'Next'), ['Next', true], 'two cells left: Next waits');
    assert.deepEqual(await why(p), [null, null, null], 'nothing written yet');
    assert.equal((await col(p)).id, 'C13');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
