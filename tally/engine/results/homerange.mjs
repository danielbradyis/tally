// Tally engine, results: home range and resource selection (catalogue row 18.19, part; statistics batch 13, 8 Dec 2026).
// Plain JavaScript. MIT, Copyright (c) 2026 Daniel Brady.
//
//   createHomeRange({ glm, dist }).homeRange({ x, y }, { method, percent, bandwidth, cells })
//   createHomeRange({ glm, dist }).resourceSelection({ used, available, names, usedAnimal, availableAnimal }, { availableWeight, B, seed, level })
//
// Coordinates are projected (metres or any length unit; areas come back in that unit squared), never latitude and longitude.
// Minimum convex polygon (Mohr 1947): the centroid is the mean of the locations; the locations whose distance from it is at
// most the percent/100 quantile of those distances (linear interpolation, Hyndman and Fan type 7, as adehabitatHR's mcp
// documents) are kept, and the area of their convex hull (Andrew's monotone chain, shoelace formula) returned with the hull.
// Kernel home range (Worton 1989, Ecology 70: 164-168): utilisation distribution f(z) = sum_i exp(-|z - x_i|^2 / 2h^2) /
// (2 pi n h^2), a bivariate normal kernel with one bandwidth h; options.bandwidth 'href' (default): h = sigma n^(-1/6),
// sigma = sqrt((var x + var y) / 2) (the reference bandwidth), or a positive number. f is evaluated at the centres of a
// square grid covering the locations' bounding box widened by 4h on every side (options.cells cells along the longer side,
// default 200); the percent isopleth is the smallest set of cells holding percent of the grid's total volume (cells in
// decreasing order of f), and its area is that number of cells times the cell area. The reference bandwidth over-smooths
// clumped data; the result says so.
// Resource selection (use-availability; Fieberg et al. 2021, J Anim Ecol 90: 1027-1043): logistic regression of used (1) on
// available (0) points with the available points weighted availableWeight (default 5000; the weighted likelihood
// approaches the inhomogeneous Poisson point process as the weight grows) through the engine's GLM; the slopes are log
// relative selection strengths and exp(slope) the relative selection strength for one unit of each covariate. The
// intercept depends on the number of available points and is not reported as meaningful. Stability check on the number
// of available points: the fit is repeated on the first half of the available points and the largest relative change of
// a slope is returned (Fieberg et al. advise adding points until it is small). With animal labels (usedAnimal,
// availableAnimal) the animal is the unit: intervals by a bootstrap that resamples animals with replacement (B, seed;
// percentile, options.level; each replicate fitted by Newton's method from the full fit); without them the GLM's Wald intervals treat points as independent and the result says so.
// Step selection (conditional logistic regression) is not built.
//
// Refusals: x_missing, bad_x, bad_y, unequal_lengths, too_few_points, all_points_same, bad_method, bad_percent,
// bad_bandwidth, bad_cells, used_missing, available_missing, bad_used, bad_available, bad_names, duplicate_names,
// bad_animal, too_few_animals, bad_available_weight, bad_B, seed_needed, bad_seed, bad_level, fit_failed, too_large.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { readNames, readSeed } from './sb10kit.mjs';
import { makeRng } from '../ranks/core.mjs';

const MAX_POINTS = 1e6, MAX_GRID_WORK = 1.5e9, MAX_ABS = 1e12, MAX_GLM_WORK = 3e9;
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h); return s[lo] + (h - lo) * (s[Math.min(lo + 1, s.length - 1)] - s[lo]); };

// convex hull (Andrew's monotone chain) of [x, y] points -> the hull counter-clockwise and its area
export function convexHull(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return { hull: P, area: 0 };
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of P) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let a = 0; for (let i = 0; i < hull.length; i++) { const p = hull[i], q = hull[(i + 1) % hull.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return { hull, area: Math.abs(a) / 2 };
}

// weighted logistic regression by Newton's method (IRLS) with step halving, from start b0; for the bootstrap replicates,
// where the full GLM (its leverages and checks) would be too slow. X rows include the intercept. -> coefficients or null
// (not converged in 100 steps: relative change of the deviance below 1e-12 and of every coefficient below 1e-9).
function irlsLogit(X, y, w, b0) {
  const n = X.length, p = X[0].length; let b = b0.slice();
  const dev = beta => { let d = 0; for (let i = 0; i < n; i++) { let e = 0; for (let j = 0; j < p; j++) e += X[i][j] * beta[j];
    d += w[i] * (y[i] ? (e > 0 ? Math.log1p(Math.exp(-e)) : -e + Math.log1p(Math.exp(e))) : (e > 0 ? e + Math.log1p(Math.exp(-e)) : Math.log1p(Math.exp(e)))); } return 2 * d; };
  let D = dev(b);
  for (let it = 0; it < 100; it++) {
    const H = Array.from({ length: p }, () => new Float64Array(p)), g = new Float64Array(p);
    for (let i = 0; i < n; i++) { let e = 0; const xi = X[i]; for (let j = 0; j < p; j++) e += xi[j] * b[j];
      const mu = e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)), v = w[i] * mu * (1 - mu), r = w[i] * (y[i] - mu);
      for (let a = 0; a < p; a++) { g[a] += xi[a] * r; const va = v * xi[a]; for (let c = 0; c <= a; c++) H[a][c] += va * xi[c]; } }
    for (let a = 0; a < p; a++) for (let c = 0; c < a; c++) H[c][a] = H[a][c];
    const step = solveSpd(H, g); if (!step) return null;
    let t = 1, nb, nD;
    for (let h = 0; h < 30; h++) { nb = b.map((v, j) => v + t * step[j]); nD = dev(nb); if (nD <= D * (1 + 1e-12)) break; t /= 2; }
    if (!(nD <= D * (1 + 1e-12))) return null;
    const small = step.every((s, j) => Math.abs(t * s) <= 1e-9 * Math.max(1, Math.abs(nb[j])));
    const dd = Math.abs(D - nD) / Math.max(1, Math.abs(nD));
    b = nb; D = nD;
    if (small && dd < 1e-12) return b;
  }
  return null;
}
function solveSpd(A, g) {
  const p = g.length, L = Array.from({ length: p }, () => new Float64Array(p));
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (!(s > 1e-14 * Math.abs(A[i][i]))) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; }
  const z = new Float64Array(p); for (let i = 0; i < p; i++) { let s = g[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  const x = new Array(p); for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
  return x;
}

export function createHomeRange({ glm, dist }) {
  function homeRange(input, options = {}) {
    const id = 'home_range', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const method = o.method === undefined ? 'kernel' : o.method;
    if (method !== 'mcp' && method !== 'kernel') return refuse(id, 'bad_method', { allowed: ['mcp', 'kernel'] });
    const percent = o.percent === undefined ? 95 : o.percent, pmax = method === 'kernel' ? 99 : 100;   // a 100% kernel isopleth is set by the grid's padding (science review of batch 13)
    if (!(fin(percent) && percent >= 10 && percent <= pmax)) return refuse(id, 'bad_percent', { min: 10, max: pmax });
    if (!isList(q.x)) return refuse(id, 'x_missing');
    if (!isList(q.y) || q.y.length !== q.x.length) return refuse(id, 'unequal_lengths');
    const n = q.x.length;
    if (n > MAX_POINTS) return refuse(id, 'too_large', { points: n, max: MAX_POINTS });
    for (let i = 0; i < n; i++) { if (!(fin(q.x[i]) && Math.abs(q.x[i]) <= MAX_ABS)) return refuse(id, 'bad_x', { row: i + 1 }); if (!(fin(q.y[i]) && Math.abs(q.y[i]) <= MAX_ABS)) return refuse(id, 'bad_y', { row: i + 1 }); }
    const X = Float64Array.from(q.x), Y = Float64Array.from(q.y);
    let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += X[i]; my += Y[i]; } mx /= n; my /= n;
    if (method === 'mcp') {
      if (n < 5) return refuse(id, 'too_few_points', { min: 5 });
      const d = Float64Array.from(X, (x, i) => Math.hypot(x - mx, Y[i] - my)), cut = q7(Float64Array.from(d).sort(), percent / 100);
      const kept = []; for (let i = 0; i < n; i++) if (d[i] <= cut * (1 + 1e-12)) kept.push([X[i], Y[i]]);
      const h = convexHull(kept);
      if (!(h.area > 0)) return refuse(id, 'all_points_same', { why: 'kept_points_on_a_line' });
      return { method: 'minimum_convex_polygon', percent, centroid: [mx, my], pointsKept: kept.length, points: n, area: h.area, hull: h.hull };
    }
    // kernel
    let h;
    let vx = 0, vy = 0; for (let i = 0; i < n; i++) { vx += (X[i] - mx) ** 2; vy += (Y[i] - my) ** 2; }
    if (o.bandwidth === undefined || o.bandwidth === 'href') {
      if (n < 5) return refuse(id, 'too_few_points', { min: 5 });
      const sigma = Math.sqrt(0.5 * (vx / (n - 1) + vy / (n - 1)));
      if (!(sigma > 0)) return refuse(id, 'all_points_same');
      h = sigma * n ** (-1 / 6);
    } else if (fin(o.bandwidth) && o.bandwidth > 0 && o.bandwidth <= MAX_ABS) h = o.bandwidth;
    else return refuse(id, 'bad_bandwidth');
    const cells = o.cells === undefined ? 200 : o.cells;
    if (!(Number.isInteger(cells) && cells >= 20 && cells <= 2000)) return refuse(id, 'bad_cells', { min: 20, max: 2000 });
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }
    x0 -= 4 * h; x1 += 4 * h; y0 -= 4 * h; y1 += 4 * h;
    const side = Math.max(x1 - x0, y1 - y0) / cells, nx = Math.max(1, Math.ceil((x1 - x0) / side - 1e-9)), ny = Math.max(1, Math.ceil((y1 - y0) / side - 1e-9));
    // separable kernel: exp(-(dx^2 + dy^2) / 2h^2) = ex[i][a] * ey[i][b]; work n (nx + ny) + n nx ny
    if (n * nx * ny > MAX_GRID_WORK) return refuse(id, 'too_large', { work: n * nx * ny, max: MAX_GRID_WORK });
    const cx = Float64Array.from({ length: nx }, (_, a) => x0 + (a + 0.5) * side), cy = Float64Array.from({ length: ny }, (_, b) => y0 + (b + 0.5) * side);
    const f = new Float64Array(nx * ny), ex = new Float64Array(nx), c2 = 1 / (2 * h * h);
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < nx; a++) { const d = cx[a] - X[i]; ex[a] = Math.exp(-d * d * c2); }
      for (let b = 0; b < ny; b++) { const d = cy[b] - Y[i], e = Math.exp(-d * d * c2); if (e < 1e-300) continue; const row = b * nx; for (let a = 0; a < nx; a++) f[row + a] += ex[a] * e; }
    }
    const norm = 1 / (2 * Math.PI * n * h * h); let total = 0;
    for (let k = 0; k < f.length; k++) { f[k] *= norm; total += f[k]; }
    const order = Float64Array.from(f).sort().reverse(), target = (percent / 100) * total;
    let acc = 0, count = 0; while (count < order.length && acc < target) { acc += order[count]; count++; }
    const cellArea = side * side;
    return { method: 'kernel_bivariate_normal', percent, bandwidth: h, bandwidthSource: fin(o.bandwidth) ? 'given' : 'href', points: n,
      area: count * cellArea, cellSize: side, grid: { nx, ny, x0, y0 }, volumeOnGrid: total * cellArea,
      warnings: fin(o.bandwidth) ? [] : ['href_oversmooths_clumped_or_multimodal_use'] };
  }

  function resourceSelection(input, options = {}) {
    const id = 'resource_selection', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const W = o.availableWeight === undefined ? 5000 : o.availableWeight;
    if (!(fin(W) && W >= 1 && W <= 1e6)) return refuse(id, 'bad_available_weight', { min: 1, max: 1e6 });
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(fin(level) && level > 0.5 && level < 1)) return refuse(id, 'bad_level');
    const rows = (v, what) => {
      if (!isList(v) || v.length < 1) return refuse(id, what + '_missing');
      if (!isList(v[0])) return refuse(id, 'bad_' + what);
      const p = v[0].length; if (p < 1 || p > 20) return refuse(id, 'bad_' + what, { columns: '1 to 20' });
      for (let i = 0; i < v.length; i++) { const r = v[i]; if (!isList(r) || r.length !== p) return refuse(id, 'bad_' + what, { row: i + 1 });
        for (const c of r) if (!(fin(c) && Math.abs(c) <= MAX_ABS)) return refuse(id, 'bad_' + what, { row: i + 1 }); }
      return { rows: v, p };
    };
    const U = rows(q.used, 'used'); if (U.ok === false) return U;
    const Av = rows(q.available, 'available'); if (Av.ok === false) return Av;
    if (U.p !== Av.p) return refuse(id, 'bad_available', { columns: U.p });
    const p = U.p, nu = q.used.length, na = q.available.length, N = nu + na;
    if (N > 2e5) return refuse(id, 'too_large', { points: N, max: 2e5 });
    if (nu < p + 2 || na < p + 2) return refuse(id, 'too_few_points', { min: p + 2 });
    let names = Array.from({ length: p }, (_, j) => 'x' + (j + 1));
    if (q.names !== undefined) { const r = readNames(id, q.names, p, 'names'); if (r.ok === false) return r; names = r.names; }
    let ua = null, aa = null;
    if (q.usedAnimal !== undefined || q.availableAnimal !== undefined) {
      const lab = (v, len) => isList(v) && v.length === len && Array.from(v).every(s => (typeof s === 'string' && s.length > 0 && s.length <= 200 && s !== '__proto__') || Number.isInteger(s));
      if (!lab(q.usedAnimal, nu) || !lab(q.availableAnimal, na)) return refuse(id, 'bad_animal');
      ua = Array.from(q.usedAnimal, s => typeof s + ':' + s); aa = Array.from(q.availableAnimal, s => typeof s + ':' + s);
    }
    const fit = (uIdx, aIdx) => {
      const data = { y: [], w: [] }; for (let j = 0; j < p; j++) data['c' + j] = [];
      for (const i of uIdx) { data.y.push(1); data.w.push(1); for (let j = 0; j < p; j++) data['c' + j].push(q.used[i][j]); }
      for (const i of aIdx) { data.y.push(0); data.w.push(W); for (let j = 0; j < p; j++) data['c' + j].push(q.available[i][j]); }
      let f; try { f = glm.fit({ response: 'y', family: 'binomial', link: 'logit', terms: names.map((_, j) => 'c' + j), weights: 'w', control: { maxit: 200 } }, data); } catch (e) { return null; }
      return f && f.ok && f.converged !== false ? f : null;
    };
    const all = (len) => Array.from({ length: len }, (_, i) => i);
    // work: each bootstrap fit about 30 Newton steps (with halving) of N (p + 1)^2
    const per = 30 * N * (p + 1) * (p + 1);
    let B = 0, seed = null;
    if (ua) {
      B = o.B === undefined ? 999 : o.B;
      if (!(Number.isInteger(B) && B >= 99 && B <= 9999)) return refuse(id, 'bad_B', { min: 99, max: 9999 });
      const s = readSeed(id, o.seed); if (s.ok === false) return s; seed = s.seed;
    } else if (o.B !== undefined || o.seed !== undefined) return refuse(id, 'bad_animal', { why: 'bootstrap_needs_animals' });
    // also without animals: the two fits alone (code review of batch 13: 200,000 rows ran 6.6 s uncapped)
    if ((B + 2) * per > MAX_GLM_WORK || 2 * per > 4e7) return refuse(id, 'too_large', { work: (B + 2) * per, max: MAX_GLM_WORK });
    const f = fit(all(nu), all(na));
    if (!f) return refuse(id, 'fit_failed');
    const slope = names.map((_, j) => f.coefficients[j + 1]);
    // every second available point, so the half does not follow the input order (e.g. sorted by animal) (science review)
    const half = fit(all(nu), Array.from({ length: Math.ceil(na / 2) }, (_, i) => 2 * i));
    let stability = null;
    if (half) { stability = 0; slope.forEach((b, j) => { stability = Math.max(stability, Math.abs(half.coefficients[j + 1] - b) / Math.max(Math.abs(b), 1e-12)); }); }
    let interval = null, animals = null, failed = 0;
    if (ua) {
      const ids = [...new Set([...ua, ...aa])]; animals = ids.length;
      if (animals < 5) return refuse(id, 'too_few_animals', { min: 5 });
      const byU = new Map(ids.map(k => [k, []])), byA = new Map(ids.map(k => [k, []]));
      ua.forEach((k, i) => byU.get(k).push(i)); aa.forEach((k, i) => byA.get(k).push(i));
      const rng = makeRng(seed), draws = names.map(() => []);
      for (let b = 0; b < B; b++) {
        const uI = [], aI = [];
        for (let t = 0; t < animals; t++) { const k = ids[rng.below(animals)]; for (const i of byU.get(k)) uI.push(i); for (const i of byA.get(k)) aI.push(i); }
        const g = uI.length >= p + 2 && aI.length >= p + 2 ? irlsLogit([...uI.map(i => [1, ...q.used[i]]), ...aI.map(i => [1, ...q.available[i]])],
          [...uI.map(() => 1), ...aI.map(() => 0)], [...uI.map(() => 1), ...aI.map(() => W)], f.coefficients) : null;
        if (!g) { failed++; continue; }
        names.forEach((_, j) => draws[j].push(g[j + 1]));
      }
      if (failed > 0.1 * B) return refuse(id, 'fit_failed', { why: 'bootstrap_fits_failed', failed, B });
      interval = draws.map(d => { const s = Float64Array.from(d).sort(); return [q7(s, (1 - level) / 2), q7(s, (1 + level) / 2)]; });
    }
    const z = -dist.normInv((1 - level) / 2);
    return {
      method: 'weighted_use_availability_logistic', availableWeight: W, used: nu, available: na, level,
      covariates: names.map((nm, j) => ({ name: nm, logRss: slope[j], rss: Math.exp(slope[j]), se: f.se[j + 1],
        interval: interval ? interval[j] : [slope[j] - z * f.se[j + 1], slope[j] + z * f.se[j + 1]],
        rssInterval: (interval ? interval[j] : [slope[j] - z * f.se[j + 1], slope[j] + z * f.se[j + 1]]).map(Math.exp) })),
      intervalMethod: interval ? 'animal_bootstrap_percentile' : 'wald_points_independent',
      ...(interval ? { animals, B, seed, bootstrapFitsFailed: failed } : {}),
      stabilityHalfAvailable: stability,
      warnings: [...(interval ? [] : ['points_treated_as_independent_give_animal_labels']), ...(stability !== null && stability > 0.05 ? ['add_available_points_slopes_not_stable'] : [])],
      notBuilt: ['step_selection_conditional_logistic'],
    };
  }
  return { homeRange, resourceSelection };
}
