// Edge tests of the distributions module (18 November 2026). Run: node test/edge.test.mjs
// (exit code 0 = all pass; --quiet for the summary only; reads files, writes none).
// 1. every case in edge_reference.json (mpmath at 60 digits, made by make_edge_reference.py) within
//    1e-13 relative: noncentrality exactly 0 and near 0 (1e-12, 1e-6, 1e-3, both signs for t), cdf, sf,
//    quantile and isf; the arcsine cases (t with 1 df, F with 1 and 1 df, beta(1/2, 1/2)); far upper
//    quantiles of F and noncentral F.
// 2. noncentrality exactly 0 gives the same bits as the central family;
// 3. the two faults as first reported; 4. bad input still gives NaN in the hand-written functions.
// load(bytes) lets the same cases run against another build: node test/edge.test.mjs path/to/other.wasm
import { readFile } from 'node:fs/promises';
import { load } from '../module/tally_dist.mjs';
const here = (f) => new URL('./' + f, import.meta.url);
const ref = JSON.parse(await readFile(here('edge_reference.json'), 'utf8'));
const other = process.argv.slice(2).find((a) => a.endsWith('.wasm'));
const m = await load(other ? await readFile(other) : undefined);
const quiet = process.argv.includes('--quiet');
let failed = 0, checks = 0;
const check = (ok, label) => { checks++; if (!ok) { failed++; if (!quiet || failed <= 5) console.log('FAIL', label); } };
const TOL = 1e-13;
const rel = (got, want) => (got === want ? 0 : Math.abs(got - want) / Math.abs(want));

// 1. mpmath
const groups = {};
for (const c of ref.cases) {
  const got = m[c.fn](...c.args), e0 = rel(got, Number(c.ref)), e = Number.isNaN(e0) ? Infinity : e0;
  const g = (groups[c.group] ??= { cases: 0, pass: 0, worst: 0, at: '' });
  g.cases++;
  if (e <= TOL) g.pass++;
  if (!(e <= g.worst)) { g.worst = e; g.at = `${c.fn}(${c.args.join(', ')})`; }
  check(e <= TOL, `${c.fn}(${c.args.join(', ')}) = ${got}, mpmath ${c.ref}, relative error ${e.toExponential(2)}`);
}

// 2. noncentrality exactly 0 is the central family, bit for bit
const CENTRAL = { nct: 't', ncchi2: 'chi2', ncf: 'f' };
let same = 0;
for (const c of ref.cases.filter((c) => c.group === 'zero')) {
  const [fam, kind] = c.fn.split('_');
  const a = m[c.fn](...c.args), b = m[CENTRAL[fam] + '_' + kind](...c.args.slice(0, -1));
  if (Object.is(a, b)) same++;
  check(Object.is(a, b), `${c.fn}(${c.args.join(', ')}) = ${a} differs from the central ${b}`);
}

// 3. the faults as reported
check(m.ncf_sf(2.5, 3, 20, 0) > 0 && m.ncf_sf(2.5, 3, 20, 0) === m.f_sf(2.5, 3, 20), 'ncf_sf at lambda = 0 is the central upper tail, not minus the cdf');
check(rel(m.ncf_sf(2.5, 3, 20, 0) + m.ncf_cdf(2.5, 3, 20, 0), 1) < 1e-15, 'ncf cdf + sf = 1 at lambda = 0');
check(rel(m.t_sf(1e-6, 1), 0.49999968169011381631544616175) <= 2.3e-16, 't_sf(1e-6, 1) to the last bit or the next');
check(Number.isFinite(m.f_isf(1e-17, 2, 2)) && rel(m.f_isf(1e-17, 2, 2), 1e17) < 1e-13, 'f_isf(1e-17, 2, 2) is 1e17 (sf = 1 / (1 + x)), not Infinity');

// 4. conventions kept by the functions now written by hand
const nan = [
  ['t_cdf', NaN, 1], ['t_sf', NaN, 1], ['t_cdf', 1, 0], ['t_sf', 1, -1], ['t_quantile', 2, 1], ['t_isf', -0.1, 1],
  ['f_cdf', -1, 1, 1], ['f_sf', -1, 1, 1], ['f_cdf', NaN, 1, 1], ['f_cdf', 1, 0, 1], ['f_isf', 1.5, 1, 1], ['f_quantile', NaN, 1, 1], ['f_isf', 0.1, -1, 1],
  ['beta_cdf', -0.1, 0.5, 0.5], ['beta_sf', 1.1, 0.5, 0.5], ['beta_cdf', NaN, 0.5, 0.5], ['beta_cdf', 0.5, 0, 0.5],
  ['nct_cdf', 1, 0, 0], ['nct_sf', 1, 20000, 0], ['nct_quantile', 0.5, -1, 0], ['nct_isf', 0.5, 5, 101], ['nct_cdf', NaN, 5, 0],
  ['ncchi2_cdf', 1, 0, 0], ['ncchi2_sf', 1, 3, -1e-12], ['ncchi2_quantile', 0.5, 20000, 0], ['ncchi2_isf', 2, 3, 0],
  ['ncf_cdf', 1, 0, 3, 0], ['ncf_sf', 1, 3, 20000, 0], ['ncf_quantile', 0.5, 3, 3, -1], ['ncf_isf', 1.5, 3, 3, 0], ['ncf_isf', NaN, 3, 3, 1],
];
for (const [fn, ...args] of nan) check(Number.isNaN(m[fn](...args)), `${fn}(${args.join(', ')}) should be NaN, is ${m[fn](...args)}`);
const exact = [
  ['t_cdf', [0, 1], 0.5], ['t_sf', [0, 1], 0.5], ['t_cdf', [Infinity, 1], 1], ['t_sf', [Infinity, 1], 0], ['t_cdf', [-Infinity, 1], 0], ['t_sf', [-Infinity, 1], 1],
  ['f_cdf', [0, 1, 1], 0], ['f_sf', [0, 1, 1], 1], ['f_cdf', [1, 1, 1], 0.5], ['f_sf', [1, 1, 1], 0.5],
  ['beta_cdf', [0, 0.5, 0.5], 0], ['beta_sf', [0, 0.5, 0.5], 1], ['beta_cdf', [1, 0.5, 0.5], 1], ['beta_sf', [1, 0.5, 0.5], 0], ['beta_cdf', [0.5, 0.5, 0.5], 0.5],
  ['f_isf', [1e-200, 1, 1], Infinity], ['f_isf', [1e-300, 1, 1], Infinity], ['ncf_isf', [1e-300, 50, 1, 100], Infinity], ['ncf_isf', [1e-300, 1, 1, 0.001], Infinity],   // true answers above 1.8e308
  ['f_isf', [1, 3, 5], 0], ['f_quantile', [0, 3, 5], 0], ['ncf_isf', [1, 3, 5, 1], 0], ['ncf_quantile', [0, 3, 5, 1], 0],
];
for (const [fn, args, want] of exact) check(m[fn](...args) === want, `${fn}(${args.join(', ')}) should be exactly ${want}, is ${m[fn](...args)}`);

if (!quiet) console.table(Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, {
  cases: g.cases, pass: g.pass, 'worst vs mpmath': g.worst.toExponential(1), at: g.at }])));
const total = ref.cases.length, pass = Object.values(groups).reduce((s, g) => s + g.pass, 0);
console.log(`${pass}/${total} edge cases within ${TOL} of ${ref.tool}; ${same} zero-noncentrality results bit-identical to the central family; ${checks} checks in all`);
console.log(failed ? `FAILED: ${failed} check(s)` : 'all checks pass');
process.exit(failed ? 1 : 0);
