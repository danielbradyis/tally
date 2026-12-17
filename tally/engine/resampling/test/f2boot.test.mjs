// f2boot.mjs against test/refs-f2boot.json (independent NumPy / SciPy recomputation, test/f2boot.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createF2Bootstrap, f2Rows } from '../f2boot.mjs';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = json('f2-data.json'), refs = json('refs-f2boot.json');
const dist = await loadDist(), fb = createF2Bootstrap({ dist });
const near = (got, want, what, tol = 1e-9) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);
const runs = Object.fromEntries(Object.entries(data.cases).map(([id, c]) => [id, fb.run(c.ref, c.test, { R: refs.R, seed: refs.seed, level: refs.level, truncateAt85: c.truncateAt85 })]));

test('every number against the NumPy recomputation (same resamples), 3 cases', () => {
  for (const [id, want] of Object.entries(refs.cases)) {
    const r = runs[id];
    assert.equal(r.pointsUsed, want.pointsUsed, id);
    near(r.f2, want.f2, id + ' f2'); near(r.f2Expected, want.f2Expected, id + ' expected f2');
    if (want.f2BiasCorrected === null) assert.equal(r.f2BiasCorrected, null); else near(r.f2BiasCorrected, want.f2BiasCorrected, id + ' bias-corrected');
    near(r.replicates.reduce((s, v) => s + v, 0) / r.R, want.meanReplicates, id + ' mean of resamples'); near(r.se, want.se, id + ' se');
    near(r.percentile.lower, want.percentile[0], id + ' percentile lower'); near(r.percentile.upper, want.percentile[1], id + ' percentile upper');
    near(r.bca.acceleration, want.acceleration, id + ' acceleration'); near(r.bca.z0, want.z0, id + ' z0');
    near(r.bca.levels[0], want.bcaLevels[0], id + ' BCa level'); near(r.bca.lower, want.bca[0], id + ' BCa lower');
    // SciPy's own BCa (per-sample jackknife, mid-rank z0, another quantile rule): approximate only, lower limits to 0.01 f2 units
    near(r.bca.lower, want.scipyBca[0], id + ' BCa lower vs SciPy', 0.01 / Math.abs(want.scipyBca[0]));
  }
});

test('plain f2 comes from qc (imported), refusal path, similarity flags', () => {
  const A = runs.A;
  assert.equal(A.qc.refused, true); assert.ok(A.qc.failedChecks.includes('cv'));
  assert.equal(A.f2, A.qc.f2Unchecked);
  assert.equal(A.similar.percentile, A.percentile.lower >= 50); assert.equal(runs.B.similar.bca, false);
  assert.equal(runs.C.qc.truncatedAt85, true);
  assert.deepEqual(fb.run([[1, 2]], [[1, 2]]).error, 'units_invalid');
});

test('deliberate errors are caught', () => {
  const c = data.cases.C, w = refs.cases.C;
  const strat = fb.run(c.ref, c.test, { R: 2000, seed: 7, truncateAt85: true, jackknife: 'stratified' });
  assert.ok(Math.abs(strat.bca.acceleration - w.acceleration) > 1e-4, 'stratified jackknife differs on unequal groups');
  const noTrunc = fb.run(c.ref, c.test, { R: 2000, seed: 7 });
  assert.notEqual(noTrunc.pointsUsed, w.pointsUsed);
  // pooling both products as one (no strata) would change f2 of a resample
  const rows = c.ref.concat(c.test), mixed = [0, 1, 12, 13, 14];
  assert.notEqual(f2Rows(rows, 12, 4, mixed), f2Rows(rows, 13, 4, mixed));
});

// R references (test/f2boot.R, refs-f2boot-r.json): boot::boot.ci on the same resamples, and the bootf2 package itself.
const rr = json('refs-f2boot-r.json');
test('R boot.ci on the same resamples: points, acceleration, percentile and BCa limits at 1e-9', () => {
  for (const [id, { sameResamples: w }] of Object.entries(rr.cases)) {
    const r = runs[id];
    assert.equal(r.pointsUsed, w.pointsUsed, id);
    near(r.f2, w.f2, id + ' f2'); near(r.f2Expected, w.f2Expected, id + ' expected');
    if (w.f2BiasCorrected === null) assert.equal(r.f2BiasCorrected, null, id); else near(r.f2BiasCorrected, w.f2BiasCorrected, id + ' bias-corrected');
    near(r.se, w.se, id + ' se'); near(r.bca.acceleration, w.acceleration, id + ' acceleration');
    near(r.percentile.lower, w.percentile[0], id + ' percentile lower'); near(r.percentile.upper, w.percentile[1], id + ' percentile upper');
    near(r.bca.lower, w.bca[0], id + ' BCa lower'); near(r.bca.upper, w.bca[1], id + ' BCa upper');
  }
});
test('R bootf2 0.4.1 (its own resamples): f2, expected and bias-corrected f2 at 1e-9; limits within Monte Carlo tolerance', () => {
  for (const [id, { bootf2: w }] of Object.entries(rr.cases)) {
    const r = runs[id];
    near(r.f2, w.f2, id + ' bootf2 est.f2'); near(r.f2Expected, w.f2Expected, id + ' bootf2 exp.f2');
    if (w.f2BiasCorrected === null) assert.equal(r.f2BiasCorrected, null, id); else near(r.f2BiasCorrected, w.f2BiasCorrected, id + ' bootf2 bc.f2');
    assert.deepEqual(w.pointsPerResample, [r.pointsUsed, r.pointsUsed], id + ' bootf2 used the same points in every resample');
    const within = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${id} ${what}: got ${got}, bootf2 ${want}, tolerance ${tol}`);
    within(r.percentile.lower, w.percentile[0], w.percentileTol[0], 'percentile lower'); within(r.percentile.upper, w.percentile[1], w.percentileTol[1], 'percentile upper');
    within(r.bca.lower, w.bca[0], w.bcaTol[0], 'BCa lower'); within(r.bca.upper, w.bca[1], w.bcaTol[1], 'BCa upper');
  }
});
