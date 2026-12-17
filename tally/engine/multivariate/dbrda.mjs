// Tally principal coordinates with a correction for negative eigenvalues, and distance-based
// redundancy analysis (db-RDA, STATS-LIST 18.7). Plain JavaScript, no page, no dependency.
//
// Written from formulas only:
//   Gower (1966) Biometrika 53:325 (principal coordinates: G = -1/2 J D^2 J, J = I - 11'/n).
//   Legendre and Legendre (2012) Numerical Ecology, 3rd ed., 9.3.4 (corrections for negative
//     eigenvalues): Lingoes (1971) d' = sqrt(d^2 + 2 c1) for i != j, c1 = |most negative
//     eigenvalue of G|; Cailliez (1983) d' = d + c2 for i != j, c2 the smallest constant that
//     makes d + c Euclidean (the largest root of det P'(G1 + 2c G2 + c^2/2 J)P = 0, G1 from D^2,
//     G2 from D, P a basis orthogonal to 1; found here by bisection with Newton steps, checked
//     in the tests against the largest eigenvalue of Cailliez's 2n by 2n matrix in NumPy).
//   Legendre and Anderson (1999) Ecol Monogr 69:1; McArdle and Anderson (2001) Ecology 82:290
//     (db-RDA: the RDA of the principal coordinates on the explanatory variables).
// The RDA itself and its permutation tests are the existing rda of ./constrained.mjs.
// Reference (26 Nov 2026): weak. No independent package was run (R and vegan are not
// installed); the numbers are checked against a NumPy hand computation and the invariant
// "db-RDA of Euclidean distances = RDA of the data". The output label says so.
//
// Usage: const db = createDbrda({ la, dist }); db.pcoa(D, options); db.dbrda(D, model, data, options)
// Bad input is refused with a TypeError that starts 'dbrda: '.

import { createConstrained } from './constrained.mjs';
import { N_MAX } from './distance-tests.mjs';

const bad = message => { throw new TypeError('dbrda: ' + message); };
export const NEG_TOL = 1.4901161193847656e-8; // an eigenvalue counts when |value| > 1.49e-8 of the largest (sqrt of machine epsilon, as vegan)
export const CORRECTIONS = Object.freeze(['none', 'lingoes', 'cailliez']);
export const DBRDA_REFERENCE = 'checked against a NumPy hand computation only (weak reference: no independent package)';
const MAX_STEPS = 200; // bisection and Newton steps for the Cailliez constant

const isMissing = u => u === null || u === undefined || (typeof u === 'string' && u.trim() === '') || (typeof u === 'number' && Number.isNaN(u));

export function distanceMatrix(D, what = 'D') {
  if (!Array.isArray(D) || D.length < 3) bad(what + ': a square distance matrix of at least 3 objects is needed');
  const n = D.length;
  if (n > N_MAX) bad(what + ': at most ' + N_MAX + ' objects');
  let big = 0;
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(D[i]) || D[i].length !== n) bad(what + ': the distance matrix must be square');
    for (let j = 0; j < n; j++) {
      const v = D[i][j];
      if (typeof v !== 'number' || !Number.isFinite(v)) bad(what + ': distances must be finite numbers (row ' + (i + 1) + ')');
      if (v < 0) bad(what + ': a distance is negative (row ' + (i + 1) + ')');
      big = Math.max(big, v);
    }
  }
  const tol = 1e-12 * Math.max(big, 1e-300);
  for (let i = 0; i < n; i++) {
    if (D[i][i] > tol) bad(what + ': the diagonal of a distance matrix must be 0');
    for (let j = 0; j < i; j++) if (Math.abs(D[i][j] - D[j][i]) > tol) bad(what + ': the distance matrix is not symmetric (rows ' + (j + 1) + ' and ' + (i + 1) + ')');
  }
  if (!(big > 0)) bad(what + ': every distance is 0');
  return n;
}

// One row per experimental unit: a repeated unit is refused (a mean of distances is not the
// distance between means; average the raw data by unit first, or use strata).
export function checkUnits(unit, n, caller) {
  if (unit === undefined) return null;
  const what = caller === undefined ? '' : caller + ': '; // dbrda itself gives no name: bad() already says 'dbrda: '
  if (!Array.isArray(unit) || unit.length !== n) bad(what + 'one unit label for each row is needed');
  const seen = new Map();
  unit.forEach((u, i) => {
    if (isMissing(u) || !(typeof u === 'string' || typeof u === 'number' || typeof u === 'boolean')) bad(what + 'the unit label of row ' + (i + 1) + ' is missing');
    const key = String(u).trim();
    if (seen.has(key)) bad(what + 'rows ' + (seen.get(key) + 1) + ' and ' + (i + 1) + ' come from the same experimental unit (' + key + '); every row must be a different unit. Average the data of each unit first, or keep the rows and use strata for the permutations');
    seen.set(key, i);
  });
  return unit.map(u => String(u).trim());
}

export function createDbrda({ la, dist } = {}) {
  if (!la || typeof la.eigSym !== 'function') bad('createDbrda needs the linear algebra module (loadLinalg)');
  const co = createConstrained({ la, dist });

  // -1/2 J (f(D)) J for f(d) = d^2 (Gower) or f(d) = d (power 1).
  function centre(D, power) {
    const n = D.length, A = D.map(r => r.map(v => -0.5 * (power === 2 ? v * v : v)));
    const rm = A.map(r => r.reduce((s, v) => s + v, 0) / n), gm = rm.reduce((s, v) => s + v, 0) / n;
    return A.map((r, i) => r.map((v, j) => v - rm[i] - rm[j] + gm));
  }
  const eig = G => { const e = la.eigSym(G); return { values: Array.from(e.values), vectors: e.vectors }; }; // ascending

  // Orthonormal basis (n by n - 1) orthogonal to the vector of ones (Helmert contrasts).
  function helmert(n) {
    return Array.from({ length: n }, (_, i) => Array.from({ length: n - 1 }, (_, k) => {
      const m = k + 1, f = 1 / Math.sqrt(m * (m + 1));
      return i < m ? f : i === m ? -m * f : 0;
    }));
  }
  function sandwich(P, G) { // P' G P
    const n = G.length, k = P[0].length;
    const GP = G.map(r => Array.from({ length: k }, (_, b) => { let s = 0; for (let t = 0; t < n; t++) s += r[t] * P[t][b]; return s; }));
    return Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let t = 0; t < n; t++) s += P[t][a] * GP[t][b]; return s; }));
  }

  // Cailliez's constant: the largest c at which lambda_min(A1 + 2c A2 + c^2/2 I) = 0.
  function cailliez(D) {
    const n = D.length, P = helmert(n);
    const A1 = sandwich(P, centre(D, 2)), A2 = sandwich(P, centre(D, 1));
    const lo1 = eig(A1).values[0], lo2 = eig(A2).values[0];
    const f = c => {
      const e = la.eigSym(A1.map((r, i) => r.map((v, j) => v + 2 * c * A2[i][j] + (i === j ? c * c / 2 : 0))));
      const v = Array.from(e.vectors, row => row[0]);
      let d = 0; // derivative v'(2 A2 + c I) v
      for (let i = 0; i < v.length; i++) { let s = 0; for (let j = 0; j < v.length; j++) s += A2[i][j] * v[j]; d += v[i] * (2 * s + c * v[i]); }
      return { value: e.values[0], slope: d };
    };
    // lambda_min(A(c)) >= lo1 + 2c lo2 + c^2/2: past the larger root of that, A(c) is positive.
    let hi = -2 * lo2 + Math.sqrt(Math.max(4 * lo2 * lo2 - 2 * lo1, 0));
    hi = Math.max(hi, 1e-300) * (1 + 1e-6) + 1e-300;
    let lo = 0, steps = 0, c = hi, fc = f(hi);
    while (!(fc.value > 0) && steps < 60) { hi *= 2; fc = f(hi); steps++; }
    const scale = Math.max(Math.abs(lo1), 1e-300);
    while (steps++ < MAX_STEPS && hi - lo > 4e-16 * hi) {
      // Newton from c, kept inside (lo, hi); otherwise bisect.
      let next = fc.slope > 0 ? c - fc.value / fc.slope : NaN;
      if (!(next > lo && next < hi)) next = (lo + hi) / 2;
      c = next; fc = f(c);
      if (fc.value > 0) hi = c; else lo = c;
      if (Math.abs(fc.value) <= 1e-14 * scale) break;
    }
    return { constant: hi, converged: steps < MAX_STEPS };
  }

  /**
   * Principal coordinates of a distance matrix D (n by n). options.correction: 'none', 'lingoes'
   * or 'cailliez'; by default 'none' when D is Euclidean (no negative eigenvalue beyond
   * 1.49e-8 of the largest) and 'lingoes' when it is not (Legendre and Legendre 2012 9.3.4;
   * Legendre and Anderson 1999 found both corrections give valid tests; Lingoes has a closed
   * form). 'none' with negative eigenvalues is refused, since the axes would not hold all of D.
   * Returns { n, correction, constant, negative (count before correction), eigenvalues (before,
   * descending), correctedEigenvalues, points (n by k, the axes with positive eigenvalues of the
   * corrected matrix), distances (corrected D), label, warnings }.
   */
  function pcoa(D, options = {}) {
    if (options == null || typeof options !== 'object') bad('options must be an object');
    const n = distanceMatrix(D);
    const requested = options.correction;
    if (requested !== undefined && !CORRECTIONS.includes(requested)) bad('correction must be "none", "lingoes" or "cailliez"');
    const G = centre(D, 2), e0 = eig(G), top = e0.values[n - 1];
    if (!(top > 0)) bad('the distances have no positive principal coordinate');
    const negative = e0.values.filter(v => v < -NEG_TOL * top).length;
    const warnings = [];
    let correction = requested ?? (negative ? 'lingoes' : 'none'), constant = 0, Dc = D, e = e0;
    if (correction === 'none' && negative) bad('the distances are not Euclidean (' + negative + ' negative eigenvalues); choose the correction "lingoes" or "cailliez"');
    if (requested === undefined && negative) warnings.push('negative_eigenvalues_corrected_lingoes');
    if (correction === 'lingoes') {
      constant = Math.max(-e0.values[0], 0);
      Dc = D.map((r, i) => r.map((v, j) => (i === j ? 0 : Math.sqrt(v * v + 2 * constant))));
    } else if (correction === 'cailliez') {
      const cz = cailliez(D);
      if (!cz.converged) warnings.push('cailliez_constant_not_converged');
      constant = cz.constant;
      Dc = D.map((r, i) => r.map((v, j) => (i === j ? 0 : v + constant)));
    }
    if (Dc !== D) e = eig(centre(Dc, 2));
    const desc = v => v.slice().reverse();
    const values = desc(e.values), ctop = values[0], keep = [];
    values.forEach((v, a) => { if (v > NEG_TOL * ctop) keep.push(a); });
    const points = Array.from({ length: n }, (_, i) => keep.map(a => e.vectors[i][n - 1 - a] * Math.sqrt(values[a])));
    // sign: the largest absolute coordinate of each axis positive
    keep.forEach((_, a) => {
      let big = 0, at = 0;
      points.forEach((r, i) => { if (Math.abs(r[a]) > big * (1 + 1e-12)) { big = Math.abs(r[a]); at = i; } });
      if (points[at][a] < 0) points.forEach(r => { r[a] = -r[a]; });
    });
    const name = { none: 'no correction (Euclidean)', lingoes: 'Lingoes correction', cailliez: 'Cailliez correction' }[correction];
    return {
      n, correction, constant, negative, eigenvalues: desc(e0.values), correctedEigenvalues: values,
      points, distances: Dc, warnings,
      label: 'Principal coordinates, ' + name + (correction === 'none' ? '' : ' (constant ' + constant.toPrecision(6) + ', ' + negative + ' negative eigenvalues before)'),
    };
  }

  /**
   * Distance-based RDA: the principal coordinates of D (pcoa, with its correction), then the
   * existing rda of those axes on model ({ terms, conditions?, factors? } read from data, as
   * ./constrained.mjs). options: correction (as pcoa), unit (one label per row: a repeated unit
   * is refused), and the rda options permutations (default 9,999), seed (default 1), strata,
   * permutationMatrix, by. Inertia is trace(G) / (n - 1) of the corrected distances.
   * Returns the rda result with kind 'dbrda', species scores removed (the axes are not
   * variables), and { pcoa: { correction, constant, negative, eigenvalues, correctedEigenvalues,
   * label }, label, reference } where label names the method, the correction and the number of
   * permutations, and reference says how the method was checked.
   */
  function dbrda(D, model, data, options = {}) {
    if (options == null || typeof options !== 'object') bad('options must be an object');
    const n = distanceMatrix(D);
    checkUnits(options.unit, n);
    const pc = pcoa(D, { correction: options.correction });
    // scale (standardising the response columns) has no meaning for principal coordinates: every axis would get the
    // same weight and F would be 1. It is left out and said (vegan's capscale gives the same F with scale = TRUE).
    const { unit, correction, scale, ...rest } = options;
    let r;
    try { r = co.rda(pc.points, model, data, rest); } catch (e) { return bad(e.message.replace(/^constrained: (rda: )?/, '')); }
    const { species, residualSpecies, columnSd, ...keep } = r;
    const B = r.test.permutations;
    return {
      ...keep, kind: 'dbrda',
      pcoa: { correction: pc.correction, constant: pc.constant, negative: pc.negative, eigenvalues: pc.eigenvalues, correctedEigenvalues: pc.correctedEigenvalues, label: pc.label },
      warnings: [...pc.warnings, ...(scale ? ['scale_not_used_with_distances'] : [])],
      label: 'Distance-based RDA (Legendre and Anderson 1999): ' + pc.label + '; RDA of the axes' + (B ? '; permutation test, ' + B + ' permutations' + (r.test.seed != null ? ', seed ' + r.test.seed : '') : ''),
      reference: DBRDA_REFERENCE,
    };
  }

  return Object.freeze({ pcoa, dbrda });
}
