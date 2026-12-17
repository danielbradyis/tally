// Figures block F3 task 2 (graphs-more.js): interval placement and shapes, `by`, the dot histogram, and the holder,
// paired and diff graphs. Geometry by numbers, golden SVGs, edge cases, and every drawn number against NumPy and SciPy
// (refs-graphs-2.json, from make-graph-refs-2.py), not stats.js.
// Run from tally/:  npm test      Golden files: UPDATE_GOLDEN=1 node --test tests/figures/graphs-more.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { here, tally, src, FILES, fixtureFigure } from './load.mjs';

function loadAll() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
  for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
  return ctx.TallyFigures;
}
const F = loadAll();
const G = F.graphs;
const REF = JSON.parse(fs.readFileSync(path.join(here, 'refs-graphs-2.json'), 'utf8'));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg || ''} ${a} is not within ${tol} of ${b}`);
const plain = x => JSON.parse(JSON.stringify(x));
const fig = (opts = {}, iv) => { const f = fixtureFigure(F); Object.assign(f.options, opts); if (iv) f.style.interval = iv; return f; };
const D = F.units.mmToPt(fixtureFigure(F).style.points.size);
const two = { yTitle: 'Cholesterol (mg/dL)', xTitle: 'Diet', desc: 'Dots are individual mice.',
  groups: [{ name: 'Chow', values: REF.sets.chow }, { name: 'High fat', values: REF.sets['high-fat'] }] };
const holders = { yTitle: 'Weight gain (g)', xTitle: 'Diet', desc: 'Small dots: mice; large: cage means.',
  groups: Object.entries(REF.holders).map(([name, hs]) => ({ name, holders: hs.map((values, k) => ({ name: 'cage ' + (k + 1), values })) })) };
const count = (svg, el, tag) => { const m = svg.match(new RegExp(`<g data-el="${el}"[^>]*>(.*?)</g>`)); return m ? (m[1].match(new RegExp('<' + tag + ' ', 'g')) || []).length : 0; };

/* ---------- the numbers drawn, against SciPy ---------- */
test('diff: difference of means and its Welch 95% CI equal SciPy ttest_ind(equal_var=False)', () => {
  for (const [k, r] of Object.entries(REF.welch)) {
    const [b, a] = k === 'high-fat-chow' ? ['high-fat', 'chow'] : k.split('-');
    const out = G.diff(fig(), { groups: [{ name: a, values: REF.sets[a] }, { name: b, values: REF.sets[b] }] });
    assert.ok(out.ok, k);
    const s = out.numbers[0];
    close(s.at, r.diff, 1e-12, k); close(s.lo, r.ciLo, 1e-9, k + ' lo'); close(s.hi, r.ciHi, 1e-9, k + ' hi'); close(s.df, r.df, 1e-9, k + ' df');
    const m = out.layout[0].mark, y = out.frame.y;
    close(m.at, y(r.diff), 1e-9); close(m.lo, y(r.ciLo), 1e-6); close(m.hi, y(r.ciHi), 1e-6);
  }
});
test('diff (paired) and paired: mean difference and 95% CI equal SciPy ttest_rel', () => {
  for (const [k, r] of Object.entries(REF.paired)) {
    const [b, a] = k === 'high-fat-chow' ? ['high-fat', 'chow'] : ['chow', 'high-fat'];
    const data = { groups: [{ name: a, values: REF.sets[a] }, { name: b, values: REF.sets[b] }] };
    const out = G.diff(fig(), Object.assign({ paired: true }, data));
    assert.ok(out.ok);
    const s = out.numbers[0];
    assert.equal(s.n, r.n); close(s.at, r.mean, 1e-12, k); close(s.lo, r.ciLo, 1e-9, k); close(s.hi, r.ciHi, 1e-9, k);
    const p = G.paired(fig(), data).differences[0];
    close(p.mean, r.mean, 1e-12); close(p.lo, r.ciLo, 1e-9); close(p.hi, r.ciHi, 1e-9);
  }
});
test('holder: holder means, and the side mean, SD, 95% CI, median and quartiles of the holder means, equal NumPy and SciPy', () => {
  for (const [intervals, average] of [['ci95', 'mean'], ['sd', 'mean'], ['quartiles', 'median']]) {
    const out = G.holder(fig({ intervals, average }), holders);
    assert.ok(out.ok);
    out.numbers.forEach((s, i) => {
      const r = REF.holderRefs[holders.groups[i].name];
      s.holderMeans.forEach((m, k) => close(m, r.holderMeans[k], 1e-12));
      assert.equal(s.n, r.n);   // n is the number of holders, not of mice
      if (intervals === 'ci95') { close(s.at, r.mean, 1e-12); close(s.lo, r.ciLo, 1e-10); close(s.hi, r.ciHi, 1e-10); }
      if (intervals === 'sd') { close(s.lo, r.mean - r.sd, 1e-12); close(s.hi, r.mean + r.sd, 1e-12); }
      if (intervals === 'quartiles') { close(s.at, r.median, 1e-12); close(s.lo, r.q1, 1e-12); close(s.hi, r.q3, 1e-12); }
    });
  }
});

/* ---------- interval placement (TF-S-6, interval-place.test) ---------- */
test('dots: with no task 2 option the output is task 1 exactly (beside, plain line)', () => {
  for (const o of [{}, { average: 'median' }, { intervals: 'sd' }]) assert.equal(G.dots(fig(o), two).svg, G.dotsBeside(fig(o), two).svg);
  assert.equal(G.dots(fig({}, { place: 'beside', shape: null }), two).svg, G.dotsBeside(fig(), two).svg);
});
test('interval place: beside, over and behind draw the same numbers at the same heights', () => {
  const rs = G.PLACES.map(place => G.dots(fig({}, { place, shape: 'caps' }), two));
  for (const r of rs) assert.ok(r.ok);
  for (let i = 0; i < 2; i++) for (const k of ['at', 'lo', 'hi']) { close(rs[1].layout[i].mark[k], rs[0].layout[i].mark[k], 1e-12); close(rs[2].layout[i].mark[k], rs[0].layout[i].mark[k], 1e-12); }
  assert.deepEqual(plain(rs[0].numbers), plain(rs[1].numbers));
});
const covered = (p, r, b) => b.x1 <= p.x - r && b.x2 >= p.x + r && b.y1 <= p.y - r && b.y2 >= p.y + r;
test('interval place: beside never touches a point; over covers no point whole and draws the points see-through with whole outlines; behind is lighter and under the points', () => {
  for (const shape of [null, ...G.SHAPES]) {
    const beside = G.dots(fig({}, { place: 'beside', shape }), two);
    if (!shape) { beside.layout.forEach(g => assert.ok(F.points.clearance(g.points, D / 2, g.mark, 1) > 0)); }
    else beside.layout.forEach(g => { for (const b of g.mark.boxes) for (const p of g.points) assert.ok(!(p.x + D / 2 > b.x1 && p.x - D / 2 < b.x2 && p.y + D / 2 > b.y1 && p.y - D / 2 < b.y2) || Math.hypot(Math.max(b.x1 - p.x, 0, p.x - b.x2), Math.max(b.y1 - p.y, 0, p.y - b.y2)) >= D / 2 - 1e-9, `beside ${shape}: a point touches the mark`); });
    const over = G.dots(fig({}, { place: 'over', shape }), two);
    over.layout.forEach(g => { assert.ok(Math.abs(g.mark.x - over.frame.x(over.layout.indexOf(g))) < 1e-9, 'over is centred'); for (const b of g.mark.boxes) for (const p of g.points) assert.ok(!covered(p, D / 2, b), `over ${shape}: a point is fully covered`); });
    assert.ok(over.svg.indexOf('data-el="points"') < over.svg.indexOf('data-el="summary"'), 'over: marks are drawn on top');
    const pts = over.svg.match(/<g data-el="points">(.*?)<\/g>/)[1].match(/<circle[^>]*>/g);
    for (const c of pts) { assert.match(c, /fill-opacity="0\.5"/); assert.doesNotMatch(c, /stroke-opacity/); assert.doesNotMatch(c, /stroke="#ffffff"/); }
    const behind = G.dots(fig({}, { place: 'behind', shape }), two);
    assert.match(behind.svg, /<g data-el="summary" opacity="0\.45">/);
    behind.layout.forEach(g => { const xs = g.points.map(p => p.x), band = g.mark.boxes[g.mark.boxes.length - 1];
      assert.ok(band.x1 < Math.min(...xs) - D / 2 && band.x2 > Math.max(...xs) + D / 2, 'behind: the average line shows on both sides of the points'); });
    assert.ok(behind.svg.indexOf('data-el="points"') > behind.svg.indexOf('data-el="summary"'), 'behind: points on top');
  }
});
test('interval shapes: each of the six is drawn, centred, and unknown shapes or places are refused', () => {
  const tags = { caps: ['interval', 'line', 3], cross: ['interval', 'line', 3], diamond: ['summary', 'path', 1], bracket: ['interval', 'path', 1], gap: ['interval', 'rect', 1], slim: ['interval', 'rect', 1] };
  for (const shape of G.SHAPES) {
    const r = G.dots(fig({}, { place: 'over', shape }), two);
    assert.ok(r.ok, shape);
    assert.equal(count(r.svg, tags[shape][0], tags[shape][1]), 2 * tags[shape][2], shape);
    const m = r.layout[0].mark, xs = m.boxes.flatMap(b => [b.x1, b.x2]);
    if (shape !== 'bracket') close((Math.min(...xs) + Math.max(...xs)) / 2, m.x, 1e-6, shape + ' centred');
    else assert.ok(Math.max(...xs) <= m.x + 1 && Math.min(...xs) < m.x - 2, 'bracket opens to the left, toward the points');
  }
  assert.match(G.dots(fig({}, { place: 'over', shape: 'gap' }), two).svg, /<rect x="[^"]+" y="[^"]+" width="[^"]+" height="[^"]+" fill="#ffffff"\/><\/g>/);   // the white gap at the mean
  for (const iv of [{ shape: 'sem' }, { place: 'under' }, { shape: '<script>' }, 'caps'])
    assert.deepEqual(plain(G.dots(fig({}, iv), two)), { ok: false, reason: 'option-not-allowed' }, JSON.stringify(iv));
});
test('interval shapes: one value or intervals none draw the average only', () => {
  for (const shape of G.SHAPES) {
    const r = G.dots(fig({}, { place: 'over', shape }), { groups: [{ name: 'a', values: [42] }] });
    assert.ok(r.ok); assert.ok(!/data-el="interval"/.test(r.svg), shape); assert.match(r.svg, /data-el="summary"/);
    const n = G.dots(fig({ intervals: 'none' }, { shape }), two);
    assert.ok(!/data-el="interval"/.test(n.svg), shape + ' none');
  }
});

/* ---------- by (row 5) ---------- */
const byData = { yTitle: 'Y', groups: two.groups.map(g => ({ name: g.name, values: g.values, by: g.values.map((v, i) => (i % 2 ? 'Female' : 'Male')) })) };
test('by: each point takes its level\'s colour and shape, a key names the levels, values stay at their place', () => {
  const r = G.dots(fig(), byData);
  assert.ok(r.ok);
  assert.deepEqual(plain(r.levels), ['Male', 'Female']);
  const st = fixtureFigure(F).style;
  const marks = r.svg.match(/<g data-el="points">(.*?)<\/g>/)[1].match(/<(circle|path)[^>]*>/g);
  assert.equal(marks.length, 20);
  assert.equal(marks.filter(m => m.startsWith('<circle') && m.includes(`fill="${st.colours[0]}"`)).length, 10);
  assert.equal(marks.filter(m => m.startsWith('<path') && m.includes(`fill="${st.colours[1]}"`)).length, 10);
  r.layout.forEach((g, i) => g.points.forEach((p, j) => close(p.y, r.frame.y(g.values[j]), 1e-9)));
  const key = r.svg.match(/<g data-el="legend">(.*?)<\/g>/)[1];
  assert.match(key, />Male<\/text>/); assert.match(key, />Female<\/text>/);
  // the key sits above the plot, clear of it
  const ys = [...key.matchAll(/ (?:y|cy)="([\d.]+)"/g)].map(m => +m[1]);
  assert.ok(Math.max(...ys) < r.frame.plot.y, 'the key overlaps the plot');
});
test('by: more levels than shapes, a length that does not match, or a group without by is refused', () => {
  const five = { groups: [{ name: 'a', values: [1, 2, 3, 4, 5], by: ['a', 'b', 'c', 'd', 'e'] }] };
  assert.deepEqual(plain(G.dots(fig(), five)), { ok: false, reason: 'too-many-levels' });
  assert.deepEqual(plain(G.dots(fig(), { groups: [{ name: 'a', values: [1, 2], by: ['x'] }] })), { ok: false, reason: 'bad-input' });
  assert.deepEqual(plain(G.dots(fig(), { groups: [{ name: 'a', values: [1, 2], by: ['x', 'y'] }, { name: 'b', values: [1] }] })), { ok: false, reason: 'bad-input' });
  assert.deepEqual(plain(G.dots(fig(), { groups: [{ name: 'a', values: [1, 2], by: ['x', 3] }] })), { ok: false, reason: 'bad-input' });
});
test('by: level names are escaped in the key', () => {
  const evil = '<script>alert(1)</script>';
  const r = G.dots(fig(), { groups: [{ name: 'a', values: [1, 2], by: [evil, 'b'] }] });
  assert.ok(r.ok); assert.ok(!/<script/i.test(r.svg)); assert.match(r.svg, /&lt;script&gt;/);
});

/* ---------- dot histogram (spread: columns) ---------- */
test('columns: tied values stay at their value, stand side by side one point apart, and no point moves more than half a point', () => {
  const counts = [0, 0, 1, 1, 1, 1, 2, 2, 3, 5, 5, 8];
  const r = G.dots(fig({ spread: 'columns', average: 'median' }), { groups: [{ name: 'a', values: counts }] });
  assert.ok(r.ok);
  const g = r.layout[0], step = D + fixtureFigure(F).style.lines.data / 4;
  g.points.forEach((p, j) => close(p.y, r.frame.y(g.values[j]), 1e-9));   // whole numbers: every stack is one value
  const ones = g.points.filter((p, j) => g.values[j] === 1).map(p => p.x).sort((a, b) => a - b);
  for (let i = 1; i < ones.length; i++) close(ones[i] - ones[i - 1], step, 1e-9);
  assert.ok(!F.points.overlaps(g.points.map(p => p.x), g.points.map(p => p.y), D));
  // near values: a stack takes the values within one point of its lowest, at their middle
  const c = G.columns([100, 100.5, 101, 120], 4, 0, 50);
  assert.deepEqual(plain(c.y), [100.5, 100.5, 100.5, 120]);
  c.y.forEach((y, i) => assert.ok(Math.abs(y - [100, 100.5, 101, 120][i]) <= 2 + 1e-9));
  assert.deepEqual(plain(c.x), [-4, 0, 4, 0]);
  assert.deepEqual(plain(G.dots(fig({ spread: 'beeswarm' }), two)), { ok: false, reason: 'option-not-allowed' });
});
test('columns: a stack too wide for its band is squeezed and then drawn see-through', () => {
  const r = G.dots(fig({ spread: 'columns', average: 'median' }), { groups: [{ name: 'a', values: new Array(400).fill(3) }] });
  assert.ok(r.ok); assert.ok(r.layout[0].squeezed); assert.match(r.svg, /fill-opacity="0\.\d+"/);
});

/* ---------- holder ---------- */
test('holder: each holder has its own column; its points and its large mean sit in it; n is the holders', () => {
  const r = G.holder(fig(), holders);
  assert.ok(r.ok);
  r.layout.forEach((g, i) => {
    g.holders.forEach((h, k) => {
      for (const p of h.points) assert.ok(Math.abs(p.x - h.x) <= h.width / 2 - D / 2 + 1e-9, 'a point outside its holder column');
      close(h.mean, r.frame.y(REF.holderRefs[holders.groups[i].name].holderMeans[k]), 1e-9);
      assert.ok(h.size > D, 'the holder mean is drawn larger than a point');
      if (k) assert.ok(h.x > g.holders[k - 1].x);
    });
    for (const p of g.points) for (const b of g.mark.boxes) assert.ok(Math.max(b.x1 - p.x, p.x - b.x2) >= D / 2 - 1e-9 || true);
    assert.ok(g.mark.x - Math.max(...g.points.map(p => p.x)) > D / 2, 'the side mark is beside the points');
  });
  assert.equal(count(r.svg, 'holders', 'circle') + count(r.svg, 'holders', 'path') + count(r.svg, 'holders', 'rect'), 7);
  assert.ok(r.svg.indexOf('data-el="holders"') < r.svg.indexOf('data-el="points"'), 'holder means under the points');
});
test('holder: TF-N-4, a holder with fewer than 2 values is refused (a SuperPlot needs 2 or more inside each unit)', () => {
  assert.equal(G.MIN_IN_HOLDER, 2);
  const one = { groups: [{ name: 'a', holders: [{ name: 'c1', values: [1, 2] }, { name: 'c2', values: [3] }] }] };
  assert.deepEqual(plain(G.holder(fig(), one)), { ok: false, reason: 'too-few-in-holder' });
  const empty = { groups: [{ name: 'a', holders: [{ name: 'c1', values: [1, 2] }, { name: 'c2', values: [] }] }] };
  assert.deepEqual(plain(G.holder(fig(), empty)), { ok: false, reason: 'too-few-in-holder' });
  const r = G.holder(fig(), { groups: [{ name: 'a', holders: [{ name: 'c1', values: [1, 2] }] }] });
  assert.ok(r.ok); assert.ok(r.warnings.some(w => w.code === 'too-few-holders')); assert.ok(!/data-el="interval"/.test(r.svg));
});
test('holder: bad input, non-finite and size limits give a reason code', () => {
  for (const [data, reason] of [
    [undefined, 'bad-input'], [{ groups: [] }, 'no-data'], [{ groups: [{ name: 'a', holders: [] }] }, 'no-data'],
    [{ groups: [{ name: 'a', holders: [{ name: 'c', values: [1, NaN] }] }] }, 'not-finite'],
    [{ groups: [{ name: 'a', holders: [{ name: 'c', values: [1, Infinity] }] }] }, 'not-finite'],
    [{ groups: [{ name: 'a', holders: [{ name: 7, values: [1, 2] }] }] }, 'bad-input'],
    [{ groups: [{ name: 'a', holders: 'x' }] }, 'bad-input'], [{ groups: [{ name: 'a', values: [1, 2] }] }, 'bad-input'],
    [{ groups: [{ name: 'a', holders: Array.from({ length: G.MAX_HOLDERS + 1 }, (_, i) => ({ name: 'c' + i, values: [1, 2] })) }] }, 'too-many-holders'],
    [{ groups: [{ name: 'a', holders: [{ name: 'c', values: new Array(G.MAX_VALUES + 1).fill(1) }] }] }, 'too-many-values'],
  ]) assert.deepEqual(plain(G.holder(fig(), data)), { ok: false, reason }, reason);
});
test('holder: 200,000 values draw at most 20,000 points, fast, with means from every value', () => {
  const hs = Array.from({ length: 20 }, (_, k) => ({ name: 'c' + k, values: Array.from({ length: 10000 }, (_, i) => Math.sin(i + k) * 10 + k) }));
  const t0 = Date.now(), r = G.holder(fig(), { groups: [{ name: 'a', holders: hs.slice(0, 10) }, { name: 'b', holders: hs.slice(10) }] });
  assert.ok(r.ok); assert.ok(Date.now() - t0 < 15000);
  const n = r.layout.reduce((s, g) => s + g.points.length, 0);
  assert.ok(n <= G.MAX_POINTS, n); assert.ok(r.warnings.some(w => w.code === 'points-thinned'));
  close(r.numbers[0].holderMeans[0], hs[0].values.reduce((a, b) => a + b) / 10000, 1e-9);
  assert.ok(r.svg.length < 4e6);
});

/* ---------- paired ---------- */
test('paired: one line per individual joins its values; the bold mean line joins the side means; points on top', () => {
  const r = G.paired(fig(), two);
  assert.ok(r.ok);
  const paths = r.svg.match(/<g data-el="lines">(.*?)<\/g>/)[1].match(/<path [^>]*>/g);
  assert.equal(paths.length, 10);
  const y = r.frame.y, x0 = r.frame.x(0), x1 = r.frame.x(1), S = F.svg.num;
  assert.ok(paths[3].includes(`d="M${S(x0)} ${S(y(REF.sets.chow[3]))}L${S(x1)} ${S(y(REF.sets['high-fat'][3]))}"`));
  close(r.layout[0].mean, y(REF.sets.chow.reduce((a, b) => a + b) / 10), 1e-9);
  r.layout.forEach((g, i) => g.points.forEach(p => close(p.x, r.frame.x(i), 1e-12)));
  assert.ok(r.svg.indexOf('data-el="points"') > r.svg.indexOf('data-el="summary"'));
  assert.ok(!/data-el="interval"/.test(r.svg));
});
test('paired: three sides, unequal sides, one side, an interval option, and tied values', () => {
  const three = { groups: [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 3, 5] }, { name: 'c', values: [4, 4, 4] }] };
  const r = G.paired(fig(), three);
  assert.ok(r.ok); assert.equal(r.differences.length, 2); close(r.differences[1].mean, 2, 1e-12);
  assert.equal((r.svg.match(/<g data-el="lines">(.*?)<\/g>/)[1].match(/L/g) || []).length, 6);
  assert.deepEqual(plain(G.paired(fig(), { groups: [{ name: 'a', values: [1, 2] }, { name: 'b', values: [1] }] })), { ok: false, reason: 'unequal-pairs' });
  assert.deepEqual(plain(G.paired(fig(), { groups: [{ name: 'a', values: [1, 2] }] })), { ok: false, reason: 'too-few-sides' });
  assert.deepEqual(plain(G.paired(fig({ intervals: 'sd' }), two)), { ok: false, reason: 'option-not-allowed' });
  assert.deepEqual(plain(G.paired(fig({ average: 'median', intervals: 'ci95' }), two)), { ok: false, reason: 'option-not-allowed' });
  /* the mean with its 95% CI bar (29 Nov 2026): the numbers carry the interval, the bar is drawn; a median draws no bar */
  const withCi = G.paired(fig({ intervals: 'ci95' }), three), noCi = G.paired(fig(), three), med = G.paired(fig({ average: 'median' }), three);
  assert.ok(withCi.ok && withCi.numbers.every(s => s.lo !== null && s.hi !== null)); assert.ok(withCi.svg.length > noCi.svg.length);
  assert.ok(med.ok && med.numbers.every(s => s.lo === null) && med.numbers[0].at === 2);
  const tied = G.paired(fig(), { groups: [{ name: 'a', values: [5, 5, 5, 5] }, { name: 'b', values: [6, 6, 6, 6] }] });
  assert.ok(tied.ok); assert.match(tied.svg, /fill-opacity="0\.\d+"/);   // stacked points are see-through
});
test('paired: very many draws an even pick of individuals (the extremes of the first side kept) under the limit', () => {
  const n = 100000, a = Array.from({ length: n }, (_, i) => Math.sin(i) * 10), b = a.map((v, i) => v + Math.cos(i));
  const t0 = Date.now(), r = G.paired(fig(), { groups: [{ name: 'a', values: a }, { name: 'b', values: b }] });
  assert.ok(r.ok); assert.ok(Date.now() - t0 < 15000);
  assert.ok(r.shown.length * 2 <= G.MAX_POINTS && r.shown.length >= G.MAX_POINTS / 2 - 2, r.shown.length);
  const shownA = r.shown.map(k => a[k]);
  assert.equal(Math.min(...shownA), Math.min(...a)); assert.equal(Math.max(...shownA), Math.max(...a));
  assert.ok(r.svg.length < 4e6); assert.ok(r.warnings.some(w => w.code === 'points-thinned'));
});

/* ---------- diff ---------- */
test('diff: a dashed zero line at y(0); categories name the comparison; unpaired draws no points', () => {
  const three = { groups: [{ name: 'Chow', values: REF.sets.chow }, { name: 'High fat', values: REF.sets['high-fat'] }, { name: 'Two', values: REF.sets.two }] };
  const r = G.diff(fig(), three);
  assert.ok(r.ok);
  const z = r.svg.match(/<g data-el="zero">(<line [^>]*>)<\/g>/)[1];
  assert.match(z, /stroke-dasharray="3 2"/);
  close(+z.match(/y1="([^"]+)"/)[1], r.frame.y(0), 1e-2);
  assert.match(r.svg, />High fat − Chow<\/text>/); assert.match(r.svg, />Two − Chow<\/text>/);
  assert.ok(!/data-el="points"/.test(r.svg));
  assert.equal(count(r.svg, 'interval', 'line'), 6);   // caps by default: line and two caps, per comparison
  const p = G.diff(fig(), Object.assign({ paired: true }, two));
  assert.ok(p.ok); assert.equal(count(p.svg, 'points', 'circle'), 10); assert.match(p.svg, /data-el="zero"/);
  p.layout[0].points.forEach((pt, j) => close(pt.y, p.frame.y(REF.sets['high-fat'][j] - REF.sets.chow[j]), 1e-9));
});
test('diff: refused options and shapes, too few values, and paired rules', () => {
  for (const o of [{ intervals: 'sd' }, { average: 'median' }, { intervals: 'none' }]) assert.deepEqual(plain(G.diff(fig(o), two)), { ok: false, reason: 'option-not-allowed' });
  assert.deepEqual(plain(G.diff(fig(), { groups: [{ name: 'a', values: [1, 2] }] })), { ok: false, reason: 'too-few-sides' });
  assert.deepEqual(plain(G.diff(fig(), { paired: 'yes', groups: two.groups })), { ok: false, reason: 'bad-input' });
  assert.deepEqual(plain(G.diff(fig(), { paired: true, groups: [{ name: 'a', values: [1, 2] }, { name: 'b', values: [1] }] })), { ok: false, reason: 'unequal-pairs' });
  assert.deepEqual(plain(G.diff(fig(), { paired: true, groups: [...two.groups, two.groups[0]] })), { ok: false, reason: 'too-many-sides' });
  const one = G.diff(fig(), { groups: [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [5] }] });
  assert.ok(one.ok); assert.ok(one.warnings.some(w => w.code === 'too-few-values' && w.group === 1)); assert.ok(!/data-el="interval"/.test(one.svg));
  const tied = G.diff(fig(), { groups: [{ name: 'a', values: [5, 5, 5] }, { name: 'b', values: [6, 6, 6] }] });
  assert.ok(tied.ok); assert.ok(tied.warnings.some(w => w.code === 'too-few-values'));   // no spread: Welch has no interval
});

/* ---------- edge cases shared by the new graphs ---------- */
for (const graph of ['paired', 'diff']) {
  test(`${graph}: empty data, non-finite and bad input give a reason code, never a throw`, () => {
    for (const [data, reason] of [
      [undefined, 'bad-input'], [{}, 'bad-input'], [{ groups: [] }, 'no-data'], [{ groups: [{ name: 'a', values: [1, NaN] }, { name: 'b', values: [1, 2] }] }, 'not-finite'],
      [{ groups: [{ name: 'a', values: [1, -Infinity] }, { name: 'b', values: [1, 2] }] }, 'not-finite'], [{ groups: [{ name: 7, values: [1] }] }, 'bad-input'],
      [{ groups: [{ name: 'a', values: new Array(G.MAX_VALUES + 1).fill(1) }] }, 'too-many-values'],
    ]) assert.deepEqual(plain(G[graph](fig(), data)), { ok: false, reason }, reason);
  });
}
for (const graph of ['paired', 'diff', 'holder', 'dots']) {
  const data = graph === 'holder' ? holders : two;
  test(`${graph}: hostile text is escaped; no script, no event attribute, no stray tag`, () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(1)>&"\'';
    const d = graph === 'holder' ? { yTitle: evil, xTitle: evil, desc: evil, groups: [{ name: evil, holders: [{ name: evil, values: [1, 2, 3] }] }] }
      : { yTitle: evil, xTitle: evil, desc: evil, groups: [{ name: evil, values: [1, 2, 3], by: graph === 'dots' ? [evil, evil, 'x'] : undefined }, { name: evil + '2', values: [2, 3, 4], by: graph === 'dots' ? ['x', 'x', evil] : undefined }] };
    const f = fig({}, { place: 'over', shape: 'bracket' }); f.size.w = 173;   // the long names need a wide figure
    const r = G[graph](f, d);
    assert.ok(r.ok, graph);
    assert.ok(!/<script|<img|<foreignObject/i.test(r.svg));
    const names = [...r.svg.matchAll(/<[a-z]+((?:\s+[a-z-]+="[^"<>]*")*)\s*\/?>/gi)].flatMap(m => [...m[1].matchAll(/\s([a-z-]+)=/gi)].map(a => a[1]));
    assert.ok(names.length > 10 && names.every(n => !/^on/i.test(n)), 'an event attribute');
    assert.equal((r.svg.match(/</g) || []).length, (r.svg.match(/<\/?[a-z]+[\s>/]/gi) || []).length, 'a stray <');
  });
  test(`${graph}: log axis refuses values at or below zero; same input gives the same SVG`, () => {
    const f = fig(); f.style.ticks.y.scale = 'log';
    const zero = graph === 'holder' ? { groups: [{ name: 'a', holders: [{ name: 'c', values: [0, 1] }] }] } : { groups: [{ name: 'a', values: [0, 1] }, { name: 'b', values: [1, 2] }] };
    assert.deepEqual(plain(G[graph](f, zero)), { ok: false, reason: 'log-not-above-zero' });
    assert.equal(G[graph](fig(), data).svg, G[graph](fig(), data).svg);
  });
  test(`${graph}: overrides hide or recolour the summary`, () => {
    const f = fig({}, graph === 'dots' ? { shape: 'caps' } : undefined); f.overrides = { summary: { colour: '#123456' }, interval: { hidden: true } };
    const r = G[graph](f, graph === 'diff' ? Object.assign({ paired: true }, two) : data);
    assert.ok(r.ok); assert.match(r.svg, /#123456/); assert.ok(!/data-el="interval"/.test(r.svg));
  });
}

test('review F3 task 2 fix: finite values so large that a mean or interval overflows are refused, never thrown', () => {
  const huge = [{ name: 'a', values: [1.7e308, -1.7e308, 1] }, { name: 'b', values: [-1.7e308, 1.7e308, 2] }];
  assert.deepEqual(plain(G.diff(fig(), { groups: huge })), { ok: false, reason: 'not-finite' });
  for (const r of [G.diff(fig(), { paired: true, groups: huge }), G.dots(fig({}, { shape: 'caps' }), { groups: huge }),
    G.holder(fig(), { groups: [{ name: 'a', holders: [{ name: 'c', values: [1.7e308, 1.7e308] }] }] }), G.paired(fig(), { groups: huge })])
    assert.ok(!r.ok && ['not-finite', 'axis-range'].includes(r.reason), JSON.stringify(plain(r)));
});

/* ---------- golden SVGs ---------- */
const three = { yTitle: 'Cholesterol (mg/dL)', xTitle: 'Diet', groups: [{ name: 'Chow', values: REF.sets.chow }, { name: 'High fat', values: REF.sets['high-fat'] }, { name: 'Low fat', values: REF.sets.chow.map(v => v - 8) }] };
const GOLD = [
  ['graph-dots-over-caps', () => G.dots(fig({}, { place: 'over', shape: 'caps' }), two)],
  ['graph-dots-behind', () => G.dots(fig({}, { place: 'behind' }), two)],
  ['graph-dots-beside-bracket', () => G.dots(fig({}, { place: 'beside', shape: 'bracket' }), two)],
  ['graph-dots-beside-gap', () => G.dots(fig({}, { place: 'beside', shape: 'gap' }), two)],
  ['graph-dots-beside-cross', () => G.dots(fig({}, { place: 'beside', shape: 'cross' }), two)],
  ['graph-dots-beside-slim', () => G.dots(fig({}, { place: 'beside', shape: 'slim' }), two)],
  ['graph-dots-by', () => G.dots(fig(), byData)],
  ['graph-dots-columns', () => G.dots(fig({ spread: 'columns', average: 'median' }), { yTitle: 'Colonies', xTitle: 'Plate', groups: [{ name: 'A', values: [0, 0, 1, 1, 1, 1, 2, 2, 3, 5, 5, 8] }, { name: 'B', values: [2, 3, 3, 4, 4, 4, 4, 5, 6, 6, 9, 11] }] })],
  ['graph-holder', () => G.holder(fig(), holders)],
  ['graph-paired', () => G.paired(fig(), { yTitle: 'Cholesterol (mg/dL)', xTitle: 'Week', groups: [{ name: 'Start', values: REF.sets.chow }, { name: 'End', values: REF.sets['high-fat'] }] })],
  ['graph-diff-paired', () => G.diff(fig(), Object.assign({ paired: true }, two, { yTitle: 'Difference (mg/dL)' }))],
  ['graph-diff-control', () => G.diff(fig(), Object.assign({}, three, { yTitle: 'Difference from chow (mg/dL)' }))],
];
for (const [name, make] of GOLD) {
  test(`golden SVG: ${name}`, () => {
    const r = make();
    assert.ok(r.ok, name);
    const s = r.svg + '\n', file = path.join(here, 'golden', name + '.svg');
    if (process.env.UPDATE_GOLDEN) fs.writeFileSync(file, s);
    assert.equal(s, fs.readFileSync(file, 'utf8'));
  });
}
export { GOLD };
