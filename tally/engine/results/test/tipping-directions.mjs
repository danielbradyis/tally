// Shared check for the policy 5.3 directions (19 November 2026) against an R reference case: `c` holds the 'toward'
// search in its top-level fields (never, delta, after, beyond, beyondAfter, computableTo, searchedTo) and, when
// `c.both` (C3, C4, C5, C0_inconclusive), the 'apart' search in `c.apart` with the same fields. `towardHigher`: the
// group index whose fills go up in 'toward'; `other`: the other group index. Shifts at 1e-8 (relative above 1).
import assert from 'node:assert/strict';

const near = (x, y, tol) => Math.abs(x - y) <= tol * Math.max(1, Math.abs(y));
const BOTH = ['C3', 'C4', 'C5', 'C0_inconclusive'];

function checkOne(e, r, meanFill, label) {
  if (r.computableTo == null) assert.equal(e.computableTo, undefined, `${label}: no not_computable met`);
  else assert.ok(near(e.computableTo, r.computableTo, 1e-8), `${label}: computableTo ${e.computableTo} vs R ${r.computableTo}`);
  assert.equal(e.notComputableNotPersistent, undefined);
  if (meanFill) {
    assert.equal(e.delta, undefined, `${label}: delta 0 reported once, at the top`);
    if (r.beyond === 'never') { assert.equal(e.deltaBeyondMeanFill, null); assert.equal(e.reasonBeyondMeanFill, 'class_never_changes'); }
    else { assert.ok(near(e.deltaBeyondMeanFill, r.beyond, 1e-8), `${label}: beyond ${e.deltaBeyondMeanFill} vs R ${r.beyond}`); assert.equal(e.classBeyondMeanFill, r.beyondAfter); }
    return r.beyond === 'never' ? null : r.beyond;
  }
  if (r.never) { assert.equal(e.delta, null, `${label}: R never changes, engine ${e.delta}`); assert.equal(e.reason, 'class_never_changes'); return null; }
  assert.ok(near(e.delta, r.delta, 1e-8), `${label}: delta ${e.delta} vs R ${r.delta}`);
  assert.equal(e.classAtDelta, r.after, `${label}: class after`);
  return r.delta;
}

// Checks s.directionsSearched for every case; returns false for a single-direction case (the caller checks the
// usual top-level fields), true when it checked a two-direction case in full.
export function checkDirections(s, c, towardHigher, other) {
  assert.equal(c.both, BOTH.includes(c.primary), 'R reference: both directions exactly for C3, C4, C5, C0_inconclusive');
  if (!c.both) {
    assert.deepEqual(s.directionsSearched, ['toward']); assert.equal(s.direction, 'toward'); assert.equal(s.byDirection, undefined);
    assert.equal(s.higher, towardHigher); assert.equal(s.lower, other);
    return false;
  }
  assert.deepEqual(s.directionsSearched, ['toward', 'apart']); assert.equal(s.direction, undefined);
  const meanFill = c.delta === 0;
  assert.equal(s.changesAtMeanFill, meanFill);
  const got = Object.fromEntries(s.byDirection.map(e => [e.direction, e]));
  assert.equal(s.byDirection.length, 2);
  assert.equal(got.toward.higher, towardHigher); assert.equal(got.toward.lower, other);
  assert.equal(got.apart.higher, other); assert.equal(got.apart.lower, towardHigher);
  const kT = checkOne(got.toward, c, meanFill, 'toward'), kA = checkOne(got.apart, c.apart, meanFill, 'apart');
  // smaller first, a direction that never changes last, 'toward' first on a tie
  const order = (kA !== null && (kT === null || kA < kT)) ? ['apart', 'toward'] : ['toward', 'apart'];
  assert.deepEqual(s.byDirection.map(e => e.direction), order, 'smaller shift first');
  if (meanFill) { assert.equal(s.delta, 0); assert.equal(s.classAtDelta, c.after); return true; }
  const found = [kT, kA].filter(x => x !== null);
  if (!found.length) { assert.equal(s.delta, null); assert.equal(s.reason, 'class_never_changes'); return true; }
  assert.ok(near(s.delta, Math.min(...found), 1e-8), 'top-level delta is the smaller shift');
  return true;
}
