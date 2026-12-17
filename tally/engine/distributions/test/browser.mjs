// Runs in the test page: loads the module, times it, and leaves the result for Playwright to read.
import { load } from '../module/tally_dist.mjs';
import { bench } from './bench-core.mjs';
const res = {};
try {
  const t0 = performance.now();
  const m = await load();
  res.loadMs = +(performance.now() - t0).toFixed(2);
  res.check = m.norm_cdf(1.96);
  if (new URLSearchParams(location.search).has('bench')) res.bench = bench(m, () => performance.now());
  res.ok = true;
} catch (e) { res.ok = false; res.error = String(e); }
globalThis.__result = res;
