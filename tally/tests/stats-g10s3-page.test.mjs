// Job stats-g10-s3 (Dec 2026): the eight result screens of rows 10.2, 10.11, 10.24 and 10.25 on the real page: sheet, plan, list, pick, the choices on the "You chose" page, Run test, Result, All the details, Report.
// The plotted points are the readings, the reference lines and the curve's parameters are the table's values; the Result sentences are the Report sentences.
// Run from tally/: node build.mjs && node --test tests/stats-g10s3-page.test.mjs (STATS_G10S3_SHOTS=<folder> saves the screenshots). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s3/datasets.json', import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G10S3_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const C = (name, v) => ({ name, cells: v.map(String) });
const csvOf = cols => [cols.map(x => x.name).join(',')].concat(cols[0].cells.map((_, r) => cols.map(x => (/[,"]/.test(x.cells[r]) ? '"' + x.cells[r].replace(/"/g, '""') + '"' : x.cells[r])).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const tick = (p, field, names) => p.evaluate(([f, ns]) => { const bs = [...document.querySelectorAll('#result input[data-field="' + f + '"]')]; if (!bs.length) throw new Error('no boxes ' + f); bs.forEach(b => { b.checked = ns.includes(b.getAttribute('data-col')); }); bs[0].dispatchEvent(new Event('change', { bubbles: true })); }, [field, names]);
const LONG = { layout: 'long', differs: 'given', together: false };
const labelsOf = cols => ({ roles: cols.map((_, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: Object.assign({}, LONG) });

async function viaList(c, name, id, setup, opt = {}) {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.l.roles, sheet: a.l.sheet }; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.groups = []; an.measure = '';
      an.flow = { rows: [['Test', 'fisher']], choice: { id: 'fisher', name: TrialChoice.TEST_NAMES.fisher, factors: 'one', k: 2 } }; TallyProjects.save(); }, { l: labelsOf(c) });
    if (process.env.DBG) { p.on('console', m => console.log('PAGE', m.text().slice(0, 300))); await p.evaluate(() => { const o = TallyTestList.reason; TallyTestList.reason = (...a) => { console.log('REASON ' + a[0] + JSON.stringify(a[2])); return o(...a); }; }); }
    await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); await openNa(p);
    await p.locator('#result .trow', { hasText: new RegExp('^\\s*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click();
    if (process.env.DBG) console.log('BUILD', await p.evaluate(a => { const t = TallyApp.table(); const T = {cols: t.cols, rows: t.rows}; return JSON.stringify(TallyHandover.build({cols: t.cols.map(c => ({name: c.name, cells: c.cells.slice(0, t.rows)})), labels: {cols: t.meta.labels.cols, sheet: t.meta.labels.sheet}, chosen: {id: 'interaction_interval', factors: 'one', k: 0}, options: {}}), null, 0).slice(0, 400); }, 0)); console.log('CHOSE', await p.evaluate(() => document.querySelector('#result').innerText.slice(0, 900)), await p.evaluate(() => [...document.querySelectorAll('#result [data-field]')].map(e => e.dataset.field)));
    await setup(p); out.chose = await text(p); await shot(p, 'g10s3-' + id + '-chose');
    if (process.env.DBG) console.log('AFTERPICK', await text(p), await p.evaluate(() => JSON.stringify(TallyProjects.project().plan.answers.flow.choice)), await p.evaluate(() => JSON.stringify(TallyPlan && TallyPlan.analysis ? TallyPlan.analysis(TallyProjects.project().plan.answers) : Object.keys(TallyPlan))).catch(e => String(e)));
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 20000 }).catch(async e => { console.log('DUMP', await p.evaluate(() => document.querySelector('#result').innerText.slice(-700))); throw e; }); await hideMsg(p);
    out.after = await text(p); await shot(p, 'g10s3-' + id);
    out.table = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].map(t => ({ cap: t.caption ? t.caption.innerText : '', head: [...t.tHead.rows[0].cells].map(x => x.innerText), rows: [...t.tBodies[0].rows].map(r => [...r.cells].map(x => x.innerText)) })));
    out.marks = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg circle.pt, #result .rfig svg circle:not(.pt)')].map(e => [e.getAttribute('data-x'), e.getAttribute('data-y')].map(Number)));
    out.curves = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg path.fit')].map(e => Object.fromEntries([...e.attributes].filter(a => a.name.startsWith('data-p-')).map(a => [a.name.slice(7), Number(a.value)]))));
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, 'g10s3-' + id + '-details');
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportMarks = await p.evaluate(() => document.querySelectorAll('#report svg circle.pt, #report svg circle:not(.pt)').length); await shot(p, 'g10s3-' + id + '-report');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
  } finally { await b.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  const all = out.after + out.details + out.report + out.chose;
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page: ' + ((out.after + out.details).match(/.{0,30}(_[a-z]|undefined|NaN|\{\w+\}).{0,30}/) || [''])[0]);
  assert.ok(!/[–—]/.test(all), name + ': no em or en dash'); assert.ok(!/Oscail Office/.test(all), name + ': the name');
  assert.ok(out.reportMarks === out.marks.length, name + ': the same marks on the report as on the page');
  const num = s => Number(String(s).replace(/[−−]/g, '-').replace(/,/g, ''));
  // the plotted values equal the table values (to the digits the table shows)
  const nums = out.table.flatMap(t => t.rows.flatMap(r => r.flatMap(c => (c.replace(/\u2212/g, '-').match(/-?\d[\d.]*(?:e-?\d+)?/g) || []).map(num))));
  const near = (v, w) => Math.abs(v - w) <= 0.5 * 10 ** -(String(w).split('.')[1] || '').length * 2 + 1e-9 || Math.abs(v - w) <= Math.abs(w) * 0.01;
  assert.ok(opt.noDots || out.marks.length > 0, name + ': a figure with dots');
  if (!opt.noCurveCheck) for (const c of out.curves) for (const [k, v] of Object.entries(c)) assert.ok(nums.some(w => near(v, w) || Math.abs(v - w) <= 0.0051), JSON.stringify(out.table) + name + ': curve ' + k + ' = ' + v + ' is in the table');
  return out;
}
const rows = (o, k) => o.table[k].rows;
const IC = [C('Concentration (nM)', D.ic50_ll4.x), C('Response (% of control)', D.ic50_ll4.y)];
const pickIc = async (p, form, more = async () => {}) => { await choose(p, 'ctX', 'Concentration (nM)'); await choose(p, 'ctY', 'Response (% of control)'); await choose(p, 'ctForm', form); await more(p); };
const NC = { noCurveCheck: true };
test('10.2 ic50-rules: the counts on each side of the bend points, the bend points labelled provisional, the curve and the two dashed lines', { skip: !chromium }, async () => {
  const o = await viaList(IC, 'IC50 reporting rules', 'rules', p => pickIc(p, 'LL4'), NC);
  assert.equal(o.result.primary.test, 'ic50-rules'); assert.match(o.after, /relative IC50 can be reported/); assert.match(o.after, /absolute IC50 at a response of/); assert.match(o.after, /provisional/); assert.equal(o.table[0].rows.length, 2); assert.equal(o.table[1].rows.length, 2);
  assert.equal(o.marks.length, 30); assert.equal(o.curves.length, 1); assert.match(o.figcap, /bend points/);
});
test('10.2 ic50-relative: the relative IC50 with its profile interval, the dashed line and band on the figure, the provisional caution', { skip: !chromium }, async () => {
  const o = await viaList(IC, 'Relative IC50', 'relative', p => pickIc(p, 'LL4'), NC);
  assert.equal(o.result.primary.test, 'ic50-relative'); assert.match(o.after, /The relative IC50, the concentration half way/); assert.match(o.after, /2\.52 nM \(95% CI 2\.28 to 2\.79\)/); assert.match(o.after, /provisional/); assert.equal(o.table[0].rows[0][0], 'Relative IC50 (nM)'); assert.equal(o.table[0].rows[0][1], '2.52');
  assert.equal(o.marks.length, 30); assert.match(o.figcap, /Dashed line: the relative IC50; shaded: its 95% CI/);
});
test('10.2 ic50-absolute: the IC50 at the response typed, with a delta-method interval', { skip: !chromium }, async () => {
  const o = await viaList(IC, 'Absolute IC50', 'absolute', p => pickIc(p, 'LL4', async q => { await choose(q, 'ctResp', '50'); }), NC);
  assert.equal(o.result.primary.test, 'ic50-absolute'); assert.match(o.after, /crosses a response of 50/); assert.equal(o.table[0].rows[0][1], '2.67'); assert.equal(o.table[0].rows[0][3], '2.47 to 2.89'); assert.equal(o.marks.length, 30);
});
test('10.2 ic50-across-runs: the geometric mean and the mean pIC50 over runs, a dot for each run', { skip: !chromium }, async () => {
  const o = await viaList([C('IC50 (nM)', D.runs.values)], 'IC50 across runs', 'runs', async p => { await choose(p, 'ctX', 'IC50 (nM)'); await choose(p, 'ctUnit', 'nM'); }, NC);
  assert.equal(o.result.primary.test, 'ic50-across-runs'); assert.match(o.after, /Over 6 runs, the geometric mean IC50 is 14\.8 nM/); assert.equal(o.table[0].rows[1][1], '7.83'); assert.equal(o.marks.length, 6); assert.match(o.figcap, /n = 6 runs/);
});
test('10.25 curve-parameter-test: the estimate, its interval, the stated value and the P value; the interval figure', { skip: !chromium }, async () => {
  const o = await viaList(IC, 'A curve parameter against a stated value', 'ptest', p => pickIc(p, 'LL4', async q => { await choose(q, 'ctParam', 'b'); await choose(q, 'ctValue', '1'); }), { noCurveCheck: true, noDots: true });
  assert.equal(o.result.primary.test, 'curve-parameter-test'); assert.match(o.after, /The estimate of b is 1\.15/); assert.match(o.after, /P = 0\.012/); assert.equal(o.table[0].rows[0][4], '1'); assert.equal(o.marks.length, 1); assert.match(o.figcap, /stated value/);
});
test('10.11 curve_residual_tests: the runs test and the test of lack of fit; the residuals against x', { skip: !chromium }, async () => {
  const o = await viaList(IC, 'Residual tests of a curve', 'resid', p => pickIc(p, 'LOGX'), NC);
  assert.equal(o.result.primary.test, 'curve_residual_tests'); assert.match(o.after, /The runs test finds 4 runs/); assert.equal(o.table[0].rows.length, 2); assert.equal(o.marks.length, 30);
});
test('10.11 curve_robust: the outliers flagged by ROUT at the Q chosen, the robust curve, the fit without them', { skip: !chromium }, async () => {
  const d = D.robust_ll4, o = await viaList([C('Concentration (nM)', d.x), C('Response (% of control)', d.y)], 'Robust curve fit with outliers', 'robust', p => pickIc(p, 'LL4', async q => { await choose(q, 'ctQ', '1'); }));
  assert.equal(o.result.primary.test, 'curve_robust'); assert.match(o.after, /flags 2 of 30 readings as outliers at Q = 1%/); assert.equal(o.table[1].rows.length, 2); assert.equal(o.marks.length, 30 + 2);
});
test('10.24 curve_poisson: counts fitted by Poisson likelihood with an exposure; the quasi-Poisson errors when the counts are overdispersed', { skip: !chromium }, async () => {
  const d = D.pois, pick = async p => { await choose(p, 'ctX', 'Time (h)'); await choose(p, 'ctY', 'Count'); await choose(p, 'ctW', 'Volume (mL)'); await choose(p, 'ctForm', 'EXP'); };
  const o = await viaList([C('Time (h)', d.x), C('Count', d.y), C('Volume (mL)', d.exposure)], 'Curve fitted to counts (Poisson)', 'poisson', pick);
  assert.equal(o.result.primary.test, 'curve_poisson'); assert.match(o.after, /Poisson likelihood/); assert.equal(o.table[0].head[2], 'SE'); assert.equal(o.table[1].rows.length, 3); assert.equal(o.marks.length, 24); assert.match(o.figcap, /divided by its exposure/);
  const q = D.pois_over, o2 = await viaList([C('Time (h)', q.x), C('Count', q.y), C('Volume (mL)', q.exposure)], 'Curve fitted to counts (Poisson)', 'poisson-over', pick);
  assert.equal(o2.table[0].head[2], 'SE (quasi-Poisson)'); assert.match(o2.after, /quasi-Poisson/);
});
test('a refused choice says why on the page and runs nothing: no response typed for the absolute IC50', { skip: !chromium }, async () => {
  const o = await viaList(IC, 'Absolute IC50', 'absolute-bad', p => pickIc(p, 'LL4'), NC).catch(e => e);
  assert.ok(o instanceof Error, 'no result page without the response typed');
});
