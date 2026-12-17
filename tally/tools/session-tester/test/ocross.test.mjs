// B3 made reachable (19 November 2026): the two new answers to o_cross, walked in a browser through the whole session
// (sports-before.json, sports-matched.json; stored by make-ocross-fixtures.mjs), reach a computed result, and that
// result equals an independent value worked out here by hand: the paired t test from the within-one differences
// (t, df, mean difference, p from a Simpson integral of Student's t density, the 95% interval from the t quantile
// it implies), and McNemar's exact test from the changed pairs (two-sided binomial, p = 0.5). Not the engine's code.
// Run from tally/: node --test tools/session-tester/test/ocross.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const F = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures', 'ocross-cases.json'), 'utf8')).cases;
const line = (c, label) => { const l = c.analysis.find(x => x[0] === label); assert.ok(l, 'no line: ' + label); return l[1]; };
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

// Lanczos log gamma (g = 7, n = 9) and Student's t upper tail by Simpson's rule on the density
function lgamma(x) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = c[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function tUpper(t, df) {
  const k = Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI), f = x => k * Math.pow(1 + x * x / df, -(df + 1) / 2);
  const hi = t + 400, n = 200000, h = (hi - t) / n; let s = f(t) + f(hi);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(t + i * h);
  return s * h / 3;
}
const tQuant = (p, df) => { let lo = 0, hi = 50; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (tUpper(m, df) > p) lo = m; else hi = m; } return (lo + hi) / 2; };

test("o_cross 'before': the walked session reaches a paired t test, laid out one row per one, without it first", () => {
  const c = F['sports-before'], d = c.dataset, col = n => d.columns.indexOf(n);
  assert.equal(c.choice, 'pairedt');
  assert.equal(line(c, 'result 1: test'), 'Paired t test');
  assert.ok(d.rows.every(r => r[col('first')] === 'side A'), 'every one has side A (without it) first');
  const diffs = d.rows.map(r => r[col('result 1 side B')] - r[col('result 1 side A')]), n = diffs.length;
  const mean = diffs.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)), se = sd / Math.sqrt(n), t = mean / se, df = n - 1;
  assert.equal(line(c, 'result 1: pairs'), n);
  assert.equal(line(c, 'result 1: df'), df);
  close(line(c, 'result 1: mean difference, side B minus side A'), mean, 1e-9, 'mean difference');
  close(line(c, 'result 1: t'), t, 1e-9, 't');
  close(line(c, 'result 1: p'), 2 * tUpper(Math.abs(t), df), 1e-6, 'p');
  const q = tQuant(0.025, df), ci = line(c, 'result 1: 95% interval');
  close(ci[0], mean - q * se, 1e-6, 'interval low'); close(ci[1], mean + q * se, 1e-6, 'interval high');
});

test("o_cross 'matched': the walked session reaches McNemar's test on one row per matched pair", () => {
  const c = F['sports-matched'], d = c.dataset, A = d.columns.indexOf('side A'), B = d.columns.indexOf('side B');
  assert.equal(c.choice, 'mcnemar');
  const yes = v => v === 'yes', n = d.rows.length;
  assert.equal(n, 12, '24 players make 12 matched pairs');
  const b = d.rows.filter(r => yes(r[B]) && !yes(r[A])).length, a = d.rows.filter(r => yes(r[A]) && !yes(r[B])).length, m = a + b;
  let lo = 0; const choose = (N, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (N - k + i) / i; return r; };
  for (let k = 0; k <= Math.min(a, b); k++) lo += choose(m, k) / 2 ** m;
  assert.equal(line(c, 'changed_pairs'), m);
  close(line(c, 'p'), Math.min(1, 2 * lo), 1e-12, 'exact p');
  const pB = d.rows.filter(r => yes(r[B])).length / n, pA = d.rows.filter(r => yes(r[A])).length / n;
  close(line(c, 'effect: difference, side B against side A (newcombe_paired_hybrid_score)'), pB - pA, 1e-12, 'difference in shares');
});
