// Job trial-gaps (5 Dec 2026, brief tally/docs/jobs/trial-gaps-2026-12-05/BRIEF.md): the gaps a user would hit in the trial.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src, FILES } from './figures/load.mjs';

const web = path.join(tally, 'source', 'web');
const figures = (words) => {
  const ctx = {};
  vm.createContext(ctx);
  if (words) ctx.TALLY_T = { tr: (t) => words[t] || t, trn: (n, a, b) => (n === 1 ? a : b) };
  vm.runInContext(fs.readFileSync(path.join(web, 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
  for (const f of [...FILES, 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
  ctx.TallyFigures.make.preset = JSON.parse(fs.readFileSync(path.join(src, 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  return ctx.TallyFigures;
};

test('h: "ns" above a bracket goes through the page tr(); without one the figure code keeps "ns"', () => {
  assert.equal(figures(null).make.starOf(0.5), 'ns');
  const F = figures({ ns: 'n.s.' });
  assert.equal(F.make.starOf(0.5), 'n.s.');
  assert.equal(F.make.starOf(0.001), '**');
  const r = F.make({ graph: 'dots', key: { show: false }, comparisons: 'pairs', pMarks: 'stars' }, { yTitle: 'y', groups: [{ name: 'A', values: [1, 2, 3, 4, 5] }, { name: 'B', values: [1.1, 2.1, 2.9, 4.2, 5] }] });
  assert.ok(r.ok, r.reason);
  assert.match(r.svg, /data-mark="stars"[^>]*>n\.s\.</);
});

test('a: no engine code or test id reaches a sentence on the plan or the report', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  for (const f of ['stats.js', 'i18n.js']) req(path.join(web, f));
  const A = req(path.join(web, 'engine-adapter.js')), tr = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
  for (const code of ['units_with_more_than_one_row_not_run_yet', 'some_new_engine_code']) {
    const s = A.reasonSentence(code, tr);
    assert.doesNotMatch(s, /_/, code);
    assert.match(s, /^[A-Z].*\.$/, code);
  }
  const seal = fs.readFileSync(path.join(web, 'plan-seal.js'), 'utf8');
  assert.doesNotMatch(seal, /could not work this out: \{r\}/, 'the sample-size box never prints the engine code');
  assert.match(seal, /reasonSentence\(w\.reason, tr\)/);
  const page = fs.readFileSync(path.join(web, 'report-page.js'), 'utf8'), writer = fs.readFileSync(path.join(web, 'report-writer.js'), 'utf8');
  assert.doesNotMatch(page, /\{ test: String\((t1|tid)\)/, 'the report names the test, not its id');
  assert.match(writer, /test: testName\(c\.test\) \? tr\(testName\(c\.test\)\)/);
});

test('b: a layout figure has the x title of the column it groups by; a month in a name stays capitalised', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const F = figures(null);
  const FL = req(path.join(web, 'figure-layouts.js'));
  const r = FL.draw({ id: 'second', by: 'Sex', groups: [{ name: 'F', values: [1, 2, 3] }, { name: 'M', values: [2, 3, 4] }] }, F, 'Weight (g)');
  assert.ok(r.ok, r.reason);
  assert.match(r.svg, /data-el="x-title"[^]*?>Sex</, 'the x title is drawn');
  const Reg = req(path.join(web, 'families', 'registry.js'));
  assert.equal(Reg.lowName('Height on 3 march 2026'), 'height on 3 March 2026');
  assert.equal(Reg.lowName('Weight 3 Mar'), 'weight 3 Mar');
  assert.equal(Reg.lowName('Body Weight'), 'body weight');
  assert.equal(Reg.lowName('TG level'), 'TG level');
  for (const f of ['independent.js', 'repeated.js', 'factors.js']) assert.doesNotMatch(fs.readFileSync(path.join(web, 'families', f), 'utf8'), /D\.measure\.toLowerCase\(\)|bare\(D\.groupCol\)\.toLowerCase\(\)|k\.F\.toLowerCase\(\)/, f);
});

test('c: 4e-3 is read as 0.004, and a small mean is never written 0.00 on the report or the Result page', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  for (const f of ['stats.js', 'i18n.js', 'data.js']) req(path.join(web, f));
  const D = globalThis.TallyData;
  assert.equal(D.parseNumber('4e-3'), 0.004);
  assert.equal(D.parseNumber('5E-3'), 0.005);
  const W = req(path.join(web, 'report-writer.js'));
  assert.equal(W.fixed(0.0045, 2), '0.0045');
  assert.equal(W.fixed(0.0045, 0), '0.0045');
  assert.equal(W.fixed(-0.00033, 2), '−0.00033');
  assert.equal(W.fixed(12.345, 2), '12.35', 'ordinary values keep their decimals');
  assert.equal(W.fixed(0, 2), '0.00', 'zero stays zero');
  const page = fs.readFileSync(path.join(web, 'result.js'), 'utf8');
  assert.match(page, /const f = \(v, d = 2\) => \(typeof v === 'number' && Number\.isFinite\(v\) \? v\.toFixed\(placesFor\(v, d\)\)/);
});

test('g: the Open box offers Excel workbooks only (Daniel, 29 Nov 2026: "paste and .xlsx only")', () => {
  const html = fs.readFileSync(path.join(web, 'app.html'), 'utf8'), accept = /id="fileIn" accept="([^"]*)"/.exec(html)[1].split(',');
  assert.ok(accept.includes('.xlsx'));
  assert.ok(!accept.includes('.csv') && !accept.includes('.tsv'), accept.join(','));
  const rs = fs.readFileSync(path.join(tally, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  assert.match(rs, /const OPEN_EXT: &\[&str\] = &\["xlsx"\];/);
  assert.match(rs, /\.add_filter\("Excel workbook", OPEN_EXT\)/);
});

test('c: a column typed as 4e-3 or 4.1e-3 has the decimals the power of ten gives, for every page that reads them', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const Reg = req(path.join(web, 'families', 'registry.js'));
  const X = { decimals: (t, j) => Math.max(0, ...t.cols[j].cells.map(v => { const m = /^\s*[-+]?\d*\.(\d+)\s*$/.exec(String(v)); return m ? m[1].length : 0; })) };
  const t = c => ({ cols: [{ cells: c }] });
  assert.equal(Reg.places(X, t(['4e-3', '5e-3']), 0), 3);
  assert.equal(Reg.places(X, t(['4.1e-3', '0.0052']), 0), 4);
  assert.equal(Reg.places(X, t(['1.5E+2', '12.25']), 0), 2, 'a positive power gives none; the plain decimals stand');
  assert.equal(Reg.places(X, t(['21.2', '', 'NA']), 0), 1);
  for (const f of ['adjusted', 'blandaltman', 'correlation', 'coxfactors', 'fourpl', 'mixed', 'onesample', 'survival'])
    assert.doesNotMatch(fs.readFileSync(path.join(web, 'families', f + '.js'), 'utf8'), /X\.decimals\(t, /, f);
});

test('c: the Result page shows small values to 2 significant figures (0.0042, not 0.004); ordinary values keep 3 decimals at most', async () => {
  const { createRequire } = await import('node:module');
  const Reg = createRequire(import.meta.url)(path.join(web, 'families', 'registry.js'));
  const D = vs => ({ groups: [{ values: vs }] });
  assert.equal(Reg.decimalsCap(D([0.0041, 0.0046, 0.0055, 0.0061])), 4);
  assert.equal(Reg.decimalsCap(D([21.2, 22.4, 27.5])), 3);
  assert.equal(Reg.decimalsCap(D([0.247, 0.28, 0.31])), 3);
  assert.equal(Reg.decimalsCap({}), 3);
});

test('flies: the species and the unit word are said once, for every pack word ("fruit flies", never "fruit flies flies")', async () => {
  const { createRequire } = await import('node:module');
  const Reg = createRequire(import.meta.url)(path.join(web, 'families', 'registry.js'));
  assert.equal(typeof Reg.who, 'function');
  const cases = [['fruit flies', 'fly', 'flies', 'fruit flies'], ['fruit fly', 'fly', 'flies', 'fruit flies'], ['mice', 'mouse', 'mice', 'mice'],
    ['silkworm', 'larva', 'larvae', 'silkworm larvae'], ['cell cultures', 'culture', 'cultures', 'cell cultures'], ['arabidopsis', 'plant', 'plants', 'arabidopsis plants'],
    ['plants', 'plant', 'plants', 'plants'], ['', 'fly', 'flies', 'flies'], ['Zebrafish', 'zebrafish', 'zebrafish', 'zebrafish']];
  for (const [sp, one, many, want] of cases) assert.equal(Reg.who(sp, one, many), want, sp);
  assert.equal(Reg.who('fruit flies', 'fly', 'flies', 'fly'), 'fruit fly', 'one of them: the word given');
  const opening = JSON.parse(fs.readFileSync(path.join(web, 'opening.json'), 'utf8'));
  const packs = (Array.isArray(opening) ? opening : opening.packs || Object.values(opening).find(Array.isArray) || []).filter(p => p && p.name);
  for (const p of packs) { const w = Reg.who(p.name.toLowerCase(), 'fly', 'flies'); assert.doesNotMatch(w, /\b(\w+) \1\b/i, p.name); }
  for (const f of ['report-writer.js', 'families/share.js']) assert.doesNotMatch(fs.readFileSync(path.join(web, f), 'utf8'), /sp !== String\(c\.many\)|every\(w => String\(w\)\.trim\(\)\.toLowerCase\(\) !== String\(plan\.species\)/, f);
});

test('ordinal: the report figure says the sheet\'s own subject word ("Share of crickets (%)"), never "units" (stored sheets equal a fresh run: tools/one-pagers/make.test.mjs)', () => {
  for (const id of ['ordinal2', 'ordinal3', 'logit2', 'logit3', 'nbtwoway', 'nbthreeway']) {
    const svg = fs.readFileSync(path.join(web, 'one-pagers', id + '.svg'), 'utf8');
    assert.doesNotMatch(svg, /\bunits\b/, id);
  }
  for (const f of ['factormodels.js', 'coxfactors.js']) assert.match(fs.readFileSync(path.join(web, 'families', f), 'utf8'), /c\.plan && c\.plan\.unit/, f);
});
