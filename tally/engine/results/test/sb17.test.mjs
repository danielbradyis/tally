// Statistics batch 17 (9 Dec 2026): genotype x environment tools. AMMI, GGE biplot and Finlay-Wilkinson (3.15 part c), WAASB
// (3.26), FA(1) and FA(2) mixed models by REML (3.22).
// References: refs-sb17.json, made by make_refs_sb17.py (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0) from the published formulas;
// data: tally/docs/jobs/stats-batch-17-2026-12-09/data-sb17.json (seeded; the engine's answers were saved and pushed before the
// reference was written). No published worked example could be fetched offline for AMMI (no network for a textbook table);
// the AMMI sums of squares come from statsmodels OLS (sequential, balanced) instead. Tolerances are stated per test.
// Singular vectors have arbitrary signs: scores and coordinates are compared up to the sign of each axis.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb17.json', import.meta.url), 'utf8'));
const D = REF.data;
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const A = await load();
const noRep = d => ({ genotype: d.genotype, environment: d.environment, y: d.y });
const cellMeans = d => {
  const m = new Map();
  d.y.forEach((v, t) => { const k = d.genotype[t] + '|' + d.environment[t]; const c = m.get(k) || [0, 0]; c[0] += v; c[1]++; m.set(k, c); });
  const out = { genotype: [], environment: [], y: [] };
  for (const [k, [s, c]] of m) { const [g, e] = k.split('|'); out.genotype.push(g); out.environment.push(e); out.y.push(s / c); }
  return out;
};
// columns of a (rows x k) compared up to one sign per column, chosen from the largest entry of want
const nearUpToSign = (got, want, tol, what) => {
  for (let c = 0; c < want[0].length; c++) {
    let big = 0; for (const r of want) if (Math.abs(r[c]) > Math.abs(big)) big = r[c];
    let gb = 0; for (const r of got) if (Math.abs(r[c]) > Math.abs(gb)) gb = r[c];
    const sg = Math.sign(big) === Math.sign(gb) ? 1 : -1;
    want.forEach((r, i) => near(sg * got[i][c], r[c], tol, `${what} [${i}][${c}]`));
  }
};
// decimal constants differ only by rounding: refused, never given numbers (zerotest.mjs)
const decimal = () => {
  const g = [], e = [], r = [], y = [];
  for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) { g.push('g' + i); e.push('e' + j); r.push('r' + k); y.push((i + j + k) % 2 ? 0.1 : 0.3 - 0.2); }
  return { genotype: g, environment: e, replicate: r, y };
};

// AMMI: closed forms (ANOVA, LAPACK SVD); 1e-9 relative for sums of squares, F, P, singular values and scores.
test('3.15c ammi: ANOVA, IPCA sums of squares, Gollob df, F, P and scores equal statsmodels OLS and NumPy SVD', () => {
  for (const [key, withRep] of [['ammiRep', true], ['ammiNoRep', false]]) {
    const r = A.ammi(withRep ? D.met : noRep(D.met)), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    for (const row of r.anova) {
      const w = ref.anova[row.source];
      if (!w) { assert.ok(['total'].includes(row.source)); continue; }
      assert.equal(row.df, w.df, key + ' ' + row.source);
      near(row.ss, w.ss, 1e-9, `${key} ${row.source} SS`);
      if (w.F !== undefined) { near(row.F, w.F, 1e-9, `${key} ${row.source} F`); near(row.p, w.p, 1e-9, `${key} ${row.source} P`); }
    }
    assert.equal(r.ipca.length, ref.ipca.length);
    r.ipca.forEach((a, k) => {
      const w = ref.ipca[k];
      near(a.singularValue, w.s, 1e-9, `${key} s${k + 1}`); near(a.ss, w.ss, 1e-9, `${key} SS${k + 1}`); assert.equal(a.df, w.df);
      near(a.F, w.F, 1e-9, `${key} F${k + 1}`); near(a.p, w.p, 1e-9, `${key} P${k + 1}`);
    });
    nearUpToSign(r.genotypeScores.map(x => x.scores), ref.ipca[0].gscore.map((_, i) => ref.ipca.map(a => a.gscore[i])), 1e-9, key + ' genotype scores');
    nearUpToSign(r.environmentScores.map(x => x.scores), ref.ipca[0].escore.map((_, j) => ref.ipca.map(a => a.escore[j])), 1e-9, key + ' environment scores');
    near(r.ipca.reduce((s, a) => s + a.ss, 0), ref.interactionSS, 1e-9, 'axes add up to the interaction');
  }
  const one = A.ammi(D.met, { axes: 1 });
  near(one.interactionResidual.ss, REF.ammiRep.interactionSS - REF.ammiRep.ipca[0].ss, 1e-9, 'residual after one axis');
  assert.equal(one.interactionResidual.df, 28 - 10);
  const m = A.ammi(cellMeans(D.met));
  assert.equal(m.ok, true); assert.equal(m.ipca[0].fReason, 'no_replicates'); assert.equal(m.ipca[0].F, null);
  m.ipca.forEach((a, k) => near(a.singularValue, REF.ammiMeans.s[k], 1e-9, 'cell means s' + (k + 1)));
  const drop = { genotype: D.met.genotype.slice(1), environment: D.met.environment.slice(1), replicate: D.met.replicate.slice(1), y: D.met.y.slice(1) };
  assert.equal(A.ammi(drop).reason, 'unbalanced');
  assert.equal(A.ammi(decimal()).reason, 'no_variation');
  assert.equal(A.ammi(D.met, { axes: 9 }).reason, 'bad_axes');
  assert.equal(A.ammi({ genotype: ['a', 'b'], environment: ['x', 'x'], y: [1, 2] }).reason, 'too_few_genotypes');
  // exactly additive data: the interaction is rounding only, so there are no axes
  const add = { genotype: [], environment: [], y: [] };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) { add.genotype.push('g' + i); add.environment.push('e' + j); add.y.push(0.1 * i + 0.7 * j + (k ? 0.05 : -0.05)); }
  const ra = A.ammi(add); assert.equal(ra.ok, true); assert.equal(ra.ipcaReason, 'no_interaction'); assert.deepEqual(ra.ipca, []);
});

// GGE biplot: LAPACK SVD; singular values, shares and coordinates 1e-9 (coordinates up to sign).
test('3.15c gge_biplot: singular values, shares and coordinates under each partition and scaling equal NumPy SVD', () => {
  for (const [key, opt] of [['ggeSym', {}], ['ggeGen', { partition: 'genotype' }], ['ggeEnvSd', { partition: 'environment', scaling: 'sd' }]]) {
    const r = A.gge_biplot(D.met, opt), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    r.components.forEach((c, k) => { near(c.singularValue, ref.s[k], 1e-9, key + ' s'); near(c.share, ref.share[k], 1e-9, key + ' share'); });
    nearUpToSign(r.genotypeCoordinates.map(x => x.coordinates), ref.gcoord, 1e-9, key + ' genotypes');
    nearUpToSign(r.environmentCoordinates.map(x => x.coordinates), ref.ecoord, 1e-9, key + ' environments');
  }
  assert.equal(A.gge_biplot(D.met, { partition: 'rows' }).reason, 'bad_partition');
  assert.equal(A.gge_biplot(decimal()).reason, 'no_variation');
});

// Finlay-Wilkinson: closed forms; 1e-9.
test('3.15c finlay_wilkinson: slope, intercept, SE, interval, t, P, R^2 and residual MS equal NumPy lstsq and SciPy t', () => {
  for (const [key, opt] of [['fw', {}], ['fwLog', { log: true, level: 0.9 }]]) {
    const r = A.finlay_wilkinson(D.met, opt);
    assert.equal(r.ok, true, r.reason);
    r.genotypes.forEach((x, i) => {
      const w = REF[key][i];
      near(x.slope, w.b, 1e-9, key + ' b'); near(x.intercept, w.a, 1e-9, key + ' a'); near(x.seSlope, w.se, 1e-9, key + ' se');
      near(x.ci[0], w.ci[0], 1e-9, key + ' lower'); near(x.ci[1], w.ci[1], 1e-9, key + ' upper');
      near(x.tSlopeIs1, w.t, 1e-9, key + ' t'); near(x.pSlopeIs1, w.p, 1e-9, key + ' P'); near(x.r2, w.r2, 1e-9, key + ' R2'); near(x.residualMs, w.ms, 1e-9, key + ' MS');
    });
    near(r.genotypes.reduce((s, x) => s + x.slope, 0) / r.genotypes.length, 1, 1e-12, 'mean slope is 1');
  }
  assert.equal(A.finlay_wilkinson(decimal()).reason, 'no_variation');
  assert.equal(A.finlay_wilkinson({ ...D.met, y: D.met.y.map((v, i) => (D.met.genotype[i] === 'G1' && D.met.environment[i] === 'E1' ? -1 : v)) }, { log: true }).reason, 'log_needs_positive');
});

// WAASB: iterative REML (engine's mixed.mjs against statsmodels MixedLM, both REML): variances, BLUPs, WAASB and WAASBY 1e-5.
test('3.26 waasb: variance components, interaction BLUPs, WAASB and WAASBY equal statsmodels MixedLM REML and NumPy SVD', () => {
  for (const [key, input, opt] of [['waasb', D.met, {}], ['waasbNoRep', noRep(D.met), { weightResponse: 65 }]]) {
    const r = A.waasb(input, opt), ref = REF[key];
    assert.equal(r.ok, true, r.reason);
    near(r.variance.genotype, ref.vg, 1e-5, key + ' genotype variance'); near(r.variance.interaction, ref.vge, 1e-5, key + ' interaction variance');
    near(r.variance.residual, ref.ve, 1e-5, key + ' residual variance');
    r.interactionBlups.forEach((row, i) => row.forEach((v, j) => near(v, ref.blupGE[i][j], 1e-5, `${key} BLUP ${i},${j}`)));
    r.genotypes.forEach((x, i) => {
      near(x.blup, ref.blupG[i], 1e-5, key + ' genotype BLUP'); near(x.waasb, ref.waasb[i], 1e-5, key + ' WAASB ' + i); near(x.waasby, ref.waasby[i], 1e-5, key + ' WAASBY ' + i);
    });
    r.ipca.forEach((a, k) => near(a.share, ref.ep[k], 1e-5, key + ' EP' + (k + 1)));
  }
  assert.equal(A.waasb(cellMeans(D.met)).reason, 'no_replicates');
  assert.equal(A.waasb(decimal()).reason, 'no_variation');
  assert.equal(A.waasb(D.met, { weightResponse: 120 }).reason, 'bad_weight_response');
});

// FA(k): iterative REML (engine: block-diagonal BFGS on square-root variances with the exact gradient; reference: dense n x n,
// L-BFGS-B with bounds on the variances, 12 starts). REML criterion 1e-7 relative; Lambda Lambda' (rotation-free), Psi, the
// genetic covariance G, the residual variances and the BLUPs 1e-5 relative to max(1, |value|).
test('3.22 fa_model: FA(1) and FA(2) REML criterion, covariance, specific and residual variances and BLUPs equal a dense SciPy REML fit', () => {
  for (const [key, input, k] of [['fa1', D.fa, 1], ['fa2', D.fa, 2], ['fa2Missing', D.faMissing, 2], ['fa1Four', D.fa1, 1]]) {
    const r = A.fa_model(input, { factors: k }), ref = REF[key];
    assert.equal(r.ok, true, key + ' ' + r.reason);
    near(r.criterion, ref.criterion, 1e-7, key + ' criterion');
    assert.equal(r.parameters, ref.npar);
    const e = r.environments.length;
    for (let a = 0; a < e; a++) {
      near(r.environments[a].specificVariance, ref.psi[a], 1e-5, `${key} psi ${a}`);
      near(r.environments[a].residualVariance, ref.s2[a], 1e-5, `${key} residual ${a}`);
      const ll = r.environments[a].loadings;
      for (let b = 0; b < e; b++) {
        near(r.geneticCovariance[a][b], ref.G[a][b], 1e-5, `${key} G ${a},${b}`);
        near(ll.reduce((s, v, l) => s + v * r.environments[b].loadings[l], 0), ref.LL[a][b], 1e-5, `${key} LL' ${a},${b}`);
      }
    }
    r.genotypes.forEach((x, i) => x.blup.forEach((v, j) => near(v, ref.blup[i][j], 1e-5, `${key} BLUP ${i},${j}`)));
  }
  assert.equal(A.fa_model(D.met, { factors: 3 }).reason, 'bad_factors');
  assert.equal(A.fa_model(D.fa1, { factors: 2 }).reason, 'too_few_environments');
  assert.equal(A.fa_model(cellMeans(D.met)).reason, 'no_replicates_in_environment');
  assert.equal(A.fa_model(decimal()).reason, 'no_variation');
});
