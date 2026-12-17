// Tally's non-metric multidimensional scaling (catalogue row 17.7; batch 6, 25 November 2026).
//
// Method, written from the published mathematics:
//   Kruskal JB (1964a) Multidimensional scaling by optimizing goodness of fit to a nonmetric
//     hypothesis. Psychometrika 29: 1-27 (stress, formula 1: S = sqrt(S* / T*),
//     S* = sum (d - dhat)^2, T* = sum d^2, over the pairs of objects).
//   Kruskal JB (1964b) Nonmetric multidimensional scaling: a numerical method. Psychometrika
//     29: 115-129 (the monotone least-squares fit dhat by pooling neighbouring blocks that are
//     out of order, and the gradient of S with respect to the coordinates).
//   Polak E, Ribiere G (1969) Note sur la convergence de methodes de directions conjuguees.
//     Revue francaise d'informatique et de recherche operationnelle 16: 35-43 (the direction
//     update), with the sufficient-decrease step rule of Armijo L (1966) Pacific J Math 16: 1-3.
//
// The quantity minimised is Kruskal's stress (formula 1), the same one R's MASS::isoMDS
// minimises (its printed value is this times 100). The search is a descent from the starting
// configuration: every accepted step lowers the stress, so from the same start it runs down the
// valley and stops where the gradient is zero. Why it agrees with the reference: the stress of
// any given configuration equals the reference's to rounding (both tie rules), every stored
// reference result is a resting point of this search (started there it stays, tested), and from
// three of the four stored starts it ends at the reference's stress to 1e-8. From the fourth
// (fit10) it ends lower (stress 0 against the reference's 0.056; scikit-learn also ends near 0
// there). A non-metric scaling has many local optima, and which one a search reaches depends on
// its steps as well as its start: from one and the same start this search can end lower OR
// HIGHER than another tool's (fresh review, 25 Nov 2026: of 20 fresh matrices 15 agreed with
// isoMDS to 1e-10, 1 ended lower and 4 higher, by up to 0.054). One start is therefore never
// enough. By default the classical start AND 20 seeded random starts (seed 1) are run and the
// lowest stress is kept, so the default result is never above the one from the classical start
// alone; a search that ran from one start only (a given start, or randomStarts 0) carries the
// warning 'one_start_only_another_could_fit_better'.
//
// Ties in the dissimilarities (Kruskal 1964a, section 3, gives two approaches; tools differ):
//   'order'   the reference rule (MASS::isoMDS): tied pairs keep the order in which the pairs
//             are listed ((1,2), (1,3), ..., (1,n), (2,3), ...), and the fitted values must not
//             decrease along that order. This is the default.
//   'primary' Kruskal's primary approach: tied pairs are free, that is, inside a block of equal
//             dissimilarities the pairs are put in the order of their current distances.
// Two dissimilarities are tied only when they are exactly equal as stored.
//
// Results are identified only up to a shift, a turn, a mirror image and the size of the picture.
// The points returned are centred, turned to their principal axes (largest spread first, sign
// rule of ./mat.mjs) and sized so that the mean squared distance from the centre is 1. Compare
// two results by their stress and by the distances between the points, never by coordinates.
//
// Random starts are drawn with the engine's own generator (../resampling/rng.mjs), uniform on
// (-1, 1), row by row, one start after another from the one seeded stream; the result says so.
//
// No dependency beyond ../linalg (through ./multivariate.mjs and ./mat.mjs). All code MIT, written for Tally.

import { createMultivariate } from './multivariate.mjs';
import { createMat } from './mat.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';

const bad = m => { throw new Error('nmds: ' + m); };

export const NMDS_MAX_OBJECTS = 1448; // as classical scaling (./multivariate.mjs MAX_ELEMENTS)
export const NMDS_MAX_STARTS = 1000;
export const NMDS_STARTS_DEFAULT = 20; // seeded random starts beside the classical one, when no start is given
export const NMDS_SEED_DEFAULT = 1; // their seed, when none is given
export const NMDS_MAXIT_DEFAULT = 5000;
export const NMDS_TOL_DEFAULT = 1e-10; // size of the gradient, made free of the picture's size
export const NMDS_ZERO_STRESS = 1e-10; // at or below this the fit is perfect and the search stops
export const NMDS_TIE_RULES = Object.freeze(['order', 'primary']);

// The dissimilarities as a list of pairs (i < j), in the order (1,2), (1,3), ..., (2,3), ...
function readDissimilarities(D) {
  if (!Array.isArray(D) || !D.length || !D.every(r => Array.isArray(r) && r.length === D.length)) bad('the dissimilarities must be a square table, one row and one column for each object');
  const n = D.length;
  if (n < 3) bad('at least three objects are needed');
  if (n > NMDS_MAX_OBJECTS) bad('at most ' + NMDS_MAX_OBJECTS + ' objects');
  let big = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = D[i][j];
    if (typeof v !== 'number' || !Number.isFinite(v)) bad('the dissimilarity between objects ' + (i + 1) + ' and ' + (j + 1) + ' is missing or not a number; every pair needs a value');
    big = Math.max(big, Math.abs(v));
  }
  const dis = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(D[i][i]) > 1e-10 * big) bad('the dissimilarity of object ' + (i + 1) + ' with itself must be zero');
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(D[i][j] - D[j][i]) > 1e-10 * big) bad('the table is not symmetric: objects ' + (i + 1) + ' and ' + (j + 1) + ' have two different dissimilarities');
      const v = (D[i][j] + D[j][i]) / 2;
      if (!(v > 0)) bad('zero or negative dissimilarity between objects ' + (i + 1) + ' and ' + (j + 1) + '; merge objects that are the same, or leave one out');
      dis.push(v);
    }
  }
  return { n, dis };
}

function readPoints(P, n, k, what) {
  if (!Array.isArray(P) || P.length !== n || !P.every(r => Array.isArray(r) && r.length === k)) bad(what + ' must have one row for each object (' + n + ') and one column for each dimension (' + k + ')');
  const x = new Float64Array(n * k);
  for (let i = 0; i < n; i++) for (let s = 0; s < k; s++) {
    const v = P[i][s];
    if (typeof v !== 'number' || !Number.isFinite(v)) bad(what + ': row ' + (i + 1) + ' holds a missing value or something that is not a number');
    x[i * k + s] = v;
  }
  return x;
}

// The pairs sorted by dissimilarity (ascending; equal ones in pair order) and the blocks of ties.
function rankPairs(dis) {
  const order = dis.map((_, i) => i).sort((a, b) => dis[a] - dis[b] || a - b);
  const blocks = []; // [from, to) runs of exactly equal dissimilarities, length 2 or more
  for (let a = 0; a < order.length;) {
    let b = a + 1;
    while (b < order.length && dis[order[b]] === dis[order[a]]) b++;
    if (b - a > 1) blocks.push([a, b]);
    a = b;
  }
  return { order, blocks };
}

// Monotone (non-decreasing) least-squares fit to y: neighbouring blocks that are out of order
// are pooled into their mean until none is left (Kruskal 1964b, section 5).
function monotoneFit(y) {
  const m = y.length, sum = new Float64Array(m), count = new Int32Array(m), out = new Float64Array(m);
  let top = -1;
  for (let i = 0; i < m; i++) {
    top++; sum[top] = y[i]; count[top] = 1;
    while (top > 0 && sum[top - 1] * count[top] > sum[top] * count[top - 1]) {
      sum[top - 1] += sum[top]; count[top - 1] += count[top]; top--;
    }
  }
  for (let b = 0, i = 0; b <= top; b++) { const v = sum[b] / count[b]; for (let c = 0; c < count[b]; c++) out[i++] = v; }
  return out;
}

export function createNmds({ la } = {}) {
  if (!la) bad('the linear algebra module is needed');
  const mv = createMultivariate({ la }), mat = createMat(la);

  // Stress of the configuration x (n by k, flat) and, when wanted, its gradient.
  function evaluate(x, n, k, rank, ties, wantGradient) {
    const m = n * (n - 1) / 2, d = new Float64Array(m);
    let T = 0;
    for (let i = 0, q = 0; i < n; i++) for (let j = i + 1; j < n; j++, q++) {
      let s = 0;
      for (let c = 0; c < k; c++) { const u = x[i * k + c] - x[j * k + c]; s += u * u; }
      d[q] = Math.sqrt(s); T += s;
    }
    if (!(T > 0)) return { stress: NaN, d, dhat: null, T: 0 };
    let order = rank.order;
    if (ties === 'primary' && rank.blocks.length) {
      order = order.slice();
      for (const [a, b] of rank.blocks) {
        const part = order.slice(a, b).sort((u, v) => d[u] - d[v] || u - v);
        for (let i = a; i < b; i++) order[i] = part[i - a];
      }
    }
    const sorted = new Float64Array(m);
    for (let r = 0; r < m; r++) sorted[r] = d[order[r]];
    const fitted = monotoneFit(sorted), dhat = new Float64Array(m);
    let S = 0;
    for (let r = 0; r < m; r++) { dhat[order[r]] = fitted[r]; const u = sorted[r] - fitted[r]; S += u * u; }
    const stress = Math.sqrt(S / T), res = { stress, d, dhat, T, S };
    if (wantGradient) {
      const g = new Float64Array(n * k);
      if (S > 0) {
        for (let i = 0, q = 0; i < n; i++) for (let j = i + 1; j < n; j++, q++) {
          if (!(d[q] > 0)) continue; // two points on one spot: the pair has no direction (Kruskal 1964b, section 7)
          const w = stress * ((d[q] - dhat[q]) / S - d[q] / T) / d[q];
          for (let c = 0; c < k; c++) { const u = w * (x[i * k + c] - x[j * k + c]); g[i * k + c] += u; g[j * k + c] -= u; }
        }
      }
      res.g = g;
    }
    return res;
  }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  function centre(x, n, k) {
    for (let c = 0; c < k; c++) { let s = 0; for (let i = 0; i < n; i++) s += x[i * k + c]; s /= n; for (let i = 0; i < n; i++) x[i * k + c] -= s; }
    return x;
  }

  // Descent from x0. Returns { x, stress, iterations, converged }.
  function descend(x0, n, k, rank, ties, maxit, tol) {
    let x = centre(Float64Array.from(x0), n, k), f = evaluate(x, n, k, rank, ties, true);
    if (!(f.T > 0)) bad('every point of the starting configuration is on the same spot');
    let p = null, gPrev = null, step = 0, iterations = 0, converged = false;
    while (true) {
      const g = f.g, gg = dot(g, g), size = Math.sqrt(dot(x, x));
      // The gradient shrinks as the picture grows; times the picture's size it does not.
      if (f.stress <= NMDS_ZERO_STRESS || Math.sqrt(gg) * size <= tol) { converged = true; break; }
      if (iterations >= maxit) break;
      let steepest = !p;
      if (p) {
        const beta = Math.max(0, (gg - dot(g, gPrev)) / dot(gPrev, gPrev));
        for (let i = 0; i < p.length; i++) p[i] = beta * p[i] - g[i];
        if (!(dot(p, g) < 0)) steepest = true;
      }
      if (steepest) { p = new Float64Array(g.length); for (let i = 0; i < p.length; i++) p[i] = -g[i]; }
      let moved = null;
      for (let attempt = 0; attempt < 2 && !moved; attempt++) {
        const slope = dot(p, g), pn = Math.sqrt(dot(p, p));
        let t = step > 0 ? Math.min(2 * step, size / pn) : 0.1 * size / pn;
        for (let h = 0; h < 70; h++, t /= 2) {
          const y = new Float64Array(x.length);
          for (let i = 0; i < y.length; i++) y[i] = x[i] + t * p[i];
          const fy = evaluate(y, n, k, rank, ties, true);
          if (fy.T > 0 && fy.stress <= f.stress + 1e-4 * t * slope && fy.stress < f.stress) { moved = { y, fy, t }; break; }
        }
        if (!moved) {
          if (steepest) break;
          steepest = true; for (let i = 0; i < p.length; i++) p[i] = -g[i]; // try once more straight downhill
        }
      }
      iterations++;
      if (!moved) { converged = true; break; } // no shorter step lowers the stress: as far down as numbers allow
      gPrev = g; x = moved.y; f = moved.fy; step = moved.t;
    }
    return { x, stress: f.stress, iterations, converged };
  }

  // Centred, turned to principal axes, mean squared distance from the centre 1.
  function standardise(x, n, k) {
    centre(x, n, k);
    const C = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) C[a][b] += x[i * k + a] * x[i * k + b];
    const total = C.reduce((s, r, a) => s + r[a], 0), scale = Math.sqrt(n / total);
    const V = k > 1 ? mat.eigDesc(C).vectors : [[1]];
    const P = [];
    for (let i = 0; i < n; i++) {
      const row = new Array(k).fill(0);
      for (let c = 0; c < k; c++) for (let a = 0; a < k; a++) row[c] += x[i * k + a] * V[a][c];
      P.push(row.map(v => v * scale));
    }
    if (k === 1) { const big = P.reduce((u, r) => (Math.abs(r[0]) > Math.abs(u) ? r[0] : u), 0); if (big < 0) for (const r of P) r[0] = -r[0]; }
    return P;
  }
  const flat = (P, n, k) => { const x = new Float64Array(n * k); for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) x[i * k + c] = P[i][c]; return x; };

  function readTies(options) {
    const ties = options.ties === undefined ? 'order' : options.ties;
    if (!NMDS_TIE_RULES.includes(ties)) bad('ties must be "order" or "primary"');
    return ties;
  }
  const conventions = (ties, starts) => ({
    stress: 'Kruskal stress, formula 1: square root of [sum (distance - fitted)^2 / sum distance^2], as a fraction (MASS::isoMDS prints it times 100)',
    fit: 'monotone least-squares fit of the distances to the order of the dissimilarities (pool neighbouring blocks that are out of order)',
    ties: ties === 'order'
      ? 'tied dissimilarities keep the order of the pairs (1,2), (1,3), ..., (2,3), ...; the rule of MASS::isoMDS'
      : 'tied dissimilarities are free: inside a tie the pairs follow their current distances (Kruskal\'s primary approach)',
    tieTest: 'two dissimilarities are tied only when exactly equal',
    points: 'centred, turned to principal axes, mean squared distance from the centre 1; only the stress and the distances between points are comparable between programs',
    pairs: 'distances and fitted values are listed for the pairs (1,2), (1,3), ..., (1,n), (2,3), ...',
    search: 'descent on the stress (Kruskal 1964 gradient, Polak-Ribiere directions, Armijo step rule); a local optimum, which depends on the start',
    ...(starts ? { starts } : {}),
  });

  /**
   * Stress of a given configuration. D: n by n dissimilarities; points: n by k coordinates.
   * options.ties: 'order' (default, the reference rule) or 'primary'.
   * Returns { n, k, pairs, stress, stressPercent, distances, fitted, ties, tiedPairs, conventions, warnings }.
   */
  function nmdsStress(D, points, options = {}) {
    const { n, dis } = readDissimilarities(D), ties = readTies(options);
    if (!Array.isArray(points) || !Array.isArray(points[0]) || !points[0].length) bad('the configuration must be a table of coordinates');
    const k = points[0].length, x = readPoints(points, n, k, 'the configuration');
    const rank = rankPairs(dis), f = evaluate(x, n, k, rank, ties, false);
    if (!(f.T > 0)) bad('every point of the configuration is on the same spot, so the stress is not defined');
    const tiedPairs = rank.blocks.reduce((s, [a, b]) => s + (b - a), 0);
    return {
      n, k, pairs: dis.length, stress: f.stress, stressPercent: 100 * f.stress, distances: Array.from(f.d), fitted: Array.from(f.dhat),
      ties, tiedPairs, conventions: conventions(ties), warnings: tiedPairs ? ['tied_dissimilarities_rule_matters'] : [],
    };
  }

  /**
   * Non-metric multidimensional scaling of the dissimilarities D (n by n, symmetric, zero
   * diagonal, every other entry above zero).
   * options: k (dimensions, default 2); start (n by k coordinates; default: classical scaling,
   * cmdscale of ./multivariate.mjs); randomStarts (whole number: that many seeded random starts
   * are tried as well and the lowest stress wins; default 20 with seed 1 when no start is given,
   * 0 when a start is given; a number above 0 asked for by name needs a seed); seed; ties
   * ('order' default, or 'primary'); maxit (default 5000 steps for each start); tol (default 1e-10).
   * Returns { n, k, pairs, stress, stressPercent, startStress, points, distances, fitted,
   * iterations, converged, start, starts: [{ start, startStress, stress, iterations, converged }],
   * best, seed, generator, ties, tiedPairs, conventions, warnings }.
   * warnings: 'search_stopped_before_settling' (maxit reached), 'tied_dissimilarities_rule_matters',
   * 'perfect_fit_order_only' (stress 0: the picture is one of many that fit the order exactly),
   * 'too_few_objects_for_dimensions' (n <= 2 k + 1: almost any picture fits),
   * 'starts_disagree' (the starts ended at different stress AND the lowest, which is kept, did not come from
   * the classical start: the extra starts changed the answer. Not raised when the classical start is the
   * one kept: random starts nearly always end somewhere worse, so that alone says nothing),
   * 'one_start_only_another_could_fit_better' (the search ran from one start only),
   * 'start_points_on_one_spot_search_may_end_worse' (two points of a start coincide: the pair has
   * no direction to move apart in, so the search can end at a worse picture; give another start),
   * 'classical_start_unavailable' (classical scaling has fewer usable dimensions than k; only
   * with random starts, otherwise refused).
   */
  function nmds(D, options = {}) {
    const { n, dis } = readDissimilarities(D), ties = readTies(options);
    const k = options.k === undefined ? 2 : options.k;
    if (!Number.isInteger(k) || k < 1) bad('k must be a whole number of at least 1');
    if (k > n - 2) bad('k is too large: ' + n + ' objects can be drawn in at most ' + (n - 2) + ' dimensions here');
    const maxit = options.maxit === undefined ? NMDS_MAXIT_DEFAULT : options.maxit;
    if (!Number.isInteger(maxit) || maxit < 1) bad('maxit must be a whole number of at least 1');
    const tol = options.tol === undefined ? NMDS_TOL_DEFAULT : options.tol;
    if (!(tol > 0) || !Number.isFinite(tol)) bad('tol must be a number above 0');
    const byDefault = options.randomStarts === undefined && options.start === undefined;
    const randomStarts = byDefault ? NMDS_STARTS_DEFAULT : options.randomStarts === undefined ? 0 : options.randomStarts;
    if (!Number.isInteger(randomStarts) || randomStarts < 0 || randomStarts > NMDS_MAX_STARTS) bad('randomStarts must be a whole number from 0 to ' + NMDS_MAX_STARTS);
    if (randomStarts > 0 && !byDefault && options.seed === undefined) bad('random starts need a seed, so that the result can be repeated');
    const seed = options.seed === undefined ? NMDS_SEED_DEFAULT : options.seed;
    const rank = rankPairs(dis), warnings = [], candidates = [];
    if (options.start !== undefined) candidates.push({ start: 'given', x: readPoints(options.start, n, k, 'the starting configuration') });
    else {
      let classical = null;
      try { classical = mv.cmdscale(D, { k }).points; } catch (e) {
        if (!randomStarts) bad('classical scaling cannot give a start in ' + k + ' dimensions (' + e.message.replace(/^[a-z]+: /, '') + '); give a start or ask for random starts');
        warnings.push('classical_start_unavailable');
      }
      if (classical) candidates.push({ start: 'classical', x: flat(classical, n, k) });
    }
    let rng = null;
    if (randomStarts > 0) {
      rng = createRng(seed);
      for (let s = 0; s < randomStarts; s++) {
        const x = new Float64Array(n * k);
        for (let i = 0; i < x.length; i++) x[i] = 2 * rng.uniform() - 1;
        candidates.push({ start: 'random ' + (s + 1), x });
      }
    }
    const starts = [];
    let best = -1, bestRun = null;
    candidates.forEach((c, idx) => {
      const f0 = evaluate(centre(Float64Array.from(c.x), n, k), n, k, rank, ties, false);
      if (!(f0.T > 0)) bad('every point of the starting configuration is on the same spot');
      if (f0.d.some(v => !(v > 0)) && !warnings.includes('start_points_on_one_spot_search_may_end_worse')) warnings.push('start_points_on_one_spot_search_may_end_worse');
      const run = descend(c.x, n, k, rank, ties, maxit, tol);
      starts.push({ start: c.start, startStress: f0.stress, stress: run.stress, iterations: run.iterations, converged: run.converged });
      // A later start replaces an earlier one only when lower by more than rounding (1e-12 of the stress).
      if (!bestRun || run.stress < bestRun.stress * (1 - 1e-12)) { best = idx; bestRun = run; }
    });
    const points = standardise(bestRun.x, n, k), f = evaluate(flat(points, n, k), n, k, rank, ties, false);
    const tiedPairs = rank.blocks.reduce((s, [a, b]) => s + (b - a), 0);
    if (!bestRun.converged) warnings.push('search_stopped_before_settling');
    if (tiedPairs) warnings.push('tied_dissimilarities_rule_matters');
    if (f.stress <= NMDS_ZERO_STRESS) warnings.push('perfect_fit_order_only');
    if (n <= 2 * k + 1) warnings.push('too_few_objects_for_dimensions');
    // review of the fix round, row 8: on a default run this was always raised; now only when the result kept is not the classical start's
    if (starts.length > 1 && starts[best].start !== 'classical' && starts.some(s => Math.abs(s.stress - bestRun.stress) > 1e-6)) warnings.push('starts_disagree');
    if (starts.length === 1) warnings.push('one_start_only_another_could_fit_better');
    const startsNote = starts.length === 1
      ? 'one start only (' + starts[0].start + '); another start could end at a lower stress'
      : starts.length + ' starts (' + (candidates[0].start === 'random 1' ? '' : candidates[0].start + ' and ') + randomStarts + ' random, uniform on (-1, 1), generator ' + GENERATOR + ', seed ' + seed + (byDefault && options.seed === undefined ? ', the default' : '') + '); the lowest stress is kept';
    return {
      n, k, pairs: dis.length, stress: f.stress, stressPercent: 100 * f.stress, startStress: starts[best].startStress,
      points, distances: Array.from(f.d), fitted: Array.from(f.dhat),
      iterations: bestRun.iterations, converged: bestRun.converged, start: starts[best].start, starts, best,
      seed: rng ? seed : null, generator: rng ? GENERATOR : null,
      ties, tiedPairs, conventions: conventions(ties, startsNote), warnings,
    };
  }

  return { nmds, nmdsStress };
}
