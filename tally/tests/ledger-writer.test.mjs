// MIT License, Copyright (c) 2026 Daniel Brady.
// The report writer and the ARRIVE table give each outcome its own counts, from the analysis ledger (handover.js):
// Stop 1 (a unit marked out), Stop 2 (two outcomes with different missing values), Stop 3 (paired, one blank and one marked out).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { reportContext, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const A = await load();

const ids = Array.from({ length: 12 }, (_, i) => 'M' + (i + 1)), grp = [...Array(6).fill('A'), ...Array(6).fill('B')];
const w = ids.map((_, i) => String(20 + i * 0.7 + (i >= 6 ? 3 : 0)));

/* the whole report through the real compute, with the ledgers attached by hand (as report-page.js does from each run) */
async function rep({ cols, roles, sheet, marks, test: tid, groups, ledgerId, order, noLedger }) {
  const rctx = reportContext(WEB);
  const t = { rows: cols[0].cells.length, cols, meta: { cols: roles.map(r => ({ holds: r === 'id' ? 'ID' : r === 'given' ? 'Group' : 'Measurement' })) } };
  const left = marks.map(m => ({ row: m.row, col: m.col, why: m.text, text: m.text }));
  const labels = { cols: roles.map(role => ({ role })), sheet: Object.assign({ left }, sheet) };
  rctx.TallyHandover = Object.assign({}, rctx.TallyHandover, { forSheet: () => labels });
  rctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }) };
  const X = { mark: (tb, r, j) => { const m = marks.find(q => q.row === r && q.col === j); return m ? { kind: 'out', text: m.text } : null; }, decimals: () => 2, plural: x => (x.endsWith('s') ? x : x + 's') };
  const p = { id: 'p', name: 'P', plan: { answers: { org: 'mouse', groups }, sealed: null }, result: { ok: true, planned: { id: tid, test: tid, control: '' }, primary: { test: tid, result: { ok: true } } } };
  const c = await rctx.TallyReport.compute(t, p, A, rctx.TallyEngineAdapter, X);
  assert.ok(!c.reason, String(c.reason));
  const W = rctx.TallyReportWriter;
  const data = Object.assign({}, c.data, { ledgers: {} });
  if (!noLedger) for (const m of c.plan.measures) {
    const o = { order: groups };
    if (sheet.layout !== 'wide') o.measure = m.name;
    const l = H.ledger({ cols, labels, id: ledgerId || tid, options: o });
    assert.ok(l && l.version === 1, 'ledger made for ' + m.name + ' ' + JSON.stringify(l));
    data.ledgers[m.key] = l;
  }
  const r = W.report(c.plan, c.results, data);
  const sec = id => W.text((r.sections.find(s => s.id === id) || { paragraphs: [] }).paragraphs);
  const si = W.si(c.plan, c.results, data), ar = W.arrive(c.plan, c.results, data);
  const siText = W.text(si.sections.map(s => [s.heading, ...(s.rows || []).map(x => [x.label, x.value]), ...(s.paragraphs || [])]));
  return { c, W, data, r, meth: sec('methods'), res: r.sections.find(s => s.id === 'results'), cap: W.text(r.figure ? [r.figure.caption] : []), si, siText, ar, row: id => (ar.find(x => x.id === id) || {}).text || '',
    all: JSON.stringify([r, si, ar]) };
}
const longCols = (extra, roles) => ({ cols: [{ name: 'Mouse', cells: ids }, { name: 'Group', cells: grp }, ...extra], roles: ['id', 'given', ...roles] });
const noBad = o => assert.ok(!/undefined|NaN/.test(o.all), 'no undefined or NaN');

test('Stop 1: a unit marked out with its reason is entered, left out and explained everywhere', async () => {
  const o = await rep({ ...longCols([{ name: 'Weight (g)', cells: w }], ['measure']), sheet: { layout: 'long', together: false }, marks: [{ row: 1, col: 1, text: 'invalid assignment' }], test: 'welch', groups: ['A', 'B'] });
  noBad(o);
  assert.match(o.meth, /Twelve mice/);
  assert.match(o.meth, /Eleven of 12 mice were used; 1 was excluded for invalid assignment\./);
  assert.ok(!/All 11 values were used|All 12 values were used/.test(o.meth), o.meth);
  assert.match(o.siText, /M2 was excluded for invalid assignment/);
  assert.match(o.siText, /12 entered/);
  assert.match(o.row('3b'), /M2 was excluded for invalid assignment/);
  assert.match(o.row('3c'), /A, 5; B, 6/);
});

const stop2 = async order => {
  const len = ids.map((_, i) => (i >= 8 ? '' : String(5 + i * 0.3 + (i >= 6 ? 1 : 0))));
  const w2 = w.map((v, i) => (i === 1 ? '' : v));
  const mc = [{ name: 'Weight (g)', cells: w2 }, { name: 'Length (cm)', cells: len }];
  if (order) mc.reverse();
  return rep({ ...longCols(mc, ['measure', 'measure']), sheet: { layout: 'long', together: false }, marks: [], test: 'welch', groups: ['A', 'B'] });
};

test('Stop 2: each outcome reports its own n, in either order', async () => {
  const a = await stop2(0), b = await stop2(1);
  for (const o of [a, b]) {
    noBad(o);
    assert.match(o.meth, /Twelve mice/);
    assert.match(o.meth, /For Weight, 11 of 12 mice were used; 1 had no value\./);
    assert.match(o.meth, /For Length, 8 of 12 mice were used; 4 had no value\./);
    assert.ok(!/Eleven of 12 mice were used|Eight of 12 mice were used/.test(o.meth), o.meth);
    const t = o.res.tables[0], col = n => t.columns.findIndex(h => h.startsWith(n + '\nn'));
    const wi = col('Weight'), li = col('Length');
    assert.ok(wi > 0 && li > 0, JSON.stringify(t.columns));
    assert.deepEqual(t.rows.map(r => r[wi]), ['5', '6']);
    assert.deepEqual(t.rows.map(r => r[li]), ['6', '2']);
    assert.match(o.cap, /n = 5 to 6 mice per group in [AB]/);
    assert.match(o.cap, /n = 2 to 6 mice per group in [AB]/);
    assert.match(o.row('3c'), /weight: A, 5, B, 6/);
    assert.match(o.row('3c'), /length: A, 6, B, 2/);
    assert.match(o.row('3b'), /Weight: M2: no value/);
    assert.match(o.row('3b'), /Length: M9, M10, M11, M12: no value/);
    assert.match(o.siText, /Weight 11 analysed, 5 to 6 per group/);
    assert.match(o.siText, /Length 8 analysed, 2 to 6 per group/);
  }
  /* reversing the columns changes no outcome's numbers, only the order */
  const nums = o => { const t = o.res.tables[0]; const g = n => { const i = t.columns.findIndex(h => h.startsWith(n + '\nn')); return t.rows.map(r => r[i]).join(','); }; return { w: g('Weight'), l: g('Length') }; };
  assert.deepEqual(nums(a), nums(b));
  assert.equal(a.meth.match(/For Weight, [^.]*\./)[0], b.meth.match(/For Weight, [^.]*\./)[0]);
  assert.equal(a.meth.match(/For Length, [^.]*\./)[0], b.meth.match(/For Length, [^.]*\./)[0]);
});

test('Stop 3: paired, one reading blank and one unit marked out: 12 entered, 10 analysed, never 11', async () => {
  const bx = ids.map((_, i) => String(10 + i)), ay = ids.map((_, i) => (i === 1 ? '' : String(12 + i * 1.1)));
  const o = await rep({ cols: [{ name: 'Mouse', cells: ids }, { name: 'Before', cells: bx }, { name: 'After', cells: ay }], roles: ['id', 'measure', 'measure'], sheet: { layout: 'wide', paired: true, together: false }, marks: [{ row: 2, col: 1, text: 'failed QC' }], test: 'pairedt', groups: ['Before', 'After'] });
  noBad(o);
  assert.match(o.meth, /^Twelve mice .*were studied, each measured twice.* Ten had complete pairs; 1 was excluded for failed QC and 1 was missing a reading\./);
  assert.ok(!/Eleven mice entered/.test(o.meth), o.meth);
  assert.match(o.siText, /12 entered/);
  assert.match(o.siText, /M3 was excluded for failed QC/);
  assert.match(o.siText, /M2: a reading was missing/);
  assert.match(o.row('3b'), /M3 was excluded for failed QC/);
  assert.match(o.row('3b'), /M2: a reading was missing/);
  assert.match(o.row('3b'), /10 mice that remain/);
  const d = o.W.disclosure({ sealed: { at: '1 Dec 2026', dataEntered: 0 }, measures: ['Measurement'], groups: ['Before', 'After'], leftOut: o.data.leftOut, runs: [], planned: {}, ledgers: o.data.ledgers });
  assert.match(o.W.text(d.paragraphs), /10 of 12 units were analysed; 1 was excluded for failed QC and 1 was missing a reading\./);
});

test('nothing left out: single-outcome wording is unchanged', async () => {
  const o = await rep({ ...longCols([{ name: 'Weight (g)', cells: w }], ['measure']), sheet: { layout: 'long', together: false }, marks: [], test: 'welch', groups: ['A', 'B'] });
  const n = await rep({ ...longCols([{ name: 'Weight (g)', cells: w }], ['measure']), sheet: { layout: 'long', together: false }, marks: [], test: 'welch', groups: ['A', 'B'], noLedger: true });
  assert.equal(o.meth, n.meth);
  assert.match(o.meth, /All 12 values were used/);
});

test('a ledger that disagrees with the engine adds one caution and no ledger counts', async () => {
  const o = await rep({ ...longCols([{ name: 'Weight (g)', cells: w }], ['measure']), sheet: { layout: 'long', together: false }, marks: [], test: 'welch', groups: ['A', 'B'] });
  const d = Object.assign({}, o.data, { ledgerWarnings: ['engine 11, ledger 12'] });
  const r = o.W.report(o.c.plan, o.c.results, d);
  const m = o.W.text(r.sections.find(s => s.id === 'methods').paragraphs);
  assert.match(m, /Caution: the datasheet and the analysis disagree/);
  assert.ok(!/engine 11/.test(m));
});
