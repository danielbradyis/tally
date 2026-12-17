// Small fixes (job fix-small-3, 29 Nov 2026): reasons beside null or infinite numbers; source: crash-confirm report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
const noNaN = (o, path = '') => {
  if (typeof o === 'number') { assert.ok(!Number.isNaN(o), path + ' is NaN'); return; }
  if (o && typeof o === 'object') for (const k of Object.keys(o)) noNaN(o[k], path + '.' + k);
};

test('fourpl with one reading per dose: fit ok, every dose sd null with a reason, no NaN', () => {
  const dose = [0.01, 0.1, 1, 10, 100, 1000], y = [99, 95, 70, 30, 6, 2];
  const r = A.fourpl({ dose, y });
  assert.equal(r.ok, true); assert.equal(r.doses.length, 6);
  for (const d of r.doses) { assert.equal(d.sd, null); assert.equal(d.sdReason, 'one_reading'); }
  noNaN(JSON.parse(JSON.stringify(r)));
});

test('doseresponse with one reading per dose: sd null with a reason, no NaN', () => {
  const r = A.doseresponse({ dose: [0, 0.1, 1, 10, 100, 1000], y: [99, 95, 70, 30, 6, 2] });
  if (r.ok) { for (const d of r.doses) { assert.equal(d.sd, null); assert.equal(d.sdReason, 'one_reading'); } noNaN(r.doses); }
});

const yn = (y, n) => [...Array(y).fill('yes'), ...Array(n).fill('no')];
test('fisher [[8,0],[1,7]]: odds ratio Infinity kept, reason zero_cell_infinite', () => {
  const r = A.fisher([{ name: 'g1', values: yn(1, 7) }, { name: 'g2', values: yn(8, 0) }]);
  assert.equal(r.ok, true); assert.equal(r.effect.estimate, Infinity); assert.equal(r.effect.ci[1], Infinity);
  assert.equal(r.effect.reason, 'zero_cell_infinite');
});
test('fisher [[0,8],[7,1]]: odds ratio 0 kept, lower end 0, reason zero_cell_infinite', () => {
  const r = A.fisher([{ name: 'g1', values: yn(7, 1) }, { name: 'g2', values: yn(0, 8) }]);
  assert.equal(r.ok, true); assert.equal(r.effect.estimate, 0); assert.equal(r.effect.ci[0], 0);
  assert.equal(r.effect.reason, 'zero_cell_infinite');
});
test('fisher with all cells positive and a finite interval has no reason', () => {
  const r = A.fisher([{ name: 'g1', values: yn(3, 5) }, { name: 'g2', values: yn(6, 2) }]);
  assert.equal(r.effect.reason, undefined);
});
