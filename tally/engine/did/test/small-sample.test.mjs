// did-10: small-sample inference for Callaway-Sant'Anna below 20 units. Checks: (1) the jackknife (CV3) SE, the effective
// degrees of freedom, the t intervals and the 12-unit jackknife-score band against an oracle written here from the
// definitions (no engine code: cell effects as differences in mean changes, cohort-share weights, leave-one-unit-out
// refits); (2) the withholding rules ('jackknife-undefined' for a one-unit cohort, 'band-few-units' below 12);
// (3) 20 units unchanged (R did 2.5.1's method); (4) weights and covariates reach the leave-one-out refits;
// (5) the stored coverage grid (test/coverage-grid.json) rerun at 300 reps within Monte Carlo error.
// test/small-sample.R recomputes (1) with R did 2.5.1 leave-one-out refits (not yet run: no R in this session).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist } from './ref.mjs';
import { normal, panel, coverage } from './band-coverage.mjs';

const near = (a, b, tol = 1e-10) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
// ---- oracle: never-treated controls, varying base, no covariates, no weights
function cellsOf(units) {   // units: [{ g, y: [y1..yT] }]; returns Map 'g:t' -> att
  const T = units[0].y.length, gs = [...new Set(units.map((u) => u.g).filter((g) => g > 0))].sort((a, b) => a - b), m = new Map();
  for (const g of gs) for (let t = 2; t <= T; t++) {
    const b = t < g ? t - 1 : g - 1, ch = (u) => u.y[t - 1] - u.y[b - 1];
    const tr = units.filter((u) => u.g === g).map(ch), co = units.filter((u) => u.g === 0).map(ch);
    m.set(g + ':' + t, tr.reduce((s, v) => s + v, 0) / tr.length - co.reduce((s, v) => s + v, 0) / co.length);
  }
  return m;
}
function dynamicOf(units) {   // Map key -> att: 'overall' and event times
  const c = cellsOf(units), n = units.length, share = (g) => units.filter((u) => u.g === g).length / n, by = new Map();
  for (const [k, v] of c) { const [g, t] = k.split(':').map(Number), e = t - g; if (!by.has(e)) by.set(e, []); by.get(e).push([share(g), v]); }
  const out = new Map();
  for (const [e, l] of by) out.set(String(e), l.reduce((s, [p, v]) => s + p * v, 0) / l.reduce((s, [p]) => s + p, 0));
  const post = [...by.keys()].filter((e) => e >= 0);
  out.set('overall', post.reduce((s, e) => s + out.get(String(e)), 0) / post.length);
  return out;
}
function jack(units, fn) {   // CV3 SE, scores and effective clusters for every key
  const G = units.length, full = fn(units), loo = units.map((_, i) => fn(units.filter((__, j) => j !== i))), r = new Map();
  for (const k of full.keys()) {
    const v = loo.map((m) => m.get(k)), mean = v.reduce((s, x) => s + x, 0) / G, J = v.map((x) => Math.sqrt(G * (G - 1)) * (x - mean));
    const a = J.reduce((s, x) => s + x * x, 0), b = J.reduce((s, x) => s + x ** 4, 0);
    r.set(k, { att: full.get(k), se: Math.sqrt((G - 1) / G * v.reduce((s, x) => s + (x - mean) ** 2, 0)), J, df: Math.min(G - 1, a * a / b) });
  }
  return r;
}
const unitsOf = (d) => { const by = new Map(); d.id.forEach((id, i) => { if (!by.has(id)) by.set(id, { g: d.g[i], y: [] }); by.get(id).y[d.t[i] - 1] = d.y[i]; }); return [...by.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map((e) => e[1]); };
const dataOf = (n, design, seed = 5) => panel(n, normal(seed), design);

// did-11: 6 'thirds' and 19 'two' have cohorts of 2 units, now withheld (few-treated-units), so the oracle cases are
// 6 'half' and 19 'thirds'; 30 'k3two' and 50 'k5one' are the few-treated rule from 20 units.
test('jackknife SE, effective df and t intervals equal the oracle (dynamic aggregate and cells; 6, 8, 11, 19, 30, 50, 60 units; did-12: 10 and 4 comparison units)', () => {
  for (const [n, design] of [[6, 'half'], [8, 'half'], [11, 'thirds'], [19, 'thirds'], [30, 'k3two'], [50, 'k5one'], [60, 'c10'], [50, 'c4']]) {
    const d = dataOf(n, design), fit = did.attGt(d, { controlGroup: 'nevertreated' }), u = unitsOf(d);
    const a = did.aggregate(fit, 'dynamic', { bootstrap: false }), o = jack(u, dynamicOf);
    for (const it of [{ ...a.overall, key: 'overall' }, ...a.items]) {
      const w = o.get(String(it.key));
      assert.ok(near(it.att, w.att) && near(it.se, w.se) && near(it.df, w.df), n + ' ' + it.key + ': se ' + it.se + ' vs ' + w.se + ', df ' + it.df + ' vs ' + w.df);
      assert.ok(near(it.lower, w.att - dist.tInv(0.975, w.df) * w.se) && near(it.upper, w.att + dist.tInv(0.975, w.df) * w.se));
      assert.ok(Math.abs(it.se - it.seIf) > 1e-6, 'the old (influence-function) SE is kept apart as seIf');
    }
    const gt = did.groupTime(fit, { bootstrap: false }), oc = jack(u, cellsOf);
    for (const c of gt.cells) { const w = oc.get(c.g + ':' + c.t); assert.ok(near(c.se, w.se) && near(c.df, w.df) && near(c.upper, w.att + dist.tInv(0.975, w.df) * w.se)); }
  }
});

test('12 units: the band from all 2^12 sign vectors of the jackknife scores, mapped to t on the smallest df, equals the oracle', () => {
  const d = dataOf(12, 'thirds'), fit = did.attGt(d, { controlGroup: 'nevertreated' }), o = jack(unitsOf(d), dynamicOf);
  const a = did.aggregate(fit, 'dynamic', {}), items = a.items.map((it) => o.get(String(it.key))), G = 12, mx = [];
  for (let v = 0; v < 2 ** G; v++) mx.push(Math.max(...items.map((w) => Math.abs(w.J.reduce((s, x, i) => s + ((v >>> i) & 1 ? x : -x), 0) / G) / w.se)));
  mx.sort((x, y) => x - y);
  const h = (mx.length - 1) * 0.95, lo = Math.floor(h), c = mx[lo] + (h - lo) * (mx[lo + 1] - mx[lo]);
  const df = Math.min(...items.map((w) => w.df)), crit = dist.tInv(1 - dist.normSf(c), df);
  assert.equal(a.band.enumerate, true); assert.equal(a.band.scale, 'jackknife-t');
  assert.ok(near(a.band.critNormal, c) && near(a.band.df, df) && near(a.band.crit, crit), a.band.crit + ' vs ' + crit);
  a.items.forEach((it, k) => { assert.ok(near(it.seBoot, items[k].se)); assert.ok(near(it.bandUpper, it.att + crit * items[k].se)); });
});

// did-11: a one-unit cohort now gives 'few-treated-units' (before: 'jackknife-undefined'); the jackknife-undefined path is
// kept for a refit that loses its comparison group (one never-treated unit).
test('a one-unit cohort: intervals and bands withheld (few-treated-units), estimates and the influence-function SE kept', () => {
  const d = dataOf(8, 'thirds');   // cohorts of 2, 2 and 4; move unit 1 into its own cohort at 4
  for (let i = 0; i < d.id.length; i++) if (d.id[i] === 1) d.g[i] = 4;
  const fit = did.attGt(d, { controlGroup: 'nevertreated' }), a = did.aggregate(fit, 'dynamic', { draws: 199 });
  assert.equal(a.inference.ok, false); assert.equal(a.inference.reason, 'few-treated-units'); assert.equal(a.bandInference.reason, 'few-treated-units');
  assert.equal(a.inference.treated, 1); assert.equal(a.inference.cohort, 3);   // cohorts 3 and 4 both have 1 unit; the first is named
  assert.equal(a.warning, 'few-treated-units');
  for (const it of [a.overall, ...a.items]) { assert.equal(it.lower, null); assert.equal(it.upper, null); assert.ok(Number.isFinite(it.att) && Number.isFinite(it.se)); }
  assert.ok(a.items.every((it) => it.bandLower === null)); assert.equal(a.band, undefined);
  assert.ok(a.notes.some((x) => /has 1 unit: with fewer than 3/.test(x)));
  assert.equal(did.groupTime(fit, {}).inference.reason, 'few-treated-units');
});

// did-12: one never-treated unit is now 'few-comparison-units' (test/comparison.test.mjs); the jackknife-undefined path is
// kept by a covariate that only one comparison unit has, so the refit without it cannot estimate.
test('a refit that cannot estimate (covariate held by one comparison unit): intervals withheld (jackknife-undefined)', () => {
  const d = dataOf(8, 'half');   // 4 treated at 4, 4 never
  const one = { ...d, g: d.g.slice() };
  for (let i = 0; i < one.id.length; i++) if ([6, 7, 8].includes(one.id[i])) one.g[i] = 5;
  assert.equal(did.aggregate(did.attGt(one, { controlGroup: 'nevertreated' }), 'dynamic', { draws: 199 }).inference.reason, 'few-comparison-units', 'one never-treated unit');
  d.x = { x1: d.id.map((id) => (id === 8 ? 1 : 0)) };
  const a = did.aggregate(did.attGt(d, { controlGroup: 'nevertreated', estMethod: 'reg' }), 'dynamic', { draws: 199 });
  assert.equal(a.inference.reason, 'jackknife-undefined'); assert.equal(a.inference.unit, '8'); assert.ok(a.notes.some((x) => /cannot be computed/.test(x)));
});

test('6 to 11 units: bands withheld (band-few-units); 12 to 19: bands shown with the jackknife note', () => {
  for (const n of [6, 11]) {
    const a = did.aggregate(did.attGt(dataOf(n, 'half'), { controlGroup: 'nevertreated' }), 'dynamic', { draws: 199 });
    assert.equal(a.bandInference.reason, 'band-few-units'); assert.equal(a.band, undefined); assert.ok(a.items.every((it) => it.bandUpper === null));
    assert.ok(a.notes.some((x) => /bands are withheld below 12/.test(x)));
    assert.equal(did.aggregate(did.attGt(dataOf(n, 'half'), { controlGroup: 'nevertreated' }), 'dynamic', { draws: 199, weights: 'normal' }).ok, false, 'bad options still refused');
  }
  const b = did.aggregate(did.attGt(dataOf(16, 'half'), { controlGroup: 'nevertreated' }), 'dynamic', { draws: 199, seed: 2 });
  assert.ok(Number.isFinite(b.band.crit) && b.band.crit > b.band.critNormal); assert.ok(b.notes.some((x) => /jackknife scores/.test(x)));
});

// did-11: 20 'thirds' (cohorts of 6) now takes the jackknife; R's method stays where every cohort has 20 or more units.
test('every cohort of 20 or more units (44 units): R did 2.5.1 method unchanged (default equals smallSample: false, no seIf)', () => {
  const fit = did.attGt(dataOf(44, 'half'), { controlGroup: 'nevertreated' });
  const a = did.aggregate(fit, 'dynamic', { draws: 199, seed: 4 }), r = did.aggregate(fit, 'dynamic', { draws: 199, seed: 4, smallSample: false });
  assert.deepEqual(a, r); assert.equal(a.overall.seIf, undefined);
  assert.ok(near(a.overall.upper, a.overall.att + dist.normInv(0.975) * a.overall.se, 1e-14));
});

test('few treated units from 20 units (did-11): jackknife below 20 per cohort, withheld below 3, smallest cohort counts, R on request', () => {
  const run = (n, design, o = {}, cg = 'nevertreated') => did.aggregate(did.attGt(dataOf(n, design), { controlGroup: cg }), 'dynamic', { draws: 199, seed: 3, ...o });
  const a = run(20, 'thirds');
  assert.equal(a.inference.method, 'jackknife-t'); assert.ok(a.overall.seIf > 0 && a.overall.se !== a.overall.seIf);
  assert.ok(a.notes.some((x) => /smallest treated cohort \(first treated at 3\) has only 6 units/.test(x)));
  for (const [n, design, cg] of [[50, 'k2one'], [30, 'k1two', 'notyettreated'], [21, 'two']]) {
    const b = run(n, design, {}, cg);
    assert.equal(b.inference.reason, 'few-treated-units', n + ' ' + design); assert.equal(b.overall.lower, null); assert.equal(b.band, undefined);
    assert.ok(Number.isFinite(b.overall.se));
    const r = run(n, design, { smallSample: false }, cg);
    assert.ok(Number.isFinite(r.overall.lower) && r.inference.ok, 'smallSample: false gives R did 2.5.1 method');
  }
  assert.equal(run(30, 'uneq3_15').inference.method, 'jackknife-t', 'smallest cohort 3: jackknife');
  assert.equal(run(30, 'uneq2_15').inference.reason, 'few-treated-units', 'smallest cohort 2 withholds the whole aggregate');
  const c = run(30, 'k4two', {}, 'notyettreated');
  assert.equal(c.inference.method, 'jackknife-t'); assert.ok(Number.isFinite(c.band.crit) && c.band.scale === 'jackknife-t');
  const c3 = run(30, 'k3two', {}, 'notyettreated');   // 3 treated per cohort: intervals, no band
  assert.equal(c3.inference.method, 'jackknife-t'); assert.ok(Number.isFinite(c3.overall.lower)); assert.equal(c3.band, undefined);
  assert.equal(c3.bandInference.reason, 'band-few-treated-units'); assert.ok(c3.items.every((it) => it.bandLower === null && Number.isFinite(it.lower)));
  assert.ok(c3.notes.some((x) => /bands are withheld: the smallest treated cohort has 3 units/.test(x)));
  assert.equal(run(40, 'k20one').inference.method, undefined, '20 treated: R method');
  assert.equal(run(40, 'k19one').inference.method, 'jackknife-t', '19 treated: jackknife');
});

// did-13: without covariates the jackknife is the fast exact leave-one-out at any size (test/fast-jackknife.test.mjs); the
// 200-unit ceiling stays for covariates (refits). Changed expectation: 201 units without covariates gave 'few-treated-units'.
const withX = (d) => ({ ...d, x: { x1: d.y.map((_, i) => Math.cos(i)) } });
test('above 200 units with a cohort of 3 to 19: the fast jackknife without covariates and with outcome regression (did-14); doubly robust withheld above 2,000 (maxUnits), forced by smallSample: jackknife', () => {
  assert.equal(did.aggregate(did.attGt(dataOf(201, 'k5one'), { controlGroup: 'nevertreated' }), 'simple', { bootstrap: false }).inference.method, 'jackknife-t', '201 units, no covariates');
  assert.equal(did.aggregate(did.attGt(withX(dataOf(201, 'k5one')), { controlGroup: 'nevertreated', estMethod: 'reg' }), 'simple', { bootstrap: false }).inference.method, 'jackknife-t', '201 units, outcome regression');
  const fit = did.attGt(withX(dataOf(2001, 'k5one')), { controlGroup: 'nevertreated', estMethod: 'dr' });
  const a = did.aggregate(fit, 'simple', { bootstrap: false });
  assert.equal(a.inference.reason, 'few-treated-units'); assert.equal(a.inference.maxUnits, 2000); assert.equal(a.inference.minimum, 20); assert.equal(a.overall.lower, null);
  assert.ok(a.notes.some((x) => /with covariates and the doubly robust estimator the small-sample jackknife is limited to 2,000 units .*this panel has 2001/.test(x)), a.notes.join(' '));
  const f = did.aggregate(did.attGt(withX(dataOf(201, 'k5one')), { controlGroup: 'nevertreated', estMethod: 'dr' }), 'simple', { bootstrap: false });
  assert.equal(f.inference.method, 'jackknife-t', '201 units, doubly robust');
  assert.ok(did.aggregate(fit, 'simple', { bootstrap: false, smallSample: false }).inference.ok);
  const forced = did.aggregate(fit, 'simple', { bootstrap: false, smallSample: 'jackknife' });   // review finding did-14: the force still works with covariates
  assert.equal(forced.inference.method, 'jackknife-t'); assert.ok(Number.isFinite(forced.overall.lower));
});

test('weights and covariates reach the leave-one-out refits', () => {
  const d = dataOf(9, 'half', 11);
  d.w = d.id.map((id) => 1 + (id % 3)); d.x = { x1: d.id.map((id, i) => Math.sin(id * 1.7) + 0.01 * d.t[i]) };
  for (const est of ['reg', 'dr']) {
    const fit = did.attGt(d, { controlGroup: 'nevertreated', estMethod: est });
    assert.equal(fit.ok, true, fit.message);
    const a = did.aggregate(fit, 'simple', { bootstrap: false }), ids = [...new Set(d.id)];
    const loo = ids.map((id) => { const k = d.id.map((v) => v !== id), p = (arr) => arr.filter((_, i) => k[i]);
      return did.aggregate(did.attGt({ id: p(d.id), t: p(d.t), y: p(d.y), g: p(d.g), w: p(d.w), x: { x1: p(d.x.x1) } }, { controlGroup: 'nevertreated', estMethod: est }), 'simple', { bootstrap: false }).overall.att; });
    const m = loo.reduce((s, v) => s + v, 0) / 9, se = Math.sqrt(8 / 9 * loo.reduce((s, v) => s + (v - m) ** 2, 0));
    assert.ok(near(a.overall.se, se, 1e-12), est + ': ' + a.overall.se + ' vs ' + se);
  }
});

test('stored coverage grid reproduced at 300 reps within Monte Carlo error; every shown interval near nominal (did-10, did-11)', () => {
  const grid = JSON.parse(readFileSync(new URL('./coverage-grid.json', import.meta.url), 'utf8')).rows;
  const cases = [...['thirds', 'half'].flatMap((d) => [5, 6, 8, 11, 12, 20].map((n) => [d, n])), ['k2one', 30], ['k5two:notyet', 30]];
  for (const [design, n] of cases) {
    const s = grid.find((r) => r.n === n && r.design === design), got = coverage(n, design, 300, 199);
    for (const m of ['before', 'after']) for (const kind of ['pointwise', 'simultaneous']) {
      const want = s[m][kind], have = got[m][kind];
      if (want === null) { assert.equal(have, null, design + ' ' + n + ' ' + m + ' ' + kind + ' withheld'); continue; }
      const mc = Math.sqrt(want * (1 - want) / 300) * (kind === 'pointwise' ? 1 : 1.2) + 0.01;   // + draws and clustering slack
      assert.ok(Math.abs(have - want) <= 4 * mc, design + ' ' + n + ' ' + m + ' ' + kind + ': ' + have + ' vs stored ' + want);
    }
  }
  for (const r of grid) {
    if (r.n < 6 || r.after.pointwise === null || JSON.stringify(r.after) === JSON.stringify(r.before)) continue;   // R's method rows (k20one) are the reference, not the rule
    const mc = 2 * Math.sqrt(0.05 * 0.95 / r.reps);   // 500-rep rows at 100 and 200 units have the wider allowance
    if (r.n < 20 && !/^k|^uneq/.test(r.design)) assert.ok(r.after.pointwise >= 0.9 && (r.after.simultaneous ?? 1) >= 0.9, r.design + ' ' + r.n);
    else assert.ok(r.after.pointwise >= 0.94 - mc && (r.after.simultaneous ?? 1) >= 0.93 - mc, r.design + ' ' + r.n + ' ' + JSON.stringify(r.after));
  }
  for (const r of grid.filter((x) => /^k[12](one|two)/.test(x.design) || x.design === 'two')) assert.equal(r.after.runs, 0, 'withheld below 3 treated: ' + r.design + ' ' + r.n);
  for (const r of grid.filter((x) => x.design.startsWith('uneq14_14') || (x.design === 'half' && x.n === 5))) assert.equal(r.after.runs, 0, 'did-12: withheld below 3 comparison units: ' + r.design + ' ' + r.n);
});

test('the jackknife refits a copy: changing the caller\'s data after attGt does not change the SE (review finding)', () => {
  const d = dataOf(8, 'half'), fit = did.attGt(d, { controlGroup: 'nevertreated' }), before = did.aggregate(fit, 'simple', { bootstrap: false }).overall.se;
  for (let i = 0; i < d.y.length; i++) d.y[i] *= 3;
  assert.equal(did.aggregate(fit, 'simple', { bootstrap: false }).overall.se, before);
});

test('note coverage figures match the stored grid (review finding did-11)', () => {
  const g = JSON.parse(readFileSync(new URL('./coverage-grid.json', import.meta.url), 'utf8')).rows;
  const c = (d, n) => { const m = /^k(\d+)/.exec(d), q = /^uneq(\d+)_(\d+)/.exec(d); return m ? +m[1] : q ? Math.min(+q[1], +q[2]) : d === 'two' ? 2 : d === 'half' ? Math.ceil(n / 2) : Math.floor(n / 3); };
  const pc = (rs, f) => { const v = rs.map(f).filter((x) => x !== null); return Math.round(100 * Math.min(...v)) + '% to ' + (Math.max(...v) >= 0.995 ? (100 * Math.max(...v)).toFixed(1) : Math.round(100 * Math.max(...v))) + '%'; };
  const few = g.filter((r) => c(r.design, r.n) < 3 && r.n >= 5), jk = g.filter((r) => r.n >= 20 && c(r.design, r.n) >= 3 && c(r.design, r.n) < 20 && !r.design.startsWith('uneq14'));   // uneq14: 2 comparison units (did-12)
  const below = did.aggregate(did.attGt(dataOf(30, 'k2one'), { controlGroup: 'nevertreated' }), 'dynamic', { bootstrap: false }).notes.join(' ');
  assert.ok(below.includes('R did 2.5.1: ' + pc(few, (r) => r.before.pointwise) + ' pointwise, bands ' + pc(few, (r) => r.before.simultaneous)), below);
  const ceil = did.aggregate(did.attGt(withX(dataOf(2001, 'k5one')), { controlGroup: 'nevertreated', estMethod: 'dr' }), 'simple', { bootstrap: false }).notes.join(' ');
  assert.ok(ceil.includes('R did 2.5.1: ' + pc(jk, (r) => r.before.pointwise) + ' pointwise, bands ' + pc(jk, (r) => r.before.simultaneous)), ceil);
  const shown = did.aggregate(did.attGt(dataOf(30, 'k5one'), { controlGroup: 'nevertreated' }), 'dynamic', { bootstrap: false }).notes.join(' ');
  assert.ok(shown.includes('covered ' + pc(jk, (r) => r.after.pointwise) + ' and bands (4 or more treated, 5 above 200 units) ' + pc(jk, (r) => r.after.simultaneous) + '; the usual ones ' + pc(jk, (r) => r.before.pointwise) + ' and ' + pc(jk, (r) => r.before.simultaneous)), shown);
});
