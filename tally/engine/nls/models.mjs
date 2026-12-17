// Tally nonlinear least squares: the fixed list of named model functions, each with its
// analytic derivatives. No expression is ever parsed or evaluated here (no eval, no new Function).
// A model: { names, positive (kept > 0 by fitting on the log scale), dose (parameters on the
// x scale, for the profile search bound), f(x, th, g) -> value, filling g with d f / d th,
// starts(x, y) -> starting sets, reference (true = checked against R reference cases), canonical(th) (optional: one of several equal answers) }.
// Dose-response forms are drc's LL.3, LL.4, LL.5: c + (d - c) / (1 + (x/e)^b)^f, dose 0 kept
// (the curve is d at x = 0 when b > 0, c when b < 0).

const log1pexp = t => (t > 35 ? t : Math.log1p(Math.exp(t)));
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

// Shared pieces of the logistic family at one x: t = b (ln x - ln e), and L = ln x - ln e.
function logisticT(x, b, e) {
  if (!(x >= 0) || !(e > 0)) return [NaN, NaN];
  if (x === 0) return [b > 0 ? -Infinity : b < 0 ? Infinity : NaN, 0];
  const L = Math.log(x) - Math.log(e);
  return [b * L, L];
}

// Summary of the data used by every self-start.
function look(x, y) {
  const idx = x.map((_, i) => i).sort((i, j) => x[i] - x[j]);
  const k = Math.max(1, Math.round(x.length / 6));
  const first = mean(idx.slice(0, k).map(i => y[i])), last = mean(idx.slice(-k).map(i => y[i]));
  const pos = [...new Set(x.filter(v => v > 0))].sort((a, b) => a - b);
  const at = q => pos[Math.min(pos.length - 1, Math.floor(q * pos.length))];
  const lo = a => a.reduce((m, v) => (v < m ? v : m), Infinity), hi = a => a.reduce((m, v) => (v > m ? v : m), -Infinity);
  const ymin = lo(y), ymax = hi(y), span = (ymax - ymin) || Math.abs(ymax) || 1;
  const xmax = hi(x), xmin = lo(x);
  return { first, last, pos, mids: pos.length ? [...new Set([at(0.25), at(0.5), at(0.75)])] : [1], ymin, ymax, span, xmax, xmin, xspan: (xmax - xmin) || 1 };
}

function logisticStarts(withC, withF) {
  return (x, y) => {
    const s = look(x, y), out = [], sign = s.first >= s.last ? 1 : -1;
    for (const sg of [sign, -sign]) for (const bm of [1, 3]) for (const e of s.mids) {
      const st = { b: sg * bm, d: withC ? s.ymax + 0.02 * s.span : (sg > 0 ? s.first : s.last) || s.ymax, e };
      if (withC) st.c = s.ymin - 0.02 * s.span;
      out.push(st);
      // 5PL: the two slope signs are different curves when f != 1 (asymmetry at opposite ends), so
      // each sign also starts from f below and above 1 (decision of 18 November 2026).
      if (withF) { st.f = 1; if (bm === 1) for (const f of [0.5, 2]) out.push({ ...st, f }); }
    }
    return out;
  };
}

export const MODELS = {
  // 4PL (drc LL.4). (b, c, d) and (-b, d, c) are the same curve: the answer is given with c <= d.
  LL4: {
    xNonNegative: true, reference: true,
    names: ['b', 'c', 'd', 'e'], positive: ['e'], dose: ['e'],
    f(x, [b, c, d, e], g) {
      const [t, L] = logisticT(x, b, e), h = 1 / (1 + Math.exp(t)), q = h * (1 - h);
      g[0] = -(d - c) * q * L; g[1] = 1 - h; g[2] = h; g[3] = (d - c) * q * b / e;
      return c + (d - c) * h;
    },
    starts: logisticStarts(true, false),
    canonical: ([b, c, d, e]) => (c > d ? [-b, d, c, e] : [b, c, d, e]),
  },
  // 3PL (drc LL.3): lower limit fixed at 0.
  LL3: {
    reference: true,
    xNonNegative: true,
    names: ['b', 'd', 'e'], positive: ['e'], dose: ['e'],
    f(x, [b, d, e], g) {
      const [t, L] = logisticT(x, b, e), h = 1 / (1 + Math.exp(t)), q = h * (1 - h);
      g[0] = -d * q * L; g[1] = h; g[2] = d * q * b / e;
      return d * h;
    },
    starts: logisticStarts(false, false),
  },
  // 5PL (drc LL.5): asymmetry f > 0.
  LL5: {
    reference: true, // G3.fit5pl.2 (R nls, SciPy; refs-nls-5pl-rebuilt.json)
    xNonNegative: true,
    names: ['b', 'c', 'd', 'e', 'f'], positive: ['e', 'f'], dose: ['e'],
    f(x, [b, c, d, e, f], g) {
      const [t, L] = logisticT(x, b, e), fin = Number.isFinite(t);
      const lnh = t === -Infinity ? 0 : log1pexp(t);
      const F = t === Infinity ? 0 : Math.exp(-f * lnh);          // (1 + z)^-f
      const A = fin ? Math.exp(t - (f + 1) * lnh) : 0;            // z (1 + z)^(-f-1)
      g[0] = -(d - c) * f * A * L; g[1] = 1 - F; g[2] = F; g[3] = (d - c) * f * A * b / e;
      g[4] = F === 0 ? 0 : -(d - c) * F * lnh;
      return c + (d - c) * F;
    },
    starts: logisticStarts(true, true),
  },
  // Michaelis-Menten: Vm x / (K + x).
  MM: {
    reference: true,
    names: ['Vm', 'K'], positive: ['K'], dose: ['K'],
    f(x, [Vm, K], g) {
      const s = K + x;
      g[0] = x / s; g[1] = -Vm * x / (s * s);
      return Vm * x / s;
    },
    starts(x, y) {
      const s = look(x, y);
      return s.mids.map(K => ({ Vm: 1.1 * s.ymax, K }));
    },
  },
  // Exponential decay (k < 0) or growth (k > 0): a exp(k x).
  EXP: {
    reference: true,
    names: ['a', 'k'], positive: [], dose: [],
    f(x, [a, k], g) {
      const E = Math.exp(k * x);
      g[0] = E; g[1] = a * x * E;
      return a * E;
    },
    starts(x, y) {
      const s = look(x, y), a = s.first || s.ymax;
      const ratio = s.last / a, k0 = ratio > 0 ? Math.log(ratio) / s.xspan : -1 / s.xspan;
      return [k0, 2 * k0, k0 / 2, -1 / s.xspan, 1 / s.xspan].map(k => ({ a, k }));
    },
  },
  // Exponential approach to a plateau c: c + a exp(k x) (decay to c when k < 0).
  EXP3: {
    reference: true,
    names: ['a', 'k', 'c'], positive: [], dose: [],
    f(x, [a, k, c], g) {
      const E = Math.exp(k * x);
      g[0] = E; g[1] = a * x * E; g[2] = 1;
      return c + a * E;
    },
    starts(x, y) {
      const s = look(x, y);
      return [1, 3, 10].map(m => ({ a: s.first - s.last, k: -m / s.xspan, c: s.last }));
    },
  },
  // Rise from zero to a plateau: A (1 - exp(-k x)), k > 0.
  RISE: {
    reference: true,
    names: ['A', 'k'], positive: ['k'], dose: [],
    f(x, [A, k], g) {
      const E = Math.exp(-k * x);
      g[0] = 1 - E; g[1] = A * x * E;
      return A * (1 - E);
    },
    starts(x, y) {
      const s = look(x, y);
      return [0.5, 2, 8].map(m => ({ A: 1.1 * s.ymax, k: m / s.xspan }));
    },
  },
  // Gompertz growth: A exp(-exp(-k (x - m))); m is the x of fastest growth.
  GOMPERTZ: {
    reference: true,
    names: ['A', 'k', 'm'], positive: ['k'], dose: [],
    f(x, [A, k, m], g) {
      const u = Math.exp(-k * (x - m)), G = Math.exp(-u), Gu = u === Infinity ? 0 : G * u;
      g[0] = G; g[1] = A * Gu * (x - m); g[2] = -A * Gu * k;
      return A * G;
    },
    starts(x, y) {
      const s = look(x, y), out = [];
      for (const km of [2, 6]) for (const q of [0.3, 0.5, 0.7]) out.push({ A: 1.1 * s.ymax, k: km / s.xspan, m: s.xmin + q * s.xspan });
      return out;
    },
  },
  // Logistic growth (Verhulst): A / (1 + exp(-k (x - m))); A the plateau (often written K), k the rate
  // (r), m the x of half the plateau (tm); R's SSlogis with Asym = A, xmid = m, scal = 1/k. Named as
  // Gompertz above and as the figure library's 'logistic-growth' line. k is not held positive (as in
  // R's nls), so a logistic decline fits too. A caller must check information(fit).exact (more.mjs): on an
  // exact fit (a step, noise-free values) k can have no upper limit and the SEs are rounding noise.
  LOGISTIC: {
    reference: true,
    names: ['A', 'k', 'm'], positive: [], dose: [],
    f(x, [A, k, m], g) {
      const t = k * (x - m), h = t >= 0 ? 1 / (1 + Math.exp(-t)) : Math.exp(t) / (1 + Math.exp(t)), q = h * (1 - h);
      g[0] = h; g[1] = A * q * (x - m); g[2] = -A * q * k;
      return A * h;
    },
    // Self-start as SSlogis does: the line through logit(y / A0) against x gives k (slope) and m
    // (where it crosses 0), with A0 a little above the largest y; then a small grid as a fallback.
    starts(x, y) {
      const s = look(x, y), out = [], A0 = s.ymax + 0.05 * s.span;
      const px = [], pz = [];
      for (let i = 0; i < x.length; i++) { const z = y[i] / A0; if (z > 0 && z < 1) { px.push(x[i]); pz.push(Math.log(z / (1 - z))); } }
      if (px.length >= 2) {
        const mx = mean(px), mz = mean(pz);
        let sxx = 0, sxz = 0;
        for (let i = 0; i < px.length; i++) { sxx += (px[i] - mx) ** 2; sxz += (px[i] - mx) * (pz[i] - mz); }
        const k = sxz / sxx;
        if (Number.isFinite(k) && k !== 0) out.push({ A: A0, k, m: mx - mz / k });
      }
      const sign = s.last >= s.first ? 1 : -1;
      for (const rm of [4, 10]) for (const q of [0.3, 0.5, 0.7]) out.push({ A: 1.1 * s.ymax, k: sign * rm / s.xspan, m: s.xmin + q * s.xspan });
      return out;
    },
  },
};
// ---------------------------------------------------------------- plateau models (batch 4, catalogue row 10.17)
// A response that rises (or falls) and then stays level from the join point c on:
//   LINPLAT   y = a + b x (x < c),          a + b c (x >= c)                  parameters a, b, c
//   QUADPLAT  y = a + b x + q x^2 (x < c),  a - b^2 / (4 q) (x >= c), c = -b / (2 q) (smooth join)   parameters a, b, q
// The same forms as R nls on y ~ a + b * pmin(x, c) and nlraa SSquadp3 (reference cases 10.17.plateau.*).
// A single start can end in a worse fit without any warning (the sum of squares has one local minimum per gap between
// measured x for the linear plateau), so the start is never a guess: plateauProfile finds the best join point over
// the whole range (for a given c both models are straight-line fits) and the fitter only polishes it.
// plateauProfile(kind, x, y) -> { status: 'ok', start, c, rss, levels, levelsOnPlateau } or
//   { status: 'refused', reason, detail }: tooFewLevels (fewer than 3 different x), noPlateau (the best join point is
//   at or beyond the largest x: a straight line or an unfinished curve fits at least as well; detail.joinPoint when the
//   plain quadratic puts its turning point there), joinAtMeasuredX (linear plateau only: the best join point sits
//   exactly on a measured x, where the sum of squares has a corner and no standard error is defined; detail.joinPoint).
// Kept out of MODELS (as INHIBITION is): MODELS is the list of curves the figure equation library must hold.
function line2(u, y) {
  const n = u.length, mu = mean(u), my = mean(y);
  let suu = 0, suy = 0, syy = 0;
  for (let i = 0; i < n; i++) { suu += (u[i] - mu) ** 2; suy += (u[i] - mu) * (y[i] - my); syy += (y[i] - my) ** 2; }
  if (!(suu > 0)) return { flat: true, i: my, s: 0, rss: syy };
  const s = suy / suu;
  return { i: my - s * mu, s, rss: Math.max(0, syy - s * suy) };
}
// Time: one sort and running sums over the sorted points give the sum of squares of every candidate join in one pass
// (on x scaled to 0..1 and y centred); those sums only NOMINATE the best few candidates, which are then worked out again
// from the points themselves, so the numbers returned do not depend on the running sums' rounding.
const NOMINEES = 8;
export function plateauProfile(kind, x, y) {
  const n = x.length, lv = [...new Set(x)].sort((p, q) => p - q), K = lv.length;
  if (K < 3 || n < 4) return { status: 'refused', reason: 'tooFewLevels', detail: { levels: K } };
  const xmax = lv[K - 1], span = xmax - lv[0], straight = line2(x, y);
  // levels at or beyond c, by bisection
  const onPlateau = c => { let lo = 0, hi = K; while (lo < hi) { const mid = (lo + hi) >> 1; if (lv[mid] < c) lo = mid + 1; else hi = mid; } return K - lo; };
  // running sums at each level j over the points with x <= lv[j]: t = (x - lv[0]) / span, w = y - mean(y)
  const order = x.map((_, i) => i).sort((p, q) => x[p] - x[q]), my = mean(y), tl = lv.map(v => (v - lv[0]) / span);
  const cN = new Array(K), c1 = new Array(K), c2 = new Array(K), c3 = new Array(K), c4 = new Array(K), cW = new Array(K), cTW = new Array(K), cTTW = new Array(K), cWW = new Array(K);
  { let a = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, sw = 0, stw = 0, sttw = 0, sww = 0;
    for (let j = 0; j < K; j++) {
      while (a < n && x[order[a]] === lv[j]) { const t = tl[j], w = y[order[a]] - my, t2 = t * t; s1 += t; s2 += t2; s3 += t2 * t; s4 += t2 * t2; sw += w; stw += t * w; sttw += t2 * w; sww += w * w; a++; }
      cN[j] = a; c1[j] = s1; c2[j] = s2; c3[j] = s3; c4[j] = s4; cW[j] = sw; cTW[j] = stw; cTTW[j] = sttw; cWW[j] = sww;
    } }
  const Z = K - 1, SW = cW[Z], SYY = cWW[Z] - SW * SW / n;
  const best8 = list => list.sort((p, q) => p.rss - q.rss).slice(0, NOMINEES);
  if (kind === 'linear') {
    // nominate: the line on the k lowest levels with the plateau on the rest (join inside the gap, with a little slack
    // that the exact pass removes), and the join exactly on each measured x
    const splits = [], corners = [];
    for (let k = 2; k <= K - 1; k++) {
      const j = k - 1, nL = cN[j], nU = n - nL, sxx = c2[j] - c1[j] * c1[j] / nL, sxy = cTW[j] - c1[j] * cW[j] / nL, syy = cWW[j] - cW[j] * cW[j] / nL;
      if (!(sxx > 0)) continue;
      const sl = sxy / sxx, ic = (cW[j] - sl * c1[j]) / nL, wU = SW - cW[j], P = wU / nU, c = (P - ic) / sl;
      if (sl !== 0 && c > tl[j] - 1e-9 && c < tl[k] + 1e-9) splits.push({ k, rss: syy - sl * sxy + (cWW[Z] - cWW[j]) - wU * wU / nU });
    }
    for (let j = 1; j <= K - 2; j++) {
      const c = tl[j], nU = n - cN[j], su = c1[j] + c * nU, suu = c2[j] + c * c * nU - su * su / n, suw = cTW[j] + c * (SW - cW[j]) - su * SW / n;
      if (suu > 0) corners.push({ j, rss: SYY - suw * suw / suu });
    }
    let best = null;
    const take = cand => { if (!best || cand.rss < best.rss) best = cand; };
    for (const { k } of best8(splits)) {            // exactly, from the points: the line on the k lowest levels, the plateau on the rest
      const lx = [], ly = [], uy = [];
      for (let i = 0; i < n; i++) if (x[i] <= lv[k - 1]) { lx.push(x[i]); ly.push(y[i]); } else uy.push(y[i]);
      const L = line2(lx, ly), P = mean(uy), c = (P - L.i) / L.s;
      if (L.s !== 0 && c > lv[k - 1] && c < lv[k]) take({ a: L.i, b: L.s, c, rss: L.rss + uy.reduce((t, v) => t + (v - P) ** 2, 0) });
    }
    for (const { j } of best8(corners)) {           // exactly: the join on a measured x
      const L = line2(x.map(v => Math.min(v, lv[j])), y);
      if (L.s !== 0) take({ a: L.i, b: L.s, c: lv[j], rss: L.rss, corner: true });
    }
    if (!best || !(best.rss < straight.rss * (1 - 1e-12))) return { status: 'refused', reason: 'noPlateau', detail: { rssStraightLine: straight.rss } };
    if (best.corner) return { status: 'refused', reason: 'joinAtMeasuredX', detail: { joinPoint: best.c } };
    return { status: 'ok', start: { a: best.a, b: best.b, c: best.c }, c: best.c, rss: best.rss, levels: K, levelsOnPlateau: onPlateau(best.c) };
  }
  // quadratic plateau: for a given c, y = P + q (min(x, c) - c)^2 is a straight-line fit in (P, q)
  const at = c => line2(x.map(v => (Math.min(v, c) - c) ** 2), y);
  const g = c => at(c).rss;
  // the grid of 64 points in each gap between measured x, from the second level on; its sum of squares from the running sums
  const G = 64 * (K - 2), gridAt = i => { const j = 1 + Math.floor(i / 64), r = (i % 64) + 1; return lv[j] + (lv[j + 1] - lv[j]) * r / 64; };
  const near = [];
  for (let i = 0; i < G; i++) {
    const j = 1 + Math.floor(i / 64), r = (i % 64) + 1, c = tl[j] + (tl[j + 1] - tl[j]) * r / 64, cc = c * c, nL = cN[j];
    const su = c2[j] - 2 * c * c1[j] + cc * nL, suu = c4[j] - 4 * c * c3[j] + 6 * cc * c2[j] - 4 * cc * c * c1[j] + cc * cc * nL - su * su / n, suw = cTTW[j] - 2 * c * cTW[j] + cc * cW[j] - su * SW / n;
    const rss = suu > 0 ? SYY - suw * suw / suu : SYY;
    if (near.length < NOMINEES || rss < near[near.length - 1].rss) { near.push({ i, rss }); near.sort((p, q) => p.rss - q.rss); if (near.length > NOMINEES) near.pop(); }
  }
  let bi = 0, bv = Infinity;
  for (const { i } of near) { const v = g(gridAt(i)); if (v < bv || (v === bv && i < bi)) { bv = v; bi = i; } }
  let lo = bi > 0 ? gridAt(bi - 1) : lv[1], hi = bi < G - 1 ? gridAt(bi + 1) : xmax;
  const R = (Math.sqrt(5) - 1) / 2;
  let p1 = hi - R * (hi - lo), p2 = lo + R * (hi - lo), g1 = g(p1), g2 = g(p2);
  for (let it = 0; it < 200 && hi - lo > 1e-12 * span; it++) {
    if (g1 <= g2) { hi = p2; p2 = p1; g2 = g1; p1 = hi - R * (hi - lo); g1 = g(p1); } else { lo = p1; p1 = p2; g1 = g2; p2 = lo + R * (hi - lo); g2 = g(p2); }
  }
  let c = (lo + hi) / 2, fit = at(c);
  if (bv < fit.rss) { c = gridAt(bi); fit = at(c); }
  // the join at or beyond the largest x: the curve with its turning point on the largest x, the plain quadratic
  // when it turns beyond the largest x, and the straight line (the join infinitely far)
  const sc = span, u1 = x.map(v => (v - lv[0]) / sc), l12 = line2(u1, u1.map(v => v * v)), l1y = line2(u1, y), z = u1.map(v => v * v - l12.i - l12.s * v), zz = z.reduce((t, v) => t + v * v, 0);
  let quad = null;
  if (zz > 0) {
    const q2 = z.reduce((t, v, i) => t + v * (y[i] - l1y.i - l1y.s * u1[i]), 0) / zz, b1 = l1y.s - q2 * l12.s;
    const vertex = lv[0] + sc * (-b1 / (2 * q2));
    if (q2 !== 0 && vertex >= xmax) quad = { rss: Math.max(0, l1y.rss - q2 * q2 * zz), vertex };
  }
  const edge = g(xmax), beyond = Math.min(edge, straight.rss, quad ? quad.rss : Infinity);
  if (!(fit.rss < beyond * (1 - 1e-12)) || !(c < xmax - 1e-9 * sc) || fit.flat || fit.s === 0) {
    return { status: 'refused', reason: 'noPlateau', detail: quad && quad.rss <= Math.min(edge, straight.rss) && Number.isFinite(quad.vertex) ? { joinPoint: quad.vertex, rss: quad.rss } : { rssStraightLine: straight.rss } };
  }
  const q = fit.s, P = fit.i;
  return { status: 'ok', start: { a: P + q * c * c, b: -2 * q * c, q }, c, rss: fit.rss, levels: K, levelsOnPlateau: onPlateau(c) };
}
const plateauModel = (kind, names, f) => ({
  reference: true, names, positive: [], dose: [], f,
  check(x, y) { const p = plateauProfile(kind, x, y); return p.status === 'ok' ? null : { reason: p.reason, detail: p.detail }; },
  starts(x, y) { const p = plateauProfile(kind, x, y); return p.status === 'ok' ? [p.start] : []; },
});
export const PLATEAU = {
  LINPLAT: plateauModel('linear', ['a', 'b', 'c'], (x, [a, b, c], g) => {
    const t = x < c ? x : c;
    g[0] = 1; g[1] = t; g[2] = x < c ? 0 : b;
    return a + b * t;
  }),
  QUADPLAT: plateauModel('quadratic', ['a', 'b', 'q'], (x, [a, b, q], g) => {
    const c = -b / (2 * q);
    g[0] = 1;
    if (x < c) { g[1] = x; g[2] = x * x; return a + b * x + q * x * x; }
    g[1] = c; g[2] = b * b / (4 * q * q);
    return a - b * b / (4 * q);
  }),
};
// Enzyme inhibition: the rate v against substrate S and inhibitor I together, one global fit (Copeland
// 2000, Enzymes, ch. 8; the same forms as R nls reference cases enzymeInhibition.1 and .2):
//   competitive     Vmax S / (Km (1 + I/Ki) + S)
//   uncompetitive   Vmax S / (Km + S (1 + I/Ki))
//   noncompetitive  Vmax S / ((Km + S)(1 + I/Ki))            (pure: the mixed model at alpha = 1)
//   mixed           Vmax S / (Km (1 + I/Ki) + S (1 + I/(alpha Ki)))
// Mixed tends to competitive as alpha grows and to uncompetitive as alpha falls to 0 with alpha Ki held,
// so on data from a pure mechanism alpha (and with it Ki) is weakly identified.
// Each: f(S, I, th, g) -> v, filling g with d v / d th. Km, Ki and alpha are kept > 0.
const inhibition = (names, parts) => ({
  names, positive: names.filter(n => n !== 'Vmax'),
  f(S, I, th, g) {
    // v = Vmax S / D; parts gives D and d D / d (Km, Ki, alpha)
    const d = parts(S, I, th), q = S / d[0], k = -th[0] * q / d[0];
    g[0] = q;
    for (let j = 1; j < names.length; j++) g[j] = k * d[j];
    return th[0] * q;
  },
});
export const INHIBITION = {
  competitive: inhibition(['Vmax', 'Km', 'Ki'], (S, I, [, Km, Ki]) => [Km * (1 + I / Ki) + S, 1 + I / Ki, -Km * I / (Ki * Ki)]),
  uncompetitive: inhibition(['Vmax', 'Km', 'Ki'], (S, I, [, Km, Ki]) => [Km + S * (1 + I / Ki), 1, -S * I / (Ki * Ki)]),
  noncompetitive: inhibition(['Vmax', 'Km', 'Ki'], (S, I, [, Km, Ki]) => [(Km + S) * (1 + I / Ki), 1 + I / Ki, -(Km + S) * I / (Ki * Ki)]),
  mixed: inhibition(['Vmax', 'Km', 'Ki', 'alpha'], (S, I, [, Km, Ki, a]) => [Km * (1 + I / Ki) + S * (1 + I / (a * Ki)), 1 + I / Ki, -(Km + S / a) * I / (Ki * Ki), -S * I / (a * a * Ki)]),
};
// An inhibition model as a fit() model. Two predictors, so (as sharedModel does) the x passed to the
// fit is the row index into S and I, which the model holds. Starts: Vmax a little above the largest
// rate, Km and Ki over the quartiles of the substrate and of the inhibitor levels above 0, alpha 1
// (pure non-competitive) and either side of it.
export function inhibitionModel(kind, S, I) {
  const base = Object.hasOwn(INHIBITION, kind) ? INHIBITION[kind] : null;
  if (!base) return null;
  const s = S.slice(), inh = I.slice();
  return {
    names: base.names.slice(), positive: base.positive.slice(), dose: [], reference: true, inhibitionOf: base, kind, S: s, I: inh,
    f: (i, th, g) => base.f(s[i], inh[i], th, g),
    starts(x, y) {
      const ls = look(s, y), li = look(inh, y), out = [];
      for (const Km of ls.mids) for (const Ki of li.mids) for (const alpha of base.names.includes('alpha') ? [1, 0.1, 10] : [1]) {
        const st = { Vmax: 1.1 * ls.ymax, Km, Ki };
        if (base.names.includes('alpha')) st.alpha = alpha;
        out.push(st);
      }
      return out;
    },
  };
}
// The same logistic model with the dose giving p percent of the change, EDp, as a parameter
// in place of e. p is counted from the zero-dose side, as drc's ED does: from d when b > 0, from
// c when b < 0. At EDp the curve factor F = (1 + z)^-f equals q, with q = 1 - p/100 (b > 0) or
// p/100 (b < 0), so z = q^(-1/f) - 1 and e = EDp z^(-1/b) = EDp exp(-K/b), K = ln z.
// LL4 and LL3 have f = 1: K = sign(b) ln(p / (100 - p)), e = EDp (p / (100 - p))^(-1/|b|).
// LL5: K depends on f as well (dK/df = q^(-1/f) ln(q) / (f^2 z)).
export function edK(p, b, f) {
  const q = b > 0 ? 1 - p / 100 : p / 100, t = -Math.log(q) / f, a = Math.exp(t), z = Math.expm1(t);
  return { K: Math.log(z), dKdf: a * Math.log(q) / (f * f * z) };
}
// EDp from the logistic parameters (natural scale); f = 1 for LL4 and LL3.
export function edOfE(p, b, e, f = 1) { return b === 0 ? NaN : e * Math.exp(edK(p, b, f).K / b); }

export function edModel(base, p) {
  if (base !== MODELS.LL4 && base !== MODELS.LL3 && base !== MODELS.LL5) return null;
  if (!(typeof p === 'number' && p > 0 && p < 100)) return null;
  const ie = base.names.indexOf('e'), iF = base.names.indexOf('f');
  return {
    names: base.names.map(n => (n === 'e' ? 'ED' : n)), xNonNegative: true, reference: base.reference, positive: base.positive.map(n => (n === 'e' ? 'ED' : n)), dose: ['ED'], edOf: base, p,
    toE: (b, ed, f = 1) => (b === 0 ? NaN : ed * Math.exp(-edK(p, b, f).K / b)),
    f(x, th, g) {
      const b = th[0], t2 = th.slice(), fv = iF < 0 ? 1 : th[iF];
      const { K, dKdf } = edK(p, b, fv);
      const e = b === 0 ? NaN : th[ie] * Math.exp(-K / b);
      t2[ie] = e;
      const v = base.f(x, t2, g), ge = g[ie];
      g[0] += ge * e * K / (b * b);
      if (iF >= 0) g[iF] -= ge * e * dKdf / b;
      g[ie] = ge * e / th[ie];
      return v;
    },
    starts: () => [],
  };
}

// Two curves of one logistic form, fitted together, with the ratio of their EDp as a parameter:
// R = EDp(curve 1) / EDp(curve 2), as drc's EDcomp reports it. Parameters: curve 1 as edModel
// (names with '.1', its EDp as 'ED.1'), curve 2 the same with '.2' and 'R' in place of its EDp
// (EDp(2) = ED.1 / R). No parameter is shared, so the joint least-squares answer is the two
// separate fits; the joint fit gives the pooled residual variance and the profile of R.
// x is the row number into the joined data (doses held here), never a dose itself.
// p2 (default p): the percent for curve 2, so R = EDp(curve 1) / EDp2(curve 2) (drc EDcomp with two
// percents, e.g. c(10, 50) gives ED10(1) / ED50(2)).
export function ratioModel(base, p, x1, x2, p2 = p) {
  const em = edModel(base, p), em2 = edModel(base, p2);
  if (!em || !em2) return null;
  const k = em.names.length, iE = em.names.indexOf('ED'), xs = x1.concat(x2), n1 = x1.length;
  const names = em.names.map(n => (n === 'ED' ? 'ED.1' : n + '.1')).concat(em.names.map(n => (n === 'ED' ? 'R' : n + '.2')));
  const positive = [];
  em.positive.forEach(n => { positive.push(n === 'ED' ? 'ED.1' : n + '.1'); positive.push(n === 'ED' ? 'R' : n + '.2'); });
  const t = new Array(k), h = new Array(k);
  return {
    names, positive, dose: [], xNonNegative: true, reference: base === MODELS.LL4, ratioOf: base,   // reference: G3.edratio.ll4.1 only
    p, p2, n1,
    f(i, th, g) {
      for (let j = 0; j < 2 * k; j++) g[j] = 0;
      const x = xs[i];
      if (i < n1) {
        for (let j = 0; j < k; j++) t[j] = th[j];
        const v = em.f(x, t, h);
        for (let j = 0; j < k; j++) g[j] = h[j];
        return v;
      }
      const R = th[k + iE], ed1 = th[iE];
      for (let j = 0; j < k; j++) t[j] = j === iE ? ed1 / R : th[k + j];
      const v = em2.f(x, t, h);
      for (let j = 0; j < k; j++) if (j !== iE) g[k + j] = h[j];
      g[iE] = h[iE] / R; g[k + iE] = -h[iE] * ed1 / (R * R);
      return v;
    },
    starts: () => [],
  };
}

// Several curves of one model fitted together, some parameters shared (drc's pmodels; R nls with
// indexed parameters). Names: each shared parameter once, by its own name, then the others per curve
// with the suffix .1, .2, ... The x passed to the fit is the row index into the stacked data.
export function sharedModel(base, xs, shared) {
  const k = base.names.length, G = xs.length, x = [].concat(...xs), grp = [], at = [];
  xs.forEach((xg, gi) => { for (let i = 0; i < xg.length; i++) grp.push(gi); });
  const names = base.names.filter(n => shared.includes(n));
  // at[gi][j]: position in th of base parameter j for curve gi
  for (let gi = 0; gi < G; gi++) at.push(base.names.map(n => (shared.includes(n) ? names.indexOf(n) : -1)));
  for (let gi = 0; gi < G; gi++) base.names.forEach((n, j) => { if (!shared.includes(n)) { at[gi][j] = names.length; names.push(`${n}.${gi + 1}`); } });
  const positive = names.filter(n => base.positive.includes(n.replace(/\.\d+$/, '')));
  const t = new Array(k), h = new Array(k);
  return {
    names, positive, dose: [], xNonNegative: true, reference: false, sharedOf: base, groups: G, shared: shared.slice(), at, xs: xs.map(a => a.slice()),
    f(i, th, g) {
      for (let j = 0; j < names.length; j++) g[j] = 0;
      const a = at[grp[i]];
      for (let j = 0; j < k; j++) t[j] = th[a[j]];
      const v = base.f(x[i], t, h);
      for (let j = 0; j < k; j++) g[a[j]] += h[j];
      return v;
    },
    starts: () => [],
  };
}

// A shared-parameter fit (sharedModel) reparametrised with the ratio of two curves' EDp as a parameter:
// R = EDp1(curve ci) / EDp2(curve cj) (0-based curve numbers), drc's EDcomp on a pmodels fit.
// Every curve's e is replaced by its EDp (curve cj at p2, the others at p1) and curve cj's by
// R: ED(cj) = ED(ci) / R. The same least-squares problem as the shared fit (only renamed), so its RSS
// is the shared fit's. e must not be shared (with a common e the EDp are not free of each other).
export function sharedRatioModel(base, xs, shared, ci, cj, p1, p2) {
  if (shared.includes('e') || ci === cj) return null;
  const e1 = edModel(base, p1), e2 = edModel(base, p2);
  if (!e1 || !e2) return null;
  const sm = sharedModel(e1, xs, shared), k = e1.names.length, iE = e1.names.indexOf('ED');
  const at = sm.at, pI = at[ci][iE], pJ = at[cj][iE], x = [].concat(...xs), grp = [];
  xs.forEach((xg, gi) => { for (let i = 0; i < xg.length; i++) grp.push(gi); });
  const names = sm.names.map((n, j) => (j === pJ ? 'R' : n));
  const positive = sm.positive.map(n => (n === sm.names[pJ] ? 'R' : n));
  const t = new Array(k), h = new Array(k);
  return {
    names, positive, dose: [], xNonNegative: true, reference: false, sharedOf: base, groups: xs.length, shared: shared.slice(), at, xs: sm.xs,
    p1, p2, curves: [ci, cj], edName: sm.names[pI],
    f(i, th, g) {
      for (let j = 0; j < names.length; j++) g[j] = 0;
      const gi = grp[i], a = at[gi], m = gi === cj ? e2 : e1;
      for (let j = 0; j < k; j++) t[j] = th[a[j]];
      if (gi === cj) t[iE] = th[pI] / th[pJ];
      const v = m.f(x[i], t, h);
      for (let j = 0; j < k; j++) {
        if (gi === cj && j === iE) { g[pI] += h[j] / th[pJ]; g[pJ] -= h[j] * th[pI] / (th[pJ] * th[pJ]); } else g[a[j]] += h[j];
      }
      return v;
    },
    starts: () => [],
  };
}
