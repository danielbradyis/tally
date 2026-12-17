// The one value-axis rule (job y-axis, 2 Dec 2026). Daniel's words: tally/docs/design/raw/2026-12-02-daniel-y-axis-start-at-zero-gap-at-top-other-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt
// and ...2026-12-02-daniel-b-fine-difference-panel-no-translation-what-jobs-to-start-trial-session_01UZiJVAZ31SkDs1S9pcysqa.txt.
// (a) bars from 0; (b) data near zero from 0, else a close range; (c) the top at the first nice tick; (d) log keeps its own rule; (e) the person's limits win.
// Replaces the step 0 pins (y-axis-today, same data sets), which recorded the old 8 to 16 gap. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src, FILES } from './load.mjs';

const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...FILES, 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'graphs-relate.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures;
F.make.preset = JSON.parse(fs.readFileSync(path.join(src, 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
export const SETS = {
  paired: [{ name: 'Before', values: [8.6, 9.4, 10.1, 11.2, 9.0, 10.5] }, { name: 'After', values: [12.0, 13.1, 14.0, 12.8, 11.9, 13.3] }],
  narrow: [{ name: 'A', values: [36, 36.4, 37, 37.5, 38] }, { name: 'B', values: [36.2, 36.8, 37.1, 37.7, 38] }],
  wide: [{ name: 'A', values: [0.2, 1.5, 3, 6, 9, 12] }, { name: 'B', values: [0.4, 2, 4, 7, 10, 11] }],
};
const axisOf = (graph, set) => { const r = F.make({ graph }, { yTitle: 'Y', groups: SETS[set] }); assert.ok(r.ok, r.reason); const a = r.axis; return [Math.round(a.from * 1000) / 1000, a.to, a.step]; };
// Changed 5 Dec 2026 (job report-figures) on Daniel's words (design/raw/2026-12-05-daniel-polish-screenshots-review-*): "your y-axis starts at 1.6
// and there's a value on 1.6, so it should not start at 1.6 but 1.5. So you can fully see the data point" (brief: "same at the top"). A value on the
// start takes the axis one step lower; a value on the top tick takes it half a step higher, with no tick of its own (the 2 Dec gap stays away).
const NOW = {
  dots: { paired: [8, 15, 2], narrow: [35, 39, 1], wide: [0, 15, 5] },
  box: { paired: [8, 15, 2], narrow: [35.5, 38.25, 0.5], wide: [0, 15, 5] },
  pairs: { paired: [8, 15, 2], narrow: [35.5, 38.25, 0.5], wide: [0, 15, 5] },
  bardots: { paired: [0, 15, 5], narrow: [0, 40, 10], wide: [0, 15, 5] },
  bar: { paired: [0, 15, 5], narrow: [0, 40, 10], wide: [0, 15, 5] },
};
for (const [graph, sets] of Object.entries(NOW)) for (const [set, want] of Object.entries(sets))
  test(`${graph} on the ${set} data has y axis ${want.join(', ')}`, () => assert.deepEqual(axisOf(graph, set), want));

const V = F.ticks.valueAxis, ax = (lo, hi, o) => { const r = V(lo, hi, o); return r && [r.from, r.to, r.step]; };
test('(a) bars start at 0 whatever the data (all above, all below, across)', () => {
  assert.deepEqual(ax(36, 38, { bars: true }), [0, 40, 10]);
  assert.deepEqual(ax(95, 100, { bars: true }).slice(0, 1), [0]);
  assert.equal(V(-14, -8, { bars: true }).to, 0);
  assert.ok(V(-3, 9, { bars: true }).from < 0 && V(-3, 9, { bars: true }).to > 9);
});
test('(b) other graphs: from 0 when the lowest is at most half the highest, else a close range from the tick at or below the lowest', () => {
  assert.equal(V(7, 14).from, 0);              // exactly half
  assert.equal(V(7.1, 14).from, 6);            // just over half: close range
  assert.deepEqual(ax(8.6, 14), [8, 15, 2]);         // 14 on the top tick: half a step above it (5 Dec 2026)
  assert.deepEqual(ax(36, 38), [35.5, 38.25, 0.5]);  // 36 on a tick: one step below; 38: half a step above
  assert.deepEqual(ax(1.6, 1.92), [1.5, 2, 0.1]);    // Daniel's example: 1.5, not 1.6
  assert.equal(V(0.2, 12).from, 0);
  // mirrored: all below zero
  assert.equal(V(-14, -7).to, 0);
  assert.ok(V(-14, -7.1).to < 0);
  // across zero: zero is always inside
  for (const [lo, hi] of [[-3, 9], [-0.5, 40], [-20, 0.1]]) { const r = V(lo, hi); assert.ok(r.from <= 0 && r.to >= 0 && r.from <= lo && r.to >= hi); }
});
test('(c) the top is the first nice tick at or above the highest value: the gap is under one step; 4 to 6 ticks', () => {
  for (const [lo, hi] of [[8.6, 14], [36, 38], [0.2, 12], [0, 14], [5, 20], [1, 100], [0.01, 0.13], [3, 47], [120, 190], [-3, 9], [-14, -2]]) {
    const r = V(lo, hi), ticks = Math.floor((r.to - r.from) / r.step + 1e-9) + 1;   // labelled ticks (a half step at the top has none)
    assert.ok(r.to >= hi - 1e-9 && r.to - hi < r.step - 1e-9, `${lo}..${hi}: top ${r.to} step ${r.step}`);
    assert.ok(r.from < lo - 1e-9 || r.from === 0, `${lo}..${hi}: no value on the start ${r.from}`);
    assert.ok(ticks >= 4 && ticks <= 6, `${lo}..${hi}: ${ticks} ticks`);
    assert.ok(r.from <= lo + 1e-9, 'the low end is at or below the data');
  }
});
test('(c) the paired Result example no longer has an empty gap above its highest point', () => {
  const a = axisOf('pairs', 'paired'); assert.equal(a[1], 15);   // 14 is on the top tick: half a step above it, no empty band (5 Dec 2026)
});
test('(e) the person\'s own limits always win (a crop), one end or both', () => {
  assert.deepEqual(ax(8.6, 14, { from: 0 }), [0, 15, 5]);   // from the person's 0; the top is still the first nice tick
  assert.equal(V(8.6, 14, { to: 20 }).to, 20);
  assert.deepEqual(ax(8.6, 14, { from: 3, to: 9 }).slice(0, 2), [3, 9]);
  assert.deepEqual(ax(0.2, 12, { from: 5, step: 5 }), [5, 15, 5]);
  const r = F.make({ graph: 'bardots', yAxis: { from: 30 } }, { yTitle: 'Y', groups: SETS.narrow }); assert.ok(r.ok, r.reason); assert.equal(r.axis.from, 30);
  const c = F.make({ graph: 'dots', yAxis: { from: 30, to: 40 } }, { yTitle: 'Y', groups: SETS.narrow }); assert.ok(c.ok, c.reason); assert.deepEqual([c.axis.from, c.axis.to], [30, 40]);
});
test('(d) a log axis keeps its own rule: decades from logTicks; autoAxis and autoEnds leave a log axis alone (figure.js, k.scale)', () => {
  assert.equal(F.ticks.log(1.2, 130).from, 1); assert.equal(F.ticks.log(1.2, 130).to, 1000);
});
test('no range to choose from: null, the caller keeps its own (one repeated value, non-finite)', () => {
  assert.equal(V(5, 5), null); assert.equal(V(NaN, 3), null); assert.equal(V(0, 0), null);
});
test('the relate graphs (scatter, counts) use the same rule on y', () => {
  const pts = ys => ys.map((y, i) => ({ x: i + 1, y }));
  const sc = F.make({ graph: 'relate' }, { xTitle: 'X', yTitle: 'Y', points: pts([8.6, 10, 12, 14]) });
  assert.ok(sc.ok, sc.reason); assert.deepEqual([sc.axis.from, sc.axis.to], [8, 15]);
  const sz = F.make({ graph: 'relate' }, { xTitle: 'X', yTitle: 'Y', points: pts([0.2, 3, 8, 12]) });
  assert.ok(sz.ok, sz.reason); assert.equal(sz.axis.from, 0);
  const cr = F.make({ graph: 'relate', yAxis: { from: -5 } }, { xTitle: 'X', yTitle: 'Y', points: pts([0.2, 3, 8, 12]) });
  assert.ok(cr.ok, cr.reason); assert.equal(cr.axis.from, -5);
});

// Review round 1 (manager, 2 Dec 2026): the step follows the data's own scale; 4 to 6 ticks at every scale, nothing hidden above the highest value by more than one step.
test('(c) any scale: tiny and huge data still give 4 to 6 ticks and a top under one step above the highest value', () => {
  for (const [lo, hi] of [[1e-9, 3e-9], [0, 1e-12], [1e-12, 5e-12], [1e15, 1.1e15], [1e300, 1.5e300], [2e-7, 9e-7], [3e20, 9e20], [-4e-9, 5e-9], [-9e12, -5e12]]) {
    const r = V(lo, hi), ticks = Math.floor((r.to - r.from) / r.step + 1e-9) + 1;
    assert.ok(r && r.to > r.from && Number.isFinite(r.step), `${lo}..${hi}: a range`);
    assert.ok(ticks >= 4 && ticks <= 6, `${lo}..${hi}: ${ticks} ticks (step ${r.step}, ${r.from}..${r.to})`);
    const tol = 1e-9 * Math.max(Math.abs(lo), Math.abs(hi));
    assert.ok(r.to >= hi - tol && r.from <= lo + tol, `${lo}..${hi}: the data are inside ${r.from}..${r.to}`);
    assert.ok(r.to - hi < r.step * (1 + 1e-9) || (r.to === 0 && hi <= 0), `${lo}..${hi}: top ${r.to} is under one step above ${hi}`);
  }
});
