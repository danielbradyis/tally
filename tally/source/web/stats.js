/* Tally statistics engine (Oscail Office). Every number Tally shows, saves or exports comes from these
   functions, in the browser and in the desktop app alike, so a preview and an export can never disagree.
   Pure functions on plain arrays of finite numbers: no page, no DOM. Checked against SciPy and R by
   tests/stats.test.mjs (reference values in tests/refs.json, made by val/make_refs.py).

   Conventions (tally/docs/log.md):
   - Sample variance and SD divide by n - 1. Quartiles are Hyndman and Fan type 7 (R's default, Excel's
     PERCENTILE.INC). Nothing is rounded here; rounding is for display only.
   - A result that cannot be calculated is { ok: false, status, message }, never NaN, 0 or a simulated p.
   - Two-sided tests unless `alternative` is 'less' or 'greater' (group 1 compared with group 2).
   - Special functions are built from their series and continued fractions; the only published
     coefficient table is Royston's for Shapiro-Wilk, transcribed from SciPy's AS R94 translation.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  /* smallest and largest by a loop: spreading a long column into Math.min overflows the call stack */
  const minOf = a => { let m = Infinity; for (const v of a) { if (v !== v) return NaN; if (v < m) m = v; } return m; };
  const maxOf = a => { let m = -Infinity; for (const v of a) { if (v !== v) return NaN; if (v > m) m = v; } return m; };
  const VERSION = '1.0.0-beta.1';
  const LN_SQRT_2PI = 0.9189385332046728;   /* ln(sqrt(2 pi)) */
  const LN_SQRT_PI = 0.5723649429247001;    /* ln(sqrt(pi)) = ln Gamma(1/2) */
  const EPS = 1e-15, TINY = 1e-300;

  const fail = (status, message) => ({ ok: false, status, message });

  /* ---------- special functions ---------- */

  /* ln Gamma(x) for x > 0: shift x up to 10 or more, then Stirling's series. Its coefficients are the
     Bernoulli numbers B(2k) / (2k (2k - 1)): 1/12, -1/360, 1/1260, -1/1680, 1/1188, -691/360360, 1/156, -3617/122400. */
  function lnGamma(x) {
    if (!(x > 0)) return NaN;
    if (x === 0.5) return LN_SQRT_PI;
    if (x === 1 || x === 2) return 0;
    let shift = 0;
    while (x < 10) { shift -= Math.log(x); x += 1; }
    const z = 1 / (x * x);
    const series = (1 / 12 - z * (1 / 360 - z * (1 / 1260 - z * (1 / 1680 - z * (1 / 1188 - z * (691 / 360360 - z * (1 / 156 - z * (3617 / 122400)))))))) / x;
    return shift + (x - 0.5) * Math.log(x) - x + LN_SQRT_2PI + series;
  }

  /* Continued fraction for the incomplete beta function (modified Lentz). */
  function betaCF(a, b, x) {
    const qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 20000; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }

  /* Regularised incomplete beta I_x(a, b). y = 1 - x is passed separately so tails keep their precision. */
  function ibeta(a, b, x, y) {
    if (y === undefined) y = 1 - x;
    if (!(x > 0)) return 0;
    if (!(y > 0)) return 1;
    const lbt = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(y);
    const bt = Math.exp(lbt);
    if (x < (a + 1) / (a + b + 2)) return bt * betaCF(a, b, x) / a;
    return 1 - bt * betaCF(b, a, y) / b;
  }

  /* Regularised lower and upper incomplete gamma functions P(a, x) and Q(a, x). */
  function gammaPQ(a, x) {
    if (!(x > 0)) return [0, 1];
    const lpre = -x + a * Math.log(x) - lnGamma(a);
    if (x < a + 1) {
      let ap = a, del = 1 / a, sum = del;
      for (let n = 0; n < 100000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * EPS) break; }
      const p = sum * Math.exp(lpre);
      return [p, 1 - p];
    }
    let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d;
    for (let i = 1; i < 100000; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
      c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    const q = Math.exp(lpre) * h;
    return [1 - q, q];
  }
  const gammaP = (a, x) => gammaPQ(a, x)[0];
  const gammaQ = (a, x) => gammaPQ(a, x)[1];

  /* ---------- distributions ---------- */

  const normPdf = z => Math.exp(-0.5 * z * z - LN_SQRT_2PI);
  /* Upper tail P(Z > z), accurate far into both tails (erfc through Q(1/2, z^2/2)). */
  function normSf(z) {
    if (Number.isNaN(z)) return NaN;
    if (z === Infinity) return 0;
    if (z === -Infinity) return 1;
    const q = 0.5 * gammaQ(0.5, 0.5 * z * z);
    return z >= 0 ? q : 1 - q;
  }
  const normCdf = z => normSf(-z);

  /* Inverse normal: a first guess from Beasley and Springer's AS 111 (as in SciPy's swilk), then Halley
     steps on the accurate normCdf, so the result is accurate to about 1e-15. */
  function normInv(p) {
    if (!(p > 0)) return p === 0 ? -Infinity : NaN;
    if (!(p < 1)) return p === 1 ? Infinity : NaN;
    if (p > 0.5) return -normInv(1 - p);
    const q = p - 0.5;
    let x;
    if (Math.abs(q) <= 0.42) {
      const r = q * q;
      x = q * (((-25.44106049637 * r + 41.39119773534) * r - 18.61500062529) * r + 2.50662823884)
        / ((((3.13082909833 * r - 21.06224101826) * r + 23.08336743743) * r - 8.47351093090) * r + 1);
    } else {
      const r = Math.sqrt(-Math.log(p));
      x = -(((2.32121276858 * r + 4.85014127135) * r - 2.29796479134) * r - 2.78718931138) / ((1.63706781897 * r + 3.54388924762) * r + 1);
    }
    for (let i = 0; i < 6; i++) {
      const e = normCdf(x) - p;
      const u = e * Math.exp(0.5 * x * x + LN_SQRT_2PI);
      const step = u / (1 + 0.5 * x * u);
      x -= step;
      if (Math.abs(step) <= 1e-16 * Math.max(1, Math.abs(x))) break;
    }
    return x;
  }

  /* Student t. Two-sided P(|T| > |t|) = I_{df/(df+t^2)}(df/2, 1/2), computed without subtracting from 1. */
  function tTwoSided(t, df) {
    if (Number.isNaN(t) || !(df > 0)) return NaN;
    if (df === Infinity) return 2 * normSf(Math.abs(t));
    /* far tail (df / t² below e^-600): the leading term of the beta function, in logs so it cannot underflow early;
       the next term is smaller by a factor of about df / t², far below rounding */
    const lx = Math.log(df) - 2 * Math.log(Math.abs(t));
    if (lx < -600) return Math.exp(df / 2 * lx - Math.log(df / 2) - (lnGamma(df / 2) + lnGamma(0.5) - lnGamma(df / 2 + 0.5)));
    const t2 = t * t;
    if (!isFinite(t2)) {   /* |t| above about 1e154: the same beta function written with r = √df / |t|, which cannot overflow */
      const r = Math.sqrt(df) / Math.abs(t), r2 = r * r;
      return Math.min(1, ibeta(df / 2, 0.5, r2 / (1 + r2), 1 / (1 + r2)));
    }
    return Math.min(1, ibeta(df / 2, 0.5, df / (df + t2), t2 / (df + t2)));
  }
  const tSf = (t, df) => (t >= 0 ? 0.5 * tTwoSided(t, df) : 1 - 0.5 * tTwoSided(t, df));
  const tCdf = (t, df) => tSf(-t, df);
  const tLnPdf = (t, df) => lnGamma((df + 1) / 2) - lnGamma(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * (isFinite(t * t) ? Math.log1p(t * t / df) : 2 * Math.log(Math.abs(t)) - Math.log(df));
  const tPdf = (t, df) => Math.exp(tLnPdf(t, df));
  /* Inverse t by Newton's method on log P(T <= x) from the normal quantile, kept inside a shrinking bracket.
     On log scales the power-law tail converges in a few steps, and the stop is relative in p, so deep tails
     (p far below 1e-12) are solved as accurately as p near 0.5. */
  function tInv(p, df) {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    if (df === Infinity) return normInv(p);
    if (p === 0.5) return 0;
    if (p > 0.5) return -tInv(1 - p, df);
    if (p < 2.2250738585072014e-308) return NaN;   /* subnormal p carries too few digits to invert */
    if (tCdf(-Number.MAX_VALUE, df) > p) return -Infinity;   /* the quantile lies beyond the largest double (df well below 1) */
    const lp = Math.log(p);
    let lo = -Infinity, hi = 0, x = normInv(p);
    if (!(x > -1e300)) x = -1e300;
    if (df < 3) x = Math.min(x, -1e-3);
    for (let i = 0; i < 300; i++) {
      const F = tCdf(x, df), f = Math.log(F) - lp;
      if (f > 0) hi = Math.min(hi, x); else lo = Math.max(lo, x);
      if (Math.abs(f) <= 1e-14) break;
      /* below −1 the step is taken in log|x|, where the power-law tail of log P is close to a straight line */
      const g = f * Math.exp(Math.log(F) - tLnPdf(x, df));   /* F / density in logs: both underflow far in the tail */
      let nx = x < -1 ? x * Math.exp(-g / x) : x - g;
      /* outside the bracket: bisect, geometrically while the bracket spans orders of magnitude */
      if (!(nx > lo && nx < hi)) nx = lo === -Infinity ? Math.max(x * 2, -Number.MAX_VALUE) : hi < 0 && lo / hi > 4 ? -Math.sqrt(-lo) * Math.sqrt(-hi) : (lo + hi) / 2;
      if (Math.abs(nx - x) <= 1e-15 * Math.abs(x)) { x = nx; break; }
      x = nx;
    }
    return x;
  }
  /* F upper tail P(F > f) with d1 and d2 degrees of freedom. */
  function fSf(f, d1, d2) {
    if (!(f > 0)) return 1;
    if (!isFinite(f)) return 0;
    return ibeta(d2 / 2, d1 / 2, d2 / (d2 + d1 * f), d1 * f / (d2 + d1 * f));
  }
  const chi2Sf = (x, k) => (x > 0 ? gammaQ(k / 2, x / 2) : 1);

  /* log C(n, k) and C(n, k) */
  const lnChoose = (n, k) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1);
  function choose(n, k) {
    if (k < 0 || k > n) return 0;
    k = Math.min(k, n - k);
    let r = 1;
    for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
    return Math.round(r) <= Number.MAX_SAFE_INTEGER ? Math.round(r) : r;
  }

  /* ---------- small helpers ---------- */

  /* Neumaier's compensated sum: order-independent to rounding for the sizes Tally handles. */
  function sum(a) {
    let s = 0, c = 0;
    for (const v of a) {
      const t = s + v;
      c += Math.abs(s) >= Math.abs(v) ? (s - t) + v : (v - t) + s;
      s = t;
    }
    return s + c;
  }
  /* Two-pass mean, with the second pass removing rounding left by the first. */
  function mean(a) {
    const n = a.length;
    if (!n) return NaN;
    const m = sum(a) / n;
    let r = 0;
    for (const v of a) r += v - m;
    return m + r / n;
  }
  function sumSquares(a, m) {
    if (m === undefined) m = mean(a);
    let s = 0, c = 0;
    for (const v of a) { const d = v - m; s += d * d; c += d; }
    return s - c * c / a.length;   /* corrected two-pass (Chan, Golub and LeVeque) */
  }
  const variance = a => (a.length > 1 ? sumSquares(a) / (a.length - 1) : NaN);
  const sd = a => Math.sqrt(variance(a));
  const sorted = a => Float64Array.from(a).sort();

  /* Quantile, Hyndman and Fan type 7, of an already sorted array. */
  function quantileSorted(s, p) {
    const n = s.length;
    if (!n) return NaN;
    const h = (n - 1) * p, lo = Math.floor(h), hi = Math.min(n - 1, lo + 1);
    return s[lo] + (h - lo) * (s[hi] - s[lo]);
  }
  const quantile = (a, p) => quantileSorted(sorted(a), p);
  const median = a => quantile(a, 0.5);

  /* Midranks (1-based) of the values, and the sizes of the groups of tied values. -0 counts as 0. */
  function rank(a) {
    const n = a.length, idx = Array.from({ length: n }, (_, i) => i);
    const v = a.map(x => (x === 0 ? 0 : x));
    idx.sort((i, j) => v[i] - v[j] || i - j);
    const ranks = new Float64Array(n), ties = [];
    for (let i = 0; i < n;) {
      let j = i;
      while (j + 1 < n && v[idx[j + 1]] === v[idx[i]]) j++;
      const r = (i + j + 2) / 2;
      for (let k = i; k <= j; k++) ranks[idx[k]] = r;
      if (j > i) ties.push(j - i + 1);
      i = j + 1;
    }
    return { ranks, ties };
  }
  const tieSum = ties => ties.reduce((s, t) => s + (t * t * t - t), 0);

  /* ---------- descriptive statistics ---------- */

  function describe(values, conf = 0.95) {
    const x = values.filter(Number.isFinite), n = x.length;
    const out = { n, mean: null, sd: null, variance: null, sem: null, ci: null, median: null, q1: null, q3: null, iqr: null,
      min: null, max: null, range: null, sum: null, skewness: null, kurtosis: null, geomean: null, cv: null, ss: null, conf };
    if (!n) return out;
    const s = sorted(x), m = mean(x);
    Object.assign(out, { mean: m, sum: sum(x), min: s[0], max: s[n - 1], range: s[n - 1] - s[0], median: quantileSorted(s, 0.5),
      q1: quantileSorted(s, 0.25), q3: quantileSorted(s, 0.75) });
    out.iqr = out.q3 - out.q1;
    out.ss = sumSquares(x, m);
    if (n > 1) {
      out.variance = out.ss / (n - 1);
      out.sd = Math.sqrt(out.variance);
      out.sem = out.sd / Math.sqrt(n);
      const tc = tInv(1 - (1 - conf) / 2, n - 1);
      out.ci = [m - tc * out.sem, m + tc * out.sem];
      if (m !== 0) out.cv = out.sd / Math.abs(m);
    }
    const m2 = out.ss / n;
    if (m2 > 0) {
      let s3 = 0, s4 = 0;
      for (const v of x) { const d = v - m; s3 += d * d * d; s4 += d * d * d * d; }
      const g1 = (s3 / n) / Math.pow(m2, 1.5), g2 = (s4 / n) / (m2 * m2) - 3;
      if (n > 2) out.skewness = Math.sqrt(n * (n - 1)) / (n - 2) * g1;                  /* adjusted Fisher-Pearson G1 */
      if (n > 3) out.kurtosis = (n - 1) / ((n - 2) * (n - 3)) * ((n + 1) * g2 + 6);     /* excess kurtosis G2 */
    }
    if (s[0] > 0) out.geomean = Math.exp(mean(x.map(Math.log)));
    return out;
  }

  /* ---------- t tests ---------- */

  function tPValue(t, df, alternative) {
    if (alternative === 'less') return tCdf(t, df);
    if (alternative === 'greater') return tSf(t, df);
    return tTwoSided(t, df);
  }
  function tInterval(est, se, df, conf, alternative) {
    if (alternative === 'less') return [-Infinity, est + tInv(conf, df) * se];
    if (alternative === 'greater') return [est - tInv(conf, df) * se, Infinity];
    const tc = tInv(1 - (1 - conf) / 2, df);
    return [est - tc * se, est + tc * se];
  }

  /* Welch's unequal-variances t test: Tally's default for comparing the means of two independent groups. */
  function welch(x, y, { alternative = 'two-sided', mu = 0, conf = 0.95 } = {}) {
    const n1 = x.length, n2 = y.length;
    if (n1 < 2 || n2 < 2) return fail('insufficient_n', 'Each group needs at least 2 values.');
    const m1 = mean(x), m2 = mean(y), v1 = variance(x), v2 = variance(y);
    const a = v1 / n1, b = v2 / n2, se = Math.sqrt(a + b);
    if (!(se > 0)) return fail('zero_standard_error', 'Every value within each group is identical, so there is no spread to compare against.');
    const t = (m1 - m2 - mu) / se;
    const df = (a + b) * (a + b) / (a * a / (n1 - 1) + b * b / (n2 - 1));
    const diff = m1 - m2;
    return { ok: true, method: 'welch-t/1', name: "Welch's t test", t, df, p: tPValue(t, df, alternative), alternative, diff, se,
      ci: tInterval(diff, se, df, conf, alternative), conf, n1, n2, mean1: m1, mean2: m2, sd1: Math.sqrt(v1), sd2: Math.sqrt(v2) };
  }

  /* Student's t test with pooled variance: an explicit choice, assuming equal variances. */
  function studentT(x, y, { alternative = 'two-sided', mu = 0, conf = 0.95 } = {}) {
    const n1 = x.length, n2 = y.length;
    if (n1 < 2 || n2 < 2) return fail('insufficient_n', 'Each group needs at least 2 values.');
    const m1 = mean(x), m2 = mean(y), df = n1 + n2 - 2;
    const sp2 = (sumSquares(x, m1) + sumSquares(y, m2)) / df, se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
    if (!(se > 0)) return fail('zero_standard_error', 'Every value within each group is identical, so there is no spread to compare against.');
    const t = (m1 - m2 - mu) / se, diff = m1 - m2;
    return { ok: true, method: 'student-t/1', name: "Student's t test", t, df, p: tPValue(t, df, alternative), alternative, diff, se,
      ci: tInterval(diff, se, df, conf, alternative), conf, n1, n2, mean1: m1, mean2: m2, sd1: sd(x), sd2: sd(y), pooledSd: Math.sqrt(sp2) };
  }

  /* One-sample t test of the mean against mu. */
  function oneSampleT(x, { alternative = 'two-sided', mu = 0, conf = 0.95 } = {}) {
    const n = x.length;
    if (n < 2) return fail('insufficient_n', 'At least 2 values are needed.');
    const m = mean(x), s = sd(x), se = s / Math.sqrt(n);
    if (!(se > 0)) return fail('zero_standard_error', 'All the values are identical, so there is no spread to compare against.');
    const t = (m - mu) / se, df = n - 1;
    return { ok: true, method: 'one-sample-t/1', name: 'One-sample t test', t, df, p: tPValue(t, df, alternative), alternative,
      diff: m - mu, se, ci: tInterval(m - mu, se, df, conf, alternative), conf, n, mean: m, sd: s };
  }

  /* Paired t test: the one-sample t test of the differences x[i] - y[i]. Pairs are matched by the caller
     (by subject, never by position in a list). */
  function pairedT(x, y, opts = {}) {
    if (x.length !== y.length) return fail('unmatched', 'Paired data need the same number of values in each condition.');
    const d = x.map((v, i) => v - y[i]);
    const r = oneSampleT(d, opts);
    if (!r.ok) return r;
    return Object.assign(r, { method: 'paired-t/1', name: 'Paired t test', meanDiff: r.mean, sdDiff: r.sd, n: d.length });
  }

  /* ---------- rank tests ---------- */

  /* Exact null distribution of U for sizes m and n without ties: the coefficients of the Gaussian
     binomial [m+n choose m]_q, built one factor at a time. counts[u] / C(m+n, m) = P(U = u). */
  function mwuCounts(m, n) {
    if (m > n) [m, n] = [n, m];
    const len = m * n + 1, c = new Float64Array(len);
    c[0] = 1;
    for (let i = 1; i <= m; i++) {
      const k = n + i;
      for (let u = len - 1; u >= k; u--) c[u] -= c[u - k];   /* times (1 - q^(n+i)) */
      for (let u = i; u < len; u++) c[u] += c[u - i];        /* divided by (1 - q^i) */
    }
    return c;
  }

  /* Small, fast, seeded generator (sfc32, public domain), so Monte Carlo results repeat exactly.
     Version sfc32-v2 (11 November 2026, pipeline/tally-v1/QUESTIONS.md): g() is unchanged (one 32-bit output);
     g.double() has 53 bits; g.int(k) rejects instead of scaling, so every whole number below k is equally
     likely; g.normal() takes its radius from a 53-bit draw, so the tails are not cut off near 6.7 SD.
     The seed is reduced to a whole number from 0 to 2^32 - 1, and g.seed is the seed actually used.
     Any change to the stream of draws needs a new version name and new known answers in the tests. */
  const RNG_VERSION = 'sfc32-v2';
  function rng(seed = 20261023) {
    let a = 0x9e3779b9, b = 0x243f6a88, c = 0xb7e15162, d = seed >>> 0;
    const used = d;
    if (!Number.isInteger(seed) && typeof console !== 'undefined') console.warn(`Tally rng: seed ${seed} is not a whole number; using ${used}`);
    const u32 = () => {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      const t = (a + b | 0) + d | 0;
      d = d + 1 | 0;
      a = b ^ b >>> 9;
      b = c + (c << 3) | 0;
      c = (c << 21 | c >>> 11);
      c = c + t | 0;
      return t >>> 0;
    };
    const next = () => u32() / 4294967296;
    for (let i = 0; i < 15; i++) u32();
    /* 53 bits in [0, 1): the top 27 bits of one output, then the top 26 bits of the next */
    next.double = () => { const hi = u32() >>> 5, lo = u32() >>> 6; return (hi * 67108864 + lo) / 9007199254740992; };
    let spare = null;
    next.normal = () => {   /* Box-Muller */
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0; while (u === 0) u = next.double();
      const v = next(), r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    };
    /* A whole number from 0 to k - 1, each equally likely: outputs past the last full block of k are drawn again. */
    next.int = k => {
      if (typeof k !== 'number' || !Number.isInteger(k) || k < 1 || k > 4294967296) throw new RangeError('rng.int needs a whole number from 1 to 2^32');
      const limit = 4294967296 - 4294967296 % k;
      let x = u32(); while (x >= limit) x = u32();
      return x % k;
    };
    next.seed = used;
    next.version = RNG_VERSION;
    return next;
  }

  /* Mann-Whitney U (Wilcoxon rank-sum). U1 counts the pairs in which group 1's value is larger (ties count
     a half), so U1 / (n1 n2) is the probability of superiority. Method 'auto' (tally/docs/log.md):
     exact without ties when the smaller group has at most 8; with ties, every relabelling when there are at
     most 200,000 (exact, conditional on the tied values); Monte Carlo (99,999 relabellings, fixed seed) when
     the smaller group is under 10; otherwise the normal approximation with tie and continuity corrections.
     Two-sided P on every path is twice the smaller one-sided P, capped at 1, as R wilcox.test (4.5 on, exact with
     ties) and SciPy permutation_test do; coin's |U - mu| rule differs when ties make the null skewed
     (pipeline/tally-v1/QUESTIONS.md, 18 November 2026). */
  function mannWhitney(x, y, { alternative = 'two-sided', method = 'auto', continuity = true, iterations = 99999, seed = 20261023 } = {}) {
    const n1 = x.length, n2 = y.length, N = n1 + n2;
    if (n1 < 1 || n2 < 1) return fail('insufficient_n', 'Each group needs at least 1 value.');
    const { ranks, ties } = rank(x.concat(y));
    let R1 = 0;
    for (let i = 0; i < n1; i++) R1 += ranks[i];
    const U1 = R1 - n1 * (n1 + 1) / 2, U2 = n1 * n2 - U1, mu = n1 * n2 / 2;
    const base = { ok: true, name: 'Mann-Whitney U test', U1, U2, n1, n2, alternative, ties: ties.length, tiedValues: ties.reduce((s, t) => s + t, 0),
      ps: U1 / (n1 * n2), median1: median(x), median2: median(y) };
    if (ties.length === 1 && ties[0] === N)
      return Object.assign(base, { method: 'mann-whitney/all-tied', how: 'all values tied', p: 1, status: 'all_tied_no_rank_information',
        message: 'Every value is the same, so the ranks carry no information.' });
    const total = choose(N, n1), small = Math.min(n1, n2);
    if (method === 'auto') method = !ties.length && small <= 8 ? 'exact' : ties.length && total <= 200000 ? 'permutation' : ties.length && small < 10 ? 'montecarlo' : 'asymptotic';
    if (method === 'exact' && ties.length) method = total <= 200000 ? 'permutation' : 'asymptotic';
    if (method === 'exact') {
      const c = mwuCounts(n1, n2), u = Math.round(U1);
      let le = 0, ge = 0;
      for (let k = 0; k <= u; k++) le += c[k];
      for (let k = u; k < c.length; k++) ge += c[k];
      const pl = le / total, pg = ge / total;
      const p = alternative === 'less' ? pl : alternative === 'greater' ? pg : Math.min(1, 2 * Math.min(pl, pg));
      return Object.assign(base, { method: 'mann-whitney/exact', how: 'exact', p, minP: alternative === 'two-sided' ? Math.min(1, 2 / total) : 1 / total });
    }
    /* doubled ranks are whole numbers, so relabellings are compared exactly */
    const r2 = Array.from(ranks, r => Math.round(2 * r));
    const D = s1 => s1 - n1 * (N + 1);   /* 2 (U1 - mu): the doubled rank sum minus its expected value */
    let obs = 0; for (let i = 0; i < n1; i++) obs += r2[i];
    const dObs = D(obs);
    /* one-sided counts at or below and at or above the observed; two-sided doubles the smaller tail */
    const tails = (le, ge, count, add) => {
      const pl = (le + add) / (count + add), pg = (ge + add) / (count + add);
      return alternative === 'less' ? pl : alternative === 'greater' ? pg : Math.min(1, 2 * Math.min(pl, pg));
    };
    if (method === 'permutation') {
      let le = 0, ge = 0, count = 0;
      const pick = Array.from({ length: n1 }, (_, i) => i);
      for (;;) {
        let s = 0; for (const i of pick) s += r2[i];
        const d = D(s);
        count++; if (d <= dObs) le++; if (d >= dObs) ge++;
        let i = n1 - 1;
        while (i >= 0 && pick[i] === N - n1 + i) i--;
        if (i < 0) break;
        pick[i]++;
        for (let j = i + 1; j < n1; j++) pick[j] = pick[j - 1] + 1;
      }
      return Object.assign(base, { method: 'mann-whitney/permutation', how: 'exact (every relabelling)', p: tails(le, ge, count, 0), relabellings: count });
    }
    if (method === 'montecarlo') {
      const g = rng(seed), idx = r2.slice();
      let le = 0, ge = 0;
      for (let it = 0; it < iterations; it++) {
        for (let i = 0; i < n1; i++) { const j = i + g.int(N - i); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
        let s = 0; for (let i = 0; i < n1; i++) s += idx[i];
        const d = D(s);
        if (d <= dObs) le++; if (d >= dObs) ge++;
      }
      /* each tail as (b + 1) / (B + 1) (Phipson and Smyth 2010; SciPy permutation_test); the error is that of
         the tail used, doubled for two-sided */
      const p = tails(le, ge, iterations, 1);
      const q = alternative === 'less' ? (le + 1) / (iterations + 1) : alternative === 'greater' ? (ge + 1) / (iterations + 1) : Math.min(le + 1, ge + 1) / (iterations + 1);
      const mcError = (alternative === 'two-sided' ? 2 : 1) * Math.sqrt(q * (1 - q) / iterations);
      return Object.assign(base, { method: 'mann-whitney/montecarlo', how: `Monte Carlo (${iterations.toLocaleString('en-GB')} relabellings, seed ${g.seed}, generator ${g.version})`, p,
        mcError, iterations, seed: g.seed, generator: g.version });
    }
    const sigma = Math.sqrt(n1 * n2 / 12 * ((N + 1) - tieSum(ties) / (N * (N - 1))));
    if (!(sigma > 0)) return fail('zero_variance', 'The ranks have no spread.');
    const cc = continuity ? 0.5 : 0;
    let z, p;
    if (alternative === 'less') { z = (U1 - mu + cc) / sigma; p = normCdf(z); }
    else if (alternative === 'greater') { z = (U1 - mu - cc) / sigma; p = normSf(z); }
    else { z = Math.max(0, Math.abs(U1 - mu) - cc) / sigma; p = Math.min(1, 2 * normSf(z)); }
    return Object.assign(base, { method: 'mann-whitney/asymptotic', how: 'normal approximation' + (continuity ? ' with continuity correction' : ''), p, z, sigma });
  }

  /* Exact distribution of the signed-rank sum W+ for n untied ranks: counts of subsets of 1..n by their sum. */
  function signedRankCounts(n) {
    const max = n * (n + 1) / 2, c = new Float64Array(max + 1);
    c[0] = 1;
    for (let k = 1; k <= n; k++) for (let s = max; s >= k; s--) c[s] += c[s - k];
    return c;
  }

  /* x - y, or x - mu, without floating-point dust: 1.3 - 1.1 and 1.1 - 0.9 are both 0.2 and must tie, and
     0.3 - 0.1 - 0.2 is zero. Each difference is rounded to a binary quantum about 1e-12 of the largest value
     involved, far below any measured precision. */
  function differences(x, y, mu = 0) {
    let big = Math.abs(mu);
    for (let i = 0; i < x.length; i++) big = Math.max(big, Math.abs(x[i]), y ? Math.abs(y[i]) : 0);
    const d = x.map((v, i) => v - (y ? y[i] : 0) - mu);
    if (!(big > 0) || !Number.isFinite(big)) return d;
    const q = Math.pow(2, Math.floor(Math.log2(big)) - 40);
    return d.map(v => Math.sign(v) * Math.round(Math.abs(v) / q) * q);   /* halves away from zero, the same for either sign */
  }

  /* Wilcoxon signed-rank test on paired differences x - y, on x itself, or on x - mu (one sample against a
     known value). Zero differences are dropped and counted (Wilcoxon's convention). Exact without ties when
     n <= 50; with ties, every sign flip when n <= 20; otherwise the normal approximation with tie and
     continuity corrections. */
  function wilcoxon(x, y, { alternative = 'two-sided', method = 'auto', continuity = true, mu = 0 } = {}) {
    let d = differences(x, y, mu);
    const zeros = d.filter(v => v === 0).length;
    d = d.filter(v => v !== 0);
    const n = d.length;
    if (n < 1) return fail('insufficient_n', 'Every difference is zero, so there is nothing to rank.');
    const { ranks, ties } = rank(d.map(Math.abs));
    let Wp = 0;
    for (let i = 0; i < n; i++) if (d[i] > 0) Wp += ranks[i];
    const Wm = n * (n + 1) / 2 - Wp, centre = n * (n + 1) / 4;
    const base = { ok: true, name: 'Wilcoxon signed-rank test', Wplus: Wp, Wminus: Wm, n, zeros, ties: ties.length, alternative, medianDiff: median(d) };
    if (method === 'auto') method = !ties.length && n <= 50 ? 'exact' : ties.length && n <= 20 ? 'permutation' : 'asymptotic';
    if (method === 'exact' && ties.length) method = n <= 20 ? 'permutation' : 'asymptotic';
    if (method === 'exact') {
      const c = signedRankCounts(n), total = Math.pow(2, n), w = Math.round(Wp);
      let le = 0, ge = 0;
      for (let k = 0; k <= w; k++) le += c[k];
      for (let k = w; k < c.length; k++) ge += c[k];
      const pl = le / total, pg = ge / total;
      const p = alternative === 'less' ? pl : alternative === 'greater' ? pg : Math.min(1, 2 * Math.min(pl, pg));
      return Object.assign(base, { method: 'wilcoxon/exact', how: 'exact', p, minP: alternative === 'two-sided' ? Math.min(1, 2 / total) : 1 / total });
    }
    if (method === 'permutation') {
      const r2 = Array.from(ranks, r => Math.round(2 * r)), all = r2.reduce((s, v) => s + v, 0);
      const obs = 2 * Math.round(2 * Wp) - all;   /* W+ - W- in doubled units */
      let hits = 0;
      const total = 1 << n;
      for (let mask = 0; mask < total; mask++) {
        let s = 0;
        for (let i = 0; i < n; i++) if (mask & (1 << i)) s += r2[i];
        const dd = 2 * s - all;
        if (alternative === 'less' ? dd <= obs : alternative === 'greater' ? dd >= obs : Math.abs(dd) >= Math.abs(obs)) hits++;
      }
      return Object.assign(base, { method: 'wilcoxon/permutation', how: 'exact (every sign flip)', p: hits / total });
    }
    const sigma = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - tieSum(ties) / 48);
    if (!(sigma > 0)) return fail('zero_variance', 'The ranks have no spread.');
    const cc = continuity ? 0.5 : 0;
    let z, p;
    if (alternative === 'less') { z = (Wp - centre + cc) / sigma; p = normCdf(z); }
    else if (alternative === 'greater') { z = (Wp - centre - cc) / sigma; p = normSf(z); }
    else { z = Math.max(0, Math.abs(Wp - centre) - cc) / sigma; p = Math.min(1, 2 * normSf(z)); }
    return Object.assign(base, { method: 'wilcoxon/asymptotic', how: 'normal approximation' + (continuity ? ' with continuity correction' : ''), p, z });
  }

  /* ---------- more than two groups ---------- */

  /* Ordinary one-way ANOVA: the total sum of squares split into between-group and within-group parts. */
  function anova(groups) {
    const k = groups.length, N = groups.reduce((s, g) => s + g.length, 0);
    if (k < 2) return fail('insufficient_groups', 'At least 2 groups are needed.');
    if (groups.some(g => g.length < 1)) return fail('empty_group', 'Every group needs at least 1 value.');
    if (N <= k) return fail('insufficient_n', 'There must be more values than groups.');
    const all = groups.flat(), grand = mean(all), means = groups.map(mean);
    const ssb = sum(groups.map((g, i) => g.length * (means[i] - grand) * (means[i] - grand)));
    const ssw = sum(groups.map((g, i) => sumSquares(g, means[i])));
    const sst = sumSquares(all, grand);
    const dfb = k - 1, dfw = N - k, msb = ssb / dfb, msw = ssw / dfw;
    if (!(msw > 0)) return fail('zero_within_variance', 'Every value within each group is identical, so there is no spread to compare against.');
    const F = msb / msw;
    return { ok: true, method: 'anova-oneway/1', name: 'One-way ANOVA', F, df1: dfb, df2: dfw, p: fSf(F, dfb, dfw), ssb, ssw, sst, msb, msw,
      eta2: sst > 0 ? ssb / sst : null, grand, means, ns: groups.map(g => g.length), k, N };
  }

  /* Welch's one-way ANOVA (does not assume equal variances). */
  function welchAnova(groups) {
    const k = groups.length;
    if (k < 2) return fail('insufficient_groups', 'At least 2 groups are needed.');
    if (groups.some(g => g.length < 2)) return fail('insufficient_n', 'Every group needs at least 2 values.');
    const n = groups.map(g => g.length), m = groups.map(mean), v = groups.map(variance);
    if (v.some(s => !(s > 0))) return fail('zero_group_variance', 'A group whose values are all identical has no spread, so Welch weights cannot be formed.');
    const w = n.map((ni, i) => ni / v[i]), W = sum(w), mw = sum(w.map((wi, i) => wi * m[i])) / W;
    const A = sum(w.map((wi, i) => wi * (m[i] - mw) * (m[i] - mw))) / (k - 1);
    const L = sum(w.map((wi, i) => (1 - wi / W) * (1 - wi / W) / (n[i] - 1)));
    const B = 1 + 2 * (k - 2) / (k * k - 1) * L;
    const F = A / B, df1 = k - 1, df2 = (k * k - 1) / (3 * L);
    return { ok: true, method: 'welch-anova/1', name: "Welch's one-way ANOVA", F, df1, df2, p: fSf(F, df1, df2), means: m, ns: n, k };
  }

  /* Kruskal-Wallis H with the tie correction, against chi-square with k - 1 degrees of freedom. */
  function kruskal(groups) {
    const k = groups.length;
    if (k < 2) return fail('insufficient_groups', 'At least 2 groups are needed.');
    if (groups.some(g => g.length < 1)) return fail('empty_group', 'Every group needs at least 1 value.');
    const all = groups.flat(), N = all.length, { ranks, ties } = rank(all);
    const C = 1 - tieSum(ties) / (N * N * N - N);
    if (!(C > 0)) return fail('all_tied', 'Every value is the same, so the ranks carry no information.');
    let off = 0, s = 0;
    const meanRanks = groups.map(g => { let r = 0; for (let i = 0; i < g.length; i++) r += ranks[off + i]; off += g.length; s += r * r / g.length; return r / g.length; });
    const H = (12 / (N * (N + 1)) * s - 3 * (N + 1)) / C, df = k - 1;
    return { ok: true, method: 'kruskal-wallis/1', name: 'Kruskal-Wallis test', H, df, p: chi2Sf(H, df), meanRanks, ns: groups.map(g => g.length), ties: ties.length, k, N };
  }

  /* Brown-Forsythe test of equal spread: ANOVA on each value's distance from its group's median. */
  function brownForsythe(groups) {
    if (groups.some(g => g.length < 2)) return fail('insufficient_n', 'Every group needs at least 2 values.');
    const z = groups.map(g => { const md = median(g); return g.map(v => Math.abs(v - md)); });
    const r = anova(z);
    if (!r.ok) return r.status === 'zero_within_variance' ? fail('zero_spread', 'The spread cannot be compared: within every group the values sit at equal distances from the median.') : r;
    return { ok: true, method: 'brown-forsythe/1', name: 'Brown-Forsythe test', F: r.F, df1: r.df1, df2: r.df2, p: r.p, sds: groups.map(sd) };
  }

  /* ---------- Shapiro-Wilk ---------- */

  /* Royston's coefficients (Applied Statistics 1995, algorithm AS R94), transcribed from SciPy's translation
     (scipy/stats/_ansari_swilk_statistics.pyx, 2026-10-23). poly(c, x) = c[0] + c[1] x + c[2] x^2 + ... */
  const SW = {
    c1: [0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056],
    c2: [0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633],
    c3: [0.5440, -0.39978, 0.025054, -0.0006714],
    c4: [1.3822, -0.77857, 0.062767, -0.0020322],
    c5: [-1.5861, -0.31082, -0.083751, 0.0038915],
    c6: [-0.4803, -0.082676, 0.0030302],
    g: [-2.273, 0.459],
  };
  const poly = (c, x) => { let r = 0; for (let i = c.length - 1; i >= 0; i--) r = r * x + c[i]; return r; };

  /* Shapiro-Wilk W and its p value (Royston's approximation, with accurate normal functions as in R).
     The states never say "normal": a large p only means no departure was detected. */
  function shapiroWilk(values) {
    const x = sorted(values.filter(Number.isFinite)), n = x.length;
    if (n < 3) return fail('insufficient_n', 'Shapiro-Wilk needs at least 3 values.');
    const range = x[n - 1] - x[0];
    if (!(range > 4 * Number.EPSILON * Math.abs(x[0])) || !(range > 0)) return fail('constant', 'All the values are identical, so there is no shape to test.');
    const nn2 = Math.floor(n / 2), a = swCoefficients(n, nn2);
    /* W as the squared correlation of the data with the coefficients, as 1 - W for precision near 1 */
    const full = new Float64Array(n);
    for (let i = 0; i < nn2; i++) { full[i] = -a[i]; full[n - 1 - i] = a[i]; }
    let sa = 0, sx = 0;
    for (let i = 0; i < n; i++) { sa += full[i]; sx += x[i] / range; }
    sa /= n; sx /= n;
    let ssa = 0, ssx = 0, sax = 0;
    for (let i = 0; i < n; i++) { const da = full[i] - sa, dx = x[i] / range - sx; ssa += da * da; ssx += dx * dx; sax += da * dx; }
    const ssassx = Math.sqrt(ssa * ssx), w1 = (ssassx - sax) * (ssassx + sax) / (ssa * ssx), W = 1 - w1;
    const out = { ok: true, method: 'shapiro-wilk/royston-1995', name: 'Shapiro-Wilk test', W, n };
    if (n === 3) {
      out.p = W < 0.75 ? 0 : Math.max(0, 1 - 6 / Math.PI * Math.acos(Math.sqrt(W)));
    } else {
      let y = Math.log(w1), mm, s;
      if (n <= 11) {
        const gamma = poly(SW.g, n);
        if (y >= gamma) { out.p = 1e-19; out.pBound = true; }
        else { y = -Math.log(gamma - y); mm = poly(SW.c3, n); s = Math.exp(poly(SW.c4, n)); }
      } else {
        const xx = Math.log(n);
        mm = poly(SW.c5, xx); s = Math.exp(poly(SW.c6, xx));
      }
      if (out.p === undefined) out.p = normSf((y - mm) / s);
    }
    /* how Tally words the result (tally/docs/log.md, "Shapiro-Wilk regimes") */
    if (n > 5000) { out.state = 'too_large'; out.pSuppressed = true; }
    else if (n < 6) out.state = out.p < 0.05 ? 'departure_low_power' : 'low_power';
    else out.state = out.p < 0.05 ? 'departure' : 'no_departure';
    return out;
  }

  /* The coefficients depend only on n, so they are kept for the last few sizes used (simulations reuse them). */
  const swCache = new Map();
  function swCoefficients(n, nn2) {
    if (swCache.has(n)) return swCache.get(n);
    const a = new Float64Array(nn2);
    if (n === 3) a[0] = Math.SQRT1_2;
    else {
      const an25 = n + 0.25, m = new Float64Array(nn2);
      let summ2 = 0;
      for (let i = 0; i < nn2; i++) { m[i] = normInv((i + 1 - 0.375) / an25); summ2 += m[i] * m[i]; }
      summ2 *= 2;
      const ssumm2 = Math.sqrt(summ2), rsn = 1 / Math.sqrt(n);
      const a1 = poly(SW.c1, rsn) - m[0] / ssumm2;
      let i1, fac;
      if (n > 5) {
        i1 = 2;
        const a2 = -m[1] / ssumm2 + poly(SW.c2, rsn);
        fac = Math.sqrt((summ2 - 2 * m[0] * m[0] - 2 * m[1] * m[1]) / (1 - 2 * a1 * a1 - 2 * a2 * a2));
        a[1] = a2;
      } else {
        i1 = 1;
        fac = Math.sqrt((summ2 - 2 * m[0] * m[0]) / (1 - 2 * a1 * a1));
      }
      a[0] = a1;
      for (let i = i1; i < nn2; i++) a[i] = -m[i] / fac;
    }
    if (swCache.size > 8) swCache.delete(swCache.keys().next().value);
    swCache.set(n, a);
    return a;
  }

  /* ---------- relationships ---------- */

  function pearson(x, y, { conf = 0.95 } = {}) {
    const n = x.length;
    if (n !== y.length) return fail('unmatched', 'Both measurements are needed for every individual.');
    if (n < 3) return fail('insufficient_n', 'At least 3 pairs are needed.');
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    if (!(sxx > 0 && syy > 0)) return fail('constant', 'One of the measurements does not vary.');
    const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))), df = n - 2;
    const t = Math.abs(r) < 1 ? r * Math.sqrt(df / (1 - r * r)) : Math.sign(r) * Infinity;
    const out = { ok: true, method: 'pearson/1', name: "Pearson's correlation", r, t, df, p: Math.abs(r) < 1 ? tTwoSided(t, df) : 0, n };
    if (n > 3 && Math.abs(r) < 1) {
      const z = Math.atanh(r), h = normInv(1 - (1 - conf) / 2) / Math.sqrt(n - 3);
      out.ci = [Math.tanh(z - h), Math.tanh(z + h)];
    }
    return out;
  }
  /* Spearman's rho: Pearson's r of the ranks, with S = Σ d² = (n³ − n)(1 − ρ)/6 and a two-sided p that doubles the
     tail on the side of S nearer its end, as R's cor.test. Without ties: exact for n <= 20, from the null
     distribution of S tabulated below (every permutation counted); for 21 <= n <= 1290 the Edgeworth series of
     AS 89 (Best and Roberts 1975) as R uses, except that below 0.001, where the series is unreliable (it falls to 0
     or rises again; job O, 11 November 2026), p is reported as the bound 0.001 with pBound true (as Shapiro-Wilk's bound). With ties: exact
     over every ordering for n <= 9; above that, or above 1290 without ties, the t approximation
     t = ρ√[(n − 2)/(1 − ρ²)] on n − 2 df (as R and SciPy). */
  /* @@spearman-table begin (made by tests/random/spearman_table.py; do not edit by hand) */
  const SPEARMAN_LOWER = {
    3: [0.166666666667,0.5,0.5],
    4: [0.0416666666667,0.166666666667,0.208333333333,0.375,0.458333333333,0.541666666667],
    5: [0.00833333333333,0.0416666666667,0.0666666666667,0.116666666667,0.175,0.225,0.258333333333,0.341666666667,0.391666666667,0.475,0.525],
    6: [0.00138888888889,0.00833333333333,0.0166666666667,0.0291666666667,0.0513888888889,0.0680555555556,0.0875,0.120833333333,0.148611111111,0.177777777778,0.209722222222,0.248611111111,0.281944444444,0.329166666667,0.356944444444,0.401388888889,0.459722222222,0.5],
    7: [0.000198412698413,0.00138888888889,0.00337301587302,0.00615079365079,0.0119047619048,0.0170634920635,0.0240079365079,0.0331349206349,0.0440476190476,0.0547619047619,0.0694444444444,0.0833333333333,0.1,0.117857142857,0.133333333333,0.15119047619,0.176785714286,0.197817460317,0.222222222222,0.24880952381,0.277976190476,0.297420634921,0.330753968254,0.356547619048,0.39126984127,0.419841269841,0.453174603175,0.481746031746,0.518253968254],
    8: [2.48015873016e-05,0.000198412698413,0.000570436507937,0.00111607142857,0.00228174603175,0.00362103174603,0.00535714285714,0.00768849206349,0.0108878968254,0.0139632936508,0.0183779761905,0.0229166666667,0.0287946428571,0.0346974206349,0.0415426587302,0.0480902777778,0.0574900793651,0.0661458333333,0.0755704365079,0.0854910714286,0.0983134920635,0.10808531746,0.121527777778,0.13373015873,0.149603174603,0.16341765873,0.179935515873,0.194692460317,0.213938492063,0.230902777778,0.250396825397,0.268204365079,0.291071428571,0.309548611111,0.332291666667,0.351661706349,0.376016865079,0.39650297619,0.420064484127,0.44099702381,0.467435515873,0.488392857143,0.511607142857],
    9: [2.7557319224e-06,2.48015873016e-05,8.2671957672e-05,0.000176366843034,0.000374779541446,0.000655864197531,0.00101410934744,0.0015376984127,0.00225418871252,0.00303681657848,0.0041335978836,0.00538470017637,0.0069141313933,0.0086116622575,0.0106949955908,0.0127452601411,0.0155616181658,0.0184330908289,0.021626984127,0.0251598324515,0.0294449955908,0.0332809744268,0.0380180776014,0.042862654321,0.0483989197531,0.0539985670194,0.0602871472663,0.0663883377425,0.0737626763668,0.0809000220459,0.0888310185185,0.0968998015873,0.106261022928,0.1149085097,0.124958664021,0.13479111552,0.145596340388,0.15625,0.168129960317,0.179290674603,0.192661485891,0.205040233686,0.218311838624,0.231495260141,0.246665564374,0.260317460317,0.275854276896,0.290470679012,0.306701940035,0.321819885362,0.338872354497,0.354034391534,0.371770282187,0.387814153439,0.404990630511,0.421591159612,0.440046296296,0.455809082892,0.474195326279,0.490784832451,0.509215167549],
    10: [2.7557319224e-07,2.7557319224e-06,1.04717813051e-05,2.45260141093e-05,5.4012345679e-05,0.000102788800705,0.00016727292769,0.000266479276896,0.000403714726631,0.000574294532628,0.000799988977072,0.001086585097,0.00143160273369,0.00185267857143,0.00235532407407,0.00290922619048,0.00360725308642,0.0043890542328,0.00526537698413,0.0062783840388,0.00746472663139,0.00870287698413,0.0101165674603,0.0116796186067,0.0133760471781,0.0152799823633,0.0173258377425,0.0194835758377,0.0219011794533,0.0244893628748,0.0272153328924,0.0301579034392,0.0333675044092,0.0367132385362,0.0403028549383,0.0441382826279,0.048139329806,0.0524413029101,0.0569270833333,0.0615512014991,0.0667005621693,0.0720136133157,0.0774109898589,0.0831415343915,0.0893102402998,0.0956197641093,0.102219190917,0.109100253527,0.116268463404,0.123735394621,0.131580136684,0.13941385582,0.147829861111,0.156447585979,0.165203648589,0.174370315256,0.18394593254,0.193452932099,0.203455963404,0.213540839947,0.224138282628,0.234865244709,0.245883763228,0.256737488977,0.268330302028,0.280138062169,0.291828979277,0.303657958554,0.316070877425,0.328357032628,0.341044422399,0.353581900353,0.366503527337,0.379465388007,0.392511298501,0.405641258818,0.419113205467,0.432572200176,0.445811838624,0.459188161376,0.472985008818,0.486479828042,0.5],
    11: [2.50521083854e-08,2.7557319224e-07,1.17744909412e-06,3.03130511464e-06,6.93943402277e-06,1.41544412378e-05,2.44007535674e-05,4.05343113676e-05,6.38327721661e-05,9.50476992144e-05,0.000136032948533,0.0001920995671,0.000260090989258,0.000347172118005,0.000452340869008,0.000578904120571,0.00072989317781,0.000912923881674,0.00111852653519,0.0013644380311,0.00164963123296,0.00197039842873,0.00232596300305,0.00274563592272,0.00319855299022,0.00372134038801,0.00428701699535,0.00492298981882,0.00560773909732,0.00638716029341,0.0072000511063,0.00811675785634,0.00909729737855,0.0101771935626,0.0112989768719,0.0125648098044,0.0138666175645,0.0153056607744,0.0167924533029,0.0184240470178,0.0201243336139,0.0219931707953,0.0238786926808,0.0259566147587,0.0281141774892,0.0304454765913,0.0328058862434,0.0354078483245,0.0380461610149,0.0409070115841,0.0438183922559,0.0469582231041,0.0501554483325,0.0536244137807,0.0570895462562,0.0608657507616,0.0646825146304,0.0687645051708,0.0728562910855,0.0772880090588,0.0817477853936,0.0865201619368,0.0912838704505,0.0963883377425,0.101520688031,0.107038465007,0.112475899872,0.118310936748,0.124158950617,0.130375080167,0.13652507215,0.143110920715,0.149648594076,0.156593088624,0.163428406085,0.170758602894,0.177983355379,0.185667738897,0.19316849046,0.201174743466,0.209064303752,0.217412518038,0.225538344757,0.234201764671,0.242676767677,0.251697781385,0.260388608305,0.269656886324,0.278706083654,0.288267521445,0.297522947731,0.307328142536,0.316831083654,0.326905187791,0.33655786536,0.346856436388,0.356790900072,0.367264936067,0.377258698092,0.387926988135,0.398196523769,0.408964721621,0.419246282267,0.430166446208,0.44060052409,0.451625606261,0.462069704986,0.473102152477,0.483653799904,0.494733044733,0.505266955267],
    12: [2.08767569879e-09,2.50521083854e-08,1.18997514831e-07,3.36115787505e-07,8.03755144033e-07,1.73694618139e-06,3.17953008925e-06,5.48849941211e-06,9.00623296457e-06,1.39414983165e-05,2.06304112554e-05,3.00562670354e-05,4.19476678157e-05,5.75822711239e-05,7.70999512319e-05,0.00010147147734,0.000130678060366,0.000167498396665,0.000209719549997,0.000261397874245,0.000321975959997,0.000392835848565,0.000472430572257,0.00056822148402,0.000673304640319,0.000795995253461,0.000932439474106,0.00108888571562,0.00125877450096,0.00145604732844,0.00166599025974,0.00190653642911,0.00216565873684,0.00245748448439,0.00276631017516,0.0031188664088,0.0034868025493,0.0038989995023,0.004333394711,0.00481542650379,0.00531857304861,0.00588289892977,0.00646157966904,0.00710410153118,0.00777284668778,0.00850747053872,0.00926120079766,0.0100972397587,0.0109503433809,0.0118877452601,0.0128501929847,0.013900558996,0.0149710773409,0.016148140215,0.0173371717339,0.0186383323145,0.0199629959482,0.0214002395817,0.0228522660467,0.0244407847489,0.0260380069712,0.0277758445901,0.0295262562797,0.0314226925338,0.0333283312624,0.0354032366489,0.0374759458006,0.0397171449949,0.0419693483279,0.0443975970018,0.0468237851398,0.049453884914,0.0520690223164,0.0548914930556,0.0577047863723,0.0607367052636,0.0637535177336,0.0670026237908,0.0702196506233,0.0736796348906,0.0771169073339,0.0808043835344,0.0844481500688,0.0883664417822,0.0922327712475,0.0963837135408,0.100477188385,0.104855733259,0.10917157688,0.113796987317,0.11834369238,0.123205575931,0.12798179171,0.133081267369,0.138082352961,0.143430510462,0.148666739318,0.154244242608,0.159702261955,0.165520307239,0.171207367575,0.177269418307,0.183172062473,0.189456847326,0.195581528329,0.202093976304,0.20843524531,0.21516400154,0.221709127903,0.228647261304,0.235400954819,0.242561799376,0.24950036075,0.256856645155,0.263979631801,0.271531863359,0.278842137479,0.286573332949,0.294045475005,0.301947047776,0.309591414726,0.317664705087,0.325446816879,0.333654774848,0.341580009336,0.349941440697,0.357994766615,0.366474032655,0.374631500187,0.383218333717,0.391491466834,0.400192552593,0.408539386925,0.417308906693,0.425728039322,0.434579287418,0.443066776812,0.451958575921,0.460487142423,0.469419373547,0.477980038063,0.486945452792,0.495512891815,0.504487108185],
    13: [1.60590438368e-10,2.08767569879e-09,1.0920149809e-08,3.37239920573e-08,8.463116102e-08,1.92226754727e-07,3.73212178768e-07,6.69340947119e-07,1.14324333074e-06,1.83538812011e-06,2.8130627089e-06,4.21148424621e-06,6.07224565558e-06,8.54822903434e-06,1.17626072487e-05,1.58689047578e-05,2.09543221696e-05,2.74168025904e-05,3.5129158393e-05,4.46496019413e-05,5.60679032901e-05,6.97222659028e-05,8.55115178032e-05,0.000104548229548,0.00012622119393,0.000151600906809,0.000180556968751,0.000214009241787,0.00025146471327,0.000294810642033,0.000342513710569,0.000397109963082,0.000457481850711,0.000525669835566,0.000599899232712,0.00068419989861,0.000775251304765,0.000877024852719,0.00098719744119,0.00110945654782,0.00124067611915,0.00138677230691,0.00154170996185,0.00171289808443,0.00189573367091,0.0020957859977,0.00230699036689,0.00253936858538,0.00278389996706,0.00305040815023,0.00333096703322,0.00363552551487,0.00395452348577,0.0043017540587,0.0046623793195,0.00505296642015,0.00546148087381,0.00590067420363,0.00635601233257,0.00684873270377,0.0073578983388,0.0079052856223,0.00847150518591,0.00907905028999,0.00970531670618,0.0103786624577,0.0110690821845,0.011807973887,0.0125701014199,0.01338197152,0.0142129679413,0.0151035976947,0.0160141596122,0.0169838859379,0.0179760634492,0.0190313989316,0.0201099310605,0.0212577605329,0.02242552233,0.0236655830666,0.0249318764119,0.0262723315458,0.027632628913,0.0290787650814,0.0305462902902,0.0320980920764,0.0336738846287,0.0353384421006,0.0370267786804,0.0388115239634,0.0406142145856,0.0425184548926,0.0444475423946,0.0464783751806,0.048526619182,0.0506887760837,0.0528713925285,0.0551643953076,0.0574777996566,0.0599095140328,0.0623600155631,0.0649372052844,0.0675236087215,0.0702414345557,0.0729785569369,0.0758436589773,0.078718811731,0.0817358336108,0.0847655013454,0.0879325461704,0.0911083200493,0.0944330078358,0.0977628545901,0.101246348334,0.104725503727,0.108363047382,0.112006811989,0.115806051908,0.119596961359,0.123557048661,0.127511119282,0.131631275746,0.13573693812,0.14001761372,0.144284756524,0.148728001037,0.153147180109,0.157746525915,0.162330334435,0.167090762729,0.171819123199,0.176740027912,0.181628964368,0.186704045537,0.19173587408,0.196965412738,0.202155682377,0.207535561307,0.212863097872,0.218389885899,0.22386754658,0.229543160511,0.235149217905,0.240968692284,0.246721512798,0.252672437195,0.258547520991,0.264629599599,0.270640930893,0.276852728354,0.282973579436,0.289309016119,0.295553957841,0.302006647384,0.308350757878,0.314911538596,0.321377474442,0.32804124213,0.334588389202,0.341351168925,0.348000402054,0.35485321231,0.361574508632,0.368511140673,0.375319610784,0.382332156494,0.389201939393,0.396278110072,0.403220958408,0.410361832259,0.417341382415,0.424534057603,0.43157340923,0.438807776907,0.445873590947,0.453141833893,0.460249274581,0.467542115485,0.474660560312,0.481969982178,0.489111777979,0.49643447939,0.50356552061],
    14: [1.14707455977e-11,1.60590438368e-10,9.17659647818e-10,3.08563056579e-09,8.15570011999e-09,1.93740893146e-08,3.97690749873e-08,7.41927825261e-08,1.31592393497e-07,2.19010945697e-07,3.47311235208e-07,5.34238505469e-07,7.94785020975e-07,1.14678779113e-06,1.62086223594e-06,2.2390207162e-06,3.03050216245e-06,4.04350664767e-06,5.30455453571e-06,6.86781068726e-06,8.79564154614e-06,1.11355818821e-05,1.39239939587e-05,1.7292263696e-05,2.12630916996e-05,2.59253188941e-05,3.13897067989e-05,3.77570029728e-05,4.50803284385e-05,5.35455207454e-05,6.31821055928e-05,7.41797288176e-05,8.6674777585e-05,0.000100801000789,0.000116607527632,0.000134484673175,0.000154402418477,0.000176560251275,0.000201186944118,0.000228528418323,0.000258620152903,0.000291904505694,0.000328373825708,0.000368395337393,0.000412225423386,0.000460050689775,0.000511951695607,0.000568646108081,0.000630049410741,0.000696459097377,0.000768247542801,0.00084585560218,0.000929236383105,0.00101912698422,0.00111540638915,0.00121873118339,0.00132946728371,0.00144779356492,0.00157375292761,0.00170860428611,0.00185191437889,0.00200429207312,0.00216608351002,0.00233817275143,0.00252006749589,0.00271311039416,0.00291682472207,0.00313247325958,0.00336005453844,0.00360021276719,0.00385250495711,0.0041192884267,0.00439935964242,0.00469386013843,0.00500280390905,0.00532785696538,0.00566808781405,0.00602531307702,0.00639855627269,0.00679006697484,0.00719908352597,0.0076269793758,0.00807280410424,0.0085398189475,0.00902606856786,0.00953337641241,0.0100613313581,0.0106125284663,0.0111852448537,0.0117818455359,0.0124008037565,0.0130459476361,0.0137151310555,0.0144103761694,0.0151304768864,0.0158795068009,0.0166549721268,0.0174591064134,0.0182905750738,0.019153667341,0.0200456008479,0.0209691625385,0.0219223332058,0.0229103648914,0.0239295775736,0.0249824332528,0.0260681966544,0.0271912425716,0.028347980661,0.0295418754664,0.0307699519465,0.0320387374718,0.0333441009337,0.0346886009622,0.0360698844026,0.0374951006151,0.0389585518854,0.0404639498486,0.0420093676372,0.0436002906765,0.0452317617233,0.0469089342967,0.0486266141909,0.0503932446201,0.0522037226052,0.0540599809899,0.0559597850663,0.0579125929461,0.0599088935687,0.0619540142351,0.0640458853821,0.0661907344543,0.0683818892977,0.0706256974557,0.0729144222088,0.0752597357976,0.0776551521235,0.0801012925222,0.0825954965265,0.0851503695223,0.0877514741766,0.0904077465216,0.0931152147543,0.0958812145081,0.0986965877808,0.101570064257,0.104490657532,0.107473026897,0.110508942254,0.113598667841,0.11673783435,0.119944186495,0.123197209789,0.126508039974,0.129871567958,0.133296104008,0.136771372814,0.14030825829,0.143890095393,0.147537546079,0.151237976456,0.154992301845,0.158795560459,0.162668918085,0.166585260265,0.170559729691,0.174586745433,0.178674173967,0.182808429055,0.187005092456,0.191241300036,0.195543344832,0.199895948075,0.204298902661,0.208745630609,0.213261465671,0.217815137216,0.222423055615,0.227078829517,0.231790737383,0.236543137427,0.24135450331,0.246197613621,0.251102074171,0.25605119951,0.261042255563,0.266070827114,0.271163770758,0.276284682155,0.281451687505,0.286659268518,0.291914868572,0.297202907976,0.30254074441,0.307900811504,0.313312083112,0.318760099957,0.324239009619,0.329745041745,0.335306370515,0.340884061215,0.346496032294,0.352140096123,0.357817863354,0.363518278665,0.369254919142,0.375003619536,0.380790094369,0.386604024753,0.392431918257,0.398275412515,0.404160614437,0.41005182102,0.415960425696,0.421890554079,0.427838012774,0.433797471566,0.439775823743,0.445755181492,0.451754798114,0.457770438267,0.463783142918,0.469801070912,0.475842197903,0.481877137482,0.487910562842,0.493956033311,0.5],
    15: [7.64716373182e-13,1.14707455977e-11,7.11186227059e-11,2.59238850509e-10,7.2342168903e-10,1.79249517874e-09,3.87481786291e-09,7.52863269398e-09,1.38367780564e-08,2.3866798007e-08,3.91037717427e-08,6.18494955466e-08,9.47147111168e-08,1.40210747023e-07,2.03218787875e-07,2.87366648147e-07,3.98241345662e-07,5.42266497954e-07,7.27195564332e-07,9.59228865148e-07,1.25243947582e-06,1.61374655009e-06,2.05575720209e-06,2.59399823305e-06,3.24526740284e-06,4.01780835395e-06,4.9426945715e-06,6.03135703582e-06,7.31045070083e-06,8.80085844124e-06,1.0537512501e-05,1.25301217191e-05,1.48408116538e-05,1.74718213946e-05,2.04781539314e-05,2.38877734124e-05,2.77690615406e-05,3.21090441378e-05,3.70238724447e-05,4.25038024451e-05,4.8649330106e-05,5.54663238608e-05,6.30845071363e-05,7.14623558332e-05,8.08024624369e-05,9.10304705154e-05,0.000102335135011,0.000114692971484,0.00012832725188,0.000143107966769,0.000159362747408,0.000176960920595,0.000196205291071,0.000216972008432,0.000239623433531,0.000263934677046,0.000290427779494,0.000318788283384,0.000349504260529,0.000382352343393,0.000417889431324,0.000455684204403,0.000496487503225,0.000539844179312,0.000586476935518,0.000635902088738,0.00068896963575,0.000745045560914,0.000805193509001,0.000868615550473,0.000936358894816,0.00100775558063,0.00108398664047,0.00116400332548,0.00124928083778,0.00133873298188,0.00143388298026,0.00153351379753,0.00163929580518,0.00174986114892,0.00186716148588,0.0019895558479,0.00211909625271,0.00225416562803,0.0023970562907,0.002545653309,0.00270262107562,0.00286579656733,0.00303797960197,0.0032166478314,0.00340485054839,0.00360006101075,0.00380561325494,0.00401837834754,0.00424208476341,0.00447351041754,0.0047167453335,0.00496799845893,0.00523161738229,0.00550382319339,0.00578936689459,0.00608369522389,0.00639203694249,0.00670987052107,0.00704264576363,0.00738497309446,0.00774318591676,0.00811155237846,0.00849672341976,0.00889250301188,0.00930562242694,0.00972995235309,0.0101731962922,0.0106275525514,0.0111014167871,0.0115874281609,0.0120940622551,0.0126128135472,0.0131534142917,0.0137066079198,0.014282648056,0.0148719906591,0.0154847722954,0.0161112814861,0.0167633396971,0.017428621178,0.0181200234576,0.018826400027,0.0195598750965,0.0203077551834,0.0210845033922,0.0218761125782,0.0226976911908,0.0235349760935,0.0244025514332,0.0252860155985,0.0262027909979,0.0271346256119,0.0280998232092,0.0290824088417,0.0300992408914,0.0311325177707,0.0322026074583,0.033289021291,0.0344132460391,0.0355549200097,0.036734416089,0.037931519388,0.0391702065021,0.0404248992774,0.04172068162,0.0430357266191,0.0443928035653,0.0457671198064,0.0471866714252,0.0486229467121,0.0501053257419,0.0516064173027,0.0531527806799,0.0547173660584,0.0563319567139,0.0579623631883,0.0596421274153,0.0613417046208,0.0630909384445,0.0648570357655,0.0666771286665,0.0685132971965,0.070403522181,0.0723122561954,0.0742733852431,0.0762521677943,0.078289834849,0.0803413335781,0.0824499503274,0.0845773975253,0.086762226865,0.0889622386236,0.0912242237717,0.0934998491314,0.0958369333397,0.0981911096372,0.100604676767,0.103033361462,0.105529032758,0.108034609061,0.110604792201,0.113191637974,0.115842017962,0.118504016954,0.121235391992,0.123976284577,0.126785852049,0.12960864189,0.132496700814,0.135395138366,0.138368036536,0.141345622062,0.144393567138,0.147453939132,0.150583005963,0.153718381257,0.156929769898,0.160144032827,0.16343263036,0.166728522837,0.170094504889,0.173464889105,0.176915400725,0.180362795592,0.183884808742,0.187413379708,0.191014946934,0.194614974719,0.198295839502,0.201970676435,0.205724357559,0.209478047009,0.213304442827,0.217126801355,0.221032953957,0.224927156693,0.228899296592,0.232869221766,0.236914194762,0.240947742236,0.245065493712,0.249167507766,0.253349964351,0.257523294893,0.261769719527,0.266002543482,0.270321720893,0.274617211422,0.278991512518,0.283353304797,0.287790647028,0.292206236377,0.296706072972,0.301178912448,0.305731683637,0.310264997011,0.314870507989,0.319450935313,0.324117157627,0.328747254612,0.333455226168,0.338140344202,0.342898364302,0.347622948046,0.35242936862,0.357197124255,0.36204251275,0.366857073864,0.371740209267,0.376586029854,0.381515390542,0.386397014682,0.391351900674,0.396272473187,0.401260756371,0.406204662618,0.411226544616,0.416197441829,0.421241111001,0.426242036588,0.431306105804,0.436322271156,0.441415522288,0.446449667678,0.451550111698,0.456606235527,0.46172366421,0.466785178682,0.471917813547,0.476988062851,0.482124120686,0.487207717143,0.492345848567,0.497425727061,0.502574272939],
    16: [4.77947733239e-14,7.64716373182e-13,5.11404074565e-12,2.01215995694e-11,5.93611084683e-11,1.53230043276e-10,3.47468002065e-10,7.03539063327e-10,1.33796688443e-09,2.39002543483e-09,4.04171721136e-09,6.57565270867e-09,1.0347281656e-08,1.57247193974e-08,2.33364672022e-08,3.3785217162e-08,4.78818076061e-08,6.65676521848e-08,9.11136617155e-08,1.22547615004e-07,1.62963831222e-07,2.13718582653e-07,2.77121312743e-07,3.55396342448e-07,4.51909905448e-07,5.68321340684e-07,7.09791384395e-07,8.78800394136e-07,1.08069837345e-06,1.31892257905e-06,1.60080205266e-06,1.928671091e-06,2.31370545033e-06,2.75780296552e-06,3.27261346917e-06,3.86235953391e-06,4.54272362858e-06,5.31291317243e-06,6.19496490161e-06,7.18914938233e-06,8.31827743488e-06,9.58282280104e-06,1.10120426689e-05,1.26006009911e-05,1.43889866797e-05,1.63672693667e-05,1.85774927283e-05,2.1014206822e-05,2.37295224326e-05,2.6701835749e-05,2.99998586403e-05,3.36018400875e-05,3.75793979297e-05,4.19062133536e-05,4.66686051061e-05,5.18253732798e-05,5.74905469318e-05,6.36063859133e-05,7.0288810903e-05,7.74888326881e-05,8.53453007251e-05,9.37682705558e-05,0.000102933498378,0.000112746206726,0.000123389583264,0.00013475145557,0.00014704856367,0.000160137180841,0.000174283976636,0.000189307217498,0.000205481755923,0.000222638106722,0.000241096958102,0.00026060206589,0.000281541868438,0.00030365026887,0.000327335719455,0.000352290108511,0.000378976375591,0.000407033210704,0.000437012247026,0.000468477404566,0.000502002377514,0.000537156018302,0.000574597381676,0.00061374556805,0.000655366784659,0.00069886864019,0.000745053894459,0.000793235964269,0.000844313742601,0.000897534025172,0.000953927134423,0.00101259367142,0.00107462093843,0.0011391113173,0.00120728604819,0.00127801671781,0.00135266604724,0.00143009990074,0.00151175319039,0.001596318963,0.00168539072484,0.00177756055722,0.00187460921899,0.00197489984305,0.00208031979717,0.00218922423392,0.00230368879633,0.00242173673001,0.00254563016252,0.00267339619823,0.00280744439443,0.00294547369337,0.00309012665305,0.00323900790156,0.00339500376371,0.00355538409678,0.00372319355091,0.00389566410294,0.00407612851434,0.00426135956205,0.00445492786077,0.00465359895115,0.00486118790909,0.005073949952,0.00529604654308,0.00552366124497,0.0057612064838,0.00600438232337,0.0062578907346,0.0065173588334,0.00678787015815,0.00706443613563,0.00735241816758,0.00764682767549,0.00795345252363,0.00826651736785,0.00859221936306,0.00892480834146,0.00927075288221,0.00962365416858,0.00999043468686,0.010364488438,0.0107532852884,0.0111494299417,0.0115606992769,0.0119797591276,0.0124149399088,0.0128578042549,0.0133172243999,0.0137849157741,0.0142700353494,0.0147633328803,0.0152746819024,0.0157945230844,0.0163334234694,0.0168809448605,0.0174478370968,0.0180237687718,0.0186203478781,0.0192256904374,0.0198521173476,0.0204880259519,0.0211459610043,0.0218131207817,0.0225031010766,0.0232026116379,0.0239260279187,0.0246590647565,0.0254162060014,0.0261834184042,0.0269763734805,0.0277788373169,0.0286073680057,0.029446303557,0.0303124054246,0.0311884402492,0.0320924670908,0.033006673102,0.0339500323111,0.0349037026048,0.0358866486318,0.0368802222793,0.0379050606284,0.0389396468756,0.040005690864,0.041082676994,0.0421921380085,0.0433117670562,0.0444648887381,0.0456283301082,0.0468265738547,0.048035173841,0.0492784197205,0.0505322526553,0.0518231394818,0.0531234587099,0.0544607370083,0.055808863557,0.0571950116738,0.0585908822395,0.0600259581928,0.0614707197233,0.0629559476237,0.0644509259948,0.0659860161089,0.0675310396912,0.0691189259803,0.0707150617221,0.0723536313016,0.0740022841204,0.0756944854443,0.0773951256798,0.0791406102783,0.080894296113,0.082694151581,0.0845023651903,0.0863558686146,0.0882177375975,0.0901280888686,0.0920447753753,0.0940092746173,0.0959820780432,0.098003705371,0.100031492777,0.102109565851,0.104193540073,0.106328853077,0.108470268861,0.110661761098,0.112859204721,0.115110526604,0.117365035466,0.119672244782,0.121985067151,0.12435146842,0.126720972119,0.129145534012,0.131572648959,0.134055813003,0.136541808135,0.139082164932,0.141624935424,0.144226152535,0.146826527342,0.149483817163,0.15214320356,0.1548601587,0.15757600366,0.160350929223,0.16312411182,0.165957240014,0.168788909949,0.17167830235,0.174565570743,0.177515263475,0.180459149751,0.183463050304,0.186464477567,0.189526310904,0.192582139664,0.195700212435,0.198811201133,0.201985063467,0.205152126845,0.208379312021,0.211599085485,0.214883776867,0.218156884102,0.22149206445,0.224819444487,0.228209225938,0.231586904616,0.23502873189,0.238457330746,0.241950471722,0.245431035408,0.248972699292,0.2525008096,0.256095246791,0.25967151672,0.263310760429,0.266936044809,0.270624245692,0.274293753203,0.278028054371,0.28174253465,0.28552179181,0.289281869222,0.293102725002,0.296903445419,0.300770537286,0.30461240383,0.308516712274,0.312400273719,0.316346161376,0.32026640711,0.324250519838,0.328207741941,0.332228425342,0.336223207706,0.340277278356,0.344304115401,0.348396011783,0.35245523067,0.356575120672,0.360667411339,0.364819657679,0.368939156128,0.373120234138,0.377267409729,0.381475747456,0.385650979076,0.389882528089,0.394079714199,0.398339098632,0.402558818172,0.406835835968,0.411078437492,0.415377573357,0.419636868256,0.423954279279,0.428230653271,0.432564300223,0.436858001646,0.441204015931,0.445508973482,0.449871967138,0.454188375174,0.458557498614,0.462885700411,0.467265795846,0.471599515164,0.475986569578,0.480325895614,0.484717743048,0.489063261557,0.493455829309,0.497801092005,0.502198907995],
    17: [2.81145725435e-15,4.77947733239e-14,3.4299778503e-13,1.45071194324e-12,4.5264461795e-12,1.21679869968e-11,2.88455514296e-11,6.08568037276e-11,1.19669678031e-10,2.21129547426e-10,3.85740369668e-10,6.45434676252e-10,1.04265703735e-09,1.62629869461e-09,2.46964590428e-09,3.65945461432e-09,5.29939731098e-09,7.52293949304e-09,1.05006775752e-08,1.44025922632e-08,1.94927440565e-08,2.60234275064e-08,3.43198382505e-08,4.47405776616e-08,5.77834479841e-08,7.38188193509e-08,9.35441861921e-08,1.17520406115e-07,1.46541676435e-07,1.81312081636e-07,2.22967245215e-07,2.72213135331e-07,3.30581127451e-07,3.98980638027e-07,4.79115314568e-07,5.72168409464e-07,6.80521662786e-07,8.05045962779e-07,9.48805994652e-07,1.11313260106e-06,1.30134161187e-06,1.51486556577e-06,1.75815178329e-06,2.03225642208e-06,2.34275172856e-06,2.69091576872e-06,3.08265925751e-06,3.51972415697e-06,4.00982177423e-06,4.55331095245e-06,5.15963896397e-06,5.82999553878e-06,6.57439875094e-06,7.39356435249e-06,8.30019461976e-06,9.29370072677e-06,1.038949926e-05,1.15867472097e-05,1.29014227648e-05,1.4333256363e-05,1.5902332695e-05,1.76042220849e-05,1.94630713744e-05,2.14754608081e-05,2.36666396028e-05,2.60311517209e-05,2.86001557982e-05,3.13646213607e-05,3.43611567196e-05,3.75787231884e-05,4.10556972457e-05,4.47810474755e-05,4.88014270224e-05,5.30962724044e-05,5.77198962553e-05,6.26525541268e-05,6.79514937663e-05,7.35917668024e-05,7.96406944986e-05,8.60659697417e-05,9.29457580409e-05,0.000100241451909,0.000108035577394,0.000116287987628,0.000125095291735,0.000134399748161,0.000144311462541,0.000154772525936,0.00016589920989,0.000177621210255,0.000190071994323,0.000203169948392,0.000217066906816,0.000231665704422,0.00024712764271,0.000263352834539,0.000280522883097,0.000298510556539,0.000317518769304,0.000337415746158,0.00035841808838,0.000380372139255,0.000403519324226,0.000427689920511,0.000453153358354,0.000479710715134,0.000507649930588,0.00053676835507,0.000567380282725,0.00059924172577,0.000632700307201,0.000667500388583,0.000704018014866,0.000741958689487,0.000781728126188,0.000823017342634,0.000866272115819,0.000911132338013,0.000958078363082,0.0010067411926,0.00105763401481,0.00111033259409,0.00116540105052,0.00122238756255,0.00128190295863,0.00134343910844,0.00140764210649,0.001473993826,0.00154319511661,0.00161463687867,0.00168908527617,0.00176591858693,0.00184593881309,0.00192845536495,0.00201433594382,0.00210284073852,0.00219492179059,0.00228975541258,0.00238832315036,0.00248980452947,0.00259525889901,0.00270371945434,0.00281635761129,0.0029321837506,0.00305239720765,0.00317593095078,0.00330407706315,0.00343568756166,0.00357218220518,0.00371229000748,0.00385745648171,0.00400643856785,0.00416078685879,0.00431903007366,0.0044828906677,0.00465087055451,0.00482470386938,0.00500282271784,0.00518707305583,0.00537574257485,0.00557088821314,0.00577062743397,0.00597702709692,0.00618826999034,0.0064065472325,0.00662971726546,0.00686023233777,0.0070959190292,0.00733920494628,0.00758784420907,0.00784441448247,0.00810646018639,0.00837687326348,0.00865295686127,0.00893756921086,0.00922815742427,0.00952773518261,0.00983329047384,0.0101482056964,0.0104694190669,0.0108002447233,0.0111375823679,0.0114849402217,0.0118388882119,0.012203373135,0.0125746673345,0.01295662491,0.0133457659255,0.0137461153873,0.0141535603906,0.0145726520012,0.0149992131388,0.0154376721819,0.0158838360086,0.0163423468966,0.016808581745,0.017287786478,0.0177749647476,0.0182751729054,0.0187837764892,0.0193060562371,0.0198365212571,0.0203811871499,0.0209344744137,0.0215021426461,0.0220786950931,0.0226701446743,0.0232704242175,0.023886325373,0.0245112980298,0.0251518570395,0.0258019810814,0.0264684576356,0.0271441388954,0.0278367460753,0.0285390422968,0.0292583800094,0.0299877189382,0.0307346643694,0.0314914014978,0.0322665914005,0.0330518409001,0.0338553913809,0.0346695569931,0.0355028733111,0.0363462465879,0.0372094099139,0.0380832128757,0.0389768061169,0.0398813423492,0.0408063003825,0.0417418398875,0.0426987919835,0.0436665779629,0.0446554212679,0.045655748177,0.0466780750355,0.0477111293375,0.0487669036368,0.0498340022862,0.0509236809357,0.0520250113782,0.0531496340289,0.0542853451395,0.0554454172778,0.0566168571685,0.057812078967,0.059019426869,0.060251618736,0.0614948608825,0.0627637176774,0.0640442897478,0.0653502047898,0.0666681752672,0.0680122005533,0.0693674957692,0.0707500486932,0.0721441782564,0.0735647187107,0.0749976417583,0.0764581243006,0.0779296128114,0.0794295498089,0.0809412182471,0.0824807830555,0.0840324409581,0.0856127575518,0.0872041621776,0.0888255265113,0.0904582427616,0.0921197976237,0.0937935703502,0.0954974947631,0.097211913342,0.0989573420605,0.100714073221,0.10250101658,0.104299705044,0.10612937631,0.107969440526,0.109841932233,0.111725050019,0.113639177782,0.115564906912,0.117522991397,0.119490587374,0.121491436411,0.123502737267,0.125546208828,0.127600497445,0.129687766807,0.131784201032,0.133915204843,0.136055626912,0.138228791521,0.140412404383,0.142630174438,0.144856004223,0.147116918576,0.149386809068,0.151690401409,0.15400337967,0.156350951658,0.158705916307,0.161097086608,0.16349590533,0.165928702621,0.168370338249,0.170847455051,0.17333054454,0.175850057881,0.178376545091,0.180937867904,0.183506529046,0.186110812129,0.188720188794,0.191366831339,0.194018906811,0.19670565165,0.199399019862,0.202128639951,0.20486161277,0.207631871884,0.210406536753,0.213216465014,0.216031216533,0.218882033195,0.221735167807,0.224626089754,0.227519599892,0.230447901692,0.233380030657,0.236348674368,0.239317567276,0.242323869401,0.245331546723,0.248374323447,0.251418969995,0.25449948064,0.257579011719,0.260696177928,0.263812611111,0.266963437707,0.270114851672,0.273302304045,0.276486423392,0.27970745058,0.2829264905,0.286179792928,0.289431508784,0.29271826863,0.296000310068,0.299319279502,0.302633813782,0.30598158836,0.309326315565,0.312705939615,0.31607848034,0.319486709805,0.322889112817,0.326324363337,0.329754201336,0.333217693997,0.336672446722,0.340162655245,0.343644454229,0.347157687117,0.350664081779,0.354203601413,0.357731866558,0.361294002701,0.364846260226,0.368429369189,0.372003032662,0.375608255177,0.379200581723,0.382826186244,0.386439364091,0.39008159156,0.39371287965,0.397374878852,0.401021388596,0.404699461074,0.408363459719,0.412055697305,0.415734349305,0.419441828292,0.423132309087,0.42685331417,0.430557762333,0.434288285445,0.438003778782,0.441747176692,0.445470863931,0.449223060979,0.452957083784,0.456716160025,0.460457691926,0.464224833017,0.467970865994,0.471744175794,0.475496831866,0.479272318147,0.483028749945,0.486809625215,0.490566807824,0.494348995865,0.498109186428,0.501890813572],
    18: [1.56192069686e-16,2.81145725435e-15,2.15545056166e-14,9.76200435537e-14,3.22068047692e-13,9.01696818296e-13,2.22839225821e-12,4.89521565602e-12,9.95005960727e-12,1.89954547469e-11,3.41659218993e-11,5.87705462528e-11,9.74180872076e-11,1.55856100544e-10,2.42147533283e-10,3.66988730742e-10,5.42840540047e-10,7.866234043e-10,1.11924253868e-09,1.56492520751e-09,2.15530655258e-09,2.92835374218e-09,3.92610384138e-09,5.20232487682e-09,6.82196463492e-09,8.85097037514e-09,1.13777030752e-08,1.45012536392e-08,1.83294904974e-08,2.29890794829e-08,2.86352289677e-08,3.54170951935e-08,4.3534578394e-08,5.31938402307e-08,6.46233893891e-08,7.80844054062e-08,9.38966425003e-08,1.12337410788e-07,1.33798262859e-07,1.58668070264e-07,1.87380621023e-07,2.20389095959e-07,2.58277170157e-07,3.01531651343e-07,3.50849481652e-07,4.06871701143e-07,4.70330731445e-07,5.41997992385e-07,6.22845634648e-07,7.13635654993e-07,8.15487338287e-07,9.29441908659e-07,1.0566800429e-06,1.19834438532e-06,1.35594098955e-06,1.5306579696e-06,1.7242322461e-06,1.93816578778e-06,2.17418357281e-06,2.4340454599e-06,2.72000482968e-06,3.03368442233e-06,3.3775898401e-06,3.75391706946e-06,4.16524261762e-06,4.61387336615e-06,5.10298313105e-06,5.63492600857e-06,6.21329130638e-06,6.8409041362e-06,7.52130924175e-06,8.25772618735e-06,9.05468123848e-06,9.91502001441e-06,1.08436192522e-05,1.18442982705e-05,1.29220970502e-05,1.40808827783e-05,1.53265618204e-05,1.66630860408e-05,1.80971384151e-05,1.96331343385e-05,2.12776971772e-05,2.30358587068e-05,2.49157410368e-05,2.6921737002e-05,2.90623312164e-05,3.13433151874e-05,3.37737273901e-05,3.63590682287e-05,3.91093965045e-05,4.20305995347e-05,4.51340628229e-05,4.84256675171e-05,5.19169284581e-05,5.56147825517e-05,5.9532439529e-05,6.36761449394e-05,6.80595078324e-05,7.269020158e-05,7.75834452724e-05,8.27460456954e-05,8.81938338861e-05,9.39350262324e-05,9.99874123979e-05,0.000106358064264,0.000113065352835,0.000120118133153,0.000127536386884,0.000135328508141,0.000143514772686,0.000152104324263,0.000161121459761,0.00017057360244,0.000180483746285,0.00019086338543,0.000201738100063,0.000213115659444,0.00022502407378,0.000237473596039,0.000250492660153,0.000264092295515,0.000278301134286,0.000293129122696,0.000308612758205,0.000324759449824,0.000341600327287,0.000359151663486,0.000377448548702,0.000396497977564,0.000416341444357,0.000436989170211,0.000458480260766,0.00048082919795,0.000504074243517,0.000528225077036,0.000553334756131,0.000579409058649,0.000606488455408,0.000634595611933,0.00066377723971,0.000694036775214,0.000725434523744,0.0007579789477,0.000791721424266,0.000826681028851,0.000862907029859,0.000900406789087,0.000939256260694,0.000979455962683,0.00102105849783,0.00106409297117,0.00110862117775,0.00115463898111,0.00120223200936,0.00125140373485,0.00130221960762,0.00135470546908,0.00140892337338,0.00146487385153,0.00152266470967,0.00158228519612,0.00164380296094,0.00170725506995,0.00177272112821,0.00184018407079,0.00190976283798,0.00198145194671,0.00205533418948,0.00213144113095,0.00220985108548,0.00229055100261,0.00237369227742,0.00245924574387,0.00254729580566,0.00263789049818,0.00273112840485,0.00282697377064,0.00292558885269,0.00302695155416,0.003131166154,0.00323826937904,0.00334835987643,0.00346140280651,0.00357760529374,0.00369691249523,0.00381942551516,0.0039452057651,0.00407437506143,0.00420686811071,0.00434290439229,0.00448243451675,0.00462558939642,0.00477241202102,0.00492302100028,0.00507735367459,0.00523568261948,0.00539791956988,0.00556418453754,0.00573455381095,0.0059091764785,0.00608794212432,0.00627114617665,0.00645870055213,0.00665076441958,0.00684738829874,0.00704871095344,0.00725463262782,0.00746550858897,0.00768120258329,0.00790185539475,0.0081275574768,0.00835849135046,0.00859449114438,0.0088359372692,0.00908269514937,0.00933495033749,0.00959276625282,0.00985630147885,0.0101254034978,0.010400533776,0.0106814867777,0.0109684307721,0.0112614723381,0.0115608267611,0.0118662586191,0.0121782460412,0.012496600143,0.0128215336369,0.0131531225231,0.0134915495232,0.013836589993,0.0141888310326,0.0145479851496,0.0149142441112,0.0152877375968,0.0156687067277,0.0160568375617,0.0164527273197,0.0168561106883,0.0172672345224,0.0176861792226,0.0181131568402,0.0185478569413,0.0189910098435,0.019442232273,0.0199017264232,0.0203696609571,0.0208463060552,0.0213312461127,0.0218252134894,0.022327846384,0.0228394317916,0.0233600610697,0.0238899671834,0.0244287431035,0.0249772735236,0.025535068509,0.0261023462232,0.0266793038057,0.0272662464114,0.0278626274284,0.0284693480941,0.029085935135,0.0297127039341,0.0303497712252,0.0309973701257,0.0316549943694,0.0323237014677,0.0330028750351,0.0336927462666,0.0343935372466,0.0351055989514,0.0358282355916,0.0365625278896,0.0373078786797,0.0380646227412,0.038832907965,0.0396129751456,0.0404041932074,0.0412078179585,0.0420230681312,0.0428501955199,0.0436894693842,0.0445412651305,0.0454047334576,0.046281127156,0.0471697275001,0.0480708884215,0.0489847856941,0.049911669185,0.0508507415227,0.0518034991408,0.0527689896505,0.0537474692514,0.054739251366,0.0557447202591,0.0567628747287,0.0577951644695,0.058840717911,0.0598999105796,0.0609729350509,0.06206005742,0.0631603188181,0.0642754487686,0.0654043120265,0.0665471398511,0.0677043252296,0.0688762639777,0.070061762854,0.0712624995808,0.0724774140046,0.0737069238147,0.07495123714,0.0762106248264,0.0774839515649,0.0787731722878,0.0800769776126,0.0813955843742,0.0827294555429,0.0840789957888,0.0854427908742,0.0868227613984,0.088217664687,0.0896279343703,0.0910538198585,0.09249555308,0.0939518341676,0.0954248866568,0.0969131822972,0.098416927925,0.0999366116214,0.101472689198,0.103023521961,0.104591270191,0.106174505878,0.107773632495,0.109388979074,0.111020746511,0.112667455381,0.114331583025,0.116011354938,0.117706994738,0.119419046057,0.121147973137,0.122891908223,0.124653237749,0.126430362121,0.128223684671,0.130033576024,0.131860210351,0.133701882002,0.135561367861,0.137436670629,0.139327974837,0.141235911085,0.143160904044,0.145100901739,0.147058506597,0.149031938293,0.151021597126,0.153027864398,0.155050909821,0.15708883118,0.159144674875,0.161216220078,0.163303578549,0.165407500822,0.167528386383,0.169663972844,0.171817090276,0.173985730898,0.176170303224,0.17837126436,0.180588733032,0.182820634941,0.185070195033,0.18733505265,0.189615239815,0.191911612449,0.194224529826,0.196551500988,0.198895607524,0.201254665795,0.203629058233,0.206019299954,0.208425392783,0.21084516071,0.213282038206,0.215733494631,0.218199462645,0.22068090483,0.223178141217,0.22568852701,0.228215286329,0.230756130401,0.233311312623,0.235881507169,0.238466608934,0.24106431992,0.243678253498,0.246305693415,0.248946520165,0.251601816601,0.254271812423,0.25695376404,0.259650946966,0.262361047402,0.265084187701,0.267821218781,0.270571873301,0.273333751485,0.276110613644,0.278899664118,0.281700632182,0.284514785418,0.287342172906,0.290180031192,0.293031698159,0.295894840704,0.298769426414,0.301656417781,0.304555428113,0.307464064557,0.310386119675,0.313318785009,0.316261536567,0.319215927911,0.322181810063,0.325156447262,0.328143151052,0.331139577651,0.33414555423,0.337162267146,0.340189094434,0.343223694045,0.346269797403,0.349324708386,0.352387668324,0.355460464739,0.358542747946,0.361631789733,0.364730873675,0.367837755688,0.370952032276,0.374075159606,0.377206187835,0.380342985149,0.383489137484,0.386642086073,0.38980080244,0.392967313048,0.396141056221,0.399319434687,0.402505620067,0.405697511686,0.408894388737,0.412098026145,0.415307207856,0.418519979627,0.421739757652,0.424964122077,0.42819178971,0.431425109778,0.434663223092,0.437903764147,0.441149598653,0.444398915911,0.447650715811,0.450907063033,0.454166439755,0.457427057825,0.460692206663,0.46395967615,0.467227888348,0.470499490474,0.473773263722,0.477047159059,0.48032378328,0.483601603231,0.486879299417,0.490159201089,0.493439543849,0.496718811776,0.5],
    19: [8.22063524662e-18,1.56192069686e-16,1.27419846323e-15,6.15725579972e-15,2.14640786289e-14,6.2600137403e-14,1.60927155588e-13,3.67692573311e-13,7.72419108408e-13,1.52171356987e-12,2.82075479281e-12,4.98603723423e-12,8.47757942189e-12,1.39021464434e-11,2.20972812794e-11,3.42292947764e-11,5.17064064139e-11,7.64461122458e-11,1.1085732146e-10,1.57926557958e-10,2.21338104942e-10,3.05905555381e-10,4.16898270704e-10,5.61318637335e-10,7.47253910716e-10,9.84251158473e-10,1.28337634212e-09,1.65887554305e-09,2.12524279343e-09,2.70129713318e-09,3.40767234855e-09,4.26863307486e-09,5.3106427454e-09,6.56732168674e-09,8.07090136553e-09,9.86472468654e-09,1.19924956952e-08,1.45065291333e-08,1.74599049272e-08,2.09238626253e-08,2.49601511265e-08,2.9655098067e-08,3.50895649611e-08,4.13668969822e-08,4.85816980227e-08,5.68675496732e-08,6.63296188411e-08,7.71301079326e-08,8.94026917521e-08,1.0333310069e-07,1.19072327273e-07,1.36860147306e-07,1.56860121705e-07,1.79350365018e-07,2.04532677168e-07,2.3272867027e-07,2.64162069635e-07,2.99229509456e-07,3.3816110458e-07,3.81424315119e-07,4.29303232045e-07,4.82312716984e-07,5.40756145755e-07,6.05278595188e-07,6.76186485987e-07,7.54205928399e-07,8.39702959813e-07,9.33501447887e-07,1.03598633541e-06,1.14813668205e-06,1.27032069038e-06,1.40366682516e-06,1.54862308232e-06,1.70641123099e-06,1.87747892803e-06,2.06331444553e-06,2.26433016895e-06,2.4821726765e-06,2.71732493218e-06,2.97162845857e-06,3.24555831461e-06,3.54124280569e-06,3.85907212544e-06,4.20147006734e-06,4.5689127809e-06,4.96400174033e-06,5.38713629325e-06,5.84141593007e-06,6.32713153316e-06,6.84764962966e-06,7.40329763411e-06,7.99782691117e-06,8.63147354052e-06,9.30847101071e-06,1.00288406464e-05,1.07973564588e-05,1.16140593746e-05,1.24840579614e-05,1.34071765739e-05,1.4389354669e-05,1.54301695312e-05,1.65359937912e-05,1.77063213629e-05,1.89482600243e-05,2.02610191811e-05,2.16524585823e-05,2.31213444371e-05,2.46764625044e-05,2.63164509575e-05,2.80506910931e-05,2.98773101534e-05,3.18069932781e-05,3.38374357212e-05,3.59800192549e-05,3.82320289132e-05,4.06061896845e-05,4.30991500781e-05,4.57247051042e-05,4.84788058178e-05,5.13767262211e-05,5.44139135305e-05,5.76066883046e-05,6.0949510209e-05,6.44606994025e-05,6.81339808196e-05,7.19887246409e-05,7.60176533484e-05,8.02424597699e-05,8.46547311336e-05,8.92775409137e-05,9.41014513773e-05,9.91517843899e-05,0.000104417917648,0.00010992707484,0.000115666854253,0.000121667287534,0.000127914926013,0.000134441349629,0.00014123113892,0.000148319707959,0.000155689711066,0.000163378163876,0.000171366376435,0.000179694841297,0.00018834246573,0.000197352857266,0.000206702030665,0.000216437366657,0.000226533719958,0.000237040517493,0.000247929075578,0.000259254891896,0.000270986235276,0.000283180487346,0.000295804229704,0.000308919820094,0.000322489505544,0.000336580701254,0.000351151476237,0.000366273841711,0.000381904697057,0.000398118740154,0.000414866927049,0.000432233553763,0.000450164895723,0.00046874695868,0.000487924194888,0.000507789631578,0.000528280822104,0.000549498415375,0.00057137385377,0.000594013190684,0.000617347090505,0.000641485355332,0.000666349026905,0.000692062316923,0.000718539387496,0.000745905472721,0.000774073549131,0.000803178287217,0.000833121737113,0.000864049903666,0.000895856353953,0.000928693444935,0.000962454657743,0.000997297207899,0.00103309965445,0.00107004012504,0.00110798827585,0.00114712153177,0.00118730920503,0.00122874122375,0.00127127039604,0.0013151039114,0.00136008260021,0.00140642030022,0.00145395909508,0.00150291897133,0.00155312081076,0.00160481386009,0.0016578069963,0.00171234581473,0.00176824076984,0.00182575464841,0.0018846732404,0.00194528378683,0.00200735597624,0.00207118348409,0.002136540558,0.0022037282249,0.0022724900977,0.00234316747256,0.0024154883242,0.00248978709688,0.00256579565565,0.00264387061366,0.00272370874218,0.00280570053305,0.00288952280406,0.0029755707113,0.00306352978336,0.00315380382294,0.00324603560392,0.00334068490024,0.00343737373318,0.00353654907477,0.00363784043739,0.0037417232072,0.0038477799354,0.00395653135478,0.00406753465519,0.00418131191596,0.00429743464421,0.00441643717647,0.00453783215996,0.00466222808265,0.00478911075522,0.00491906790686,0.00505160071478,0.00518733135142,0.00532569742303,0.00546738093855,0.0056117876124,0.00575959858964,0.00591024099158,0.00606441029995,0.00622145436664,0.00638216578553,0.00654586159406,0.00671330154984,0.00688382596436,0.0070582367635,0.00723579028587,0.007417368867,0.00760218867464,0.00779112482007,0.00798342459214,0.00817997989561,0.00837993775704,0.00858431300026,0.00879221441631,0.00900460899029,0.00922063993036,0.00944132894042,0.00966570864917,0.0098949041786,0.010127898052,0.0103657990085,0.0106076376768,0.010854540908,0.0111054106318,0.0113615275464,0.0116217480061,0.0118872899864,0.0121570565447,0.0124323313595,0.0127118755404,0.0129971027591,0.0132867189491,0.0135821086786,0.0138820422252,0.014187922841,0.014498358495,0.0148149495855,0.0151362480035,0.0154637681916,0.015796125271,0.0161349109969,0.01647856824,0.0168288484273,0.0171841285779,0.0175461138564,0.0179132671277,0.0182873208823,0.0186665335118,0.0190528773847,0.019444544422,0.0198433939724,0.0202477084841,0.0206594356428,0.0210766444947,0.0215014766513,0.0219319239332,0.0223700693783,0.0228140135718,0.0232658684335,0.0237234831509,0.024189260219,0.0246609792123,0.0251408927808,0.0256268979631,0.0261213481082,0.0266218798061,0.0271310887432,0.0276465204384,0.028170688027,0.0287012721619,0.0292408175188,0.0297867112251,0.0303418421975,0.03090351683,0.0314744333859,0.0320520453947,0.0326391754045,0.0332329621172,0.0338365152782,0.0344468680981,0.0350670189336,0.0356941832727,0.0363313883525,0.0369754959302,0.0376299381213,0.0382914857971,0.0389633463815,0.0396424702476,0.0403322050638,0.0410291238544,0.0417369112697,0.0424520351491,0.0431780320944,0.0439115905638,0.0446562736907,0.0454083555125,0.0461718831861,0.0469430242244,0.0477255492392,0.0485158440791,0.049317835433,0.0501274811369,0.0509490962544,0.0517785189974,0.0526198743673,0.0534692671322,0.0543308635135,0.0552002799375,0.0560822404831,0.0569722425002,0.0578746728998,0.0587853079515,0.0597087040884,0.0606401400862,0.0615846150512,0.0625372755416,0.0635029048732,0.064476961666,0.0654642655083,0.0664597113255,0.0674687544481,0.068486177888,0.0695170317138,0.0705564282965,0.0716095984644,0.0726710800121,0.0737466304329,0.0748306397186,0.0759285973178,0.0770352566653,0.0781561423264,0.0792853852424,0.080429220656,0.0815816577674,0.0827484516656,0.0839239978939,0.0851142697173,0.0863130062732,0.0875267670697,0.0887491256641,0.089986322995,0.0912323787293,0.0924935578472,0.0937631742569,0.0950482887954,0.0963420817823,0.0976510779956,0.0989689002252,0.100302305489,0.101644175074,0.103001916676,0.104368264779,0.105750240939,0.107141085985,0.108547837987,0.109962946887,0.111394358742,0.112834375831,0.114290328761,0.115755019897,0.117236021339,0.118725340684,0.120231264135,0.12174563936,0.12327629889,0.124815665391,0.126371605862,0.127935660118,0.129516690279,0.131106078208,0.132711981033,0.13432638085,0.135957686122,0.137596992214,0.139253479306,0.140918078734,0.142599485005,0.144289265195,0.145996136219,0.147710694404,0.14944273574,0.151182723619,0.152939655612,0.15470466236,0.156486996602,0.158276820285,0.160084259475,0.161899295669,0.163731492473,0.165571539572,0.167429009275,0.169293572246,0.171175957228,0.17306569766,0.174972625759,0.176887006784,0.178818977797,0.18075774624,0.182714380773,0.184677901641,0.186658744521,0.188646744404,0.190652320157,0.192664208815,0.194694061351,0.196730471499,0.198784140557,0.200844467254,0.202922454166,0.205006353016,0.207108156111,0.209215969779,0.211341074077,0.213472457041,0.215621364714,0.217775604411,0.219947769115,0.222125520215,0.224320404826,0.226520951544,0.228739008411,0.230961935985,0.233202610275,0.235448238762,0.237710911201,0.23997878929,0.242263952152,0.244553302104,0.246860333344,0.249171792997,0.251500032252,0.253832788982,0.25618270633,0.258536278583,0.260907220114,0.26328187737,0.265673149433,0.268068390922,0.27048046809,0.272895413833,0.275327560597,0.277762841366,0.280214354195,0.282669081804,0.285140397552,0.28761398135,0.290104366132,0.29259708198,0.295105774231,0.297617044657,0.300144472212,0.302673327938,0.305218707869,0.307765784589,0.310328325,0.312892613425,0.315472740499,0.318053626966,0.320650539514,0.323248256215,0.325861085424,0.328474992477,0.331104186096,0.333733256838,0.336377955125,0.339022770828,0.341682111007,0.344341628794,0.347016032154,0.349689563693,0.35237813116,0.355065897331,0.35776773335,0.360469042956,0.363184564165,0.365898287734,0.368626577158,0.37135333088,0.374093482739,0.376832140732,0.379584523071,0.382334354561,0.385098050715,0.387859264307,0.390633320264,0.393405147625,0.39618996009,0.398971249578,0.401765868669,0.404557219065,0.407360653435,0.410160895216,0.412973545787,0.415781915037,0.418602800566,0.421419453768,0.424247583504,0.427071755349,0.429907537415,0.432738031319,0.435580431751,0.438417830909,0.441265865824,0.444108979612,0.446963027809,0.449811031082,0.4526700889,0.45552316468,0.458386223812,0.461243569297,0.464110984493,0.466971376539,0.469842143194,0.472706182326,0.475579274038,0.478445700983,0.481321497689,0.48418951498,0.487067004957,0.489936780298,0.492814910755,0.495685625623,0.498564782421,0.501435217579],
    20: [4.11031762331e-19,8.22063524662e-18,7.11084948833e-17,3.65407236712e-16,1.34448489459e-15,4.08565571757e-15,1.0907549877e-14,2.58880134869e-14,5.61974956412e-14,1.14137765955e-13,2.17922052848e-13,3.95686302516e-13,6.89842005292e-13,1.15885678524e-12,1.88418110742e-12,2.98154712998e-12,4.59836152973e-12,6.93332856947e-12,1.02454911526e-11,1.4863906511e-11,2.11982705537e-11,2.97902532681e-11,4.12646389631e-11,5.64339971518e-11,7.62648332635e-11,1.01942284221e-10,1.34822655782e-10,1.76682053595e-10,2.29406566366e-10,2.95415688583e-10,3.77397389173e-10,4.78649900853e-10,6.02688286693e-10,7.54103484577e-10,9.37457441498e-10,1.15873936456e-09,1.42409534718e-09,1.74123824378e-09,2.1177610782e-09,2.56406011793e-09,3.08952225603e-09,3.70703326878e-09,4.42873875265e-09,5.27084701928e-09,6.24774757056e-09,7.38032484648e-09,8.6857456223e-09,1.01894552406e-08,1.19129163964e-08,1.38869767559e-08,1.61362719012e-08,1.86999670271e-08,2.16065043357e-08,2.49021416651e-08,2.86215084492e-08,3.28201790358e-08,3.7536758218e-08,4.28395883166e-08,4.87720538444e-08,5.54143640483e-08,6.28184035733e-08,7.1077728592e-08,8.02485616173e-08,9.04455247681e-08,1.01730101696e-07,1.14233622716e-07,1.28027973372e-07,1.43266362775e-07,1.60024787932e-07,1.78485799714e-07,1.98730191232e-07,2.20967252069e-07,2.45290288622e-07,2.71937939386e-07,3.01005494902e-07,3.32777425501e-07,3.67351690298e-07,4.05048314221e-07,4.45978390477e-07,4.905074277e-07,5.3874534022e-07,5.91117728641e-07,6.47732187645e-07,7.09070121905e-07,7.75251520082e-07,8.46816427418e-07,9.23874798269e-07,1.00705682431e-06,1.09646423117e-06,1.19279681241e-06,1.29616350627e-06,1.40735199018e-06,1.52645272736e-06,1.65436690142e-06,1.7911610644e-06,1.93784428031e-06,2.09448187524e-06,2.26219085754e-06,2.44100178951e-06,2.63219322255e-06,2.83575656262e-06,3.05310008542e-06,3.28419785887e-06,3.53061915714e-06,3.79228242266e-06,4.0709527645e-06,4.36647562437e-06,4.68081190147e-06,5.01377209807e-06,5.36750468818e-06,5.74173344252e-06,6.13887599621e-06,6.55855429357e-06,7.00342288168e-06,7.47302427772e-06,7.97028795158e-06,8.49463356621e-06,9.04930346217e-06,9.63356374423e-06,1.02509974026e-05,1.09007510176e-05,1.15867161212e-05,1.23078675686e-05,1.30685310745e-05,1.38674637715e-05,1.47093971537e-05,1.55928861409e-05,1.65231045766e-05,1.74983936427e-05,1.85244014277e-05,1.95991704989e-05,2.07289152151e-05,2.19113960289e-05,2.31533372107e-05,2.44521979123e-05,2.58153467079e-05,2.72398384037e-05,2.87337115834e-05,3.02936183146e-05,3.19282849338e-05,3.36340089816e-05,3.54201923889e-05,3.72826033613e-05,3.92315920498e-05,4.12623651638e-05,4.33860458992e-05,4.55973618812e-05,4.79083474138e-05,5.03130778375e-05,5.28246537694e-05,5.54363985948e-05,5.8162439766e-05,6.09955507016e-05,6.39508272774e-05,6.70201777941e-05,7.02201739838e-05,7.35417059513e-05,7.70024888293e-05,8.05927698153e-05,8.43314796507e-05,8.82078236973e-05,9.22423807692e-05,9.64230440545e-05,0.000100771949205,0.000105276206441,0.000109959216464,0.000114806740455,0.000119844415819,0.000125056379525,0.00013046989145,0.00013606820359,0.000141880134259,0.0001478873548,0.000154121252606,0.000160561351477,0.000167241247728,0.000174139397316,0.000181290948171,0.00018867249148,0.000196322474056,0.000204214868501,0.000212390377826,0.00022082183243,0.000229551962836,0.000238551291382,0.00024786632715,0.000257464219201,0.000267394489494,0.000277623109535,0.000288201427039,0.000299092724937,0.000310353092328,0.00032194178761,0.00033391816515,0.000346240061152,0.000358969211899,0.000372060196532,0.000385580125739,0.000399478729954,0.000413827179887,0.000428573813239,0.000443791779424,0.000459425682079,0.00047555562711,0.000492120197914,0.000509203860631,0.000526743533944,0.000544826324603,0.000563384982113,0.000582514122454,0.000602139398018,0.000622360730823,0.00064310221621,0.000664466161118,0.0006863715776,0.000708930344692,0.000732052782945,0.000755856467875,0.000780250249437,0.000805354438701,0.000831072324351,0.000857534507155,0.000884634100891,0.000912509043447,0.000941050843817,0.000970399697364,0.00100044032096,0.00103132586258,0.00106292936653,0.0010954112686,0.00112864321102,0.00116278820466,0.00119771049714,0.00123358754031,0.00127026945825,0.00130794304836,0.00134645684052,0.00138599949204,0.00142641141924,0.00146789838988,0.00151028473209,0.00155378541821,0.00159822357013,0.00164381698115,0.00169037923181,0.00173814724032,0.00178691520074,0.00183693172309,0.00188799067585,0.00194034161986,0.00199376796221,0.00204854159085,0.002104424217,0.00216170009281,0.00222013018503,0.00228000084573,0.00234106083533,0.00240362125528,0.00246740616121,0.00253274107233,0.0025993504251,0.00266755923556,0.00273707875488,0.00280826395829,0.00288079726231,0.00295504887141,0.00303070127217,0.00310812514919,0.00318698911994,0.0032676956083,0.00334988075113,0.0034339643626,0.00351958418285,0.00360715894205,0.00369630975474,0.00378749334278,0.00388029325222,0.00397518455465,0.00407175382091,0.00417047441786,0.00427091581152,0.00437359106472,0.00447802761874,0.00458476145612,0.00469332332244,0.00480424530127,0.00491703759802,0.00503227973326,0.00514943577105,0.00526910706394,0.00539076301212,0.00551499987972,0.00564126598007,0.00577020956223,0.00590122540207,0.00603498866006,0.00617089966586,0.00630962587572,0.00645054527815,0.00659438364949,0.00674046066105,0.00688952781741,0.00704091266323,0.00719536008384,0.00735217221709,0.00751215767275,0.00767455115318,0.00784019275025,0.00800832910975,0.00817978710213,0.00835378651654,0.00853122539269,0.00871125053255,0.00889479312116,0.00908101155567,0.00927082529345,0.00946336168303,0.00965961748243,0.00985864061267,0.0100614640299,0.0102671520434,0.0104767175493,0.0106891928496,0.010905680257,0.0111251221275,0.011348659275,0.0115752499064,0.0118060159078,0.0120398835131,0.0122780674219,0.0125193958875,0.0127651247164,0.0130141042748,0.0132675667361,0.013524324401,0.0137857161576,0.0140504446604,0.0143198917582,0.0145927871747,0.0148704852464,0.0151516779121,0.0154378292532,0.015727512667,0.0160222445211,0.016320626314,0.0166241411574,0.0169313460807,0.0172438497326,0.017560083202,0.0178817034775,0.0182071765013,0.0185381200767,0.0188729560551,0.0192134382504,0.0195578462403,0.0199079920607,0.0202621912927,0.0206222109172,0.0209863214947,0.021356436413,0.0217306764659,0.0221110080878,0.0224955954883,0.0228863608665,0.0232814175804,0.023682845285,0.0240885883023,0.0245007908147,0.0249174507042,0.0253406524294,0.0257683424083,0.026202774219,0.0266417161449,0.027087489137,0.0275379157791,0.0279952579977,0.0284572791809,0.0289264226249,0.0294002635702,0.0298813143907,0.030367215773,0.0308604038993,0.0313584602035,0.0318640246795,0.0323744706793,0.0328925116274,0.0334155853316,0.0339463290955,0.0344821252048,0.0350258175236,0.0355745687544,0.0361312973042,0.0366932449001,0.0372632444985,0.0378384706555,0.0384219882857,0.0390107301081,0.0396078393473,0.040210339652,0.0408212783193,0.0414376146238,0.042062629402,0.042693029071,0.0433321866021,0.0439769015609,0.044630441335,0.0452895296707,0.0459576929938,0.0466313919481,0.0473142365151,0.0480027943649,0.0487005555821,0.0494040157813,0.0501169424461,0.050835540219,0.0515636744769,0.0522976596914,0.0530412308617,0.0537906331984,0.0545498913966,0.0553149509424,0.0560899216315,0.0568708739047,0.0576617896127,0.0584586580855,0.0592657690189,0.0600787818602,0.060902088832,0.0617314932306,0.062571230042,0.0634170263144,0.0642734365798,0.0651358483595,0.0660089231819,0.0668881932594,0.0677781628698,0.0686742738921,0.0695813714164,0.0704945455279,0.0714187459796,0.0723492283922,0.0732907553847,0.074238495734,0.0751975839143,0.0761628089029,0.0771394149169,0.0781223553835,0.079116687442,0.0801172871647,0.0811295817788,0.082148054921,0.0831782408509,0.0842148103725,0.0852630996129,0.0863176848593,0.087384308553,0.0884571205684,0.0895419745049,0.0906332322295,0.0917365262096,0.0928461324699,0.0939680862738,0.0950962289062,0.0962367245363,0.0973836259229,0.0985428665624,0.0997083943218,0.1008865807,0.10207093046,0.103267926571,0.104471308025,0.105687300555,0.106909550811,0.108144745139,0.109386050461,0.11064028323,0.111900846377,0.11317428597,0.114453920258,0.115746766997,0.117045657088,0.11835771584,0.119676036247,0.121007477365,0.122345028068,0.12369604147,0.125052983519,0.126423334097,0.127799850626,0.12918970423,0.130585561586,0.131995092659,0.13341043337,0.134839390234,0.136274387274,0.137722924895,0.1391773155,0.140645585077,0.142119507874,0.143607232657,0.145100855693,0.146608173944,0.148121184607,0.14964824789,0.151180787773,0.152727292545,0.154279501753,0.155845557757,0.157417115005,0.159002869649,0.160593897311,0.162199010206,0.163809630131,0.165434211165,0.167064071315,0.168708255989,0.170357464875,0.172020866056,0.173689541949,0.175372266474,0.177060031717,0.178762193338,0.180469122346,0.182190318396,0.183916529109,0.185656854261,0.187401925817,0.189161462153,0.190925477201,0.192703800504,0.194486857144,0.196284039345,0.198085677143,0.199901804409,0.201722091085,0.203556707845,0.205395727897,0.207248875629,0.209106146574,0.210977907188,0.212853492199,0.214743367933,0.216637312025,0.218545348981,0.220457154539,0.222383420001,0.224313123028,0.226257073328,0.228204725276,0.23016639993,0.23213146873,0.234110912151,0.23609340658,0.238090064039,0.240090027342,0.242103923054,0.244120788778,0.246151934598,0.248185710166,0.250233531017,0.252284253259,0.254348751855,0.256415797421,0.258496990072,0.260580370013,0.262677652426,0.264777372735,0.266890716973,0.269006153881,0.271135568127,0.273266712207,0.275411556605,0.277558386427,0.279718637643,0.281880507564,0.284056164406,0.286233045175,0.288423418,0.29061529025,0.292820353851,0.295026549549,0.297246279851,0.299466734905,0.301700435015,0.303935131013,0.306182764388,0.308430992984,0.310692500886,0.312954212217,0.31522888502,0.317504041027,0.319791820381,0.322079674038,0.324380508682,0.326681003276,0.32899416353,0.331307245433,0.333632634646,0.335957549205,0.338295119123,0.340631804433,0.342980789436,0.345329155882,0.347689475431,0.350048758803,0.352420350094,0.354790464744,0.357172521171,0.359553391785,0.361945834854,0.364336677005,0.366739420548,0.369140119232,0.371552359984,0.37396283692,0.376384487719,0.378803935005,0.381234879372,0.383663189462,0.386102618415,0.388539708946,0.39098751405,0.393432533435,0.395888615763,0.398341466356,0.400804996473,0.403265572369,0.405736415731,0.408203876219,0.41068193362,0.413156173868,0.415640596738,0.418121479422,0.420612146042,0.423098828804,0.425595636002,0.428087997816,0.430590061176,0.433087982569,0.435595186091,0.438097815125,0.440610037406,0.443117222817,0.445633593844,0.448145226329,0.450665627772,0.45318083,0.455705112386,0.458223756691,0.460751052537,0.46327302188,0.465803201268,0.46832759296,0.470860521238,0.473387214525,0.47592202304,0.47845088722,0.480987416547,0.483517569173,0.486055699106,0.488587014521,0.491125857041,0.493658180697,0.496197602622,0.498730060491,0.501269939509]
  };
  /* @@spearman-table end */
  /* P(S <= q) for an even q, from the table and the symmetry of S about (n³ − n)/6 */
  function spearmanLower(n, q) {
    const maxS = (n * n * n - n) / 3, t = SPEARMAN_LOWER[n];
    if (q < 0) return 0;
    if (q >= maxS) return 1;
    if (q <= maxS / 2) return t[q / 2];
    return 1 - t[(maxS - q - 2) / 2];   /* P(S <= q) = 1 − P(S >= q + 2) = 1 − P(S <= maxS − q − 2) */
  }
  /* Edgeworth series for the upper tail P(S >= s) of Spearman's S without ties, from Best and Roberts (1975),
     Applied Statistics 24, 377-379 (algorithm AS 89): with z = (6(s − 1)/(n³ − n) − 1)·√(n − 1), the standardised
     rank correlation with a continuity step, P ≈ Q(z) + z·φ'·Σ cₖ·(1/n)^bₖ·(z²)^yₖ, φ' = e^(−z²/2), using the
     twelve published coefficients. Written from the formula; the lower tail is never needed (S is symmetric). */
  const AS89_TERMS = [[0.2274, 1, 0], [0.2531, 2, 0], [0.1745, 3, 0], [-0.0758, 1, 1], [0.1033, 2, 1], [0.3932, 3, 1],
    [-0.0879, 2, 2], [-0.0151, 3, 2], [0.0072, 2, 3], [-0.0831, 3, 3], [0.0131, 3, 4], [-4.6e-4, 3, 5]];
  function spearmanEdgeworthUpper(n, s) {
    if (s <= 0) return 1;
    if (s > (n * n * n - n) / 3) return 0;
    const z = (6 * (s - 1) / (n * n * n - n) - 1) * Math.sqrt(n - 1), z2 = z * z;
    let series = 0;
    for (const [c, pb, py] of AS89_TERMS) series += c * Math.pow(1 / n, pb) * Math.pow(z2, py);
    return Math.min(1, Math.max(0, normSf(z) + z * series * Math.exp(-z2 / 2)));
  }
  /* With tied ranks and n <= 9: exact over every ordering of the y ranks against the x ranks, two-sided as
     |Σ rx·ry − E| at least the observed (as R's coin package; the tied null need not be symmetric). */
  function spearmanTiedExact(rx, ry) {
    const n = rx.length, a = Array.from(ry), mx = rx.reduce((u, v) => u + v, 0) / n, my = a.reduce((u, v) => u + v, 0) / n;
    const dev = arr => { let t = 0; for (let i = 0; i < n; i++) t += (rx[i] - mx) * (arr[i] - my); return Math.abs(t); };
    const obs = dev(a) * (1 - 1e-12) - 1e-12;
    let hits = 0, total = 0;
    const c = new Array(n).fill(0);
    const visit = () => { total++; if (dev(a) >= obs) hits++; };
    visit();
    for (let i = 0; i < n;) {   /* Heap's algorithm: every ordering once */
      if (c[i] < i) { const k = i % 2 ? c[i] : 0, t = a[k]; a[k] = a[i]; a[i] = t; visit(); c[i]++; i = 0; } else { c[i] = 0; i++; }
    }
    return hits / total;
  }
  function spearman(x, y) {
    const rx = rank(x), ry = rank(y);
    const r = pearson(Array.from(rx.ranks), Array.from(ry.ranks));
    if (!r.ok) return r;
    const n = r.n, ties = rx.ties.length > 0 || ry.ties.length > 0;
    const base = { ok: true, name: "Spearman's rank correlation", rho: r.r, t: r.t, df: r.df, n };
    if (ties && n <= 9) return Object.assign(base, { method: 'spearman/permutation', how: 'exact over every ordering, with tied ranks', p: spearmanTiedExact(rx.ranks, ry.ranks) });
    if (ties || n > 1290) {
      return Object.assign(base, { method: 'spearman/t-approximation', how: `t approximation${ties ? ', because of tied values' : ''}`, p: r.p });
    }
    const maxS = (n * n * n - n) / 3, q = Math.round((n * n * n - n) * (1 - r.r) / 6), qn = Math.min(q, maxS - q);
    if (n <= 20) return Object.assign(base, { method: 'spearman/exact', how: 'exact', p: Math.min(1, 2 * spearmanLower(n, qn)), S: q });
    /* the nearer tail by symmetry: P(S <= qn) = P(S >= maxS − qn) */
    const p = Math.min(1, 2 * spearmanEdgeworthUpper(n, maxS - qn));
    return Object.assign(base, p >= 0.001
      ? { method: 'spearman/edgeworth', how: 'Edgeworth series approximation of AS 89', p, S: q }
      : { method: 'spearman/edgeworth', how: 'Edgeworth series approximation of AS 89, p reported as below 0.001', p: 0.001, pBound: true, S: q });
  }
  /* Least-squares straight line, centred for precision. */
  function linreg(x, y, { conf = 0.95 } = {}) {
    const n = x.length;
    if (n !== y.length || n < 3) return fail('insufficient_n', 'At least 3 pairs are needed.');
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    if (!(sxx > 0)) return fail('constant_x', 'The X values do not vary, so no line can be fitted.');
    const slope = sxy / sxx, intercept = my - slope * mx, df = n - 2;
    const sse = Math.max(0, syy - slope * sxy), s = Math.sqrt(sse / df), seSlope = s / Math.sqrt(sxx);
    const seInt = s * Math.sqrt(1 / n + mx * mx / sxx), tc = tInv(1 - (1 - conf) / 2, df);
    const t = seSlope > 0 ? slope / seSlope : Infinity;
    return { ok: true, method: 'linear-regression/1', name: 'Linear regression', slope, intercept, seSlope, seIntercept: seInt, df, t,
      p: seSlope > 0 ? tTwoSided(t, df) : 0, r2: syy > 0 ? 1 - sse / syy : 1, s, ciSlope: [slope - tc * seSlope, slope + tc * seSlope],
      ciIntercept: [intercept - tc * seInt, intercept + tc * seInt], n, mx, sxx };
  }

  /* ---------- multiple comparisons ---------- */

  function holm(p) {
    const m = p.length, order = p.map((v, i) => i).sort((i, j) => p[i] - p[j]), out = new Array(m);
    let run = 0;
    order.forEach((i, k) => { run = Math.max(run, Math.min(1, (m - k) * p[i])); out[i] = run; });
    return out;
  }
  const bonferroni = p => p.map(v => Math.min(1, v * p.length));

  /* ---------- repeated measures: the same individuals (rows) under k conditions (columns) ---------- */

  const isMatrix = (m, minRows, minCols) => Array.isArray(m) && m.length >= minRows && m.every(r => Array.isArray(r) && r.length === m[0].length && r.every(Number.isFinite)) && m[0].length >= minCols;

  /* One-way repeated-measures ANOVA. The conditions' sum of squares is tested against the subject-by-condition
     residual; the Greenhouse-Geisser epsilon (from the double-centred covariance matrix of the conditions)
     always scales both degrees of freedom, so no sphericity test decides anything. */
  function rmAnova(m) {
    if (!isMatrix(m, 2, 2)) return fail('bad_data', 'Repeated-measures ANOVA needs every individual measured in every condition (at least 2 individuals and 2 conditions).');
    const n = m.length, k = m[0].length, grand = mean(m.flat());
    const rowM = m.map(mean), colM = m[0].map((_, j) => mean(m.map(r => r[j])));
    let ssCond = 0, ssSubj = 0, ssTot = 0, ssErr = 0;
    for (const c of colM) ssCond += n * (c - grand) * (c - grand);
    for (const r of rowM) ssSubj += k * (r - grand) * (r - grand);
    m.forEach((r, i) => r.forEach((v, j) => { const e = v - rowM[i] - colM[j] + grand; ssErr += e * e; ssTot += (v - grand) * (v - grand); }));   /* residuals summed directly, not by subtraction */
    const df1 = k - 1, df2 = (n - 1) * (k - 1);
    if (!(ssErr > 1e-14 * ssTot)) return fail('zero_residual', 'Every individual changed by exactly the same amount between conditions, so there is no variation left to test against.');
    const F = (ssCond / df1) / (ssErr / df2);
    /* covariance of the conditions, double-centred */
    const S = colM.map((ci, i) => colM.map((cj, j) => m.reduce((acc, r) => acc + (r[i] - ci) * (r[j] - cj), 0) / (n - 1)));
    const sr = S.map(mean), sAll = mean(sr);
    let tr = 0, sq = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const c = S[i][j] - sr[i] - sr[j] + sAll; if (i === j) tr += c; sq += c * c; }
    const epsilon = Math.min(1, Math.max(1 / (k - 1), tr * tr / ((k - 1) * sq)));
    return { ok: true, method: 'rm-anova-gg/1', name: 'Repeated-measures ANOVA', F, df1, df2, epsilon, dfGG: [epsilon * df1, epsilon * df2],
      p: fSf(F, epsilon * df1, epsilon * df2), pUncorrected: fSf(F, df1, df2), ssCond, ssSubj, ssErr, n, k, means: colM,
      partialEta2: ssCond / (ssCond + ssErr) };
  }

  /* The Friedman test: ranks within each individual (ties share ranks), with the tie correction, referred to
     chi-square on k − 1 degrees of freedom, as R's friedman.test and SciPy. */
  function friedman(m) {
    if (!isMatrix(m, 2, 2)) return fail('bad_data', 'The Friedman test needs every individual measured in every condition (at least 2 individuals and 2 conditions).');
    const n = m.length, k = m[0].length, R = new Float64Array(k);
    let tieTerm = 0;
    for (const row of m) { const { ranks, ties } = rank(row); ranks.forEach((r, j) => { R[j] += r; }); tieTerm += tieSum(ties); }
    const den = n * k * (k + 1) - tieTerm / (k - 1);
    if (!(den > 0)) return fail('all_tied', 'Every individual has the same value in every condition, so there is nothing to rank.');
    const chi2 = (12 * R.reduce((acc, r) => acc + r * r, 0) - 3 * n * n * k * (k + 1) * (k + 1)) / den, df = k - 1;
    return { ok: true, method: 'friedman/1', name: 'Friedman test', how: 'chi-square approximation with tie correction', chi2, df, p: chi2Sf(chi2, df), n, k,
      meanRanks: Array.from(R, r => r / n), kendallW: chi2 / (n * (k - 1)) };
  }

  /* ---------- dose-response: the four-parameter logistic ---------- */

  /* y = bottom + (top − bottom) / (1 + 10^((logEC50 − x) · hill)) with x = log10(concentration), fitted by
     Levenberg-Marquardt from the five best points of a grid over log EC50 and Hill (the lowest residual sum of squares wins). Standard
     errors are asymptotic (s² (JᵀJ)⁻¹, as R's nls and SciPy's curve_fit; Prism 7 and later offers, and
     recommends, profile-likelihood intervals, which can differ); the EC50 interval is the Wald
     interval on log EC50, back-transformed. The fit is refused, with the reason, when the data cannot identify
     the curve: fewer than 5 concentrations, no convergence, a singular or near-singular fit, or an EC50 outside
     the concentrations tested. Concentrations of zero cannot be placed on a log scale and are left out. */
  function fourPL(conc, resp, { conf = 0.95 } = {}) {
    if (!Array.isArray(conc) || conc.length !== (resp || []).length) return fail('bad_data', 'Give a concentration and a response for each well or sample.');
    const keep = conc.map((c, i) => i).filter(i => Number.isFinite(conc[i]) && conc[i] > 0 && Number.isFinite(resp[i]));
    const zeros = conc.filter(c => c === 0).length, x = keep.map(i => Math.log10(conc[i])), y = keep.map(i => resp[i]), n = x.length;
    const levels = new Set(x).size;
    if (levels < 5) return fail('too_few_concentrations', `A four-parameter curve needs at least 5 different concentrations above zero; there are ${levels}.`);
    if (n - 4 < 1) return fail('insufficient_n', 'There are not enough points to estimate the curve and its spread.');
    const LN10 = Math.LN10;
    const model = (p, xi) => { const z = (p[2] - xi) * p[3] * LN10, sg = z > 0 ? Math.exp(-z) / (1 + Math.exp(-z)) : 1 / (1 + Math.exp(z)); return { f: p[0] + (p[1] - p[0]) * sg, s: sg }; };
    const sseOf = p => y.reduce((acc, yi, i) => { const r = yi - model(p, x[i]).f; return acc + r * r; }, 0);
    const jac = p => x.map(xi => { const { s: sg } = model(p, xi), q = (p[1] - p[0]) * sg * (1 - sg) * LN10; return [1 - sg, sg, -q * p[3], -q * (p[2] - xi)]; });
    const fit = start => {
      let p = start.slice(), sse = sseOf(p), lambda = 1e-3, converged = false, it = 0;
      for (; it < 2000; it++) {
        const J = jac(p), r = y.map((yi, i) => yi - model(p, x[i]).f);
        const A = [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => J.reduce((acc, row) => acc + row[a] * row[b], 0))), g = [0, 1, 2, 3].map(a => J.reduce((acc, row, i) => acc + row[a] * r[i], 0));
        let improved = false;
        for (let tries = 0; tries < 60 && !improved; tries++) {
          const d = solve(A.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) + 1e-300 : v))), g);
          if (!d) { lambda *= 10; continue; }
          const q = p.map((v, a) => v + d[a]), s2 = sseOf(q);
          if (Number.isFinite(s2) && s2 <= sse) {
            const rel = (sse - s2) / Math.max(sse, 1e-300), step = Math.max(...d.map((v, a) => Math.abs(v) / (Math.abs(p[a]) + 1e-12)));
            p = q; improved = true; lambda = Math.max(lambda / 10, 1e-15);
            if (rel < 1e-15 || step < 1e-13) converged = true;
            sse = s2;
          } else lambda *= 10;
        }
        if (!improved) {
          /* a stall counts as convergence only where the gradient is negligible: every column of J is almost
             orthogonal to the residuals (|Jᵀr|ₐ / √(Aₐₐ · SSE) below 1e-6, a scale-free test) */
          converged = g.every((v, a) => Math.abs(v) <= 1e-6 * Math.sqrt(A[a][a] * sse) || Math.abs(v) < 1e-300);
          break;
        }
        if (converged) break;
      }
      return { p, sse, converged, it };
    };
    /* starts: for a fixed EC50 and Hill slope the model is linear in bottom and top, so a grid over log EC50
       (61 points, half the tested range beyond each end) and Hill (±0.3 to ±60) with exact bottom and top finds
       the region of the global minimum; the five best grid points are then polished */
    const xr0 = minOf(x), xr1 = maxOf(x), span = xr1 - xr0 || 1, grid = [];
    for (let gi = 0; gi <= 60; gi++) {
      const L0 = xr0 - span / 2 + 2 * span * gi / 60;
      for (const hm of [0.3, 0.5, 0.7, 1, 1.4, 2, 3, 4, 6, 8, 12, 16, 25, 40, 60]) for (const h of [hm, -hm]) {
        let s0 = 0, s1 = 0, s11 = 0, sy = 0, s1y = 0;
        const sg = x.map(xi => { const z = (L0 - xi) * h * LN10; return z > 0 ? Math.exp(-z) / (1 + Math.exp(-z)) : 1 / (1 + Math.exp(z)); });
        for (let i = 0; i < n; i++) { s0 += 1; s1 += sg[i]; s11 += sg[i] * sg[i]; sy += y[i]; s1y += sg[i] * y[i]; }
        const det = s0 * s11 - s1 * s1;
        if (!(Math.abs(det) > 1e-12 * s0 * s11)) continue;
        const a0 = (s11 * sy - s1 * s1y) / det, a1 = (s0 * s1y - s1 * sy) / det;   /* y ≈ a0 + a1·sg, so bottom = a0, top = a0 + a1 */
        const st = [a0, a0 + a1, L0, h];
        grid.push({ st, sse: sseOf(st) });
      }
    }
    grid.sort((u, v) => u.sse - v.sse);
    /* near-step curves (very steep Hill) often tie for the lowest grid SSE when one concentration sits on the slope,
       and can crowd out the true minimum; so the best grid points with |Hill| <= 3 and <= 1 are polished too */
    const starts = grid.slice(0, 5).map(g => g.st);
    for (const hMax of [3, 1]) { const g = grid.find(g => Math.abs(g.st[3]) <= hMax); if (g && !starts.includes(g.st)) starts.push(g.st); }
    if (!starts.length) return fail('no_convergence', 'The curve could not be started. The data may not follow a sigmoid curve.');
    let best = null;
    for (const st of starts) { const r = fit(st); if (r.converged && (!best || r.sse < best.sse)) best = r; }
    if (!best) return fail('no_convergence', 'The curve did not converge from any starting point. The data may not follow a sigmoid curve.');
    let p = best.p.slice();
    /* as Prism reports it: bottom is the lower plateau and top the upper; a falling curve has a negative Hill slope */
    if (p[0] > p[1]) p = [p[1], p[0], p[2], -p[3]];
    const sse = sseOf(p), df = n - 4, s2 = sse / df, J = jac(p);
    const A = [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => J.reduce((acc, row) => acc + row[a] * row[b], 0)));
    const inv = [0, 1, 2, 3].map(c => solve(A, [0, 1, 2, 3].map(r => (r === c ? 1 : 0))));
    if (inv.some(v => !v || v.some(z => !Number.isFinite(z)))) return fail('not_identifiable', 'The data cannot separate the four parameters of the curve (for example, no plateau is reached or every response is the same).');
    const cov = inv.map(row => row.map(v => v * s2)), se = [0, 1, 2, 3].map(a => Math.sqrt(Math.max(0, cov[a][a])));
    const corr = cov[2][3] / (se[2] * se[3]);
    const xr = [minOf(x), maxOf(x)];
    const tq = tInv(1 - (1 - conf) / 2, df), ci = [p[2] - tq * se[2], p[2] + tq * se[2]];
    const warnings = [];
    /* is there a dose effect at all? the extra-sum-of-squares F test of the curve against a flat line (3 and n − 4 df) */
    const sst0 = sumSquares(y), Feff = ((sst0 - sse) / 3) / s2, pEffect = sst0 > sse && s2 > 0 ? fSf(Feff, 3, df) : 1;
    if (!(pEffect < 0.05)) return fail('no_effect', `The response does not clearly change with concentration (the curve fits no better than a flat line: F test p = ${pEffect.toPrecision(2)}), so there is no EC50 to report.`);
    if (p[2] < xr[0] || p[2] > xr[1]) return fail('ec50_outside', `The fitted EC50 (${(10 ** p[2]).toPrecision(3)}) lies outside the concentrations tested (${(10 ** xr[0]).toPrecision(3)} to ${(10 ** xr[1]).toPrecision(3)}), so it is an extrapolation and is not reported. Test a wider range of concentrations.`);
    if (!(se[2] > 0) || tq * se[2] > 1 || Math.abs(corr) > 0.999) return fail('not_identifiable', 'The EC50 is too poorly determined to report: its 95% interval spans more than a hundredfold. The curve probably lacks one of its plateaus, or the data are too noisy; test a wider range of concentrations or add replicates.');
    const fitted = x.map(xi => model(p, xi).f), yAt = l => model(p, l).f, range = Math.abs(p[1] - p[0]) || 1;
    /* the plateau approached at each end of the tested range: for a rising curve the bottom at low concentrations */
    const atLow = p[3] > 0 ? p[0] : p[1], atHigh = p[3] > 0 ? p[1] : p[0];
    if (Math.abs(yAt(xr[0]) - atLow) > 0.2 * range) warnings.push(`The lowest concentrations do not reach the ${p[3] > 0 ? 'bottom' : 'top'} plateau, so it is extrapolated.`);
    if (Math.abs(yAt(xr[1]) - atHigh) > 0.2 * range) warnings.push(`The highest concentrations do not reach the ${p[3] > 0 ? 'top' : 'bottom'} plateau, so it is extrapolated.`);
    if (Math.abs(p[3]) > 10) warnings.push('The curve is extremely steep (Hill slope above 10): the EC50 falls between two concentrations and its interval may be too narrow.');
    const sst = sumSquares(y);
    return { ok: true, method: 'four-pl-lm/1', name: 'Four-parameter logistic', bottom: p[0], top: p[1], logEC50: p[2], ec50: 10 ** p[2], hill: p[3],
      se: { bottom: se[0], top: se[1], logEC50: se[2], hill: se[3] }, ciLogEC50: ci, ciEC50: ci.map(v => 10 ** v), conf, sse, df, r2: sst > 0 ? 1 - sse / sst : NaN,
      n, zerosLeftOut: zeros, iterations: best.it, warnings, x, y, fitted, xRange: xr, pEffect };
  }

  /* ---------- agreement ---------- */

  /* Cohen's kappa for a k x k table of two raters' counts (rows: rater 1; columns: rater 2), unweighted or with
     linear weights for ordered categories (agreement weight 1 − |i − j| / (k − 1)). Standard errors from Fleiss,
     Cohen and Everitt (1969): the interval uses the variance under the estimate, the z test the variance
     under no agreement beyond chance, as statsmodels. */
  function cohenKappa(t, { weights = 'none', conf = 0.95, scores = null } = {}) {
    const k = Array.isArray(t) ? t.length : 0;
    if (k < 2 || t.some(r => !Array.isArray(r) || r.length !== k || !r.every(isCount))) return fail('bad_counts', 'Kappa needs a square table of whole-number counts with at least 2 categories.');
    const n = t.flat().reduce((a, b) => a + b, 0);
    if (!n) return fail('insufficient_n', 'There are no individuals to compare.');
    /* linear weights from the score values when given (so 0 against 5 is the scale's full width), else from the positions */
    const sc = scores && scores.length === k ? scores : t.map((_, i) => i), span = Math.max(...sc) - Math.min(...sc);
    const w = (i, j) => (weights === 'linear' ? 1 - Math.abs(sc[i] - sc[j]) / span : i === j ? 1 : 0);
    const p = t.map(r => r.map(v => v / n)), pr = p.map(r => r.reduce((a, b) => a + b, 0)), pc = p[0].map((_, j) => p.reduce((a, r) => a + r[j], 0));
    let po = 0, pe = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { po += w(i, j) * p[i][j]; pe += w(i, j) * pr[i] * pc[j]; }
    /* Kappa is defined whenever expected agreement is below 1, even if one coder used a single category (then it is 0).
       When expected agreement is 1 (both coders used one and the same category) it is 0/0: NaN with a reason, not an error. */
    if (!(pe < 1 - 1e-15)) return { ok: true, method: weights === 'linear' ? 'kappa-linear/1' : 'kappa/1', name: weights === 'linear' ? 'Weighted kappa' : 'Cohen\'s kappa', kappa: NaN, se: NaN, se0: NaN, ci: [NaN, NaN], conf,
      z: NaN, p: NaN, observed: po, expected: pe, n, weights, reason: 'Both coders used a single category for every individual, so expected agreement is 1 and kappa is undefined (0 / 0).' };
    /* One coder used a single category (found from the whole-number margins, not a tolerance): observed and expected
       agreement are equal in every sample with these margins, so kappa is 0 by construction and both SEs are exactly 0
       (Fleiss, Cohen and Everitt 1969). z is 0 / 0: no test and no interval, never p = 1 (QUESTIONS.md, 18 November 2026). */
    const used = a => a.filter(v => v > 0).length, rowN = t.map(r => r.reduce((a, b) => a + b, 0)), colN = t[0].map((_, j) => t.reduce((a, r) => a + r[j], 0));
    if (used(rowN) === 1 || used(colN) === 1) return { ok: true, method: weights === 'linear' ? 'kappa-linear/1' : 'kappa/1', name: weights === 'linear' ? 'Weighted kappa' : 'Cohen\'s kappa', kappa: 0, se: 0, se0: 0, ci: [NaN, NaN], conf,
      z: NaN, p: NaN, observed: po, expected: pe, n, weights, reason: 'One coder used a single category for every individual, so kappa is 0 by construction; it cannot be tested and has no confidence interval.' };
    const kappa = (po - pe) / (1 - pe);
    const wr = pr.map((_, i) => pc.reduce((a, c, j) => a + c * w(i, j), 0)), wc = pc.map((_, j) => pr.reduce((a, r, i) => a + r * w(i, j), 0));
    let a1 = 0, a0 = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const u = w(i, j) - (wr[i] + wc[j]) * (1 - kappa), v = w(i, j) - (wr[i] + wc[j]);
      a1 += p[i][j] * u * u; a0 += pr[i] * pc[j] * v * v;
    }
    const den = n * (1 - pe) * (1 - pe), se = Math.sqrt(Math.max(0, (a1 - (kappa - pe * (1 - kappa)) ** 2) / den)), se0 = Math.sqrt(Math.max(0, (a0 - pe * pe) / den));
    const zc = normInv(1 - (1 - conf) / 2), z = se0 > 0 ? kappa / se0 : NaN;
    return { ok: true, method: weights === 'linear' ? 'kappa-linear/1' : 'kappa/1', name: weights === 'linear' ? 'Weighted kappa' : 'Cohen\'s kappa', kappa, se, se0, ci: [kappa - zc * se, kappa + zc * se], conf,
      z, p: Number.isFinite(z) ? Math.min(1, 2 * normSf(Math.abs(z))) : NaN, observed: po, expected: pe, n, weights };
  }

  /* Bland-Altman agreement of two methods measuring the same individuals: differences b − a, their mean
     (bias) and SD, the 95% limits of agreement bias ± z s (z = Φ⁻¹(0.975)), and the approximate intervals of
     Bland and Altman (1999). The trend of the difference with the mean flags proportional bias. */
  function blandAltman(a, b, { conf = 0.95 } = {}) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return fail('unmatched', 'Both methods need a value for each individual.');
    const n = a.length;
    if (n < 3) return fail('insufficient_n', 'At least 3 individuals are needed.');
    const d = a.map((v, i) => b[i] - v), means = a.map((v, i) => (v + b[i]) / 2), bias = mean(d), s = sd(d);
    const z = normInv(1 - (1 - conf) / 2), tq = tInv(1 - (1 - conf) / 2, n - 1), seB = s / Math.sqrt(n), seL = s * Math.sqrt(1 / n + z * z / (2 * (n - 1)));
    const loa = [bias - z * s, bias + z * s], trend = s > 0 ? linreg(means, d) : null;
    return { ok: true, method: 'bland-altman-1999/1', name: 'Bland-Altman', n, bias, sd: s, loa, biasCi: [bias - tq * seB, bias + tq * seB],
      loaCi: loa.map(l => [l - tq * seL, l + tq * seL]), conf, differences: d, means, trend: trend && trend.ok ? { slope: trend.slope, p: trend.p } : null };
  }

  /* ---------- survival ---------- */

  const isEvent = v => v === 0 || v === 1;
  /* The first time a step curve falls to 0.5 or below, as R's survfit: where it sits exactly at 0.5, the
     midpoint between that time and the next drop (or that time if it never drops again); Infinity if never. */
  function halfTime(times, values) {
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (Number.isNaN(v)) return NaN;
      if (v === null || !(v <= 0.5 + 1e-12)) continue;
      if (Math.abs(v - 0.5) <= 1e-12) { const j = values.findIndex((w, q) => q > i && w !== null && w < v - 1e-12); return j < 0 ? times[i] : (times[i] + times[j]) / 2; }
      return times[i];
    }
    return Infinity;
  }

  /* Kaplan-Meier estimate for times with events (1 = event, 0 = censored), with Greenwood's variance and the
     log-log 95% interval (as R's survfit with conf.type "log-log"), at each event time. The median and its
     interval follow R (lower limit where the lower band reaches 0.5, upper where the upper band does);
     Infinity means not reached. */
  function kaplanMeier(times, events, { conf = 0.95 } = {}) {
    if (!Array.isArray(times) || times.length !== (events || []).length || !times.length) return fail('bad_data', 'Give a time and an event marker (1 for the event, 0 for censored) for each individual.');
    if (!times.every(t => Number.isFinite(t) && t >= 0) || !events.every(isEvent)) return fail('bad_data', 'Times must be numbers of zero or more, and each event marker 1 (event) or 0 (censored).');
    const order = times.map((t, i) => i).sort((a, b) => times[a] - times[b]), z = normInv(1 - (1 - conf) / 2);
    const steps = [], censored = [];
    let atRisk = times.length, S = 1, gw = 0;
    for (let q = 0; q < order.length;) {
      const t = times[order[q]];
      let d = 0, c = 0;
      while (q < order.length && times[order[q]] === t) { if (events[order[q]]) d++; else c++; q++; }
      if (d) {
        S *= 1 - d / atRisk;
        gw += atRisk > d ? d / (atRisk * (atRisk - d)) : Infinity;
        const ok = S > 0 && S < 1 && Number.isFinite(gw), se = S > 0 && Number.isFinite(gw) ? S * Math.sqrt(gw) : null;
        let ci = null;
        if (ok) { const w = z * Math.sqrt(gw) / Math.abs(Math.log(S)); ci = [Math.pow(S, Math.exp(w)), Math.pow(S, Math.exp(-w))]; }
        steps.push({ t, atRisk, events: d, censored: c, surv: S, se, ci });
      }
      if (c) censored.push({ t, surv: S, n: c });
      atRisk -= d + c;
    }
    const ts = steps.map(s => s.t);
    /* a band has no value where S is 1 (skipped) and none from where S reaches 0 on: a limit not found before then is
       not estimable (NaN), as R's NA; Infinity is kept for a band still above 0.5 at the end of follow-up */
    const band = side => s => (s.ci ? s.ci[side] : s.surv === 0 ? NaN : null);
    return { ok: true, method: 'kaplan-meier-loglog/1', name: 'Kaplan-Meier', steps, censored, n: times.length, nEvents: events.reduce((p, q) => p + q, 0), conf,
      median: halfTime(ts, steps.map(s => s.surv)), medianCi: [halfTime(ts, steps.map(band(0))), halfTime(ts, steps.map(band(1)))] };
  }

  /* Solves A x = b for a small symmetric positive-definite A (Gaussian elimination with partial pivoting). */
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (!(Math.abs(M[piv][c]) > 1e-300)) return null;
      [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let v = M[r][n]; for (let k = r + 1; k < n; k++) v -= M[r][k] * x[k]; x[r] = v / M[r][r]; }
    return x;
  }

  /* The log-rank test for two or more groups [{ times, events }], with the hypergeometric variance for tied
     event times (as R's survdiff): observed minus expected events per group, referred to chi-square on
     (groups − 1) degrees of freedom. */
  function logRank(groups) {
    if (!Array.isArray(groups) || groups.length < 2) return fail('bad_data', 'The log-rank test needs at least two groups.');
    for (const g of groups) { const r = kaplanMeier(g.times, g.events); if (!r.ok) return r; }
    const k = groups.length, all = groups.flatMap((g, gi) => g.times.map((t, i) => ({ t, e: g.events[i], gi })));
    const evTimes = [...new Set(all.filter(o => o.e).map(o => o.t))].sort((a, b) => a - b);
    if (!evTimes.length) return fail('no_events', 'No events happened in any group, so there is nothing to compare.');
    const O = new Array(k).fill(0), E = new Array(k).fill(0), V = Array.from({ length: k }, () => new Array(k).fill(0));
    for (const t of evTimes) {
      const n = groups.map(g => g.times.filter(x => x >= t).length), d = groups.map((g, gi) => g.times.filter((x, i) => x === t && g.events[i]).length);
      const N = n.reduce((p, q) => p + q, 0), D = d.reduce((p, q) => p + q, 0);
      for (let g = 0; g < k; g++) { O[g] += d[g]; E[g] += D * n[g] / N; }
      if (N > 1) for (let g = 0; g < k; g++) for (let h = 0; h < k; h++) V[g][h] += D * (N - D) / (N - 1) * (n[g] / N) * ((g === h ? 1 : 0) - n[h] / N);
    }
    /* groups nobody in which was at risk at any event time (E = 0) carry no information and are dropped, as R's survdiff */
    const use = E.map((e, g) => g).filter(g => E[g] > 0);
    if (use.length < 2) return fail('no_overlap', 'Fewer than two groups had anyone at risk when events happened, so there is nothing to compare.');
    const m = use.length - 1, u = use.slice(0, m).map(g => O[g] - E[g]), x = solve(use.slice(0, m).map(g => use.slice(0, m).map(h => V[g][h])), u);
    if (!x) return fail('singular', 'The groups cannot be compared: one may have nobody left at risk when the others have events.');
    const chi2 = u.reduce((acc, v, g) => acc + v * x[g], 0), df = m;
    return { ok: true, method: 'log-rank/1', name: 'Log-rank test', chi2, df, p: chi2Sf(chi2, df), observed: O, expected: E };
  }

  /* ---------- two-way ANOVA ---------- */

  /* Residual sum of squares of the least-squares fit of y on the columns of X (rows of X are observations),
     by Householder QR; null when X is not of full column rank. */
  function residualSS(X, y) {
    const n = X.length, p = X[0].length, A = X.map(r => Float64Array.from(r)), b = Float64Array.from(y);
    for (let j = 0; j < p; j++) {
      let norm = 0;
      for (let i = j; i < n; i++) norm += A[i][j] * A[i][j];
      norm = Math.sqrt(norm);
      let colScale = 0;
      for (let i = 0; i < n; i++) colScale = Math.max(colScale, Math.abs(X[i][j]));
      if (!(norm > 1e-10 * Math.max(1, colScale) * Math.sqrt(n))) return null;
      const alpha = A[j][j] > 0 ? -norm : norm, v = new Float64Array(n);
      v[j] = A[j][j] - alpha;
      for (let i = j + 1; i < n; i++) v[i] = A[i][j];
      const vv = v.reduce((acc, x, i) => (i >= j ? acc + x * x : acc), 0);
      if (!(vv > 0)) continue;
      for (let c = j; c < p; c++) { let d = 0; for (let i = j; i < n; i++) d += v[i] * A[i][c]; d = 2 * d / vv; for (let i = j; i < n; i++) A[i][c] -= d * v[i]; }
      let d = 0; for (let i = j; i < n; i++) d += v[i] * b[i]; d = 2 * d / vv; for (let i = j; i < n; i++) b[i] -= d * v[i];
    }
    let ss = 0;
    for (let i = p; i < n; i++) ss += b[i] * b[i];
    return ss;
  }

  /* Two-way ANOVA with interaction for cells[i][j] (the values at level i of factor A and level j of B), with
     Type III sums of squares under sum-to-zero coding: each effect is tested after every other, and each main
     effect is averaged equally over the levels of the other factor (as R's drop1(fit, . ~ ., test = "F") or
     car::Anova(type = 3) with contr.sum, SAS and Prism). Every cell needs at least one value. */
  function twoWayAnova(cells) {
    if (!Array.isArray(cells) || cells.length < 2 || cells.some(r => !Array.isArray(r) || r.length !== cells[0].length) || cells[0].length < 2) return fail('bad_data', 'Two-way ANOVA needs at least 2 levels of each factor.');
    const a = cells.length, b = cells[0].length;
    if (cells.some(r => r.some(c => !Array.isArray(c) || !c.length || !c.every(Number.isFinite)))) return fail('empty_cell', 'Every combination of the two factors needs at least one value.');
    const code = (lvl, n) => Array.from({ length: n - 1 }, (_, k) => (lvl === k ? 1 : lvl === n - 1 ? -1 : 0));
    const obs = [];
    cells.forEach((r, i) => r.forEach((c, j) => c.forEach(y => obs.push({ i, j, y }))));
    const N = obs.length, dfRes = N - a * b;
    if (dfRes < 1) return fail('insufficient_n', 'At least one combination needs two or more values, so the spread within combinations can be estimated.');
    const centre = mean(obs.map(o => o.y)), y = obs.map(o => o.y - centre);   /* centring changes no sum of squares */
    const parts = obs.map(o => { const ca = code(o.i, a), cb = code(o.j, b); return { A: ca, B: cb, AB: ca.flatMap(x => cb.map(z => x * z)) }; });
    const design = keep => parts.map(pt => [1, ...keep.flatMap(k => pt[k])]);
    const sse = residualSS(design(['A', 'B', 'AB']), y);
    if (sse === null) return fail('singular', 'The design cannot separate the two factors.');
    const msRes = sse / dfRes, sst = y.reduce((acc, v) => acc + v * v, 0);
    if (!(sse > 1e-12 * sst)) return fail('zero_residual', 'Every value within each combination is identical, so there is no spread to test against.');
    const row = (key, df) => { const ss = Math.max(0, residualSS(design(['A', 'B', 'AB'].filter(k => k !== key)), y) - sse), F = (ss / df) / msRes; return { ss, df, ms: ss / df, F, p: fSf(F, df, dfRes) }; };
    const A = row('A', a - 1), B = row('B', b - 1), AB = row('AB', (a - 1) * (b - 1));
    const cellMeans = cells.map(r => r.map(mean)), sizes = cells.map(r => r.map(c => c.length));
    return { ok: true, method: 'two-way-anova-type3/1', name: 'Two-way ANOVA', A, B, AB, residual: { ss: sse, df: dfRes, ms: msRes }, n: N, cellMeans, sizes,
      balanced: sizes.flat().every(v => v === sizes[0][0]) };
  }

  /* ---------- the studentized range: Tukey-Kramer and Games-Howell ---------- */

  /* Gauss-Legendre nodes and weights on [-1, 1], by Newton's method on the Legendre polynomial. */
  function gaussLegendre(n) {
    const x = new Float64Array(n), w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 0;
      for (let it = 0; it < 100; it++) {
        let p0 = 1, p1 = 0;
        for (let j = 1; j <= n; j++) { const p2 = p1; p1 = p0; p0 = ((2 * j - 1) * z * p1 - (j - 1) * p2) / j; }
        dp = n * (z * p0 - p1) / (z * z - 1);
        const dz = p0 / dp; z -= dz;
        if (Math.abs(dz) < 1e-16) break;
      }
      x[i] = z; w[i] = 2 / ((1 - z * z) * dp * dp);
    }
    return { x, w };
  }
  const GL = gaussLegendre(16);
  /* The integral of f over [a, b] in `panels` equal panels of 16-point Gauss-Legendre. */
  function integrate(f, a, b, panels) {
    const h = (b - a) / panels;
    let total = 0;
    for (let k = 0; k < panels; k++) {
      const c = a + (k + 0.5) * h;
      for (let i = 0; i < 16; i++) total += GL.w[i] * f(c + 0.5 * h * GL.x[i]);
    }
    return total * 0.5 * h;
  }
  /* ln Φ(z), fast, for the studentized range's double integral: tabulated once from normCdf on a 0.05 grid
     from −38 to 9 with its first two derivatives, and read by quintic Hermite interpolation (relative error
     about 1e-13). Φ(z) below −38 is under 1e-315 and taken as 0; above 9 it is 1 to double precision. */
  let LPHI = null;
  const LPHI_LO = -38, LPHI_HI = 9, LPHI_H = 0.05;   /* Φ(9) = 1 − 1e-19 */
  function lnPhiFast(z) {
    if (z <= LPHI_LO) return -Infinity;
    if (z >= LPHI_HI) return 0;
    if (!LPHI) {
      const n = Math.round((LPHI_HI - LPHI_LO) / LPHI_H) + 1;
      LPHI = { f: new Float64Array(n), d1: new Float64Array(n), d2: new Float64Array(n) };
      for (let i = 0; i < n; i++) {
        const x = LPHI_LO + i * LPHI_H, P = normCdf(x), r = Math.exp(-0.5 * x * x - LN_SQRT_2PI - Math.log(P));   /* φ/Φ */
        LPHI.f[i] = Math.log(P); LPHI.d1[i] = r; LPHI.d2[i] = -r * (x + r);
      }
    }
    const u = (z - LPHI_LO) / LPHI_H, i = Math.min(Math.floor(u), LPHI.f.length - 2), t = u - i, h = LPHI_H;
    const t2 = t * t, t3 = t2 * t, t4 = t3 * t, t5 = t4 * t;
    return LPHI.f[i] * (1 - 10 * t3 + 15 * t4 - 6 * t5) + h * LPHI.d1[i] * (t - 6 * t3 + 8 * t4 - 3 * t5) + h * h * LPHI.d2[i] * (0.5 * t2 - 1.5 * t3 + 1.5 * t4 - 0.5 * t5)
      + LPHI.f[i + 1] * (10 * t3 - 15 * t4 + 6 * t5) + h * LPHI.d1[i + 1] * (-4 * t3 + 7 * t4 - 3 * t5) + h * h * LPHI.d2[i + 1] * (0.5 * t3 - t4 + 0.5 * t5);
  }
  /* The inner integral's nodes are fixed, so φ(z) and ln Φ(z) there are computed once. */
  let RANGE_NODES = null;
  /* P(range of k standard normal values > w): k ∫ φ(z) {Φ(z)^(k-1) − [Φ(z) − Φ(z − w)]^(k-1)} dz over
     [−9, 12], written so the difference keeps its precision when it is tiny (k ∫ φ Φ^(k-1) = 1 exactly). */
  function rangeUpper(w, k) {
    if (!(w > 0)) return 1;
    if (!RANGE_NODES) {
      const panels = 28, a = -9, h = 21 / panels, z = [], wt = [];   /* z from −9 to 12: φ(12) is 2e-32 */
      for (let p = 0; p < panels; p++) for (let i = 0; i < 16; i++) { z.push(a + (p + 0.5) * h + 0.5 * h * GL.x[i]); wt.push(0.5 * h * GL.w[i]); }
      RANGE_NODES = { z, wpdf: z.map((v, i) => wt[i] * normPdf(v)), lnA: z.map(lnPhiFast) };
    }
    const m = k - 1, N = RANGE_NODES;
    let total = 0;
    for (let i = 0; i < N.z.length; i++) {
      const lnA = N.lnA[i], ratio = Math.exp(lnPhiFast(N.z[i] - w) - lnA);   /* Φ(z − w) / Φ(z), at most 1 */
      total += N.wpdf[i] * Math.exp(m * lnA) * -Math.expm1(m * Math.log1p(-ratio));
    }
    return Math.min(1, k * total);
  }
  /* rangeUpper(w, k) is smooth in w and needed at hundreds of w for each studentized-range tail, so ln of it
     is cached on a grid of step 0.025 for each k (each point computed when first needed) and read by 8-point
     Lagrange interpolation. Beyond w = 40 it is below 1e-170 and taken as 0. */
  const RANGE_H = 0.025, RANGE_MAX = 40, rangeCache = new Map();
  function rangeUpperFast(w, k) {
    if (!(w > 0)) return 1;
    if (w >= RANGE_MAX) return 0;
    if (!rangeCache.has(k)) rangeCache.set(k, new Float64Array(Math.ceil(RANGE_MAX / RANGE_H) + 9).fill(NaN));
    const tab = rangeCache.get(k), u = w / RANGE_H, i0 = Math.max(0, Math.min(Math.floor(u) - 3, tab.length - 8));
    let total = 0;
    for (let a = 0; a < 8; a++) {
      const ia = i0 + a;
      if (Number.isNaN(tab[ia])) tab[ia] = Math.log(rangeUpper(ia * RANGE_H, k));
      let L = 1;
      for (let b = 0; b < 8; b++) if (b !== a) L *= (u - (i0 + b)) / (a - b);
      total += L * tab[ia];
    }
    return Math.exp(total);
  }
  /* P(Q > q) for the studentized range with k means and df degrees of freedom (df may be Infinity):
     ∫ f(s) P(range > q s) ds over s = √(χ²_df / df), integrated in u = ln s. */
  function ptukeyUpper(q, k, df) {
    if (!(k >= 2) || !(df > 0)) return NaN;
    if (!(q > 0)) return 1;
    if (!Number.isFinite(df) || df > 1e7) return rangeUpper(q, k);   /* the exact inner integral when there is no s to integrate over */
    const g = u => df * u - df * Math.expm1(2 * u) / 2;   /* ln density in u, relative to its peak at u = 0 */
    /* where the density has fallen to e^-50 of its peak, found by bisection on each side */
    const edge = (inside, outside) => { while (g(outside) > -50) outside *= 2; for (let i = 0; i < 80; i++) { const m = (inside + outside) / 2; if (g(m) > -50) inside = m; else outside = m; } return outside; };
    const lo = edge(0, -1), hi = edge(0, 1);
    const c = 0.5 * df * Math.log(df / 2) - lnGamma(df / 2) + Math.LN2;   /* ln density of s at s = 1, plus ln s */
    const lnPeak = c - df / 2;
    return Math.min(1, integrate(u => { const s = Math.exp(u); return Math.exp(lnPeak + g(u)) * rangeUpperFast(q * s, k); }, lo, hi, 24));
  }
  const ptukey = (q, k, df) => 1 - ptukeyUpper(q, k, df);
  /* The p quantile of the studentized range, by bracketed secant (Illinois) on the upper tail. */
  function qtukey(p, k, df) {
    const target = 1 - p;
    let a = 0, fa = 1 - target, b = 4, fb = ptukeyUpper(b, k, df) - target;
    while (fb > 0) { a = b; fa = fb; b *= 2; fb = ptukeyUpper(b, k, df) - target; }
    let side = 0;
    for (let i = 0; i < 100; i++) {
      const c = (a * fb - b * fa) / (fb - fa), fc = ptukeyUpper(c, k, df) - target;
      if (Math.abs(fc) < 1e-15 * target || Math.abs(b - a) < 1e-13 * c) return c;
      if (fc > 0) { a = c; fa = fc; if (side === -1) fb /= 2; side = -1; } else { b = c; fb = fc; if (side === 1) fa /= 2; side = 1; }
    }
    return (a + b) / 2;
  }

  /* All pairwise comparisons after one-way ANOVA. Each pair is group j minus group i (j > i), listed in
     `pairs` and keyed "i-j" in `pair`. */
  function pairwise(groups, conf, one) {
    const k = groups.length;
    if (k < 2 || groups.some(g => g.length < 2)) return fail('insufficient_n', 'Each group needs at least 2 values.');
    const pairs = [], pair = {};
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const r = one(i, j); if (!r) return fail('zero_standard_error', 'Every value within the groups is identical, so there is no spread to compare against.'); r.i = i; r.j = j; pairs.push(r); pair[`${i}-${j}`] = r; }
    return { ok: true, pairs, pair, k, conf };
  }
  /* Tukey-Kramer: pooled variance from the ANOVA, the studentized range with N − k degrees of freedom.
     Matches R's TukeyHSD. For groups with equal variances (the ordinary-ANOVA route). */
  function tukeyHSD(groups, { conf = 0.95 } = {}) {
    const k = groups.length, N = groups.reduce((acc, g) => acc + g.length, 0), df = N - k;
    if (df < 1) return fail('insufficient_n', 'There are not enough values to estimate the spread within groups.');
    const means = groups.map(mean), mse = groups.reduce((acc, g, i) => acc + sumSquares(g, means[i]), 0) / df;
    const crit = qtukey(conf, k, df) / Math.SQRT2;
    const r = pairwise(groups, conf, (i, j) => {
      const se = Math.sqrt(mse * (1 / groups[i].length + 1 / groups[j].length)), diff = means[j] - means[i];
      if (!(se > 0)) return null;
      const q = Math.abs(diff) / (se / Math.SQRT2);
      return { diff, se, q, df, p: ptukeyUpper(q, k, df), ci: [diff - crit * se, diff + crit * se] };
    });
    return r.ok ? Object.assign(r, { method: 'tukey-kramer/1', name: 'Tukey-Kramer', df, mse }) : r;
  }
  /* Games-Howell: each pair with its own Welch standard error and degrees of freedom, and the studentized
     range for k groups. Needs no equal variances (the Welch's ANOVA route). */
  function gamesHowell(groups, { conf = 0.95 } = {}) {
    const k = groups.length, means = groups.map(mean), v = groups.map(g => variance(g) / g.length);
    const r = pairwise(groups, conf, (i, j) => {
      const a = v[i], b = v[j], se = Math.sqrt(a + b), diff = means[j] - means[i];
      if (!(se > 0)) return null;
      const df = (a + b) * (a + b) / (a * a / (groups[i].length - 1) + b * b / (groups[j].length - 1));
      const q = Math.abs(diff) / (se / Math.SQRT2), crit = qtukey(conf, k, df) / Math.SQRT2;
      return { diff, se, q, df, p: ptukeyUpper(q, k, df), ci: [diff - crit * se, diff + crit * se] };
    });
    return r.ok ? Object.assign(r, { method: 'games-howell/1', name: 'Games-Howell' }) : r;
  }

  /* ---------- proportions and counts ---------- */

  const isCount = v => Number.isInteger(v) && v >= 0;
  /* ln P(X = k) for X ~ Binomial(n, p). */
  function lnBinom(k, n, p) {
    if (p === 0) return k === 0 ? 0 : -Infinity;
    if (p === 1) return k === n ? 0 : -Infinity;
    return lnChoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p);
  }
  /* Solves f(u) = 0 for an increasing f by bisection on [lo, hi], widening the bracket first. */
  function bisect(f, lo = -10, hi = 10) {
    for (let i = 0; i < 60 && f(lo) > 0; i++) lo -= 10;
    for (let i = 0; i < 60 && f(hi) < 0; i++) hi += 10;
    for (let i = 0; i < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo)); i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  /* Wilson's score interval for a proportion k / n: good coverage at every n, never outside 0 to 1. */
  function wilson(k, n, { conf = 0.95 } = {}) {
    if (!isCount(k) || !isCount(n) || k > n) return fail('bad_counts', 'Counts must be whole numbers, with no more successes than trials.');
    if (n === 0) return fail('insufficient_n', 'There are no individuals to count.');
    const z = normInv(1 - (1 - conf) / 2), z2 = z * z, ph = k / n, den = 1 + z2 / n;
    const centre = (ph + z2 / (2 * n)) / den, half = z * Math.sqrt(ph * (1 - ph) / n + z2 / (4 * n * n)) / den;
    return { ok: true, method: 'wilson/1', estimate: ph, ci: [k === 0 ? 0 : Math.max(0, centre - half), k === n ? 1 : Math.min(1, centre + half)], conf, k, n };
  }

  /* Fisher's exact test of a 2 x 2 table [[a, b], [c, d]] (rows: groups; columns: yes, no), as R's fisher.test:
     the two-sided p sums every table no more probable than the one observed (relative tolerance 1e-7); the
     odds ratio is the conditional maximum-likelihood estimate with its exact interval. Each group's
     proportion has Wilson's interval, and their difference Newcombe's hybrid score interval. */
  function fisherExact(t, { alternative = 'two-sided', conf = 0.95 } = {}) {
    if (!Array.isArray(t) || t.length !== 2 || t.some(r => !Array.isArray(r) || r.length !== 2 || !r.every(isCount))) return fail('bad_counts', 'Fisher\'s exact test needs a 2 x 2 table of whole-number counts.');
    const [[a, b], [c, d]] = t;
    if (!(a + b) || !(c + d)) return fail('empty_group', 'Each group needs at least one individual.');
    if (!(a + c) || !(b + d)) return fail('one_outcome', 'Every individual had the same outcome, so there is nothing to compare.');
    const m = a + c, n = b + d, k = a + b, lo = Math.max(0, k - n), hi = Math.min(k, m), x = a;
    /* The hypergeometric terms are summed only where they matter: from the mode outward, each term from the last
       by the ratio f(s+1)/f(s) = (m-s)(k-s)/((s+1)(n-k+s+1)) e^u, stopping once a term falls below 1e-300 (p-values) or 1e-30 (odds-ratio interval) of the
       mode's (the terms fall at least geometrically past the mode). u = ln(odds ratio); u = 0 is the null. */
    const lr = (s, u) => Math.log(m - s) + Math.log(k - s) - Math.log(s + 1) - Math.log(n - k + s + 1) + u;
    const modeAt = u => { let l = lo, h = hi; while (l < h) { const mid = (l + h) >> 1; if (lr(mid, u) < 0) h = mid; else l = mid + 1; } return l; };
    const tilt = (u, cut = 1e-30) => {
      const eu = Math.exp(u), direct = eu > 0 && Number.isFinite(eu), nk = n - k;
      const r = s => (direct ? (m - s) * (k - s) / ((s + 1) * (nk + s + 1)) * eu : Math.exp(lr(s, u)));
      const s0 = modeAt(u), right = [1], left = [];
      for (let s = s0, v = 1; s < hi; s++) { v *= r(s); if (v < cut) break; right.push(v); }
      for (let s = s0 - 1, v = 1; s >= lo; s--) { v /= r(s); if (v < cut) break; left.push(v); }
      const w = left.reverse().concat(right);
      let Z = 0;
      for (let i = w.length - 1; i >= 0; i--) Z += w[i];
      return { first: s0 - left.length, w, Z };
    };
    const tail = (T, q, up) => {   /* P(S >= q) when up, else P(S <= q), under the tilted distribution T */
      let acc = 0;
      const i0 = q - T.first;
      if (up) for (let i = Math.max(0, i0); i < T.w.length; i++) acc += T.w[i];
      else for (let i = Math.min(T.w.length - 1, i0); i >= 0; i--) acc += T.w[i];
      return acc / T.Z;
    };
    const below = (u, q) => tail(tilt(u), q, false), above = (u, q) => tail(tilt(u), q, true);
    const T0 = tilt(0, 1e-320), lnTot = lnChoose(m + n, k);
    const lnPmf0 = s => lnChoose(m, s) + lnChoose(n, k - s) - lnTot;
    let p;
    if (alternative === 'less') p = tail(T0, x, false);
    else if (alternative === 'greater') p = tail(T0, x, true);
    else {
      /* two-sided (SciPy's rule, as R's fisher.test): add every table whose probability is at most the observed table's,
         with relative tolerance 1e-7. Past the mode the terms only fall, so each side is a tail from its first such table. */
      const dx = Math.exp(lnPmf0(x)) * (1 + 1e-7), mode0 = T0.first + T0.w.indexOf(1), peak = Math.exp(lnPmf0(mode0));
      let acc = 0;
      for (let i = 0; i < T0.w.length; i++) { if (peak * T0.w[i] <= dx) acc += T0.w[i]; }
      p = Math.min(1, acc / T0.Z);
    }
    /* conditional MLE: the odds ratio (as u = ln OR) whose expected a equals the observed a */
    const meanAt = u => { const T = tilt(u); let acc = 0; for (let i = 0; i < T.w.length; i++) acc += T.w[i] * (T.first + i); return acc / T.Z; };
    const or = x === lo ? 0 : x === hi ? Infinity : Math.exp(bisect(u => meanAt(u) - x));
    const upper = al => (x === hi ? Infinity : Math.exp(bisect(u => al - below(u, x))));
    const lower = al => (x === lo ? 0 : Math.exp(bisect(u => above(u, x) - al)));
    const ci = alternative === 'less' ? [0, upper(1 - conf)] : alternative === 'greater' ? [lower(1 - conf), Infinity] : [lower((1 - conf) / 2), upper((1 - conf) / 2)];
    const w1 = wilson(a, a + b, { conf }), w2 = wilson(c, c + d, { conf }), p1 = w1.estimate, p2 = w2.estimate, diff = p1 - p2;
    const diffCi = [diff - Math.sqrt((p1 - w1.ci[0]) ** 2 + (w2.ci[1] - p2) ** 2), diff + Math.sqrt((w1.ci[1] - p1) ** 2 + (p2 - w2.ci[0]) ** 2)];
    return { ok: true, method: 'fisher-exact/1', name: 'Fisher\'s exact test', how: 'exact', p, alternative, oddsRatio: or, ci, conf, sampleOddsRatio: b * c ? a * d / (b * c) : a * d ? Infinity : NaN,
      p1, p2, ci1: w1.ci, ci2: w2.ci, diff, diffCi, table: t, n: m + n };
  }

  /* Pearson's chi-square test of independence for an r x c table of counts, without continuity correction.
     Reports the smallest expected count and how many are below 5, so the caller can warn. */
  function chiSquare(t) {
    if (!Array.isArray(t) || t.length < 2 || t.some(r => !Array.isArray(r) || r.length !== t[0].length || !r.every(isCount)) || t[0].length < 2) return fail('bad_counts', 'The chi-square test needs a table of whole-number counts with at least 2 rows and 2 columns.');
    const rs = t.map(r => r.reduce((p, q) => p + q, 0)), cs = t[0].map((_, j) => t.reduce((p, r) => p + r[j], 0)), N = rs.reduce((p, q) => p + q, 0);
    if (rs.some(v => v === 0) || cs.some(v => v === 0)) return fail('empty_margin', 'A row or column of the table has no counts. Leave out the empty group or outcome.');
    let chi2 = 0, minE = Infinity, small = 0;
    const expected = t.map((r, i) => r.map((o, j) => { const e = rs[i] * cs[j] / N; chi2 += (o - e) * (o - e) / e; minE = Math.min(minE, e); if (e < 5) small++; return e; }));
    const df = (t.length - 1) * (t[0].length - 1), cells = t.length * t[0].length;
    return { ok: true, method: 'chi-square/1', name: 'Chi-square test', chi2, df, p: chi2Sf(chi2, df), expected, minExpected: minE, smallExpected: small, cells, n: N,
      cramersV: Math.sqrt(chi2 / (N * (Math.min(t.length, t[0].length) - 1))) };
  }

  /* The exact binomial test of k successes in n against probability p0, two-sided as R's binom.test. */
  function binomialTest(k, n, p0, { alternative = 'two-sided', conf = 0.95 } = {}) {
    if (!isCount(k) || !isCount(n) || k > n || n === 0) return fail('bad_counts', 'Counts must be whole numbers, with at least one individual and no more successes than individuals.');
    if (!(p0 > 0 && p0 < 1)) return fail('bad_probability', 'The expected proportion must be between 0 and 1.');
    const pmf = i => Math.exp(lnBinom(i, n, p0)), sumRange = (i, j) => { let acc = 0; for (let q = i; q <= j; q++) acc += pmf(q); return acc; };
    let p;
    if (alternative === 'less') p = sumRange(0, k);
    else if (alternative === 'greater') p = sumRange(k, n);
    else {
      const dk = pmf(k) * (1 + 1e-7), m = n * p0;
      if (k === m) p = 1;
      else if (k < m) { let y = 0; for (let i = Math.ceil(m); i <= n; i++) if (pmf(i) <= dk) y++; p = sumRange(0, k) + sumRange(n - y + 1, n); }
      else { let y = 0; for (let i = 0; i <= Math.floor(m); i++) if (pmf(i) <= dk) y++; p = sumRange(0, y - 1) + sumRange(k, n); }
      p = Math.min(1, p);
    }
    const w = wilson(k, n, { conf });
    return { ok: true, method: 'binomial-exact/1', name: 'Exact binomial test', how: 'exact', p, alternative, k, n, p0, estimate: k / n, ci: w.ci, conf };
  }

  /* McNemar's exact test for paired yes-or-no outcomes, from the 2 x 2 table of pairs [[yes-yes, yes-no],
     [no-yes, no-no]]: the exact binomial test of the discordant pairs against one half. */
  function mcnemar(t) {
    if (!Array.isArray(t) || t.length !== 2 || t.some(r => !Array.isArray(r) || r.length !== 2 || !r.every(isCount))) return fail('bad_counts', 'McNemar\'s test needs a 2 x 2 table of whole-number counts of pairs.');
    const b = t[0][1], c = t[1][0], n = b + c;
    const base = { ok: true, method: 'mcnemar-exact/1', name: 'McNemar\'s exact test', how: 'exact', b, c, discordant: n, pairs: t[0][0] + b + c + t[1][1] };
    if (!n) return Object.assign(base, { p: 1, note: 'No individual changed, so the data give no evidence of a difference.' });
    return Object.assign(base, { p: binomialTest(b, n, 0.5).p });
  }

  /* The chi-square goodness-of-fit test of observed counts against expected proportions (rescaled to sum to 1). */
  function chiSquareGof(obs, probs) {
    if (!Array.isArray(obs) || obs.length < 2 || !obs.every(isCount) || !Array.isArray(probs) || probs.length !== obs.length || !probs.every(v => v > 0)) return fail('bad_counts', 'Give a whole-number count and a positive expected share for each of at least 2 categories.');
    const N = obs.reduce((p, q) => p + q, 0), tot = probs.reduce((p, q) => p + q, 0);
    if (!N) return fail('insufficient_n', 'There are no individuals to count.');
    let chi2 = 0, minE = Infinity, small = 0;
    const expected = obs.map((o, i) => { const e = N * probs[i] / tot; chi2 += (o - e) * (o - e) / e; minE = Math.min(minE, e); if (e < 5) small++; return e; });
    const df = obs.length - 1;
    return { ok: true, method: 'chi-square-gof/1', name: 'Chi-square goodness-of-fit test', chi2, df, p: chi2Sf(chi2, df), expected, minExpected: minE, smallExpected: small, n: N };
  }

  /* Cochran's Q test for yes-or-no outcomes (0 or 1) of the same individuals (rows) under k conditions (columns). */
  function cochranQ(m) {
    if (!Array.isArray(m) || m.length < 2 || m.some(r => !Array.isArray(r) || r.length !== m[0].length || !r.every(v => v === 0 || v === 1)) || m[0].length < 2) return fail('bad_counts', 'Cochran\'s Q needs, for each individual, a 0 or 1 under each of at least 2 conditions.');
    const k = m[0].length, R = m.map(r => r.reduce((p, q) => p + q, 0)), C = m[0].map((_, j) => m.reduce((p, r) => p + r[j], 0)), N = R.reduce((p, q) => p + q, 0);
    const den = k * N - R.reduce((p, q) => p + q * q, 0);
    if (!(den > 0)) return fail('no_variation', 'Every individual had the same outcome in every condition, so there is nothing to compare.');
    const Q = (k - 1) * (k * C.reduce((p, q) => p + q * q, 0) - N * N) / den, df = k - 1;
    return { ok: true, method: 'cochran-q/1', name: 'Cochran\'s Q test', Q, df, p: chi2Sf(Q, df), n: m.length, k, proportions: C.map(v => v / m.length) };
  }

  /* ---------- smoothing for pictures ---------- */

  /* Silverman's rule of thumb for a Gaussian kernel; a bandwidth for drawing, never for a test. */
  function bandwidth(x) {
    const n = x.length, s = sd(x), iqr = quantile(x, 0.75) - quantile(x, 0.25);
    const spread = Math.min(s, iqr / 1.34) || s || Math.abs(mean(x)) || 1;
    return 0.9 * spread * Math.pow(n, -0.2);
  }
  function kde(x, at, bw) {
    if (bw === undefined) bw = bandwidth(x);
    const k = 1 / (x.length * bw * Math.sqrt(2 * Math.PI));
    return at.map(t => { let s = 0; for (const v of x) { const u = (t - v) / bw; s += Math.exp(-0.5 * u * u); } return s * k; });
  }

  const api = {
    VERSION, lnGamma, lnChoose, choose, ibeta, gammaP, gammaQ, normPdf, normCdf, normSf, normInv, tTwoSided, tSf, tCdf, tPdf, tInv, fSf, chi2Sf,
    sum, mean, variance, sd, sumSquares, quantile, median, rank, describe, differences,
    welch, studentT, oneSampleT, pairedT, mannWhitney, wilcoxon, anova, welchAnova, kruskal, brownForsythe, shapiroWilk,
    pearson, spearman, linreg, holm, bonferroni, bandwidth, kde, rng, mwuCounts,
    rmAnova, friedman, twoWayAnova, residualSS, kaplanMeier, logRank, cohenKappa, blandAltman, fourPL,
    ptukey, ptukeyUpper, qtukey, tukeyHSD, gamesHowell, gaussLegendre, integrate,
    wilson, fisherExact, chiSquare, binomialTest, mcnemar, chiSquareGof, cochranQ,
  };

  /* A test whose inputs are finite but so large or small that its arithmetic overflows (values near 1e308)
     would report NaN or Infinity as a result. Every test given to the page is checked: a result with a p value
     outside 0 to 1, a statistic or df that is NaN, or a standard error or difference that is not finite (a
     perfect correlation's t may rightly be infinite), fails with a plain message instead. */
  const OVERFLOW = 'These values are too large or too small to analyse: the calculation would overflow.';
  const bad = v => typeof v === 'number' && !Number.isFinite(v);
  const overflowed = r => r && r.ok === true && ((typeof r.p === 'number' && !(r.p >= 0 && r.p <= 1)) ||
    ['se', 'diff'].some(k => bad(r[k])) || ['t', 'F', 'chi2', 'z', 'U', 'W', 'H', 'Q', 'r', 'rho', 'slope', 'intercept', 'df'].some(k => Number.isNaN(r[k])));
  for (const k of ['welch', 'studentT', 'oneSampleT', 'pairedT', 'mannWhitney', 'wilcoxon', 'anova', 'welchAnova', 'kruskal', 'brownForsythe', 'shapiroWilk',
    'pearson', 'spearman', 'linreg', 'rmAnova', 'friedman', 'twoWayAnova', 'logRank', 'blandAltman', 'fourPL', 'tukeyHSD', 'gamesHowell']) {
    const fn = api[k];
    api[k] = function (...a) { const r = fn.apply(this, a); return overflowed(r) ? fail('overflow', OVERFLOW) : r; };
  }

  root.Stats = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
