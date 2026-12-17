// Job L (12 November 2026): strains, covariates, the named second thing with several levels, two things with a start
// value (gap 7), the amount that differs, and unequal numbers of females and males. Tally's analysis (analyse.js)
// against statsmodels and SciPy (fixtures/l-refs.json, from make_l_refs.py, cases from make-l-fixtures.mjs), the
// generator's placement of the sexes, and the words. Run from tally/:  node --test tools/session-tester/test/l.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, D, A, PW } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const cases = JSON.parse(readFileSync(resolve(fx, 'l-cases.json'), 'utf8')), refs = JSON.parse(readFileSync(resolve(fx, 'l-refs.json'), 'utf8'));
const close = (g, w, what, rel = 1e-6) => [].concat(g).forEach((x, i) => { const y = [].concat(w)[i]; assert.ok(Math.abs(x - y) <= Math.max(1e-9, rel * Math.abs(y)), `${what}: Tally ${x}, reference ${y}`); });
const line = (r, re) => { const l = r.lines.find(x => re.test(x[0])); assert.ok(l, 'no line ' + re); return l[1]; };
const lines = (r, re) => r.lines.filter(x => re.test(x[0])).map(x => x[1]);
const run = name => { const c = cases[name], ch = Object.assign(C.choose(c.facts), c.flags); const r = A.run({ columns: c.columns, rows: c.rows }, c.sides, ch, c.f2); assert.ok(r.ok, r.message); return { r, ch, f: refs.cases[name] }; };

for (const name of ['strain-allow', 'strain-allow-start', 'strain-holders-age', 'age-dropped']) test(`${name}: the additive model against statsmodels OLS`, () => {
  const { r, ch, f } = run(name);
  assert.equal(ch.id, 'additive');
  close(line(r, /^adjusted difference/), f.diff, 'difference'); close(line(r, /^95% interval/), f.ci, 'interval'); close(line(r, /^t$/), f.t, 't'); close(line(r, /^df$/), f.df, 'df'); close(line(r, /^p$/), f.p, 'p');
  if (f.age != null) close(line(r, /slope of the value on age/), f.age, 'age slope');
  if (f.slope != null) close(line(r, /common slope/), f.slope, 'start slope');
  assert.equal(r.lines.some(x => /left out: fewer than 5 degrees/.test(x[0])), !!f.dropped, 'the floor of 5 degrees of freedom');
});
for (const name of ['strain-yes', 'second3-start', 'second2-start', 'sex-start-pooled', 'second3-holders']) test(`${name}: the two-way model against statsmodels (Type III, and contrasts of the cell means)`, () => {
  const { r, ch, f } = run(name);
  assert.equal(ch.id, 'twoway');
  const sF = line(r, /^side: F, df, p$/), iF = line(r, /^interaction: F, df, p$/), f2F = r.lines.find(x => / F, df, p$/.test(x[0]) && !/^side|^interaction/.test(x[0]))[1];
  close([sF[0], sF[2]], f.F.side, 'side F'); close([f2F[0], f2F[2]], f.F.f2, 'second F'); close([iF[0], iF[2]], f.F.inter, 'interaction F');
  close(line(r, /^residual df$/), f.resid_df, 'residual df');
  const avg = line(r, /averaged over the .*with equal weight \(the result\)/); close(avg[0], f.avg.est, 'averaged effect'); close(avg[1], f.avg.ci, 'its interval');
  lines(r, /^effect, .* within /).forEach((w, j) => { close(w[0], f.within[j].est, 'effect within ' + j); close(w[1], f.within[j].ci, 'its interval'); });
  const pairs = lines(r, /^difference between (the effects within|those two effects)/);
  pairs.forEach((p, q) => { const ref = f.pairs[q]; close(Math.abs(p[0]), Math.abs(ref.est), 'difference of effects ' + q); close(p[1].map(Math.abs).sort(), ref.ci.map(Math.abs).sort(), 'its interval'); });
  if (f.slope != null) close(line(r, /^common slope/), f.slope, 'start slope');
  if (f.level_means) {
    close(Object.values(line(r, /^mean of each level of second/)), f.level_means, 'level means');
    lines(r, /averaged over the sides: estimate, 95% interval \(not adjusted\), p \(Holm/).forEach((p, q) => { close(p[0], f.level_pairs[q].est, 'level pair'); close(p[1], f.level_pairs[q].ci, 'its interval'); close(p[2], f.level_pairs[q].holm, 'Holm p'); });
  }
  assert.equal(PW.pOf(r), sF[2], 'power reads the side p');
});
test('sex-start-spread: the analysis of covariance within each sex, combined (Satterthwaite), against statsmodels', () => {
  const { r, f } = run('sex-start-spread');
  assert.match(r.test, /within each sex/);
  close(line(r, /^adjusted difference in the end value/), f.side.est, 'averaged effect'); close(line(r, /^standard error/), f.side.se, 'SE'); close(line(r, /^df \(Satterthwaite\)/), f.side.df, 'df'); close(line(r, /^p$/), f.side.p, 'p');
  const d = line(r, /^difference between those two effects/); close(d[0], f.inter.est, 'interaction'); close(d[2], f.inter.p, 'its p');
  lines(r, /^effect, .* within /).forEach((w, j) => close(w[0], f.within[j], 'within ' + j));
});
test('unequal females and males: the stated proportion on every side, totals kept, earlier data unchanged', () => {
  const cnt = d => { const si = d.columns.indexOf('side'), sx = d.columns.indexOf('sex'), o = {}; d.rows.forEach(r => { const k = r[si] + '/' + r[sx]; o[k] = (o[k] || 0) + 1; }); return o; };
  const base = { seed: 3, kind: 'number', sides: ['a', 'b'], effects: [0, 1], typical: 5, sd: 1, sexes: true };
  assert.deepEqual(cnt(D.make({ ...base, sizes: [12, 12], sexCounts: [6, 18] })), { 'a/female': 3, 'a/male': 9, 'b/female': 3, 'b/male': 9 });
  assert.deepEqual(cnt(D.make({ ...base, sizes: [7, 10], sexCounts: [5, 12] })), { 'a/female': 2, 'a/male': 5, 'b/female': 3, 'b/male': 7 });
  for (const [s, c] of [[[9, 4], [7, 6]], [[5, 6], [2, 9]], [[13, 13], [17, 9]]]) { const o = cnt(D.make({ ...base, sizes: s, sexCounts: c })); assert.equal((o['a/female'] || 0) + (o['b/female'] || 0), c[0], 'females kept'); assert.equal((o['a/female'] || 0) + (o['a/male'] || 0), s[0], 'side kept'); }
  assert.deepEqual(D.make({ ...base, sizes: [6, 6], sexCounts: [6, 6] }).rows, D.make({ ...base, sizes: [6, 6] }).rows, 'equal numbers: the alternating layout');
  const h = D.make({ ...base, holders: [6, 6], per: 4, sexesApart: true, sexCounts: [16, 32] }), hi = h.columns.indexOf('holder'), sx = h.columns.indexOf('sex');
  assert.equal(new Set(h.rows.filter(r => r[sx] === 'female').map(r => r[hi])).size, 4, 'a third of the cages female');
  const w = D.make({ ...base, holders: [4, 4], per: 4, sexCounts: [8, 24] }), by = {}; w.rows.forEach(r => { (by[r[hi]] = by[r[hi]] || new Set()).add(r[sx]); });
  assert.ok(Object.values(by).every(s => s.size === 2), 'every shared holder has both sexes');
});
test('the amount differs: the comparison is unchanged, with the caution for who decides', () => {
  const f = { differs: 'yes', cross: 'one', amounts: 'one', when: 'end', kind: 'number', words: { subjects: 'mice', subject: 'mouse' } };
  const plain = C.choose(f);
  for (const who of ['self', 'judge', 'rule']) { const ch = C.choose({ ...f, amountWho: who }); assert.equal(ch.id, plain.id); assert.equal(ch.label, plain.label); }
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): "not decided" now holds (before: the same comparison)
  { const nd = C.choose({ ...f, amountWho: 'nd' }); assert.equal(nd.id, null); assert.equal(nd.assumed.length, 0); assert.ok(nd.open.includes('s_amount_who')); }
  assert.match(C.choose({ ...f, amountWho: 'self' }).cautions.join(' '), /take what they take.*averaged over the amounts actually taken/s);
  assert.match(C.choose({ ...f, amountWho: 'judge' }).cautions.join(' '), /confounding by indication/);
  assert.ok(C.choose({ ...f, amountWho: 'rule' }).assumed.some(x => /counts as one amount/.test(x)));
});
