// What the engine adapter and the Result page give for the four independent-groups tests, as plain JSON, for
// tests/result-registry.test.mjs (job result-registry, 29 Nov 2026). snapshot(web) loads the page's scripts from the
// folder `web` in a fresh context (with the family files of web/families/ when there are any), runs each case through
// the hand-over and the adapter, and draws the Result page and All the details as a tree of { tag, attrs, kids }.
// Run as a script it writes the snapshot of tally/source/web to the file named: the fixture
// tests/fixtures/result-registry-main.json (and -main-report.json, the report) were written so from main's code (job registry-2: main at PR 1171, before its changes).
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
export const WEB = path.join(here, '..', 'source', 'web');
const plain = v => JSON.parse(JSON.stringify(v));

/* the silkworm diets example (18 larvae, three diets) and its two-diet part */
const CSV = fs.readFileSync(path.join(WEB, 'examples', 'silkworm-diets.csv'), 'utf8').trim().split(/\r?\n/);
const COLS = (keep) => {
  const head = CSV[0].split(','), rows = CSV.slice(1).filter(keep).map(l => l.split(','));
  return head.map((name, j) => ({ name, cells: rows.map(r => r[j]) }));
};
const ROLES = ['id', 'given', 'measure', 'measure'];
/* nested data (as tests/handover.test.mjs): 2 diets x 4 cages x 5 larvae, invented */
const NESTED = (() => {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5)); } });
  return Object.entries(o).map(([name, cells]) => ({ name, cells }));
})();
export const CASES = [
  { id: 'welch', keep: l => !/,Pellet,/.test(l) },
  { id: 'mannwhitney', keep: l => !/,Pellet,/.test(l) },
  { id: 'welchanova', keep: () => true },
  { id: 'welchanova', keep: () => true, control: 'Leaf' },
  { id: 'kruskal', keep: () => true },
  { id: 'kruskal', keep: () => true, control: 'Leaf' },
  /* the cage is the unit (the diet reached the whole cage): 8 cage means from 40 rows */
  { id: 'welch', nested: 'holder' },
  /* the same with an engine without its unit means: the extra checks, power and means are not run on rows */
  { id: 'mannwhitney', nested: 'holder', noUnitRows: true },
  /* larvae sharing cages, each given its own diet: each larva counts */
  { id: 'welch', nested: 'each' },
];

export function context(web = WEB) {
  const el = (tag, attrs, ...kids) => {
    const a = {};
    for (const [k, v] of Object.entries(attrs || {})) a[k] = typeof v === 'function' ? 'fn' : v;
    const node = { tag, attrs: a, kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false) };
    Object.defineProperty(node, 'addEventListener', { value: () => {} });
    Object.defineProperty(node, 'handlers', { value: Object.fromEntries(Object.entries(attrs || {}).filter(([, v]) => typeof v === 'function')) });   /* for a test that clicks */
    return node;
  };
  const ctx = vm.createContext({ console, UI: { el }, TallyIcons: { svg: n => 'icon:' + n }, TallyApp: { table: () => null },
    TallyPlan: { subj: () => ({ one: 'larva', many: 'larvae' }), diffUnit: u => 'diff ' + u, unitIsHolder: () => false, unitShort: u => u },
    TallyFigures: { make: (o, d) => ({ ok: true, svg: '<svg>' + JSON.stringify([o, d]) + '</svg>' }) } });
  ctx.globalThis = ctx;
  const fam = path.join(web, 'families');
  const families = fs.existsSync(fam) ? ['registry.js', ...fs.readdirSync(fam).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => path.join('families', f)) : [];
  for (const f of ['i18n.js', 'report-writer.js', ...families, 'engine-adapter.js', 'result.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  return ctx;
}

export async function snapshot(web = WEB) {
  const A = await load(), H = require(path.join(WEB, 'handover.js')), ctx = context(web), out = [];
  for (const c of CASES) {
    const cols = c.nested ? NESTED : COLS(c.keep), order = [...new Set(cols[1].cells)], y = c.nested ? 3 : 2;
    const labels = c.nested ? { cols: ['id', 'given', 'holder', 'measure'].map(role => ({ role })), sheet: { layout: 'long', together: true, reached: c.nested } }
      : { cols: ROLES.map(role => ({ role })), sheet: { differs: 'what' } };
    const b = H.build({ cols, labels, chosen: { id: c.id, factors: 'one' }, options: { order, measure: cols[y].name, control: c.control } });
    if (b.ok !== true) throw new Error('hand-over refused ' + c.id + ': ' + JSON.stringify(b).slice(0, 300));
    const E = c.noUnitRows ? Object.create(A, { unitRows: { value: undefined } }) : A;
    const r = await ctx.TallyEngineAdapter.run(E, b);
    /* what the figure and the counts show, as result.js run gives it: one value per unit, the engine's own unit means */
    let groups = r.input.groups.map(g => ({ name: g.name, values: g.values }));
    if (b.unit.n < b.unit.rows) groups = r.input.groups.map(g => ({ name: g.name, values: A.unitRows(g.holders, 'average', [{ values: g.values, how: 'mean' }]).cols[0] }));
    const k = order.length, planned = { id: c.id, test: c.id, alpha: 0.05, pairs: k === 2 ? 1 : c.control ? k - 1 : 3, control: c.control || '' };
    const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
      data: { measure: c.nested ? 'Mass' : 'Silk productivity', unit: c.nested ? 'mg' : '%', unitShort: c.nested ? 'mg' : '%', measureCol: cols[y].name, groupCol: cols[1].name, order, decimals: 2,
        entered: cols[0].cells.length, out: [], died: [], groups, others: [], holder: b.unit.level === 'holder' ? 'Cage' : '' },
      planned, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
    const p = { id: 'p-' + out.length, title: 'Diets', plan: { answers: {}, sealed: null }, result, runs: [] };
    const host = { replaceChildren(...n) { this.kids = n; } };
    ctx.TallyResult.render(host, { project: p, save() {} });
    const shown = plain(host.kids);
    out.push({ test: c.id, control: c.control || '', nested: c.nested || '', noUnitRows: !!c.noUnitRows, adapter: plain(r), page: shown });
  }
  /* the columns way in (analyse), the Welch family by the number of groups and a planned rank test */
  const silk = COLS(() => true), args = { groups: silk[1].cells, values: silk[2].cells };
  out.push({ analyse: 'default', adapter: plain(await ctx.TallyEngineAdapter.analyse(A, args)) });
  out.push({ analyse: 'kruskal-control', adapter: plain(await ctx.TallyEngineAdapter.analyse(A, Object.assign({ test: 'kruskal', control: 'Leaf' }, args))) });
  out.push({ analyse: 'refused', adapter: plain(await ctx.TallyEngineAdapter.analyse(A, Object.assign({ test: 'nosuchtest' }, args))) });
  return out;
}

/* ---------------- the report (job registry-2): screen, print (A4) and Word text, for each test ---------------- */
const TIED = JSON.parse(fs.readFileSync(path.join(here, 'refs-report-test.json'), 'utf8')).tied;
function tiedCsv(names) {
  const lines = ['Worm,Diet,Cocoon weight (g),Silk shell weight (g)']; let n = 0;
  for (const g of names) TIED.groups[g].forEach((v, i) => { n++; lines.push(`T${String(n).padStart(2, '0')},${g},${v.toFixed(2)},${(0.2 + 0.003 * ((n * 7) % 11) + 0.001 * i).toFixed(3)}`); });
  return lines.join('\n');
}
const SILK = fs.readFileSync(path.join(WEB, 'examples', 'silkworm-diets.csv'), 'utf8');
const twoDiets = SILK.trim().split(/\r?\n/).filter(l => !/,Pellet,/.test(l)).join('\n');
/* id null: no result shown and no questions plan, so the report takes the test for an old plan */
export const REPORT_CASES = [
  { id: 'welch', csv: twoDiets }, { id: 'mannwhitney', csv: twoDiets }, { id: 'welchanova', csv: SILK }, { id: 'welchanova', csv: SILK, control: 'Leaf' },
  { id: 'kruskal', csv: SILK }, { id: 'kruskal', csv: SILK, control: 'Leaf' },
  { id: 'mannwhitney', csv: tiedCsv(['Leaf', 'Blend']) }, { id: 'kruskal', csv: tiedCsv(['Leaf', 'Blend', 'Pellet']) }, { id: 'kruskal', csv: tiedCsv(['Leaf', 'Blend', 'Pellet']), control: 'Leaf' },
  { id: null, csv: twoDiets }, { id: null, csv: SILK }, { id: 'nosuchtest', csv: SILK },
];
export function reportContext(web) {
  const store = new Map();
  const el = (tag, attrs, ...kids) => {
    const a = {};
    for (const [k, v] of Object.entries(attrs || {})) a[k] = typeof v === 'function' ? 'fn' : v;
    const node = { tag, attrs: a, kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false) };
    for (const [k, v] of Object.entries({ addEventListener() {}, replaceChildren(...n) { this.kids = n.flat(Infinity); } })) Object.defineProperty(node, k, { value: v });
    return node;
  };
  const panel = (layout, placed) => ({ ok: true, items: placed.map(() => ({ ok: true, x: 0, y: 0, w: 60, h: 50 })), svg: '<svg>' + JSON.stringify(placed.map(x => [x.description, x.data])) + '</svg>' });
  panel.quick = (big, items) => ({ ok: true, cells: items.map((_, i) => ({ col: i * 6, row: 0, cols: 6, rows: 29 })), shifts: items.map(() => 0) });
  panel.grid = () => ({ cols: 18, rows: 29 });
  const ctx = vm.createContext({ console, UI: { el }, TallyIcons: { svg: n => 'icon:' + n }, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } },
    TallyFigures: { make: (o, d) => ({ ok: true, svg: '<svg>' + JSON.stringify([o, d]) + '</svg>' }), panel } });
  ctx.globalThis = ctx;
  const fam = path.join(web, 'families');
  const families = fs.existsSync(fam) ? ['registry.js', ...fs.readdirSync(fam).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => path.join('families', f)) : [];
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', ...families, 'handover.js', 'engine-adapter.js', ...(fs.existsSync(path.join(web, 'species.js')) ? ['species.js'] : []), 'report-writer.js', 'report-page.js']) {   // species.js: as the page loads it (polish, 5 Dec 2026)
    let code = fs.readFileSync(path.join(web, f), 'utf8');
    /* the page's own views, reached here only (the test's copy of the code; the file is unchanged) */
    if (f === 'report-page.js') { const at = 'root.TallyReport = { render,'; if (code.split(at).length !== 2) throw new Error('report-page.js: its exports moved'); code = code.replace(at, 'root.TallyReport = { reportView, siView, a4Blocks, render,'); }
    vm.runInContext(code, ctx, { filename: f });
  }
  ctx.TallyReport.raster = async () => 'png';
  return ctx;
}
export async function reportSnapshot(web = WEB) {
  const A = await load(), ctx = reportContext(web), R = ctx.TallyReport, W = ctx.TallyReportWriter, X = ctx.TallySheet, out = [];
  for (const c of REPORT_CASES) {
    const t = X.exampleMeta(ctx.TallyData.tableFromText(c.csv, 'Silkworm diets'), 'silkdiets'), k = new Set(c.csv.trim().split(/\r?\n/).slice(1).map(l => l.split(',')[1])).size;
    const AT = '2026-11-29T10:00:00.000Z', planned = c.id && { id: c.id, test: c.id, alpha: 0.05, pairs: k === 2 ? 1 : c.control ? k - 1 : 3, control: c.control || '' };
    const p = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null } };
    if (c.id) { p.result = { ok: true, at: AT, planned, primary: { test: c.id, result: { ok: true } } };
      p.runs = [{ at: AT, test: c.id, name: c.id, alpha: 0.05, control: c.control || '', pairs: planned.pairs, p: null, shown: '', dataSha: null, planSha: null, reason: '' }]; }
    const inp = await R.compute(t, p, A, ctx.TallyEngineAdapter, X);
    const row = { test: c.id, control: c.control || '', groups: k };
    if (inp.reason) { out.push(Object.assign(row, { reason: inp.reason })); continue; }
    const d = { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) };
    const word = async tab => (await R.wordBlocks(d, tab, p)).map(b => (b.png ? Object.assign({}, b, { png: 'png' }) : b));
    out.push(Object.assign(row, { report: plain(d.report), si: plain(d.si), screen: plain([R.reportView(d), R.siView(d)]), print: plain([R.a4Blocks(d, 'report', p), R.a4Blocks(d, 'si', p)]),
      word: plain([await word('report'), await word('si')]), copy: [R.copyText(d, 'report'), R.copyText(d, 'si')] }));
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const to = process.argv[2];
  if (!to) throw new Error('name the file to write');
  const web = process.argv[3] || WEB;
  fs.writeFileSync(to, JSON.stringify(await snapshot(web), null, 1) + '\n');
  fs.writeFileSync(to.replace(/\.json$/, '-report.json'), JSON.stringify(await reportSnapshot(web), null, 1) + '\n');
}
