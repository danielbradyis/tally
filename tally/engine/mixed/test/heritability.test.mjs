// Heritability and BLUE (catalogue 3.16): every case of item 3.16 in docs/jobs/batch6/refs-batch6.json (own REML and
// linear algebra in R 4.3.3 and in Python, lme4 1.1.35.1 as a looser check; see REFS-NOTES.md) to 1e-8 true relative
// error, plus rules that always hold, the boundary case, unbalanced trials, refusals and the plot as the unit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { createHeritability } from '../heritability.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('../../../docs/jobs/batch6/refs-batch6.json'), 'utf8')).cases.filter(c => c.item === '3.16');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const H = createHeritability({ la, dist }), mixed = createMixed({ la, dist });
const REL = 1e-8;
let compared = 0, worst = 0;
const seenCases = new Set();
const near = (got, want, label, rel = REL) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  if (want === 0) { assert.ok(Math.abs(got) <= 1e-12, `${label}: got ${got}, expected 0`); return; }
  const d = Math.abs(got - want) / Math.abs(want);
  if (rel === REL) worst = Math.max(worst, d);
  assert.ok(d <= rel, `${label}: got ${got}, expected ${want}, relative difference ${d}`);
};
const nearAll = (got, want, label, rel) => { assert.equal(got.length, want.length, label + ' length'); want.forEach((w, i) => near(got[i], w, `${label}[${i}]`, rel)); };
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const run = c => H.heritability(c.inputs.data, { response: 'y', genotype: 'G', random: c.inputs.random_terms });
const byId = id => refs.find(c => c.id === id);

for (const c of refs) {
  test('reference: ' + c.id, () => {
    seenCases.add(c.id);
    const r = run(c), e = c.expect;
    assert.equal(r.error, undefined, JSON.stringify(r));
    noBadNumbers(r);
    near(r.varianceComponents.genotype, e.var_components.G, 'Vg');
    r.varianceComponents.terms.forEach(t => near(t.variance, e.var_components[t.term], 'V ' + t.term));
    assert.deepEqual(r.varianceComponents.terms.map(t => t.term), c.inputs.random_terms.filter(t => t !== 'G'));
    near(r.varianceComponents.residual, e.var_components.e, 'Ve');
    near(r.remlCriterionNoConstant, e.reml_m2loglik, '-2 log restricted likelihood');
    near(r.mu, e.mu, 'mu');
    assert.deepEqual(r.genotypes, e.genotypes); assert.deepEqual(r.nPerGenotype, e.n_per_genotype);
    nearAll(r.blup, e.blup, 'blup'); nearAll(r.pev, e.pev_diag, 'pev');
    near(r.meanPevDifference, e.mean_pev_diff, 'mean PEV of a difference');
    nearAll(r.blue, e.blue, 'blue'); nearAll(r.blueSe, e.blue_se, 'blue se');
    near(r.meanVarBlueDifference, e.mean_var_blue_diff, 'mean variance of a BLUE difference');
    near(r.heritability.entryMean, e.h2_entry_mean, 'entry-mean H2');
    if (e.h2_entry_mean_harmonic_r !== null) near(r.heritability.entryMeanHarmonic, e.h2_entry_mean_harmonic_r, 'entry-mean H2, harmonic');
    if (e.h2_cullis === null) assert.equal(r.heritability.cullis, null); else near(r.heritability.cullis, e.h2_cullis, 'Cullis H2');
    near(r.heritability.piephoMohring, e.h2_piepho_mohring, 'Piepho-Mohring H2');
    // lme4 stops at about 1e-5 relative (REFS-NOTES.md): a loose second opinion on the variance components only
    const lm = e.lmer_variance_components;
    for (const [k, v] of Object.entries(lm)) {
      const mine = k === 'Residual' ? r.varianceComponents.residual : k === 'G' ? r.varianceComponents.genotype : r.varianceComponents.terms.find(t => t.term === k).variance;
      if (v === 0) assert.equal(mine, 0); else near(mine, v, 'lme4 ' + k, 1e-4);
    }
    for (const k of ['varianceComponents', 'blue', 'entryMean', 'cullis', 'piephoMohring', 'units']) assert.equal(typeof r.conventions[k], 'string');
  });
}

test('every reference case of item 3.16 was asserted', () => {
  assert.equal(refs.length, 5);
  assert.equal(seenCases.size, 5);
  console.log(`heritability: ${compared} numbers compared, largest relative difference ${worst.toExponential(2)}`);
});

test('balanced trials: the three heritabilities are equal and BLUEs are the genotype means', () => {
  for (const id of ['3.16.rcbd.balanced', '3.16.met.balanced']) {
    const c = byId(id), r = run(c), h = r.heritability, d = c.inputs.data;
    assert.equal(r.balanced, true); assert.equal(h.toReport, 'entryMean');
    assert.ok(Math.abs(h.cullis - h.entryMean) < 1e-10 && Math.abs(h.piephoMohring - h.entryMean) < 1e-10 && Math.abs(h.entryMeanHarmonic - h.entryMean) < 1e-12);
    r.genotypes.forEach((g, i) => {
      const v = d.y.filter((_, k) => d.G[k] === g), m = v.reduce((s, e) => s + e, 0) / v.length;
      assert.ok(Math.abs(r.blue[i] - m) < 1e-10, `BLUE of ${g}`);
    });
    assert.ok(!r.warnings.includes('unequal_replication_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring'));
  }
  // RCBD: the classical formula from the ANOVA mean squares
  const c = byId('3.16.rcbd.balanced'), d = c.inputs.data, r = run(c);
  const lev = a => [...new Set(a)], gs = lev(d.G), bs = lev(d.B), n = d.y.length, gm = d.y.reduce((s, e) => s + e, 0) / n;
  const mOf = (col, l) => { const v = d.y.filter((_, k) => col[k] === l); return v.reduce((s, e) => s + e, 0) / v.length; };
  const ssg = gs.reduce((s, g) => s + bs.length * (mOf(d.G, g) - gm) ** 2, 0), ssb = bs.reduce((s, b) => s + gs.length * (mOf(d.B, b) - gm) ** 2, 0);
  const sse = d.y.reduce((s, e) => s + (e - gm) ** 2, 0) - ssg - ssb, msg = ssg / (gs.length - 1), mse = sse / ((gs.length - 1) * (bs.length - 1));
  near(r.heritability.entryMean, 1 - mse / msg, 'H2 = 1 - MSE / MSG', 1e-10);
});

test('boundary: genotype variance 0 gives heritability 0 with a warning, never 0/0', () => {
  const r = run(byId('3.16.rcbd.boundary'));
  noBadNumbers(r);
  assert.equal(r.varianceComponents.genotype, 0);
  assert.equal(r.heritability.entryMean, 0); assert.equal(r.heritability.entryMeanHarmonic, 0); assert.equal(r.heritability.piephoMohring, 0);
  assert.equal(r.heritability.cullis, null);
  assert.ok(r.blup.every(v => v === 0) && r.pev.every(v => v === 0));
  assert.ok(r.warnings.includes('no_genotype_variance_found_heritability_is_zero'));
  assert.ok(r.blueSe.every(v => v > 0));
});

test('unbalanced trials: flagged, the generalised forms are the ones to report, and all lie between 0 and 1', () => {
  for (const id of ['3.16.rcbd.unbalanced', '3.16.rcbd.missingvalue']) {
    const r = run(byId(id)), h = r.heritability;
    assert.equal(r.balanced, false); assert.equal(h.toReport, 'cullis_or_piephoMohring');
    assert.ok(r.warnings.includes('unequal_replication_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring'));
    for (const v of [h.entryMean, h.entryMeanHarmonic, h.cullis, h.piephoMohring]) assert.ok(v > 0 && v < 1);
    assert.ok(h.cullis < h.entryMean && h.piephoMohring < h.entryMean, 'the classical form is the optimistic one here');
  }
  assert.ok(run(byId('3.16.rcbd.unbalanced')).warnings.includes('a_genotype_has_one_plot'));
});

test('a missing yield left in the table gives the same answer as the row taken out', () => {
  const full = byId('3.16.rcbd.balanced').inputs.data, cut = byId('3.16.rcbd.missingvalue');
  const y = full.y.map((v, i) => (full.G[i] === 'g2' && full.B[i] === 'b2' ? null : v));
  const a = H.heritability({ G: full.G, B: full.B, y }, { response: 'y', genotype: 'G', random: ['B'] }), b = run(cut);
  assert.equal(a.missing, 1); assert.equal(a.n, 17); assert.equal(a.rows, 18);
  assert.ok(a.warnings.includes('rows_with_missing_values_left_out'));
  assert.deepEqual(a.heritability, b.heritability); assert.deepEqual(a.blue, b.blue); assert.deepEqual(a.nPerGenotype, b.nPerGenotype);
});

test('rule: BLUPs agree with the existing mixed model, and the equations agree with plain generalised least squares', () => {
  const c = byId('3.16.rcbd.unbalanced'), d = c.inputs.data, r = run(c), N = d.y.length;
  // existing engine's BLUPs
  const fit = mixed.fit({ response: 'y', terms: [], intercept: true, random: [{ group: 'G' }, { group: 'B' }] }, d);
  const re = mixed.ranef(fit)[0];
  r.genotypes.forEach((g, i) => { const l = re.levels.indexOf(g); assert.ok(l >= 0); near(r.blup[i], re.values[l][0], 'BLUP ' + g, 1e-8); });
  // dense route: V = Vg ZgZg' + Vb ZbZb' + Ve I; nothing shared with the engine's route but the variance components
  const Vg = r.varianceComponents.genotype, Vb = r.varianceComponents.terms[0].variance, Ve = r.varianceComponents.residual, G = r.genotypes.length;
  const inverse = A => { const n = A.length, M = A.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]); for (let c2 = 0; c2 < n; c2++) { let p = c2; for (let i = c2 + 1; i < n; i++) if (Math.abs(M[i][c2]) > Math.abs(M[p][c2])) p = i; [M[p], M[c2]] = [M[c2], M[p]]; const dv = M[c2][c2]; for (let k = 0; k < 2 * n; k++) M[c2][k] /= dv; for (let i = 0; i < n; i++) if (i !== c2) { const f = M[i][c2]; if (f) for (let k = 0; k < 2 * n; k++) M[i][k] -= f * M[c2][k]; } } return M.map(row => row.slice(n)); };
  const mul = (A, B) => A.map(row => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0))), tr = A => A[0].map((_, j) => A.map(row => row[j]));
  const Zg = d.G.map(g => r.genotypes.map(n => (n === g ? 1 : 0)));
  const Vfull = d.y.map((_, i) => d.y.map((__, j) => (d.G[i] === d.G[j] ? Vg : 0) + (d.B[i] === d.B[j] ? Vb : 0) + (i === j ? Ve : 0)));
  const Vfix = d.y.map((_, i) => d.y.map((__, j) => (d.B[i] === d.B[j] ? Vb : 0) + (i === j ? Ve : 0)));
  // BLUE = (X'V^-1 X)^-1 X'V^-1 y with X = genotype indicators
  const Vi = inverse(Vfix), XtVi = mul(tr(Zg), Vi), cov = inverse(mul(XtVi, Zg)), beta = mul(cov, mul(XtVi, d.y.map(v => [v])));
  beta.forEach((b, i) => { near(r.blue[i], b[0], 'GLS BLUE', 1e-9); near(r.blueSe[i], Math.sqrt(cov[i][i]), 'GLS BLUE se', 1e-9); });
  let s = 0; for (let i = 0; i < G; i++) for (let j = i + 1; j < G; j++) s += cov[i][i] + cov[j][j] - 2 * cov[i][j];
  near(r.meanVarBlueDifference, s / (G * (G - 1) / 2), 'pairwise mean of BLUE difference variances', 1e-9);
  // PEV = Vg I - Vg^2 Zg' P Zg, P = W - W 1 (1'W1)^-1 1'W, W = V^-1
  const W = inverse(Vfull), w1 = W.map(row => row.reduce((a, b) => a + b, 0)), tot = w1.reduce((a, b) => a + b, 0);
  const P = W.map((row, i) => row.map((v, j) => v - w1[i] * w1[j] / tot)), ZPZ = mul(mul(tr(Zg), P), Zg);
  const pevM = ZPZ.map((row, i) => row.map((v, j) => (i === j ? Vg : 0) - Vg * Vg * v));
  pevM.forEach((row, i) => near(r.pev[i], row[i], 'dense PEV', 1e-9));
  s = 0; for (let i = 0; i < G; i++) for (let j = i + 1; j < G; j++) s += pevM[i][i] + pevM[j][j] - 2 * pevM[i][j];
  near(r.meanPevDifference, s / (G * (G - 1) / 2), 'pairwise mean of PEV differences', 1e-9);
  assert.equal(N, 14);
});

test('rule: adding a constant or changing the unit of the yield leaves heritability unchanged', () => {
  const c = byId('3.16.rcbd.unbalanced'), d = c.inputs.data, r = run(c);
  const s = H.heritability({ ...d, y: d.y.map(v => 1000 * v + 250) }, { response: 'y', genotype: 'G', random: ['B'] });
  for (const k of ['entryMean', 'entryMeanHarmonic', 'cullis', 'piephoMohring']) assert.ok(Math.abs(s.heritability[k] - r.heritability[k]) < 1e-7, k);
  s.blue.forEach((b, i) => assert.ok(Math.abs(b - (1000 * r.blue[i] + 250)) < 1e-5));
  // the order of the rows does not matter
  const perm = d.y.map((_, i) => i).sort((a, b) => ((a * 7) % 14) - ((b * 7) % 14) || a - b).reverse();
  const p = H.heritability({ G: perm.map(i => d.G[i]), B: perm.map(i => d.B[i]), y: perm.map(i => d.y[i]) }, { response: 'y', genotype: 'G', random: ['B'] });
  for (const k of ['entryMean', 'cullis', 'piephoMohring']) assert.ok(Math.abs(p.heritability[k] - r.heritability[k]) < 1e-8, k);
  r.genotypes.forEach((g, i) => assert.ok(Math.abs(p.blue[p.genotypes.indexOf(g)] - r.blue[i]) < 1e-8));
});

test('experimental unit: the plot. Subsamples of a plot are averaged when the plot column is given, n counts plots', () => {
  const c = byId('3.16.rcbd.balanced'), d = c.inputs.data, base = run(c);
  // three plants measured in every plot: 54 rows, 18 plots; the plant values average exactly to the plot value
  const G = [], B = [], y = [], plotId = [];
  d.y.forEach((v, i) => { [-0.6, 0.1, 0.5].forEach(dv => { G.push(d.G[i]); B.push(d.B[i]); y.push(v + dv); plotId.push(d.G[i] + '/' + d.B[i]); }); });
  const withPlot = H.heritability({ G, B, y, plotId }, { response: 'y', genotype: 'G', random: ['B'], plot: 'plotId' });
  assert.equal(withPlot.rows, 54); assert.equal(withPlot.n, 18); assert.equal(withPlot.units, 18);
  assert.deepEqual(withPlot.nPerGenotype, [3, 3, 3, 3, 3, 3]);
  assert.ok(withPlot.warnings.includes('rows_of_the_same_plot_averaged'));
  assert.ok(!withPlot.warnings.includes('assumes_each_row_is_one_plot'));
  near(withPlot.heritability.entryMean, base.heritability.entryMean, 'H2 from plot means', 1e-9);
  near(withPlot.varianceComponents.residual, base.varianceComponents.residual, 'Ve from plot means', 1e-8);
  // without the plot column the same rows are 54 "plots": said in a warning, and the answer is a different (wrong) one
  const noPlot = H.heritability({ G, B, y }, { response: 'y', genotype: 'G', random: ['B'] });
  assert.equal(noPlot.n, 54);
  assert.ok(noPlot.warnings.includes('assumes_each_row_is_one_plot') && noPlot.warnings.includes('rows_share_genotype_and_block_treated_as_separate_plots'));
  assert.ok(noPlot.heritability.entryMean > base.heritability.entryMean + 0.01);
  assert.ok(!base.warnings.includes('rows_share_genotype_and_block_treated_as_separate_plots'));
  // a plot cannot hold two genotypes or lie in two blocks
  const bad = plotId.slice(); bad[3] = bad[0];
  assert.deepEqual(H.heritability({ G, B, y, plotId: bad }, { response: 'y', genotype: 'G', random: ['B'], plot: 'plotId' }), { error: 'a_plot_has_more_than_one_genotype_or_block', plot: 'g1/b1' });
  // the multi-environment case: plots are replicates inside environments, 20 plots for 5 genotypes
  const met = run(byId('3.16.met.balanced'));
  assert.equal(met.n, 20); assert.deepEqual(met.nPerGenotype, [4, 4, 4, 4, 4]);
});

test('refusals and bad input', () => {
  const d = byId('3.16.rcbd.balanced').inputs.data, spec = { response: 'y', genotype: 'G', random: ['B'] };
  assert.equal(H.heritability(null, spec).error, 'needs_data_a_response_column_and_a_genotype_column');
  assert.equal(H.heritability(d, { response: 'y' }).error, 'needs_data_a_response_column_and_a_genotype_column');
  assert.deepEqual(H.heritability(d, { ...spec, random: ['Block'] }), { error: 'column_not_found', column: 'Block' });
  assert.equal(H.heritability(d, { ...spec, random: 'B' }).error, 'random_terms_must_be_a_list');
  assert.equal(H.heritability(d, { ...spec, random: ['B', ['B']] }).error, 'a_random_term_is_listed_twice');
  assert.equal(H.heritability({ ...d, B: d.B.slice(1) }, spec).error, 'columns_must_have_the_same_length');
  assert.equal(H.heritability({ ...d, y: d.y.map((v, i) => (i === 4 ? 'high' : v)) }, spec).error, 'values_must_be_numbers');
  assert.deepEqual(H.heritability({ ...d, G: d.G.map(() => 'g1') }, spec), { error: 'needs_at_least_two_genotypes', genotypes: 1 });
  assert.equal(H.heritability({ G: ['a', 'b', 'c'], B: ['1', '2', '1'], y: [1, 2, 4] }, spec).error, 'no_genotype_has_more_than_one_plot_noise_cannot_be_separated');
  assert.deepEqual(H.heritability({ ...d, B: d.B.map(() => 'b1') }, spec), { error: 'random_term_has_one_level', term: 'B' });
  assert.equal(H.heritability({ ...d, y: d.y.map(() => 7) }, spec).error, 'all_values_equal_no_variation');
  assert.equal(H.heritability({ ...d, y: d.y.map(() => null) }, spec).error, 'needs_at_least_two_genotypes');
  // numeric labels, zeros in the yields, genotype listed among the random terms, no other random term: all defined
  const numeric = H.heritability({ G: d.G.map(g => Number(g.slice(1))), B: d.B.map(b => Number(b.slice(1))), y: d.y }, { response: 'y', genotype: 'G', random: ['G', 'B'] });
  near(numeric.heritability.cullis, run(byId('3.16.rcbd.balanced')).heritability.cullis, 'numeric labels', 1e-10);
  assert.deepEqual(numeric.genotypes, ['1', '2', '3', '4', '5', '6']);
  const crd = H.heritability({ G: d.G, y: d.y.map((v, i) => (i % 5 === 0 ? 0 : v - 48)) }, { response: 'y', genotype: 'G' });
  assert.equal(crd.error, undefined); noBadNumbers(crd); assert.deepEqual(crd.varianceComponents.terms, []);
});

// ---- fix round b (REVIEW-b row 1): equal replication is not enough for the entry-mean formula ----
const WARN_BLOCKS = 'genotypes_not_spread_evenly_over_blocks_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring';
const refsFixB = JSON.parse(readFileSync(here('../../../docs/jobs/batch6/refs-batch6-fix-b-heritability.json'), 'utf8')).cases;

test('reference: 3.16.incompleteblocks.7x14x3 (incomplete blocks: entry-mean is not the one to report)', () => {
  const c = refsFixB.find(k => k.id === '3.16.incompleteblocks.7x14x3'), e = c.expect, r = run(c), h = r.heritability;
  assert.equal(r.error, undefined, JSON.stringify(r));
  noBadNumbers(r);
  assert.ok(r.nPerGenotype.every(v => v === e.plots_per_genotype), 'replication is equal');
  assert.equal(r.balanced, e.balanced);
  assert.equal(h.toReport, e.to_report);
  assert.ok(r.warnings.includes(WARN_BLOCKS), r.warnings.join(' '));
  near(r.varianceComponents.genotype, e.Vg, 'Vg'); near(r.varianceComponents.terms[0].variance, e.Vblock, 'Vblock'); near(r.varianceComponents.residual, e.Ve, 'Ve');
  near(h.cullis, e.H2_cullis, 'Cullis'); near(h.piephoMohring, e.H2_piepho_mohring, 'Piepho-Mohring');
  near(r.meanPevDifference, e.mean_pev_difference, 'mean PEV difference'); near(r.meanVarBlueDifference, e.mean_var_blue_difference, 'mean BLUE variance difference');
  nearAll(r.blue, e.blue, 'BLUE'); nearAll(r.blueSe, e.blue_se, 'BLUE se');
  // the entry-mean formula really is a different (too high) number here
  near(h.entryMean, e.H2_entry_mean_formula_NOT_valid_here, 'entry-mean formula');
  assert.ok(h.entryMean - h.cullis > 1e-3);
});

test('siblings of row 1: incomplete blocks within environments, a genotype absent from an environment, uneven plots per cell', () => {
  const noise = i => ((i * 37) % 11) / 5 + ((i * 13) % 7) / 9;
  const build = cells => { const d = { y: [], G: [], E: [], B: [] }; cells.forEach(([g, e, b], i) => { d.G.push('g' + g); d.E.push('e' + e); d.B.push('b' + b); d.y.push(10 + 2 * g + e + 0.5 * b + noise(i)); }); return d; };
  const fit = (d, random) => H.heritability(d, { response: 'y', genotype: 'G', random });
  const flagged = (r, what) => {
    assert.equal(r.error, undefined, what + ': ' + JSON.stringify(r));
    assert.equal(r.balanced, false, what); assert.equal(r.heritability.toReport, 'cullis_or_piephoMohring', what);
    assert.ok(r.warnings.includes(WARN_BLOCKS), what + ': ' + r.warnings.join(' '));
  };
  // (a) 3 genotypes, 2 environments, 3 blocks of 2 plots in each environment (each pair of genotypes once): every
  //     genotype is in both environments on 2 plots each, but no block holds all three
  const pairs = [[1, 2], [1, 3], [2, 3]], a = [];
  for (const e of [1, 2]) pairs.forEach((p, b) => p.forEach(g => a.push([g, e, b + 1])));
  flagged(fit(build(a), ['E', 'G:E', 'E:B']), 'incomplete blocks within environments');
  // (b) 4 genotypes, 3 environments, each genotype in 2 of them, 2 plots each: the same count for every genotype
  const absent = [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [3, 1], [4, 1], [4, 2]], bCells = [];
  for (const [g, e] of absent) for (const rep of [1, 2]) bCells.push([g, e, rep]);
  const rb = fit(build(bCells), ['E', 'G:E']);
  assert.ok(rb.nPerGenotype.every(v => v === 4));
  flagged(rb, 'a genotype absent from an environment');
  // (c) only the genotype-by-environment term given: 2 environments each, 4 plots each, but split 1 + 3 for one genotype
  const cCells = [];
  for (const g of [1, 2, 3]) for (const [e, m] of (g === 1 ? [[1, 1], [2, 3]] : [[1, 2], [2, 2]])) for (let k = 0; k < m; k++) cCells.push([g, e, k + 1]);
  const rc = fit(build(cCells), ['G:E']);
  assert.ok(rc.nPerGenotype.every(v => v === 4));
  flagged(rc, 'uneven plots per genotype-by-environment cell');
  // and complete designs are still called balanced: complete blocks, and blocks holding every genotype twice
  const full = [];
  for (const g of [1, 2, 3]) for (const b of [1, 2, 3, 4]) for (const k of [1, 2]) full.push([g, 1, b]);
  const rf = fit(build(full), ['B']);
  assert.equal(rf.error, undefined, JSON.stringify(rf));
  assert.equal(rf.balanced, true); assert.equal(rf.heritability.toReport, 'entryMean'); assert.ok(!rf.warnings.includes(WARN_BLOCKS));
});

// ---- fix round b (REVIEW-b row 11): labels are compared as trimmed text ----
test('labels 1, "1" and " 1 " are the same plot, the same genotype and the same block', () => {
  const c = byId('3.16.rcbd.balanced'), d = c.inputs.data, base = run(c), spec = { response: 'y', genotype: 'G', random: ['B'] };
  // the same table with every other label written another way: nothing changes
  const mixedUp = H.heritability({ y: d.y, G: d.G.map((g, i) => (i % 2 ? ' ' + g + ' ' : g)), B: d.B.map((b, i) => (i % 3 ? b : b + ' ')) }, spec);
  assert.equal(mixedUp.error, undefined, JSON.stringify(mixedUp));
  assert.equal(mixedUp.genotypes.length, base.genotypes.length); assert.deepEqual(mixedUp.genotypes, base.genotypes);
  near(mixedUp.heritability.cullis, base.heritability.cullis, 'Cullis', 1e-12);
  // numbers against text, in the genotype and block columns
  const gNum = d.G.map(g => Number(g.replace(/\D/g, ''))), bNum = d.B.map(b => Number(b.replace(/\D/g, '')));
  const half = H.heritability({ y: d.y, G: gNum.map((g, i) => (i % 2 ? String(g) : g)), B: bNum.map((b, i) => (i % 2 ? b : String(b))) }, spec);
  assert.equal(half.error, undefined, JSON.stringify(half));
  assert.equal(half.genotypes.length, base.genotypes.length); near(half.heritability.cullis, base.heritability.cullis, 'Cullis, numbers and text', 1e-12);
  // the plot (the experimental unit): two rows of plot 1 and "1" are one plot, averaged, and n counts plots
  const two = { y: [...d.y, ...d.y.map(v => v + 0.2)], G: [...d.G, ...d.G], B: [...d.B, ...d.B], plot: [...d.y.map((_, i) => i + 1), ...d.y.map((_, i) => String(i + 1) + ' ')] };
  const sub = H.heritability(two, { ...spec, plot: 'plot' });
  assert.equal(sub.error, undefined, JSON.stringify(sub));
  assert.equal(sub.n, d.y.length); assert.equal(sub.units, d.y.length); assert.ok(sub.warnings.includes('rows_of_the_same_plot_averaged'));
});

// ---- second fix round b (REVIEW-fix-b row 5): any unit and any offset of the yield, no digits lost ----
// The incomplete-block trial of refs-batch6-fix-b-heritability.json with every yield rounded to 1/64, so that
// y + 1e8 is exact in double precision and the fit of the moved data must equal the fit of the data.
const dataB2 = (a, b) => { const d = refsFixB[0].inputs.data; return { ...d, y: d.y.map(v => a + b * (Math.round(v * 64) / 64)) }; };
const fitB2 = (a, b) => H.heritability(dataB2(a, b), { response: 'y', genotype: 'G', random: refsFixB[0].inputs.random_terms });
const sameTrialB2 = (r, base, a, b, label) => {
  const rel = 1e-9, b2 = b * b;
  assert.equal(r.error, undefined, label + ': ' + JSON.stringify(r).slice(0, 200));
  assert.equal(r.n, base.n); assert.equal(r.units, base.units); assert.deepEqual(r.nPerGenotype, base.nPerGenotype); assert.deepEqual(r.warnings, base.warnings);
  near(r.varianceComponents.genotype, base.varianceComponents.genotype * b2, label + ' Vg', rel);
  near(r.varianceComponents.residual, base.varianceComponents.residual * b2, label + ' Ve', rel);
  r.varianceComponents.terms.forEach((t, k) => near(t.variance, base.varianceComponents.terms[k].variance * b2, label + ' V ' + t.term, rel));
  for (const key of ['entryMean', 'entryMeanHarmonic', 'cullis', 'piephoMohring']) near(r.heritability[key], base.heritability[key], label + ' ' + key, rel);
  nearAll(r.blue, base.blue.map(v => a + b * v), label + ' blue', rel); nearAll(r.blueSe, base.blueSe.map(v => b * v), label + ' blueSe', rel);
  // BLUPs: to 1e-9 of the largest one (a BLUP may be near 0)
  const top = Math.max(...base.blup.map(Math.abs)) * b;
  r.blup.forEach((v, i) => assert.ok(Math.abs(v - b * base.blup[i]) <= rel * top, `${label} blup[${i}]: got ${v}, expected ${b * base.blup[i]}`));
  nearAll(r.pev, base.pev.map(v => b2 * v), label + ' pev', rel);
  near(r.meanPevDifference, base.meanPevDifference * b2, label + ' mean pev difference', rel);
  near(r.meanVarBlueDifference, base.meanVarBlueDifference * b2, label + ' mean variance of a BLUE difference', rel);
  near(r.mu, a + b * base.mu, label + ' mu', rel);
  near(r.remlCriterion, base.remlCriterion + 2 * (base.n - 1) * Math.log(b), label + ' REML criterion', rel);
  near(r.remlCriterionNoConstant, base.remlCriterionNoConstant + 2 * (base.n - 1) * Math.log(b), label + ' REML criterion without the constant', rel);
};
for (const b of [1e150, 1e-150, 1e100, 1024]) {
  test(`yield in another unit (y x ${b}): the same trial in that unit`, () => { sameTrialB2(fitB2(0, b), fitB2(0, 1), 0, b, 'y x ' + b); });
}
for (const a of [1e5, 1e7, 1e8, -1e8]) {
  test(`yield with an offset (y + ${a}): same variances and heritabilities, BLUEs moved`, () => {
    const r = fitB2(a, 1);
    sameTrialB2(r, fitB2(0, 1), a, 1, 'y + ' + a); noBadNumbers(r);
  });
}
test('yield with an offset and another unit at once (1e8 + 1e-3 y)', () => { sameTrialB2(fitB2(2 ** 27, 2 ** -10), fitB2(0, 1), 2 ** 27, 2 ** -10, 'both'); });
test('a unit whose variances cannot be written as numbers (y x 1e200, y x 1e-200) is refused by name, never a wrong number', () => {
  for (const b of [1e200, 1e-200]) assert.equal(fitB2(0, b).error, 'result_too_large_or_too_small_to_show', 'y x ' + b);
});
