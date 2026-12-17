// The multiway wild cluster bootstrap for a linear model (MacKinnon, Nielsen and Webb 2021,
// "Wild bootstrap and asymptotic inference with multiway clustering", J Bus Econ Stat 39:505-519).
// Written from the method; fwildclusterboot and boottest are GPL: no code was read.
//
// The variance is the multiway cluster-robust one of Cameron, Gelbach and Miller 2011, exactly as
// lm's robust.mjs builds it (`robust.vcov(fit, { clusters, type: 'CR1', adjust, multi0, fix: false })`):
//   V = sum over the non-empty subsets S of the dimensions of (-1)^(|S|+1) c_S A M_S A,
//   M_S = sum over the clusters of S (intersections) of sc sc', sc = X_c'u_c; c_S the CR1 factor
//   G_S/(G_S - 1) (N - 1)/(N - K) ('each'; 'min': G_min for every S); multi0: the last term is HC0.
// robust.mjs supplies the observed variance and each term's sign and factor; this file only adds
// the same sum for every bootstrap sample, by algebra (checked against robust.vcov on explicit
// refits in test/wcb4.test.mjs).
// Not positive semi-definite (V can be: the sum has negative terms): with `fix` (default true, as
// robust.mjs) its negative eigenvalues are set to 0 (CGM 2011, section 2.3), for the observed V
// and for every bootstrap V*, as MacKinnon, Nielsen and Webb 2021 (section 2; section 5: "we
// replaced V3 by V3+ when necessary ... We did the same thing when calculating bootstrap test
// statistics"). A variance still 0 after the fix gives an infinite t*, which counts as exceeding
// (their "very large" t). fix: false uses V as it is (R sandwich's default); then a variance <= 0
// is likewise degenerate. `fixedDraws` counts the draws the fix changed. The fix works on the
// unscaled matrix (as robust.mjs and R sandwich): coefficient variances some 1e12 apart can lose
// accuracy in the small one through eigenvalue rounding; rescale such a regressor first.
// Interval storage: 4 + 3 m(m + 1)/2 numbers per draw (m the reported coefficients), at most
// 4 x STORE_LIMIT in all (m 3: about 760,000 draws; m 20: about 26,000), else
// `too-many-draws-for-interval`.
// Case weights (a weighted fit): the rows with weight above 0 enter as sqrt(w_i) x_i and
//   sqrt(w_i) u_i (robust.mjs's parts), the least squares problem whose solution is the weighted
//   fit, so y* = X b~ + w_h u~ on the original scale refitted with the same weights is the draw
//   above on the scaled rows. Rows with weight 0 leave the test (as in the fit and robust.mjs).
// Fixed effects. On the dummy path (`fixedEffects` given, or a fit from absorb.mjs with method
//   'dummies') the dummies are ordinary columns of X, so the draw algebra is exact; robust.mjs
//   sets K (`kCount`, 'nested' by default), blanks the fixed-effect columns and the intercept,
//   and fixes only the rest: the variance, its fix and the stored V* are on that reported block.
//   Absorbed (absorb.mjs, method 'within'): X holds the demeaned columns; by Frisch-Waugh-Lovell
//   the reported rows of A X_c'u_c are those of the dummy fit for every cluster, and the refit
//   residual needs one more part when a fixed effect is not nested in the bootstrap clusters
//   (see projector). Both paths are checked against R dummy-variable refits (test/wcb5.test.mjs).
//
// H0: c'beta = r (scalar) or R beta = r (joint, q rows).
//   1. Fit: beta^, u^, A = (X'X)^-1; t = (c'beta^ - r) / sqrt(c'Vc), V as above (fixed).
//   2. Restricted (default): beta~ = beta^ - A c (c'beta^ - r)/(c'A c), u~ = y - X beta~.
//      Unrestricted: beta^, u^ (t* centred on c'beta^).
//   3. The bootstrap is clustered by ONE dimension b (MNW 2021, section 3): one weight w_h per
//      cluster h of b; y* = X beta~ + w_h(i) u~_i. Refit, multiway V*, t*.
//      With S = sum_i w_h(i) x_i u~_i the refit residual is u*_i = w_h(i) u~_i - x_i'A S, so the
//      score of a cluster c of any term is c'A X_c'u*_c = sum_{h} w_h a_{c,h} - p_c'S, where
//      a_{c,h} = c'A sum_{i in c and h} x_i u~_i and p_c = A X_c'X_c A c. u~ is linear in r, so
//      V* = V0 + delta V1 + delta^2 V2 (K by K each) is kept per draw with the numerator's two
//      parts, and P(r) costs one pass, the fix applied at each r (interval by inversion as one-way).
//   4. P = share of draws with |t*| > |t| (strict, ties within TIE_TOL relative); `pTiesCounted`.
//      A draw whose variance is 0 (after the fix) or 0 but for rounding counts as exceeding
//      (conservative, as the one-way test); `degenerate` counts them.
//   Joint: W = d'(R V R')^-1 d / q; W* as above with q-vector scores; a singular or indefinite
//      R V*+ R' (Cholesky fails) is degenerate. No interval (a region).
// Bootstrap dimension (`bootCluster`): 'min' (default: the dimension with the fewest clusters,
//   the first listed on a tie; MNW 2021 recommend it from their simulations: "we comfortably
//   recommend general use of WCR_G", G the smaller dimension; their theory lets both grow),
//   'max', a position in `clusters`, or a column name in `clusters`.
// Weights and draws: the TA-G9-10 rule (`rule`) on the number of clusters of b; Rademacher,
//   Webb or Mammen on request; 'all' enumerates. Fewer than 5 clusters in any dimension: no P
//   (`fewer-than-5-clusters`, as robust.mjs gives no multiway P then).
// Not handled (refused): aliased columns (including regressors collinear with the fixed
// effects), testing a fixed-effect column or the absorbed intercept; CR0.

import { drawPlan, cholSolve, TIE_TOL, MIN_CLUSTERS, STORE_LIMIT } from './wildcluster.mjs';
import { WITHIN_TOL, WITHIN_MAX_ITER } from '../lm/absorb.mjs';

function bad(message) { throw new Error('multiway wild bootstrap: ' + message); }

/** Group positions 0..n-1 by key; returns arrays of positions in first-seen order. */
function groupsOf(keys) {
  const m = new Map();
  keys.forEach((k, i) => { if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
  return [...m.values()];
}

/**
 * Per term: the clusters (groups of rows) and inside each the cells by bootstrap cluster.
 * keys: one array of string keys per dimension; boot: bootstrap cluster per row (0..Gb-1);
 * terms: [{ dimensions, sign, factor, nClusters }] from robust.vcov; multi0 as robust.
 */
function termStructure(keys, boot, terms, multi0, n) {
  const d0 = keys.length;
  return terms.map(term => {
    const last = term.dimensions.length === d0;
    const groups = last && multi0 ? Array.from({ length: n }, (_, i) => [i])
      : groupsOf(keys[0].map((_, i) => term.dimensions.map(m => keys[m][i]).join('\u0001')));
    if (groups.length !== term.nClusters) bad('internal: cluster count differs from robust.mjs');
    const cells = groups.map(rows => groupsOf(rows.map(i => boot[i])).map(pos => ({ h: boot[rows[pos[0]]], rows: pos.map(p => rows[p]) })));
    return { groups, cells, coef: term.sign * term.factor, abs: term.factor };
  });
}

// Per-draw machinery shared by the scalar and the joint test. Residuals the draws are built on:
// ua + delta um (um null: no delta). Everything is kept on the reported block `keep` (m of the K
// coefficients: all but absorbed fixed-effect columns), f = A_k e with A_k the keep rows of A.
// Per term cluster c: H_c = A_k X_c'X_c A and the cells by bootstrap cluster h, za/zm = A_k (sums
// of x_i ua_i, x_i um_i over c and h). With `project` (absorbed fixed effects not nested in the
// bootstrap clusters) the refit residual has a further part -P_D(w u~) = -sum_h w_h P_D(u~ 1_h), so
// every cluster gets a cell for every h: A_k (sum_{c,h} x u~ - sum_{i in c} x_i P_D(u~ 1_h)_i).
// One draw: S = sum_h w_h s_h, f_c = sum w_h z_{c,h} - H_c S, V = sum coef f_c f_c'; with delta:
// V = V0 + delta V1 + delta^2 V2 (m by m).
function machinery(X, A, keep, boot, Gb, structure, ua, um, project) {
  const N = X.length, K = A.length, m = keep.length, lin = um != null;
  const Ak = keep.map(a => A[a]);
  const toK = z => { const o = new Float64Array(m); for (let a = 0; a < m; a++) { const r = Ak[a]; let s = 0; for (let j = 0; j < K; j++) s += r[j] * z[j]; o[a] = s; } return o; };
  const sa = Array.from({ length: Gb }, () => new Float64Array(K)), smb = lin ? Array.from({ length: Gb }, () => new Float64Array(K)) : null;
  for (let i = 0; i < N; i++) { const h = boot[i], x = X[i]; for (let j = 0; j < K; j++) { sa[h][j] += x[j] * ua[i]; if (lin) smb[h][j] += x[j] * um[i]; } }
  let pa = null, pm = null; // P_D(u 1_h) per h
  if (project) {
    const part = u => Array.from({ length: Gb }, (_, h) => project(Float64Array.from(u, (v, i) => (boot[i] === h ? v : 0))));
    pa = part(ua); if (lin) pm = part(um);
  }
  const T = [];
  for (const term of structure) {
    term.groups.forEach((rows, g) => {
      const xtx = Array.from({ length: K }, () => new Float64Array(K));
      for (const i of rows) { const x = X[i]; for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) xtx[a][b] += x[a] * x[b]; }
      const AX = Ak.map(r => { const o = new Float64Array(K); for (let j = 0; j < K; j++) { let s = 0; for (let l = 0; l < K; l++) s += r[l] * xtx[l][j]; o[j] = s; } return o; });
      const Hc = AX.map(r => { const o = new Float64Array(K); for (let j = 0; j < K; j++) { let s = 0; for (let l = 0; l < K; l++) s += r[l] * A[l][j]; o[j] = s; } return o; });
      let cells;
      if (!project) {
        cells = term.cells[g].map(cell => {
          const za = new Float64Array(K), zm = lin ? new Float64Array(K) : null;
          for (const i of cell.rows) { const x = X[i]; for (let j = 0; j < K; j++) { za[j] += x[j] * ua[i]; if (lin) zm[j] += x[j] * um[i]; } }
          return { h: cell.h, za: toK(za), zm: lin ? toK(zm) : null };
        });
      } else {
        cells = Array.from({ length: Gb }, (_, h) => {
          const za = new Float64Array(K), zm = lin ? new Float64Array(K) : null;
          for (const i of rows) {
            const x = X[i], own = boot[i] === h, va = (own ? ua[i] : 0) - pa[h][i], vm = lin ? (own ? um[i] : 0) - pm[h][i] : 0;
            for (let j = 0; j < K; j++) { za[j] += x[j] * va; if (lin) zm[j] += x[j] * vm; }
          }
          return { h, za: toK(za), zm: lin ? toK(zm) : null };
        });
      }
      T.push({ coef: term.coef, abs: term.abs, Hc, cells });
    });
  }
  const Sa = new Float64Array(K), Sm = new Float64Array(K), ea = new Float64Array(m), eb = new Float64Array(m);
  const mat = () => Array.from({ length: m }, () => new Float64Array(m));
  // One draw with weights w: { Sa, Sm, V0, V1, V2, PA, PB } (PA, PB: unsigned sums of (u'f)^2 for a given m-vector u).
  function draw(w, uvec) {
    Sa.fill(0); Sm.fill(0);
    for (let h = 0; h < Gb; h++) { const wh = w[h]; for (let j = 0; j < K; j++) { Sa[j] += wh * sa[h][j]; if (lin) Sm[j] += wh * smb[h][j]; } }
    const M0 = mat(), M1 = lin ? mat() : null, M2 = lin ? mat() : null;
    let PA = 0, PB = 0;
    for (const cl of T) {
      ea.fill(0); if (lin) eb.fill(0);
      for (const { h, za, zm } of cl.cells) { const wh = w[h]; for (let a = 0; a < m; a++) { ea[a] += wh * za[a]; if (lin) eb[a] += wh * zm[a]; } }
      for (let a = 0; a < m; a++) { const g = cl.Hc[a]; let s = 0, t = 0; for (let l = 0; l < K; l++) { s += g[l] * Sa[l]; if (lin) t += g[l] * Sm[l]; } ea[a] -= s; if (lin) eb[a] -= t; }
      const c = cl.coef;
      for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) {
        M0[a][b] += c * ea[a] * ea[b];
        if (lin) { M1[a][b] += c * (ea[a] * eb[b] + eb[a] * ea[b]); M2[a][b] += c * eb[a] * eb[b]; }
      }
      if (uvec) { let qa = 0, qb = 0; for (let a = 0; a < m; a++) { qa += uvec[a] * ea[a]; if (lin) qb += uvec[a] * eb[a]; } PA += cl.abs * qa * qa; PB += cl.abs * qb * qb; }
    }
    return { Sa, Sm, V0: M0, V1: M1, V2: M2, PA, PB };
  }
  return { draw, T };
}

/**
 * The CGM 2011 fix as robust.mjs applies it (fix = true): negative eigenvalues set to 0 when the
 * smallest is below -1e-12 of the largest in absolute value. A matrix that passes Cholesky needs
 * no eigenvalues. eigSym from the linear algebra module (vectors in columns).
 */
function psdFix(V, eigSym) {
  const K = V.length, S = V.map((row, a) => Array.from(row, (v, b) => (v + V[b][a]) / 2));
  if (cholSolve(S, new Array(K).fill(0))) return { V: S, fixed: false };
  const { values, vectors } = eigSym(S), top = Math.max(...values.map(Math.abs));
  if (!(Math.min(...values) < -1e-12 * top)) return { V: S, fixed: false };
  const F = Array.from({ length: K }, () => new Array(K).fill(0));
  values.forEach((lam, a) => { if (lam > 0) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) F[i][j] += lam * vectors[i][a] * vectors[j][a]; });
  return { V: F, fixed: true };
}
const quad = (u, V) => { let s = 0; for (let a = 0; a < u.length; a++) for (let b = 0; b < u.length; b++) s += u[a] * V[a][b] * u[b]; return s; };

/**
 * Scalar test on plain arrays. input: { X, residuals, coefficients, xtxInv, boot (bootstrap
 * cluster index per row), Gb, Gmin, structure (from termStructure), vcovRaw (robust.mjs, fix false),
 * vcovUsed (fixed when fix), fix, eigSym, c, nullValue, type, weights, draws, seed, level, rng }.
 */
export function multiwayCore(input) {
  const { X, residuals: u, coefficients: beta, xtxInv: A, boot, Gb, structure, c } = input;
  const N = X.length, K = beta.length, fix = input.fix !== false;
  const r0 = input.nullValue ?? 0, level = input.level ?? 0.95;
  if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
  if (c.length !== K || !c.some(v => v !== 0)) bad('the tested combination must have one weight per coefficient, not all 0');
  if (!Number.isFinite(r0)) bad('the null value must be a finite number');
  const keep = input.keep ?? [...Array(K).keys()], m = keep.length;
  if (c.some((v, j) => v !== 0 && !keep.includes(j))) bad('an absorbed fixed-effect column cannot be tested');
  const ck = keep.map(a => c[a]), block = V => keep.map(a => keep.map(b => V[a][b]));
  const type = input.type ?? 'restricted';
  if (type !== 'restricted' && type !== 'unrestricted') bad('type must be "restricted" or "unrestricted"');
  const restricted = type === 'restricted';
  const Ac = A.map(row => row.reduce((s, v, j) => s + v * c[j], 0));
  const cAc = Ac.reduce((s, v, j) => s + v * c[j], 0);
  const est = beta.reduce((s, v, j) => s + v * c[j], 0);
  // u~ = u^ + delta x'Ac / c'Ac, delta = c'beta^ - r.
  const um = restricted ? X.map(x => x.reduce((s, v, j) => s + v * Ac[j], 0) / cAc) : null;
  const mach = machinery(X, A, keep, boot, Gb, structure, u, um, input.project);
  // Observed raw variance by the same sum (w = 1, residuals u^): must equal robust.mjs's.
  const ones = new Float64Array(Gb).fill(1);
  const obs = machinery(X, A, keep, boot, Gb, structure, u, null, null).draw(ones, ck);
  const vOwn = quad(ck, obs.V0), vRaw = quad(ck, block(input.vcovRaw));
  if (!(Math.abs(vOwn - vRaw) <= 1e-8 * obs.PA)) bad('internal: observed variance differs from robust.mjs');
  const v = quad(ck, block(input.vcovUsed));
  const se = Math.sqrt(v), t = (est - r0) / se;
  const out = {
    estimate: est, nullValue: r0, type, G: Gb, Gmin: input.Gmin, N, K, level, fix,
    multiway: { se, t, df: input.Gmin - 1, variance: v, varianceRaw: vRaw },
    defined: false, reason: null, warning: null,
    weights: null, draws: null, enumerated: null, seed: null, generator: null,
    countGreater: null, countGreaterOrEqual: null, degenerate: null, fixedDraws: null, drawWarning: null, p: null, pTiesCounted: null, mcSe: null, interval: null,
  };
  if (!(v > 1e-12 * obs.PA) || !Number.isFinite(v)) { out.reason = 'variance-not-positive'; return out; }
  if (input.Gmin < MIN_CLUSTERS) { out.reason = 'fewer-than-5-clusters'; return out; }

  const plan = drawPlan(Gb, input);
  const { weights, draws, enumerate, rng, prob } = plan;
  const tri = m * (m + 1) / 2, per = restricted ? 4 + 3 * tri : 1;
  const store = draws * per <= STORE_LIMIT * 4;
  const D = store ? new Float64Array(per * draws) : null;
  const w = new Float64Array(Gb), Vd = Array.from({ length: m }, () => new Float64Array(m));
  const delta0 = est - r0, absT = Math.abs(t);
  let fixedDraws = 0;
  // |t*| for one draw at delta (Infinity: variance 0 or below after the fix: counts as exceeding).
  const tStar = (n, Vm, scale, count) => {
    let Vf = Vm;
    if (fix) { const f = psdFix(Vm, input.eigSym); Vf = f.V; if (count && f.fixed) fixedDraws++; }
    const vv = quad(ck, Vf);
    return vv > 1e-12 * scale ? Math.abs(n) / Math.sqrt(vv) : Infinity;
  };
  const code = (a, at) => { if (a === Infinity) return 0; const tol = TIE_TOL * Math.max(a, at); return a - at > tol ? 2 : a - at >= -tol ? 1 : -1; };
  const assemble = (o, delta) => { // V at delta from the stored triangles
    let k = o + 4;
    for (let a = 0; a < m; a++) for (let b = a; b < m; b++) { const x = D[k] + delta * D[k + tri] + delta * delta * D[k + 2 * tri]; Vd[a][b] = x; Vd[b][a] = x; k++; }
    return Vd;
  };
  let greater = 0, geq = 0, degenerate = 0, massGreater = 0, massGeq = 0;
  for (let d = 0; d < draws; d++) {
    plan.next(d, w);
    const r = mach.draw(w, ck);
    let n0 = 0, nm = 0; for (let j = 0; j < K; j++) { n0 += Ac[j] * r.Sa[j]; if (restricted) nm += Ac[j] * r.Sm[j]; }
    let a;
    if (restricted) {
      const Vm = r.V0.map((row, i) => row.map((x, j) => x + delta0 * r.V1[i][j] + delta0 * delta0 * r.V2[i][j]));
      a = tStar(n0 + delta0 * nm, Vm, r.PA + delta0 * delta0 * r.PB, true);
      if (store) {
        const o = per * d; D[o] = n0; D[o + 1] = nm; D[o + 2] = r.PA; D[o + 3] = r.PB;
        let k = o + 4;
        for (let i = 0; i < m; i++) for (let j = i; j < m; j++) { D[k] = r.V0[i][j]; D[k + tri] = r.V1[i][j]; D[k + 2 * tri] = r.V2[i][j]; k++; }
      }
    } else {
      a = tStar(n0, r.V0, r.PA, true);
      if (store) D[d] = a;
    }
    const k = code(a, absT);
    if (k === 2 || k === 0) { greater++; geq++; if (k === 0) degenerate++; } else if (k === 1) geq++;
    if (prob) { if (k === 2 || k === 0) { massGreater += prob[d]; massGeq += prob[d]; } else if (k === 1) massGeq += prob[d]; }
  }
  Object.assign(out, {
    defined: true, weights, draws, enumerated: enumerate, seed: rng ? rng.seed : null, generator: rng ? rng.generator : null,
    countGreater: greater, countGreaterOrEqual: geq, degenerate, fixedDraws,
    p: prob ? massGreater : greater / draws, pTiesCounted: prob ? massGeq : geq / draws,
  });
  out.mcSe = enumerate ? 0 : Math.sqrt(out.p * (1 - out.p) / draws);
  out.drawWarning = degenerate > 0.01 * draws ? 'many-degenerate-draws' : null;

  if (!store) { out.interval = { reason: 'too-many-draws-for-interval' }; return out; }
  const alpha = 1 - level;
  // One rule at every level: a null value is rejected when p <= alpha. 1 - level is not exact in binary (1 - 0.9 is
  // below 0.1, 1 - 0.95 above 0.05), so p is compared with alpha plus a part in 1e9.
  const kept = p => p > alpha * (1 + 1e-9);
  const pAt = rr => {
    const delta = est - rr, at = Math.abs(delta) / se;
    let n = 0;
    for (let d = 0; d < draws; d++) {
      let a;
      if (restricted) { const o = per * d; a = tStar(D[o] + delta * D[o + 1], assemble(o, delta), D[o + 2] + delta * delta * D[o + 3], false); }
      else a = D[d];
      const k = code(a, at);
      if (k === 2 || k === 0) n += prob ? prob[d] : 1;
    }
    return prob ? n : n / draws;
  };
  const limit = sign => {
    let inside = est, step = 2 * se, outside = null;
    for (let i = 0; i < 60; i++) {
      const rr = est + sign * step;
      if (kept(pAt(rr))) { inside = rr; step *= 2; } else { outside = rr; break; }
    }
    if (outside == null) return NaN;
    for (let i = 0; i < 200; i++) {
      const mid = (inside + outside) / 2;
      if (mid === inside || mid === outside) break;
      if (kept(pAt(mid))) inside = mid; else outside = mid;
    }
    return (inside + outside) / 2;
  };
  if (!kept(pAt(est))) { out.interval = { reason: 'interval-empty' }; return out; }
  const lower = limit(-1), upper = limit(1);
  out.interval = Number.isFinite(lower) && Number.isFinite(upper) ? { lower, upper } : { reason: 'interval-not-bounded', lower, upper };
  return out;
}

/** Joint test on plain arrays: as multiwayCore with R (q rows) and nullValue (q values). */
export function multiwayJoint(input) {
  const { X, residuals: u, coefficients: beta, xtxInv: A, boot, Gb, structure, R } = input;
  const N = X.length, K = beta.length, fix = input.fix !== false;
  if (!Array.isArray(R) || R.length < 1 || R.some(row => !row || row.length !== K || !Array.from(row).every(Number.isFinite))) bad('R must be rows of one finite weight per coefficient');
  const q = R.length;
  if (q > K) bad('more restrictions than coefficients');
  const r0 = input.nullValue == null ? new Array(q).fill(0) : Array.from(input.nullValue);
  if (r0.length !== q || !r0.every(Number.isFinite)) bad('the null values must be one finite number per restriction');
  const type = input.type ?? 'restricted';
  if (type !== 'restricted' && type !== 'unrestricted') bad('type must be "restricted" or "unrestricted"');
  const keep = input.keep ?? [...Array(K).keys()], m = keep.length;
  if (R.some(row => row.some((v, j) => v !== 0 && !keep.includes(j)))) bad('an absorbed fixed-effect column cannot be tested');
  const Rk = R.map(row => keep.map(a => row[a])), block = V => keep.map(a => keep.map(b => V[a][b]));
  const RA = R.map(row => { const o = new Float64Array(K); for (let j = 0; j < K; j++) for (let a = 0; a < K; a++) o[j] += row[a] * A[a][j]; return o; });
  const RAR = RA.map(ra => R.map(row => ra.reduce((s, v, j) => s + v * row[j], 0)));
  const est = R.map(row => row.reduce((s, v, j) => s + v * beta[j], 0));
  const d0 = est.map((v, i) => v - r0[i]);
  const lam = cholSolve(RAR, d0);
  if (!lam) bad('the restrictions are not linearly independent');
  let ub = u;
  if (type === 'restricted') {
    const shift = new Float64Array(K);
    for (let i = 0; i < q; i++) for (let j = 0; j < K; j++) shift[j] += RA[i][j] * lam[i];
    ub = X.map((x, n) => u[n] + x.reduce((s, v, j) => s + v * shift[j], 0));
  }
  const RVR = V => Rk.map(ra => Rk.map(rb => quad2(ra, V, rb)));
  const quad2 = (a, V, b) => { let s = 0; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) s += a[i] * V[i][j] * b[j]; return s; };
  const ones = new Float64Array(Gb).fill(1);
  const obs = machinery(X, A, keep, boot, Gb, structure, u, null, null).draw(ones, null);
  const raw = block(input.vcovRaw);
  const scale = Math.max(...raw.map((row, i) => Math.abs(row[i])), ...obs.V0.map((row, i) => Math.abs(row[i])));
  for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) if (!(Math.abs(obs.V0[a][b] - raw[a][b]) <= 1e-8 * scale)) bad('internal: observed variance differs from robust.mjs');
  const Vo = RVR(block(input.vcovUsed));
  const sol = cholSolve(Vo, d0);
  const wald = sol ? d0.reduce((s, v, i) => s + v * sol[i], 0) : NaN;
  const out = {
    estimate: est, nullValue: r0, type, q, G: Gb, Gmin: input.Gmin, N, K, fix,
    multiway: { vcov: Vo, wald, F: wald / q, df1: q, df2: input.Gmin - 1 },
    defined: false, reason: null,
    weights: null, draws: null, enumerated: null, seed: null, generator: null,
    countGreater: null, countGreaterOrEqual: null, degenerate: null, fixedDraws: null, drawWarning: null, p: null, pTiesCounted: null, mcSe: null,
  };
  if (input.Gmin < MIN_CLUSTERS) { out.reason = 'fewer-than-5-clusters'; return out; }
  if (input.Gmin <= q) { out.reason = 'fewer-clusters-than-restrictions'; return out; }
  if (!sol || !Number.isFinite(wald)) { out.reason = 'singular-variance'; return out; }
  const mach = machinery(X, A, keep, boot, Gb, structure, ub, null, input.project);
  const plan = drawPlan(Gb, input), { draws, prob } = plan;
  const w = new Float64Array(Gb), at = Math.sqrt(wald);
  let greater = 0, geq = 0, degenerate = 0, fixedDraws = 0, massGreater = 0, massGeq = 0;
  for (let dr = 0; dr < draws; dr++) {
    plan.next(dr, w);
    const r = mach.draw(w, null);
    const num = RA.map(ra => ra.reduce((s, v, j) => s + v * r.Sa[j], 0));
    let Vf = r.V0;
    if (fix) { const f = psdFix(r.V0, input.eigSym); Vf = f.V; if (f.fixed) fixedDraws++; }
    const z = cholSolve(RVR(Vf), num);
    let code;
    if (!z) { code = 0; degenerate++; } else {
      let W = 0; for (let a = 0; a < q; a++) W += num[a] * z[a];
      const a = Math.sqrt(Math.max(W, 0)), tol = TIE_TOL * Math.max(a, at);
      code = a - at > tol ? 2 : a - at >= -tol ? 1 : -1;
    }
    if (code === 2 || code === 0) { greater++; geq++; } else if (code === 1) geq++;
    if (prob) { if (code === 2 || code === 0) { massGreater += prob[dr]; massGeq += prob[dr]; } else if (code === 1) massGeq += prob[dr]; }
  }
  Object.assign(out, {
    defined: true, weights: plan.weights, draws, enumerated: plan.enumerate, seed: plan.rng ? plan.rng.seed : null, generator: plan.rng ? plan.rng.generator : null,
    countGreater: greater, countGreaterOrEqual: geq, degenerate, fixedDraws,
    p: prob ? massGreater : greater / draws, pTiesCounted: prob ? massGeq : geq / draws,
  });
  out.mcSe = plan.enumerate ? 0 : Math.sqrt(out.p * (1 - out.p) / draws);
  out.drawWarning = degenerate > 0.01 * draws ? 'many-degenerate-draws' : null;
  return out;
}

// Absorbed fixed effects (a fit from absorb.mjs, method 'within'). The refit of y* = X b~ + D a~
// + w u~ on X and the dummies D leaves the residual M_X~ M_D (w u~); the draw algebra above has
// w u~ - X~ A S, so it needs -P_D(w u~) as well. When every level of every fixed effect lies inside
// one bootstrap cluster, P_D(w u~) = w P_D(u~) = 0 (u~ is orthogonal to D) and nothing is added;
// otherwise P_D(u~ 1_h) is computed for each bootstrap cluster h. On the sqrt(w)-scaled rows
// (robust.mjs's parts) P v = v - sqrt(w) demean_w(v / sqrt(w)), demean_w the weighted within
// transformation, done as absorb.mjs does it (that function is private there; lm is not edited):
// one fixed effect, exact (the level means); two or more, conjugate gradients on D'WD a = D'W v
// with the Jacobi preconditioner (Hestenes and Stiefel 1952), stopping when no weighted level mean
// of the residual exceeds tol x its largest absolute value after the first sweep (tol and the step
// limit absorb.mjs's WITHIN_TOL 1e-13 and WITHIN_MAX_ITER 10,000; projTol, projMaxSteps to change);
// past the limit an error names method: 'dummies'.
function projector(fit, boot, options) {
  const a = fit.absorption, rows = fit.usedRows, n = rows.length;
  if (!a || !Array.isArray(a.fixedEffects)) bad('internal: an absorbed fit without its fixed effects');
  const fes = a.fixedEffects.map(label => {
    const map = new Map(), index = new Int32Array(n);
    rows.forEach((r, i) => { const k = String(fit.data[label][r]); if (!map.has(k)) map.set(k, map.size); index[i] = map.get(k); });
    return { index, L: map.size };
  });
  // Nested in the bootstrap clusters: nothing to add.
  const nested = fes.every(f => { const home = new Int32Array(f.L).fill(-1); for (let i = 0; i < n; i++) { const l = f.index[i]; if (home[l] < 0) home[l] = boot[i]; else if (home[l] !== boot[i]) return false; } return true; });
  if (nested) return { project: null };
  const w = Float64Array.from(rows, r => (fit.weights ? fit.weights[r] : 1)), sw = Float64Array.from(w, Math.sqrt);
  const wsum = fes.map(f => { const s = new Float64Array(f.L); for (let i = 0; i < n; i++) s[f.index[i]] += w[i]; return s; });
  const tol = options.projTol ?? WITHIN_TOL, maxIter = options.projMaxSteps ?? WITHIN_MAX_ITER;
  const means = r => fes.map((f, q) => {
    const m = new Float64Array(f.L);
    for (let i = 0; i < n; i++) m[f.index[i]] += w[i] * r[i];
    for (let l = 0; l < f.L; l++) m[l] /= wsum[q][l];
    return m;
  });
  const big = z => z.reduce((m, zf) => zf.reduce((t, v) => Math.max(t, Math.abs(v)), m), 0);
  const gz = z => z.reduce((s, zf, q) => { let t = 0; for (let l = 0; l < zf.length; l++) t += wsum[q][l] * zf[l] * zf[l]; return s + t; }, 0);
  const project = v => {
    const r = Float64Array.from(v, (x, i) => x / sw[i]);
    { const [m] = means(r); for (let i = 0; i < n; i++) r[i] -= m[fes[0].index[i]]; }
    if (fes.length > 1) {
      const scale = r.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      if (scale > 0) {
        let z = means(r), rho = gz(z), pdir = z.map(zf => Float64Array.from(zf)), it = 1;
        const qv = new Float64Array(n);
        while (big(z) > tol * scale) {
          if (it >= maxIter) bad('the fixed-effect projection did not converge in ' + maxIter + ' steps; fit with method: \'dummies\'');
          it++;
          qv.fill(0);
          fes.forEach((f, q) => { const pf = pdir[q]; for (let i = 0; i < n; i++) qv[i] += pf[f.index[i]]; });
          let qWq = 0; for (let i = 0; i < n; i++) qWq += w[i] * qv[i] * qv[i];
          if (!(qWq > 0)) bad('the fixed-effect projection broke down; fit with method: \'dummies\'');
          const alpha = rho / qWq;
          for (let i = 0; i < n; i++) r[i] -= alpha * qv[i];
          z = means(r);
          const rhoNew = gz(z), beta = rhoNew / rho;
          rho = rhoNew;
          pdir = pdir.map((pf, q) => { const zf = z[q]; for (let l = 0; l < pf.length; l++) pf[l] = zf[l] + beta * pf[l]; return pf; });
        }
      }
    }
    return Float64Array.from(v, (x, i) => x - sw[i] * r[i]);
  };
  return { project };
}

/**
 * createMultiwayWild({ lm, robust, dist }).test(fit, { param, clusters: [col|array, ...], bootCluster,
 *   adjust, multi0, nullValue, type, weights, draws, seed, level }) and
 *   .testJoint(fit, { params, nullValues, clusters, bootCluster, adjust, multi0, type, weights, draws, seed }).
 * Both also take fixedEffects and kCount (passed to robust.vcov; a fit from absorb.mjs carries its
 * own fixed effects) and projTol, projMaxSteps (absorbed fits, see projector). `weights` names the
 * bootstrap weight scheme; case weights come from the fit itself.
 * robust: from lm's createRobust (the variance and its terms). Adds multiway.p (t or F on G_min - 1,
 * information), bootCluster (position), dimensions (clusters per dimension), caseWeights, and
 * fixedEffects ({ absorbed, K, kCount, projected } or null).
 */
export function createMultiwayWild({ lm, robust, la, dist } = {}) {
  if (!la || typeof la.eigSym !== 'function') bad('la (the linear algebra module) is needed');
  if (!lm || typeof lm.designMatrix !== 'function') bad('lm (from createLm) is needed');
  if (!robust || typeof robust.vcov !== 'function') bad('robust (from createRobust) is needed');
  function combination(fit, param) {
    const K = fit.p, names = fit.names;
    if (typeof param === 'string') { const j = names.indexOf(param); if (j < 0) bad('no coefficient is named "' + param + '"'); return names.map((_, i) => (i === j ? 1 : 0)); }
    if (Number.isInteger(param)) { if (param < 0 || param >= K) bad('param is not a coefficient position'); return names.map((_, i) => (i === param ? 1 : 0)); }
    if (param && param.length === K && Array.from(param).every(Number.isFinite)) return Array.from(param);
    bad('param must be a coefficient name, a position or one weight per coefficient');
  }
  function prepare(fit, options) {
    if (!fit || !fit.model) bad('a fit from lm.fit is needed');
    if (fit.aliased && fit.aliased.length) bad('the model has aliased columns; remove them first');
    const dims = options.clusters;
    if (!Array.isArray(dims) || dims.length < 2) bad('clusters must list at least two cluster columns or arrays');
    for (const name of ['multi0', 'fix']) if (options[name] != null && typeof options[name] !== 'boolean') bad(name + ' must be true or false');
    const multi0 = options.multi0 === true, adjust = options.adjust ?? 'each';
    const fix = options.fix !== false;
    const feOpt = options.fixedEffects != null ? { fixedEffects: options.fixedEffects } : {};
    if (options.kCount != null) feOpt.kCount = options.kCount;
    const vc = robust.vcov(fit, { clusters: dims, type: 'CR1', adjust, multi0, fix: false, ...feOpt });
    if (!vc.defined) return { refused: vc.reason, vc };
    const used = fix ? robust.vcov(fit, { clusters: dims, type: 'CR1', adjust, multi0, fix: true, ...feOpt }) : vc;
    const rows = fit.usedRows;
    // robust.mjs's parts: rows with case weight above 0, each times sqrt(w) (X and residuals), or
    // the weighted, demeaned columns of an absorbed fit; A = (X'WX)^-1. No aliased columns, so the
    // kept columns are all p. keep: the reported block (all but fixed-effect columns given as
    // fixedEffects on the dummy path; robust.mjs blanks those and fixes only the rest).
    const P = vc.P;
    if (P.k !== fit.p) bad('internal: kept columns differ from the coefficients');
    const X = P.X, residuals = P.e;
    const absorbed = vc.absorbed ?? [];
    const keep = [...Array(fit.p).keys()].filter(j => !absorbed.includes(j));
    if (keep.length === 0) bad('no coefficient is left once the fixed effects are absorbed');
    const keys = dims.map(col => {
      let ids = typeof col === 'string' ? fit.data[col] : col;
      // After missing: 'drop', an array for the original rows follows the kept rows (as robust.mjs).
      if (typeof col !== 'string' && fit.missing && ids && ids.length === fit.missing.nOriginal && ids.length !== fit.n) ids = fit.missing.rows.map(i => ids[i]);
      if (ids == null || ids.length !== fit.n) bad('each cluster must name a data column or give one value per row'); return rows.map(i => String(ids[i])); });
    const Gs = keys.map(k => new Set(k).size), Gmin = Math.min(...Gs);
    const bc = options.bootCluster ?? 'min';
    let b;
    if (bc === 'min') b = Gs.indexOf(Gmin);
    else if (bc === 'max') b = Gs.indexOf(Math.max(...Gs));
    else if (Number.isInteger(bc) && bc >= 0 && bc < dims.length) b = bc;
    else if (typeof bc === 'string' && dims.includes(bc)) b = dims.indexOf(bc);
    else bad('bootCluster must be "min", "max", a position in clusters or a column name in clusters');
    const ids = new Map(); const boot = keys[b].map(k => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); });
    const structure = termStructure(keys, boot, vc.terms, multi0, rows.length);
    const proj = fit.within ? projector(fit, boot, options) : null;
    return { X, residuals, A: P.B, beta: P.beta, keep, boot, Gb: ids.size, Gs, Gmin, b, structure, vc, used, fix, project: proj ? proj.project : null, projected: !!(proj && proj.project) };
  }
  const tag = (out, pr, fit) => Object.assign(out, { bootCluster: pr.b, dimensions: pr.Gs, multi0: pr.vc.multi0, adjust: pr.vc.adjust, observedFixed: pr.used.fixed === true,
    caseWeights: !!fit.weights, fixedEffects: pr.vc.absorbed && pr.vc.absorbed.length ? { absorbed: pr.vc.absorbed.slice(), K: pr.vc.K, kCount: pr.vc.kCount, projected: pr.projected } : (fit.within ? { absorbed: [], K: pr.vc.K, kCount: pr.vc.kCount, projected: pr.projected } : null) });
  function test(fit, options = {}) {
    const c = combination(fit, options.param);
    const pr = prepare(fit, options);
    if (pr.refused) return { defined: false, reason: pr.refused };
    const out = multiwayCore({ X: pr.X, residuals: pr.residuals, coefficients: pr.beta, xtxInv: pr.A, keep: pr.keep, project: pr.project, boot: pr.boot, Gb: pr.Gb, Gmin: pr.Gmin,
      structure: pr.structure, vcovRaw: pr.vc.cov, vcovUsed: pr.used.cov, fix: pr.fix, eigSym: la.eigSym, c, nullValue: options.nullValue, type: options.type, weights: options.weights, draws: options.draws, seed: options.seed, level: options.level, rng: options.rng });
    out.multiway.p = dist && typeof dist.tTwoSided === 'function' && out.multiway.se > 0 ? dist.tTwoSided(out.multiway.t, out.multiway.df) : NaN;
    return tag(out, pr, fit);
  }
  function testJoint(fit, options = {}) {
    if (!Array.isArray(options.params) || options.params.length < 1) bad('params must list at least one coefficient or combination');
    const Rm = options.params.map(p => combination(fit, p));
    const pr = prepare(fit, options);
    if (pr.refused) return { defined: false, reason: pr.refused };
    const out = multiwayJoint({ X: pr.X, residuals: pr.residuals, coefficients: pr.beta, xtxInv: pr.A, keep: pr.keep, project: pr.project, boot: pr.boot, Gb: pr.Gb, Gmin: pr.Gmin,
      structure: pr.structure, vcovRaw: pr.vc.cov, vcovUsed: pr.used.cov, fix: pr.fix, eigSym: la.eigSym, R: Rm, nullValue: options.nullValues, type: options.type, weights: options.weights, draws: options.draws, seed: options.seed, rng: options.rng });
    out.multiway.p = dist && typeof dist.fSf === 'function' && Number.isFinite(out.multiway.F) ? dist.fSf(out.multiway.F, out.multiway.df1, out.multiway.df2) : NaN;
    return tag(out, pr, fit);
  }
  return { test, testJoint };
}
