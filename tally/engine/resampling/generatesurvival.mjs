// Simulated data generators, catalogue 26.5, part (c): censored survival times (26 Nov 2026). MIT, Copyright (c) 2026
// Daniel Brady. Clean-room, written from the textbook definitions named below; tested in test/generatesurvival.test.mjs
// against NumPy and SciPy (docs/jobs/generators/refs_survival.py). For planning and simulation only.
//
//   const S = await load();             // or createGenerateSurvival() (no distributions module is needed)
//   S.generateSurvival({ groups: [{ name, n, dist, parameters }], censoring, seed })
//   S.censoredProportion({ shape, scale }, hazard)     P(censored) of one group under a censoring hazard
//
// Event times, by inversion (Bender, Augustin and Blettner 2005, Stat Med 24:1713):
//   exponential  { rate } or { median }             T = -ln(1 - u) / rate;            rate = ln 2 / median
//   weibull      { shape, scale } or { shape, median }   T = scale (-ln(1 - u))^(1/shape);   scale = median / (ln 2)^(1/shape)
//                survival exp(-(t/scale)^shape); shape 1 is the exponential; shape 0.05 to 1000, as generate.mjs.
// Random censoring (Klein and Moeschberger 2003, Survival Analysis, 2nd ed., section 3.2): every unit also gets a
//   censoring time C, exponential with one hazard for all groups and independent of T, so censoring carries no
//   information and does not differ between groups by design. time = min(T, C); event = 1 when T <= C, 0 when censored.
//   censoring: { proportion: 0.3 }   the hazard is solved so that the expected share censored over all units is 0.3
//              { hazard: 0.02 }      the hazard itself
//              none (left out)       every time is an event
//   P(censored) of a group = P(C < T) = integral of e^-w (1 - exp(-a w^(1/shape))) dw over w > 0, a = hazard x scale
//   (a / (1 + a) when shape is 1). Taken on t = ln w with 16-point Gauss-Legendre on panels of width 1 from -37 to 5;
//   for a shape below 1 the same probability is taken over the censoring time instead, so the integrand is always
//   smooth; within 1e-12 of SciPy quad in absolute terms (not relative: a share of 1e-6 is right to about 1e-10 of itself).
//   The hazard is found by bisection on its logarithm. With unequal groups the
//   share censored differs between groups (a group that lives longer is censored more); each is reported.
// Not generated here: administrative censoring at a fixed end of study, staggered entry, interval censoring,
//   competing risks, censoring that depends on the group.
//
// Every generator of 26.5 has its own block of streams (generate and generateGroups 0 upward, correlated 1000,
// yes/no 1100, survival 2000, repeated 4000, nested 6000; generatestreams.mjs), so one seed used in two generators gives unrelated values
// (review 26 Nov 2026, finding 8); generate() called with a stream of 1000 or more can meet them.
// Streams: group g (from 0) uses stream 2000 + 2g of rng.mjs for its event times and 2000 + 2g + 1 for its censoring times, one
// 53-bit uniform each, in order (u = 0 is taken as 2^-53). So the event times are the same whatever the censoring, a
// group never changes when another group does, and unit i depends only on the seed, the group and i. Values go
// through Math.log1p and Math.pow, whose last digit may differ between JavaScript engines.
// The experimental unit is the row: one time and one event flag per unit.
// Refusals { ok: false, analysis, reason }; nothing here throws on bad input or returns NaN or Infinity.
import { GENERATOR } from './rng.mjs';
import { streamWalker, STREAM_BASE_SURVIVAL } from './generatestreams.mjs';
export { STREAM_BASE_SURVIVAL };

const N_MAX = 1000000, GROUPS_MAX = 1000, U_MIN = 2 ** -53, U_MAX = 1 - 2 ** -53, TWO32 = 4294967296, SHAPE_MIN = 0.05, SHAPE_MAX = 1000;
const ALLOWED = { exponential: ['rate', 'median'], weibull: ['shape', 'scale', 'median'] };
const CONVENTIONS = Object.freeze({
  method: 'inverse CDF of one seeded uniform per event time and one per censoring time',
  censoring: 'random: an independent exponential censoring time, one hazard for all groups; event 1 = the event was seen, 0 = censored',
  unit: 'one row per experimental unit',
  streams: 'survival times use streams 2000 upward of the seed, apart from every other generator, so one seed used in two generators gives unrelated values; generate called with a stream of 1000 or more can meet them',
  sameEverywhere: 'values may differ in the last digit between engines',
  use: 'for planning and simulation only',
  limits: 'at most 1,000,000 units and 1000 groups; Weibull shape 0.05 to 1000; a censored share from 0 to below 1; no fixed end of study, staggered entry or competing risks',
});
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const pos = v => isNum(v) && v > 0;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null;
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};

// 16-point Gauss-Legendre on [-1, 1] by Newton's method on the Legendre polynomial (Press et al. 2007, section 4.6).
const GL = (n => {
  const x = new Array(n), w = new Array(n);
  for (let i = 0; i < (n + 1) >> 1; i++) {
    let t = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = t;
      for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * t * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = n * (t * p1 - p0) / (t * t - 1);
      const step = p1 / dp; t -= step;
      if (Math.abs(step) < 1e-16) break;
    }
    x[i] = -t; x[n - 1 - i] = t; w[i] = w[n - 1 - i] = 2 / ((1 - t * t) * dp * dp);
  }
  return { x, w };
})(16);
const T_LO = -37, T_HI = 5;   // e^(t - e^t), the density of ln of a unit exponential, holds all but 1e-16 of its mass here

// P(C < T): T Weibull(shape, scale), C exponential with the hazard given, independent.
function pCensored(shape, scale, hazard) {
  const a = hazard * scale;
  if (!(a > 0)) return 0;
  if (!isNum(a)) return 1;
  if (shape === 1) return a / (1 + a);
  let sum = 0;
  for (let lo = T_LO; lo < T_HI; lo += 1) for (let i = 0; i < 16; i++) {
    const t = lo + 0.5 + 0.5 * GL.x[i], w = Math.exp(t), dens = Math.exp(t - w);
    // shape >= 1: over the event time, w = (T/scale)^shape; shape < 1: over the censoring time, w = hazard x C
    sum += 0.5 * GL.w[i] * dens * (shape >= 1 ? -Math.expm1(-a * Math.exp(t / shape)) : Math.exp(-Math.exp(shape * (t - Math.log(a)))));
  }
  return Math.min(1, Math.max(0, sum));
}

export function createGenerateSurvival() {
  const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
  const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

  // { ok, dist, shape, scale, parameters, expected } of one group's event time
  function resolve(distName, p) {
    if (typeof distName !== 'string' || !own(ALLOWED, distName)) return fail('unknown_distribution', { detail: { allowed: Object.keys(ALLOWED) } });
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('parameters_missing');
    for (const key of Object.keys(p)) if (!ALLOWED[distName].includes(key)) return fail('unknown_parameter', { detail: { parameter: key, allowed: ALLOWED[distName] } });
    let shape, scale;
    if (distName === 'exponential') {
      if (own(p, 'rate') && own(p, 'median')) return fail('parameters_given_twice');
      if (own(p, 'rate')) { if (!pos(p.rate)) return fail('bad_parameters'); scale = 1 / p.rate; }
      else { if (!pos(p.median)) return fail('bad_parameters'); scale = p.median / Math.LN2; }
      shape = 1;
    } else {
      if (own(p, 'scale') && own(p, 'median')) return fail('parameters_given_twice');
      if (!pos(p.shape)) return fail('bad_parameters');
      if (p.shape < SHAPE_MIN || p.shape > SHAPE_MAX) return fail('shape_outside_range', { detail: { allowed: [SHAPE_MIN, SHAPE_MAX] } });
      shape = p.shape;
      if (own(p, 'scale')) { if (!pos(p.scale)) return fail('bad_parameters'); scale = p.scale; }
      else { if (!pos(p.median)) return fail('bad_parameters'); scale = p.median / Math.LN2 ** (1 / shape); }
    }
    const q = u => scale * (-Math.log1p(-u)) ** (1 / shape), median = scale * Math.LN2 ** (1 / shape);
    if (!pos(scale) || !pos(q(U_MIN)) || !pos(q(U_MAX)) || !pos(median)) return fail('value_out_of_range');
    return { ok: true, dist: distName, shape, scale, q, parameters: distName === 'exponential' ? { rate: 1 / scale } : { shape, scale }, median };
  }

  function censoredProportion(parameters, hazard) {
    if (!parameters || typeof parameters !== 'object') return fail('parameters_missing');
    const r = resolve(own(parameters, 'shape') ? 'weibull' : 'exponential', parameters);
    if (!r.ok) return r;
    if (!isNum(hazard) || hazard < 0) return fail('bad_hazard');
    return { ok: true, proportion: pCensored(r.shape, r.scale, hazard) };
  }

  function generateSurvival(input) {
    const A = 'generate_survival';
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    const { groups, seed } = input;
    if (!Array.isArray(groups) || !groups.length) return refuse(A, 'groups_missing');
    if (groups.length > GROUPS_MAX) return refuse(A, 'too_many_groups', { detail: { allowed: GROUPS_MAX } });
    const names = [], res = [];
    let total = 0;
    for (const g of groups) {
      if (!g || typeof g !== 'object') return refuse(A, 'bad_group');
      const name = label(g.name);
      if (name === null) return refuse(A, 'group_without_name');
      if (names.includes(name)) return refuse(A, 'group_named_twice', { detail: { group: name } });
      if (!Number.isInteger(g.n) || g.n < 1 || g.n > N_MAX) return refuse(A, 'bad_n', { detail: { group: name, allowed: [1, N_MAX] } });
      const r = resolve(g.dist, g.parameters);
      if (!r.ok) return refuse(A, r.reason, { detail: { group: name, ...(r.detail ? { inner: r.detail } : {}) } });
      names.push(name); res.push(r); total += g.n;
    }
    if (total > N_MAX) return refuse(A, 'total_n_too_large', { detail: { allowed: N_MAX } });
    if (!Number.isInteger(seed) || seed < 0 || seed >= TWO32) return refuse(A, 'bad_seed');

    // the censoring hazard
    const c = input.censoring;
    let hazard = 0, kind = 'none';
    const kinds = new Map();   // groups with the same event-time distribution are integrated once
    groups.forEach((g, i) => { const key = res[i].shape + ' ' + res[i].scale, k = kinds.get(key); if (k) k.n += g.n; else kinds.set(key, { shape: res[i].shape, scale: res[i].scale, n: g.n }); });
    const overall = h => { let s = 0; for (const k of kinds.values()) s += k.n * pCensored(k.shape, k.scale, h); return s / total; };
    if (c !== undefined && c !== null) {
      if (typeof c !== 'object' || Array.isArray(c)) return refuse(A, 'bad_censoring');
      for (const key of Object.keys(c)) if (key !== 'proportion' && key !== 'hazard') return refuse(A, 'unknown_parameter', { detail: { parameter: key, allowed: ['proportion', 'hazard'] } });
      if (own(c, 'proportion') && own(c, 'hazard')) return refuse(A, 'parameters_given_twice');
      if (own(c, 'hazard')) { if (!pos(c.hazard)) return refuse(A, 'bad_hazard'); hazard = c.hazard; kind = 'hazard'; }
      else if (own(c, 'proportion')) {
        if (!isNum(c.proportion) || c.proportion < 0 || c.proportion >= 1) return refuse(A, 'bad_proportion', { detail: { allowed: 'from 0 to below 1' } });
        if (c.proportion > 0) {
          // the share censored rises with the hazard from 0 to 1: bracket on ln(hazard), then bisect
          let lo = -Math.log(res[0].scale), hi = lo, step = 1;
          while (overall(Math.exp(lo)) > c.proportion) { lo -= step; step *= 2; if (lo < -700) return refuse(A, 'proportion_cannot_be_reached'); }
          step = 1;
          while (overall(Math.exp(hi)) < c.proportion) { hi += step; step *= 2; if (hi > 700) return refuse(A, 'proportion_cannot_be_reached'); }
          for (let it = 0; it < 200 && hi - lo > 1e-14 * Math.max(1, Math.abs(lo)); it++) { const mid = (lo + hi) / 2; if (overall(Math.exp(mid)) < c.proportion) lo = mid; else hi = mid; }
          hazard = Math.exp((lo + hi) / 2); kind = 'proportion';
          if (!pos(hazard)) return refuse(A, 'proportion_cannot_be_reached');
        }
      } else return refuse(A, 'bad_censoring');
    }
    if (hazard > 0 && (!pos(-Math.log1p(-U_MIN) / hazard) || !pos(-Math.log1p(-U_MAX) / hazard))) return refuse(A, 'value_out_of_range');

    const columns = { group: new Array(total), time: new Array(total), event: new Array(total) }, out = [];
    let row = 0, events = 0;
    const nextStream = streamWalker(seed, STREAM_BASE_SURVIVAL);   // streams STREAM_BASE_SURVIVAL + 2g and + 2g + 1, in this order
    for (let g = 0; g < groups.length; g++) {
      const r = res[g], rngT = nextStream(), censorStream = nextStream(), rngC = hazard > 0 ? censorStream : null;   // the censoring stream is passed over when there is no censoring
      let seen = 0;
      for (let i = 0; i < groups[g].n; i++) {
        const u = rngT.uniform(), t = r.q(u > 0 ? u : U_MIN);
        let time = t, event = 1;
        if (rngC) { const v = rngC.uniform(), cens = -Math.log1p(-(v > 0 ? v : U_MIN)) / hazard; if (cens < t) { time = cens; event = 0; } }
        if (!pos(time)) return refuse(A, 'value_out_of_range');
        columns.group[row] = names[g]; columns.time[row] = time; columns.event[row] = event; row += 1; seen += event;
      }
      events += seen;
      out.push({ name: names[g], n: groups[g].n, dist: r.dist, parameters: r.parameters, shape: r.shape, scale: r.scale,
        expected: { median: r.median, censored: pCensored(r.shape, r.scale, hazard) }, events: seen, censored: groups[g].n - seen });
    }
    return { ok: true, analysis: A, n: total, seed, generator: GENERATOR, method: 'inverse_cdf', groups: out,
      censoring: { kind, dist: kind === 'none' ? null : 'exponential', hazard, expected: hazard > 0 ? overall(hazard) : 0, ...(kind === 'proportion' ? { asked: c.proportion } : {}) },
      events, censored: total - events, unit: 'one_row_per_experimental_unit', columns, conventions: CONVENTIONS };
  }

  // an input object that throws when it is read (a getter, a proxy) is a refusal like any other bad input
  const safe = (f, onThrow) => (...args) => { try { return f(...args); } catch { return onThrow(); } };
  return { generateSurvival: safe(generateSurvival, () => refuse('generate_survival', 'bad_input')), censoredProportion: safe(censoredProportion, () => fail('bad_input')) };
}

let cached = null;
export function load() {
  if (!cached) cached = Promise.resolve(createGenerateSurvival());
  return cached;
}
