// Tally engine, results: matrix population models (catalogue row 18.11): Leslie (age) and Lefkovitch (stage) matrices.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Caswell (2001) Matrix Population Models, 2nd edn, chapters 4, 6
// and 9; formulas only.
//   lambda: the dominant (Perron) eigenvalue of A; w its right eigenvector (stable stage distribution, scaled to sum 1);
//   v its left eigenvector (reproductive values, scaled so the first stage is 1; when the first stage has value 0, to sum 1).
//   sensitivity s_ij = v_i w_j / <v, w> (Caswell eq. 9.10); elasticity e_ij = (a_ij / lambda) s_ij (eq. 9.29). The
//   elasticities sum to 1 (Caswell section 9.2.1; the sum is returned as a check). Entries that are 0 in A are listed as
//   structural zeros: their sensitivities are returned but are marked, as a change there is not biologically possible
//   unless that transition can occur.
//   Eigenvectors: the matrix B = A + I (same eigenvectors; its dominant eigenvalue is strictly dominant when A is irreducible,
//   whether or not A is primitive) is raised to the power 2^60 by repeated squaring with rescaling, then polished by power
//   steps; a result is given only when |A w - lambda w| <= 1e-9 lambda |w| (largest entries), else not_converged.
// Individuals (Caswell 2001 section 6.1): each { stage, fate, offspring } gives one individual's stage at t, its stage at
//   t + 1 ('dead' when it died) and its number of offspring counted in the first stage at t + 1 (post-breeding census).
//   a_ij = (number in stage j that moved to stage i) / n_j, plus mean offspring of stage j in the first row. The interval for
//   lambda resamples individuals within each stage (stratified, so each stage keeps its size; seed required, whole number 0 to
//   2^32 - 1, makeRng), B resamples (default 2000, 100 to 20000), percentile interval at `level` (default 0.95).
// createMatrixPop().matrixPopulation({ matrix | individuals, stages }, { seed, B, level })
// Refusals { ok: false, analysis: 'matrix_population', reason }: matrix_missing, row_not_a_list, not_square, missing_values,
// values_not_numbers, negative_value, values_too_large, too_large (more than 100 stages; bootstrap work over 1e9, counting up to 2000 power steps a resample), bad_name,
// duplicate_stage, stages_needed, unknown_stage, bad_offspring, stage_empty, lambda_zero, not_converged, no_overlap,
// bad_seed, seed_needed, bad_B, bad_level, interval_needs_individuals, too_few_individuals.
import { refuse, isList, fin, plain } from './sbkit.mjs';
import { readNames, seedOk } from './ecokit.mjs';
import { makeRng } from '../ranks/core.mjs';

const ID = 'matrix_population', MAX_STAGES = 100, MAX_IND = 1e6, MAX_VALUE = 1e12, MAX_WORK = 1e9;
const missing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

function mul(X, Y) {
  const n = X.length, Z = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) { const Zi = Z[i], Xi = X[i]; for (let k = 0; k < n; k++) { const a = Xi[k]; if (a === 0) continue; const Yk = Y[k]; for (let j = 0; j < n; j++) Zi[j] += a * Yk[j]; } }
  return Z;
}
const matVec = (A, x) => A.map(r => { let s = 0; for (let j = 0; j < x.length; j++) s += r[j] * x[j]; return s; });
const transpose = A => A[0].map((_, j) => A.map(r => r[j]));
const maxAbs = x => { let m = 0; for (const v of x) if (Math.abs(v) > m) m = Math.abs(v); return m; };

// dominant eigenvalue and right eigenvector (sum 1) of a non-negative square matrix, or null
export function perron(A, start) {
  const n = A.length;
  let w;
  if (start) w = start.slice();
  else {
    let B = A.map((r, i) => Float64Array.from(r, (v, j) => v + (i === j ? 1 : 0)));
    for (let k = 0; k < 60; k++) {
      B = mul(B, B);
      let m = 0; for (const r of B) for (const v of r) if (v > m) m = v;
      if (!(m > 0) || !Number.isFinite(m)) return null;
      for (const r of B) for (let j = 0; j < n; j++) r[j] /= m;
    }
    w = B.map(r => { let s = 0; for (const v of r) s += v; return s; });
  }
  let lam = 0;
  for (let it = 0; it < (start ? 2000 : 50); it++) {
    const s = w.reduce((a, b) => a + b, 0); if (!(s > 0)) return null;
    w = w.map(v => v / s);
    const Aw = matVec(A, w); lam = Aw.reduce((a, b) => a + b, 0);
    const res = maxAbs(Aw.map((v, i) => v - lam * w[i]));
    if (res <= 1e-9 * lam * maxAbs(w) && (start || it > 3)) return { lambda: lam, w };
    w = Aw.map((v, i) => v + w[i]);
  }
  return null;
}

// strongly connected classes of the life-cycle graph (reachability by Floyd-Warshall; n <= 100) and the dominant
// eigenvalue of each class: a reducible matrix whose largest eigenvalue is reached by two or more classes has no unique
// stable distribution (science review of batch 9)
function classes(A) {
  const n = A.length, R = A.map((r, i) => r.map((v, j) => v !== 0 || i === j));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (R[i][k]) for (let j = 0; j < n; j++) if (R[k][j]) R[i][j] = true;
  const seen = new Array(n).fill(false), out = [];
  for (let i = 0; i < n; i++) if (!seen[i]) { const c = []; for (let j = 0; j < n; j++) if (R[i][j] && R[j][i]) { c.push(j); seen[j] = true; } out.push(c); }
  return out;
}
function analyse(A, names) {
  const n = A.length, R = perron(A);
  if (!R) return refuse(ID, 'not_converged');
  if (!(R.lambda > 0)) return refuse(ID, 'lambda_zero');
  const cls = classes(A), reducible = cls.length > 1;
  if (reducible) {
    const top = cls.map(c => { const sub = c.map(i => c.map(j => A[i][j])); if (sub.every(r => r.every(v => v === 0))) return 0; const p = perron(sub); return p ? p.lambda : 0; })
      .filter(l => Math.abs(l - R.lambda) <= 1e-9 * R.lambda).length;
    if (top >= 2) return { ok: true, form: 'stage', stages: names, lambda: R.lambda, r: Math.log(R.lambda), reducible: true,
      stableStageDistribution: null, reproductiveValue: null, sensitivity: null, elasticity: null, reason: 'dominant_eigenvalue_repeated',
      eigenCheck: 'A w = lambda w to 1e-9 relative' };
  }
  const L = perron(transpose(A));
  if (!L || Math.abs(L.lambda - R.lambda) > 1e-8 * R.lambda) return refuse(ID, 'not_converged');
  const lam = R.lambda, w = R.w;
  let v = L.w;
  v = v[0] > 1e-15 ? v.map(x => x / L.w[0]) : v;
  const vw = v.reduce((s, x, i) => s + x * w[i], 0);
  if (!(vw > 0)) return refuse(ID, 'no_overlap');
  const S = v.map(vi => w.map(wj => vi * wj / vw)), E = S.map((r, i) => r.map((s, j) => A[i][j] * s / lam));
  const zeros = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (A[i][j] === 0) zeros.push([i + 1, j + 1]);
  let es = 0; for (const r of E) for (const e of r) es += e;
  const leslie = A.every((r, i) => r.every((x, j) => x === 0 || i === 0 || i === j + 1));
  return { ok: true, form: leslie ? 'leslie' : 'stage', stages: names, lambda: lam, r: Math.log(lam),
    stableStageDistribution: w, reproductiveValue: v, reproductiveValueScale: v === L.w ? 'sum_1' : 'first_stage_1',
    sensitivity: S, elasticity: E, elasticitySum: es, elasticityNote: 'elasticities sum to 1 (Caswell 2001, section 9.2.1)',
    structuralZeros: zeros, structuralZeroNote: 'sensitivities at structural zeros are returned but describe a transition that cannot occur',
    eigenCheck: 'A w = lambda w to 1e-9 relative', reducible, ...(reducible ? { warnings: ['reducible_matrix'] } : {}) };
}

export function createMatrixPop() {
  function readMatrix(M, q) {
    if (!isList(M) || !M.length) return refuse(ID, 'matrix_missing');
    if (M.length > MAX_STAGES) return refuse(ID, 'too_large', { stages: M.length, max: MAX_STAGES });
    const n = M.length, A = [];
    for (let i = 0; i < n; i++) {
      const r = M[i];
      if (!isList(r)) return refuse(ID, 'row_not_a_list');
      if (r.length !== n) return refuse(ID, 'not_square');
      const a = new Array(n);
      for (let j = 0; j < n; j++) {
        const x = r[j];
        if (missing(x)) return refuse(ID, 'missing_values', { row: i + 1 });
        if (!fin(x)) return refuse(ID, 'values_not_numbers', { row: i + 1 });
        if (x < 0) return refuse(ID, 'negative_value', { row: i + 1 });
        if (x > MAX_VALUE) return refuse(ID, 'values_too_large', { row: i + 1 });
        a[j] = x;
      }
      A.push(a);
    }
    const nm = readNames(ID, q.stages, n, 'stage', 'stages'); if (nm.ok === false) return nm;
    if (new Set(nm.names).size !== n) return refuse(ID, 'duplicate_stage');
    return { A, names: nm.names };
  }
  function readIndividuals(I, q) {
    if (!isList(I) || !I.length) return refuse(ID, 'individuals_missing');
    if (I.length > MAX_IND) return refuse(ID, 'too_large', { individuals: I.length, max: MAX_IND });
    if (!isList(q.stages) || !q.stages.length) return refuse(ID, 'stages_needed');
    if (q.stages.length > MAX_STAGES) return refuse(ID, 'too_large', { stages: q.stages.length, max: MAX_STAGES });
    const names = Array.from(q.stages, x => String(x));
    if (names.some(s => s === '__proto__' || s === 'dead')) return refuse(ID, 'bad_name', { what: 'stages' });
    const idx = new Map(names.map((s, i) => [s, i]));
    if (idx.size !== names.length) return refuse(ID, 'duplicate_stage');
    const n = names.length, from = new Int32Array(I.length), to = new Int32Array(I.length), off = new Float64Array(I.length);
    for (let k = 0; k < I.length; k++) {
      const r = I[k];
      if (!plain(r)) return refuse(ID, 'bad_individual', { row: k + 1 });
      const s = missing(r.stage) ? undefined : idx.get(String(r.stage));
      if (s === undefined) return refuse(ID, 'unknown_stage', { row: k + 1 });
      const f = missing(r.fate) ? undefined : String(r.fate) === 'dead' ? -1 : idx.get(String(r.fate));
      if (f === undefined) return refuse(ID, 'unknown_stage', { row: k + 1 });
      const o = r.offspring === undefined || r.offspring === null ? 0 : r.offspring;
      if (!fin(o) || o < 0 || o > MAX_VALUE) return refuse(ID, 'bad_offspring', { row: k + 1 });
      from[k] = s; to[k] = f; off[k] = o;
    }
    const byStage = Array.from({ length: n }, () => []);
    for (let k = 0; k < I.length; k++) byStage[from[k]].push(k);
    const e = byStage.findIndex(b => !b.length);
    if (e >= 0) return refuse(ID, 'stage_empty', { stage: names[e] });
    return { names, n, to, off, byStage, count: I.length };
  }
  const build = (D, pick) => {
    const A = Array.from({ length: D.n }, () => new Array(D.n).fill(0));
    for (let j = 0; j < D.n; j++) {
      const b = D.byStage[j], m = b.length;
      for (let t = 0; t < m; t++) { const k = pick ? b[pick(m)] : b[t]; if (D.to[k] >= 0) A[D.to[k]][j] += 1 / m; A[0][j] += D.off[k] / m; }
    }
    return A;
  };

  function matrixPopulation(input, options = {}) {
    const q = plain(input) ? input : isList(input) ? { matrix: input } : {}, o = plain(options) ? options : {};
    const level = o.level === undefined || o.level === null ? 0.95 : o.level;
    if (!fin(level) || level <= 0.5 || level >= 1) return refuse(ID, 'bad_level');
    if (o.seed !== undefined && o.seed !== null && !seedOk(o.seed)) return refuse(ID, 'bad_seed');
    const B = o.B === undefined || o.B === null ? 2000 : o.B;
    if (!Number.isInteger(B) || B < 100 || B > 20000) return refuse(ID, 'bad_B');
    if (q.individuals === undefined || q.individuals === null) {
      if (o.seed !== undefined && o.seed !== null) return refuse(ID, 'interval_needs_individuals');
      const M = readMatrix(q.matrix, q); if (M.ok === false) return M;
      return { ...analyse(M.A, M.names), source: 'matrix' };
    }
    const D = readIndividuals(q.individuals, q); if (D.ok === false) return D;
    const A = build(D), r = analyse(A, D.names);
    if (!r.ok) return r;
    const out = { ...r, matrix: A, source: 'individuals', individuals: D.count, stageSizes: D.byStage.map(b => b.length) };
    if (o.seed === undefined || o.seed === null) return { ...out, interval: null };
    if (D.count < 10) return refuse(ID, 'too_few_individuals', { min: 10 });
    const work = B * (D.count + 2000 * D.n * D.n);   // up to 2000 power steps per resample (code review of batch 9)
    if (work > MAX_WORK) return refuse(ID, 'too_large', { work, max: MAX_WORK });
    const rng = makeRng(o.seed), lams = new Float64Array(B);
    for (let b = 0; b < B; b++) {
      const Ab = build(D, m => rng.below(m)), p = perron(Ab, r.stableStageDistribution) || perron(Ab);
      if (!p) return refuse(ID, 'not_converged', { resample: b + 1 });
      lams[b] = p.lambda;
    }
    lams.sort();
    const qt = pr => { const h = (B - 1) * pr, lo = Math.floor(h); return lams[lo] + (h - lo) * ((lams[Math.min(lo + 1, B - 1)]) - lams[lo]); };
    return { ...out, interval: { lambda: [qt((1 - level) / 2), qt((1 + level) / 2)], level, method: 'percentile bootstrap, individuals resampled within stage',
      B, seed: o.seed, generator: 'xoshiro128** (makeRng)', quantile: 'linear interpolation (type 7)' } };
  }
  return { matrixPopulation };
}
