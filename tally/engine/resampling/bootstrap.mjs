// Nonparametric bootstrap with percentile, basic, studentised and BCa intervals.
// Written from the formulas in Efron and Tibshirani 1993 (An Introduction to the Bootstrap,
// ch. 12 to 14) and Davison and Hinkley 1997 (Bootstrap Methods and their Application, ch. 2
// and 5). R's boot package (GPL) is a reference for numbers only; no code was read.
//
//   const boot = createBootstrap({ dist });           // dist = await loadDist() (normInv, normSf)
//   const b = boot.run({ n, statistic, variance, R, seed, strata, cluster, rng });
//   const ci = boot.intervals(b, { level: 0.95, types: ['percentile', 'basic', 'studentised', 'bca'] });
//
// statistic(rows) gets the resampled row numbers (an Int32Array, 0-based, repeats allowed) and
// returns a number or an array of numbers. variance(rows), optional, returns the variance
// estimate of each of them on that resample (needed only for the studentised interval).
//
// Resampling schemes (fixed by the design, never chosen from the data):
//   simple      n rows drawn with replacement.
//   stratified  within each stratum, as many rows as the stratum has (D&H 1997, 2.4, 3.2).
//   cluster     whole clusters drawn with replacement, as many as there are, every row of a
//               drawn cluster kept (D&H 1997, 3.8); with strata, clusters are drawn inside
//               their stratum (a cluster must lie in one stratum).
// Intervals, with t*(1) <= ... <= t*(R) and q(p) the (R + 1)p-th of them, interpolated on the
// normal quantile scale when (R + 1)p is not whole (D&H 1997, eq. 5.8):
//   percentile   [q(a/2), q(1 - a/2)]
//   basic        [2 t0 - q(1 - a/2), 2 t0 - q(a/2)]
//   studentised  z* = (t* - t0) / sqrt(v*): [t0 - sqrt(v0) z(1 - a/2), t0 - sqrt(v0) z(a/2)]
//   bca          q at Phi(z0 + (z0 + z_p) / (1 - acc (z0 + z_p))), z0 = PhiInv(#(t* < t0) / R),
//                acc from the delete-one jackknife: l_i = (n_s - 1)(t0 - t_(-i)),
//                acc = (1/6) sum_s n_s^-3 sum l^3 / (sum_s n_s^-2 sum l^2)^1.5
//                (one stratum: sum l^3 / (6 (sum l^2)^1.5); with clusters a unit is a cluster).
// Reason codes instead of numbers: 'nonfinite-estimate', 'acceleration-too-large', 'nonfinite-resamples', 'no-variance', 'constant-resamples',
// 'all-on-one-side' (z0 infinite), 'jackknife-failed', 'zero-variance-resample'; `extreme: true` marks a limit
// that fell on the smallest or largest resample (more resamples are needed).

import { createRng, GENERATOR } from './rng.mjs';

function bad(message) { throw new Error('bootstrap: ' + message); }

const asArray = (v) => (typeof v === 'number' ? [v] : Array.from(v));

/** Groups row numbers by a label array; 1 and "1" are one group. Order of first appearance. */
export function groupRows(labels, n, what) {
  if (labels == null || labels.length !== n) bad(what + ' must give one value per row');
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const v = labels[i];
    if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) bad('a ' + what + ' value is missing in row ' + (i + 1));
    const key = String(v);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(i);
  }
  return [...map.values()];
}

/**
 * The resampling units: strata -> units -> rows. A unit is a row, or a cluster of rows.
 * Returns { strata: [[unit, ...], ...], units: [[row, ...], ...], scheme }.
 */
export function plan(n, strata, cluster) {
  if (!Number.isInteger(n) || n < 2) bad('n must be a whole number of at least 2');
  let units;
  if (cluster != null) units = groupRows(cluster, n, 'cluster');
  else units = Array.from({ length: n }, (_, i) => [i]);
  let groups;
  if (strata != null) {
    const rowsByStratum = groupRows(strata, n, 'stratum');
    const stratumOfRow = new Int32Array(n);
    rowsByStratum.forEach((rows, s) => rows.forEach(i => { stratumOfRow[i] = s; }));
    groups = rowsByStratum.map(() => []);
    units.forEach((rows, u) => {
      const s = stratumOfRow[rows[0]];
      if (rows.some(i => stratumOfRow[i] !== s)) bad('a cluster lies in more than one stratum');
      groups[s].push(u);
    });
  } else groups = [units.map((_, u) => u)];
  if (units.length < 2) bad('at least 2 ' + (cluster != null ? 'clusters' : 'rows') + ' are needed');
  const scheme = (strata != null ? 'stratified ' : '') + (cluster != null ? 'cluster' : strata != null ? 'rows' : 'simple');
  return { strata: groups, units, scheme: scheme.trim() };
}

function mean(a) { let s = 0; for (const v of a) s += v; return s / a.length; }

export function createBootstrap({ dist } = {}) {
  if (!dist || typeof dist.normInv !== 'function' || typeof dist.normSf !== 'function') bad('dist (from loadDist) is needed');
  const phi = (x) => dist.normSf(-x);

  function run(options) {
    const { n, statistic, variance = null, R = 9999, seed, strata = null, cluster = null } = options || {};
    if (typeof statistic !== 'function') bad('statistic must be a function of the row numbers');
    if (!Number.isInteger(R) || R < 1) bad('R must be a whole number of at least 1');
    const rng = options.rng || createRng(seed);
    const pl = plan(n, strata, cluster);
    const all = Int32Array.from({ length: n }, (_, i) => i);
    const t0 = asArray(statistic(all)), k = t0.length;
    const v0 = variance ? asArray(variance(all)) : null;
    if (v0 && v0.length !== k) bad('variance must return as many values as statistic');
    const t = Array.from({ length: k }, () => new Float64Array(R));
    const v = variance ? Array.from({ length: k }, () => new Float64Array(R)) : null;
    const rows = [];
    let failed = 0;
    for (let r = 0; r < R; r++) {
      rows.length = 0;
      for (const group of pl.strata) {
        const m = group.length;
        for (let d = 0; d < m; d++) for (const i of pl.units[group[rng.below(m)]]) rows.push(i);
      }
      const idx = Int32Array.from(rows);
      const tr = asArray(statistic(idx));
      if (tr.length !== k) bad('statistic returned a different number of values on a resample');
      let ok = true;
      for (let j = 0; j < k; j++) { t[j][r] = tr[j]; if (!Number.isFinite(tr[j])) ok = false; }
      if (v) { const vr = asArray(variance(idx)); for (let j = 0; j < k; j++) v[j][r] = vr[j]; }
      if (!ok) failed++;
    }
    return summarise({ t0, t, v0, v, R, n, plan: pl, statistic, seed: rng.seed, stream: rng.stream, generator: rng.generator || GENERATOR, failed });
  }

  /** For replicates made elsewhere (and for tests): { t0, t, v0, v } as numbers or arrays per statistic. */
  function fromReplicates({ t0, t, v0 = null, v = null, n = null, strata = null, cluster = null, statistic = null }) {
    const T0 = asArray(t0), k = T0.length;
    const T = k === 1 && typeof t[0] === 'number' ? [Float64Array.from(t)] : t.map(c => Float64Array.from(c));
    const V = v == null ? null : (k === 1 && typeof v[0] === 'number' ? [Float64Array.from(v)] : v.map(c => Float64Array.from(c)));
    if (T.length !== k) bad('t must hold one series of resamples per statistic');
    const R = T[0].length;
    let failed = 0;
    for (let r = 0; r < R; r++) if (T.some(c => !Number.isFinite(c[r]))) failed++;
    return summarise({ t0: T0, t: T, v0: v0 == null ? null : asArray(v0), v: V, R, n, plan: n != null ? plan(n, strata, cluster) : null, statistic, seed: null, stream: null, generator: null, failed });
  }

  function summarise(b) {
    b.bias = b.t.map((c, j) => mean(c) - b.t0[j]);
    b.se = b.t.map((c) => { const m = mean(c); let s = 0; for (const x of c) s += (x - m) * (x - m); return b.R > 1 ? Math.sqrt(s / (b.R - 1)) : NaN; });
    b.scheme = b.plan ? b.plan.scheme : null;
    return b;
  }

  /** The (R + 1)p-th ordered value, interpolated on the normal quantile scale (D&H eq. 5.8). */
  function orderQuantile(sorted, p) {
    const R = sorted.length, pos = (R + 1) * p;
    const near = Math.round(pos);
    if (Math.abs(pos - near) < 1e-9 * Math.max(1, pos) && near >= 1 && near <= R) return { value: sorted[near - 1], extreme: false };
    const kk = Math.floor(pos);
    if (kk < 1) return { value: sorted[0], extreme: true };
    if (kk >= R) return { value: sorted[R - 1], extreme: true };
    const zl = dist.normInv(kk / (R + 1)), zu = dist.normInv((kk + 1) / (R + 1)), zp = dist.normInv(p);
    return { value: sorted[kk - 1] + ((zp - zl) / (zu - zl)) * (sorted[kk] - sorted[kk - 1]), extreme: false };
  }

  /** Delete-one jackknife (rows, or clusters) -> { values: [per stratum [per unit [k]]], acc: [k] }. */
  function jackknife(b) {
    if (!b.plan || typeof b.statistic !== 'function') return null;
    const { strata, units } = b.plan, k = b.t0.length;
    const num = new Array(k).fill(0), den = new Array(k).fill(0);
    const values = [];
    for (const group of strata) {
      const m = group.length;
      if (m < 2) bad('a stratum with one ' + (b.plan.scheme.includes('cluster') ? 'cluster' : 'row') + ' cannot be jackknifed');
      const perUnit = [];
      for (const leave of group) {
        const rows = [];
        units.forEach((u, id) => { if (id !== leave) for (const i of u) rows.push(i); });
        rows.sort((x, y) => x - y);
        const tj = asArray(b.statistic(Int32Array.from(rows)));
        perUnit.push(tj);
      }
      for (let j = 0; j < k; j++) {
        let s2 = 0, s3 = 0;
        for (const tj of perUnit) { const l = (m - 1) * (b.t0[j] - tj[j]); s2 += l * l; s3 += l * l * l; }
        num[j] += s3 / (m * m * m); den[j] += s2 / (m * m);
      }
      values.push(perUnit);
    }
    return { values, acc: num.map((s3, j) => s3 / (6 * den[j] * Math.sqrt(den[j]))) }; // no Math.pow: sqrt is exact in every engine
  }

  /**
   * intervals(b, { level = 0.95, types, acceleration }) -> one entry per statistic:
   * { estimate, bias, se, R, level, percentile, basic, studentised, bca }, each interval
   * { lower, upper, extreme } or { reason }; bca also carries z0, acceleration and the two levels used.
   * `acceleration` (a number or one per statistic) replaces the jackknife value.
   */
  function intervals(b, options = {}) {
    const level = options.level ?? 0.95;
    if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
    const types = options.types ?? ['percentile', 'basic', 'bca'].concat(b.v ? ['studentised'] : []);
    for (const ty of types) if (!['percentile', 'basic', 'studentised', 'bca'].includes(ty)) bad('unknown interval type "' + ty + '"');
    const a = 1 - level;
    let jack = null, jackError = null;
    if (types.includes('bca') && options.acceleration == null) {
      try { jack = jackknife(b); } catch (e) { jackError = e.message; }
    }
    return b.t0.map((t0, j) => {
      const out = { estimate: t0, bias: b.bias[j], se: b.se[j], R: b.R, level };
      const col = b.t[j];
      let finite = true;
      for (const x of col) if (!Number.isFinite(x)) { finite = false; break; }
      const sorted = finite ? Float64Array.from(col).sort() : null;
      const constant = finite && sorted[0] === sorted[b.R - 1];
      const refuse = !Number.isFinite(t0) ? 'nonfinite-estimate' : !finite ? 'nonfinite-resamples' : constant ? 'constant-resamples' : null;
      const pair = (pl, pu) => { const lo = orderQuantile(sorted, pl), hi = orderQuantile(sorted, pu); return { lo, hi, extreme: lo.extreme || hi.extreme }; };
      if (types.includes('percentile')) {
        if (refuse) out.percentile = { reason: refuse };
        else { const q = pair(a / 2, 1 - a / 2); out.percentile = { lower: q.lo.value, upper: q.hi.value, extreme: q.extreme }; }
      }
      if (types.includes('basic')) {
        if (refuse) out.basic = { reason: refuse };
        else { const q = pair(a / 2, 1 - a / 2); out.basic = { lower: 2 * t0 - q.hi.value, upper: 2 * t0 - q.lo.value, extreme: q.extreme }; }
      }
      if (types.includes('studentised')) {
        if (!b.v || !b.v0) out.studentised = { reason: 'no-variance' };
        else if (refuse) out.studentised = { reason: refuse };
        else {
          const z = new Float64Array(b.R);
          let ok = Number.isFinite(b.v0[j]) && b.v0[j] > 0;
          for (let r = 0; r < b.R && ok; r++) {
            const vr = b.v[j][r];
            if (!(vr > 0) || !Number.isFinite(vr)) ok = false; else z[r] = (col[r] - t0) / Math.sqrt(vr);
          }
          if (!ok) out.studentised = { reason: 'zero-variance-resample' };
          else {
            z.sort();
            const lo = orderQuantile(z, a / 2), hi = orderQuantile(z, 1 - a / 2), s0 = Math.sqrt(b.v0[j]);
            out.studentised = { lower: t0 - s0 * hi.value, upper: t0 - s0 * lo.value, extreme: lo.extreme || hi.extreme };
          }
        }
      }
      if (types.includes('bca')) {
        let acc = null;
        if (options.acceleration != null) acc = typeof options.acceleration === 'number' ? options.acceleration : options.acceleration[j];
        else if (jack) acc = jack.acc[j];
        if (refuse) out.bca = { reason: refuse };
        else if (acc == null || !Number.isFinite(acc)) out.bca = { reason: 'jackknife-failed', detail: jackError };
        else {
          let less = 0;
          for (const x of col) if (x < t0) less++;
          if (less === 0 || less === b.R) out.bca = { reason: 'all-on-one-side' };
          else {
            const z0 = dist.normInv(less / b.R);
            // 1 - acc (z0 + z_p) must stay positive: at or past its pole the adjusted levels cross
            // and the "interval" would be inverted (R's boot.ci returns it; here it is refused).
            const zl = z0 + dist.normInv(a / 2), zu = z0 + dist.normInv(1 - a / 2);
            const dl = 1 - acc * zl, du = 1 - acc * zu;
            const pl = phi(z0 + zl / dl), pu = phi(z0 + zu / du);
            if (!(dl > 0 && du > 0 && pl < pu)) out.bca = { reason: 'acceleration-too-large', z0, acceleration: acc };
            else {
              const q = pair(pl, pu);
              out.bca = { lower: q.lo.value, upper: q.hi.value, extreme: q.extreme, z0, acceleration: acc, accelerationFrom: options.acceleration != null ? 'given' : 'jackknife', levels: [pl, pu] }; // with unequal strata boot.ci takes the acceleration from regression influence values instead (NOTES.md)
            }
          }
        }
      }
      return out;
    });
  }

  return { run, fromReplicates, intervals, jackknife, orderQuantile };
}
