// Tally linear mixed model (TA-E-6; catalogue step 9, rows 7.5 to 7.7, 7.9, 7.10). Plain JavaScript on
// the linear algebra module (Cholesky, pivoted QR, symmetric eigen), the linear model's design
// matrix and the distributions adapter. Written from the formulas in Harville (1977, JASA 72:320),
// Bates et al. (2015, J Stat Softw 67(1), the profiled criterion as mathematics), Kenward and
// Roger (1997, Biometrics 53:983), Satterthwaite (1946) and Fai and Cornelius (1996). No code from
// R lme4, lmerTest or pbkrtest (GPL): their numbers are used in the tests only.
//
//   const mixed = createMixed({ la, dist });       // la = await loadLinalg(...), dist = await loadDist()
//   const fit = mixed.fit(model, data);            // { ok: true, ... } or { ok: false, reason }
//   mixed.test(fit, rows, { df })                  // F test of rows of weights on the coefficients
//   mixed.anova(fit, { df })                       // one test per fixed term (marginal, in the coding used)
//   mixed.profile(fit, { level })                  // profile-likelihood limits of the variances
//   mixed.ranef(fit)                               // BLUPs (conditional modes) with their SDs
//   mixed.compare(small, big)                      // likelihood-ratio test of two ML fits
//   mixed.containmentDf(fit, termIndex)            // levels minus fixed columns constant within levels
//   mixed.identify(model, data)                    // the check fit() refuses on: 'random-term-not-identified'
//
// model: { response, terms, intercept, contrasts, factors } as the linear model, plus
//   random: [{ group: 'subject' | ['block', 'forage'],   // several names: one level per combination
//              intercept: true, slopes: ['time'],        // random effects of the term
//              covariance: 'unstructured' | 'diagonal' }] // diagonal: no correlations between them
//   method: 'REML' (default) or 'ML' (for comparing models only: tests of fixed effects need REML)
//   algebra: 'auto' (default), 'block', 'supernodal' or 'dense': with one grouping factor (every random term
//     on the same levels) the work is block-diagonal, one small factor per level (cost linear in the levels);
//     crossed or nested terms use a sparse (supernodal) Cholesky factor of the q-by-q matrix (sparse.mjs) when
//     'auto' estimates it faster or q is over DENSE_MAX, else the dense factor. All give the same numbers
//     (tested to 1e-10); fit.size.algebra. No path: { ok: false, reason: 'too-many-random-columns', detail }.
//
// The model is y = X b + Z u + e, Var(u) = D (one block Sigma_k per level of term k), Var(e) =
// sigma^2 I, so V = sigma^2 I + Z D Z'. Sigma_k = G_k G_k' with G_k lower triangular. All work is
// done on cross-products of [Z X y] and one q-by-q factor (q = columns of Z), or one factor per level
// with one grouping; no n-by-n matrix.
//
// Fit: the criterion (-2 log restricted likelihood, or -2 log likelihood for ML) is profiled over
// sigma and minimised over the relative factor theta = G / sigma by a bounded quasi-Newton method
// (BFGS, exact gradient, diagonal entries >= 0) from three starts; the best is polished by Newton
// steps with the exact Hessian in (G, sigma). A variance candidate at zero is always tried.
// Kenward-Roger uses the expected information in the variances and covariances (linear in V, so
// the second-derivative term of the paper is zero), kept at a zero estimate; Satterthwaite uses the
// observed Hessian in (G, sigma). The fallback rule of TA-E-6 is in test().
//
// Units and zero point of the response (job mixed-offset, 25 Nov 2026): the cross-products of a response far
// from zero (a date stored as a serial number) or in a very large or small unit lose digits or overflow, and
// did so silently (y + 1e7: a variance of 24.48 for 19.39). build() therefore fits y* = (y - c) / s: s a power
// of two near the SD of y (the division is exact), c the mean of y when the constant is among the fixed columns
// (X w = 1 for some w: an intercept, or a mean per group), else 0. That is the same model in other units, an
// exact reparametrisation: beta = s beta* + c w, every variance and covariance times s^2, BLUPs and SDs times s,
// the criterion plus 2 (n - p) log s (REML) or 2 n log s (ML); tests of fixed effects use beta* + (c / s) w, so
// that they test the caller's coefficients. Everything returned is in the caller's units. A returned number
// that a double cannot hold (a variance of 1e400, or of 1e-400) is refused: { ok: false, reason:
// 'result-outside-number-range', detail: { what, scale } }, never shown as Infinity or 0.
import { designMatrix } from '../lm/lm.mjs';
import * as sparse from './sparse.mjs';

const bad = m => { throw new TypeError('mixed: ' + m); };
const LOG2PI = Math.log(2 * Math.PI);
const MIN_NORMAL = 2.2250738585072014e-308; // below this a double loses digits (subnormal)
const mat = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const eye = n => mat(n, n).map((r, i) => { r[i] = 1; return r; });
const INTERNAL = new WeakMap();

export const SINGULAR_TOL = 1e-4; // a diagonal of theta below this is reported as a singular fit
// Block path: work per evaluation about levels x Q x (Q + p + 1)^2; over 2e5 is roughly a fit over 2.5 s here
// (2,000 levels: 1.8 s intercepts, 2.4 s with a slope; 5,000: 2.2 s and 4.2 s; NOTES.md).
const SLOW_BLOCK = st => st.blk.nl * st.blk.Q * (st.blk.Q + st.p + 1) ** 2 > 2e5;
// Dense path: one q-by-q Cholesky factor through linalg, which caps a matrix at 2^21 entries (1,448 squared).
export const DENSE_MAX = 1448;
// Supernodal path: the factor and its selected inverse are each held in full; refused above 2^24 entries (128 MB each).
export const SPARSE_MAX = 2 ** 24;
// A variance parameter is not identified when its share of the REML information Gram (see identification()) is below this.
export const IDENT_TOL = 1e-10;
// 'auto' takes the supernodal path over the dense one from SPARSE_MIN_Q random columns when its estimated work per
// evaluation is under a third of the dense q^3 (conservative: it was faster in every case measured, NOTES.md).
export const SPARSE_MIN_Q = 200;
const SPARSE_WORK = st => { const { sym, aPtr } = st.sp, q = sym.q; return 100 * sym.flops + 10 * q * (2 * sym.nnz + aPtr[q] + 20 * q); };
// Estimated multiply-adds of a fit: about 100 evaluations with the factor and its selected inverse, and 10 with every
// column of Z'V^-1 Z (one solve and O(q) work per random column). Measured 5 to 8 ns per unit here: 4e8 is about 2.5 s.
const SLOW_SPARSE = st => SPARSE_WORK(st) > 4e8;
const SPARSE_FASTER = (sym, q) => q >= SPARSE_MIN_Q && 3 * sym.flops < q ** 3;

export function createMixed({ la, dist } = {}) {
  if (!la || !dist) bad('createMixed needs { la, dist }');

  const fwd = (L, b) => { const n = L.length, z = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; const Li = L[i]; for (let j = 0; j < i; j++) s -= Li[j] * z[j]; z[i] = s / Li[i]; } return z; };
  const back = (L, b) => { const n = L.length, z = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= L[j][i] * z[j]; z[i] = s / L[i][i]; } return z; };
  function chol(A) {
    for (const r of A) for (const v of r) if (!Number.isFinite(v)) return null;
    const S = A.map((r, i) => r.map((v, j) => (v + A[j][i]) / 2));
    let ch; try { ch = la.cholesky(S); } catch { return null; }
    if (!ch.ok) return null;
    for (let i = 0; i < S.length; i++) if (!(ch.L[i][i] > 0)) return null;
    return ch.L;
  }
  // Inverse and log-determinant of a symmetric positive definite matrix, or null.
  function spdInv(A) {
    const n = A.length, L = chol(A);
    if (!L) return null;
    let logdet = 0; const inv = mat(n, n);
    for (let i = 0; i < n; i++) logdet += 2 * Math.log(L[i][i]);
    for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; const x = back(L, fwd(L, e)); for (let i = 0; i < n; i++) inv[i][j] = x[i]; }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) inv[i][j] = inv[j][i] = (inv[i][j] + inv[j][i]) / 2;
    return { inv, logdet };
  }
  function invSmall(A) { // Gauss-Jordan with partial pivoting; null when singular
    const n = A.length, M = A.map((r, i) => [...r, ...eye(n)[i]]);
    for (let c = 0; c < n; c++) {
      let pv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pv][c])) pv = r;
      if (!(Math.abs(M[pv][c]) > 1e-300) || !Number.isFinite(M[pv][c])) return null;
      [M[c], M[pv]] = [M[pv], M[c]];
      const d = M[c][c]; for (let k = c; k < 2 * n; k++) M[c][k] /= d;
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c]; if (f !== 0) for (let k = c; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map(r => r.slice(n));
  }
  const mul = (A, B) => A.map(r => B[0].map((_, j) => { let s = 0; for (let k = 0; k < B.length; k++) s += r[k] * B[k][j]; return s; }));
  const tr = A => { let s = 0; for (let i = 0; i < A.length; i++) s += A[i][i]; return s; };
  const trProd = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) for (let j = 0; j < A.length; j++) s += A[i][j] * B[j][i]; return s; };

  // ---- the model as cross-products ----
  function build(model, data, first, standardise) {
    if (!model || !data) bad('a model and data are needed');
    if (model.weights != null) bad('weights are not supported');
    if (!Array.isArray(model.random) || model.random.length === 0) bad('the model needs at least one random term');
    const dm = designMatrix(model, data), n = dm.n, pFull = dm.p;
    // The response over a power of two near its largest value (exact), so that no sum below can overflow.
    let ytop = 0; for (const v of dm.y) ytop = Math.max(ytop, Math.abs(v));
    const ky = ytop > 0 && Number.isFinite(ytop) ? 2 ** Math.max(-1074, Math.min(1023, Math.round(Math.log2(ytop)))) : 1, yk = dm.y.map(v => v / ky);
    const normsOf = X => dm.names.map((_, j) => Math.sqrt(X.reduce((s, r) => s + r[j] * r[j], 0)) || 1);
    const aliasOf = (X, nr, tol) => la.lstsq(X.map(r => r.map((v, j) => v / nr[j])), yk, { tol }).aliased;
    // Covariates far from zero (fix round of mixed-offset, review rows 7 and 8): a product column such as f:x is all but
    // collinear with f when x sits at 45,000 or 1e7, and centring the finished columns does not undo that; at 1e8 the
    // alias check dropped x itself. So every numeric variable of the fixed terms is centred BEFORE the products are
    // formed (designMatrix on the centred data): Xc. Where the terms below each product are in the model (f and x beside
    // f:x, an intercept beside x) Xc spans the same columns, X = Xc B with B = I + entries on lower-order columns only
    // (so det B = 1 and the REML criterion is unchanged), and the model is the same: beta = B^-1 beta_c. The alias check
    // and everything after it work on Xc; fx = { Binv }. Where X is not in the span of Xc (no intercept, or f:x without
    // f) centring would change the model: the caller's columns are kept, and refused by name if nearly collinear.
    let fx = null, norms = null, aliased = null, centringFailed = false;
    const numeric = [...new Set(dm.terms.flatMap(t => t.vars))].filter(v => !Object.prototype.hasOwnProperty.call(dm.factors, v));
    const means = numeric.map(v => { let m = 0; for (const x of data[v]) m += x / n; return m; });
    if (means.some(m => m !== 0 && Number.isFinite(m))) {
      const dataC = { ...data }; numeric.forEach((v, k) => { if (Number.isFinite(means[k])) dataC[v] = Array.from(data[v], x => x - means[k]); });
      const Xc = designMatrix(model, dataC).X, nc = normsOf(Xc), ac = aliasOf(Xc, nc, 1e-7), kc = dm.names.map((_, j) => j).filter(j => !ac.includes(j));
      const varsOf = j => (dm.assign[j] < 0 ? [] : dm.terms[dm.assign[j]].vars), degree = j => varsOf(j).filter(v => numeric.includes(v)).length;
      const below = (k, j) => { if (!(degree(k) < degree(j))) return false; const left = varsOf(j).slice(); for (const v of varsOf(k)) { const i = left.indexOf(v); if (i < 0) return false; left.splice(i, 1); } return true; };
      const B = eye(kc.length); let ok = true;
      for (let jj = 0; jj < kc.length && ok; jj++) {
        const j = kc[jj], r = dm.X.map((row, i) => row[j] - Xc[i][j]); let top = 0; for (const v of r) top = Math.max(top, Math.abs(v));
        if (top === 0) continue;
        const cand = kc.map((k, kk) => kk).filter(kk => below(kc[kk], j));
        if (!cand.length || !Number.isFinite(top)) { ok = false; break; }
        const ls = la.lstsq(Xc.map(row => cand.map(kk => row[kc[kk]] / nc[kc[kk]])), r.map(v => v / top), { tol: 1e-7 });
        if (ls.aliased.length || !(ls.rss <= 1e-16 * n)) { ok = false; break; }
        cand.forEach((kk, a) => { B[kk][jj] += ls.coefficients[a] * top / nc[kc[kk]]; });
      }
      const Binv = ok ? invSmall(B) : null;
      if (Binv) { fx = { Binv }; dm.X = Xc; norms = nc; aliased = ac; } else centringFailed = true;
    }
    if (!fx) {
      norms = normsOf(dm.X); aliased = aliasOf(dm.X, norms, 1e-7);
      // not centred though a covariate is away from zero: a column the check drops must repeat the others exactly
      if (centringFailed && aliased.length) { const strict = aliasOf(dm.X, norms, 1e-13); if (strict.length < aliased.length) return { refused: 'fixed-columns-nearly-collinear', detail: { columns: aliased.filter(j => !strict.includes(j)).map(j => dm.names[j]) } }; }
    }
    const keep = dm.names.map((_, j) => j).filter(j => !aliased.includes(j));
    const terms = [];
    model.random.forEach((r, source) => {
      const gn = Array.isArray(r.group) ? r.group : [r.group];
      if (!gn.length || gn.some(g => typeof g !== 'string')) bad('a random term needs a grouping column');
      for (const g of gn) {
        const col = data[g];
        if (!col || col.length !== n) bad('the grouping column "' + g + '" is missing or has the wrong length');
        for (let i = 0; i < n; i++) { const v = col[i]; if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) bad('the grouping column "' + g + '" has a missing value (row ' + (i + 1) + ')'); }
      }
      const where = new Map(), levels = [], index = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        // looked up by a key no label can imitate ('a:b' with 'c' and 'a' with 'b:c' are two levels); shown joined by ':'
        const parts = gn.map(g => String(data[g][i])), key = parts.join(':'), id = JSON.stringify(parts);
        let li = where.get(id);
        if (li === undefined) { li = levels.length; where.set(id, li); levels.push(key); }
        index[i] = li;
      }
      const eff = [];
      if (r.intercept !== false) eff.push({ name: '(Intercept)', x: null });
      for (const s of r.slopes || []) {
        const col = data[s];
        if (!col || col.length !== n) bad('the slope column "' + s + '" is missing or has the wrong length');
        for (let i = 0; i < n; i++) if (typeof col[i] !== 'number' || !Number.isFinite(col[i])) bad('"' + s + '" must be finite numbers (row ' + (i + 1) + ')');
        eff.push({ name: s, x: col });
      }
      if (!eff.length) bad('a random term needs an intercept or a slope');
      const add = effects => terms.push({ label: gn.join(':'), group: gn, levels, index, effects, q: effects.length, source });
      if (r.covariance === 'diagonal') eff.forEach(e => add([e]));
      else if (r.covariance == null || r.covariance === 'unstructured') add(eff);
      else bad('covariance must be "unstructured" or "diagonal"');
    });
    const seen = new Set(); // the same grouping and effect twice cannot be told apart
    for (const t of terms) { const key = t.group.slice().sort().join(':') + '|' + t.effects.map(e => e.name).join(','); if (seen.has(key)) return { refused: 'duplicate-random-term', term: t.label }; seen.add(key); }
    if (first) { const t = terms[first.term]; t.effects.unshift(t.effects.splice(first.effect, 1)[0]); }
    // standardise (fit only): each slope column of a random term becomes (x - c) / d, so the optimiser works on
    // well-conditioned columns (mixed-8: a slope on x + 1000 stopped at a worse optimum and KR lost digits).
    // With the term's own intercept beside it, c is the mean and d the SD: u = Ainv u* is an exact linear
    // reparametrisation of the same model (Sigma = Ainv Sigma* Ainv'). Without one (a diagonal or
    // slope-only term) only scaling is exact, so c = 0 and d is the root mean square. t.tf = { i0, c, d }.
    if (standardise) for (const t of terms) {
      const i0 = t.effects.findIndex(e => !e.x), c = [], d = [];
      t.effects = t.effects.map(e => {
        if (!e.x) { c.push(0); d.push(1); return e; }
        let m = 0; for (const v of e.x) m += v; m /= n;
        const cc = i0 >= 0 ? m : 0; let ss = 0; for (const v of e.x) ss += (v - cc) ** 2;
        let dd = Math.sqrt(ss / n), c1 = cc;
        if (!(dd > 0) || !Number.isFinite(dd)) { dd = 1; c1 = 0; }
        c.push(c1); d.push(dd);
        return c1 === 0 && dd === 1 ? e : { name: e.name, x: e.x.map(v => (v - c1) / dd) };
      });
      if (c.some(v => v !== 0) || d.some(v => v !== 1)) t.tf = { i0, c, d };
    }
    for (const t of terms) {
      if (t.levels.length < 2) return { refused: 'one-level', term: t.label };
      if (t.levels.length * t.q >= n) return { refused: 'too-few-rows-per-level', term: t.label };
    }
    const p = keep.length;
    if (n <= p + 1) return { refused: 'too-few-rows' };
    // The fixed columns likewise (standardise): x* = (x - c) / d beside a column of ones, else x / d; X* = X T
    // with beta = T beta*. tx = { i0, c, d } on the kept columns; xr(i) is row i as the cross-products use it.
    let tx = null;
    if (standardise) {
      const i0 = keep.findIndex(j => dm.X.every(r => r[j] === 1)), c = [], d = [];
      keep.forEach((j, jj) => {
        if (jj === i0) { c.push(0); d.push(1); return; }
        let m = 0; for (let i = 0; i < n; i++) m += dm.X[i][j]; m /= n;
        const cc = i0 >= 0 ? m : 0; let ss = 0; for (let i = 0; i < n; i++) ss += (dm.X[i][j] - cc) ** 2;
        const dd = Math.sqrt(ss / n);
        if (dd > 0 && Number.isFinite(dd)) { c.push(cc); d.push(dd); } else { c.push(0); d.push(1); }
      });
      if (c.some(v => v !== 0) || d.some(v => v !== 1)) tx = { i0, c, d };
    }
    const xr = tx ? i => keep.map((j, jj) => (dm.X[i][j] - tx.c[jj]) / tx.d[jj]) : i => keep.map(j => dm.X[i][j]);
    if (centringFailed && standardise && p > 1) { // the columns as fitted: cross-products lose twice the digits of their condition
      const cols = keep.map((_, jj) => { const c = new Array(n); for (let i = 0; i < n; i++) c[i] = xr(i)[jj]; const nr = Math.sqrt(dot(c, c)) || 1; return c.map(v => v / nr); });
      const eg = la.eigSym(cols.map(a => cols.map(b => dot(a, b)))), lo = Math.min(...eg.values), hi = Math.max(...eg.values);
      if (!(lo > 1e-10 * hi)) return { refused: 'fixed-columns-nearly-collinear', detail: { columns: keep.map(j => dm.names[j]), eigenRatio: lo / hi } };
    }
    // The response as fitted (see the head of the file): ys = (y - c) / s, c = (mean of y / ky) ky, s = sy ky. w: X w = 1 on the kept
    // columns as the caller gave them (null: the constant is not among them, so only the unit is taken out); wS: the
    // same vector on the columns as fitted here (tx). The mean is taken off only with w, where it is the same model.
    const ones = keep.findIndex(j => dm.X.every(r => r[j] === 1));
    let w = null;
    if (ones >= 0) w = keep.map((_, jj) => (jj === ones ? 1 : 0));
    else if (p > 0) {
      const ls = la.lstsq(dm.X.map(r => keep.map(j => r[j] / norms[j])), new Array(n).fill(1), { tol: 1e-7 });
      if (!ls.aliased.length && ls.rss <= 1e-20 * n) {
        w = ls.coefficients.map((v, jj) => v / norms[keep[jj]]);
        // exact where it can be (a mean per group: every w is 1), so that a difference of two means carries no offset at all
        const exact = w.map(v => Math.round(v * 1024) / 1024);
        if (dm.X.every(r => { let t = 0; keep.forEach((j, jj) => { t += r[j] * exact[jj]; }); return t === 1; })) w = exact;
      }
    }
    let my = 0; if (w) { for (const v of yk) my += v; my /= n; }
    let ssy = 0; for (const v of yk) ssy += (v - my) ** 2;
    const sdy = Math.sqrt(ssy / n), sy = sdy > 0 && Number.isFinite(sdy) ? 2 ** Math.round(Math.log2(sdy)) : 1;
    const ys = yk.map(v => (v - my) / sy);
    let wS = w;
    if (w && tx) { wS = w.map((v, jj) => v * tx.d[jj]); if (tx.i0 >= 0) wS[tx.i0] = w.reduce((a, v, jj) => a + (jj === tx.i0 ? v : tx.c[jj] * v), 0); }
    const ty = { c: my * ky, s: sy * ky, logS: Math.log(sy) + Math.log(ky), shift: my / sy, w: w && fx ? fx.Binv.map(r => dot(r, w)) : w, wS };
    let qz = 0; const pars = [];
    terms.forEach((t, k) => {
      t.off = qz; qz += t.levels.length * t.q;
      t.par = mat(t.q, t.q).map(r => r.fill(-1));
      for (let b = 0; b < t.q; b++) for (let a = b; a < t.q; a++) { t.par[a][b] = pars.length; pars.push({ k, a, b }); }
    });
    for (const pr of pars) { // D_i as a list of (row, column) entries equal to 1
      const t = terms[pr.k]; pr.r = []; pr.c = [];
      for (let l = 0; l < t.levels.length; l++) {
        const ca = t.off + l * t.q + pr.a, cb = t.off + l * t.q + pr.b;
        if (pr.a === pr.b) { pr.r.push(ca); pr.c.push(ca); } else { pr.r.push(ca, cb); pr.c.push(cb, ca); }
      }
    }
    // Algebra: 'block' when every random term has the same grouping (one block per level), else 'dense'.
    const algebra = model.algebra == null ? 'auto' : model.algebra;
    if (!['auto', 'dense', 'block', 'supernodal'].includes(algebra)) bad('algebra must be "auto", "dense", "block" or "supernodal"');
    const t0 = terms[0], oneGroup = terms.every(t => t.index === t0.index || t.index.every((v, i) => v === t0.index[i]));
    if (algebra === 'block' && !oneGroup) bad('algebra "block" needs every random term on the same grouping');
    const useBlock = algebra === 'block' || (algebra === 'auto' && oneGroup);
    // Otherwise dense or supernodal (sparse Cholesky): the dense factor cannot go above DENSE_MAX columns
    // (linalg caps a matrix at 2^21 entries); 'auto' takes the sparse one when it is estimated faster.
    let sp = null;
    if (!useBlock) {
      const plan = algebra === 'supernodal' || (algebra === 'auto' && (qz > DENSE_MAX || qz >= SPARSE_MIN_Q)) ? sparsePlan(terms, n) : null;
      const sparseOk = !!plan && plan.sym.nnz <= SPARSE_MAX, denseOk = qz <= DENSE_MAX;
      let use;
      if (algebra === 'dense') use = denseOk ? 'dense' : null;
      else if (algebra === 'supernodal') use = sparseOk ? 'supernodal' : null;
      else if (!denseOk) use = sparseOk ? 'supernodal' : null;
      else use = sparseOk && SPARSE_FASTER(plan.sym, qz) ? 'supernodal' : 'dense';
      if (!use) return { refused: 'too-many-random-columns', detail: { q: qz, denseMax: DENSE_MAX, factorEntries: plan ? plan.sym.nnz : null, factorMax: SPARSE_MAX } };
      if (use === 'supernodal') sp = plan;
    }
    const m = qz + p + 1, zrows = [];
    let C = null, blk = null;
    if (useBlock) {
      const nl = t0.levels.length, levelOf = new Int32Array(qz), posOf = new Int32Array(qz);
      let Q = 0;
      for (const t of terms) {
        t.boff = Q; Q += t.q;
        for (let l = 0; l < nl; l++) for (let a = 0; a < t.q; a++) { levelOf[t.off + l * t.q + a] = l; posOf[t.off + l * t.q + a] = t.boff + a; }
      }
      for (const pr of pars) { const o = terms[pr.k].boff; pr.br = pr.a === pr.b ? [o + pr.a] : [o + pr.a, o + pr.b]; pr.bc = pr.a === pr.b ? [o + pr.a] : [o + pr.b, o + pr.a]; }
      blk = { nl, Q, levelOf, posOf, Czz: Array.from({ length: nl }, () => mat(Q, Q)), Czx: Array.from({ length: nl }, () => mat(Q, p + 1)), Cxx: mat(p + 1, p + 1) };
    } else if (sp) {
      sp.Cz = mat(qz, p + 1); sp.Cxx = mat(p + 1, p + 1);
    } else C = mat(m, m);
    for (let i = 0; i < n; i++) {
      const cols = [], vals = [];
      for (const t of terms) { const base = t.off + t.index[i] * t.q; t.effects.forEach((e, a) => { cols.push(base + a); vals.push(e.x ? e.x[i] : 1); }); }
      zrows.push({ cols: cols.slice(), vals: vals.slice() });
      if (blk) {
        const z = vals.slice(), x = xr(i); x.push(ys[i]);
        const Cz = blk.Czz[t0.index[i]], Cx = blk.Czx[t0.index[i]];
        for (let a = 0; a < z.length; a++) { for (let b = 0; b < z.length; b++) Cz[a][b] += z[a] * z[b]; for (let b = 0; b < x.length; b++) Cx[a][b] += z[a] * x[b]; }
        for (let a = 0; a < x.length; a++) for (let b = 0; b < x.length; b++) blk.Cxx[a][b] += x[a] * x[b];
        continue;
      }
      if (sp) { // Z'Z is in the plan's node blocks already
        const x = xr(i); x.push(ys[i]);
        for (let a = 0; a < cols.length; a++) { const Ca = sp.Cz[cols[a]]; for (let b = 0; b < x.length; b++) Ca[b] += vals[a] * x[b]; }
        for (let a = 0; a < x.length; a++) for (let b = 0; b < x.length; b++) sp.Cxx[a][b] += x[a] * x[b];
        continue;
      }
      xr(i).forEach((v, jj) => { cols.push(qz + jj); vals.push(v); });
      cols.push(qz + p); vals.push(ys[i]);
      for (let a = 0; a < cols.length; a++) { const Ca = C[cols[a]], va = vals[a]; for (let b = 0; b < cols.length; b++) Ca[cols[b]] += va * vals[b]; }
    }
    return { dm, n, p, pFull, keep, aliased, terms, pars, np: pars.length + 1, qz, m, C, blk, sp, zrows, tx, fx, ty, ys, xr, yConstant: dm.y.every(v => v === dm.y[0]) };
  }
  // Identifiability of the variance parameters (mixed-7): psi_i are the entries of each Sigma_k and the residual
  // variance, D_i = dV/dpsi_i (Z_k E_ab Z_k', and I). The REML information at any value is 1/2 tr(W A_i W A_j),
  // A_i = K'D_iK, W = (K'VK)^-1, whose null space is that of the Gram matrix H_ij = tr(M D_i M D_j),
  // M = I - X(X'X)^-1 X'; so a parameter is not identified when H is singular, whatever the optimiser does.
  // Tested on the design only: (a) H_ii / tr(D_i D_i) below IDENT_TOL: every column of that effect lies in
  // the fixed columns (the term is confounded with them); (b) the parameters are linearly dependent (e.g. two
  // random terms with the same partition). (b) is tested in a whitened basis so that it does not depend on how
  // a covariate is placed or scaled (a slope on a year near 2020 makes the raw D's nearly parallel): the effect
  // columns of all terms on one partition are made orthonormal (QR), H~ is formed over every symmetric entry
  // of each partition's whitened effects, the actual parameters are coordinates C in that basis (the same
  // span, so the test stays exact), and the eigenvalues of H~ restricted to the orthonormalised range of C
  // are tested. C = Z'MZ = Z'Z - T'T, T = Q'Z, Q an orthonormal basis of the kept (unit-scaled) fixed
  // columns; one row of C per random column, never the whole q-by-q matrix. Cost: twice q x (q p + entries of
  // every D_j), memory O(q p).
  const orthonormal = cols => { // modified Gram-Schmidt twice; returns { Q, R } with cols = Q R (columns dropped if dependent)
    const Q = [], R = cols.map(() => new Array(cols.length).fill(0)), keepIdx = [];
    cols.forEach((c0, j) => {
      const v = Float64Array.from(c0), n0 = Math.sqrt(dot(v, v));
      for (let pass = 0; pass < 2; pass++) Q.forEach((q, k) => { const c = dot(q, v); R[k][j] += c; for (let i = 0; i < v.length; i++) v[i] -= c * q[i]; });
      const nv = Math.sqrt(dot(v, v)); if (!(nv > 1e-10 * n0)) return;
      R[Q.length][j] = nv; for (let i = 0; i < v.length; i++) v[i] /= nv; Q.push(v); keepIdx.push(j);
    });
    return { Q, R: R.slice(0, Q.length), keepIdx };
  };
  // Gram of tr(M D_i M D_j) and tr(D_i D_j) for parameters pars (k, a, b, r, c) of terms (off, q, levels, index, x(i, a)).
  function gramOf(terms, pars, n, Q, xOf) {
    const np1 = pars.length, pq = Q.length;
    let qz = 0; terms.forEach(t => { t.goff = qz; qz += t.levels * t.q; });
    const T = Array.from({ length: qz }, () => new Float64Array(pq)), colRows = Array.from({ length: qz }, () => []), rowsZ = [];
    for (let i = 0; i < n; i++) {
      const cols = [], vals = [];
      terms.forEach((t, k) => { for (let a = 0; a < t.q; a++) { cols.push(t.goff + t.index[i] * t.q + a); vals.push(xOf(k, i, a)); } });
      rowsZ.push({ cols, vals });
      cols.forEach((c, a) => { colRows[c].push(i, vals[a]); for (let k = 0; k < pq; k++) T[c][k] += Q[k][i] * vals[a]; });
    }
    const rowOf = (x, C0, C) => { // row x of Z'Z (C0) and of Z'MZ (C)
      C0.fill(0); const cr = colRows[x];
      for (let t = 0; t < cr.length; t += 2) { const zr = rowsZ[cr[t]], v = cr[t + 1]; for (let a = 0; a < zr.cols.length; a++) C0[zr.cols[a]] += v * zr.vals[a]; }
      const tx = T[x]; for (let c = 0; c < qz; c++) { let s = 0; const tc = T[c]; for (let k = 0; k < pq; k++) s += tx[k] * tc[k]; C[c] = C0[c] - s; }
    };
    for (const pr of pars) { // D_i as (row, column) entries equal to 1
      const t = terms[pr.k]; pr.r = []; pr.c = [];
      for (let l = 0; l < t.levels; l++) { const ca = t.goff + l * t.q + pr.a, cb = t.goff + l * t.q + pr.b; if (pr.a === pr.b) { pr.r.push(ca); pr.c.push(ca); } else { pr.r.push(ca, cb); pr.c.push(cb, ca); } }
    }
    const H = mat(np1 + 1, np1 + 1), H0 = mat(np1 + 1, np1 + 1), res = np1;
    terms.forEach((t, k) => {
      const mine = pars.map((pr, i) => i).filter(i => pars[i].k === k);
      const R0 = Array.from({ length: t.q }, () => new Float64Array(qz)), R = Array.from({ length: t.q }, () => new Float64Array(qz));
      for (let l = 0; l < t.levels; l++) {
        for (let a = 0; a < t.q; a++) rowOf(t.goff + l * t.q + a, R0[a], R[a]);
        for (const i of mine) {
          const { a, b } = pars[i], ents = a === b ? [[a, a]] : [[a, b], [b, a]];
          for (const [ra, ca] of ents) { // entry z_r z_c' of D_i, r = column (l, ra), c = column (l, ca)
            const r = t.goff + l * t.q + ra, Rc = R[ca], Rr = R[ra], R0c = R0[ca], R0r = R0[ra];
            H[i][res] += Rc[r]; H0[i][res] += R0c[r];
            for (let j = 0; j < np1; j++) {
              const fr = pars[j].r, fc = pars[j].c; let s = 0, s0 = 0;
              for (let f = 0; f < fr.length; f++) { s += Rc[fr[f]] * Rr[fc[f]]; s0 += R0c[fr[f]] * R0r[fc[f]]; }
              H[i][j] += s; H0[i][j] += s0;
            }
          }
        }
      }
    });
    H[res][res] = n - pq; H0[res][res] = n;
    for (let i = 0; i < np1; i++) { H[res][i] = H[i][res]; H0[res][i] = H0[i][res]; }
    return { H, H0 };
  }
  function identification(st) {
    const { dm, keep, n, terms, pars } = st, np1 = pars.length, res = np1;
    const Q = orthonormal(keep.map(j => dm.X.map(r => r[j]))).Q;
    const xOf = (k, i, a) => { const e = terms[k].effects[a]; return e.x ? e.x[i] : 1; };
    const plain = gramOf(terms.map(t => ({ levels: t.levels.length, q: t.q, index: t.index })), pars.map(pr => ({ k: pr.k, a: pr.a, b: pr.b })), n, Q, xOf);
    const name = i => { if (i === res) return { term: null, label: 'residual' }; const pr = pars[i], t = terms[pr.k]; return { term: pr.k, label: t.label, effects: pr.a === pr.b ? [t.effects[pr.a].name] : [t.effects[pr.a].name, t.effects[pr.b].name] }; };
    const ratio = pars.map((_, i) => plain.H[i][i] / plain.H0[i][i]);
    const absorbed = pars.map((_, i) => i).filter(i => !(ratio[i] > IDENT_TOL));
    if (absorbed.length) {
      const ps = absorbed.map(name);
      return { ratio, minEigen: null, problem: { cause: 'confounded-with-fixed', parameters: ps, drop: [...new Set(ps.map(x => x.label))] } };
    }
    // Whitened basis: one entry per partition (terms with the same levels per row), its distinct effects made orthonormal.
    const parts = [], partOf = terms.map(t => {
      let g = parts.findIndex(P => P.index === t.index || P.index.every((v, i) => v === t.index[i]));
      if (g < 0) { g = parts.length; parts.push({ index: t.index, levels: t.levels.length, names: [], cols: [] }); }
      const P = parts[g];
      t.effects.forEach(e => { if (!P.names.includes(e.name)) { P.names.push(e.name); P.cols.push(e.x ? Array.from(e.x) : new Array(n).fill(1)); } });
      return g;
    });
    const wterms = [], wpars = [];
    parts.forEach((P, g) => {
      const o = orthonormal(P.cols); P.Rw = o.R; P.keepIdx = o.keepIdx; P.Qw = o.Q; // cols = Qw Rw
      wterms.push({ levels: P.levels, q: o.Q.length, index: P.index });
      for (let b = 0; b < o.Q.length; b++) for (let a = b; a < o.Q.length; a++) wpars.push({ k: g, a, b });
    });
    const w = gramOf(wterms, wpars, n, Q, (g, i, a) => parts[g].Qw[a][i]);
    // C: coordinates of each D_i (and the residual) in the whitened basis: D_ab = sum_cd S_cd w_c w_d' with S = r_a r_a' (a = b) or
    // r_a r_b' + r_b r_a', r_a = column of R for effect a (effects = whitened columns times R); basis B_cc = w_c w_c', B_cd = w_c w_d' + w_d w_c'.
    const nw = wpars.length, Cm = pars.map(pr => {
      const t = terms[pr.k], P = parts[partOf[pr.k]], col = name => P.Rw.map(r => r[P.names.indexOf(name)]);
      const ra = col(t.effects[pr.a].name), rb = col(t.effects[pr.b].name), v = new Array(nw + 1).fill(0);
      wpars.forEach((wp, j) => {
        if (wp.k !== partOf[pr.k]) return;
        v[j] = pr.a === pr.b ? ra[wp.a] * ra[wp.b] : ra[wp.a] * rb[wp.b] + rb[wp.a] * ra[wp.b]; // S[c][d], S = sym(r_a r_b')
      });
      return v;
    });
    Cm.push(new Array(nw + 1).fill(0)); Cm[res][nw] = 1;
    // range(C) built structurally, not by orthonormalising C (whose rows grow nearly parallel as a covariate's offset grows,
    // like (sd / offset)^2): an unstructured term spans exactly the symmetric matrices on span{r_a : a in its effects}; take
    // an orthonormal basis v of that span (conditioned like the effect columns themselves) and the rows sym(v_c v_d').
    const rows = [], rowTerm = [], coord = (g, Sm) => { const v = new Array(nw + 1).fill(0); wpars.forEach((wp, j) => { if (wp.k === g) v[j] = Sm(wp.a, wp.b); }); return v; };
    terms.forEach((t, k) => {
      const g = partOf[k], P = parts[g], rs = t.effects.map(e => P.Rw.map(r => r[P.names.indexOf(e.name)]));
      const V = orthonormal(rs).Q;
      for (let c = 0; c < V.length; c++) for (let d = 0; d <= c; d++) {
        rows.push(coord(g, (x, y) => (c === d ? V[c][x] * V[c][y] : V[c][x] * V[d][y] + V[d][x] * V[c][y]))); rowTerm.push(k);
      }
      for (let extra = V.length * (V.length + 1) / 2; extra < t.q * (t.q + 1) / 2; extra++) { rows.push(new Array(nw + 1).fill(0)); rowTerm.push(k); } // collinear effects
    });
    rows.push(Cm[res].slice()); rowTerm.push(null);
    const oc = orthonormal(rows), U = oc.Q;
    if (U.length < rows.length) { // a parameter set that repeats another (e.g. two terms on one partition with the same effect)
      const j = rows.findIndex((_, i) => !oc.keepIdx.includes(i)), kj = rowTerm[j];
      const nz = v => v.map((x, i) => (Math.abs(x) > 1e-12 ? i : -1)).filter(i => i >= 0), sup = nz(rows[j]);
      const ks = [...new Set(rows.map((v, i) => i).filter(i => i <= j && rowTerm[i] != null && (rows[i].every(x => x === 0) || nz(rows[i]).some(c => sup.includes(c)))).map(i => rowTerm[i]))];
      if (kj != null && !ks.includes(kj)) ks.push(kj);
      const ps = pars.map((pr, i) => i).filter(i => ks.includes(pars[i].k)).map(name);
      return { ratio, minEigen: 0, problem: { cause: 'dependent-random-terms', parameters: ps, drop: kj == null ? [] : [terms[kj].label] } };
    }
    const K = U.map(u => U.map(v2 => { let s = 0; for (let i = 0; i <= nw; i++) for (let j = 0; j <= nw; j++) s += u[i] * w.H[i][j] * v2[j]; return s; }));
    const d = K.map((r, i) => Math.sqrt(r[i])), S = K.map((r, i) => r.map((v, j) => v / (d[i] * d[j])));
    const eg = la.eigSym(S), kmin = eg.values.reduce((m, v, k) => (v < eg.values[m] ? k : m), 0), minEigen = eg.values[kmin];
    if (minEigen > IDENT_TOL) return { ratio, minEigen, problem: null };
    // The dependent combination in parameter terms: solve C c = U v by least squares, each c_i scaled by |C_i|.
    const wv = new Array(nw + 1).fill(0); U.forEach((u, k) => { const vk = eg.vectors[k][kmin]; for (let i = 0; i <= nw; i++) wv[i] += vk * u[i]; });
    const G = Cm.map(a2 => Cm.map(b2 => dot(a2, b2))), rhs = Cm.map(a2 => dot(a2, wv)), sol = spdInv(G);
    const cvec = sol ? sol.inv.map(r => dot(r, rhs)).map((c, i) => Math.abs(c) * Math.sqrt(G[i][i])) : Cm.map(() => 1);
    const top = Math.max(...cvec);
    const ps = cvec.map((v, i) => i).filter(i => cvec[i] > 0.1 * top).map(name), random = ps.filter(x => x.term != null);
    // drop: the last random term in the dependent set (any one of them restores identification for one dependence)
    return { ratio, minEigen, problem: { cause: 'dependent-random-terms', parameters: ps, drop: random.length ? [random[random.length - 1].label] : [] } };
  }
  // Nodes (one per level of each random term), their elimination order, Z'Z as node blocks and the pattern of L.
  // Order: terms with more levels first, levels in order of appearance. Nested terms then factor with no fill
  // (finest first), and crossed terms put the fill in the smaller term's block.
  function sparsePlan(terms, n) {
    const base = []; let N = 0;
    terms.forEach(t => { base.push(N); N += t.levels.length; });
    const nodeTerm = new Int32Array(N), nodeLevel = new Int32Array(N), nodeOff = new Int32Array(N), size = new Int32Array(N);
    terms.forEach((t, k) => { for (let l = 0; l < t.levels.length; l++) { const v = base[k] + l; nodeTerm[v] = k; nodeLevel[v] = l; nodeOff[v] = t.off + l * t.q; size[v] = t.q; } });
    const termOrder = terms.map((_, k) => k).sort((a, b) => terms[b].levels.length - terms[a].levels.length || a - b);
    const order = new Int32Array(N), pos = new Int32Array(N);
    let c = 0;
    for (const k of termOrder) for (let l = 0; l < terms[k].levels.length; l++) { order[c] = base[k] + l; pos[base[k] + l] = c; c++; }
    const key = new Map(), blocks = [], nd = new Array(terms.length), zv = terms.map(t => new Array(t.q));
    for (let i = 0; i < n; i++) {
      terms.forEach((t, k) => { nd[k] = base[k] + t.index[i]; t.effects.forEach((e, a) => { zv[k][a] = e.x ? e.x[i] : 1; }); });
      for (let x = 0; x < terms.length; x++) for (let y = 0; y <= x; y++) {
        let kh = x, kl = y;
        if (pos[nd[x]] < pos[nd[y]]) { kh = y; kl = x; }
        const hi = nd[kh], lo = nd[kl], id = hi * N + lo;
        let bk = key.get(id);
        if (!bk) { bk = { hi, lo, qa: size[hi], qb: size[lo], vals: new Float64Array(size[hi] * size[lo]) }; key.set(id, bk); blocks.push(bk); }
        const za = zv[kh], zb = zv[kl], A = bk.vals, qb = bk.qb;
        for (let a = 0; a < bk.qa; a++) for (let b = 0; b < qb; b++) A[a * qb + b] += za[a] * zb[b];
      }
    }
    const up = Array.from({ length: N }, () => []);
    for (const bk of blocks) if (bk.hi !== bk.lo) up[pos[bk.lo]].push(pos[bk.hi]);
    const sym = sparse.symbolic(Array.from(order, v => size[v]), up, SPARSE_MAX);
    if (sym.tooBig) return { sym };
    const inc = Array.from({ length: N }, () => []);
    blocks.forEach((bk, ix) => {
      const pl = pos[bk.lo], ph = pos[bk.hi], Rl = sym.R[pl];
      bk.pl = pl; bk.off = 0;
      if (ph !== pl) { let lo = 0, hi = Rl.length - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (Rl[md] < ph) lo = md + 1; else hi = md; } bk.off = sym.rowOff[pl][lo]; }
      inc[bk.hi].push(ix); if (bk.hi !== bk.lo) inc[bk.lo].push(ix);
    });
    // Flat forms for level 2: A in full (both triangles) by rows, the Z column -> permuted column map, and
    // the pattern of the block-diagonal G by rows (lower triangle of each node's block).
    const qz = sym.q, cnt = new Int32Array(qz + 1), zperm = new Int32Array(qz);
    for (let v = 0; v < N; v++) for (let a = 0; a < size[v]; a++) zperm[nodeOff[v] + a] = sym.colStart[pos[v]] + a;
    for (const bk of blocks) { const oa = nodeOff[bk.hi], ob = nodeOff[bk.lo]; for (let a = 0; a < bk.qa; a++) for (let b = 0; b < bk.qb; b++) { cnt[oa + a + 1]++; if (bk.hi !== bk.lo) cnt[ob + b + 1]++; } }
    for (let r = 0; r < qz; r++) cnt[r + 1] += cnt[r];
    const aPtr = cnt.slice(), aIdx = new Int32Array(cnt[qz]), aVal = new Float64Array(cnt[qz]), fill = cnt.slice(0, qz);
    for (const bk of blocks) {
      const oa = nodeOff[bk.hi], ob = nodeOff[bk.lo];
      for (let a = 0; a < bk.qa; a++) for (let b = 0; b < bk.qb; b++) {
        const v = bk.vals[a * bk.qb + b];
        aIdx[fill[oa + a]] = ob + b; aVal[fill[oa + a]++] = v;
        if (bk.hi !== bk.lo) { aIdx[fill[ob + b]] = oa + a; aVal[fill[ob + b]++] = v; }
      }
    }
    const gPtr = new Int32Array(qz + 1), gIdx = [];
    for (let v = 0; v < N; v++) for (let a = 0; a < size[v]; a++) { const r = nodeOff[v] + a; for (let c = 0; c <= a; c++) gIdx.push(nodeOff[v] + c); gPtr[r + 1] = gIdx.length; }
    return { N, nodeTerm, nodeLevel, nodeOff, size, order, pos, sym, blocks, inc, zperm, aPtr, aIdx, aVal, gPtr, gIdx: Int32Array.from(gIdx) };
  }

  // Dense algebra on the full cross-products (any random structure, crossed or nested).
  function coreDense(st, psi, reml, level) {
    const { terms, pars, np, qz, p, m, n, C } = st, nphi = np - 1;
    const sigma = psi[np - 1], s2 = sigma * sigma;
    if (!(sigma > 0) || psi.some(v => !Number.isFinite(v))) return null;
    const G = terms.map(t => { const g = mat(t.q, t.q); for (let b = 0; b < t.q; b++) for (let a = b; a < t.q; a++) g[a][b] = psi[t.par[a][b]]; return g; });
    const B = mat(m, qz), M = mat(qz, qz); // B = C[:, Z] G ; M = sigma^2 I + G' Z'Z G
    const each = fn => terms.forEach((t, k) => { for (let l = 0; l < t.levels.length; l++) { const base = t.off + l * t.q; for (let b = 0; b < t.q; b++) for (let a = b; a < t.q; a++) { const v = G[k][a][b]; if (v !== 0) fn(base + a, base + b, v); } } });
    each((ca, cb, v) => { for (let r = 0; r < m; r++) B[r][cb] += C[r][ca] * v; });
    each((ca, cb, v) => { const Mb = M[cb], Ba = B[ca]; for (let c = 0; c < qz; c++) Mb[c] += v * Ba[c]; });
    for (let i = 0; i < qz; i++) M[i][i] += s2;
    const L = chol(M);
    if (!L) return null;
    let logdetV = (n - qz) * Math.log(s2);
    for (let i = 0; i < qz; i++) logdetV += 2 * Math.log(L[i][i]);
    const Wt = B.map(row => fwd(L, row));
    const S = mat(m, m); // [Z X y]' V^-1 [Z X y]
    for (let r = 0; r < m; r++) for (let c = 0; c <= r; c++) S[r][c] = S[c][r] = (C[r][c] - dot(Wt[r], Wt[c])) / s2;
    const iy = qz + p, Sxx = mat(p, p);
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) Sxx[i][j] = S[qz + i][qz + j];
    const xi = spdInv(Sxx);
    if (!xi) return null;
    const Phi = xi.inv, SXPhi = mat(m, p);
    for (let r = 0; r < m; r++) for (let j = 0; j < p; j++) { let s = 0; for (let i = 0; i < p; i++) s += S[r][qz + i] * Phi[i][j]; SXPhi[r][j] = s; }
    const Pm = mat(m, m); // [Z X y]' P [Z X y], P = V^-1 - V^-1 X Phi X' V^-1
    for (let r = 0; r < m; r++) for (let c = 0; c <= r; c++) { let s = S[r][c]; for (let j = 0; j < p; j++) s -= SXPhi[r][j] * S[qz + j][c]; Pm[r][c] = Pm[c][r] = s; }
    const yPy = Pm[iy][iy], dof = reml ? n - p : n;
    if (!(yPy > 0)) return null; // a quadratic form in V^-1: not positive only by cancellation (sigma near its floor)
    const out = { psi: psi.slice(), sigma, s2, G, S, Phi, Pm, beta: SXPhi[iy].slice(), yPy, dof, crit: logdetV + (reml ? xi.logdet : 0) + yPy + dof * LOG2PI };
    if (level < 1) return out;
    const Kt = reml ? Pm : S, u = []; // trace kernel Z'PZ (REML) or Z'V^-1 Z (ML); u = Z'Py
    for (let i = 0; i < qz; i++) u.push(Pm[i][iy]);
    const a = new Array(nphi), b = new Array(nphi);
    pars.forEach((pr, i) => {
      let sa = 0, sb = 0;
      for (let e = 0; e < pr.r.length; e++) { sa += Kt[pr.c[e]][pr.r[e]]; sb += u[pr.r[e]] * u[pr.c[e]]; }
      a[i] = sa; b[i] = sb;
    });
    Object.assign(out, { a, b, u });
    if (level < 2) return out;
    const T = mat(nphi, nphi), U = mat(nphi, nphi);
    for (let i = 0; i < nphi; i++) for (let j = 0; j <= i; j++) {
      const ri = pars[i].r, ci = pars[i].c, rj = pars[j].r, cj = pars[j].c; let t = 0, uu = 0;
      for (let e = 0; e < ri.length; e++) {
        const Ke = Kt[ci[e]], Pe = Pm[ci[e]], Kr = ri[e], ue = u[ri[e]];
        for (let f = 0; f < rj.length; f++) { t += Ke[rj[f]] * Kt[cj[f]][Kr]; uu += ue * Pe[rj[f]] * u[cj[f]]; }
      }
      T[i][j] = T[j][i] = t; U[i][j] = U[j][i] = uu;
    }
    Object.assign(out, { T, U });
    return out;
  }
  // One grouping factor: every random term has the same levels, so Z'Z, M = sigma^2 I + G'Z'ZG and
  // Z'V^-1 Z are block-diagonal with one Q-by-Q block per level (Q = effects of all terms). The same
  // quantities as coreDense, level by level: cost grows with the number of levels, not its square.
  // Z'PZ = blocks - W Phi W' (W = Z'V^-1 X) is never formed off the diagonal; the traces it enters are
  // expanded instead: tr(K D_i K D_j) = sum_l tr(S_l E_i S_l E_j) - tr(Phi R_ji) - tr(Phi R_ij) +
  // tr(Phi A_i Phi A_j), A_i = W' D_i W, R_ij = W' D_i S D_j W (also Kenward-Roger's P_i and Q_ij).
  function cholSmall(A) {
    const n = A.length, L = mat(n, n);
    for (let j = 0; j < n; j++) {
      let s = A[j][j]; const Lj = L[j];
      for (let k = 0; k < j; k++) s -= Lj[k] * Lj[k];
      if (!(s > 0) || !Number.isFinite(s)) return null;
      const d = Math.sqrt(s); Lj[j] = d;
      for (let i = j + 1; i < n; i++) { let t = A[i][j]; const Li = L[i]; for (let k = 0; k < j; k++) t -= Li[k] * Lj[k]; L[i][j] = t / d; }
    }
    return L;
  }
  function coreBlock(st, psi, reml, level) {
    const { terms, pars, np, qz, p, n, blk } = st, nphi = np - 1, { nl, Q, Czz, Czx, Cxx } = blk, p1 = p + 1;
    const sigma = psi[np - 1], s2 = sigma * sigma;
    if (!(sigma > 0) || psi.some(v => !Number.isFinite(v))) return null;
    const G = terms.map(t => { const g = mat(t.q, t.q); for (let b = 0; b < t.q; b++) for (let a = b; a < t.q; a++) g[a][b] = psi[t.par[a][b]]; return g; });
    const Gb = mat(Q, Q);
    terms.forEach((t, k) => { for (let a = 0; a < t.q; a++) for (let b = 0; b <= a; b++) Gb[t.boff + a][t.boff + b] = G[k][a][b]; });
    let logdetV = (n - qz) * Math.log(s2);
    const Sb = new Array(nl), Wb = new Array(nl), Sx = Cxx.map(r => r.slice());
    for (let l = 0; l < nl; l++) {
      const Cz = Czz[l], Cx = Czx[l], Bz = mat(Q, Q), Bx = mat(p1, Q), M = mat(Q, Q);
      for (let r = 0; r < Q; r++) for (let c = 0; c < Q; c++) { let s = 0; for (let k = c; k < Q; k++) s += Cz[r][k] * Gb[k][c]; Bz[r][c] = s; }
      for (let r = 0; r < p1; r++) for (let c = 0; c < Q; c++) { let s = 0; for (let k = c; k < Q; k++) s += Cx[k][r] * Gb[k][c]; Bx[r][c] = s; }
      for (let x = 0; x < Q; x++) for (let y = 0; y <= x; y++) { let s = 0; for (let k = x; k < Q; k++) s += Gb[k][x] * Bz[k][y]; M[x][y] = M[y][x] = s; }
      for (let i = 0; i < Q; i++) M[i][i] += s2;
      const Lm = cholSmall(M);
      if (!Lm) return null;
      for (let i = 0; i < Q; i++) logdetV += 2 * Math.log(Lm[i][i]);
      const Wz = Bz.map(r => fwd(Lm, r)), Wx = Bx.map(r => fwd(Lm, r)), S = mat(Q, Q), W = mat(Q, p1);
      for (let r = 0; r < Q; r++) for (let c = 0; c <= r; c++) S[r][c] = S[c][r] = (Cz[r][c] - dot(Wz[r], Wz[c])) / s2;
      for (let r = 0; r < Q; r++) for (let x = 0; x < p1; x++) W[r][x] = (Cx[r][x] - dot(Wz[r], Wx[x])) / s2;
      for (let x = 0; x < p1; x++) for (let y = 0; y <= x; y++) Sx[x][y] -= dot(Wx[x], Wx[y]);
      Sb[l] = S; Wb[l] = W;
    }
    for (let x = 0; x < p1; x++) for (let y = 0; y <= x; y++) Sx[x][y] = Sx[y][x] = Sx[x][y] / s2; // [X y]' V^-1 [X y]
    const Sxx = mat(p, p);
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) Sxx[i][j] = Sx[i][j];
    const xi = spdInv(Sxx);
    if (!xi) return null;
    const Phi = xi.inv, beta = new Array(p);
    for (let j = 0; j < p; j++) { let s = 0; for (let i = 0; i < p; i++) s += Sx[p][i] * Phi[i][j]; beta[j] = s; }
    let yPy = Sx[p][p]; for (let j = 0; j < p; j++) yPy -= beta[j] * Sx[j][p];
    if (!(yPy > 0)) return null; // as in coreDense
    const dof = reml ? n - p : n;
    const out = { psi: psi.slice(), sigma, s2, G, Sxx, Phi, beta, yPy, dof, crit: logdetV + (reml ? xi.logdet : 0) + yPy + dof * LOG2PI, Sb };
    if (level < 1) return out;
    const ub = new Array(nl), Pb = new Array(nl), WP = new Array(nl), a = new Array(nphi).fill(0), b = new Array(nphi).fill(0);
    for (let l = 0; l < nl; l++) {
      const W = Wb[l], S = Sb[l], ul = new Array(Q), wp = mat(Q, p), Pl = mat(Q, Q);
      for (let r = 0; r < Q; r++) { let s = W[r][p]; for (let j = 0; j < p; j++) s -= W[r][j] * beta[j]; ul[r] = s; }
      for (let r = 0; r < Q; r++) for (let j = 0; j < p; j++) { let s = 0; for (let i = 0; i < p; i++) s += W[r][i] * Phi[i][j]; wp[r][j] = s; }
      for (let r = 0; r < Q; r++) for (let c = 0; c <= r; c++) { let s = S[r][c]; for (let j = 0; j < p; j++) s -= wp[r][j] * W[c][j]; Pl[r][c] = Pl[c][r] = s; }
      const K = reml ? Pl : S;
      pars.forEach((pr, i) => { let sa = 0, sb = 0; for (let e = 0; e < pr.br.length; e++) { sa += K[pr.bc[e]][pr.br[e]]; sb += ul[pr.br[e]] * ul[pr.bc[e]]; } a[i] += sa; b[i] += sb; });
      ub[l] = ul; Pb[l] = Pl; WP[l] = wp;
    }
    const u = new Array(qz);
    for (let c = 0; c < qz; c++) u[c] = ub[blk.levelOf[c]][blk.posOf[c]];
    Object.assign(out, { a, b, u, Pb });
    if (level < 2) return out;
    const T = mat(nphi, nphi), U = mat(nphi, nphi), A = pars.map(() => mat(p, p)), R = pars.map(() => pars.map(() => mat(p, p))), h = pars.map(() => new Array(p).fill(0));
    for (let l = 0; l < nl; l++) {
      const W = Wb[l], S = Sb[l], ul = ub[l];
      // E_i W (Q x p), E_i u (Q), S E_j W (Q x p), S E_j u (Q); entries of each D_i come in symmetric pairs
      const EW = pars.map(pr => { const o = mat(Q, p); for (let e = 0; e < pr.br.length; e++) { const oc = o[pr.bc[e]], wr = W[pr.br[e]]; for (let x = 0; x < p; x++) oc[x] += wr[x]; } return o; });
      const Eu = pars.map(pr => { const o = new Array(Q).fill(0); for (let e = 0; e < pr.br.length; e++) o[pr.bc[e]] += ul[pr.br[e]]; return o; });
      const SEW = EW.map(o => S.map(row => { const v = new Array(p).fill(0); for (let c = 0; c < Q; c++) { const rc = row[c], oc = o[c]; if (rc !== 0) for (let x = 0; x < p; x++) v[x] += rc * oc[x]; } return v; }));
      const SEu = Eu.map(o => S.map(row => dot(row, o)));
      for (let i = 0; i < nphi; i++) {
        const Ei = EW[i], Eui = Eu[i], Ai = A[i], hi = h[i];
        for (let c = 0; c < Q; c++) { const ec = Ei[c], wc = W[c]; for (let x = 0; x < p; x++) { const v = ec[x]; if (v === 0) continue; for (let y = 0; y < p; y++) Ai[x][y] += v * wc[y]; } }
        for (let c = 0; c < Q; c++) { const ec = Ei[c], uc = ul[c]; for (let x = 0; x < p; x++) hi[x] += ec[x] * uc; }
        const ri = pars[i].br, ci = pars[i].bc;
        for (let j = 0; j <= i; j++) {
          const rj = pars[j].br, cj = pars[j].bc; let t = 0;
          for (let e = 0; e < ri.length; e++) { const Se = S[ci[e]], Kr = ri[e]; for (let f = 0; f < rj.length; f++) t += Se[rj[f]] * S[cj[f]][Kr]; }
          T[i][j] += t; U[i][j] += dot(Eui, SEu[j]);
        }
        for (let j = 0; j < nphi; j++) {
          const Rij = R[i][j], Sj = SEW[j];
          for (let c = 0; c < Q; c++) { const ec = Ei[c], sc = Sj[c]; for (let x = 0; x < p; x++) { const v = ec[x]; if (v === 0) continue; const Rx = Rij[x]; for (let y = 0; y < p; y++) Rx[y] += v * sc[y]; } }
        }
      }
    }
    const trPhi = M => { let s = 0; for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) s += Phi[x][y] * M[y][x]; return s; };
    const PA = A.map(Ai => mul(Phi, Ai));
    for (let i = 0; i < nphi; i++) for (let j = 0; j <= i; j++) {
      const hp = Phi.map(r => dot(r, h[j]));
      U[i][j] -= dot(h[i], hp);
      if (reml) T[i][j] += -trPhi(R[j][i]) - trPhi(R[i][j]) + trProd(PA[i], PA[j]);
      T[j][i] = T[i][j]; U[j][i] = U[i][j];
    }
    Object.assign(out, { T, U, krP: A.map(Ai => Ai.map(r => r.map(v => -v))), krQ: R });
    return out;
  }

  // Crossed or nested terms with the sparse factor of M = sigma^2 I + G'AG (A = Z'Z held as node blocks).
  // Level 0 needs the factor and one solve per column of [X y]. Level 1 avoids Z'V^-1 Z: with
  // Y = M^-1 G'Z'[X y], Z'V^-1 [X y] = (Z'[X y] - A G Y) / sigma^2, G'Z'V^-1 X = Y[:, X] and
  // Z'V^-1 Z G = A G M^-1, whose diagonal blocks need M^-1 only on the pattern of A (selected inverse).
  // The gradient in psi is then 2 sum over levels of (K G)[a][b] (K = Z'PZ or Z'V^-1 Z), returned as
  // Ja, Jb in place of a, b, which need K itself. Level 2 forms K one node's columns at a time
  // (one solve per random column) and accumulates T, U, a, b and the Kenward-Roger pieces from them.
  function coreSparse(st, psi, reml, level) {
    const { terms, pars, np, qz, p, n, sp } = st, nphi = np - 1, p1 = p + 1;
    const { sym, blocks, inc, nodeTerm, nodeLevel, nodeOff, pos, N, Cz, Cxx } = sp, cs = sym.colStart, sz = sp.size;
    const sigma = psi[np - 1], s2 = sigma * sigma;
    if (!(sigma > 0) || psi.some(v => !Number.isFinite(v))) return null;
    const G = terms.map(t => { const g = mat(t.q, t.q); for (let b = 0; b < t.q; b++) for (let a = b; a < t.q; a++) g[a][b] = psi[t.par[a][b]]; return g; });
    const Gof = v => G[nodeTerm[v]];
    const P = Array.from({ length: N }, (_, v) => new Float64Array(sym.h[v] * sym.size[v]));
    for (const bk of blocks) { // M block = G_hi' A G_lo (G lower triangular)
      const Ga = Gof(bk.hi), Gb = Gof(bk.lo), qa = bk.qa, qb = bk.qb, A = bk.vals, L = P[bk.pl], AG = new Float64Array(qa * qb);
      for (let r = 0; r < qa; r++) for (let y = 0; y < qb; y++) { let s = 0; for (let k = y; k < qb; k++) s += A[r * qb + k] * Gb[k][y]; AG[r * qb + y] = s; }
      for (let x = 0; x < qa; x++) for (let y = 0; y < qb; y++) { let s = 0; for (let r = x; r < qa; r++) s += Ga[r][x] * AG[r * qb + y]; L[(bk.off + x) * qb + y] += s; }
    }
    for (let v = 0; v < N; v++) { const q = sym.size[v]; for (let j = 0; j < q; j++) P[v][j * q + j] += s2; }
    if (!sparse.factor(sym, P)) return null;
    const logdetV = (n - qz) * Math.log(s2) + sparse.logdet(sym, P);
    const Bc = Array.from({ length: p1 }, () => new Float64Array(qz)); // G'Z'[X y], permuted order, by column
    for (let v = 0; v < N; v++) {
      const g = Gof(v), q = sz[v], o = nodeOff[v], c0 = cs[pos[v]];
      for (let a = 0; a < q; a++) for (let x = 0; x < p1; x++) { let s = 0; for (let r = a; r < q; r++) s += g[r][a] * Cz[o + r][x]; Bc[x][c0 + a] = s; }
    }
    const Wt = Bc.map(b => { sparse.fwd(sym, P, b); return b; }); // L^-1 G'Z'[X y]
    const Sx = mat(p1, p1);
    for (let x = 0; x < p1; x++) for (let y = 0; y <= x; y++) Sx[x][y] = Sx[y][x] = (Cxx[x][y] - dot(Wt[x], Wt[y])) / s2;
    const Sxx = mat(p, p);
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) Sxx[i][j] = Sx[i][j];
    const xi = spdInv(Sxx);
    if (!xi) return null;
    const Phi = xi.inv, beta = new Array(p);
    for (let j = 0; j < p; j++) { let s = 0; for (let i = 0; i < p; i++) s += Sx[p][i] * Phi[i][j]; beta[j] = s; }
    let yPy = Sx[p][p]; for (let j = 0; j < p; j++) yPy -= beta[j] * Sx[j][p];
    if (!(yPy > 0)) return null; // as in coreDense
    const dof = reml ? n - p : n;
    const out = { psi: psi.slice(), sigma, s2, G, Sxx, Phi, beta, yPy, dof, crit: logdetV + (reml ? xi.logdet : 0) + yPy + dof * LOG2PI };
    if (level < 1) return out;
    const Y = Wt.map(z => { const y = z.slice(); sparse.back(sym, P, y); return y; }); // M^-1 G'Z'[X y]
    const GY = mat(qz, p1);
    for (let v = 0; v < N; v++) {
      const g = Gof(v), q = sz[v], o = nodeOff[v], c0 = cs[pos[v]];
      for (let r = 0; r < q; r++) for (let x = 0; x < p1; x++) { let s = 0; for (let c = 0; c <= r; c++) s += g[r][c] * Y[x][c0 + c]; GY[o + r][x] = s; }
    }
    const W = Cz.map(r => r.slice()); // Z'V^-1 [X y]
    for (const bk of blocks) {
      const A = bk.vals, qa = bk.qa, qb = bk.qb, oa = nodeOff[bk.hi], ob = nodeOff[bk.lo], two = bk.hi !== bk.lo;
      for (let a = 0; a < qa; a++) for (let b = 0; b < qb; b++) {
        const v = A[a * qb + b]; if (v === 0) continue;
        const Wa = W[oa + a], Wb = W[ob + b], ga = GY[oa + a], gb = GY[ob + b];
        for (let x = 0; x < p1; x++) { Wa[x] -= v * gb[x]; if (two) Wb[x] -= v * ga[x]; }
      }
    }
    for (const r of W) for (let x = 0; x < p1; x++) r[x] /= s2;
    const u = W.map(r => { let s = r[p]; for (let j = 0; j < p; j++) s -= r[j] * beta[j]; return s; }); // Z'Py
    const Zi = sparse.selinv(sym, P);
    const KG = Array.from({ length: N }, (_, v) => new Float64Array(sz[v] * sz[v])); // diagonal blocks of K G
    for (const bk of blocks) {
      const A = bk.vals, qa = bk.qa, qb = bk.qb, Zb = Zi[bk.pl], off = bk.off, Ga = Gof(bk.hi), Gb = Gof(bk.lo);
      const zhl = (i, j) => Zb[(off + i) * qb + j]; // M^-1[hi i][lo j]
      const Ka = KG[bk.hi], AG = new Float64Array(qa * qb);
      for (let a = 0; a < qa; a++) for (let y = 0; y < qb; y++) { let s = 0; for (let k = y; k < qb; k++) s += A[a * qb + k] * Gb[k][y]; AG[a * qb + y] = s; }
      for (let a = 0; a < qa; a++) for (let c = 0; c < qa; c++) { let s = 0; for (let y = 0; y < qb; y++) s += AG[a * qb + y] * zhl(c, y); Ka[a * qa + c] += s; }
      if (bk.hi === bk.lo) continue;
      const Kb = KG[bk.lo], AtG = new Float64Array(qb * qa);
      for (let b = 0; b < qb; b++) for (let y = 0; y < qa; y++) { let s = 0; for (let r = y; r < qa; r++) s += A[r * qb + b] * Ga[r][y]; AtG[b * qa + y] = s; }
      for (let b = 0; b < qb; b++) for (let c = 0; c < qb; c++) { let s = 0; for (let y = 0; y < qa; y++) s += AtG[b * qa + y] * zhl(y, c); Kb[b * qb + c] += s; }
    }
    const Ja = new Array(nphi).fill(0), Jb = new Array(nphi).fill(0);
    let sumA = 0, sumB = 0;
    for (let v = 0; v < N; v++) {
      const k = nodeTerm[v], t = terms[k], g = G[k], q = t.q, o = nodeOff[v], c0 = cs[pos[v]], K = KG[v];
      if (reml) for (let a = 0; a < q; a++) { // - W Phi (G'W)'
        const wp = Phi.map(r => dot(r, W[o + a]));
        for (let c = 0; c < q; c++) { let s = 0; for (let y = 0; y < p; y++) s += wp[y] * Y[y][c0 + c]; K[a * q + c] -= s; }
      }
      const Gu = new Array(q);
      for (let b = 0; b < q; b++) { let s = 0; for (let r = b; r < q; r++) s += g[r][b] * u[o + r]; Gu[b] = s; sumB += s * s; }
      for (let b = 0; b < q; b++) for (let a = b; a < q; a++) { const j = t.par[a][b]; Ja[j] += 2 * K[a * q + b]; Jb[j] += 2 * u[o + a] * Gu[b]; }
      for (let x = 0; x < q; x++) for (let y = x; y < q; y++) sumA += g[y][x] * K[y * q + x];
    }
    Object.assign(out, { a: null, b: null, Ja, Jb, sumA, sumB, u });
    if (level < 2) return out;
    // ---- level 2: K by node columns ----
    const a = new Array(nphi).fill(0), b = new Array(nphi).fill(0), T = mat(nphi, nphi), U = mat(nphi, nphi);
    const Ap = pars.map(() => mat(p, p)), R = pars.map(() => pars.map(() => mat(p, p)));
    pars.forEach((pr, i) => { for (let e = 0; e < pr.r.length; e++) { const wr = W[pr.r[e]], wc = W[pr.c[e]]; b[i] += u[pr.r[e]] * u[pr.c[e]]; for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) Ap[i][x][y] += wr[x] * wc[y]; } });
    const { zperm, aPtr, aIdx, aVal, gPtr, gIdx } = sp, gVal = new Float64Array(gIdx.length);
    for (let v = 0; v < N; v++) { const g = Gof(v), q = sz[v], o = nodeOff[v]; for (let r = 0; r < q; r++) for (let c = 0; c <= r; c++) gVal[gPtr[o + r] + c] = g[r][c]; }
    // Only S = Z'V^-1 Z is formed by columns; Z'PZ = S - W Phi W' enters through rank-p corrections, as in coreBlock.
    const Dr = pars.map(pr => Int32Array.from(pr.r)), Dc = pars.map(pr => Int32Array.from(pr.c));
    const Sd = terms.map(() => []), Pd = terms.map(() => []);
    const rhs = new Float64Array(qz), GX = new Float64Array(qz);
    const parsOf = terms.map((_, k) => pars.map((pr, i) => (pr.k === k ? i : -1)).filter(i => i >= 0));
    const Su = mat(nphi, nphi); // (D_i u)' S (D_j u)
    for (let v = 0; v < N; v++) {
      const k = nodeTerm[v], l = nodeLevel[v], q = sz[v], o = nodeOff[v], Kml = [], KU = [], SKW = [];
      for (let c = 0; c < q; c++) {
        const col = o + c; // column col of A is its row (A symmetric); rhs = G' A[:, col], permuted
        rhs.fill(0);
        for (let e = aPtr[col]; e < aPtr[col + 1]; e++) { const r = aIdx[e], av = aVal[e]; for (let f = gPtr[r]; f < gPtr[r + 1]; f++) rhs[zperm[gIdx[f]]] += gVal[f] * av; }
        sparse.fwd(sym, P, rhs); sparse.back(sym, P, rhs);
        for (let r = 0; r < qz; r++) { let s = 0; for (let f = gPtr[r]; f < gPtr[r + 1]; f++) s += gVal[f] * rhs[zperm[gIdx[f]]]; GX[r] = s; }
        const km = new Float64Array(qz);
        for (let e = aPtr[col]; e < aPtr[col + 1]; e++) km[aIdx[e]] = aVal[e];
        for (let r = 0; r < qz; r++) { let s = km[r]; for (let e = aPtr[r]; e < aPtr[r + 1]; e++) s -= aVal[e] * GX[aIdx[e]]; km[r] = s / s2; }
        const ku = new Float64Array(nphi), skw = new Float64Array(nphi * p); // S col . D_j u ; S col . D_j W
        for (let j = 0; j < nphi; j++) {
          const rj = Dr[j], cj = Dc[j]; let su = 0;
          for (let f = 0; f < rj.length; f++) { const kr = km[rj[f]], wc = W[cj[f]]; su += kr * u[cj[f]]; for (let x = 0; x < p; x++) skw[j * p + x] += kr * wc[x]; }
          ku[j] = su;
        }
        Kml.push(km); KU.push(ku); SKW.push(skw);
      }
      const Sv = mat(q, q).map((row, x) => row.map((_, y) => Kml[y][o + x]));
      Sd[k][l] = Sv;
      Pd[k][l] = Sv.map((row, x) => row.map((val, y) => { let t = 0; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) t += W[o + x][i] * Phi[i][j] * W[o + y][j]; return val - t; }));
      for (const i of parsOf[k]) {
        const pr = pars[i], es = pr.a === pr.b ? [l] : [2 * l, 2 * l + 1];
        for (const e of es) {
          const re = pr.r[e], ce = pr.c[e], Kc = Kml[ce - o], Kr = Kml[re - o], wr = W[re];
          a[i] += Kc[re];
          for (let j = 0; j < nphi; j++) {
            const rj = Dr[j], cj = Dc[j], nf = rj.length; let t = 0;
            for (let f = 0; f < nf; f++) t += Kc[rj[f]] * Kr[cj[f]];
            T[i][j] += t; Su[i][j] += u[re] * KU[ce - o][j];
            const sk = SKW[ce - o], Rij = R[i][j];
            for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) Rij[x][y] += wr[x] * sk[j * p + y];
          }
        }
      }
    }
    // Kenward-Roger's Q_ij = W' D_i S D_j W is R; P_i = -A_i. Corrections for Z'PZ (REML kernel; U always):
    // tr(K D_i K D_j) = tr(S D_i S D_j) - tr(Phi R_ji) - tr(Phi R_ij) + tr(Phi A_i Phi A_j); u'D_i P D_j u = (D_i u)'S(D_j u) - h_i' Phi h_j.
    const h = pars.map(pr => { const o = new Array(p).fill(0); for (let e = 0; e < pr.r.length; e++) { const wr = W[pr.r[e]], uc = u[pr.c[e]]; for (let x = 0; x < p; x++) o[x] += wr[x] * uc; } return o; });
    const trPhi = M => { let s = 0; for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) s += Phi[x][y] * M[y][x]; return s; };
    const PA = Ap.map(Ai => mul(Phi, Ai));
    for (let i = 0; i < nphi; i++) {
      if (reml) a[i] -= trPhi(Ap[i]); // sum over entries of W[c] Phi W[r] = tr(Phi A_i)
      for (let j = 0; j < nphi; j++) { U[i][j] = Su[i][j] - dot(h[i], Phi.map(r => dot(r, h[j]))); if (reml) T[i][j] += -trPhi(R[j][i]) - trPhi(R[i][j]) + trProd(PA[i], PA[j]); }
    }
    for (let i = 0; i < nphi; i++) for (let j = 0; j < i; j++) { T[i][j] = T[j][i] = (T[i][j] + T[j][i]) / 2; U[i][j] = U[j][i] = (U[i][j] + U[j][i]) / 2; }
    Object.assign(out, { a, b, T, U, krP: Ap.map(Ai => Ai.map(r => r.map(v => -v))), krQ: R, Sd, Pd });
    return out;
  }

  // ---- criterion, gradient and Hessian at psi = (entries of G, sigma) ----
  // level 0: criterion; 1: + gradient; 2: + Hessian and expected information.
  function evaluate(st, psi, reml, level) {
    st.evals = (st.evals || 0) + 1;
    const out = st.blk ? coreBlock(st, psi, reml, level) : st.sp ? coreSparse(st, psi, reml, level) : coreDense(st, psi, reml, level);
    if (!out || level < 1) return out;
    const { terms, pars, np } = st, nphi = np - 1, { G, s2, sigma, a, b, yPy, dof } = out;
    const phi = new Array(np);
    let sumA = 0, sumB = 0;
    pars.forEach((pr, i) => {
      const g = G[pr.k]; let v = 0;
      for (let c = 0; c <= pr.b; c++) v += g[pr.a][c] * g[pr.b][c];
      phi[i] = v; if (a) { sumA += v * a[i]; sumB += v * b[i]; }
    });
    if (!a) { sumA = out.sumA; sumB = out.sumB; } // supernodal level 1: the sums and J'a, J'b come ready
    phi[nphi] = s2;
    const trA = (dof - sumA) / s2, yPPy = (yPy - sumB) / s2; // tr(P) or tr(V^-1); y'PPy
    const gphi = a ? a.map((v, i) => v - b[i]) : null; if (gphi) gphi.push(trA - yPPy);
    const J = mat(np, np); // d phi / d psi
    pars.forEach((pi, i) => pars.forEach((pj, j) => {
      if (pi.k !== pj.k) return;
      const g = G[pi.k];
      J[i][j] = (pi.a === pj.a ? g[pi.b][pj.b] : 0) + (pi.b === pj.a ? g[pi.a][pj.b] : 0);
    }));
    J[nphi][nphi] = 2 * sigma;
    const g = gphi ? psi.map((_, j) => { let s = 0; for (let i = 0; i < np; i++) s += J[i][j] * gphi[i]; return s; }) : [...out.Ja.map((v, j) => v - out.Jb[j]), 2 * sigma * (trA - yPPy)];
    Object.assign(out, { phi, gphi, J, g });
    if (level < 2) return out;
    const { T, U } = out;
    const tD = a.map((v, i) => (v - dot(phi.slice(0, nphi), T[i])) / s2); // tr(A G_i A)
    const cq = b.map((v, i) => (v - dot(phi.slice(0, nphi), U[i])) / s2); // y'P G_i P P y
    const trAA = (trA - dot(phi.slice(0, nphi), tD)) / s2, yPPPy = (yPPy - dot(phi.slice(0, nphi), cq)) / s2;
    const Hphi = mat(np, np), info = mat(np, np);
    for (let i = 0; i < nphi; i++) {
      for (let j = 0; j < nphi; j++) { Hphi[i][j] = -T[i][j] + 2 * U[i][j]; info[i][j] = T[i][j] / 2; }
      Hphi[i][nphi] = Hphi[nphi][i] = -tD[i] + 2 * cq[i]; info[i][nphi] = info[nphi][i] = tD[i] / 2;
    }
    Hphi[nphi][nphi] = -trAA + 2 * yPPPy; info[nphi][nphi] = trAA / 2;
    const H = mul(mul(J[0].map((_, j) => J.map(r => r[j])), Hphi), J);
    pars.forEach((pr, i) => { // second derivatives of Sigma_ab = sum_c G_ac G_bc
      const t = terms[pr.k];
      for (let c = 0; c <= pr.b; c++) {
        const j = t.par[pr.a][c], j2 = t.par[pr.b][c];
        if (j === j2) H[j][j] += 2 * gphi[i]; else { H[j][j2] += gphi[i]; H[j2][j] += gphi[i]; }
      }
    });
    H[nphi][nphi] += 2 * gphi[nphi];
    for (let i = 0; i < np; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i] = (H[i][j] + H[j][i]) / 2;
    Object.assign(out, { H, Hphi, info });
    return out;
  }
  const absolute = (st, reml, level) => psi => { const e = evaluate(st, psi, reml, level); return e && { f: e.crit, g: e.g, H: e.H, e }; };
  // The criterion with sigma profiled out, as a function of theta = G / sigma.
  const profiled = (st, reml) => theta => {
    const e = evaluate(st, [...theta, 1], reml, 1);
    if (!e) return null;
    const c2 = e.yPy / e.dof;
    if (!(c2 > 0)) return null;
    const g = e.a ? theta.map((_, j) => { let s = 0; for (let i = 0; i < st.np - 1; i++) s += e.J[i][j] * (e.a[i] - e.b[i] / c2); return s; }) : e.Ja.map((v, j) => v - e.Jb[j] / c2);
    return { f: e.crit - e.yPy + e.dof * Math.log(c2) + e.dof, g, sigma: Math.sqrt(c2) };
  };

  // ---- optimisers: projected BFGS, then Newton with the exact Hessian ----
  const freeSet = (x, g, lower, fixed) => x.map((_, i) => i).filter(i => !(fixed && fixed[i]) && !(x[i] <= lower[i] && g[i] >= 0));
  function bfgs(fn, x0, lower, fixed, maxit = 400) {
    let x = x0.slice(), cur = fn(x);
    if (!cur) return null;
    const n = x.length; let Hi = null, last = '', fresh = true;
    for (let it = 0; it < maxit; it++) {
      const free = freeSet(x, cur.g, lower, fixed);
      if (!free.length) break;
      let gmax = 0; for (const i of free) gmax = Math.max(gmax, Math.abs(cur.g[i]));
      if (gmax <= 1e-9 * (1 + Math.abs(cur.f))) break;
      if (free.join() !== last || !Hi) { Hi = eye(n); last = free.join(); fresh = true; }
      let d = new Array(n).fill(0), slope = 0;
      for (const i of free) for (const j of free) d[i] -= Hi[i][j] * cur.g[j];
      for (const i of free) slope += cur.g[i] * d[i];
      if (!(slope < 0)) { Hi = eye(n); fresh = true; d = d.map((_, i) => (free.includes(i) ? -cur.g[i] : 0)); }
      let t = 1;
      if (fresh) { let dm = 0, xm = 1; for (const i of free) { dm = Math.max(dm, Math.abs(d[i])); xm = Math.max(xm, Math.abs(x[i])); } t = Math.min(1, 0.5 * xm / dm); }
      let nx = null, xn = null;
      for (let k = 0; k < 60; k++, t *= 0.4) {
        xn = x.map((v, i) => Math.max(lower[i], v + t * d[i]));
        const dec = dot(cur.g, xn.map((v, i) => v - x[i]));
        const cand = dec < 0 ? fn(xn) : null;
        if (cand && cand.f <= cur.f + 1e-4 * dec) { nx = cand; break; }
      }
      if (!nx) break;
      const s = xn.map((v, i) => v - x[i]), y = nx.g.map((v, i) => (free.includes(i) ? v - cur.g[i] : 0));
      for (let i = 0; i < n; i++) if (!free.includes(i)) s[i] = 0;
      const sy = dot(s, y), yy = dot(y, y);
      if (sy > 1e-12 * Math.sqrt(dot(s, s) * yy)) {
        if (fresh) { Hi = eye(n).map(r => r.map(v => v * sy / yy)); fresh = false; }
        const Hy = Hi.map(r => dot(r, y)), k = (1 + dot(y, Hy) / sy) / sy;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Hi[i][j] += k * s[i] * s[j] - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
      }
      let rel = 0; for (let i = 0; i < n; i++) rel = Math.max(rel, Math.abs(s[i]) / (Math.abs(xn[i]) + 1e-8));
      x = xn; cur = nx;
      if (rel < 1e-13) break;
    }
    return { x, cur };
  }
  function newton(fn, x0, lower, fixed, maxit = 60) {
    let x = x0.slice(), cur = fn(x);
    if (!cur) return null;
    for (let it = 0; it < maxit; it++) {
      const free = freeSet(x, cur.g, lower, fixed), gfree = g => { let m = 0; for (const i of free) m = Math.max(m, Math.abs(g[i])); return m; };
      if (!free.length) break;
      let hmax = 1e-300; for (const i of free) hmax = Math.max(hmax, Math.abs(cur.H[i][i]));
      let mu = 0, moved = false, rel = 0, plain = false;
      for (let tries = 0; tries < 30 && !moved; tries++, mu = mu === 0 ? 1e-6 * hmax : mu * 10) {
        const inv = spdInv(free.map(i => free.map(j => cur.H[i][j] + (i === j ? mu : 0))));
        if (!inv) continue;
        const s = free.map((_, a) => -dot(inv.inv[a], free.map(j => cur.g[j])));
        for (let k = 0, t = 1; k < 12 && !moved; k++, t /= 3) {
          const xn = x.slice();
          free.forEach((i, a) => { xn[i] = Math.max(lower[i], x[i] + t * s[a]); });
          const nx = fn(xn);
          // Near the minimum the criterion's rounding (about 1e-12 relative: cross-products scaled by 1/sigma^2,
          // worst on small variances) hides a decrease the exact gradient still shows; a step that halves the
          // free gradient and rises by no more than that rounding is taken, so the stop does not hang on the
          // last bit of Math.log (Node and browsers differ there) or on the order of sums (block or dense).
          if (nx && (nx.f <= cur.f + 1e-13 * (1 + Math.abs(cur.f)) || (nx.f <= cur.f + 1e-11 * (1 + Math.abs(cur.f)) && gfree(nx.g) <= 0.5 * gfree(cur.g)))) {
            rel = 0; for (const i of free) rel = Math.max(rel, Math.abs(xn[i] - x[i]) / (Math.abs(x[i]) + 1e-8));
            plain = mu === 0 && k === 0; x = xn; cur = nx; moved = true;
          }
        }
      }
      if (!moved || rel < 1e-14 || (plain && rel < 1e-10)) break;
    }
    return { x, f: cur.f, g: cur.g, H: cur.H, e: cur.e };
  }
  // BFGS then Newton in (G, sigma), with `fixed` entries held.
  function solveAbs(st, reml, psi, lower, fixed) {
    const b = bfgs(absolute(st, reml, 1), psi, lower, fixed);
    return b && newton(absolute(st, reml, 2), b.x, lower, fixed);
  }
  const lowerOf = st => [...st.pars.map(pr => (pr.a === pr.b ? 0 : -Infinity)), 1e-150];

  function optimise(st, reml) {
    const { pars, np } = st, lower = lowerOf(st), fp = profiled(st, reml), runs = [];
    for (const s0 of [1, 0.2, 5]) {
      const r = bfgs(fp, pars.map(pr => (pr.a === pr.b ? s0 : 0)), lower.slice(0, np - 1));
      if (r) runs.push(r);
    }
    if (!runs.length) return null;
    runs.sort((x, y) => x.cur.f - y.cur.f);
    const best = runs[0], sig = best.cur.sigma, fa = absolute(st, reml, 2);
    let nw = newton(fa, [...best.x.map(v => v * sig), sig], lower);
    if (!nw) return null;
    const diag = pars.map((pr, j) => (pr.a === pr.b ? j : -1)).filter(j => j >= 0);
    for (let round = 0; round < 4; round++) {
      const psi = nw.x.slice(), sg = psi[np - 1]; let changed = false;
      for (const j of diag) {
        if (psi[j] > 0 && psi[j] < 1e-7 * sg) { psi[j] = 0; changed = true; } // a variance that is zero to rounding
        else if (psi[j] === 0 && nw.H[j][j] < -1e-8 * Math.abs(nw.f)) { psi[j] = 1e-2 * sg; changed = true; } // zero is not a minimum
      }
      if (!changed) break;
      nw = solveAbs(st, reml, psi, lower) || nw;
    }
    // The zero candidate of each single-effect term is always tried (the criterion can have two minima).
    for (const j of diag) {
      if (st.terms[pars[j].k].q !== 1 || nw.x[j] === 0) continue;
      const psi = nw.x.slice(); psi[j] = 0;
      const fixed = psi.map((_, i) => i === j), alt = solveAbs(st, reml, psi, lower, fixed);
      if (alt && alt.f < nw.f - 1e-9 * (1 + Math.abs(nw.f))) nw = newton(fa, alt.x, lower) || alt;
    }
    const fs = runs.map(r => r.cur.f);
    return { nw, starts: fs, startsAgree: fs[fs.length - 1] - fs[0] <= 1e-6 * (1 + Math.abs(fs[0])) };
  }

  // ---- Kenward-Roger pieces (REML): P_i, Q_ij, the adjusted covariance ----
  function krPieces(st, e) {
    const { pars, np, qz, p } = st, nphi = np - 1, S = e.S, Phi = e.Phi, phi = e.phi;
    const P = [], RS = [], Q = Array.from({ length: np }, () => new Array(np));
    if (e.krP) { e.krP.forEach(A => P.push(A)); for (let i = 0; i < nphi; i++) for (let j = 0; j < nphi; j++) Q[i][j] = e.krQ[i][j]; }
    else for (let i = 0; i < nphi; i++) {
      const { r, c } = pars[i], Pi = mat(p, p), rs = mat(p, qz);
      for (let f = 0; f < r.length; f++) for (let x = 0; x < p; x++) {
        const v = S[qz + x][r[f]], Sc = S[c[f]];
        for (let y = 0; y < p; y++) Pi[x][y] -= v * S[qz + y][c[f]];
        for (let k = 0; k < qz; k++) rs[x][k] += v * Sc[k];
      }
      P.push(Pi); RS.push(rs);
    }
    if (!e.krP) for (let i = 0; i < nphi; i++) for (let j = 0; j < nphi; j++) {
      const { r, c } = pars[j], q = mat(p, p);
      for (let f = 0; f < r.length; f++) for (let x = 0; x < p; x++) { const v = RS[i][x][c[f]]; for (let y = 0; y < p; y++) q[x][y] += v * S[qz + y][r[f]]; }
      Q[i][j] = q;
    }
    const lin = (terms, scale) => mat(p, p).map((row, x) => row.map((_, y) => { let s = 0; for (const [w, A] of terms) s += w * A[x][y]; return s * scale; }));
    const Sxx = e.Sxx || mat(p, p).map((row, x) => row.map((_, y) => S[qz + x][qz + y]));
    const Xv2 = lin([[1, Sxx], ...P.map((A, i) => [phi[i], A])], 1 / e.s2); // X' V^-2 X
    P.push(Xv2.map(r => r.map(v => -v)));
    for (let i = 0; i < nphi; i++) {
      Q[i][nphi] = lin([[-1, P[i]], ...Q[i].slice(0, nphi).map((A, j) => [-phi[j], A])], 1 / e.s2);
      Q[nphi][i] = Q[i][nphi][0].map((_, x) => Q[i][nphi].map(r => r[x]));
    }
    Q[nphi][nphi] = lin([[1, Xv2], ...Q.slice(0, nphi).map((row, i) => [-phi[i], row[nphi]])], 1 / e.s2);
    const wi = spdInv(e.info);
    if (!wi) return { P, failed: 'information-not-positive-definite' };
    const W = wi.inv, PhiP = P.map(A => mul(Phi, A)), mid = mat(p, p);
    for (let i = 0; i < np; i++) for (let j = 0; j < np; j++) {
      const PPP = mul(P[i], PhiP[j]);
      for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) mid[x][y] += W[i][j] * (Q[i][j][x][y] - PPP[x][y]);
    }
    const Lam = mul(mul(Phi, mid), Phi), PhiA = Phi.map((r, x) => r.map((v, y) => v + Lam[x][y] + Lam[y][x]));
    return { P, W, PhiA, failed: spdInv(PhiA) ? null : 'adjusted-covariance-not-positive-definite' };
  }
  // off: the part of each row's value that the response's offset carries, (c / s) x (row . w) on the caller's columns
  // (build, ty): L b* + off is the caller's L b over s, so the hypothesis tested is the caller's L b = 0.
  function krTest(I, L, off) {
    const { e, kr } = I, l = L.length, Phi = e.Phi;
    if (kr.failed) return { ok: false, reason: kr.failed };
    const Lt = L[0].map((_, j) => L.map(r => r[j])), Lb = L.map((r, i) => dot(r, e.beta) + off[i]);
    const mid = spdInv(mul(mul(L, Phi), Lt)), adj = spdInv(mul(mul(L, kr.PhiA), Lt));
    if (!mid || !adj) return { ok: false, reason: 'adjusted-covariance-not-positive-definite' };
    const Theta = mul(mul(Lt, mid.inv), L), TP = kr.P.map(A => mul(mul(mul(Theta, Phi), A), Phi)), t1 = TP.map(tr);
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
  // ---- Satterthwaite; Fai and Cornelius for several numerator df ----
  function satTest(I, L, off) {
    const { e, kr, A } = I, l = L.length, Phi = e.Phi, np = e.psi.length;
    if (!A) return { ok: false, reason: 'hessian-not-positive' };
    // Fai and Cornelius depends on the basis of the hypothesis: `test` hands over rows already made orthonormal
    // on the caller's coefficients (see there).
    const Lt = L[0].map((_, j) => L.map(r => r[j])), LPL = mul(mul(L, Phi), Lt);
    const nuOf = row => { // row: weights on the coefficients
      const w = Phi.map(r => dot(r, row)), v = dot(row, w);
      const gphi = kr.P.map(Pi => -dot(w, Pi.map(r => dot(r, w))));
      const g = e.psi.map((_, j) => { let s = 0; for (let i = 0; i < np; i++) s += e.J[i][j] * gphi[i]; return s; });
      return { v, nu: 2 * v * v / dot(g, A.map(r => dot(r, g))) };
    };
    let F, ddf;
    if (l === 1) { const r = nuOf(L[0]); F = (dot(L[0], e.beta) + off[0]) ** 2 / r.v; ddf = r.nu; }
    else {
      let eg; try { eg = la.eigSym(LPL.map((r, i) => r.map((v, j) => (v + LPL[j][i]) / 2))); } catch { return { ok: false, reason: 'contrast-not-estimable' }; }
      let E = 0; F = 0;
      for (let k = 0; k < l; k++) {
        const row = L[0].map((_, j) => { let s = 0; for (let i = 0; i < l; i++) s += eg.vectors[i][k] * L[i][j]; return s; });
        let rowOff = 0; for (let i = 0; i < l; i++) rowOff += eg.vectors[i][k] * off[i];
        const r = nuOf(row);
        if (!(r.nu > 2)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
        F += (dot(row, e.beta) + rowOff) ** 2 / eg.values[k] / l; E += r.nu / (r.nu - 2);
      }
      ddf = E > l ? 2 * E / (E - l) : NaN;
    }
    if (!Number.isFinite(ddf) || !(ddf > 0) || !Number.isFinite(F)) return { ok: false, reason: 'df-not-finite-or-not-positive' };
    return { ok: true, F, ndf: l, ddf, scale: 1, p: dist.fSf(F, l, ddf), ...(l > 1 ? { dfConvention: 'fai_cornelius_orthonormal_rows' } : {}) };
  }

  // ---- standardised slope columns back to the caller's (build, `standardise`): u = Ainv u* ----
  function ainvOf(t) {
    const A = eye(t.q);
    if (t.tf) t.tf.d.forEach((d, a) => { if (a === t.tf.i0) return; A[a][a] = 1 / d; if (t.tf.i0 >= 0) A[t.tf.i0][a] = -t.tf.c[a] / d; });
    return A;
  }
  // beta (the caller's columns) = T beta* : the standardised columns (tx), then the covariates centred before products (fx).
  const txOf = st => { const T = eye(st.p); if (st.tx) st.tx.d.forEach((d, j) => { if (j === st.tx.i0) return; T[j][j] = 1 / d; if (st.tx.i0 >= 0) T[st.tx.i0][j] = -st.tx.c[j] / d; }); return st.fx ? mul(st.fx.Binv, T) : T; };
  const untf = (t, M) => { if (!t.tf) return M; const A = ainvOf(t); return mul(mul(A, M), A[0].map((_, j) => A.map(r => r[j]))); };

  // ---- public: fit ----
  function fit(model, data) {
    const method = model && model.method != null ? model.method : 'REML';
    if (method !== 'REML' && method !== 'ML') bad('method must be "REML" or "ML"');
    const reml = method === 'REML', st0 = build(model, data);
    if (st0.refused) return st0.detail ? { ok: false, reason: st0.refused, detail: st0.detail } : { ok: false, reason: st0.refused, term: st0.term };
    const unid = identification(st0).problem; // decision of 19 November (mixed-7): refuse, REML and ML
    if (unid) return { ok: false, reason: 'random-term-not-identified', term: unid.parameters[0].label, detail: unid };
    // Fit, Kenward-Roger and Satterthwaite on standardised slope columns (build, `standardise`): V, the fixed
    // effects and their tests are the same model; the variances and BLUPs are mapped back below (untf).
    if (st0.yConstant) return { ok: false, reason: 'response-constant' }; // nothing to fit: every value of the response is the same
    const stS = build(model, data, undefined, true);
    if (stS.refused) return { ok: false, reason: stS.refused, detail: stS.detail };
    const st = stS.tx || stS.terms.some(t => t.tf) ? stS : st0;
    const opt = optimise(st, reml);
    if (!opt) return { ok: false, reason: 'no-convergence' };
    const e = evaluate(st, opt.nw.x, reml, 2);
    if (!e) return { ok: false, reason: 'no-convergence' };
    const { dm, n, p, pFull, keep, terms, pars, np } = st;
    const kr = krPieces(st, e);
    let A = null; // 2 H^-1 on the positive eigenvalues of the observed Hessian
    try {
      const eg = la.eigSym(e.H), top = Math.max(...eg.values.map(Math.abs));
      const pos = eg.values.map((v, k) => k).filter(k => eg.values[k] > 1e-8 * top);
      if (pos.length) A = mat(np, np).map((r, i) => r.map((_, j) => { let s = 0; for (const k of pos) s += 2 * eg.vectors[i][k] * eg.vectors[j][k] / eg.values[k]; return s; }));
    } catch { A = null; }
    const full = (v, fill = NaN) => { const out = new Array(pFull).fill(fill); keep.forEach((j, jj) => { out[j] = v[jj]; }); return out; };
    const fullM = Mx => { const out = mat(pFull, pFull).map(r => r.fill(NaN)); keep.forEach((j, a) => keep.forEach((k, b) => { out[j][k] = Mx[a][b]; })); return out; };
    // Back to the caller's units (head of the file): `to` multiplies by s^power and notes the first number a double
    // cannot hold (not finite, or below the smallest normal double though it is not zero); the fit is then refused.
    const ty = st.ty, sY = ty.s;
    let outside = null;
    const to = (v, power, what) => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v === 0) return v;
      let r = v; for (let k = 0; k < Math.abs(power); k++) r = power > 0 ? r * sY : r / sY;
      if ((!Number.isFinite(r) || Math.abs(r) < MIN_NORMAL) && outside === null) outside = what;
      return r;
    };
    const sigma = e.sigma, bvec = new Array(st.qz).fill(0), bvec0 = new Array(st.qz).fill(0), psi0 = e.psi.slice(), cov0 = [];
    const varcomp = terms.map((t, k) => {
      const g = e.G[k], covS = mul(g, g[0].map((_, j) => g.map(r => r[j]))), covU = untf(t, covS), sdU = covU.map((r, i) => Math.sqrt(Math.max(0, r[i])));
      const cov = covU.map(r => r.map(v => to(v, 2, 'variance of ' + t.label))), sd = sdU.map(v => to(v, 1, 'SD of ' + t.label));
      cov0.push(covU);
      for (let l = 0; l < t.levels.length; l++) for (let a = 0; a < t.q; a++) { let s = 0; for (let b = 0; b < t.q; b++) s += covS[a][b] * e.u[t.off + l * t.q + b]; bvec[t.off + l * t.q + a] = s; }
      const Ai = ainvOf(t), g0 = t.tf ? cholPsd(covU) : g;
      for (let l = 0; l < t.levels.length; l++) for (let a = 0; a < t.q; a++) { let s = 0; for (let b = 0; b < t.q; b++) s += Ai[a][b] * bvec[t.off + l * t.q + b]; bvec0[t.off + l * t.q + a] = s; }
      for (let b = 0; b < t.q; b++) for (let a = b; a < t.q; a++) psi0[t.par[a][b]] = g0[a][b];
      return {
        term: k, label: t.label, group: t.group.slice(), effects: t.effects.map(x => x.name), levels: t.levels.length, cov, sd,
        corr: covU.map((r, i) => r.map((v, j) => (sdU[i] > 0 && sdU[j] > 0 ? v / (sdU[i] * sdU[j]) : NaN))),
        theta: g0.map(r => r.map(v => v / sigma)),
        // singular: judged on the factor as fitted (standardised slope columns). A singular covariance is singular in any
        // columns, but in the caller's a covariate far from zero puts the correlation at -1 to rounding (x + 45,000
        // flagged a sound fit); a slope alone is judged against the SD of its covariate, not against its unit.
        zeroVariance: sdU.map(v => v === 0), singular: g.some((r, i) => r[i] / sigma < SINGULAR_TOL),
      };
    });
    const fitted = [], residuals = [];
    // Back to the caller's fixed columns (build, tx): beta = T beta*, covariances T C T', and the REML criterion
    // gains 2 sum(log d) from log|X'V^-1 X| (det T = 1 / prod d); the ML criterion has no such term.
    // The response likewise (build, ty): beta = s T beta* + c w, and the tests of fixed effects carry the offset in the
    // same way (test, `off`). The criterion gains 2 dof log s (the density of y against that of y*).
    const T = txOf(st), Tt = T[0].map((_, j) => T.map(r => r[j]));
    const beta = T.map(r => dot(r, e.beta)).map((v, j) => {
      const cw = ty.w ? ty.c * ty.w[j] : 0;
      if (cw === 0) return to(v, 1, 'coefficient');
      const r = v * sY + cw; if (!Number.isFinite(r)) outside = outside || 'coefficient';
      return r;
    });
    const sc2 = (Mx, what) => Mx.map(r => r.map(v => to(v, 2, what)));
    const PhiU = mul(mul(T, e.Phi), Tt), PhiAU = reml && kr.PhiA ? mul(mul(T, kr.PhiA), Tt) : null;
    const Phi0 = sc2(PhiU, 'covariance of the coefficients'), PhiA0 = PhiAU ? sc2(PhiAU, 'covariance of the coefficients') : null;
    const seOf = Mx => Mx.map((r, i) => to(Math.sqrt(r[i]), 1, 'standard error'));
    const crit0 = e.crit + (reml && st.tx ? 2 * st.tx.d.reduce((a, d) => a + Math.log(d), 0) : 0), crit = crit0 + 2 * e.dof * ty.logS;
    if (!Number.isFinite(crit)) outside = outside || 'criterion';
    for (let i = 0; i < n; i++) { // on the columns and response as fitted, then back: no digits lost to the offset
      let f = dot(st.xr(i), e.beta); const z = st.zrows[i];
      for (let k = 0; k < z.cols.length; k++) f += z.vals[k] * bvec[z.cols[k]];
      const fv = ty.c + to(f, 1, 'fitted value');
      if (!Number.isFinite(fv)) outside = outside || 'fitted value';
      fitted.push(fv); residuals.push(to(st.ys[i] - f, 1, 'residual'));
    }
    const out = {
      ok: true, method, n, p, names: dm.names.slice(), aliased: st.aliased.map(j => dm.names[j]),
      coefficients: full(beta), se: full(seOf(PhiU)), vcov: fullM(Phi0),
      seAdj: PhiA0 ? full(seOf(PhiAU)) : null, vcovAdj: PhiA0 ? fullM(PhiA0) : null,
      sigma2: to(e.s2, 2, 'residual variance'), sigma: to(sigma, 1, 'residual SD'), varcomp, singular: varcomp.some(v => v.singular),
      criterion: crit, logLik: -crit / 2, npar: p + np, dfResidual: n - p, fitted, residuals,
      // slow: dense, random-effect columns over 300 (400 levels took 4 to 6 s in Node 22); block: see SLOW_BLOCK (NOTES.md)
      size: st.sp ? { q: st.qz, levels: null, algebra: 'supernodal', factorEntries: st.sp.sym.nnz, work: SPARSE_WORK(st), slow: SLOW_SPARSE(st) }
        : { q: st.qz, levels: st.blk ? st.blk.nl : null, algebra: st.blk ? 'block' : 'dense', slow: st.blk ? SLOW_BLOCK(st) : st.qz > 300 },
      convergence: { evaluations: st.evals, starts: opt.starts.map(v => v + crit - e.crit), startsAgree: opt.startsAgree, gradient: to(Math.max(...freeSet(e.psi, e.g, lowerOf(st)).map(i => Math.abs(e.g[i])), 0), -1, 'gradient') },
    };
    if (!reml) { out.aic = crit + 2 * out.npar; out.bic = crit + Math.log(n) * out.npar; }
    if (outside !== null) return { ok: false, reason: 'result-outside-number-range', detail: { what: outside, scale: sY } };
    // st0 and psi0 (the factor of the mapped-back covariances): the caller's columns, for evaluate and profile; these,
    // cov0, crit0 and bvec stay in the units of the response as fitted (ty) and are put back where they are returned.
    INTERNAL.set(out, { st, e, kr, A, reml, model, data, bvec: bvec0, st0, psi0, cov0, crit0 });
    // One row per coefficient: t is the signed root of the 1-df F; SE and limits follow the df method used.
    out.tests = dm.names.map((name, j) => {
      if (!keep.includes(j) || !reml) return { name, ok: false, reason: reml ? 'aliased' : 'ml-fit' };
      const row = new Array(pFull).fill(0); row[j] = 1;
      const r = test(out, [row]);
      if (!r.ok) return { name, ...r };
      const se = r.method === 'kenward-roger' ? out.seAdj[j] : out.se[j], half = dist.tInv(0.975, r.ddf) * se;
      return { name, ok: true, estimate: out.coefficients[j], se, t: Math.sign(out.coefficients[j]) * Math.sqrt(r.F), df: r.ddf, p: r.p, lower: out.coefficients[j] - half, upper: out.coefficients[j] + half, method: r.method, fallback: r.fallback };
    });
    return out;
  }
  const internal = f => INTERNAL.get(f) || bad('this is not a fit made by mixed.fit');

  // F test of L b = 0. df: 'kenward-roger' (default; Satterthwaite only where it fails or the table
  // is over krLimit rows x random levels, with the reason) or 'satterthwaite' (asked for by name).
  function test(f, rows, opts = {}) {
    const I = internal(f), { st } = I;
    if (!I.reml) return { ok: false, reason: 'ml-fit' };
    if (!Array.isArray(rows) || !rows.length || rows.some(r => !r || r.length !== st.pFull)) bad('each row needs one weight per coefficient');
    if (rows.some(r => st.aliased.some(j => r[j] !== 0))) return { ok: false, reason: 'contrast-not-estimable' };
    const Lc = rows.map(r => st.keep.map(j => r[j])), L = mul(Lc, txOf(st)); // L b = L T b*
    const off = Lc.map(r => (st.ty.w ? st.ty.shift * dot(r, st.ty.w) : 0));
    if (!spdInv(mul(mul(L, I.e.Phi), L[0].map((_, j) => L.map(r => r[j]))))) return { ok: false, reason: 'contrast-not-estimable' };
    const want = opts.df || 'kenward-roger';
    if (want !== 'kenward-roger' && want !== 'satterthwaite') bad('df must be "kenward-roger" or "satterthwaite"');
    // Fai and Cornelius (several rows) depends on the basis of the hypothesis, so the rows are made orthonormal
    // first (modified Gram-Schmidt): the answer is then the same for every set of rows that states it. The rows are
    // orthonormal on the caller's coefficients, not on the internal (rescaled) ones, so unit rows on the coefficients
    // of a term give lmerTest's denominator df (engine-fix-2, 29 Nov 2026: was done on the internal columns).
    const s = () => {
      if (Lc.length === 1) return satTest(I, L, off);
      const C = Lc.map(r => r.slice()), Lo = L.map(r => r.slice()), offO = off.slice();
      for (let i = 0; i < C.length; i++) {
        for (let k = 0; k < i; k++) { const c = dot(C[i], C[k]); C[i] = C[i].map((v, j) => v - c * C[k][j]); Lo[i] = Lo[i].map((v, j) => v - c * Lo[k][j]); offO[i] -= c * offO[k]; }
        const nr = Math.sqrt(dot(C[i], C[i])); C[i] = C[i].map(v => v / nr); Lo[i] = Lo[i].map(v => v / nr); offO[i] /= nr;
      }
      return satTest(I, Lo, offO);
    };
    if (want === 'satterthwaite') { const r = s(); return r.ok ? { ...r, method: 'satterthwaite', fallback: null } : r; }
    const size = st.n * st.terms.reduce((a, t) => a + t.levels.length, 0);
    const k = opts.krLimit != null && size > opts.krLimit ? { ok: false, reason: 'table-over-size-limit' } : krTest(I, L, off);
    if (k.ok) return { ...k, method: 'kenward-roger', fallback: null };
    const r = s();
    if (r.ok) return { ...r, method: 'satterthwaite', fallback: { from: 'kenward-roger', reason: k.reason } };
    return { ok: false, reason: 'no-df', kenwardRoger: k.reason, satterthwaite: r.reason };
  }
  function anova(f, opts = {}) {
    const { st } = internal(f);
    return st.dm.terms.map(t => {
      const cols = t.columns.filter(j => st.keep.includes(j));
      if (!cols.length) return { term: t.label, ok: false, reason: 'aliased' };
      return { term: t.label, ...test(f, cols.map(j => { const r = new Array(st.pFull).fill(0); r[j] = 1; return r; }), opts) };
    });
  }
  // BLUPs: D Z'P y. condSd is conditional on the fixed effects (D - D Z'V^-1 Z D), predSd also
  // carries their uncertainty (D - D Z'P Z D).
  function ranef(f) {
    const { st, e, bvec } = internal(f);
    return st.terms.map((t, k) => {
      // On the standardised columns: Var = Sigma* - Sigma* K Sigma*, then mapped back (untf) as the variances are.
      const g = e.G[k], cov = mul(g, g[0].map((_, j) => g.map(r => r[j]))), sdOf = Kx => t.levels.map((_, l) => {
        const M = cov.map((r, a) => r.map((v, a2) => { let s = v; for (let b = 0; b < t.q; b++) for (let c = 0; c < t.q; c++) s -= cov[a][b] * (st.blk ? Kx[l][t.boff + b][t.boff + c] : st.sp ? Kx[k][l][b][c] : Kx[t.off + l * t.q + b][t.off + l * t.q + c]) * cov[c][a2]; return s; }));
        return untf(t, M).map((r, a) => Math.sqrt(Math.max(0, r[a])) * st.ty.s);
      });
      return { term: k, label: t.label, effects: t.effects.map(x => x.name), levels: t.levels.slice(), values: t.levels.map((_, l) => t.effects.map((_, a) => bvec[t.off + l * t.q + a] * st.ty.s)), condSd: sdOf(st.blk ? e.Sb : st.sp ? e.Sd : e.S), predSd: sdOf(st.blk ? e.Pb : st.sp ? e.Pd : e.Pm) };
    });
  }
  function compare(small, big) {
    const a = internal(small), b = internal(big);
    if (a.reml || b.reml) return { ok: false, reason: 'needs-ml-fits' };
    if (small.n !== big.n || !(big.npar > small.npar)) return { ok: false, reason: 'not-nested' };
    const chi2 = Math.max(0, small.criterion - big.criterion), df = big.npar - small.npar;
    // With the same fixed effects the test is of variances, which lie on a boundary: the P value is then conservative.
    return { ok: true, chi2, df, p: dist.chi2Sf(chi2, df), conservative: small.p === big.p };
  }
  function containmentDf(f, termIndex) {
    const { st } = internal(f), t = st.terms[termIndex];
    if (!t) bad('no such random term');
    const firstRow = new Array(t.levels.length).fill(-1), X = st.dm.X;
    const cols = st.keep.filter(j => { for (let i = 0; i < st.n; i++) { const l = t.index[i]; if (firstRow[l] < 0) firstRow[l] = i; } return X.every((r, i) => Math.abs(r[j] - X[firstRow[t.index[i]]][j]) <= 1e-12 * (1 + Math.abs(r[j]))); });
    if (!cols.length) return t.levels.length;
    const Mx = firstRow.map(i => cols.map(j => X[i][j])), norms = cols.map((_, c) => Math.sqrt(Mx.reduce((s, r) => s + r[c] * r[c], 0)) || 1);
    return t.levels.length - la.qr(Mx.map(r => r.map((v, c) => v / norms[c])), { tol: 1e-7 }).rank;
  }

  // ---- profile-likelihood limits of each variance (the criterion that was fitted) ----
  function cholPsd(Sg) {
    const q = Sg.length, Lm = mat(q, q);
    for (let j = 0; j < q; j++) {
      let d = Sg[j][j]; for (let c = 0; c < j; c++) d -= Lm[j][c] * Lm[j][c];
      if (d <= 1e-14 * Math.max(Sg[j][j], 1e-300)) continue;
      Lm[j][j] = Math.sqrt(d);
      for (let i = j + 1; i < q; i++) { let s = Sg[i][j]; for (let c = 0; c < j; c++) s -= Lm[i][c] * Lm[j][c]; Lm[i][j] = s / Lm[j][j]; }
    }
    return Lm;
  }
  function root(fn, a, fa, b, fb) { // Illinois; fa and fb have opposite signs
    let side = 0;
    for (let it = 0; it < 200; it++) {
      let c = (a * fb - b * fa) / (fb - fa);
      if (!(c > Math.min(a, b) && c < Math.max(a, b))) c = (a + b) / 2;
      const fc = fn(c);
      if (!Number.isFinite(fc)) return NaN;
      if (Math.abs(fc) < 1e-11 || Math.abs(b - a) <= 1e-12 * (Math.abs(a) + Math.abs(b))) return c;
      if (fc * fb > 0) { b = c; fb = fc; if (side === -1) fa /= 2; side = -1; } else { a = c; fa = fc; if (side === 1) fb /= 2; side = 1; }
    }
    return (a + b) / 2;
  }
  // The intercept of a term whose slopes were centred for the fit, as ONE parameter on the fitted columns (job
  // profile-rewrite). On the caller's columns that intercept is u0 = a'u*, a = (1, -c_e / d_e): its variance a'Sigma*a
  // is no single entry of the fitted factor, and refitting on the caller's columns (as before) is the badly conditioned
  // problem the centring was made to avoid. So the term's effects are turned by an orthogonal Q whose first column is
  // a / |a| (a Householder reflection): u* = Q v, Z*u* = (Z*Q) v. The model and its criterion are the same (an exact
  // linear reparametrisation), the columns stay as well conditioned as the fitted ones, and v0 = a'u* / |a|, so the
  // intercept's SD is |a| times the first diagonal of the factor of Cov(v): held fixed, it is the constraint
  // a'Sigma*a = s^2 with nothing else constrained. Returns the built model, the estimate there and the factor to the SD.
  function turned(I, k) {
    const t = I.st.terms[k], tf = t.tf, q = t.q, n = I.st.n;
    const a = t.effects.map((_, e) => (e === tf.i0 ? 1 : -tf.c[e] / tf.d[e])), na = Math.sqrt(dot(a, a));
    const w = a.map((v, e) => v / na - (e === 0 ? 1 : 0)), ww = dot(w, w);
    const Q = mat(q, q); for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) Q[i][j] = (i === j ? 1 : 0) - (ww > 0 ? 2 * w[i] * w[j] / ww : 0);
    const names = [], data = { ...I.data };
    for (let j = 0; j < q; j++) {
      let nm = '\u0000profile:' + j; while (nm in data) nm += '\u0000';
      const col = new Array(n);
      for (let i = 0; i < n; i++) { let v = 0; for (let e = 0; e < q; e++) v += Q[e][j] * (t.effects[e].x ? t.effects[e].x[i] : 1); col[i] = v; }
      names.push(nm); data[nm] = col;
    }
    const random = I.model.random.map((r, src) => (src === t.source ? { group: r.group, intercept: false, slopes: names } : r));
    const st = build({ ...I.model, random }, data, null, true);
    if (st.refused || st.np !== I.st.np || st.terms.length !== I.st.terms.length) return null;
    const d = st.terms[k].tf ? st.terms[k].tf.d : names.map(() => 1), g = I.e.G[k], cov = mul(g, g[0].map((_, j) => g.map(r => r[j])));
    const cv = mul(mul(Q[0].map((_, j) => Q.map(r => r[j])), cov), Q).map((r, i) => r.map((v, j) => v * d[i] * d[j])), Lm = cholPsd(cv);
    const psi = I.e.psi.slice();
    for (let b = 0; b < q; b++) for (let c = b; c < q; c++) psi[st.terms[k].par[c][b]] = Lm[c][b];
    return { st, psi, dS: d[0] / na };
  }
  // An inner fit of the profile counts only when it stopped at a minimum of the bounded problem (SDs >= 0), by the
  // Karush-Kuhn-Tucker conditions for bounds (Nocedal and Wright 2006, Numerical Optimization, 2nd ed., theorems 12.1
  // and 12.6; section 16.7): a parameter on its bound must have a gradient that does not point inside (it is then
  // left out, however large that gradient), and on the free parameters the Newton step would lower the criterion by
  // no more than 1e-9 (half g'H^-1 g, reduced Hessian positive definite), or, where that Hessian is not positive
  // definite, the gradient is zero to rounding. A variance at 0 or a correlation at +1 or -1 (the last diagonal of
  // the factor at 0) is such a minimum, not a failure; the caller first puts an SD below 1e-7 sigma on its bound.
  function settled(r, lower, fixed) {
    const free = freeSet(r.x, r.g, lower, fixed);
    if (!free.length) return true;
    const gf = free.map(i => r.g[i]), inv = spdInv(free.map(i => free.map(j => r.H[i][j])));
    if (!inv) return Math.max(...gf.map(Math.abs)) <= 1e-9 * (1 + Math.abs(r.f));
    const dec = 0.5 * dot(gf, inv.inv.map(row => dot(row, gf)));
    return dec >= 0 && dec <= 1e-9;
  }
  function profile(f, opts = {}) {
    const I = internal(f), level = opts.level != null ? opts.level : 0.95;
    if (!(level > 0 && level < 1)) bad('level must be between 0 and 1');
    const cut = dist.normInv((1 + level) / 2) ** 2, out = [];
    const targets = [];
    I.st0.terms.forEach((t, k) => t.effects.forEach((_, a) => targets.push({ term: k, effect: a })));
    targets.push({ residual: true });
    const sY = I.st.ty.s;
    for (const tg of targets) {
      let range = false;
      const sq = x => { const r = x * x; if (Number.isFinite(x) && x !== 0 && (!Number.isFinite(r) || r < MIN_NORMAL)) { range = true; return NaN; } return r; };
      // On the standardised columns (as fitted) when the target is one parameter there: the residual, any effect of a
      // term without tf, a slope (u_a = u*_a / d_a), an intercept whose slopes were only scaled. The intercept of a
      // term with centred slopes is another quantity there (the intercept at the slopes' mean): it is profiled on the
      // fitted columns too, turned so that it is one parameter (`turned`). For every row only inner
      // fits that stopped at a minimum count (`settled`), from more than one start (`rise`). `caution` when the covariate is far from 0 (|mean| / SD over 1e3, review mixed-8).
      const tf = tg.residual ? null : I.st.terms[tg.term].tf;
      const centredIntercept = !!tf && tg.effect === tf.i0 && tf.c.some(v => v !== 0);
      const tn = centredIntercept ? turned(I, tg.term) : null;
      const dS = tn ? tn.dS : tf && !centredIntercept ? tf.d[tg.effect] : 1;
      const moved = !tg.residual && tg.effect > 0 && !centredIntercept, st = tn ? tn.st : moved ? build(I.model, I.data, { term: tg.term, effect: tg.effect }, true) : I.st;
      const psiHat = tn ? tn.psi : I.e.psi.slice(), critRef = I.e.crit;
      if (moved) { // the same covariance with the target effect first
        const t = st.terms[tg.term], q = t.q, ord = [tg.effect, ...Array.from({ length: q }, (_, i) => i).filter(i => i !== tg.effect)];
        const g = I.e.G[tg.term], cov = mul(g, g[0].map((_, j) => g.map(r => r[j]))), Lm = cholPsd(ord.map(i => ord.map(j => cov[i][j])));
        for (let b = 0; b < q; b++) for (let a = b; a < q; a++) psiHat[t.par[a][b]] = Lm[a][b];
      }
      const j = tg.residual ? st.np - 1 : st.terms[tg.term].par[0][0], lower = lowerOf(st), fixed = psiHat.map((_, i) => i === j);
      // An SD that is zero to rounding is zero (review 4c): below 1e-7 sigma, as in optimise. The factor rebuilt by
      // `turned` or for a moved slope can leave 1e-37 where the fit has 0, and a search that multiplies up from
      // there never reaches the limit.
      if (!tg.residual && psiHat[j] < 1e-7 * psiHat[st.np - 1]) psiHat[j] = 0;
      const sHat = psiHat[j];
      // the other entries of the target's column of the factor: with the target they carry the signs of its correlations
      const tm = tg.residual ? null : st.terms[tg.term], col = tm ? Array.from({ length: tm.q - 1 }, (_, a) => tm.par[a + 1][0]) : [];
      let warm = psiHat, unsettled = false;
      // A start at zero for the free diagonals would hide a way off the boundary: nudge them. "Zero" is
      // zero to rounding (below 1e-7 sigma, as in optimise): a warm start can end a hair above 0 (1e-39 seen),
      // where the gradient vanishes too and the criterion, falling away from 0, would leave it stuck.
      const nudge = x => { st.pars.forEach((pr, i) => { if (i !== j && pr.a === pr.b && x[i] < 1e-7 * x[st.np - 1]) x[i] = 1e-3 * x[st.np - 1]; }); return x; };
      // One inner fit from one start, taken to the boundary where it belongs (review 4b): a free SD that ends below
      // 1e-7 sigma is put at 0 and the rest refitted; an SD at 0 where the criterion curves downwards is moved off;
      // a fit that stalled is restarted from where it stopped while that lowers the criterion. `ok`: it is settled.
      const inner = x0 => {
        let r = solveAbs(st, I.reml, nudge(x0), lower, fixed);
        for (let round = 0; r && round < 6; round++) {
          const psi = r.x.slice(), sg = psi[st.np - 1]; let changed = false;
          st.pars.forEach((pr, i) => {
            if (i === j || pr.a !== pr.b) return;
            if (psi[i] > 0 && psi[i] < 1e-7 * sg) { psi[i] = 0; changed = true; }
            else if (psi[i] === 0 && r.H[i][i] < -1e-8 * Math.abs(r.f)) { psi[i] = 1e-2 * sg; changed = true; }
          });
          if (!changed && (round >= 3 || settled(r, lower, fixed))) break;
          const nx = solveAbs(st, I.reml, psi, lower, fixed);
          if (!nx || (!changed && !(nx.f < r.f))) break;
          r = nx;
        }
        return r && { r, ok: settled(r, lower, fixed) };
      };
      const rise = s => { // the rise of the criterion with the SD held at s
        const at = x => { const y = x.slice(); y[j] = s; return y; };
        let best = null, low = Infinity; // the lowest settled fit; the lowest criterion of a fit that did not settle
        const take = x => { const c = inner(x); if (!c) return; if (c.ok) { if (!best || c.r.f < best.f) best = c.r; } else if (c.r.f < low) low = c.r.f; };
        const doubt = () => !best || low < best.f - 1e-9;
        // the first column of a term's factor below its diagonal carries the signs of its correlations with the first
        // effect: `flipOf` turns them; `edgeOf` puts each later effect wholly on the first one (correlation +1 or -1)
        const flipOf = (y, t) => { for (let a = 1; a < t.q; a++) y[t.par[a][0]] = -y[t.par[a][0]]; return y; };
        const edgeOf = (y, t, sign) => {
          for (let a = 1; a < t.q; a++) { let n2 = 0; for (let b = 0; b <= a; b++) n2 += y[t.par[a][b]] ** 2; for (let b = 1; b <= a; b++) y[t.par[a][b]] = 0; y[t.par[a][0]] = sign * Math.sqrt(n2); }
          return y;
        };
        if (tg.residual) {
          // The residual row (job residual-limits, second look F1). With the residual SD held away from its estimate
          // the variance it cannot hold goes to the random effects, and a term with two or more effects can take it
          // with the correlation near +1 or near -1: two minima or more, as for the other rows (review 4a), and the
          // one warm start that was used here took whichever it fell into. Now every point is fitted from the last
          // point AND from the estimate, each also with the correlation signs of every such term turned, one term at
          // a time; where a start has no sign to turn (its correlations are zero, as on a fit with every variance at
          // zero) the two signed starts (`edgeOf` after `nudge`) stand in. The lowest settled fit is the profile.
          const multi = st.terms.filter(t => t.q > 1);
          const from = x => {
            take(at(x));
            for (const t of multi) {
              const signed = Array.from({ length: t.q - 1 }, (_, a) => x[t.par[a + 1][0]]).some(v => v !== 0);
              if (signed) take(flipOf(at(x), t)); else { take(edgeOf(nudge(at(x)), t, 1)); take(edgeOf(nudge(at(x)), t, -1)); }
            }
          };
          from(warm);
          if (doubt() && warm !== psiHat) from(psiHat);
          if (doubt()) for (const t of multi) { take(edgeOf(nudge(at(warm)), t, 1)); take(edgeOf(nudge(at(warm)), t, -1)); }
          if (doubt()) { unsettled = true; return NaN; }
          warm = best.x;
          return best.f - critRef - cut;
        }
        // The inner problem can have several minima (review 4a: one with the correlation near +1, one near -1, and
        // the edges between), and the profile is the lowest. Every point is fitted from the last point AND from
        // the same start with the signs of the target's correlations turned. If no fit settled, or one that did not
        // settle lies lower than the best that did, the two edge starts (correlation exactly +1 and -1) and the two
        // from the estimate follow. A point counts only when the lowest fit found is a settled one: otherwise none.
        const flip = x => flipOf(at(x), tm), edge = sign => edgeOf(at(warm), tm, sign);
        take(at(warm)); if (col.length) take(flip(warm));
        if (doubt() && col.length) { take(edge(1)); take(edge(-1)); }
        if (doubt() && warm !== psiHat) { take(at(psiHat)); if (col.length) take(flip(psiHat)); }
        if (doubt()) { unsettled = true; return NaN; }
        warm = best.x;
        return best.f - critRef - cut;
      };
      const res = { term: tg.residual ? null : tg.term, label: tg.residual ? 'residual' : st.terms[tg.term].label, effect: tg.residual ? null : I.st0.terms[tg.term].effects[tg.effect].name, variance: sq(sHat / dS * sY), sd: sHat / dS * sY, level, criterion: I.reml ? 'REML' : 'ML', lowerAtZero: false, upperUnbounded: false };
      let lo = NaN, hi = NaN;
      if (sHat === 0) { lo = 0; res.lowerAtZero = true; }
      else if (!tg.residual) {
        const f0 = rise(0);
        if (f0 <= 0) { lo = 0; res.lowerAtZero = true; } else if (!Number.isFinite(f0)) lo = NaN; else { warm = psiHat; lo = root(rise, 0, f0, sHat, -cut); }
      } else {
        let s1 = sHat, f1 = -cut, s0, f0;
        for (let k = 0; k < 200; k++) { s0 = s1 * 0.8; f0 = rise(s0); if (!(f0 <= 0)) break; s1 = s0; f1 = f0; }
        lo = f0 > 0 ? root(rise, s0, f0, s1, f1) : NaN;
      }
      warm = psiHat;
      let s0 = sHat, f0 = -cut, s1 = sHat > 0 ? sHat : 0.05 * I.e.sigma, f1 = NaN;
      for (let k = 0; k < 200; k++) {
        s1 = k === 0 && sHat === 0 ? s1 : s1 * 1.5; f1 = rise(s1);
        if (!(f1 <= 0)) break;
        s0 = s1; f0 = f1;
      }
      if (f1 > 0) hi = root(rise, s0, f0, s1, f1); else if (f1 <= 0) { hi = Infinity; res.upperUnbounded = true; }
      lo = lo / dS * sY; hi = hi / dS * sY; // back to the caller's units (build, ty)
      // a limit that only fits which did not settle could give is not given: NaN, and said so
      if (unsettled) { if (Number.isNaN(lo)) res.lowerNotFound = true; if (Number.isNaN(hi)) res.upperNotFound = true; }
      if (centredIntercept && tf.c.some((c, a) => Math.abs(c) > 1e3 * tf.d[a])) res.caution = 'covariate-far-from-zero';
      // Review of mixed-offset, row 9: these limits come from refits on the caller's columns and are unsteady well before
      // that (day + 20, y x 7: upper limit 12% low against lme4). Until that profile is rewritten every one says so.
      if (centredIntercept) res.limitsCaution = 'centred-intercept-limits-unsteady';
      const varLo = sq(lo), varHi = sq(hi);
      if (range) res.outsideNumberRange = true; // a variance or limit that a double cannot hold: NaN, and said so
      out.push({ ...res, sdLower: lo, sdUpper: hi, lower: varLo, upper: varHi });
    }
    return out;
  }

  // The identification check alone: { ratio (per variance parameter, in theta order), minEigen, problem } or a refusal of build.
  function identify(model, data) { const st = build(model, data); return st.refused ? { ok: false, reason: st.refused } : { ok: true, ...identification(st) }; }
  // The criterion at psi = (entries of G, sigma) given in the units of the data, on the caller's columns. psi, sigma, s2,
  // G, phi, beta, Phi, crit, g and H come back in those units; the working pieces (a, b, u, T, U, info, ...) stay on
  // the response as fitted (build, ty).
  function evaluateAt(f, psi, level = 2) {
    const I = internal(f), st = I.st0, { s, c, logS, w } = st.ty, e = evaluate(st, psi.map(v => v / s), I.reml, level);
    if (!e) return e;
    const out = { ...e, psi: psi.slice(), sigma: e.sigma * s, s2: e.s2 * s * s, G: e.G.map(g => g.map(r => r.map(v => v * s))), crit: e.crit + 2 * e.dof * logS };
    const T = txOf(st), Tt = T[0].map((_, j) => T.map(r => r[j])); // st0: the covariates centred before products (fx), or none
    out.beta = T.map(r => dot(r, e.beta)).map((v, j) => v * s + (w ? c * w[j] : 0)); out.Phi = mul(mul(T, e.Phi), Tt).map(r => r.map(v => v * s * s));
    if (e.phi) out.phi = e.phi.map(v => v * s * s);
    if (e.g) out.g = e.g.map(v => v / s);
    if (e.H) out.H = e.H.map(r => r.map(v => v / s / s));
    return out;
  }
  return Object.freeze({ fit, test, anova, profile, ranef, compare, containmentDf, identify, evaluate: evaluateAt });
}
