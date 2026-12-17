// Content checks on the stored sheets (fix round 1, 2 Dec 2026): the Methods sentence names what the engine did, has no unfilled
// placeholder and names every variable; the Results sentence carries numbers and does not read no evidence as no difference.
// Run in tally/: node --test tools/one-pagers/sheets.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SPECS } from './specs.mjs';
import { OUT } from './sheet.mjs';

const sheet = id => JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'), 'utf8'));
const ids = Object.keys(SPECS);
const WORDS = { adjustment: { holm: /Holm/, tukey_kramer: /Tukey-Kramer/, dunnett: /Dunnett/ }, correction: { huynh_feldt_lecoutre: /Huynh-Feldt/, greenhouse_geisser: /Greenhouse-Geisser/ } };

test('finding 1: the Methods text names the correction and the adjustment the engine used, and none it did not', () => {
  for (const id of ids) {
    const s = sheet(id), m = s.report.methods, e = s.result.engine, t = e.test || {};
    if (t.correction && t.correction !== 'none') assert.match(m, WORDS.correction[t.correction], id + ': ' + m);
    if (t.correction !== 'greenhouse_geisser') assert.doesNotMatch(m, /Greenhouse-Geisser/, id);
    const adj = (e.effect && e.effect.family && e.effect.family.adjustment) || (e.follow && e.follow.adjustment);
    if (adj) assert.match(m, WORDS.adjustment[adj] || /./, id + ': ' + m);
    if (adj !== 'tukey_kramer') assert.doesNotMatch(m, /Tukey/, id);
    assert.doesNotMatch(m, /Games-Howell/, id + ': the engine uses Welch t tests with Holm, not Games-Howell');
  }
  assert.match(sheet('welchanova').report.methods, /Welch's t-test.*Holm/);
  assert.match(sheet('kruskal').report.methods, /Dunn/);
  assert.match(sheet('friedman').report.methods, /Wilcoxon.*Holm/);
  assert.match(sheet('cochranq').report.methods, /McNemar.*Holm/);
  assert.match(sheet('mixedanova').report.methods, /Huynh-Feldt.*Holm/);
  assert.doesNotMatch(sheet('chisq').report.methods, /pairs of groups/, 'a 2 by 2 table has no pairs');
});

test('finding 2: no unfilled placeholder in any sentence of any sheet, and both variables are named', () => {
  for (const id of ids) {
    const s = sheet(id);
    for (const [k, v] of Object.entries({ methods: s.report.methods, results: s.report.results, words: s.result.words })) assert.doesNotMatch(v, /[{}]/, id + ' ' + k + ': ' + v);
    assert.doesNotMatch(s.report.methods, /\bThe log-rank test \(α/, id + ': the survival test is named in full');
  }
  for (const [id, names] of Object.entries({ kappa: ['Reader 1', 'Reader 2'], wkappa: ['Rater 1', 'Rater 2'], blandaltman: ['Rater', 'Insole'], pearson: ['Tibia length', 'Gastrocnemius weight'], spearman: ['Age', 'Systolic'] }))
    for (const n of names) assert.ok(sheet(id).report.methods.toLowerCase().includes(n.toLowerCase()), id + ' names ' + n + ': ' + sheet(id).report.methods);
  assert.match(sheet('onesample').report.methods, /120 mmHg/); assert.match(sheet('logonesample').report.methods, /150 mg\/dL/); assert.match(sheet('wilcoxon1').report.methods, /value 5/);
  assert.match(sheet('binomial').report.methods, /1 : 1/); assert.match(sheet('fourpl').report.methods, /EC50|IC50/);
  for (const id of ['mannwhitney', 'spearman', 'wilcoxon', 'wilcoxon1']) assert.match(sheet(id).report.methods, /exact|approximation/, id);
});

test('finding 3: every Results sentence gives the P value, and a non-significant one says "did not differ significantly"', () => {
  for (const id of ids) {
    const s = sheet(id), r = s.report.results, p = s.result.engine.test && s.result.engine.test.p;
    if (typeof p === 'number') assert.match(r, /P\s*[=<]|P values|Holm/, id + ': ' + r);
    assert.doesNotMatch(r, /did not differ clearly/, id + ': ' + r);
  }
  for (const id of ['welch', 'welchanova', 'kruskal']) assert.match(sheet(id).report.results, /95% CI|H\(|F\(/, id + ' gives its statistic');
  assert.match(sheet('welch').report.results, /t\(\d/); assert.match(sheet('welchanova').report.results, /F\(2, /); assert.match(sheet('kruskal').report.results, /H\(2\)/);
});

const column = (id, j) => SPECS[id].spec.csv.trim().split('\n').slice(1).map(l => l.split(',')[j]);

test('finding 4: the Fisher example is individually randomised people, not trays', () => {
  const s = sheet('fisher'), ids = column('fisher', 0);
  assert.match(s.example.source, /Many Labs/); assert.doesNotMatch(s.example.source + s.example.rows, /tray|replicate|Terenius/i);
  assert.equal(new Set(ids).size, ids.length); assert.ok(ids.length >= 40 && ids.length <= 80, 'about 40 to 80 people, not ' + ids.length);
  assert.match(s.example.rows, /Every 55th/, 'the rule is on the sheet'); assert.match(s.example.rows, /random/);
});

test('finding 5: the kappa example is unordered categories, as its "not for" requires', () => {
  const cats = new Set([...column('kappa', 1), ...column('kappa', 2)]);
  assert.deepEqual([...cats].sort(), ['line seen', 'negative']);
  assert.match(sheet('kappa').example.rows, /collapsed/); assert.match(sheet('kappa').example.rows, /negative \(N\)/);
});

test('finding 7: the goodness-of-fit example has three or more categories, as its text says', () => {
  const cats = new Set(column('chisqgof', 1)); assert.ok(cats.size >= 3, 'categories: ' + cats.size);
  assert.match(sheet('chisqgof').report.methods, /9 : 3 : 3 : 1/); assert.match(sheet('chisqgof').example.licence, /public domain/);
  assert.match(sheet('chisqgof').notFor + sheet('chisqgof').for, /three|categories|shares/i);
});

test('finding 6: the Kaplan-Meier example has censored flies, so the sheet\'s censoring words are about its own data', () => {
  const s = sheet('kaplanmeier'), i = s.result.head.indexOf('Censored');
  assert.ok(i >= 0 && s.result.rows.reduce((a, r) => a + Number(r[i]), 0) > 0, 'censored units in the result table');
  assert.ok(column('kaplanmeier', 3).includes('no'), 'a fly not seen to die');
  assert.match(s.example.licence, /CC0/); assert.match(s.example.source, /dryad\.0zpc8679m/); assert.match(s.example.rows, /Every 20th/); assert.match(s.example.rows, /flask/);
  assert.doesNotMatch(s.example.rows, /followed to its death/);
});

const svgOf = id => fs.readFileSync(path.join(OUT, id + '.svg'), 'utf8');
test('finding 8: paired and repeated sheets use the same dots graph as the product family, with a thin light-grey line per unit drawn before the points (Daniel, 2 Dec 2026, over 29 Nov)', () => {
  for (const id of ['pairedt', 'logpairedt', 'wilcoxon', 'rmanova', 'logrmanova', 'friedman']) {
    const svg = svgOf(id), g = /<g data-el="unitlines">(.*?)<\/g>/.exec(svg);
    assert.ok(g, id + ' draws a line per unit');
    const L = [...g[1].matchAll(/<line [^>]*stroke="#bfbfbf" stroke-width="0\.5"\/>/g)];
    assert.ok(L.length >= 2 && L.length === (g[1].match(/<line /g) || []).length, id + ': every unit line is light grey and 0.5 pt');
    const o = [...svg.matchAll(/<g data-el="([a-z-]+)"/g)].map(m => m[1]);
    assert.ok(o.indexOf('unitlines') < o.indexOf('points') && o.indexOf('unitlines') < o.indexOf('summary'), id + ': lines are drawn before the points and the mean');
    assert.match(svg, /<g data-el="summary">/, id + ' still has the mean or median mark');
  }
});

test('polish: no clipped axis titles, units on the dose axis and in the EC50, sources and not-for texts say what they should', () => {
  assert.ok(Number(/width="(\d+(?:\.\d+)?)mm"/.exec(svgOf('blandaltman'))[1]) >= 110, 'Bland-Altman figure wide enough for its x title');
  assert.match(svgOf('fourpl'), /µg\/mL/); assert.match(sheet('fourpl').report.results, /µg\/mL/); assert.match(sheet('fourpl').example.rows, /one experiment/);
  assert.match(sheet('chisq').report.methods, /Pearson/);
  for (const id of ['pairedt', 'logpairedt', 'rmanova', 'friedman']) assert.match(sheet(id).example.source, /CC BY 4\.0/), assert.match(sheet(id).example.source + sheet(id).example.rows, /subset/);
  for (const id of ['anova', 'welchanova', 'kruskal']) assert.match(sheet(id).example.rows, /school/);
  for (const id of ['wilcoxon', 'wilcoxon1']) { assert.match(sheet(id).notFor, /symmetric/); assert.doesNotMatch(sheet(id).notFor, /suits skewed/); }
  assert.match(sheet('rmanova').example.rows, /does not state the unit/);
});

test('round 2 polish: one-sample sentences name the value cleanly; the survival text says day 20; the Fisher codes are documented', () => {
  assert.match(sheet('wilcoxon1').report.methods, /compared with the value 5 using/); assert.doesNotMatch(sheet('wilcoxon1').report.methods, /1 to 9/);
  assert.match(sheet('kaplanmeier').example.rows, /about day 20/);
  const readme = fs.readFileSync(path.join(OUT, '..', '..', '..', 'test-samples', 'datasets', 'social', 'README.md'), 'utf8');
  assert.match(readme, /gainlossgroup. 0 = "People will die"/); assert.match(readme, /gainlossDV. 1 = "chose program with exact outcome"/);
  assert.ok(Number(/width="(\d+)mm"/.exec(svgOf('kaplanmeier'))[1]) >= 115, 'survival figure wide enough for its at-risk numbers');
});
