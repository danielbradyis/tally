// Tally engine, results: two rarely used two-sample tests SPSS offers (catalogue row 2.12): the Moses test of extreme
// reactions and the Wald-Wolfowitz runs test.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Moses (1952) Psychometrika 17:239-247 and
// Siegel and Castellan (1988) Nonparametric Statistics, section 6.10 (Moses); Wald and Wolfowitz (1940) Ann Math
// Statist 11:147-162 and Siegel and Castellan section 6.6 (runs).
// Moses: the control group (option control, default the first group) of m values and the other group of n. All values
//   are put in order together (positions 1..N; tied values in input order). Span = largest control position - smallest
//   control position + 1. Trimmed span: the h smallest and h largest control ranks left out first; h = option trim, by default
//   max(1, floor(0.05 m)) (SPSS's default). Exact one-sided P (a small span means the other group's values lie at both
//   ends): P(S_h <= s) = sum_{i=0}^{s - m + 2h} C(i + m - 2h - 2, i) C(n + 2h + 1 - i, n - i) / C(m + n, m).
//   With ties between the groups the P values are approximate (warning ties_between_groups).
// Wald-Wolfowitz: all values sorted, runs R = number of blocks of one group. Exact P(R <= r) (few runs mean the groups
//   differ in some way), R = 2k: 2 C(m-1,k-1) C(n-1,k-1) / C(N,m); R = 2k+1: [C(m-1,k-1) C(n-1,k) + C(m-1,k) C(n-1,k-1)]
//   / C(N,m). Normal approximation beside it: mean 2mn/N + 1, variance 2mn(2mn - N) / (N^2 (N - 1)), z with continuity
//   correction +0.5. Ties between groups: as SPSS, the fewest and the most runs any order of the tied values could give,
//   each with its P; the headline P is the larger (conservative).
// Reference: test/refs-sb1.json (enumeration of every arrangement in Python; statsmodels runstest_2samp for z).
//   createMoses({ dist }).moses(groups, { control, trim }); .waldWolfowitz(groups)    groups: [{ name, values }, { name, values }]
// Refusals { ok: false, analysis, reason }: two_groups_needed, (list reasons of sbkit numbers() with group), bad_control,
// bad_trim, trim_leaves_fewer_than_2_controls.
import { refuse, numbers, isList, plain, lchoose, maxOf } from './sbkit.mjs';

function twoGroups(id, input) {
  const g = plain(input) && isList(input.groups) ? input.groups : input;
  if (!isList(g) || g.length !== 2) return { bad: refuse(id, 'two_groups_needed') };
  const out = [];
  for (const [k, x] of g.entries()) {
    const v = numbers(plain(x) ? x.values : x);
    if (v.reason) return { bad: refuse(id, v.reason, { group: k }) };
    out.push({ name: plain(x) && x.name !== undefined ? x.name : String(k + 1), values: v.values });
  }
  return { groups: out };
}
const logSumExp = a => { const m = maxOf(a); return m === -Infinity ? -Infinity : m + Math.log(a.reduce((s, v) => s + Math.exp(v - m), 0)); };

// exact P(S_h <= s): m controls, n others, h trimmed at each end
export function mosesP(s, m, n, h) {
  const g = s - (m - 2 * h);
  if (g < 0) return 0;
  const terms = [];
  for (let i = 0; i <= g; i++) terms.push(lchoose(i + m - 2 * h - 2, i) + lchoose(n + 2 * h + 1 - i, n - i));
  return Math.min(1, Math.exp(logSumExp(terms) - lchoose(m + n, m)));
}
// exact P(R <= r) of the runs count
export function runsP(r, m, n) {
  const N = m + n, terms = [];
  for (let R = 2; R <= r; R++) {
    const k = Math.floor(R / 2);
    if (R % 2 === 0) terms.push(Math.log(2) + lchoose(m - 1, k - 1) + lchoose(n - 1, k - 1));
    else terms.push(logSumExp([lchoose(m - 1, k - 1) + lchoose(n - 1, k), lchoose(m - 1, k) + lchoose(n - 1, k - 1)]));
  }
  return terms.length ? Math.min(1, Math.exp(logSumExp(terms) - lchoose(N, m))) : 0;
}
// fewest and most runs over every order of tied values: blocks of [count of group 0, count of group 1]
export function runsRange(blocks) {
  // inner(s, e, cs, co): fewest / most runs inside a block that starts with label s and ends with e (cs of s, co of other)
  const opts = ([a, b]) => {
    if (!a || !b) return [{ s: a ? 0 : 1, e: a ? 0 : 1, lo: 1, hi: 1 }];
    const o = [];
    for (const s of [0, 1]) {
      const cs = s ? b : a, co = s ? a : b;
      o.push({ s, e: 1 - s, lo: 2, hi: 2 * Math.min(cs, co) });
      if (cs >= 2) o.push({ s, e: s, lo: 3, hi: 2 * Math.min(cs - 1, co) + 1 });
    }
    return o;
  };
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], first = true;
  for (const blk of blocks) {
    const nlo = [Infinity, Infinity], nhi = [-Infinity, -Infinity];
    for (const op of opts(blk)) {
      if (first) { nlo[op.e] = Math.min(nlo[op.e], op.lo); nhi[op.e] = Math.max(nhi[op.e], op.hi); continue; }
      for (const last of [0, 1]) {
        if (lo[last] === Infinity) continue;
        const join = last === op.s ? 1 : 0;
        nlo[op.e] = Math.min(nlo[op.e], lo[last] + op.lo - join);
        nhi[op.e] = Math.max(nhi[op.e], hi[last] + op.hi - join);
      }
    }
    lo = nlo; hi = nhi; first = false;
  }
  return { min: Math.min(...lo), max: Math.max(...hi) };
}

export function createMoses({ dist }) {
  function moses(input, options = {}) {
    const ID = 'moses', o = plain(options) ? options : {};
    const G = twoGroups(ID, input);
    if (G.bad) return G.bad;
    const c = o.control === undefined ? 0 : o.control;
    if (c !== 0 && c !== 1) return refuse(ID, 'bad_control');
    const C = G.groups[c].values, E = G.groups[1 - c].values, m = C.length, n = E.length;
    const hDefault = Math.max(1, Math.floor(0.05 * m));
    const h = o.trim === undefined ? hDefault : o.trim;
    if (!Number.isInteger(h) || h < 0) return refuse(ID, 'bad_trim');
    if (m - 2 * h < 2) return refuse(ID, 'trim_leaves_fewer_than_2_controls', { trim: h });
    if (n < 1) return refuse(ID, 'too_few_values', { group: 1 - c });
    // positions 1..N in sorted order; ties broken by input order (ties inside the control group leave its set of positions
    // unchanged; ties between the groups make the span depend on the order, warning ties_between_groups)
    const all = [...C, ...E], order = all.map((_, i) => i).sort((i, j) => all[i] - all[j] || i - j), pos = new Array(all.length);
    order.forEach((k, p) => { pos[k] = p + 1; });
    const cr = pos.slice(0, m).sort((a, b) => a - b);
    const inE = new Set(E), ties = C.some(v => inE.has(v));
    const span = cr[m - 1] - cr[0] + 1, spanT = cr[m - 1 - h] - cr[h] + 1;
    return { ok: true, analysis: ID, control: G.groups[c].name, other: G.groups[1 - c].name, m, n,
      untrimmed: { span, p: mosesP(span, m, n, 0) }, trimmed: { trim: h, span: spanT, p: mosesP(spanT, m, n, h) },
      sided: 'one', warnings: ties ? ['ties_between_groups'] : [] };
  }
  function waldWolfowitz(input) {
    const ID = 'wald_wolfowitz';
    const G = twoGroups(ID, input);
    if (G.bad) return G.bad;
    const [A, B] = G.groups.map(g => g.values), m = A.length, n = B.length, N = m + n;
    if (m < 1 || n < 1) return refuse(ID, 'too_few_values');
    const vals = [...new Set([...A, ...B])].sort((x, y) => x - y);
    const cnt = new Map(vals.map(v => [v, [0, 0]]));
    for (const v of A) cnt.get(v)[0]++;
    for (const v of B) cnt.get(v)[1]++;
    const { min, max } = runsRange(vals.map(v => cnt.get(v)));
    const mu = 2 * m * n / N + 1, v2 = 2 * m * n * (2 * m * n - N) / (N * N * (N - 1));
    const one = r => ({ runs: r, p: runsP(r, m, n), z: v2 > 0 ? (r - mu + 0.5) / Math.sqrt(v2) : null,
      pNormal: v2 > 0 ? 1 - dist.normSf((r - mu + 0.5) / Math.sqrt(v2)) : null });
    const lo = one(min), hi = min === max ? lo : one(max);
    return { ok: true, analysis: ID, groups: G.groups.map(g => g.name), m, n, expectedRuns: mu, varianceRuns: v2,
      fewest: lo, most: hi, p: hi.p, sided: 'one', ties: min !== max, method: 'exact' };
  }
  return { moses, waldWolfowitz };
}
