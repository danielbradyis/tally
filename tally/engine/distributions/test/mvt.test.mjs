// Tests for module/tally_mvt.mjs (studentized range, Dunnett, multivariate normal and t).
// MIT, Copyright (c) 2026 Daniel Brady. Run: node test/mvt.test.mjs [--quiet]
// References: mvt_reference.json (mpmath, 34 digits), the stored cases G1.dunnett.k3 to k10,
// G1.dunnett.1 and G1.tukey.1 (tally/docs/research), mvt_r_reference.tsv (R: third reference).
import { readFileSync } from 'node:fs';
import { load as loadDist } from '../module/tally_dist.mjs';
import { create, GK } from '../module/tally_mvt.mjs';
import { cpuNow, scaledCpu } from '../../ranks/test/timing.mjs'; // CPU time of this process: a busy machine must not fail a correct run

const quiet = process.argv.includes('--quiet');
const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const dist = await loadDist();
const m = create(dist);
let pass = 0, fail = 0;
const worst = {};
function check(group, label, ok, detail = '') {
  if (ok) pass++; else { fail++; console.log('FAIL', group, label, detail); }
}
// Relative difference, recorded per group; tol is the limit.
function close(group, label, got, want, tol) {
  const rel = Math.abs(got - want) / Math.max(Math.abs(want), 1e-300);
  worst[group] = Math.max(worst[group] || 0, Number.isNaN(rel) ? Infinity : rel);
  check(group, label, rel <= tol, `got ${got} want ${want} rel ${rel.toExponential(2)}`);
  return rel;
}
const num = (v) => (v === 'Infinity' || v === 'Inf' ? Infinity : Number(v));

// 1. The quadrature constants: the 15 point rule is exact to degree 22, the 7 point rule to 13.
for (let d = 0; d <= 22; d += 2) {
  let k = d === 0 ? GK.wk[7] : 0, g = d === 0 ? GK.wg[3] : 0;
  for (let i = 0; i < 7; i++) { k += 2 * GK.wk[i] * GK.x[i] ** d; if (i & 1) g += 2 * GK.wg[(i - 1) >> 1] * GK.x[i] ** d; }
  check('constants', 'K15 degree ' + d, Math.abs(k - 2 / (d + 1)) < 4e-16);
  if (d <= 12) check('constants', 'G7 degree ' + d, Math.abs(g - 2 / (d + 1)) < 4e-16);
}

// 2 and 3. mpmath at 34 digits: both tails of every case.
const ref = json('./mvt_reference.json');
const call = (c, fn) => (c.kind === 'range' ? m['tukey_' + fn](c.q, c.k, num(c.df), c.nranges)
  : m['dunnett_' + fn](c.c, c.lambdas, num(c.df), c.sides));
const TOL = 2e-12;
for (const c of ref.cases) {
  const label = JSON.stringify(c.kind === 'range' ? [c.q, c.k, c.df, c.nranges] : [c.c, c.lambdas.length, c.df, c.sides]);
  close('mpmath ' + c.kind, 'cdf ' + label, call(c, 'cdf'), Number(c.cdf), TOL);
  close('mpmath ' + c.kind, 'sf ' + label, call(c, 'sf'), Number(c.sf), TOL);
  const x = c.kind === 'range' ? c.q : c.c;
  const args = c.kind === 'range' ? [c.k, num(c.df), c.nranges] : [c.lambdas, num(c.df), c.sides];
  const fam = c.kind === 'range' ? 'tukey_' : 'dunnett_';
  close('round trip', 'quantile ' + label, m[fam + 'quantile'](Number(c.cdf), ...args), x, 1e-9 / Math.min(1, Number(c.cdf) / 1e-3, Number(c.sf) / 1e-9));
  close('round trip', 'isf ' + label, m[fam + 'isf'](Number(c.sf), ...args), x, 1e-9);
}

// 4. Stored Dunnett cases (two independent quadratures: NumPy 600 x 600, and R integrate).
const root = '../../../docs/research/';
const refs2 = json(root + '2026-11-16 R reference values/refs-2.json').cases.filter((c) => /^G1\.dunnett\.k\d+$/.test(c.id));
check('stored Dunnett', 'eight cases found', refs2.length === 8);
for (const c of refs2) {
  const { n0, n, df } = c.args[0], lam = m.dunnett_lambdas(n0, n);
  close('stored Dunnett', c.id + ' crit', m.dunnett_quantile(0.95, lam, df, 2), c.expect.crit, 1e-10);
  close('stored Dunnett', c.id + ' p', m.dunnett_sf(2.5, lam, df, 2), c.expect['p.at2.5'], 1e-10);
  const rStats = c.checks.find((k) => k.source.includes('stats')).values;
  close('stored Dunnett (R integrate)', c.id + ' crit', m.dunnett_quantile(0.95, lam, df, 2), rStats.crit, 1e-10);
  close('stored Dunnett (R integrate)', c.id + ' p', m.dunnett_sf(2.5, lam, df, 2), rStats['p.at2.5'], 1e-10);
}
const refs1 = json(root + '2026-11-followup/reference-values.json').cases;
{
  const c = refs1.find((k) => k.id === 'G1.dunnett.1'), lam = m.dunnett_lambdas(7, [8, 6]), e = c.expect;
  close('stored Dunnett', 'G1.dunnett.1 crit', m.dunnett_quantile(0.95, lam, 18, 2), e.crit, 1e-10);
  const p = m.dunnett_adjust([e['B.stat'], e['C.stat']], lam, 18);
  close('stored Dunnett', 'G1.dunnett.1 B.p', p[0], e['B.p'], 1e-9);
  close('stored Dunnett', 'G1.dunnett.1 C.p', p[1], e['C.p'], 1e-9);
}
// The fly example (SETTLED.md, section 2): 5 doses against a control, every correlation 0.5, df 41.
{
  const lam = new Array(5).fill(Math.SQRT1_2), crit = m.dunnett_quantile(0.95, lam, 41, 2);
  check('fly example', 'critical value 2.616533', crit.toFixed(6) === '2.616533', String(crit));
  for (const [c, cover] of [[2.615, 0.9498202955903472], [2.616, 0.9499376160665403], [2.6165, 0.949996185232875], [2.617, 0.9500546937526401]]) {
    close('fly example', 'coverage at ' + c, m.dunnett_cdf(c, lam, 41, 2), cover, 1e-11);
  }
  const R = lam.map((a, i) => lam.map((b, j) => (i === j ? 1 : 0.5)));
  const q = m.maxt_quantile(0.95, R, 41, 2);
  check('fly example', 'maxt_quantile uses quadrature', q.method === 'quadrature' && Math.abs(q.value - crit) < 1e-12);
}

// 5. Stored Tukey-Kramer case (SciPy): p values and intervals from the raw data.
{
  const c = refs1.find((k) => k.id === 'G1.tukey.1'), groups = c.args[0], names = ['A', 'B', 'C'];
  const mean = groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
  const df = groups.reduce((a, g) => a + g.length, 0) - groups.length;
  const mse = groups.reduce((a, g, i) => a + g.reduce((s, v) => s + (v - mean[i]) ** 2, 0), 0) / df;
  const crit = m.tukey_quantile(0.95, 3, df);
  for (const [i, j] of [[1, 0], [2, 0], [2, 1]]) {
    const key = names[i] + '-' + names[j], se = Math.sqrt(mse / 2 * (1 / groups[i].length + 1 / groups[j].length)), diff = mean[i] - mean[j];
    close('stored Tukey', key + ' p', m.tukey_sf(Math.abs(diff) / se, 3, df), c.expect[key + '.p'], 1e-7);
    close('stored Tukey', key + ' lwr', diff - crit * se, c.expect[key + '.lwr'], 1e-7);
    close('stored Tukey', key + ' upr', diff + crit * se, c.expect[key + '.upr'], 1e-7);
  }
}

// 6. R as third reference. ptukey is good to about 1e-8 to 1e-10 and qtukey stops at 1e-4, so where R
// and the module differ by more than 1e-9 the module must be the one that agrees with mpmath.
{
  const rows = readFileSync(here('./mvt_r_reference.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).slice(1).map((l) => l.split('\t'));
  let rWorst = 0, rNone = 0;
  for (const [kind, a, v] of rows.filter((r) => r[0].startsWith('tukey'))) {
    const [q, k, df, r] = a.split(',').map(num), want = Number(v);
    if (Number.isNaN(want)) { rNone++; continue; } // R refuses df below 2; the module is checked there by mpmath
    if (kind === 'tukey_q95') { close('R qtukey (1e-4 tool)', a, m.tukey_quantile(0.95, k, df, r), want, 3e-4); continue; }
    const got = m[kind](q, k, df, r), rel = Math.abs(got - want) / want;
    rWorst = Math.max(rWorst, rel);
    const mp = ref.cases.find((c) => c.kind === 'range' && c.q === q && c.k === k && num(c.df) === df && c.nranges === r);
    const mine = Math.abs(got - Number(mp[kind.slice(6)])), theirs = Math.abs(want - Number(mp[kind.slice(6)]));
    check('R ptukey', kind + ' ' + a, rel <= 1e-9 || mine < theirs, `rel ${rel.toExponential(2)}`);
  }
  worst['R ptukey (R against the module)'] = rWorst;
  check('R ptukey', 'R has no value only at df 1', rNone === 6);
  // Correlations that are not l_i l_j: quasi-Monte Carlo against mvtnorm (TVPACK exact; Genz-Bretz 1e-8).
  const R3 = [[1, 0.5, 0.2], [0.5, 1, -0.3], [0.2, -0.3, 1]];
  const R5 = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => 0.5 ** Math.abs(i - j)));
  check('general correlation', 'R3 and R5 are not one-factor', m.one_factor(R3) === null && m.one_factor(R5) === null);
  // One-sided with lambdas of both signs: the quadrature against mvtnorm's exact TVPACK.
  const signed = { L2: [0.6, -0.5], L3: [0.6, -0.5, 0.3] };
  for (const [, a, v] of rows.filter((r) => r[0] === 'mvt_one' && r[1].startsWith('L'))) {
    const [name, c, df] = a.split(','), lam = signed[name], R = lam.map((x, i) => lam.map((y, j) => (i === j ? 1 : x * y)));
    const r = m.maxt_cdf(Number(c), R, num(df), 1);
    check('signed lambdas', 'uses quadrature ' + a, r.method === 'quadrature');
    close('signed lambdas', 'one-sided ' + a, r.value, Number(v), 1e-10);
  }
  for (const [kind, a, v] of rows.filter((r) => r[0].startsWith('mvt_') && r[1].startsWith('R'))) {
    const [name, c, df] = a.split(','), R = name === 'R3' ? R3 : R5, r = m.maxt_cdf(Number(c), R, num(df), kind === 'mvt_two' ? 2 : 1);
    const diff = Math.abs(r.value - Number(v));
    worst['general correlation (difference from mvtnorm)'] = Math.max(worst['general correlation (difference from mvtnorm)'] || 0, diff);
    worst['general correlation (stated error)'] = Math.max(worst['general correlation (stated error)'] || 0, r.error);
    check('general correlation', kind + ' ' + a, r.method === 'qmc' && diff <= r.error + 1e-7 && r.error < 5e-6, `diff ${diff} stated ${r.error}`);
  }
  const q = m.maxt_quantile(0.95, R3, 12, 2), want = Number(rows.find((r) => r[0] === 'maxt_q95')[2]);
  check('general correlation', 'critical value R3', Math.abs(q.value - want) <= q.error + 1e-6 && q.error < 1e-4, `${q.value} ${want} ${q.error}`);
  worst['general correlation (critical value difference)'] = Math.abs(q.value - want);
  // Fixed seed: the same answer twice; another seed: a different answer inside the stated error.
  const a1 = m.mvt_cdf([-2, -2, -2], [2, 2, 2], R3, 9, { maxpts: 2e5 }), a2 = m.mvt_cdf([-2, -2, -2], [2, 2, 2], R3, 9, { maxpts: 2e5 });
  const a3 = m.mvt_cdf([-2, -2, -2], [2, 2, 2], R3, 9, { maxpts: 2e5, seed: 7 });
  check('general correlation', 'same seed, same answer', a1.value === a2.value && a1.error === a2.error);
  check('general correlation', 'other seed inside the errors', a3.value !== a1.value && Math.abs(a3.value - a1.value) <= a1.error + a3.error);
  // Quasi-Monte Carlo against the quadrature where both apply.
  for (const n of [[5, 6, 7], [5, 6, 7, 4, 6, 8]]) {
    const lam = m.dunnett_lambdas(8, n), R = lam.map((x, i) => lam.map((y, j) => (i === j ? 1 : x * y)));
    const r = m.mvt_cdf(lam.map(() => -2.6), lam.map(() => 2.6), R, 30), exact = m.dunnett_cdf(2.6, lam, 30, 2);
    check('general correlation', 'qmc against quadrature, k = ' + n.length, Math.abs(r.value - exact) <= r.error && r.error < 5e-6, `${r.value} ${exact} ${r.error}`);
  }
}

// 7. Identities that need no reference table.
for (const [q, df] of [[0.3, 1], [2.5, 4], [3.7, 17.5], [6, 300], [1.2, Infinity]]) {
  const t = df === Infinity ? dist.norm_cdf(q / Math.SQRT2) : dist.t_cdf(q / Math.SQRT2, df);
  close('identities', `range of 2 is sqrt(2) |t|, df ${df}`, m.tukey_cdf(q, 2, df), 2 * t - 1, 1e-12);
  const one = df === Infinity ? dist.norm_cdf(q) : dist.t_cdf(q, df);
  close('identities', `one comparison is t, two-sided, df ${df}`, m.dunnett_cdf(q, [0.4], df, 2), 2 * one - 1, 1e-12);
  close('identities', `one comparison is t, one-sided, df ${df}`, m.dunnett_cdf(-q, [0.4], df, 1), df === Infinity ? dist.norm_sf(q) : dist.t_sf(q, df), 1e-12);
}
close('identities', 'independent normals, two-sided', m.dunnett_cdf(2.1, [0, 0, 0, 0], Infinity, 2), (2 * dist.norm_cdf(2.1) - 1) ** 4, 1e-13);
close('identities', 'independent normals, one-sided', m.dunnett_sf(2.1, [0, 0, 0], Infinity, 1), 1 - dist.norm_cdf(2.1) ** 3, 1e-13);
close('identities', 'a negative lambda: two-sided is unchanged', m.dunnett_cdf(2.2, [0.6, -0.5, 0.3], 9, 2), m.dunnett_cdf(2.2, [0.6, 0.5, 0.3], 9, 2), 1e-12);
close('identities', 'df 1e8 is close to infinity', m.tukey_cdf(3.4, 5, 1e8), m.tukey_cdf(3.4, 5, Infinity), 1e-7);
close('identities', 'nranges 2 at infinite df is the square', m.tukey_cdf(3.4, 5, Infinity, 2), m.tukey_cdf(3.4, 5, Infinity) ** 2, 1e-13);
close('identities', 'less is greater mirrored', m.dunnett_adjust([-1.7], [0.5, 0.6], 12, 'less')[0], m.dunnett_adjust([1.7], [0.5, 0.6], 12, 'greater')[0], 0);
{
  const lam = m.one_factor([[1, 0.42, -0.3], [0.42, 1, -0.35], [-0.3, -0.35, 1]]);
  check('identities', 'one_factor finds signed lambdas', lam && Math.abs(lam[0] * lam[1] - 0.42) < 1e-12 && Math.abs(lam[1] * lam[2] + 0.35) < 1e-12);
  check('identities', 'one_factor refuses a wrong matrix', m.one_factor([[1, 0.9, 0.1], [0.9, 1, 0.9], [0.1, 0.9, 1]]) === null);
}
// Far tails keep their digits (the upper tail is integrated directly, not as 1 - cdf).
close('identities', 'far upper tail, range of 2', m.tukey_sf(60, 2, Infinity), 2 * dist.norm_sf(60 / Math.SQRT2), 1e-11);
close('identities', 'far upper tail, one comparison', m.dunnett_sf(30, [0.7], 6, 2), 2 * dist.t_sf(30, 6), 1e-11);

// 7b. Extreme arguments (found in review): an answer in under 5 seconds, right where it can be checked.
{
  const timed = (label, f, ok) => { const t = cpuNow(), v = f(), ms = cpuNow() - t; check('extremes', label, ok(v) && ms < scaledCpu(5000), `${JSON.stringify(v)} ${ms.toFixed(0)} ms`); };
  const near = (want, tol) => (v) => Math.abs(v - want) <= tol * Math.abs(want);
  const cauchy = (q) => 2 / Math.PI * Math.atan(Math.SQRT2 / q); // range of 2 at df 1 is sqrt(2) |Cauchy|
  timed('tukey_sf(1e10, 2, 1)', () => m.tukey_sf(1e10, 2, 1), near(cauchy(1e10), 1e-11));
  timed('tukey_sf(1e6, 3, 1)', () => m.tukey_sf(1e6, 3, 1), (v) => v > cauchy(1e6) && v < 3 * cauchy(1e6));
  timed('tukey_sf(1e9, 3, Infinity)', () => m.tukey_sf(1e9, 3, Infinity), (v) => v === 0);
  timed('tukey_quantile(1 - 1e-16, 2, 1)', () => m.tukey_quantile(1 - 1e-16, 2, 1), near(Math.SQRT2 / Math.tan(Math.PI * (1 - (1 - 1e-16)) / 2), 1e-9));
  timed('tukey_isf(1e-100, 3, 10)', () => m.tukey_sf(m.tukey_isf(1e-100, 3, 10), 3, 10), near(1e-100, 1e-9));
  timed('tukey_isf(1e-300, 3, 10)', () => m.tukey_sf(m.tukey_isf(1e-300, 3, 10), 3, 10), near(1e-300, 1e-9));
  timed('tukey_isf(1e-300, 2000, 1)', () => m.tukey_isf(1e-300, 2000, 1), (v) => v > 1e299 && v < 1e308);
  timed('tukey_quantile(1e-300, 3, 10)', () => m.tukey_cdf(m.tukey_quantile(1e-300, 3, 10), 3, 10), near(1e-300, 1e-9));
  timed('dunnett_sf(1e8, [0.5], 10, 2)', () => m.dunnett_sf(1e8, [0.5], 10, 2), near(2 * dist.t_sf(1e8, 10), 1e-11));
  timed('dunnett_sf(1e5, [0.5], 10, 2)', () => m.dunnett_sf(1e5, [0.5], 10, 2), near(2 * dist.t_sf(1e5, 10), 1e-11));
  timed('dunnett_sf(1e6, three, 1, 1)', () => m.dunnett_sf(1e6, [0.5, 0.5, 0.5], 1, 1), (v) => v > dist.t_sf(1e6, 1) && v < 3 * dist.t_sf(1e6, 1));
  timed('dunnett_quantile(0.999999, three, 1, 2)', () => m.dunnett_sf(m.dunnett_quantile(0.999999, [0.5, 0.6, 0.4], 1, 2), [0.5, 0.6, 0.4], 1, 2), near(1e-6, 1e-9));
  timed('dunnett_quantile(1e-300, two, 10, 1)', () => m.dunnett_cdf(m.dunnett_quantile(1e-300, [0.5, 0.6], 10, 1), [0.5, 0.6], 10, 1), near(1e-300, 1e-9));
  timed('dunnett_isf(1e-300, two, 10, 2)', () => m.dunnett_sf(m.dunnett_isf(1e-300, [0.5, 0.6], 10, 2), [0.5, 0.6], 10, 2), near(1e-300, 1e-9));
  timed('dunnett_cdf, 200 lambdas', () => m.dunnett_cdf(3.5, new Array(200).fill(0.6), 30, 2), (v) => v > 0.5 && v < 1);
  // Round 2 of the review: arguments above 1e154 (w * w overflowed) and df above 1e12.
  timed('tukey_cdf(1e155, 3, Infinity)', () => m.tukey_cdf(1e155, 3, Infinity), (v) => v === 1);
  timed('tukey_cdf(1e160, 3, 1)', () => m.tukey_cdf(1e160, 3, 1), (v) => v === 1);
  timed('tukey_sf(1e190, 3, 1, 2)', () => m.tukey_sf(1e190, 3, 1, 2), (v) => v > cauchy(1e190) && v < 6 * cauchy(1e190));
  timed('tukey_isf(1e-300, 3, 10, 2)', () => m.tukey_sf(m.tukey_isf(1e-300, 3, 10, 2), 3, 10, 2), near(1e-300, 1e-9));
  timed('tukey_isf(1e-200, 3, 1, 2)', () => m.tukey_sf(m.tukey_isf(1e-200, 3, 1, 2), 3, 1, 2), near(1e-200, 1e-9));
  timed('tukey_isf(1e-300, 100, 1, 100)', () => m.tukey_sf(m.tukey_isf(1e-300, 100, 1, 100), 100, 1, 100), near(1e-300, 1e-9));
  for (const df of [9999, 10001, 1e6, 1e9, 1e12, 1e15, 1e18, 1e30, 1e100]) {
    timed('one comparison is t, df ' + df, () => m.dunnett_sf(1, [0.5], df, 1), near(dist.t_sf(1, df), 1e-12));
    timed('range of 2 is sqrt(2) |t|, df ' + df, () => m.tukey_sf(3, 2, df), near(2 * dist.t_sf(3 / Math.SQRT2, df), 1e-12));
    timed('quantile round trip, df ' + df, () => m.tukey_cdf(m.tukey_quantile(0.95, 4, df), 4, df), near(0.95, 1e-12));
  }
  check('extremes', '1001 lambdas refused', Number.isNaN(m.dunnett_cdf(3.5, new Array(1001).fill(0.6), 30, 2))); // engine-fix-3c: the cap is 1000 (was 200), as mvt_cdf
  check('extremes', '201 lambdas computed', m.dunnett_cdf(3.5, new Array(201).fill(0.6), 30, 2) > 0.5);
  // Quasi-Monte Carlo cannot resolve a far tail: NaN, never a guess.
  const G = [[1, 0.5, 0.2], [0.5, 1, 0.6], [0.2, 0.6, 1]];
  timed('maxt_quantile(0.999999, df 1) gives NaN', () => m.maxt_quantile(0.999999, G, 1, 2).value, Number.isNaN);
  timed('maxt_quantile(1 - 1e-9) gives NaN', () => m.maxt_quantile(1 - 1e-9, G, 10, 2).value, Number.isNaN);
  const R50 = Array.from({ length: 50 }, (_, i) => Array.from({ length: 50 }, (_, j) => 0.5 ** Math.abs(i - j)));
  timed('mvt_cdf, 50 variables, df 1', () => m.mvt_cdf(R50.map(() => -3), R50.map(() => 3), R50, 1), (r) => r.value > 0 && r.value < 1 && r.error < 1e-3);
}

// 8. Bad input gives NaN and nothing throws.
{
  const bad = [() => m.tukey_cdf(NaN, 3, 10), () => m.tukey_cdf(3, 1, 10), () => m.tukey_cdf(3, 3, 0.5), () => m.tukey_cdf(3, 3, -1),
    () => m.tukey_cdf(3, 2001, 10), () => m.tukey_cdf(3, 3, 10, 0), () => m.tukey_quantile(1.2, 3, 10), () => m.tukey_quantile(-0.1, 3, 10),
    () => m.tukey_cdf('x', 3, 10), () => m.tukey_cdf(3, '3', 10), () => m.dunnett_cdf('2', [0.5], 10), () => m.dunnett_cdf(2, ['0.5'], 10), () => m.dunnett_cdf(2, [], 10), () => m.dunnett_cdf(2, [1], 10), () => m.dunnett_cdf(2, [0.5, NaN], 10),
    () => m.dunnett_cdf(2, [0.5], 10, 3), () => m.dunnett_cdf(2, 0.5, 10), () => m.dunnett_quantile(2, [0.5], 10), () => m.dunnett_sf(2, [0.5], NaN),
    () => m.mvt_cdf([0], [1], [[2]], 5).value, () => m.mvt_cdf([0, 0], [1, 1], [[1, 2], [2, 1]], 5).value, () => m.mvt_cdf([0, 0], [1], [[1, 0], [0, 1]], 5).value,
    () => m.maxt_cdf(2, [[1, 0.5, 0.2], [0.5, 1, -0.3], [0.2, -0.3, 1]], 0, 2).value, () => m.maxt_quantile(1.5, [[1, 0.5, 0.2], [0.5, 1, -0.3], [0.2, -0.3, 1]], 5, 2).value,
    () => m.maxt_cdf(2, 'x', 5, 2).value, () => m.dunnett_adjust([1], [0.5], 10, 'sideways')[0]];
  bad.forEach((f, i) => { let v; try { v = f(); } catch (e) { v = 'threw ' + e.message; } check('bad input', 'case ' + i, Number.isNaN(v), String(v)); });
  // engine-fix-3c: a singular correlation is computed (two copies of one variable: P(0 < t5 < 1) = pt(1, 5) - 0.5 = 0.3183913)
  check('bad input', 'singular correlation computed', Math.abs(m.mvt_cdf([0, 0], [1, 1], [[1, 1], [1, 1]], 5).value - 0.3183913) < 2e-6);
  check('bad input', 'limits', m.tukey_cdf(0, 3, 10) === 0 && m.tukey_sf(0, 3, 10) === 1 && m.tukey_cdf(Infinity, 3, 10) === 1 && m.tukey_quantile(0, 3, 10) === 0
    && m.tukey_quantile(1, 3, 10) === Infinity && m.dunnett_cdf(-1, [0.5], 10, 2) === 0 && m.dunnett_quantile(0, [0.5], 10, 1) === -Infinity
    && m.dunnett_lambdas(0, [3]) === null && m.dunnett_adjust(3, [0.5], 10) === null);
}

// 9. Deliberate errors: each wrong formula must be caught by the mpmath cases (2e-12).
{
  const range = ref.cases.filter((c) => c.kind === 'range'), dun = ref.cases.filter((c) => c.kind === 'dunnett');
  const miss = (got, want) => Math.abs(got - want) / Math.abs(want) > TOL;
  const errors = [
    ['wrong tail', range, (c) => miss(m.tukey_sf(c.q, c.k, num(c.df), c.nranges), Number(c.cdf))],
    ['one group too many', range, (c) => miss(m.tukey_cdf(c.q, c.k + 1, num(c.df), c.nranges), Number(c.cdf))],
    ['df off by one', range.filter((c) => c.df !== 'Infinity' && c.df <= 1000), (c) => miss(m.tukey_cdf(c.q, c.k, num(c.df) + 1, c.nranges), Number(c.cdf))],
    ['nranges ignored', range.filter((c) => c.nranges > 1), (c) => miss(m.tukey_cdf(c.q, c.k, num(c.df)), Number(c.cdf))],
    ['range not divided by sqrt(2) (t scale)', range, (c) => miss(m.tukey_cdf(c.q * Math.SQRT2, c.k, num(c.df), c.nranges), Number(c.cdf))],
    ['sides swapped', dun, (c) => miss(m.dunnett_cdf(c.c, c.lambdas, num(c.df), 3 - c.sides), Number(c.cdf))],
    ['correlation ignored', dun, (c) => miss(m.dunnett_cdf(c.c, c.lambdas.map(() => 0), num(c.df), c.sides), Number(c.cdf))],
    ['lambda squared (rho for lambda)', dun, (c) => miss(m.dunnett_cdf(c.c, c.lambdas.map((l) => l * l), num(c.df), c.sides), Number(c.cdf))],
    ['one comparison dropped', dun, (c) => miss(m.dunnett_cdf(c.c, c.lambdas.slice(1), num(c.df), c.sides), Number(c.cdf))],
    ['Dunnett df off by one', dun.filter((c) => c.df !== 'Infinity'), (c) => miss(m.dunnett_cdf(c.c, c.lambdas, num(c.df) + 1, c.sides), Number(c.cdf))],
  ];
  for (const [name, cases, caught] of errors) {
    const n = cases.filter(caught).length;
    if (!quiet) console.log(`deliberate error "${name}": caught by ${n} of ${cases.length}`);
    check('deliberate errors', name, n === cases.length && n > 0, `${n} of ${cases.length}`);
  }
  // The critical value is sensitive too: a control group one too large moves it past the tolerance.
  const c = refs2[0], { n0, n, df } = c.args[0];
  check('deliberate errors', 'control size off by one', Math.abs(m.dunnett_quantile(0.95, m.dunnett_lambdas(n0 + 1, n), df, 2) - c.expect.crit) > 1e-4);
}

// 10. Time (not judged): typical calls.
if (!quiet) {
  const time = (label, f) => { const t = performance.now(); f(); console.log(`time ${label}: ${(performance.now() - t).toFixed(0)} ms`); };
  time('tukey_sf(3.5, 4, 20)', () => m.tukey_sf(3.5, 4, 20));
  time('tukey_quantile(0.95, 10, 30)', () => m.tukey_quantile(0.95, 10, 30));
  time('dunnett_sf, 5 comparisons', () => m.dunnett_sf(2.5, new Array(5).fill(Math.SQRT1_2), 41));
  time('dunnett_quantile, 10 comparisons', () => m.dunnett_quantile(0.95, m.dunnett_lambdas(8, [5, 6, 7, 4, 6, 8, 5, 7, 6, 4]), 55));
}
for (const [g, w] of Object.entries(worst)) console.log(`worst ${g}: ${w.toExponential(2)}`);
console.log(`${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
