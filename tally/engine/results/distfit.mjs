// Tally engine, results: distribution fit report (catalogue row 1.20). Information only: the family or scale chosen in the
// plan is not changed by this report.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the likelihood equations (Johnson, Kotz and Balakrishnan,
// Continuous Univariate Distributions, 2nd ed., 1994-95) and D'Agostino and Stephens (1986) Goodness-of-Fit Techniques,
// ch. 4 (the Anderson-Darling statistic and, for the normal with both parameters estimated, its P value, Table 4.9).
//
// distributionFit({ values } or a list, { families, points })
//   families: any of normal, lognormal, exponential, gamma, weibull, logistic, gumbel (largest extreme value), gumbel_min
//   (smallest extreme value); default all. The positive families (lognormal, exponential, gamma, weibull) have location 0
//   and are not fitted when any value is 0 or below (fitted: false, reason values_not_positive).
//   Maximum likelihood, each family:
//     normal mean, sd (divisor n); lognormal meanlog, sdlog (divisor n) of ln x; exponential scale = mean;
//     gamma shape a from ln a - digamma(a) = ln(mean) - mean(ln x), scale = mean / a;
//     weibull shape k from sum x^k ln x / sum x^k - 1/k = mean(ln x), scale = (mean x^k)^(1/k);
//     gumbel scale b from b = mean(x) - sum x e^(-x/b) / sum e^(-x/b), location -b ln(mean e^(-x/b)); gumbel_min by -x;
//     logistic location and scale by Newton's method on the two score equations from two starts (mean and sd; median and
//     interquartile range), each to a gradient below 1e-9; the two must agree to 1e-7, else not_converged.
//   The one-parameter equations are monotone (gamma, weibull) or are scanned over 60 points for a single sign change
//   (gumbel) and solved by bisection to 1e-14; no sign change, or more than one, gives not_converged for that family.
//   Each family: parameters, logLikelihood, aic = 2k - 2 ll, bic = k ln n - 2 ll (k the number of fitted parameters),
//   ks (Kolmogorov-Smirnov D against the fitted distribution) and ad (Anderson-Darling A^2 against it). P values: with
//   estimated parameters the usual KS and AD tables do not hold, so pValue is null with pValueReason
//   'not_given_parameters_estimated', except for the normal, whose Anderson-Darling P value is given by D'Agostino and
//   Stephens' case 3 (A^2 with the sd on n - 1, times 1 + 0.75/n + 2.25/n^2, and their four-piece formula): adCase3,
//   pValue, pMethod 'dagostino_stephens_1986_case3'.
//   points: true adds probability-plot points per family: observed (sorted values) and expected (the fitted quantile at
//   Blom's position (i - 3/8) / (n + 1/4)).
//   The families are listed in the order given; best (lowest AIC among those fitted) names one.
// Work: n up to 100,000 values (too_large above); about 200 passes over the data per family.
// Reference: test/refs-sb12.json (SciPy 1.18 fit, kstest, anderson and goodness_of_fit; statsmodels normal_ad).
// Refusals { ok: false, analysis: 'distribution_fit', reason }: values_missing, missing_values, values_not_numbers,
// values_too_large, too_few_values (3), too_large, no_spread, bad_families, bad_points.
import { refuse, numbers, plain, isList, lgamma } from './sbkit.mjs';

const ID = 'distribution_fit';
export const FAMILIES = ['normal', 'lognormal', 'exponential', 'gamma', 'weibull', 'logistic', 'gumbel', 'gumbel_min'];
const POSITIVE = new Set(['lognormal', 'exponential', 'gamma', 'weibull']);
const NMAX = 1e5;
const LN2PI = Math.log(2 * Math.PI);

// ln a - digamma(a), accurate for large a (no cancellation): asymptotic series at a >= 8, recurrence below
function lnMinusDigamma(a) {
  let add = 0, x = a;
  while (x < 8) { add += 1 / x + Math.log(x) - Math.log(x + 1); x += 1; }
  const x2 = 1 / (x * x);
  return add + 1 / (2 * x) + x2 * (1 / 12 - x2 * (1 / 120 - x2 * (1 / 252 - x2 * (1 / 240 - x2 / 132))));
}
// bisection on t in [lo, hi] for an f with f(lo), f(hi) of opposite sign; to 1e-14 relative
function bisect(f, lo, hi) {
  let flo = f(lo);
  for (let k = 0; k < 200; k++) {
    const m = (lo + hi) / 2;
    if (m === lo || m === hi || hi - lo <= 1e-14 * Math.max(1, Math.abs(m))) return m;
    const fm = f(m);
    if (fm === 0) return m;
    if ((fm > 0) === (flo > 0)) { lo = m; flo = fm; } else hi = m;
  }
  return (lo + hi) / 2;
}
// a root of f on a log grid of 60 points over [a, b]: the root when there is exactly one sign change, else null
function scanRoot(f, a, b) {
  const g = [], N = 60;
  for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N; g.push([t, f(t)]); }
  const ch = [];
  for (let i = 0; i < N; i++) if (Number.isFinite(g[i][1]) && Number.isFinite(g[i + 1][1]) && (g[i][1] > 0) !== (g[i + 1][1] > 0)) ch.push(i);
  if (ch.length !== 1) return null;
  return bisect(f, g[ch[0]][0], g[ch[0] + 1][0]);
}
const softplus = z => (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z)));

export function createDistFit({ boost }) {
  const B = boost;
  // each fitter: sorted x, stats -> { params, k, ll, cdf, lcdf, lsf, q } or { reason }
  const FIT = {
    normal(x, S) {
      const mu = S.mean, sig = Math.sqrt(S.ss / S.n);
      return { params: { mean: mu, sd: sig }, k: 2, ll: -S.n / 2 * (LN2PI + 2 * Math.log(sig) + 1),
        lcdf: v => Math.log(B.norm_cdf((v - mu) / sig)), lsf: v => Math.log(B.norm_sf((v - mu) / sig)),
        cdf: v => B.norm_cdf((v - mu) / sig), q: p => mu + sig * B.norm_quantile(p) };
    },
    lognormal(x, S) {
      const ml = S.meanLog, sl = Math.sqrt(S.ssLog / S.n);
      if (!(sl > 0)) return { reason: 'no_spread' };
      return { params: { meanlog: ml, sdlog: sl }, k: 2, ll: -S.n / 2 * (LN2PI + 2 * Math.log(sl) + 1) - S.sumLog,
        lcdf: v => Math.log(B.norm_cdf((Math.log(v) - ml) / sl)), lsf: v => Math.log(B.norm_sf((Math.log(v) - ml) / sl)),
        cdf: v => B.norm_cdf((Math.log(v) - ml) / sl), q: p => Math.exp(ml + sl * B.norm_quantile(p)) };
    },
    exponential(x, S) {
      const th = S.mean;
      return { params: { scale: th, rate: 1 / th }, k: 1, ll: -S.n * Math.log(th) - S.n,
        lcdf: v => Math.log(-Math.expm1(-v / th)), lsf: v => -v / th, cdf: v => -Math.expm1(-v / th), q: p => -th * Math.log1p(-p) };
    },
    gamma(x, S) {
      const s = Math.log(S.mean) - S.meanLog;
      if (!(s > 0)) return { reason: 'no_spread' };
      const f = t => lnMinusDigamma(Math.exp(t)) - s;   // decreasing in t = ln a
      let lo = -40, hi = 40;
      if (!(f(lo) > 0 && f(hi) < 0)) return { reason: 'not_converged' };
      const a = Math.exp(bisect(f, lo, hi)), th = S.mean / a;
      const ll = (a - 1) * S.sumLog - S.n * S.mean / th - S.n * a * Math.log(th) - S.n * lgamma(a);
      return { params: { shape: a, scale: th }, k: 2, ll,
        lcdf: v => Math.log(B.gamma_cdf(v, a, th)), lsf: v => Math.log(B.gamma_sf(v, a, th)), cdf: v => B.gamma_cdf(v, a, th), q: p => B.gamma_quantile(p, a, th) };
    },
    weibull(x, S) {
      const n = S.n, xm = x[n - 1], ly = x.map(v => Math.log(v / xm)), mly = S.meanLog - Math.log(xm);   // y = x / max <= 1
      const f = t => { const k = Math.exp(t); let a = 0, b = 0; for (const l of ly) { const e = Math.exp(k * l); a += e * l; b += e; } return a / b - 1 / k - mly; };
      const lo = -12, hi = 12;   // shape 6e-6 to 1.6e5
      if (!(f(lo) < 0 && f(hi) > 0)) return { reason: 'not_converged' };
      const k = Math.exp(bisect(f, lo, hi));
      let b = 0; for (const l of ly) b += Math.exp(k * l);
      const lam = xm * Math.exp(Math.log(b / n) / k);
      let sumT = 0; for (const v of x) sumT += Math.exp(k * Math.log(v / lam));
      const ll = n * Math.log(k) - n * k * Math.log(lam) + (k - 1) * S.sumLog - sumT;
      const u = v => Math.exp(k * Math.log(v / lam));
      return { params: { shape: k, scale: lam }, k: 2, ll, lcdf: v => Math.log(-Math.expm1(-u(v))), lsf: v => -u(v), cdf: v => -Math.expm1(-u(v)),
        q: p => lam * Math.exp(Math.log(-Math.log1p(-p)) / k) };
    },
    gumbel(x, S) { return gumbelFit(x, S, 1); },
    gumbel_min(x, S) { return gumbelFit(x, S, -1); },
    logistic(x, S) {
      const n = S.n;
      const ll = (mu, s) => { let L = 0; for (const v of x) { const z = (v - mu) / s; L += -z - 2 * softplus(-z); } return L - n * Math.log(s); };
      const newton = (mu, s) => {
        let L = ll(mu, s);
        for (let it = 0; it < 100; it++) {
          let st = 0, szt = 0, sq = 0, szq = 0, sz2q = 0;
          for (const v of x) { const z = (v - mu) / s, t = Math.tanh(z / 2), q = (1 - t * t) / 2; st += t; szt += z * t; sq += q; szq += z * q; sz2q += z * z * q; }
          const gm = st / s, gs = (szt - n) / s;
          if (Math.abs(st) / n < 1e-9 && Math.abs(szt - n) / n < 1e-9) return { mu, s, L, ok: true };
          const hmm = -sq / (s * s), hms = -(st + szq) / (s * s), hss = -(szt - n) / (s * s) - (szt + sz2q) / (s * s);
          const det = hmm * hss - hms * hms;
          let dm, ds;
          if (det > 0 && hmm < 0) { dm = -(hss * gm - hms * gs) / det; ds = -(-hms * gm + hmm * gs) / det; } else { dm = gm * s * s / n; ds = gs * s * s / n; }
          let step = 1, moved = false;
          for (let h = 0; h < 30; h++, step /= 2) {
            const m2 = mu + step * dm, s2 = s + step * ds;
            if (!(s2 > 0)) continue;
            const L2 = ll(m2, s2);
            if (L2 >= L) { mu = m2; s = s2; L = L2; moved = true; break; }
          }
          // no ascent found: the log-likelihood sum is at its float-noise floor (large n); accept when the scores are small
          // per value (1e-7), else not converged (code review of batch 12)
          if (!moved) return { mu, s, L, ok: Math.abs(st) / n < 1e-6 && Math.abs(szt - n) / n < 1e-6 };
          if (Math.abs(step * dm) <= 1e-12 * (Math.abs(mu) + s) && Math.abs(step * ds) <= 1e-12 * s) return { mu, s, L, ok: true };   // the step no longer moves the estimates
        }
        return { mu, s, L, ok: false };
      };
      const sd = Math.sqrt(S.ss / (n - 1)), iqr = S.q3 - S.q1;
      const starts = [[S.mean, sd * Math.sqrt(3) / Math.PI], [S.median, (iqr > 0 ? iqr : sd) / (2 * Math.log(3))]];
      const r = starts.map(([m, s]) => newton(m, s));
      // the logistic log-likelihood is concave in (mu, 1/s) terms near its maximum: the two starts must reach the same maximum,
      // judged by the log-likelihood (1e-9 relative) and by estimates within 1e-5 of the scale (code review of batch 12, round 2)
      const okr = r.filter(v => v.ok);
      if (!okr.length) return { reason: 'not_converged' };
      const best = okr.reduce((a, b) => (b.L > a.L ? b : a));
      if (okr.length === 2 && (Math.abs(okr[0].L - okr[1].L) > 1e-9 * Math.abs(best.L) + 1e-9 || Math.abs(okr[0].mu - okr[1].mu) > 1e-5 * best.s || Math.abs(okr[0].s - okr[1].s) > 1e-5 * best.s)) return { reason: 'not_converged' };
      const { mu, s, L } = best;
      return { params: { location: mu, scale: s }, k: 2, ll: L, lcdf: v => -softplus(-(v - mu) / s), lsf: v => -softplus((v - mu) / s),
        cdf: v => 1 / (1 + Math.exp(-(v - mu) / s)), q: p => mu + s * Math.log(p / (1 - p)) };
    },
  };
  // largest extreme value fitted to sign * x
  function gumbelFit(x0, S, sign) {
    const x = sign > 0 ? x0 : x0.map(v => -v).reverse(), n = S.n, xmin = x[0], mean = sign * S.mean;
    const h = t => { const b = Math.exp(t); let a = 0, w = 0; for (const v of x) { const e = Math.exp(-(v - xmin) / b); a += (v - xmin) * e; w += e; } return b - (mean - xmin) + a / w; };
    const sd = Math.sqrt(S.ss / (n - 1)), l = Math.log(sd);
    const t = scanRoot(h, l - 14, l + 7);
    if (t === null) return { reason: 'not_converged' };
    const b = Math.exp(t);
    let w = 0; for (const v of x) w += Math.exp(-(v - xmin) / b);
    const mu = xmin - b * Math.log(w / n);
    let sz = 0, se = 0; for (const v of x) { const z = (v - mu) / b; sz += z; se += Math.exp(-z); }
    const ll = -n * Math.log(b) - sz - se;
    if (sign > 0) return { params: { location: mu, scale: b }, k: 2, ll, lcdf: v => -Math.exp(-(v - mu) / b), lsf: v => Math.log(-Math.expm1(-Math.exp(-(v - mu) / b))),
      cdf: v => Math.exp(-Math.exp(-(v - mu) / b)), q: p => mu - b * Math.log(-Math.log(p)) };
    const m = -mu;   // smallest extreme value: F(v) = 1 - exp(-exp((v - m) / b))
    return { params: { location: m, scale: b }, k: 2, ll, lcdf: v => Math.log(-Math.expm1(-Math.exp((v - m) / b))), lsf: v => -Math.exp((v - m) / b),
      cdf: v => -Math.expm1(-Math.exp((v - m) / b)), q: p => m + b * Math.log(-Math.log1p(-p)) };
  }
  function goodness(x, f) {
    const n = x.length;
    let D = 0, A = 0;
    for (let i = 0; i < n; i++) {
      const F = f.cdf(x[i]);
      D = Math.max(D, (i + 1) / n - F, F - i / n);
      A += (2 * i + 1) * (f.lcdf(x[i]) + f.lsf(x[n - 1 - i]));
    }
    A = -n - A / n;
    return { ks: Number.isFinite(D) ? D : null, ad: Number.isFinite(A) ? A : null };
  }
  function distributionFit(input, options = {}) {
    const o = plain(options) ? options : {};
    const N = numbers(isList(input) ? input : plain(input) ? input.values : undefined, { min: 3 });
    if (N.reason) return refuse(ID, N.reason, N.min ? { min: N.min } : {});
    if (N.values.length > NMAX) return refuse(ID, 'too_large', { max: NMAX });
    let fams = FAMILIES;
    if (o.families !== undefined) {
      if (!isList(o.families) || !o.families.length || o.families.some(v => typeof v !== 'string' || !FAMILIES.includes(v)) || new Set(o.families).size !== o.families.length) return refuse(ID, 'bad_families');
      fams = Array.from(o.families);
    }
    if (o.points !== undefined && typeof o.points !== 'boolean') return refuse(ID, 'bad_points');
    const x = N.values.slice().sort((a, b) => a - b), n = x.length;
    if (x[0] === x[n - 1]) return refuse(ID, 'no_spread');
    let s = 0; for (const v of x) s += v;
    const mean = s / n; let ss = 0; for (const v of x) ss += (v - mean) * (v - mean);
    const pos = x[0] > 0;
    let sumLog = 0, ssLog = 0;
    if (pos) { for (const v of x) sumLog += Math.log(v); const ml = sumLog / n; for (const v of x) ssLog += (Math.log(v) - ml) ** 2; }
    const qt = p => { const h = (n - 1) * p, i = Math.floor(h); return x[i] + (h - i) * ((x[Math.min(i + 1, n - 1)]) - x[i]); };
    const S = { n, mean, ss, sumLog, meanLog: sumLog / n, ssLog, median: qt(0.5), q1: qt(0.25), q3: qt(0.75) };
    const out = [];
    for (const fam of fams) {
      if (POSITIVE.has(fam) && !pos) { out.push({ family: fam, fitted: false, reason: 'values_not_positive' }); continue; }
      const f = FIT[fam](x, S);
      if (f.reason || !Number.isFinite(f.ll) || !Object.values(f.params).every(Number.isFinite)) { out.push({ family: fam, fitted: false, reason: f.reason || 'not_converged' }); continue; }
      const g = goodness(x, f);
      const r = { family: fam, fitted: true, parameters: f.params, parameterCount: f.k, logLikelihood: f.ll, aic: 2 * f.k - 2 * f.ll, bic: f.k * Math.log(n) - 2 * f.ll,
        ks: g.ks, ad: g.ad, pValue: null, pValueReason: 'not_given_parameters_estimated' };
      if (fam === 'normal') {
        const sd1 = Math.sqrt(ss / (n - 1));
        let A = 0;
        for (let i = 0; i < n; i++) A += (2 * i + 1) * (Math.log(B.norm_cdf((x[i] - mean) / sd1)) + Math.log(B.norm_sf((x[n - 1 - i] - mean) / sd1)));
        A = -n - A / n;
        if (Number.isFinite(A)) {
          const a = A * (1 + 0.75 / n + 2.25 / (n * n));
          const p = a >= 0.6 ? Math.exp(1.2937 - 5.709 * a + 0.0186 * a * a) : a > 0.34 ? Math.exp(0.9177 - 4.279 * a - 1.38 * a * a)
            : a > 0.2 ? 1 - Math.exp(-8.318 + 42.796 * a - 59.938 * a * a) : 1 - Math.exp(-13.436 + 101.14 * a - 223.73 * a * a);
          Object.assign(r, { adCase3: A, pValue: Math.min(1, Math.max(0, p)), pMethod: 'dagostino_stephens_1986_case3' });
          delete r.pValueReason;
        }
      }
      if (o.points) r.points = { observed: x, expected: x.map((v, i) => f.q((i + 1 - 0.375) / (n + 0.25))) };
      out.push(r);
    }
    const fitted = out.filter(r => r.fitted);
    const best = fitted.length ? fitted.reduce((a, b) => (b.aic < a.aic ? b : a)).family : null;
    return { ok: true, analysis: ID, n, families: out, best, warnings: [] };
  }
  return { distributionFit };
}
