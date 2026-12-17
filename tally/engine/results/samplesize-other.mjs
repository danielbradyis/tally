// Tally engine, results (samplesize, non-means designs): the number needed for counts, categorical, rank, survival, equivalence
// and agreement designs. MIT, Copyright (c) 2026 Daniel Brady. Plan-novice L3b (10 Dec 2026).
// Wires the functions of ../power/power.mjs (spearmanN, poissonRatesN, propN, lachinFoulkesN, nphN, tostN, kappaN, designEffect,
// tN, anovaN) and ../power/chisq.mjs (chi-square by Cohen's w, log-rank with k groups). Numbers are before any allowance for losses
// (L2 adds it), except survival_accrual, which models dropout itself and is marked lossIncluded: true when it did.
//
//   const S = createSizer(P, Q);  S.size(plan)     P from createPower, Q from createPlanning (or null; not needed here)
//   Result: { ok: true, analysis: 'samplesize', design, k, perGroup, total, unit: 'subjects' | 'holders' | 'events' | 'pairs',
//             method, assumes: [ids], convention: null | { what, value, ref }, conventions: [ every one used ], notes: [ids], ... }
//        or { ok: false, analysis: 'samplesize', reason }.
// A planning value the user left out ("Not sure") is replaced by the convention of the Plan's rule and reported in `convention`
// (the first one used) and `conventions` (all). The user's own margin, baseline rate and exposure are never invented, except that an
// equivalence margin left out is 0.5 SD (labelled). Fields by design (alpha 0.05, power 0.8, k 2 unless said):
//   rank2           sd, difference, [m, icc] (holders: rank test on holder means), [k > 2: Kruskal-Wallis by anovaN], [comparisons]
//   spearman        r
//   counts          rate1 (per unit of exposure), rate2 | rateRatio, [exposure, dispersion | varyALot, allocation]
//   chisq           rows, cols (or k, cols) | probs (the table of chances that matters), w
//   survival_k      k, hazardRatios | hazardRatio | treatedDead (every group against the comparison group), controlDead | eventShare (overall share with the event)
//   survival_nph    duration, controlHazards | controlHazard | controlMedian | controlDead | eventShare, [cuts, hazardRatios, delay, hazardRatio, accrual, dropoutHazard | loss, ratio, test]
//   survival_accrual duration, controlHazard | controlMedian | controlDead | eventShare, hazardRatio, [accrual, dropoutHazard | loss, ratio, scale]
//   equivalence     sd, margin, [diff, layout: parallel | paired | crossover], or cv, ratio, lowerRatio, upperRatio on the log scale
//   noninferiority  sd, margin, [diff, layout: parallel | paired]
//   kappa           kappa1, [kappa0, prevalence | props, raters]
//   cluster_prop    m, [p1, p2 | h, icc, sizeCv | sizesVary]
//   cluster_counts  m, rate1, rate2 | rateRatio, [exposure, dispersion, icc, sizeCv | sizesVary]
import { createChisq } from '../power/chisq.mjs';

export const DESIGNS = ['rank2', 'spearman', 'counts', 'chisq', 'survival_k', 'survival_nph', 'survival_accrual', 'equivalence', 'noninferiority', 'kappa', 'cluster_prop', 'cluster_counts'];
export const ARE_RANK = 0.864; // Hodges and Lehmann 1956 (as samplesize.mjs)
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pos = (v) => num(v) && v > 0;
const prob = (v) => num(v) && v > 0 && v < 1;
const has = (v) => v !== undefined && v !== null;
const LENTH = 'a convention, not your field\'s evidence (Lenth 2001; Cohen 1988)';

export function createSizer(P, Q) {
  const C = createChisq(P);
  function size(plan) {
    const refuse = (reason) => ({ ok: false, analysis: 'samplesize', reason });
    const q = plan && typeof plan === 'object' && !Array.isArray(plan) ? plan : null;
    if (!q) return refuse('plan_not_an_object');
    if (!DESIGNS.includes(q.design)) return refuse('design_not_sized');
    const alpha = has(q.alpha) ? q.alpha : 0.05, power = has(q.power) ? q.power : 0.8;
    if (!prob(alpha)) return refuse('alpha');
    if (!prob(power) || power <= alpha) return refuse('power');
    const design = q.design, conventions = [];
    const use = (what, value, ref = LENTH) => { conventions.push({ what, value, ref }); return value; };
    const done = (r) => ({ ok: true, analysis: 'samplesize', design, notes: [], ...r, convention: conventions.length ? conventions[0] : null, conventions });
    const kIn = has(q.k) ? q.k : 2;
    if (!(Number.isInteger(kIn) && kIn >= 2 && kIn <= 50)) return refuse('k');
    const pairs = has(q.comparisons) ? q.comparisons : kIn * (kIn - 1) / 2;
    if (!(Number.isInteger(pairs) && pairs >= 1 && pairs <= kIn * (kIn - 1) / 2)) return refuse('comparisons');
    const alphaEach = alpha / pairs;
    const fail = (r, why) => refuse((r && r.why) || why || 'not_computed');
    // the design effect of holders of m members (Donner and Klar 2000; unequal sizes: Eldridge, Ashby and Kerry 2006)
    const deffOf = (m, icc, cv) => cv > 0 ? 1 + ((cv * cv + 1) * m - 1) * icc : P.designEffect({ m, icc }).deff;
    function holderInputs() {
      if (!(Number.isInteger(q.m) && q.m >= 2 && q.m <= 10000)) return { why: 'm' };
      let icc = q.icc;
      if (!has(icc)) icc = use('ICC', 0.2, 'a convention (Eldridge and others 2006; Lenth 2001)');
      if (!(num(icc) && icc >= 0 && icc < 1)) return { why: 'icc' };
      let cv = 0;
      if (has(q.sizeCv)) { if (!(num(q.sizeCv) && q.sizeCv >= 0)) return { why: 'size_cv' }; cv = q.sizeCv; }
      else if (q.sizesVary === true) cv = use('holder size variation (cv)', 0.4, 'a convention (Eldridge and others 2006)');
      return { m: q.m, icc, cv, deff: deffOf(q.m, icc, cv) };
    }
    // the rate-ratio inputs shared by counts and cluster_counts
    function rates() {
      if (!pos(q.rate1)) return { why: 'rate1' };
      let rate2 = q.rate2;
      if (!has(rate2)) {
        const rr = has(q.rateRatio) ? q.rateRatio : use('rate ratio', 1.5);
        if (!pos(rr) || rr === 1) return { why: 'rate_ratio' };
        rate2 = q.rate1 * rr;
      }
      if (!pos(rate2) || rate2 === q.rate1) return { why: 'rate2' };
      let dispersion = q.dispersion;
      if (!has(dispersion)) dispersion = q.varyALot === true ? use('dispersion (counts vary a lot)', 2, 'a convention: variance twice the Poisson variance') : 1;
      if (!(num(dispersion) && dispersion >= 1)) return { why: 'dispersion' };
      return { rate1: q.rate1, rate2, dispersion, exposure: has(q.exposure) ? q.exposure : 1 };
    }
    const pn = (o) => P.poissonRatesN({ ...o, alpha: alphaEach, power });
    const dispIds = (d) => (d > 1 ? ['overdispersed_counts'] : []);

    if (design === 'rank2') {
      let sd = q.sd, diff = q.difference, m = 1, deff = 1;
      if (!has(diff)) {
        if (!has(sd)) sd = 1;
        if (!pos(sd)) return refuse('sd');
        diff = 0.5 * sd; use('standardised difference d', 0.5);
      }
      if (!pos(sd)) return refuse('sd');
      if (!pos(diff)) return refuse('difference');
      if (has(q.m) && q.m > 1) { const h = holderInputs(); if (h.why) return refuse(h.why); m = h.m; deff = h.deff; sd *= Math.sqrt(deff / m); }
      const d = diff / sd;
      let nExact;
      if (kIn === 2) { const r = P.tN({ design: 'two-sample', d, alpha: alphaEach, power }); if (!num(r.nExact)) return fail(r); nExact = r.nExact; }
      else { const r = P.anovaN({ k: kIn, f: d / Math.sqrt(2 * kIn), alpha, power }); if (!num(r.nExact)) return fail(r); nExact = r.nExact; }
      // a rank test reaches the level only from the n whose smallest exact two-sided P is at or below it (as samplesize.mjs)
      const choose = (n, j) => { let r = 1; for (let i = 1; i <= j; i++) r = r * (n - j + i) / i; return r; };
      let nMin = 2; while (2 / choose(2 * nMin, nMin) > alphaEach && nMin < 10000) nMin++;
      const per = Math.max(nMin, Math.ceil(nExact / ARE_RANK - 1e-9));
      return done({ k: kIn, perGroup: per, total: per * kIn, unit: m > 1 ? 'holders' : 'subjects', subjectsPerGroup: per * m, method: (kIn === 2 ? 'rank_by_are_two_sample_t' : 'rank_by_are_anova'),
        assumes: ['rank_are_0864', ...(m > 1 ? ['rank_on_holder_means', 'design_effect'] : []), ...(pairs > 1 ? ['bonferroni'] : [])] });
    }
    if (design === 'spearman') {
      const r = has(q.r) ? q.r : use('correlation r', 0.3);
      if (!(num(r) && r !== 0 && Math.abs(r) < 1)) return refuse('r');
      const o = P.spearmanN({ r, alpha, power });
      if (!num(o.n)) return fail(o);
      return done({ k: 1, perGroup: o.n, total: o.n, unit: 'subjects', method: o.method, assumes: o.assumes });
    }
    if (design === 'counts') {
      const R = rates(); if (R.why) return refuse(R.why);
      const alloc = has(q.allocation) ? q.allocation : 1;
      const o = pn({ rate1: R.rate1, rate2: R.rate2, exposure: R.exposure, dispersion: R.dispersion, allocation: alloc });
      if (!num(o.n1)) return fail(o);
      return done({ k: kIn, perGroup: o.n1, total: o.n1 + (kIn - 1) * o.n2, unit: 'subjects', method: 'poisson_rates_wald_log_ratio', assumes: [...o.assumes, ...dispIds(R.dispersion), ...(pairs > 1 ? ['bonferroni'] : [])] });
    }
    if (design === 'chisq') {
      let w = q.w, rows = has(q.rows) ? q.rows : kIn, cols = q.cols, df;
      if (has(q.probs)) {
        const c = C.cohenW({ probs: q.probs }); if (c.why) return refuse(c.why);
        w = c.w; rows = q.probs.length; cols = q.probs[0].length;
      }
      if (!(Number.isInteger(rows) && rows >= 2 && Number.isInteger(cols) && cols >= 2)) return refuse('table');
      if (!has(w)) w = use('Cohen\'s w', 0.3);
      if (!pos(w)) return refuse('effect');
      df = (rows - 1) * (cols - 1);
      const o = C.chisqN({ w, df, alpha, power });
      if (!num(o.n)) return fail(o);
      const per = Math.ceil(o.n / rows - 1e-9);
      return done({ k: rows, perGroup: per, total: per * rows, unit: 'subjects', method: 'cohen_w_noncentral_chisq', df, w, assumes: o.assumes });
    }
    if (design === 'survival_k') {
      const k = kIn;
      // "Not sure" on the share: the comparison group's share is 0.5 and each other group's follows from its hazard ratio (QUESTIONS.md,
      // 2026-12-10 "survival defaults": Schoenfeld 1983, Freedman 1982 and Collett take the control share as the input). A plan's own
      // eventShare stays the overall share.
      const cd = has(q.controlDead) ? q.controlDead : has(q.eventShare) ? null : use('share with the event', 0.5, 'a convention: half of the comparison group');
      if (cd !== null && !prob(cd)) return refuse('control_dead');
      let hrs = q.hazardRatios, hr;
      if (has(hrs)) { if (!(Array.isArray(hrs) && hrs.length === k && hrs.every(pos))) return refuse('hazard_ratios'); }
      else {
        if (has(q.hazardRatio)) hr = q.hazardRatio;
        else if (has(q.treatedDead)) { if (cd === null) return refuse('control_dead'); if (!prob(q.treatedDead) || q.treatedDead === cd) return refuse('treated_dead'); hr = Math.log1p(-q.treatedDead) / Math.log1p(-cd); }
        else hr = use('hazard ratio', 0.5);
        if (!pos(hr) || hr === 1) return refuse('hazard_ratio');
        // every other group against the comparison group at hr (one sentence for a novice)
        hrs = [1, ...Array(k - 1).fill(hr)];
      }
      const e = C.logrankKEvents({ hazardRatios: hrs, alpha, power });
      if (!num(e.events)) return fail(e);
      // share with the event: from the comparison group's share (exponential survival) or the plan's overall share (else 0.5)
      let share;
      if (cd !== null) share = hrs.reduce((a, h) => a + (1 - Math.pow(1 - cd, h)), 0) / k;
      else { share = q.eventShare; if (!prob(share)) return refuse('event_share'); }
      const per = Math.ceil(e.eventsExact / share / k - 1e-9);
      return done({ k, perGroup: per, total: per * k, unit: 'subjects', events: e.events, method: 'logrank_k_groups_noncentral_chisq', df: e.df, hazardRatios: hrs,
        assumes: ['proportional_hazards', 'all_followed_to_end', 'equal_group_sizes'] });
    }
    if (design === 'survival_nph' || design === 'survival_accrual') {
      if (!pos(q.duration)) return refuse('duration');
      const acc = has(q.accrual) ? q.accrual : 0;
      let eta = has(q.dropoutHazard) ? q.dropoutHazard : 0;
      // a loss share is reached by the shortest follow-up (duration - accrual; the whole duration when all start together): QUESTIONS.md,
      // 2026-12-10 "survival defaults" (10% lost, accrual 12, end 24: hazard -ln(0.9) / 12). The dropout is then modelled, never also n / (1 - loss).
      if (!(num(acc) && acc >= 0 && acc <= q.duration)) return refuse('accrual');
      if (!has(q.dropoutHazard) && has(q.loss)) { if (!prob(q.loss)) return refuse('loss'); eta = -Math.log1p(-q.loss) / (q.duration - acc > 0 ? q.duration - acc : q.duration); }
      let h0 = q.controlHazards, h1 = q.controlHazard;
      if (!has(h0) && !has(h1)) {
        if (has(q.controlMedian)) { if (!pos(q.controlMedian)) return refuse('control_median'); h1 = Math.LN2 / q.controlMedian; }
        else if (has(q.controlDead)) { if (!prob(q.controlDead)) return refuse('control_dead'); h1 = -Math.log1p(-q.controlDead) / q.duration; }
        else {
          // the overall share with the event over the study (both groups, 1:1, no entry delay): solve 1 - (exp(-h T) + exp(-h HR T)) / 2 = share
          const s = has(q.eventShare) ? q.eventShare : use('share with the event', 0.5, 'a convention: half');
          if (!prob(s)) return refuse('event_share');
          const hrS = has(q.hazardRatio) ? q.hazardRatio : (Array.isArray(q.hazardRatios) && q.hazardRatios.length ? q.hazardRatios[q.hazardRatios.length - 1] : 0.5);
          if (!pos(hrS)) return refuse('hazard_ratio');
          let lo = 1e-12, hi = 60 / q.duration;
          for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (1 - (Math.exp(-m * q.duration) + Math.exp(-m * hrS * q.duration)) / 2 < s) lo = m; else hi = m; }
          h1 = (lo + hi) / 2;
        }
      }
      const ratio = has(q.ratio) ? q.ratio : 1;
      if (!pos(ratio)) return refuse('ratio');
      let o, method, assumes;
      if (design === 'survival_accrual') {
        if (!has(h1)) { if (!(Array.isArray(h0) && h0.length === 1)) return refuse('control_hazard'); h1 = h0[0]; }
        const hr = has(q.hazardRatio) ? q.hazardRatio : use('hazard ratio', 0.5);
        // scale: the log hazard ratio unless the plan names 'difference', the 1986 paper's hazard-difference test (the Plan's route does)
        o = P.lachinFoulkesN({ controlHazard: h1, hazardRatio: hr, accrual: acc, duration: q.duration, dropoutHazard: eta, ratio, alpha, power, ...(has(q.scale) ? { scale: q.scale } : {}) });
        if (!num(o.n)) return fail(o);
        const events = o.eventsControl + o.eventsTreated;
        return done({ k: 2, perGroup: Math.max(o.nControl, o.nTreated), total: o.n, perGroups: [o.nControl, o.nTreated], unit: 'subjects', events, lossIncluded: eta > 0, method: o.scale === 'difference' ? 'lachin_foulkes_difference' : 'lachin_foulkes_log_hr', assumes: o.assumes });
      }
      const nph = { accrual: acc, duration: q.duration, dropoutHazard: eta, ratio, alpha, power, ...(has(q.test) ? { test: q.test } : {}), ...(has(q.tau) ? { tau: q.tau } : {}) };
      if (has(q.delay)) { nph.delay = q.delay; nph.controlHazards = has(h0) ? h0 : [h1]; nph.hazardRatio = has(q.hazardRatio) ? q.hazardRatio : use('hazard ratio after the delay', 0.5); }
      else {
        nph.controlHazards = has(h0) ? h0 : [h1];
        nph.cuts = has(q.cuts) ? q.cuts : [];
        nph.hazardRatios = has(q.hazardRatios) ? q.hazardRatios : [has(q.hazardRatio) ? q.hazardRatio : use('hazard ratio', 0.5)];
        if (nph.cuts.length) { /* hazardRatios must then have one per piece */ }
      }
      o = P.nphN(nph);
      if (!num(o.n)) return fail(o);
      const nC = Math.ceil(o.n / (1 + ratio) - 1e-9);
      return done({ k: 2, perGroup: Math.max(nC, o.n - nC), total: o.n, perGroups: [nC, o.n - nC], unit: 'subjects', events: o.events, lossIncluded: eta > 0, method: 'nph_' + (o.test || 'logrank') + '_' + o.method, assumes: o.assumes });
    }
    if (design === 'equivalence' || design === 'noninferiority') {
      const eq = design === 'equivalence', dsg = has(q.layout) ? q.layout : 'parallel';
      if (!(dsg === 'parallel' || dsg === 'paired' || (eq && dsg === 'crossover'))) return refuse('layout');
      if (has(q.cv) && eq) {
        const lo = has(q.lowerRatio) ? q.lowerRatio : use('equivalence limits (ratio)', 0.8, 'a convention: 80% to 125%'), up = has(q.upperRatio) ? q.upperRatio : 1 / lo;
        const o = P.tostN({ design: dsg, cv: q.cv, ratio: has(q.ratio) ? q.ratio : 1, lowerRatio: lo, upperRatio: up, alpha: has(q.alphaEach) ? q.alphaEach : alpha, power, ...(has(q.allocation) ? { allocation: q.allocation } : {}) });
        if (!num(o.n)) return fail(o);
        return equivResult(o, dsg);
      }
      let sd = q.sd, margin = q.margin;
      if (!has(margin)) {
        if (!has(sd)) sd = 1;
        if (!pos(sd)) return refuse('sd');
        margin = use('equivalence margin' + (eq ? '' : ' (non-inferiority)'), 0.5 * sd, 'a convention of 0.5 SD, not a margin from your field (Lenth 2001); your own margin is better');
      }
      if (!pos(sd)) return refuse('sd');
      if (!pos(margin)) return refuse('margin');
      const diff = has(q.diff) ? q.diff : 0;
      if (!num(diff)) return refuse('diff');
      if (eq) {
        if (Math.abs(diff) >= margin) return refuse('true_difference_outside_margin');
        const o = P.tostN({ design: dsg, diff, margin, sd, alpha, power, ...(has(q.allocation) ? { allocation: q.allocation } : {}) });
        if (!num(o.n)) return fail(o);
        return equivResult(o, dsg);
      }
      if (diff <= -margin) return refuse('true_difference_outside_margin');
      // non-inferiority: one one-sided t test at alpha / 2 (the 95% limit as a 5% two-sided interval), true difference diff against -margin
      const r = P.tN({ design: dsg === 'paired' ? 'paired' : 'two-sample', d: (diff + margin) / sd, alpha: alpha / 2, sides: 1, power });
      if (!num(r.n)) return fail(r);
      const paired = dsg === 'paired';
      return done({ k: 2, perGroup: r.n, total: paired ? r.n : 2 * r.n, unit: paired ? 'pairs' : 'subjects', method: 'non_inferiority_one_sided_t', margin, assumes: ['normal_data', ...(paired ? [] : ['equal_variances']), 'one_sided_alpha_half'] });
    }
    if (design === 'kappa') {
      const o0 = { alpha, power };
      const k1 = has(q.kappa1) ? q.kappa1 : use('agreement kappa that matters', 0.6, 'a convention: substantial agreement (Landis and Koch 1977)');
      const o = { ...o0, kappa1: k1, kappa0: has(q.kappa0) ? q.kappa0 : 0, raters: has(q.raters) ? q.raters : 2 };
      if (has(q.props)) o.props = q.props; else o.prevalence = has(q.prevalence) ? q.prevalence : use('share rated yes', 0.5, 'a convention: half');
      const r = P.kappaN(o);
      if (!num(r.n)) return fail(r);
      return done({ k: 1, perGroup: r.n, total: r.n, unit: 'subjects', method: 'kappa_' + r.method, assumes: r.assumes });
    }
    if (design === 'cluster_prop') {
      const H = holderInputs(); if (H.why) return refuse(H.why);
      const p1 = has(q.p1) ? q.p1 : use('share in the comparison group', 0.5, 'a convention: half');
      if (!prob(p1)) return refuse('p1');
      let p2 = q.p2;
      if (!has(p2)) {
        const h = has(q.h) ? q.h : use('Cohen\'s h', 0.5), phi = 2 * Math.asin(Math.sqrt(p1));
        if (!pos(h)) return refuse('h');
        const up = phi + h <= Math.PI - 1e-9;
        p2 = Math.sin((up ? phi + h : phi - h) / 2) ** 2;
      }
      if (!prob(p2) || p2 === p1) return refuse('p2');
      // one rule for every holders design (as holders and nested): a t test on the holders' shares, df 2 (holders - 1). The variance of one
      // holder's share is p (1 - p) DE / m in each arm (Donner and Klar 2000; Hayes and Moulton 2009, ch. 7); the t test's pooled variance
      // estimates the mean of the two arms' (l3h round 2)
      const dCl = Math.abs(p1 - p2) / Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / 2 * H.deff / H.m);
      const o = P.tN({ design: 'two-sample', d: dCl, alpha: alphaEach, power });
      if (!num(o.n)) return fail(o);
      const per = Math.max(2, o.n);
      return done({ k: kIn, perGroup: per, total: per * kIn, unit: 'holders', subjectsPerGroup: per * H.m, designEffect: H.deff, p2, method: 'holder_shares_t_design_effect',
        assumes: ['holder_means', 'design_effect', 'holders_counted', ...(pairs > 1 ? ['bonferroni'] : [])] });
    }
    // cluster_counts
    const H = holderInputs(); if (H.why) return refuse(H.why);
    const R = rates(); if (R.why) return refuse(R.why);
    // a t test on the holders' mean counts, df 2 (holders - 1): one member's count has variance rate x dispersion / exposure, one holder's
    // mean that times DE / m (Hayes and Moulton 2009, ch. 7, with the ICC form of the design effect; l3h round 2)
    const pos2 = pos(R.exposure) ? R.exposure : NaN;
    if (!pos(pos2)) return refuse('exposure');
    const dCl = Math.abs(R.rate1 - R.rate2) / Math.sqrt((R.rate1 + R.rate2) / 2 * R.dispersion / pos2 * H.deff / H.m);
    const o = P.tN({ design: 'two-sample', d: dCl, alpha: alphaEach, power });
    if (!num(o.n)) return fail(o);
    const per = Math.max(2, o.n);
    return done({ k: kIn, perGroup: per, total: per * kIn, unit: 'holders', subjectsPerGroup: per * H.m, designEffect: H.deff, method: 'holder_mean_counts_t_design_effect',
      assumes: ['poisson_counts', ...dispIds(R.dispersion), 'holder_means', 'design_effect', 'holders_counted', ...(pairs > 1 ? ['bonferroni'] : [])] });

    function equivResult(o, dsg) {
      const paired = dsg === 'paired', xo = dsg === 'crossover';
      return done({ k: 2, perGroup: o.n, total: paired ? o.n : xo ? 2 * o.n : o.n + o.n2, unit: paired ? 'pairs' : 'subjects', method: 'tost_' + dsg, assumes: [...o.assumes, 'tost_alpha_each_side'] });
    }
  }
  return { size, DESIGNS };
}
