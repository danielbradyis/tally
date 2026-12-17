// Passing-Bablok regression for method comparison (nls-7). Clean-room from the published method; no eval,
// no new dependency.
//   const pb = createPassingBablok({ tInv });       // tInv from ./boost-dist.mjs (loadDist)
//   pb.passingBablok(x, y, { method = 'paba', slopeMeasure = 'tangent', level = 0.95, ci = 'rank', rankRule = 'published',
//                            bootstrap: { B = 999, seed = 1, indices }, algorithm = 'auto' })
// x is the reference method, y the test method.
//
// Method
// - Pairwise slopes S_ij = dy/dx over all pairs i < j. A difference is zero when |d| < 1e-12 (|a| + |b|) / 2
//   (as R mcr). dx = 0 and dy = 0: the pair is dropped; dx = 0, dy != 0: a vertical slope (+infinity).
// - 'paba' (Passing and Bablok 1983, J Clin Chem Clin Biochem 21:709): slopes equal to -1 are dropped (atan S =
//   -pi/4); K = number of slopes < -1; N = number kept; b = the median of the sorted kept slopes shifted up by
//   K (N odd: S((N+1)/2 + K); N even: the mean of S(N/2 + K) and S(N/2 + 1 + K)). With slopeMeasure 'radian'
//   the two central slopes are averaged as angles (atan), then b = tan(mean) (R mcr's default measure;
//   'tangent' is the published form). Negative association (Kendall's tau < 0): y is mirrored (-y), fitted,
//   and the line mirrored back, as R mcr does.
// - 'equivariant' (Bablok, Passing, Bender, Schneider 1988, Part III): b = sign(tau) x median |S_ij| (all pairs,
//   none dropped, no shift); invariant to rescaling either method. R mcr "PBequi" point estimate. Its analytic
//   interval (Dufey 2020) is not implemented here: ci 'rank' gives notAvailable; use ci 'bootstrap'.
// - Intercept a = median(y - b x).
// - Rank intervals (paba; Passing and Bablok 1983): C = z sqrt(n (n - 1) (2n + 5) / 18), z the normal quantile,
//   rankRule 'published' (default): M1 = round((N - C) / 2), M2 = N - M1 + 1, slope limits S(M1 + K), S(M2 + K).
//   rankRule 'mcr' (R mcr's reading, to the nearest half rank): L = round(N - C); the lower limit is the median
//   of the L lowest kept slopes and the upper that of the L highest, both shifted by K (L even: the mean, by
//   measure, of the two central ones). The two differ by at most half a rank. Intercept limits median(y - b_hi x)
//   and median(y - b_lo x). A rank outside 1..N gives an open limit (-/+ Infinity).
// - Cusum linearity test (Passing and Bablok 1983, as R mcr calcCUSUM): residual signs scored sqrt(nNeg/nPos)
//   above the line and -sqrt(nPos/nNeg) below, ordered by D = (y + x/b - a) / sqrt(1 + 1/b^2); statistic
//   max |cusum| (a residual within 1e-12 of the size of its terms is zero). H = max / sqrt(nPos + nNeg) is compared with the asymptotic Kolmogorov distribution
//   (p = 2 sum (-1)^(k-1) exp(-2 k^2 H^2); 5% critical value 1.36).
// - Bootstrap interval (ci 'bootstrap'): B case resamples drawn with the seeded generator of more.mjs (or
//   given as indices), the estimator refitted on each, percentile limits (R quantile type 7). A resample with
//   no usable slope is counted in failed and skipped.
// - Algorithm: n <= 1000 builds and sorts all slopes ('direct'). Larger n ('select'): exact order statistics
//   without the slope list. With the points sorted by x, the number of slopes below t is the number of
//   inversions of u = y - t x (merge sort, O(n log n)); the pairs with slopes in (lo, hi] are those whose
//   order differs between u(lo) and u(hi), listed by one merge sort. lo and hi bracket the wanted rank from a
//   seeded sample of pairwise slopes (perturbed so no slope sits on them), and the listed slopes are computed
//   exactly as in 'direct' and sorted. Same answer as 'direct' (tested), n = 5,000 in well under a second.
// Results: { status: 'ok', method, slopeMeasure, n, level, estimates: { intercept, slope }, ci, cusum,
//   counts: { pairs, kept, dropped, shift, vertical }, association, bootstrap? } or { status: 'failed', reason }.
// Open limits are -/+Infinity (JSON writes them as null; ci.open says so). Limits: n <= 100,000 (select takes
// about 6 s at that size); 'direct' n <= 20,000; bootstrap n <= 20,000. In select, a block of more than 200,000
// slopes within 1e-12 (relative) of one value is taken as that value (rounded data), as is such a block at -1.

import { rng } from './more.mjs';

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const fail = reason => Object.freeze({ status: 'failed', reason });
const own = (o, k, dflt) => (Object.hasOwn(o, k) ? o[k] : dflt);
const QPI = Math.PI / 4;
const DIRECT_MAX = 1000;

// R mcr's zero rule for a difference.
function diff(a, b) {
  const d = a - b;
  return Math.abs(d) < 1e-12 * (Math.abs(a) + Math.abs(b)) / 2 ? 0 : d;
}

function checkArrays(x, y) {
  const okArr = a => Array.isArray(a) || (ArrayBuffer.isView(a) && !(a instanceof DataView) && !(a instanceof BigInt64Array) && !(a instanceof BigUint64Array));
  if (!okArr(x) || !okArr(y)) return 'badData';
  if (x.length !== y.length) return 'lengthMismatch';
  const n = x.length;
  for (let i = 0; i < n; i++) if (!isNum(x[i]) || !isNum(y[i])) return 'badData';
  if (n < 3) return 'tooFewPoints';
  if (n > 1e5) return 'tooManyPoints';
  return null;
}

function median(a) {
  const s = Float64Array.from(a).sort(), n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

function interceptAt(x, y, b) {
  const n = x.length, z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = y[i] - b * x[i];
  return median(z);
}

// Sign of Kendall's tau (numerator sum sign(dx) sign(dy) over all pairs, raw differences, as R cor 'kendall').
function tauSignDirect(x, y) {
  let s = 0;
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) s += Math.sign(x[j] - x[i]) * Math.sign(y[j] - y[i]);
  return s;
}

// ---------- direct: all slopes, sorted. Returns the sorted kept slopes (tangent values, +Infinity for vertical)
// and the shift K.
function slopesDirect(x, y, equi) {
  const n = x.length, out = new Float64Array(n * (n - 1) / 2);
  let m = 0, dropped = 0, K = 0, vertical = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = diff(x[j], x[i]), dy = diff(y[j], y[i]);
      let s;
      if (dx !== 0) s = dy / dx;
      else if (dy !== 0) { s = Infinity; vertical++; }
      else { dropped++; continue; }
      if (equi) s = Math.abs(s);
      else {
        const ang = Math.atan(s);
        if (ang === -QPI) { dropped++; continue; }
        if (ang < -QPI) K++;
      }
      out[m++] = s;
    }
  }
  const kept = out.subarray(0, m).sort();
  return { N: m, K, vertical, pairs: n * (n - 1) / 2, at: k => kept[k - 1] };
}

// ---------- select: exact order statistics by inversion counting.
function countInv(u, ids, strict) {
  // ids: an order of point ids (index order); counts pairs p < q in ids with u[ids[q]] < u[ids[p]] (or <=).
  let a = Int32Array.from(ids), b = new Int32Array(a.length), cnt = 0;
  const n = a.length;
  for (let w = 1; w < n; w *= 2) {
    for (let lo = 0; lo < n; lo += 2 * w) {
      const mid = Math.min(lo + w, n), hi = Math.min(lo + 2 * w, n);
      let i = lo, j = mid, k = lo;
      while (i < mid && j < hi) {
        const take = strict ? u[a[j]] < u[a[i]] : u[a[j]] <= u[a[i]];
        if (take) { cnt += mid - i; b[k++] = a[j++]; } else b[k++] = a[i++];
      }
      while (i < mid) b[k++] = a[i++];
      while (j < hi) b[k++] = a[j++];
    }
    [a, b] = [b, a];
  }
  return cnt;
}

function makeSelector(xs, ys, equi, seed) {
  // The counting works on y - t x with t a hair (1e-12) off a slope: x and y are taken from a point inside the data
  // first, or on a large offset (x near 1e6) that hair is below the rounding of t x and the counts are wrong.
  const cx = xs[xs.length >> 1], cy = ys[ys.length >> 1];
  // xs, ys sorted by (x, y). Groups: consecutive x with a zero difference.
  const n = xs.length, grp = new Int32Array(n), starts = [0];
  for (let i = 1; i < n; i++) { grp[i] = grp[i - 1]; if (diff(xs[i], xs[i - 1]) !== 0) { grp[i]++; starts.push(i); } }
  starts.push(n);
  let within = 0, zeroPairs = 0;
  for (let g = 0; g + 1 < starts.length; g++) {
    const len = starts[g + 1] - starts[g];
    within += len * (len - 1) / 2;
    let run = 1;
    for (let i = starts[g] + 1; i < starts[g + 1]; i++) {
      if (diff(ys[i], ys[i - 1]) === 0) run++; else { zeroPairs += run * (run - 1) / 2; run = 1; }
    }
    zeroPairs += run * (run - 1) / 2;
  }
  const A = n * (n - 1) / 2 - within, vertical = within - zeroPairs;
  const idx = Int32Array.from({ length: n }, (_, i) => i), u = new Float64Array(n);
  const order = t => {
    if (t === -Infinity) return idx;
    if (t === Infinity) {
      const o = new Int32Array(n); let k = 0;
      for (let g = starts.length - 2; g >= 0; g--) for (let i = starts[g]; i < starts[g + 1]; i++) o[k++] = i;
      return o;
    }
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) v[i] = (ys[i] - cy) - t * (xs[i] - cx);
    return idx.slice().sort((p, q) => v[p] - v[q] || p - q);
  };
  // Number of across-group slopes below t (t not equal to any slope).
  const less = t => {
    if (t === -Infinity) return 0;
    if (t === Infinity) return A;
    for (let i = 0; i < n; i++) u[i] = (ys[i] - cy) - t * (xs[i] - cx);
    let c = countInv(u, idx, true);
    for (let g = 0; g + 1 < starts.length; g++) if (starts[g + 1] - starts[g] > 1) c -= countInv(u, idx.subarray(starts[g], starts[g + 1]), true);
    return c;
  };
  const slopeOf = (i, j) => { // i < j, different groups
    const dx = diff(xs[j], xs[i]), dy = diff(ys[j], ys[i]);
    return dy / dx;
  };
  // Exact slopes of across-group pairs whose slope lies in (lo, hi].
  function list(lo, hi, cap) {
    const oa = order(lo), ob = order(hi), rb = new Int32Array(n);
    for (let k = 0; k < n; k++) rb[ob[k]] = k;
    let a = Int32Array.from(oa), b = new Int32Array(n), vals = [];
    for (let w = 1; w < n; w *= 2) {
      for (let s = 0; s < n; s += 2 * w) {
        const mid = Math.min(s + w, n), e = Math.min(s + 2 * w, n);
        let i = s, j = mid, k = s;
        while (i < mid && j < e) {
          if (rb[a[j]] < rb[a[i]]) {
            const q = a[j];
            for (let p = i; p < mid; p++) {
              const r = a[p];
              if (grp[r] === grp[q]) continue;
              const sl = r < q ? slopeOf(r, q) : slopeOf(q, r);
              if (sl > lo && sl <= hi) vals.push(sl);
            }
            if (vals.length > cap) return null;
            b[k++] = a[j++];
          } else b[k++] = a[i++];
        }
        while (i < mid) b[k++] = a[i++];
        while (j < e) b[k++] = a[j++];
      }
      [a, b] = [b, a];
    }
    return vals;
  }
  const rand = rng(seed);
  const sample = (m, filt) => {
    const out = [];
    let tries = 0;
    while (out.length < m && tries < 50 * m) {
      tries++;
      const i = Math.floor(rand() * n), j = Math.floor(rand() * n);
      if (i === j || grp[i] === grp[j]) continue;
      const s = i < j ? slopeOf(i, j) : slopeOf(j, i);
      if (filt(s)) out.push(s);
    }
    return out.sort((p, q) => p - q);
  };
  const nudge = (t, dir, w = 1e-9) => (isNum(t) ? t + dir * (Math.abs(t) + 1e-12) * w * (1 + rand()) : t);
  return { A, vertical, less, list, sample, nudge, rand };
}

function slopesSelect(xs, ys, equi, seed) {
  const S = makeSelector(xs, ys, equi, seed), A = S.A;
  const CAP = 3e6;
  // Dropped slopes at -1 and the shift K (paba).
  let E1 = 0, K = 0, tL = -1, tH = -1;
  if (!equi && A > 0) {
    tL = S.nudge(-1, -1, 1e-12); tH = S.nudge(-1, 1, 1e-12);
    const lL = S.less(tL), cnt = S.less(tH) - lL;
    // A large block within 1e-12 of -1 (rounded data on a line of slope -1) is taken as exactly -1, not listed.
    // Only when every sampled slope in the window is exactly -1; otherwise list (refused above CAP).
    if (cnt > 2e5 && S.sample(200, t => t >= tL && t <= tH).every(t => Math.atan(t) === -QPI)) E1 = cnt;
    else if (cnt > CAP) return { N: 0, K: 0, vertical: 0, pairs: 0, at: () => NaN, failed: true };
    else for (const s of S.list(tL, tH, Infinity)) { const g = Math.atan(s); if (g === -QPI) E1++; else if (g < -QPI) K++; }
    K += lL;
  }
  const Ffin = A - E1, N = Ffin + S.vertical;
  // Kept finite slopes below t (t away from every slope).
  const f = equi
    ? t => (t <= 0 ? 0 : t === Infinity ? A : S.less(t) - S.less(-t))
    : t => S.less(t) - (t > tH ? E1 : 0);
  const listKept = equi
    ? (lo, hi) => {
        if (lo <= 0) { const v = S.list(-hi, hi, CAP); return v && v.map(Math.abs).filter(s => s < hi || s === hi); }
        const a = S.list(lo, hi, CAP), b = S.list(-hi, -lo, CAP);
        return a && b && a.concat(b.map(Math.abs)).filter(s => s > lo && s <= hi);
      }
    : (lo, hi) => { const v = S.list(lo, hi, CAP); return v && v.filter(s => Math.atan(s) !== -QPI); };
  const tr = equi ? Math.abs : s => s;
  const keep = equi ? () => true : s => Math.atan(s) !== -QPI;
  const avoid = t => (!equi && t >= tL && t <= tH ? tL - (tH - tL) : t);
  const cache = [];
  function at(k) {
    if (k > Ffin) return Infinity;
    for (const c of cache) if (k > c.fl && k <= c.fl + c.count) return c.v ? c.v[k - c.fl - 1] : c.value;
    let lo = -Infinity, hi = Infinity, fl = 0, fh = Ffin;
    for (let round = 0; round < 60 && fh - fl > 2e5; round++) {
      const smp = S.sample(4000, s => keep(s) && tr(s) > lo && tr(s) < hi).map(tr).sort((p, q) => p - q);
      if (smp.length < 50) break;
      let p = (k - fl) / (fh - fl), m = smp.length;
      // Tied slopes: the block of slopes equal to the sampled value v near rank k. Rounded data give blocks
      // larger than any listing; when the rank falls in the block the answer is v (block within 1e-12 of v).
      const v = smp[Math.min(m - 1, Math.max(0, Math.floor(p * m)))];
      const tl = avoid(S.nudge(v, -1, 1e-12)), th = avoid(S.nudge(v, 1, 1e-12));
      if (tl > lo && th < hi && tl < th) {
        const gl = f(tl), gh = f(th);
        if (gl < k && k <= gh) {
          // Shortcut only when every sampled slope in the window equals v exactly (a true tie, not near-ties).
          if (gh - gl > 2e5 && smp.every(t => t < tl || t > th || t === v)) { cache.push({ fl: gl, count: gh - gl, value: v }); return v; }
          lo = tl; hi = th; fl = gl; fh = gh; break;
        }
        if (k <= gl) { hi = tl; fh = gl; } else { lo = th; fl = gh; }
        if (fh - fl <= 2e5) break;
        p = (k - fl) / (fh - fl);
      }
      let d = 4 / Math.sqrt(m) + 2 / m;
      for (let w = 0; w < 6; w++, d *= 2) {
        const il = Math.floor((p - d) * m), ih = Math.ceil((p + d) * m);
        const nlo = il < 0 ? lo : avoid(S.nudge(smp[il], -1)), nhi = ih >= m ? hi : avoid(S.nudge(smp[ih], 1));
        if (!(nlo >= lo && nhi <= hi && nlo < nhi)) continue;
        const gl = nlo === lo ? fl : f(nlo), gh = nhi === hi ? fh : f(nhi);
        if (gl < k && k <= gh) { lo = nlo; hi = nhi; fl = gl; fh = gh; break; }
      }
    }
    if (fh - fl > CAP) return NaN;
    const vals = listKept(lo, hi);
    if (!vals || vals.length !== fh - fl) return NaN;
    vals.sort((p, q) => p - q);
    cache.push({ fl, count: vals.length, v: vals });
    return vals[k - fl - 1];
  }
  return { N, K, vertical: S.vertical, pairs: xs.length * (xs.length - 1) / 2, at };
}

function sortedPoints(x, y) {
  const n = x.length, id = Array.from({ length: n }, (_, i) => i).sort((p, q) => x[p] - x[q] || y[p] - y[q]);
  return { xs: Float64Array.from(id, i => x[i]), ys: Float64Array.from(id, i => y[i]) };
}

function tauSignSelect(xs, ys) {
  // xs sorted ascending (ties by y). Across pairs with dy < 0 minus dy > 0 via inversion counts of y.
  const n = xs.length, idx = Int32Array.from({ length: n }, (_, i) => i);
  // Exclude pairs with equal x (R counts them as 0): handled by counting within exact-equal-x runs.
  let neg = countInv(ys, idx, true), le = countInv(ys, idx, false), total = n * (n - 1) / 2;
  let s = 0;
  while (s < n) {
    let e = s + 1;
    while (e < n && xs[e] === xs[s]) e++;
    if (e - s > 1) { const sub = idx.subarray(s, e); neg -= countInv(ys, sub, true); le -= countInv(ys, sub, false); total -= (e - s) * (e - s - 1) / 2; }
    s = e;
  }
  return (total - le) - neg;
}

// Kolmogorov's limiting distribution, upper tail: P(K > h) = 2 sum_{k>=1} (-1)^(k-1) exp(-2 k^2 h^2). Also used by the
// two-sample Kolmogorov-Smirnov test (results/results.mjs ksTwo).
export function kolmogorovSf(h) {
  if (!(h > 0)) return 1;
  if (h < 0.2) return 1;
  let s = 0;
  for (let k = 1; k <= 100; k++) {
    const t = Math.exp(-2 * k * k * h * h);
    s += (k % 2 ? 1 : -1) * t;
    if (t < 1e-17) break;
  }
  return Math.min(1, Math.max(0, 2 * s));
}

function cusum(x, y, a, b) {
  const n = x.length, res = new Float64Array(n);
  let nPos = 0, nNeg = 0;
  // A residual within 1e-12 of the size of its terms counts as on the line (points that fix the median slope
  // and intercept lie on it exactly; rounding would give them an arbitrary sign).
  for (let i = 0; i < n; i++) {
    const r = y[i] - a - x[i] * b;
    res[i] = Math.abs(r) <= 1e-12 * (Math.abs(y[i]) + Math.abs(a) + Math.abs(x[i] * b)) ? 0 : r;
    if (res[i] > 0) nPos++; else if (res[i] < 0) nNeg++;
  }
  if (nPos === 0 || nNeg === 0 || b === 0) return { status: 'notAvailable', nPos, nNeg };
  const r = Array.from(res, v => (v > 0 ? Math.sqrt(nNeg / nPos) : v < 0 ? -Math.sqrt(nPos / nNeg) : 0));
  const den = Math.sqrt(1 + 1 / (b * b));
  const D = Array.from(x, (xi, i) => (y[i] + xi / b - a) / den);
  const ord = Array.from({ length: n }, (_, i) => i).sort((p, q) => D[p] - D[q] || p - q);
  let c = 0, max = 0;
  for (const i of ord) { c += r[i]; max = Math.max(max, Math.abs(c)); }
  const H = max / Math.sqrt(nPos + nNeg);
  return { status: 'ok', nPos, nNeg, max, H, p: kolmogorovSf(H), linear: H <= 1.36 };
}

function q7(sorted, p) {
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

export function createPassingBablok({ tInv } = {}) {
  if (typeof tInv !== 'function') throw new TypeError('createPassingBablok needs tInv (from boost-dist.mjs loadDist)');

  // The estimator on one data set. Returns { b, a, sl, K, N, ... } or { reason }.
  function core(x, y, equi, radian, algorithm, wantRank, z, seed, rankRule) {
    const n = x.length;
    const direct = algorithm === 'direct' || (algorithm === 'auto' && n <= DIRECT_MAX);
    let sx = x, sy = y;
    if (!direct) { const p = sortedPoints(x, y); sx = p.xs; sy = p.ys; }
    const tau = direct ? tauSignDirect(x, y) : tauSignSelect(sx, sy);
    const sgn = tau < 0 ? -1 : 1;
    const yy = sgn < 0 ? Array.from(sy, v => -v) : sy;
    const S = direct ? slopesDirect(sx, yy, equi) : slopesSelect(sx, yy, equi, seed);
    const { N, K } = S;
    if (S.failed) return { reason: 'selectionFailed' };
    if (N === 0) return { reason: 'allTied' };
    const val = k => S.at(k);
    let b;
    if (N % 2) {
      const k = (N + 1) / 2 + K;
      if (k > N) return { reason: 'shiftOutOfRange' };
      b = radian ? Math.tan(Math.atan(val(k))) : val(k);
    } else {
      const k = N / 2 + K;
      if (k + 1 > N) return { reason: 'shiftOutOfRange' };
      const s1 = val(k), s2 = val(k + 1);
      b = radian ? Math.tan((Math.atan(s1) + Math.atan(s2)) / 2) : (s1 + s2) / 2;
    }
    if (Number.isNaN(b)) return { reason: 'selectionFailed' };
    if (!isNum(b)) return { reason: 'verticalSlope' };
    const a = interceptAt(sx, yy, b);
    const out = { b: sgn * b, a: sgn * a, sgn, tau, N, K, dropped: S.pairs - N, vertical: S.vertical, pairs: S.pairs };
    if (wantRank) {
      const C = z * Math.sqrt(n * (n - 1) * (2 * n + 5) / 18);
      const avg = (k1, k2, open) => {
        if (k1 < 1 || k2 > N) return open;
        const s1 = val(k1), s2 = val(k2);
        return k1 === k2 ? s1 : radian ? Math.tan((Math.atan(s1) + Math.atan(s2)) / 2) : (s1 + s2) / 2;
      };
      let lo, hi, ranks;
      if (rankRule === 'mcr') {
        // R mcr: L = round(N - C); the median of the L lowest (highest) kept slopes, shifted by K.
        const L = Math.round(N - C) || 0, p1 = L % 2 ? (L + 1) / 2 : L / 2, p2 = L % 2 ? p1 : p1 + 1;
        lo = L >= 1 ? avg(p1 + K, p2 + K, -Infinity) : -Infinity;
        hi = L >= 1 ? avg(N + 1 - p2 + K, N + 1 - p1 + K, Infinity) : Infinity;
        ranks = { rule: 'mcr', L, C, lower: [p1 + K, p2 + K], upper: [N + 1 - p2 + K, N + 1 - p1 + K] };
      } else {
        const M1 = Math.round((N - C) / 2) || 0, M2 = N - M1 + 1;
        lo = M1 >= 1 ? avg(M1 + K, M1 + K, -Infinity) : -Infinity;
        hi = M1 >= 1 ? avg(M2 + K, M2 + K, Infinity) : Infinity;
        ranks = { rule: 'published', M1, M2, C, lower: M1 + K, upper: M2 + K };
      }
      if (Number.isNaN(lo) || Number.isNaN(hi)) return { reason: 'selectionFailed' };
      const blo = lo, bhi = hi;
      let alo = isNum(bhi) ? interceptAt(sx, yy, bhi) : -Infinity, ahi = isNum(blo) ? interceptAt(sx, yy, blo) : Infinity;
      // With negative x the two medians come out in the other order: report them sorted.
      if (alo > ahi) [alo, ahi] = [ahi, alo];
      // Mirror back: slope s -> -s swaps the limits.
      out.ci = sgn > 0
        ? { slope: { lo: lo === -Infinity ? -Infinity : blo, hi: hi === Infinity ? Infinity : bhi }, intercept: { lo: alo, hi: ahi } }
        : { slope: { lo: hi === Infinity ? -Infinity : -bhi, hi: lo === -Infinity ? Infinity : -blo }, intercept: { lo: -ahi, hi: -alo } };
      out.ranks = ranks;
    }
    return out;
  }

  function passingBablok(x, y, opts = {}) {
    if (opts === null || typeof opts !== 'object') return fail('badOptions');
    const bad = checkArrays(x, y);
    if (bad) return fail(bad);
    const n = x.length;
    const method = own(opts, 'method', 'paba'), measure = own(opts, 'slopeMeasure', 'tangent');
    const ciKind = own(opts, 'ci', 'rank'), algorithm = own(opts, 'algorithm', 'auto'), level = own(opts, 'level', 0.95);
    if (method !== 'paba' && method !== 'equivariant') return fail('badMethod');
    if (measure !== 'tangent' && measure !== 'radian') return fail('badSlopeMeasure');
    if (ciKind !== 'rank' && ciKind !== 'bootstrap' && ciKind !== 'none') return fail('badCi');
    if (algorithm !== 'auto' && algorithm !== 'direct' && algorithm !== 'select') return fail('badOptions');
    if (!(isNum(level) && level > 0 && level < 1)) return fail('badLevel');
    const rankRule = own(opts, 'rankRule', 'published');
    if (rankRule !== 'published' && rankRule !== 'mcr') return fail('badRankRule');
    if (algorithm === 'direct' && n > 20000) return fail('tooManyForDirect');
    const equi = method === 'equivariant', radian = measure === 'radian';
    const z = tInv(1 - (1 - level) / 2, Infinity);
    let bs = null;
    if (ciKind === 'bootstrap') {
      const o = own(opts, 'bootstrap', {});
      if (o === null || typeof o !== 'object') return fail('badBootstrap');
      const B = own(o, 'B', 999), seed = own(o, 'seed', 1), indices = own(o, 'indices', undefined);
      if (!(Number.isInteger(B) && B >= 2 && B <= 1e5) || !isNum(seed)) return fail('badBootstrap');
      if (indices !== undefined && !(Array.isArray(indices) && indices.length >= 2 && indices.every(r => (Array.isArray(r) || ArrayBuffer.isView(r)) && r.length === n && Array.prototype.every.call(r, i => Number.isInteger(i) && i >= 0 && i < n)))) return fail('badBootstrap');
      bs = { B: indices ? indices.length : B, seed, indices };
      if (n > 20000) return fail('tooManyForBootstrap');
    }
    const fit = core(x, y, equi, radian, algorithm, ciKind === 'rank' && !equi, z, 20261201, rankRule);
    if (fit.reason) return fail(fit.reason);
    const out = {
      status: 'ok', method, slopeMeasure: measure, n, level, algorithm: algorithm === 'auto' ? (n <= DIRECT_MAX ? 'direct' : 'select') : algorithm,
      estimates: { intercept: fit.a, slope: fit.b },
      counts: { pairs: fit.pairs, kept: fit.N, dropped: fit.dropped, shift: fit.K, vertical: fit.vertical },
      association: fit.sgn > 0 ? 'positive' : 'negative',
      cusum: cusum(x, y, fit.a, fit.b),
    };
    if (ciKind === 'rank') {
      if (equi) out.ci = { status: 'notAvailable', reason: 'equivariantRankInterval' };
      else out.ci = { kind: 'rank', ...fit.ci, ranks: fit.ranks, open: !isNum(fit.ci.slope.lo) || !isNum(fit.ci.slope.hi) };
    }
    if (bs) {
      const u = rng(bs.seed), slopes = [], ints = [], failed = {};
      const xb = new Float64Array(n), yb = new Float64Array(n);
      for (let r = 0; r < bs.B; r++) {
        for (let i = 0; i < n; i++) { const k = bs.indices ? bs.indices[r][i] : Math.floor(u() * n); xb[i] = x[k]; yb[i] = y[k]; }
        const f = core(xb, yb, equi, radian, algorithm, false, z, 20261201 + r);
        if (f.reason) { failed[f.reason] = (failed[f.reason] || 0) + 1; continue; }
        slopes.push(f.b); ints.push(f.a);
      }
      const used = slopes.length;
      if (used < 2) out.ci = { status: 'notAvailable', reason: 'bootstrapFailed', failed };
      else {
        const ss = slopes.slice().sort((p, q) => p - q), si = ints.slice().sort((p, q) => p - q), al = (1 - level) / 2;
        out.ci = { kind: 'bootstrap', slope: { lo: q7(ss, al), hi: q7(ss, 1 - al) }, intercept: { lo: q7(si, al), hi: q7(si, 1 - al) } };
        out.bootstrap = { B: bs.B, used, failedCount: bs.B - used, failed, seed: bs.indices ? null : bs.seed, draws: { slope: slopes, intercept: ints } };
      }
    }
    return out;
  }
  return { passingBablok };
}
