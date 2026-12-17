// Tally engine: ordinal (cumulative link) and multinomial logistic regression.
// Clean-room, from the formulas in Agresti, Categorical Data Analysis (3rd ed., chapters 6 and 8),
// McCullagh (1980, JRSS B 42:109), Brant (1990, Biometrics 46:1171), Peterson and Harrell (1990,
// Applied Statistics 39:205; score test and partial proportional odds),
// Albert and Anderson (1984), Venzon and Moolgavkar (1988), and for the cluster-robust variance White
// (1982, Econometrica 50:1) and Liang and Zeger (1986, Biometrika 73:13). No code from R (MASS, ordinal,
// nnet, brant, sandwich are GPL) or any other program was read before this code was written (a few lines of
// brant's printed body were seen on 19 November 2026 while explaining its different result; nothing
// from them is used); statsmodels, SciPy and R give numbers for tests. Predictions and marginal
// effects: the delta method (Agresti, chapter 16; emmeans and marginaleffects, GPL, give numbers only).
//
// Sign convention (MASTER_SPEC TA-G9-3): link P(Y <= j | x) = threshold_j - x'beta, so a positive
// coefficient (odds ratio above 1) moves the outcome towards the higher categories.
// Multinomial: log(P(Y = k | x) / P(Y = reference | x)) = x'beta_k; exp(beta) is a relative risk ratio.
//
// Fitting: Newton on the observed information (both log-likelihoods are concave), step halved
// when it leaves the valid region or lowers the likelihood. Converged when the Newton decrement
// is at most 1e-10 and no parameter moves more than 1e-8 of (1 + its size); at most 100 steps.
// Results carry codes, never words: { ok: false, reason } with reason one of `separation`,
// `not-converged`, `rank-lost`, `empty-category`, `outcome-constant`.
import { designMatrix, RANK_TOL } from '../lm/lm.mjs';

const bad = (m) => { throw new TypeError('ordinal: ' + m); };
const INTERCEPT = '(Intercept)';
const MODEL = Symbol('model');
const zeros = (n) => new Array(n).fill(0);
const square = (n) => Array.from({ length: n }, () => zeros(n));
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const norm = (a) => Math.sqrt(dot(a, a));

function makeLinks(dist) {
  const R2PI = Math.sqrt(2 * Math.PI);
  const F = (z) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
  const f = (z) => { const e = Math.exp(-Math.abs(z)); return e / ((1 + e) * (1 + e)); };
  const phi = (z) => Math.exp(-z * z / 2) / R2PI;
  return {
    logit: { F, S: (z) => F(-z), f, df: (z) => -f(z) * Math.tanh(z / 2), inv: (p) => Math.log(p / (1 - p)) },
    probit: { F: (z) => dist.normSf(-z), S: (z) => dist.normSf(z), f: phi, df: (z) => -z * phi(z), inv: (p) => dist.normInv(p) },
  };
}

// Columns to keep, left to right: a column inside the span of the kept ones before it is aliased
// (the rule and tolerance of the linear model, RANK_TOL on unit-length columns).
function liveColumns(X, w) {
  const rows = X.filter((_, i) => w[i] > 0), p = X[0].length, Q = [], kept = [];
  for (let j = 0; j < p; j++) {
    let v = rows.map((r) => r[j]);
    const size = norm(v);
    if (!(size > 0)) continue;
    for (let pass = 0; pass < 2; pass++) for (const q of Q) { const c = dot(q, v); v = v.map((x, i) => x - c * q[i]); }
    const left = norm(v);
    if (left > RANK_TOL * size) { Q.push(v.map((x) => x / left)); kept.push(j); }
  }
  return kept;
}

function prep(model, data, ordered) {
  if (model == null || data == null) bad('a model and data are needed');
  const raw = data[model.response];
  if (!raw || !(raw.length >= 1)) bad('the response "' + model.response + '" is missing or empty');
  const n = raw.length;
  Array.prototype.forEach.call(raw, (v, i) => {
    if (!(typeof v === 'string' && v !== '') && !(typeof v === 'number' && Number.isFinite(v))) bad('the response has a missing value (row ' + (i + 1) + ')');
  });
  let levels = Array.isArray(model.levels) ? model.levels.slice() : null;
  if (!levels) {
    const set = Array.from(new Set(raw));
    const numeric = set.every((v) => typeof v === 'number');
    // The order of a scale cannot be read from the alphabet: it must be given.
    if (ordered && !numeric) bad('the order of the categories (model.levels) is needed when they are text');
    // Text categories without model.levels: code-unit order (A, B, a, b), the same on every computer; it is R's
    // factor() order in the C locale, not in a language locale (en_GB: a, A, b, B). The result gives levels and the
    // reference, and model.levels or model.reference sets another.
    levels = numeric ? set.sort((a, b) => a - b) : set.map(String).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
  const where = new Map(levels.map((l, i) => [String(l), i]));
  if (where.size !== levels.length) bad('a category is repeated in model.levels');
  const y = Array.from(raw, (v) => { const i = where.get(String(v)); if (i === undefined) bad('the value "' + v + '" is not among the categories'); return i; });
  let w = new Array(n).fill(1);
  if (model.weights != null) {
    const col = data[model.weights];
    if (!col || col.length !== n) bad('the weights "' + model.weights + '" are missing or have the wrong length');
    w = Array.from(col, (v, i) => { if (!(typeof v === 'number' && Number.isFinite(v) && v >= 0)) bad('a weight must be a number, zero or above (row ' + (i + 1) + ')'); return v; });
  }
  const dm = designMatrix({ response: model.response, terms: model.terms || [], intercept: true, contrasts: model.contrasts, factors: model.factors },
    { ...data, [model.response]: new Array(n).fill(0) });
  if (dm.names[0] !== INTERCEPT && dm.assign[0] !== -1) bad('the design has no intercept column');
  const counts = zeros(levels.length);
  for (let i = 0; i < n; i++) counts[y[i]] += w[i];
  const total = counts.reduce((a, b) => a + b, 0);
  let refuse = null;
  const empty = levels.filter((_, j) => !(counts[j] > 0));
  if (levels.length < 2 || levels.length - empty.length < 2) refuse = { ok: false, reason: 'outcome-constant' };
  else if (empty.length) refuse = { ok: false, reason: 'empty-category', categories: empty };
  const kept = liveColumns(dm.X, w);
  if (kept[0] !== 0) bad('no row has a positive weight');
  const aliased = dm.names.map((name, j) => ({ column: name, term: dm.assign[j] < 0 ? INTERCEPT : dm.terms[dm.assign[j]].label, j })).filter((a) => !kept.includes(a.j)).map(({ column, term }) => ({ column, term }));
  // Every column is fitted centred on its mean and on a unit scale (divided by its largest
  // absolute deviation), so that no verdict and no digit depends on the units or the offset of
  // a predictor; results are returned in the units given (see back()).
  const used = dm.X.filter((_, i) => w[i] > 0);
  const centre = dm.names.map((_, j) => (j === 0 ? 0 : used.reduce((t, r) => t + r[j], 0) / used.length));
  const scale = dm.names.map((_, j) => { let m = 0; for (const r of used) m = Math.max(m, Math.abs(r[j] - centre[j])); return j === 0 || !(m > 0) ? 1 : m; });
  const unitX = (cols) => dm.X.map((r) => cols.map((j) => (j === 0 ? 1 : (r[j] - centre[j]) / scale[j])));
  let nullLogLik = 0;
  for (const c of counts) if (c > 0) nullLogLik += c * Math.log(c / total);
  return { n, y, w, levels, J: levels.length, dm, counts, total, kept, aliased, nullLogLik, refuse, scale, centre, unitX };
}

// Cumulative-link likelihood. Cut j (0 .. J-2) has linear predictor th[j] - sum_c x_c th[slope(c, j)].
// Returns { at(th), rows(), fitted(th) }; at() gives { ll, g, H } (H = observed information) or
// null where some observed category has no positive probability (thresholds out of order).
function cumulative({ y, X, w, J, L, P, slope }) {
  const n = y.length, p = n ? X[0].length : 0;
  const idx = Array.from({ length: J - 1 }, (_, j) => [j, ...Array.from({ length: p }, (_, c) => slope(c, j))]);
  const zeta = (th, i, j) => { let s = th[j]; const x = X[i], ix = idx[j]; for (let c = 0; c < p; c++) s -= x[c] * th[ix[c + 1]]; return s; };
  function at(th) {
    let ll = 0; const g = zeros(P), H = square(P);
    for (let i = 0; i < n; i++) {
      const wi = w[i]; if (wi === 0) continue;
      const yi = y[i], hasU = yi < J - 1, hasL = yi > 0, x = X[i];
      const u = hasU ? zeta(th, i, yi) : Infinity, l = hasL ? zeta(th, i, yi - 1) : -Infinity;
      const pi = !hasU ? L.S(l) : !hasL ? L.F(u) : l > 0 ? L.S(l) - L.S(u) : L.F(u) - L.F(l);
      if (!(pi > 0) || !Number.isFinite(pi)) return null;
      ll += wi * Math.log(pi);
      const A = hasU ? L.f(u) / pi : 0, B = hasL ? L.f(l) / pi : 0;
      const cu = hasU ? A * A - L.df(u) / pi : 0, cl = hasL ? B * B + L.df(l) / pi : 0, cx = -A * B;
      const iu = hasU ? idx[yi] : null, il = hasL ? idx[yi - 1] : null;
      for (let a = 0; a <= p; a++) {
        const va = a === 0 ? 1 : -x[a - 1];
        if (hasU) g[iu[a]] += wi * A * va;
        if (hasL) g[il[a]] -= wi * B * va;
        for (let b = 0; b <= p; b++) {
          const vb = b === 0 ? 1 : -x[b - 1], t = wi * va * vb;
          if (hasU) H[iu[a]][iu[b]] += cu * t;
          if (hasL) H[il[a]][il[b]] += cl * t;
          if (hasU && hasL) { H[iu[a]][il[b]] += cx * t; H[il[b]][iu[a]] += cx * t; }
        }
      }
    }
    return { ll, g, H };
  }
  // One row per bound of each observation: moving along d cannot lower the likelihood of that
  // observation in the limit when row . d >= 0 (upper bound rises, lower bound falls).
  function rows() {
    const out = [];
    for (let i = 0; i < n; i++) {
      if (w[i] === 0) continue;
      for (const [j, sign] of [[y[i], 1], [y[i] - 1, -1]]) {
        if (j < 0 || j > J - 2) continue;
        const r = zeros(P); r[idx[j][0]] += sign;
        for (let c = 0; c < p; c++) r[idx[j][c + 1]] -= sign * X[i][c];
        out.push({ obs: i, r });
      }
    }
    return out;
  }
  function fitted(th) {
    return X.map((_, i) => {
      const cum = Array.from({ length: J - 1 }, (_, j) => L.F(zeta(th, i, j)));
      return Array.from({ length: J }, (_, j) => (j === 0 ? cum[0] : j === J - 1 ? L.S(zeta(th, i, J - 2)) : cum[j] - cum[j - 1]));
    });
  }
  return { at, rows, fitted, zeta };
}

// Baseline-category logit likelihood. Parameters: one block of q per category other than `ref`.
function multinom({ y, X, w, J, ref }) {
  const n = y.length, q = X[0].length, P = (J - 1) * q;
  const block = (k) => (k < ref ? k : k - 1) * q;
  const probs = (th, i) => {
    const x = X[i], eta = zeros(J); let m = 0;
    for (let k = 0; k < J; k++) if (k !== ref) { let s = 0; const o = block(k); for (let c = 0; c < q; c++) s += x[c] * th[o + c]; eta[k] = s; if (s > m) m = s; }
    let sum = 0; for (let k = 0; k < J; k++) sum += Math.exp(eta[k] - m);
    const lse = m + Math.log(sum);
    return { eta, lse, pi: eta.map((e) => Math.exp(e - lse)) };
  };
  function at(th) {
    let ll = 0; const g = zeros(P), H = square(P);
    for (let i = 0; i < n; i++) {
      const wi = w[i]; if (wi === 0) continue;
      const x = X[i], { eta, lse, pi } = probs(th, i);
      ll += wi * (eta[y[i]] - lse);
      for (let k = 0; k < J; k++) {
        if (k === ref) continue;
        const ok = block(k), rk = (y[i] === k ? 1 : 0) - pi[k];
        for (let a = 0; a < q; a++) g[ok + a] += wi * rk * x[a];
        for (let m = 0; m < J; m++) {
          if (m === ref) continue;
          const om = block(m), v = wi * pi[k] * ((k === m ? 1 : 0) - pi[m]);
          for (let a = 0; a < q; a++) { const t = v * x[a], row = H[ok + a]; for (let b = 0; b < q; b++) row[om + b] += t * x[b]; }
        }
      }
    }
    return Number.isFinite(ll) ? { ll, g, H } : null;
  }
  // Rows eta_y - eta_k for every other category k: none may fall along a direction of separation.
  function rows() {
    const out = [];
    for (let i = 0; i < n; i++) {
      if (w[i] === 0) continue;
      for (let k = 0; k < J; k++) {
        if (k === y[i]) continue;
        const r = zeros(P);
        if (y[i] !== ref) for (let c = 0; c < q; c++) r[block(y[i]) + c] += X[i][c];
        if (k !== ref) for (let c = 0; c < q; c++) r[block(k) + c] -= X[i][c];
        out.push({ obs: i, r });
      }
    }
    return out;
  }
  // Per-row score contributions (weighted): row i gives w_i (1[y_i = k] - pi_ik) x_i in block k.
  function scores(th) {
    return X.map((x, i) => {
      const u = zeros(P), wi = w[i]; if (wi === 0) return u;
      const { pi } = probs(th, i);
      for (let k = 0; k < J; k++) { if (k === ref) continue; const o = block(k), rk = wi * ((y[i] === k ? 1 : 0) - pi[k]); for (let c = 0; c < q; c++) u[o + c] = rk * x[c]; }
      return u;
    });
  }
  return { at, rows, scores, fitted: (th) => X.map((_, i) => probs(th, i).pi), P, block };
}

// Cholesky of a symmetric matrix scaled to unit diagonal; null when a pivot is not above `tol`
// (singular or not positive definite to that tolerance). Used for the rank of a clustered covariance.
function unitCholesky(V, tol) {
  const n = V.length, d = V.map((r, i) => r[i]);
  if (d.some((v) => !(v > 0) || !Number.isFinite(v))) return null;
  const s = d.map((v) => 1 / Math.sqrt(v)), L = square(n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let t = (V[i][j] + V[j][i]) / 2 * s[i] * s[j];
    for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k];
    if (i === j) { if (!(t > tol)) return null; L[i][i] = Math.sqrt(t); } else L[i][j] = t / L[j][j];
  }
  // b' V^-1 b = |L^-1 (s b)|^2
  return { quad: (b) => { const z = zeros(n); let out = 0; for (let i = 0; i < n; i++) { let t = b[i] * s[i]; for (let k = 0; k < i; k++) t -= L[i][k] * z[k]; z[i] = t / L[i][i]; out += z[i] * z[i]; } return out; } };
}

export function createOrdinal({ la, dist } = {}) {
  if (!la || !dist) bad('createOrdinal needs { la, dist }');
  const links = makeLinks(dist);
  const chi2 = (x, df) => dist.chi2Sf(Math.max(0, x), df);

  // Symmetric positive definite solver on the unit-diagonal scaling of H; null when it is not.
  function factor(H) {
    const n = H.length, s = H.map((r, i) => 1 / Math.sqrt(r[i]));
    if (n === 0) return { solve: () => [], inverse: () => [] };
    if (s.some((v) => !Number.isFinite(v) || !(v > 0))) return null;
    const A = square(n);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { const v = (H[i][j] + H[j][i]) / 2 * s[i] * s[j]; if (!Number.isFinite(v)) return null; A[i][j] = v; A[j][i] = v; }
    const c = la.cholesky(A);
    if (!c.ok) return null;
    const Lm = c.L;
    const solve = (b) => {
      const z = zeros(n);
      for (let i = 0; i < n; i++) { let t = b[i] * s[i]; for (let k = 0; k < i; k++) t -= Lm[i][k] * z[k]; z[i] = t / Lm[i][i]; }
      for (let i = n - 1; i >= 0; i--) { let t = z[i]; for (let k = i + 1; k < n; k++) t -= Lm[k][i] * z[k]; z[i] = t / Lm[i][i]; }
      return z.map((v, i) => v * s[i]);
    };
    const inverse = () => { const cols = Array.from({ length: n }, (_, j) => solve(zeros(n).map((_, i) => (i === j ? 1 : 0)))); return cols.map((_, i) => cols.map((cj, j) => (cols[i][j] + cj[i]) / 2)); };
    return { solve, inverse };
  }
  const pick = (H, ix) => ix.map((i) => ix.map((j) => H[i][j]));

  function newton(at, start, { fixed = -1, maxIter = 100 } = {}) {
    let th = start.slice(), cur = at(th);
    if (!cur) return { status: 'bad-start' };
    const free = th.map((_, j) => j).filter((j) => j !== fixed);
    let status = 'max-iter', it = 0; const steps = [];
    for (it = 1; it <= maxIter; it++) {
      const fac = factor(pick(cur.H, free));
      const sol = fac && fac.solve(free.map((j) => cur.g[j]));
      if (!sol || sol.some((v) => !Number.isFinite(v))) { status = 'singular'; break; }
      const d = zeros(th.length); free.forEach((j, a) => { d[j] = sol[a]; });
      const dec = dot(d, cur.g);
      let t = 1, next = null, cand = null;
      for (let h = 0; h < 40; h++, t /= 2) {
        cand = th.map((v, j) => v + t * d[j]); next = at(cand);
        if (next && next.ll >= cur.ll - 1e-13 * (1 + Math.abs(cur.ll))) break;
        next = null;
      }
      if (!next) { status = dec <= 1e-10 && d.every((v, j) => Math.abs(v) <= 1e-8 * (1 + Math.abs(th[j]))) ? 'ok' : 'no-step'; break; }
      const small = d.every((v, j) => Math.abs(t * v) <= 1e-8 * (1 + Math.abs(th[j])));
      steps.push(d.map((v) => t * v)); th = cand; cur = next;
      if (dec <= 1e-10 && small) { status = 'ok'; break; }
    }
    return { th, ll: cur.ll, g: cur.g, H: cur.H, status, steps, start, iterations: Math.min(it, maxIter) };
  }

  // Separation (Albert and Anderson 1984, carried to these models): the estimate does not exist
  // exactly when some direction d has row . d >= 0 for every row and > 0 for one. The last Newton
  // step of a diverging fit is taken as the candidate, cleaned by projecting it onto the null
  // space of the rows it leaves unchanged, and then checked row by row on the row's own scale.
  function certificate(rows, d, unmoved) {
    if (!d || !(norm(d) > 0) || !rows.length) return null;
    const P = d.length, len = rows.map((o) => norm(o.r) || 1);
    const rel = (v) => rows.map((o, i) => dot(o.r, v) / (len[i] * norm(v)));
    let v = d, val = rel(v);
    // A row the candidate moves by less than 1e-4 of its scale is taken as unmoved and made
    // exactly so by the projection; the proof is the strict check (1e-9) after it.
    // `unmoved` (optional) names those rows instead: see diverged().
    if (!unmoved && val.some((x) => x < -1e-4)) return null;
    const flat = rows.filter((_, i) => (unmoved ? unmoved[i] : Math.abs(val[i]) <= 1e-4));
    if (flat.length) {
      const G = square(P);
      for (const o of flat) { const s = norm(o.r) || 1; for (let a = 0; a < P; a++) if (o.r[a] !== 0) for (let b = 0; b < P; b++) G[a][b] += o.r[a] * o.r[b] / (s * s); }
      const e = la.eigSym(G), top = Math.max(...e.values, 0);
      const proj = zeros(P);
      e.values.forEach((ev, k) => {
        if (ev > 1e-10 * Math.max(top, 1)) return;
        const col = e.vectors.map((r) => r[k]), c = dot(col, d);
        for (let a = 0; a < P; a++) proj[a] += c * col[a];
      });
      if (!(norm(proj) > 1e-6 * norm(d))) return null;
      v = proj; val = rel(v);
    }
    if (val.some((x) => x < -1e-9)) return null;
    const strict = val.map((x) => x > 1e-9);
    if (!strict.some(Boolean)) return null;
    const byObs = new Map();
    rows.forEach((o, i) => byObs.set(o.obs, (byObs.has(o.obs) ? byObs.get(o.obs) : true) && strict[i]));
    return { kind: Array.from(byObs.values()).every(Boolean) ? 'complete' : 'quasi', direction: v.map((x) => x / norm(v)) };
  }

  // Candidates, newest first: the last steps of the diverging fit, then its whole path. Any that
  // passes is a proof. The kind is complete when a candidate raises every row, or when the
  // likelihood has reached its ceiling of 1 for every observation (log-likelihood 0).
  function diverged(res, lik, total) {
    if (res.status === 'bad-start') return null;
    const rows = lik.rows(), tries = [...res.steps.slice().reverse(), res.th.map((v, j) => v - res.start[j])];
    // and the flattest direction of the likelihood at the last point, both ways
    const e = res.H.every((r) => r.every(Number.isFinite)) ? la.eigSym(res.H.map((r, i) => r.map((v, j) => (v + res.H[j][i]) / 2))) : null;
    if (e) { const v = e.vectors.map((r) => r[0]); tries.push(v, v.map((x) => -x)); }
    tries.push(res.th); // the last point itself: it passes when every observation is on the right side of its bounds
    // Directions that pass add up to one that passes and raises every row any of them raises.
    let found = null; const sum = zeros(res.th.length);
    for (const d of tries) {
      const c = certificate(rows, d); if (!c) continue;
      c.direction.forEach((v, k) => { sum[k] += v; });
      found = certificate(rows, sum) || c; if (found.kind === 'complete') break;
    }
    // Last, the rows the fit itself has not pushed far (bound below `near` on the link scale)
    // are taken as the unmoved ones and the path is projected off them.
    const path = tries[res.steps.length], at = rows.map((o) => dot(o.r, res.th));
    for (const near of [4, 8, 12, 16]) { if (found) break; found = certificate(rows, path, at.map((v) => v <= near)); }
    if (found && res.ll > -1e-8 * total) found.kind = 'complete';
    return found;
  }

  // A fit can stop as converged on separated data once the gradient is lost to rounding (seen
  // with probit). So a converged fit with a bound further than `far` from zero on the link
  // scale (a fitted probability within about 1e-7 of 0 or 1) is checked too; it is refused only
  // on a proof, so a strong but finite fit stands.
  function suspect(res, lik, far) { return lik.rows().some((o) => dot(o.r, res.th) > far); }

  function failure(res, lik, s, slopeOf) {
    const cert = diverged(res, lik, s.total);
    if (!cert && res.status === 'ok') return null;
    if (!cert) return { ok: false, reason: res.status === 'singular' ? 'rank-lost' : 'not-converged', iterations: res.iterations };
    // Name the design columns the diverging direction moves.
    const moved = new Map(); // the columns are on a unit scale already
    cert.direction.forEach((v, k) => { const j = slopeOf(k); if (j > 0) moved.set(j, Math.max(moved.get(j) || 0, Math.abs(v))); });
    const top = Math.max(...moved.values(), 0);
    const cols = Array.from(moved.keys()).filter((j) => moved.get(j) > 1e-6 * top).sort((a, b) => a - b);
    const terms = Array.from(new Set(cols.map((j) => s.dm.terms[s.dm.assign[j]].label)));
    return { ok: false, reason: 'separation', separation: { kind: cert.kind, terms, columns: cols.map((j) => s.dm.names[j]) }, fallback: 'not-available', iterations: res.iterations };
  }

  // From the fitted (centred, unit-scale) parameters to the units given: est = T th, cov = T C T'.
  function back(T, th, C) {
    const P = th.length, TC = T.map((r) => C[0].map((_, j) => r.reduce((t, v, k) => t + v * C[k][j], 0)));
    const cov = TC.map((r) => T.map((r2) => dot(r, r2)));
    for (let i = 0; i < P; i++) for (let j = 0; j < i; j++) { const v = (cov[i][j] + cov[j][i]) / 2; cov[i][j] = v; cov[j][i] = v; }
    return { est: T.map((r) => dot(r, th)), cov };
  }

  const hide = (out, m) => Object.defineProperty(out, MODEL, { value: m, enumerable: false });
  const overall = (ll, ll0, df) => (df > 0 ? { statistic: 2 * (ll - ll0), df, p: chi2(2 * (ll - ll0), df) } : null);

  /** Proportional-odds (cumulative logit or probit) regression. */
  function fit(model, data) {
    const linkName = model && model.link ? model.link : 'logit', L = links[linkName];
    if (!L) bad('link must be "logit" or "probit"');
    const s = prep(model, data, true);
    if (s.refuse) return s.refuse;
    const { J, dm } = s, cols = s.kept.slice(1), p = cols.length, P = J - 1 + p;
    const X = s.unitX(cols), unit = [...new Array(J - 1).fill(1), ...cols.map((j) => s.scale[j])];
    // threshold_j = fitted threshold_j + sum_c beta_c centre_c; beta_c = fitted beta_c / scale_c
    const T = square(P);
    for (let k = 0; k < P; k++) { T[k][k] = 1 / unit[k]; if (k < J - 1) cols.forEach((j, c) => { T[k][J - 1 + c] = s.centre[j] / s.scale[j]; }); }
    const lik = cumulative({ y: s.y, X, w: s.w, J, L, P, slope: (c) => J - 1 + c });
    const start = zeros(P); let cum = 0;
    for (let j = 0; j < J - 1; j++) { cum += s.counts[j]; start[j] = L.inv(cum / s.total); }
    const res = newton(lik.at, start);
    if (res.status !== 'ok' || suspect(res, lik, linkName === 'probit' ? 5.2 : 16)) { const no = failure(res, lik, s, (k) => (k < J - 1 ? -1 : cols[k - (J - 1)])); if (no) return no; }
    const fac = factor(res.H);
    if (!fac) return { ok: false, reason: 'rank-lost', iterations: res.iterations };
    const covUnit = fac.inverse(), { est, cov } = back(T, res.th, covUnit), se = cov.map((r, i) => Math.sqrt(r[i]));
    const names = dm.names.slice(1), spread = (f) => names.map((_, j) => { const c = cols.indexOf(j + 1); return c < 0 ? NaN : f(J - 1 + c); });
    const coefficients = spread((k) => est[k]), z = spread((k) => est[k] / se[k]);
    const thresholdNames = Array.from({ length: J - 1 }, (_, j) => s.levels[j] + '|' + s.levels[j + 1]);
    // model.cluster (holders): the parts a cluster-robust variance needs, in the units given (see clusterParts).
    let cluster = null;
    if (model.cluster != null) {
      const ci = clusterIndex(model, data, s);
      if (ci.G < 5) return { ok: false, reason: 'too-few-clusters', clusters: ci.G };
      const Tinv = square(P);
      for (let k = 0; k < P; k++) { Tinv[k][k] = unit[k]; if (k < J - 1) cols.forEach((j, c) => { Tinv[k][J - 1 + c] = -s.centre[j]; }); }
      cluster = clusterParts(ci, res.th, covUnit, T, Tinv, (rows) => cumulative({ y: rows.map((i) => s.y[i]), X: rows.map((i) => X[i]), w: rows.map((i) => s.w[i]), J, L, P, slope: (c) => J - 1 + c }).at(res.th));
    }
    const out = {
      ok: true, kind: 'cumulative', link: linkName, levels: s.levels, n: s.n, counts: s.counts,
      thresholds: est.slice(0, J - 1), seThresholds: se.slice(0, J - 1), thresholdNames,
      names, coefficients, se: spread((k) => se[k]), statistic: z, statisticType: 'z', pValues: z.map((v) => (Number.isNaN(v) ? NaN : 2 * dist.normSf(Math.abs(v)))),
      oddsRatios: linkName === 'logit' ? coefficients.map(Math.exp) : null,
      cov, covNames: [...thresholdNames, ...cols.map((j) => dm.names[j])],
      logLik: res.ll, logLikNull: s.nullLogLik, deviance: -2 * res.ll, df: P, aic: -2 * res.ll + 2 * P,
      lrOverall: overall(res.ll, s.nullLogLik, p), fitted: lik.fitted(res.th),
      linearPredictor: dm.X.map((r) => cols.reduce((t, j, c) => t + r[j] * est[J - 1 + c], 0)), aliased: s.aliased, iterations: res.iterations,
      terms: dm.terms.map((t) => t.label),
    };
    if (cluster) out.cluster = { ...cluster, covNames: out.covNames, se: spread((k) => Math.sqrt(cluster.cov[k][k])) };
    return hide(out, { kind: 'cumulative', at: lik.at, th: res.th, ll: res.ll, cov: covUnit, unit, labels: out.covNames, slopes: cols.map((_, c) => J - 1 + c), model, data, s, cols, X, L, refit: fit });
  }

  /** Multinomial (baseline-category) logistic regression. */
  function multinomial(model, data) {
    const s = prep(model, data, false);
    if (s.refuse) return s.refuse;
    const { J, dm } = s, q = s.kept.length;
    const ref = model.reference == null ? 0 : s.levels.map(String).indexOf(String(model.reference));
    if (ref < 0) bad('the reference category "' + model.reference + '" is not among the categories');
    const X = s.unitX(s.kept);
    const lik = multinom({ y: s.y, X, w: s.w, J, ref }), P = lik.P, unit = Array.from({ length: P }, (_, k) => s.scale[s.kept[k % q]]);
    // intercept = fitted intercept - sum_c beta_c centre_c; beta_c = fitted beta_c / scale_c
    const T = square(P);
    for (let k = 0; k < P; k++) { T[k][k] = 1 / unit[k]; if (k % q === 0) for (let c = 1; c < q; c++) T[k][k + c] = -s.centre[s.kept[c]] / s.scale[s.kept[c]]; }
    const others = s.levels.map((_, k) => k).filter((k) => k !== ref);
    const start = zeros(P);
    for (const k of others) start[lik.block(k)] = Math.log(s.counts[k] / s.counts[ref]);
    const res = newton(lik.at, start);
    if (res.status !== 'ok' || suspect(res, lik, 16)) { const no = failure(res, lik, s, (k) => s.kept[k % q]); if (no) return no; }
    const fac = factor(res.H);
    if (!fac) return { ok: false, reason: 'rank-lost', iterations: res.iterations };
    const covUnit = fac.inverse(), { est, cov } = back(T, res.th, covUnit), se = cov.map((r, i) => Math.sqrt(r[i])), zq = dist.normInv(0.975);
    const table = (f) => others.map((k) => dm.names.map((_, j) => { const c = s.kept.indexOf(j); return c < 0 ? NaN : f(lik.block(k) + c); }));
    let cluster;
    if (model.cluster != null) { cluster = clustered(model, data, s, lik, res.th, covUnit, T, est, table, others, q); if (!cluster.ok) return cluster.refusal; }
    const coefficients = table((i) => est[i]), z = table((i) => est[i] / se[i]);
    const labels = others.flatMap((k) => s.kept.map((j) => s.levels[k] + ':' + dm.names[j]));
    const out = {
      ok: true, kind: 'multinomial', levels: s.levels, reference: s.levels[ref], outcomes: others.map((k) => s.levels[k]), n: s.n, counts: s.counts,
      names: dm.names.slice(), coefficients, se: table((i) => se[i]), statistic: z, statisticType: 'z',
      pValues: z.map((r) => r.map((v) => (Number.isNaN(v) ? NaN : 2 * dist.normSf(Math.abs(v))))),
      relativeRiskRatios: coefficients.map((r) => r.map(Math.exp)),
      rrrWald: table((i) => [Math.exp(est[i] - zq * se[i]), Math.exp(est[i] + zq * se[i])]),
      cov, covNames: labels, logLik: res.ll, logLikNull: s.nullLogLik, deviance: -2 * res.ll, df: P, aic: -2 * res.ll + 2 * P,
      lrOverall: overall(res.ll, s.nullLogLik, (J - 1) * (q - 1)), fitted: lik.fitted(res.th), aliased: s.aliased, iterations: res.iterations,
      terms: dm.terms.map((t) => t.label),
    };
    if (cluster) out.cluster = cluster.out;
    const slopes = others.flatMap((k) => s.kept.map((_, c) => lik.block(k) + c).slice(1));
    return hide(out, { kind: 'multinomial', at: lik.at, th: res.th, ll: res.ll, cov: covUnit, unit, labels, slopes, model, data, s, refit: multinomial });
  }

  // Cluster-robust (sandwich) covariance by holder (Liang and Zeger 1986; White 1982 for maximum
  // likelihood): V = c A^-1 B A^-1 with A the observed information, B = sum over clusters of
  // (sum of the cluster's score contributions)(same)', and c = G / (G - 1) only, as
  // sandwich::vcovCL(type = 'HC0', cadjust = TRUE) and Stata's vce(cluster) for ML commands.
  // Each coefficient: t on G - 1 df (so a one-column term test equals its t squared); each term:
  // Wald F = b'V^-1 b / q on (q, G - 1) df over its coefficients in every outcome. The score sums
  // over all clusters are zero at the estimate, so B has rank at most G - 1; the contribution to B
  // of the clusters of one group (a group that varies between holders) has rank at most that
  // group's holders - 1, since its score sums also add to zero. A term with q > G - 1 coefficients
  // (`condition: 'q-above-G-1'`), or whose block of V is singular (pivot below 1e-9 on the
  // unit-diagonal scale; `condition: 'singular'`), is refused per term, `more-coefficients-than-clusters`. Fewer than 5 clusters: the whole fit is refused,
  // `too-few-clusters` (nothing robust is given below that floor).
  // The cluster of each row (-1 for a row of weight 0), in order of first appearance.
  function clusterIndex(model, data, s) {
    const col = data[model.cluster];
    if (!col || col.length !== s.n) bad('the cluster column "' + model.cluster + '" is missing or has the wrong length');
    const index = new Map(), of = Array.from(col, (v, i) => {
      if (s.w[i] === 0) return -1;
      if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) bad('the cluster column has a missing value (row ' + (i + 1) + ')');
      const key = typeof v + ':' + v; if (!index.has(key)) index.set(key, index.size); return index.get(key);
    });
    return { of, G: index.size };
  }

  // Cumulative model with model.cluster: per cluster, the sum of its rows' scores (`scoreSums`) and its share
  // of the observed information (`shares`; they add to the information, and each is positive semi-definite
  // because the logit and probit likelihoods are log-concave), both for the parameters in the units given
  // (thresholds, then slopes: `covNames`), so that cov x shares x cov, cov x scoreSums and any contrast of the
  // returned coefficients can be used as they stand (a small-sample CR2 rule is built on them in
  // results/ordinal.mjs with survival's cr2Parts). Also the plain sandwich `cov` with the factor G / (G - 1)
  // only (sandwich::vcovCL(type = 'HC0', cadjust = TRUE)), as the multinomial fit gives, df G - 1.
  // atRows(rows) -> { g, H } of those rows at the estimate, on the fitted (unit) scale.
  function clusterParts(ci, th, covUnit, T, Tinv, atRows) {
    const { of, G } = ci, P = th.length, rowsOf = Array.from({ length: G }, () => []);
    of.forEach((g, i) => { if (g >= 0) rowsOf[g].push(i); });
    const B = square(P), scoreSums = [], shares = [];
    for (const rows of rowsOf) {
      const r = atRows(rows);
      for (let a = 0; a < P; a++) for (let b = 0; b < P; b++) B[a][b] += r.g[a] * r.g[b];
      // scores and information for est = T th: Tinv' g and Tinv' H Tinv
      const HT = r.H.map((row) => Tinv[0].map((_, b) => row.reduce((t, v, k) => t + v * Tinv[k][b], 0)));
      scoreSums.push(Tinv[0].map((_, a) => r.g.reduce((t, v, k) => t + v * Tinv[k][a], 0)));
      shares.push(Tinv[0].map((_, a) => Tinv[0].map((__, b) => { let t = 0; for (let k = 0; k < P; k++) t += Tinv[k][a] * HT[k][b]; return t; })));
    }
    for (const O of shares) for (let a = 0; a < P; a++) for (let b = 0; b < a; b++) { const v = (O[a][b] + O[b][a]) / 2; O[a][b] = v; O[b][a] = v; }
    const factorG = G / (G - 1), AB = covUnit.map((r) => B[0].map((_, j) => r.reduce((t, v, k) => t + v * B[k][j], 0)));
    const Vu = AB.map((r) => covUnit[0].map((_, j) => factorG * r.reduce((t, v, k) => t + v * covUnit[k][j], 0)));
    return { clusters: G, sizes: rowsOf.map((r) => r.length), correction: factorG, variance: 'HC0-cadjust', df: G - 1, cov: back(T, th, Vu).cov, scoreSums, shares };
  }

  function clustered(model, data, s, lik, th, covUnit, T, est, table, others, q) {
    const { of, G } = clusterIndex(model, data, s);
    if (G < 5) return { ok: false, refusal: { ok: false, reason: 'too-few-clusters', clusters: G } };
    const P = th.length, u = lik.scores(th), sums = Array.from({ length: G }, () => zeros(P));
    u.forEach((r, i) => { if (of[i] >= 0) for (let a = 0; a < P; a++) sums[of[i]][a] += r[a]; });
    const B = square(P);
    for (const g of sums) for (let a = 0; a < P; a++) { if (g[a] === 0) continue; for (let b = 0; b < P; b++) B[a][b] += g[a] * g[b]; }
    const factorG = G / (G - 1), AB = covUnit.map((r) => B[0].map((_, j) => r.reduce((t, v, k) => t + v * B[k][j], 0)));
    const Vu = AB.map((r) => covUnit[0].map((_, j) => factorG * r.reduce((t, v, k) => t + v * covUnit[k][j], 0)));
    const { cov } = back(T, th, Vu), se = cov.map((r, i) => Math.sqrt(r[i])), df = G - 1, tq = dist.tInv(0.975, df);
    // The score sums reported are those of the coefficients in the units of the data (as cov and covNames, and as
    // the cumulative model's): est = T th, so the score is Tinv' g. Per outcome block: the intercept's score as it
    // is, a slope's times its column's scale plus the intercept's times the column's centre.
    const sumsGiven = sums.map((g) => g.map((v, k) => (k % q === 0 ? v * s.scale[s.kept[0]] : v * s.scale[s.kept[k % q]] + g[k - (k % q)] * s.scale[s.kept[0]] * s.centre[s.kept[k % q]])));
    const t = table((i) => est[i] / se[i]);
    const dm = s.dm, terms = dm.terms.map((term, ti) => {
      const cs = s.kept.map((j, c) => (dm.assign[j] === ti ? c : -1)).filter((c) => c >= 0);
      const idx = others.flatMap((k) => cs.map((c) => lik.block(k) + c)), nq = idx.length;
      const base = { term: term.label, columns: cs.map((c) => dm.names[s.kept[c]]), df1: nq, df2: df };
      if (!nq) return { ...base, ok: false, reason: 'aliased' };
      if (nq > df) return { ...base, ok: false, reason: 'more-coefficients-than-clusters', condition: 'q-above-G-1' };
      // Slopes are only rescaled between the unit and the given scale, so the test is the same on both.
      const ch = unitCholesky(pick(Vu, idx), 1e-9);
      if (!ch) return { ...base, ok: false, reason: 'more-coefficients-than-clusters', condition: 'singular' };
      const F = ch.quad(idx.map((i) => th[i])) / nq;
      return { ...base, ok: true, statistic: F, p: dist.fSf(F, nq, df) };
    });
    return { ok: true, out: {
      clusters: G, correction: factorG, variance: 'HC0-cadjust', df, cov, covNames: others.flatMap((k) => s.kept.map((j) => s.levels[k] + ':' + dm.names[j])),
      se: table((i) => se[i]), statistic: t, statisticType: 't',
      pValues: t.map((r) => r.map((v) => (Number.isNaN(v) ? NaN : dist.tTwoSided(v, df)))),
      rrrWald: table((i) => [Math.exp(est[i] - tq * se[i]), Math.exp(est[i] + tq * se[i])]),
      scoreSums: sumsGiven, terms,
    } };
  }

  const inner = (f) => { const m = f && f.ok === true && f[MODEL]; if (!m) bad('a fitted model from this module is needed'); return m; };

  /**
   * Profile-likelihood limits and the likelihood-ratio test of each parameter (Venzon and
   * Moolgavkar 1988: the signed root of the deviance difference, here solved by bracketing and
   * the Illinois rule). `which`: 'slopes' (default) or a list of slope names from fit.covNames;
   * thresholds and intercepts are reported with Wald standard errors only. A side with no limit
   * is flagged open, never NaN. A partial proportional-odds fit (`partial`) is profiled the same
   * way over its per-cut and parallel slopes (names `column:cut` from its covNames); a refit that
   * would make cumulative probabilities cross at a row of the data is outside the model, so a
   * side that reaches that boundary before the limit is flagged open.
   */
  function profile(f, { level = 0.95, which = 'slopes' } = {}) {
    const m = inner(f);
    if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
    const q = dist.normInv(1 - (1 - level) / 2), expo = m.kind === 'multinomial' || m.L === links.logit;
    // A partial fit's thresholds can be profiled too (by name, or which: 'thresholds').
    const cuts = m.kind === 'partial' ? Array.from({ length: m.s.J - 1 }, (_, j) => j) : [];
    const list = which === 'slopes' ? m.slopes : which === 'thresholds' && cuts.length ? cuts
      : !Array.isArray(which) ? bad('which must be "slopes", a list of names, or "thresholds" for a partial fit')
      : which.map((name) => { const k = m.labels.indexOf(name); if (k < 0 || !(m.slopes.includes(k) || cuts.includes(k))) bad(cuts.length ? 'no slope or threshold named "' + name + '"' : 'no slope named "' + name + '"'); return k; });
    return list.map((k) => {
      const cut = cuts.includes(k), P = m.th.length;
      // A threshold in the units given is a combination of the fitted parameters: phi_k = a'theta
      // (a = row k of T, a_k = 1). It is profiled in the parameters phi (theta with coordinate k
      // replaced by phi_k): theta = N phi, N = I with row k (-a_i, 1 at k); g_phi = N'g, H_phi = N'HN.
      const a = cut ? m.T[k] : null;
      const toTheta = (ph) => { if (!cut) return ph; const t = ph.slice(); let v = ph[k]; for (let i = 0; i < P; i++) if (i !== k) v -= a[i] * ph[i]; t[k] = v; return t; };
      const at = !cut ? m.at : (ph) => {
        const r = m.at(toTheta(ph));
        if (!r) return null;
        const g = r.g.map((v, i) => (i === k ? v : v - a[i] * r.g[k]));
        const Hk = r.H[k], H = r.H.map((row, i) => row.map((v, j) => (i === k || j === k ? v : v - a[i] * Hk[j] - a[j] * Hk[i] + a[i] * a[j] * Hk[k])));
        for (let i = 0; i < P; i++) if (i !== k) { const v = r.H[k][i] - a[i] * Hk[k]; H[k][i] = v; H[i][k] = v; }
        return { ll: r.ll, g, H };
      };
      const th0 = !cut ? m.th : m.th.map((v, i) => (i === k ? a.reduce((t, ai, j) => t + ai * m.th[j], 0) : v));
      const cov0 = !cut ? m.cov : (() => { const Ma = m.cov.map((r) => a.reduce((t, ai, j) => t + ai * r[j], 0)), vk = Ma.reduce((t, v, j) => t + a[j] * v, 0); return m.cov.map((r, i) => r.map((v, j) => (i === k && j === k ? vk : i === k ? Ma[j] : j === k ? Ma[i] : v))); })();
      const est = th0[k], se = Math.sqrt(cov0[k][k]), tan = cov0.map((r) => r[k] / cov0[k][k]);
      const top = { c: est, th: th0, ll: m.ll };
      // The other parameters maximised with parameter k held at c, started along the tangent
      // of the profile path from the nearest point already solved; the move is halved when
      // the start is not a valid point (thresholds out of order).
      function held(c, from, depth = 0) {
        const st = from.th.map((v, j) => (j === k ? c : v + (c - from.c) * tan[j]));
        let r = newton(at, st, { fixed: k });
        if (r.status === 'bad-start') { const flat = from.th.slice(); flat[k] = c; r = newton(at, flat, { fixed: k }); }
        if (r.status === 'bad-start') {
          if (depth > 12) return null;
          const mid = held((c + from.c) / 2, from, depth + 1);
          return mid && held(c, mid, depth + 1);
        }
        // A refit that stopped short (near the crossing boundary of a partial fit) would overstate
        // the deviance and close the side too early: treated as failed, so the side is flagged open.
        if (r.status !== 'ok') return null;
        // A partial fit: a refit whose cumulative probabilities cross at a row of the data (the
        // likelihood stays finite when the squeezed category is not the one observed there) is
        // outside the model, as in ord.partial: treated as failed.
        if (m.kind === 'partial' && crosses(toTheta(r.th))) return null;
        return { c, th: r.th, ll: r.ll };
      }
      function crosses(th) {
        const { s } = m, J = s.J;
        for (let i = 0; i < s.n; i++) { if (s.w[i] === 0) continue; for (let j = 1; j < J - 1; j++) if (m.lik.zeta(th, i, j) <= m.lik.zeta(th, i, j - 1)) return true; }
        return false;
      }
      const root = (r) => Math.sqrt(Math.max(0, 2 * (m.ll - r.ll)));
      function side(sign) {
        // Outwards from the estimate, doubling the distance; a point that fails (a crossing refit,
        // or no valid refit) is halved back towards the last point solved, so a limit that lies
        // before the boundary is still found; the side is open when the boundary is reached first.
        let lo = top, glo = -q, c = est + sign * q * se;
        for (let e = 0, tries = 0; tries < 120; tries++) {
          const hi = held(c, lo);
          if (!hi) {
            if (Math.abs(c - lo.c) <= 1e-9 * (1 + Math.abs(lo.c))) break;
            c = (lo.c + c) / 2; continue;
          }
          let ghi = root(hi) - q;
          if (ghi < 0) { lo = hi; glo = ghi; if (++e >= 16 && Math.abs(c - est) >= q * se * 2 ** 15) break; c = est + 2 * (c - est); continue; }
          let a = lo, b = hi, ga = glo, gb = ghi;
          for (let i = 0; i < 80 && Math.abs(b.c - a.c) > 1e-10 * (1 + Math.abs(b.c)); i++) {
            const c = (a.c * gb - b.c * ga) / (gb - ga), mid = held(c, Math.abs(c - a.c) < Math.abs(c - b.c) ? a : b);
            if (!mid) break;
            const gm = root(mid) - q;
            if (gm === 0) { a = mid; b = mid; break; }
            if (gm * gb < 0) { a = b; ga = gb; } else ga /= 2;
            b = mid; gb = gm;
          }
          return { limit: Math.abs(ga) < Math.abs(gb) && a !== b ? (a.c * gb - b.c * ga) / (gb - ga) : b.c, open: false };
        }
        return { limit: sign * Infinity, open: true };
      }
      const lower = side(-1), upper = side(1), zero = cut ? null : held(0, top);
      const lr = zero ? { statistic: 2 * (m.ll - zero.ll), df: 1, p: chi2(2 * (m.ll - zero.ll), 1) } : null;
      const u = cut ? 1 : m.unit[k]; // back to the units given
      // A threshold has no test at zero and no ratio (lr and ratio null).
      return {
        name: m.labels[k], estimate: est / u, se: se / u, lower: lower.limit / u, upper: upper.limit / u, lowerOpen: lower.open, upperOpen: upper.open, level, lr,
        ratio: expo && !cut ? { estimate: Math.exp(est / u), lower: Math.exp(lower.limit / u), upper: Math.exp(upper.limit / u) } : null,
      };
    });
  }

  /** Likelihood-ratio test of a smaller model inside a bigger one (same rows, same kind). */
  function compare(small, big) {
    const a = inner(small), b = inner(big);
    if (a.kind !== b.kind || a.s.n !== b.s.n || a.L !== b.L) return { ok: false, reason: 'not-comparable' };
    const df = big.df - small.df;
    if (!(df > 0)) return { ok: false, reason: 'not-nested' };
    const statistic = 2 * (big.logLik - small.logLik);
    return { ok: true, statistic, df, p: chi2(statistic, df) };
  }

  /**
   * Likelihood-ratio test of each term, by refitting without it. A term inside a higher-order
   * term of the model (a main effect under its interaction) is not tested: `skipped: 'marginal'`.
   */
  function termTests(f) {
    const m = inner(f);
    if (m.kind === 'partial') bad('term tests need a proportional-odds or multinomial fit');
    const terms = m.s.dm.terms;
    const inside = (a, b) => a.vars.length < b.vars.length && a.vars.every((v) => b.vars.includes(v));
    return terms.map((t) => {
      if (terms.some((o) => inside(t, o))) return { term: t.label, skipped: 'marginal' };
      const small = m.refit({ ...m.model, terms: terms.filter((o) => o !== t).map((o) => o.label) }, m.data);
      if (!small.ok) return { term: t.label, ok: false, reason: small.reason };
      const df = f.df - small.df;
      if (!(df > 0)) return { term: t.label, ok: false, reason: 'aliased' };
      const statistic = 2 * (f.logLik - small.logLik);
      return { term: t.label, ok: true, statistic, df, p: chi2(statistic, df) };
    });
  }

  // Columns of each term of a cumulative fit (positions among the fitted slopes).
  function termColumns(m) {
    const { s, cols } = m;
    return s.dm.terms.map((t, ti) => ({ label: t.label, cs: cols.map((j, c) => (s.dm.assign[j] === ti ? c : -1)).filter((c) => c >= 0) })).filter((t) => t.cs.length);
  }
  // The model in which the columns cs have one slope per cut (the others keep one slope):
  // parameters are the J - 1 thresholds, then J - 1 slopes for each relaxed column, then one
  // slope for each other column. `start` is the proportional-odds estimate in this layout.
  function relaxSetup(m, cs) {
    const { s, X, L, cols } = m, J = s.J, p = cols.length;
    const pos = new Map(cs.map((c, a) => [c, a])), rest = Array.from({ length: p }, (_, c) => c).filter((c) => !pos.has(c));
    const base = (J - 1) * (1 + cs.length), P = base + rest.length;
    const slope = (c, j) => (pos.has(c) ? (J - 1) * (1 + pos.get(c)) + j : base + rest.indexOf(c));
    const lik = cumulative({ y: s.y, X, w: s.w, J, L, P, slope });
    const start = zeros(P);
    for (let j = 0; j < J - 1; j++) { start[j] = m.th[j]; for (let c = 0; c < p; c++) start[slope(c, j)] = m.th[J - 1 + c]; }
    return { lik, start, slope, P, df: cs.length * (J - 2) };
  }
  function relaxFit(m, cs) {
    const { s, X, L } = m, J = s.J, set = relaxSetup(m, cs), { lik, df } = set;
    const res = newton(lik.at, set.start);
    if (res.status !== 'ok' || suspect(res, lik, L === links.probit ? 5.2 : 16)) { const sep = diverged(res, lik, s.total); if (sep || res.status !== 'ok') return { ok: false, reason: sep ? 'separation' : 'not-converged', df }; }
    // Cumulative probabilities that cross at a row of the data (some fitted category probability
    // zero or negative): the fit is outside the model, so no estimate and no p-value.
    const rows = [];
    X.forEach((_, i) => { if (s.w[i] === 0) return; for (let j = 1; j < J - 1; j++) if (lik.zeta(res.th, i, j) <= lik.zeta(res.th, i, j - 1)) { rows.push(i); return; } });
    if (rows.length) return { ok: false, reason: 'crossing', df, rows };
    return { ok: true, ...set, res };
  }

  /**
   * Partial proportional odds (Peterson and Harrell 1990): the terms in `relax` get one slope per
   * cut, the other terms keep one slope. Wald SEs from the observed information; likelihood-ratio
   * test against the proportional-odds fit. Refused, with no estimates, when the fit's cumulative
   * probabilities cross at a row of the data (`crossing`, rows listed: a fitted category
   * probability would be zero or negative), on separation or when it does not converge.
   */
  function partial(f, { relax } = {}) {
    const m = inner(f);
    if (m.kind !== 'cumulative') bad('the partial proportional-odds model needs a cumulative model');
    const { s, cols } = m, J = s.J, p = cols.length, tc = termColumns(m);
    if (!Array.isArray(relax) || !relax.length) bad('relax must name at least one term');
    for (const t of relax) if (!s.dm.terms.some((o) => o.label === t)) bad('"' + t + '" is not a term of the model');
    if (J < 3) return { ok: false, reason: 'two-categories' };
    const cs = tc.filter((t) => relax.includes(t.label)).flatMap((t) => t.cs).sort((a, b) => a - b);
    if (!cs.length) return { ok: false, reason: 'aliased' };
    const r = relaxFit(m, cs);
    if (!r.ok) return { ...r, relax };
    const { res, slope, P, lik } = r, fac = factor(res.H);
    if (!fac) return { ok: false, reason: 'rank-lost', relax };
    // Back to the units given: slope = fitted slope / scale; threshold_j = fitted threshold_j + sum_c slope_cj centre_c.
    const T = square(P);
    for (let k = 0; k < P; k++) T[k][k] = 1;
    cols.forEach((jcol, c) => {
      const sc = s.scale[jcol];
      for (let j = 0; j < J - 1; j++) { const k = slope(c, j); T[k][k] = 1 / sc; T[j][k] += s.centre[jcol] / sc; }
    });
    const { est, cov } = back(T, res.th, fac.inverse()), se = cov.map((row, i) => Math.sqrt(row[i]));
    const thresholdNames = Array.from({ length: J - 1 }, (_, j) => s.levels[j] + '|' + s.levels[j + 1]);
    const covNames = thresholdNames.slice();
    cols.forEach((jcol, c) => { for (let j = 0; j < J - 1; j++) covNames[slope(c, j)] = s.dm.names[jcol] + (cs.includes(c) ? ':' + thresholdNames[j] : ''); });
    const columns = cols.map((jcol, c) => {
      const ks = Array.from({ length: J - 1 }, (_, j) => slope(c, j)), b = ks.map((k) => est[k]);
      return { name: s.dm.names[jcol], term: s.dm.terms[s.dm.assign[jcol]].label, parallel: !cs.includes(c), coefficients: b, se: ks.map((k) => se[k]), oddsRatios: m.L === links.logit ? b.map(Math.exp) : null };
    });
    const statistic = 2 * (res.ll - m.ll), df = r.df;
    // Kept for ord.profile: the per-cut and parallel slopes on the fitted (unit) scale.
    const slopeIx = [], unit = new Array(P).fill(1);
    cols.forEach((jcol, c) => { for (let j = 0; j < J - 1; j++) { const k = slope(c, j); unit[k] = s.scale[jcol]; if (!slopeIx.includes(k)) slopeIx.push(k); } });
    const hidden = { kind: 'partial', at: lik.at, th: res.th, ll: res.ll, cov: fac.inverse(), unit, labels: covNames, slopes: slopeIx.sort((a, b) => a - b), L: m.L, s, T, slope, cols, model: m.model, data: m.data, lik };
    return hide({
      ok: true, kind: 'partial', link: f.link, relax, levels: s.levels, n: s.n, thresholdNames,
      thresholds: est.slice(0, J - 1), seThresholds: se.slice(0, J - 1), columns, cov, covNames,
      logLik: res.ll, deviance: -2 * res.ll, df: P, aic: -2 * res.ll + 2 * P,
      lr: { statistic, df, p: chi2(statistic, df) }, fitted: lik.fitted(res.th), aliased: s.aliased, iterations: res.iterations,
    }, hidden);
  }

  /**
   * The proportional-odds check, as information (TA-G9-3).
   * `lr`: likelihood-ratio test against the model in which the slopes differ by threshold
   * (Peterson and Harrell 1990), for all terms together and for each term alone relaxed.
   * `score`: the score test of the same hypotheses (Peterson and Harrell 1990), from the
   * proportional fit alone (observed information); it exists where `lr` is refused.
   * `brant`: Brant (1990): J - 1 separate binary logistic fits of Y > j, their slopes compared by
   * a Wald test with the covariance between fits built from the binary fits' own fitted values.
   * Logit only. Equals an R route written from the paper to 1e-8; car::poTest, brant and gofcat
   * fill the (l, j) covariance block with the (j, l) block untransposed (an asymmetric matrix), so
   * they agree on one-column contrasts only (NOTES.md). Refused as 'covariance-indefinite' when the
   * joint covariance is not positive definite (`nonNested` counts rows whose probabilities are not nested).
   */
  function proportionalOdds(f) {
    const m = inner(f);
    if (m.kind !== 'cumulative') bad('the proportional-odds check needs a cumulative model');
    const { s, cols, L } = m, J = s.J, p = cols.length;
    if (J < 3) return { ok: false, reason: 'two-categories' };
    if (p === 0) return { ok: false, reason: 'no-predictors' };
    const termCols = termColumns(m);
    function relaxed(cs) {
      const r = relaxFit(m, cs);
      if (!r.ok) return r;
      const statistic = 2 * (r.res.ll - m.ll);
      return { ok: true, statistic, df: r.df, p: chi2(statistic, r.df), logLik: r.res.ll };
    }
    // Score test (Peterson and Harrell 1990): the gradient of the relaxed likelihood at the
    // proportional-odds estimate, weighted by the inverse of its observed information there.
    // Needs only the proportional fit, so it exists when the relaxed fit crosses or diverges.
    function score(cs) {
      const { lik, start, df } = relaxSetup(m, cs), at = lik.at(start);
      const fac = at && factor(at.H);
      if (!fac) return { ok: false, reason: 'rank-lost', df };
      const statistic = dot(at.g, fac.solve(at.g));
      return { ok: true, statistic, df, p: chi2(statistic, df) };
    }
    const all = Array.from({ length: p }, (_, c) => c);
    const lr = { ...relaxed(all), terms: termCols.map((t) => ({ term: t.label, ...relaxed(t.cs) })) };
    const sc = { ...score(all), terms: termCols.map((t) => ({ term: t.label, ...score(t.cs) })) };
    return { ok: true, lr, score: sc, brant: L === links.logit ? brant(m, termCols) : { ok: false, reason: 'logit-only' } };
  }

  function brant(m, termCols) {
    const { s, cols } = m, J = s.J, q = cols.length + 1, p = q - 1, n = s.n;
    const X = s.unitX([0, ...cols]);
    const fits = [];
    for (let j = 0; j < J - 1; j++) {
      const lik = multinom({ y: s.y.map((v) => (v > j ? 1 : 0)), X, w: s.w, J: 2, ref: 0 });
      const start = zeros(q); let above = 0;
      for (let k = j + 1; k < J; k++) above += s.counts[k];
      start[0] = Math.log(above / (s.total - above));
      const res = newton(lik.at, start);
      if (res.status !== 'ok' || suspect(res, lik, 16)) { const sep = diverged(res, lik, s.total); if (sep || res.status !== 'ok') return { ok: false, reason: sep ? 'separation' : 'not-converged', cut: s.levels[j] + '|' + s.levels[j + 1] }; }
      let fac = factor(res.H);
      if (!fac) return { ok: false, reason: 'rank-lost' };
      // Two more full Newton steps (quadratic convergence): the stopping rule leaves up to 1e-8 of
      // each parameter, which matters along a near-null direction (nearly collinear columns).
      for (let it = 0; it < 2; it++) {
        const d = fac.solve(res.g), nx = res.th.map((v, i) => v + d[i]), r2 = lik.at(nx);
        if (!r2 || !(r2.ll >= res.ll - 1e-12 * (1 + Math.abs(res.ll)))) break;
        const f2 = factor(r2.H); if (!f2) break;
        res.th = nx; res.ll = r2.ll; res.g = r2.g; res.H = r2.H; fac = f2;
      }
      fits.push({ beta: res.th, inv: fac.inverse(), pi: lik.fitted(res.th).map((r) => r[1]) });
    }
    // Cov(beta_j, beta_l), j <= l: (X'W_jj X)^-1 X'W_jl X (X'W_ll X)^-1, W_jl = diag(pi_l - pi_j pi_l).
    const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((t, v, k) => t + v * B[k][j], 0)));
    const N = (J - 1) * p, V = square(N);
    for (let j = 0; j < J - 1; j++) for (let l = j; l < J - 1; l++) {
      const M = square(q);
      for (let i = 0; i < n; i++) { const wt = s.w[i] * (fits[l].pi[i] - fits[j].pi[i] * fits[l].pi[i]); if (wt !== 0) for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) M[a][b] += wt * X[i][a] * X[i][b]; }
      const C = j === l ? fits[j].inv : mul(mul(fits[j].inv, M), fits[l].inv);
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) { V[j * p + a][l * p + b] = C[a + 1][b + 1]; V[l * p + b][j * p + a] = C[a + 1][b + 1]; }
    }
    function wald(cs) {
      // Contrasts: slopes at cut j (j >= 1) minus slopes at the first cut, for the columns cs.
      const D = [];
      for (let j = 1; j < J - 1; j++) for (const c of cs) { const r = zeros(N); r[c] = 1; r[j * p + c] = -1; D.push(r); }
      const beta = fits.flatMap((ft) => ft.beta.slice(1)), diff = D.map((r) => dot(r, beta));
      const DV = D.map((r) => V.map((col) => dot(r, col))), S = DV.map((r) => D.map((d2) => dot(r, d2)));
      const fac = factor(S);
      if (!fac) return { ok: false, reason: indefinite(S) ? 'covariance-indefinite' : 'rank-lost', df: D.length };
      // A block that factors but is near singular (condition number above 1e10 on the unit-diagonal
      // scale) would give an unbounded statistic: 'rank-lost' too.
      if (illConditioned(S)) return { ok: false, reason: 'rank-lost', df: D.length };
      const statistic = dot(diff, fac.solve(diff));
      return { ok: true, statistic, df: D.length, p: chi2(statistic, D.length) };
    }
    // An indefinite matrix (smallest eigenvalue on the unit-diagonal scale below -1e-9) is not a
    // covariance: the separate fits' probabilities are not nested at some rows (pi_l > pi_j, l > j),
    // usually from sparse cells. Then no Brant statistic is given, overall or per term (a
    // positive-definite sub-block of an invalid estimate is no better); singular is 'rank-lost'.
    function indefinite(S) {
      const d = S.map((r, i) => r[i]);
      if (d.some((v) => !(v > 0))) return d.some((v) => v < 0);
      const C = S.map((r, i) => r.map((v, j) => (v + S[j][i]) / 2 / Math.sqrt(d[i] * d[j])));
      return la.eigSym(C).values[0] < -1e-9;
    }
    function illConditioned(S) {
      const d = S.map((r, i) => r[i]), C = S.map((r, i) => r.map((v, j) => (v + S[j][i]) / 2 / Math.sqrt(d[i] * d[j])));
      const ev = la.eigSym(C).values;
      return !(ev[0] > 1e-10 * ev[ev.length - 1]);
    }
    const overallTest = wald(Array.from({ length: p }, (_, c) => c));
    const crossed = s.y.map((_, i) => s.w[i] > 0 && fits.some((ft, j) => j > 0 && ft.pi[i] > fits[j - 1].pi[i]));
    const nonNested = crossed.reduce((t, v) => t + (v ? 1 : 0), 0);
    const nonNestedShare = crossed.reduce((t, v, i) => t + (v ? s.w[i] : 0), 0) / s.total;
    // Per-term tests (two independent advisers, 19 November, ordinal-6): withheld when the joint
    // covariance is indefinite, and when it is singular while some rows are not nested (the
    // singularity then comes from the same invalid row covariances); with a singular joint
    // covariance and nested rows, a term whose own block is positive definite and well conditioned
    // keeps its test. Rows that are not nested with a positive definite covariance: the tests are
    // given with warning 'not-nested' (Brant's cross-covariance assumes nesting at every row).
    const withhold = overallTest.reason === 'covariance-indefinite' || (overallTest.reason === 'rank-lost' && nonNested > 0);
    const termTests = withhold
      ? termCols.map((t) => ({ term: t.label, ok: false, reason: overallTest.reason, df: t.cs.length * (J - 2) }))
      : termCols.map((t) => ({ term: t.label, ...wald(t.cs) }));
    return {
      ...overallTest, terms: termTests, nonNested, nonNestedShare, warning: nonNested > 0 && overallTest.ok ? 'not-nested' : null,
      slopes: fits.map((ft) => ft.beta.slice(1).map((v, c) => v / s.scale[cols[c]])), columns: cols.map((j) => s.dm.names[j]),
    };
  }

  // ---- Predicted probabilities and marginal effects (TA-G9-3) ----
  // Delta method on the fitted model's covariance (the multinomial cluster covariance on request):
  // a quantity g(theta) has SE sqrt(grad' V grad), with the gradient written out analytically
  // (not differenced). Predicted probabilities get a Wald interval on the logit scale mapped back
  // (or on the probability scale on request); effects a Wald interval on the probability scale,
  // as emmeans and marginaleffects report by default. A slope dP/dv of a number is the analytic derivative of the probability
  // along the design columns' derivative in v; that derivative is taken by the five-point stencil,
  // which is exact for columns of degree at most 4 in v (x, x:x, x:g, ...). A factor gives
  // differences of probabilities, each level against the first. Averages over the fit's own rows
  // use its case weights; rows given in `at` count equally.
  function predictors(m) { return Array.from(new Set(m.s.dm.terms.flatMap((t) => t.vars))); }
  function columnsOf(at, vars) {
    if (Array.isArray(at)) {
      if (!at.length) bad('at needs at least one row');
      const out = {};
      for (const v of vars) out[v] = at.map((r, i) => { if (r == null || !(v in r)) bad('the variable "' + v + '" is missing from row ' + (i + 1) + ' of at'); return r[v]; });
      return { cols: out, n: at.length };
    }
    if (at == null || typeof at !== 'object') bad('at must be an object of columns or an array of rows');
    let n = vars.length ? -1 : 1;
    for (const v of vars) {
      const c = at[v];
      if (c == null) bad('the variable "' + v + '" is missing from at');
      const len = typeof c === 'string' || typeof c === 'number' ? 1 : c.length;
      if (n < 0) n = len; else if (len !== n) bad('the columns of at have different lengths');
    }
    const out = {};
    for (const v of vars) out[v] = typeof at[v] === 'string' || typeof at[v] === 'number' ? [at[v]] : Array.from(at[v]);
    return { cols: out, n };
  }
  function designFor(m, cols, n) {
    const mod = m.model, d0 = m.s.dm;
    const dm = designMatrix({ response: mod.response, terms: mod.terms || [], intercept: true, contrasts: mod.contrasts, factors: { ...(mod.factors || {}), ...d0.factors } },
      { ...cols, [mod.response]: zeros(n) });
    if (dm.names.length !== d0.names.length || dm.names.some((nm, j) => nm !== d0.names[j])) bad('the design for at does not match the fitted model');
    dm.X.forEach((r, i) => { if (!r.every(Number.isFinite)) bad('a value in row ' + (i + 1) + ' of at is too large: the design is not finite'); });
    return dm.X;
  }
  // One row: the J category probabilities (d null) or their derivatives along the design
  // direction d, each with its gradient in the parameters (in the order of fit.cov).
  function rowQuantity(m, f, x, d) {
    const J = m.s.J;
    if (m.kind === 'cumulative') {
      const L = m.L, cols = m.cols, p = cols.length, P = J - 1 + p, b = cols.map((j) => f.coefficients[j - 1]);
      let eta = 0, a = 0;
      cols.forEach((j, c) => { eta += x[j] * b[c]; if (d) a += d[j] * b[c]; });
      const z = f.thresholds.map((t) => t - eta);
      const fz = (k) => (k < 0 || k > J - 2 ? 0 : L.f(z[k])), dfz = (k) => (k < 0 || k > J - 2 ? 0 : L.df(z[k]));
      const est = [], grad = [];
      for (let k = 0; k < J; k++) {
        const g = zeros(P), df = fz(k) - fz(k - 1);
        if (!d) {
          est.push(k === 0 ? L.F(z[0]) : k === J - 1 ? L.S(z[J - 2]) : L.F(z[k]) - L.F(z[k - 1]));
          if (k <= J - 2) g[k] += fz(k);
          if (k >= 1) g[k - 1] -= fz(k - 1);
          cols.forEach((j, c) => { g[J - 1 + c] = -df * x[j]; });
        } else {
          const ddf = dfz(k) - dfz(k - 1);
          est.push(-df * a);
          if (k <= J - 2) g[k] -= dfz(k) * a;
          if (k >= 1) g[k - 1] += dfz(k - 1) * a;
          cols.forEach((j, c) => { g[J - 1 + c] = ddf * x[j] * a - df * d[j]; });
        }
        grad.push(g);
      }
      return { est, grad };
    }
    if (m.kind === 'partial') {
      // Partial proportional odds: cut j has its own slopes b_cj (equal across cuts for a parallel
      // column, which then shares one parameter); gradients go to slope(c, j) in the order of fit.cov.
      // With d: z_j moves by -a_j along d, a_j = sum_c d_c b_cj, so dP(Y = k) = -f(z_k) a_k + f(z_(k-1)) a_(k-1).
      const L = m.L, cols = m.cols, P = f.cov.length, B = (c, j) => f.columns[c].coefficients[j];
      const z = f.thresholds.map((t, j) => t - cols.reduce((u, jc, c) => u + x[jc] * B(c, j), 0));
      const a = d ? f.thresholds.map((_, j) => cols.reduce((u, jc, c) => u + d[jc] * B(c, j), 0)) : null;
      const est = [], grad = [];
      for (let k = 0; k < J; k++) {
        const g = zeros(P);
        let e = 0;
        for (const [j, sg] of [[k, 1], [k - 1, -1]]) {
          if (j < 0 || j > J - 2) continue;
          if (!d) {
            const fz = sg * L.f(z[j]);
            g[j] += fz;
            cols.forEach((jc, c) => { g[m.slope(c, j)] -= fz * x[jc]; });
          } else {
            // term sg * (-f(z_j) a_j): d/dthreshold_j = -sg f'(z_j) a_j; d/db_cj = sg (f'(z_j) a_j x_c - f(z_j) d_c).
            const fz = L.f(z[j]), dfz = L.df(z[j]);
            e -= sg * fz * a[j];
            g[j] -= sg * dfz * a[j];
            cols.forEach((jc, c) => { g[m.slope(c, j)] += sg * (dfz * a[j] * x[jc] - fz * d[jc]); });
          }
        }
        est.push(d ? e : k === 0 ? L.F(z[0]) : k === J - 1 ? L.S(z[J - 2]) : L.F(z[k]) - L.F(z[k - 1]));
        grad.push(g);
      }
      return { est, grad, crossed: z.some((v, j) => j > 0 && v <= z[j - 1]) };
    }
    const kept = m.s.kept, q = kept.length, ref = m.s.levels.map(String).indexOf(String(f.reference));
    const others = m.s.levels.map((_, k) => k).filter((k) => k !== ref), P = others.length * q;
    const eta = zeros(J), a = zeros(J);
    others.forEach((k, o) => kept.forEach((j, c) => { const bb = f.coefficients[o][j]; eta[k] += x[j] * bb; if (d) a[k] += d[j] * bb; }));
    const top = Math.max(...eta), e = eta.map((v) => Math.exp(v - top)), sum = e.reduce((t, v) => t + v, 0), pi = e.map((v) => v / sum);
    const abar = d ? pi.reduce((t, v, k) => t + v * a[k], 0) : 0;
    const est = [], grad = [];
    for (let k = 0; k < J; k++) {
      const g = zeros(P);
      others.forEach((mm, o) => kept.forEach((j, c) => {
        const dP = pi[k] * ((k === mm ? 1 : 0) - pi[mm]) * x[j];
        g[o * q + c] = !d ? dP : dP * (a[k] - abar) + pi[k] * ((k === mm ? 1 : 0) * d[j] - pi[mm] * x[j] * (a[mm] - abar) - pi[mm] * d[j]);
      }));
      est.push(d ? pi[k] * (a[k] - abar) : pi[k]);
      grad.push(g);
    }
    return { est, grad };
  }
  function covFor(f, vcov) {
    if (vcov === 'model') return { V: f.cov, df: 0 };
    if (vcov === 'cluster') { if (!f.cluster) bad('vcov "cluster" needs a multinomial fit with model.cluster'); return { V: f.cluster.cov, df: f.cluster.df }; }
    bad('vcov must be "model" or "cluster"');
  }
  // Logistic function without overflow on either side.
  const expit = (u) => (u >= 0 ? 1 / (1 + Math.exp(-u)) : Math.exp(u) / (1 + Math.exp(u)));
  function summarise(parts, wts, V, level, df, test, interval = 'wald') {
    const J = parts[0].est.length, P = parts[0].grad[0].length, W = wts.reduce((t, v) => t + v, 0);
    const crit = df ? dist.tInv(1 - (1 - level) / 2, df) : dist.normInv(1 - (1 - level) / 2);
    const one = (est, grad) => {
      const se = grad.map((g) => { let t = 0; for (let i = 0; i < P; i++) { if (g[i] === 0) continue; let r = 0; for (let k = 0; k < P; k++) r += V[i][k] * g[k]; t += g[i] * r; } return Math.sqrt(Math.max(0, t)); });
      const out = { estimate: est, se, lower: est.map((v, k) => v - crit * se[k]), upper: est.map((v, k) => v + crit * se[k]) };
      if (!test && interval === 'logit') {
        // Wald on the logit of the probability, mapped back (always inside 0..1): logit p has
        // SE se / (p (1 - p)) by the delta method; 1 - p is the sum of the other categories
        // (no cancellation near 1). A probability of exactly 0 or 1 in floating point has no
        // finite logit: both limits are the estimate.
        est.forEach((p, k) => {
          let q = 0; for (let j = 0; j < J; j++) if (j !== k) q += est[j];
          if (!(p > 0 && q > 0)) { out.lower[k] = out.upper[k] = p; return; }
          const L = Math.log(p) - Math.log(q), h = crit * se[k] / (p * q);
          out.lower[k] = expit(L - h); out.upper[k] = expit(L + h);
        });
      }
      // A probability's Wald limit can pass 0 or 1 near the edges: flagged, not truncated.
      if (!test) out.beyondRange = est.map((_, k) => out.lower[k] < 0 || out.upper[k] > 1);
      if (test) { out.statistic = est.map((v, k) => v / se[k]); out.p = out.statistic.map((v) => (df ? dist.tTwoSided(v, df) : 2 * dist.normSf(Math.abs(v)))); }
      return out;
    };
    const est = zeros(J), grad = Array.from({ length: J }, () => zeros(P));
    parts.forEach((pt, i) => { const w = wts[i] / W; if (w === 0) return; for (let k = 0; k < J; k++) { est[k] += w * pt.est[k]; for (let c = 0; c < P; c++) grad[k][c] += w * pt.grad[k][c]; } });
    return { average: one(est, grad), rows: (r) => r.map((pt) => one(pt.est, pt.grad)) };
  }
  function setup(f, opts) {
    const m = inner(f);
    if (m.kind === 'partial' && (opts || {}).vcov === 'cluster') bad('vcov "cluster" needs a multinomial fit with model.cluster');
    const vars = predictors(m), { level = 0.95, vcov = 'model', fill = null } = opts || {};
    let at = (opts || {}).at ?? null;
    if (!(level > 0 && level < 1)) bad('level must be between 0 and 1');
    if (fill !== null && fill !== 'means') bad('fill must be "means"');
    if (typeof at === 'string' && at !== 'means') bad('at must be "means", an object of columns or an array of rows');
    // Typical values: the case-weighted mean of a number, the first (reference) level of a factor.
    // at 'means' is one row of them; fill 'means' supplies them for variables absent from at.
    let grid = null;
    if (at === 'means' || (fill === 'means' && at != null)) {
      const factors = m.s.dm.factors, w = m.s.w, W = w.reduce((t, v) => t + v, 0);
      grid = {};
      for (const v of vars) {
        if (Object.prototype.hasOwnProperty.call(factors, v)) { grid[v] = factors[v][0]; continue; }
        let mu = 0; m.data[v].forEach((u, i) => { if (w[i] > 0) mu += (w[i] / W) * u; });
        grid[v] = mu;
      }
      if (at === 'means') at = [{ ...grid }];
      else if (Array.isArray(at)) {
        // A variable absent or null in a row is filled (null entries dropped before the spread).
        const given = (r) => Object.fromEntries(Object.entries(r || {}).filter(([, u]) => u != null));
        grid = Object.fromEntries(vars.filter((v) => at.some((r) => r == null || r[v] == null)).map((v) => [v, grid[v]]));
        at = at.map((r) => ({ ...grid, ...given(r) }));
      }
      else if (typeof at === 'object') {
        // A filled column takes the length of the given ones (one row when none is given).
        const given = vars.find((v) => at[v] != null), len = given == null || typeof at[given] === 'string' || typeof at[given] === 'number' ? 1 : at[given].length;
        grid = Object.fromEntries(vars.filter((v) => at[v] == null).map((v) => [v, grid[v]]));
        at = { ...Object.fromEntries(Object.entries(grid).map(([v, u]) => [v, new Array(len).fill(u)])), ...Object.fromEntries(Object.entries(at).filter(([, u]) => u != null)) };
      }
    }
    const own = at == null, got = own ? columnsOf(m.data, vars) : columnsOf(at, vars), cols = got.cols;
    // over the fit's own rows n is the fit's row count: with no predictor there is no column to take a length from
    const n = own ? m.s.n : got.n;
    const wts = own ? m.s.w.slice() : new Array(n).fill(1);
    return { m, vars, level, at, own, cols, n, wts, grid, ...covFor(f, vcov), vcov };
  }

  /**
   * Predicted probability of each category with delta-method SEs and limits.
   * opts: { at (rows: an object of columns or an array of row objects, or 'means' for one row of
   * typical values; default the fit's own data), fill ('means': typical values for variables absent
   * from at), level (0.95), vcov ('model', or 'cluster' for a multinomial fit with model.cluster),
   * interval ('logit' (default): Wald on the logit scale mapped back, always inside 0..1; 'wald': on
   * the probability scale) }. Typical values: case-weighted mean of a number, reference (first) level of
   * a factor (not its observed proportions); null entries in at count as absent.
   * Returns { ok, kind, levels, level, vcov, interval, n (rows), clusters and warnings (only for a fit with model.cluster:
   * the cluster count, and 'model-se-ignores-clusters' unless vcov is 'cluster'), grid (typical values used, when any),
   * average: { estimate, se (probability scale), lower, upper, beyondRange (a limit below 0 or above 1) }
   * (each one per category; averaged over the rows), rows (per row; only when at is given) }.
   */
  function predict(f, opts = {}) {
    const S = setup(f, opts), interval = opts.interval ?? 'logit';
    if (interval !== 'logit' && interval !== 'wald') bad('interval must be "logit" or "wald"');
    const X = designFor(S.m, S.cols, S.n);
    const parts = X.map((x) => rowQuantity(S.m, f, x, null));
    // A partial fit whose cumulative probabilities cross at a row of at (some category probability
    // zero or negative) is outside the model there: refused, rows listed (as ord.partial does).
    const crossing = parts.map((pt, i) => (pt.crossed ? i : -1)).filter((i) => i >= 0);
    if (crossing.length) return { ok: false, reason: 'crossing', rows: crossing };
    const sm = summarise(parts, S.wts, S.V, S.level, S.df, false, interval);
    const out = { ok: true, kind: S.m.kind, levels: S.m.s.levels, level: S.level, vcov: S.vcov, interval, n: S.n, average: sm.average };
    if (S.grid) out.grid = S.grid;
    if (!S.own) out.rows = sm.rows(parts);
    // A fit that names clusters (cages, animals): n counts rows, so the clusters are named beside it, and the model SE,
    // which takes every row as independent, is given only with a warning (ask for vcov 'cluster' for cluster-level SEs).
    if (f.cluster && Number.isFinite(f.cluster.clusters)) {
      out.clusters = f.cluster.clusters;
      if (S.vcov !== 'cluster') out.warnings = ['model-se-ignores-clusters'];
    }
    return out;
  }

  /**
   * Marginal effects on the category probabilities with delta-method SEs, z tests and Wald limits.
   * A number v: the slope dP(Y = k)/dv; a factor: P(Y = k) at each level minus at the first level.
   * opts: { variables (default every predictor), at, fill, level, vcov } as predict (Wald limits on
   * the probability scale; a difference or slope is not bounded by 0..1). Returns { ok, kind,
   * levels, level, vcov, n, grid (as predict), effects: [{ variable, type: 'slope' | 'contrast', from, to (contrast),
   * ok, average: { estimate, se, lower, upper, statistic, p }, rows (only when at is given) }], refused }.
   * Also a partial fit (model covariance): an effect whose rows cross is { ok: false, reason: 'crossing',
   * rows } (a slope: row indices; a contrast: { from, to }), with no estimates; refused counts them.
   */
  function margins(f, opts = {}) {
    const S = setup(f, opts), m = S.m, factors = m.s.dm.factors;
    const wanted = opts.variables == null ? S.vars : opts.variables;
    for (const v of wanted) if (!S.vars.includes(v)) bad('"' + v + '" is not a predictor of this model');
    const X0 = designFor(m, S.cols, S.n), effects = [];
    // A partial fit whose cumulative probabilities cross at an evaluated row is outside the model
    // there: that effect alone is refused, whole (no estimate fields), with the rows listed; the
    // others stand (QUESTIONS.md, ordinal-7). A slope is checked at the row itself (the stencil
    // touches only the design); a contrast at both levels.
    const crossedRows = (parts) => parts.map((pt, i) => (pt.crossed ? i : -1)).filter((i) => i >= 0);
    let refused = 0;
    const pack = (head, parts, rows) => {
      if (rows) { refused++; effects.push({ ...head, ok: false, reason: 'crossing', rows }); return; }
      const sm = summarise(parts, S.wts, S.V, S.level, S.df, true); const e = { ...head, ok: true, average: sm.average }; if (!S.own) e.rows = sm.rows(parts); effects.push(e);
    };
    for (const v of wanted) {
      if (Object.prototype.hasOwnProperty.call(factors, v)) {
        const lv = factors[v], set = (val) => designFor(m, { ...S.cols, [v]: new Array(S.n).fill(val) }, S.n), base = set(lv[0]);
        const b = base.map((x) => rowQuantity(m, f, x, null));
        for (let l = 1; l < lv.length; l++) {
          const top = set(lv[l]).map((x) => rowQuantity(m, f, x, null)), from = crossedRows(b), to = crossedRows(top);
          const parts = top.map((t, i) => ({ est: t.est.map((e, k) => e - b[i].est[k]), grad: t.grad.map((g, k) => g.map((u, c) => u - b[i].grad[k][c])) }));
          pack({ variable: v, type: 'contrast', from: lv[0], to: lv[l] }, parts, from.length || to.length ? { from, to } : null);
        }
        continue;
      }
      const degree = Math.max(...m.s.dm.terms.map((t) => t.vars.filter((u) => u === v).length));
      if (degree > 4) bad('"' + v + '" enters a term more than four times');
      const xs = S.cols[v], own = m.data[v];
      let mu = 0; for (const u of own) mu += u / own.length;
      let spread = 0; for (const u of own) spread = Math.max(spread, Math.abs(u - mu));
      const h = xs.map((u) => Math.abs(u) + (spread > 0 ? spread : 1));
      const shift = (k) => designFor(m, { ...S.cols, [v]: xs.map((u, i) => u + k * h[i]) }, S.n);
      const p1 = shift(1), m1 = shift(-1), p2 = shift(2), m2 = shift(-2);
      const parts = X0.map((x, i) => rowQuantity(m, f, x, x.map((_, j) => (8 * (p1[i][j] - m1[i][j]) - (p2[i][j] - m2[i][j])) / (12 * h[i]))));
      const rows = crossedRows(parts);
      pack({ variable: v, type: 'slope' }, parts, rows.length ? rows : null);
    }
    const res = { ok: true, kind: m.kind, levels: m.s.levels, level: S.level, vcov: S.vcov, n: S.n, refused, effects };
    if (S.grid) res.grid = S.grid;
    return res;
  }

  return { fit, multinomial, profile, compare, termTests, proportionalOdds, partial, predict, margins };
}
