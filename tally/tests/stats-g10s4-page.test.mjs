// Job stats-g10-s4 (13 Dec 2026): result screens for rows 10.15 (benchmark_dose), 10.16 (parallelline, sloperatio) and 10.19 (drug_synergy) on the real page, each from the dashboard
// (start-dashboard.mjs dashFirst): the sheet, a plan, the list, the test picked from it (the columns, or the rows typed, on the "You chose" page), Run test, the Result page, All the details and the Report.
// Each number shown is the engine's own; the Result page and the Report draw the same figure and say the same sentences. Screenshots (1366x768) go to STATS_G10S4_SHOTS when set.
// Run from tally/: node build.mjs && node --test tests/stats-g10s4-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { load } from '../engine/results/index.mjs';
const A = await load();
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s4/datasets.json', import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G10S4_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => (/[,"]/.test(x.cells[r]) ? '"' + x.cells[r].replace(/"/g, '""') + '"' : x.cells[r])).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const waitOpt = (p, field, v) => p.waitForSelector('#result [data-field="' + field + '"] option[value="' + v + '"]', { state: 'attached', timeout: 8000 });
const attrs = (svg, name) => [...svg.matchAll(new RegExp(name + '="([^"]*)"', 'g'))].map(m => m[1]);
const LONG = { layout: 'long', differs: 'given', together: false };
const none = { role: 'none' };
const col = (name, cells) => ({ name, cells: cells.map(v => (v === null ? '' : String(v))) });
const sheetOf = cols => ({ order: [], cols, roles: cols.map((c, i) => (i === 1 ? { role: 'measure' } : none)), sheet: Object.assign({}, LONG) });
const plainSheet = () => sheetOf([col('Sample', ['a', 'b', 'c']), col('Value (units)', ['1', '2', '3'])]);
async function viaList(b, c, name, shotName, setup) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
      an.flow = { rows: [['Test', 'fisher']], choice: { id: 'fisher', name: TrialChoice.TEST_NAMES.fisher, factors: 'one', k: 2 } }; TallyProjects.save(); },
    { roles: c.roles, sheet: c.sheet, order: c.order });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: name }).first().click();
    out.chose = await setup(p); await p.waitForTimeout(150); await shot(p, shotName + '-chose');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 8000 }).catch(async e => { console.log('DUMP', await p.evaluate(() => document.querySelector('#result').innerText.slice(-700))); throw e; }); await hideMsg(p);
    out.afterRaw = await p.evaluate(() => document.querySelector('#result').innerText); out.after = flat(out.afterRaw); await shot(p, shotName);
    out.tables = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].map(t => ({ head: [...t.tHead.querySelectorAll('th')].map(h => h.innerText.trim()), rows: [...t.tBodies[0].rows].map(r => [...r.cells].map(x => x.innerText.trim())) })));
    out.fig = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); return s ? s.outerHTML : ''; });
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    out.overflow = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].map(t => t.scrollWidth - t.clientWidth));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportSvg = await p.evaluate(() => { const s = document.querySelector('#report svg[role="img"]'); return s ? s.outerHTML : ''; }); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors'); assert.ok(out.overflow.every(n => n <= 1), name + ': no Result table runs wider than its box ' + JSON.stringify(out.overflow));
  assert.doesNotMatch(out.report, /kept alone|were housed/, name + ': never the housing sentence'); assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only');
  assert.doesNotMatch(out.after + out.details + out.report, /housed|\bDied\b|Oscail Office/i, name + ': no housing words, no Died row, never "Oscail Office"');
  assert.doesNotMatch(out.after + out.details + out.report, /[–—]/, name + ': no dash');
  assert.match(out.details, /Unit\s*(Group|Reading|Well)/, name + ': its own unit row in the details');
  const lead = out.afterRaw.split('Result')[1].split(/\n/).map(x => x.trim()).filter(x => /^[A-Z].*\.$/.test(x) && x.length > 60);
  assert.ok(lead.length > 0 && lead.slice(0, 2).every(t => flat(out.report).includes(flat(t))), name + ': the Result lead sentences are the Report sentences ' + JSON.stringify(lead.slice(0, 2)));
  const sig = svg => ['data-bmd', 'data-bmdl', 'data-bmdu', 'data-slope', 'data-score', 'data-y'].map(a => attrs(svg, a).join(',')).join('|');
  assert.equal(sig(out.reportSvg), sig(out.fig), name + ': the same figure on the Report'); assert.ok(sig(out.fig).replace(/\|/g, '').length > 5, name + ': the figure carries its values');
  return out;
}
const go = async (name, c, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, setup); } finally { await b.close(); } };
const D2 = D;

test('10.15 benchmark_dose: counts of animals affected; the benchmark response typed on the page; the BMD and its limits are the engine\'s and the lines of the figure sit at the table\'s values', { skip: !chromium }, async () => {
  const g = D2.benchmark_dose.quantal_a.groups, eng = A.benchmark_dose({ groups: g }, { bmr: 0.1 });
  const o = await go('Benchmark dose', sheetOf([col('Dose (mg/kg)', g.map(x => x.dose)), col('Animals', g.map(x => x.n)), col('Affected', g.map(x => x.affected))]), async p => {
    await choose(p, 'bdKind', 'quantal'); await choose(p, 'bdBmr', '0.1'); await choose(p, 'bdDose', 'Dose (mg/kg)'); await waitOpt(p, 'bdN', 'Animals'); await choose(p, 'bdN', 'Animals'); await choose(p, 'bdAffected', 'Affected'); return ''; }, 'g10s4-bmd');
  assert.equal(o.result.primary.test, 'benchmark_dose'); assert.deepEqual(o.tables[0].head, ['Quantity', 'Dose (mg/kg)']); assert.deepEqual(o.tables[1].head, ['Dose (mg/kg)', 'Subjects (n)', 'Affected (n)', 'Observed (%)', 'Fitted (%)']);
  const t = o.tables[0].rows; assert.equal(Number(t[1][1].replace(/,/g, '')), Number(eng.bmd.toPrecision(3))); assert.equal(Number(t[0][1]), Number(eng.bmdl.toPrecision(3))); assert.equal(Number(t[2][1]), Number(eng.bmdu.toPrecision(3)));
  for (const [k, v] of [['data-bmd', eng.bmd], ['data-bmdl', eng.bmdl], ['data-bmdu', eng.bmdu]]) assert.ok(Math.abs(Number(attrs(o.fig, k)[0]) - v) <= 1e-6 * v, k + ' in the browser equals the engine to 1e-6 (an iterative fit, Chromium and Node differ in the last digits)');
  assert.match(o.after, /The benchmark dose for an extra risk of 10% is 2\.01 mg\/kg, with a 90% confidence interval from 1\.09 to 3\.55 mg\/kg/); assert.match(o.after, /averaging several models/); assert.match(o.figcap, /5 groups, 250 subjects/);
});
test('10.16 parallelline and sloperatio: the standard chosen on the page; the potency, its limits and the validity checks are the engine\'s; a failed check is said in words and the lines drawn are the fitted ones', { skip: !chromium }, async () => {
  const asy = d => sheetOf([col('Prep', d.prep), col('Dose (ng)', d.dose), col('Response (AU)', d.response)]);
  const setup = async p => { await choose(p, 'alPrep', 'Prep'); await choose(p, 'alDose', 'Dose (ng)'); await choose(p, 'alResponse', 'Response (AU)'); await waitOpt(p, 'alStandard', 'S'); await choose(p, 'alStandard', 'S'); return ''; };
  const ok = await go('Parallel-line assay', asy(D2.assay.parallel_ok), setup, 'g10s4-parallel'), e1 = A.parallelline(D2.assay.parallel_ok, { standard: 'S', level: 0.95 });
  assert.equal(ok.result.primary.test, 'parallelline'); assert.deepEqual(ok.tables[0].head, ['Test to standard', 'Estimate', '95% CI']); assert.equal(Number(ok.tables[0].rows[0][1]), Number(e1.potency.toPrecision(3)));
  assert.deepEqual(ok.tables[1].head, ['Check', 'F', 'df', 'P', 'Result']); assert.ok(ok.tables[1].rows.every(r => r[4] === 'Passed')); assert.match(ok.after, /Preparation T is 1\.33 times as potent as the standard S/); assert.match(ok.after, /passed its validity checks/);
  assert.ok(attrs(ok.fig, 'data-slope').every(v => Math.abs(Number(v) - e1.slope.common) < 1e-12));
  const bad = await go('Parallel-line assay', asy(D2.assay.parallel_bad), setup, 'g10s4-parallel-bad'); assert.match(bad.after, /The assay failed parallelism, so the potency should not be relied on/); assert.ok(bad.tables[1].rows.some(r => r[4] === 'Failed'));
  const sr = await go('Slope-ratio assay', asy(D2.assay.slope_ok), setup, 'g10s4-slope'), e2 = A.sloperatio(D2.assay.slope_ok, { standard: 'S', level: 0.95 });
  assert.equal(sr.result.primary.test, 'sloperatio'); assert.equal(Number(sr.tables[0].rows[0][1]), Number(e2.potency.toPrecision(3))); assert.deepEqual(attrs(sr.fig, 'data-slope').map(Number), [e2.slope.standard, e2.slope.test]);
});
test('10.19 drug_synergy: inhibition chosen on the page and the drugs named; the four scores and their cell counts are the engine\'s; every square of the figure carries its table score', { skip: !chromium }, async () => {
  const rows = D2.drug_synergy.grid_syn, eng = A.drug_synergy({ rows }, {});
  const o = await go('Drug synergy', sheetOf([col('Drug A (uM)', rows.map(r => r.doseA)), col('Drug B (nM)', rows.map(r => r.doseB)), col('Inhibition (%)', rows.map(r => r.response))]), async p => {
    await choose(p, 'dsResponseIs', 'inhibition'); await choose(p, 'dsA', 'Drug A (uM)'); await choose(p, 'dsB', 'Drug B (nM)'); await choose(p, 'dsResponse', 'Inhibition (%)'); await choose(p, 'dsNameA', 'Alpha'); await choose(p, 'dsNameB', 'Beta'); return ''; }, 'g10s4-synergy');
  assert.equal(o.result.primary.test, 'drug_synergy'); assert.deepEqual(o.tables[0].head, ['Reference model', 'Mean score (points)', 'Combinations (n)']);
  ['bliss', 'hsa', 'loewe', 'zip'].forEach((m, i) => { assert.equal(Number(o.tables[0].rows[i][1].replace('−', '-')), Number(eng.summary[m].mean.toFixed(2))); assert.equal(Number(o.tables[0].rows[i][2]), eng.summary[m].cells); });
  const sc = attrs(o.fig, 'data-score').map(Number), want = []; for (const m of ['bliss', 'hsa', 'loewe', 'zip']) for (const c of eng.cells) if (c[m] && Number.isFinite(c[m].score)) want.push(c[m].score);
  assert.equal(sc.length, want.length, 'squares with a score'); sc.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1e-6 * Math.max(1, Math.abs(want[i])), 'score ' + i + ': ' + v + ' vs ' + want[i])); assert.match(o.after, /Across 25 combinations of Alpha and Beta/); assert.match(o.figcap, /25 combinations of Alpha and Beta/);
});
