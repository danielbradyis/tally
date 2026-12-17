// Figures block F3: the graphs of section 7.2 built so far (`dots`, `box`). Geometry by numbers, golden SVGs, edge
// cases, and every drawn number against NumPy and SciPy (refs-graphs.json, from make-graph-refs.py), not stats.js.
// Run from tally/:  npm test      Golden files: UPDATE_GOLDEN=1 node --test tests/figures/graphs.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { here, tally, src, FILES, fixtureFigure } from './load.mjs';

/* The figure modules plus stats.js and graphs.js in one context, as the page will load them. */
function loadAll() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
  for (const f of [...FILES, 'graphs.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
  return ctx.TallyFigures;
}
const F = loadAll();
const G = F.graphs;
const REF = JSON.parse(fs.readFileSync(path.join(here, 'refs-graphs.json'), 'utf8'));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg || ''} ${a} is not within ${tol} of ${b}`);
const plain = x => JSON.parse(JSON.stringify(x));
const fig = (opts = {}, presetId) => { const f = fixtureFigure(F, presetId); Object.assign(f.options, opts); return f; };
const two = { yTitle: 'Cholesterol (mg/dL)', xTitle: 'Diet', desc: 'Dots are individual mice.',
  groups: [{ name: 'Chow', values: REF.sets.chow }, { name: 'High fat', values: REF.sets['high-fat'] }] };
const TOL = 1e-12;

/* ---------- the numbers drawn, against NumPy and SciPy ---------- */
test('dots: mean and 95% CI equal SciPy (t interval) for every reference set', () => {
  for (const [k, r] of Object.entries(REF.refs)) {
    const s = G.summarise(REF.sets[k], { average: 'mean', intervals: 'ci95' });
    assert.equal(s.n, r.n); close(s.at, r.mean, TOL, k);
    if (r.n > 1) { close(s.lo, r.ciLo, 1e-10, k + ' lo'); close(s.hi, r.ciHi, 1e-10, k + ' hi'); }
    else { assert.equal(s.lo, null); assert.equal(s.hi, null); }
  }
});
test('dots: mean and SD, median and quartiles equal NumPy for every reference set', () => {
  for (const [k, r] of Object.entries(REF.refs)) {
    const sd = G.summarise(REF.sets[k], { average: 'mean', intervals: 'sd' });
    if (r.n > 1) { close(sd.lo, r.mean - r.sd, TOL, k); close(sd.hi, r.mean + r.sd, TOL, k); } else assert.equal(sd.lo, null);
    const q = G.summarise(REF.sets[k], { average: 'median', intervals: 'quartiles' });
    close(q.at, r.median, TOL, k); close(q.lo, r.q1, TOL, k); close(q.hi, r.q3, TOL, k);
  }
});
test('box: quartiles, median and Tukey whiskers equal NumPy for every reference set', () => {
  for (const [k, r] of Object.entries(REF.refs)) {
    const b = G.boxNumbers(REF.sets[k]);
    close(b.median, r.median, TOL, k); close(b.q1, r.q1, TOL, k); close(b.q3, r.q3, TOL, k);
    close(b.lo, r.whiskerLo, TOL, k); close(b.hi, r.whiskerHi, TOL, k); assert.equal(b.beyond, r.beyond, k);
  }
});

test('violin: bandwidth and density equal SciPy gaussian_kde at every drawn height', () => {
  for (const [k, r] of Object.entries(REF.kde)) {
    const v = G.violinNumbers(REF.sets[k]);
    close(v.bw, r.bw, 1e-12, k);
    assert.equal(v.at.length, r.at.length);
    v.at.forEach((t, j) => { close(t, r.at[j], 1e-12, k); close(v.density[j], r.density[j], 1e-9, k + ' density'); });
  }
});

/* ---------- options ---------- */
test('dots options: defaults and refused combinations (no SEM; no mean with quartiles)', () => {
  assert.deepEqual(plain(G.summaryKind({})), { ok: true, average: 'mean', intervals: 'ci95' });
  assert.deepEqual(plain(G.summaryKind({ average: 'median' })), { ok: true, average: 'median', intervals: 'quartiles' });
  for (const o of [{ intervals: 'sem' }, { intervals: 'quartiles' }, { average: 'median', intervals: 'sd' }, { average: 'mode' }])
    assert.deepEqual(plain(G.dots(fig(o), two)), { ok: false, reason: 'option-not-allowed' }, JSON.stringify(o));
});

/* ---------- geometry by numbers ---------- */
test('dots geometry: mean line and interval sit at the scale positions of the SciPy numbers, beside every point', () => {
  const r = G.dots(fig(), two);
  assert.ok(r.ok);
  const y = r.frame.y, d = F.units.mmToPt(fixtureFigure(F).style.points.size);
  for (const [i, k] of [[0, 'chow'], [1, 'high-fat']]) {
    const m = r.layout[i].mark, ref = REF.refs[k];
    close(m.at, y(ref.mean), 1e-9); close(m.lo, y(ref.ciLo), 1e-9); close(m.hi, y(ref.ciHi), 1e-9);
    close(m.x2 - m.x1, F.units.mmToPt(2.4), 1e-9);
    assert.ok(F.points.clearance(r.layout[i].points, d / 2, m, 1) > 0, 'a point is under the mark');
    r.layout[i].points.forEach((p, j) => close(p.y, y(two.groups[i].values[j]), 1e-9));   // every value at its exact place
  }
  // drawn into the SVG: the interval as one vertical line per group, the mean as one horizontal line
  const intervals = r.svg.match(/<g data-el="interval">(.*?)<\/g>/)[1].match(/<line /g).length;
  const means = r.svg.match(/<g data-el="summary">(.*?)<\/g>/)[1].match(/<line /g).length;
  assert.equal(intervals, 2); assert.equal(means, 2);
  assert.equal((r.svg.match(/<circle /g) || []).length, 20);
});
test('box geometry: box ends, median and whisker ends at the scale positions of NumPy numbers; points inside the box width', () => {
  const data = { groups: [{ name: 'S', values: REF.sets.skewed }, { name: 'C', values: REF.sets.chow }] };
  const r = G.box(fig(), data);
  assert.ok(r.ok);
  const y = r.frame.y, d = F.units.mmToPt(fixtureFigure(F).style.points.size);
  for (const [i, k] of [[0, 'skewed'], [1, 'chow']]) {
    const b = r.layout[i].box, ref = REF.refs[k];
    close(b.q1, y(ref.q1), 1e-9); close(b.q3, y(ref.q3), 1e-9); close(b.median, y(ref.median), 1e-9);
    close(b.lo, y(ref.whiskerLo), 1e-9); close(b.hi, y(ref.whiskerHi), 1e-9);
    close(b.x2 - b.x1, r.frame.x.bandwidth * 0.5, 1e-9);
    for (const p of r.layout[i].points) assert.ok(p.x - d / 2 >= b.x1 - 1e-9 && p.x + d / 2 <= b.x2 + 1e-9, 'a point outside the box width');
  }
  // the values beyond the whiskers are still drawn as points (every point shown); no separate outlier mark
  assert.equal((r.svg.match(/<circle /g) || []).length, REF.sets.skewed.length + REF.sets.chow.length);
  // points are drawn after (over) the box, and the box has no fill
  assert.ok(r.svg.indexOf('data-el="points"') > r.svg.indexOf('data-el="summary"'));
  assert.match(r.svg, /<rect x="[^"]+" y="[^"]+" width="[^"]+" height="[^"]+" fill="none"/);
});

test('violin geometry: symmetric outline, width = density times one shared scale, ends at the smallest and largest value', () => {
  const r = G.violin(fig(), two);
  assert.ok(r.ok);
  const half = r.frame.x.bandwidth * 0.4;
  let widest = 0;
  r.layout.forEach((g, i) => {
    const c = r.frame.x(i), nb = r.numbers[i], o = g.outline, vals = two.groups[i].values;
    o.x.forEach((x, j) => { close(x - c, nb.density[j] * r.scale, 1e-9); widest = Math.max(widest, x - c); close(o.y[j], r.frame.y(nb.at[j]), 1e-9); });
    close(o.y[0], r.frame.y(Math.min(...vals)), 1e-9); close(o.y[o.y.length - 1], r.frame.y(Math.max(...vals)), 1e-9);
  });
  close(widest, half, 1e-9);   // the highest density of all groups reaches the full half-width
  // one shared scale: each trimmed density integrates (trapezium rule) to between 0.8 and 1, so areas compare
  for (const nb of r.numbers) { let a = 0; for (let j = 1; j < nb.at.length; j++) a += (nb.at[j] - nb.at[j - 1]) * (nb.density[j] + nb.density[j - 1]) / 2; assert.ok(a > 0.8 && a <= 1, 'area ' + a); }
  assert.equal((r.svg.match(/<path [^>]*fill="none"/g) || []).length, 2);
  assert.ok(r.svg.indexOf('data-el="points"') > r.svg.indexOf('data-el="summary"'));
});
test('violin: tied values give no outline and a no-spread warning; points still drawn', () => {
  const r = G.violin(fig(), { groups: [{ name: 'a', values: REF.sets.tied }, { name: 'b', values: REF.sets.chow }] });
  assert.ok(r.ok); assert.equal(r.layout[0].outline, null); assert.ok(r.warnings.some(w => w.code === 'no-spread' && w.group === 0));
  assert.equal((r.svg.match(/<circle /g) || []).length, REF.sets.tied.length + REF.sets.chow.length);
});

/* ---------- edge cases (those F2's review found, for these graphs) ---------- */
for (const graph of ['dots', 'box', 'violin']) {
  const draw = (data, o) => G[graph](fig(o), data);
  test(`${graph}: empty data, non-finite and bad input give a reason code, never a throw`, () => {
    for (const [data, reason] of [
      [undefined, 'bad-input'], [{}, 'bad-input'], [{ groups: [] }, 'no-data'], [{ groups: [{ name: 'a', values: [] }] }, 'no-data'],
      [{ groups: [{ name: 'a', values: [1, NaN] }] }, 'not-finite'], [{ groups: [{ name: 'a', values: [1, Infinity] }] }, 'not-finite'],
      [{ groups: [{ name: 'a', values: [1, -Infinity] }] }, 'not-finite'], [{ groups: [{ name: 'a', values: [1, '2'] }] }, 'not-finite'],
      [{ groups: [{ name: 'a', values: [1, null] }] }, 'not-finite'], [{ groups: [{ name: 7, values: [1] }] }, 'bad-input'],
      [{ groups: [{ name: 'a', values: 'x' }] }, 'bad-input'], [{ groups: [null] }, 'bad-input'],
      [{ groups: [{ name: 'a'.repeat(201), values: [1] }] }, 'bad-input'], [{ yTitle: 'x'.repeat(501), groups: [{ name: 'a', values: [1] }] }, 'bad-input'],
      [{ groups: Array.from({ length: 101 }, (_, i) => ({ name: 'g' + i, values: [i] })) }, 'too-many-groups'],
      [{ groups: [{ name: 'a', values: new Array(G.MAX_VALUES + 1).fill(1) }] }, 'too-many-values'],
    ]) assert.deepEqual(plain(draw(data)), { ok: false, reason }, JSON.stringify(data && data.groups && data.groups.length > 3 ? '(large)' : data));
  });
  test(`${graph}: one value draws a mark and a warning, no interval`, () => {
    const r = draw({ groups: [{ name: 'a', values: [42] }] });
    assert.ok(r.ok);
    assert.deepEqual(plain(r.warnings), [{ code: 'too-few-values', group: 0 }]);
    assert.equal((r.svg.match(/<circle /g) || []).length, 1);
    assert.ok(!/data-el="interval"/.test(r.svg), 'an interval was drawn for one value');
  });
  test(`${graph}: tied values (all equal) draw at one place, with a usable axis`, () => {
    const r = draw({ groups: [{ name: 'a', values: REF.sets.tied }, { name: 'b', values: REF.sets.tied.map(v => v + 1) }] });
    assert.ok(r.ok);
    const ys = r.layout[0].points.map(p => p.y);
    assert.ok(ys.every(v => v === ys[0]));
    const xs = r.layout[0].points.map(p => p.x).sort((a, b) => a - b);
    const d = F.units.mmToPt(fixtureFigure(F).style.points.size);
    if (!r.layout[0].squeezed) for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= d - 1e-9, 'tied points overlap');
  });
  test(`${graph}: an empty group keeps its place and is warned of`, () => {
    const r = draw({ groups: [{ name: 'a', values: REF.sets.chow }, { name: 'b', values: [] }] });
    assert.ok(r.ok);
    assert.ok(r.warnings.some(w => w.code === 'empty-group' && w.group === 1));
    assert.match(r.svg, />b<\/text>/);
  });
  test(`${graph}: very many values (200,000) draw in time, with see-through or spread points`, () => {
    const vals = Array.from({ length: 200000 }, (_, i) => Math.sin(i) * 10 + (i % 7));
    const t0 = Date.now(), r = draw({ groups: [{ name: 'a', values: vals.slice(0, 100000) }, { name: 'b', values: vals.slice(100000) }] });
    assert.ok(r.ok); assert.ok(Date.now() - t0 < 20000, 'too slow');
    assert.match(r.svg, /fill-opacity="0\.\d+"/);
  });
  test(`${graph}: a value outside the person's axis ends is warned of`, () => {
    const f = fig(); f.style.ticks.y.from = 90; f.style.ticks.y.to = 200;
    const r = G[graph](f, two);
    assert.ok(r.ok); assert.ok(r.warnings.some(w => w.code === 'outside-axis' && w.group === 0));
  });
  test(`${graph}: text from the data is escaped; no script or event handler reaches the SVG`, () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(1)>&"\'';
    const r = draw({ yTitle: evil, xTitle: evil, desc: evil, groups: [{ name: evil, values: [1, 2, 3] }] });
    assert.ok(r.ok);
    assert.ok(!/<script|<img|<foreignObject/i.test(r.svg));
    const names = [...r.svg.matchAll(/<[a-z]+((?:\s+[a-z-]+="[^"<>]*")*)\s*\/?>/gi)].flatMap(m => [...m[1].matchAll(/\s([a-z-]+)=/gi)].map(a => a[1]));
    assert.ok(names.length > 10 && names.every(n => !/^on/i.test(n)), 'an event attribute');
    assert.equal((r.svg.match(/</g) || []).length, (r.svg.match(/<\/?[a-z]+[\s>/]/gi) || []).length, 'a stray < outside a tag');
    assert.match(r.svg, /&lt;script&gt;/);
  });
  test(`${graph}: log axis refuses values at or below zero`, () => {
    const f = fig(); f.style.ticks.y.scale = 'log';
    assert.deepEqual(plain(G[graph](f, { groups: [{ name: 'a', values: [1, 0, 3] }] })), { ok: false, reason: 'log-not-above-zero' });
    assert.ok(G[graph](f, two).ok);
  });
}
test('dots: a mean with SD on a log axis whose lower end falls to zero or below is refused, not drawn wrong', () => {
  const f = fig({ intervals: 'sd' }); f.style.ticks.y.scale = 'log';
  assert.deepEqual(plain(G.dots(f, { groups: [{ name: 'a', values: [0.1, 0.2, 10] }] })), { ok: false, reason: 'log-not-above-zero' });
});
test('dots and box: same input gives the same SVG (deterministic)', () => {
  for (const g of ['dots', 'box', 'violin']) assert.equal(G[g](fig(), two).svg, G[g](fig(), two).svg);
});
test('dots and box: overrides hide or recolour points, summary and interval', () => {
  for (const g of ['dots', 'box', 'violin']) {
    const f = fig(); f.overrides = { interval: { hidden: true }, summary: { colour: '#123456' } };
    const r = G[g](f, two);
    assert.ok(!/data-el="interval"/.test(r.svg)); assert.match(r.svg, /stroke="#123456"/);
  }
});

/* ---------- golden SVGs ---------- */
const GOLD = [
  ['graph-dots-ci', () => G.dots(fig(), two)],
  ['graph-dots-median', () => G.dots(fig({ average: 'median' }), two)],
  ['graph-violin', () => G.violin(fig(), { yTitle: 'Response (units)', xTitle: 'Group', groups: [{ name: 'Skewed', values: REF.sets.skewed.map(v => 100 + 10 * v) }, { name: 'Chow', values: REF.sets.chow }, { name: 'High fat', values: REF.sets['high-fat'] }] })],
  ['graph-box', () => G.box(fig(), { yTitle: 'Response (units)', xTitle: 'Group', groups: [{ name: 'Skewed', values: REF.sets.skewed.map(v => 100 + 10 * v) }, { name: 'Chow', values: REF.sets.chow }, { name: 'High fat', values: REF.sets['high-fat'] }] })],
];
for (const [name, make] of GOLD) {
  test(`golden SVG: ${name}`, () => {
    const s = make().svg + '\n', file = path.join(here, 'golden', name + '.svg');
    if (process.env.UPDATE_GOLDEN) fs.writeFileSync(file, s);
    assert.equal(s, fs.readFileSync(file, 'utf8'));
  });
}
test('every group in a figure draws its points alike: one overlap treatment for all', () => {
  for (const g of ['dots', 'box', 'violin']) {
    const r = G[g](fig(), { groups: [{ name: 'a', values: REF.sets.tied.concat(REF.sets.tied, REF.sets.tied) }, { name: 'b', values: [1, 9] }] });
    assert.ok(r.ok);
    const marks = r.svg.match(/<g data-el="points">(.*?)<\/g>/)[1].match(/<circle[^>]*>/g).map(m => m.replace(/ c[xy]="[^"]*"/g, '').replace(/ (fill|stroke)="#[0-9a-f]{6}"/g, ''));
    assert.equal(new Set(marks).size, 1, g + ': ' + [...new Set(marks)].join(' | '));
  }
});
test('review F3 fix: the most values allowed draw at most 20,000 points, fast and small, with summaries from every value', () => {
  assert.equal(G.MAX_VALUES, 200000); assert.equal(G.MAX_POINTS, 20000);
  const vals = Array.from({ length: G.MAX_VALUES }, (_, i) => Math.sin(i) * 100);
  const data = { groups: [{ name: 'a', values: vals.slice(0, 150000) }, { name: 'b', values: vals.slice(150000) }] };
  // Time against 20,000 values drawn the same way in this process (best of three each), so load on the machine slows both alike: 10x the values is 10x the time if linear, 100x if quadratic; the limit is 12x plus 50 ms (the drawing is capped at 20,000 points, so the real ratio is near 2x).
  const bestMs = (g, d) => { let m = Infinity; for (let k = 0; k < 3; k++) { const t0 = performance.now(); G[g](fig(), d); m = Math.min(m, performance.now() - t0); } return m; };
  const small = { groups: [{ name: 'a', values: vals.slice(0, 15000) }, { name: 'b', values: vals.slice(15000, 20000) }] };
  for (const g of ['dots', 'box', 'violin']) {
    const r = G[g](fig(), data);
    assert.ok(r.ok);
    let base, big;   // measured again (up to three times) if a burst of load from another job spoils one try
    for (let k = 0; k < 3; k++) { base = bestMs(g, small); big = bestMs(g, data); if (big <= 12 * base + 50) break; }
    assert.ok(big <= 12 * base + 50, g + ' too slow: ' + Math.round(big) + ' ms against ' + Math.round(base) + ' ms for a tenth of the values');
    const circles = (r.svg.match(/<circle /g) || []).length;
    assert.ok(circles <= G.MAX_POINTS && circles >= G.MAX_POINTS - 2, g + ' ' + circles);
    assert.ok(r.svg.length < 4e6, g + ' SVG ' + r.svg.length);
    assert.ok(r.warnings.some(w => w.code === 'points-thinned'));
    assert.equal(r.numbers[0].n, 150000);   // summaries use every value
    const ys = r.layout[0].points.map(p => p.y);   // the extremes are still drawn
    const ext = a => a.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [Infinity, -Infinity]);
    const [vLo, vHi] = ext(data.groups[0].values), [yLo, yHi] = ext(ys);
    close(yLo, r.frame.y(vHi), 1e-9); close(yHi, r.frame.y(vLo), 1e-9);
  }
  assert.deepEqual(plain(G.dots(fig(), { groups: [{ name: 'a', values: new Array(G.MAX_VALUES + 1).fill(1) }] })), { ok: false, reason: 'too-many-values' });
});
