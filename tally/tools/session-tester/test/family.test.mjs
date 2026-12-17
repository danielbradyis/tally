// Follow-up comparisons with three or more sides and several main results (audit items 4 and 5, 11 November 2026),
// against SciPy 1.16.3 and statsmodels 0.15.0 (fixtures/family-refs.json, made by make_family_refs.py from
// fixtures/family-cases.json). Also: the choice of follow-up and family rule, the false-alarm rate of each family
// by simulation, and Dunnett's test (scipy.stats.dunnett) as a cross-check only. Run from tally/:
//   node --test tools/session-tester/test/family.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load, FAMILY } from './load.mjs';
import { build } from './make-family-fixtures.mjs';
import { rankExactP } from './rank-ref.mjs';
const { C, D, A, PW, S } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const stored = JSON.parse(readFileSync(resolve(fx, 'family-cases.json'), 'utf8')).cases, refs = JSON.parse(readFileSync(resolve(fx, 'family-refs.json'), 'utf8'));
const close = (got, want, what, rel = 1e-6) => { const g = [].concat(got), w = [].concat(want); assert.equal(g.length, w.length, what); g.forEach((x, i) => assert.ok(Math.abs(x - w[i]) <= Math.max(1e-9, rel * Math.abs(w[i])), `${what}: Tally ${x}, reference ${w[i]}`)); };
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };

test('the stored family datasets and results are made again exactly', () => {
  FAMILY.forEach((c, i) => assert.equal(JSON.stringify(build(c)), JSON.stringify(stored[i]), c.name));
});
for (const [i, c] of FAMILY.entries()) test(`${c.name}: Tally against SciPy and statsmodels`, () => {
  const s = stored[i], f = refs.cases[c.name], r = s.tally;
  assert.ok(r.ok, r.message);
  if (c.type === 'follow') {
    const comps = r.follow.comps;
    // engine wiring 2: Mann-Whitney follow-ups come from the engine (exact with ties, TA-G1-17), checked against
    // rank-ref.mjs on the stored dataset with Holm across them; SciPy's p differs in its method
    if (r.follow.how === 'mannwhitney') {
      const si = s.dataset.columns.indexOf('side'), vi = s.dataset.columns.indexOf('value'), ys = c.spec.sides.map(x => s.dataset.rows.filter(q => q[si] === x).map(q => q[vi]));
      const ps = comps.map(x => rankExactP(ys[x.j], ys[x.i]).p);
      close(comps.map(x => x.p), ps, 'p of each comparison (exact with ties)'); close(comps.map(x => x.adj), S.holm(ps), 'adjusted p (Holm)');
      return;
    }
    close(comps.map(x => x.p), f.p, 'p of each comparison');
    close(comps.map(x => x.adj), f.adj, 'adjusted p');
    if (f.diff) close(comps.map(x => x.diff), f.diff, 'differences');
    if (f.ci) { const lines = r.lines.filter(l => l[0].startsWith('follow-up')); close(lines.map(l => [l[1][1], l[1][2]]).flat(), f.ci.flat(), '95% intervals'); }
    assert.equal(r.follow.size, comps.length);
    return;
  }
  // engine wiring 2: a result tested by Mann-Whitney takes the engine's p (exact with ties, TA-G1-17), checked against
  // rank-ref.mjs on its column; Holm and the decision are then worked out again from the p values
  const si = s.dataset.columns.indexOf('side'), pOf = (e, k) => { const it = s.items.filter(x => (x.role === 'main') === (e.role === 'main'))[k];
    if (!it || !it.choice || it.choice.id !== 'mannwhitney' || it.choice.summary) return e.p;
    const vi = s.dataset.columns.indexOf(it.label), ys = c.spec.sides.map(x => s.dataset.rows.filter(q => q[si] === x).map(q => q[vi]).filter(v => v !== ''));
    return rankExactP(ys[1], ys[0]).p; };
  const mainP = f.each.filter(e => e.role === 'main').map(pOf), secP = f.each.filter(e => e.role !== 'main').map(pOf), mw = s.items.some(it => it.choice && it.choice.id === 'mannwhitney');
  close(r.family.ps.concat(r.family.secondary.map(x => x.p)), mainP.concat(secP), 'p of each result');
  close(r.family.adj, mw ? S.holm(mainP) : f.adj, 'Holm across the main results');
  close(r.family.decision, mw ? (s.rule === 'all' ? Math.max(...mainP) : Math.min(...S.holm(mainP))) : f.decision, 'p for the main question');
  close(r.family.secondary.map(x => x.adj), f.secondary_adj, 'Holm among the secondary results');
});

test('Dunnett (scipy.stats.dunnett), a cross-check only: with equal spreads it reaches the same decisions as Holm on Welch', () => {
  for (const name of ['f-welch-control', 'f-welch-control-equal', 'f-welch-control-4']) {
    const f = refs.cases[name];
    f.adj.forEach((a, i) => assert.equal(a < 0.05, f.dunnett_p[i] < 0.05, `${name}, comparison ${i + 1}: Holm ${a}, Dunnett ${f.dunnett_p[i]}`));
  }
});

test('the follow-up is chosen from what the trialist said, and the overall test stays', () => {
  const base = { differs: 'yes', kind: 'number', cross: 'one', when: 'end', words: W };
  const pick = x => C.choose({ ...base, ...x });
  assert.equal(pick({ amounts: 'amounts' }).follow, 'control'); assert.equal(pick({ amounts: 'amounts' }).row, 11);
  assert.equal(pick({ amounts: 'others' }).follow, 'pairs'); assert.equal(pick({ amounts: 'others' }).row, 8);
  assert.equal(pick({ amounts: 'one' }).follow, null);
  assert.equal(pick({ amounts: 'amounts', sexQ: 'yes' }).follow, null, 'two things varied: the two-way table, no follow-up');
  assert.equal(pick({ amounts: 'amounts', cross: 'both' }).follow, null, 'each has both: two sides only');
  assert.ok(pick({ amounts: 'amounts' }).assumed.some(a => /each against the side without it/.test(a)));
  const r = stored.find(s => s.name === 'f-welch-control').tally;
  assert.ok(r.lines.some(l => l[0] === 'p'), 'the overall test is still reported');
});

test('several results: the rule from the answers, and what is not built', () => {
  const base = { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W };
  const items = [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind: 'yesno', role: 'main' }, { label: 'also 1', kind: 'score', role: 'secondary' }];
  assert.equal(C.choose({ ...base, several: { rule: 'one', items } }).family.rule, 'holm');
  assert.equal(C.choose({ ...base, several: { rule: 'all', items } }).family.rule, 'all');
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): "not sure" now holds (before: Holm, "not sure; one is enough is used")
  const ns = C.choose({ ...base, several: { rule: 'ns', items } });
  assert.equal(ns.id, null); assert.equal(ns.assumed.length, 0); assert.ok(ns.open.includes('q_both'));
  const three = C.choose({ ...base, amounts: 'amounts', several: { rule: 'one', items } });
  // 19 November 2026 (statistics manager): several main results with three or more sides: each by its own follow-ups, Holm across
  assert.ok(three.id && three.family && three.family.items.length >= 2); assert.ok(three.assumed.some(a => /Several main results with three or more sides/.test(a)));
  const oneMain = C.choose({ ...base, amounts: 'amounts', several: { rule: 'one', items: [items[0], items[2]] } });
  assert.equal(oneMain.id, 'welchanova', 'one main result with three sides: built, the secondary shown as well');
  assert.equal(C.choose({ ...base, several: { rule: 'one', items: [items[0]] } }).family, undefined, 'one result: no family');
  // the secondary p values carry "not corrected"
  const r = stored.find(s => s.name === 's-holm-two').tally;
  assert.ok(r.lines.some(l => /^also 1 \(secondary\): p, not corrected$/.test(l[0])));
  assert.ok(!r.lines.some(l => /^also 1 \(secondary\): p$/.test(l[0])));
});

// The false-alarm rate of each family, by simulation through the tester's own generator and analysis: at or below
// 5% within 3 Monte Carlo SEs. Holm across results, intersection-union in its least favourable case, Holm on Welch
// each against the control, and Games-Howell.
test('false alarms of each family stay at or below 5% (simulation, 2,000 studies each)', () => {
  const n = 2000, lim = 0.05 + 3 * Math.sqrt(0.05 * 0.95 / n), W3 = ['A', 'B', 'C'];
  const follow = (amounts, sizes) => { const ch = C.choose({ differs: 'yes', kind: 'number', cross: 'one', when: 'end', words: W, amounts });
    return PW.share({ kind: 'number', sides: W3, effects: [0, 0, 0], sizes, typical: 10, sd: 2 }, W3, ch, 'second', n, 99); };
  for (const [amounts, sizes] of [['amounts', [8, 8, 8]], ['others', [8, 8, 8]], ['amounts', [12, 6, 6]]]) { const s = follow(amounts, sizes); assert.ok(s.power <= lim, `${amounts} ${sizes}: ${s.power}`); }
  const items = [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind: 'number', role: 'main' }, { label: 'result 3', kind: 'number', role: 'main' }];
  const base = { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W };
  const out = e => items.map((it, j) => ({ col: it.label, kind: 'number', typical: 10, sd: 2, effects: [0, e(j)] }));
  for (const rule of ['one', 'all']) {
    const ch = C.choose({ ...base, several: { rule, items } });
    const spec = { kind: 'number', sides: ['A', 'B'], effects: [0, 0], sizes: [10, 10], typical: 10, sd: 2, rOut: 0.5, outcomes: rule === 'one' ? out(() => 0) : out(j => (j ? 12 : 0)) };
    const s = PW.share(spec, ['A', 'B'], ch, 'second', n, 7);
    assert.ok(s.power <= lim, `${rule}: ${s.power}`);
    if (rule === 'all') assert.ok(s.power >= 0.05 - 3 * Math.sqrt(0.05 * 0.95 / n), 'the least favourable case of the intersection-union test sits at about 5%');
  }
});

test('power: the planned comparisons, the lower bound and the illustrative figures', () => {
  const W3 = ['A', 'B', 'C'], ch = C.choose({ differs: 'yes', kind: 'number', cross: 'one', when: 'end', words: W, amounts: 'amounts' });
  const spec = { kind: 'number', sides: W3, effects: [0, 2, 2], sizes: [8, 8, 8], typical: 10, sd: 2, seed: 5 };
  const w = PW.run(PW.plan({ spec, sides: W3, choice: ch, f2: 'second', analysisOk: true, sims: 300 }));
  assert.equal(w.main.power, Math.min(...w.follow.each.map(e => e.power)), 'P1 is the lowest of the planned comparisons');
  assert.ok(w.follow.any.power >= w.main.power && w.follow.all.power <= w.main.power);
  const items = [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind: 'number', role: 'main' }];
  const outcomes = items.map(it => ({ col: it.label, kind: 'number', typical: 10, sd: 2, effects: [0, 2] }));
  const sp2 = { kind: 'number', sides: ['A', 'B'], effects: [0, 2], sizes: [10, 10], typical: 10, sd: 2, seed: 6, rOut: 0.5, outcomes };
  for (const rule of ['one', 'all']) {
    const c2 = C.choose({ differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W, several: { rule, items } });
    const v = PW.run(PW.plan({ spec: sp2, sides: ['A', 'B'], choice: c2, f2: 'second', analysisOk: true, sims: 300 }));
    if (rule === 'one') { assert.equal(v.main.power, v.family.bound.power, 'P1: the typed result at 5%/m'); assert.ok(v.family.anyIllustr.power >= v.main.power - 0.05); }
    else { assert.equal(v.main.power, v.family.allIllustr.power, 'P1: all found, the lower correlation'); assert.ok(v.family.bound.power >= v.main.power, 'the typed result at 5% is an upper bound'); assert.ok(v.family.lfc.power <= 0.05 + 3 * Math.sqrt(0.05 * 0.95 / 300)); }
  }
});

// The new power figures against an independent NumPy simulation (make_family_power_refs.py, 20,000 runs): each
// comparison against the control after Holm, at least one found, the main result at 5%/m and all found.
test('power of the follow-ups and of several results against an independent NumPy simulation', () => {
  const ref = JSON.parse(readFileSync(resolve(fx, 'family-power-refs.json'), 'utf8')), N = 4000, base = PW.baseSeed(424242);
  const count = (spec, sides, ch) => { const k = {}; for (let i = 0; i < N; i++) { const o = PW.study(spec, sides, ch, 'second', PW.seedOf(base, i)); for (const [key, v] of Object.entries(o.keys)) if (v) k[key] = (k[key] || 0) + 1; } return Object.fromEntries(Object.entries(k).map(([a, b]) => [a, b / N])); };
  const near = (got, want, what) => { const se = Math.sqrt(got * (1 - got) / N + want * (1 - want) / ref.runs); assert.ok(Math.abs(got - want) <= 3 * se, `${what}: Tally ${got}, NumPy ${want}`); };
  const W3 = ['A', 'B', 'C'], c = ref.control, ch = C.choose({ differs: 'yes', kind: 'number', cross: 'one', when: 'end', words: W, amounts: 'amounts' });
  const k1 = count({ kind: 'number', sides: W3, effects: c.effects, sizes: [c.n, c.n, c.n], typical: 10, sd: c.sd, digits: 6 }, W3, ch);
  near(k1.c0 || 0, c.each[0], 'side B against the control'); near(k1.c1 || 0, c.each[1], 'side C against the control'); near(k1.any || 0, c.any, 'at least one');
  const s = ref.several, items = [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'result 2', kind: 'number', role: 'main' }];
  const c2 = C.choose({ differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W, several: { rule: 'all', items } });
  const outcomes = items.map(it => ({ col: it.label, kind: 'number', typical: 0, sd: 1, effects: [0, s.d], digits: 6 }));
  const k2 = count({ kind: 'number', sides: ['A', 'B'], effects: [0, s.d], sizes: [s.n, s.n], typical: 0, sd: 1, rOut: s.r, digits: 6, outcomes }, ['A', 'B'], c2);
  near(k2.bonf || 0, s.bonf, 'the main result at 5%/m'); near(k2.all || 0, s.all, 'all found');
});

// From the security review (11 November 2026): one main result with a secondary on three sides is decided by its
// follow-up family, never by the overall test. From the science review: a comparison with nothing to tell apart has p 1.
// Several results: in a crossover each result keeps its own readings, and the correlation reaches the analysed values.
test('review fixes: no gate by the overall test, and a comparison that cannot be computed', () => {
  const items = [{ label: 'result 1', kind: 'number', role: 'main' }, { label: 'also 1', kind: 'number', role: 'secondary' }];
  const ch = C.choose({ differs: 'yes', kind: 'number', cross: 'one', amounts: 'amounts', when: 'end', words: W, several: { rule: 'one', items } });
  for (let s = 1; s < 60; s++) {
    const ds = D.makeSeveral({ kind: 'number', sides: ['A', 'B', 'C'], effects: [0, 1, 1], sizes: [8, 8, 8], typical: 10, sd: 2, seed: s, rOut: 0.5, outcomes: items.map(it => ({ col: it.label, kind: 'number', typical: 10, sd: 2, effects: [0, 1, 1] })) });
    const a = A.runSeveral(ds, ['A', 'B', 'C'], ch.family, 'second');
    assert.equal(a.family.decision, a.follow.minAdj, `seed ${s}`);
    const k = PW.study({ kind: 'number', sides: ['A', 'B', 'C'], effects: [0, 1, 1], sizes: [8, 8, 8], typical: 10, sd: 2, rOut: 0.5, outcomes: items.map(it => ({ col: it.label, kind: 'number', typical: 10, sd: 2, effects: [0, 1, 1] })) }, ['A', 'B', 'C'], ch, 'second', s).keys;
    assert.ok('c0' in k && 'c1' in k, 'the follow-up keys are counted with the family');
  }
  const cy = C.choose({ differs: 'yes', kind: 'yesno', cross: 'one', amounts: 'amounts', when: 'end', words: W });
  const d = { columns: ['id', 'side', 'value'], rows: [] }; let i = 0;
  for (const [s, v] of [['A', 'no'], ['B', 'no'], ['C', 'yes'], ['C', 'no']]) for (let n = 0; n < 6; n++) d.rows.push(['S' + i++, s, v]);
  const r = A.run(d, ['A', 'B', 'C'], cy);
  // nothing to tell the two apart: p = 1, as SciPy gives, and it stays in the family (science review)
  assert.ok(r.ok, r.message); assert.equal(r.follow.comps[0].p, 1); assert.equal(r.follow.comps[1].adj, Math.min(1, 2 * r.follow.comps[1].p), 'Holm over both comparisons');
  assert.ok(r.lines.some(l => /no difference to test/.test(l[0])));
});

test('several results: each keeps its own readings in a crossover, and the stated correlation reaches what is analysed', () => {
  const S = load().S, o = () => [{ col: 'r1', kind: 'number', typical: 10, sd: 2, effects: [0, 0] }, { col: 'r2', kind: 'number', typical: 50, sd: 5, effects: [0, 0] }], cor = (a, b) => S.pearson(a, b).r;
  let d = D.makeSeveral({ kind: 'number', cross: true, sides: ['A', 'B'], effects: [0, 0], sizes: [3000], typical: 10, sd: 2, seed: 9, rOut: 0.8, rho: 0.5, outcomes: o() });
  const df = x => x.rows.map(r => r[x.columns.indexOf('B')] - r[x.columns.indexOf('A')]), v0 = D.view(d, 0), v1 = D.view(d, 1);
  assert.notDeepEqual(df(v0), df(v1)); assert.ok(Math.abs(cor(df(v0), df(v1)) - 0.8) < 0.04, 'differences within one');
  d = D.makeSeveral({ kind: 'number', sides: ['A', 'B'], effects: [0, 0], sizes: [3000, 3000], typical: 10, sd: 2, seed: 9, rOut: 0.8, rho: 0.5, start: true, outcomes: o() });
  const res = x => { const s = x.rows.map(r => r[x.columns.indexOf('start')]), e = x.rows.map(r => r[x.columns.indexOf('end')]), f = S.linreg(s, e); return e.map((y, i) => y - f.slope * s[i]); };
  assert.ok(Math.abs(cor(res(D.view(d, 0)), res(D.view(d, 1))) - 0.8) < 0.04, 'the end allowing for the start');
  d = D.makeSeveral({ kind: 'number', sides: ['A', 'B'], effects: [0, 0], holders: [1500, 1500], per: 3, icc: 0.2, typical: 10, sd: 2, seed: 9, rOut: 0.8, outcomes: o() });
  const hm = x => { const m = {}; x.rows.forEach(r => { const h = r[x.columns.indexOf('holder')]; (m[h] = m[h] || []).push(r[x.columns.indexOf('value')]); }); return Object.values(m).map(S.mean); };
  assert.ok(Math.abs(cor(hm(D.view(d, 0)), hm(D.view(d, 1))) - 0.8) < 0.04, 'holder means');
});

test('several results of different kinds, one with a start value: the shared draws stay in step (science re-check)', () => {
  const S = load().S, cor = (a, b) => S.pearson(a, b).r;
  const o = [{ col: 'r1', kind: 'number', typical: 10, sd: 2, effects: [0, 0], start: true }, { col: 'r2', kind: 'score', typical: 5, sd: 2, effects: [0, 0], lowest: -50, highest: 60, start: false },
    { col: 'r3', kind: 'count', typical: 200, sd: 20, effects: [0, 0], start: false }, { col: 'r4', kind: 'number', typical: 10, sd: 2, effects: [0, 0], start: false }];
  const d = D.makeSeveral({ kind: 'number', sides: ['A', 'B'], effects: [0, 0], sizes: [3000, 3000], typical: 10, sd: 2, seed: 9, rOut: 0.8, rho: 0.5, start: true, outcomes: o });
  const col = (j, c) => { const x = D.view(d, j); return x.rows.map(r => r[x.columns.indexOf(c)]); }, end = col(0, 'end');
  assert.ok(Math.abs(cor(end, col(1, 'value')) - 0.8) < 0.04, 'score'); assert.ok(Math.abs(cor(end, col(3, 'value')) - 0.8) < 0.04, 'number without a start');
  const c = cor(end, col(2, 'value')); assert.ok(c > 0.6 && c < 0.84, `count ${c}: lower, as its own noise is not bell-shaped (stated in file 2)`);
});
