// Tally engine, multiplicity: adjusted P values for a family of tests. MIT, Copyright (c) 2026 Daniel Brady.
// Every function takes the family's P values (and options) and returns a plain object; nothing throws.
//   { ok: true, analysis, method, controls, m, alpha, adjusted, reject, assumption, ... }
//   { ok: false, analysis, reason }   reasons: p_missing, p_empty, p_not_number, p_outside_0_1, bad_alpha,
//                                     fdr_needs_screening_family (the FDR methods), pi0_zero (Storey), hommel_too_many
// Rule (policy TA-G1-4, STATS-LIST 5.5): a false-discovery-rate method runs only for a family the plan marks as
// screening (options.family === 'screening'); its result says it controls the false discovery rate and is read as
// leads to confirm. The family-wise methods (Hochberg, Hommel, fixed sequence) need no such mark.
// Bonferroni, Holm and Sidak are adjustP of engine/lm/emm.mjs (reused, not copied).
// References: test/reference.json (statsmodels multipletests, the algorithms of R p.adjust).
// 5.1 holm, bonferroni, sidak (job stats-g5-s1, 10 Dec 2026): the same checks and result shape as the methods here, the numbers
// adjustP's own (engine/lm/emm.mjs; reference cases holm, bonferroni, sidak in test/reference.json); reject is adjusted <= alpha.
import { adjustP } from '../lm/emm.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });

// Checks the family; returns a refusal reason or null.
export function checkFamily(p, alpha) {
  if (!Array.isArray(p)) return 'p_missing';
  if (p.length === 0) return 'p_empty';
  for (const v of p) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'p_not_number';
    if (v < 0 || v > 1) return 'p_outside_0_1';
  }
  if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) return 'bad_alpha';
  return null;
}

// Indices of p from smallest to largest (stable, so ties keep their order).
const ascending = (p) => p.map((_, i) => i).sort((a, b) => p[a] - p[b] || a - b);

// Benjamini-Hochberg step-up values (R p.adjust "BH"), scaled by factor (Benjamini-Yekutieli uses sum 1/i).
export function bhValues(p, factor = 1) {
  const m = p.length, o = ascending(p), out = new Array(m);
  let run = Infinity;
  for (let r = m - 1; r >= 0; r--) { run = Math.min(run, factor * p[o[r]] * m / (r + 1)); out[o[r]] = Math.min(1, run); }
  return out;
}

function start(analysis, p, options, fdr) {
  if (options === null || typeof options !== 'object') options = {};
  const alpha = options.alpha === undefined ? 0.05 : options.alpha;
  const why = checkFamily(p, alpha);
  if (why) return { refusal: refuse(analysis, why) };
  if (fdr && options.family !== 'screening') return { refusal: refuse(analysis, 'fdr_needs_screening_family') };
  return { alpha };
}

const FDR = { controls: 'false discovery rate', family: 'screening', readAs: 'leads to confirm' };
const FWER = { controls: 'family-wise error rate' };

/** 5.5 Benjamini-Hochberg (1995). options: { family: 'screening' (required), alpha = 0.05 }. */
export function benjaminiHochberg(p, options = {}) {
  const A = 'benjaminiHochberg', s = start(A, p, options, true);
  if (s.refusal) return s.refusal;
  const adjusted = bhValues(p);
  return { ok: true, analysis: A, method: 'Benjamini-Hochberg', ...FDR, m: p.length, alpha: s.alpha, adjusted,
    reject: adjusted.map((q) => q <= s.alpha), assumption: 'independent or positively dependent tests (PRDS)' };
}

/** 5.6 Hochberg (1988) step-up (R p.adjust "hochberg"). options: { alpha = 0.05 }. */
export function hochberg(p, options = {}) {
  const A = 'hochberg', s = start(A, p, options, false);
  if (s.refusal) return s.refusal;
  const m = p.length, o = ascending(p), adjusted = new Array(m);
  let run = Infinity;
  for (let r = m - 1; r >= 0; r--) { run = Math.min(run, (m - r) * p[o[r]]); adjusted[o[r]] = Math.min(1, run); }
  return { ok: true, analysis: A, method: 'Hochberg', ...FWER, m, alpha: s.alpha, adjusted,
    reject: adjusted.map((q) => q <= s.alpha), assumption: 'independent or positively dependent tests (Simes inequality)' };
}

/** 5.6 Hommel (1988) (R p.adjust "hommel", Wright 1992). options: { alpha = 0.05 }. */
export function hommel(p, options = {}) {
  const A = 'hommel', s = start(A, p, options, false);
  if (s.refusal) return s.refusal;
  // its adjustment takes m squared steps: at most 10000 tests (fix round 1 of job stats-g5-s1; no number for m <= 10000 changes)
  if (p.length > 10000) return refuse(A, 'hommel_too_many', { most: 10000 });
  const n = p.length, o = ascending(p), ps = o.map((i) => p[i]);
  let lo = Infinity;
  for (let i = 0; i < n; i++) lo = Math.min(lo, n * ps[i] / (i + 1));
  const q = new Array(n).fill(lo), pa = new Array(n).fill(lo);
  for (let m = n - 1; m >= 2; m--) {
    // i1 = 0 .. n-m (n-m+1 values), i2 = n-m+1 .. n-1 (m-1 values)
    let q1 = Infinity;
    for (let j = 0; j < m - 1; j++) q1 = Math.min(q1, m * ps[n - m + 1 + j] / (j + 2));
    for (let i = 0; i <= n - m; i++) q[i] = Math.min(m * ps[i], q1);
    for (let i = n - m + 1; i < n; i++) q[i] = q[n - m];
    for (let i = 0; i < n; i++) pa[i] = Math.max(pa[i], q[i]);
  }
  const adjusted = new Array(n);
  o.forEach((idx, r) => { adjusted[idx] = Math.min(1, Math.max(pa[r], ps[r])); });
  return { ok: true, analysis: A, method: 'Hommel', ...FWER, m: n, alpha: s.alpha, adjusted,
    reject: adjusted.map((v) => v <= s.alpha), assumption: 'independent or positively dependent tests (Simes inequality)' };
}

/**
 * 5.7 Fixed-sequence (hierarchical) testing (Maurer, Hothorn and Lehmacher 1995; Westfall and Krishen 2001).
 * p is in the order fixed in the plan before the data; each hypothesis is tested at the full alpha only if every
 * earlier one was rejected. Adjusted P = the running maximum along the sequence. options: { alpha = 0.05 }.
 */
export function fixedSequence(p, options = {}) {
  const A = 'fixedSequence', s = start(A, p, options, false);
  if (s.refusal) return s.refusal;
  let run = 0;
  const adjusted = p.map((v) => (run = Math.max(run, v)));
  const reject = adjusted.map((v) => v <= s.alpha), first = reject.indexOf(false);
  return { ok: true, analysis: A, method: 'fixed sequence', ...FWER, m: p.length, alpha: s.alpha, adjusted, reject,
    stoppedAt: first === -1 ? null : first, assumption: 'the order was fixed in the plan before the data were seen; any dependence' };
}

/** 5.8 Benjamini-Yekutieli (2001): BH times sum(1/i), valid under any dependence. options: { family: 'screening', alpha }. */
export function benjaminiYekutieli(p, options = {}) {
  const A = 'benjaminiYekutieli', s = start(A, p, options, true);
  if (s.refusal) return s.refusal;
  let c = 0;
  for (let i = 1; i <= p.length; i++) c += 1 / i;
  const adjusted = bhValues(p, c);
  return { ok: true, analysis: A, method: 'Benjamini-Yekutieli', ...FDR, m: p.length, alpha: s.alpha, adjusted,
    reject: adjusted.map((q) => q <= s.alpha), assumption: 'any dependence between the tests' };
}

/**
 * 5.8 Two-stage Benjamini-Krieger-Yekutieli (2006, definition 6; statsmodels fdrcorrection_twostage "bky", maxiter 1).
 * Stage 1: BH at alpha / (1 + alpha) gives r1 rejections; m0 = m - r1; stage 2: BH at alpha / (1 + alpha) * m / m0.
 * The decisions depend on alpha; "adjusted" are statsmodels' corrected values at this alpha (reject where <= alpha),
 * not alpha-free q values. options: { family: 'screening', alpha = 0.05 }.
 */
export function benjaminiKriegerYekutieli(p, options = {}) {
  const A = 'benjaminiKriegerYekutieli', s = start(A, p, options, true);
  if (s.refusal) return s.refusal;
  const m = p.length, a = s.alpha, a1 = a / (1 + a), bh = bhValues(p);
  const r1 = bh.filter((v) => v <= a1).length;
  let adjusted, reject;
  if (r1 === 0 || r1 === m) {
    reject = bh.map((v) => v <= a1);
    adjusted = bh.map((v) => Math.min(1, v * (1 + a)));
  } else {
    const m0 = m - r1, a2 = a1 * m / m0;
    reject = bh.map((v) => v <= a2);
    adjusted = bh.map((v) => Math.min(1, v * m0 / m * (1 + a)));
  }
  return { ok: true, analysis: A, method: 'two-stage Benjamini-Krieger-Yekutieli', ...FDR, m, alpha: a, adjusted, reject,
    m0Estimate: m - r1, stage1Rejections: r1, assumption: 'independent tests (simulations show it holds under positive dependence)' };
}

/**
 * 5.8 Storey (2002) q values with pi0 from one fixed tuning value, lambda = 0.5 (no smoother, no bootstrap):
 * pi0 = min(1, #{p >= 0.5} / (m (1 - 0.5))) (the formula of qvalue::pi0est with lambda = 0.5); q = pi0 * BH value.
 * pi0 = 0 (no P value at or above 0.5) is refused, as qvalue does. options: { family: 'screening', alpha = 0.05 }.
 */
export function storeyQ(p, options = {}) {
  const A = 'storeyQ', s = start(A, p, options, true);
  if (s.refusal) return s.refusal;
  const m = p.length, lambda = 0.5;
  const pi0 = Math.min(1, p.filter((v) => v >= lambda).length / (m * (1 - lambda)));
  if (pi0 === 0) return refuse(A, 'pi0_zero');
  const q = bhValues(p).map((v) => pi0 * v);
  return { ok: true, analysis: A, method: 'Storey q values', ...FDR, m, alpha: s.alpha, adjusted: q, q, pi0,
    tuning: { pi0: 'fixed lambda', lambda }, reject: q.map((v) => v <= s.alpha), assumption: 'independent or weakly dependent tests' };
}

/* ---- 5.1 (job stats-g5-s1, 10 Dec 2026): thin doors to adjustP (engine/lm/emm.mjs); no number is worked out here ---- */
function viaAdjustP(A, method, name, assumption, p, options) {
  const s = start(A, p, options, false);
  if (s.refusal) return s.refusal;
  const adjusted = adjustP(p, method);
  return { ok: true, analysis: A, method: name, ...FWER, m: p.length, alpha: s.alpha, adjusted, reject: adjusted.map((v) => v <= s.alpha), assumption };
}
/** 5.1 Holm (1979) step-down (R p.adjust "holm"). options: { alpha = 0.05 }. */
export const holm = (p, options = {}) => viaAdjustP('holm', 'holm', 'Holm', 'any dependence between the tests', p, options);
/** 5.1 Bonferroni (R p.adjust "bonferroni"). options: { alpha = 0.05 }. */
export const bonferroni = (p, options = {}) => viaAdjustP('bonferroni', 'bonferroni', 'Bonferroni', 'any dependence between the tests', p, options);
/** 5.1 Sidak (1967) single step, 1 - (1 - p)^m (statsmodels "sidak"). options: { alpha = 0.05 }. */
export const sidak = (p, options = {}) => viaAdjustP('sidak', 'sidak', 'Sidak', 'independent tests (Sidak 1967); also holds for positively dependent two-sided tests', p, options);
