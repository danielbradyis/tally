// Build job F (12 November 2026): an early look, losses and exclusions, how the sides were formed and who knew
// (conduct.js). Every number against SciPy and statsmodels (test/make_conduct_refs.py writes fixtures/conduct-refs.json
// from the datasets of make-conduct-fixtures.mjs); the rules, the words and the new screen as unit tests.
// Run from tally/: node --test tools/session-tester/test/conduct.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { CONDUCT_CASES, runCase } from './make-conduct-fixtures.mjs';
import { rankExactP } from './rank-ref.mjs';
const { C, CD, PW, D } = load();
const REF = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures', 'conduct-refs.json'), 'utf8'));
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: Tally ${a}, reference ${b}`);
const deq = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);
const line = (lines, re) => { const l = lines.find(([k]) => re.test(k)); assert.ok(l, 'no line ' + re); return l[1]; };

// The rank tests' p by rank-ref.mjs: the measured rows, and the worst-case placement as conduct.js states it (the lost
// beyond every measured value, against the difference).
function rankRef(c, { ch, d }) {
  const sides = c.spec.sides, col = n => d.columns.indexOf(n), st = col('status'), med = a => { const b = a.slice().sort((x, y) => x - y), h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };
  const kept = d.rows.filter(r => r[st] !== 'lost'), lost = f => d.rows.filter(r => r[st] === 'lost' && f(r)).length;
  if (ch.id === 'mannwhitney' && !ch.summary) {
    const si = col('side'), vi = col('value'), ys = sides.map(s => kept.filter(r => r[si] === s).map(r => r[vi])), all = ys.flat();
    const lo = Math.min(...all) - 1, hi = Math.max(...all) + 1, up = med(ys[1]) >= med(ys[0]), ls = sides.map(s => lost(r => r[si] === s));
    return { primary: rankExactP(ys[1], ys[0]).p, worst: rankExactP(ys[1].concat(Array(ls[1]).fill(up ? lo : hi)), ys[0].concat(Array(ls[0]).fill(up ? hi : lo))).p };
  }
  if (ch.id === 'xoverrank') {
    const fi = col('first'), a = col(sides[1]), b = col(sides[0]), pd = f => kept.filter(r => r[fi] === f).map(r => (f === sides[1] ? r[a] - r[b] : r[b] - r[a]));
    const pB = pd(sides[1]), pA = pd(sides[0]), s = med(pB) >= med(pA) ? 1 : -1, big = Math.max(...pB.concat(pA).map(Math.abs)) + 1;
    return { primary: rankExactP(pB, pA).p, worst: rankExactP(pB.concat(Array(lost(r => r[fi] === sides[1])).fill(-s * big)), pA.concat(Array(lost(r => r[fi] === sides[0])).fill(s * big))).p };
  }
  return null;
}
for (const c of CONDUCT_CASES) {
  const ref = REF.cases.find(r => r.name === c.name);
  test(`conduct, ${c.name}: against SciPy and statsmodels`, () => {
    const { r, rule } = runCase(c), L = r.lines, P = r.primary.lines;
    assert.ok(r.primary.ok, r.primary.message);
    // the losses, by side, and the complete-case primary analysis
    if (typeof ref.lost === 'number') { if (ref.lost) assert.equal(line(L, /^pairs planned/)[1], ref.lost); }
    else if (Object.values(ref.lost).some(x => x)) deq(line(L, /^lost by side/), ref.lost);
    // engine wiring 2: a rank test's p is the engine's (exact with ties, TA-G1-17), checked against rank-ref.mjs on the
    // measured rows (and, for the worst cases, on the same placements); SciPy's p differs in its method
    const rank = rankRef(c, runCase(c));
    if (rank) close(line(P, /^p$/), rank.primary, 1e-9, 'primary p (exact with ties)');
    else if (ref.primary.p != null) close(line(P, /^p$/), ref.primary.p, 1e-6, 'primary p');
    if (ref.primary.est != null) { close(line(P, /^(adjusted )?(mean )?difference(?! between)/), ref.primary.est, 1e-9, 'estimate'); const ci = line(P, /^95% interval/); close(ci[0], ref.primary.ci[0], 1e-6, 'interval'); close(ci[1], ref.primary.ci[1], 1e-6, 'interval'); }
    if (ref.primaryLogrank != null) close(line(P, /^p$/), ref.primaryLogrank, 1e-6, 'log-rank p');
    // the look: its share, its thresholds (SciPy's bivariate normal), its p, and the adjusted estimate
    if (ref.look) {
      close(line(L, /information fraction/), ref.look.t, 1e-12, 't');
      const th = line(L, /^thresholds/);
      close(th[0], ref.look.p[0], 1e-9, 'look threshold'); close(th[1], ref.look.p[1], 1e-5, 'end threshold'); close(th[3], ref.look.z[1], 1e-5, 'end z');
      close(line(L, /^look: p$/), ref.look.pLook, 1e-6, 'look p');
      if (ref.look.adjusted) line(L, /^adjusted difference at the end/).forEach((v, i) => close(v, ref.look.adjusted[i], 1e-6, 'adjusted estimate ' + i));
    } else assert.ok(!rule);
    // the sensitivity analysis
    if (ref.tip) {
      close(line(L, /w = (sum over sides|the mean over the two orders|the lost share of the pairs)/), ref.tip.w, 1e-12, 'w');
      assert.ok(line(L, /result class of the primary/).startsWith(ref.tip.class + ' '));
      const tips = L.filter(([k]) => /^sensitivity, the missing shifted/.test(k)).map(l => l[1][0]);
      assert.equal(tips.length, ref.tip.deltas.length); tips.forEach((v, i) => close(v, ref.tip.deltas[i], 1e-6, 'tipping delta ' + i));
    }
    if (ref.fisher) { const a = line(L, /every lost side B a no/), b = line(L, /every lost side B a yes/); deq(a[0], ref.fisher[0][0]); close(a[1], ref.fisher[0][1], 1e-9, 'Fisher worst'); deq(b[0], ref.fisher[1][0]); close(b[1], ref.fisher[1][1], 1e-9, 'Fisher best'); }
    if (ref.mw != null) close(line(L, /worst-case placement.*Mann-Whitney/), rank ? rank.worst : ref.mw, 1e-9, 'Mann-Whitney worst case');
    if (ref.wilcoxon != null) close(line(L, /worst-case placement.*Wilcoxon/), ref.wilcoxon, 1e-9, 'Wilcoxon worst case');
    if (ref.mwx != null) close(line(L, /worst-case placement.*period differences/), rank ? rank.worst : ref.mwx, 1e-9, 'crossover rank worst case');
    if (ref.logrank != null) close(line(L, /censoring counted as the event/), ref.logrank, 1e-6, 'log-rank worst case');
  });
}

test('boundaries: two and three looks (gsDesign sfLDOF, one-sided 0.025, test.type 2)', () => {
  const b2 = CD.boundaries([0.5, 1], CD.spendB), b3 = CD.boundaries([1 / 3, 2 / 3, 1], CD.spendB);
  close(b2[0].z, 2.9626, 1e-4, 'look'); close(b2[1].z, 1.9686, 1e-4, 'end');
  [3.7103, 2.5114, 1.9930].forEach((z, i) => close(b3[i].z, z, 2e-4, 'three looks ' + i));   // the values both reviewers computed
});

test('the look: the rule on Welch\'s t test against an independent NumPy simulation', () => {
  const ch = C.choose({ differs: 'yes', cross: 'one', amounts: 'one', when: 'end', kind: 'number', words: {} }), N = 10000;
  for (const r of REF.power.seq) {
    const rule = CD.lookRule({ look: 'stop' }, ch, [r.n, r.n]), spec = { kind: 'number', sides: ['a', 'b'], effects: [0, r.d], sizes: [r.n, r.n], typical: 10, sd: 1, digits: 6, conduct: { look: rule } };
    let hits = 0, naive = 0, stops = 0;
    for (let i = 0; i < N; i++) { const o = PW.trial(spec, spec.sides, ch, 'second', PW.seedOf(PW.baseSeed(91), i)); if (o.p === 0) hits++; if (o.naive) naive++; if (o.stopped) stops++; }
    const tol = p => 3 * Math.sqrt(p * (1 - p) / N + p * (1 - p) / r.runs) + 1e-9;
    assert.ok(Math.abs(hits / N - r.rule) <= tol(r.rule), `rule n ${r.n} d ${r.d}: Tally ${hits / N}, NumPy ${r.rule}`);
    assert.ok(Math.abs(naive / N - r.naive) <= tol(r.naive), `0.05 at each look n ${r.n} d ${r.d}: Tally ${naive / N}, NumPy ${r.naive}`);
    assert.ok(Math.abs(stops / N - r.stop) <= tol(r.stop), `stopping n ${r.n} d ${r.d}: Tally ${stops / N}, NumPy ${r.stop}`);
    if (r.d === 0) assert.ok(hits / N <= 0.05 + tol(0.05), 'the rule keeps the false-alarm rate at 5%');
  }
});

test('losses: power with 2 lost on each of 12 equals Welch with 10 a side (statsmodels)', () => {
  const ch = C.choose({ differs: 'yes', cross: 'one', amounts: 'one', when: 'end', kind: 'number', words: {} }), N = 4000;
  for (const r of REF.power.lost) {
    const spec = { kind: 'number', sides: ['a', 'b'], effects: [0, r.d], sizes: [r.n, r.n], typical: 10, sd: 1, digits: 6, conduct: { lost: [r.lost, r.lost] } };
    const s = PW.share(spec, spec.sides, ch, 'second', N, PW.baseSeed(92));
    assert.ok(Math.abs(s.power - r.power) <= 3 * Math.sqrt(r.power * (1 - r.power) / N), `d ${r.d}: Tally ${s.power}, statsmodels ${r.power}`);
  }
});

test('losses: the dataset keeps every value but the lost ones, and complete() drops only those', () => {
  const spec = { kind: 'number', sides: ['a', 'b'], effects: [0, 1], sizes: [9, 9], typical: 10, sd: 1, seed: 5 }, d0 = D.make(spec);
  const d = CD.prepare(d0, { ...spec, conduct: { lost: [2, 3] } }), st = d.columns.indexOf('status'), vi = d.columns.indexOf('value');
  assert.equal(d.rows.filter(r => r[st] === 'lost').length, 5);
  d.rows.forEach((r, i) => assert.equal(r[vi], r[st] === 'lost' ? '' : d0.rows[i][vi]));
  assert.equal(CD.complete(d).rows.length, 13);
  assert.equal(CD.prepare(d0, spec), d0, 'no losses: the dataset is unchanged');
});

test('the answers: facts, the number lost, the plan of losses, and which tests get a look', () => {
  deq(CD.lostFrom('about 3'), { n: 3 }); deq(CD.lostFrom('10%'), { share: 0.1 }); assert.equal(CD.lostFrom('a few'), null);
  const f = CD.facts({ plan: true, interim: 'yes', interimWhat: 'more', drop: 'some', dropText: '3', linked: 'no', pick: 'me', codes: 'ns', analyst: 'codes' });
  assert.equal(f.look, 'more'); assert.equal(f.drop.n, 3); assert.equal(f.alloc, 'chosen'); assert.equal(f.knew.measurer, 'ns'); assert.equal(f.knew.analyst, 'no'); assert.equal(CD.linkedOf(f), false);
  assert.equal(CD.facts({ interim: 'yes' }).look, 'nd', 'a look with nothing said about what it changes counts as not decided');
  deq(CD.lossPlan({ drop: { known: true, n: 3 } }, [10, 10]).per, [1, 2]);
  deq(CD.lossPlan({ drop: { known: true, share: 0.1 } }, [10, 10]).per, [1, 1]);
  const big = CD.lossPlan({ drop: { known: true, n: 20 } }, [5, 5]); deq(big.per, [3, 3]); assert.ok(big.capped);
  const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' }, base = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W };
  assert.equal(CD.lookRule({ look: 'stop' }, C.choose({ ...base, kind: 'number' }), [8, 8]).kind, 'sequential');
  for (const kind of ['yesno', 'time', 'category']) assert.equal(CD.lookRule({ look: 'stop' }, C.choose({ ...base, kind }), [8, 8]).kind, 'unavailable', kind);
  assert.equal(CD.lookRule({ look: 'stop' }, C.choose({ ...base, kind: 'number', amounts: 'amounts' }), [8, 8, 8]).kind, 'unavailable', 'three sides');
  assert.equal(CD.lookRule({ look: 'safety' }, C.choose({ ...base, kind: 'number' }), [8, 8]).kind, 'plain');
  assert.equal(CD.lookRule({ look: null }, C.choose({ ...base, kind: 'number' }), [8, 8]), null);
});

test('the words: not random, not blind, not recorded; "increased" only when drawn at random', () => {
  const W = { subjects: 'mice', subject: 'mouse' }, sides = ['side A', 'side B'];
  const w1 = CD.words(CD.facts({ pick: 'me', codes: 'yes', words: W }), { sides });
  assert.ok(w1.formed.some(x => /chosen by hand, not drawn at random/.test(x) && /Hirst/.test(x)));
  assert.ok(w1.formed.some(x => /person measuring knew/.test(x) && /Bello/.test(x) && /Holman/.test(x)));
  assert.ok(w1.read.some(x => /never "increased"/.test(x))); assert.ok(w1.read.some(x => /No confident wording/.test(x)));
  const w2 = CD.words(CD.facts({ pick: 'tally', conceal: 'no', codes: 'codes', analyst: 'codes', words: W }), { sides });
  assert.equal(w2.formed.length, 0); assert.ok(w2.read.some(x => /"increased" or "reduced" may be used/.test(x))); assert.ok(!w2.read.some(x => /No confident/.test(x)));
  const w3 = CD.words(CD.facts({ pickDone: 'ns', analyst: 'ns', words: W }), { sides });
  assert.ok(w3.formed.some(x => /not recorded as drawn at random/.test(x))); assert.ok(w3.formed.some(x => /not recorded/.test(x) && /person analysing/.test(x)));
  assert.ok(!JSON.stringify(w3).includes('not done'), 'not sure is "not recorded", never "not done" (policy 2.1)');
  const w4 = CD.words(CD.facts({ pick: 'tally', conceal: 'yes', words: W }), { sides });
  assert.ok(w4.formed.some(x => /could see the list in advance/.test(x)));
  const w5 = CD.words(CD.facts({ drop: 'some', dropText: '2', linked: 'ns', removedData: 'drop', words: W }), { sides, loss: CD.lossPlan({ drop: { known: true, n: 2 } }, [6, 6]) });
  assert.ok(w5.losses.some(x => /never dropped silently/.test(x))); assert.ok(w5.losses.some(x => /welfare endpoint are left out/.test(x)));
});

test('the new screen s_interim_what follows the question rules', () => {
  const Q = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'questions.json'), 'utf8'));
  const s = Q.screens.find(x => x.id === 's_interim_what'), t = [s.text, ...s.options.map(o => o.label)].join(' ');
  deq(s.when, [{ a: 's_interim', is: ['yes'] }]);
  // the word checks of tools/questions-walk.mjs (both lists: this screen is in the main questions, not the opening)
  assert.ok(!/\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis)\b/i.test(t));
  assert.ok(!/\b(sample size|variable|factor|hypothesis|statistic|significan|interim|alpha|power)\b/i.test(t), 'no statistics word (P1, P3)');
  assert.equal(s.options[s.options.length - 1].label, 'Not decided yet', 'the not-decided answer last');
  assert.ok(s.topic, 'a topic, so "Not decided yet" is read back');
});

test('the look with a rank test: can it stop at all? (the science review\'s cases)', () => {
  // Mann-Whitney, 5 and 7 at the look: smallest p 2 / C(12, 5) = 0.002525, below 0.00383, so the look can stop
  close(CD.minRankP('mannwhitney', [5, 7]), 2 / 792, 1e-12, 'Mann-Whitney 5 and 7');
  close(CD.minRankP('wilcoxon', [5]), 0.0625, 1e-12, 'Wilcoxon 5 pairs'); close(CD.minRankP('wilcoxon', [8]), 2 / 256, 1e-12, 'Wilcoxon 8 pairs');
  const W = { subjects: 'mice', subject: 'mouse' }, f = CD.facts({ interim: 'yes', interimWhat: 'stop', words: W });
  const say = (id, look, p0) => CD.words(f, { sides: ['side A', 'side B'], ch: { id }, rule: { kind: 'sequential', why: 'stop', look, t: 0.5, p: [p0, 0.049], z: [2.9, 1.97] } }).look.some(x => /cannot stop the study/.test(x));
  assert.equal(say('mannwhitney', [5, 7], 0.00383), false);
  assert.equal(say('mannwhitney', [3, 3], 0.00305), true);
  assert.equal(say('wilcoxon', [8], 0.00305), true, '8 pairs: 0.0078 is above 0.00305');
  assert.equal(say('wilcoxon', [12], 0.00305), false);
  assert.equal(say('welch', [3, 3], 0.00305), false);
  // the code review's points: commas in a typed number, and a share that rounds to none lost
  deq(CD.lostFrom('1,000'), { n: 1000 }); assert.equal(CD.lossPlan({ drop: { known: true, share: 0.01 } }, [10, 10]), null);
});

