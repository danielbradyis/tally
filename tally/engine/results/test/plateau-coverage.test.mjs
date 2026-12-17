// Batch 5, step 6 (a) (25 Nov 2026): a seeded coverage simulation of the intervals of the linear- and quadratic-plateau
// fits (fits.mjs plateau, plateauCorner). The question asked: are the join point's ("corner's") standard errors on
// the cautious side, so that a 95% interval covers the true value at least 95% of the time?
//
// FINDING (reported to the manager; no warning was worded to fit it):
//   1. Ordinary fits (the join point lies between measured x): the stated 95% interval of the JOIN POINT covers the
//      true join point LESS often than 95% in the designs run below at SD 1 or more (0.866, 0.880, 0.897; floor 0.935).
//      The slope b of the linear model falls short too (0.896 and 0.918).
//      It is approximate and NOT on the cautious side. The test of that claim below is kept, marked `todo`, and fails.
//      Since review 1 (row 2) every ordinary fit carries join_interval_approximate_often_too_narrow, and the linear
//      model slope_interval_approximate_often_too_narrow as well; a better interval (profile likelihood) is a later job.
//   2. Join on a measured x (plateauCorner): the join point has no standard error and no interval at all, so nothing
//      is claimed for it. The intervals of a, b and the plateau (the larger of the two one-sided standard errors)
//      cover the truth at least as often as stated when the true join is on a measured x. That holds and is asserted.
// Data: y = a + b min(x, c) + noise (linear) or the quadratic plateau with the same a, b and join point c; a = 2,
// b = 1.5; normal noise by Box-Muller from Tally's seeded generator (../../resampling/rng.mjs), seed 20261125.
// Coverage is counted over the fits that state an interval; "within simulation error" = 3 standard errors of a
// proportion at the stated level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../fits.mjs';
import { createRng } from '../../resampling/rng.mjs';

const F = await load();
const SEED = 20261125, LEVEL = 0.95, A = 2, B = 1.5;
const normal = rng => { let u; do { u = rng.uniform(); } while (u === 0); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.uniform()); };
const inside = (w, t) => Array.isArray(w) && w[0] <= t && t <= w[1];
const floor = n => LEVEL - 3 * Math.sqrt(LEVEL * (1 - LEVEL) / n);

// -> counts over `runs` data sets: ordinary fits and fits with the join on a measured x, apart
function simulate({ model, levels, reps, c, sigma, runs, stream }) {
  const rng = createRng(SEED, stream), q = -B / (2 * c);
  const mean = x => (model === 'linear' ? A + B * Math.min(x, c) : x < c ? A + B * x + q * x * x : A - B * B / (4 * q));
  const plateau = mean(Number.MAX_VALUE);
  const out = { refused: 0, ordinary: { n: 0, join: 0, a: 0, b: 0, plateau: 0 }, onMeasuredX: { n: 0, joinHasInterval: 0, a: 0, b: 0, plateau: 0 } };
  for (let r = 0; r < runs; r++) {
    const x = [], y = [];
    for (const v of levels) for (let k = 0; k < reps; k++) { x.push(v); y.push(mean(v) + sigma * normal(rng)); }
    const f = F.plateau({ x, y }, { model, level: LEVEL });
    if (!f.ok) { out.refused++; continue; }
    const g = f.joinAtMeasuredX ? out.onMeasuredX : out.ordinary;
    g.n++;
    if (f.joinAtMeasuredX) { if (f.derived.joinPoint.wald !== null || f.derived.joinPoint.se !== null) g.joinHasInterval++; }
    else if (inside(f.derived.joinPoint.wald, c)) g.join++;
    if (inside(f.parameters[0].wald, A)) g.a++;
    if (inside(f.parameters[1].wald, B)) g.b++;
    if (inside(f.derived.plateau.wald, plateau)) g.plateau++;
  }
  return out;
}
const L11 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], L6 = [0, 2, 4, 6, 8, 10];
const rate = (k, n) => (k / n).toFixed(3);

test('join on a measured x: no interval is stated for the join point; a, b and the plateau are covered at least as often as stated', t => {
  for (const [name, levels, reps, stream] of [['11 levels x 3', L11, 3, 1], ['6 levels x 4', L6, 4, 2]]) {
    const s = simulate({ model: 'linear', levels, reps, c: 6, sigma: 1, runs: 2000, stream }), g = s.onMeasuredX;
    t.diagnostic(`linear, ${name}, true join 6 (measured), SD 1: ${g.n} of 2000 fits join on a measured x; coverage a ${rate(g.a, g.n)}, b ${rate(g.b, g.n)}, plateau ${rate(g.plateau, g.n)}; floor ${floor(g.n).toFixed(3)}`);
    assert.ok(g.n >= 150, 'too few fits with the join on a measured x: ' + g.n);
    assert.equal(g.joinHasInterval, 0);
    for (const k of ['a', 'b', 'plateau']) assert.ok(g[k] / g.n >= floor(g.n), `${name} ${k}: ${rate(g[k], g.n)} below ${floor(g.n).toFixed(3)}`);
  }
});

// The claim the asked-for warning would have made. It is FALSE (see FINDING above), so no such warning was added to fits.mjs.
// Kept as written and marked todo so the failure stays visible; whoever corrects the interval removes the mark only.
const CLAIM_FALSE = 'FINDING batch 5: the join point interval covers less often than stated; no "cautious" warning may be added until this passes';
test('CLAIM (false at present): the stated 95% interval of the join point covers the true join point at least 95% of the time, within simulation error', { todo: CLAIM_FALSE }, t => {
  const rows = [];
  for (const [model, name, levels, reps, c, sigma, stream] of [['linear', '6 levels x 4', L6, 4, 5.5, 1, 3], ['linear', '11 levels x 3', L11, 3, 5.5, 1, 4], ['quadratic', '11 levels x 3', L11, 3, 6, 2, 5]]) {
    const s = simulate({ model, levels, reps, c, sigma, runs: 2000, stream }), g = s.ordinary;
    t.diagnostic(`${model}, ${name}, true join ${c}, SD ${sigma}: join point covered ${rate(g.join, g.n)} of ${g.n} ordinary fits (floor ${floor(g.n).toFixed(3)}); a ${rate(g.a, g.n)}, b ${rate(g.b, g.n)}, plateau ${rate(g.plateau, g.n)}; refused ${s.refused}`);
    rows.push({ model, name, cover: g.join / g.n, floor: floor(g.n) });
  }
  for (const r of rows) assert.ok(r.cover >= r.floor, `${r.model}, ${r.name}: join point covered ${r.cover.toFixed(3)}, below ${r.floor.toFixed(3)}`);
});

// The same finding as a plain test, so that the numbers cannot drift unnoticed: with little noise the interval is about
// right; with more noise it is clearly short. If this starts failing because coverage ROSE, the todo test above may pass.
test('the size of the shortfall is recorded (linear, true join 5.5): about right at SD 0.4 (11 levels x 3), clearly below 95% at SD 1 (6 levels x 4), join point and slope', t => {
  const low = simulate({ model: 'linear', levels: L11, reps: 3, c: 5.5, sigma: 0.4, runs: 2000, stream: 6 }).ordinary;
  const high = simulate({ model: 'linear', levels: L6, reps: 4, c: 5.5, sigma: 1, runs: 2000, stream: 3 }).ordinary;
  t.diagnostic(`SD 0.4: ${rate(low.join, low.n)} of ${low.n}; SD 1: ${rate(high.join, high.n)} of ${high.n}`);
  assert.ok(low.join / low.n >= floor(low.n), 'SD 0.4: ' + rate(low.join, low.n));
  assert.ok(high.join / high.n < floor(high.n), 'SD 1: ' + rate(high.join, high.n));
  // the slope b of the linear model: about right at SD 0.4, short at SD 1 (review 1, row 2)
  t.diagnostic(`slope b, SD 0.4: ${rate(low.b, low.n)} of ${low.n}; SD 1: ${rate(high.b, high.n)} of ${high.n}; floor ${floor(high.n).toFixed(3)}`);
  assert.ok(low.b / low.n >= floor(low.n), 'slope, SD 0.4: ' + rate(low.b, low.n));
  assert.ok(high.b / high.n < floor(high.n), 'slope, SD 1: ' + rate(high.b, high.n));
});

// ---------------------------------------------------------------- review 1, row 2: the warning
const JOIN = 'join_interval_approximate_often_too_narrow', SLOPE = 'slope_interval_approximate_often_too_narrow';
test('every ordinary plateau fit says its join point range is approximate and often too narrow (linear: the slope too); a fit with the join on a measured x states no range and carries neither', () => {
  const rng = createRng(SEED, 9);
  const seen = { linear: 0, quadratic: 0, onMeasuredX: 0 };
  for (let r = 0; r < 300; r++) for (const model of ['linear', 'quadratic']) {
    const c = 5.5, q = -B / (2 * c), x = [], y = [];
    for (const v of L11) for (let k = 0; k < 3; k++) { x.push(v); y.push((model === 'linear' ? A + B * Math.min(v, c) : v < c ? A + B * v + q * v * v : A - B * B / (4 * q)) + normal(rng)); }
    const f = F.plateau({ x, y }, { model });
    if (!f.ok) continue;
    if (f.joinAtMeasuredX) {
      seen.onMeasuredX++; assert.equal(f.derived.joinPoint.wald, null);
      assert.ok(!f.warnings.includes(JOIN) && !f.warnings.includes(SLOPE), 'join on a measured x: ' + f.warnings);
      assert.ok(!f.warnings.some(w => /cautious|conservative/.test(w)));
      continue;
    }
    seen[model]++;
    assert.ok(f.warnings.includes(JOIN), `${model}: ${f.warnings}`);
    assert.equal(f.warnings.includes(SLOPE), model === 'linear', `${model}: ${f.warnings}`);
    assert.ok(!f.warnings.some(w => /cautious|conservative/.test(w)));
  }
  assert.ok(seen.linear > 200 && seen.quadratic > 200 && seen.onMeasuredX >= 5, JSON.stringify(seen));
});
