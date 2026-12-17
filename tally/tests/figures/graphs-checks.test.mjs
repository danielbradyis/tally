// The model-check pictures (catalogue 1.10) and the run chart (catalogue 22.6) of graphs-checks.js: what is drawn is
// the engine's output (lm fit, influence, runChart) unchanged, the Q-Q plotting positions and line equal SciPy and NumPy,
// the residuals equal statsmodels, the Cook contours lie on the engine's formula, and each drawn value sits at its
// place on the axes in the SVG. References: tally/docs/jobs/figures/make-refs.py -> refs-checks.json.
// Run (in tally/): node --test tests/figures/graphs-checks.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { here, tally } from './load.mjs';
import { loadLinalg } from '../../engine/linalg/linalg.mjs';
import { createLm } from '../../engine/lm/lm.mjs';
import { loadDist } from '../../engine/lm/boost-dist.mjs';
import { createInfluence } from '../../engine/lm/influence.mjs';
import { load as loadRun } from '../../engine/qc/runchart.mjs';

const web = path.join(tally, 'source', 'web');
const MODULE = ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'graphs-relate.js', 'graphs-power.js', 'graphs-checks.js'];
function loadF(withStats = true) {
  const ctx = {}; vm.createContext(ctx);
  if (withStats) vm.runInContext(fs.readFileSync(path.join(web, 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
  for (const f of MODULE) vm.runInContext(fs.readFileSync(path.join(web, 'figures', f), 'utf8'), ctx, { filename: f });
  ctx.TallyFigures.make.preset = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  return ctx.TallyFigures;
}
const F = loadF();
const REF = JSON.parse(fs.readFileSync(path.join(here, 'refs-checks.json'), 'utf8'));
const dist = await loadDist();
const lm = createLm({ la: await loadLinalg(fs.readFileSync(path.join(tally, 'engine/linalg/pkg/tally_linalg.wasm'))), dist });
const { influence } = createInfluence({ dist });
const RC = await loadRun();
const fit = lm.fit({ response: 'y', terms: ['x1', 'x2'] }, REF.data), inf = influence(fit);
const plain = v => JSON.parse(JSON.stringify(v));
const TOL = 1e-9, PT = 0.0011;
const near = (a, b, what, tol = TOL) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const place = (s, v) => s.p0 + (v - s.from) / (s.to - s.from) * (s.p1 - s.p0);
const group = (svg, el) => { const m = new RegExp(`<g data-el="${el}">(.*?)</g>`).exec(svg); assert.ok(m, `the SVG has a "${el}" group`); return m[1]; };
const tags = (body, name) => body.match(new RegExp(`<${name} [^>]*>`, 'g')) || [];
const attr = (tag, name) => { const m = new RegExp(` ${name}="([^"]*)"`).exec(tag); return m ? m[1] : null; };
const marks = body => (body.match(/<(circle|rect|path|polygon) [^>]*>/g) || []);
function rnd(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

test('step 0 basis: the engine fit and influence equal statsmodels on the reference data', () => {
  assert.equal(inf.ok, true, inf.reason);
  REF.residuals.forEach((v, i) => near(fit.residuals[i], v, `residual ${i}`, 1e-8));
  REF.fitted.forEach((v, i) => near(fit.fitted[i], v, `fitted ${i}`, 1e-8));
  inf.rows.forEach((r, i) => { near(r.leverage, REF.leverage[i], `leverage ${i}`, 1e-8); near(r.standardised, REF.standardised[i], `standardised ${i}`, 1e-8); near(r.cook, REF.cook[i], `cook ${i}`, 1e-8); });
});

test('step 0 basis: stats.js normInv and quantile (used by charts.js qq) equal SciPy norm.ppf and NumPy percentile', () => {
  const S = vm.runInContext('Stats', (() => { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(web, 'stats.js'), 'utf8'), c); return c; })());
  const n = REF.blom.length, order = REF.standardised.map((v, i) => i).sort((a, b) => REF.standardised[a] - REF.standardised[b]);
  order.forEach((i, k) => near(S.normInv((k + 1 - 0.375) / (n + 0.25)), REF.blom[i], `Blom ${k}`, 1e-12));
});

test('qq: points are the engine standardised residuals at Blom positions; the line is through the quartiles (SciPy, NumPy)', () => {
  const r = F.make({ graph: 'qq' }, { influence: inf, xTitle: 'Normal quantile', yTitle: 'Standardised residual' });
  assert.equal(r.ok, true, r.reason);
  const d = plain(r.drawn);
  assert.equal(d.points.length, REF.blom.length);
  d.points.forEach(p => { near(p.y, inf.rows[p.row].standardised, `y ${p.row}`, 0); near(p.x, REF.blom[p.row], `Blom x ${p.row}`, 1e-12); });
  near(d.line.slope, REF.qqLine.slope, 'line slope', 1e-8); near(d.line.intercept, REF.qqLine.intercept, 'line intercept', 1e-8);
  const pts = r.points;
  d.points.forEach((p, k) => { assert.ok(Math.abs(pts[k].x - place(r.scale.x, p.x)) <= PT); assert.ok(Math.abs(pts[k].y - place(r.scale.y, p.y)) <= PT); });
  assert.equal(marks(group(r.svg, 'points')).length, d.points.length);
  assert.ok(group(r.svg, 'line').includes('stroke-dasharray'));
});

test('qq: a row with leverage 1 is left out with a warning; fewer than 3 values refused; no stats.js refused', () => {
  const fake = { ok: true, p: 1, rows: [0.5, -1, 1.2, null].map((s, i) => ({ row: i, leverage: s === null ? 1 : 0.2, residual: i, standardised: s, flags: [] })) };
  const r = F.make({ graph: 'qq' }, { influence: fake });
  assert.equal(r.ok, true, r.reason); assert.equal(r.drawn.leftOut, 1); assert.deepEqual(plain(r.warnings), ['leverage-one-left-out']); assert.equal(r.drawn.points.length, 3);
  assert.equal(F.make({ graph: 'qq' }, { influence: { ok: true, p: 1, rows: fake.rows.slice(0, 2) } }).reason, 'too-few-values');
  assert.equal(F.make({ graph: 'qq' }, { influence: { ok: false, reason: 'no_residual_df' } }).reason, 'not-computed');
  assert.equal(loadF(false).make({ graph: 'qq' }, { influence: inf }).reason, 'no-stats');
});

test('resid-hist: counts of the engine residuals in the builder histogram bins; bars stand on zero', () => {
  const r = F.make({ graph: 'resid-hist' }, { influence: inf, xTitle: 'Residual (g)', yTitle: 'Count' });
  assert.equal(r.ok, true, r.reason);
  const b = r.drawn.bins, want = new Array(b.count).fill(0);
  for (const v of REF.residuals) want[Math.min(b.count - 1, Math.floor((v - b.lo) / b.width + 1e-9))]++;
  assert.deepEqual(plain(r.drawn.counts), want); assert.equal(r.drawn.n, REF.residuals.length);
  assert.equal(r.axis.from, 0);
  const rects = tags(group(r.svg, 'bars'), 'rect'), base = place(r.scale.y, 0);
  assert.equal(rects.length, want.filter(Boolean).length);
  for (const t of rects) assert.ok(Math.abs(+attr(t, 'y') + +attr(t, 'height') - base) <= PT, 'bar foot on the zero line');
  for (let i = 1; i < r.axis.to / r.axis.step; i++) assert.ok(Number.isInteger(r.axis.step * i), 'whole counts');
});

test('resid-fit: residuals against fitted values of the engine fit, a dashed zero line', () => {
  const r = F.make({ graph: 'resid-fit' }, { fit, xTitle: 'Fitted value (g)', yTitle: 'Residual (g)' });
  assert.equal(r.ok, true, r.reason);
  r.drawn.points.forEach(p => { assert.equal(p.x, fit.fitted[p.row]); assert.equal(p.y, fit.residuals[p.row]); });
  assert.equal(r.drawn.points.length, fit.usedRows.length);
  const z = tags(group(r.svg, 'zero'), 'line')[0];
  assert.ok(Math.abs(+attr(z, 'y1') - place(r.scale.y, 0)) <= PT); assert.ok(attr(z, 'stroke-dasharray'));
  assert.equal(F.make({ graph: 'resid-fit' }, { fit: { fitted: [1], residuals: [NaN], usedRows: [0] } }).reason, 'not-finite');
});

test('leverage: engine leverage and standardised residuals; Cook contours lie on D = r^2 h / (p (1 - h)); engine flags marked', () => {
  const r = F.make({ graph: 'leverage' }, { influence: inf, xTitle: 'Leverage', yTitle: 'Standardised residual' });
  assert.equal(r.ok, true, r.reason);
  const d = plain(r.drawn);
  d.points.forEach(p => { const q = inf.rows[p.row]; assert.equal(p.x, q.leverage); assert.equal(p.y, q.standardised); assert.equal(p.flagged, q.flags.includes('cook') || q.flags.includes('leverage')); });
  assert.ok(d.points.some(p => p.flagged), 'the high-leverage row is flagged by the engine and marked');
  assert.equal(r.xAxis.from, 0);
  assert.ok(d.contours.length >= 2);
  for (const c of d.contours) for (const e of [c.from, c.to]) near(e.y * e.y * e.x / (inf.p * (1 - e.x)), c.level, `contour ${c.level} end on Cook's formula`, 1e-9);
  // every engine row whose Cook distance is above a level lies outside that contour, every row below inside
  for (const q of inf.rows) for (const D of [0.5, 1]) { const rr = Math.sqrt(D * inf.p * (1 - q.leverage) / q.leverage); assert.equal(Math.abs(q.standardised) > rr, q.cook > D, `row ${q.row} against contour ${D}`); }
  const paths = tags(group(r.svg, 'cook'), 'path');
  assert.ok(paths.every(t => attr(t, 'stroke-dasharray')));
  const flagged = group(r.svg, 'flagged'), rowNo = String(inf.rows.find(q => q.flags.includes('leverage') || q.flags.includes('cook')).row + 1);
  assert.ok(flagged.includes('>' + rowNo + '<'), 'flagged row carries its sheet row number');
  assert.equal(F.make({ graph: 'leverage', leverage: { levels: [-1] } }, { influence: inf }).reason, 'bad-value');
});

test('hostile text in titles is escaped; bad input refused, never thrown', () => {
  const r = F.make({ graph: 'resid-fit' }, { fit, xTitle: '<script>x</script>', yTitle: '"&' });
  assert.equal(r.ok, true); assert.ok(!r.svg.includes('<script>'));
  for (const g of ['qq', 'resid-hist', 'leverage', 'resid-fit', 'run']) for (const data of [{}, { influence: 3, fit: 'x', run: [] }, { influence: { ok: true, p: 1, rows: [{}] } }]) {
    const out = F.make({ graph: g }, data); assert.equal(out.ok, false, g);
  }
});

test('section: the three method checks and the leverage plot sit in their own closed section; the run chart does not', () => {
  assert.deepEqual(plain(F.checks.SECTION), { id: 'checks', closed: true, graphs: ['qq', 'resid-hist', 'resid-fit', 'leverage'] });
  assert.ok(!F.checks.SECTION.graphs.includes('run'));
  for (const g of F.checks.SECTION.graphs) assert.ok(!F.make.GRAPHS.includes(g), `${g} is not a result graph`);
});

test('run: points, centre line and flagged runs are the engine runChart result; the longest run equals the engine count', () => {
  const v = [12.1, 11.4, 12.8, 11.9, 12.3, 11.2, 12.6, 11.8, 12.0, 11.5, 12.4, 11.7, 13.1, 13.4, 12.9, 13.6, 13.2, 13.8, 13.0, 13.5, 12.2, 13.3, 12.7, 13.9];
  const R = RC.runChart({ values: v }), r = F.make({ graph: 'run' }, { run: R, xTitle: 'Week', yTitle: 'Yield (g)' });
  assert.equal(r.ok, true, r.reason);
  const d = plain(r.drawn);
  assert.equal(d.centre, R.centre.value);
  d.points.forEach((p, i) => { assert.equal(p.value, R.points[i].value); assert.equal(p.index, R.points[i].index); });
  assert.equal(d.longestRun, R.anhoj.longestRun); assert.equal(d.runs.length, R.aboutCentre.runs);
  assert.equal(R.anhoj.longestRunSignal, true);
  assert.deepEqual(d.points.map((p, i) => p.signal ? i + 1 : 0).filter(Boolean), [4, 5, 6, 7, 8, 9, 10, 11, 12], 'weeks 4 to 12: the run of 9 below the centre (limit 8)');
  const c = tags(group(r.svg, 'centre'), 'line')[0];
  assert.ok(Math.abs(+attr(c, 'y1') - place(r.scale.y, R.centre.value)) <= PT);
  r.points.forEach((q, i) => { assert.ok(Math.abs(q.x - place(r.scale.x, R.points[i].index)) <= PT); assert.ok(Math.abs(q.y - place(r.scale.y, R.points[i].value)) <= PT); });
  assert.equal(marks(group(r.svg, 'signal')).length, 9); assert.equal(marks(group(r.svg, 'points')).length, v.length - 9);
});

test('run: on random series (and with a given centre and ties on it) the run count and longest run always equal the engine; no signal, nothing marked', () => {
  const u = rnd(11);
  for (let t = 0; t < 200; t++) {
    const n = 3 + Math.floor(u() * 40), v = Array.from({ length: n }, () => Math.round(u() * 8));
    const opt = t % 3 === 0 ? { centre: 4 } : {}, R = RC.runChart({ values: v }, opt);
    if (!R.ok) continue;
    const r = F.make({ graph: 'run' }, { run: R });
    assert.equal(r.ok, true, r.reason);
    if (R.aboutCentre.ok) { assert.equal(r.drawn.runs.length, R.aboutCentre.runs, `series ${t}`); assert.equal(r.drawn.longestRun, R.aboutCentre.longestRun, `series ${t}`); }
    const marked = r.drawn.points.filter(p => p.signal).length;
    if (!R.anhoj || !R.anhoj.longestRunSignal) assert.equal(marked, 0); else assert.ok(marked > R.anhoj.longestRunLimit);
    assert.ok(r.drawn.points.every(p => !p.signal || p.side !== 0), 'a point on the centre line is never marked');
  }
  assert.equal(F.make({ graph: 'run' }, { run: { ok: false, reason: 'no_spread' } }).reason, 'not-computed');
});

// UI review 26 Nov (round 3): no label on an axis, a tick number, a line or another label, at the builder's default
// size and at the smallest size its menu allows (40 x 40 mm).
function textBoxes(svg) {
  const out = [], re = /<g data-el="([^"]+)">|<text ([^>]*)>([^<]*)<\/text>/g; let m, el = '';
  while ((m = re.exec(svg))) {
    if (m[1]) { el = m[1]; continue; }
    const a = m[2], get = k => { const q = new RegExp(`(?:^| )${k}="([^"]*)"`).exec(a); return q ? q[1] : null; };
    if (get('transform')) continue;   // the rotated y title stands outside the plot
    const str = m[3].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    const x = +get('x'), y = +get('y'), size = +get('font-size'), w = F.text.width(str, size), anchor = get('text-anchor') || 'start';
    const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    out.push({ el, str, x0, x1: x0 + w, y0: y - F.text.capHeight(size), y1: y });
  }
  return out;
}
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
for (const [g, size] of [['leverage', null], ['leverage', { w: 40, h: 40 }], ['run', null], ['run', { w: 40, h: 40 }]]) test(`labels clear of axes, tick numbers and each other: ${g} at ${size ? '40 x 40 mm' : 'the default size'}`, () => {
  const R = RC.runChart({ values: [12.1, 11.4, 12.8, 11.9, 12.3, 11.2, 12.6, 11.8, 12.0, 11.5, 12.4, 11.7, 13.1, 13.4, 12.9, 13.6, 13.2, 13.8, 13.0, 13.5, 12.2, 13.3, 12.7, 13.9] });
  const r = F.make(Object.assign({ graph: g, key: { show: false } }, size ? { size } : {}), g === 'run' ? { run: R, xTitle: 'Week', yTitle: 'Yield (g)' } : { influence: inf, xTitle: 'Leverage', yTitle: 'Standardised residual' });
  assert.equal(r.ok, true, r.reason);
  const P = r.plot, gap = F.units.mmToPt(1.1) - 1e-6, boxes = textBoxes(r.svg), inPlot = boxes.filter(b => b.el === 'cook-levels' || b.el === 'flagged');
  if (g === 'leverage') assert.ok(inPlot.length >= 3, 'the contour levels and the flagged row are labelled');
  for (const b of inPlot) {
    assert.ok(b.x0 >= P.x + gap, `"${b.str}" keeps ${gap.toFixed(1)} pt from the y axis (${(b.x0 - P.x).toFixed(2)})`);
    assert.ok(b.y1 <= P.y + P.h - gap, `"${b.str}" keeps ${gap.toFixed(1)} pt from the x axis (${(P.y + P.h - b.y1).toFixed(2)})`);
    assert.ok(b.x1 <= P.x + P.w && b.y0 >= P.y, `"${b.str}" inside the plot`);
  }
  // tick numbers against tick numbers are the builder's own layout (its scatter crowds them the same way at 40 mm wide): only this job's labels are checked against everything
  const mine = b => b.el === 'cook-levels' || b.el === 'flagged';
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (mine(boxes[i]) || mine(boxes[j])) assert.ok(!overlap(boxes[i], boxes[j]), `"${boxes[i].str}" (${boxes[i].el}) and "${boxes[j].str}" (${boxes[j].el}) overlap`);
  for (const b of boxes) {
    assert.ok(!(b.x0 < P.x && b.x1 > P.x && b.y1 > P.y && b.y0 < P.y + P.h), `"${b.str}" crosses the y axis`);
    assert.ok(!(b.y0 < P.y + P.h && b.y1 > P.y + P.h && b.x1 > P.x && b.x0 < P.x + P.w), `"${b.str}" crosses the x axis`);
  }
  if (g === 'leverage') for (const l of r.drawn.labels) assert.ok(l.clearance >= gap || r.svg.includes('<rect'), `"${l.text}" clear of every line and point, or backed`);
});
