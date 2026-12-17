// The one adapter between the LM modules and the distributions module (Boost.Math in WebAssembly,
// ../distributions/module/tally_dist.mjs). The WebAssembly file is loaded once: the first call to
// loadDist() starts it, every later call (and every caller waiting at the same time) gets the same
// promise; after it resolves, the functions are synchronous.
//   const dist = await loadDist();   // { tTwoSided(t, df), fSf(F, d1, d2), tInv(p, df), chi2Sf(x, df), normSf(x), normInv(p) }
// Bad input gives NaN. df = Infinity means the normal distribution (t and t quantile).
import { load } from '../distributions/module/tally_dist.mjs';
import { load as loadMvtModule } from '../distributions/module/tally_mvt.mjs';

let pending = null;

export function loadDist(source) {
  if (!pending) {
    pending = load(source).then(makeDist, (e) => { pending = null; throw e; }); // a failed load can be retried
  }
  return pending;
}

function makeDist(B) {
  const isNum = (x) => typeof x === 'number';
  const tTwoSided = (t, df) => {
    if (!isNum(t) || Number.isNaN(t) || !(df > 0)) return NaN;
    if (df === Infinity) return 2 * B.norm_sf(Math.abs(t));
    return 2 * B.t_sf(Math.abs(t), df);
  };
  const fSf = (f, d1, d2) => {
    if (!(d1 > 0) || !(d2 > 0) || Number.isNaN(f)) return NaN;
    if (f <= 0) return 1;
    if (f === Infinity) return 0;
    return B.f_sf(f, d1, d2);
  };
  const tInv = (p, df) => {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    if (p === 0.5) return 0;
    const upper = p > 0.5; // work in the smaller tail
    const q = upper ? 1 - p : p;
    const x = df === Infinity ? B.norm_quantile(q) : B.t_quantile(q, df);
    const v = Number.isNaN(x) ? NaN : Number.isFinite(x) ? x : -Infinity; // far tail past the largest double (as stats.js)
    return upper ? -v : v;
  };
  const fInv = (p, d1, d2) => (p > 0 && p < 1 && d1 > 0 && d2 > 0 ? B.f_quantile(p, d1, d2) : NaN);
  const chi2Sf = (x, df) => (!(df > 0) || Number.isNaN(x) ? NaN : x <= 0 ? 1 : B.chi2_sf(x, df));
  const normSf = (x) => (Number.isNaN(x) ? NaN : B.norm_sf(x));
  const normInv = (p) => (p > 0 && p < 1 ? B.norm_quantile(p) : NaN);
  return Object.freeze({ tTwoSided, fSf, fInv, tInv, chi2Sf, normSf, normInv });
}

// The studentised range, Dunnett and multivariate t functions (../distributions/module/tally_mvt.mjs),
// loaded once the same way: `createEmm({ la, dist, mvt: await loadMvt() })`.
let pendingMvt = null;
export function loadMvt(source) {
  if (!pendingMvt) pendingMvt = loadMvtModule(source).catch((e) => { pendingMvt = null; throw e; });
  return pendingMvt;
}
