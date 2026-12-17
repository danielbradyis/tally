// Job J (11 November 2026): logs, repeats at one go, one rate per subject and the crossover with the period, against
// SciPy, statsmodels and NumPy (test/make_jobj_refs.py). The fixtures are rebuilt here from the cases, so a change to
// the generator or the analysis that is not reflected in the references fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
import { JCASES } from './make-jobj-fixtures.mjs';
import { rankExactP } from './rank-ref.mjs';
const { C, D, A, PW } = load();
const fx = n => JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures', n), 'utf8'));
const REF = fx('jobj-refs.json'), STORED = fx('jobj-cases.json').cases, POW = fx('jobj-power.json').power;
const close = (a, b, what, tol = 1e-6) => {
  if (Array.isArray(b)) { assert.equal(a.length, b.length, what); return b.forEach((x, i) => close(a[i], x, `${what}[${i}]`, tol)); }
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: Tally ${a}, reference ${b}`);
};
const line = (r, start) => { const l = r.lines.find(x => x[0].startsWith(start)); assert.ok(l, `no line "${start}"`); return l[1]; };
for (const c of JCASES) {
  test(`${c.name}: Tally against the reference`, () => {
    const ch = C.choose(c.facts), d = D.make(c.spec), r = A.run(d, c.spec.sides, ch), f = REF.cases[c.name];
    assert.equal(JSON.stringify(d.rows), JSON.stringify(STORED.find(s => s.name === c.name).dataset.rows), 'the dataset is the one the references used');
    assert.ok(r.ok, r.message);
    if (ch.id === 'mainlandgart') { assert.equal(JSON.stringify(line(r, 'changed answers')), JSON.stringify(f.table)); return close(line(r, 'p'), f.p, 'p'); }
    // engine wiring 2: the rank crossover's p is the engine's (exact with ties, TA-G1-17), checked against rank-ref.mjs on
    // the period differences (as analyse.js forms them); SciPy's U stays the reference for U
    if (ch.id === 'xoverrank') {
      close(line(r, 'U'), f.U, 'U');
      const fi = d.columns.indexOf('first'), a = d.columns.indexOf(c.spec.sides[1]), b = d.columns.indexOf(c.spec.sides[0]), S2 = c.spec.sides;
      const pB = d.rows.filter(q => q[fi] === S2[1]).map(q => q[a] - q[b]), pA = d.rows.filter(q => q[fi] === S2[0]).map(q => q[b] - q[a]);
      return close(line(r, 'p'), rankExactP(pB, pA).p, 'p (exact with ties)', 1e-9);
    }
    if (ch.id === 'xover' || ch.id === 'logxover') {
      close(line(r, 'difference'), f.diff, 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); close(line(r, 't'), f.t, 't'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); close(line(r, 'period'), f.period, 'period');
      if (ch.log) { close(line(r, 'ratio'), f.ratio, 'ratio'); close(line(r, '95% interval of the ratio'), f.ratio_ci, 'ratio ci'); }
      return;
    }
    if (f.n) close(Object.values(line(r, 'n by side')), f.n, 'n');
    if (f.F != null) { close(line(r, 'F'), f.F, 'F'); close(line(r, 'df'), f.df, 'df'); }
    if (f.diff != null) { close(r.lines.find(l => /^(difference in means|adjusted difference)/.test(l[0]))[1], f.diff, 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); }
    if (f.t != null) { close(line(r, 't'), f.t, 't'); close(r.lines.find(l => /^df/.test(l[0]))[1], f.df, 'df'); }
    if (f.slope != null) close(line(r, 'common slope'), f.slope, 'slope');
    close(line(r, 'p'), f.p, 'p');
    if (f.ratio != null && !ch.slope) { close(r.lines.find(l => /^ratio/.test(l[0]))[1], f.ratio, 'ratio'); close(line(r, '95% interval of the ratio'), f.ratio_ci, 'ratio ci'); }
    if (f.gmean) close(Object.values(line(r, 'geometric mean by side')), f.gmean, 'geometric means');
  });
}
test('logs: the check on the values as they are is shown, and is the same test on the raw values', () => {
  const c = JCASES.find(x => x.name === 'logwelch'), ch = C.choose(c.facts), d = D.make(c.spec), r = A.run(d, c.spec.sides, ch);
  const raw = A.run(d, c.spec.sides, Object.assign({}, ch, { log: false, id: 'welch' }));
  close(line(r, 'check on the values as they are: p'), line(raw, 'p'), 'raw p'); assert.equal(r.lines.filter(l => l[0] === 'p').length, 1, 'one result p');
});
test('logs: a value of zero or below is refused with a true message, never turned into a log', () => {
  const c = JCASES.find(x => x.name === 'logwelch'), ch = C.choose(c.facts), d = D.make(c.spec); d.rows[0][d.columns.indexOf('value')] = 0;
  assert.match(A.run(d, c.spec.sides, ch).message, /zero or below/);
});
test('repeats: never counted as subjects; a subject below the minimum is left out and counted', () => {
  const c = JCASES.find(x => x.name === 'reps'), ch = C.choose(c.facts), d = D.make(c.spec), r = A.run(d, c.spec.sides, ch);
  const n = Object.values(line(r, 'n by side')).reduce((a, b) => a + b, 0), left = line(r, 'subjects left out');
  assert.equal(n + left, d.rows.length, 'one value per subject, whatever the number of repeats');
  const e = JSON.parse(JSON.stringify(d)), i = e.columns.indexOf('value r1'); e.rows[0][i] = ''; e.rows[0][i + 1] = '';
  assert.equal(line(A.run(e, c.spec.sides, ch), 'subjects left out'), left + (d.rows[0].slice(i, i + 3).filter(v => v === '').length >= 2 ? 0 : 1));
});
test('choices: logs only after "always above zero" and "none of these"; "not sure" holds until answered', () => {
  const W = { subjects: 'mice', subject: 'mouse', measure: 'liver weight' }, b = { differs: 'yes', amounts: 'one', kind: 'number', words: W };
  assert.equal(C.choose({ ...b, scale: 'log' }).id, 'logwelch'); assert.equal(C.choose({ ...b, scale: 'raw' }).id, 'welch');
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): "not sure" on zero or below no longer means the raw scale (before: welch, with an assumed line)
  const ns = C.choose({ ...b, scale: 'ns' }); assert.equal(ns.id, null); assert.equal(ns.assumed.length, 0); assert.ok(ns.open.includes('q_zero'));
  assert.equal(C.choose({ ...b, kind: 'score', scale: 'log' }).log, false, 'a score is never logged');
  assert.equal(C.choose({ ...b, when: 'startend', course: 'speed' }).id, 'ancova', 'two readings: the end allowing for the start');
  assert.match(C.choose({ ...b, kind: 'score', when: 'weekly', course: 'speed' }).unsupported, /numbers read off/);
  const x = C.choose({ ...b, cross: 'both', order: 'me' }); assert.match(x.cautions.join(' '), /Carry-over/); assert.match(x.cautions.join(' '), /not randomised/);
  assert.match(C.choose({ ...b, cross: 'both' }).assumed.join(' '), /taken as drawn at random/);
  assert.equal(C.choose({ ...b, cross: 'both', amounts: 'amounts' }).id, 'crossover3', 'three or more in turn: the model of job N with the individual, the period and the condition');
});
test('generator: without the new options the data are unchanged; logs stay above zero; repeats fail at about the stated rate', () => {
  const s = { kind: 'number', sides: ['a', 'b'], effects: [0, 1], sizes: [30, 30], typical: 10, sd: 2, seed: 3 };
  assert.equal(JSON.stringify(D.make({ ...s, period: 0, reps: null, slope: null, log: false }).rows), JSON.stringify(D.make(s).rows));
  assert.ok(D.make({ ...s, log: true, typical: 0.01, sd: 2 }).rows.every(r => r[2] > 0));
  const big = D.make({ ...s, sizes: [500, 500], reps: { n: 4, fail: 0.05, tech: 0.2 } }), all = big.rows.flatMap(r => r.slice(2));
  const share = all.filter(v => v === '').length / all.length; assert.ok(Math.abs(share - 0.05) < 0.01, `failed share ${share}`);
});
for (const p of POW) {
  test(`power, ${p.name}: Tally's simulation against an independent NumPy simulation`, () => {
    const R = REF.power[p.name], se = (a, b) => Math.sqrt(a * (1 - a) / p.runs + b * (1 - b) / R.runs);
    assert.equal(p.failed, 0);
    assert.ok(Math.abs(p.power - R.power) <= 3 * se(p.power, R.power), `power: Tally ${p.power}, NumPy ${R.power}`);
    assert.ok(Math.abs(p.null - R.null) <= 3 * se(p.null, R.null), `null: Tally ${p.null}, NumPy ${R.null}`);
    assert.ok(p.null <= 0.05 + 3 * Math.sqrt(0.05 * 0.95 / p.runs), `false alarms ${p.null}`);
  });
}
test('power plan: the figures for the defaults with no measured source', () => {
  const W = { subjects: 'mice', subject: 'mouse' };
  const go = (f, spec) => { const ch = C.choose({ differs: 'yes', amounts: 'one', words: W, ...f }), d = D.make(spec), a = A.run(d, spec.sides, ch); return PW.run(PW.plan({ spec, sides: spec.sides, choice: ch, analysisOk: a.ok, sims: 100 })); };
  const r1 = go({ kind: 'number', reps: { n: 3, min: 2 } }, { kind: 'number', reps: { n: 3, fail: 0.05, tech: 0.2 }, sides: ['a', 'b'], effects: [0, 1.5], sizes: [10, 10], typical: 20, sd: 2, seed: 1 });
  assert.ok(r1.techRange && r1.techRange.low.at === 0.05 && r1.techRange.high.at === 0.5);
  const r2 = go({ kind: 'number', when: 'weekly', course: 'speed' }, { kind: 'number', slope: { times: [0, 7, 14], unit: 'days' }, sides: ['a', 'b'], effects: [0, 0.1], sizes: [10, 10], typical: 20, sd: 2, seed: 1 });
  assert.ok(r2.slopeRange && r2.slopeRange.high.power >= r2.slopeRange.low.power - 0.15);
  const r3 = go({ kind: 'number', cross: 'both' }, { kind: 'number', cross: true, sides: ['a', 'b'], effects: [0, 1], sizes: [12], typical: 20, sd: 2, rho: 0.5, seed: 1 });
  assert.ok(r3.periodFig && r3.periodFig.at === 0.5);
});
test('blanks are missing everywhere, never 0 and never "no", and are counted (code review, round 2)', () => {
  const d1 = { columns: ['id', 'first', 'B', 'A'], rows: [['1', 'A', 3, 2], ['2', 'A', '', 2], ['3', 'A', 5, 3], ['4', 'B', 2, 3], ['5', 'B', 2, 5], ['6', 'B', 2, 6]] };
  for (const ch of [{ id: 'logxover', period: true, log: true }, { id: 'xover', period: true }]) { const r = A.run(d1, ['A', 'B'], ch); assert.equal(line(r, 'subjects left out'), 1); assert.equal(r.lines.filter(l => l[0].startsWith('subjects left out')).length, 1); }
  const d2 = { columns: ['id', 'first', 'B', 'A'], rows: [['1', 'A', 'yes', 'no'], ['2', 'A', '', 'no'], ['3', 'A', 'yes', 'yes'], ['4', 'B', 'no', 'yes'], ['5', 'B', 'yes', ''], ['6', 'B', 'no', 'yes'], ['7', 'A', 'no', 'yes']] };
  const r = A.run(d2, ['A', 'B'], { id: 'mainlandgart', period: true }); assert.equal(line(r, 'subjects left out'), 2); assert.equal(JSON.stringify(line(r, 'changed answers')), '[[0,2],[1,1]]');
  const d3 = { columns: ['id', 'side', 'value'], rows: [['1', 'a', 2], ['2', 'a', ''], ['3', 'a', 3], ['4', 'b', 4], ['5', 'b', 5]] };
  assert.equal(line(A.run(d3, ['a', 'b'], { id: 'logwelch', log: true }), 'subjects left out'), 1);
});
test('several results (job E) with job J: the scale and the repeats belong to the main result only; each result keeps its own columns', () => {
  const W = { subjects: 'wells', subject: 'well', measure: 'expression' };
  const f = { differs: 'yes', amounts: 'one', kind: 'number', scale: 'log', reps: { n: 3, min: 2 }, words: W, several: { rule: 'one', items: [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'also 1', kind: 'number', role: 'secondary' }] } };
  const ch = C.choose(f), it = ch.family.items;
  assert.equal(it[0].choice.log, true); assert.equal(JSON.stringify(it[0].choice.reps), '{"n":3,"min":2}');
  assert.equal(it[1].choice.log, false); assert.equal(it[1].choice.reps, null); assert.match(it[1].choice.assumed.join(' '), /can be zero or below zero: not asked/);
  const spec = { kind: 'number', sides: ['a', 'b'], effects: [0, 0.2], sizes: [8, 8], typical: 20, sd: 0.2, seed: 5, rOut: 0.5,
    outcomes: [{ col: 'result 1', role: 'main', kind: 'number', typical: 20, sd: 0.2, effects: [0, 0.2], log: true, reps: { n: 3, fail: 0.05, tech: 0.2 } }, { col: 'also 1', role: 'secondary', kind: 'number', typical: 10, sd: 2, effects: [0, 1], log: false, reps: null }] };
  const d = D.makeSeveral(spec);
  assert.ok(['result 1 r1', 'result 1 r2', 'result 1 r3', 'also 1'].every(c => d.columns.includes(c)), d.columns.join());
  assert.ok(!d.columns.includes('value r1'));
  const r = A.runSeveral(d, ['a', 'b'], ch.family);
  assert.ok(r.ok, r.message);
  assert.ok(r.lines.some(l => l[0].startsWith('result 1: repeat readings at one go: the geometric mean')));
  assert.ok(!r.lines.some(l => l[0].startsWith('also 1 (secondary): repeat readings')));
  const w = D.makeSeveral({ ...spec, slope: { times: [0, 7, 14], unit: 'days' }, outcomes: spec.outcomes.map(o => ({ ...o, slope: { times: [0, 7, 14], unit: 'days' } })) });
  assert.ok(w.columns.includes('result 1 day 7 r2') && w.columns.includes('also 1 day 14'), w.columns.join());
  assert.equal(JSON.stringify(D.view(w, 1).times.map(t => t.col)), '["day 0","day 7","day 14"]');
});
test('several results with one rate per subject are linked as stated (correlation about 0.5 at the last reading; science review, round 3)', () => {
  const sl = { times: [0, 1, 2, 3, 4], unit: 'weeks' }, o = c => ({ col: c, role: 'main', kind: 'number', typical: 10, sd: 1, effects: [0, 0], slope: sl, digits: 6 });
  const d = D.makeSeveral({ kind: 'number', sides: ['a', 'b'], effects: [0, 0], sizes: [4000, 4000], typical: 10, sd: 1, seed: 4, rOut: 0.5, slope: sl, digits: 6, outcomes: [o('result 1'), o('result 2')] });
  const x = d.rows.map(r => r[d.columns.indexOf('result 1 week 4')]), y = d.rows.map(r => r[d.columns.indexOf('result 2 week 4')]);
  const m = a => a.reduce((s, v) => s + v, 0) / a.length, mx = m(x), my = m(y); let sxy = 0, sxx = 0, syy = 0;
  x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; });
  assert.ok(Math.abs(sxy / Math.sqrt(sxx * syy) - 0.5) < 0.04, `correlation ${sxy / Math.sqrt(sxx * syy)}`);
});
test('follow-ups on the log scale are labelled and given as ratios (science review, round 3)', () => {
  const ch = C.choose({ differs: 'yes', kind: 'number', scale: 'log', amounts: 'amounts', words: {} });
  const d = D.make({ kind: 'number', log: true, sides: ['A', 'B', 'C'], effects: [0, 0.3, 0.3], sizes: [9, 11, 10], typical: 10, sd: 0.3, seed: 77 }), r = A.run(d, ['A', 'B', 'C'], ch);
  const fl = r.lines.filter(l => l[0].startsWith('follow-up'));
  assert.ok(fl.length === 4 && fl.every(l => /natural-log scale/.test(l[0])));
  const dl = fl.filter(l => /difference in means/.test(l[0])), rl = fl.filter(l => /as a ratio/.test(l[0]));
  dl.forEach((l, i) => close(rl[i][1], l[1].slice(0, 3).map(Math.exp), 'ratio'));
});
test('with job M: the planned SD is a factor on the log SD, and the direction is read from the crossover estimate', () => {
  const W = { subjects: 'mice', subject: 'mouse' };
  const ch = C.choose({ differs: 'yes', amounts: 'one', kind: 'number', scale: 'log', words: W });
  const spec = { kind: 'number', log: true, sides: ['a', 'b'], effects: [0, 0.2], sizes: [10, 10], typical: 20, sd: 0.2, seed: 9 };
  const pl = PW.plan({ spec, sides: spec.sides, choice: ch, analysisOk: true, sims: 50, sdPlan: { lead: 2.6, centre: 2 } });
  assert.ok(Math.abs(pl.spec.sd - 0.26) < 1e-12, `planned log SD ${pl.spec.sd}`);
  const cx = C.choose({ differs: 'yes', amounts: 'one', kind: 'number', cross: 'both', reps: { n: 2, min: 1 }, words: W });
  const xs = { kind: 'number', cross: true, reps: { n: 2, fail: 0, tech: 0.2 }, sides: ['a', 'b'], effects: [0, 3], sizes: [12], typical: 20, sd: 2, rho: 0.5, seed: 9 };
  const d = D.make(xs); assert.equal(PW.signOf(A.run(d, xs.sides, cx), d, xs.sides), 1);
});
test('with job M: the "fewer" figure at the spread itself is on the log scale too (science review, round 5)', () => {
  const ch = C.choose({ differs: 'yes', amounts: 'one', kind: 'number', scale: 'log', words: {} });
  const spec = { kind: 'number', log: true, sides: ['a', 'b'], effects: [0, Math.log(1.2)], sizes: [10, 10], typical: 20, sd: 0.2, seed: 1 };
  const pl = PW.plan({ spec, sides: spec.sides, choice: ch, analysisOk: true, sims: 50, sdPlan: { lead: 5, centre: 4 }, fewer: true });
  assert.ok(pl.fewer && Math.abs(pl.fewer.centre.sd - 0.2) < 1e-12, JSON.stringify(pl.fewer && pl.fewer.centre && pl.fewer.centre.sd));
});
test('with job F: a lost subject has every reading of what is lost blanked, repeats and readings over time included (code review, round 7)', () => {
  const { CD } = load();
  const xs = { kind: 'number', cross: true, sides: ['control', 'treated'], effects: [0, 1], sizes: [12], typical: 50, sd: 5, rho: 0.6, seed: 4, reps: { n: 3, fail: 0, tech: 0.2 }, conduct: { lost: [3, 0] } };
  const d = CD.prepare(D.make(xs), xs), st = d.columns.length - 1, lost = d.rows.filter(r => r[st] === 'lost');
  assert.equal(lost.length, 3); lost.forEach(r => assert.equal(r.slice(2, st).every(v => v === ''), true, JSON.stringify(r)));
  const ss = { kind: 'number', sides: ['a', 'b'], effects: [0, 0.1], sizes: [8, 8], typical: 20, sd: 2, seed: 4, reps: { n: 2, fail: 0, tech: 0.2 }, slope: { times: [0, 7, 14], unit: 'days' }, conduct: { lost: [1, 1] } };
  const e = CD.prepare(D.make(ss), ss), s2 = e.columns.length - 1;
  e.rows.filter(r => r[s2] === 'lost').forEach(r => { assert.equal(r[e.columns.indexOf('day 14 r1')], ''); assert.equal(r[e.columns.indexOf('day 14 r2')], ''); assert.notEqual(r[e.columns.indexOf('day 0 r1')], ''); });
  const vs = { kind: 'number', sides: ['a', 'b'], effects: [0, 1], sizes: [8, 8], typical: 20, sd: 2, seed: 4, reps: { n: 2, fail: 0, tech: 0.2 }, conduct: { lost: [1, 0] } };
  const v = CD.prepare(D.make(vs), vs), s3 = v.columns.length - 1;
  v.rows.filter(r => r[s3] === 'lost').forEach(r => assert.equal(r[v.columns.indexOf('value r1')] + r[v.columns.indexOf('value r2')], ''));
});
test('direction for Mainland-Gart from ad - bc; log tests get job F\'s look and tipping point (science review, round 6)', () => {
  const { CD } = load();
  assert.equal(PW.signOf({ lines: [['changed answers (rows ...)', [[10, 20], [0, 10]]]] }, { columns: [], rows: [] }, ['a', 'b']), 1);
  const ch = C.choose({ differs: 'yes', amounts: 'one', kind: 'number', scale: 'log', words: {} });
  const sp = { kind: 'number', log: true, sides: ['a', 'b'], effects: [0, 0.2], sizes: [12, 12], typical: 20, sd: 0.2, seed: 8, conduct: { lost: [1, 2] } };
  const r = CD.analyse({ d: CD.prepare(D.make(sp), sp), sides: sp.sides, ch, f2: 'second', rule: null, linked: true, smallest: Math.log(1.1), sd: 0.2, spec: sp });
  assert.ok(r.lines.some(l => /delta-adjusted/.test(l[0]) && /natural-log scale/.test(l[0])), JSON.stringify(r.lines.map(l => l[0])));
});
test('with jobs F and N: a lost subject in a crossover of three conditions has every condition blanked (code review, round 10)', () => {
  const { CD } = load();
  const sp = { kind: 'number', cross: true, sides: ['a', 'b', 'c'], effects: [0, 1, 1], sizes: [12], typical: 50, sd: 5, rho: 0.6, seed: 4, conduct: { lost: [2, 0, 0] } };
  const d = CD.prepare(D.make(sp), sp), st = d.columns.length - 1;
  d.rows.filter(r => r[st] === 'lost').forEach(r => ['a', 'b', 'c'].forEach(c => assert.equal(r[d.columns.indexOf(c)], '', JSON.stringify(r))));
});
test('with job N: repeats and the period in three conditions in turn and in a crossover with holders (code review, round 11)', () => {
  for (const [f, sp] of [[{ cross: 'both', amounts: 'amounts', reps: { n: 3, min: 2 } }, { sides: ['a', 'b', 'c'], effects: [0, 1, 1], sizes: [12] }], [{ cross: 'both', reps: { n: 2, min: 1 }, holders: { shared: true, perSide: 4, per: 2 } }, { sides: ['a', 'b'], effects: [0, 1], holders: [4, 4], per: 2 }]]) {
    const ch = C.choose({ differs: 'yes', kind: 'number', words: {}, amounts: 'one', ...f }), spec = { kind: 'number', cross: true, typical: 50, sd: 5, rho: 0.6, icc: 0.2, seed: 4, reps: { n: f.reps.n, fail: 0.1, tech: 0.2 }, ...sp };
    const d = D.make(spec); assert.ok(d.columns.includes('a r1') && d.columns.includes('b r' + f.reps.n));
    const r = A.run(d, spec.sides, ch); assert.ok(r.ok, r.message); assert.ok(r.lines.some(l => /^repeat readings at one go/.test(l[0])));
    const q = D.make({ ...spec, reps: null, period: 2 }), z = D.make({ ...spec, reps: null });
    assert.notEqual(JSON.stringify(q.rows), JSON.stringify(z.rows), 'the period moves the later readings');
  }
});
test('with job N: logs in three conditions in turn and in a crossover with holders are taken, with the ratio and the raw check (science review, round 9)', () => {
  const ch3 = C.choose({ differs: 'yes', kind: 'number', words: {}, amounts: 'amounts', cross: 'both', scale: 'log' });
  const s3 = { kind: 'number', cross: true, log: true, sides: ['a', 'b', 'c'], effects: [0, 0.2, 0.2], sizes: [12], typical: 20, sd: 0.2, rho: 0.6, seed: 4 };
  const r3 = A.run(D.make(s3), s3.sides, ch3); assert.ok(r3.ok, r3.message);
  const gm = Object.values(r3.lines.find(l => l[0] === 'geometric mean by condition')[1]), mb = Object.values(r3.lines.find(l => l[0] === 'mean by condition')[1]);
  assert.ok(mb.every(v => v < 5), 'means are of logs'); assert.ok(gm.every(v => v > 10)); assert.ok(r3.lines.some(l => /^check on the values as they are: p/.test(l[0])));
  const chh = C.choose({ differs: 'yes', kind: 'number', words: {}, amounts: 'one', cross: 'both', scale: 'log', holders: { shared: true, perSide: 4, per: 3 } });
  assert.equal(chh.id, 'logpairedt');
  const sh = { kind: 'number', cross: true, log: true, sides: ['a', 'b'], effects: [0, 0.2], holders: [4, 4], per: 3, icc: 0.2, typical: 20, sd: 0.2, rho: 0.6, seed: 4 };
  const rh = A.run(D.make(sh), sh.sides, chh); assert.ok(rh.ok, rh.message); assert.ok(rh.lines.some(l => /^ratio, b to a/.test(l[0])));
  assert.doesNotMatch(chh.cautions.join(' '), /as in Tally's crossover for individuals/);
});
