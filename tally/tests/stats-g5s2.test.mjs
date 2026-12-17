// Job stats-g5-s2 (10 Dec 2026): the tests of pairs of rows 5.3 (Dunnett), 5.12 (Nemenyi after Friedman), 5.13 (Dunnett's T3, Tamhane's T2),
// 5.14 (Scheffe), 5.20 (Tukey, one-way ANOVA's own pairs) and 5.22 (REGWQ, SNK, Duncan, GT2), node part: the engine ids, the hand-over and the
// engine adapter's run of each, held against the referenced values (each file named where it is read), the right n for nested data (cages), the
// family's words, and every refusal in a sentence. The page part is tests/stats-g5s2-page.test.mjs.
// Run from tally/: node --test tests/stats-g5s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load, META, ALIASES } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
for (const f of ['independent', 'repeated', 'posthoc']) require('../source/web/families/' + f + '.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const LESSONS = require('../source/web/lessons.json');
const A = await load();

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
/* the references: R emmeans and mvtnorm (Dunnett, Tukey), DescTools and SciPy (Scheffe), PMCMRplus (T3, T2), agricolae and base R (5.22), R formula (Nemenyi) */
const RCHECK = json('../engine/lm/test/r-check.json').cases;
const STEP2 = json('../docs/research/2026-11-16 R reference values/refs-step2.json').cases;
const B1 = json('../engine/results/test/refs-batch1.json').cases;
const R522 = json('../docs/jobs/partly-finish/b/refs-5.22.json');
const RANKS2 = json('../engine/ranks/test/r_ranks2.json').cases;
const RM = json('../engine/results/test/refs-mixed.json');
const byId = (list, id) => { const c = list.find(x => x.id === id); assert.ok(c, 'reference ' + id); return c; };

const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
/* a long sheet: one row per unit, its group and its value; order is the sheet's order of the groups (the first is Dunnett's control) */
function longSheet(id, g, y, order) {
  return { id, order, cols: [{ name: 'Sample', cells: ids(y.length) }, { name: 'Group', cells: g.map(String) }, { name: 'Weight (g)', cells: y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'g' }], sheet: { layout: 'long', differs: 'given', together: false } };
}
const fromGroups = (id, groups, names) => longSheet(id, groups.flatMap((v, i) => v.map(() => names[i])), groups.flat(), names);
const build = (c, chosen = {}, options = {}) => H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id, factors: 'one', k: c.order.length }, chosen),
  options: Object.assign({ order: c.order }, options), engine: A });
/* each unit under every condition, one column per condition (wide, the same units) */
const wide = (id, rows, names) => H.build({ cols: names.map((n, j) => ({ name: n, cells: rows.map(r => String(r[j])) })), labels: { cols: names.map(() => ({ role: 'measure' })), sheet: { layout: 'wide', differs: 'given', paired: true } },
  chosen: { id, factors: 'one' }, options: {}, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return r; };
const F = Reg.of('dunnett');
const pairs = r => F.pairsOf(r.primary.test, r.primary.result, r.input.groups);
const pairOf = (ps, a, b) => { const q = ps.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)); assert.ok(q, a + ' and ' + b); return q; };
const IDS = ['dunnett', 'scheffe', 'dunnettt3', 'tamhanet2', 'regwq', 'snk', 'duncan', 'gt2', 'nemenyi'];

test('registry, engine and list: the nine tests are one family, each an engine id, on the list with three lines, in the chooser, explained, list only', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'posthoc', id);
    assert.ok(id in META && !(id in ALIASES), id + ' is an engine id of its own');
    assert.equal(typeof A[id], 'function', id);
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const t of L.WORDS[id]) assert.doesNotMatch(t, /\bblocks?\b|\u2014/i, id + ': no "block" in a list line (L34), no em dash');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.ok(LESSONS.tests[id] && LESSONS.tests[id].methods, id + ' in lessons.json');
  }
  assert.equal(Reg.of('dunnett').listOnly, true, 'never set against Tally\'s choice');
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'pairs of three or more groups')[1], ['dunnett', 'scheffe', 'dunnettt3', 'tamhanet2', 'gt2', 'regwq', 'snk', 'duncan']);
  assert.ok(L.GROUPS.find(g => g[0] === 'the same ones on several occasions')[1].includes('nemenyi'));
  /* Duncan and SNK say plainly that they do not keep the error rate */
  assert.match(L.WORDS.duncan[1], /does not keep/); assert.match(L.WORDS.snk[1], /More than three groups/);
  /* named_posthoc keeps its own door; regwq is now an id with its method fixed */
  assert.equal(META.regwq.options.method, 'regwq'); assert.equal(META.named_posthoc.part, 'namedposthoc');
});

test('5.3 Dunnett: each group against the first (the control) as R emmeans with mvtnorm (r-check.json), equal and unequal sizes; the interval is the exact one', async () => {
  for (const [rid, order] of [['dunnett.balanced4', ['a', 'b', 'c', 'd']], ['dunnett.unbalanced5.ctrl.c', ['c', 'a', 'b', 'd', 'e']]]) {
    const c = byId(RCHECK, rid), r = await run(build(longSheet('dunnett', c.data.g, c.data.y, order))), pr = r.primary.result, e = c.expect;
    assert.equal(r.primary.test, 'dunnett'); assert.equal(pr.control, c.ref); assert.equal(pr.exact, true, 'the shared control gives the exact quadrature');
    assert.equal(pr.comparisons.length, e.contrast.length);
    e.contrast.forEach((name, i) => {
      const [a, b] = name.split(' - '), q = pr.comparisons[i];
      assert.deepEqual(q.of, [a, b], rid + ' ' + name);
      near(q.difference, e.estimate[i], 1e-9, rid + ' estimate'); near(q.se, e.se[i], 1e-9, rid + ' se'); near(q.statistic, e.t[i], 1e-9, rid + ' t');
      assert.ok(Math.abs(q.pAdjusted - e.pAdjusted[i]) <= 1e-6, `${rid} ${name} P ${q.pAdjusted} against ${e.pAdjusted[i]}`);
      near((q.ci[1] - q.ci[0]) / (2 * q.se), e.critical, 1e-5, rid + ' critical value');
    });
    assert.ok(F.plannedAs({ id: 'dunnett', alpha: 0.05 }, pr), 'the record is the plan\'s');
  }
});

test('5.14 Scheffe: every pair, the pair of groups 1 and 2 as DescTools ScheffeTest (C5.14.scheffe.1), later minus earlier', async () => {
  const c = byId(STEP2, 'C5.14.scheffe.1'), names = ['G1', 'G2', 'G3', 'G4'], e = c.expect;
  const r = await run(build(fromGroups('scheffe', c.args.groups, names))), pr = r.primary.result;
  assert.equal(pr.analysis, 'scheffe'); assert.equal(pr.comparisons.length, 6); assert.equal(pr.scheffeRank, 3);
  near(pr.mse, e.mse, 1e-9, 'MSE');
  const q = pr.comparisons.find(x => x.of[0] === 'G2' && x.of[1] === 'G1');
  near(q.difference, -e['c3.estimate'], 1e-9, 'G2 minus G1'); near(q.se, e['c3.se'], 1e-9, 'se'); near(q.pAdjusted, e['c3.p'], 1e-8, 'P');
  near(q.ci[0], -e['c3.upper'], 1e-8, 'lower'); near(q.ci[1], -e['c3.lower'], 1e-8, 'upper');
  near((q.ci[1] - q.ci[0]) / (2 * q.se), e.criticalS, 1e-9, 'Scheffe S');
});

test('5.13 Dunnett\'s T3 and Tamhane\'s T2: each pair with Welch\'s SE and df as PMCMRplus (B1.welchposthoc.2)', async () => {
  const c = byId(B1, 'B1.welchposthoc.2'), names = ['G1', 'G2', 'G3', 'G4'], e = c.expect;
  for (const [id, pk, lo, hi] of [['dunnettt3', 'pT3', 'ciT3lo', 'ciT3hi'], ['tamhanet2', 'pT2', 'ciT2lo', 'ciT2hi']]) {
    const r = await run(build(fromGroups(id, c.args.groups, names))), q = pairOf(pairs(r), 'G2', 'G1');
    assert.equal(q.a, 'G2', 'later minus earlier');
    near(q.estimate, e['diff.1v2'], 1e-9, id + ' difference'); near(q.p, e[pk + '.1v2'], 1e-8, id + ' P');
    near(q.ci[0], e[lo + '.1v2'], 1e-7, id + ' lower'); near(q.ci[1], e[hi + '.1v2'], 1e-7, id + ' upper');
    const q3 = pairOf(pairs(r), 'G3', 'G1'); near(q3.p, e[pk + '.1v3'], 1e-8, id + ' P 1v3');
    assert.ok(F.plannedAs({ id, alpha: 0.05 }, r.primary.result));
  }
  /* a group of one value: refused in a sentence that says why, never dropped */
  const b1 = build(fromGroups('dunnettt3', [[1, 2, 3], [4, 5, 6], [7]], ['A', 'B', 'C']));
  if (b1.ok) assert.equal((await E.run(A, b1)).primary.result.reason, 'fewer_than_2_per_group');
  else assert.equal(b1.reason, 'fewer_than_2_units_per_group', 'the hand-over stops it first');
  assert.match(E.reasonSentence('fewer_than_2_per_group', tr), /^No test was run: a group has fewer than 2 values/);
});

test('5.22 REGWQ, SNK, Duncan and GT2: each pair as agricolae and base R (refs-5.22.json, five balanced groups); each value stated as its own unit', async () => {
  const d = R522.datasets.balanced5, names = Object.keys(d.data), groups = names.map(n => d.data[n]);
  for (const id of ['regwq', 'snk', 'duncan', 'gt2']) {
    const r = await run(build(fromGroups(id, groups, names))), pr = r.primary.result, ps = pairs(r);
    assert.equal(pr.method, id); near(pr.mse, d.mse, 1e-12, id + ' MSE');
    assert.ok(!(pr.warnings || []).includes('assumes_each_value_is_a_separate_unit'), id + ': the unit is stated, so no false caution');
    assert.equal(ps.length, 10);
    for (const p of d.pairs) {
      const q = pairOf(ps, p.low, p.high);
      near(q.estimate, p.difference, 1e-12, `${id} ${p.low}-${p.high} difference`);
      if (id !== 'gt2') assert.ok(Math.abs(q.p - p['p_adjusted_' + id]) <= 1e-6, `${id} ${p.low}-${p.high} P ${q.p} against ${p['p_adjusted_' + id]}`);
      if (id === 'gt2') { assert.ok(Math.abs(q.p - p.gt2_p) <= 1e-6, `gt2 ${p.low}-${p.high} P`); assert.ok(q.ci, 'GT2 gives an interval'); }
      if (id !== 'gt2') assert.equal(q.ci, null, id + ': a step-down test gives no interval');
    }
    if (id !== 'gt2') pr.spans.forEach((s, i) => near(s.critical, d.base_r[id + '_q_precise'][i], 1e-7, `${id} critical span ${s.span}`));
    assert.ok(F.plannedAs({ id, alpha: 0.05 }, pr));
  }
  /* REGWQ's decisions as agricolae's */
  const r = await run(build(fromGroups('regwq', groups, names))), ps = pairs(r), ag = d.agricolae;
  /* the decision is agricolae's critical range for the span (regw_critical_range), stepped down: a pair differs only when every
     span holding it differs. agricolae's per-pair "p" column is not the decision (b - e: range 2.0 > 1.869, yet that column says 0.0617) */
  const mean = v => v.reduce((s, x) => s + x, 0) / v.length, ord = names.slice().sort((x, y) => mean(d.data[x]) - mean(d.data[y]));
  const sig = (i, j) => mean(d.data[ord[j]]) - mean(d.data[ord[i]]) > ag.regw_critical_range[j - i - 1];
  const differs = (i, j) => { for (let a = 0; a <= i; a++) for (let b = j; b < ord.length; b++) if (!sig(a, b)) return false; return true; };
  for (let i = 0; i < ord.length; i++) for (let j = i + 1; j < ord.length; j++) assert.equal(pairOf(ps, ord[i], ord[j]).differs, differs(i, j), 'REGWQ ' + ord[i] + ' - ' + ord[j]);
});

test('5.22 the plain lines: Duncan and SNK do not keep the error rate, unequal sizes use the harmonic mean (named), no code reaches a line', async () => {
  const d = R522.datasets.balanced5, names = Object.keys(d.data), groups = names.map(n => d.data[n]);
  const lines = async (id, gs, ns) => { const r = await run(build(fromGroups(id, gs, ns))); const x = { pr: r.primary.result, T: id, g: r.input.groups, alpha: 0.05, s: { one: 'mouse', many: 'mice' } }; return F.checkLines(x, tr); };
  assert.deepEqual(await lines('duncan', groups, names), ["Duncan's test does not keep the chance of any false difference among the pairs at 0.05; with 5 groups that chance is higher."]);
  assert.deepEqual(await lines('snk', groups, names), ['The Student-Newman-Keuls test keeps the chance of any false difference at 0.05 only for up to 3 groups; with 5 groups it is higher.']);
  assert.deepEqual(await lines('regwq', groups, names), []);
  const u = R522.datasets.unbalanced4, un = Object.keys(u.data), uls = await lines('regwq', un.map(n => u.data[n]), un);
  assert.equal(uls.length, 1); assert.match(uls[0], new RegExp('harmonic mean of the group sizes, ' + u.harmonic_n.toFixed(2).replace('.', '\\.')));
  for (const t of uls) assert.doesNotMatch(t, /_|undefined|NaN/);
});

test('5.12 Nemenyi after Friedman: each pair of conditions as the R formula (r_ranks2.json, 12 x 4 and tied 9 x 3); ties said', async () => {
  for (const [rid, names] of [['posthoc.12x4.nemenyi', ['W1', 'W2', 'W3', 'W4']], ['posthoc.ties.9x3.nemenyi', ['W1', 'W2', 'W3']]]) {
    const c = byId(RANKS2, rid), b = wide('nemenyi', c.args.data, names);
    assert.equal(b.unit.n, c.args.data.length, 'n = the units measured under every condition');
    const r = await run(b), pr = r.primary.result;
    assert.equal(pr.units, c.args.data.length);
    pr.comparisons.forEach((q, i) => near(q.pAdjusted, c.expect.p[i], 1e-8, `${rid} pair ${i}`));
    assert.equal(pr.warnings.includes('ties_within_units_no_correction'), c.args.data.some(row => new Set(row).size < row.length), rid + ': ties said only when there are some');
    assert.ok(F.plannedAs({ id: 'nemenyi', alpha: 0.05 }, pr));
  }
  /* two conditions: refused by the family, in a sentence */
  const two = wide('nemenyi', [[1, 2], [2, 3], [3, 5]], ['A', 'B']);
  const no = two.ok ? await E.run(A, two) : two;
  assert.equal(no.ok, false); assert.ok(['fewer_than_3_conditions', 'labels_and_choice_disagree'].includes(no.reason), no.reason);
  assert.match(E.reasonSentence('fewer_than_3_conditions', tr), /at least 3 conditions/);
});

test('5.20 Tukey: one-way ANOVA\'s own pairs are Tukey-Kramer, as R emmeans (r-check.json tukey.unbalanced5): reachable from the one-way ANOVA screen', async () => {
  const c = byId(RCHECK, 'tukey.unbalanced5'), order = [...new Set(c.data.g)], r = await run(build(longSheet('anova', c.data.g, c.data.y, order))), pr = r.primary.result, e = c.expect;
  assert.equal(r.primary.test, 'anova');
  assert.equal(pr.effect.pairs[0].simultaneous, 'tukey_kramer');
  e.contrast.forEach((name, i) => {
    const [a, b] = name.split(' - '), nm = v => (typeof v === 'number' ? r.input.groups[v].name : v);   /* the engine names a pair by the groups' places */
    const q = pr.effect.pairs.find(x => (nm(x.of[0]) === b && nm(x.of[1]) === a) || (nm(x.of[0]) === a && nm(x.of[1]) === b));
    assert.ok(q, name);
    assert.ok(Math.abs(q.pAdjusted - e.pAdjusted[i]) <= 1e-7 * Math.max(1, e.pAdjusted[i]) + 1e-9, `${name} P ${q.pAdjusted} against ${e.pAdjusted[i]}`);
  });
});

test('nested data: mice in shared cages give one value per cage (n = cages), so Dunnett and Scheffe count cages, never mice', async () => {
  const d = RM.E.data, order = [...new Set(d.g)];
  const sheet = { id: 'dunnett', order, cols: [{ name: 'Mouse', cells: ids(d.y.length, 'M') }, { name: 'Group', cells: d.g.slice() }, { name: 'Cage', cells: d.h.map(String) }, { name: 'Weight (g)', cells: d.y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit: 'g' }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
  const cageOf = i => d.g[i] + '|' + d.h[i], cages = new Set(d.h.map((h, i) => cageOf(i))).size;   /* a cage is its group and its label */
  for (const id of ['dunnett', 'scheffe']) {
    const b = build(Object.assign({}, sheet, { id }));
    assert.equal(b.ok, true, b.reason); assert.equal(b.unit.level, 'holder'); assert.equal(b.unit.n, cages); assert.equal(b.unit.rows, d.y.length);
    const r = await run(b), n = r.input.groups.reduce((s, g) => s + g.values.length, 0);
    assert.equal(n, cages, id + ': one value per cage');
    /* each value is its cage's mean */
    const means = new Map(); d.h.forEach((h, i) => { const k = cageOf(i); if (!means.has(k)) means.set(k, []); means.get(k).push(d.y[i]); });
    const want = [...means.values()].map(v => v.reduce((a, x) => a + x, 0) / v.length).sort((a, b) => a - b), got = r.input.groups.flatMap(g => g.values).sort((a, b) => a - b);
    got.forEach((v, i) => near(v, want[i], 1e-12, id + ' cage mean ' + i));
    assert.equal(r.primary.result.groups.reduce((s, g) => s + g.n, 0), cages, id + ': the engine counts the cages');
  }
});

test('refusals are sentences: two groups, no spread within the groups; the list says what each test needs', async () => {
  const two = build(fromGroups('scheffe', [[1, 2, 3], [4, 5, 6]], ['A', 'B']));
  const r2 = two.ok ? await E.run(A, two) : two;
  assert.equal(r2.ok, false);
  const flat = await E.run(A, build(fromGroups('dunnett', [[2, 2, 2], [3, 3, 3], [4, 4, 4]], ['A', 'B', 'C'])));
  assert.equal(flat.primary.result.reason, 'no_spread_within_groups');
  assert.match(E.reasonSentence('no_spread_within_groups', tr), /^No test was run: every value in each group is the same/);
  const T = id => Reg.test(id), f = { many: 'mice', one: 'mouse', k: 2, measures: 1 };
  for (const id of IDS.filter(x => x !== 'nemenyi')) assert.equal(L.reason(id, T(id), f, tr), 'Needs 3 or more groups, you have 2.', id);
  assert.equal(L.reason('nemenyi', T('nemenyi'), Object.assign({ wide: true }, f), tr), 'Needs 3 or more conditions, you have 2.');
});

test('the plan says each method\'s own adjustment, never Holm; the words name the control and the pairs that differ', async () => {
  for (const id of IDS) {
    const pc = F.planCount(id, { alpha: 0.05 }, tr);
    assert.doesNotMatch(pc.level + pc.comparisons, /Holm/, id); assert.match(pc.level, /^Significance level 0\.05, /, id);
    assert.deepEqual(F.planCompares(), { control: '', pairs: 1 });
  }
  const c = byId(RCHECK, 'dunnett.balanced4'), r = await run(build(longSheet('dunnett', c.data.g, c.data.y, ['a', 'b', 'c', 'd'])));
  const x = { pr: r.primary.result, T: 'dunnett', g: r.input.groups, D: { measure: 'Weight (g)' }, pairs: pairs(r), alpha: 0.05 };
  const w = F.wordsOf(x, tr);
  assert.match(w, /the control/); assert.match(w, /\ba\b/); assert.doesNotMatch(w, /_|undefined|NaN/);
});

/* phase 2, step 3: Dunnett's control is chosen on the "You chose" page, before any result and never from the data (dunnettControl, kept in the
   project's picks); the first group of the sheet until then, said as such. The plan, the hand-over, the engine and the record all take it */
test('5.3 Dunnett\'s control: chosen before the result (dunnettControl), the first group until then; plan, hand-over, engine and record name it, as R', async () => {
  const g = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(F.planCompares({ id: 'dunnett' }, g, 5, true), { control: 'a', pairs: 4 }, 'no choice: the first group, named');
  assert.deepEqual(F.planCompares({ id: 'dunnett', dunnettControl: 'c' }, g, 5, true), { control: 'c', pairs: 4 });
  assert.deepEqual(F.planCompares({ id: 'dunnett', dunnettControl: 'zz' }, g, 5, true), { control: 'zz', pairs: 4 }, 'a stale choice is kept, so the hand-over refuses it and the page asks again; never a silent first group');
  assert.deepEqual(F.planCompares({ id: 'scheffe', dunnettControl: 'c' }, g, 5, true), { control: '', pairs: 1 }, 'only Dunnett takes a control');
  assert.equal(F.ownControl, true, 'plan.js words the plan by the family\'s own adjustment, never Holm, with a control');
  const pc = F.planCount('dunnett', { alpha: 0.05, control: 'c' }, tr);
  assert.equal(pc.level, "Significance level 0.05, each group against c, the control, adjusted by Dunnett's method");
  assert.equal(F.planWords('dunnett', { control: 'c' }, tr), "Dunnett's test of each group against c, the control, two-sided");
  assert.ok(F.asks('control_not_a_group'), 'a control that is not a group: the page asks again, the row stays open');
  /* the hand-over takes the chosen control as its place in the sheet's order; the numbers are R's with control c (r-check.json) */
  const c = byId(RCHECK, 'dunnett.unbalanced5.ctrl.c'), e = c.expect;
  const b = build(longSheet('dunnett', c.data.g, c.data.y, g), {}, { control: 'c' }), r = await run(b), pr = r.primary.result;
  assert.equal(pr.control, 'c');
  e.contrast.forEach((name, i) => { const q = pr.comparisons[i]; assert.deepEqual(q.of, name.split(' - '), name); assert.ok(Math.abs(q.pAdjusted - e.pAdjusted[i]) <= 1e-6, name + ' P'); });
  assert.ok(F.plannedAs({ id: 'dunnett', alpha: 0.05, control: 'c' }, pr), 'the record is the plan\'s, control c');
  assert.equal(F.plannedAs({ id: 'dunnett', alpha: 0.05, control: 'a' }, pr), false, 'another control is not the plan\'s');
  const x = { pr, T: 'dunnett', g: r.input.groups, D: { measure: 'Weight (g)' }, pairs: pairs(r), alpha: 0.05 };
  assert.match(F.wordsOf(x, tr), /\bc, the control\b/);
  /* the other tests of pairs take no control: the hand-over refuses one */
  assert.equal(build(longSheet('scheffe', c.data.g, c.data.y, g), {}, { control: 'c' }).reason, 'control_not_a_group');
  assert.equal(build(longSheet('dunnettt3', c.data.g, c.data.y, g), {}, { control: 'c' }).reason, 'control_not_a_group', 'T3 compares every pair: the engine has no control');
});

test('5.3 the control box: one select of the sheet\'s groups, the first chosen until the user picks; a stale choice is marked invalid with an alert', () => {
  const kids = (n) => (n && n.kids) || [];
  const el = (tag, a = {}, ...k) => ({ tag, a, kids: k.flat(Infinity).filter(x => x !== null && x !== undefined) });
  const all = (n, f) => (n && typeof n === 'object' ? (f(n) ? [n] : []).concat(kids(n).flatMap(x => all(x, f))) : []);
  const d = { order: ['a', 'b', 'c'], rows: [] };
  const kit = pick => ({ tr, el, root: { TallyProjects: { project: () => ({ plan: { answers: {} }, picks: pick ? { dunnett: pick } : {} }) }, TallyResult: { picksOf: (p, id) => (p.picks[id] || {}) } } });
  const sc = F.screen(d, { id: 'dunnett' }, kit(null));
  assert.equal(sc.checks, undefined, 'the shared checks of the page stay as they are');
  const m = sc.more(() => {}, () => {}), sel = all(m, n => n.tag === 'select')[0];
  assert.equal(sel.a['data-field'], 'dunnettControl');
  assert.deepEqual(all(sel, n => n.tag === 'option').map(o => [o.a.value, !!o.a.selected]), [['a', true], ['b', false], ['c', false]]);
  assert.ok(!sel.a['aria-invalid'] && !sel.a['aria-describedby'], 'nothing wrong, nothing marked'); assert.equal(all(m, n => n.a && n.a.role === 'alert').length, 0);
  assert.notEqual(sc.ready, false);
  const sc2 = F.screen(d, { id: 'dunnett' }, kit({ dunnettControl: 'zz' })), m2 = sc2.more(() => {}, () => {}), sel2 = all(m2, n => n.tag === 'select')[0], al = all(m2, n => n.a && n.a.role === 'alert');
  assert.equal(sel2.a['aria-invalid'], 'true'); assert.equal(al.length, 1); assert.equal(sel2.a['aria-describedby'], al[0].a.id);
  assert.match(al[0].a.text, /zz/); assert.equal(sc2.ready, false, 'Run test waits for a group');
  assert.equal(F.screen(d, { id: 'scheffe' }, kit(null)), null, 'only Dunnett\'s page has the box');
});

test('project.js cleanPicks keeps dunnettControl as a name of at most 200 characters, and nothing else', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('  const PICK_BAD'), src.indexOf('  function cleanFigures'));
  const cleanPicks = new Function('isRec', part + '\nreturn cleanPicks;')(v => v !== null && typeof v === 'object' && !Array.isArray(v));
  assert.deepEqual(cleanPicks({ dunnett: { dunnettControl: 'Control', evil: 1 }, anova: { dunnettControl: 'x'.repeat(201) }, scheffe: { dunnettControl: 3 } }), { dunnett: { dunnettControl: 'Control' } });
});

/* fix round 1, item 1: Nemenyi's own refusal (fewer than 2 units) has a code and words of its own; the crossover's too_few_units keeps
   "fewer than 3"; REASON_WORDS holds each code once (a repeated key silently replaces the first) */
test('Nemenyi with one unit: refused as fewer_than_2_units_measured, in its own words on the Result page; no code twice in the reason words', async () => {
  const no = A.nemenyi([{ name: 'A', values: [1] }, { name: 'B', values: [2] }, { name: 'C', values: [3] }]);
  assert.equal(no.ok, false); assert.equal(no.reason, 'fewer_than_2_units_measured');   /* its own code: fewer_than_2_units is ANCOVA's and the paired tests' too */
  const s = { many: 'mice', one: 'mouse' };
  assert.equal(E.reasonSentence('fewer_than_2_units_measured', tr, s), 'No test was run: this test needs at least 2 mice measured under every condition.');
  assert.equal(E.reasonSentence('too_few_units', tr, s), 'No test was run: fewer than 3 mice have a value under both conditions.');
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8'), a = src.indexOf('const REASON_WORDS'), body = src.slice(a, src.indexOf('});', a));
  const keys = [...body.matchAll(/^\s+'?([\w-]+)'?:/gm)].map(m => m[1]);
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], 'each reason code once');
});

/* fix round 1, item 2: every "Working…" line a page shows while it waits is a status, so a screen reader hears it (WCAG 4.1.3) */
test('every "Working…" line is role=status: the Analyse page, the Report page and the sealed plan\'s graph', () => {
  for (const f of ['wizard.js', 'report-page.js', 'plan-seal.js']) {
    const src = readFileSync(new URL('../source/web/' + f, import.meta.url), 'utf8');
    const lines = src.split('\n').flatMap(l => [...l.matchAll(/el\('p', \{[^}]*Working[^}]*\}/g)].map(m => m[0]));
    assert.ok(lines.length >= 1, f);
    for (const l of lines) assert.match(l, /role: 'status'/, f + ': ' + l);
  }
});
