// did-12: few comparison units (never-treated, or not-yet-treated by a cell). Counted as the smallest comparison group of
// any estimated cell (nControl). Checks: (1) below 3 intervals and bands withheld ('few-comparison-units') at any size,
// estimates and the influence-function SE kept, R did 2.5.1's method on request; (2) 3 to 19 the jackknife at any size up to
// 200 units, bands from 4 ('band-few-comparison-units'); (3) 20 or more (and every treated cohort 20 or more): R's method;
// (4) above 200 units withheld, forced by smallSample: 'jackknife'; (5) the stored grid (test/comparison-grid.json) rerun
// at 300 reps, the default equal to the method the rule names, and every interval the rule shows near nominal;
// (6) the note figures equal the grid. The jackknife numbers themselves: test/small-sample.test.mjs oracle (c10, c4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist } from './ref.mjs';
import { normal, panel, coverage } from './band-coverage.mjs';
import { FEW_COMPARISON_BELOW, JACKKNIFE_COMPARISON_BELOW, BAND_COMPARISON_BELOW, JACKKNIFE_TREATED_BELOW, JACKKNIFE_BELOW, JACKKNIFE_MAX_UNITS } from '../did.mjs';

const grid = JSON.parse(readFileSync(new URL('./comparison-grid.json', import.meta.url), 'utf8')).rows;
const fit = (n, spec, seed = 5) => { const [design, cg] = spec.split(':'); return did.attGt(panel(n, normal(seed), design), { controlGroup: cg === 'notyet' ? 'notyettreated' : 'nevertreated' }); };
const run = (n, spec, o = {}) => did.aggregate(fit(n, spec), 'dynamic', { draws: 199, seed: 3, ...o });
// Which method the rule names for a grid row (design c<C>: cohorts of floor((n - C)/2) and the rest)
const ruleOf = (r) => {
  const treated = Math.floor((r.n - r.C) / 2);
  if (r.C < FEW_COMPARISON_BELOW) return 'withheld';
  if (r.n < JACKKNIFE_BELOW || treated < JACKKNIFE_TREATED_BELOW || r.C < JACKKNIFE_COMPARISON_BELOW) return 'jackknife';   // did-13: no ceiling without covariates (the grid has none)
  return 'before';
};

test('thresholds are those both reviewers set (QUESTIONS.md did-12)', () => {
  assert.deepEqual([FEW_COMPARISON_BELOW, JACKKNIFE_COMPARISON_BELOW, BAND_COMPARISON_BELOW, JACKKNIFE_MAX_UNITS], [3, 20, 4, 200]);
});

test('below 3 comparison units: withheld at any size and either control group, the smallest cell named, R on request', () => {
  for (const [n, spec] of [[20, 'c1'], [50, 'c2'], [200, 'c2'], [100, 'c2:notyet']]) {
    const f = fit(n, spec), a = did.aggregate(f, 'dynamic', { draws: 199, seed: 3 });
    assert.equal(a.inference.reason, 'few-comparison-units', n + ' ' + spec); assert.equal(a.warning, 'few-comparison-units');
    assert.equal(a.inference.comparison, +/c(\d+)/.exec(spec)[1]); assert.equal(a.inference.minimum, 3);
    const k = f.cells.reduce((m, c) => (c.nControl < m.nControl ? c : m)); assert.deepEqual(a.inference.cell, { g: k.g, t: k.t });
    assert.equal(a.bandInference.reason, 'few-comparison-units'); assert.equal(a.band, undefined);
    for (const it of [a.overall, ...a.items]) { assert.equal(it.lower, null); assert.equal(it.upper, null); assert.ok(Number.isFinite(it.att) && it.se > 0); }
    assert.ok(a.items.every((it) => it.bandLower === null && it.bandUpper === null));
    assert.ok(a.notes.some((x) => /smallest comparison group .* has [12] units?: with fewer than 3 comparison units/.test(x)), a.notes.join(' '));
    assert.equal(did.groupTime(f, { draws: 199 }).inference.reason, 'few-comparison-units');
    assert.equal(did.aggregate(f, 'simple', { bootstrap: false, smallSample: 'jackknife' }).inference.reason, 'few-comparison-units', 'forcing does not lift the floor');
    const r = did.aggregate(f, 'dynamic', { draws: 199, seed: 3, smallSample: false });
    assert.ok(r.inference.ok && Number.isFinite(r.overall.lower) && Number.isFinite(r.band.crit), 'smallSample: false gives R did 2.5.1 method');
  }
});

test('no never-treated unit (not-yet-treated, the last cohort as control): a last cohort of 2 is counted and withheld', () => {
  const d = panel(40, normal(5), 'c0'); for (let i = 0; i < d.id.length; i++) d.g[i] = d.id[i] <= 38 ? 3 : 5;
  const a = did.aggregate(did.attGt(d, { controlGroup: 'notyettreated' }), 'dynamic', { bootstrap: false });
  assert.equal(a.inference.reason, 'few-comparison-units'); assert.equal(a.inference.comparison, 2);
});

test('the treated rule is checked first: a cohort of 2 and 2 comparison units gives few-treated-units', () => {
  const d = panel(30, normal(5), 'c2'); for (let i = 0; i < d.id.length; i++) if (d.id[i] <= 2) d.g[i] = 4;   // units 1-2 their own cohort
  assert.equal(did.aggregate(did.attGt(d, { controlGroup: 'nevertreated' }), 'simple', { bootstrap: false }).inference.reason, 'few-treated-units');
});

test('3 to 19 comparison units with large treated cohorts: jackknife t intervals; bands from 4 comparison units', () => {
  const a = run(60, 'c3');   // cohorts of 28 and 29: only the comparison group is small
  assert.equal(a.inference.method, 'jackknife-t'); assert.ok(a.overall.seIf > 0 && a.overall.se !== a.overall.seIf);
  assert.ok(Math.abs(a.overall.upper - (a.overall.att + dist.tInv(0.975, a.overall.df) * a.overall.se)) < 1e-12);
  assert.equal(a.band, undefined); assert.equal(a.bandInference.reason, 'band-few-comparison-units'); assert.equal(a.bandInference.comparison, 3); assert.equal(a.bandInference.minimum, 4);
  assert.ok(a.items.every((it) => it.bandLower === null && Number.isFinite(it.lower)));
  assert.ok(a.notes.some((x) => /smallest comparison group .* has only 3 units: standard errors are the leave-one-unit-out jackknife/.test(x)));
  assert.ok(a.notes.some((x) => /bands are withheld: the smallest comparison group has 3 units/.test(x)));
  for (const spec of ['c4', 'c19', 'c4:notyet']) {
    const b = run(60, spec);
    assert.equal(b.inference.method, 'jackknife-t', spec); assert.ok(Number.isFinite(b.band.crit) && b.band.scale === 'jackknife-t', spec);
  }
  assert.equal(did.groupTime(fit(60, 'c5'), { draws: 199 }).inference.method, 'jackknife-t');
});

test('20 comparison units and treated cohorts of 20 or more: R did 2.5.1 method unchanged', () => {
  const f = fit(60, 'c20'), a = did.aggregate(f, 'dynamic', { draws: 199, seed: 4 }), r = did.aggregate(f, 'dynamic', { draws: 199, seed: 4, smallSample: false });
  assert.deepEqual(a, r); assert.equal(a.overall.seIf, undefined);
});

// did-13: changed expectation: 201 units without covariates gave 'few-comparison-units'; now the fast exact jackknife.
const fitX = (n, spec, seed = 5, estMethod = 'reg') => { const d = panel(n, normal(seed), spec); return did.attGt({ ...d, x: { x1: d.y.map((_, i) => Math.cos(i)) } }, { controlGroup: 'nevertreated', estMethod }); };
test('above 200 units with 3 to 19 comparison units: the fast jackknife without covariates and with outcome regression (did-14); doubly robust withheld above 2,000 (maxUnits)', () => {
  assert.equal(did.aggregate(fit(201, 'c10'), 'simple', { bootstrap: false }).inference.method, 'jackknife-t', '201 units, no covariates');
  assert.equal(did.aggregate(fitX(201, 'c10'), 'simple', { bootstrap: false }).inference.method, 'jackknife-t', '201 units, outcome regression');
  const f = fitX(2001, 'c10', 5, 'dr'), a = did.aggregate(f, 'simple', { bootstrap: false });
  assert.equal(a.inference.reason, 'few-comparison-units'); assert.equal(a.inference.maxUnits, 2000); assert.equal(a.inference.minimum, 20); assert.equal(a.overall.lower, null);
  assert.ok(a.notes.some((x) => /doubly robust estimator the small-sample jackknife is limited to 2,000 units/.test(x)));
  assert.equal(did.aggregate(fitX(201, 'c10', 5, 'dr'), 'simple', { bootstrap: false }).inference.method, 'jackknife-t', '201 units, doubly robust');
});

test('stored grid: reproduced at 300 reps; the default equals the method the rule names; shown intervals near nominal', () => {
  for (const [n, spec] of [[20, 'c1'], [20, 'c2'], [50, 'c3'], [50, 'c3:notyet'], [50, 'c12']]) {
    const s = grid.find((r) => r.n === n && r.design === spec), got = coverage(n, spec, 300, 199, ['before', 'jackknife', 'after']);
    const C = +/c(\d+)/.exec(spec)[1];
    for (const m of ['before', 'jackknife']) for (const kind of ['pointwise', 'simultaneous']) {
      // the stored jackknife column predates the rule; forcing the jackknife now keeps the floor (C < 3) and the band minimum (C < 4)
      const gone = m === 'jackknife' && (C < FEW_COMPARISON_BELOW || (kind === 'simultaneous' && C < BAND_COMPARISON_BELOW));
      const want = gone ? null : s[m][kind], have = got[m][kind];
      if (want === null) { assert.equal(have, null, spec + ' ' + n + ' ' + m); continue; }
      const mc = Math.sqrt(want * (1 - want) / 300) * (kind === 'pointwise' ? 1 : 1.2) + 0.01;
      assert.ok(Math.abs(have - want) <= 4 * mc, spec + ' ' + n + ' ' + m + ' ' + kind + ': ' + have + ' vs stored ' + want);
    }
    const rule = ruleOf({ n, C });   // same seeds per method, so the default equals that method exactly
    if (rule === 'withheld') assert.equal(got.after.runs, 0, spec + ' ' + n);
    else assert.deepEqual(got.after, got[rule], spec + ' ' + n);
  }
  for (const r of grid) {
    const m = ruleOf(r); if (m === 'withheld') continue;
    const mc = 2 * Math.sqrt(0.05 * 0.95 / r.reps), band = r.C >= BAND_COMPARISON_BELOW ? r[m].simultaneous : null;
    if (m === 'before') { assert.ok(r[m].pointwise >= 0.93 - mc, r.design + ' ' + r.n); continue; }   // R's method rows: the plateau did-11 accepted at 20
    assert.ok(r[m].pointwise >= 0.94 - mc && (band ?? 1) >= 0.93 - mc, r.design + ' ' + r.n + ' ' + JSON.stringify(r[m]));
  }
  assert.ok(grid.filter((r) => r.C === 2).every((r) => r.jackknife.pointwise < 0.95 && r.before.pointwise < 0.85), 'the evidence for the floor of 3');
});

test('note coverage figures match the stored grid', () => {
  const pc = (rs, f) => { const v = rs.map(f).filter((x) => x !== null); return Math.round(100 * Math.min(...v)) + '% to ' + (Math.max(...v) >= 0.995 ? (100 * Math.max(...v)).toFixed(1) : Math.round(100 * Math.max(...v))) + '%'; };
  const few = grid.filter((r) => r.C < 3), jk = grid.filter((r) => r.C >= 3 && r.C < 20), b4 = jk.filter((r) => r.C >= 4), c3 = grid.filter((r) => r.design === 'c3');
  const below = run(50, 'c2', { bootstrap: false }).notes.join(' ');
  assert.ok(below.includes('R did 2.5.1: ' + pc(few, (r) => r.before.pointwise) + ' pointwise, bands ' + pc(few, (r) => r.before.simultaneous) + '; the jackknife: undefined at 1, ' + pc(few.filter((r) => r.C === 2), (r) => r.jackknife.pointwise) + ' at 2'), below);
  const ceil = did.aggregate(fitX(2001, 'c10', 5, 'dr'), 'simple', { bootstrap: false }).notes.join(' ');
  assert.ok(ceil.includes('R did 2.5.1: ' + pc(jk, (r) => r.before.pointwise) + ' pointwise, bands ' + pc(jk, (r) => r.before.simultaneous)), ceil);
  const shown = run(60, 'c3', { bootstrap: true }).notes.join(' ');
  assert.ok(shown.includes('covered ' + pc(jk, (r) => r.jackknife.pointwise) + ' and bands (4 or more comparison units, 5 above 200 units) ' + pc(b4, (r) => r.jackknife.simultaneous) + '; the usual ones ' + pc(jk, (r) => r.before.pointwise) + ' and ' + pc(jk, (r) => r.before.simultaneous)), shown);
  const lo = c3.find((r) => r.n === 20).jackknife.simultaneous, hi = c3.find((r) => r.n === 200).jackknife.simultaneous;
  assert.ok(shown.includes('(' + Math.round(100 * lo) + '% at 20 units, ' + Math.round(100 * hi) + '% at 200, in simulation)'), shown);
});
