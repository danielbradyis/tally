// Tally engine, results: average bioequivalence from a 2 x 2 crossover (catalogue row 4.3; job stats-g4-s1, 10 Dec 2026).
// MIT, Copyright (c) 2026 Daniel Brady. A thin door: every number is paired.mjs xover's on natural logs (TA-G1-7; held in
// test/paired.test.mjs against statsmodels OLS with unit, period and treatment, and the stored case G1.crossover.1). This file adds
// only the comparison of xover's own 90% interval with the acceptance limits; it works out no statistic of its own.
//
//   createAbe(P).averageBioequivalence(groups, { first, limits })
// groups, first: as xover (two lists aligned by unit; first[i] 1 when unit i had group 2 first). Group 1 is the reference, group 2
//   the test: the ratio is the test's geometric mean over the reference's, from the model with unit, period and treatment.
// The 90% interval is the two one-sided tests at alpha 0.05 each (Schuirmann 1987): the ratio is shown to lie within the limits
//   exactly when this interval does.
// limits: [0.8, 1.25] by default (FDA 2001, Statistical Approaches to Establishing Bioequivalence, section VI; EMA 2010,
//   CPMP/EWP/QWP/1401/98 Rev. 1, section 4.1.8). Other limits [L, U] with 0 < L < 1 < U may be given (EMA's narrowed 90.00 to
//   111.11% for a narrow therapeutic index); the screens use the default only.
// decision: 'bioequivalent' when the interval, as percentages rounded to two decimals (EMA 2010, 4.1.8), lies within the limits,
//   the limits themselves included; else 'not_shown_bioequivalent'.
// Refusals { ok: false, analysis: 'average_bioequivalence', reason }: xover's own reasons unchanged (bad_order, needs_both_orders,
//   fewer_than_3_units, no_spread, the value checks) and bad_limits.
import { load as loadPaired } from './paired.mjs';

const ID = 'average_bioequivalence';
export const LIMITS = Object.freeze([0.8, 1.25]);
/* a proportion as a percent to two decimals, half up: toPrecision(12) first takes off the binary error of the product, so 1.24995 is 125.00%
   and 0.79995 is 80.00% (v * 10000 gives 12499.499999999998 and 7999.500000000001); only exact half-boundary values change (review round 1) */
export const pct = v => Math.round(Number((v * 100).toPrecision(12)) * 100) / 100;

export function createAbe(P) {
  function averageBioequivalence(groups, options = {}) {
    const o = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
    const lim = o.limits === undefined || o.limits === null ? LIMITS : o.limits;
    if (!Array.isArray(lim) || lim.length !== 2 || !lim.every(v => typeof v === 'number' && Number.isFinite(v)) || !(lim[0] > 0 && lim[0] < 1 && lim[1] > 1)) return { ok: false, analysis: ID, reason: 'bad_limits' };
    const x = P.xover(groups, { first: o.first, log: true });
    if (!x || x.ok !== true) return Object.assign({}, x, { analysis: ID, engine: 'xover' });
    const be = x.bioequivalence, limits = [pct(lim[0]), pct(lim[1])], ci = be.ci.map(pct);
    const inside = ci[0] >= limits[0] && ci[1] <= limits[1];
    return {
      ok: true, analysis: ID, scale: 'log', of: [1, 0],
      ratio: be.ratio, ci: be.ci.slice(), level: be.level, kind: 'ratio_of_geometric_means',
      limits: { lower: lim[0], upper: lim[1], source: lim === LIMITS ? 'fda_2001_ema_2010' : 'given' },
      percent: { ratio: pct(be.ratio), ci, limits },
      decision: inside ? 'bioequivalent' : 'not_shown_bioequivalent',
      groups: x.groups, withinUnit: x.withinUnit, period: x.period, checks: x.checks, counts: x.counts,
      crossover: { effect: x.effect, test: x.test },
    };
  }
  return { averageBioequivalence };
}

export function load(options = {}) {
  return loadPaired(options).then(createAbe);
}
