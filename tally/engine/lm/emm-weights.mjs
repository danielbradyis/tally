// emmeans weightings 'cells' and 'outer' (used by emm.mjs; plain JavaScript, no dependency).
// Definitions from the emmeans documentation (Lenth), read for definitions only; no code taken:
//   cells: each mean averages the grid cells of its own level combination by their frequency in
//     the data (sum of case weights), so with a full model it is the plain mean of its rows;
//   outer: each combination of the factors averaged over counts by the product of the marginal
//     frequencies of its levels (the same weights for every mean).
// Frequencies count only the used rows that fall in the kept levels (options.levels), as
// 'proportional' does. A grid cell with frequency 0 gets weight 0, so with 'cells' an empty
// cell drops out (and a mean whose cells are all empty is not estimable).

const keyOf = v => (typeof v === 'number' ? 'n' + v : 's' + v);

/**
 * Returns a function weight(gridRow, r) for the rows of `grid` (emm referenceGrid), or the
 * string 'empty' for a group whose cells all have frequency 0 (cells weights only).
 * kind 'cells' | 'outer'; sIdx, oIdx factor positions of the specs and of those averaged over;
 * keep: per factor null or a Set of level indices.
 */
export function cellWeights(kind, fit, grid, sIdx, oIdx, keep) {
  const nf = grid.factors.length, strides = [];
  let s = 1;
  for (let a = 0; a < nf; a++) { strides.push(s); s *= grid.levels[a].length; }
  const maps = grid.levels.map(l => new Map(l.map((v, i) => [keyOf(v), i])));
  const levelOf = (a, i) => { const v = fit.data[grid.factors[a]][i]; return maps[a].get(keyOf(typeof grid.levels[a][0] === 'number' ? v : String(v))); };
  const count = new Float64Array(s);
  for (const i of fit.usedRows) {
    let r = 0, ok = true;
    for (let a = 0; a < nf; a++) { const l = levelOf(a, i); if (keep[a] && !keep[a].has(l)) { ok = false; break; } r += l * strides[a]; }
    if (ok) count[r] += fit.weights ? fit.weights[i] : 1;
  }
  const specKey = row => sIdx.map(a => row[a]).join(',');
  if (kind === 'cells') {
    const total = new Map();
    grid.index.forEach((row, r) => { const k = specKey(row); total.set(k, (total.get(k) || 0) + count[r]); });
    return (row, r) => { const t = total.get(specKey(row)); return t > 0 ? count[r] / t : 'empty'; };
  }
  // outer: product over the averaged-over factors of each level's marginal share
  const all = count.reduce((u, v) => u + v, 0);
  const margin = oIdx.map(a => { const m = new Float64Array(grid.levels[a].length); grid.index.forEach((row, r) => { m[row[a]] += count[r]; }); return m; });
  return row => oIdx.reduce((p, a, b) => p * (all > 0 ? margin[b][row[a]] / all : 0), 1);
}
