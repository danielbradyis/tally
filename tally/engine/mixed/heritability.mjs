// Heritability and adjusted genotype means (BLUE) for a variety trial, catalogue 3.16.
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published formulas:
//   Entry-mean (classical): H2 = Vg / (Vg + Vge / e + Ve / (e r)); in general every random term that contains the
//     genotype is divided by the number of its levels a genotype is seen in, and the plot variance by the plots per genotype.
//   Cullis, Smith and Coombes 2006 (JABES 11:381): H2 = 1 - (mean prediction error variance of a difference of two
//     genotype BLUPs) / (2 Vg).
//   Piepho and Mohring 2007 (Genetics 177:1881): H2 = Vg / (Vg + (mean variance of a difference of two BLUEs) / 2).
//   Both as set out by Schmidt, Hartung, Bennewitz and Piepho 2019 (Genetics 212:991): the variance components come from
//     the fit with genotype random (REML) and are carried, unchanged, into the fit with genotype fixed that gives the BLUEs.
//   Prediction error variances and BLUE variances: Henderson's mixed model equations (Henderson 1975, Biometrics 31:423).
// Units and offsets: everything is worked out on z = (y - mean of y) / 2^E, with 2^E a power of two near the largest
//   deviation from the mean, and put back at the end (variances x 2^2E, BLUPs and standard errors x 2^E, BLUEs and mu
//   x 2^E plus the mean, -2 log restricted likelihood + 2 (n - 1) E log 2). A yield that is very large, very small or
//   far from zero then loses no digits; heritability does not depend on the unit at all.
// The REML fit itself is mixed.mjs (not rebuilt here). What this file adds is the two sets of mixed model equations at the
// carried components, the BLUEs with their standard errors, and the three heritabilities.
//
//   const h = createHeritability({ la, dist });
//   h.heritability(data, { response: 'y', genotype: 'G', random: ['B'], plot: 'plotId' })
//   data: an object of equal-length columns. random: the other random terms, each a column name, 'A:B' or ['A', 'B']
//   (one level per combination), e.g. ['E', 'G:E', 'E:R'] for genotypes in replicates within environments.
//   plot (optional): the column that identifies the plot, the experimental unit. Rows of one plot are averaged first.
// Bad input gives { error: code }; nothing returns NaN or Infinity.
import { createMixed } from './mixed.mjs';

const CONVENTIONS = Object.freeze({
  varianceComponents: 'REML with genotype random; a variance estimated at 0 stays 0',
  blue: 'genotype fixed, every other term random, variance components carried from the random-genotype fit (not re-estimated)',
  entryMean: 'Vg / (Vg + each genotype-by-something variance / levels per genotype + plot variance / plots per genotype), with the mean number of levels and plots per genotype; entryMeanHarmonic uses harmonic means. Right for balanced trials only: equal replication, every block, environment or replicate holding every genotype equally often, and equal plots per genotype-by-something cell',
  cullis: '1 - mean prediction error variance of a BLUP difference / (2 Vg) (Cullis et al. 2006); not defined when Vg = 0',
  piephoMohring: 'Vg / (Vg + mean variance of a BLUE difference / 2) (Piepho and Mohring 2007)',
  boundary: 'genotype variance 0: entry-mean and Piepho-Mohring heritability are 0, Cullis is not defined, BLUPs are 0',
  remlCriterion: '-2 log restricted likelihood; remlCriterionNoConstant leaves out (n - 1) log(2 pi)',
  unitsOfMeasurement: 'fitted on the yield minus its mean, rescaled; reported in the units of the data. The answer does not depend on the unit or the zero point',
  units: 'the experimental unit is the plot: one row per plot, or rows of the same plot averaged when the plot column is given',
});
const SEP = '\u0001';
const err = (code, extra = {}) => ({ error: code, ...extra });
const isMissing = e => e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e));

// v x 2^e without leaving the range on the way (2^e itself may be out of range when v x 2^e is not)
function timesPow2(v, e) {
  while (e > 1000) { v *= 2 ** 1000; e -= 1000; }
  while (e < -1000) { v *= 2 ** -1000; e += 1000; }
  return v * 2 ** e;
}
const expOf = values => { let big = 0; for (const e of values) big = Math.max(big, Math.abs(e)); return big > 0 ? Math.max(-1074, Math.min(1023, Math.floor(Math.log2(big)))) : 0; };
// z = (value / 2^k0 - m0) / 2^k1, so value = 2^exp (z + shift) with exp = k0 + k1 and shift = m0 / 2^k1. 2^k0 is a
// power of two near the largest absolute value (dividing by it is exact and keeps the sum for the mean in range), m0 the
// mean, 2^k1 a power of two near the largest absolute deviation from it.
function standardise(values) {
  let k0 = expOf(values);
  if (2 ** k0 > Math.max(...values.map(Math.abs))) k0--; // Math.log2 may round up at a power of two
  const w = values.map(e => timesPow2(e, -k0));
  const m0 = w.reduce((s, e) => s + e, 0) / w.length;
  const d = w.map(e => e - m0), k1 = expOf(d);
  return { z: d.map(e => timesPow2(e, -k1)), exp: k0 + k1, shift: timesPow2(m0, -k1) };
}

// Inverse of a symmetric positive definite matrix by Cholesky; null when it is not positive definite.
function spdInverse(A) {
  const n = A.length, L = A.map(r => r.slice());
  for (let j = 0; j < n; j++) {
    let d = L[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 1e-13 * Math.abs(A[j][j])) || !Number.isFinite(d)) return null;
    d = Math.sqrt(d); L[j][j] = d;
    for (let i = j + 1; i < n; i++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / d; }
  }
  // inverse of L (lower), then A^-1 = L^-T L^-1
  const M = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let c = 0; c < n; c++) {
    M[c][c] = 1 / L[c][c];
    for (let i = c + 1; i < n; i++) { let s = 0; for (let k = c; k < i; k++) s -= L[i][k] * M[k][c]; M[i][c] = s / L[i][i]; }
  }
  const inv = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = 0; for (let k = i; k < n; k++) s += M[k][i] * M[k][j]; inv[i][j] = inv[j][i] = s; }
  return inv;
}

// Mean variance of a difference between two of the g effects whose covariance matrix is S[off..off+g).
function meanVarDifference(S, off, g) {
  let tr = 0, all = 0;
  for (let i = 0; i < g; i++) { tr += S[off + i][off + i]; for (let j = 0; j < g; j++) all += S[off + i][off + j]; }
  return 2 * (g * tr - all) / (g * (g - 1));
}

export const MAX_EQUATIONS = 2500; // unknowns in the mixed model equations (genotypes plus levels of the other terms)

export function createHeritability({ la, dist } = {}) {
  if (!la || !dist) throw new Error('createHeritability needs the linear algebra and distributions modules: createHeritability({ la, dist })');
  const mixed = createMixed({ la, dist });

  function heritability(data, spec = {}) {
    const { response, genotype, random = [], plot } = spec || {};
    if (!data || typeof data !== 'object' || typeof response !== 'string' || typeof genotype !== 'string') return err('needs_data_a_response_column_and_a_genotype_column');
    if (!Array.isArray(random)) return err('random_terms_must_be_a_list');
    const terms = [];
    for (const t of random) {
      const parts = Array.isArray(t) ? t.slice() : typeof t === 'string' ? t.split(':') : null;
      if (!parts || parts.length === 0 || !parts.every(p => typeof p === 'string' && p.length > 0)) return err('random_terms_must_be_column_names');
      if (parts.length === 1 && parts[0] === genotype) continue; // genotype is always in the model
      terms.push({ label: parts.join(':'), parts, hasGenotype: parts.includes(genotype) });
    }
    if (new Set(terms.map(t => t.parts.slice().sort().join(SEP))).size < terms.length) return err('a_random_term_is_listed_twice');
    const needed = new Set([response, genotype, ...terms.flatMap(t => t.parts), ...(plot !== undefined ? [plot] : [])]);
    for (const c of needed) if (!Array.isArray(data[c])) return err('column_not_found', { column: String(c) });
    const rows = data[response].length;
    for (const c of needed) if (data[c].length !== rows) return err('columns_must_have_the_same_length', { column: c });
    const key = v => String(v).trim(); // labels are compared as trimmed text: 1, "1" and " 1 " are one level, one plot

    // 1. rows -> plots (the experimental unit)
    let missing = 0;
    const plots = [], byPlot = new Map();
    for (let i = 0; i < rows; i++) {
      const yv = data[response][i];
      const factorCols = [genotype, ...terms.flatMap(t => t.parts), ...(plot !== undefined ? [plot] : [])];
      if (isMissing(yv) || factorCols.some(c => isMissing(data[c][i]))) { missing++; continue; }
      if (typeof yv !== 'number' || !Number.isFinite(yv)) return err('values_must_be_numbers', { column: response });
      const g = key(data[genotype][i]), tl = terms.map(t => t.parts.map(p => key(data[p][i])).join(SEP));
      if (plot === undefined) { plots.push({ g, name: String(data[genotype][i]).trim(), tl, sum: yv, m: 1 }); continue; }
      const pk = key(data[plot][i]), had = byPlot.get(pk);
      if (!had) { const rec = { g, name: String(data[genotype][i]).trim(), tl, sum: yv, m: 1 }; byPlot.set(pk, rec); plots.push(rec); continue; }
      if (had.g !== g || had.tl.some((v, k) => v !== tl[k])) return err('a_plot_has_more_than_one_genotype_or_block', { plot: String(data[plot][i]) });
      had.sum += yv; had.m++;
    }
    const N = plots.length;
    const averaged = plots.some(p => p.m > 1);
    const yRaw = plots.map(p => p.sum / p.m);
    if (!yRaw.every(Number.isFinite)) return err('result_too_large_or_too_small_to_show');

    // 2. levels
    const gIndex = new Map(), gNames = [];
    for (const p of plots) if (!gIndex.has(p.g)) { gIndex.set(p.g, gNames.length); gNames.push(p.name); }
    const G = gNames.length;
    if (G < 2) return err('needs_at_least_two_genotypes', { genotypes: G });
    const gOf = plots.map(p => gIndex.get(p.g)), nPer = new Array(G).fill(0);
    for (const i of gOf) nPer[i]++;
    if (N <= G) return err('no_genotype_has_more_than_one_plot_noise_cannot_be_separated', { plots: N, genotypes: G });
    const tIdx = terms.map((t, k) => { const m = new Map(); const idx = plots.map(p => { if (!m.has(p.tl[k])) m.set(p.tl[k], m.size); return m.get(p.tl[k]); }); return { idx, q: m.size }; });
    for (let k = 0; k < terms.length; k++) {
      if (tIdx[k].q < 2) return err('random_term_has_one_level', { term: terms[k].label });
      if (tIdx[k].q >= N) return err('random_term_has_a_level_for_every_plot', { term: terms[k].label });
    }
    const unknowns = 1 + G + tIdx.reduce((s, t) => s + t.q, 0);
    if (unknowns > MAX_EQUATIONS) return err('trial_too_large', { unknowns, limit: MAX_EQUATIONS });
    if (yRaw.every(v => v === yRaw[0])) return err('all_values_equal_no_variation');
    // from here on the yield is centred and rescaled (see the head of the file); put back in step 6
    const std = standardise(yRaw), y = std.z, E = std.exp;
    // rows that share a genotype and every other term's level, when no plot column says they are different plots
    let duplicates = false;
    if (plot === undefined) { const seen = new Set(); for (const p of plots) { const k = p.g + SEP + SEP + p.tl.join(SEP + SEP); if (seen.has(k)) { duplicates = true; break; } seen.add(k); } }

    // 3. REML with genotype random (existing mixed model engine)
    const cols = { y, g: gOf.map(i => 'g' + i) };
    terms.forEach((t, k) => { cols['t' + k] = tIdx[k].idx.map(i => 'l' + i); });
    let fit;
    try {
      fit = mixed.fit({ response: 'y', terms: [], intercept: true, random: [{ group: 'g' }, ...terms.map((t, k) => ({ group: 't' + k }))], method: 'REML' }, cols);
    } catch (e) { return err('model_could_not_be_fitted', { reason: String(e && e.message || e) }); }
    if (!fit || !fit.ok) return err('model_could_not_be_fitted', { reason: fit && fit.reason ? String(fit.reason) : 'unknown' });
    const Vg = fit.varcomp[0].cov[0][0], Vt = terms.map((t, k) => fit.varcomp[k + 1].cov[0][0]), Ve = fit.sigma2;
    if (![Vg, Ve, ...Vt].every(v => Number.isFinite(v) && v >= 0)) return err('model_could_not_be_fitted', { reason: 'variance components not finite' });
    if (!(Ve > 0)) return err('no_plot_to_plot_variation_left_after_the_model');
    const mu = fit.coefficients[0];

    // 4. mixed model equations: unknowns in blocks; a block with variance v gets Ve / v on its diagonal (fixed: nothing)
    const solve = blocks => {
      const off = []; let n = 0;
      for (const b of blocks) { off.push(n); n += b.q; }
      const C = Array.from({ length: n }, () => new Array(n).fill(0)), rhs = new Array(n).fill(0);
      for (let i = 0; i < N; i++) {
        const at = blocks.map((b, k) => off[k] + (b.idx ? b.idx[i] : 0));
        for (const a of at) { rhs[a] += y[i]; for (const c of at) C[a][c] += 1; }
      }
      blocks.forEach((b, k) => { if (b.variance !== null) for (let j = 0; j < b.q; j++) C[off[k] + j][off[k] + j] += Ve / b.variance; });
      const inv = spdInverse(C);
      if (!inv) return null;
      const sol = inv.map(r => { let s = 0; for (let j = 0; j < n; j++) s += r[j] * rhs[j]; return s; });
      return { inv, sol, off };
    };
    const live = terms.map((t, k) => ({ idx: tIdx[k].idx, q: tIdx[k].q, variance: Vt[k] })).filter(b => b.variance > 0);

    // genotype random: BLUPs and their prediction error variances
    let blup = new Array(G).fill(0), pev = new Array(G).fill(0), meanPevDiff = 0;
    if (Vg > 0) {
      const s = solve([{ idx: null, q: 1, variance: null }, { idx: gOf, q: G, variance: Vg }, ...live]);
      if (!s) return err('model_could_not_be_solved');
      const o = s.off[1];
      blup = gNames.map((_, i) => s.sol[o + i]);
      pev = gNames.map((_, i) => Ve * s.inv[o + i][o + i]);
      meanPevDiff = Ve * meanVarDifference(s.inv, o, G);
    }
    // genotype fixed, carried components: BLUEs and their variances
    const f = solve([{ idx: gOf, q: G, variance: null }, ...live]);
    if (!f) return err('model_could_not_be_solved');
    const blue = gNames.map((_, i) => f.sol[i]), blueSe = gNames.map((_, i) => Math.sqrt(Ve * f.inv[i][i]));
    const meanVarBlueDiff = Ve * meanVarDifference(f.inv, 0, G);

    // 5. heritabilities
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length, harmonic = a => a.length / a.reduce((s, v) => s + 1 / v, 0);
    const perGenotype = terms.map((t, k) => { if (!t.hasGenotype) return null; const sets = gNames.map(() => new Set()); for (let i = 0; i < N; i++) sets[gOf[i]].add(tIdx[k].idx[i]); return sets.map(s => s.size); });
    const entry = avg => { let v = Ve / avg(nPer); terms.forEach((t, k) => { if (t.hasGenotype) v += Vt[k] / avg(perGenotype[k]); }); return Vg / (Vg + v); };
    const equalReplication = nPer.every(v => v === nPer[0]) && perGenotype.every(a => a === null || a.every(v => v === a[0]));
    // Equal replication is not enough (an incomplete-block trial has it). The entry-mean formula also needs every
    // level of a term without the genotype (block, environment, replicate) to hold every genotype equally often, and
    // every level of a term with the genotype (genotype by environment) to hold the same number of plots.
    const evenlySpread = terms.every((t, k) => {
      const q = tIdx[k].q, idx = tIdx[k].idx;
      if (t.hasGenotype) { const size = new Array(q).fill(0); for (let i = 0; i < N; i++) size[idx[i]]++; return size.every(v => v === size[0]); }
      const count = Array.from({ length: q }, () => new Array(G).fill(0));
      for (let i = 0; i < N; i++) count[idx[i]][gOf[i]]++;
      return count.every(row => row.every(v => v === row[0]));
    });
    const balanced = equalReplication && evenlySpread;
    const warnings = [];
    if (missing > 0) warnings.push('rows_with_missing_values_left_out');
    if (plot === undefined) warnings.push('assumes_each_row_is_one_plot');
    if (duplicates) warnings.push('rows_share_genotype_and_block_treated_as_separate_plots');
    if (averaged) warnings.push('rows_of_the_same_plot_averaged');
    if (Vg === 0) warnings.push('no_genotype_variance_found_heritability_is_zero');
    if (Vt.some(v => v === 0)) warnings.push('a_variance_was_estimated_as_zero');
    if (!equalReplication) warnings.push('unequal_replication_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring');
    if (!evenlySpread) warnings.push('genotypes_not_spread_evenly_over_blocks_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring');
    if (nPer.some(v => v === 1)) warnings.push('a_genotype_has_one_plot');
    const cullis = Vg > 0 ? 1 - meanPevDiff / (2 * Vg) : null;
    const pm = Vg > 0 ? Vg / (Vg + meanVarBlueDiff / 2) : 0;
    if (cullis !== null && cullis < 0) warnings.push('cullis_heritability_below_zero');
    const constant = (N - 1) * Math.log(2 * Math.PI);

    // 6. back into the units of the data; a number that cannot be written (too large, or too small to tell from 0) is refused by name
    let unshowable = false;
    const shown = (value, e) => { const out = timesPow2(value, e); if (!Number.isFinite(out) || (out === 0 && value !== 0)) unshowable = true; return out; };
    const sd = v => shown(v, E), variance = v => shown(v, 2 * E), level = v => shown(v + std.shift, E);
    const out = {
      varianceComponents: { genotype: variance(Vg), terms: terms.map((t, k) => ({ term: t.label, variance: variance(Vt[k]), levels: tIdx[k].q })), residual: variance(Ve) },
      remlCriterion: fit.criterion + 2 * (N - 1) * E * Math.LN2, mu: level(mu),
      blue: blue.map(level), blueSe: blueSe.map(sd), meanVarBlueDifference: variance(meanVarBlueDiff),
      blup: blup.map(sd), pev: pev.map(variance), meanPevDifference: variance(meanPevDiff),
    };
    if (unshowable) return err('result_too_large_or_too_small_to_show');
    return {
      method: 'heritability_and_blue', n: N, units: N, rows, missing, genotypes: gNames, nPerGenotype: nPer, balanced,
      varianceComponents: out.varianceComponents,
      remlCriterion: out.remlCriterion, remlCriterionNoConstant: out.remlCriterion - constant, mu: out.mu,
      blue: out.blue, blueSe: out.blueSe, meanVarBlueDifference: out.meanVarBlueDifference,
      blup: out.blup, pev: out.pev, meanPevDifference: out.meanPevDifference,
      heritability: {
        entryMean: Vg > 0 ? entry(mean) : 0, entryMeanHarmonic: Vg > 0 ? entry(harmonic) : 0,
        cullis, piephoMohring: pm,
        toReport: balanced ? 'entryMean' : 'cullis_or_piephoMohring',
      },
      warnings, conventions: CONVENTIONS,
    };
  }
  return { heritability };
}
