// Catalogue 22.6 (batch D, 25 Nov 2026): run chart and its run tests, ../runchart.mjs.
// Reference answers under tally/docs/jobs/partly-finish/d/:
//   refs-runchart-r.json   R 4.3.3: randtests 1.0.2 runs.test (exact and normal p), qicharts2 0.8.1 qic (Anhoej rules),
//                          base R for the normal approximation of runs up and down (make_refs_runchart.R)
//   refs-runchart-py.json  Python: brute force over every arrangement or permutation, and an independent dynamic
//                          programme, in exact rational arithmetic (make_refs_runchart.py)
// The R numbers for runs up and down (mean, SD, z, normal p) repeat the textbook formula the engine uses: they check the
// arithmetic, not the formula. The formula is checked by the exact distributions (brute force) here and in runchart-review.test.mjs.
// Tolerance: counts exact; probabilities 1e-9 relative (sums of binomial coefficient ratios in double arithmetic;
// the normal approximations go through the distribution module's normal CDF, 1e-9 with an absolute floor of 1e-15).
// Run: node --test tally/engine/qc/test/runchart.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../runchart.mjs';

const RC = await load();
const read = async f => JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/' + f, import.meta.url), 'utf8'));
const R = await read('refs-runchart-r.json'), PY = await read('refs-runchart-py.json');
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ' is not a number: ' + a); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-15, `${m}: ${a} vs ${b}`); };
const finiteDeep = (v, path = 'result') => {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' is ' + v);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) finiteDeep(x, path + '.' + k);
};
const run = id => (id === 'shift.centre12.5' ? RC.runChart({ values: R.data.shift }, { centre: 12.5 })
  : id.startsWith('subgroup.') ? RC.runChart(R.subgroupData, { plot: id.split('.')[1] }) : RC.runChart({ values: R.data[id] }));

test('runs about the centre line: counts, expected runs, exact and normal p values match randtests and brute force', () => {
  for (const [id, e] of Object.entries(R.cases)) {
    const r = run(id), a = r.aboutCentre;
    assert.equal(r.ok, true, id + ' ' + r.reason); assert.equal(r.analysis, 'run_chart'); assert.equal(a.ok, true, id);
    close(r.centre.value, e.centre, id + ' centre', 1e-12);
    for (const k of ['useful', 'above', 'below', 'onCentre', 'runs', 'longestRun']) assert.equal(a[k], e[k], id + ' ' + k);
    assert.equal(a.crossings, e.runs - 1, id);
    close(a.expectedRuns, e.expectedRuns, id + ' expected'); close(a.sdRuns, e.sdRuns, id + ' sd');
    close(a.clustering.pExact, e.clusteringExact, id + ' clustering exact'); close(a.mixtures.pExact, e.mixturesExact, id + ' mixtures exact');
    close(a.clustering.pNormal, e.clusteringNormal, id + ' clustering normal'); close(a.mixtures.pNormal, e.mixturesNormal, id + ' mixtures normal');
    const p = PY.cases[id];
    if (p.clusteringExact !== undefined) { close(a.clustering.pExact, p.clusteringExact, id + ' clustering brute force'); close(a.mixtures.pExact, p.mixturesExact, id + ' mixtures brute force'); }
    finiteDeep(r);
  }
});

test('runs up and down: counts, mean and SD, normal p values match R; exact p values match the Python dynamic programme', () => {
  for (const [id, e] of Object.entries(R.cases)) {
    const u = run(id).upDown, x = e.upDown;
    assert.equal(u.ok, true, id);
    for (const k of ['n', 'tiesDropped', 'runs', 'longestRun']) assert.equal(u[k], x[k], id + ' ' + k);
    close(u.expected, x.expected, id + ' expected'); close(u.sd, x.sd, id + ' sd'); close(u.z, x.z, id + ' z');
    close(u.trends.pNormal, x.trendsNormal, id + ' trends normal'); close(u.oscillation.pNormal, x.oscillationNormal, id + ' oscillation normal');
    const p = PY.cases[id];
    if (p.trendsExact !== undefined) { close(u.trends.pExact, p.trendsExact, id + ' trends exact'); close(u.oscillation.pExact, p.oscillationExact, id + ' oscillation exact'); }
    else {   // no table this long: the exact tail less half the probability of the observed count is close to the normal value
      const half = RC.upDownDistribution(u.n)[u.runs] / 2;
      assert.ok(Math.abs(u.trends.pExact - half - u.trends.pNormal) < 0.01, id + ' exact near normal'); assert.ok(Math.abs(u.oscillation.pExact - half - u.oscillation.pNormal) < 0.01, id);
      close(u.trends.pExact + u.oscillation.pExact, 1 + 2 * half, id + ' tails', 1e-12);
    }
  }
});

test('Anhoej rules: useful observations, longest run and its limit, crossings and their limit, signal match qicharts2', () => {
  for (const [id, e] of Object.entries(R.cases)) {
    const h = run(id).anhoj, q = e.qic;
    assert.equal(h.useful, q['n.useful'], id); assert.equal(h.longestRun, q['longest.run'], id); assert.equal(h.longestRunLimit, q['longest.run.max'], id);
    assert.equal(h.crossings, q['n.crossings'], id); assert.equal(h.crossingsLimit, q['n.crossings.min'], id); assert.equal(h.signal, q['runs.signal'] === 1, id);
    assert.equal(h.signal, h.longestRunSignal || h.crossingsSignal, id);
  }
  R.limits.n.forEach((n, i) => assert.deepEqual(RC.anhojLimits(n), { longestRunLimit: R.limits.longestRunMax[i], crossingsLimit: R.limits.crossingsMin[i] }, 'n ' + n));
});

test('exact distributions: runs up and down and runs about the median match the Python tables; totals, mean and variance', () => {
  for (const [n, d] of Object.entries(PY.upDownDistribution)) {
    const mine = RC.upDownDistribution(Number(n));
    for (const [k, p] of Object.entries(d)) close(mine[Number(k)], p, `up-down n ${n} runs ${k}`, 1e-10);
    close(mine.reduce((s, v) => s + v, 0), 1, 'total ' + n, 1e-12);
  }
  for (const n of [5, 17, 60, 200, 1000]) {
    const d = RC.upDownDistribution(n); let m = 0, v = 0;
    d.forEach((p, k) => { m += k * p; }); d.forEach((p, k) => { v += (k - m) ** 2 * p; });
    close(m, (2 * n - 1) / 3, 'mean ' + n, 1e-10); close(v, (16 * n - 29) / 90, 'variance ' + n, 1e-9);
  }
  for (const [key, d] of Object.entries(PY.medianDistribution)) {
    const [n1, n2] = key.split(',').map(Number), mine = RC.medianRunsDistribution(n1, n2);
    for (const [k, p] of Object.entries(d)) close(mine[Number(k)], p, `median ${key} runs ${k}`, 1e-10);
    close(mine.reduce((s, v) => s + v, 0), 1, 'total ' + key, 1e-12);
    assert.deepEqual(RC.medianRunsDistribution(n2, n1), mine, 'symmetric ' + key);
  }
  for (const [n1, n2] of [[30, 30], [100, 97], [400, 600]]) {
    const d = RC.medianRunsDistribution(n1, n2), N = n1 + n2; let m = 0, v = 0;
    d.forEach((p, k) => { m += k * p; }); d.forEach((p, k) => { v += (k - m) ** 2 * p; });
    close(m, 1 + 2 * n1 * n2 / N, 'mean', 1e-10); close(v, 2 * n1 * n2 * (2 * n1 * n2 - N) / (N * N * (N - 1)), 'variance', 1e-9);
  }
});

test('rules that always hold: shifting and scaling the values, reversing time, turning the values upside down', () => {
  const x = R.data.ties, base = RC.runChart({ values: x });
  const same = (r, m) => {
    for (const k of ['useful', 'above', 'below', 'runs', 'longestRun']) assert.equal(r.aboutCentre[k], base.aboutCentre[k], m + ' ' + k);
    for (const k of ['n', 'runs', 'tiesDropped']) assert.equal(r.upDown[k], base.upDown[k], m + ' ' + k);
    close(r.aboutCentre.clustering.pExact, base.aboutCentre.clustering.pExact, m, 1e-12); close(r.upDown.trends.pExact, base.upDown.trends.pExact, m, 1e-12);
    assert.deepEqual(r.anhoj, base.anhoj, m);
  };
  same(RC.runChart({ values: x.map(v => 3 * v + 100) }), 'scaled');
  same(RC.runChart({ values: x.slice().reverse() }), 'reversed');
  const neg = RC.runChart({ values: x.map(v => -v) });
  assert.equal(neg.aboutCentre.above, base.aboutCentre.below); assert.equal(neg.aboutCentre.runs, base.aboutCentre.runs); assert.equal(neg.upDown.runs, base.upDown.runs);
  // a bare array is the same as { values }
  assert.deepEqual(RC.runChart(x), base);
  // the two tails of each exact test overlap in the observed count: they add to 1 + P(runs = observed)
  const a = base.aboutCentre, d = RC.medianRunsDistribution(a.above, a.below);
  close(a.clustering.pExact + a.mixtures.pExact, 1 + d[a.runs], 'tails', 1e-12);
  assert.equal(base.points.length, x.length); assert.deepEqual(base.points.slice(0, 3).map(p => p.side), [-1, 1, 1]);
  assert.equal(base.points.filter(p => p.side === 0).length, a.onCentre);
});

test('experimental units: several values at one time point are one point of the chart, never separate points', () => {
  const s = R.subgroupData, r = RC.runChart(s);
  assert.equal(r.ok, true); assert.equal(r.n, 12); assert.equal(r.plotted, 'subgroup_mean'); assert.equal(r.aboutCentre.useful, 12); assert.equal(r.upDown.n + r.upDown.tiesDropped, 12);
  // the mean of a subgroup is rounded to 15 significant digits (review 22.6 finding 1), so it is compared to 1e-14, not exactly
  assert.deepEqual({ ...r.points[0], value: null }, { index: 1, label: 'day1', value: null, n: 3, side: r.points[0].side }); close(r.points[0].value, (8.1 + 8.4 + 7.9) / 3, 'day1 mean', 1e-14);
  assert.equal(RC.runChart({ values: s.values }).n, 36);
  // subgroup labels that differ only by spaces or invisible characters are the same time point (qPCR review 11.7, finding 1)
  const messy = s.subgroups.map((l, i) => [l, ' ' + l, l + '\u200B'][i % 3]);
  const m = RC.runChart({ values: s.values, subgroups: messy }); assert.equal(m.ok, true, m.reason); assert.equal(m.n, 12); assert.deepEqual(m.aboutCentre, r.aboutCentre);
  const innerSpace = RC.runChart({ values: s.values, subgroups: s.subgroups.map((l, i) => l.replace('day', 'day' + ' '.repeat(1 + i % 3))) }); assert.equal(innerSpace.n, 12);
  // unequal subgroup sizes are fine; a subgroup that comes back later is refused (the time order is unclear)
  const uneven = RC.runChart({ values: s.values.slice(0, 35), subgroups: s.subgroups.slice(0, 35) }); assert.equal(uneven.n, 12); assert.equal(uneven.points[11].n, 2);
  const back = s.subgroups.slice(); back[20] = 'day1';
  assert.deepEqual([RC.runChart({ values: s.values, subgroups: back }).ok, RC.runChart({ values: s.values, subgroups: back }).reason], [false, 'subgroup_not_contiguous']);
});

test('bad input: a refusal { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const v = R.data.small;
  const bad = [
    [undefined, {}, 'input_missing'], [{}, {}, 'values_missing'], [{ values: 'abc' }, {}, 'values_missing'], [{ values: [] }, {}, 'fewer_than_3_points'],
    [{ values: [1, 2] }, {}, 'fewer_than_3_points'], [{ values: [1, 2, null, 4] }, {}, 'values_not_numbers'], [{ values: [1, 2, 'x', 4] }, {}, 'values_not_numbers'],
    [{ values: [1, 2, NaN, 4] }, {}, 'values_not_numbers'], [{ values: [1, 2, Infinity, 4] }, {}, 'values_not_numbers'], [{ values: ['1', '2', '3'] }, {}, 'values_not_numbers'],
    [{ values: [5, 5, 5, 5, 5] }, {}, 'no_spread'],
    [{ values: v, subgroups: ['a', 'b'] }, {}, 'lengths_differ'], [{ values: v, subgroups: v.map(() => null) }, {}, 'bad_subgroup'], [{ values: v, subgroups: 'day' }, {}, 'bad_subgroup'],
    [{ values: v }, { centre: 'median' }, 'bad_centre'], [{ values: v }, { centre: NaN }, 'bad_centre'], [{ values: v }, { plot: 'max' }, 'bad_plot'],
    [{ values: [1, 2, 3, 4, 5, 6], subgroups: ['a', 'a', 'a', 'b', 'b', 'b'] }, {}, 'fewer_than_3_points'],
  ];
  for (const [inp, opt, reason] of bad) { const r = RC.runChart(inp, opt); assert.deepEqual([r.ok, r.analysis, r.reason], [false, 'run_chart', reason], JSON.stringify(inp) + reason); }
  // a centre line outside the data: every point on one side. The run tests about the centre are not given; nothing is NaN
  const out = RC.runChart({ values: v }, { centre: 100 });
  assert.equal(out.ok, true); assert.deepEqual([out.aboutCentre.ok, out.aboutCentre.reason], [false, 'all_points_on_one_side']); assert.equal(out.upDown.ok, true);
  assert.equal(out.anhoj.longestRun, 10); assert.equal(out.anhoj.signal, true); finiteDeep(out);
  // most values on the median: one useful point
  const most = RC.runChart({ values: [1, 1, 1, 5] }); assert.equal(most.ok, true); assert.equal(most.aboutCentre.ok, false); finiteDeep(most);
  // one value above and one below: variance of the run count is 0, the normal p value is null, the exact one is 1
  const two = RC.runChart({ values: [1, 2, 3] }); assert.equal(two.aboutCentre.ok, true); assert.equal(two.aboutCentre.clustering.pNormal, null); assert.equal(two.aboutCentre.clustering.pExact, 1); finiteDeep(two);
  // only two distinct neighbours left after equal neighbours are dropped
  const flat = RC.runChart({ values: [2, 2, 2, 3, 3, 3] }); assert.equal(flat.ok, true); assert.equal(flat.upDown.n, 2); assert.equal(flat.upDown.runs, 1); finiteDeep(flat);
  // warnings: fewer than 10 useful points
  assert.ok(RC.runChart({ values: [1, 2, 3, 4, 5, 6] }).warnings.some(w => w.code === 'fewer_than_10_useful_points'));
  assert.equal(RC.runChart({ values: R.data.shift }).warnings.length, 0);
  // very long series: exact runs up and down are not worked out above 2000 points; the normal value is
  const long = RC.runChart({ values: Array.from({ length: 2500 }, (_, i) => Math.sin(i * 1.7) + Math.cos(i * 0.37)) });
  assert.equal(long.ok, true); assert.equal(long.upDown.trends.pExact, null); assert.equal(typeof long.upDown.trends.pNormal, 'number'); assert.equal(typeof long.aboutCentre.clustering.pExact, 'number'); finiteDeep(long);
  for (const f of [() => RC.upDownDistribution(1), () => RC.upDownDistribution(2.5), () => RC.medianRunsDistribution(0, 3), () => RC.anhojLimits(0)]) assert.equal(f(), null);
});
