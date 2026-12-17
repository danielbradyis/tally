// General likelihood-ratio test, significance in sigma, and observed (Fisher) information, catalogue 23.10.
// MIT, Copyright (c) 2026 Daniel Brady. Pure arithmetic on numbers the caller gives; it fits nothing.
//
// Likelihood-ratio test of two nested models (Wilks 1938, Ann Math Stat 9:60): with log-likelihoods l0 (smaller
// model, k0 parameters) and l1 (larger, k1 parameters) fitted by maximum likelihood to the same values,
//   statistic = 2 (l1 - l0),  df = k1 - k0,  P = Pr(chi-square(df) > statistic).
// The two models must be nested and fitted to the same data by full maximum likelihood (not restricted likelihood
// when their fixed effects differ): that is the caller's statement, and only what can be checked is checked
// (more parameters in the larger model, the same number of values when given, and a larger model that does not fit
// worse). The fitters' own tests (glm, mixed, ordinal compare) remain the route for their models; this is for any
// two log-likelihoods.
// Boundary (Chernoff 1954, Ann Math Stat 25:573; Self and Liang 1987, JASA 82:605): when one of the tested
// parameters is a variance (or a signal strength) whose null value 0 is the edge of what it can be, the reference
// is half chi-square(df - 1) and half chi-square(df) (chi-square(0) is the point 0): option boundary: true.
//
// Significance in sigma (Cowan, Cranmer, Gross and Vitells 2011, Eur Phys J C 71:1554, eq. 1): the number of
// standard deviations Z of a normal variable whose upper tail equals P, Z = Phi^-1(1 - P), one-sided; 5 sigma is
// P = 2.87e-7. The two-sided convention, Z = Phi^-1(1 - P / 2), is given on request (sides: 2). With one
// parameter on its boundary Z = sqrt(statistic). The test reports sigma by the one-sided convention.
//
// Observed information (not the expected, Fisher, information: Efron and Hinkley 1978, Biometrika 65:457): minus
// the matrix of second derivatives of a log-likelihood at given parameter values. At the maximum its inverse is the
// large-sample covariance of the estimates. Second derivatives are central differences with one Richardson step.
// The step of each parameter is found from the likelihood itself, not from the size of the value: the distance at
// which the log-likelihood has changed by about 1/512 (a sixteenth of a standard error at a maximum), shrunk when a
// point falls where the likelihood does not exist, or taken from the caller's `scale`. A direction in which the
// log-likelihood does not change beyond rounding has no information: it is reported as 0 with the warning
// curvature_not_distinguishable_from_rounding and no covariance, never as a standard error. The steps used are
// returned; derivatives_not_accurate is warned when two step sizes disagree by more than 1e-5.
//
//   const lr = createLrTest({ dist });                       // dist: chi2Sf, normInv, normSf
//   lr.test({ logLik, npar, n }, { logLik, npar, n }, { boundary })
//   lr.sequence([model, model, ...], { boundary })           // each model against the one before
//   lr.sigmaFromP(p, { sides })   lr.pFromSigma(z, { sides })
//   lr.information(logLik, theta, { names, scale })          // logLik: a function of the parameter array
// Bad input gives { ok: false, analysis, reason }; nothing here throws or returns NaN.

const TEST = 'likelihood-ratio-test', SEQ = 'likelihood-ratio-sequence', SIG = 'significance', INFO = 'observed-information';
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
// Reads the named fields once, into a plain object; null when the object cannot be read (a getter that throws).
const read = (o, keys) => { if (!o || typeof o !== 'object') return null; try { const out = {}; for (const k of keys) out[k] = o[k]; return out; } catch { return null; } };
const modelOf = m => { const r = read(m, ['logLik', 'npar', 'n']); return r && fin(r.logLik) && Number.isInteger(r.npar) && r.npar >= 0 /* a model with no free parameter (an offset-only or fixed null model) is a model */ && (r.n == null || (Number.isInteger(r.n) && r.n >= 1)) ? r : null; };
const optionsRead = (o, keys) => (o == null ? Object.fromEntries(keys.map(k => [k, undefined])) : Array.isArray(o) ? null : read(o, keys));
// A plain copy of an array, or null when it is not an array or cannot be read (an element that throws).
const copyArray = a => { try { return Array.isArray(a) ? Array.from(a) : null; } catch { return null; } };
const EPS = 2 ** -52;

export function createLrTest({ dist } = {}) {
  if (!dist || typeof dist.chi2Sf !== 'function' || typeof dist.normInv !== 'function' || typeof dist.normSf !== 'function') throw new Error('createLrTest needs the distributions: createLrTest({ dist })');

  // sigma for an upper-tail probability, or null when it is not a finite number (P of 0 or 1)
  const zOf = p => { if (!(p > 0 && p < 1)) return null; const z = p === 0.5 ? 0 : -dist.normInv(p); return fin(z) ? z : null; };

  function compare(small0, big0, boundary, analysis) {
    const small = modelOf(small0), big = modelOf(big0);
    if (!small || !big) return refuse(analysis, 'bad-model');
    if (small.n != null && big.n != null && small.n !== big.n) return refuse(analysis, 'different-data', { n: [small.n, big.n] });
    const df = big.npar - small.npar;
    if (!(df >= 1)) return refuse(analysis, 'not-nested', { npar: [small.npar, big.npar] });
    const raw = 2 * (big.logLik - small.logLik);
    if (!fin(raw)) return refuse(analysis, 'bad-model');
    // the larger model cannot fit worse: beyond rounding, the two are not nested or one fit did not reach its maximum
    if (raw < -1e-8 * (1 + Math.abs(big.logLik) + Math.abs(small.logLik))) return refuse(analysis, 'smaller-model-fits-better', { statistic: raw });
    const statistic = Math.max(0, raw);
    const tail = k => (k === 0 ? (statistic <= 0 ? 1 : 0) : dist.chi2Sf(statistic, k));
    const p = boundary ? 0.5 * tail(df - 1) + 0.5 * tail(df) : tail(df);
    if (!fin(p)) return refuse(analysis, 'estimate-not-finite');
    const warnings = [], n = small.n ?? big.n ?? null;
    if (small.n == null || big.n == null) warnings.push('number_of_values_not_given_same_data_assumed');
    if (n !== null && big.npar > n) warnings.push('more_parameters_than_values');
    // one parameter on its boundary: Z = sqrt(statistic) exactly (Cowan et al. 2011), also where P is 0 or 1 in a double
    const sigma = boundary && df === 1 ? Math.sqrt(statistic) : zOf(p);
    if (p === 0) warnings.push('p_below_number_range');
    if (p === 1 && sigma === null) warnings.push('p_of_one_has_no_finite_sigma');
    return { ok: true, statistic, df, p, sigma, sigmaSides: 1, boundary: !!boundary, n, logLik: { small: small.logLik, big: big.logLik }, npar: { small: small.npar, big: big.npar }, warnings };
  }
  const CONVENTIONS = Object.freeze({
    statistic: 'twice the difference of the two maximised log-likelihoods',
    reference: 'chi-square with df = the number of extra parameters; with boundary: true (exactly one tested parameter on its boundary, no other parameter on a boundary), half chi-square(df - 1) and half chi-square(df)',
    sigma: 'one-sided: the normal deviate whose upper tail is P',
    needs: 'nested models, the same values, full maximum likelihood (not restricted likelihood, REML, when the fixed effects differ): stated by the caller, not checkable here',
  });

  function test(small, big, opts) {
    const o = optionsRead(opts, ['boundary']);
    if (!o || (o.boundary != null && typeof o.boundary !== 'boolean')) return refuse(TEST, 'bad-option');
    const r = compare(small, big, o.boundary === true, TEST);
    return r.ok ? { ok: true, analysis: TEST, ...r, ok: true, conventions: CONVENTIONS } : r;
  }

  function sequence(models0, opts) {
    let models = models0;
    const o = optionsRead(opts, ['boundary']);
    if (!o || (o.boundary != null && typeof o.boundary !== 'boolean')) return refuse(SEQ, 'bad-option');
    models = copyArray(models);
    if (!models) return refuse(SEQ, 'bad-model');
    if (models.length < 2) return refuse(SEQ, 'too-few-models');
    const steps = [];
    for (let i = 1; i < models.length; i++) {
      const r = compare(models[i - 1], models[i], o.boundary === true, SEQ);
      if (!r.ok) return { ...r, step: i };
      const { ok, ...rest } = r; steps.push({ step: i, ...rest });
    }
    return { ok: true, analysis: SEQ, steps, conventions: CONVENTIONS };
  }

  const sidesOf = o => (o.sides == null ? 1 : o.sides);
  function sigmaFromP(p, opts) {
    const o = optionsRead(opts, ['sides']);
    if (!o || ![1, 2].includes(sidesOf(o))) return refuse(SIG, 'bad-option');
    if (!(fin(p) && p >= 0 && p <= 1)) return refuse(SIG, 'bad-p');
    const sides = sidesOf(o), tail = sides === 2 ? p / 2 : p, warnings = [];
    let sigma = zOf(tail);
    if (p === 0 || (p > 0 && tail === 0)) warnings.push('p_below_number_range');
    if (sides === 2 && p === 1) sigma = 0;
    else if (p === 1) warnings.push('p_of_one_has_no_finite_sigma');
    return { ok: true, analysis: SIG, p, sigma, sides, warnings, conventions: { sigma: sides === 1 ? 'one-sided: the normal deviate whose upper tail is P' : 'two-sided: the normal deviate whose two tails together are P' } };
  }
  function pFromSigma(z, opts) {
    const o = optionsRead(opts, ['sides']);
    if (!o || ![1, 2].includes(sidesOf(o))) return refuse(SIG, 'bad-option');
    const sides = sidesOf(o);
    if (!fin(z) || (sides === 2 && z < 0)) return refuse(SIG, 'bad-sigma');
    const p = sides * dist.normSf(z);
    if (!fin(p)) return refuse(SIG, 'estimate-not-finite');
    return { ok: true, analysis: SIG, sigma: z, p: Math.min(1, p), sides, warnings: p === 0 ? ['p_below_number_range'] : [], conventions: { sigma: sides === 1 ? 'one-sided: the upper tail of the normal beyond sigma' : 'two-sided: both tails of the normal beyond sigma' } };
  }

  function information(logLik, theta0, opts) {
    const o = optionsRead(opts, ['names', 'scale']);
    if (typeof logLik !== 'function') return refuse(INFO, 'bad-function');
    const theta = copyArray(theta0);
    if (!theta || !theta.length || !theta.every(fin)) return refuse(INFO, 'bad-parameters');
    const k = theta.length;
    if (!o) return refuse(INFO, 'bad-option');
    if (o.names != null) { o.names = copyArray(o.names); if (!o.names || o.names.length !== k || o.names.some(v => typeof v !== 'string') || new Set(o.names).size !== k) return refuse(INFO, 'bad-option', { option: 'names' }); }
    if (o.scale != null) { o.scale = copyArray(o.scale); if (!o.scale || o.scale.length !== k || !o.scale.every(v => fin(v) && v > 0)) return refuse(INFO, 'bad-option', { option: 'scale' }); }
    const names = o.names || theta.map((_, i) => 'theta' + (i + 1));
    const f = th => { let v; try { v = logLik(th.slice()); } catch { v = NaN; } return fin(v) ? v : NaN; };
    const f0 = f(theta);
    if (!fin(f0)) return refuse(INFO, 'log-likelihood-not-finite', { at: 'the parameter values given' });
    const at = (i, a, j, b) => { const th = theta.slice(); th[i] += a; if (j !== undefined) th[j] += b; return f(th); };
    // rounding in a difference of log-likelihoods, and the change the step aims for (larger when the log-likelihood is huge)
    const noise = 64 * EPS * (Math.abs(f0) + 1), target = Math.max(1 / 512, 1e7 * EPS * (Math.abs(f0) + 1));
    const drop = (i, h) => { const a = at(i, h), b = at(i, -h); return fin(a) && fin(b) ? Math.abs(f0 - (a + b) / 2) : NaN; };
    // the step of parameter i: { h, flat } or null when no step, however small, stays where the likelihood exists
    function stepOf(i) {
      let h = o.scale ? o.scale[i] / 16 : Math.abs(theta[i]) > 0 ? 1e-3 * Math.abs(theta[i]) : 1e-3, d = drop(i, h);
      for (let t = 0; t < 200 && !fin(d); t++) { h /= 2; if (theta[i] + h === theta[i]) return null; d = drop(i, h); } // a step too small to move the value is no step
      if (!fin(d) || !(h > 0) || theta[i] + h === theta[i]) return null;
      if (o.scale) return { h, flat: !(d > noise) };
      let grown = 0;
      for (let it = 0; it < 60; it++) {
        if (!(d > noise)) { // no change beyond rounding: look further out, a limited number of times
          if (grown++ >= 25) return { h, flat: true };
          const d2 = drop(i, h * 8); if (!fin(d2)) return { h, flat: true };
          h *= 8; d = d2; continue;
        }
        if (d >= target / 4 && d <= target * 4) break;
        const h2 = h * Math.min(64, Math.max(1 / 64, Math.sqrt(target / d))), d2 = drop(i, h2);
        if (!fin(d2)) { if (h2 > h) break; h /= 2; d = drop(i, h); if (!fin(d)) return null; continue; }
        h = h2; d = d2;
      }
      return { h, flat: !(d > noise) };
    }
    const steps = [];
    for (let i = 0; i < k; i++) { const st = stepOf(i); if (!st) return refuse(INFO, 'log-likelihood-not-finite', { at: 'every point tried near the value', parameter: names[i] }); steps.push(st); }
    for (const st of steps) if (!fin(st.h)) { st.h = 1; st.flat = true; st.none = true; } // a step that left the number range: no information that way
    const h = steps.map(st => st.h);
    // central second differences at step factor s, and one Richardson step from two factors
    const second = (i, j, s) => (i === j
      ? (at(i, s * h[i]) - 2 * f0 + at(i, -s * h[i])) / (s * h[i] * s * h[i])
      : (at(i, s * h[i], j, s * h[j]) - at(i, s * h[i], j, -s * h[j]) - at(i, -s * h[i], j, s * h[j]) + at(i, -s * h[i], j, -s * h[j])) / (4 * s * h[i] * s * h[j]));
    const rich = (g, s) => (4 * g(s / 2) - g(s)) / 3;
    const H = Array.from({ length: k }, () => new Array(k).fill(0)), gradient = new Array(k).fill(0), warnings = [];
    let rough = false;
    for (let i = 0; i < k; i++) {
      gradient[i] = rich(s => (at(i, s * h[i]) - at(i, -s * h[i])) / (2 * s * h[i]), 1);
      if (!fin(gradient[i])) return refuse(INFO, 'log-likelihood-not-finite', { at: 'a point within one step of the value', parameter: names[i], step: h[i] });
      if (steps[i].flat) continue; // no information in this direction: its row and column stay 0
      for (let j = 0; j <= i; j++) {
        if (steps[j].flat) continue;
        let factor = 1, d = rich(s => second(i, j, s), factor);
        for (let t = 0; t < 8 && !fin(d); t++) { factor /= 2; d = rich(s => second(i, j, s), factor); } // an off-axis point outside the likelihood: come closer
        if (!fin(d)) return refuse(INFO, 'log-likelihood-not-finite', { at: 'a point within one step of the values', parameters: [names[i], names[j]], steps: [h[i], h[j]] });
        const finer = rich(s => second(i, j, s), factor / 2), size = i === j ? Math.abs(d) : Math.sqrt(Math.abs(H[j][j] * (rich(s => second(i, i, s), 1) || 0))) || Math.abs(d);
        if (fin(finer) && Math.abs(finer - d) > 1e-5 * size) rough = true;
        H[i][j] = d; H[j][i] = d;
      }
    }
    const info = H.map(r => r.map(v => (v === 0 ? 0 : -v)));
    if (!info.flat().every(fin)) return refuse(INFO, 'estimate-not-finite');
    const flat = steps.some(st => st.flat);
    if (flat) warnings.push('curvature_not_distinguishable_from_rounding');
    if (rough) warnings.push('derivatives_not_accurate');
    // inverse by Cholesky: exists only when the information is positive definite (a maximum)
    const L = info.map(r => r.slice()); let pd = !flat, ill = false;
    for (let j = 0; j < k && pd; j++) {
      let d = L[j][j]; for (let q = 0; q < j; q++) d -= L[j][q] * L[j][q];
      if (!(info[j][j] > 0) || !(d > 1e-12 * info[j][j])) { pd = false; break; }
      if (d < 1e-6 * info[j][j]) ill = true; // nearly collinear parameters: the inverse loses digits
      L[j][j] = Math.sqrt(d);
      for (let i = j + 1; i < k; i++) { let t = L[i][j]; for (let q = 0; q < j; q++) t -= L[i][q] * L[j][q]; L[i][j] = t / L[j][j]; }
    }
    let covariance = null, se = null;
    if (pd) {
      const solve = b => { const z = b.slice(); for (let i = 0; i < k; i++) { for (let q = 0; q < i; q++) z[i] -= L[i][q] * z[q]; z[i] /= L[i][i]; } for (let i = k - 1; i >= 0; i--) { for (let q = i + 1; q < k; q++) z[i] -= L[q][i] * z[q]; z[i] /= L[i][i]; } return z; };
      const cols = theta.map((_, j) => solve(theta.map((_, i) => (i === j ? 1 : 0))));
      covariance = theta.map((_, i) => cols.map(c => c[i]));
      if (covariance.flat().every(fin) && covariance.every((r, i) => r[i] > 0)) {
        se = Object.fromEntries(names.map((nm, i) => [nm, Math.sqrt(covariance[i][i])]));
        // at a maximum the gradient is zero: a slope worth more than a hundredth of a standard error says it is not one
        if (gradient.some((g, i) => Math.abs(g) * Math.sqrt(covariance[i][i]) > 0.01)) warnings.push('gradient_not_zero_not_at_a_maximum');
      } else { covariance = null; pd = false; }
    }
    if (!pd && !flat) warnings.push('information_not_positive_definite');
    if (pd && ill) warnings.push('information_ill_conditioned');
    return { ok: true, analysis: INFO, names, logLik: f0, gradient, information: info, positiveDefinite: pd, covariance, se, steps: steps.map(st => (st.none ? null : st.h)), warnings,
      conventions: { information: 'minus the second derivatives of the log-likelihood at the values given: the observed information, not the expected (Fisher) information', covariance: 'its inverse: the large-sample covariance of the estimates when the values are the maximum-likelihood estimates', derivatives: 'central differences with one Richardson step; each step is the distance at which the log-likelihood changes by about 1/512, or scale / 16 when a scale is given' } };
  }

  return Object.freeze({ test, sequence, sigmaFromP, pFromSigma, information });
}
