// Published worked examples, each at the precision its source prints. Sources and exact locations: REFERENCES.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';

const qc = createQc({ dist: await load() });
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const units = (means, n = 12) => Array.from({ length: n }, () => means.slice()); // identical units: CV 0, means as given

test('Howe k: NIST e-Handbook 7.2.6.3 worked example (p 0.90, confidence 0.99, N 43) prints k2 = 2.217', () => {
  const h = Array.from({ length: 43 }, (_, i) => i);
  const t = qc.trend.timePoint(h, [0], { coverage: 0.9, confidence: 0.99 });
  assert.equal(round(t.k, 3), 2.217);
});

// f1 and f2 on seeded synthetic profiles (the Athens 2019 slide profiles are no longer stored: unclear licence, data
// audit 19 November 2026). Checked against the FDA 1997 formulas written out here: f1 = 100 sum|R - T| / sum R,
// f2 = 50 log10(100 / sqrt(1 + mean (R - T)^2)); truncation keeps points up to the first at or above 85 % in both.
test('f1, f2: seeded synthetic profiles against the FDA 1997 formulas, with and without truncation at 85 %', () => {
  let seed = 20261119; const u = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 5; k++) {
    let r = 0, t = 0; const R = [], T = [];
    for (let i = 0; i < 10; i++) { r = Math.min(100, r + 4 + 14 * u()); t = Math.min(100, t + 4 + 14 * u()); R.push(Math.round(r * 10) / 10); T.push(Math.round(t * 10) / 10); }
    const f1 = (a, b) => 100 * a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.reduce((s, v) => s + v, 0);
    const f2 = (a, b) => 50 * Math.log10(100 / Math.sqrt(1 + a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length));
    const all = qc.dissolution(units(R), units(T));
    assert.ok(Math.abs(all.f1 - f1(R, T)) < 1e-12, `f1 ${k}`);
    if (all.f2 !== null) assert.ok(Math.abs(all.f2 - f2(R, T)) < 1e-12, `f2 ${k}`); // plain f2 is refused with two or more points above 85 %
    const cut = qc.dissolution(units(R), units(T), { truncateAt85: true });
    let m = R.findIndex((v, i) => v >= 85 && T[i] >= 85); m = m < 0 ? R.length : m + 1;
    assert.equal(cut.pointsUsed, m, `points ${k}`);
    assert.ok(Math.abs(cut.f2 - f2(R.slice(0, m), T.slice(0, m))) < 1e-12, `truncated ${k}`);
  }
});

// USP <905> Table 2 (published text): AV = ks when 98.5 <= X <= 101.5; 98.5 - X + ks when X < 98.5; X - 101.5 + ks when X > 101.5
// (T <= 101.5); for T > 101.5 the upper reference is T. k = 2.4 (n 10), 2.0 (n 30), L1 15.0, L2 25.0.
const spread = (mean, sd, n) => { // n values (even) with exactly this mean and sample SD
  const half = n / 2, base = Array.from({ length: half }, (_, i) => i + 1), ss = base.reduce((s, v) => s + v * v, 0) * 2;
  const f = sd * Math.sqrt(n - 1) / Math.sqrt(ss);
  return base.flatMap(a => [mean + a * f, mean - a * f]);
};
test('USP <905> AV: USP FAQ example (mean 105.9, SD 5.0) prints AV 16.4 and the 20 more units are tested', () => {
  const r = qc.contentUniformity(spread(105.9, 5.0, 10));
  assert.equal(round(r.stage1.mean, 1), 105.9); assert.equal(round(r.stage1.sd, 1), 5.0);
  assert.equal(round(r.stage1.AV, 1), 16.4); assert.equal(r.stage1.pass, false); assert.equal(r.stage2Needed, true);
});
test('USP <905> AV: the published case formulas of Table 2', () => {
  const av = (m, s, T) => qc.contentUniformity(spread(m, s, 10), null, T ? { T } : {}).stage1.AV;
  assert.ok(Math.abs(av(100, 2, 0) - 2.4 * 2) < 1e-9);               // 98.5 <= X <= 101.5: ks
  assert.ok(Math.abs(av(96, 2, 0) - (98.5 - 96 + 2.4 * 2)) < 1e-9);  // X < 98.5
  assert.ok(Math.abs(av(104, 2, 0) - (104 - 101.5 + 2.4 * 2)) < 1e-9); // X > 101.5, T <= 101.5
  assert.ok(Math.abs(av(103, 2, 104) - 2.4 * 2) < 1e-9);             // T = 104 (> 101.5), 98.5 <= X <= T: ks
  assert.ok(Math.abs(av(106, 2, 104) - (106 - 104 + 2.4 * 2)) < 1e-9); // X > T
  const r = qc.contentUniformity(spread(100, 2, 10), spread(100, 2, 20));
  assert.equal(r.stage2.k, 2.0); assert.equal(r.stage1.L1, 15.0); assert.equal(r.stage2.L2, 25.0);
});
