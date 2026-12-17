// What blocks a test (19 November 2026). Daniel's fly study (test/flies-5-daniel.json) ended with "No test was chosen"
// and nothing said why. Checks: his facts now get a test (climbing read 10 flies at a time is the share of each pool;
// sex and the 3 repeats are terms of the two-way model); and wherever no test can be chosen, the choice carries a
// reason in plain words and the answers that block it, for the check screen before the plan is sealed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
const { C } = load();
const W = { measure: 'climbing', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const pool = { kind: 'pool', one: 'pool', many: 'pools', perSide: 50, label: 'one value per pool', pooled: true, mixedSex: false, m: 10, U: 100 };
// the facts the trial gave for Daniel's answers (DUMP=1 node test/walk.mjs flies test/flies-5-daniel.json), trimmed
const daniel = () => ({ differs: 'yes', kind: 'yesno', amounts: 'one', sexQ: 'allow', second: 'no', when: 'daily', course: 'last', unsure: [], holders: { shared: false }, words: W,
  positive: true, sexApart: true, blocks: [{ col: 'repeat', label: 'the repeat of the experiment', levels: 3 }], tied: [], sexesBoth: true, reps: null, lines: { count: 2, q: 'yes' }, covariates: [], covariatesNot: [],
  several: { rule: 'one', items: [{ label: 'result 1', name: 'Climbing', kind: 'yesno', role: 'main' }, { label: 'result 2', name: 'Activity', kind: 'number', role: 'main' }] },
  secondInfo: { name: '', levels: 0, crossed: 'nd' }, unitAssumed: [], unitCautions: [], unitNote: '', rowUnit: Object.assign({}, pool) });
test("Daniel's fly study gets a test for both results, allowing for sex and the repeats", () => {
  const ch = C.choose(daniel());
  assert.equal(ch.id, 'twoway'); assert.equal(ch.summary, 'share'); assert.equal(ch.unitCol, 'pool'); assert.ok(ch.poolShare);
  assert.equal(ch.twoBlocks.map(b => b.col).join(), 'sex,repeat'); assert.equal(ch.twoBlocks[1].levels, 3);
  assert.equal(ch.family.items.length, 2); assert.ok(ch.family.items.every(it => it.choice && it.choice.id === 'twoway' && it.choice.unitCol === 'pool'));
  assert.equal(ch.family.items[1].choice.summary, 'mean'); assert.ok(ch.family.items[1].choice.start);
  assert.ok(ch.assumed.some(a => /scored for each one/.test(a)), 'the share assumption is stated');
  assert.equal(ch.blockers, undefined);
});
test('a pooled yes or no with no pool size is still refused, and says what blocks it', () => {
  const f = daniel(); f.rowUnit = Object.assign({}, pool, { m: 0 });
  const ch = C.choose(f);
  assert.equal(ch.id, null);
  assert.ok(ch.blockers && ch.blockers.reason.length > 20, 'a reason in words');
  const sc = ch.blockers.answers.map(a => a.screen);
  assert.ok(sc.includes('s_pool_which') && sc.includes('o_measures'), sc.join(' '));
  ch.blockers.answers.forEach(a => { assert.ok(a.what && a.instead && a.test); });
});
test('sex, a second thing and a strain all asked about: the three answers are named', () => {
  const f = daniel(); Object.assign(f, { kind: 'number', several: null, rowUnit: null, sexQ: 'yes', second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' } });
  const ch = C.choose(f);
  assert.equal(ch.id, null);
  const sc = ch.blockers.answers.map(a => a.screen);
  assert.ok(sc.includes('q_sex') && sc.includes('q_second') && sc.includes('q_line'), sc.join(' '));
  assert.ok(ch.blockers.answers.every(a => a.together >= 1), 'no single answer unblocks three things, so pairs are given');
});
test('every answer combination that ends with no test carries a reason (none is silent)', () => {
  let none = 0, silent = 0;
  for (const kind of ['number', 'score', 'count', 'yesno', 'category', 'time']) for (const sexQ of ['yes', 'allow', undefined]) for (const second of ['no', 'yes']) for (const q of ['yes', 'allow'])
    for (const when of ['end', 'daily']) for (const course of ['last', 'speed', 'ns']) for (const pooled of [false, true]) for (const shared of [false, true]) for (const cross of ['no', 'both']) for (const amounts of ['one', 'amounts']) {
      const f = Object.assign(daniel(), { kind, sexQ, second, when, course, cross, amounts, several: null, lines: { count: 2, q }, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' },
        rowUnit: pooled ? Object.assign({}, pool, { m: 0 }) : null, holders: shared ? { shared: true, H: 20, perSide: 10, per: 4 } : { shared: false } });
      const ch = C.choose(f);
      if (ch.id && !ch.describe) continue;
      none++; if (!(ch.blockers && ch.blockers.reason && ch.blockers.reason.length > 10)) silent++;
    }
  assert.ok(none > 0); assert.equal(silent, 0);
});
// The whole path in the page: Daniel's answers, walked as he gave them, reach a test and an analysis that runs.
import { mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
// Since the trial 6 fixes (consolidated aef8ac5) the pooling questions come only for a typed measure, so his "pooled
// from 10 flies" has no screen: each fly counts as one, climbing by Fisher's exact test, activity by two-way ANCOVA.
test("Daniel's walk (flies-5-daniel.json) reaches a test for both results and an analysis that runs", { timeout: 300000 }, () => {
  const here = import.meta.dirname, dir = mkdtempSync(join(tmpdir(), 'tester-daniel-')), page = join(dir, 'trial.html');
  execFileSync(process.execPath, [resolve(here, '..', 'build.mjs'), page]);
  const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', join(here, 'flies-5-daniel.json')], { env: { ...process.env, TRIAL_PAGE: page, FILES: dir, FILESTAG: 'd5' }, encoding: 'utf8', timeout: 290000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /files: row 24 fisher; analysis ok/);
});
// Science review (19 November 2026): holders kept one sex apart with a second factor. Every side has every level;
// with 2 x levels holders or more on a side, every level holds both sexes there (sex is not the second factor).
test('made-up data: one-sex holders give every side each level, and both sexes in each level when there is room', () => {
  const { D } = load();
  for (const n of [3, 4, 5, 6, 7]) for (const F of [['a', 'b'], ['a', 'b', 'c']]) {
    const d = D.make({ seed: 2, kind: 'number', sides: ['x', 'y'], effects: [0, 1], typical: 5, sd: 1, holders: [n, n], per: 3, sexes: true, sexesApart: true, factor2: F });
    const ci = c => d.columns.indexOf(c), cells = new Set(d.rows.map(r => [r[ci('side')], r[ci('second')], r[ci('sex')]].join('/')));
    for (const s of ['x', 'y']) for (const l of F) {
      assert.ok([...cells].some(c => c.startsWith(`${s}/${l}/`)), `${n} holders, ${F.length} levels: ${s}/${l} empty`);
      if (n >= 2 * F.length) for (const x of ['female', 'male']) assert.ok(cells.has(`${s}/${l}/${x}`), `${n} holders, ${F.length} levels: ${s}/${l}/${x} empty`);
    }
  }
});
// Science review: the two-way paths keep the further terms (sparse holders fall back to the additive model with them)
test('two-way with further terms: a combination with one holder falls back to the additive model and keeps the terms', () => {
  const { A } = load();
  const rows = []; let id = 0;
  const add = (side, second, rep, holder, v) => { for (let i = 0; i < 2; i++) rows.push([`S${++id}`, side, holder, second, rep, v + i * 0.1]); };
  [['control', 'a', 'repeat 1', 'H1', 1], ['control', 'b', 'repeat 1', 'H2', 2], ['control', 'b', 'repeat 2', 'H3', 32], ['treated', 'a', 'repeat 1', 'H4', 2], ['treated', 'a', 'repeat 2', 'H5', 33], ['treated', 'b', 'repeat 1', 'H6', 3], ['treated', 'b', 'repeat 2', 'H7', 33.5]].forEach(x => add(...x));
  const d = { columns: ['id', 'side', 'holder', 'second', 'repeat', 'value'], rows };
  const ch = { id: 'twoway', name: 'One value per vial, then Two-way ANOVA, allowing for the repeat', summary: 'mean', k: 2, blocks: [{ col: 'repeat', label: 'the repeat' }], twoBlocks: [{ col: 'repeat', label: 'the repeat' }], f2: 'second' };
  const r = A.run(d, ['control', 'treated'], ch, 'second');
  assert.ok(r.ok, r.message); assert.match(r.test, /allowing for second, repeat/);
});

// Science review round 2 (faults task 3, 19 November 2026): an event every subject reaches (Lifespan) in shared vials
// is never turned into a share by the planned end; it goes to vialfrailty, or dailychecks with daily checks; the
// vialfrailty words are not given for a crossover; every such combination of the grid ends worded.
test('an event every subject reaches, in shared holders: vialfrailty, not a share', async () => {
  const { load } = await import('./load.mjs'), { facts, outcome, G } = await import('./grid.mjs'), C = load().C;
  const base = a => Object.assign(facts(Object.assign({ kind: 'time', amounts: 'one', sexQ: undefined, second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'shared', cross: 'no', several: false }, a)), { allReach: true });
  const ch = C.choose(base({}));
  // engine wiring 2: now run by the engine (results.js), so a named test, not the "not yet run" answer
  assert.equal(ch.id, 'vialfrailty'); assert.ok(!ch.timeShare); assert.equal(ch.cluster, true);
  const dl = C.choose(Object.assign(base({}), { checks: 'daily' }));
  assert.equal(dl.blockers.code, 'shared_daily'); assert.equal(dl.plannedTest, undefined, 'dailychecks has no cluster, so it is not the planned test for shared vials');
  const without = C.choose(Object.assign(base({}), { allReach: false }));
  assert.ok(without.timeShare, 'Survival with a planned end keeps the share');
  const x = C.choose(base({ cross: 'both' }));
  assert.ok(!/vialfrailty/.test(x.unsupported), 'no vialfrailty words for a crossover');
  assert.equal(x.blockers.code, 'cross_time');
  let n = 0;
  for (const amounts of G.amounts) for (const sexQ of G.sexQ) for (const second of G.second) for (const lineQ of G.lineQ) for (const cross of G.cross) for (const several of G.several) {
    const c = C.choose(base({ amounts, sexQ, second, lineQ, cross, several })); n++;
    assert.notEqual(outcome(c), 'empty', JSON.stringify({ amounts, sexQ, second, lineQ, cross, several, u: c.unsupported }));
    assert.ok(!c.timeShare);
  }
  assert.ok(n > 100);
});

test('three or more times in turn keeps its own refusal; a made line with two controls and a time is compared with each control in turn', () => {
  const f = { differs: 'yes', kind: 'time', amounts: 'amounts', cross: 'both', unsure: [], words: W, positive: true, blocks: [], tied: [], holders: { shared: false }, several: null, reps: null, covariates: [], covariatesNot: [] };
  // tester wiring 4a: three or more in turn, the event not known to happen again: the paired-time refusal; it can: crossovertime
  assert.match(C.choose(f).unsupported, /measured twice on the same .* is not analysed yet/);
  assert.equal(C.choose(Object.assign({}, f, { again: 'yes' })).id, 'crossovertime');
  const g = { differs: 'yes', kind: 'time', amounts: 'one', cross: 'no', unsure: [], words: W, positive: true, blocks: [], tied: [], holders: { shared: true, H: 20, perSide: 10, per: 4 }, several: null, reps: null, covariates: [], covariatesNot: [], allReach: true, lines: { count: 3, q: 'yes', named: true, each: true } };
  const c = C.choose(g);
  // engine wiring 3: with two controls the line is compared with each control in turn (intersection-union), so the
  // not-run caution is gone and the why says how each control is tested
  assert.equal(c.id, 'coxinteraction'); assert.equal(c.controls, 2);
  assert.match(c.why, /each of its 2 controls/); assert.ok(!c.cautions.some(x => /is not run here/.test(x)), JSON.stringify(c.cautions));
});
