// did-14: synthetic panels with covariates for the fast covariate jackknife tests and timings.
import { normal, panel } from './band-coverage.mjs';
/** A panel from band-coverage.mjs with covariates: x1 fixed per unit, shifted by 0.6 for treated units (so the propensity
 * score has work to do without separating the groups); x2 and x3 vary over time. y gains 0.5 x1 + 0.3 x2, and with
 * trend: true also 0.3 x1 t (a trend that differs with x1, so only the covariate-adjusted estimators are unbiased). */
export function covData(n, design, seed, { weights = false, noNever = false, k = 2, trend = false } = {}) {
  const rnd = normal(seed), d = panel(n, rnd, design);
  if (noNever) d.g = d.g.map((g) => (g === 0 ? 6 : g));
  const x1 = new Map(), x = { x1: [], x2: [], x3: [] };
  d.id.forEach((u, i) => {
    if (!x1.has(u)) x1.set(u, rnd() + (d.g[i] ? 0.6 : 0));
    x.x1.push(x1.get(u)); x.x2.push(rnd()); x.x3.push(Math.abs(rnd()));
    d.y[i] += 0.5 * x.x1[i] + 0.3 * x.x2[i] + (trend ? 0.3 * x.x1[i] * d.t[i] : 0);
  });
  d.x = Object.fromEntries(Object.entries(x).slice(0, k));
  if (weights) { const w = new Map(); d.w = d.id.map((u) => { if (!w.has(u)) w.set(u, 0.5 + 2 * Math.abs(rnd())); return w.get(u); }); }
  return d;
}
