// Tally engine, results (samplesize-means): the number needed for the means, linear and nested designs the Plan can describe.
// MIT, Copyright (c) 2026 Daniel Brady. Job plan-novice L3a (10 Dec 2026). Wiring only: every number comes from ../power/power.mjs
// (anovaN, eachControlN, factorialN, interactionN, regressionN, partialCorN, tN, varianceRatioN, designEffect, designEffect3,
// mdesCluster) or ../power/meansextra.mjs (repeated measures, crossover, Dunnett); each is checked against an independent tool in
// test/samplesize-means.test.mjs. The dispatch from samplesize.mjs is L2's.
//
//   const S = createSizer(P, Q);  S.size(plan)      P from createPower, Q from createPlanning (or null)
//   plan: { design, alpha (0.05), power (0.8), k, multiplicity, comparisons, unit ('subjects' | 'holders'), m, icc, cv, ... }
// Numbers are before any loss allowance. Result (contract: docs/jobs/plan-novice-2026-12-10/CONTRACTS.md):
//   { ok: true, analysis: 'samplesize', design, k, perGroup, total, unit, method, assumes: [ids], convention, notes: [ids],
//     multiplicity, conventions: [...] } or { ok: false, analysis: 'samplesize', reason }.
// Where a field is missing a planning value of the "Not sure" rule is used and written in `convention` (the first) and
// `conventions` (all): { what, value, ref }. Holders: when the treatment goes to whole holders (unit 'holders', or design
// 'nested' or 'three_level'), the effect on the individual scale is divided by sqrt(DE / m) (Donner and Klar 2000), the n counts
// holders, and subjectsPerGroup and totalSubjects are given.
//
//   design             plan fields (all effects on the raw scale with sd, or standardised)
//   anova              k, f | means + sd | difference + sd | d   (difference = the smallest range between two group means;
//                      the least-favourable pattern, two means apart and the rest between: f = difference / (sd sqrt(2 k)))
//   many_vs_control    k (the control included), d | difference + sd. multiplicity 'dunnett' (default), 'each', 'bonferroni', 'holm', 'none'
//   factorial          levels [a, b, ...], term ([0] main effect of the first factor), terms (every term needed: the largest n), f | difference + sd
//   interaction        2 x 2 (levels [2, 2]): difference (of differences) + sd; or levels with f
//   repeated           times, groups (1), r (correlation between measurements of a subject), effect 'time' | 'interaction' | 'between',
//                      f | difference + sd
//   crossover          treatments (2), difference, sdWithin | sdDiff (SD of a subject's difference between two treatments) | sd + r
//   nested             k (2), m (subjects per holder), icc, cv (holder size variation), f | d | difference + sd
//   three_level        k (2), unitsPerSubcluster, subclustersPerCluster, iccSameSubcluster, iccSameCluster, f | d | difference + sd; clusters are the unit
//   regression         p (predictors), u (tested, = p), f2 | r2 | slope + sdX + sd (residual SD, one predictor)
//   partial_cor        r (partial correlation), q (the other variables adjusted for)
//   log_ratio          k (2), ratio (of geometric means), cv | sdLog, allocation (n2 / n1)
//   variance           varianceRatio | sdRatio, allocation (n2 / n1)
// multiplicity: 'omnibus' (default, one F test), 'bonferroni', 'holm', 'tukey', 'sidak' (every pair; sized at alpha divided by the
// pairs, the first step of Holm, and an upper bound for the others: note id 'sized_at_bonferroni'), 'none'. `comparisons` overrides the pairs.
import { createMeansExtra } from '../power/meansextra.mjs';

export const DESIGNS = ['anova', 'many_vs_control', 'factorial', 'interaction', 'repeated', 'crossover', 'nested', 'three_level', 'regression', 'partial_cor', 'log_ratio', 'variance'];

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pos = (v) => num(v) && v > 0;
const prob = (v) => num(v) && v > 0 && v < 1;
const intIn = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const COHEN = 'Cohen 1988';
export const CONVENTIONS = {
  f: { what: 'f', value: 0.25, ref: COHEN },
  d: { what: 'd', value: 0.5, ref: COHEN },
  f2: { what: 'f2', value: 0.15, ref: COHEN },
  r: { what: 'r', value: 0.3, ref: COHEN },
  interaction: { what: 'interaction_difference_of_differences_sd', value: 0.5, ref: 'Lenth 2001; four times the n of a main effect' },
  icc: { what: 'icc', value: 0.2, ref: 'Donner and Klar 2000; a convention, not your field\'s evidence' },
  cv: { what: 'holder_size_cv', value: 0.4, ref: 'Eldridge, Ashby and Kerry 2006' },
  rho: { what: 'paired_r', value: 0.5, ref: 'a convention, not your field\'s evidence' },
  icc3a: { what: 'icc_same_subcluster', value: 0.2, ref: 'Teerenstra et al. 2008; a convention' },
  icc3b: { what: 'icc_same_cluster', value: 0.1, ref: 'Teerenstra et al. 2008; a convention (half the subcluster value)' },
  varRatio: { what: 'variance_ratio', value: 2, ref: 'a convention, not your field\'s evidence' },
};

export function createSizer(P, Q) {
  const X = createMeansExtra(P);

  function size(plan) {
    const refuse = (reason) => ({ ok: false, analysis: 'samplesize', reason });
    const q = plan && typeof plan === 'object' && !Array.isArray(plan) ? plan : null;
    if (!q) return refuse('plan_not_an_object');
    if (!DESIGNS.includes(q.design)) return refuse('design_not_sized');
    const alpha = q.alpha === undefined ? 0.05 : q.alpha, power = q.power === undefined ? 0.8 : q.power;
    if (!prob(alpha)) return refuse('alpha');
    if (!prob(power) || power <= alpha) return refuse('power');

    const conventions = [], notes = [];
    const use = (c) => { conventions.push(c); return c.value; };
    const mult = q.multiplicity === undefined ? (q.design === 'many_vs_control' ? 'dunnett' : 'omnibus') : q.multiplicity;
    const done = (r) => ({ ok: true, analysis: 'samplesize', design: q.design, ...r, assumes: [...new Set(r.assumes)],
      convention: conventions.length ? conventions[0] : null, conventions, notes, multiplicity: r.multiplicity === undefined ? mult : r.multiplicity });
    const fail = (r) => refuse(r || 'not_computed');

    // ---- holders: the effect on the individual scale is divided by g = sqrt(DE / m) ----
    function holderScale() {
      const nestedDesign = q.design === 'nested', three = q.design === 'three_level';
      if (!nestedDesign && !three && q.unit !== 'holders') return { g: 1, holders: false };
      if (three) {
        const n1 = q.unitsPerSubcluster, n2 = q.subclustersPerCluster;
        if (!intIn(n1, 1, 100000) || !intIn(n2, 1, 100000)) return { why: 'cluster_sizes' };
        const r1 = q.iccSameSubcluster === undefined ? use(CONVENTIONS.icc3a) : q.iccSameSubcluster;
        const r2 = q.iccSameCluster === undefined ? use(CONVENTIONS.icc3b) : q.iccSameCluster;
        const de = P.designEffect3({ unitsPerSubcluster: n1, subclustersPerCluster: n2, iccSameSubcluster: r1, iccSameClusterOnly: r2 });
        if (!num(de.deff)) return { why: 'icc' };
        const m = n1 * n2;
        return { g: Math.sqrt(de.deff / m), holders: true, m, deff: de.deff, assumes: ['independent_clusters', 'design_effect_three_levels', 'holder_means'] };
      }
      const m = q.m;
      if (!intIn(m, 1, 100000)) return { why: 'm' };
      const icc = q.icc === undefined ? use(CONVENTIONS.icc) : q.icc;
      if (!(num(icc) && icc >= 0 && icc < 1)) return { why: 'icc' };
      let cv = q.cv;
      if (cv === undefined && q.sizesVary === true) cv = use(CONVENTIONS.cv);
      if (cv !== undefined && !(num(cv) && cv >= 0 && cv <= 5)) return { why: 'cv' };
      const deff = m === 1 ? 1 : 1 + ((cv === undefined ? 0 : cv * cv) + 1) * m * icc - icc; // Eldridge et al. 2006; = designEffect at cv 0
      if (cv === undefined) { const e = P.designEffect({ m, icc }); if (num(e.deff)) { /* the engine's own value */ return { g: Math.sqrt(e.deff / m), holders: true, m, deff: e.deff, assumes: ['independent_holders', 'design_effect', 'holder_means'] }; } }
      return { g: Math.sqrt(deff / m), holders: true, m, deff, assumes: ['independent_holders', 'design_effect', 'holder_means', 'holder_sizes_vary'] };
    }

    // alpha for each test: Bonferroni over the planned pairs for the pairwise multiplicity methods
    const PAIRWISE = ['bonferroni', 'holm', 'tukey', 'sidak'];
    if (!['omnibus', 'none', 'each', 'dunnett', ...PAIRWISE].includes(mult)) return refuse('multiplicity');
    const pairwise = PAIRWISE.includes(mult);
    if (q.comparisons !== undefined && !intIn(q.comparisons, 1, 5000)) return refuse('comparisons');

    const finishGroups = (k, perGroup, hs, r) => {
      const out = { k, perGroup, total: perGroup * k, unit: hs.holders ? 'holders' : 'subjects', ...r };
      if (hs.holders) {
        Object.assign(out, { subjectsPerGroup: perGroup * hs.m, totalSubjects: perGroup * k * hs.m, subjectsPerHolder: hs.m, designEffect: hs.deff });
        if (perGroup < 6) notes.push('few_holders');
        if (perGroup === 2) notes.push('two_holders_df2');
      }
      return out;
    };

    // the effect for a groups design: { f, d } on the individual scale (d = the smallest difference between two groups, in SD)
    function groupEffect(k) {
      if (q.f !== undefined) { if (!pos(q.f)) return { why: 'effect' }; return { f: q.f, d: q.f * Math.sqrt(2 * k) }; }
      if (Array.isArray(q.means)) {
        if (q.means.length !== k || !q.means.every(num) || !pos(q.sd)) return { why: 'effect' };
        const mb = q.means.reduce((a, b) => a + b, 0) / k, sdm = Math.sqrt(q.means.reduce((a, b) => a + (b - mb) ** 2, 0) / k);
        if (!(sdm > 0)) return { why: 'effect' };
        return { f: sdm / q.sd, d: (Math.max(...q.means) - Math.min(...q.means)) / q.sd };
      }
      if (q.difference !== undefined) {
        if (!pos(q.difference) || !pos(q.sd)) return { why: !pos(q.sd) ? 'sd' : 'difference' };
        return { f: q.difference / (q.sd * Math.sqrt(2 * k)), d: q.difference / q.sd };
      }
      if (q.d !== undefined) { if (!pos(q.d)) return { why: 'effect' }; return { f: q.d / Math.sqrt(2 * k), d: q.d }; }
      const f = use(CONVENTIONS.f); // k = 2 gives d 0.5
      return { f, d: f * Math.sqrt(2 * k) };
    }

    // ---- several groups, nested and three level (a one-way layout) ----
    if (q.design === 'anova' || q.design === 'nested' || q.design === 'three_level' || (q.design === 'log_ratio' && (q.k === undefined ? 2 : q.k) > 2)) {
      const k = q.design === 'anova' || q.k !== undefined ? q.k : 2;
      if (!intIn(k, 2, 50)) return refuse('k');
      const hs = holderScale();
      if (hs.why) return refuse(hs.why);
      let e;
      if (q.design === 'log_ratio') {
        const sdl = q.sdLog !== undefined ? q.sdLog : q.cv !== undefined ? Math.sqrt(Math.log(1 + q.cv * q.cv)) : NaN;
        if (!pos(sdl)) return refuse('cv');
        if (q.allocation !== undefined && q.allocation !== 1) return refuse('allocation_k');
        if (q.ratio !== undefined && !(pos(q.ratio) && q.ratio !== 1)) return refuse('ratio');
        const dl = q.ratio === undefined ? use(CONVENTIONS.d) * sdl : Math.abs(Math.log(q.ratio));
        e = { f: dl / (sdl * Math.sqrt(2 * k)), d: dl / sdl };
      } else e = groupEffect(k);
      if (e.why) return refuse(e.why);
      const f = e.f / hs.g, d = e.d / hs.g, pairs = q.comparisons !== undefined ? q.comparisons : k * (k - 1) / 2;
      let n, method, extra = {};
      if (pairwise || mult === 'none') {
        const a = pairwise ? alpha / pairs : alpha;
        const r = P.tN({ design: 'two-sample', d, alpha: a, power });
        if (!num(r.n)) return fail(r.why);
        n = r.n; method = 'two_sample_t_each_pair';
        if (pairwise) { notes.push('sized_at_bonferroni'); extra.alphaEach = a; }
      } else {
        const r = P.anovaN({ k, f, alpha, power });
        if (!num(r.n)) return fail(r.why);
        n = r.n; method = 'one_way_f';
      }
      if (hs.holders) method = 'holder_means_' + method;
      if (q.design === 'log_ratio') method = 'log_scale_' + method;
      const assumes = ['normal_errors', 'equal_variances', 'equal_n', ...(pairwise ? ['bonferroni'] : []), ...(hs.assumes || []), ...(q.design === 'log_ratio' ? ['log_normal_data'] : [])];
      return done(finishGroups(k, n, hs, { method, assumes, ...extra }));
    }

    if (q.design === 'many_vs_control') {
      const k = q.k;
      if (!intIn(k, 2, 51)) return refuse('k');
      const hs = holderScale();
      if (hs.why) return refuse(hs.why);
      let d;
      if (q.d !== undefined) d = q.d;
      else if (q.difference !== undefined) d = pos(q.sd) ? q.difference / q.sd : NaN;
      else d = use(CONVENTIONS.d);
      if (!pos(d)) return refuse(q.difference !== undefined && !pos(q.sd) ? 'sd' : 'effect');
      d /= hs.g;
      const t = k - 1;
      let r, method;
      if (mult === 'each') { r = P.eachControlN({ d: Array(t).fill(d), alpha, power }); method = 'each_against_control_iut'; }
      else if (mult === 'dunnett') { r = X.dunnettN({ treatments: t, d, alpha, power }); method = 'dunnett'; }
      else if (mult === 'none') { r = P.tN({ design: 'two-sample', d, alpha, power }); method = 'two_sample_t_each_pair'; }
      else if (pairwise) { r = P.tN({ design: 'two-sample', d, alpha: alpha / (q.comparisons === undefined ? t : q.comparisons), power }); method = 'two_sample_t_each_pair'; notes.push('sized_at_bonferroni'); }
      else return refuse('multiplicity');
      if (!num(r.n)) return fail(r.why);
      if (mult === 'dunnett') notes.push('equal_n_control');
      const assumes = ['normal_errors', 'equal_variances', 'equal_n', mult === 'dunnett' ? 'dunnett' : mult === 'each' ? 'every_treatment_must_differ' : pairwise ? 'bonferroni' : 'no_adjustment', ...(hs.assumes || [])];
      return done(finishGroups(k, r.n, hs, { method: (hs.holders ? 'holder_means_' : '') + method, assumes }));
    }

    // ---- factorial and interaction ----
    if (q.design === 'factorial' || q.design === 'interaction') {
      const levels = q.levels === undefined && q.design === 'interaction' ? [2, 2] : q.levels;
      if (!Array.isArray(levels) || levels.length < 2 || !levels.every((x) => intIn(x, 2, 50))) return refuse('levels');
      const hs = holderScale();
      if (hs.why) return refuse(hs.why);
      const cells = levels.reduce((a, b) => a * b, 1);
      const terms = q.design === 'interaction' ? [[0, 1]] : Array.isArray(q.terms) ? q.terms : [q.term === undefined ? [0] : q.term];
      const aE = pairwise ? alpha / (q.comparisons === undefined ? terms.length : q.comparisons) : alpha;
      if (pairwise) notes.push('sized_at_bonferroni');
      let best = null, method;
      const twoByTwo = q.design === 'interaction' && levels.length === 2 && levels[0] === 2 && levels[1] === 2;
      for (const term of terms) {
        let r;
        if (twoByTwo) {
          let diff = q.difference, sd = q.sd;
          if (diff === undefined) { diff = use(CONVENTIONS.interaction); if (sd === undefined) sd = 1; notes.push('interaction_four_times'); }
          if (!pos(diff) || !pos(sd)) return refuse(!pos(sd) ? 'sd' : 'difference');
          r = P.interactionN({ difference: diff / hs.g, sd, alpha: aE, power, extraTerms: q.extraTerms });
          method = 'interaction_2x2_f';
        } else {
          let f = q.f;
          if (f === undefined && q.difference !== undefined) {
            if (!pos(q.difference) || !pos(q.sd)) return refuse(!pos(q.sd) ? 'sd' : 'difference');
            // the smallest difference between two cell means of the effect; f for two levels on each factor in the term
            const df = term.reduce((a, i) => a * (levels[i] - 1), 1);
            f = df === 1 && term.length === 1 ? q.difference / (2 * q.sd) : q.difference / (q.sd * Math.sqrt(2 * term.reduce((a, i) => a * levels[i], 1)));
          } else if (f === undefined) {
            f = q.design === 'interaction' ? 0.125 : use(CONVENTIONS.f);
            if (q.design === 'interaction') { conventions.push(CONVENTIONS.interaction); notes.push('interaction_four_times'); }
          }
          if (!pos(f)) return refuse('effect');
          r = P.factorialN({ levels, term, f: f / hs.g, alpha: aE, power });
          method = term.length > 1 ? 'factorial_interaction_f' : 'factorial_main_effect_f';
        }
        if (!num(r.n)) return fail(r.why);
        if (!best || r.n > best) best = r.n;
      }
      const out = finishGroups(cells, best, hs, { method: (hs.holders ? 'holder_means_' : '') + method, assumes: ['normal_errors', 'equal_variances', 'equal_cells', ...(pairwise ? ['bonferroni'] : []), ...(hs.assumes || [])] });
      out.perCell = best; out.cells = cells;
      return done(out);
    }

    // ---- repeated measures and crossover ----
    if (q.design === 'repeated') {
      const m = q.times, g = q.groups === undefined ? 1 : q.groups;
      if (!intIn(m, 2, 50)) return refuse('times');
      if (!intIn(g, 1, 50)) return refuse('groups');
      const rho = q.r === undefined ? use(CONVENTIONS.rho) : q.r;
      if (!(num(rho) && rho > -1 / (m - 1) && rho < 1)) return refuse('r');
      const effect = q.effect === undefined ? 'time' : q.effect;
      if (!['time', 'interaction', 'between'].includes(effect)) return refuse('effect');
      if (effect !== 'time' && g < 2) return refuse('groups');
      let f = q.f, delta, sd = q.sd;
      if (f === undefined && q.difference !== undefined) {
        if (!pos(q.difference) || !pos(sd)) return refuse(!pos(sd) ? 'sd' : 'difference');
        delta = q.difference;
        const lv = effect === 'between' ? g : m; // the number of means the range is spread over
        f = delta / (sd * Math.sqrt(2 * lv));
      } else if (f === undefined) f = use(CONVENTIONS.f);
      else if (!pos(f)) return refuse('effect');
      const pairs = q.comparisons !== undefined ? q.comparisons : m * (m - 1) / 2;
      let r, method;
      if ((pairwise || mult === 'none') && effect === 'time') {
        // every pair of times: one contrast each at alpha / pairs; the pair difference from f's range pattern when none is given
        const dl = delta !== undefined ? delta : f * Math.sqrt(2 * m), sdp = sd !== undefined ? sd : 1;
        r = X.withinN({ design: 'repeated', groups: g, times: m, rho, effect: 'contrast', delta: dl, sd: sdp, alpha: pairwise ? alpha / pairs : alpha, power });
        method = 'repeated_contrast_f';
        if (pairwise) notes.push('sized_at_bonferroni');
      } else {
        r = X.withinN({ design: 'repeated', groups: g, times: m, rho, effect, f, alpha, power });
        method = 'repeated_measures_f';
      }
      if (!num(r.n)) return fail(r.why);
      const out = { k: g, perGroup: r.n, total: r.n * g, unit: 'subjects', times: m, method, assumes: ['normal_errors', 'equal_variances', 'sphericity', 'equal_correlation', 'complete_data', ...(pairwise ? ['bonferroni'] : [])] };
      return done(out);
    }

    if (q.design === 'crossover') {
      const t = q.treatments === undefined ? 2 : q.treatments;
      if (!intIn(t, 2, 20)) return refuse('treatments');
      let sdw = q.sdWithin;
      if (sdw === undefined && q.sdDiff !== undefined) sdw = pos(q.sdDiff) ? q.sdDiff / Math.SQRT2 : NaN;
      else if (sdw === undefined && q.sd !== undefined) {
        const r = q.r === undefined ? use(CONVENTIONS.rho) : q.r;
        sdw = pos(q.sd) && num(r) && r >= 0 && r < 1 ? q.sd * Math.sqrt(1 - r) : NaN;
      }
      if (q.difference === undefined && sdw === undefined) { sdw = 1; }
      if (!pos(sdw)) return refuse('sd');
      let delta = q.difference;
      if (delta === undefined && q.f === undefined) delta = use(CONVENTIONS.d) * sdw * Math.SQRT2; // dz 0.5: delta = 0.5 SD of the difference
      if (delta !== undefined && !pos(delta)) return refuse('difference');
      const pairs = q.comparisons !== undefined ? q.comparisons : t * (t - 1) / 2;
      let r, method;
      if (t === 2 || pairwise || mult === 'none') {
        const dl = delta !== undefined ? delta : q.f * sdw * Math.sqrt(2 * t);
        r = X.withinN({ design: 'crossover', treatments: t, effect: 'contrast', delta: dl, sdw, alpha: t > 2 && pairwise ? alpha / pairs : alpha, power });
        method = t === 2 ? 'crossover_2x2_t' : 'crossover_contrast_f';
        if (t > 2 && pairwise) notes.push('sized_at_bonferroni');
      } else {
        const f = q.f !== undefined ? q.f : delta / (sdw * Math.sqrt(2 * t));
        if (!pos(f)) return refuse('effect');
        r = X.withinN({ design: 'crossover', treatments: t, effect: 'omnibus', f, alpha, power });
        method = 'crossover_omnibus_f';
      }
      if (!num(r.n)) return fail(r.why);
      return done({ k: r.sequences, perGroup: r.n, total: r.N, unit: 'subjects', sequences: r.sequences, treatments: t, method,
        assumes: ['normal_errors', 'equal_variances', 'no_carryover', 'period_effects_removed', 'balanced_sequences', ...(t > 2 && pairwise ? ['bonferroni'] : [])] });
    }

    // ---- regression and partial correlation ----
    if (q.design === 'regression') {
      const p = q.p === undefined ? 1 : q.p;
      if (!intIn(p, 1, 200)) return refuse('p');
      const u = q.u === undefined ? p : q.u;
      if (!intIn(u, 1, p)) return refuse('u');
      let f2 = q.f2;
      if (f2 === undefined && q.r2 !== undefined) {
        const red = q.r2Reduced === undefined ? 0 : q.r2Reduced;
        if (!(prob(q.r2) && num(red) && red >= 0 && red < q.r2)) return refuse('r2');
        f2 = (q.r2 - red) / (1 - q.r2);
      } else if (f2 === undefined && q.slope !== undefined) {
        if (!(num(q.slope) && q.slope !== 0 && pos(q.sdX) && pos(q.sd))) return refuse(!pos(q.sd) ? 'sd' : 'slope');
        f2 = (q.slope * q.sdX / q.sd) ** 2; // one predictor: the share of the residual variation the slope explains
      } else if (f2 === undefined) f2 = use(CONVENTIONS.f2);
      if (!pos(f2)) return refuse('effect');
      const r = P.regressionN({ p, u, f2, alpha, power });
      if (!num(r.n)) return fail(r.why);
      return done({ k: 1, perGroup: r.n, total: r.n, unit: 'subjects', predictors: p, f2, method: 'regression_f', assumes: ['normal_errors', 'equal_variances', 'fixed_predictors', 'straight_line'] });
    }
    if (q.design === 'partial_cor') {
      const qq = q.q === undefined ? 1 : q.q;
      if (!(Number.isInteger(qq) && qq >= 0 && qq <= 200)) return refuse('q');
      let r0 = q.r;
      if (r0 === undefined) r0 = use(CONVENTIONS.r);
      if (!(num(r0) && r0 !== 0 && Math.abs(r0) < 1)) return refuse('r');
      const r = P.partialCorN({ r: r0, q: qq, alpha, power });
      if (!num(r.n)) return fail(r.why);
      return done({ k: 1, perGroup: r.n, total: r.n, unit: 'subjects', method: 'partial_correlation_fisher_z', assumes: ['bivariate_normal', 'straight_line', 'adjusted_for_' + qq] });
    }

    // ---- two groups on the log scale, and two variances ----
    if (q.design === 'log_ratio') {
      const sdl = q.sdLog !== undefined ? q.sdLog : q.cv !== undefined ? Math.sqrt(Math.log(1 + q.cv * q.cv)) : NaN;
      if (!pos(sdl)) return refuse('cv');
      if (q.ratio !== undefined && !(pos(q.ratio) && q.ratio !== 1)) return refuse('ratio');
      const alloc = q.allocation === undefined ? 1 : q.allocation;
      if (!pos(alloc)) return refuse('allocation');
      const hs = holderScale();
      if (hs.why) return refuse(hs.why);
      const dl = q.ratio === undefined ? use(CONVENTIONS.d) * sdl : Math.abs(Math.log(q.ratio));
      const r = P.tN({ design: 'two-sample', d: dl / sdl / hs.g, alpha, power, ratio: alloc });
      if (!num(r.n1)) return fail(r.why);
      const out = finishGroups(2, r.n1, hs, { method: (hs.holders ? 'holder_means_' : '') + 'log_scale_two_sample_t', assumes: ['log_normal_data', 'equal_variances_on_log_scale', ...(hs.assumes || [])] });
      out.total = r.n1 + r.n2; out.groupSizes = [r.n1, r.n2]; out.sdLog = sdl;
      if (hs.holders) out.totalSubjects = out.total * hs.m;
      return done(out);
    }
    // variance
    const rho2 = q.varianceRatio !== undefined ? q.varianceRatio : q.sdRatio !== undefined ? q.sdRatio * q.sdRatio : use(CONVENTIONS.varRatio);
    if (!(pos(rho2) && rho2 !== 1)) return refuse('ratio');
    const alloc = q.allocation === undefined ? 1 : q.allocation;
    if (!pos(alloc)) return refuse('allocation');
    const r = P.varianceRatioN({ ratio: rho2, allocation: alloc, alpha, power });
    if (!num(r.n1)) return fail(r.why);
    return done({ k: 2, perGroup: r.n1, total: r.n1 + r.n2, groupSizes: [r.n1, r.n2], unit: 'subjects', method: 'variance_ratio_f', assumes: ['normal_data', 'independent_subjects'] });
  }
  return { size, DESIGNS };
}
