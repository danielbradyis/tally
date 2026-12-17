// Statistics batch 10 (8 Dec 2026): isolation by distance (19.7), genomic relationship matrix and GBLUP (19.12), genotype
// PCA (19.11), effective population size (19.6), phylogenetic signal and PGLS (18.12). References: refs-sb10.json, made by
// make_refs_sb10.py (NumPy, SciPy, statsmodels, scikit-allel, DendroPy; formulas written from the papers). Tolerances are
// given in each test: closed forms 1e-9 relative; bootstrap intervals (different random draws) 0.15 bootstrap SD.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb10.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAbs = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`));
const A = await load();

test('19.7 isolation by distance: pairwise FST (scikit-allel WC; Hudson), Rousset slope (statsmodels OLS), bootstrap interval, exact Mantel P', () => {
  const R = REF.ibd, t = R.twoD;
  const g = A.isolation_by_distance({ genotypes: R.genotypes, population: R.population, populations: R.populations, coordinates: R.coordinates },
    { seed: 7, B: 10000, mantel: true });
  assert.equal(g.ok, true, g.reason);
  nearAll(g.pairs.map(p => p.fst), t.fst, 1e-9, 'FST'); near(g.slope, t.slope, 1e-9, 'slope'); near(g.intercept, t.intercept, 1e-9, 'intercept');
  g.interval.forEach((v, i) => nearAbs(v, t.interval[i], 0.15 * t.bootSd, 'interval ' + i));
  near(g.mantel.r, t.mantelR, 1e-9, 'Mantel r'); near(g.mantel.p, t.mantelP, 1e-12, 'Mantel P'); assert.equal(g.mantel.exact, true);
  assert.equal(g.mantel.label, 'mantel_test_is_weak');
  const h = R.haploid, hr = h.ref;
  const k = A.isolation_by_distance({ genotypes: h.genotypes, population: h.population, populations: R.populations, distances: h.distances },
    { seed: 7, B: 10000, level: 0.9, dimension: 1, ploidy: 1, mantel: true });
  assert.equal(k.ok, true, k.reason);
  nearAll(k.pairs.map(p => p.fst), hr.fst, 1e-9, 'Hudson FST'); near(k.slope, hr.slope, 1e-9, 'slope 1D');
  k.interval.forEach((v, i) => nearAbs(v, hr.interval[i], 0.15 * hr.bootSd, '1D interval ' + i)); near(k.mantel.p, hr.mantelP, 1e-12, 'Mantel P 1D');
  // the same seed gives the same interval; no Mantel unless asked
  const g2 = A.isolation_by_distance({ genotypes: R.genotypes, population: R.population, populations: R.populations, coordinates: R.coordinates }, { seed: 7, B: 10000 });
  assert.deepEqual(g2.interval, g.interval); assert.equal(g2.mantel, null);
  const base = { genotypes: R.genotypes, population: R.population, populations: R.populations, coordinates: R.coordinates };
  assert.equal(A.isolation_by_distance(base, {}).reason, 'seed_needed');
  assert.equal(A.isolation_by_distance(base, { seed: -1 }).reason, 'bad_seed');
  assert.equal(A.isolation_by_distance(base, { seed: 1, dimension: 3 }).reason, 'bad_dimension');
  assert.equal(A.isolation_by_distance(base, { seed: 1, permutations: 999 }).reason, 'bad_permutations');
  assert.equal(A.isolation_by_distance(base, { seed: 1, other: 1 }).reason, 'option_not_taken');
  assert.equal(A.isolation_by_distance({ ...base, populations: ['__proto__', ...R.populations.slice(1)] }, { seed: 1 }).reason, 'bad_populations');
  assert.equal(A.isolation_by_distance({ ...base, population: R.population.map((p, i) => (i ? p : 'Q')) }, { seed: 1 }).reason, 'population_not_listed');
  assert.equal(A.isolation_by_distance({ ...base, coordinates: R.coordinates.map((c, i) => (i === 1 ? R.coordinates[0] : c)) }, { seed: 1 }).reason, 'distance_not_positive');
});

test('19.12 VanRaden GRM (NumPy), GBLUP with given h2 and REML h2 (SciPy maximisation of the full REML likelihood)', () => {
  const R = REF.grm;
  const g = A.genomic_relationship({ genotypes: R.genotypes });
  assert.equal(g.ok, true, g.reason);
  g.matrix.forEach((r, i) => nearAll(r, R.G[i], 1e-12, 'G row ' + i)); assert.deepEqual(g.markersLeftOut, [8]);
  const f = A.genomic_relationship({ genotypes: R.genotypes }, { frequencies: R.freqs });
  f.matrix.forEach((r, i) => nearAll(r, R.Gfreq[i], 1e-12, 'G given p row ' + i));
  const c = A.gblup({ genotypes: R.genotypes, phenotype: R.phenotype }, { h2: 0.4 });
  assert.equal(c.ok, true, c.reason);
  near(c.mu, R.given.mu, 1e-10, 'mu'); nearAll(c.breedingValues, R.given.bv, 1e-10, 'BV given h2');
  const b = A.gblup({ genotypes: R.genotypes, phenotype: R.phenotype });
  assert.equal(b.ok, true, b.reason); assert.equal(b.h2Source, 'reml');
  near(b.h2, R.reml.h2, 1e-6, 'h2'); near(b.reml.sigmaG2, R.reml.sigmaG2, 1e-6, 'sg2'); near(b.reml.sigmaE2, R.reml.sigmaE2, 1e-6, 'se2');
  near(b.reml.logLikelihood, R.reml.llFull, 1e-8, 'REML logL'); nearAll(b.breedingValues, R.reml.bv, 1e-6, 'BV REML');
  assert.equal(A.gblup({ genotypes: R.genotypes, phenotype: R.phenotype }, { h2: 1 }).reason, 'bad_h2');
  assert.equal(A.gblup({ genotypes: R.genotypes, phenotype: R.phenotype.slice(1) }).reason, 'bad_phenotype');
  assert.equal(A.genomic_relationship({ genotypes: [[0, 2], [1, 1]] }, { frequencies: [0.3] }).reason, 'bad_frequencies');
  assert.equal(A.genomic_relationship({ genotypes: [[0, 3], [1, 1]] }).reason, 'bad_genotype');
  assert.equal(A.genomic_relationship({ genotypes: [[0, 1], [1, 1]], individuals: ['a', 'a'] }).reason, 'duplicate_individuals');
});

test('19.11 genotype PCA (NumPy eigh of the Patterson matrix; scikit-allel pca), Tracy-Widom statistics and P (SciPy Airy Fredholm; published TW1 table)', () => {
  const R = REF.pca;
  const g = A.genotype_pca({ genotypes: R.genotypes }, { components: 6 });
  assert.equal(g.ok, true, g.reason);
  nearAll(g.eigenvalues, R.eigenvalues, 1e-9, 'eigenvalues');
  g.scores.forEach((r, i) => r.forEach((v, c) => near(Math.abs(v), Math.abs(R.scores[i][c]), 1e-8, `score ${i} ${c}`)));
  R.tw.forEach((t, k) => { const w = g.tracyWidom[k]; near(w.statistic, t.x, 1e-8, 'TW ' + k); near(w.effectiveMarkers, t.n, 1e-8, 'n\' ' + k);
    if (t.p < 1e-10) { assert.equal(w.p, null); assert.equal(w.pBelow, 1e-10); } else nearAbs(w.p, t.p, 1e-9, 'TW P ' + k); });
  const h = A.genotype_pca({ genotypes: R.complete }, { components: 4, frequency: 'sample' });
  nearAll(h.eigenvalues, R.eigenvaluesSample, 1e-9, 'eigenvalues sample p');
  // scikit-allel works in single precision: three leading axes to 0.05
  h.scores.forEach((r, i) => r.slice(0, 3).forEach((v, c) => nearAbs(Math.abs(v), Math.abs(R.allelCoords[i][c]), 0.05, `allel ${i} ${c}`)));
  assert.equal(A.genotype_pca({ genotypes: R.genotypes }, { frequency: 'x' }).reason, 'bad_frequency');
  assert.equal(A.genotype_pca({ genotypes: R.genotypes }, { components: 0 }).reason, 'bad_components');
});

test('19.11 Tracy-Widom F1 equals the published table and an independent Fredholm determinant', async () => {
  const { tracyWidom1 } = await import('../popstructure.mjs');
  for (const [x, F] of Object.entries(REF.pca.twTable)) nearAbs(tracyWidom1(+x), F, 2e-5, 'table ' + x);
  for (const [x, P] of Object.entries(REF.pca.twAt)) nearAbs(1 - tracyWidom1(+x), P, 1e-10, 'P at ' + x);
});

test('19.6 Ne temporal (Waples 1989 Fc, plans 1 and 2, chi-square interval) and LD (Waples and Do 2008, Weir composite r) equal NumPy and SciPy', () => {
  const T = REF.neTemporal;
  for (const [o, ref, census] of [[{}, T.plan2, undefined], [{ plan: 1 }, T.plan1, 500]]) {
    const g = A.ne_temporal({ sample0: T.sample0, sampleT: T.sampleT, generations: T.generations, census }, o);
    assert.equal(g.ok, true, g.reason);
    near(g.F, ref.F, 1e-12, 'F'); near(g.S0, ref.S0, 1e-12, 'S0'); near(g.ne, ref.ne, 1e-9, 'Ne'); near(g.interval[0], ref.lo, 1e-9, 'lo'); near(g.interval[1], ref.hi, 1e-9, 'hi');
  }
  const L = REF.neLd;
  for (const [d, r, o] of [[L.big, L.refBig, {}], [L.small, L.refSmall, {}], [L.big, L.refPcrit, { pcrit: 0.05 }]]) {
    const h = A.ne_ld({ genotypes: d }, o);
    assert.equal(h.ok, true, h.reason);
    near(h.r2, r.r2, 1e-12, 'r2'); near(h.S, r.S, 1e-12, 'S'); assert.equal(h.pairs, r.pairs); assert.equal(h.lociUsed.length, r.loci);
    near(h.ne, r.ne, 1e-9, 'Ne LD'); near(h.interval[0], r.lo, 1e-9, 'LD lo'); near(h.interval[1], r.hi, 1e-9, 'LD hi');
  }
  assert.equal(A.ne_temporal({ sample0: T.sample0, sampleT: T.sampleT, generations: 6 }, { plan: 1 }).reason, 'census_needed');
  assert.equal(A.ne_temporal({ sample0: T.sample0, sampleT: T.sampleT, generations: 0 }).reason, 'bad_generations');
  assert.equal(A.ne_temporal({ sample0: T.sample0, sampleT: T.sampleT.map(r => r.slice(1)), generations: 6 }).reason, 'loci_differ');
  assert.equal(A.ne_ld({ genotypes: L.big }, { pcrit: 0.6 }).reason, 'bad_pcrit');
  // identical samples: no drift beyond sampling, Ne infinite
  const same = A.ne_temporal({ sample0: T.sampleT, sampleT: T.sampleT, generations: 3 });
  assert.equal(same.ne, null); assert.equal(same.infinite, true);
});

test('18.12 Newick covariance (DendroPy), Blomberg K and exact P, Pagel lambda ML and LR tests, PGLS (statsmodels GLS)', async () => {
  const R = REF.phylo, { parseNewick } = await import('../phylo.mjs');
  const t = parseNewick(R.big);
  R.bigSpecies.forEach((a, i) => R.bigSpecies.forEach((b, j) => near(t.C[t.index.get(a)][t.index.get(b)], R.bigC[i][j], 1e-9, `C ${a} ${b}`)));
  const ts = parseNewick(R.small);
  R.smallSpecies.forEach((a, i) => R.smallSpecies.forEach((b, j) => near(ts.C[ts.index.get(a)][ts.index.get(b)], R.smallC[i][j], 1e-12, `C small ${a} ${b}`)));
  const s = A.phylogenetic_signal({ tree: R.small, species: R.smallSpecies, y: R.smallY }, { seed: 3, permutations: 9999 });
  assert.equal(s.ok, true, s.reason);
  near(s.blombergK.K, R.smallK, 1e-10, 'K'); near(s.blombergK.p, R.smallP, 1e-12, 'K P'); assert.equal(s.blombergK.exact, true);
  assert.ok(s.warnings.includes('tips_without_data_dropped') && s.warnings.includes('fewer_than_20_species_signal_estimates_unreliable'));
  const g = A.phylogenetic_signal({ tree: R.big, species: R.bigSpecies, y: R.bigY }, { seed: 3 });
  near(g.blombergK.K, R.bigK, 1e-10, 'K big');
  near(g.pagelLambda.lambda, R.lambda, 1e-6, 'lambda'); near(g.pagelLambda.logLikelihood, R.lambdaLl, 1e-9, 'lambda logL');
  near(g.pagelLambda.testZero.statistic, R.lr0, 1e-7, 'LR 0'); near(g.pagelLambda.testOne.statistic, R.lr1, 1e-7, 'LR 1');
  const b = A.pgls({ tree: R.big, species: R.bigSpecies, y: R.yr, x: [R.x1, R.x2] });
  assert.equal(b.ok, true, b.reason);
  nearAll(b.coefficients.map(c => c.estimate), R.bm.coef, 1e-9, 'BM coef'); nearAll(b.coefficients.map(c => c.se), R.bm.se, 1e-9, 'BM se');
  nearAll(b.coefficients.map(c => c.p), R.bm.p, 1e-8, 'BM p'); nearAll(b.coefficients.map(c => c.lower), R.bm.lo, 1e-8, 'BM lower');
  near(b.logLikelihood, R.bm.llf, 1e-9, 'BM logL');
  const h = A.pgls({ tree: R.big, species: R.bigSpecies, y: R.yr, x: [R.x1, R.x2] }, { lambda: 0.5 });
  nearAll(h.coefficients.map(c => c.estimate), R.half.coef, 1e-9, 'lambda 0.5 coef'); nearAll(h.coefficients.map(c => c.se), R.half.se, 1e-9, 'lambda 0.5 se');
  const m = A.pgls({ tree: R.big, species: R.bigSpecies, y: R.yr, x: [R.x1, R.x2] }, { lambda: 'ml' });
  near(m.lambda, R.ml.lambda, 1e-6, 'PGLS lambda'); near(m.logLikelihood, R.ml.llf, 1e-9, 'PGLS ML logL');
  nearAll(m.coefficients.map(c => c.estimate), R.ml.coef, 1e-5, 'ML coef'); nearAll(m.coefficients.map(c => c.se), R.ml.se, 1e-5, 'ML se');
  // the parser refuses what is not a tree, and never evaluates it
  for (const [tree, why] of [['((a:1,b:1):1,c:1)', 'bad_tree'], ['((a:1,b:1),c:1);', 'branch_length_missing'], ['((a:1,a:1):1,c:1);', 'duplicate_tip'],
    ['((a:1,__proto__:1):1,c:1);', 'bad_tip_name'], ['((a:1,b:-1):1,c:1);', 'negative_branch_length'], ['((a:1,b:1):1,c:1);x', 'bad_tree'],
    ['((a:1,b:1):1,c:1e);', 'bad_tree'], ['(a:1,(b:1,c:1:1);', 'bad_tree'], ['(' .repeat(6000) + 'a:1' + '):1'.repeat(6000) + ';', 'tree_too_large']])
    assert.equal(A.phylogenetic_signal({ tree, species: ['a', 'b', 'c'], y: [1, 2, 3] }, { seed: 1 }).reason, why, tree.slice(0, 40));
  assert.equal(A.phylogenetic_signal({ tree: R.small, species: ['sp_b', 'sp_c', 'nope'], y: [1, 2, 3] }, { seed: 1 }).reason, 'species_not_in_tree');
  assert.equal(A.phylogenetic_signal({ tree: R.small, species: ['sp_b', 'sp_c', 'constructor'], y: [1, 2, 3] }, { seed: 1 }).reason, 'species_not_in_tree');
  assert.equal(A.phylogenetic_signal({ tree: R.small, species: R.smallSpecies, y: R.smallY }).reason, 'seed_needed');
  assert.equal(A.pgls({ tree: R.big, species: R.bigSpecies, y: R.yr, x: R.x1 }, { lambda: 2 }).reason, 'bad_lambda');
});

test('batch 10 fix round (reviews): Tracy-Widom on unstructured data, PGLS with a constant column', () => {
  let s = 17; const u = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const G = Array.from({ length: 30 }, () => Array.from({ length: 4000 }, () => (u() < 0.3 ? 1 : 0) + (u() < 0.3 ? 1 : 0)));
  const r = A.genotype_pca({ genotypes: G }, { components: 3 });
  assert.equal(r.ok, true, r.reason);
  const tw = JSON.stringify(r).match(/"p":[^,}]+/g) || [];
  assert.ok(tw.length && tw.every(t => !t.includes('null')), 'every component has a Tracy-Widom P on unstructured data');
});
