// Third edge round of the distributions module (19 November 2026): the 11 cells R checks 2 pinned as
// Tally faults, and sweeps around each fix. Run: node test/edge3.test.mjs (exit code 0 = all pass;
// --quiet for the summary only; reads files, writes none; a path to another .wasm runs the same cases).
// Every case in edge3_reference.json (mpmath at 60 digits, make_edge3_reference.py) within 1e-13
// relative: chi-squared with large df, noncentral chi-squared lower and upper far tails and far
// quantiles, noncentral F lower tail at tiny x and its far lower quantile, beta_isf whose answer is 0.
import { readFile } from 'node:fs/promises';
import { load } from '../module/tally_dist.mjs';
const ref = JSON.parse(await readFile(new URL('./edge3_reference.json', import.meta.url), 'utf8'));
const other = process.argv.slice(2).find((a) => a.endsWith('.wasm'));
const m = await load(other ? await readFile(other) : undefined);
const quiet = process.argv.includes('--quiet');
let failed = 0, checks = 0;
const check = (ok, label) => { checks++; if (!ok) { failed++; if (!quiet || failed <= 5) console.log('FAIL', label); } };
const rel = (got, want) => (got === want ? 0 : Math.abs(got - want) / Math.abs(want));
const TOL = 1e-13, groups = {};
for (const c of ref.cases) {
  const want = Number(c.ref), got = m[c.fn](...c.args), e0 = rel(got, want), e = Number.isNaN(e0) ? Infinity : e0;
  const g = (groups[c.group] ??= { cases: 0, pass: 0, worst: 0, at: '' });
  g.cases++;
  if (e <= TOL) g.pass++;
  if (!(e <= g.worst)) { g.worst = e; g.at = `${c.fn}(${c.args.join(', ')})`; }
  check(e <= TOL, `${c.fn}(${c.args.join(', ')}) = ${got}, mpmath ${c.ref}, relative error ${e.toExponential(2)} (${c.group})`);
}
// the noncentral far-tail paths take the Poisson mixture: time a heavy case (lambda at its 1e4 limit)
const t0 = performance.now(); const q = m.ncchi2_isf(1e-300, 4, 1e4), ms = performance.now() - t0;
check(Number.isFinite(q) && rel(m.ncchi2_sf(q, 4, 1e4), 1e-300) < 1e-12 && ms < 2000, `ncchi2_isf(1e-300, 4, 1e4) = ${q} round trip, ${ms.toFixed(0)} ms`);
let all = 0, pass = 0;
for (const [k, g] of Object.entries(groups)) {
  all += g.cases; pass += g.pass;
  if (!quiet) console.log(`${k}: ${g.pass}/${g.cases}, worst ${g.worst.toExponential(1)} at ${g.at}`);
}
console.log(`${pass}/${all} third-round edge cases within 1e-13 of ${ref.tool}; ${checks} checks in all`);
console.log(failed ? `${failed} checks FAIL` : 'all checks pass');
process.exit(failed ? 1 : 0);
