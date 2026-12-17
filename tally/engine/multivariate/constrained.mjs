// Tally constrained ordination: redundancy analysis (RDA) and canonical correspondence analysis
// (CCA), each with an optional partial (conditioning) set, the permutation test of all the
// constraints together, tests by term, margin and axis, and scaled scores. Plain JavaScript, no page, no dependency.
//
// Written from formulas only (vegan is GPL: its numbers are used in the tests, never its code):
//   Legendre and Legendre (2012) Numerical Ecology, 3rd ed., 11.1 (RDA: the SVD of the fitted
//     values of the centred responses on the constraints) and 11.2 (CCA: the same on the
//     weighted chi-square matrix Q = Dr^-1/2 (P - r c') Dc^-1/2, row weights r).
//   ter Braak (1986) Ecology 67:1167 (CCA); Legendre, Oksanen and ter Braak (2011) Methods Ecol
//     Evol 2:269 (the F statistic and its permutation test; partial models permute the
//     residuals of the reduced model).
//
// Usage: const co = createConstrained({ la, dist });
//   co.rda(Y, model, data, options), co.cca(Y, model, data, options), co.scores(result, options)
// Bad input is refused with a TypeError that starts 'constrained: '.

import { designMatrix, RANK_TOL } from '../lm/lm.mjs';
import { shape, createMat } from './mat.mjs';
import { permutationSet, TIE_TOL } from './distance-tests.mjs';
import { GENERATOR } from '../resampling/rng.mjs';

const bad = message => { throw new TypeError('constrained: ' + message); };
const MAX_ELEMENTS = 2 ** 21;
const EIG_TOL = 1e-9; // an axis is kept when its eigenvalue exceeds 1e-9 of the largest (and of the total)

export function createConstrained({ la, dist } = {}) {
  if (!la || typeof la.svd !== 'function') bad('createConstrained needs the linear algebra module (loadLinalg)');
  const mat = createMat(la);
  const pF = (f, d1, d2) => (dist && d1 > 0 && d2 > 0 && Number.isFinite(f) ? dist.fSf(f, d1, d2) : NaN);

  // Orthonormal basis (array of columns, Float64Array) of the columns of M (rows).
  function basis(M) {
    if (!M.length || !M[0].length) return [];
    const n = M.length, k = M[0].length, S = M.map(r => r.slice());
    for (let c = 0; c < k; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += S[i][c] * S[i][c];
      const f = s > 0 ? 1 / Math.sqrt(s) : 1;
      for (let i = 0; i < n; i++) S[i][c] *= f;
    }
    const { s, U } = la.svd(S), top = s[0] || 0, out = [];
    for (let c = 0; c < s.length; c++) if (s[c] > RANK_TOL * top && top > 0) out.push(Float64Array.from(U, r => r[c]));
    return out;
  }
  // Rows of M minus their projection on the basis Q.
  function residualise(M, Q) {
    if (!Q.length) return M;
    const n = M.length, k = M[0].length, R = M.map(r => r.slice());
    for (const q of Q) for (let c = 0; c < k; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += q[i] * R[i][c];
      for (let i = 0; i < n; i++) R[i][c] -= s * q[i];
    }
    return R;
  }
  // Weighted centring, then each row times sqrt(w).
  function wcentre(M, w) {
    if (!M.length || !M[0].length) return M;
    const k = M[0].length, sw = w.reduce((a, b) => a + b, 0), m = new Array(k).fill(0);
    M.forEach((r, i) => r.forEach((v, j) => { m[j] += w[i] * v; }));
    for (let j = 0; j < k; j++) m[j] /= sw;
    return M.map((r, i) => { const f = Math.sqrt(w[i]); return r.map((v, j) => (v - m[j]) * f); });
  }
  const ss = M => M.reduce((s, r) => s + r.reduce((t, v) => t + v * v, 0), 0);
  // || Q Q' E ||^2 for orthonormal Q.
  function fitSS(Q, E) {
    const n = E.length, p = E[0].length;
    let t = 0;
    for (const q of Q) for (let c = 0; c < p; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += q[i] * E[i][c];
      t += s * s;
    }
    return t;
  }
  function project(Q, E) {
    const n = E.length, p = E[0].length, F = Array.from({ length: n }, () => new Array(p).fill(0));
    for (const q of Q) for (let c = 0; c < p; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += q[i] * E[i][c];
      for (let i = 0; i < n; i++) F[i][c] += s * q[i];
    }
    return F;
  }
  // Axes of a matrix: { eig, U (n by k, orthonormal), V (p by k), s }; sign rule on V (largest
  // absolute entry positive), U follows.
  function axes(M, total) {
    const sv = la.svd(M), top = sv.s[0] || 0, keep = [];
    sv.s.forEach((s, j) => { if (s * s > EIG_TOL * Math.max(top * top, total) && s > 0) keep.push(j); });
    const sign = keep.map(j => {
      let big = 0, at = 0;
      sv.V.forEach((r, i) => { if (Math.abs(r[j]) > big * (1 + 1e-12)) { big = Math.abs(r[j]); at = i; } });
      return sv.V[at][j] < 0 ? -1 : 1;
    });
    return {
      s: keep.map(j => sv.s[j]), eig: keep.map(j => sv.s[j] ** 2),
      U: sv.U.map(r => keep.map((j, a) => r[j] * sign[a])), V: sv.V.map(r => keep.map((j, a) => r[j] * sign[a])),
    };
  }

  // The model matrix columns of the constraints and of the conditions (model.conditions).
  function design(n, model, data, what) {
    if (model == null || data == null) bad(what + ': a model and data are needed');
    if (!Array.isArray(model.terms) || model.terms.length === 0) bad(what + ': model.terms must list at least one constraint');
    const cond = model.conditions == null ? [] : model.conditions;
    if (!Array.isArray(cond)) bad(what + ': model.conditions must be a list of terms');
    if (model.weights != null) bad(what + ': weights are not supported');
    const name = '\u0000response';
    let d;
    try { d = designMatrix({ terms: cond.concat(model.terms), factors: model.factors, intercept: true, response: name }, { ...data, [name]: new Array(n).fill(0) }); }
    catch (e) { return bad(what + ': ' + e.message.replace(/^lm: /, '')); }
    if (d.n !== n) bad(what + ': the data have ' + d.n + ' rows and the response ' + n);
    const take = list => d.X.map(r => [].concat(...list.map(t => t.columns)).map(j => r[j]));
    const nc = cond.length;
    let at = 0;
    const terms = d.terms.slice(nc).map(t => { const columns = t.columns.map(() => at++); return { label: t.label, vars: parseVars(t.label), columns }; });
    // Factor constraints (terms of one categorical variable): the level of each row, for centroids.
    // Every factor in the constraints, also one seen only inside an interaction (as vegan), in
    // order of first appearance.
    const fvars = [...new Set([].concat(...terms.map(t => t.vars)))].filter(v => d.factors[v]);
    const factorTerms = fvars.map(name => {
      const levels = d.factors[name], at = new Map(levels.map((l, i) => [String(l), i]));
      return { name, levels, index: data[name].map(v => at.get(String(v))) };
    });
    return {
      X: take(d.terms.slice(nc)), Z: nc ? take(d.terms.slice(0, nc)) : null, terms, factorTerms,
      names: [].concat(...d.terms.slice(nc).map(t => t.columns.map(j => d.names ? d.names[j] : String(j)))),
    };
  }

  const parseVars = label => label.split(':');

  // Orthonormal basis of the part of span(B) orthogonal to span(A), span(A) inside span(B)
  // (both orthonormal lists): the singular values of B after removing A are near 1 or near 0.
  function complement(B, A) {
    if (!B.length) return [];
    if (!A.length) return B;
    const n = B[0].length, M = Array.from({ length: n }, (_, i) => B.map(b => b[i]));
    const { s, U } = la.svd(residualise(M, A)), out = [];
    for (let c = 0; c < s.length; c++) if (s[c] > 1e-6) out.push(Float64Array.from(U, r => r[c]));
    return out;
  }
  const permuted = (E, p, Zc) => { const Ep = Array.from(p, i => E[i]); return Zc.length ? residualise(Ep, Zc) : Ep; };
  // Largest eigenvalue of the fitted part (Q Q' E) of E: the largest eigenvalue of (Q'E)(Q'E)'.
  function topEig(Q, E) {
    const p = E[0].length, C = Q.map(q => { const r = new Array(p).fill(0); E.forEach((row, i) => { for (let c = 0; c < p; c++) r[c] += q[i] * row[c]; }); return r; });
    const G = C.map(a => C.map(b => a.reduce((s, v, c) => s + v * b[c], 0)));
    return Math.max(mat.eigDesc(G).values[0], 0);
  }

  // Tests by term (sequential), by margin or by axis (forward), as vegan anova.cca with by =
  // 'terms', 'margin', 'axis' under the reduced model. Every row is compared with the residual
  // of the full model, permuted with the same permutations as the overall test.
  function byTest(f, d, w, total, n, options, what) {
    const by = options.by;
    const dfRes = n - 1 - f.rankZ - f.q, scale = f.unconstrained / dfRes;
    const set = permutationSet(n, options, what);
    let rows;
    if (by === 'axis') {
      const ca = axes(f.Fv, total), k = ca.eig.length;
      const U = ca.eig.map((_, a) => Float64Array.from(ca.U, r => r[a]));
      rows = ca.eig.map((eig, i) => {
        const prior = U.slice(0, i), Zi = f.Zb.concat(prior), Ei = residualise(f.E, prior), Xi = complement(f.Xb, prior);
        const F0 = eig / scale, tol = TIE_TOL * Math.max(Math.abs(F0), 1), last = i === k - 1;
        let count = 0;
        for (const p of set.perms) {
          const Ep = permuted(Ei, p, Zi), all = fitSS(Xi, Ep), num = last ? all : topEig(Xi, Ep);
          if (num / ((ss(Ep) - all) / dfRes) >= F0 - tol) count++;
        }
        return { axis: i + 1, df: 1, inertia: eig, F: F0, pF: NaN, count }; // the largest eigenvalue has no F distribution
      });
    } else {
      const Xc = residualise(wcentre(d.X, w), f.Zb);
      const cols = idx => Xc.map(r => idx.map(j => r[j]));
      if (by === 'terms') {
        let prior = [], seen = [];
        rows = d.terms.map(t => {
          seen = seen.concat(t.columns);
          const B = basis(cols(seen)), vecs = complement(B, prior);
          prior = B;
          return { term: t.label, vecs };
        });
      } else {
        const inside = (a, b) => a.vars.length < b.vars.length && a.vars.every(u => b.vars.includes(u));
        rows = d.terms.filter(t => !d.terms.some(u => u !== t && inside(t, u))).map(t => {
          const others = [].concat(...d.terms.filter(u => u !== t).map(u => u.columns));
          return { term: t.label, vecs: complement(f.Xb, others.length ? basis(cols(others)) : []) };
        });
      }
      rows = rows.map(r => {
        const df = r.vecs.length, inertia = df ? fitSS(r.vecs, f.E) : 0, F = df ? (inertia / df) / scale : NaN;
        return { term: r.term, df, inertia, F, pF: pF(F, df, dfRes), reduced: df < 1, vecs: r.vecs, count: 0 };
      });
      const totE = ss(f.E);
      for (const p of set.perms) {
        const Ep = permuted(f.E, p, f.Zb), den = ((f.Zb.length ? ss(Ep) : totE) - fitSS(f.Xb, Ep)) / dfRes;
        for (const r of rows) if (r.df && (fitSS(r.vecs, Ep) / r.df) / den >= r.F - TIE_TOL * Math.max(Math.abs(r.F), 1)) r.count++;
      }
    }
    const B = set.perms.length;
    return {
      by, rows: rows.map(({ vecs, count, ...r }) => ({ ...r, p: r.df ? (count + 1) / (B + 1) : NaN })),
      residual: { df: dfRes, inertia: f.unconstrained },
      permutations: B, seed: set.seed, source: set.source, generator: set.source === 'seeded' ? GENERATOR : null, strata: options.strata != null,
    };
  }

  // The shared fit. E0: transformed response (n by p) with weighted mean 0; w: row weights.
  function fit(E0, w, X, Z, total) {
    const Zb = Z ? basis(wcentre(Z, w)) : [];
    const E = residualise(E0, Zb);
    const partial = Z ? total - ss(E) : 0;
    const Xb = basis(residualise(wcentre(X, w), Zb));
    if (!Xb.length) bad('the constraints are constant or wholly explained by the conditions');
    const Fv = project(Xb, E), R = E.map((r, i) => r.map((v, j) => v - Fv[i][j]));
    const constrained = ss(Fv), unconstrained = Math.max(ss(E) - constrained, 0);
    // An exact fit leaves no residual inertia: F is infinite and the test means nothing.
    if (!(unconstrained > 1e-12 * total)) bad('the constraints (with the conditions) explain the response exactly; there is no residual to test against');
    return { Zb, Xb, E, Fv, R, partial, constrained, unconstrained, rankZ: Zb.length, q: Xb.length };
  }

  // Permutation test of all the constraints: the rows of the reduced-model residuals E (after
  // the conditions) are permuted; F = (fit on the constraints / q) / (rest / df).
  function permTest(f, n, options, what) {
    const dfRes = n - 1 - f.rankZ - f.q;
    const F0 = dfRes > 0 ? (f.constrained / f.q) / (f.unconstrained / dfRes) : NaN;
    const out = { df: f.q, dfResidual: dfRes, F: F0, p: NaN, pF: pF(F0, f.q, dfRes), permutations: 0, seed: null, source: null, generator: null, strata: options.strata != null };
    if (!(dfRes > 0) || options.permutations === 0) return out;
    const set = permutationSet(n, options, what);
    const totE = ss(f.E), tol = TIE_TOL * Math.max(Math.abs(F0), 1);
    let count = 0;
    for (const p of set.perms) {
      let Ep = Array.from(p, i => f.E[i]), tot = totE;
      // Partial model: the permuted residuals are fitted on the conditions again, then on
      // the constraints (which are already orthogonal to the conditions).
      if (f.Zb.length) { Ep = residualise(Ep, f.Zb); tot = ss(Ep); }
      const num = fitSS(f.Xb, Ep);
      const F = (num / f.q) / (Math.max(tot - num, 0) / dfRes);
      if (F >= F0 - tol) count++;
    }
    const B = set.perms.length;
    return { ...out, p: (count + 1) / (B + 1), permutations: B, seed: set.seed, source: set.source, generator: set.source === 'seeded' ? GENERATOR : null };
  }

  function response(Y, what) {
    let size;
    try { size = shape(Y, what + ': Y'); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
    if (size[0] * size[1] > MAX_ELEMENTS) bad(what + ': the response matrix is too large (at most ' + MAX_ELEMENTS + ' entries)');
    if (size[0] < 3) bad(what + ': at least three rows are needed');
    return size;
  }
  // Correlations (weighted by w) of each column of X with each column of U.
  function biplot(X, U, w) {
    const sw = w.reduce((a, b) => a + b, 0), n = X.length;
    const col = (M, j) => M.map(r => r[j]);
    const wcor = (a, b) => {
      let ma = 0, mb = 0;
      for (let i = 0; i < n; i++) { ma += w[i] * a[i]; mb += w[i] * b[i]; }
      ma /= sw; mb /= sw;
      let sab = 0, saa = 0, sbb = 0;
      for (let i = 0; i < n; i++) { const da = a[i] - ma, db = b[i] - mb; sab += w[i] * da * db; saa += w[i] * da * da; sbb += w[i] * db * db; }
      return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : NaN;
    };
    return X[0].map((_, j) => U[0].map((_, a) => wcor(col(X, j), col(U, a))));
  }

  // The result shared by rda and cca. sw: sqrt of the row weights; the site scores are
  // returned with weighted sum of squares 1 (raw scores, before any biplot scaling).
  function result(kind, f, w, d, colScale, total, test, n, anova, columnSd) {
    const X = d.X, names = d.names;
    const ca = axes(f.Fv, total), res = axes(f.R, total);
    const sw = w.map(Math.sqrt);
    const lc = ca.U.map((r, i) => r.map(v => v / sw[i]));
    // Weighted-average (WA) site scores: E V / s, as rows / sqrt(w).
    const wa = f.E.map((r, i) => ca.V[0].map((_, a) => r.reduce((s, v, j) => s + v * ca.V[j][a], 0) / ca.s[a] / sw[i]));
    // Aliased constraint columns (in the span of the conditions and the earlier columns, as R's
    // pivoted QR with tolerance 1e-7) get no biplot row, as vegan.
    const Xr = residualise(wcentre(X, w), f.Zb), keepCols = [], kept = [];
    for (let j = 0; j < X[0].length; j++) {
      let v = Xr.map(row => row[j]);
      const n0 = Math.sqrt(v.reduce((t, x) => t + x * x, 0));
      for (const q of kept) { const d = q.reduce((t, x, i) => t + x * v[i], 0); v = v.map((x, i) => x - d * q[i]); }
      const n1 = Math.sqrt(v.reduce((t, x) => t + x * x, 0));
      if (n0 > 0 && n1 > 1e-7 * n0) { kept.push(v.map(x => x / n1)); keepCols.push(j); }
    }
    const Xk = X.map(row => keepCols.map(j => row[j]));
    // Centroids of the factor levels: weighted means (row weights w) of the WA site scores.
    const centroids = [], centroidNames = [];
    for (const ft of d.factorTerms) ft.levels.forEach((l, li) => {
      const m = new Array(ca.s.length).fill(0);
      let sw0 = 0;
      ft.index.forEach((g, i) => { if (g === li) { sw0 += w[i]; wa[i].forEach((v, a) => { m[a] += w[i] * v; }); } });
      centroids.push(m.map(v => v / sw0)); centroidNames.push(ft.name + l);
    });
    return {
      kind, n, total, partial: f.partial, constrained: f.constrained, unconstrained: f.unconstrained,
      proportion: { partial: f.partial / total, constrained: f.constrained / total, unconstrained: f.unconstrained / total },
      rank: { conditions: f.rankZ, constraints: f.q },
      eigenvalues: ca.eig, residualEigenvalues: res.eig,
      siteConstraints: lc, sites: wa, species: ca.V.map((r, j) => r.map(v => v / colScale[j])),
      residualSites: res.U.map((r, i) => r.map(v => v / sw[i])), residualSpecies: res.V.map((r, j) => r.map(v => v / colScale[j])),
      biplot: biplot(Xk, lc, w), constraintNames: keepCols.map(j => names[j]), aliasedConstraints: names.filter((_, j) => !keepCols.includes(j)), centroids, centroidNames, columnSd,
      test, anova,
    };
  }
  function byOption(options, what) {
    const by = options.by ?? 'overall';
    if (!['overall', 'terms', 'margin', 'axis'].includes(by)) bad(what + ': by must be "overall", "terms", "margin" or "axis"');
    return by !== 'overall' && options.permutations !== 0;
  }

  /**
   * Scaled scores of an rda or cca result on its constrained axes, as vegan scores(): scaling
   * 1 or 'sites' (distances between sites), 2 or 'species' (the default), 3 or 'symmetric', 0 or
   * 'none' (raw scores, no constant). With lambda the eigenvalues, slam = sqrt(lambda / total
   * inertia) for RDA and sqrt(lambda) for CCA; scaling 1 multiplies site, constraint, centroid and
   * biplot scores by slam, scaling 2 the species scores, scaling 3 both by sqrt(slam). RDA then
   * multiplies site, constraint, centroid and species scores (not biplot) by the constant
   * sqrt(sqrt((n - 1) total)) (options.constant to change it); CCA uses no constant. A negative
   * scaling (-1, -2, -3), or options.correlation (RDA) or options.hill (CCA) with a positive one,
   * adds vegan's second step: RDA 'correlation' multiplies species j by sqrt(total / (n - 1)) / sd_j
   * (sd of the analysed column: 1 when scale is true; a constant column gives NaN, as vegan); CCA 'Hill' multiplies site, constraint,
   * centroid and species scores on axis a by 1 / sqrt(1 - lambda_a). Returns { scaling, constant,
   * correlation, hill, sites, siteConstraints, species, biplot, centroids, centroidNames }.
   */
  const SCALING_NAMES = { none: 0, sites: 1, species: 2, symmetric: 3 };
  function scores(r, options = {}) {
    if (!r || (r.kind !== 'rda' && r.kind !== 'cca') || !Array.isArray(r.eigenvalues)) bad('scores: expected a result of rda or cca');
    let scaling = options.scaling ?? 2;
    if (typeof scaling === 'string' && scaling in SCALING_NAMES) scaling = SCALING_NAMES[scaling];
    if (![0, 1, 2, 3, -1, -2, -3].includes(scaling)) bad('scores: scaling must be 0 to 3, -1 to -3, or "none", "sites", "species", "symmetric"');
    const rdaKind = r.kind === 'rda';
    for (const o of ['correlation', 'hill']) if (options[o] != null && typeof options[o] !== 'boolean') bad('scores: ' + o + ' must be true or false');
    if (options.correlation && !rdaKind) bad('scores: correlation applies to rda (use hill for cca)');
    if (options.hill && rdaKind) bad('scores: hill applies to cca (use correlation for rda)');
    const second = scaling < 0 || !!options.correlation || !!options.hill;
    if (scaling === 0 && second) bad('scores: scaling 0 (none) takes no correlation or Hill step');
    scaling = Math.abs(scaling);
    const raw = scaling === 0;
    if (raw && options.constant != null) bad('scores: scaling 0 (none) takes no constant');
    const k = raw ? 1 : options.constant ?? (rdaKind ? Math.sqrt(Math.sqrt((r.n - 1) * r.total)) : 1);
    if (!(typeof k === 'number' && Number.isFinite(k) && k > 0)) bad('scores: the constant must be a positive number');
    const slam = r.eigenvalues.map(e => Math.sqrt(rdaKind ? e / r.total : e)), one = slam.map(() => 1), half = slam.map(Math.sqrt);
    let sp = [one, one, slam, half][scaling], si = [one, slam, one, half][scaling];
    let spRow = null;
    if (second && rdaKind) {
      if (!Array.isArray(r.columnSd)) bad('scores: this result has no column standard deviations');
      const g = Math.sqrt(r.total / (r.n - 1));
      spRow = r.columnSd.map(s => (s > 0 ? g / s : NaN));
    }
    if (second && !rdaKind) {
      if (r.eigenvalues.some(e => !(e < 1))) bad('scores: an eigenvalue of 1 has no Hill scaling');
      const h = r.eigenvalues.map(e => 1 / Math.sqrt(1 - e));
      sp = sp.map((v, a) => v * h[a]); si = si.map((v, a) => v * h[a]);
    }
    const times = (M, f, c, rows) => M.map((row, i) => row.map((v, a) => v * f[a] * c * (rows ? rows[i] : 1)));
    const bp = raw ? one : [one, slam, one, half][scaling];
    return {
      scaling: raw ? 0 : second ? -scaling : scaling, constant: k, correlation: second && rdaKind, hill: second && !rdaKind,
      sites: times(r.sites, si, k), siteConstraints: times(r.siteConstraints, si, k),
      species: times(r.species, sp, k, spRow), biplot: times(r.biplot, bp, 1),
      centroids: times(r.centroids || [], si, k), centroidNames: (r.centroidNames || []).slice(),
    };
  }

  /**
   * Redundancy analysis. Y: n by p responses; model { terms, conditions?, factors? } with the
   * constraints in terms and the partial (conditioning) terms in conditions, read from data as in
   * ../lm. options: scale (default false: columns of Y divided by their standard deviation when
   * true), permutations (default 9,999; 0 skips the test), seed (default 1), strata,
   * permutationMatrix, by ('overall', the default; 'terms': sequential, first to last; 'margin':
   * each term after all the others, only terms not inside an interaction; 'axis': forward tests
   * of the constrained axes, each after the earlier axes; as vegan anova.cca, reduced model, the
   * same permutations for every row). Inertia is the variance: sum of squares of centred Y over n - 1.
   * Returns { kind, n, total, partial, constrained, unconstrained, proportion, rank, eigenvalues
   * (constrained axes), residualEigenvalues, siteConstraints (linear combination scores),
   * sites (weighted averages), species, residualSites, residualSpecies, biplot (correlations of
   * the weighted-centred constraint columns with siteConstraints, as vegan), constraintNames,
   * centroids and centroidNames (factor constraint levels: weighted means of sites), columnSd (rda),
   * test { df, dfResidual, F, p (permutation), pF (F distribution, for comparison), ... },
   * anova (null unless by is given: { by, rows [{ term or axis, df, inertia, F, p, pF (NaN by axis),
   * reduced (terms and margin: df 0, no test) }], residual { df, inertia }, permutations, seed,
   * source, generator, strata }) }. Scaled scores: scores(result, { scaling, correlation, hill, constant }).
   * Raw scores: site scores have unit sum of squares, species scores are the unit right
   * singular vectors (vegan scaling 0).
   */
  function rda(Y, model, data, options = {}) {
    const [n, p] = response(Y, 'rda');
    const d = design(n, model, data, 'rda');
    const m = new Array(p).fill(0);
    Y.forEach(r => r.forEach((v, j) => { m[j] += v; }));
    for (let j = 0; j < p; j++) m[j] /= n;
    const sd = m.map((mu, j) => Math.sqrt(Y.reduce((s, r) => s + (r[j] - mu) ** 2, 0) / (n - 1)));
    const scale = options.scale ?? false;
    if (scale) sd.forEach((s, j) => { if (!(s > 0)) bad('rda: column ' + (j + 1) + ' of Y is constant and cannot be scaled'); });
    const f0 = Math.sqrt(n - 1);
    const E0 = Y.map(r => r.map((v, j) => (v - m[j]) / (scale ? sd[j] : 1) / f0));
    const total = ss(E0);
    const raw = Y.reduce((t, r) => t + r.reduce((u, v) => u + v * v, 0), 0) / (n - 1);
    if (!(total > 1e-24 * raw)) bad('rda: every row of Y is the same');
    const w = new Array(n).fill(1);
    const f = fit(E0, w, d.X, d.Z, total);
    const test = permTest(f, n, options, 'rda');
    const anova = byOption(options, 'rda') ? byTest(f, d, w, total, n, options, 'rda') : null;
    return result('rda', f, w, d, new Array(p).fill(1), total, test, n, anova, scale ? sd.map(() => 1) : sd);
  }

  /**
   * Canonical correspondence analysis of a table Y (n sites by p species, non-negative, no row
   * or column summing to 0). Same model, options and result as rda; inertia is the mean square
   * contingency coefficient (chi-square / grand total). Row weights are the row totals; the
   * permutation test permutes the rows of the weighted residual matrix and keeps the weights
   * (vegan's scheme, matched on shared permutations).
   * Site scores have weighted (row mass) sum of squares 1; species scores are V / sqrt(c).
   */
  function cca(Y, model, data, options = {}) {
    const [n, p] = response(Y, 'cca');
    if (options.scale) bad('cca: scale is not used for correspondence analysis');
    const d = design(n, model, data, 'cca');
    let g = 0;
    Y.forEach((r, i) => r.forEach(v => { if (v < 0) bad('cca: values must not be negative (row ' + (i + 1) + ')'); g += v; }));
    const r = Y.map(row => row.reduce((s, v) => s + v, 0) / g);
    const c = new Array(p).fill(0);
    Y.forEach(row => row.forEach((v, j) => { c[j] += v / g; }));
    r.forEach((v, i) => { if (!(v > 0)) bad('cca: row ' + (i + 1) + ' sums to 0'); });
    c.forEach((v, j) => { if (!(v > 0)) bad('cca: column ' + (j + 1) + ' sums to 0'); });
    const E0 = Y.map((row, i) => row.map((v, j) => (v / g - r[i] * c[j]) / Math.sqrt(r[i] * c[j])));
    const total = ss(E0);
    if (!(total > 1e-24)) bad('cca: the table has no inertia (rows proportional)');
    const f = fit(E0, r, d.X, d.Z, total);
    const test = permTest(f, n, options, 'cca');
    const anova = byOption(options, 'cca') ? byTest(f, d, r, total, n, options, 'cca') : null;
    return result('cca', f, r, d, c.map(Math.sqrt), total, test, n, anova, null);
  }

  return Object.freeze({ rda, cca, scores });
}
