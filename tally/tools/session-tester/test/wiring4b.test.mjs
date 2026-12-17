// Tester wiring 4b, part 1 (19 November 2026): three things varied (what is given and two more, every interaction) for
// counts, scores, yes/no and times, and the two-factor logistic model, routed to the engine's threefactor.mjs ids
// (nbthreeway, ordinal3, logit3, logit2, cox3) for individuals and pools; shared holders keep the three_things refusal.
// The numbers: the engine's own R references (tally/engine/results/test/refs-threefactor.json, from
// make_refs_threefactor.R) laid out as a session's rows and run through results.js.
// Run from tally/: node --test tools/session-tester/test/wiring4b.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';
import { facts } from './grid.mjs';

const here = resolve(import.meta.dirname, '..');
const T = load(), C = T.C;
const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
const R = g.TrialResults;
const REF = JSON.parse(readFileSync(resolve(here, '..', '..', 'engine/results/test/refs-threefactor.json'), 'utf8'));
const near = (a, b, w) => assert.ok(Math.abs(a - b) <= 1e-6 * (1 + Math.abs(b)), `${w}: ${a} vs ${b}`);
const run = (d, sides, ch, f2) => { g.TallyEngineA = ENGINE; try { return R.shown(d, sides, ch, f2); } finally { delete g.TallyEngineA; } };

// a reference dataset as a session's rows: side, the second and third questions' columns, the result (yes/no as words)
function asSession(ref, f2, f3, time) {
  const D = ref.data, n = D.A.length, columns = ['id', 'side', f2].concat(f3 ? [f3] : [], time ? ['time', 'event'] : ['value']);
  const rows = Array.from({ length: n }, (_, i) => [`S${i + 1}`, D.A[i], D.B[i]].concat(f3 ? [D.C[i]] : [],
    time ? [D.t[i], D.e[i] ? 'yes' : 'no'] : [typeof D.y[i] === 'number' && (D.y[i] === 0 || D.y[i] === 1) && ref.name.startsWith('bin') ? (D.y[i] ? 'yes' : 'no') : D.y[i]]));
  const sides = [ref.control].concat([...new Set(D.A)].filter(x => x !== ref.control).sort());
  return { d: { columns, rows }, sides };
}
const CASES = [
  ['nbthreeway', REF.counts[0], 'second', 'sex'],
  ['ordinal3', REF.scores[1], 'second', 'strain'],
  ['logit3', REF.yesno[0], 'sex', 'strain'],
  ['logit2', REF.yesno[2], 'second', null],
  ['cox3', REF.times[0], 'second', 'sex'],
];

for (const [id, ref, f2, f3] of CASES) {
  test(`${id}: a session's rows reach the engine and give R's ${ref.t3[0].term} statistic (refs-threefactor.json, ${ref.name})`, () => {
    const { d, sides } = asSession(ref, f2, f3, id === 'cox3');
    const ch = { id, f2, f3, factors: f3 ? 'three' : 'two' };
    const q = R.input(d, sides, ch, f2);
    assert.equal(q.ok, true, q.why); assert.equal(q.id, id);
    const r = run(d, sides, ch, f2);
    assert.equal(r.source, 'engine', r.engineWhy || r.message); assert.equal(r.engineId, id);
    assert.equal(r.engine.ok, true, r.engine.reason);
    const nm = { A: 'factor', B: f2, C: f3 }, term = t => t.split(':').map(k => nm[k]).join(':');
    if (id === 'nbthreeway') {
      // The engine withholds the P of nbthreeway at these cell sizes (the LR test rejects a true null too often); the
      // statistics still reach the result and match R: the A:B:C statistic, and every term under `unadjusted`.
      const e = r.engine;
      assert.equal(e.test, null); assert.equal(e.testReason, 'lr_liberal_small_samples'); assert.equal(e.interaction.p, null);
      near(e.interaction.value, ref.t3[0].value, id + ' ' + ref.t3[0].term);
      for (const want of ref.t3) {
        const got = e.unadjusted.test.rows.find(x => x.term === term(want.term));
        assert.ok(got, id + ' term ' + want.term); near(got.value, want.value, id + ' ' + want.term);
      }
      return;
    }
    for (const want of ref.t3) {
      const got = r.engine.test.rows.find(x => x.term === term(want.term));
      assert.ok(got, id + ' term ' + want.term); near(got.value, want.value, id + ' ' + want.term); near(got.p, want.p, id + ' p ' + want.term);
    }
  });
}

test('a yes or no that is neither, or a blank event, is never read as no', () => {
  const { d, sides } = asSession(REF.yesno[0], 'sex', 'strain', false);
  d.rows[3][4] = 'maybe';
  const r = run(d, sides, { id: 'logit3', f2: 'sex', f3: 'strain', factors: 'three' }, 'sex');
  assert.equal(r.source, 'refused'); assert.equal(r.engine, null);
  const t = asSession(REF.times[0], 'second', 'sex', true);
  t.d.rows[0][5] = '';
  const q = R.input(t.d, t.sides, { id: 'cox3', f2: 'second', f3: 'sex' }, 'second');
  assert.equal(q.input.time.length, REF.times[0].data.t.length - 1);
  assert.deepEqual(q.notes.at(-1), ['subjects left out: the event is blank', 1]);
  // a blank time is refused (a missing time is not censoring); a blank count or score is left out and counted, never read as 0
  t.d.rows[1][4] = '';
  const qt = R.input(t.d, t.sides, { id: 'cox3', f2: 'second', f3: 'sex' }, 'second');
  assert.equal(qt.input, undefined); assert.match(qt.refused, /^the time column: 1 blank; a missing time is not censoring/);
  const c = asSession(REF.counts[0], 'second', 'sex', false); c.d.rows[2][4] = '';
  const qc = R.input(c.d, c.sides, { id: 'nbthreeway', f2: 'second', f3: 'sex' }, 'second');
  assert.equal(qc.input.response.length, REF.counts[0].data.y.length - 1); assert.deepEqual(qc.notes.at(-1), ['left out: the result is blank', 1]);
});

// the routes on the grid's facts, and made-up data of the page's shape through results.js to the engine
const base = { amounts: 'one', when: 'end', unit: 'subject', cross: 'no', several: false };
const ROUTES = [
  ['count', 'nbthreeway', { sexQ: 'yes', second: 'yes', lineQ: null }, { typical: 20, sd: 7 }],
  ['score', 'ordinal3', { sexQ: undefined, second: 'yes', lineQ: 'yes' }, { typical: 3, sd: 1, lowest: 1, highest: 5 }],
  ['yesno', 'logit3', { sexQ: 'yes', second: 'no', lineQ: 'yes' }, { typical: 40, sd: 1 }],
  ['time', 'cox3', { sexQ: 'yes', second: 'yes', lineQ: null }, { typical: 10, followUp: 20 }],
  ['yesno', 'logit2', { sexQ: undefined, second: 'yes', lineQ: null }, { typical: 40, sd: 1 }],
];
for (const [kind, id, q, spec0] of ROUTES) {
  test(`${kind}: ${id} on the grid's facts; shared holders keep the refusal; made-up rows reach the engine`, () => {
    const f = facts(Object.assign({ kind }, base, q));
    const ch = C.choose(f);
    assert.equal(ch.id, id, ch.unsupported); assert.equal(ch.factors, id === 'logit2' ? 'two' : 'three');
    const pool = C.choose(facts(Object.assign({ kind }, base, q, { unit: 'pool' })));
    if (kind !== 'yesno') assert.equal(pool.id, id, 'pools: one value per pool');
    else assert.notEqual(pool.id, id, 'a yes or no in pools is a share, not one yes or no');
    const shared = C.choose(facts(Object.assign({ kind }, base, q, { unit: 'shared' })));
    assert.notEqual(shared.id, id);
    if (id !== 'logit2') assert.equal(shared.blockers.code, 'three_things');
    // the page's made-up data: the second question as factor2 (or the sex column), the third from ch.blocks
    const sides = ['control', 'treated'], f2 = ch.f2, blk = (ch.blocks || []).filter(b => b.factor);
    const spec = Object.assign({ kind, sides, effects: [0, kind === 'time' ? 4 : 1], sizes: [60, 60], seed: 7,
      sexes: f2 === 'sex' || blk.some(b => b.col === 'sex'), factor2: f2 === 'sex' ? null : ['level 1', 'level 2'], factor2col: f2,
      blocks: blk.filter(b => b.col !== 'sex').map(b => ({ col: b.col, share: 0.1, levels: b.levels || 2 })) }, spec0);
    const d = T.D.make(spec);
    const r = run(d, sides, ch, f2);
    assert.equal(r.source, 'engine', r.engineWhy || r.message); assert.equal(r.engineId, id);
    assert.equal(r.engine.ok, true, id + ' on made-up rows: ' + r.engine.reason);
    // every combination of the three questions has rows (review: the second thing and the strain once coincided)
    if (ch.f3) { const c = n => d.columns.indexOf(n), key = q => [q[c('side')], q[c(f2)], q[c(ch.f3)]].join('|');
      assert.equal(new Set(d.rows.map(key)).size, 2 * 2 * (ch.f3levels || 2), id + ' cells'); }
  });
}

test('plan review: pools holding both sexes, a second thing on only some combinations, and anything allowed for keep the refusal', () => {
  const q = { kind: 'count', sexQ: 'yes', second: 'yes', lineQ: null };
  const mixed = facts(Object.assign({}, base, q, { unit: 'pool' })); mixed.rowUnit.mixedSex = true;
  assert.equal(C.choose(mixed).blockers.code, 'three_things');
  const some = facts(Object.assign({}, base, q)); some.secondInfo = { name: 'diet', levels: 2, crossed: 'no' };
  assert.equal(C.choose(some).blockers.code, 'three_things');
  assert.equal(C.choose(facts(Object.assign({}, base, q, { lineQ: 'allow' }))).blockers.code, 'three_things');
  // logit2 takes the place of the caution that the second thing is not tested
  const ch = C.choose(facts(Object.assign({ kind: 'yesno' }, base, { sexQ: undefined, second: 'yes', lineQ: null })));
  assert.equal(ch.id, 'logit2'); assert.ok(!ch.cautions.some(c => /is not tested: for a yes or no/.test(c)));
});
