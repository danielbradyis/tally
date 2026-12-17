// Named post hoc tests after a one-way analysis of variance, catalogue 5.22: Ryan-Einot-Gabriel-Welsch Q (REGWQ),
// Student-Newman-Keuls (SNK), Duncan's multiple range test and Hochberg's GT2.
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Step-down range tests. The k means are put in order. A set of p adjacent ordered means is tested by
//     q = (largest - smallest) / sqrt(MSE / n)
//   against the studentised range for p means and the error df, at the level alpha_p of the method. Two means are
//   declared different only if every set of adjacent ordered means that holds both is rejected
//   (Einot and Gabriel 1975, JASA 70:574; Welsch 1977, JASA 72:566; Hsu 1996, Multiple Comparisons, chapter 4).
//     SNK     alpha_p = alpha                               (Newman 1939, Biometrika 31:20; Keuls 1952, Euphytica 1:112)
//     Duncan  alpha_p = 1 - (1 - alpha)^(p - 1)             (Duncan 1955, Biometrics 11:1)
//     REGWQ   alpha_p = 1 - (1 - alpha)^(p / k) for p < k - 1, alpha for p >= k - 1
//             (Ryan 1960, Psychol Bull 57:318; Einot and Gabriel 1975; Welsch 1977). The critical values are made
//             non-decreasing in p: on its own the value for p = k - 1 can fall below the one for p = k - 2.
//   Unequal group sizes: n is replaced by the harmonic mean of the group sizes; the error rate is then approximate
//   (it can exceed alpha when sizes differ much), a warning says so and no error control is claimed.
//   SNK controls the family-wise error rate only up to three groups, Duncan only for two: both always say so.
//   Hochberg GT2 (Hochberg 1974, J Multivariate Anal 4:224): |mean_i - mean_j| / sqrt(MSE (1/n_i + 1/n_j)) against the
//   studentised maximum modulus for k (k - 1) / 2 comparisons and the error df. Exact error control for any group
//   sizes (conservative when they differ); gives simultaneous intervals.
// createNamedPosthoc({ dist, mvt }): dist is engine/distributions/module/tally_dist.mjs (loaded), mvt is
// create(dist) from engine/distributions/module/tally_mvt.mjs (studentised range; its Dunnett integral with all
// correlations 0 is the studentised maximum modulus).
// Bad input gives { ok: false, analysis, reason }; nothing here throws on data or returns NaN.

export const NAMED_POSTHOC_METHODS = Object.freeze(['regwq', 'snk', 'duncan', 'gt2']);
const ANALYSIS = 'named_posthoc';
const MAX_GROUPS = 20; // 190 comparisons; the maximum modulus integral takes at most 200
const CONVENTIONS = Object.freeze({
  errorTerm: 'pooled within-group mean square of the one-way layout, df = values - groups',
  stepDown: 'two means differ only if every set of adjacent ordered means holding both is rejected',
  unequalN: 'step-down tests use the harmonic mean of the group sizes; GT2 uses each pair\'s own sizes',
  pAdjusted: 'the smallest alpha at which the pair would be declared different by this method (it does not depend on the alpha asked for); a pair is declared different when it is below alpha',
  difference: 'higher mean minus lower mean',
  units: 'every value must come from a different experimental unit; several values per unit are refused',
});

const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const lost = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
// A unit or a group is named by text, a number or true/false. Unit names are compared as text without the spaces
// around them, so 1 and '1', or 'A' and 'A ', are one unit.
const isName = u => typeof u === 'string' || typeof u === 'boolean' || isNum(u);
// 1 - (1 - p)^e without losing small p
const powerLevel = (p, e) => (p >= 1 ? 1 : -Math.expm1(e * Math.log1p(-p)));

export function createNamedPosthoc({ dist, mvt } = {}) {
  if (!dist || !mvt) throw new Error('createNamedPosthoc needs the distribution modules: createNamedPosthoc({ dist, mvt })');

  // P(max of m independent |z_i| / s > c), s^2 a chi-square over its df, shared by all
  function maximumModulusSf(c, m, df) {
    if (!isNum(c) || !Number.isInteger(m) || m < 1 || m > 200 || !isNum(df) || df <= 0) return null;
    if (c <= 0) return 1;
    const p = m === 1 ? 2 * dist.t_sf(c, df) : mvt.dunnett_sf(c, new Array(m).fill(0), df, 2);
    return isNum(p) ? Math.min(1, Math.max(0, p)) : null;
  }
  function maximumModulusQuantile(level, m, df) {
    const q = m === 1 ? dist.t_isf((1 - level) / 2, df) : mvt.dunnett_quantile(level, new Array(m).fill(0), df, 2);
    return isNum(q) ? q : null;
  }

  function readGroups(groups) {
    if (!Array.isArray(groups)) return refuse('groups_not_a_list');
    if (groups.length < 2) return refuse('too_few_groups', { groups: groups.length, needed: 2 });
    if (groups.length > MAX_GROUPS) return refuse('too_many_groups', { groups: groups.length, most: MAX_GROUPS });
    const out = [], names = new Set(), unitOwner = new Map();
    let allUnits = true;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (!g || typeof g !== 'object' || Array.isArray(g)) return refuse('groups_not_a_list');
      if (g.name !== undefined && g.name !== null && !isName(g.name)) return refuse('bad_group_name', { position: i + 1 });
      const name = g.name === undefined || g.name === null ? String(i + 1) : String(g.name);
      if (names.has(name)) return refuse('group_names_repeat', { group: name });
      names.add(name);
      if (!Array.isArray(g.values)) return refuse('values_not_numbers', { group: name });
      if (g.values.length === 0) return refuse('a_group_is_empty', { group: name });
      for (let q = 0; q < g.values.length; q++) if (!isNum(g.values[q])) return refuse('values_not_numbers', { group: name }); // an index loop: a hole in the list is not a number either
      if (g.units !== undefined && g.units !== null) {
        if (!Array.isArray(g.units) || g.units.length !== g.values.length) return refuse('unit_list_must_match_the_values', { group: name });
        if (g.units.some(lost)) return refuse('missing_values', { group: name, where: 'units' });
        if (!g.units.every(isName)) return refuse('bad_unit_list', { group: name });
        const own = new Set(g.units.map(u => String(u).trim()));
        if (own.size !== g.units.length) return refuse('several_values_per_unit_values_are_not_independent', { group: name, values: g.values.length, units: own.size });
        for (const u of own) {
          if (unitOwner.has(u)) return refuse('a_unit_is_in_more_than_one_group', { groups: [unitOwner.get(u), name] });
          unitOwner.set(u, name);
        }
      }
      else allUnits = false;
      out.push({ name, values: g.values });
    }
    return { ok: true, groups: out, allUnits };
  }

  function run(groups, options) {
    const opt = options && typeof options === 'object' ? options : {};
    const method = opt.method;
    if (!NAMED_POSTHOC_METHODS.includes(method)) return refuse('unknown_method', { known: [...NAMED_POSTHOC_METHODS] });
    const alpha = opt.alpha === undefined ? 0.05 : opt.alpha;
    if (!isNum(alpha) || alpha <= 0 || alpha >= 1) return refuse('bad_alpha');
    const read = readGroups(groups);
    if (!read.ok) return read;
    const k = read.groups.length;
    // Everything is worked out on the values divided by a power of two near the largest spread (exact), so that
    // squares of very large or very small values neither overflow nor vanish; means and MSE are scaled back.
    let big = 0;
    for (const g of read.groups) { let lo = Infinity, hi = -Infinity; for (const v of g.values) { if (v < lo) lo = v; if (v > hi) hi = v; } big = Math.max(big, hi / 2 - lo / 2); }
    const unit = big > 0 ? 2 ** Math.max(-1000, Math.min(1000, Math.floor(Math.log2(big)))) : 1;
    let N = 0, sse = 0, invN = 0;
    const stats = read.groups.map(g => {
      const n = g.values.length;
      // centred on the first value so that a large common offset costs no accuracy
      const c = g.values[0];
      let s = 0;
      for (const v of g.values) s += v / unit - c / unit;
      const centred = s / n; // (mean - c) / unit
      let ss = 0;
      for (const v of g.values) { const e = v / unit - c / unit - centred; ss += e * e; }
      N += n; sse += ss; invN += 1 / n;
      return { name: g.name, n, mean: c + centred * unit, scaled: c / unit + centred };
    });
    const df = N - k;
    if (df < 1) return refuse('too_few_values', { values: N, groups: k, needed: k + 1 });
    const mseScaled = sse / df, mse = mseScaled * unit * unit;
    if (!isNum(mseScaled) || !isNum(mse) || !stats.every(s => isNum(s.mean) && isNum(s.scaled))) return refuse('values_too_large');
    if (!(mseScaled > 0)) return refuse('no_spread_within_groups');
    if (!(mse > 0)) return refuse('spread_too_small_to_represent');
    const harmonicN = k / invN;
    const equalN = stats.every(s => s.n === stats[0].n);
    const sorted = [...stats].sort((a, b) => a.mean - b.mean || (a.name < b.name ? -1 : 1));
    for (const s of stats) delete s.scaled;
    const order = sorted.map(s => s.name);
    const warnings = [];
    if (!read.allUnits) warnings.push('assumes_each_value_is_a_separate_unit');
    const base = { ok: true, analysis: ANALYSIS, method, alpha, k, df, mse, harmonicN, groups: stats, order };

    if (method === 'gt2') {
      const m = k * (k - 1) / 2;
      const critical = maximumModulusQuantile(1 - alpha, m, df);
      if (critical === null) return refuse('could_not_compute', { step: 'maximum_modulus_quantile' });
      const comparisons = [];
      for (let i = 0; i < k - 1; i++) for (let j = i + 1; j < k; j++) {
        const lo = sorted[i], hi = sorted[j];
        const difference = hi.mean - lo.mean, se = Math.sqrt(mse * (1 / lo.n + 1 / hi.n)), statistic = difference / se;
        const p = maximumModulusSf(statistic, m, df);
        if (p === null) return refuse('could_not_compute', { step: 'maximum_modulus_tail' });
        comparisons.push({ low: lo.name, high: hi.name, difference, se, statistic, pAdjusted: p, ci: [difference - critical * se, difference + critical * se], different: p < alpha });
      }
      return { ...base, statistic: 'studentised_maximum_modulus', comparisonsInFamily: m, critical, level: 1 - alpha, comparisons, subsets: null,
        controlsFamilywiseError: true, warnings, conventions: CONVENTIONS };
    }

    // step-down range tests
    if (!equalN) warnings.push('unequal_group_sizes_harmonic_mean_used_error_rate_approximate');
    let controls = equalN; // with unequal sizes the harmonic-mean n makes the error rate approximate (it can exceed alpha)
    if (method === 'duncan' && k > 2) { controls = false; warnings.push('no_familywise_error_control'); }
    if (method === 'snk' && k > 3) { controls = false; warnings.push('no_familywise_error_control_beyond_three_groups'); }
    const exponent = p => (method === 'snk' ? 1 : method === 'duncan' ? p - 1 : (p >= k - 1 ? 1 : p / k)); // alpha_p = 1 - (1 - alpha)^exponent
    const toAlphaScale = (pRange, p) => { const e = exponent(p); return e === 1 ? pRange : powerLevel(pRange, 1 / e); };
    const seMean = Math.sqrt(mse / harmonicN);
    const spans = [];
    let top = -Infinity, topSpan = 0;
    for (let p = 2; p <= k; p++) {
      const level = powerLevel(alpha, exponent(p));
      const own = mvt.tukey_isf(level, p, df);
      if (!isNum(own)) return refuse('could_not_compute', { step: 'studentised_range_quantile', span: p });
      if (own >= top) { top = own; topSpan = p; }
      spans.push({ span: p, level, critical: top, criticalRange: top * seMean, raisedFromSpan: topSpan === p ? null : topSpan });
    }
    // every range of adjacent ordered means
    const range = Array.from({ length: k }, () => new Array(k).fill(null));
    for (let i = 0; i < k - 1; i++) for (let j = i + 1; j < k; j++) {
      const p = j - i + 1, difference = sorted[j].mean - sorted[i].mean, statistic = difference / seMean;
      const pRange = mvt.tukey_sf(statistic, p, df);
      if (!isNum(pRange)) return refuse('could_not_compute', { step: 'studentised_range_tail', span: p });
      // The critical value of a span is never below that of a narrower span, at any alpha. So the smallest alpha at
      // which this set is rejected is the largest, over every span up to its own, of the range p-value on that
      // span's alpha scale. (For SNK the set's own span always gives the largest.)
      let pSpanLevel = Math.min(1, toAlphaScale(pRange, p));
      if (method !== 'snk') for (let narrower = 2; narrower < p; narrower++) {
        const other = mvt.tukey_sf(statistic, narrower, df);
        if (!isNum(other)) return refuse('could_not_compute', { step: 'studentised_range_tail', span: narrower });
        pSpanLevel = Math.max(pSpanLevel, Math.min(1, toAlphaScale(other, narrower)));
      }
      range[i][j] = { difference, statistic, pRange, pSpanLevel };
    }
    const comparisons = [];
    for (let i = 0; i < k - 1; i++) for (let j = i + 1; j < k; j++) {
      let pAdjusted = 0;
      for (let a = 0; a <= i; a++) for (let b = j; b < k; b++) if (range[a][b].pSpanLevel > pAdjusted) pAdjusted = range[a][b].pSpanLevel;
      const r = range[i][j];
      comparisons.push({ low: sorted[i].name, high: sorted[j].name, span: j - i + 1, difference: r.difference, statistic: r.statistic,
        pRange: r.pRange, pSpanLevel: r.pSpanLevel, pAdjusted, different: pAdjusted < alpha });
    }
    // homogeneous subsets: the widest runs of ordered means whose ends are not declared different
    const isDifferent = (i, j) => comparisons.find(c => c.low === sorted[i].name && c.high === sorted[j].name).different;
    const subsets = [];
    let lastEnd = -1;
    for (let i = 0; i < k; i++) {
      let j = i;
      while (j + 1 < k && !isDifferent(i, j + 1)) j++;
      if (j > lastEnd) { subsets.push(order.slice(i, j + 1)); lastEnd = j; }
    }
    return { ...base, statistic: 'studentised_range', seMean, spans, comparisons, subsets, controlsFamilywiseError: controls, warnings, conventions: CONVENTIONS };
  }

  return Object.freeze({ run, maximumModulusSf, methods: NAMED_POSTHOC_METHODS, conventions: CONVENTIONS });
}
