// WIP, job engine-nbreg-sides S3: NB log-link fit with theta per observation, theta ML per group. MIT, Copyright (c) 2026 Daniel Brady.
// Negative binomial GLM, log link, offset, theta per observation fixed (Infinity = Poisson). Fisher scoring.
// Returns { ok, beta, mu, logLik (without the lgamma(y+1) terms), X2 } ; solve by Gauss-Jordan (p small).
export function solve(M, v) { const n = M.length, A = M.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; if (!(Math.abs(d) > 1e-300)) return null;
    for (let j = c; j <= n; j++) A[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = c; j <= n; j++) A[r][j] -= f * A[c][j]; } }
  return A.map(r => r[n]); }
export function llObs(y, mu, th) { // log density without lgamma(y+1)
  if (th === Infinity) return y * Math.log(mu) - mu;
  let s = 0; for (let j = 0; j < y; j++) s += Math.log(th + j);
  return s - th * Math.log1p(mu / th) + (y > 0 ? y * (Math.log(mu) - Math.log(th + mu)) : 0); }
export function fitK(y, X, off, th, start) {
  const n = y.length, p = X[0] ? X[0].length : 0;
  const etaOf = b => off.map((o, i) => o + X[i].reduce((s, v, a) => s + v * b[a], 0));
  const ll = mu => y.reduce((s, v, i) => s + llObs(v, mu[i], th[i]), 0);
  let beta = start ? start.slice() : null;
  if (!beta) { // start from log mean rate on the intercept column
    const r = Math.log((y.reduce((s, v) => s + v, 0) + 0.5) / off.reduce((s, o) => s + Math.exp(o), 0)); beta = new Array(p).fill(0); if (p) beta[0] = r; }
  let mu = etaOf(beta).map(Math.exp), L = ll(mu);
  for (let it = 0; it < 100; it++) {
    const w = mu.map((m, i) => (th[i] === Infinity ? m : m / (1 + m / th[i])));
    const M = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => X.reduce((s, r, i) => s + w[i] * r[a] * r[b], 0)));
    const g = Array.from({ length: p }, (_, a) => X.reduce((s, r, i) => s + w[i] * r[a] * (y[i] - mu[i]) / mu[i], 0));
    const step = solve(M, g); if (!step) return { ok: false, reason: 'singular' };
    let t = 1, nb, nmu, nL;
    for (let h = 0; h < 30; h++) { nb = beta.map((v, a) => v + t * step[a]); nmu = etaOf(nb).map(Math.exp); nL = ll(nmu); if (nL >= L - 1e-12 && nmu.every(Number.isFinite)) break; t /= 2; }
    const done = Math.abs(nL - L) < 1e-10 * (Math.abs(L) + 1);
    beta = nb; mu = nmu; L = nL; if (done) break;
  }
  const X2 = y.reduce((s, v, i) => s + (v - mu[i]) ** 2 / (th[i] === Infinity ? mu[i] : mu[i] + mu[i] * mu[i] / th[i]), 0);
  return { ok: true, beta, mu, logLik: L, X2 };
}
// theta MLE for one group of observations at fixed means; returns { theta, se } (se of theta; Infinity when no finite max)
export function thetaML(y, mu) {
  const sc = th => { let s = 0, inf = 0; for (let i = 0; i < y.length; i++) { let d = 0, d2 = 0; for (let j = 0; j < y[i]; j++) { d += 1 / (th + j); d2 += 1 / ((th + j) ** 2); }
      s += d + Math.log(th / (th + mu[i])) + 1 - (y[i] + th) / (th + mu[i]); inf += d2 - 1 / th + 2 / (th + mu[i]) - (y[i] + th) / ((th + mu[i]) ** 2); } return { s, inf }; };
  if (sc(1e8).s > 0) return { theta: Infinity, se: null };
  // Newton on log theta with bisection fallback over [1e-4, 1e8]
  let lo = Math.log(1e-4), hi = Math.log(1e8); if (sc(1e-4).s < 0) return { theta: 1e-4, se: null };
  let t = 0; for (let it = 0; it < 200; it++) { const th = Math.exp(t), { s, inf } = sc(th); if (s > 0) lo = t; else hi = t;
    const nt = t + s * th / (inf * th * th - s * th); let next = Number.isFinite(nt) && nt > lo && nt < hi ? nt : 0.5 * (lo + hi); if (Math.abs(next - t) < 1e-12) { t = next; break; } t = next; }
  const th = Math.exp(t), { inf } = sc(th); return { theta: th, se: inf > 0 ? 1 / Math.sqrt(inf) : null };
}
// one-sided profile lower limit of theta for one group at fixed means: 2 (l(max) - l(theta)) = cut, searched on log theta
export function thetaLowerProfile(y, mu, cut = 2.705543454095404) {
  const l = th => y.reduce((s, v, i) => s + llObs(v, mu[i], th), 0), m = thetaML(y, mu);
  const top = Number.isFinite(m.theta) ? l(m.theta) : l(Infinity);
  let hi = Number.isFinite(m.theta) ? Math.log(m.theta) : Math.log(1e8), lo = Math.log(1e-6);
  if (2 * (top - l(Math.exp(lo))) < cut) return 1e-6;
  for (let k = 0; k < 100 && hi - lo > 1e-9; k++) { const mid = 0.5 * (lo + hi); if (2 * (top - l(Math.exp(mid))) > cut) lo = mid; else hi = mid; }
  return Math.exp(0.5 * (lo + hi));
}
