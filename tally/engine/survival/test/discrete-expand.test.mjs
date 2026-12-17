// discrete.mjs step S1: person-period expansion and life table (STATS-LIST 24.4). The reference expansion
// and life table are made independently in make-discrete-refs.py (discrete-sm.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDiscrete } from '../discrete.mjs';

const ref = JSON.parse(readFileSync(new URL('./discrete-sm.json', import.meta.url), 'utf8'));
const dt = createDiscrete({ dist: await loadDist() });
const asInput = (d) => (d.long ? { id: d.long.id, period: d.long.period, event: d.long.event, x: { z: d.long.z, x: d.long.x } } : d);

for (const name of Object.keys(ref.data)) {
  test(`expand ${name}: rows = sum of periods at risk; life table as the Python expansion`, () => {
    const d = asInput(ref.data[name]), E = dt.expand(d);
    assert.equal(E.ok, true, E.reason);
    assert.equal(E.personPeriods, ref.personPeriods[name]);
    if (!d.id) assert.equal(E.personPeriods, d.time.reduce((s, t) => s + t, 0), 'sum of periods at risk');
    assert.equal(E.lifeTable.length, ref.lifeTable[name].length);
    E.lifeTable.forEach((L, j) => {
      const R = ref.lifeTable[name][j];
      assert.deepEqual([L.period, L.atRisk, L.events], [R.period, R.atRisk, R.events]);
      assert.equal(L.hazard, R.hazard);
    });
    // every subject ends once: censored + events = subjects
    assert.equal(E.lifeTable.reduce((s, L) => s + L.censored + L.events, 0), E.subjects);
    assert.equal(E.events, E.lifeTable.reduce((s, L) => s + L.events, 0));
  });
}

test('expand subject form: rows, y only in the event period, censored at risk in its last period', () => {
  const E = dt.expand({ time: [2, 3, 1], event: [1, 0, 1], x: { a: [5, 6, 7] } });
  assert.deepEqual(E.rows.id, [0, 0, 1, 1, 1, 2]);
  assert.deepEqual(E.rows.period, [1, 2, 1, 2, 3, 1]);
  assert.deepEqual(E.rows.y, [0, 1, 0, 0, 0, 1]);
  assert.deepEqual(E.rows.x.a, [5, 5, 6, 6, 6, 7]);
  assert.deepEqual(E.lifeTable.map((L) => [L.atRisk, L.events, L.censored]), [[3, 1, 0], [2, 1, 0], [1, 0, 1]]);
  assert.equal(E.subjects, 3);
});

test('expand long form: rows in any order are sorted; late entry starts the life table later', () => {
  const E = dt.expand({ id: ['b', 'a', 'b', 'a', 'a'], period: [3, 2, 2, 4, 3], event: [1, 0, 0, 0, 0], x: { z: [1, 2, 3, 4, 5] } });
  assert.equal(E.ok, true);
  assert.deepEqual(E.rows.id, [0, 0, 1, 1, 1]);
  assert.deepEqual(E.rows.period, [2, 3, 2, 3, 4]);
  assert.deepEqual(E.rows.x.z, [3, 1, 2, 5, 4]);
  assert.equal(E.firstPeriod, 2);
  assert.deepEqual(E.lifeTable.map((L) => [L.period, L.atRisk, L.events, L.censored]), [[2, 2, 0, 0], [3, 2, 1, 0], [4, 1, 0, 1]]);
});
