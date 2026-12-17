// The reference-case format (engine/reference/README.md): a sound file passes, every broken part is named.
// Run: node --test engine/reference/test/case-format.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { check, checkTolerance, within, FORMAT } from '../case-format.mjs';

const good = () => ({
  format: FORMAT, statistic: { id: '1.9', name: 'Levene' },
  cases: [{
    id: 'B1.levene.1', method: 'Levene about the mean', data: { groups: [[4.1, 5.2], [7.2, 9.9]] },
    reference: { kind: 'R', tool: 'R, car', version: '4.3.3', call: 'car::leveneTest(center = mean)', storedIn: 'engine/results/test/refs-batch1.json', at: '/cases/0' },
    expected: [{ name: 'F', value: 6.788963214483718, tolerance: { rel: 1e-8, abs: 1e-12 } }],
    test: { file: 'engine/results/test/spread.test.mjs', line: 18 }, obtain: { by: 'test-run' },
  }],
});
const broken = (change, words) => { const f = good(); change(f); const p = check(f); assert.ok(p.some(m => m.includes(words)), `${words} not in ${JSON.stringify(p)}`); };

test('a sound file has no problems', () => { assert.deepEqual(check(good()), []); });
test('not an object, wrong format, missing statistic', () => {
  assert.deepEqual(check(null), ['the file is not a JSON object']); assert.deepEqual(check([]), ['the file is not a JSON object']);
  broken(f => { f.format = 'x'; }, 'format must be');
  broken(f => { delete f.statistic; }, 'statistic is missing');
  broken(f => { f.statistic.id = 'levene'; }, 'statistic.id must be');
  broken(f => { f.statistic.name = ' '; }, 'statistic.name');
  broken(f => { f.cases = {}; }, 'cases must be a list');
});
test('an id that STATS-LIST does not have is refused when the list is given', () => {
  assert.deepEqual(check(good(), { knownIds: new Set(['1.9']) }), []);
  assert.ok(check(good(), { knownIds: new Set(['2.1']) })[0].includes('not in STATS-LIST'));
});
test('every part of a case is needed', () => {
  broken(f => { delete f.cases[0].id; }, 'id is missing');
  broken(f => { f.cases.push(structuredClone(f.cases[0])); }, 'id is used twice');
  broken(f => { delete f.cases[0].method; }, 'method is missing');
  broken(f => { delete f.cases[0].data; }, 'data is missing');
  broken(f => { f.cases[0].data = { storedIn: '../x.json' }; }, 'data.storedIn');
  broken(f => { delete f.cases[0].reference; }, 'reference is missing');
  broken(f => { f.cases[0].reference.kind = 'Tally'; }, 'reference.kind');
  broken(f => { f.cases[0].reference.kind = 'hand calculation'; }, 'reference.kind');
  broken(f => { f.cases[0].reference.tool = ''; }, 'reference.tool');
  broken(f => { delete f.cases[0].reference.version; }, 'reference.version');
  broken(f => { delete f.cases[0].reference.call; }, 'reference.call');
  broken(f => { f.cases[0].reference.storedIn = '/etc/passwd'; }, 'reference.storedIn');
  broken(f => { f.cases[0].expected = []; }, 'at least one value');
  broken(f => { f.cases[0].expected[0].value = '6.7'; }, 'finite number');
  broken(f => { f.cases[0].expected[0].value = NaN; }, 'finite number');
  broken(f => { delete f.cases[0].expected[0].name; }, 'name is missing');
  broken(f => { f.cases[0].expected.push(structuredClone(f.cases[0].expected[0])); }, 'used twice');
  broken(f => { delete f.cases[0].test; }, 'test.file');
  broken(f => { f.cases[0].test.file = '..\\x'; }, 'test.file');
  broken(f => { f.cases[0].test.line = 0; }, 'test.line');
  broken(f => { f.cases[0].obtain = { by: 'guess' }; }, 'obtain.by');
});
test('tolerance: at least one part, never negative, no unknown part', () => {
  assert.deepEqual(checkTolerance({ rel: 1e-9 }, 't'), []); assert.deepEqual(checkTolerance({ asTested: 1e-6 }, 't'), []); assert.deepEqual(checkTolerance({ statedIn: 'a.test.mjs:4' }, 't'), []);
  assert.equal(checkTolerance(undefined, 't').length, 1); assert.equal(checkTolerance({}, 't').length, 1);
  assert.equal(checkTolerance({ rel: -1 }, 't').length, 1); assert.equal(checkTolerance({ rel: Infinity }, 't').length, 1); assert.equal(checkTolerance({ rel: 1e-9, loose: true }, 't').length, 1);
});
test('within: abs + rel x expected; a missing or non-finite number is never inside; asTested alone is not judged', () => {
  assert.equal(within(1.0000000001, 1, { rel: 1e-9 }), true); assert.equal(within(1.00001, 1, { rel: 1e-9 }), false);
  assert.equal(within(1e-13, 0, { rel: 1e-9, abs: 1e-12 }), true); assert.equal(within(1e-11, 0, { rel: 1e-9, abs: 1e-12 }), false);
  assert.equal(within(NaN, 1, { rel: 1 }), false); assert.equal(within(undefined, 1, { rel: 1 }), false); assert.equal(within(1, 1, { asTested: 1e-9 }), null);
});
test('engine-call: only an engine module, a function, a list of arguments and a place to read each value', () => {
  const call = o => { const f = good(); f.cases[0].obtain = { by: 'engine-call', module: 'engine/results/results.mjs', load: true, fn: 'levene', args: [[]], read: { F: 'test.value' }, ...o }; return check(f); };
  assert.deepEqual(call({}), []);
  assert.ok(call({ module: 'tools/x.mjs' })[0].includes('obtain.module')); assert.ok(call({ module: 'engine/../../x.mjs' })[0].includes('obtain.module'));
  assert.ok(call({ fn: '' })[0].includes('obtain.fn')); assert.ok(call({ args: {} })[0].includes('obtain.args')); assert.ok(call({ read: {} })[0].includes('no entry for "F"'));
});

// every stored reference-case file is sound and is named after its statistic
import { readdirSync, readFileSync, existsSync } from 'node:fs';
for (const dir of ['../cases/', '../cases-by-hand/']) {
  const at = new URL(dir, import.meta.url);
  test(`every file in ${dir} passes the check`, () => {
    if (!existsSync(at)) return;
    const files = readdirSync(at).filter(f => f.endsWith('.json'));
    for (const f of files) {
      const file = JSON.parse(readFileSync(new URL(f, at), 'utf8'));
      assert.deepEqual(check(file), [], f); assert.equal(file.statistic.id + '.json', f);
    }
  });
}

// engine-fix-1 job F (item 11 of tally/docs/jobs/engine-confirm-1/CONFIRM.md), added before the fix. JSON 1e999 parses to
// Infinity: with relFloor Infinity the allowed distance is infinite (1e6 "within" 2.5) or NaN (0 x Infinity: an exact
// match fails). A tolerance must be finite; rel and abs of Infinity were already refused.
test('relFloor must be finite (JSON 1e999 is Infinity)', () => {
  const t = JSON.parse('{"rel": 1e-9, "relFloor": 1e999}');
  assert.equal(t.relFloor, Infinity);
  assert.ok(checkTolerance(t, 'case').some(m => m.includes('relFloor')), 'relFloor Infinity is a problem');
  assert.ok(checkTolerance(JSON.parse('{"rel": 0, "abs": 0, "relFloor": 1e999}'), 'case').some(m => m.includes('relFloor')));
  broken(f => { f.cases[0].expected[0].tolerance = { rel: 1e-8, relFloor: Infinity }; }, 'relFloor');
  assert.deepEqual(checkTolerance({ rel: 1e-9, relFloor: 1 }, 'case'), []); // a finite floor is still sound
  assert.equal(within(1e6, 2.5, { rel: 1e-9, relFloor: 1 }), false);
  assert.equal(within(2.5, 2.5, { rel: 0, abs: 0, relFloor: 1 }), true);
});
