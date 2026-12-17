// Factor rotations. MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   varimax  Kaiser 1958 (Psychometrika 23:187): the orthogonal rotation T that maximises the variance of the
//            squared loadings in each column, found by Kaiser's own sweeps over pairs of factors, each pair turned
//            by the angle that maximises the criterion in its plane (closed form).
//   oblimin  direct quartimin (gamma = 0; Jennrich and Sampson 1966, Psychometrika 31:313): minimises
//            f = (1/4) sum over items and pairs of different factors of L_ij^2 L_ik^2 over oblique rotations
//            L = A (T')^-1, T with unit-length columns, by the gradient projection algorithm of Jennrich 2002
//            (Psychometrika 67:7) as set out by Bernaards and Jennrich 2005 (Educ Psychol Meas 65:676).
//            Factor correlations Phi = T'T.
//   promax   Hendrickson and White 1964 (Br J Stat Psychol 17:65): the varimax loadings V raised to a power
//            (4), keeping signs, are the target Q; U = (V'V)^-1 V'Q, columns rescaled so the factors have unit
//            variance; pattern = V U, Phi = (U'U)^-1.
//   Kaiser normalisation (Kaiser 1958): each item's loadings are divided by the square root of its communality
//            before rotating and multiplied back afterwards.
// Each returns { loadings, phi (null for varimax), converged, iterations } or { error }.
import { invertSpd } from './common.mjs';

const T = M => M[0].map((_, j) => M.map(row => row[j]));
const mul = (A, B) => A.map(row => B[0].map((_, j) => row.reduce((s, v, q) => s + v * B[q][j], 0)));
const identity = m => Array.from({ length: m }, (_, i) => Array.from({ length: m }, (__, j) => (i === j ? 1 : 0)));

// inverse of a small square matrix by Gauss-Jordan elimination with partial pivoting; null when singular
export function invert(M) {
  const m = M.length, a = M.map((row, i) => [...row, ...identity(m)[i]]);
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
    if (!(Math.abs(a[piv][c]) > 1e-14)) return null;
    [a[c], a[piv]] = [a[piv], a[c]];
    const d = a[c][c];
    for (let j = 0; j < 2 * m; j++) a[c][j] /= d;
    for (let r = 0; r < m; r++) if (r !== c) { const f = a[r][c]; if (f !== 0) for (let j = 0; j < 2 * m; j++) a[r][j] -= f * a[c][j]; }
  }
  return a.map(row => row.slice(m));
}

// Starting turns for the searches: none, then four fixed turns built from plane rotations whose angles follow the
// golden ratio (no random numbers, so a result never depends on a seed). A search started at the unrotated loadings
// does not move when they are exactly balanced (a saddle point); the best criterion over the starts is kept, and
// the unturned start wins unless another is better by more than rounding.
function starts(m) {
  const out = [identity(m)];
  for (let s = 1; s <= 4; s++) {
    let R = identity(m), pair = 0;
    for (let a = 0; a < m - 1; a++) for (let b = a + 1; b < m; b++) {
      const angle = 2 * Math.PI * ((s * (++pair) * 0.6180339887498949) % 1), c = Math.cos(angle), sn = Math.sin(angle);
      R = R.map(row => { const out2 = row.slice(); out2[a] = c * row[a] - sn * row[b]; out2[b] = sn * row[a] + c * row[b]; return out2; });
    }
    out.push(R);
  }
  return out;
}

function kaiser(A, normalize) {
  if (!normalize) return { B: A, w: null };
  const w = A.map(row => Math.sqrt(row.reduce((s, v) => s + v * v, 0)));
  return { B: A.map((row, i) => row.map(v => (w[i] > 0 ? v / w[i] : 0))), w };
}
const unKaiser = (L, w) => (w ? L.map((row, i) => row.map(v => v * w[i])) : L);

export function varimax(A, { normalize = true, tolerance = 1e-12, maxIterations = 5000 } = {}) {
  const p = A.length, m = A[0].length;
  if (!A.every(row => row.every(Number.isFinite))) return { error: 'loadings_not_finite' }; // as stats::varimax: "infinite or missing values"
  // a column with (next to) nothing in it is not a factor to turn: it is left where it is (a factor holding less
  // than a millionth of the largest one's loadings)
  const size = A[0].map((_, j) => Math.sqrt(A.reduce((s, row) => s + row[j] * row[j], 0))), largest = Math.max(...size);
  const live = size.map((v, j) => (v > 1e-6 * largest ? j : -1)).filter(j => j >= 0);
  if (live.length < 2) return { loadings: A.map(r => r.slice()), phi: null, converged: true, iterations: 0 };
  if (live.length < m) {
    const part = varimax(A.map(row => live.map(j => row[j])), { normalize, tolerance, maxIterations });
    if (part.error) return part;
    return { ...part, loadings: A.map((row, i) => { const out = row.slice(); live.forEach((j, q) => { out[j] = part.loadings[i][q]; }); return out; }) };
  }
  const { B, w } = kaiser(A, normalize);
  // Kaiser's criterion: the variance of the squared loadings, added over the factors
  const criterion = Z => Z[0].reduce((s, _, j) => { let s2 = 0, s4 = 0; for (const row of Z) { const q = row[j] * row[j]; s2 += q; s4 += q * q; } return s + s4 - s2 * s2 / p; }, 0);
  // The loadings as given are the first candidate: a turn is taken only when it raises the criterion. Where the
  // criterion is the same for every turn (three items 60 degrees apart) the loadings stay as given, as stats::varimax
  // (its rotation matrix is then the identity); before, such a matrix came back turned by an arbitrary angle.
  let best = { Z: B.map(r => r.slice()), value: criterion(B), given: true }, total = 0, anyConverged = false;
  for (const start of starts(m)) {
    // Kaiser's own method: for each pair of factors the angle that maximises the criterion in their plane is known
    // in closed form (Kaiser 1958, equation 13 with the normal weighting); the pairs are swept until no angle is left.
    // Unlike an iteration on the gradient this cannot rest on a saddle point: each plane is maximised exactly.
    const Z = mul(B, start);
    let converged = false, sweeps = 0;
    for (; sweeps < maxIterations && !converged; sweeps++) {
      let largest = 0;
      for (let a = 0; a < m - 1; a++) for (let b = a + 1; b < m; b++) {
        let sa = 0, sb = 0, sc = 0, sd = 0;
        for (const row of Z) { const u = row[a] * row[a] - row[b] * row[b], v = 2 * row[a] * row[b]; sa += u; sb += v; sc += u * u - v * v; sd += 2 * u * v; }
        const num = sd - 2 * sa * sb / p, den = sc - (sa * sa - sb * sb) / p;
        if (Math.abs(num) + Math.abs(den) < 1e-300) continue;
        const angle = Math.atan2(num, den) / 4;
        if (Math.abs(angle) <= tolerance) continue;
        largest = Math.max(largest, Math.abs(angle));
        const c = Math.cos(angle), sn = Math.sin(angle);
        for (const row of Z) { const x = row[a], y = row[b]; row[a] = c * x + sn * y; row[b] = -sn * x + c * y; }
      }
      if (largest <= tolerance) converged = true;
    }
    total += sweeps;
    const value = criterion(Z);
    anyConverged = anyConverged || converged;
    if (converged && value > best.value + 1e-9 * (1 + Math.abs(best.value))) best = { Z, value };
  }
  if (!anyConverged) return { loadings: A.map(r => r.slice()), phi: null, converged: false, iterations: total };
  return { loadings: unKaiser(best.Z, w), phi: null, converged: true, iterations: total };
}

export function oblimin(A, { normalize = false, tolerance = 1e-10, maxIterations = 20000 } = {}) {
  const m = A[0].length;
  if (m < 2) return { loadings: A.map(r => r.slice()), phi: [[1]], converged: true, iterations: 0 };
  const { B, w } = kaiser(A, normalize);
  const at = Tm => {
    const Ti = invert(Tm);
    if (!Ti) return null;
    const L = mul(B, T(Ti));
    let f = 0;
    const Gq = L.map(row => { const sq = row.map(v => v * v), all = sq.reduce((s, v) => s + v, 0); return row.map((v, j) => { f += sq[j] * (all - sq[j]) / 4; return v * (all - sq[j]); }); });
    const G = T(mul(mul(T(L), Gq), Ti)).map(row => row.map(v => -v));
    return { L, f, G };
  };
  // Several starts, the lowest criterion kept (a rotation criterion has local minima). GPArotation starts from the
  // identity only; when another start wins here the result says which (start, 0 = identity) and keeps the criterion
  // the identity start reached (identityStart), so the difference from R is declared.
  let best = null, total = 0, startNo = -1, fromIdentity = null;
  for (const start of starts(m)) {
    startNo++;
  let Tm = start, cur = at(Tm), step = 1, converged = false, iterations = 0;
  if (!cur) continue;
  for (; iterations < maxIterations; iterations++) {
    // the part of the gradient that keeps the columns of T at unit length
    const dot = Tm[0].map((_, j) => Tm.reduce((s, row, i) => s + row[j] * cur.G[i][j], 0));
    const Gp = cur.G.map((row, i) => row.map((v, j) => v - Tm[i][j] * dot[j]));
    const s = Math.sqrt(Gp.reduce((a, row) => a + row.reduce((b, v) => b + v * v, 0), 0));
    if (s < tolerance) { converged = true; break; }
    step *= 2;
    let next = null, Tn = null;
    for (let tries = 0; tries < 60; tries++, step /= 2) {
      const X = Tm.map((row, i) => row.map((v, j) => v - step * Gp[i][j]));
      const len = X[0].map((_, j) => Math.sqrt(X.reduce((a, row) => a + row[j] * row[j], 0)));
      Tn = X.map(row => row.map((v, j) => v / len[j]));
      const trial = at(Tn);
      if (trial && cur.f - trial.f > 0.5 * s * s * step) { next = trial; break; }
    }
    if (!next) { converged = s < 1e-6; break; } // no step lowers the criterion further: at its floor to rounding
    Tm = Tn; cur = next;
  }
  total += iterations;
  if (converged && startNo === 0) fromIdentity = cur.f;
  if (converged && (!best || cur.f < best.f - 1e-9 * (1 + Math.abs(best.f)))) best = { L: cur.L, f: cur.f, Tm, start: startNo };
  }
  if (!best) return { loadings: A.map(r => r.slice()), phi: identity(m), converged: false, iterations: total };
  return { loadings: unKaiser(best.L, w), phi: mul(T(best.Tm), best.Tm), converged: true, iterations: total, criterion: best.f, start: best.start,
    ...(best.start > 0 && fromIdentity != null ? { identityStart: { criterion: fromIdentity } } : {}) };
}

export function promax(A, { power = 4, normalize = true } = {}) {
  const m = A[0].length;
  if (m < 2) return { loadings: A.map(r => r.slice()), phi: [[1]], converged: true, iterations: 0 };
  const v = varimax(A, { normalize });
  if (v.error || !v.converged) return v.error ? v : { error: 'rotation_not_converged' };
  const V = v.loadings, Q = V.map(row => row.map(x => x * Math.abs(x) ** (power - 1)));
  const VVi = invertSpd(mul(T(V), V));
  if (!VVi) return { error: 'rotation_failed' };
  let U = mul(VVi, mul(T(V), Q));
  const UUi = invertSpd(mul(T(U), U));
  if (!UUi) return { error: 'rotation_failed' };
  U = U.map(row => row.map((x, j) => x * Math.sqrt(UUi[j][j])));
  const phi = invertSpd(mul(T(U), U));
  if (!phi) return { error: 'rotation_failed' };
  return { loadings: mul(V, U), phi, converged: true, iterations: v.iterations };
}
