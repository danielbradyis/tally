// Content uniformity, acceptance value, catalogue 22.16. USP <905> Uniformity of Dosage Units (harmonised text,
// official 2011); Ph. Eur. 2.9.40 is the same procedure. Sealed regulatory procedure: both stages are computed and
// printed as the text sets them; nothing is chosen after the result is seen.
// Inputs are percent of label claim. AV = |M - Xbar| + k s (s the sample SD), with the reference value M:
//   T <= 101.5: Xbar < 98.5 -> M = 98.5;  98.5 <= Xbar <= 101.5 -> M = Xbar;  Xbar > 101.5 -> M = 101.5
//   T  > 101.5: Xbar < 98.5 -> M = 98.5;  98.5 <= Xbar <= T      -> M = Xbar;  Xbar > T      -> M = T
// k = 2.4 for 10 units, 2.0 for 30. Stage 1 (10 units): pass if AV <= L1 (15.0). Otherwise test 20 more (30 in all):
// pass if the AV of all 30 is at most L1 and no unit is below (1 - 0.01 L2) M or above (1 + 0.01 L2) M (L2 = 25.0).
// Settings may be overridden only as plan facts: { T, k1, k2, L1, L2 }. Plain results; bad input gives { error }.

const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };
const ok = (a, n) => Array.isArray(a) && a.length === n && a.every(v => Number.isFinite(v) && v >= 0);

export function referenceValue(xbar, T = 100) {
  if (xbar < 98.5) return 98.5;
  const top = T <= 101.5 ? 101.5 : T;
  return xbar <= top ? xbar : top;
}

function stage(values, k, T, L1, L2, second) {
  const xbar = mean(values), s = sd(values), M = referenceValue(xbar, T), AV = Math.abs(M - xbar) + k * s;
  const lo = (1 - 0.01 * L2) * M, hi = (1 + 0.01 * L2) * M;
  const out = { n: values.length, mean: xbar, sd: s, M, k, AV, L1 };
  if (!second) return { ...out, pass: AV <= L1 };
  const outside = values.filter(v => v < lo || v > hi).length;
  return { ...out, L2, lowerBound: lo, upperBound: hi, outsideRange: outside, pass: AV <= L1 && outside === 0 };
}

export function contentUniformity(stage1, extra = null, options = {}) {
  const { T = 100, k1 = 2.4, k2 = 2.0, L1 = 15.0, L2 = 25.0 } = options;
  if (!ok(stage1, 10) || !Number.isFinite(T) || T <= 0) return { error: 'stage1_needs_10_values' };
  const s1 = stage(stage1, k1, T, L1, L2, false);
  const res = { T, stage1: s1, stage2: null, pass: s1.pass, decidedAt: s1.pass ? 1 : null, stage2Needed: !s1.pass };
  if (extra === null) return res;
  if (!ok(extra, 20)) return { error: 'stage2_needs_20_more_values' };
  // Stage 2 is reported whenever its 20 units are supplied, so both stages print; it decides only when stage 1 failed.
  res.stage2 = stage([...stage1, ...extra], k2, T, L1, L2, true);
  if (!s1.pass) { res.pass = res.stage2.pass; res.decidedAt = 2; }
  return res;
}
