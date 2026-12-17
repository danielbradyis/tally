// Job stats-g9-s1 (11 Dec 2026): result screens for rows 9.2 (hausman), 9.7 (iv_2sls), 9.12 (propensity_scores) and 9.18 (e_value) on the real page, each from the dashboard (start-dashboard.mjs dashFirst):
// the sheet, a plan, the list, the test picked from it (the columns, or the numbers, picked on the "You chose" page), Run test, the Result page, All the details and the Report. Each number shown is
// the engine's own to the places the page gives it. The Result page and the Report draw the same balance figure. Written in phase 1, not yet run.
// Run from tally/: node build.mjs && node --test tests/stats-g9s1-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { load } from '../engine/results/index.mjs';
import { panelData, ivData, psData, FIRMS, YEARS } from './stats-g9s1-data.mjs';
const A = await load();
const SHOTS = process.env.STATS_G9S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => (/[,"]/.test(x.cells[r]) ? '"' + x.cells[r].replace(/"/g, '""') + '"' : x.cells[r])).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const choose = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const tick = (p, field, names) => p.evaluate(([f, ns]) => { const bs = [...document.querySelectorAll('#result input[data-field="' + f + '"]')]; if (!bs.length) throw new Error('no boxes ' + f); bs.forEach(b => { b.checked = ns.includes(b.getAttribute('data-col')); }); bs[0].dispatchEvent(new Event('change', { bubbles: true })); }, [field, names]);
const svgCount = (svg, tag) => (svg.match(new RegExp('<' + tag + '[ >]', 'g')) || []).length;
const NUM = '(-?\\d+(?:\\.\\d+)?)';
const stat = (w, re) => { const m = w.match(re); assert.ok(m, w.slice(0, 700)); return m; };
const shownAs = (s, want, what) => { const d = (s.split('.')[1] || '').length; assert.ok(Math.abs(Number(s) - want) <= 0.5 * 10 ** -d + 1e-12, `${what}: shown ${s}, engine ${want}`); };

const LONG = { layout: 'long', differs: 'given', together: false };
const none = { role: 'none' };
const pd = panelData(), CASES = { fallback: pd, rejects: panelData(4, 0.5, 0.6), even: panelData(1, 0, 1) },  vd = ivData(), sd = psData();
const panelSheet = pd => ({ order: [], cols: [{ name: 'Firm', cells: pd.firm }, { name: 'Year', cells: pd.year }, { name: 'Output (units)', cells: pd.y.map(String) }, { name: 'Capital (units)', cells: pd.k.map(String) }, { name: 'Labour (hours)', cells: pd.l.map(String) }],
  roles: [none, none, { role: 'measure' }, none, none], sheet: Object.assign({}, LONG) });
const ivSheet = () => ({ order: [], cols: [{ name: 'Person', cells: vd.id }, { name: 'Income (k)', cells: vd.y.map(String) }, { name: 'Education (years)', cells: vd.e.map(String) }, { name: 'Distance to college (km)', cells: vd.z1.map(String) }, { name: 'Parents education (years)', cells: vd.z2.map(String) }, { name: 'Age (years)', cells: vd.age }],
  roles: [{ role: 'id' }, { role: 'measure' }, none, none, none, none], sheet: Object.assign({}, LONG) });
const psSheet = () => ({ order: [], cols: [{ name: 'Patient', cells: sd.id }, { name: 'Treatment', cells: sd.grp }, { name: 'Age (years)', cells: sd.age }, { name: 'Severity (score)', cells: sd.sev }, { name: 'Smoker', cells: sd.smoke }, { name: 'Recovery (days)', cells: sd.days }],
  roles: [{ role: 'id' }, none, none, none, none, { role: 'measure' }], sheet: Object.assign({}, LONG) });

/* the sheet, labelled, a plan; the list, the pick, the choices on the "You chose" page (setup), Run test and every page after it */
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
    if (setup) out.chose = await setup(p);
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    [out.tableHead, out.tableCells] = await p.evaluate(() => { const t = document.querySelector('#result .rtab'); return t ? [t.tHead ? t.tHead.innerText : '', t.tBodies[0] ? t.tBodies[0].innerText : ''] : ['', '']; });
    out.caption = flat(await p.evaluate(() => { const t = document.querySelector('#result .rtab caption'); return t ? t.innerText : ''; }));
    out.fig = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); return s ? s.outerHTML : ''; });
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); out.ciResult = await p.evaluate(() => [...document.querySelectorAll('#result .rtab td')].filter(t => / to /.test(t.textContent)).map(t => { const r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportFit = await p.evaluate(() => [...document.querySelectorAll('#report .rtabs')].map(e => [e.scrollWidth, e.clientWidth, [...e.querySelectorAll('th')].map(t => t.scrollWidth <= t.clientWidth + 1)]));
    out.ciLines = await p.evaluate(() => [...document.querySelectorAll('#report td')].filter(t => / to /.test(t.textContent)).map(t => { const r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })); out.reportSvg = await p.evaluate(() => { const s = document.querySelector('#report svg[aria-label="Balance of the covariates"]'); return s ? s.outerHTML : ''; }); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(out.reportFit.length > 0 && out.reportFit.every(([sw, cw, ths]) => sw <= cw && ths.every(Boolean)), name + ': every report table column is visible within the report column ' + JSON.stringify(out.reportFit));
  assert.ok(out.ciResult.every(n => n === 1) && out.ciLines.every(n => n === 1), name + ': no interval cell runs over two lines ' + JSON.stringify([out.ciResult, out.ciLines]));
  assert.doesNotMatch(out.report, /kept alone|were housed|How the .* was not recorded/, name + ': never the housing sentence');
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
  assert.doesNotMatch(out.after + out.report, /would have chosen|The list put/, name + ': chosen from the list only');
  assert.doesNotMatch(out.after + out.report, /causal effect/i, name + ': never claims a causal effect');
  return out;
}
const words = o => o.after.split('All the details')[0];
const go = async (name, c, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, { id: 'fisher', k: 2 }, setup); } finally { await b.close(); } };

for (const [kind, shotName] of [['rejects', 'g9s1-hausman'], ['even', 'g9s1-hausman-even'], ['fallback', 'g9s1-hausman-fallback']]) test(`9.2 hausman (${kind}): the unit, time, outcome and regressors picked on the page; the statistic and P are the engine's; the P sentence says what the test compares and never that random effects are right; n in the caption`, { skip: !chromium }, async () => {
  const d = CASES[kind], eng = A.hausman({ data: { u: d.firm, t: d.year, y: d.y, x1: d.k, x2: d.l }, unit: 'u', response: 'y', regressors: ['x1', 'x2'], time: 't' }, {});
  const o = await go('Random or fixed effects', panelSheet(d), async p => { await choose(p, 'pnOutcome', 'Output (units)'); await choose(p, 'pnUnit', 'Firm'); await choose(p, 'pnTime', 'Year'); await tick(p, 'pnRegressors', ['Capital (units)', 'Labour (hours)']); await shot(p, shotName + '-chose'); }, shotName);
  assert.equal(o.result.primary.test, 'hausman'); const w = words(o), h = eng.hausman, m = stat(w, new RegExp('χ²\\(2\\) = ' + NUM));
  if (kind === 'fallback') { assert.equal(h.statistic, null, 'the engine could not use the usual form'); shownAs(m[1], Number(h.commonVariance.statistic.toPrecision(3)), 'chi-squared (common variance)'); } else shownAs(m[1], Number(h.statistic.toPrecision(3)), 'chi-squared');
  assert.match(w, /Hausman test on 2 regressors/);
  assert.match(o.tableHead, /Fixed effects \(units\)/); assert.match(o.tableHead, /Random effects/); assert.match(o.figcap, new RegExp(FIRMS * YEARS + ' rows from ' + FIRMS + ' units')); assert.equal(o.caption, '', 'n is in the figure caption only');
  assert.match(o.after, /Each unit is assumed to be independent/); assert.match(o.after, kind === 'even' ? /did not differ significantly/ : /differ more than chance explains/); assert.match(o.after, /equal-spread errors|equal spread/);
  assert.doesNotMatch(o.after + o.report, /(?<!not show that |if )random effects (is|are) (right|correct)|accept|probably related/i); assert.equal(o.reportSvg, '', 'no figure for this test'); assert.match(o.report, /Hausman test/); assert.match(o.report, /unit followed over time was Firm/); assert.match(o.report, /periods given by Year/);
});
test('9.7 iv_2sls: the columns picked on the page; the estimate and its interval are the engine\'s; the page says what the data cannot show before anything else; first-stage F with its threshold', { skip: !chromium }, async () => {
  const eng = A.iv_2sls({ y: vd.y, endogenous: { e1: vd.e }, instruments: { z1: vd.z1, z2: vd.z2 }, exogenous: { c1: vd.age.map(Number) } }, { level: 0.95 });
  const o = await go('Instrumental variables', ivSheet(), async p => { await choose(p, 'tslsOutcome', 'Income (k)'); await tick(p, 'tslsEndogenous', ['Education (years)']); await tick(p, 'tslsInstruments', ['Distance to college (km)', 'Parents education (years)']); await tick(p, 'tslsControls', ['Age (years)']); await shot(p, 'g9s1-iv-chose'); }, 'g9s1-iv');
  assert.equal(o.result.primary.test, 'iv_2sls'); const w = words(o), q = eng.robust.coefficients.find(c => c.name === 'e1');
  assert.match(w, /Under the stated assumptions, a rise of 1 in education \(years\) is estimated to change income/); const m = stat(w, new RegExp('change income by ' + NUM + '[^(]*\\(two-stage least squares; 95% CI '));
  shownAs(m[1], Number(q.estimate.toPrecision(3)), 'estimate'); assert.doesNotMatch(w, /no effect|proved|causes/i);
  assert.match(o.after, /Whether the instruments are valid cannot be tested from the data/); assert.match(o.after, /First stage, education: F = /); assert.match(o.after, /Hansen's J/); assert.match(o.after, /Sargan/);
  assert.match(o.figcap, /n = 200/); assert.equal(o.caption, '', 'n is in the figure caption only'); assert.match(o.tableHead, /95% CI/); assert.match(o.details, /Classical standard errors/); assert.equal(o.reportSvg, '');
  assert.match(o.report, /each row was one unit, named by the Person column/i);
});
test('9.12 propensity_scores: the treatment, the treated value, the covariates and who the weights are for picked on the page; the balance is the engine\'s; the same balance figure on the Result page and the Report; no claim of cause', { skip: !chromium }, async () => {
  const treat = sd.grp.map(v => (v === 'Drug' ? 1 : 0)), eng = A.propensity_scores({ treatment: treat, x: { c1: sd.age.map(Number), c2: sd.sev.map(Number), c3: sd.smoke.map(Number) }, unit: sd.id }, { estimand: 'ATT' });
  const o = await go('Propensity score weights', psSheet(), async p => { await choose(p, 'psTreatment', 'Treatment'); await choose(p, 'psTreated', 'Drug'); await tick(p, 'psCovariates', ['Age (years)', 'Severity (score)', 'Smoker']); await choose(p, 'psEstimand', 'ATT'); await shot(p, 'g9s1-ps-chose'); }, 'g9s1-ps');
  assert.equal(o.result.primary.test, 'propensity_scores'); const w = words(o);
  assert.ok(w.includes('from ' + eng.maxAbsSmd.toFixed(2) + ' to ' + eng.maxAbsWeightedSmd.toFixed(2)), 'the largest standardised difference before and after is the engine\'s');
  assert.match(o.tableHead, /Mean, treated \/ comparison/); assert.match(o.tableHead, /Standardised difference, before \/ after/); assert.match(o.tableHead, /Variance ratio, before \/ after/); assert.match(o.after, /does not estimate an effect/); assert.match(o.after, /so this does not show cause/); assert.doesNotMatch(o.after + o.report, /matched|controlled for/i);
  assert.match(o.fig, /<circle/); assert.match(o.fig, />Absolute standardised difference</); assert.match(o.figcap, /treated \(n = \d+\) and the comparison group \(n = \d+\)/);
  assert.ok(o.reportSvg, 'the Report draws the figure'); assert.equal(svgCount(o.reportSvg, 'circle'), svgCount(o.fig, 'circle'), 'the Report draws the same points as the Result page'); assert.equal(svgCount(o.fig, 'circle'), 6);
  assert.match(o.report, /each row was one unit, named by the Patient column/i); assert.match(o.report, /1 of 3 covariates is still above 0\.1|One of 3 covariates is still above 0\.1/); assert.doesNotMatch(o.report, /covariates are still above/, 'grammar for one'); assert.match(o.after, /1 of 3 covariates is still above 0\.1 after weighting/);
});
test('9.18 e_value: the numbers typed on the page, no data column; the E-values are the engine\'s; the limit nearest no effect is read; what it does not say is stated; no P value', { skip: !chromium }, async () => {
  const eng = A.e_value({ measure: 'rr', estimate: 3.9, lower: 1.8, upper: 8.7 }, {});
  const o = await go('E-value for hidden confounding', panelSheet(pd), async p => { await choose(p, 'evMeasure', 'rr'); await choose(p, 'evEstimate', '3.9'); await choose(p, 'evLower', '1.8'); await choose(p, 'evUpper', '8.7'); await shot(p, 'g9s1-ev-chose'); }, 'g9s1-ev');
  assert.equal(o.result.primary.test, 'e_value'); const w = words(o);
  assert.ok(w.includes('risk ratio of at least ' + eng.eValue.toFixed(2) + ' each'), 'the E-value of the estimate'); assert.ok(w.includes(eng.eValueLimit.toFixed(2) + ' for the confidence limit closest to a ratio of 1'), 'the limit nearest a ratio of 1');
  assert.match(o.tableHead, /E-value/); assert.match(o.after, /does not say whether the estimate is right or wrong/); assert.match(o.after, /There is no P value/); assert.doesNotMatch(w, /P =|P </); assert.equal(o.reportSvg, '');
  assert.match(o.report, /E-value/);
  { const m = o.report.split('Methods')[1].split('Results')[0]; assert.match(m, /computed from the typed estimate and limits; no data were analysed here/); assert.equal((o.report.match(/no data were analysed here/g) || []).length, 1, 'said once'); assert.doesNotMatch(o.report, /No data were used|with no data|housed/); }
});

