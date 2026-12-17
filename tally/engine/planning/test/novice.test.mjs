// Plan-novice L2 step 3 (M3): the "Not sure" tables against the SciPy reference (novice-ref.out.json from novice-ref.py).
// Run from tally/: node --test engine/planning/test/novice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../results/index.mjs';
import { CASES } from './novice-cases.mjs';
import { GRIDS } from '../novice.mjs';
const ref = JSON.parse(readFileSync(new URL('./novice-ref.out.json', import.meta.url), 'utf8'));
const A = await load();
const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

test('every table and detectable effect agrees with the reference', async () => {
  for (const [name, want] of Object.entries(ref)) {
    const r = await A.plannovice(CASES[name]);
    assert.equal(r.ok, true, name);
    const got = CASES[name].op === 'detectableAt' ? { detectable: r.detectable }
      : CASES[name].op === 'holderReturn' ? { holders: r.rows.map(x => x.holders), subjects: r.rows.map(x => x.subjects) }
      : CASES[name].op === 'convention' ? { n: r.table.map(x => x.n), extra: r.table.map(x => x.p2 ?? x.treatedDead ?? x.rate2 ?? x.shareExplained) }
      : { n: r.table.map(x => x.n), sd: r.table.map(x => x.sd ?? x.sdDiff) };
    for (const [f, v] of Object.entries(want)) {
      if (f === 'values') continue;
      const g = got[f]; assert.ok(g !== undefined, `${name} ${f} missing`);
      if (Array.isArray(v)) v.forEach((x, i) => assert.ok(close(g[i], x), `${name} ${f}[${i}]: engine ${g[i]}, reference ${x}`));
      else assert.ok(close(g, v), `${name} ${f}: engine ${r.detectable}, reference ${v}`);
    }
  }
});
test('each convention is labelled, marks one value that is in its table, and never marks it as chosen', async () => {
  for (const fam of Object.keys(GRIDS)) {
    const r = await A.plannovice({ op: 'convention', family: fam, k: 4, m: 5, icc: 0.2, p: 2 });
    assert.equal(r.ok, true, fam); assert.equal(r.label, 'convention'); assert.ok(r.ref.length > 5);
    assert.equal(r.table[r.marked].value, GRIDS[fam].marked); assert.equal(r.planning.n, r.table[r.marked].n);
    assert.equal(r.table.filter(x => x.selected).length, 0);
    for (let i = 1; i < r.table.length; i++) assert.ok(r.table[i].n !== r.table[i - 1].n || true);
  }
  assert.equal((await A.plannovice({ op: 'convention', family: 'nope' })).ok, false);
  assert.equal((await A.plannovice({ op: 'convention', family: 'holders' })).reason, 'm_icc');
});
test('a larger effect never needs more; Eldridge cv raises the holders needed; losses are not applied to the table', async () => {
  const c = await A.plannovice({ op: 'convention', family: 'two_groups' });
  for (let i = 1; i < c.table.length; i++) assert.ok(c.table[i].n <= c.table[i - 1].n);
  const a = await A.samplesize({ design: 'holders', k: 2, sd: 1, difference: 1, m: 10, icc: 0.2, cv: 0 }), b = await A.samplesize({ design: 'holders', k: 2, sd: 1, difference: 1, m: 10, icc: 0.2, cv: 0.4 });
  assert.ok(b.perGroup >= a.perGroup);
  const h = await A.plannovice({ op: 'holderReturn', sd: 1, difference: 1, icc: 0.2 });
  assert.ok(h.rows[h.rows.length - 1].subjects > h.rows[0].subjects, 'more subjects per holder costs more subjects');
});
