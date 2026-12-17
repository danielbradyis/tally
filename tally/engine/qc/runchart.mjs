// Run chart and its run tests, catalogue 22.6 (the Pareto half is pareto.mjs). Batch D of "finish the partly done
// statistics" (25 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, written from the published mathematics
// named below; tested in test/runchart.test.mjs against R (randtests 1.0.2, qicharts2 0.8.1: numbers only) and against
// brute-force enumeration and an independent dynamic programme in Python (tally/docs/jobs/partly-finish/d/).
// Everything here is information only: nothing switches an analysis.
//
//   const RC = await load();            // or createRunChart({ dist }) with the loaded distributions module
//   RC.runChart({ values, subgroups }, { centre, plot })
//
// values: the measurements in time order. subgroups (optional): one label per value; neighbouring values with the same
//   label are one time point and are plotted as their mean (plot 'mean', the default) or median (plot 'median').
//   The run tests count plotted points, never the values inside a point. A label that comes back later is refused.
// centre: the centre line; the median of the plotted points unless a number is given (a baseline median, a target).
//
// Runs about the centre line (Wald and Wolfowitz 1940, Ann Math Stat 11:147; Swed and Eisenhart 1943, Ann Math Stat
//   14:66): points equal to the centre line are left out ("useful" points are the rest: Anhoej and Olesen 2014, PLoS
//   One 9:e113825); a run is a stretch of neighbouring useful points on one side. With n1 above and n2 below, N = n1+n2:
//     P(R = 2k)     = 2 C(n1-1, k-1) C(n2-1, k-1) / C(N, n1)
//     P(R = 2k + 1) = [C(n1-1, k) C(n2-1, k-1) + C(n1-1, k-1) C(n2-1, k)] / C(N, n1)
//     mean 1 + 2 n1 n2 / N, variance 2 n1 n2 (2 n1 n2 - N) / (N^2 (N - 1))
//   clustering: too few runs, p = P(R <= observed); mixtures: too many runs, p = P(R >= observed). pExact from the
//   distribution above; pNormal from z = (R - mean) / sd with no continuity correction (the textbook approximation).
// Runs up and down (Levene and Wolfowitz 1944, Ann Math Stat 15:58; Edgington 1961, JASA 56:156): the signs of the
//   differences between neighbours; a difference of 0 is left out (tiesDropped) and n is the number of differences
//   kept plus 1. The number of orderings of n distinct values with r runs obeys
//     N(n, r) = r N(n-1, r) + 2 N(n-1, r-1) + (n - r) N(n-1, r-2),  N(2, 1) = 2      (Andre 1884)
//   mean (2n - 1)/3, variance (16n - 29)/90. trends: too few runs, p = P(R <= observed); oscillation: too many,
//   p = P(R >= observed). pExact from the recursion up to 2000 points (null above, exactReason); pNormal as above.
//   The variance formula holds from n = 4 (exact values: 0 at n = 2, 2/9 at n = 3); below 4 no normal value is given.
// Review round 1 (25 Nov 2026, REVIEW-22.6.md): subgroup means are summed with compensation and rounded to 15
//   significant digits (equal means were counted as different through rounding, so points on the centre line became
//   "useful"); the small-n variance above; compensated log factorials; a note on exact p values of 0.
// Anhoej rules (Anhoej 2015, PLoS One 10:e0121349; Anhoej and Olesen 2014): with n useful points, a signal when the
//   longest run about the centre is longer than round(log2(n) + 3), or the number of crossings (runs - 1) is below the
//   lower 5 per cent point of Binomial(n - 1, 0.5), the smallest k with P(X <= k) >= 0.05.
// Warning: fewer than 10 useful points (Perla, Provost and Murray 2011, BMJ Qual Saf 20:46; Anhoej and Olesen 2014).
// Refusals { ok: false, analysis, reason }; nothing here throws on bad data or returns NaN or Infinity.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';

const EXACT_UP_DOWN_MAX = 2000;
const CONVENTIONS = Object.freeze({
  centre: 'the median of the plotted points unless a centre line is given',
  onCentre: 'points equal to the centre line are left out of the runs about it (useful points are the rest)',
  equalNeighbours: 'a difference of 0 between neighbours is left out of the runs up and down',
  computedPoints: 'a subgroup mean or median is rounded to 15 significant digits, so means that are equal as decimals are ties; values that are not grouped are never rounded',
  smallN: 'runs up and down with fewer than 4 points: the SD is the exact one and no normal approximation is given',
  zero: 'an exact p value of 0 is below 1e-300; show it as "< 1e-300", never as 0',
  pExact: 'exact probability of the observed number of runs or fewer (clustering, trends), or of that number or more (mixtures, oscillation)',
  pNormal: 'normal approximation with no continuity correction',
  subgroups: 'several values at one time point are plotted as one point; the tests count points',
  use: 'information only',
});
const isNum = v => typeof v === 'number' && Number.isFinite(v);
// A name as it is compared: NFC, zero-width characters and soft hyphens removed, runs of white space made one space,
// trimmed. Capitals are kept (a difference the user can see). Two spellings that look the same are one name.
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};
const median = a => { const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : s[h - 1] / 2 + s[h] / 2; };
// Mean by a compensated sum (Neumaier 1974, Z Angew Math Mech 54:39); if the sum would overflow, the mean of value / n.
function mean(a) {
  let s = 0, c = 0;
  for (const v of a) { const t = s + v; c += Math.abs(s) >= Math.abs(v) ? (s - t) + v : (v - t) + s; s = t; }
  const m = (s + c) / a.length;
  if (isNum(m)) return m;
  let r = 0; for (const v of a) r += v / a.length; return r;
}
// A point worked out from several values (a subgroup mean or median) is rounded to 15 significant digits, so means that
// are equal as decimals are equal numbers (0.1, 0.2, 0.3 and 0.2, 0.2, 0.2 both give 0.2) and are counted as ties.
const tidy = v => { const r = isNum(v) ? Number(v.toPrecision(15)) : v; return isNum(r) ? r : v; };   // at the top of the range rounding would overflow: keep the value

// log n! for 0..n, by a compensated sum of logs (the plain sum loses about 5e-10 of a probability at n = 10,000)
function logFactorials(n) {
  const t = new Float64Array(n + 1); let s = 0, c = 0;
  for (let i = 2; i <= n; i++) { const v = Math.log(i), u = s + v; c += (s - u) + v; s = u; t[i] = s + c; }
  return t;
}

/** Probabilities of 0..n1+n2 runs about the median with n1 points above and n2 below (index = number of runs). */
export function medianRunsDistribution(n1, n2) {
  if (!Number.isInteger(n1) || !Number.isInteger(n2) || n1 < 1 || n2 < 1) return null;
  if (n1 > n2) [n1, n2] = [n2, n1];   // the distribution is the same with the sides swapped; one order, so the same digits
  const N = n1 + n2, lf = logFactorials(N), lc = (n, k) => (k < 0 || k > n ? -Infinity : lf[n] - lf[k] - lf[n - k]);
  const total = lc(N, n1), out = new Array(N + 1).fill(0), top = 2 * Math.min(n1, n2) + (n1 === n2 ? 0 : 1);
  for (let r = 2; r <= top; r++) {
    const k = r >> 1;
    out[r] = r % 2 === 0 ? 2 * Math.exp(lc(n1 - 1, k - 1) + lc(n2 - 1, k - 1) - total)
      : Math.exp(lc(n1 - 1, k) + lc(n2 - 1, k - 1) - total) + Math.exp(lc(n1 - 1, k - 1) + lc(n2 - 1, k) - total);
  }
  return out;
}

/** Probabilities of 0..n-1 runs up and down among n distinct values in random order (index = number of runs). */
export function upDownDistribution(n) {
  if (!Number.isInteger(n) || n < 2) return null;
  let p = [0, 1];
  for (let m = 3; m <= n; m++) {
    const q = new Array(m).fill(0);
    for (let r = 1; r <= m - 1; r++) q[r] = ((r < p.length ? r * p[r] : 0) + (r - 1 >= 1 && r - 1 < p.length ? 2 * p[r - 1] : 0) + (r - 2 >= 1 ? (m - r) * p[r - 2] : 0)) / m;
    p = q;
  }
  return p;
}

/** Limits of the Anhoej rules for n useful points. */
export function anhojLimits(n) {
  if (!Number.isInteger(n) || n < 1) return null;
  const m = n - 1, lf = logFactorials(m), base = -m * Math.LN2;
  let cum = 0, k = 0;
  for (; k <= m; k++) { cum += Math.exp(lf[m] - lf[k] - lf[m - k] + base); if (cum >= 0.05 * (1 - 64 * Number.EPSILON)) break; }
  return { longestRunLimit: Math.round(Math.log2(n) + 3), crossingsLimit: Math.min(k, m) };
}

const lowerTail = (d, r) => { let s = 0; for (let k = 0; k <= r && k < d.length; k++) s += d[k]; return Math.min(1, s); };
const upperTail = (d, r) => { let s = 0; for (let k = d.length - 1; k >= r && k >= 0; k--) s += d[k]; return Math.min(1, s); };

export function createRunChart({ dist }) {
  const A = 'run_chart', refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
  const normal = (r, m, s) => (s > 0 ? { z: (r - m) / s, low: dist.norm_cdf((r - m) / s), high: dist.norm_sf((r - m) / s) } : { z: null, low: null, high: null });

  function runChart(input, options = {}) {
    if (Array.isArray(input)) input = { values: input };
    if (!input || typeof input !== 'object') return refuse('input_missing');
    const values = input.values, opt = options && typeof options === 'object' ? options : {};
    if (!Array.isArray(values)) return refuse('values_missing');
    for (let i = 0; i < values.length; i++) if (!isNum(values[i])) return refuse('values_not_numbers', { detail: { row: i + 1 } });
    const plot = opt.plot === undefined || opt.plot === null ? 'mean' : opt.plot;
    if (plot !== 'mean' && plot !== 'median') return refuse('bad_plot');
    if (opt.centre !== undefined && opt.centre !== null && !isNum(opt.centre)) return refuse('bad_centre');
    // plotted points
    let points;
    if (input.subgroups === undefined || input.subgroups === null) points = values.map((v, i) => ({ index: i + 1, label: null, value: v, n: 1 }));
    else {
      const sg = input.subgroups;
      if (!Array.isArray(sg)) return refuse('bad_subgroup');
      if (sg.length !== values.length) return refuse('lengths_differ');
      const seen = new Set(), blocks = [];
      for (let i = 0; i < sg.length; i++) {
        const l = label(sg[i]);
        if (l === null) return refuse('bad_subgroup', { detail: { row: i + 1 } });
        if (blocks.length && blocks[blocks.length - 1].label === l) blocks[blocks.length - 1].values.push(values[i]);
        else { if (seen.has(l)) return refuse('subgroup_not_contiguous', { detail: { subgroup: l, row: i + 1 } }); seen.add(l); blocks.push({ label: l, values: [values[i]] }); }
      }
      points = blocks.map((b, i) => ({ index: i + 1, label: b.label, value: b.values.length === 1 ? b.values[0] : tidy(plot === 'median' ? median(b.values) : mean(b.values)), n: b.values.length }));
    }
    const n = points.length, y = points.map(p => p.value);
    if (n < 3) return refuse('fewer_than_3_points');
    if (!y.every(isNum)) return refuse('values_out_of_range');
    if (y.every(v => v === y[0])) return refuse('no_spread');
    const givenCentre = isNum(opt.centre), centre = givenCentre ? opt.centre : median(y);
    if (!isNum(centre)) return refuse('values_out_of_range');
    const warnings = [];

    // runs about the centre line
    let above = 0, below = 0, runs = 0, longest = 0, current = 0, last = 0;
    for (const p of points) {
      p.side = p.value > centre ? 1 : p.value < centre ? -1 : 0;
      if (p.side === 0) continue;
      if (p.side > 0) above++; else below++;
      if (p.side === last) current++; else { runs++; current = 1; last = p.side; }
      if (current > longest) longest = current;
    }
    const useful = above + below, onCentre = n - useful;
    let aboutCentre;
    if (above < 1 || below < 1) aboutCentre = { ok: false, reason: 'all_points_on_one_side', useful, above, below, onCentre };
    else {
      const d = medianRunsDistribution(above, below), N = useful, expectedRuns = 1 + 2 * above * below / N;
      const sdRuns = N > 1 ? Math.sqrt(Math.max(0, 2 * above * below * (2 * above * below - N) / (N * N * (N - 1)))) : 0, z = normal(runs, expectedRuns, sdRuns);
      aboutCentre = { ok: true, useful, above, below, onCentre, runs, longestRun: longest, crossings: runs - 1, expectedRuns, sdRuns, z: z.z,
        clustering: { pExact: lowerTail(d, runs), pNormal: z.low }, mixtures: { pExact: upperTail(d, runs), pNormal: z.high } };
    }

    // runs up and down
    let ud = 0, udLongest = 0, kept = 0; current = 0; last = 0;
    for (let i = 1; i < n; i++) {
      const s = y[i] > y[i - 1] ? 1 : y[i] < y[i - 1] ? -1 : 0;
      if (s === 0) continue;
      kept++;
      if (s === last) current++; else { ud++; current = 1; last = s; }
      if (current > udLongest) udLongest = current;
    }
    // variance (16n - 29)/90 holds from n = 4; the exact values are 0 at n = 2 and 2/9 at n = 3, where no normal value is given
    const M = kept + 1, expected = (2 * M - 1) / 3, smallN = M < 4, sdUd = M === 2 ? 0 : M === 3 ? Math.sqrt(2 / 9) : Math.sqrt((16 * M - 29) / 90);
    const zu = smallN ? { z: null, low: null, high: null } : normal(ud, expected, sdUd);
    const exact = M <= EXACT_UP_DOWN_MAX ? upDownDistribution(M) : null;
    const upDown = { ok: true, n: M, tiesDropped: n - M, runs: ud, longestRun: udLongest, expected, sd: sdUd, z: zu.z,
      trends: { pExact: exact ? lowerTail(exact, ud) : null, pNormal: zu.low }, oscillation: { pExact: exact ? upperTail(exact, ud) : null, pNormal: zu.high },
      ...(exact ? {} : { exactReason: 'more_than_2000_points' }), ...(smallN ? { normalReason: 'fewer_than_4_points' } : {}) };

    // Anhoej rules
    let anhoj = null;
    if (useful >= 1) {
      const lim = anhojLimits(useful), crossings = Math.max(0, runs - 1);
      const longestRunSignal = longest > lim.longestRunLimit, crossingsSignal = crossings < lim.crossingsLimit;
      anhoj = { useful, longestRun: longest, longestRunLimit: lim.longestRunLimit, crossings, crossingsLimit: lim.crossingsLimit, longestRunSignal, crossingsSignal, signal: longestRunSignal || crossingsSignal };
    }
    if (useful < 10) warnings.push({ code: 'fewer_than_10_useful_points', useful });
    return { ok: true, analysis: A, n, plotted: input.subgroups === undefined || input.subgroups === null ? 'values' : 'subgroup_' + plot,
      centre: { value: centre, kind: givenCentre ? 'given' : 'median' }, points, aboutCentre, upDown, anhoj, warnings, conventions: CONVENTIONS };
  }

  return { runChart, medianRunsDistribution, upDownDistribution, anhojLimits };
}

let cached = null;
export function load() {
  if (!cached) cached = loadDist().then(dist => createRunChart({ dist }));
  return cached;
}
