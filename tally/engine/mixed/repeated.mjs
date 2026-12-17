// Tally repeated measures with a residual covariance pattern (MMRM; catalogue rows 7.8 and 7.18).
// Plain JavaScript on the linear algebra module (Cholesky, pivoted QR, symmetric eigen), the linear
// model's design matrix and the distributions adapter. Written from the formulas in Jennrich and
// Schluchter (1986, Biometrics 42:805), Kenward and Roger (1997, Biometrics 53:983, including the
// second-derivative term R_ij), Satterthwaite (1946) and Fai and Cornelius (1996). The covariance
// parametrisations follow the published description of R mmrm (Apache 2.0) so that the Kenward-Roger
// numbers, which depend on the parametrisation when it is not linear, can be checked against it.
// No code from R nlme, mmrm or pbkrtest: their numbers are used in the tests only.
//
//   const rep = createRepeated({ la, dist });
//   const fit = rep.fit(model, data);              // { ok: true, ... } or { ok: false, reason }
//   rep.test(fit, rows, { df })                    // F test of rows of weights on the coefficients
//   rep.anova(fit, { df })                         // one test per fixed term
//   rep.criterionAt(fit, theta)                    // criterion, gradient, Hessian at theta (checks)
//
// model: { response, terms, intercept, contrasts, factors } as the linear model, plus
//   repeated: { subject: 'id', time: 'visit', structure: one of STRUCTURES,
//               levels: [...] }   // optional order of the visits; else numeric order, else first seen
//   method: 'REML' (default) or 'ML' (for comparing models only: tests of fixed effects need REML)
//   kenwardRoger: 'linear' (default) or 'second-order' (adds the R_ij term; depends on the parametrisation)
//
// The model is y = X b + e with e independent between subjects and Var(e_i) = Sigma[s_i, s_i], the
// rows and columns of one T-by-T matrix Sigma for the visits s_i that subject i has. A subject may
// miss visits (rows with no response are left out by the caller). Sigma = D M D: D diagonal with
// exp(theta) as entries (one value, or one per visit for the heterogeneous forms), M from the
// correlation parameters:
//   unstructured                     M = Lt Lt', Lt unit lower triangular, its entries theta (by rows)
//   toeplitz[-heterogeneous]         M_ij = rho_|i-j|, rho_d = theta_d / sqrt(1 + theta_d^2)
//   ar1[-heterogeneous]              M_ij = rho^|i-j| (visit positions), rho as above
//   compound-symmetry[-heterogeneous] M_ij = rho, rho = (1 + a) / (1 + exp(-theta)) - a, a = 1/(T-1)
//   exponential                      M_ij = rho^|t_i - t_j| (numeric times), rho = 1 / (1 + exp(-theta))
// Theta is unconstrained; the criterion (-2 log restricted likelihood, or -2 log likelihood) is
// minimised by Newton steps with the exact Hessian (eigenvalues floored), from the least-squares start,
// until the Newton decrement g' H^-1 g is below 1e-13 (full Newton steps judged on the gradient once
// the criterion is flat to rounding).
// Subjects with the same set of visits share one Cholesky factor; all sums are over these patterns
// through cross-products of [X y], so no n-by-n matrix and no per-subject loop after the set-up.
// Kenward-Roger: W = inverse of the observed information (half the Hessian of the criterion). Default
// 'linear': without the second-derivative term R_ij, so the answer does not depend on how the pattern is
// parametrised (equal to SAS PROC MIXED DDFM=KR for TYPE=UN, which is linear in its parameters, and to
// mmrm's "Kenward-Roger-Linear"); 'second-order' adds R_ij in the parametrisation above (mmrm's
// "Kenward-Roger"). Satterthwaite uses the same W. Boundary: judged on the fitted covariance.
import { designMatrix } from '../lm/lm.mjs';

const bad = m => { throw new TypeError('repeated: ' + m); };
const LOG2PI = Math.log(2 * Math.PI);
const mat = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const mul = (A, B) => A.map(r => B[0].map((_, j) => { let s = 0; for (let k = 0; k < B.length; k++) s += r[k] * B[k][j]; return s; }));
const tr = A => A.reduce((s, r, i) => s + r[i], 0);
const trProd = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) for (let j = 0; j < A.length; j++) s += A[i][j] * B[j][i]; return s; };
const transpose = A => A[0].map((_, j) => A.map(r => r[j]));
const INTERNAL = new WeakMap();
// Work per Newton step above which fit.size.slow is true: about 2.5 s in Node 22 on the cloud container (measured
// 25 ns per unit per step, 6 to 16 steps; 10 visits, 300 subjects, unstructured, 20% gaps: 2.8e7, 6 s). NOTES.md.
const SIZE_WARN = 1e7;

export const STRUCTURES = ['unstructured', 'toeplitz', 'toeplitz-heterogeneous', 'ar1', 'ar1-heterogeneous',
  'compound-symmetry', 'compound-symmetry-heterogeneous', 'exponential', 'antedependence', 'antedependence-heterogeneous'];

// ---- covariance patterns: M, its first and second derivatives in the correlation parameters ----
const tanhMap = t => { const u = 1 + t * t; return [t / Math.sqrt(u), u ** -1.5, -3 * t * u ** -2.5]; }; // value, d1, d2
const logistic = t => { const s = 1 / (1 + Math.exp(-t)); return [s, s * (1 - s), s * (1 - s) * (1 - 2 * s)]; };
const powD = ([r, r1, r2], d) => { // rho^d and its derivatives in theta
  if (d === 0) return [1, 0, 0];
  const pm1 = d === 1 ? 1 : r ** (d - 1);
  return [r * pm1, d * pm1 * r1, (d === 1 ? 0 : d * (d - 1) * r ** (d - 2) * r1 * r1) + d * pm1 * r2];
};
function corrPattern(kind, T, dist) {
  const lagMatrix = f => { // M_ij = f(i, j) -> [value, d1, d2] on one parameter
    const M = mat(T, T), d1 = mat(T, T), d2 = mat(T, T);
    for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) { const v = f(i, j); M[i][j] = v[0]; d1[i][j] = v[1]; d2[i][j] = v[2]; }
    return { M, dM: [d1], d2M: () => d2 };
  };
  if (kind === 'ar1') return { m: 1, start: [0], eval: ([t]) => { const r = tanhMap(t); return lagMatrix((i, j) => powD(r, Math.abs(i - j))); } };
  if (kind === 'exponential') {
    // Start at correlation 0.5 over the median distance between distinct times, so finer units of time
    // (hours, seconds) fit as well as days. Much coarser units (times under about 1e-3 apart) can still
    // fail: the logit of the correlation per unit then grows without limit.
    const ds = dist.flat().filter(v => v > 0).sort((a, b) => a - b), md = ds[Math.floor(ds.length / 2)], r0 = 0.5 ** (1 / md);
    return { m: 1, start: [Math.log(r0 / (1 - r0))], eval: ([t]) => { const r = logistic(t); return lagMatrix((i, j) => (i === j ? [1, 0, 0] : powD(r, dist[i][j]))); } };
  }
  if (kind === 'compound-symmetry') {
    const a = 1 / (T - 1);
    return { m: 1, start: [Math.log(a)], eval: ([t]) => { const [s, s1, s2] = logistic(t); return lagMatrix((i, j) => (i === j ? [1, 0, 0] : [s * (1 + a) - a, s1 * (1 + a), s2 * (1 + a)])); } };
  }
  if (kind === 'toeplitz') return {
    m: T - 1, start: new Array(T - 1).fill(0),
    eval: th => {
      const r = th.map(tanhMap), M = mat(T, T), dM = th.map(() => mat(T, T)), d2 = th.map(() => mat(T, T));
      for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) {
        const d = Math.abs(i - j);
        if (d === 0) { M[i][j] = 1; continue; }
        M[i][j] = r[d - 1][0]; dM[d - 1][i][j] = r[d - 1][1]; d2[d - 1][i][j] = r[d - 1][2];
      }
      return { M, dM, d2M: (k, l) => (k === l ? d2[k] : null) };
    },
  };
  if (kind === 'antedependence') return { // M_ij = prod of rho_k for k from min(i, j) to max(i, j) - 1 (consecutive visits)
    m: T - 1, start: new Array(T - 1).fill(0),
    eval: th => {
      const r = th.map(tanhMap), M = mat(T, T), dM = th.map(() => mat(T, T)), d2 = [];
      const prodEx = (i, j, ex) => { let v = 1; for (let k = i; k < j; k++) if (!ex.includes(k)) v *= r[k][0]; return v; };
      for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) {
        const a = Math.min(i, j), b = Math.max(i, j);
        M[i][j] = prodEx(a, b, []);
        for (let k = a; k < b; k++) dM[k][i][j] = prodEx(a, b, [k]) * r[k][1];
      }
      const d2M = (k, l) => {
        if (k > l) [k, l] = [l, k];
        const key = k * T + l; if (d2[key] !== undefined) return d2[key];
        const D = mat(T, T); let any = false;
        for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) {
          const a = Math.min(i, j), b = Math.max(i, j);
          if (k < a || l >= b) continue;
          D[i][j] = k === l ? prodEx(a, b, [k]) * r[k][2] : prodEx(a, b, [k, l]) * r[k][1] * r[l][1]; any = true;
        }
        return (d2[key] = any ? D : null);
      };
      return { M, dM, d2M };
    },
  };
  if (kind === 'unstructured') {
    const pos = []; for (let i = 1; i < T; i++) for (let j = 0; j < i; j++) pos.push([i, j]);
    return {
      m: pos.length, start: new Array(pos.length).fill(0),
      eval: th => {
        const Lt = mat(T, T); for (let i = 0; i < T; i++) Lt[i][i] = 1;
        pos.forEach(([i, j], k) => { Lt[i][j] = th[k]; });
        const M = mul(Lt, transpose(Lt));
        const dM = pos.map(([i, j]) => { const D = mat(T, T); for (let b = 0; b < T; b++) { D[i][b] += Lt[b][j]; D[b][i] += Lt[b][j]; } return D; });
        const d2M = (k, l) => {
          const [i, j] = pos[k], [i2, j2] = pos[l];
          if (j !== j2) return null;
          const D = mat(T, T); D[i][i2] += 1; D[i2][i] += 1; return D;
        };
        return { M, dM, d2M };
      },
    };
  }
  return bad('unknown structure');
}
function pattern(structure, T, dist) {
  const het = structure === 'unstructured' || structure.endsWith('-heterogeneous');
  const corr = corrPattern(structure.replace('-heterogeneous', ''), T, dist), nsd = het ? T : 1;
  const names = (het ? Array.from({ length: T }, (_, a) => (structure === 'unstructured' ? 'logScale' : 'logSd') + (a + 1)) : ['logSd']).concat(Array.from({ length: corr.m }, (_, k) => 'corr' + (k + 1)));
  // Sigma, its first derivatives (K matrices) and second derivatives (function of k <= l, null if zero).
  function evalSigma(theta) {
    const d = Array.from({ length: T }, (_, i) => Math.exp(theta[het ? i : 0])), c = corr.eval(theta.slice(nsd));
    const S = c.M.map((r, i) => r.map((v, j) => d[i] * d[j] * v));
    const w = a => (het ? (i, j) => (i === a) + (j === a) : () => 2); // d Sigma_ij / d logSd_a = Sigma_ij w
    const dS = [];
    for (let a = 0; a < nsd; a++) { const f = w(a); dS.push(S.map((r, i) => r.map((v, j) => v * f(i, j)))); }
    const dSc = c.dM.map(D => D.map((r, i) => r.map((v, j) => d[i] * d[j] * v)));
    dS.push(...dSc);
    const d2S = (k, l) => {
      if (k > l) [k, l] = [l, k];
      if (l < nsd) { const f = w(k), g = w(l); return S.map((r, i) => r.map((v, j) => v * f(i, j) * g(i, j))); }
      if (k < nsd) { const f = w(k); return dSc[l - nsd].map((r, i) => r.map((v, j) => v * f(i, j))); }
      const D = c.d2M(k - nsd, l - nsd);
      return D && D.map((r, i) => r.map((v, j) => d[i] * d[j] * v));
    };
    return { S, dS, d2S };
  }
  return { K: nsd + corr.m, nsd, names, startCorr: corr.start, evalSigma };
}

export function createRepeated({ la, dist } = {}) {
  if (!la || !dist) bad('createRepeated needs { la, dist }');

  function chol(A) {
    for (const r of A) for (const v of r) if (!Number.isFinite(v)) return null;
    const S = A.map((r, i) => r.map((v, j) => (v + A[j][i]) / 2));
    let ch; try { ch = la.cholesky(S); } catch { return null; }
    if (!ch.ok) return null;
    for (let i = 0; i < S.length; i++) if (!(ch.L[i][i] > 0)) return null;
    return ch.L;
  }
  function spdInv(A) { // inverse and log-determinant of a symmetric positive definite matrix, or null
    const n = A.length, L = chol(A);
    if (!L) return null;
    const Li = mat(n, n);
    for (let c = 0; c < n; c++) for (let i = c; i < n; i++) { let s = i === c ? 1 : 0; for (let k = c; k < i; k++) s -= L[i][k] * Li[k][c]; Li[i][c] = s / L[i][i]; }
    const inv = mat(n, n);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = 0; for (let k = i; k < n; k++) s += Li[k][i] * Li[k][j]; inv[i][j] = s; inv[j][i] = s; }
    let logdet = 0; for (let i = 0; i < n; i++) logdet += 2 * Math.log(L[i][i]);
    return { inv, logdet };
  }

  function build(model, data) {
    if (!model || !data) bad('a model and data are needed');
    if (model.weights != null) bad('weights are not supported');
    if (model.random != null) bad('random terms with a covariance pattern are not supported (use mixed.fit)');
    const rp = model.repeated;
    if (!rp || typeof rp.subject !== 'string' || typeof rp.time !== 'string') bad('repeated needs { subject, time, structure }');
    if (!STRUCTURES.includes(rp.structure)) bad('structure must be one of ' + STRUCTURES.join(', '));
    const dm = designMatrix(model, data), n = dm.n, pFull = dm.p;
    if (rp.group != null && typeof rp.group !== 'string') bad('repeated.group must be a column name');
    for (const g of [rp.subject, rp.time].concat(rp.group != null ? [rp.group] : [])) {
      const col = data[g];
      if (!col || col.length !== n) bad('the column "' + g + '" is missing or has the wrong length');
      for (let i = 0; i < n; i++) { const v = col[i]; if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) bad('the column "' + g + '" has a missing value (row ' + (i + 1) + ')'); }
    }
    const tcol = data[rp.time];
    let levels;
    if (rp.levels != null) {
      levels = rp.levels.map(String);
      if (new Set(levels).size !== levels.length) bad('repeated.levels has a repeated value');
      for (let i = 0; i < n; i++) if (!levels.includes(String(tcol[i]))) bad('the visit "' + tcol[i] + '" is not in repeated.levels (row ' + (i + 1) + ')');
    } else if (tcol.every(v => typeof v === 'number')) levels = [...new Set(tcol)].sort((a, b) => a - b).map(String);
    else {
      // Text labels in order of first appearance: fine where the order does not matter (unstructured,
      // compound symmetry), refused where lags depend on it (a subject who skipped a visit would reorder them).
      if (/^(ar1|toeplitz|antedependence)/.test(rp.structure)) bad('the ' + rp.structure + ' structure needs repeated.levels (the visits in time order) when the visits are not numbers');
      levels = [...new Set(tcol.map(String))];
    }
    const T = levels.length;
    if (T < 2) return { refused: 'one-visit' };
    const seen = new Set(tcol.map(String)), unseen = levels.find(l => !seen.has(l));
    if (unseen !== undefined) return { refused: 'visit-not-observed', visit: unseen };
    let tdist = null;
    if (rp.structure === 'exponential') {
      const x = levels.map(Number);
      if (x.some(v => !Number.isFinite(v))) bad('the exponential structure needs numeric times');
      tdist = x.map(a => x.map(b => Math.abs(a - b)));
    }
    const vIndex = new Map(levels.map((l, a) => [l, a]));
    // Groups (mmrm us(visit | group / subject)): one covariance matrix per group, the same pattern in each.
    const gcol = rp.group != null ? data[rp.group] : null;
    const gLevels = !gcol ? [null] : gcol.every(v => typeof v === 'number') ? [...new Set(gcol)].sort((a, b) => a - b).map(String) : [...new Set(gcol.map(String))].sort();
    const gOf = i => (gcol ? gLevels.indexOf(String(gcol[i])) : 0), G = gLevels.length;
    if (gcol) for (let g = 0; g < G; g++) {
      const seenG = new Set(); for (let i = 0; i < n; i++) if (gOf(i) === g) seenG.add(String(tcol[i]));
      const miss = levels.find(l => !seenG.has(l));
      if (miss !== undefined) return { refused: 'visit-not-observed', visit: miss, group: gLevels[g] };
    }
    const norms = dm.names.map((_, j) => Math.sqrt(dm.X.reduce((s, r) => s + r[j] * r[j], 0)) || 1);
    const aliased = la.lstsq(dm.X.map(r => r.map((v, j) => v / norms[j])), dm.y, { tol: 1e-7 }).aliased;
    const keep = dm.names.map((_, j) => j).filter(j => !aliased.includes(j)), p = keep.length;
    // Subjects, their visits, then patterns of visits with summed cross-products of w = [x, y].
    const subj = new Map();
    for (let i = 0; i < n; i++) {
      const key = String(data[rp.subject][i]);
      let s = subj.get(key); if (!s) { s = new Map(); s.g = gOf(i); subj.set(key, s); }
      if (s.g !== gOf(i)) return { refused: 'group-varies-within-subject', subject: key };
      const a = vIndex.get(String(tcol[i]));
      if (s.has(a)) return { refused: 'duplicate-visit', subject: key, visit: levels[a] };
      s.set(a, i);
    }
    // A response on a large level (y near 1e6 with a spread near 1): the cross-products of [x, y] below would hold y'y
    // near 1e12 n and every residual sum of squares formed from them would lose its digits (the fit then failed to
    // converge). When the root mean square of y is over 100 times that of the least-squares residuals (the rule of
    // lm.mjs), the response is replaced by those residuals, y - X b0: the covariance fit is the same, and the
    // coefficients are those of the residuals plus b0 (evaluate() gives both).
    let yUse = dm.y, b0 = null;
    if (keep.length) {
      const ols = la.lstsq(dm.X.map(r => keep.map(j => r[j] / norms[j])), dm.y, { tol: 1e-7 });
      const ms = v => v.reduce((t, x) => t + x * x, 0) / v.length, mr = ms(ols.residuals);
      if (mr > 0 && ms(dm.y) > 1e4 * mr) { yUse = ols.residuals; b0 = ols.coefficients.map((v, a) => v / norms[keep[a]]); }
    }
    const pat = new Map(), w1 = p + 1;
    for (const s of subj.values()) {
      const idx = [...s.keys()].sort((a, b) => a - b), key = s.g + '|' + idx.join(',');
      let P = pat.get(key);
      if (!P) { P = { idx, g: s.g, count: 0, Z: new Float64Array(idx.length * idx.length * w1 * w1), W: [] }; pat.set(key, P); }
      P.count++;
      const W = idx.map(a => { const r = s.get(a); return keep.map(j => dm.X[r][j]).concat(yUse[r]); });
      P.W.push(W); // per subject [x, y] rows: only the empirical (sandwich) covariance needs them
      const t = idx.length;
      for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) {
        const off = (a * t + b) * w1 * w1, wa = W[a], wb = W[b];
        for (let x = 0; x < w1; x++) for (let y = 0; y < w1; y++) P.Z[off + x * w1 + y] += wa[x] * wb[y];
      }
    }
    const base = pattern(rp.structure, T, tdist), Kb = base.K;
    const cov = { K: Kb * G, Kb, G, nsd: base.nsd, base,
      names: gcol ? gLevels.flatMap(l => base.names.map(nm => l + ':' + nm)) : base.names,
      evalSigma: th => gLevels.map((_, g) => base.evalSigma(th.slice(g * Kb, (g + 1) * Kb))) };
    if (n - p <= cov.K) return { refused: 'too-few-rows' };
    // Start: least-squares coefficients, then the SD of the residuals at each visit. Columns at unit length,
    // as for the aliasing check above: the rank decision is relative to the largest column, so raw columns
    // whose sizes differ by about 1e7 (a covariate near 1e8 beside the intercept) would lose rank here. The
    // residuals do not depend on the scale; lstsq returns them in the original units of y.
    const res = keep.length ? la.lstsq(dm.X.map(r => keep.map(j => r[j] / norms[j])), dm.y, { tol: 1e-7 }).residuals : dm.y;
    const ss = gLevels.map(() => new Array(T).fill(0)), nn = gLevels.map(() => new Array(T).fill(0));
    for (let i = 0; i < n; i++) { const a = vIndex.get(String(tcol[i])), g = gOf(i); ss[g][a] += res[i] * res[i]; nn[g][a]++; }
    const sum = v => v.reduce((s, x) => s + x, 0), pooledVar = sum(ss.map(sum)) / n;
    const start = [];
    for (let g = 0; g < G; g++) {
      const pooled = Math.log(Math.sqrt(sum(ss[g]) / sum(nn[g])) || Math.sqrt(pooledVar) || 1);
      start.push(...(cov.nsd === 1 ? [pooled] : ss[g].map((v, a) => (nn[g][a] && v > 0 ? Math.log(Math.sqrt(v / nn[g][a])) : pooled))), ...base.startCorr);
    }
    return { dm, n, p, pFull, keep, aliased, levels, groups: gLevels, T, cov, patterns: [...pat.values()], subjects: subj.size, start, pooledVar, b0 };
  }

  // Work of one Newton step (multiply-adds, roughly): per pattern of visits K^2 t^2 (Hessian pairs) +
  // K t^2 (p+1)^2 (contractions) + K t^3 (products), plus K^2 p^2 for the coefficient terms.
  function workOf(st) {
    const { cov, p } = st, Kb = cov.Kb, K = cov.K, w1 = p + 1;
    let w = K * K * p * p;
    for (const P of st.patterns) { const t = P.idx.length; w += Kb * Kb * t * t + Kb * t * t * w1 * w1 + Kb * t * t * t; }
    return w;
  }

  // Contraction sum_ab M_ab Z_ab over one pattern: a (p+1)-square matrix.
  function contract(P, M, w1, out, scale = 1) {
    const t = P.idx.length, Z = P.Z;
    for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) {
      const m = M[a][b] * scale; if (m === 0) continue;
      const off = (a * t + b) * w1 * w1;
      for (let x = 0; x < w1; x++) { const o = out[x]; for (let y = 0; y < w1; y++) o[y] += m * Z[off + x * w1 + y]; }
    }
    return out;
  }
  const sub = (S, idx) => idx.map(a => idx.map(b => S[a][b]));

  // Criterion (level 0), gradient (1), Hessian and Kenward-Roger pieces (2) at theta.
  function evaluate(st, theta, reml, level) {
    const { p, n, cov, patterns } = st, w1 = p + 1, K = cov.K;
    let sig; try { sig = cov.evalSigma(theta); } catch { return null; }
    const Kb = cov.Kb;
    const pp = patterns.map(P => {
      const sg = sig[P.g], iv = spdInv(sub(sg.S, P.idx)), o = P.g * Kb;
      // dS: derivatives of this pattern's covariance in every theta (null for another group's parameters)
      return iv && { P, Vi: iv.inv, logdet: iv.logdet,
        dS: Array.from({ length: K }, (_, k) => (k >= o && k < o + Kb ? sub(sg.dS[k - o], P.idx) : null)),
        d2S: (k, l) => { if (k < o || l < o || k >= o + Kb || l >= o + Kb) return null; const D = sg.d2S(k - o, l - o); return D && sub(D, P.idx); } };
    });
    if (pp.some(x => !x)) return null;
    let logdet = 0; const C0 = mat(w1, w1);
    for (const x of pp) { logdet += x.P.count * x.logdet; contract(x.P, x.Vi, w1, C0); }
    const XVX = C0.slice(0, p).map(r => r.slice(0, p)), XVy = C0.slice(0, p).map(r => r[p]);
    const fi = p ? spdInv(XVX) : { inv: [], logdet: 0 };
    if (!fi) return null;
    const Phi = fi.inv, beta = Phi.map(r => dot(r, XVy));
    // r' M r and X' M r from a contraction C (M = V^-1 A V^-1 summed over subjects)
    const rr = C => { let s = C[p][p]; for (let x = 0; x < p; x++) { s -= beta[x] * (C[x][p] + C[p][x]); for (let y = 0; y < p; y++) s += beta[x] * C[x][y] * beta[y]; } return s; };
    const xr = C => C.slice(0, p).map((r, x) => r[p] - dot(r.slice(0, p), beta));
    const xx = C => C.slice(0, p).map(r => r.slice(0, p));
    const rVr = rr(C0), dof = reml ? n - p : n;
    const crit = logdet + (reml ? fi.logdet : 0) + rVr + dof * LOG2PI;
    if (!Number.isFinite(crit)) return null;
    // beta: the coefficients of y; betaC: those of the response the cross-products hold (y - X b0 when st.b0 is set)
    const e = { theta, crit, beta: st.b0 ? beta.map((v, i) => v + st.b0[i]) : beta, betaC: beta, Phi, Sigma: sig.map(x => x.S), logdetXVX: fi.logdet };
    if (level < 1) return e;
    const VS = pp.map(x => x.dS.map(D => D && mul(x.Vi, D)));  // V_i^-1 dSigma_k (null: another group's parameter)
    const A = [], Ck = [], g = new Array(K).fill(0);
    for (let k = 0; k < K; k++) {
      const C = mat(w1, w1);
      pp.forEach((x, q) => { if (!VS[q][k]) return; g[k] += x.P.count * tr(VS[q][k]); contract(x.P, mul(VS[q][k], x.Vi), w1, C); });
      Ck.push(C); A.push(xx(C));
      g[k] -= rr(C);
      if (reml) g[k] -= trProd(Phi, A[k]);
    }
    e.g = g;
    if (level < 2) return e;
    // Hessian. Each pair (k, l) needs only scalars: traces of t-by-t products against two
    // per-pattern t-by-t matrices made once per theta, ZP_ab = tr(Phi Zxx_ab) and RR_ab = sum r_a r_b,
    // so a pair costs t^2 per pattern instead of a contraction of t^2 (p+1)^2.
    const u = Ck.map(xr), H = mat(K, K), PA = A.map(Ak => mul(Phi, Ak));
    const ewSum = (X, Y) => { let s = 0; for (let i = 0; i < X.length; i++) for (let j = 0; j < X.length; j++) s += X[i][j] * Y[i][j]; return s; }; // tr(X Y')
    const aux = pp.map((x, q) => {
      const t = x.P.idx.length, ZP = mat(t, t), RR = mat(t, t), Z = x.P.Z;
      for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) {
        const off = (a * t + b) * w1 * w1; let zp = 0, r = Z[off + p * w1 + p];
        for (let i = 0; i < p; i++) { r -= beta[i] * (Z[off + i * w1 + p] + Z[off + p * w1 + i]); for (let j = 0; j < p; j++) { const z = Z[off + i * w1 + j]; zp += Phi[j][i] * z; r += beta[i] * z * beta[j]; } }
        ZP[a][b] = zp; RR[a][b] = r;
      }
      const G = reml ? ZP.map((rw, a) => rw.map((v, b) => 2 * v + 2 * RR[a][b])) : RR.map(rw => rw.map(v => 2 * v)); // weights on V^-1 S_k V^-1 S_l V^-1
      const G2 = reml ? ZP.map((rw, a) => rw.map((v, b) => v + RR[a][b])) : RR;                                     // weights on V^-1 S_kl V^-1
      const ViG2Vi = mul(mul(x.Vi, G2), x.Vi);
      return { VS: VS[q], Xk: VS[q].map(M => M && mul(M, x.Vi)), YlT: VS[q].map(M => M && transpose(mul(transpose(M), G))), ViG2Vi };
    });
    for (let k = 0; k < K; k++) for (let l = k; l < K; l++) {
      let h = 0;
      pp.forEach((x, q) => {
        const c = aux[q]; if (!c.VS[k] || !c.VS[l]) return;
        const D2 = x.d2S(k, l);
        // V^-1 S_k V^-1 S_l V^-1 against G: tr(Xk Yl) with Xk = Vi Sk Vi, Yl = Sl Vi G (kept transposed)
        h += ewSum(c.Xk[k], c.YlT[l]) - x.P.count * trProd(c.VS[k], c.VS[l]);
        if (D2) h += x.P.count * trProd(x.Vi, D2) - ewSum(D2, c.ViG2Vi);
      });
      h -= 2 * dot(u[k], Phi.map(r => dot(r, u[l])));
      if (reml) h -= trProd(PA[k], PA[l]);
      H[k][l] = H[l][k] = h;
    }
    Object.assign(e, { H, A, pp, VS, w1 });
    return e;
  }

  // Newton with the exact Hessian; eigenvalues floored so each step goes downhill; backtracking.
  function optimise(st, reml) {
    let x = st.start.slice(), cur = evaluate(st, x, reml, 2);
    if (!cur) return null;
    let it = 0;
    for (; it < 200; it++) {
      const K = x.length;
      let eg; try { eg = la.eigSym(cur.H.map((r, i) => r.map((v, j) => (v + cur.H[j][i]) / 2))); } catch { return null; }
      const top = Math.max(...eg.values.map(Math.abs), 1e-12);
      const step = new Array(K).fill(0);
      for (let k = 0; k < K; k++) {
        const lam = Math.max(Math.abs(eg.values[k]), 1e-6 * top), c = dot(eg.vectors.map(r => r[k]), cur.g) / lam;
        for (let i = 0; i < K; i++) step[i] -= c * eg.vectors[i][k];
      }
      // Newton decrement g' H^-1 g below 1e-13: converged (free of the size of the data and units of y).
      if (-dot(cur.g, step) < 1e-13) break;
      const big = Math.max(...step.map(Math.abs)); if (big > 20) for (let i = 0; i < K; i++) step[i] *= 20 / big;
      let t = 1, nxt = null, xn;
      for (let b = 0; b < 40; b++) {
        xn = x.map((v, i) => v + t * step[i]);
        const e = evaluate(st, xn, reml, 0);
        if (e && e.crit <= cur.crit + 1e-4 * t * dot(cur.g, step)) { nxt = e; break; }
        t /= 2;
      }
      if (!nxt || !(nxt.crit < cur.crit)) {
        // The criterion no longer falls by more than its rounding (a flat optimum, e.g. correlations near
        // 1). Near the optimum take full Newton steps while they shrink the decrement, judged on the
        // gradient, which keeps its precision there.
        const dec = -dot(cur.g, step);
        if (dec > 1e-4) break;
        const full = x.map((v, i) => v + step[i] * (big > 20 ? big / 20 : 1)), e = evaluate(st, full, reml, 2);
        if (!e) break;
        const ie = spdInv(e.H), d2 = ie ? dot(e.g, ie.inv.map(r => dot(r, e.g))) : Infinity;
        if (!(d2 < dec)) break;
        x = full; cur = e; continue;
      }
      x = xn; cur = evaluate(st, x, reml, 2);
      if (!cur) return null;
    }
    if (cur) cur.iterations = it;
    return cur;
  }

  // Kenward-Roger: Phi_A = Phi + 2 Phi [sum_kl W_kl (Q_kl - P_k Phi P_l - R_kl / 4)] Phi, with the
  // sums over (k, l) taken inside each pattern before one contraction: sum_kl W_kl S_k V^-1 S_l and
  // sum_kl W_kl S_kl are t-by-t matrices.
  // linear: without the R_ij term (invariant to the parametrisation; SAS TYPE=UN, mmrm "Kenward-Roger-Linear").
  function krPieces(st, e, linear) {
    const iv = spdInv(e.H);
    if (!iv) return { failed: 'information-not-positive-definite' };
    const W = iv.inv.map(r => r.map(v => 2 * v)), K = W.length, p = e.Phi.length, w1 = e.w1, C = mat(w1, w1);
    e.pp.forEach((x, q) => {
      const t = x.P.idx.length, Sk = x.dS, M = mat(t, t);
      for (let k = 0; k < K; k++) {
        if (!Sk[k]) continue;
        const Tk = mat(t, t);
        for (let l = 0; l < K; l++) { const w = W[k][l]; if (w === 0 || !Sk[l]) continue; const Sl = Sk[l]; for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) Tk[a][b] += w * Sl[a][b]; }
        const SVT = mul(mul(Sk[k], x.Vi), Tk);
        for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) M[a][b] += SVT[a][b];
        if (!linear) for (let l = 0; l < K; l++) { const D2 = x.d2S(k, l); if (!D2) continue; const w = W[k][l] / 4; for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) M[a][b] -= w * D2[a][b]; }
      }
      contract(x.P, mul(mul(x.Vi, M), x.Vi), w1, C);
    });
    const mid = C.slice(0, p).map(r => r.slice(0, p));
    for (let k = 0; k < K; k++) {
      const AW = mat(p, p);
      for (let l = 0; l < K; l++) for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) AW[x][y] += W[k][l] * e.A[l][x][y];
      const APA = mul(mul(e.A[k], e.Phi), AW);
      for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) mid[x][y] -= APA[x][y];
    }
    const Lam = mul(mul(e.Phi, mid), e.Phi), PhiA = e.Phi.map((r, x) => r.map((v, y) => v + Lam[x][y] + Lam[y][x]));
    return { W, PhiA, failed: spdInv(PhiA) ? null : 'adjusted-covariance-not-positive-definite' };
  }
  function krTest(I, L) {
    const { e, kr } = I, l = L.length, Phi = e.Phi;
    if (kr.failed) return { ok: false, reason: kr.failed };
    const Lt = transpose(L), Lb = L.map(r => dot(r, e.beta));
    const mid = spdInv(mul(mul(L, Phi), Lt)), adj = spdInv(mul(mul(L, kr.PhiA), Lt));
    if (!mid || !adj) return { ok: false, reason: 'adjusted-covariance-not-positive-definite' };
    const Theta = mul(mul(Lt, mid.inv), L), TP = e.A.map(A => mul(mul(mul(Theta, Phi), A), Phi)), t1 = TP.map(tr);
    let A1 = 0, A2 = 0;
    for (let i = 0; i < TP.length; i++) for (let j = 0; j < TP.length; j++) { A1 += kr.W[i][j] * t1[i] * t1[j]; A2 += kr.W[i][j] * trProd(TP[i], TP[j]); }
    const B = (A1 + 6 * A2) / (2 * l), g = ((l + 1) * A1 - (l + 4) * A2) / ((l + 2) * A2), den = 3 * l + 2 * (1 - g);
    const c1 = g / den, c2 = (l - g) / den, c3 = (l + 2 - g) / den, Es = 1 / (1 - A2 / l);
    const Vs = (2 / l) * (1 + c1 * B) / ((1 - c2 * B) ** 2 * (1 - c3 * B)), rho = Vs / (2 * Es * Es);
    const ddf = 4 + (l + 2) / (l * rho - 1), scale = ddf / (Es * (ddf - 2));
    if (!Number.isFinite(ddf) || !(ddf > 0) || !Number.isFinite(scale) || !(scale > 0)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
    const F = scale / l * dot(Lb, adj.inv.map(r => dot(r, Lb)));
    return { ok: true, F, ndf: l, ddf, scale, p: dist.fSf(F, l, ddf) };
  }
  function satTest(I, L) {
    const { e, kr } = I, l = L.length, Phi = e.Phi;
    if (!kr.W) return { ok: false, reason: 'hessian-not-positive' };
    if (l > 1) { // orthonormal rows first: Fai and Cornelius depends on the basis
      L = L.map(r => r.slice());
      for (let i = 0; i < l; i++) { for (let k = 0; k < i; k++) { const c = dot(L[i], L[k]); L[i] = L[i].map((v, j) => v - c * L[k][j]); } const nr = Math.sqrt(dot(L[i], L[i])); L[i] = L[i].map(v => v / nr); }
    }
    const nuOf = row => {
      const w = Phi.map(r => dot(r, row)), v = dot(row, w), g = e.A.map(A => dot(w, A.map(r => dot(r, w))));
      return { v, nu: 2 * v * v / dot(g, kr.W.map(r => dot(r, g))) };
    };
    let F, ddf;
    if (l === 1) { const r = nuOf(L[0]); F = dot(L[0], e.beta) ** 2 / r.v; ddf = r.nu; }
    else {
      const LPL = mul(mul(L, Phi), transpose(L));
      let eg; try { eg = la.eigSym(LPL.map((r, i) => r.map((v, j) => (v + LPL[j][i]) / 2))); } catch { return { ok: false, reason: 'contrast-not-estimable' }; }
      if (precisionLost(eg.values)) return { ok: false, reason: 'contrast-scale-too-wide' };
      let E = 0; F = 0;
      const nus = [];
      for (let k = 0; k < l; k++) {
        const row = L[0].map((_, j) => { let s = 0; for (let i = 0; i < l; i++) s += eg.vectors[i][k] * L[i][j]; return s; });
        const r = nuOf(row);
        if (!(r.nu > 0) || !Number.isFinite(r.nu)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
        F += dot(row, e.beta) ** 2 / eg.values[k] / l; nus.push(r.nu);
      }
      // The rule of lmerTest (get_Fstat_ddf) and mmrm (h_md_denom_df): equal single-row df give that df; any at 2 or
      // below (to rounding: E[F] does not exist there) gives 2; otherwise 2 E / (E - l) with E = sum nu / (nu - 2).
      if (nus.every(v => Math.abs(v - nus[0]) < Math.sqrt(Number.EPSILON))) ddf = nus[0];
      else if (nus.some(v => v <= 2 + Math.sqrt(Number.EPSILON))) ddf = 2;
      else { for (const v of nus) E += v / (v - 2); ddf = E > l ? 2 * E / (E - l) : NaN; }
    }
    if (!Number.isFinite(ddf) || !(ddf > 0) || !Number.isFinite(F)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
    return { ok: true, F, ndf: l, ddf, scale: 1, p: dist.fSf(F, l, ddf) };
  }

  // Several-row Satterthwaite tests split L Phi L' by its eigenvalues (Fai and Cornelius), in the units of
  // the coefficients. Contrast rows on columns of very different scale (a covariate near 1e8 beside a factor)
  // give eigenvalues whose ratio is below the precision of the split (about 1e-16 of the largest): refused
  // by name rather than as not estimable (the estimability check in test() is scale-free). Kenward-Roger
  // is scale-free and unaffected. The basis stays in the original units, as mmrm (the df depend on it).
  const precisionLost = ev => { const top = Math.max(...ev.map(Math.abs)); return ev.some(v => !(v > 1e-10 * top)); };

  // Empirical (sandwich) covariance of the coefficients: Phi (sum_i u_i u_i') Phi, u_i = Xt_i' A_i et_i in the
  // whitened scale (Xt_i = L_i' X_i, et_i = L_i' r_i, V_i^-1 = L_i L_i'), A_i = I ('empirical', Liang and Zeger
  // 1986) or (I - H_ii)^-1/2 with H_ii = Xt_i Phi Xt_i' ('empirical-bias-reduced', Bell and McCaffrey 2002).
  // Also keeps, per subject, v-pieces for the Bell-McCaffrey Satterthwaite df of any contrast (empDf).
  function empirical(st, e, br) {
    const { p } = st, Phi = e.Phi, subs = [];
    const meat = mat(p, p);
    for (const x of e.pp) {
      const t = x.P.idx.length, Lc = chol(x.Vi); // V_i^-1 = Lc Lc'
      if (!Lc) return null;
      for (const W of x.P.W) {
        const Xt = mat(t, p), et = new Array(t).fill(0);
        for (let a = 0; a < t; a++) for (let b = a; b < t; b++) { // (Lc' W)_a = sum_b Lc[b][a] W_b
          const l = Lc[b][a]; if (l === 0) continue;
          for (let j = 0; j < p; j++) Xt[a][j] += l * W[b][j];
          et[a] += l * (W[b][p] - dot(W[b].slice(0, p), e.betaC));
        }
        let A = null;
        if (br) {
          const IH = mat(t, t), XP = mul(Xt, Phi);
          for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) IH[a][b] = (a === b) - dot(XP[a], Xt[b]);
          let eg; try { eg = la.eigSym(IH.map((r, a) => r.map((v, b) => (v + IH[b][a]) / 2))); } catch { return null; }
          if (eg.values.some(v => !(v > 1e-12))) return { failed: 'leverage-one' };
          A = mat(t, t);
          for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) { let s = 0; for (let k = 0; k < t; k++) s += eg.vectors[a][k] * eg.vectors[b][k] / Math.sqrt(eg.values[k]); A[a][b] = s; }
        }
        const Ae = A ? A.map(r => dot(r, et)) : et, u = Xt[0].map((_, j) => Xt.reduce((s, r, a) => s + r[j] * Ae[a], 0));
        for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) meat[i][j] += u[i] * u[j];
        subs.push({ Xt, A });
      }
    }
    const V = mul(mul(Phi, meat), Phi);
    return { vcov: V.map((r, i) => r.map((v, j) => (v + V[j][i]) / 2)), subs };
  }
  // Bell-McCaffrey df for one contrast c (length p) under the working model: with v_i = A_i Xt_i Phi c,
  // G = diag(v_i'v_i) - [Xt_i'v_i]' Phi [Xt_j'v_j] (the whitened (I - H) between subjects), df = tr(G)^2 / tr(G^2).
  function empDf(st, emp, Phi, c) {
    const Pc = Phi.map(r => dot(r, c)), p = Pc.length, M = mat(p, p);
    let s1 = 0, s2 = 0, cross = 0;
    for (const { Xt, A } of emp.subs) {
      const w = Xt.map(r => dot(r, Pc)), v = A ? A.map(r => dot(r, w)) : w, s = dot(v, v);
      const a = Xt[0].map((_, j) => Xt.reduce((z, r, k) => z + r[j] * v[k], 0)), q = dot(a, Phi.map(r => dot(r, a)));
      s1 += s - q; s2 += s * s; cross += s * q;
      for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) M[i][j] += a[i] * a[j];
    }
    const PM = mul(Phi, M), tGG = s2 - 2 * cross + trProd(PM, PM);
    return s1 * s1 / tGG;
  }
  function empTest(I, L) {
    const { emp } = I, l = L.length, Phi = I.e.Phi, V = emp.vcov;
    if (l > 1) { L = L.map(r => r.slice()); for (let i = 0; i < l; i++) { for (let k = 0; k < i; k++) { const c = dot(L[i], L[k]); L[i] = L[i].map((v, j) => v - c * L[k][j]); } const nr = Math.sqrt(dot(L[i], L[i])); L[i] = L[i].map(v => v / nr); } }
    let F, ddf;
    if (l === 1) { const v = dot(L[0], V.map(r => dot(r, L[0]))); F = dot(L[0], I.e.beta) ** 2 / v; ddf = empDf(I.st, emp, Phi, L[0]); }
    else {
      const LVL = mul(mul(L, V), transpose(L));
      let eg; try { eg = la.eigSym(LVL.map((r, i) => r.map((v, j) => (v + LVL[j][i]) / 2))); } catch { return { ok: false, reason: 'contrast-not-estimable' }; }
      if (precisionLost(eg.values)) return { ok: false, reason: 'contrast-scale-too-wide' };
      let E = 0; F = 0;
      for (let k = 0; k < l; k++) {
        if (!(eg.values[k] > 0)) return { ok: false, reason: 'contrast-not-estimable' };
        const row = L[0].map((_, j) => { let s = 0; for (let i = 0; i < l; i++) s += eg.vectors[i][k] * L[i][j]; return s; });
        const nu = empDf(I.st, emp, Phi, row);
        if (!(nu > 2)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
        F += dot(row, I.e.beta) ** 2 / eg.values[k] / l; E += nu / (nu - 2);
      }
      ddf = E > l ? 2 * E / (E - l) : NaN;
    }
    if (!Number.isFinite(ddf) || !(ddf > 0) || !Number.isFinite(F)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
    return { ok: true, F, ndf: l, ddf, scale: 1, p: dist.fSf(F, l, ddf) };
  }

  function fit(model, data) {
    const method = model && model.method != null ? model.method : 'REML';
    if (method !== 'REML' && method !== 'ML') bad('method must be "REML" or "ML"');
    const krKind = model && model.kenwardRoger != null ? model.kenwardRoger : 'linear';
    if (krKind !== 'linear' && krKind !== 'second-order') bad('kenwardRoger must be "linear" or "second-order"');
    const vcovKind = model && model.vcov != null ? model.vcov : 'model';
    if (!['model', 'empirical', 'empirical-bias-reduced'].includes(vcovKind)) bad('vcov must be "model", "empirical" or "empirical-bias-reduced"');
    const reml = method === 'REML', st = build(model, data);
    if (st.refused) return { ok: false, reason: st.refused, subject: st.subject, visit: st.visit, group: st.group };
    const e = optimise(st, reml);
    if (!e) return { ok: false, reason: 'no-convergence' };
    const gmax = Math.max(...e.g.map(Math.abs));
    // Boundary, judged on the covariance itself (not on theta, whose size depends on the units of y): a
    // visit variance below 1e-10 of the starting pooled variance, or a correlation matrix whose smallest
    // eigenvalue is below 1e-10 (a correlation at +-1, or a degenerate combination).
    // With groups, the smallest over the groups' matrices.
    const pooled = st.pooledVar || 1;
    let minEig = Infinity, minVar = Infinity;
    for (const Sg of e.Sigma) {
      const sd0 = Sg.map((r, i) => Math.sqrt(r[i]));
      let me = NaN; try { me = Math.min(...la.eigSym(Sg.map((r, i) => r.map((v, j) => v / (sd0[i] * sd0[j])))).values); } catch { me = NaN; }
      minEig = Number.isNaN(me) || Number.isNaN(minEig) ? NaN : Math.min(minEig, me);
      minVar = Math.min(minVar, ...Sg.map((r, i) => r[i] / pooled));
    }
    if (!(minVar > 1e-10) || !(minEig > 1e-10)) return { ok: false, reason: 'boundary', minCorrelationEigenvalue: minEig, minRelativeVariance: minVar };
    // Converged when the Newton decrement g' H^-1 g is small (free of the size of the data and of the units of y).
    // A fit that has not converged while heading for a singular covariance is reported as a boundary.
    const Hi = spdInv(e.H), decrement = Hi ? dot(e.g, Hi.inv.map(r => dot(r, e.g))) : NaN;
    if (!(decrement < 1e-6)) {
      if (!(minVar > 1e-6) || !(minEig > 1e-6)) return { ok: false, reason: 'boundary', minCorrelationEigenvalue: minEig, minRelativeVariance: minVar };
      return { ok: false, reason: 'no-convergence', decrement, minCorrelationEigenvalue: minEig };
    }
    const kr = krPieces(st, e, krKind === 'linear');
    kr.kind = krKind;
    const emp = vcovKind === 'model' ? null : empirical(st, e, vcovKind === 'empirical-bias-reduced') || { failed: 'empirical-failed' };
    const { dm, n, p, pFull, keep, cov, T } = st;
    const full = v => { const out = new Array(pFull).fill(NaN); keep.forEach((j, a) => { out[j] = v[a]; }); return out; };
    const fullM = Mx => { const out = mat(pFull, pFull).map(r => r.fill(NaN)); keep.forEach((j, a) => keep.forEach((k, b) => { out[j][k] = Mx[a][b]; })); return out; };
    const byGroup = e.Sigma.map((Sg, g) => { const sd = Sg.map((r, i) => Math.sqrt(r[i])); return { group: st.groups[g], covariance: Sg.map(r => r.slice()), sd, corr: Sg.map((r, i) => r.map((v, j) => v / (sd[i] * sd[j]))) }; });
    const one = st.groups[0] === null ? byGroup[0] : null;
    const out = {
      ok: true, method, structure: model.repeated.structure, n, p, subjects: st.subjects, visits: st.levels.slice(), patterns: st.patterns.length,
      names: dm.names.slice(), aliased: st.aliased.map(j => dm.names[j]),
      coefficients: full(e.beta), se: full(e.Phi.map((r, i) => Math.sqrt(r[i]))), vcov: fullM(e.Phi),
      kenwardRoger: reml ? krKind : null, kenwardRogerFailed: reml ? kr.failed : null, // when failed, no adjusted SE (tests fall back)
      seAdj: reml && !kr.failed ? full(kr.PhiA.map((r, i) => Math.sqrt(r[i]))) : null, vcovAdj: reml && !kr.failed ? fullM(kr.PhiA) : null,
      // vcov 'empirical' or 'empirical-bias-reduced': sandwich covariance; tests then use it with Bell-McCaffrey df
      vcovKind, empiricalFailed: emp ? emp.failed || null : null,
      seEmpirical: emp && !emp.failed ? full(emp.vcov.map((r, i) => Math.sqrt(r[i]))) : null, vcovEmpirical: emp && !emp.failed ? fullM(emp.vcov) : null,
      // covariance, sd, corr: the one matrix (null with groups); groups: one entry per group (group null without groups)
      covariance: one && one.covariance, sd: one && one.sd, corr: one && one.corr, groups: byGroup,
      theta: e.theta.slice(), thetaNames: cov.names.slice(), thetaVcov: kr.W.map(r => r.slice()),
      criterion: e.crit, logLik: -e.crit / 2, npar: p + cov.K, dfResidual: n - p,
      convergence: { gradient: gmax, decrement, iterations: e.iterations },
      size: sizeOf(st),
    };
    if (!reml) { out.aic = e.crit + 2 * out.npar; out.bic = e.crit + Math.log(st.subjects) * out.npar; }
    INTERNAL.set(out, { st, e, kr, reml, T, emp: emp && !emp.failed ? emp : null, vcovKind });
    out.tests = dm.names.map((name, j) => {
      if (!keep.includes(j) || !reml) return { name, ok: false, reason: reml ? 'aliased' : 'ml-fit' };
      const row = new Array(pFull).fill(0); row[j] = 1;
      const r = test(out, [row]);
      if (!r.ok) return { name, ...r };
      const se = r.method === 'kenward-roger' ? out.seAdj[j] : r.method === 'satterthwaite-empirical' ? out.seEmpirical[j] : out.se[j], half = dist.tInv(0.975, r.ddf) * se;
      return { name, ok: true, estimate: out.coefficients[j], se, t: Math.sign(out.coefficients[j]) * Math.sqrt(r.F), df: r.ddf, p: r.p, lower: out.coefficients[j] - half, upper: out.coefficients[j] + half, method: r.method, fallback: r.fallback };
    });
    return out;
  }
  const internal = f => INTERNAL.get(f) || bad('this is not a fit made by repeated.fit');

  // F test of L b = 0. df: 'kenward-roger' (default; Satterthwaite only where it fails, with the
  // reason) or 'satterthwaite' (asked for by name). Both use the observed Hessian already computed by
  // fit(), so Kenward-Roger costs no more than Satterthwaite here and there is no size limit.
  function test(f, rows, opts = {}) {
    const I = internal(f), { st } = I;
    if (!I.reml) return { ok: false, reason: 'ml-fit' };
    if (!Array.isArray(rows) || !rows.length || rows.some(r => !r || r.length !== st.pFull)) bad('each row needs one weight per coefficient');
    if (rows.some(r => st.aliased.some(j => r[j] !== 0))) return { ok: false, reason: 'contrast-not-estimable' };
    const L = rows.map(r => st.keep.map(j => r[j]));
    if (!spdInv(mul(mul(L, I.e.Phi), transpose(L)))) return { ok: false, reason: 'contrast-not-estimable' };
    if (I.vcovKind !== 'model') { // the sandwich covariance fixes the method: Bell-McCaffrey (mmrm's Satterthwaite for it)
      if (!I.emp) return { ok: false, reason: 'empirical-failed' };
      if (opts.df != null && opts.df !== 'satterthwaite') bad('with an empirical vcov, df can only be "satterthwaite"');
      const r = empTest(I, L); return r.ok ? { ...r, method: 'satterthwaite-empirical', fallback: null } : r;
    }
    const want = opts.df || 'kenward-roger';
    if (want !== 'kenward-roger' && want !== 'satterthwaite') bad('df must be "kenward-roger" or "satterthwaite"');
    if (want === 'satterthwaite') { const r = satTest(I, L); return r.ok ? { ...r, method: 'satterthwaite', fallback: null } : r; }
    const k = krTest(I, L);
    if (k.ok) return { ...k, method: 'kenward-roger', fallback: null };
    const r = satTest(I, L);
    if (r.ok) return { ...r, method: 'satterthwaite', fallback: { from: 'kenward-roger', reason: k.reason } };
    return { ok: false, reason: 'no-df', kenwardRoger: k.reason, satterthwaite: r.reason };
  }
  function anova(f, opts = {}) {
    const I = internal(f), { st } = I, dm = st.dm;
    return dm.terms.map(t => {
      const cols = t.columns.filter(j => st.keep.includes(j));
      if (!cols.length) return { term: t.label, ok: false, reason: 'aliased' };
      return { term: t.label, ...test(f, cols.map(j => { const r = new Array(st.pFull).fill(0); r[j] = 1; return r; }), opts) };
    });
  }
  // The criterion, its gradient and Hessian in theta at any theta, on the data of a fit (for checks).
  function criterionAt(f, theta) {
    const I = internal(f), e = evaluate(I.st, theta, I.reml, 2);
    return e ? { criterion: e.crit, gradient: e.g, hessian: e.H } : null;
  }
  // Size before fitting (the caller can warn before a long fit): work per Newton step and whether it is over
  // SIZE_WARN. fit() returns the same object as fit.size.
  function sizeOf(st) { const work = workOf(st); return { work, patterns: st.patterns.length, slow: work > SIZE_WARN }; }
  function size(model, data) { const st = build(model, data); return st.refused ? { ok: false, reason: st.refused } : { ok: true, ...sizeOf(st) }; }
  return { fit, test, anova, criterionAt, size, STRUCTURES };
}
