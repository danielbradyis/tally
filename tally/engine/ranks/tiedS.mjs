// Exact and Monte Carlo null distribution of Kendall's S = C - D given both tie patterns (conditional permutation
// test: x held in its order, y permuted over all n! orderings). Kendall and Gibbons (1990), chapter 3 (S as C - D
// of an r x c table); the permutation distribution is that of the table with both margins fixed, each table with
// its multivariate hypergeometric weight. Clean-room from the definitions.
// Paths, in order of preference:
//  - no ties: the Mahonian inversion distribution (assoc.mjs);
//  - ties in one variable only: read the tied labels in the order of the untied variable; that sequence is a
//    uniform arrangement of a multiset and D is its inversion count, whose distribution is the q-multinomial,
//    a convolution of Mann-Whitney counts (one group inserted into the earlier ones at a time);
//  - ties in both: dynamic programming over the rows (groups of one variable, in order), the state being the
//    column counts still unused; each state keeps the distribution of S so far.
// Every path has a work budget; past it the caller gets null and goes to Monte Carlo or the normal approximation.
import { fail, subsetSumDist, convolve, makeRng, mcTwoSided } from './core.mjs';

const sum = (a) => a.reduce((s, v) => s + v, 0);

// Inversion count of a uniform arrangement of a multiset with group sizes g (in label order).
function multisetInversions(g, budget) {
  let d = { offset: 0, step: 1, p: Float64Array.of(1) }, m = 0, work = 0;
  for (const k of g) {
    if (m > 0) {
      // inserting k new (largest) labels among m earlier items: inversions = Mann-Whitney U of the k new
      // items' positions, i.e. sum of a random k-subset of 1..m+k minus k(k+1)/2.
      work += (m + k) * Math.min(k, m) * (m * k + 1) + d.p.length * (m * k + 1);
      if (work > budget) return null;
      const u = subsetSumDist(Array.from({ length: m + k }, (_, i) => i + 1), k, budget);
      if (!u) return null;
      d = convolve(d, { offset: u.offset - k * (k + 1) / 2, step: 1, p: expand(u) });
    }
    m += k;
  }
  return d;
}
// subsetSumDist may thin the lattice (step > 1 only when every score is equal); here the scores are 1..N so step is 1.
function expand(u) { if (u.step !== 1) fail('step_mismatch'); return u.p; }

// Distribution of S for an r x c table with row margins a and column margins b, both in value order.
// Returns { offset, step: 1, p } over S = offset .. offset + p.length - 1, or null when over budget.
export function tiedSDist(a, b, budget = 2e8) {
  a = a.filter((v) => v > 0); b = b.filter((v) => v > 0);
  const n = sum(a);
  if (n !== sum(b) || n < 1) fail('bad_margins');
  const pairs = n * (n - 1) / 2;
  const P = (x) => x.reduce((s, v) => s + v * (v - 1) / 2, 0);
  if (a.every((v) => v === 1) && b.every((v) => v === 1)) return null; // untied: caller uses inversionDist
  if (a.every((v) => v === 1) || b.every((v) => v === 1)) {
    const g = a.every((v) => v === 1) ? b : a;
    const inv = multisetInversions(g, budget);
    if (!inv) return null;
    // S = (pairs not tied in the grouped variable) - 2 D; D = offset + i
    const top = pairs - P(g), L = inv.p.length, p = new Float64Array(2 * (L - 1) + 1);
    for (let i = 0; i < L; i++) p[2 * (L - 1 - i)] = inv.p[i]; // S = top - 2(inv.offset + i), ascending in S
    return { offset: top - 2 * (inv.offset + L - 1), step: 1, p };
  }
  // both tied: the variable with fewer states (product of (b_j + 1)) gives the columns
  const states = (x) => x.reduce((s, v) => s * (v + 1), 1);
  if (states(a) < states(b)) [a, b] = [b, a];
  return tableDP(a, b, budget);
}

function tableDP(rows, cols, budget) {
  const c = cols.length;
  const radix = new Array(c); // mixed-radix code of the remaining column counts
  let w = 1;
  for (let j = 0; j < c; j++) { radix[j] = w; w *= cols[j] + 1; }
  const choose = (m, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (m - k + i) / i; return r; };
  let layer = new Map(); // code -> { lo, p }
  layer.set(w - 1, { lo: 0, p: Float64Array.of(1) });
  let work = 0, held = 1, placed = 0;
  const n = sum(cols), rem = new Array(c), k = new Array(c);
  const pairs2 = (m) => m * (m - 1) / 2;
  for (let r = 0; r < rows.length; r++) {
    const g = rows[r], next = new Map();
    placed += g;
    // every state of the next layer has |S| <= pairs with at least one placed item: one shared window,
    // trimmed to its non-zero part when the layer is done
    const P = pairs2(n) - pairs2(n - placed), width = 2 * P + 1;
    for (const [code, dist] of layer) {
      let N = 0;
      for (let j = 0, x = code; j < c; j++) { rem[j] = Math.floor(x / radix[j]) % (cols[j] + 1); N += rem[j]; }
      const total = choose(N, g);
      const after = new Array(c + 1).fill(0); // suffix sums of rem for the feasibility cut
      for (let j = c - 1; j >= 0; j--) after[j] = after[j + 1] + rem[j];
      const emit = () => {
        // S contribution: each chosen item in column j against the later items (rem - k): +1 above j, -1 below
        let below = 0, above = 0, s = 0, prob = 1, to = 0;
        for (let j = 0; j < c; j++) above += rem[j] - k[j];
        for (let j = 0; j < c; j++) {
          const left = rem[j] - k[j];
          above -= left;
          s += k[j] * (above - below);
          below += left;
          if (k[j]) prob *= choose(rem[j], k[j]);
          to += left * radix[j];
        }
        prob /= total;
        work += dist.p.length + 4 * c + 20;
        if (work > budget) return false;
        let t = next.get(to);
        if (!t) {
          held += width;
          if (held > 1.5e7) return false; // memory: 120 MB of windows
          t = new Float64Array(width); next.set(to, t);
        }
        const off = dist.lo + s + P, src = dist.p;
        for (let i = 0; i < src.length; i++) t[off + i] += prob * src[i];
        return true;
      };
      const visit = (j, left) => {
        if (j === c) return emit();
        const lo = Math.max(0, left - after[j + 1]), hi = Math.min(rem[j], left);
        for (let v = lo; v <= hi; v++) { k[j] = v; if (!visit(j + 1, left - v)) return false; }
        return true;
      };
      if (!visit(0, g)) return null;
    }
    layer = new Map(); held = 0;
    for (const [code, t] of next) {
      let a = 0, b = t.length - 1;
      while (a < b && t[a] === 0) a++;
      while (b > a && t[b] === 0) b--;
      layer.set(code, { lo: a - P, p: t.slice(a, b + 1) });
      held += b - a + 1;
    }
  }
  const end = layer.get(0);
  let s = 0;
  for (const v of end.p) s += v;
  return { offset: end.lo, step: 1, p: end.p.map((v) => v / s) };
}

// Tails of S at the observed value (whole numbers): pLess = P(S <= obs), pGreater = P(S >= obs).
export function tailsS(d, S) {
  let pLess = 0, pGreater = 0;
  for (let i = 0; i < d.p.length; i++) { const s = d.offset + i; if (s <= S) pLess += d.p[i]; if (s >= S) pGreater += d.p[i]; }
  pLess = Math.min(1, pLess); pGreater = Math.min(1, pGreater);
  return { pLess, pGreater, p: Math.min(1, 2 * Math.min(pLess, pGreater)) };
}

// Monte Carlo: x labels (row index of each item) fixed, y labels permuted; S from the r x c table each draw.
// Returns { pLess, pGreater, p, mcse, ci99, B }, or null when the work n + r c times B passes 2e8.
export function tiedSMonteCarlo(xLab, yLab, R, C, S, B = 100000, seed = 1) {
  if (!(Number.isInteger(B) && B >= 1)) fail('bad_draws');
  const n = xLab.length;
  if ((n + R * C) * B > 2e8) return null;
  const rng = makeRng(seed), y = Int32Array.from(yLab), t = new Float64Array(R * C), suf = new Float64Array((R + 1) * (C + 2));
  let lo = 0, hi = 0;
  for (let b = 0; b < B; b++) {
    for (let i = n - 1; i > 0; i--) { const j = rng.below(i + 1), v = y[i]; y[i] = y[j]; y[j] = v; }
    t.fill(0);
    for (let i = 0; i < n; i++) t[xLab[i] * C + y[i]]++;
    // suf[i][j] = items in rows >= i and columns >= j (columns shifted by one: index j + 1)
    const W = C + 2;
    for (let i = R - 1; i >= 0; i--) for (let j = C - 1; j >= 0; j--)
      suf[i * W + j + 1] = t[i * C + j] + suf[(i + 1) * W + j + 1] + suf[i * W + j + 2] - suf[(i + 1) * W + j + 2];
    let s = 0;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C; j++) {
      const f = t[i * C + j];
      if (f) s += f * (suf[(i + 1) * W + j + 2] - (suf[(i + 1) * W + 1] - suf[(i + 1) * W + j + 1]));
    }
    if (s <= S) lo++;
    if (s >= S) hi++;
  }
  return { ...mcTwoSided(lo, hi, B), B };
}
