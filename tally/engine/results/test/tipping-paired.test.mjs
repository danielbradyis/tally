// Policy 5.3 tipping point, paired t (paired.mjs tippingPaired through tipping.mjs tippingSearch) against a
// separately written R reference: test/make_refs_tipping_paired.R (R 4.3.3, base R, dense grid) to
// test/refs-tipping-paired.json. Classes, reasons and units exactly; shifts within 1e-8 relative. Both directions
// for C3, C4, C5 and C0_inconclusive (policy 5.3, 19 November 2026; tipping-directions.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../paired.mjs';
import { checkDirections } from './tipping-directions.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-tipping-paired.json', import.meta.url)));
const R = await load();
const near = (x, y, tol) => Math.abs(x - y) <= tol * Math.max(1, Math.abs(y));

for (const c of REF.cases) {
  test(`tipping point, paired t, ${c.id}: matches R${c.oldDiffers ? ' (old rule wrong here)' : ''}`, () => {
    const groups = [{ name: 'before', values: c.x }, { name: 'after', values: c.y }];
    const r = R.pairedt(groups, { sesoi: c.sesoi ?? undefined, log: c.log, missing: { counts: [c.missing], reason: 'possibly_related' } });
    assert.equal(r.sensitivity.id, 'tipping_point');
    const s = r.sensitivity.result;
    assert.equal(r.resultClass, c.primary, 'primary class as R'); assert.equal(s.primaryClass, c.primary);
    assert.equal(s.baseClass, c.base, 'mean-fill class');
    const tf = c.log ? Math.log : v => v, md = c.y.reduce((t, v, i) => t + tf(v) - tf(c.x[i]), 0) / c.y.length;
    const up = (Math.sign(md) || 1) > 0 ? 0 : 1;   // 'toward' moves the differences (after - before) back towards 0
    if (checkDirections(s, c, up, 1 - up)) return;
    if (c.computableTo == null) assert.equal(s.computableTo, undefined, 'no not_computable met');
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
    assert.ok(near(s.delta, c.delta, 1e-8), `delta ${s.delta} vs R ${c.delta}`);
    assert.equal(s.classAtDelta, c.after, 'class after');
  });
}

test('tipping point, paired t: the reference covers the cases the old rule got wrong', () => {
  const wrong = REF.cases.filter(c => c.oldDiffers);
  assert.ok(wrong.some(c => c.delta === 0) && wrong.some(c => c.never && c.log && c.computableTo > 0), 'a mean-fill change and an overflow case');
});
