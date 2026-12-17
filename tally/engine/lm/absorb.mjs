// Fixed effects absorbed by the within transformation (TA-G9-2, large panels).
// Clean-room, from the cited methods; checked against R numbers only.
//
// The model is given exactly as for the dummy path: the fixed-effect factors are main-effect
// terms of model.terms and options.fixedEffects names them. By the Frisch-Waugh-Lovell theorem
// the coefficients of the other columns, the residuals and (X'WX)^-1 of those columns are the
// same whether the fixed-effect dummies are fitted or every column (and y) is first replaced by
// its residual on the dummies (Frisch and Waugh 1933; Lovell 1963).
//   One factor: the residual is the column less its (weighted) level mean: exact, one pass.
//   Two or more: preconditioned conjugate gradients on the normal equations of the dummies (see
//   demean), until no weighted level mean of the residual exceeds tol x the column's largest
//   absolute value (default tol 1e-13; maxIter 10000 steps, `converged: false` past it).
// K and the classical df need the rank of the fixed-effect columns with the intercept:
//   one factor: L; two: L1 + L2 - (connected components of the bipartite level graph) (exact;
//   Abowd, Creecy and Kramarz 2002); three or more: exact rank of D'WD when the levels total at
//   most 1400, otherwise sum(L - 1) + 1 less the redundancy of the first two (as fixest), with
//   `rankExact: false`.
// method 'auto' (default) absorbs when the dummy design would hold more than AUTO_ELEMENTS
// values (used rows x columns); 'within' or 'dummies' forces one. 'dummies' is lm.fit on the
// full model, refused above the linear algebra cap (DUMMY_MAX_ELEMENTS) before any memory is taken.
// Robust errors (lm-7): robust.vcov takes these fits as the dummy fit (HC0 to HC4 with the dummy
// fit's leverage, CR0 to CR2), anova() gives classical type 2 and 3 tests, fit.fixef() the
// fixed-effect estimates (fixest::fixef convention). See feProjector and NOTES.md.
// No visible words here: reasons are codes for the words file.
import { createLm, designMatrix, RANK_TOL } from './lm.mjs';
import { completeCases } from './missing.mjs';

export const AUTO_ELEMENTS = 2 ** 16;      // dummies near 0.2 s there and O(n L^2) beyond; NOTES.md, timing table
export const DUMMY_MAX_ELEMENTS = 2 ** 21; // the linear algebra cap per matrix (linalg.mjs)
export const WITHIN_TOL = 1e-13;
export const WITHIN_MAX_ITER = 10000;
const DENSE_RANK_MAX = 1400;
export const PROJECTOR_MAX = 2 ** 22; // levels of the largest fixed effect x levels of the others

const bad = message => { throw new TypeError('absorb: ' + message); };
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const isMissing = v => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));

export function createAbsorb({ la, dist } = {}) {
  if (!la || typeof la.lstsq !== 'function') bad('needs the linear algebra module (la)');
  const lm = createLm({ la, dist });
  const pT = (t, df) => (dist && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN);

  // Factor codes on the used rows: { index: Int32Array, L, levels }.
  function codes(col, rows, name) {
    const map = new Map(), index = new Int32Array(rows.length);
    rows.forEach((r, i) => {
      const v = col[r];
      if (isMissing(v)) bad('the fixed effect "' + name + '" has a missing value (row ' + (r + 1) + ')');
      const key = String(v);
      if (!map.has(key)) map.set(key, map.size);
      index[i] = map.get(key);
    });
    return { index, L: map.size, levels: [...map.keys()] };
  }

  // Residuals of the columns (arrays over used rows) on the fixed-effect dummies D, weighted by w.
  // One factor: the column less its weighted level means (exact, one pass). Two or more: the
  // normal equations D'WD a = D'W v (consistent, singular when the factors share a constant) by
  // conjugate gradients with the Jacobi preconditioner, the level weight totals (Hestenes and
  // Stiefel 1952; for fixed effects Gaure 2013 and Correia 2017 note it beats alternating
  // projections on weakly connected designs; the preconditioned step is one sweep of level
  // means). The residual v - D a is kept. Stop when no weighted level mean of the residual (the
  // move a further sweep would make) exceeds tol x the largest absolute value of the column
  // after the first factor's means are removed.
  function demean(cols, fes, w, tol, maxIter) {
    const n = w.length, out = cols.map(c => Float64Array.from(c));
    const wsum = fes.map(f => { const s = new Float64Array(f.L); for (let i = 0; i < n; i++) s[f.index[i]] += w[i]; return s; });
    // z = M^-1 D'W r: the weighted level means of r, per factor.
    const means = r => fes.map((f, q) => {
      const m = new Float64Array(f.L);
      for (let i = 0; i < n; i++) m[f.index[i]] += w[i] * r[i];
      for (let l = 0; l < f.L; l++) m[l] = wsum[q][l] > 0 ? m[l] / wsum[q][l] : 0;
      return m;
    });
    const big = z => z.reduce((m, zf) => zf.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
    if (fes.length === 1) {
      out.forEach(v => { const [m] = means(v); for (let i = 0; i < n; i++) v[i] -= m[fes[0].index[i]]; });
      return { cols: out, iterations: 1, converged: true };
    }
    let iterations = 0, converged = true;
    out.forEach(r => {
      { const [m] = means(r); for (let i = 0; i < n; i++) r[i] -= m[fes[0].index[i]]; }
      const scale = r.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      let it = 1;
      if (!(scale > 0)) { iterations = Math.max(iterations, it); return; }
      // g'z with g = D'W r = wsum * z.
      const gz = z => z.reduce((s, zf, q) => { let t = 0; for (let l = 0; l < zf.length; l++) t += wsum[q][l] * zf[l] * zf[l]; return s + t; }, 0);
      let z = means(r), rho = gz(z), pdir = z.map(zf => Float64Array.from(zf));
      const qv = new Float64Array(n);
      while (big(z) > tol * scale) {
        if (it >= maxIter) { converged = false; break; }
        it++;
        qv.fill(0);
        fes.forEach((f, q) => { const pf = pdir[q]; for (let i = 0; i < n; i++) qv[i] += pf[f.index[i]]; });
        let qWq = 0; for (let i = 0; i < n; i++) qWq += w[i] * qv[i] * qv[i];
        if (!(qWq > 0)) { converged = false; break; } // cannot happen in exact arithmetic while z is not 0
        const alpha = rho / qWq;
        for (let i = 0; i < n; i++) r[i] -= alpha * qv[i];
        z = means(r);
        const rhoNew = gz(z), beta = rhoNew / rho;
        rho = rhoNew;
        pdir = pdir.map((pf, q) => { const zf = z[q]; for (let l = 0; l < pf.length; l++) pf[l] = zf[l] + beta * pf[l]; return pf; });
      }
      iterations = Math.max(iterations, it);
    });
    return { cols: out, iterations, converged };
  }

  // Rank of the fixed-effect dummies (with the intercept, which they span).
  function feRank(fes, w) {
    if (fes.length === 1) return { rank: fes[0].L, exact: true, components: 1 };
    const components = (a, b) => {
      const parent = Int32Array.from({ length: a.L + b.L }, (_, i) => i);
      const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
      for (let i = 0; i < w.length; i++) { const r1 = find(a.index[i]), r2 = find(a.L + b.index[i]); if (r1 !== r2) parent[r1] = r2; }
      let c = 0;
      for (let i = 0; i < a.L + b.L; i++) if (find(i) === i) c++;
      return c;
    };
    if (fes.length === 2) { const c = components(fes[0], fes[1]); return { rank: fes[0].L + fes[1].L - c, exact: true, components: c }; }
    const total = fes.reduce((s, f) => s + f.L, 0);
    if (total <= DENSE_RANK_MAX) {
      // D'WD, scaled to unit diagonal, then the pivoted QR at the lm tolerance.
      const off = []; let o = 0; for (const f of fes) { off.push(o); o += f.L; }
      const G = Array.from({ length: total }, () => new Array(total).fill(0));
      for (let i = 0; i < w.length; i++) {
        const idx = fes.map((f, q) => off[q] + f.index[i]);
        for (const a of idx) for (const b of idx) G[a][b] += w[i];
      }
      const dg = G.map((r, a) => Math.sqrt(r[a]));
      const Gs = G.map((r, a) => r.map((v, b) => v / (dg[a] * dg[b])));
      return { rank: la.qr(Gs, { tol: RANK_TOL }).rank, exact: true, components: null };
    }
    const c = components(fes[0], fes[1]);
    return { rank: fes.reduce((s, f) => s + f.L - 1, 0) + 1 - (c - 1), exact: false, components: c };
  }


  // The projection onto the weighted fixed-effect dummies, P_D = sqrt(W) D (D'WD)^+ D' sqrt(W), on
  // the used rows; with P_X~ of the demeaned columns it gives the dummy fit's hat matrix
  // H = P_D + P_X~ (Frisch-Waugh-Lovell), needed for the leverage (HC2 to HC4) and CR2.
  // The fixed effect with most levels (F1, level weight totals W1) is taken exactly; the other
  // factors' columns R (LR in all) through the Schur complement S = R'WR - C' W1^-1 C, C = D1'WR:
  //   P_D[i][j] = sqrt(w_i w_j) ( [a_i = a_j] / W1(a_i) + r_i' S^+ r_j ),  r_i = R_i - C_(a_i) / W1(a_i)
  // (block inverse of D'WD; S^+ by eigenvectors, with as many zero eigenvalues as the rank of the
  // dummies implies when that rank is exact, else those at or below 1e-10 x the largest).
  // Not available (reason code) when LR exceeds DENSE_RANK_MAX or L1 x LR exceeds PROJECTOR_MAX.
  function feProjector(fes, w, rFe, rankExact) {
    const n = w.length, big = fes.reduce((b, f, q) => (f.L > fes[b].L ? q : b), 0);
    const F1 = fes[big], rest = fes.filter((_, q) => q !== big);
    const LR = rest.reduce((s, f) => s + f.L, 0), L1 = F1.L;
    if (LR > DENSE_RANK_MAX || L1 * LR > PROJECTOR_MAX) return { available: false, reason: 'leverage-too-large' };
    const a = F1.index, W1 = new Float64Array(L1);
    for (let i = 0; i < n; i++) W1[a[i]] += w[i];
    const offs = []; { let o = 0; for (const f of rest) { offs.push(o); o += f.L; } }
    const Ri = i => rest.map((f, q) => offs[q] + f.index[i]);
    // C rows (per level of F1, length LR) and S.
    const C = Array.from({ length: L1 }, () => new Float64Array(LR));
    const S = Array.from({ length: LR }, () => new Array(LR).fill(0));
    for (let i = 0; i < n; i++) {
      const r = Ri(i);
      for (const b of r) { C[a[i]][b] += w[i]; for (const c of r) S[b][c] += w[i]; }
    }
    for (let l = 0; l < L1; l++) {
      const c = C[l], inv = W1[l] > 0 ? 1 / W1[l] : 0;
      for (let b = 0; b < LR; b++) if (c[b] !== 0) for (let d = 0; d < LR; d++) if (c[d] !== 0) S[b][d] -= c[b] * c[d] * inv;
    }
    let Sp = [], V = [];
    if (LR > 0) {
      const { values, vectors } = la.eigSym(S.map((row, i) => row.map((v, j) => (v + S[j][i]) / 2)));
      const order = values.map((v, i) => i).sort((x, y) => values[x] - values[y]);
      const max = Math.max(0, ...values);
      const zero = new Set(rankExact ? order.slice(0, LR - (rFe - L1)) : order.filter(i => !(values[i] > 1e-10 * max)));
      Sp = Array.from({ length: LR }, () => new Float64Array(LR));
      for (let e = 0; e < LR; e++) {
        if (zero.has(e)) continue;
        const f = 1 / values[e];
        for (let i = 0; i < LR; i++) { const vi = f * vectors[i][e]; if (vi !== 0) for (let j = 0; j < LR; j++) Sp[i][j] += vi * vectors[j][e]; }
      }
      // v_l = S^+ C_l / W1(l), and C_l' S^+ C_l / W1(l)^2.
      V = C.map((c, l) => {
        const v = new Float64Array(LR), inv = W1[l] > 0 ? 1 / W1[l] : 0;
        for (let b = 0; b < LR; b++) if (c[b] !== 0) { const cb = c[b] * inv; for (let d = 0; d < LR; d++) v[d] += Sp[d][b] * cb; }
        return v;
      });
    }
    const cv = (l, m) => { const c = C[l], v = V[m]; let s = 0; for (let b = 0; b < LR; b++) if (c[b] !== 0) s += c[b] * v[b]; return W1[l] > 0 ? s / W1[l] : 0; };
    const ri = Array.from({ length: n }, (_, i) => Ri(i));
    const pair = (i, j) => {
      let s = a[i] === a[j] ? 1 / W1[a[i]] : 0;
      if (LR > 0) {
        const r = ri[i], t = ri[j];
        for (const b of r) for (const c of t) s += Sp[b][c];
        for (const b of r) s -= V[a[j]][b];
        for (const c of t) s -= V[a[i]][c];
        s += cv(a[i], a[j]);
      }
      return Math.sqrt(w[i] * w[j]) * s;
    };
    // Factored form for the CR2 df: P_D = U U' with the rows of U given by a level of F1
    // (sqrt(w_i / W1(a_i))) and the dense part sqrt(w_i) (S^+)^(1/2) r_i.
    let half = null;
    const dense = i => {
      if (LR === 0) return new Float64Array(0);
      if (!half) {
        const { values, vectors } = la.eigSym(Sp.map(row => Array.from(row)));
        const max = Math.max(0, ...values);
        half = Array.from({ length: LR }, () => new Float64Array(LR));
        values.forEach((v, e) => { if (v > 1e-12 * max) { const f = Math.sqrt(v); for (let x = 0; x < LR; x++) for (let y = 0; y < LR; y++) half[x][y] += f * vectors[x][e] * vectors[y][e]; } });
      }
      const r = new Float64Array(LR), inv = W1[a[i]] > 0 ? 1 / W1[a[i]] : 0;
      for (let b = 0; b < LR; b++) r[b] = -C[a[i]][b] * inv;
      for (const b of ri[i]) r[b] += 1;
      const out = new Float64Array(LR), sw = Math.sqrt(w[i]);
      for (let x = 0; x < LR; x++) { let s = 0; for (let b = 0; b < LR; b++) s += half[x][b] * r[b]; out[x] = sw * s; }
      return out;
    };
    return { available: true, reason: null, n, LR, level: i => a[i], levelWeight: i => Math.sqrt(w[i] / W1[a[i]]), dense, pair, h: Float64Array.from({ length: n }, (_, i) => pair(i, i)) };
  }

  function fit(model, data, options = {}) {
    const fe = options.fixedEffects;
    if (!Array.isArray(fe) || fe.length === 0) bad('fixedEffects must list at least one term label');
    if (new Set(fe).size !== fe.length) bad('a fixed effect is named twice');
    const method = options.method ?? 'auto';
    if (!['auto', 'within', 'dummies'].includes(method)) bad("method must be 'auto', 'within' or 'dummies'");
    if (!model || !Array.isArray(model.terms)) bad('a model with terms is needed');
    for (const label of fe) {
      if (!model.terms.includes(label)) bad('fixedEffects names "' + label + '", which is not a term of the model');
      if (label.includes(':')) bad('fixed effect "' + label + '" must be a factor main effect');
    }
    const feSet = new Set(fe);
    for (const t of model.terms) if (!feSet.has(t) && t.split(':').some(v => feSet.has(v))) bad('the term "' + t + '" contains a fixed effect; fit it with method: \'dummies\'');

    // Missing values exactly as lm.fit (complete cases over the whole model).
    let missing = null;
    const rule = model.missing ?? 'refuse';
    if (rule !== 'refuse' && rule !== 'drop') bad('missing must be "refuse" or "drop"');
    if (rule === 'drop') {
      const cc = completeCases(model, data);
      missing = { rule, rows: cc.rows, dropped: cc.dropped, nDropped: cc.dropped.length, nOriginal: cc.nOriginal, levelsLost: cc.levelsLost };
      model = cc.model; data = cc.data;
    }
    const regTerms = model.terms.filter(t => !feSet.has(t));
    // Coding of the other factors as in the full model: with no intercept the first factor main
    // effect in term order takes one indicator per level (lm.mjs); when that is a fixed effect the
    // others are coded as with an intercept.
    const isFactorTerm = t => !t.includes(':') && (feSet.has(t) || (model.factors && model.factors[t] != null && model.factors[t] !== false)
      || Array.prototype.some.call(data[t] ?? [], v => typeof v === 'string'));
    const firstFactor = model.terms.find(isFactorTerm);
    const icpt = model.intercept !== false || feSet.has(firstFactor);
    const rd = designMatrix({ ...model, terms: regTerms, intercept: icpt || regTerms.length === 0, missing: undefined }, data);
    const n = rd.n, w = rd.w;
    const rows = []; for (let i = 0; i < n; i++) if (!w || w[i] > 0) rows.push(i);
    const nUsed = rows.length, ww = Float64Array.from(rows, i => (w ? w[i] : 1));
    const fes = fe.map(label => ({ label, ...codes(data[label], rows, label) }));
    const off = rd.intercept ? 1 : 0, p = rd.p - off;
    const names = rd.names.slice(off), assign = rd.assign.slice(off);
    const terms = rd.terms.map(t => ({ label: t.label, vars: t.vars, columns: t.columns.map(j => j - off) }));
    const fullCols = 1 + p + fes.reduce((s, f) => s + f.L, 0);
    let chosen = method;
    if (method === 'auto') chosen = nUsed * fullCols > AUTO_ELEMENTS ? 'within' : 'dummies';
    // No intercept and a factor before the fixed effect: the model asks for one coefficient per level of that factor
    // (lm.mjs), which the within path cannot give (after demeaning it finds differences from the last level and
    // NaN). 'auto' takes the dummy fit; 'within' is refused.
    const levelMeans = model.intercept === false && firstFactor != null && !feSet.has(firstFactor);
    if (levelMeans) {
      if (method === 'within') bad("with no intercept and the factor \"" + firstFactor + "\" before the fixed effect, its level means need method: 'dummies'");
      chosen = 'dummies';
    }
    const dummies = more => {
      // The two messages agree: where 'within' is refused above, the cap message does not send the caller back to it.
      if (rd.n * fullCols > DUMMY_MAX_ELEMENTS) bad('the dummy design (' + rd.n + ' rows x ' + fullCols + ' columns) is above the linear algebra cap; ' + (levelMeans ? 'the level means of "' + firstFactor + '" with no intercept need the dummy design, so fit with an intercept (then method: \'within\' works)' : 'use method: \'within\''));
      // Fixed effects are factors on both paths, numeric codes too.
      const factors = { ...(model.factors || {}) };
      for (const l of fe) if (factors[l] == null || factors[l] === false) factors[l] = true;
      const f = lm.fit({ ...model, factors, missing: undefined }, data);
      if (missing) f.missing = missing;
      f.absorption = { method: 'dummies', fixedEffects: fe.slice(), chosenBy: method, ...more };
      return f;
    };
    if (chosen === 'dummies') return dummies({});

    // Within: demean y and every column on the used rows (unweighted values; weights in the means).
    const tol = options.tol ?? WITHIN_TOL, maxIter = options.maxIter ?? WITHIN_MAX_ITER;
    const raw = [Float64Array.from(rows, i => rd.y[i]), ...names.map((_, j) => Float64Array.from(rows, i => rd.X[i][j + off]))];
    const dm = demean(raw, fes, ww, tol, maxIter);
    const sw = Float64Array.from(ww, Math.sqrt);
    const wcol = c => Float64Array.from(c, (v, i) => v * sw[i]);
    const yt = wcol(dm.cols[0]), Xt = dm.cols.slice(1).map(wcol), Xr = raw.slice(1).map(wcol);
    let iterations = dm.iterations, converged = dm.converged;

    // Classify the columns left to right as the dummy path does (lm.fit keeps a column unless it
    // is in the span of the columns before it, fixed-effect dummies before it included; robust's
    // feInfo then takes the kept ones): with S_j the fixed effects before column j in term order
    // (and the constant when the model spans it),
    //   in the span of S_j and the earlier non-aliased columns: aliased;
    //   otherwise, residual on all the fixed effects ~ 0: reported as absorbed (collinear);
    //   in the span of all the fixed effects and the earlier kept columns: the estimates are not
    //     identified (refused in robust.vcov, 'collinear-with-fixed-effects', as the dummy path).
    const constant = { label: '(constant)', index: new Int32Array(nUsed), L: 1 };
    const feOrder = fe.map(l => model.terms.indexOf(l));
    const termIndex = j => model.terms.indexOf(rd.terms[assign[j]].label);
    const prefix = j => fes.filter((_, q) => feOrder[q] < termIndex(j));
    const bySet = new Map(); // number of fixed effects before -> demeaned weighted columns
    // The fixed effects before a column are always the m earliest in term order: cache by m.
    const colsFor = set => {
      const m = set.length;
      if (m === fes.length) return Xt;
      if (!bySet.has(m)) {
        const use = m > 0 ? set : (model.intercept !== false ? [constant] : []);
        if (use.length === 0) bySet.set(m, Xr);
        else {
          const r = demean(raw.slice(1), use, ww, tol, maxIter);
          iterations = Math.max(iterations, r.iterations); converged = converged && r.converged;
          bySet.set(m, r.cols.map(wcol));
        }
      }
      return bySet.get(m);
    };
    const reduce = (v, basis) => { v = Float64Array.from(v); for (let pass = 0; pass < 2; pass++) for (const q of basis) { const c = dot(q, v); for (let i = 0; i < v.length; i++) v[i] -= c * q[i]; } return v; };
    const status = new Array(p).fill('kept'), collinear = [], jointly = [], basisW = [], bases = new Map();
    for (let j = 0; j < p; j++) {
      const n0 = Math.sqrt(dot(Xr[j], Xr[j]));
      if (!(n0 > 0)) { status[j] = 'aliased'; continue; }
      // Aliased: residual of column j on S_j and the earlier non-aliased columns, all demeaned by S_j.
      // One growing basis per m (the earlier non-aliased columns, demeaned by S_j).
      const m = prefix(j).length, C = colsFor(prefix(j));
      if (!bases.has(m)) bases.set(m, { basis: [], upto: 0 });
      const B = bases.get(m), basis = B.basis;
      for (; B.upto < j; B.upto++) {
        const l = B.upto;
        if (status[l] === 'aliased') continue;
        const v = reduce(C[l], basis), len = Math.sqrt(dot(v, v));
        if (len > RANK_TOL * Math.sqrt(dot(Xr[l], Xr[l]))) basis.push(v.map(x => x / len));
      }
      const vr = reduce(C[j], basis);
      if (Math.sqrt(dot(vr, vr)) <= RANK_TOL * n0) { status[j] = 'aliased'; continue; }
      const lw0 = Math.sqrt(dot(Xt[j], Xt[j]));
      if (lw0 <= RANK_TOL * n0) { status[j] = 'collinear'; collinear.push(j); continue; }
      const vw = reduce(Xt[j], basisW), lw = Math.sqrt(dot(vw, vw));
      if (lw <= RANK_TOL * n0) { status[j] = 'jointly'; jointly.push(j); continue; }
      basisW.push(vw.map(v => v / lw));
    }
    // Not converged: 'auto' falls back to the dummies when they fit under the cap; otherwise the
    // estimates are returned for inspection, se and p withheld, and robust.vcov refuses ('not-converged').
    if (!converged && method === 'auto' && rd.n * fullCols <= DUMMY_MAX_ELEMENTS) return dummies({ fallback: 'not-converged', withinIterations: iterations });
    const kept = [...Array(p).keys()].filter(j => status[j] === 'kept');
    const { rank: rFe, exact: rankExact, components } = feRank(fes, ww);
    const rank = kept.length + rFe, dfResidual = nUsed - rank;
    const coefficients = new Array(p).fill(NaN), se = new Array(p).fill(NaN);
    const unscaledCov = Array.from({ length: p }, () => new Array(p).fill(NaN));
    let resid = yt;
    if (kept.length > 0) {
      if (nUsed * kept.length > 2 ** 21) bad('too many rows x reported columns for the linear algebra module');
      const scale = kept.map(j => Math.sqrt(dot(Xt[j], Xt[j])));
      const Xs = Array.from({ length: nUsed }, (_, i) => kept.map((j, a) => Xt[j][i] / scale[a]));
      const r = la.lstsq(Xs, Array.from(yt), { tol: RANK_TOL });
      if (r.aliased.length > 0) bad('the reported columns are borderline dependent after absorbing the fixed effects');
      kept.forEach((j, a) => {
        coefficients[j] = r.coefficients[a] / scale[a];
        kept.forEach((l, b) => { unscaledCov[j][l] = r.xtxInv[a][b] / (scale[a] * scale[b]); });
      });
      resid = Float64Array.from(yt, (v, i) => v - kept.reduce((s, j) => s + Xt[j][i] * coefficients[j], 0));
    }
    let rss = 0; for (let i = 0; i < nUsed; i++) rss += resid[i] * resid[i];
    const sigma2 = dfResidual > 0 ? rss / dfResidual : NaN;
    if (converged) kept.forEach(j => { se[j] = Math.sqrt(sigma2 * unscaledCov[j][j]); });
    const t = coefficients.map((b, j) => b / se[j]), pValues = t.map(v => pT(v, dfResidual));
    // Residuals on the original scale (zero-weight rows: NaN, their fixed effects are not estimated).
    const residuals = new Array(n).fill(NaN);
    rows.forEach((r, i) => { residuals[r] = resid[i] / sw[i]; });
    const fitted = rd.y.map((v, i) => v - residuals[i]);
    let sw1 = 0, swy = 0; rows.forEach((r, i) => { sw1 += ww[i]; swy += ww[i] * rd.y[r]; });
    const mean = model.intercept !== false ? swy / sw1 : 0; // centred only with an intercept, as lm.fit
    let tss = 0; rows.forEach((r, i) => { tss += ww[i] * (rd.y[r] - mean) ** 2; });
    const aliased = [...Array(p).keys()].filter(j => status[j] !== 'kept').map(j => ({ column: names[j], term: rd.terms[assign[j]].label, status: status[j] }));
    // Fixed-effect estimates (fixest::fixef convention), built on first use: the fitted
    // fixed-effect part f = y - X b - e on the used rows is solved exactly for the level values.
    //   One fixed effect: its level means of f (no reference).
    //   Two: the first in the order of fixedEffects has no reference; in the second, in each
    //   connected component of the bipartite level graph, the level met first in the data is 0;
    //   the rest follow along the edges (breadth first). Three or more: not offered
    //   ('more-than-two-fixed-effects'; fixest's values there are not unique either).
    const feEstimates = () => {
      if (!converged) return { available: false, reason: 'not-converged' };
      if (fes.length > 2) return { available: false, reason: 'more-than-two-fixed-effects' };
      const f = Float64Array.from(rows, (r, i) => rd.y[r] - resid[i] / sw[i] - kept.reduce((s, j) => s + raw[j + 1][i] * coefficients[j], 0));
      const [A, Bf] = fes, va = new Float64Array(A.L).fill(NaN);
      if (!Bf) {
        const sumW = new Float64Array(A.L);
        for (let i = 0; i < nUsed; i++) { const l = A.index[i]; va[l] = (Number.isNaN(va[l]) ? 0 : va[l]) + ww[i] * f[i]; sumW[l] += ww[i]; }
        for (let l = 0; l < A.L; l++) va[l] /= sumW[l];
        return { available: true, reason: null, fixedEffects: [{ label: A.label, levels: A.levels.slice(), estimates: Array.from(va), references: 0 }] };
      }
      const vb = new Float64Array(Bf.L).fill(NaN), edgesA = Array.from({ length: A.L }, () => []), edgesB = Array.from({ length: Bf.L }, () => []);
      for (let i = 0; i < nUsed; i++) { edgesA[A.index[i]].push(i); edgesB[Bf.index[i]].push(i); }
      let references = 0;
      for (let i0 = 0; i0 < nUsed; i0++) {
        if (!Number.isNaN(vb[Bf.index[i0]])) continue;
        references++;
        vb[Bf.index[i0]] = 0;
        const queue = [['b', Bf.index[i0]]];
        while (queue.length) {
          const [side, l] = queue.shift();
          for (const i of (side === 'b' ? edgesB : edgesA)[l]) {
            if (side === 'b' && Number.isNaN(va[A.index[i]])) { va[A.index[i]] = f[i] - vb[l]; queue.push(['a', A.index[i]]); }
            if (side === 'a' && Number.isNaN(vb[Bf.index[i]])) { vb[Bf.index[i]] = f[i] - va[l]; queue.push(['b', Bf.index[i]]); }
          }
        }
      }
      return { available: true, reason: null, fixedEffects: [
        { label: A.label, levels: A.levels.slice(), estimates: Array.from(va), references: 0 },
        { label: Bf.label, levels: Bf.levels.slice(), estimates: Array.from(vb), references }] };
    };
    return {
      model, data, names, assign, terms, factors: rd.factors, missing, n, nUsed, usedRows: rows, weights: w, p, rank, dfResidual,
      coefficients, se, t, pValues, aliased, aliasedTerms: Array.from(new Set(aliased.map(a => a.term))),
      residuals, fitted, rss, sigma: Math.sqrt(sigma2), r2: tss > 0 ? 1 - rss / tss : NaN,
      // Not converged: covariances withheld too, so nothing downstream reads them as valid.
      unscaledCov: converged ? unscaledCov : unscaledCov.map(r => r.map(() => NaN)), cov: unscaledCov.map(r => r.map(v => (converged ? v * sigma2 : NaN))),
      absorption: {
        method: 'within', chosenBy: method, fixedEffects: fe.slice(), levels: fes.map(f => f.L), rank: rFe, rankExact, components,
        algorithm: fes.length === 1 ? 'one-pass' : 'conjugate-gradient', tol, maxIter, iterations, converged,
        collinear, jointly, reportedIntercept: false,
      },
      // For robust.vcov: the weighted, demeaned columns on the used rows.
      // fe, w and the projector (built on first use) give the hat matrix of the dummy fit.
      within: { X: Xt, w: ww, fe: fes.map(f => ({ label: f.label, index: f.index, L: f.L, levels: f.levels })),
        projector() { return this._p ?? (this._p = feProjector(fes, ww, rFe, rankExact)); } },
      fixef() { return this._fixef ?? (this._fixef = feEstimates()); },
      coef(name) { const j = names.indexOf(name); return j < 0 ? undefined : { estimate: coefficients[j], se: se[j], t: t[j], p: pValues[j] }; },
    };
  }

  // The same absorption refitted with changes to the model (the sum-to-zero coding for type 3).
  function refit(f, change) {
    const a = f.absorption;
    if (!a) bad('expected a fit from absorb.fit');
    return fit({ ...f.model, ...change }, f.data, { fixedEffects: a.fixedEffects, method: a.method, tol: a.tol, maxIter: a.maxIter });
  }

  /**
   * Classical F tests of the terms that are not fixed effects (type 2 or 3), on a fit from fit().
   * Each is the Wald test of the term's estimable coefficients with the classical covariance
   * sigma^2 (X~'WX~)^-1, which equals the reduction in the residual sum of squares
   * (Searle 1971, ch. 5): type 3 in the sum-to-zero coding (refitted so); type 2 with the
   * hypothesis made conjugate to the terms containing the term (as robust.anova). SS = F df sigma^2.
   * Returns { type, rows: [{ term, df, ss, ms, F, p }], residual: { df, ss, ms }, row(label) }.
   */
  function anova(f, options = {}) {
    const type = options.type ?? 2;
    if (type !== 2 && type !== 3) bad('type must be 2 or 3');
    if (!f || !f.absorption) bad('expected a fit from absorb.fit');
    const used = type === 3 ? refit(f, { contrasts: 'sum' }) : f;
    const kept = used.coefficients.map((b, j) => (Number.isFinite(b) && Number.isFinite(used.cov[j][j]) ? j : -1)).filter(j => j >= 0);
    const at = new Map(kept.map((j, a) => [j, a])), V = kept.map(j => kept.map(l => used.cov[j][l])), beta = kept.map(j => used.coefficients[j]);
    const ms = used.rss / used.dfResidual;
    const vars = t => t.vars ?? t.label.split(':');
    const inside = (a, b) => { if (vars(a).length >= vars(b).length) return false; const left = vars(b).slice(); for (const x of vars(a)) { const i = left.indexOf(x); if (i < 0) return false; left.splice(i, 1); } return true; };
    const quad = (L, x) => L.map(r => L.map(t => r.reduce((s, ra, a) => s + (ra === 0 ? 0 : ra * t.reduce((u, tb, b) => u + tb * V[a][b], 0)), 0)));
    const feSet = new Set(f.absorption.fixedEffects);
    const rows = used.terms.filter(t => !feSet.has(t.label)).map(term => {
      const mine = term.columns.filter(j => at.has(j)).map(j => at.get(j));
      if (mine.length === 0) return { term: term.label, df: 0, ss: NaN, ms: NaN, F: NaN, p: NaN };
      let L = mine.map(a => kept.map((_, b) => +(a === b)));
      if (type === 2) {
        const higher = [].concat(...used.terms.filter(u => inside(term, u)).map(u => u.columns)).filter(j => at.has(j)).map(j => at.get(j));
        if (higher.length > 0) {
          const H = higher.map(a => kept.map((_, b) => +(a === b))), S = quad(H);
          L = L.map(row => {
            const HVr = H.map(h => h.reduce((s, hb, b) => s + (hb === 0 ? 0 : row.reduce((u, ra, a) => u + ra * V[a][b], 0)), 0));
            const x = la.lstsq(S, HVr, { tol: RANK_TOL }).coefficients.map(v => (Number.isFinite(v) ? v : 0));
            return row.map((w, b) => w - x.reduce((s, xv, r) => s + xv * H[r][b], 0));
          });
        }
      }
      const S = quad(L), Lb = L.map(r => r.reduce((s, v, a) => s + v * beta[a], 0));
      const r = la.lstsq(S, Lb, { tol: RANK_TOL }), df = mine.length - r.aliased.length;
      const W = Lb.reduce((s, v, a) => s + v * (Number.isFinite(r.coefficients[a]) ? r.coefficients[a] : 0), 0);
      const F = W / df, ss = F * df * ms;
      return { term: term.label, df, ss, ms: ss / df, F, p: dist && used.dfResidual > 0 ? dist.fSf(F, df, used.dfResidual) : NaN };
    });
    return { type, rows, residual: { df: used.dfResidual, ss: used.rss, ms }, row: label => rows.find(r => r.term === label) };
  }

  return { fit, refit, anova };
}
