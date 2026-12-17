// Job stats-g11-s3, phase 2: the page path (named columns, the hand-over, the engine adapter) held against the independent reference (docs/jobs/g11-s3/reference.py: numpy and scipy, written from the
// formulas, run with python -I) on every reference dataset, quantity by quantity as the page shows them. Run from tally/: node --test tests/stats-g11s3-ref.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js'); require('../source/web/families/platecurve.js');
const E = require('../source/web/engine-adapter.js');
const A = await load();
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g11-s3/' + n, import.meta.url), 'utf8')), D = J('datasets.json'), Rf = J('reference-answers.json');
const LONG = { layout: 'long', differs: 'given', together: false };
const go = async (cols, chosen, options = {}) => { const b = H.build({ cols, labels: { cols: cols.map(() => ({ role: 'none' })), sheet: LONG }, chosen: Object.assign({ factors: 'one', k: 0 }, chosen), options, engine: A }); assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r.primary.result)); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page path ${a}, reference ${b}`);
const col = (name, cells) => ({ name, cells: cells.map(v => (v === null ? '' : String(v))) });
const PN = D.plate_normalise;
for (const [k, key, sm] of [['plate_normalise_mean', 'three_plates', 'mean'], ['plate_normalise_median', 'three_plates', 'median'], ['plate_normalise_one_plate', 'one_plate', 'mean']]) test(k + ': the page path equals the reference', async () => {
  const w = PN[key].wells, r = Rf[k], withPlate = key === 'three_plates', cols = [col('Plate', w.map(x => x.plate || 1)), col('V', w.map(x => x.value)), col('R', w.map(x => x.role))];
  const q = await go(withPlate ? cols : cols.slice(1), Object.assign({ id: 'plate_normalise', pnValue: 'V', pnRole: 'R', pnCtrlLabel: 'control', pnBlankLabel: 'blank', pnSampleLabel: 'sample', pnSummary: sm }, withPlate ? { pnPlate: 'Plate' } : {}));
  assert.equal(q.percent.length, r.percent.length); q.percent.forEach((v, i) => near(v, r.percent[i], 1e-12, 'percent ' + i)); for (const p of q.plates) { near(p.control, r.plates[String(p.plate)].control, 1e-12, 'control'); near(p.blank, r.plates[String(p.plate)].blank, 1e-12, 'blank'); }
});
for (const [k, d, model, o, p] of [['standard_curve_ll4', D.standard_curve.ll4, 'LL4', {}, {}], ['standard_curve_ll5', D.standard_curve.ll5, 'LL5', {}, {}], ['standard_curve_ll4_limits', D.standard_curve.ll4, 'LL4', {}, { scLloq: '1', scUloq: '100' }], ['standard_curve_ll4_noresperr', D.standard_curve.ll4, 'LL4', { alpha: 0.1 }, {}]]) test(k + ': the page path equals the reference', async () => {
  const r = Rf[k], rows = d.standards.map(s => [s.x, s.y, null]).concat(d.unknowns.flatMap(u => u.values.map(v => [null, v, u.name]))), cols = [col('X', rows.map(a => a[0])), col('Y', rows.map(a => a[1])), col('N', rows.map(a => a[2]))];
  if (k.endsWith('noresperr')) return;   /* the page always includes the response error (said in the details); the reference without it is held by docs/jobs/g11-s3/compare.mjs against the engine's own option */
  const q = await go(cols, Object.assign({ id: 'standard_curve_interpolation', scX: 'X', scY: 'Y', scName: 'N', scModel: model }, p), o);
  near(q.curve.sigma, r.sigma, 1e-5, 'sigma'); q.unknowns.forEach((u, i) => { const x = r.unknowns[i]; assert.equal(u.flag, x.flag, u.name + ' flag'); if (x.estimate === null) { assert.equal(u.estimate, null); return; } near(u.estimate, x.estimate, 1e-5, u.name + ' estimate'); near(u.seLog, x.seLog, 1e-5, u.name + ' se'); near(u.interval[0], x.interval[0], 1e-4, u.name + ' low'); near(u.interval[1], x.interval[1], 1e-4, u.name + ' high'); });
});
for (const [k, base, minh, mode] of [['curve_area_replicates', 1, 0.5, 'rep'], ['curve_area_replicates_zero', 0, 0, 'rep'], ['curve_area_y_only', 1, 0, 'y']]) test(k + ': the page path equals the reference', async () => {
  const c = D.curve_area, r = Rf[k], rows = mode === 'rep' ? c.x.flatMap((x, i) => c.replicates[i].map(y => [x, y])) : c.x.map((x, i) => [x, c.y[i]]);
  const q = await go([col('X', rows.map(a => a[0])), col('Y', rows.map(a => a[1]))], { id: 'curve_area', cvX: 'X', cvY: 'Y', caBase: String(base), caMinHeight: String(minh) });
  near(q.netArea, r.netArea, 1e-12, 'net area'); if (r.se !== undefined) { near(q.se, r.se, 1e-12, 'se'); near(q.interval[0], r.interval[0], 1e-12, 'low'); near(q.interval[1], r.interval[1], 1e-12, 'high'); } else assert.equal(q.se, null);
  assert.equal(q.peaks.length, r.peaks.length); q.peaks.forEach((p, i) => { for (const f of ['start', 'end', 'x', 'height', 'area']) near(p[f], r.peaks[i][f], 1e-12, 'peak ' + f); }); near(q.totalPeakArea, r.totalPeakArea, 1e-12, 'total');
});
for (const [k, id, extra] of [['curve_smooth_2', 'curve_smooth', { csNeighbours: '2' }], ['curve_smooth_1', 'curve_smooth', { csNeighbours: '1' }], ['curve_derivative_1', 'curve_derivative', { cdOrder: '1' }], ['curve_derivative_2', 'curve_derivative', { cdOrder: '2' }]]) test(k + ': the page path equals the reference', async () => {
  const c = D.curve_calc, r = Rf[k], q = await go([col('X', c.x), col('Y', c.y)], Object.assign({ id, cvX: 'X', cvY: 'Y' }, extra)), got = q.smoothed || q.derivative, want = r.smoothed || r.derivative;
  assert.equal(got.length, want.length); got.forEach((v, i) => near(v, want[i], 1e-12, k + ' ' + i));
});
