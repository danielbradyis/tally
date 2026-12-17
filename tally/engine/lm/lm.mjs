// Tally linear-model core (MASTER_SPEC TA-E-3): design matrix, least squares by pivoted QR
// (faer, ../linalg), coefficients with standard errors and t, rank deficiency reported by
// name, and Types I, II and III sums of squares. Plain JavaScript, no page, no dependency.
//
// Written from formulas only: Searle (1971) Linear Models, ch. 5 and 7 (reductions in sums
// of squares); Chambers and Hastie (1992) Statistical Models in S, section 2.4.1 (coding of
// factors in terms); Fox (2016) Applied Regression Analysis, section 8.2 (Types I to III).
//
// Usage:
//   const lm = createLm({ la, dist });           // la: loadLinalg(...); dist: { tTwoSided, fSf }
//   const fit = lm.fit({ response: 'y', terms: ['g', 'x', 'g:x'] }, data);
//   const table = lm.anova(fit, { type: 3 });
// Model: { response, terms, intercept = true, contrasts = 'treatment' | 'sum',
//          factors = { name: true | [levels in order] } }.
// data: { name: array }. A column holding any string is a factor; a numeric column is a
// factor only when named in `factors`. Levels are sorted (numbers by value, strings by code
// point) unless given. 'x:x' is the square of a numeric column.
// Without `dist`, every p is NaN.
// Case weights: model.weights = a column name or an array of non-negative finite numbers
// (weighted least squares, as R lm(weights =)). A row with weight 0 leaves the fit: it adds
// nothing to the rank or the degrees of freedom, but it still gets a fitted value and a residual.
// Missing values: model.missing = 'refuse' (default: an error naming the row) | 'drop' (complete
// cases; fit.missing = { rows, dropped, nDropped, nOriginal, levelsLost }; fit.data holds the kept rows).

import { completeCases } from './missing.mjs';

export const RANK_TOL = 1e-7; // relative, on unit-length columns; the value R's lm uses (TA-E-3)
export const CENTRE_FROM = 100; // a kept column whose mean is over this many of its root-mean-square deviations is refitted centred

const INTERCEPT = '(Intercept)';
const bad = message => { throw new TypeError('lm: ' + message); };

function parseTerm(label, isFactor) {
  const seen = new Set(), vars = [];
  for (const v of String(label).split(':').map(s => s.trim())) {
    if (v === '') bad('empty variable name in term "' + label + '"');
    if (isFactor(v) && seen.has(v)) continue; // g:g is g
    seen.add(v);
    vars.push(v);
  }
  return { label: vars.join(':'), vars, key: vars.slice().sort().join('\u0001') };
}
// True when every variable of `a` occurs in `b` at least as often, and b is larger.
function inside(a, b) {
  if (a.vars.length >= b.vars.length) return false;
  const left = b.vars.slice();
  for (const v of a.vars) {
    const i = left.indexOf(v);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

function levelsOf(column, given) {
  if (Array.isArray(given)) {
    if (new Set(given).size !== given.length) bad('a factor has a repeated level');
    return given.slice();
  }
  const set = Array.from(new Set(column));
  return set.every(v => typeof v === 'number') ? set.sort((a, b) => a - b)
    : Array.from(new Set(set.map(String))).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); // 1 and '1' are one level
}

/**
 * Builds the model matrix. Returns { X (rows), names, assign (term index per column, -1 for
 * the intercept), terms [{ label, vars, columns }], n, y, factors { name: levels } }.
 */
export function designMatrix(model, data) {
  if (model == null || data == null) bad('a model and data are needed');
  const y = data[model.response];
  if (!y || !(y.length >= 1)) bad('the response "' + model.response + '" is missing or empty');
  const n = y.length;
  for (let i = 0; i < n; i++) if (typeof y[i] !== 'number' || !Number.isFinite(y[i])) bad('the response must be finite numbers (row ' + (i + 1) + ')');
  const declared = model.factors || {};
  const kind = new Map(); // name -> { factor, levels, index[] } or { factor: false, x }
  function variable(name) {
    if (kind.has(name)) return kind.get(name);
    const col = data[name];
    if (!col || col.length !== n) bad('the variable "' + name + '" is missing or has the wrong length');
    const isF = Object.prototype.hasOwnProperty.call(declared, name) && declared[name] !== false
      || Array.prototype.some.call(col, v => typeof v === 'string');
    let out;
    if (isF) {
      // A blank cell is never a group: refuse it (dropping rows is the caller's job, for all columns together).
      Array.prototype.forEach.call(col, (v, i) => {
        if (!(typeof v === 'string' && v !== '') && !(typeof v === 'number' && Number.isFinite(v))) bad('the factor "' + name + '" has a missing value (row ' + (i + 1) + ')');
      });
      const levels = levelsOf(col, declared[name]);
      const where = new Map(levels.map((l, i) => [typeof l === 'number' ? l : String(l), i]));
      const index = Array.from(col, v => {
        const i = where.get(typeof v === 'number' && typeof levels[0] === 'number' ? v : String(v));
        if (i === undefined) bad('the value "' + v + '" of "' + name + '" is not among its levels');
        return i;
      });
      if (levels.length < 2) bad('the factor "' + name + '" has fewer than two levels');
      out = { factor: true, levels, index };
    } else {
      for (let i = 0; i < n; i++) if (typeof col[i] !== 'number' || !Number.isFinite(col[i])) bad('"' + name + '" must be finite numbers (row ' + (i + 1) + ')');
      out = { factor: false, x: col };
    }
    kind.set(name, out);
    return out;
  }
  const isFactor = name => variable(name).factor;
  const terms = [], keys = new Set();
  for (const label of model.terms || []) {
    const t = parseTerm(label, isFactor);
    if (keys.has(t.key)) continue;
    keys.add(t.key);
    terms.push(t);
  }
  const intercept = model.intercept !== false;
  let w = null;
  if (model.weights != null) {
    w = typeof model.weights === 'string' ? data[model.weights] : model.weights;
    if (!w || w.length !== n) bad('the weights are missing or have the wrong length');
    for (let i = 0; i < n; i++) if (typeof w[i] !== 'number' || !Number.isFinite(w[i]) || w[i] < 0) bad('a weight must be a finite number of 0 or more (row ' + (i + 1) + ')');
    w = Array.from(w);
    if (!w.some(v => v > 0)) bad('every weight is 0');
  }
  const sum = (model.contrasts || 'treatment') === 'sum';
  if (!sum && model.contrasts && model.contrasts !== 'treatment') bad('contrasts must be "treatment" or "sum"');

  // Coding of one factor as columns of n values.
  function coded(name, full) {
    const { levels, index } = variable(name), k = levels.length, cols = [];
    if (full) {
      for (let l = 0; l < k; l++) cols.push({ name: name + levels[l], v: index.map(i => +(i === l)) });
    } else if (sum) {
      for (let l = 0; l < k - 1; l++) cols.push({ name: name + (l + 1), v: index.map(i => (i === l ? 1 : i === k - 1 ? -1 : 0)) });
    } else {
      for (let l = 1; l < k; l++) cols.push({ name: name + levels[l], v: index.map(i => +(i === l)) });
    }
    return cols;
  }

  const columns = [], names = [], assign = [];
  if (intercept) { columns.push(new Array(n).fill(1)); names.push(INTERCEPT); assign.push(-1); }
  // A factor in a term is coded by contrasts when the term without it is in the model
  // (the empty term being the intercept); otherwise by one indicator per level. With no
  // intercept, the first factor met takes the indicators and stands in for the intercept.
  let constantSpanned = intercept;
  terms.forEach((term, ti) => {
    let cols = [{ name: '', v: null }];
    for (const v of term.vars) {
      let next;
      if (isFactor(v)) {
        const rest = term.vars.filter(u => u !== v).sort().join('\u0001');
        const margin = rest === '' ? constantSpanned : keys.has(rest);
        next = coded(v, !margin);
        if (rest === '') constantSpanned = true;
      } else {
        next = [{ name: v, v: variable(v).x }];
      }
      const grown = [];
      for (const b of next) for (const a of cols) { // earlier variables vary fastest
        grown.push({ name: a.name ? a.name + ':' + b.name : b.name, v: a.v ? a.v.map((u, i) => u * b.v[i]) : Array.from(b.v) });
      }
      cols = grown;
    }
    term.columns = [];
    for (const c of cols) { term.columns.push(columns.length); columns.push(c.v); names.push(c.name); assign.push(ti); }
  });
  const p = columns.length;
  if (p === 0) bad('the model has no terms and no intercept');
  const X = Array.from({ length: n }, (_, i) => columns.map(c => c[i]));
  const factors = {};
  for (const [name, k] of kind) if (k.factor) factors[name] = k.levels;
  return { X, names, assign, terms, n, p, y: Array.from(y), intercept, factors, w };
}

export function createLm({ la, dist } = {}) {
  if (!la || typeof la.lstsq !== 'function') bad('createLm needs the linear algebra module (loadLinalg)');
  // P-values: `dist` from boost-dist.mjs (Boost.Math in WebAssembly).
  const pT = (t, df) => (dist && df > 0 && Number.isFinite(t) ? dist.tTwoSided(t, df) : NaN);
  const pF = (f, d1, d2) => (dist && d1 > 0 && d2 > 0 && Number.isFinite(f) ? dist.fSf(f, d1, d2) : NaN);

  // Columns scaled to unit length, so the rank test does not depend on units (linalg NOTES).
  function scaled(X, n, p) {
    const scale = new Array(p).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) scale[j] += X[i][j] * X[i][j];
    for (let j = 0; j < p; j++) scale[j] = scale[j] > 0 ? Math.sqrt(scale[j]) : 1;
    return { scale, Xs: X.map(r => r.map((v, j) => v / scale[j])) };
  }
  // The rows that enter the fit (weight above 0), each times the square root of its weight:
  // least squares on these rows is the weighted least squares of the full data.
  function weighted(d) {
    const rows = [];
    for (let i = 0; i < d.n; i++) if (!d.w || d.w[i] > 0) rows.push(i);
    const sw = d.w ? d.w.map(Math.sqrt) : null;
    return {
      rows, sw,
      X: rows.map(i => (sw ? d.X[i].map(v => v * sw[i]) : d.X[i])),
      y: rows.map(i => (sw ? d.y[i] * sw[i] : d.y[i])),
    };
  }
  const pick = (Xs, cols) => Xs.map(r => cols.map(j => r[j]));

  // Residual sum of squares and rank of the model holding only `cols` (of the scaled matrix).
  function reduced(Xs, y, cols) {
    if (cols.length === 0) return { rss: y.reduce((s, v) => s + v * v, 0), rank: 0 };
    const r = la.lstsq(pick(Xs, cols), y, { tol: RANK_TOL });
    return { rss: r.rss, rank: r.rank };
  }

  // Which columns to keep, reading left to right: a column is aliased when it is a linear
  // combination of kept columns before it (so later terms are the ones named, as users expect).
  // Works on R P' from the pivoted QR, which has the same column dependencies as X.
  function keepLeftmost(Xs, p) {
    const q = la.qr(Xs, { tol: RANK_TOL });
    if (q.rank === p) return Array.from({ length: p }, (_, j) => j);
    const r = q.rank, C = Array.from({ length: p }, () => null);
    q.pivot.forEach((orig, j) => { C[orig] = Array.from({ length: r }, (_, i) => q.R[i][j]); });
    const basis = [], kept = [];
    for (let j = 0; j < p && kept.length < r; j++) {
      const v = C[j].slice();
      for (let pass = 0; pass < 2; pass++) for (const b of basis) {
        let d = 0;
        for (let i = 0; i < r; i++) d += b[i] * v[i];
        for (let i = 0; i < r; i++) v[i] -= d * b[i];
      }
      const norm = Math.sqrt(v.reduce((s, u) => s + u * u, 0));
      if (norm > RANK_TOL) { basis.push(v.map(u => u / norm)); kept.push(j); }
    }
    return kept;
  }

  function fit(model, data) {
    // Missing values: refused (default) or, with model.missing = 'drop', complete cases only (missing.mjs).
    let missing = null;
    const rule = model?.missing ?? 'refuse';
    if (rule !== 'refuse' && rule !== 'drop') bad('missing must be "refuse" or "drop"');
    if (rule === 'drop') {
      const cc = completeCases(model, data);
      missing = { rule, rows: cc.rows, dropped: cc.dropped, nDropped: cc.dropped.length, nOriginal: cc.nOriginal, levelsLost: cc.levelsLost };
      model = cc.model; data = cc.data;
    }
    const d = designMatrix(model, data);
    const { names, assign, terms, n, p } = d;
    const wt = weighted(d), nUsed = wt.rows.length, y = wt.y;
    const { scale, Xs } = scaled(wt.X, nUsed, p);
    let kept = keepLeftmost(Xs, p), res;
    for (;;) {
      res = la.lstsq(pick(Xs, kept), y, { tol: RANK_TOL });
      if (res.aliased.length === 0) break;
      const drop = new Set(res.aliased.map(j => kept[j])); // borderline: the QR disagrees, drop those too
      kept = kept.filter(j => !drop.has(j));
      if (kept.length === 0) bad('no column of the model can be estimated');
    }
    const rank = kept.length, dfResidual = nUsed - rank;
    const coefficients = new Array(p).fill(NaN), se = new Array(p).fill(NaN);
    const unscaledCov = Array.from({ length: p }, () => new Array(p).fill(NaN)); // (X'X)^-1
    kept.forEach((j, a) => {
      coefficients[j] = res.coefficients[a] / scale[j];
      kept.forEach((k, b) => { unscaledCov[j][k] = res.xtxInv[a][b] / (scale[j] * scale[k]); });
    });
    // A column on a large offset (a Julian day, a date serial number, a year): which columns are kept is decided above
    // on the columns as given (R's rule and tolerance), but the numbers are then worked out on the kept columns
    // centred at their (weighted) means, where no digits are lost, and moved back: slopes unchanged, intercept
    // b0 = b0c - sum m_j b_j, (X'X)^-1 = A Bc A'. Only when a kept column's mean is more than CENTRE_FROM times its
    // spread: below that the fit as given has lost fewer digits than the refit could gain, and stays bit for bit.
    // `centring` (the kept columns, their means, Bc) lets robust.mjs form its sandwich on the centred columns too.
    let centring = null, rssFit = res.rss;
    if (d.intercept && kept[0] === 0 && kept.length > 1) {
      const one = wt.X.map(r => r[0]), others = kept.slice(1);
      let W = 0; for (const v of one) W += v * v;
      const means = others.map(j => { let s = 0; for (let i = 0; i < nUsed; i++) s += wt.X[i][j] * one[i]; return s / W; });
      // Centred first, weighted second: (x - m) sqrt(w) keeps the digits that x sqrt(w) - m sqrt(w) loses.
      const Xc = wt.rows.map((row, i) => [one[i], ...others.map((j, a) => (d.X[row][j] - means[a]) * one[i])]);
      const far = others.some((_, a) => { let ss = 0; for (let i = 0; i < nUsed; i++) ss += Xc[i][a + 1] * Xc[i][a + 1]; return Math.abs(means[a]) * Math.sqrt(W) > CENTRE_FROM * Math.sqrt(ss); });
      if (far) {
        const sc = scaled(Xc, nUsed, kept.length), rc = la.lstsq(sc.Xs, y, { tol: RANK_TOL });
        if (rc.aliased.length === 0) {
          const k = kept.length, bc = rc.coefficients.map((v, a) => v / sc.scale[a]);
          const Bc = rc.xtxInv.map((row, a) => row.map((v, b) => v / (sc.scale[a] * sc.scale[b])));
          const back = (v) => { let s = v[0]; for (let a = 1; a < k; a++) s -= means[a - 1] * v[a]; return [s, ...v.slice(1)]; }; // A v
          const b = back(bc), ABc = Bc.map((_, c) => back(Bc.map(row => row[c]))); // ABc[c] = A Bc[, c]
          const B = Array.from({ length: k }, (_, a) => back(ABc.map(col => col[a]))); // row a of (A Bc) A'
          kept.forEach((j, a) => { coefficients[j] = b[a]; kept.forEach((l, c) => { unscaledCov[j][l] = (B[a][c] + B[c][a]) / 2; }); });
          centring = { columns: kept.slice(), means: [0, ...means], coefficients: bc, unscaledCov: Bc };
          rssFit = rc.rss;
        }
      }
    }
    const rss = rssFit, sigma2 = dfResidual > 0 ? rss / dfResidual : NaN;
    kept.forEach(j => { se[j] = Math.sqrt(sigma2 * unscaledCov[j][j]); });
    const t = coefficients.map((b, j) => b / se[j]);
    const pValues = t.map(v => pT(v, dfResidual));
    const keptSet = new Set(kept);
    const aliased = [];
    for (let j = 0; j < p; j++) if (!keptSet.has(j)) aliased.push({ column: names[j], term: assign[j] < 0 ? INTERCEPT : terms[assign[j]].label });
    // Fitted values and residuals on the original scale, for every row (zero-weight rows too).
    const fitted = centring
      ? d.X.map(r => kept.reduce((s, j, a) => s + (a === 0 ? 1 : r[j] - centring.means[a]) * centring.coefficients[a], 0))
      : d.X.map(r => kept.reduce((s, j) => s + r[j] * coefficients[j], 0));
    const residuals = d.y.map((v, i) => v - fitted[i]);
    // R squared about the (weighted) mean when the model has an intercept, about zero when it has none.
    const wOf = i => (d.w ? d.w[i] : 1);
    let sw1 = 0, swy = 0;
    wt.rows.forEach(i => { sw1 += wOf(i); swy += wOf(i) * d.y[i]; });
    const mean = d.intercept ? swy / sw1 : 0;
    const tss = wt.rows.reduce((s, i) => s + wOf(i) * (d.y[i] - mean) * (d.y[i] - mean), 0);
    return {
      model, data, names, assign, terms: terms.map(tm => ({ label: tm.label, columns: tm.columns })),
      factors: d.factors, missing, n, nUsed, usedRows: wt.rows, weights: d.w, p, rank, dfResidual, coefficients, se, t, pValues,
      aliased, aliasedTerms: Array.from(new Set(aliased.map(a => a.term))),
      residuals, fitted, rss, sigma: Math.sqrt(sigma2), r2: tss > 0 ? 1 - rss / tss : NaN,
      unscaledCov, cov: unscaledCov.map(r => r.map(v => v * sigma2)), centring,
      coef(name) { const j = names.indexOf(name); return j < 0 ? undefined : { estimate: coefficients[j], se: se[j], t: t[j], p: pValues[j] }; },
    };
  }

  /**
   * Sums of squares, each a reduction in the residual sum of squares (Searle's R() notation):
   *  type 1: each term after the terms before it (the order of `terms` matters);
   *  type 2: each term after every term that does not contain it;
   *  type 3: each term after all the others, in the sum-to-zero coding (refitted here so,
   *          whatever coding the fit used).
   * F uses the residual mean square of the full model. Returns { type, rows, residual }.
   * options.interceptRow (type 3 only, default false): add a first row '(Intercept)', the
   * reduction from leaving the intercept column out of the sum-to-zero fit (car::Anova type 3).
   */
  function anova(fitted, options = {}) {
    const type = options.type ?? 2;
    if (![1, 2, 3].includes(type)) bad('type must be 1, 2 or 3');
    const model = type === 3 ? { ...fitted.model, contrasts: 'sum' } : fitted.model;
    const d = designMatrix(model, fitted.data);
    const wt = weighted(d), nUsed = wt.rows.length, y = wt.y;
    const { Xs } = scaled(wt.X, nUsed, d.p);
    const base = d.intercept ? [0] : [];
    const colsOf = list => base.concat(...list.map(t => t.columns)).sort((a, b) => a - b);
    const cache = new Map();
    const red = list => {
      const cols = colsOf(list), key = cols.join(',');
      if (!cache.has(key)) cache.set(key, reduced(Xs, y, cols));
      return cache.get(key);
    };
    const full = red(d.terms);
    const dfResidual = nUsed - full.rank, ms = dfResidual > 0 ? full.rss / dfResidual : NaN;
    // Type 1 reads the terms in the order given, except that an interaction listed before one of its own margins
    // ('a:b', 'a', 'b') is not fitted before it: the terms are then taken lower order first, the order given kept
    // within an order, as R orders a formula (anova(lm(y ~ a:b + a + b)) reports a, b, a:b).
    const marginLater = type === 1 && d.terms.some((t, i) => d.terms.slice(i + 1).some(u => inside(u, t)));
    const seq = marginLater ? d.terms.map((t, i) => [t, i]).sort((p, q) => p[0].vars.length - q[0].vars.length || p[1] - q[1]).map(v => v[0]) : d.terms;
    const rows = seq.map((term, i) => {
      let without, withTerm;
      if (type === 1) { without = seq.slice(0, i); withTerm = seq.slice(0, i + 1); }
      else if (type === 2) { without = d.terms.filter(u => u !== term && !inside(term, u)); withTerm = without.concat([term]); }
      else { without = d.terms.filter(u => u !== term); withTerm = d.terms; }
      const a = red(without), b = red(withTerm);
      const df = b.rank - a.rank, ss = Math.max(0, a.rss - b.rss);
      const F = df > 0 ? ss / df / ms : NaN;
      return { term: term.label, df, ss, ms: df > 0 ? ss / df : NaN, F, p: pF(F, df, dfResidual) };
    });
    if (options.interceptRow && type === 3 && d.intercept) {
      const fullCols = colsOf(d.terms), a = reduced(Xs, y, fullCols.filter(c => c !== 0));
      const df = full.rank - a.rank, ss = Math.max(0, a.rss - full.rss), F = df > 0 ? ss / df / ms : NaN;
      rows.unshift({ term: INTERCEPT, df, ss, ms: df > 0 ? ss / df : NaN, F, p: pF(F, df, dfResidual) });
    }
    return { type, rows, residual: { df: dfResidual, ss: full.rss, ms }, row: label => rows.find(r => r.term === label) };
  }

  /** F test of a smaller model against a larger one that contains it (same data). */
  function compare(small, big) {
    if (small.n !== big.n) bad('compare: the two fits use different data');
    const ys = small.data[small.model.response], yb = big.data[big.model.response];
    for (let i = 0; i < big.n; i++) if (ys[i] !== yb[i]) bad('compare: the two fits have different responses');
    for (let i = 0; i < big.n; i++) if ((small.weights ? small.weights[i] : 1) !== (big.weights ? big.weights[i] : 1)) bad('compare: the two fits have different weights');
    // Nested means the larger model reproduces the smaller model's fitted values exactly.
    const d = designMatrix(big.model, big.data), wt = weighted(d), { Xs } = scaled(wt.X, wt.rows.length, d.p);
    const fw = wt.rows.map((i, a) => small.fitted[i] * (wt.sw ? wt.sw[i] : 1));
    const size = Math.sqrt(fw.reduce((s, v) => s + v * v, 0));
    const left = Math.sqrt(la.lstsq(Xs, fw, { tol: RANK_TOL }).rss);
    if (left > 1e-8 * Math.max(size, Number.MIN_VALUE)) bad('compare: the smaller model is not contained in the larger');
    const df = small.dfResidual - big.dfResidual, ss = small.rss - big.rss;
    if (!(df > 0)) bad('compare: the larger model adds nothing to the smaller');
    const ms = big.rss / big.dfResidual, F = ss / df / ms;
    return { df, ss, dfResidual: big.dfResidual, ms, F, p: pF(F, df, big.dfResidual) };
  }

  /**
   * Variance inflation factors of a fitted linear regression, one row per term: { term, vif, tolerance, r2 }.
   * VIF_j = [(X'WX)^-1]_jj * sum w_i (x_ij - mean_w x_j)^2 = 1 / (1 - R2_j), R2_j the R squared of predictor j on the
   * other predictors (Fox 2016, section 13.1); tolerance = 1 / VIF = 1 - R2_j. The rows, weights and missing rule are
   * the fit's own. Equal to R's car::vif when every term has one column. Throws a TypeError (as every lm error) for:
   * a model without an intercept; fewer than 2 terms; a term with more than one column (a factor of 3 or more
   * levels or its interaction: the generalised VIF is not built); a column that cannot be estimated (aliased,
   * for example a predictor that is a combination of the others, or one with no spread).
   */
  function vif(fitted) {
    if (!fitted || !Array.isArray(fitted.terms) || !Array.isArray(fitted.unscaledCov) || !fitted.model || !fitted.data) bad('vif needs a fit made by lm.fit');
    const d = designMatrix(fitted.model, fitted.data);
    if (!d.intercept) bad('vif needs a model with an intercept');
    if (fitted.terms.length < 2) bad('vif needs 2 or more terms');
    if (fitted.aliased.length) bad('vif cannot be computed: these columns cannot be estimated: ' + fitted.aliased.map(a => a.column).join(', '));
    const wide = fitted.terms.filter(t => t.columns.length !== 1);
    if (wide.length) bad('vif needs one column per term; more in: ' + wide.map(t => t.label).join(', '));
    const rows = fitted.usedRows, wOf = i => (d.w ? d.w[i] : 1);
    const sw = rows.reduce((s, i) => s + wOf(i), 0);
    return fitted.terms.map(t => {
      const j = t.columns[0], m = rows.reduce((s, i) => s + wOf(i) * d.X[i][j], 0) / sw;
      const css = rows.reduce((s, i) => s + wOf(i) * (d.X[i][j] - m) ** 2, 0), v = fitted.unscaledCov[j][j] * css;
      if (!(v >= 1 - 1e-9) || !Number.isFinite(v)) bad('vif cannot be computed for ' + t.label);
      const value = Math.max(1, v);
      return { term: t.label, vif: value, tolerance: 1 / value, r2: 1 - 1 / value };
    });
  }

  return { fit, anova, compare, vif, designMatrix };
}
