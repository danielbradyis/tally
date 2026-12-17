// Job handover-2026-12-08, TASK 1 (Daniel, 8 Dec 2026: "never re-ask the field or pack, never re-ask a design fact already answered ...
// pre-fill and skip what the sheet clearly gives; a compact editable summary"). In the built page (Tally.html), in Chromium at 1366 x 768:
// Experimental Design is answered by clicking through its questions, a sheet is pasted, "Check which test to use" is opened, and the guided
// panel asks none of the questions the design or the sheet already answered; the summary lists them, and "Change" asks one again.
// Screenshots: docs/jobs/handover-2026-12-08/shots/ (SHOTS=1).
// Run from tally/: node build.mjs && node --test tests/handover-skip-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = process.env.SHOTS ? path.join(here, '..', 'docs', 'jobs', 'handover-2026-12-08', 'shots') : null;
const { chromium } = createRequire(import.meta.url)('playwright');
const REQUIRED = new Set(JSON.parse(fs.readFileSync(path.join(here, '..', 'tools', 'session-tester', 'questions.json'), 'utf8')).screens.filter(q => q.required).map(q => q.id));
const UNSURE = ['ns', 'nd', 'dk', 'unsure'];
/* the design: mice, kept together in cages, all started on one day, one room, one person measures */
const DESIGN = { o_together: 'together', o_reach: 'each', s_start: 'same', s_place: 'one', o_who: 'me', o_differs: 'yes' };
const SHEET = ['Mouse ID\tCage\tDiet\tWeight (g)',
  ...[1, 2, 3, 4, 5, 6].map(i => `M${i}\tC${Math.ceil(i / 2)}\tControl\t${(20 + i * 0.7).toFixed(1)}`),
  ...[7, 8, 9, 10, 11, 12].map(i => `M${i}\tC${Math.ceil(i / 2)}\tHigh fat\t${(24 + i * 0.6).toFixed(1)}`)].join('\n');

async function design(p) {
  await p.getByRole('button', { name: 'Experimental Design' }).click();
  const screen = () => p.evaluate(() => {
    const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
    if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
    if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
    return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in'),
      typein: [...main.querySelectorAll('input')].map(e => e.getAttribute('data-typein') || e.id || e.getAttribute('data-f')).filter(Boolean) };
  });
  const seen = [];
  for (let i = 0; i < 160; i++) {
    const s = await screen(); if (!s.id) break;
    if (s.id === 'pack') { await pickField(p, 'mice', '#questions #qf-pack'); await p.click('#questions #qf-pack .btn.primary'); continue; }
    seen.push(s.id);
    if (s.num) { await p.fill('#questions #main #n-in', '12'); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
    else if (s.opts.length) { const real = s.opts.filter(x => !UNSURE.includes(x)), a = DESIGN[s.id] && s.opts.includes(DESIGN[s.id]) ? DESIGN[s.id] : real[0] || s.opts[0]; await p.click('#questions #main .ans[data-opt="' + a + '"]'); }
    for (const t of s.typein) await p.fill('#questions #main ' + (t === 't-in' ? '#t-in' : t === 'n-in' ? '#n-in' : '[data-typein=' + t + '],[data-f=' + t + ']'), s.id === 'o_given' ? 'Diet' : '5', { timeout: 500 }).catch(() => {});
    await p.click('#questions #main [data-act=next]', { timeout: 2000 }).catch(() => {});
  }
  return seen;
}
/* the question the guided panel shows now: one of its own (C...) or the engine's */
const panelQ = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), cq = document.querySelector('#rpanel .rp-cq');
  if (cq && !cq.hidden && vis(cq)) return { id: cq.dataset.card, text: cq.innerText };
  const pack = document.querySelector('#rpanel #qf-pack'); if (vis(pack)) return { id: 'pack', text: pack.innerText };
  const main = document.querySelector('#rpanel #main'), T = window.TrialPlayer;
  if (main && vis(main)) return { id: T.flow()[T.state().at], text: main.innerText };
  return { id: null, text: '' };
});

test('after Experimental Design and a paste, "Check which test to use" asks nothing the design or the sheet already answered', { timeout: 240000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(8000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await (await dashFirst(p)).goto(PAGE);
    const seen = await design(p);
    for (const id of ['o_together', 's_start', 's_place', 'o_who', 'g_data', 'o_measures']) assert.ok(seen.includes(id), 'the design asked ' + id + ' (' + seen.join(' ') + ')');
    const answered = await p.evaluate(() => Object.keys(window.TrialPlayer.state().answers));
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'data'));
    await p.waitForSelector('#data:not([hidden]) .tq-bar');
    await p.evaluate(t => window.Grid.paste(t), SHEET);
    await p.click('.tq-guide');
    await p.waitForSelector('#rpanel .rp-sum:not([hidden])');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, '1-first-question.png') }); }
    /* walk the panel: every question it asks, answered with its first answer, until the read-back */
    const asked = [];
    for (let i = 0; i < 30; i++) {
      const q = await panelQ(p); if (!q.id || q.id === 'C15' || q.id === 'C17') { asked.push(q.id); break; }
      asked.push(q.id);
      if (q.id === 'C14') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
      else if (q.id.startsWith('C')) await p.click('#rpanel .rp-cq .ans >> nth=0');
      else { await p.click('#rpanel #main .ans >> nth=0'); await p.click('#rpanel #main [data-act=next]'); }
      await p.waitForTimeout(120);
    }
    /* never asked again: the field, the design's questions, and the panel's own that the design or the sheet settle */
    const never = ['pack', 'C1', 'C4', 'C11', 'C12', 'C20', 'C21', 'C28'].concat(answered.filter(x => /^(g_|o_|s_)/.test(x)));
    const again = asked.filter(x => never.includes(x));
    assert.deepEqual(again, [], 'asked again: ' + again.join(', ') + ' (asked: ' + asked.join(' ') + ')');
    assert.ok(asked.includes('C22') && asked.includes('C17'), 'the questions the design did not answer are still asked, then the read-back: ' + asked.join(' '));
    /* the sheet was read: Weight the measurement, Mouse ID the IDs, Cage the holders */
    const roles = await p.evaluate(() => window.TallyApp.table().meta.labels.cols.map(c => c.role));
    assert.deepEqual(roles.slice(0, 4), ['id', 'holder', 'given', 'measure']);
    /* the summary: one closed line; open, each fact with its Change */
    const sum = await p.evaluate(() => { const d = document.querySelector('#rpanel .rp-sum'); d.open = true; return { head: d.querySelector('summary').innerText, keys: [...d.querySelectorAll('li')].map(l => l.dataset.key), change: d.querySelectorAll('li .rp-chg').length, text: d.innerText }; });
    assert.match(sum.head, /^Already answered from your design or sheet \(\d+\)$/);
    for (const k of ['g_data', 'C20', 'C21', 'C28', 'C11', 'C1', 'C4', 'C12']) assert.ok(sum.keys.includes(k), 'summary lists ' + k + ': ' + sum.keys.join(' '));
    assert.equal(sum.change, sum.keys.length, 'a Change on each line');
    assert.match(sum.text, /Weight/); assert.match(sum.text, /Mouse ID/); assert.match(sum.text, /Cage/);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, '2-summary-open.png') });
    /* Change asks that question again, in the panel */
    await p.click('#rpanel .rp-sum li[data-key="C21"] .rp-chg');
    assert.equal((await panelQ(p)).id, 'C21');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, '3-change-room.png') });
    await p.click('#rpanel .rp-sum li[data-key="g_data"] .rp-chg').catch(() => p.evaluate(() => { const d = document.querySelector('#rpanel .rp-sum'); d.open = true; }).then(() => p.click('#rpanel .rp-sum li[data-key="g_data"] .rp-chg')));
    assert.equal((await panelQ(p)).id, 'g_data', 'an engine question asked again');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
