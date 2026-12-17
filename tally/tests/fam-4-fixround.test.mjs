// Fix round for job fam-apply (30 Nov 2026): faults found by review in the fam-4 families, each shown here before it was fixed.
// Run: node --test tests/fam-4-fixround.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, H, A, page, report, flat } from './fam-4-render.mjs';
import { context } from './result-registry-render.mjs';

const clone = o => JSON.parse(JSON.stringify(o));

/* B: a constant response made the figure's axis loop run for ever (RangeError: Invalid array length) */
test('B: a constant response shows a refusal or a figure, never a crash, on the page and in the report', async () => {
  const c = clone(CASES.fourpl[0]);
  c.name = 'constant response';
  c.cols[0].cells = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10'];
  c.cols[1].cells = ['1', '1', '3', '3', '10', '10', '30', '30', '100', '100'];
  c.cols[2].cells = ['5', '5', '5', '5', '5', '5', '5', '5', '5', '5'];
  let pg = null, rp = null, err = null;
  try { pg = await page('fourpl', c); rp = await report('fourpl', c); } catch (e) { err = e; }
  if (err && /hand-over refused|adapter refused/.test(String(err.message))) return;   /* a plain refusal before the run is fine */
  assert.equal(err, null, 'no crash: ' + (err && err.stack));
  assert.ok(flat(pg.root).length > 20);
  assert.ok(rp.reason || (rp.report && rp.report.length > 20), 'the report is written or says why not');
});

/* C: Kaplan-Meier */
const km = (name, ids, group, time, event) => { const c = clone(CASES.kaplanmeier[0]); c.name = name; c.order = ['A', 'B'];
  c.cols[0].cells = ids; c.cols[1].cells = group; c.cols[2].cells = time; c.cols[3].cells = event; return c; };
test('C1: a penalised (Firth) Cox model is named as such, not as "Efron ties", on the page and in the report', async () => {
  const ids = Array.from({ length: 12 }, (_, i) => 'S' + (i + 1));
  const c = km('firth', ids, [...Array(6).fill('A'), ...Array(6).fill('B')], ['3', '5', '7', '9', '11', '13', ...Array(6).fill('20')], [...Array(6).fill('yes'), ...Array(6).fill('no')]);
  const pg = await page('kaplanmeier', c), rp = await report('kaplanmeier', c);
  assert.match(pg.pr.effect.method, /firth/, 'the engine used the Firth model');
  for (const [what, text] of [['page', flat(pg.root)], ['report', rp.si]]) {
    assert.doesNotMatch(text, /Efron ties/, what);
    assert.match(text, /penalised \(Firth\) Cox model/, what);
  }
});
test('C2: units counted as rows are refused, with a plain reason, when an id is used twice', async () => {
  const ids = Array.from({ length: 24 }, (_, i) => 'S' + ((i % 12) + 1));
  const c = km('twice', ids, ids.map((_, i) => (i < 12 ? 'A' : 'B')), ids.map((_, i) => String(3 + (i % 12))), ids.map((_, i) => (i % 3 ? 'yes' : 'no')));
  const b = H.build({ cols: c.cols, labels: { cols: c.roles, sheet: { layout: 'long', differs: 'what' } }, chosen: { id: 'kaplanmeier', factors: 'one' }, options: { order: c.order } });
  assert.equal(b.ok, true); assert.deepEqual([b.unit.n, b.unit.rows], [12, 24]);
  const r = await context().TallyEngineAdapter.run(await A(), b);
  assert.equal(r.ok, false); assert.equal(r.reason, 'units_with_more_than_one_row_not_run_yet');
});

/* D: a name from a file with a control character U+0001 must not reach the SVG (XML 1.0 forbids it; the Word file would not open) */
test('D: kappa and 4PL figures drop characters XML 1.0 forbids from names', async () => {
  const bad = 'A\u0001B&"\'';
  const k = clone(CASES.kappa[0]); k.cols[1].cells = k.cols[1].cells.map(v => (v === 'mild' ? bad : v)); k.cols[2].cells = k.cols[2].cells.map(v => (v === 'mild' ? bad : v));
  const f = clone(CASES.fourpl[0]); f.cols[1].name = 'Dose ' + bad + ' (nM)'; f.cols[2].name = 'Response ' + bad + ' (%)';
  for (const [id, c] of [['kappa', k], ['fourpl', f]]) {
    const rp = await report(id, c);
    assert.equal(rp.reason, undefined, id + ' ' + rp.reason);
    const svg = String(rp.fig && (rp.fig.svg || rp.fig));
    assert.match(svg, /<svg/, id);
    assert.doesNotMatch(svg, /\u0001/, id + ': no U+0001 in the SVG');
  }
});

/* E: the kappa interval is shown cut at -1 and 1 (the engine's own interval is unchanged and can read 1.01) */
test('E: a kappa interval above 1 is shown as 1.00, on the page, in the details and in the report, and the details say so', async () => {
  const c = CASES.kappa[1], pg = await page('kappa', c), rp = await report('kappa', c);
  assert.ok(pg.pr.effect.ci[1] > 1, 'the engine gives ' + pg.pr.effect.ci[1]);
  const lo = pg.pr.effect.ci[0].toFixed(2);
  for (const [what, text] of [['page', flat(pg.root)], ['report', rp.report], ['si', rp.si]]) {
    assert.match(text, new RegExp('95%\\u00a0CI ' + lo + ' to 1\\.00'), what);
    assert.doesNotMatch(text, /to 1\.01/, what);
  }
  assert.match(flat(pg.root), /cut at [-−]1 and 1[^.]*the engine[’']s own value is not cut/i);
  assert.doesNotMatch(flat(pg.root), /not cut off at 1/);
});
