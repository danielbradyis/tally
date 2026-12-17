// IC50 / EC50 reporting rules, absolute IC50, and the summary across runs, catalogue 10.2.
// MIT, Copyright (c) 2026 Daniel Brady. Built on the dose-response fits of nls.mjs (LL4, LL3, LL5:
// y = c + (d - c) / (1 + (x / e)^b)^f); nothing here fits a curve except through nls.ed.
//
// Two IC50s (Sebaugh 2011, Pharm Stat 10:128, "Guidelines for accurate EC50/IC50 estimation"):
//   relative  the dose half way between the curve's own two plateaus (the parameter e of a four-parameter curve;
//             the ED50 of nls.ed). May be reported only when at least two concentrations lie beyond each bend
//             point of the curve, so that both plateaus are defined by data.
//   absolute  the dose at which the fitted curve crosses a stated response, 50 by default, on a response scale
//             that the controls define (percent of control). May be reported only when at least two
//             concentrations have a predicted response below it and two above it.
// Neither is ever read off beyond the concentrations tested.
//
// Bend points (Sebaugh and McCray 2003, Pharm Stat 2:167): for the four-parameter curve e k^(-1/|b|) and
// e k^(1/|b|) with k = 4.6805, that is where the curve has covered 1/(1 + k) = 17.6% and 82.4% of the distance
// between its plateaus. For the five-parameter curve the same two shares of the distance are used (Tally's own
// extension: the paper treats the symmetric curve only).
// PROVISIONAL: the constant 4.6805 is quoted from the 2003 paper as cited in the literature; the paper itself has
// not been read for Tally (paywalled), so every result that uses it says bend.provisional = true and carries the
// warning bend_point_rule_provisional. For comparison, the points of greatest change of curvature of the logistic
// in log dose are at k = 2 + sqrt(3) = 3.732, nearer the middle: the published constant is the stricter rule.
//
// Absolute IC50: x = e z^(1/b), z = q^(-1/f) - 1, q = (L - c) / (d - c), L the response level. Standard error by
// the delta method on ln x from the fit's covariance, with analytic derivatives; limits are exp(ln x -/+ t se) with
// t on the residual degrees of freedom, so they stay positive.
//
// Across runs (NIH Assay Guidance Manual, results standardisation: potencies are averaged on the log scale): each
// run gives one IC50; the summary is the geometric mean, with pIC50 = -log10(IC50 in mol/L) as mean, SD and SEM over
// runs, and t limits on the log scale. The unit must be molar. A run is the unit: several values for one run are
// refused. Report 2 or 3 significant digits.
//
//   const ic = createIc50({ nls, dist });        // dist: tInv(p, df)
//   ic.rules(fit)                                which IC50 the data allow, with the counts
//   ic.relative(fit, { level })                  relative IC50 with its profile interval, or the refusal
//   ic.absolute(fit, { response, level })        absolute IC50 with SE and limits, or the refusal
//   ic.acrossRuns(values, { unit, runs, level }) geometric mean and pIC50
// Bad input gives { ok: false, analysis, reason }; nothing here throws or returns NaN.

import { MODELS, edOfE } from './models.mjs';

export const BEND_CONSTANT = 4.6805;
const UNITS = Object.freeze({ M: 0, mM: -3, uM: -6, 'µM': -6, 'μM': -6, nM: -9, pM: -12, fM: -15 });
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const optionsOf = o => (o == null ? {} : typeof o === 'object' && !Array.isArray(o) ? o : null);
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

export function createIc50({ nls, dist } = {}) {
  if (!nls || typeof nls.ed !== 'function') throw new Error('createIc50 needs the fitter: createIc50({ nls, dist })');
  if (!dist || typeof dist.tInv !== 'function') throw new Error('createIc50 needs the distributions: createIc50({ nls, dist })');

  // The curve of a dose-response fit, or null.
  function curveOf(fit) {
    if (!fit || fit.status !== 'ok' || !fit.estimates || !fit.pb || !Array.isArray(fit.pb.x)) return null;
    const kind = fit.model === MODELS.LL4 ? 'LL4' : fit.model === MODELS.LL3 ? 'LL3' : fit.model === MODELS.LL5 ? 'LL5' : null;
    if (!kind) return null;
    const t = fit.estimates, th = { b: t.b, c: kind === 'LL3' ? 0 : t.c, d: t.d, e: t.e, f: kind === 'LL5' ? t.f : 1 };
    if (!Object.values(th).every(fin) || !(th.e > 0) || !(th.f > 0) || th.b === 0 || th.c === th.d) return null;
    const doses = [...new Set(fit.pb.x.filter(v => v > 0))].sort((a, b) => a - b);
    if (!doses.length) return null;
    const at = x => th.c + (th.d - th.c) / (1 + Math.exp(th.b * (Math.log(x) - Math.log(th.e)))) ** th.f;
    return { kind, th, doses, at };
  }

  function rulesOf(cv, level) {
    const { th, doses } = cv, share = 100 / (1 + BEND_CONSTANT);
    const bends = [edOfE(share, th.b, th.e, th.f), edOfE(100 - share, th.b, th.e, th.f)], lower = Math.min(...bends), upper = Math.max(...bends);
    let below = 0, above = 0, under = 0, over = 0;
    for (const x of doses) { if (x < lower) below++; if (x > upper) above++; const y = cv.at(x); if (y < level) under++; else if (y > level) over++; }
    const reaches = Math.min(th.c, th.d) < level && level < Math.max(th.c, th.d);
    return {
      concentrations: doses.length, tested: { lowest: doses[0], highest: doses[doses.length - 1] },
      bend: { lower, upper, constant: BEND_CONSTANT, provisional: true },
      relative: { ok: below >= 2 && above >= 2, below, above, needed: 2 },
      absolute: { ok: reaches && under >= 2 && over >= 2, response: level, reaches, below: under, above: over, needed: 2 },
    };
  }
  const RULE_TEXT = Object.freeze({
    relative: 'at least two concentrations beyond each bend point of the curve (Sebaugh 2011)',
    absolute: 'at least two concentrations with a predicted response below the stated response and two above it (Sebaugh 2011)',
    bend: 'where the curve has covered 17.6% and 82.4% of the distance between its plateaus (k = 4.6805, Sebaugh and McCray 2003; provisional until checked against the paper)',
    zeroDose: 'a dose of zero is a control, not a concentration, and is not counted',
    extrapolation: 'an IC50 outside the concentrations tested is never reported',
  });

  function rules(fit, opts) {
    const A = 'ic50-rules', cv = curveOf(fit), o = optionsOf(opts);
    if (!cv) return refuse(A, 'not-a-dose-response-fit');
    if (!o) return refuse(A, 'bad-option');
    const level = o.response == null ? 50 : o.response;
    if (!fin(level)) return refuse(A, 'bad-option', { option: 'response' });
    return { ok: true, analysis: A, model: cv.kind, ...rulesOf(cv, level), warnings: ['bend_point_rule_provisional'], conventions: RULE_TEXT };
  }

  function relative(fit, opts) {
    const A = 'ic50-relative', cv = curveOf(fit), o = optionsOf(opts);
    if (!cv) return refuse(A, 'not-a-dose-response-fit');
    if (!o) return refuse(A, 'bad-option');
    const level = o.level == null ? (fin(fit.level) ? fit.level : 0.95) : o.level;
    if (!(fin(level) && level > 0 && level < 1)) return refuse(A, 'bad-level');
    const r = rulesOf(cv, 50);
    if (!r.relative.ok) return refuse(A, 'too-few-concentrations-beyond-bend', { bend: r.bend, below: r.relative.below, above: r.relative.above, needed: 2 });
    let ed;
    try { ed = nls.ed(fit, 50, { level }); } catch (e) { return refuse(A, 'not-available', { detail: String(e && e.message || e) }); }
    // nls.ed does not refit a curve whose plateaus the caller fixed: with fixed plateaus the scale is the controls', which is the absolute IC50
    if (ed && ed.status !== 'ok' && fit.fixed && Object.keys(fit.fixed).length) return refuse(A, 'fixed-plateaus', { use: 'absolute', fixed: Object.keys(fit.fixed) });
    if (!ed || ed.status !== 'ok' || !fin(ed.estimate)) return refuse(A, 'not-available', { detail: (ed && ed.reason) || 'failed' });
    if (ed.extrapolated) return refuse(A, 'outside-tested-concentrations', { tested: r.tested });
    const lim = s => (s && fin(s.value) ? s.value : null), lo = ed.profile ? lim(ed.profile.lo) : null, hi = ed.profile ? lim(ed.profile.hi) : null;
    return { ok: true, analysis: A, model: cv.kind, estimate: ed.estimate, se: fin(ed.se) ? ed.se : null, level,
      interval: { lower: lo, upper: hi, method: 'profile likelihood' }, extrapolated: false, rules: r, warnings: ['bend_point_rule_provisional'], conventions: RULE_TEXT };
  }

  function absolute(fit, opts) {
    const A = 'ic50-absolute', cv = curveOf(fit), o = optionsOf(opts);
    if (!cv) return refuse(A, 'not-a-dose-response-fit');
    if (!o) return refuse(A, 'bad-option');
    const L = o.response == null ? 50 : o.response, level = o.level == null ? (fin(fit.level) ? fit.level : 0.95) : o.level;
    if (!fin(L)) return refuse(A, 'bad-option', { option: 'response' });
    if (!(fin(level) && level > 0 && level < 1)) return refuse(A, 'bad-level');
    const r = rulesOf(cv, L), { b, c, d, e, f } = cv.th;
    if (!r.absolute.reaches) return refuse(A, 'curve-does-not-reach-response', { response: L, plateaus: { lower: Math.min(c, d), upper: Math.max(c, d) } });
    if (!r.absolute.ok) return refuse(A, 'too-few-concentrations-each-side-of-response', { response: L, below: r.absolute.below, above: r.absolute.above, needed: 2 });
    const q = (L - c) / (d - c), qf = Math.exp(-Math.log(q) / f), z = qf - 1, lnx = Math.log(e) + Math.log(z) / b, x = Math.exp(lnx);
    if (!fin(x) || !(x > 0)) return refuse(A, 'estimate-not-finite');
    if (x < r.tested.lowest || x > r.tested.highest) return refuse(A, 'outside-tested-concentrations', { tested: r.tested });
    // d ln x / d parameter
    const dzdq = -qf / (f * q), span = d - c;
    const grad = { e: 1 / e, b: -Math.log(z) / (b * b), c: dzdq * ((L - d) / (span * span)) / (z * b), d: dzdq * (-(L - c) / (span * span)) / (z * b), f: qf * Math.log(q) / (f * f) / (z * b) };
    const names = Array.isArray(fit.covNames) && fit.covNames.length ? fit.covNames : (fit.names || []).filter(n => !(fit.fixed && n in fit.fixed));
    if (!Array.isArray(fit.cov) || fit.cov.length !== names.length || !(fit.df > 0)) return refuse(A, 'no-covariance');
    let v = 0;
    for (let i = 0; i < names.length; i++) for (let j = 0; j < names.length; j++) v += (grad[names[i]] ?? 0) * fit.cov[i][j] * (grad[names[j]] ?? 0);
    if (!fin(v) || v < 0) return refuse(A, 'estimate-not-finite');
    const seLog = Math.sqrt(v), tq = dist.tInv(1 - (1 - level) / 2, fit.df), lower = Math.exp(lnx - tq * seLog), upper = Math.exp(lnx + tq * seLog);
    if (![seLog, tq, lower, upper].every(fin)) return refuse(A, 'estimate-not-finite');
    return { ok: true, analysis: A, model: cv.kind, response: L, estimate: x, se: x * seLog, seLog, level, df: fit.df,
      interval: { lower, upper, method: 'delta method on the log scale, t' }, rules: r, warnings: [],
      conventions: { ...RULE_TEXT, scale: 'the response must be on the scale the controls define (percent of control); the fitted plateaus are not assumed to be 0 and 100' } };
  }

  function acrossRuns(values, opts) {
    const A = 'ic50-across-runs', o = optionsOf(opts);
    if (!o) return refuse(A, 'bad-option');
    if (!Array.isArray(values)) return refuse(A, 'bad-data');
    if (!values.length) return refuse(A, 'too-few-values', { n: 0 });
    const miss = values.findIndex(isMissing);
    if (miss >= 0) return refuse(A, 'missing-values', { row: miss });
    const odd = values.findIndex(v => !fin(v));
    if (odd >= 0) return refuse(A, 'not-numeric', { row: odd });
    const neg = values.findIndex(v => !(v > 0));
    if (neg >= 0) return refuse(A, 'value-not-positive', { row: neg });
    if (o.unit == null) return refuse(A, 'unit-needed');
    if (typeof o.unit !== 'string' || !Object.hasOwn(UNITS, o.unit)) return refuse(A, 'unit-not-molar', { units: Object.keys(UNITS) });
    const level = o.level == null ? 0.95 : o.level;
    if (!(fin(level) && level > 0 && level < 1)) return refuse(A, 'bad-level');
    const warnings = [];
    if (o.runs != null) {
      if (!Array.isArray(o.runs) || o.runs.length !== values.length || o.runs.some(r => isMissing(r) || !['string', 'number', 'boolean'].includes(typeof r))) return refuse(A, 'bad-data', { option: 'runs' });
      const seen = new Set();
      for (const r of o.runs) { const k = String(r); if (seen.has(k)) return refuse(A, 'several-values-per-run', { run: k }); seen.add(k); }
    } else warnings.push('assumes_each_value_is_a_separate_run');
    const n = values.length, lg = values.map(Math.log10), l0 = lg[0];
    const mean = l0 + lg.reduce((s, v) => s + (v - l0), 0) / n;
    const pMean = 0 - (mean + UNITS[o.unit]), geometricMean = 10 ** mean; // 0 - x: never minus zero
    if (![mean, geometricMean].every(fin) || !(geometricMean > 0)) return refuse(A, 'estimate-not-finite');
    const out = { ok: true, analysis: A, n, unit: o.unit, geometricMean, level, pIC50: { mean: pMean, sd: null, sem: null, lower: null, upper: null }, interval: null, warnings,
      conventions: { mean: 'geometric mean: the mean is taken on the log scale', pIC50: 'minus log10 of the IC50 in mol/L; mean, SD (divisor n - 1) and SEM over runs', interval: 't limits on the log scale, over runs', unit: 'a run is the unit: one IC50 per run', digits: 'report 2 or 3 significant digits' } };
    if (n < 2) { warnings.push('one_run_no_spread'); return out; }
    const sd = Math.sqrt(lg.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (n - 1)), sem = sd / Math.sqrt(n), tq = dist.tInv(1 - (1 - level) / 2, n - 1);
    if (![sd, sem, tq].every(fin)) return refuse(A, 'estimate-not-finite');
    out.pIC50 = { mean: pMean, sd, sem, lower: pMean - tq * sem, upper: pMean + tq * sem };
    out.interval = { lower: 10 ** (mean - tq * sem), upper: 10 ** (mean + tq * sem), method: 't on the log scale' };
    if (!(fin(out.interval.lower) && fin(out.interval.upper) && out.interval.lower > 0)) return refuse(A, 'estimate-not-finite', { what: 'limits outside the number range' });
    if (sd === 0) warnings.push('all_runs_equal_no_spread');
    return out;
  }

  return Object.freeze({ rules, relative, absolute, acrossRuns });
}
