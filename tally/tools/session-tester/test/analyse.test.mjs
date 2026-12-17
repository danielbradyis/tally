// Tally's analysis of the made-up data (analyse.js on stats.js) against SciPy 1.18.1 and statsmodels 0.15.0
// (fixtures/refs.json, made by make_refs.py from fixtures/analyse-cases.json). One case per test the tester can
// choose, with C35 (ANCOVA) and C38 (one value per holder). Run from tally/:
//   node --test tools/session-tester/test/analyse.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load, CASES } from './load.mjs';
import { rankExactP } from './rank-ref.mjs';
const { C, D, A, S } = load(), fx = resolve(import.meta.dirname, 'fixtures');
const stored = JSON.parse(readFileSync(resolve(fx, 'analyse-cases.json'), 'utf8')).cases, refs = JSON.parse(readFileSync(resolve(fx, 'refs.json'), 'utf8'));
// The precision tally/tests/stats.test.mjs uses for statistics and p values: relative 1e-6 (absolute 1e-9 near zero).
const close = (got, want, what, rel = 1e-6) => { const g = [].concat(got), w = [].concat(want); assert.equal(g.length, w.length, what); g.forEach((x, i) => assert.ok(Math.abs(x - w[i]) <= Math.max(1e-9, rel * Math.abs(w[i])), `${what}: Tally ${x}, reference ${w[i]}`)); };
const line = (r, start) => { const l = r.lines.find(l => l[0] === start || (l[0].startsWith(start) && !/[a-z]/i.test(l[0].charAt(start.length)))); assert.ok(l, `no line "${start}"`); return l[1]; };
const vals = o => Array.isArray(o) ? o : Object.values(o);

test('the stored datasets are made again exactly from their seeds', () => {
  CASES.forEach((c, i) => assert.equal(JSON.stringify(D.make(c.spec)), JSON.stringify(stored[i].dataset), c.name));
});
for (const [i, c] of CASES.entries()) test(`${c.name}: Tally against the reference`, () => {
  const ch = C.choose(c.facts), d = stored[i].dataset, r = A.run(d, c.spec.sides, ch, c.f2), f = refs.cases[c.name];
  assert.ok(r.ok, r.message);
  const id = ch.id;
  if (f.n) { close(vals(line(r, 'n by side')), f.n, 'n'); close(vals(line(r, 'mean by side')), f.means, 'means'); }
  if (id === 'welch') { close(line(r, 'difference in means'), f.diff, 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); close(line(r, 't'), f.t, 't'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); }
  // engine wiring 2: the p of a rank test is R's (the engine's, TA-G1-17), checked against the exact rule of TA-G1-17 written in rank-ref.mjs;
  // SciPy's p (permutation or normal approximation) differs in its method, so only its U is kept as the reference
  if (id === 'mannwhitney') { close(line(r, 'U'), f.U, 'U'); const U = A.units(d, c.spec.sides, ch), R = rankExactP(U[1].map(o => o.y), U[0].map(o => o.y)); close(line(r, 'U'), R.U, 'U (R)'); close(line(r, 'p'), R.p, 'p (exact with ties, TA-G1-17)'); }
  if (id === 'pairedt') { close(line(r, 'mean difference'), f['mean difference'], 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); close(line(r, 't'), f.t, 't'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'wilcoxon') { close(line(r, 'W+'), f['W+'], 'W+'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'mcnemar') { assert.equal(JSON.stringify(line(r, 'pairs')), JSON.stringify(f.table.flat())); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'fisher') { assert.equal(JSON.stringify(line(r, 'table')), JSON.stringify(f.table)); close(line(r, 'odds ratio'), f['odds ratio'], 'OR', 1e-5); close(line(r, '95% interval'), f.ci, 'ci', 1e-4); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'chisq') { assert.equal(JSON.stringify(line(r, 'table')), JSON.stringify(f.table)); close(line(r, 'chi-square'), f.chi2, 'chi2'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'kaplanmeier') { close(line(r, 'log-rank'), f.chi2, 'chi2'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'welchanova') { close(line(r, 'F'), f.F, 'F'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'kruskal') { close(line(r, 'H'), f.H, 'H'); close(line(r, 'p'), f.p, 'p'); }
  if (id === 'twoway') { const a = line(r, 'side:'), b = line(r, c.f2 + ':'), ab = line(r, 'interaction'); close([a[0], a[2]], f.A, 'side'); close([b[0], b[2]], f.B, c.f2); close([ab[0], ab[2]], f.AB, 'interaction'); close(line(r, 'residual df'), f.df_resid, 'df'); }
  if (id === 'additive') {
    // C32: the additive model against statsmodels OLS (formula in refs.json)
    close(line(r, 'p'), f.p, 'p'); assert.equal(ch.blocks.length > 0, true);
    if (c.spec.sides.length === 2) { close(line(r, 'adjusted difference'), f.diffs[0], 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); close(line(r, 't'), f.t, 't'); close(line(r, 'df'), f.df, 'df'); close(line(r, 'p'), f.p_t, 'p from t'); }
    else { close(r.lines.filter(l => l[0].startsWith('adjusted difference')).map(l => l[1]), f.diffs, 'diffs'); close(line(r, 'F for side'), f.F, 'F'); close(line(r, 'df'), f.dfs, 'df'); }
    if (ch.start) close(line(r, 'common slope'), f.slope, 'slope');
    for (const [col, v] of Object.entries(f.allowed)) close(r.lines.find(l => l[0].startsWith(`difference between the levels of ${col} `))[1], v, 'allowed ' + col);
  }
  if (id === 'ancova') {
    close(line(r, 'common slope'), f.slope, 'slope'); close(line(r, 'p'), f.p, 'p');
    if (c.spec.sides.length === 2) { close(line(r, 'adjusted difference'), f.diff, 'diff'); close(line(r, '95% interval'), f.ci, 'ci'); close(line(r, 't'), f.t, 't'); close(line(r, 'df'), f.df, 'df'); }
    else { close(line(r, 'F for side'), f.F, 'F'); close(line(r, 'df'), f.df, 'df'); }
  }
});
test('ANCOVA: the two routes agree (t squared equals the F from residualSS)', () => {
  const i = CASES.findIndex(c => c.name === 'ancova'), ch = C.choose(CASES[i].facts), U = A.units(stored[i].dataset, CASES[i].spec.sides, ch), m = A.ancova(U);
  close(m.t * m.t, m.F, 't^2 = F', 1e-9);
});
test('C32: the two routes agree (t squared from Gram-Schmidt equals the F from residualSS); too few values and a block tied to one side are refused', () => {
  for (const name of ['c32-sex', 'c32-blocks', 'c38-c32-apart-start']) {
    const i = CASES.findIndex(c => c.name === name), ch = C.choose(CASES[i].facts), m = A.additive(A.units(stored[i].dataset, CASES[i].spec.sides, ch), ch.blocks.map(b => b.col), ch.start);
    assert.ok(m.ok, name); close(m.diffs[0].t ** 2, m.F, 't^2 = F ' + name, 1e-9);
  }
  const u = (y, sex) => ({ y, x: null, b: { sex } });
  assert.match(A.additive([[u(1, 'f'), u(2, 'm')], [u(3, 'f')]], ['sex'], false).message, /Too few/);
  assert.match(A.additive([[u(1, 'f'), u(2, 'f'), u(2.5, 'f')], [u(3, 'm'), u(5, 'm'), u(4, 'm')]], ['sex'], false).message, /cannot be told apart/);
});
test('C32 inside C38: a holder with one sex only is refused, and a block split inside a holder is refused', () => {
  const i = CASES.findIndex(c => c.name === 'c38-c32-within'), ch = C.choose(CASES[i].facts), d = JSON.parse(JSON.stringify(stored[i].dataset)), sx = d.columns.indexOf('sex'), h = d.columns.indexOf('holder');
  d.rows.filter(r => r[h] === 'H01').forEach(r => { r[sx] = 'female'; });
  assert.match(A.run(d, CASES[i].spec.sides, ch).message, /one sex only/);
  const j = CASES.findIndex(c => c.name === 'c38-c32-apart'), cj = C.choose(CASES[j].facts), e = JSON.parse(JSON.stringify(stored[j].dataset));
  e.rows[0][e.columns.indexOf('sex')] = 'male';
  assert.match(A.run(e, CASES[j].spec.sides, cj).message, /split-plot/);
});
test('C32: a row with no value for sex or a block is refused, never made a level of its own (security review)', () => {
  for (const [name, c, blank] of [['c32-sex', 'sex', ''], ['c32-sex', 'sex', null], ['c32-blocks', 'delivery', '  '], ['c38-c32-apart', 'sex', undefined], ['c38-c32-within', 'sex', '']]) {
    const i = CASES.findIndex(x => x.name === name), ch = C.choose(CASES[i].facts), d = JSON.parse(JSON.stringify(stored[i].dataset)), k = d.columns.indexOf(c);
    assert.ok(k >= 0, name + ' has a column ' + c);
    d.rows[3][k] = blank;
    const r = A.run(d, CASES[i].spec.sides, ch);
    assert.equal(r.ok, false, name + ' ' + JSON.stringify(blank)); assert.match(r.message, new RegExp('no value for ' + c));
    assert.equal(A.run(JSON.parse(JSON.stringify(stored[i].dataset)), CASES[i].spec.sides, ch).ok, true, name + ' untouched');
  }
});
test('no test chosen: nothing is computed', () => { const r = A.run({ columns: [], rows: [] }, ['a'], { id: null }); assert.equal(r.ok, false); });
