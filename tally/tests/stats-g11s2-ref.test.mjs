// Job stats-g11-s2, phase 2: the page path (named columns, the hand-over, the engine adapter) held against the independent reference (docs/jobs/g11-s2/reference.py: numpy, scipy, statsmodels, written from
// the formulas, run with python -I) on every reference dataset. The signal to background the page shows (higher control mean over the lower) is worked out from the engine's means and held to the reference as well.
// Run from tally/: node --test tests/stats-g11s2-ref.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js'); require('../source/web/families/assays.js');
const E = require('../source/web/engine-adapter.js');
const A = await load();
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g11-s2/' + n, import.meta.url), 'utf8')), D = J('datasets.json'), Rf = J('reference-answers.json');
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const go = async (id, cols, picks) => { const b = H.build({ cols, labels: { cols: cols.map(() => ({ role: 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options: {}, engine: A }); assert.equal(b.ok, true, b.reason + JSON.stringify(b.detail)); const r = plain(await E.run(A, b)); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return { b, q: r.primary.result }; };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page path ${a}, reference ${b}`);
const letter = r => String.fromCharCode(64 + r);
const ROLE = { pos: 'pos', neg: 'neg', sample: 'smp', blank: 'blk' };
const PQ = { plWell: 'Well', plValue: 'Value', plRole: 'Role', plPosLabel: 'pos', plNegLabel: 'neg', plSampleLabel: 'smp', plBlankLabel: 'blk' };

for (const [k, d] of Object.entries(D.plate_quality)) test('plate quality ' + k + ': the page path equals the reference', async () => {
  const r = Rf['plate_quality_' + k], cols = [{ name: 'Well', cells: d.wells.map(w => letter(w.row) + w.column) }, { name: 'Value', cells: d.wells.map(w => String(w.value)) }, { name: 'Role', cells: d.wells.map(w => ROLE[w.role]) }];
  const { q } = await go('plate_quality', cols, Object.assign({ plSize: String(d.rows * d.columns) }, PQ));
  near(q.zPrime, r.zPrime, 1e-9, "Z'"); near(q.robustZPrime, r.robustZPrime, 1e-9, "robust Z'"); near(q.signalWindow, r.signalWindow, 1e-9, 'signal window');
  near(q.positive.mean, r.positiveMean, 1e-9, 'positive mean'); near(q.negative.mean, r.negativeMean, 1e-9, 'negative mean');
  near(Math.max(q.positive.mean, q.negative.mean) / Math.min(q.positive.mean, q.negative.mean), r.sbHigherOverLower, 1e-9, 'signal to background, higher over lower, as the page works it out');
  for (const nm of ['positive', 'negative']) for (const ax of ['byColumn', 'byRow']) { const dr = q.drift[nm][ax]; if (dr === null) { assert.equal(r[nm + '_' + ax + '_slope'], null, nm + ax + ' none in both'); continue; } near(dr.slope, r[nm + '_' + ax + '_slope'], 1e-8, nm + ' ' + ax + ' slope'); near(dr.p, r[nm + '_' + ax + '_p'], 1e-8, nm + ' ' + ax + ' p'); near(dr.percentAcross, r[nm + '_' + ax + '_percent'], 1e-8, nm + ' ' + ax + ' percent'); }
  near(q.edge.ratio, r.edgeRatio, 1e-9, 'edge ratio'); near(q.edge.welch.p, r.edgeP, 1e-8, 'edge p');
});
for (const [k, d] of Object.entries(D.b_score)) for (const sc of ['mad', 'mad_normal']) test('b-score ' + k + ' (' + sc + '): the page path equals the reference', async () => {
  const r = Rf['b_score_' + k + '_' + sc], cols = [{ name: 'Well', cells: d.wells.map(w => letter(w.row) + w.column) }, { name: 'Value', cells: d.wells.map(w => String(w.value)) }];
  const { q } = await go('b_score', cols, { plWell: 'Well', plValue: 'Value', plNoControls: 'yes', bsScale: sc, plSize: String(d.rows && d.columns ? d.rows * d.columns : 96) });
  assert.equal(q.bScore.length, r.bScore.length); q.bScore.forEach((v, i) => near(v, r.bScore[i], 1e-9, 'b-score ' + i)); near(q.plates[0].mad, r.mad, 1e-9, 'mad');
});
for (const [k, d] of Object.entries(D.qpcr_efficiency)) test('qpcr efficiency ' + k + ': the page path equals the reference', async () => {
  const r = Rf['qpcr_efficiency_' + k], cols = [{ name: 'Amount', cells: d.wells.map(w => String(w.amount)) }, { name: 'Cq', cells: d.wells.map(w => (w.cq === null ? 'Undetermined' : String(w.cq))) }];
  const { q } = await go('qpcr_efficiency', cols, { qeScale: 'amount', qeQty: 'Amount', qeCq: 'Cq' });
  near(q.slope, r.slope, 1e-9, 'slope'); near(q.intercept, r.intercept, 1e-9, 'intercept'); near(q.r2, r.r2, 1e-9, 'R2'); near(q.percent, r.percent, 1e-9, 'efficiency %'); near(q.percentCi[0], r.percentCi[0], 1e-8, 'low'); near(q.percentCi[1], r.percentCi[1], 1e-8, 'high'); assert.equal(q.n, r.n);
});
for (const [k, d] of Object.entries(D.qpcr_normalise)) test('qpcr normalise ' + k + ': the page path equals the reference', async () => {
  const r = Rf['qpcr_normalise_' + k], cols = [{ name: 'Sample', cells: d.wells.map(w => w.sample) }, { name: 'Group', cells: d.wells.map(w => w.group) }, { name: 'Gene', cells: d.wells.map(w => w.gene) }, { name: 'Cq', cells: d.wells.map(w => String(w.cq)) }];
  const p = { qnSample: 'Sample', qnGroup: 'Group', qnGene: 'Gene', qnCq: 'Cq', qnTarget: d.target, qnRef1: d.references[0], qnControl: d.control, qnEff: d.efficiencyPercent ? 'typed' : 'assumed' };
  if (d.references[1]) p.qnRef2 = d.references[1]; if (d.references[2]) p.qnRef3 = d.references[2];
  if (d.efficiencyPercent) p.qnEffTyped = Object.entries(d.efficiencyPercent).map(([g, e]) => g + ', ' + e).join('\n');
  const { q } = await go('qpcr_normalise', cols, p), c = q.comparison;
  for (const [g, x] of Object.entries(r.groups)) { const pr = c.pairs ? c.pairs.find(y => y.of[0] === g) : c; near(pr.foldChange, x.fold, 1e-9, g + ' fold'); near(pr.df, x.df, 1e-8, g + ' df'); if (c.pairs) { near(pr.pHolm, x.pHolm, 1e-8, g + ' Holm P'); near(pr.foldCiSimultaneous[0], x.ciBonferroni[0], 1e-8, g + ' adjusted low'); near(pr.foldCiSimultaneous[1], x.ciBonferroni[1], 1e-8, g + ' adjusted high'); } else { near(pr.p, x.p, 1e-8, g + ' P'); near(pr.foldCi[0], x.ci[0], 1e-8, g + ' low'); near(pr.foldCi[1], x.ci[1], 1e-8, g + ' high'); } }
  for (const s of q.samples) near(s.relative, r.relative[s.sample], 1e-9, 'relative ' + s.sample);
});
