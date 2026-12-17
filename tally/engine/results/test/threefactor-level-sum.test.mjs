// engine-fix-1 job H (item 13 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
// A level labelled "sum" was read as the internal "sum-to-zero coding" flag, so the simple effect at B = "sum" came
// out as the effect averaged over B. R 4.3.3 glm (item13-threefactor.R.out.txt): simple odds ratio trt vs ctl at
// B = sum 6.3968253968, at B = mean 0.7333333333; the averaged odds ratio over B is 2.1658728705.
// A rule that always holds is tested too: renaming a level changes no number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../threefactor.mjs';
const T = await load();
const d = JSON.parse(readFileSync(new URL('../../../docs/jobs/engine-confirm-1/item13-data.json', import.meta.url), 'utf8'));
const rel = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${what}: got ${got}, want ${want}`);
const run = (A, B, control) => T.logit3({ A, B, y: d.y }, { response: 'y', factor: 'A', by: 'B', control, eachLevel: true });
const at = (r, level) => r.effect.contrasts.find(e => e.at.B === level);

test('item 13: by-level named "sum": the simple odds ratio there is 6.3968 (R glm), not the averaged 2.1659', () => {
  const r = run(d.A, d.B, 'ctl');
  assert.equal(r.ok, true);
  rel(at(r, 'sum').estimate, 6.3968253968, 1e-8, 'OR at B = sum');
  rel(at(r, 'mean').estimate, 0.7333333333, 1e-8, 'OR at B = mean');
});
test('item 13: renaming the level "sum" to "total" changes no number', () => {
  const a = run(d.A, d.B, 'ctl'), b = run(d.A, d.B.map(v => (v === 'sum' ? 'total' : v)), 'ctl');
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  for (const [x, y] of [[at(a, 'sum'), at(b, 'total')], [at(a, 'mean'), at(b, 'mean')]]) {
    rel(x.estimate, y.estimate, 1e-10, 'estimate'); rel(x.p, y.p, 1e-8, 'p');
  }
});
test('item 13: a control level of the factor itself named "sum" is still the reference (same odds ratios, R glm)', () => {
  const r = run(d.A.map(v => (v === 'ctl' ? 'sum' : v)), d.B.map(v => (v === 'sum' ? 'total' : v)), 'sum');
  assert.equal(r.ok, true);
  rel(at(r, 'total').estimate, 6.3968253968, 1e-8, 'OR at B = total');
  rel(at(r, 'mean').estimate, 0.7333333333, 1e-8, 'OR at B = mean');
  const both = run(d.A.map(v => (v === 'ctl' ? 'sum' : v)), d.B, 'sum');
  assert.equal(both.ok, true);
  rel(at(both, 'sum').estimate, 6.3968253968, 1e-8, 'OR at B = sum, control "sum"');
});
