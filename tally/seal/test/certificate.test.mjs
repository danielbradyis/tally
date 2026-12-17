// The certificate of a trusted time (job stamp-cert, 2 Dec 2026): what it says for a stamped, an unchecked and an unstamped plan.
// Run from tally/seal: node --test test/certificate.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { certificateContent } from '../certificate.mjs';

const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? v[k] : m));
const FP = 'ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12';
const base = { title: 'Diets and silk', project: 'Silk', fingerprint: FP, sealedAt: '2026-12-01T09:30:00.000Z' };
const text = c => [c.title, ...c.rows.flat(), ...c.notes, ...c.steps].join('\n');

test('stamped and checked: fingerprint, time, service, token and how to verify', () => {
  const c = certificateContent({ ...base, state: 'verified', time: '2026-12-01T09:31:07.000Z', service: 'Sectigo', token: true }, tr);
  const t = text(c);
  assert.equal(c.state, 'verified');
  assert.ok(t.includes(FP.replace(/(.{8})(?=.)/g, '$1 ')), 'full fingerprint in groups');
  assert.ok(t.includes('2026-12-01 09:31:07 UTC') && t.includes('Sectigo'));
  assert.match(t, /Held, and checked/);
  assert.match(t, /Check this stamp/);
  assert.match(t, /does not show who wrote the plan/);
});
test('a kept time that did not pass its check certifies nothing', () => {
  const c = certificateContent({ ...base, state: 'unchecked', time: '2026-12-01T09:31:07.000Z', service: 'Sectigo', token: true }, tr);
  assert.equal(c.state, 'unchecked');
  assert.ok(!text(c).includes('09:31:07') && !c.steps.length);
  assert.match(text(c), /no trusted time is certified/);
});
test('not stamped: a clear "not stamped" state, the clock is not proof', () => {
  for (const i of [{ ...base, state: 'none' }, { ...base, state: 'verified', time: '2026-12-01T09:31:07.000Z', service: 'Sectigo', token: false }, null]) {
    const c = certificateContent(i, tr);
    assert.equal(c.state, 'none');
    assert.match(text(c), /Not time-stamped/);
    assert.ok(!/Sectigo|Trusted time/.test(text(c)));
  }
});
test('a verified claim without time or service falls back to unchecked; control characters are dropped', () => {
  assert.equal(certificateContent({ ...base, state: 'verified', token: true, service: 'X' }, tr).state, 'unchecked');
  const c = certificateContent({ ...base, title: 'A‮B\nC', state: 'none' }, tr);
  assert.equal(c.rows[0][1], 'A B C');
});
