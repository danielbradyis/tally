// Multi-vari summaries, catalogue 22.12 (Seder 1950; the chart itself is drawn elsewhere from these numbers).
// Input: y (values) and `factors`, an array of equal-length label arrays from the OUTERMOST to the INNERMOST source of
// variation (for example time, then piece, then position). Cells at level j are the combinations of factors 0..j.
// Output: for each level a list of cells { key, n, mean, min, max, range }; and `families`: for each factor the spread
// (max - min) of its cell means within each parent cell, with their mean and maximum, plus a `replicate` family
// (spread of raw values inside the innermost cell) when any innermost cell holds more than one value. `largest`
// names the family with the greatest mean spread: a range-based screen for where the variation sits, not a
// variance-component estimate. Bad input gives { error }.
export function multiVari(y, factors) {
  const err = code => ({ error: code });
  if (!Array.isArray(y) || y.length < 2 || !y.every(Number.isFinite) || !Array.isArray(factors) || factors.length < 1 || factors.length > 4) return err('input_invalid');
  if (!factors.every(f => Array.isArray(f) && f.length === y.length && f.every(v => v !== null && v !== undefined && v !== ''))) return err('factors_invalid');
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const keyOf = (i, j) => JSON.stringify(factors.slice(0, j + 1).map(f => f[i]));
  const levels = [], families = [];
  for (let j = 0; j < factors.length; j++) {
    const m = new Map();
    y.forEach((v, i) => { const k = keyOf(i, j); if (!m.has(k)) m.set(k, []); m.get(k).push(v); });
    // a loop, not Math.min(...v): the spread overflows the call stack on a cell of a few hundred thousand values
    const span = v => { let lo = Infinity, hi = -Infinity; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; } return { min: lo, max: hi, range: hi - lo }; };
    const cells = [...m].map(([key, v]) => ({ key: JSON.parse(key), n: v.length, mean: mean(v), ...span(v) }));
    levels.push(cells);
    const parents = new Map();
    for (const c of cells) { const pk = JSON.stringify(c.key.slice(0, -1)); if (!parents.has(pk)) parents.set(pk, []); parents.get(pk).push(c.mean); }
    const spreads = [...parents.values()].map(a => Math.max(...a) - Math.min(...a));
    families.push({ factor: j, parents: spreads.length, meanSpread: mean(spreads), maxSpread: Math.max(...spreads) });
  }
  const inner = levels[levels.length - 1];
  if (inner.some(c => c.n > 1)) {
    const r = inner.map(c => c.range);
    families.push({ factor: 'replicate', parents: r.length, meanSpread: mean(r), maxSpread: Math.max(...r) });
  }
  const best = families.reduce((a, b) => (b.meanSpread > a.meanSpread ? b : a));
  return { n: y.length, grandMean: mean(y), levels, families, largest: best.factor };
}
