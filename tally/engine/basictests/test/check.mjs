import assert from 'node:assert/strict';
// Shared by the reference tests: read a field by dotted path ("f.ci.0") and compare with a relative tolerance.
export const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
export const relDiff = (got, want) => Math.abs(got - want) / Math.max(Math.abs(want), 1e-300);
export function misses(out, expect, tol) {
  const bad = [];
  let worst = 0;
  for (const [k, want] of Object.entries(expect)) {
    const got = get(out, k);
    const d = typeof got === 'number' ? (got === want ? 0 : Math.abs(got - want) / Math.max(Math.abs(want), 1)) : Infinity;
    worst = Math.max(worst, d);
    if (!(d <= tol)) bad.push(`${k}: got ${got}, want ${want}`);
  }
  return { bad, worst };
}
// The published correlations are rounded to 4 decimals (cocor computed from the raw data), so the published result is
// checked against the range the engine gives over every corner of r +- 0.00005, widened by half the last printed digit.
export function published(f, input, keys, want) {
  const outs = [];
  for (let c = 0; c < 2 ** keys.length; c++) {
    const q = { ...input };
    keys.forEach((k, i) => { q[k] += (c >> i & 1 ? 0.00005 : -0.00005); });
    outs.push(f(q));
  }
  for (const [path, value] of Object.entries(want)) {
    const g = o => path.split('.').reduce((v, k) => v[k], o), v = outs.map(g);
    const lo = Math.min(...v) - 0.00005, hi = Math.max(...v) + 0.00005;
    assert.ok(lo <= value && value <= hi, `${path}: published ${value}, engine ${lo} to ${hi}`);
  }
  return f(input);
}
