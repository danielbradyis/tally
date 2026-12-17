// Tally engine, results (qpcr): qPCR amplification efficiency and reference-gene normalisation. Catalogue row 11.7,
// batch D of "finish the partly done statistics" (25 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, written
// from the published formulas named below; tested against R 4.3.3 stats (lm, confint, t.test, oneway.test, p.adjust) in
// test/qpcr.test.mjs (reference file tally/docs/jobs/partly-finish/d/refs-qpcr.json).
//
//   const Q = await load();
//   Q.efficiency({ quantity | log10Quantity, cq }, { level })
//   Q.normalise({ wells, target, references, efficiencies, control })
//
// efficiency: one gene's dilution series, one entry per well. Ordinary least squares of Cq on log10(quantity);
//   amplification factor E = 10^(-1/slope) (2 = every cycle doubles = 100 per cent), percent = 100 (E - 1)
//   (Pfaffl 2001, Nucleic Acids Res 29:e45; Rasmussen 2001 in Rapid Cycle Real-Time PCR, 21-34). The interval for the
//   slope is the t interval on n - 2 degrees of freedom; the interval for E is the slope interval carried through
//   10^(-1/slope), which is increasing in the slope while the slope is negative. Technical wells of one dilution are
//   separate points of the line (the usual practice; they share a dilution step, so the interval is no wider than the
//   pipetting of the series allows: convention `wells`).
//   Warnings (information only, the numbers are still given): fewer than 5 dilution levels or a range under 3 log10
//   (Svec et al. 2015, Biomol Detect Quantif 3:9; Bustin et al. 2009, Clin Chem 55:611, MIQE), efficiency outside 90 to
//   110 per cent and R squared below 0.98 (Taylor et al. 2010, Methods 50:S1).
// normalise: wells is long, one row per well: { sample, group, gene, cq }. sample is the biological replicate (the
//   experimental unit); several wells of one sample and gene are technical wells and are averaged first.
//     per sample and gene   mean Cq of the technical wells (arithmetic mean of Cq = geometric mean of quantities)
//     quantity              RQ = E^(-mean Cq), E the gene's amplification factor
//     normalisation factor  NF = geometric mean of the reference genes' RQ (Vandesompele et al. 2002, Genome Biol
//                           3:research0034)
//     normalised quantity   NRQ = RQ_target / NF (Hellemans et al. 2007, Genome Biol 8:R19, the qbase model)
//     relative              NRQ divided by the geometric mean NRQ of the control group (control group = 1)
//   Comparison on log2 NRQ with biological samples as n: two groups, the engine's Welch t (results.mjs welch); three or
//   more, its Welch one-way test with every group against the control, Holm-adjusted (results.mjs welchAnova). A fold
//   change is 2^(difference of mean log2 NRQ) and its interval is 2^(the interval of the difference).
//   With every efficiency 2 and the control as calibrator this is the 2^-ddCq of Livak and Schmittgen (2001, Methods
//   25:402); with one reference gene and measured efficiencies it is the ratio of Pfaffl (2001).
//   No test on raw Cq is offered (MIQE 2.0: Bustin et al. 2025, Clin Chem 71:634); technical wells are never n.
//   A well with no Cq (null, '', 'Undetermined', 'No Ct', 'NA', '-') is left out and counted; a Cq written as text
//   ('24.1') is read as its number; a sample left with no well of a gene it
//   needs is refused (a quantity below detection has no log).
// Review round 1 (25 Nov 2026, REVIEW-11.7.md): names are trimmed and NFC-normalised before they are compared (a stray
//   space made a new sample, so wells became n); an efficiency outside 1.5 to 3 is refused (95 typed as a per cent gave
//   a fold change of thousands); warnings for technical wells whose SD is above 0.5 cycles, for Cq above 35 and for
//   fewer than 3 biological samples in a group; three or more groups state which intervals are adjusted.
//   Not included (conventions.notIncluded) unless asked for as below: the uncertainty of E is not carried into the fold
//   change; reference-gene stability is not checked here (see ./genorm.mjs). A sample named in two groups is refused
//   unless paired: true is given; it is never analysed as unpaired.
// Job qpcr (26 Nov 2026), three additions that change nothing unless their option is given; checked against hand formulas
//   in Python (NumPy, SciPy) and a Monte Carlo run: tally/docs/jobs/qpcr/make_refs_qpcr634p.py, test/qpcr-634p.test.mjs.
//   1. efficiency() also returns ESe, the standard error of E by the delta method: E ln(10) slopeSe / slope^2.
//   2. normalise({ ..., efficiencySe: { gene: SE of E }, efficiencyDf: { gene: df } }): the uncertainty of each efficiency
//      is carried into the fold change (Hellemans et al. 2007, Genome Biol 8:R19, error propagation of the qbase model:
//      relative SE of a quantity E^dCq from E is dCq SE(E)/E). One efficiency is used for every sample, so its error is
//      shared and does not shrink with more samples: it is added once, to the difference of the group means, never per
//      sample. log2 fold change = sum over genes of c_g dCq_g log2(E_g), c = -1 for the target and 1/f for each of the f
//      reference genes, dCq_g = mean Cq of the group minus mean Cq of the control. Its variance is the biological
//      variance (Welch or paired) plus the sum of (c_g dCq_g SE(E_g) / (E_g ln 2))^2. Degrees of freedom by the
//      Welch-Satterthwaite formula (JCGM 100:2008, GUM, G.4), each efficiency with the df given (n - 2 of its dilution
//      line; taken as infinite when not given). Result: comparison.withEfficiencyUncertainty (each pair, for three or
//      more groups); the plain interval beside it is unchanged. Each sample also gets log2RelativeSe, the Hellemans SE
//      of its own quantity relative to the control mean (efficiency part and technical-well part; the control mean is
//      taken as fixed).
//   3. normalise({ ..., paired: true }): the same biological sample measured in both of two conditions. Technical wells
//      are averaged within sample and condition; the difference of log2 NRQ is taken within each sample; paired t on the
//      differences, n = samples with both conditions (a sample with one condition is left out and named in a warning).
//      Three or more conditions are refused (not built).
// Refusals { ok: false, analysis, reason }; nothing here throws on bad data or returns NaN or Infinity.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { load as loadIndex } from './index.mjs';

const LEVEL = 0.95;
const EFF_CONVENTIONS = Object.freeze({
  fit: 'ordinary least squares of Cq on log10(quantity)',
  E: 'amplification factor 10^(-1/slope); 2 means 100 per cent',
  interval: 't interval for the slope on n - 2 degrees of freedom, carried through 10^(-1/slope)',
  wells: 'every well is one point of the line; technical wells of one dilution are not averaged first',
});
const NORM_CONVENTIONS = Object.freeze({
  unit: 'the biological sample; technical wells are averaged on the Cq scale first and are never n',
  quantity: 'E^(-mean Cq) for each gene',
  normalisationFactor: 'geometric mean of the reference genes\' quantities',
  scale: 'comparisons are made on log2 of the normalised quantity; fold change = 2^(difference of means)',
  relative: 'normalised quantity divided by the geometric mean of the control group',
  undetermined: 'a well with no Cq is left out and counted',
  names: 'sample, group and gene names are compared after trimming spaces and Unicode normalisation (NFC)',
  efficiencyRange: 'an efficiency must be an amplification factor between 1.5 and 3 (2 = 100 per cent); anything else is refused',
  notIncluded: 'the uncertainty of each efficiency is not carried into the fold change or its interval; reference-gene stability is not checked',
});
const EFF_UNCERTAINTY = 'the standard error of each efficiency is carried into the fold change once, as an error shared by all samples (delta method, Hellemans et al. 2007); degrees of freedom by the Welch-Satterthwaite formula, an efficiency with no df given counted as infinite; the plain interval beside it leaves it out';
const PAIRED = 'the same biological sample in both conditions: the difference of log2 normalised quantity is taken within each sample; paired t on the differences; n is the number of samples with both conditions';
const UNDETERMINED = new Set(['', 'undetermined', 'undet', 'na', 'n/a', 'nan', 'no ct', 'no cq', '-']);
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const E_MIN = 1.5, E_MAX = 3, TECH_SD = 0.5, LATE_CQ = 35;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const mean = a => { let s = 0; for (const v of a) s += v; return s / a.length; };
const sd = a => { if (a.length < 2) return null; const m = mean(a); let s = 0; for (const v of a) s += (v - m) * (v - m); return Math.sqrt(s / (a.length - 1)); };
// A name as it is compared: NFC, zero-width characters and soft hyphens removed, runs of white space made one space,
// trimmed. Capitals are kept (a difference the user can see). Two spellings that look the same are one name.
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};

export function createQpcr({ dist, analyses }) {
  const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });

  function efficiency(input, options = {}) {
    const A = 'qpcr_efficiency';
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    if (!Array.isArray(input.cq)) return refuse(A, 'cq_missing');
    const hasQ = Array.isArray(input.quantity), hasL = Array.isArray(input.log10Quantity);
    if (hasQ && hasL) return refuse(A, 'quantity_given_twice');
    if (!hasQ && !hasL) return refuse(A, 'quantity_missing');
    const level = options && options.level !== undefined ? options.level : LEVEL;
    if (!isNum(level) || !(level > 0 && level < 1)) return refuse(A, 'bad_level');
    const raw = hasQ ? input.quantity : input.log10Quantity, y = input.cq, n = y.length;
    if (raw.length !== n) return refuse(A, 'lengths_differ');
    if (!raw.every(isNum) || !y.every(isNum)) return refuse(A, 'values_not_numbers');
    if (hasQ && raw.some(v => !(v > 0))) return refuse(A, 'quantity_not_positive');
    if (n < 3) return refuse(A, 'fewer_than_3_points');
    const x = hasQ ? raw.map(Math.log10) : raw.slice();
    const xb = mean(x), yb = mean(y);
    let sxx = 0, sxy = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - xb, dy = y[i] - yb; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    let lo = Infinity, hi = -Infinity;
    for (const v of x) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const levels = new Set(x).size, range = hi - lo;
    if (!(sxx > 0) || levels < 2) return refuse(A, 'quantity_constant');
    const slope = sxy / sxx;
    if (!(slope < 0) || !(syy > 0)) return refuse(A, 'slope_not_negative', { slope: isNum(slope) ? slope : null });
    const intercept = yb - slope * xb, df = n - 2;
    let sse = 0;
    for (let i = 0; i < n; i++) { const r = y[i] - intercept - slope * x[i]; sse += r * r; }
    const s = Math.sqrt(Math.max(0, sse) / df), slopeSe = s / Math.sqrt(sxx), interceptSe = s * Math.sqrt(1 / n + xb * xb / sxx);
    const tcrit = dist.t_quantile((1 + level) / 2, df);
    if (!isNum(tcrit)) return refuse(A, 'interval_not_computable');
    const slopeCi = [slope - tcrit * slopeSe, slope + tcrit * slopeSe], toE = b => 10 ** (-1 / b);
    const E = toE(slope), r2 = Math.min(1, Math.max(0, 1 - sse / syy));
    if (!isNum(E) || !isNum(r2)) return refuse(A, 'efficiency_not_computable');
    const eHigh = slopeCi[1] < 0 ? toE(slopeCi[1]) : Infinity, okCi = isNum(eHigh);
    const warnings = [];
    if (levels < 5) warnings.push({ code: 'fewer_than_5_dilution_levels', levels });
    if (range < 3) warnings.push({ code: 'range_under_3_log10', range });
    if (E < 1.9 || E > 2.1) warnings.push({ code: 'efficiency_outside_90_110', percent: 100 * (E - 1) });
    if (r2 < 0.98) warnings.push({ code: 'r2_below_0_98', r2 });
    return { ok: true, analysis: A, n, levels, dynamicRangeLog10: range, slope, intercept, slopeSe, interceptSe, slopeCi, level, df, r2, residualSd: s,
      E, ESe: E * Math.LN10 * slopeSe / (slope * slope), ECi: okCi ? [toE(slopeCi[0]), eHigh] : null, ...(okCi ? {} : { ECiReason: 'slope_interval_reaches_zero' }),
      percent: 100 * (E - 1), percentCi: okCi ? [100 * (toE(slopeCi[0]) - 1), 100 * (eHigh - 1)] : null, warnings, conventions: EFF_CONVENTIONS };
  }

  function normalise(input) {
    const A = 'qpcr_normalise';
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    const wells = input.wells;
    if (!Array.isArray(wells) || !wells.length) return refuse(A, 'wells_missing');
    const target = label(input.target);
    if (target === null) return refuse(A, 'target_missing');
    if (!Array.isArray(input.references) || !input.references.length) return refuse(A, 'references_missing');
    const refs = input.references.map(label);
    if (refs.includes(null)) return refuse(A, 'references_missing');
    if (new Set(refs).size !== refs.length) return refuse(A, 'reference_listed_twice');
    if (refs.includes(target)) return refuse(A, 'target_is_a_reference');
    const genes = [target, ...refs], used = new Set(genes), seen = new Set();
    if (input.paired !== undefined && input.paired !== null && typeof input.paired !== 'boolean') return refuse(A, 'bad_paired');
    const paired = input.paired === true;
    const samples = new Map(), groupOrder = [];   // sample -> { group, cq: { gene: [...] } }
    let undetermined = 0, nWells = 0, otherGeneWells = 0, late = 0;
    for (const w of wells) {
      if (!w || typeof w !== 'object') return refuse(A, 'bad_well');
      const sample = label(w.sample), group = label(w.group), gene = label(w.gene);
      if (gene !== null && !used.has(gene)) { otherGeneWells++; continue; }   // a gene this analysis does not use
      if (sample === null) return refuse(A, 'well_without_sample');
      if (group === null) return refuse(A, 'well_without_group');
      if (gene === null) return refuse(A, 'well_without_gene');
      let cq = w.cq;
      if (typeof cq === 'string') { const t = cq.trim(); cq = UNDETERMINED.has(t.toLowerCase()) ? null : NUMERIC.test(t) ? Number(t) : NaN; }
      if (cq === null || cq === undefined) cq = null;
      else if (!isNum(cq)) return refuse(A, 'cq_not_a_number');
      else if (!(cq > 0)) return refuse(A, 'cq_not_positive');
      seen.add(gene);
      // the unit of one row of results: the biological sample, or (paired) the biological sample in one condition
      const unit = paired ? JSON.stringify([sample, group]) : sample;
      if (!samples.has(unit)) { samples.set(unit, { sample, group, cq: new Map(genes.map(g => [g, []])) }); if (!groupOrder.includes(group)) groupOrder.push(group); }
      const srec = samples.get(unit);
      if (srec.group !== group) return refuse(A, 'sample_in_two_groups', { detail: { sample, groups: [srec.group, group] } });
      if (cq === null) undetermined++; else { srec.cq.get(gene).push(cq); nWells++; if (cq > LATE_CQ) late++; }
    }
    for (const g of genes) if (!seen.has(g)) return refuse(A, 'gene_not_in_wells', { detail: { gene: g } });
    const warnings = [];
    let leftOut = [];
    if (paired) {
      if (groupOrder.length !== 2) return refuse(A, groupOrder.length < 2 ? 'paired_needs_two_conditions' : 'paired_with_more_than_two_conditions_not_built', { detail: { conditions: groupOrder.slice() } });
      const count = new Map();
      for (const srec of samples.values()) count.set(srec.sample, (count.get(srec.sample) || 0) + 1);
      for (const [unit, srec] of samples) if (count.get(srec.sample) < 2) { leftOut.push(srec.sample); samples.delete(unit); }
      if (!samples.size) return refuse(A, 'no_sample_in_both_conditions');
    }
    let control = input.control === undefined || input.control === null ? null : label(input.control);
    if (input.control !== undefined && input.control !== null && (control === null || !groupOrder.includes(control))) return refuse(A, 'control_not_a_group');
    if (control === null) {
      if (groupOrder.length > 2) return refuse(A, 'control_missing');
      control = groupOrder[0];
      if (groupOrder.length === 2) warnings.push({ code: 'control_taken_as_first_group', control });
    }
    const E = new Map();
    if (input.efficiencies === undefined || input.efficiencies === null) {
      for (const g of genes) E.set(g, 2);
      warnings.push({ code: 'efficiency_assumed_2' });
    } else {
      if (typeof input.efficiencies !== 'object') return refuse(A, 'bad_efficiency');
      const given = new Map();
      for (const key of Object.keys(input.efficiencies)) {
        const g = label(key);
        if (g === null) continue;
        if (given.has(g)) return refuse(A, 'efficiency_given_twice', { detail: { gene: g } });
        given.set(g, input.efficiencies[key]);
      }
      for (const g of genes) {
        if (!given.has(g)) return refuse(A, 'efficiency_missing_for_gene', { detail: { gene: g } });
        const e = given.get(g);
        if (!isNum(e) || !(e > 1)) return refuse(A, 'bad_efficiency', { detail: { gene: g } });
        // 95 (a per cent) or 1.05 (a fraction added to 1) would give a fold change that is wrong by orders of magnitude
        if (e < E_MIN || e > E_MAX) return refuse(A, 'efficiency_not_an_amplification_factor', { detail: { gene: g, given: e, allowed: [E_MIN, E_MAX] } });
        E.set(g, e);
        if (e < 1.9 || e > 2.1) warnings.push({ code: 'efficiency_outside_90_110', gene: g, E: e });
      }
    }
    // standard error (and degrees of freedom) of each efficiency, when given: carried into the fold change below
    let eSe = null, eDf = null;
    const perGene = (o, bad, ok) => {
      if (typeof o !== 'object' || Array.isArray(o)) return bad;
      const given = new Map();
      for (const key of Object.keys(o)) { const g = label(key); if (g === null) continue; if (given.has(g)) return bad; given.set(g, o[key]); }
      for (const g of genes) if (given.has(g) && !ok(given.get(g))) return bad;
      return given;
    };
    if (input.efficiencySe !== undefined && input.efficiencySe !== null) {
      if (input.efficiencies === undefined || input.efficiencies === null) return refuse(A, 'efficiency_se_without_efficiency');
      eSe = perGene(input.efficiencySe, null, v => isNum(v) && v >= 0);
      if (eSe === null) return refuse(A, 'bad_efficiency_se');
      for (const g of genes) if (!eSe.has(g)) return refuse(A, 'efficiency_se_missing_for_gene', { detail: { gene: g } });
      // an SE as large as the distance from E to 1 is not a standard error of an amplification factor (a per cent typed in)
      for (const g of genes) if (eSe.get(g) >= E.get(g) - 1) return refuse(A, 'efficiency_se_too_large', { detail: { gene: g, given: eSe.get(g) } });
      eDf = new Map();
      if (input.efficiencyDf !== undefined && input.efficiencyDf !== null) {
        eDf = perGene(input.efficiencyDf, null, v => v === Infinity || (isNum(v) && v >= 1));
        if (eDf === null) return refuse(A, 'bad_efficiency_df');
      }
    } else if (input.efficiencyDf !== undefined && input.efficiencyDf !== null) return refuse(A, 'efficiency_df_without_efficiency_se');
    if (refs.length === 1) warnings.push({ code: 'one_reference_gene' });
    if (undetermined) warnings.push({ code: 'undetermined_wells_left_out', count: undetermined });
    if (late) warnings.push({ code: 'cq_above_35', count: late });
    const rows = [], disagree = [], obj = f => Object.fromEntries(genes.map(g => [g, f(g)]));
    for (const srec of samples.values()) {
      const sample = srec.sample;
      for (const g of genes) if (!srec.cq.get(g).length) return refuse(A, 'sample_without_gene', { detail: { sample, gene: g } });
      const m = new Map(genes.map(g => [g, mean(srec.cq.get(g))])), s = new Map(genes.map(g => [g, sd(srec.cq.get(g))]));
      const log2rq = g => -m.get(g) * Math.log2(E.get(g));
      const log2nf = mean(refs.map(log2rq)), log2nrq = log2rq(target) - log2nf;
      for (const g of genes) if (s.get(g) !== null && s.get(g) > TECH_SD) disagree.push({ sample, gene: g, sd: s.get(g) });
      rows.push({ sample, group: srec.group, wells: obj(g => srec.cq.get(g).length), meanCq: obj(g => m.get(g)), sdCq: obj(g => s.get(g)), normalisationFactor: 2 ** log2nf, nrq: 2 ** log2nrq, log2nrq });
    }
    if (disagree.length) warnings.push({ code: 'technical_wells_disagree', threshold: TECH_SD, where: disagree });
    const of = g => rows.filter(r => r.group === g).map(r => r.log2nrq);
    const base = mean(of(control));
    for (const r of rows) r.relative = 2 ** (r.log2nrq - base);
    // weight of each gene's Cq in log2 NRQ, and the mean Cq of a gene in a group
    const weight = g => (g === target ? -1 : 1 / refs.length);
    const groupCq = (grp, g) => mean(rows.filter(r => r.group === grp).map(r => r.meanCq[g]));
    if (eSe) for (const r of rows) {
      // Hellemans et al. 2007: SE of ln(E^dCq) = sqrt((dCq SE(E)/E)^2 + (ln E SE(Cq))^2), summed over the genes with their weights
      let ve = 0, vt = 0, tech = true;
      for (const g of genes) {
        const c = weight(g), d = r.meanCq[g] - groupCq(control, g);
        ve += (c * d * eSe.get(g) / (E.get(g) * Math.LN2)) ** 2;
        if (r.sdCq[g] === null) tech = false; else vt += (c * Math.log2(E.get(g))) ** 2 * r.sdCq[g] ** 2 / r.wells[g];
      }
      r.log2RelativeSe = { efficiency: Math.sqrt(ve), technical: tech ? Math.sqrt(vt) : null, total: tech ? Math.sqrt(ve + vt) : null };
    }
    // the fold change of group grp against the control with the efficiencies' uncertainty added to its biological SE
    const withEfficiency = (grp, estimate, seBio, dfBio, level) => {
      if (!eSe || !isNum(estimate) || !isNum(seBio) || !(seBio > 0) || !isNum(dfBio)) return null;
      const byGene = {};
      let v = 0, denom = seBio ** 4 / dfBio;
      for (const g of genes) {
        const u = Math.abs(weight(g) * (groupCq(grp, g) - groupCq(control, g)) * eSe.get(g) / (E.get(g) * Math.LN2));
        byGene[g] = u; v += u * u;
        const d = eDf.has(g) ? eDf.get(g) : Infinity;
        if (d !== Infinity) denom += u ** 4 / d;
      }
      const se = Math.sqrt(seBio * seBio + v), df = se ** 4 / denom, tcrit = dist.t_quantile((1 + level) / 2, df), t = estimate / se, p = 2 * dist.t_sf(Math.abs(t), df);
      if (![se, df, tcrit, t, p].every(isNum)) return null;
      const log2Ci = [estimate - tcrit * se, estimate + tcrit * se];
      return { log2FoldChange: estimate, se, seBiological: seBio, seEfficiency: Math.sqrt(v), seEfficiencyByGene: byGene, df, level, log2Ci,
        foldChange: 2 ** estimate, foldCi: log2Ci.map(x => 2 ** x), t, p: Math.min(1, p), method: 'delta_method_welch_satterthwaite' };
    };
    if (rows.some(r => ![r.normalisationFactor, r.nrq, r.log2nrq, r.relative].every(isNum) || !(r.normalisationFactor > 0) || !(r.nrq > 0)))
      return refuse(A, 'quantity_out_of_range');
    const ordered = [control, ...groupOrder.filter(g => g !== control)];
    const groups = groupOrder.map(g => { const v = of(g); return { name: g, n: v.length, meanLog2: mean(v), sdLog2: sd(v), geometricMeanRelative: 2 ** (mean(v) - base) }; });
    const byGroup = Object.fromEntries(groupOrder.map(g => [g, of(g).length]));
    let comparison;
    if (paired) {
      if (leftOut.length) warnings.push({ code: 'sample_without_pair_left_out', count: leftOut.length, samples: leftOut });
      const other = ordered[1], at = grp => new Map(rows.filter(r => r.group === grp).map(r => [r.sample, r.log2nrq]));
      const a = at(control), b = at(other), d = [...a.keys()].map(s => b.get(s) - a.get(s)), n = d.length;
      if (n < 2) { comparison = { ok: false, reason: 'fewer_than_2_pairs' }; warnings.push({ code: 'technical_wells_are_not_n' }); }
      else {
        if (n < 3) warnings.push({ code: 'fewer_than_3_biological_samples_in_a_group' });
        const m = mean(d), s = sd(d), se = s / Math.sqrt(n), df = n - 1, tcrit = dist.t_quantile((1 + LEVEL) / 2, df);
        if (!(s > 0) || !isNum(tcrit)) comparison = { ok: false, reason: 'differences_do_not_vary' };
        else {
          const t = m / se, p = Math.min(1, 2 * dist.t_sf(Math.abs(t), df)), log2Ci = [m - tcrit * se, m + tcrit * se];
          if (![t, p, ...log2Ci].every(isNum)) comparison = { ok: false, reason: 'not_computable' };
          else {
            comparison = { ok: true, method: 'paired_t_on_log2_normalised_quantity', of: [other, control], pairs: n, differences: d, sdDifference: s,
              log2FoldChange: m, log2Ci, foldChange: 2 ** m, foldCi: log2Ci.map(x => 2 ** x), level: LEVEL, t, df, se, p };
            const u = withEfficiency(other, m, se, df, LEVEL);
            if (u) comparison.withEfficiencyUncertainty = u;
          }
        }
      }
    } else if (groupOrder.length < 2) comparison = { ok: false, reason: 'one_group' };
    else if (ordered.some(g => of(g).length < 2)) {
      comparison = { ok: false, reason: 'fewer_than_2_biological_samples_in_a_group' };
      warnings.push({ code: 'technical_wells_are_not_n' });
    } else {
      if (ordered.some(g => of(g).length < 3)) warnings.push({ code: 'fewer_than_3_biological_samples_in_a_group' });
      comparison = compare(ordered, of, control, g => rows.filter(r => r.group === g).map(r => r.sample));
      if (eSe && comparison.ok && ordered.length === 2) {
        const u = withEfficiency(ordered[1], comparison.log2FoldChange, comparison.se, comparison.df, comparison.level);
        if (u) comparison.withEfficiencyUncertainty = u;
      } else if (eSe && comparison.ok) {
        const done = [];
        for (const q of comparison.pairs) {
          const tc = dist.t_quantile((1 + q.level) / 2, q.df), u = withEfficiency(q.of[0], q.log2FoldChange, (q.log2Ci[1] - q.log2Ci[0]) / (2 * tc), q.df, q.level);
          if (u) { q.withEfficiencyUncertainty = u; done.push(u); }
        }
        // Holm over the family of comparisons with the control
        const order = done.map((u, i) => i).sort((i, j) => done[i].p - done[j].p);
        let run = 0;
        order.forEach((i, k) => { run = Math.max(run, Math.min(1, (done.length - k) * done[i].p)); done[i].pHolm = run; });
      }
    }
    const conventions = eSe || paired ? { ...NORM_CONVENTIONS, ...(eSe ? { efficiencyUncertainty: EFF_UNCERTAINTY, notIncluded: 'reference-gene stability is not checked here; the uncertainty of each efficiency is carried only into withEfficiencyUncertainty and log2RelativeSe' } : {}),
      ...(paired ? { unit: 'the biological sample, measured in both conditions; technical wells are averaged on the Cq scale within sample and condition first and are never n', paired: PAIRED } : {}) } : NORM_CONVENTIONS;
    const biological = paired ? new Set(rows.map(r => r.sample)).size : rows.length;
    return { ok: true, analysis: A, unit: 'biological_sample', ...(paired ? { design: 'paired' } : {}), target, references: refs, control, efficiencies: Object.fromEntries(E),
      ...(eSe ? { efficiencySe: Object.fromEntries(genes.map(g => [g, eSe.get(g)])), efficiencyDf: Object.fromEntries(genes.map(g => [g, eDf.has(g) && eDf.get(g) !== Infinity ? eDf.get(g) : null])) } : {}),
      n: { samples: biological, wells: paired ? rows.reduce((t, r) => t + genes.reduce((u, g) => u + r.wells[g], 0), 0) : nWells, byGroup, ...(paired ? { pairs: biological } : {}) }, undetermined, otherGeneWells, samples: rows, groups, comparison, warnings, conventions };
  }

  // namesOf(group): the sample of each value, in the order of of(group). Each value is one biological sample (a sample in two
  // groups is refused above), so the samples are given to the test as its units: its answer counts samples and says so (`units`).
  function compare(ordered, of, control, namesOf) {
    let comparison;
    const lists = ordered.map(g => ({ name: g, values: of(g), holders: namesOf(g) }));
    if (ordered.length === 2) {
      const w = analyses.welch(lists, {});
      comparison = !w.ok ? { ok: false, reason: w.reason } : { ok: true, method: 'welch_t_on_log2_normalised_quantity', of: [ordered[1], ordered[0]],
        log2FoldChange: w.effect.estimate, log2Ci: w.effect.ci.slice(), foldChange: 2 ** w.effect.estimate, foldCi: w.effect.ci.map(v => 2 ** v), level: w.effect.level,
        t: w.test.value, df: w.test.df, se: w.test.se, p: w.test.p, pShown: w.test.shown, standardised: w.standardised, checks: w.checks, ...(w.units ? { units: w.units } : {}) };
    } else {
      const w = analyses.welchanova(lists, { control: 0 });
      comparison = !w.ok ? { ok: false, reason: w.reason } : { ok: true, method: 'welch_anova_on_log2_normalised_quantity',
        F: w.test.value, df1: w.test.df[0], df2: w.test.df[1], p: w.test.p, pShown: w.test.shown,
        family: { pAdjustment: 'holm', size: w.effect.family.size, of: 'each_against_control', control,
          intervals: 'log2Ci and foldCi unadjusted; log2CiSimultaneous and foldCiSimultaneous Bonferroni over the family' },
        pairs: w.effect.pairs.filter(q => !q.reason).map(q => ({ of: [ordered[q.of[0]], ordered[q.of[1]]], log2FoldChange: q.estimate, log2Ci: q.ci.slice(), foldChange: 2 ** q.estimate,
          foldCi: q.ci.map(v => 2 ** v), log2CiSimultaneous: q.simultaneousCi.slice(), foldCiSimultaneous: q.simultaneousCi.map(v => 2 ** v), level: w.effect.level, t: q.t, df: q.df, p: q.p, pHolm: q.pHolm })), checks: w.checks, ...(w.units ? { units: w.units } : {}) };
    }
    return comparison;
  }

  return { efficiency, normalise };
}

let cached = null;
export function load() {
  if (!cached) cached = Promise.all([loadDist(), loadIndex()]).then(([dist, analyses]) => createQpcr({ dist, analyses }));
  return cached;
}
