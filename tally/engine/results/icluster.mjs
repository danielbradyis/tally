// Tally engine, results: a line x treatment interaction for times to death seen only at checks (interval-censored)
// in individuals that share holders (e.g. flies in vials checked once a day). MIT, Copyright (c) 2026 Daniel Brady.
// Clean-room, from the formulas cited below; no code from R survival or geepack (both LGPL/GPL: numbers only).
// Keys, numbers and reason codes only; no visible words.
//
//   const I = await load();   I.icluster(data, options)   (browser: load({ linalgBytes, distBytes }))
//   data    { lastAlive: [numbers >= 0], foundDead: [number > lastAlive, or null = alive at the end or lost],
//             treatment: [labels], within: [labels] (the line), cluster: [labels] (the vial) }; one row per individual.
//   options { treatmentLevels, withinLevels (two labels each, reference first; default order of first appearance),
//             sesoi (a hazard ratio > 1), level (default 0.95), maxBins (default 10),
//             cr2Root ('whitened' default, 'glm' or 'whitenedRows' for checks; 'bad_cr2_root' otherwise) }
//   Same keys as results/survival.mjs coxinteraction, with lastAlive/foundDead in place of time/event.
//
// Model (stage-6-icluster.md; QUESTIONS.md 19 November 2026 "icluster"): proportional hazards with a baseline hazard
// constant within K bins, fitted to the intervals as Bernoulli rows (personPeriod below): cloglog P(y = 1) = a_bin +
// log(length) + b1 within + b2 treatment + b3 within:treatment; exp(b3) is the ratio of hazard ratios. With vial
// frailty the marginal hazards are only close to proportional, so it is a population-averaged ratio.
// - Bins: K <= maxBins and K <= G - 3 - MIN_DF (at least 1), edges at check times placed at quantiles of the
//   found-dead times (about equal deaths per bin), never strictly inside a death interval (lastAlive, foundDead];
//   the last bin ends at the last time seen; a bin with no time seen alive is merged with a neighbour. Censoring at
//   any check is exact (the time seen alive in a part-bin is kept).
// - Fit: GEE (../gee), binomial cloglog, INDEPENDENCE working correlation (the rows that exist depend on earlier
//   outcomes, so a non-diagonal working correlation can bias the equation; under independence it is the
//   discrete-hazard likelihood score), dispersion fixed at 1, vial as cluster (Lee, Wei and Amato 1992 for clustered
//   survival by a working-independence sandwich). A vial spanning cells is allowed (the sandwich does not need
//   covariates constant within a cluster) and noted in checks.
// - Few-cluster rule (QUESTIONS.md 19 November 2026, "icluster few vials: CR2"; the rule of engine survival.mjs
//   cluster.small, its cr2Parts reused): CR2 covariance from the per-vial GEE scores under the working model
//   Var(s_g) = X_g'W_g X_g (Bell and McCaffrey 2002; for a glm this is clubSandwich's CR2), t on the Bell-McCaffrey
//   df of each contrast (Pustejovsky and Tipton 2018); no P or limits ('too_few_effective_clusters', C7) when that df
//   or the design df (the same df in y ~ 1 + within x treatment on the fly columns alone, per vial) is below 3;
//   'few_effective_clusters' when any result shown with a P has under 8. The old rule, Mancl-DeRouen with t on G - p,
//   p = K + 3, is kept as information (information.manclDeRouen): a seeded null simulation (test/icluster-sim.*)
//   found it very conservative (size 0 to 0.02 at 0.05) and the rule at or below 0.05. model.se, model.variance 'MD'
//   and model.df (G - p) describe the GEE fit and that information, not the rule (model.covCR2, model.inference).
//   G - p >= 1 is still required for any P (the GEE engine's own gate).
//   Adjustment root (QUESTIONS.md 19 November 2026, "icluster CR2 root"): A_g = (I - H~_gg)^(-1/2) on the
//   working-weighted rows (R: clubSandwich lm on sqrt(w) X and sqrt(w) x working residual, CR2, Satterthwaite), kept
//   over clubSandwich's glm root (target V(mu)) after both ran on the same simulated data sets
//   (test/icluster-sim-roots.json): both at or below 0.035 at 0.05 and covering at least 95.9%; glm wider in nested
//   designs (median SE up to 1.10 times), about equal in crossed, for no gain in size. options.cr2Root 'glm' gives clubSandwich's glm method (checks).
// - Main test: b3 (t). Follow-up: the treatment hazard ratio within each line (Holm over the two, classes from
//   them); the line hazard ratio at each treatment level (information).
// - Fewer than 5 vials: refused (C7, 'fewer_than_5_clusters'): the GEE needs more vials than coefficients.
// - Sensitivity fixed in advance: Weibull AFT on the intervals (../survival/interval.mjs parametric, cells as
//   groups), ratio of hazard ratios exp(-b3/sigma), the same few-cluster rule on the per-vial Weibull scores with
//   per-fly shares u u' (the per-vial observed information can be indefinite with interval rows; it was also
//   liberal in the simulation), bread = the observed-information covariance, delta-method row. The old vial-robust
//   V M V x sqrt(G/(G-1)) on G - 1 df (size up to 0.15 in the simulation) is kept as sensitivity.scaled, information.
// Refusals: bad columns, found dead not after last seen alive, levels not two, an empty cell, a cell with no deaths
// ('separation'), a cell in fewer than 2 vials, and the GEE engine's codes.
import { pDisplay, resultClass } from './results.mjs';
import { createGee, MIN_CLUSTERS_FOR_P, FEW_CLUSTERS_WARN } from '../gee/gee.mjs';
import { createInterval } from '../survival/interval.mjs';
import { createSurvival } from '../survival/survival.mjs';
import { loadLinalg } from '../linalg/linalg.mjs';
import { loadDist } from '../lm/boost-dist.mjs';

const A = 'icluster', ALPHA = 0.05, LEVEL = 0.95, MAX_BINS = 10, MIN_DF = 5;
// The few-cluster rule shared with results/survival.mjs (engine survival.mjs cluster.small): no P or limits below
// MIN_SMALL_DF effective df, warning below WARN_SMALL_DF.
export const MIN_SMALL_DF = 3, WARN_SMALL_DF = 8;

const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
const code = s => String(s).replace(/-/g, '_');
const label = v => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const broad = c => (/^C[123]$/.test(c) ? 'difference' : /^C[45]$/.test(c) ? 'inconclusive' : c);

// Bin edges from the check times (exported for the test): e[0] = 0 < ... < e[K] = the last time seen.
export function binEdges(L, R, maxK) {
  const deathsAt = R.filter(isNum);
  const all = [...new Set([...L, ...deathsAt])].sort((a, b) => a - b), end = all[all.length - 1];
  const cand = all.filter(t => t > 0 && t < end && !L.some((l, i) => isNum(R[i]) && l < t && t < R[i]));
  const D = deathsAt.length, cum = t => deathsAt.filter(r => r <= t).length;
  const edges = [0];
  for (let j = 1; j < maxK; j++) {
    const target = (j * D) / maxK, b = cand.find(t => t > edges[edges.length - 1] && cum(t) >= target);
    if (b == null) break;
    if (cum(b) > cum(edges[edges.length - 1]) && cum(b) < D) edges.push(b);
  }
  edges.push(end);
  return edges;
}

// Rows (exported for the test), piecewise-constant hazard within each bin (Holford 1980; Laird and Olivier 1981;
// Kalbfleisch and Prentice 2002 section 4.6): per individual, y = 0 for the time it was seen alive inside each bin
// (offset log of that length), y = 1 for its death interval (lastAlive, foundDead] (offset log of its length), which
// lies inside one bin. With cloglog, P(y = 1) = 1 - exp(-lambda_bin length exp(x b)): the Bernoulli likelihood of the
// rows is the exact interval-censored likelihood, censoring at any check time included.
export function personPeriod(L, R, edges) {
  const out = { row: [], bin: [], y: [], offset: [] };
  for (let i = 0; i < L.length; i++) for (let j = 1; j < edges.length; j++) {
    const a = edges[j - 1], b = edges[j];
    if (L[i] > a) { out.row.push(i); out.bin.push(j); out.y.push(0); out.offset.push(Math.log(Math.min(b, L[i]) - a)); }
    if (isNum(R[i]) && R[i] <= b) { out.row.push(i); out.bin.push(j); out.y.push(1); out.offset.push(Math.log(R[i] - L[i])); break; }
    if (!isNum(R[i]) && L[i] <= b) break;   // censored here; a death with lastAlive on this edge lies whole in the next bin
  }
  return out;
}

// A bin with no time seen alive (every row in it a death) has no finite hazard: merge it with a neighbour.
export function mergeBins(L, R, edges) {
  let e = edges.slice();
  for (;;) {
    const pp = personPeriod(L, R, e), K = e.length - 1;
    const bad = Array.from({ length: K }, (_, j) => j + 1).find(j => !pp.bin.some((b, r) => b === j && pp.y[r] === 0));
    if (bad == null || K === 1) return e;
    e.splice(bad === 1 ? 1 : bad - 1, 1);
  }
}

export function createICluster({ gee, ic, dist, cr2, la }) {
  const quad = (L, M) => { let v = 0; for (let a = 0; a < L.length; a++) for (let b = 0; b < L.length; b++) v += L[a] * L[b] * M[a][b]; return v; };

  const zeros2 = p => Array.from({ length: p }, () => new Array(p).fill(0));
  const addOuter = (M, a, b, w = 1) => { for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) M[i][j] += w * a[i] * b[j]; };
  // Inverse of a small symmetric positive definite matrix (Gauss-Jordan with pivoting); null when singular.
  function inverse(M) {
    const p = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
    for (let c = 0; c < p; c++) {
      let k = c; for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[k][c])) k = r;
      if (!(Math.abs(A[k][c]) > 1e-12 * Math.max(1, ...M.map((r, i) => Math.abs(r[i]))))) return null;
      [A[c], A[k]] = [A[k], A[c]]; const d = A[c][c]; A[c] = A[c].map(v => v / d);
      for (let r = 0; r < p; r++) if (r !== c) { const m = A[r][c]; if (m) A[r] = A[r].map((v, j) => v - m * A[c][j]); }
    }
    return A.map(r => r.slice(p));
  }
  // The few-cluster rule (as engine survival.mjs cluster.small, QUESTIONS.md 19 November 2026 "Cox few clusters:
  // score-space CR2" and "icluster few vials: CR2"): CR2 covariance from the per-vial scores sums[g] adjusted under
  // the working model Var(s_g) = shares[g] (Bell and McCaffrey 2002; Pustejovsky and Tipton 2018), with the
  // Bell-McCaffrey df of each contrast row; also the design df of the same contrast in the linear model on the
  // fly-level columns alone (designDf). No P or limits when either df is below MIN_SMALL_DF.
  // cr2 is given one contrast row at a time (its joint test of every coefficient can be singular with few vials).
  function small(shares, cov, sums, beta) {
    const run = L => { try { return cr2({ shares, cov, sums, beta, C: [L] }); } catch (e) { return null; } };
    let c = null;
    for (let a = 0; a < beta.length && !(c && (c.ok || c.reason)); a++) c = run(beta.map((_, b) => (a === b ? 1 : 0)));
    if (!c) return { ok: false, reason: 'variance_singular' };
    if (!c.ok) return { ok: false, reason: code(c.reason) };
    return { ok: true, cov: c.cov, df: L => { const r = run(L); return r && r.ok ? r.eta : NaN; } };
  }
  // The same rule on the person-period rows, with the adjustment root chosen (QUESTIONS.md 19 November 2026,
  // "icluster CR2 root"). vials[g] = { X, th, e }: rows of identical (bin, line, treatment, offset) in a vial are
  // pooled into one row with X = sqrt(k) d x, th = V(mu) = mu (1 - mu) and e = (sum of y - mu) / sqrt(k); the parts
  // of the residual orthogonal to such a pool never reach a score, so the pooled rows give exactly the full-row CR2
  // and Bell-McCaffrey df. M = (X'WX)^-1, W = 1/th (the GEE's naive covariance).
  // - 'whitened': A_g = (I - H~_gg)^(-1/2) on the working-weighted rows (equals small() and clubSandwich lm on them).
  // - 'glm': clubSandwich's glm method (Pustejovsky and Tipton 2018, eq. 6, inverse-variance target Theta = V(mu)):
  //   A_g = D [D (Theta_g - X_g M X_g') D]^(-1/2) D, D = Theta_g^(1/2), on the response residuals.
  // Both satisfy E[CR2] = Var(beta) under the working model; they differ when V(mu) varies within a vial.
  // df of a contrast L (Bell and McCaffrey 2002; clubSandwich's Satterthwaite): q_g = E_g' M L with E_g the
  // adjusted estimating matrix, C_gh = q_g'(Theta_g [g = h] - X_g M X_h') q_h, df = (sum C_gg)^2 / sum C_gh^2.
  function rowSmall(vials, M, root) {
    const p = M.length, mv = (A, x) => A.map(r => r.reduce((s, v, j) => s + v * x[j], 0));
    const Es = [];
    for (const { X, th } of vials) {
      const m = X.length, sq = th.map(Math.sqrt), XM = X.map(x => mv(M, x));
      // S = (Theta - X M X') scaled: 'glm' D S D, 'whitened' D^-1 S D^-1 (= I - H~)
      const S = X.map((xa, a) => X.map((xb, b) => {
        const v = (a === b ? th[a] : 0) - XM[a].reduce((s, z, j) => s + z * xb[j], 0);
        return root === 'glm' ? sq[a] * v * sq[b] : v / (sq[a] * sq[b]);
      }));
      let eg;
      try { eg = la.eigSym(S); } catch (e) { return { ok: false, reason: 'variance_singular' }; }
      const top = Math.max(...eg.values.map(Math.abs));
      if (!(eg.values[0] > 1e-12 * Math.max(1, top))) return { ok: false, reason: 'cluster_leverage_one' };
      const R = S.map((_, a) => S.map((__, b) => eg.values.reduce((s, l, k) => s + eg.vectors[a][k] * eg.vectors[b][k] / Math.sqrt(l), 0)));
      // E_g (p x m): 'glm' X' D^-1 R D, 'whitened' X' D^-1 R D^-1
      Es.push(Array.from({ length: p }, (_, j) => X.map((_, b) => X.reduce((s, x, a) => s + x[j] / sq[a] * R[a][b], 0) * (root === 'glm' ? sq[b] : 1 / sq[b]))));
    }
    const cov = zeros2(p);
    vials.forEach(({ e }, g) => { const d = mv(M, mv(Es[g], e)); addOuter(cov, d, d); });
    const df = L => {
      const c = mv(M, L), q = Es.map(E => E[0].map((_, b) => E.reduce((s, row, j) => s + row[b] * c[j], 0)));
      const a = vials.map(({ X }, g) => M.map((_, j) => X.reduce((s, x, r) => s + x[j] * q[g][r], 0))), Ma = a.map(v => mv(M, v));
      let num = 0, den = 0;
      for (let g = 0; g < vials.length; g++) for (let h = 0; h < vials.length; h++) {
        let C = -a[g].reduce((s, v, j) => s + v * Ma[h][j], 0);
        if (g === h) C += q[g].reduce((s, v, r) => s + v * v * vials[g].th[r], 0);
        if (g === h) num += C; den += C * C;
      }
      return den > 0 ? num * num / den : NaN;
    };
    return { ok: true, cov, df };
  }
  // The design gate (as survival.mjs designDf, with the intercept the GEE has): Bell-McCaffrey df of a contrast of
  // (within, treatment, within x treatment) in the linear model y ~ 1 + those fly columns, one share per vial; no
  // outcome and no estimate. A contrast row L of the three slopes gets a 0 for the intercept.
  function designDf(X, cluster) {
    const groups = new Map();
    X.forEach((x0, i) => { const x = [1, ...x0]; if (!groups.has(cluster[i])) groups.set(cluster[i], { O: zeros2(4), s: [0, 0, 0, 0] }); const g = groups.get(cluster[i]); addOuter(g.O, x, x); g.s = g.s.map((v, a) => v + x[a]); });
    const Om = [...groups.values()].map(g => g.O), tot = zeros2(4); Om.forEach(O => O.forEach((r, a) => r.forEach((v, b) => { tot[a][b] += v; })));
    const cov = inverse(tot); if (!cov) return () => 0;
    // the scores only feed cr2's covariance, which is not used here: any per-vial vectors with an invertible sum do
    const sums = [...groups.values()].map((g, k) => g.s.map((v, a) => v + (k % 4 === a ? 1 : 0)));
    return L => { try { const c = cr2({ shares: Om, cov, sums, beta: [0, 0, 0, 0], C: [[0, ...L]] }); return c.ok ? c.eta : 0; } catch (e) { return 0; } };
  }

  function combo(f, L, level) {
    const est = L.reduce((s, l, i) => s + l * f.coefficients[i], 0), se = Math.sqrt(quad(L, f.cov)), t = est / se;
    const q = dist.tInv(1 - (1 - level) / 2, f.df), p = dist.tTwoSided(t, f.df);
    return { estimate: Math.exp(est), coefficient: est, ci: [Math.exp(est - q * se), Math.exp(est + q * se)], se, seScale: 'log', t, df: f.df, p, pShown: pDisplay(p).shown };
  }

  // A contrast L of the coefficients under the few-cluster rule; Ld its (within, treatment, interaction) part for
  // the design df. Below MIN_SMALL_DF: point estimate only, reason 'too_few_effective_clusters'.
  function smallCombo(est, sm, L, dDf, Ld, level, exp = true) {
    const se = Math.sqrt(quad(L, sm.cov)), df = sm.df(L), designDfv = dDf(Ld), t = est / se;
    const out = { estimate: exp ? Math.exp(est) : est, coefficient: est, se, seScale: 'log', df, designDf: designDfv, variance: 'CR2' };
    if (!(df >= MIN_SMALL_DF && designDfv >= MIN_SMALL_DF && se > 0)) return { ...out, ci: null, t: null, p: null, pShown: null, reason: 'too_few_effective_clusters' };
    const q = dist.tInv(1 - (1 - level) / 2, df), p = dist.tTwoSided(t, df);
    return { ...out, ci: [Math.exp(est - q * se), Math.exp(est + q * se)], t, p, pShown: pDisplay(p).shown };
  }
  // The GEE's per-vial scores and shares of the information at the estimate (independence, binomial cloglog,
  // dispersion 1): row r adds x_r d_r (y_r - mu_r) / v_r to its vial's score and x_r x_r' d_r^2 / v_r to its share,
  // mu = 1 - exp(-exp(eta)), d = dmu/deta = exp(eta - exp(eta)), v = mu (1 - mu). The shares sum to the model-based
  // information, so cov = their inverse (the GEE's naive covariance).
  function geeParts(f, cols) {
    const P = f.coefficients.length, groups = new Map();
    const xOf = r => f.names.map(nm => (nm === '(Intercept)' ? 1 : /^bin\d+$/.test(nm) ? +(cols.bin[r] === nm.slice(3)) : cols[nm][r]));
    for (let r = 0; r < cols.y.length; r++) {
      const x = xOf(r), eta = x.reduce((s, v, j) => s + v * f.coefficients[j], cols.off[r]), mu = -Math.expm1(-Math.exp(eta)), d = Math.exp(eta - Math.exp(eta)), v = mu * (1 - mu);
      if (!groups.has(cols.vial[r])) groups.set(cols.vial[r], { O: zeros2(P), s: new Array(P).fill(0) });
      const g = groups.get(cols.vial[r]); addOuter(g.O, x, x, (d * d) / v); x.forEach((xv, j) => { g.s[j] += xv * d * (cols.y[r] - mu) / v; });
      const key = x.join(',') + '|' + cols.off[r];
      if (!g.pool) g.pool = new Map();
      if (!g.pool.has(key)) g.pool.set(key, { x: x.map(xv => xv * d), th: v, k: 0, e: 0 });
      const q = g.pool.get(key); q.k++; q.e += cols.y[r] - mu;
    }
    const vials = [...groups.values()].map(g => { const P2 = [...g.pool.values()]; return { X: P2.map(q => q.x.map(xv => xv * Math.sqrt(q.k))), th: P2.map(q => q.th), e: P2.map(q => q.e / Math.sqrt(q.k)) }; });
    const shares = [...groups.values()].map(g => g.O), tot = zeros2(P); shares.forEach(O => O.forEach((row, a) => row.forEach((v, b) => { tot[a][b] += v; })));
    return { shares, sums: [...groups.values()].map(g => g.s), cov: inverse(tot), vials };
  }

  // Weibull AFT on the intervals, cells 0..3 = 2 within + treatment as groups; vial-robust sandwich.
  function weibull(L, R, cell, cluster, level, dDf) {
    let fit;
    try { fit = ic.parametric({ left: L, right: R.map(r => (isNum(r) ? r : Infinity)), group: cell }, { model: 'weibull', level }); }
    catch (e) { return { ok: false, reason: 'fit_failed' }; }
    if (!fit.ok) return { ok: false, reason: code(fit.reason) };
    const th = [...fit.coefficients.map(c => c.coef), fit.logScale.value], q = th.length, sig = Math.exp(th[q - 1]);
    if (q !== 5) return { ok: false, reason: 'empty_cell' };
    const S = z => Math.exp(-Math.exp(z)), fz = z => Math.exp(z - Math.exp(z));
    const sums = new Map(), shares = new Map();
    for (let i = 0; i < L.length; i++) {
      const x = [1, cell[i] === 1 ? 1 : 0, cell[i] === 2 ? 1 : 0, cell[i] === 3 ? 1 : 0], eta = x.reduce((s, v, c) => s + v * th[c], 0);
      const dz = z => [...x.map(v => -v / sig), -z];
      let lik, g;
      const zr = isNum(R[i]) ? (Math.log(R[i]) - eta) / sig : null, zl = L[i] > 0 ? (Math.log(L[i]) - eta) / sig : null;
      if (zl == null) { lik = -Math.expm1(-Math.exp(zr)); g = dz(zr).map(d => fz(zr) * d); }
      else if (zr == null) { lik = S(zl); g = dz(zl).map(d => -fz(zl) * d); }
      else { lik = S(zl) - S(zr); const a = dz(zl), b = dz(zr); g = a.map((d, c) => -fz(zl) * d + fz(zr) * b[c]); }
      const u = g.map(v => v / lik), k = cluster[i];
      if (!sums.has(k)) { sums.set(k, new Array(q).fill(0)); shares.set(k, zeros2(q)); }
      const s = sums.get(k); for (let c = 0; c < q; c++) s[c] += u[c];
      // the fly's share: u u' (positive semi-definite; the per-vial observed information can be indefinite with
      // interval-censored rows, and was liberal in the simulation: QUESTIONS.md "icluster few vials: CR2")
      addOuter(shares.get(k), u, u);
    }
    const V = fit.vcov, G = sums.size, M = Array.from({ length: q }, () => new Array(q).fill(0));
    for (const s of sums.values()) for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) M[a][b] += s[a] * s[b];
    const VM = V.map(r => M[0].map((_, b) => r.reduce((t, v, k) => t + v * M[k][b], 0)));
    const Vr = VM.map(r => V[0].map((_, b) => r.reduce((t, v, k) => t + v * V[k][b], 0)));
    // In R's coding (Intercept, within, treatment, within:treatment, Log(scale)): A th.
    const T = [[1, 0, 0, 0, 0], [0, 0, 1, 0, 0], [0, 1, 0, 0, 0], [0, -1, -1, 1, 0], [0, 0, 0, 0, 1]];
    const coef = T.map(r => r.reduce((s, v, c) => s + v * th[c], 0));
    const robust = T.map(r => T.map(r2 => r.reduce((s, v, a) => s + v * r2.reduce((t, w, b) => t + w * Vr[a][b], 0), 0)));
    // log ratio of hazard ratios = -b3 / sigma; delta method on (b3, log sigma).
    const scale = Math.sqrt(G / (G - 1)), df = G - 1, b3 = coef[3], gEst = -b3 / sig, grad = [-1 / sig, b3 / sig];
    const vg = grad[0] * grad[0] * robust[3][3] + 2 * grad[0] * grad[1] * robust[3][4] + grad[1] * grad[1] * robust[4][4];
    const se = Math.sqrt(vg) * scale, tq = dist.tInv(1 - (1 - level) / 2, df), t = gEst / se, p = dist.tTwoSided(t, df);
    // The few-cluster rule on the Weibull scores: the delta-method row of -b3/sigma in the fit's own coding.
    const sm = small([...shares.values()], V, [...sums.values()], th);
    const Lrow = [...T[3].slice(0, 4).map(v => -v / sig), b3 / sig];
    const rule = sm.ok ? smallCombo(gEst, sm, Lrow, dDf, [0, 0, 1], level) : null;
    return { ok: true, coefficients: coef, robustCov: robust, scale: sig, logLik: fit.logLik, clusters: G, small: rule, smallReason: sm.ok ? null : sm.reason,
      scaled: { estimate: Math.exp(gEst), coefficient: gEst, ci: [Math.exp(gEst - tq * se), Math.exp(gEst + tq * se)], se, seScale: 'log', t, df, p, pShown: pDisplay(p).shown, information: true } };
  }

  function icluster(data, options = {}) {
    const o = options && typeof options === 'object' ? options : {};
    const level = o.level == null ? LEVEL : o.level;
    if (!(isNum(level) && level > 0 && level < 1)) return refuse('bad_level');
    const root = o.cr2Root == null ? 'whitened' : o.cr2Root;
    if (!['whitened', 'glm', 'whitenedRows'].includes(root)) return refuse('bad_cr2_root');
    const maxBins = o.maxBins == null ? MAX_BINS : o.maxBins;
    if (!(Number.isInteger(maxBins) && maxBins >= 1)) return refuse('bad_max_bins');
    const keys = ['lastAlive', 'foundDead', 'treatment', 'within', 'cluster'];
    if (!data || typeof data !== 'object' || !keys.every(k => Array.isArray(data[k]))) return refuse('bad_columns');
    const n = data.lastAlive.length;
    if (keys.some(k => data[k].length !== n)) return refuse('columns_differ_in_length');
    if (!n) return refuse('no_rows');
    const L = data.lastAlive, R = data.foundDead.map(v => (v == null ? null : v));
    if (L.some(v => !isNum(v) || v < 0) || R.some(v => v !== null && !isNum(v))) return refuse('values_not_numbers');
    if (R.some((v, i) => v !== null && !(v > L[i]))) return refuse('found_dead_not_after_last_alive');
    if (['treatment', 'within', 'cluster'].some(k => data[k].some(label))) return refuse('missing_label');
    // A fly last seen alive at time 0 and never found dead was not followed at all: it says nothing about the hazard (R
    // survreg refuses the row: "Invalid survival times"). It is left out before every count and both fits, and counted in
    // `leftOut`; kept, it changed the Weibull sensitivity's sandwich and, alone in a vial, the number of vials.
    const unseen = L.map((v, i) => v === 0 && R[i] === null);
    if (unseen.some(Boolean)) {
      const keep = k => data[k].filter((_, i) => !unseen[i]), lost = unseen.filter(Boolean).length;
      const r = icluster({ ...data, lastAlive: keep('lastAlive'), foundDead: keep('foundDead'), treatment: keep('treatment'), within: keep('within'), cluster: keep('cluster') }, options);
      return { ...r, leftOut: { rows: lost, reason: 'last_seen_alive_at_time_0_never_found_dead' } };
    }
    const levelsOf = (col, given) => { if (given != null && !Array.isArray(given)) return null; const seen = [...new Set(col.map(String))]; const lv = given ? given.map(String) : seen; return lv.length === 2 && new Set(lv).size === 2 && seen.length === 2 && seen.every(v => lv.includes(v)) ? lv : null; };
    const tl = levelsOf(data.treatment, o.treatmentLevels), wl = levelsOf(data.within, o.withinLevels);
    if (!tl || !wl) return refuse('wrong_number_of_levels');
    const t = data.treatment.map(v => (String(v) === tl[1] ? 1 : 0)), w = data.within.map(v => (String(v) === wl[1] ? 1 : 0));
    const cluster = data.cluster.map(String), cell = w.map((v, i) => 2 * v + t[i]);   // vials by label: 1 and "1" are one vial (R: one level)
    const cells = [];
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const rows = cell.map((c, i) => (c === 2 * a + b ? i : -1)).filter(i => i >= 0);
      cells.push({ within: wl[a], treatment: tl[b], n: rows.length, deaths: rows.filter(i => R[i] !== null).length, clusters: new Set(rows.map(i => cluster[i])).size });
    }
    const G = new Set(cluster).size, spanning = new Set();
    { const first = new Map(); cluster.forEach((k, i) => { if (!first.has(k)) first.set(k, cell[i]); else if (first.get(k) !== cell[i]) spanning.add(data.cluster[i]); }); }
    const counts = { cells: cells.map(c => c.n), total: n, deaths: cells.map(c => c.deaths), clusters: G };
    const base = { analysis: A, scale: 'log', groups: cells, counts, level };
    if (cells.some(c => c.n === 0)) return refuse('empty_cell', { resultClass: 'C7', groups: cells, counts });
    if (cells.some(c => c.deaths === 0)) return refuse('separation', { resultClass: 'C7', groups: cells, counts });
    // Fewer than 5 vials: no P or interval by the few-cluster rule, and with 4 or fewer the GEE has no more vials than
    // coefficients, so not even a point estimate.
    if (G < MIN_CLUSTERS_FOR_P) return refuse('fewer_than_5_clusters', { resultClass: 'C7', groups: cells, counts, minimum: MIN_CLUSTERS_FOR_P });
    // A cell held by one vial has that vial's leverage at 1: no Mancl-DeRouen sandwich (as geeslope's 2-subject rule).
    if (cells.some(c => c.clusters < 2)) return refuse('a_cell_has_fewer_than_2_clusters', { resultClass: 'C7', groups: cells, counts });

    const maxK = Math.max(1, Math.min(maxBins, G - 3 - MIN_DF));
    const edges = mergeBins(L, R, binEdges(L, R, maxK)), K = edges.length - 1, pp = personPeriod(L, R, edges);
    const cols = { y: pp.y, off: pp.offset, bin: pp.bin.map(String), w: pp.row.map(i => w[i]), t: pp.row.map(i => t[i]), wt: pp.row.map(i => w[i] * t[i]), vial: pp.row.map(i => cluster[i]) };
    const binLevels = Array.from({ length: K }, (_, j) => String(j + 1));
    const bins = binLevels.map((_, j) => ({ from: edges[j], to: edges[j + 1], rows: pp.bin.filter(b => b === j + 1).length, deaths: pp.bin.filter((b, r) => b === j + 1 && pp.y[r] === 1).length }));
    let f;
    try {
      f = gee.fit({ response: 'y', terms: [...(K > 1 ? ['bin'] : []), 'w', 't', 'wt'], factors: { bin: binLevels }, family: 'binomial', link: 'cloglog', offset: 'off',
        cluster: 'vial', correlation: 'independence', variance: 'MD', dispersion: 'fixed', level }, cols);
    } catch (e) { f = { ok: false, reason: 'fit_failed' }; }
    const model = { bins, edges, K, rows: pp.y.length };
    if (!f.ok) return refuse(code(f.reason), { resultClass: 'C7', groups: cells, counts, model });
    const p = f.p, ix = nm => f.names.indexOf(nm), e = (pairs) => { const L2 = new Array(p).fill(0); pairs.forEach(([nm, v]) => { L2[ix(nm)] = v; }); return L2; };
    const point = L2 => { const c = L2.reduce((s, l, i) => s + l * f.coefficients[i], 0); return { estimate: Math.exp(c), coefficient: c }; };
    const few = !f.inference || G < MIN_CLUSTERS_FOR_P, fewReason = G < MIN_CLUSTERS_FOR_P ? 'fewer_than_5_clusters' : 'too_few_clusters_for_bins';
    // The rule: CR2 on the GEE scores with Bell-McCaffrey df and the design gate (smallCombo). Mancl-DeRouen with
    // t on G - p (the rule until 19 November 2026) is kept as information: a seeded null simulation
    // (test/icluster-sim.*) measured its size.
    const gp = few ? null : geeParts(f, cols);
    const sm = few ? null : !gp.cov ? { ok: false, reason: 'variance_singular' } : root === 'whitened' ? small(gp.shares, gp.cov, gp.sums, f.coefficients) : rowSmall(gp.vials, gp.cov, root);
    const dDf = designDf(cell.map(c => [c >> 1, c & 1, (c >> 1) & (c & 1)]), cluster);
    const dpart = L2 => ['w', 't', 'wt'].map(nm => L2[ix(nm)]);
    const inf = L2 => (few ? { ...point(L2), ci: null, p: null, reason: fewReason }
      : !sm.ok ? { ...point(L2), ci: null, p: null, reason: sm.reason }
      : smallCombo(L2.reduce((s2, l, i) => s2 + l * f.coefficients[i], 0), sm, L2, dDf, dpart(L2), level));
    const md = L2 => (few ? null : { ...combo(f, L2, level), variance: 'MD', information: true });
    const method = 'piecewise_ph_gee_independence';
    const Li = e([['wt', 1]]), Ls = [0, 1].map(a => e(a ? [['t', 1], ['wt', 1]] : [['t', 1]])), Ll = [0, 1].map(b2 => e(b2 ? [['w', 1], ['wt', 1]] : [['w', 1]]));
    const ir = inf(Li), answered = ir.p != null;
    const effect = { kind: 'ratio', measure: 'ratio_of_hazard_ratios', ...ir, level, of: [[wl[1], wl[0]], [tl[1], tl[0]]], method, term: 'within_x_treatment', estimand: 'population_averaged' };
    const testReason = answered ? null : ir.reason, test = answered ? { statistic: 't', value: ir.t, df: ir.df, designDf: ir.designDf, sided: 'two', alpha: ALPHA, method: 'gee_cr2_bm_t', ...pDisplay(ir.p) } : null;
    if (answered) effect.resultClass = resultClass(effect.ci, 'ratio', o.sesoi);
    const simple = Ls.map((L2, a) => ({ within: wl[a], kind: 'ratio', measure: 'hazard_ratio', of: [tl[1], tl[0]], level, method, ...inf(L2) }));
    // Holm over the two; a simple effect with no P (too few effective df) counts as untested, so the other gets the
    // Bonferroni bound min(1, 2p), which is never below Holm's.
    if (simple.every(q => q.p != null)) {
      const lo = Math.min(simple[0].p, simple[1].p), hi = Math.max(simple[0].p, simple[1].p), adj = [Math.min(1, 2 * lo), Math.max(Math.min(1, 2 * lo), hi)];
      simple.forEach(q => { q.pHolm = q.p === lo ? adj[0] : adj[1]; });
    } else simple.forEach(q => { if (q.p != null) { q.pHolm = Math.min(1, 2 * q.p); q.holmPartner = 'withheld'; } });
    simple.forEach(q => { if (q.p == null) q.resultClass = 'C7'; else { q.pHolmShown = pDisplay(q.pHolm).shown; q.resultClass = resultClass(q.ci, 'ratio', o.sesoi, q.pHolm < ALPHA); } });
    const line = Ll.map((L2, b2) => ({ treatment: tl[b2], kind: 'ratio', measure: 'hazard_ratio', of: [wl[1], wl[0]], level, method, role: 'information', ...inf(L2) }));
    const information = few ? null : { manclDeRouen: { ...md(Li), method: 'gee_md_t', simple: Ls.map(md), line: Ll.map(md) } };

    const wb = weibull(L, R, cell, cluster, level, dDf);
    let sensitivity;
    if (!wb.ok) sensitivity = { id: 'weibull_aft_cluster_cr2', result: null, reason: wb.reason };
    else if (G < MIN_CLUSTERS_FOR_P) sensitivity = { id: 'weibull_aft_cluster_cr2', result: null, reason: 'fewer_than_5_clusters' };
    else if (!wb.small) sensitivity = { id: 'weibull_aft_cluster_cr2', result: null, reason: wb.smallReason, scaled: wb.scaled };
    else {
      const r = wb.small; r.resultClass = r.p == null ? 'C7' : resultClass(r.ci, 'ratio', o.sesoi);
      sensitivity = { id: 'weibull_aft_cluster_cr2', basis: 'parametric_interval_censored', information: true,
        result: { effect: { kind: 'ratio', measure: 'ratio_of_hazard_ratios', ...r, method: 'weibull_aft_robust_cr2_t' }, scale: wb.scale, coefficients: wb.coefficients, robustCov: wb.robustCov, logLik: wb.logLik },
        scaled: wb.scaled, sameClass: answered && r.p != null ? broad(r.resultClass) === broad(effect.resultClass) : null };
    }
    const checks = [{ id: 'clusters', value: G, minPerCell: Math.min(...cells.map(c => c.clusters)), threshold: MIN_CLUSTERS_FOR_P, outcome: G < MIN_CLUSTERS_FOR_P ? 'too_few' : G < FEW_CLUSTERS_WARN ? 'few' : 'ok', switchesTest: false },
      { id: 'bins', value: K, maxBins: maxK, switchesTest: false }];
    if (spanning.size) checks.push({ id: 'clusters_span_cells', value: spanning.size, clusters: [...spanning], switchesTest: false });
    if (isNum(f.df) && f.df < MIN_DF) checks.push({ id: 'few_df', value: f.df, threshold: MIN_DF, outcome: 'below', switchesTest: false });
    checks.push({ id: 'cluster_leverage', method: 'max_trace_of_cluster_hat_matrix', value: f.maxLeverage, switchesTest: false });
    const effDf = Math.min(ir.df, ir.designDf);
    if (!few && sm.ok) checks.push({ id: 'effective_df', value: ir.df, designDf: ir.designDf, threshold: MIN_SMALL_DF, warn: WARN_SMALL_DF,
      outcome: !(effDf >= MIN_SMALL_DF) ? 'too_few' : effDf < WARN_SMALL_DF ? 'few' : 'ok', switchesTest: false });
    const warnings = f.warnings.map(code);
    // as the Cox rule: warned when any result shown with a P has fewer than WARN_SMALL_DF effective df
    const shown = [effect, ...simple, ...line, ...(sensitivity.result ? [sensitivity.result.effect] : [])].filter(q => q.p != null);
    if (shown.some(q => Math.min(q.df, q.designDf) < WARN_SMALL_DF)) warnings.push('few_effective_clusters');
    return { ok: true, ...base, effect, test, ...(testReason ? { testReason } : {}), follow: { method: 'simple_effects', adjustment: 'holm', size: 2, effects: simple }, line,
      model: { ...model, names: f.names, coefficients: f.coefficients, se: f.se, df: f.df, correlation: 'independence', variance: 'MD', inference: 'CR2', covCR2: sm && sm.ok ? sm.cov : null, link: 'cloglog', clusters: f.clusters, n: f.n },
      resultClass: answered ? effect.resultClass : 'C7', checks, sensitivity, information, warnings, validated: 'reference' };
  }
  return { icluster, ANALYSES: ['icluster'] };
}

let pending = null;
// load({ linalgBytes, distBytes }): in a browser pass the bytes; in Node without them both files are read from disk.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const wasm = new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url);
    const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
    const wasmSource = options.linalgBytes || (inNode ? import('node:fs').then(fs => fs.readFileSync(wasm)) : wasm);
    const [la, dist] = await Promise.all([loadLinalg(wasmSource), loadDist(options.distBytes)]);
    return createICluster({ gee: createGee({ la, dist }), ic: createInterval({ dist }), dist, cr2: createSurvival({ la, dist }).cr2Parts, la });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
