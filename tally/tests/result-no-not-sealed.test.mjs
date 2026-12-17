// The Result page's details table says nothing about a plan that was never stamped (job no-not-sealed, 3 Dec 2026; Daniel, ROAD D8:
// no negative label on an analysis with no stamped plan, "too damning"). A stamped plan keeps its Status row unchanged.
// Run: node --test tests/result-no-not-sealed.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const A = await load();
const plain = v => JSON.parse(JSON.stringify(v));
const texts = n => { const o = []; (function w(x) { if (typeof x === 'string') o.push(x); else if (x && typeof x === 'object') { if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); (x.kids || []).forEach(w); } })(n); return o; };
/* the <dl> under the "Plan" heading of the details table, as [term, value] pairs */
function planRows(tree) {
  let found = null;
  (function w(x) {
    if (found || !x || typeof x !== 'object') return;
    const k = x.kids || [];
    const i = k.findIndex(c => c && c.tag === 'h3' && c.attrs && c.attrs.text === 'Plan');
    if (i >= 0 && k[i + 1] && k[i + 1].tag === 'dl') { found = k[i + 1]; return; }
    k.forEach(w);
  })({ kids: tree });
  assert.ok(found, 'the details table has a Plan column');
  const out = [];
  for (let i = 0; i < found.kids.length; i += 2) out.push([found.kids[i].attrs.text, found.kids[i + 1].attrs.text]);
  return out;
}

async function page(sealed) {
  const ctx = context();
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const a = [112, 98, 105, 120, 101], b = [121, 104, 109, 131, 110];
  const built = H.build({ cols: [{ name: 'Control', cells: a.map(String) }, { name: 'Treated', cells: b.map(String) }], labels: { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given' } }, chosen: { id: 'welch', factors: 'one' }, options: {} });
  assert.equal(built.ok, true, JSON.stringify(built).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, built);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-12-03T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Grip strength', unit: 'g', unitShort: 'g', measureCol: 'Y', groupCol: 'G', order: ['Control', 'Treated'], decimals: 1, entered: 10, out: [], died: [], groups: r.input.groups, others: [] },
    planned: { id: 'welch', test: 'welch', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed }, result, runs: [] }, save() {} });
  return plain(host.kids);
}

test('no stamped plan: no Status row and no "Not sealed" anywhere on the Result page', async () => {
  const tree = await page(null);
  assert.ok(!texts({ kids: tree }).some(t => /not sealed/i.test(t)), 'no "Not sealed" text');
  assert.ok(!planRows(tree).some(([k]) => k === 'Status'), 'no Status row');
});

test('stamped before data: the Status row still says "Sealed before data"', async () => {
  const tree = await page({ at: '2026-12-01T09:00:00.000Z', sha256: 'cd'.repeat(32), record: { dataEntered: 0 } });
  assert.deepEqual(planRows(tree).find(([k]) => k === 'Status'), ['Status', 'Sealed before data']);
});
