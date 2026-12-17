// Statistics batch 2 (8 Dec 2026, population genetics): linkage disequilibrium (19.5), LD pruning (19.15), nucleotide and
// haplotype diversity (19.13), neutrality statistics (19.8), genotype QC (19.14). References: refs-sb2-popgen.json, made by
// make_refs_sb2_popgen.py (SciPy direct maximum-likelihood search for phase-unknown haplotypes; scikit-allel 1.3.13; EggLib 3.6.1,
// numbers only; textbook formulas and full enumeration written in Python).
// Tolerances: closed-form and maximum-likelihood numbers 1e-10 relative; chi-square P 1e-12 absolute; kept SNP lists exact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb2-popgen.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const A = await load();

test('19.5 linkage disequilibrium: EM haplotypes equal a direct maximum-likelihood search; D, D\', r2, r2max', () => {
  for (const [k, r] of REF.ld.entries()) {
    const g = A.linkage_disequilibrium({ locus1: r.locus1, locus2: r.locus2 });
    assert.equal(g.ok, true); assert.equal(g.individuals, r.individuals);
    near(g.haplotypeFrequencies.h11, r.h11, 1e-10, `case ${k} f11`);
    for (const f of ['D', 'Dprime', 'r2', 'r2max']) near(g[f], r[f], 1e-10, `case ${k} ${f}`);
    near(g.chiSquare.statistic, r.chi2, 1e-10, `case ${k} chi2`); near(g.chiSquare.p, r.chi2P, 1e-12, `case ${k} p`);
  }
  const p = REF.ldPhased, g = A.linkage_disequilibrium({ haplotypes: p.haplotypes });
  assert.equal(g.phase, 'known');
  for (const f of ['D', 'Dprime', 'r2', 'r2max']) near(g[f], p[f], 1e-12, `phased ${f}`);
  assert.equal(A.linkage_disequilibrium({ locus1: [0, 1, 2], locus2: [0, 1] }).reason, 'lengths_differ');
  assert.equal(A.linkage_disequilibrium({ locus1: [0, 0, 0], locus2: [0, 1, 2] }).reason, 'locus_not_variable');
  assert.equal(A.linkage_disequilibrium({ locus1: [0, 3], locus2: [0, 1] }).reason, 'bad_genotype');
  assert.equal(A.linkage_disequilibrium({ locus1: [0, 1], locus2: [0, 1], extra: 1 }).reason, 'field_not_taken');
});

test('19.15 LD pruning: kept SNPs equal scikit-allel locate_unlinked, with and without missing genotypes', () => {
  for (const [k, r] of REF.prune.entries()) {
    const g = A.ld_pruning({ genotypes: r.genotypes }, { window: r.window, step: r.step, r2: r.r2 });
    assert.equal(g.ok, true);
    assert.deepEqual(g.kept, r.kept, `case ${k}`);
    assert.equal(g.kept.length + g.removed.length, r.genotypes[0].length);
  }
  assert.equal(A.ld_pruning({ genotypes: [[0, 1], [1, 2]] }, { window: 1 }).reason, 'bad_window');
  assert.equal(A.ld_pruning({ genotypes: [[0, 1], [1, 2]] }, { r2: 2 }).reason, 'bad_r2');
  assert.equal(A.ld_pruning({ genotypes: [[0, 1], [1]] }).reason, 'rows_differ');
});

test('19.13 nucleotide and haplotype diversity equal scikit-allel, EggLib and Nei\'s variances', () => {
  for (const [k, r] of REF.seq.entries()) {
    const g = A.sequence_diversity({ sequences: r.sequences });
    assert.equal(g.ok, true);
    assert.equal(g.sitesUsed, r.sitesUsed); assert.equal(g.segregatingSites, r.S); assert.equal(g.mutations, r.eta); assert.equal(g.haplotypes, r.haplotypes);
    near(g.k, r.kAllel, 1e-10, `case ${k} k`); near(g.pi, r.pi, 1e-10, `case ${k} pi`);
    near(g.kVariance, r.kVariance, 1e-10, `case ${k} V(k)`); near(g.piVariance, r.piVariance, 1e-10, `case ${k} V(pi)`);
    near(g.Hd, r.HdAllel, 1e-10, `case ${k} Hd`); near(g.HdVariance, r.HdVariance, 1e-10, `case ${k} V(Hd)`);
    near(g.thetaWPerSite, r.thetaWPerSiteAllel, 1e-10, `case ${k} thetaW per site`);
    if (r.egg) { near(g.k, r.egg.k, 1e-10, `case ${k} egg k`); near(g.thetaW, r.egg.thetaW, 1e-10, `case ${k} egg thetaW`); assert.equal(g.sitesUsed, r.egg.sitesUsed); }
  }
  assert.equal(A.sequence_diversity(REF.seq[4].sequences).sitesLeftOut, REF.seq[4].sequences[0].length - REF.seq[4].sitesUsed);
  assert.equal(A.sequence_diversity(['ACGT', 'ACG']).reason, 'lengths_differ');
  assert.equal(A.sequence_diversity(['ACGT']).reason, 'too_few_sequences');
  assert.equal(A.sequence_diversity(['A-', 'NC']).reason, 'no_usable_sites');
});

test('19.8 neutrality statistics: Tajima\'s D, Fu and Li D* and F*, R2 and Fu\'s Fs equal EggLib and scikit-allel; P not built', () => {
  for (const [k, r] of REF.seq.entries()) {
    const g = A.neutrality_tests(r.sequences), e = r.egg || {};
    assert.equal(g.ok, true);
    near(g.tajimaD, r.tajimaDAllel, 1e-10, `case ${k} D`);
    near(g.fuLiDstar, e.fuLiDstar ?? r.fuLiDstar, 1e-10, `case ${k} D*`); near(g.fuLiFstar, e.fuLiFstar ?? r.fuLiFstar, 1e-10, `case ${k} F*`);
    near(g.R2, e.R2 ?? r.R2, 1e-10, `case ${k} R2`); near(g.fuFs, e.fuFs ?? r.fuFs, 1e-10, `case ${k} Fs`); near(g.fuFs, r.fuFs, 1e-10, `case ${k} Fs exact`);
    if (r.egg) { near(g.tajimaD, e.tajimaD, 1e-10, `case ${k} egg D`); assert.equal(g.segregatingSites, e.S); }
    assert.equal(g.pValue, null); assert.equal(g.pValueReason, 'coalescent_simulation_not_built');
  }
  assert.equal(A.neutrality_tests(['AC', 'AC', 'AC', 'AC']).statisticsReason, 'no_segregating_sites');
  assert.equal(A.neutrality_tests(['AC', 'AG', 'AC']).reason, 'too_few_sequences');
});

test('19.14 genotype QC: call rates, MAF, HWE exact P (all and by status), heterozygosity outliers; flags only', () => {
  for (const [k, r] of REF.qc.entries()) {
    const g = A.genotype_qc({ genotypes: r.genotypes, status: r.status });
    assert.equal(g.ok, true); assert.equal(g.policy, 'flags_only_nothing_removed');
    r.snps.forEach((s, j) => {
      const x = g.snps[j];
      near(x.callRate, s.callRate, 1e-12, `case ${k} snp ${j} call rate`); near(x.maf, s.maf, 1e-12, `case ${k} snp ${j} maf`);
      near(x.hweP, s.hweP, 1e-10, `case ${k} snp ${j} hwe`);
      near(x.hweByStatus[0].p, s.hweCase, 1e-10, `case ${k} snp ${j} hwe case`); near(x.hweByStatus[1].p, s.hweControl, 1e-10, `case ${k} snp ${j} hwe control`);
    });
    r.individualCallRate.forEach((v, i) => near(g.individuals[i].callRate, v, 1e-12, `case ${k} ind ${i} call rate`));
    r.heterozygosity.forEach((v, i) => near(g.individuals[i].heterozygosity, v, 1e-12, `case ${k} ind ${i} het`));
    near(g.heterozygosityMean, r.hetMean, 1e-12, 'het mean'); near(g.heterozygositySd, r.hetSd, 1e-12, 'het sd');
    const flagged = (list, f) => list.filter(x => x.flags.includes(f)).map(x => x.snp ?? x.individual);
    assert.deepEqual(flagged(g.individuals, 'heterozygosity_outlier'), r.hetOutliers);
    assert.deepEqual(flagged(g.individuals, 'call_rate_low'), r.indCallLow);
    assert.deepEqual(flagged(g.snps, 'call_rate_low'), r.snpCallLow); assert.deepEqual(flagged(g.snps, 'maf_low'), r.snpMafLow);
    assert.deepEqual(flagged(g.snps, 'hwe'), r.snpHwe);
    assert.equal(g.individuals.length, r.genotypes.length);
  }
  const m = A.genotype_qc([[0, 0], [0, 1], [0, 2]]);
  assert.deepEqual(m.snps[0].flags, ['maf_low']); assert.equal(m.snps[0].hweP, 1);
  assert.equal(A.genotype_qc([[0, 3]]).reason, 'bad_genotype');
  assert.equal(A.genotype_qc({ genotypes: [[0, 1]], status: ['a', 'b'] }).reason, 'status_length');
  assert.equal(A.genotype_qc([[0, 1]], { maf: 0.7 }).reason, 'bad_threshold');
  assert.equal(A.genotype_qc([[0, 1]], { sexCheck: true }).reason, 'option_not_taken');
});
