// The per-test report tool: the reading parts one by one, then a whole run on a small made-up program folder.
// Run: node --test tools/test-reports/test/make-test-reports.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { findHelpers, findInlineDiffs, instrument, readParams } from '../instrument.mjs';
import { parseStatsList, proofFiles, distinctive, pairsOf, toleranceOf, classifyTool, indexLiterals, toolNearLine, titleAt, caseRoot, checksForRow, keywords, buildCaseFile, caseFileText, referenceLabel } from '../lib.mjs';
import { check } from '../../../engine/reference/case-format.mjs';
import { makeReports } from '../../make-test-reports.mjs';

test('STATS-LIST rows: id, name, state, proof; other lines ignored', () => {
  const rows = parseStatsList('| id | statistic | state | proof |\n|---|---|---|---|\n| 2.1 | Welch t | done | engine/a/test/a.test.mjs; named unit |\n| 2.2 | Other | not done |  |\n| done | 243 |\n');
  assert.deepEqual(rows, [{ id: '2.1', name: 'Welch t', state: 'done', proof: 'engine/a/test/a.test.mjs; named unit' }, { id: '2.2', name: 'Other', state: 'not done', proof: '' }]);
});
test('STATS-LIST rows with a fifth ids column: the proof stays the proof', () => {
  const rows = parseStatsList('| 2.1 | Welch t | done | engine/a/test/a.test.mjs | `welch`, `welch_t` |\n| 2.2 | Other | not done |  |  |\n');
  assert.deepEqual(rows.map(r => [r.id, r.proof]), [['2.1', 'engine/a/test/a.test.mjs'], ['2.2', '']]);
});
test('proof files: a full path, a bare name found once, a name two files share settled by the folder, a missing name', () => {
  const all = ['engine/a/test/a.test.mjs', 'engine/a/test/robust.test.mjs', 'engine/b/test/robust.test.mjs', 'engine/b/test/only.test.mjs'];
  assert.deepEqual(proofFiles('engine/a/test/a.test.mjs, only.test.mjs, robust.test.mjs, gone.test.mjs', all), { found: ['engine/a/test/a.test.mjs', 'engine/b/test/only.test.mjs'], notFound: ['robust.test.mjs (2 files have this name)', 'gone.test.mjs'] });
  assert.deepEqual(proofFiles('engine/a/test/a.test.mjs, robust.test.mjs', all).found, ['engine/a/test/a.test.mjs', 'engine/a/test/robust.test.mjs']);
  assert.deepEqual(proofFiles('engine/results/tables.mjs', all), { found: [], notFound: [] });
});
test('a number identifies a stored answer only when it is not whole and has five digits or more', () => {
  for (const v of [6.788963214483718, 0.0095773, -1.2345, 1.5e-7 * 1.23456]) assert.equal(distinctive(v), true, String(v));
  for (const v of [2, 0.05, 0.5, 13, 0.001, 1e-9, NaN, Infinity, '1.23456']) assert.equal(distinctive(v), false, String(v));
});
test('helpers are found whatever their shape, and wrapping keeps every line where it was', () => {
  const src = ["import assert from 'node:assert/strict';", 'const a = 1, near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`), b = 2;',
    'const rel = (got, ref) => Math.abs(got - ref) / Math.abs(ref);', 'function close(got, want, what, tol = 1e-8) {', '  if (!(Math.abs(got - want) <= tol)) throw new Error(what);', '}',
    'const sound = (r, what) => { assert.ok(r, what); };', "const text = 'const fake = (a, b) => Math.abs(a - b)'; // const fake2 = (a, b) => Math.abs(a - b)",
    'const one = (x) => Math.abs(x);', 'const split = (s, t) => s.split(/[,;)]/).length + Math.abs(t);', 'export function misses(out, expect, tol) { return Math.abs(out.a - expect.a) <= tol; }'].join('\n');
  const helpers = findHelpers(src);
  assert.deepEqual(helpers.map(h => h.name), ['near', 'rel', 'close', 'split', 'misses']);
  assert.deepEqual(helpers[2].params, [{ name: 'got' }, { name: 'want' }, { name: 'what' }, { name: 'tol', default: 1e-8 }]);
  const out = instrument(src, helpers);
  assert.equal(out.split('\n').length, src.split('\n').length);
  for (const i of [0, 4, 6, 7, 8]) assert.equal(out.split('\n')[i], src.split('\n')[i]);
  assert.ok(out.includes(', b = 2;'));
  assert.equal(readParams('{ a, b }, c'), null); assert.deepEqual(readParams(''), []);
});
test('Math.abs(a - b) written into a test is found in its plain shape only, outside helpers and strings', () => {
  const src = ['const near = (got, want) => Math.abs(got - want) < 1;', 'assert.ok(Math.abs(out.ci[i] - c.ci[i]) <= 2e-4, `ci ${Math.abs(1 - 2)}`);', 'assert.ok(Math.abs(mc.count / 99999 - exact) < 4 * se);',
    'const a = Math.abs(x), b = Math.abs(p - q - r), c = Math.abs(p + q), d = Math.abs(f(u - v)), e = Math.abs(-w - 1e-9), g = Math.abs(k ? m - n : 0);', "const s = 'Math.abs(a - b)';"].join('\n');
  const helpers = findHelpers(src), diffs = findInlineDiffs(src, helpers);
  assert.deepEqual(diffs.map(d => [d.a, d.b]), [['out.ci[i]', 'c.ci[i]'], ['mc.count / 99999', 'exact'], ['-w', '1e-9']]);
  const out = instrument(src, helpers, diffs);
  assert.equal(out.split('\n').length, 5); assert.ok(out.includes('globalThis.__tallyEvidence.cmp((mc.count / 99999), (exact), (4 * se), true)')); assert.deepEqual(diffs.map(d => d.kind), ['cmp', 'cmp', 'diff']); assert.equal(out.split('\n')[4], src.split('\n')[4]);
});
test('a recorded call gives its pairs: got and want by name, in either order, through lists and dotted keys', () => {
  const P = (...n) => n.map(name => (typeof name === 'string' ? { name } : name));
  assert.deepEqual(pairsOf({ params: P('got', 'want', 'tol', 'what'), args: [1.5, 1.25, { rel: 1e-9, abs: 1e-12 }, 'F'] }), [{ label: 'F', path: '', got: 1.5, want: 1.25, tol: { asTested: 1e-9 } }]);
  assert.deepEqual(pairsOf({ params: P('label', 'got', 'want', { name: 'rel', default: 1e-8 }), args: ['p', 0.5, 0.25] }), [{ label: 'p', path: '', got: 0.5, want: 0.25, tol: { asTested: 1e-8 } }]);
  assert.deepEqual(pairsOf({ params: P('out', 'expect', 'tol'), args: [{ f: { ci: [1, 2] }, p: 0.5 }, { 'f.ci.0': 1.5, p: 0.75, gone: 3 }, 1e-9] }).map(p => [p.path, p.got, p.want]), [['f.ci.0', 1, 1.5], ['p', 0.5, 0.75]]);
  assert.deepEqual(pairsOf({ params: P('a', 'b'), args: [[1, 2], [1.5, 2.5]] }).map(p => [p.got, p.want]), [[1, 1.5], [2, 2.5]]);
  assert.deepEqual(pairsOf({ params: P('id', 'got'), args: ['x', 1.5] }), []);
  assert.deepEqual(toleranceOf(P('got', 'want', 'tol'), [1, 2, 1e-6]), { asTested: 1e-6 }); assert.deepEqual(toleranceOf(P('got', 'want', 'what'), [1, 2, 'x']), {});
});
test('an outside tool is named only by a text that names one', () => {
  assert.deepEqual(classifyTool('R 4.3.3, car::leveneTest(center = mean), car 3.1.2'), { kind: 'R', tool: 'R, car', version: 'R 4.3.3, car 3.1.2' });
  assert.deepEqual(classifyTool('SciPy 1.18.1, statsmodels 0.15.0'), { kind: 'SciPy', tool: 'SciPy, statsmodels', version: 'SciPy 1.18.1, statsmodels 0.15.0' });
  assert.ok(classifyTool('NumPy 2.5.5; SciPy 1.18.1; statsmodels 0.15.0').version.includes('SciPy 1.18.1'));
  assert.equal(classifyTool('scipy.stats.ttest_ind(a, b)').kind, 'SciPy'); assert.equal(classifyTool('stats::bartlett.test(x)').kind, 'R'); assert.equal(classifyTool('statsmodels 0.15.0 GLM').kind, 'Python');
  assert.equal(classifyTool('Oscail NumPy and SciPy code (analytic Jacobian) | SciPy 1.18.1').kind, 'independent code'); assert.equal(classifyTool('NumPy 2.5.5 (formula coded here): REML by Fisher scoring').kind, 'independent code');
  assert.equal(classifyTool('NIST StRD Norris').kind, 'NIST'); assert.equal(classifyTool('G*Power 3.1').kind, 'other software');
  for (const t of ['', 'hand calculation from the formula', 'constructed, fixed numbers', 'Rules that always hold', 'made by this test', 'Tally 0.1.0']) assert.equal(classifyTool(t), null, t);
});
test('numbers typed into a test: where they are, what the comments say, which test they are in', () => {
  const src = ['// Checks against R 4.3.3 (t.test).', "import test from 'node:test';", "test('first: no tool here', () => {", '  near(r.t, 2.345678);', '});', '// scipy.stats.mannwhitneyu(a, b)', "test('second', () => {", '  near(r.u, 0.123456);', '});'].join('\n');
  const lit = indexLiterals(src);
  assert.equal(lit.get(2.345678), 4); assert.equal(lit.get(0.123456), 8); assert.equal(lit.has(4.3), false);
  assert.equal(toolNearLine(src, 8).kind, 'SciPy'); assert.equal(toolNearLine(src, 8).where, 'comment at line 6');
  assert.equal(toolNearLine(src, 4).kind, 'R'); assert.equal(toolNearLine(src, 4).where, 'comment at line 1');
  assert.equal(toolNearLine('const a = 1;\nnear(x, 2.345678);', 2), null);
  assert.equal(titleAt(src, 8), 'second'); assert.equal(titleAt(src, 4), 'first: no tool here');
  assert.equal(titleAt("const m = new Map(cases.filter(c => re.test(c.id)).map(c => [c.id, c]));\nnear(1, 2);", 2), ''); assert.equal(titleAt("for (const id of ids) test(id + ': Levene as car', () => {\n near(1, 2);", 2), 'Levene as car');
});
test('the case a stored number belongs to: the object with an id, else the first steps', () => {
  const j = { cases: [{ id: 'A.1', expect: { F: 1.23456 } }], welch: { t: 2.34567 }, list: [[1.23457]] };
  assert.equal(caseRoot(j, ['cases', '0', 'expect', 'F']).id, 'A.1'); assert.equal(caseRoot(j, ['welch', 't']).id, 'welch'); assert.equal(caseRoot(j, ['list', '0', '0']).id, 'list.0');
  const deep = { cases: { seasonal: [{ name: 'monthly', expect: { tau: 0.123456 } }] }, sets: [{ name: 'a', fit: { coef: [1.234567] } }] };
  assert.equal(caseRoot(deep, ['cases', 'seasonal', '0', 'expect', 'tau']).id, 'cases.seasonal.0'); assert.equal(caseRoot(deep, ['sets', '0', 'fit', 'coef', '0']).id, 'sets.0');
});
test("which of a file's checks belong to a statistic: by the case's own id or fn only (changed after the review of 28 Nov)", () => {
  const c = (caseId, title = '', fn = '') => ({ caseId, method: '', fn, call: '', label: '', title });
  const all = [c('2.1.a'), c('2.10.a'), c('welch_fly'), c('student', 'Student t against SciPy'), c('other', 'Welch t in the title only'), c('cases.3', '', 'welchT')];
  assert.deepEqual(checksForRow({ id: '2.1', name: 'Welch t' }, all, 5).checks.map(x => x.caseId), ['2.1.a']);
  assert.deepEqual(checksForRow({ id: '9.9', name: 'Welch t' }, all, 5).checks.map(x => x.caseId), ['welch_fly', 'cases.3']);
  assert.deepEqual(checksForRow({ id: '9.9', name: 'Welch t' }, all, 1).checks.map(x => x.caseId), ['welch_fly', 'cases.3']);
  assert.deepEqual(checksForRow({ id: '9.9', name: 'One-sample t' }, all, 5).checks, []);
  assert.deepEqual(checksForRow({ id: '9.9', name: 'x' }, all, 5, { match: '^stud|other' }).checks.map(x => x.caseId), ['student', 'other']);
  assert.deepEqual(checksForRow({ id: '9.9', name: 'Welch t' }, [{ ...c('file: welch as R'), literalLine: 4 }], 1).checks, []);
  assert.deepEqual(keywords('Mann-Whitney, probability of superiority'), ['mann', 'whitney', 'probability', 'superiority']);
});
test('a case file built from checks is sound, keeps a disagreement when it is cut short, and writes one value per line', () => {
  const mk = (i, ok = true) => ({ caseKey: 'f#A', caseId: 'A', name: 'v' + i, want: i + 0.12345, got: i + 0.12345, ok, tol: i % 2 ? { rel: 1e-9 } : {}, method: 'm', data: { storedIn: 'engine/x/refs.json', at: '/cases/0/args' }, tool: { kind: 'R', tool: 'R', version: 'R 4.3.3' }, call: 'f(x)', stored: { storedIn: 'engine/x/refs.json', at: '/cases/0' }, file: 'engine/x/test/a.test.mjs', testFile: 'engine/x/test/a.test.mjs', line: 7 });
  const checks = Array.from({ length: 100 }, (_, i) => mk(i, i !== 90));
  const built = buildCaseFile({ id: '1.1', name: 'Alpha' }, checks);
  assert.deepEqual(check(built.file), []); assert.deepEqual(built.recorded, { cases: 1, values: 100, pass: 50, handPass: 0, notJudged: 49, fail: 1, libCases: 1, handCases: 0 });
  assert.equal(built.file.cases[0].expected.length, 40); assert.ok(built.file.cases[0].expected.some(e => e.name === 'v90')); assert.equal(built.obtained[0].filter(o => o.verdict === 'FAIL').length, 1);
  assert.deepEqual(built.file.cases[0].expected[0].tolerance, { statedIn: 'engine/x/test/a.test.mjs:7' });
  const text = caseFileText(built.file); assert.deepEqual(JSON.parse(text), built.file); assert.equal(text.split('\n').filter(l => l.startsWith('    {"name"')).length, 40);
  assert.equal(referenceLabel(built.file), 'R 4.3.3');
});

// ---- a whole run -------------------------------------------------------------------------------------------------------
const root = mkdtempSync(join(tmpdir(), 'tally-reports-test-'));
const put = (p, text) => { mkdirSync(join(root, p, '..'), { recursive: true }); writeFileSync(join(root, p), text); };
put('docs/STATS-LIST.md', ['| id | statistic | state | proof |', '|---|---|---|---|',
  '| 1.1 | Alpha mean | done | engine/x/test/a.test.mjs |', '| 1.2 | Beta spread | done | engine/x/test/b.test.mjs |', '| 1.3 | Gamma slope | done | engine/x/test/c.test.mjs |',
  '| 1.4 | Delta | done | engine/x/delta.mjs |', '| 1.5 | Epsilon | not done |  |', '| 1.6 | Zeta by hand | done | engine/x/test/b.test.mjs |', '| 1.7 | Eta by hand wrong | done |  |', '| 1.8 | Theta question | done | engine/x/test/d.test.mjs |', '| 1.9 | Iota inline | done | engine/x/test/e.test.mjs |', ''].join('\n'));
put('tools/test-reports/selectors.json', JSON.stringify({ '1.3': { match: 'slope as R' }, '1.8': { match: 'a helper that answers' }, '1.9': { match: 'inline' } }));
put('engine/x/calc.mjs', 'export const mean = x => ({ ok: true, mean: x.reduce((s, v) => s + v, 0) / x.length, n: x.length });\nexport const slope = () => ({ slope: 2.5 });\nexport const load = async () => ({ mean, slope });\n');
put('engine/x/test/refs.json', JSON.stringify({ made_by: 'refs.R, R 4.3.3', cases: [{ id: '1.1.mean', fn: 'mean', args: { x: [1.25, 2.5, 4.125] }, expect: { mean: 2.625 * 1 + 0.0000001 - 0.0000001, third: 0.3333333333333333 }, tol: { rel: 1e-9, abs: 1e-12 }, source: 'R 4.3.3, mean(x)' }] }));
const HEAD = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\nimport { mean, slope } from '../calc.mjs';\nconst near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);\n";
put('engine/x/test/a.test.mjs', HEAD + "const c = JSON.parse(readFileSync(new URL('./refs.json', import.meta.url), 'utf8')).cases[0];\ntest('mean as R', () => { near(mean([1, 1, 2, 1, 1, 2]).mean, c.expect.third * 4, c.tol, 'four thirds'); near(1 / 3, c.expect.third, c.tol, 'third'); });\n");
put('engine/x/test/b.test.mjs', HEAD + "test('rules that always hold', () => { const m = mean([1.23456, 2.34567]).mean; near(mean([2.34567, 1.23456]).mean, m, { rel: 1e-12, abs: 0 }, 'order'); });\n");
put('engine/x/test/c.test.mjs', HEAD + "// R 4.3.3: coef(lm(y ~ x))[2]\ntest('slope as R', () => { near(slope().slope, 2.345678, { rel: 1e-9, abs: 0 }, 'slope'); });\n");
put('engine/x/test/d.test.mjs', HEAD.replace('assert.ok(Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`)', 'Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want)') + "// R 4.3.3: mean(x) is 1.234567 and must differ from the trimmed mean 9.876543\ntest('a helper that answers', () => { assert.ok(near(1.234567, 1.234567, { rel: 1e-9, abs: 0 })); assert.ok(!near(1.234567, 9.876543, { rel: 1e-9, abs: 0 })); assert.throws(() => strict(1.234567, 9.876543)); });\n".replace('test(', 'const strict = (got, want) => assert.ok(Math.abs(got - want) < 1e-9);\ntest('));
const hand = (id, name, value) => JSON.stringify({ format: 'tally-reference-cases/1', statistic: { id, name }, cases: [{ id: 'hand.1', method: 'mean of three', data: [1.25, 2.5, 4.125], reference: { kind: 'SciPy', tool: 'SciPy, NumPy', version: '1.18.1', call: 'numpy.mean(x)' }, expected: [{ name: 'mean', value, tolerance: { rel: 1e-12 } }], test: { file: 'engine/x/test/b.test.mjs' }, obtain: { by: 'engine-call', module: 'engine/x/calc.mjs', load: true, fn: 'mean', args: [[1.25, 2.5, 4.125]], read: { mean: 'mean' } } }] });
put('engine/x/test/e.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { mean } from '../calc.mjs';\n// scipy.stats.tmean(x) gives 2.6250001; the median 7.654321 must differ\ntest('inline', () => { const m = mean([1.25, 2.5, 4.125]).mean; assert.ok(Math.abs(m - 2.6250001) < 1e-6); assert.ok(Math.abs(m - 7.654321) > 1); });\n");
put('engine/reference/cases-by-hand/1.6.json', hand('1.6', 'Zeta by hand', 2.625));
put('engine/reference/cases-by-hand/1.7.json', hand('1.7', 'Eta by hand wrong', 2.7));
const page = id => readFileSync(join(root, 'docs/test-reports', id.replace('.', '-') + '.md'), 'utf8');
const run = await makeReports({ root, quiet: true, date: '2026-11-28', commit: 'abc1234', jobs: 2 });

test('whole run: counts; one page for each done statistic and none for the others', () => {
  assert.equal(run.done, 8); assert.equal(run.pass, 4); assert.equal(run.fail, 2); assert.equal(run.noReference, 2);
  for (const id of ['1.1', '1.2', '1.3', '1.4', '1.6', '1.7', '1.8']) assert.ok(existsSync(join(root, 'docs/test-reports', id.replace('.', '-') + '.md')), id);
  assert.equal(existsSync(join(root, 'docs/test-reports/1-5.md')), false);
});
test('whole run: a statistic that agrees with R shows expected, obtained, tolerance, the tool, its call, the data, the test and the date', () => {
  const p = page('1.1');
  assert.ok(p.startsWith('# 1.1 Alpha mean\n\n**PASS**: 1 value from 1 reference case'));
  assert.ok(p.includes('| third | 0.333333333333333 | 0.333333333333333 | 0 | rel 1e-9, abs 1e-12 | pass |'));
  assert.ok(p.includes('Reference: R. Versions: R 4.3.3. Source text: R 4.3.3, mean(x).')); assert.ok(p.includes('Data: `{"x":[1.25,2.5,4.125]}`'));
  assert.ok(p.includes('Checked 2026-11-28, Tally at commit abc1234')); assert.ok(p.includes('engine/x/test/a.test.mjs](../../engine/x/test/a.test.mjs) line 7'));
  const file = JSON.parse(readFileSync(join(root, 'engine/reference/cases/1.1.json'), 'utf8'));
  assert.deepEqual(check(file), []); assert.equal(file.cases[0].id, '1.1.mean'); assert.deepEqual(file.cases[0].expected, [{ name: 'third', value: 0.3333333333333333, tolerance: { rel: 1e-9, abs: 1e-12 } }]);
});
test('whole run: a statistic whose tests hold only their own rules is listed with the places searched, never as passed', () => {
  for (const id of ['1.2', '1.4']) { const p = page(id); assert.ok(p.includes('**NO OUTSIDE REFERENCE FOUND**'), id); assert.ok(!/\*\*PASS\*\*|\| pass \|/.test(p), id); assert.ok(p.includes('## Places searched'), id); }
  assert.ok(page('1.2').includes('1 tests run (1 passed, 0 failed)')); assert.ok(page('1.4').includes('names no test file'));
  assert.equal(existsSync(join(root, 'engine/reference/cases/1.2.json')), false);
});
test('whole run: a number that disagrees with R is a FAIL with both numbers shown', () => {
  const p = page('1.3');
  assert.ok(p.includes('**FAIL**: 1 of 1 reference values disagree')); assert.ok(p.includes('| slope | 2.345678 | 2.5 | 0.154 | rel 1e-9, abs 0 | FAIL |')); assert.ok(p.includes('coef(lm(y ~ x))[2]'));
});
test('whole run: a case written by hand runs the engine itself; a wrong expected value fails', () => {
  assert.ok(page('1.6').includes('**PASS**')); assert.ok(page('1.6').includes('| mean | 2.625 | 2.625 | 0 | rel 1e-12 | pass |')); assert.ok(page('1.6').includes('cases-by-hand/1.6.json'));
  assert.ok(page('1.7').includes('**FAIL**')); assert.ok(page('1.7').includes('| mean | 2.7 | 2.625 | 0.075 | rel 1e-12 | FAIL |'));
});
test('whole run: a helper that answers "no", or throws, where the test expects it is not a disagreement', () => {
  const p = page('1.8'); assert.ok(p.includes('**PASS**: 1 value')); assert.ok(!p.includes('9.876543 |'));
});
test('whole run: Math.abs(a - b) in a test gives a value when the numbers agree, and nothing for a "must differ" check', () => {
  const p = page('1.9'); assert.ok(p.includes('**PASS**: 1 value')); assert.ok(p.includes('| 2.6250001 | 2.625 | 1e-7 | abs 0.000001 | pass |')); assert.ok(!p.includes('7.654321 |')); assert.ok(p.includes('Reference: SciPy'));
});
test('whole run: the index counts every result and links each page; a run of some statistics keeps the others', async () => {
  const idx = readFileSync(join(root, 'docs/test-reports/README.md'), 'utf8');
  for (const l of ['| pass against a library or tool | 4 |', '| fail | 2 |', '| not judged | 0 |', '| no outside reference found | 2 |', '| total done | 8 |', '| 1.1 | [Alpha mean](1-1.md) | pass | R 4.3.3 | 1 | 1 |  |', '| 1.3 | [Gamma slope](1-3.md) | **FAIL** | R 4.3.3 | 1 |  |  |', '| 1.2 | [Beta spread](1-2.md) | no outside reference found |  |  |  |  |']) assert.ok(idx.includes(l), l);
  const again = await makeReports({ root, quiet: true, date: '2026-11-29', commit: 'abc1234', only: ['1.1'] });
  assert.equal(again.pass, 4); assert.equal(again.fail, 2); assert.equal(again.noReference, 2);
  if (!process.env.KEEP_FIXTURE) rmSync(root, { recursive: true, force: true }); else console.log('fixture kept at ' + root);
});
