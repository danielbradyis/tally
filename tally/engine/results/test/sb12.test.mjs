// Statistics batch 12 (8 Dec 2026): distribution fit report (1.20), stem-and-leaf and symmetry plot (1.23), spread versus
// level (1.25), multiple-response sets (1.17), impossible-value rules (1.14), CFU and OD calibration (11.5), benchmark
// dose (10.15). References: refs-sb12.json, made by make_refs_sb12.py (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0), and
// the FDA BAM chapter 3 worked example. Tolerances are stated per test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb12.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const A = await load();
// a deterministic pseudo-random sequence for the timing tests
const lcg = n => { const a = []; let s = 1; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; a.push(s / 2147483647); } return a; };

// 1.20: maximum-likelihood parameters 1e-6 relative (SciPy fit polished by Nelder-Mead to 1e-13), log-likelihood, AIC and
// BIC 1e-8, KS and AD 1e-6 (they move with the parameters), SciPy goodness_of_fit A^2 1e-4 (its own, looser, fit), normal case-3 A^2 and P 1e-9 (statsmodels normal_ad).
test('1.20 distribution fit: ML fits, log-likelihood, AIC, BIC, KS and AD equal SciPy; normal AD P equals statsmodels', () => {
  const r = REF.distfit, g = A.distribution_fit({ values: r.x }, { points: true });
  assert.equal(g.ok, true);
  for (const f of g.families) {
    const w = r.fams[f.family];
    assert.equal(f.fitted, true, f.family);
    for (const [k, v] of Object.entries(w.parameters)) near(f.parameters[k], v, 1e-6, `${f.family} ${k}`);
    near(f.logLikelihood, w.ll, 1e-8, `${f.family} ll`); near(f.aic, w.aic, 1e-8, `${f.family} aic`); near(f.bic, w.bic, 1e-8, `${f.family} bic`);
    near(f.ks, w.ks, 1e-6, `${f.family} ks`);
    near(f.ad, w.ad, 1e-6, `${f.family} ad`);
    if (f.family !== 'normal') { near(f.ad, w.adScipy, 1e-4, `${f.family} ad SciPy`); assert.equal(f.pValue, null); assert.equal(f.pValueReason, 'not_given_parameters_estimated'); }
  }
  const nrm = g.families.find(f => f.family === 'normal');
  near(nrm.adCase3, r.fams.normal.adCase3, 1e-9, 'AD case 3'); near(nrm.adCase3, r.fams.normal.andersonNorm, 1e-9, 'scipy anderson');
  near(nrm.pValue, r.fams.normal.p, 1e-9, 'AD P');
  near(g.families.find(f => f.family === 'exponential').ad, r.fams.exponential.andersonExpon, 1e-9, 'anderson expon');
  nearAll(g.families.find(f => f.family === 'weibull').points.expected, r.fams.weibull.expected, 1e-6, 'weibull points');
  nearAll(g.families.find(f => f.family === 'gamma').points.expected, r.fams.gamma.expected, 1e-6, 'gamma points');
  assert.equal(g.best, 'lognormal');
  const neg = A.distribution_fit([-1, 2, 3, 5]);
  assert.equal(neg.families.find(f => f.family === 'gamma').reason, 'values_not_positive');
  assert.equal(A.distribution_fit([1, 1, 1]).reason, 'no_spread');
  assert.equal(A.distribution_fit([1, 2, 3], { families: ['cauchy'] }).reason, 'bad_families');
  assert.equal(A.distribution_fit([1, 2, 3], { points: 1 }).reason, 'bad_points');
  assert.equal(A.distribution_fit([1, 2, 3], { other: 1 }).reason, 'option_not_taken');
  assert.equal(A.distribution_fit(new Array(100001).fill(1)).reason, 'too_large');
  const big = lcg(1e5).map(u => Math.exp(3 * u)), t = Date.now(), b = A.distribution_fit(big, { points: true });
  assert.equal(b.ok, true); assert.ok(Date.now() - t < 5000, 'under 5 s at the cap');
});

// 1.23: stems and leaves exactly as Python's decimal arithmetic; symmetry points 1e-12.
test('1.23 stem-and-leaf lines equal a decimal-arithmetic reference; symmetry-plot points equal NumPy', () => {
  for (const [k, c] of REF.stem.cases.entries()) {
    const g = A.stem_and_leaf({ values: c.x }, c.w === null ? {} : { lineWidth: c.w });
    assert.equal(g.ok, true, `case ${k}`);
    near(g.lineWidth, c.lineWidth, 1e-12, `case ${k} width`); near(g.leafUnit, c.leafUnit, 1e-12, `case ${k} unit`);
    assert.deepEqual(g.lines.map(l => [l.stem, l.part, l.leaves]), c.lines.map(l => [l.stem, l.part, l.leaves]), `case ${k} lines`);
    assert.equal(g.lines.reduce((s, l) => s + l.count, 0), c.x.length);
    assert.equal(g.lines.filter(l => l.holdsMedian).length, 1);
  }
  const d = A.stem_and_leaf([1, 2, 3, 4, 5, 6, 7], { lineWidth: 1 });   // one leaf per line: depths 1 2 3 (1) 3 2 1
  assert.deepEqual(d.lines.map(l => l.depth), [1, 2, 3, null, 3, 2, 1]);
  assert.equal(A.stem_and_leaf([1, 2], { lineWidth: 3 }).reason, 'bad_line_width');
  assert.equal(A.stem_and_leaf([0, 1e9], { lineWidth: 1 }).reason, 'too_many_lines');
  assert.equal(A.stem_and_leaf([0, 1e70], { lineWidth: 1e-200 }).reason, 'too_many_lines');
  const s = REF.symplot, y = A.symmetry_plot(s.x);
  near(y.median, s.median, 1e-12, 'median'); nearAll(y.below, s.below, 1e-12, 'below'); nearAll(y.above, s.above, 1e-12, 'above');
  assert.equal(A.symmetry_plot([1]).reason, 'too_few_values');
  const big = lcg(1e5).map(u => 1000 * u), t = Date.now();
  assert.equal(A.stem_and_leaf(big).ok, true); assert.equal(A.symmetry_plot(big).ok, true); assert.ok(Date.now() - t < 5000);
});

// 1.25: closed forms, 1e-10 relative.
test('1.25 spread versus level: slope and power equal NumPy percentiles (type 6), hinges and SD with SciPy linregress', () => {
  const r = REF.spread, groups = r.groups.map((v, i) => ({ name: 'g' + i, values: v }));
  for (const [how, opt] of [['weighted', {}], ['hinges', { quartiles: 'hinges' }], ['sd', { spread: 'sd' }]]) {
    const g = A.spread_versus_level({ groups }, opt), w = r[how];
    assert.equal(g.ok, true, how);
    nearAll(g.groups.map(x => x.level), w.level, 1e-12, how + ' level'); nearAll(g.groups.map(x => x.spread), w.spread, 1e-10, how + ' spread');
    near(g.slope, w.slope, 1e-10, how + ' slope'); near(g.intercept, w.intercept, 1e-10, how + ' intercept'); near(g.power, w.power, 1e-10, how + ' power');
  }
  assert.equal(A.spread_versus_level([{ name: 'a', values: [1, 2, 3] }]).reason, 'too_few_groups');
  assert.equal(A.spread_versus_level([{ name: '__proto__', values: [1, 2, 3] }, { name: 'b', values: [4, 5, 6] }]).reason, 'bad_name');
  assert.equal(A.spread_versus_level([{ name: 'a', values: [1, 2, 3] }, { name: 'a', values: [4, 5, 6] }]).reason, 'name_repeated');
  assert.equal(A.spread_versus_level([{ values: [-3, -2, -1] }, { values: [4, 5, 6] }]).reason, 'level_not_positive');
  assert.equal(A.spread_versus_level([{ values: [1, 1, 1] }, { values: [4, 5, 6] }]).reason, 'no_spread');
  assert.equal(A.spread_versus_level([{ values: [1, 2, 3] }, { values: [4, 5, 6] }], { spread: 'mad' }).reason, 'bad_spread');
  assert.equal(A.spread_versus_level([{ values: [1, 2, 3] }, { values: [4, 5, 6] }], { quartiles: 7 }).reason, 'bad_quartiles');
  const u = lcg(1e6), big = Array.from({ length: 100 }, (_, i) => ({ values: Array.from(u.slice(i * 1e4, (i + 1) * 1e4), v => (i + 1) * (1 + v)) })), t = Date.now();
  assert.equal(A.spread_versus_level(big).ok, true); assert.ok(Date.now() - t < 5000);
});

// 1.17: counts exact, percentages 1e-12.
test('1.17 multiple-response sets: counts and percentages of responses and cases equal a Counter reference, by group too', () => {
  const r = REF.mr, items = Object.entries(r.dich).map(([name, values]) => ({ name, values }));
  const check = (g, w, what) => {
    assert.equal(g.validCases, w.validCases, what + ' valid'); assert.equal(g.totalResponses, w.totalResponses, what + ' total'); assert.equal(g.base, w.base, what + ' base');
    assert.deepEqual(g.categories.map(c => c.responses), w.responses, what + ' counts');
    nearAll(g.categories.map(c => c.percentOfResponses), w.pctResp, 1e-12, what + ' % responses'); nearAll(g.categories.map(c => c.percentOfCases), w.pctCases, 1e-12, what + ' % cases');
  };
  const g = A.multiple_response({ items, group: r.group });
  assert.equal(g.ok, true);
  check(g, r.dAll, 'dichotomy');
  for (const b of g.byGroup) check(b, r.dBy[b.group], 'group ' + b.group);
  assert.equal(g.groupMissing, 1);
  check(A.multiple_response({ items }, { emptyCases: 'include' }), r.dAllInclude, 'include');
  const c = A.multiple_response({ columns: r.cat.map((values, i) => ({ name: 'q' + i, values })) });
  check(c, r.cAll, 'category'); assert.deepEqual(c.categories.map(x => x.category), r.corder);
  assert.equal(A.multiple_response({ items: [{ name: '__proto__', values: [1] }] }).reason, 'bad_name');
  assert.equal(A.multiple_response({ items, columns: items }).reason, 'coding_missing');
  assert.equal(A.multiple_response({ items: [{ name: 'a', values: [1, 0] }, { name: 'b', values: [1] }] }).reason, 'lengths_differ');
  assert.equal(A.multiple_response({ items: [{ name: 'a', values: [{}] }] }).reason, 'bad_value');
  assert.equal(A.multiple_response({ items: [{ name: 'a', values: [0, 0] }] }).reason, 'no_responses');
  assert.equal(A.multiple_response({ items }, { counted: [] }).reason, 'bad_counted');
  assert.equal(A.multiple_response({ items }, { emptyCases: 'drop' }).reason, 'bad_empty_cases');
  const u = lcg(1e6), big = Array.from({ length: 10 }, (_, j) => ({ name: 'i' + j, values: Array.from(u.slice(j * 1e5, (j + 1) * 1e5), v => (v < 0.4 ? 1 : 0)) })), t = Date.now();
  assert.equal(A.multiple_response({ items: big, group: big[0].values.map((_, i) => i % 50) }).ok, true); assert.ok(Date.now() - t < 5000);
});

// 1.14: flags exact.
test('1.14 impossible-value rules flag the rows a reference flags, and remove nothing', () => {
  const r = REF.rules, g = A.impossible_values({ columns: r.columns, rules: r.rules });
  assert.equal(g.ok, true); assert.equal(g.removed, 0);
  g.rules.forEach((x, i) => { assert.deepEqual(x.flags.map(f => ({ row: f.row, checks: f.checks })), r.flags[i], 'rule ' + i); assert.equal(x.count, r.flags[i].length); });
  assert.equal(g.rules[2].rule, 'id letters'); assert.equal(g.rules[0].rule, 1);
  assert.deepEqual(A.impossible_values({ columns: r.columns, rules: [{ column: 'age', min: 0 }] }, { missing: 'flag' }).rules[0].flags.map(f => f.row), [3, 7, 8]);
  const l = A.impossible_values({ columns: [{ name: 'a', values: [5, 6, 7, NaN, Infinity] }] , rules: [{ column: 'a', max: 1 }] }, { listMax: 2 });
  assert.equal(l.rules[0].count, 4); assert.equal(l.rules[0].truncated, true); assert.equal(l.rules[0].flags.length, 2);
  assert.equal(A.impossible_values({ columns: [{ name: 'a', values: [Infinity] }], rules: [{ column: 'a', max: 1 }] }).rules[0].flags[0].value, null);
  assert.equal(A.impossible_values({ columns: [{ name: '__proto__', values: [1] }], rules: [{ column: 'a', max: 1 }] }).reason, 'bad_name');
  assert.equal(A.impossible_values({ columns: r.columns, rules: [{ column: '__proto__', max: 1 }] }).reason, 'bad_rule');
  assert.equal(A.impossible_values({ columns: r.columns, rules: [{ column: 'toString', max: 1 }] }).reason, 'unknown_column');
  assert.equal(A.impossible_values({ columns: r.columns, rules: [{ column: 'age' }] }).reason, 'bad_rule');
  assert.equal(A.impossible_values({ columns: r.columns, rules: [{ column: 'age', min: 5, max: 1 }] }).reason, 'bad_rule');
  assert.equal(A.impossible_values({ columns: r.columns, rules: [{ column: 'age', regex: '.*' }] }).reason, 'field_not_taken');
  assert.equal(A.impossible_values({ columns: r.columns, rules: r.rules }, { missing: 'drop' }).reason, 'bad_missing');
  const u = lcg(1e6), t = Date.now();
  const b = A.impossible_values({ columns: [{ name: 'v', values: u }], rules: Array.from({ length: 10 }, () => ({ column: 'v', min: 0.1, max: 0.9, integer: true, characters: '0123456789.e-' })) });
  assert.equal(b.ok, true); assert.ok(Date.now() - t < 5000);
});

// 11.5: CFU 1e-12 (closed form), Poisson limits 1e-10 (SciPy chi2), reported value exact; OD estimates 1e-10, inverse
// prediction limits 1e-8 (roots of the quadratic by NumPy).
test('11.5 CFU equals the FDA BAM worked example and an ISO 7218 sum; OD calibration equals OLS with inverse prediction', () => {
  for (const k of ['bam', 'iso']) {
    const r = REF.cfu[k], g = A.cfu_count({ plates: r.plates }, k === 'iso' ? { range: [10, 300] } : {});
    assert.equal(g.ok, true, k);
    near(g.cfu, r.cfu, 1e-12, k + ' cfu'); assert.equal(g.reported, r.reported); nearAll(g.interval, r.ci, 1e-10, k + ' ci');
  }
  assert.deepEqual(A.cfu_count({ plates: REF.cfu.iso.plates }, { range: [10, 300] }).warnings, []);
  const below = A.cfu_count([{ dilution: 0.1, count: 12 }, { dilution: 0.01, count: 1 }]);
  assert.equal(below.method, 'estimated_below_range'); near(below.cfu, 120, 1e-12, 'below');
  const above = A.cfu_count([{ dilution: 0.01, count: 400 }, { dilution: 0.001, count: 'tntc' }, { dilution: 0.01, count: 300, volume: 0.1 }]);
  assert.equal(above.method, 'estimated_above_range'); near(above.cfu, 700 / 0.011, 1e-12, 'above');
  const zero = A.cfu_count([{ dilution: 0.1, count: 0 }, { dilution: 0.01, count: 0 }]);
  assert.equal(zero.cfu, null); near(zero.lessThan, 10, 1e-12, 'less than');
  assert.equal(A.cfu_count([{ dilution: 0.1, count: 'tntc' }]).reason, 'all_too_many_to_count');
  assert.equal(A.cfu_count([{ dilution: 2, count: 5 }]).reason, 'bad_plate');
  assert.equal(A.cfu_count([{ dilution: 0.1, count: 5.5 }]).reason, 'bad_plate');
  assert.equal(A.cfu_count([{ dilution: 0.1, count: 50 }], { range: [300, 30] }).reason, 'bad_range');
  for (const sc of ['linear', 'log']) {
    const r = REF.od[sc], g = A.od_calibration({ x: REF.od.x, y: REF.od.y, unknowns: REF.od.unknowns.map((v, i) => ({ name: 'u' + i, values: v })) }, { scale: sc });
    assert.equal(g.ok, true, sc);
    near(g.intercept, r.a, 1e-10, sc + ' a'); near(g.slope, r.b, 1e-10, sc + ' b'); near(g.residualSd, r.s, 1e-10, sc + ' s'); near(g.rSquared, r.r2, 1e-12, sc + ' r2');
    g.unknowns.forEach((u, i) => {
      near(u.estimate, sc === 'log' ? r.est[i] : r.unknowns[i].est, 1e-10, `${sc} est ${i}`);
      nearAll(u.interval, sc === 'log' ? r.ci[i] : r.unknowns[i].ci, 1e-8, `${sc} ci ${i}`);
    });
  }
  assert.deepEqual(A.od_calibration({ x: REF.od.x, y: REF.od.y, unknowns: [5] }).unknowns[0].flags, ['outside_standards']);
  assert.equal(A.od_calibration({ x: [1, 2, 3], y: [1, 2, 3.1], unknowns: [2] }).ok, true);
  assert.equal(A.od_calibration({ x: [1, 2, 3, 4], y: [1, 2, 3] }).reason, 'lengths_differ');
  assert.equal(A.od_calibration({ x: [0, 2, 3], y: [1, 2, 3] }, { scale: 'log' }).reason, 'values_not_positive');
  assert.equal(A.od_calibration({ x: [1, 2, 3], y: [1, 1, 1] }).reason, 'slope_zero');
  assert.equal(A.od_calibration({ x: [1, 2, 3], y: [1, 2, 3] }, { scale: 'ln' }).reason, 'bad_scale');
  assert.equal(A.od_calibration({ x: [1, 2, 3, 4], y: [1, 3, 2, 4], unknowns: [2.5] }, { level: 0.99 }).unknowns[0].flags[0], 'interval_unbounded');
});

// 10.15: log-likelihood 1e-8, BMD 1e-6, BMDL and BMDU 1e-6 (both sides search to 1e-10 to 1e-12; measured agreement
// 1e-8 or better).
test('10.15 benchmark dose: BMD, BMDL and BMDU by profile likelihood equal an independent SciPy profile (SLSQP constraint)', () => {
  const chk = (g, r, what) => {
    assert.equal(g.ok, true, what);
    near(g.logLikelihood, r.ll, 1e-8, what + ' ll'); near(g.bmd, r.bmd, 1e-6, what + ' bmd');
    near(g.bmdl, r.bmdl, 1e-6, what + ' bmdl'); near(g.bmdu, r.bmdu, 1e-6, what + ' bmdu');
  };
  const q = A.benchmark_dose({ groups: REF.bmdQ.groups });
  chk(q, REF.bmdQ, 'quantal'); assert.equal(q.bmrType, 'extra_risk'); near(q.parameters.background, REF.bmdQ.g, 1e-5, 'g');
  const c = A.benchmark_dose({ groups: REF.bmdC.groups });
  chk(c, REF.bmdC, 'continuous'); assert.equal(c.bmrType, 'relative_deviation');
  nearAll([c.parameters.background, c.parameters.maximumChange, c.parameters.hill, c.parameters.ed50], REF.bmdC.params, 1e-6, 'hill');
  chk(A.benchmark_dose({ dose: REF.bmdS.dose, response: REF.bmdS.response }), REF.bmdS, 'subjects');
  assert.equal(A.benchmark_dose({ groups: REF.bmdQ.groups }, { bmr: 1.5 }).reason, 'bad_bmr');
  assert.equal(A.benchmark_dose({ groups: REF.bmdQ.groups }, { level: 0.3 }).reason, 'bad_level');
  assert.equal(A.benchmark_dose({ groups: REF.bmdQ.groups.slice(0, 2) }).reason, 'too_few_doses');
  assert.equal(A.benchmark_dose({ groups: REF.bmdQ.groups, dose: [1] }).reason, 'mixed_input');
  assert.equal(A.benchmark_dose({ groups: [{ dose: 0, n: 5, affected: 6 }, ...REF.bmdQ.groups] }).reason, 'bad_group');
  assert.equal(A.benchmark_dose({ groups: [0, 1, 2].map(d => ({ dose: d, n: 10, affected: 3 })) }).reason, 'no_response_change');
  assert.equal(A.benchmark_dose({ groups: REF.bmdC.groups }, { bmr: 0.9 }).reason, 'bmr_not_reached');
  // the work cap: 200 distinct doses, quantal and continuous; 201 refused
  const u = lcg(4000), t = Date.now();
  const bigQ = A.benchmark_dose({ groups: Array.from({ length: 200 }, (_, i) => ({ dose: i * 5, n: 20, affected: Math.min(20, Math.max(0, Math.round(20 * (0.05 + 0.9 * i / (i + 60)) + 2 * (u[i] - 0.5)))) })) });
  const bigC = A.benchmark_dose({ groups: Array.from({ length: 200 }, (_, i) => ({ dose: i * 5, mean: 10 - 5 * i / (i + 40) + 0.3 * (u[1000 + i] - 0.5), sd: 1, n: 5 })) });
  const ms = Date.now() - t;
  assert.equal(bigQ.ok, true); assert.equal(bigC.ok, true); assert.ok(ms < 10000, 'both under 5 s each: ' + ms);
  assert.equal(A.benchmark_dose({ groups: Array.from({ length: 201 }, (_, i) => ({ dose: i, n: 5, affected: i % 6 })) }).reason, 'too_large');
});
