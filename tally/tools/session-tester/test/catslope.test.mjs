// Tester wiring 4b, part 2 (19 November 2026): a category read over time, compared between groups ("how fast it
// changes"), routed to the engine's catslope (tally/engine/results/clusteredcat.mjs) for individuals and shared holders.
// The numbers: the engine's own R references (tally/engine/results/test/refs-catslope.json, from make_refs_catslope.R)
// laid out as a session's wide rows (one row per subject, one column per time) and run through results.js.
// Run from tally/: node --test tools/session-tester/test/catslope.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';
import { facts } from './grid.mjs';

const here = resolve(import.meta.dirname, '..');
const T = load(), C = T.C, D = T.D;
const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
const R = g.TrialResults;
const REF = JSON.parse(readFileSync(resolve(here, '..', '..', 'engine/results/test/refs-catslope.json'), 'utf8'));
const near = (a, b, w) => assert.ok(Math.abs(a - b) <= 1e-6 * (1 + Math.abs(b)), `${w}: ${a} vs ${b}`);
const mat = v => (Array.isArray(v) ? (Array.isArray(v[0]) ? v : [v]) : [[v]]);
const run = (d, sides, ch) => { g.TallyEngineA = ENGINE; try { return R.shown(d, sides, ch); } finally { delete g.TallyEngineA; } };
const base = { kind: 'category', amounts: 'one', sexQ: undefined, second: 'no', lineQ: null, when: 'daily', course: 'speed', unit: 'subject', cross: 'no', several: false, again: 'nd', recognisable: 'nd' };

// a reference dataset as a session's rows: id, side, (holder), one column per time; a reading not taken is a blank
function asSession(ref, holder) {
  const X = ref.data, ids = [...new Set(X.id)], ts = [...new Set(X.t)].sort((a, b) => a - b);
  const columns = ['id', 'side'].concat(holder ? ['holder'] : [], ts.map(t => 'day ' + t));
  const rows = ids.map(s => {
    const i0 = X.id.indexOf(s), r = [s, X.g[i0]].concat(holder ? [holder(s)] : []);
    ts.forEach(t => { const i = X.id.findIndex((v, i) => v === s && X.t[i] === t); r.push(i < 0 ? '' : X.y[i]); });
    return r;
  });
  return { columns, rows, times: ts.map(t => ({ col: 'day ' + t, t })) };
}
const chOf = cluster => ({ id: 'catslope', name: C.TEST_NAMES.catslope, slope: true, cluster, k: 2 });

for (const id of ['two-groups-3cat', 'three-groups-3cat', 'two-groups-4cat-dropout']) test(`${id}: through results.js, each ratio, CR2 SE, df and P match R`, () => {
  const ref = REF.cases.find(c => c.id === id), sides = ref.groups.slice();
  const r = run(asSession(ref), sides, chOf(false));
  assert.equal(r.source, 'engine'); assert.equal(r.ok, true, r.message);
  const e = r.engine; assert.equal(e.analysis, 'category_slope'); assert.equal(e.cluster, 'subject'); assert.equal(e.model.clusters, ref.G);
  const coef = mat(ref.coef), se = mat(ref.seCr2), df = mat(ref.df), pR = mat(ref.pR);
  assert.equal(e.effect.contrasts.length, (ref.groups.length - 1) * (ref.levels.length - 1));
  for (const row of e.effect.contrasts) {
    const k = ref.levels.indexOf(row.outcome[0]) - 1, a = ref.groups.indexOf(row.of[0]) - 1;
    assert.equal(row.outcome[1], ref.levels[0]); assert.equal(row.of[1], ref.groups[0]);
    near(row.logEstimate, coef[k][a], 'log ratio'); near(row.se, se[k][a], 'CR2 se'); near(row.df, df[k][a], 'df'); near(row.p, pR[k][a], 'p');
    const nm = `effect: ratio of relative risk ratios per unit of time, ${row.of.join(' against ')}, ${row.outcome.join(' against ')}`;
    const L = Object.fromEntries(r.lines.map(x => [x[0], x[1]]));
    near(L[nm], row.estimate, 'line'); near(L[nm + ': p'], row.p, 'line p');
  }
  const L = r.lines.map(x => x[0]);
  assert.ok(L.includes('caution') && r.lines.some(x => x[1] === 'time trend assumed linear'));
  if (id.includes('dropout')) assert.ok(r.lines.some(x => x[0] === 'readings left out: blank' && x[1] > 0));
});

test('shared holders: the holder is the cluster, each subject inside it; one subject a holder gives the subject result', () => {
  const ref = REF.cases.find(c => c.id === 'two-groups-3cat'), sides = ref.groups.slice();
  const one = run(asSession(ref, s => 'H' + s), sides, chOf(true)), plain = run(asSession(ref), sides, chOf(false));
  assert.equal(one.engine.cluster, 'holder'); near(one.engine.test.p, plain.engine.test.p, 'P');
  const ids = [...new Set(ref.data.id)], three = run(asSession(ref, s => 'c' + Math.floor(ids.indexOf(s) / 3)), sides, chOf(true));
  assert.equal(three.engine.ok, true, three.message); assert.equal(three.engine.model.clusters, 6);
});

test('engine refusals and missing times go through the refusal plumbing', () => {
  const ref = REF.cases.find(c => c.id === 'two-groups-3cat'), d = asSession(ref);
  const few = { ...d, rows: d.rows.filter(r => r[1] !== ref.groups[1]).concat(d.rows.filter(r => r[1] === ref.groups[1]).slice(0, 2)) };
  const r = run(few, ref.groups.slice(), chOf(false));
  assert.equal(r.ok, false); assert.equal(r.source, 'engine'); assert.match(r.message, /refused/);
  const nt = run({ ...d, times: d.times.map((x, i) => (i ? x : { col: x.col, t: '' })) }, ref.groups.slice(), chOf(false));
  assert.equal(nt.source, 'refused'); assert.match(nt.message, /no time/);
});

test('the chooser: a category read over time, how fast it changes, goes to catslope; with more asked it is refused', () => {
  const ch = C.choose(facts(base));
  assert.equal(ch.id, 'catslope'); assert.equal(ch.slope, true); assert.ok(!ch.cluster);
  const sh = C.choose(facts({ ...base, unit: 'shared' })); assert.equal(sh.id, 'catslope'); assert.equal(sh.cluster, true);
  for (const q of [{ sexQ: 'yes' }, { second: 'yes' }, { lineQ: 'allow' }, { unit: 'pool' }]) {
    const b = C.choose(facts({ ...base, ...q })); assert.ok(!b.id || b.describe, JSON.stringify(q)); assert.equal(b.blockers.code, 'speed_kind', JSON.stringify(q));
  }
  const small = facts({ ...base, unit: 'shared' }); small.holders = { shared: true, H: 4, perSide: 2, per: 4 };
  assert.equal(C.choose(small).blockers.code, 'few_holders_cluster');
  assert.equal(C.choose(facts({ ...base, course: 'last' })).id === 'catslope', false);
  assert.equal(C.choose(facts({ ...base, kind: 'yesno' })).blockers.code, 'speed_kind');
});

test('made-up data: categories at each time from dummy.js run through to the engine', () => {
  for (const holders of [null, [6, 6]]) {
    const spec = { kind: 'category', slope: { times: [0, 7, 14, 21], unit: 'days' }, sides: ['a', 'b'], effects: [0, 0], sizes: [20, 20], seed: 3, ...(holders ? { holders, per: 3, icc: 0.1 } : {}) };
    const d = D.make(spec);
    assert.deepEqual(d.times.map(x => x.t), [0, 7, 14, 21]);
    const ch = chOf(!!holders); if (holders) ch.unitCol = 'holder';
    const r = run(d, ['a', 'b'], ch);
    assert.equal(r.ok, true, r.message); assert.equal(r.engine.analysis, 'category_slope'); assert.equal(r.engine.cluster, holders ? 'holder' : 'subject');
  }
});
