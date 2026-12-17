// Job stats-g5-s3 (10 Dec 2026): rows 5.9 (multiple t tests with a volcano plot), 5.11 (co-primary endpoints), 5.15 (Williams, Shirley-Williams),
// 5.16 (compact letter display), 5.17 (graphical procedure, gatekeeping), 5.19 (analysis of means) and 5.21 (Hsu MCB), node part: the hand-over
// (handover.js g5s3Groups, g5s3PRun, g5s3TRun) and the engine adapter's run of each screen id, held against the stored references (each file named
// where it is read), what is set before the data (the sealed plan's, checked against its fingerprint, else the page's, never the data's), nested data
// giving one value per holder, the list's words and every refusal in a sentence. The page part is tests/stats-g5s3-page.test.mjs.
// Run from tally/: node --test tests/stats-g5s3.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load, META, ALIASES } from '../engine/results/index.mjs';
import { fingerprint } from '../seal/seal.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
for (const f of ['independent', 'meanscompare', 'multit', 'pfamily']) require('../source/web/families/' + f + '.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const LESSONS = require('../source/web/lessons.json');
const A = await load();
globalThis.TallySeal = { fingerprint };   /* as the page has it: a sealed plan is checked against its fingerprint */

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
/* the references: SciPy, statsmodels and NumPy (batches 3, 8, 14 and 19 of the engine), R emmeans (Tukey-Kramer), the engine's mixed-model data (cages) */
const SB3 = json('../engine/results/test/refs-sb3.json'), SB8 = json('../engine/results/test/refs-sb8.json'), SB14 = json('../engine/results/test/refs-sb14.json');
const SB19 = json('../engine/results/test/refs-sb19.json'), D19 = json('../docs/jobs/stats-batch-19-2026-12-09/data-sb19.json');
const RCHECK = json('../engine/lm/test/r-check.json').cases, RM = json('../engine/results/test/refs-mixed.json');
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const ids = (n, p = 'S') => Array.from({ length: n }, (_, i) => p + String(i + 1).padStart(3, '0'));
const IDS = ['williams_trend', 'shirley_williams', 'anom', 'anom_proportions', 'hsu_mcb', 'compact_letters', 'multiple_t_tests', 'co_primary', 'graphical_procedure', 'gatekeeping'];
const FAMILY = { williams_trend: 'meanscompare', shirley_williams: 'meanscompare', anom: 'meanscompare', anom_proportions: 'meanscompare', hsu_mcb: 'meanscompare', compact_letters: 'meanscompare',
  multiple_t_tests: 'multit', co_primary: 'pfamily', graphical_procedure: 'pfamily', gatekeeping: 'pfamily' };

/* a long sheet: one row per unit, its group and its value, the groups in the sheet's order (the first is the control of a trend test) */
function longSheet(id, g, y, order) {
  return { id, order, cols: [{ name: 'Sample', cells: ids(y.length) }, { name: 'Group', cells: g.map(String) }, { name: 'Weight (g)', cells: y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'g' }], sheet: { layout: 'long', differs: 'given', together: false } };
}
const fromGroups = (id, groups, names) => longSheet(id, groups.flatMap((v, i) => v.map(() => names[i])), groups.flat(), names);
const build = (c, chosen = {}, options = {}) => H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id, factors: 'one', k: c.order.length }, chosen),
  options: Object.assign({ order: c.order }, options), engine: A });
/* a sheet of P values: a name column (the id), the family of each (gatekeeping) and the P values (the measurement) */
function pSheet(ps, families) {
  const cols = [{ name: 'Hypothesis', cells: ps.map((_, i) => 'H' + (i + 1)) }], roles = [{ role: 'id' }];
  if (families) { cols.push({ name: 'Family', cells: families.slice() }); roles.push({ role: 'given' }); }
  cols.push({ name: 'P value', cells: ps.map(String) }); roles.push({ role: 'measure' });
  return { cols, roles, sheet: { layout: 'long' } };
}
const pBuild = (id, sh, options = {}) => H.build({ cols: sh.cols, labels: { cols: sh.roles, sheet: sh.sheet }, chosen: { id, factors: 'one', k: 0 }, options, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return r; };
const said = b => { const w = E.stopWords(b, tr, { one: 'mouse', many: 'mice' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); return w; };
/* a sealed plan as plan-seal.js makes one, its choice holding what is set before the data; dataEntered: sealed after the data */
const sealOf = async (choice, dataEntered = 0) => { const record = { answers: { flow: { choice: Object.assign({ id: 'x' }, choice) } }, dataEntered }; return { record, sha256: (await fingerprint(record)).sha256, at: '2026-12-10T10:00:00.000Z' }; };
const optionsOf = async (id, sealed) => { const F = Reg.of(id), p = { plan: { answers: {}, sealed } }; const w = F.checkSeal(p); if (w) await w; return F.buildOptions(p); };

test('registry, engine and list: ten screen ids, each an engine id, listOnly, on the list with three lines, in the chooser, explained', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, FAMILY[id], id);
    assert.equal(Reg.of(id).listOnly, true, id + ': never set against Tally\'s choice');
    assert.ok(id in META && !(id in ALIASES), id + ' is an engine id of its own');
    assert.equal(typeof A[id], 'function', id);
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const t of L.WORDS[id]) assert.doesNotMatch(t, /\bblocks?\b|\u2014/i, id + ': no "block" in a list line (L34), no em dash');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.ok(LESSONS.tests[id] && LESSONS.tests[id].methods, id + ' in lessons.json');
  }
  assert.match(L.WORDS.compact_letters[0], /sharing a letter were not shown to differ/);
  assert.match(L.WORDS.co_primary[0], /must all succeed, each tested at the full level/);
});

test('5.15 Williams and Shirley-Williams: the steps as NumPy and scikit-learn (refs-sb14.json williams) with the direction sealed before the data; chosen on the page, tested at alpha/2', async () => {
  const R = SB14.williams, names = ['control', 'd1', 'd2', 'd3', 'd4'], sealed = await optionsOf('williams_trend', await sealOf({ trendDirection: 'increase' }));
  const r = await run(build(fromGroups('williams_trend', R.groups, names), {}, sealed)), pr = r.primary.result;
  assert.equal(pr.direction, 'increase'); assert.equal(pr.control, 'control'); assert.equal(pr.level, 0.05, 'a sealed direction keeps the one-sided level');
  pr.isotonicMeans.forEach((v, i) => near(v, R.iso[i], 1e-9, 'isotonic ' + i)); near(pr.s, R.s, 1e-12, 's'); assert.equal(pr.df, R.df);
  pr.steps.forEach((st, j) => { const i = 3 - j; near(st.statistic, R.tbar[i], 1e-9, 'tbar'); assert.ok(Math.abs(st.critical - R.crit[i]) < 0.02, 'crit ' + st.critical); });
  assert.equal(pr.lowestEffectDose, 'd2');
  assert.deepEqual(r.unit.g5s3, { trendDirection: 'sealed', alphaUsed: 0.05 });
  const s = await run(build(fromGroups('shirley_williams', R.groups, names), {}, sealed));
  s.primary.result.steps.forEach((st, j) => near(st.statistic, R.shirley[3 - j], 1e-9, 'shirley'));
  /* chosen on the "You chose" page, with no seal: half the level, so each critical value is larger (two reviewers, decision 15) */
  const c = await run(build(fromGroups('williams_trend', R.groups, names), { trendDirection: 'increase' })), pc = c.primary.result;
  assert.equal(pc.level, 0.025); assert.deepEqual(c.unit.g5s3, { trendDirection: 'chosen', alphaUsed: 0.025 });
  pc.steps.forEach((st, j) => assert.ok(st.critical > pr.steps[j].critical, 'a larger critical value at 0.025'));
  const cs = await run(build(fromGroups('shirley_williams', R.groups, names), { trendDirection: 'increase' }));
  assert.equal(cs.primary.result.level, 0.025, 'Shirley-Williams follows');
  /* the words name the control and the lowest dose; the check lines say the order is assumed and where the direction came from, with the level used */
  const F = Reg.of('williams_trend'), x = { pr, T: 'williams_trend', m: 'weight', g: r.input.groups, set: r.unit.g5s3, alpha: 0.05 };
  assert.equal(F.wordsOf(x, tr), 'From d2 upwards, the doses raised weight above the control group');
  assert.deepEqual(F.checkLines(x, tr), ['The test assumes weight changes in one direction as the dose rises; a rise then a fall is not what it tests.',
    'The direction (a rise with dose) was set in the plan, sealed before the data were entered.']);
  const xc = { pr: pc, T: 'williams_trend', m: 'weight', g: c.input.groups, set: c.unit.g5s3, alpha: 0.025 };
  assert.equal(F.checkLines(xc, tr)[1], 'The direction (a rise with dose) was chosen after the data were entered, so it was tested at 0.025, the same as a two-sided test.');
});

test('5.15 the direction is set before the data: no default (the page asks), the sealed plan\'s wins once its fingerprint checks, a seal after the data does not count', async () => {
  const R = SB14.williams, sh = fromGroups('williams_trend', R.groups, ['control', 'd1', 'd2', 'd3', 'd4']);
  const none = build(sh);
  assert.equal(none.reason, 'trend_direction_missing'); assert.ok(Reg.of('williams_trend').asks('trend_direction_missing'), 'the page asks for it');
  assert.match(said(none), /choose whether values rise or fall with dose\.$/);
  const sealed = await optionsOf('williams_trend', await sealOf({ trendDirection: 'decrease' }));
  assert.equal(sealed.g5s3Seal.ok, true);
  const b = build(sh, { trendDirection: 'increase' }, sealed);
  assert.equal(b.options.direction, 'decrease', 'the sealed plan wins over a later choice'); assert.deepEqual(b.unit.g5s3, { trendDirection: 'sealed', alphaUsed: 0.05 }); assert.equal(b.options.alpha, 0.05, 'the full level');
  const late = await optionsOf('williams_trend', await sealOf({ trendDirection: 'decrease' }, 40));
  assert.equal(late.g5s3Seal.issue, 'after_data');
  assert.deepEqual(build(sh, { trendDirection: 'increase' }, late).unit.g5s3, { trendDirection: 'chosen', alphaUsed: 0.025, seal: 'after_data' });
  /* a made-up fingerprint sets nothing */
  const fake = await optionsOf('williams_trend', { record: { answers: { flow: { choice: { trendDirection: 'decrease' } } } }, sha256: 'a'.repeat(64) });
  assert.equal(fake.g5s3Seal.issue, 'fingerprint'); assert.equal(build(sh, { trendDirection: 'increase' }, fake).options.direction, 'increase'); assert.equal(build(sh, { trendDirection: 'increase' }, fake).options.alpha, 0.025);
  /* while the seal is still being checked nothing is run, and the page's choice is not used in its place (decision 15) */
  const pending = build(sh, { trendDirection: 'increase' }, { alpha: 0.05, g5s3Seal: { sealed: true, ok: false, issue: 'unchecked' } });
  assert.equal(pending.ok, false); assert.equal(pending.reason, 'g5s3_seal_unchecked');
  const hsuPending = build(fromGroups('hsu_mcb', SB3.mcb[0].groups, ['a', 'b', 'c', 'd']), { bestIs: 'largest' }, { g5s3Seal: { sealed: true, ok: false, issue: 'unchecked' } });
  assert.equal(hsuPending.reason, 'g5s3_seal_unchecked');
  /* and the real path: a sealed plan not yet checked gives issue 'unchecked' from buildOptions */
  const fresh = await sealOf({ trendDirection: 'decrease', k: 99 }), F = Reg.of('williams_trend'), p0 = { plan: { answers: {}, sealed: fresh } };
  const o0 = F.buildOptions(p0); assert.equal(o0.g5s3Seal.issue, 'unchecked'); assert.equal(build(sh, { trendDirection: 'increase' }, o0).reason, 'g5s3_seal_unchecked');
});

test('5.19 ANOM: grand mean, pooled SD, statistics and lines as SciPy (refs-sb19.json anom); ANOM of yes-or-no answers from 0 and 1 per unit', async () => {
  for (const [i, c] of D19.anom.entries()) {
    if (c.groups.length > 10 || c.groups.length < 3) continue;   /* the screen takes 3 to 10 groups; the engine's own test covers k = 2 */
    const names = c.groups.map(g => g.name), r = await run(build(fromGroups('anom', c.groups.map(g => g.values), names), {}, c.options && c.options.alpha ? { alpha: c.options.alpha } : {})), pr = r.primary.result, w = SB19.anom[i];
    near(pr.centre, w.centre, 1e-12, 'centre'); near(pr.sdPooled, w.s, 1e-12, 'sd'); assert.equal(pr.df, w.df);
    pr.groups.forEach((g, j) => { near(g.statistic, w.statistic[j], 1e-12, 'statistic'); assert.equal(g.n, c.groups[j].values.length, 'n per group'); });
    assert.ok(Math.abs(pr.h - w.h) <= 2e-3, `h ${pr.h} against ${w.h}`);
  }
  for (const [i, c] of D19.anomP.entries()) {
    const groups = c.groups.map(g => Array.from({ length: g.n }, (_, k) => (k < g.events ? 1 : 0))), names = c.groups.map(g => g.name);
    const r = await run(build(fromGroups('anom_proportions', groups, names))), pr = r.primary.result, w = SB19.anomP[i];
    near(pr.centre, w.centre, 1e-12, 'overall share');
    pr.groups.forEach((g, j) => near((g.upper - pr.centre) / pr.h, w.scale[j], 1e-9, 'scale ' + j));
    assert.ok(Math.abs(pr.h - w.h) <= 2e-3, `h ${pr.h} against ${w.h}`);
  }
  const bad = await E.run(A, build(fromGroups('anom_proportions', [[0, 1, 2], [1, 0, 1], [0, 0, 1]], ['a', 'b', 'c'])));
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'values_not_0_or_1'); assert.match(E.reasonSentence('values_not_0_or_1', tr), /1 for yes or 0 for no/);
});

test('5.21 Hsu MCB: critical values and intervals as SciPy multivariate t (refs-sb3.json mcb); larger is better, sealed before the data; chosen on the page, intervals at 1 - alpha/2', async () => {
  const sealed = await optionsOf('hsu_mcb', await sealOf({ bestIs: 'largest' }));
  for (const [k, c] of SB3.mcb.entries()) {
    if (c.groups.length < 3) continue;
    const names = c.groups.map((_, i) => 'G' + (i + 1)), r = await run(build(fromGroups('hsu_mcb', c.groups, names), {}, sealed)), pr = r.primary.result;
    near(pr.sdPooled, c.sd, 1e-12, `case ${k} sd`);
    pr.groups.forEach((g, i) => { near(g.critical, c.crit[i], 2e-4, `case ${k} d ${i}`); near(g.lower, c.lower[i], 2e-4, `case ${k} lower ${i}`); near(g.upper, c.upper[i], 2e-4, `case ${k} upper ${i}`); });
    assert.equal(pr.best, 'largest'); assert.deepEqual(r.unit.g5s3, { bestIs: 'sealed', alphaUsed: 0.05 });
    const h = await run(build(fromGroups('hsu_mcb', c.groups, names), { bestIs: 'largest' })), ph = h.primary.result;
    assert.deepEqual(h.unit.g5s3, { bestIs: 'chosen', alphaUsed: 0.025 });
    ph.groups.forEach((g, i) => assert.ok(g.critical > pr.groups[i].critical, `case ${k}: wider at 97.5%`));
    const x = { pr: ph, T: 'hsu_mcb', m: 'weight', g: h.input.groups, set: h.unit.g5s3, alpha: 0.025 };
    assert.equal(Reg.of('hsu_mcb').checkLines(x, tr).pop(), 'The direction (the largest mean is best) was chosen after the data were entered, so the intervals are at the 97.5% level, the same as a two-sided test.');
  }
  const none = build(fromGroups('hsu_mcb', SB3.mcb[0].groups, ['a', 'b', 'c', 'd']));
  assert.equal(none.reason, 'best_missing'); assert.match(said(none), /largest or the smallest mean is best/);
});

test('5.16 letter display: the Tukey-Kramer pairs as R emmeans (r-check.json tukey.unbalanced5), letters keep the defining property; shared letters are not shown to differ', async () => {
  const c = RCHECK.find(x => x.id === 'tukey.unbalanced5'), order = [...new Set(c.data.g)];
  const r = await run(build(longSheet('compact_letters', c.data.g, c.data.y, order))), pr = r.primary.result, pairs = r.primary.pairs;
  assert.equal(pairs.length, c.expect.contrast.length);
  const diff = new Map();
  c.expect.contrast.forEach((name, i) => {
    const [a, b] = name.split(' - '), q = pairs.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    assert.ok(q, name); assert.ok(Math.abs(q.p - c.expect.pAdjusted[i]) <= 1e-7 * Math.max(1, c.expect.pAdjusted[i]) + 1e-9, `${name} P ${q.p}`);
    diff.set([a, b].sort().join('|'), c.expect.pAdjusted[i] <= 0.05);
  });
  const L1 = new Map(pr.letters.map(x => [x.group, x.letters]));
  for (const [k, d] of diff) { const [a, b] = k.split('|'), share = [...L1.get(a)].some(ch => L1.get(b).includes(ch)); assert.equal(share, !d, k + ': a shared letter means not shown to differ'); }
  assert.equal(pr.rule.sharedLetter, 'not_found_different'); assert.equal(pr.rule.test, 'Tukey-Kramer');
  const F = Reg.of('compact_letters'), x = { pr, T: 'compact_letters', m: 'weight', g: r.input.groups, set: {}, alpha: 0.05, pairs };
  const nd = [...diff.values()].filter(Boolean).length;
  assert.equal(F.wordsOf(x, tr), nd ? `${nd} of the ${diff.size} pairs of groups differed in weight` : `No two of the ${r.input.groups.length} groups differed significantly in weight`, 'the letters are in the table, the sentence counts the pairs');
  const many = fromGroups('compact_letters', Array.from({ length: 11 }, (_, i) => [i, i + 1, i + 2]), Array.from({ length: 11 }, (_, i) => 'g' + i));
  const no = await E.run(A, build(many)); assert.equal(no.ok, false); assert.equal(no.reason, 'letters_too_many_groups');
});

test('5.9 multiple t tests: Welch per column with Holm as SciPy and statsmodels (refs-sb8.json multit); second group minus first; never unadjusted', async () => {
  const R = SB8.multit, n1 = R.rows[0].group1.length, n2 = R.rows[0].group2.length, g = Array(n1).fill('A').concat(Array(n2).fill('B'));
  const cols = [{ name: 'Sample', cells: ids(n1 + n2) }, { name: 'Group', cells: g }].concat(R.rows.map(r => ({ name: r.name, cells: r.group1.concat(r.group2).map(String) })));
  const roles = [{ role: 'id' }, { role: 'given' }].concat(R.rows.map(() => ({ role: 'measure' })));
  const b = H.build({ cols, labels: { cols: roles, sheet: { layout: 'long', differs: 'given' } }, chosen: { id: 'multiple_t_tests', factors: 'one', k: 0 }, options: { order: ['A', 'B'] }, engine: A });
  assert.equal(b.ok, true, b.reason); assert.deepEqual(b.options, { test: 'welch', adjust: 'holm', alpha: 0.05 });
  const r = await run(b), pr = r.primary.result;
  assert.equal(pr.adjust, 'holm'); assert.equal(pr.controls, 'family-wise error rate'); assert.equal(pr.rows.length, R.rows.length);
  pr.rows.forEach((x, i) => { near(x.t, R.welch.t[i], 1e-10, 't'); near(x.df, R.welch.df[i], 1e-10, 'df'); near(x.p, R.welch.p[i], 1e-9, 'p'); near(x.pAdjusted, R.welch.holm[i], 1e-9, 'holm'); near(x.difference, R.welch.diff[i], 1e-10, 'difference'); });
  assert.deepEqual(r.unit.multit.groups, ['A', 'B']);
  const F = Reg.of('multiple_t_tests'), x = { pr, alpha: 0.05, g1: 'A', g2: 'B', rows: pr.rows, tested: pr.rows, sig: pr.rows.filter(q => q.significant) };
  assert.match(F.wordsOf(x, tr), /after Holm's adjustment \(family-wise α = 0\.05\)/);
  assert.match(F.noteLines(x, tr)[0], /every P is adjusted by Holm's method over all 40 tests/);
  /* one column: refused in a sentence that names Welch's t-test; three groups: refused */
  const one = H.build({ cols: cols.slice(0, 3), labels: { cols: roles.slice(0, 3), sheet: { layout: 'long', differs: 'given' } }, chosen: { id: 'multiple_t_tests' }, options: {}, engine: A });
  assert.equal(one.reason, 'multit_one_column'); assert.match(said(one), /Welch's t-test/);
  const three = H.build({ cols: [cols[0], { name: 'Group', cells: g.map((v, i) => (i < 3 ? 'C' : v)) }].concat(cols.slice(2, 4)), labels: { cols: roles.slice(0, 4), sheet: { layout: 'long', differs: 'given' } }, chosen: { id: 'multiple_t_tests' }, options: {}, engine: A });
  assert.equal(three.reason, 'multit_two_groups_needed');
});

test('nested data: mice in shared cages give one value per cage (n = cages) for ANOM, Williams and multiple t tests', async () => {
  const d = RM.E.data, order = [...new Set(d.g)], cageOf = i => d.g[i] + '|' + d.h[i], cages = new Set(d.h.map((h, i) => cageOf(i))).size;
  const sheet = { order, cols: [{ name: 'Mouse', cells: ids(d.y.length, 'M') }, { name: 'Group', cells: d.g.slice() }, { name: 'Cage', cells: d.h.map((h, i) => cageOf(i)) }, { name: 'Weight (g)', cells: d.y.map(String) }],
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit: 'g' }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
  if (order.length >= 3) for (const [id, ch] of [['anom', {}], ['williams_trend', { trendDirection: 'increase' }]]) {
    const b = build(Object.assign({}, sheet, { id }), ch);
    assert.equal(b.ok, true, b.reason); assert.equal(b.unit.level, 'holder'); assert.equal(b.unit.n, cages);
    const r = await run(b); assert.equal(r.input.groups.reduce((s, g) => s + g.values.length, 0), cages, id + ': one value per cage');
  }
  /* multiple t tests: two of the groups, two columns; each cage counts once in each column */
  const two = order.slice(0, 2), keep = d.g.map((x, i) => (two.includes(x) ? i : -1)).filter(i => i >= 0), at = (v, i) => keep.map(k => v[k]);
  const cols = [{ name: 'Mouse', cells: at(ids(d.y.length, 'M')) }, { name: 'Group', cells: at(d.g) }, { name: 'Cage', cells: keep.map(cageOf) }, { name: 'Weight (g)', cells: at(d.y).map(String) }, { name: 'Length (cm)', cells: at(d.y).map(v => String(v / 2 + 1)) }];
  const b = H.build({ cols, labels: { cols: sheet.roles.concat([{ role: 'measure' }]), sheet: sheet.sheet }, chosen: { id: 'multiple_t_tests' }, options: { order: two }, engine: A });
  assert.equal(b.ok, true, b.reason); assert.equal(b.unit.level, 'holder');
  const want = new Set(keep.map(cageOf)).size, r = b.input.rows[0];
  assert.equal(r.group1.length + r.group2.length, want, 'n = cages');
});

test('5.11 co-primary: every endpoint at the full alpha, P the largest, as refs-sb19.json coP; a gap refuses, naming its row', async () => {
  for (const [i, c] of D19.coP.entries()) {
    const r = await run(pBuild('co_primary', pSheet(c.p), { alpha: 0.05 })), pr = r.primary.result;
    assert.equal(pr.p, SB19.coP[i].p); assert.equal(pr.allSucceed, SB19.coP[i].all); assert.equal(pr.method, 'intersection_union_each_at_full_alpha');
    assert.deepEqual(r.unit.family.names, c.p.map((_, k) => 'H' + (k + 1)));
  }
  const F = Reg.of('co_primary'), r = await run(pBuild('co_primary', pSheet(D19.coP[1].p)));
  const x = { pr: r.primary.result, T: 'co_primary', items: r.primary.result.endpoints.map((e, i) => ({ p: e.p, reject: e.success, tested: true, name: 'H' + (i + 1), row: i + 1 })), m: 3, alpha: 0.05, k: 2, order: [] };
  assert.equal(F.wordsOf(x, tr), 'Not every co-primary endpoint succeeded at α = 0.05 (H2 did not), so the study did not meet its co-primary aim.');
  const gap = pBuild('co_primary', pSheet(['0.01', '', '0.02']));
  assert.equal(gap.reason, 'pv_missing'); assert.match(said(gap), /^No test was run: row 2 \(H2\) has no P value/);
  const grp = pBuild('co_primary', pSheet([0.01, 0.02], ['A', 'B'])); assert.equal(grp.reason, 'pv_group_column');
  assert.match(said(pBuild('co_primary', pSheet(['0.01', '1.4']))), /row 2 \(H2\) holds "1\.4"/);
});

test('5.17 graphical procedure: the graph only from a plan sealed before the data; adjusted P and decisions as refs-sb19.json graphs', async () => {
  const sh = c => pSheet(c.p), text = c => ({ graphWeights: c.weights.map(String).join(', '), graphTransitions: c.transitions.map(r => r.map(String).join(' ')).join('; ') });
  for (const [i, c] of D19.graphs.entries()) {
    const o = await optionsOf('graphical_procedure', await sealOf(text(c)));
    const r = await run(pBuild('graphical_procedure', sh(c), o)), pr = r.primary.result;
    pr.adjusted.forEach((a, j) => near(a, SB19.graphs[i].adjusted[j], 1e-12, `graph ${i} adjusted ${j}`)); assert.deepEqual(pr.rejected, SB19.graphs[i].rejected);
    assert.deepEqual(r.unit.g5s3, { graph: 'sealed' });
  }
  const c = D19.graphs[0];
  /* not sealed (typed on the page only), sealed after the data, sealed without a graph, a made-up fingerprint: no run, each in a sentence */
  assert.equal(pBuild('graphical_procedure', sh(c), { alpha: 0.05 }).reason, 'g5s3_not_sealed');
  assert.equal(pBuild('graphical_procedure', sh(c), await optionsOf('graphical_procedure', await sealOf(text(c), 12))).reason, 'g5s3_sealed_after_data');
  assert.equal(pBuild('graphical_procedure', sh(c), await optionsOf('graphical_procedure', await sealOf({}))).reason, 'graph_sealed_without');
  assert.equal(pBuild('graphical_procedure', sh(c), await optionsOf('graphical_procedure', { record: { answers: { flow: { choice: text(c) } } }, sha256: 'b'.repeat(64) })).reason, 'g5s3_seal_mismatch');
  for (const code of ['g5s3_not_sealed', 'g5s3_sealed_after_data', 'graph_sealed_without', 'g5s3_seal_mismatch']) assert.match(E.reasonSentence(code, tr), /^No test was run: /);
  /* a graph of the wrong size, and typed fractions */
  const small = await optionsOf('graphical_procedure', await sealOf({ graphWeights: '1/2 1/2', graphTransitions: '0 1; 1 0' }));
  assert.equal(pBuild('graphical_procedure', sh(c), small).reason, 'graph_size_differs');
  const g = H.g5s3Graph('1/3, 1/3, 1/3', '0 1/2 1/2; 1/2 0 1/2; 1/2 1/2 0', 3);
  near(g.weights[0], 1 / 3, 1e-15, 'one third'); assert.equal(g.transitions[2][1], 0.5);
  assert.equal(H.g5s3Graph('0.5 x', '0 1; 1 0').reason, 'graph_weights_not_numbers'); assert.equal(H.g5s3Graph('0.5 0.5', '0 1').reason, 'graph_transitions_not_square');
});

test('5.17 gatekeeping: serial and parallel, the kind from the sealed plan, the families in the order of their rows; alpha passed on as refs-sb19.json gate', async () => {
  let done = 0;
  for (const [i, c] of D19.gate.entries()) {
    const kind = (c.options && c.options.kind) || 'serial'; if (kind === 'truncated_holm') continue;
    const ps = c.families.flat(), fams = c.families.flatMap((f, j) => f.map(() => 'F' + (j + 1)));
    if (c.families.length < 2) continue;
    const r = await run(pBuild('gatekeeping', pSheet(ps, fams), await optionsOf('gatekeeping', await sealOf({ gateKind: kind })))), pr = r.primary.result;
    assert.equal(pr.kind, kind);
    pr.families.forEach((f, j) => { near(f.alpha, SB19.gate[i][j].alpha, 1e-12, `case ${i} family ${j} alpha`); assert.deepEqual(f.rejected, SB19.gate[i][j].rejected, `case ${i} family ${j}`); });
    assert.deepEqual(r.unit.family.order, c.families.map((_, j) => 'F' + (j + 1))); done++;
  }
  assert.ok(done >= 3, 'serial and parallel cases run');
  const sh = pSheet([0.01, 0.02, 0.03], ['A', 'B', 'A']);
  assert.equal(pBuild('gatekeeping', sh, await optionsOf('gatekeeping', await sealOf({ gateKind: 'serial' }))).reason, 'gate_family_rows_apart');
  assert.equal(pBuild('gatekeeping', pSheet([0.01, 0.02]), await optionsOf('gatekeeping', await sealOf({ gateKind: 'serial' }))).reason, 'gate_family_column_missing');
  assert.equal(pBuild('gatekeeping', pSheet([0.01, 0.02], ['A', 'B']), { alpha: 0.05 }).reason, 'g5s3_not_sealed');
  assert.equal(pBuild('gatekeeping', pSheet([0.01, 0.02], ['A', 'B']), await optionsOf('gatekeeping', await sealOf({}))).reason, 'gate_sealed_without');
});

test('the list says what each test needs; the plan names the method; the picks whitelist keeps only the two words or a typed graph', async () => {
  const T = id => Reg.test(id), f = { many: 'mice', one: 'mouse', k: 2, measures: 1 };
  for (const id of ['williams_trend', 'anom', 'hsu_mcb', 'compact_letters']) assert.equal(L.reason(id, T(id), f, tr), 'Needs 3 or more groups, you have 2.', id);
  assert.equal(Reg.of('anom').fits('anom', [{ name: 'a', values: [1, 2] }, { name: 'b', values: [3, 4] }]), 'test_does_not_fit_the_groups', 'ANOM from 3 groups: with 2 it is the t test');
  assert.equal(L.reason('williams_trend', T('williams_trend'), Object.assign({ code: 'trend_direction_missing' }, f), tr), 'Needs whether values rise or fall with dose, which you choose when you choose this test.');
  assert.equal(L.reason('graphical_procedure', T('graphical_procedure'), Object.assign({ code: 'g5s3_not_sealed' }, f), tr), 'Needs the graph typed before the plan is sealed, which you do when you choose this test.');
  assert.equal(L.reason('multiple_t_tests', T('multiple_t_tests'), Object.assign({ code: 'multit_one_column' }, f), tr), 'Needs 2 or more measurement columns, you have 1.');
  assert.match(Reg.of('co_primary').planCount('co_primary', { alpha: 0.05 }, tr).level, /with no adjustment/);
  assert.match(Reg.of('multiple_t_tests').planCount('multiple_t_tests', { alpha: 0.05 }, tr).level, /Holm/);
  /* project.js cleanPicks: the two words of each choice, and a typed graph of numbers only (a browser file: its whitelist is read as text) */
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  assert.ok(src.includes("trendDirection: x => x === 'increase' || x === 'decrease', bestIs: x => x === 'largest' || x === 'smallest', gateKind: x => x === 'serial' || x === 'parallel'"));
  assert.ok(src.includes("graphWeights: x => typeof x === 'string' && x.length <= 20000 && /^[0-9.,;\\/\\s]*$/.test(x)"));
});

/* polish round (10 Dec 2026): the level a test can use, the words of the Report rows, the letters at P <= alpha, a seal that could not be confirmed */
const kitOf = (r, c) => ({ tr, R: () => r, dp: () => 2, fixed: (v, d) => v.toFixed(d), row: (a, b) => [a, b], c });
test('polish: a level the trend test cannot use is refused in words (0.001 to 0.2); ANOM below 1e-4 likewise; Hsu takes any plan level', async () => {
  const R = SB14.williams, sh = fromGroups('williams_trend', R.groups, ['control', 'd1', 'd2', 'd3', 'd4']), sealed = await optionsOf('williams_trend', await sealOf({ trendDirection: 'increase' }));
  const high = build(sh, {}, Object.assign({}, sealed, { alpha: 0.3 }));
  assert.equal(high.ok, false); assert.equal(high.reason, 'trend_level_outside'); assert.match(said(high), /0\.001 to 0\.2/);
  assert.equal(build(sh, { trendDirection: 'increase' }, { alpha: 0.0015 }).reason, 'trend_level_outside', 'half of 0.0015 is below 0.001');
  const ok = build(sh, { trendDirection: 'increase' }, { alpha: 0.3 }); assert.equal(ok.ok, true); assert.equal(ok.options.alpha, 0.15); assert.equal(ok.unit.g5s3.alphaUsed, 0.15);
  assert.match(L.reason('williams_trend', Reg.test('williams_trend'), { code: 'trend_level_outside', k: 5, many: 'mice', one: 'mouse' }, tr), /^Needs a one-sided level from 0\.001 to 0\.2/);
  const an = build(fromGroups('anom', [[1, 2, 3], [2, 3, 4], [5, 6, 7]], ['a', 'b', 'c']), {}, { alpha: 5e-5 });
  assert.equal(an.reason, 'anom_level_too_small'); assert.match(said(an), /0\.0001/);
  const hs = build(fromGroups('hsu_mcb', SB3.mcb[0].groups, ['a', 'b', 'c', 'd']), { bestIs: 'largest' }, { alpha: 0.4 });
  assert.equal(hs.ok, true); await run(hs);
});
test('polish: the Williams words say "the control group"; letters count P <= alpha; the Report rows of Hsu and the pairs name their direction and level', async () => {
  const W = Reg.of('williams_trend'), pw = { direction: 'increase', control: 'control', lowestEffectDose: 'd2' };
  assert.equal(W.wordsOf({ pr: pw, T: 'williams_trend', m: 'weight' }, tr), 'From d2 upwards, the doses raised weight above the control group');
  assert.equal(W.wordsOf({ pr: Object.assign({}, pw, { lowestEffectDose: null }), T: 'williams_trend', m: 'weight' }, tr), 'No dose raised weight significantly above the control group');
  const F = Reg.of('compact_letters'), x = { pr: {}, T: 'compact_letters', m: 'weight', g: [1, 2, 3], set: {}, alpha: 0.05, pairs: [{ p: 0.05 }, { p: 0.2 }, { p: 0.01 }] };
  assert.equal(F.wordsOf(x, tr), '2 of the 3 pairs of groups differed in weight', 'P equal to alpha counts as different, as the engine (multit.mjs)');
  /* Hsu: the row says which difference it is and the interval's level */
  const sealed = await optionsOf('hsu_mcb', await sealOf({ bestIs: 'smallest' })), c = SB3.mcb[0];
  const h = await run(build(fromGroups('hsu_mcb', c.groups, ['a', 'b', 'c', 'd']), {}, sealed));
  const doc = Reg.of('hsu_mcb').reportDoc, cc = { test: 'hsu_mcb', measures: [{ name: 'Weight', unit: 'g', decimals: 2 }], alpha: 0.05, one: 'mouse', many: 'mice' };
  const rows = doc.effectRows(cc, kitOf({ primary: h.primary, input: h.input, unit: h.unit }));
  assert.match(rows[0][1], /^smallest of the others minus the mean -?\d+\.\d+\sg, 95% interval -?\d+\.\d+ to -?\d+\.\d+\sg$/, rows[0][1]);
  /* the pairs behind the letters: the interval's level is the engine's own (Tukey-Kramer from anova, 95%) */
  const lt = await run(build(fromGroups('compact_letters', [[1, 2, 3, 2], [4, 5, 6, 5], [2, 3, 4, 3]], ['a', 'b', 'c'])));
  assert.ok(lt.primary.pairs.every(q => q.level === 0.95), 'the level kept with each pair');
  const lr = doc.effectRows(Object.assign({}, cc, { test: 'compact_letters' }), kitOf({ primary: lt.primary, input: lt.input, unit: lt.unit }));
  assert.match(lr[0][1], /, 95% CI /);
  const lr99 = doc.effectRows(Object.assign({}, cc, { test: 'compact_letters' }), kitOf({ primary: Object.assign({}, lt.primary, { pairs: lt.primary.pairs.map(q => Object.assign({}, q, { level: 0.99 })) }), input: lt.input, unit: lt.unit }));
  assert.match(lr99[0][1], /, 99% CI /, 'built from the level, never written in');
});
test('polish: a sealed plan that could not be confirmed is said in one plain line; the direction counts as chosen after the data', async () => {
  const R = SB14.williams, sh = fromGroups('williams_trend', R.groups, ['control', 'd1', 'd2', 'd3', 'd4']);
  const fake = await optionsOf('williams_trend', { record: { answers: { flow: { choice: { trendDirection: 'decrease' } } } }, sha256: 'a'.repeat(64) });
  const b = build(sh, { trendDirection: 'increase' }, fake);
  assert.deepEqual(b.unit.g5s3, { trendDirection: 'chosen', alphaUsed: 0.025, seal: 'fingerprint' });
  const r = await run(b), W = Reg.of('williams_trend'), x = { pr: r.primary.result, T: 'williams_trend', m: 'weight', g: r.input.groups, set: r.unit.g5s3, alpha: 0.025 };
  const lines = W.checkLines(x, tr);
  assert.ok(lines.includes('The sealed plan could not be confirmed against its fingerprint, so the direction counts as chosen after the data.'), lines.join(' | '));
  const late = await optionsOf('williams_trend', await sealOf({ trendDirection: 'decrease' }, 40));
  assert.equal(build(sh, { trendDirection: 'increase' }, late).unit.g5s3.seal, 'after_data');
  const none = build(sh, { trendDirection: 'increase' }); assert.equal(none.unit.g5s3.seal, undefined, 'no seal, nothing to say');
});
