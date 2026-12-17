// How a p value that is only a bound (pBound) reads on screen: Spearman's AS 89 bound (job O) and the
// Shapiro-Wilk bound. Loads the real stats.js, charts.js and wizard.js. Run from tally/: node --test tests/pbound.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const ctx = { UI: { el: () => null, md: () => null }, TallyData: {} };
vm.createContext(ctx);
for (const f of ['stats.js', 'charts.js', 'test-chooser.js', 'wizard.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx);
const S = ctx.Stats, W = ctx.Wizard;
const res = r => ({ r, kind: 'corr' });

test('a bounded Spearman p (21 or more pairs, perfect order) reads "p < 0.001", never "p = 0.001"', () => {
  const x = Array.from({ length: 30 }, (_, i) => i + 1), r = S.spearman(x, x.map(v => 2 * v + 1));
  assert.equal(r.pBound, true);
  assert.match(W.statLine(res(r)), /p < 0\.001/);
  const words = W.interpret('spearman', res(r), '');
  assert.match(words, /fewer than 1 in 1,000 samples/);
  assert.match(words, /\(p < 0\.001\)/);
  assert.doesNotMatch(W.statLine(res(r)) + words, /p = 0\.001|about 0\.1%/);
});

test('an ordinary Spearman p still reads "p = ..."', () => {
  const r = S.spearman([1, 2, 3, 4, 5, 6, 7, 8], [2, 1, 4, 3, 6, 5, 8, 7]);
  assert.ok(!r.pBound);
  assert.match(W.statLine(res(r)), /p = 0\.\d/);
  assert.match(W.interpret('spearman', res(r), ''), /about [\d.]+% of samples/);
});

test('a bound already below 0.0001 (as the Shapiro-Wilk bound of 1e-19) reads "p < 0.0001", without a doubled "<"', () => {
  const line = W.statLine(res({ ok: true, rho: 0.99, n: 30, p: 1e-19, pBound: true }));
  assert.match(line, /p < 0\.0001$/);
  assert.doesNotMatch(line, /< </);
});
