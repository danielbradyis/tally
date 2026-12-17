// Policy 5.3 tipping point: the one search shared by welch (tippingPoint), welchAnova (tippingMulti) and
// pairedt (tippingPaired). No dependencies, so results.mjs and paired.mjs both import it.
//
// Directions (policy 5.3, decided 19 November 2026). 'toward': the fills move against the observed difference (the gap
// closes); 'apart': the fills move with it (the gap widens). For C1, C2 and C0_difference only 'toward' is searched (a
// shift the other way can only strengthen the class); for C3, C4, C5 and C0_inconclusive both are, each reported. Each
// direction is named by group: `higher` and `lower` are the indices of the group whose fills go up and down (for the
// paired difference B - A: `higher` 0 means the lost pairs' differences go down). cls(delta, direction) is the class
// with the fills shifted by delta >= 0 that way; the target is the primary (complete-case) class.
//
// One direction (search below): if the delta-0 fill alone changes the class, delta is 0 (`changesAtMeanFill`), and
// `deltaBeyondMeanFill` is the first delta whose class is neither the primary nor the mean-fill class.
// 'not_computable' (overflow on logs at huge delta) never counts as a change. Search: the ranges [0, h], [h, 2h],
// [2h, 4h], ... (up to 40 doublings) each scanned on a 200-cell grid, the first cell whose class differs, then
// bisection inside it (a change and change back inside one cell is not seen). `computableTo`: when the search met a
// 'not_computable' class, the smallest delta at which the class is not_computable (first such grid point, then
// bisection from the grid point before it); classes past it say nothing, so it bounds what `searchedTo` covers.
// Overflow grows with delta, so not_computable is assumed to persist; a change found past computableTo is flagged
// `notComputableNotPersistent: true` (not seen in any reference case).
//
// Both directions: the delta-0 class is the same either way, so a mean-fill change is reported once (top-level delta 0,
// classAtDelta) and each entry of `byDirection` then gives its deltaBeyondMeanFill. Otherwise each entry gives its own
// delta, or delta null with reason 'class_never_changes' ("no shift of any size changes this result at these numbers").
// `byDirection` is sorted smaller shift first, a direction that never changes last, 'toward' first on a tie; the
// top-level delta is the smallest found (null with reason 'class_never_changes' when neither changes).
const SEARCHED_TO = 2 ** 40;
const BOTH = new Set(['C3', 'C4', 'C5', 'C0_inconclusive']);

function searchOne(cls, primaryClass, base, h, unit) {
  let ncLo = null, ncUp = null;   // the grid cell holding the first not_computable class met
  const scan = same => {
    let lo = null, up = null, prev = 0;
    for (let t = 0, a = 0, b = h; t <= 40 && up === null; t++, a = b, b *= 2) {
      for (let c = 1; c <= 200; c++) {
        const x = a + (b - a) * c / 200, k = cls(x);
        if (k === 'not_computable' && (ncUp === null || x < ncUp)) { ncLo = prev; ncUp = x; }
        if (!same(k)) { lo = prev; up = x; break; }
        prev = x;
      }
    }
    if (up === null) return null;
    for (let t = 0; t < 100; t++) { const x = (lo + up) / 2; if (same(cls(x))) lo = x; else up = x; }
    return up;
  };
  const computable = () => {
    if (ncUp === null) return {};
    let lo = ncLo, up = ncUp;
    for (let t = 0; t < 100; t++) { const x = (lo + up) / 2; if (cls(x) === 'not_computable') up = x; else lo = x; }
    return { computableTo: up };
  };
  if (!(base === primaryClass || base === 'not_computable')) {
    // The mean fill alone changes the class; also report where the class leaves both.
    const beyond = scan(c => c === primaryClass || c === base || c === 'not_computable'), cp = computable();
    return { delta: 0, unit, classAtDelta: base, changesAtMeanFill: true, deltaBeyondMeanFill: beyond,
      ...(beyond === null ? { reasonBeyondMeanFill: 'class_never_changes', searchedTo: h * SEARCHED_TO } : { classBeyondMeanFill: cls(beyond) }), ...cp,
      ...(beyond !== null && cp.computableTo !== undefined && beyond > cp.computableTo ? { notComputableNotPersistent: true } : {}) };
  }
  const up = scan(c => c === primaryClass || c === 'not_computable');
  if (up === null) return { delta: null, reason: 'class_never_changes', searchedTo: h * SEARCHED_TO, ...computable() };
  const cp = computable();   // a change past the not_computable point would mean it did not persist: flag it
  return { delta: up, unit, classAtDelta: cls(up), changesAtMeanFill: false, search: 'first_change_200_cells_per_doubling', ...cp,
    ...(cp.computableTo !== undefined && up > cp.computableTo ? { notComputableNotPersistent: true } : {}) };
}

// names: { toward: { higher, lower }, apart: { higher, lower } } (group indices).
export function tippingSearch(cls, primaryClass, h, unit, names) {
  const base = cls(0, 'toward');
  if (!BOTH.has(primaryClass)) {
    return { primaryClass, baseClass: base, directionsSearched: ['toward'], direction: 'toward', ...names.toward,
      ...searchOne(d => cls(d, 'toward'), primaryClass, base, h, unit) };
  }
  const meanFill = !(base === primaryClass || base === 'not_computable');
  const key = r => (meanFill ? r.deltaBeyondMeanFill : r.delta);
  const by = ['toward', 'apart'].map(dir => {
    const r = searchOne(d => cls(d, dir), primaryClass, base, h, unit);
    if (meanFill) { delete r.delta; delete r.unit; delete r.classAtDelta; delete r.changesAtMeanFill; }
    return { direction: dir, ...names[dir], ...r };
  }).sort((x, y) => (key(x) === null) - (key(y) === null) || (key(x) ?? 0) - (key(y) ?? 0));
  const common = { primaryClass, baseClass: base, directionsSearched: ['toward', 'apart'], byDirection: by };
  if (meanFill) return { ...common, delta: 0, unit, classAtDelta: base, changesAtMeanFill: true };
  const found = by.filter(r => r.delta !== null);
  return found.length ? { ...common, delta: found[0].delta, unit, changesAtMeanFill: false }
    : { ...common, delta: null, changesAtMeanFill: false, reason: 'class_never_changes', searchedTo: h * SEARCHED_TO };
}

// Names for the comparison of group j against group i, s = sign(mean_j - mean_i) || 1: 'toward' raises i's fills when
// s > 0 (the gap closes), 'apart' the reverse. For the paired difference d = B - A use (0, 1, sign(mean d) || 1).
export const namesFor = (i, j, s) => (s > 0
  ? { toward: { higher: i, lower: j }, apart: { higher: j, lower: i } }
  : { toward: { higher: j, lower: i }, apart: { higher: i, lower: j } });
