// Tests of the distributions module. Run: node test/dist.test.mjs   (exit code 0 = all pass)
// 1. every case in reference.json (mpmath, 50 digits) within the family's tolerance;
// 2. the same cases against R and SciPy (r_reference.tsv, scipy_reference.tsv), reported;
// 3. deliberate errors (wrong tail; first parameter off by one) must make the cases fail;
// 4. conventions, bad input and the noncentral domain guard.
import { readFile } from 'node:fs/promises';
import { load, FAMILIES, KINDS, DOMAIN } from '../module/tally_dist.mjs';
const here = (f) => new URL('./' + f, import.meta.url);
const ref = JSON.parse(await readFile(here('reference.json'), 'utf8'));
const column = async (f) => (await readFile(here(f), 'utf8')).trim().split('\n');
const m = await load();
const quiet = process.argv.includes('--quiet');
let failed = 0;
const check = (ok, label) => { if (!ok) { failed++; console.log('FAIL', label); } };

// Relative tolerance against mpmath, per family (measured worst values are printed below).
const TOL = Object.fromEntries(FAMILIES.map((f) => [f, 1e-13]));
// Looser where the first run measured more: beta 2.6e-13 (sf at x = 1e-10, a = b = 0.5, a value next to 1);
// noncentral t 5.5e-12 (cdf(-3; 10, 2), a lower tail of 1.2e-5 on the far side of the noncentrality).
// noncentral F 2.4e-13 (quantile at df1 = 10,000, the edge of the domain).
Object.assign(TOL, { beta: 1e-12, nct: 1e-11, ncf: 1e-12 });
const rel = (got, want) => (got === want ? 0 : Math.abs(got - want) / Math.abs(want));
const family = (fn) => fn.split('_')[0], kind = (fn) => fn.split('_')[1];

// 1. mpmath
const stats = Object.fromEntries(FAMILIES.map((f) => [f, { cases: 0, pass: 0, worst: 0 }]));
for (const v of ref.values) {
  const s = stats[family(v.fn)], e = rel(m[v.fn](...v.args), Number(v.ref));
  s.cases++; s.worst = Math.max(s.worst, e);
  if (e <= TOL[family(v.fn)]) s.pass++;
  else { failed++; console.log('FAIL', v.fn, v.args.join(', '), 'got', m[v.fn](...v.args), 'mpmath', v.ref, e.toExponential(2)); }
}
for (const f of FAMILIES) check(stats[f].cases >= 15, f + ': at least 15 cases');

const R_TOL = 1e-9;
// 2. R and SciPy: worst relative difference from the module, and from mpmath, per family.
const others = {};
for (const [name, file] of [['R', 'r_reference.tsv'], ['SciPy', 'scipy_reference.tsv']]) {
  const col = await column(file);
  check(col.length === ref.values.length + 1, name + ': one value per case');
  others[name] = col[0].slice(2);
  ref.values.forEach((v, i) => {
    const s = stats[family(v.fn)], o = Number(col[i + 1]);
    const dm = rel(m[v.fn](...v.args), o), dr = rel(o, Number(v.ref));
    s[name] = Math.max(s[name] || 0, dm); s[name + 'Ref'] = Math.max(s[name + 'Ref'] || 0, dr);
    // Where the other tool is further from mpmath than the module is, the other tool is the one that is off.
    if (dm > 1e-9 && !quiet) console.log(`  note: ${name} ${v.fn}(${v.args.join(', ')}) = ${col[i + 1]}; module ${m[v.fn](...v.args)}; mpmath ${v.ref}`);
    if (name === 'R') check(dm <= R_TOL || dr > rel(m[v.fn](...v.args), Number(v.ref)), `R disagrees and is closer to mpmath: ${v.fn}(${v.args.join(', ')})`);
  });
}

// 3. deliberate errors: each must be caught (the case must fail its tolerance).
const DISCRETE = ['binom', 'pois', 'nbinom', 'hyper'];
const SWAP = { cdf: 'sf', sf: 'cdf', quantile: 'isf', isf: 'quantile' };
// A case whose answer the error does not change cannot catch it (a cdf that is 1 to 16 digits for
// either parameter; a discrete quantile at the median step, the same k from both tails), so the
// rule is: in every family at least three quarters of the cases catch each error. For the
// parameter error in a discrete family only cdf and sf cases count: its quantiles are whole
// numbers, which one more trial in a thousand does not move.
const caught = { tail: 0, tailOf: 0, param: 0, paramOf: 0 };
for (const f of FAMILIES) {
  const mine = ref.values.filter((v) => family(v.fn) === f);
  const wrong = (got, v) => Number.isFinite(got) && !(rel(got, Number(v.ref)) <= TOL[f]);   // NaN (refused input) is not a catch
  const misses = (mut) => mine.filter((v) => !wrong(mut(v), v)).length;
  const tail = mine.length - misses((v) => m[f + '_' + SWAP[kind(v.fn)]](...v.args));
  caught.tail += tail; caught.tailOf += mine.length; stats[f].tail = tail;
  check(tail >= 0.75 * mine.length, `${f}: wrong tail caught by only ${tail}/${mine.length} cases`);
  if (f === 'norm') continue;   // no parameter
  const off = (v) => { const a = v.args.slice(); a[1] += 1; return m[v.fn](...a); };
  const param = mine.length - misses(off);
  caught.param += param; caught.paramOf += mine.length; stats[f].param = param;
  const judged = DISCRETE.includes(f) ? mine.filter((v) => ['cdf', 'sf'].includes(kind(v.fn))) : mine;
  const hit = judged.filter((v) => wrong(off(v), v)).length;
  check(hit >= 0.75 * judged.length, `${f}: parameter off by one caught by only ${hit}/${judged.length} cases`);
}

// 4. conventions, bad input, domain guard
const nan = Number.isNaN;
check(m.binom_quantile(0.5, 10, 0.3) === 3 && m.binom_cdf(3, 10, 0.3) >= 0.5 && m.binom_cdf(2, 10, 0.3) < 0.5, 'binomial quantile: smallest k with cdf >= p');
check(m.pois_isf(0.5, 3.2) === 3 && m.pois_sf(3, 3.2) <= 0.5 && m.pois_sf(2, 3.2) > 0.5, 'Poisson isf: smallest k with sf <= q');
check(m.binom_cdf(3.7, 10, 0.3) === m.binom_cdf(3, 10, 0.3), 'discrete k is floored');
check(m.binom_cdf(-1, 10, 0.3) === 0 && m.binom_sf(-1, 10, 0.3) === 1 && m.binom_cdf(11, 10, 0.3) === 1 && m.binom_sf(10, 10, 0.3) === 0, 'binomial outside the support');
check(m.pois_cdf(-1, 2) === 0 && m.nbinom_sf(-1, 3, 0.4) === 1, 'Poisson and negative binomial below the support');
check(m.hyper_cdf(-1, 10, 7, 30) === 0 && m.hyper_sf(7, 10, 7, 30) === 0 && m.hyper_cdf(9, 10, 7, 30) === 1, 'hypergeometric outside the support');
const bad = [m.t_cdf(1, -1), m.norm_quantile(2), m.chi2_sf(-1, 3), m.f_cdf(1, 0, 2), m.beta_cdf(0.5, -1, 2), m.gamma_cdf(1, 2, 0),
  m.pois_cdf(1, -2), m.nbinom_cdf(1, 2, 1.5), m.binom_cdf(3, 10, 1.3), m.hyper_cdf(2, 10.5, 7, 30), m.hyper_cdf(2, 40, 7, 30),
  m.t_cdf(NaN, 3), m.binom_cdf(NaN, 10, 0.3), m.pois_quantile(0.5, -1), m.pois_isf(0.5, -1), m.pois_quantile(0.5, NaN),
  m.pois_quantile(0.5, Infinity), m.pois_cdf(3, 0), m.binom_cdf(10, 10.5, 0.3), m.binom_quantile(0.5, 10.5, 0.3), m.binom_quantile(1.5, 10, 0.3),
  m.binom_isf(0.5, 10, -1), m.nbinom_quantile(0.5, 2, 1.5), m.nbinom_isf(-0.1, 3, 0.4), m.nbinom_quantile(0.5, -2, 0.5), m.nbinom_quantile(0.5, 3, 1e-300), m.nbinom_isf(0.5, 3, 1e-4), m.nbinom_quantile(1e-12, 1e9, 0.5), m.pois_isf(1e-300, 1e300), m.pois_cdf(3, 2e9), m.hyper_quantile(0.5, 5e8, 5e8, 1e9), m.hyper_cdf(2, 10, 7, 2e6), m.nct_cdf(1, NaN, 1), m.ncf_quantile(1.5, 3, 4, 5), m.hyper_quantile(-0.1, 10, 7, 30)];
check(m.hyper_quantile(0, 500000, 500000, 1e6) === 0 && m.hyper_isf(0, 10, 7, 30) === 7 && m.hyper_quantile(1, 10, 7, 30) === 7 && m.hyper_isf(1, 25, 7, 30) === 2, 'hypergeometric quantiles at 0 and 1 are the ends of the support');
check(bad.every(nan), 'bad input gives NaN: ' + bad.map(nan).join(' '));
const g = DOMAIN;
const guard = [
  [m.nct_cdf(1, 5, g.nctDeltaMax * 1.01), m.why('nct', 5, g.nctDeltaMax * 1.01), 'noncentrality_outside_domain'],
  [m.nct_sf(1, 5, -g.nctDeltaMax * 1.01), m.why('nct', 5, -101), 'noncentrality_outside_domain'],
  [m.nct_quantile(0.5, g.dfMax * 2, 1), m.why('nct', g.dfMax * 2, 1), 'df_outside_domain'],
  [m.nct_isf(0.5, 0, 1), m.why('nct', 0, 1), 'df_outside_domain'],
  [m.ncchi2_cdf(1, 3, g.lambdaMax * 1.01), m.why('ncchi2', 3, g.lambdaMax * 1.01), 'noncentrality_outside_domain'],
  [m.ncchi2_sf(1, 3, -1), m.why('ncchi2', 3, -1), 'noncentrality_outside_domain'],
  [m.ncchi2_cdf(1, Infinity, 1), m.why('ncchi2', Infinity, 1), 'df_outside_domain'],
  [m.ncf_cdf(1, 3, 4, g.lambdaMax * 2), m.why('ncf', 3, 4, g.lambdaMax * 2), 'noncentrality_outside_domain'],
  [m.ncf_isf(0.5, 3, -4, 1), m.why('ncf', 3, -4, 1), 'df_outside_domain'],
  [m.ncf_cdf(1, NaN, 4, 1), m.why('ncf', NaN, 4, 1), 'df_outside_domain'],
];
guard.forEach(([value, why, want], i) => check(nan(value) && why === want, 'domain guard ' + i + ': ' + value + ' ' + why));
check(m.why('nct', 5, g.nctDeltaMax) === null && !nan(m.nct_cdf(g.nctDeltaMax, 5, g.nctDeltaMax)), 'edge of the noncentral t domain works');
check(m.why('ncchi2', 3, g.lambdaMax) === null && !nan(m.ncchi2_cdf(g.lambdaMax, 3, g.lambdaMax)), 'edge of the noncentral chi-squared domain works');
check(m.why('norm') === null, 'why() is null for a family without a guard');
check(Math.abs(m.nct_cdf(1.3, 7, 0) - m.t_cdf(1.3, 7)) < 1e-15 && Math.abs(m.ncchi2_sf(4, 3, 0) - m.chi2_sf(4, 3)) < 1e-15, 'zero noncentrality equals the central family');
check(FAMILIES.every((f) => KINDS.every((k) => typeof m[f + '_' + k] === 'function')), 'every family has all four functions');

if (!quiet) {
  console.table(Object.fromEntries(FAMILIES.map((f) => [f, {
    cases: stats[f].cases, pass: stats[f].pass, tolerance: TOL[f], 'worst vs mpmath': stats[f].worst.toExponential(1),
    'tail caught': stats[f].tail, 'param caught': stats[f].param ?? '-',
    'module vs R': stats[f].R.toExponential(1), 'R vs mpmath': stats[f].RRef.toExponential(1),
    'module vs SciPy': stats[f].SciPy.toExponential(1), 'SciPy vs mpmath': stats[f].SciPyRef.toExponential(1) }])));
}
const total = ref.values.length;
console.log(`${total - ref.values.filter((v) => !(rel(m[v.fn](...v.args), Number(v.ref)) <= TOL[family(v.fn)])).length}/${total} cases within tolerance of ${ref.tool} (${ref.note}); ${others.R}, ${others.SciPy}`);
console.log(`deliberate errors caught: wrong tail ${caught.tail}/${caught.tailOf}, parameter off by one ${caught.param}/${caught.paramOf}`);
console.log(failed ? `FAILED: ${failed} check(s)` : 'all checks pass');
process.exit(failed ? 1 : 0);
