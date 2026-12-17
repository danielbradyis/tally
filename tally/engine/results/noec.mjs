// Tally engine, results (ecotoxicity): the NOEC (no observed effect concentration) and LOEC (lowest observed effect
// concentration) of a concentration-response test with a control. Catalogue 18.17 (26 Nov 2026), beside ECx
// (engine/nls, results doseresponse). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from OECD (2006) Current
// approaches in the statistical analysis of ecotoxicity data: a guidance to application (Series on Testing and
// Assessment No. 54), Dunnett (1955, J. Am. Stat. Assoc. 50:1096) and Jonckheere (1954, Biometrika 41:133).
//
// Definitions (OECD): LOEC = the lowest tested concentration whose response differs significantly from the control;
// NOEC = the tested concentration next below the LOEC. Three outcomes (`status`):
//   'between_tested_concentrations'           noec and loec are both tested concentrations
//   'below_lowest_tested_concentration'       the lowest concentration already differs: noec null, loec the lowest
//   'no_effect_at_any_tested_concentration'   nothing differs: noec the highest tested concentration, loec null
// The unit is the replicate vessel (tank, beaker, pot, plate), never the organism: with `vessels` each group is
// reduced to its vessel means and n is the number of vessels. Without `vessels` every value is taken as one vessel
// and the result warns 'no_vessels_given_each_value_taken_as_one_vessel'.
//
// options.method
//   'dunnett' (default)       one-way analysis of variance with pooled variance, then every concentration against the
//                             control with Dunnett's many-to-one adjustment (exact integral, tally_mvt.mjs). No
//                             assumption about the shape of the response. Also gives the smallest difference the test
//                             could have detected (`msd`, critical value times the standard error) for each concentration.
//                             OECD's second condition, that every concentration above the LOEC also shows an effect, is
//                             checked: if one does not, the result warns 'not_significant_above_loec' and lists them.
//   'jonckheere_step_down'    Jonckheere-Terpstra trend test over the control and all concentrations; while it is
//                             significant the highest concentration is taken as an effect and left out, and the test
//                             is repeated; the NOEC is the highest concentration left when the test is first not
//                             significant. Each step is at the full alpha (a closed sequence). Assumes the response
//                             moves in one direction as concentration rises; if the group means do not, the result
//                             warns 'means_not_in_one_direction_trend_assumption_in_doubt'. Two-sided: a step is
//                             significant in either direction; if significant steps point in different directions
//                             the result warns 'trend_changes_direction_between_steps'.
//   Williams' test is not built: no free reference to match (docs/jobs/partly-pick-13/PICK.md, row 18.17).
// options.direction  'two-sided' (default) | 'decrease' | 'increase': the direction of harm, fixed before the data are
//                    seen; one-sided tests look only for that direction.
// options.alpha      0.05 by default (0 < alpha <= 0.5).
// options.trend      { method, B, seed } passed to the Jonckheere test (ranks/trend.mjs: exact without ties, seeded
//                    Monte Carlo with ties, normal approximation when large).
// input: [{ concentration, values, vessels? }, ...] in any order; exactly one group at concentration 0 (the control).
//
// Every result carries the standard cautions (`notes`): OECD's guidance prefers a concentration-response model (ECx)
// to the NOEC; the NOEC can only be one of the tested concentrations and depends on their spacing and on the number
// of vessels; "not significantly different" is not "no effect".
// Refusals { ok: false, analysis: 'noec', reason }: groups_missing, fewer_than_2_groups, group_not_an_object,
// bad_concentration, concentration_repeated, no_control_group, more_than_one_control_group, values_missing, no_values,
// missing_values, values_not_numbers, values_too_large, vessels_in_some_groups_only, vessels_length_differs,
// vessel_missing, fewer_than_2_vessels_in_a_group, no_spread, bad_method, bad_direction, bad_alpha,
// trend_test_<reason>, not_computable. No result holds NaN or Infinity; nothing throws on bad data.
//   const N = await load();   N.noec(groups, { method, direction, alpha })
import { load as loadMvt, dunnett_lambdas } from '../distributions/module/tally_mvt.mjs';
import { jonckheere } from '../ranks/trend.mjs';
import { loadDist as loadRanksDist } from '../ranks/core.mjs';

const A = 'noec', METHODS = ['dunnett', 'jonckheere_step_down'], DIRECTIONS = ['two-sided', 'decrease', 'increase'];
const MAX_SIZE = 1e150;
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const NOTES = ['oecd_guidance_prefers_ecx_to_noec', 'noec_is_a_tested_concentration_and_depends_on_spacing_and_replication', 'not_significant_does_not_mean_no_effect'];

// One group -> its units (vessel means, or the values themselves) or a refusal reason.
function readGroup(g, useVessels) {
  if (!isList(g.values)) return { reason: 'values_missing' };
  const v = Array.from(g.values);
  if (!v.length) return { reason: 'no_values' };
  if (v.some(isMissing)) return { reason: 'missing_values' };
  if (v.some(y => !fin(y))) return { reason: 'values_not_numbers' };
  if (v.some(y => Math.abs(y) > MAX_SIZE)) return { reason: 'values_too_large' };
  if (!useVessels) return { x: v, values: v.length };
  const h = g.vessels !== undefined && g.vessels !== null ? g.vessels : g.holders;
  if (!isList(h) || h.length !== v.length) return { reason: 'vessels_length_differs' };
  const by = new Map();
  for (let i = 0; i < v.length; i++) {
    if (isMissing(h[i]) || h[i] === '') return { reason: 'vessel_missing' };
    const key = typeof h[i] + ':' + String(h[i]);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(v[i]);
  }
  return { x: [...by.values()].map(a => a.reduce((s, y) => s + y, 0) / a.length), values: v.length };
}
const meanOf = a => { const c = a[0]; return c + a.reduce((s, y) => s + (y - c), 0) / a.length; };   // centred on the first value: keeps digits of close values
const ssOf = (a, m) => a.reduce((s, y) => s + (y - m) * (y - m), 0);

export function createNoec({ mvt }) {
  function noec(input, options = {}) {
    const o = options || {};
    if (!isList(input)) return refuse('groups_missing');
    const raw = Array.from(input);
    if (raw.length < 2) return refuse('fewer_than_2_groups');
    if (raw.some(g => g === null || typeof g !== 'object' || isList(g))) return refuse('group_not_an_object');
    const method = o.method === undefined || o.method === null ? 'dunnett' : o.method;
    if (!METHODS.includes(method)) return refuse('bad_method', { allowed: METHODS });
    const direction = o.direction === undefined || o.direction === null ? 'two-sided' : o.direction;
    if (!DIRECTIONS.includes(direction)) return refuse('bad_direction', { allowed: DIRECTIONS });
    const alpha = o.alpha === undefined || o.alpha === null ? 0.05 : o.alpha;
    if (!(fin(alpha) && alpha > 0 && alpha <= 0.5)) return refuse('bad_alpha');
    if (raw.some(g => !(fin(g.concentration) && g.concentration >= 0))) return refuse('bad_concentration');
    const sorted = raw.slice().sort((a, b) => a.concentration - b.concentration);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].concentration === sorted[i - 1].concentration) return refuse(sorted[i].concentration === 0 ? 'more_than_one_control_group' : 'concentration_repeated', { concentration: sorted[i].concentration });
    if (sorted[0].concentration !== 0) return refuse('no_control_group');
    const has = g => (g.vessels !== undefined && g.vessels !== null) || (g.holders !== undefined && g.holders !== null);
    const useVessels = sorted.some(has);
    if (useVessels && !sorted.every(has)) return refuse('vessels_in_some_groups_only');
    const groups = [];
    for (const g of sorted) {
      const q = readGroup(g, useVessels);
      if (q.reason) return refuse(q.reason, { concentration: g.concentration });
      const mean = meanOf(q.x);
      groups.push({ concentration: g.concentration, x: q.x, n: q.x.length, values: q.values, mean, ss: ssOf(q.x, mean) });
    }
    if (groups.some(g => g.n < 2)) return refuse('fewer_than_2_vessels_in_a_group', { concentration: groups.find(g => g.n < 2).concentration, unit: useVessels ? 'vessel_means' : 'values' });
    const k = groups.length, m = k - 1, N = groups.reduce((s, g) => s + g.n, 0), control = groups[0], concs = groups.slice(1).map(g => g.concentration);
    const warnings = [];
    if (!useVessels) warnings.push('no_vessels_given_each_value_taken_as_one_vessel');
    const pct = (v, base = control.mean) => { const q = base !== 0 ? 100 * v / base : NaN; return fin(q) ? q : null; };
    const row = g => ({ concentration: g.concentration, n: g.n, mean: g.mean, sd: Math.sqrt(g.ss / (g.n - 1)) });
    const head = { ok: true, analysis: A, method, direction, alpha, unit: useVessels ? 'vessel_means' : 'values',
      counts: { groups: k, concentrations: m, units: N, values: groups.reduce((s, g) => s + g.values, 0) } };
    // index of the lowest concentration with an effect (m: none) -> noec, loec, status
    const decide = i => ({ noec: i === 0 ? null : concs[i - 1], loec: i === m ? null : concs[i],
      status: i === m ? 'no_effect_at_any_tested_concentration' : i === 0 ? 'below_lowest_tested_concentration' : 'between_tested_concentrations' });

    if (method === 'dunnett') {
      const df = N - k, mse = groups.reduce((s, g) => s + g.ss, 0) / df;
      if (!fin(mse)) return refuse('not_computable');
      if (!(mse > 0)) return refuse('no_spread');
      const lam = dunnett_lambdas(control.n, groups.slice(1).map(g => g.n)), sides = direction === 'two-sided' ? 2 : 1;
      const alt = direction === 'two-sided' ? 'two-sided' : direction === 'increase' ? 'greater' : 'less';
      const se = groups.slice(1).map(g => Math.sqrt(mse * (1 / g.n + 1 / control.n)));
      const t = groups.slice(1).map((g, i) => (g.mean - control.mean) / se[i]);
      const p = mvt.dunnett_adjust(t, lam, df, alt), critical = mvt.dunnett_quantile(1 - alpha, lam, df, sides);
      if (!p || !p.every(v => fin(v) && v >= 0 && v <= 1) || !fin(critical)) return refuse('not_computable');
      const rows = groups.slice(1).map((g, i) => {
        const msd = critical * se[i];
        return { ...row(g), difference: g.mean - control.mean, percentOfControl: pct(g.mean), se: se[i], t: t[i], p: p[i],
          significant: p[i] < alpha, msd, msdPercentOfControl: pct(msd, Math.abs(control.mean)) };
      });
      const first = rows.findIndex(r => r.significant), i = first < 0 ? m : first, d = decide(i);
      const above = rows.slice(i + 1).filter(r => !r.significant).map(r => r.concentration);
      if (above.length) warnings.push('not_significant_above_loec');
      const sig = rows.filter(r => r.significant);
      if (sig.some(r => r.t > 0) && sig.some(r => r.t < 0)) warnings.push('effects_in_both_directions');
      return { ...head, ...d, ...(above.length ? { notSignificantAboveLoec: above } : {}), control: row(control), concentrations: rows,
        test: { name: 'dunnett', df, mse, critical, sides, adjustment: 'single_step_many_to_one', p: 'exact_integral' },
        notes: [...NOTES, 'assumes_normal_values_and_equal_variances'], warnings };
    }

    // step-down Jonckheere-Terpstra
    const key = direction === 'two-sided' ? 'p' : direction === 'decrease' ? 'pLess' : 'pGreater', steps = [];
    let left = k;
    while (left >= 2) {
      let r;
      try { r = jonckheere(groups.slice(0, left).map(g => g.x), o.trend && typeof o.trend === 'object' ? o.trend : {}); }
      catch (e) { return refuse('trend_test_' + (e && typeof e.code === 'string' ? e.code : e && typeof e.message === 'string' && /^[a-z_]+$/.test(e.message) ? e.message : 'failed')); }
      const pv = r[key];
      if (!(fin(pv) && pv >= 0 && pv <= 1)) return refuse('not_computable');
      const step = { step: steps.length + 1, highestConcentration: groups[left - 1].concentration, groups: left, statistic: r.statistic, expected: r.mean,
        trend: r.statistic > r.mean ? 'rises' : r.statistic < r.mean ? 'falls' : 'none', p: pv, pMethod: r.method, significant: pv < alpha };
      if (r.method === 'montecarlo') {
        step.mcse = direction === 'two-sided' ? r.mcse : Math.sqrt(pv * (1 - pv) / r.B);   // the standard error of this tail's estimate
        if (Math.abs(pv - alpha) < 3 * step.mcse && !warnings.includes('monte_carlo_p_close_to_alpha')) warnings.push('monte_carlo_p_close_to_alpha');
      }
      steps.push(step);
      if (!step.significant) break;
      left--;
    }
    const i = steps[steps.length - 1].significant ? 0 : left - 1, d = decide(i);
    const hit = steps.filter(q => q.significant);
    if (hit.some(q => q.trend === 'rises') && hit.some(q => q.trend === 'falls')) warnings.push('trend_changes_direction_between_steps');
    const diffs = groups.slice(1).map((g, j) => g.mean - groups[j].mean);
    if (diffs.some(v => v > 0) && diffs.some(v => v < 0)) warnings.push('means_not_in_one_direction_trend_assumption_in_doubt');
    return { ...head, ...d, control: row(control),
      concentrations: groups.slice(1).map((g, j) => ({ ...row(g), difference: g.mean - control.mean, percentOfControl: pct(g.mean), effect: j >= i })),
      steps, test: { name: 'jonckheere_terpstra_step_down', alphaAtEachStep: alpha },
      notes: [...NOTES, 'assumes_response_moves_in_one_direction_with_concentration'], warnings };
  }
  return { noec };
}

let pending = null;
/** Loads the distributions module once; options.distBytes: its WebAssembly bytes (the browser passes them). */
export function load(options = {}) {
  const src = (options || {}).distBytes;
  if (!pending) pending = Promise.all([loadMvt(src), loadRanksDist(src)]).then(([mvt]) => createNoec({ mvt })).catch(e => { pending = null; throw e; });
  return pending;
}
