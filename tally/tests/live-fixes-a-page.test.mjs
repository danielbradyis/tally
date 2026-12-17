// Job live-fixes-a (Daniel's live browser test of main ca76cce0, 8 Dec 2026; his words: tally/docs/design/raw/2026-12-08-daniel-live-test-
// bugs-on-main-ca76cce0-session_01UZiJVCuHyTSv8Uu18GMX1r.txt, items 1 to 3 and the last part of item 4). In the built page (Tally.html), in
// Chromium at 1366 x 768, his mouse study: Experimental Design for two independent groups, Control (high-fat diet) against Beta-glucan, two
// staggered start batches, one mouse per cage, one reading per mouse, 24 in all, earlier mean 45 (SD 6.5), smallest change 8 mg/g; then
// Mouse | Diet | Batch | Liver TG (mg/g) pasted, "Check which test to use", "Looks right", and the Result page.
// Screenshots: docs/jobs/live-fixes-a-2026-12-08/shots/ (SHOTS=1).
// Run from tally/: node build.mjs && node --test tests/live-fixes-a-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const SHOTS = process.env.SHOTS ? path.join(here, '..', 'docs', 'jobs', 'live-fixes-a-2026-12-08', 'shots') : null;
const { chromium } = createRequire(import.meta.url)('playwright');
const UNSURE = ['ns', 'nd', 'dk', 'unsure'];
/* Daniel's design; every other screen: its first real answer, a typed box "x", a number 6 */
const MOUSE = {
  g_data: 'plan', n_kind: 'animals', o_sex: 'male', o_line: { opt: 'l0' }, o_measures: { opt: 'amount' }, o_mname_0: { opt: 'name', fill: 'Liver triglycerides' },
  o_unitask_0: { opt: 'unit', fill: 'mg/g' }, q_main: 'amount', o_differs: 'yes', o_form: 'cond', o_given: { fill: 'Beta-glucan' },
  o_usual: { opt: 'u2', fill: 'Control (high-fat diet)' }, o_amounts: 'one', o_when: 'end', q_allow: { opt: 'start' },
  o_together: 'alone', s_start: 'several', s_runs: 'once', s_place: 'one', o_who: 'me', o_earlier: 'have',
  s_e_mean: { n: 45 }, s_e_pm: { n: 6.5 }, s_e_pmkind: 'sd', s_e_n: { n: 12 }, o_about: { fill: '24' }, r_smallest: { n: 8 },
};
const DATA = (() => { const r = ['Mouse\tDiet\tBatch\tLiver TG (mg/g)']; let k = 0;
  for (const bt of [1, 2]) for (const d of ['Control (high-fat diet)', 'Beta-glucan']) for (let i = 0; i < 6; i++) { k++; r.push(`M${k}\t${d}\t${bt}\t${(d === 'Beta-glucan' ? 37 : 45) + ((i * 7 + bt * 3) % 9) - 4}`); }
  return r.join('\n'); })();

async function open() {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(8000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  return { b, p, errors };
}
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
/* Experimental Design answered by clicks -> the screen ids seen and the text of each */
async function design(p, answers = MOUSE) {
  await p.getByRole('button', { name: 'Experimental Design' }).click();
  const screen = () => p.evaluate(() => {
    const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
    if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
    if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
    return { id: T.flow()[T.state().at], text: main.innerText, opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in') };
  });
  const seen = [], count = {};
  for (let i = 0; i < 200; i++) {
    const s = await screen(); if (!s.id) break;
    if (s.id === 'pack') { await p.click('#questions #qf-pack .btn.primary'); continue; }
    count[s.id] = (count[s.id] || 0) + 1; if (count[s.id] > 3) throw new Error('stuck on ' + s.id);
    seen.push({ id: s.id, text: s.text });
    const a = answers[s.id];
    if (a && a.opt) await p.click('#questions #main .ans[data-opt="' + a.opt + '"]');
    else if (typeof a === 'string') await p.click('#questions #main .ans[data-opt="' + a + '"]');
    if (s.num) { await p.fill('#questions #main #n-in', String((a && a.n) || 6)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
    else if (a && a.fill) { for (const e of await p.$$('#questions #main input:visible')) { const ty = await e.getAttribute('type'); if (ty !== 'checkbox' && ty !== 'radio') await e.fill(a.fill); } }
    else if (!a && s.opts.length) { const real = s.opts.filter(x => !UNSURE.includes(x)); await p.click('#questions #main .ans[data-opt="' + (real[0] || s.opts[0]) + '"]'); }
    if (!a) for (const e of await p.$$('#questions #main input:visible')) { const ty = await e.getAttribute('type'); if (ty !== 'checkbox' && ty !== 'radio' && !(await e.inputValue())) await e.fill('6'); }
    await p.click('#questions #main [data-act=next]', { timeout: 2000 }).catch(() => {});
  }
  return seen;
}
const panelQ = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), cq = document.querySelector('#rpanel .rp-cq');
  if (cq && !cq.hidden && vis(cq)) return { id: cq.dataset.card, text: cq.innerText };
  const main = document.querySelector('#rpanel #main'), T = window.TrialPlayer;
  if (main && vis(main)) return { id: T.flow()[T.state().at], text: main.innerText };
  return { id: null, text: '' };
});
/* the guided panel answered as a user would, to "Looks right" -> the ids asked */
async function panel(p) {
  const asked = [];
  for (let i = 0; i < 40; i++) {
    const q = await panelQ(p); if (!q.id) break; asked.push(q.id);
    if (asked.filter(x => x === q.id).length > 2) throw new Error('panel stuck on ' + q.id + ': ' + asked.join(' '));
    if (q.id === 'C1') await p.click('#rpanel .rp-cq .ans[data-opt="all"]').then(() => p.click('#rpanel .rp-cq [data-act="Done"]'));
    else if (q.id === 'C4') { await p.evaluate(() => window.TallyPanel.pickTitle(0)); await p.click('#rpanel .rp-cq [data-act="Next"]'); }
    else if (q.id === 'C14') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
    else if (q.id === 'C17') await p.click('#rpanel .rp-cq .ans[data-opt="yes"]');
    else if (q.id === 'C18') { await shot(p, '1-looks-right'); await p.click('#rpanel .rp-cq [data-act="Looks right"]'); }
    else if (q.id.startsWith('C')) await p.click('#rpanel .rp-cq .ans >> nth=0');
    else { await p.click('#rpanel #main .ans >> nth=0'); await p.click('#rpanel #main [data-act=next]'); }
    await p.waitForTimeout(150);
  }
  return asked;
}
async function toSheet(p) {
  await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'data'));
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), DATA);
}

test('item 1: design, paste, "Looks right": the planned comparison runs across the two start batches; Welch, Student and Mann-Whitney stay offered; the typed names are kept', { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    await design(p);
    await toSheet(p);
    await p.click('.tq-guide');
    await p.waitForFunction(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(document.querySelector('#rpanel .rp-cq')) || vis(document.querySelector('#rpanel #main')); });
    const asked = await panel(p);
    assert.ok(asked.includes('C18'), 'the panel reached "Looks right": ' + asked.join(' '));
    /* the labels that run: the ID, the group, the start batch, the measurement */
    const roles = await p.evaluate(() => window.TallyApp.table().meta.labels.cols.slice(0, 4).map(c => c.role));
    assert.deepEqual(roles, ['id', 'given', 'start', 'measure']);
    /* the summary shows the typed control, never "Something else (type it)"; the treatment stays Beta-glucan */
    const named = await p.evaluate(() => ({ given: window.TrialPlayer.state().answers.o_given, plan: window.TallyProjects.project().plan.answers.given }));
    assert.deepEqual(named, { given: 'Beta-glucan', plan: 'Beta-glucan' });
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result button:has-text("Carry on without it")').catch(() => {});
    await p.click('#result .trow >> nth=0'); await p.click('#result .btn.primary, #result button.primary');
    await p.waitForFunction(() => { const r = window.TallyProjects.project().result; return !!(r && r.ok); }, null, { timeout: 30000 });
    const text = await p.evaluate(() => document.getElementById('result').innerText);
    assert.doesNotMatch(text, /do not fit together/);
    assert.match(text, /Allowing for batch, liver TG was lower in the Beta-glucan group/);
    await shot(p, '2-result-runs');
    /* the list of tests: the plain tests of two groups are offered, with no reason against them */
    await p.evaluate(() => { window.TallyResult.openList(); window.TallyApp.show('result'); });
    await p.waitForTimeout(300);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#result .trow')].map(r => r.innerText.replace(/\s+/g, ' ')));
    for (const name of ["Welch's t-test", "Student's t-test", 'Mann-Whitney test']) {
      const r = rows.find(x => x.startsWith(name + ' ')); assert.ok(r, name + ' is listed');
      assert.doesNotMatch(r, /Needs|measured under every condition/, name + ' is not refused: ' + r);
    }
    /* Welch runs on these data */
    await p.click(`#result .trow:has-text("Welch's t-test") >> nth=0`); await p.click('#result .btn.primary, #result button.primary');
    await p.waitForFunction(() => { const r = window.TallyProjects.project().result; return !!(r && r.ok && r.primary && r.primary.test === 'welch'); }, null, { timeout: 30000 });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 1: "All of them" on the measurement question takes the columns of numbers only, so the group column stays the group', async () => {
  const { b, p, errors } = await open();
  try {
    await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    await p.evaluate(t => window.Grid.paste(t), DATA.replace('Mouse\t', 'Animal\t'));
    await p.click('.tq-guide');
    await p.waitForFunction(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(document.querySelector('#rpanel .rp-cq')) || vis(document.querySelector('#rpanel #main')); });
    const q = await panelQ(p);
    if (q.id === 'C1') { await p.click('#rpanel .rp-cq .ans[data-opt="all"]'); }
    const roles = await p.evaluate(() => window.TallyApp.table().meta.labels.cols.slice(0, 4).map(c => c.role));
    assert.equal(roles[1], 'none', 'Diet is never a measurement'); assert.equal(roles[3], 'measure'); assert.notEqual(roles[2], 'measure', 'Batch 1, 2 is never a measurement');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 2: the measurement is named and used; the 3Rs are asked once with no trial copy; the plan gives the sample size; Review and seal is there and works', { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    const seen = await design(p);
    const ids = seen.map(s => s.id), all = seen.map(s => s.text).join('\n');
    assert.ok(ids.includes('o_mname_0'), 'the measurement is named');
    assert.match(seen.find(s => s.id === 'q_aim').text, /liver triglycerides/i, 'the name is used in later questions');
    assert.ok(!ids.includes('r3_one'), 'one 3Rs check');
    assert.doesNotMatch(all, /version A|version B|For this trial/);
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'plan'));
    await p.waitForTimeout(400);
    const size = await p.evaluate(() => document.querySelector('.pg.plan [data-row=size]').innerText.replace(/\s+/g, ' '));
    assert.match(size, /12 subjects per group, 24 in all; earlier mean 45 \(SD 6\.5\), smallest change that matters 8 mg\/g/);
    assert.doesNotMatch(size, /Not answered yet/);
    const seal = p.locator('.pg.plan [data-act="seal"]');
    assert.equal(await seal.isVisible(), true, 'Review and seal is on the page');
    await shot(p, '3-plan-summary');
    await p.evaluate(() => document.querySelector('.pg.plan [data-row=size]').scrollIntoView({ block: 'start' }));
    await shot(p, '3b-plan-size-and-seal');
    await seal.click();
    await p.waitForTimeout(300);
    const after = await p.evaluate(() => ({ dialog: !!document.querySelector('dialog[open]'), page: document.querySelector('#plan') ? document.querySelector('#plan').innerText : '' }));
    assert.ok(after.dialog || /seal/i.test(after.page), 'pressing it opens the review and seal step');
    await shot(p, '4-review-and-seal');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 3: the title says what a double-click does; each "?" shows its example; the rows under More information are folded until used', async () => {
  const { b, p, errors } = await open();
  try {
    await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    await p.evaluate(t => window.Grid.paste(t), DATA);
    const tip = await p.evaluate(() => document.querySelector('#data .gh[data-c="3"]').getAttribute('title'));
    assert.match(tip, /Double-click for the labels; right-click to rename and more\./);
    await p.dblclick('#data .gh[data-c="3"] .n'); await p.waitForTimeout(300);
    const keys = () => p.evaluate(() => [...document.querySelectorAll('#data .glab .lrow')].map(r => r.dataset.k));
    assert.deepEqual(await keys(), ['holds', 'one', 'unit', 'more'], 'folded: no blank rows that go nowhere');
    for (const k of ['holds', 'one', 'unit']) {
      await p.click(`#data .glab .lq[data-help="${k}"]`); await p.waitForTimeout(120);
      const ex = await p.evaluate(k => { const e = document.querySelector(`#data .glab .lrow[data-k="${k}"] .lex`); return e ? { t: e.textContent, w: e.getBoundingClientRect().width } : null; }, k);
      assert.ok(ex && /^Such as \S/.test(ex.t) && ex.w > 20, k + ': the example shows, ' + JSON.stringify(ex));
      assert.match(await p.evaluate(k => document.querySelector(`#data .glab .lq[data-help="${k}"]`).getAttribute('title'), k), /^Such as /);
    }
    await shot(p, '5-labels-folded');
    await p.click('#data .glab .lmore');
    assert.deepEqual(await keys(), ['holds', 'one', 'unit', 'more', 'started', 'kept', 'by'], 'opened on a click (no species rows on a sheet that is not of living things)'.replace(/ \(no.*\)/, ''));
    assert.equal(await p.evaluate(() => document.querySelector('#data .glab .lmore').getAttribute('aria-expanded')), 'true');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 4 (last part): a fresh analysis with data loaded never asks whether results were collected, nor the shelf questions without a place column', async () => {
  const { b, p, errors } = await open();
  try {
    await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    const rows = ['Animal ID\tSex\tDiet\tWeight (g)']; for (let i = 1; i <= 40; i++) rows.push(`A${i}\t${i % 2 ? 'F' : 'M'}\t${i % 4 < 2 ? 'Leaf' : 'Pellet'}\t${(20 + (i * 37 % 11) / 2).toFixed(1)}`);
    await p.evaluate(t => window.Grid.paste(t), rows.join('\n'));
    await p.click('.tq-guide');
    await p.waitForFunction(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(document.querySelector('#rpanel .rp-cq')) || vis(document.querySelector('#rpanel #main')); });
    const asked = [];
    for (let i = 0; i < 40; i++) {
      const q = await panelQ(p); if (!q.id || q.id === 'C14') break; asked.push(q.id);
      if (asked.filter(x => x === q.id).length > 2) throw new Error('stuck on ' + q.id);
      if (q.id === 'C20') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
      else if (q.id === 'C21') await p.click('#rpanel .rp-cq .ans[data-opt="yes"]');
      else if (q.id === 'C11') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
      else if (q.id.startsWith('C')) { if (await p.$('#rpanel .rp-cq .ans')) await p.click('#rpanel .rp-cq .ans >> nth=0'); else await p.click('#rpanel .rp-cq .btn.primary:not([disabled])').catch(() => { throw new Error('no way on from ' + q.id + ': ' + q.text + ' (asked ' + asked.join(' ') + ')'); }); }
      else { if (await p.$('#rpanel #main #t-in')) await p.fill('#rpanel #main #t-in', 'Diet'); else await p.click('#rpanel #main .ans >> nth=0'); await p.click('#rpanel #main [data-act=next]'); }
      await p.waitForTimeout(120);
    }
    assert.ok(!asked.includes('g_data'), 'not asked: have you collected any results (' + asked.join(' ') + ')');
    for (const id of ['C22', 'C23', 'C24', 'C25']) assert.ok(!asked.includes(id), 'not asked without a place column: ' + id);
    assert.ok(asked.includes('C21'), 'one question about the room stays');
    assert.ok(await p.evaluate(() => !!document.querySelector('#rpanel .rp-sum li[data-key="g_data"]')), 'the summary lists it, with Change');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 2: a questionnaire saved before the naming question was added keeps its place, also after two reloads (its place is moved once, by id)', async () => {
  const { b, p, errors } = await open();
  try {
    /* a run as saved before 8 Dec 2026: no flowV, its place a position in the old list (the new list less the eight naming screens) */
    const id = await p.evaluate(() => {
      const fl = window.TrialPlayer.flow(), old = fl.filter(x => !/^o_mname_/.test(x)), at = old.indexOf('o_differs');
      const pr = window.TallyProjects.addProject('Old run', null);
      localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify({ pack: 'neutral', at, history: [old.indexOf('g_data'), old.indexOf('o_measures')], answers: { g_data: { id: 'plan' }, n_kind: { id: 'animals' }, o_measures: { ids: ['amount'] } }, visits: [] }));
      window.TallyProjects.save(); return pr.id;
    });
    const where = () => p.evaluate(id => { window.TallyShell.openProject(id, 'plan'); const T = window.TrialPlayer, st = T.state(); return { at: T.flow()[st.at], back: (st.history || []).map(i => T.flow()[i]) }; }, id);
    const want = { at: 'o_differs', back: ['g_data', 'o_measures'] };
    assert.deepEqual(await where(), want);
    for (let k = 0; k < 2; k++) { await p.reload(); await p.waitForTimeout(400); assert.deepEqual(await where(), want, 'reload ' + (k + 1)); }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 4 (last part, rest of the sentence): observational data already in: no room, shelf, incubator or cage question, and the read-back says "with Sex: Female", never "got Sex Female"', async () => {
  const { b, p, errors } = await open();
  try {
    await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    const rows = ['Animal ID\tSex\tWeight (g)']; for (let i = 1; i <= 40; i++) rows.push(`A${i}\t${i % 2 ? 'Female' : 'Male'}\t${(20 + (i * 37 % 11) / 2).toFixed(1)}`);
    await p.evaluate(t => window.Grid.paste(t), rows.join('\n'));
    await p.click('.tq-guide');
    await p.waitForFunction(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(document.querySelector('#rpanel .rp-cq')) || vis(document.querySelector('#rpanel #main')); });
    const asked = []; let read = '';
    for (let i = 0; i < 40; i++) {
      const q = await panelQ(p); if (!q.id) break; asked.push(q.id);
      if (asked.filter(x => x === q.id).length > 2) throw new Error('stuck on ' + q.id + ' (' + asked.join(' ') + ')');
      if (q.id === 'C17') { read = q.text; await shot(p, '6-observational-read-back'); break; }
      if (q.id === 'o_differs') { await p.click('#rpanel #main .ans[data-opt="no"]'); await p.click('#rpanel #main [data-act=next]'); }
      else if (q.id === 'C14') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
      else if (q.id === 'C20') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
      else if (q.id === 'C28') await p.click('#rpanel .rp-cq .ans[data-opt="no"]');
      else if (q.id.startsWith('C')) { if (await p.$('#rpanel .rp-cq .ans')) await p.click('#rpanel .rp-cq .ans >> nth=0'); else await p.click('#rpanel .rp-cq .btn.primary:not([disabled])'); }
      else { if (await p.$('#rpanel #main #t-in')) await p.fill('#rpanel #main #t-in', 'x'); else await p.click('#rpanel #main .ans >> nth=0'); await p.click('#rpanel #main [data-act=next]'); }
      await p.waitForTimeout(120);
    }
    for (const id of ['g_data', 'C11', 'C12', 'C21', 'C22', 'C23', 'C24', 'C25', 'C26', 'C27']) assert.ok(!asked.includes(id), 'not asked: ' + id + ' (' + asked.join(' ') + ')');
    assert.match(read, /20 with Sex: Female and 20 with Sex: Male\./);
    assert.match(read, /^40 subjects\.\s/, 'the count alone, no claim about containers');
    assert.doesNotMatch(read, /got Sex/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
