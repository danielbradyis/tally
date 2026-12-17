// Job stats-g3-s4 (14 Dec 2026): the screens of row 3.14's five tests that had none (mixture design, constrained mixture design, mixture-process design and model,
// dynamic parameter design) on the real page, each from the dashboard with no plan from the questions: the sheet as entered, the list reached under the reason, the test
// picked, its columns ticked or its numbers typed on the "You chose" page (errors as check rows tied to their fields), Run test, the Result page, All the details, the Report
// and the Word file. Every figure is held to its table (each plotted mark carries its values). Pictures at 1366 x 768 when STATS_G3S4_SHOTS names a folder.
// Run from tally/: node build.mjs && node --test tests/stats-g3s4-page.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, PAGE } from './wire-three-page.mjs';
import { dashFirst } from './start-dashboard.mjs';
import { D, RF, sig, notesSheet, BOUNDS, mpdSheet, mpfSheet, dynSheet } from './stats-g3s4-data.mjs';
const SHOTS = process.env.STATS_G3S4_SHOTS || '';
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const flat = s => s.replace(/[   ]/g, ' ').replace(/−/g, '-');
const csvOf = c => [c.cols.map(x => x.name).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => (x.cells[r] === undefined ? '' : x.cells[r])).join(','))).join('\n') + '\n';
const text = p => p.evaluate(() => document.querySelector('#result').innerText).then(flat);
const hideMsg = p => p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
const toList = async p => { await p.evaluate(() => { TallyResult.openList(); TallyApp.show('result'); }); await p.waitForSelector('#result .trow'); await hideMsg(p); };
const openNa = p => p.evaluate(() => { const t = document.querySelector('#result .tier.tgl'); if (t && t.getAttribute('aria-expanded') !== 'true') t.click(); });
const tick = (p, field, name, on = true) => p.evaluate(([f, n, on]) => { const e = [...document.querySelectorAll(`#result input[data-field="${f}"]`)].find(x => x.getAttribute('data-col') === n); if (!e) throw new Error('no box ' + n); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, name, on]);
const pick = (p, field, v) => p.evaluate(([f, v]) => { const e = document.querySelector('#result [data-field="' + f + '"]'); if (!e) throw new Error('no field ' + f); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [field, v]);
const form = p => p.evaluate(() => ({ crossed: document.querySelectorAll('#result .conds li.bad').length,
  invalid: [...document.querySelectorAll('#result [aria-invalid="true"]')].map(e => { const r = document.getElementById(e.getAttribute('aria-describedby') || ''); return [e.getAttribute('data-col') || e.getAttribute('data-field'), r ? r.className : null, r ? r.textContent : null]; }) }));
/* the first table of the Result page and the marks of its figure, to hold one to the other */
const readTable = p => p.evaluate(() => { const t = document.querySelector('#result .rtab'); return { head: [...t.querySelectorAll('thead th')].map(x => x.textContent), rows: [...t.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent)) }; });
const marks = (p, sel, attrs) => p.evaluate(([sel, attrs]) => [...document.querySelectorAll('#result .rfig svg ' + sel)].map(e => attrs.map(a => e.getAttribute(a))), [sel, attrs]);

async function viaList(b, c, name, shotName, fill) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] }), p = await ctx.newPage(), errors = [], out = {};
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
    await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
    await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = { cols: a.roles, sheet: a.sheet }; const j = a.roles.findIndex(r => r.role === 'measure'); if (j >= 0) t.meta.cols[j].unit = a.roles[j].unit; TallyApp.changed();
      const an = TallyProjects.project().plan.answers; an.measure = ''; delete an.flow; TallyProjects.save(); }, { roles: c.roles, sheet: c.sheet });
    await toList(p); await openNa(p);
    await p.locator('#result .trow', { hasText: new RegExp('^\\s*' + name) }).first().click();
    out.firstForm = await text(p); out.firstState = await form(p); out.runDisabledFirst = await p.isDisabled('#result .btn.primary');
    if (fill.before) await fill.before(p, out);
    await fill.go(p, out);
    out.chose = await text(p); await shot(p, shotName + '-chose');
    assert.deepEqual((await form(p)).invalid, [], name + ': nothing marked once the form fits');
    assert.ok(!(await p.isDisabled('#result .btn.primary')), name + ': Run test once the form fits');
    await p.locator('#result .btn.primary').click();
    await p.waitForSelector('#result .rcols', { timeout: 60000 }); await hideMsg(p);
    out.after = await text(p); await shot(p, shotName);
    out.table = await readTable(p);
    out.figure = await p.evaluate(() => { const s = document.querySelector('#result .rfig svg'); if (!s) return null; const v = s.getBoundingClientRect(), ts = [...s.querySelectorAll('text')];
      const inside = ts.every(t => { const b = t.getBoundingClientRect(); return b.left >= v.left - 1 && b.right <= v.right + 1 && b.top >= v.top - 1 && b.bottom <= v.bottom + 1; });
      const scale = v.width / (s.viewBox.baseVal.width || v.width), small = ts.filter(t => parseFloat(getComputedStyle(t).fontSize) * scale < 10 - 0.01).map(t => t.textContent);
      return { inside, small, texts: ts.map(t => t.textContent) }; });
    out.tableFits = await p.evaluate(() => { const t = document.querySelector('#result .rtab'), f = document.querySelector('#result .rfig'); return t.scrollWidth <= t.parentElement.clientWidth + 1 && (!f || t.getBoundingClientRect().right <= f.getBoundingClientRect().left + 1); });
    if (fill.after) await fill.after(p, out);
    await p.click('#result details.alld > summary'); out.details = await text(p); await shot(p, shotName + '-details');
    out.result = await p.evaluate(() => JSON.parse(JSON.stringify(TallyProjects.project().result)));
    await p.evaluate(() => TallyApp.show('report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 });
    out.report = flat(await p.evaluate(() => document.querySelector('#report').innerText)); await shot(p, shotName + '-report');
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Supplementary information')?.click());
    out.si = flat(await p.evaluate(() => document.querySelector('#report').innerText));
    await p.evaluate(() => [...document.querySelectorAll('#report button, #report [role=tab]')].find(x => x.textContent.trim() === 'Report')?.click());
    await p.locator('#report button', { hasText: 'Export' }).first().click();
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#report button', { hasText: 'Word (.docx)' }).first().click()]);
    out.word = flat(fs.readFileSync(await d.path(), 'utf8').replace(/<[^>]+>/g, '').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
  } finally { await ctx.close(); }
  assert.deepEqual(errors, [], name + ': no page errors');
  for (const t of [out.after, out.report, out.si, out.word]) assert.doesNotMatch(t, /would have chosen|Tally's choice/, name + ': picked from the list, never set against Tally\'s choice');
  for (const t of [out.after, out.details, out.report, out.si]) { assert.doesNotMatch(t, /\bsubjects?\b/, name + ': runs, not subjects'); assert.doesNotMatch(t, /[a-z]_[a-z]|undefined|NaN|\{\w+\}/, name + ': no code names'); assert.doesNotMatch(t, /[–—]|Oscail Office/, name + ': no dash, no Oscail Office'); }
  assert.equal(out.figure && out.figure.inside, true, name + ': no text past the figure edge');
  assert.deepEqual(out.figure.small, [], name + ': every figure label at least 10 px');
  assert.equal(out.tableFits, true, name + ': the table fits beside the figure at 1366 wide');
  return out;
}
const rowsOf = t => t.rows.map(r => r.map(c => c.replace(/\s/g, '')));
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} against ${b}`);
const copyText = async (p) => { await p.locator('#result [data-copy-runs]').click(); await p.waitForFunction(() => /Copied/.test(document.querySelector('#result .copied').textContent)); return p.evaluate(() => navigator.clipboard.readText()); };

/* the marks of the figure and the rows of the table are the same numbers: every mark's values are found in a table row, to the table's four figures */
const sameBlends = (rows, mk, first, k) => {
  const have = rows.map(r => r.slice(first, first + k).map(v => Number(v.replace(/−/g, '-'))));
  assert.ok(mk.length >= 1, 'the figure has marks');
  for (const [pstr] of mk) { const v = pstr.split('|').map(Number); assert.ok(have.some(r => r.every((t, i) => Math.abs(t - v[i]) <= 5e-4 * Math.max(1, Math.abs(v[i])) + 1e-12)), 'a mark of the figure is a row of the table: ' + pstr); }
  for (const r of have) assert.ok(mk.some(([pstr]) => pstr.split('|').map(Number).every((t, i) => Math.abs(t - r[i]) <= 5e-4 * Math.max(1, Math.abs(r[i])) + 1e-12)), 'a row of the table is a mark of the figure: ' + r);
};
const copied = (t, k, first) => { const lines = t.trim().split('\n').map(l => l.split('\t')); assert.equal(lines[0].length, lines[1].length, 'a header cell for each column');
  for (const r of lines.slice(1)) { const v = r.slice(first, first + k).map(Number); assert.ok(Math.abs(v.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'a copied blend adds up to 1: ' + r.join(',')); } return lines; };

test('mixture design: the {3, 2} lattice as the reference, a plain line and Copy runs, the triangle holds the six blends of the table', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, notesSheet(), 'Mixture design', 'g3s4-mixdesign', { before: async (p, out) => { await pick(p, 'designQ', '13'); out.bad = await form(p); await pick(p, 'designQ', '3'); },
      go: async p => { await pick(p, 'designType', 'lattice'); await pick(p, 'designDegree', '2'); },
      after: async (p, out) => { out.marks = await marks(p, 'circle.run', ['data-p']); out.copy = await copyText(p); } });
    assert.deepEqual(o.bad.invalid.map(q => [q[0], q[1]]), [['designQ', 'bad']], 'the number of components is marked beside its field'); assert.match(flat(o.bad.invalid[0][2]), /number of components must be a whole number from 2 to 12/);
    assert.equal(o.result.primary.test, 'mixture_design');
    assert.ok(o.after.includes('A simplex lattice design of degree 2 in A, B and C has 6 runs.'), o.after);
    assert.match(o.after, /Run\tA\tB\tC\n1\t1\t0\t0\n/); assert.equal(o.table.rows.length, 6);
    assert.match(o.after, /Run the rows in random order, then enter the results in the datasheet\.\n+Copy runs/);
    assert.ok(o.after.includes('(n = 6 runs in the design)'), 'n in the legend');
    sameBlends(o.table.rows, o.marks, 1, 3);
    const c = copied(o.copy, 3, 1); assert.equal(c.length, 7, 'the header and six runs');
    assert.match(o.details, /Units counted\n6 runs/); assert.match(o.details, /Test\nSimplex lattice design of degree 2 of 3 components/);
    assert.ok(o.report.includes('simplex lattice design of degree 2'), o.report.slice(0, 800));
    assert.ok(o.word.includes('simplex lattice'), 'the Word file holds the design');
    assert.ok(o.si.includes('Simplex lattice') || o.report.includes('Simplex lattice'), 'the typed numbers are the data table');
  } finally { await b.close(); }
});

test('constrained mixture design: the vertices and edge centroids as the reference, bounds typed one line each, the region shaded, bad bounds marked', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const o = await viaList(b, notesSheet(), 'Constrained mixture design', 'g3s4-extreme', { before: async (p, out) => {
        await pick(p, 'designBounds', 'Water, 0.1, 1.5\nOil, 0.1, 0.5\nSalt, 0.1, 0.4'); out.bad = await form(p); },
      go: async p => { await pick(p, 'designBounds', BOUNDS); await pick(p, 'designFaces', '1'); },
      after: async (p, out) => { out.marks = await marks(p, 'circle.run', ['data-p']); out.region = await p.evaluate(() => !!document.querySelector('#result .rfig svg path.region')); out.copy = await copyText(p); } });
    assert.deepEqual(o.bad.invalid.map(q => [q[0], q[1]]), [['designBounds', 'bad']]); assert.match(flat(o.bad.invalid[0][2]), /proportions of line 1 must be from 0 to 1/);
    assert.equal(o.result.primary.test, 'extreme_vertices_design');
    assert.ok(o.after.includes('The region of blends of Water, Oil and Salt has 5 vertices, and the design has 11 runs.'), o.after);
    assert.match(o.after, /Run\tPoint\tWater\tOil\tSalt\n1\tVertex\t0\.1\t0\.5\t0\.4\n/); assert.ok(o.after.includes('Edge centroid') && o.after.includes('Overall centroid'));
    assert.equal(o.table.rows.length, 11); sameBlends(o.table.rows, o.marks, 2, 3); assert.equal(o.region, true, 'the region is shaded');
    assert.ok(o.after.includes('Filled circles: vertices. Open circles: face centroids.'), 'the marks named once, in the legend');
    copied(o.copy, 3, 2);
    assert.match(o.details, /Water\n0\.1 to 0\.6/); assert.match(o.details, /Vertices\n5/); assert.match(o.details, /Faces of each dimension\n0 dimensions: 5; 1 dimensions: 5/);
    assert.ok(o.report.includes('made from the vertices of the region set by a lowest and a highest proportion') && o.word.includes('made from the vertices of the region'), 'the Report and the Word file');
    assert.ok(o.report.includes('The runs were those of the extreme vertices design of a constrained mixture region') && !/Fedorov/.test(o.report + o.si), 'the method is named, not the optimal-design search');
  } finally { await b.close(); }
});

test('mixture-process design: every blend crossed with every process combination as the reference, 36 runs, a column in both lists marked', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = mpdSheet();
    const o = await viaList(b, s, 'Mixture-process design', 'g3s4-mixproc-design', { before: async (p, out) => { await tick(p, 'designFactors', 'Water'); await tick(p, 'designProcess', 'Water'); out.bad = await form(p); await tick(p, 'designFactors', 'Water', false); await tick(p, 'designProcess', 'Water', false); },
      go: async p => { for (const n of s.comps) await tick(p, 'designFactors', n); for (const n of s.process) await tick(p, 'designProcess', n); },
      after: async (p, out) => { out.marks = await marks(p, 'circle.run', ['data-p']); out.copy = await copyText(p); } });
    assert.ok(o.bad.invalid.filter(q => q[0] === 'Water').length === 2, 'both boxes of Water marked: ' + JSON.stringify(o.bad.invalid)); assert.match(flat(o.bad.invalid[0][2]), /Water is chosen both as a component and as a process variable\./);
    assert.equal(o.result.primary.test, 'mixture_process_design');
    assert.ok(o.after.includes('The design has 36 runs, made from 6 blends of Water, Oil and Salt and 6 combinations of the process settings.'), o.after);
    assert.match(o.after, /Run\tWater\tOil\tSalt\tTemperature \(°C\)\tpH\n1\t1\t0\t0\t20\t5\n/); assert.equal(o.table.rows.length, 36);
    const distinct = [...new Set(o.table.rows.map(r => r.slice(1, 4).join('|')))]; assert.equal(distinct.length, 6); assert.equal(o.marks.length, 6, 'the figure shows each blend once');
    sameBlends(o.table.rows, o.marks, 1, 3); assert.ok(o.after.includes('Each blend is run at every combination of the process settings.'));
    const c = copied(o.copy, 3, 1); assert.equal(c.length, 37);
    assert.match(o.details, /Combinations of the process settings\n6/); assert.match(o.details, /Units counted\n36 runs/);
    assert.ok(o.report.includes('crossing 6 blends of 3 components (Water, Oil and Salt) with every combination of the settings of 2 process variables'), o.report.slice(0, 900));
  } finally { await b.close(); }
});

test('mixture-process model: coefficients, SE and F as statsmodels, the terms plotted with their intervals, a process column that is words marked', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = mpfSheet(), r = RF['mixture_process_fit_quad_main_one'];
    s.cols.splice(4, 0, { name: 'Operator', cells: s.cols[0].cells.map((_, i) => ['Ann', 'Bo', 'Cy'][i % 3]) }); s.roles.splice(4, 0, { role: 'none' });
    const o = await viaList(b, s, 'Mixture-process model', 'g3s4-mixproc-fit', { before: async (p, out) => { await tick(p, 'designFactors', 'Water'); await tick(p, 'designFactors', 'Oil'); await tick(p, 'designProcess', 'Operator'); out.bad = await form(p);
        await tick(p, 'designProcess', 'Operator', false); await tick(p, 'designFactors', 'Water', false); await tick(p, 'designFactors', 'Oil', false); },
      go: async p => { for (const n of s.comps) await tick(p, 'designFactors', n); for (const n of s.process) await tick(p, 'designProcess', n); await pick(p, 'designModel', 'quadratic'); await pick(p, 'designProcessModel', 'main'); },
      after: async (p, out) => { out.marks = await marks(p, 'circle.term', ['data-term', 'data-est']); } });
    assert.ok(o.bad.invalid.some(q => q[0] === 'Operator' && /Operator has settings that are not numbers\./.test(flat(q[2] || ''))), JSON.stringify(o.bad.invalid));
    assert.equal(o.result.primary.test, 'mixture_process_fit'); assert.equal(o.result.handover.unit.n, 28);
    const pr = o.result.primary.result; near(pr.rSquared, r.rSquared, 1e-9, 'R2'); near(pr.anova.find(a => a.source === 'model').F, r.F, 1e-8, 'F');
    assert.match(o.after, /Term\tCoefficient \(g\)\tSE \(g\)\tt\tP\nWater\t/);
    assert.ok(o.after.includes('The blend and the process settings changed yield.'), o.after); assert.ok(/Quadratic Scheffé model crossed with main-effect process terms, F\(11, 16\) = [\d.]+, P < 0\.001; R² = 0\.993/.test(o.after), o.after);
    assert.equal(o.marks.length, 12, 'every term is plotted'); assert.equal(o.table.rows.length, 12);
    o.marks.forEach(([, est], i) => near(Number(est), r.coef[i], 1e-8, 'plotted term ' + i));
    o.table.rows.forEach((row, i) => near(Number(row[1].replace(/−/g, '-')), r.coef[i], 6e-3, 'tabled term ' + i));
    assert.ok(o.after.includes('(n = 28 runs).'), 'n in the legend'); assert.match(o.details, /Temperature\n2 settings, -1 to 1/); assert.match(o.details, /Lack of fit\nF\(2, 14\)/);
    assert.ok(o.report.includes('Scheffé canonical polynomial crossed with main-effect process terms'), o.report.slice(0, 800));
    for (const l of /Checks\n([\s\S]*?)\n(?:Run again|Figure 1\.)/.exec(o.after)[1].split('\n').filter(Boolean)) assert.ok(o.report.includes(l) || o.si.includes(l), 'the Report holds "' + l + '"');
  } finally { await b.close(); }
});

test('dynamic parameter design: per-run S/N and the response table as the reference, the means plotted as tabled, signal levels typed and checked', { skip: !chromium }, async () => {
  const b = await chromium.launch();
  try {
    const s = dynSheet(), r = RF['dynamic_taguchi_l9_zero_point'], names = { A: 'Pressure', B: 'Speed', C: 'Feed', D: 'Supplier' };
    const o = await viaList(b, s, 'Dynamic parameter design', 'g3s4-dynamic', { before: async (p, out) => { for (const n of s.factors) await tick(p, 'designFactors', n); for (const n of s.responses) await tick(p, 'designResponses', n); out.bad = await form(p);
        await pick(p, 'designSignals', '1, 2, 3'); out.bad2 = await form(p); await pick(p, 'designSignals', '1, two, 3, 4'); out.bad3 = await form(p); },
      go: async p => { await pick(p, 'designSignals', s.signals); await pick(p, 'designDynModel', 'zero_point'); },
      after: async (p, out) => { out.marks = await marks(p, 'circle.mean', ['data-factor', 'data-level', 'data-v']); } });
    assert.ok(o.bad.invalid.some(q => q[0] === 'designSignals' && /Type the signal level of each result column/.test(flat(q[2] || ''))), JSON.stringify(o.bad.invalid));
    assert.ok(o.bad2.invalid.some(q => q[0] === 'designSignals' && /3 signal levels are typed, and 4 result columns are chosen\./.test(flat(q[2] || ''))), JSON.stringify(o.bad2.invalid));
    assert.ok(o.bad3.invalid.some(q => q[0] === 'designSignals' && /The signal levels must be numbers\./.test(flat(q[2] || ''))), JSON.stringify(o.bad3.invalid));
    assert.equal(o.result.primary.test, 'dynamic_taguchi'); assert.equal(o.result.handover.unit.n, 9);
    assert.match(o.after, /Factor\tSetting\tMean S\/N \(dB\)\tRange \(dB\)\tRank\n/);
    const sn = r.tables.sn, top = sn.slice().sort((a, b) => a.rank - b.rank)[0];
    assert.ok(o.after.includes(`${names[top.factor] || top.factor} changed the signal-to-noise ratio most, by ${sig(top.delta, 3)} dB between its settings.`), o.after);
    /* the plotted means are the tabled means, to the table's four figures, and the reference's */
    let k = 0, fac = '';
    for (const row of o.table.rows) { if (row[0]) fac = row[0]; const m = o.marks.find(q => q[0] === fac && q[1] === row[1]); assert.ok(m, 'a mark for ' + fac + ' ' + row[1]); near(Number(m[2]), Number(row[2].replace(/−/g, '-')), 5e-4, 'mark equals table ' + fac + ' ' + row[1]);
      const f = r.tables.sn.find(q => names[q.factor] === fac); near(Number(m[2]), f.means[f.levels.indexOf(row[1] === String(f.levels[0]) ? f.levels[0] : isNaN(Number(row[1])) ? row[1] : Number(row[1]))], 1e-8, 'mark equals the reference ' + fac + ' ' + row[1]); k++; }
    assert.equal(o.marks.length, 12); assert.equal(k, 12);
    assert.match(o.details, /Signal levels\n1, 2, 3, 4/); assert.match(o.details, /Degrees of freedom of the error of a run\n3/); assert.ok(o.details.includes('Each run\nRun\tSlope\tS/N (dB)\tSensitivity (dB)\tError variance'), o.details);
    assert.ok(o.after.includes('No significance test') === false, 'no test is claimed');
    assert.ok(o.report.includes('dynamic characteristic with the zero-point equation'), o.report.slice(0, 800));
    assert.ok(o.report.includes('Range of the signal-to-noise ratio (dB)') || o.si.includes('Range of the signal-to-noise ratio (dB)'), 'the ranges in the Report');
  } finally { await b.close(); }
});
