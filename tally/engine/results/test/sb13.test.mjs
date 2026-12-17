// Statistics batch 13 (8 Dec 2026): GWAS by a mixed model (19.9), QTL mapping (19.10), isotope mixing (18.13), home range
// and resource selection (18.19), SMA group tests (18.16), independent contrasts (18.12). References: refs-sb13.json, made by
// make_refs_sb13.py (NumPy, SciPy, statsmodels, DendroPy; each method written there from its paper). Tolerances in each test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb13.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want), `${what}: ${got} vs ${want}`);
const A = await load();

test('19.9 GWAS, EMMAX: REML delta (SciPy on the full REML likelihood) and per-marker GLS (statsmodels GLS), with and without LOCO', () => {
  const R = REF.gwas, input = { genotypes: R.genotypes, phenotype: R.phenotype, covariates: R.covariates, chromosome: R.chromosome };
  for (const loco of [false, true]) {
    const W = loco ? R.loco : R.plain, g = A.gwas_mixed_model(input, { loco });
    assert.equal(g.ok, true, g.reason); assert.equal(g.loco, loco);
    // the REML likelihood is flat at its maximum: delta agrees to 1e-6, and every marker statistic to 1e-4 relative
    rel(g.variance.delta, W.delta, 1e-6, 'delta'); rel(g.variance.sigmaG2, W.sigmaG2, 1e-6, 'sigma_g^2');
    assert.equal(g.df, W.df); assert.equal(g.individuals, W.n);
    g.results.forEach((r, j) => { if (W.p[j] === null) { assert.equal(r.p, null); return; }
      for (const k of ['beta', 'se', 't', 'p']) rel(r[k], W[k][j], 1e-4, `${k} marker ${j}`); });
    rel(g.lambda, W.lambda, 1e-4, 'lambda');
  }
  assert.equal(A.gwas_mixed_model(input).loco, true);
  // no kinship term: ordinary least squares with the covariates (statsmodels OLS), 1e-9 relative
  const o = A.gwas_mixed_model(input, { kinship: false });
  assert.equal(o.ok, true, o.reason); assert.equal(o.variance, null);
  o.results.forEach((r, j) => { if (R.ols.p[j] === null) { assert.equal(r.p, null); return; }
    for (const k of ['beta', 'se', 't', 'p']) rel(r[k], R.ols[k][j], 1e-9, `OLS ${k} marker ${j}`); });
  assert.equal(A.gwas_mixed_model(input, { kinship: false, loco: true }).reason, 'loco_needs_kinship');
  const s = A.gwas_mixed_model(input, { loco: false, threshold: 1e-3 });
  assert.deepEqual(s.significant, R.plain.p.map((p, j) => (p !== null && p < 1e-3 ? j + 1 : null)).filter(v => v !== null));
  assert.equal(A.gwas_mixed_model(input, { threshold: 0 }).reason, 'bad_threshold');
  assert.equal(A.gwas_mixed_model(input, { loco: 'yes' }).reason, 'bad_loco');
  assert.equal(A.gwas_mixed_model({ ...input, chromosome: undefined }, { loco: true }).reason, 'chromosome_needed');
  assert.equal(A.gwas_mixed_model({ ...input, chromosome: R.chromosome.map(() => 1) }).reason, 'loco_needs_two_chromosomes');
  assert.equal(A.gwas_mixed_model({ ...input, chromosome: R.chromosome.map((c, j) => (j ? c : '__proto__')) }).reason, 'bad_chromosome');
  assert.equal(A.gwas_mixed_model({ ...input, covariates: R.covariates.map(() => [1]) }).reason, 'covariates_collinear');
  assert.equal(A.gwas_mixed_model({ ...input, phenotype: R.phenotype.slice(1) }).reason, 'bad_phenotype');
  assert.equal(A.gwas_mixed_model(input, { other: 1 }).reason, 'option_not_taken');
  const big = Array.from({ length: 2001 }, () => [0, 1]);
  assert.equal(A.gwas_mixed_model({ genotypes: big, phenotype: big.map((_, i) => i) }).reason, 'too_large');
});

test('19.10 QTL: Haley-Knott scan (forward-backward HMM in NumPy, statsmodels OLS), single-marker F tests, permutation threshold', () => {
  for (const cross of ['backcross', 'f2']) {
    const R = REF['qtl_' + cross], input = { genotypes: R.genotypes, phenotype: R.phenotype, chromosome: R.chromosome, positions: R.positions, cross };
    const g = A.qtl_mapping(input, { step: 2, seed: 5, permutations: 10000 });
    assert.equal(g.ok, true, g.reason); assert.equal(g.individuals, R.ref.n);
    assert.equal(g.scan.length, R.ref.scan.length);
    g.scan.forEach((s, i) => { const w = R.ref.scan[i]; near(s.position, w.x, 1e-12, 'position ' + i); near(s.lod, w.lod, 1e-9, `${cross} LOD ${i}`);
      (cross === 'f2' ? [s.additive, s.dominance] : [s.effect]).forEach((v, j) => near(v, w.b[j], 1e-9, `${cross} effect ${i}`)); });
    g.singleMarker.forEach((s, i) => { const w = R.ref.single[i]; assert.equal(s.n, w.n); near(s.lod, w.lod, 1e-9, 'single LOD'); near(s.f, w.f, 1e-9, 'F'); rel(s.p, w.p, 1e-8, 'single P'); });
    // permutation threshold: NumPy permutations of its own, 10000 each side; 6 reference SEs (bootstrap) cover both Monte Carlo errors
    assert.ok(Math.abs(g.permutation.threshold - R.ref.threshold95) <= 6 * R.ref.thresholdSe, `${cross} threshold ${g.permutation.threshold} vs ${R.ref.threshold95}`);
    assert.equal(g.peaks[0].aboveThreshold, true);
    const again = A.qtl_mapping(input, { step: 2, seed: 5, permutations: 10000 });
    assert.equal(again.permutation.threshold, g.permutation.threshold);
  }
  const R = REF.qtl_backcross, input = { genotypes: R.genotypes, phenotype: R.phenotype, chromosome: R.chromosome, positions: R.positions, cross: 'backcross' };
  assert.equal(A.qtl_mapping(input, {}).reason, 'seed_needed');
  assert.equal(A.qtl_mapping(input, { permutations: 0 }).ok, true);
  assert.equal(A.qtl_mapping(input, { seed: 2 ** 32 }).reason, 'bad_seed');
  assert.equal(A.qtl_mapping(input, { seed: 1, permutations: 50 }).reason, 'bad_permutations');
  assert.equal(A.qtl_mapping(input, { seed: 1, step: 0 }).reason, 'bad_step');
  assert.equal(A.qtl_mapping({ ...input, cross: 'ril' }, { seed: 1 }).reason, 'bad_cross');
  assert.equal(A.qtl_mapping({ ...input, genotypes: R.genotypes.map((r, i) => (i ? r : r.map(() => 2))) }, { seed: 1 }).reason, 'bad_genotype');
  assert.equal(A.qtl_mapping({ ...input, positions: R.positions.map((x, j) => (j === 1 ? 70 : x)) }, { seed: 1 }).reason, 'positions_not_sorted');
  assert.equal(A.qtl_mapping({ ...input, chromosome: [1, 1, 2, 1, 1, 2, 2, 2, 2] }, { seed: 1 }).reason, 'bad_chromosome');
  assert.equal(A.qtl_mapping({ ...input, chromosome: R.chromosome.map((c, j) => (j ? c : '__proto__')) }, { seed: 1 }).reason, 'bad_chromosome');
  assert.equal(A.qtl_mapping(input, { seed: 1, permutations: 100000, step: 0.1 }).reason, 'too_large');
});

test('18.13 isotope mixing: mass balance (NumPy solve; by hand), concentration-weighted (SciPy fsolve on the ratio form), grouping', () => {
  const R = REF.isotope, names = ['a', 'b', 'c'];
  const sources = R.sources.map((v, i) => ({ name: names[i], values: v }));
  const g = A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources, mixtures: R.mixtures, tef: R.tef });
  assert.equal(g.ok, true, g.reason);
  g.mixtures.forEach((m, r) => m.fractions.forEach((f, i) => near(f, R.plain[r][i], 1e-12, `fraction ${r} ${i}`)));
  assert.deepEqual(g.mixtures.map(m => m.inside), [true, true, false]); assert.deepEqual(g.warnings, ['mixture_outside_source_polygon']);
  const h = A.isotope_mixing({ isotopes: ['d13C'], sources: [{ name: 'C3', values: [-26] }, { name: 'C4', values: [-12] }], mixtures: [[-20]] });
  near(h.mixtures[0].fractions[0], R.hand, 1e-14, 'by hand');
  const c = A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: sources.map((s, i) => ({ ...s, concentrations: R.conc[i], tef: R.tef })), mixtures: R.mixtures.slice(0, 2) });
  assert.equal(c.ok, true, c.reason); assert.equal(c.method, 'concentration_weighted_mass_balance');
  c.mixtures.forEach((m, r) => { m.fractions.forEach((f, i) => near(f, R.conc_f[r].f[i], 1e-10, 'conc fraction'));
    m.elementShares.forEach((row, j) => row.forEach((v, i) => near(v, R.conc_f[r].shares[j][i], 1e-10, 'share'))); });
  const grp = ['g1', 'g1', 'g2', 'g3', 'g3'];
  const gg = A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: R.src5.map((v, i) => ({ name: 's' + i, values: v, group: grp[i] })), mixtures: [R.mixtures[0]], tef: R.tef });
  assert.equal(gg.ok, true, gg.reason); gg.mixtures[0].fractions.forEach((f, i) => near(f, R.grouped[i], 1e-12, 'grouped'));
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: R.src5.map((v, i) => ({ name: 's' + i, values: v })), mixtures: [R.mixtures[0]] }).reason, 'needs_n_plus_1_sources');
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: [sources[0], sources[1], { name: 'c', values: [-10, 14] }], mixtures: R.mixtures }).reason, 'sources_collinear');
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: sources.map((s, i) => ({ ...s, tef: R.tef })), mixtures: R.mixtures, tef: R.tef }).reason, 'tef_given_twice');
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: sources.map((s, i) => (i ? s : { ...s, name: '__proto__' })), mixtures: R.mixtures }).reason, 'bad_source');
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources, mixtures: [[1]] }).reason, 'bad_mixture');
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources: sources.map(s => ({ ...s, extra: 1 })), mixtures: R.mixtures }).reason, 'field_not_taken');
  assert.equal(A.isotope_mixing({ isotopes: ['d13C', 'd15N'], sources, mixtures: R.mixtures }, { level: 0.9 }).reason, 'option_not_taken');
});

test('18.19 home range: MCP (NumPy quantile, SciPy ConvexHull), kernel UD isopleth (NumPy grid; analytic circle), RSF (statsmodels weighted GLM)', () => {
  const H = REF.home, xy = { x: H.x, y: H.y };
  for (const [pc, k] of [[95, 'mcp95'], [100, 'mcp100'], [50, 'mcp50']]) {
    const m = A.home_range(xy, { method: 'mcp', percent: pc });
    assert.equal(m.ok, true, m.reason); near(m.area, H[k].area, 1e-10, 'MCP ' + pc); assert.equal(m.pointsKept, H[k].kept);
  }
  const kd = A.home_range(xy);
  assert.equal(kd.ok, true, kd.reason); near(kd.bandwidth, H.kde95.h, 1e-12, 'href'); near(kd.area, H.kde95.area, 1e-9, 'kernel 95');
  near(A.home_range(xy, { percent: 50, bandwidth: 60, cells: 300 }).area, H.kde50.area, 1e-9, 'kernel 50');
  // one location: the isopleth of a circular normal, 2 pi h^2 ln 20; a grid of 400 cells is within 0.5 per cent
  const one = A.home_range({ x: [1000], y: [2000] }, { bandwidth: 100, cells: 400 });
  assert.ok(Math.abs(one.area - H.one_point_95) / H.one_point_95 < 0.005, `${one.area} vs ${H.one_point_95}`);
  assert.equal(A.home_range(xy, { method: 'lscv' }).reason, 'bad_method');
  assert.equal(A.home_range(xy, { percent: 5 }).reason, 'bad_percent');
  assert.equal(A.home_range(xy, { bandwidth: -1 }).reason, 'bad_bandwidth');
  assert.equal(A.home_range({ x: H.x, y: H.y.slice(1) }).reason, 'unequal_lengths');
  assert.equal(A.home_range({ x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5] }, { method: 'mcp' }).reason, 'all_points_same');
  assert.equal(A.home_range({ x: Array(3000).fill(0).map((_, i) => i), y: Array(3000).fill(0).map((_, i) => i % 7) }, { cells: 2000 }).reason, 'too_large');

  const R = REF.rsf, base = { used: R.used, available: R.available, names: ['elevation', 'distance_to_road'] };
  const p = A.resource_selection(base);
  assert.equal(p.ok, true, p.reason); assert.equal(p.intervalMethod, 'wald_points_independent');
  p.covariates.forEach((c, j) => { near(c.logRss, R.beta[j], 1e-7, 'slope'); near(c.se, R.se[j], 1e-6, 'se'); near(c.rss, Math.exp(R.beta[j]), 1e-7, 'RSS'); });
  near(p.stabilityHalfAvailable, R.stability, 1e-5, 'stability');
  const b = A.resource_selection({ ...base, usedAnimal: R.usedAnimal, availableAnimal: R.availableAnimal }, { B: 999, seed: 11 });
  assert.equal(b.ok, true, b.reason); assert.equal(b.animals, 6);
  // percentile limits from different draws: within 0.3 bootstrap SD of the reference's 4000 draws
  b.covariates.forEach((c, j) => c.interval.forEach((v, i) => assert.ok(Math.abs(v - R.ci[j][i]) <= 0.3 * R.bootSd[j], `limit ${j} ${i}: ${v} vs ${R.ci[j][i]}`)));
  assert.equal(A.resource_selection({ ...base, usedAnimal: R.usedAnimal, availableAnimal: R.availableAnimal }, { B: 999 }).reason, 'seed_needed');
  assert.equal(A.resource_selection(base, { seed: 1 }).reason, 'bad_animal');
  assert.equal(A.resource_selection(base, { availableWeight: 0 }).reason, 'bad_available_weight');
  assert.equal(A.resource_selection({ ...base, names: ['__proto__', 'b'] }).reason, 'bad_names');
  assert.equal(A.resource_selection({ ...base, available: R.available.map(r => [r[0]]) }).reason, 'bad_available');
});

test('18.16 SMA between groups: common slope LR (SciPy full constrained maximum likelihood), elevation and shift F (SciPy f_oneway)', () => {
  const S = REF.sma, R = S.ref;
  const g = A.sma_groups({ x: S.x, y: S.y, group: S.group });
  assert.equal(g.ok, true, g.reason);
  g.groups.forEach((x, i) => near(x.slope, R.slopes[i], 1e-12, 'group slope'));
  near(g.commonSlope, R.b, 1e-7, 'common slope'); near(g.slopeTest.lr, R.lr, 1e-7, 'LR'); near(g.slopeTest.p, R.p, 1e-7, 'P');
  near(g.elevationTest.f, R.elevF, 1e-6, 'elevation F'); rel(g.elevationTest.p, R.elevP, 1e-5, 'elevation P');
  near(g.shiftTest.f, R.shiftF, 1e-6, 'shift F'); rel(g.shiftTest.p, R.shiftP, 1e-5, 'shift P');
  const d = A.sma_groups({ x: S.xd, y: S.yd, group: S.gd });
  rel(d.slopeTest.p, S.refd.p, 1e-5, 'different slopes P'); assert.equal(d.elevationTest, null); assert.equal(d.reason, 'slopes_differ');
  assert.equal(A.sma_groups({ x: S.x, y: S.y, group: S.group.map(() => 'one') }).reason, 'too_few_groups');
  assert.equal(A.sma_groups({ x: S.x, y: S.y, group: S.group.map((v, i) => (i ? v : '__proto__')) }).reason, 'bad_group');
  assert.equal(A.sma_groups({ x: S.x, y: S.y, group: S.group }, { alpha: 1 }).reason, 'bad_alpha');
  assert.equal(A.sma_groups({ x: S.x, y: S.y.map((v, i) => (S.group[i] === 'G0' ? -v : v)), group: S.group }).reason, 'slope_signs_differ');
  assert.equal(A.sma_groups({ x: S.x, y: S.y, group: S.group }, { log: 'ln' }).reason, 'bad_log');
});

test('18.12 independent contrasts: DendroPy PIC (pruned tree), statsmodels OLS through the origin, GLS slope identity, by hand', () => {
  const P = REF.pic, g = A.independent_contrasts({ tree: P.tree, species: P.species, y: P.y, x: P.x });
  assert.equal(g.ok, true, g.reason); assert.equal(g.contrasts.length, P.species.length - 1); assert.equal(g.tipsDropped, 2);
  for (const c of g.contrasts) {
    const key = c.tips.flat().sort().join(','), w = P.contrasts[key];
    assert.ok(w, 'node ' + key);
    near(Math.abs(c.y.standardised), Math.abs(w.y.std), 1e-12, 'std y ' + key); near(Math.abs(c.x.standardised), Math.abs(w.x.std), 1e-12, 'std x');
    near(c.y.standardised * c.x.standardised, w.y.std * w.x.std, 1e-12, 'orientation'); near(c.variance, w.y.var, 1e-12, 'variance');
  }
  near(g.rootValue.y, P.rootY, 1e-12, 'root y'); near(g.rootValue.x, P.rootX, 1e-12, 'root x');
  const r = g.regression; near(r.slope, P.slope, 1e-12, 'slope'); near(r.se, P.se, 1e-10, 'se'); near(r.t, P.t, 1e-10, 't'); rel(r.p, P.p, 1e-8, 'p');
  near(r.slope, P.glsSlope, 1e-10, 'GLS slope');
  // by hand: ((A:1,B:1):1,C:2); y = 1, 3, 5: contrasts -2 / sqrt 2 and (2 - 5) / sqrt(1.5 + 2); root (2 / 1.5 + 5 / 2) / (1 / 1.5 + 1 / 2)
  const h = A.independent_contrasts({ tree: '((A:1,B:1):1,C:2);', species: ['A', 'B', 'C'], y: [1, 3, 5] });
  assert.equal(h.ok, true, h.reason);
  near(h.contrasts[0].y.standardised, -2 / Math.SQRT2, 1e-15, 'hand 1'); near(h.contrasts[1].y.standardised, -3 / Math.sqrt(3.5), 1e-15, 'hand 2');
  near(h.rootValue.y, (2 / 1.5 + 5 / 2) / (1 / 1.5 + 1 / 2), 1e-15, 'hand root');
  assert.equal(A.independent_contrasts({ tree: '(A:1,B:1,C:1);', species: ['A', 'B', 'C'], y: [1, 2, 3] }).reason, 'tree_not_bifurcating');
  assert.equal(A.independent_contrasts({ tree: '((A:0,B:0):1,C:1);', species: ['A', 'B', 'C'], y: [1, 2, 3] }).reason, 'zero_branch_sum');
  assert.equal(A.independent_contrasts({ tree: P.tree, species: P.species, y: P.y.slice(1) }).reason, 'bad_y');
  assert.equal(A.independent_contrasts({ tree: P.tree, species: P.species.map((s, i) => (i ? s : 'Z')), y: P.y }).reason, 'species_not_in_tree');
  assert.equal(A.independent_contrasts({ tree: P.tree, species: P.species, y: P.y }, { level: 2 }).reason, 'bad_level');
});
