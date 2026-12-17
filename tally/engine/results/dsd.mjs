// Tally engine, results: definitive screening designs from conference matrices and their main-effects analysis
// (catalogue row 3.25).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions only: Jones and Nachtsheim (2011) J Qual Technol
// 43:1-15 (the fold-over structure: rows C, -C and a centre run; fake factors); Xiao, Lin and Bai (2012) J Qual Technol
// 44:2-8 (conference matrices give the designs); Paley (1933) J Math Phys 12:311 (conference matrices of order q + 1 from
// the quadratic character of GF(q), q an odd prime power). No code from any package.
//
// definitive_screening_design(input): { m (factors, 2 to 48), fakeFactors (0 to 10, default 0), names }.
//   Columns c = m + fakeFactors; the conference matrix has the smallest order n >= c (n even, and n >= c + 1 when c is odd)
//   that has a Paley construction here: n = q + 1 for q an odd prime or the square of one (2, 6, 8, 10, 12, 14, 18, 20, 24,
//   26, 30, 32, 38, 42, 44, 48, 50). Orders without one (16, 22, 28, 34, 36, 40, 46) use the next order with the extra
//   columns dropped, so the design has 2n + 1 runs. Rows: C, then -C, then one centre run; the first m columns kept.
//   Main effects are mutually orthogonal (C'C = (n - 1) I) and orthogonal to every quadratic and two-factor interaction.
//   method (batch 18): 'conference' (default, as above), 'exchange' or 'minimum_runs'. 'exchange' gives the 2c + 1-run design
//   of Jones and Nachtsheim (2011) for any c (odd c, and even c with no Paley matrix here): rows C, -C and a centre run, C a
//   c x c matrix with zero diagonal and +-1 elsewhere chosen by coordinate exchange to maximise |det C| (so det(X'X) of the
//   main-effects model, X'X = diag(2c + 1, 2 C'C)). Each start is a random C (seed, starts 1 to 100, default 10 or fewer so that starts x 31 x c^3 <= 5e7;
//   more stated starts than that are refused, too_much_work); each pass
//   sets each row, then each column, to its best signs given the rest (changing row i by w multiplies det C by
//   1 + w' C^-1 e_i = sum_j s_j (C^-1)_ji, largest at s_j = sign((C^-1)_ji); this includes every single flip); passes stop
//   when nothing changes. The fold-over keeps main effects orthogonal to the intercept, every quadratic and every two-factor interaction;
//   main effects are mutually orthogonal only when C'C is diagonal (a conference matrix). Fix round 1: both 'exchange' and 'minimum_runs'
//   use the exact Paley matrix wherever one of order c exists (construction 'paley', no search); otherwise the search
//   (construction 'coordinate_exchange'). optimality: 'proven' for Paley, for |det C| at the conference bound (c - 1)^(c/2) and
//   for the exhaustive maxima of |det C| (2, 9, 22 for c = 3, 4, 5); else 'best found, not proven' (odd c >= 7 and even c with
//   no Paley matrix here are not compared with the efficiencies Jones and Nachtsheim 2011 published). Each local optimum gets 30
//   kicks (2 to 4 random entries flipped, steps again, kept when |det C| does not fall). 'minimum_runs' uses the exact
//   Paley construction when one of order c exists (c even), else the exchange.
//   -> also method, logDetCtC (log det of C_m'C_m, C_m the m kept columns), dEfficiency (main-effects model, 100 det(X'X)^(1/p) / n, p = m + 1), maxAbsCorrelation (largest
//   |correlation| between two main-effect columns), seed and starts for the exchange.
// definitive_screening_fit(input, options): { factors: { name: coded settings }, y }; options terms (second-order terms
//   on request, as 'A:A' or 'A:B'; default none: the main-effects model), level. OLS with intercept; ANOVA model and residual.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { rssIsZero, sumSquares } from './zerotest.mjs';
import { ols, fRow, intIn, namesOk, numericColumns } from './doekit.mjs';

const isPrime = n => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
// q = p or p^2 (p an odd prime) -> { p, e }, else null
function primePower(q) {
  if (q % 2 === 0) return null;
  if (isPrime(q)) return { p: q, e: 1 };
  const r = Math.round(Math.sqrt(q));
  return r * r === q && isPrime(r) ? { p: r, e: 2 } : null;
}
// Paley conference matrix of order q + 1 (entries 0, +1, -1)
function paley(q) {
  if (q === 1) return [[0, 1], [-1, 0]];   // the conference matrix of order 2
  const { p, e } = primePower(q);
  // elements: e = 1: a in 0..p-1; e = 2: a + b t with t^2 = r, r the least non-residue mod p; index a + p b
  const sq = new Set(); for (let a = 1; a < p; a++) sq.add(a * a % p);
  let r = 2; while (sq.has(r)) r++;
  const els = []; for (let b = 0; b < (e === 2 ? p : 1); b++) for (let a = 0; a < p; a++) els.push([a, b]);
  const key = ([a, b]) => a + p * b;
  const squares = new Set();
  for (const [a, b] of els) if (a || b) squares.add(key([(a * a + r * b * b) % p, (2 * a * b) % p]));
  const chi = (x, y) => { const d = [((x[0] - y[0]) % p + p) % p, ((x[1] - y[1]) % p + p) % p]; return d[0] === 0 && d[1] === 0 ? 0 : squares.has(key(d)) ? 1 : -1; };
  const n = q + 1, sym = (q % 4) === 1, C = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j = 1; j < n; j++) { C[0][j] = 1; C[j][0] = sym ? 1 : -1; }
  for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) C[i + 1][j + 1] = chi(els[i], els[j]);
  return C;
}
export function conferenceOrder(c) {
  if (c <= 1) return 2;
  if (c === 2) return 2;
  for (let n = c % 2 ? c + 1 : c; n <= 50; n += 2) if (primePower(n - 1)) return n;
  return null;
}

// main-effects summary of the fold-over design from C (rows C, -C, 0; first m columns kept)
function describe(C, m, names) {
  const rows = [...C.map(r => r.slice(0, m)), ...C.map(r => r.slice(0, m).map(v => (v === 0 ? 0 : -v))), new Array(m).fill(0)];
  const n = rows.length, S = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => { let s = 0; for (const r of rows) s += r[a] * r[b]; return s; }));
  let orth = true, maxr = 0;
  for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) { if (S[a][b] !== 0) orth = false; maxr = Math.max(maxr, Math.abs(S[a][b]) / Math.sqrt(S[a][a] * S[b][b])); }
  const ld = Math.log(n) + logDetSym(S);
  return { runs: n, names, design: rows, mainEffectsOrthogonal: orth, maxAbsCorrelation: maxr, logDetCtC: logDetSym(S) - m * Math.log(2), dEfficiency: 100 * Math.exp(ld / (m + 1)) / n };
}
// log det of a symmetric positive definite matrix (Cholesky); -Infinity when not positive definite
function logDetSym(M) {
  const n = M.length, L = M.map(r => r.slice()); let ld = 0;
  for (let j = 0; j < n; j++) {
    let d = L[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 1e-9)) return -Infinity;
    const s = Math.sqrt(d); ld += 2 * Math.log(s); L[j][j] = s;
    for (let i = j + 1; i < n; i++) { let v = L[i][j]; for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k]; L[i][j] = v / s; }
  }
  return ld;
}
// LU with partial pivoting: { inv, logAbsDet } or null when singular
function luInverse(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  let ld = 0;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-9)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; ld += Math.log(Math.abs(d));
    for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const g = M[r][c]; if (g) for (let k = 0; k < 2 * n; k++) M[r][k] -= g * M[c][k]; }
  }
  return { inv: M.map(r => r.slice(n)), logAbsDet: ld };
}
// the largest |det C| of a c x c zero-diagonal +-1 matrix, by exhaustive search (NumPy over all 2^(c(c - 1)) matrices,
// make_refs_sb18.py): c = 3: 2, c = 4: 9 (the conference bound 3^2), c = 5: 22
const MAXDET = { 3: 2, 4: 9, 5: 22 };
const KICKS = 30, EX_BUDGET = 5e7;
// coordinate exchange of a c x c zero-diagonal +-1 matrix for the largest |det C|: from each random start, whole-row and
// whole-column steps to a local optimum, then `kicks` perturbations (2 to 4 random entries flipped, then the steps again;
// kept when |det C| does not fall); the best of the starts
function localOpt(C, L, c) {
  let Ci = L.inv;
  for (let pass = 0; pass < 200; pass++) {
    let changed = false;
    // whole-row and whole-column steps: changing row i by w gives det ratio 1 + w' C^-1 e_i = sum_j s_j (C^-1)_ji over the new
    // entries s_j (since row i of C times column i of C^-1 is 1), largest in size at s_j = sign((C^-1)_ji); so each step
    // sets the best row (or column) given the rest, which includes every single flip
    for (const byRow of [true, false]) for (let i = 0; i < c; i++) {
      let r = 0; const w = new Array(c).fill(0), s = new Array(c).fill(0);
      for (let j = 0; j < c; j++) {
        if (j === i) continue;
        const g = byRow ? Ci[j][i] : Ci[i][j], cur = byRow ? C[i][j] : C[j][i];
        s[j] = g > 0 ? 1 : g < 0 ? -1 : cur; r += s[j] * g; w[j] = s[j] - cur;
      }
      if (!(Math.abs(r) > 1 + 1e-9) || w.every(v => v === 0)) continue;
      changed = true;
      if (byRow) {
        for (let j = 0; j < c; j++) if (j !== i) C[i][j] = s[j];
        const col = Ci.map(row => row[i]), wC = Array.from({ length: c }, (_, b) => { let t = 0; for (let j = 0; j < c; j++) t += w[j] * Ci[j][b]; return t; });
        for (let a = 0; a < c; a++) { const f = col[a] / r; if (f) for (let b = 0; b < c; b++) Ci[a][b] -= f * wC[b]; }
      } else {
        for (let j = 0; j < c; j++) if (j !== i) C[j][i] = s[j];
        const Cw = Ci.map(row => { let t = 0; for (let j = 0; j < c; j++) t += row[j] * w[j]; return t; }), row = Ci[i].slice();
        for (let a = 0; a < c; a++) { const f = Cw[a] / r; if (f) for (let b = 0; b < c; b++) Ci[a][b] -= f * row[b]; }
      }
    }
    const Lr = luInverse(C);   // exact inverse and determinant once a pass (no drift)
    if (!Lr) return null;
    Ci = Lr.inv; L = Lr;
    if (!changed) break;
  }
  return L;
}
function exchangeC(c, starts, rng, kicks = KICKS) {
  let best = null, passes = 0;
  for (let s = 0; s < starts; s++) {
    let C = null, L = null;
    for (let t = 0; t < 100 && !L; t++) {
      C = Array.from({ length: c }, (_, i) => Array.from({ length: c }, (_, j) => (i === j ? 0 : rng.below(2) ? 1 : -1)));
      L = luInverse(C);
    }
    if (!L) continue;
    L = localOpt(C, L, c); passes++;
    if (!L) continue;
    for (let k = 0; k < kicks; k++) {
      const D = C.map(r => r.slice()), nf = 2 + rng.below(3);
      for (let f = 0; f < nf; f++) { const i = rng.below(c); let j = rng.below(c - 1); if (j >= i) j++; D[i][j] = -D[i][j]; }
      let LD = luInverse(D);
      if (!LD) continue;
      LD = localOpt(D, LD, c); passes++;
      if (LD && LD.logAbsDet >= L.logAbsDet - 1e-9) { C = D; L = LD; }
    }
    if (!best || L.logAbsDet > best.logAbsDet + 1e-9) best = { C: C.map(r => r.slice()), logAbsDet: L.logAbsDet };
  }
  return best ? { ...best, passes } : null;
}

export function createDsd({ dist, makeRng }) {
  function dsd(input) {
    const ID = 'definitive_screening_design', q0 = plain(input) ? input : {};
    const m = intIn(q0.m, 2, 48, undefined);
    if (m === undefined) return refuse(ID, 'm_needed');
    if (m === null) return refuse(ID, 'bad_m');
    const f = intIn(q0.fakeFactors, 0, 10, 0);
    if (f === null) return refuse(ID, 'bad_fake_factors');
    const names = namesOk(q0.names, m, 'x');
    if (!names) return refuse(ID, 'bad_names');
    const method = q0.method === undefined ? 'conference' : q0.method;
    if (!['conference', 'exchange', 'minimum_runs'].includes(method)) return refuse(ID, 'bad_method');
    const c = m + f;
    const exact = c % 2 === 0 && conferenceOrder(c) === c;
    if (method === 'exchange' || method === 'minimum_runs') {
      // work budget (code review, fix round 1): starts x (kicks + 1) x c^3 at most 5e7; without stated starts, the default
      // 10 shrinks to fit (at least 1)
      const per = (KICKS + 1) * c ** 3, fit = Math.max(1, Math.floor(EX_BUDGET / per));
      const starts = intIn(q0.starts, 1, 100, Math.min(10, fit));
      if (starts === null) return refuse(ID, 'bad_starts');
      if (!exact && starts > fit) return refuse(ID, 'too_much_work', { maxStarts: fit });
      const seed = q0.seed === undefined ? 1 : q0.seed;
      if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) return refuse(ID, 'bad_seed');
      // fix round 1: the exact Paley conference matrix wherever one of order c exists (it reaches the bound, so no search)
      if (exact) return { ok: true, analysis: ID, m, fakeFactors: f, method: 'conference', construction: 'paley', optimality: 'proven', conferenceOrder: c,
        columnsDropped: c - m, ...describe(paley(c - 1), m, names), seed: null, starts: null };
      const ex = exchangeC(c, starts, makeRng(seed));
      if (!ex) return refuse(ID, 'no_nonsingular_design_found');
      // proven: |det C| at the conference bound (c - 1)^(c / 2), or at the exhaustive maximum for c = 3, 4, 5
      const proven = Math.abs(2 * ex.logAbsDet - c * Math.log(c - 1)) < 1e-9 || (MAXDET[c] !== undefined && Math.abs(ex.logAbsDet - Math.log(MAXDET[c])) < 1e-9);
      return { ok: true, analysis: ID, m, fakeFactors: f, method: 'exchange', construction: 'coordinate_exchange', optimality: proven ? 'proven' : 'best found, not proven',
        conferenceOrder: null, columnsDropped: c - m, ...describe(ex.C, m, names), seed, starts, passes: ex.passes };
    }
    if (q0.seed !== undefined || q0.starts !== undefined) return refuse(ID, 'seed_and_starts_are_for_the_exchange');
    const n = conferenceOrder(c);
    if (n === null) return refuse(ID, 'too_many_columns', { max: 50 });
    const C = paley(n - 1);
    const rows = [...C.map(r => r.slice(0, m)), ...C.map(r => r.slice(0, m).map(v => (v === 0 ? 0 : -v))), new Array(m).fill(0)];
    const out = { ok: true, analysis: ID, m, fakeFactors: f, conferenceOrder: n, columnsDropped: n - m, runs: rows.length, names, design: rows,
      mainEffectsOrthogonal: true };
    if (q0.method !== undefined) { const d = describe(C, m, names); out.method = 'conference'; out.construction = 'paley'; out.optimality = 'proven'; out.logDetCtC = d.logDetCtC; out.dEfficiency = d.dEfficiency; out.maxAbsCorrelation = d.maxAbsCorrelation; }
    return out;
  }

  function dsdFit(input, options = {}) {
    const ID = 'definitive_screening_fit', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const Cc = numericColumns(q0.factors, 'factors', 48);
    if (Cc.reason) return refuse(ID, Cc.reason, { column: Cc.column });
    if (!isList(q0.y)) return refuse(ID, 'y_missing');
    const y = Array.from(q0.y);
    if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { column: 'y' });
    if (y.length !== Cc.n) return refuse(ID, 'lengths_differ');
    if (y.length > 100000) return refuse(ID, 'too_many_rows', { max: 100000 });
    const at = new Map(Cc.names.map((nm, i) => [nm, i]));
    const extra = [];
    if (o.terms !== undefined) {
      if (!isList(o.terms) || o.terms.length > 200) return refuse(ID, 'bad_terms');
      for (const t of o.terms) {
        if (typeof t !== 'string') return refuse(ID, 'bad_terms');
        const idx = t.split(':').map(s => at.get(s));
        if (idx.length !== 2 || idx.some(v => v === undefined)) return refuse(ID, 'bad_term', { term: t.slice(0, 100) });
        extra.push({ name: t, idx });
      }
    }
    const n = y.length, names = ['(Intercept)', ...Cc.names, ...extra.map(e => e.name)];
    const X = y.map((_, i) => [1, ...Cc.cols.map(c => c[i]), ...extra.map(e => Cc.cols[e.idx[0]][i] * Cc.cols[e.idx[1]][i])]);
    const p = names.length;
    if (n <= p) return refuse(ID, 'too_few_runs', { needed: p + 1 });
    const fit = ols(X, y, names, dist, level);
    if (!fit) return refuse(ID, 'terms_confounded');
    const ym = y.reduce((s, v) => s + v, 0) / n; let sst = 0; for (const v of y) sst += (v - ym) ** 2;
    if (rssIsZero(fit.rss, sst, sumSquares(y))) return refuse(ID, 'no_residual_variation');   // relative test (zerotest.mjs)
    return { ok: true, analysis: ID, n, p, model: extra.length ? 'main_effects_and_requested_terms' : 'main_effects', coefficients: fit.table,
      anova: [fRow('model', sst - fit.rss, p - 1, fit.sigma2, fit.df, dist), { source: 'residual', df: fit.df, ss: fit.rss, ms: fit.sigma2 }, { source: 'total', df: n - 1, ss: sst }],
      rSquared: sst > 0 ? 1 - fit.rss / sst : null, sigma: Math.sqrt(fit.sigma2) };
  }
  return { dsd, dsdFit };
}
