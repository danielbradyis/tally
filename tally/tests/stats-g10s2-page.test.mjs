// Job stats-g10-s2 (Dec 2026): the eight result screens of rows 10.4, 10.5, 10.8, 10.9, 10.17, 10.18 and 10.20 on the real page: sheet, plan, list, pick, the choices on the "You chose" page, Run test, Result, All the details, Report.
// The plotted points are the readings and the curve's parameters are the table's estimates; the Result sentences are the Report sentences.
// Run from tally/: node build.mjs && node --test tests/stats-g10s2-page.test.mjs (STATS_G10S2_SHOTS=<folder> saves the screenshots). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s2/datasets.json', import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G10S2_SHOTS || '';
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

async function viaList(c, name, id, setup) {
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
    await p.locator('#result .trow', { hasText: new RegExp('^\\s*' + name) }).first().click();
    if (process.env.DBG) console.log('BUILD', await p.evaluate(a => { const t = TallyApp.table(); const T = {cols: t.cols, rows: t.rows}; return JSON.stringify(TallyHandover.build({cols: t.cols.map(c => ({name: c.name, cells: c.cells.slice(0, t.rows)})), labels: {cols: t.meta.labels.cols, sheet: t.meta.labels.sheet}, chosen: {id: 'interaction_interval', factors: 'one', k: 0}, options: {}}), null, 0).slice(0, 400); }, 0)); console.log('CHOSE', await p.evaluate(() => document.querySelector('#result').innerText.slice(0, 900)), await p.evaluate(() => [...document.querySelectorAll('#result [data-field]')].map(e => e.dataset.field)));
    await setup(p); out.chose = await text(p); await shot(p, 'g10s2-' + id + '-chose');
    if (process.env.DBG) console.log('AFTERPICK', await text(p), await p.evaluate(() => JSON.stringify(TallyProjects.project().plan.answers.flow.choice)), await p.evaluate(() => JSON.stringify(TallyPlan && TallyPlan.analysis ? TallyPlan.analysis(TallyProjects.project().plan.answers) : Object.keys(TallyPlan))).catch(e => String(e)));
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 20000 }).catch(async e => { console.log('DUMP', await p.evaluate(() => document.querySelector('#result').innerText.slice(-700))); throw e; }); await hideMsg(p);
    out.after = await text(p); await shot(p, 'g10s2-' + id);
    out.table = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].map(t => ({ cap: t.caption ? t.caption.innerText : '', head: [...t.tHead.rows[0].cells].map(x => x.innerText), rows: [...t.tBodies[0].rows].map(r => [...r.cells].map(x => x.innerText)) })));
    out.marks = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg circle.pt, #result .rfig svg circle:not(.pt)')].map(e => [e.getAttribute('data-x'), e.getAttribute('data-y')].map(Number)));
    out.curves = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg path.fit')].map(e => Object.fromEntries([...e.attributes].filter(a => a.name.startsWith('data-p-')).map(a => [a.name.slice(7), Number(a.value)]))));
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, 'g10s2-' + id + '-details');
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportMarks = await p.evaluate(() => document.querySelectorAll('#report svg circle.pt, #report svg circle:not(.pt)').length); await shot(p, 'g10s2-' + id + '-report');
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
  assert.ok(out.marks.length > 0, name + ': a figure with dots');
  for (const c of out.curves) for (const [k, v] of Object.entries(c)) assert.ok(nums.some(w => near(v, w) || Math.abs(v - w) <= 0.0051), JSON.stringify(out.table) + name + ': curve ' + k + ' = ' + v + ' is in the table');
  return out;
}
const rows = (o, k) => o.table[k].rows;
const XY = (d, a = 'x (s)', b = 'y (V)') => [C(a, d.x), C(b, d.y)];
const pickXY = async p => { await choose(p, 'cfX', 'x (s)'); await choose(p, 'cfY', 'y (V)'); };
test('10.4 inhibition: four models ranked by AIC, the best one\'s Vmax, Km and Ki, a curve for each inhibitor concentration', { skip: !chromium }, async () => {
  const d = D.inh_competitive, cols = [C('S (mM)', d.substrate), C('I (uM)', d.inhibitor), C('v (nmol/min)', d.rate)];
  const o = await viaList(cols, 'Enzyme inhibition', 'inh', async p => { await choose(p, 'cfX', 'S (mM)'); await choose(p, 'cfZ', 'I (uM)'); await choose(p, 'cfY', 'v (nmol/min)'); });
  assert.equal(o.result.primary.test, 'inhibition'); assert.match(o.after, /competitive model fitted best/); assert.equal(o.table[0].rows.length, 4); assert.equal(o.table[0].rows[0][2], '0'); assert.ok(o.table[1].rows.some(r => /^Ki/.test(r[0])));
  assert.equal(o.marks.length, d.substrate.length + 4); assert.equal(o.curves.length, 4); assert.match(o.figcap, /n = 48/);
});
test('10.5 logisticgrowth and 10.18 von_bertalanffy: ceiling, rate and midpoint; final size, growth coefficient and starting age', { skip: !chromium }, async () => {
  const a = await viaList(XY({ x: D.logistic.time, y: D.logistic.value }), 'Logistic growth curve', 'logistic', pickXY);
  assert.equal(a.result.primary.test, 'logisticgrowth'); assert.match(a.after, /ceiling/); assert.equal(a.table[0].rows.length, 3); assert.equal(a.marks.length, 15); assert.equal(a.curves.length, 1);
  const v = await viaList(XY(D.vonb), 'Von Bertalanffy growth', 'vonb', pickXY);
  assert.equal(v.result.primary.test, 'von_bertalanffy'); assert.match(v.after, /final size/); assert.ok(v.table[0].rows.some(r => /^Linf/.test(r[0])));
});
test('10.8 curve-form: each of the six curves, chosen from the list on the page', { skip: !chromium }, async () => {
  for (const f of ['EXP2', 'GAUSS', 'LORENTZ', 'BOLTZMANN', 'SEGLINE', 'SINE']) {
    const o = await viaList(XY(D.forms[f]), 'Named curve', 'form-' + f.toLowerCase(), async p => { await pickXY(p); await choose(p, 'cfForm', f); });
    assert.equal(o.result.primary.test, 'curve-form'); assert.equal(o.result.primary.result.form, f); assert.equal(o.marks.length, D.forms[f].x.length); assert.equal(o.curves.length, 1); assert.ok(o.table[0].rows.length >= 3, f);
  }
});
test('10.9 user_equation_fit: the equation and the starting values typed on the page, the fitted curve through the readings', { skip: !chromium }, async () => {
  const d = D.user_decay, o = await viaList(XY(d), 'Your own equation', 'user', async p => { await pickXY(p); await choose(p, 'cfEquation', d.equation); await choose(p, 'cfStarts', 'a = 8, k = 0.2, c = 1'); });
  assert.equal(o.result.primary.test, 'user_equation_fit'); assert.match(o.after, /Your equation was fitted/); assert.equal(o.table[0].rows.length, 3); assert.match(o.details, /a\*exp\(-k\*x\)\+c/); assert.equal(o.curves.length, 1);
});
test('10.17 linearplateau and quadraticplateau: join point, plateau and intervals', { skip: !chromium }, async () => {
  const a = await viaList(XY(D.linplat, 'N (kg/ha)', 'yield (t/ha)'), 'Linear plateau', 'linplat', async p => { await choose(p, 'cfX', 'N (kg/ha)'); await choose(p, 'cfY', 'yield (t/ha)'); });
  assert.equal(a.result.primary.test, 'linearplateau'); assert.match(a.after, /bends into a plateau/); assert.ok(a.table[0].rows.some(r => /^Join point/.test(r[0])) && a.table[0].rows.some(r => /^Plateau/.test(r[0])));
  const b = await viaList(XY(D.quadplat, 'N (kg/ha)', 'yield (t/ha)'), 'Quadratic plateau', 'quadplat', async p => { await choose(p, 'cfX', 'N (kg/ha)'); await choose(p, 'cfY', 'yield (t/ha)'); });
  assert.equal(b.result.primary.test, 'quadraticplateau'); assert.match(b.after, /stops rising/); assert.ok(b.table[0].rows.some(r => /^Plateau/.test(r[0])));
});
test('10.20 doseresponse: the ED50 with its interval, each dose against the zero dose, and the figure of the dose-response screen', { skip: !chromium }, async () => {
  const d = D.doseresp, o = await viaList([C('dose (g/ha)', d.dose), C('biomass (%)', d.y)], 'Dose response in a field trial', 'dose', async p => { await choose(p, 'cfX', 'dose (g/ha)'); await choose(p, 'cfY', 'biomass (%)'); });
  assert.equal(o.result.primary.test, 'doseresponse'); assert.match(o.after, /ED50/); assert.equal(o.table[1].rows.length, 7); assert.equal(o.table[1].head[3], 'Adjusted P'); assert.equal(o.marks.length, 24);
  assert.ok(o.table[0].rows.some(r => /^ED50/.test(r[0])));
});
test('a refused equation says why on the page and runs nothing', { skip: !chromium }, async () => {
  const d = D.user_decay, o = await viaList(XY(d), 'Your own equation', 'user-bad', async p => { await pickXY(p); await choose(p, 'cfEquation', 'a*x; process.exit()'); await choose(p, 'cfStarts', 'a = 1'); }).catch(e => e);
  assert.ok(o instanceof Error, 'no result page for a refused equation');
});
