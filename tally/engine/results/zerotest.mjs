// Tally engine, results: one relative zero test for floating-point sums of squares (batch 14 review, 9 Dec 2026).
// MIT, Copyright (c) 2026 Daniel Brady.
// A sum such as 0.1 + 0.1 + 0.1 is not exact in binary, so a spread or residual that is zero in exact arithmetic comes
// out as about 1e-32 per value squared, and a test of `> 0` lets it through. Two rules, one per kind of sum:
//   ssIsZero(ss, values): a sum of squares about a mean counts as zero when ss <= 1e-20 x sum of the squared raw values
//     it came from (n x (mean^2 + spread), so scale-free; rounding sits about 1e12 times below the line, any real
//     spread far above it).
//   rssIsZero(rss, tss): a residual sum of squares from a fit counts as zero when rss <= 1e-20 x the total sum of
//     squares about the mean of the same values.
//   isConstant(values): max === min; callers refuse on this first, before any sum is formed.
// Magnitude floor (science review, 9 Dec 2026): rssIsZero(rss, tss, sumSq) with the optional third argument sumSq = the
//   sum of squared raw values (sumSquares(y)) also counts rss as zero when rss <= ROUND_FLOOR x sumSq, ROUND_FLOOR =
//   1e6 x Number.EPSILON^2 (about 4.9e-26). Why: binary storage of a typed value is off by up to about 1.1e-16 x |y|, so
//   an exact fit on data with a large mean and a small spread (1000000.001, 1000000.002, ...) leaves a residual of about
//   1e-32 x sum(y^2), which can sit far above 1e-20 x tss when the spread is small beside the mean. The factor 1e6 leaves
//   room for the fit's own rounding (a thousand times the storage error in each value); a real spread of more than about
//   2e-13 of the values stays above the line. Without sumSq the rule is the relative one alone, as before.
export const REL_ZERO = 1e-20;
export const ROUND_FLOOR = 1e6 * Number.EPSILON ** 2;
export function sumSquares(values) { let q = 0; for (const v of values) q += v * v; return q; }
export function isConstant(values) {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return lo === hi;
}
export function ssIsZero(ss, values) {
  let q = 0; for (const v of values) q += v * v;
  return !(ss > REL_ZERO * q);
}
export const rssIsZero = (rss, tss, sumSq = 0) => !(rss > REL_ZERO * tss) || !(rss > ROUND_FLOOR * sumSq);
// nearTies(values) (batch 18, 9 Dec 2026): true when two different numbers of a list are the same up to rounding, as
// 0.1 and 0.3 - 0.2 (0.09999999999999998): a gap between neighbouring distinct values of at most 1e-12 x the largest
// absolute value. Design factors, signal levels and numeric category codes are refused on this, so rounding never makes
// a level of its own.
export const REL_TIE = 1e-12;
export function nearTies(values) {
  const a = [...new Set(values)].sort((x, y) => x - y);
  let big = 0; for (const v of a) big = Math.max(big, Math.abs(v));
  for (let i = 1; i < a.length; i++) if (!(a[i] - a[i - 1] > REL_TIE * big)) return true;
  return false;
}
// nearConstant(values) (batch 21 fix, 9 Dec 2026): true when a plain list is constant up to rounding, as [0.1, 0.3 - 0.2,
// 0.1, ...]: max - min <= REL_TIE x the largest absolute value (an exact constant included). A large mean with a small
// real spread (1e6 + 0.001 steps) stays well above the line; rounding of stored values (about 1e-16 relative) stays below.
export function nearConstant(values) {
  let lo = Infinity, hi = -Infinity, big = 0;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; const a = Math.abs(v); if (a > big) big = a; }
  return !(hi - lo > REL_TIE * big);
}
