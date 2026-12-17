// Goodman-Bacon decomposition against an independent NumPy regression check (make-bacon-refs.py), and the
// weights identity: the weighted sum of the 2 x 2 estimates is the two-way coefficient.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, close } from './ref.mjs';
const refs = JSON.parse(readFileSync(new URL('./bacon-refs.json', import.meta.url), 'utf8')).cases;

test('weights sum to 1, weighted sum is the two-way coefficient (1e-9), every 2 x 2 estimate equals its own regression', () => {
  for (const [k, c] of refs.entries()) {
    const gb = did.goodmanBacon(c);
    assert.equal(gb.ok, true, 'case ' + k);
    assert.ok(close(gb.comparisons.reduce((s, x) => s + x.weight, 0), 1, 1e-12), 'weights sum, case ' + k);
    assert.ok(close(gb.coefficient, c.twfe, 1e-9), `case ${k}: decomposition ${gb.coefficient} vs OLS ${c.twfe}`);
    assert.ok(close(gb.twfe, c.twfe, 1e-9), `case ${k}: demeaning ${gb.twfe} vs OLS ${c.twfe}`);
    for (const s of c.subs) {
      const m = gb.comparisons.find((x) => (x.type === s.type || (x.type === 'later-vs-always-treated' && s.type === 'later-vs-earlier')) && x.treated === s.treated && x.control === s.control);
      assert.ok(m, `case ${k}: missing ${s.type} ${s.treated} ${s.control}`);
      assert.ok(close(m.estimate, s.estimate, 1e-9), `case ${k} ${s.type} ${s.treated}/${s.control}: ${m.estimate} vs ${s.estimate}`);
    }
    // Comparisons with zero weight (always-treated cohort) are the only ones allowed beyond the regression list.
    const listed = new Set(c.subs.map((s) => s.type + s.treated + s.control)); listed.add('later-vs-always-treated' + 0);
    for (const x of gb.comparisons) if (!listed.has(x.type.replace('later-vs-always-treated', 'later-vs-earlier') + x.treated + x.control)) assert.ok(Math.abs(x.weight) < 1e-12, `case ${k}: unexpected ${x.type}`);
  }
});
test('negative weights are not hidden: later-vs-earlier comparisons are reported separately', () => {
  const gb = did.goodmanBacon(refs[0]);
  assert.ok(gb.byType['later-vs-earlier'].weight > 0);
  assert.match(gb.note, /not the result/);
});
test('deliberate error: a wrong weight breaks the identity', () => {
  const gb = did.goodmanBacon(refs[0]);
  const bad = gb.comparisons.map((x) => (x.type === 'later-vs-earlier' ? x.weight * 2 : x.weight));
  const tot = bad.reduce((s, v) => s + v, 0);
  const wrong = gb.comparisons.reduce((s, x, i) => s + (bad[i] / tot) * x.estimate, 0);
  assert.ok(!close(wrong, refs[0].twfe, 1e-9));
});
test('refusals: one timing, no treated, unbalanced', () => {
  const c = refs[1];
  assert.equal(did.goodmanBacon({ ...c, g: c.g.map(() => 3) }).reason, 'no-variation');
  assert.equal(did.goodmanBacon({ ...c, g: c.g.map(() => 0) }).reason, 'no-treated');
  assert.equal(did.goodmanBacon({ id: c.id.slice(1), t: c.t.slice(1), g: c.g.slice(1), y: c.y.slice(1) }).reason, 'unbalanced-panel');
});
test('gapped periods, a first-treated period between periods, and bad input (review round 1)', () => {
  const rows = []; let id = 0;
  for (const [g, m] of [[2003, 5], [2005, 4], [0, 6]]) for (let k = 0; k < m; k++) { id++; for (const [i, t] of [2000, 2002, 2004, 2006].entries()) rows.push([id, t, g, id * 0.1 + i + ((g > 0 && t >= g) ? 2 : 0) + ((id * 7 + i * 3) % 5) * 0.1]); }
  const d = { id: rows.map((r) => r[0]), t: rows.map((r) => r[1]), g: rows.map((r) => r[2]), y: rows.map((r) => r[3]) };
  const gb = did.goodmanBacon(d);
  assert.equal(gb.ok, true);
  assert.ok(close(gb.coefficient, gb.twfe, 1e-9) && Number.isFinite(gb.coefficient));
  assert.equal(did.goodmanBacon({ ...d, t: d.t.map(String) }).reason, 'bad-time');
  assert.equal(did.goodmanBacon(null).reason, 'bad-input');
  assert.equal(did.goodmanBacon({ t: d.t, g: d.g, y: d.y }).reason, 'bad-input');
});
test('cohorts first treated inside the same gap are one timing group (review round 2)', () => {
  const rows = []; let id = 0;
  for (const [g, m] of [[2003, 5], [2004, 4], [0, 6]]) for (let k = 0; k < m; k++) { id++; for (const [i, t] of [2000, 2002, 2004, 2006].entries()) rows.push([id, t, g, id * 0.1 + i + ((g > 0 && t >= g) ? 2 : 0) + ((id * 7 + i * 3) % 5) * 0.1]); }
  const d = { id: rows.map((r) => r[0]), t: rows.map((r) => r[1]), g: rows.map((r) => r[2]), y: rows.map((r) => r[3]) };
  const gb = did.goodmanBacon(d);
  assert.equal(gb.ok, true);
  assert.ok(Number.isFinite(gb.coefficient) && close(gb.coefficient, gb.twfe, 1e-9));
  assert.ok(close(gb.twfe, 1.9722222222222197, 1e-9)); // NumPy two-way regression on these rows
  assert.deepEqual(gb.comparisons.map((c) => c.type + c.treated), ['treated-vs-never2004']);
});
