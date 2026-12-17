// Equivalence by two one-sided tests (Schuirmann 1987) at the model level (TA-G1-15): on any
// estimate with a standard error and residual df from an lm fit (a coefficient, a linear
// function, a contrast of marginal means), and on one-sample and paired data through the
// intercept-only model. Same result shape as wrappers.tost (two-sample). No code taken.
//
//   const tl = createTostLm({ la, dist });
//   tl.estimate({ estimate, se, df }, { margin: [lo, hi], alpha, purpose, level })
//   tl.linear(fit, l, options)        // l: one coefficient per model column (emm.linear)
//   tl.contrast(row, options)         // a row of emm.contrast (unadjusted estimate, se, df)
//   tl.oneSample(x, options)          // mean of x against the margin
//   tl.paired(x, y, options)          // mean of x - y (pairs in order) against the margin
// The results module (results/tost.mjs, TA-G1-20) builds the report on these; this file stays
// at the model level (numbers only, labels are keys).
import { createLm } from './lm.mjs';
import { createEmm } from './emm.mjs';
import { TOST_LEVELS } from './wrappers.mjs';

const bad = message => { throw new TypeError('tost-lm: ' + message); };

export function createTostLm({ la, dist } = {}) {
  const lm = createLm({ la, dist }), emm = createEmm({ la, dist });
  const qT = (p, df) => (dist && dist.tInv && df > 0 ? dist.tInv(p, df) : NaN);
  const pUpperTail = (t, df) => { // P(T > t)
    if (!(dist && df > 0 && Number.isFinite(t))) return NaN;
    const q = dist.tTwoSided(t, df); return t >= 0 ? q / 2 : 1 - q / 2;
  };

  function estimate(e, options = {}) {
    const { margin, alpha = 0.05, purpose = 'clinical' } = options;
    if (!Array.isArray(margin) || margin.length !== 2 || !margin.every(Number.isFinite) || !(margin[0] < margin[1])) bad('margin must be [lower, upper] with lower below upper');
    if (!(alpha > 0 && alpha < 0.5)) bad('alpha must be between 0 and 0.5');
    if (!(purpose in TOST_LEVELS)) bad('purpose must be clinical, bioequivalence or other');
    const level = options.level ?? TOST_LEVELS[purpose];
    if (!(level > 0 && level < 1)) bad('a confidence level must be between 0 and 1');
    const { estimate: diff, se, df } = e;
    if (!Number.isFinite(diff)) bad('the estimate is not estimable');
    if (!(se > 0)) bad('the estimate has no spread, so the test cannot be done');
    if (!(df > 0)) bad('no residual degrees of freedom');
    const tLower = (diff - margin[0]) / se, tUpper = (diff - margin[1]) / se;
    const pLower = pUpperTail(tLower, df), pUpper = pUpperTail(-tUpper, df); // H0: diff <= lower; H0: diff >= upper
    const pTost = Math.max(pLower, pUpper);
    const ci = lv => { const q = qT(1 - (1 - lv) / 2, df); return [diff - q * se, diff + q * se]; };
    const c = ci(level), c90 = ci(0.90), c95 = ci(0.95), cA = ci(1 - 2 * alpha);
    return {
      diff, se, df, margin: margin.slice(), tLower, tUpper, pLower, pUpper, pTost, alpha, equivalent: pTost < alpha,
      ci: { level, lower: c[0], upper: c[1] }, ci90: { lower: c90[0], upper: c90[1] }, ci95: { lower: c95[0], upper: c95[1] },
      ciAlpha: { level: 1 - 2 * alpha, lower: cA[0], upper: cA[1], inside: cA[0] > margin[0] && cA[1] < margin[1] },
    };
  }

  const linear = (fit, l, options) => { const e = emm.linear(fit, l); if (!e.estimable) bad('the linear function is not estimable'); return estimate(e, options); };
  const contrast = (row, options) => { if (row.estimable === false) bad('the contrast is not estimable'); return estimate(row, options); };

  function oneSample(x, options = {}) {
    if (!Array.isArray(x) && !ArrayBuffer.isView(x)) bad('x must be a list of numbers');
    for (let i = 0; i < x.length; i++) if (typeof x[i] !== 'number' || !Number.isFinite(x[i])) bad('x must be finite numbers (item ' + (i + 1) + ')');
    if (x.length < 2) bad('at least two values are needed');
    const f = lm.fit({ response: 'y', terms: [] }, { y: Array.from(x) });
    const c = f.coef('(Intercept)');
    return { ...estimate({ estimate: c.estimate, se: c.se, df: f.dfResidual }, options), n: x.length, mean: c.estimate };
  }

  function paired(x, y, options = {}) {
    if (!x || !y || x.length !== y.length) bad('x and y must be pairs of the same length');
    for (const [v, name] of [[x, 'x'], [y, 'y']]) for (let i = 0; i < v.length; i++) if (typeof v[i] !== 'number' || !Number.isFinite(v[i])) bad(name + ' must be finite numbers (item ' + (i + 1) + ')');
    const d = Array.from(x, (v, i) => v - y[i]);
    const r = oneSample(d, options);
    return { ...r, pairs: d.length };
  }

  return { estimate, linear, contrast, oneSample, paired };
}
