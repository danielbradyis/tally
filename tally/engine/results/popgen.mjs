// Tally engine, results (popgen): heterozygosity, FST and AMOVA (catalogue rows 19.3 and 19.4;
// batch 6, 25 November 2026). MIT, Copyright (c) 2026 Daniel Brady.
//
// Written from the published mathematics (no program was consulted):
//   Nei M, Roychoudhury AK (1974) Sampling variances of heterozygosity and genetic distance.
//     Genetics 76: 379-390; Nei M (1978) Genetics 89: 583-590: the unbiased expected
//     heterozygosity, 2n/(2n - 1) (1 - sum p^2) for n diploid individuals.
//   Nei M, Chesser RK (1983) Estimation of fixation indices and gene diversities. Ann Hum Genet
//     47: 253-259: Hs = n/(n - 1) [1 - sum p^2 - Ho/(2n)] (the value R's hierfstat prints).
//   Hudson RR, Slatkin M, Maddison WP (1992) Genetics 132: 583-589, in the form of Bhatia G,
//     Patterson N, Sankararaman S, Price AL (2013) Estimating and interpreting FST: the impact of
//     rare variants. Genome Res 23: 1514-1521, equation 10: for one SNP and two populations,
//     numerator (p1 - p2)^2 - p1(1 - p1)/(n1 - 1) - p2(1 - p2)/(n2 - 1), denominator
//     p1(1 - p2) + p2(1 - p1), n the number of gene copies; loci are combined as the ratio of
//     the sums ("ratio of averages").
//   Weir BS, Cockerham CC (1984) Estimating F-statistics for the analysis of population
//     structure. Evolution 38: 1358-1370, equations 2 to 4 (a, b, c for each locus) and 10
//     (theta = sum a / sum (a + b + c) over loci; f = 1 - sum c / sum (b + c)).
//   Excoffier L, Smouse PE, Quattro JM (1992) Analysis of molecular variance inferred from metric
//     distances among DNA haplotypes. Genetics 131: 479-491: the sums of squared distances, the
//     variance components from the expected mean squares, the phi-statistics and their
//     permutation tests.
//
// THE UNIT is the individual within a population: one row for each individual. With
// options.individual (a label for each row) a label that appears twice is refused, so the same
// animal typed twice is never counted as two.
//
// Ploidy. heterozygosity and fst take the number of copies of one allele at each biallelic locus:
// 0, 1 or 2 for diploids (the default), 0 or 1 for haploids (options.ploidy = 1). Haploid data have
// no observed heterozygosity (returned null, named) and no Weir-Cockerham estimate here (it needs
// genotypes; refused by name, use amova). amova takes one haplotype for each individual, or a
// table of distances between individuals; diploid genotypes of unknown phase are refused by name.
//
// Where tools differ (docs/jobs/batch6/REFS-NOTES.md): the expected heterozygosity called
// "unbiased" is Nei and Roychoudhury's; hierfstat's Hs is Nei and Chesser's and is given beside
// it under its own name. AMOVA variance components below zero are NOT set to zero (as R's pegas
// and ade4), and are named in the warnings. Hudson's per-locus value is not defined when its
// denominator is 0 (the locus is the same in everyone): null, and left out of the mean of ratios.
// Hudson's estimator uses a locus only when each population has two typed individuals there: the
// unit is the individual, and one individual cannot show the variation inside its population
// (fresh review, 25 Nov 2026). When no locus can be used the warning is
// 'too_few_typed_individuals_fst_not_defined'; 'no_locus_varies_fst_not_defined' is kept for
// loci that were usable and the same in everyone.
//
// Random permutations use the engine's own generator (../resampling/rng.mjs); the result names it.

import { createRng, GENERATOR } from '../resampling/rng.mjs';

const bad = m => { throw new Error('popgen: ' + m); };
const isMissing = v => v === null || v === undefined || v === '' || v === 'NA' || (typeof v === 'number' && Number.isNaN(v));
const sum = a => a.reduce((s, v) => s + v, 0);
const meanOf = a => (a.length ? sum(a) / a.length : null);

export const AMOVA_PERM_DEFAULT = 9999;
export const AMOVA_PERM_MAX = 1000000;
export const AMOVA_EXACT_MAX = 20000; // every arrangement is tried when there are at most this many
export const AMOVA_TIE_TOL = 1e-9; // a permuted value within this (relative to max(|observed|, 1)) counts as reaching the observed one

function labels(g, n, name) {
  if (!Array.isArray(g) || g.length !== n) bad('one ' + name + ' label for each individual (row) is needed');
  // a label is read by its trimmed text: the number 1 and the text "1", and "A" and "A ", are one label
  const at = new Map(), levels = [];
  const code = g.map((u, i) => {
    const key = isMissing(u) || (typeof u === 'number' && !Number.isFinite(u)) ? '' : String(u).trim();
    if (key === '') bad('the ' + name + ' label of row ' + (i + 1) + ' is missing');
    if (!at.has(key)) { at.set(key, levels.length); levels.push(typeof u === 'number' ? u : key); }
    return at.get(key);
  });
  return { code, levels, k: levels.length };
}
function individuals(options, n) {
  if (options.individual === undefined) return;
  const ind = labels(options.individual, n, 'individual');
  if (ind.k < n) {
    const seen = new Set();
    ind.code.forEach((c, i) => { if (seen.has(c)) bad('individual "' + ind.levels[c] + '" appears in more than one row (row ' + (i + 1) + '); keep one row for each individual'); seen.add(c); });
  }
}

// ---------------------------------------------------------------- genotypes
function readGenotypes(G, population, options, what) {
  if (!Array.isArray(G) || !G.length || !G.every(r => Array.isArray(r))) bad(what + ': the genotypes must be a table, one row for each individual and one column for each locus');
  const N = G.length, L = G[0].length;
  if (!L) bad(what + ': at least one locus (column) is needed');
  const ploidy = options.ploidy === undefined ? 2 : options.ploidy;
  if (ploidy !== 1 && ploidy !== 2) bad(what + ': ploidy must be 2 (diploid) or 1 (haploid); other ploidies are not handled');
  G.forEach((r, i) => {
    if (r.length !== L) bad(what + ': row ' + (i + 1) + ' has ' + r.length + ' loci; every row needs ' + L);
    r.forEach((v, j) => {
      if (isMissing(v)) return;
      if (!Number.isInteger(v) || v < 0 || v > ploidy) bad(what + ': row ' + (i + 1) + ', locus ' + (j + 1) + ' holds ' + JSON.stringify(v) + '; a ' + (ploidy === 2 ? 'diploid genotype is 0, 1 or 2 copies' : 'haploid genotype is 0 or 1 copy') + ' of the allele, or missing');
    });
  });
  const pop = labels(population, N, 'population');
  individuals(options, N);
  let loci = options.loci;
  if (loci === undefined) loci = Array.from({ length: L }, (_, j) => 'locus ' + (j + 1));
  else if (!Array.isArray(loci) || loci.length !== L) bad(what + ': one name for each locus is needed');
  return { N, L, ploidy, pop, loci };
}

// Per population and locus: typed individuals, allele frequency, heterozygotes.
function tally(G, s) {
  const { L, ploidy, pop } = s;
  const n = Array.from({ length: pop.k }, () => new Array(L).fill(0)), copies = n.map(r => r.slice()), het = n.map(r => r.slice());
  const size = new Array(pop.k).fill(0);
  let missing = 0;
  G.forEach((r, i) => {
    const q = pop.code[i]; size[q]++;
    r.forEach((v, j) => { if (isMissing(v)) { missing++; return; } n[q][j]++; copies[q][j] += v; if (ploidy === 2 && v === 1) het[q][j]++; });
  });
  return { n, copies, het, size, missing };
}

function diversity(t, s, warnings) {
  const { L, ploidy, pop } = s;
  let noData = false, tooFew = false;
  const perPopulation = pop.levels.map((name, q) => {
    const o = { population: name, n: t.size[q], nTyped: t.n[q].slice(), frequency: [], Ho: [], He: [], HeUnbiased: [], HsNeiChesser: [] };
    for (let j = 0; j < L; j++) {
      const n = t.n[q][j], genes = ploidy * n;
      if (!n) { noData = true; o.frequency.push(null); o.Ho.push(null); o.He.push(null); o.HeUnbiased.push(null); o.HsNeiChesser.push(null); continue; }
      const p = t.copies[q][j] / genes, he = 2 * p * (1 - p), ho = ploidy === 2 ? t.het[q][j] / n : null;
      o.frequency.push(p); o.Ho.push(ho); o.He.push(he);
      if (genes < 2) { tooFew = true; o.HeUnbiased.push(null); } else o.HeUnbiased.push(genes / (genes - 1) * he);
      if (ploidy === 2 && n >= 2) o.HsNeiChesser.push(n / (n - 1) * (he - ho / (2 * n)));
      else { if (ploidy === 2) tooFew = true; o.HsNeiChesser.push(null); }
    }
    const defined = a => a.filter(v => v !== null);
    o.HoMean = ploidy === 2 ? meanOf(defined(o.Ho)) : null; o.HeMean = meanOf(defined(o.He)); o.HeUnbiasedMean = meanOf(defined(o.HeUnbiased));
    return o;
  });
  if (t.missing) warnings.push('missing_genotypes_left_out_locus_by_locus');
  if (noData) warnings.push('a_population_has_no_genotypes_at_a_locus');
  if (tooFew) warnings.push('one_individual_only_unbiased_value_not_defined');
  if (ploidy === 1) warnings.push('haploid_data_no_observed_heterozygosity');
  const same = [];
  for (let j = 0; j < L; j++) {
    const genes = sum(t.n.map(r => r[j])) * ploidy, c = sum(t.copies.map(r => r[j]));
    if (genes > 0 && (c === 0 || c === genes)) same.push(j);
  }
  if (same.length) warnings.push('locus_the_same_in_every_individual');
  return { perPopulation, monomorphicLoci: same.map(j => s.loci[j]) };
}

const diversityConventions = ploidy => ({
  unit: 'one row is one individual; n is individuals, and gene copies are ' + (ploidy === 2 ? '2 n' : 'n'),
  genotype: 'copies of one allele at a biallelic locus (' + (ploidy === 2 ? '0, 1 or 2' : '0 or 1') + ')',
  Ho: ploidy === 2 ? 'share of typed individuals that are heterozygous' : 'not defined for haploid data',
  He: '1 - sum of squared allele frequencies (2 p (1 - p)), not corrected',
  HeUnbiased: 'Nei and Roychoudhury 1974 (Nei 1978): He times g / (g - 1), g gene copies typed',
  HsNeiChesser: 'Nei and Chesser 1983: n / (n - 1) [He - Ho / (2 n)], the value hierfstat prints; diploid only',
  means: 'plain means over the loci with a value, loci that do not vary included',
  missing: 'a missing genotype is left out of its own locus only',
});

/**
 * Observed and expected heterozygosity for each population and locus.
 * genotypes: individuals by loci (copies of one allele; null, undefined, '', 'NA' or NaN = missing);
 * population: one label for each row. options: ploidy (2 default, or 1), loci (names), individual (labels).
 * Returns { ploidy, individuals, populations, loci, perPopulation: [{ population, n, nTyped, frequency,
 * Ho, He, HeUnbiased, HsNeiChesser, HoMean, HeMean, HeUnbiasedMean }], monomorphicLoci, conventions, warnings }.
 * A value that is not defined is null and its reason is in warnings.
 */
export function heterozygosity(genotypes, population, options = {}) {
  const s = readGenotypes(genotypes, population, options, 'heterozygosity'), warnings = [];
  const d = diversity(tally(genotypes, s), s, warnings);
  return { ploidy: s.ploidy, individuals: s.N, populations: s.pop.levels, loci: s.loci, ...d, conventions: diversityConventions(s.ploidy), warnings };
}

/**
 * FST between populations of biallelic loci. Arguments as heterozygosity.
 * Two populations: Hudson's estimator (and Weir and Cockerham's, diploid). Three or more: Weir
 * and Cockerham's (Hudson is for two; hudson is null).
 * Returns heterozygosity's fields and
 *   hudson: { fst (sum of numerators / sum of denominators), numerator, denominator, perLocus,
 *             meanOfRatios, lociUsed } or null,
 *   weirCockerham: { theta, fis, fit, perLocus: { theta, fis }, a, b, c, lociUsed } or null,
 *   estimator: which one to report ('hudson' for two populations, 'weirCockerham' otherwise).
 * Refused: one population (use heterozygosity); haploid data in three or more populations (use amova).
 */
export function fst(genotypes, population, options = {}) {
  const s = readGenotypes(genotypes, population, options, 'fst'), warnings = [];
  const { L, ploidy, pop } = s, r = pop.k;
  if (r < 2) bad('fst: FST compares populations and there is only one here; heterozygosity is still defined (use heterozygosity)');
  if (ploidy === 1 && r > 2) bad('fst: with haploid data and more than two populations the Weir and Cockerham estimator is not available (it needs diploid genotypes); use amova, whose phi_ST is the haploid counterpart');
  const t = tally(genotypes, s), d = diversity(t, s, warnings);
  const freq = (q, j) => t.copies[q][j] / (ploidy * t.n[q][j]);

  let hudson = null;
  if (r === 2) {
    const numerator = [], denominator = [], perLocus = [];
    let fewCopies = false, oneTyped = false;
    for (let j = 0; j < L; j++) {
      const g1 = ploidy * t.n[0][j], g2 = ploidy * t.n[1][j];
      if (g1 < 2 || g2 < 2) { fewCopies = true; numerator.push(null); denominator.push(null); perLocus.push(null); continue; }
      if (t.n[0][j] < 2 || t.n[1][j] < 2) { oneTyped = true; numerator.push(null); denominator.push(null); perLocus.push(null); continue; }
      const p1 = freq(0, j), p2 = freq(1, j);
      const num = (p1 - p2) ** 2 - p1 * (1 - p1) / (g1 - 1) - p2 * (1 - p2) / (g2 - 1), den = p1 * (1 - p2) + p2 * (1 - p1);
      numerator.push(num); denominator.push(den); perLocus.push(den > 0 ? num / den : null);
    }
    const used = numerator.map((v, j) => j).filter(j => numerator[j] !== null);
    const sn = sum(used.map(j => numerator[j])), sd = sum(used.map(j => denominator[j])), ratios = perLocus.filter(v => v !== null);
    if (fewCopies) warnings.push('locus_left_out_fewer_than_two_gene_copies_in_a_population');
    if (oneTyped) warnings.push('locus_left_out_one_typed_individual_in_a_population');
    if (!used.length) warnings.push('too_few_typed_individuals_fst_not_defined');
    else if (!(sd > 0)) warnings.push('no_locus_varies_fst_not_defined');
    hudson = { fst: sd > 0 ? sn / sd : null, numerator, denominator, perLocus, meanOfRatios: meanOf(ratios), lociUsed: used.length };
    if (hudson.fst !== null && hudson.fst < 0) warnings.push('fst_estimate_below_zero_read_as_no_difference');
  }

  let weirCockerham = null;
  if (ploidy === 2) {
    const A = [], B = [], C = [], theta = [], fis = [];
    let dropped = false;
    for (let j = 0; j < L; j++) {
      const pops = []; for (let q = 0; q < r; q++) if (t.n[q][j] > 0) pops.push(q);
      const rr = pops.length, total = sum(pops.map(q => t.n[q][j])), nbar = rr ? total / rr : 0;
      if (rr < 2 || !(nbar > 1)) { dropped = true; A.push(null); B.push(null); C.push(null); theta.push(null); fis.push(null); continue; }
      if (rr < r) dropped = true;
      const nc = (total - sum(pops.map(q => t.n[q][j] ** 2)) / total) / (rr - 1);
      const pbar = sum(pops.map(q => t.copies[q][j] / 2)) / total; // sum n_i p_i / (r nbar)
      const s2 = sum(pops.map(q => t.n[q][j] * (freq(q, j) - pbar) ** 2)) / ((rr - 1) * nbar);
      const hbar = sum(pops.map(q => t.het[q][j])) / total;
      const core = pbar * (1 - pbar) - (rr - 1) / rr * s2;
      const a = nbar / nc * (s2 - (core - hbar / 4) / (nbar - 1));
      // when no population varies inside itself the within-population part is exactly 0 (not rounding noise)
      const inside = pops.some(q => t.copies[q][j] > 0 && t.copies[q][j] < 2 * t.n[q][j]);
      const b = inside ? nbar / (nbar - 1) * (core - (2 * nbar - 1) / (4 * nbar) * hbar) : 0;
      const c = hbar / 2;
      A.push(a); B.push(b); C.push(c);
      const tot = a + b + c, varies = pbar > 0 && pbar < 1;
      theta.push(varies && tot !== 0 ? a / tot : null); fis.push(inside && b + c !== 0 ? 1 - c / (b + c) : null);
    }
    const used = A.map((v, j) => j).filter(j => A[j] !== null);
    const sa = sum(used.map(j => A[j])), sb = sum(used.map(j => B[j])), sc = sum(used.map(j => C[j])), tot = sa + sb + sc;
    if (dropped) warnings.push('weir_cockerham_locus_with_a_population_untyped_or_one_individual_each');
    const short = used.length ? 'no_locus_varies_fst_not_defined' : 'too_few_typed_individuals_fst_not_defined';
    if (tot === 0 && !warnings.includes(short)) warnings.push(short);
    weirCockerham = {
      theta: tot !== 0 ? sa / tot : null, fis: sb + sc !== 0 ? 1 - sc / (sb + sc) : null, fit: tot !== 0 ? 1 - sc / tot : null,
      perLocus: { theta, fis }, a: A, b: B, c: C, lociUsed: used.length,
    };
    if (weirCockerham.theta !== null && weirCockerham.theta < 0 && !warnings.includes('fst_estimate_below_zero_read_as_no_difference')) warnings.push('fst_estimate_below_zero_read_as_no_difference');
  } else warnings.push('haploid_data_weir_cockerham_not_available');

  return {
    ploidy, individuals: s.N, populations: pop.levels, loci: s.loci, ...d,
    hudson, weirCockerham, estimator: r === 2 ? 'hudson' : 'weirCockerham',
    conventions: {
      ...diversityConventions(ploidy),
      hudson: 'two populations only: Bhatia et al. 2013 equation 10 for each locus; a locus is used only with two typed individuals in each population (stricter than equation 10, which is still defined with one typed individual, that is two gene copies: the unit here is the individual, and one individual cannot show the variation inside its population); loci combined as the sum of numerators over the sum of denominators (ratio of averages); meanOfRatios is given beside it and leaves out loci with denominator 0',
      weirCockerham: 'Weir and Cockerham 1984: theta = sum a / sum (a + b + c) and f = 1 - sum c / sum (b + c) over loci; a locus that does not vary adds 0 and has no per-locus value; diploid genotypes only',
      estimator: 'Hudson for two populations (it does not depend on the ratio of the sample sizes; Bhatia et al. 2013), Weir and Cockerham for three or more',
      negative: 'an estimate below 0 is reported as it is, not set to 0',
      interval: 'none is given here (a bootstrap or block jackknife over loci is the published way)',
    },
    warnings,
  };
}

// ---------------------------------------------------------------- AMOVA
function squaredDistances(data, options) {
  if (!Array.isArray(data) || !data.length || !data.every(r => Array.isArray(r))) bad('amova: the data must be a table with one row for each individual');
  const N = data.length;
  if (options.ploidy !== undefined && options.ploidy !== 1) bad('amova: this AMOVA takes one haplotype for each individual (ploidy 1); for diploid genotypes of unknown phase give a table of distances between individuals (input: "distances")');
  const input = options.input === undefined ? 'haplotypes' : options.input;
  const D2 = Array.from({ length: N }, () => new Float64Array(N));
  if (input === 'distances') {
    let big = 0;
    data.forEach((r, i) => {
      if (r.length !== N) bad('amova: the table of distances must be square');
      r.forEach((v, j) => { if (typeof v !== 'number' || !Number.isFinite(v)) bad('amova: the distance between individuals ' + (i + 1) + ' and ' + (j + 1) + ' is missing or not a number'); big = Math.max(big, Math.abs(v)); });
    });
    for (let i = 0; i < N; i++) {
      if (Math.abs(data[i][i]) > 1e-10 * big) bad('amova: the distance of individual ' + (i + 1) + ' to itself must be zero');
      for (let j = 0; j < i; j++) {
        if (data[i][j] < 0 || data[j][i] < 0) bad('amova: distances must not be negative');
        if (Math.abs(data[i][j] - data[j][i]) > 1e-10 * big) bad('amova: the table of distances is not symmetric');
        const v = (data[i][j] + data[j][i]) / 2; D2[i][j] = D2[j][i] = v * v;
      }
    }
  } else if (input === 'haplotypes') {
    const L = data[0].length;
    if (!L) bad('amova: at least one site (column) is needed');
    data.forEach((r, i) => {
      if (r.length !== L) bad('amova: row ' + (i + 1) + ' has ' + r.length + ' sites; every row needs ' + L);
      r.forEach((v, j) => {
        if (isMissing(v)) bad('amova: row ' + (i + 1) + ', site ' + (j + 1) + ' is missing; AMOVA needs complete haplotypes (leave the site or the individual out)');
        if (typeof v !== 'number' || !Number.isFinite(v)) bad('amova: row ' + (i + 1) + ', site ' + (j + 1) + ' is not a number');
      });
    });
    for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) {
      let d = 0; for (let k = 0; k < L; k++) { const u = data[i][k] - data[j][k]; d += u * u; }
      D2[i][j] = D2[j][i] = d;
    }
  } else bad('amova: input must be "haplotypes" or "distances"');
  return { N, D2, input };
}

// Sum over pairs inside each class of squared distance / class size.
function withinSsd(D2, code, k, N) {
  const s = new Float64Array(k), m = new Int32Array(k);
  for (let i = 0; i < N; i++) {
    const c = code[i]; m[c]++;
    for (let j = 0; j < i; j++) if (code[j] === c) s[c] += D2[i][j];
  }
  let t = 0; for (let c = 0; c < k; c++) if (m[c]) t += s[c] / m[c];
  return t;
}

/**
 * Analysis of molecular variance (Excoffier, Smouse and Quattro 1992).
 * data: one haplotype (row of numbers, for example 0/1 at each site) for each individual; the
 * distance between two individuals is the squared Euclidean distance (for 0/1 data the number
 * of differences). With options.input = 'distances', data is a square table of plain distances,
 * which are squared (as R's pegas and ade4 do).
 * population: one label for each row. options.group: one label for each row, for the three-level
 * design (groups, populations within groups, individuals within populations).
 * options: individual (labels; a repeat is refused), permutations (default 9999), seed.
 * Returns { individuals, populations, groups, levels (2 or 3), table: [{ source, df, ssd, msd }],
 *   ssd, df, msd, sigma2 (variance components, in the order of the table without the total),
 *   percent, coefficients, phiST, phiSC, phiCT (null when not part of the design),
 *   permutation: { phiST: { p, count, arrangements, exact, permutations, seed, stream, generator, scheme, values (exact only) }, phiSC, phiCT },
 *   conventions, warnings }.
 * p = (arrangements with a value at least the observed one, the observed arrangement included) /
 * (arrangements, the observed included). When every arrangement of the individuals among the
 * populations can be listed (at most 20000) the phi_ST test is exact and needs no seed.
 */
export function amova(data, population, options = {}) {
  const { N, D2, input } = squaredDistances(data, options), warnings = [];
  const pop = labels(population, N, 'population'), P = pop.k;
  individuals(options, N);
  if (P < 2) bad('amova: there is only one population, so there is nothing to compare');
  if (N - P < 1) bad('amova: every population holds one individual, so the variation within populations cannot be estimated');
  let grp = null, popGroup = null, G = 0;
  if (options.group !== undefined && options.group !== null) {
    grp = labels(options.group, N, 'group'); G = grp.k;
    popGroup = new Array(P).fill(-1);
    pop.code.forEach((q, i) => {
      if (popGroup[q] === -1) popGroup[q] = grp.code[i];
      else if (popGroup[q] !== grp.code[i]) bad('amova: population "' + pop.levels[q] + '" is in more than one group; each population belongs to one group');
    });
    if (G < 2) { warnings.push('one_group_only_group_level_left_out'); grp = null; popGroup = null; G = 0; }
    else if (P - G < 1) bad('amova: every group holds one population, so groups and populations cannot be told apart; leave the group out');
  }
  const three = !!grp;
  let total = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) total += D2[i][j];
  total /= N;
  if (!(total > 0)) bad('amova: every individual is identical (the total sum of squared distances is 0), so the phi-statistics are not defined');

  // The statistics for an assignment of individuals to populations and populations to groups.
  function fit(popCode, pg) {
    const size = new Array(P).fill(0); for (let i = 0; i < N; i++) size[popCode[i]]++;
    const wp = withinSsd(D2, popCode, P, N), sq = sum(size.map(v => v * v));
    if (!three) {
      const n0 = (N - sq / N) / (P - 1), ssd = [total - wp, wp], df = [P - 1, N - P], msd = [ssd[0] / df[0], ssd[1] / df[1]];
      const sw = msd[1], sa = (msd[0] - sw) / n0, st = sa + sw;
      return { ssd, df, msd, sigma2: [sa, sw], total: st, coefficients: { n0 }, phiST: st > 0 ? sa / st : null, phiSC: null, phiCT: null };
    }
    const gCode = new Array(N); for (let i = 0; i < N; i++) gCode[i] = pg[popCode[i]];
    const gSize = new Array(G).fill(0); size.forEach((v, q) => { gSize[pg[q]] += v; });
    const wg = withinSsd(D2, gCode, G, N);
    const inG = sum(size.map((v, q) => v * v / gSize[pg[q]])), sqG = sum(gSize.map(v => v * v));
    const n = (N - inG) / (P - G), n1 = (inG - sq / N) / (G - 1), n2 = (N - sqG / N) / (G - 1);
    const ssd = [total - wg, wg - wp, wp], df = [G - 1, P - G, N - P], msd = ssd.map((v, i) => v / df[i]);
    const sc = msd[2], sb = (msd[1] - sc) / n, sa = (msd[0] - sc - n1 * sb) / n2, st = sa + sb + sc;
    return {
      ssd, df, msd, sigma2: [sa, sb, sc], total: st, coefficients: { n, nPrime: n1, nDoublePrime: n2 },
      phiST: st > 0 ? (sa + sb) / st : null, phiSC: sb + sc > 0 ? sb / (sb + sc) : null, phiCT: st > 0 ? sa / st : null,
    };
  }
  const obs = fit(pop.code, popGroup);
  if (obs.sigma2.some(v => v < 0)) warnings.push('variance_component_below_zero_not_set_to_zero');
  if (obs.phiST === null) warnings.push('total_variance_not_above_zero_phi_not_defined');

  // ---- permutation tests
  const B = options.permutations === undefined ? AMOVA_PERM_DEFAULT : options.permutations;
  if (!Number.isInteger(B) || B < 0 || B > AMOVA_PERM_MAX) bad('amova: permutations must be a whole number from 0 to ' + AMOVA_PERM_MAX);
  const seed = options.seed;
  const reaches = (v, o) => v !== null && v >= o - AMOVA_TIE_TOL * Math.max(Math.abs(o), 1);
  const none = (scheme, why) => ({ p: null, count: null, arrangements: null, exact: false, permutations: 0, seed: null, stream: null, generator: null, scheme, notRun: why });
  let needSeed = false;
  function monteCarlo(key, stream, scheme, draw) {
    if (obs[key] === null) return none(scheme, 'the observed value is not defined');
    if (B === 0) return none(scheme, 'no permutations were asked for');
    if (seed === undefined || seed === null) { needSeed = true; return none(scheme, 'a seed is needed so that the result can be repeated'); }
    const rng = createRng(seed, stream);
    let count = 1;
    for (let b = 0; b < B; b++) { const f = draw(rng); if (reaches(f[key], obs[key])) count++; }
    return { p: count / (B + 1), count, arrangements: B + 1, exact: false, permutations: B, seed, stream, generator: GENERATOR, scheme };
  }
  const sizes = new Array(P).fill(0); pop.code.forEach(q => { sizes[q]++; });
  // the number of ways to put the individuals into populations of these sizes (stops counting past the limit)
  let ways = 1, left = N;
  for (const m of sizes) { for (let i = 1; i <= m && ways <= AMOVA_EXACT_MAX; i++) ways = ways * (left - m + i) / i; left -= m; }
  ways = Math.round(ways);
  const schemeST = 'individuals moved among all populations, every population keeping its size';
  let pST;
  if (obs.phiST === null) pST = none(schemeST, 'the observed value is not defined');
  else if (ways <= AMOVA_EXACT_MAX) {
    const code = new Array(N), room = sizes.slice(), values = [];
    let count = 0;
    (function place(i) {
      if (i === N) { const v = fit(code, popGroup).phiST; values.push(v); if (reaches(v, obs.phiST)) count++; return; }
      for (let q = 0; q < P; q++) if (room[q] > 0) { room[q]--; code[i] = q; place(i + 1); room[q]++; }
    })(0);
    pST = { p: count / values.length, count, arrangements: values.length, exact: true, permutations: 0, seed: null, stream: null, generator: null, scheme: schemeST + '; every arrangement listed', values };
  } else pST = monteCarlo('phiST', 0, schemeST, rng => fit(rng.shuffle(pop.code.slice()), popGroup));
  let pSC = null, pCT = null;
  if (three) {
    const members = Array.from({ length: G }, () => []);
    pop.code.forEach((q, i) => members[popGroup[q]].push(i));
    pSC = monteCarlo('phiSC', 1, 'individuals moved among the populations of their own group', rng => {
      const code = pop.code.slice();
      for (const rows of members) { const moved = rng.shuffle(rows.map(i => pop.code[i])); rows.forEach((i, k) => { code[i] = moved[k]; }); }
      return fit(code, popGroup);
    });
    pCT = monteCarlo('phiCT', 2, 'whole populations moved among the groups, every group keeping its number of populations', rng => fit(pop.code, rng.shuffle(popGroup.slice())));
    let waysCT = 1, leftP = P;
    const perGroup = new Array(G).fill(0); popGroup.forEach(g => { perGroup[g]++; });
    for (const m of perGroup) { for (let i = 1; i <= m; i++) waysCT = waysCT * (leftP - m + i) / i; leftP -= m; }
    if (Math.round(waysCT) < 20) warnings.push('few_ways_to_arrange_populations_in_groups_group_test_cannot_be_small');
  }
  if (needSeed) warnings.push('permutation_test_not_run_seed_needed');

  const sources = three ? ['among groups', 'among populations within groups', 'within populations'] : ['among populations', 'within populations'];
  const table = sources.map((source, i) => ({ source, df: obs.df[i], ssd: obs.ssd[i], msd: obs.msd[i], sigma2: obs.sigma2[i], percent: obs.total > 0 ? 100 * obs.sigma2[i] / obs.total : null }));
  table.push({ source: 'total', df: N - 1, ssd: total, msd: total / (N - 1), sigma2: obs.total, percent: obs.total > 0 ? 100 : null });
  return {
    individuals: N, populations: pop.levels, populationSizes: sizes, groups: three ? grp.levels : null, levels: three ? 3 : 2, input,
    table, ssd: obs.ssd.concat([total]), df: obs.df.concat([N - 1]), msd: obs.msd.concat([total / (N - 1)]),
    sigma2: obs.sigma2, sigma2Total: obs.total, percent: table.slice(0, -1).map(r => r.percent), coefficients: obs.coefficients,
    phiST: obs.phiST, phiSC: obs.phiSC, phiCT: obs.phiCT,
    permutation: { phiST: pST, phiSC: pSC, phiCT: pCT },
    conventions: {
      unit: 'one row is one individual (one haplotype); populations and groups are compared, never rows of the same individual',
      distance: input === 'haplotypes' ? 'squared Euclidean distance between haplotypes (for 0/1 sites, the number of differences)' : 'the distances given, squared (as R pegas and ade4)',
      components: 'from the expected mean squares (Excoffier et al. 1992); a component below 0 is reported as it is, not set to 0 (as pegas and ade4)',
      phi: three ? 'phi_CT = groups / total; phi_SC = populations within groups / (that + within populations); phi_ST = (groups + populations within groups) / total' : 'phi_ST = among populations / total',
      pValue: '(arrangements with a value at least the observed one, the observed included) / (arrangements, the observed included); one-sided',
      exact: 'phi_ST: every arrangement is listed when there are at most ' + AMOVA_EXACT_MAX + ', otherwise ' + 'seeded random permutations; phi_SC and phi_CT always by seeded random permutations (streams 1 and 2 of the same seed)',
      ties: 'a permuted value within ' + AMOVA_TIE_TOL + ' of the observed one counts as reaching it',
    },
    warnings,
  };
}
