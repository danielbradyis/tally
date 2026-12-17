// Exact tests on tables of counts. Clean-room from the formulas:
//  - r x c: Freeman and Halton (1951); the network algorithm of Mehta and Patel (1983) with longest and
//    shortest path bounds (Joe 1988; Clarkson, Fan and Joe 1993), from the papers' ideas, no FEXACT code.
//  - 2 x 2 x K: Mantel and Haenszel (1959); Robins, Breslow and Greenland (1986) variance; exact conditional
//    test by convolving the K hypergeometric distributions (Agresti 2013, section 6.4).
//  - Hardy-Weinberg: Wigginton, Cutler and Abecasis (2005), equation 1.
// "As or less likely" uses a relative allowance of 1e-7 on the probability (as R's fisher.test).
import { fail, isCount, logFactorial as lf, makeRng, mcP, hasDist, dist, mcTooLarge, MC_LIMIT } from './core.mjs';

const REL = 1e-7;
const LF_TABLE_MAX = 1e6; // the cell sampler looks log factorials 0..N up in a table (the same values, not recomputed) up to this N
const MIN_DRAWS = 10000; // standard error at most 0.005 (second check, ranks-6: 2,000 could not settle P near 0.05)

function cleanTable(table) {
  if (!Array.isArray(table) || table.length === 0 || !Array.isArray(table[0])) fail('bad_table');
  const nc = table[0].length;
  for (const row of table) {
    if (!Array.isArray(row) || row.length !== nc) fail('bad_table');
    for (const v of row) if (!isCount(v)) fail('counts_not_whole');
  }
  const rows = table.filter((r) => r.some((v) => v > 0));
  const keep = [];
  for (let j = 0; j < nc; j++) if (rows.some((r) => r[j] > 0)) keep.push(j);
  return rows.map((r) => keep.map((j) => r[j]));
}

// balanced(n, k): the smallest possible sum of log factorials when n is split into k whole parts.
const balanced = (n, k) => { const q = Math.floor(n / k), r = n % k; return (k - r) * lf(q) + r * lf(q + 1); };

// ---- r x c network (Mehta and Patel 1983; bounds after Joe 1988 and Clarkson, Fan and Joe 1993) ----
// Stage j holds the nodes (sorted remaining row sums before column j); a node holds its "pasts": the log
// probability v of the partial tables that reach it, with their summed mass (log). For a node, the future
// adds F = sum over the remaining columns of (lf(c) - sum lf(x)) to v. LP = max F (longest path) and SP = min F
// (shortest path) decide each past: v + LP <= limit, every completion counts (summed in closed form);
// v + SP > limit, none does; otherwise the past moves on to the next stage. Pasts that fall in the same bin
// of width MERGE (log scale) are pooled at the first value seen (an error far inside the 1e-7 allowance).
const MERGE = 1e-9;
const MAX_PASTS = 3e6; // pasts or future values held at once (memory): beyond this the search gives up
const MAX_NODES = 2e5; // nodes in one stage, or future lists held (memory)
const NODE_COST = 600; // work charged for opening a node (a key, a map entry, its tables)

// min of sum lf(x_ij) over the tables with row sums r and column sums c (equal totals): convex and separable
// on a transportation polytope, so a table with no negative unit cycle is optimal. Starts from the rounded
// proportional table and cancels negative cycles (Bellman-Ford). Returns null when it does not settle in
// maxCycles (the caller then keeps the weaker bound). cost[0] counts the work.
function minLf(r, c, cost, maxCycles = 200) {
  const R = r.length, C = c.length, x = new Float64Array(R * C), rr = r.slice(), cc = c.slice();
  let n = 0; for (const v of r) n += v;
  if (n === 0) return 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const v = Math.floor(r[i] * c[j] / n); x[i * C + j] = v; rr[i] -= v; cc[j] -= v; }
  for (let i = 0, j = 0; i < R && j < C;) { // the rest by the northwest-corner rule
    const v = Math.min(rr[i], cc[j]); x[i * C + j] += v; rr[i] -= v; cc[j] -= v;
    if (rr[i] === 0) i++; else j++;
  }
  const V = R + C, d = new Float64Array(V), pred = new Int32Array(V);
  for (let cyc = 0; cyc <= maxCycles; cyc++) {
    d.fill(0); pred.fill(-1);
    let changed = -1;
    for (let pass = 0; pass < V; pass++) {
      changed = -1;
      cost[0] += 2 * R * C;
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
        const v = x[i * C + j], up = Math.log(v + 1); // raise x_ij: row i -> column j
        if (d[i] + up < d[R + j] - 1e-12) { d[R + j] = d[i] + up; pred[R + j] = i; changed = R + j; }
        if (v > 0) { const dn = -Math.log(v); if (d[R + j] + dn < d[i] - 1e-12) { d[i] = d[R + j] + dn; pred[i] = R + j; changed = i; } }
      }
      if (changed < 0) break;
    }
    if (changed < 0) { let s = 0; for (let k = 0; k < R * C; k++) s += lf(x[k]); return s; }
    if (cyc === maxCycles) return null;
    let u = changed; for (let k = 0; k < V; k++) u = pred[u]; // now on the cycle
    const start = u;
    do { const p = pred[u]; if (u >= R) x[p * C + (u - R)] += 1; else x[u * C + (p - R)] -= 1; u = p; } while (u !== start);
  }
  return null;
}

// an upper bound on max of sum lf(x_ij): column by column, filling the largest row sums first is the best
// a single column can do (that vector majorizes every other; lf is convex); the same by rows; the smaller.
function maxLfBound(r, c) {
  const one = (total, caps) => { let s = 0, left = total; for (const v of caps) { if (left <= 0) break; const x = Math.min(v, left); s += lf(x); left -= x; } return s; };
  const rs = r.slice().sort((a, b) => b - a), cs = c.slice().sort((a, b) => b - a);
  let byCol = 0, byRow = 0;
  for (const v of cs) byCol += one(v, rs);
  for (const v of rs) byRow += one(v, cs);
  return Math.min(byCol, byRow);
}


// The edges out of a node: every column vector x with sum c and 0 <= x_i <= r_i (r sorted, decreasing), rows
// with equal sums filled in non-increasing order; cb(x, e, mult) with e = lf(c) - sum lf(x_i) and mult the log
// of the number of distinct arrangements of x within the groups of equal row sums. false when over budget.
function edges(r, c, cost, budget, cb) {
  const R = r.length, x = new Int32Array(R), room = new Float64Array(R + 1);
  for (let i = R - 1; i >= 0; i--) room[i] = room[i + 1] + r[i];
  let over = false;
  const leaf = (e) => {
    let mult = 0;
    for (let a = 0; a < R;) {
      let b = a; while (b + 1 < R && r[b + 1] === r[a]) b++;
      if (b > a) {
        mult += lf(b - a + 1);
        for (let s = a; s <= b;) { let t = s; while (t + 1 <= b && x[t + 1] === x[s]) t++; mult -= lf(t - s + 1); s = t + 1; }
      }
      a = b + 1;
    }
    cb(x, e, mult);
    if (cost[0] > budget) over = true;
  };
  const fill = (i, left, e) => {
    if (i === R - 1) {
      if (left > r[i] || (i > 0 && r[i] === r[i - 1] && left > x[i - 1])) return;
      x[i] = left; leaf(e - lf(left));
      return;
    }
    let hi = Math.min(left, r[i]);
    if (i > 0 && r[i] === r[i - 1]) hi = Math.min(hi, x[i - 1]);
    for (let v = hi, lo = Math.max(0, left - room[i + 1]); v >= lo && !over; v--) {
      if (++cost[0] > budget) { over = true; return; }
      x[i] = v; fill(i + 1, left - v, e - lf(v));
    }
  };
  fill(0, c, lf(c));
  return !over;
}

const succKey = (r, x) => { const s = new Array(r.length); for (let i = 0; i < r.length; i++) s[i] = r[i] - x[i]; s.sort((a, b) => b - a); return s; };

// sort (f, w) pairs by f and pool those within MERGE of the first of their run (w: log weights)
function pool(fRaw, wRaw, unit = false) {
  if (unit) { // every weight is one (log 0): a native sort, then counts per bin
    const a = Float64Array.from(fRaw).sort(), f = [], w = [];
    for (let k = 0; k < a.length;) { let q = k + 1; while (q < a.length && a[q] - a[k] <= MERGE) q++; f.push(a[k]); w.push(Math.log(q - k)); k = q; }
    return { f, w };
  }
  const ord = Array.from({ length: fRaw.length }, (_, k) => k).sort((a, b) => fRaw[a] - fRaw[b]);
  const f = [], w = [];
  for (const k of ord) {
    const last = f.length - 1;
    if (last >= 0 && fRaw[k] - f[last] <= MERGE) { const o = w[last], m = wRaw[k], hi = o > m ? o : m; w[last] = hi + Math.log(Math.exp(o - hi) + Math.exp(m - hi)); }
    else { f.push(fRaw[k]); w.push(wRaw[k]); }
  }
  return { f, w };
}

// The pasts of one node: values v (log probability of one partial table) with their weight w (how many partial
// tables share the bin; the mass is w exp(v)), binned
// by round(v / MERGE) in an open-addressing hash table (faster than a Map at millions of entries).
class Pasts {
  constructor() { this.n = 0; this.bits = 4; this.keys = new Float64Array(16).fill(NaN); this.slot = new Int32Array(16); this.v = new Float64Array(8); this.m = new Float64Array(8); }
  add(v, w) { // true when a new bin was opened
    const b = Math.round(v / MERGE), mask = (1 << this.bits) - 1;
    let h = Math.imul((b | 0) ^ ((b / 4294967296) | 0), 0x9e3779b1) >>> (32 - this.bits);
    for (;;) {
      const k = this.keys[h];
      if (k === b) { const at = this.slot[h]; this.m[at] += w * (1 + (v - this.v[at])); return false; } // exp(d) = 1 + d to 1e-19 here
      if (k !== k) break; // empty (NaN)
      h = (h + 1) & mask;
    }
    if (this.n === this.v.length) { const v2 = new Float64Array(2 * this.n), m2 = new Float64Array(2 * this.n); v2.set(this.v); m2.set(this.m); this.v = v2; this.m = m2; }
    this.keys[h] = b; this.slot[h] = this.n; this.v[this.n] = v; this.m[this.n] = w; this.n++;
    if (2 * this.n > mask) this.grow();
    return true;
  }
  grow() {
    const oldK = this.keys, oldS = this.slot;
    this.bits++; const size = 1 << this.bits, mask = size - 1;
    this.keys = new Float64Array(size).fill(NaN); this.slot = new Int32Array(size);
    for (let q = 0; q < oldK.length; q++) {
      const b = oldK[q]; if (b !== b) continue;
      let h = Math.imul((b | 0) ^ ((b / 4294967296) | 0), 0x9e3779b1) >>> (32 - this.bits);
      while (this.keys[h] === this.keys[h]) h = (h + 1) & mask;
      this.keys[h] = b; this.slot[h] = oldS[q];
    }
  }
}

// log(exp(a) + exp(b)), safe for -Infinity
const lse = (a, b) => { if (a === -Infinity) return b; if (b === -Infinity) return a; return a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)); };
// first index k with f[k] > x (f sorted)
const upper = (f, x) => { let lo = 0, hi = f.length; while (lo < hi) { const md = (lo + hi) >> 1; if (f[md] <= x) lo = md + 1; else hi = md; } return lo; };
const SOFT_PASTS = MAX_PASTS; // forward pasts at one stage: past this the middle stage moves back one (adaptive middle)
class Restart { constructor(mid) { this.mid = mid; } }

// Windowed futures of a node with two columns left (stage C - 2): every column vector x (sum c1, x_i <= r_i) gives
// F = lf(c1) + lf(c2) - sum phi_i(x_i), phi_i(x) = lf(x) + lf(r_i - x), each with weight 1. The first R - 2 cells are
// enumerated; for the last two, h(t) = phi_a(t) + phi_b(m - t) is convex in t, so the window and the two tails are
// found by binary search, the window listed, and each tail summed outward from its edge until the rest is below
// 1e-17 of the sum (log-concave terms: the rest is at most term / (1 - ratio)). Prefixes whose completions all fall
// below the window add their mass in closed form (Vandermonde); those all above are skipped.
function twoCols(r, c1, c2, lo, hi, cost, budget, out) {
  const R = r.length, F0 = lf(c1) + lf(c2), fRaw = out.f, wRaw = out.w;
  let below = -Infinity;
  const room = new Float64Array(R + 1), lfr = new Float64Array(R + 1), balLo = new Float64Array(R + 1);
  for (let i = R - 1; i >= 0; i--) { room[i] = room[i + 1] + r[i]; lfr[i] = lfr[i + 1] + lf(r[i]); balLo[i] = balLo[i + 1] + balanced(r[i], 2); }
  const phi = (i, x) => lf(x) + lf(r[i] - x);
  const a = R - 2, b = R - 1, ra = r[a], rb = r[b];
  const tail = (F, m, t, dir, tEnd) => { // log of the sum of exp(F - h(t)) from t (its largest term) in direction dir to tEnd, stopping early
    const v0 = F - phi(a, t) - phi(b, m - t);
    let s = 1, prev = 1;
    for (t += dir; dir > 0 ? t <= tEnd : t >= tEnd; t += dir) {
      const q = Math.exp(F - phi(a, t) - phi(b, m - t) - v0); cost[0] += 2;
      s += q;
      if (q < prev && q / (1 - q / prev) < 1e-17 * s) break; // the rest is at most q / (1 - ratio): log-concave terms
      prev = q;
    }
    return v0 + Math.log(s);
  };
  const last = (A, m) => { // the last two cells: t = x_a, m - t = x_b; values F0 - A - h(t)
    const tlo = Math.max(0, m - rb), thi = Math.min(ra, m);
    if (tlo > thi) return;
    const F = F0 - A;
    // dh(t) = h(t + 1) - h(t), increasing; t* = argmin h = first t with dh(t) >= 0
    let L = tlo, H = thi;
    while (L < H) { const md = (L + H) >> 1; const d = Math.log(md + 1) - Math.log(ra - md) - Math.log(m - md) + Math.log(rb - m + md + 1); if (d >= 0) H = md; else L = md + 1; }
    const ts = L;
    const hv = (t) => phi(a, t) + phi(b, m - t);
    const yHi = F - lo, yLo = F - hi; // window: yLo <= h <= yHi; tail: h > yHi; skipped: h < yLo
    // right side (h increasing on [ts, thi]): first t with h >= yLo, first t with h > yHi
    const firstR = (y, strict) => { let p = ts, q = thi + 1; while (p < q) { const md = (p + q) >> 1; const h = hv(md); if (strict ? h > y : h >= y) q = md; else p = md + 1; } return p; };
    const lastL = (y, strict) => { let p = tlo - 1, q = ts - 1; while (p < q) { const md = (p + q + 1) >> 1; const h = hv(md); if (strict ? h > y : h >= y) p = md; else q = md - 1; } return p; }; // last t < ts meeting it
    const w1 = firstR(yLo, false), t1 = firstR(yHi, true), w0 = lastL(yLo, false), t0 = lastL(yHi, true);
    cost[0] += 80;
    for (let t = w1; t < t1; t++) { fRaw.push(F - hv(t)); wRaw.push(0); }
    for (let t = t0 + 1; t <= w0; t++) { fRaw.push(F - hv(t)); wRaw.push(0); }
    cost[0] += 2 * (t1 - w1 + Math.max(0, w0 - t0));
    if (t1 <= thi) below = lse(below, tail(F, m, t1, 1, thi));
    if (t0 >= tlo) below = lse(below, tail(F, m, t0, -1, tlo));
  };
  let over = false;
  const walk = (i, m, A) => {
    if (over) return;
    if (++cost[0] > budget) { over = true; return; }
    // completions of rows i.. : sum phi in [balLo[i], lfr[i]]
    if (F0 - A - lfr[i] > hi) return; // all above the window
    if (F0 - A - balLo[i] < lo) { below = lse(below, F0 - A - lfr[i] + lf(room[i]) - lf(m) - lf(room[i] - m)); return; } // all below
    if (i === a) { last(A, m); return; }
    for (let v = Math.max(0, m - room[i + 1]), vh = Math.min(r[i], m); v <= vh && !over; v++) walk(i + 1, m - v, A + phi(i, v));
  };
  if (R === 1) { const F = F0 - lf(r[0]) - lf(0); if (F < lo) below = F; else if (F <= hi) { fRaw.push(F); wRaw.push(0); } return over ? null : below; } // not reached (R >= 2)
  walk(0, c1, 0);
  if (fRaw.length > MAX_PASTS) over = true;
  return over ? null : below;
}

// returns { total, nodes, pasts, mid } or null when the work passes the budget or memory caps.
// Stages 0 .. mid - 1 are walked forward with their pasts; at stage mid each node meets a windowed future list:
// the futures F (sum over the remaining columns of lf(c) - sum lf(x)) that some live past v there could need,
// lo = limit - max v to hi = limit - min v, sorted and pooled, plus the summed mass of every future below lo
// (those count for every live past). Each list is built backward from its children's windowed lists; a child
// whose futures all fall below its window adds its mass in closed form, one whose futures all lie above is skipped
// (shortest and longest path bounds). Lists are memoized by node with their window and rebuilt, wider, when a
// request falls outside it. Adaptive middle: when the forward pasts of a stage pass SOFT_PASTS, the search starts
// again meeting one stage earlier (the memo is kept).
function ffhNetwork(rowSum, cols, K, limit, budget, midStage) {
  const R = rowSum.length, C = cols.length;
  const colLf = new Float64Array(C + 1), colLeft = new Float64Array(C + 1);
  for (let j = C - 1; j >= 0; j--) { colLf[j] = colLf[j + 1] + lf(cols[j]); colLeft[j] = colLeft[j + 1] + cols[j]; }
  const restCols = Array.from({ length: C }, (_, j) => cols.slice(j));
  const cost = [0], memo = new Map(), info = new Map();
  let nodes = 0, pasts = 0, held = 0, fail_ = false;
  // bounds of a node's futures: gmin (shortest path, a bound), gmax (longest path: cheap bound, exact on demand), all = log of their summed mass
  const nodeInfo = (r, j, key) => {
    let b = info.get(key); if (b) return b;
    cost[0] += 4 * R * (C - j) + 50;
    if (info.size > 4 * MAX_NODES) { fail_ = true; return null; }
    let sumLfR = 0, bal = 0, balCols = 0;
    for (let i = 0; i < R; i++) { sumLfR += lf(r[i]); bal += balanced(r[i], C - j); }
    for (const q of restCols[j]) balCols += balanced(q, R);
    b = { gmin: colLf[j] - maxLfBound(r, restCols[j]), gmax: colLf[j] - Math.max(bal, balCols), exact: j >= C - 1, all: lf(colLeft[j]) - sumLfR };
    if (j === C - 1) b.gmin = b.gmax = b.all;
    info.set(key, b);
    return b;
  };
  const exactMax = (b, r, j) => { // tighten gmax to the longest path
    if (b.exact) return; b.exact = true;
    const s = minLf(r, restCols[j], cost); if (s !== null) b.gmax = Math.min(b.gmax, colLf[j] - s);
  };
  // windowed future list of node (r, j): { lo, hi, below (log mass of futures < lo), f, w, cum, top }
  const futureOf = (r, j, key, lo, hi, once = false) => { // once: asked only once (stage mid), so not kept
    const old = once ? undefined : memo.get(key);
    if (old && old.lo <= lo && old.hi >= hi) return old;
    if (old) { const wd = Math.max(hi, old.hi) - Math.min(lo, old.lo); lo = Math.min(lo, old.lo) - wd; hi = Math.max(hi, old.hi) + wd; held -= old.f.length; } // a miss: widen generously
    nodes++; cost[0] += NODE_COST;
    if (memo.size > MAX_NODES) { fail_ = true; return null; }
    let below = -Infinity, f, w;
    if (j === C - 1) {
      const g = info.get(key)?.all ?? nodeInfo(r, j, key).all;
      if (g < lo) { below = g; f = []; w = []; } else if (g <= hi) { f = [g]; w = [0]; } else { f = []; w = []; }
    } else if (j === C - 2) {
      const o = { f: [], w: [] };
      const bl = twoCols(r, cols[j], cols[j + 1], lo, hi, cost, budget, o);
      if (bl === null) { fail_ = true; return null; }
      below = bl;
      cost[0] += 5 * o.f.length;
      ({ f, w } = pool(o.f, o.w, true));
    } else {
      const fRaw = [], wRaw = [];
      const ok = edges(r, cols[j], cost, budget, (x, e, mult) => {
        if (fail_) return;
        cost[0] += 20 * R + 20; // a key, a sort and a map look-up per edge
        const s = succKey(r, x), ck = (j + 1) + ':' + s.join(',');
        const b = nodeInfo(s, j + 1, ck);
        if (!b) { cost[0] = budget + 1; return; }
        if (e + b.gmin > hi) return; // every completion above the window
        if (e + b.gmax >= lo && !b.exact) exactMax(b, s, j + 1);
        if (e + b.gmax < lo) { below = lse(below, mult + e + b.all); return; } // every completion below: closed form
        const ch = futureOf(s, j + 1, ck, lo - e, hi - e);
        if (!ch) { fail_ = true; cost[0] = budget + 1; return; }
        const cf = ch.f;
        let a = 0; while (a < cf.length && cf[a] < lo - e) a++; // first listed value inside the window (lists are short near the start)
        let bm = ch.below; if (a > 0) bm = lse(bm, ch.top + Math.log(ch.cum[a - 1]));
        if (bm !== -Infinity) below = lse(below, bm + e + mult);
        let k = a; for (; k < cf.length && cf[k] <= hi - e; k++) { fRaw.push(e + cf[k]); wRaw.push(mult + ch.w[k]); }
        cost[0] += 3 * (k - a) + a;
        if (fRaw.length > MAX_PASTS) { fail_ = true; cost[0] = budget + 1; }
      });
      if (!ok || fail_) return null;
      cost[0] += fRaw.length * (6 + 4 * Math.log2(fRaw.length + 2)); // a comparison sort (measured ranks-6 review: under-charged at 10)
      ({ f, w } = pool(fRaw, wRaw));
    }
    if (!once) held += f.length;
    if (held > MAX_PASTS || f.length > MAX_PASTS || cost[0] > budget) { fail_ = true; return null; }
    let top = -Infinity; for (let k = 0; k < f.length; k++) if (f[k] + w[k] > top) top = f[k] + w[k];
    const cum = new Float64Array(f.length);
    for (let k = 0, acc = 0; k < f.length; k++) { acc += Math.exp(f[k] + w[k] - top); cum[k] = acc; }
    const out = { lo, hi, below, f, w, cum, top };
    if (!once) memo.set(key, out);
    return out;
  };
  const run = (mid) => {
    let total = 0;
    const r0 = rowSum.slice().sort((a, b) => b - a);
    const p0 = new Pasts(); p0.add(K, 1);
    let stageMap = new Map([[r0.join(','), { r: r0, p: p0 }]]);
    for (let j = 0; j <= mid; j++) {
      const next = new Map();
      let stored = 0;
      for (const node of stageMap.values()) {
        if (j < mid) nodes++;
        const r = node.r, np = node.p.n, pv = node.p.v, pm = node.p.m;
        node.p = null;
        pasts += np; cost[0] += np + R * C;
        if (cost[0] > budget) return null;
        const key = j + ':' + r.join(','), b = nodeInfo(r, j, key);
        if (!b) return null;
        const active = [];
        for (let k = 0; k < np; k++) {
          if (pv[k] + b.gmin > limit) continue;
          if (pv[k] + b.gmax > limit && !b.exact) { exactMax(b, r, j); if (cost[0] > budget) return null; }
          if (pv[k] + b.gmax <= limit) total += pm[k] * Math.exp(pv[k] + b.all);
          else active.push(k);
        }
        if (active.length === 0) continue;
        if (j === mid) { // meet the windowed future list
          let vmin = Infinity, vmax = -Infinity;
          for (const k of active) { if (pv[k] < vmin) vmin = pv[k]; if (pv[k] > vmax) vmax = pv[k]; }
          const fut = futureOf(r, j, key, limit - vmax, limit - vmin, true);
          if (!fut) return null;
          const { f, cum, top, below } = fut;
          cost[0] += active.length * 20;
          for (const k of active) {
            let s = below === -Infinity ? 0 : Math.exp(pv[k] + below);
            const idx = upper(f, limit - pv[k]);
            if (idx > 0) s += Math.exp(pv[k] + top) * cum[idx - 1];
            total += pm[k] * s;
          }
          continue;
        }
        let over = false;
        const ok = edges(r, cols[j], cost, budget, (x, e, mult) => {
          if (over) return;
          const s = succKey(r, x), sk = s.join(',');
          let tgt = next.get(sk);
          if (!tgt) {
            tgt = { r: s, p: new Pasts() }; next.set(sk, tgt); cost[0] += NODE_COST;
            if (next.size > MAX_NODES) { over = true; return; }
          }
          const tp = tgt.p, em = Math.exp(mult);
          for (const k of active) if (tp.add(pv[k] + e, pm[k] * em)) stored++;
          cost[0] += 3 * active.length + 20 * R; // a key, a sort and a map look-up per edge
          if (stored > SOFT_PASTS) over = true;
        });
        if (over) { if (cost[0] > budget) return null; throw new Restart(j); } // too many pasts ahead: meet here instead
        if (!ok) return null;
      }
      stageMap = next;
    }
    return total;
  };
  let mid = Math.max(0, Math.min(C - 1, midStage ?? Math.floor(C / 2)));
  for (;;) {
    try {
      const total = run(mid);
      return total === null ? null : { total, nodes, pasts, mid, work: cost[0] };
    } catch (e) {
      if (!(e instanceof Restart) || e.mid >= mid) throw e;
      mid = e.mid; fail_ = false;
    }
  }
}

// One hypergeometric draw: successes in n draws without replacement from a pool of total with K successes. Inversion
// from the mode: P(mode) from log factorials, then the neighbours by the ratio P(x + 1)/P(x), taking at each step the
// more likely side (an exact inversion over a reordering of the support); about 0.8 sd steps on average.
// lg is the log factorial (lf, or a lookup table of the same values, see LF_TABLE_MAX).
function hyperDraw(total, K, n, rng, lg = lf) {
  if (n === 0 || K === 0) return 0;
  if (K === total) return n;
  const lo = Math.max(0, n - (total - K)), hi = Math.min(n, K);
  if (lo === hi) return lo;
  const m = Math.min(hi, Math.max(lo, Math.floor((n + 1) * (K + 1) / (total + 2))));
  const pm = Math.exp(lg(K) - lg(m) - lg(K - m) + lg(total - K) - lg(n - m) - lg(total - K - n + m) - lg(total) + lg(n) + lg(total - n));
  let u = rng.uniform() - pm;
  if (u <= 0) return m;
  let l = m - 1, r = m + 1, pl = 0, pr = 0;
  if (l >= lo) pl = pm * (m * (total - K - n + m)) / ((K - m + 1) * (n - m + 1));
  if (r <= hi) pr = pm * ((K - m) * (n - m)) / ((m + 1) * (total - K - n + m + 1));
  for (;;) {
    if (pl <= 0 && pr <= 0) return m; // rounding left a sliver of u: the mode
    if (pr >= pl) {
      u -= pr; if (u <= 0) return r;
      pr = r < hi ? pr * ((K - r) * (n - r)) / ((r + 1) * (total - K - n + r + 1)) : 0; r++;
    } else {
      u -= pl; if (u <= 0) return l;
      pl = l > lo ? pl * (l * (total - K - n + l)) / ((K - l + 1) * (n - l + 1)) : 0; l--;
    }
  }
}

// Fisher-Freeman-Halton exact test of an r x c table.
// options: { method = 'auto' | 'exact' | 'montecarlo', budget = 2e8 (search work units), B = 100000, seed = 1, sampler = 'auto' | 'shuffle' | 'cells' }
export function fisherFreemanHalton(table, options = {}) {
  const { method = 'auto', budget = 2e8, B = 100000, seed = 1, sampler = 'auto' } = options;
  let t = cleanTable(table);
  if (t.length < 2 || t[0].length < 2) return { p: 1, method: 'none', pObserved: 1, rows: t.length, columns: t.length ? t[0].length : 0 };
  if (t.length > t[0].length) t = t[0].map((_, j) => t.map((r) => r[j])); // the nodes are keyed by the shorter side
  const R = t.length, C = t[0].length;
  const rowSum = t.map((r) => r.reduce((a, b) => a + b, 0));
  const colSum = t[0].map((_, j) => t.reduce((a, r) => a + r[j], 0));
  const N = rowSum.reduce((a, b) => a + b, 0);
  const K = rowSum.reduce((a, v) => a + lf(v), 0) - lf(N); // table log P = K + sum over columns of (lf(c_j) - sum_i lf(x_ij))
  let obs = K;
  for (let j = 0; j < C; j++) { obs += lf(colSum[j]); for (let i = 0; i < R; i++) obs -= lf(t[i][j]); }
  const limit = obs + Math.log1p(REL);
  const base = { pObserved: Math.exp(obs), rows: R, columns: C, n: N };

  if (method !== 'montecarlo' && R === 2 && C === 2) { // 2 x 2 at any n: log ratios to the observed table (review round 2)
    // d(x) = log P(x) - log P(observed) by the ratio P(x+1)/P(x) = (c1-x)(a-x) / ((x+1)(N-a-c1+x+1)), outward from the
    // observed cell, so no term is a difference of numbers near n log n; P = sum over d <= log1p(1e-7), over the sum of all.
    const a = rowSum[0], c1 = colSum[0], lo = Math.max(0, a + c1 - N), hi = Math.min(a, c1), x0 = t[0][0];
    if (hi - lo <= budget / 20) {
      const L = hi - lo + 1, d = new Float64Array(L), tol = Math.log1p(REL);
      for (let x = x0; x < hi; x++) d[x + 1 - lo] = d[x - lo] + Math.log(((c1 - x) * (a - x)) / ((x + 1) * (N - a - c1 + x + 1)));
      for (let x = x0; x > lo; x--) d[x - 1 - lo] = d[x - lo] - Math.log(((c1 - x + 1) * (a - x + 1)) / (x * (N - a - c1 + x)));
      let top = 0; for (let k = 0; k < L; k++) if (d[k] > top) top = d[k];
      let all = 0, hit = 0;
      for (let k = 0; k < L; k++) { const e = Math.exp(d[k] - top); all += e; if (d[k] <= tol) hit += e; }
      return { ...base, pObserved: Math.exp(-top) / all, p: Math.min(1, hit / all), method: 'exact', nodes: 1, pasts: 1 };
    }
  }
  // exact only while log probabilities keep about 1e-10 absolute precision (the pooling bins need it)
  if (method !== 'montecarlo' && R * C <= 400 && lf(N) <= 1e6) {
    const res = ffhNetwork(rowSum, colSum.slice().sort((a, b) => b - a), K, limit, budget);
    if (res) return { ...base, p: Math.min(1, res.total), method: 'exact', nodes: res.nodes, pasts: res.pasts };
    if (method === 'exact') fail('too_large_for_exact');
  } else if (method === 'exact') fail('too_large_for_exact');
  // Monte Carlo, never a bare refusal (ranks-6). Two samplers of tables with these margins, each table with its exact
  // probability: shuffling the column labels against the row labels (cost about 3n a draw), or cell by cell, each
  // column split over the rows by successive hypergeometric draws (Patefield 1981; cost about 6 + 3 sd a cell); the
  // cheaper is used. When B draws pass the work limit, fewer draws, never below MIN_DRAWS (a longer run). Only when
  // MIN_DRAWS would take ten times the limit (n about 1e9 or more) does Pearson's chi-squared P stand in, and only
  // when Cochran's rule holds (no expected count below 1, at most 20% below 5); otherwise 'too_large'.
  // (Review: chi-squared on sparse tables gave P = 0.007 where the exact P is about 0.78.)
  const why = method === 'montecarlo' ? undefined : 'too_large_for_exact';
  const shuffleCost = 3 * (N + R * C);
  let tableCost = 0, minExpected = Infinity, below5 = 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const e = rowSum[i] * colSum[j] / N; tableCost += 6 + 3 * Math.sqrt(e);
    if (e < minExpected) minExpected = e; if (e < 5) below5++;
  }
  const byCells = sampler === 'cells' || (sampler !== 'shuffle' && tableCost < shuffleCost);
  const work = byCells ? tableCost : shuffleCost;
  let draws = B;
  if (mcTooLarge(work, B)) {
    draws = Math.max(MIN_DRAWS, Math.floor(MC_LIMIT / work));
    if (work * draws > 10 * MC_LIMIT) {
      if (minExpected < 1 || below5 > 0.2 * R * C || !hasDist()) fail('too_large');
      let x2 = 0;
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const e = rowSum[i] * colSum[j] / N, d = t[i][j] - e; x2 += d * d / e; }
      const df = (R - 1) * (C - 1);
      return { ...base, method: 'chisquared', asymptotic: true, p: dist().chi2_sf(x2, df), statistic: x2, df, minExpected, shareBelow5: below5 / (R * C),
        fallback: { from: why ?? 'montecarlo', reason: 'too_large_for_montecarlo', budget, requestedB: B } };
    }
  }
  const rng = makeRng(seed), counts = new Float64Array(R * C);
  const allColLf = colSum.reduce((a, v) => a + lf(v), 0);
  let hits = 0;
  if (byCells) {
    const rr = new Float64Array(R);
    const tab = N <= LF_TABLE_MAX ? Float64Array.from({ length: N + 1 }, (_, v) => lf(v)) : null, lg = tab ? (v => tab[v]) : lf;
    for (let b = 0; b < draws; b++) {
      rr.set(rowSum); let left = N;
      for (let j = 0; j < C; j++) {
        let need = colSum[j], pool = left;
        for (let i = 0; i < R; i++) {
          const x = i === R - 1 ? need : hyperDraw(pool, rr[i], need, rng, lg);
          counts[i * C + j] = x; rr[i] -= x; need -= x; pool -= rr[i] + x;
        }
        left -= colSum[j];
      }
      let lp = K + allColLf;
      for (let q = 0; q < R * C; q++) lp -= lf(counts[q]);
      if (lp <= limit) hits++;
    }
  } else {
    const labels = new Int32Array(N);
    for (let j = 0, k = 0; j < C; j++) for (let q = 0; q < colSum[j]; q++) labels[k++] = j;
    for (let b = 0; b < draws; b++) {
      for (let i = N - 1; i > 0; i--) { const q = rng.below(i + 1), v = labels[i]; labels[i] = labels[q]; labels[q] = v; }
      counts.fill(0);
      for (let i = 0, k = 0; i < R; i++) for (let q = 0; q < rowSum[i]; q++) counts[i * C + labels[k++]]++;
      let lp = K + allColLf;
      for (let q = 0; q < R * C; q++) lp -= lf(counts[q]);
      if (lp <= limit) hits++;
    }
  }
  const out = { ...base, method: 'montecarlo', sampler: byCells ? 'cells' : 'shuffle', B: draws, seed, ...mcP(hits, draws) };
  if (why || draws < B) out.fallback = { from: why ?? 'montecarlo', reason: draws < B ? 'reduced_draws' : why, budget, requestedB: B };
  return out;
}

// ---- 2 x 2 x K ----
// strata: [[[a, b], [c, d]], ...]. options: { correct = true, conf = 0.95, exact = true }
// exact is null when the conditional distribution would be too large to build (2e8 operations).
// Returns the Mantel-Haenszel common odds ratio with the Robins-Breslow-Greenland interval, the
// Cochran-Mantel-Haenszel chi-squared test, and (exact) the conditional test, estimate and interval.
export function mantelHaenszel(strata, options = {}) {
  const { correct = true, conf = 0.95, exact = true } = options;
  if (!Array.isArray(strata) || strata.length === 0) fail('bad_table');
  if (!(conf > 0 && conf < 1)) fail('bad_confidence');
  const used = [];
  for (const s of strata) {
    if (!Array.isArray(s) || s.length !== 2 || !Array.isArray(s[0]) || !Array.isArray(s[1]) || s[0].length !== 2 || s[1].length !== 2) fail('bad_table');
    const [[a, b], [c, d]] = s;
    if (![a, b, c, d].every(isCount)) fail('counts_not_whole');
    if (a + b + c + d > 1) used.push({ a, b, c, d, n: a + b + c + d }); // a stratum of 0 or 1 carries no information
  }
  if (used.length === 0) fail('no_information');
  let sa = 0, se = 0, sv = 0, sR = 0, sS = 0, sPR = 0, sPSQR = 0, sQS = 0;
  for (const { a, b, c, d, n } of used) {
    const m1 = a + b, m2 = c + d, c1 = a + c, c2 = b + d;
    sa += a; se += m1 * c1 / n; sv += m1 * m2 * c1 * c2 / (n * n * (n - 1));
    const P = (a + d) / n, Q = (b + c) / n, Rr = a * d / n, S = b * c / n;
    sR += Rr; sS += S; sPR += P * Rr; sPSQR += P * S + Q * Rr; sQS += Q * S;
  }
  const delta = sa - se, yates = correct && Math.abs(delta) >= 0.5 ? 0.5 : 0;
  const chi2 = sv > 0 ? (Math.abs(delta) - yates) ** 2 / sv : NaN;
  const oddsRatio = sS > 0 ? sR / sS : (sR > 0 ? Infinity : NaN);
  const out = { strata: used.length, chi2, df: 1, p: NaN, oddsRatio, ci: [NaN, NaN], conf, corrected: correct };
  if (hasDist()) {
    const D = dist();
    if (sv > 0) out.p = D.chi2_sf(chi2, 1);
    if (sR > 0 && sS > 0) {
      const sdLog = Math.sqrt(sPR / (2 * sR * sR) + sPSQR / (2 * sR * sS) + sQS / (2 * sS * sS));
      const z = D.norm_isf((1 - conf) / 2);
      out.ci = [oddsRatio * Math.exp(-z * sdLog), oddsRatio * Math.exp(z * sdLog)];
    }
  }
  if (!exact) return out;
  // exact conditional distribution of S = sum of the a cells, at odds ratio 1
  let d = { lo: 0, p: Float64Array.of(1) }, work = 0;
  for (const { a, b, c, n } of used) {
    const m1 = a + b, c1 = a + c, lo = Math.max(0, m1 + c1 - n), hi = Math.min(m1, c1);
    work += (hi - lo + 1) * d.p.length; // summed over the strata
    if (work > 2e8) { d = null; break; } // too large: no exact part
    const h = new Float64Array(hi - lo + 1);
    const k0 = lf(m1) + lf(n - m1) + lf(c1) + lf(n - c1) - lf(n);
    for (let x = lo; x <= hi; x++) h[x - lo] = Math.exp(k0 - lf(x) - lf(m1 - x) - lf(c1 - x) - lf(n - m1 - c1 + x));
    const p = new Float64Array(d.p.length + h.length - 1);
    for (let i = 0; i < d.p.length; i++) for (let j = 0; j < h.length; j++) p[i + j] += d.p[i] * h[j];
    d = { lo: d.lo + lo, p };
  }
  if (!d) return { ...out, exact: null };
  const k = sa - d.lo, last = d.p.length - 1;
  // the distribution at odds ratio psi is proportional to p[i] * psi^i
  let logp = Array.from(d.p, (v) => Math.log(v));
  // A far-out table: some probabilities fall below the smallest doubles (the observed one too), and the estimate and
  // limits were then roots of a density of zeros. The convolution is redone in logs (log-sum-exp), which keeps every
  // term; tables whose smallest probability is above 1e-250 keep the sums above, bit for bit.
  let small = Infinity; for (let i = 0; i <= last; i++) if (d.p[i] < small) small = d.p[i];
  if (small < 1e-250) {
    let ld = [0];
    for (const { a, b, c, n } of used) {
      const m1 = a + b, c1 = a + c, lo = Math.max(0, m1 + c1 - n), hi = Math.min(m1, c1), lh = new Float64Array(hi - lo + 1);
      const k0 = lf(m1) + lf(n - m1) + lf(c1) + lf(n - c1) - lf(n);
      for (let x = lo; x <= hi; x++) lh[x - lo] = k0 - lf(x) - lf(m1 - x) - lf(c1 - x) - lf(n - m1 - c1 + x);
      const nxt = new Array(ld.length + lh.length - 1);
      for (let m = 0; m < nxt.length; m++) {
        const i0 = Math.max(0, m - lh.length + 1), i1 = Math.min(ld.length - 1, m);
        let mx = -Infinity; for (let i = i0; i <= i1; i++) { const w = ld[i] + lh[m - i]; if (w > mx) mx = w; }
        let sum = 0; for (let i = i0; i <= i1; i++) { const w = ld[i] + lh[m - i] - mx; if (w > -745) sum += Math.exp(w); }
        nxt[m] = mx + Math.log(sum);
      }
      ld = nxt;
    }
    logp = ld;
  }
  let pLess = 0, pGreater = 0, pTwo = 0;
  for (let i = 0; i <= last; i++) {
    const pi = small < 1e-250 ? Math.exp(logp[i]) : d.p[i];
    if (i <= k) pLess += pi;
    if (i >= k) pGreater += pi;
    if (small < 1e-250 ? logp[i] <= logp[k] + Math.log1p(REL) : d.p[i] <= d.p[k] * (1 + REL)) pTwo += pi;
  }
  const at = (logPsi) => { // { mean of i, P(i <= k), P(i >= k) }
    let mx = -Infinity;
    for (let i = 0; i <= last; i++) { const w = logp[i] + i * logPsi; if (w > mx) mx = w; }
    let tot = 0, mean = 0, le = 0, ge = 0;
    for (let i = 0; i <= last; i++) {
      const w = Math.exp(logp[i] + i * logPsi - mx);
      tot += w; mean += i * w; if (i <= k) le += w; if (i >= k) ge += w;
    }
    return { mean: mean / tot, le: le / tot, ge: ge / tot };
  };
  const solve = (f) => { // f increasing in log psi; root by bisection, on a bracket that is checked
    let lo = -60, hi = 60;
    if (!(f(lo) < 0)) lo = -700;
    if (!(f(hi) >= 0)) hi = 700;
    if (!(f(lo) < 0) || !(f(hi) >= 0)) return NaN;
    for (let it = 0; it < 200 && hi - lo > 1e-13; it++) { const mid = (lo + hi) / 2; if (f(mid) < 0) lo = mid; else hi = mid; }
    return Math.exp((lo + hi) / 2);
  };
  const alpha = (1 - conf) / 2;
  out.exact = {
    statistic: sa, min: d.lo, max: d.lo + last,
    pLess: Math.min(1, pLess), pGreater: Math.min(1, pGreater),
    p: Math.min(1, pTwo), // probability-ordered, as Fisher's exact test
    pDoubled: Math.min(1, 2 * Math.min(pLess, pGreater)),
    oddsRatio: last === 0 ? NaN : k === 0 ? 0 : k === last ? Infinity : solve((l) => at(l).mean - k), // conditional maximum-likelihood estimate
    ci: last === 0 ? [0, Infinity] : [k === 0 ? 0 : solve((l) => at(l).ge - alpha), k === last ? Infinity : solve((l) => alpha - at(l).le)],
  };
  return out;
}

// ---- Hardy-Weinberg exact test, two alleles ----
// Counts of the three genotypes (AA, AB, BB). p = total probability of the heterozygote counts that are
// as or less likely than the one seen, given the allele counts.
export function hardyWeinberg(nAA, nAB, nBB) {
  if (![nAA, nAB, nBB].every(isCount)) fail('counts_not_whole');
  const N = nAA + nAB + nBB;
  if (N === 0) fail('no_information');
  if (N > 5e6) fail('too_large_for_exact');
  const nA = 2 * nAA + nAB, nB = 2 * N - nA, minor = Math.min(nA, nB);
  const k0 = lf(N) + lf(nA) + lf(nB) - lf(2 * N);
  const hets = [], lp = [];
  for (let h = minor % 2; h <= minor; h += 2) {
    hets.push(h);
    lp.push(k0 + h * Math.LN2 - lf((nA - h) / 2) - lf(h) - lf((nB - h) / 2));
  }
  let sum = 0;
  const pr = lp.map((v) => { const e = Math.exp(v); sum += e; return e; });
  const k = hets.indexOf(nAB);
  let p = 0, pFewer = 0, pMore = 0, expected = 0;
  for (let i = 0; i < pr.length; i++) {
    const q = pr[i] / sum;
    expected += hets[i] * q;
    if (pr[i] <= pr[k] * (1 + REL)) p += q;
    if (i <= k) pFewer += q;
    if (i >= k) pMore += q;
  }
  const pPoint = pr[k] / sum;
  return {
    n: N, alleleA: nA, alleleB: nB, heterozygotes: nAB, expectedHeterozygotes: expected,
    p: Math.min(1, p), midP: Math.min(1, p - pPoint / 2), pPoint,
    pFewerHeterozygotes: Math.min(1, pFewer), pMoreHeterozygotes: Math.min(1, pMore),
    alleleFrequencyA: nA / (2 * N), inbreeding: 1 - nAB / (2 * N * (nA / (2 * N)) * (nB / (2 * N))),
  };
}
