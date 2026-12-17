// Tally survival engine, part C2b: interval-censored survival (catalogue row 12.13).
// Plain JavaScript; takes `dist` from ../lm/boost-dist.mjs (chi2Sf, normInv, normSf); imports nothing.
// Written from Turnbull (1976, JRSS B 38:290), Peto (1973), Groeneboom, Jongbloed and Wellner
// (2008, Scand J Stat 35:385, support reduction), Finkelstein (1986, Biometrics 42:845), Fay (1996,
// Biometrics 52:811; 1999, Stat Med 18:273) and Fay and Shaw (2010, J Stat Softw 36(2)).
// Also Wellner and Zhan (1997, JASA 92:945, EM-ICM), Sun (1996, Stat Med 15:1387, logrank1 scores) and
// Fay (1996, normal scores). No code from R interval, icenReg or Icens (GPL): their numbers are used in
// the tests only.
//
//   const ic = createInterval({ dist });
//   ic.npmle(data, { tol })        // Turnbull's estimate: innermost intervals, masses, KKT check
//   ic.survAt(fit, times)          // S(t) = P(T > t); a range [lower, upper] inside a support interval
//   ic.test(data, { scores, method, reference, nmc, seed })  // k-group generalised log-rank test
//   ic.ph(data, { level, reference })  // grouped-continuous PH (Finkelstein 1986); data.x numeric columns
//   ic.parametric(data, { model, level, reference })  // Weibull, log-normal or log-logistic AFT (as survreg interval2)
//   ic.fromChecks({ lastAlive, foundDead, group })  // once-a-day checks -> intervals
//
// data: { left, right, group (optional for npmle) }. Each row is the interval (left, right]: the
// event happened after `left` and at or before `right`. right = Infinity (or null) is right-censored;
// left = 0 (or -Infinity) with a finite right is left-censored; left === right is an exact time [t, t].
// This is R interval's default (Lin = FALSE, Rin = TRUE). Missing or crossed values are a TypeError.
//
// Conventions (each tested):
// - Innermost (support) intervals: endpoints sorted by value; at a tie an exact time's left end comes
//   first, then closed right ends, then open left ends. Every left end followed directly by a right end
//   makes one innermost interval (Turnbull 1976). The NPMLE puts all its mass on these.
// - NPMLE: 50 self-consistency (EM) steps from equal masses, then EM-ICM until the log-likelihood stops
//   rising (relative 1e-13), then support reduction: Newton steps on
//   f(p) = sum log(a_i.p) - n sum p over the masses kept, a coordinate that reaches zero is dropped, the
//   interval with the largest positive gradient is added. Stops when the KKT conditions hold:
//   d_j = sum_i a_ij / (a_i.p) <= n for every interval, = n where p_j > 0, to |d_j/n - 1| <= tol
//   (default 1e-10). `kkt.maxViolation` is reported; failing to reach it is the refusal `not-converged`.
//   The likelihood maximum is unique; the masses need not be (Gentleman and Geyer 1994): not checked.
// - Test scores at the pooled NPMLE, with A_i = P(T > left_i), B_i = P(T > right_i):
//   logrank2 (Finkelstein): c_i = (A log A - B log B) / (A - B), 0 log 0 = 0;
//   logrank1 (Sun): c_i = (B H_B - A H_A) / (A - B), H the discrete cumulative hazard sum p_k / S(before k);
//   wmw (Peto and Peto, proportional odds): c_i = A + B - 1;
//   normal (Fay 1996, 'pclt' only, as R interval): c_i = (phi(u_B) - phi(u_A)) / (A - B), u = Phi^-1(1 - S).
//   Sign: the group sum U is positive when the group fails earlier than expected (as R interval).
//   method 'pclt': permutation central limit, V = s^2 (diag(n_g) - n n'/N), s^2 = sum (c - cbar)^2 / (N-1).
//   method 'score' (default): the score test of beta = 0 in the grouped-continuous model (PH for
//   logrank2, proportional odds for wmw, logistic discrete hazard for logrank1) with the baseline at every
//   cut between support intervals of positive mass as nuisance; V = I_bb - I_bt I_tt^-1 I_tb from the
//   observed information.
//   method 'exact.network' (2 groups) / 'exact.mc': permutation p-values on the same scores (see permutationP).
//   Chi-squared on k - 1 df; for 2 groups also z = U_1 / sqrt(V), U_1 of the first sorted level (or the
//   `reference` level), named in `zGroup`. R ictest uses the group of the first row instead, so its z
//   and one-sided tails have the opposite sign when that is not the first sorted level.
// - Grouped-continuous PH (Finkelstein 1986): S_i(t) = S0(t)^exp(beta'z_i), z_i the group indicators then
//   the numeric columns of data.x (the baseline is at x = 0; a column on a large offset is centred for the fit and
//   the baseline moved back, result field centredAt), S0 free at the cuts between
//   the pooled positive-mass support intervals. Newton from the NPMLE and beta = 0, step halving, S0
//   kept decreasing; SE from the inverse observed information; likelihood-ratio test against beta = 0.
//   Output: `baseline` (S0 mass per support interval) and `cumHazard` (baseline cumulative hazard at the
//   cuts between support intervals, one value fewer; it keeps the tail that the S0 masses lose).
//   When every interval is one cell of a common grid (once-a-day checks) or right-censored, this is
//   the discrete-time complementary log-log model with one intercept per day (`grid: true`).
// Reasons are codes: no-rows, not-converged, one-group, empty-group, no-information, variance-singular,
// boundary (S0 would stop decreasing; the fit is not reported), monotone-likelihood (ph: the fit failed and
// the group levels in `earlier` have every event no later than every other row's, so the coefficients in
// `diverging`, each with its direction `toward`, have no finite unique estimate; see separatedGroups), collinear
// (ph: a design column is a combination of the constant and the earlier columns; `term` names it),
// exact-two-groups-only and too-large (permutation tests), nonpositive-time (parametric: an exact
// time or right end at or below 0, or a negative finite left end).

const bad = (m) => { throw new TypeError(m); };

function cholSolve(A, b) { // A symmetric positive definite (copied); null when not
  const n = A.length, L = A.map((r) => r.slice());
  for (let j = 0; j < n; j++) {
    let s = L[j][j];
    for (let k = 0; k < j; k++) s -= L[j][k] * L[j][k];
    if (!(s > 0) || !Number.isFinite(s)) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < n; i++) {
      let t = L[i][j];
      for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k];
      L[i][j] = t / L[j][j];
    }
  }
  const solve1 = (v) => {
    const y = v.slice();
    for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) y[i] -= L[i][k] * y[k]; y[i] /= L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) y[i] -= L[k][i] * y[k]; y[i] /= L[i][i]; }
    return y;
  };
  return Array.isArray(b[0]) ? b[0].map((_, c) => solve1(b.map((r) => r[c]))).reduce((M, col, c) => { col.forEach((v, r) => { M[r][c] = v; }); return M; }, b.map((r) => r.map(() => 0))) : solve1(b);
}
// Weighted pool-adjacent-violators: the non-decreasing x minimising sum w (x - y)^2.
function pava(y, w) {
  const v = [], ww = [], len = [];
  for (let i = 0; i < y.length; i++) {
    v.push(y[i]); ww.push(w[i]); len.push(1);
    while (v.length > 1 && v[v.length - 2] > v[v.length - 1]) {
      const w2 = ww.pop(), v2 = v.pop(), l2 = len.pop(), k = v.length - 1;
      v[k] = (v[k] * ww[k] + v2 * w2) / (ww[k] + w2); ww[k] += w2; len[k] += l2;
    }
  }
  const out = [];
  for (let k = 0; k < v.length; k++) for (let c = 0; c < len[k]; c++) out.push(v[k]);
  return out;
}
// Group levels sorted, as R's factor order; the first is the reference. All numbers: ascending. Any text among them:
// every label is compared as text ('10' < '1a' < '2', as factor() on a character column), so the order never depends
// on the order of the rows (a comparison that mixed the two rules was not transitive).
const sortLevels = (g) => {
  const u = [...new Set(g)];
  if (new Set(u.map(String)).size !== u.length) bad('group labels must not mix numbers and text that read the same');
  const numeric = u.every((v) => typeof v === 'number');
  return u.sort((a, b) => (numeric ? a - b : String(a).localeCompare(String(b), 'en')));
};
// Sorted levels with an optional `reference` level moved to the front (test, ph and parametric). R has no
// such option: ictest takes the group of the first row, ic_sp and survreg the first factor level (relevel).
const orderLevels = (g, reference) => {
  const levels = sortLevels(g);
  if (reference === undefined) return levels;
  if (!levels.includes(reference)) bad('reference must be one of the group levels (same type: 1 and "1" differ)');
  return [reference, ...levels.filter((v) => v !== reference)];
};
// log Gamma by the Lanczos approximation (g = 7, 9 terms; relative error about 1e-15 for x > 0)
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
const lgam = (x) => {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgam(1 - x);
  x -= 1; let a = LANCZOS[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
};
const xlogx = (x) => (x > 0 ? x * Math.log(x) : 0);

const CENTRE_FROM = 100; // as lm.mjs: a column whose mean is over this many of its root-mean-square deviations is centred for the fit
export function createInterval({ dist } = {}) {
  if (!dist || typeof dist.chi2Sf !== 'function' || typeof dist.normInv !== 'function') bad('createInterval needs the distributions adapter (loadDist)');

  function rows(data, needGroup) {
    if (!data || !Array.isArray(data.left) || !Array.isArray(data.right)) bad('data needs left and right arrays');
    const n = data.left.length;
    if (data.right.length !== n) bad('left and right differ in length');
    if (needGroup && (!Array.isArray(data.group) || data.group.length !== n)) bad('data.group is needed, one per row');
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const l = data.left[i] === -Infinity ? -Infinity : data.left[i];
      const r = data.right[i] === null || data.right[i] === Infinity ? Infinity : data.right[i];
      if (typeof l !== 'number' || Number.isNaN(l) || l === Infinity) bad(`left[${i}] is not a number`);
      if (typeof r !== 'number' || Number.isNaN(r) || r === -Infinity) bad(`right[${i}] is not a number`);
      if (r < l) bad(`row ${i}: right is before left`);
      if (needGroup && (data.group[i] === null || data.group[i] === undefined || Number.isNaN(data.group[i]))) bad(`group[${i}] is missing`);
      L.push(l); R.push(r);
    }
    return { n, L, R };
  }

  // Innermost intervals and, per row, the indices of those it contains.
  function innermost(L, R) {
    const ev = [];
    for (let i = 0; i < L.length; i++) {
      const exact = L[i] === R[i];
      ev.push({ v: L[i], c: exact ? 0 : 2, left: true }, { v: R[i], c: 1, left: false });
    }
    ev.sort((a, b) => a.v - b.v || a.c - b.c);
    const iv = [];
    for (let k = 0; k + 1 < ev.length; k++) {
      if (ev[k].left && !ev[k + 1].left) iv.push({ left: ev[k].v, right: ev[k + 1].v, exact: ev[k].c === 0 });
    }
    // dedupe (several identical rows give one interval each pass only once, but be safe)
    const uniq = iv.filter((x, j) => j === 0 || x.left !== iv[j - 1].left || x.right !== iv[j - 1].right || x.exact !== iv[j - 1].exact);
    const inside = (i, x) => (x.exact ? (L[i] === R[i] ? x.left === L[i] : L[i] < x.left && x.left <= R[i])
      : (L[i] !== R[i] && L[i] <= x.left && x.right <= R[i]));
    const after = (i, x) => (x.exact ? x.left > R[i] : x.left >= R[i]); // interval wholly beyond right_i
    const A = [], beyond = [];
    for (let i = 0; i < L.length; i++) {
      const a = [];
      let first = -1;
      for (let j = 0; j < uniq.length; j++) {
        if (inside(i, uniq[j])) a.push(j);
        if (first < 0 && after(i, uniq[j])) first = j;
      }
      A.push(a); beyond.push(first < 0 ? uniq.length : first);
    }
    return { iv: uniq, A, beyond };
  }

  // Each row contains a contiguous run lo..hi of the innermost intervals (they are disjoint and sorted),
  // so s_i = sum of p over the run comes from a cumulative sum, the gradient from a difference array and
  // the Hessian on the support from a two-dimensional difference array: O(n + m) per evaluation and
  // O(n + k^2) for the Hessian, where the earlier dense form cost O(n m) per evaluation.
  function fitNpmle(L, R, tol) {
    const n = L.length;
    const { iv, A, beyond } = innermost(L, R);
    const m = iv.length;
    const lo = new Int32Array(n), hi = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const a = A[i];
      lo[i] = a[0]; hi[i] = a[a.length - 1];
      if (!a.length || hi[i] - lo[i] + 1 !== a.length) throw new Error('internal: a row does not contain a contiguous run of innermost intervals');
    }
    const cum = new Float64Array(m + 1);
    const sOf = (q) => {
      for (let j = 0; j < m; j++) cum[j + 1] = cum[j] + q[j];
      const s = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (hi[i] - lo[i] < 64) { let v = 0; for (let j = lo[i]; j <= hi[i]; j++) v += q[j]; s[i] = v; } // short runs summed directly
        else s[i] = cum[hi[i] + 1] - cum[lo[i]];
      }
      return s;
    };
    const sumInv = (s) => { // r_j = sum over rows containing j of 1 / s_i
      const d = new Float64Array(m + 1);
      for (let i = 0; i < n; i++) { const w = 1 / s[i]; d[lo[i]] += w; d[hi[i] + 1] -= w; }
      const r = new Float64Array(m); let acc = 0;
      for (let j = 0; j < m; j++) { acc += d[j]; r[j] = acc; }
      return r;
    };
    const total = (q) => { let t = 0; for (let j = 0; j < m; j++) t += q[j]; return t; };
    const f = (q) => { const s = sOf(q); let v = 0; for (let i = 0; i < n; i++) { if (!(s[i] > 0)) return -Infinity; v += Math.log(s[i]); } return v - n * total(q); };
    let p = new Array(m).fill(1 / m);
    const em = () => { const r = sumInv(sOf(p)); p = p.map((v, j) => (v * r[j]) / n); };
    for (let it = 0; it < 50; it++) em(); // self-consistency (EM)
    // EM-ICM (Wellner and Zhan 1997): on the cumulative F_r = p_0 + ... + p_r, row i has
    // s_i = F_hi - F_(lo-1), so the log-likelihood's gradient and diagonal Hessian in F are sparse.
    // Step: weighted isotonic regression of F + g / w, clipped to [0, 1], step halved until the
    // log-likelihood rises; one EM step between. It brings the support down to near its final size
    // before the Newton stage, whose dense Cholesky costs O(k^3) in the support size k.
    if (m > 2) {
      let ll = f(p);
      for (let it = 0; it < 500; it++) {
        const s = sOf(p), gF = new Float64Array(m), wF = new Float64Array(m);
        for (let i = 0; i < n; i++) {
          const a = 1 / s[i], b = a * a;
          gF[hi[i]] += a; wF[hi[i]] += b;
          if (lo[i] > 0) { gF[lo[i] - 1] -= a; wF[lo[i] - 1] += b; }
        }
        const F0 = new Float64Array(m - 1); let acc = 0;
        for (let r = 0; r < m - 1; r++) { acc += p[r]; F0[r] = acc; }
        const y = [], w = [];
        for (let r = 0; r < m - 1; r++) { const wr = wF[r] > 0 ? wF[r] : 1e-12; y.push(F0[r] + gF[r] / wr); w.push(wr); }
        const Fn = pava(y, w).map((v) => Math.min(1, Math.max(0, v)));
        let t = 1, improved = false;
        for (let h = 0; h < 30; h++, t /= 2) {
          const q = new Array(m); let prev = 0;
          for (let r = 0; r < m - 1; r++) { const Fr = F0[r] + t * (Fn[r] - F0[r]); q[r] = Math.max(0, Fr - prev); prev = Math.max(prev, Fr); }
          q[m - 1] = Math.max(0, 1 - prev);
          const lq = f(q);
          if (lq > ll) { p = q; ll = lq; improved = true; break; }
        }
        em();
        const l2 = f(p), gain = l2 - ll;
        ll = l2;
        if (!improved && Math.abs(gain) < 1e-12 * Math.abs(ll)) break;
        if (improved && gain >= 0 && gain < 1e-13 * Math.abs(ll)) break;
      }
    }
    const grad = (q) => { const s = sOf(q), r = sumInv(s), g = new Array(m); for (let j = 0; j < m; j++) g[j] = r[j] - n; return { g, s }; };
    let S = new Set(p.map((_, j) => j).filter((j) => p[j] > 1e-3 / m));
    for (let j = 0; j < m; j++) if (!S.has(j)) p[j] = 0;
    { const t0 = total(p); p = p.map((v) => v / t0); }
    let iter = 0, viol = Infinity, lastAdd = 0;
    for (; iter < 5000; iter++) {
      const { g, s } = grad(p);
      viol = 0; let addJ = -1, addG = 0;
      for (let j = 0; j < m; j++) {
        const v = S.has(j) ? Math.abs(g[j]) : Math.max(0, g[j]);
        viol = Math.max(viol, v / n);
        if (!S.has(j) && g[j] > addG) { addG = g[j]; addJ = j; }
      }
      if (viol <= tol) break;
      let gS = 0; for (const j of S) gS = Math.max(gS, Math.abs(g[j]) / n);
      if (addJ >= 0 && addG / n > tol && (gS <= 1e-8 || iter - lastAdd > 25)) { lastAdd = iter; // vertex-direction step: p <- (1 - a) p + a e_j, a maximising f
        const dphi = (al) => { let acc = 0; for (let i = 0; i < n; i++) { const aj = lo[i] <= addJ && addJ <= hi[i] ? 1 : 0; acc += (aj - s[i]) / (s[i] + al * (aj - s[i])); } return acc; };
        let lo2 = 0, hi2 = 1;
        for (let h = 0; h < 60; h++) { const mid = (lo2 + hi2) / 2; if (dphi(mid) > 0) lo2 = mid; else hi2 = mid; }
        p = p.map((v, j) => (1 - lo2) * v + (j === addJ ? lo2 : 0));
        S.add(addJ);
        continue;
      }
      const idx = [...S].sort((x, y) => x - y), k = idx.length;
      const below = new Int32Array(m + 1); // below[j] = number of support intervals with index < j
      for (let r = 0, j = 0; j <= m; j++) { while (r < k && idx[r] < j) r++; below[j] = r; }
      const D = Array.from({ length: k + 1 }, () => new Float64Array(k + 1));
      for (let i = 0; i < n; i++) {
        const r0 = below[lo[i]], r1 = below[hi[i] + 1]; // support positions r0..r1-1 lie in the row
        if (r1 <= r0) continue;
        const w = 1 / (s[i] * s[i]);
        D[r0][r0] += w; D[r0][r1] -= w; D[r1][r0] -= w; D[r1][r1] += w;
      }
      const H = idx.map(() => new Array(k).fill(0));
      for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) {
        H[r][c] = D[r][c] + (r > 0 ? H[r - 1][c] : 0) + (c > 0 ? H[r][c - 1] : 0) - (r > 0 && c > 0 ? H[r - 1][c - 1] : 0);
      }
      for (let r = 0; r < k; r++) H[r][r] *= 1 + 1e-14; // guard against round-off only
      const d = cholSolve(H, idx.map((j) => g[j]));
      if (!d) break;
      let tmax = 1, hit = -1;
      for (let r = 0; r < k; r++) if (d[r] < 0 && p[idx[r]] + d[r] < 0) { const t = -p[idx[r]] / d[r]; if (t < tmax) { tmax = t; hit = idx[r]; } }
      const f0 = f(p);
      let t = tmax, ok = false, q;
      for (let h = 0; h < 60; h++, t /= 2) {
        q = p.slice(); idx.forEach((j, r) => { q[j] = Math.max(0, p[j] + t * d[r]); });
        if (t === tmax && hit >= 0) q[hit] = 0;
        if (f(q) >= f0 - 1e-12 * Math.abs(f0)) { ok = true; break; }
      }
      if (!ok) break;
      p = q;
      for (const j of [...S]) if (p[j] <= 0) { p[j] = 0; S.delete(j); }
    }
    const tot = total(p);
    p = p.map((v) => v / tot);
    // final check with every s_i summed directly (no cumulative differences)
    const sx = new Array(n);
    for (let i = 0; i < n; i++) { let v = 0; for (let j = lo[i]; j <= hi[i]; j++) v += p[j]; sx[i] = v; }
    { const r = sumInv(sx); viol = 0; for (let j = 0; j < m; j++) { const g2 = r[j] - n; viol = Math.max(viol, (p[j] > 0 ? Math.abs(g2) : Math.max(0, g2)) / n); } }
    const logLik = sx.reduce((a, x) => a + Math.log(x), 0);
    return { iv, A, beyond, p, s: sx, logLik, viol, iter, converged: viol <= tol };
  }

  function npmle(data, { tol = 1e-10 } = {}) {
    const { n, L, R } = rows(data, false);
    if (n === 0) return { ok: false, reason: 'no-rows' };
    const one = (Ls, Rs) => {
      const r = fitNpmle(Ls, Rs, tol);
      const out = {
        ok: r.converged, n: Ls.length,
        intervals: r.iv.map((x, j) => ({ left: x.left, right: x.right, closedLeft: x.exact, p: r.p[j] })),
        logLik: r.logLik, kkt: { maxViolation: r.viol, tol }, iterations: r.iter,
      };
      if (!r.converged) { out.reason = 'not-converged'; }
      return out;
    };
    const res = one(L, R);
    if (Array.isArray(data.group)) {
      if (data.group.length !== n) bad('data.group must have one value per row');
      data.group.forEach((v, i) => { if (v == null || (typeof v === 'number' && Number.isNaN(v))) bad(`group[${i}] is missing`); }); // refused, as test() does
      const levels = sortLevels(data.group);
      res.groups = Object.fromEntries(levels.map((g) => {
        const k = data.group.map((v, i) => (v === g ? i : -1)).filter((i) => i >= 0);
        return [String(g), one(k.map((i) => L[i]), k.map((i) => R[i]))];
      }));
    }
    return res;
  }

  function survAt(fit, times) {
    if (!fit || !Array.isArray(fit.intervals)) bad('survAt needs a result of npmle');
    const one = (t) => {
      let above = 0, below = 0;
      for (const x of fit.intervals) {
        if (x.closedLeft ? x.left > t : x.left >= t) above += x.p;
        else if (x.right <= t) below += x.p;
      }
      const lower = above, upper = 1 - below;
      return { time: t, lower, upper, S: Math.abs(upper - lower) <= 1e-12 ? lower : null };
    };
    return (Array.isArray(times) ? times : [times]).map(one);
  }

  // Groups, design columns and the pooled fit restricted to positive mass. Design Z (n x p): indicators
  // for group levels 2..k (sorted levels, the first the reference), then the numeric columns of data.x
  // (ph only; used as given, not centred). test() needs the group; ph() needs a group or x.
  function prepare(data, tol, { allowX = false, reference } = {}) {
    const hasG = data && data.group !== undefined && data.group !== null;
    const hasX = allowX && data && data.x !== undefined && data.x !== null;
    if (!allowX && data && data.x !== undefined && data.x !== null) bad('x is taken by ph only');
    if (allowX && !hasG && !hasX) bad('ph needs data.group, data.x or both');
    const { n, L, R } = rows(data, hasG || !allowX);
    if (n === 0) return { reason: 'no-rows' };
    if (!hasG && reference !== undefined) bad('reference must be one of the group levels');
    const levels = hasG ? orderLevels(data.group, reference) : [null];
    if (hasG && levels.length < 2 && !hasX) return { reason: 'one-group' };
    const g = hasG ? data.group.map((v) => levels.indexOf(v)) : new Array(n).fill(0);
    const terms = levels.slice(1).map((lv) => ({ term: String(lv), vs: String(levels[0]), kind: 'group' }));
    const cols = terms.map((_, r) => g.map((v) => (v === r + 1 ? 1 : 0)));
    if (hasX) {
      if (typeof data.x !== 'object' || Array.isArray(data.x) || !Object.keys(data.x).length) bad('x must be an object of named numeric columns');
      for (const [name, c] of Object.entries(data.x)) {
        if (!Array.isArray(c) || c.length !== n || !c.every(Number.isFinite)) bad(`x.${name} must hold one finite number per row`);
        if (terms.some((t) => t.term === name)) bad(`x.${name} has the same name as a group level`);
        terms.push({ term: name, kind: 'x' }); cols.push(c.slice());
      }
    }
    // A numeric column on a large offset (a year, a day number): when a column's mean is over CENTRE_FROM times its
    // root-mean-square deviation (the rule of lm.mjs), every numeric column is centred for the fit. The cut
    // parameters absorb the shift (theta_c + m'b), so the slopes, their covariance, the log-likelihood and the support
    // are those of x as given; ph() moves the baseline back to x = 0. Below that the columns are used as given.
    let centre = null;
    if (hasX) {
      const stats = cols.map((c) => { const mu = c.reduce((t, v) => t + v, 0) / n; return { mu, dev: Math.sqrt(c.reduce((t, v) => t + (v - mu) * (v - mu), 0) / n) }; });
      if (terms.some((t, j) => t.kind === 'x' && Math.abs(stats[j].mu) > CENTRE_FROM * stats[j].dev)) {
        // a column that does not vary beyond the rounding of its own values is the constant
        const flat = terms.findIndex((t, j) => !(stats[j].dev > 64 * Number.EPSILON * Math.abs(stats[j].mu)));
        if (flat >= 0) return { reason: 'collinear', term: terms[flat].term };
        // the same pivot rule as below, on the centred columns (the constant is already taken out)
        const p = cols.length, G = Array.from({ length: p }, () => new Array(p).fill(0));
        for (let i = 0; i < n; i++) {
          const r = cols.map((c, j) => (c[i] - stats[j].mu) / stats[j].dev);
          for (let u = 0; u < p; u++) for (let v = 0; v < p; v++) G[u][v] += r[u] * r[v] / n;
        }
        for (let u = 0; u < p; u++) {
          let d = G[u][u];
          for (let t = 0; t < u; t++) d -= G[u][t] * G[u][t];
          if (!(d > 1e-10 * G[u][u])) return { reason: 'collinear', term: terms[u].term };
          d = Math.sqrt(d); G[u][u] = d;
          for (let v = u + 1; v < p; v++) { let x = G[v][u]; for (let t = 0; t < u; t++) x -= G[v][t] * G[u][t]; G[v][u] = x / d; }
        }
        centre = terms.map((t, j) => (t.kind === 'x' ? stats[j].mu : 0));
        cols.forEach((c, j) => { if (centre[j] !== 0) for (let i = 0; i < n; i++) c[i] -= centre[j]; });
      }
    }
    const Z = Array.from({ length: n }, (_, i) => cols.map((c) => c[i]));
    if (hasX && !centre) { // the baseline absorbs a constant, so [1, Z] must have full column rank
      const p = cols.length, G = Array.from({ length: p + 1 }, () => new Array(p + 1).fill(0));
      const sc = cols.map((c) => Math.max(1e-300, Math.sqrt(c.reduce((t, v) => t + v * v, 0) / n)));
      for (let i = 0; i < n; i++) {
        const r = [1, ...cols.map((c, j) => c[i] / sc[j])];
        for (let u = 0; u <= p; u++) for (let v = 0; v <= p; v++) G[u][v] += r[u] * r[v] / n;
      }
      // pivot-free Cholesky: a pivot below 1e-10 of its diagonal means a column is (nearly) a
      // combination of the constant and the earlier ones
      for (let u = 0; u <= p; u++) {
        let d = G[u][u];
        for (let t = 0; t < u; t++) d -= G[u][t] * G[u][t];
        if (!(d > 1e-10 * G[u][u])) return { reason: 'collinear', term: u === 0 ? null : terms[u - 1].term };
        d = Math.sqrt(d); G[u][u] = d;
        for (let v = u + 1; v <= p; v++) { let x = G[v][u]; for (let t = 0; t < u; t++) x -= G[v][t] * G[u][t]; G[v][u] = x / d; }
      }
    }
    const fit = fitNpmle(L, R, tol);
    if (!fit.converged) return { reason: 'not-converged' };
    const posJ = fit.p.map((v, j) => j).filter((j) => fit.p[j] > 0);
    const m = posJ.length;
    const Scut = new Array(m + 1).fill(0); // Scut[c] = mass of positive intervals after the c-th
    for (let c = m - 1; c >= 0; c--) Scut[c] = Scut[c + 1] + fit.p[posJ[c]];
    Scut[0] = 1;
    const rank = new Map(posJ.map((j, r) => [j, r]));
    const a = [], b = [];
    for (let i = 0; i < n; i++) {
      const rs = fit.A[i].filter((j) => rank.has(j)).map((j) => rank.get(j));
      a.push(Math.min(...rs)); b.push(Math.max(...rs) + 1);
    }
    const grid = (() => { // every finite interval one cell of a common grid, positive-mass cells contiguous
      const w = [];
      for (let i = 0; i < n; i++) if (Number.isFinite(R[i])) w.push(R[i] - L[i]);
      if (!w.length || w.some((x) => x !== w[0]) || !(w[0] > 0)) return false;
      const all = [...L.filter(Number.isFinite), ...R.filter(Number.isFinite)];
      return all.every((x) => Math.abs(x / w[0] - Math.round(x / w[0])) < 1e-9);
    })();
    return { n, L, R, levels, g, Z, terms, fit, m, Scut, a, b, grid, centre };
  }

  const LINKS = {
    ph: { F: (u) => Math.exp(-Math.exp(u)), inv: (S) => Math.log(-Math.log(S)),
      d1: (u) => -Math.exp(u) * Math.exp(-Math.exp(u)), d2: (u) => { const e = Math.exp(u); return Math.exp(-e) * e * (e - 1); } },
    po: { F: (u) => 1 / (1 + Math.exp(u)), inv: (S) => Math.log((1 - S) / S),
      d1: (u) => { const F = 1 / (1 + Math.exp(u)); return -F * (1 - F); }, d2: (u) => { const F = 1 / (1 + Math.exp(u)); return -F * (1 - F) * (2 * F - 1); } },
    // normal location shift: S = 1 - Phi(u)
    normal: { F: (u) => dist.normSf(u), inv: (S) => -dist.normInv(S),
      d1: (u) => -Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI), d2: (u) => u * Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI) },
  };

  // Log-likelihood, gradient and observed information of the grouped-continuous model.
  // theta[c] for cuts c = 1..m-1 (index c-1), beta for the p design columns (eta_i = Z_i beta).
  // Row probability D = F(theta_a + eta) - F(theta_b + eta), F(-inf) = 1 at cut 0, F = 0 at cut m.
  function gcModel(P, link, theta, beta) {
    const { n, m, a, b, Z } = P, p = beta.length, q = m - 1 + p;
    const lk = LINKS[link];
    let ll = 0; const U = new Array(q).fill(0), I = Array.from({ length: q }, () => new Array(q).fill(0));
    const at = (c, eta) => (c === 0 ? { S: 1, d1: 0, d2: 0 } : c === m ? { S: 0, d1: 0, d2: 0 }
      : (() => { const u = theta[c - 1] + eta; return { S: lk.F(u), d1: lk.d1(u), d2: lk.d2(u) }; })());
    for (let i = 0; i < n; i++) {
      const z = Z[i];
      let eta = 0; for (let r = 0; r < p; r++) eta += z[r] * beta[r];
      const A = at(a[i], eta), B = at(b[i], eta), D = A.S - B.S;
      if (!(D > 0)) return { ll: -Infinity };
      ll += Math.log(D);
      const ta = a[i] > 0 && a[i] < m ? a[i] - 1 : -1, tb = b[i] > 0 && b[i] < m ? b[i] - 1 : -1;
      const dB = A.d1 - B.d1, d2B = A.d2 - B.d2; // d D / d eta and d2 D / d eta2
      const D2 = D * D;
      // first derivatives: theta_a: A.d1, theta_b: -B.d1, beta_r: dB z_r
      if (ta >= 0) { U[ta] += A.d1 / D; I[ta][ta] -= A.d2 / D - (A.d1 * A.d1) / D2; }
      if (tb >= 0) { U[tb] += -B.d1 / D; I[tb][tb] -= -B.d2 / D - (B.d1 * B.d1) / D2; }
      if (ta >= 0 && tb >= 0) { const v = (A.d1 * B.d1) / D2; I[ta][tb] -= v; I[tb][ta] -= v; } // d2 D = 0
      for (let r = 0; r < p; r++) {
        if (z[r] === 0) continue;
        const jr = m - 1 + r;
        U[jr] += dB * z[r] / D;
        if (ta >= 0) { const v = A.d2 * z[r] / D - (A.d1 * dB * z[r]) / D2; I[ta][jr] -= v; I[jr][ta] -= v; }
        if (tb >= 0) { const v = -B.d2 * z[r] / D + (B.d1 * dB * z[r]) / D2; I[tb][jr] -= v; I[jr][tb] -= v; }
        for (let t = 0; t < p; t++) {
          if (z[t] === 0) continue;
          I[jr][m - 1 + t] -= d2B * z[r] * z[t] / D - (dB * dB * z[r] * z[t]) / D2;
        }
      }
    }
    return { ll, U, I };
  }

  // Observed information at beta = 0 of the discrete logistic-hazard model behind the logrank1 scores
  // (Sun 1996; Fay 1999): at the k-th positive-mass support interval the hazard is
  // expit(alpha_k + beta_g) (the last is 1), S before cut c is prod_{k<c} (1 - hazard_k), and a row
  // covering cuts a..b has probability S_a - S_b. The gradient is analytic; the information is its
  // central difference (step 1e-5), which agrees with the analytic score variance of R ictest.
  function logisticHazardInfo(P) {
    const { n, m, a, b, g, levels, Scut } = P, kb = levels.length - 1, q = m - 1 + kb;
    const expit = (x) => 1 / (1 + Math.exp(-x));
    const grad = (par) => {
      const U = new Array(q).fill(0);
      for (let gg = 0; gg <= kb; gg++) {
        const eta = gg > 0 ? par[m - 1 + gg - 1] : 0;
        const lam = [], S = [1], cumL = [0];
        for (let k = 0; k < m - 1; k++) lam.push(expit(par[k] + eta));
        lam.push(1);
        for (let k = 0; k < m; k++) { S.push(k === m - 1 ? 0 : S[k] * (1 - lam[k])); cumL.push(cumL[k] + (k < m - 1 ? lam[k] : 0)); }
        const d = new Array(m + 1).fill(0); // difference array for sum over rows of w_c [k < c]
        for (let i = 0; i < n; i++) {
          if (g[i] !== gg) continue;
          const Pi = S[a[i]] - S[b[i]];
          const wa = -S[a[i]] / Pi, wb = S[b[i]] / Pi; // d log P / d alpha_k = lam_k (wa [k<a] + wb [k<b])
          d[0] += wa + wb; d[a[i]] -= wa; d[b[i]] -= wb;
          if (gg > 0) U[m - 1 + gg - 1] += wa * cumL[a[i]] + wb * cumL[b[i]];
        }
        let acc = 0;
        for (let k = 0; k < m - 1; k++) { acc += d[k]; U[k] += lam[k] * acc; }
      }
      return U;
    };
    const par0 = [];
    for (let k = 0; k < m - 1; k++) { const l = (Scut[k] - Scut[k + 1]) / Scut[k]; par0.push(Math.log(l / (1 - l))); }
    for (let j = 0; j < kb; j++) par0.push(0);
    const h = 1e-5, I = Array.from({ length: q }, () => new Array(q).fill(0));
    for (let c = 0; c < q; c++) {
      const up = par0.slice(), dn = par0.slice(); up[c] += h; dn[c] -= h;
      const gu = grad(up), gd = grad(dn);
      for (let r = 0; r < q; r++) I[r][c] = -(gu[r] - gd[r]) / (2 * h);
    }
    for (let r = 0; r < q; r++) for (let c = 0; c < r; c++) { const v = (I[r][c] + I[c][r]) / 2; I[r][c] = I[c][r] = v; }
    return I;
  }

  // Permutation p-values for the score statistic, the scores c_i held fixed (Fay and Shaw 2010, sec. 3).
  // Two groups: T = sum of the scores in the first (reference) group; two-sided p by the 'central'
  // rule, min(1, 2 min(P(T <= t), P(T >= t))) (R ictest's p.twosided); also pLte = P(T <= t),
  // pGte = P(T >= t) and pAbs = P(|T - E T| >= |t - E T|) (R's p.twosidedAbs). More groups: the quadratic form U'V^-1 U with the
  // permutation variance V (as 'pclt'), p = P(Q >= q). Values within 1e-9 of the observed one (relative
  // to sum |c|) count as equal. 'exact.network': two groups only, the exact distribution of T over all
  // C(N, n_1) splits, by dynamic programming over the distinct scores (multiplicity c_v, x of them in
  // group 1, weight C(c_v, x)); refuses 'too-large' when the reachable (count, sum) states pass
  // maxStates. 'exact.mc': nmc random permutations (seeded xoshiro128**), p = (hits + 1) / (nmc + 1).
  function permutationP(c, g, ng, V, q, method, { nmc, seed, maxStates }) {
    const N = c.length, k = ng.length;
    const scale = c.reduce((s, v) => s + Math.abs(v), 0) || 1, eps = 1e-9 * scale;
    let t0 = 0; for (let i = 0; i < N; i++) if (g[i] === 0) t0 += c[i];
    const n1 = ng[0], E = n1 * c.reduce((s, v) => s + v, 0) / N;
    if (method === 'exact.network') {
      if (k !== 2) return { reason: 'exact-two-groups-only' };
      const vals = [], mult = [];
      const sorted = c.slice().sort((x, y) => x - y);
      for (const v of sorted) { if (vals.length && Math.abs(v - vals[vals.length - 1]) <= eps / N) mult[mult.length - 1]++; else { vals.push(v); mult.push(1); } }
      // states: per count r, a Map from rounded sum key to { sum, w }; w are counts / C(N, n1) built up
      // through log-binomials to stay in range
      const lchoose = (a, b) => lgam(a + 1) - lgam(b + 1) - lgam(a - b + 1);
      let layer = Array.from({ length: n1 + 1 }, () => new Map());
      layer[0].set(0, { sum: 0, lw: 0 });
      let states = 1;
      const keyOf = (x) => Math.round(x / (eps / 4));
      for (let v = 0; v < vals.length; v++) {
        const next = Array.from({ length: n1 + 1 }, () => new Map());
        states = 0;
        for (let r = 0; r <= n1; r++) {
          for (const st of layer[r].values()) {
            for (let x = 0; x <= mult[v] && r + x <= n1; x++) {
              const sum = st.sum + x * vals[v], lw = st.lw + lchoose(mult[v], x), key = keyOf(sum), M = next[r + x];
              const old = M.get(key);
              if (old) { const hi = Math.max(old.lw, lw); old.lw = hi + Math.log(Math.exp(old.lw - hi) + Math.exp(lw - hi)); }
              else { M.set(key, { sum, lw }); if (++states > maxStates) return { reason: 'too-large' }; }
            }
          }
        }
        layer = next;
      }
      const lt = lchoose(N, n1);
      let pLo = 0, pHi = 0, pAb = 0;
      for (const st of layer[n1].values()) {
        const pr = Math.exp(st.lw - lt);
        if (st.sum <= t0 + eps) pLo += pr;
        if (st.sum >= t0 - eps) pHi += pr;
        if (Math.abs(st.sum - E) >= Math.abs(t0 - E) - eps) pAb += pr;
      }
      const cap = (x) => Math.min(1, x);
      return { p: cap(2 * Math.min(pLo, pHi)), pLte: cap(pLo), pGte: cap(pHi), pAbs: cap(pAb), exact: { log10Splits: lt / Math.LN10, states } };
    }
    // Monte Carlo
    // xoshiro128** (Blackman and Vigna 2018); state from the seed by a golden-ratio counter and the
    // murmur3 32-bit finaliser. The seed is taken modulo 2^32 (seed -7 and 2^32 - 7 give the same stream).
    let sm = seed >>> 0;
    const splitmix = () => { sm = (sm + 0x9e3779b9) >>> 0; let z = sm; z = Math.imul(z ^ (z >>> 16), 0x85ebca6b); z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35); return (z ^ (z >>> 16)) >>> 0; };
    const st = [splitmix(), splitmix(), splitmix(), splitmix()];
    const rotl = (x, r) => (x << r) | (x >>> (32 - r));
    const next32 = () => {
      const out = Math.imul(rotl(Math.imul(st[1], 5), 7), 9) >>> 0, t = st[1] << 9;
      st[2] ^= st[0]; st[3] ^= st[1]; st[1] ^= st[2]; st[0] ^= st[3]; st[2] ^= t; st[3] = rotl(st[3], 11);
      return out;
    };
    const uniformInt = (m) => { const lim = 4294967296 - (4294967296 % m); let u; do u = next32(); while (u >= lim); return u % m; };
    const idx = Array.from({ length: N }, (_, i) => i);
    const Vi = k > 2 ? cholSolve(V, V.map((_, r) => V.map((__, t) => (r === t ? 1 : 0)))) : null;
    const total = c.reduce((s, v) => s + v, 0), cbar = total / N;
    const ends = []; { let e = 0; for (let r = 0; r < k; r++) { e += ng[r]; ends.push(e); } }
    let lo = 0, hi = 0, ab = 0, ge = 0;
    for (let b = 0; b < nmc; b++) {
      // partial Fisher-Yates: positions 0..N-ng[k-1]-1 get groups 0..k-2 in order
      const sums = new Array(k).fill(0);
      for (let pos = 0, r = 0; pos < ends[k - 2]; pos++) {
        const j = pos + uniformInt(N - pos), tmp = idx[pos]; idx[pos] = idx[j]; idx[j] = tmp;
        while (pos >= ends[r]) r++;
        sums[r] += c[idx[pos]];
      }
      let rest = total; for (let r = 0; r < k - 1; r++) rest -= sums[r];
      sums[k - 1] = rest; // the last group takes the rows left over
      if (k === 2) {
        if (sums[0] <= t0 + eps) lo++;
        if (sums[0] >= t0 - eps) hi++;
        if (Math.abs(sums[0] - E) >= Math.abs(t0 - E) - eps) ab++;
        continue;
      }
      const u = sums.slice(1, k).map((x, r) => x - ng[r + 1] * cbar);
      let Q = 0; for (let r = 0; r < k - 1; r++) for (let t = 0; t < k - 1; t++) Q += u[r] * Vi[r][t] * u[t];
      if (Q >= q - 1e-9 * Math.max(1, q)) ge++;
    }
    const pv = (h) => (h + 1) / (nmc + 1);
    if (k === 2) return { p: Math.min(1, 2 * Math.min(pv(lo), pv(hi))), pLte: pv(lo), pGte: pv(hi), pAbs: pv(ab), mc: { nmc, seed } };
    return { p: pv(ge), mc: { nmc, seed } };
  }

  function test(data, { scores = 'logrank2', method = 'score', tol = 1e-10, nmc = 9999, seed = 1, maxStates = 2e6, reference } = {}) {
    if (!['logrank1', 'logrank2', 'wmw', 'normal'].includes(scores)) bad("scores must be 'logrank1', 'logrank2', 'wmw' or 'normal'");
    if (!['score', 'pclt', 'exact.mc', 'exact.network'].includes(method)) bad("method must be 'score', 'pclt', 'exact.mc' or 'exact.network'");
    if (scores === 'normal' && method === 'score') bad("normal scores are offered with the permutation methods ('pclt', 'exact.mc', 'exact.network') only");
    if (method === 'exact.mc' && !(Number.isInteger(nmc) && nmc >= 1)) bad('nmc must be a positive whole number');
    if (method === 'exact.mc' && !Number.isInteger(seed)) bad('seed must be a whole number');
    const perm = method !== 'score';
    const P = prepare(data, tol, { reference });
    if (P.reason) return { ok: false, reason: P.reason };
    const { n, g, levels, Scut, a, b } = P, k = levels.length;
    const c = [];
    const Lam = [0]; // discrete cumulative hazard at each cut: sum of p_k / S(before k)
    for (let k = 0; k < P.m; k++) Lam.push(Lam[k] + (Scut[k] - Scut[k + 1]) / Scut[k]);
    for (let i = 0; i < n; i++) {
      const A = Scut[a[i]], B = Scut[b[i]];
      if (scores === 'logrank1') { c.push((B * Lam[b[i]] - A * Lam[a[i]]) / (A - B)); continue; }
      if (scores === 'normal') { // (d1(u_A) - d1(u_B)) / (A - B), u = -Phi^-1(S), d1 = 0 at S = 0 or 1
        const d1 = (S) => (S >= 1 || S <= 0 ? 0 : LINKS.normal.d1(LINKS.normal.inv(S)));
        c.push((d1(A) - d1(B)) / (A - B));
      } else c.push(scores === 'wmw' ? A + B - 1 : (xlogx(A) - xlogx(B)) / (A - B));
    }
    const ng = new Array(k).fill(0), Ug = new Array(k).fill(0);
    for (let i = 0; i < n; i++) { ng[g[i]]++; Ug[g[i]] += c[i]; }
    const cbar = c.reduce((s, v) => s + v, 0) / n;
    let V;
    if (perm) {
      const s2 = c.reduce((s, v) => s + (v - cbar) ** 2, 0) / (n - 1);
      if (!(s2 > 0)) return { ok: false, reason: 'no-information' };
      V = Array.from({ length: k - 1 }, (_, r) => Array.from({ length: k - 1 }, (_, t) => s2 * ((r === t ? ng[r + 1] : 0) - ng[r + 1] * ng[t + 1] / n)));
    } else {
      const link = scores === 'wmw' ? 'po' : 'ph';
      if (P.m < 2) return { ok: false, reason: 'no-information' };
      const M = scores === 'logrank1' ? { I: logisticHazardInfo(P) }
        : gcModel(P, link, Scut.slice(1, P.m).map((S) => LINKS[link].inv(S)), new Array(k - 1).fill(0));
      const q = P.m - 1, Itt = M.I.slice(0, q).map((r) => r.slice(0, q));
      const Itb = M.I.slice(0, q).map((r) => r.slice(q)), Ibb = M.I.slice(q).map((r) => r.slice(q));
      const X = q > 0 ? cholSolve(Itt, Itb) : [];
      if (q > 0 && !X) return { ok: false, reason: 'variance-singular' };
      V = Ibb.map((row, r) => row.map((v, t) => v - Itb.reduce((s, rr, j) => s + rr[r] * X[j][t], 0)));
    }
    const Uc = Ug.slice(1).map((u, r) => u - (perm ? ng[r + 1] * cbar : 0));
    const w = cholSolve(V, Uc);
    if (!w) return { ok: false, reason: 'variance-singular' };
    const stat = Uc.reduce((s, u, r) => s + u * w[r], 0);
    const out = { ok: true, scores, method, n, groups: levels.map((lv, r) => ({ group: lv, n: ng[r], U: Ug[r] - (perm ? ng[r] * cbar : 0) })),
      statistic: stat, df: k - 1, p: dist.chi2Sf(stat, k - 1), V };
    if (method === 'exact.mc' || method === 'exact.network') {
      const ex = permutationP(c, g, ng, w ? V : null, stat, method, { nmc, seed, maxStates });
      if (ex.reason) return { ok: false, reason: ex.reason };
      Object.assign(out, ex);
    }
    // Two groups: z = U_ref / sqrt(V), U_ref = -U of the other group (the U sum to zero). R ictest takes
    // the group that appears first in the rows; Tally the first sorted level (or `reference`), so z is
    // the same however the rows are ordered; `zGroup` names it.
    if (k === 2) { out.z = -Uc[0] / Math.sqrt(V[0][0]); out.zGroup = levels[0]; }
    return out;
  }

  // Kept support intervals K (indices into the pooled innermost list) -> cut indices per row.
  function withK(P, K) {
    const rank = new Map(K.map((j, r) => [j, r])), a = [], b = [];
    for (let i = 0; i < P.n; i++) {
      const rs = P.fit.A[i].filter((j) => rank.has(j)).map((j) => rank.get(j));
      if (!rs.length) return null;
      a.push(Math.min(...rs)); b.push(Math.max(...rs) + 1);
    }
    return { ...P, m: K.length, a, b };
  }
  const thetaOf = (Sc) => Sc.slice(1, Sc.length - 1).map((S) => LINKS.ph.inv(S));
  const scOf = (theta) => [1, ...theta.map((u) => LINKS.ph.F(u)), 0];
  // Baseline cumulative hazard at cuts 0..m (0, exp(theta), Infinity). The outer search keeps theta, not
  // S0 = exp(-Lambda): S0 underflows to 0 past Lambda of about 745, where a group with a small
  // exp(Z beta) still has most of its mass.
  const lamOf = (theta) => [0, ...theta.map(Math.exp), Infinity];
  // log(exp(-e La) - exp(-e Lb)) for La < Lb (Lb may be Infinity)
  const logDiff = (e, La, Lb) => -e * La + (Lb === Infinity ? 0 : Math.log(-Math.expm1(-e * (Lb - La))));

  // Newton on (theta, beta) for a fixed support; S0 kept strictly decreasing.
  function newton(PK, theta, beta) {
    const m = PK.m;
    let M = gcModel(PK, 'ph', theta, beta);
    if (!Number.isFinite(M.ll)) return { theta, beta, M, status: 'stuck' };
    for (let it = 0; it < 100; it++) {
      const step = cholSolve(M.I, M.U);
      if (!step) return { theta, beta, M, status: 'stuck' };
      let t = 1, next = null;
      for (let h = 0; h < 50; h++, t /= 2) {
        const th = theta.map((v, j) => v + t * step[j]), be = beta.map((v, j) => v + t * step[m - 1 + j]);
        if (th.some((v, j) => j > 0 && !(v > th[j - 1]))) continue;
        const N = gcModel(PK, 'ph', th, be);
        if (N.ll >= M.ll - 1e-12 * Math.abs(M.ll)) { next = { th, be, N }; break; }
      }
      if (!next) return { theta, beta, M, status: 'stuck' };
      const moved = Math.max(0, ...step.map((v) => Math.abs(v * t)));
      theta = next.th; beta = next.be; M = next.N;
      if (moved < 1e-10 && t === 1) return { theta, beta, M, status: 'converged' };
    }
    return { theta, beta, M, status: 'stuck' };
  }

  // Directional derivatives for adding an excluded innermost interval j to the baseline support K.
  // j sits between kept K[pos-1] and K[pos]; its cut value s = Sc[pos] is shared by the two new cuts.
  // Side 0 moves mass d from K[pos-1] to j (the cut before j rises to s + d); side 1 moves it from K[pos]
  // (the cut after j falls to s - d). Only rows whose first kept interval is K[pos] (a_i = pos) or whose
  // last is K[pos-1] (b_i = pos) change, by w_i = e_i s^(e_i - 1) / D_i per unit of d, e_i = exp(Z_i beta),
  // with sign set by whether the row covers j (rows cover contiguous runs lo_i..hi_i):
  //   gain0 = sum_{a_i=pos, lo_i<=j} w_i - sum_{b_i=pos, hi_i<j} w_i
  //   gain1 = sum_{b_i=pos, hi_i>=j} w_i - sum_{a_i=pos, lo_i>j} w_i.
  // This is the exact derivative of the log-likelihood at d = 0, where the interval-2 block took a forward
  // difference of a full likelihood evaluation per candidate and side (O(n) each, plus rebuilding the cuts).
  function bestAddition(P, PK, K, theta, beta) {
    const { n, fit } = P, m = K.length;
    const inK = new Uint8Array(fit.p.length); K.forEach((j) => { inK[j] = 1; });
    const Lam = lamOf(theta);
    const lo = new Int32Array(n), hi = new Int32Array(n), lw = new Float64Array(n), ex = new Float64Array(n);
    const byA = Array.from({ length: m + 1 }, () => []), byB = Array.from({ length: m + 1 }, () => []);
    for (let i = 0; i < n; i++) {
      const Ai = fit.A[i]; lo[i] = Ai[0]; hi[i] = Ai[Ai.length - 1];
      let eta = 0; for (let r = 0; r < beta.length; r++) eta += P.Z[i][r] * beta[r];
      const e = Math.exp(eta), a = PK.a[i], b = PK.b[i];
      byA[a].push(i); byB[b].push(i);
      ex[i] = e; lw[i] = eta - logDiff(e, Lam[a], Lam[b]); // log(e / D); times s^(e-1) below (s shared at one pos)
    }
    // w_i s^(e_i - 1), in logs (s = exp(-Ls)); 0 at s = 0 (pos = m)
    const wPow = (i, Ls) => (Ls < Infinity ? Math.exp(lw[i] - (ex[i] - 1) * Ls) : 0);
    let best = null, pos = 0;
    for (let j = 0; j < fit.p.length; j++) {
      if (inK[j]) { pos++; continue; }
      const Ls = Lam[pos];
      let ga = 0, gb = 0, gc = 0, gd = 0; // a_i=pos & lo<=j, b_i=pos & hi<j, b_i=pos & hi>=j, a_i=pos & lo>j
      if (pos < m) for (const i of byA[pos]) { const v = wPow(i, Ls); if (lo[i] <= j) ga += v; else gd += v; }
      if (pos > 0) for (const i of byB[pos]) { const v = wPow(i, Ls); if (hi[i] < j) gb += v; else gc += v; }
      for (const side of [0, 1]) {
        if (side === 0 && pos === 0) continue;
        if (side === 1 && pos === m) continue;
        const gain = side === 0 ? ga - gb : gc - gd;
        if (!(gain > 1e-6) || (best && gain <= best.gain)) continue;
        // move d = min(1e-7, room / 2) of S0 mass (room: S0 across the neighbouring kept interval), in logs:
        // side 0 the new cut before j has S0 = s + d, side 1 the new cut after j has S0 = s - d
        const logRoom = side === 0 ? logDiff(1, Lam[pos - 1], Ls) : logDiff(1, Ls, Lam[pos + 1]);
        const logD = Math.min(Math.log(1e-7), logRoom - Math.LN2);
        const Lnew = side === 0 ? -(Math.max(-Ls, logD) + Math.log1p(Math.exp(-Math.abs(-Ls - logD))))
          : Ls - Math.log1p(-Math.exp(logD + Ls));
        const at = side === 0 ? pos - 1 : pos; // theta index of the new cut (cut c is theta[c - 1])
        const T2 = [...theta.slice(0, at), Math.log(Lnew), ...theta.slice(at)];
        best = { gain, K2: [...K.slice(0, pos), j, ...K.slice(pos)], T2 };
      }
    }
    return best;
  }

  // Separated groups (monotone likelihood). Index the pooled innermost intervals in time; row i covers
  // lo_i..hi_i. If for some interval c every row of a set S of group levels has lo_i <= c and every other
  // row has hi_i >= c, the log-likelihood does not fall as the S coefficients go to +infinity together
  // (all others fixed): the baseline mass before c shrinks as exp(-beta), so the S rows keep the
  // probability of their first intervals, and the S survival drops to 0 at c, which no other row (all
  // ending at or after c) is hurt by. The maximum is then at infinity (Cox's monotone likelihood), or
  // the likelihood is flat in that direction. Used only to name the failure of a fit that did not
  // converge, never to refuse a converged one. For a given c a level with minHi < c must be in S, one
  // with maxLo > c must not, and one that is both rules c out; the others may go either way. The
  // conditions only change at the levels' maxLo and minHi, so those values of c are tried (O(k^2)).
  // S is the forced levels, or when none is forced in, every level not forced out. Returns null, or the
  // earlier levels (S) and the diverging terms (toward +Infinity when the reference is not in S, else
  // -Infinity). Separation through numeric columns is not detected.
  function separatedGroups(P) {
    const k = P.levels.length;
    if (k < 2 || P.levels[0] === null) return null;
    const maxLo = new Array(k).fill(-1), minHi = new Array(k).fill(Infinity);
    for (let i = 0; i < P.n; i++) {
      const A = P.fit.A[i], g = P.g[i];
      maxLo[g] = Math.max(maxLo[g], A[0]); minHi[g] = Math.min(minHi[g], A[A.length - 1]);
    }
    for (const c of [...new Set([...maxLo, ...minHi])].sort((x, y) => x - y)) {
      const forcedIn = minHi.map((v) => v < c), forcedOut = maxLo.map((v) => v > c);
      if (forcedIn.some((f, g) => f && forcedOut[g])) continue;
      const inS = forcedIn.some(Boolean) ? forcedIn : forcedOut.map((f) => !f);
      const size = inS.filter(Boolean).length;
      if (size === 0 || size === k) continue;
      const refIn = inS[0];
      const diverging = P.terms.filter((t, r) => t.kind === 'group' && inS[r + 1] !== refIn)
        .map((t) => ({ term: t.term, toward: refIn ? '-Infinity' : '+Infinity' }));
      return { earlier: P.levels.filter((_, g) => inS[g]).map(String), diverging };
    }
    return null;
  }

  // Grouped-continuous PH. The baseline support starts at the pooled NPMLE's positive-mass intervals;
  // an interval whose baseline mass falls to zero is dropped, and an excluded innermost interval is
  // added when moving a little mass onto it raises the likelihood (directional derivative > 1e-6),
  // so the support may differ from the pooled one (as the maximiser in R icenReg ic_sp).
  function ph(data, { level = 0.95, tol = 1e-10, reference } = {}) {
    if (!(level > 0 && level < 1)) bad('level must be between 0 and 1');
    const P = prepare(data, tol, { allowX: true, reference });
    if (P.reason) return { ok: false, reason: P.reason, ...(P.term !== undefined ? { term: P.term } : {}) };
    const kb = P.terms.length, all = P.fit.p.length;
    if (P.m < 2) return { ok: false, reason: 'no-information' };
    let K = P.fit.p.map((_, j) => j).filter((j) => P.fit.p[j] > 0);
    let theta = thetaOf(P.Scut), beta = new Array(kb).fill(0);
    const ll0 = P.fit.logLik;
    // A fit that fails on separated groups is a monotone likelihood (named), not a bare refusal.
    const failed = (reason) => { const sep = separatedGroups(P); return sep ? { ok: false, reason: 'monotone-likelihood', ...sep } : { ok: false, reason }; };
    let r = null, PK = null, outer = 0, done = false;
    for (; outer < 4 * all + 20 && !done; outer++) {
      PK = withK(P, K);
      r = newton(PK, theta, beta);
      theta = r.theta; beta = r.beta;
      const Lam = lamOf(theta);
      // drop intervals with no mass left for any row: the mass a row sees is S0^e - S0^e' across the
      // interval, e = exp(Z beta), so a late interval with almost no baseline mass (S0 near 0) still
      // carries real probability for a group with a small e and is kept
      const es = [...new Set(P.Z.map((z) => Math.exp(z.reduce((t, v, r) => t + v * beta[r], 0))))];
      const mass = K.map((_, k) => es.reduce((mx, e) => Math.max(mx, Math.exp(logDiff(e, Lam[k], Lam[k + 1]))), 0));
      let k0 = -1;
      for (let k = 0; k < K.length; k++) if (mass[k] < 1e-9 && (k0 < 0 || mass[k] < mass[k0])) k0 = k;
      if (k0 >= 0 && r.status !== 'converged') {
        const K2 = K.filter((_, k) => k !== k0);
        if (withK(P, K2)) { theta = theta.filter((_, t) => t !== (k0 === K.length - 1 ? k0 - 1 : k0)); K = K2; continue; }
      }
      if (r.status !== 'converged') return failed('boundary');
      // add the excluded interval with the largest directional derivative (analytic, see bestAddition)
      const best = bestAddition(P, PK, K, theta, beta);
      if (best) { K = best.K2; theta = best.T2; continue; }
      done = true;
    }
    if (!done) return failed('not-converged');
    // Fitted on centred columns: the cut parameters at x = 0 are theta - m'b (the baseline is at x = 0, as stated).
    const shift = P.centre ? P.centre.reduce((t, mu, i) => t + mu * beta[i], 0) : 0;
    if (P.centre) theta = theta.map((u) => u - shift);
    const M = r.M, m = PK.m, Sc = scOf(theta);
    const Iinv = cholSolve(M.I, M.I.map((_, i) => M.I.map((__, c) => (i === c ? 1 : 0))));
    if (!Iinv) return { ok: false, reason: 'variance-singular' };
    const z = dist.normInv(1 - (1 - level) / 2);
    const coef = P.terms.map((t, i) => {
      const j = m - 1 + i, se = Math.sqrt(Iinv[j][j]), e = beta[i];
      return { term: t.term, ...(t.kind === 'group' ? { vs: t.vs } : {}), coef: e, se, hr: Math.exp(e), z: e / se,
        p: 2 * dist.normSf(Math.abs(e / se)), lower: Math.exp(e - z * se), upper: Math.exp(e + z * se) };
    });
    const vcov = P.terms.map((_, r) => P.terms.map((__, c) => Iinv[m - 1 + r][m - 1 + c]));
    const lr = 2 * (M.ll - ll0);
    return { ok: true, model: 'grouped-continuous-ph', grid: P.grid, n: P.n, coefficients: coef, logLik: M.ll, logLik0: ll0,
      lr: { statistic: lr, df: kb, p: dist.chi2Sf(lr, kb) }, support: K.map((j) => ({ left: P.fit.iv[j].left, right: P.fit.iv[j].right })),
      baseline: K.map((_, k) => Sc[k] - Sc[k + 1]), cumHazard: theta.map(Math.exp), vcov, se: 'observed-information', outerSteps: outer,
      ...(P.centre ? { centredAt: Object.fromEntries(P.terms.map((t, i) => [t.term, P.centre[i]]).filter((_, i) => P.terms[i].kind === 'x')) } : {}) };
  }

  // Parametric accelerated failure time models for interval-censored rows (as R survreg with
  // Surv(left, right, type = 'interval2')): log T = x'b + sigma e, e standard extreme-value (weibull),
  // normal (lognormal) or logistic (loglogistic). Row contributions: exact time t: f(t) =
  // f0(z) / (sigma t); right-censored at l: S0(z_l); left-censored at r (left 0 or -Infinity): 1 - S0(z_r);
  // otherwise S0(z_l) - S0(z_r), with z = (log t - x'b) / sigma. The log-likelihood is on the time scale
  // (it includes -log t for exact times, as survreg). Newton on (b, log sigma) with step halving from
  // b = (mean log midpoint, 0, ...), log sigma = 0; SE from the inverse observed information.
  const AFT = (() => {
    const tail = (S, F) => ({ S, F });
    return {
      weibull: { // e ~ minimum extreme value
        cdf: (z) => { const e = Math.exp(z); return tail(Math.exp(-e), -Math.expm1(-e)); },
        logf: (z) => z - Math.exp(z), dlogf: (z) => 1 - Math.exp(z), d2logf: (z) => -Math.exp(z),
      },
      lognormal: {
        cdf: (z) => tail(dist.normSf(z), dist.normSf(-z)),
        logf: (z) => -0.5 * z * z - 0.5 * Math.log(2 * Math.PI), dlogf: (z) => -z, d2logf: () => -1,
      },
      loglogistic: {
        cdf: (z) => (z > 0 ? tail(Math.exp(-z) / (1 + Math.exp(-z)), 1 / (1 + Math.exp(-z))) : tail(1 / (1 + Math.exp(z)), Math.exp(z) / (1 + Math.exp(z)))),
        logf: (z) => -Math.abs(z) - 2 * Math.log1p(Math.exp(-Math.abs(z))),
        dlogf: (z) => { const F = 1 / (1 + Math.exp(-z)); return 1 - 2 * F; }, d2logf: (z) => { const F = 1 / (1 + Math.exp(-z)); return -2 * F * (1 - F); },
      },
    };
  })();

  function parametric(data, { model = 'weibull', level = 0.95, reference } = {}) {
    const D0 = AFT[model];
    if (!D0) bad("model must be 'weibull', 'lognormal' or 'loglogistic'");
    if (!(level > 0 && level < 1)) bad('level must be between 0 and 1');
    const hasG = Array.isArray(data && data.group);
    const { n, L, R } = rows(data, hasG);
    if (n === 0) return { ok: false, reason: 'no-rows' };
    if (!hasG && reference !== undefined) bad('reference must be one of the group levels');
    const levels = hasG ? orderLevels(data.group, reference) : [null];
    const gi = hasG ? data.group.map((v) => levels.indexOf(v)) : new Array(n).fill(0);
    if (hasG && levels.length < 2) return { ok: false, reason: 'one-group' };
    // row kinds: 0 exact, 1 right-censored, 2 left-censored, 3 interval, 4 no information (0 or -inf, inf]
    const kind = [], yl = [], yr = [];
    for (let i = 0; i < n; i++) {
      const lc = !(L[i] > 0), rc = R[i] === Infinity;
      if (!(R[i] > 0) || (L[i] < 0 && L[i] !== -Infinity)) return { ok: false, reason: 'nonpositive-time' };
      if (L[i] === R[i]) { kind.push(0); yl.push(Math.log(L[i])); yr.push(yl[i]); continue; }
      kind.push(lc && rc ? 4 : rc ? 1 : lc ? 2 : 3);
      yl.push(lc ? -Infinity : Math.log(L[i])); yr.push(rc ? Infinity : Math.log(R[i]));
    }
    const kb = levels.length - 1, q = kb + 2; // intercept, group indicators, log sigma
    const xOf = (i) => { const x = new Array(kb + 1).fill(0); x[0] = 1; if (gi[i] > 0) x[gi[i]] = 1; return x; };
    const evalAt = (th) => {
      const tau = th[q - 1], es = Math.exp(-tau);
      let ll = 0; const U = new Array(q).fill(0), H = Array.from({ length: q }, () => new Array(q).fill(0));
      for (let i = 0; i < n; i++) {
        if (kind[i] === 4) continue;
        const x = xOf(i); let eta = 0; for (let c = 0; c <= kb; c++) eta += x[c] * th[c];
        const zs = [], la = [], lab = [[0, 0], [0, 0]];
        if (kind[i] === 0) {
          const z = (yl[i] - eta) * es;
          ll += D0.logf(z) - tau - yl[i];
          zs.push(z); la.push(D0.dlogf(z)); lab[0][0] = D0.d2logf(z);
          U[q - 1] -= 1; // d(-tau)/dtau
        } else {
          const zl = (yl[i] - eta) * es, zr = (yr[i] - eta) * es;
          const fl = kind[i] === 2 ? 0 : Math.exp(D0.logf(zl)), fr = kind[i] === 1 ? 0 : Math.exp(D0.logf(zr));
          const gl = kind[i] === 2 ? 0 : fl * D0.dlogf(zl), gr = kind[i] === 1 ? 0 : fr * D0.dlogf(zr); // f0'
          let Dv;
          if (kind[i] === 1) Dv = D0.cdf(zl).S;
          else if (kind[i] === 2) Dv = D0.cdf(zr).F;
          else { const cl = D0.cdf(zl), cr = D0.cdf(zr); Dv = cl.S > 0.5 ? cr.F - cl.F : cl.S - cr.S; }
          if (!(Dv > 0)) return { ll: -Infinity };
          ll += Math.log(Dv);
          const a = -fl / Dv, b = fr / Dv;
          zs.push(kind[i] === 2 ? 0 : zl, kind[i] === 1 ? 0 : zr); la.push(a, b);
          lab[0][0] = -gl / Dv - a * a; lab[1][1] = gr / Dv - b * b; lab[0][1] = lab[1][0] = -a * b;
        }
        // chain rule: z = (y - x'b) e^-tau; dz/db_c = -x_c e^-tau, dz/dtau = -z;
        // d2z/db_c dtau = x_c e^-tau, d2z/dtau2 = z, d2z/db db = 0
        const dz = zs.map((z) => [...x.map((xc) => -xc * es), -z]);
        for (let A = 0; A < zs.length; A++) {
          for (let p = 0; p < q; p++) U[p] += la[A] * dz[A][p];
          for (let p = 0; p < q; p++) for (let r = 0; r < q; r++) {
            let v = 0; for (let B = 0; B < zs.length; B++) v += lab[A][B] * dz[A][p] * dz[B][r];
            let d2 = 0;
            if (p === q - 1 && r === q - 1) d2 = zs[A]; else if (p === q - 1) d2 = x[r] * es; else if (r === q - 1) d2 = x[p] * es;
            H[p][r] += v + la[A] * d2;
          }
        }
      }
      return { ll, U, H };
    };
    const mids = []; for (let i = 0; i < n; i++) if (kind[i] !== 4) mids.push(kind[i] === 1 ? yl[i] : kind[i] === 2 ? yr[i] : kind[i] === 0 ? yl[i] : (yl[i] + yr[i]) / 2);
    if (!mids.length || kind.every((k) => k === 1 || k === 4)) return { ok: false, reason: 'no-information' }; // no event seen: no MLE
    let th = new Array(q).fill(0); th[0] = mids.reduce((a, b) => a + b, 0) / mids.length;
    // log scale starts at the log SD of the mid-points (0, scale 1, when that is not a number): a start at scale 1
    // did not settle on widely spread times (R survreg fits them; verify-out-edge2/interval-edge.R)
    { const sd = Math.sqrt(mids.reduce((a, v) => a + (v - th[0]) ** 2, 0) / Math.max(1, mids.length - 1)); if (sd > 0 && Number.isFinite(Math.log(sd)) && Number.isFinite(evalAt(th.map((v, j) => (j === q - 1 ? Math.log(sd) : v))).ll)) th[q - 1] = Math.log(sd); }
    let M = evalAt(th), it = 0, conv = false;
    for (; it < 200 && Number.isFinite(M.ll); it++) {
      const I = M.H.map((r) => r.map((v) => -v));
      let step = cholSolve(I, M.U);
      if (!step) step = M.U.map((u) => u * 1e-2); // not concave here: a short gradient step
      let t = 1, next = null;
      for (let h = 0; h < 60; h++, t /= 2) {
        const tn = th.map((v, j) => v + t * step[j]), N = evalAt(tn);
        if (N.ll >= M.ll - 1e-13 * Math.abs(M.ll)) { next = { tn, N }; break; }
      }
      if (!next) break;
      const moved = Math.max(...step.map((v) => Math.abs(v * t))), dl = next.N.ll - M.ll;
      th = next.tn; M = next.N;
      if (moved < 1e-10 || (t === 1 && Math.abs(dl) < 1e-14 * Math.abs(M.ll) && moved < 1e-6)) { conv = true; break; }
    }
    if (!conv) return { ok: false, reason: 'not-converged' };
    const I = M.H.map((r) => r.map((v) => -v));
    const V = cholSolve(I, I.map((_, a) => I.map((__, c) => (a === c ? 1 : 0))));
    if (!V) return { ok: false, reason: 'variance-singular' };
    const zq = dist.normInv(1 - (1 - level) / 2);
    const names = ['(Intercept)', ...levels.slice(1).map(String)];
    const coefficients = names.map((term, c) => {
      const se = Math.sqrt(V[c][c]);
      return { term, coef: th[c], se, z: th[c] / se, p: 2 * dist.normSf(Math.abs(th[c] / se)), lower: th[c] - zq * se, upper: th[c] + zq * se,
        ...(c > 0 ? { vs: String(levels[0]), timeRatio: Math.exp(th[c]) } : {}) };
    });
    const out = { ok: true, model, n, coefficients, scale: Math.exp(th[q - 1]), logScale: { value: th[q - 1], se: Math.sqrt(V[q - 1][q - 1]) },
      logLik: M.ll, vcov: V, iterations: it, se: 'observed-information' };
    if (model === 'weibull') { out.shape = 1 / out.scale; if (kb > 0) out.coefficients.slice(1).forEach((c) => { c.hr = Math.exp(-c.coef / out.scale); }); }
    return out;
  }

  function fromChecks({ lastAlive, foundDead, group } = {}) {
    if (!Array.isArray(lastAlive) || !Array.isArray(foundDead) || lastAlive.length !== foundDead.length) bad('lastAlive and foundDead must be arrays of one length');
    const right = foundDead.map((v) => (v === null || v === undefined ? Infinity : v));
    const out = { left: lastAlive.slice(), right };
    if (group) out.group = group.slice();
    return out;
  }

  return { npmle, survAt, test, ph, parametric, fromChecks };
}
