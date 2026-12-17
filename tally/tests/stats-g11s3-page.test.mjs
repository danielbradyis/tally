// Job stats-g11-s3 (13 Dec 2026): result screens for rows 11.1 (plate_normalise, standard_curve_interpolation) and 10.13 (curve_area, curve_smooth, curve_derivative) on the real page, each from the dashboard
// (start-dashboard.mjs dashFirst): the sheet, a plan, the list, the test picked from it (the columns, or the rows typed, on the "You chose" page), Run test, the Result page, All the details and the Report.
// Each number shown is the engine's own; the Result page and the Report draw the same figure and say the same sentences. Screenshots (1366x768) go to STATS_G11S3_SHOTS when set.
// Run from tally/: node build.mjs && node --test tests/stats-g11s3-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { load } from '../engine/results/index.mjs';
const A = await load();
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g11-s3/datasets.json', import.meta.url), 'utf8'));
const SHOTS = process.env.STATS_G11S3_SHOTS || '';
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
  assert.doesNotMatch(out.after + out.details + out.report, /\bsubjects?\b|housed|\bDied\b|Oscail Office/i, name + ': no animal words, no Died row, never "Oscail Office"');
  assert.doesNotMatch(out.after + out.details + out.report, /[–—]/, name + ': no dash');
  assert.match(out.details, /Unit\s*(Well|Standard|Point)/, name + ': its own unit row in the details');
  const lead = out.afterRaw.split('Result')[1].split(/\n/).map(x => x.trim()).filter(x => /^[A-Z].*\.$/.test(x) && x.length > 60);
  assert.ok(lead.length > 0 && lead.slice(0, 2).every(t => flat(out.report).includes(flat(t))), name + ': the Result lead sentences are the Report sentences ' + JSON.stringify(lead.slice(0, 2)));
  assert.equal(attrs(out.reportSvg, 'data-pts').join('|') + attrs(out.reportSvg, 'data-mean').join('|') + attrs(out.reportSvg, 'data-conc').join('|'), attrs(out.fig, 'data-pts').join('|') + attrs(out.fig, 'data-mean').join('|') + attrs(out.fig, 'data-conc').join('|'), name + ': the same figure on the Report');
  return out;
}
const go = async (name, c, setup, shot_) => { const b = await chromium.launch(); try { return await viaList(b, c, name, shot_, setup); } finally { await b.close(); } };

test('11.1 plate_normalise: columns and words chosen on the page (the LDH words are there); the percentages and the group means are the engine\'s; the figure draws the table\'s means', { skip: !chromium }, async () => {
  const w = D.plate_normalise.three_plates.wells, eng = A.plate_normalise({ wells: w }, { summary: 'mean' }), word = { control: 'max', blank: 'spont', sample: 'smp' };
  const o = await go('Plate normalisation', sheetOf([col('Plate', w.map(x => x.plate)), col('OD (AU)', w.map(x => x.value)), col('Role', w.map(x => word[x.role]))]), async p => {
    await choose(p, 'pnSummary', 'mean'); await choose(p, 'pnValue', 'OD (AU)'); await choose(p, 'pnRole', 'Role'); await choose(p, 'pnPlate', 'Plate'); await waitOpt(p, 'pnCtrlLabel', 'max');
    await choose(p, 'pnCtrlLabel', 'max'); await choose(p, 'pnBlankLabel', 'spont'); await choose(p, 'pnSampleLabel', 'smp'); return flat(await text(p)); }, 'g11s3-pnorm');
  assert.match(o.chose, /maximum release of an LDH kit/); assert.match(o.chose, /spontaneous release of an LDH kit/); assert.equal(o.result.primary.test, 'plate_normalise');
  const groups = ['control', 'blank', 'sample'].map(k => { const v = w.map((x, i) => (x.role === k ? eng.percent[i] : null)).filter(x => x !== null); return v.reduce((s, x) => s + x, 0) / v.length; }), t2 = o.tables[1], means = attrs(o.fig, 'data-mean').map(Number);
  assert.deepEqual(t2.head, ['Group', 'Wells (n)', 'Mean (%)', 'SD (%)', 'Lowest (%)', 'Highest (%)']); assert.deepEqual(o.tables[0].head, ['Plate', 'Control wells (n)', 'Blank wells (n)', '100% signal (AU)', '0% signal (AU)']);
  groups.forEach((m, i) => { assert.equal(Number(t2.rows[i][2].replace('−', '-')) + 0, Number(m.toFixed(1)) + 0); assert.ok(Math.abs(means[i] - m) < 1e-9, 'the bar is at the table mean'); });
  assert.match(o.after, /Each of 55 wells was set between the blank wells \(0%\) and the control wells \(100%\) of its own plate, using the mean of each/); assert.match(o.figcap, /Normalised reading of 55 wells in 3 groups/); assert.match(o.after, /One plate has no blank wells/);
});
test('11.1 standard_curve_interpolation: a curve of four parameters; unknowns read with intervals and flags; the diamonds are at the table\'s concentrations; n and units in the table header', { skip: !chromium }, async () => {
  const d = D.standard_curve.ll4, rows = d.standards.map(s => [s.x, s.y, null]).concat(d.unknowns.flatMap(u => u.values.map(v => [null, v, u.name])));
  const eng = A.standard_curve_interpolation({ x: d.standards.map(s => s.x), y: d.standards.map(s => s.y), unknowns: d.unknowns }, { model: 'LL4', level: 0.95 });
  const o = await go('Standard curve', sheetOf([col('Conc (ng/mL)', rows.map(r => r[0])), col('Signal (AU)', rows.map(r => r[1])), col('Name', rows.map(r => r[2]))]), async p => {
    await choose(p, 'scModel', 'LL4'); await choose(p, 'scX', 'Conc (ng/mL)'); await choose(p, 'scY', 'Signal (AU)'); await choose(p, 'scName', 'Name'); return ''; }, 'g11s3-curve');
  assert.equal(o.result.primary.test, 'standard_curve_interpolation'); assert.deepEqual(o.tables[0].head, ['Sample', 'Wells (n)', 'Reading (AU)', 'Concentration (ng/mL)', '95% CI', 'Flag']);
  assert.match(o.after, /A four-parameter logistic curve was fitted to 16 standards/); assert.match(o.after, /Of 6 unknowns, 5 were read from the curve, each with a 95% interval/);
  const names = attrs(o.fig, 'data-unknown'), conc = attrs(o.fig, 'data-conc').map(Number); const U = eng.unknowns.filter(u => u.estimate !== null);
  assert.deepEqual(names, U.map(u => u.name)); conc.forEach((c, i) => { assert.ok(Math.abs(c - U[i].estimate) <= 1e-9 * Math.abs(c), 'the same estimate in the browser'); const row = o.tables[0].rows.find(r => r[0] === names[i]); assert.equal(Number(row[3].replace(/,/g, '')), Number(U[i].estimate.toPrecision(3))); });
  assert.match(o.figcap, /diamonds with bars: the 5 of 6 unknowns that have a value/); assert.ok(o.tables[0].rows.some(r => r[5] === 'off the curve' && r[3] === 'not given'));
});
test('10.13 curve_area: the baseline typed on the page; the area, its standard error and the peaks are the engine\'s; the shaded polygons add up to the table\'s net area', { skip: !chromium }, async () => {
  const c = D.curve_area, rows = c.x.flatMap((x, i) => c.replicates[i].map(y => [x, y])), eng = A.curve_area({ x: c.x, replicates: c.replicates }, { baseline: 1, minHeight: 0.5, level: 0.95 });
  const o = await go('Area under one curve', sheetOf([col('Time (min)', rows.map(r => r[0])), col('Signal (AU)', rows.map(r => r[1]))]), async p => { await choose(p, 'cvX', 'Time (min)'); await choose(p, 'cvY', 'Signal (AU)'); await choose(p, 'caBase', '1'); await choose(p, 'caMinHeight', '0.5'); return ''; }, 'g11s3-area');
  assert.equal(o.result.primary.test, 'curve_area'); assert.equal(Number(o.tables[0].rows[0][0].replace(/,/g, '')), Number(eng.netArea.toPrecision(4))); assert.match(o.tables[0].head[0], /Net area \(AU × min\)/);
  assert.deepEqual(o.tables[1].head, ['Peak', 'From (min)', 'To (min)', 'At (min)', 'Height (AU)', 'Area']); assert.equal(o.tables[1].rows.length, 3);
  const polys = [...o.fig.matchAll(/data-area="(above|below)" data-pts="([^"]*)"/g)].map(m => ({ s: m[1] === 'above' ? 1 : -1, p: m[2].split(';').map(q => q.split(',').map(Number)) })), area = q => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
  assert.ok(Math.abs(polys.reduce((s, q) => s + q.s * area(q.p), 0) - eng.netArea) < 1e-9, 'the shaded area is the net area'); assert.match(o.figcap, /The curve through 10 points/);
});
test('10.13 curve_smooth and curve_derivative: the neighbours and the slope chosen on the page; the series drawn are the engine\'s', { skip: !chromium }, async () => {
  const c = D.curve_calc, cols = () => sheetOf([col('Time (s)', c.x), col('Signal (AU)', c.y)]);
  const sm = await go('Smoothed curve', cols(), async p => { await choose(p, 'cvX', 'Time (s)'); await choose(p, 'cvY', 'Signal (AU)'); await choose(p, 'csNeighbours', '2'); return ''; }, 'g11s3-smooth'), E1 = A.curve_smooth({ x: c.x, y: c.y }, { neighbours: 2 });
  assert.equal(sm.result.primary.test, 'curve_smooth'); const sp = attrs(sm.fig, 'data-pts')[0].split(';').map(q => q.split(',').map(Number)); sp.forEach((q, i) => assert.equal(q[1], E1.smoothed[i])); assert.deepEqual(sm.tables[0].head, ['Time (s)', 'Signal (AU)', 'Smoothed (AU)']);
  const dv = await go('Slope of a curve', cols(), async p => { await choose(p, 'cvX', 'Time (s)'); await choose(p, 'cvY', 'Signal (AU)'); await choose(p, 'cdOrder', '1'); return ''; }, 'g11s3-slope'), E2 = A.curve_derivative({ x: c.x, y: c.y }, { order: 1 });
  assert.equal(dv.result.primary.test, 'curve_derivative'); const dp = attrs(dv.fig, 'data-pts')[0].split(';').map(q => q.split(',').map(Number)); dp.forEach((q, i) => assert.equal(q[1], E2.derivative[i])); assert.deepEqual(dv.tables[0].head, ['Time (s)', 'Signal (AU)', 'First slope (AU/s)']);
});
