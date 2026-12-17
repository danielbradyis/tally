// Seasonal Kendall trend test and the seasonal Sen slope. Formulas: Hirsch, Slack and Smith (1982) "Techniques
// of trend analysis for monthly water quality data", Water Resources Research 18, 107-121 (S = sum of the
// Mann-Kendall S of each season, Var S = sum of the season variances, slope = median of the within-season slopes);
// Hirsch and Slack (1984) "A nonparametric trend test for seasonal data with serial dependence", Water Resources
// Research 20, 727-732 (covariance of the season statistics, eq. 4 and 5); Gilbert (1987) section 17.
// Clean-room from the formulas.
import { checkNumbers, fail, hasDist, dist } from './core.mjs';
import { inversionDist, varS } from './assoc.mjs';
import { tiedSDist, tailsS } from './tiedS.mjs';

// The series y is in time order, one value per season per cycle (for example 12 months a year), starting at
// season 1: y[k] belongs to season k mod period, cycle floor(k / period). Every cycle must be complete (a missing
// season is refused, 'missing_seasons'); NaN or text is refused ('bad_input'); each season needs 3 cycles or more
// ('too_few'), as mannKendall needs 3 values.
function seasonsOf(y, period) {
  checkNumbers(y);
  if (!(Number.isInteger(period) && period >= 1)) fail('bad_period');
  if (y.length % period !== 0) fail('missing_seasons');
  const years = y.length / period;
  if (years < 3) fail('too_few');
  const s = Array.from({ length: period }, (_, g) => Array.from({ length: years }, (_, i) => y[i * period + g]));
  return { s, years };
}

function seasonS(v) {
  let S = 0;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) S += Math.sign(v[j] - v[i]);
  return S;
}

// Group sizes of v in value order.
function sizesOf(v) {
  const m = new Map();
  for (const x of v) m.set(x, (m.get(x) || 0) + 1);
  return [...m.keys()].sort((a, b) => a - b).map((k) => m.get(k));
}

// Exact null distribution of one season's S given its ties ({ offset, p } over S = offset .. offset + p.length - 1):
// untied, from the inversion count I (S = top - 2 I); tied, the conditional permutation distribution (tiedS.mjs).
function seasonDist(n, sizes, budget) {
  const top = n * (n - 1) / 2;
  if (sizes.every((c) => c === 1)) {
    const q = inversionDist(n), p = new Float64Array(2 * top + 1);
    for (let I = 0; I <= top; I++) p[2 * top - 2 * I] = q[I]; // index S + top
    return { offset: -top, p };
  }
  return tiedSDist(new Array(n).fill(1), sizes, budget);
}

function convolve(a, b) {
  const p = new Float64Array(a.p.length + b.p.length - 1);
  for (let i = 0; i < a.p.length; i++) { const ai = a.p[i]; if (ai === 0) continue; for (let j = 0; j < b.p.length; j++) p[i + j] += ai * b.p[j]; }
  return { offset: a.offset + b.offset, p };
}

// Hirsch and Slack (1984) covariance of the season statistics S_g and S_h over the same n cycles:
// (K_gh + 4 sum_i R_ig R_ih - n (n + 1)^2) / 3, with K_gh = sum over i < j of sign((x_jg - x_ig)(x_jh - x_ih)) and
// R_ig = (n + 1 + sum_j sign(x_ig - x_jg)) / 2. For g = h it equals the tie-corrected Var S_g.
function hsCov(a, b) {
  const n = a.length;
  let K = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) K += Math.sign((a[j] - a[i]) * (b[j] - b[i]));
  const R = (v) => v.map((x) => { let s = 0; for (const z of v) s += Math.sign(x - z); return (n + 1 + s) / 2; });
  const ra = R(a), rb = R(b);
  let rr = 0;
  for (let i = 0; i < n; i++) rr += ra[i] * rb[i];
  return (K + 4 * rr - n * (n + 1) ** 2) / 3;
}

// Seasonal Kendall test. options: { period (required), method = 'auto' | 'exact' | 'normal', correct = true,
// dependence = false, budget = 5e7 }.
//  - normal: z = (S - sign S) / sqrt(Var S) with the continuity correction (correct = false drops it), as
//    Hirsch et al. (1982) and pymannkendall's seasonal_test; two-sided P = 2 P(Z >= |z|).
//  - exact: the seasons are independent under the null, so the null distribution of S is the convolution of the
//    seasons' exact distributions (conditional on each season's ties); P = twice the smaller tail, capped at 1, as
//    mannKendall. auto uses it when every season has fewer than 50 cycles and the work is within budget, else normal
//    (Hirsch et al. 1982 judge the normal approximation good once seasons x cycles pass about 25).
//  - dependence = true: Hirsch and Slack (1984) covariance between seasons added to Var S (for serially dependent
//    data); normal only; the authors advise 10 cycles or more (fewYears is true below that).
// Each season's S, Var S, tau and z are returned too: opposite trends in different seasons cancel in S.
export function seasonalKendall(y, options = {}) {
  const { period, method = 'auto', correct = true, dependence = false, budget = 5e7 } = options;
  if (!['auto', 'exact', 'normal'].includes(method)) fail('bad_method');
  if (dependence && method === 'exact') fail('bad_method');
  const { s, years } = seasonsOf(y, period);
  const pairs = years * (years - 1) / 2;
  const seasons = s.map((v, g) => {
    const sz = sizesOf(v), S = seasonS(v), V = varS(years, [], sz.filter((c) => c > 1));
    return { season: g + 1, S, varS: V, tau: S / pairs, z: V > 0 ? (S - (correct && S !== 0 ? Math.sign(S) : 0)) / Math.sqrt(V) : NaN, sizes: sz };
  });
  const S = seasons.reduce((a, q) => a + q.S, 0);
  let V = seasons.reduce((a, q) => a + q.varS, 0);
  if (dependence) for (let g = 0; g < period; g++) for (let h = g + 1; h < period; h++) V += 2 * hsCov(s[g], s[h]);
  const out = { S, varS: V, tau: S / (period * pairs), n: y.length, years, period, dependence: !!dependence, ...seasonalSen(y, { period }) };
  if (dependence) out.fewYears = years < 10;
  out.seasons = seasons.map(({ sizes, ...q }) => q);
  // no variation within any season: S is 0 in every arrangement, so P = 1 on every path (z undefined)
  if (V === 0) return { ...out, method: method === 'auto' ? (dependence ? 'normal' : 'exact') : method, z: NaN, corrected: !!correct, p: 1, pLess: 1, pGreater: 1,
    // V can also be 0 with variation in every season, when the covariances between seasons cancel the variances
    note: seasons.some(q => q.varS > 0) ? 'variance_zero_covariances_cancel' : 'no_variation' };
  if (!dependence && (method === 'exact' || (method === 'auto' && years < 50))) {
    let d = null, work = 0;
    for (const q of seasons) {
      const e = seasonDist(years, q.sizes, budget);
      if (!e) { d = null; break; }
      work += (d ? d.p.length : 1) * e.p.length;
      if (work > budget) { d = null; break; }
      d = d ? convolve(d, e) : e;
    }
    if (d) return { ...out, method: 'exact', ...tailsS(d, S) };
    if (method === 'exact') fail('too_large_for_exact');
  }
  const cc = correct && S !== 0 ? Math.sign(S) : 0;
  const z = V > 0 ? (S - cc) / Math.sqrt(V) : NaN;
  const test = { method: 'normal', z, corrected: !!correct, p: NaN, pLess: NaN, pGreater: NaN };
  if (hasDist() && V > 0) {
    const D = dist(), k = correct ? 1 : 0;
    test.p = Math.min(1, 2 * D.norm_sf(Math.abs(z)));
    test.pLess = D.norm_cdf((S + k) / Math.sqrt(V)); test.pGreater = D.norm_sf((S - k) / Math.sqrt(V));
  }
  return { ...out, ...test };
}

// Seasonal Sen slope (Hirsch et al. 1982): median of (x_jg - x_ig) / (j - i) over every season g and cycles i < j,
// in units per cycle. Intercept as pymannkendall's seasonal_sens_slope: median(y) - median(0 .. N - 1) / period x
// slope (time counted in cycles from the first value, 0-based).
export function seasonalSen(y, options = {}) {
  const { period } = options;
  const { s, years } = seasonsOf(y, period);
  if (period * years * (years - 1) / 2 > 2e7) fail('too_large');
  const d = [];
  for (const v of s) for (let i = 0; i < years; i++) for (let j = i + 1; j < years; j++) d.push((v[j] - v[i]) / (j - i));
  const med = (a) => { const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const slope = med(Float64Array.from(d).sort());
  const N = y.length;
  const intercept = med(Float64Array.from(y).sort()) - ((N - 1) / 2) / period * slope;
  return { slope, intercept };
}
