// The one adapter between the NLS module and the distributions module (Boost.Math in WebAssembly,
// ../distributions/module/tally_dist.mjs). The WebAssembly file loads once: the first loadDist() starts it,
// every later call gets the same promise. After it resolves the functions are synchronous.
//   const { tInv, fInv } = await loadDist();   // tInv(p, df): t quantile; fInv(p, d1, d2): F quantile; fSf(x, d1, d2): P(F > x)
//   chi2Sf(x, df): P(chi^2_df > x), the upper tail computed directly (no 1 - cdf), so tiny p keep their digits
// Bad input gives NaN. df = Infinity means the normal distribution (tInv). Same behaviour as stats.js
// (tInv returns -Infinity or Infinity past the largest double) and as ../lm/boost-dist.mjs.
import { load } from '../distributions/module/tally_dist.mjs';

let pending = null;

export function loadDist(source) {
  if (!pending) pending = load(source).then(makeDist, (e) => { pending = null; throw e; });
  return pending;
}

function makeDist(B) {
  const tInv = (p, df) => {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    if (p === 0.5) return 0;
    const upper = p > 0.5; // work in the smaller tail
    const q = upper ? 1 - p : p;
    const x = df === Infinity ? B.norm_quantile(q) : B.t_quantile(q, df);
    const v = Number.isNaN(x) ? NaN : Number.isFinite(x) ? x : -Infinity;
    return upper ? -v : v;
  };
  const fInv = (p, d1, d2) => (p > 0 && p < 1 && d1 > 0 && d2 > 0 ? B.f_quantile(p, d1, d2) : NaN);
  const fSf = (x, d1, d2) => (x >= 0 && d1 > 0 && d2 > 0 ? B.f_sf(x, d1, d2) : NaN);   // upper tail P(F > x)
  const chi2Sf = (x, df) => (typeof x === 'number' && typeof df === 'number' && x >= 0 && df > 0 && df < Infinity ? B.chi2_sf(x, df) : NaN);   // upper tail P(chi2 > x)
  return Object.freeze({ tInv, fInv, fSf, chi2Sf });
}
