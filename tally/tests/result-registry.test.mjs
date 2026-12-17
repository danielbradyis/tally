// The result families (job result-registry, 29 Nov 2026; source/web/families/registry.js): the registry refuses a
// duplicate or unknown test, and the four independent-groups tests give, through the adapter and on the Result page,
// exactly what main gave before the registry (tests/fixtures/result-registry-main.json, written by
// tests/result-registry-render.mjs from main's code). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { snapshot, reportSnapshot, context, WEB } from './result-registry-render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const plain = v => JSON.parse(JSON.stringify(v));
/* a registry of its own, with no family in it */
function fresh() {
  const ctx = vm.createContext({}); ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(path.join(WEB, 'families', 'registry.js'), 'utf8'), ctx, { filename: 'registry.js' });
  return ctx.TallyResultFamilies;
}
const fam = (id, tests, extra) => Object.assign({ id, tests, fits: () => null, runs: async () => ({}), view: () => ({}), details: () => ({}) }, extra || {});

const G2 = { input: { kind: 'groups', groups: 2 } }, G3 = { input: { kind: 'groups', groups: 3 } };
test('the registry refuses a test registered twice, a family registered twice, a family without its parts, and knows no unknown test', () => {
  const R = fresh();
  R.register(fam('one', { a: G2 }, { names: { a: 'Test A', check: 'Check' } }));
  assert.throws(() => R.register(fam('two', { a: G3 })), /test_registered_twice: a/);
  assert.throws(() => R.register(fam('one', { b: G2 })), /family_registered_twice: one/);
  assert.throws(() => R.register(fam('three', { c: G2 }, { names: { check: 'Other words' } })), /name_given_twice: check/);
  assert.throws(() => R.register(fam('four', {})), /family_without_tests/);
  for (const k of ['fits', 'runs', 'view', 'details']) assert.throws(() => R.register(fam('six', { f: G2 }, { [k]: undefined })), new RegExp('family_lacks_' + k));
  for (const k of ['plans', 'planWords', 'oldPlan', 'input']) assert.throws(() => R.register(fam('seven', { g: G2 }, { [k]: 'not a function' })), new RegExp('family_' + k + '_not_a_function'));
  assert.throws(() => R.register(null), /family_without_id/);
  /* a refused family leaves nothing behind */
  assert.deepEqual([R.ids(), R.families()].map(plain), [['a'], ['one']]);
  for (const id of ['b', 'c', 'pairedt', 'constructor', '__proto__', 'toString', undefined, 3]) { assert.equal(R.of(id), null, String(id)); assert.equal(R.test(id), null, String(id)); }
  assert.equal(R.of('a').id, 'one'); assert.equal(R.name('a'), 'Test A'); assert.equal(R.name('zz'), null);
  /* testName names planned tests only, never an extra check */
  assert.equal(R.testName('a'), 'Test A'); assert.equal(R.testName('check'), null);
  assert.deepEqual(plain(R.test('a')), { input: { kind: 'groups', groups: 2 }, extra: [], report: false });
});

test('the registry takes the seven kinds of input, each with its count where it has one, and refuses any other', () => {
  const R = fresh();
  assert.deepEqual(plain(R.kinds()), ['groups', 'paired', 'one', 'repeated', 'factors', 'variables', 'table']);
  R.register(fam('all', { g2: G2, g3: G3, pa: { input: { kind: 'paired' } }, on: { input: { kind: 'one' } }, rm: { input: { kind: 'repeated' } },
    f2: { input: { kind: 'factors', factors: 2 } }, f3: { input: { kind: 'factors', factors: 3 } }, co: { input: { kind: 'variables' } }, ct: { input: { kind: 'table' } } }));
  assert.equal(R.ids().length, 9);
  const bad = [[{}, 'test_without_input'], [{ input: { kind: 'wide' } }, 'test_without_input'], [{ input: { kind: 'toString' } }, 'test_without_input'], [{ k: 2 }, 'test_without_input'],
    [{ input: { kind: 'groups' } }, 'test_without_groups'], [{ input: { kind: 'groups', groups: 7 } }, 'test_without_groups'], [{ input: { kind: 'factors', factors: 1 } }, 'test_without_factors'],
    [{ input: G2.input, extra: 'permutation' }, 'extra_not_test_ids'], [{ input: G2.input, extra: [''] }, 'extra_not_test_ids'], [{ input: G2.input, report: 'yes' }, 'report_not_true_or_false']];
  bad.forEach(([t, code], i) => assert.throws(() => R.register(fam('bad' + i, { ['x' + i]: t })), new RegExp(code), JSON.stringify(t)));
  assert.equal(R.ids().length, 9, 'nothing of a refused family is kept');
});

test('a family\'s report words: an object of every function the report calls, and given whenever a test says the report words it', () => {
  const R = fresh(), names = ['about', 'pairs', 'rankWay', 'overall', 'testRow', 'shapeRow', 'effectRows', 'checkName', 'checkShort', 'checkOverall', 'figure'];
  const words = Object.fromEntries(names.map(k => [k, () => null]));
  assert.throws(() => R.register(fam('a', { a: Object.assign({ report: true }, G2) })), /family_report_lacks_words: a/);
  assert.throws(() => R.register(fam('b', { b: G2 }, { report: () => null })), /family_report_not_words: b/);
  for (const k of names) assert.throws(() => R.register(fam('c', { c: G2 }, { report: Object.assign({}, words, { [k]: 'text' }) })), new RegExp('family_report_lacks_' + k));
  R.register(fam('d', { d: Object.assign({ report: true }, G2) }, { report: words }));
  assert.equal(R.test('d').report, true);
});

test('one family only gives the test for plans made before the question flow', () => {
  const R = fresh();
  assert.equal(R.oldPlan(2), null);
  R.register(fam('one', { a: G2, b: G3 }, { oldPlan: k => (k === 2 ? 'a' : 'b') }));
  assert.throws(() => R.register(fam('two', { c: G2 }, { oldPlan: () => 'c' })), /old_plans_registered_twice: two/);
  assert.deepEqual([R.oldPlan(2), R.oldPlan(3), R.oldPlan(1)], ['a', 'b', 'b']);
});

test('in Node the registry loads the family files beside it: the eight independent-groups tests, one family', () => {
  const R = require(path.join(WEB, 'families', 'registry.js'));
  /* the independent family's own tests (other families register theirs beside it) */
  const own = R.ids().filter(id => R.of(id).id === 'independent');
  /* the four tests of job result-registry and their variants of job fam-1 (Student's t-test, one-way ANOVA, Welch's tests on log values) */
  assert.deepEqual(own.slice().sort(), ['anova', 'kruskal', 'logwelch', 'logwelchanova', 'mannwhitney', 'student', 'welch', 'welchanova']);
  assert.ok(R.families().includes('independent'));
  assert.equal(R.name('permutation'), 'Permutation test');
  /* the lists the plan, the report writer and the Report page held before (plan.js RUN and EXTRA, report-writer.js WORDED) */
  assert.deepEqual(plain(Object.fromEntries(own.map(id => [id, R.test(id)]))), {
    welch: { input: { kind: 'groups', groups: 2 }, extra: ['mannwhitney', 'permutation'], report: true },
    mannwhitney: { input: { kind: 'groups', groups: 2 }, extra: ['permutation'], report: true },
    welchanova: { input: { kind: 'groups', groups: 3 }, extra: ['kruskal', 'permutation'], report: true },
    kruskal: { input: { kind: 'groups', groups: 3 }, extra: ['permutation'], report: true },
    student: { input: { kind: 'groups', groups: 2 }, extra: ['mannwhitney', 'permutation'], report: true },
    logwelch: { input: { kind: 'groups', groups: 2 }, extra: ['mannwhitney', 'permutation'], report: true },
    anova: { input: { kind: 'groups', groups: 3 }, extra: ['kruskal', 'permutation'], report: true },
    logwelchanova: { input: { kind: 'groups', groups: 3 }, extra: ['kruskal', 'permutation'], report: true } });
  assert.deepEqual([R.oldPlan(2), R.oldPlan(3), R.oldPlan(5)], ['welch', 'welchanova', 'welchanova']);
  /* the family checks the groups: fewer than 2, and the wrong number for the test */
  const F = R.of('welch'), g = n => Array.from({ length: n }, (_, i) => ({ name: 'g' + i, values: [1, 2] }));
  assert.deepEqual([F.fits('welch', g(1)), F.fits('welch', g(2)), F.fits('welch', g(3)), F.fits('kruskal', g(2)), F.fits('kruskal', g(4)), F.fits('welch', { name: 'one', values: [1] })],
    ['fewer_than_2_groups', null, 'test_does_not_fit_the_groups', 'test_does_not_fit_the_groups', null, 'test_not_in_adapter']);
});

test('the shared files hold no list of tests any more: plan.js, report-writer.js, report-page.js, result.js and engine-adapter.js', () => {
  const src = f => fs.readFileSync(path.join(WEB, f), 'utf8');
  assert.doesNotMatch(src('plan.js'), /const (RUN|EXTRA) =/);
  assert.doesNotMatch(src('report-writer.js'), /const (WORDED|TESTS) =/);
  assert.doesNotMatch(src('report-page.js'), /const two = \{/);
  assert.doesNotMatch(src('engine-adapter.js'), /const PRIMARY =/);
  /* nor any test's words: the report writer, the Report page and the plan name no test of the family */
  for (const f of ['report-writer.js', 'report-page.js', 'plan.js', 'result.js', 'engine-adapter.js']) assert.doesNotMatch(src(f).replace(/^\s*(\/\/|\/?\*).*$/gm, ''), /'(welch|welchanova|kruskal|mannwhitney|permutation)'/, f);
  for (const f of ['result.js', 'engine-adapter.js', 'report-page.js']) assert.doesNotMatch(src(f), /=== 2 \? 'welch' : 'welchanova'/, f);
});

test('a result of a test no family registers: the Result page says so in words, through tr()', () => {
  const ctx = context(), host = { replaceChildren(...n) { this.kids = n; } };
  const p = { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, runs: [], result: { ok: true, data: { order: ['a', 'b'] }, primary: { test: 'nosuchtest', result: { ok: true } } } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  const texts = []; (function walk(n) { if (n && n.attrs && n.attrs.text) texts.push(n.attrs.text); for (const k of (n && n.kids) || []) walk(k); })(host.kids[0]);
  assert.deepEqual(texts, ['Result', 'Tally has no result page for this test (nosuchtest).']);
});
test('the adapter refuses a test no family registers, as before', async () => {
  const Adapter = require(path.join(WEB, 'engine-adapter.js')), A = await load();
  const groups = ['a', 'a', 'b', 'b'], values = [1, 2, 3, 4];
  for (const t of ['nosuchtest', 'constructor', 'toString']) assert.deepEqual(await Adapter.analyse(A, { groups, values, test: t }), { ok: false, reason: 'test_not_in_adapter' }, t);
  assert.deepEqual(await Adapter.analyse(A, { groups, values, test: 'welchanova' }), { ok: false, reason: 'test_does_not_fit_the_groups' });
  assert.deepEqual(await Adapter.run(A, { ok: true, id: 'nosuchtest', input: [{ name: 'a', values: [1, 2] }, { name: 'b', values: [3, 4] }] }), { ok: false, reason: 'test_not_in_adapter' });
});

/* both fixtures renewed in job figure-words (6 Dec 2026), approved changes, Daniel 5 Dec 2026 (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
   "you can give the < 0.001 in the main and the actual number in brackets", "fertiliser minus control is not explained what it is or why you did it",
   "The figure title is incorrect. it must be built from the answers", "don't start sentences with numbers", "the methods written there is bad and not a
   coherent paragraph". Checked by script (every string of both fixtures, old against new): the only differences are P below 0.001 written
   "< 0.001 (exact)" (was "1.0e-10" on the page), the minus comparison's sentence after the words, the legend's "by diet" and "per diet" (was "by group"),
   Methods' first sentence a full sentence with its number in words, the unit sentence in the past tense and the closing test-and-software sentence.
   Renewed again in the same job after the coordinator's real-size check (6 Dec 2026): the minus sentence shortened to "... is the difference between the two
   means; it shows the size and direction of the effect." Checked by script: every new string differs only by that sentence. */
/* fixture renewed in job plain-words (6 Dec 2026; brief tally/docs/jobs/plain-words-2026-12-06/BRIEF.md): checked by script, the only differences are the
   Result page words of Welch's ANOVA and Kruskal-Wallis ("Holm-adjusted" and "Dunn's test" moved to All the details, the overall test by its P, each pair's "adjusted P"); the report fixture is unchanged. */
test('the four tests give what main gave: the adapter\'s results, the Result page and All the details, node for node', async () => {
  const before = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'result-registry-main.json'), 'utf8')), now = plain(await snapshot());
  if (process.env.UPDATE_FIXTURES) fs.writeFileSync(path.join(here, 'fixtures', 'result-registry-main.json'), JSON.stringify(now, null, 1) + '\n');   /* only after reading the diff: the words changed on purpose (wording job, 7 Dec 2026) */
  assert.equal(now.length, before.length);
  for (let i = 0; i < now.length; i++) assert.deepEqual(now[i], before[i], JSON.stringify([before[i].test || before[i].analyse, before[i].control]));
  /* and the adapter as Node requires it (the tests' way in) gives the same as the page's copy */
  const Adapter = require(path.join(WEB, 'engine-adapter.js')), A = await load();
  const silk = fs.readFileSync(path.join(WEB, 'examples', 'silkworm-diets.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
  assert.deepEqual(plain(await Adapter.analyse(A, { groups: silk.map(r => r[1]), values: silk.map(r => r[2]) })), before.find(x => x.analyse === 'default').adapter);
});

/* fixture renewed in Part B step 8 (5 Dec 2026), approved change: Daniel, 5 Dec 2026, "Figure and Table numbering"
   (design/raw/2026-12-05-daniel-yes-start-part-b-...). The only differences from the earlier fixture are "Table n." above each
   results table and the closing "See Figure(s) ..., and Table(s) ...." of the first results paragraph (checked by stripping
   those and comparing node for node: 0 differences in 12 reports). Renewed again for review fix 5: Copy now carries the same
   numbers and citation (the copied text alone changed, by those lines only). */
/* renewed again in the polish job (5 Dec 2026), approved changes, Daniel 5 Dec 2026 (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...):
   "If no sealed plan exists, remove the Plan text completely and start directly with Methods" and "in generated reports and legends write the full
   italicised binomial on first mention". Checked by script: the only differences in the 12 reports are the Plan section gone, "(Bombyx mori)" in italic
   after "silkworm larvae" in each legend, and the report's species record (latin, who). */
/* renewed again in job report-figures (5 Dec 2026), approved changes, Daniel 5 Dec 2026 (design/raw/2026-12-05-daniel-polish-screenshots-review-*):
   "effect sizes always go in when they're there", "wrap the text of the headers", "The results should be written under the methods". Checked by
   script: the differences are Table 2 (difference, Hedges' g, P by measure), the wrapped headers, Hedges' g in the Results words and its closing
   sentence, the Results text before the tables (screen, Print, Word) and the figure (its panels 70 mm high, were 52: at 52 mm the y titles wrapped and
   every number shrank to 7 pt); the main snapshot differs only by each Welch pair's standardised (g). */
test('the report of each test is what main wrote: the writer\'s report and SI, the screen, the A4 print pages, the Word blocks and the copied text, node for node', async () => {
  const before = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'result-registry-main-report.json'), 'utf8')), now = plain(await reportSnapshot());
  if (process.env.UPDATE_FIXTURES) fs.writeFileSync(path.join(here, 'fixtures', 'result-registry-main-report.json'), JSON.stringify(now, null, 1) + '\n');
  assert.equal(now.length, before.length);
  for (let i = 0; i < now.length; i++) assert.deepEqual(now[i], before[i], JSON.stringify([before[i].test, before[i].control, before[i].groups]));
});

/* results-r-1 round 2 (29 Nov 2026): the shared P words; a P of 0 or below (an engine that underflows) is the floor bound, never "0.0 × 10⁰" */
test('the shared P words: powers of ten, the floor as a bound, P of 0 or below as the floor, and the shared bound and noEmpty', () => {
  const R = createRequire(import.meta.url)('../source/web/families/registry.js'), NB = ' ';
  /* job figure-words (6 Dec 2026), Daniel 5 Dec 2026: "you can give the < 0.001 in the main and the actual number in brackets": text() is the
     sentence form, cell() the table form, exact() the value itself (the old text()) */
  assert.equal(R.P.exact(9.1e-8, '9.1e-8'), `9.1${NB}×${NB}10⁻⁸`);
  assert.equal(R.P.text(9.1e-8, '9.1e-8'), `<${NB}0.001 (9.1${NB}×${NB}10⁻⁸)`);
  assert.equal(R.P.cell(9.1e-8, '9.1e-8'), `<${NB}0.001`);
  assert.equal(R.P.text(0.012, '0.012'), '0.012');
  for (const [p, sh, b] of [[3e-19, '1e-15', true], [1e-16, '1e-15', undefined], [0, null, false], [0, '0', false], [-1e-20, '', false]]) assert.equal(R.P.exact(p, sh, b), `<${NB}1${NB}×${NB}10⁻¹⁵`, String(p));
  assert.doesNotMatch(R.P.text(0), /10⁰/);
  assert.equal(R.P.bound(`P${NB}=${NB}<${NB}1`), `P${NB}<${NB}1`);
  assert.equal(R.P.bound('P = < 0.001'), 'P < 0.001');
  assert.equal(R.noEmpty('Mean ()'), 'Mean');
  assert.equal(R.noEmpty('A − B ( ) here'), 'A − B here');
  assert.equal(R.noEmpty('Mean (g)'), 'Mean (g)');
});
