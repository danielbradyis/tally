// Simulated data generators, catalogue 26.5, part (a): nested data and repeated measurements with chosen variance
// components (26 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, written from the textbook models named
// below; tested in test/generatenested.test.mjs against NumPy and SciPy (docs/jobs/generators/refs_nested.py).
// For planning and simulation only: generated values are never mixed with measured data by this file.
//
//   const N = await load();             // or createGenerateNested({ dist }) with the loaded distributions module
//   N.generateNested({ groups: [{ name, mean }], levels: [{ name, count, sd }, ...], seed })
//   N.generateRepeated({ groups: [{ name, n, means: [one per time] }], times, sdBetween, sdWithin, structure, rho, seed })
//
// generateNested: a balanced, fully nested random-effects model (Searle, Casella and McCulloch 1992, Variance
//   Components, ch. 4). levels run from the top unit down to the single measurement, for example
//   [{ name: 'cage', count: 6, sd: 2 }, { name: 'animal', count: 4, sd: 1 }, { name: 'measurement', count: 3, sd: 0.5 }]:
//   6 cages in every group, 4 animals in every cage, 3 measurements of every animal.
//     value = group mean + a(cage) + b(animal) + e(measurement),   each effect normal, mean 0, its own sd, independent.
//   The sd of the last level is the residual sd. Every unit has its own number over the whole data set (cage 1 of the
//   second group is never also called cage 1 of the first), so the nesting can be read from the columns alone.
//   The experimental unit is the top level: unit.n is groups x count of the first level, never the number of rows.
// generateRepeated: every subject measured at every time, a random intercept per subject plus a within-subject error
//   (Diggle, Heagerty, Liang and Zeger 2002, Analysis of Longitudinal Data, ch. 4 and 5):
//     value = mean of the group at that time + b(subject) + e(subject, time),   b normal sd sdBetween,
//   structure 'compound' (default): e independent normal sd sdWithin, so any two times of one subject correlate
//     sdBetween^2 / (sdBetween^2 + sdWithin^2);
//   structure 'ar1': e a stationary first-order autoregressive series, variance sdWithin^2, correlation rho^lag
//     (e1 = sdWithin w1, e_t = rho e_(t-1) + sdWithin sqrt(1 - rho^2) w_t), for equally spaced times.
//   The experimental unit is the subject: unit.n is the number of subjects, never the number of rows.
// Not generated here: unequal counts, crossed factors, random slopes, missing visits.
//
// Method: inversion, as generate.mjs: every normal effect is sd z(u), u one 53-bit uniform of rng.mjs in order
// (u = 0 is taken as 2^-54). Streams: nested, group g (from 0) and level l (from 0) use stream 6000 + g x (number
// of levels) + l; repeated, group g uses stream 4000 + 2g for the subjects and 4000 + 2g + 1 for the errors (subject
// by subject, time by time). So a group never changes when another group does, and the same seed gives the same
// values in every engine. Every generator of 26.5 has its own block of streams (generate and generateGroups 0 upward,
// correlated 1000, yes/no 1100, survival 2000, repeated 4000, nested 6000; generatestreams.mjs), so one seed used in two generators
// gives unrelated values (review 26 Nov 2026, finding 8); generate() called with a stream of 1000 or more can meet them.
// ar1 correlates by position: numeric times that are not equally spaced are refused; times given as words are taken
// as equally spaced (finding 9).
// Refusals { ok: false, analysis, reason }; nothing here throws on bad input or returns NaN or Infinity.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { GENERATOR } from './rng.mjs';
import { streamWalker, STREAM_BASE_NESTED, STREAM_BASE_REPEATED } from './generatestreams.mjs';
export { STREAM_BASE_NESTED, STREAM_BASE_REPEATED };

const N_MAX = 1000000, GROUPS_MAX = 1000, LEVELS_MAX = 5, TIMES_MAX = 1000, U_MIN = 2 ** -54, TWO32 = 4294967296;
const CONVENTIONS = Object.freeze({
  method: 'inverse normal CDF of one seeded uniform per random effect, in order',
  unit: 'the experimental unit is the top level (nested) or the subject (repeated): unit.n counts those, never the rows',
  ids: 'every unit has its own number over the whole data set',
  sameEverywhere: 'the same seed gives the same values in every engine',
  streams: 'nested data use streams 6000 upward and repeated measurements 4000 upward of the seed, apart from every other generator, so one seed used in two generators gives unrelated values; generate called with a stream of 1000 or more can meet them',
  ar1: 'ar1 correlates by position and needs equally spaced times: numeric times with unequal steps are refused, times given as words are taken as equally spaced',
  use: 'for planning and simulation only',
  limits: 'balanced designs only; at most 1,000,000 rows, 1000 groups, 5 levels, 1000 times; no random slopes, crossed factors or missing visits',
});
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};
const seedOk = s => Number.isInteger(s) && s >= 0 && s < TWO32;

export function createGenerateNested({ dist }) {
  const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
  const normal = rng => { const u = rng.uniform(); return dist.norm_quantile(u > 0 ? u : U_MIN); };

  function groupNames(A, groups, check) {
    if (!Array.isArray(groups) || !groups.length) return refuse(A, 'groups_missing');
    if (groups.length > GROUPS_MAX) return refuse(A, 'too_many_groups', { detail: { allowed: GROUPS_MAX } });
    const names = [];
    for (const g of groups) {
      if (!g || typeof g !== 'object') return refuse(A, 'bad_group');
      const name = label(g.name);
      if (name === null) return refuse(A, 'group_without_name');
      if (names.includes(name)) return refuse(A, 'group_named_twice', { detail: { group: name } });
      const bad = check(g, name); if (bad) return bad;
      names.push(name);
    }
    return { ok: true, names };
  }

  function generateNested(input) {
    const A = 'generate_nested';
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    const { groups, levels, seed } = input;
    const gn = groupNames(A, groups, (g, name) => (isNum(g.mean) ? null : refuse(A, 'bad_mean', { detail: { group: name } })));
    if (!gn.ok) return gn;
    if (!Array.isArray(levels) || levels.length < 2) return refuse(A, 'levels_missing', { detail: 'at least two levels: the unit and what is measured inside it' });
    if (levels.length > LEVELS_MAX) return refuse(A, 'too_many_levels', { detail: { allowed: LEVELS_MAX } });
    const L = levels.length, names = [], counts = [], sds = [];
    let perGroup = 1;
    for (const lv of levels) {
      if (!lv || typeof lv !== 'object') return refuse(A, 'bad_level');
      const name = label(lv.name);
      if (name === null) return refuse(A, 'level_without_name');
      if (names.includes(name) || name === 'group' || name === 'value') return refuse(A, 'level_named_twice', { detail: { level: name } });
      if (!Number.isInteger(lv.count) || lv.count < 1 || lv.count > N_MAX) return refuse(A, 'bad_count', { detail: { level: name } });
      if (!isNum(lv.sd) || lv.sd < 0) return refuse(A, 'bad_sd', { detail: { level: name } });
      names.push(name); counts.push(lv.count); sds.push(lv.sd);
      perGroup *= lv.count;
      if (perGroup * groups.length > N_MAX) return refuse(A, 'total_n_too_large', { detail: { allowed: N_MAX } });
    }
    if (!seedOk(seed)) return refuse(A, 'bad_seed');
    const G = groups.length, rows = perGroup * G;
    const variances = sds.map(s => s * s), total = variances.reduce((a, b) => a + b, 0);
    if (!isNum(total)) return refuse(A, 'value_out_of_range');
    // unitsPerGroup[l]: units of level l in one group; inside[l]: rows inside one unit of level l
    const unitsPerGroup = [], inside = [];
    { let u = 1; for (let l = 0; l < L; l++) { u *= counts[l]; unitsPerGroup.push(u); } for (let l = 0; l < L; l++) inside.push(perGroup / unitsPerGroup[l]); }
    const columns = { group: new Array(rows) }, value = new Array(rows);
    for (const n of names) columns[n] = new Array(rows);
    const nextStream = streamWalker(seed, STREAM_BASE_NESTED);   // stream STREAM_BASE_NESTED + g L + l, in this order
    for (let g = 0; g < G; g++) {
      const base = g * perGroup, mean = groups[g].mean;
      for (let i = 0; i < perGroup; i++) { columns.group[base + i] = gn.names[g]; value[base + i] = mean; }
      for (let l = 0; l < L; l++) {
        const rng = nextStream(), col = columns[names[l]], firstId = g * unitsPerGroup[l] + 1;
        for (let k = 0; k < unitsPerGroup[l]; k++) {
          const effect = sds[l] * normal(rng), start = base + k * inside[l];   // the uniform is drawn even when sd is 0, so a changed sd never moves the others
          for (let i = 0; i < inside[l]; i++) { col[start + i] = firstId + k; value[start + i] += effect; }
        }
      }
    }
    if (!value.every(isNum)) return refuse(A, 'value_out_of_range');
    columns.value = value;
    let cum = 0;
    const levelOut = names.map((name, l) => {
      cum += variances[l];
      // two measurements that share this unit (and not the next level down) correlate by (variance down to this level) / total
      return { name, count: counts[l], sd: sds[l], variance: variances[l], units: unitsPerGroup[l] * G, correlationWithin: l === L - 1 ? 1 : total > 0 ? cum / total : 0 };
    });
    return { ok: true, analysis: A, seed, generator: GENERATOR, method: 'inverse_cdf', rows,
      groups: gn.names.map((name, g) => ({ name, mean: groups[g].mean, units: counts[0], rows: perGroup })), levels: levelOut,
      expected: { variance: total, sd: Math.sqrt(total) },
      unit: { level: names[0], perGroup: counts[0], n: counts[0] * G, rowsPerUnit: inside[0] },
      columns, conventions: CONVENTIONS };
  }

  function generateRepeated(input) {
    const A = 'generate_repeated';
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    const { groups, seed, sdBetween, sdWithin } = input;
    const structure = input.structure === undefined || input.structure === null ? 'compound' : input.structure;
    if (structure !== 'compound' && structure !== 'ar1') return refuse(A, 'unknown_structure', { detail: { allowed: ['compound', 'ar1'] } });
    let T = null;
    const gn = groupNames(A, groups, (g, name) => {
      if (!Number.isInteger(g.n) || g.n < 1 || g.n > N_MAX) return refuse(A, 'bad_n', { detail: { group: name } });
      if (!Array.isArray(g.means) || !g.means.length || !g.means.every(isNum)) return refuse(A, 'bad_means', { detail: { group: name } });
      if (T === null) T = g.means.length; else if (g.means.length !== T) return refuse(A, 'means_of_unequal_length', { detail: { group: name } });
      return null;
    });
    if (!gn.ok) return gn;
    if (T > TIMES_MAX) return refuse(A, 'too_many_times', { detail: { allowed: TIMES_MAX } });
    let times;
    if (input.times === undefined || input.times === null) times = Array.from({ length: T }, (_, i) => i + 1);
    else {
      if (!Array.isArray(input.times) || input.times.length !== T) return refuse(A, 'times_do_not_match_means');
      times = input.times.map(label);
      if (times.some(t => t === null)) return refuse(A, 'time_without_name');
      if (new Set(times).size !== T) return refuse(A, 'time_named_twice');
      times = input.times.map((t, i) => (isNum(t) ? t : times[i]));
    }
    if (!isNum(sdBetween) || sdBetween < 0 || !isNum(sdWithin) || sdWithin < 0) return refuse(A, 'bad_sd');
    let rho = 0;
    if (structure === 'ar1') {
      rho = input.rho; if (!isNum(rho) || !(Math.abs(rho) < 1)) return refuse(A, 'bad_rho', { detail: 'rho must lie between -1 and 1' });
      // rho^lag is by position: numeric times must rise in equal steps (to 1e-9 of the step)
      if (T > 2 && times.every(isNum)) { const step = times[1] - times[0]; for (let t = 1; t < T; t++) if (!(step > 0) || Math.abs(times[t] - times[t - 1] - step) > 1e-9 * step) return refuse(A, 'ar1_needs_equally_spaced_times', { detail: { times } }); }
    }
    else if (input.rho !== undefined && input.rho !== null) return refuse(A, 'rho_without_ar1');
    if (!seedOk(seed)) return refuse(A, 'bad_seed');
    let subjects = 0;
    for (const g of groups) subjects += g.n;
    const rows = subjects * T;
    if (rows > N_MAX) return refuse(A, 'total_n_too_large', { detail: { allowed: N_MAX } });
    const vb = sdBetween * sdBetween, vw = sdWithin * sdWithin, total = vb + vw, innovation = sdWithin * Math.sqrt(1 - rho * rho);
    if (!isNum(total)) return refuse(A, 'value_out_of_range');
    const columns = { group: new Array(rows), subject: new Array(rows), time: new Array(rows) }, value = new Array(rows);
    let row = 0, id = 0;
    const nextStream = streamWalker(seed, STREAM_BASE_REPEATED);   // streams STREAM_BASE_REPEATED + 2g and + 2g + 1, in this order
    for (let g = 0; g < groups.length; g++) {
      const between = nextStream(), within = nextStream(), means = groups[g].means;
      for (let s = 0; s < groups[g].n; s++) {
        const b = sdBetween * normal(between); id += 1;
        let e = 0;
        for (let t = 0; t < T; t++) {
          const w = normal(within);
          e = structure === 'ar1' && t > 0 ? rho * e + innovation * w : sdWithin * w;
          columns.group[row] = gn.names[g]; columns.subject[row] = id; columns.time[row] = times[t]; value[row] = means[t] + b + e; row += 1;
        }
      }
    }
    if (!value.every(isNum)) return refuse(A, 'value_out_of_range');
    columns.value = value;
    const correlation = Array.from({ length: T }, (_, i) => Array.from({ length: T }, (_, j) => (i === j ? 1 : total > 0 ? (vb + vw * (structure === 'ar1' ? rho ** Math.abs(i - j) : 0)) / total : 0)));
    return { ok: true, analysis: A, seed, generator: GENERATOR, method: 'inverse_cdf', rows, structure, times,
      groups: gn.names.map((name, g) => ({ name, n: groups[g].n, means: groups[g].means.slice(), rows: groups[g].n * T })),
      components: { between: vb, within: vw, sdBetween, sdWithin, ...(structure === 'ar1' ? { rho } : {}) },
      expected: { variance: total, sd: Math.sqrt(total), icc: total > 0 ? vb / total : 0, correlation },
      unit: { level: 'subject', n: subjects, rowsPerUnit: T },
      columns, conventions: CONVENTIONS };
  }

  // an input object that throws when it is read (a getter, a proxy) is a refusal like any other bad input
  const safe = (f, A) => (...args) => { try { return f(...args); } catch { return refuse(A, 'bad_input'); } };
  return { generateNested: safe(generateNested, 'generate_nested'), generateRepeated: safe(generateRepeated, 'generate_repeated') };
}

let cached = null;
export function load() {
  if (!cached) cached = loadDist().then(dist => createGenerateNested({ dist }));
  return cached;
}
