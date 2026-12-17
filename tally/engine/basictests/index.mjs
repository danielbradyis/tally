// Tally engine, basictests: small classical tests (STATS-LIST 1.18, 1.19, 2.13, 2.14, 8.34). Nothing in Tally loads this yet.
// MIT, Copyright (c) 2026 Daniel Brady.
//   const T = await load();   // loads the distributions module (normal, t, F, chi-square)
//   T.twoVariances(x, y, options)   T.oneVariance(x, options)   T.yuen(x, y, options)   T.zTest(x, options)
//   T.compareCorrelations(input, options)
// Every function returns { ok: true, ... } or { ok: false, test, reason }; none throws on bad input.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { createVariances } from './variances.mjs';
import { createMeans } from './means.mjs';
import { createCorrelations } from './correlations.mjs';

export async function load(source) {
  const B = await loadDist(source);
  return Object.freeze({ ...createVariances(B), ...createMeans(B), ...createCorrelations(B) });
}
