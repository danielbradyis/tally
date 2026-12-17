// Job W (12 November 2026): the fixes to findings 1 to 8 of "checks/2026-11-12 Choice logic review.md", kept as tests.
// The choice: the enumeration's key checks (checks/choice-logic-2026-11-12/enumerate.cjs, 1,088,640 combinations, no
// violation) and one case per finding. The analysis: the split-plot by holder values and the fallback of two-way ANOVA
// on holder shares, against SciPy 1.18 and NumPy (make_jobw_refs.py). Run from tally/: node --test tools/session-tester/test/jobw.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, A } = load(), here = import.meta.dirname;
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const base = { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W, holders: { shared: false }, sexApart: true, blocks: [], tied: [] };
const ch = o => C.choose(JSON.parse(JSON.stringify(Object.assign({}, base, o))));
const cages = { shared: true, perSide: 4, per: 4, H: 8 };
const close = (got, want, what, rel = 1e-6) => assert.ok(Math.abs(got - want) <= Math.max(1e-9, rel * Math.abs(want)), `${what}: Tally ${got}, reference ${want}`);
const line = (r, start) => { const l = r.lines.find(l => l[0].startsWith(start)); assert.ok(l, `no line "${start}"`); return l[1]; };

test('the enumeration: every safety rule holds and findings 1, 2 and 3 are gone (1,088,640 combinations)', () => {
  const out = execFileSync(process.execPath, [resolve(here, '..', 'checks/choice-logic-2026-11-12/enumerate.cjs')], { encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.match(out, /combinations 1088640/);
  const viol = [...out.matchAll(/^## (.+?): (\d+)$/gm)].map(m => m[1]).filter(n => n !== 'N1');
  assert.deepEqual(viol, [], 'violations: ' + viol.join(', '));
});
test('finding 1: a yes or no, holders, sex apart: two-way ANOVA on the shares, and no caution that says the second thing is not tested', () => {
  const r = ch({ kind: 'yesno', sexQ: 'yes', holders: cages, sexApart: true });
  assert.equal(r.id, 'twoway'); assert.ok(!r.cautions.some(c => /is not tested: for a yes or no/.test(c)));
  assert.ok(r.cautions.some(c => /counts once, as the share/.test(c)));
  const s = ch({ kind: 'yesno', sexQ: 'yes' });
  // wiring 4b: without holders, sex is tested by the two-factor logistic model (logit2), so the caution is gone
  assert.equal(s.id, 'logit2'); assert.ok(!s.cautions.some(c => /is not tested: for a yes or no/.test(c)));
});
test('finding 2: asked about sex with both sexes in every holder: the split-plot by holder values for a number, else sex taken into account and the question said to be unanswered', () => {
  const r = ch({ sexQ: 'yes', holders: cages, sexApart: false });
  assert.equal(r.id, 'splitsex'); assert.equal(r.sexWithin, true); assert.ok(r.coverage.includes('C34'));
  for (const o of [{ kind: 'score' }, { kind: 'yesno' }, { amounts: 'amounts' }, { when: 'startend' }, { scale: 'log' }, { reps: { n: 3 } }, { blocks: [{ col: 'delivery', label: 'the delivery' }] }]) {
    const s = ch(Object.assign({ sexQ: 'yes', holders: cages, sexApart: false }, o));
    assert.notEqual(s.id, 'twoway', JSON.stringify(o)); assert.notEqual(s.id, 'splitsex', JSON.stringify(o));
    assert.ok(s.cautions.some(c => /acts differently in females and males is not tested/.test(c)), JSON.stringify(o));
  }
  assert.equal(ch({ sexQ: 'yes', holders: cages, sexApart: true }).id, 'twoway', 'sexes in separate holders: two-way on the holder values');
});
test('finding 3: sex and a second thing both asked about: no test, with the reason', () => {
  const r = ch({ sexQ: 'yes', second: 'yes' });
  assert.equal(r.id, null); assert.match(r.unsupported, /Three things are varied at once/);
  assert.ok(ch({ sexQ: 'yes', second: 'yes', cross: 'both' }).id, 'a crossover keeps its test and its caution (job J: with the period)');
});
test('finding 7: "not sure" (finished) and "not decided" (plan) on a tie question: held until answered, nothing assumed', () => {
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): before, the usual test (welch) with "taken as yes" and a caution; now no test until it is answered
  const d = ch({ unsure: [{ label: 'the room', how: 'done', screen: 's_place_done' }] });
  assert.equal(d.id, null); assert.equal(d.assumed.length, 0); assert.ok(d.open.includes('s_place_done')); assert.equal(d.blockers.code, 'not_answered');
  const p = ch({ unsure: [{ label: 'the room', how: 'plan', screen: 's_place' }] });
  assert.equal(p.id, null); assert.equal(p.assumed.length, 0); assert.ok(p.open.includes('s_place'));
  assert.equal(ch({ unsure: [] }).id, 'welch', 'answered: the usual test');
});
test('finding 8: "not decided" on when it is measured holds; a crossover with amounts is stated', () => {
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): before, "taken as once, at the end"
  { const w = ch({ when: 'nd' }); assert.equal(w.id, null); assert.equal(w.assumed.length, 0); assert.ok(w.open.includes('o_when')); }
  assert.ok(ch({ cross: 'both', amounts: 'amounts' }).assumed.some(a => /conditions in turn/.test(a)), 'job N: a crossover with amounts is three conditions in turn, stated');
  assert.equal(C.choose.toString().includes('median'), false);
});
test('finding 4: a shared level is judged after a tied place becomes the unit', () => {
  const r = ch({ kind: 'yesno', tied: [{ col: 'room', label: 'the room', levels: [3, 3] }, { col: 'measuring day', label: 'the measuring day', levels: [1, 2], shared: 1 }] });
  assert.equal(r.id, 'additive'); assert.ok(r.blocks.some(b => b.col === 'measuring day'));
});
test('finding 5: a main result with no test names itself and its own reason', () => {
  const r = ch({ tied: [{ col: 'measuring day', label: 'the measuring day', levels: [1, 2], shared: 1 }], several: { rule: 'one', items: [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind: 'score', role: 'main' }] } });
  assert.equal(r.id, null); assert.match(r.unsupported, /result 2/); assert.match(r.label, /tied/);
});
// SciPy and NumPy (make_jobw_refs.py, 12 November 2026)
const REF = { split: { n: [4, 4], diff: 1.7375000000000007, t: 7.505294535468939, p: 0.0003062666564404643, df: 5.928505706367053, idiff: 0.6499999999999986, it: 0.8173029975005088, ip: 0.44771722963499355, idf: 5.497382311367175 }, fallback: { diff: 0.2380952380952383, t: 1.4433756729740654, df: 2, p: 0.28571428571428553 } };
const SPLIT = [['A', 'A1', 'female', 10.1], ['A', 'A1', 'female', 11.0], ['A', 'A1', 'male', 12.2], ['A', 'A2', 'female', 9.4], ['A', 'A2', 'male', 11.9], ['A', 'A2', 'male', 12.6],
  ['A', 'A3', 'female', 10.8], ['A', 'A3', 'male', 11.1], ['A', 'A4', 'female', 9.9], ['A', 'A4', 'male', 13.0],
  ['B', 'B1', 'female', 12.5], ['B', 'B1', 'male', 13.1], ['B', 'B2', 'female', 11.7], ['B', 'B2', 'male', 14.4], ['B', 'B3', 'female', 13.3], ['B', 'B3', 'female', 12.1], ['B', 'B3', 'male', 13.8],
  ['B', 'B4', 'male', 15.0], ['B', 'B4', 'male', 14.2], ['B', 'B5', 'female', 12.0], ['B', 'B5', 'male', 12.9]];
test('the split-plot by holder values against SciPy: Welch on the holder values and on the sex difference in each holder; a one-sex holder left out', () => {
  const c = ch({ sexQ: 'yes', holders: cages, sexApart: false });
  const r = A.run({ columns: ['side', 'holder', 'sex', 'value'], rows: SPLIT.map(x => x.slice()) }, ['A', 'B'], c, 'sex');
  assert.ok(r.ok, r.message);
  assert.deepEqual(Object.values(line(r, 'one value per holder')), REF.split.n); assert.equal(line(r, 'holders left out'), 1);
  const R = REF.split; close(line(r, 'difference in means'), R.diff, 'diff'); close(line(r, 't'), R.t, 't'); close(line(r, 'df (Welch)'), R.df, 'df'); close(line(r, 'p'), R.p, 'p');
  const i = line(r, 'interaction'); close(i[0], R.idiff, 'interaction'); close(i[2], R.it, 'interaction t'); close(i[3], R.idf, 'interaction df'); close(i[4], R.ip, 'interaction p');
  close(A.mainP(r), R.p, 'the power counts the main result');
});
test('two-way ANOVA on holder shares with one holder in a combination: the sides compared with sex as a term, against NumPy least squares', () => {
  const c = ch({ kind: 'yesno', sexQ: 'yes', holders: cages, sexApart: true });
  const H = [['A', 'A1', 'female', [1, 0, 1]], ['A', 'A2', 'male', [0, 0, 1]], ['B', 'B1', 'female', [1, 1, 1]], ['B', 'B2', 'male', [1, 0, 1]], ['B', 'B3', 'female', [1, 1, 0]]];
  const rows = H.flatMap(([s, h, x, v]) => v.map(y => [s, h, x, y ? 'yes' : 'no']));
  const r = A.run({ columns: ['side', 'holder', 'sex', 'value'], rows }, ['A', 'B'], c, 'sex');
  assert.ok(r.ok, r.message); assert.match(r.test, /additive model/);
  const R = REF.fallback; close(line(r, 'adjusted difference'), R.diff, 'diff'); close(line(r, 't'), R.t, 't'); close(line(r, 'df'), R.df, 'df'); close(line(r, 'p'), R.p, 'p');
});
test('the lot rule (job W): lots shared by some of them, or not known, get no test; every one gets each lot, or each its own, keeps the test', () => {
  const lot = l => ({ label: l, nested: false });
  assert.equal(ch({ tied: [lot('the lot of what is given (shared by some of them)')] }).describe, true);
  assert.equal(ch({ tied: [lot('the lot of what is given (who got which lot is not known)')], holders: cages }).describe, true, 'even with holders: a lot may span holders');
  assert.equal(ch({ tied: [{ label: 'the lot of what is given', nested: true }], holders: { shared: false, alone: true } }).id, 'welch', 'a lot for each one, alone');
  assert.equal(ch({ tied: [{ label: 'the lot of what is given', nested: true }], holders: { shared: false, H: 8, perSide: 4, per: 3 } }).describe, true, 'together, own portions: the lot is shared by several');
  const { SC } = load(), W2 = { subject: 'mouse', subjects: 'mice', holder: 'cage', holders: 'cages' };
  const c = a => SC.measuring(Object.assign({ given: 'what is given' }, a), W2).cautions.join(' ');
  assert.match(c({ lot: 'week', lotAll: 'all' }), /these lots only/); assert.match(c({ batch: 'more', lotAll: 'own' }), /a lot of its own/);
  assert.doesNotMatch(c({ lot: 'week', lotAll: 'split' }), /lot/); assert.match(c({ lot: 'week' }), /more than one lot or batch/, 'a session file without the new screen keeps the old caution');
});
