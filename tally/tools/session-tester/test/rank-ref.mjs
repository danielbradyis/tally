// The Mann-Whitney p by spec TA-G1-16 and TA-G1-17, written here as an independent reference for the tester's tests
// (engine wiring 2, 19 November 2026): the exact conditional distribution of the rank sum with ties kept (doubled
// midranks, every subset of the right size counted), two-sided = twice the smaller tail, at most 1. The rank tests
// now come from the statistics engine; this is the rule it follows, checked in R 4.3.3 on the tester's datasets by the
// branch claude/tally-engine-rank-p-check (engine/results/test/rank-p-check/rank-p-check.R, 1047e472: 0.0088989,
// 5.2968e-5 and 0.0119474, equal to this enumeration and to coin's exact test on the last two). For the sizes of the
// tester's stored datasets only (it counts subsets by their sum; no Monte Carlo or normal step).
// MIT License, Copyright (c) 2026 Daniel Brady.
export function rankExactP(x, y) {
  const m = x.length, all = x.concat(y), N = all.length;
  const order = all.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r2 = new Array(N);
  for (let i = 0; i < N;) { let j = i; while (j + 1 < N && order[j + 1][0] === order[i][0]) j++; for (let k = i; k <= j; k++) r2[order[k][1]] = i + j + 2; i = j + 1; }   // 2 x midrank
  const S = r2.reduce((s, v) => s + v, 0); let w = 0; for (let i = 0; i < m; i++) w += r2[i];
  if ((m + 1) * (S + 1) > 5e7) throw new Error('rankExactP: too large for this reference');
  // f[k][s]: the number of k-subsets of the doubled ranks with sum s
  const f = Array.from({ length: m + 1 }, () => new Float64Array(S + 1)); f[0][0] = 1;
  for (const v of r2) for (let k = m; k >= 1; k--) { const a = f[k], b = f[k - 1]; for (let s = S; s >= v; s--) a[s] += b[s - v]; }
  let le = 0, ge = 0, tot = 0; f[m].forEach((c, s) => { tot += c; if (s <= w) le += c; if (s >= w) ge += c; });
  return { U: w / 2 - m * (m + 1) / 2, p: Math.min(1, 2 * Math.min(le, ge) / tot) };
}
