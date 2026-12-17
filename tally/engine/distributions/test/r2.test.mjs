// R cross-check grid 2 for tally/engine/distributions: far tails (p down to 1e-300), noncentral t, F
// and chi-squared, and the f_isf subnormal case. Run: node --test test/r2.test.mjs
// References: r2_reference.json (R 4.6.2, make_r2_reference.R). Where Tally and R differ by more than
// the family tolerance, r2_referee.json (mpmath, 60 digits, make_r2_referee.py) decides: R itself is
// approximate in places (pnt to about 1e-12 absolute, pnbeta 1e-9 absolute, qf/qbeta/qgamma return 0
// and noncentral qt returns Inf in far tails, and R warns on some cells, marked rWarn).
// Agreement test: every cell agrees with R, or with mpmath where R is out, except the cells pinned in
// known_differences.json, each classed tally-fault (Tally off from mpmath), r-fault (no mpmath value;
// R gives an infinite or failed quantile, so R is wrong; Tally's value is unchecked) or unrefereed (no
// mpmath value: mpmath over 120 s, or its integral and series disagree). referee_3.json (make_referee_3.py,
// mpmath 60 digits, two independent integrals or series per cell agreeing to 1e-25) settles the 15 cells
// that were unrefereed: there r-fault means R is off and Tally agrees with mpmath (checked, last test).
// A pinned cell that starts to
// agree, or a new differing cell, fails: update the list (node test/r2.test.mjs --write-known prints it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../module/tally_dist.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r2_reference.json'), 'utf8'));
const referee = new Map(JSON.parse(readFileSync(here('r2_referee.json'), 'utf8')).values.map((v) => [v.fn + ':' + v.args.join(','), v]));
const referee3 = JSON.parse(readFileSync(here('referee_3.json'), 'utf8')).values;
const r3keys = new Set(referee3.map((v) => v.fn + ':' + v.args.join(',')));
for (const v of referee3) referee.set(v.fn + ':' + v.args.join(','), v);
const m = await load();
const num = (v) => (typeof v === 'string' ? Number(v.replace('Inf', 'Infinity')) : v);
// The tolerances of dist.test.mjs (against mpmath), used for R and for the referee alike.
const TOL = { beta: 1e-12, nct: 1e-11, ncf: 1e-12 };
const tol = (fn) => TOL[fn.split('_')[0]] ?? 1e-13;
const rel = (g, w) => (g === w || (Number.isNaN(g) && Number.isNaN(w)) ? 0 : Math.abs(g - w) / Math.abs(w));
const ok = (g, w, t) => rel(g, w) <= t;

const known = JSON.parse(readFileSync(here('known_differences.json'), 'utf8'));
const agree = [], viaReferee = [], differ = [];
for (const c of ref.values) {
  const args = c.args.map(num), g = m[c.fn](...args), r = num(c.r), t = tol(c.fn), label = `${c.fn}(${args.join(', ')})`;
  if (ok(g, r, t)) { agree.push(label); continue; }
  const v = referee.get(c.fn + ':' + args.join(','));
  const key = c.fn + ':' + args.join(',');
  if (!v || v.mp === null) { differ.push({ key, cls: Number.isFinite(r) && Math.abs(r) < 1e150 ? 'unrefereed' : 'r-fault', s: `${label}: Tally ${g}, R ${r}${c.rWarn ? ' (R warned)' : ''}; no mpmath value (${v ? v.note : 'cell not refereed'})` }); continue; }
  const truth = Number(v.mp); // the correctly rounded double: 0 or Infinity when the true value is out of range
  if (ok(g, truth, t) && r3keys.has(key)) differ.push({ key, cls: 'r-fault', s: `${label}: Tally ${g} agrees with mpmath ${v.mp} (referee 3); R ${r} off by ${rel(r, truth).toExponential(1)}` });
  else if (ok(g, truth, t)) viaReferee.push(`${label}: Tally ${g}, mpmath ${v.mp}, R ${r} (R off by ${rel(r, truth).toExponential(1)}${c.rWarn ? ', R warned' : ''})`);
  else differ.push({ key, cls: 'tally-fault', s: `${label}: Tally ${g}, mpmath ${v.mp}, R ${r}; Tally off by ${rel(g, truth).toExponential(1)}` });
}

if (process.argv.includes('--write-known')) console.log(JSON.stringify(Object.fromEntries(differ.map((d) => [d.key, d.cls])), null, 0).replace(/,"/g, ',\n"'));
const differs = new Map(differ.map((d) => [d.key, d]));
test(`R grid 2: ${agree.length} cells agree with R, ${viaReferee.length} with mpmath where R is out`, (t) => {
  for (const s of viaReferee) t.diagnostic(s);
  assert.equal(agree.length + viaReferee.length + differ.length, ref.values.length);
  assert.ok(agree.length + viaReferee.length > 1200);
});
test('R grid 2: every cell not pinned agrees with R or mpmath', () => {
  const fresh = differ.filter((d) => !(d.key in known)).map((d) => `${d.cls}: ${d.s}`);
  assert.deepEqual(fresh, [], 'cells that differ and are not in known_differences.json');
});
const counts = {};
for (const cls of Object.values(known)) counts[cls] = (counts[cls] ?? 0) + 1;
test(`R grid 2: ${Object.keys(known).length} pinned cells still differ, class unchanged (${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(', ')})`, (t) => {
  for (const d of differ) t.diagnostic(`${d.cls}: ${d.s}`);
  const moved = Object.entries(known).filter(([k, cls]) => differs.get(k)?.cls !== cls)
    .map(([k, cls]) => `${k}: pinned ${cls}, now ${differs.get(k)?.cls ?? 'agrees'} (update known_differences.json)`);
  assert.deepEqual(moved, []);
});
test(`referee 3: each of its ${referee3.length} cells is pinned by what the referee says (Tally within tolerance: r-fault, else tally-fault)`, () => {
  assert.equal(referee3.length, 15);
  const wrong = [];
  for (const v of referee3) {
    const key = v.fn + ':' + v.args.join(','), g = m[v.fn](...v.args), truth = Number(v.mp);
    const want = ok(g, truth, tol(v.fn)) ? 'r-fault' : 'tally-fault';
    // A tally-fault line may be removed once Tally is fixed, if R then agrees (the cell drops out of differ).
    if (key in known ? known[key] !== want : want === 'tally-fault' || differs.has(key)) wrong.push(`${key}: pinned ${known[key] ?? 'nothing'}, referee says ${want} (Tally ${g}, mpmath ${v.mp})`);
  }
  assert.deepEqual(wrong, []);
});
test('f_isf(1e-308, 2, 2) is 1e308 (OPEN-ITEMS subnormal case)', { todo: 'reported: Tally gives NaN' }, () => {
  assert.ok(ok(m.f_isf(1e-308, 2, 2), 1e308, 1e-13), `got ${m.f_isf(1e-308, 2, 2)}`);
});
