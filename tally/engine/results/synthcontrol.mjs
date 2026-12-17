// Tally engine, results: synthetic control (catalogue row 9.5).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Abadie, Diamond and Hainmueller (2010) JASA 105:493 (donor weights
// w >= 0 summing to 1 that best reproduce the treated unit before treatment; the gap series; placebo-in-space inference by
// the ratio of post- to pre-treatment root mean squared prediction error, the treated unit's rank among all units) and
// Abadie (2021) J Econ Lit 59:391 (fitting on the pre-treatment outcomes).
//
// syntheticControl({ units, outcomes, treated, prePeriods, periods }, { placebo })
//   outcomes: one row per unit, one column per period (all rows the same length, at least prePeriods + 1); units: their
//   names (default 'unit 1', ...; strings, not '__proto__'); treated: the treated unit's name; prePeriods: the number of
//   periods before treatment (at least 2); periods: optional labels for the columns.
//   Weights minimise sum over pre-periods of (treated - donors w)^2 subject to w >= 0, sum w = 1 (every pre-period weighted
//   equally; covariates are not taken), by an exact active-set solver on the normal equations with a ridge of 1e-10 of the
//   mean diagonal (so that when donors outnumber pre-periods the weights are the stable choice). Optimal when every
//   multiplier is at least -1e-15 of the largest gradient component (scale-free; -1e-9 before fix round 1).
//   Returns: weights per donor, the synthetic and gap series over every period, preRmspe, postRmspe, their ratio and the
//   mean post-treatment gap. placebo (default true): each donor in turn treated as treated, the rest of the donors (not the
//   treated unit) as its pool; each unit's ratio; the treated unit's rank = the number of units (itself included) whose
//   ratio is at least its own (1 = largest; a tie counts against the treated unit, as Abadie et al. 2010); P = rank / units.
// Needs at least 2 donors. Work: up to 100 units and 5,000 periods (too_large); every fit is capped at 50 x units
// active-set steps (not_converged, naming the unit).
// Covariates and data-driven predictor weights (statistics batch 23, 9 Dec 2026; Abadie, Diamond and Hainmueller 2010,
// section 2.3; Abadie and Gardeazabal 2003): input covariates { name: one value per unit } (at most 20). The predictors
// are the covariates plus, by option outcomePredictors, 'mean' (default: the mean pre-period outcome), 'none', or a list
// of pre-period column numbers (0-based) whose outcomes are predictors. Each predictor row is centred on its mean and
// divided by its standard deviation over all units (n - 1; as Synth), so the result does not depend on units (centring
// leaves the fit unchanged, as W sums to 1, but sets the ridge's scale). For a diagonal V >= 0, sum V = 1,
// W*(V) minimises (X1 - X0 W)' V (X1 - X0 W) over the simplex (the active-set solver above, ridge 1e-10 of the mean
// diagonal of X0' V X0, so a non-unique W is the stable one; the -1e-15 multiplier test makes W the inner optimum even
// where a predictor weight near 1e-10 competes with the ridge); V minimises the pre-period outcome MSPE of W*(V) (the nested problem).
// The outer search: V = softmax(theta), Nelder-Mead (coefficients 1, 2, 0.5, 0.5; initial step 1) from the equal weights,
// then from each predictor given weight e^2 and e^4 against 1 for the others (each run given budget / (2 x starts)),
// then the two best runs restarted (step 0.5) until they stop improving, and last the K vertices V = e_r (one predictor
// alone, where W is the ridge-stable match of that predictor; softmax never reaches a vertex), all within 60% of the
// budget; the rest polishes the best V in the parametrisation V = theta^2 / sum theta^2 (Nelder-Mead, step 0.2,
// restarted until it stops improving), which reaches weights near 0; the evaluation
// budget of phases 1 and 2 is min(3000, 200 x predictors) per fit (a fit whose budget runs out keeps its best V, reported
// with evaluations and budgetReached). Phase 3 (fix round 1, its own budget): every near-vertex V = (1 - eps) e_r + eps e_s
// (r != s, eps = 1e-1 ... 1e-12; optima with a weight near 1e-8 are common and valid) and (fix round 3) 20 x predictors
// seeded random V (log weights uniform over 28 e-folds; the same seed every fit); the best V so far, the best of each
// pair and the random V are ranked, one per distinct loss, and the 6 best each scanned one predictor at a time (its
// weight 0 and 10^-14 ... 10^1 times the largest other in steps of 10^0.5, then refined; at most 3 sweeps: the optimum
// often sits in a narrow valley where weights near the ridge's scale decide W, which a scan crosses and Nelder-Mead
// from afar misses) and then searched by Nelder-Mead (step 2) in phi_j = log(V_j / V_r) relative to their
// largest predictor r (150 x predictors evaluations each), and the best polished in theta^2 (step half the square root
// of its smallest weight, 450 x predictors); each restarted until it stops improving. The problem is not convex: V is a
// best found, not a proved optimum (as Synth); a global reference (make_refs_sb23fix.py: differential evolution and
// multistart; make_refs_sb23fuzz.py adds 2,000 random starts and coordinate scans) is matched at 1e-3 for every fit of
// the test data (31 data sets, each in four unit systems: the predictors are standardised, so the search sees the same
// numbers up to rounding in any units). Placebo fits run the same search per placebo unit.
// Work cap before any fit: fits x (most evaluations of a fit, all phases) x (donors^2 x predictors + donors^3 / 6) <=
// 2e8 (too_large; one fit, placebo false, is a units-th of the work; before fix round 1: budget only, 3e8; fix round 3
// counts the random V and the scans, so the largest allowed placebo runs are now 20 units with 2 predictors, 14 with 5,
// 11 with 8; each under about 0.6 s alone (4 to 9 times faster) since the speed-up of 10 Dec 2026, which reuses the work buffers and changes no result). Returns predictorWeights (V), balance (treated, synthetic, donor mean per predictor in the user's units),
// evaluations, and the outcome results as above. Refusals added: bad_covariates (name), covariate_missing (name, row),
// constant_covariate (name; constant up to rounding over the units), bad_outcome_predictors, too_many_predictors.
// Reference: test/refs-sb14.json (make_refs_sb14.py: SciPy SLSQP polished by the KKT equations on its support).
// Refusals { ok: false, analysis: 'synthetic_control', reason }: outcomes_missing, bad_outcomes (row), missing_values,
// values_not_numbers, values_too_large, too_few_units, too_large, bad_units, duplicate_units, treated_missing,
// bad_pre_periods, too_few_post_periods, bad_periods, bad_placebo, not_converged, no_pre_fit (and the covariate reasons above).
import { refuse, isList, plain, fin, MAX_SIZE } from './sbkit.mjs';
import { nearConstant } from './zerotest.mjs';

const ID = 'synthetic_control';
// phase 3 of the V search (fix round 1): the near-vertex weights tried per ordered predictor pair, the polish budget per
// predictor for each of the PICK best candidates
const EPS = [1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8, 1e-9, 1e-10, 1e-11, 1e-12], POLISH = 150, PICK = 6;
// fix round 3: RAND x predictors seeded random V (log weights uniform over 28 e-folds) join the candidates; each of the
// PICK candidates is first scanned one predictor at a time over GRID (0 and 10^-14 ... 10^1 times the largest other weight,
// then 6 refinements), at most SWEEPS times
const RAND = 20, SWEEPS = 3, GRID = 1 + 31 + 6;

// min 0.5 w'Qw - c'w subject to w >= 0, sum w = 1; Q symmetric positive definite (J x J arrays, or a function (a, b) ->
// Q_ab, batch 23, so a low-rank Q is never formed) -> { w } or null
// w0 (optional): a feasible start (a previous solution; batch 23 warm start), its support the first free set
let buf = null;   // simplexQp's work buffers (it never calls itself, and never yields)
export function simplexQp(Q, c, maxSteps, w0 = null) {
  const J = c.length, qf = typeof Q === 'function' ? Q : (a, b) => Q[a][b];
  let gmax = 0; for (const v of c) gmax = Math.max(gmax, Math.abs(v));
  const w = new Float64Array(J);
  // the free set as a flag per donor; F (below) lists it in ascending order. Work buffers are allocated once per call
  // (module-wide, reused by every call; speed, 10 Dec 2026: the same arithmetic in the same order as cholesky / cholSolve
  // in sb10kit.mjs, so every result is bit for bit unchanged)
  if (!buf || buf.J < J) buf = { J, F: new Int32Array(J), A: new Float64Array(J * J), L: new Float64Array(J * J),
    qc: new Float64Array(J), q1: new Float64Array(J), z: new Float64Array(J), g: new Float64Array(J) };
  const inF = new Uint8Array(J), { F, A, L, qc, q1, z, g } = buf;
  let nF = 0;
  if (w0) { for (let j = 0; j < J; j++) if (w0[j] > 0) { w[j] = w0[j]; inF[j] = 1; } }
  else {
    // start at the best single donor
    let best = 0, bv = Infinity;
    for (let j = 0; j < J; j++) { const v = 0.5 * qf(j, j) - c[j]; if (v < bv) { bv = v; best = j; } }
    w[best] = 1;
    inF[best] = 1;
  }
  // L L' = Q over the free set (row-major, n x n), false when not positive definite (as sb10kit cholesky)
  const factor = n => {
    for (let i = 0; i < n; i++) {
      const oi = i * n;
      for (let j = 0; j <= i; j++) {
        const oj = j * n; let s = A[oi + j];
        for (let k = 0; k < j; k++) s -= L[oi + k] * L[oj + k];
        if (i === j) { if (!(s > 1e-13 * Math.abs(A[oi + i])) || !Number.isFinite(s)) return false; L[oi + i] = Math.sqrt(s); }
        else L[oi + j] = s / L[oj + j];
      }
    }
    return true;
  };
  // y = (L L')^-1 b in place (as sb10kit cholSolve)
  const solve = (y, n) => {
    for (let i = 0; i < n; i++) { let s = y[i]; const oi = i * n; for (let k = 0; k < i; k++) s -= L[oi + k] * y[k]; y[i] = s / L[oi + i]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * y[k]; y[i] = s / L[i * n + i]; }
  };
  const solveFree = () => {
    nF = 0; for (let j = 0; j < J; j++) if (inF[j]) F[nF++] = j;
    const n = nF;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) A[a * n + b] = qf(F[a], F[b]);
    if (!factor(n)) return false;
    for (let i = 0; i < n; i++) { qc[i] = c[F[i]]; q1[i] = 1; }
    solve(qc, n); solve(q1, n);
    let s1 = 0, sc = 0; for (let i = 0; i < n; i++) { s1 += q1[i]; sc += qc[i]; }
    const nu = (sc - 1) / s1;
    for (let i = 0; i < n; i++) z[i] = qc[i] - nu * q1[i];
    return true;
  };
  for (let step = 0; step < maxSteps; step++) {
    if (!solveFree()) return null;
    const n = nF;
    let ok = true; for (let i = 0; i < n; i++) if (!(z[i] > 0)) { ok = false; break; }
    if (!ok) {
      // move from w towards z until a weight reaches 0, and drop it
      let alpha = 1;
      for (let i = 0; i < n; i++) { const j = F[i]; if (z[i] <= 0) alpha = Math.min(alpha, w[j] / (w[j] - z[i])); }
      for (let i = 0; i < n; i++) { const j = F[i]; w[j] += alpha * (z[i] - w[j]); }
      let left = n; for (let i = 0; i < n; i++) { const j = F[i]; if (w[j] <= 1e-14) { w[j] = 0; inF[j] = 0; left--; } }
      if (!left) return null;
      continue;
    }
    for (let i = 0; i < n; i++) w[F[i]] = z[i];
    // multipliers of the zero weights
    for (let a = 0; a < J; a++) { let t = -c[a]; for (let i = 0; i < n; i++) { const b = F[i]; t += qf(a, b) * w[b]; } g[a] = t; }
    let nu = 0; for (let i = 0; i < n; i++) nu -= g[F[i]] / n;
    let scale = gmax; for (let a = 0; a < J; a++) scale = Math.max(scale, Math.abs(g[a]));
    let add = -1, mv = -1e-15 * (scale || 1);
    for (let j = 0; j < J; j++) if (!inF[j] && g[j] + nu < mv) { mv = g[j] + nu; add = j; }
    if (add < 0) return { w, steps: step + 1 };
    inF[add] = 1;
  }
  return null;
}

// Nelder-Mead minimiser of f on R^d from x0, at most `budget` evaluations; returns { x, f, evals }
export function nelderMead(f, x0, budget, step = 1) {
  const d = x0.length; let evals = 0;
  const ev = x => { evals++; return f(x); };
  let S = [Float64Array.from(x0)]; for (let i = 0; i < d; i++) { const x = Float64Array.from(x0); x[i] += step; S.push(x); }
  let F = S.map(ev);
  while (evals < budget) {
    const ord = F.map((_, i) => i).sort((a, b) => F[a] - F[b]); S = ord.map(i => S[i]); F = ord.map(i => F[i]);
    if (F[d] - F[0] <= 1e-14 * (Math.abs(F[0]) + 1e-300) && evals > 2 * d) break;
    let spread = 0; for (let i = 1; i <= d; i++) for (let j = 0; j < d; j++) spread = Math.max(spread, Math.abs(S[i][j] - S[0][j]));
    if (spread < 1e-9) break;
    const c = new Float64Array(d); for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) c[j] += S[i][j] / d;
    const at = t => Float64Array.from(c, (v, j) => v + t * (S[d][j] - v));
    const xr = at(-1), fr = ev(xr);
    if (fr < F[0]) { const xe = at(-2), fe = ev(xe); if (fe < fr) { S[d] = xe; F[d] = fe; } else { S[d] = xr; F[d] = fr; } continue; }
    if (fr < F[d - 1]) { S[d] = xr; F[d] = fr; continue; }
    const xc = fr < F[d] ? at(-0.5) : at(0.5), fc = ev(xc);
    if (fc < Math.min(fr, F[d])) { S[d] = xc; F[d] = fc; continue; }
    for (let i = 1; i <= d; i++) { S[i] = Float64Array.from(S[i], (v, j) => S[0][j] + 0.5 * (v - S[0][j])); F[i] = ev(S[i]); }
  }
  let b = 0; for (let i = 1; i <= d; i++) if (F[i] < F[b]) b = i;
  return { x: S[b], f: F[b], evals };
}

export function syntheticControl(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const placebo = o.placebo ?? true;
  if (typeof placebo !== 'boolean') return refuse(ID, 'bad_placebo');
  const Yin = q.outcomes;
  if (!isList(Yin) || !Yin.length || !isList(Yin[0])) return refuse(ID, 'outcomes_missing');
  const N = Yin.length, T = Yin[0].length;
  if (N > 100 || T > 5000) return refuse(ID, 'too_large');
  if (N < 3) return refuse(ID, 'too_few_units', { min: 3 });
  const Y = [];
  for (let u = 0; u < N; u++) {
    if (!isList(Yin[u]) || Yin[u].length !== T) return refuse(ID, 'bad_outcomes', { row: u });
    for (const v of Yin[u]) {
      if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return refuse(ID, 'missing_values', { row: u });
      if (!fin(v)) return refuse(ID, 'values_not_numbers', { row: u });
      if (Math.abs(v) > 1e100) return refuse(ID, 'values_too_large', { row: u });
    }
    Y.push(Float64Array.from(Yin[u]));
  }
  let units = Array.from({ length: N }, (_, i) => 'unit ' + (i + 1));
  if (q.units !== undefined && q.units !== null) {
    if (!isList(q.units) || q.units.length !== N) return refuse(ID, 'bad_units');
    const seen = new Set();
    for (const s of q.units) { if (typeof s !== 'string' || !s.length || s === '__proto__') return refuse(ID, 'bad_units'); if (seen.has(s)) return refuse(ID, 'duplicate_units', { name: s }); seen.add(s); }
    units = Array.from(q.units);
  }
  const tr = units.indexOf(q.treated);
  if (typeof q.treated !== 'string' || tr < 0) return refuse(ID, 'treated_missing');
  const T0 = q.prePeriods;
  if (!Number.isInteger(T0) || T0 < 2) return refuse(ID, 'bad_pre_periods', { min: 2 });
  if (T0 >= T) return refuse(ID, 'too_few_post_periods');
  let periods = null;
  if (q.periods !== undefined && q.periods !== null) {
    if (!isList(q.periods) || q.periods.length !== T || q.periods.some(p => !(typeof p === 'string' || fin(p)))) return refuse(ID, 'bad_periods');
    periods = Array.from(q.periods);
  }
  // covariates and predictors (batch 23)
  let names = null, Xraw = null;
  if (q.covariates !== undefined && q.covariates !== null) {
    if (!plain(q.covariates)) return refuse(ID, 'bad_covariates');
    names = []; Xraw = [];
    for (const name of Object.keys(q.covariates)) {
      const col = q.covariates[name];
      if (!name.length || name.length > 80 || name === '__proto__' || !isList(col) || col.length !== N) return refuse(ID, 'bad_covariates', { name });
      for (let u = 0; u < N; u++) { const v = col[u]; if (!fin(v) || Math.abs(v) > MAX_SIZE) return refuse(ID, 'covariate_missing', { name, row: u }); }
      names.push(name); Xraw.push(Float64Array.from(col));
    }
    if (!names.length || names.length > 20) return refuse(ID, names.length ? 'too_many_predictors' : 'bad_covariates');
    const op = o.outcomePredictors ?? 'mean';
    if (op === 'mean') { names.push('pre-period outcome mean'); Xraw.push(Float64Array.from(Y, r => { let a = 0; for (let t = 0; t < T0; t++) a += r[t]; return a / T0; })); }
    else if (isList(op)) {
      const seen = new Set();
      for (const t of op) { if (!Number.isInteger(t) || t < 0 || t >= T0 || seen.has(t)) return refuse(ID, 'bad_outcome_predictors'); seen.add(t);
        names.push('outcome ' + (periods ? String(periods[t]) : 'period ' + (t + 1))); Xraw.push(Float64Array.from(Y, r => r[t])); }
    } else if (op !== 'none') return refuse(ID, 'bad_outcome_predictors');
    if (names.length > 40) return refuse(ID, 'too_many_predictors');
    for (let r = 0; r < names.length; r++) if (nearConstant(Xraw[r])) return refuse(ID, 'constant_covariate', { name: names[r] });
  } else if (o.outcomePredictors !== undefined) return refuse(ID, 'bad_outcome_predictors');
  const K = names ? names.length : 0, budget = Math.min(3000, 200 * K);
  // the most evaluations one fit can use: phases 1 and 2 (budget), the vertices, phase 3's pair grid, its PICK searches
  // and the last polish (fix round 1: counted in full, so larger problems are refused rather than searched less)
  const evalsMax = K > 1 ? budget + K + EPS.length * K * (K - 1) + RAND * K + PICK * (SWEEPS * K * GRID + 1 + POLISH * K) + 1 + 3 * POLISH * K : 1;
  if (K && (placebo ? N : 1) * evalsMax * ((N - 1) ** 2 * K + (N - 1) ** 3 / 6) > 2e8) return refuse(ID, 'too_large');
  // predictors standardised by their SD over all units (n - 1), centred too (W sums to 1, so centring changes nothing)
  const X = names ? Xraw.map(r => { let a = 0; for (const v of r) a += v; a /= N; let b = 0; for (const v of r) b += (v - a) ** 2; b = Math.sqrt(b / (N - 1)); return Float64Array.from(r, v => (v - a) / b); }) : null;
  // scale: one SD of all pre-period values, so the tolerances are scale-free
  let m = 0, cnt = 0; for (const r of Y) for (let t = 0; t < T0; t++) { m += r[t]; cnt++; } m /= cnt;
  let sc = 0; for (const r of Y) for (let t = 0; t < T0; t++) sc += (r[t] - m) ** 2; sc = Math.sqrt(sc / cnt) || 1;
  const Z = Y.map(r => Float64Array.from(r, v => (v - m) / sc));
  const G = Array.from({ length: N }, () => new Float64Array(N));
  for (let a = 0; a < N; a++) for (let b = a; b < N; b++) { let s = 0; for (let t = 0; t < T0; t++) s += Z[a][t] * Z[b][t]; G[a][b] = G[b][a] = s; }
  const fit = (target, pool) => {
    // relative test (as zerotest.mjs ssIsZero, against the target's raw pre-period values, so a flat target is covered):
    // a pre-period gap SS <= 1e-16 x sum of squared target values counts as an exact fit (no_pre_fit). The line sits above
    // REL_ZERO because the 1e-10 ridge alone leaves a gap of about 1e-11 of the values (SS about 1e-22 of them).
    let preQ = 0; for (let t = 0; t < T0; t++) preQ += Y[target][t] ** 2;
    const J = pool.length;
    let md = 0; for (const j of pool) md += G[j][j] / J;
    const ridge = 1e-10 * (md || 1);
    let s, V = null, evals = 0, reached = false;
    if (!K) {
      const Q = pool.map((a, i) => Array.from(pool, (b, k) => G[a][b] + (i === k ? ridge : 0)));
      const c = Array.from(pool, a => G[a][target]);
      s = simplexQp(Q, c, 50 * N);
    } else {
      const P = K ? X.map(x => { const M = new Float64Array(J * J); for (let i = 0; i < J; i++) for (let k = 0; k < J; k++) M[i * J + k] = x[pool[i]] * x[pool[k]]; return M; }) : null;
      const Pc = K ? X.map(x => Float64Array.from(pool, j => x[j] * x[target])) : null;
      let warm = null;   // the last solution starts the next solve (the same optimum; fewer active-set steps)
      // inner problem for a given V; outer loss: the pre-period MSPE of the standardised outcomes (from G)
      const Q = Array.from({ length: J }, () => new Float64Array(J)), c = new Float64Array(J);   // reused by every inner call
      const inner = v => {
        // Q = X0' V X0 = sum_r v_r P_r (P_r = x_r x_r' over the pool, formed once per fit), c = X0' V X1
        for (let i = 0; i < J; i++) Q[i].fill(0); c.fill(0);
        let mq = 0;
        for (let r = 0; r < K; r++) { const vr = v[r]; if (!(vr > 0)) continue; const Pr = P[r];
          for (let i = 0; i < J; i++) { const Qi = Q[i], o = i * J; for (let k = 0; k < J; k++) Qi[k] += vr * Pr[o + k]; c[i] += vr * Pc[r][i]; } }
        for (let i = 0; i < J; i++) mq += Q[i][i] / J;
        for (let i = 0; i < J; i++) Q[i][i] += 1e-10 * (mq || 1);
        const r = simplexQp(Q, c, 50 * N, warm);
        if (r) warm = r.w;
        return r;
      };
      const loss = w => { let L = G[target][target]; for (let i = 0; i < J; i++) { if (!(w[i] > 0)) continue; L -= 2 * w[i] * G[pool[i]][target]; for (let k = 0; k < J; k++) if (w[k] > 0) L += w[i] * w[k] * G[pool[i]][pool[k]]; } return L / T0; };
      const soft = th => { let mx = 0; for (const t of th) mx = Math.max(mx, t); const e = Array.from({ length: K }, (_, r) => Math.exp((r ? th[r - 1] : 0) - mx)); let a = 0; for (const x of e) a += x; return e.map(x => x / a); };
      let failed = false;
      const f = th => { const w = inner(soft(th)); if (!w) { failed = true; return Infinity; } return loss(w.w); };
      if (K === 1) V = [1];
      else {
        const starts = [new Float64Array(K - 1)];
        for (const a of [2, 4]) for (let r = 0; r < K; r++) starts.push(Float64Array.from({ length: K - 1 }, (_, j) => (r === 0 ? -a : (j === r - 1 ? a : 0))));
        // phase 1 (60% of the budget): softmax starts, then the two best restarted until they stop improving
        let left = Math.floor(0.6 * budget);
        const share = Math.max(5 * K, Math.floor(left / (2 * starts.length)));
        const runs = [];
        for (const x0 of starts) { if (left <= 0) break; const r = nelderMead(f, x0, Math.min(share, left)); left -= r.evals; evals += r.evals; runs.push(r); }
        runs.sort((a, b) => a.f - b.f);
        let bestF = runs[0].f; V = soft(runs[0].x);
        for (const r0 of runs.slice(0, 2)) {
          let cur = r0;
          while (left > K + 1) { const r = nelderMead(f, cur.x, left, 0.5); left -= r.evals; evals += r.evals; const better = r.f < cur.f * (1 - 1e-12); if (r.f < cur.f) cur = r; if (!better) break; }
          if (cur.f < bestF) { bestF = cur.f; V = soft(cur.x); }
        }
        if (failed && !Number.isFinite(bestF)) return null;
        // the vertices V = e_r (one predictor alone; softmax never reaches them)
        for (let r = 0; r < K; r++) { const v = Array.from({ length: K }, (_, j) => (j === r ? 1 : 0)), w = inner(v); evals++;
          if (w) { const L = loss(w.w); if (L < bestF * (1 - 1e-12)) { bestF = L; V = v; } } }
        // phase 2 (the rest): V = theta^2 / sum theta^2 from the best V, which reaches weights near 0 (and 0) in a few steps,
        // where the optimum often sits; restarted until it stops improving
        const sq = th => { let a = 0; for (const t of th) a += t * t; return a > 0 ? Array.from(th, t => t * t / a) : null; };
        const g = th => { const v = sq(th); if (!v) return Infinity; const w = inner(v); return w ? loss(w.w) : Infinity; };
        left += budget - Math.floor(0.6 * budget);
        let cur = { x: Float64Array.from(V, Math.sqrt), f: bestF };
        while (left > K + 1) { const r = nelderMead(g, cur.x, left, 0.2); left -= r.evals; evals += r.evals; const better = r.f < cur.f * (1 - 1e-12); if (r.f < cur.f) cur = r; if (!better) break; }
        if (cur.f < bestF) { bestF = cur.f; V = sq(cur.x); }
        reached = left <= K + 1;
        // phase 3 (fix round 1; its own budget, nothing taken from phases 1 and 2): the near-vertex family
        // V = (1 - eps) e_r + eps e_s, eps = 1e-1 ... 1e-12, for every ordered pair r != s. There a second predictor only
        // chooses among the W that match the first (weights near 1e-8 are common optima, valid V, not a ridge artefact).
        // The best V so far and the best of each pair are ranked; the PICK best are searched in the log weights relative
        // to their largest predictor (phi_j = log(V_j / V_r), which moves weights of 1e-7 and 1e-9 alike), then the best
        // is polished in theta^2 with a step on the scale of its smallest weight; each restarted until it stops improving.
        const cands = [{ v: V, f: bestF }];
        for (let r = 0; r < K; r++) for (let s2 = 0; s2 < K; s2++) {
          if (s2 === r) continue;
          let pb = null;
          for (const e of EPS) { const v = Array.from({ length: K }, (_, j) => (j === r ? 1 - e : j === s2 ? e : 0)), w = inner(v); evals++;
            if (w) { const L = loss(w.w); if (!pb || L < pb.f) pb = { v, f: L }; } }
          if (pb) cands.push(pb);
        }
        // fix round 3: seeded random V (xorshift32, the same seed for every fit, so the result is reproducible)
        { let sd = 2463534242; const rnd = () => { sd ^= sd << 13; sd >>>= 0; sd ^= sd >>> 17; sd ^= sd << 5; sd >>>= 0; return sd / 4294967296; };
          for (let i = 0; i < RAND * K; i++) { const lg = Array.from({ length: K }, () => -28 * rnd()); let mx = -Infinity; for (const t of lg) mx = Math.max(mx, t);
            let a = 0; const u = lg.map(t => { const e = Math.exp(t - mx); a += e; return e; }), v = u.map(t => t / a), w = inner(v); evals++;
            if (w) cands.push({ v, f: loss(w.w) }); } }
        cands.sort((a, b) => a.f - b.f);
        { const u = []; for (const c of cands) if (!u.length || c.f > u[u.length - 1].f * (1 + 1e-9)) u.push(c); cands.length = 0; cands.push(...u); }   // one per distinct loss
        const fv = u => { let a = 0; for (const t of u) a += t; const v = u.map(t => t / a), w = inner(v); evals++; return w ? loss(w.w) : Infinity; };
        // coordinate scans (fix round 3): each predictor's weight over 0 and its whole log range with the others fixed; the
        // optimum often sits in a narrow valley where weights near the ridge's scale (1e-10) decide W, which Nelder-Mead
        // from a distant start misses but a scan of one weight at a time crosses
        const scan = c0 => {
          let u = Array.from(c0.v), f0 = c0.f;
          for (let sw = 0; sw < SWEEPS; sw++) {
            const start = f0;
            for (let j = 0; j < K; j++) {
              let mx = 0; for (let i = 0; i < K; i++) if (i !== j) mx = Math.max(mx, u[i]);
              if (!(mx > 0)) continue;
              let bu = u[j], bf = f0;
              const at = x => { const t = u.slice(); t[j] = x; const f = fv(t); if (f < bf * (1 - 1e-12)) { bf = f; bu = x; } };
              at(0); for (let k = 0; k <= 30; k++) at(mx * 10 ** (-14 + 0.5 * k));
              if (bu > 0) { const g0 = Math.log10(bu / mx); for (const dg of [-0.25, 0.25, -0.125, 0.125, -0.0625, 0.0625]) at(mx * 10 ** (g0 + dg)); }
              u[j] = bu; f0 = bf;
            }
            if (!(f0 < start * (1 - 1e-9))) break;
          }
          let a = 0; for (const t of u) a += t; return { v: u.map(t => t / a), f: f0 };
        };
        const rerun = (fn, x0, give, step) => {   // Nelder-Mead restarted until it stops improving, within `give` evaluations
          let cur3 = { x: x0, f: fn(x0) }; evals++; give--;
          while (give > K + 1) { const r = nelderMead(fn, cur3.x, give, step); give -= r.evals; evals += r.evals;
            const better = r.f < cur3.f * (1 - 1e-12); if (r.f < cur3.f) cur3 = r; if (!better) break; }
          return cur3;
        };
        for (let c0 of cands.slice(0, PICK)) {
          c0 = scan(c0); if (c0.f < bestF * (1 - 1e-12)) { bestF = c0.f; V = c0.v; }
          let r = 0; for (let j = 1; j < K; j++) if (c0.v[j] > c0.v[r]) r = j;
          const idx = []; for (let j = 0; j < K; j++) if (j !== r) idx.push(j);
          const lv = ph => { let mx = 0; for (const t of ph) mx = Math.max(mx, t); const v = new Array(K).fill(0); v[r] = Math.exp(-mx);
            idx.forEach((j, i) => { v[j] = Math.exp(ph[i] - mx); }); let a = 0; for (const t of v) a += t; return v.map(t => t / a); };
          const h = ph => { const w = inner(lv(ph)); return w ? loss(w.w) : Infinity; };
          let small = Infinity; for (const j of idx) if (c0.v[j] > 0) small = Math.min(small, c0.v[j] / c0.v[r]);
          const floor = Math.log(Math.min(small, 1e-3) * 0.05);   // predictors at 0 start 20 times below the smallest
          const cur3 = rerun(h, Float64Array.from(idx, j => (c0.v[j] > 0 ? Math.log(c0.v[j] / c0.v[r]) : floor)), POLISH * K, 2);
          if (cur3.f < bestF * (1 - 1e-12)) { bestF = cur3.f; V = lv(cur3.x); }
        }
        { let mn = 1; for (const t of V) if (t > 0) mn = Math.min(mn, t);
          const cur3 = rerun(g, Float64Array.from(V, Math.sqrt), 3 * POLISH * K, Math.min(0.2, 0.5 * Math.sqrt(mn)));
          if (cur3.f < bestF * (1 - 1e-12)) { bestF = cur3.f; V = sq(cur3.x); } }
      }
      s = inner(V);
    }
    if (!s) return null;
    const synth = new Float64Array(T);
    pool.forEach((j, i) => { if (s.w[i] > 0) for (let t = 0; t < T; t++) synth[t] += s.w[i] * Y[j][t]; });
    const gap = Float64Array.from(Y[target], (v, t) => v - synth[t]);
    let pre = 0, post = 0, mp = 0;
    for (let t = 0; t < T; t++) if (t < T0) pre += gap[t] ** 2; else { post += gap[t] ** 2; mp += gap[t]; }
    const preR = Math.sqrt(pre / T0), postR = Math.sqrt(post / (T - T0));
    return { w: s.w, synth, gap, preRmspe: preR, postRmspe: postR, ratio: pre > 1e-16 * preQ ? postR / preR : null, meanPostGap: mp / (T - T0), V, evals, reached };
  };
  const donors = []; for (let u = 0; u < N; u++) if (u !== tr) donors.push(u);
  const main = fit(tr, donors);
  if (!main) return refuse(ID, 'not_converged', { unit: units[tr] });
  if (main.ratio === null) return refuse(ID, 'no_pre_fit');
  const out = {
    treated: units[tr], prePeriods: T0, periods,
    weights: donors.map((j, i) => ({ unit: units[j], weight: main.w[i] })),
    synthetic: Array.from(main.synth), gap: Array.from(main.gap),
    preRmspe: main.preRmspe, postRmspe: main.postRmspe, ratio: main.ratio, meanPostGap: main.meanPostGap,
  };
  if (K) {
    out.predictorWeights = names.map((name, r) => ({ predictor: name, weight: main.V[r] }));
    out.balance = names.map((name, r) => { let sy = 0, dm = 0; donors.forEach((j, i) => { sy += main.w[i] * Xraw[r][j]; dm += Xraw[r][j] / donors.length; });
      return { predictor: name, treated: Xraw[r][tr], synthetic: sy, donorMean: dm }; });
    out.evaluations = main.evals; out.budget = budget; out.budgetReached = main.reached;
  }
  if (placebo) {
    const ratios = [{ unit: units[tr], ratio: main.ratio, preRmspe: main.preRmspe, postRmspe: main.postRmspe }];
    for (const d of donors) {
      const f = fit(d, donors.filter(x => x !== d));
      if (!f) return refuse(ID, 'not_converged', { unit: units[d] });
      ratios.push({ unit: units[d], ratio: f.ratio, preRmspe: f.preRmspe, postRmspe: f.postRmspe });
    }
    // a perfect pre-period fit (ratio null) ranks above every finite ratio when its post error is above 0
    const key = r => (r.ratio === null ? (r.postRmspe > 0 ? Infinity : 0) : r.ratio);
    // rank = the units (the treated one included) whose ratio is at least the treated unit's: a tie counts against the treated unit (as ADH)
    const rank = ratios.filter(r => key(r) >= key(ratios[0])).length;
    out.placebo = { ratios, rank, p: rank / ratios.length };
  }
  return { ...out, method: K ? 'Abadie, Diamond and Hainmueller (2010): predictors with data-driven weights V (nested search on the pre-period MSPE); placebo in space by the RMSPE ratio'
    : 'Abadie, Diamond and Hainmueller (2010): pre-period outcomes, equal weights; placebo in space by the RMSPE ratio' };
}
