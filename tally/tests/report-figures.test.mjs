// Job report-figures (5 Dec 2026; tally/docs/jobs/report-figures-2026-12-05/BRIEF.md). Daniel, 5 Dec 2026
// (design/raw/2026-12-05-daniel-polish-screenshots-review-tables-panel-figures-species-list-session_01UZiJVCuHyTSv8Uu18GMX1r.txt).
// Step 0 pins what the job touches and must keep (every number of the silkworm report); later steps add the must-haves.
// Run from tally/: node --test tests/report-figures.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Adapter = require('../source/web/engine-adapter.js');
const W = require('../source/web/report-writer.js');
const ref = path.join(here, '..', 'docs', 'design', 'figure-style-compare-2026-11-19', 'src');
const rows = fs.readFileSync(path.join(ref, 'silkworm-example.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const diet = rows.map(r => r[1]), order = ['Leaf', 'Blend', 'Pellet'];
const A = await load();
const results = {
  silk: await Adapter.analyse(A, { groups: diet, values: rows.map(r => +r[3] / +r[2] * 100), order }),
  cocoon: await Adapter.analyse(A, { groups: diet, values: rows.map(r => r[2]), order }),
};
const plan = {
  title: 'Silkworm diets', species: 'silkworm', latin: 'Bombyx mori', unit: { one: 'larva', many: 'larvae' },
  housing: 'alone', kept: 'reared', factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, noControl: true,
  measures: [
    { key: 'silk', name: 'Silk productivity', unit: '%', calc: 'silk shell weight divided by cocoon weight, times 100',
      formula: 'silk shell weight / cocoon weight × 100', define: 'silk shell weight as a percentage of cocoon weight' },
    { key: 'cocoon', name: 'Cocoon weight', unit: 'g', unitWord: 'gram' },
  ],
};
const data = { entered: 18, ids: 'W01 to W18', measuredNoun: 'weights', measured: ['Cocoon weight', 'Silk shell weight'], leftOut: [], software: { tally: '1.0', engine: '1.0' } };
const report = W.report(plan, results, data);
const res = report.sections.find(s => s.id === 'results');
const text = x => (Array.isArray(x) ? x.map(text).join('') : typeof x === 'string' ? x : x && typeof x.text === 'string' ? x.text : '');
export const silk = { report, res, results, plan, data, text };

/* ---------- step 0: pins (kept as they are) ---------- */
test('pin: Table 1 cells (n and mean with 95% CI) of the silkworm report', () => {
  assert.deepEqual(res.tables[0].rows.map(r => r.map(text)), [
    ['Leaf', '6', '12.396 (10.972 to 13.820)', '1.760 (1.668 to 1.853)'],
    ['Blend', '6', '15.407 (14.448 to 16.367)', '1.723 (1.644 to 1.802)'],
    ['Pellet', '6', '15.396 (13.927 to 16.866)', '1.785 (1.690 to 1.880)']]);
});
test('pin: every Holm-adjusted P of Table 2 stays (silk 0.0047, 0.9875, 0.0073; cocoon 0.8946, 0.6795, 0.8946)', () => {
  const all = res.tables[1].rows.flat().map(text).join(' ');
  for (const p of ['0.0047', '0.9875', '0.0073', '0.8946', '0.6795']) assert.ok(all.includes(p), p + ' in ' + all);
});
test('pin: Methods and the Results sentence keep their words', () => {
  const methods = text(report.sections.find(s => s.id === 'methods').paragraphs[0]);
  assert.ok(methods.startsWith('Eighteen silkworm larvae (Bombyx mori; W01 to W18) were studied, 6 on each of 3 diets'), methods);
  /* changed in step 1 on Daniel's words (5 Dec 2026: "effect sizes always go in when they're there"): Hedges' g with its CI beside each difference */
  assert.ok(text(res.paragraphs[0]).includes("Pellet minus Blend: −0.011 percentage points, 95% CI −1.566 to 1.544; Hedges' g = −0.01, 95% CI −1.05 to 1.04; t(8.61) = −0.02, P = 0.99"));
});

/* the figures module in a plain context, for the axis and preset pins */
const src = path.join(here, '..', 'source', 'web', 'figures');
export function figures(preset = 'safe-common') {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(here, '..', 'source', 'web', 'stats.js'), 'utf8'), ctx);
  for (const f of ['font-metrics.js', 'core.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'axis-break.js', 'figure.js', 'graphs-relate.js', 'presets.js', 'panel.js'])
    if (fs.existsSync(path.join(src, f))) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
  const F = ctx.TallyFigures;
  F.make.preset = JSON.parse(fs.readFileSync(path.join(src, 'presets.json'), 'utf8')).presets.find(p => p.id === preset);
  return F;
}
test('pin: a bar graph\'s axis still starts at 0', () => {
  const F = figures();
  const r = F.make({ graph: 'bar' }, { yTitle: 'Y', groups: [{ name: 'A', values: [3, 4, 5] }, { name: 'B', values: [6, 7, 8] }] });
  assert.ok(r.ok, r.reason); assert.equal(r.axis.from, 0);
});

/* ---------- must-have 1: Hedges' g with its 95% CI for every pair (Daniel, 5 Dec 2026: "effect sizes always go in when they're there") ---------- */
const GREF = JSON.parse(fs.readFileSync(path.join(here, 'report-figures-g-refs.json'), 'utf8'));
test('every pair of Welch\'s ANOVA (also on logs) and of one-way ANOVA carries Hedges\' g and its 95% CI, as SciPy (6 digits)', async () => {
  for (const c of GREF.cases) {
    const r = await A[c.test](c.groups.map((v, i) => ({ name: 'g' + i, values: v })), {});
    const ps = (r.result || r).effect.pairs;
    for (const w of c.pairs) {
      const q = ps.find(x => x.of[0] === w.of[0] && x.of[1] === w.of[1]), s = q.standardised, what = `${c.name} ${c.test} ${w.of}`;
      for (const [got, want] of [[s.estimate, w.g], [s.ci[0], w.lower], [s.ci[1], w.upper]]) assert.ok(Math.abs(got - want) < 5e-7, `${what}: ${got} against ${want}`);
    }
  }
});

test('Table 2: each pair\'s difference with 95% CI, Hedges\' g with 95% CI and P, a block per measure under its name and unit; Results words name them', () => {
  const t = res.tables[1];
  assert.deepEqual(t.columns.map(text), ["Welch's t-test,\npair of diets", 'Difference\n(95% CI)', "Hedges' g\n(95% CI)", 'P']);
  assert.deepEqual(t.groups, [0, 4]);
  assert.deepEqual(t.rows.map(r => r.map(text)), [
    ['Silk productivity (percentage points)', '', '', ''],
    ['Blend minus Leaf', '3.011 (1.494 to 4.528)', '2.40 (0.90 to 3.84)', '0.0047'],
    ['Pellet minus Blend', '−0.011 (−1.566 to 1.544)', '−0.01 (−1.05 to 1.04)', '0.9875'],
    ['Pellet minus Leaf', '3.000 (1.226 to 4.774)', '2.01 (0.62 to 3.34)', '0.0073'],
    ['Cocoon weight (g)', '', '', ''],
    ['Blend minus Leaf', '−0.037 (−0.143 to 0.068)', '−0.42 (−1.47 to 0.65)', '0.8946'],
    ['Pellet minus Blend', '0.062 (−0.045 to 0.169)', '0.69 (−0.41 to 1.76)', '0.6795'],
    ['Pellet minus Leaf', '0.025 (−0.090 to 0.139)', '0.25 (−0.80 to 1.30)', '0.8946']]);
  /* the g of each row is SciPy's (report-figures-g-refs.json) to the two digits shown */
  for (const [m, rowsOf] of [['silk', [1, 2, 3]], ['cocoon', [5, 6, 7]]]) {
    const c = GREF.cases.find(x => x.name === m && x.test === 'welchanova'), f = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
    for (const [k, of] of [[0, [1, 0]], [1, [2, 1]], [2, [2, 0]]]) { const w = c.pairs.find(x => x.of.join() === of.join()); assert.equal(text(t.rows[rowsOf[k]][2]), `${f(w.g)} (${f(w.lower)} to ${f(w.upper)})`); }
  }
  assert.ok(text(res.paragraphs[0]).includes("The difference and Hedges' g of every pair, each with its 95% CI, are in Table 2."));
});
test('Table 1 headers wrap: the measure and unit on one line, "mean (95% CI)" under it (Daniel, 5 Dec 2026)', () => {
  assert.deepEqual(res.tables[0].columns.map(text), ['Diet', 'Larvae', 'Silk productivity (%)\nmean (95% CI)', 'Cocoon weight (g)\nmean (95% CI)']);
});
test('two groups: Table 2 has the one pair with its difference, Hedges\' g (the engine\'s two-group g) and P', async () => {
  const two = rows.filter(r => r[1] !== 'Pellet'), r2 = { silk: await Adapter.analyse(A, { groups: two.map(r => r[1]), values: two.map(r => +r[3] / +r[2] * 100), order: ['Leaf', 'Blend'] }) };
  const rep = W.report(Object.assign({}, plan, { measures: [plan.measures[0]] }), r2, data), t = rep.sections.find(s => s.id === 'results').tables[1];
  const g = r2.silk.primary.result.standardised;
  assert.equal(t.rows.length, 1, 'one measure: no row of its own');
  assert.equal(text(t.columns[1]), 'Difference (percentage points)\n(95% CI)', 'its unit in the header');
  assert.equal(text(t.rows[0][2]), `${g.estimate.toFixed(2)} (${g.ci[0].toFixed(2)} to ${g.ci[1].toFixed(2)})`);
});

test('Word: Table 2 as the screen has it: headers broken where the writer breaks them, columns only as wide as their content, a measure\'s row across the table', () => {
  const D = require('../source/web/report-docx.js'), t = res.tables[1];
  const bytes = D.build([{ kind: 'table', title: [{ text: 'Table 2.', bold: true }], columns: t.columns, rows: t.rows, groups: t.groups, fit: true }], { title: 'x' });
  const xml = Buffer.from(bytes).toString('utf8'), tbl = /<w:tbl>[\s\S]*?<\/w:tbl>/.exec(xml)[0];
  assert.ok(tbl.includes('Welch&apos;s t-test,</w:t><w:br/><w:t xml:space="preserve">pair of diets') || tbl.includes("Welch's t-test,</w:t><w:br/><w:t xml:space=\"preserve\">pair of diets"), 'header broken with <w:br/>');
  const width = +/<w:tblW w:w="(\d+)"/.exec(tbl)[1] / 1440 * 25.4;
  assert.ok(width < 150, `table ${width.toFixed(0)} mm wide, narrower than the 170 mm text`);
  assert.equal((tbl.match(/<w:gridSpan w:val="4"\/>/g) || []).length, 2, 'one row across the table for each measure');
  assert.ok(tbl.includes('2.40 (0.90 to 3.84)'));
});

/* ---------- must-haves 5 to 8 and the poster's spacing: the figures module ---------- */
test('must-have 7: the y axis starts below the lowest point (1.601 g: from 1.5, not 1.6); a point on the top tick gets half a step above it; 0 stays the base', () => {
  const F = figures(), V = F.ticks.valueAxis;
  assert.deepEqual([V(1.601, 1.92).from, V(1.601, 1.92).step], [1.5, 0.1]);
  assert.equal(V(8.6, 14).to, 15);
  assert.equal(V(0, 9).from, 0);
  const r = F.make({ graph: 'dots', comparisons: 'none' }, { yTitle: 'Cocoon weight (g)', groups: [{ name: 'Leaf', values: [1.655, 1.7, 1.86] }, { name: 'Blend', values: [1.601, 1.71, 1.81] }] });
  assert.ok(r.ok); assert.ok(r.axis.from < 1.601 - 0.05, 'axis from ' + r.axis.from);
});
test('must-have 6: the axis numbers stand 3.5 pt from their tick (was 2 pt)', () => {
  const F = figures(), r = F.make({ graph: 'dots', comparisons: 'none' }, { yTitle: 'Y', groups: [{ name: 'A', values: [3, 4, 5] }, { name: 'B', values: [6, 7, 8] }] });
  const tick = /<g data-el="y-axis">[\s\S]*?<line x1="([\d.]+)" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" stroke="#000000" stroke-width="[\d.]+"\/>/.exec(r.svg), lab = /<g data-el="y-labels"><text x="([\d.]+)"/.exec(r.svg);
  assert.ok(Math.abs(+tick[1] - +lab[1] - 3.5) < 0.01, `tick end ${tick[1]}, label ${lab[1]}`);
});
test('must-have 8: bracket ends flat (none), short (1.4 mm, the default) or long (down to just above the data)', () => {
  const F = figures(), g = [{ name: 'A', values: [3, 4, 5, 4.5] }, { name: 'B', values: [6, 7, 8, 7.5] }, { name: 'C', values: [9, 8.5, 10, 9.5] }];
  const paths = ends => { const r = F.make(Object.assign({ graph: 'dots' }, ends ? { brackets: { ends } } : {}), { yTitle: 'Y', groups: g }); assert.ok(r.ok, r.reason); return [.../<g data-el="pairs">([\s\S]*?)<\/g>/.exec(r.svg)[1].matchAll(/d="([^"]+)"/g)].map(m => m[1]); };
  const arm = d => { const m = /^M[\d.]+ ([\d.]+)V([\d.]+)/.exec(d); return m ? +m[1] - +m[2] : 0; };
  const mm = 72 / 25.4;
  assert.ok(paths('flat').every(d => /^M[\d.]+ [\d.]+H[\d.]+$/.test(d)), 'flat: one line, no ends');
  assert.deepEqual(paths(null), paths('short'), 'short is the default');
  assert.ok(paths('short').every(d => Math.abs(arm(d) - 1.4 * mm) < 0.01), 'short: 1.4 mm ends');
  const long = paths('long'); assert.ok(long.every(d => arm(d) >= 1.4 * mm - 0.01) && long.some(d => arm(d) > 3 * mm), 'long: ends run down towards the data');
});
test('must-have 5: two panels, one with its points heavily overlapping: both draw their points alike (one colour per group across panels)', () => {
  const F = figures();
  const many = Array.from({ length: 60 }, (_, i) => 10 + (i % 7) * 0.01), few = [3, 9, 15];
  const it = (vals, col) => ({ description: { graph: 'dots', comparisons: 'none', key: { show: false } }, data: { yTitle: 'Y', groups: [{ name: 'Leaf', values: vals }, { name: 'Blend', values: vals.map(v => v + 1) }] }, cell: { col, row: 0, cols: 22, rows: 32 } });
  const r = F.panel({ page: { w: 100, h: 70 }, margins: { top: 1, right: 0, bottom: 0, left: 0 }, grid: { square: 2 }, style: { text: 9 } }, [it(many, 0), it(few, 25)]);
  assert.ok(r.ok, r.reason);
  const alphas = [...r.svg.matchAll(/<g data-el="figure"[\s\S]*?<g data-el="points">([\s\S]*?)<\/g>/g)].map(m => { const a = [...m[1].matchAll(/fill-opacity="([\d.]+)"/g)].map(x => +x[1]); return a.length ? Math.min(...a) : 1; });
  assert.equal(alphas.length, 2);
  assert.ok(alphas[0] < 1, 'the crowded panel is see-through: ' + alphas);
  assert.equal(alphas[0], alphas[1], 'both panels alike: ' + alphas);
});
test('group names that would touch step down (never below the journal\'s least size); a size the person typed is kept', () => {
  const F = figures('nature'), g = [{ name: 'Leaf', values: [1.655, 1.7, 1.86] }, { name: 'Blend', values: [1.601, 1.71, 1.81] }, { name: 'Pellet', values: [1.68, 1.75, 1.92] }];
  const size = titles => { const d = F.panel.styled(Object.assign({ graph: 'dots', key: { show: false }, size: { w: 36 } }, titles ? { titles } : {}), { text: { tick: 7, group: 9, title: 7, p: 7 }, point: 1.7, alpha: 1, line: 0.75, key: false, titleFit: 'wrap' }); if (titles) d.titles = Object.assign({}, d.titles, titles); const r = F.make(d, { groups: g, yTitle: 'Cocoon weight (g)' }); return +/<g data-el="x-labels"[^>]*>[\s\S]*?font-size="([\d.]+)"/.exec(r.svg)[1]; };
  const s = size(null);
  assert.ok(s < 9 && s >= 5, 'names stepped down to ' + s + ' pt');
  assert.equal(size({ names: 'kept' }), 9, 'typed size kept');
});

/* fix round (science review, 5 Dec 2026): the pairs' 95% CIs are for each pair alone while their P values are Holm-adjusted; said once. The SD of g is named. */
test('Results say once that the 95% CIs are not adjusted while the P values are, and name the SD behind Hedges\' g', () => {
  const t = text(res.paragraphs[0]);
  assert.ok(t.includes('The 95% CIs are for each pair alone and are not adjusted; the P values are.'), t);
  assert.ok(t.includes("Hedges' g uses the pooled SD of the two groups in each pair."), t);
});

/* fix round (5 Dec 2026): on Poster (A0) the mean marks were small beside the tripled points; and the poster's points were solid blue while the
   journals' were see-through (a few overlapping points in a narrow panel), so the poster looked a darker blue */
const SILK = [{ name: 'Leaf', values: [11.2, 14.6, 12.8, 12.3, 10.8, 12.4] }, { name: 'Blend', values: [16.2, 13.6, 15.9, 15.6, 15.4, 15.6] }, { name: 'Pellet', values: [17.3, 13.5, 16.1, 15.9, 14.0, 15.4] }];
const meanLen = svg => { const g = /<g data-el="summary">([\s\S]*?)<\/g>/.exec(svg)[1]; return Math.max(...[...g.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].filter(m => m[2] === m[4]).map(m => Math.abs(+m[3] - +m[1]))); };
test('the mean mark grows with the points (Poster A0 points three times: mark three times)', () => {
  const F = figures(), mk = size => F.make({ graph: 'dots', comparisons: 'none', points: { size } }, { yTitle: 'Y', groups: SILK }).svg;
  const k = meanLen(mk(5.1)) / meanLen(mk(1.7));
  assert.ok(Math.abs(k - 3) < 0.05, 'mark ' + k.toFixed(2) + ' times');
});

/* round 2 (5 Dec 2026): a long leg never runs down the column of a lower bracket's P value (it read as a line through the words): there it ends as
   a short end; a long leg that reaches the data ends a clear gap above the group's highest point. Spacings grow with poster text. k = 2 wording. */
test('long ends: short where a lower P value stands in the column; above the data by the point radius and a clear gap', () => {
  const F = figures(), mm = 72 / 25.4;
  const r = F.make({ graph: 'dots', brackets: { ends: 'long' } }, { yTitle: 'Y', groups: SILK });
  const g = /<g data-el="pairs">([\s\S]*?)<\/g>/.exec(r.svg)[1];
  const paths = [...g.matchAll(/d="M([\d.]+) ([\d.]+)V([\d.]+)H([\d.]+)V([\d.]+)"/g)].map(m => m.slice(1).map(Number));
  const texts = [...g.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)].map(m => [+m[1], +m[2]]);
  const top = paths.reduce((a, p) => (p[2] < a[2] ? p : a));   // the highest bracket: Leaf to Pellet
  for (const [x, yEnd] of [[top[0], top[1]], [top[3], top[4]]]) assert.ok(Math.abs(yEnd - top[2] - 1.4 * mm) < 0.05, `leg at ${x}: ${((yEnd - top[2]) / mm).toFixed(2)} mm, a short end`);
  const low = paths.reduce((a, p) => (p[2] > a[2] ? p : a));   // the lowest (Leaf to Blend): its legs reach the data
  assert.ok(low[1] - low[2] > 3 * mm, 'the lowest bracket\'s legs run down to the data');
  for (const [gi, yEnd] of [[0, low[1]], [1, low[4]]]) { const edge = Math.min(...r.points.filter(q => q.g === gi).map(q => q.y - q.r)); assert.ok(edge - yEnd >= 1 * mm, `group ${gi}: leg ends ${((edge - yEnd) / mm).toFixed(2)} mm above its highest point`); }
  assert.ok(texts.length === 3);
});
test('Poster text: the gap between tick and number grows with the text (24 pt: 3.5 x 24 / 9 pt)', () => {
  const F = figures(), r = F.make({ graph: 'dots', comparisons: 'none', text: { tick: 24, group: 24, title: 28, p: 24 }, size: { h: 210 } }, { yTitle: 'Y', groups: SILK });
  const tick = /<g data-el="y-axis">[\s\S]*?<line x1="([\d.]+)" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" stroke="#000000" stroke-width="[\d.]+"\/>/.exec(r.svg), lab = /<g data-el="y-labels"><text x="([\d.]+)"/.exec(r.svg);
  assert.ok(Math.abs(+tick[1] - +lab[1] - 3.5 * 24 / 9) < 0.05, `gap ${(+tick[1] - +lab[1]).toFixed(2)} pt`);
});
test('two groups: Hedges\' g uses the pooled SD of the two groups compared', async () => {
  const two = rows.filter(r => r[1] !== 'Pellet'), r2 = { silk: await Adapter.analyse(A, { groups: two.map(r => r[1]), values: two.map(r => +r[3] / +r[2] * 100), order: ['Leaf', 'Blend'] }) };
  const t = text(W.report(Object.assign({}, plan, { measures: [plan.measures[0]] }), r2, data).sections.find(s => s.id === 'results').paragraphs[0]);
  assert.ok(t.includes("Hedges' g uses the pooled SD of the two groups compared.") && !t.includes('in each pair'), t);
});
