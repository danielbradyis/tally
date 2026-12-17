// Tied to one side (12 November 2026): no test, the readings described, and the better set-up with its power.
// Every branch of the rule in choice.js, the description against pandas, NumPy and SciPy, the two partial cases
// that keep a test against SciPy and statsmodels, and the power of the better set-ups against SciPy's noncentral t
// and a NumPy simulation (fixtures/tied-refs.json, made by make_tied_refs.py). Run from tally/:
//   node --test tools/session-tester/test/tied.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { TIED, dataset } from './tied-cases.mjs';
const { C, D, A, P, PW } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const stored = JSON.parse(readFileSync(resolve(fx, 'tied-cases.json'), 'utf8')).cases, refs = JSON.parse(readFileSync(resolve(fx, 'tied-refs.json'), 'utf8'));
const close = (got, want, what, rel = 1e-9) => { const g = [got].flat(3), w = [want].flat(3); assert.equal(g.length, w.length, what); g.forEach((x, i) => assert.ok(Math.abs(x - w[i]) <= Math.max(1e-9, rel * Math.abs(w[i])), `${what}: Tally ${x}, reference ${w[i]}`)); };
const vals = o => (Array.isArray(o) || typeof o !== 'object' ? o : Object.values(o));
const line = (r, start) => { const l = r.lines.filter(l => l[0].startsWith(start)); assert.ok(l.length, `no line "${start}"`); return l.length === 1 ? vals(l[0][1]) : l.map(x => vals(x[1])); };
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const base = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, kind: 'number' }, room = { label: 'the room', col: 'room' };
const pick = f => C.choose({ ...base, ...f });

test('the rule: one level on a side and none shared gives no test, whatever the kind of result or design', () => {
  for (const f of [{}, { kind: 'score' }, { kind: 'count' }, { kind: 'yesno' }, { kind: 'category' }, { kind: 'time' }, { cross: 'both' }, { amounts: 'amounts' }, { when: 'startend' }, { sexQ: 'allow' }, { sexQ: 'yes' }, { holders: { shared: true, perSide: 5, per: 4 } }, { holders: { shared: true, perSide: 1, per: 4 } }, { when: 'weekly', course: 'speed' }]) {
    const r = pick({ ...f, tied: [room] }), free = pick(f);
    assert.equal(r.id, null, JSON.stringify(f)); assert.equal(r.describe, true); assert.equal(r.label, 'no test (tied to one side)'); assert.equal(r.row, null);
    assert.match(r.unsupported, /No test and no p value: the room belongs to one side only/); assert.match(r.unsupported, /Hurlbert 1984/);
    assert.equal(JSON.stringify(r.tied.map(t => t.label)), JSON.stringify(['the room']));
    // what it would have been without the tie is named, never run
    if (free.id) assert.equal(JSON.stringify(r.would), JSON.stringify({ label: free.label, name: free.name })); else assert.equal(r.would, null);
    assert.match(r.assumed.join(' '), /How many levels of the room: not asked; one on each side taken/);
  }
  // the older form of the fact (labels only), several things at once, and levels given as one a side
  assert.equal(pick({ blocksCant: ['the room'] }).describe, true);
  assert.match(pick({ tied: [room, { label: 'the person measuring', col: 'measured by' }] }).unsupported, /the room and the person measuring belong to one side only/);
  assert.equal(pick({ tied: [{ ...room, levels: [1, 1] }] }).describe, true);
  assert.equal(pick({ tied: [{ ...room, levels: [1, 1] }] }).assumed.join(' ').includes('not asked; one on each side'), false);
  // nothing given on purpose: there are no sides, so nothing is tied
  assert.equal(pick({ differs: 'no', tied: [room] }).describe, undefined);
  assert.equal(pick({}).describe, undefined, 'no tie: the usual choice, unchanged');
  // the trigger is narrow (Daniel, 11 November 2026): many sites, sessions or people with both sides in each never give it
  for (const f of [{ blocks: [{ col: 'site', label: 'the site' }] }, { blocks: [{ col: 'site', label: 'the site' }, { col: 'measured by', label: 'the person measuring' }], kind: 'score' }, { blocks: [{ col: 'session', label: 'the session' }], cross: 'both' }, { tied: [] }]) assert.equal(pick(f).describe, undefined, JSON.stringify(f));
});
test('the better set-up is the choice Tally makes when every side is inside each level', () => {
  let r = pick({ tied: [room] }); assert.equal(r.better.id, 'additive'); assert.equal(JSON.stringify(r.better.blocks.map(b => b.col)), JSON.stringify(['room'])); assert.equal(r.better.label, 'C32');
  r = pick({ tied: [room], when: 'startend', holders: { shared: true, perSide: 5, per: 4 } }); assert.equal(r.better.label, 'C38, then C32 with C35'); assert.equal(r.summary, 'mean');
  r = pick({ tied: [{ label: 'the time of day of measuring' }] }); assert.equal(r.better.id, 'welch', 'no column: nothing to allow for, the plain test');
  r = pick({ tied: [room], kind: 'score' }); assert.equal(r.better.id, 'vanelteren', 'job N: a score with the room as a stratum');
  r = pick({ tied: [room], cross: 'both' }); assert.equal(r.better.id, 'xover');
  r = pick({ tied: [room], when: 'weekly', course: 'speed' }); assert.equal(r.better.label, 'C40, then C32', 'job J: one rate per subject, then the room as a term');
});
test('partial cases: the level is the unit with 2 or more on every side; one side split and the other not gets no test; a shared level carries the comparison', () => {
  let r = pick({ tied: [{ ...room, levels: [3, 3] }] });
  assert.equal(r.id, 'welch'); assert.equal(r.summary, 'mean'); assert.equal(r.unitCol, 'room'); assert.equal(r.label, 'C38, then row 1'); assert.equal(r.describe, undefined);
  assert.match(r.cautions.join(' '), /The room is the unit.*3 and 3.*fewer than 4/); assert.match(r.name, /One value per room/);
  assert.equal(pick({ tied: [{ ...room, levels: [2, 2] }] }).id, 'welch'); assert.equal(pick({ tied: [{ ...room, levels: [4, 2] }] }).id, 'welch');
  // (a) one side split over places, the other in one, none shared: the single place still cannot be told from its side
  for (const lv of [[2, 1], [1, 2], [5, 1], [2, 2, 1]]) assert.equal(pick({ tied: [{ ...room, levels: lv }], amounts: lv.length > 2 ? 'amounts' : 'one' }).describe, true, lv.join());
  // (b) a level holds every side: the additive model, with the limit stated
  r = pick({ tied: [{ ...room, levels: [2, 1], shared: 1 }] });
  assert.equal(r.id, 'additive'); assert.equal(JSON.stringify(r.blocks.map(b => b.col)), JSON.stringify(['room'])); assert.match(r.cautions.join(' '), /1 of its levels holds every side, and only that one carries the comparison; the model has it as a term/);
  // where the level cannot be a term of the model, a test would take in the one-sided levels and be biased: no test
  for (const f of [{ kind: 'score' }, { kind: 'count' }, { kind: 'yesno' }, { kind: 'time' }, { kind: 'category' }, { cross: 'both' }, { sexQ: 'yes' }]) { r = pick({ tied: [{ ...room, shared: 2 }], ...f }); assert.equal(r.describe, true, JSON.stringify(f)); assert.match(r.cautions.join(' '), /A comparison inside the shared levels alone would be fair/); }
  assert.equal(pick({ tied: [{ label: 'the time of day of measuring', shared: 1 }] }).describe, true, 'no column: it cannot be a term');
  // with holders the shared level is a term for the holders
  assert.equal(pick({ tied: [{ ...room, shared: 1 }], holders: { shared: true, perSide: 5, per: 4 } }).id, 'additive');
  // a crossover, or a second one-sided thing, cannot have the level as the unit
  assert.equal(pick({ tied: [{ ...room, levels: [2, 2] }], cross: 'both' }).describe, true);
  r = pick({ tied: [{ ...room, levels: [3, 3] }, { label: 'the delivery', col: 'delivery', levels: [2, 2] }] }); assert.equal(r.describe, true); assert.match(r.unsupported, /the delivery belongs/);
  assert.doesNotMatch(pick({ tied: [{ ...room, levels: [20, 20] }] }).cautions.join(' '), /With so few/);
  // one thing shared, another tied: still no test
  assert.equal(pick({ tied: [{ ...room, shared: 1 }, { label: 'the person measuring', col: 'measured by' }] }).describe, true);
});
test('a lot for each holder: the test stands when the holder is the unit, and not otherwise', () => {
  const lot = { label: 'the lot of what is given', nested: true };
  let r = pick({ tied: [lot], holders: { shared: true, perSide: 5, per: 4 } });
  assert.equal(r.id, 'welch'); assert.equal(r.describe, undefined); assert.match(r.cautions.join(' '), /lot of its own.*the test stands/);
  // job W (lot rule, two statisticians agreed): each one in a holder of its own, so a lot for each holder is a lot for each one, nested in the unit
  r = pick({ tied: [lot], holders: { shared: false, alone: true } }); assert.equal(r.describe, undefined); assert.equal(r.id, 'welch'); assert.match(r.cautions.join(' '), /these lots only/);
  // together in a cage, each with its own portion (science review): the cage's lot goes to several on one side, so no test
  assert.equal(pick({ tied: [lot], holders: { shared: false, H: 8, perSide: 4, per: 3 } }).describe, true);
  assert.equal(pick({ tied: [lot] }).describe, true, 'nothing known about housing: the safer way');
  assert.equal(pick({ tied: [lot], holders: { shared: true, perSide: 1, per: 4 } }).describe, true);
  assert.equal(pick({ tied: [lot, room], holders: { shared: true, perSide: 5, per: 4 } }).describe, true, 'the room still ties it');
});

test('the stored datasets are made again exactly from their seeds; the tied column follows the side and draws nothing', () => {
  TIED.forEach((c, i) => assert.equal(JSON.stringify(dataset(D, c)), JSON.stringify(stored[i].dataset), c.name));
  const c = TIED[0], d = D.make(c.spec), plain = D.make({ ...c.spec, tiedCols: [] }), s = d.columns.indexOf('side'), t = d.columns.indexOf('room'), v = d.columns.indexOf('value');
  assert.ok(d.rows.every(r => r[t] === (r[s] === 'side A' ? 'room 1' : 'room 2')));
  assert.deepEqual(d.rows.map(r => r[v]), plain.rows.map(r => r[plain.columns.indexOf('value')]));
});
for (const [i, c] of TIED.entries()) test(`${c.name}: Tally against the reference`, () => {
  const ch = C.choose(c.facts), d = stored[i].dataset, r = A.run(d, c.spec.sides, ch, 'second'), f = refs.cases[c.name];
  assert.ok(r.ok, r.message);
  if (c.name === 'unit' || c.name === 'partial') {
    assert.equal(r.describeOnly, undefined);
    close(line(r, c.name === 'unit' ? 'difference in means' : 'adjusted difference'), f.diff, 'diff', 1e-6); close(line(r, '95% interval'), f.ci, 'ci', 1e-6); close(line(r, 't'), f.t, 't', 1e-6); close(line(r, 'df'), f.df, 'df', 1e-6); close(line(r, 'p'), f.p, 'p', 1e-6);
    if (c.name === 'unit') close(line(r, 'one value per holder'), f.n, 'rooms'); else close(line(r, 'adjusted difference'), f.diff_room1, 'the estimate comes from the shared room alone', 1e-9);
    return;
  }
  // described, never tested: no p, no interval, no standard error, no t or F anywhere in the result
  assert.equal(r.describeOnly, true); assert.equal(r.id, null); assert.match(r.two, /NOT SEPARABLE FROM THE ROOM/);
  assert.ok(!r.lines.some(l => /(^|\W)(p|t|F|df|U|H|W\+|chi-square|interval|standard error|odds ratio)(\W|$)/.test(l[0].replace(/\(n - 1\)/, ''))), r.lines.map(l => l[0]).join(' | '));
  assert.ok(Number.isNaN(PW.pOf(r)), 'nothing the power code could count as found');
  const T = { n: c.facts.holders ? 'one value per holder' : c.name.startsWith('cross') ? 'pairs' : 'n by side', mean: c.spec.start ? 'mean end value by side' : 'mean by side', sd: c.spec.start ? 'SD end value by side' : 'SD by side', median: 'median', range: 'lowest and highest', diff: c.name === 'cross-number' ? 'mean of the differences' : 'difference in', sd_diff: 'SD of the differences', share: 'share', events: 'events', table: 'table', start: 'mean start', change: 'mean change', diff_change: 'difference in mean change' };
  for (const [k, want] of Object.entries(f)) {
    if (k === 'shares') { for (const [o, v] of Object.entries(want)) close(line(r, `share of ${o} by side`), v, o); continue; }
    let got = line(r, T[k]);
    if (k === 'diff' && c.spec.start) got = line(r, 'difference in means');
    if (k === 'n' && c.name.startsWith('cross')) got = [got];
    close(got, want, `${c.name} ${k}`);
  }
  assert.equal(r.lines.length, stored[i].tally.lines.length);
});
test('job D: the places as the unit: the dataset made with holderCol is the renamed one, and the analysis is the stored one', () => {
  const i = TIED.findIndex(c => c.name === 'unit'), c = TIED[i], ch = C.choose(c.facts);
  const d = D.make({ ...c.spec, holderCol: 'room' });
  const J = JSON.stringify; assert.equal(J(d.columns), J(dataset(D, c).columns)); assert.equal(J(d.rows), J(dataset(D, c).rows));
  assert.equal(ch.unitCol, 'room'); assert.equal(J(A.run(d, c.spec.sides, ch).lines), J(stored[i].tally.lines));
  // a row with no place is refused, never made a place of its own (science review, job D)
  const e = JSON.parse(J(d)); e.rows[0][e.columns.indexOf('room')] = ''; const r = A.run(e, c.spec.sides, ch); assert.equal(r.ok, false); assert.match(r.message, /no value for room/);
  // with no holderCol the column keeps its old name, so every earlier dataset is unchanged
  assert.ok(D.make(c.spec).columns.includes('holder'));
});
test('a very large or an empty side is described without stopping', () => {
  const ch = pick({ tied: [room] }), big = D.make({ kind: 'number', sides: ['side A', 'side B'], effects: [0, 1], sizes: [150000, 150000], typical: 20, sd: 2, seed: 9 });
  const r = A.run(big, ['side A', 'side B'], ch, 'second'); assert.ok(r.ok, r.message); assert.equal(r.lines.length, 6);
  const e = A.run({ columns: ['id', 'side', 'value'], rows: [['S1', 'side A', 3], ['S2', 'side A', 5]] }, ['side A', 'side B'], ch, 'second');
  assert.ok(e.ok); assert.ok(Number.isNaN(Object.values(e.lines.find(l => l[0].startsWith('lowest'))[1])[1][0]));
});
test('no figure is left without a reference: every line of every description is covered', () => {
  const n = { number: 6, 'number-3': 7, 'number-start': 9, 'holders-mean': 6, 'holders-share': 6, 'holders-median': 6, yesno: 3, category: 4, time: 4, 'cross-number': 5, 'cross-yesno': 3, score: 6 };
  for (const [name, k] of Object.entries(n)) assert.equal(stored.find(c => c.name === name).tally.lines.length, k, name);
});

// the power of the better set-ups, through power.js (the same generator and analysis as every other power figure)
const two = ['side A', 'side B'], num = { kind: 'number', typical: 10, sd: 1, seed: 20261112 }, N = 4000;
function betterRun(better, spec) { const ch = pick({ tied: [room] }); return PW.run(PW.plan({ spec: { ...num, sides: two, effects: [0, spec.d], sizes: [20, 20] }, sides: two, choice: ch, f2: 'second', analysisOk: true, sims: N, better })); }
test('no power for the tied study itself; the better set-ups agree with SciPy and NumPy', () => {
  const ch = pick({ tied: [room] }), w = refs.power.within;
  const within = { key: 'within', title: 'both sides in every room', choice: ch.better, spec: { ...num, sides: two, effects: [0, w.d], sizes: [w.n, w.n], blocks: [{ col: 'room', share: w.share }] } };
  const units = refs.power.units.map(u => ({ key: `unit${u.m}-${u.icc}`, title: `${u.m} rooms a side`, choice: C.chooseInner({ ...base, holders: { shared: true, perSide: u.m, per: u.per } }), spec: { ...num, sides: two, effects: [0, u.d], holders: [u.m, u.m], per: u.per, icc: u.icc } }));
  const r = betterRun([within, ...units], { d: w.d });
  assert.equal(r.ok, false); assert.match(r.why, /No power statement for the study as planned/); assert.equal(r.main, undefined); assert.equal(r.better.length, 5); assert.equal(r.sims, N);
  const se = (a, b, n) => Math.sqrt(a * (1 - a) / N + (n ? b * (1 - b) / n : 0));
  assert.ok(Math.abs(r.better[0].power - w.ref) <= 3 * se(w.ref, 0, 0), `within: Tally ${r.better[0].power}, noncentral t ${w.ref}`);
  refs.power.units.forEach((u, i) => { const b = r.better[i + 1]; assert.ok(Math.abs(b.power - u.power) <= 3 * se(b.power, u.power, u.runs), `${u.m} a side, share ${u.icc}: Tally ${b.power}, NumPy ${u.power}`); assert.equal(b.failed, 0); console.log(`  ${u.m} places a side (share ${u.icc}): Tally ${(100 * b.power).toFixed(1)}%, NumPy ${(100 * u.power).toFixed(1)}%`); });
  console.log(`  both sides in every room: Tally ${(100 * r.better[0].power).toFixed(1)}%, noncentral t ${(100 * w.ref).toFixed(1)}%`);
  // the false-alarm rate of a better set-up, by the same route
  const z = betterRun([{ ...within, spec: { ...within.spec, effects: [0, 0] } }], { d: 0.9 });
  assert.equal(z.better, undefined, 'no effect to find: no figure');
  const nul = PW.share({ ...within.spec, effects: [0, 0] }, two, ch.better, 'second', N, PW.baseSeed(1)); assert.ok(nul.power <= 0.05 + 3 * nul.se, `null ${nul.power}`);
});
test('no figure at all when the numbers are illustrative, when there is no better set-up, and a 0% or 100% figure is a fault', () => {
  const ch = pick({ tied: [room] }), spec = { ...num, sides: two, effects: [0, 1], sizes: [20, 20] }, b = [{ key: 'within', title: 'x', choice: ch.better, spec: { ...spec, blocks: [{ col: 'room', share: 0.1 }] } }];
  assert.match(PW.plan({ spec, sides: two, choice: ch, illustrative: true, better: b }).why, /illustrative/);
  let r = PW.run(PW.plan({ spec, sides: two, choice: ch, better: [] })); assert.equal(r.ok, false); assert.equal(r.better, undefined);
  r = PW.run(PW.plan({ spec, sides: two, choice: ch, sims: 200, better: [{ ...b[0], spec: { ...b[0].spec, effects: [0, 9] } }] })); assert.equal(r.better[0].fault, 'all');
  const rank2 = { key: 'unit2', title: 'y', choice: C.chooseInner({ ...base, kind: 'score', holders: { shared: true, perSide: 2, per: 5 } }), spec: { kind: 'score', typical: 3, sd: 1, lowest: 1, highest: 5, seed: 5, sides: two, effects: [0, 1], holders: [2, 2], per: 5, icc: 0.05 } };
  r = PW.run(PW.plan({ spec, sides: two, choice: ch, sims: 200, better: [rank2] })); assert.equal(r.better[0].fault, 'none', 'a rank test cannot reach p below 0.05 with 2 a side');
});
test('file 2 says no test on purpose, gives no p value anywhere in its results, and numbers the better set-ups', () => {
  const c0 = TIED[0], ch = C.choose(c0.facts), d = dataset(D, c0), a = A.run(d, c0.spec.sides, ch, 'second');
  const power = { ok: false, why: 'No power statement for the study as planned: Tally gives no test for it.', better: [{ key: 'within', title: 'both sides inside every level of the room', power: 0.8, se: 0.01 }, { key: 'unit2', title: '2 rooms on each side', power: 0, fault: 'none' }], sims: 1000, alpha: 0.05, seed: 1, datasetSeed: 2, seedRule: 'rule', generator: 'g', maxSe: 0.016, smallest: 1.5 };
  const ctx = { code: 'T01', date: '2026-11-12', packName: 'Mice', plan: ['a plan line'], planIds: ['x'], measure: { label: 'Weight', unit: 'g', kind: 'number' }, sides: c0.spec.sides, sideNames: [['side A', 'not given'], ['side B', 'given']], choice: ch, numbers: { illustrative: false, used: { typical: 20 }, from: {}, kind: 'number' }, dataset: d, datasetNotes: [], datasetNotes2: [], table: D.table(d), analysis: a, recording: 'rec', sim: { spec: c0.spec }, power, betterNotes: ['A stepped wedge: no figure.'] };
  const two2 = P.prompt2(ctx), res = two2.slice(two2.indexOf("TALLY'S RESULTS"), two2.indexOf('POWER BY SIMULATION'));
  assert.match(two2, /Test: NONE, ON PURPOSE/); assert.match(two2, /Without the tie, Tally's choice would have been row 1: Welch's t test\. It is not run\./);
  assert.match(res, /NOT SEPARABLE FROM THE ROOM/); assert.match(res, /No p value, no interval and no standard error/);
  assert.ok(!/^\d+\. (p|t|df|F|U|95% interval|p \(exact, two-sided\))( |:)/m.test(res), res);
  assert.match(two2, /A BETTER SET-UP, AND WHAT IT BUYS/); assert.match(two2, /^P1\. both sides inside every level of the room: 80\.0%, about 8 times in 10$/m); assert.match(two2, /^P2\. 2 rooms on each side: NO FIGURE.*cannot reach p below 0\.05/m);
  assert.match(two2, /- A stepped wedge: no figure\./); assert.match(two2, /Choice: <agree or disagree that no test should be given>/); assert.match(two2, /Power: <agree or disagree> for each of P1 to P2/);
  assert.equal((two2.match(/^6\. /gm) || []).length, 2, 'six described lines, and six to check');
  // prompt 1 stays blind: no word of the refusal, and the same dataset
  const one = P.prompt1(ctx); assert.ok(!/no test|NOT SEPARABLE|tied to one side/i.test(one.slice(0, one.indexOf('IGNORE EVERYTHING BELOW')))); assert.ok(one.includes(D.table(d)) && two2.includes(D.table(d)));
});
