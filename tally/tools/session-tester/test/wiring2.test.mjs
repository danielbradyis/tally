// Engine wiring 2 (19 November 2026): the routes to tests only the statistics engine computes (icluster, coxinteraction,
// vialfrailty, clusteredcat), their made-up data and engine input, and the rank tests from the engine only.
// Run from tally/: node --test tools/session-tester/test/wiring2.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';

const here = resolve(import.meta.dirname, '..');
const T = load(), C = T.C;
const W = { subjects: 'flies', subject: 'fly', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const fly = extra => Object.assign({ differs: 'yes', kind: 'time', amounts: 'one', cross: 'no', unsure: [], words: W, positive: true, blocks: [], tied: [],
  holders: { shared: true, H: 20, perSide: 10, per: 5 }, several: null, reps: null, covariates: [], covariatesNot: [], allReach: true }, extra);
const line = { count: 2, q: 'yes', named: true, each: false };

// results.js in this test's own global, with the engine, as engine-wiring.test.mjs does
const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
const R = g.TrialResults;
function shownFor(ch, spec, f2) {
  const d = T.D.make(spec); g.TallyEngineA = ENGINE;
  try {
    const r = R.shown(d, spec.sides, ch, f2);
    // the result shown is the engine's on the same rows: a direct index.mjs call gives the same object
    if (r.source === 'engine') { const q = R.input(d, spec.sides, ch, f2); assert.equal(JSON.stringify(r.engine), JSON.stringify(ENGINE[q.id](q.input, q.options)), ch.id); }
    return { d, r };
  } finally { delete g.TallyEngineA; }
}
const two = ['control', 'treated'];

test('Daniel\'s fly study: shared vials, checks once a day, the line question -> icluster, run by the engine', () => {
  for (const checks of ['daily', 'days23']) {
    const ch = C.choose(fly({ checks, lines: line }));
    assert.equal(ch.id, 'icluster', checks); assert.equal(ch.cluster, true); assert.equal(ch.f2, 'strain'); assert.equal(ch.factors, 'two');
  }
  const ch = C.choose(fly({ checks: 'daily', lines: line }));
  const spec = { kind: 'time', sides: two, effects: [0, 6], holders: [8, 8], per: 6, factor2: ['strain 1', 'strain 2'], factor2col: 'strain', typical: 10, followUp: 20, checks: 'daily', icc: 0.1, seed: 11 };
  const { d, r } = shownFor(ch, spec, 'strain');
  assert.ok(d.columns.includes('last seen alive') && d.columns.includes('found dead') && !d.columns.includes('time'));
  assert.ok(d.rows.every(q => Number.isInteger(q[d.columns.indexOf('last seen alive')])), 'checks once a day: whole days');
  assert.equal(r.source, 'engine', r.engineWhy); assert.equal(r.engineId, 'icluster');
  assert.equal(r.engine.analysis, 'icluster');
  const q = R.input(d, two, ch, 'strain');
  assert.equal(new Set(q.input.cluster).size, 16, 'the vial is the cluster');
  assert.deepEqual(q.options.treatmentLevels, two);
});

test('icluster refusals stay plain words: fewer than 5 vials', () => {
  const ch = C.choose(fly({ checks: 'daily', lines: line }));
  const { r } = shownFor(ch, { kind: 'time', sides: two, effects: [0, 6], holders: [2, 2], per: 6, factor2: ['strain 1', 'strain 2'], factor2col: 'strain', typical: 10, followUp: 20, checks: 'daily', seed: 12 }, 'strain');
  assert.equal(r.ok, false); assert.equal(r.source, 'engine');
  assert.match(r.message, /^The statistics engine refused this analysis: /); assert.ok(!/_/.test(r.message), r.message);
});

test('fly row 11, shared vials checked more often than daily: under 5 vials a side falls back with a caution, never the clustered Cox', () => {
  for (const perSide of [2, 3, 4]) {
    const r = C.choose(fly({ lines: line, holders: { shared: true, H: 2 * perSide, perSide, per: 5 } }));
    assert.equal(r.id, null, perSide + ' a side'); assert.ok(r.unsupported);
    assert.match(r.cautions.join(' '), /fewer than 5 vials on each side/);
  }
  assert.match(C.choose(fly({ lines: line, holders: { shared: true, H: 2, perSide: 1, per: 5 } })).unsupported, /fewer than 2 vials/);
  assert.equal(C.choose(fly({ checks: 'daily', lines: line, holders: { shared: true, H: 8, perSide: 4, per: 5 } })).id, 'icluster');
  const five = C.choose(fly({ lines: line, holders: { shared: true, H: 10, perSide: 5, per: 5 } }));
  assert.equal(five.id, 'coxinteraction'); assert.equal(five.cluster, true);
  const own = C.choose(fly({ lines: line, holders: { shared: false, perSide: 3 } }));
  assert.equal(own.id, 'coxinteraction'); assert.equal(own.cluster, false);
});
test('the line question with times otherwise: coxinteraction (the vial as the cluster when shared); refused for a crossover or 3 sides', () => {
  const sh = C.choose(fly({ lines: line }));
  assert.equal(sh.id, 'coxinteraction'); assert.equal(sh.cluster, true);
  const alone = C.choose(fly({ lines: line, holders: { shared: false } }));
  assert.equal(alone.id, 'coxinteraction'); assert.equal(alone.cluster, false);
  const x = C.choose(fly({ lines: line, cross: 'both', holders: { shared: false } }));
  assert.ok(!['coxinteraction', 'icluster'].includes(x.id), 'never for one after the other');
  const k3 = C.choose(fly({ checks: 'daily', lines: line, amounts: 'amounts' }));
  assert.equal(k3.id, null); assert.match(k3.unsupported, /3 sides/);
  // engine wiring 3: two controls are now run in turn (wiring3.test.mjs); 3 sides keep the refusal
  assert.equal(k3.blockers.code, 'line_each_control_time');
  const spec = { kind: 'time', sides: two, effects: [0, 6], holders: [8, 8], per: 6, factor2: ['strain 1', 'strain 2'], factor2col: 'strain', typical: 10, followUp: 20, icc: 0.1, seed: 13 };
  const { r } = shownFor(sh, spec, 'strain');
  assert.equal(r.source, 'engine', r.engineWhy); assert.equal(r.engineId, 'coxinteraction');
});

test('lifespan in shared vials (every fly dies, exact times) -> vialfrailty, run by the engine; daily checks keep the refusal', () => {
  const ch = C.choose(fly({}));
  assert.equal(ch.id, 'vialfrailty'); assert.equal(ch.cluster, true);
  assert.equal(C.choose(fly({ checks: 'daily' })).blockers.code, 'shared_daily');
  assert.equal(C.choose(fly({ cross: 'both' })).blockers.code, 'cross_time');
  const { r } = shownFor(ch, { kind: 'time', sides: two, effects: [0, 5], holders: [6, 6], per: 5, typical: 10, followUp: 40, icc: 0.1, seed: 14 });
  assert.equal(r.source, 'engine', r.engineWhy); assert.equal(r.engineId, 'vialfrailty');
  assert.ok(r.ok, r.message);
});

test('a category in shared holders, not a crossover -> clusteredcat, run by the engine; a crossover keeps its refusal', () => {
  const f = fly({ kind: 'category', allReach: undefined });
  const ch = C.choose(f);
  assert.equal(ch.id, 'clusteredcat'); assert.equal(ch.cluster, true);
  assert.equal(C.choose(Object.assign({}, f, { cross: 'both' })).inTurn, true);   // tester wiring 4a: clusteredcat in turn
  const { r } = shownFor(ch, { kind: 'category', sides: two, effects: [0, 0], holders: [8, 8], per: 6, outcomes: 3, icc: 0.1, seed: 15 });
  assert.equal(r.source, 'engine', r.engineWhy); assert.equal(r.engineId, 'clusteredcat');
});

test('engine-only tests: analyse.js gives no number of its own and power.js gives no figure', () => {
  for (const id of ['vialfrailty', 'coxinteraction', 'icluster', 'clusteredcat']) {
    const a = T.A.run({ columns: ['id', 'side'], rows: [] }, two, { id, name: C.TEST_NAMES[id] });
    assert.equal(a.ok, false); assert.ok(a.engineOnly);
    const p = T.PW.plan({ spec: { seed: 1, effects: [0, 1] }, choice: { id, name: C.TEST_NAMES[id] }, sides: two });
    assert.equal(p.ok, false); assert.match(p.why, /statistics engine only/);
  }
  assert.deepEqual([...T.A.ENGINE_ONLY].sort(), [...C.ENGINE_ONLY].sort());
});

test('the rank tests come from the engine only: Mann-Whitney, Mann-Whitney on counts, the rank crossover', () => {
  const x = [3, 4, 4, 5, 6, 2, 5], y = [1, 2, 2, 3, 3, 4, 1, 2];
  const a = T.A.mannWhitney(x, y), e = ENGINE.mannwhitney([{ name: 'a', values: y }, { name: 'b', values: x }]);
  assert.equal(a.p, e.test.p); assert.equal(a.U1, e.test.value);
  // U counts the pairs in which x is larger, ties a half
  let u = 0; for (const xi of x) for (const yi of y) u += xi > yi ? 1 : xi === yi ? 0.5 : 0;
  assert.equal(a.U1, u);
  for (const [kind, spec] of [['score', { kind: 'score', sides: two, effects: [0, 1], sizes: [15, 14], typical: 3, sd: 1, lowest: 1, highest: 5, seed: 21 }], ['count', { kind: 'count', sides: two, effects: [0, 6], sizes: [16, 16], typical: 20, sd: 7, seed: 22 }]]) {
    const ch = C.choose({ differs: 'yes', kind, cross: 'one', amounts: 'one', when: 'end', words: W, unsure: [], blocks: [], tied: [], holders: { shared: false } });
    assert.equal(ch.id, 'mannwhitney', kind);
    const d = T.D.make(spec), r = T.A.run(d, two, ch), U = T.A.units(d, two, ch);
    const direct = ENGINE.mannwhitney(two.map((s, i) => ({ name: s, values: U[i].map(o => o.y) })));
    assert.equal(r.lines.find(l => l[0] === 'p')[1], direct.test.p, kind);
  }
  const chX = C.choose({ differs: 'yes', kind: 'score', cross: 'both', amounts: 'one', when: 'end', words: W, unsure: [], blocks: [], tied: [], holders: { shared: false } });
  assert.equal(chX.id, 'xoverrank');
  const dX = T.D.make({ kind: 'score', cross: true, sides: two, effects: [0, 0.6], sizes: [30], typical: 4, sd: 1.5, lowest: 1, highest: 7, rho: 0.5, seed: 23 });
  const rX = T.A.run(dX, two, chX), q = { ...chX };
  const ex = ENGINE.xoverrank(...(() => { g.TrialAnalyse = T.A; const i = R.input(dX, two, q); return [i.input, i.options]; })());
  assert.equal(rX.lines.find(l => l[0] === 'p')[1], ex.test.p);
  // without the engine: a refusal in plain words, never a second answer
  const ctx = load(); delete ctx.A; const bare = vm.createContext({ console });
  vm.runInContext(readFileSync(resolve(here, '..', '..', 'source/web/stats.js'), 'utf8'), bare);
  vm.runInContext(readFileSync(resolve(here, 'analyse.js'), 'utf8'), bare);
  const m = bare.TrialAnalyse.mannWhitney(x, y);
  assert.equal(m.ok, false); assert.match(m.message, /has not loaded/);
});

test('scores or counts with two questions -> ordinal2 or nbtwoway, run by the engine (CHOOSER-GAPS.md pattern 3)', async () => {
  const { facts } = await import('./grid.mjs');
  for (const [kind, id, spec] of [['score', 'ordinal2', { kind: 'score', typical: 3, sd: 1, lowest: 1, highest: 5 }], ['count', 'nbtwoway', { kind: 'count', typical: 20, sd: 7 }]]) {
    const f = facts({ kind, amounts: 'one', sexQ: undefined, second: 'yes', lineQ: null, when: 'end', unit: 'subject', cross: 'no', several: false });
    const ch = C.choose(f);
    assert.equal(ch.id, id, kind); assert.equal(ch.factors, 'two'); assert.equal(ch.f2, 'second');
    assert.equal(C.choose(Object.assign({}, f, { holders: { shared: true, H: 20, perSide: 10, per: 4 } })).id === id, false, 'not on holder means');
    const { r } = shownFor(ch, Object.assign({ sides: two, effects: [0, 1], sizes: [20, 20], factor2: ['level 1', 'level 2'], factor2col: 'second', seed: 31 }, spec), 'second');
    assert.equal(r.source, 'engine', r.engineWhy); assert.equal(r.engineId, id);
  }
});

test('review round 1: losses censor deaths seen at checks; too few vials refused before the engine; the new refusals have their own words', () => {
  const sp = { kind: 'time', sides: two, effects: [0, 6], holders: [8, 8], per: 6, factor2: ['strain 1', 'strain 2'], factor2col: 'strain', typical: 10, followUp: 20, checks: 'daily', seed: 41, conduct: { lost: [5, 5] } };
  const d0 = T.D.make(sp), d = T.CD.prepare(d0, sp), c = n => d.columns.indexOf(n), st = c('status');
  const lostRows = d.rows.filter(q => q[st] === 'lost');
  assert.ok(lostRows.length > 0);
  assert.ok(lostRows.every(q => q[c('found dead')] === ''), 'a lost fly is censored, never found dead');
  d.rows.forEach((q, i) => assert.ok(q[c('last seen alive')] <= d0.rows[i][d0.columns.indexOf('last seen alive')]));
  assert.equal(T.CD.complete ? T.CD.complete(d).rows.length : d.rows.length, d.rows.length, 'every row kept');
  const few = C.choose(fly({ checks: 'daily', lines: line, holders: { shared: true, H: 6, perSide: 3, per: 5 } }));
  assert.equal(few.id, null); assert.equal(few.blockers.code, 'few_holders_cluster');
  const cat = C.choose(fly({ kind: 'category', allReach: undefined, holders: { shared: true, H: 4, perSide: 2, per: 5 } }));
  assert.equal(cat.id, null); assert.equal(cat.blockers.code, 'few_holders_cluster');
  const boxes = C.choose(fly({ checks: 'daily', lines: line, words: Object.assign({}, W, { holder: 'rearing box', holders: 'rearing boxes' }), holders: { shared: true, H: 6, perSide: 3, per: 5 } }));
  assert.equal(boxes.blockers.code, 'few_holders_cluster', 'a holder name of two words');
  for (const e of [{ sexQ: 'allow', sexApart: true }, { blocks: [{ col: 'delivery', label: 'the delivery' }] }]) {
    const extra = C.choose(fly(Object.assign({ checks: 'daily', lines: line }, e)));
    assert.equal(extra.id, null); assert.equal(extra.blockers.code, 'line_time_extra');
  }
});
