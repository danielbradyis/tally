// Job stats-g7-s2 (10 Dec 2026): the screens of more mixed models (rows 7.7, 7.8, 7.13 and 7.18; families/mixedmore.js) on the real page, from the
// dashboard (start-dashboard.mjs dashFirst): a long sheet labelled as the right panel would, the list of tests, a pick from it, the "You chose" page
// and its fields (the visit column and covariance pattern of the MMRM, the distribution and trials column of the GLMM, each tied to its check row),
// Run test, the Result page, All the details and the Report. A test only ever picked from the list is never set against Tally's choice. An engine
// refusal (the spatial exponential pattern on visits that are not numbers) is a whole-page alert that ends with "Choose another test"; the focus
// check of that page comes with job stats-g7-s1's result.js change (decision 15 there), so it passes once both jobs are merged.
// The data are the engine tests' reference cases (refs-ladder.json, repeated-refs.json, data-sb20.json). Pictures at 1366 x 768 when STATS_G7S2_SHOTS
// names a folder. Run from tally/: node build.mjs && node --test tests/stats-g7s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const SHOTS = process.env.STATS_G7S2_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const json = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const SL = json('../docs/jobs/partly-finish/c/refs/refs-ladder.json').slopes.data;
const MM = json('../engine/mixed/test/repeated-refs.json').sets.A.data;
const GB = json('../docs/jobs/stats-batch-20-2026-12-09/data-sb20.json').binom;
const EM = String.fromCharCode(0x2014);
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const csvOf = cols => [cols.map(c => c.name).join(',')].concat(cols[0].cells.map((_, i) => cols.map(c => (c.cells[i] === null || c.cells[i] === undefined ? '' : String(c.cells[i]))).join(','))).join('\n') + '\n';
async function open(b, cols, roles, flags = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(cols)) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(([roles, flags]) => { const t = TallyApp.table(); t.meta.labels = { cols: roles, sheet: Object.assign({ layout: 'long' }, flags) }; TallyApp.changed();
    const x = TallyProjects.project(), an = x.plan.answers; an.groups = []; an.measure = '';
    an.flow = { rows: [['Test', 'welch']], choice: { id: 'welch', name: TrialChoice.TEST_NAMES.welch, factors: 'one', k: 2 } };
    TallyProjects.save(); }, [roles, flags]);
  await toList(p);
  return { ctx, p, errors };
}
const pick = async (p, name) => { await openNa(p); await p.locator('#result .trow', { hasText: name }).first().click(); await hideMsg(p); };
const runIt = async p => { await p.locator('#result .btn.primary').click(); await p.waitForSelector('#result .rcols, #result [role="alert"].qerr', { timeout: 90000 }); await hideMsg(p); };
const choose = async (p, field, value) => { await p.selectOption(`#result select[data-field="${field}"]`, value); await hideMsg(p); };
const runWaits = p => p.evaluate(() => { const x = [...document.querySelectorAll('#result button')].find(e => e.textContent === 'Run test'); return !x || x.disabled; });
const details = async p => { await p.click('#result details.alld > summary'); return text(p); };
const report = async p => { await p.evaluate(() => TallyApp.show('report'));
  await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 60000 });
  return flat(await p.evaluate(() => document.querySelector('#report').innerText)); };
const clean = (s, what) => { assert.doesNotMatch(s, /Tally would have chosen|The list put/, what); assert.ok(!s.includes(EM), what + ': no long dash'); };
/* a field tied to its check row: aria-invalid, aria-describedby naming one row, whose words are given */
async function tied(p, field, words) {
  const sel = `#result select[data-field="${field}"]`, id = await p.getAttribute(sel, 'aria-describedby');
  assert.equal(await p.getAttribute(sel, 'aria-invalid'), 'true', field + ' not chosen yet');
  assert.ok(id && await p.locator('#' + id).count() === 1, field + ' names its check row');
  assert.match(await p.locator('#' + id).innerText(), words);
}
/* fix round 1: every check row's text inside its own box (a wrapped row grows); the failing row in plain ink (as the heading), still an alert */
async function rowsHold(p) {
  const rows = await p.$$eval('#result .conds li', es => es.map(li => { const b = li.getBoundingClientRect(), t = li.querySelector('span:last-child').getBoundingClientRect();
    return { text: li.textContent, top: b.top, bottom: b.bottom, ttop: t.top, tbottom: t.bottom, lines: Math.round(t.height / parseFloat(getComputedStyle(li).lineHeight || '20')) }; }));
  assert.ok(rows.length >= 3, 'check rows drawn');
  for (const r of rows) assert.ok(r.ttop >= r.top - 0.5 && r.tbottom <= r.bottom + 0.5, 'text inside its row: ' + JSON.stringify(r));
  return rows;
}
async function plainBad(p) {
  const c = await p.evaluate(() => { const li = document.querySelector('#result .conds li.bad'), h = document.querySelector('#result .chosen h2'); return li ? { li: getComputedStyle(li).color, h: getComputedStyle(h).color, role: li.getAttribute('role') } : null; });
  assert.ok(c, 'a failing row'); assert.equal(c.li, c.h, 'plain ink, never red'); assert.equal(c.role, 'alert');
}
/* a refusal page: its "You chose" heading close under the page heading, no large gap */
const headTop = p => p.evaluate(() => document.querySelector('#result .chosen h2').getBoundingClientRect().top);
const visitCols = () => [{ name: 'Patient', cells: MM.id }, { name: 'Arm', cells: MM.arm }, { name: 'Start', cells: MM.base }, { name: 'Visit', cells: MM.visit }, { name: 'Score', cells: MM.y }];
const visitRoles = [{ role: 'id' }, { role: 'given' }, { role: 'covariate' }, {}, { role: 'measure' }];

test('7.8 and 7.18 MMRM: the visit column and the covariance pattern chosen on "You chose", stated on the Result, details and Report; n = 60 patients', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, visitCols(), visitRoles, { readings: 'several', together: false });
    await openNa(p); assert.match(await text(p), /Mixed model for repeated measures \(MMRM\)/); await shot(p, 'list');
    await pick(p, 'Mixed model for repeated measures (MMRM)');
    await tied(p, 'designTime', /Choose the column of the visits\./);
    assert.ok(await runWaits(p), 'Run test waits'); await shot(p, 'mmrm-form');
    const rows = await rowsHold(p); assert.ok(rows.some(r => /Every reading of each patient/.test(r.text)), 'the long row is drawn'); await plainBad(p);
    assert.equal(await p.textContent('#result h1.big'), 'Compare groups', 'the test named once, in "You chose"');
    assert.equal(await p.inputValue('#result select[data-field="designCovariance"]'), 'unstructured', 'unstructured unless another is chosen');
    await choose(p, 'designTime', 'Visit'); await choose(p, 'designCovariance', 'ar1');
    const chose = await text(p); assert.match(chose, /You chose: Mixed model for repeated measures \(MMRM\)/); assert.match(chose, /Every reading of each patient used, the patient the unit: 60 patients, 30 in A and 30 in B/);
    await runIt(p);
    const after = await text(p); await shot(p, 'mmrm-result'); clean(after, 'Result');
    assert.match(after, /At the last visit \(V4\), in 60 patients, score was higher in the B group than in the A group \(mean difference, B minus A: [\d.−-]+, 95% CI [\d.−-]+ to [\d.−-]+; Kenward-Roger t\([\d.]+\) = [\d.−-]+, P\s[=<]\s[\d.]+\)\. In the secondary analysis, the course of score over the 4 visits did not differ significantly between the groups \(group × visit interaction: F\(3, [\d.]+\) = [\d.]+, P = [\d.]+\)\./);
    assert.match(after, /Covariance over the visits: First-order autoregressive, AR\(1\), chosen before the run\./);
    assert.equal(await p.locator('#result [data-weaker]').count(), 0, 'listOnly: no "would have chosen"');
    const det = await details(p); await shot(p, 'mmrm-details');
    assert.match(det, /Covariance pattern\s*First-order autoregressive, AR\(1\) \(chosen before the run\)/); assert.match(det, /Patients per group/);
    const rep = await report(p); await shot(p, 'mmrm-report'); clean(rep, 'Report');
    assert.match(rep, /mixed model for repeated measures \(group × visit, the visit as categories, a first-order autoregressive, AR\(1\) covariance/); assert.doesNotMatch(rep, /ar\(1\)/);
    assert.doesNotMatch(rep, /Correlation with/); assert.equal(await p.locator('#report th.over', { hasText: 'Correlation' }).count(), 1, 'one heading over the correlations');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.8 an engine refusal: the spatial exponential pattern on visits that are not numbers is a whole-page alert ending with "Choose another test"', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, visitCols(), visitRoles, { readings: 'several', together: false });
    await pick(p, 'Mixed model for repeated measures (MMRM)');
    await choose(p, 'designTime', 'Visit'); await choose(p, 'designCovariance', 'exponential');
    await runIt(p); await shot(p, 'mmrm-refused');
    assert.ok(await headTop(p) < 260, 'no large gap above the heading: ' + await headTop(p));
    const at = await p.evaluate(() => { const e = document.querySelector('#result p.qerr[role="alert"]'); return e ? { text: e.textContent, focused: document.activeElement === e, tab: e.getAttribute('tabindex') } : null; });
    assert.ok(at, 'the refusal page is drawn: ' + (await text(p)).slice(0, 300));
    assert.equal(flat(at.text), 'No test was run: the spatial exponential pattern needs visits that are numbers, such as days.');
    assert.deepEqual({ tab: at.tab, focused: at.focused }, { tab: '-1', focused: true }, 'takes the focus (result.js change of job stats-g7-s1)');
    assert.deepEqual(await p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent)), ['Choose another test'], 'never a dead end');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.13 GLMM: the distribution and the trials column chosen on "You chose" (each tied to its check row), the site the unit, stated on Result and details', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [{ name: 'Site', cells: GB.groups.cluster }, { name: 'Treated', cells: GB.factors.treated }, { name: 'Moisture', cells: GB.x.x }, { name: 'Germinated', cells: GB.y }, { name: 'Sown', cells: GB.trials }],
      [{ role: 'id' }, { role: 'given' }, { role: 'covariate' }, { role: 'measure' }, {}], { readings: 'several', together: false });
    await pick(p, 'Generalised linear mixed model of counts or yes-or-no answers');
    await tied(p, 'designFamily', /Choose the distribution\./);
    assert.ok(await runWaits(p), 'Run test waits'); await shot(p, 'glmm-form'); await rowsHold(p); await plainBad(p);
    await choose(p, 'designFamily', 'binomial');
    await tied(p, 'designTrials', /Choose the column of the number of trials\./);
    await choose(p, 'designTrials', 'Sown');
    assert.match(await text(p), /Binomial distribution, logit link/);
    await runIt(p);
    const after = await text(p); await shot(p, 'glmm-result'); clean(after, 'Result');
    assert.match(after, /The odds of a success in yes were [\d.]+ times those in no, allowing for variation between the 12 sites \(95% CI [\d.]+ to [\d.]+; t\(\d+\) = [\d.]+, P = [\d.<]+\)\./);
    assert.match(after, /The group is tested by t on \d+ degrees of freedom \(between-within/); assert.doesNotMatch(after, /Wald|z = /);
    assert.match(after, /Generalised linear mixed model, binomial distribution, logit link, chosen before the run\./);
    assert.equal(after.split(/chosen before the run/i).length, 2, 'once'); assert.equal(after.split('(log scale)').length, 2, 'once, on the table heading');
    const det = await details(p); await shot(p, 'glmm-details');
    assert.match(det, /Distribution\s*Binomial, logit link \(chosen before the run\)/); assert.match(det, /Sites\s*12/);
    const rep = await report(p); await shot(p, 'glmm-report'); clean(rep, 'Report');
    assert.match(rep, /generalised linear mixed model \(binomial distribution, logit link, chosen before the data\)/); assert.match(rep, /between-within degrees of freedom/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.7 random slopes: the slopes the design justifies shown on "You chose", rung 1 reached and said, the ladder listed; 20 subjects', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [{ name: 'Subject', cells: SL.s }, { name: 'Group', cells: SL.g }, { name: 'Dose', cells: SL.x1 }, { name: 'Hour', cells: SL.x2 }, { name: 'Response', cells: SL.y }],
      [{ role: 'id' }, { role: 'given' }, { role: 'covariate' }, { role: 'covariate' }, { role: 'measure' }], { readings: 'several', together: false });
    await pick(p, 'Mixed model with random slopes and a planned simplification ladder');
    const chose = await text(p); await shot(p, 'ladder-form');
    assert.match(chose, /Random slopes for each subject: Dose, Hour/);
    await runIt(p);
    const after = await text(p); await shot(p, 'ladder-result'); clean(after, 'Result');
    assert.match(after, /The planned random structure was fitted, across 20 subjects\./); assert.doesNotMatch(after, /\brung/i);
    assert.doesNotMatch(after, /Random structure/, 'the steps table only in the details while step 1 is used');
    const cells = await p.$$eval('#result .rtab.mx tbody tr:first-child > *', es => es.filter(e => !e.closest('details')).map(e => ({ t: e.textContent, ws: getComputedStyle(e).whiteSpace, h: e.getBoundingClientRect().height })));
    for (const c of cells) assert.equal(c.ws, 'nowrap', 'one line: ' + c.t);
    assert.ok(cells.every(c => c.h < 40), 'the first row on one line: ' + JSON.stringify(cells));
    assert.match(after, /Response was higher in the trt group than in the ctl group \(mean difference, trt minus ctl: [\d.−-]+, 95% CI [\d.−-]+ to [\d.−-]+; Kenward-Roger t\([\d.]+\) = [\d.−-]+, P\s[=<]\s[\d.]+\)\./);
    const det = await details(p); await shot(p, 'ladder-details');
    assert.match(det, /Step used\s*1 of \d/); assert.match(det, /Step\s+Random structure\s+Outcome/); assert.match(det, /Subjects\s*20/); assert.doesNotMatch(det, /\brung/i);
    const rep = await report(p); await shot(p, 'ladder-report'); clean(rep, 'Report');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.8 a covariate that changes from visit to visit: a whole-page refusal that names it and leads to "Choose another test" (MMRM takes baseline covariates only)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const cols = visitCols(); cols[2] = { name: 'Dose', cells: MM.y.map((_, i) => String(i % 3)) };
    const { ctx, p, errors } = await open(b, cols, visitRoles, { readings: 'several', together: false });
    await pick(p, 'Mixed model for repeated measures (MMRM)');
    await choose(p, 'designTime', 'Visit');
    const at = await p.evaluate(() => { const e = document.querySelector('#result [data-cannot][role="alert"]'); return e ? { text: e.textContent, focused: document.activeElement === e } : null; });
    assert.ok(at, 'the refusal page: ' + (await text(p)).slice(0, 400));
    assert.equal(flat(at.text), 'Needs covariates measured once for each subject, before the first visit, and Dose changes from visit to visit.'); assert.equal(at.focused, true);
    assert.deepEqual(await p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent)), ['Choose another test']);
    await shot(p, 'mmrm-covariate-refused'); assert.ok(await headTop(p) < 260, 'no large gap above the heading');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.13 a GLMM with the holder the unit and several rows of one subject: a whole-page refusal leading to "Choose another test" (until row 7.15)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const plot = [], subj = [], grp = [], y = [];
    for (let h = 0; h < 6; h++) for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) { plot.push('p' + h); subj.push('s' + h + s); grp.push(h % 2 ? 'B' : 'A'); y.push((h + s + k) % 5); }
    const { ctx, p, errors } = await open(b, [{ name: 'Plot', cells: plot }, { name: 'Plant', cells: subj }, { name: 'Treatment', cells: grp }, { name: 'Count', cells: y }],
      [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'holder', readings: 'several' });
    await pick(p, 'Generalised linear mixed model of counts or yes-or-no answers');
    await choose(p, 'designFamily', 'poisson');
    const at = await p.evaluate(() => { const e = document.querySelector('#result [data-cannot][role="alert"]'); return e ? { text: e.textContent, focused: document.activeElement === e } : null; });
    assert.ok(at, 'the refusal page: ' + (await text(p)).slice(0, 400));
    assert.equal(flat(at.text), 'Needs one row for each subject, and in your design several subjects share a plot. This model takes one level of grouping.'); assert.equal(at.focused, true);
    assert.ok(await headTop(p) < 260, 'no large gap above the heading');
    assert.deepEqual(await p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent)), ['Choose another test']);
    await shot(p, 'glmm-holder-refused');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.8 MMRM with visits that are numbers (days 1 to 4): the figure is drawn, each group its own line pattern, marker and end label, ticks at the visits observed', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const cols = visitCols(); cols[3] = { name: 'Day', cells: MM.visit.map(v => String(v).replace(/\D/g, '')) };
    const { ctx, p, errors } = await open(b, cols, visitRoles, { readings: 'several', together: false });
    await pick(p, 'Mixed model for repeated measures (MMRM)');
    await choose(p, 'designTime', 'Day'); await runIt(p);
    await p.waitForSelector('#result figure.rfig svg'); await shot(p, 'mmrm-figure');
    const f = await p.evaluate(() => { const s = document.querySelector('#result figure.rfig svg'); return { dash: s.querySelectorAll('[stroke-dasharray]').length, text: [...s.querySelectorAll('text')].map(t => t.textContent.trim()) }; });
    assert.ok(f.dash >= 1, 'the second group dashed');
    for (const t of ['A', 'B', '1', '2', '3', '4']) assert.ok(f.text.includes(t), t + ' on the figure: ' + f.text.join('|'));
    assert.match(flat(await p.textContent('#result figure.rfig figcaption')), /Estimated mean of score of each group at each visit, from the model \(n = 60 patients\)\./);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
