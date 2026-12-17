// Pareto ordering (TA-G14-6). Rows sorted by count (or by a declared cost weight) descending, ties by name
// in code-unit order. With more than `groupAbove` (10) categories, those under `minShare` (2%) of the total
// are grouped into one last row, tested as count / total < minShare (so a category at exactly 2.0% stays; count x 50 < total
// at 2%). A group of one category is left alone (grouping one row changes nothing). The grouped row has
// `isOther: true`, `name: null` (the word belongs to the screen) and `contents` (names, sorted).
// pct = 100 x value / total; cumpct = 100 x running value / total (not a sum of rounded percentages).
export function pareto(names, counts, options = {}) {
  const { weights = null, groupAbove = 10, minShare = 0.02 } = options;
  const ok = Array.isArray(names) && Array.isArray(counts) && names.length === counts.length && names.length > 0 &&
    counts.every(v => Number.isFinite(v) && v >= 0) && new Set(names).size === names.length &&
    (weights === null || (Array.isArray(weights) && weights.length === counts.length && weights.every(v => Number.isFinite(v) && v >= 0)));
  if (!ok) return { error: 'pareto_input_invalid' };
  const value = i => counts[i] * (weights ? weights[i] : 1);
  const total = counts.reduce((s, v, i) => s + value(i), 0);
  if (!(total > 0)) return { error: 'pareto_total_zero' };
  const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const rows = names.map((name, i) => ({ name, count: counts[i], value: value(i) }))
    .sort((a, b) => b.value - a.value || byName(a, b));
  const table = list => {
    let run = 0;
    return list.map(r => { run += r.value; return { ...r, pct: 100 * r.value / total, cumpct: 100 * run / total }; });
  };
  const ungrouped = table(rows);
  let grouped = ungrouped;
  const small = rows.filter(r => r.value / total < minShare);
  if (rows.length > groupAbove && small.length >= 2) {
    const keep = rows.filter(r => !(r.value / total < minShare));
    const other = {
      name: null, isOther: true, count: small.reduce((s, r) => s + r.count, 0), value: small.reduce((s, r) => s + r.value, 0),
      contents: small.map(r => r.name).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    };
    grouped = table([...keep, other]);
  }
  return { total, weighted: weights !== null, rows: grouped, ungrouped };
}
