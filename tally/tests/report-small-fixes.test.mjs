// Small fixes of 2 Dec 2026 (job small-fixes): the report writes Mann-Whitney U once, P as the Result page shows it, and the planned number of units.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-docx.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
globalThis.TallyFigures.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const X = globalThis.TallySheet;
const A = await load();
globalThis.TallyEngineA = A;   /* the engine the page has loaded: the hand-over's unit means (handover.js unitMeans) */
const AT = '2026-11-29T10:00:00.000Z';
const SHARED = /several share a container/;

/* case c002 of the walk: 12 subjects, each weighed before and after */
/* a sheet labelled through the right panel (panel.js), as the screens label it */
function panelSheet(o, label) {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P, TallySheet: XS } = ctx, names = Object.keys(o), n = o[names[0]].length;
  const t = { name: 't', rows: n, cols: names.map((_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(k => o[k][r]).join('\t'))].join('\n'));
  P.columns.labelsOf(t).sheet.together = false;   /* C11: not kept together */
  label(P.columns, t);
  t.meta = JSON.parse(JSON.stringify(XS.metaOf(t)));
  return t;
}

const proj = id => ({ id: 'p', name: 'Two', title: 'Two', example: null, plan: { answers: {}, sealed: null }, result: { ok: true, at: AT, planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });
const rep = async (t, id) => { const c = await Report.compute(t, proj(id), A, Adapter, X); assert.equal(c.reason, undefined, String(c.reason)); const r = c.results[Object.keys(c.results)[0]]; return { c, r, text: W.text(W.report(c.plan, c.results, c.data)), t: r.primary.result.test }; };
const two = (a, b) => panelSheet({ Group: [...a.map(() => 'A'), ...b.map(() => 'B')], 'Y (g)': [...a, ...b] }, (C, t) => { C.setRole(t, 1, 'measure', true); C.setRole(t, 0, 'given'); C.engineInto(t, { answers: {} }); });
const A1 = ['1.1', '2.3', '1.9', '3.4', '2.8', '2.2'], B1 = ['2.1', '3.3', '1.9', '3.4', '2.9', '4.2'];
const A2 = ['1.1', '1.3', '1.2', '1.4', '1.15', '1.25', '1.35', '1.05', '1.22', '1.18'], B2 = ['9.1', '9.3', '9.2', '9.4', '9.15', '9.25', '9.35', '9.05', '9.22', '9.18'];

test('fix 1: Mann-Whitney U is written once, as the Result page shows it (one decimal)', async () => {
  const { text, t } = await rep(two(A1, B1), 'mannwhitney');
  assert.equal(t.value, 25);
  assert.equal((text.match(/Mann-Whitney U was /g) || []).length, 1, text);
  assert.match(text, /Mann-Whitney U was 25\.0\./);
});

test('fix 2: the report writes P as the Result page shows it, two groups (a small P is no longer "< 0.0001")', async () => {
  for (const [a, b] of [[A1, B1], [A2, B2]]) {
    const { text, t } = await rep(two(a, b), 'mannwhitney');
    assert.ok(t.shown, 'the engine gives a shown P');
    const shown = globalThis.TallyResultFamilies.P.text(t.p, t.shown, t.belowFloor);
    const noSci = q => q.replace(/ [(\[][^()\[\]]*×[^()\[\]]*[)\]]$/, '');   /* the Methods and Results lines drop the powers-of-ten bracket */
    assert.ok(text.includes(shown) || text.includes(noSci(shown)), 'SHOWN ' + shown + ' RAW ' + t.shown + ' ' + t.p);
    if (t.p < 0.0001) assert.doesNotMatch(text, /< 0\.0001/);
  }
});

test('fix 2: the report writes P as the Result page shows it, paired', async () => {
  const BEFORE = ['8.62', '8.61', '9.59', '11.34', '11.55', '10.92', '9.83', '12.18', '10.09', '8.93', '9.15', '10.62'];
  const AFTER = BEFORE.map(b => (+b + 1.5 + (+b % 0.3)).toFixed(2));
  for (const after of [AFTER, ['9.27', '9.04', '11.14', '11.47', '14.05', '10.61', '10.47', '10.91', '11.2', '9.05', '9.02', '11.21']]) {
    const t = panelSheet({ Subject: BEFORE.flatMap((_, i) => [`S${i + 1}`, `S${i + 1}`]), Condition: BEFORE.flatMap(() => ['Before', 'After']), 'Weight (g)': BEFORE.flatMap((b, i) => [b, after[i]]) },
      (C, t) => { C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.engineInto(t, { answers: {} }); });
    const { text, t: tt } = await rep(t, 'pairedt');
    assert.ok(tt.shown, 'shown');
    const shown = globalThis.TallyResultFamilies.P.text(tt.p, tt.shown, tt.belowFloor);
    const noSci = q => q.replace(/ [(\[][^()\[\]]*×[^()\[\]]*[)\]]$/, '');
    assert.ok(text.includes(shown) || text.includes(shown.replace(/\(([^()]*)\)$/, '[$1]')) || text.includes(noSci(shown)), `${shown} in ${text}`);   /* a bracket inside the sentence's brackets is square */
  }
});

const sealedProj = n => Object.assign(proj('mannwhitney'), { plan: { answers: {}, sealed: { at: '2026-11-29T09:00:00.000Z', sha256: 'ab12', record: { answers: { n }, dataEntered: 0 } } } });
test('fix 3: the Methods text carries the planned number of units, in the Result page words', async () => {
  const run = async n => { const c = await Report.compute(two(A1, B1), sealedProj(n), A, Adapter, X); assert.equal(c.reason, undefined, String(c.reason)); return W.text(W.report(c.plan, c.results, c.data)); };
  assert.match(await run('6'), /As planned: 6 units per group\./);
  assert.match(await run('8'), /Planned 8 units per group; counted in the analysis: A 6, B 6\./);
  assert.doesNotMatch((await rep(two(A1, B1), 'mannwhitney')).text, /planned: \d|Planned \d/, 'no sealed plan, no line');
});
