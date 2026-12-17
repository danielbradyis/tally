// Tally engine, results: stem-and-leaf display and symmetry-plot points (catalogue row 1.23), information only.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Tukey (1977) Exploratory Data Analysis ch. 1 and Velleman and
// Hoaglin (1981) Applications, Basics and Computing of Exploratory Data Analysis ch. 1 (the line-count rule); the
// symmetry plot from Chambers, Cleveland, Kleiner and Tukey (1983) Graphical Methods for Data Analysis, section 2.6.
//
// stemAndLeaf({ values } or a list, { lineWidth })
//   Line width W (the span of data values one line holds) is c x 10^k with c 1, 2 or 5. Stated (lineWidth), or chosen:
//   at most L = max(1, floor(10 log10 n)) lines (Velleman and Hoaglin), W the smallest 1, 2 or 5 times a power of 10 not
//   below range / L (all values equal: W the power of 10 at or below the value's size, 1 for zero).
//   c = 1: leaf unit W / 10, one line per stem; c = 5: leaf unit W / 5, two lines per stem (leaves 0-4, 5-9); c = 2: leaf
//   unit W / 2, five lines per stem (0-1, 2-3, ...). Each value is cut to whole leaf units toward zero (truncated, as
//   Velleman and Hoaglin and Minitab; a value within 1e-9 of a whole unit counts as that unit), split into stem (the tens
//   of units) and leaf (the last digit). Negative values have their own stems, '-0' included, so -0.3 and 0.3 differ.
//   lines: every line from the lowest to the highest, empty ones included, each { stem (text, '-0' kept), part (0 to
//   linesPerStem - 1, by leaf size), leaves (digits, smallest size first), count, depth, holdsMedian }. Depth (Tukey):
//   values from the nearer end up to and including the line; the line holding the median (rank (n + 1) / 2) has
//   holdsMedian true and depth null (its count is shown instead).
// symmetryPlot({ values } or a list)
//   Sorted values x(1) <= ... <= x(n), median M: for i = 1 .. floor(n/2) the point (below_i, above_i) = (M - x(i),
//   x(n + 1 - i) - M). Points on the line above = below mean a symmetric sample.
// Work: n up to 100,000 values (too_large); stem-and-leaf at most 2,000 lines (too_many_lines).
// Reference: test/refs-sb12.json (Python's decimal arithmetic for the stems and leaves; NumPy for the symmetry points).
// Refusals { ok: false, analysis, reason }: values_missing, missing_values, values_not_numbers, values_too_large,
// too_few_values, too_large, bad_line_width, too_many_lines.
import { refuse, numbers, plain, isList, minOf, maxOf, median } from './sbkit.mjs';

const NMAX = 1e5, LINES_MAX = 2000;
const valuesOf = (id, input, min) => {
  const N = numbers(isList(input) ? input : plain(input) ? input.values : undefined, { min });
  if (N.reason) return { no: refuse(id, N.reason, N.min ? { min: N.min } : {}) };
  if (N.values.length > NMAX) return { no: refuse(id, 'too_large', { max: NMAX }) };
  return { x: N.values };
};
// c x 10^k for a positive width w, or null
function niceParts(w) {
  if (!(w > 0) || !Number.isFinite(w)) return null;
  const k = Math.floor(Math.log10(w));
  for (const kk of [k - 1, k, k + 1]) for (const c of [1, 2, 5]) { const v = c * 10 ** kk; if (Math.abs(v - w) <= 1e-9 * w) return { c, k: kk }; }
  return null;
}

export function stemAndLeaf(input, options = {}) {
  const ID = 'stem_and_leaf', o = plain(options) ? options : {};
  const V = valuesOf(ID, input, 1);
  if (V.no) return V.no;
  const x = V.x, n = x.length, lo = minOf(x), hi = maxOf(x);
  let c, k;
  if (o.lineWidth !== undefined) {
    const p = typeof o.lineWidth === 'number' ? niceParts(o.lineWidth) : null;
    if (!p || p.k < -300 || p.k > 300) return refuse(ID, 'bad_line_width');
    ({ c, k } = p);
  } else if (hi === lo) {
    c = 1; k = lo === 0 ? 0 : Math.floor(Math.log10(Math.abs(lo)));
  } else {
    const L = Math.max(1, Math.floor(10 * Math.log10(n))), w = (hi - lo) / L;
    k = Math.floor(Math.log10(w));
    c = [1, 2, 5, 10].find(cc => cc * 10 ** k >= w * (1 - 1e-12));
    if (c === 10) { c = 1; k += 1; }
  }
  // leaf unit 10^e and lines per stem
  const e = c === 1 ? k - 1 : k, lps = c === 1 ? 1 : 10 / c, per = 10 / lps;
  const scale = v => (e >= 0 ? v / 10 ** e : v * 10 ** -e);
  const pos = [], leaf = [];
  for (const v of x) {
    const u = scale(v), r = Math.round(u);
    const a = Math.abs(Math.abs(u - r) <= 1e-9 * Math.max(1, Math.abs(u)) ? r : Math.trunc(u));
    if (!Number.isSafeInteger(a)) return refuse(ID, 'too_many_lines', { max: LINES_MAX });
    const neg = v < 0, stem = Math.floor(a / 10), l = a % 10, line = stem * lps + Math.floor(l / per);
    pos.push(neg ? -line - 1 : line); leaf.push(l);
  }
  const pmin = minOf(pos), pmax = maxOf(pos);
  if (pmax - pmin + 1 > LINES_MAX) return refuse(ID, 'too_many_lines', { max: LINES_MAX });
  const lines = [];
  for (let p = pmin; p <= pmax; p++) {
    const neg = p < 0, line = neg ? -p - 1 : p, stem = Math.floor(line / lps);
    lines.push({ stem: (neg ? '-' : '') + stem, part: line % lps, leaves: [], count: 0, depth: null, holdsMedian: false });
  }
  for (let i = 0; i < n; i++) lines[pos[i] - pmin].leaves.push(leaf[i]);
  let below = 0;
  const mid = (n + 1) / 2;
  for (const L of lines) {
    L.leaves.sort((a, b) => a - b); L.count = L.leaves.length;
    const before = below; below += L.count;
    if (before < mid && below >= mid) L.holdsMedian = true;
    else L.depth = below < mid ? below : n - before;
  }
  return { ok: true, analysis: ID, n, lineWidth: c * 10 ** k, leafUnit: 10 ** e, linesPerStem: lps, lineWidthFrom: o.lineWidth === undefined ? 'chosen' : 'stated', lines, warnings: [] };
}

export function symmetryPlot(input) {
  const ID = 'symmetry_plot';
  const V = valuesOf(ID, input, 2);
  if (V.no) return V.no;
  const s = V.x.slice().sort((a, b) => a - b), n = s.length, M = median(s), h = Math.floor(n / 2);
  const below = new Array(h), above = new Array(h);
  for (let i = 0; i < h; i++) { below[i] = M - s[i]; above[i] = s[n - 1 - i] - M; }
  return { ok: true, analysis: ID, n, median: M, below, above, warnings: [] };
}
