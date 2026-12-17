// PELT change-point detection for changes in mean (Killick, Fearnhead and Eckley 2012, "Optimal detection of
// changepoints with a linear computational cost", JASA 107, 1590-1598, Algorithm 2). Normal cost with known
// variance: C(y_(a+1..b)) = sum (y_i - mean)^2 / sigma^2 (twice the negative log-likelihood, constants dropped).
// Minimises sum of segment costs + penalty x number of changes exactly (the same answer as optimal partitioning).
// Clean-room from the paper.
import { checkNumbers, fail } from './core.mjs';

const median = (a) => { const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Noise scale from first differences, robust to the changes themselves: MAD(diff y) x 1.4826 / sqrt 2 (the scaling
// the changepoint package documentation advises). If the MAD is 0 (more than half the differences equal), the
// standard deviation of the differences / sqrt 2; 0 only for a constant series.
export function diffSigma(y) {
  const d = [];
  for (let i = 1; i < y.length; i++) d.push(y[i] - y[i - 1]);
  const m = median(d), mad = median(d.map((v) => Math.abs(v - m))) * 1.482602218505602;
  if (mad > 0) return mad / Math.SQRT2;
  const mu = d.reduce((a, v) => a + v, 0) / d.length;
  return Math.sqrt(d.reduce((a, v) => a + (v - mu) ** 2, 0) / (d.length - 1)) / Math.SQRT2;
}

// options: { penalty = 'BIC' | a number > 0 (on the sigma-scaled cost), sigma (default diffSigma(y)), minSize = 2 }.
// BIC: 2 log n per change on this (-2 log-likelihood) scale, one log n for the new mean and one for the change's
// location (Schwarz's criterion as Yao 1988, "Estimating the number of change-points via Schwarz' criterion",
// Statistics and Probability Letters 6, 181-189, shows consistent; Killick et al. 2012: beta = p log n, p the
// parameters a change adds). Counting the mean alone (log n, the changepoint package's SIC for cpt.mean) finds a
// change in 66 to 85% of pure-noise series of 50 to 2,000 values (200 runs each, partly-b1-ranks, 26 Nov 2026);
// 2 log n in 10%, 4% and 0.5%. Pass penalty: Math.log(n) for that package's value. minSize: shortest segment (2 by default, so one outlier is not read as a change; 1 allowed).
// Returns changePoints: 1-based index of the last value before each change (as pettitt), segments with their
// means, the penalised cost and the penalty and sigma used, penaltyRule ('BIC 2 log n' or 'given') and assumes
// ('independent errors': serial correlation makes the cost too small for real changes and finds false ones).
// A constant series has no change.
export function pelt(y, options = {}) {
  const { penalty = 'BIC', minSize = 2, maxWork = 2e8 } = options;
  if (!(typeof maxWork === 'number' && maxWork > 0)) fail('bad_max_work');
  checkNumbers(y);
  const n = y.length;
  if (n < 4) fail('too_few');
  if (!(Number.isInteger(minSize) && minSize >= 1)) fail('bad_min_size');
  if (minSize > n) fail('too_few');
  if (n > 1e6) fail('too_large');
  const pen = penalty === 'BIC' ? 2 * Math.log(n) : penalty;
  const rule = { penaltyRule: penalty === 'BIC' ? 'BIC 2 log n' : 'given', assumes: 'independent errors' };
  if (typeof pen !== 'number' || !Number.isFinite(pen) || pen <= 0) fail('bad_penalty');
  const mean0 = y.reduce((a, v) => a + v, 0) / n;
  const constant = y.every((v) => v === y[0]);
  let sigma = options.sigma;
  if (sigma !== undefined && !(typeof sigma === 'number' && Number.isFinite(sigma) && sigma > 0)) fail('bad_sigma');
  if (sigma === undefined) sigma = constant ? NaN : diffSigma(y);
  if (!constant && !(sigma > 0)) fail('no_noise_scale'); // equal steps (a straight line): give sigma
  const one = [{ start: 1, end: n, n, mean: mean0 }];
  if (constant) return { changePoints: [], segments: one, cost: 0, penalty: pen, ...rule, sigma, minSize, n, work: 0 };
  // prefix sums of the centred, scaled values
  const c1 = new Float64Array(n + 1), c2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const v = (y[i] - mean0) / sigma; c1[i + 1] = c1[i] + v; c2[i + 1] = c2[i] + v * v; }
  let cost = (a, b) => { const s = c1[b] - c1[a]; return Math.max(0, c2[b] - c2[a] - s * s / (b - a)); };
  // A segment cost is a difference of prefix sums: when the sums are so large that their rounding (about 8 ulp of
  // the last one) could reach a millionth of the penalty (noise far smaller than the steps, or sigma given far
  // below the spread), the sums are kept in double-double (Dekker 1971; about 32 digits) and the cost formed from
  // those, which gives the cost of each segment as if summed on its own. Otherwise the plain sums, as before.
  if (c2[n] * 8 * Number.EPSILON > 1e-6 * pen && Number.isFinite(c2[n] * c2[n])) {
    const h1 = new Float64Array(n + 1), l1 = new Float64Array(n + 1), h2 = new Float64Array(n + 1), l2 = new Float64Array(n + 1);
    const twoProd = (x, z) => { // x z = p + e exactly
      const p = x * z, cx = 134217729 * x, xh = cx - (cx - x), xl = x - xh, cz = 134217729 * z, zh = cz - (cz - z), zl = z - zh;
      return [p, ((xh * zh - p) + xh * zl + xl * zh) + xl * zl];
    };
    const add = (H, L, i, x, xe) => { // (H[i], L[i]) + (x, xe) -> slot i + 1
      const t = H[i] + x, bb = t - H[i], e = (H[i] - (t - bb)) + (x - bb) + L[i] + xe, hi = t + e;
      H[i + 1] = hi; L[i + 1] = e - (hi - t);
    };
    for (let i = 0; i < n; i++) { const v = (y[i] - mean0) / sigma, [p, e] = twoProd(v, v); add(h1, l1, i, v, 0); add(h2, l2, i, p, e); }
    const diff = (H, L, a, b) => { const t = H[b] - H[a], bb = t - H[b], e = (H[b] - (t - bb)) + (-H[a] - bb) + (L[b] - L[a]), hi = t + e; return [hi, e - (hi - t)]; };
    cost = (a, b) => {
      const len = b - a, [sh, sl] = diff(h1, l1, a, b), [qh, ql] = diff(h2, l2, a, b);
      const [p, pe] = twoProd(sh, sh), [q, qe] = twoProd(len, qh); // len x sum of squares - (sum)^2, then / len
      const t = q - p, bb = t - q, e = (q - (t - bb)) + (-p - bb) + (qe + len * ql) - (pe + 2 * sh * sl + sl * sl);
      return Math.max(0, (t + e) / len);
    };
  }
  const F = new Float64Array(n + 1).fill(Infinity), last = new Int32Array(n + 1).fill(-1);
  F[0] = -pen;
  // candidates: last change t with F[t] known. A candidate t is pruned at s when F[t] + C(t, s) > F[s] (K = 0 for
  // this cost); with a minimum segment length that proof needs the segment (s, s'] to be allowed, so t is dropped
  // only from s + minSize on (exact for every minSize).
  let cand = [];
  const prunedAt = new Int32Array(n + 1).fill(-1);
  // pruning keeps the work near linear when changes are spread through the series, quadratic when there are few
  // (Killick et al. 2012, section 3.1): refused ('too_large') past maxWork cost evaluations (default 2e8, about 3 s),
  // a count, not a clock, so the same series gives the same answer on any machine; work is returned
  let work = 0;
  for (let s = minSize; s <= n; s++) {
    work += cand.length + 1;
    if (work > maxWork) fail('too_large');
    const t0 = s - minSize;
    if (t0 === 0 || t0 >= minSize) cand.push(t0);
    let best = Infinity, arg = -1;
    const val = new Float64Array(cand.length);
    for (let k = 0; k < cand.length; k++) {
      const t = cand[k], v = F[t] + cost(t, s) + pen;
      val[k] = v;
      if (v < best) { best = v; arg = t; }
    }
    F[s] = best; last[s] = arg;
    const keep = [];
    for (let k = 0; k < cand.length; k++) {
      const t = cand[k];
      if (prunedAt[t] < 0 && val[k] - pen > best) prunedAt[t] = s;
      if (prunedAt[t] < 0 || s + 1 < prunedAt[t] + minSize) keep.push(t);
    }
    cand = keep;
  }
  const cps = [];
  for (let s = n; s > 0; s = last[s]) if (last[s] > 0) cps.push(last[s]);
  cps.reverse();
  const ends = [...cps, n], segments = [];
  let a = 0;
  for (const b of ends) { let m = 0; for (let i = a; i < b; i++) m += y[i]; segments.push({ start: a + 1, end: b, n: b - a, mean: m / (b - a) }); a = b; }
  return { changePoints: cps, segments, cost: F[n], penalty: pen, ...rule, sigma, minSize, n, work };
}
