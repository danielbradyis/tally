// Complete block designs (rows are blocks, columns the conditions): Quade's test, the exact Friedman test for
// small tables, and all-pairs comparisons after Friedman (Nemenyi; Conover). Formulas: Quade (1979) JASA 74,
// 680-683, as Conover (1999) "Practical nonparametric statistics", 3rd ed., 5.8 (and R's quade.test);
// Friedman (1937); Conover (1999) 5.8 for the pairwise t after Friedman; Nemenyi (1963) and Demsar (2006)
// for the studentized-range form. Clean-room from the formulas.
import { checkNumbers, fail, midranks, hasDist, dist } from './core.mjs';

let MVT = null; // studentized range (distributions/module/tally_mvt.mjs), loaded by index.mjs load()
export async function loadMvt(source) {
  if (!MVT) MVT = await (await import('../distributions/module/tally_mvt.mjs')).load(source);
  return MVT;
}

function blocksOf(data) {
  if (!Array.isArray(data) || data.length < 2) fail('bad_input');
  const k = data[0] && data[0].length;
  if (!(k >= 2)) fail('bad_input');
  for (const row of data) { checkNumbers(row); if (row.length !== k) fail('bad_input'); }
  return { b: data.length, k, ranks: data.map((row) => midranks(row)) };
}

// Quade's test. Within-block ranks r, block weights Q = rank of the block's range; S_ij = Q_i (r_ij - (k+1)/2);
// A = sum S^2, B = sum_j (sum_i S_ij)^2 / b; F = (b - 1) B / (A - B) on k - 1 and (b - 1)(k - 1) df.
export function quade(data) {
  const { b, k, ranks } = blocksOf(data);
  const range = data.map((row) => Math.max(...row) - Math.min(...row));
  const Q = midranks(range).ranks;
  let A = 0;
  const col = new Float64Array(k);
  for (let i = 0; i < b; i++) for (let j = 0; j < k; j++) { const s = Q[i] * (ranks[i].ranks[j] - (k + 1) / 2); A += s * s; col[j] += s; }
  const B = col.reduce((a, v) => a + v * v, 0) / b;
  const df1 = k - 1, df2 = (b - 1) * (k - 1);
  // A = B (every block ranks the conditions the same way): the F ratio is 0 / 0 and the P is the exact one, the chance
  // that b blocks agree on one ranking, (1 / k!)^(b - 1) (Conover 1999, p. 374; R's quade.test)
  if (!(A > B) && B > 0) { let f = 1; for (let i = 2; i <= k; i++) f *= i; return { F: NaN, df1, df2, A, B, p: Math.pow(f, 1 - b), blocks: b, conditions: k, note: 'identical_rankings_exact_p' }; }
  const F = A > B ? (b - 1) * B / (A - B) : NaN;
  return { F, df1, df2, A, B, p: hasDist() && Number.isFinite(F) ? dist().f_sf(F, df1, df2) : NaN, blocks: b, conditions: k };
}

// Friedman statistic with R's tie correction (friedman.test).
function friedmanStat(b, k, ranks) {
  const col = new Float64Array(k);
  let tieSum = 0;
  for (const r of ranks) { for (let j = 0; j < k; j++) col[j] += r.ranks[j]; for (const t of r.ties) tieSum += t ** 3 - t; }
  let ss = 0;
  for (let j = 0; j < k; j++) ss += (col[j] - b * (k + 1) / 2) ** 2;
  const denom = b * k * (k + 1) - tieSum / (k - 1);
  return { chi2: denom > 0 ? 12 * ss / denom : NaN, rankSums: Array.from(col) };
}

// Distinct orderings of a multiset of whole numbers (each with its count).
function distinctPerms(vals) {
  const sorted = vals.slice().sort((a, b) => a - b), out = [], cur = [], used = new Uint8Array(sorted.length);
  const walk = () => {
    if (cur.length === sorted.length) { out.push(cur.slice()); return; }
    for (let i = 0; i < sorted.length; i++) {
      if (used[i] || (i > 0 && sorted[i] === sorted[i - 1] && !used[i - 1])) continue;
      used[i] = 1; cur.push(sorted[i]); walk(); cur.pop(); used[i] = 0;
    }
  };
  walk();
  return out;
}

// Friedman test with the exact permutation P (ranks permuted within each block, ties kept as midranks), for
// small tables; the chi-squared P is also given. The joint distribution of the column rank sums is symmetric
// in the columns, so it is carried as sorted vectors (doubled ranks, whole numbers) block by block.
// options: { limit = 3e6 } work budget (states times orderings, about 1 microsecond each); above it 'too_large_for_exact'.
export function friedmanExact(data, options = {}) {
  const { limit = 3e6 } = options;
  const { b, k, ranks } = blocksOf(data);
  const { chi2, rankSums } = friedmanStat(b, k, ranks);
  let states = new Map([[new Array(k).fill(0).join(','), 1]]);
  let work = 0;
  const fact = (m) => { let f = 1; for (let i = 2; i <= m; i++) f *= i; return f; };
  for (const r of ranks) { // orderings per block, k! / prod(t!), checked before any is listed
    let count = fact(k);
    for (const t of r.ties) count /= fact(t);
    if (work + states.size * count > limit) fail('too_large_for_exact');
    const perms = distinctPerms(Array.from(r.ranks, (v) => Math.round(2 * v)));
    const w = 1 / perms.length, next = new Map();
    work += states.size * perms.length;
    if (work > limit || states.size > 5e6) fail('too_large_for_exact');
    for (const [key, p] of states) {
      const s = key.split(',').map(Number);
      for (const q of perms) {
        const v = s.map((x, j) => x + q[j]).sort((a, c) => a - c).join(',');
        next.set(v, (next.get(v) || 0) + p * w);
      }
    }
    states = next;
  }
  // order statistic: sum of squared doubled rank sums (the tie correction is the same for every permutation)
  const obs = rankSums.reduce((a, v) => a + Math.round(2 * v) ** 2, 0);
  let p = 0;
  for (const [key, pr] of states) {
    const ss = key.split(',').reduce((a, v) => a + Number(v) ** 2, 0);
    if (ss >= obs) p += pr; // whole numbers: exact comparison
  }
  return {
    chi2, df: k - 1, rankSums, blocks: b, conditions: k, method: 'exact', p: Math.min(1, p),
    pChi2: hasDist() && Number.isFinite(chi2) ? dist().chi2_sf(chi2, k - 1) : NaN,
  };
}

// Holm and Bonferroni adjustments of a list of P values.
function adjust(ps, how) {
  const m = ps.length;
  if (how === 'none') return ps.slice();
  if (how === 'bonferroni') return ps.map((p) => Math.min(1, p * m));
  if (how === 'holm') {
    const idx = ps.map((_, i) => i).sort((a, c) => ps[a] - ps[c]), out = new Array(m);
    let run = 0;
    idx.forEach((i, r) => { run = Math.max(run, Math.min(1, (m - r) * ps[i])); out[i] = run; });
    return out;
  }
  return fail('bad_adjust');
}

// All pairs of conditions after a Friedman test.
// method 'nemenyi': studentized range q = sqrt(2) |R_i - R_j| / sqrt(b k (k+1) / 6) = |R_i - R_j| / sqrt(b k (k+1) / 12)
//   on rank sums R, P from the
//   studentized range with k means and infinite df (no tie correction, as PMCMRplus frdAllPairsNemenyiTest).
// method 'conover': t = |R_i - R_j| / sqrt(2 (b A - sum R_j^2) / ((b - 1)(k - 1))), A = sum of squared ranks,
//   df = (b - 1)(k - 1); adjust 'single-step' (studentized range of t * sqrt(2), the default), 'holm',
//   'bonferroni' or 'none' (two-sided t).
// Needs await load() (distributions and the studentized range).
export function friedmanPosthoc(data, options = {}) {
  const { method = 'nemenyi', adjust: how = 'single-step' } = options, mvt = MVT;
  const { b, k, ranks } = blocksOf(data);
  if (!mvt) fail('studentized_range_not_loaded');
  const R = new Float64Array(k);
  let A = 0;
  for (const r of ranks) for (let j = 0; j < k; j++) { R[j] += r.ranks[j]; A += r.ranks[j] ** 2; }
  const pairs = [];
  if (method === 'nemenyi') {
    const se = Math.sqrt(b * k * (k + 1) / 12);
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const q = Math.abs(R[i] - R[j]) / se; // the studentized range statistic itself (Demsar's q_alpha is q / sqrt(2))
      pairs.push({ i, j, diff: R[i] - R[j], statistic: q, p: Math.min(1, mvt.tukey_sf(q, k, Infinity)) });
    }
    return { method, adjust: 'single-step', rankSums: Array.from(R), blocks: b, conditions: k, df: Infinity, pairs };
  }
  if (method !== 'conover') fail('bad_method');
  const df = (b - 1) * (k - 1), ssR = R.reduce((a, v) => a + v * v, 0);
  const se = Math.sqrt(2 * (b * A - ssR) / df);
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
    const t = se > 0 ? (R[i] - R[j]) / se : R[i] === R[j] ? NaN : (R[i] - R[j]) * Infinity; // no spread left: -+Infinity, P 0 (as PMCMRplus)
    pairs.push({ i, j, diff: R[i] - R[j], statistic: t });
  }
  if (how === 'single-step' && pairs.length > 66) fail('too_large'); // about 17 ms a pair (finite df): k <= 12; use 'holm'
  if (how === 'single-step') for (const p of pairs) p.p = Math.min(1, mvt.tukey_sf(Math.abs(p.statistic) * Math.SQRT2, k, df));
  else {
    const raw = pairs.map((p) => Math.min(1, 2 * dist().t_sf(Math.abs(p.statistic), df)));
    adjust(raw, how).forEach((v, n) => { pairs[n].p = v; pairs[n].pRaw = raw[n]; });
  }
  return { method, adjust: how, rankSums: Array.from(R), blocks: b, conditions: k, df, pairs };
}
