// The made-up dataset (dummy.js) and the numbers screen's conversions (numbers.js). Run from tally/:
//   node --test tools/session-tester/test/dummy.test.mjs
// Limits are stated before the check: a mean within 4 standard errors, an SD within 4%, a share between holders
// within 0.05, a start-end correlation within 0.03, all from 10,000 values; SciPy's tests at p > 0.01.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { D, N, S } = load(), fx = resolve(import.meta.dirname, 'fixtures'), tally = resolve(import.meta.dirname, '..', '..', '..');
const refs = JSON.parse(readFileSync(resolve(fx, 'refs.json'), 'utf8')), samples = JSON.parse(readFileSync(resolve(fx, 'samples.json'), 'utf8')).samples;
const colOf = (d, c) => d.rows.map(r => r[d.columns.indexOf(c)]);
const one = (spec, seed = 5) => D.make({ seed, sides: ['a'], effects: [0], ...spec });

test('the same seed gives the same data; another code gives other data', () => {
  const spec = { kind: 'number', sides: ['a', 'b'], effects: [0, 1], sizes: [10, 10], typical: 5, sd: 1 };
  assert.equal(JSON.stringify(D.make({ ...spec, seed: D.seedFrom('P07') })), JSON.stringify(D.make({ ...spec, seed: D.seedFrom('P07') })));
  assert.notEqual(JSON.stringify(D.make({ ...spec, seed: D.seedFrom('P07') })), JSON.stringify(D.make({ ...spec, seed: D.seedFrom('P08') })));
  assert.equal(D.seedFrom('a'), 0xe40c292c, 'FNV-1a of "a"');
  const d = D.make({ ...spec, seed: 3 }); assert.equal(d.generator, 'Tally stats.js rng, sfc32-v2'); assert.equal(d.seed, 3);
});
test('numbers: mean and SD of 10,000 values, rounded as stated', () => {
  const d = one({ kind: 'number', sizes: [10000], typical: 25, sd: 2 }), v = colOf(d, 'value');
  assert.equal(d.digits, 2); assert.ok(v.every(x => Math.round(x * 100) / 100 === x), 'not rounded to 2 places');
  assert.ok(Math.abs(S.mean(v) - 25) < 4 * 2 / 100); assert.ok(Math.abs(S.sd(v) / 2 - 1) < 0.04);
});
test('holders: the share of variation between holders', () => {
  const d = D.make({ seed: 9, kind: 'number', sides: ['a'], effects: [0], holders: [400], per: 25, typical: 0, sd: 1, icc: 0.2, digits: 6 });
  const h = colOf(d, 'holder'), v = colOf(d, 'value'), groups = {}; h.forEach((x, i) => (groups[x] = groups[x] || []).push(v[i]));
  const a = S.anova(Object.values(groups)), n = 25, icc = (a.msb - a.msw) / (a.msb + (n - 1) * a.msw);
  assert.ok(Math.abs(icc - 0.2) < 0.05, `share ${icc}`);
});
test('start and end: how closely the end follows the start, and no effect at the start', () => {
  const d = D.make({ seed: 11, kind: 'number', start: true, sides: ['a', 'b'], effects: [0, 3], sizes: [5000, 5000], typical: 10, sd: 2, rho: 0.6, digits: 6 });
  const si = d.columns.indexOf('side'), a = d.rows.filter(r => r[si] === 'a'), b = d.rows.filter(r => r[si] === 'b');
  const c0 = d.columns.indexOf('start'), c1 = d.columns.indexOf('end'), r = S.pearson(a.map(x => x[c0]), a.map(x => x[c1])).r; assert.ok(Math.abs(r - 0.6) < 0.03, `r ${r}`);
  assert.ok(Math.abs(S.mean(b.map(x => x[c0])) - 10) < 4 * 2 / Math.sqrt(5000), 'an effect at the start');
  assert.ok(Math.abs(S.mean(b.map(x => x[c1])) - 13) < 4 * 2 / Math.sqrt(5000), 'no effect at the end');
});
test('counts, scores, yes or no, times and categories', () => {
  const c = colOf(one({ kind: 'count', sizes: [10000], typical: 8, sd: 4 }), 'value'); assert.ok(c.every(Number.isInteger)); assert.ok(Math.abs(S.mean(c) - 8) < 4 * 4 / 100); assert.ok(Math.abs(S.sd(c) / 4 - 1) < 0.04);
  const s = colOf(one({ kind: 'score', sizes: [10000], typical: 3, sd: 1, lowest: 1, highest: 5 }), 'value'); assert.ok(s.every(x => Number.isInteger(x) && x >= 1 && x <= 5));
  const y = colOf(one({ kind: 'yesno', sizes: [10000], typical: 30 }), 'value'); const p = y.filter(x => x === 'yes').length / 1e4; assert.ok(Math.abs(p - 0.3) < 4 * Math.sqrt(0.21 / 1e4), `share ${p}`);
  const t = one({ kind: 'time', sizes: [10000], typical: 10, followUp: 20 }); const tm = colOf(t, 'time'), ev = colOf(t, 'event');
  assert.ok(tm.every(x => x > 0 && x <= 20)); assert.ok(Math.abs(ev.filter(x => x === 0).length / 1e4 - 0.25) < 0.02, 'censored share: 2 medians of follow-up leave 1/4');
  const k = colOf(one({ kind: 'category', sizes: [10000] }), 'value'); assert.ok(Math.abs(k.filter(x => x === 'type 1').length / 1e4 - 0.5) < 0.02);
});
test('fixed-seed samples against SciPy\'s distributions (fixtures/refs.json)', () => {
  for (const s of samples) {
    const d = D.make({ seed: 77 + samples.indexOf(s), ...s.spec }), v = colOf(d, s.spec.kind === 'time' ? 'time' : 'value');
    assert.equal(JSON.stringify(v), JSON.stringify(s.values), `${s.name}: the stored sample is not made again`);
    const r = refs.samples[s.name], p = r.ks_p != null ? r.ks_p : r.chi2_p;
    assert.ok(p > 0.01, `${s.name}: SciPy p = ${p}`);
  }
});
test('numbers screen: conversions against tests/refs-earlier.json (SciPy)', () => {
  const cases = JSON.parse(readFileSync(resolve(tally, 'tests', 'refs-earlier.json'), 'utf8')).cases; let n = 0;
  for (const c of cases) if (c.fn === 'sdRough' || c.fn === 'sdFromSe') { const got = N[c.fn](c.args); assert.ok(Math.abs(got - c.expect) <= 1e-12 * Math.max(1, Math.abs(c.expect)), `${c.fn}`); n++; }
  assert.ok(n >= 2, `only ${n} cases`);
});
test('numbers screen: bad input is refused safely, blanks fall back', () => {
  const A = () => undefined;
  for (const [box, re] of [[{ typical: 'abc' }, /not a number/], [{ pm: '-1' }, /above zero/], [{ typical: '1e400' }, /too large/], [{ smallest: '0' }, /above zero/], [{ lowest: '5', highest: '2' }, /above the lowest/], [{ typical: '<script>' }, /not a number/], [{ typical: '12; DROP' }, /not a number/]]) {
    const r = N.resolve('number', box, A); assert.match(r.problems.join(' '), re, JSON.stringify(box)); assert.ok(r.illustrative, 'a refused box must not be used');
  }
  const blank = N.resolve('number', {}, A); assert.equal(blank.problems.length, 0); assert.ok(blank.illustrative); assert.equal(blank.used.sd, 2);
  const typed = N.resolve('number', { typical: '25', lowest: '20', highest: '32', smallest: '2' }, A); assert.equal(typed.illustrative, false); assert.equal(typed.used.sd, 3);
  const earlier = id => ({ s_e_mean: { v: '30' }, s_e_pm: { v: '1' }, s_e_pmkind: { id: 'se' }, s_e_n: { v: '16' }, r_smallest: { v: '3' } })[id];
  const e = N.resolve('number', {}, earlier); assert.equal(e.used.typical, 30); assert.equal(e.used.sd, 4); assert.equal(e.used.smallest, 3); assert.equal(e.illustrative, false);
  assert.match(N.resolve('yesno', { typical: '120' }, A).problems.join(' '), /between 0 and 100/);
});
test('C32: sex and a block as made-up effects: the stated shares, the total spread unchanged, every level on every side', () => {
  const spec = { seed: 21, kind: 'number', sides: ['a', 'b'], effects: [0, 1], sizes: [5000, 5000], typical: 25, sd: 2, digits: 6, sexes: true, sexShare: 0.2, blocks: [{ col: 'delivery', share: 0.1 }] };
  const d = D.make(spec), si = d.columns.indexOf('side'), a = d.rows.filter(r => r[si] === 'a'), vi = d.columns.indexOf('value'), sx = d.columns.indexOf('sex'), bi = d.columns.indexOf('delivery');
  const m = f => S.mean(a.filter(f).map(r => r[vi])), se = 2 / Math.sqrt(2500);
  assert.ok(Math.abs(S.sd(a.map(r => r[vi])) / 2 - 1) < 0.04, 'the total spread is no longer the stated SD');
  assert.ok(Math.abs(m(r => r[sx] === 'male') - m(r => r[sx] === 'female') - 2 * Math.sqrt(0.2) * 2) < 4 * se * Math.SQRT2, 'males minus females');
  assert.ok(Math.abs(m(r => r[bi] === 'delivery 2') - m(r => r[bi] === 'delivery 1') - 2 * Math.sqrt(0.1) * 2) < 4 * se * Math.SQRT2, 'level 2 minus level 1');
  for (const s of ['a', 'b']) for (const x of ['female', 'male']) for (const b of ['delivery 1', 'delivery 2']) assert.equal(d.rows.filter(r => r[si] === s && r[sx] === x && r[bi] === b).length, 1250);
  // no share, no block: exactly the data as they were before C32
  const plain = { ...spec, sexShare: undefined, blocks: undefined }, was = D.make(plain);
  assert.equal(JSON.stringify(D.make({ ...plain, sexShare: 0, blocks: [] })), JSON.stringify(was));
  // with holders a block is one level for a whole holder, and sexes kept apart are one sex for a whole holder
  const h = D.make({ seed: 22, kind: 'number', sides: ['a', 'b'], effects: [0, 1], holders: [8, 8], per: 3, typical: 25, sd: 2, icc: 0.2, sexes: true, sexesApart: true, sexShare: 0.2, blocks: [{ col: 'room', share: 0.1 }] });
  const hi = h.columns.indexOf('holder'), by = c => { const o = {}; h.rows.forEach(r => (o[r[hi]] = o[r[hi]] || new Set()).add(r[h.columns.indexOf(c)])); return Object.values(o); };
  assert.ok(by('sex').every(x => x.size === 1)); assert.ok(by('room').every(x => x.size === 1));
  for (const s of ['a', 'b']) for (const x of ['female', 'male']) for (const b of ['room 1', 'room 2']) assert.equal(h.rows.filter(r => r[1] === s && r[h.columns.indexOf('sex')] === x && r[h.columns.indexOf('room')] === b).length, 6);
  // a yes or no and a count take the shift as well; a crossover takes none
  const y = D.make({ seed: 23, kind: 'yesno', sides: ['a'], effects: [0], sizes: [10000], typical: 30, sexes: true, sexShare: 0.2 }), ys = y.columns.indexOf('sex'), yv = y.columns.indexOf('value');
  const sh = x => y.rows.filter(r => r[ys] === x && r[yv] === 'yes').length / 5000;
  assert.ok(sh('male') > sh('female') + 0.2, `shares ${sh('female')} and ${sh('male')}`);
  const c = D.make({ seed: 24, kind: 'count', sides: ['a'], effects: [0], sizes: [10000], typical: 20, sd: 6, sexes: true, sexShare: 0.2 }), cs = c.columns.indexOf('sex'), cv = c.columns.indexOf('value');
  const cm = x => S.mean(c.rows.filter(r => r[cs] === x).map(r => r[cv]));
  assert.ok(Math.abs(cm('male') - cm('female') - 2 * Math.sqrt(0.2) * 6) < 0.5); assert.ok(Math.abs(S.sd(c.rows.map(r => r[cv])) / 6 - 1) < 0.05);
  const x0 = { seed: 25, kind: 'number', cross: true, sides: ['a', 'b'], effects: [0, 1], sizes: [20], typical: 5, sd: 1, rho: 0.5, sexes: true };
  assert.equal(JSON.stringify(D.make({ ...x0, sexShare: 0.2, blocks: [{ col: 'room', share: 0.1 }] })), JSON.stringify(D.make(x0)));
});
