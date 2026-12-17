// Tally engine, results: ROUT outlier flags for one column (catalogue row 1.13). Flags only: the data are not changed; the
// summary of the values left is given beside the flags so a screen can show both.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Motulsky HJ and Brown RE (2006) Detecting outliers when fitting data
// with nonlinear regression: a new method based on robust nonlinear regression and the false discovery rate. BMC
// Bioinformatics 7:123. One column is the model y = centre (K = 1 parameter).
//
// createRout({ dist }).rout({ values } or a list, { q })
//   1. Robust fit (the paper's equation 8): the centre c minimises sum ln(1 + (r_i / RSDR)^2), r_i = x_i - c (Lorentzian,
//      that is Cauchy, loss), with RSDR = P68 * N / (N - K) (equation 1), P68 the 68.27th percentile of |r_i| (the paper does
//      not say how the percentile is interpolated; here linearly between order statistics, rank 0.6827 (N - 1) from 0, as
//      NumPy's default). Adaptive, as the paper: from the least-squares fit (the mean), RSDR is computed, c is refitted with
//      RSDR fixed (iteratively reweighted means, weights 1 / (1 + (r / RSDR)^2)), and the two steps repeat until c moves less
//      than 1e-13 (|c| + RSDR) (at most 500 outer and 500 inner steps; else not_converged).
//   2. Outliers (the paper's steps 3 and 4): residuals ranked by |r| from low (i = 1) to high (i = N); for i from
//      floor(0.70 N) to N (only the 30% furthest from the centre are tested), alpha_i = Q (N - (i - 1)) / N (equation 17),
//      t = |r_i| / RSDR (equation 18) and its two-sided P on N - K degrees of freedom; the first i with P < alpha_i is an
//      outlier, as is every value further from the centre (values tied with it in |r| are flagged with it).
//   3. The values not flagged are summarised by least squares (the paper's step 5: for a constant, the mean and the SD on
//      n - 1).
//   q: Q as a fraction, default 0.01 (Prism's default of 1%); 0 < q < 0.5.
//   Output: n, q, centre, rsdr, df, p (per value, input order; the P of every value, tested or not), flagged (row numbers from 1, input order), nFlagged,
//   kept { n, mean, sd } (sd null when one value is left), iterations.
// Work: n from 3 to 100,000 values (too_few_values, too_large). Refusals { ok: false, analysis: 'rout', reason }:
//   values_missing, missing_values, values_not_numbers, values_too_large, too_few_values, too_large, robust_spread_zero (more
//   than 68% of the residuals are 0, so RSDR is 0, or at most 1e-12 of the largest |value| or the range), not_converged, bad_q.
// Reference: test/refs-sb16.json (own Python from the paper, global search of the Lorentzian objective with SciPy). The paper's
// worked examples are curve fits (no one-column example), so no published number is compared.
import { refuse, numbers, plain, isList, mean, sd } from './sbkit.mjs';

const ID = 'rout';

// The outlier step (the paper's steps 3 and 4) on absolute residuals abs from a robust fit with scale rsdr and df = N - K:
// per-value two-sided t P values and the flags (Uint8Array, 1 = outlier). Shared with curvelik.mjs (robust curve fits, batch 22).
export function routFlag(abs, rsdr, df, q, dist) {
  const N = abs.length, p = abs.map(a => dist.tTwoSided(a / rsdr, df));
  const order = abs.map((_, i) => i).sort((a, b) => abs[a] - abs[b]);   // |r| low to high
  const flag = new Uint8Array(N);
  for (let i = Math.max(1, Math.floor(0.7 * N)); i <= N; i++) {
    const k = order[i - 1];
    if (p[k] < q * (N - (i - 1)) / N) { const r0 = abs[k]; for (let j = 0; j < N; j++) if (abs[j] >= r0) flag[j] = 1; break; }
  }
  return { p, flag };
}

export function createRout({ dist }) {
  function rout(input, options = {}) {
    const o = plain(options) ? options : {};
    const q = o.q === undefined ? 0.01 : o.q;
    if (typeof q !== 'number' || !(q > 0 && q < 0.5)) return refuse(ID, 'bad_q');
    const raw = plain(input) ? input.values : input;
    if (!isList(raw)) return refuse(ID, 'values_missing');
    if (raw.length > 1e5) return refuse(ID, 'too_large');
    const v = numbers(raw, { min: 3 }); if (v.reason) return refuse(ID, v.reason);
    const x = v.values, N = x.length, K = 1, df = N - K;
    const abs = new Float64Array(N);
    const rsdrAt = c => {
      for (let i = 0; i < N; i++) abs[i] = Math.abs(x[i] - c);
      abs.sort();
      const h = 0.6827 * (N - 1), lo = Math.floor(h), f = h - lo;
      const p68 = lo + 1 < N ? abs[lo] + f * (abs[lo + 1] - abs[lo]) : abs[lo];
      return p68 * N / (N - K);
    };
    let lo = Infinity, hi = -Infinity; for (const y of x) { if (y < lo) lo = y; if (y > hi) hi = y; }
    if (!(hi > lo)) return refuse(ID, 'robust_spread_zero');
    // RSDR at or below this is taken as 0: rounding on decimal constants (0.3 - 0.2 against 0.1) or a fit closing on a value
    // most residuals share (batch 16 review: scaled by the size of the values, not only the range, which may itself be noise)
    const tiny = 1e-12 * Math.max(Math.abs(lo), Math.abs(hi), hi - lo);
    let c = mean(x), s = 0, outer = 0, done = false;
    for (; outer < 500 && !done; outer++) {
      s = rsdrAt(c);
      if (!(s > tiny)) return refuse(ID, 'robust_spread_zero');
      let cn = c;
      for (let it = 0; it < 500; it++) {
        let sw = 0, swx = 0;
        for (let i = 0; i < N; i++) { const z = (x[i] - cn) / s, w = 1 / (1 + z * z); sw += w; swx += w * x[i]; }
        const next = swx / sw, step = Math.abs(next - cn);
        cn = next;
        if (step <= 1e-15 * (Math.abs(cn) + s)) break;
      }
      done = Math.abs(cn - c) <= 1e-13 * (Math.abs(c) + s);
      c = cn;
    }
    if (!done) return refuse(ID, 'not_converged');
    s = rsdrAt(c);
    if (!(s > tiny)) return refuse(ID, 'robust_spread_zero');
    const { p, flag } = routFlag(x.map(y => Math.abs(y - c)), s, df, q, dist);
    if (p.some(u => !Number.isFinite(u))) return refuse(ID, 'not_converged');
    const flagged = [], keep = [];
    for (let i = 0; i < N; i++) (flag[i] ? flagged.push(i + 1) : keep.push(x[i]));
    return { ok: true, analysis: ID, n: N, q, centre: c, rsdr: s, df, p, flagged, nFlagged: flagged.length,
      kept: { n: keep.length, mean: keep.length ? mean(keep) : null, sd: keep.length > 1 ? sd(keep) : null }, iterations: outer, warnings: [] };
  }
  return { rout };
}
