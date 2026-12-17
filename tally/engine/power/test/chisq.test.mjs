// chisq.mjs against SciPy (make_chisq_reference.py, chisq_reference.json): whole n and events exact, the continuous values to 1e-6 relative.
// Run from tally/: node --test engine/power/test/chisq.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';
import { createChisq } from '../chisq.mjs';
const ref = JSON.parse(readFileSync(new URL('./chisq_reference.json', import.meta.url), 'utf8'));
const C = createChisq(await loadPower());
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} against ${b}`);

test('chisqN against ncx2', () => {
  for (const r of ref.chisq) {
    const o = C.chisqN({ w: r.w, df: r.df, alpha: r.alpha, power: r.power });
    assert.equal(o.n, r.n, JSON.stringify(r)); close(o.nExact, r.nExact, 1e-6, 'nExact ' + JSON.stringify(r));
  }
});
test('log-rank with k groups against ncx2', () => {
  for (const r of ref.logrank) {
    const o = C.logrankKEvents({ hazardRatios: r.hazardRatios, alpha: r.alpha, power: r.power });
    assert.equal(o.events, r.events, JSON.stringify(r)); close(o.eventsExact, r.eventsExact, 1e-6, 'events');
  }
});
test('Cohen w from a table, rows and cols give df, bad input has a reason', () => {
  close(C.cohenW({ probs: ref.w.probs }).w, ref.w.w, 1e-12, 'w');
  assert.equal(C.chisqN({ w: 0.3, rows: 3, cols: 4 }).df, 6);
  assert.equal(C.chisqN({ w: 0, df: 2 }).why, 'effect');
  assert.equal(C.chisqN({ w: 0.3, rows: 1, cols: 3 }).why, 'table');
  assert.equal(C.logrankKEvents({ hazardRatios: [1, 1] }).why, 'effect');
  assert.equal(C.logrankKEvents({ hazardRatios: [1] }).why, 'hazards');
});
