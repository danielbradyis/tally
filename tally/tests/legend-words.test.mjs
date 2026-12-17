// Job legend-words (3 Dec 2026). Daniel's words (Q239): "Each dot is one is one subject. Bracket indicate mean and 95% CI."
// (tally/docs/design/raw/2026-12-03-daniel-legend-each-dot-is-one-subject-all-jobs-running-session_01UZiJV96R5wmZ7tm95wn3NL.txt),
// read as "Each dot is one [the study's own unit word]. Bracket: mean and 95% CI." and confirmed ("yes go with whats right",
// raw/2026-12-03-daniel-yes-go-with-whats-right-legend-unit-word-session_01UZiJV96R5wmZ7tm95wn3NL.txt). The legend under the
// dots graph says it on the Result page and on Edit figure, with the study's own word: mice, plants, and "cage" when the cage
// is the unit.
// Run from tally/: node --test tests/legend-words.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load as loadEngine } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
import { load as loadFigure, here as FIG } from '../source/web/figure-page/test/load.mjs';
import { unitRows } from '../engine/results/units.mjs';

const require = createRequire(import.meta.url);
const H = require(path.join(WEB, 'handover.js'));
const plain = v => JSON.parse(JSON.stringify(v));
const BRACKET = 'Bracket: mean and 95% CI.';

/* two groups of 6, one row each; and 2 diets x 4 cages x 5 larvae, the diet given to the whole cage */
const ONE = (id, given) => ({ [id]: Array.from({ length: 12 }, (_, i) => id[0] + (i + 1)), Group: Array.from({ length: 12 }, (_, i) => (i < 6 ? 'Control' : given)),
  'Height (cm)': ['10.2', '10.9', '11.1', '10.4', '9.9', '11.0', '12.6', '13.4', '12.2', '13.8', '13.1', '12.9'] });
const CAGES = (() => {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) {
    o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(`${diet[0]}${c + 1}`); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c + ((i * 7 + c * 3 + d) % 5) * 0.5)); } });
  return o;
})();
const cols = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));

/* ---- the Result page (result.js and families/independent.js), as tests/result-registry-render.mjs draws it ---- */
async function resultLegend(sheet, subj, nested) {
  const A = await loadEngine(), ctx = context();
  ctx.TallyPlan.subj = () => subj;
  ctx.TallyPlan.unitIsHolder = () => nested === 'holder';
  const c = cols(sheet), order = [...new Set(c[1].cells)], y = c.length - 1;
  const labels = nested ? { cols: ['id', 'given', 'holder', 'measure'].map(role => ({ role })), sheet: { layout: 'long', together: true, reached: nested } }
    : { cols: ['id', 'given', 'measure'].map(role => ({ role })), sheet: { layout: 'long', together: false } };
  const b = H.build({ cols: c, labels, chosen: { id: 'welch', factors: 'one' }, options: { order, measure: c[y].name } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  let groups = r.input.groups.map(g => ({ name: g.name, values: g.values }));
  if (b.unit.n < b.unit.rows) groups = r.input.groups.map(g => ({ name: g.name, values: A.unitRows(g.holders, 'average', [{ values: g.values, how: 'mean' }]).cols[0] }));
  const result = plain({ ok: true, at: '2026-12-03T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: c[y].name.replace(/ \(.*/, ''), unit: '', unitShort: '', measureCol: c[y].name, groupCol: c[1].name, order, decimals: 2,
      entered: c[0].cells.length, out: [], died: [], groups, others: [], holder: b.unit.level === 'holder' ? 'Cage' : '' },
    planned: { id: 'welch', test: 'welch', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means,
    handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 't', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const text = n => (typeof n === 'string' ? n : n && typeof n === 'object' ? (n.attrs && typeof n.attrs.text === 'string' ? n.attrs.text : '') + (n.kids || []).map(text).join('') : '');
  const find = n => (n && typeof n === 'object' ? (n.tag === 'figcaption' ? n : (n.kids || []).map(find).find(Boolean)) : null);
  const cap = host.kids.map(find).find(Boolean);
  assert.ok(cap, 'the Result page has a figure legend');
  return text(cap);
}

test('Result page: a mice study says "Each dot is one mouse" and "Bracket: mean and 95% CI."', async () => {
  const t = await resultLegend(ONE('Mouse', 'Drug'), { one: 'mouse', many: 'mice' });
  assert.match(t, /Each dot is one mouse \(n = 6 mice per group\)\. Bracket: mean and 95% CI\./, t);
  assert.doesNotMatch(t, /Each point|bracket beside|subject/i, t);
});
test('Result page: a plants study says "Each dot is one plant"', async () => {
  const t = await resultLegend(ONE('Plant', 'Fertiliser'), { one: 'plant', many: 'plants' });
  assert.match(t, /Each dot is one plant \(n = 6 plants per group\)\. Bracket: mean and 95% CI\./, t);
});
test('Result page: with the cage as the unit it says "Each dot is one cage", the mean of its larvae', async () => {
  const t = await resultLegend(CAGES, { one: 'larva', many: 'larvae' }, 'holder');
  assert.match(t, /Each dot is one cage, the mean of its larvae \(n = 4 per diet\)\. Bracket: mean and 95% CI\./, t);   // "per diet": the user's own column (job figure-words: "it must be built from the answers")
});

/* ---- Edit figure (figure-page/page-model.js caption of the user's own data, study.js) ---- */
const { F, P, ctx: fctx } = loadFigure();
for (const f of [path.join(WEB, 'handover.js'), path.join(FIG, 'study.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), fctx, { filename: path.basename(f) });
const words = c => c.map(x => x.text).join('');
function figureLegend(sheet, roles, sheetLabels, subject) {
  const s = P.study.fromSheet({ cols: cols(sheet), labels: { sheet: { layout: 'long', together: false, ...sheetLabels }, cols: roles.map(role => ({ role })) }, subject, engine: { unitRows } });
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 300));
  const r = P.model.draw(P.model.start(s).figures[0], s, F);
  assert.equal(r.ok, true);
  return words(r.caption);
}

test('Edit figure: a mice study says "Each dot is one mouse" and "Bracket: mean and 95% CI."', () => {
  const t = figureLegend(ONE('Mouse', 'Drug'), ['id', 'given', 'measure'], {}, { one: 'mouse', many: 'mice' });
  assert.match(t, /Each dot is one mouse \(n = 6 mice per group\)\. Bracket: mean and 95% CI\./, t);
  assert.ok(t.includes(BRACKET));
  assert.doesNotMatch(t, /bracket beside|subject/i, t);
});
test('Edit figure: a plants study says "Each dot is one plant"', () => {
  const t = figureLegend(ONE('Plant', 'Fertiliser'), ['id', 'given', 'measure'], {}, { one: 'plant', many: 'plants' });
  assert.match(t, /Each dot is one plant \(n = 6 plants per group\)\. Bracket: mean and 95% CI\./, t);
});
test('Edit figure: with the cage as the unit it says "Each dot is one cage"', () => {
  const t = figureLegend(CAGES, ['id', 'given', 'holder', 'measure'], { together: true, reached: 'holder' }, { one: 'larva', many: 'larvae' });
  assert.match(t, /Each dot is one cage, the mean of its rows \(n = 4 per group\)\. Bracket: mean and 95% CI\./, t);
});
