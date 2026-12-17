// Tally engine, results: zero-inflated Poisson and negative binomial, and the hurdle Poisson (catalogue row 8.15).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Lambert (1992) Technometrics 34:1-14, Greene (1994) NYU working paper
// EC-94-10 (the zero-inflated negative binomial), Mullahy (1986) J Econometrics 33:341-365 (hurdle) and Cameron and Trivedi
// (2013) chapter 4; formulas only.
// Zero-inflated: P(y = 0) = pi + (1 - pi) f(0), P(y) = (1 - pi) f(y) for y > 0, logit pi = gamma . z (intercept plus xZero),
// log mu = beta . x (intercept plus x); f Poisson(mu) or negative binomial NB2 (variance mu + alpha mu^2, as statsmodels
// ZeroInflatedNegativeBinomialP with p = 2). Hurdle Poisson: logit P(y > 0) = gamma . z (fitted by the GLM, ../glm/glm.mjs)
// and the positive counts zero-truncated Poisson with log mu = beta . x; the two parts are fitted apart (the likelihood
// separates) and the log-likelihood is their sum.
// Fit: maximum likelihood by Newton-Raphson with Levenberg damping and step halving, predictors centred and scaled to unit
// spread (estimates and covariance mapped back). The first derivatives per row are written out; the second derivatives per
// row are central differences of them (step 1e-5 on each linear predictor; error about 1e-10). The zero-inflated likelihood
// can have more than one maximum, so it is started from three points (pi = 0.5 with the Poisson fit of all rows; pi = 0.12;
// pi = 0.73 with the Poisson fit of the positive rows; for the negative binomial log alpha 0, -1 and 0) and the
// highest converged maximum is kept; startsAgreeing says how many reached it (within 1e-6 in log-likelihood). Converged when
// the information matrix is positive definite and the Newton decrement g' (-H)^-1 g is below 1e-14, at most 100 steps;
// no start converging is refused (fit_not_converged). A scaled coefficient or log alpha beyond 10 in size (a part at a
// boundary: no zero inflation, pi near 0 or 1, or alpha near 0, where the Poisson model is the fit) is refused as at_boundary,
// with the part named. The truncated Poisson count part of the hurdle is refused the same way beyond 15. The truncated Poisson is concave: one start.
// The Vuong test is not given (Wilson 2015, Econ Letters 127:51-53: it is not a valid test of zero inflation).
//   createZeroInfl({ dist, glm }).zeroInflated({ y, x, xZero }, { model, level })    model 'poisson' (default) | 'negative_binomial'
//   createZeroInfl({ dist, glm }).hurdle({ y, x, xZero }, { level })
// x and xZero: { name: list } (each optional; at most 20 columns each). y: whole numbers 0 to 1e6, at most 100000 rows, and
// for the zero-inflated fits rows x (parameters^2 + 20) at most 8e5 (about 3 s at the cap; too_large).
// Result: count [{ name, estimate, se, z, p, interval, rateRatio, rateRatioInterval }], zero [... with oddsRatio, of pi
// (zero-inflated) or of P(y > 0) (hurdle)], alpha { estimate, se } (negative binomial), logLikelihood, aic, n,
// zerosObserved, zerosExpected, startsAgreeing, starts.
// Refusals { ok: false, analysis, reason }: input_missing, (column reasons with column), y_not_counts, no_zeros,
// no_positive_counts, too_few_rows (fewer than parameters + 2, or fewer than 2 positive rows for a hurdle count part),
// too_large, bad_model, bad_level, fit_not_converged, at_boundary (with part), separation (hurdle zero part), collinear.
import { refuse, isList } from './sbkit.mjs';
import { namedColumns, invert, waldRows, levelOf, goodLevel } from './regkit.mjs';
import { lgamma, digamma } from '../glm/glm.mjs';

const MAXN = 100000, MAXCOL = 20;
const softplus = a => (a > 0 ? a + Math.log1p(Math.exp(-a)) : Math.log1p(Math.exp(a)));
const lae = (u, v) => (u > v ? u + Math.log1p(Math.exp(v - u)) : v + Math.log1p(Math.exp(u - v)));
const dLg = (y, r) => { if (y <= 400) { let s = 0; for (let k = 0; k < y; k++) s += Math.log(r + k); return s; } return lgamma(y + r) - lgamma(r); };
const dDg = (y, r) => { if (y <= 400) { let s = 0; for (let k = 0; k < y; k++) s += 1 / (r + k); return s; } return digamma(y + r) - digamma(r); };
const lfact = y => lgamma(y + 1);

// per-row log-likelihood and its first derivatives in the linear predictors
function rowZip(y, [a, b]) {
  const lpi = -softplus(-a), l1pi = -softplus(a), pi = Math.exp(lpi), mu = Math.exp(b);
  if (y === 0) {
    const l = lae(lpi, l1pi - mu), e = Math.exp(-mu), P0 = Math.exp(l);
    return [l, pi * (1 - pi) * (1 - e) / P0, -(1 - pi) * mu * e / P0];
  }
  return [l1pi + y * b - mu - lfact(y), -pi, y - mu];
}
function rowZinb(y, [a, b, t]) {
  const lpi = -softplus(-a), l1pi = -softplus(a), pi = Math.exp(lpi), mu = Math.exp(b), al = Math.exp(t), r = 1 / al;
  const am = al * mu, l1am = Math.log1p(am);
  if (y === 0) {
    const lf0 = -r * l1am, l = lae(lpi, l1pi + lf0), f0 = Math.exp(lf0), P0 = Math.exp(l);
    return [l, pi * (1 - pi) * (1 - f0) / P0, (1 - pi) * f0 * (-mu / (1 + am)) / P0, (1 - pi) * f0 * (r * l1am - mu / (1 + am)) / P0];
  }
  const l = l1pi + dLg(y, r) - lfact(y) - r * l1am + y * (t + b) - y * l1am;
  return [l, -pi, (y - mu) / (1 + am), -r * dDg(y, r) + r * l1am - (r + y) * am / (1 + am) + y];
}
function rowTruncPois(y, [b]) {   // y > 0
  const mu = Math.exp(b), om = -Math.expm1(-mu);   // 1 - e^-mu
  return [y * b - mu - Math.log(om) - lfact(y), y - mu / om];
}

function cholSolve(M, v) {   // M positive definite -> M^-1 v, or null
  const n = M.length, Lm = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = M[i][j]; for (let k = 0; k < j; k++) s -= Lm[i][k] * Lm[j][k];
    if (i === j) { if (!(s > 1e-300)) return null; Lm[i][i] = Math.sqrt(s); } else Lm[i][j] = s / Lm[j][j];
  }
  const z = new Array(n);
  for (let i = 0; i < n; i++) { let s = v[i]; for (let k = 0; k < i; k++) s -= Lm[i][k] * z[k]; z[i] = s / Lm[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < n; k++) s -= Lm[k][i] * z[k]; z[i] = s / Lm[i][i]; }
  return z;
}

// generic maximum likelihood over blocks: blocks[b] = rows of the scaled design (n x k_b); row(y_i, etas) -> [l, d_1..d_B]
function mlFit(ys, blocks, row, start, bound = 15) {
  const n = ys.length, B = blocks.length, ks = blocks.map(X => X[0].length), off = [], P = ks.reduce((s, k) => (off.push(s), s + k), 0);
  const etasOf = (th, i) => blocks.map((X, b) => { let s = 0; for (let j = 0; j < ks[b]; j++) s += X[i][j] * th[off[b] + j]; return s; });
  const llOf = th => { let s = 0; for (let i = 0; i < n; i++) { const v = row(ys[i], etasOf(th, i))[0]; if (!Number.isFinite(v)) return -Infinity; s += v; } return s; };
  const full = th => {
    let ll = 0; const g = new Array(P).fill(0), H = Array.from({ length: P }, () => new Array(P).fill(0)), h = 1e-5;
    for (let i = 0; i < n; i++) {
      const e = etasOf(th, i), r0 = row(ys[i], e);
      ll += r0[0];
      const D2 = Array.from({ length: B }, () => new Array(B));
      for (let b = 0; b < B; b++) {
        const ep = e.slice(), em = e.slice(); ep[b] += h; em[b] -= h;
        const rp = row(ys[i], ep), rm = row(ys[i], em);
        for (let c = 0; c < B; c++) D2[b][c] = (rp[c + 1] - rm[c + 1]) / (2 * h);
      }
      for (let b = 0; b < B; b++) {
        const xb = blocks[b][i];
        for (let j = 0; j < ks[b]; j++) {
          g[off[b] + j] += r0[b + 1] * xb[j];
          for (let c = 0; c < B; c++) {
            const d = (D2[b][c] + D2[c][b]) / 2, xc = blocks[c][i];
            for (let l = 0; l < ks[c]; l++) H[off[b] + j][off[c] + l] += d * xb[j] * xc[l];
          }
        }
      }
    }
    return { ll, g, H };
  };
  let th = start.slice(), cur = full(th);
  if (!Number.isFinite(cur.ll)) return { converged: false };
  for (let it = 0; it < 100; it++) {
    const negH = cur.H.map(r => r.map(v => -v));
    const plainStep = cholSolve(negH, cur.g);
    if (plainStep) {
      let dec = 0; for (let j = 0; j < P; j++) dec += plainStep[j] * cur.g[j];
      if (dec < 1e-14) return { converged: true, th, ll: cur.ll, cov: invert(negH), P };
    }
    let lam = plainStep ? 0 : 1e-4, moved = false;
    for (let tries = 0; tries < 12 && !moved; tries++, lam = Math.max(1e-4, lam * 10)) {
      const M = negH.map((r, j) => r.map((v, l) => (j === l ? v + lam * (Math.abs(v) + 1) : v)));
      const s = lam === 0 ? plainStep : cholSolve(M, cur.g);
      if (!s) continue;
      for (let t = 1, hv = 0; hv < 30; hv++, t /= 2) {
        const nt = th.map((v, j) => v + t * s[j]), ll = llOf(nt);
        if (ll >= cur.ll - 1e-12 * (1 + Math.abs(cur.ll))) { th = nt; cur = full(th); moved = true; break; }
      }
    }
    if (!moved || th.some(v => !Number.isFinite(v))) return { converged: false };
    if (th.some(v => Math.abs(v) > bound)) return { converged: false, boundary: true, th };
  }
  return { converged: false };
}

// a block of the design: intercept plus centred and scaled columns -> { X, map(theta part) -> original, T }
function design(cols, n) {
  const m = cols.map(c => { let s = 0; for (const v of c) s += v; return s / n; });
  const s = cols.map((c, j) => { let v = 0; for (const x of c) v += (x - m[j]) ** 2; return Math.sqrt(v / n); });
  const X = Array.from({ length: n }, (_, i) => [1, ...cols.map((c, j) => (c[i] - m[j]) / (s[j] || 1))]);
  const k = cols.length + 1, T = Array.from({ length: k }, () => new Array(k).fill(0));   // original = T . scaled
  T[0][0] = 1;
  for (let j = 0; j < cols.length; j++) { T[j + 1][j + 1] = 1 / s[j]; T[0][j + 1] = -m[j] / s[j]; }
  return { X, T, constant: s.findIndex(v => !(v > 0)) };
}

export function createZeroInfl({ dist, glm }) {
  function prepare(id, input, o) {
    const q = input && typeof input === 'object' && !isList(input) ? input : null;
    if (!q || q.y === undefined) return { no: refuse(id, 'input_missing') };
    const level = levelOf(o);
    if (!goodLevel(level)) return { no: refuse(id, 'bad_level') };
    if (!isList(q.y)) return { no: refuse(id, 'values_missing', { column: 'y' }) };
    const y = Array.from(q.y), n = y.length;
    if (y.some(v => !(Number.isInteger(v) && v >= 0 && v <= 1e6))) return { no: refuse(id, 'y_not_counts') };
    if (n > MAXN) return { no: refuse(id, 'too_large', { max: MAXN }) };
    const cx = namedColumns(q.x, { n, maxCols: MAXCOL, field: 'x', allowEmpty: true });
    if (cx.reason) return { no: refuse(id, cx.reason === 'too_many_columns' ? 'too_large' : cx.reason, { column: cx.column }) };
    const cz = namedColumns(q.xZero, { n, maxCols: MAXCOL, field: 'xZero', allowEmpty: true });
    if (cz.reason) return { no: refuse(id, cz.reason === 'too_many_columns' ? 'too_large' : cz.reason, { column: cz.column }) };
    if (!y.some(v => v === 0)) return { no: refuse(id, 'no_zeros') };
    if (!y.some(v => v > 0)) return { no: refuse(id, 'no_positive_counts') };
    return { y, n, level, cx, cz };
  }
  const back = (Ts, th, cov, off, k) => {   // the block at off of size k mapped to the original scale
    const b = Ts.map(r => r.reduce((s, v, j) => s + v * th[off + j], 0));
    const V = Ts.map(r => Ts.map(c => { let s = 0; for (let j = 0; j < k; j++) for (let l = 0; l < k; l++) s += r[j] * cov[off + j][off + l] * c[l]; return s; }));
    return { b, V };
  };
  const fexp = v => { const e = Math.exp(v); return Number.isFinite(e) && e > 0 ? e : null; };   // overflow gives null (code review of batch 11)
  const named = (rows, key) => rows.map(r => ({ ...r, [key]: fexp(r.estimate), [key + 'Interval']: [fexp(r.interval[0]), fexp(r.interval[1])] }));
  const rename = rows => rows.map(r => { const { oddsRatio, oddsRatioInterval, ...rest } = r; return rest; });

  function zeroInflated(input, options = {}) {
    const ID = 'zero_inflated', o = options && typeof options === 'object' ? options : {};
    const model = o.model === undefined ? 'poisson' : o.model;
    if (model !== 'poisson' && model !== 'negative_binomial') return refuse(ID, 'bad_model');
    const pr = prepare(ID, input, o);
    if (pr.no) return pr.no;
    const { y, n, level, cx, cz } = pr, nb = model === 'negative_binomial';
    const Dc = design(cx.cols, n), Dz = design(cz.cols, n);
    if (Dc.constant >= 0) return refuse(ID, 'collinear', { column: cx.names[Dc.constant] });
    if (Dz.constant >= 0) return refuse(ID, 'collinear', { column: cz.names[Dz.constant] });
    const kc = Dc.X[0].length, kz = Dz.X[0].length, P = kc + kz + (nb ? 1 : 0);
    if (n < P + 2) return refuse(ID, 'too_few_rows');
    if (n * (P * P + 20) > 8e5) return refuse(ID, 'too_large');
    // starts: Poisson fit (all rows, and the positive rows) by a few Newton steps on the scaled design
    const poisStart = rows => {
      const b = new Array(kc).fill(0); let m = 0; for (const i of rows) m += y[i]; b[0] = Math.log(Math.max(m / rows.length, 0.1));
      for (let it = 0; it < 25; it++) {
        const g = new Array(kc).fill(0), H = Array.from({ length: kc }, () => new Array(kc).fill(0));
        for (const i of rows) { const x = Dc.X[i]; let e = 0; for (let j = 0; j < kc; j++) e += x[j] * b[j]; const mu = Math.exp(Math.min(e, 30));
          for (let j = 0; j < kc; j++) { g[j] += (y[i] - mu) * x[j]; for (let l = 0; l < kc; l++) H[j][l] += mu * x[j] * x[l]; } }
        const s = cholSolve(H, g); if (!s) break;
        for (let j = 0; j < kc; j++) b[j] += Math.max(-3, Math.min(3, s[j]));
      }
      return b.map(v => (Number.isFinite(v) ? Math.max(-20, Math.min(20, v)) : 0));
    };
    const all = y.map((_, i) => i), pos = all.filter(i => y[i] > 0);
    const bAll = poisStart(all), bPos = poisStart(pos);
    const zs = g0 => { const z = new Array(kz).fill(0); z[0] = g0; return z; };
    let starts = [[...zs(0), ...bAll], [...zs(-2), ...bAll], [...zs(1), ...bPos]];
    if (nb) starts = starts.map((s, k) => [...s, k === 1 ? -1 : 0]);
    const blocks = nb ? [Dz.X, Dc.X, y.map(() => [1])] : [Dz.X, Dc.X];
    const fits = starts.map(s => mlFit(y, blocks, nb ? rowZinb : rowZip, s, 10));
    const ok = fits.filter(f => f.converged && f.cov);
    if (!ok.length) {
      const bd = fits.find(f => f.boundary);
      if (bd) { const j = bd.th.findIndex(v => Math.abs(v) > 10); return refuse(ID, 'at_boundary', { part: j < kz ? 'zero' : j < kz + kc ? 'count' : 'alpha' }); }
      return refuse(ID, 'fit_not_converged');
    }
    const best = ok.reduce((a, f) => (f.ll > a.ll ? f : a));
    const agree = ok.filter(f => Math.abs(f.ll - best.ll) <= 1e-6 * (1 + Math.abs(best.ll))).length;
    const z = back(Dz.T, best.th, best.cov, 0, kz), c = back(Dc.T, best.th, best.cov, kz, kc);
    const out = { ok: true, analysis: ID, model, level, n,
      count: named(rename(waldRows(['(intercept)', ...cx.names], c.b, c.V, dist, level)), 'rateRatio'),
      zero: waldRows(['(intercept)', ...cz.names], z.b, z.V, dist, level, { exp: true }) };
    if (nb) { const t = best.th[P - 1], se = Math.sqrt(best.cov[P - 1][P - 1]); out.alpha = { estimate: Math.exp(t), se: Math.exp(t) * se, logSe: se }; }
    // expected zeros
    let ez = 0;
    for (let i = 0; i < n; i++) {
      let a = 0, b = 0; for (let j = 0; j < kz; j++) a += Dz.X[i][j] * best.th[j]; for (let j = 0; j < kc; j++) b += Dc.X[i][j] * best.th[kz + j];
      const pi = 1 / (1 + Math.exp(-a)), mu = Math.exp(b);
      ez += pi + (1 - pi) * (nb ? Math.pow(1 + out.alpha.estimate * mu, -1 / out.alpha.estimate) : Math.exp(-mu));
    }
    return { ...out, logLikelihood: best.ll, aic: -2 * best.ll + 2 * P, parameters: P, zerosObserved: n - pos.length, zerosExpected: ez,
      starts: starts.length, startsConverged: ok.length, startsAgreeing: agree, warnings: agree < ok.length ? ['several_maxima'] : [] };
  }

  function hurdle(input, options = {}) {
    const ID = 'hurdle_poisson', o = options && typeof options === 'object' ? options : {};
    const pr = prepare(ID, input, o);
    if (pr.no) return pr.no;
    const { y, n, level, cx, cz } = pr;
    const pos = []; for (let i = 0; i < n; i++) if (y[i] > 0) pos.push(i);
    const Dc = design(cx.cols.map(c => pos.map(i => c[i])), pos.length);
    if (Dc.constant >= 0) return refuse(ID, 'collinear', { column: cx.names[Dc.constant], part: 'count' });
    const kc = Dc.X[0].length;
    if (pos.length < kc + 2 || n < cz.names.length + 3) return refuse(ID, 'too_few_rows');
    if (n * (kc + cz.names.length + 1) ** 2 > 4e7) return refuse(ID, 'too_large');
    // zero part: logistic regression of (y > 0) by the GLM (columns under internal names)
    const data = { h: y.map(v => (v > 0 ? 1 : 0)) }, terms = cz.names.map((_, j) => 'z' + j);
    cz.cols.forEach((c, j) => { data['z' + j] = c; });
    let gf;
    try { gf = glm.fit({ response: 'h', terms, family: 'binomial', link: 'logit', intercept: true }, data); } catch (e) { return refuse(ID, 'fit_not_converged', { part: 'zero' }); }
    if (!gf.ok) return refuse(ID, gf.reason === 'separation' ? 'separation' : 'fit_not_converged', { part: 'zero' });
    const order = ['(Intercept)', ...terms].map(t => gf.names.indexOf(t));
    if (order.some(j => j < 0) || gf.aliased.length) return refuse(ID, 'collinear', { part: 'zero' });
    const zb = order.map(j => gf.coefficients[j]), zV = order.map(j => order.map(l => gf.cov[j][l]));
    // count part: zero-truncated Poisson on the positive rows
    const yp = pos.map(i => y[i]);
    let m = 0; for (const v of yp) m += v; m /= yp.length;
    const start = new Array(kc).fill(0); start[0] = Math.log(Math.max(m - 0.5, 0.1));
    const f = mlFit(yp, [Dc.X], rowTruncPois, start);
    if (!f.converged || !f.cov) return refuse(ID, f.boundary ? 'at_boundary' : 'fit_not_converged', { part: 'count' });
    const c = back(Dc.T, f.th, f.cov, 0, kc);
    let ll0 = 0; for (let i = 0; i < n; i++) { const e = gf.linearPredictor[i]; ll0 += y[i] > 0 ? -softplus(-e) : -softplus(e); }
    const ll = ll0 + f.ll, P = kc + zb.length;
    return { ok: true, analysis: ID, level, n, nPositive: pos.length,
      count: named(rename(waldRows(['(intercept)', ...cx.names], c.b, c.V, dist, level)), 'rateRatio'),
      zero: waldRows(['(intercept)', ...cz.names], zb, zV, dist, level, { exp: true }), zeroModels: 'probability_of_a_positive_count',
      logLikelihood: ll, logLikelihoodZero: ll0, logLikelihoodCount: f.ll, aic: -2 * ll + 2 * P, parameters: P,
      zerosObserved: n - pos.length, zerosExpected: gf.fitted.reduce((s, p) => s + 1 - p, 0), warnings: [] };
  }
  return { zeroInflated, hurdle };
}
