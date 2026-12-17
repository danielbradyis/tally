// Job stats-g8-s1 (10 Dec 2026): the screens of rows 8.1 (linear regression), 8.4 (partial and semi-partial correlation) and 8.13 (the Tweedie
// model) on the real page, each from the dashboard (start-dashboard.mjs dashFirst) with no plan from the questions: the sheet with a measurement,
// an id column and other columns and no group column, the list, the test picked, its columns (and the variance power) chosen on the "You chose"
// page (the field not yet chosen marked and tied to its crossed check row), Run test; then the Result page, All the details and the Report:
// every number the referenced one (tests/stats-g8s1-data.mjs), the model stated, n in the legend, never "Tally would have chosen". A refusal:
// rows that share a unit, a whole-page alert that takes the focus and leads back to the list.
// Pictures at 1366 x 768 when STATS_G8S1_SHOTS names a folder. Run from tally/: node build.mjs && node --test tests/stats-g8s1-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { REF, lineSheet, partialSheet, tweedieSheet, sig } from './stats-g8s1-data.mjs';
const SHOTS = process.env.STATS_G8S1_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[   ]/g, ' ').replace(/−/g, '-');
const fsig = (v, k) => flat(sig(v, k));
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => x.cells[r] === undefined ? '' : x.cells[r]).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const pick = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
/* the form's state: the crossed check rows, and each field marked invalid with the check row it points to (that row's class and words) */
const form = p => p.evaluate(() => ({ crossed: document.querySelectorAll('#result .conds li.bad').length,
  invalid: [...document.querySelectorAll('#result [aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return [e.getAttribute('data-col') || e.getAttribute('data-field'), r ? r.className : null, r ? r.textContent : null]; }) }));

/* the sheet, labelled as the right panel would, with no plan; then the list and the pick */
async function opened(b, c, name) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0 && a.roles[j].unit) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
    const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
  await toList(p);
  const list = await text(p);
  await openNa(p);
  await p.locator('#result .trow', { hasText: name }).first().click();
  return { ctx, p, errors, list };
}
/* the parts asked for, Run test and every page after it */
async function viaList(b, c, name, shotName, { unpicked, ticks = [], more = [], figure = true } = {}) {
  const { ctx, p, errors, list } = await opened(b, c, name), out = { list };
  try {
    await shot(p, shotName + '-form-empty');
    const f0 = await form(p);
    assert.ok(await p.isDisabled('#result .btn.primary'), name + ': no run before the parts are chosen');
    assert.ok(f0.invalid.some(q => q[0] === unpicked && q[1] === 'bad'), name + ': the unchosen field points to its crossed row: ' + JSON.stringify(f0.invalid));
    for (const [f, n] of ticks) await tick(p, f, n);
    for (const [f, v] of more) await pick(p, f, v);
    out.chose = await text(p); await shot(p, shotName + '-form');
    out.sizes = await p.evaluate(() => { const ls = [...document.querySelectorAll('#result [data-design] label:has(input[type=checkbox])')].map(e => e.getBoundingClientRect());
      return { labels: ls.map(r => r.height), fields: [...document.querySelectorAll('#result [data-design] :is(select, input[type=number])')].map(e => e.getBoundingClientRect().height) }; });
    assert.deepEqual((await form(p)).invalid, [], name + ': nothing marked once the parts fit');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    out.figure = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); if (!s) return null; const v = s.getBoundingClientRect(), ts = [...s.querySelectorAll('text')];
      return { inside: ts.every(t => { const q = t.getBoundingClientRect(); return q.left >= v.left - 1 && q.right <= v.right + 1 && q.top >= v.top - 1 && q.bottom <= v.bottom + 1; }) }; });
    await p.click('#result details.alld > summary'); out.details = await text(p); await p.evaluate(() => document.querySelector('#result details.alld').scrollIntoView()); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  assert.ok(out.sizes.labels.every(h => h >= 24) && out.sizes.fields.every(h => h >= 24), name + ': targets of at least 24 px: ' + JSON.stringify(out.sizes));
  for (const t of [out.after, out.report]) assert.doesNotMatch(t, /would have chosen|The list put/, name + ': picked from the list, never set against Tally\'s choice');
  for (const t of [out.after, out.details, out.report]) assert.doesNotMatch(t, /[a-z]_[a-z]|undefined|NaN/, name + ': no code names');
  if (figure) assert.equal(out.figure && out.figure.inside, true, name + ': no text past the figure edge');
  else assert.equal(out.figure, null, name + ': no figure');
  return out;
}

test('8.1 linear regression from the list: the predictor chosen on the form (marked until then), the line as R lm, n in the legend', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = REF.line, s = lineSheet(c), o = await viaList(b, s, 'Linear regression', 'regression', { unpicked: 'modelPredictors', more: [['modelPredictors', s.predictor]] });
    assert.equal(o.result.primary.test, 'regression');
    assert.ok(o.chose.includes('Unit: one row for each'), o.chose);
    assert.ok(o.after.includes(`slope ${fsig(c.lm.coef[1])} g per cm, 95% CI ${fsig(c.lm.ciSlope[0])} to ${fsig(c.lm.ciSlope[1])}`), o.after);
    assert.ok(o.after.includes('Slope (g per cm)\t' + fsig(c.lm.coef[1])), 'the units in the term');
    assert.ok(o.after.includes('(n = 12 '), 'n in the legend');
    assert.ok(o.details.includes('Least-squares regression of weight on length, a straight line'), 'the model in All the details');
    assert.ok(o.report.includes('least-squares linear regression'), 'the method named in the Report');
    assert.ok(o.report.includes('Weight was the outcome and Length the predictor.'), 'the outcome and predictor stated in the Report');
  } finally { await b.close(); }
});

test('8.4 partial and semi-partial correlation from the list: the predictor and the columns to allow for chosen, r as the reference, no figure', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = REF.partial[0], s = partialSheet(c);
    const o = await viaList(b, s, 'Partial and semi-partial correlation', 'partial_correlation', { unpicked: 'modelPredictors', ticks: s.covariates.map(n => ['modelCovariates', n]), more: [['modelPredictors', 'X']], figure: false });
    assert.ok(o.after.includes(`partial r = ${fsig(c.partial.r, 3)}, 95% CI ${fsig(c.partial.ci[0], 3)} to ${fsig(c.partial.ci[1], 3)}`), o.after);
    assert.ok(o.after.includes('Semi-partial\t' + fsig(c.semipartial.r, 3) + '\tnot given'), 'the semi-partial r, its interval not given below 150 rows');
    assert.ok(o.after.includes('With Z1 allowed for'), 'the columns allowed for are stated');
    assert.ok(o.report.includes('Y was the outcome and X the predictor, allowing for Z1.'), 'and in the Report');
  } finally { await b.close(); }
});

test('8.13 the Tweedie model from the list: the predictors and the variance power chosen before the run, stated with the result; ratios as statsmodels', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = REF.tweedie.find(q => q.power === 1.5), s = tweedieSheet();
    const o = await viaList(b, s, 'Tweedie model', 'tweedie', { unpicked: 'modelPower', ticks: s.predictors.map(n => ['modelPredictors', n]), more: [['modelPower', '1.5']] });
    assert.ok(o.chose.includes('Variance rises with the mean (power 1.5), log link'), 'the mean and variance function stated before the run: ' + o.chose);
    assert.ok(o.chose.includes('Temperature: a slope (per °C)') && o.chose.includes('Site: 3 categories, each compared with a'), 'how each predictor is read, before the run: ' + o.chose);
    assert.ok(o.details.includes('temperature (a slope) and site (categories, each compared with a)'), 'and in All the details');
    assert.ok(o.report.includes('Rain was modelled on Temperature (a slope) and Site (categories, each compared with a)'), 'and in the Report: ' + o.report);
    assert.ok(o.after.includes('Ratio of means\t95% CI\tt\tP'), o.after);
    assert.ok(o.after.includes('Temperature (per °C)\t' + fsig(Math.exp(c.expect.coefficients[1]), 3)), 'the ratio is exp of the referenced coefficient');
    assert.ok(o.after.includes('Site: b against a\t' + fsig(Math.exp(c.expect.coefficients[2]), 3)));
    assert.ok(o.after.includes('(n = 60 '), 'n in the legend');
    const noun = t => (/\(n = 60 (\w+)\)/.exec(t) || [])[1];
    assert.ok(noun(o.after) && noun(o.after) === noun(o.report), 'one noun for the unit on the Result page and in the Report: ' + noun(o.after) + ', ' + noun(o.report));
    assert.doesNotMatch(o.report, /\b60 (runs|units)\b/, 'never another noun in the Report');
    assert.ok(o.details.includes('variance φμ^1.5, log link'), 'the form in All the details');
    assert.ok(o.report.includes('variance power 1.5 chosen before the analysis, log link'), 'and in the Report');
    assert.ok(o.report.includes('Rain was analysed with a Tweedie generalised linear model (Jørgensen 1987; Dunn and Smyth 2005) in Tally'), 'one article in the Methods: ' + o.report);
    assert.doesNotMatch(o.report, /\ban a\b/, 'never "an a"');
  } finally { await b.close(); }
});

test('a refusal: rows that share a unit is a whole-page alert that takes the focus, with "Choose another test"', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = lineSheet(REF.line, { repeat: true }), { ctx, p, errors } = await opened(b, s, 'Linear regression');
    await pick(p, 'modelPredictors', s.predictor);
    await p.waitForSelector('#result [data-cannot]');
    const cant = await p.evaluate(() => { const e = document.querySelector('#result [data-cannot]'); return { role: e.getAttribute('role'), tab: e.getAttribute('tabindex'), focused: document.activeElement === e, text: e.textContent }; });
    assert.deepEqual([cant.role, cant.tab, cant.focused], ['alert', '-1', true]);
    assert.match(flat(cant.text), /^Needs one row for each .+, and some of your rows share one\.$/);
    await shot(p, 'refusal-regression');
    await p.locator('#result .lnk', { hasText: 'Choose another test' }).click();
    await p.waitForSelector('#result .trow');
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await b.close(); }
});

test('no id or holder column: the unit is assumed on the "You chose" page, and the engine\'s caution is on the Result page and in the Report', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const c = REF.partial[0], s0 = partialSheet(c), s = Object.assign({}, s0, { cols: s0.cols.slice(1), roles: s0.roles.slice(1) });
    const o = await viaList(b, s, 'Partial and semi-partial correlation', 'partial_correlation-no-unit', { unpicked: 'modelPredictors', ticks: s.covariates.map(n => ['modelCovariates', n]), more: [['modelPredictors', 'X']], figure: false });
    assert.match(o.chose, /Each row assumed to be a separate \w+/, o.chose);
    assert.match(o.after, /Each row was assumed to be a separate \w+: no column names the \w+\./, o.after);
    assert.ok(o.after.includes(`partial r = ${fsig(c.partial.r, 3)}`), 'the same r');
    assert.match(o.report, /Each row was assumed to be a separate \w+: no column names the \w+\./, 'the caution in the Report');
  } finally { await b.close(); }
});
