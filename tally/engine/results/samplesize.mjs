// Tally engine, results (samplesize): the number needed for a planned study, by design, wired into the front door (index.mjs).
// MIT, Copyright (c) 2026 Daniel Brady. Job stats-jobs-1 (3 Dec 2026). The power and sample-size formulas are ../power/power.mjs
// (tN, tPower, tDetectable, propN, corN, survivalN), each tested against R there (../power/NOTES.md); this file chooses which one a
// design needs, splits alpha over the planned pairs (Bonferroni, the first step of Holm), and adds three published adjustments:
//   rank tests: the t-test n divided by 0.864, the smallest asymptotic relative efficiency of the Wilcoxon-Mann-Whitney test to the
//     t test over all continuous distributions (Hodges and Lehmann 1956, Ann Math Stat 27:324; Lehmann 1975, Nonparametrics, ch. 2),
//     so the number is enough whatever the shape of the data, and never below the n at which the exact rank test can reach
//     the level at all;
//   holders (cages, tanks) given the treatment whole: one mean per holder is the unit, its SD sd sqrt((1 + (m - 1) icc) / m)
//     (the design effect, Donner and Klar 2000, Design and Analysis of Cluster Randomization Trials, ch. 5), t on the holder means;
//   two proportions: the pooled z n with the continuity correction of Fleiss, Tytun and Ury 1980 (Biometrics 36:343),
//     n' = n / 4 (1 + sqrt(1 + 4 / (n |p1 - p2|)))^2, which tracks Fisher's exact test and the corrected chi-square test.
//
//   const S = await load();  S.size(plan)
//   plan: { design, k, alpha (0.05), power (0.8), comparisons (default every pair, k(k - 1) / 2; fewer for each against a control), ... }
//     design 'groups'      separate groups, a measurement: sd, difference; rank (true for Mann-Whitney or Kruskal-Wallis)
//     design 'paired'      the same subjects under k conditions: sdDiff (SD of the differences between two conditions), difference; rank
//     design 'holders'     treatment given to whole holders: sd (between subjects), difference, m (subjects per holder), icc (0 to 1)
//     design 'one'         one group against a fixed value: sd, difference; rank
//     design 'proportions' separate groups, yes or no: p1 (the share with a yes in the comparison group), p2 (the share that matters)
//     design 'survival'    two groups followed to an event: controlDead (share of the comparison group with the event by the end),
//                          treatedDead (the share that matters); log-rank, Schoenfeld, every subject followed to the end
//     design 'correlation' two measurements on each subject: r (the smallest correlation that matters)
//   Without difference (or p2, treatedDead, r) only the curve is given: the smallest true difference found with the target power
//   for each n from nFrom (3) to nTo (12) per group, for the t designs.
// Result: { ok, analysis: 'samplesize', design, k, pairs, alphaEach, power, perGroup, unit ('subject' | 'pair' | 'holder'),
//   subjectsPerGroup, total, totalSubjects, events (survival), curve, method, assumes }. Refusals { ok: false, analysis, reason }.
import { createPower } from '../power/power.mjs';
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { create as createMvt } from '../distributions/module/tally_mvt.mjs';
import { createPlanning } from '../planning/planning.mjs';
import { createPapers } from '../planning/papers.mjs';
import { createNovice } from '../planning/novice.mjs';
import { DESIGNS as MEANS, createSizer as sizerMeans } from './samplesize-means.mjs';
import { DESIGNS as OTHER, createSizer as sizerOther } from './samplesize-other.mjs';

export const ARE_RANK = 0.864;   // 108 / 125, Hodges and Lehmann 1956
const OWN = ['groups', 'paired', 'holders', 'one', 'proportions', 'survival', 'correlation'];
const num = v => typeof v === 'number' && Number.isFinite(v);
const pos = v => num(v) && v > 0;
const prob = v => num(v) && v > 0 && v < 1;

export function createSampleSize(P, Q = null, B = null) {
  function sizeCore(plan, o = {}) {
    const refuse = reason => ({ ok: false, analysis: 'samplesize', reason });
    const q = plan && typeof plan === 'object' && !Array.isArray(plan) ? { ...plan, ...(o || {}) } : null;
    if (!q) return refuse('plan_not_an_object');
    if (!OWN.includes(q.design)) return refuse('design_not_sized');
    const alpha = q.alpha === undefined ? 0.05 : q.alpha, power = q.power === undefined ? 0.8 : q.power;
    if (!prob(alpha)) return refuse('alpha');
    if (!prob(power) || power <= alpha) return refuse('power');
    const k = q.design === 'one' || q.design === 'correlation' ? 1 : q.k;
    if (!(Number.isInteger(k) && k >= 1 && k <= 50)) return refuse('k');
    if (['groups', 'paired', 'holders', 'proportions', 'survival'].includes(q.design) && k < 2) return refuse('k');
    if (q.design === 'survival' && k !== 2) return refuse('survival_two_groups_only');
    if (q.comparisons !== undefined && !(Number.isInteger(q.comparisons) && q.comparisons >= 1 && q.comparisons <= k * (k - 1) / 2 + (k < 2 ? 1 : 0))) return refuse('comparisons');
    const pairs = q.comparisons !== undefined ? q.comparisons : k * (k - 1) / 2 || 1, alphaEach = alpha / pairs, rank = q.rank === true;
    const base = { ok: true, analysis: 'samplesize', design: q.design, k, pairs, alpha, alphaEach, power };

    if (q.design === 'proportions') {
      if (!prob(q.p1)) return refuse('p1');
      if (q.p2 === undefined) return { ...base, perGroup: null, total: null, curve: null, method: 'pooled_z_continuity_corrected', assumes: ['independent_subjects', 'bonferroni'] };
      if (!prob(q.p2) || q.p2 === q.p1) return refuse('p2');
      const r = P.propN({ p1: q.p1, p2: q.p2, alpha: alphaEach, power });
      if (!num(r.n1)) return refuse(r.reason || 'not_computed');
      const n = r.nExact, d = Math.abs(q.p1 - q.p2), nCC = n / 4 * (1 + Math.sqrt(1 + 4 / (n * d))) ** 2;
      const per = Math.ceil(nCC - 1e-9);
      return { ...base, perGroup: per, unit: 'subject', subjectsPerGroup: per, total: per * k, totalSubjects: per * k, perGroupUncorrected: r.n1,
        curve: null, method: 'pooled_z_continuity_corrected', assumes: ['independent_subjects', 'bonferroni', 'normal_approximation'] };
    }
    if (q.design === 'survival') {
      if (!prob(q.controlDead)) return refuse('control_dead');
      if (q.treatedDead === undefined) return { ...base, perGroup: null, total: null, curve: null, method: 'schoenfeld', assumes: ['proportional_hazards', 'all_followed_to_end'] };
      if (!prob(q.treatedDead) || q.treatedDead === q.controlDead) return refuse('treated_dead');
      const r = P.survivalN({ controlDead: q.controlDead, morePer100: (q.treatedDead - q.controlDead) * 100, alpha, power });
      if (!num(r.n)) return refuse(r.reason || 'not_computed');
      const per = Math.max(r.nControl, r.nTreated);
      return { ...base, perGroup: per, unit: 'subject', subjectsPerGroup: per, total: per * 2, totalSubjects: per * 2, events: r.events, hazardRatio: r.hazardRatio,
        curve: null, method: 'logrank_schoenfeld', assumes: r.assumes };
    }
    if (q.design === 'correlation') {
      if (q.r === undefined) return { ...base, perGroup: null, total: null, curve: null, method: 'fisher_z_approx', assumes: ['bivariate_normal'] };
      if (!(num(q.r) && q.r !== 0 && Math.abs(q.r) < 1)) return refuse('r');
      const r = P.corN({ r: q.r, alpha, power });
      if (!num(r.n)) return refuse(r.reason || 'not_computed');
      return { ...base, perGroup: r.n, unit: 'subject', subjectsPerGroup: r.n, total: r.n, totalSubjects: r.n, curve: null, method: 'fisher_z_approx', assumes: ['bivariate_normal'] };
    }

    // the t designs: groups, paired, holders, one
    const sd0 = q.design === 'paired' ? q.sdDiff : q.sd;
    if (!pos(sd0)) return refuse(q.design === 'paired' ? 'sd_diff' : 'sd');
    let sd = sd0, m = 1;
    if (q.design === 'holders') {
      if (!(Number.isInteger(q.m) && q.m >= 1 && q.m <= 10000)) return refuse('m');
      if (!(num(q.icc) && q.icc >= 0 && q.icc < 1)) return refuse('icc');
      /* unequal holder sizes (cv, SD over mean of the sizes): Eldridge, Ashby and Kerry 2006, DE = 1 + ((cv^2 + 1) m - 1) icc; cv 0 is Kish 1965 */
      const cv = q.cv === undefined ? 0 : q.cv;
      if (!(num(cv) && cv >= 0 && cv <= 3)) return refuse('cv');
      m = q.m; sd = sd0 * Math.sqrt((1 + ((cv * cv + 1) * m - 1) * q.icc) / m);
    }
    if (q.difference !== undefined && !pos(q.difference)) return refuse('difference');
    if (q.design === 'holders' && rank) return refuse('rank_on_holders');
    const are = rank ? ARE_RANK : 1;
    const tdesign = q.design === 'paired' ? 'paired' : q.design === 'one' ? 'one-sample' : 'two-sample';
    // the smallest true difference found with the target power at n per group (t at n x ARE for a rank test)
    const detectable = n => {
      const ne = n * are;
      if (tdesign === 'two-sample') { const r = P.tDetectable({ n: ne, sd, alpha: alphaEach, comparisons: 1, power }); return r.ok ? r.detectable[0] : NaN; }
      const at = d => P.tPower({ design: tdesign, n: ne, d, alpha: alphaEach }).power;
      let lo = 0, hi = 1;
      while (at(hi) < power && hi < 1e6) hi *= 2;
      if (!(at(hi) >= power)) return NaN;
      for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) { const mid = (lo + hi) / 2; if (at(mid) >= power) hi = mid; else lo = mid; }
      return hi * sd;
    };
    /* a rank test can reach the level only from the n whose smallest exact two-sided P is at or below it: Mann-Whitney
       2 / C(2n, n) (each pair of groups), Wilcoxon signed-rank 2 / 2^n (final review, 3 Dec 2026: below it the power is 0) */
    let nMin = 2;
    if (rank) {
      const choose = (n, j) => { let r = 1; for (let i = 1; i <= j; i++) r = r * (n - j + i) / i; return r; };
      const minP = tdesign === 'two-sample' ? n => 2 / choose(2 * n, n) : n => 2 / 2 ** n;
      while (minP(nMin) > alphaEach && nMin < 10000) nMin++;
    }
    const nFrom = 3, nTo = Number.isInteger(q.curveTo) && q.curveTo >= 12 && q.curveTo <= 200 ? q.curveTo : 12, curve = [];
    for (let n = Math.max(nFrom, nMin); n <= Math.max(nTo, nMin + 9); n++) curve.push({ n, detectable: detectable(n) });
    const unit = q.design === 'holders' ? 'holder' : q.design === 'paired' ? 'pair' : 'subject';
    const assumes = ['normal_errors', ...(tdesign === 'two-sample' ? ['equal_variances', 'equal_n'] : []), ...(pairs > 1 ? ['bonferroni'] : []), ...(rank ? ['rank_are_0864'] : []), ...(q.design === 'holders' ? ['design_effect'] : [])];
    const method = (rank ? 'rank_by_are_' : '') + (q.design === 'holders' ? 'holder_means_t' : tdesign + '_t');
    if (q.difference === undefined) return { ...base, perGroup: null, unit, total: null, curve, method, assumes, sdUsed: sd };
    const r = P.tN({ design: tdesign, d: q.difference / sd, alpha: alphaEach, power });
    if (!num(r.nExact)) return refuse(r.reason || 'not_computed');
    const per = rank ? Math.max(nMin, Math.ceil(r.nExact / are - 1e-9)) : r.n;
    const subjectsPerGroup = per * m, groupsOf = q.design === 'one' || q.design === 'paired' ? 1 : k;
    return { ...base, perGroup: per, unit, subjectsPerGroup, holdersTotal: q.design === 'holders' ? per * k : undefined,
      total: per * groupsOf, totalSubjects: subjectsPerGroup * groupsOf, curve, method, assumes, sdUsed: sd };
  }

  // ---- dispatch, the unit of the experiment (M0) and the allowance for losses (M9) --------------------------------
  const refuse = reason => ({ ok: false, analysis: 'samplesize', reason });
  const mods = { means: null, other: null };
  const modOf = d => {
    try {
      if (MEANS.includes(d)) return mods.means || (mods.means = sizerMeans(P, Q));
      if (OTHER.includes(d)) return mods.other || (mods.other = sizerOther(P, Q));
    } catch { /* a module that cannot start refuses its designs only */ }
    return null;
  };
  // Designs that already count holders themselves, or have no holder form (a correlation or a pair is one unit).
  const OWN_HOLDERS = new Set(['holders', 'cluster_prop', 'cluster_counts', 'nested', 'three_level', 'one', 'paired', 'correlation', 'crossover', 'repeated', 'kappa']);
  // The unit that gets the treatment is the unit that is counted (M0). When the treatment goes to whole holders (unitHolder: true)
  // every outcome type counts holders: subjects per group n x DE / m, rounded up (Donner and Klar 2000, ch. 5).
  //   DE = 1 + ((cv^2 + 1) m - 1) icc   unequal holder sizes, Eldridge, Ashby and Kerry 2006 (cv 0: Kish 1965, 1 + (m - 1) icc)
  //   three levels (levels: { n1 units per sub-holder, n2 sub-holders per holder, rho1, rho2 }): designEffect3, Teerenstra 2008; m = n1 n2.
  function holderise(r, q) {
    if (q.unitHolder !== true || OWN_HOLDERS.has(r.design) || !num(r.perGroup) || r.perGroup < 1) return r;
    let m, de;
    if (q.levels && typeof q.levels === 'object') {
      const L = q.levels, d3 = P.designEffect3({ unitsPerSubcluster: L.n1, subclustersPerCluster: L.n2, iccSameSubcluster: L.rho1, iccSameClusterOnly: L.rho2 });
      if (!num(d3.deff)) return refuse('levels');
      m = L.n1 * L.n2; de = d3.deff;
    } else {
      if (!(Number.isInteger(q.m) && q.m >= 1 && q.m <= 10000)) return refuse('m');
      if (!(num(q.icc) && q.icc >= 0 && q.icc < 1)) return refuse('icc');
      const cv = q.cv === undefined ? 0 : q.cv;
      if (!(num(cv) && cv >= 0 && cv <= 3)) return refuse('cv');
      m = q.m; de = 1 + ((cv * cv + 1) * m - 1) * q.icc;
    }
    const per = Math.ceil(r.perGroup * de / m - 1e-9), groups = Math.round(r.total / r.perGroup) || 1;
    return { ...r, perGroupIndividual: r.perGroup, perGroup: per, unit: 'holder', subjectsPerGroup: per * m, total: per * groups, totalSubjects: per * m * groups, holdersTotal: per * groups,
      deff: de, m, method: r.method + '_by_design_effect', assumes: [...(r.assumes || []), 'design_effect'] };
  }
  function finish(r0, q) {
    let r = holderise(r0, q);
    if (!r.ok || !num(r.perGroup)) return r;
    const groups = Math.round(r.total / r.perGroup) || 1, warnings = [...(r.warnings || [])];
    if (r.unit === 'holder') {
      const floor = Number.isInteger(q.minHolders) && q.minHolders >= 2 ? q.minHolders : 0;
      if (floor && r.perGroup < floor) { r = { ...r, perGroupFloor: r.perGroup, perGroup: floor, total: floor * groups, holdersTotal: floor * groups, floorApplied: floor };
        if (r.m) { r.subjectsPerGroup = floor * r.m; r.totalSubjects = floor * groups * r.m; } else if (r.subjectsPerGroup !== undefined && r.perGroupFloor) { const m = r.subjectsPerGroup / r.perGroupFloor; r.subjectsPerGroup = floor * m; r.totalSubjects = floor * groups * m; } }
      if (r.perGroup < 6) warnings.push('few_holders');
    }
    const loss = q.loss === undefined ? 0 : q.loss;
    if (!(num(loss) && loss >= 0 && loss < 0.9)) return refuse('loss');
    const allowed = r.lossIncluded === true;   // a design that already allows for dropout (staggered entry, Lachin and Foulkes) is not inflated twice
    const perGroupFinal = allowed || loss === 0 ? r.perGroup : Math.ceil(r.perGroup / (1 - loss) - 1e-9);
    const m = r.unit === 'holder' ? (r.subjectsPerGroup / r.perGroup) : 1;
    return { ...r, loss, lossIncluded: allowed, perGroupFinal, totalFinal: perGroupFinal * groups,
      ...(r.unit === 'holder' ? { totalSubjectsFinal: Math.round(perGroupFinal * groups * m) } : {}),
      convention: r.convention || q.convention || null, ...(warnings.length ? { warnings } : {}) };
  }
  function size(plan, o = {}) {
    const q = plan && typeof plan === 'object' && !Array.isArray(plan) ? { ...plan, ...(o || {}) } : null;
    if (!q) return refuse('plan_not_an_object');
    let r;
    if (OWN.includes(q.design)) r = sizeCore(q);
    else { const m = modOf(q.design); r = m ? m.size(q) : refuse('design_not_sized'); }
    return r && r.ok ? finish(r, q) : r;
  }
  const papers = Q && B ? createPapers(B, P, Q) : null;
  const paper = o => { const r = papers ? papers.paper(o) : { ok: false, why: 'planning_not_loaded' }; return r && r.ok ? { analysis: 'planpaper', ...r } : { analysis: 'planpaper', ...r, reason: r && r.why }; };
  const nov = createNovice(P, size);
  const novice = o => { const f = o && nov[o.op]; const r = typeof f === 'function' && o.op !== 'GRIDS' ? f(o) : { ok: false, why: 'op' }; return r && r.ok ? { analysis: 'plannovice', ...r } : { analysis: 'plannovice', ...r, reason: r && r.why }; };
  return { size, paper, novice, ANALYSES: ['samplesize'] };
}

let pending = null;
// load({ distBytes }): in a browser under the app's policy (no fetch) pass the distributions bytes, as the other parts take them.
export function load(options = {}) {
  if (!pending) pending = loadDist(options.distBytes).then(dist => { const P = createPower(dist, createMvt(dist)); return createSampleSize(P, createPlanning(dist, P), dist); }).catch(e => { pending = null; throw e; });
  return pending;
}
