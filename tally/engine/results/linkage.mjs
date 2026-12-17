// Tally engine, results: linkage disequilibrium between two biallelic loci (catalogue row 19.5) and LD pruning by an
// r2 window (row 19.15). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published formulas only:
//   Lewontin RC (1964) Genetics 49:49-67: D = p11 - p1 q1... written here D = f11 - pA pB; D' = D / Dmax with
//     Dmax = min(pA (1 - pB), (1 - pA) pB) when D > 0 and min(pA pB, (1 - pA)(1 - pB)) when D < 0 (D' keeps the sign of D).
//   Hill WG, Robertson A (1968) Theor Appl Genet 38:226-231: r = D / sqrt(pA (1 - pA) pB (1 - pB)); X2 = 2N r2 on 1 df
//     (2N haplotypes), as R genetics::LD.
//   VanLiere JM, Rosenberg NA (2008) Theor Popul Biol 74:130-137: r2max, the largest r2 the two allele frequencies allow
//     (here from the largest |D| the margins allow, on either sign); r2 / r2max is given beside it.
//   Excoffier L, Slatkin M (1995) Mol Biol Evol 12:921-927: haplotype frequencies of phase-unknown genotypes by EM. Only
//     the double heterozygote is ambiguous; it is split between the coupling (11/00) and repulsion (10/01) pairs in
//     proportion f11 f00 : f10 f01. Three starts (share 0.5, 0.001, 0.999); the one with the highest likelihood is kept.
//   Purcell S et al. (2007) Am J Hum Genet 81:559-575 (PLINK --indep-pairwise): r2 is the squared Pearson correlation of
//     the allele counts (genotypic, no phasing), over the individuals typed at both SNPs. In each window of `window` SNPs,
//     moved on by `step`, every pair still kept with r2 > `r2` loses its later SNP (the rule of scikit-allel's
//     locate_unlinked; PLINK 1.9 may choose the other SNP of a pair). A SNP pair with no variation among the shared
//     individuals has no r2 and prunes nothing.
// Reference: test/refs-sb2-popgen.json (maximum likelihood by direct search in SciPy; scikit-allel 1.3.13 locate_unlinked).
//   createLinkage({ dist }).linkageDisequilibrium(input)
//     input { locus1, locus2 }: allele counts 0, 1, 2 for each individual (null, undefined, NaN or '' missing; an individual
//       missing at either locus is left out), or { haplotypes }: phased [allele at locus 1, allele at locus 2], each 0 or 1.
//     "Allele 1" at each locus is the allele counted.
//   createLinkage({ dist }).ldPruning(input, { window = 50, step = 5, r2 = 0.2 })
//     input { genotypes }: one row per individual, one column per SNP, allele counts 0, 1, 2 or missing; or the table itself.
//     -> kept and removed SNP indexes (0-based, in order).
// Refusals { ok: false, analysis, reason }: linkage_disequilibrium: genotypes_missing, lengths_differ, bad_genotype,
//   bad_haplotype, too_few_individuals (fewer than 2 typed at both), locus_not_variable. ld_pruning: genotypes_missing,
//   rows_differ, bad_genotype, bad_window (whole, 2 or more), bad_step (whole, 1 or more), bad_r2 (0 to 1).
import { refuse, plain, isList } from './sbkit.mjs';

const LD = 'linkage_disequilibrium', PR = 'ld_pruning';
const missing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const okCount = v => v === 0 || v === 1 || v === 2;

// EM for the four haplotype frequencies from the 3 x 3 table of genotype counts n[g1][g2] (g = copies of allele 1)
function em(n) {
  const N = n.flat().reduce((a, b) => a + b, 0), H = 2 * N;
  // haplotype counts from the unambiguous genotypes: [h11, h10, h01, h00]
  const base = [0, 0, 0, 0];
  const add = (g1, g2, c) => {
    if (g1 === 1 && g2 === 1) return;
    // allele at locus 1 in each of the two haplotypes, likewise locus 2: unique when at most one locus is heterozygous
    const a = g1 === 2 ? [1, 1] : g1 === 0 ? [0, 0] : [1, 0], b = g2 === 2 ? [1, 1] : g2 === 0 ? [0, 0] : [1, 0];
    for (let k = 0; k < 2; k++) base[(1 - a[k]) * 2 + (1 - b[k])] += c;
  };
  for (let g1 = 0; g1 < 3; g1++) for (let g2 = 0; g2 < 3; g2++) add(g1, g2, n[g1][g2]);
  const dh = n[1][1];
  const loglik = f => {
    let L = 0;
    const hap = g => (g === 2 ? [0, 0] : g === 0 ? [1, 1] : [0, 1]);   // index offsets: 0 = allele 1, 1 = allele 0
    for (let g1 = 0; g1 < 3; g1++) for (let g2 = 0; g2 < 3; g2++) {
      const c = n[g1][g2];
      if (!c) continue;
      let pr;
      if (g1 === 1 && g2 === 1) pr = 2 * (f[0] * f[3] + f[1] * f[2]);
      else { const a = hap(g1), b = hap(g2), h1 = a[0] * 2 + b[0], h2 = a[1] * 2 + b[1]; pr = f[h1] * f[h2] * (h1 === h2 ? 1 : 2); }
      L += c * Math.log(pr);
    }
    return L;
  };
  let best = null;
  for (const s0 of [0.5, 0.001, 0.999]) {
    let share = s0, f = null, it = 0;
    for (; it < 100000; it++) {
      const g = [(base[0] + dh * share) / H, (base[1] + dh * (1 - share)) / H, (base[2] + dh * (1 - share)) / H, (base[3] + dh * share) / H];
      const done = f && Math.max(...g.map((v, i) => Math.abs(v - f[i]))) < 1e-15;
      f = g;
      if (done || !dh) break;
      const cu = f[0] * f[3], re = f[1] * f[2];
      share = cu + re > 0 ? cu / (cu + re) : 0.5;
    }
    const L = loglik(f);
    if (!best || L > best.L + 1e-12) best = { f, L, iterations: it + 1 };
  }
  return { ...best, N, doubleHeterozygotes: dh };
}

function measures(f, H, dist) {
  const pA = f[0] + f[1], pB = f[0] + f[2], qA = 1 - pA, qB = 1 - pB;
  const D = f[0] - pA * pB, den = pA * qA * pB * qB;
  const dPos = Math.min(pA * qB, qA * pB), dNeg = Math.min(pA * pB, qA * qB);
  const Dmax = D >= 0 ? dPos : dNeg;
  const r = D / Math.sqrt(den), r2 = r * r;
  const r2max = Math.max(dPos * dPos, dNeg * dNeg) / den;
  const x2 = H * r2;
  return { alleleFrequency1: pA, alleleFrequency2: pB, D, Dmax, Dprime: Dmax > 0 ? D / Dmax : 0, r, r2, r2max, r2OverR2max: r2 / r2max,
    chiSquare: { statistic: x2, df: 1, p: dist.chi2Sf(x2, 1) } };
}

export function createLinkage({ dist }) {
  function linkageDisequilibrium(input) {
    if (!plain(input)) return refuse(LD, 'genotypes_missing');
    if (input.haplotypes !== undefined) {
      const h = input.haplotypes;
      if (!isList(h) || !h.length) return refuse(LD, 'genotypes_missing');
      const c = [0, 0, 0, 0];
      for (const x of h) {
        if (!isList(x) || x.length !== 2 || !x.every(v => v === 0 || v === 1)) return refuse(LD, 'bad_haplotype');
        c[(1 - x[0]) * 2 + (1 - x[1])]++;
      }
      const H = h.length;
      if (H < 2) return refuse(LD, 'too_few_individuals');
      const f = c.map(v => v / H);
      if ([f[0] + f[1], f[0] + f[2]].some(p => p <= 0 || p >= 1)) return refuse(LD, 'locus_not_variable');
      return { ok: true, analysis: LD, phase: 'known', haplotypes: H, haplotypeFrequencies: { h11: f[0], h10: f[1], h01: f[2], h00: f[3] }, ...measures(f, H, dist) };
    }
    const a = input.locus1, b = input.locus2;
    if (!isList(a) || !isList(b) || !a.length) return refuse(LD, 'genotypes_missing');
    if (a.length !== b.length) return refuse(LD, 'lengths_differ');
    const n = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    let left = 0;
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i];
      if ((!missing(x) && !okCount(x)) || (!missing(y) && !okCount(y))) return refuse(LD, 'bad_genotype');
      if (missing(x) || missing(y)) { left++; continue; }
      n[x][y]++;
    }
    const e = em(n);
    if (e.N < 2) return refuse(LD, 'too_few_individuals');
    const pA = (2 * (n[2][0] + n[2][1] + n[2][2]) + n[1][0] + n[1][1] + n[1][2]) / (2 * e.N);
    const pB = (2 * (n[0][2] + n[1][2] + n[2][2]) + n[0][1] + n[1][1] + n[2][1]) / (2 * e.N);
    if ([pA, pB].some(p => p <= 0 || p >= 1)) return refuse(LD, 'locus_not_variable');
    const f = e.f;
    return { ok: true, analysis: LD, phase: 'unknown', method: 'EM (Excoffier and Slatkin 1995)', individuals: e.N, leftOutMissing: left,
      doubleHeterozygotes: e.doubleHeterozygotes, iterations: e.iterations, logLikelihood: e.L,
      haplotypeFrequencies: { h11: f[0], h10: f[1], h01: f[2], h00: f[3] }, ...measures(f, 2 * e.N, dist) };
  }

  function ldPruning(input, opt = {}) {
    const G = plain(input) ? input.genotypes : input;
    if (!isList(G) || !G.length || !isList(G[0]) || !G[0].length) return refuse(PR, 'genotypes_missing');
    const L = G[0].length;
    if (!G.every(r => isList(r) && r.length === L)) return refuse(PR, 'rows_differ');
    for (const r of G) for (const v of r) if (!missing(v) && !okCount(v)) return refuse(PR, 'bad_genotype');
    const window = opt.window === undefined ? 50 : opt.window, step = opt.step === undefined ? 5 : opt.step, thr = opt.r2 === undefined ? 0.2 : opt.r2;
    if (!Number.isInteger(window) || window < 2) return refuse(PR, 'bad_window');
    if (!Number.isInteger(step) || step < 1) return refuse(PR, 'bad_step');
    if (typeof thr !== 'number' || !(thr >= 0 && thr <= 1)) return refuse(PR, 'bad_r2');
    // work bound: windows x pairs in a window x individuals (each pair test reads every individual); about 2e8 is a few seconds
    const w = Math.min(window, L);
    if (Math.ceil(L / step) * (w * (w - 1) / 2) * G.length > 2e8) return refuse(PR, 'too_large');
    const col = j => G.map(r => (missing(r[j]) ? null : r[j]));
    const cols = Array.from({ length: L }, (_, j) => col(j));
    const r2 = (i, j) => {
      const x = cols[i], y = cols[j];
      let n = 0, sx = 0, sy = 0;
      for (let k = 0; k < x.length; k++) if (x[k] !== null && y[k] !== null) { n++; sx += x[k]; sy += y[k]; }
      if (n < 2) return null;
      const mx = sx / n, my = sy / n;
      let cxy = 0, cxx = 0, cyy = 0;
      for (let k = 0; k < x.length; k++) if (x[k] !== null && y[k] !== null) { const dx = x[k] - mx, dy = y[k] - my; cxy += dx * dy; cxx += dx * dx; cyy += dy * dy; }
      return cxx > 0 && cyy > 0 ? (cxy * cxy) / (cxx * cyy) : null;
    };
    const keep = new Array(L).fill(true);
    let pairs = 0;
    for (let start = 0; start < L; start += step) {
      const stop = Math.min(start + window, L);
      for (let i = start; i < stop; i++) {
        if (!keep[i]) continue;
        for (let j = i + 1; j < stop; j++) {
          if (!keep[j]) continue;
          const v = r2(i, j); pairs++;
          if (v !== null && v > thr) keep[j] = false;
        }
      }
      if (stop === L) break;
    }
    const kept = [], removed = [];
    keep.forEach((k, j) => (k ? kept : removed).push(j));
    return { ok: true, analysis: PR, snps: L, individuals: G.length, window, step, r2: thr, kept, removed, pairsTested: pairs,
      rule: 'r2 of allele counts over individuals typed at both SNPs; the later SNP of a pair above the threshold is removed' };
  }
  return { linkageDisequilibrium, ldPruning };
}
