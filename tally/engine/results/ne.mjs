// Tally engine, results: effective population size, temporal and linkage disequilibrium methods (catalogue row 19.6, part;
// statistics batch 10, 8 Dec 2026). Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   createNe({ boost }).neTemporal({ sample0, sampleT, generations, census }, { plan, level })
//   createNe({ boost }).neLd({ genotypes }, { pcrit, level })
//
// Genotypes: rows of 0, 1, 2 copies of one allele at biallelic loci (diploid), null for missing.
//
// Temporal method. Waples RS (1989) A generalized approach for estimating effective population size from temporal changes
// in allele frequency. Genetics 121: 379-391. For each locus, x and y the allele frequencies in the two samples, Nei and
// Tajima's Fc = (1 / K) sum over alleles (x - y)^2 / ((x + y) / 2 - x y), which for two alleles is (x - y)^2 / ((x + y) / 2
// - x y); a locus fixed for the same allele in both samples is left out. F = mean Fc over loci (weights K - 1 = 1). S0, St:
// harmonic means over the loci used of the typed individuals in each sample. Sampling plan 2 (the default; individuals
// sampled after reproduction or not removed): Ne = t / (2 [F - 1/(2 S0) - 1/(2 St)]); plan 1 (sampled before reproduction,
// without replacement, census size N given): Ne = t / (2 [F - 1/(2 S0) - 1/(2 St) + 1/N]) (Waples 1989 equations 11 and 12).
// Interval: n' F / chi^2 on n' = number of loci used degrees of freedom (Waples 1989 equation 16), the limits put through the
// same formula. A denominator at or below 0 means no drift is detected beyond sampling: Ne is infinite (null, infinite true).
// Jorde and Ryman's Fs is not offered.
//
// LD method. Waples RS (2006) Conserv Genet 7: 167-184; Waples RS, Do C (2008) LDNe. Mol Ecol Resour 8: 753-756; Waples RS,
// Do C (2010) Evol Appl 3: 244-262 (Pcrit). For each pair of loci the Burrows composite correlation (Weir 1979) over the
// individuals typed at both: r = Delta / sqrt((p(1 - p) + D_A)(q(1 - q) + D_B)), Delta = n/(n - 1) [sum X_A X_B / (2n) - 2 p q],
// D_A = freq(AA) - p^2; which equals n/(n - 1) times the Pearson correlation of the counts. r2 = mean r^2 over pairs; S =
// harmonic mean of the pair sample sizes. E(r2 sample) = 1/S + 3.19/S^2 (S >= 30) or 0.0018 + 0.907/S + 4.44/S^2 (S < 30);
// r2' = r2 - E; Ne = (1/3 + sqrt(1/9 - 2.76 r2')) / (2 r2') (S >= 30) or (0.308 + sqrt(0.308^2 - 2.08 r2')) / (2 r2') (S < 30).
// Loci with minor allele frequency below Pcrit are left out: Pcrit 0.02 when S > 25, else singletons are left out
// (1/(2S) < Pcrit <= 1/S, Waples and Do 2010); options.pcrit (0 to 0.5) states another. Interval: parametric, n' r2 / chi^2 on
// n' = number of pairs degrees of freedom (Waples 2006), limits put through the same formulas; the jackknife over loci the
// catalogue asks for is not built here (row 19.6 partly). r2' at or below 0: Ne infinite (null, infinite true).
//
// Refusals: genotypes_missing, bad_genotypes, bad_genotype, too_few_loci, loci_differ, bad_generations, bad_plan,
// census_needed, bad_census, bad_level, bad_pcrit, too_few_individuals, no_locus_varies, too_few_loci_after_pcrit, too_large.
import { refuse, plain, fin, isList } from './sbkit.mjs';
import { readGenotypes } from './sb10kit.mjs';

const MAX_PAIR_WORK = 3e8;

export function createNe({ boost }) {
  const chiQ = (p, df) => boost.chi2_quantile(p, df);
  function readLevel(id, o) { const level = o.level === undefined ? 0.95 : o.level; return fin(level) && level >= 0.5 && level < 1 ? { level } : refuse(id, 'bad_level'); }

  function neTemporal(input, options = {}) {
    const id = 'ne_temporal', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const lv = readLevel(id, o); if (lv.ok === false) return lv;
    const plan = o.plan === undefined ? 2 : o.plan;
    if (plan !== 1 && plan !== 2) return refuse(id, 'bad_plan');
    const t = q.generations;
    if (!fin(t) || t <= 0 || t > 1e6) return refuse(id, 'bad_generations');
    let N = null;
    if (plan === 1) { N = q.census; if (N === undefined || N === null) return refuse(id, 'census_needed'); if (!fin(N) || N < 2 || N > 1e12) return refuse(id, 'bad_census'); }
    else if (q.census !== undefined && q.census !== null) return refuse(id, 'bad_census', { why: 'census_is_for_plan_1' });
    const a = readGenotypes(id, q.sample0, { minRows: 2 }); if (a.ok === false) return a;
    const b = readGenotypes(id, q.sampleT, { minRows: 2 }); if (b.ok === false) return b;
    if (a.m !== b.m) return refuse(id, 'loci_differ');
    const m = a.m, fc = [], used = [];
    let h0 = 0, ht = 0;
    const freq = G => j => { let s = 0, c = 0; for (const r of G) { const v = r[j]; if (!Number.isNaN(v)) { s += v; c++; } } return { p: c ? s / (2 * c) : NaN, c }; };
    const f0 = freq(a.G), ft = freq(b.G);
    for (let j = 0; j < m; j++) {
      const u = f0(j), w = ft(j);
      if (u.c < 1 || w.c < 1) continue;
      const x = u.p, y = w.p, d = (x + y) / 2 - x * y;
      if (!(d > 0)) continue;
      fc.push((x - y) ** 2 / d); used.push(j + 1); h0 += 1 / u.c; ht += 1 / w.c;
    }
    const L = fc.length;
    if (!L) return refuse(id, 'no_locus_varies');
    let F = 0; for (const v of fc) F += v; F /= L;
    const S0 = L / h0, St = L / ht, corr = 1 / (2 * S0) + 1 / (2 * St) - (plan === 1 ? 1 / N : 0);
    const neOf = f => (f - corr > 0 ? t / (2 * (f - corr)) : null);
    const al = 1 - lv.level, Flo = L * F / chiQ(1 - al / 2, L), Fhi = L * F / chiQ(al / 2, L);
    const ne = neOf(F);
    return {
      method: 'waples_1989_temporal_fc', plan, generations: t, census: N, F, fcPerLocus: fc, lociUsed: used, S0, St, samplingCorrection: corr,
      ne, infinite: ne === null, interval: [neOf(Fhi), neOf(Flo)], intervalInfiniteUpper: neOf(Flo) === null, level: lv.level,
      intervalMethod: 'chi_square_on_loci_used_waples_1989',
    };
  }

  function neLd(input, options = {}) {
    const id = 'ne_ld', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const lv = readLevel(id, o); if (lv.ok === false) return lv;
    if (o.pcrit !== undefined && !(fin(o.pcrit) && o.pcrit >= 0 && o.pcrit < 0.5)) return refuse(id, 'bad_pcrit');
    const g = readGenotypes(id, isList(input) ? input : q.genotypes, { minRows: 2, minCols: 2 }); if (g.ok === false) return g;
    const { G, n, m } = g;
    if (n < 10) return refuse(id, 'too_few_individuals', { min: 10 });
    if (m * (m - 1) / 2 * n > MAX_PAIR_WORK) return refuse(id, 'too_large', { work: m * (m - 1) / 2 * n, max: MAX_PAIR_WORK });
    // per locus: typed count and minor allele frequency; the rule for Pcrit uses the mean typed count
    const typed = new Float64Array(m), maf = new Float64Array(m), copies = new Float64Array(m);
    for (let j = 0; j < m; j++) { let s = 0, c = 0; for (const r of G) { const v = r[j]; if (!Number.isNaN(v)) { s += v; c++; } } typed[j] = c; copies[j] = s; const p = c ? s / (2 * c) : 0; maf[j] = Math.min(p, 1 - p); }
    let Sbar = 0; for (const c of typed) Sbar += c; Sbar /= m;
    let rule, keep;
    if (o.pcrit !== undefined) { rule = 'given'; keep = j => typed[j] > 1 && maf[j] >= o.pcrit && maf[j] > 0; }
    else if (Sbar > 25) { rule = '0.02'; keep = j => typed[j] > 1 && maf[j] >= 0.02; }
    else { rule = 'no_singletons'; keep = j => typed[j] > 1 && Math.min(copies[j], 2 * typed[j] - copies[j]) >= 2; }
    const loci = []; for (let j = 0; j < m; j++) if (keep(j)) loci.push(j);
    if (loci.length < 2) return refuse(id, loci.length ? 'too_few_loci_after_pcrit' : 'no_locus_varies');
    let sumR2 = 0, sumInvS = 0, pairs = 0, skipped = 0;
    for (let ia = 0; ia < loci.length; ia++) for (let ib = ia + 1; ib < loci.length; ib++) {
      const ja = loci[ia], jb = loci[ib];
      let c = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let i = 0; i < n; i++) { const x = G[i][ja], y = G[i][jb]; if (Number.isNaN(x) || Number.isNaN(y)) continue; c++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; }
      if (c < 2) { skipped++; continue; }
      const va = saa / c - (sa / c) ** 2, vb = sbb / c - (sb / c) ** 2;
      if (!(va > 0) || !(vb > 0)) { skipped++; continue; }
      const r = c / (c - 1) * (sab / c - sa * sb / (c * c)) / Math.sqrt(va * vb);
      sumR2 += r * r; sumInvS += 1 / c; pairs++;
    }
    if (!pairs) return refuse(id, 'no_locus_varies');
    const r2 = sumR2 / pairs, S = pairs / sumInvS, big = S >= 30;
    const expected = big ? 1 / S + 3.19 / (S * S) : 0.0018 + 0.907 / S + 4.44 / (S * S);
    const neOf = rr => { const x = rr - expected; if (!(x > 0)) return null;
      const a = big ? 1 / 3 : 0.308, b = big ? 2.76 : 2.08, disc = a * a - b * x; return (a + Math.sqrt(Math.max(disc, 0))) / (2 * x); };
    const al = 1 - lv.level, lo = pairs * r2 / chiQ(1 - al / 2, pairs), hi = pairs * r2 / chiQ(al / 2, pairs);
    const ne = neOf(r2);
    const warnings = [];
    if (skipped) warnings.push('locus_pairs_left_out_no_variation_among_shared_individuals');
    if ((1 / 9 - 2.76 * (r2 - expected) < 0 && big) || (!big && 0.308 ** 2 - 2.08 * (r2 - expected) < 0)) warnings.push('ld_beyond_formula_range_square_root_set_to_zero');
    return {
      method: 'waples_do_2008_ld', r2, expectedSampleR2: expected, r2Drift: r2 - expected, S, pairs, lociUsed: loci.map(j => j + 1), pcrit: o.pcrit ?? null, pcritRule: rule,
      ne, infinite: ne === null, interval: [neOf(hi), neOf(lo)], intervalInfiniteUpper: neOf(lo) === null, level: lv.level,
      intervalMethod: 'parametric_chi_square_on_pairs_waples_2006', jackknife: null, warnings,
    };
  }
  return { neTemporal, neLd };
}
