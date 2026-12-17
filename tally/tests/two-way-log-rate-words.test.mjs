// Two-way log-rate words (polish job, 7 Dec 2026): the contrasts of a two-factor log-rate result read as the ratio of the daily
// multiplying factors, "higher" or "lower", never "faster" or "slower" (science review, 6 Dec 2026).
// Run from tally/: node --test tests/two-way-log-rate-words.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url), web = f => path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'several.js']) require(web(f));
const S = globalThis.TallySeveral, tr = (s, v) => globalThis.TALLY_T.tr(s, v);

test('two-way log rate: each contrast reads "multiplying factor was X% higher/lower (ratio ...; 95% CI ...)", never "faster"', () => {
  const pr = { ok: true, groups: [{ name: 'Control' }, { name: 'Drug' }], effect: { estimate: 0.05, contrasts: [
    { of: [1, 0], at: { by: 'Male' }, estimate: Math.log(1.1), ci: [Math.log(1.05), Math.log(1.15)] },
    { of: [1, 0], at: { by: 'Female' }, estimate: Math.log(0.8), ci: [Math.log(0.7), Math.log(0.9)] }] } };
  const lines = S.ratePairs(pr).map(e => S.rateWords(e, 'day', tr));
  assert.equal(lines.length, 2);
  assert.equal(lines[0], "Drug (Male) against Control: each day's multiplying factor was 10% higher (ratio 1.100; 95% CI 1.050 to 1.150)");
  assert.equal(lines[1], "Drug (Female) against Control: each day's multiplying factor was 20% lower (ratio 0.800; 95% CI 0.700 to 0.900)");
  for (const l of lines) assert.doesNotMatch(l, /faster|slower/);
});
