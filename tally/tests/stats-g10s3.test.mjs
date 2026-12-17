// Job stats-g10-s3 (Dec 2026): rows 10.2 (ic50-rules, ic50-relative, ic50-absolute, ic50-across-runs), 10.11 (curve_residual_tests, curve_robust), 10.24 (curve_poisson) and 10.25 (curve-parameter-test), node part:
// the hand-over and the engine adapter's run of each test held against the engine called directly; refusals in plain words (no raw code, no em dash); the figure's plotted values equal the table; the words rules; the list,
// the chooser and the lessons are wired; the bend-point rule is labelled provisional. Decisions: docs/jobs/g10-s3/DECISIONS.md. Run from tally/: node --test tests/stats-g10s3.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/receptor.js'); require('../source/web/families/curveforms.js'); require('../source/web/families/curvetests.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const D = JSON.parse(readFileSync(new URL('../docs/jobs/g10-s3/datasets.json', import.meta.url), 'utf8'));
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['ic50-rules', 'ic50-relative', 'ic50-absolute', 'ic50-across-runs', 'curve-parameter-test', 'curve_residual_tests', 'curve_robust', 'curve_poisson'];
const DASH = /[–—]/;
const Cn = (name, v) => ({ name, cells: v.map(String) });
const build = (id, cols, picks, options = {}) => H.build({ cols, labels: { cols: cols.map((c, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const ranWords = async (b, re) => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.primary.result.ok, false); const w = E.stopWords({ ok: false, reason: r.primary.result.reason, detail: null }, tr, { one: 'row', many: 'rows' }); assert.ok(!/_[a-z]|undefined/.test(w) && !DASH.test(w), w); assert.match(w, re); };
const ic = [Cn('Concentration (nM)', D.ic50_ll4.x), Cn('Response (% of control)', D.ic50_ll4.y)], P = { ctX: 'Concentration (nM)', ctY: 'Response (% of control)' };
const part = [Cn('Concentration (nM)', D.ic50_partial.x), Cn('Response (% of control)', D.ic50_partial.y)];
const rob = [Cn('Concentration (nM)', D.robust_ll4.x), Cn('Response (% of control)', D.robust_ll4.y)];
const pois = (d, w = true) => [Cn('Time (h)', d.x), Cn('Count', d.y)].concat(w ? [Cn('Volume (mL)', d.exposure)] : []), PP = { ctX: 'Time (h)', ctY: 'Count', ctW: 'Volume (mL)', ctForm: 'EXP' };
const CASES = [['ic50-rules', ic, { ...P, ctForm: 'LL4' }], ['ic50-rules', ic, { ...P, ctForm: 'LL3' }], ['ic50-relative', ic, { ...P, ctForm: 'LL4' }], ['ic50-absolute', ic, { ...P, ctForm: 'LL4', ctResp: '50' }], ['ic50-absolute', ic, { ...P, ctForm: 'LL3', ctResp: '30' }],
  ['ic50-across-runs', [Cn('IC50 (nM)', D.runs.values)], { ctX: 'IC50 (nM)', ctUnit: 'nM' }], ['curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'b', ctValue: '1' }], ['curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'e', ctValue: '5' }],
  ['curve_residual_tests', ic, { ...P, ctForm: 'LL4' }], ['curve_residual_tests', ic, { ...P, ctForm: 'LOGX' }], ['curve_robust', rob, { ...P, ctForm: 'LL4', ctQ: '1' }], ['curve_robust', rob, { ...P, ctForm: 'LL4', ctQ: '5' }], ['curve_robust', ic, { ...P, ctForm: 'LL4', ctQ: '1' }],
  ['curve_poisson', pois(D.pois), PP], ['curve_poisson', pois(D.pois, false), { ...PP, ctW: undefined }], ['curve_poisson', pois(D.pois_over), PP]];
const cname = (id, p) => id + ' ' + [p.ctForm, p.ctParam, p.ctResp, p.ctQ].filter(Boolean).join(' ');
const factsOf = (r, b) => ({ pr: r.primary.result, T: r.primary.test, unit: b.unit, g: b.unit.design, curve: r.primary.curve, n: b.unit.n, rows: b.unit.rows || 0, left: 0 });

test('registry: the eight tests are one listOnly family, each an engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'curvetests', id); assert.equal(Reg.of(id).listOnly, true, id); assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0].startsWith('IC50, curve tests'))[1], IDS);
});
test('the run of each test through the hand-over and the adapter equals the engine called directly on the same input', async () => {
  for (const [id, cols, picks] of CASES) { const b = build(id, cols, picks), r = await run(b); assert.deepEqual(r.primary.result, plain(A[id](b.input, b.options)), cname(id, picks)); }
});
test('the options reach the engine as the user chose them: the level, the response, the unit, Q and the exposure', () => {
  assert.equal(build('ic50-absolute', ic, { ...P, ctForm: 'LL4', ctResp: '30' }).options.response, 30);
  assert.equal(build('ic50-across-runs', [Cn('IC50 (uM)', D.runs.values)], { ctX: 'IC50 (uM)', ctUnit: 'uM' }).options.unit, 'uM');
  assert.equal(build('curve_robust', rob, { ...P, ctForm: 'LL4', ctQ: '5' }).options.q, 0.05); assert.equal(build('curve_robust', rob, { ...P, ctForm: 'LL4', ctQ: '1' }).options.q, 0.01);
  assert.deepEqual(build('curve_poisson', pois(D.pois), PP).input.exposure, D.pois.exposure); assert.equal(build('curve_poisson', pois(D.pois, false), { ...PP, ctW: undefined }).input.exposure, undefined);
  const t = build('curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'b', ctValue: ' 1.5 ' }); assert.equal(t.input.value, 1.5); assert.equal(t.input.parameter, 'b'); assert.equal(t.input.model, 'LL4');
  assert.equal(build('ic50-relative', ic, { ...P, ctForm: 'LL4' }, { alpha: 0.1 }).options.level, 0.9);
});
test('refusals are in plain words: nothing chosen, a column that is gone, one column in two roles, a missing curve, response, unit, parameter, value or Q', () => {
  said(build('ic50-relative', ic, {}), /column/i);
  said(build('ic50-relative', ic, { ctX: P.ctX, ctY: 'nope', ctForm: 'LL4' }), /nope|column/i);
  said(build('ic50-relative', ic, { ctX: P.ctX, ctY: P.ctX, ctForm: 'LL4' }), /two jobs/);
  said(build('ic50-relative', ic, P), /curve/i);
  said(build('ic50-relative', ic, { ...P, ctForm: 'MM' }), /curve/i);
  said(build('ic50-absolute', ic, { ...P, ctForm: 'LL4' }), /response/i);
  said(build('ic50-absolute', ic, { ...P, ctForm: 'LL4', ctResp: 'half' }), /response level|number/i);
  said(build('ic50-across-runs', [Cn('IC50', D.runs.values)], { ctX: 'IC50' }), /unit/i);
  said(build('curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctValue: '1' }), /parameter/i);
  said(build('curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'Vm', ctValue: '1' }), /parameter/i);
  said(build('curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'b' }), /stated value/i);
  said(build('curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'b', ctValue: 'one' }), /stated value|number/i);
  said(build('curve_robust', rob, { ...P, ctForm: 'LL4' }), /Q|threshold/i);
  said(build('curve_poisson', pois(D.pois), { ...PP, ctW: 'Time (h)' }), /two jobs/);
});
test('engine refusals come back in words: no relative IC50 beyond the bend points, no absolute IC50 with too few points each side, counts not whole, a unit that is not molar', async () => {
  await ranWords(build('ic50-relative', part, { ...P, ctForm: 'LL4' }), /relative IC50.*bend point/i);
  await ranWords(build('ic50-absolute', part, { ...P, ctForm: 'LL4', ctResp: '50' }), /absolute IC50.*each side/i);
  await ranWords(build('ic50-absolute', ic, { ...P, ctForm: 'LL4', ctResp: '400' }), /absolute IC50|reach|response/i);
  await ranWords(build('curve_poisson', [Cn('x', [1, 2, 3, 4, 5, 6]), Cn('y', [9.5, 7, 5, 4, 3, 2])], { ctX: 'x', ctY: 'y', ctForm: 'EXP' }), /whole number/i);
  await ranWords(build('curve_poisson', [Cn('x', [1, 2, 3, 4, 5, 6]), Cn('y', [0, 0, 0, 0, 0, 0])], { ctX: 'x', ctY: 'y', ctForm: 'EXP' }), /zero|fit/i);
  await ranWords(build('ic50-across-runs', [Cn('IC50', [1, 2, -3])], { ctX: 'IC50', ctUnit: 'nM' }), /above zero|result/i);
});
test('the bend-point rule is labelled provisional on the screen, in the table, the caution and the details', async () => {
  for (const id of ['ic50-rules', 'ic50-relative']) {
    const [, cols, picks] = CASES.find(c => c[0] === id), b = build(id, cols, picks), r = await run(b), m = Reg.of(id).model(factsOf(r, b), tr);
    assert.ok(m.cautions.some(t => /provisional/.test(t)), id + ': caution'); if (id === 'ic50-rules') assert.ok(JSON.stringify(m.tables).includes('(provisional)'), 'table'); assert.ok(/provisional/.test(L.WORDS[id][0]), 'list words');
  }
  assert.ok(/provisional/.test(JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8')).tests['ic50-relative'].formal));
});
test('the figure: the plotted points are the input rows and every plotted value is in the table, for each test', async () => {
  const num = (m) => (JSON.stringify(m.tables.map(t => t.rows)).replace(/−/g, '-').match(/-?\d[\d,]*\.?\d*(?:e-?\d+)?/g) || []).map(s => Number(s.replace(/,/g, '')));
  const inTable = (nums, v, tol = 0.006) => nums.some(w => Math.abs(v - w) <= Math.abs(w) * tol + 5e-4);
  for (const [id, cols, picks] of CASES) {
    const b = build(id, cols, picks), r = await run(b), F = Reg.of(id), x = factsOf(r, b), nm = cname(id, picks), m = F.model(x, tr), svg = F.svgOf(x, m, tr), pr = r.primary.result, nums = num(m);
    assert.ok(svg.startsWith('<svg'), nm + ': a figure');
    const pts = [...svg.matchAll(/class="pt"[^>]*data-x="([^"]*)"(?: data-y="([^"]*)")?/g)].map(q => [Number(q[1]), q[2] === undefined ? undefined : Number(q[2])]);
    const refs = [...svg.matchAll(/<line class="ref" data-axis="(\w)" data-v="([^"]*)" data-kind="([^"]*)"/g)].map(q => ({ axis: q[1], v: Number(q[2]), kind: q[3] }));
    const paths = [...svg.matchAll(/<path class="fit"([^>]*)\/>/g)].map(q => Object.fromEntries([...q[1].matchAll(/data-p-(\w+)="([^"]*)"/g)].map(k => [k[1], Number(k[2])])));
    if (id === 'curve-parameter-test') { const T = m.plot.test; assert.equal(pts.length, 1); assert.equal(pts[0][0], pr.estimate); assert.ok(inTable(nums, T.est) && inTable(nums, T.lo) && inTable(nums, T.hi) && inTable(nums, T.value), nm + ': estimate, limits and stated value are in the table');
      const ci = svg.match(/class="ci" data-lo="([^"]*)" data-hi="([^"]*)"/); assert.equal(Number(ci[1]), T.lo); assert.equal(Number(ci[2]), T.hi); assert.equal(refs[0].v, pr.value); continue; }
    if (id === 'curve_residual_tests') { assert.deepEqual(pts.map(q => q[1]), pr.residuals, nm + ': the dots are the engine residuals'); assert.deepEqual(pts.map(q => q[0]), b.unit.design.points.map(q => q[0])); assert.deepEqual(refs.map(q => q.v), [0]); continue; }
    if (id === 'ic50-across-runs') { assert.equal(pts.length, D.runs.values.length); pts.forEach((q, i) => assert.ok(Math.abs(q[1] - (-Math.log10(D.runs.values[i] * 1e-9))) < 1e-9, nm + ': pIC50 of run ' + (i + 1))); assert.ok(inTable(nums, refs[0].v, 0.0006), nm + ': the mean pIC50 is in the table'); continue; }
    if (id === 'curve_robust') { const flagged = pr.outliers.flagged.length; assert.equal(pts.length, b.unit.design.points.length); assert.equal(m.tables.length, flagged ? 2 : 1); if (flagged) assert.equal(m.tables[1].rows.length, flagged);
      const sw = [...svg.matchAll(/class="pt"[^>]*data-series="1"/g)].length; assert.equal(sw, flagged, nm + ': the flagged points are drawn apart'); for (const [k, v] of Object.entries(paths[0])) assert.ok(inTable(nums, v), nm + ': ' + k + ' = ' + v + ' is in the table'); continue; }
    assert.deepEqual(pts.map(q => [q[0], q[1]]), b.unit.design.points.map(p => [p[0], pr.fitted && id === 'curve_poisson' && b.unit.design.exposures ? p[1] / b.unit.design.exposures[b.unit.design.points.indexOf(p)] : p[1]]), nm + ': the dots are the input rows');
    if (id === 'curve_poisson') { for (const [k, v] of Object.entries(paths[0])) assert.ok(inTable(nums, v), nm + ': ' + k + ' = ' + v + ' is in the table'); continue; }
    assert.equal(paths.length, 1, nm + ': the curve'); const Pm = paths[0];
    if (id === 'ic50-rules') { const bd = pr.bend; assert.deepEqual(refs.map(q => q.v), [bd.lower, bd.upper]); assert.ok(inTable(nums, bd.lower) && inTable(nums, bd.upper)); const k = bd.constant; assert.ok(Math.abs(Pm.e * Math.pow(k, -1 / Math.abs(Pm.b)) - bd.lower) <= 1e-6 * bd.lower, nm + ': the bend points are those of the curve drawn'); }
    if (id === 'ic50-relative') { assert.equal(refs[0].v, pr.estimate); assert.ok(inTable(nums, pr.estimate)); assert.ok(Math.abs(Pm.e - pr.estimate) <= 1e-6 * pr.estimate, nm + ': the IC50 is the e of the curve drawn'); const band = svg.match(/class="refband"[^>]*data-lo="([^"]*)" data-hi="([^"]*)"/); assert.equal(Number(band[1]), pr.interval.lower); assert.equal(Number(band[2]), pr.interval.upper); assert.ok(inTable(nums, pr.interval.lower) && inTable(nums, pr.interval.upper)); }
    if (id === 'ic50-absolute') { assert.deepEqual(refs.map(q => q.axis + q.v), ['x' + pr.estimate, 'y' + pr.response]); assert.ok(inTable(nums, pr.estimate) && inTable(nums, pr.response));
      const f = picks.ctForm === 'LL4' ? x2 => Pm.c + (Pm.d - Pm.c) / (1 + Math.pow(x2 / Pm.e, Pm.b)) : x2 => Pm.d / (1 + Math.pow(x2 / Pm.e, Pm.b)); assert.ok(Math.abs(f(pr.estimate) - pr.response) <= 1e-6 * Math.abs(pr.response), nm + ': the curve drawn crosses the response at the IC50'); }
  }
});
test('the sentences and the tables: no em or en dash, no sentence that begins with a bare number, no "Oscail Office", the P value as P = or P <', async () => {
  for (const [id, cols, picks] of CASES) {
    const b = build(id, cols, picks), r = await run(b), m = Reg.of(id).model(factsOf(r, b), tr), nm = cname(id, picks);
    assert.ok(m.words.every(s => !DASH.test(s) && !/^\d/.test(s) && !/Oscail Office/.test(s)), nm + ': the sentences: ' + m.words.join(' | '));
    assert.ok(!DASH.test(JSON.stringify(m.tables) + JSON.stringify(m.cautions) + JSON.stringify(m.est) + m.plot.xlab + m.plot.ylab), nm + ': no em or en dash');
    for (const w of m.words) for (const q of w.matchAll(/\bP\b(?! \()/g)) assert.match(w.slice(q.index, q.index + 4), /^P\s(=|<)\s/, nm + ': a P value is written P = or P <');
  }
  const b = build('curve-parameter-test', ic, { ...P, ctForm: 'LL4', ctParam: 'b', ctValue: '1' }), r = await run(b), m = Reg.of('curve-parameter-test').model(factsOf(r, b), tr);
  assert.match(m.words[0], /P\s=\s0\.0\d\d/); assert.match(m.words[0], /differs from 1/);
  const b2 = build('curve_residual_tests', ic, { ...P, ctForm: 'LOGX' }), r2 = await run(b2); assert.match(Reg.of('curve_residual_tests').model(factsOf(r2, b2), tr).words[0], /P\s<\s0\.001/);
});
test('the quasi-Poisson standard errors are shown, and said, when the counts vary more than a Poisson count; not otherwise', async () => {
  const b = build('curve_poisson', pois(D.pois_over), PP), r = await run(b), m = Reg.of('curve_poisson').model(factsOf(r, b), tr), q = r.primary.result.coefficients[0];
  assert.ok(r.primary.result.warnings.includes('overdispersion_use_quasi')); assert.equal(m.tables[0].head[2], 'SE (quasi-Poisson)'); assert.equal(m.tables[0].rows[0][2], String(Number(q.quasi.se.toPrecision(3)))); assert.ok(m.cautions.some(t => /quasi-Poisson/.test(t)));
  const b2 = build('curve_poisson', pois(D.pois), PP), r2 = await run(b2), m2 = Reg.of('curve_poisson').model(factsOf(r2, b2), tr); assert.equal(m2.tables[0].head[2], 'SE'); assert.ok(!m2.cautions.some(t => /quasi/.test(t)));
});
test('the ROUT table names the rows flagged, one-based as the engine gives them, and a clean data set flags none', async () => {
  const b = build('curve_robust', rob, { ...P, ctForm: 'LL4', ctQ: '1' }), r = await run(b), m = Reg.of('curve_robust').model(factsOf(r, b), tr);
  assert.deepEqual(m.tables[1].rows.map(q => q[0]), ['8', '20']); assert.ok(Math.abs(Number(m.tables[1].rows[0][2]) - (D.robust_ll4.y[7])) < 0.5);
  const b2 = build('curve_robust', ic, { ...P, ctForm: 'LL4', ctQ: '1' }), r2 = await run(b2), m2 = Reg.of('curve_robust').model(factsOf(r2, b2), tr); assert.equal(m2.tables.length, 1); assert.match(m2.words[0], /no outliers/);
});
test('a missing value leaves the row out and counted', () => {
  const y = D.ic50_ll4.y.map(String); y[3] = 'NA'; const b = build('ic50-relative', [Cn('Concentration (nM)', D.ic50_ll4.x), Cn('Response (% of control)', y)], { ...P, ctForm: 'LL4' });
  assert.equal(b.ok, true); assert.equal(b.unit.leftMissing, 1); assert.equal(b.unit.n, 29);
});
test('the family file has no em or en dash in its code and the eight ids each have a lesson', () => {
  const src = readFileSync(new URL('../source/web/families/curvetests.js', import.meta.url), 'utf8');
  assert.ok(!DASH.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'no em or en dash in the family file code');
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8')).tests; for (const id of IDS) { assert.ok(les[id], id + ' has a lesson'); assert.ok(!DASH.test(JSON.stringify(les[id])), id + ': no em or en dash in its lesson'); }
  for (const id of IDS) assert.ok(!DASH.test(L.WORDS[id].join(' ')), id + ': list words');
});
