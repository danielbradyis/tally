// refs-now (28 Nov 2026): a case file written by hand stands beside the cases read from the proof tests; before, it replaced
// them and a row with several parts lost its parts. Each part is judged from both sources; a failure in either stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeReports } from '../../make-test-reports.mjs';

const root = mkdtempSync(join(tmpdir(), 'tally-reports-beside-'));
const put = (p, text) => { mkdirSync(join(root, p, '..'), { recursive: true }); writeFileSync(join(root, p), text); };
put('docs/STATS-LIST.md', ['| id | statistic | state | proof |', '|---|---|---|---|',
  '| 1.1 | Alpha mean, beta slope | done | engine/x/test/a.test.mjs |', '| 1.2 | Gamma mean, delta slope | done | engine/x/test/a.test.mjs |', '| 1.3 | Eps mean, zeta slope | done | engine/x/test/a.test.mjs |', ''].join('\n'));
put('tools/test-reports/selectors.json', JSON.stringify({ '1.1': { match: 'mean', parts: { 'Alpha mean': 'mean', 'beta slope': 'slope' } }, '1.2': { match: 'mean', parts: { 'Gamma mean': 'mean', 'delta slope': 'slope' } }, '1.3': { match: 'mean', parts: { 'Eps mean': 'mean', 'zeta slope': 'slope' } } }));
put('engine/x/calc.mjs', 'export const mean = x => ({ mean: x.reduce((s, v) => s + v, 0) / x.length });\nexport const slope = () => ({ slope: 2.5 });\n');
put('engine/x/test/refs.json', JSON.stringify({ made_by: 'refs.R, R 4.3.3', cases: [{ id: 'x.mean', fn: 'mean', args: { x: [1, 1, 2] }, expect: { third: 0.3333333333333333 }, tol: { rel: 1e-9, abs: 1e-12 }, source: 'R 4.3.3, mean(x)' }] }));
put('engine/x/test/a.test.mjs', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\nconst near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);\nconst c = JSON.parse(readFileSync(new URL('./refs.json', import.meta.url), 'utf8')).cases[0];\ntest('mean as R', () => { near(1 / 3, c.expect.third, c.tol, 'third'); });\n");
const hand = (id, name, value) => JSON.stringify({ format: 'tally-reference-cases/1', statistic: { id, name }, cases: [{ id: 'hand.slope.1', method: 'slope', data: [1], reference: { kind: 'R', tool: 'R', version: 'R 4.3.3', call: 'coef(lm(y ~ x))[2]' }, expected: [{ name: 'b', value, tolerance: { rel: 1e-12 } }], test: { file: 'engine/x/test/a.test.mjs' }, obtain: { by: 'engine-call', module: 'engine/x/calc.mjs', fn: 'slope', args: [], read: { b: 'slope' } } }] });
put('engine/reference/cases-by-hand/1.1.json', hand('1.1', 'Alpha mean, beta slope', 2.5));
put('engine/reference/cases-by-hand/1.3.json', hand('1.3', 'Eps mean, zeta slope', 2.7));
const run = await makeReports({ root, quiet: true, date: '2026-11-28', commit: 'abc1234', jobs: 1 });
const page = id => readFileSync(join(root, 'docs/test-reports', id.replace('.', '-') + '.md'), 'utf8');

test('a hand-written case fills the part the proof tests leave open: the row passes, both sources are shown and counted', () => {
  const s = run.summary['1.1'];
  assert.equal(s.result, 'PASS'); assert.equal(s.cases, 2); assert.equal(s.values, 2);
  assert.deepEqual(s.parts.map(p => [p.name, p.result, p.cases]), [['Alpha mean', 'PASS', 1], ['beta slope', 'PASS', 1]]);
  const p = page('1.1');
  assert.ok(p.includes('## hand.slope.1')); assert.ok(p.includes('## x.mean'));
  assert.ok(p.includes('cases-by-hand/1.1.json) (written by hand) and [engine/reference/cases/1.1.json]'));
  assert.ok(existsSync(join(root, 'engine/reference/cases/1.1.json')), 'the cases read from the tests are still written');
});
test('without a hand-written file the open part stays open: pass in part', () => {
  const s = run.summary['1.2'];
  assert.equal(s.result, 'PASS IN PART'); assert.equal(s.parts[1].result, 'NO OUTSIDE REFERENCE FOUND');
});
test('a hand-written case that disagrees fails its part and the row, whatever the proof tests show', () => {
  const s = run.summary['1.3'];
  assert.equal(s.result, 'FAIL'); assert.equal(s.parts[1].result, 'FAIL'); assert.equal(s.parts[0].result, 'PASS');
});
