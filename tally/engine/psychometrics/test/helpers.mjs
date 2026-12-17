// Shared by the psychometrics tests: reference files of batch E, a relative-error comparison and a NaN sweep.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = new URL('../../../docs/jobs/partly-finish/e/', import.meta.url);
export const readJson = name => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
export const data = readJson('data-e.json');
export function comparer(REL, ABS = 1e-12) {
  const state = { compared: 0, worst: 0 };
  const near = (got, want, label) => {
    state.compared++;
    assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
    const diff = Math.abs(got - want);
    if (diff <= ABS) return;
    const rel = diff / Math.abs(want);
    state.worst = Math.max(state.worst, rel);
    assert.ok(rel <= REL, `${label}: got ${got}, expected ${want}, relative difference ${rel}`);
  };
  return { near, state };
}
export const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
export const refused = (r, analysis, reason) => {
  assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200));
  assert.equal(r.analysis, analysis); assert.equal(r.reason, reason);
  noBadNumbers(r);
};
