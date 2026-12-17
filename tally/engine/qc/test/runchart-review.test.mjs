// Catalogue 22.6, permanent tests from review round 1 (tally/docs/jobs/partly-finish/d/REVIEW-22.6.md, 25 Nov 2026).
// Each test names the finding it pins. Run: node --test tally/engine/qc/test/runchart-review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../runchart.mjs';

const RC = await load();
const read = async f => JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/' + f, import.meta.url), 'utf8'));
const R = await read('refs-runchart-r.json'), PY = await read('refs-runchart-py.json');
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ': ' + a); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-300, `${m}: ${a} vs ${b}`); };

test('finding 1: subgroup means that are equal as decimals are ties (useful points and crossings match qicharts2)', () => {
  const t = R.tiedMeans, r = RC.runChart({ values: t.data.values, subgroups: t.data.subgroups });
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, t.qic['n.obs']);
  assert.deepEqual(r.points.map(p => p.value), [0.2, 0.2, 0.2, 0.5, 0.2, 0]); assert.equal(r.centre.value, 0.2);
  assert.equal(r.aboutCentre.useful, t.qic['n.useful']); assert.equal(r.aboutCentre.onCentre, 4); assert.equal(r.anhoj.crossings, t.qic['n.crossings']); assert.equal(r.anhoj.longestRun, t.qic['longest.run']);
  assert.deepEqual([r.upDown.n, r.upDown.tiesDropped, r.upDown.runs], [4, 2, 2]);
  // sibling: the median of an even-sized subgroup is an average too
  const med = RC.runChart({ values: [0.1, 0.3, 0.15, 0.25, 0.2, 0.2, 0.7, 0.9, 0.05, 0.35, 0, 0.1], subgroups: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6] }, { plot: 'median' });
  assert.deepEqual(med.points.map(p => p.value), [0.2, 0.2, 0.2, 0.8, 0.2, 0.05]); assert.equal(med.aboutCentre.useful, 2);
  // sibling: a given centre line equal to a mean
  const given = RC.runChart({ values: t.data.values, subgroups: t.data.subgroups }, { centre: 0.2 }); assert.equal(given.aboutCentre.onCentre, 4);
  // sibling: every mean equal as a decimal is no spread, whatever the rounding
  const flat = RC.runChart({ values: [0.1, 0.2, 0.3, 0.3, 0.2, 0.1, 0.2, 0.2, 0.2, 0.15, 0.2, 0.25], subgroups: [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4] });
  assert.deepEqual([flat.ok, flat.reason], [false, 'no_spread']);
  // values that are not grouped are never rounded: neighbours one unit in the last place apart stay different
  const raw = RC.runChart({ values: [0.1 + 0.2, 0.3, 0.1 + 0.2, 0.3, 0.5, 0.1] }); assert.equal(raw.upDown.tiesDropped, 0); assert.equal(raw.points[0].value, 0.30000000000000004);
  // very large values in one subgroup: the mean does not overflow
  const big = RC.runChart({ values: [1e308, 1e308, 5e307, 5e307, 9e307, 9e307, 1e307, 3e307], subgroups: [1, 1, 2, 2, 3, 3, 4, 4] }); assert.equal(big.ok, true, big.reason); assert.equal(big.points[0].value, 1e308);
});

test('round 2: a subgroup mean at the very top of the number range is not refused (rounding to 15 digits must not overflow)', () => {
  for (const plot of ['mean', 'median']) {
    const r = RC.runChart({ values: [Number.MAX_VALUE, Number.MAX_VALUE, 1, 2, 3, 4], subgroups: [1, 1, 2, 3, 4, 5] }, { plot });
    assert.equal(r.ok, true, plot + ' ' + r.reason); assert.equal(r.points[0].value, Number.MAX_VALUE); assert.equal(r.n, 5);
  }
});

test('finding 2: runs up and down with 2 or 3 points: the SD is the exact one and no normal p value is given', () => {
  for (const n of [2, 3, 4, 5, 6]) {   // exact mean and variance of the distribution for every small n
    const d = RC.upDownDistribution(n); let m = 0, v = 0;
    d.forEach((p, k) => { m += k * p; }); d.forEach((p, k) => { v += (k - m) ** 2 * p; });
    close(m, (2 * n - 1) / 3, 'mean ' + n, 1e-12);
    const expected = n === 2 ? 0 : n === 3 ? 2 / 9 : (16 * n - 29) / 90;
    assert.ok(Math.abs(v - expected) < 1e-12, `variance ${n}: ${v} vs ${expected}`);
  }
  const three = RC.runChart({ values: [1, 2, 3] }).upDown;
  close(three.sd, Math.sqrt(2 / 9), 'sd n 3', 1e-12); assert.equal(three.trends.pNormal, null); assert.equal(three.oscillation.pNormal, null); assert.equal(three.z, null);
  assert.equal(three.normalReason, 'fewer_than_4_points'); close(three.trends.pExact, 1 / 3, 'exact', 1e-12);
  const two = RC.runChart({ values: Array(15).fill(2).concat(Array(15).fill(3)) }).upDown;
  assert.deepEqual([two.n, two.tiesDropped, two.runs, two.sd], [2, 28, 1, 0]); assert.equal(two.trends.pNormal, null); assert.equal(two.trends.pExact, 1); assert.equal(two.oscillation.pExact, 1);
  const four = RC.runChart({ values: [1, 3, 2, 4] }).upDown; assert.equal(typeof four.trends.pNormal, 'number'); close(four.sd, Math.sqrt(35 / 90), 'sd n 4', 1e-12);
});

test('finding 4: exact probabilities of runs about the median stay accurate for large N (exact whole-number arithmetic, 1e-10)', () => {
  for (const c of PY.medianLarge) {
    const d = RC.medianRunsDistribution(c.above, c.below); let low = 0;
    for (let k = 0; k <= c.runs; k++) low += d[k];
    close(d[c.runs], c.pmf, `pmf ${c.above},${c.below} at ${c.runs}`, 1e-10); close(low, c.lowerTail, `lower tail ${c.above},${c.below} at ${c.runs}`, 1e-10);
  }
});

test('findings 5 and 6: a p value of 0 is explained; plot null means the default', () => {
  const up = RC.runChart({ values: Array.from({ length: 2000 }, (_, i) => i) });
  assert.equal(up.upDown.trends.pExact, 0); assert.match(up.conventions.zero, /1e-300/);
  const v = R.data.small; assert.deepEqual(RC.runChart({ values: v }, { plot: null }), RC.runChart({ values: v })); assert.deepEqual(RC.runChart({ values: v }, null), RC.runChart({ values: v }));
});
