// poissondispersion (job stats-g13-s1, 10 Dec 2026; catalogue row 13.5): Pearson X2 over k - 1 on the unit totals (Cochran 1954), against
// statsmodels GLM Poisson with offset log time (pearson_chi2, df_resid; refs-poissondispersion.json from make_refs_poissondispersion.py), to 1e-9.
// The engine's own answers (engine-answers-poissondispersion.json) were committed before the references. Then rules and every refusal.
// Run: node --test engine/results/test/poissondispersion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load } from '../basic.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const D = read('./data-poissondispersion.json'), A = read('./engine-answers-poissondispersion.json');
const B = await load();
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const run = c => B.poissondispersion({ events: c.events, time: c.time });

test('the reviewer\'s example: counts 2, 15, 3, 20 each over 1 give X2 23.8 on 3 df, P about 3e-5', () => {
  const r = run(D.cases[0]);
  assert.equal(r.ok, true); close(r.test.value, 23.8, 'X2', 1e-14); assert.equal(r.test.df, 3); assert.ok(r.test.p > 2e-5 && r.test.p < 4e-5, String(r.test.p));
  close(r.dispersion, 23.8 / 3, 'X2 / df'); close(r.rate, 10, 'rate');
});

test('the engine gives the answers it gave before the references were computed', () => {
  for (const [i, c] of D.cases.entries()) { const r = run(c), a = A.cases[i]; assert.equal(a.id, c.id); assert.equal(r.test.value, a.chi2, c.id); assert.equal(r.test.p, a.p, c.id); assert.equal(r.test.df, a.df, c.id); }
});

test('every case against statsmodels GLM Poisson with offset (pearson_chi2, df_resid), to 1e-9', { skip: !existsSync(new URL('./refs-poissondispersion.json', import.meta.url)) && 'references not yet computed' }, () => {
  const R = read('./refs-poissondispersion.json');
  assert.equal(R.cases.length, D.cases.length);
  for (const [i, c] of D.cases.entries()) {
    const r = run(c), w = R.cases[i];
    assert.equal(w.id, c.id); close(r.test.value, w.pearson_chi2, c.id + ' X2'); assert.equal(r.test.df, w.df_resid, c.id + ' df');
    close(r.test.p, w.p, c.id + ' P'); close(r.rate, w.rate, c.id + ' rate');
  }
});

test('equal rates give X2 0 and P 1; a small expected count warns; time defaults to 1 per unit', () => {
  const r = run(D.cases[2]); assert.equal(r.test.value, 0); assert.equal(r.test.p, 1);
  assert.deepEqual(run(D.cases[3]).warnings, ['small_expected']); assert.deepEqual(run(D.cases[0]).warnings, []);
  assert.equal(B.poissondispersion({ events: [2, 15, 3, 20] }).test.value, run(D.cases[0]).test.value);
});

test('every refusal', () => {
  for (const [input, reason] of [[null, 'bad_counts'], [{ events: [1, -1] }, 'bad_counts'], [{ events: [1, 2.5] }, 'bad_counts'], [{ events: [1, 2], time: [1, 0] }, 'bad_time'],
    [{ events: [1, 2], time: [1] }, 'bad_time'], [{ events: [1, 2], time: [1, Infinity] }, 'bad_time'],
    [{ events: [0, 5], time: [1e-300, 1e300] }, 'bad_time'], [{ events: [1, 2], time: [1.7e308, 1.7e308] }, 'bad_time'], [{ events: [4] }, 'too_few_units'], [{ events: [0, 0, 0] }, 'no_events']]) {
    const r = B.poissondispersion(input); assert.equal(r.ok, false); assert.equal(r.reason, reason, JSON.stringify(input)); assert.equal(r.analysis, 'poissondispersion');
  }
});
