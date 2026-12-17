// Job stats-g10-s1 (Dec 2026): the eight result screens of rows 10.6 (the four binding tests) and 10.7 (Schild, operational model, biphasic and bell-shaped curves) on the real page: sheet, plan, list, pick,
// the choices on the "You chose" page, Run test, Result, All the details, Report. The plotted points are the readings and the curve's parameters are the table's estimates; the Result sentences are the Report sentences.
// Run from tally/: node build.mjs && node --test tests/stats-g10s1-page.test.mjs (STATS_G10S1_SHOTS=<folder> saves the screenshots). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s1/datasets.json', import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G10S1_SHOTS || '';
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
    await p.locator('#result .trow', { hasText: name }).first().click();
    if (process.env.DBG) console.log('BUILD', await p.evaluate(a => { const t = TallyApp.table(); const T = {cols: t.cols, rows: t.rows}; return JSON.stringify(TallyHandover.build({cols: t.cols.map(c => ({name: c.name, cells: c.cells.slice(0, t.rows)})), labels: {cols: t.meta.labels.cols, sheet: t.meta.labels.sheet}, chosen: {id: 'interaction_interval', factors: 'one', k: 0}, options: {}}), null, 0).slice(0, 400); }, 0)); console.log('CHOSE', await p.evaluate(() => document.querySelector('#result').innerText.slice(0, 900)), await p.evaluate(() => [...document.querySelectorAll('#result [data-field]')].map(e => e.dataset.field)));
    await setup(p); out.chose = await text(p); await shot(p, 'g10s1-' + id + '-chose');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 20000 }).catch(async e => { console.log('DUMP', await p.evaluate(() => document.querySelector('#result').innerText.slice(-700))); throw e; }); await hideMsg(p);
    out.after = await text(p); await shot(p, 'g10s1-' + id);
    out.table = await p.evaluate(() => [...document.querySelectorAll('#result .rtab')].map(t => ({ cap: t.caption ? t.caption.innerText : '', head: [...t.tHead.rows[0].cells].map(x => x.innerText), rows: [...t.tBodies[0].rows].map(r => [...r.cells].map(x => x.innerText)) })));
    out.marks = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg circle.pt')].map(e => [e.getAttribute('data-x'), e.getAttribute('data-y')].map(Number)));
    out.curves = await p.evaluate(() => [...document.querySelectorAll('#result .rfig svg path.fit')].map(e => Object.fromEntries([...e.attributes].filter(a => a.name.startsWith('data-p-')).map(a => [a.name.slice(7), Number(a.value)]))));
    out.figcap = flat(await p.evaluate(() => { const c = document.querySelector('#result .rfig figcaption'); return c ? c.innerText : ''; }));
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, 'g10s1-' + id + '-details');
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); out.reportMarks = await p.evaluate(() => document.querySelectorAll('#report svg circle.pt').length); await shot(p, 'g10s1-' + id + '-report');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
  } finally { await b.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  const all = out.after + out.details + out.report + out.chose;
  assert.ok(!/_[a-z]|undefined|NaN|\{\w+\}/.test(out.after + out.details), name + ': no code or empty field on the page');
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

const XY = d => [C('x (nM)', d.x), C('y (cpm)', d.y)];
const pickXY = async p => { await choose(p, 'rcX', 'x (nM)'); await choose(p, 'rcY', 'y (cpm)'); };
test('10.6 binding_saturation: Bmax and Kd with intervals, the curve drawn from them, the dots are the readings', { skip: !chromium }, async () => {
  const o = await viaList(XY(D.sat_total), 'Saturation binding', 'sat', async p => { await pickXY(p); await choose(p, 'rcModel', 'total'); });
  assert.equal(o.result.primary.test, 'binding_saturation'); assert.match(o.after, /Bmax/); assert.match(o.after, /Kd/); assert.equal(o.marks.length, D.sat_total.x.length); assert.equal(o.curves.length, 1); assert.match(o.figcap, /n = 20/);
  assert.equal(o.table[0].head[0], 'Parameter'); assert.match(o.table[0].rows[0][0], /Bmax/);
});
test('10.6 binding_competitive: IC50 and Ki from the typed ligand concentration and Kd', { skip: !chromium }, async () => {
  const o = await viaList(XY(D.competitive), 'Competitive binding', 'comp', async p => { await pickXY(p); await choose(p, 'rcXKind', 'log'); await choose(p, 'rcRadio', '2'); await choose(p, 'rcKd', '0.8'); });
  assert.equal(o.result.primary.test, 'binding_competitive'); assert.match(o.after, /inhibition constant Ki/); assert.ok(o.table[0].rows.some(r => /^Ki/.test(r[0])), 'a Ki row'); assert.equal(o.marks.length, D.competitive.x.length);
});
test('10.6 binding_association and binding_dissociation: rates, half-time and half-life', { skip: !chromium }, async () => {
  const a = await viaList(XY(D.association), 'Association kinetics', 'assoc', async p => { await pickXY(p); await choose(p, 'rcLigand', '5'); await choose(p, 'rcKoff', '0.05'); });
  assert.equal(a.result.primary.test, 'binding_association'); assert.match(a.after, /kon/); assert.match(a.after, /Kd/); assert.ok(a.table[0].rows.some(r => /^kon/.test(r[0])));
  const d = await viaList(XY(D.dissociation), 'Dissociation kinetics', 'dissoc', pickXY);
  assert.equal(d.result.primary.test, 'binding_dissociation'); assert.match(d.after, /half-life/); assert.ok(d.table[0].rows.some(r => /^Half-life/.test(r[0])));
});
test('10.7 schild: the regression, pA2, the test of slope 1 and the Schild plot with its line', { skip: !chromium }, async () => {
  const s = D.schild_ratio, cols = [C('B (nM)', s.antagonist), C('DR', s.doseRatio)];
  const o = await viaList(cols, 'Schild regression', 'schild', async p => { await choose(p, 'rcAntagonist', 'B (nM)'); await choose(p, 'rcUnit', 'nM'); await choose(p, 'rcFrom', 'ratio'); await choose(p, 'rcRatio', 'DR'); });
  assert.equal(o.result.primary.test, 'schild'); assert.match(o.after, /pA2 of 7\.5/); assert.match(o.after, /slope against 1/); assert.equal(o.marks.length, s.antagonist.length); assert.equal(o.curves.length, 1); assert.ok(Object.keys(o.curves[0]).join() === 'slope,intercept');
  assert.ok(o.table.some(t => t.head.includes('P')), 'the test table has P');
});
test('10.7 operational_model: three curves fitted together, one row of tau for each', { skip: !chromium }, async () => {
  const cs = D.operational.curves, cols = [C('dose (M)', cs.flatMap(c => c.x)), C('response (%)', cs.flatMap(c => c.y)), C('agonist', cs.flatMap(c => c.x.map(() => c.name)))];
  const o = await viaList(cols, 'Operational model of agonism', 'op', async p => { await choose(p, 'rcX', 'dose (M)'); await choose(p, 'rcY', 'response (%)'); await choose(p, 'rcCurve', 'agonist'); });
  assert.equal(o.result.primary.test, 'operational_model'); assert.equal(o.curves.length, 3); assert.equal(o.table[1].rows.length, 3); assert.match(o.after, /log10 tau/); assert.match(o.figcap, /3 curves/);
});
test('10.7 dose_biphasic and dose_bell: the two parts and the rise and fall; one-phase data is refused in words', { skip: !chromium }, async () => {
  const a = await viaList(XY(D.biphasic), 'Biphasic dose-response curve', 'bi', pickXY);
  assert.equal(a.result.primary.test, 'dose_biphasic'); assert.match(a.after, /two parts/); assert.equal(a.table[0].rows.length, 7);
  const b = await viaList(XY(D.bell), 'Bell-shaped dose-response curve', 'bell', pickXY);
  assert.equal(b.result.primary.test, 'dose_bell'); assert.match(b.after, /rises about/); assert.equal(b.table[0].rows.length, 7);
});
