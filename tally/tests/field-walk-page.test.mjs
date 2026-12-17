// Job chooser-b, step 7 (1 Dec 2026; API-BRIEF.md): an end-to-end walk in the built page (Tally.html) from the field chooser through the questions to the Result page and
// the report, for one field (Mice, found by the search box), for two fields ticked (Mice, then Fruit flies: the first is the primary and its words win), and
// for a field with no word list (Something else) answering each of the six answers to "What are you studying?". The data are the binomial walk's (81 plants'
// worth of rows, 58 yes, 22 no, 1 blank; tests/fam-binomial-page.test.mjs): this job changes no statistics, so the sentence on the Result page is the same for
// every field and only its nouns follow the words of the field.
// Run from tally/: node build.mjs && node --test tests/field-walk-page.test.mjs      With FIELD_WALK_SHOTS=<folder> the Result page of each walk is saved there.
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
// changed 6 Dec 2026 (job figure-words): Daniel 5 Dec 2026, "don't start sentences with numbers"; Methods one coherent paragraph

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.FIELD_WALK_SHOTS || '';

/* the replayed answers of the binomial walk: an option id, or { opt, fill } with typed text; any other screen its first option. The yes or no measure is
   "surv" in the plants' word list and "yesno" in the plain words; Mice and Cells have none, so the one field and the two fields here are plants. */
const ANSWERS = {
  g_data: 'collected', o_differs: 'no',
  n_share: { opt: 'yes', fill: { 'input[data-typein=yes]': '3 to 1' } }, n_share_nod: 'right',
  o_together: 'alone', o_length_done: { num: 7 }, o_when: 'end', o_per_holder: { num: 1 },
};
/* how many are in the study: one box, or females and males when the field's words ask the sexes (81 in all) */
const ABOUT = { n: '81', nf: '40', nm: '41' };
const screen = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
  if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
  if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
  return { id: T.flow()[T.state().at], opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in') };
});
const CSV = ['Plant,Survived', ...Array.from({ length: 81 }, (_, i) => `P${i + 1},${i < 58 ? 'yes' : i < 80 ? 'no' : ''}`)].join('\n');
const RESULT = /did not differ significantly from the expected 75% \(3 to 1\) \(58\/80 \w+, 72\.5%, 95% CI 61\.4% to 81\.9%; P = 0\.69\)\./;   // plain words (6 Dec 2026)

/* `fieldStep(p)` answers the field question; `more` adds answers by screen id (n_kind) */
async function walk(name, measure, fieldStep, more = {}) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(csv => {
      const P = window.TallyProjects, x = P.addProject('Survival against 3 to 1 (simulated data)', null);
      x.title = 'Survival to harvest (simulated data)';
      x.sheet = { csv, meta: { cols: [{ holds: 'Animal code' }, { holds: 'Measurement' }], marks: {}, labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'measure', sort: 'yesno' }] } } };
      P.save(); window.TallyShell.openProject(x.id, 'data');
    }, CSV);
    await p.evaluate(() => window.TallyApp.show('questions'));
    const answers = Object.assign({}, ANSWERS, { o_measures: measure, q_aim: 'm_' + measure }, more), seen = [];
    for (let i = 0; i < 90; i++) {
      const s = await screen(p);
      if (!s.id) break;
      seen.push(s.id);
      if (s.id === 'pack') { await fieldStep(p); await p.click('#questions #qf-pack .btn.primary'); continue; }
      let a = answers[s.id];
      if (s.id === 'o_about') a = { fill: Object.fromEntries((await p.locator('#questions #main input[data-f]').evaluateAll(e => e.map(x => x.dataset.f))).map(f => ['input[data-f=' + f + ']', ABOUT[f]])) };
      if (s.num && !(a && a.fill)) { await p.fill('#questions #main #n-in', String((a && a.num) || 81)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
      else if (typeof a === 'string' || (a && a.opt)) await p.click(`#questions #main .ans[data-opt="${typeof a === 'string' ? a : a.opt}"]`);
      else if (!a && s.opts.length) await p.click(`#questions #main .ans[data-opt="${s.opts[0]}"]`);
      if (a && a.fill) for (const [sel, v] of Object.entries(a.fill)) await p.fill('#questions #main ' + sel, v, { timeout: 5000 }).catch(async e => { throw new Error('screen ' + s.id + ' after ' + seen.join(' ') + ': ' + (await p.evaluate(() => document.querySelector('#questions #main').innerText.slice(0, 300))) + ' // ' + e.message.split('\n')[0]); });
      await p.click('#questions #main [data-act=next]');
      await p.waitForTimeout(40);
    }
    const plan = await p.evaluate(() => { const a = window.TallyProjects.project().plan.answers; return { test: a.flow && a.flow.choice && a.flow.choice.id, pack: a.flow && a.flow.pack, kind: a.flow && a.flow.answers.n_kind || null, can: window.TallyPlan.analysis(a).canRun }; });
    if (process.env.FIELD_WALK_DEBUG) console.log(name, JSON.stringify(seen), JSON.stringify(plan));
    /* the Result page */
    await p.evaluate(() => window.TallyApp.show('result'));
    if (!plan.can) return { p, seen, plan, res: await p.evaluate(() => document.querySelector('#result').innerText), rep: '', chip: await p.evaluate(() => 'Field: ' + (window.TallyField.label() || window.TALLY_T.tr('choose'))), errors, run: await p.evaluate(() => window.TallyQuestions.state()), b };
    await p.click('#result .acard'); await p.click('#result .btn.primary');
    await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
    const res = await p.evaluate(() => document.querySelector('#result').innerText);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '-result.png') });
    /* the report */
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.includes('Figure 1.'); }, null, { timeout: 60000 });
    const rep = await p.evaluate(() => document.querySelector('#report').innerText);
    /* what the Labels bar's chip shows (field.js label(); the bar itself is checked in tests/field-questions-page.test.mjs) */
    const chip = await p.evaluate(() => 'Field: ' + (window.TallyField.label() || window.TALLY_T.tr('choose')));
    return { p, seen, plan, res, rep, chip, errors, saved: await p.evaluate(() => JSON.parse(localStorage.getItem('tally.field') || 'null')), run: await p.evaluate(() => window.TallyQuestions.state()), b };
  } catch (e) { await b.close(); throw e; }
}
/* `runs` is false for Cells or tissue: its switches are the cells list's (housing "always": the wells every cell sits in are shared), so the exact binomial test
   is refused there by design (as for the silkworms, tests/fam-binomial-page.test.mjs) and the walk ends at the Result page's own words, with no report to check */
function checks(w, pack, asked, runs = true) {
  assert.deepEqual(w.errors, []);
  for (const q of ['q_aim', 'n_share', 'n_share_nod']) assert.ok(w.seen.includes(q), q + ' is asked: ' + w.seen.join(' '));
  assert.equal(w.seen.includes('n_kind'), asked, 'n_kind is asked only with no word list');
  assert.equal(w.plan.pack, pack, 'the plan\'s pack');
  if (!runs) { assert.equal(w.plan.can, false, 'no test to run'); assert.ok(w.res.trim().length > 0 && !w.res.includes('undefined'), 'the Result page says something'); return; }
  assert.equal(w.plan.test, 'binomial'); assert.equal(w.plan.can, true, 'the plan can run it');
  assert.match(w.res, RESULT, 'the Result page'); assert.ok(!/made up/i.test(w.res));
  assert.ok(!/is not written/.test(w.rep), 'the report is written'); assert.ok(w.rep.includes('Figure 1.'));
  assert.match(w.rep, /Eighty answers were analysed; 1 \w+ was left out because the answer was missing\./);
  assert.equal(w.res.includes('undefined') || w.rep.includes('undefined'), false, 'no "undefined" on a page');
}

test('one field: Plants, found by the search box, goes through the questions, the Result page and the report; the chip names it', { timeout: 240000 }, async () => {
  const w = await walk('one-field', 'surv', p => pickField(p, 'plants', '#questions #qf-pack'));
  try {
    checks(w, 'plants', false); assert.equal(w.run.pack, 'plants'); assert.deepEqual(w.run.fields, ['plants']);
    assert.equal(w.chip, 'Field: Plants'); assert.equal(w.saved, null, 'ticks made on the question are the project\'s only');
  } finally { await w.b.close(); }
});

test('two fields ticked: Plants then Silkworms; the first is the primary and its words win; the chip names both, the first first', { timeout: 240000 }, async () => {
  const w = await walk('two-fields', 'surv', async p => { await pickField(p, 'plants', '#questions #qf-pack'); await pickField(p, 'silkworms', '#questions #qf-pack'); });
  try {
    checks(w, 'plants', false); assert.equal(w.run.pack, 'plants'); assert.deepEqual(w.run.fields, ['plants', 'silkworms']);
    assert.equal(w.chip, 'Field: Plants · Silkworms'); assert.ok(!/silkworm|larva/i.test(w.res + w.rep), 'the second field\'s words are nowhere: the first study\'s words win');
  } finally { await w.b.close(); }
});

const KINDS = { animals: 'Animals', cells: 'Cells or tissue', people: 'People', plants: 'Plants', things: 'Things or materials', else: 'Something else' };
for (const [id, label] of Object.entries(KINDS)) {
  test('no word list: Something else, then "What are you studying?" answered ' + label + ', goes through the questions, the Result page and the report', { timeout: 240000 }, async () => {
    const w = await walk('plain-' + id, 'yesno', p => pickField(p, 'neutral', '#questions #qf-pack'), { n_kind: id });
    try {
      checks(w, 'neutral', true, id !== 'cells'); assert.deepEqual(w.plan.kind, { id }, 'the plan holds the answer'); assert.equal(w.run.pack, 'neutral');
      assert.equal(w.chip, 'Field: choose', 'the plain words are no field the chip could name');
      assert.equal(w.seen.indexOf('n_kind'), w.seen.indexOf('g_data') + 1, 'asked straight after the first question');
      assert.equal(w.seen.filter(x => x === 'n_kind').length, 1, 'asked once');
      const end = ['o_live', 'r_leave', 's_checks'].filter(x => w.seen.includes(x)).length; assert.equal(end > 0, id === 'animals', 'the end-point questions only for Animals');
    } finally { await w.b.close(); }
  });
}
