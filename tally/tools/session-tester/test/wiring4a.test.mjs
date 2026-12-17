// Tester wiring 4a (20 November 2026): the in-turn routes. A time given in turn goes to the engine's crossovertime when
// the event can happen again (CHOOSER-GAPS.md section 6), and stays blocked when it happens once or the answer is not
// given; a category under three or more conditions in turn goes to gcmh with each one a stratum; shared holders with
// three or more conditions in turn go to crossover3 (numbers) or Friedman (scores, counts, yes or no) on one value per
// holder and period (CHOOSER-GAPS.md pattern 2). Each engine result shown equals a direct index.mjs call.
// Run from tally/: node --test tools/session-tester/test/wiring4a.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';
import { G, facts, outcome, skip, openPath } from './grid.mjs';

const here = resolve(import.meta.dirname, '..');
const T = load(), C = T.C;
const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
const R = g.TrialResults;
const UNPAIRED_SURV = ['kaplanmeier', 'stratlogrank', 'coxinteraction', 'icluster', 'vialfrailty'];

// every grid path given in turn, by what it should reach
function walkTurn(fn) {
  const keys = Object.keys(G);
  (function walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a) || a.cross !== 'both') return;
    fn(a, C.choose(facts(a)));
  })(0, {});
}
const expected = a => {
  const k3 = a.amounts !== 'one', shared = a.unit === 'shared';
  // tester guard 4: a pooled category with 3 or more conditions, or a pooled time that can happen again, is blocked
  if (a.unit === 'pool' && ((a.kind === 'category' && k3) || (a.kind === 'time' && a.again === 'yes'))) return '#pooled_turn';
  if (a.kind === 'time') return a.again === 'yes' ? 'crossovertime' : shared ? '#cross_time' : '#paired_time';
  if (a.kind === 'category') return shared ? 'clusteredcat' : k3 ? 'gcmh' : null;
  // tester guard 2 (F3): a pooled yes or no given in turn, as the main or the second result, is blocked
  if (a.unit === 'pool' && (a.kind === 'yesno' || (a.several && a.kind === 'number'))) return '#pooled_turn';
  if (!k3) return null;   // two conditions: unchanged by this wiring
  if (a.kind === 'number') return 'crossover3';
  if (shared) return 'friedman';
  return a.kind === 'yesno' ? 'cochranq' : 'friedman';
};

test('grid: every path given in turn reaches its route; none reaches an unpaired survival test', () => {
  const n = {};
  walkTurn((a, ch) => {
    const where = JSON.stringify(a), o = outcome(ch), got = o === 'test' ? ch.id : o === 'blocked' ? '#' + ch.blockers.code : 'EMPTY';
    assert.notEqual(got, 'EMPTY', where);
    // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): a path with a fact not decided or not sure holds as not_answered, and no other path does
    assert.equal(got === '#not_answered', openPath(a), where);
    if (got === '#not_answered') { n.open = (n.open || 0) + 1; return; }
    assert.ok(!UNPAIRED_SURV.includes(ch.id) && !UNPAIRED_SURV.includes(ch.planned), where);
    const want = expected(a);
    if (want) assert.equal(got, want, where);
    if (got === 'crossovertime') {
      const shared = a.unit === 'shared';
      assert.equal(ch.cluster, shared, where); assert.equal(ch.recognisable, !shared || a.recognisable === 'yes', where);
      assert.equal(ch.k, a.amounts === 'one' ? 2 : 3, where);
      if (shared && a.recognisable === 'nd') assert.ok(ch.assumed.some(x => /told apart in every period: not answered; taken as no/.test(x)), where);
    }
    if (a.unit === 'shared' && a.amounts !== 'one' && ['number', 'score', 'count', 'yesno'].includes(a.kind)) assert.equal(ch.summary, a.kind === 'yesno' ? 'share' : 'mean', where);
    if (got === 'gcmh' || got === 'clusteredcat') assert.equal(ch.inTurn, true, where);
    const key = [a.kind === 'time' ? `time again=${a.again}` + (a.unit === 'shared' && a.again === 'yes' ? ` rec=${a.recognisable}` : '') : a.kind, a.unit === 'shared' ? 'shared' : 'own', a.amounts === 'one' ? 'K2' : 'K3', got].join(' ');
    n[key] = (n[key] || 0) + 1;
  });
  const sum = re => Object.entries(n).filter(([k]) => re.test(k)).reduce((s, [, v]) => s + v, 0);
  // job no-guessing: each count is the old one less the paths now held (the course "Not sure": 5 of 7 course paths stay;
  // "can it happen again" not decided; "told apart" not decided: 2 of 3 stay). Old counts: 3024, 756, 3024, 1512, 504, 504, 756, 504, 1512.
  assert.equal(n.open, 7776);
  assert.equal(sum(/ crossovertime$/), 1620);   // 540 individuals (again yes) + 540 shared x 2 answers on telling apart; pools blocked (guard 4)
  assert.equal(sum(/^time again=yes own .* #pooled_turn$/), 540);
  assert.equal(sum(/^time again=(no|nd) own .* #paired_time$/), 1080);   // again no only: not decided holds
  assert.equal(sum(/^time again=(no|nd) shared .* #cross_time$/), 540);
  assert.equal(sum(/^category own K3 gcmh$/), 360);   // individuals; pools blocked (guard 4)
  assert.equal(sum(/^category own K3 #pooled_turn$/), 360);
  assert.equal(sum(/^category shared K[23] clusteredcat$/), 540);
  assert.equal(sum(/^number shared K3 crossover3$/), 360);
  assert.equal(sum(/^(score|count|yesno) shared K3 friedman$/), 1080);
});

test('the earlier paired-time grid: with the question not answered, every in-turn time path is still blocked', () => {
  let n = 0;
  walkTurn((a, ch) => {
    if (a.kind !== 'time' || a.again !== 'nd') return;
    // job no-guessing (Daniel, 4 Dec 2026): not answered now holds as not_answered (before: paired_time or cross_time); still blocked, never a test
    n++; assert.equal(outcome(ch), 'blocked'); assert.equal(ch.blockers.code, 'not_answered'); assert.ok(ch.open.includes('o_again'));
  });
  assert.equal(n, 2268);
});

const W = { subjects: 'flies', subject: 'fly', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const base = extra => Object.assign({ differs: 'yes', kind: 'time', amounts: 'one', cross: 'both', unsure: [], words: W, positive: true, blocks: [], tied: [],
  holders: { shared: false }, several: null, reps: null, covariates: [], covariatesNot: [], allReach: true, again: 'yes' }, extra);
const sharedH = (H, per = 4) => ({ shared: true, H, perSide: Math.floor(H / 2), per });

test('choice: the words and the guards of the time route', () => {
  const ind = C.choose(base({}));
  assert.equal(ind.id, 'crossovertime'); assert.equal(ind.cluster, false); assert.equal(ind.k, 2);
  assert.match(ind.why, /stratified; Holt and Prentice 1974/); assert.match(ind.why, /likelihood-ratio test for the condition is the test/);
  assert.ok(ind.cautions.some(c => /No carry-over is assumed/.test(c)) && ind.cautions.some(c => /describes the survivors only/.test(c)) && ind.cautions.some(c => /not an average over all of them/.test(c)));
  assert.ok(ind.assumed.some(c => /have it first: not answered/.test(c)));
  const sh = C.choose(base({ holders: sharedH(20), recognisable: 'yes' }));
  assert.equal(sh.id, 'crossovertime'); assert.equal(sh.cluster, true); assert.equal(sh.recognisable, true);
  assert.match(sh.name, /^One stratum per fly, clusters by vial: /); assert.match(sh.why, /vial-robust one for few vials/);
  const hol = C.choose(base({ holders: sharedH(20), recognisable: 'no' }));
  assert.equal(hol.recognisable, false); assert.match(hol.name, /^One stratum per vial/);
  // too few holders: at least 5, and 2 in each order (2 orders for two conditions, 6 for three)
  assert.equal(C.choose(base({ holders: sharedH(4), recognisable: 'yes' })).id, null);
  assert.equal(C.choose(base({ holders: sharedH(5), recognisable: 'yes' })).id, 'crossovertime');
  assert.equal(C.choose(base({ amounts: 'amounts', holders: sharedH(11), recognisable: 'yes' })).id, null);
  assert.equal(C.choose(base({ amounts: 'amounts', holders: sharedH(12), recognisable: 'yes' })).id, 'crossovertime');
  // once only, or not answered: the blocks as before
  assert.equal(C.choose(base({ again: 'no' })).blockers.code, 'paired_time');
  assert.equal(C.choose(base({ again: undefined, amounts: 'amounts' })).blockers.code, 'paired_time');
  assert.equal(C.choose(base({ again: 'no', holders: sharedH(20) })).blockers.code, 'cross_time');
  // holders in turn: at least 3
  assert.equal(C.choose(base({ kind: 'number', amounts: 'amounts', holders: sharedH(2) })).id, null);
});

function shownFor(ch, spec) {
  const d = T.D.make(spec); g.TallyEngineA = ENGINE;
  try {
    const r = R.shown(d, spec.sides, ch, null), q = R.input(d, spec.sides, ch, null);
    assert.equal(r.source, 'engine', ch.id + ': ' + (r.engineWhy || r.message));
    assert.equal(JSON.stringify(r.engine), JSON.stringify(ENGINE[q.id](q.input, q.options)), ch.id);
    return { d, r, q };
  } finally { delete g.TallyEngineA; }
}
const two = ['control', 'treated'], three = ['control', 'low', 'high'];

test('crossovertime: individuals, two and three conditions; the made-up data have order, period and condition', () => {
  for (const [sides, amounts] of [[two, 'one'], [three, 'amounts']]) {
    const ch = C.choose(base({ amounts }));
    const spec = { kind: 'time', cross: true, sides, effects: sides.map((_, i) => 4 * i), sizes: [30], typical: 10, followUp: 20, rho: 0.5, seed: 41 };
    const { d, r, q } = shownFor(ch, spec);
    assert.deepEqual([...d.columns], ['id', 'order', 'period', 'condition', 'time', 'event']);
    assert.equal(d.rows.length, 30 * sides.length);
    assert.ok(d.rows.every(row => row[1].split(', ')[row[2] - 1] === row[3]), 'the condition of a period follows the order');
    assert.ok(!('holder' in q.input) && q.input.subject.length === d.rows.length);
    assert.equal(r.engine.ok, true); assert.equal(r.engine.test.method, 'likelihood_ratio'); assert.equal(r.engine.counts.unit, 'subject');
    assert.equal(r.ok, true);
    if (sides.length === 3) assert.ok(r.lines.some(l => /^effect: hazard ratio, high against control: Holm-adjusted p$/.test(l[0])));
    assert.ok(r.lines.some(l => l[0] === 'caution (worded with the choice above)'));
  }
});

test('crossovertime: shared holders, each one told apart (strata by one, clusters by holder) or not (strata by holder)', () => {
  for (const [sides, amounts, H] of [[two, 'one', 12], [three, 'amounts', 12]]) for (const rec of ['yes', 'no']) {
    const ch = C.choose(base({ amounts, holders: sharedH(H, 5), recognisable: rec }));
    const spec = { kind: 'time', cross: true, sides, effects: sides.map((_, i) => 4 * i), sizes: [H * 5], holders: [H], per: 5, typical: 10, followUp: 20, rho: 0.5, icc: 0.1, seed: 43 };
    const { d, r, q } = shownFor(ch, spec);
    assert.ok(d.columns.includes('holder'));
    // one order for each whole holder
    const byH = {}; d.rows.forEach(row => { (byH[row[2]] = byH[row[2]] || new Set()).add(row[1]); });
    assert.ok(Object.values(byH).every(s => s.size === 1));
    assert.equal(q.options.subjectsRecognisable, rec === 'yes'); assert.equal('subject' in q.input, rec === 'yes');
    assert.equal(r.engine.ok, true, JSON.stringify(r.engine).slice(0, 300));
    assert.equal(r.engine.counts.unit, rec === 'yes' ? 'subject' : 'holder'); assert.equal(r.engine.counts.holders, H);
    assert.equal(r.engine.test.method, sides.length === 2 ? 'cox_efron_cluster_cr2_t' : 'cox_efron_cluster_cr2_t_holm_min');
  }
});

test('gcmh: a category under three conditions in turn, each one a stratum; analyse.js gives the same statistic', () => {
  const ch = C.choose(base({ kind: 'category', amounts: 'amounts', again: undefined }));
  assert.equal(ch.id, 'gcmh'); assert.equal(ch.inTurn, true);
  const spec = { kind: 'category', cross: true, sides: three, effects: [0, 0, 0], sizes: [36], rho: 0.5, seed: 47 };
  const { d, r, q } = shownFor(ch, spec);
  assert.equal(q.input.length, 36); assert.ok(d.rows.every(row => three.every(s => /^type [123]$/.test(row[d.columns.indexOf(s)]))));
  // the period is not in this test: the balanced-order caution is carried; the values reach gcmh as categories
  assert.ok(ch.cautions.some(c => /order of the periods is not allowed for/.test(c)));
  assert.ok(q.input.every(st => st.groups.every(gr => gr.values.every(v => /^type [123]$/.test(v)))));
  assert.equal(r.engine.ok, true);
  const old = T.A.run(d, three, ch, null), p = (old.lines.find(l => l[0] === 'p') || [])[1];
  assert.ok(Math.abs(p - r.engine.test.p) < 1e-9, `${p} ${r.engine.test.p}`);
});

test('shared holders, three conditions in turn: crossover3 on holder means; Friedman on holder means or shares', () => {
  const H = 12, sp = (kind, extra) => Object.assign({ kind, cross: true, sides: three, effects: [0, 1, 2], sizes: [H * 4], holders: [H], per: 4, typical: 10, sd: 2, icc: 0.2, rho: 0.5, seed: 53 }, extra);
  const num = C.choose(base({ kind: 'number', amounts: 'amounts', holders: sharedH(H), again: undefined }));
  assert.equal(num.id, 'crossover3'); assert.equal(num.summary, 'mean'); assert.match(num.why, /^The flies in a vial share what was given/);
  const a = shownFor(num, sp('number'));
  assert.equal(a.q.input[0].values.length, H); assert.equal(a.r.engine.ok, true);
  const old = T.A.run(a.d, three, num, null), pOld = (old.lines.find(l => l[0] === 'p') || [])[1];
  assert.ok(Math.abs(pOld - a.r.engine.test.p) < 1e-9, `${pOld} ${a.r.engine.test.p}`);
  // tester crossover3-gg: the same Greenhouse-Geisser epsilon and df as the engine; the uncorrected figures beside; each pair shown on its own df
  const at = l => (old.lines.find(x => x[0] === l) || [])[1], et = a.r.engine.test;
  assert.equal(et.correction, 'greenhouse_geisser'); assert.ok(et.epsilon < 0.999, 'epsilon below 1, so the correction is exercised'); assert.ok(Math.abs(at('Greenhouse-Geisser epsilon') - et.epsilon) < 1e-9);
  at('df').forEach((v, i) => assert.ok(Math.abs(v - et.df[i]) < 1e-9)); assert.equal(String(at('df without the correction')), String(et.dfUncorrected));
  const shown = a.r.lines.map(l => l[0]);
  assert.ok(shown.some(l => /^correction of the df: greenhouse-geisser/.test(l)) && shown.includes('df without the correction'));
  const pr = a.r.engine.effect.pairs; assert.equal(pr.length, 3);
  assert.ok(pr.every(q => q.df === H - 2 && q.pooled.df === et.dfUncorrected[1]));
  assert.equal(a.r.lines.filter(l => / t, df, p$/.test(l[0]) && !/pooled/.test(l[0])).length, 3);
  assert.ok(a.r.lines.some(l => /^check: F without the correction/.test(l[0])));
  for (const [kind, extra, summary] of [['score', { lowest: 1, highest: 7, typical: 4, sd: 1.5 }, 'mean'], ['yesno', { typical: 40, effects: [0, 15, 30] }, 'share']]) {
    const ch = C.choose(base({ kind, amounts: 'amounts', holders: sharedH(H), again: undefined }));
    assert.equal(ch.id, 'friedman'); assert.equal(ch.summary, summary);
    const b = shownFor(ch, sp(kind, extra));
    assert.equal(b.q.input[0].values.length, H); assert.equal(b.r.engine.ok, true);
    if (kind === 'yesno') assert.ok(b.q.input.every(x => x.values.every(v => v >= 0 && v <= 1)));
  }
});

test('clusteredcat in turn: a category in shared holders, two and three conditions; one row per one and period', () => {
  for (const [sides, amounts, H] of [[two, 'one', 12], [three, 'amounts', 12]]) {
    const ch = C.choose(base({ kind: 'category', amounts, holders: sharedH(H, 5), again: undefined }));
    assert.equal(ch.id, 'clusteredcat'); assert.equal(ch.inTurn, true); assert.equal(ch.cluster, true);
    const spec = { kind: 'category', cross: true, sides, effects: sides.map(() => 0), sizes: [H * 5], holders: [H], per: 5, icc: 0.1, rho: 0.5, seed: 59 };
    const { d, r, q } = shownFor(ch, spec);
    assert.equal(q.input.group.length, d.rows.length * sides.length);
    assert.equal(new Set(q.input.holder).size, H);
    assert.equal(r.engine.ok, true, JSON.stringify(r.engine).slice(0, 300)); assert.equal(r.engine.analysis, 'clustered_categorical_in_turn');
  }
  // too few holders for a P: 3 in each order with two conditions, 2 in each of six with three
  assert.equal(C.choose(base({ kind: 'category', holders: sharedH(5), again: undefined })).id, null);
  assert.equal(C.choose(base({ kind: 'category', holders: sharedH(6), again: undefined })).id, 'clusteredcat');
  assert.equal(C.choose(base({ kind: 'category', amounts: 'amounts', holders: sharedH(11), again: undefined })).id, null);
});

test('crossovertime made-up data: a period effect, a holder part in each period and deaths reach the engine', () => {
  const H = 12, ch = C.choose(base({ holders: sharedH(H, 6), recognisable: 'yes' }));
  const spec = { kind: 'time', cross: true, sides: two, effects: [0, 4], sizes: [H * 6], holders: [H], per: 6, typical: 10, followUp: 20, rho: 0.5, icc: 0.1, period: 0.7, holderPeriod: 0.5, deaths: 0.2, seed: 61 };
  const { d, r, q } = shownFor(ch, spec);
  assert.ok(d.columns.includes('died') && q.input.died.length === q.input.time.length);
  assert.ok(d.rows.every(row => !(row[d.columns.indexOf('died')] === 1 && row[d.columns.indexOf('event')] === 1)), 'a death is never an event');
  assert.ok(d.rows.length < H * 6 * 2, 'one that died has no later period');
  assert.equal(r.engine.ok, true, JSON.stringify(r.engine).slice(0, 300));
  assert.ok(r.engine.deaths.total > 0);
  const per = r.engine.cox.names.indexOf('period:2');
  assert.ok(per >= 0, 'period term in the model');
  // the holder-robust variance is in use: it differs from the model-based one when holders share a part in each period
  assert.equal(r.engine.test.method, 'cox_efron_cluster_cr2_t');
  assert.ok(Math.abs(r.engine.effect.se - r.engine.effect.modelSe) > 1e-6);
  assert.ok(r.lines.some(l => l[0] === 'deaths during a period, in all'));
});

test('two conditions in turn with shared holders (not a time): the made-up rows keep their first column', () => {
  const spec = { kind: 'number', cross: true, sides: two, effects: [0, 1], sizes: [40], holders: [10], per: 4, typical: 10, sd: 2, icc: 0.2, rho: 0.5, seed: 67 };
  const d = T.D.make(spec);
  assert.deepEqual([...d.columns], ['id', 'first', 'holder', 'treated', 'control']);
  assert.ok(d.rows.every(row => row.length === 5 && two.includes(row[1]) && /^H\d+$/.test(row[2]) && typeof row[3] === 'number'));
});
