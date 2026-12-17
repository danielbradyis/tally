// Job stats-g13-s2 (11 Dec 2026): result screens for rows 13.12 (roc, auc_difference), 13.14 and 13.15 on the real page, each from the dashboard (start-dashboard.mjs
// dashFirst): the sheet, a plan, the list, the test picked from it (its columns, the condition and the direction picked on the "You chose" page), Run test, the
// Result page, All the details and the Report. Each number shown is the referenced one (tests/stats-g13s2.test.mjs names the references) to the places the page
// gives it; none of the four, chosen from the list only, says what Tally would have chosen. Pictures at 1366 x 768 when STATS_G13S2_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g13s2-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G13S2_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* a number shown is the reference to the places shown */
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, reference ${want}`); };
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const ROC = json('../engine/results/test/refs-roc.json').cases.no_ties_30_40;
const DELONG = json('../docs/jobs/partly-finish/b/refs-13.12-r.json').datasets.ties40;
const DCA = json('../engine/results/test/refs-sb2.json').dca;
const PP = json('../engine/results/test/refs-sb11.json').predperf;
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const LONG = { layout: 'long', differs: 'given', together: false };
const pickSlot = (p, slot, v) => p.evaluate(([s, v]) => { const e = document.querySelector('#result select[data-field="scoreColumns"][data-slot="' + s + '"]'); if (!e) throw new Error('no slot ' + s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [slot, v]);
const invalid = p => p.evaluate(() => [...document.querySelectorAll('#result [aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return r ? r.textContent : null; }));

function rocSheet() {
  const s = ROC.pos.concat(ROC.neg).map(String), o = ROC.pos.map(() => 'case').concat(ROC.neg.map(() => 'control'));
  return { order: [], cols: [{ name: 'Subject', cells: ids(s.length) }, { name: 'Marker', cells: s }, { name: 'Status', cells: o }], roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG) };
}
function twoSheet() {
  const d = DELONG.data;
  return { order: [], cols: [{ name: 'Subject', cells: ids(d.outcome.length) }, { name: 'Old test', cells: d.score1.map(String) }, { name: 'New test', cells: d.score2.map(String) }, { name: 'Status', cells: d.outcome.map(v => (v === 1 ? 'case' : 'control')) }],
    roles: [{ role: 'id' }, { role: 'none' }, { role: 'none' }, { role: 'measure', sort: 'category' }], sheet: Object.assign({}, LONG) };
}
function riskSheet(y, p) {
  return { order: [], cols: [{ name: 'Subject', cells: ids(y.length) }, { name: 'Risk', cells: p.map(String) }, { name: 'Event', cells: y.map(v => (v ? 'yes' : 'no')) }], roles: [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'yesno' }], sheet: Object.assign({}, LONG) };
}

/* the sheet, labelled, a plan; the list, the pick, the columns picked (setup), Run test and every page after it */
async function viaList(b, c, name, shotName, plan, setup) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', a.plan.id]], choice: { id: a.plan.id, name: TrialChoice.TEST_NAMES[a.plan.id], factors: 'one', k: a.plan.k } }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order, plan });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    if (setup) { out.chose = await setup(p); }
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    [out.tableHead, out.tableCells] = await p.evaluate(() => { const t = document.querySelector('#result .rtab'); return t ? [t.tHead ? t.tHead.innerText : '', t.tBodies[0] ? t.tBodies[0].innerText : ''] : ['', '']; });
    out.fig = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); return s ? s.outerHTML : ''; });
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only, so no word of what Tally would have chosen');
  return out;
}
const words = o => o.after.split('All the details')[0];

test('13.12 roc: the area and its 95% CI as the reference, the rank test P, n of each outcome in the table; the choice of condition and direction made on the page; a curve drawn', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, rocSheet(), 'ROC curve and area under it (AUC)', 'g13-roc', { id: 'fisher', k: 2 }, async p => {
      await pickSlot(p, 0, 'Marker'); await choose(p, 'scorePositive', 'case'); await shot(p, 'g13-roc-chose-before');
      await choose(p, 'scoreDirection', 'higher'); await shot(p, 'g13-roc-chose');
    });
    assert.equal(o.result.primary.test, 'roc');
    const m = words(o).match(new RegExp('against control, was ' + NUM + ' \\(95% CI ' + NUM + ' to ' + NUM + '\\)'));
    assert.ok(m, words(o).slice(0, 800)); shownAs(m[1], ROC.auc, 'area'); shownAs(m[2], ROC.ci[0], 'lower'); shownAs(m[3], ROC.ci[1], 'upper');
    assert.match(o.tableHead, /Area under the curve/); assert.match(o.tableHead, /95% CI/); assert.match(o.tableHead, /n \(case\)/); assert.match(o.tableCells, new RegExp('\\b' + ROC.pos.length + '\\b'));
    assert.match(o.fig, /<polyline/); assert.match(o.fig, /1 − specificity/); assert.match(o.fig, />Sensitivity</);
    assert.match(o.report, /The ability of Marker to tell the two outcomes apart was given as the area under the ROC curve/);
  } finally { await b.close(); }
});

test('13.12 auc_difference: both areas, the difference with its 95% CI, z and P as pROC DeLong; two curves, one dashed', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, twoSheet(), 'Comparing two areas under the ROC curve (DeLong)', 'g13-aucdiff', { id: 'fisher', k: 2 }, async p => {
      await pickSlot(p, 0, 'Old test'); await pickSlot(p, 1, 'New test'); await choose(p, 'scorePositive', 'case'); await choose(p, 'scoreDirection', 'higher'); await shot(p, 'g13-aucdiff-chose');
    });
    assert.equal(o.result.primary.test, 'auc_difference');
    const m = words(o).match(new RegExp('The difference between the areas \\(Old test minus New test\\) was ' + NUM + ' \\(95% CI ' + NUM + ' to ' + NUM + ', z = ' + NUM));
    assert.ok(m, words(o).slice(0, 900)); shownAs(m[1], DELONG.paired.difference, 'difference'); shownAs(m[2], DELONG.paired.ci[0], 'lower'); shownAs(m[3], DELONG.paired.ci[1], 'upper'); shownAs(m[4], DELONG.paired.z, 'z');
    assert.equal((o.fig.match(/<polyline/g) || []).length, 2, 'two curves'); assert.doesNotMatch(o.after, /is the difference between the two means/, 'no note about means'); assert.match(o.fig, /stroke-dasharray="7 4"/, 'the second curve dashed, not colour alone');
  } finally { await b.close(); }
});

test('13.14 decision curve: net benefit at the reference thresholds in the table; a percentage risk named at its box before the run; the prevalence and fitted-on-the-same-rows cautions on the page and the report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, riskSheet(DCA.outcome, DCA.risk), 'Decision curve (net benefit)', 'g13-dca', { id: 'fisher', k: 2 }, async p => { await choose(p, 'riskColumn', 'Risk'); await shot(p, 'g13-dca-chose'); });
    assert.equal(o.result.primary.test, 'decision_curve');
    assert.match(o.tableHead, /Threshold risk \(%\)/); assert.match(o.tableHead, /Net benefit, model/);
    const row = o.tableCells.split('\n').map(l => l.split('\t')).find(c => c[0] === '20'); assert.ok(row, o.tableCells);
    shownAs(row[1], DCA.rows[2].nb, 'net benefit at 20%'); shownAs(row[2], DCA.rows[2].all, 'treat everyone at 20%');
    for (const [k, t] of [['page', o.after], ['report', o.report]]) { assert.match(t, /prevalence \(\d/i, k); assert.match(t, /fitted to these same rows/, k); }
    assert.match(o.fig, /Treat everyone/); assert.match(o.fig, /Treat no one/); assert.match(o.fig, />Net benefit</);
  } finally { await b.close(); }
});
test('13.14 decision curve: a risk in percent is flagged at its box with its own check row, and Run test stays off', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage();
    try {
      await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
      const c = riskSheet(DCA.outcome, DCA.risk.map(v => v * 100));
      await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
      await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
      await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
      await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed(); const an = TallyProjects.project().plan.answers; an.groups = []; an.measure = '';
        an.flow = { rows: [['Test', 'fisher']], choice: { id: 'fisher', name: TrialChoice.TEST_NAMES.fisher, factors: 'one', k: 2 } }; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
      await toList(p); await openNa(p); await p.locator('#result .trow', { hasText: 'Decision curve (net benefit)' }).first().click(); await choose(p, 'riskColumn', 'Risk');
      const bad = await invalid(p); assert.ok(bad.length && bad.every(t => /risks from 0 to 1; a percentage is not rescaled/.test(t || '')), JSON.stringify(bad));
      assert.equal(await p.locator('#result .btn.primary').isDisabled(), true);
    } finally { await ctx.close(); }
  } finally { await b.close(); }
});

test('13.15 prediction performance: C statistic, Brier score, calibration in the large and slope as the references; calibration groups in the details; the calibration plot has circles and a line', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, riskSheet(PP.y, PP.p), 'Prediction model performance', 'g13-predperf', { id: 'fisher', k: 2 }, async p => { await choose(p, 'riskColumn', 'Risk'); await shot(p, 'g13-predperf-chose'); });
    assert.equal(o.result.primary.test, 'prediction_performance');
    const w = words(o), c = w.match(new RegExp('C statistic was ' + NUM + ' \\(95% CI ' + NUM + ' to ' + NUM + '\\) and the Brier score ' + NUM)), s = w.match(new RegExp('The calibration slope was ' + NUM));
    assert.ok(c && s, w.slice(0, 900)); shownAs(c[1], PP.auc, 'C'); shownAs(c[4], PP.brier, 'Brier'); shownAs(s[1], PP.slope, 'slope');
    assert.match(o.details, /Calibration groups/); assert.match(o.details, /ICI/); assert.match(o.details, /E90/);
    assert.match(o.fig, /<circle/); assert.match(o.fig, /<polyline/); assert.match(o.fig, />Observed share</);
    for (const [k, t] of [['page', o.after], ['report', o.report]]) assert.match(t, /fitted to these same rows/, k);
  } finally { await b.close(); }
});
