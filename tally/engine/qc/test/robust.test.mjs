// Robust assigned values (ISO 13528:2022 algorithm A, u(x_pt) = 1.25 s*/sqrt(p)) and robust scores.
// References: refs-robust.json (make_refs_robust.R, R 4.3.3, metRology 0.9.29.2 algA; synthetic data from fixed seeds).
// metRology is independent for constants 'exact'; the default 'iso' constants are checked against a direct solve of the
// fixed-point equations by nested uniroot (no iteration, no shared code); the ISO stop rule only against a second
// implementation written by hand in the same R script (same author).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { algorithmA, robustProficiency, createQc } from '../index.mjs';

const R = JSON.parse(readFileSync(new URL('refs-robust.json', import.meta.url), 'utf8')).cases;
let compared = 0;
const near = (got, want, tol, label) => { compared++; assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${label}: got ${got}, expected ${want}`); };

test('algorithm A, exact constants, against metRology::algA (independent) at 1e-8', () => {
  for (const [n, c] of Object.entries(R)) {
    const a = algorithmA(c.x, { constants: 'exact' });
    assert.ok(a.converged, n);
    near(a.xRobust, c.metrology.mu, 1e-8, `${n} x*`); near(a.sRobust, c.metrology.s, 1e-8, `${n} s*`);
  }
});

test('algorithm A, ISO printed constants, against a direct fixed-point solve by nested uniroot (independent) at 1e-8', () => {
  for (const [n, c] of Object.entries(R)) {
    const a = algorithmA(c.x);
    near(a.xRobust, c.fixed.x, 1e-8, `${n} x*`); near(a.sRobust, c.fixed.s, 1e-8, `${n} s*`);
  }
});

test('algorithm A, ISO printed constants, both stop rules, against the hand R implementation (second implementation)', () => {
  for (const [n, c] of Object.entries(R)) {
    const a = algorithmA(c.x);
    near(a.xRobust, c.iso.x, 1e-10, `${n} x*`); near(a.sRobust, c.iso.s, 1e-10, `${n} s*`);
    near(a.uXpt, c.u, 1e-10, `${n} u(xpt)`);
    const b = algorithmA(c.x, { stop: 'iso' });
    near(b.xRobust, c.isoStop.x, 1e-12, `${n} iso-stop x*`); near(b.sRobust, c.isoStop.s, 1e-12, `${n} iso-stop s*`);
    assert.equal(b.iterations, c.isoStop.it, `${n} iterations`);
    // the ISO stop is a coarse rule: it can stop a few per cent from the fixed point, so only a loose check here
    assert.ok(Math.abs(b.sRobust - a.sRobust) < 0.05 * a.sRobust, n);
  }
});

test('robust scores: x_pt = x*, s_pt = s*, u_pt = 1.25 s*/sqrt(p), U_pt = 2 u_pt, against R formulas', () => {
  for (const [n, c] of Object.entries(R)) {
    const r = robustProficiency(c.x.map((x, i) => ({ id: i, x, u: 0.3, U: 0.6 })));
    assert.equal(r.assigned.sptSource, 'robust');
    r.rows.forEach((row, i) => {
      near(row.z, c.z[i], 1e-9, `${n} z ${i}`); near(row.zPrime, c.zPrime[i], 1e-9, `${n} z' ${i}`);
      near(row.zeta, c.zeta[i], 1e-9, `${n} zeta ${i}`); near(row.en, c.en[i], 1e-9, `${n} En ${i}`);
    });
    assert.equal(r.zPrimeRule, 1.25 / Math.sqrt(c.x.length) > 0.3, `${n} z' rule`);
  }
});

test('hand checks: invariance, bounds, given s_pt, warnings, errors', () => {
  const x = R.outliers20.x, a = algorithmA(x);
  const b = algorithmA(x.map(v => 3 * v + 7));
  near(b.xRobust, 3 * a.xRobust + 7, 1e-12, 'affine x*'); near(b.sRobust, 3 * a.sRobust, 1e-12, 'affine s*');
  const c = algorithmA([...x].reverse()); near(c.xRobust, a.xRobust, 1e-14, 'order');
  // one gross outlier is clamped, so x* stays near the bulk
  const d = algorithmA([...x.slice(0, 19), 1e6]); assert.ok(Math.abs(d.xRobust - a.xRobust) < a.sRobust, 'outlier resistance');
  const g = robustProficiency(x.map(v => ({ x: v })), { spt: 0.5 });
  assert.equal(g.spt, 0.5); assert.equal(g.assigned.sptSource, 'given'); assert.equal(g.zPrimeRule, g.uPt > 0.15);
  assert.deepEqual(algorithmA(R.small6.x).warnings, ['few_participants']);
  assert.ok(algorithmA(x, { maxIter: 1 }).warnings.includes('not_converged'));
  assert.equal(algorithmA([1, 1, 1, 2]).error, 'scale_zero');
  assert.equal(algorithmA([1.7e308, -1.7e308, 1.6e308, -1.6e308, 0]).error, 'overflow');
  const div = [1e300, -1e300, 0, 1, 2]; // 40 % gross outliers: s* grows without settling
  assert.ok(algorithmA(div).warnings.includes('not_converged'));
  assert.equal(robustProficiency(div.map(v => ({ x: v }))).error, 'not_converged');
  assert.equal(algorithmA([1, 2]).error, 'input_invalid');
  assert.equal(algorithmA([1, 2, NaN]).error, 'input_invalid');
  assert.equal(algorithmA(x, { stop: 'x' }).error, 'option_invalid');
  assert.equal(algorithmA(x, { constants: 'toString' }).error, 'option_invalid');
  assert.equal(robustProficiency([{ x: 1 }, null]).error, 'participant_invalid');
  assert.equal(robustProficiency(x.map(v => ({ x: v })), { k: 0 }).error, 'option_invalid');
});

test('En boundary: |En| = 1 is satisfactory (ISO/IEC 17043:2023 B.4.1.3: <= 1.0 acceptable, > 1.0 action)', async () => {
  const { proficiencyScores } = await import('../index.mjs');
  const r = proficiencyScores(10, 1, [{ x: 13, U: 3 }, { x: 13.0001, U: 3 }]);
  assert.equal(r.rows[0].en, 1); assert.equal(r.rows[0].enBand, 'satisfactory'); assert.equal(r.rows[1].enBand, 'unsatisfactory');
  assert.equal(typeof createQc, 'function');
});

test.after(() => console.log(`values compared against references: ${compared}`));
