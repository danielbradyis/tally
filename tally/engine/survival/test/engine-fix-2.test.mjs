// Fault confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (row 18): Kaplan-Meier limits with
// a cluster column. Reference: engine-fix-2-km-cluster-r.json, made by engine-fix-2-km-cluster.R
// (R 4.3.3, survival 3.5.8: survfit(..., cluster =, conf.type = "log-log")).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const d = json('engine-fix-2-km-cluster-data.json'), R = json('engine-fix-2-km-cluster-r.json');
const near = (got, want, label, rel = 1e-9) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('row 18: km with a cluster column gives robust SE, log-log limits and median limits (R survfit cluster =)', () => {
  const r = sv.km(d, { at: R.groups.a.times });
  assert.equal(r.variance, 'cluster-robust');
  for (const g of r.groups) {
    const e = R.groups[g.group];
    g.at.forEach((a, i) => {
      near(a.survival, e.survival[i], g.group + ' S ' + i); near(a.se, e.se[i], g.group + ' se ' + i);
      near(a.lower, e.lower[i], g.group + ' lower ' + i); near(a.upper, e.upper[i], g.group + ' upper ' + i);
    });
    near(g.median, e.median, g.group + ' median'); near(g.medianLower, e.medianLower, g.group + ' median lower'); near(g.medianUpper, e.medianUpper, g.group + ' median upper');
  }
});

test('row 18: without a cluster column the Greenwood limits are unchanged (0.498467 to 0.741070 at t = 0.5, group a)', () => {
  const r = sv.km({ time: d.time, event: d.event, group: d.group }, { at: [0.5] });
  assert.equal(r.variance, 'greenwood');
  near(r.groups[0].at[0].lower, 0.498467, 'lower', 1e-6); near(r.groups[0].at[0].upper, 0.741070, 'upper', 1e-6);
});

// Fix round 1, item 6: the robust variance keeps running totals per cluster (rows x log rows), not rows x event times.
test('row 18 (round 1): robust KM on 20,000 rows is fast and equals the formula summed row by row (ties, censoring, late entry)', () => {
  let seed = 7; const u = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed + 0.5) / 2147483648; };
  const make = (n, G, late) => {
    const time = [], event = [], cluster = [], start = [];
    for (let i = 0; i < n; i++) { const s = late ? Math.floor(u() * 3) : 0; start.push(s); time.push(s + 1 + Math.floor(u() * 40) / 4); event.push(u() < 0.7 ? 1 : 0); cluster.push('c' + Math.floor(u() * G)); }
    return late ? { start, time, event, cluster } : { time, event, cluster };
  };
  for (const late of [false, true]) {
    const d = make(400, 25, late), c = sv.km(d).groups[0], n = d.time.length, st = d.start || new Array(n).fill(-Infinity);
    const U = new Map(); let checked = 0;
    c.time.forEach((t, k) => {
      const atRisk = i => st[i] < t && d.time[i] >= t, Y = d.time.filter((_, i) => atRisk(i)).length, dd = c.nEvents[k];
      if (dd > 0 && Y > dd) for (let i = 0; i < n; i++) if (atRisk(i)) U.set(d.cluster[i], (U.get(d.cluster[i]) || 0) - ((d.event[i] && d.time[i] === t ? 1 : 0) - dd / Y) / (Y - dd));
      if (c.survival[k] > 0) { const want = c.survival[k] * Math.sqrt([...U.values()].reduce((a, v) => a + v * v, 0)); near(c.se[k], want, `late ${late}, se at ${t}`, 1e-10); checked++; }
    });
    assert.ok(checked > 20);
  }
  const big = make(20000, 2000, false); big.time = big.time.map(() => 1 + u() * 100); // every time distinct
  const t0 = performance.now(), r = sv.km(big), ms = performance.now() - t0;
  assert.equal(r.variance, 'cluster-robust'); assert.ok(r.groups[0].se.some(v => v > 0));
  assert.ok(ms < 1500, `20,000 rows took ${Math.round(ms)} ms`);
});
