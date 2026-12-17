// Job report-routes (6 Dec 2026; Daniel 5 Dec, no dead ends): the Report page and the Word file are written for the two routes jobs 3a and
// E2 left refused: one rate per unit then the test (job dead-paths-3a: rates in the measure's unit per time unit, log rates as a relative
// percentage change), and a share of yes per holder by route B (job dead-paths-e2: the GEE logistic model, families/clusteredyn.js reportDoc).
// Each report says the Result page's words and numbers; every number equals the existing references (tests/dead-paths-3a-refs.json,
// tests/dead-paths-e2-refs.json: numpy, SciPy, statsmodels). The two-way figure's layout previews on holder shares use the share axis.
// Run from tally/: node --test tests/report-routes.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { facts } from '../tools/session-tester/test/grid.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
const REF3 = JSON.parse(fs.readFileSync(path.join(here, 'dead-paths-3a-refs.json'), 'utf8'));
const REF2 = JSON.parse(fs.readFileSync(path.join(here, 'dead-paths-e2-refs.json'), 'utf8'));

/* the chooser and the plan as the Plan page runs them (as tests/dead-paths-3a.test.mjs) */
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
const FAMILIES = ['registry.js', ...fs.readdirSync(web('families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'source/web/stats.js', 'source/web/data.js', 'source/web/sheet.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const QF = fs.readFileSync(web('qflow.js'), 'utf8'), at = QF.indexOf('const chosen = ch => ({'), end = QF.indexOf('\n  });', at);
const chosen = vm.runInContext('(() => { const chosen = ' + QF.slice(at + 'const chosen = '.length, end + 5).replace(/;\s*$/, '') + '; return chosen; })()', ctx);

/* the hand-over, the engine, the report and the Word file as the Report page runs them; the figure code for Figure 1 */
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'handover.js', 'several.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
globalThis.TallyPlan = ctx.TallyPlan;   /* the plan's own test and route (plan.js analysis), as on the page */
const Adapter = require(web('engine-adapter.js')), H = globalThis.TallyHandover, W = require(web('report-writer.js')), Report = require(web('report-page.js')), Docx = require(web('report-docx.js'));
const FamR = require(web('families/registry.js'));
const A = await load();
globalThis.TallyEngineA = A;
globalThis.TALLY_FIGURE_PRESET = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
globalThis.TallyFigures.make.preset = globalThis.TALLY_FIGURE_PRESET;
globalThis.TallyReport.raster = async () => new Uint8Array([137, 80, 78, 71]);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);
const flat = x => String(x).replace(/\s+/g, ' ');
const says = (text, s, what) => assert.ok(flat(text).includes(flat(s)), `${what} should hold "${s}": ${flat(text).slice(0, 1200)}`);
const num = (v, d) => { const t = v.toFixed(d); return (/^-0\.?0*$/.test(t) ? t.slice(1) : t).replace('-', '−'); };
const colsOf = o => Object.keys(o).map(name => ({ name, cells: o[name] }));
const tableOf = (cols, roles, sheet) => ({ name: 't', rows: cols[0].cells.length, cols, meta: { marks: {}, cols: cols.map(x => ({ unit: (/\(([^)]*)\)\s*$/.exec(x.name) || ['', ''])[1] })), labels: { cols: roles, sheet } } });
const projectOf = (name, c, groups, ran, control, more) => ({ id: 'p', name, title: name, example: null, plan: { answers: Object.assign({ flow: { rows: { work: [], question: [], groups: [] }, choice: c }, groups }, more), sealed: null },
  result: { ok: true, at: '2026-12-06T10:00:00.000Z', planned: { id: c.id, control: control || '' }, primary: { test: ran } } });
/* the report, the supplementary information and both Word files, as the Report page makes them (report-page.js docs, word) */
async function written(t, p) {
  const c = await Report.compute(t, p, A, Adapter, globalThis.TallySheet);
  assert.equal(c.reason, undefined, String(c.reason));
  const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const wr = await Report.wordBlocks(d, 'report', p), ws = await Report.wordBlocks(d, 'si', p);
  for (const b of [wr, ws]) assert.ok(Docx.build(b, { title: p.name }).length > 1000, 'the Word file is made');
  /* the Word blocks' words: an italic P is a run of its own */
  const plainW = b => JSON.stringify(b).replace(/",\{"text":"([^"]*)","italic":true\},"/g, '$1');
  return { c, d, R: W.text(d.report), S: W.text(d.si), word: plainW(wr), wordSi: plainW(ws), wr };
}
const pr0 = w => w.c.results[w.c.plan.measures[0].key].primary.result;

/* ---- one rate per unit (the data of tests/dead-paths-3a.test.mjs E3) ---- */
const ANS = { kind: 'number', amounts: 'one', sexQ: 'yes', second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', cross: 'no', several: false, again: 'nd', recognisable: 'nd' };
const E3_ANS = { when: 'daily', course: 'speed', sexQ: undefined };
const answers = o => facts(Object.assign({}, ANS, o));
function e3Data() {
  const o = { Fly: [], Group: [], Day: [], 'Mass (mg)': [] };
  for (let g = 0; g < 2; g++) for (let f = 0; f < 10; f++) {
    const id = 'F' + (g * 10 + f + 1), days = id === 'F3' ? [0] : id === 'F7' ? [0, 6] : id === 'F12' ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
    for (const d of days) { o.Fly.push(id); o.Group.push(['Control', 'Drug'][g]); o.Day.push(String(d));
      o['Mass (mg)'].push(String(Math.round((5 + 0.1 * f + (0.30 + 0.12 * g + 0.02 * ((f * 7 + g) % 5)) * d + ((f * 3 + d * 5 + g) % 7) * 0.05) * 1e4) / 1e4)); }
  }
  return o;
}
function e3twData() {
  const o = { Vial: [], Fly: [], Group: [], Sex: [], Day: [], 'Mass (mg)': [] };
  for (let g = 0; g < 2; g++) for (let s = 0; s < 2; s++) for (let v = 0; v < 3; v++) for (let i = 0; i < 3; i++) for (const d of [0, 2, 4]) {
    const vial = 'V' + (g * 6 + s * 3 + v + 1);
    o.Vial.push(vial); o.Fly.push(`${vial}-${i + 1}`); o.Group.push(['Control', 'Drug'][g]); o.Sex.push(['Female', 'Male'][s]); o.Day.push(String(d));
    o['Mass (mg)'].push(String(Math.round((5 + 0.2 * i + (0.3 + 0.1 * g + 0.05 * s + 0.08 * g * s + 0.01 * ((v * 5 + i * 3 + g + s) % 7)) * d + ((v * 3 + i * 5 + d * 7 + g + 2 * s) % 6) * 0.04) * 1e4) / 1e4));
  }
  return o;
}
const E3_ROLES = [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure' }], E3_SHEET = { layout: 'long', differs: 'given', together: false };
const e3Choice = log => Object.assign({}, chosen(ctx.TrialChoice.choose(answers(E3_ANS))), log ? { log: true, name: 'One rate per fly (the slope of its log readings over time), then Welch\'s t test' } : {});
const e3Report = log => { const c = e3Choice(log); return written(tableOf(colsOf(e3Data()), E3_ROLES, E3_SHEET), projectOf('Rates', c, ['Control', 'Drug'], 'welch')); };

test('E3 rates: the report and Word file compare the rates in mg per day, count 78 readings giving 19 rates, name F3 left out; numbers equal numpy and SciPy', async () => {
  const w = await e3Report(false), pr = pr0(w), e = REF3.e3;
  near(pr.test.value, e.t, 1e-8, 't'); near(pr.test.p, e.p, 1e-12, 'P'); near(pr.effect.estimate, e.diff, 1e-10, 'difference'); near(pr.effect.ci[0], e.ci[0], 1e-8, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-8, 'CI high');
  assert.deepEqual(w.c.results[w.c.plan.measures[0].key].input.groups.map(g => g.values.length), e.n);
  assert.deepEqual([w.c.plan.measures[0].name, w.c.plan.measures[0].unit, w.c.data.entered], ['Mass rate', 'mg per day', 20]);
  const diff = `${num(e.diff, 3)} (${num(e.ci[0], 3)} to ${num(e.ci[1], 3)})`;   /* 3 significant figures of the typical rate (0.4 mg per day) */
  assert.equal(diff, '0.126 (0.098 to 0.154)');
  for (const [text, what] of [[w.R, 'report'], [w.word, 'Word file']]) {
    says(text, 'Twenty units (F1 to F20) were entered; 19 were analysed, 9 to 10 in each of 2 groups: Control and Drug. Seventy-eight readings over time gave 19 rates, one per unit: the slope of a straight line through its readings. One unit left out: fewer than 2 distinct times.', what);
    assert.doesNotMatch(text, /Twenty units \(F1 to F20\) were studied/, what);
    says(text, 'Mass rate (mg per day)', what); says(text, 'Difference (mg per day)', what); says(text, diff, what);
    says(text, 'Mass rate was analysed with Welch\'s t-test', what);
    assert.doesNotMatch(text, /Mass \(mg\)\\n|Difference \(mg\)/, what + ': never the measure\'s own unit for the rate');
  }
  says(w.S, 'F3 (Control): left out entirely, because fewer than 2 distinct times', 'supplementary information');
  says(w.S, 'Units: 20 entered (F1 to F20); 19 analysed, 9 to 10 per group', 'supplementary information');
  says(w.wordSi, '20 entered (F1 to F20); 19 analysed, 9 to 10 per group', 'Word supplementary information');
  assert.match(W.text(w.d.si.table.title), /^Table S1\. The 79 readings of the 20 units: mass\.$/);
  assert.deepEqual(w.d.si.table.columns, ['Fly', 'Group', 'Day', 'Mass (mg)']);
  says(w.wordSi, 'F3 (Control): left out entirely', 'Word supplementary information');
});

test('E3 log rates: the report and Word file give the difference of log slopes as a relative percentage per day with its 95% CI, equal 100(e^x - 1) of SciPy\'s', async () => {
  const w = await e3Report(true), pr = pr0(w), e = REF3.e3log;
  near(pr.test.value, e.t, 1e-8, 't'); near(pr.test.p, e.p, 1e-12, 'P'); near(pr.effect.estimate, e.diff, 1e-12, 'difference of log slopes'); near(pr.effect.ci[0], e.ci[0], 1e-10, 'CI low');
  const line = `Drug against Control: each day's multiplying factor was ${e.pct[0].toPrecision(3)}% higher (ratio ${(1 + e.pct[0] / 100).toFixed(4)}; 95% CI ${(1 + e.pct[1] / 100).toFixed(4)} to ${(1 + e.pct[2] / 100).toFixed(4)}).`;
  assert.equal(line, 'Drug against Control: each day\'s multiplying factor was 1.59% higher (ratio 1.0159; 95% CI 1.0121 to 1.0198).');
  says(w.R, 'Drug minus Control is the difference between the two means; it shows the size and direction of the effect. ' + line, 'report: the ratio after the difference sentence');
  for (const [text, what] of [[w.R, 'report'], [w.word, 'Word file']]) {
    says(text, line, what);
    says(text, 'The slopes are of log values: a rate b is a change of 100(e^b − 1)% per day.', what);
    says(text, 'Mass rate (log units per day)', what);
    /* 3 significant figures of the typical rate (handover.js rate.decimals): the estimate and both limits read apart */
    says(text, `Drug minus Control | ${num(e.diff, 4)} (${num(e.ci[0], 4)} to ${num(e.ci[1], 4)})`.replace(/ \| /, what === 'report' ? ' | ' : '","'), what);
  }
  assert.equal(`${num(e.diff, 4)} (${num(e.ci[0], 4)} to ${num(e.ci[1], 4)})`, '0.0158 (0.0120 to 0.0196)');
});

test('E3 two-way ANOVA on vial means of the rates: the report and Word file count 12 vials, 108 readings giving 36 rates; F and P equal statsmodels Type III', async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(Object.assign({}, E3_ANS, { sexQ: 'yes', unit: 'shared' }))));
  assert.deepEqual([c.id, c.slope], ['twoway', true]);
  const roles = [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'date' }, { role: 'measure' }];
  const w = await written(tableOf(colsOf(e3twData()), roles, { layout: 'long', differs: 'given', together: true, reached: 'holder' }), projectOf('Rates', c, ['Control', 'Drug'], 'twoway'));
  const pr = pr0(w), e = REF3.e3tw;
  assert.equal(pr.test.residualDf, e.residualDf);
  for (const r of pr.test.rows) { near(r.F, e.rows[r.term].F, 1e-6, r.term + ' F'); near(r.p, e.rows[r.term].p, 1e-12, r.term + ' P'); }
  assert.deepEqual(w.c.plan.nested && [w.c.plan.nested.rows, w.c.plan.nested.holders], [36, 12]);
  for (const [text, what] of [[w.R, 'report'], [w.word, 'Word file']]) {
    says(text, 'In total, 108 readings over time gave 36 rates, one per fly: the slope of a straight line through its readings. The 36 flies shared 12 vials.', what);
    says(text, `group × sex interaction: F(1, 8) = ${num(e.rows['factor:by'].F, 1)}`, what);
    says(text, 'Mass rate (mg per day)', what);
  }
  says(w.R, 'n = 3 vials per combination', 'report figure legend');
  says(w.S, 'Independence: The flies in one vial are not independent of each other, so each vial was averaged and counted once', 'supplementary information');
  assert.match(W.text(w.d.si.table.title), /^Table S1\. The 108 readings of the 36 flies in the 12 vials: mass\.$/);
  assert.deepEqual(w.d.si.table.columns, ['Fly', 'Vial', 'Group', 'Sex', 'Day', 'Mass (mg)'], 'the second question is in Table S1');
  assert.deepEqual(w.d.si.table.rows[0], ['V1-1', 'V1', 'Control', 'Female', '0', '5.00']);
});

/* ---- a share of yes per holder, route B (the data of tests/dead-paths-e2.test.mjs) ---- */
const POOLED = { differs: 'yes', kind: 'yesno', amounts: 'one', second: 'no', when: 'end', cross: 'no', unsure: [], positive: true, sexApart: true, blocks: [], tied: [], lines: null,
  words: { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' }, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' },
  reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '', again: 'nd', recognisable: 'nd', holders: { shared: false }, several: null,
  rowUnit: { kind: 'pool', one: 'pool', many: 'pools', perSide: 20, label: 'one value per pool', pooled: true, mixedSex: false, m: 10, U: 40 } };
const CASES = { welch: { facts: POOLED, groups: ['Control', 'Drug'], ref: 'welch' }, additive: { facts: Object.assign({}, POOLED, { sexQ: 'allow', lines: { count: 2, q: 'allow' } }), groups: ['Control', 'Drug'], ref: 'additive', blocks: ['sex', 'genotype'] },
  pairs: { facts: Object.assign({}, POOLED, { amounts: 'others' }), groups: ['Control', 'Low', 'High'], ref: 'welchanova' } };
function poolSheet(k) {
  const d = REF2[CASES[k].ref].data, bl = CASES[k].blocks || [], names = ['Pool', 'Fly', 'Group', ...bl.map(b => b === 'sex' ? 'Sex' : 'Genotype'), 'Climbed'];
  const cols = names.map(n => ({ name: n, cells: [] }));
  d.y.forEach((y, i) => { const row = [d.vial[i], d.fly[i], d.group[i], ...bl.map(b => d[b][i]), y ? 'yes' : 'no']; row.forEach((v, j) => cols[j].cells.push(String(v))); });
  const roles = [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, ...bl.map(() => ({ role: 'kind', compare: 'allow' })), { role: 'measure', sort: 'yesno' }];
  return tableOf(cols, roles, { layout: 'long', differs: 'given', together: true, reached: 'holder' });
}
const e2Report = (k, more) => { const ch = ctx.TrialChoice.choose(CASES[k].facts); assert.equal(ch.summary, 'share'); return written(poolSheet(k), projectOf('Pools', chosen(ch), CASES[k].groups, 'clustered', '', more)); };
const ratio = v => (v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
for (const k of ['welch', 'additive', 'pairs']) {
  test(`route B ${k}: the report and Word file give the GEE logistic model's odds ratios with 95% CI, G, df${k === 'pairs' ? ', Holm' : ''} and the method, as the Result page; numbers equal statsmodels`, async () => {
    const w = await e2Report(k), pr = pr0(w), e = REF2[CASES[k].ref];
    assert.equal(w.c.results[w.c.plan.measures[0].key].primary.test, 'clustered');
    assert.deepEqual([pr.model.G, pr.model.df], [e.G, e.df]);
    const pairs = k === 'pairs' ? e.allPairs.map(q => ({ of: q.of, OR: q.OR, ci: q.ci, p: q.pHolm })) : e.OR.map((v, j) => ({ of: [j + 1, 0], OR: v, ci: e.ci[j], p: e.P[j] }));
    const got = pr.effect.pairs || [Object.assign({}, pr.effect, { p: pr.test.p })];
    assert.equal(got.length, pairs.length);
    got.forEach((q, j) => { assert.deepEqual(q.of, pairs[j].of); near(q.estimate, pairs[j].OR, 1e-8, 'odds ratio'); near(q.ci[0], pairs[j].ci[0], 1e-8, 'CI low'); near(q.ci[1], pairs[j].ci[1], 1e-8, 'CI high'); near(k === 'pairs' ? q.pHolm : q.p, pairs[j].p, 1e-8, 'P'); });
    const names = CASES[k].groups;
    /* job share-figure-build: the report reuses the Result page's rewritten paragraph (the model's estimated shares in %, the odds ratio, P);
       the full method and the cautions are in the supplementary information */
    const pc = v => Math.round(100 * v) + '%';
    for (const [text, what] of [[w.R, 'report'], [w.word, 'Word file']]) {
      says(text, 'Climbed was analysed with a GEE logistic model with the pool as the cluster', what);
      if (k === 'pairs') { says(text, `an estimated ${names.map((n, i) => `${pc(e.marginal[i])} in ${n}`).slice(0, -1).join(', ')} and ${pc(e.marginal[2])} in ${names[2]}`, what);
        pairs.forEach(q => says(text, `${names[q.of[0]]} against ${names[q.of[1]]} ${ratio(q.OR)} (95% CI ${ratio(q.ci[0])} to ${ratio(q.ci[1])}; P = `, what)); }
      else says(text, `was higher in the Drug group than in the Control group${k === 'additive' ? ', allowing for sex and genotype' : ''}: an estimated ${pc(e.marginal[1])} against ${pc(e.marginal[0])}. The odds were ${ratio(pairs[0].OR)} times as high (95% CI ${ratio(pairs[0].ci[0])} to ${ratio(pairs[0].ci[1])}; P = `, what);
    }
    for (const [text, what] of [[w.S, 'supplementary information'], [w.wordSi, 'Word supplementary information']]) {
      says(text, `GEE logistic model with the pool as the cluster (exchangeable, Mancl-DeRouen variance; ${e.G} pools, t on ${e.df} degrees of freedom)`, what);
      says(text, 'The robust variance can be conservative with few pools of equal size', what);
      if (k === 'additive') says(text, 'allowing for sex and genotype (main effects, no interaction)', what);
    }
    if (k !== 'pairs') says(w.S, `t(${e.df}) = ${num(e.t[0], 2)}`, 'supplementary information');
    assert.doesNotMatch(w.R + w.S, /no wording yet|not been run|How the units were housed/);
    /* Table S1: every column the model used, so the deposited data reproduce the analysis (the things allowed for too) */
    assert.deepEqual(w.d.si.table.columns, ['Fly', 'Pool', 'Group', ...(k === 'additive' ? ['Sex', 'Genotype'] : []), 'Climbed']);
    says(w.wordSi, k === 'additive' ? '"Sex","Genotype"' : '"Pool","Group","Climbed"', 'Word Table S1');
    says(w.S, `Independence: The units in one pool are not independent of each other, so the model takes the pool as the cluster: ${e.G} pools`, 'supplementary information');
    /* Figure 1: the family's own drawing (each pool's share and each group's), in the report and the Word file */
    const f = Report.figure1(w.d, 183);
    assert.equal(f.ok, true, String(f.reason)); assert.match(f.svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="[\d.]+mm" height="[\d.]+mm"/);
    assert.ok(w.wr.some(b => b.kind === 'figure'), 'the Word file has Figure 1');
    says(w.R, `Share of units that climbed (%) in each pool (n = ${e.G / names.length} pools a group`, 'figure legend'); says(w.R, 'Bar: estimated share (model).', 'figure legend');
  });
}

/* ---- the two-way figure's layout previews on holder shares (route A): the share axis and title, as Figure 1 ---- */
test('route A two-way on pool shares: every layout preview is on the share axis (0 to 1, never above) and titled with the share', async () => {
  const ch = ctx.TrialChoice.choose(Object.assign({}, POOLED, { sexQ: 'yes' })), c = chosen(ch);
  assert.deepEqual([ch.id, ch.summary], ['twoway', 'share']);
  const d = REF2.twoway.data, cols = ['Pool', 'Fly', 'Group', 'Sex', 'Climbed'].map(n => ({ name: n, cells: [] }));
  d.y.forEach((y, i) => [d.pool[i], d.fly[i], d.group[i], d.sex[i], y ? 'yes' : 'no'].forEach((v, j) => cols[j].cells.push(String(v))));
  const labels = { cols: [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } };
  const b = H.build({ cols, labels: H.withSecond(labels, { labels }), chosen: c, options: { order: ['Control', 'Drug'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.ok(b.notes.some(n => n.code === 'values_are_holder_shares'));
  const x = await Adapter.run(A, b);
  const p = { plan: { answers: { org: 'fly' } }, figures: {}, result: { data: { groups: x.input.groups, measure: 'Climbed', measureCol: 'Climbed', unitShort: '', groupCol: 'Group' }, primary: x.primary, means: x.means, handover: { notes: b.notes } } };
  const L = FamR.of('twoway').looks(p, { tr: (s, v) => globalThis.TALLY_T.tr(s, v), PL: () => ctx.TallyPlan });
  assert.equal(L.list.length, 3);
  for (const it of L.list) {
    const ticks = [...it.svg.matchAll(/text-anchor="end" font-size="17" fill="[^"]+">([^<]+)<\/text>/g)].map(m => Number(m[1]));
    assert.ok(ticks.length >= 2 && Math.max(...ticks) <= 1 && Math.min(...ticks) >= 0, `${it.id}: ticks ${ticks}`);
    assert.match(it.svg, /aria-label="Share of \w+ that climbed"/, it.id);
  }
});

/* ---- plurals (manager, 6 Dec 2026: the screenshot read "flys"): plan.js subj gives every plural through sheet.js plural ---- */
test('a subject word "fly" reads "flies" in the report and the Word file (Methods, Results, Figure 1 legend), never "flys"', async () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.TallyPlan.subj({ org: 'fly' }))), { one: 'fly', many: 'flies' });
  assert.equal(ctx.TallyPlan.subj({ subject: 'fly' }).many, 'flies');
  const w = await e2Report('welch', { org: 'fly' });
  for (const [text, what] of [[w.R, 'report'], [w.word, 'Word file']]) {
    says(text, 'Eighty-nine flies (C1-1 to D10-4) were studied', what);
    says(text, 'The share of flies that climbed was higher in the Drug group than in the Control group', what);
    says(text, 'Control 46 flies, Drug 43 flies', what);
    assert.doesNotMatch(text, /flys/, what);
  }
  assert.doesNotMatch(w.S + w.wordSi, /flys/);
  /* the table heads the rows with the subject word, as Methods says n is the pools */
  const t1 = w.d.report.sections.find(x => x.id === 'results').tables[0];
  assert.deepEqual(t1.columns, ['Group', 'Flies', 'Pools', 'Climbed (%)']);
  says(w.word, '"Group","Flies","Pools"', 'Word Table 1');
});

/* ---- the Result page shows a log rate with the same places (3 significant figures of the typical rate) ---- */
import { chromium, openResult } from './wire-three-page.mjs';
test('page E3 log rates: the Result page gives the difference of log slopes as 0.0158 (0.0120 to 0.0196), never 0.02 (0.01 to 0.02)', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch();
  try {
    const r = await openResult(b, { id: 'welch', order: ['Control', 'Drug'], cols: colsOf(e3Data()), roles: E3_ROLES, sheet: E3_SHEET, choice: e3Choice(true) });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    says(r.after, 'mean difference, Drug minus Control: 0.0158 log units per day, 95% CI 0.0120 to 0.0196', 'Result page');
    assert.doesNotMatch(r.after, /0\.02 log units per day \(95% CI 0\.01 to 0\.02\)/);
  } finally { await b.close(); }
});

/* ---- falling values (science review, 6 Dec 2026): mass lost each day, Drug losing it more slowly. The words say Drug's daily factor is higher,
   which is true (Drug keeps more of its mass each day), never "faster" from the sign; the same words on the report, Word and several results ---- */
function fallingData() {
  const o = { Fly: [], Group: [], Day: [], 'Mass (mg)': [] };
  for (let g = 0; g < 2; g++) for (let f = 0; f < 8; f++) for (const d of [0, 2, 4, 6]) {
    o.Fly.push('F' + (g * 8 + f + 1)); o.Group.push(['Control', 'Drug'][g]); o.Day.push(String(d));
    o['Mass (mg)'].push((10 * Math.exp((g ? -0.054 : -0.083) * d + 0.004 * (((f * 5 + d * 3 + g) % 7) - 3))).toFixed(4));
  }
  return o;
}
test('falling log rates: Drug losing mass more slowly reads "each day\'s multiplying factor was ...% higher" with the ratio of the daily factors; true by the slopes', async () => {
  const o = fallingData(), c = e3Choice(true);
  const w = await written(tableOf(colsOf(o), E3_ROLES, E3_SHEET), projectOf('Falling', c, ['Control', 'Drug'], 'welch'));
  /* the meaning, from the data alone: each fly's least-squares slope of log mass; Drug's daily factor e^slope is the higher (it keeps more each day) */
  const slope = id => { const r = o.Fly.map((x, i) => i).filter(i => o.Fly[i] === id), t = r.map(i => +o.Day[i]), y = r.map(i => Math.log(+o['Mass (mg)'][i])), tm = t.reduce((a, b) => a + b) / t.length, ym = y.reduce((a, b) => a + b) / y.length;
    return t.reduce((a, x, i) => a + (x - tm) * (y[i] - ym), 0) / t.reduce((a, x) => a + (x - tm) ** 2, 0); };
  const mean = g => { const ids = [...new Set(o.Fly.filter((_, i) => o.Group[i] === g))]; return ids.map(slope).reduce((a, b) => a + b) / ids.length; };
  const mc = mean('Control'), md = mean('Drug');
  assert.ok(mc < 0 && md < 0 && Math.exp(md) > Math.exp(mc), 'both lose mass; Drug keeps more each day');
  const pr = pr0(w); near(pr.effect.estimate, md - mc, 1e-10, 'difference of log slopes');
  const ratio = Math.exp(md - mc), pct = 100 * (ratio - 1);
  const line = `Drug against Control: each day's multiplying factor was ${pct.toPrecision(3)}% higher (ratio ${ratio.toFixed(4)};`;
  for (const [text, what] of [[w.R, 'report'], [w.word, 'Word file']]) { says(text, line, what); assert.doesNotMatch(text, /faster|slower/, what); }
  const S = globalThis.TallySeveral, tr = (s, v) => globalThis.TALLY_T.tr(s, v);
  const rec = S.combine('holm', [{ role: 'main', name: 'Mass', test: 'Welch', pr, measure: 'Mass (log units per day)' }]);
  says(S.words(rec, tr, String).rows[0][2], `each day's multiplying factor was ${pct.toPrecision(3)}% higher (ratio ${ratio.toFixed(4)};`, 'several results row');
});

/* ---- every rate keeps 3 significant figures (science review): readings typed to 2 places, slopes near 0.03 and 0.06 mg per day ---- */
function slowData() {
  const o = { Fly: [], Group: [], Day: [], 'Mass (mg)': [] };
  for (let g = 0; g < 2; g++) for (let f = 0; f < 8; f++) for (const d of [0, 2, 4, 6, 8]) {
    o.Fly.push('F' + (g * 8 + f + 1)); o.Group.push(['Control', 'Drug'][g]); o.Day.push(String(d));
    o['Mass (mg)'].push((5 + 0.1 * f + (g ? 0.06 : 0.03) * d + 0.01 * (((f * 3 + d + g) % 5) - 2)).toFixed(2));
  }
  return o;
}
test('linear rates near 0.03 and 0.06 mg per day from readings to 2 places: 4 places on the report, Word and Result page data, never 0.03 (0.03 to 0.03)', async () => {
  const c = e3Choice(false), o = slowData(), cols = colsOf(o);
  const b = H.build({ cols, labels: { cols: E3_ROLES, sheet: E3_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.rate.decimals, 4);
  const w = await written(tableOf(cols, E3_ROLES, E3_SHEET), projectOf('Slow', c, ['Control', 'Drug'], 'welch'));
  assert.equal(w.c.plan.measures[0].decimals, 4);
  const pr = pr0(w), m = pr.groups.map(g => g.mean), e = pr.effect;
  const means = pr.groups.map(g => `${g.name} | 8 | ${num(g.mean, 4)} (`), diff = `${num(e.estimate, 4)} (${num(e.ci[0], 4)} to ${num(e.ci[1], 4)})`;
  assert.ok(Math.abs(m[0] - 0.03) < 0.005 && Math.abs(m[1] - 0.06) < 0.005, String(m));
  for (const [text, what] of [[w.R, 'report'], [w.word.replace(/","/g, ' | '), 'Word file']]) { for (const x of means) says(text, x, what); says(text, diff, what); }
  assert.doesNotMatch(w.R, /0\.03 \(0\.03 to 0\.03\)|0\.06 \(0\.06 to 0\.06\)/);
  /* the supplementary information's SDs and differences with the same places */
  says(w.S, `Mean difference, Drug minus Control: ${num(e.estimate, 4)}, 95% CI ${num(e.ci[0], 4)} to ${num(e.ci[1], 4)}`, 'supplementary information');
});
test('log-rate words: small percentages keep 3 significant figures, never "-0.00%"; no change reads "the same"', () => {
  const S = globalThis.TallySeveral, tr = (s, v) => globalThis.TALLY_T.tr(s, v);
  assert.equal(S.rateWords({ of: ['B', 'A'], estimate: Math.log(1 - 0.0000123), ci: [Math.log(0.99), Math.log(1.01)] }, 'day', tr), 'B against A: each day\'s multiplying factor was 0.00123% lower (ratio 0.999988; 95% CI 0.990000 to 1.010000)');
  assert.equal(S.rateWords({ of: ['B', 'A'], estimate: 0, ci: [-0.01, 0.01] }, 'day', tr), 'B against A: each day\'s multiplying factor was the same (ratio 1.0000; 95% CI 0.9900 to 1.0101)');
  for (const x of [-1e-9, -0.00004, 0.00004]) assert.doesNotMatch(S.rateWords({ estimate: x, ci: [x - 0.01, x + 0.01] }, 'day', tr), /-0\.00%|−0\.00%/);
});
