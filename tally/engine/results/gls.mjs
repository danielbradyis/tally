// Tally engine, results: two factors with a separate residual spread in each level of `by` (line x sex, treatment x sex).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room. Keys, numbers and reason codes only; no visible words.
//
//   twoWayVar(data, options)   generalised least squares, y ~ factor * by (+ block), Var(e_i) = sigma_g^2 with g the
//                              level of `by` of row i (R: nlme gls(weights = varIdent(form = ~1 | by)), REML)
//
// Written from the formulas (Harville 1977 for REML; Satterthwaite 1946; Searle 1971 for Type III), plain JavaScript on
// the linear model's design matrix; no code from R nlme or emmeans, whose numbers are used in the tests only.
//   theta_g = log sigma_g; -2 REML (no constant) = sum_i 2 theta_g(i) + log|X'WX| + r'Wr, W = diag(exp(-2 theta)),
//   beta = (X'WX)^-1 X'Wy. With A_g = X'W_g X, q_g = r'W_g r, b_g = X'W_g r, Phi = (X'WX)^-1:
//   gradient_g = 2 n_g - 2 tr(Phi A_g) - 2 q_g;
//   Hessian_gh = -4 tr(Phi A_g Phi A_h) + 4 delta_gh (tr(Phi A_g) + q_g) - 8 b_g' Phi b_h (exact; Newton from the
//   least-squares start). Var(theta) = 2 H^-1 (inverse observed information).
//   Satterthwaite df of c'beta: v = c'Phi c, dv/dtheta_h = 2 c'Phi A_h Phi c, df = v^2 / (grad' H^-1 grad), as emmeans
//   mode = 'satterthwaite' on gls (which uses nlme's finite-difference apVar; the tests use exact derivatives in R).
//   Type III tests (sum-to-zero coding): the Wald F of the consecutive contrasts of the term's marginal means (equal
//   weights, as emmeans joint_tests); denominator df the smallest Satterthwaite df over the orthonormalised rows (the
//   joint_tests rule; QUESTIONS.md, twowayvar). nlme's anova(type = 'marginal') denominator N - p is given beside it.
// Contrasts, families, Dunnett and Holm, result classes: as twoWay (models.mjs); each contrast has its own df, and the
// Dunnett P and simultaneous interval of each contrast use its own df (exact quadrature when the correlation is
// one-factor, else the seeded quasi-Monte Carlo of tally_mvt, with its error).
// Fallback (QUESTIONS.md, twowayvar; Moser and Stevens 1992, Zimmerman 2004: no variance pre-test): the main result is
// always this model; only when it cannot be fitted (a level of `by` with fewer than 2 residual df, no spread in a
// level, no convergence) the result is twoWay's, with `fallback`. The equal-variance twoWay is the sensitivity
// (`sameClass`); the likelihood-ratio test of equal spreads is information only (`spread.lr`, switchesTest false).
import { load as loadResults, pDisplay, resultClass, sortLevels } from './results.mjs';
import { loadDist, loadMvt } from '../lm/boost-dist.mjs';
import { designMatrix } from '../lm/lm.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const blank = v => v === null || v === undefined || v === '';
const keyOf = v => String(v);
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const matVec = (M, v) => M.map(r => dot(r, v));

// Symmetric positive definite inverse and log-determinant by Cholesky; null when not positive definite.
function spdInv(A) {
  const n = A.length, L = A.map(r => r.slice());
  let logdet = 0;
  for (let j = 0; j < n; j++) {
    let d = L[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 1e-12 * Math.max(1, Math.abs(A[j][j])))) return null;
    d = Math.sqrt(d); L[j][j] = d; logdet += 2 * Math.log(d);
    for (let i = j + 1; i < n; i++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / d; }
    for (let k = j + 1; k < n; k++) L[j][k] = 0;
  }
  const inv = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let c = 0; c < n; c++) { // solve L L' x = e_c
    const z = new Array(n).fill(0);
    for (let i = 0; i < n; i++) { let s = i === c ? 1 : 0; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * inv[k][c]; inv[i][c] = s / L[i][i]; }
  }
  return { inv, logdet };
}

/** The REML fit. X: rows, y: numbers, g: group index per row (0..G-1). Returns { ok, theta, beta, Phi, H, Hinv, A, m2, steps }. */
export function fitVarIdent(X, y, g, G, opts = {}) {
  const n = y.length, p = X[0].length, ng = new Array(G).fill(0);
  g.forEach(k => ng[k]++);
  function evaluate(theta, withH) {
    const w = g.map(k => Math.exp(-2 * theta[k]));
    const XtWX = Array.from({ length: p }, () => new Array(p).fill(0)), XtWy = new Array(p).fill(0);
    const Ag = Array.from({ length: G }, () => Array.from({ length: p }, () => new Array(p).fill(0)));
    for (let i = 0; i < n; i++) {
      const xi = X[i], wi = w[i], Ai = Ag[g[i]];
      for (let a = 0; a < p; a++) { const v = wi * xi[a]; XtWy[a] += v * y[i]; for (let b = 0; b <= a; b++) Ai[a][b] += v * xi[b]; }
    }
    for (const Ai of Ag) for (let a = 0; a < p; a++) for (let b = 0; b <= a; b++) Ai[b][a] = Ai[a][b];
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) XtWX[a][b] = sum(Ag.map(Ai => Ai[a][b]));
    const s = spdInv(XtWX);
    if (!s) return null;
    const Phi = s.inv, beta = matVec(Phi, XtWy), r = X.map((xi, i) => y[i] - dot(xi, beta));
    const q = new Array(G).fill(0), bg = Array.from({ length: G }, () => new Array(p).fill(0));
    for (let i = 0; i < n; i++) { const wr = w[i] * r[i]; q[g[i]] += wr * r[i]; for (let a = 0; a < p; a++) bg[g[i]][a] += wr * X[i][a]; }
    const m2 = sum(g.map(k => 2 * theta[k])) + s.logdet + sum(q);
    const PA = Ag.map(Ai => Phi.map(row => Ai[0].map((_, b) => { let t = 0; for (let k = 0; k < p; k++) t += row[k] * Ai[k][b]; return t; })));
    const trPA = PA.map(M => M.reduce((t, row, i) => t + row[i], 0));
    const grad = trPA.map((t, k) => 2 * ng[k] - 2 * t - 2 * q[k]);
    const out = { theta: theta.slice(), w, beta, Phi, r, Ag, m2, grad };
    if (withH) {
      const Pb = bg.map(b => matVec(Phi, b));
      out.H = Array.from({ length: G }, (_, a) => Array.from({ length: G }, (_, b) => {
        let tt = 0; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) tt += PA[a][i][j] * PA[b][j][i];
        return -4 * tt + (a === b ? 4 * (trPA[a] + q[a]) : 0) - 8 * dot(bg[a], Pb[b]);
      }));
    }
    return out;
  }
  // Start: log of the least-squares residual SD within each group.
  const ols = evaluate(new Array(G).fill(0), false);
  if (!ols) return { ok: false, reason: 'model_not_fitted' };
  let theta = Array.from({ length: G }, (_, k) => {
    const rr = ols.r.filter((_, i) => g[i] === k), ss = sum(rr.map(v => v * v));
    return 0.5 * Math.log(Math.max(ss, 1e-300) / Math.max(1, rr.length - p / G));
  });
  if (!theta.every(Number.isFinite)) return { ok: false, reason: 'no_spread' };
  let cur = evaluate(theta, true), steps = 0;
  for (; steps < (opts.maxSteps || 100); steps++) {
    if (!cur || !cur.H) return { ok: false, reason: 'model_not_fitted' };
    const s = spdInv(cur.H);
    let dir;
    if (s) dir = matVec(s.inv, cur.grad).map(v => -v); else dir = cur.grad.map(v => -v * 0.25); // gradient step if H not PD
    const dec = s ? -dot(cur.grad, dir) : Infinity;
    if (s && dec < 1e-20) break;
    let t = 1, next = null;
    for (let h = 0; h < 40; h++, t /= 2) {
      const cand = evaluate(theta.map((v, k) => v + t * dir[k]), true);
      if (cand && cand.m2 <= cur.m2 + 1e-12 * Math.abs(cur.m2)) { next = cand; break; }
    }
    if (!next) { if (s && dec < 1e-10) break; return { ok: false, reason: 'no_convergence' }; }
    theta = next.theta; cur = next;
    if (theta.some(v => v < -30 || v > 30)) return { ok: false, reason: 'no_spread' };
  }
  if (steps >= (opts.maxSteps || 100)) return { ok: false, reason: 'no_convergence' };
  const Hs = spdInv(cur.H);
  if (!Hs) return { ok: false, reason: 'information_not_positive_definite' };
  return { ok: true, ...cur, Hinv: Hs.inv, steps, n, p, G, ng };
}

export function createGls({ dist, mvt, twoWay, holm }) {
  const tInv = dist.tInv, tP = dist.tTwoSided, fSf = dist.fSf, chi2Sf = dist.chi2Sf;
  // c'Phi c and its Satterthwaite df.
  function satt(fit, c) {
    const Pc = matVec(fit.Phi, c), v = dot(c, Pc);
    const gr = fit.Ag.map(Ah => 2 * dot(Pc, matVec(Ah, Pc)));
    const den = dot(gr, matVec(fit.Hinv, gr));
    return { v, df: den > 0 ? v * v / den : Infinity };
  }
  const cov = (fit, a, b) => dot(a, matVec(fit.Phi, b));

  // Type III by the consecutive contrasts of the term's marginal means, orthonormalised (Gram-Schmidt in order).
  function jointTest(fit, rows) {
    const Q = [];
    for (const r of rows) {
      const u = r.slice();
      for (const qv of Q) { const d = dot(u, qv); for (let i = 0; i < u.length; i++) u[i] -= d * qv[i]; }
      const nrm = Math.sqrt(dot(u, u));
      if (nrm > 1e-9 * Math.max(1, Math.sqrt(dot(r, r)))) Q.push(u.map(v => v / nrm));
    }
    const q = Q.length, est = Q.map(qv => dot(qv, fit.beta));
    const M = Q.map(a => Q.map(b => cov(fit, a, b))), s = spdInv(M);
    if (!q || !s) return null;
    const F = dot(est, matVec(s.inv, est)) / q, ddf = Math.min(...Q.map(qv => satt(fit, qv).df));
    return { df: q, F, ddf, p: fSf(F, q, ddf) };
  }

  /** data: columns { [response], [factor], [by], [block]? }, one row per unit. options as twoWay (models.mjs):
   *  { response, factor, by, block, log, sesoi, control | line + controls + rule ('each' | 'any'), eachLevel }.
   *  The residual spread is estimated separately in each level of `by`. */
  function twoWayVar(data, o) {
    o = o && typeof o === 'object' ? o : {};
    const A = 'two_way_var', { response, factor, by, block } = o;
    if (!data || typeof data !== 'object' || ![response, factor, by].every(k => typeof k === 'string' && Array.isArray(data[k]))) return refuse(A, 'bad_columns');
    if (block != null && !Array.isArray(data[block])) return refuse(A, 'bad_columns');
    if (new Set([response, factor, by, block].filter(v => v != null)).size !== (block == null ? 3 : 4)) return refuse(A, 'bad_columns');
    const n = data[response].length, facCols = [data[factor], data[by], ...(block != null ? [data[block]] : [])];
    if (!facCols.every(c => c.length === n)) return refuse(A, 'columns_differ_in_length');
    if (facCols.some(c => c.some(blank))) return refuse(A, 'missing_values');
    if (!data[response].every(isNum)) return refuse(A, 'values_not_numbers');
    const log = !!o.log;
    if (log && data[response].some(v => v <= 0)) return refuse(A, 'log_needs_positive_values');
    if (o.sesoi != null && !(isNum(o.sesoi) && (log ? o.sesoi > 1 : o.sesoi > 0))) return refuse(A, 'bad_sesoi');
    const y = log ? data[response].map(Math.log) : data[response].slice();
    const fa = data[factor].map(keyOf), fb = data[by].map(keyOf), fc = block != null ? data[block].map(keyOf) : null;
    const lvA = sortLevels([...new Set(fa)]), lvB = sortLevels([...new Set(fb)]), lvC = fc ? sortLevels([...new Set(fc)]) : null;
    if (lvA.length < 2 || lvB.length < 2) return refuse(A, 'a_factor_has_one_level');
    if (lvC && lvC.length < 2) return refuse(A, 'a_factor_has_one_level');
    const cells = [];
    for (const b of lvB) for (const a of lvA) {
      const idx = y.map((_, i) => i).filter(i => fa[i] === a && fb[i] === b), raw = idx.map(i => data[response][i]), v = idx.map(i => y[i]);
      cells.push({ levels: { [factor]: a, [by]: b }, n: idx.length, mean: idx.length ? mean(raw) : NaN, sd: idx.length > 1 ? Math.sqrt(variance(raw)) : NaN,
        ...(log && idx.length ? { geometricMean: Math.exp(mean(v)) } : {}) });
    }
    if (cells.some(c => c.n === 0)) return refuse(A, 'empty_cell', { cells });
    let line = null, controls, rule;
    if (o.line != null || o.controls != null) {
      line = keyOf(o.line); controls = Array.isArray(o.controls) ? o.controls.map(keyOf) : [];
      if (!lvA.includes(line) || !controls.length || controls.some(c => !lvA.includes(c) || c === line) || new Set(controls).size !== controls.length) return refuse(A, 'bad_line_or_controls');
      rule = o.rule === 'any' ? 'any' : o.rule === 'each' ? 'each' : null;
      if (!rule) return refuse(A, 'bad_rule');
    } else {
      const ctl = o.control != null ? keyOf(o.control) : lvA[0];
      if (!lvA.includes(ctl)) return refuse(A, 'bad_control');
      controls = [ctl]; rule = 'each_against_control';
    }
    // Equal-variance two-way: the sensitivity, and the result when this model cannot be fitted.
    const equal = twoWay(data, o);
    const fallback = reason => (equal && equal.ok ? { ...equal, fallback: { from: A, to: 'two_way', reason } } : refuse(A, reason, { cells }));
    const gi = fb.map(b => lvB.indexOf(b)), ng = lvB.map((_, k) => gi.filter(v => v === k).length);
    // Residual df within a level of `by` (its units less its cells): fewer than 2 gives a spread too unstable to use.
    if (ng.some(m => m - lvA.length < 2)) return fallback('too_few_units_in_a_level');
    const factors = { [factor]: lvA, [by]: lvB, ...(lvC ? { [block]: lvC } : {}) };
    const inter = factor + ':' + by, terms = [factor, by, ...(lvC ? [block] : []), inter];
    const model = { response: 'y', terms, factors, contrasts: 'sum' };
    let dm;
    try { dm = designMatrix(model, { y, [factor]: fa, [by]: fb, ...(lvC ? { [block]: fc } : {}) }); } catch (e) { return refuse(A, 'model_not_fitted'); }
    const X = dm.X.map(r => Array.from(r));
    if (n - X[0].length < 1) return refuse(A, 'no_residual_df', { cells });
    // Fitted on y / k, k the pooled SD within cells, so no tolerance depends on the units or on the size of the effects;
    // estimates, SEs and SDs are scaled back by k (F, df, P and the LR statistic do not change with k).
    const cm = {};
    y.forEach((v, i) => { const key = fa[i] + '\u0001' + fb[i]; (cm[key] = cm[key] || []).push(v); });
    const ssOf = v => { const m = mean(v); return sum(v.map(u => (u - m) * (u - m))); };
    const ssw = lvB.map(b => sum(Object.entries(cm).filter(([key]) => key.endsWith('\u0001' + b)).map(([, v]) => ssOf(v))));
    const sq = lvB.map(b => sum(y.filter((_, i) => fb[i] === b).map(v => v * v)));
    const k = Math.sqrt(sum(ssw) / (n - cells.length));
    // A level of `by` with no spread within its cells (to rounding, against the pooled SD and against the values' size).
    if (!(k > 0) || !Number.isFinite(k) || ssw.some((v, g) => !(v > 1e-20 * ng[g] * k * k) || !(v > 1e-26 * sq[g]))) return fallback('no_spread');
    const ys = y.map(v => v / k);
    const fit = fitVarIdent(X, ys, gi, lvB.length);
    if (!fit.ok) return fallback(fit.reason);
    // Marginal-mean rows: design rows of each (factor, by) cell, averaged over the block levels with equal weights.
    const grid = { y: [], [factor]: [], [by]: [], ...(lvC ? { [block]: [] } : {}) };
    for (const b of lvB) for (const a of lvA) for (const c of (lvC || [null])) { grid.y.push(0); grid[factor].push(a); grid[by].push(b); if (lvC) grid[block].push(c); }
    const G = designMatrix(model, grid).X.map(r => Array.from(r)), nc = lvC ? lvC.length : 1, p = X[0].length;
    const avg = rs => { const out = new Array(p).fill(0); for (const r of rs) for (let j = 0; j < p; j++) out[j] += r[j] / rs.length; return out; };
    const cellRow = {}; let gk = 0;
    for (const b of lvB) for (const a of lvA) { cellRow[a + '\u0001' + b] = avg(G.slice(gk, gk + nc)); gk += nc; }
    const rowA = a => avg(lvB.map(b => cellRow[a + '\u0001' + b])), rowB = b => avg(lvA.map(a => cellRow[a + '\u0001' + b]));
    const consec = rs => rs.slice(1).map((r, i) => r.map((v, j) => v - rs[i][j]));
    const testRows = { [factor]: consec(lvA.map(rowA)), [by]: consec(lvB.map(rowB)) };
    if (lvC) { // block: its consecutive contrasts in the design columns of the block (equal averaging over the rest)
      const blockRows = [];
      for (let c = 0; c < lvC.length; c++) blockRows.push(avg(G.filter((_, i) => i % nc === c)));
      testRows[block] = consec(blockRows);
    }
    { // interaction: consecutive x consecutive, the first factor's contrast varying fastest (emmeans' order)
      const cA = lvA.slice(1).map((_, i) => lvA.map((_, j) => (j === i + 1 ? 1 : j === i ? -1 : 0)));
      const cB = lvB.slice(1).map((_, i) => lvB.map((_, j) => (j === i + 1 ? 1 : j === i ? -1 : 0)));
      testRows[inter] = [];
      for (const vb of cB) for (const va of cA) {
        const r = new Array(p).fill(0);
        lvB.forEach((b, jb) => lvA.forEach((a, ja) => { const w = va[ja] * vb[jb]; if (w) cellRow[a + '\u0001' + b].forEach((v, j) => { r[j] += w * v; }); }));
        testRows[inter].push(r);
      }
    }
    const resDf = n - p, t3 = [];
    for (const term of terms) {
      const jt = jointTest(fit, testRows[term]);
      if (!jt) return fallback('model_not_fitted');
      t3.push({ term, df: jt.df, F: jt.F, ddf: jt.ddf, p: jt.p, shown: pDisplay(jt.p).shown, ddfResidual: resDf, pResidual: fSf(jt.F, jt.df, resDf) });
    }
    const ir = t3.find(r => r.term === inter), present = ir.p < ALPHA, simple = !!o.eachLevel || present;
    const kind = log ? 'ratio' : 'difference', tf = v => (log ? Math.exp(v) : v), nul = log ? 1 : 0;
    const targets = line != null ? [line] : lvA.filter(a => a !== controls[0]);
    const famLevels = simple ? lvB : [null], rows = [];
    for (const b of famLevels) {
      const emmRow = a => (b == null ? rowA(a) : cellRow[a + '\u0001' + b]);
      const fam = [];
      for (const t of targets) for (const c of controls) {
        const cv = emmRow(t).map((v, j) => v - emmRow(c)[j]), est = k * dot(cv, fit.beta), s = satt(fit, cv), se = k * Math.sqrt(s.v);
        const tt = est / se, half = tInv(0.975, s.df) * se;
        fam.push({ cv, of: [t, c], ...(b != null ? { at: { [by]: b } } : {}), estimate: tf(est), diff: est, ci: [tf(est - half), tf(est + half)], se, t: tt, df: s.df, ...pDisplay(tP(tt, s.df)) });
      }
      // Dunnett within the family, each contrast with its own df.
      const corr = fam.map(x => fam.map(z => (x === z ? 1 : k * k * cov(fit, x.cv, z.cv) / (x.se * z.se))));
      const lam = fam.length > 1 ? mvt.one_factor(corr) : [0];
      fam.forEach((r, i) => {
        let pAdj, crit, err = 0, how;
        if (lam) { pAdj = mvt.dunnett_adjust(fam.map(x => x.t), lam, r.df, 'two-sided')[i]; crit = mvt.dunnett_quantile(LEVEL, lam, r.df, 2); how = 'quadrature'; }
        else { const m = mvt.maxt_cdf(Math.abs(r.t), corr, r.df, 2); pAdj = Math.min(1, Math.max(0, 1 - m.value)); err = m.error; crit = mvt.maxt_quantile(LEVEL, corr, r.df, 2).value; how = 'qmc'; }
        Object.assign(r, { simultaneousCi: [tf(r.diff - crit * r.se), tf(r.diff + crit * r.se)], simultaneous: 'dunnett', critical: crit, pDunnett: pAdj, pDunnettError: err, dunnettMethod: how });
        delete r.cv;
      });
      // The R references check Dunnett only where the family shares one whole-number df; elsewhere (each contrast's own
      // fractional df inside one multivariate t) the convention is ours: labelled.
      if (!fam.every(r => Math.abs(r.df - fam[0].df) < 1e-9 && Math.abs(r.df - Math.round(r.df)) < 1e-9)) fam.forEach(r => { r.unvalidated = ['pDunnett', 'simultaneousCi']; });
      rows.push(...fam);
    }
    let lines = null;
    const iut = g => { const pm = Math.max(...g.map(r => r.p)), signs = new Set(g.map(r => Math.sign(r.diff))); return { p: pm, ...pDisplay(pm), sameDirection: signs.size === 1 && !signs.has(0), direction: signs.size === 1 ? [...signs][0] : 0 }; };
    if (rule === 'each') {
      const groups = simple ? lvB.map(b => rows.filter(r => r.at[by] === b)) : [rows];
      lines = groups.map(g => ({ line, controls: controls.slice(), ...(simple ? { at: g[0].at } : {}), rule: 'intersection_union', ...iut(g) }));
      const adj = holm(lines.map(l => l.p), lines.length);
      lines.forEach((l, i) => { l.pHolm = adj[i]; l.pHolmShown = pDisplay(adj[i]).shown; l.called = adj[i] < ALPHA && l.sameDirection; l.unvalidated = ['called']; });
      rows.forEach(r => { r.resultClass = resultClass(r.ci, kind, o.sesoi); });
    } else {
      const adj = holm(rows.map(r => r.p), rows.length);
      rows.forEach((r, i) => { r.pHolm = adj[i]; r.pHolmShown = pDisplay(adj[i]).shown; r.resultClass = resultClass(r.ci, kind, o.sesoi, adj[i] < ALPHA);
        r.rangeNotAdjustedNote = (r.ci[0] > nul || r.ci[1] < nul) && !(adj[i] < ALPHA); });
    }
    rows.forEach(r => delete r.diff);
    // Spread: SD per level of `by` (on the analysis scale), and the REML likelihood-ratio test of equal spreads.
    const sd = Object.fromEntries(lvB.map((b, g) => [b, k * Math.exp(fit.theta[g])]));
    const XtX = X[0].map((_, a) => X[0].map((_, b) => sum(X.map(r => r[a] * r[b])))), xs = spdInv(XtX);
    const ols = X.map((r, i) => ys[i] - dot(r, matVec(xs.inv, X[0].map((_, a) => sum(X.map((rr, j) => rr[a] * ys[j])))))), rss = sum(ols.map(v => v * v));
    const m20 = resDf * Math.log(rss / resDf) + xs.logdet + resDf, lr = Math.max(0, m20 - fit.m2), lrDf = lvB.length - 1;
    const std = fit.r.map((v, i) => v * Math.sqrt(fit.w[i]));
    const sw = globalThis.Stats && globalThis.Stats.shapiroWilk ? globalThis.Stats.shapiroWilk(std) : { ok: false };
    const sizes = cells.map(c => c.n), unequal = new Set(sizes).size > 1;
    const out = { ok: true, analysis: A, scale: log ? 'log' : 'raw', factors: { factor, by, block: block ?? null }, levels: { [factor]: lvA, [by]: lvB }, cells,
      model: { method: 'gls_reml', variance: 'by_level_of_by', spreadBy: by, steps: fit.steps, minus2RemlNoConstant: fit.m2 + 2 * (n - p) * Math.log(k) },
      spread: { by, sd, scale: log ? 'log' : 'raw', ratio: Math.max(...Object.values(sd)) / Math.min(...Object.values(sd)),
        lr: { statistic: lr, df: lrDf, p: chi2Sf(lr, lrDf), switchesTest: false } },
      test: { type: 3, coding: 'sum_to_zero', ddf: 'satterthwaite_min_joint', rows: t3, residualDf: resDf, alpha: ALPHA },
      interaction: { term: inter, F: ir.F, df: [ir.df, ir.ddf], ...pDisplay(ir.p), present, dfResidual: resDf, pResidual: ir.pResidual },
      effect: { kind, level: LEVEL, df: 'satterthwaite', report: simple ? 'simple_effects' : 'main_effect', reason: o.eachLevel ? 'asked_each_level' : present ? 'interaction_present' : 'no_interaction',
        family: { adjustment: 'holm', size: lines ? lines.length : rows.length, rule, ...(line != null ? { line, controls } : { control: controls[0] }) }, contrasts: rows, ...(lines ? { lines } : {}) },
      checks: [sw.ok ? { id: 'residual_shape', method: 'shapiro_wilk', ruleNote: 'not_yet_validated', on: 'standardised_residuals', statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: std.length, switchesTest: false }
        : { id: 'residual_shape', method: 'shapiro_wilk', ruleNote: 'not_yet_validated', on: 'standardised_residuals', outcome: 'not_computable', reason: sw.status || 'not_computable', n: std.length, switchesTest: false },
        { id: 'units_per_cell', statistic: 'smallest_n', value: Math.min(...sizes), outcome: unequal ? 'unequal_cells' : 'equal_cells', switchesTest: false },
        { id: 'spread_by_level', statistic: 'lr_chi2', value: lr, df: lrDf, p: chi2Sf(lr, lrDf), threshold: ALPHA, outcome: chi2Sf(lr, lrDf) < ALPHA ? 'spreads_differ' : 'no_evidence_spreads_differ', switchesTest: false }],
      counts: { total: n, byCell: sizes }, fallback: null };
    // Sensitivity: the same comparisons with one spread for all (twoWay), compared on the interaction verdict and
    // each contrast's broad class (or each line's call).
    if (equal && equal.ok) {
      const verdict = res => [res.interaction.present, ...(res.effect.lines ? res.effect.lines.map(l => l.called)
        : res.effect.contrasts.map(r => broad(resultClass(r.ci, kind, null, r.pHolm < ALPHA)) + (r.at ? r.at[by] : '')))].join();
      out.sensitivity = { id: 'equal_spread', basis: 'twowayvar_fallback_decision', result: { interaction: equal.interaction, effect: equal.effect, test: equal.test },
        sameClass: verdict(equal) === verdict(out) };
    } else out.sensitivity = { id: 'equal_spread', basis: 'twowayvar_fallback_decision', result: null, reason: equal ? equal.reason : 'not_computed' };
    return out;
  }
  return { twoWayVar, ANALYSES: ['two_way_var'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const base = await loadResults(options);
    const [dist, mvt] = await Promise.all([loadDist(options.distBytes), loadMvt(options.distBytes)]);
    return createGls({ dist, mvt, twoWay: base.twoWay, holm: base.holm });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
