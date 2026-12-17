// Tally engine, results: conditional logistic regression for matched sets (catalogue row 8.10).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Breslow and Day (1980) chapter 7 and Gail, Lubin and Rubinstein
// (1981) Biometrika 68:703-707 (the recursive sum over subsets); formulas only.
// Each matched set s with n_s rows and m_s cases adds  beta . x(cases) - log D_s,  D_s = sum over all subsets S of m_s rows
// of exp(beta . x(S)). Exact: D_s by the recursion B(k, i) = B(k, i - 1) + B(k - 1, i - 1) w_i (w_i = exp(beta . x_i)), with
// the same recursion for its first and second derivatives (work n_s m_s p^2 per set; a set with more cases than controls is
// turned round: controls read as cases with x negated, the same likelihood). Breslow: D_s = (sum_i w_i)^m_s, as Cox's model
// with every row of a set at one time and Breslow's ties. Sets with no case or no control carry no information and are dropped.
// Fit: Newton-Raphson from beta = 0 with step halving. The conditional log-likelihood is concave in beta (exact and Breslow),
// so its maximum is unique and one start reaches it. Converged when the Newton decrement g' (-H)^-1 g is below 1e-18 (with the
// predictors scaled to unit spread), at most 100 steps; otherwise fit_not_converged. A scaled coefficient beyond 30 or a
// singular information matrix is refused as separation (no finite maximum).
//   createCondLogit({ dist }).condLogit({ outcome, strata, x: { name: list } }, { method, level })
//   method: 'auto' (default: exact while the work sum n_s min(m_s, n_s - m_s) (p + 1)^2 is at most 6e6, otherwise Breslow with
//   the warning breslow_approximation; also when a set has more than e^600 subsets, beyond floating point), 'exact' (too_large above that) or 'breslow'. level: 0.95.
// Result: coefficients [{ name, estimate, se, z, p, interval, oddsRatio, oddsRatioInterval }], logLikelihood,
// likelihoodRatio { statistic, df, p } against beta = 0, n (rows in informative sets), sets, setsDropped, method.
// Refusals { ok: false, analysis: 'conditional_logistic', reason }: input_missing, (column reasons with column),
// outcome_not_0_or_1, bad_strata, bad_method, bad_level, too_few_sets (fewer than 2 informative sets or fewer than
// p + 1 cases), constant_within_sets (a predictor with no spread inside any informative set), too_large (more than 250000 rows, more
// than 50 predictors, or exact asked above the cap), separation, fit_not_converged.
import { refuse, isList, sum, lchoose } from './sbkit.mjs';
import { namedColumns, column, invert, waldRows, levelOf, goodLevel } from './regkit.mjs';

const ID = 'conditional_logistic', CAP = 6e6, MAXN = 250000;

function exactSet(rows, X, beta, p) {   // rows: indexes of the set (cases first count m); returns { ll, g, H } contributions
  const n = rows.idx.length, m = rows.m;
  const eta = rows.idx.map(i => { let s = 0; for (let j = 0; j < p; j++) s += X[i][j] * beta[j]; return rows.sign * s; });
  let c = -Infinity; for (const e of eta) if (e > c) c = e;
  const B = new Float64Array(m + 1), G = Array.from({ length: m + 1 }, () => new Float64Array(p)), H = Array.from({ length: m + 1 }, () => new Float64Array(p * p));
  B[0] = 1;
  for (let a = 0; a < n; a++) {
    const w = Math.exp(eta[a] - c), x = X[rows.idx[a]], s = rows.sign;
    for (let k = Math.min(a + 1, m); k >= 1; k--) {
      const b0 = B[k - 1], g0 = G[k - 1], h0 = H[k - 1], hk = H[k], gk = G[k];
      for (let j = 0; j < p; j++) {
        const xj = s * x[j];
        for (let l = 0; l < p; l++) hk[j * p + l] += w * (h0[j * p + l] + g0[j] * s * x[l] + xj * g0[l] + b0 * xj * s * x[l]);
      }
      for (let j = 0; j < p; j++) gk[j] += w * (g0[j] + b0 * s * x[j]);
      B[k] += w * b0;
    }
  }
  const Bm = B[m];
  if (!(Bm > 0) || !Number.isFinite(Bm)) return null;
  const g = new Array(p), Hs = Array.from({ length: p }, () => new Array(p));
  for (let j = 0; j < p; j++) g[j] = G[m][j] / Bm;
  for (let j = 0; j < p; j++) for (let l = 0; l < p; l++) Hs[j][l] = -(H[m][j * p + l] / Bm - g[j] * g[l]);
  let xs = 0; const xc = new Array(p).fill(0);
  for (let a = 0; a < m; a++) { xs += eta[a]; const x = X[rows.idx[a]]; for (let j = 0; j < p; j++) xc[j] += rows.sign * x[j]; }
  return { ll: xs - (Math.log(Bm) + m * c), g: xc.map((v, j) => v - g[j]), H: Hs };
}
function breslowSet(rows, X, beta, p) {
  const m = rows.mb;
  const eta = rows.idx.map(i => { let s = 0; for (let j = 0; j < p; j++) s += X[i][j] * beta[j]; return s; });
  let c = -Infinity; for (const e of eta) if (e > c) c = e;
  let S0 = 0; const S1 = new Array(p).fill(0), S2 = Array.from({ length: p }, () => new Array(p).fill(0));
  rows.idx.forEach((i, a) => {
    const w = Math.exp(eta[a] - c), x = X[i]; S0 += w;
    for (let j = 0; j < p; j++) { S1[j] += w * x[j]; for (let l = 0; l < p; l++) S2[j][l] += w * x[j] * x[l]; }
  });
  const g = new Array(p).fill(0), H = Array.from({ length: p }, () => new Array(p).fill(0));
  let ll = 0;
  for (const i of rows.cases) for (let j = 0; j < p; j++) { ll += X[i][j] * beta[j]; g[j] += X[i][j]; }
  ll -= m * (Math.log(S0) + c);
  for (let j = 0; j < p; j++) { g[j] -= m * S1[j] / S0; for (let l = 0; l < p; l++) H[j][l] = -m * (S2[j][l] / S0 - S1[j] * S1[l] / (S0 * S0)); }
  return { ll, g, H };
}

export function createCondLogit({ dist }) {
  function condLogit(input, options = {}) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null, o = options && typeof options === 'object' ? options : {};
    if (!q || q.outcome === undefined) return refuse(ID, 'input_missing');
    const level = levelOf(o);
    if (!goodLevel(level)) return refuse(ID, 'bad_level');
    const method = o.method === undefined ? 'auto' : o.method;
    if (!['auto', 'exact', 'breslow'].includes(method)) return refuse(ID, 'bad_method');
    const y = column(q.outcome, 'outcome');
    if (y.reason) return refuse(ID, y.reason, { column: y.column });
    const n = y.values.length;
    if (n > MAXN) return refuse(ID, 'too_large');
    if (y.values.some(v => v !== 0 && v !== 1)) return refuse(ID, 'outcome_not_0_or_1');
    if (!isList(q.strata) || q.strata.length !== n) return refuse(ID, isList(q.strata) ? 'lengths_differ' : 'bad_strata', { column: 'strata' });
    const C = namedColumns(q.x, { n });
    if (C.reason) return refuse(ID, C.reason, { column: C.column });
    const p = C.names.length;
    // group the rows by set (labels compared as text; a number and its text form are one set)
    const sets = new Map();
    for (let i = 0; i < n; i++) {
      const s = q.strata[i];
      if (!((typeof s === 'number' && Number.isFinite(s)) || (typeof s === 'string' && s.trim() !== ''))) return refuse(ID, 'bad_strata', { row: i });
      const k = String(s).trim();
      let r = sets.get(k); if (!r) sets.set(k, r = { idx: [], cases: [] });
      r.idx.push(i); if (y.values[i] === 1) r.cases.push(i);
    }
    const used = [], X = Array.from({ length: n }, (_, i) => C.cols.map(c => c[i]));
    let dropped = 0, work = 0, huge = false, nUsed = 0, nCases = 0;
    for (const r of sets.values()) {
      const m = r.cases.length, nn = r.idx.length;
      if (m === 0 || m === nn) { dropped++; continue; }
      const flip = m > nn - m, inCase = new Set(r.cases);
      const first = r.idx.filter(i => inCase.has(i) !== flip), rest = r.idx.filter(i => inCase.has(i) === flip);
      used.push({ idx: [...first, ...rest], m: first.length, sign: flip ? -1 : 1, cases: r.cases, mb: m });
      work += nn * first.length * (p + 1) * (p + 1); if (lchoose(nn, first.length) > 600) huge = true; nUsed += nn; nCases += m;
    }
    if (used.length < 2 || nCases < p + 1) return refuse(ID, 'too_few_sets');
    // centre each predictor within its set (the conditional likelihood does not change) and scale to unit spread
    const scale = new Array(p).fill(0);
    for (const r of used) for (let j = 0; j < p; j++) {
      let mu = 0; for (const i of r.idx) mu += X[i][j]; mu /= r.idx.length;
      for (const i of r.idx) { X[i][j] -= mu; scale[j] += X[i][j] * X[i][j]; }
    }
    for (let j = 0; j < p; j++) {
      scale[j] = Math.sqrt(scale[j] / nUsed);
      if (!(scale[j] > 1e-12 * C.cols[j].reduce((a, v) => Math.max(a, Math.abs(v)), 0)) || !(scale[j] > 0)) return refuse(ID, 'constant_within_sets', { column: C.names[j] });   // relative (code review)
      for (const r of used) for (const i of r.idx) X[i][j] /= scale[j];
    }
    let how = method === 'breslow' ? 'breslow' : 'exact';
    const warnings = [];
    if (how === 'exact' && (work > CAP || huge)) {
      if (method === 'exact') return refuse(ID, 'too_large', { work, cap: CAP });
      how = 'breslow'; warnings.push('breslow_approximation');
    }
    if (how === 'breslow' && nUsed * (p + 1) * (p + 1) > CAP * 4) return refuse(ID, 'too_large');
    const evalAt = beta => {
      let ll = 0; const g = new Array(p).fill(0), H = Array.from({ length: p }, () => new Array(p).fill(0));
      for (const r of used) {
        const c = how === 'exact' ? exactSet(r, X, beta, p) : breslowSet(r, X, beta, p);
        if (!c || !Number.isFinite(c.ll)) return null;
        ll += c.ll; for (let j = 0; j < p; j++) { g[j] += c.g[j]; for (let l = 0; l < p; l++) H[j][l] += c.H[j][l]; }
      }
      return { ll, g, H };
    };
    let beta = new Array(p).fill(0), cur = evalAt(beta), converged = false;
    const ll0 = cur.ll;
    for (let it = 0; it < 100 && cur; it++) {
      const Inf = invert(cur.H.map(r => r.map(v => -v)));
      if (!Inf) return refuse(ID, 'separation');
      const step = Inf.map(r => r.reduce((s, v, l) => s + v * cur.g[l], 0)), dec = sum(step.map((v, j) => v * cur.g[j]));
      if (dec < 1e-18) { converged = true; break; }
      let t = 1, next = null, nb = null;
      for (let h = 0; h < 40; h++, t /= 2) {
        nb = beta.map((v, j) => v + t * step[j]);
        next = evalAt(nb);
        if (next && next.ll >= cur.ll - 1e-12 * (1 + Math.abs(cur.ll))) break;
        next = null;
      }
      if (!next) break;
      beta = nb; cur = next;
      if (beta.some(v => Math.abs(v) > 30)) return refuse(ID, 'separation');
    }
    if (!converged) return refuse(ID, 'fit_not_converged');
    const Vs = invert(cur.H.map(r => r.map(v => -v)));
    if (!Vs) return refuse(ID, 'separation');
    const b = beta.map((v, j) => v / scale[j]), V = Vs.map((r, j) => r.map((v, l) => v / (scale[j] * scale[l])));
    const lr = Math.max(0, 2 * (cur.ll - ll0));
    return { ok: true, analysis: ID, method: how, level, n: nUsed, cases: nCases, sets: used.length, setsDropped: dropped,
      coefficients: waldRows(C.names, b, V, dist, level, { exp: true }), covariance: V, logLikelihood: cur.ll, logLikelihoodNull: ll0,
      likelihoodRatio: { statistic: lr, df: p, p: dist.chi2Sf(lr, p) }, warnings };
  }
  return { condLogit };
}
