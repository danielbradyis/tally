// Job stats-g7-s1 (10 Dec 2026): the screens of several values from each unit (rows 7.1, 7.2, 7.5, 7.9, 7.10, 7.12, 7.17; families/perunit.js and
// families/mixedmodels.js) on the real page, from the dashboard (start-dashboard.mjs dashFirst): a long sheet labelled as the right panel would, the
// list of tests, a pick from it, the "You chose" page and its fields (the time column, the value for each subject, the slope, each tied to its check
// row), Run test, the Result page, All the details and the Report. A test only ever picked from the list is never set against Tally's choice. The
// refusal of averaging across a factor that varies inside a unit (7.17) is a whole-page alert that takes the focus and ends with "Choose another test".
// The data are the engine tests' reference cases (refs-ladder.json, refs-mixed.json, refs-batch3.json, refs-geeslope.json). Pictures at 1366 x 768
// when STATS_G7S1_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g7s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const SHOTS = process.env.STATS_G7S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const json = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const CAGES = json('../docs/jobs/partly-finish/c/refs/refs-ladder.json').cages.data;
const MIXED = json('../engine/results/test/refs-mixed.json');
const AUC1 = json('../engine/results/test/refs-batch3.json').cases.find(c => c.id === '7.2.auc.1').args;
const GEE2 = json('../engine/results/test/refs-geeslope.json').cases.find(c => c.id === 'binary_two_groups');
const EM = String.fromCharCode(0x2014);
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-');
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
/* a CSV from columns [{ name, cells }] */
const csvOf = cols => [cols.map(c => c.name).join(',')].concat(cols[0].cells.map((_, i) => cols.map(c => (c.cells[i] === null || c.cells[i] === undefined ? '' : String(c.cells[i]))).join(','))).join('\n') + '\n';
/* the sheet labelled as the right panel would (roles in column order, the sheet's own answers); a plan whose test (Welch) is not one of these */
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
const runIt = async p => { await p.locator('#result .btn.primary').click(); await p.waitForSelector('#result .rcols, #result [data-refused]', { timeout: 90000 }); await hideMsg(p); };
const choose = async (p, field, value) => { await p.selectOption(`#result select[data-field="${field}"]`, value); await hideMsg(p); };
const details = async p => { await p.click('#result details.alld > summary'); return text(p); };
const report = async p => { await p.evaluate(() => TallyApp.show('report'));
  await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 60000 });
  return flat(await p.evaluate(() => document.querySelector('#report').innerText)); };
/* every screen: no "would have chosen" (listOnly), no long dash, no "block" in what this job wrote */
const clean = (s, what) => { assert.doesNotMatch(s, /Tally would have chosen|The list put/, what); assert.doesNotMatch(s, /\{(hs|ws|h|w)\}/, what + ': no placeholder left'); assert.ok(!s.includes(EM), what + ': no long dash'); };

test('7.1 cluster summary of larvae in cages: one mean per cage, n = 12 cages, the P of R lm on the cage means; details and Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [{ name: 'Cage', cells: CAGES.cage }, { name: 'Treatment', cells: CAGES.trt }, { name: 'Weight (mg)', cells: CAGES.y }],
      [{ role: 'holder' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'holder' });
    assert.match(await text(p), /Cluster summary \(one mean per holder\)/);
    await p.locator('#result .trow', { hasText: 'Cluster summary (one mean per holder)' }).first().evaluate(e => e.scrollIntoView({ block: 'center' })); await shot(p, 'list');
    await pick(p, 'Cluster summary (one mean per holder)');
    const chose = await text(p); await shot(p, 'cluster-form');
    assert.match(chose, /You chose: Cluster summary \(one mean per holder\)/); assert.match(chose, /One mean for each cage/);
    await runIt(p);
    const after = await text(p); await shot(p, 'cluster-summary'); clean(after, 'Result');
    assert.match(after, /With one mean for each cage \(12 cages\), weight was [\d.]+ mg (higher|lower) in B than in A/);
    assert.match(after, /t\(10\) = -?[\d.]+, P = 0\.0193/);
    assert.match(after, /The cages held from 3 to 6 rows, so their means are not equally exact; each counts the same\./);
    assert.equal(await p.locator('#result [data-weaker]').count(), 0, 'listOnly: no "would have chosen"');
    const det = await details(p); await shot(p, 'cluster-details');
    assert.match(det, /Rows per cage\s*3 to 6/); assert.match(det, /Each cage the same/);
    const rep = await report(p); await shot(p, 'cluster-report'); clean(rep, 'Report');
    assert.match(rep, /cluster summary: one mean for each cage, each counting the same, compared by least squares \(Hayes and Moulton 2017\)/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.17 by-participant averaging refused: a whole-page alert that takes the focus, names the count, and offers "Choose another test"', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ids = [], grp = [], y = [], add = (i, g, v) => { ids.push(i); grp.push(g); y.push(v); };
    ['p1', 'p2', 'p3'].forEach((q, i) => [1, 2, 3].forEach(k => add(q, 'A', 10 + i + k / 10)));
    ['p4', 'p5', 'p6'].forEach((q, i) => [1, 2, 3].forEach(k => add(q, 'B', 12 + i + k / 10)));
    ['p7', 'p8'].forEach((q, i) => { add(q, 'A', 11 + i); add(q, 'B', 13 + i); add(q, 'A', 11.5 + i); });
    const { ctx, p, errors } = await open(b, [{ name: 'Participant', cells: ids }, { name: 'Condition', cells: grp }, { name: 'Score', cells: y }],
      [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], { readings: 'several', together: false });
    await pick(p, 'Cluster summary (one mean per holder)');
    await runIt(p); await shot(p, 'averaging-refused');
    const at = await p.evaluate(() => { const e = document.querySelector('#result [data-refused]'); return e ? { role: e.getAttribute('role'), tab: e.getAttribute('tabindex'), focused: document.activeElement === e, text: e.textContent } : null; });
    assert.ok(at, 'the refusal page is drawn: ' + (await text(p)).slice(0, 300));
    assert.deepEqual({ role: at.role, tab: at.tab, focused: at.focused }, { role: 'alert', tab: '-1', focused: true });
    assert.equal(flat(at.text), 'No test was run: 2 of the 8 subjects were measured in more than one group, so averaging each one\u2019s rows would mix the groups; use a paired or repeated-measures test, which compares the groups within each subject.' /* the plan's own word for its units */);
    assert.deepEqual(await p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent)), ['Choose another test'], 'never a dead end');
    /* fix 5: drawn as the list's refusal: the test named as the title, plain ink (not red), at the readable width of the "You chose" block */
    const look = await p.evaluate(() => { const e = document.querySelector('#result [data-refused]'), c = e.closest('.chosen'), ink = getComputedStyle(document.documentElement).getPropertyValue('--nl-red');
      return { title: c && c.querySelector('h2').textContent, colour: getComputedStyle(e).color, width: c ? c.getBoundingClientRect().width : 9999, red: ink }; });
    assert.equal(look.title, 'You chose: Cluster summary (one mean per holder)');
    assert.ok(look.width <= 46 * 16 + 1, 'readable width: ' + look.width);
    const rgb = look.colour.match(/\d+/g).map(Number); assert.ok(!(rgb[0] > 150 && rgb[1] < 100 && rgb[2] < 100), 'not red: ' + look.colour);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.2 area under the curve: the time column and the value for each subject chosen on "You chose" (field tied to its check row), stated on the Result, details and Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [{ name: 'Subject', cells: AUC1.subject }, { name: 'Group', cells: AUC1.group }, { name: 'Time (h)', cells: AUC1.time }, { name: 'Glucose (mmol/L)', cells: AUC1.value }],
      [{ role: 'id' }, { role: 'given' }, {}, { role: 'measure' }], { readings: 'several', together: false });
    await pick(p, 'Area under the curve per subject');
    const sel = '#result select[data-field="designTime"]', bad = await p.getAttribute(sel, 'aria-describedby');
    assert.equal(await p.getAttribute(sel, 'aria-invalid'), 'true', 'no time chosen yet');
    assert.ok(bad && await p.locator('#' + bad).count() === 1, 'the field names its check row');
    assert.match(await p.locator('#' + bad).innerText(), /Choose the column of the times\./);
    assert.ok(await p.evaluate(() => { const x = [...document.querySelectorAll('#result button')].find(e => e.textContent === 'Run test'); return !x || x.disabled; }), 'Run test waits');
    await shot(p, 'auc-form');
    await choose(p, 'designTime', 'Time (h)'); await choose(p, 'designSummary', 'incremental');
    assert.equal(await p.getAttribute(sel, 'aria-invalid'), null);
    assert.match(await text(p), /One area above the first reading for each subject/);
    await runIt(p);
    const after = await text(p); await shot(p, 'auc'); clean(after, 'Result');
    assert.match(after, /With one value for each subject, the area above the first reading was [\d.]+ mmol\/L·h (larger|smaller) in B than in A/);
    assert.match(after, /Welch's t\([\d.]+\) = [\d.]+, P = 0\.009/);
    /* fix 12: no note that repeats the option's own label under Checks */
    assert.doesNotMatch(after, /The area above the first reading is signed/);
    const det = await details(p); assert.match(det, /Value for each subject\s*Area above the first reading/); await shot(p, 'auc-details');
    const rep = await report(p); clean(rep, 'Report'); assert.match(rep, /the signed area above the first reading of each subject \(Matthews et al\. 1990\)/); await shot(p, 'auc-report');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.5 linear mixed model of the change over time: Kenward-Roger, the slope left out as chosen, and a singular fit named plainly', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = MIXED.C.data;
    const { ctx, p, errors } = await open(b, [{ name: 'Subject', cells: d.s }, { name: 'Group', cells: d.g }, { name: 'Visit', cells: d.t }, { name: 'Score', cells: d.y }],
      [{ role: 'id' }, { role: 'given' }, {}, { role: 'measure' }], { readings: 'several', together: false });
    await pick(p, 'Linear mixed model of the change over time');
    /* fix 14: a check row tied to a field is read out (role alert) */
    assert.deepEqual(await p.$$eval('#result [id^="mm-chk-"]', es => es.map(e => e.getAttribute('role'))).then(r => [r.length > 0, r.every(x => x === 'alert')]), [true, true], 'the mm-chk rows carry role=alert');
    await choose(p, 'designTime', 'Visit'); await choose(p, 'designSlope', 'no'); await shot(p, 'growth-form');
    assert.match(await text(p), /Each subject has its own slope/);
    await runIt(p);
    const after = await text(p); await shot(p, 'growth'); clean(after, 'Result');
    assert.match(after, /The course of score across the 3 time points did not differ significantly between the groups \(group × time interaction: F\(2, 16\) = [\d.]+, P = [\d.]+; Kenward-Roger\)\. The model used 10 subjects \(5 in x and 5 in y\)/);
    assert.match(after, /group × time interaction: F\(2, 16\) = [\d.]+, P = 0\.99[\d]*; Kenward-Roger\)/);
    assert.match(after, /The fit is singular: the variance between subjects was estimated as zero\. The model was kept as planned\./);
    assert.match(after, /Variance components/);
    /* fix 3 and 4: each group its own line pattern and marker and its name at the line's end; the x ticks at the visits observed (1, 2, 3), never 1.5 */
    const fig = await p.evaluate(() => { const g = document.querySelector('#result figure svg');
      return g && { dash: [...g.querySelectorAll('polyline')].map(e => e.getAttribute('stroke-dasharray') || ''), texts: [...g.querySelectorAll('text')].map(e => e.textContent),
        marks: [...g.querySelectorAll('circle, rect[width="8"]')].length }; });
    assert.ok(fig, 'the figure is drawn');
    assert.equal(new Set(fig.dash).size, 2, 'two line patterns: ' + fig.dash.join('|'));
    assert.ok(fig.texts.includes('x') && fig.texts.includes('y'), 'each line named at its end: ' + fig.texts.join('|'));
    assert.ok(fig.marks >= 6, 'a marker at each estimate');
    assert.ok(['1', '2', '3'].every(t => fig.texts.includes(t)) && !fig.texts.some(t => /^\d+\.5$/.test(t)), 'ticks at the visits: ' + fig.texts.join('|'));
    /* fix 10: the slope choice in plain yes or no words (the old "Not fitted" wording replaced) */
    const det = await details(p); assert.match(det, /Each subject has its own slope\s*No \(chosen before the run\)/); assert.doesNotMatch(det, /Slope for each subject\s*Not fitted/);
    /* fix 13: the row labels on the numbers' baseline and the CI cells on one line */
    assert.deepEqual(await p.evaluate(() => { const t = document.querySelector('#result .rtab.mm'), td = t && t.querySelector('tbody td'), th = t && t.querySelector('tbody th');
      return t && { wrap: getComputedStyle(td).whiteSpace, va: getComputedStyle(th).verticalAlign }; }), { wrap: 'nowrap', va: 'baseline' });
    const rep = await report(p); clean(rep, 'Report'); assert.match(rep, /Kenward and Roger 1997/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.9 the holder as a random effect: variance components, the ICC said once, n = 12 vials', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = MIXED.D.data;
    const { ctx, p, errors } = await open(b, [{ name: 'Vial', cells: d.h }, { name: 'Group', cells: d.g }, { name: 'Activity', cells: d.y }],
      [{ role: 'holder' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'holder' });
    await pick(p, 'Linear mixed model with the holder as a random effect (variance components and ICC)');
    await runIt(p);
    const after = await text(p); await shot(p, 'holders'); clean(after, 'Result');
    assert.match(after, /Activity was [\d.]+ higher in the drug group than in the ctrl group, allowing for variation between the 12 vials/);
    assert.match(after, /P = 0\.0019; Kenward-Roger\)/);
    assert.equal((after.match(/ICC 0\.42/g) || []).length, 1, 'the ICC said once on the Result');
    assert.match(after, /Between vials/); assert.match(after, /Residual/);
    /* fix 11: a space after the semicolon */
    assert.match(after, /to [\d.]+; t\([\d.]+\) = /);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.10 the fallback ladder on the cages: the planned model fitted at rung 1, said with the rung', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, [{ name: 'Cage', cells: CAGES.cage }, { name: 'Treatment', cells: CAGES.trt }, { name: 'Weight (mg)', cells: CAGES.y }],
      [{ role: 'holder' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'holder' });
    await pick(p, 'Mixed model with a planned fallback to one mean per holder');
    await runIt(p);
    const after = await text(p); await shot(p, 'ladder'); clean(after, 'Result');
    /* fix 7: the model used named plainly, never "rung" */
    assert.match(after, /The planned mixed model was fitted\./); assert.doesNotMatch(after, /rung/i);
    assert.match(after, /mean difference, B minus A: [\d.]+ mg/);
    /* one rung tried: the sentence names it, and the table gives the cages and rows of each group (no table of one rung: each fact once) */
    assert.match(after, /Group\s+Cages\s+Rows\s+A\s+6\s+\d+\s+B\s+6\s+\d+/); assert.doesNotMatch(after, /(Rung|Step)\s+Model\s+Outcome/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.12 GEE of the change over time of a yes-or-no answer: the ratio of odds ratios per unit of time, Mancl-DeRouen, n = subjects', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const d = GEE2.data;
    const { ctx, p, errors } = await open(b, [{ name: 'Subject', cells: d.subject }, { name: 'Group', cells: d.group }, { name: 'Day', cells: d.time }, { name: 'Responded', cells: d.y }],
      [{ role: 'id' }, { role: 'given' }, {}, { role: 'measure', sort: 'yesno' }], { readings: 'several', together: false });
    await pick(p, 'GEE of the change over time of a yes-or-no answer or a count');
    await choose(p, 'designTime', 'Day');
    assert.match(await text(p), /Answers yes or no/);
    await runIt(p);
    const after = await text(p); await shot(p, 'geeslope'); clean(after, 'Result');
    /* fix 6: the direction of each group in plain words, never the column's name inside the grammar */
    assert.match(after, /Across 20 subjects, the change over time in the odds of a yes did not differ significantly between the control and treated groups \(ratio of the change factors per unit of time, treated to control: [\d.]+/);
    assert.doesNotMatch(after, /odds of responded/i);
    assert.match(after, /P = 0\.84/);
    const det = await details(p); assert.match(det, /Mancl-DeRouen variance/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('7.9 the holder model refused when the unit of the design is the room above the cage: the room is named on the list and on the page (G7-S1 rulings)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const cage = [], room = [], grp = [], y = [];
    for (let h = 0; h < 8; h++) for (let k = 0; k < 3; k++) { cage.push('c' + h); room.push('r' + Math.floor(h / 2)); grp.push(h % 4 < 2 ? 'A' : 'B'); y.push(10 + h + k / 3); }
    const { ctx, p, errors } = await open(b, [{ name: 'Cage', cells: cage }, { name: 'Room', cells: room }, { name: 'Group', cells: grp }, { name: 'Weight (g)', cells: y }],
      [{ role: 'holder' }, { role: 'above' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'above' });
    await openNa(p);
    const row = p.locator('#result .trow', { hasText: 'Linear mixed model with the holder as a random effect (variance components and ICC)' }).first();
    assert.match(flat(await row.innerText()), /Needs the holder to be the unit, and in your design each room is the unit\./);
    await pick(p, 'Linear mixed model with the holder as a random effect (variance components and ICC)'); await shot(p, 'holders-refused');
    const after = await text(p); clean(after, 'refusal');
    assert.match(after, /each room is the unit/);
    assert.deepEqual(await p.evaluate(() => { const e = document.querySelector('#result [data-cannot]'); return e && { role: e.getAttribute('role'), focused: document.activeElement === e }; }), { role: 'alert', focused: true });
    assert.deepEqual(await p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent)), ['Choose another test'], 'never a dead end');
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

/* ---- fix round 1 (10 Dec 2026) ---- */
/* the science reviewer's finding-1 sheet: 6 cages, one mouse of each group in each cage, each mouse weighed 4 times */
function eachMouseCols() {
  const id = [], cage = [], g = [], y = []; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let c = 0; c < 6; c++) { const ce = rnd() * 2; for (let m = 0; m < 2; m++) { const me = rnd() * 3; for (let k = 0; k < 4; k++) { id.push('m' + c + m); cage.push('c' + c); g.push(m ? 'B' : 'A'); y.push((10 + ce + me + (m ? 0.8 : 0) + rnd() * 0.3).toFixed(3)); } } }
  return [{ name: 'Mouse', cells: id }, { name: 'Cage', cells: cage }, { name: 'Group', cells: g }, { name: 'Weight (g)', cells: y }];
}
const HOLDERS = 'Linear mixed model with the holder as a random effect (variance components and ICC)';

test('fix 1: the holder model refused for several readings of each mouse (each mouse the unit): the list line and the page name the mouse; fix 2: the cluster summary counts 12 mice', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const { ctx, p, errors } = await open(b, eachMouseCols(), [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'each', readings: 'several' });
    await openNa(p);
    const row = p.locator('#result .trow', { hasText: HOLDERS }).first();
    assert.match(flat(await row.innerText()), /Needs one row for each mouse, and yours have several; the cluster summary takes one mean for each\./);
    await pick(p, HOLDERS); await shot(p, 'holders-repeated-refused');
    const after = await text(p); clean(after, 'refusal');
    assert.match(after, /You chose: Linear mixed model with the holder as a random effect[^]*Needs one row for each mouse, and yours have several/);
    assert.deepEqual(await p.evaluate(() => { const e = document.querySelector('#result [data-cannot]'); return e && { role: e.getAttribute('role'), focused: document.activeElement === e }; }), { role: 'alert', focused: true });
    assert.deepEqual(await p.$$eval('#result .nextrow button.lnk', es => es.map(e => e.textContent)), ['Choose another test'], 'never a dead end');
    /* the cluster summary of the same sheet: the mouse is the unit, as the engine counts */
    await p.click('#result .nextrow button.lnk'); await p.waitForSelector('#result .trow'); await hideMsg(p);
    await pick(p, 'Cluster summary (one mean per holder)');
    assert.match(await text(p), /One mean for each mouse: 12 mice, 6 in A and 6 in B/);
    await runIt(p);
    /* the Result, details and Report use the sheet's plural, as "You chose" does: 12 mice, never "mouses" */
    const res = await text(p); assert.match(res, /With one mean for each mouse \(12 mice\)/); assert.match(res, /\bMice\b/);
    const det = await details(p); assert.match(det, /12 mice/); const rep = await report(p);
    for (const t of [res, det, rep]) { assert.doesNotMatch(t, /mouses/i); assert.doesNotMatch(t, /\{\w+\}/, 'no placeholder left'); }
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fix 2: the room above the cage is the unit on "You chose" for the cluster summary and the ladder, as in the result (4 rooms, not 8 cages)', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const cage = [], room = [], grp = [], y = [];
    for (let h = 0; h < 8; h++) for (let k = 0; k < 3; k++) { cage.push('c' + h); room.push('r' + Math.floor(h / 2)); grp.push(h % 4 < 2 ? 'A' : 'B'); y.push(10 + h + k / 3 + (h % 3) / 7); }
    const { ctx, p, errors } = await open(b, [{ name: 'Cage', cells: cage }, { name: 'Room', cells: room }, { name: 'Group', cells: grp }, { name: 'Weight (g)', cells: y }],
      [{ role: 'holder' }, { role: 'above' }, { role: 'given' }, { role: 'measure' }], { together: true, reached: 'above' });
    await pick(p, 'Cluster summary (one mean per holder)');
    assert.match(await text(p), /One mean for each room: 4 rooms, 2 in A and 2 in B/);
    await runIt(p); assert.match(await text(p), /With one mean for each room \(4 rooms\)/);
    await ctx.close(); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
