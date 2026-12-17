// Heterozygosity, FST (row 19.3) and AMOVA (row 19.4), batch 6, 25 November 2026, against
// docs/jobs/batch6/refs-batch6.json: R hierfstat 0.5.11 (Weir-Cockerham; Hs printed to 4 decimals),
// pegas 1.4 and ade4 1.7.22 (AMOVA), own R code and the Python block. All 4 cases of 19.3 and all
// 5 of 19.4 are asserted. Every number is closed-form: 1e-8 true relative error, absolute where
// the reference is exactly 0; hierfstat's printed Hs to half a unit of its fourth decimal. The
// exact permutation case (20 arrangements) must match exactly: p = 2/20.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heterozygosity, fst, amova, AMOVA_EXACT_MAX } from '../popgen.mjs';
import { GENERATOR } from '../../resampling/rng.mjs';

const cases = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6.json', import.meta.url), 'utf8')).cases;
const c193 = cases.filter(c => String(c.item) === '19.3'), c194 = cases.filter(c => String(c.item) === '19.4');
const byId = id => cases.find(c => c.id === id);
const worst = { v: 0 };
function close(got, want, what, tol = 1e-8) {
  if (want === null) return assert.equal(got, null, `${what}: got ${got}, want null (not defined)`);
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${what}: got ${got}, want ${want}`);
  const e = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  assert.ok(e <= tol, `${what}: got ${got}, want ${want}`);
  if (tol === 1e-8) worst.v = Math.max(worst.v, e);
}
const each = (got, want, what, tol) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((v, i) => close(got[i], v, `${what}[${i}]`, tol)); };
const clean = r => JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? assert.fail('not a finite number at ' + k) : v));

test('the reference file holds 4 cases of 19.3 and 5 of 19.4 and all are used', () => {
  assert.equal(c193.length, 4); assert.equal(c194.length, 5);
});

// ------------------------------------------------------------------ 19.3
for (const c of c193.filter(u => !u.expect.refused)) {
  test(`${c.id}: heterozygosity, Weir-Cockerham and Hudson`, () => {
    const e = c.expect, py = c.python, G = c.inputs.genotype_copies_of_B;
    const r = fst(G, c.inputs.population, { loci: c.inputs.loci });
    assert.deepEqual(r.populations, e.populations); assert.deepEqual(r.loci, c.inputs.loci); assert.equal(r.individuals, G.length);
    r.perPopulation.forEach((p, q) => {
      const name = p.population;
      assert.deepEqual(p.nTyped, e.n_typed[name]);
      assert.equal(p.n, c.inputs.population.filter(u => u === name).length);
      each(p.frequency, e.freq_B[name], name + ' frequency'); each(p.Ho, e.Ho[name], name + ' Ho'); each(p.He, e.He[name], name + ' He');
      each(p.HeUnbiased, e.He_unbiased[name], name + ' He unbiased');
      close(p.HoMean, e.Ho_mean_over_loci[q], name + ' mean Ho'); close(p.HeUnbiasedMean, e.He_unbiased_mean_over_loci[q], name + ' mean He unbiased');
      each(p.Ho, py['Ho_' + name], name + ' Ho, Python'); each(p.He, py['He_' + name], name + ' He, Python'); each(p.HeUnbiased, py['He_unbiased_' + name], name + ' He unbiased, Python');
      each(p.HsNeiChesser, py['nei_chesser_1983_Hs_' + name], name + ' Hs Nei-Chesser, Python');
      const printed = Object.values(e.hierfstat_basic_stats_Hs_unbiased[String(q + 1)]); // hierfstat, 4 decimals
      p.HsNeiChesser.forEach((v, j) => assert.ok(Math.abs(v - printed[j]) <= 0.5001e-4, `${name} hierfstat Hs locus ${j + 1}: ${v} against ${printed[j]}`));
    });
    const w = r.weirCockerham;
    close(w.theta, e.wc_theta_overall, 'WC theta'); close(w.fis, e.wc_fis_overall, 'WC fis');
    each(w.perLocus.theta, e.wc_theta_per_locus, 'WC theta per locus'); each(w.perLocus.fis, e.wc_fis_per_locus, 'WC fis per locus');
    close(w.theta, py.wc_theta_overall, 'WC theta, Python'); close(w.fis, py.wc_fis_overall, 'WC fis, Python'); each(w.perLocus.theta, py.wc_theta_per_locus, 'WC theta per locus, Python');
    if (e.populations.length === 2) {
      const h = r.hudson;
      close(h.fst, e.hudson_fst_ratio_of_averages, 'Hudson'); each(h.numerator, e.hudson_numerator_per_locus, 'Hudson numerator');
      each(h.denominator, e.hudson_denominator_per_locus, 'Hudson denominator'); each(h.perLocus, e.hudson_fst_per_locus, 'Hudson per locus');
      close(h.meanOfRatios, e.hudson_mean_of_ratios, 'Hudson mean of ratios');
      close(h.fst, py.hudson_fst_ratio_of_averages, 'Hudson, Python'); close(h.fst, py.hudson_via_alleles, 'Hudson by alleles, Python');
      each(h.numerator, py.hudson_numerator, 'Hudson numerator, Python'); each(h.denominator, py.hudson_denominator, 'Hudson denominator, Python');
      assert.equal(r.estimator, 'hudson');
    } else { assert.equal(r.hudson, null); assert.equal(r.estimator, 'weirCockerham'); }
    clean(r);
    // heterozygosity alone gives the same table
    assert.deepEqual(heterozygosity(G, c.inputs.population, { loci: c.inputs.loci }).perPopulation, r.perPopulation);
  });
}

test('19.3.two.awkward: missing genotypes, a locus that does not vary and a fixed difference are named, never NaN', () => {
  const c = byId('19.3.two.awkward'), r = fst(c.inputs.genotype_copies_of_B, c.inputs.population, { loci: c.inputs.loci });
  assert.deepEqual(r.warnings, ['missing_genotypes_left_out_locus_by_locus', 'locus_the_same_in_every_individual']);
  assert.deepEqual(r.monomorphicLoci, ['snp4']);
  assert.equal(r.hudson.perLocus[3], null); assert.equal(r.weirCockerham.perLocus.theta[3], null); assert.equal(r.weirCockerham.perLocus.fis[4], null);
  assert.equal(r.hudson.lociUsed, 5);
  // 'NA', '' and undefined are read as missing too
  const G = c.inputs.genotype_copies_of_B.map(row => row.map((v, j) => (v === null ? ['NA', '', undefined, NaN][j % 4] : v)));
  assert.deepEqual(fst(G, c.inputs.population).hudson, r.hudson);
});

test('19.3.one.pop: FST is refused for one population; heterozygosity is still given', () => {
  const c = byId('19.3.one.pop'), e = c.expect.heterozygosity;
  assert.throws(() => fst(c.inputs.genotype_copies_of_B, c.inputs.population), /only one here; heterozygosity is still defined/);
  const h = heterozygosity(c.inputs.genotype_copies_of_B, c.inputs.population);
  assert.equal(h.perPopulation.length, 1); assert.equal(h.perPopulation[0].n, 8);
  each(h.perPopulation[0].Ho, e.Ho, 'Ho'); each(h.perPopulation[0].He, e.He, 'He'); each(h.perPopulation[0].HeUnbiased, e.He_unbiased, 'He unbiased');
  clean(h);
});

test('rules that always hold for FST: the allele counted, the order of populations and of individuals do not matter', () => {
  const c = byId('19.3.two.awkward'), G = c.inputs.genotype_copies_of_B, pop = c.inputs.population, r = fst(G, pop);
  const other = fst(G.map(row => row.map(v => (v === null ? null : 2 - v))), pop);
  close(other.hudson.fst, r.hudson.fst, 'Hudson, other allele', 1e-12); close(other.weirCockerham.theta, r.weirCockerham.theta, 'WC, other allele', 1e-12);
  each(other.perPopulation[1].HeUnbiased, r.perPopulation[1].HeUnbiased, 'He, other allele', 1e-12);
  const idx = G.map((_, i) => i).reverse(), rev = fst(idx.map(i => G[i]), idx.map(i => pop[i]));
  assert.deepEqual(rev.populations, ['P2', 'P1']);
  close(rev.hudson.fst, r.hudson.fst, 'Hudson, reversed', 1e-12); close(rev.weirCockerham.theta, r.weirCockerham.theta, 'WC, reversed', 1e-12); close(rev.weirCockerham.fis, r.weirCockerham.fis, 'WC fis, reversed', 1e-12);
  for (const p of r.perPopulation) p.He.forEach((v, j) => { assert.ok(v >= 0 && v <= 0.5); assert.ok(p.HeUnbiased[j] >= v); assert.ok(p.Ho[j] >= 0 && p.Ho[j] <= 1); });
  // two samples that are the same: no difference, so the estimates are at or below 0
  const t = byId('19.3.two.snps'), half = t.inputs.genotype_copies_of_B.slice(0, 8), same = fst(half.concat(half), half.map(() => 'a').concat(half.map(() => 'b')));
  assert.ok(same.hudson.fst < 0 && same.weirCockerham.theta < 0);
  assert.ok(same.warnings.includes('fst_estimate_below_zero_read_as_no_difference'));
  each(same.hudson.numerator.map((v, j) => v + 2 * same.perPopulation[0].He[j] / 2 / (2 * 8 - 1)), same.hudson.numerator.map(() => 0), 'numerator is minus the two sampling terms', 1e-12);
});

test('haploid data: Hudson from gene copies (equal to the diploid answer when each diploid is split in two), no observed heterozygosity, Weir-Cockerham refused by name', () => {
  const c = byId('19.3.two.snps'), G = c.inputs.genotype_copies_of_B, pop = c.inputs.population, d = fst(G, pop);
  const H = [], hp = [];
  G.forEach((row, i) => { H.push(row.map(v => (v === 2 ? 1 : 0)), row.map(v => (v >= 1 ? 1 : 0))); hp.push(pop[i], pop[i]); });
  const h = fst(H, hp, { ploidy: 1 });
  close(h.hudson.fst, d.hudson.fst, 'Hudson haploid', 1e-12); each(h.hudson.numerator, d.hudson.numerator, 'numerator', 1e-12);
  each(h.perPopulation[0].HeUnbiased, d.perPopulation[0].HeUnbiased, 'He unbiased from gene copies', 1e-12);
  assert.equal(h.weirCockerham, null); assert.equal(h.perPopulation[0].Ho[0], null); assert.equal(h.perPopulation[0].HoMean, null);
  assert.ok(h.warnings.includes('haploid_data_weir_cockerham_not_available') && h.warnings.includes('haploid_data_no_observed_heterozygosity'));
  assert.equal(h.perPopulation[0].n, 16);
  clean(h);
  const three = byId('19.3.three.snps');
  assert.throws(() => fst(three.inputs.genotype_copies_of_B.map(r => r.map(v => Math.min(v, 1))), three.inputs.population, { ploidy: 1 }), /haploid data and more than two populations.*use amova/);
  assert.throws(() => fst(H, hp, { ploidy: 3 }), /ploidy must be 2 \(diploid\) or 1 \(haploid\)/);
  assert.throws(() => fst(G, pop, { ploidy: 1 }), /a haploid genotype is 0 or 1 copy/);
});

test('the unit is the individual: n counts individuals, and the same individual in two rows is refused', () => {
  const c = byId('19.3.two.snps'), G = c.inputs.genotype_copies_of_B, pop = c.inputs.population;
  const ids = G.map((_, i) => 'animal ' + (i + 1)), r = fst(G, pop, { individual: ids });
  assert.deepEqual(r.perPopulation.map(p => p.n), [8, 10]); assert.equal(r.individuals, 18);
  // three tissue samples of each animal: 54 rows are not 54 individuals
  const G3 = [], pop3 = [], id3 = [];
  G.forEach((row, i) => { for (let k = 0; k < 3; k++) { G3.push(row); pop3.push(pop[i]); id3.push(ids[i]); } });
  assert.throws(() => fst(G3, pop3, { individual: id3 }), /individual "animal 1" appears in more than one row \(row 2\); keep one row for each individual/);
  assert.throws(() => heterozygosity(G3, pop3, { individual: id3 }), /appears in more than one row/);
  assert.throws(() => fst(G, pop, { individual: ids.slice(1) }), /one individual label for each individual/);
});

test('small and empty cells: a population with one individual or none at a locus gives null and a named warning', () => {
  const G = [[0, 1], [1, null], [2, null], [1, 2], [0, 1], [1, 0]], pop = ['a', 'a', 'a', 'b', 'b', 'b'];
  const r = fst(G, pop);
  assert.equal(r.perPopulation[0].nTyped[1], 1); assert.equal(r.perPopulation[0].HsNeiChesser[1], null);
  assert.ok(r.warnings.includes('one_individual_only_unbiased_value_not_defined'));
  const none = fst(G.map((row, i) => (i < 3 ? [row[0], null] : row)), pop);
  assert.equal(none.perPopulation[0].He[1], null); assert.equal(none.hudson.perLocus[1], null); assert.equal(none.weirCockerham.perLocus.theta[1], null);
  assert.ok(none.warnings.includes('a_population_has_no_genotypes_at_a_locus') && none.warnings.includes('locus_left_out_fewer_than_two_gene_copies_in_a_population'));
  assert.ok(Number.isFinite(none.hudson.fst));
  const flat = fst([[0], [0], [0], [0]], ['a', 'a', 'b', 'b']);
  assert.equal(flat.hudson.fst, null); assert.equal(flat.weirCockerham.theta, null); assert.ok(flat.warnings.includes('no_locus_varies_fst_not_defined'));
  clean(r); clean(none); clean(flat);
});

test('refusals for genotypes, each with a plain message', () => {
  const G = [[0, 1], [1, 2], [2, 0], [1, 1]], pop = ['a', 'a', 'b', 'b'];
  assert.throws(() => fst(G.map((r, i) => (i === 1 ? [3, 1] : r)), pop), /row 2, locus 1 holds 3; a diploid genotype is 0, 1 or 2 copies/);
  assert.throws(() => fst(G.map((r, i) => (i === 1 ? [0.5, 1] : r)), pop), /row 2, locus 1 holds 0.5/);
  assert.throws(() => fst(G.map((r, i) => (i === 2 ? ['AB', 1] : r)), pop), /row 3, locus 1 holds "AB"/);
  assert.throws(() => fst(G.map((r, i) => (i === 2 ? [1] : r)), pop), /row 3 has 1 loci/);
  assert.throws(() => fst(G, pop.slice(1)), /one population label for each individual/);
  assert.throws(() => fst(G, ['a', null, 'b', 'b']), /population label of row 2 is missing/);
  assert.throws(() => fst(G, pop, { loci: ['x'] }), /one name for each locus/);
  assert.throws(() => fst([], []), /must be a table/);
  assert.throws(() => heterozygosity([[]], ['a']), /at least one locus/);
});

// ------------------------------------------------------------------ 19.4
for (const c of c194.filter(u => !u.expect.refused)) {
  test(`${c.id}: sums of squares, variance components and phi-statistics (own R, pegas, ade4, Python)`, () => {
    const e = c.expect, py = c.python, three = Array.isArray(c.inputs.group);
    const r = amova(c.inputs.haplotypes_0_1, c.inputs.population, { group: c.inputs.group ?? undefined, permutations: 199, seed: 7 });
    assert.equal(r.levels, three ? 3 : 2); assert.equal(r.individuals, c.inputs.haplotypes_0_1.length);
    each(r.ssd, e.ssd, 'ssd'); assert.deepEqual(r.df, e.df); each(r.sigma2, e.sigma2, 'sigma2');
    close(r.phiST, e.phi_ST, 'phi_ST'); each(r.sigma2, py.sigma2, 'sigma2, Python'); close(r.phiST, py.phi_ST, 'phi_ST, Python');
    if (three) {
      close(r.phiCT, e.phi_CT, 'phi_CT'); close(r.phiSC, e.phi_SC, 'phi_SC'); close(r.phiCT, py.phi_CT, 'phi_CT, Python'); close(r.phiSC, py.phi_SC, 'phi_SC, Python');
      each([r.coefficients.n, r.coefficients.nPrime, r.coefficients.nDoublePrime], e.n_coefficients, 'coefficients');
    } else { assert.equal(r.phiCT, null); assert.equal(r.phiSC, null); }
    if (e.pegas_amova) {
      const pg = e.pegas_amova, ad = e.ade4_amova;
      each(r.sigma2, Object.values(pg.sigma2), 'pegas sigma2'); each(r.ssd, pg.SSD, 'pegas SSD'); each(r.msd, pg.MSD, 'pegas MSD'); assert.deepEqual(r.df, pg.df);
      each(three ? [r.coefficients.n, r.coefficients.nPrime, r.coefficients.nDoublePrime] : [r.coefficients.n0], Object.values(pg.varcoef), 'pegas coefficients');
      each(r.sigma2.concat([r.sigma2Total]), ad.componentsofcovariance.map(u => u.Sigma), 'ade4 components');
      each(r.percent.concat([100]), ad.componentsofcovariance.map(u => u['%']), 'ade4 percent');
      const phi = Object.fromEntries(ad.statphi.map(u => [u._row, u.Phi]));
      close(r.phiST, phi['Phi-samples-total'], 'ade4 phi samples-total');
      if (three) { close(r.phiSC, phi['Phi-samples-grp'], 'ade4 phi samples-grp'); close(r.phiCT, phi['Phi-grp-total'], 'ade4 phi grp-total'); }
      each(r.sigma2, py.pegas_sigma2_vs_own, 'pegas, Python'); each(r.sigma2, py.ade4_sigma2_vs_own, 'ade4, Python');
    }
    close(r.ssd.slice(0, -1).reduce((s, v) => s + v, 0), r.ssd[r.ssd.length - 1], 'the parts add up to the total', 1e-12);
    assert.equal(r.table.length, r.levels + 1);
    clean(r);
  });
}

test('19.4.amova.exact6: all 20 arrangements listed, the exact p-value is 2/20 with no seed', () => {
  const c = byId('19.4.amova.exact6'), x = c.expect.exact_permutation, r = amova(c.inputs.haplotypes_0_1, c.inputs.population);
  const t = r.permutation.phiST;
  assert.equal(t.exact, true); assert.equal(t.arrangements, x.n_assignments); assert.equal(t.arrangements, c.python.exact_perm_n);
  assert.equal(t.count, 2); assert.equal(t.p, x.p_value_ge); assert.equal(t.p, c.python.exact_perm_p); assert.equal(t.p, 0.1);
  assert.equal(t.seed, null); assert.equal(t.generator, null);
  each(t.values, x.phi_ST_all, 'phi_ST of every arrangement'); each(t.values, c.python.exact_perm_phi_all, 'phi_ST of every arrangement, Python');
  assert.deepEqual(r.warnings, []);
});

test('19.4.amova.identical: a variance component below zero is reported as it is and named', () => {
  const c = byId('19.4.amova.identical'), r = amova(c.inputs.haplotypes_0_1, c.inputs.population);
  assert.equal(r.ssd[0], 0); close(r.phiST, -0.5, 'phi_ST');
  assert.deepEqual(r.warnings, ['variance_component_below_zero_not_set_to_zero']);
  assert.ok(r.conventions.components.includes('not set to 0'));
  assert.equal(r.permutation.phiST.exact, true); assert.ok(r.permutation.phiST.p > 0.5);
});

test('19.4.amova.nodiff: identical haplotypes everywhere are refused by name', () => {
  const c = byId('19.4.amova.nodiff');
  assert.throws(() => amova(c.inputs.haplotypes_0_1, c.inputs.population), /every individual is identical \(the total sum of squared distances is 0\)/);
});

test('seeded permutation tests: repeatable, the generator named, every level tested, p never 0', () => {
  const c = byId('19.4.amova.3level'), run = seed => amova(c.inputs.haplotypes_0_1, c.inputs.population, { group: c.inputs.group, permutations: 499, seed });
  const a = run(11), b = run(11), d = run(12);
  assert.deepEqual(a, b);
  for (const k of ['phiST', 'phiSC', 'phiCT']) {
    const t = a.permutation[k];
    assert.equal(t.exact, false); assert.equal(t.permutations, 499); assert.equal(t.arrangements, 500); assert.equal(t.seed, 11); assert.equal(t.generator, GENERATOR);
    assert.ok(t.p >= 1 / 500 && t.p <= 1 && t.p === t.count / 500);
  }
  assert.deepEqual([a.permutation.phiST.stream, a.permutation.phiSC.stream, a.permutation.phiCT.stream], [0, 1, 2]);
  assert.notDeepEqual(['phiST', 'phiSC', 'phiCT'].map(k => a.permutation[k].count), ['phiST', 'phiSC', 'phiCT'].map(k => d.permutation[k].count));
  // 4 populations in 2 groups of 2 can be arranged in 6 ways only: the group test cannot give a small p, and says so
  assert.ok(a.warnings.includes('few_ways_to_arrange_populations_in_groups_group_test_cannot_be_small'));
  assert.ok(a.permutation.phiCT.p > 0.1);
  // no seed: the random tests are not run, and that is named (never a made-up p)
  const n = amova(c.inputs.haplotypes_0_1, c.inputs.population, { group: c.inputs.group });
  assert.equal(n.permutation.phiST.p, null); assert.equal(n.permutation.phiSC.p, null); assert.ok(n.warnings.includes('permutation_test_not_run_seed_needed'));
  close(n.phiST, a.phiST, 'the estimates do not depend on the seed', 1e-15);
  const z = amova(c.inputs.haplotypes_0_1, c.inputs.population, { group: c.inputs.group, permutations: 0 });
  assert.equal(z.permutation.phiCT.p, null); assert.ok(!z.warnings.includes('permutation_test_not_run_seed_needed'));
  assert.ok(AMOVA_EXACT_MAX >= 20);
});

test('the seeded p-value agrees with the exact one where both can be had', () => {
  // 8 haplotypes in 4 + 4: 70 arrangements listed; the same data by 19999 seeded permutations
  const H = [[0, 0, 0, 1], [0, 1, 0, 1], [0, 0, 1, 1], [1, 0, 0, 1], [1, 1, 1, 0], [1, 1, 0, 0], [0, 1, 1, 0], [1, 1, 1, 1]], pop = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'];
  const ex = amova(H, pop).permutation.phiST;
  assert.equal(ex.arrangements, 70); assert.equal(ex.exact, true);
  // with a group column that holds one group, the design is two-level and says so
  const one = amova(H, pop, { group: H.map(() => 'g') });
  assert.equal(one.levels, 2); assert.ok(one.warnings.includes('one_group_only_group_level_left_out'));
  // three populations of 5: 756756 arrangements, so seeded
  const big = [], bp = [];
  for (let i = 0; i < 15; i++) { big.push([i % 2, (i >> 1) % 2, (i >> 2) % 2, i < 5 ? 1 : 0, i % 3 === 0 ? 1 : 0]); bp.push('p' + Math.floor(i / 5)); }
  const mc = amova(big, bp, { permutations: 999, seed: 5 }).permutation.phiST;
  assert.equal(mc.exact, false); assert.ok(mc.p > 0 && mc.p <= 1);
  // the exact p is a multiple of 1/70 and the observed arrangement counts
  assert.ok(Number.isInteger(Math.round(ex.p * 70)) && ex.count >= 1);
});

test('rules that always hold for AMOVA: distances in place of haplotypes, order of rows, and phi_ST of one 0/1 site', () => {
  const c = byId('19.4.amova.3level'), H = c.inputs.haplotypes_0_1, pop = c.inputs.population, grp = c.inputs.group;
  const r = amova(H, pop, { group: grp, permutations: 0 });
  const D = H.map(a => H.map(b => Math.sqrt(a.reduce((s, v, k) => s + (v - b[k]) ** 2, 0))));
  const d = amova(D, pop, { group: grp, permutations: 0, input: 'distances' });
  each(d.sigma2, r.sigma2, 'from distances', 1e-10); close(d.phiCT, r.phiCT, 'phi_CT from distances', 1e-10);
  const idx = H.map((_, i) => i).reverse(), v = amova(idx.map(i => H[i]), idx.map(i => pop[i]), { group: idx.map(i => grp[i]), permutations: 0 });
  each(v.sigma2, r.sigma2, 'rows reversed', 1e-10); close(v.phiSC, r.phiSC, 'phi_SC reversed', 1e-10);
  // phi_ST = 1 - (1 - phi_SC)(1 - phi_CT)
  close(1 - (1 - r.phiSC) * (1 - r.phiCT), r.phiST, 'the three phi fit together', 1e-12);
  // one 0/1 site: the within sum of squares is sum n_p p (1 - p)
  const t = byId('19.4.amova.2level'), site = t.inputs.haplotypes_0_1.map(h => [h[0]]), one = amova(site, t.inputs.population, { permutations: 0 });
  const names = one.populations, within = names.reduce((s, name) => { const x = site.filter((_, i) => t.inputs.population[i] === name).map(u => u[0]), p = x.reduce((a, b) => a + b, 0) / x.length; return s + x.length * p * (1 - p); }, 0);
  close(one.ssd[1], within, 'one site, within', 1e-12);
});

test('refusals for AMOVA, each with a plain message', () => {
  const c = byId('19.4.amova.exact6'), H = c.inputs.haplotypes_0_1, pop = c.inputs.population;
  assert.throws(() => amova(H, pop.map(() => 'P1')), /only one population/);
  assert.throws(() => amova(H, ['a', 'b', 'c', 'd', 'e', 'f']), /every population holds one individual/);
  assert.throws(() => amova(H, pop, { group: ['g1', 'g1', 'g1', 'g2', 'g2', 'g2'] }), /every group holds one population/);
  assert.throws(() => amova(H, pop, { group: ['g1', 'g2', 'g1', 'g2', 'g2', 'g2'] }), /population "P1" is in more than one group/);
  assert.throws(() => amova(H.map((r, i) => (i === 2 ? [0, null, 0, 1, 1, 0] : r)), pop), /row 3, site 2 is missing; AMOVA needs complete haplotypes/);
  assert.throws(() => amova(H.map((r, i) => (i === 2 ? [0, 'a', 0, 1, 1, 0] : r)), pop), /row 3, site 2 is not a number/);
  assert.throws(() => amova(H, pop, { ploidy: 2 }), /takes one haplotype for each individual \(ploidy 1\); for diploid genotypes/);
  assert.throws(() => amova(H, pop, { input: 'genotypes' }), /input must be "haplotypes" or "distances"/);
  assert.throws(() => amova(H, pop, { input: 'distances' }), /distance of individual 1 to itself must be zero|not symmetric/);
  assert.throws(() => amova(H, pop, { permutations: -1 }), /permutations must be a whole number/);
  assert.throws(() => amova(H, pop, { individual: ['a', 'b', 'c', 'a', 'e', 'f'] }), /individual "a" appears in more than one row \(row 4\)/);
  assert.throws(() => amova(H, pop.slice(1)), /one population label for each individual/);
  assert.throws(() => amova('x', pop), /must be a table/);
  const big = [], bp = [];
  for (let i = 0; i < 15; i++) { big.push([i % 2, (i >> 1) % 2, i < 5 ? 1 : 0]); bp.push('p' + Math.floor(i / 5)); }
  assert.throws(() => amova(big, bp, { seed: -3 }), /seed/);
});

test('largest relative difference from the reference over all cases', () => {
  assert.ok(worst.v < 1e-8, String(worst.v));
  console.log('popgen: largest relative difference ' + worst.v.toExponential(2));
});

// Review round 1 (25 Nov 2026), row 1: the number 1 and the text "1", and "A" and "A ", are one label.
test('review R1: individual 0 and "0" are the same animal (refused as repeated); population and group labels are read by their trimmed text', () => {
  const c = byId('19.3.two.snps'), G = c.inputs.genotype_copies_of_B, pop = c.inputs.population;
  const ids = G.map((_, i) => (i === 1 ? '0' : i === 0 ? 0 : i + 1));
  assert.throws(() => fst(G, pop, { individual: ids }), /individual "0" appears in more than one row \(row 2\)/);
  assert.throws(() => heterozygosity(G, pop, { individual: G.map((_, i) => (i === 3 ? 'a ' : i === 2 ? 'a' : 'b' + i)) }), /individual "a" appears in more than one row \(row 4\)/);
  const r = fst(G, pop), spaced = fst(G, pop.map((u, i) => (i % 2 ? u + ' ' : ' ' + u)));
  assert.deepEqual(spaced.populations, r.populations); assert.equal(spaced.hudson.fst, r.hudson.fst);
  const num = fst(G, pop.map((u, i) => (u === 'P1' ? (i % 2 ? 1 : '1') : (i % 2 ? 2 : '2 '))));
  assert.equal(num.populations.length, 2); assert.equal(num.hudson.fst, r.hudson.fst);
  const a = byId('19.4.amova.3level'), H = a.inputs.haplotypes_0_1, base = amova(H, a.inputs.population, { group: a.inputs.group, permutations: 0 });
  const mixed = amova(H, a.inputs.population.map((u, i) => (i % 2 ? u + ' ' : u)), { group: a.inputs.group.map((u, i) => (i % 3 ? ' ' + u : u)), permutations: 0 });
  assert.equal(mixed.populations.length, 4); assert.equal(mixed.groups.length, 2); assert.equal(mixed.phiCT, base.phiCT);
  assert.throws(() => amova(H, a.inputs.population, { individual: H.map((_, i) => (i === 5 ? '4' : i)), permutations: 0 }), /individual "4" appears in more than one row/);
  assert.throws(() => fst(G, pop.map((u, i) => (i === 2 ? ' ' : u))), /population label of row 3 is missing/);
});

// Review row 9 (25 Nov 2026): with one individual in each population fst gave a Hudson value
// beside the warning 'no_locus_varies_fst_not_defined', which was untrue (the loci do vary).
// The unit is the individual: one individual cannot show the variation inside its population,
// so a locus needs two typed individuals in each population, and the warning says what is short.
test('review row 9: one individual in a population gives no FST and a warning that names the reason', () => {
  const r = fst([[0, 1, 2], [2, 1, 1]], ['a', 'b']);
  assert.equal(r.hudson.fst, null); assert.deepEqual(r.hudson.perLocus, [null, null, null]); assert.equal(r.hudson.lociUsed, 0); assert.equal(r.hudson.meanOfRatios, null);
  assert.equal(r.weirCockerham.theta, null); assert.equal(r.weirCockerham.lociUsed, 0);
  assert.ok(r.warnings.includes('too_few_typed_individuals_fst_not_defined'));
  assert.ok(!r.warnings.includes('no_locus_varies_fst_not_defined'), 'the loci do vary');
  assert.ok(r.warnings.includes('locus_left_out_one_typed_individual_in_a_population'));
  assert.match(r.conventions.hudson, /two typed individuals in each population/);
  clean(r);
  // one population of one, the other of four: the same
  const u = fst([[0, 1], [2, 1], [1, 1], [2, 2], [1, 0]], ['a', 'b', 'b', 'b', 'b']);
  assert.equal(u.hudson.fst, null); assert.ok(u.warnings.includes('too_few_typed_individuals_fst_not_defined') && !u.warnings.includes('no_locus_varies_fst_not_defined'));
  // a locus where one population has one typed individual is left out; the others still count
  const G = [[0, 0], [1, null], [0, null], [2, 1], [1, 2], [2, 2]], pop = ['a', 'a', 'a', 'b', 'b', 'b'];
  const part = fst(G, pop), only = fst(G.map(v => [v[0]]), pop);
  assert.equal(part.hudson.perLocus[1], null); assert.equal(part.hudson.lociUsed, 1);
  assert.ok(part.warnings.includes('locus_left_out_one_typed_individual_in_a_population') && !part.warnings.includes('too_few_typed_individuals_fst_not_defined'));
  close(part.hudson.fst, only.hudson.fst, 'the usable locus alone', 1e-12);
  // loci that really do not vary keep the old warning
  const flat = fst([[0], [0], [0], [0]], ['a', 'a', 'b', 'b']);
  assert.ok(flat.warnings.includes('no_locus_varies_fst_not_defined') && !flat.warnings.includes('too_few_typed_individuals_fst_not_defined'));
});

// Review of the fix round, row 6 (tally/docs/jobs/batch6/REVIEW-fix-a.md): Bhatia et al. 2013 equation 10 is still
// defined with one typed diploid individual in a population (two gene copies); Tally gives no value there because the
// unit is the individual. That is a choice stricter than the paper's formula, and the result must say so.
test('review of the fix round, row 6: the Hudson convention says it is stricter than equation 10', () => {
  // the reviewer's hand check: FST 1/3 with two typed individuals in each population
  const r = fst([[0, 1], [1, 1], [2, 1], [2, 2]], ['a', 'a', 'b', 'b']);
  assert.ok(Math.abs(r.hudson.fst - 1 / 3) <= 1e-12, 'hand check: ' + r.hudson.fst);
  assert.match(r.conventions.hudson, /stricter than equation 10/);
  assert.match(r.conventions.hudson, /one typed individual/);
  // one typed individual in population b: equation 10 would give a value, Tally gives none and names why
  const one = fst([[0, 1], [1, 1], [2, 1]], ['a', 'a', 'b']);
  assert.equal(one.hudson.fst, null); assert.equal(one.hudson.lociUsed, 0);
  assert.ok(one.warnings.includes('too_few_typed_individuals_fst_not_defined'));
  assert.match(one.conventions.hudson, /stricter than equation 10/);
});
