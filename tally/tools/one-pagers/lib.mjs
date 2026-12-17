// One-pager helpers: loads Tally's own engine, report writer and figure code in Node (no screen) and runs one example
// through the same path as the Report page (Report.compute, figure1). Used by make.mjs and by its test.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { load } from '../../engine/results/index.mjs';
import { FIGURES } from '../../source/web/figure-page/parts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TALLY = path.join(here, '..', '..');
export const WEB = path.join(TALLY, 'source', 'web');
const require = createRequire(import.meta.url);
const w = f => path.join(WEB, f);

let world = null;
export async function getWorld() {
  if (world) return world;
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'names.js']) require(w(f));
  /* the figure code as build.mjs packs it for the report: the Figures page's list plus graphs-relate, graphs-checks and compact-grid before panel.js */
  for (const f of FIGURES.flatMap(f => (f === 'panel.js' ? ['graphs-relate.js', 'graphs-checks.js', 'compact-grid.js', f] : [f]))) vm.runInThisContext(fs.readFileSync(w('figures/' + f), 'utf8'), { filename: f });
  globalThis.TallyFigures.make.preset = JSON.parse(fs.readFileSync(w('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  const fam = fs.readdirSync(w('families')).filter(f => f.endsWith('.js') && f !== 'registry.js');
  for (const f of ['registry.js', ...fam]) require(w('families/' + f));
  require(w('handover.js'));
  /* the plan's words for the subjects (plan.js subj), as the page has them: "people", "mice", never "units" */
  for (const f of ['ui.js', 'icons.js', 'plan.js']) require(w(f));
  /* the figures are the product's own, drawn with its own widths, titles and brackets (job text-fixes, 2 Dec 2026: "the figures all have to be the same") */
  const Adapter = require(w('engine-adapter.js')), W = require(w('report-writer.js')), Report = require(w('report-page.js'));
  world = { A: await load(), Adapter, W, Report, X: globalThis.TallySheet, D: globalThis.TallyData, F: globalThis.TallyFigures };
  return world;
}

/* a small CSV reader (quotes, one delimiter); returns rows of objects keyed by the header */
export function readCsv(text, d = ',') {
  const split = line => { const o = []; let c = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === d && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
  const L = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean), h = split(L[0]).map(s => s.trim());
  return L.slice(1).map(l => Object.fromEntries(split(l).map((v, i) => [h[i], v])));
}
export const csvText = (cols, rows) => [cols.join(','), ...rows.map(r => r.map(v => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v)).join(','))].join('\n') + '\n';

/* the plain numbers of an engine result: scalars and short arrays of scalars, down to three levels (for the stored file) */
export function plain(v, depth = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' || typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) return depth > 3 ? undefined : v.length > 60 ? undefined : v.map(x => plain(x, depth + 1));
  if (v && typeof v === 'object') { if (depth > 3) return undefined; const o = {}; for (const [k, x] of Object.entries(v)) { const y = plain(x, depth + 1); if (y !== undefined) o[k] = y; } return o; }
  return undefined;
}

/* spec: { id, csv, meta: [{what, holds, unit}], answers: {...}, name, pageW, planned? }  -> { ok, reason, engine, results, tables, figure } */
const PLURAL = { person: 'people', fly: 'flies', class: 'classes', serum: 'serum samples', patient: 'patients' };
export async function runSpec(spec) {
  const { A, Adapter, W, Report, X, D } = await getWorld();
  const t = D.tableFromText(spec.csv, spec.name || 'Example');
  X.applyMeta(t, { cols: spec.meta, marks: {} });
  if (spec.labels) t.meta.labels = spec.labels;   /* the right panel's labels (handover.js readLabels), for designs the old title row cannot say */
  /* the subject in the words of the question flow's field packs (plan.js subj: a.subject, a.subjects), with its plural */
  const answers = Object.assign({}, spec.answers || {}), org = String(answers.org || '');
  if (org && !answers.subject && org !== 'mouse') Object.assign(answers, { subject: org, subjects: PLURAL[org] || org + 's' });
  const planned = Object.assign({ id: spec.id, test: spec.id, alpha: 0.05, pairs: 1, control: '' }, spec.planned || {});
  const p = { id: 'p-1', name: spec.name || 'Example', title: spec.name || 'Example', plan: { answers, sealed: null },
    result: { ok: true, at: '2026-12-02T10:00:00.000Z', planned, primary: { test: spec.id, result: { ok: true } } }, runs: [] };
  const c = await Report.compute(t, p, A, Adapter, X);
  if (c.reason) return { ok: false, reason: c.reason };
  const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const f = Report.figure1(d, spec.pageW || 183);
  const keys = Object.keys(c.results), first = c.results[keys[0]];
  /* some family figures carry no SVG namespace (counts, correlation); an image of the file needs it (as report-docx.js withNs) */
  if (f.ok && typeof f.svg === 'string' && !/^<svg[^>]*\sxmlns=/.test(f.svg)) f.svg = f.svg.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
  return { ok: true, test: c.test, primary: first && first.primary ? first.primary.result : null, measures: keys, text: Report.copyText(d, 'report'), figure: f, d, c };
}
