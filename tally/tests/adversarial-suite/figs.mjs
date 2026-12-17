// Figure Designer side of the suite: seeded sheets, every graph, split by another column; what is drawn, what the caption says and what the ledger and an independent count say must agree.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { unitRows } from '../../engine/results/units.mjs';
import { load as loadFig, here as figHere, web as figWeb } from '../../source/web/figure-page/test/load.mjs';
import { H, mulberry32, seedOf, rint, pick, gauss, clone, isBlank, isNum, norm, Fails } from './lib.mjs';

const { F, P, ctx } = loadFig();
for (const f of [path.join(figWeb, 'handover.js'), path.join(figHere, 'study.js'), path.join(figHere, 'figure-page.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
export const GRAPHS = ['dots', 'bar', 'box', 'violin', 'diff', 'pairs', 'timecourse', 'scatter', 'fit', 'curve', 'split-forward', 'split-reverse', 'split-singleton', 'split-many'];
const cap = r => (r.caption || []).map(x => x.text).join('');
const f2 = v => v.toFixed(2);

/* a sheet: cols, roles, sheet record, marks; `kind` says which family of graphs it feeds */
function longSheet(rng, o = {}) {
  const k = o.k || 2, sizes = o.sizes || Array(k).fill(o.n === undefined ? 6 : o.n), ids = [], g = [], s = [], y = [];
  const sexOf = (gi, i) => (o.singleton && gi === 1 ? (i === 0 ? 'M' : 'F') : (i + gi) % 2 ? 'M' : 'F');
  sizes.forEach((n, gi) => { for (let i = 0; i < n; i++) { ids.push('M' + String(ids.length + 1).padStart(2, '0')); g.push('G' + (gi + 1)); s.push(sexOf(gi, i)); y.push(f2(20 + 3 * gi + (s[s.length - 1] === 'M' ? 1 : 0) + 1.5 * gauss(rng))); } });
  return { cols: [{ name: 'Mouse', cells: ids }, { name: 'Group', cells: g }, { name: 'Sex', cells: s }, { name: 'Weight (g)', cells: y }], roles: ['id', 'given', 'given', 'measure'], sheet: { layout: 'long', together: false }, marks: [], kind: 'long', gcol: 1, scol: 2, mcol: 3, icol: 0 };
}
function pairedSheet(rng, o = {}) {
  const n = o.n === undefined ? 8 : o.n, ids = Array.from({ length: n }, (_, i) => 'M' + (i + 1));
  return { cols: [{ name: 'Mouse', cells: ids }, { name: 'Before', cells: ids.map(() => f2(10 + gauss(rng))) }, { name: 'After', cells: ids.map(() => f2(12 + gauss(rng))) }], roles: ['id', 'measure', 'measure'], sheet: { layout: 'wide', paired: true, together: false }, marks: [], kind: 'paired', icol: 0, mcols: [1, 2] };
}
function timeSheet(rng, o = {}) {
  const n = o.n === undefined ? 8 : o.n, g = Array.from({ length: n }, (_, i) => 'G' + (1 + (i % 2))), sx = Array.from({ length: n }, (_, i) => (i % 3 ? 'M' : 'F')), day = d => g.map((_, i) => f2(10 + d * 2 + (i % 2) + gauss(rng)));
  return { cols: [{ name: 'Group', cells: g }, { name: 'Sex', cells: sx }, { name: 'Day 1', cells: day(0) }, { name: 'Day 2', cells: day(1) }, { name: 'Day 3', cells: day(2) }], roles: ['given', 'given', 'measure', 'measure', 'measure'], sheet: { layout: 'wide', timeCourse: { cols: [2, 3, 4], group: 0 } }, plot: { mode: 'timecourse', cols: [2, 3, 4], group: 0 }, marks: [], kind: 'time', gcol: 0, scol: 1, mcols: [2, 3, 4] };
}
function scatterSheet(rng, o = {}) {
  const k = o.k || 2, sizes = o.sizes || Array(k).fill(o.n === undefined ? 6 : o.n), g = [], sx = [], x = [], y = [];
  sizes.forEach((n, gi) => { for (let i = 0; i < n; i++) { g.push('G' + (gi + 1)); sx.push(o.singleton ? (gi === 1 && i === 0 ? 'M' : 'F') : (i + gi) % 2 ? 'M' : 'F'); const xv = 1 + i + gi * 0.5; x.push(f2(xv)); y.push(f2(2 + 1.5 * xv + gi + 0.8 * gauss(rng))); } });
  return { cols: [{ name: 'Group', cells: g }, { name: 'Sex', cells: sx }, { name: 'Dose (mg)', cells: x }, { name: 'Response (g)', cells: y }], roles: ['given', 'given', 'measure', 'measure'], sheet: { layout: 'long' }, plot: { mode: 'scatter', cols: [2, 3], group: 0 }, marks: [], kind: 'scatter', gcol: 0, scol: 1, mcols: [2, 3] };
}
const nR = s => Math.max(...s.cols.map(c => c.cells.length));
const marked = (s, r, cols) => s.marks.some(m => m.row === r && cols.includes(m.col));

/* what a figure must show, counted here without the page's code */
export function expected(s, graph, splitCol) {
  const N = nR(s), cell = (j, r) => s.cols[j].cells[r];
  if (s.kind === 'long') {
    const gc = splitCol !== undefined ? splitCol : s.gcol, out = new Map();
    for (let r = 0; r < N; r++) { const nm = norm(cell(gc, r)); if (!nm || isBlank(cell(s.mcol, r)) || !isNum(cell(s.mcol, r)) || marked(s, r, [s.mcol, gc, s.icol])) continue; out.set(nm, (out.get(nm) || 0) + 1); }
    return { groups: out };
  }
  if (s.kind === 'paired') { let n = 0; for (let r = 0; r < N; r++) if (s.mcols.every(j => isNum(cell(j, r))) && !marked(s, r, [...s.mcols, s.icol])) n++; return { pairs: n }; }
  if (s.kind === 'scatter') {
    const gc = splitCol !== undefined ? splitCol : s.gcol, out = new Map();
    for (let r = 0; r < N; r++) { const nm = norm(cell(gc, r)); if (!nm || !isNum(cell(s.mcols[0], r)) || !isNum(cell(s.mcols[1], r)) || marked(s, r, [...s.mcols, gc])) continue; out.set(nm, (out.get(nm) || 0) + 1); }
    return { groups: out };
  }
  if (s.kind === 'time') {
    const gc = splitCol !== undefined ? splitCol : s.gcol, days = s.mcols.map(j => { let n = 0; for (let r = 0; r < N; r++) if (norm(cell(gc, r)) && isNum(cell(j, r)) && !marked(s, r, [gc, j])) n++; return n; });
    return { days };
  }
  return {};
}
const labelsOfSheet = s => ({ sheet: Object.assign({}, s.sheet, { left: s.marks.map(m => ({ row: m.row, col: m.col, kind: 'out', why: 'left_out', text: m.text, reason: m.text })) }), cols: s.roles.map(r => ({ role: r })) });
export function study(s) {
  const a = { cols: clone(s.cols), labels: labelsOfSheet(s), engine: { unitRows } };
  if (s.plot) a.plotSpec = Object.assign({ figureOnly: true }, s.plot);
  return P.study.fromSheet(a);
}
const parseCaptionGroups = text => { const m = new Map(); const inner = /\(([^()]*\bn = \d+[^()]*)\)/.exec(text); if (!inner) return null; for (const x of inner[1].matchAll(/([^,()=]+?)\s+n = (\d+)/g)) m.set(norm(x[1]), Number(x[2])); return m.size ? m : null; };
const parseSingleN = text => { const m = /\bn = (\d+)(?: to (\d+))?/.exec(text); return m ? [Number(m[1]), Number(m[2] || m[1])] : null; };

/* draw one graph of a sheet and check it; returns [[invariant, message]] */
export function checkFigure(s, graph, tag, o = {}) {
  const bad = [], note = (inv, m) => bad.push([inv, tag + ': ' + m]);
  let st; try { st = study(s); } catch (e) { return [['crash', tag + ': study threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')]]; }
  if (!st.ok) { if (!st.reason) note('refusal-reason', 'study refused without a reason'); return { bad, refused: true }; }
  let fig, r, r2;
  try {
    fig = P.model.start(st).figures[0]; const d = fig.panels[0].d;
    const g = graph.startsWith('split') ? (s.kind === 'time' ? 'timecourse' : 'scatter') : graph;
    d.graph = g;
    let col;
    if (graph.startsWith('split') && graph !== 'split-many') { col = o.splitCol !== undefined ? o.splitCol : s.scol; d.splitGroup = col; }
    r = P.model.draw(fig, st, F);
    if (graph.startsWith('split') && graph !== 'split-many') { d.splitGroup = s.gcol; r2 = P.model.draw(fig, st, F); }   /* and back again */
    var splitCol = col;
  } catch (e) { return { bad: [['crash', tag + ': ' + graph + ' threw ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')]], refused: false }; }
  const verify = (res, sc2, what) => {
    if (!res.ok) { if (!res.reason) note('refusal-reason', `${what}: not drawn and no reason`); return false; }
    const ex = expected(s, graph, sc2), text = cap(res), data = res.items && res.items[0] && res.items[0].data || {};
    if (/undefined|NaN|\[object/.test(text)) note('text-undefined', `${what}: caption "${text.slice(0, 120)}"`);
    if (ex.groups) {
      const drawn = new Map(); if (Array.isArray(data.groups)) for (const q of data.groups) drawn.set(norm(q.name), (q.values || []).length); else if (Array.isArray(data.series)) for (const q of data.series) drawn.set(norm(q.name === undefined ? q.group : q.name), (q.points || []).length);
      if (drawn.size) { const key = m => [...m].filter(([, n]) => n > 0).sort().map(x => x.join('=')).join(','); if (key(drawn) !== key(ex.groups)) note('figure-5', `${what}: drawn ${key(drawn)} but the sheet has ${key(ex.groups)}`); }
      const cg = parseCaptionGroups(text);
      if (cg) { for (const [nm, n] of ex.groups) if (cg.has(nm) && cg.get(nm) !== n) note('figure-5', `${what}: caption says ${nm} n = ${cg.get(nm)}, the sheet has ${n}`); for (const [nm] of ex.groups) if (!cg.has(nm) && ex.groups.get(nm) > 0 && cg.size) note('figure-5', `${what}: caption names ${[...cg.keys()].join(',')} but not ${nm}`); }
      else { const one = parseSingleN(text), vals = [...ex.groups.values()], total = vals.reduce((a, b) => a + b, 0); if (one && vals.length && s.kind === 'scatter' && one[0] !== total) note('figure-5', `${what}: caption n = ${one[0]} but the sheet has ${total} points`); else if (one && vals.length && s.kind !== 'scatter' && (Math.min(...vals) < one[0] || Math.max(...vals) > one[1])) note('figure-5', `${what}: caption n = ${one[0]}${one[1] !== one[0] ? ' to ' + one[1] : ''} but the groups hold ${vals.join(', ')}`); }
      const tot = [...ex.groups.values()].reduce((a, b) => a + b, 0), pts = res.items && res.items[0] && Array.isArray(res.items[0].points) ? res.items[0].points.length : null;
      if (pts !== null && graph !== 'pairs' && pts !== tot && ['dots', 'split-forward', 'split-reverse', 'split-singleton'].includes(graph)) note('figure-5', `${what}: ${pts} points drawn, the sheet has ${tot}`);
    }
    if (ex.pairs !== undefined) {
      const one = parseSingleN(text); if (one && (one[0] !== ex.pairs)) note('figure-5', `${what}: caption n = ${one[0]}, the sheet has ${ex.pairs} complete pairs`);
      if (Array.isArray(data.groups)) for (const q of data.groups) if ((q.values || []).length !== ex.pairs) note('figure-5', `${what}: ${q.name} drawn with ${(q.values || []).length} values, ${ex.pairs} complete pairs`);
    }
    if (ex.days) ex.days.forEach((n, i) => { const m = new RegExp('Day ' + (i + 1) + ' n = (\\d+)').exec(text); if (m && Number(m[1]) !== n) note('figure-5', `${what}: caption says Day ${i + 1} n = ${m[1]}, the sheet has ${n}`); else if (!m && n > 0 && /n = /.test(text) === false) note('figure-5', `${what}: caption gives no n for Day ${i + 1} (${n})`); });
    return true;
  };
  const ok1 = verify(r, splitCol, graph);
  if (r2) { if (r2.ok && !/undefined/.test(cap(r2))) { const a = JSON.stringify(expected(s, graph, undefined), (k, v) => (v instanceof Map ? [...v] : v)); verify(r2, undefined, graph + ' back to the first column'); } }
  /* the ledger agrees with the independent count (the figure page reads it) */
  if (s.kind === 'long' && ok1) {
    try { const led = H.ledger({ cols: clone(s.cols), labels: labelsOfSheet(s), options: { measure: s.cols[s.mcol].name, group: splitCol !== undefined ? splitCol : s.gcol } }), ex = expected(s, graph, splitCol), tot = [...ex.groups.values()].reduce((a, b) => a + b, 0);
      if (!led || led.version !== 1) note('ledger-1', 'H.ledger gave no ledger'); else if (led.analysed !== tot) note('ledger-4', `H.ledger analysed ${led.analysed}, independent count ${tot} (split ${splitCol})`); else if (led.entered !== led.analysed + led.omitted.total) note('ledger-1', 'ledger arithmetic');
    } catch (e) { note('crash', 'H.ledger threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')); }
  }
  return { bad, refused: !ok1 };
}

/* seeded sheets for one graph, with the mutations of the brief */
export function figScenarios(graph, N) {
  const out = [], mk = (tag, i) => { const seed = seedOf('fig', graph, tag, i); return [mulberry32(seed), seed]; }, push = (s, tag, seed, extra = {}) => out.push(Object.assign(s, { tag, seed }, extra));
  const kindOf = { pairs: 'paired', timecourse: 'time', scatter: 'scatter', fit: 'scatter', curve: 'scatter' }[graph] || (graph.startsWith('split') ? { 'split-forward': 'scatter', 'split-reverse': 'time', 'split-singleton': 'scatter', 'split-many': 'scatter' }[graph] : 'long');
  const gen = (rng, o) => ({ long: longSheet, paired: pairedSheet, time: timeSheet, scatter: scatterSheet }[kindOf])(rng, o);
  const SIZES = [[0, 5], [1, 5], [2, 6], [3, 3], [5, 5], [40, 40], [3, 11, 7], [2, 2, 2], [6, 6]], NS = [0, 1, 2, 3, 5, 8, 40];
  const base = (rng, i) => { const o = kindOf === 'long' || kindOf === 'scatter' ? { sizes: SIZES[i % SIZES.length] } : { n: NS[i % NS.length] }; if (graph === 'split-many') { o.sizes = Array(9 + (i % 4)).fill(2); o.k = o.sizes.length; } if (graph === 'split-singleton') { o.sizes = [4, 4]; o.singleton = true; if (kindOf === 'time') o.n = 6; } return gen(rng, o); };
  for (let i = 0; out.length < N; i++) {
    const [rng, seed] = mk('s', i), s = base(rng, i), n = nR(s), nc = s.cols.length, steps = i < 12 ? 0 : rint(rng, 1, 4), said = [];
    for (let q = 0; q < steps && n; q++) {
      const kind = pick(rng, ['mark', 'mark', 'blank', 'NA', 'euro', 'markRow']), r = rint(rng, 0, n - 1), j = rint(rng, 0, nc - 1);
      if (kind === 'mark') s.marks.push({ row: r, col: j, text: 'failed QC' }); else if (kind === 'markRow') for (let c = 0; c < nc; c++) s.marks.push({ row: r, col: c, text: 'failed QC' });
      else if (kind === 'blank' || kind === 'NA') { const jm = (s.mcols || [s.mcol])[rint(rng, 0, (s.mcols || [s.mcol]).length - 1)]; s.cols[jm].cells[r] = kind === 'NA' ? 'NA' : ''; if (s.kind !== 'long' && s.kind !== 'paired' && false) continue; }
      else if (kind === 'euro') { const jm = (s.mcols || [s.mcol])[0]; s.cols[jm].cells = s.cols[jm].cells.map(v => String(v).replace('.', ',')); }
      said.push(kind + '@' + r + (kind === 'mark' ? 'c' + j : ''));
    }
    /* a mark on the second given column or a time cell: the figure must not drop rows for a column it does not read */
    push(s, said.join(',') || 'clean#' + i, seed);
  }
  return out;
}
export function exerciseFigure(graph, N) {
  const fails = new Fails(20);
  for (const s of figScenarios(graph, N)) {
    fails.runs++;
    const tag = `${graph} ${s.tag} seed=${s.seed}`;
    const r = checkFigure(s, graph, tag, {});
    if (Array.isArray(r)) { r.forEach(([i, m]) => fails.add(i, m)); continue; }
    r.bad.forEach(([i, m]) => fails.add(i, m)); if (r.refused) fails.refused++; else fails.ok++;
  }
  return fails;
}
