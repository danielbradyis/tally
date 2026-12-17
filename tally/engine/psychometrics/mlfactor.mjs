// Maximum-likelihood common-factor extraction from a correlation matrix. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published mathematics (Joreskog 1967, Psychometrika 32:443; Lawley and Maxwell 1971, Factor
// Analysis as a Statistical Method, chapter 4):
//   For uniquenesses psi (the diagonal of Psi), let e_1 >= ... >= e_p be the eigenvalues of
//   Psi^(-1/2) R Psi^(-1/2) with eigenvectors V. The loadings that minimise the discrepancy for that psi are
//   Lambda = Psi^(1/2) V_m (E_m - I)^(1/2), and the discrepancy
//     F = log|Sigma| - log|R| + trace(R Sigma^-1) - p,  Sigma = Lambda Lambda' + Psi,
//   becomes f(psi) = sum over j > m of (e_j - log e_j - 1), with gradient df/dpsi_i = (Sigma - R)_ii / psi_i^2
//   (so df/dlog psi_i = (Sigma - R)_ii / psi_i; the search runs over log psi).
//   f is minimised over psi inside [lower, 1] (lower 0.005 by default, the usual guard against a uniqueness of
//   zero or below, a "Heywood case") by a quasi-Newton (BFGS) search with projection onto the bounds.
//   Starts: psi_i = (1 - m / (2p)) / (R^-1)_ii (Joreskog 1967) and two more; the lowest minimum is kept. With 30
//   items or fewer one more start per item (that item at the bound) is always added: the three starts can agree on
//   a local minimum while a lower one lies on the bound (test/mlfactor-starts.test.mjs). With more than 30 items
//   those starts are not made (each costs a full search); a start on a bound or starts that disagree are then a
//   sign that the answer may be a local minimum.
//   At most 100 items ('too_many_items' beyond), and a step budget that grows with the number of items.
// Returns { loadings (p rows, m columns, unrotated), uniquenesses, objective, iterations, converged, atBound }
// or { error }: 'too_many_items', 'correlation_matrix_singular', 'eigen_failed'.
import { eigSym, invertSpd } from './common.mjs';

export const MAX_ITEMS = 100; // each step costs an eigen-decomposition (items cubed): beyond this the search is refused, not left to freeze the page

export function mlFactor(R, m, { lower = 0.005, upper = 1, tolerance = 1e-10, maxIterations } = {}) {
  const p = R.length;
  if (p > MAX_ITEMS) return { error: 'too_many_items' };
  const Rinv = invertSpd(R);
  if (!Rinv) return { error: 'correlation_matrix_singular' };
  const budget = maxIterations === undefined ? 300 + 20 * p : maxIterations;
  const clip = v => Math.min(upper, Math.max(lower, v));
  // three starts, the lowest minimum kept (the discrepancy can have more than one local minimum):
  // Joreskog's, every uniqueness one half, and one minus the largest squared correlation of the item
  const starts = [
    Rinv.map((row, i) => clip((1 - m / (2 * p)) / row[i])),
    R.map(() => 0.5),
    R.map((row, i) => clip(1 - Math.max(...row.map((v, j) => (i === j ? 0 : v * v))))),
  ];
  let best = null, runs = 0;
  const run = start => {
    runs++;
    const r = search(R, m, start, { lower, upper, tolerance, budget });
    if (r.error) return r;
    if (!best || (r.converged && !best.converged) || (r.converged === best.converged && r.objective < best.objective - 1e-12)) best = r;
    return null;
  };
  for (const start of starts) { const stop = run(start); if (stop) return stop; }
  // The discrepancy can have several local minima (typical when more factors are asked for than the data hold),
  // and the lower ones nearly always have one item at the bound. The three starts above can all stop at the same
  // higher minimum with no item on a bound (found 26 Nov 2026: 0.80966 against 0.80629), so agreement between them
  // proves nothing: the search is always started once more from each item at the bound (up to 30 items), and the
  // lowest minimum kept.
  if (p <= 30) {
    for (let i = 0; i < p; i++) { const stop = run(starts[0].map((v, j) => (j === i ? lower : v))); if (stop) return stop; }
  }
  best.starts = runs;
  return best;
}

function search(R, m, start, { lower, upper, tolerance, budget }) {
  const p = R.length, maxIterations = budget;
  let failed = false;
  // value, gradient and loadings at psi
  // the search runs over t = log psi (bounded by the logs of the limits): the gradient is then (Sigma - R)_ii / psi_i,
  // of a like size for small and large uniquenesses, which a quasi-Newton search needs to move quickly
  const evaluate = t => {
    const psi = t.map(Math.exp), root = psi.map(Math.sqrt);
    const eig = eigSym(R.map((row, i) => row.map((v, j) => v / (root[i] * root[j]))));
    if (!eig) { failed = true; return null; }
    let f = 0;
    for (let j = m; j < p; j++) { const e = Math.max(eig.values[j], 1e-300); f += e - Math.log(e) - 1; }
    const loadings = psi.map((_, i) => Array.from({ length: m }, (__, q) => root[i] * eig.vectors[i][q] * Math.sqrt(Math.max(eig.values[q] - 1, 0))));
    const g = psi.map((v, i) => { let s = v - R[i][i]; for (let q = 0; q < m; q++) s += loadings[i][q] * loadings[i][q]; return s / v; });
    return { f, g, loadings };
  };
  const lo = Math.log(lower), hi = Math.log(upper);
  const clip = v => Math.min(hi, Math.max(lo, v));
  let x = start.map(v => clip(Math.log(v)));
  let cur = evaluate(x);
  if (!cur) return { error: 'eigen_failed' };
  let H = x.map((_, i) => x.map((__, j) => (i === j ? 1 : 0)));
  const resetH = () => { H = x.map((_, i) => x.map((__, j) => (i === j ? 1 : 0))); };
  const projected = (at, g) => g.map((v, i) => ((at[i] <= lo && v > 0) || (at[i] >= hi && v < 0) ? 0 : v));
  const norm = g => Math.max(...g.map(Math.abs));
  let iterations = 0, converged = false, flat = 0, freeKey = null;
  for (; iterations < maxIterations; iterations++) {
    const free = x.map((v, i) => !((v <= lo && cur.g[i] > 0) || (v >= hi && cur.g[i] < 0)));
    // when a uniqueness reaches or leaves a bound the curvature gathered so far no longer fits: start it afresh
    const key = free.join('');
    if (key !== freeKey) { if (freeKey !== null) resetH(); freeKey = key; }
    const pg = cur.g.map((v, i) => (free[i] ? v : 0));
    if (norm(pg) <= tolerance) { converged = true; break; }
    let d = x.map((_, i) => { if (!free[i]) return 0; let s = 0; for (let j = 0; j < p; j++) if (free[j]) s -= H[i][j] * pg[j]; return s; });
    let slope = d.reduce((s, v, i) => s + v * pg[i], 0);
    if (!(slope < 0)) { resetH(); d = pg.map(v => -v); slope = -pg.reduce((s, v) => s + v * v, 0); }
    let t = 1, next = null, xn = null;
    for (let tries = 0; tries < 40; tries++, t /= 2) {
      xn = x.map((v, i) => clip(v + t * d[i]));
      const trial = evaluate(xn);
      if (failed) return { error: 'eigen_failed' };
      const predicted = cur.g.reduce((s, v, i) => s + v * (xn[i] - x[i]), 0);
      if (trial.f <= cur.f + 1e-4 * predicted) { next = trial; break; }
      // close to the minimum the change in f is lost in rounding: there a step is taken when it shrinks the gradient
      if (trial.f <= cur.f + 1e-13 * (1 + Math.abs(cur.f)) && norm(projected(xn, trial.g)) < norm(pg)) { next = trial; break; }
    }
    if (!next) {
      // no step lowers f: the search direction is exhausted. Try once more from steepest descent, then stop.
      if (H.every((row, i) => row.every((v, j) => v === (i === j ? 1 : 0)))) { converged = norm(pg) <= 1e-7; break; }
      resetH(); continue;
    }
    const s = xn.map((v, i) => v - x[i]), y = next.g.map((v, i) => v - cur.g[i]);
    const sy = s.reduce((a, v, i) => a + v * y[i], 0);
    if (sy > 1e-10 * Math.sqrt(s.reduce((a, v) => a + v * v, 0) * y.reduce((a, v) => a + v * v, 0))) {
      const Hy = H.map(row => row.reduce((a, v, j) => a + v * y[j], 0)), yHy = y.reduce((a, v, i) => a + v * Hy[i], 0);
      for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) H[i][j] += ((1 + yHy / sy) * s[i] * s[j] - Hy[i] * s[j] - s[i] * Hy[j]) / sy;
    }
    // once a uniqueness sits on its bound the gradient carries rounding noise near 1e-8 and the strict test above is
    // never met: the search has also settled when three steps in a row no longer lower f and the gradient is small
    flat = cur.f - next.f <= 1e-13 * (1 + Math.abs(cur.f)) ? flat + 1 : 0;
    x = xn; cur = next;
    if (flat >= 3 && norm(projected(x, cur.g)) <= 1e-6) { converged = true; iterations++; break; }
  }
  // columns ordered by the variance they explain, each with a positive sum (a fixed, repeatable sign)
  const loadings = cur.loadings.map(row => row.slice());
  for (let q = 0; q < m; q++) { let s = 0; for (let i = 0; i < p; i++) s += loadings[i][q]; if (s < 0) for (let i = 0; i < p; i++) loadings[i][q] = -loadings[i][q]; }
  return { loadings, uniquenesses: x.map(v => (v <= lo ? lower : Math.min(upper, Math.exp(v)))), objective: cur.f, iterations, converged, atBound: x.map((v, i) => (v <= lo ? i : -1)).filter(i => i >= 0) };
}
