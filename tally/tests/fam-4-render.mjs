// What the hand-over, the engine, the Result page and the report give for each data set of tests/fam-4-cases.json, for the
// fam-4 tests (job fam-4, 29 Nov 2026: Kaplan-Meier, Bland-Altman, kappa, weighted kappa, four-parameter logistic curve), with
// the R references of tests/fam-4-refs.json (made by tests/fam-4-refs.R). MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, reportContext, WEB } from './result-registry-render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
export const H = require(path.join(WEB, 'handover.js'));
export const CASES = JSON.parse(fs.readFileSync(path.join(here, 'fam-4-cases.json'), 'utf8'));
export const REFS = JSON.parse(fs.readFileSync(path.join(here, 'fam-4-refs.json'), 'utf8'));
export const plain = v => JSON.parse(JSON.stringify(v));
export const NB = '\u00a0';
export { WEB };
/* every text of a tree of { tag, attrs, kids }, in order */
export const texts = n => { const o = []; (function w(x) { if (!x) return; if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); for (const k of x.kids || []) w(k); if (typeof x === 'string') o.push(x); })(n); return o; };
export const find = (n, tag, cls) => { const o = []; (function w(x) { if (!x || typeof x !== 'object') return; if (x.tag === tag && (!cls || x.attrs.class === cls)) o.push(x); for (const k of x.kids || []) w(k); })(n); return o; };
export const flat = n => texts(n).join(' ');
/* two numbers agree to 1e-6 (of the larger of 1 and the reference) */
export const near = (got, want, what) => assert.ok(typeof got === 'number' && typeof want === 'number' && Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want)), what + ': engine ' + got + ', R ' + want);
/* numbers as the pages write them */
export const num = (v, d) => { const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
export const sig3 = v => String(Number(v.toPrecision(3))).replace('-', '−');
/* P on the Result page (families/registry.js P.text of the engine's shown digits) and in the report (report-writer.js fmtP) */
export const pReport = p => (p < 0.0001 ? '< 0.0001' : p.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));
/* a P in a report sentence after "P ": below 0.001 "< 0.001 (0.00074)", the exact value in brackets, square inside brackets (job figure-words, 6 Dec 2026;
   Daniel 5 Dec 2026: "you can give the < 0.001 in the main and the actual number in brackets") */
const SUPS = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const pExact = p => (p >= 1e-4 ? String(Number(p.toPrecision(2))) : (([m, e]) => `${m}\u00a0×\u00a010${String(Number(e)).replace(/./g, c => SUPS[c])}`)(p.toExponential(1).split('e')));
/* a count at the start of a sentence in words (job figure-words: "don't start sentences with numbers"): "Fourteen", "Forty-two", "In total, 120" */
const W1 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], W10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export const nStart = n => { if (n > 99) return 'In total, ' + n; const w = n < 20 ? W1[n] : W10[Math.floor(n / 10)] + (n % 10 ? '-' + W1[n % 10] : ''); return w.charAt(0).toUpperCase() + w.slice(1); };
export const pSaySI = (p, inner) => (p < 0.001 ? `<\u00a00.001 ${inner ? '[' : '('}${pExact(p)}${inner ? ']' : ')'}` : '= ' + pReport(p));   /* the supplementary information keeps the exact value */
export const pSay = (p, inner) => (p < 0.001 ? (/×/.test(pExact(p)) && inner ? '<\u00a00.001' : `<\u00a00.001 ${inner ? '[' : '('}${pExact(p)}${inner ? ']' : ')'}`) : '= ' + pReport(p));   /* on a main line of the Report a P in powers of ten is left out (13 Dec 2026) */
/* a P as the Result page shows it (the engine's own digits, two significant) is R's P rounded so; a P in powers of ten is not read here */
export const pShown = (shown, p, what) => { if (/[×<]/.test(shown)) return; assert.ok(Math.abs(Number(shown) - p) <= 0.5000001 * Math.pow(10, Math.floor(Math.log10(p)) - 1), what + ': shown ' + shown + ', R ' + p); };
/* the text holds s: the message shows where it should have been */
export const says = (text, s, what) => assert.ok(text.includes(s), (what || 'text') + ' should hold "' + s + '": ' + text.slice(0, 600));

const labelsOf = c => ({ cols: c.roles, sheet: { layout: 'long', differs: 'what' } });
const subj = () => ({ one: 'mouse', many: 'mice' });
/* the column names the Result page keeps of a case (result.js run: data.measureCol, data.groupCol), as each family's gather gives them */
const NAMES = { kaplanmeier: c => [c.cols[2].name, c.cols[1].name], blandaltman: c => [c.cols[1].name, c.cols[2].name], kappa: c => [c.cols[1].name, c.cols[2].name], wkappa: c => [c.cols[1].name, c.cols[2].name], fourpl: c => [c.cols[2].name, c.cols[1].name] };
const decimalsOf = cells => Math.max(0, ...cells.map(v => (/^-?\d*\.(\d+)$/.exec(String(v).trim()) || ['', ''])[1].length));
let engine = null;
export const A = () => (engine = engine || load());

/* one case through the hand-over, the adapter and the Result page: { b, r, p, root, ctx } */
export async function page(id, c) {
  const ctx = context(); ctx.TallyPlan.subj = subj;
  const b = H.build({ cols: c.cols, labels: labelsOf(c), chosen: { id, factors: 'one' }, options: c.order ? { order: c.order } : {} });
  if (b.ok !== true) throw new Error('hand-over refused ' + c.name + ': ' + JSON.stringify(b).slice(0, 300));
  const r = await ctx.TallyEngineAdapter.run(await A(), b);
  if (!r.ok) throw new Error('adapter refused ' + c.name + ': ' + JSON.stringify(r).slice(0, 300));
  const [measureCol, groupCol] = NAMES[id](c), entered = c.cols.slice(1).reduce((s, col) => col.cells.map((v, i) => s[i] || String(v).trim() !== ''), []).filter(Boolean).length;
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: measureCol, unit: '', unitShort: '', measureCol, groupCol, order: c.order || [], decimals: decimalsOf(c.cols.find(x => x.name === measureCol).cells), entered, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const p = { id: 'p', title: c.name, plan: { answers: {}, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { b, r, pr: result.primary.result, p, root: host.kids[0], ctx };
}
/* the same case as the Report page computes and writes it: { d, report, si, fig, word } (texts), or { reason } */
export async function report(id, c) {
  const ctx = reportContext(WEB), unit = n => (/\(([^)]*)\)\s*$/.exec(n) || ['', ''])[1];
  const t = { rows: c.cols[0].cells.length, cols: c.cols.map(x => ({ name: x.name, cells: x.cells.slice() })), meta: { cols: c.cols.map(x => ({ unit: unit(x.name) })), marks: {} } };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => labelsOf(c) });
  ctx.TallyPlan = { subj, analysis: () => null };
  const p = { id: 'p', name: c.name, title: c.name, plan: { answers: { org: 'mouse', groups: c.order || [] }, sealed: null }, result: { ok: true, planned: { id }, primary: { test: id, result: { ok: true } } } };
  const inp = await ctx.TallyReport.compute(t, p, await A(), ctx.TallyEngineAdapter, ctx.TallySheet);
  if (inp.reason) return { reason: inp.reason };
  const W = ctx.TallyReportWriter, d = { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) };
  const word = [await ctx.TallyReport.wordBlocks(d, 'report', p), await ctx.TallyReport.wordBlocks(d, 'si', p)];
  return { d, inp, report: ctx.TallyReport.copyText(d, 'report'), si: ctx.TallyReport.copyText(d, 'si'), fig: ctx.TallyReport.figure1(d, 170), word, ctx, pr: inp.results[inp.plan.measures[0].key].primary.result };
}

/* the pages before the run, from a datasheet that holds the case: the family's own reading of the sheet (gather), what "What would
   you like to do?" and "You chose" show, and whether the rows shown as used are the rows the hand-over reads (result.js explain) */
export function before(id, c) {
  const ctx = context(); ctx.TallyPlan.subj = subj;
  const t = { rows: c.cols[0].cells.length, cols: c.cols.map(x => ({ name: x.name, cells: x.cells.slice() })), meta: {} }, labels = labelsOf(c);
  ctx.TallyApp.table = () => t;
  ctx.TallySheet = { mark: () => null, header: (tt, j) => { const n = tt.cols[j].name, m = /\(([^)]*)\)\s*$/.exec(n); return [n.replace(/\s*\([^)]*\)\s*$/, ''), '', '', m ? m[1] : '']; }, decimals: (tt, j) => decimalsOf(tt.cols[j].cells) };
  ctx.TallyHandover = Object.assign({}, H, { forSheet: () => labels });
  const R = require(path.join(WEB, 'families', 'registry.js')), order = c.order || [];
  const an = { id, canRun: true, k: order.length, test: R.of(id).planWords(id, {}, x => x), alpha: 0.05, pairs: 1, control: '', robustness: [], lines: [] };
  ctx.TallyPlan.analysis = () => an; ctx.TallyPlan.groupsOf = () => order;
  const p = { id: 'p', title: c.name, plan: { answers: { flow: { rows: {}, choice: { id } } }, sealed: null }, runs: [], result: null };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  const pick = host.kids[0], d = ctx.TallyResult.gather(p);
  if (d.reason) return { ctx, d, pick, reason: d.reason };
  const used = d.rows.filter(x => !x.mark && x.value !== '');
  const row = find(pick, 'button', 'trow')[0]; row.handlers.onclick();
  const confirm = host.kids[0];
  const b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: { id, factors: 'one' }, options: { order: d.order, measure: d.measureCol } });
  return { ctx, d, used, pick, confirm, b, stop: b.ok ? ctx.TallyResult.explain(b, used) : null, checks: find(confirm, 'li').map(li => [li.attrs.class !== 'bad', texts(li).filter(x => !/^icon:/.test(x)).join('')]) };
}
