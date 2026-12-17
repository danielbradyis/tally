// Average run length (ARL), catalogue 22.3: Shewhart, tabular CUSUM and EWMA charts for a normal mean.
// Clean-room from Brook and Evans 1972 (Markov chain approximation), Lucas and Crosier 1982 (two-sided CUSUM from the
// one-sided ARLs, headstart), Lucas and Saccucci 1990 (EWMA Markov chain), Montgomery, Introduction to Statistical
// Quality Control. R spc (GPL) is used only as stored numbers in the tests.
// All arguments are in units of the standard deviation of the plotted point (sigma/sqrt(n)); `shift` is the mean shift
// in those units (for a subgroup chart, delta sqrt(n) when delta is the shift in process sigma).
//   shewhart({ L, shift, sided }): p = P(point beyond L), ARL = 1/p, SDRL = sqrt(1 - p)/p (exact).
//   cusum({ k, h, shift, headstart, sided, states }): one-sided upper chart C_i = max(0, C_{i-1} + X_i - k), signal at
//     C > h. Markov chain with m transient states: width w = 2h/(2m - 1), state 0 = [0, w/2), state j centred at j w;
//     L = (I - R)^-1 1; a headstart s off the grid enters the chain by one exact step, L(s) = 1 + sum_j P(s -> j) L_j.
//     Two-sided (Lucas and Crosier 1982; `approximate: true`, exact only when the two sums cannot both be non-zero):
//     no headstart 1/ARL = 1/ARL+ + 1/ARL-; headstart s: ARL = (L+(s) L-(0) + L+(0) L-(s) - L+(0) L-(0))/(L+(0) + L-(0)),
//     L- being the upper chart at -shift.
//   ewma({ lambda, L, shift, start, states }): two-sided chart with the asymptotic (fixed) limits +/- c,
//     c = L sqrt(lambda/(2 - lambda)); N states of width 2c/N, N odd, so a start at 0 is a state centre; any other
//     start enters the chain by one exact step.
//   The Markov value has error near a/m^2; `value` is the Richardson extrapolation from m and about 2m states
//   (`markov` keeps both raw values). `states` (default 200 for CUSUM, 201 for EWMA) sets the smaller m.
//   ewma({ ..., sided: 'upper', reflect }): one-sided upper chart reflected at `reflect` (default 0, in point-sd units,
//     below the limit; Crowder and Hamilton 1992), w_i = max(reflect, (1 - lambda) w_{i-1} + lambda X_i), signal at
//     w > c. Chain on [reflect, c] with the barrier as state 0 (half width), as the CUSUM grid; mass below the barrier
//     goes to state 0. 'lower' is the mirror image (shift negated).
//   ewma({ ..., limits: 'exact' }): two-sided chart with the exact time-varying limits c_t = L sqrt(lambda/(2 - lambda)
//     (1 - (1 - lambda)^(2t))), start 0 (spc "vacl"). The density of w_t on survival is carried step by step on
//     Gauss-Legendre nodes of [-c_t, c_t] (Nystrom, `nodes` points, default 160) until c_t is within 1e-15 of c; the
//     remaining run length is the fixed-limit ARL function of the integral equation solved on the same nodes:
//     ARL = sum_{t<T} P(RL > t) + int f_T(y) L(y) dy.
//   runs({ ruleSet | ruleIds, shift }): Shewhart chart of standardised points with zone run rules (rules.mjs ids:
//     rule1, westernElectric, westgard (1_2s is a warning and is left out), or a list of zone-based ids; Nelson's N3 and
//     N4 depend on values, not zones, and are refused). Markov chain in the manner of Champ and Woodall 1987: the state is
//     the zone history (zones cut at 0, +/-1, +/-2, +/-3) of the last w - 1 points, each older point reduced to what the
//     rules with a longer window read from it; the rules themselves are evaluated by rules.mjs on zone representatives.
//     ARL = x(start), x = 1 + R x solved by Gauss-Seidel to a relative 1e-13. `shift` in point-sd units.
//     `history: 'in-control'` (default, Champ and Woodall's zero state): a window may reach before the first point, and
//     those points count for no rule (so 2 of the first 2 points beyond 2 sigma signal). `history: 'none'`: a rule needs a
//     full window of plotted points, as runRules on a new chart.
//     A run rule (WE4, N2, 10_x, N7, N8) never reads a point older than the first point that breaks its run, so such
//     points are reduced to what the other rules still read (part 7; this makes Nelson's zone subset N1, N2, N5 to N8
//     a chain of 1227 states). SDRL from the second moment m2 = 1 + R (2 x + m2); `percentiles` (default 0.05, 0.1,
//     0.25, 0.5, 0.75, 0.9, 0.95, 0.99): the smallest t with P(RL <= t) >= p, by carrying the state distribution
//     forward (at most `maxSteps` steps; beyond that ARL and SDRL are returned with `percentiles: null` and a warning).
//   runsSimulate({ ruleSet | ruleIds, shift, history, runs, seed, percentiles }): seeded simulation for any rule set,
//     N3 and N4 included (the chain refuses them: they read values, not zones). Returns ARL with its standard error,
//     SDRL and empirical percentiles; `approximate: true`.
// Bad input gives { error: code }. ewma with limits 'exact' and too few nodes for a small lambda gives
// { error: 'nodes_too_few', nodesNeeded }; when its coarser check grid is more than 1e-6 away, warning 'check_grid_disagrees'.
import { ruleFiresAt, RULE_SETS } from './rules.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';
export function createArl({ dist }) {
  const err = code => ({ error: code });
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const Phi = x => dist.norm_cdf(x);
  // P(a < X - shift < b) for X ~ N(shift, 1) written as Phi(b) - Phi(a), with the upper tail used when both are large
  const band = (a, b) => (a > 0 ? dist.norm_sf(a) - dist.norm_sf(b) : Phi(b) - Phi(a));

  // Solve (I - R) x = 1 by Gaussian elimination with partial pivoting; returns x.
  function arlVector(R) {
    const m = R.length, A = R.map((row, i) => { const r = row.map(v => -v); r[i] += 1; r.push(1); return r; });
    for (let c = 0; c < m; c++) {
      let piv = c;
      for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]];
      const d = A[c][c];
      for (let r = c + 1; r < m; r++) {
        const f = A[r][c] / d;
        if (f !== 0) for (let j = c; j <= m; j++) A[r][j] -= f * A[c][j];
      }
    }
    const x = new Array(m);
    for (let r = m - 1; r >= 0; r--) {
      let s = A[r][m];
      for (let j = r + 1; j < m; j++) s -= A[r][j] * x[j];
      x[r] = s / A[r][r];
    }
    return x;
  }

  // The same system for a chain whose rows are transition probabilities, with exit[i] the probability of leaving the
  // chain from state i (a signal), given from the normal tails and not as 1 - row sum. Elimination without
  // subtraction (Grassmann, Taksar and Heyman 1985; for I - R, an M-matrix, O'Cinneide 1993): each pivot is the
  // sum of the row's off-diagonal entries and its exit probability, every update adds positive numbers, so each
  // run length keeps its relative accuracy however long it is (the plain elimination loses all digits once the
  // run length passes about 1e14, and gave negative ones).
  function arlChain(R, exit) {
    const m = R.length, N = R.map(row => Float64Array.from(row)), e = Float64Array.from(exit), b = new Float64Array(m).fill(1), d = new Float64Array(m);
    for (let c = 0; c < m; c++) {
      let piv = e[c];
      for (let j = c + 1; j < m; j++) piv += N[c][j];
      d[c] = piv;
      const Nc = N[c];
      for (let r = c + 1; r < m; r++) {
        const fct = N[r][c] / piv;
        if (fct !== 0) { const Nr = N[r]; for (let j = c + 1; j < m; j++) Nr[j] += fct * Nc[j]; e[r] += fct * e[c]; b[r] += fct * b[c]; }
      }
    }
    const x = new Array(m);
    for (let r = m - 1; r >= 0; r--) {
      let t = b[r];
      for (let j = r + 1; j < m; j++) t += N[r][j] * x[j];
      x[r] = t / d[r];
    }
    return x;
  }

  function shewhart({ L = 3, shift = 0, sided = 'two' } = {}) {
    if (!fin(L) || L <= 0 || !fin(shift) || !['two', 'upper', 'lower'].includes(sided)) return err('parameter_invalid');
    const up = dist.norm_sf(L - shift), lo = Phi(-L - shift);
    const p = sided === 'two' ? up + lo : sided === 'upper' ? up : lo;
    return { method: 'exact', p, arl: 1 / p, sdrl: Math.sqrt(1 - p) / p };
  }

  function cusumUpper(k, h, shift, hs, m) {
    const w = 2 * h / (2 * m - 1), R = [], exit = [];
    for (let i = 0; i < m; i++) {
      const row = new Array(m), c = i * w;
      row[0] = Phi(w / 2 - c + k - shift);
      for (let j = 1; j < m; j++) row[j] = band((j - 0.5) * w - c + k - shift, (j + 0.5) * w - c + k - shift);
      R.push(row); exit.push(dist.norm_sf((m - 0.5) * w - c + k - shift));
    }
    const x = arlChain(R, exit);
    if (hs === 0) return x[0];
    // a headstart between grid points: one exact step from hs into the chain (L(u) = 1 + sum_j P(u -> j) L_j)
    let a = 1 + Phi(w / 2 - hs + k - shift) * x[0];
    for (let j = 1; j < m; j++) a += band((j - 0.5) * w - hs + k - shift, (j + 0.5) * w - hs + k - shift) * x[j];
    return a;
  }
  const richardson = (a1, n1, a2, n2) => (n2 * n2 * a2 - n1 * n1 * a1) / (n2 * n2 - n1 * n1);

  function cusum({ k = 0.5, h = 5, shift = 0, headstart = 0, sided = 'one', states = 200 } = {}) {
    if (!fin(k) || k < 0 || !fin(h) || h <= 0 || !fin(shift) || !fin(headstart) || headstart < 0 || headstart >= h) return err('parameter_invalid');
    if (!['one', 'two'].includes(sided) || !Number.isInteger(states) || states < 10 || states > 2000) return err('parameter_invalid');
    const m1 = states, m2 = 2 * states;
    const one = (s, hs = headstart) => {
      const a1 = cusumUpper(k, h, s, hs, m1), a2 = cusumUpper(k, h, s, hs, m2);
      return { value: richardson(a1, 2 * m1 - 1, a2, 2 * m2 - 1), markov: [a1, a2] };
    };
    const up = one(shift);
    if (sided === 'one') return { method: 'markov', states: [m1, m2], arl: up.value, markov: up.markov, approximate: false };
    const lo = one(-shift);
    if (headstart === 0) return { method: 'markov', states: [m1, m2], arl: 1 / (1 / up.value + 1 / lo.value), upper: up.value, lower: lo.value, approximate: true };
    const up0 = one(shift, 0).value, lo0 = one(-shift, 0).value;
    const arl = (up.value * lo0 + up0 * lo.value - up0 * lo0) / (up0 + lo0);
    return { method: 'markov', states: [m1, m2], arl, upper: up.value, lower: lo.value, upperZero: up0, lowerZero: lo0, approximate: true };
  }

  function ewmaChain(lambda, c, shift, start, N) {
    const w = 2 * c / N, u = j => -c + (j + 0.5) * w, R = [], exit = [];
    for (let i = 0; i < N; i++) {
      const row = new Array(N), base = (1 - lambda) * u(i);
      for (let j = 0; j < N; j++) row[j] = band((u(j) - w / 2 - base) / lambda - shift, (u(j) + w / 2 - base) / lambda - shift);
      R.push(row); exit.push(Phi((-c - base) / lambda - shift) + dist.norm_sf((c - base) / lambda - shift));
    }
    const x = arlChain(R, exit);
    // the start enters the chain by one exact step, L(s) = 1 + sum_j P(s -> j) L_j (exactly the centre state when s = 0)
    if (start === 0) return x[(N - 1) / 2];
    let s = 1;
    for (let j = 0; j < N; j++) s += band((u(j) - w / 2 - (1 - lambda) * start) / lambda - shift, (u(j) + w / 2 - (1 - lambda) * start) / lambda - shift) * x[j];
    return s;
  }

  // one-sided upper EWMA reflected at b < c: centres u_j = b + j w, w = (c - b)/(m - 0.5), state 0 = [b, b + w/2)
  function ewmaOneChain(lambda, b, c, shift, start, m) {
    const w = (c - b) / (m - 0.5), u = j => b + j * w, R = [];
    const trans = from => {
      const row = new Array(m), base = (1 - lambda) * from;
      row[0] = Phi((b + w / 2 - base) / lambda - shift);
      for (let j = 1; j < m; j++) row[j] = band((u(j) - w / 2 - base) / lambda - shift, (u(j) + w / 2 - base) / lambda - shift);
      return row;
    };
    for (let i = 0; i < m; i++) R.push(trans(u(i)));
    const x = arlChain(R, R.map((_, i) => dist.norm_sf((u(m - 1) + w / 2 - (1 - lambda) * u(i)) / lambda - shift)));
    if (start === b) return x[0];
    const row = trans(start);
    return 1 + row.reduce((s, p, j) => s + p * x[j], 0);
  }

  // Gauss-Legendre nodes and weights on [-1, 1]
  const glCache = new Map();
  function gl(n) {
    if (glCache.has(n)) return glCache.get(n);
    const x = new Array(n), wt = new Array(n);
    for (let i = 0; i < n; i++) {
      let z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 0;
      for (let it = 0; it < 100; it++) {
        let p0 = 1, p1 = z;
        for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * z * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
        dp = n * (z * p1 - p0) / (z * z - 1);
        const dz = p1 / dp; z -= dz;
        if (Math.abs(dz) < 1e-16) break;
      }
      x[i] = z; wt[i] = 2 / ((1 - z * z) * dp * dp);
    }
    const r = { x, w: wt }; glCache.set(n, r); return r;
  }
  const phi = v => Math.exp(-0.5 * v * v) / Math.sqrt(2 * Math.PI);

  function ewmaExact(lambda, L, shift, n) {
    const q = lambda / (2 - lambda), cInf = L * Math.sqrt(q), g = gl(n), a = 1 - lambda;
    const ct = t => L * Math.sqrt(q * (1 - a ** (2 * t)));
    // fixed-limit ARL function on the nodes of [-cInf, cInf]: (I - K) l = 1, K_ij = w_j phi((z_j - a z_i)/lambda - shift)/lambda
    const z = g.x.map(v => cInf * v), wz = g.w.map(v => cInf * v);
    const l = arlVector(z.map(zi => z.map((zj, j) => wz[j] * phi((zj - a * zi) / lambda - shift) / lambda)));
    // carry the survival density: f_1(y) = phi(y/lambda - shift)/lambda on [-c_1, c_1]
    let T = 1;
    while (cInf - ct(T) > 1e-15 * cInf && T < 100000) T++;
    let c = ct(1), y = g.x.map(v => c * v), wy = g.w.map(v => c * v), f = y.map(v => phi(v / lambda - shift) / lambda);
    let arl = 1; // P(RL > 0)
    for (let t = 1; t < T; t++) {
      arl += f.reduce((s, v, j) => s + wy[j] * v, 0); // P(RL > t)
      const c2 = ct(t + 1), y2 = g.x.map(v => c2 * v), w2 = g.w.map(v => c2 * v);
      const f2 = y2.map(v2 => f.reduce((s, v, j) => s + wy[j] * v * phi((v2 - a * y[j]) / lambda - shift), 0) / lambda);
      y = y2; wy = w2; f = f2;
    }
    // remaining: int f_T(y) L(y) dy with L(y) = 1 + sum_j wz_j phi((z_j - a y)/lambda - shift)/lambda l_j (Nystrom)
    const Ly = y.map(v => 1 + z.reduce((s, zj, j) => s + wz[j] * phi((zj - a * v) / lambda - shift) / lambda * l[j], 0));
    arl += f.reduce((s, v, j) => s + wy[j] * v * Ly[j], 0);
    return { arl, steps: T };
  }

  function ewma({ lambda = 0.2, L = 3, shift = 0, start = 0, states = 201, sided = 'two', reflect = 0, limits = 'fixed', nodes = 160 } = {}) {
    if (!fin(lambda) || lambda <= 0 || lambda > 1 || !fin(L) || L <= 0 || !fin(shift) || !fin(start)) return err('parameter_invalid');
    if (!['two', 'upper', 'lower'].includes(sided) || !['fixed', 'exact'].includes(limits)) return err('parameter_invalid');
    if (limits === 'exact') {
      if (sided !== 'two' || start !== 0 || !Number.isInteger(nodes) || nodes < 20 || nodes > 1000) return err('parameter_invalid');
      // The kernel is a normal density of SD lambda on an interval of half-width c: the nodes must not be further
      // apart than about 0.8 SD at the centre (pi c / (lambda n) for Gauss-Legendre) or the quadrature, and the
      // run length with it, is wrong without a sign (lambda 1e-3 at 160 nodes gave 42,488 against a check of
      // 85,665). Refused with the node count that is enough; the answer is from 1.5 x nodes, so that is the grid judged.
      const cInf = L * Math.sqrt(lambda / (2 - lambda)), n2 = Math.round(nodes * 1.5), needed = Math.ceil(Math.PI * cInf / (0.8 * lambda) / 1.5);
      if (Math.PI * cInf / (lambda * n2) > 0.8) return { error: 'nodes_too_few', nodesNeeded: needed, nodesMax: 1000 };
      const r1 = ewmaExact(lambda, L, shift, nodes), r2 = ewmaExact(lambda, L, shift, n2);
      if (!fin(r2.arl) || !(r2.arl > 0)) return err('not_computable');
      // the coarser grid is the check: when it is off by more than 1e-6 the answer is not confirmed
      const agree = fin(r1.arl) && Math.abs(r1.arl / r2.arl - 1) <= 1e-6;
      return { method: 'nystrom', limits: 'exact', nodes: [nodes, n2], limit: cInf, arl: r2.arl, check: r1.arl, steps: r2.steps, approximate: !agree, ...(agree ? {} : { warning: 'check_grid_disagrees' }) };
    }
    if (sided !== 'two') {
      const c = L * Math.sqrt(lambda / (2 - lambda)), sh = sided === 'upper' ? shift : -shift, st = sided === 'upper' ? start : -start;
      if (!fin(reflect) || reflect >= c || st < reflect || st >= c || !Number.isInteger(states) || states < 10 || states > 2000) return err('parameter_invalid');
      const m1 = states, m2 = 2 * states;
      const a1 = ewmaOneChain(lambda, reflect, c, sh, st, m1), a2 = ewmaOneChain(lambda, reflect, c, sh, st, m2);
      return { method: 'markov', sided, reflect, states: [m1, m2], limit: c, arl: richardson(a1, 2 * m1 - 1, a2, 2 * m2 - 1), markov: [a1, a2], approximate: false };
    }
    if (!Number.isInteger(states) || states < 11 || states > 2001 || states % 2 === 0) return err('parameter_invalid');
    const c = L * Math.sqrt(lambda / (2 - lambda));
    if (Math.abs(start) >= c) return err('parameter_invalid');
    const n1 = states, n2 = 2 * states + 1;
    const a1 = ewmaChain(lambda, c, shift, start, n1), a2 = ewmaChain(lambda, c, shift, start, n2);
    return { method: 'markov', states: [n1, n2], limit: c, arl: richardson(a1, n1, a2, n2), markov: [a1, a2], approximate: false };
  }
  // Runs rules: zone of a standardised point, cut at 0, +/-1, +/-2, +/-3; representative values for rules.mjs
  const CUTS = [-Infinity, -3, -2, -1, 0, 1, 2, 3, Infinity], REP = [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5, NaN]; // 8: a point before the start
  const ks = (k) => (z => (z > k ? '+' : z < -k ? '-' : '0')); // beyond k, by side
  const PROJ = { // window and what the rule reads from an earlier point
    WE1: [1, null], N1: [1, null], '1_3s': [1, null],
    WE2: [3, ks(2)], N5: [3, ks(2)], '2_2s': [2, ks(2)], R_4s: [2, ks(2)],
    WE3: [5, ks(1)], N6: [5, ks(1)], '4_1s': [4, ks(1)],
    WE4: [8, ks(0)], N2: [9, ks(0)], '10_x': [10, ks(0)],
    N7: [15, z => (Math.abs(z) < 1 ? 'in' : 'out')], N8: [8, z => (Math.abs(z) > 1 ? 'out' : 'in')],
  };
  // Run rules that read a point only while the run from the newest point back is unbroken: a point older than the
  // first point that breaks the run (relative to the newest point) is never read again by that rule.
  const sideOf = v => (v > 0 ? 1 : v < 0 ? -1 : 0);
  const oneSideBreak = (zj, zl) => !(sideOf(zl) !== 0 && sideOf(zj) === sideOf(zl));
  const BREAKS = { WE4: oneSideBreak, N2: oneSideBreak, '10_x': oneSideBreak, N7: zj => !(Math.abs(zj) < 1), N8: zj => !(Math.abs(zj) > 1) };
  const chains = new Map();
  function runsChain(ids, history) {
    const key = ids.join(',') + '/' + history;
    if (chains.has(key)) return chains.get(key);
    const W = Math.max(...ids.map(id => PROJ[id][0]));
    // the class of a zone for a set of readers: the first zone with the same reading by every reader (8 if none)
    const classes = new Map();
    const classOf = (readers, zn) => {
      if (readers.length === 0) return 8;
      const k = readers.join(',');
      if (!classes.has(k)) {
        const seen = new Map(), row = [];
        for (let z = 0; z < 9; z++) {
          const sig = readers.map(id => PROJ[id][1](REP[z])).join('|');
          if (!seen.has(sig)) seen.set(sig, z);
          row.push(seen.get(sig));
        }
        classes.set(k, row);
      }
      return classes.get(k)[zn];
    };
    // canonical history (oldest first): each point reduced to what the rules that can still read it see
    const canon = h => {
      const n = h.length, zl = REP[h[n - 1]], broken = new Set(), out = new Array(n);
      for (let i = n - 1; i >= 0; i--) {
        const d = n - i, readers = ids.filter(id => PROJ[id][0] > d && !broken.has(id));
        out[i] = classOf(readers, h[i]);
        for (const id of ids) if (BREAKS[id] && BREAKS[id](REP[h[i]], zl)) broken.add(id);
      }
      return out;
    };
    const h0 = history === 'none' || W === 1 ? [] : canon(new Array(W - 1).fill(8));
    const index = new Map([[h0.join(','), 0]]), hist = [h0], next = [];
    for (let s = 0; s < hist.length; s++) {
      const h = hist[s], row = new Array(8);
      for (let zn = 0; zn < 8; zn++) {
        const zs = [...h.map(v => REP[v]), REP[zn]];
        if (ids.some(id => ruleFiresAt(id, zs, zs.length - 1))) { row[zn] = -1; continue; }
        const nh = W === 1 ? [] : canon([...h, zn].slice(-(W - 1)));
        const k = nh.join(',');
        if (!index.has(k)) {
          if (hist.length >= 400000) return null;
          index.set(k, hist.length); hist.push(nh);
        }
        row[zn] = index.get(k);
      }
      next.push(row);
    }
    chains.set(key, next);
    return next;
  }
  // x = c + R x by Gauss-Seidel (states in reverse order of discovery) to a relative 1e-13
  function gaussSeidel(next, pz, c) {
    const n = next.length, x = Float64Array.from(c);
    let it = 0, prevDelta = Infinity;
    while (it < 2000000) {
      it++;
      let delta = 0;
      for (let s = n - 1; s >= 0; s--) {
        const row = next[s];
        let v = c[s];
        for (let zn = 0; zn < 8; zn++) if (row[zn] >= 0) v += pz[zn] * x[row[zn]];
        delta = Math.max(delta, Math.abs(v - x[s]) / v);
        x[s] = v;
      }
      const rho = delta / prevDelta; prevDelta = delta;
      if (delta === 0 || (it > 2 && rho < 1 && delta * rho / (1 - rho) < 1e-13)) return { x, it };
    }
    return null;
  }
  const DEFAULT_P = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99];
  function runs({ ruleSet = 'westernElectric', ruleIds = null, shift = 0, history = 'in-control', percentiles = DEFAULT_P, maxSteps = 1e6 } = {}) {
    if (!fin(shift) || !['in-control', 'none'].includes(history)) return err('parameter_invalid');
    if (!Array.isArray(percentiles) || !percentiles.every(p => fin(p) && p > 0 && p < 1)) return err('parameter_invalid');
    if (!(Number.isInteger(maxSteps) && maxSteps > 0)) return err('parameter_invalid');
    let ids = ruleIds ?? RULE_SETS[ruleSet];
    if (!Array.isArray(ids) || ids.length === 0) return err('rule_set_unknown');
    ids = [...new Set(ids.filter(id => id !== '1_2s'))];
    if (ids.some(id => id === 'N3' || id === 'N4')) return err('rule_not_zone_based');
    if (ids.some(id => !PROJ[id])) return err('rule_set_unknown');
    if (ids.length === 0) return err('rule_set_unknown');
    const next = runsChain(ids, history);
    if (!next) return err('state_space_too_large');
    const pz = CUTS.slice(0, 8).map((lo, i) => band(lo - shift, CUTS[i + 1] - shift));
    const n = next.length;
    const a = gaussSeidel(next, pz, new Float64Array(n).fill(1));
    if (!a) return err('not_converged');
    // second moment: m2 = 1 + R (2 x + m2), from RL = 1 + RL' (RL' = 0 on a signal)
    const c2 = new Float64Array(n);
    for (let s = 0; s < n; s++) {
      let v = 1;
      for (let zn = 0; zn < 8; zn++) if (next[s][zn] >= 0) v += 2 * pz[zn] * a.x[next[s][zn]];
      c2[s] = v;
    }
    const b = gaussSeidel(next, pz, c2);
    if (!b) return err('not_converged');
    const arl = a.x[0], sdrl = Math.sqrt(Math.max(0, b.x[0] - arl * arl));
    // percentiles: the smallest t with P(RL <= t) >= p, by carrying the state distribution forward
    const ps = [...percentiles].sort((u, v) => u - v), out = {};
    if (ps.length) {
      let q = new Float64Array(n), q2 = new Float64Array(n), surv = 1, t = 0, k = 0;
      q[0] = 1;
      while (k < ps.length) {
        if (t >= maxSteps) return { method: 'markov', ruleIds: ids, history, states: n, iterations: a.it, arl, sdrl, percentiles: null, warning: 'percentile_steps_exceeded', approximate: false };
        q2.fill(0); surv = 0; t++;
        for (let s = 0; s < n; s++) {
          const m = q[s];
          if (m === 0) continue;
          const row = next[s];
          for (let zn = 0; zn < 8; zn++) if (row[zn] >= 0) q2[row[zn]] += m * pz[zn];
        }
        for (let s = 0; s < n; s++) surv += q2[s];
        [q, q2] = [q2, q];
        while (k < ps.length && 1 - surv >= ps[k] - 1e-12) out[ps[k++]] = t;
      }
    }
    return { method: 'markov', ruleIds: ids, history, states: n, iterations: a.it, arl, sdrl, percentiles: out, approximate: false };
  }
  // Seeded simulation of the run length for any rule set, N3 and N4 included (the cross-check, and the method for
  // sets the chain refuses). Points z = Phi^-1(u) + shift, u from the resampling generator (xoshiro128**, seed,
  // stream 0; u = 0 is drawn again); rules evaluated by rules.mjs. history as in runs(): 'in-control' puts w - 1
  // points before the start that count for no rule, 'none' needs a full window of plotted points.
  const WINDOW = { ...Object.fromEntries(Object.entries(PROJ).map(([k, v]) => [k, v[0]])), N3: 6, N4: 14 };
  function runsSimulate({ ruleSet = 'westernElectric', ruleIds = null, shift = 0, history = 'in-control', runs: nRuns = 10000, seed = 1, percentiles = DEFAULT_P, maxLength = 1e7 } = {}) {
    if (!fin(shift) || !['in-control', 'none'].includes(history)) return err('parameter_invalid');
    if (!(Number.isInteger(maxLength) && maxLength > 0)) return err('parameter_invalid');
    if (!(Number.isInteger(nRuns) && nRuns >= 2 && nRuns <= 1e8) || !(Number.isInteger(seed) && seed >= 0 && seed < 4294967296)) return err('parameter_invalid');
    if (!Array.isArray(percentiles) || !percentiles.every(p => fin(p) && p > 0 && p < 1)) return err('parameter_invalid');
    let ids = ruleIds ?? RULE_SETS[ruleSet];
    if (!Array.isArray(ids)) return err('rule_set_unknown');
    ids = [...new Set(ids.filter(id => id !== '1_2s'))];
    if (ids.length === 0 || ids.some(id => !WINDOW[id])) return err('rule_set_unknown');
    const W = Math.max(...ids.map(id => WINDOW[id])), pre = history === 'none' ? 0 : W - 1;
    const rng = createRng(seed), lens = new Float64Array(nRuns), buf = new Float64Array(pre + 4 * W + 8);
    for (let r = 0; r < nRuns; r++) {
      let n = pre, t = 0;
      buf.fill(NaN, 0, pre);
      for (;;) {
        let u = rng.uniform();
        while (u === 0) u = rng.uniform();
        if (n === buf.length) { buf.copyWithin(0, n - (W - 1), n); n = W - 1; }
        buf[n] = dist.norm_quantile(u) + shift;
        t++;
        let fire = false;
        for (const id of ids) if (ruleFiresAt(id, buf, n)) { fire = true; break; }
        n++;
        if (fire) break;
        if (t >= maxLength) return err('run_too_long');
      }
      lens[r] = t;
    }
    let m = 0;
    for (const v of lens) m += v;
    m /= nRuns;
    let ss = 0;
    for (const v of lens) ss += (v - m) * (v - m);
    const sd = Math.sqrt(ss / (nRuns - 1)), sorted = Float64Array.from(lens).sort(), out = {};
    for (const p of percentiles) out[p] = sorted[Math.max(0, Math.ceil(p * nRuns - 1e-9) - 1)]; // smallest t with ECDF >= p
    return { method: 'simulation', ruleIds: ids, history, runs: nRuns, seed, generator: GENERATOR, arl: m, se: sd / Math.sqrt(nRuns), sdrl: sd, percentiles: out, approximate: true };
  }
  return { shewhart, cusum, ewma, runs, runsSimulate };
}
