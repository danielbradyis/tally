// Tally nonlinear fitting: one damped Gauss-Newton / Fisher-scoring loop for objectives of the form "weighted squared
// working residuals" (statistics batch 22, 9 Dec 2026: user equations by least squares, curves by Poisson likelihood, curves
// by the Lorentzian robust loss). MIT, Copyright (c) 2026 Daniel Brady. From Marquardt (1963) J SIAM 11:431-441 (damping by
// the diagonal), Nelder and Wedderburn (1972) / Green (1984) JRSS B 46:149-192 (scoring as iteratively reweighted least
// squares), formulas only.
//
// scoringFit({ p, at, theta0, maxIter = 200 })
//   at(theta) -> null (not defined there: any value not finite, a mean not positive, ...) or { Q, J, w, r }: Q the objective
//   to be lowered (finite), J the n rows of d mean / d theta, w the n working weights (>= 0) and r the n working residuals;
//   the step solves (H + lambda diag(H)) delta = g with H = J' diag(w) J and g = J' diag(w) r (Gauss-Newton for least
//   squares with w = 1; Fisher scoring for Poisson with w = 1 / mu, r = y - mu; iteratively reweighted for an M-estimator).
//   The system is scaled to unit diagonal before the Cholesky factor, so the units of the parameters do not matter.
//   A step is taken when Q falls; lambda starts at 1e-3, is divided by 10 after a step taken and multiplied by 10 after one
//   refused. at() may also give s, the n magnitudes each working residual was computed from (|y_i| + |f_i|): then the
//   rounding floor is F = sum w_i (4 eps s_i)^2 (the expected decrease rounding alone leaves) and Q's rounding is about
//   sum 2 w_i |r_i| 4 eps s_i + n eps Q. Converged when the expected decrease g' H^-1 g is at most max(1e-20 Q, F) (or Q is
//   0, or zero(Q) is true: the caller's relative test that Q is zero up to rounding, e.g. zerotest.mjs rssIsZero). A step
//   whose Q rises by no more than Q's rounding is taken when it halves the expected decrease (Q cannot tell it apart, the
//   gradient can: IRLS converges linearly and its last steps lower Q below rounding). When no step helps any more (lambda
//   above 1e16), converged if the expected decrease is at most max(1e-20 Q, 100 F). Without s (fix round 1, 9 Dec 2026,
//   kept for other callers): a step lowering Q by at most 1e-15 Q, or lambda above 1e16, with the expected decrease at
//   most 1e-12 Q also counts as converged. Gives up
//   (not_converged) after maxIter steps taken, maxEvals (default 1000) trial points, or lambda above 1e16 otherwise,
//   (not_identifiable) when H is singular at the answer or a parameter has no effect on any value (a zero
//   diagonal of H), (not_defined_at_start) when at(theta0) is null.
// -> { ok: true, theta, Q, Hinv (inverse of H at the answer), iterations } or { ok: false, reason }.
import { chol, cholSolve, spdInverse } from '../results/sb21kit.mjs';

const EPS = 2.220446049250313e-16, C_ROUND = 4;   // rounding of one working residual: about C_ROUND eps s_i
function system(e, p) {
  const H = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p).fill(0), { J, w, r, s } = e;
  let floor = 0, qNoise = 0;
  for (let i = 0; i < J.length; i++) {
    const row = J[i], wi = w[i];
    if (s) { const ni = C_ROUND * EPS * s[i]; floor += wi * ni * ni; qNoise += 2 * wi * Math.abs(r[i]) * ni; }
    if (!wi) continue;
    for (let a = 0; a < p; a++) { const v = row[a] * wi; if (!v) continue; g[a] += v * r[i]; for (let b = a; b < p; b++) H[a][b] += v * row[b]; }
  }
  for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) H[a][b] = H[b][a];
  // floor: the expected decrease that rounding of the residuals alone gives (no step can do better); qNoise: how far
  // rounding moves Q, so that a smaller rise of Q does not show the step is worse (both null when at() gives no s)
  return s ? { H, g, floor, qNoise: qNoise + J.length * EPS * Math.abs(e.Q) } : { H, g, floor: null, qNoise: null };
}
// solve (H + lambda diag H) d = g on the unit-diagonal scale; null when not positive definite
function step(H, g, lambda) {
  const p = g.length, d = H.map((r, i) => (r[i] > 0 ? 1 / Math.sqrt(r[i]) : NaN));
  if (d.some(v => !Number.isFinite(v))) return null;
  const S = H.map((r, i) => r.map((v, j) => v * d[i] * d[j] + (i === j ? lambda : 0))), L = chol(S);
  if (!L) return null;
  const z = cholSolve(L, g.map((v, i) => v * d[i]));
  return z.map((v, i) => v * d[i]);
}

export function scoringFit({ p, at, theta0, maxIter = 200, maxEvals = 1000, zero = null }) {
  let th = Float64Array.from(theta0), e = at(th);
  if (!e || !Number.isFinite(e.Q)) return { ok: false, reason: 'not_defined_at_start' };
  let lambda = 1e-3, it = 0, evals = 0, sys = system(e, p);
  // a singular H (parameters that cannot be told apart) still gets a decrement from a slightly damped system, so the loop
  // ends and the singular H is reported below as not_identifiable rather than as not_converged
  const decrement = s => { const d = step(s.H, s.g, 0) || step(s.H, s.g, 1e-10); return d ? d.reduce((a, v, i) => a + v * s.g[i], 0) : NaN; };
  let dec = decrement(sys), converged = false;
  // with the rounding floor known (at() gives s) the stopping rule is relative to it; otherwise the relative fallbacks
  const tight = () => Math.max(1e-20 * e.Q, sys.floor || 0);
  const loose = () => (sys.floor === null ? 1e-12 * e.Q : Math.max(1e-20 * e.Q, 100 * sys.floor));
  while (it < maxIter) {
    if (sys.H.some((r, i) => !(r[i] > 0))) return { ok: false, reason: 'not_identifiable' };   // a parameter the curve does not depend on here
    if (!(e.Q > 0) || (zero && zero(e.Q)) || (Number.isFinite(dec) && dec <= tight())) { converged = true; break; }
    const d = step(sys.H, sys.g, lambda);
    if (!d) { lambda *= 10; if (lambda > 1e16) break; continue; }
    if (++evals > maxEvals) break;
    const t = th.map((v, i) => v + d[i]), en = at(t);
    let take = en && Number.isFinite(en.Q) && en.Q < e.Q, sn = null;
    // Q cannot tell the step apart from rounding: take it when the expected decrease (the gradient) falls by half
    if (!take && en && Number.isFinite(en.Q) && sys.qNoise !== null && en.Q - e.Q <= sys.qNoise) {
      sn = system(en, p); const dn = decrement(sn);
      take = Number.isFinite(dn) && dn < 0.5 * dec;
    }
    if (take) {
      const drop = e.Q - en.Q;
      th = t; e = en; it++; sys = sn || system(e, p); dec = decrement(sys);
      lambda = Math.max(lambda / 10, 1e-12);
      if (sys.floor === null && drop <= 1e-15 * e.Q && Number.isFinite(dec) && dec <= 1e-12 * e.Q) { converged = true; break; }
    } else {
      lambda *= 10;
      if (lambda > 1e16) { if (Number.isFinite(dec) && dec <= loose()) converged = true; break; }
    }
  }
  if (!converged) return { ok: false, reason: 'not_converged', iterations: it, evals };
  const Hinv = spdInverse(sys.H);
  if (!Hinv) return { ok: false, reason: 'not_identifiable' };
  return { ok: true, theta: Array.from(th), Q: e.Q, Hinv, iterations: it, evals, last: e };
}
