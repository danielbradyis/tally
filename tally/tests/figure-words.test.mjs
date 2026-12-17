// Job figure-words (5 Dec 2026): Daniel's review of the trial screens and the one-page sheet figures
// (tally/docs/design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt).
// Each test quotes the words it holds. Run from tally/: node --test tests/figure-words.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { runSpec } from '../tools/one-pagers/lib.mjs';
import { SPECS } from '../tools/one-pagers/specs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(here, '..', 'source', 'web');
const require = createRequire(import.meta.url);
const F = require(path.join(WEB, 'families', 'registry.js'));
const NB = ' ', sp = s => String(s).replace(/ /g, ' ');

/* the Seeds trial (Welch, P about 0.0001) and the fruit-fly two-way example (source/web/examples), as the Report page computes them */
const C = ['0.0046', '0.0044', '0.0043', '0.0041', '0.0040', '0.0039'], G = ['0.0061', '0.0058', '0.0056', '0.0055', '0.0052', '0.0050'];
const SEEDS = { id: 'welch', name: 'Seeds', csv: 'Plant,Treatment,Seed mass (g)\n' + C.map((v, i) => `P${i + 1},Control,${v}`).concat(G.map((v, i) => `P${i + 7},Fertiliser,${v}`)).join('\n') + '\n',
  meta: [{ what: 'one plant', holds: 'Animal code' }, { what: 'treatment', holds: 'Group' }, { what: 'seed mass', holds: 'Measurement', unit: 'g' }],
  answers: { org: 'plant', subject: 'plant', subjects: 'plants', measure: 'Seed mass', groups: ['Control', 'Fertiliser'], housing: 'alone' } };
const EX = JSON.parse(fs.readFileSync(path.join(WEB, 'examples', 'field-examples.json'), 'utf8')).find(x => x.id === 'fieldflies');
const FLIES = { id: 'twoway', name: 'Flies', csv: fs.readFileSync(path.join(WEB, 'examples', 'field-flies.csv'), 'utf8'), meta: EX.cols,
  labels: { sheet: { layout: 'long', differs: 'given', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'measure', unit: 'd' }] },
  answers: { org: 'fly', subject: 'fly', subjects: 'flies', measure: 'Age at death', groups: ['low sugar', 'high sugar'], housing: 'alone', flow: { rows: {}, choice: { id: 'twoway', k: 2, factors: 'two' } } } };
const seeds = await runSpec(SEEDS), flies = await runSpec(FLIES);
const section = (txt, h) => { const a = txt.indexOf('\n' + h + '\n'); return a < 0 ? '' : txt.slice(a + h.length + 2).split(/\n(?:Results|Table 1\.|Figure 1\.)\n?/)[0]; };

/* ---- 1. P below 0.001 ---- */
test('1. P below 0.001: "< 0.001" with the exact value in brackets in a sentence, "< 0.001" alone in a table and on a figure', () => {
  // Daniel, 5 Dec 2026: "i think it is standard to not report P values if it is less than 0.001 ... you can give the < 0.001 in the main and the actual number in brackets"
  assert.equal(F.P.bound('P' + NB + '=' + NB + F.P.text(0.00042, '0.00042')), 'P' + NB + '<' + NB + '0.001 (0.00042)');
  /* below 0.0001 in powers of ten, as the two-way family already wrote them */
  assert.equal(F.P.bound('P' + NB + '=' + NB + F.P.text(0.000099, '0.000099')), 'P' + NB + '<' + NB + '0.001 (9.9' + NB + '×' + NB + '10⁻⁵)');
  assert.equal(F.P.bound('P = ' + F.P.text(9.1e-8, '9.1e-8')), 'P <' + NB + '0.001 (9.1' + NB + '×' + NB + '10⁻⁸)');
  assert.equal(F.P.cell(0.000099, '0.000099'), '<' + NB + '0.001');
  assert.equal(F.P.text(0.0042, '0.0042'), '0.0042', 'at 0.001 or above the value as before');
  assert.equal(F.P.cell(0.0042, '0.0042'), '0.0042');
  /* a bracket inside brackets is square (APA 7th ed. 6.47) */
  assert.equal(sp(F.P.bound('(95% CI 1 to 2; P = ' + F.P.text(0.00042, '0.00042') + ')')), '(95% CI 1 to 2; P < 0.001 [0.00042])');
  /* the report: the table cell is "< 0.001", never the bracket */
  assert.match(sp(seeds.text), /Fertiliser minus Control\t[^\n]*\t< 0\.001\n/);
  assert.doesNotMatch(seeds.text, /P = < /);
});

test('1. the figure prints "P < 0.001" (Exact), and Stars and Off are kept', () => {
  const src = fs.readFileSync(path.join(WEB, 'figures', 'figure.js'), 'utf8');
  assert.match(src, /if \(below \|\| p < 0\.001\) return '<\\u00a00\.001';/);
  assert.match(src, /\[0\.0001, '\*\*\*\*'\], \[0\.001, '\*\*\*'\], \[0\.01, '\*\*'\], \[0\.05, '\*'\]/, 'Stars unchanged');
  assert.match(seeds.figure.svg, /P<\/tspan>|P </, 'the bracket has a P');
  assert.match(sp(seeds.figure.svg), /&lt; 0\.001|< 0\.001/);
  assert.doesNotMatch(sp(seeds.figure.svg), /0\.000099|10⁻/);
});

/* ---- 2. a derived comparison explained once ---- */
test('2. "Fertiliser minus Control" is explained once where it first appears: what it is and why it is shown', () => {
  // Daniel, 5 Dec 2026: "fertiliser minus control is not explained what it is or why you did it."
  const res = section(seeds.text, 'Results');
  assert.match(res, /Fertiliser minus Control is the difference between the two means; it shows the size and direction of the effect\./);
  assert.equal((seeds.text.match(/is the difference between/g) || []).length, 1, 'once');
  /* the fruit-fly sentence names its own direction ("mean difference, high sugar minus low sugar"), so it needs no note */
  assert.match(section(flies.text, 'Results'), /mean difference, high sugar minus low sugar: 1 d/);
  assert.doesNotMatch(flies.text, /is the difference between/);
  assert.equal(F.minusNote('No pairs here.', s => s), '');
});

/* ---- 5. no sentence starts with a numeral; Methods one coherent paragraph ---- */
test('5. no sentence starts with a numeral: "Forty fruit flies", "In total, 111 crickets"', () => {
  // Daniel, 5 Dec 2026: "don't start sentences with numbers like here."
  assert.equal(F.startWords('40 fruit flies were used. 2,829 flies in all. Age 40 d.'), 'Forty fruit flies were used. In total, 2,829 flies in all. Age 40 d.');
  assert.equal(F.startWords('12 mice. 99 rats. 100 voles.'), 'Twelve mice. Ninety-nine rats. In total, 100 voles.');
  for (const r of [seeds, flies]) {
    const body = r.text.split('\nTable 1.')[0] + '\n' + (r.text.split('\nFigure 1.')[1] || '');
    assert.doesNotMatch(body.replace(/^[^\n]*\n/, ''), /(^|[.!?]\s+|\n)\d+ [A-Za-z]/, 'a sentence starts with a numeral');
  }
});

test('5. Methods is one coherent paragraph: subject, design, measures, test, software', () => {
  // Daniel, 5 Dec 2026: "the methods written there is bad and not a coherent paragraph."
  const m = section(flies.text, 'Methods').trim();
  assert.equal(m.split('\n').length, 1, 'one paragraph');
  assert.match(m, /^Forty flies \(F01 to F40\) were studied, 10 in each of 4 combinations of diet and sex: /);
  assert.match(m, /Each fly was kept alone, so the fly was the unit of analysis\. All 40 values were used\. Age at death was analysed with two-way ANOVA in Tally [\d.]+/);
  assert.match(section(seeds.text, 'Methods'), /^Twelve plants \(P1 to P12\) were studied, 6 in each of 2 treatments: Control and Fertiliser\..* Seed mass was analysed with Welch's t-test in Tally /);
});

/* ---- 3. figure titles and legends from the user's answers ---- */
test('3. the figures\' axis words, panel titles and keys are the sheet\'s own names, never fixed words', async () => {
  // Daniel, 5 Dec 2026: "The figure title is incorrect. it must be built from the answers"
  for (const id of ['ordinal3', 'logit3', 'nbtwoway']) {
    const r = await runSpec(SPECS[id].spec), svg = sp(r.figure.svg);
    assert.match(svg, />Adult noise</, id + ': the treatment\'s name'); assert.match(svg, />Juvenile noise</, id + ': the second factor\'s name');
    assert.doesNotMatch(svg, />(Group|Treatment|Factor)</, id + ': no fixed word');
  }
  const ind = fs.readFileSync(path.join(WEB, 'families', 'independent.js'), 'utf8'), lay = fs.readFileSync(path.join(WEB, 'figure-layouts.js'), 'utf8');
  assert.match(ind, /R\.lowName\(D\.groupCol\)/, 'the Result legend says "by treatment" from the column, not "by group"');
  assert.match(lay, /by: lowBy\(layout\.by\)/);
});

/* ---- 4. the two-way dot figure: three ways, the first the default ---- */
test('4. the default fruit-fly figure (A): one dot style for every value, coloured by group; mean and 95% CI as a bracket beside the dots; the key with its title outside the axes; no x-axis title', () => {
  // Daniel, 5 Dec 2026: "have the same dot style for all raw data points but colour for the diets ... remove the legend from the graph space ... remove sex from the x axis label";
  // Daniel, 6 Dec 2026, on preview-fruitfly.html: "looks great, but all three will be available for the user to chose ... your explanations are also required" (A the default)
  const svg = flies.figure.svg, dots = [...svg.matchAll(/<circle [^>]*r="4" fill="(#[0-9a-f]+)"\/>/g)].map(m => m[1]);
  assert.equal(dots.length, 40 + 2, 'every fly a dot, and one dot in the key for each group');
  assert.deepEqual([...new Set(dots)].sort(), ['#2f5f8a', '#d1a054'], 'the muted pair');
  assert.equal((svg.match(/M[\d.]+ [\d.]+H[\d.]+V[\d.]+H[\d.]+M[\d.]+ [\d.]+H[\d.]+/g) || []).length, 4, 'a bracket for each mean');
  assert.doesNotMatch(svg, /<polyline|<rect|<polygon/, 'no lines, squares or other shapes');
  const axisEnd = Number(/<line x1="78" y1="236" x2="([\d.]+)" y2="236"/.exec(svg)[1]);
  const keyX = [...svg.matchAll(/<circle cx="([\d.]+)" cy="[\d.]+" r="4" fill="#[0-9a-f]+"\/><text/g)].map(m => Number(m[1]));
  assert.equal(keyX.length, 2); assert.ok(keyX.every(x => x > axisEnd), 'the key is right of the axes');
  assert.match(svg, /font-weight="600" fill="#1d2b3a">Sex<\/text>/, 'the key\'s title');
  assert.doesNotMatch(svg, /text-anchor="middle"[^>]*>(Sex|Diet)</, 'no x-axis title');
  assert.match(flies.text, /Dots are single flies; brackets beside the dots: mean and 95% CI\./);
});

test('4. the other two ways: one graph per level (B) and means joined by lines (C), each with its plain reason; the report follows the choice', async () => {
  // Daniel, 6 Dec 2026: "put C in as a graph but explain the meaning, your statement isn't clear"
  const fam = F.of('twoway');
  assert.equal(typeof fam.looks, 'function');
  const r = flies;
  /* the report with each way, through the report's own settings (report-page.js figSettings: figs.two) */
  const W = await import('../tools/one-pagers/lib.mjs').then(m => m.getWorld());
  const withLook = look => { const c = Object.assign({}, r.c, { figs: { two: look } }); return W.Report.figure1({ inputs: c, report: r.d.report, si: r.d.si }, 183); };
  const B = withLook('panels').svg, C = withLook('lines').svg;
  assert.equal((B.match(/font-weight="700"[^>]*>[AB]</g) || []).length, 2, 'B: two graphs, lettered');
  assert.deepEqual([...new Set([...B.matchAll(/<circle [^>]*fill="(#[0-9a-f]+)"/g)].map(m => m[1]))], ['#2f5f8a'], 'B: one ink colour');
  assert.doesNotMatch(B, /<polyline/, 'B: no lines');
  assert.equal((C.match(/<polyline/g) || []).length, 2, 'C: a line joining the means of each group');
  assert.equal((C.match(/<rect /g) || []).length, 4 + 2, 'C: the four means as squares, and the key');
  /* the plain reasons, through tr (the family's words) */
  const src = fs.readFileSync(path.join(WEB, 'families', 'factors.js'), 'utf8');
  assert.match(src, /Parallel lines suggest that the effect of \{b\} is similar in each \{f\}; lines that cross or move apart suggest that it differs from one \{f\} to another \(an interaction\)\./);
  assert.match(src, /One small graph for each \{f\}, all on the same scale/);
  assert.match(src, /The \{b\} groups sit side by side within each \{f\} on one shared axis/);
  /* the choice is kept with the project and read by the report */
  assert.match(fs.readFileSync(path.join(WEB, 'project.js'), 'utf8'), /out\.twoLayout = f\.twoLayout/);
  assert.match(fs.readFileSync(path.join(WEB, 'report-page.js'), 'utf8'), /out\.two = f\.twoLayout/);
  assert.match(fs.readFileSync(path.join(WEB, 'result.js'), 'utf8'), /function looksChoice/);
});

/* ---- 6. the factor-model figures stand alone ---- */
test('6. ordinal, logistic and count figures: one graph on one axis, both factors named under it, a key with a title outside the data', async () => {
  // Daniel, 5 Dec 2026: "should the make and female be two separate graphs? fig 2 or 3 it's not clear what that is showing, the legend is not clear. the dot plots are, again can the dot plots not be on one graph?" and "the share of crickets graph is not clear, it cannot stand alone."
  const o3 = await runSpec(SPECS.ordinal3.spec), l3 = await runSpec(SPECS.logit3.spec), n2 = await runSpec(SPECS.nbtwoway.spec), n3 = await runSpec(SPECS.nbthreeway.spec);
  const svg = sp(o3.figure.svg);
  assert.match(svg, />Crickets at each score \(%\)</, 'y-axis: the subject word and the unit');
  assert.match(svg, /font-weight="600">Nights without mating</, 'the key says what the colours are');
  assert.match(svg, />Sex: female</); assert.match(svg, />Sex: male</);
  assert.equal((svg.match(/rotate\(-90\)/g) || []).length, 1, 'one shared y-axis');
  assert.match(sp(l3.figure.svg), /font-weight="600">Sex</, 'sex in colour, in one graph, named in the key');
  assert.doesNotMatch(sp(l3.figure.svg), />Sex: /, 'no separate panels');
  assert.doesNotMatch(sp(n3.figure.svg), />Sex: /, 'the dot plot is one graph');
  assert.match(sp(n3.figure.svg), /font-weight="600">Sex</);
  assert.match(n2.text, /Figure 1\.\sOffspring hatched by adult noise within each level of juvenile noise\. Dots are single crickets; the tick beside them is the mean \(n = /);
  assert.match(o3.text, /one panel for each sex/);
});

/* ---- the coordinator's real-size check of the fruit-fly screens (6 Dec 2026) ---- */
const PW = require(path.join(WEB, 'p-words.js'));
test('the plain P words use the user\'s factor names, never the engine\'s "factor" and "by"', () => {
  const t = { rows: [{ term: 'factor', p: 0.52, shown: '0.52' }, { term: 'by', p: 0.61, shown: '0.61' }, { term: 'factor:by', p: 0.12, shown: '0.12' }] };
  const said = PW.pMeaning('twoway', PW.named(t, ['sex', 'diet']), { measure: 'age at death', factors: ['sex', 'diet'] });
  assert.match(said, /If sex made no difference to age at death on average across diet,/);
  assert.match(said, /If diet made no difference to age at death on average across sex,/);
  assert.match(said, /If the effect of sex were the same at every level of diet/);
  assert.doesNotMatch(said, /\b(factor|by) made|every by\b/);
  /* unnamed engine terms are never said */
  assert.doesNotMatch(PW.pMeaning('twoway', t, { measure: 'age at death' }), /factor|every by/);
  assert.equal(PW.named({ rows: [{ term: 'group:occasion', p: 0.1 }] }, ['diet', 'day']).rows[0].term, 'diet:day');
});
test('a factor is named without an article: "Sex had no clear effect"; the key has the factor\'s name as its title', () => {
  assert.match(flies.text, /Across all sex groups, age at death did not differ significantly between the high sugar and low sugar groups/);
  assert.doesNotMatch(flies.text, /The (diet|sex) had no clear effect|could not be shown/);
});
test('a P just under 0.001 keeps enough digits in its bracket to stay under 0.001', () => {
  assert.equal(F.P.text(0.0009999, '0.0010'), '<' + NB + '0.001 (0.0009999)');
  assert.equal(F.P.text(0.000998, '0.0010'), '<' + NB + '0.001 (0.000998)');
  assert.equal(F.P.text(0.0009, null), '<' + NB + '0.001 (0.0009)');
});

test('4. the report\'s legend follows the chosen way', async () => {
  const W = await import('../tools/one-pagers/lib.mjs').then(m => m.getWorld());
  const c = Object.assign({}, flies.c, { data: Object.assign({}, flies.c.data, { twoLook: 'lines' }) });
  const t = W.Report.copyText({ inputs: c, report: W.W.report(c.plan, c.results, c.data), si: W.W.si(c.plan, c.results, c.data) }, 'report');
  assert.match(t, /squares are means with bars for the 95% CI; a line joins the means of each sex\./);
});
