// Closed-form Sun-Abraham (event.mjs) against the direct path it replaced (test/event-oracle.mjs) at 1e-10
// relative on seeded random panels, and its speed on 5000 units x 30 periods.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
import { createEventStudy as createOracle } from './event-oracle.mjs';
const ev = createEventStudy({ did, dist }), orc = createOracle({ did, dist });

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function panel(seed, n, times, starts) {
  const r = rng(seed), norm = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const d = { id: [], t: [], y: [], g: [] };
  for (let i = 1; i <= n; i++) {
    const g = starts[Math.floor(r() * starts.length)], a = norm();
    for (const t of times) {
      d.id.push(i); d.t.push(t); d.g.push(g);
      d.y.push(a + 0.3 * t + (g > 0 && t >= g ? 1 + 0.2 * g + 0.4 * (t - g) : 0) + norm());
    }
  }
  return d;
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const cases = [
  ['never-treated', 1, 80, range(1, 8), [0, 3, 5, 7], {}],
  ['last-treated', 2, 90, range(1, 9), [0, 4, 6, 8], { controlGroup: 'lasttreated' }],
  ['no never-treated', 3, 70, range(1, 8), [3, 5, 7], {}],
  ['gapped periods', 4, 60, [1, 2, 4, 5, 7, 8], [0, 4, 7], {}],
  ['many cohorts', 5, 200, range(1, 12), [0, 2, 3, 4, 6, 8, 9, 11], {}],
];
for (const [name, seed, n, times, starts, opts] of cases) {
  test('closed-form Sun-Abraham equals the direct path at 1e-10: ' + name, () => {
    const d = panel(seed, n, times, starts), a = ev.sunAbraham(d, opts), b = orc.sunAbraham(d, opts);
    assert.equal(a.ok, true); assert.equal(b.ok, true);
    const pairs = [...a.cells.map((c, i) => [c, b.cells[i]]), ...a.byPeriod.map((c, i) => [c, b.byPeriod[i]]), [a.overall, b.overall]];
    assert.equal(a.cells.length, b.cells.length); assert.equal(a.byPeriod.length, b.byPeriod.length);
    for (const [x, y] of pairs) for (const f of ['estimate', 'se', 'lower', 'upper']) assert.ok(close(x[f], y[f], 1e-10, 1e-13), name + ' ' + f + ' ' + x[f] + ' vs ' + y[f]);
  });
}
test('Sun-Abraham, 5000 units x 30 periods, 6 cohorts: under 1 s', () => {
  const d = panel(9, 5000, range(1, 30), [0, 5, 10, 15, 20, 25, 28]);
  const t0 = performance.now(), s = ev.sunAbraham(d), ms = performance.now() - t0;
  assert.equal(s.ok, true);
  assert.equal(s.cells.length, 6 * 29);
  assert.ok(ms < 1000, 'took ' + ms.toFixed(0) + ' ms');
});
