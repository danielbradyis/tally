// Pre-trial polish (5 Dec 2026), without a page: species names in the report and the legend, the report without a
// sealed plan, the blank-cell reasons by kind of sheet. Daniel, 5 Dec 2026
// (tally/docs/design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-session_01UZiJVCuHyTSv8Uu18GMX1r.txt):
// "in generated reports and legends write the full italicised binomial on first mention (e.g. Bombyx mori) and
// abbreviate it on later mentions (B. mori)"; "If no sealed plan exists, remove the Plan text completely and start
// directly with Methods"; "Remove 'Reached its welfare end point' from plant sheets".
// The rule and its sources: tally/docs/jobs/polish-2026-12-05/NOTES.md. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const require = createRequire(import.meta.url);
const Adapter = require('../source/web/engine-adapter.js');
const W = require('../source/web/report-writer.js');
const SP = require('../source/web/species.js');
const ref = path.join(here, '..', 'docs', 'design', 'figure-style-compare-2026-11-19', 'src');
const rows = fs.readFileSync(path.join(ref, 'silkworm-example.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const diet = rows.map(r => r[1]), order = ['Leaf', 'Blend', 'Pellet'];
const A = await load();
const results = {
  silk: await Adapter.analyse(A, { groups: diet, values: rows.map(r => +r[3] / +r[2] * 100), order }),
  cocoon: await Adapter.analyse(A, { groups: diet, values: rows.map(r => r[2]), order }),
};
const PLAN = {
  title: 'Silkworm diets', species: 'silkworm', latin: 'Bombyx mori', unit: { one: 'larva', many: 'larvae' },
  housing: 'alone', kept: 'reared', factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, noControl: true,
  measures: [{ key: 'silk', name: 'Silk productivity', unit: '%', define: 'silk shell weight as a percentage of cocoon weight' }, { key: 'cocoon', name: 'Cocoon weight', unit: 'g' }],
};
const DATA = { entered: 18, ids: 'W01 to W18', leftOut: [], software: { tally: '1.0', engine: '1.0' } };
const italics = runs => (Array.isArray(runs) ? runs : [runs]).filter(r => r && typeof r === 'object' && (r.italic === true || typeof r.italic === 'string')).map(r => (r.text != null ? r.text : r.italic));
const sec = (rep, id) => rep.sections.find(s => s.id === id);

/* ---------- must-have 1: species names ---------- */
test('species: a silkworm report names Bombyx mori in full and italic at its first mention in Methods and in the figure legend', () => {
  const rep = W.report(PLAN, results, DATA);
  const m = sec(rep, 'methods').paragraphs[0];
  assert.ok(italics(m).includes('Bombyx mori'), 'Methods: ' + W.text(m));
  assert.match(W.text(m), /^Eighteen silkworm larvae \(Bombyx mori; W01 to W18\)/   /* job figure-words: "don't start sentences with numbers" */);
  const cap = rep.figure.caption;
  assert.ok(italics(cap).includes('Bombyx mori'), 'legend: ' + W.text(cap));
  assert.match(W.text(cap), /of silkworm larvae \(Bombyx mori\) on three diets\./);
});

test('species: the parts of a name (only the Latin parts italic; strain, rank words and common names plain)', () => {
  const show = s => SP.runs(s).map(r => (r.italic ? '<' + r.text + '>' : r.text)).join('');
  assert.equal(show('Bombyx mori'), '<Bombyx mori>');
  assert.equal(show('Mus musculus C57BL/6J'), '<Mus musculus> C57BL/6J');
  assert.equal(show('Drosophila sp.'), '<Drosophila> sp.');
  assert.equal(show('Pseudomonas spp.'), '<Pseudomonas> spp.');
  assert.equal(show('Brassica oleracea var. capitata'), '<Brassica oleracea> var. <capitata>');
  assert.equal(show('Zea mays subsp. mays'), '<Zea mays> subsp. <mays>');
  assert.equal(show('Arabidopsis'), '<Arabidopsis>');
  assert.equal(show('E. coli K-12'), '<E. coli> K-12');
  for (const common of ['mouse', 'maize', 'Mouse', 'fruit fly', 'Fruit fly', 'Guinea pig', 'zebrafish']) assert.equal(show(common), common, common);
  assert.equal(SP.isLatin('maize'), false); assert.equal(SP.isLatin('Bombyx mori'), true);
});

test('species: full on first mention in a unit, abbreviated after; never abbreviated when two names share a genus initial', () => {
  const show = rs => rs.map(r => (r.italic ? '<' + r.text + '>' : r.text)).join('');
  const u = SP.unit(['Bombyx mori']);
  assert.equal(show(u.say('Bombyx mori')), '<Bombyx mori>');
  assert.equal(show(u.say('Bombyx mori')), '<B. mori>');
  assert.equal(show(SP.unit(['Bombyx mori']).say('Bombyx mori')), '<Bombyx mori>', 'a new unit starts again');
  const two = SP.unit(['Bombyx mori', 'Bacillus thuringiensis']);
  two.say('Bombyx mori'); assert.equal(show(two.say('Bombyx mori')), '<Bombyx mori>', 'B. would be unclear');
  const v = SP.unit(['Brassica oleracea var. capitata']); v.say('Brassica oleracea var. capitata');
  assert.equal(show(v.say('Brassica oleracea var. capitata')), '<B. oleracea> var. <capitata>');
  const g = SP.unit(['Drosophila sp.']); g.say('Drosophila sp.');
  assert.equal(show(g.say('Drosophila sp.')), '<Drosophila> sp.', 'a genus alone is never shortened');
  const c = SP.unit(['maize']); assert.equal(show(c.say('maize')), 'maize');
});

test('species: a unit that names the species twice says it in full once, then abbreviated (the report post-pass)', () => {
  const runs = ['Larvae of ', { text: 'Bombyx mori', italic: true }, ' and more ', { text: 'Bombyx mori', italic: true }, '.'];
  const out = SP.apply(runs, ['Bombyx mori']);
  assert.equal(out.map(r => (typeof r === 'string' ? r : r.italic ? '<' + r.text + '>' : r.text)).join(''), 'Larvae of <Bombyx mori> and more <B. mori>.');
});

/* ---------- must-have 2: the report without a sealed plan ---------- */
test('report: with no sealed plan there is no Plan section; the report starts with Methods (Daniel, 5 Dec 2026)', () => {
  const rep = W.report(PLAN, results, DATA);
  assert.deepEqual(rep.sections.map(s => s.id), ['methods', 'results']);
  assert.doesNotMatch(W.text(rep), /No plan was entered|Not known\. No plan/);
});
test('report: a sealed plan keeps its Plan section, unchanged', () => {
  const rep = W.report(Object.assign({}, PLAN, { sealed: { at: '2026-11-20' } }), results, DATA);
  assert.deepEqual(rep.sections.map(s => s.id), ['plan', 'methods', 'results']);
  assert.equal(W.text(sec(rep, 'plan').paragraphs[0]), 'Sealed on 2026-11-20, before the data. The plan named the measures and the test used here, so the analysis was fixed in advance.');
});

/* ---------- must-have 7: blank-cell reasons by kind of sheet ---------- */
const panelSrc = fs.readFileSync(path.join(web, 'panel.js'), 'utf8');
test('blank cells: the welfare end point is offered only for animals; plants, samples and people get their own words', () => {
  const m = /const BLANK_KINDS = (\{[\s\S]*?\n  \});/.exec(panelSrc);
  assert.ok(m, 'BLANK_KINDS in panel.js');
  const end = /const BLANK_END = (\[[^\n]*\]);/.exec(panelSrc);
  const K = Function('const BLANK_END = ' + (end ? end[1] : '[]') + '; return ' + m[1])();
  const words = kind => K[kind].map(x => x[1]).join(' | ');
  assert.match(words('animal'), /welfare end point/);
  for (const k of ['plant', 'sample', 'cells', 'people', 'other']) assert.doesNotMatch(words(k), /welfare|end point/, k);
  assert.match(words('plant'), /\{Subject\} died/);
  assert.doesNotMatch(words('sample') + words('cells'), /died/);
  const P = /const PACK_KIND = (\{[^}]*\})/.exec(panelSrc);
  assert.ok(P, 'PACK_KIND in panel.js');
  const pk = Function('return ' + P[1])();
  assert.deepEqual(['mice', 'flies', 'silkworms', 'plants', 'cells', 'chemistry', 'physics', 'silk-materials', 'medicine', 'psychology', 'education', 'sports'].map(p => pk[p]),
    ['animal', 'animal', 'animal', 'plant', 'cells', 'sample', 'sample', 'sample', 'people', 'people', 'people', 'people']);
});
test('blank cells: a file saved with the old welfare words on a plant sheet still opens, its reason kept word for word (the record is never rewritten)', async () => {
  const vm = await import('node:vm'), ctx = vm.createContext({ console });
  for (const f of ['data.js', 'i18n.js', 'sheet.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  const l = ctx.TallySheet.cleanLabels({ sheet: { layout: 'long' }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', blanks: [{ row: 2, why: 'other', text: 'Plant reached its welfare end point' }] }] }, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(l.cols[2].blanks)), [{ row: 2, why: 'other', text: 'Plant reached its welfare end point' }]);
});

/* science review (5 Dec 2026; ICZN App. B Rec. 6, ICN Shenzhen H.3, CSE 8th ch. 22, ICNCP Art. 14): trinomials, two-word
   common names, hybrids, open nomenclature, cultivars, and no author in the shortened form */
test('species (review): trinomials, common names of two words, hybrids, cf./aff., cultivars, author left out when shortened', () => {
  const show = s => SP.runs(s).map(r => (r.italic ? '<' + r.text + '>' : r.text)).join('');
  const showR = rs => rs.map(r => (r.italic ? '<' + r.text + '>' : r.text)).join('');
  assert.equal(show('Mus musculus domesticus'), '<Mus musculus domesticus>');
  assert.equal(show('Canis lupus familiaris'), '<Canis lupus familiaris>');
  assert.equal(show('Homo sapiens sapiens'), '<Homo sapiens sapiens>');
  const t = SP.unit(['Mus musculus domesticus']); t.say('Mus musculus domesticus');
  assert.equal(showR(t.say('Mus musculus domesticus')), '<M. musculus domesticus>');
  for (const common of ['Laboratory mouse', 'Wistar rat', 'Golden hamster']) { assert.equal(show(common), common, common); assert.equal(SP.isLatin(common), false, common); }
  assert.equal(show('Triticum ×aestivum'), '<Triticum> ×<aestivum>');
  assert.equal(show('× Triticosecale'), '× <Triticosecale>');
  assert.equal(show('Bacillus cf. subtilis'), '<Bacillus> cf. <subtilis>');
  assert.equal(show('Pseudomonas aff. fluorescens'), '<Pseudomonas> aff. <fluorescens>');
  assert.equal(show("Rosa 'Peace'"), "<Rosa> 'Peace'");
  assert.equal(show('Mus musculus Linnaeus, 1758'), '<Mus musculus> Linnaeus, 1758');
  const a = SP.unit(['Mus musculus Linnaeus, 1758']); a.say('Mus musculus Linnaeus, 1758');
  assert.equal(showR(a.say('Mus musculus Linnaeus, 1758')), '<M. musculus>');
  const st = SP.unit(['Mus musculus C57BL/6J']); st.say('Mus musculus C57BL/6J');
  assert.equal(showR(st.say('Mus musculus C57BL/6J')), '<M. musculus> C57BL/6J', 'a strain is kept');
});

/* code review (5 Dec 2026): the reasons suggested as the user types follow the same list by kind as the reason list (no
   reason twice, none of another kind) */
test('blank cells: the typed suggestions follow the per-kind list, each once', () => {
  const grab = re => (re.exec(panelSrc) || [])[1];
  const src = ['BLANK_END', 'BLANK_KINDS', 'PACK_KIND'].map(k => 'const ' + k + ' = ' + grab(new RegExp('const ' + k + ' = ([\\s\\S]*?);\\n')) + ';').join('\n')
    + '\nconst blankWhys = ' + grab(/const blankWhys = ([^\n]*);\n/) + ';\nreturn ' + (grab(/const typedWhys = ([^\n]*);\n/) || 'null') + ';';
  const typed = Function(src)();
  assert.equal(typeof typed, 'function', 'typedWhys in panel.js');
  const words = W => typed(W);
  assert.deepEqual(words({ pack: '' }), ['Not measured', 'Other']);
  assert.deepEqual(words({ pack: 'plants' }), ['{Subject} died', '{Subject} was damaged or diseased', 'Not measured', 'Other']);
  assert.deepEqual(words({ pack: 'chemistry' }), ['{Subject} spoiled or was used up', 'Not measured', 'Other']);
  for (const p of ['', 'plants', 'chemistry', 'mice', 'medicine']) { const w = words({ pack: p }); assert.equal(new Set(w).size, w.length, p); }
});

/* round 3 (Daniel, 5 Dec 2026: "Tilapia zilii, said comes out no italics"; "a name like Musculus X Castaneus. That's a hybrid") */
test('species (round 3): a common-word genus with a Latin epithet is italic; a plain x between Latin words is a hybrid sign', () => {
  const show = s => SP.runs(s).map(r => (r.italic ? '<' + r.text + '>' : r.text)).join('');
  assert.equal(show('Tilapia zillii'), '<Tilapia zillii>');
  for (const plain of ['Tilapia', 'tilapia fish', 'Tilapia fish', 'Fruit fly', 'House mouse']) assert.equal(show(plain), plain, plain);
  assert.equal(show('Mus musculus musculus x castaneus'), '<Mus musculus musculus> x <castaneus>');
  assert.equal(show('Populus tremula x alba'), '<Populus tremula> x <alba>');
  assert.equal(show('Mus musculus x Mus spretus'), '<Mus musculus> x <Mus spretus>');
  for (const plain of ['C57BL/6J x DBA/2J', '2 x 3', 'strain x']) assert.equal(show(plain), plain, plain);
  assert.equal(show('Mus musculus C57BL/6J x DBA/2J'), '<Mus musculus> C57BL/6J x DBA/2J', 'a cross of strains stays roman');
  assert.equal(show('Mus musculus strain x'), '<Mus musculus> strain x');
});
