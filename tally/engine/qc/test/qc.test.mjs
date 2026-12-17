// Quality-control engine against the stored reference cases (numbers from NumPy, SciPy, mpmath and R qcc /
// qicharts2: numbers only, no code) at each case's own tolerance, plus the deliberate-error checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';

const here = p => new URL(p, import.meta.url);
const R = '../../../docs/research/2026-11-16 R reference values/';
const read = f => new Map(JSON.parse(readFileSync(here(R + f), 'utf8')).cases.map(c => [c.id, c]));
const cases = read('refs-qc.json'), cases2 = read('refs-2.json');
const dist = await load();
const qc = createQc({ dist });

const flat = (name, a) => Object.fromEntries(a.map((v, i) => [name + '.' + i, v]));
const close = (got, want, t) => typeof want === 'number' ? Number.isFinite(got) && Math.abs(got - want) <= (t.abs ?? 0) + (t.rel ?? 0) * Math.abs(want) : got === want;
function misses(c, got) {
  const bad = [];
  for (const [k, v] of Object.entries(got)) {
    assert.ok(k in c.expect, `${c.id}: no expected value named ${k}`);
    if (!close(v, c.expect[k], c.tol)) bad.push(`${k}: got ${v}, expected ${c.expect[k]}`);
  }
  return bad;
}
function check(c, got, minKeys) {
  assert.ok(Object.keys(got).length >= minKeys, `${c.id}: only ${Object.keys(got).length} values compared`);
  assert.deepEqual(misses(c, got), []);
  return Object.keys(got).length;
}

// Map each case's result object onto the case's flat keys.
const mappers = {
  'G14.xbarR.1'(c, qc) {
    const r = qc.xbarR(c.args.data);
    return { d2: r.d2, d3: r.d3, xbarbar: r.xbarbar, Rbar: r.Rbar, sigma: r.sigma, 'xbar.lcl': r.xbar.lcl, 'xbar.ucl': r.xbar.ucl,
      'R.center': r.range.center, 'R.lcl': r.range.lcl, 'R.ucl': r.range.ucl, ...flat('xbar', r.xbar.values), ...flat('R', r.range.values) };
  },
  'G14.xbarS.unequal.1'(c, qc) {
    const r = qc.xbarS(c.args.data);
    return { sigma: r.sigma, xbarbar: r.xbarbar, ...flat('xbar', r.xbar.values), ...flat('xbar.lcl', r.xbar.lcl), ...flat('xbar.ucl', r.xbar.ucl),
      ...flat('s', r.sd.values), ...flat('n', r.sizes), ...flat('c4', r.sizes.map(qc.constants.c4)),
      ...flat('S.center', r.sd.center), ...flat('S.lcl', r.sd.lcl), ...flat('S.ucl', r.sd.ucl) };
  },
  'G14.imr.1'(c, qc) {
    const r = qc.imr(c.args.x);
    return { sigma: r.sigma, 'I.center': r.individuals.center, 'I.lcl': r.individuals.lcl, 'I.ucl': r.individuals.ucl,
      'MR.center': r.movingRange.center, 'MR.lcl': r.movingRange.lcl, 'MR.ucl': r.movingRange.ucl, ...flat('MR', r.movingRange.values) };
  },
  'G14.p.1'(c, qc) {
    const r = qc.pChart(c.args.d, c.args.n);
    return { center: r.center, ...flat('p', r.values), ...flat('lcl', r.lcl), ...flat('ucl', r.ucl) };
  },
  'G14.np.1'(c, qc) { const r = qc.npChart(c.args.d, c.args.n); return { center: r.center, lcl: r.lcl, ucl: r.ucl }; },
  'G14.c.1'(c, qc) { const r = qc.cChart(c.args.c); return { center: r.center, lcl: r.lcl, ucl: r.ucl }; },
  'G14.u.1'(c, qc) {
    const r = qc.uChart(c.args.c, c.args.n);
    return { center: r.center, ...flat('u', r.values), ...flat('lcl', r.lcl), ...flat('ucl', r.ucl) };
  },
  'G14.laney.1'(c, qc) {
    const r = qc.laneyP(c.args.d, c.args.n), q = qc.laneyP(c.args.d, c.args.n, { d2: 1.128 });
    return { center: r.center, 'MRbar.z': r.mrBarZ, ratio: r.sigmaZ, ...flat('lcl', r.lcl), ...flat('ucl', r.ucl),
      ...flat('d2_1128.lcl', q.lcl), ...flat('d2_1128.ucl', q.ucl), 'd2_1128.sigma.z': q.sigmaZ };
  },
  'G14.capability.1'(c, qc) {
    const r = qc.capability(c.args.data, { lsl: c.args.lsl, usl: c.args.usl, target: c.args.target, cpDf: 'patnaik' });
    const n1 = qc.capability(c.args.data, { lsl: c.args.lsl, usl: c.args.usl });
    return { n: r.n, mean: r.mean, 'sigma.within': r.sigmaWithin, 'sd.overall': r.sdOverall, Cp: r.Cp, Cpl: r.Cpl, Cpu: r.Cpu, Cpk: r.Cpk,
      Cpm: r.Cpm, Pp: r.Pp, Ppl: r.Ppl, Ppu: r.Ppu, Ppk: r.Ppk, 'Cp.df.patnaik': r.cpDf,
      'Cp.ci.patnaik.0': r.ci.Cp[0], 'Cp.ci.patnaik.1': r.ci.Cp[1], 'Cp.ci.nminus1.0': n1.ci.Cp[0], 'Cp.ci.nminus1.1': n1.ci.Cp[1],
      'Pp.ci.0': r.ci.Pp[0], 'Pp.ci.1': r.ci.Pp[1], 'Cpk.ci.0': r.ci.Cpk[0], 'Cpk.ci.1': r.ci.Cpk[1], 'Ppk.ci.0': r.ci.Ppk[0], 'Ppk.ci.1': r.ci.Ppk[1],
      'ppm.within.below': r.ppm.withinBelow, 'ppm.within.above': r.ppm.withinAbove, 'ppm.within.total': r.ppm.withinTotal,
      'ppm.overall.below': r.ppm.overallBelow, 'ppm.overall.above': r.ppm.overallAbove, 'ppm.overall.total': r.ppm.overallTotal,
      'ppm.observed.below': r.ppm.observedBelow, 'ppm.observed.above': r.ppm.observedAbove, 'ppm.observed.total': r.ppm.observedTotal };
  },
};

let compared = 0;
for (const [id, map] of Object.entries(mappers)) {
  test(id, () => { compared += check(cases.get(id), map(cases.get(id), qc), 3); });
}

test('G14.d2d3.1: d2, d3, c4 for n = 2 to 25 (1e-10)', () => {
  const c = cases.get('G14.d2d3.1'), got = {};
  for (let i = 0; i < 24; i++) { const k = qc.constants.get(i + 2); got['n.' + i] = k.n; got['d2.' + i] = k.d2; got['d3.' + i] = k.d3; got['c4.' + i] = k.c4; }
  compared += check(c, got, 96);
});
test('G14.constants.1 (refs-2): d2, d3, c4 at 1e-10', () => {
  const c = cases2.get('G14.constants.1'), got = {};
  for (let n = 2; n <= 25; n++) { const k = qc.constants.get(n); got['d2.' + n] = k.d2; got['d3.' + n] = k.d3; got['c4.' + n] = k.c4; }
  compared += check(c, got, 72);
});
test('closed forms and the large-n limit', () => {
  const K = qc.constants;
  assert.ok(Math.abs(K.d2(2) - 2 / Math.sqrt(Math.PI)) < 1e-15);
  assert.ok(Math.abs(K.d2(3) - 3 / Math.sqrt(Math.PI)) < 1e-12, 'd2(3) = 3/sqrt(pi) by integration');
  assert.ok(Math.abs(K.d3(2) - Math.sqrt(2 - 4 / Math.PI)) < 1e-15);
  assert.ok(Math.abs(K.c4(1000) - (1 - 1 / 4000 - 7 / (32 * 1e6))) < 1e-9);
  for (const n of [0, 1, 2.5, 201, NaN]) assert.ok(Number.isNaN(K.d2(n)), 'd2 refused for n = ' + n);
});

test('G14.rules.1: each rule at its known points, nothing else (exact)', () => {
  const c = cases.get('G14.rules.1'), s = c.args.series;
  const sets = { westernElectric: 'westernElectric', nelson: 'nelson', westgard: 'westgard' };
  let n = 0;
  for (const [set, name] of Object.entries(sets)) {
    const r = qc.runRules(s[set], { center: c.args.center, sigma: c.args.sigma, ruleSet: name });
    for (const [id, idx] of Object.entries(r.rules)) { assert.deepEqual(idx, c.expect[`${set}.${id}`], `${set}.${id}`); n++; }
    assert.deepEqual(Object.keys(r.rules).map(k => `${set}.${k}`).sort(), Object.keys(c.expect).filter(k => k.startsWith(set + '.')).sort());
  }
  assert.equal(n, 18);
  compared += n;
  assert.equal(qc.DEFAULT_RULE_SET, 'westernElectric');
  const one = qc.runRules([0, 3.5, 0, -3.1], { center: 0, sigma: 1, ruleSet: 'rule1' });
  assert.deepEqual(one.rules.N1, [1, 3]);
  assert.equal(qc.runRules([1], { center: 0, sigma: 1, ruleSet: 'nope' }).error, 'rule_set_unknown');
  assert.equal(qc.runRules([1], { center: 0, sigma: 0 }).error, 'rules_input_invalid');
});

test('G14.pareto.1: order, counts, percentages, Other (exact for text, 1e-12 for percentages)', () => {
  const c = cases.get('G14.pareto.1'), r = qc.pareto(c.args.names, c.args.counts), e = c.expect;
  const name = x => (x.isOther ? 'Other' : x.name);
  assert.equal(r.total, e.total);
  r.rows.forEach((x, i) => {
    assert.equal(name(x), e['order.' + i]); assert.equal(x.count, e['count.' + i]);
    assert.ok(Math.abs(x.pct - e['pct.' + i]) < 1e-12 && Math.abs(x.cumpct - e['cumpct.' + i]) < 1e-12, 'row ' + i);
  });
  assert.equal(r.rows.length, 11);
  assert.deepEqual(r.rows[10].contents, [0, 1, 2].map(i => e['other.contents.' + i]));
  r.ungrouped.forEach((x, i) => { assert.equal(x.name, e['ungrouped.order.' + i]); assert.ok(Math.abs(x.cumpct - e['ungrouped.cumpct.' + i]) < 1e-12); });
  compared += 11 * 4 + 13 * 2;
  // 10 or fewer categories are never grouped; a cost weight changes the order; bad input is refused
  assert.equal(qc.pareto(['a', 'b'], [1, 99]).rows.length, 2);
  assert.deepEqual(qc.pareto(['a', 'b'], [10, 4], { weights: [1, 5] }).rows.map(x => x.name), ['b', 'a']);
  assert.equal(qc.pareto(['a', 'a'], [1, 2]).error, 'pareto_input_invalid');
  assert.equal(qc.pareto(['a'], [0]).error, 'pareto_total_zero');
});

test('refusals: bad input gives an error code, never a throw', () => {
  assert.equal(qc.xbarR([[1, 2, 3], [1, 2]]).error, 'sizes_unequal');
  assert.equal(qc.xbarR([[1, NaN], [1, 2]]).error, 'subgroups_invalid');
  assert.equal(qc.xbarS([[1], [2]]).error, 'subgroups_invalid');
  assert.equal(qc.imr([1, 2]).error, 'values_invalid');
  assert.equal(qc.pChart([5], [3]).error, 'count_above_size');
  assert.equal(qc.npChart([1, 2], [5, 5]).error, 'counts_invalid');
  assert.equal(qc.cChart([1, -1]).error, 'counts_invalid');
  assert.equal(qc.laneyP([0, 0, 0], 10).error, 'counts_degenerate');
  assert.equal(qc.laneyP([1, 2, 3], 10, { d2: -1 }).error, 'option_invalid');
  assert.equal(qc.capability([[1, 2], [2, 3]], {}).error, 'limits_missing');
  assert.equal(qc.capability([[1, 2], [2, 3]], { lsl: 5, usl: 4 }).error, 'limits_invalid');
});

test('capability: one-sided limits, individuals, N - 1 default named', () => {
  const g = cases.get('G14.capability.1').args.data;
  const one = qc.capability(g, { usl: 10.3 });
  assert.equal(one.Cp, null); assert.equal(one.Cpl, null); assert.equal(one.ci.Cp, null); assert.ok(Math.abs(one.Cpk - one.Cpu) === 0);
  assert.equal(one.cpDfRule, 'N-1');
  assert.equal(qc.capability(g, { lsl: 9.7, usl: 10.3, cpDf: 'patnaik' }).cpDfRule, 'patnaik');
  const x = qc.capability(g.flat().map(v => [v]), { lsl: 9.7, usl: 10.3 });
  assert.equal(x.sigmaWithinMethod, 'MR-bar/d2');
});

// Deliberate-error check: with rounded table constants (d2 and d3 to 3 places, c4 to 4, d2(2) = 1.128 as in
// the printed tables) the exact-constant cases must fail at their own tolerance, while every value that a
// constant sets directly still agrees to 1e-3 (the stored point: qcc's tables are rounded, so a check against
// a table-constant tool is 1e-3 only). The S-chart band, a difference of two terms near 0, is left out of 1e-3.
test('deliberate error: rounded table constants fail the exact-constant cases and meet 1e-3', () => {
  const round = (v, p) => Math.round(v * 10 ** p) / 10 ** p;
  const tab = { d2: n => (n === 2 ? 1.128 : round(qc.constants.d2(n), 3)), d3: n => round(qc.constants.d3(n), 3),
    c4: n => round(qc.constants.c4(n), 4), get: n => ({ n, d2: tab.d2(n), d3: tab.d3(n), c4: tab.c4(n) }) };
  const bad = createQc({ dist, constants: tab });
  let failing = 0;
  for (const id of ['G14.xbarR.1', 'G14.xbarS.unequal.1', 'G14.imr.1', 'G14.laney.1', 'G14.capability.1']) {
    const c = cases.get(id), m = misses(c, mappers[id](c, bad));
    assert.ok(m.length > 0, id + ' should fail with rounded constants');
    failing++;
    const worst = Object.entries(mappers[id](c, bad)).filter(([k]) => !k.startsWith('S.')).map(([k, v]) => Math.abs(v - c.expect[k]) / (Math.abs(c.expect[k]) || 1)).filter(Number.isFinite);
    assert.ok(Math.max(...worst) < 1.1e-3, `${id}: rounded constants move a value by ${Math.max(...worst)}`);
  }
  for (const n of [5, 10, 25]) assert.ok(Math.abs(tab.d2(n) - qc.constants.d2(n)) > 1e-10, 'table d2 is off the exact value at 1e-10');
  assert.equal(failing, 5);
});

test.after(() => console.log(`values compared against references: ${compared}`));
