// The few-cluster rule of sv.cox (`cluster.small`: score-space CR2, Bell-McCaffrey df, HTZ joint
// test; QUESTIONS.md 19 November 2026). The stored null simulation (fewcluster-sim.json, made by
// fewcluster-sim.mjs) is re-run for one cell from its seed, and its table is checked: the rule
// against the old values and against 0.05 within Monte Carlo error where the rule gives answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine, cell, dataset } from './fewcluster-sim.mjs';

const SIM = JSON.parse(readFileSync(new URL('fewcluster-sim.json', import.meta.url), 'utf8'));
const { sv, dist } = await engine();
const rate = (k, n) => (n ? k / n : NaN);

test('stored simulation: one cell re-run from its seed gives the stored counts', () => {
  const c = SIM.cells.find((x) => x.setting === 'frailty' && x.design === 'vial' && x.q === 2 && x.G === 10);
  assert.deepEqual(cell(sv, dist, c.setting, c.design, c.q, c.G, c.reps, c.seed), c);
});

test('stored simulation: unconditional size of the rule (a refusal is no rejection) at most 0.055; old values far above', () => {
  assert.equal(SIM.cells.length, 84);
  for (const c of SIM.cells) {
    const id = `${c.setting} ${c.design} q${c.q} G${c.G}`;
    assert.ok(rate(c.coefReject, c.reps) <= 0.055, `${id} coefficient ${rate(c.coefReject, c.reps)}`);
    assert.ok(rate(c.jointReject, c.reps) <= 0.055, `${id} joint ${rate(c.jointReject, c.reps)}`);
  }
  const worstOld = Math.max(...SIM.cells.map((c) => rate(c.oldT, c.fits))), worstChi = Math.max(...SIM.cells.map((c) => rate(c.oldChi2, c.oldChi2Tests)));
  assert.ok(worstOld > 0.6 && worstChi > 0.99, `old t(G-1) ${worstOld}, chi-squared ${worstChi}`);
});

test('stored simulation: conditional size wherever the rule answers (30 tests or more), and no answers with 1 or 2 vials per level', () => {
  let answered = 0, within = 0;
  for (const c of SIM.cells) {
    const id = `${c.setting} ${c.design} q${c.q} G${c.G}`;
    if (c.jointTests >= 30) assert.ok(rate(c.jointReject, c.jointTests) <= 0.055, `${id} joint ${rate(c.jointReject, c.jointTests)}`);
    if (c.design === 'vial' && c.q > 1 && c.G <= (c.q + 1) * 2) { assert.equal(c.coefTests, 0, id); continue; } // each level held by 1 or 2 vials
    if (c.coefTests < 30) continue;
    answered++;
    const r = rate(c.coefReject, c.coefTests), se = Math.sqrt(0.05 * 0.95 / c.coefTests);
    if (Math.abs(r - 0.05) <= 2.576 * se) within++;
    assert.ok(r >= 0.02 && r <= 0.055, `${id}: ${r}`); // stored: 0.026 to 0.0505 with the risk-set centring term (before it: 0.038 to 0.080)
    assert.ok(r <= rate(c.oldT, c.fits) + 2.576 * se, `${id}: rule ${r} above old ${rate(c.oldT, c.fits)}`);
  }
  assert.equal(answered, 68); assert.equal(within, 27); // stored: 27 of 68 within 99 % MC limits of 0.05, the rest below it (conservative); before the term 54 of 74, the rest above
});

const u = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
test('a treatment level held by one vial: effective df under 3, no P, limits or joint test; the old values only as information', () => {
  const f = sv.cox(dataset(u, { theta: 0.5, end: 40, sizes: [10, 10] }, 'vial', 3, 5)), s = f.cluster.small;
  assert.equal(f.ok, true); assert.equal(s.ok, true);
  assert.ok(s.df.every((d) => d < 3), `df ${s.df}`);
  assert.deepEqual(s.p, [null, null, null]); assert.deepEqual(s.upper, [null, null, null]); assert.equal(s.wald.ok, false);
  assert.equal(f.cluster.scaled.ok, true); assert.equal(f.cluster.scaled.information, true); // superseded even where the rule refuses
});

test('a cluster that alone fixes a coefficient (leverage 1, linear case: a cluster dummy) is refused', () => {
  // y = a + b x with x = 1 only in cluster 0: X_0'X_0 (X'X)^-1 has an eigenvalue of 1
  const rows = [[1, 0], [1, 0], [1, 0], [1, 0], [1, 1], [1, 1], [1, 0], [1, 0]], cl = [1, 1, 2, 2, 0, 0, 3, 3];
  const XtX = [[0, 0], [0, 0]]; rows.forEach((x) => { for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) XtX[a][b] += x[a] * x[b]; });
  const det = XtX[0][0] * XtX[1][1] - XtX[0][1] ** 2, cov = [[XtX[1][1] / det, -XtX[0][1] / det], [-XtX[0][1] / det, XtX[0][0] / det]];
  const shares = [0, 1, 2, 3].map((g) => { const O = [[0, 0], [0, 0]]; rows.forEach((x, i) => { if (cl[i] === g) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) O[a][b] += x[a] * x[b]; }); return O; });
  assert.deepEqual(sv.cr2Parts({ shares, cov, sums: shares.map(() => [0.1, 0.2]), beta: [1, 1] }), { ok: false, reason: 'cluster-leverage-one' });
});

test('below 5 clusters the rule is refused like every robust value', () => {
  const f = sv.cox(dataset(u, { theta: 0.5, end: 40, sizes: [10, 10] }, 'mixed', 1, 4));
  assert.deepEqual(f.cluster.small, { ok: false, reason: 'too-few-clusters', minimum: 5 });
});

test('fewer than 3 effective df: no P or limits for that coefficient; under 8: warned; old scaled values marked information', () => {
  let seen = { refused: false, warned: false };
  for (let k = 0; k < 40 && !(seen.refused && seen.warned); k++) {
    const f = sv.cox(dataset(u, { theta: 0.5, end: 40, sizes: [10, 10] }, 'vial', 2, 8));
    const s = f.cluster.small; if (!s.ok) continue;
    assert.equal(f.cluster.scaled.information, true);
    s.df.forEach((df, a) => {
      if (df < 3) { seen.refused = true; assert.equal(s.p[a], null); assert.equal(s.lower[a], null); assert.equal(s.reason[a], 'too-few-effective-clusters'); }
      else { assert.ok(s.p[a] > 0 && s.p[a] <= 1); assert.equal(s.reason[a], null); near(s.p[a], dist.tTwoSided(f.coefficients[a] / s.se[a], df)); }
    });
    if (s.df.some((d, a) => s.p[a] != null && Math.min(d, s.designDf[a]) < 8)) { seen.warned = true; assert.ok(s.warnings.includes('few-effective-clusters')); }
  }
  assert.ok(seen.refused && seen.warned);
});
function near(a, b, tol = 1e-12) { assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`); }
