// Job fam-1 (29 Nov 2026): Student's t-test, one-way ANOVA (then Tukey-Kramer), Welch's t-test on log values and Welch's ANOVA
// on log values in the independent-groups family (families/independent.js). On four data sets per test, one with a missing value
// (tests/refs-fam-variants.R writes tests/refs-fam-variants.json with base R), every number the Result page, All the details and the
// report show is checked against the engine and against R to 1e-6, and as the page and the report write it; then the hooks (plans,
// planWords, plannedAs), the missing value counted, P below the floor, file text kept as text, and the report's screen, A4 and Word.
// Run: node --test tests/fam-variants.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, reportContext, WEB } from './result-registry-render.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "i think it is standard to not report P values if it is less than 0.001 ... you can give the < 0.001 in the main and the actual number in brackets"; the exact value follows in brackets, square inside brackets (APA)
const exP_ = p => (p >= 1e-4 ? String(Number(p.toPrecision(2))) : (([m, e]) => `${m}\u00a0×\u00a010${String(Number(e)).replace(/./g, c => ({ '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' })[c])}`)(p.toExponential(1).split('e')));
const peq_ = (p, inner) => (p < 0.001 ? (inner && /×/.test(exP_(p)) ? '<\u00a00.001' : `<\u00a00.001 ${inner ? '[' : '('}${exP_(p)}${inner ? ']' : ')'}`) : '= ' + p.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));
const peq2_ = (p, inner) => (p < 0.001 ? peq_(p, inner) : p >= 0.995 ? '> 0.99' : '= ' + p.toPrecision(2));   /* the Results sentence's P: two significant figures, as the Result page words it */
/* the Result page's words: "< 0.001" alone, the exact value is in All the details (wording job, 7 Dec 2026) */
const strip_ = pp => String(pp).replace(/ \(.*\)$/, '');
const pE_ = (pp) => (String(pp).startsWith('<') ? 'P ' + strip_(pp) : 'P = ' + pp);

const require = createRequire(import.meta.url);
const H = require(path.join(WEB, 'handover.js'));
const Reg = require(path.join(WEB, 'families', 'registry.js'));
const REF = JSON.parse(fs.readFileSync(new URL('./refs-fam-variants.json', import.meta.url), 'utf8'));
const NB = '\u00a0', MINUS = '−';
const plain = v => JSON.parse(JSON.stringify(v));
const text = n => (typeof n === 'string' ? n : n && n.attrs && n.attrs.text !== undefined ? String(n.attrs.text) : n && n.kids ? n.kids.map(text).join('') : '');
const find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };
/* to 1e-6, relative above 1 */
const close = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: engine ${a}, R ${b}`);
const closeAll = (a, b, what) => { assert.equal(a.length, b.length, what); a.forEach((x, i) => close(x, b[i], what + '[' + i + ']')); };
/* numbers as the page writes them (result.js f) and as the report writes them (report-writer.js fixed, fmtP) */
const f = (v, d) => v.toFixed(d);
const fm = (v, d) => f(v, d).replace('-', '−');
const fixed = (x, d) => (x < 0 && +x.toFixed(d) !== 0 ? MINUS : '') + Math.abs(x).toFixed(d);
const fmtP = p => (p < 0.0001 ? '< 0.0001' : p.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));
/* the page's words for R's P (registry.js P), with the engine's shown digits: those must be R's P to two significant digits */
const pageP = (p, shown) => { assert.equal(Number(shown), Number(p.toPrecision(2)), `shown ${shown}, R ${p}`); return Reg.P.text(p, shown); };

const SETS2 = ['mice', 'silk2', 'skew2', 'missing2'], SETS3 = ['mice3', 'silk3', 'skew3', 'missing3'];
const refOf = set => REF.two[set] || REF.three[set];
/* the sheet of a data set: one row per animal, a blank cell where R has NA */
function sheet(d, rename) {
  const ids = [], gs = [], vs = [], nm = g => (rename && rename[g.name]) || g.name;
  d.groups.forEach(g => g.values.forEach((v, i) => { ids.push(g.name[0] + (i + 1)); gs.push(nm(g)); vs.push(v === null ? '' : String(v)); }));
  return [{ name: 'Animal', cells: ids }, { name: 'Group', cells: gs }, { name: d.measure + ' (' + d.unit + ')', cells: vs }];
}
const LABELS = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { differs: 'what' } };

/* the hand-over, the adapter, the Result page as a tree (as result.js run writes p.result), and the report's text */
async function page(id, set, o = {}) {
  const d = refOf(set).data, A = await load(), ctx = context(), cols = sheet(d, o.rename), order = d.groups.map(g => (o.rename && o.rename[g.name]) || g.name);
  const b = H.build({ cols, labels: LABELS, chosen: { id, factors: 'one' }, options: { order, measure: cols[2].name } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true);
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const k = order.length, result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: d.measure, unit: d.unit, unitShort: d.unit, measureCol: cols[2].name, groupCol: 'Group', order, decimals: 2, entered: cols[0].cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: k === 2 ? 1 : 3, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  if (o.patch) o.patch(result);
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const tree = plain(host.kids), W = ctx.TallyReportWriter;
  const plan = { title: 'T', measures: [{ key: 'm', name: d.measure, unit: d.unit, decimals: 2 }], groups: order, unit: { one: 'mouse', many: 'mice' }, factor: {} };
  const rep = W.report(plan, { m: r }, { runs: [], software: {} }), si = W.si(plan, { m: r }, { runs: [], software: {} });
  return { r, tree, words: text(find({ kids: tree }, n => n.attrs && n.attrs.class === 'rtext')[0].kids[0]), all: text({ kids: tree }), details: text(find({ kids: tree }, n => n.attrs && n.attrs.class === 'dgrid')[0]),
    rep: W.text(rep), si: W.text(si), siRows: si.sections, b };
}

test('the four variants are registered in the independent family, with their extra checks and report words', () => {
  const want = { student: [2, ['mannwhitney', 'permutation']], logwelch: [2, ['mannwhitney', 'permutation']], anova: [3, ['kruskal', 'permutation']], logwelchanova: [3, ['kruskal', 'permutation']] };
  for (const [id, [k, extra]] of Object.entries(want)) {
    assert.equal(Reg.of(id).id, 'independent', id);
    assert.deepEqual(plain(Reg.test(id)), { input: { kind: 'groups', groups: k }, extra, report: true });
  }
  assert.deepEqual(['student', 'anova', 'logwelch', 'logwelchanova'].map(Reg.name), ["Student's t-test", 'One-way ANOVA', "Welch's t-test on log values", "Welch's ANOVA on log values"]);
});

test('plans: the log scale only for the tests on log values; one-way ANOVA never against a named group; planWords', () => {
  const F = Reg.of('student'), c = (id, x) => Object.assign({ id, factors: 'one', k: id === 'anova' || id === 'logwelchanova' ? 3 : 2 }, x), g2 = ['a', 'b'], g3 = ['a', 'b', 'c'];
  assert.equal(F.plans(c('student'), g2), true);
  assert.equal(F.plans(c('logwelch', { log: true }), g2), true);
  assert.equal(F.plans(c('logwelch'), g2), false, 'a test on log values is planned only on the log scale');
  assert.equal(F.plans(c('welch', { log: true }), g2), false, 'Welch on the values is not run for a plan on the log scale');
  assert.equal(F.plans(c('logwelchanova', { log: true, follow: 'control', controlNamed: true }), g3), true);
  assert.equal(F.plans(c('anova'), g3), true);
  assert.equal(F.plans(c('anova', { follow: 'control', controlNamed: true }), g3), false, 'Tukey-Kramer compares every pair, never each group against one');
  assert.equal(F.plans(c('anova', { follow: 'control', controlNamed: false }), g3), true);
  assert.equal(F.plans(c('student'), g3), false);
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
  assert.equal(F.planWords('student', { control: '', on: '' }, tr), "Student's t-test, two-sided");
  assert.equal(F.planWords('logwelch', { control: '', on: '' }, tr), "Welch's t-test on log values, two-sided");
  assert.equal(F.planWords('anova', { control: '', on: '' }, tr), 'One-way ANOVA, then the Tukey-Kramer comparison of each pair, two-sided');
  assert.equal(F.planWords('logwelchanova', { control: 'Leaf', on: '' }, tr), "Welch's ANOVA on log values, then Welch's t-test on log values for each group against Leaf with Holm's correction, two-sided");
});

test('plannedAs: the engine record of each test is its plan; a changed level, correction, comparison or count is not', async () => {
  const F = Reg.of('anova'), A = await load(), g3 = refOf('mice3').data.groups, g2 = refOf('mice').data.groups;
  const an = (id, x) => Object.assign({ id, alpha: 0.05, k: id === 'anova' || id === 'logwelchanova' || id === 'welchanova' || id === 'kruskal' ? 3 : 2, pairs: 3, control: '' }, x);
  const run = async (id, g, o) => plain(await A[id](g, o));
  for (const id of ['student', 'logwelch']) assert.equal(F.plannedAs(an(id, { pairs: 1 }), await run(id, g2)), true, id);
  const av = await run('anova', g3), lw = await run('logwelchanova', g3), lwc = await run('logwelchanova', g3, { control: 0 }), wa = await run('welchanova', g3), kw = await run('kruskal', g3, { control: 0 });
  assert.equal(F.plannedAs(an('anova'), av), true);
  assert.equal(F.plannedAs(an('anova', { control: 'Control', pairs: 2 }), av), false, 'no control for Tukey-Kramer');
  assert.equal(F.plannedAs(an('anova', { pairs: 2 }), av), false);
  assert.equal(F.plannedAs(an('anova', { alpha: 0.01 }), av), false);
  assert.equal(F.plannedAs(an('anova'), Object.assign({}, av, { effect: Object.assign({}, av.effect, { family: Object.assign({}, av.effect.family, { adjustment: 'holm' }) }) })), false);
  assert.equal(F.plannedAs(an('logwelchanova'), lw), true);
  assert.equal(F.plannedAs(an('logwelchanova', { control: 'Control', pairs: 2 }), lwc), true);
  assert.equal(F.plannedAs(an('logwelchanova', { control: 'Drug', pairs: 2 }), lwc), false);
  assert.equal(F.plannedAs(an('logwelchanova'), lwc), false);
  /* the tests before job fam-1 are checked as result.js checked them */
  assert.equal(F.plannedAs(an('welchanova'), wa), true);
  assert.equal(F.plannedAs(an('kruskal', { control: 'Control', pairs: 2 }), kw), true);
  assert.equal(F.plannedAs(an('kruskal', { pairs: 2 }), kw), false);
});

/* ---------------- two groups ---------------- */
for (const set of SETS2) {
  test(`Student's t-test, ${set}: the engine against R, the Result page, All the details and the report`, async () => {
    const R0 = refOf(set), Rf = R0.student, x = await page('student', set), pr = x.r.primary.result, [a, b] = R0.data.groups.map(g => g.name), u = R0.data.unit;
    close(pr.effect.estimate, Rf.estimate, 'difference'); closeAll(pr.effect.ci, Rf.ci, 'CI'); close(pr.test.value, Rf.t, 't'); close(pr.test.df, Rf.df, 'df'); close(pr.test.p, Rf.p, 'P');
    close(pr.standardised.estimate, Rf.hedges.estimate, "Hedges' g"); closeAll(pr.standardised.ci, Rf.hedges.ci, "Hedges' g CI");
    close(pr.sensitivity.result.test.p, Rf.welchP, "Welch's P beside it");
    Rf.groups.forEach((g, i) => { close(pr.groups[i].mean, g.mean, 'mean'); close(pr.groups[i].sd, g.sd, 'SD'); assert.equal(pr.groups[i].n, g.n); closeAll(x.r.means[i].result.effect.ci, g.ci, 'mean CI'); });
    close(x.r.robustness.find(e => e.test === 'mannwhitney').result.test.p, Rf.mannwhitneyP, 'Mann-Whitney P');
    close(x.r.robustness.find(e => e.test === 'permutation').result.test.p, Rf.permutationP, 'permutation P');
    /* the page */
    const pp = pageP(Rf.p, pr.test.shown);
    assert.ok(x.words.includes(`(mean difference, ${b} minus ${a}: ${fm(Rf.estimate, 2)} ${u}, 95% CI ${fm(Rf.ci[0], 2)} to ${fm(Rf.ci[1], 2)}; P${pp.startsWith('<') ? ' ' : ' = '}${strip_(pp)}).`), x.words);
    /* the group means are in the table (details), not said again in the sentence */
    Rf.groups.forEach(g => assert.ok(x.details.includes(f(g.mean, 2)), 'mean ' + g.name));
    assert.ok(x.words.startsWith(Rf.p < 0.05 ? `${R0.data.measure} was ${Rf.estimate > 0 ? 'higher' : 'lower'} on ${b} than on ${a} (` : `${R0.data.measure} did not differ significantly between ${a} and ${b} (`), x.words);
    assert.ok(x.details.includes(`TestStudent's t-test, two-sidedStatistict(${Rf.df}) = ${f(Rf.t, 2)}P value${pp}`), x.details);
    assert.ok(x.details.includes(`${b} − ${a} (${u})${f(Rf.estimate, 2)}, 95% CI ${f(Rf.ci[0], 2)} to ${f(Rf.ci[1], 2)}`), x.details);
    Rf.groups.forEach(g => assert.ok(x.details.includes(`${g.name}${g.n}${f(g.mean, 2)}${f(g.sd, 2)}${f(g.ci[0], 2)} to ${f(g.ci[1], 2)}`), g.name));
    assert.ok(x.details.includes(`Mann-Whitney test${pageP(Rf.mannwhitneyP, x.r.robustness.find(e => e.test === 'mannwhitney').result.test.shown)}`) && x.details.includes(`Permutation test${pageP(Rf.permutationP, x.r.robustness.find(e => e.test === 'permutation').result.test.shown)}`), x.details);
    /* the report */
    assert.ok(x.rep.includes(`(mean difference, ${b} minus ${a}: ${fixed(Rf.estimate, 2)}${NB}${u}, 95% CI ${fixed(Rf.ci[0], 2)} to ${fixed(Rf.ci[1], 2)}; t(${Rf.df}) = ${fixed(Rf.t, 2)}, P ${peq2_(Rf.p, true)}).`), x.rep);
    Rf.groups.forEach(g => assert.ok(x.rep.includes(`${g.name} | ${g.n} | ${fixed(g.mean, 2)} (${fixed(g.ci[0], 2)} to ${fixed(g.ci[1], 2)})`), g.name));
    assert.ok(x.si.includes(`Welch's t-test, which does not, gives P ${peq_(Rf.welchP, false)}`), x.si);
    assert.ok(x.si.includes(`Hedges' g: ${R0.data.measure}: ${fixed(Rf.hedges.estimate, 2)} (95% CI ${fixed(Rf.hedges.ci[0], 2)} to ${fixed(Rf.hedges.ci[1], 2)})`), x.si);
    assert.ok(x.si.includes(`Mean difference, ${b} minus ${a}: ${fixed(Rf.estimate, 2)} (95% CI ${fixed(Rf.ci[0], 2)} to ${fixed(Rf.ci[1], 2)})`), x.si);
    assert.ok(!/Welch's test compares|Bracket above/.test(x.rep + x.si), 'no Welch wording for Student');
  });
  test(`Welch's t-test on log values, ${set}: ratios of geometric means against R, on the page and in the report`, async () => {
    const R0 = refOf(set), Rf = R0.logwelch, x = await page('logwelch', set), pr = x.r.primary.result, [a, b] = R0.data.groups.map(g => g.name), u = R0.data.unit;
    close(pr.effect.estimate, Rf.estimate, 'ratio'); closeAll(pr.effect.ci, Rf.ci, 'ratio CI'); close(pr.test.value, Rf.t, 't'); close(pr.test.df, Rf.df, 'df'); close(pr.test.p, Rf.p, 'P');
    close(pr.standardised.estimate, Rf.hedges.estimate, "Hedges' g on logs"); closeAll(pr.standardised.ci, Rf.hedges.ci, "Hedges' g CI on logs");
    Rf.groups.forEach((g, i) => { close(pr.groups[i].geometricMean, g.geometricMean, 'geometric mean'); close(x.r.means[i].result.effect.estimate, g.geometricMean, 'geometric mean (logonesample)'); closeAll(x.r.means[i].result.effect.ci, g.ci, 'geometric mean CI'); });
    close(x.r.robustness.find(e => e.test === 'mannwhitney').result.test.p, Rf.mannwhitneyP, 'Mann-Whitney P');
    close(x.r.robustness.find(e => e.test === 'permutation').result.test.p, Rf.permutationP, 'permutation P on the log values');
    const pp = pageP(Rf.p, pr.test.shown);
    assert.ok(x.words.includes(`(ratio of geometric means, ${b} over ${a}: ${fm(Rf.estimate, 2)}, 95% CI ${fm(Rf.ci[0], 2)} to ${fm(Rf.ci[1], 2)}; ${pE_(pp, false)}).`), x.words);
    Rf.groups.forEach(g => assert.ok(x.details.includes(f(g.geometricMean, 2)), 'geometric mean ' + g.name));   // in the table, not said again in the sentence
    assert.ok(x.words.startsWith(Rf.p < 0.05 ? `${R0.data.measure} was ${Rf.estimate > 1 ? 'higher' : 'lower'} on ${b} than on ${a} (` : `${R0.data.measure} did not differ significantly between ${a} and ${b} (`), x.words);
    assert.ok(x.details.includes(`TestWelch's t-test on log values, two-sidedStatistict(${f(Rf.df, 2)}) = ${f(Rf.t, 2)}P value${pp}`), x.details);
    assert.ok(x.details.includes(`${b} / ${a} (ratio)${f(Rf.estimate, 2)}, 95% CI ${f(Rf.ci[0], 2)} to ${f(Rf.ci[1], 2)}`), x.details);
    Rf.groups.forEach(g => assert.ok(x.details.includes(`${g.name}${g.n}${f(g.geometricMean, 2)}${f(g.ci[0], 2)} to ${f(g.ci[1], 2)}`), g.name));
    assert.deepEqual(find({ kids: x.tree }, n => n.tag === 'th').slice(0, 3).map(text), ['Group', 'Mice', `Geometric mean (${u})`]);
    assert.ok(x.rep.includes(`(ratio of geometric means, ${b} over ${a}: ${fixed(Rf.estimate, 2)}, 95% CI ${fixed(Rf.ci[0], 2)} to ${fixed(Rf.ci[1], 2)}; t(${fixed(Rf.df, 2)}) = ${fixed(Rf.t, 2)}, P ${peq2_(Rf.p, true)}).`), x.rep);
    assert.ok(x.rep.includes(`${R0.data.measure} (${u}), geometric mean (95% CI)`), x.rep);
    Rf.groups.forEach(g => assert.ok(x.rep.includes(`${g.name} | ${g.n} | ${fixed(g.geometricMean, 2)} (${fixed(g.ci[0], 2)} to ${fixed(g.ci[1], 2)})`), g.name));
    assert.ok(x.si.includes(`Ratio of geometric means, ${b} over ${a}: ${fixed(Rf.estimate, 2)} (95% CI ${fixed(Rf.ci[0], 2)} to ${fixed(Rf.ci[1], 2)})`), x.si);
    assert.ok(x.si.includes(`Hedges' g on log values: ${R0.data.measure}: ${fixed(Rf.hedges.estimate, 2)} (95% CI ${fixed(Rf.hedges.ci[0], 2)} to ${fixed(Rf.hedges.ci[1], 2)})`), x.si);
    assert.ok(!/Difference in means/.test(x.si), 'a ratio, not a difference');
  });
}

/* ---------------- three groups ---------------- */
const pairName = (R0, q) => [R0.data.groups[q.of[0]].name, R0.data.groups[q.of[1]].name];
for (const set of SETS3) {
  test(`one-way ANOVA, ${set}: F, the Tukey-Kramer pairs and eta squared against R, on the page and in the report`, async () => {
    const R0 = refOf(set), Rf = R0.anova, x = await page('anova', set), pr = x.r.primary.result, u = R0.data.unit;
    close(pr.test.value, Rf.F, 'F'); closeAll(pr.test.df, Rf.df, 'df'); close(pr.test.p, Rf.p, 'P');
    close(pr.variance.etaSquared, Rf.eta.etaSquared, 'eta squared'); closeAll(pr.variance.ci, Rf.eta.ci, 'eta squared CI');
    close(pr.sensitivity.result.test.p, Rf.welchP, "Welch's ANOVA beside it");
    close(x.r.robustness.find(e => e.test === 'kruskal').result.test.p, Rf.kruskalP, 'Kruskal-Wallis P');
    Rf.groups.forEach((g, i) => { close(pr.groups[i].mean, g.mean, 'mean'); close(pr.groups[i].sd, g.sd, 'SD'); closeAll(x.r.means[i].result.effect.ci, g.ci, 'mean CI'); });
    assert.equal(pr.effect.pairs.length, Rf.pairs.length);
    Rf.pairs.forEach((q, i) => { const e = pr.effect.pairs[i]; assert.deepEqual(e.of, q.of); close(e.estimate, q.estimate, 'difference'); closeAll(e.ci, q.ci, 'Tukey CI'); close(e.p, q.p, 'Tukey P'); });
    for (const [i, q] of Rf.pairs.entries()) {
      const [b, a] = pairName(R0, q), pp = pageP(q.p, pr.effect.pairs[i].shown);
      assert.ok(x.words.includes(`(mean difference, ${b} minus ${a}: ${fm(q.estimate, 2)} ${u}, 95% CI ${fm(q.ci[0], 2)} to ${fm(q.ci[1], 2)}; adjusted ${pE_(pp, true)}).`), x.words);   // plain words (6 Dec 2026): Tukey-Kramer in All the details
      assert.ok(x.details.includes(`${b} − ${a} (${u})${f(q.estimate, 2)}, 95% CI ${f(q.ci[0], 2)} to ${f(q.ci[1], 2)}; P (Tukey-Kramer) ${pp}; intervals adjusted for the pairs`), x.details);
      assert.ok(x.rep.includes(`${b} minus ${a}, ${fixed(q.estimate, 2)}${NB}${u}, 95% CI ${fixed(q.ci[0], 2)} to ${fixed(q.ci[1], 2)}, Tukey-Kramer-adjusted P ${peq2_(q.p, true)}`) || x.rep.includes(`(mean difference, ${b} minus ${a}: ${fixed(q.estimate, 2)}${NB}${u}, 95% CI ${fixed(q.ci[0], 2)} to ${fixed(q.ci[1], 2)}; Tukey-Kramer-adjusted P ${peq2_(q.p, true)}).`), x.rep);
    }
    /* the first pair explained once, after the words (job figure-words: "fertiliser minus control is not explained what it is or why you did it") */
    /* the brackets already say "mean difference, B minus A", so no note follows */
    /* the effect size follows the note (job stats-g6-s1, fix round 1): omega squared with the 95% CI of the population value, R's interval */
    assert.ok(x.words.includes(`the 3 groups (overall test, ${pE_(pageP(Rf.p, pr.test.shown), false)}).`.replace('P = <', 'P <')) && !/is the difference between the two means/.test(x.words), x.words);
    assert.ok(x.words.endsWith(`Omega squared was ${fm(pr.variance.omegaSquared, 2)} (95% CI ${fm(Rf.eta.ci[0], 2)} to ${fm(Rf.eta.ci[1], 2)}${pr.variance.clampedAtZero ? '; below 0, shown as 0' : ''}).`.replace('P = <', 'P <')), x.words);
    assert.ok(x.details.includes(`StatisticF(${Rf.df[0]}, ${Rf.df[1]}) = ${f(Rf.F, 2)}P value${pageP(Rf.p, pr.test.shown)}`), x.details);
    /* eta squared a plain row, its interval said once, with omega squared (job stats-g6-s1, fix round 1) */
    assert.ok(x.details.includes(`Eta squared${f(Rf.eta.etaSquared, 2)}`) && !/runs high/.test(x.details), x.details);
    assert.ok(x.details.includes(`Omega squared${f(pr.variance.omegaSquared, 2)} (95% CI ${f(Rf.eta.ci[0], 2)} to ${f(Rf.eta.ci[1], 2)}`), x.details);
    assert.ok(x.details.includes(`Kruskal-Wallis test${pageP(Rf.kruskalP, x.r.robustness.find(e => e.test === 'kruskal').result.test.shown)}`), x.details);
    assert.ok(x.rep.includes(`(one-way ANOVA, F(${Rf.df[0]}, ${Rf.df[1]}) = ${fixed(Rf.F, 2)}, P ${peq2_(Rf.p, true)}).`), x.rep);
    assert.ok(x.si.includes(`Eta squared: ${R0.data.measure}: ${fixed(Rf.eta.etaSquared, 2)} (95% CI ${fixed(Rf.eta.ci[0], 2)} to ${fixed(Rf.eta.ci[1], 2)})`), x.si);
    assert.ok(x.si.includes(`Welch's ANOVA, which does not, gives P ${peq_(Rf.welchP, false)}`), x.si);
    assert.ok(!/Holm/.test(x.words + x.rep), 'Tukey-Kramer, not Holm');
    /* the brackets above the figure are Welch's t-test for each pair: not drawn for one-way ANOVA */
    const svg = find({ kids: x.tree }, n => n.attrs && n.attrs.class === 'svgbox')[0].attrs.svg;
    assert.ok(svg.includes('"comparisons":"none"') && !/Brackets above/.test(x.rep), svg.slice(0, 120));
  });
  test(`Welch's ANOVA on log values, ${set}: F and the Holm-adjusted ratios against R, on the page and in the report`, async () => {
    const R0 = refOf(set), Rf = R0.logwelchanova, x = await page('logwelchanova', set), pr = x.r.primary.result, u = R0.data.unit;
    close(pr.test.value, Rf.F, 'F'); closeAll(pr.test.df, Rf.df, 'df'); close(pr.test.p, Rf.p, 'P');
    close(x.r.robustness.find(e => e.test === 'kruskal').result.test.p, Rf.kruskalP, 'Kruskal-Wallis P');
    Rf.groups.forEach((g, i) => { close(pr.groups[i].geometricMean, g.geometricMean, 'geometric mean'); closeAll(x.r.means[i].result.effect.ci, g.ci, 'geometric mean CI'); });
    Rf.pairs.forEach((q, i) => { const e = pr.effect.pairs[i]; assert.deepEqual(e.of, q.of); close(e.estimate, q.estimate, 'ratio'); closeAll(e.ci, q.ci, 'ratio CI'); close(e.p, q.p, 'P'); close(e.pHolm, q.pHolm, 'Holm P'); });
    for (const [i, q] of Rf.pairs.entries()) {
      const [b, a] = pairName(R0, q), pp = pageP(q.pHolm, pr.effect.pairs[i].pHolmShown);
      assert.ok(x.words.includes(`(ratio of geometric means, ${b} over ${a}: ${fm(q.estimate, 2)}, 95% CI ${fm(q.ci[0], 2)} to ${fm(q.ci[1], 2)}; adjusted ${pE_(pp, true)}).`), x.words);
      assert.ok(x.details.includes(`${b} / ${a} (ratio)${f(q.estimate, 2)}, 95% CI ${f(q.ci[0], 2)} to ${f(q.ci[1], 2)}; P (Holm) ${pp}`), x.details);
      assert.ok(x.rep.includes(`${b} over ${a}, ${fixed(q.estimate, 2)}, 95% CI ${fixed(q.ci[0], 2)} to ${fixed(q.ci[1], 2)}, Holm-adjusted P ${peq2_(q.pHolm, true)}`) || x.rep.includes(`(ratio of geometric means, ${b} over ${a}: ${fixed(q.estimate, 2)}, 95% CI ${fixed(q.ci[0], 2)} to ${fixed(q.ci[1], 2)}; Holm-adjusted P ${peq2_(q.pHolm, true)}).`), x.rep);
    }
    assert.ok(x.words.includes(`the 3 groups (overall test, ${pE_(pageP(Rf.p, pr.test.shown), false)}).`.replace('P = <', 'P <')), x.words);   // plain words (6 Dec 2026): F in All the details
    assert.ok(x.details.includes(`F(${Rf.df[0]}, ${f(Rf.df[1], 2)}) = ${f(Rf.F, 2)}`), x.details);
    assert.ok(x.details.includes(`StatisticF(${Rf.df[0]}, ${f(Rf.df[1], 2)}) = ${f(Rf.F, 2)}P value${pageP(Rf.p, pr.test.shown)}`), x.details);
    Rf.groups.forEach(g => assert.ok(x.details.includes(`${g.name}${g.n}${f(g.geometricMean, 2)}${f(g.ci[0], 2)} to ${f(g.ci[1], 2)}`), g.name));
    assert.ok(x.rep.includes(`(Welch's ANOVA on log values, F(${Rf.df[0]}, ${fixed(Rf.df[1], 2)}) = ${fixed(Rf.F, 2)}, P ${peq2_(Rf.p, true)}).`), x.rep);
    Rf.groups.forEach(g => assert.ok(x.rep.includes(`${g.name} | ${g.n} | ${fixed(g.geometricMean, 2)} (${fixed(g.ci[0], 2)} to ${fixed(g.ci[1], 2)})`), g.name));
    assert.ok(x.si.includes('The 95% CIs of the ratios are for each pair alone and are not adjusted'), x.si);
  });
}

test('a missing value: the animal is left out whole, counted on the page, in All the details and in the report', async () => {
  for (const [id, set, n] of [['student', 'missing2', 13], ['logwelch', 'missing2', 13], ['anova', 'missing3', 15], ['logwelchanova', 'missing3', 15]]) {
    const x = await page(id, set);
    assert.equal(x.r.unit.leftMissing, 1, id); assert.equal(x.r.unit.n, n, id);
    assert.equal(x.r.input.groups.reduce((t, g) => t + g.values.length, 0), n, id);
    assert.ok(x.all.includes('1 mouse left out: a value is missing'), id);
    assert.ok(x.details.includes(`Analysed${n} values`), id);
    assert.ok(x.si.includes('Missing values: 1 mouse left out: a value is missing. The analysis used the ' + n + ' values that remain'), id);
    assert.ok(x.rep.includes(`${{ 13: 'Thirteen', 15: 'Fifteen' }[n]} of ${n + 1} values were used`), id);   // job figure-words: "don't start sentences with numbers"
  }
});

test('P below the floor reads P < 1 × 10⁻¹⁵ on the page, never 1e-15', async () => {
  const x = await page('anova', 'mice3', { patch: r => { Object.assign(r.primary.result.test, { p: 3e-19, shown: '1e-15', belowFloor: true }); Object.assign(r.primary.result.effect.pairs[1], { p: 2e-18, shown: '1e-15', belowFloor: true }); } });
  /* below 0.001 "P < 0.001" with the bound in brackets (job figure-words, 5 Dec 2026) */
  assert.ok(x.words.includes(`; adjusted P <${NB}0.001).`), x.words);
  assert.ok(x.words.includes(`(overall test, P <${NB}0.001).`) && !/10⁻/.test(x.words), x.words);
  assert.ok(x.details.includes(`<${NB}1${NB}×${NB}10⁻¹⁵`), 'the exact value stays in All the details');
  assert.ok(!/1e-15|= </.test(x.words + x.details), x.words);
});

test('file text reaches the page as text: a group name with markup', async () => {
  const bad = '<img src=x onerror=alert(1)>';
  for (const id of ['student', 'logwelch']) {
    const x = await page(id, 'mice', { rename: { Drug: bad } });
    assert.ok(x.words.includes(bad));
    assert.equal(find({ kids: x.tree }, n => n.attrs && n.attrs.html !== undefined).length, 0);
    for (const n of find({ kids: x.tree }, n => typeof n.tag === 'string')) assert.ok(/^[a-z0-9]+$/.test(n.tag), n.tag);
  }
});

test('the Report page: screen, A4 and Word for each variant, from the silkworm sheet', async () => {
  const A = await load(), ctx = reportContext(WEB), R = ctx.TallyReport, W = ctx.TallyReportWriter, X = ctx.TallySheet;
  const SILK = fs.readFileSync(path.join(WEB, 'examples', 'silkworm-diets.csv'), 'utf8'), two = SILK.trim().split(/\r?\n/).filter(l => !/,Pellet,/.test(l)).join('\n');
  for (const [id, csv, key] of [['student', two, "Student's t-test"], ['logwelch', two, 'ratio'], ['anova', SILK, 'Tukey-Kramer'], ['logwelchanova', SILK, "Welch's ANOVA on log values"]]) {
    const k = csv === SILK ? 3 : 2, t = X.exampleMeta(ctx.TallyData.tableFromText(csv, 'Silkworm diets'), 'silkdiets'), AT = '2026-11-29T10:00:00.000Z';
    const p = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets', example: 'silkdiets', plan: { answers: {}, sealed: null },
      result: { ok: true, at: AT, planned: { id, test: id, alpha: 0.05, pairs: k === 2 ? 1 : 3, control: '' }, primary: { test: id, result: { ok: true } } } };
    const inp = await R.compute(t, p, A, ctx.TallyEngineAdapter, X);
    assert.ok(!inp.reason, id + ': ' + inp.reason);
    const d = { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) };
    const screen = JSON.stringify(plain([R.reportView(d), R.siView(d)])), a4 = JSON.stringify(plain([R.a4Blocks(d, 'report', p), R.a4Blocks(d, 'si', p)]));
    const word = JSON.stringify(plain([await R.wordBlocks(d, 'report', p), await R.wordBlocks(d, 'si', p)]));
    for (const [where, s] of [['screen', screen], ['A4', a4], ['Word', word], ['copy', R.copyText(d, 'report') + R.copyText(d, 'si')]]) {
      assert.ok(s.includes(key), id + ' ' + where);
      assert.ok(!s.includes('has no wording yet'), id + ' ' + where);
    }
  }
});
