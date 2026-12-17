// Second edge round of the distributions module (19 November 2026). Run: node test/edge2.test.mjs
// (exit code 0 = all pass; --quiet for the summary only; reads files, writes none; a path to another
// .wasm runs the same cases on that build).
// 1. every case in edge2_reference.json (mpmath at 50 digits or more, make_edge2_reference.py) within
//    its group's tolerance: top of the double range, subnormal q, Boost's a = 1 / b = 1 shortcuts, far
//    quantiles of beta and the noncentral t, and a seeded random sweep of the noncentral families;
// 2. infinite arguments give the limits; bad parameters still give NaN;
// 3. the faults as first reported.
import { readFile } from 'node:fs/promises';
import { load } from '../module/tally_dist.mjs';
const ref = JSON.parse(await readFile(new URL('./edge2_reference.json', import.meta.url), 'utf8'));
const other = process.argv.slice(2).find((a) => a.endsWith('.wasm'));
const m = await load(other ? await readFile(other) : undefined);
const quiet = process.argv.includes('--quiet');
let failed = 0, checks = 0;
const check = (ok, label) => { checks++; if (!ok) { failed++; if (!quiet || failed <= 5) console.log('FAIL', label); } };
const rel = (got, want) => (got === want ? 0 : Math.abs(got - want) / Math.abs(want));
// Tolerances: 1e-13 relative everywhere, except where the argument itself limits the answer:
// - a quantile is only as good as its p: a relative error e in p moves x by e / (x density / p), which
//   is large where the distribution is very flat in x (beta with a shape of 1e-3, the subnormal q
//   below whose last bits are coarse). Those cases are held to the bound set by p's rounding instead.
const TOL = 1e-13;
const groups = {};
for (const c of ref.cases) {
  const want = c.ref === 'inf' ? Infinity : Number(c.ref);
  const got = m[c.fn](...c.args), e0 = rel(got, want), e = Number.isNaN(e0) ? Infinity : e0;
  const tol = c.tol ?? TOL;
  const g = (groups[c.group] ??= { cases: 0, pass: 0, worst: 0, at: '' });
  g.cases++;
  if (e <= tol) g.pass++;
  if (!(e <= g.worst) && want !== Infinity) { g.worst = e; g.at = `${c.fn}(${c.args.join(', ')})`; }
  check(e <= tol, `${c.fn}(${c.args.join(', ')}) = ${got}, mpmath ${c.ref}, relative error ${e.toExponential(2)} (${c.group})`);
}

// 1b. R (third reference, central cases only; edge2_r_reference.tsv from make_edge2_r_reference.R):
// wherever R and the module differ by more than 1e-13, the module must be the one closer to mpmath.
const rlines = (await readFile(new URL('./edge2_r_reference.tsv', import.meta.url), 'utf8')).split('\n').filter(Boolean);
const rtool = rlines[0].replace('# ', '');
const byKey = new Map(ref.cases.map((c) => [[c.fn, ...c.args].join('\t'), c]));
let rcases = 0, rclose = 0, rworst = 0, rat = '';
for (const line of rlines.slice(1)) {
  const parts = line.split('\t'), c = byKey.get(parts.slice(0, -1).join('\t'));
  check(c, `R line without a reference case (remake edge2_r_reference.tsv): ${line}`);
  if (!c) continue;
  const want = c.ref === 'inf' ? Infinity : Number(c.ref), r = Number(parts.at(-1)), got = m[c.fn](...c.args);
  const e0 = rel(r, want), e = Number.isNaN(e0) ? Infinity : e0;
  rcases++;
  if (e <= TOL) rclose++; else if (e > rworst && want !== Infinity && want !== 0) { rworst = e; rat = `${c.fn}(${c.args.join(', ')})`; }
  if (!(rel(got, r) <= TOL)) check(rel(got, want) < e, `${c.fn}(${c.args.join(', ')}): R ${r} is closer to mpmath ${c.ref} than the module ${got}`);
}

// 2. infinite arguments: the limits, as norm and t already gave; bad parameters still NaN
const exact = [
  ['f_cdf', [Infinity, 3, 4], 1], ['f_sf', [Infinity, 3, 4], 0], ['ncf_cdf', [Infinity, 3, 40, 2], 1], ['ncf_sf', [Infinity, 3, 40, 2], 0],
  ['chi2_cdf', [Infinity, 3], 1], ['chi2_sf', [Infinity, 3], 0], ['gamma_cdf', [Infinity, 2, 1], 1], ['gamma_sf', [Infinity, 2, 1], 0],
  ['ncchi2_cdf', [Infinity, 3, 1], 1], ['ncchi2_sf', [Infinity, 3, 1], 0],
  ['nct_cdf', [Infinity, 3, 1], 1], ['nct_sf', [Infinity, 3, 1], 0], ['nct_cdf', [-Infinity, 3, 1], 0], ['nct_sf', [-Infinity, 3, 1], 1],
  ['f_cdf', [1.7976931348623157e308, 2, 2], 1], ['ncf_cdf', [1.7976931348623157e308, 2, 2, 1], 1],
  ['f_isf', [5e-324, 2, 2], Infinity], ['ncf_isf', [5e-324, 2, 2, 1], Infinity], ['f_isf', [0, 2, 2], Infinity],
];
for (const [fn, args, want] of exact) check(m[fn](...args) === want, `${fn}(${args.join(', ')}) should be exactly ${want}, is ${m[fn](...args)}`);
const nan = [
  ['f_cdf', -Infinity, 3, 4], ['f_sf', Infinity, -1, 4], ['f_sf', Infinity, 3, NaN], ['f_cdf', 1e308, 0, 2], ['f_sf', 1e308, 2, -2],
  ['ncf_sf', Infinity, 3, 40, -1], ['ncf_sf', 1e308, 0, 2, 1], ['chi2_sf', Infinity, -3], ['chi2_cdf', -Infinity, 3], ['gamma_sf', Infinity, 2, 0],
  ['ncchi2_cdf', -Infinity, 3, 1], ['ncchi2_sf', Infinity, 3, -1], ['nct_sf', Infinity, 0, 1], ['nct_cdf', -Infinity, 3, 200],
];
for (const [fn, ...args] of nan) check(Number.isNaN(m[fn](...args)), `${fn}(${args.join(', ')}) should be NaN, is ${m[fn](...args)}`);

// 3. the faults as first reported
check(rel(m.f_isf(1e-308, 2, 2), 1e308) < 1e-13, 'f_isf(1e-308, 2, 2) is 1e308 (sf = 1 / (1 + x)), not NaN; q is subnormal, so 1e-13');
check(rel(m.f_sf(1e308, 2, 2), 1e-308) < 1e-15, 'f_sf(1e308, 2, 2) is 1e-308, not 0');
check(m.f_sf(Infinity, 2, 2) === 0, 'f_sf(Infinity, 2, 2) is 0, not NaN (a lack-of-fit F with no pure error)');

// 4. review round 1 and the R checks 2 fault list (values from mpmath, 50 digits)
check(Number.isNaN(m.nct_cdf(NaN, 5, 1)) && Number.isNaN(m.nct_sf(NaN, 0.5, 100)), 'nct at NaN x is NaN, not 0');
const r2 = [
  ['f_sf', [6e206, 5, 3], 1.0736898582e-310, 1e-9], ['ncf_sf', [8.754e206, 5, 3, 2], 1.00000574e-310, 1e-6],   // subnormal: coarse
  ['beta_quantile', [1e-160, 0.5, 1], 1e-320, 1e-3], ['t_quantile', [1e-300, 3.5], -6.1068570315713e85, 1e-12],
  ['beta_quantile', [1e-300, 2, 5], 2.58198889747161e-151, 1e-12], ['f_quantile', [1e-100, 5, 30], 6.16431190887765e-41, 1e-12],
  ['beta_isf', [1e-300, 2, 5], 1, 0], ['gamma_quantile', [1e-300, 0.01, 1], 0, 0],
  ['gamma_isf', [1e-300, 0.01, 1], 679.71813330368, 1e-11],   // R; an upper tail is never sent to 0
  // review round 2: lower tails at tiny x underflowed in Boost (mpmath values)
  ['f_cdf', [5e-324, 0.05, 10], 7.62513929026557e-9, 1e-13], ['f_cdf', [1e-300, 0.05, 10], 2.91677658561417e-8, 1e-13],
  ['chi2_cdf', [5e-324, 0.5], 1.38314458744462e-81, 1e-13], ['f_quantile', [1e-12, 0.05, 10], 0, 0], ['f_quantile', [1e-300, 0.01, 1e5], 0, 0],
  ['chi2_quantile', [1e-300, 0.5], 0, 0], ['beta_isf', [1e-12, 2, 1e6], 3.1099374050324982e-5, 1e-13],
  // review round 3: p >= 1e-10 with a start clamped near the smallest normal (mpmath values)
  ['f_quantile', [1e-9, 0.05, 10], 0, 0], ['f_quantile', [1e-8, 0.05, 10], 2.534389722e-319, 1e-4], ['f_quantile', [2e-8, 0.05, 10], 2.787e-307, 1e-3],
  ['chi2_quantile', [1e-4, 0.02], 0, 0], ['chi2_quantile', [1e-9, 0.05], 0, 0],
];
for (const [fn, args, want, tol] of r2) check(rel(m[fn](...args), want) <= tol, `${fn}(${args.join(', ')}) = ${m[fn](...args)}, want ${want}`);

if (!quiet) console.table(Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, {
  cases: g.cases, pass: g.pass, 'worst vs mpmath': g.worst.toExponential(1), at: g.at }])));
const total = ref.cases.length, pass = Object.values(groups).reduce((s, g) => s + g.pass, 0);
console.log(`${rtool}: ${rclose}/${rcases} central cases within ${TOL} of mpmath; worst ${rworst.toExponential(1)} at ${rat}; the module is closer wherever the two differ`);
console.log(`${pass}/${total} second-round edge cases within tolerance of ${ref.tool}; ${checks} checks in all`);
console.log(failed ? `FAILED: ${failed} check(s)` : 'all checks pass');
process.exit(failed ? 1 : 0);
