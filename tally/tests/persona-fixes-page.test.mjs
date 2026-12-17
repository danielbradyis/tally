// Job persona-fixes (Daniel's four-persona live browser test of main 062b84c, 9 Dec 2026; his words: tally/docs/design/raw/2026-12-09-daniel-
// four-persona-test-four-fixes-session_01UZiJVCuHyTSv8Uu18GMX1r.txt). In the built page (Tally.html), in Chromium at 1366 x 768:
// 1 the mouse study with its Batch column runs the Additive model from the stats-first bar; "Compare groups" never opens a test that refuses;
//   the design's repeated runs skip "Did the experiment start on more than one day?"; 2 "Use Row 1 as column titles", one click, undone in
//   one step, also with the guided panel; "Open a table..." in More file actions; 3 typed version names kept; 4 "in Female", "on" a diet.
// Screenshots: docs/jobs/persona-fixes-2026-12-09/shots/ (SHOTS=1).
// Run from tally/: node build.mjs && node --test tests/persona-fixes-page.test.mjs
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
const SHOTS = process.env.SHOTS ? path.join(here, '..', 'docs', 'jobs', 'persona-fixes-2026-12-09', 'shots') : null;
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
async function toSheet(p, data = DATA) {
  await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'data'));
  await p.waitForSelector('#data:not([hidden]) .tq-bar');
  await p.evaluate(t => window.Grid.paste(t), data);
}
const WORDS = DATA.replace(/\t([12])\t/g, '\tBatch $1\t');   /* Batch 1, Batch 2 as Daniel typed them */
const resultText = p => p.evaluate(() => document.getElementById('result').innerText);
const runBy = async (p, test) => { await p.waitForFunction(t => { const r = window.TallyProjects.project().result; return !!(r && r.ok && r.primary && r.primary.test === t); }, test, { timeout: 30000 }); };

for (const [name, data] of [['Batch 1, Batch 2', WORDS], ['1, 2', DATA]]) {
  test(`item 1: design, paste (${name}), All tests: Batch is allowed for, the Additive model is Tally's choice and "Compare groups" runs it`, { timeout: 300000 }, async () => {
    const { b, p, errors } = await open();
    try {
      await design(p); await toSheet(p, data);
      await p.click('.tq-fam[data-fam=all]'); await p.waitForTimeout(500);
      const roles = await p.evaluate(() => window.TallyApp.table().meta.labels.cols.slice(0, 4).map(c => c.role));
      assert.deepEqual(roles, ['none', 'given', 'start', 'measure'], 'Batch is the column to allow for, Liver TG the measurement');
      const page = await resultText(p);
      assert.match(page, /Additive model[^\n]*\n+Tally's choice/);
      assert.doesNotMatch(page.split('Tests that do not apply')[0], /Needs a group column, a measurement, and a column to allow for/);
      if (name === '1, 2') await shot(p, '1-additive-choice');
      await p.click('#result .acard'); await p.waitForTimeout(300);
      assert.match(await resultText(p), /You chose: Additive model/);
      await p.click('#result .btn.primary'); await runBy(p, 'additive');
      const text = await resultText(p);
      assert.doesNotMatch(text, /do not fit together/);
      assert.match(text, /Allowing for batch, liver TG was lower in the Beta-glucan group/);
      if (name === '1, 2') await shot(p, '2-additive-runs');
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  });
}

test('item 1: a planned Additive model with no column to allow for is not Tally\'s choice, and "Compare groups" opens a test that runs', { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    await design(p);
    await toSheet(p, DATA.split('\n').map(l => l.split('\t').filter((x, i) => i !== 2).join('\t')).join('\n'));
    await p.click('.tq-fam[data-fam=all]'); await p.waitForTimeout(500);
    const page = await resultText(p);
    assert.doesNotMatch(page, /Tally's choice/, 'no choice that would refuse');
    await p.click('#result .acard'); await p.waitForTimeout(300);
    assert.doesNotMatch(await resultText(p), /You chose: Additive model/);
    await p.click('#result .btn.primary');
    await p.waitForFunction(() => { const r = window.TallyProjects.project().result; return !!(r && r.ok); }, null, { timeout: 30000 });
    assert.doesNotMatch(await resultText(p), /do not fit together/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* science review, 9 Dec 2026: a real batch effect (batch 2 six higher) and 3 Beta-glucan mice left out of batch 1, so the adjusted difference (-8)
   is not the plain one (-7). Reference: numpy least squares, y ~ 1 + diet + batch, t(0.975, 18) = 2.1009: -8.000 (95% CI -10.323 to -5.677) */
const UNEVEN = (() => { const r = ['Mouse\tDiet\tBatch\tLiver TG (mg/g)']; let k = 0;
  for (const bt of [1, 2]) for (const d of ['Control (high-fat diet)', 'Beta-glucan']) for (let i = 0; i < 6; i++) { k++; if (bt === 1 && d === 'Beta-glucan' && i < 3) continue; r.push(`M${k}\t${d}\t${bt}\t${(d === 'Beta-glucan' ? 37 : 45) + (bt === 2 ? 6 : 0) + ((i * 7 + bt * 3) % 9) - 4}`); }
  return r.join('\n'); })();
test('item 1: with a batch effect and uneven batches the Additive model gives the adjusted difference of an independent least-squares fit', { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    await design(p); await toSheet(p, UNEVEN);
    await p.click('.tq-fam[data-fam=all]'); await p.waitForTimeout(500);
    await p.click('#result .acard'); await p.waitForTimeout(300);
    await p.click('#result .btn.primary'); await runBy(p, 'additive');
    assert.match(await resultText(p), /adjusted mean difference, Beta-glucan minus Control \(high-fat diet\):\s\u2212?-?8\.00\smg\/g,\s95%\sCI\s\u2212?-?10\.32\sto\s\u2212?-?5\.68\smg\/g/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* science review, 9 Dec 2026: each diet started in a batch of its own: the batch and the diet cannot be told apart, so no test and no P value,
   whichever test is picked (J6 rule, 4 Dec 2026) */
const TIED = DATA.split('\n').map((l, i) => { if (!i) return l; const c = l.split('\t'); c[2] = c[1] === 'Beta-glucan' ? '2' : '1'; return c.join('\t'); }).join('\n');
/* round 2: Control in batches 1 and 2, Beta-glucan alone in batch 3: still every batch one group */
const TIED3 = DATA.split('\n').map((l, i) => { if (!i) return l; const c = l.split('\t'); if (c[1] === 'Beta-glucan') c[2] = '3'; return c.join('\t'); }).join('\n');
for (const [label, data] of [['each diet in a batch of its own', TIED], ['Control in two batches, Beta-glucan in a third', TIED3]])
test(`item 1: ${label}: no test is run, from the Result page or the bar, and the page says why`, { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    await design(p); await toSheet(p, data);
    await p.click('.tq-fam[data-fam=all]'); await p.waitForTimeout(500);
    const page = await resultText(p);
    assert.match(page, /No test was run: each start batch held one group only/);
    assert.match(page, /Next time, start some of every group in each batch\./);
    assert.doesNotMatch(page, /P\s*[=<]/);
    if (data === TIED) await shot(p, '2b-batch-tied');
    await p.evaluate(() => window.TallyApp.show('data')); await p.waitForTimeout(300);
    await p.click('.tq-fam[data-fam=two]'); await p.waitForTimeout(150); await p.click("text=Welch's t-test"); await p.waitForTimeout(1500);
    const pane = await p.evaluate(() => document.getElementById('qpane').innerText);
    assert.match(pane, /No test was run: each start batch held one group only/);
    assert.doesNotMatch(pane, /P\s*[=<]/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 1: the design runs the experiment twice: the guided panel does not ask whether it started on more than one day, and Batch is the start', { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    await design(p, Object.assign({}, MOUSE, { s_runs: { opt: 'more', fill: '2' } }));
    await toSheet(p, WORDS);
    await p.click('.tq-guide');
    await p.waitForFunction(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)); return vis(document.querySelector('#rpanel .rp-cq')) || vis(document.querySelector('#rpanel #main')); });
    const asked = [];
    for (let i = 0; i < 30; i++) {
      const q = await panelQ(p); if (!q.id || q.id === 'C14') break; asked.push(q.id);
      if (asked.filter(x => x === q.id).length > 2) throw new Error('stuck on ' + q.id + ' (' + asked.join(' ') + ')');
      assert.doesNotMatch(q.text, /Fill "date started" in the title row/);
      if (q.id === 'C1') await p.click('#rpanel .rp-cq .ans[data-opt="all"]').then(() => p.click('#rpanel .rp-cq [data-act="Done"]'));
      else if (q.id === 'C4') { await p.evaluate(() => window.TallyPanel.pickTitle(0)); await p.click('#rpanel .rp-cq [data-act="Next"]'); }
      else if (q.id.startsWith('C')) await p.click('#rpanel .rp-cq .ans >> nth=0');
      else { await p.click('#rpanel #main .ans >> nth=0'); await p.click('#rpanel #main [data-act=next]'); }
      await p.waitForTimeout(150);
    }
    assert.ok(!asked.includes('C20'), 'not asked: did the experiment start on more than one day (' + asked.join(' ') + ')');
    assert.equal(await p.evaluate(() => window.TallyApp.table().meta.labels.cols[2].role), 'start');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* titles typed into row 1, one cell at a time, as a user does */
async function typeRows(p, rows) {
  for (const [i, r] of rows.entries()) for (const [j, v] of r.entries()) { await p.evaluate(([i, j]) => window.Grid.goTo(i, j), [i, j]); await p.keyboard.type(v); await p.keyboard.press('Enter'); }
  await p.waitForTimeout(300);
}
const SILK = [['Silkworm', 'Diet', 'Silk shell weight (g)'], ['S1', 'Leaf', '0.21'], ['S2', 'Leaf', '0.23'], ['S3', 'Leaf', '0.22'], ['S4', 'Blend', '0.25'], ['S5', 'Blend', '0.27'], ['S6', 'Blend', '0.26']];
const sheetNow = p => p.evaluate(() => { const t = window.TallyApp.table(); return { names: t.cols.slice(0, 3).map(c => c.name), row1: t.cols.slice(0, 3).map(c => c.cells[0]) }; });
for (const guide of [false, true]) {
  test(`item 2: titles typed in Row 1: one click on "Use Row 1 as column titles"${guide ? ' with the guided panel open (Label the data)' : ''}, undone in one step`, { timeout: 120000 }, async () => {
    const { b, p, errors } = await open();
    try {
      await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
      await typeRows(p, SILK);
      if (guide) { await p.click('.tq-guide'); await p.waitForTimeout(300); }
      const btn = p.locator('#data .gtools button.gr1');
      assert.equal(await btn.isVisible(), true, 'the button is shown');
      assert.equal(await btn.innerText(), 'Use Row 1 as column titles');
      await shot(p, guide ? '4-row1-button-guided' : '3-row1-button');
      await btn.click(); await p.waitForTimeout(200);
      assert.deepEqual(await sheetNow(p), { names: ['Silkworm', 'Diet', 'Silk shell weight (g)'], row1: ['S1', 'Leaf', '0.21'] });
      assert.equal(await btn.isVisible(), false, 'gone once used');
      await p.evaluate(() => window.Grid.undo()); await p.waitForTimeout(200);
      assert.deepEqual(await sheetNow(p), { names: ['Column 1', 'Column 2', 'Column 3'], row1: ['Silkworm', 'Diet', 'Silk shell weight (g)'] }, 'one Undo puts row 1 back');
      assert.equal(await btn.isVisible(), true);
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  });
}

test('item 2: picking a test with titles typed in Row 1 reads them as titles, never "Mark a group column and a measurement column"; Open a table is in More file actions', { timeout: 120000 }, async () => {
  const { b, p, errors } = await open();
  try {
    await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar');
    await typeRows(p, SILK);
    await p.click('.tq-fam[data-fam=two]'); await p.waitForTimeout(150); await p.click("text=Welch's t-test");
    await runBy(p, 'welch');
    const pane = await p.evaluate(() => document.getElementById('qpane').innerText);
    assert.doesNotMatch(pane, /Mark a group column/);
    assert.match(pane, /Leaf\s+3\s/);
    await p.click('button[aria-label="More file actions"]'); await p.waitForTimeout(150);
    const items = await p.evaluate(() => [...document.querySelectorAll('[role=menu] button, [role=menuitem]')].map(x => x.textContent));
    assert.equal(items[0], 'Open a table\u2026');
    await shot(p, '5-open-a-table');
    await p.keyboard.press('Escape');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('item 3: Leaf, then Blend and Formula typed as the versions: those names in the checkpoints, the Plan Summary and the Seal', { timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    const seen = await design(p, Object.assign({}, MOUSE, { o_given: { fill: 'Diet' }, o_usual: { opt: 'u2', fill: 'Leaf' }, o_amounts: { opt: 'amounts', fill: 'Blend, Formula' }, o_about: { fill: '30' }, q_allow: { opt: 'none' }, s_start: 'same' }));
    const checks = seen.filter(s => /groups:/.test(s.text));
    assert.ok(checks.length >= 2, 'the checkpoints name the groups');
    for (const s of checks) { assert.match(s.text, /3 groups: Leaf, Blend and Formula/, s.id); assert.doesNotMatch(s.text, /lower version|higher version/, s.id); }
    assert.deepEqual(await p.evaluate(() => window.TallyProjects.project().plan.answers.groups), ['Leaf', 'Blend', 'Formula']);
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'plan')); await p.waitForTimeout(400);
    const plan = await p.evaluate(() => document.querySelector('.pg.plan').innerText);
    assert.match(plan, /3 groups: Leaf, Blend and Formula/); assert.doesNotMatch(plan, /lower|higher/);
    await shot(p, '6-plan-names');
    await p.click('.pg.plan [data-act="seal"]'); await p.waitForTimeout(400);
    const seal = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.innerText : document.getElementById('plan').innerText; });
    assert.match(seal, /Leaf 10, Blend 10, Formula 10/); assert.doesNotMatch(seal, /lower amount|higher amount/);
    await shot(p, '7-seal-names');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

for (const mode of ['sex', 'sex after a design', 'diet after a design']) {
  test(`item 4: Welch's t-test, ${mode}: ${/^sex/.test(mode) ? '"in Female", never "on Female"' : '"on" the diet given'}`, { timeout: 300000 }, async () => {
    const { b, p, errors } = await open();
    try {
      if (/design/.test(mode)) { await design(p); await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'data')); await p.waitForSelector('#data:not([hidden]) .tq-bar'); }
      else { await p.getByRole('button', { name: 'New Analysis' }).click(); await p.waitForSelector('#data:not([hidden]) .tq-bar'); }
      const rows = /^sex/.test(mode) ? ['Animal ID\tSex\tWeight (g)'].concat(Array.from({ length: 20 }, (_, k) => `A${k + 1}\t${k % 2 ? 'Male' : 'Female'}\t${(k % 2 ? 24 : 20) + (k * 37 % 7) / 2}`))
        : ['Mouse\tDiet\tLiver TG (mg/g)'].concat(Array.from({ length: 12 }, (_, k) => `M${k + 1}\t${k % 2 ? 'Beta-glucan' : 'Control (high-fat diet)'}\t${(k % 2 ? 37 : 45) + (k * 37 % 7) / 2}`));
      await p.evaluate(t => window.Grid.paste(t), rows.join('\n'));
      await p.click('.tq-fam[data-fam=two]'); await p.waitForTimeout(150); await p.click("text=Welch's t-test");
      await runBy(p, 'welch'); await p.waitForTimeout(300);
      const pane = await p.evaluate(() => document.getElementById('qpane').innerText);
      if (/^sex/.test(mode)) {
        assert.match(pane, /Weight was higher in the Male group than in the Female group \(/); assert.match(pane, /mean difference, Male minus Female: [\d.]+ g/);
        assert.doesNotMatch(pane, /on (Female|Male)/);
        if (mode === 'sex') { await p.evaluate(() => { const w = document.querySelector('#qpane .qwords'); if (w) w.scrollIntoView({ block: 'center' }); }); await shot(p, '8-welch-in-female'); }
      } else { assert.match(pane, /lower on Beta-glucan than on Control/); assert.match(pane, /mean difference, Beta-glucan minus Control \(high-fat diet\): [\u2212-]?[\d.]+ mg\/g/); }
      assert.deepEqual(errors, []);
    } finally { await b.close(); }
  });
}
