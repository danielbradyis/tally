// Control-chart constants, exact (no rounded tables), clean-room from the formulas in
// Montgomery, Introduction to Statistical Quality Control, ch. 6, and ISO 7870-2.
//   d2(n) = E[W], d3(n) = SD[W], W = range of n standard normal values.
//   c4(n) = sqrt(2/(n-1)) * Gamma(n/2) / Gamma((n-1)/2).
// d2 = 2 * integral_0^inf [1 - Phi(x)^n - Phi(-x)^n] dx.
// E[W^2] = 2 * integral_0^inf w P(W > w) dw, P(W <= w) = n * integral phi(x) [Phi(x+w) - Phi(x)]^(n-1) dx.
// Quadrature: composite 20-point Gauss-Legendre (nodes found here by Newton's method).
// The normal distribution comes from the Boost module (tally/engine/distributions); nothing else.

const SQRT_PI = Math.sqrt(Math.PI);
const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

function legendre(order) {
  const x = [], w = [];
  for (let i = 0; i < order; i++) {
    let z = Math.cos(Math.PI * (i + 0.75) / (order + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = z;
      for (let k = 2; k <= order; k++) { const p2 = ((2 * k - 1) * z * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = order * (z * p1 - p0) / (z * z - 1);
      const dz = p1 / dp; z -= dz;
      if (Math.abs(dz) < 1e-16) break;
    }
    x.push(z); w.push(2 / ((1 - z * z) * dp * dp));
  }
  return { x, w };
}
const GL = legendre(20);

// Composite Gauss-Legendre on [a, b] with the given number of panels.
function integrate(f, a, b, panels) {
  let sum = 0;
  const h = (b - a) / panels;
  for (let p = 0; p < panels; p++) {
    const lo = a + p * h, mid = lo + h / 2;
    let s = 0;
    for (let i = 0; i < GL.x.length; i++) s += GL.w[i] * f(mid + GL.x[i] * h / 2);
    sum += s * h / 2;
  }
  return sum;
}

// c4 from the gamma function by the exact recurrence r(n) = G(n/2)/G((n-1)/2), r(2) = 1/sqrt(pi),
// r(n) = ((n-2)/2) / r(n-1). Whole n >= 2.
export function c4(n) {
  if (!Number.isInteger(n) || n < 2) return NaN;
  let r = 1 / SQRT_PI;
  for (let k = 3; k <= n; k++) r = ((k - 2) / 2) / r;
  return Math.sqrt(2 / (n - 1)) * r;
}

export function createConstants(dist) {
  const cache = new Map();
  const cdf = dist.norm_cdf, sf = dist.norm_sf;
  const phi = x => INV_SQRT_2PI * Math.exp(-x * x / 2);
  // Phi(x+w) - Phi(x), taken from the nearer tail so that nothing cancels.
  const gap = (x, w) => (x > 0 ? sf(x) - sf(x + w) : cdf(x + w) - cdf(x));
  function compute(n) {
    // 1 - Phi^n - Phi(-x)^n, by log1p and expm1 so that small tails keep their digits.
    const g = x => {
      const s = sf(x);
      return -Math.expm1(n * Math.log1p(-s)) - Math.exp(n * Math.log(s));
    };
    const d2 = 2 * integrate(g, 0, 12, 24);
    const tail = w => 1 - n * integrate(x => phi(x) * Math.pow(gap(x, w), n - 1), -10, 10, 32);
    const ew2 = 2 * integrate(w => w * tail(w), 0, 18, 36);
    return { n, d2, d3: Math.sqrt(Math.max(ew2 - d2 * d2, 0)), c4: c4(n) };
  }
  function get(n) {
    if (!Number.isInteger(n) || n < 2 || n > 200) return { n, d2: NaN, d3: NaN, c4: c4(n) };
    if (n === 2) return { n, d2: 2 / SQRT_PI, d3: Math.sqrt(2 - 4 / Math.PI), c4: c4(2) }; // closed forms
    if (!cache.has(n)) cache.set(n, compute(n));
    return cache.get(n);
  }
  return { d2: n => get(n).d2, d3: n => get(n).d3, c4, get };
}
