// Tally engine, results: D-optimal designs by the modified Fedorov exchange (catalogue row 3.21).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Fedorov (1972) Theory of Optimal Experiments;
// Cook and Nachtsheim (1980) Technometrics 22:315 (the modified exchange: each design row in turn swapped for its best
// candidate); Atkinson and Donev (1992) Optimum Experimental Designs, ch. 11 and 15 (the variance function and the
// determinant ratio of an exchange). No code from AlgDesign or any other package.
//
// d_optimal_design(input, options): input { factors: { name: levels } (the candidate set is their full grid) or
//   candidates: { name: values } (one candidate per row), runs (default p + 5), model 'linear' | 'interaction' |
//   'quadratic' (default) or terms ['A', 'A:B', 'A:A'] (an intercept is always in), starts (1 to 100, default 10),
//   seed (0 to 2^32 - 1, default 1) }.
//   Exchange: for row i of the design, d(j) = x_j' M^-1 x_j and d(i, j) = x_i' M^-1 x_j; swapping i for candidate j
//   multiplies det(M) by 1 + d(j) - d(i) - d(i) d(j) + d(i, j)^2 (M = X'X). A pass visits every row; passes stop when a pass
//   gains less than 1e-9 relative in det(M), or after 100 passes. Each start is n random candidates (repeats allowed); a
//   singular start is helped by a ridge of 1e-8 times the mean diagonal, dropped when det(M) is computed for the report.
//   Work cap: candidates x p^2 + p^3 operations per row visit, at most 2e9 in all (about 3 s); the search stops at the cap with the best
//   design so far (workCapReached: true). A single pass over the cap is refused (too_much_work).
//   -> design (rows of factor settings), rowIndex (candidate rows), logDetXtX, dEfficiency = 100 det(X'X)^(1/p) / n,
//      aValue = trace((X'X)^-1) p / n ... see the returned fields; iValue = the average prediction variance trace(W (X'X)^-1):
//      for factors (a grid), W = E[f(x) f(x)'] over x uniform on the box of each factor's [min, max] (regionMoments); for a
//      candidate list, W = the mean of f f' over the candidates (iBasis 'region' or 'candidates'; job stats-g3-s3 fix
//      round 1); starts run, passes, seed.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { invert } from './regkit.mjs';
import { intIn, logDetSpd, numericColumns } from './doekit.mjs';

const ID = 'd_optimal_design', MAX_CAND = 50000, MAX_P = 60, MAX_RUNS = 500, WORK_CAP = 2e9;

export function createDOptimal({ makeRng }) {
  function dOptimal(input) {
    const q0 = plain(input) ? input : {};
    let names, cand, levels = null;
    if (q0.factors !== undefined && q0.candidates !== undefined) return refuse(ID, 'give_factors_or_candidates');
    if (q0.factors !== undefined) {
      const C = numericColumnsRagged(q0.factors);
      if (C.reason) return refuse(ID, C.reason, { column: C.column });
      names = C.names; levels = C.cols;
      let size = 1; for (const l of C.cols) size *= l.length;
      if (size > MAX_CAND) return refuse(ID, 'too_many_candidates', { max: MAX_CAND });
      cand = [[]];
      for (const l of C.cols) cand = cand.flatMap(r => l.map(v => [...r, v]));
    } else if (q0.candidates !== undefined) {
      const C = numericColumns(q0.candidates, 'candidates', 30);
      if (C.reason) return refuse(ID, C.reason, { column: C.column });
      if (C.n > MAX_CAND) return refuse(ID, 'too_many_candidates', { max: MAX_CAND });
      if (C.names.some(nm => nm === '' || nm.includes(':'))) return refuse(ID, 'bad_name', { column: 'candidates' });
      if (C.cols.some(c => c.some(v => Math.abs(v) > 1e6))) return refuse(ID, 'values_too_large', { column: 'candidates' });
      names = C.names; cand = Array.from({ length: C.n }, (_, i) => C.cols.map(c => c[i]));
    } else return refuse(ID, 'factors_needed');
    const k = names.length;
    let terms;
    const model = q0.terms !== undefined ? null : q0.model === undefined ? 'quadratic' : q0.model;
    if (model !== null) {
      if (!['linear', 'interaction', 'quadratic'].includes(model)) return refuse(ID, 'bad_model');
      terms = names.map((_, i) => [i]);
      if (model !== 'linear') for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) terms.push([i, j]);
      if (model === 'quadratic') for (let i = 0; i < k; i++) if (new Set(cand.map(r => r[i])).size >= 3) terms.push([i, i]);
    } else {
      if (!isList(q0.terms) || !q0.terms.length || q0.terms.length > MAX_P) return refuse(ID, 'bad_terms');
      const at = new Map(names.map((n, i) => [n, i]));
      terms = [];
      for (const t of q0.terms) {
        if (typeof t !== 'string') return refuse(ID, 'bad_terms');
        const idx = t.split(':').map(s => at.get(s));
        if (idx.some(v => v === undefined)) return refuse(ID, 'unknown_factor_in_term', { term: t.slice(0, 100) });
        terms.push(idx);
      }
    }
    const p = terms.length + 1;
    if (p > MAX_P) return refuse(ID, 'too_many_terms', { max: MAX_P - 1 });
    const runs = intIn(q0.runs, 1, MAX_RUNS, Math.min(MAX_RUNS, p + 5));
    if (runs === null) return refuse(ID, 'bad_runs');
    if (runs < p) return refuse(ID, 'too_few_runs', { needed: p });
    const starts = intIn(q0.starts, 1, 100, 10);
    if (starts === null) return refuse(ID, 'bad_starts');
    const seed = q0.seed === undefined ? 1 : q0.seed;
    if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) return refuse(ID, 'bad_seed');
    const F = cand.map(r => [1, ...terms.map(t => t.reduce((s, i) => s * r[i], 1))]);
    const N = F.length, visit = N * p * p + p * p * p;
    if (visit * runs > WORK_CAP) return refuse(ID, 'too_much_work', { candidates: N, parameters: p, runs });
    // the candidate set must support the model at all
    const Mall = info(F, [...F.keys()], p);
    if (logDetSpd(Mall) === -Infinity) return refuse(ID, 'candidates_do_not_support_model');
    const rng = makeRng(seed);
    let work = 0, capped = false, best = null, passesAll = 0, startsRun = 0;
    for (let s = 0; s < starts && !capped; s++) {
      startsRun++;
      const rows = Array.from({ length: runs }, () => rng.below(N));
      const M = info(F, rows, p);
      let tr = 0; for (let a = 0; a < p; a++) tr += M[a][a];
      const ridge = 1e-8 * tr / p;
      for (let a = 0; a < p; a++) M[a][a] += ridge;
      let Mi = invert(M, 1e-300);
      if (!Mi) continue;
      for (let pass = 0; pass < 100; pass++) {
        if (work + visit * runs > WORK_CAP) { capped = true; break; }
        passesAll++;
        let gain = 1;
        for (let i = 0; i < runs; i++) {
          work += visit;
          const xi = F[rows[i]], u = mv(Mi, xi), di = dot(xi, u);
          let bj = -1, bd = 1 + 1e-9;
          for (let j = 0; j < N; j++) {
            const xj = F[j], dij = dot(xj, u), w = mv(Mi, xj), dj = dot(xj, w);
            const r = 1 + dj - di - di * dj + dij * dij;
            if (r > bd) { bd = r; bj = j; }
          }
          if (bj < 0) continue;
          rows[i] = bj; gain *= bd;
          // rank-two update by recomputing the inverse from the updated M (p small; exact, no drift)
          rankOne(M, xi, -1); rankOne(M, F[bj], 1);
          const Mn = invert(M, 1e-300);
          if (!Mn) { Mi = invert(info(F, rows, p), 1e-300); if (!Mi) break; } else Mi = Mn;
        }
        if (!(gain > 1 + 1e-9)) break;
      }
      const ld = logDetSpd(info(F, rows, p));
      if (ld > -Infinity && (!best || ld > best.ld + 1e-12 * Math.abs(best.ld))) best = { ld, rows: rows.slice() };
    }
    if (!best) return refuse(ID, 'no_nonsingular_design_found');
    best.rows.sort((a, b) => a - b);
    const Mb = info(F, best.rows, p), Mi = invert(Mb, 1e-300);
    let trI = 0; for (let a = 0; a < p; a++) trI += Mi[a][a];
    let gmax = 0, dsum = 0; for (const x of F) { const d0 = dot(x, mv(Mi, x)), d = d0 * runs; dsum += d0; if (d > gmax) gmax = d; }
    const iValue = levels ? traceProd(Mi, regionMoments(levels, terms)) : dsum / N;
    const termNames = ['(Intercept)', ...terms.map(t => t.map(i => names[i]).join(':'))];
    return { ok: true, analysis: ID, factors: names, terms: termNames, runs, p, candidates: N,
      design: best.rows.map(j => cand[j].slice()), rowIndex: best.rows, logDetXtX: best.ld,
      dEfficiency: 100 * Math.exp(best.ld / p) / runs, aValue: runs * trI / p, aTrace: trI, iValue, iBasis: levels ? 'region' : 'candidates', gEfficiency: 100 * p / gmax,
      starts: startsRun, passes: passesAll, workCapReached: capped, seed };
  }
  return { dOptimal };
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const mv = (M, x) => M.map(r => dot(r, x));
function info(F, rows, p) {
  const M = Array.from({ length: p }, () => new Array(p).fill(0));
  for (const j of rows) rankOne(M, F[j], 1);
  return M;
}
function rankOne(M, x, s) { for (let a = 0; a < x.length; a++) for (let b = 0; b < x.length; b++) M[a][b] += s * x[a] * x[b]; }
// W = E[f(x) f(x)'] for x uniform over the box [min, max] of each factor, factors independent: the entry for terms s and t
// is the product over factors of E[x^e] = (hi^(e+1) - lo^(e+1)) / ((e + 1)(hi - lo)), e the factor's power in s times t
// (on [-1, 1]: 1, 0, 1/3, 0, 1/5). terms: lists of factor indices (the intercept is added first).
export function regionMoments(levels, terms) {
  const lo = levels.map(l => Math.min(...l)), hi = levels.map(l => Math.max(...l));
  const mom = (i, e) => { if (e === 0) return 1; const a = lo[i], b = hi[i]; return (b ** (e + 1) - a ** (e + 1)) / ((e + 1) * (b - a)); };
  const T = [[], ...terms], p = T.length;
  const W = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let s = 0; s < p; s++) for (let t = s; t < p; t++) {
    const e = new Array(levels.length).fill(0);
    for (const i of T[s]) e[i]++; for (const i of T[t]) e[i]++;
    let v = 1; for (let i = 0; i < e.length; i++) v *= mom(i, e[i]);
    W[s][t] = W[t][s] = v;
  }
  return W;
}
export function traceProd(A, B) { let t = 0; for (let a = 0; a < A.length; a++) for (let b = 0; b < A.length; b++) t += A[a][b] * B[b][a]; return t; }
// { name: levels } with any lengths (2 to 100 distinct finite levels each)
export function numericColumnsRagged(rec) {
  if (!plain(rec)) return { reason: 'factors_missing', column: 'factors' };
  const names = Object.keys(rec);
  if (!names.length) return { reason: 'factors_missing', column: 'factors' };
  if (names.length > 20) return { reason: 'too_many_columns', column: 'factors', max: 20 };
  const cols = [];
  for (const k of names) {
    if (k === '__proto__' || k === '' || k.length > 100 || k.includes(':')) return { reason: 'bad_name', column: 'factors' };
    const v = rec[k];
    if (!isList(v)) return { reason: 'values_missing', column: k };
    const a = [...new Set(Array.from(v))];
    if (a.some(x => !fin(x) || Math.abs(x) > 1e6)) return { reason: 'values_not_numbers', column: k };
    if (a.length < 2 || a.length > 100) return { reason: 'bad_levels', column: k };
    cols.push(a);
  }
  return { names, cols };
}
