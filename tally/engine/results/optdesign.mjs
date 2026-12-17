// Tally engine, results: A-, I- and G-optimal exact designs by exchange (catalogue row 3.21, beside the D-optimal exchange
// of doptimal.mjs).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Atkinson, Donev and Tobias (2007) Optimum
// Experimental Designs, with SAS, ch. 10 (A-, I (V)- and G-optimality; the variance function d(x) = f(x)' (X'X)^-1 f(x)) and
// ch. 12 (exchange algorithms); Cook and Nachtsheim (1980) Technometrics 22:315 (the modified Fedorov exchange); Rodriguez,
// Jones, Borror and Montgomery (2010) Technometrics 52:369 (exact G-optimal designs by exchange). No code from AlgDesign,
// skpr or any other package.
//
// optimal_design(input): input { criterion 'A' | 'I' | 'G' (required), factors: { name: levels } (the candidate set is their
//   full grid) or candidates: { name: values }, runs (default p + 5), model 'linear' | 'interaction' | 'quadratic' (default)
//   or terms ['A', 'A:B', 'A:A'] (an intercept is always in), starts (1 to 100, default 10), seed (0 to 2^32 - 1, default 1) }.
//   Criteria (M = X'X, f(x) the model row of x, N candidates):
//     A: trace(M^-1), smallest; I: the average prediction variance trace(M^-1 W), smallest, where W = E[f f'] over the box of
//     each factor's [min, max] when the candidates are the grid of factors (the region I-criterion, as standard custom-design
//     tools; regionMoments in doptimal.mjs), or W = (1/N) sum f f' over a candidate list (the average over the candidate
//     runs; iBasis tells which; job stats-g3-s3 fix round 1); G: max over the candidates of d(x), smallest.
//   Exchange (one row of the design at a time, swapped for the candidate that most improves the criterion; passes until a
//   pass gains less than 1e-9 relative, at most 100): with G = F M^-1 F' (N x N), swapping row i (candidate a) for b gives
//     d'(k) = G_kk - G_kb^2 / (1 + G_bb) + (G_ka - G_ab G_kb / (1 + G_bb))^2 / (1 - e), e = G_aa - G_ab^2 / (1 + G_bb)
//   (two Sherman-Morrison steps), and for A and I trace(M'^-1 W) follows from the same two steps with u = M^-1 f.
//   Each start is n random candidates (repeats allowed); a singular start gets a ridge of 1e-8 x the mean diagonal of M,
//   dropped when the criteria are computed for the report. The best start wins (the exact criterion of the final design).
//   Work cap: about 3e8 operations (a few seconds); the search stops at the cap with the best design so far (workCapReached: true).
//   Factor levels that differ only by rounding (0.1 and 0.3 - 0.2; zerotest.mjs nearTies) are refused; a candidate list is
//   not a set of levels, so its coordinates are taken as given (fix round 1).
//   -> design, rowIndex, criterion, value (the criterion's value), aValue = trace(M^-1), iValue (trace(M^-1 W)), iBasis,
//      gMax (max d(x)), dEfficiency = 100 det(M)^(1/p) / n, gEfficiency = 100 p / (n gMax), logDetXtX, starts, passes, seed.
import { refuse, plain, isList } from './sbkit.mjs';
import { invert } from './regkit.mjs';
import { intIn, logDetSpd, numericColumns } from './doekit.mjs';
import { numericColumnsRagged, regionMoments, traceProd } from './doptimal.mjs';
import { nearTies } from './zerotest.mjs';

const ID = 'optimal_design', MAX_CAND = 50000, MAX_CAND_G = 2000, MAX_P = 60, MAX_RUNS = 500, WORK_CAP = 3e8;   // code review, fix round 1: was 2e9 (11 s)
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const mv = (M, x) => M.map(r => dot(r, x));

export function createOptDesign({ makeRng }) {
  function optimalDesign(input) {
    const q0 = plain(input) ? input : {};
    const crit = q0.criterion;
    if (crit === undefined) return refuse(ID, 'criterion_needed');
    if (!['A', 'I', 'G'].includes(crit)) return refuse(ID, 'bad_criterion');
    let names, cand, levels = null;
    if (q0.factors !== undefined && q0.candidates !== undefined) return refuse(ID, 'give_factors_or_candidates');
    if (q0.factors !== undefined) {
      const C = numericColumnsRagged(q0.factors);
      if (C.reason) return refuse(ID, C.reason, { column: C.column });
      for (let i = 0; i < C.cols.length; i++) if (nearTies(C.cols[i])) return refuse(ID, 'levels_differ_only_by_rounding', { column: C.names[i] });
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
      // a candidate list is not a set of levels: coordinates that differ only by rounding are kept as given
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
    const N = F.length;
    if (crit === 'G' && N > MAX_CAND_G) return refuse(ID, 'too_many_candidates', { max: MAX_CAND_G });
    // work per row visit: G: N^2 + (N^2 p + p^3 after a swap); A, I: N p^2 (+ N p^2 for W u)
    const visit = crit === 'G' ? N * N * (p + 1) + p * p * p : N * p * p * (crit === 'I' ? 2 : 1) + p * p * p;
    if (visit * runs > WORK_CAP) return refuse(ID, 'too_much_work', { candidates: N, parameters: p, runs });
    const Mall = info(F, [...F.keys()], p);
    if (logDetSpd(Mall) === -Infinity) return refuse(ID, 'candidates_do_not_support_model');
    const Wi = levels ? regionMoments(levels, terms) : Mall.map(r => r.map(v => v / N));
    const W = crit === 'I' ? Wi : null;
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
        const before = critOf(crit, F, Mi, W);
        for (let i = 0; i < runs; i++) {
          work += visit;
          const bj = crit === 'G' ? bestSwapG(F, Mi, rows[i]) : bestSwapTrace(F, Mi, rows[i], W);
          if (bj < 0) continue;
          rankOne(M, F[rows[i]], -1); rankOne(M, F[bj], 1); rows[i] = bj;
          const Mn = invert(M, 1e-300);
          if (!Mn) { Mi = invert(info(F, rows, p), 1e-300); if (!Mi) break; } else Mi = Mn;
        }
        if (!Mi) break;
        const after = critOf(crit, F, Mi, W);
        if (!(after < before * (1 - 1e-9))) break;
      }
      const Me = info(F, rows, p), Mie = logDetSpd(Me) > -Infinity ? invert(Me, 1e-300) : null;
      if (!Mie) continue;
      const v = critOf(crit, F, Mie, W);
      if (!best || v < best.v * (1 - 1e-12)) best = { v, rows: rows.slice() };
    }
    if (!best) return refuse(ID, 'no_nonsingular_design_found');
    best.rows.sort((a, b) => a - b);
    const Mb = info(F, best.rows, p), Mi = invert(Mb, 1e-300), ld = logDetSpd(Mb);
    let trI = 0; for (let a = 0; a < p; a++) trI += Mi[a][a];
    let gmax = 0; for (const x of F) { const d = dot(x, mv(Mi, x)); if (d > gmax) gmax = d; }
    const iValue = traceProd(Mi, Wi);
    const value = crit === 'A' ? trI : crit === 'I' ? iValue : gmax;
    const termNames = ['(Intercept)', ...terms.map(t => t.map(i => names[i]).join(':'))];
    return { ok: true, analysis: ID, criterion: crit, factors: names, terms: termNames, runs, p, candidates: N,
      design: best.rows.map(j => cand[j].slice()), rowIndex: best.rows, value, aValue: trI, iValue, iBasis: levels ? 'region' : 'candidates', gMax: gmax,
      logDetXtX: ld, dEfficiency: 100 * Math.exp(ld / p) / runs, gEfficiency: 100 * p / (runs * gmax),
      starts: startsRun, passes: passesAll, workCapReached: capped, seed };
  }
  return { optimalDesign };
}

function critOf(crit, F, Mi, W) {
  if (crit === 'A') { let t = 0; for (let a = 0; a < Mi.length; a++) t += Mi[a][a]; return t; }
  if (crit === 'I') return traceProd(Mi, W);
  let g = 0; for (const x of F) { const d = dot(x, mv(Mi, x)); if (d > g) g = d; } return g;
}
// A and I: trace(M'^-1 W) after swapping candidate a (row i) for b, for every b; the best b improving by more than 1e-9
// relative, or -1. W null means the identity (A).
function bestSwapTrace(F, Mi, a, W) {
  const p = Mi.length, Wm = x => (W ? mv(W, x) : x);
  let t = 0;
  if (W) { for (let r = 0; r < p; r++) for (let c = 0; c < p; c++) t += Mi[r][c] * W[c][r]; } else for (let r = 0; r < p; r++) t += Mi[r][r];
  const xa = F[a], ua = mv(Mi, xa), da = dot(xa, ua), Wua = Wm(ua), aa = dot(ua, Wua);
  let bj = -1, bv = t * (1 - 1e-9);
  for (let j = 0; j < F.length; j++) {
    if (j === a) continue;
    const xb = F[j], ub = mv(Mi, xb), db = dot(xb, ub), dab = dot(xb, ua), bb = dot(ub, Wm(ub)), ab = dot(Wua, ub);
    const g = dab / (1 + db), e = da - dab * g;
    if (!(1 - e > 1e-12)) continue;
    const t2 = t - bb / (1 + db) + (aa - 2 * g * ab + g * g * bb) / (1 - e);
    if (t2 < bv) { bv = t2; bj = j; }
  }
  return bj;
}
// G: the largest d'(k) over the candidates after swapping a for b, for every b; the best b improving by more than 1e-9
// relative, or -1
function bestSwapG(F, Mi, a) {
  const N = F.length, U = F.map(x => mv(Mi, x));
  const G = (k, j) => dot(U[k], F[j]);
  const Ga = new Array(N), diag = new Array(N);
  let g0 = 0;
  for (let k = 0; k < N; k++) { Ga[k] = G(k, a); diag[k] = G(k, k); if (diag[k] > g0) g0 = diag[k]; }
  let bj = -1, bv = g0 * (1 - 1e-9);
  for (let j = 0; j < N; j++) {
    if (j === a) continue;
    const Gb = U.map(u => dot(u, F[j])), c = 1 + Gb[j], e = Ga[a] - Ga[j] * Ga[j] / c;
    if (!(1 - e > 1e-12)) continue;
    let m = 0;
    for (let k = 0; k < N && m < bv; k++) { const h = Ga[k] - Ga[j] * Gb[k] / c, d = diag[k] - Gb[k] * Gb[k] / c + h * h / (1 - e); if (d > m) m = d; }
    if (m < bv) { bv = m; bj = j; }
  }
  return bj;
}
function info(F, rows, p) {
  const M = Array.from({ length: p }, () => new Array(p).fill(0));
  for (const j of rows) rankOne(M, F[j], 1);
  return M;
}
function rankOne(M, x, s) { for (let a = 0; a < x.length; a++) for (let b = 0; b < x.length; b++) M[a][b] += s * x[a] * x[b]; }
