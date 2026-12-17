// Loader for tally_dist.wasm, Tally's distributions module (Boost.Math 1.92.0 in WebAssembly).
// MIT, Copyright (c) 2026 Daniel Brady. No eval, no generated code; a page that loads it needs
// 'wasm-unsafe-eval' in script-src and nothing wider.
// load(source): source is the wasm bytes (ArrayBuffer or typed array), a URL, or nothing
// (then the file beside this module is used: read from disk in Node, fetched in a browser).
// The result holds <family>_cdf, _sf (upper tail), _quantile and _isf (upper-tail quantile):
//   norm(x)  t(x, df)  f(x, df1, df2)  chi2(x, df)  beta(x, a, b)  gamma(x, shape, scale)
//   nct(x, df, delta)  ncchi2(x, df, lambda)  ncf(x, df1, df2, lambda)
//   binom(k, trials, p)  pois(k, mean)  nbinom(k, successes, p)  hyper(k, marked, sample, total)
// Bad input gives NaN (trials and the hypergeometric counts must be whole; total <= 1,000,000;
// Poisson mean in (0, 1e9]; negative binomial successes in (0, 1e5], p in [1e-3, 1]). why(family, ...parameters) gives a reason code for the noncentral
// families ('df_outside_domain', 'noncentrality_outside_domain') or null inside the domain.
export const FAMILIES = Object.freeze(['norm', 't', 'f', 'chi2', 'beta', 'gamma', 'nct', 'ncchi2', 'ncf',
  'binom', 'pois', 'nbinom', 'hyper']);
export const KINDS = Object.freeze(['cdf', 'sf', 'quantile', 'isf']);
// Documented domain of the noncentral families (the same numbers as in src/tally_dist.cpp).
export const DOMAIN = Object.freeze({ dfMax: 1e4, nctDeltaMax: 100, lambdaMax: 1e4 });
const CHECKED = ['nct', 'ncchi2', 'ncf'];
const REASONS = [null, 'df_outside_domain', 'noncentrality_outside_domain'];

// The module imports WASI calls that only its (unreachable) abort path uses.
const imports = { wasi_snapshot_preview1: { fd_close: () => 0, fd_write: () => 0, fd_seek: () => 0 } };

export async function load(source) {
  let instance;
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    ({ instance } = await WebAssembly.instantiate(source, imports));
  } else {
    const url = source || new URL('./tally_dist.wasm', import.meta.url);
    if (typeof process !== 'undefined' && process.versions && process.versions.node && String(url).startsWith('file:')) {
      const { readFile } = await import('node:fs/promises');
      ({ instance } = await WebAssembly.instantiate(await readFile(new URL(url)), imports));
    } else {
      // Bytes, not instantiateStreaming: works whatever content type the server gives the .wasm file.
      const res = await fetch(url);
      if (!res.ok) throw new Error('tally_dist.wasm: HTTP ' + res.status);
      ({ instance } = await WebAssembly.instantiate(await res.arrayBuffer(), imports));
    }
  }
  const x = instance.exports;
  if (x._initialize) x._initialize();
  const api = {};
  for (const f of FAMILIES) for (const k of KINDS) api[f + '_' + k] = x[f + '_' + k];
  api.why = (family, ...parameters) =>
    (CHECKED.includes(family) ? REASONS[x[family + '_check'](...parameters)] : null);
  return Object.freeze(api);
}
