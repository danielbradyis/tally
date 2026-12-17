// The r x c search as it was before the network algorithm (branch claude/tally-consolidated, e21c979d): kept only to compare node counts and times (bench_ffh.mjs). Not used by Tally.
import { fail, isCount, logFactorial as lf } from '../core.mjs';
const REL = 1e-7;

function cleanTable(table) {
  if (!Array.isArray(table) || table.length === 0 || !Array.isArray(table[0])) fail('bad_table');
  const nc = table[0].length;
  for (const row of table) {
    if (!Array.isArray(row) || row.length !== nc) fail('bad_table');
    for (const v of row) if (!isCount(v)) fail('counts_not_whole');
  }
  const rows = table.filter((r) => r.some((v) => v > 0));
  const keep = [];
  for (let j = 0; j < nc; j++) if (rows.some((r) => r[j] > 0)) keep.push(j);
  return rows.map((r) => keep.map((j) => r[j]));
}

// balanced(n, k): the smallest possible sum of log factorials when n is split into k whole parts.
const balanced = (n, k) => { const q = Math.floor(n / k), r = n % k; return (k - r) * lf(q) + r * lf(q + 1); };
export function ffhOld(table, options = {}) {
  const { method = 'auto', budget = 5e7, B = 100000, seed = 1 } = options;
  let t = cleanTable(table);
  if (t.length < 2 || t[0].length < 2) return { p: 1, method: 'none', pObserved: 1, rows: t.length, columns: t.length ? t[0].length : 0 };
  if (t[0].length > t.length) t = t[0].map((_, j) => t.map((r) => r[j])); // fewer stages than rows
  const R = t.length, C = t[0].length;
  const rowSum = t.map((r) => r.reduce((a, b) => a + b, 0));
  const colSum = t[0].map((_, j) => t.reduce((a, r) => a + r[j], 0));
  const N = rowSum.reduce((a, b) => a + b, 0);
  const K = rowSum.reduce((a, v) => a + lf(v), 0) - lf(N); // table log P = K + sum over columns of (lf(c_j) - sum_i lf(x_ij))
  let obs = K;
  for (let j = 0; j < C; j++) { obs += lf(colSum[j]); for (let i = 0; i < R; i++) obs -= lf(t[i][j]); }
  const limit = obs + Math.log1p(REL);
  const base = { pObserved: Math.exp(obs), rows: R, columns: C, n: N };

  if (method !== 'montecarlo' && R * C <= 400) { // the search recurses once per cell
    const colLf = new Float64Array(C + 1); // sum of lf(c_j) over the columns from j on
    const colLeft = new Float64Array(C + 1);
    for (let j = C - 1; j >= 0; j--) { colLf[j] = colLf[j + 1] + lf(colSum[j]); colLeft[j] = colLeft[j + 1] + colSum[j]; }
    const rem = rowSum.slice();
    let nodes = 0, work = 0, total = 0, over = false;
    const stage = (j, acc) => {
      if (over) return;
      nodes++; work += R + C;
      if (work > budget) { over = true; return; }
      if (j === C - 1) { // last column is forced
        let lp = acc + lf(colSum[j]);
        for (let i = 0; i < R; i++) lp -= lf(rem[i]);
        if (lp <= limit) total += Math.exp(lp);
        return;
      }
      // bounds on what the remaining columns can add to acc
      let sumLfRem = 0, bal = 0, balCols = 0;
      for (let i = 0; i < R; i++) { sumLfRem += lf(rem[i]); bal += balanced(rem[i], C - j); }
      for (let q = j; q < C; q++) balCols += balanced(colSum[q], R);
      const upper = colLf[j] - Math.max(bal, balCols);
      const lower = Math.max(0, colLf[j] - sumLfRem);
      if (acc + upper <= limit) { total += Math.exp(acc + lf(colLeft[j]) - sumLfRem); return; } // every table below counts
      if (acc + lower > limit) return; // none does
      const cj = colSum[j];
      const fill = (i, left, a) => {
        if (over) return;
        if (i === R - 1) {
          if (left > rem[i]) return;
          rem[i] -= left; stage(j + 1, a - lf(left)); rem[i] += left;
          return;
        }
        let room = 0;
        for (let q = i + 1; q < R; q++) room += rem[q];
        for (let x = Math.max(0, left - room), hi = Math.min(left, rem[i]); x <= hi && !over; x++) {
          if (++work > budget) { over = true; return; }
          rem[i] -= x; fill(i + 1, left - x, a - lf(x)); rem[i] += x;
        }
      };
      fill(0, cj, acc + lf(cj));
    };
    stage(0, K);
    if (!over) return { ...base, p: Math.min(1, total), method: 'exact', nodes };
    if (method === 'exact') fail('too_large_for_exact');
  }
  return { ...base, method: 'over' };
}
