// Job stats-g11-s1, phase 2: the page path (typed rows, the hand-over, the engine adapter) held against the independent reference (docs/jobs/g11-s1/reference.py: numpy, scipy, statsmodels, written from
// the formulas) on every reference dataset; the all-zero upper limit the page works out is held to the reference as well. Run from tally/: node --test tests/stats-g11s1-ref.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js'); require('../source/web/families/labcounts.js');
const E = require('../source/web/engine-adapter.js');
const A = await load();
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g11-s1/' + n, import.meta.url), 'utf8')), D = J('datasets.json'), Rf = J('reference-answers.json');
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const go = async (id, picks) => { const b = H.build({ cols: [{ name: 'A', cells: [] }], labels: { cols: [{ role: 'none' }], sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options: {}, engine: A }); assert.equal(b.ok, true, b.reason + JSON.stringify(b.detail)); const r = plain(await E.run(A, b)); return { b, q: r.primary.result }; };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page path ${a}, reference ${b}`);
const lines = (rows, f) => rows.map(f).join('\n');

for (const [k, d] of Object.entries(D.cfu)) test('cfu ' + k + ': the page path equals the reference', async () => {
  const typed = lines(d.plates, p => [p.dilution, p.count === 'tntc' ? 'TNTC' : p.count, p.volume].join(', ')), r = Rf['cfu_' + k];
  const { b, q } = await go('cfu_count', { cfUnit: 'ml', cfRange: d.range[1] === 250 ? '25-250' : '30-300', cfTyped: typed });
  assert.equal(b.input.plates.length, d.plates.length);
  if (r.cfu === null) { assert.equal(q.cfu, null); near(q.lessThan, r.lessThan, 1e-12, 'detection limit'); near(-Math.log(1 - b.unit.design.level) / b.unit.design.platedAll, r.upper_one_sided, 1e-12, 'one-sided upper limit worked out on the page'); return; }
  near(q.cfu, r.cfu, 1e-12, 'cfu'); assert.equal(q.reported, r.reported); near(q.interval[0], r.interval[0], 1e-8, 'low'); near(q.interval[1], r.interval[1], 1e-8, 'high'); assert.equal(q.method, r.method); assert.equal(q.colonies, r.colonies); assert.equal(q.platesUsed, r.plates);
});
for (const [k, d] of Object.entries(D.mpn)) test('mpn ' + k + ': the page path equals the reference', async () => {
  const r = Rf['mpn_' + k], { q } = await go('mpn', { mpUnit: 'g', mpTyped: lines(d.levels, l => [l.tubes, l.positive, l.volume].join(', ')) });
  if (r.mpn === 0) { assert.equal(q.mpn, 0); near(q.interval[1], r.upper_one_sided, 1e-12, 'upper limit'); return; }
  near(q.mpn, r.mpn, 1e-8, 'mpn'); near(q.seLog, r.seLog, 1e-7, 'se'); near(q.interval[0], r.interval[0], 1e-7, 'low'); near(q.interval[1], r.interval[1], 1e-7, 'high');
});
for (const [k, d] of Object.entries(D.cells)) test('cell counts ' + k + ': the page path equals the reference', async () => {
  const r = Rf['cells_' + k], p = { ccTimeUnit: 'hours' }; if (d.squares) { p.ccSquaresTyped = d.squares.join(' '); p.ccDilution = d.dilution; } if (d.live !== undefined) { p.ccLive = d.live; p.ccDead = d.dead; } if (d.counts) { p.ccT1 = d.counts.t1; p.ccN1 = d.counts.n1; p.ccT2 = d.counts.t2; p.ccN2 = d.counts.n2; }
  const { q } = await go('cell_counts', p);
  if ('conc' in r) { near(q.concentration.cellsPerMl, r.conc, 1e-12, 'cells/mL'); near(q.concentration.sdPerSquare, r.sd, 1e-12, 'sd'); }
  if ('viab' in r) { near(q.viability.proportion, r.viab, 1e-12, 'viability'); near(q.viability.interval[0], r.viab_ci[0], 1e-9, 'wilson low'); near(q.viability.interval[1], r.viab_ci[1], 1e-9, 'wilson high'); }
  if ('td' in r) { if (r.td === null) assert.equal(q.doublingTime.doublingTime, null); else near(q.doublingTime.doublingTime, r.td, 1e-12, 'doubling time'); }
});
for (const [k, d] of Object.entries(D.od)) test('calibration ' + k + ': the page path equals the reference, and the outside flags agree', async () => {
  const r = Rf['od_' + k], { q } = await go('od_calibration', { odScale: d.scale, odTyped: lines(d.x, (x, i) => x + ', ' + d.y[i]), odTypedUnknown: d.unknowns.flatMap(u => u.values.map(v => u.name + ', ' + v)).join('\n') });
  near(q.slope, r.slope, 1e-9, 'slope'); near(q.intercept, r.intercept, 1e-9, 'intercept'); near(q.residualSd, r.residualSd, 1e-9, 'residual sd'); near(q.rSquared, r.rSquared, 1e-9, 'r2');
  r.unknowns.forEach((u, i) => { const e = q.unknowns[i]; near(e.estimate, u.estimate, 1e-8, u.name); assert.equal(e.flags.includes('outside_standards'), u.outside, u.name + ' outside'); assert.equal(e.m, u.m); if (u.interval) { near(e.interval[0], u.interval[0], 1e-6, u.name + ' low'); near(e.interval[1], u.interval[1], 1e-6, u.name + ' high'); } else assert.equal(e.interval, null); });
});
