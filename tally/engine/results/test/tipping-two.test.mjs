// Policy 5.3 tipping point, two groups (results.mjs tippingPoint, through welch with missing reason 'possibly_related')
// against a separately written R reference (make_refs_tipping_two.R, R 4.3.3, base R; stored output
// refs-tipping-two.json): target the primary (complete-case) class, delta 0 when the mean fill alone changes it,
// not_computable never a change; a 20000-step grid on [0, h] and 2000 steps per doubling to h * 2^40, then bisection.
// Shifts at 1e-8 (relative above 1), classes and reasons exactly. Both directions for C3, C4, C5 and
// C0_inconclusive (policy 5.3, 19 November 2026; tipping-directions.mjs). Synthetic data from fixed seeds. Replaces the
// SciPy cross-check of the old rule (target = the mean-filled class); `oldDiffers` marks the cases where that rule was wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';
import { checkDirections } from './tipping-directions.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-tipping-two.json', import.meta.url)));
const R = await load();

for (const c of REF.cases) {
  test(`tipping point, two groups, ${c.id}: matches R${c.oldDiffers ? ' (old rule wrong here)' : ''}`, () => {
    const groups = [{ name: 'A', values: c.a }, { name: 'B', values: c.b }];
    const r = R.welch(groups, { sesoi: c.sesoi ?? undefined, log: c.log, missing: { counts: c.missing, reason: 'possibly_related' } });
    assert.equal(r.sensitivity.id, 'tipping_point');
    const s = r.sensitivity.result;
    assert.equal(r.resultClass, c.primary, 'primary class as R'); assert.equal(s.primaryClass, c.primary);
    assert.equal(s.baseClass, c.base, 'mean-fill class');
    const near = (x, y, tol) => Math.abs(x - y) <= tol * Math.max(1, Math.abs(y));
    const tf = c.log ? Math.log : v => v, mean = v => v.reduce((x, y) => x + y, 0) / v.length;
    const up = (Math.sign(mean(c.b.map(tf)) - mean(c.a.map(tf))) || 1) > 0 ? 0 : 1;   // 'toward' raises the lower group's fills
    if (checkDirections(s, c, up, 1 - up)) return;
    if (c.computableTo == null) assert.equal(s.computableTo, undefined, 'no not_computable met');   // results-14
    else assert.ok(near(s.computableTo, c.computableTo, 1e-8), `computableTo ${s.computableTo} vs R ${c.computableTo}`);
    assert.equal(s.notComputableNotPersistent, undefined);
    if (c.never) {
      assert.equal(s.delta, null, `R: no change up to ${c.searchedTo}, engine ${s.delta}`); assert.equal(s.reason, 'class_never_changes');
      assert.ok(near(s.searchedTo, c.searchedTo, 1e-12), 'searched to'); return;
    }
    assert.equal(s.unit, c.log ? 'natural_log' : 'measure');
    assert.equal(s.changesAtMeanFill, c.delta === 0);
    if (c.delta === 0) {
      if (c.beyond === 'never') { assert.equal(s.deltaBeyondMeanFill, null); assert.equal(s.reasonBeyondMeanFill, 'class_never_changes'); }
      else { assert.ok(near(s.deltaBeyondMeanFill, c.beyond, 1e-8), `beyond ${s.deltaBeyondMeanFill} vs R ${c.beyond}`); assert.equal(s.classBeyondMeanFill, c.beyondAfter); }
    } else assert.equal(s.deltaBeyondMeanFill, undefined);
    assert.ok(Math.abs(s.delta - c.delta) <= 1e-8 * Math.max(1, c.delta), `delta ${s.delta} vs R ${c.delta}`);
    assert.equal(s.classAtDelta, c.after, 'class after');
  });
}

test('tipping point, two groups: the reference covers the cases the old rule got wrong', () => {
  const wrong = REF.cases.filter(c => c.oldDiffers);
  assert.ok(wrong.some(c => c.delta === 0) && wrong.some(c => c.never && c.log), 'a mean-fill change and an overflow case');
});
