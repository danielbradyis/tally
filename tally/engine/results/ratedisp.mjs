// Tally engine, results: a rate from several units with extra-Poisson variation (catalogue row 13.5): quasi-Poisson and
// negative binomial (NB2) intervals for the pooled rate. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, formulas only:
// McCullagh and Nelder (1989) ch. 6 (quasi-likelihood, dispersion = Pearson X2 / df); Cameron and Trivedi (1998) ch. 3 (NB2 maximum likelihood).
// Formulas and refusals: tally/docs/jobs/g13-e1/DECISIONS.md, section A.
//   rateOverdispersed(events[], time[], level, { normInv, tInv }) -> { quasiPoisson, negativeBinomial } (each an object or null with a reason)
const sum = a => a.reduce((s, v) => s + v, 0);
// sum_{j<y} 1/(m+j)^p = digamma(y+m)-digamma(m) (p 1) or trigamma(m)-trigamma(y+m) (p 2); y whole
function psiDiff(y, m, p) {
  if (y <= 20000) { let s = 0; for (let j = y - 1; j >= 0; j--) s += 1 / (m + j) ** p; return s; }
  const f = x => { let a = 0; while (x < 10) { a += 1 / x ** p; x += 1; } const u = 1 / (x * x);
    return p === 1 ? -(a) + Math.log(x) - 1 / (2 * x) - u * (1 / 12 - u * (1 / 120 - u / 252)) : a + 1 / x + 1 / (2 * x * x) + (1 / (x * x * x)) * (1 / 6 - u * (1 / 30 - u / 42)); };
  return p === 1 ? f(y + m) - f(m) : f(m) - f(y + m);
}
const scoreAlpha = (a, x, mu) => { // sum of d loglik / d alpha (NB2)
  const m = 1 / a; let s = 0;
  for (let i = 0; i < x.length; i++) s += m * m * (Math.log1p(a * mu[i]) - psiDiff(x[i], m, 1)) + (x[i] - mu[i]) / (a * (1 + a * mu[i]));
  return s;
};
function betaFor(a, x, t, b0) {  // Newton for sum (x - mu) / (1 + a mu) = 0, mu = t e^b
  let b = b0;
  for (let it = 0; it < 200; it++) {
    let g = 0, h = 0;
    for (let i = 0; i < x.length; i++) { const mu = t[i] * Math.exp(b); g += (x[i] - mu) / (1 + a * mu); h += mu * (1 + a * x[i]) / (1 + a * mu) ** 2; }
    const step = g / h; b += step;
    if (!Number.isFinite(b)) return null;
    if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(b))) break;
  }
  return b;
}
export function rateOverdispersed(x, t, level, { normInv, tInv }) {
  const k = x.length, X = sum(x), T = sum(t);
  const res = { quasiPoisson: null, negativeBinomial: null };
  if (k < 2) return { quasiPoisson: null, negativeBinomial: null, overdispersionReason: 'one_unit' };
  if (X === 0) return { quasiPoisson: null, negativeBinomial: null, overdispersionReason: 'no_events' };
  const q = 1 - (1 - level) / 2, z = normInv(q), tq = tInv(q, k - 1), r = X / T;
  // quasi-Poisson
  let x2 = 0; for (let i = 0; i < k; i++) { const e = r * t[i]; x2 += (x[i] - e) ** 2 / e; }
  const phi = x2 / (k - 1);
  if (!(phi > 0)) res.quasiPoissonReason = 'dispersion_zero';
  else {
    const se = Math.sqrt(phi / X), lim = c => [r * Math.exp(-c * se), r * Math.exp(c * se)];
    res.quasiPoisson = { method: 'quasi_poisson_log_wald', level, dispersion: phi, df: k - 1, seLog: se,
      rate: { estimate: r, ci: lim(z), ciT: lim(tq) }, count: { estimate: X, ci: lim(z).map(v => v * T), ciT: lim(tq).map(v => v * T) } };
  }
  // negative binomial NB2
  const LO = Math.log(1e-6), HI = Math.log(1e6);
  let b = Math.log(r);
  const at = u => { const a = Math.exp(u), bb = betaFor(a, x, t, b); if (bb === null) return null; b = bb; return { a, b: bb, s: scoreAlpha(a, x, t.map(v => v * Math.exp(bb))) }; };
  const lo = at(LO);
  if (!lo) { res.negativeBinomialReason = 'alpha_not_finite'; return res; }
  if (!(lo.s > 0)) { res.negativeBinomialReason = 'no_overdispersion'; return res; }
  b = Math.log(r);
  const hi = at(HI);
  if (!hi) { res.negativeBinomialReason = 'alpha_not_finite'; return res; }
  if (hi.s > 0) { res.negativeBinomialReason = 'alpha_not_finite'; return res; }
  let ul = LO, uh = HI;
  for (let it = 0; it < 200 && uh - ul > 1e-15 * Math.max(1, Math.abs(ul)); it++) { const um = (ul + uh) / 2, f = at(um); if (!f) { res.negativeBinomialReason = 'alpha_not_finite'; return res; } if (f.s > 0) ul = um; else uh = um; }
  const fit = at((ul + uh) / 2), a = fit.a, bb = fit.b, m = 1 / a, mu = t.map(v => v * Math.exp(bb));
  let hbb = 0, hba = 0, haa = 0;
  for (let i = 0; i < k; i++) {
    const y = x[i], w = 1 + a * mu[i];
    hbb += mu[i] * (1 + a * y) / (w * w); hba += mu[i] * (y - mu[i]) / (w * w);
    const D1 = psiDiff(y, m, 1), D2 = psiDiff(y, m, 2), g = Math.log1p(mu[i] / m) - D1, gp = -mu[i] / (m * (m + mu[i])) + D2;
    const dT1dm = 2 * m * g + m * m * gp, den = a + a * a * mu[i];
    haa += -m * m * dT1dm - (y - mu[i]) * (1 + 2 * a * mu[i]) / (den * den);
  }
  // information matrix (negative Hessian): [[hbb, hba], [hba, -haa]]
  const p = hbb, qq = hba, rr = -haa, det = p * rr - qq * qq;
  if (!(p > 0 && rr > 0 && det > 0)) { res.negativeBinomialReason = 'information_not_positive'; return res; }
  const se = Math.sqrt(rr / det), est = Math.exp(bb), lim = c => [Math.exp(bb - c * se), Math.exp(bb + c * se)];
  res.negativeBinomial = { method: 'nb2_log_wald', level, alpha: a, theta: m, seLog: se, logLik: nbLogLik(x, mu, m),
    rate: { estimate: est, ci: lim(z) }, count: { estimate: est * T, ci: lim(z).map(v => v * T) } };
  return res;
}
// ln Gamma for whole y + 1 (log factorial by summing) and for m > 0 (recurrence to m >= 10, then Stirling)
function lgam(x) { let a = 0; while (x < 10) { a += Math.log(x); x += 1; } const u = 1 / (x * x);
  return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + (1 / x) * (1 / 12 - u * (1 / 360 - u * (1 / 1260 - u / 1680))) - a; }
function nbLogLik(x, mu, m) { let s = 0; for (let i = 0; i < x.length; i++) s += lgam(x[i] + m) - lgam(m) - lgam(x[i] + 1) + m * Math.log(m / (m + mu[i])) + x[i] * Math.log(mu[i] / (m + mu[i])); return s; }
