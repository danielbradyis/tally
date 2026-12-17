// tally/engine/results: when the Shapiro-Wilk check is not run (normrule.mjs), and the Friedman permutation P (paired.mjs).
// Rules: Daniel, 29 Nov 2026, from two independent reviewers' own R simulations (the safer option where they differed).
// Inputs are invented, from a seeded generator. The Friedman exact values are from the published exact tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { oneSampleRule, lineRule, pooledRule, tableRule, curveRule } from '../normrule.mjs';
import { load as loadBasic } from '../basic.mjs';
import { load as loadAssoc } from '../assoc.mjs';
import { load as loadFactorial } from '../factorial.mjs';
import { load as loadAncova } from '../ancova.mjs';
import { load as loadGee } from '../gee.mjs';
import { load as loadPaired } from '../paired.mjs';

const B = await loadBasic(), A = await loadAssoc(), F = await loadFactorial(), N = await loadAncova(), C = await loadGee(), P = await loadPaired();
let seed = 12345;
const u = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
const z = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
const vec = (n, m = 0, s = 1) => Array.from({ length: n }, () => m + s * z());
const G = (...ls) => ls.map((v, i) => ({ name: 'g' + i, values: v }));
const shape = r => r.checks.find(c => c.id === 'residual_shape' || c.id === 'difference_shape');
const notRun = (c, basis) => { assert.equal(c.outcome, 'not_run'); assert.equal(c.reason, 'too_few_to_judge'); assert.equal(c.method, 'shapiro_wilk'); assert.equal(c.switchesTest, false); if (basis) assert.equal(c.basis, basis); return c; };
const ran = c => { assert.equal(typeof c.value, 'number'); assert.notEqual(c.outcome, 'not_run'); };

test('rules: thresholds just below and just above', () => {
  assert.equal(oneSampleRule('x', 11).n, 11); assert.equal(oneSampleRule('x', 12), null);
  assert.equal(lineRule('x', 15).n, 15); assert.equal(lineRule('x', 16), null);
  assert.equal(pooledRule('x', [3, 30], 31).basis, 'smallest_group'); assert.equal(pooledRule('x', [3, 30], 31).n, 3);
  assert.equal(pooledRule('x', [7, 7], 12).basis, 'in_groups'); assert.equal(pooledRule('x', [7, 7], 12).n, 14); assert.equal(pooledRule('x', [7, 7], 12).k, 2);
  assert.equal(pooledRule('x', [12, 12], 22).basis, 'in_groups'); assert.equal(pooledRule('x', [13, 13], 24), null);
  assert.equal(pooledRule('x', [8, 8, 8], 21).basis, 'in_groups'); assert.equal(pooledRule('x', [9, 9, 9], 24), null);   // k = 3: df >= 24
  assert.equal(pooledRule('x', [4, 4, 4, 4, 4, 4, 4, 4], 24, true), null); assert.equal(pooledRule('x', [4, 4, 4, 4, 4, 4, 4, 3], 23, true).basis, 'smallest_cell');
  assert.equal(pooledRule('x', [5, 5, 5, 5], 23, true).basis, 'in_cells');
  assert.equal(tableRule('x', 11, 2).basis, 'pairs'); assert.equal(tableRule('x', 12, 2), null);
  assert.equal(tableRule('x', 20, 3).dfRes, 38); assert.equal(tableRule('x', 21, 3), null); assert.equal(tableRule('x', 14, 4).dfRes, 39); assert.equal(tableRule('x', 15, 4), null);
  const cv = curveRule('x', 20, 4); assert.equal(cv.ruleNote, undefined); assert.equal(cv.rule, 'curve_df_17'); assert.equal(cv.outcome, 'not_run'); assert.equal(curveRule('x', 21, 4), null);
});

test('one sample: 11 values not run, 12 run (basic.mjs)', () => {
  const lo = notRun(shape(B.onesample([{ name: 'a', values: vec(11, 5) }], { value: 4 })), 'values'); assert.equal(lo.n, 11); assert.equal(lo.needs, 12);
  ran(shape(B.onesample([{ name: 'a', values: vec(12, 5) }], { value: 4 })));
});

test('pooled groups: two groups of 7 (df 12) not run with N and k; 13 and 13 run; a group of 3 names the smallest (basic.mjs student)', () => {
  const a = notRun(shape(B.student(G(vec(7), vec(7, 1)))), 'in_groups'); assert.equal(a.n, 14); assert.equal(a.k, 2);
  ran(shape(B.student(G(vec(13), vec(13, 1)))));
  const s = notRun(shape(B.student(G(vec(3), vec(30, 1)))), 'smallest_group'); assert.equal(s.n, 3);
});

test('pooled groups of an anova: three groups of 8 (df 21) not run, of 9 (df 24) run', () => {
  assert.equal(notRun(shape(B.anova(G(vec(8), vec(8), vec(8, 1)))), 'in_groups').k, 3);
  ran(shape(B.anova(G(vec(9), vec(9), vec(9, 1)))));
});

test('line residuals: 15 pairs not run, 16 run (pearson, regression); Bland-Altman differences: 11 not run, 12 run (assoc.mjs)', () => {
  const pair = n => G(vec(n), vec(n, 1));
  assert.equal(notRun(shape(A.pearson(pair(15))), 'pairs').n, 15); ran(shape(A.pearson(pair(16))));
  assert.equal(notRun(shape(A.regression(pair(15))), 'pairs').n, 15); ran(shape(A.regression(pair(16))));
  const lo = A.blandAltman(pair(11)); assert.equal(lo.checks[0].id, 'difference_shape'); notRun(lo.checks[0], 'pairs');
  const hi = A.blandAltman(pair(12)); assert.equal(hi.checks[0].id, 'difference_shape'); ran(hi.checks[0]);
});

test('ICC: two raters test the n differences (11 not run, 12 run); three raters need (n - 1)(k - 1) >= 40 (20 units not run, 21 run)', () => {
  const lo2 = shape(A.icc(G(vec(11), vec(11, 1)))); notRun(lo2, 'pairs'); assert.equal(lo2.n, 11);
  const hi2 = shape(A.icc(G(vec(12), vec(12, 1)))); ran(hi2); assert.equal(hi2.on, 'differences'); assert.equal(hi2.n, 12);
  const lo3 = shape(A.icc(G(vec(20), vec(20, 1), vec(20, 2)))); notRun(lo3, 'table'); assert.equal(lo3.n, 20); assert.equal(lo3.k, 3); assert.equal(lo3.dfRes, 38);
  const hi3 = shape(A.icc(G(vec(21), vec(21, 1), vec(21, 2)))); ran(hi3); assert.equal(hi3.on, 'residuals_of_two_way_table');
});

test('repeated measures: three conditions, 20 units not run, 21 run; (factorial.mjs)', () => {
  const k3 = n => G(vec(n), vec(n, 1), vec(n, 2));
  const lo = shape(F.repeated(k3(20))); notRun(lo, 'table'); assert.equal(lo.n, 20); assert.equal(lo.k, 3);
  ran(shape(F.repeated(k3(21))));
});

test('three-way cells: cells of 3 name the smallest cell; cells of 4 run (factorial.mjs)', () => {
  const build = per => { const d = { y: [], A: [], B: [], C: [] }; for (const a of ['a1', 'a2']) for (const b of ['b1', 'b2']) for (const c of ['c1', 'c2']) for (let i = 0; i < per; i++) { d.y.push(z() + 10); d.A.push(a); d.B.push(b); d.C.push(c); } return d; };
  const o = { response: 'y', factor: 'A', by: ['B', 'C'], control: 'a1' };
  const lo = shape(F.threeWay(build(3), o)); notRun(lo, 'smallest_cell'); assert.equal(lo.n, 3);
  ran(shape(F.threeWay(build(4), o)));
});

test('ancova: two groups of 7 (df 11) not run, of 14 run; the by-factor cells of 3 not run (ancova.mjs)', () => {
  const mk = per => { const d = { y: [], group: [], x: [] }; for (const g of ['c', 't']) for (let i = 0; i < per; i++) { d.x.push(z()); d.y.push(z() + (g === 't' ? 1 : 0)); d.group.push(g); } return d; };
  assert.equal(notRun(shape(N.ancova(mk(7))), 'in_groups').n, 14);
  ran(shape(N.ancova(mk(14))));
  const mk2 = per => { const d = { y: [], group: [], by: [], x: [] }; for (const g of ['c', 't']) for (const b of ['p', 'q']) for (let i = 0; i < per; i++) { d.x.push(z()); d.y.push(z()); d.group.push(g); d.by.push(b); } return d; };
  assert.equal(notRun(shape(N.ancova2(mk2(3), { by: 'by' })), 'smallest_cell').n, 3);
  ran(shape(N.ancova2(mk2(8), { by: 'by' })));
});

test('dose curve: n - 4 < 17 (n - p 16) not run; n - p 20 run', () => {
  const mk = reps => { const dose = [], y = []; for (const d of [0.01, 0.1, 0.3, 1, 3, 10, 30, 100]) for (let i = 0; i < reps; i++) { dose.push(d); y.push(100 + (5 - 100) / (1 + Math.pow(1 / d, 1.2) * 3) * 1 + 2 * z()); } return { dose, y }; };
  const lo = N.fourpl(mk(2)); assert.ok(lo.ok, lo.reason); const c = shape(lo); notRun(c, 'curve'); assert.equal(c.ruleNote, undefined); assert.equal(c.n, 16);
  const hi = N.fourpl(mk(3)); assert.ok(hi.ok, hi.reason); ran(shape(hi));
});

test('GEE holder means: 7 holders in two groups (df 12) not run; df 32 not run, df 33 run (gee.mjs)', () => {
  const mk = (per, per2 = per) => { const rows = []; for (const g of ['control', 'treated']) for (let i = 0; i < (g === 'control' ? per : per2); i++) for (let r = 0; r < 2; r++) rows.push({ group: g, holder: g + i, value: z() + (g === 'treated' ? 1 : 0) }); return { groups: ['control', 'treated'], rows }; };
  const lo = C.clustered(mk(7), { outcome: 'measure' }); assert.ok(lo.ok, lo.reason); const c = notRun(shape(lo), 'in_groups'); assert.equal(c.n, 14);
  const b = C.clustered(mk(17), { outcome: 'measure' }); assert.ok(b.ok, b.reason); assert.equal(notRun(shape(b), 'in_groups').dfRes, 32);
  const hi = C.clustered(mk(17, 18), { outcome: 'measure' }); assert.ok(hi.ok, hi.reason); ran(shape(hi));
});

// ---- Friedman: below 10 subjects the reported P is a permutation P.
// Published exact Friedman values (Hollander, Wolfe and Chicken, Nonparametric Statistical Methods, exact Friedman table;
// Siegel and Castellan, Table N), k = 3: n = 3 chi-square 6.00 P .028 (= 1/36); n = 4 chi-square 6.50 P .042; n = 5 chi-square 6.40 P .039.
const fr = M => P.friedman(M[0].map((_, j) => ({ name: 'c' + j, values: M.map(r => r[j]) })));
test('Friedman, three conditions: the exact permutation P matches the published exact table', () => {
  const t3 = [[1, 2, 3], [1, 2, 3], [1, 2, 3]], r3 = fr(t3);
  assert.equal(r3.test.method, 'exact_permutation'); assert.ok(Math.abs(r3.test.value - 6) < 1e-12); assert.ok(Math.abs(r3.test.p - 1 / 36) < 1e-12); assert.equal(r3.test.p.toFixed(3), '0.028');
  assert.ok(r3.test.pChiSquare > 0.04 && r3.test.pChiSquare < 0.05);   // the chi-square P (0.0498) is kept beside it
  const r4 = fr([[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 3, 2]]);
  assert.ok(Math.abs(r4.test.value - 6.5) < 1e-12); assert.equal(r4.test.p.toFixed(3), '0.042');
});
test('Friedman, three conditions, 5 subjects, chi-square 6.4: P .039 as published', () => {
  const r = fr([[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 3, 2], [2, 1, 3]]);
  assert.ok(Math.abs(r.test.value - 6.4) < 1e-12, String(r.test.value)); assert.equal(r.test.p.toFixed(3), '0.039');
});
test('Friedman, ties kept as mid-ranks: exact P agrees with a brute-force listing of the within-subject orderings', () => {
  const M = [[1, 1, 2], [1, 2, 2], [1, 2, 3], [3, 1, 2]], r = fr(M);
  const perms = v => { const o = []; const w = (c, rest) => { if (!rest.length) o.push(c); else rest.forEach((x, i) => w([...c, x], rest.filter((_, j) => j !== i))); }; w([], v); return o; };
  const mid = row => row.map(v => { const less = row.filter(x => x < v).length, eq = row.filter(x => x === v).length; return less + (eq + 1) / 2; });
  const R = M.map(mid), obsS = (() => { const s = [0, 0, 0]; R.forEach(q => q.forEach((x, j) => { s[j] += x; })); return s; })();
  const ss = s => s.reduce((a, x) => a + (x - 6) ** 2, 0); let hit = 0, all = 0;
  const walk = (i, s) => { if (i === R.length) { all++; if (ss(s) >= ss(obsS) - 1e-9) hit++; return; } for (const q of perms(R[i])) walk(i + 1, s.map((x, j) => x + q[j])); };
  walk(0, [0, 0, 0]);
  assert.equal(r.test.method, 'exact_permutation'); assert.ok(Math.abs(r.test.p - hit / all) < 1e-12, `${r.test.p} vs ${hit / all}`);
});
test('Friedman, table too large for exact listing (6 conditions, 6 subjects): 100,000 fixed-seed shuffles give (b + 1)/(R + 1), repeatable', () => {
  const M = [[1, 2, 3, 4, 5, 6], [2, 1, 3, 5, 4, 6], [1, 3, 2, 4, 6, 5], [1, 2, 4, 3, 5, 6], [2, 1, 3, 4, 5, 6], [1, 2, 3, 5, 4, 6]];
  const a = fr(M), b = fr(M);
  assert.equal(a.test.method, 'monte_carlo_permutation'); assert.equal(a.test.shuffles, 100000); assert.equal(a.test.p, b.test.p);
  assert.ok(Math.abs(a.test.p * 100001 - Math.round(a.test.p * 100001)) < 1e-6);   // (b + 1) / 100001
  assert.ok(a.test.p < 1e-3 && Number.isFinite(a.test.pChiSquare));   // concordant ranks: tiny P (exact P is about 1e-8, so b = 0 and P = 1/100001)
});
test('Friedman, five conditions, 3 subjects: exact permutation, as a brute-force listing', () => {
  const M = [[1, 2, 3, 4, 5], [2, 1, 3, 5, 4], [1, 3, 2, 4, 5]], a = fr(M);
  assert.equal(a.test.method, 'exact_permutation');
  const perms = v => { const o = []; const w = (c, rest) => { if (!rest.length) o.push(c); else rest.forEach((x, i) => w([...c, x], rest.filter((_, j) => j !== i))); }; w([], v); return o; };
  const all = perms([1, 2, 3, 4, 5]), ss = s => s.reduce((x, y) => x + (y - 9) ** 2, 0);
  const obs = ss([0, 1, 2, 3, 4].map(j => M.reduce((t, r) => t + r[j], 0)));
  let hit = 0; for (const q of all) for (const w of all) { const s = [0, 1, 2, 3, 4].map(j => M[0][j] + q[j] + w[j]); if (ss(s) >= obs - 1e-9) hit++; }
  assert.ok(Math.abs(a.test.p - hit / all.length ** 2) < 1e-12);
});
test('Friedman, 10 subjects or more: the chi-square P is still the reported one', () => {
  const M = Array.from({ length: 10 }, (_, i) => [i + 1, i + 1.5 + z() * 0.1, i + 2 + z() * 0.1]);
  assert.equal(fr(M).test.method, 'chi_square_approximation_tie_corrected');
});

test('call-site boundary: anova at residual df 23 not run, df 24 run; ICC with two raters at 11 and 12 units', () => {
  const lo = shape(B.anova(G(vec(9), vec(9), vec(8, 1)))); notRun(lo, 'in_groups'); assert.equal(lo.rule, 'pooled_smallest_4_df_24'); assert.equal(lo.dfRes, 23);
  const hi = shape(B.anova(G(vec(9), vec(9), vec(9, 1)))); ran(hi);
  notRun(shape(A.icc(G(vec(11), vec(11, 1)))), 'pairs'); ran(shape(A.icc(G(vec(12), vec(12, 1)))));   // F.repeated needs 3 or more conditions, so the two-condition table is the ICC
});

// ---- paired.mjs and tost.mjs call sites (Fable review, 29 Nov 2026)
import { load as loadTost } from '../tost.mjs';
const T = await loadTost();
test('paired t: 11 pairs not run, 12 run (the earlier 6-pair case printed W 0.860)', () => {
  const lo = shape(P.pairedt(G(vec(11), vec(11, 1)))); notRun(lo, 'pairs'); assert.equal(lo.n, 11);
  ran(shape(P.pairedt(G(vec(12), vec(12, 1)))));
  assert.equal(shape(P.pairedt(G([1, 2, 3, 4, 5, 7], [2, 2.5, 3.1, 6, 5.5, 9]))).outcome, 'not_run');
});
test('crossover3: 21 units (model residual df 38 < 40) not run, 22 run; 2 x 2 crossover: period differences need df 24 (25 units not run, 26 run)', () => {
  const ord = n => Array.from({ length: n }, (_, i) => [[0, 1, 2], [1, 2, 0], [2, 0, 1]][i % 3]);
  const k3 = n => G(vec(n), vec(n, 1), vec(n, 2));
  const a = P.crossover3(k3(21), { order: ord(21) }); assert.ok(a.ok, a.reason); notRun(shape(a), 'table');
  const b = P.crossover3(k3(22), { order: ord(22) }); assert.ok(b.ok, b.reason); ran(shape(b));
  const x = n => P.xover(G(vec(n), vec(n, 1)), { first: Array.from({ length: n }, (_, i) => i % 2) });
  const lo = x(25); assert.ok(lo.ok, lo.reason); notRun(lo.checks.find(c => c.id === 'period_difference_shape'), 'in_groups');
  const hi = x(26); assert.ok(hi.ok, hi.reason); ran(hi.checks.find(c => c.id === 'period_difference_shape'));
});
test('TOST: paired and one-sample 11 not run, 12 run; two groups 12 + 12 (df 22) not run, 13 + 13 run', () => {
  const m = { margins: [-5, 5] };
  notRun(shape(T.tost(G(vec(11), vec(11, 1)), { ...m, design: 'paired' })), 'pairs'); ran(shape(T.tost(G(vec(12), vec(12, 1)), { ...m, design: 'paired' })));
  notRun(shape(T.tost([{ name: 'a', values: vec(11) }], { ...m, design: 'one_sample', value: 0 })), 'values'); ran(shape(T.tost([{ name: 'a', values: vec(12) }], { ...m, design: 'one_sample', value: 0 })));
  notRun(shape(T.tost(G(vec(12), vec(12, 1)), m)), 'in_groups'); ran(shape(T.tost(G(vec(13), vec(13, 1)), m)));
});
