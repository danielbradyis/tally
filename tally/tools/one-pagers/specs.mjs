// The one-pager examples: which real rows, how they are laid out for Tally, and the citation. Real rows only, taken by a fixed
// rule from the stored open data (test-samples/datasets/ and source/web/examples/); nothing is made up. MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { TALLY, WEB, readCsv, csvText } from './lib.mjs';

const DS = path.join(TALLY, 'test-samples', 'datasets');
const ds = (f, d = ',') => readCsv(fs.readFileSync(path.join(DS, f), 'utf8'), d);
const web = f => fs.readFileSync(path.join(WEB, 'examples', f), 'utf8');
const num = v => { const x = String(v).trim().replace(',', '.'); return x === '' || x === 'NA' || x === '.' || !Number.isFinite(+x) ? null : +x; };
const every = (rows, n, max) => rows.filter((_, i) => i % n === 0).slice(0, max);
const first = (rows, keyf, n) => { const seen = {}; return rows.filter(r => { const k = keyf(r); seen[k] = (seen[k] || 0) + 1; return seen[k] <= n; }); };
/* a field example: its stored CSV, the columns kept (by position) and the title row of those columns (field-examples.json) */
const FIELD = JSON.parse(fs.readFileSync(path.join(WEB, 'examples', 'field-examples.json'), 'utf8'));
function field(id, keep) {
  const e = FIELD.find(x => x.id === id), rows = readCsv(web(e.file)), names = Object.keys(rows[0]);
  const idx = keep || names.map((_, i) => i);
  return { ex: e, csv: csvText(idx.map(i => names[i]), rows.map(r => idx.map(i => r[names[i]]))), meta: idx.map(i => e.cols[i]), rows };
}
const ID = { role: 'id' }, GIVEN = { role: 'given' }, M = (unit, extra) => Object.assign({ role: 'measure', unit }, extra);
const LONG = { layout: 'long', differs: 'what', together: false };

const SRC = {
  nhanes: 'NHANES 1999 to 2006 (US National Center for Health Statistics), 5,000-person sample. Patel et al. 2016, Zenodo 4998455.',
  popesco: 'Popesco et al., J Neurophysiol 136:94 (2026). Zenodo 20510676. CC BY 4.0; a subset of the data set.',
};

export const SPECS = {};
const add = (id, o) => { SPECS[id] = Object.assign({ id }, o); };

/* ---- the field examples (source/web/examples), as stored ---- */
{ const f = field('fieldpeople', [0, 2, 3]);
  const base = { csv: f.csv, meta: f.meta, source: f.ex.source, licence: 'CC0', rows: 'Every 40th adult (20 years or older) with a systolic reading in the 5,000-person sample, the first 40 (tools/build-field-examples.mjs).' };
  for (const id of ['welch', 'student'])
    add(id, Object.assign({}, base, { title: 'Systolic blood pressure of women and men', question: 'Does systolic blood pressure differ between women and men?', spec: { id, csv: f.csv, meta: f.meta, answers: { org: 'person', measure: 'Systolic pressure', groups: ['female', 'male'] } } }));
}

{ const f = field('fieldmice');
  add('pearson', { title: 'Tibia length and calf muscle weight in mice', question: 'Do mice with a longer tibia have a heavier gastrocnemius muscle?', source: f.ex.source, licence: 'CC0', rows: 'Males not flagged discard or mixup with both values, every 25th, the first 40 (tools/build-field-examples.mjs).',
    spec: { id: 'pearson', csv: f.csv, meta: f.meta, answers: { org: 'mouse', measure: 'Gastrocnemius weight' } } }); }
{ const f = field('fieldpeople', [0, 1, 3]);
  add('spearman', { title: 'Age and systolic blood pressure in adults', question: 'Does systolic blood pressure rise with age?', source: f.ex.source, licence: 'CC0', rows: 'Every 40th adult with a systolic reading, the first 40 (tools/build-field-examples.mjs).',
    spec: { id: 'spearman', csv: f.csv, meta: f.meta, answers: { org: 'person', measure: 'Systolic pressure' } } }); }
{ const f = field('fieldsport');
  for (const id of ['pairedt', 'logpairedt'])
    add(id, { title: 'Muscle force with caffeine and with placebo', question: f.ex.question, source: f.ex.source + ' A subset of the data set.', licence: 'CC BY 4.0', rows: 'The data set does not state the unit of force. Maximal voluntary contraction at the post time point, caffeine and placebo, one row per person and substance (tools/build-field-examples.mjs).',
      spec: { id, csv: f.csv, meta: f.meta, answers: Object.assign({}, f.ex.answers, { org: 'person' }) } }); }
{ const f = field('fieldflies');
  for (const id of ['twoway', 'logtwoway'])
    add(id, { title: 'Lifespan of fruit flies by sex and diet', question: f.ex.question, source: f.ex.source, licence: 'CC0', rows: 'Control lineage, the first 10 flies per sex and own diet (tools/build-field-examples.mjs).',
      spec: { id, csv: f.csv, meta: f.meta, answers: { org: 'fly', measure: 'Age at death', flow: { rows: {}, choice: { id, k: 2, factors: 'two' } } } } });
}
{ const raw = ds('dgrp/drosophila-dgrp-diet-lifespan.csv').filter((_, i) => i % 20 === 0);
  add('kaplanmeier', { title: 'Lifespan of fruit flies on a control or a restricted diet', question: 'Do flies on a restricted diet die at a different age from flies on the control diet? Some flies were removed or lost before they died.', source: 'Chen et al. (2025), The role of genetic variation in shaping phenotypic responses to diet in aging Drosophila melanogaster, Dryad doi:10.5061/dryad.0zpc8679m. CC0 1.0.', licence: 'CC0',
    rows: 'Every 20th fly of the file (99 inbred lines, three flasks per line and diet), 2,188 flies; "Died" is no for a fly removed or lost before death (censored). Curves are close until about day 20, then the restricted diet falls faster. Flies in the same flask share conditions, so the P value is optimistic.',
    spec: { id: 'kaplanmeier', csv: csvText(['Fly', 'Diet', 'Age (days)', 'Died'], raw.map((r, i) => ['F' + String(i + 1).padStart(4, '0'), r.diet === 'c' ? 'control' : 'restricted', r.age, r.event === '1' ? 'yes' : 'no'])),
      meta: [{ what: 'one fly', holds: 'Animal code' }, { what: 'diet', holds: 'Group' }, { what: 'age at death or removal', holds: 'Measurement', unit: 'day (d)' }, { what: 'died', holds: '' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, M('d', { sort: 'time' }), { role: 'event' }] }, answers: { org: 'fly', measure: 'Age', groups: ['control', 'restricted'] } } }); }
{ const f = field('fieldpeople', [0, 3]);
  for (const id of ['onesample', 'wilcoxon1'])
    add(id, { title: 'Systolic blood pressure against 120 mmHg', question: 'Is the average systolic blood pressure of adults different from 120 mmHg, the upper limit of a normal reading?', source: f.ex.source + ' The 120 mmHg limit: Whelton et al., 2017 ACC/AHA guideline for high blood pressure in adults, Hypertension 71:e13 (2018).', licence: 'CC0', rows: 'Every 40th adult with a systolic reading, the first 40 (tools/build-field-examples.mjs).',
      spec: { id, csv: f.csv, meta: f.meta, answers: { org: 'person', share: 'no', flow: { rows: {}, choice: { id, name: id === 'wilcoxon1' ? 'the Wilcoxon signed-rank test against the fixed value' : 'the one-sample t test against the fixed value', k: 1, factors: 'one', fixed: 120 } } } } }); }

/* ---- NHANES adults ---- */
const NH = ds('nhanes-1999-2006-sample-5000.csv').filter(r => num(r.RIDAGEYR) >= 20);
const nhSex = r => (r.female === '1' ? 'female' : 'male');
{ const rows = every(NH.filter(r => num(r.LBXTR) !== null), 25, 40);
  add('logwelch', { title: 'Triglycerides in women and men', question: 'Do blood triglycerides differ between women and men?', source: SRC.nhanes, licence: 'CC0',
    rows: 'Every 25th adult (20 years or older) with a triglyceride result in the 5,000-person sample, the first 40.',
    spec: { id: 'logwelch', csv: csvText(['Person', 'Sex', 'Triglycerides (mg/dL)'], rows.map(r => ['P' + r.SEQN, nhSex(r), num(r.LBXTR)])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'sex', holds: 'Group' }, { what: 'triglycerides', holds: 'Measurement', unit: 'milligram per decilitre (mg/dL)' }], answers: { org: 'person', measure: 'Triglycerides', groups: ['female', 'male'] } } }); }
{ const rows = NH.filter(r => r.SMQ020 === '0' || r.SMQ020 === '1');
  add('chisq', { title: 'Sex and having smoked 100 cigarettes', question: 'Is having smoked at least 100 cigarettes in a lifetime linked to sex?', source: SRC.nhanes, licence: 'CC0',
    rows: 'All adults (20 years or older) in the 5,000-person sample who answered the smoking question.',
    spec: { id: 'chisq', csv: csvText(['Person', 'Sex', 'Smoked 100 cigarettes'], rows.map(r => ['P' + r.SEQN, nhSex(r), r.SMQ020 === '1' ? 'yes' : 'no'])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'sex', holds: 'Group' }, { what: 'smoked 100 cigarettes', holds: 'Measurement', unit: '' }], answers: { org: 'person', measure: 'Smoked 100 cigarettes', groups: ['female', 'male'] } } }); }
{ const rows = NH.filter(r => num(r.LBXTR) !== null).filter((_, i) => i % 25 === 0).slice(0, 40);
  add('logonesample', { title: 'Triglycerides against 150 mg/dL', question: 'Is the typical triglyceride level of adults different from 150 mg/dL, the upper limit of a normal fasting level?', source: SRC.nhanes + ' The 150 mg/dL limit: NCEP Expert Panel, ATP III, JAMA 285:2486 (2001).', licence: 'CC0',
    rows: 'The same 40 adults as in the test on logs of two groups.',
    spec: { id: 'logonesample', csv: csvText(['Person', 'Triglycerides (mg/dL)'], rows.map(r => ['P' + r.SEQN, num(r.LBXTR)])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'triglycerides', holds: 'Measurement', unit: 'milligram per decilitre (mg/dL)' }],
      answers: { org: 'person', share: 'no', flow: { rows: {}, choice: { id: 'logonesample', name: 'the one-sample t test on logs against the fixed value', k: 1, factors: 'one', fixed: 150 } } } } }); }

/* ---- Many Labs 1: ratings from 1 to 9 ---- */
const ML = ds('social/manylabs1-subset.csv');
const MLC = 'Klein et al., Social Psychology 45:142 (2014), Many Labs 1, OSF wx7ck. Data CC0 1.0.';
{ const rows = every(ML.filter(r => num(r.sunkDV) !== null && (r.sunkgroup === '0' || r.sunkgroup === '1')), 150, 40);
  add('mannwhitney', { title: 'Going to a game in the cold: paid for or free ticket', question: 'Do people who paid for a ticket rate going to a freezing game differently from people given it free? (1 stay at home, 9 go)', source: MLC, licence: 'CC0',
    rows: 'Every 150th participant with an answer, the first 40; each was assigned at random to the paid or the free condition.',
    spec: { id: 'mannwhitney', csv: csvText(['Person', 'Ticket', 'Rating (1 to 9)'], rows.map(r => ['S' + r.session_id, r.sunkgroup === '0' ? 'paid' : 'free', r.sunkDV])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'ticket', holds: 'Group' }, { what: 'rating of going to the game', holds: 'Measurement', unit: '' }], answers: { org: 'person', measure: 'Rating of going to the game', groups: ['paid', 'free'] } } }); }
{ const rows = every(ML.filter(r => num(r.sunkDV) !== null && r.sunkgroup === '0'), 40, 40);
  for (const id of ['wilcoxon1'])
    add(id, { title: 'Rating against the middle of the scale', question: 'Do people who paid for the ticket rate going to a freezing game differently from 5, the middle of the 1 to 9 scale?', source: MLC, licence: 'CC0',
      rows: 'Every 40th participant in the paid condition with an answer, the first 40.',
      spec: { id, csv: csvText(['Person', 'Rating (1 to 9)'], rows.map(r => ['S' + r.session_id, r.sunkDV])),
        meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'rating of going to the game', holds: 'Measurement', unit: '' }],
        answers: { org: 'person', share: 'no', flow: { rows: {}, choice: { id, name: 'the Wilcoxon signed-rank test against the fixed value', k: 1, factors: 'one', fixed: 5 } } } } }); }

/* ---- Project STAR: the class is the unit (one mean reading score per class) ---- */
{ const st = ds('social/star-students.csv'), by = new Map();
  for (const r of st) { const sc = num(r.gktreadss); if (sc === null || !r.gktchid || r.gktchid === 'NA' || !['1', '2', '3'].includes(r.gkclasstype)) continue; const k = r.gktchid + '|' + r.gkclasstype; if (!by.has(k)) by.set(k, []); by.get(k).push(sc); }
  const NAME = { 1: 'small', 2: 'regular', 3: 'aide' };
  const classes = [...by].map(([k, v]) => { const [t, c] = k.split('|'); return { t, c, mean: v.reduce((a, b) => a + b, 0) / v.length, n: v.length }; }).sort((a, b) => +a.t - +b.t);
  const rows = ['1', '2', '3'].flatMap(c => classes.filter(x => x.c === c).slice(0, 15));
  const csv = csvText(['Class', 'Class type', 'Reading score (scaled score)'], rows.map(x => ['T' + x.t, NAME[x.c], x.mean.toFixed(1)]));
  const meta = [{ what: 'one class', holds: 'Animal code' }, { what: 'class type', holds: 'Group' }, { what: 'reading score', holds: 'Measurement', unit: 'scaled score' }];
  const common = { source: 'Achilles et al., Tennessee STAR project, Harvard Dataverse doi:10.7910/DVN/SIWH9F (2008); Finn and Achilles, Am Educ Res J 27:557 (1990). CC0 1.0.', licence: 'CC0',
    rows: 'Kindergarten, 1985. One value per class: the mean reading scaled score of its pupils. The first 15 classes of each type in teacher-code order (45 classes). Classes were assigned within 79 schools and the analysis ignores school, so classes of one school are not independent. Types: small; regular; aide is a regular class with a full-time aide.' };
  for (const id of ['anova', 'welchanova', 'kruskal'])
    add(id, Object.assign({ title: 'Reading scores by class size', question: 'Do kindergarten classes of different types differ in reading score? Pupils in one class are not independent, so the class is the unit.' }, common,
      { spec: { id, csv, meta, answers: { org: 'class', measure: 'Reading score', groups: ['small', 'regular', 'aide'] } } })); }

/* ---- CFW mice (Parker et al. 2016) ---- */
const CFW = ds('cfw-mice-phenotypes.csv').filter(r => r.discard !== 'yes' && r.mixup !== 'yes');
const CFWC = 'Parker et al., Nature Genetics 48:919 (2016); Dryad doi:10.5061/dryad.2rs41. CC0.';
{ const rows = ['SW1', 'SW2', 'SW3'].flatMap(g => CFW.filter(r => r.round === g && num(r.bw0) !== null).slice(0, 12));
  add('logwelchanova', { title: 'Body weight of mice on arrival, by shipment', question: 'Does the body weight of outbred mice on arrival differ between three shipments?', source: CFWC, licence: 'CC0',
    rows: 'The first 12 male mice with a weight, not flagged discard or mixup, from each of the shipments (rounds) SW1, SW2 and SW3.',
    spec: { id: 'logwelchanova', csv: csvText(['Mouse', 'Shipment', 'Body weight on arrival (g)'], rows.map(r => ['M' + r.id, r.round, r.bw0])),
      meta: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'shipment', holds: 'Group' }, { what: 'body weight on arrival', holds: 'Measurement', unit: 'gram (g)' }], answers: { org: 'mouse', measure: 'Body weight on arrival', groups: ['SW1', 'SW2', 'SW3'] } } }); }
{ const W6 = ['bw0', 'bw1', 'bw2', 'bw3', 'PPIweight', 'sacweight'], T6 = ['Arrival', 'Test 1', 'Test 2', 'Test 3', 'Prepulse', 'Final'];
  const ok = CFW.filter(r => W6.every(k => num(r[k]) !== null));
  const rows = ok.filter(r => r.round === 'SW1').slice(0, 15);
  const wide = csvText(['Mouse', ...T6], rows.map(r => ['M' + r.id, ...W6.map(k => r[k])]));
  const wideLabels = n => ({ cols: [ID, ...Array.from({ length: n }, () => ({ role: 'measure', unit: 'g' }))], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } });
  const wmeta = (n, names) => [{ what: 'one mouse', holds: 'Animal code' }, ...names.map(() => ({ holds: 'Measurement', unit: 'gram (g)' }))];
  add('logrmanova', { title: 'Body weight of mice at six times', question: 'Does the body weight of the same mice change over six weighings?', source: CFWC, licence: 'CC0',
    rows: 'The first 15 male mice of shipment SW1 with all six weights, not flagged discard or mixup. Arrival, three methamphetamine-test days, prepulse-inhibition test, and the last weighing at sacrifice (Final).',
    spec: { id: 'logrmanova', csv: wide, meta: wmeta(6, T6), labels: wideLabels(6), answers: { org: 'mouse', measure: 'Body weight' } } });
  const two = ['SW1', 'SW2'].flatMap(g => ok.filter(r => r.round === g).slice(0, 10));
  const long = [];
  for (const r of two) W6.forEach((k, i) => long.push(['M' + r.id, r.round, T6[i], r[k]]));
  add('mixedanova', { title: 'Body weight over time in two shipments of mice', question: 'Does the change in body weight over six weighings differ between two shipments?', source: CFWC, licence: 'CC0',
    rows: 'The first 10 male mice with all six weights from each of the shipments SW1 and SW2, not flagged discard or mixup.',
    spec: { id: 'mixedanova', csv: csvText(['Mouse', 'Shipment', 'Weighing', 'Body weight (g)'], long), meta: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'shipment', holds: 'Group' }, { what: 'weighing', holds: '' }, { what: 'body weight', holds: 'Measurement', unit: 'gram (g)' }],
      labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [ID, { role: 'kind' }, { role: 'date' }, M('g')] }, answers: { org: 'mouse', measure: 'Body weight', groups: ['SW1', 'SW2'], flow: true } } }); }

/* ---- caffeine and muscle force (Popesco et al. 2026), three times ---- */
{ const raw = ds('sports/caffeine-nmes/Data_caffeine_Data.csv', ';').filter(r => r.Substance === 'Caffeine' && r.MVC);
  const by = {}; for (const r of raw) (by[r.Participant] = by[r.Participant] || {})[r.Time] = r.MVC.replace(',', '.');
  const full = Object.keys(by).sort((a, b) => +a - +b).filter(p => ['1', '2', '3'].every(t => by[p][t]));
  const wide = csvText(['Person', 'Time 1', 'Time 2', 'Time 3'], full.map(p => ['S' + String(p).padStart(2, '0'), by[p]['1'], by[p]['2'], by[p]['3']]));
  const labels = { cols: [ID, M(''), M(''), M('')], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } };
  for (const id of ['rmanova', 'friedman'])
    add(id, { title: 'Muscle force at three times after caffeine', question: 'Does maximal voluntary contraction force change over three time points after caffeine?', source: SRC.popesco, licence: 'CC BY 4.0',
      rows: 'The caffeine condition, the 16 people measured at all three times. The data set does not state the unit of force.',
      spec: { id, csv: wide, meta: [{ what: 'one person', holds: 'Animal code' }, { holds: 'Measurement' }, { holds: 'Measurement' }, { holds: 'Measurement' }], labels, answers: { org: 'person', measure: 'Maximal voluntary contraction' } } }); }

/* ---- Many Labs 1: the disease framing question, a yes or no choice by two randomly assigned wordings ---- */
{ const rows = every(ML.filter(r => (r.gainlossgroup === '0' || r.gainlossgroup === '1') && (r.gainlossDV === '1' || r.gainlossDV === '2')), 55, 60);
  add('fisher', { title: 'Choosing the sure programme: saved or die wording', question: 'A disease will kill 600 people. Do people choose the sure programme (rather than the gamble) as often when it is worded as "people will die" as when it is worded as "people will be saved"?', source: MLC, licence: 'CC0',
    rows: 'Every 55th participant with an answer, the first 60; each was assigned at random to one wording. The sure programme is "yes", the gamble "no".',
    spec: { id: 'fisher', csv: csvText(['Person', 'Wording', 'Sure programme'], rows.map(r => ['S' + r.session_id, r.gainlossgroup === '1' ? 'saved' : 'die', r.gainlossDV === '1' ? 'yes' : 'no'])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'wording', holds: 'Group' }, { what: 'sure programme', holds: 'Measurement', unit: '' }],
      answers: { org: 'person', measure: 'Sure programme', groups: ['saved', 'die'] } } }); }

/* ---- nanoparticle cytotoxicity: dose response ---- */
{ const L = fs.readFileSync(path.join(DS, 'silk-materials', 'nanoparticle-cytotoxicity-MG63.csv'), 'utf8').trim().split(/\r?\n/).map(l => l.split(','));
  const rows = [];
  L.slice(2).forEach(r => { const dose = r[0] === 'control' ? 0 : +r[0].replace('ug/ml', ''); for (let j = 6; j <= 10; j++) rows.push([dose, r[j]]); });
  rows.forEach((r, i) => r.unshift('W' + String(i + 1).padStart(2, '0')));
  add('fourpl', { title: 'Nanoparticle toxicity to human bone cells (MG-63)', question: 'How does cell viability fall with the concentration of nanoparticles, and at what concentration is it half-way?', source: 'Wang et al., Royal Society Open Science 7:191139 (2020), doi:10.1098/rsos.191139; Zenodo 4933050. CC0.', licence: 'CC0',
    rows: 'Human osteosarcoma cells (MG-63), 48 hours, eight concentrations with five wells each, all from one experiment (the wells are not independent repeats, so the interval is optimistic). The mouse fibroblast sheet at 48 hours gives no fitted curve in Tally, so this sheet is used.',
    spec: { id: 'fourpl', csv: csvText(['Well', 'Concentration (µg/mL)', 'Viability (% of control)'], rows), meta: [{ what: 'one well', holds: 'Animal code' }, { what: 'concentration', holds: '', unit: 'µg/mL' }, { what: 'viability', holds: 'Measurement', unit: 'percent (%)' }],
      labels: { sheet: LONG, cols: [ID, { role: 'given', unit: 'µg/mL' }, M('%')] }, answers: { org: 'well', measure: 'Viability' } } }); }

/* ---- the eight tests whose real data came from the open-data job (test-samples/datasets/one-pagers/, sources in docs/jobs/one-pagers/FINDINGS.md) ---- */
const OP = f => ds('one-pagers/' + f);
const DAPH = 'Luijckx, Fienberg, Duneau and Ebert, Heredity (2012), doi:10.1038/hdy.2011.122; Zenodo 4989726 (Dryad doi:10.5061/dryad.6j1qv1m3). CC0 1.0.';
const wideSheet = (n, role) => ({ cols: [ID, ...Array.from({ length: n }, () => role)], sheet: { layout: 'wide', paired: true, differs: 'given', together: false } });
{ const rows = OP('binomial.csv');
  add('binomial', { title: 'Resistance to a bacterial parasite in Daphnia clones', question: 'A single dominant gene predicts that half of the backcross clones are resistant. Is the share different from one half?', source: DAPH, licence: 'CC0',
    rows: 'All 164 backcross clones; resistant is "yes" (no parasite attached), susceptible is "no".',
    spec: { id: 'binomial', csv: csvText(['Clone', 'Resistant'], rows.map((r, i) => ['C' + String(i + 1).padStart(3, '0'), r.attachment_test === 'resistant' ? 'yes' : 'no'])),
      meta: [{ what: 'one clone', holds: 'Animal code' }, { what: 'resistant', holds: 'Measurement', unit: '' }], labels: { cols: [ID, { role: 'measure' }], sheet: { layout: 'long', together: false } },
      answers: { org: 'clone', share: 'no', flow: { rows: {}, choice: { id: 'binomial', name: 'The exact binomial test against the expected share', k: 2, factors: 'one', expectedParts: [1, 1] } } } } }); }
{ const rows = OP('mendel-dihybrid-peas.csv'), list = [];
  for (const r of rows) for (let i = 0; i < +r.observed; i++) list.push(r.phenotype);
  add('chisqgof', { title: 'Seed shape and colour in Mendel\'s pea cross', question: 'Two genes, each with a dominant and a recessive form, predict round yellow, round green, wrinkled yellow and wrinkled green seeds in the ratio 9 : 3 : 3 : 1. Do the second-generation counts fit?', source: 'Mendel, Verhandlungen des naturforschenden Vereines in Bruenn 4:3-47 (1866); the four published counts. Public domain (1866); see mendel-dihybrid-peas.README.txt.', licence: 'public domain',
    rows: 'All 556 seeds of the second generation of the dihybrid cross, as one row per seed from the four counts (315, 108, 101, 32).',
    spec: { id: 'chisqgof', csv: csvText(['Seed', 'Phenotype'], list.map((v, i) => ['S' + String(i + 1).padStart(3, '0'), v])),
      meta: [{ what: 'one seed', holds: 'Animal code' }, { what: 'phenotype', holds: 'Measurement', unit: '' }], labels: { cols: [ID, { role: 'measure', sort: 'category' }], sheet: { layout: 'long', together: false } },
      answers: { org: 'seed', share: 'no', flow: { rows: {}, choice: { id: 'chisqgof', name: 'The chi-square goodness-of-fit test against the expected shares', k: 4, factors: 'one', expectedParts: [9, 3, 3, 1], expectedMatch: rows.map(r => ({ name: r.phenotype, part: +r.expected_ratio })) } } } } }); }
{ const rows = OP('kappa.csv');
  add('kappa', { title: 'Two readers of a rapid test for Strongyloides', question: 'Do two readers who classify the same test strips give the same reading?', source: 'Scarso et al., Parasites & Vectors (2024), doi:10.1186/s13071-024-06569-y; Zenodo 14017717. CC BY 4.0, attribution kept.', licence: 'CC BY 4.0',
    rows: 'All 100 sera. Each reader\'s reading is collapsed to two unordered categories: negative (N) or a line seen (D, D+ or P); six sera had a doubtful or differing reading.',
    spec: { id: 'kappa', csv: csvText(['Serum', 'Reader 1', 'Reader 2'], rows.map(r => ['S' + String(r.serum).padStart(3, '0'), r.reader1 === 'N' ? 'negative' : 'line seen', r.reader2 === 'N' ? 'negative' : 'line seen'])),
      meta: [{ what: 'one serum', holds: 'Animal code' }, { holds: 'Measurement' }, { holds: 'Measurement' }], labels: { cols: [ID, { role: 'measure' }, { role: 'measure' }], sheet: LONG }, answers: { org: 'serum', measure: 'Reading' } } }); }
{ const rows = OP('wkappa.csv');
  add('wkappa', { title: 'Two raters scoring tartar on horse teeth', question: 'Do two raters give the same tartar score (1 to 3, ordered) to the same photographs, counting a near miss as better than a far one?', source: 'Roig-Pons and Briefer Freymond, Zenodo (2025), doi:10.5281/zenodo.16994565. CC BY 4.0, attribution kept.', licence: 'CC BY 4.0',
    rows: 'The 49 horses scored by both raters (one horse where rater 2 gave no score is left out).',
    spec: { id: 'wkappa', csv: csvText(['Horse', 'Rater 1', 'Rater 2'], rows.map((r, i) => ['H' + String(i + 1).padStart(2, '0') + ' ' + r.horse, r.tartar_margin_rater1, r.tartar_margin_rater2])),
      meta: [{ what: 'one horse', holds: 'Animal code' }, { holds: 'Measurement' }, { holds: 'Measurement' }], labels: { cols: [ID, { role: 'measure', order: ['1', '2', '3'] }, { role: 'measure', order: ['1', '2', '3'] }], sheet: LONG }, answers: { org: 'horse', measure: 'Tartar score' } } }); }
{ const rows = OP('blandaltman.csv');
  add('blandaltman', { title: 'Walking distance measured by a person and by an insole', question: 'Do two methods measuring the same six-minute walking distance agree, and by how much do they differ?', source: 'Mostovov et al., PLOS Digital Health (2023); Zenodo 8252988 (doi:10.5281/zenodo.8252988). CC BY 4.0, attribution kept.', licence: 'CC BY 4.0',
    rows: 'All 21 healthy adults, distance in metres by the rater and by the insole at the hospital, baseline visit.',
    spec: { id: 'blandaltman', csv: csvText(['Person', 'Rater (m)', 'Insole (m)'], rows.map(r => ['P' + String(r.participant).padStart(2, '0'), r.rater_hospital_baseline_m, r.feetme_hospital_baseline_m])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { holds: 'Measurement', unit: 'metre (m)' }, { holds: 'Measurement', unit: 'metre (m)' }], labels: { cols: [ID, M('m'), M('m')], sheet: LONG }, answers: { org: 'person', measure: 'Walking distance' } } }); }
const SKINK = 'Michelangeli et al., Animal Behaviour 162 (2020), doi:10.1016/j.anbehav.2020.02.001; Zenodo 4949981 (Dryad doi:10.25338/B80K70). CC0 1.0.';
{ const rows = OP('mcnemar.csv');
  add('mcnemar', { title: 'Skinks mostly in the open before and after tail loss', question: 'Does the share of lizards found mostly in the open change after they lose their tail?', source: SKINK, licence: 'CC0',
    rows: 'The 38 skinks of trial 1 (19 complete and 19 partial tail loss): mostly in the open, yes or no, before and after.',
    spec: { id: 'mcnemar', csv: csvText(['Skink', 'Before', 'After'], rows.map(r => [r.skink, r.mostly_in_open_before, r.mostly_in_open_after])),
      meta: [{ what: 'one skink', holds: 'Animal code' }, { holds: 'Measurement' }, { holds: 'Measurement' }],
      labels: { cols: [ID, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'wide', paired: true, differs: 'given', together: false } }, answers: { org: 'skink', measure: 'Mostly in the open' } } }); }
{ const rows = OP('wilcoxon.csv');
  add('wilcoxon', { title: 'Skink activity before and after tail loss', question: 'Does the activity of the same lizards (grid transitions, a skewed count) change after tail loss?', source: SKINK, licence: 'CC0',
    rows: 'The same 38 skinks: activity before and after.',
    spec: { id: 'wilcoxon', csv: csvText(['Skink', 'Before', 'After'], rows.map(r => [r.skink, r.activity_before, r.activity_after])),
      meta: [{ what: 'one skink', holds: 'Animal code' }, { holds: 'Measurement' }, { holds: 'Measurement' }], labels: wideSheet(2, M('')), answers: { org: 'skink', measure: 'Activity' } } }); }
{ const rows = OP('cochranq.csv'), yn = v => (v === 'pos' ? 'yes' : 'no');
  add('cochranq', { title: 'Nitrite in urine tested three ways', question: 'Do three tests on the same urine samples find nitrite equally often?', source: 'van Delft et al., BMJ Open 6:e011230 (2016), doi:10.1136/bmjopen-2016-011230; Zenodo 4995269 (Dryad doi:10.5061/dryad.rp65k). CC0 1.0.', licence: 'CC0',
    rows: '227 patients with a nitrite result from all three tests (positive is "yes"): manual dipstick, point-of-care analyser, laboratory analyser.',
    spec: { id: 'cochranq', csv: csvText(['Patient', 'Dipstick', 'Point of care', 'Laboratory'], rows.map((r, i) => ['P' + String(i + 1).padStart(3, '0'), yn(r.manual_dipstick), yn(r.poct_analyser), yn(r.lab_analyser)])),
      meta: [{ what: 'one patient', holds: 'Animal code' }, { holds: 'Measurement' }, { holds: 'Measurement' }, { holds: 'Measurement' }],
      labels: { cols: [ID, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'wide', paired: true, differs: 'given', together: false } }, answers: { org: 'patient', measure: 'Nitrite' } } }); }
/* ---- the three tests wired on 5 Dec 2026 (job wire-three): ANCOVA, the additive model and the Cox model with three factors ---- */
{ const seen = new Set(), rows = CFW.filter(r => ['SW1', 'SW2', 'SW3'].includes(r.round) && num(r.bw0) !== null && num(r.sacweight) !== null)
    .filter(r => (seen.has(r.cageid) ? false : (seen.add(r.cageid), true)));
  add('ancova', { title: 'Final body weight of mice by shipment, allowing for weight on arrival', question: 'Does the body weight of outbred mice at the end of the study differ between three shipments, once each mouse\'s weight on arrival is allowed for?', source: CFWC, licence: 'CC0',
    rows: 'Male mice of the shipments (rounds) SW1, SW2 and SW3 with both weights, not flagged discard or mixup; the first mouse listed in each cage of four, so no two share a cage (34 cages). Final is the weighing at sacrifice.',
    spec: { id: 'ancova', csv: csvText(['Mouse', 'Shipment', 'Weight on arrival (g)', 'Final weight (g)'], rows.map(r => ['M' + r.id, r.round, r.bw0, r.sacweight])),
      meta: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'shipment', holds: 'Group' }, { what: 'weight on arrival', holds: '', unit: 'gram (g)' }, { what: 'final weight', holds: 'Measurement', unit: 'gram (g)' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, { role: 'covariate', unit: 'g' }, M('g')] }, planned: { control: 'SW1' },
      answers: { org: 'mouse', measure: 'Final weight', groups: ['SW1', 'SW2', 'SW3'], flow: { rows: {}, choice: { id: 'ancova', k: 3, factors: 'one', start: true } } } } }); }
{ const RW = ds('rewilded-mice-blood-counts.csv').filter(r => r.Time_place_of_CBC_analysis === '5 weeks' && r.Location === 'SF' && num(r.WBC_count) !== null);
  const rows = ['C57', '129', 'PWK'].flatMap(g => RW.filter(r => r.Genotype === g));
  add('additive', { title: 'White blood cells of three mouse strains living outdoors', question: 'Do three inbred mouse strains differ in white blood cell count after five weeks in an outdoor enclosure, allowing for the repeat of the study and for whipworm infection?', source: 'Downie et al., Science Advances (2023), Spatiotemporal-social association predicts immunological similarity in rewilded mice; Zenodo 10141070 (Dryad doi:10.5061/dryad.rjdfn2zjc). CC0 1.0.', licence: 'CC0',
    rows: 'Every mouse with a blood count at five weeks in the outdoor enclosure (72 mice), in two repeats of the study (blocks 1 and 2); infection is whether it was given whipworm. The mice of one repeat shared an enclosure, so they are not fully independent and the P value is optimistic.',
    spec: { id: 'additive', csv: csvText(['Mouse', 'Strain', 'Study repeat', 'Infection', 'White blood cells (10³/µL)'], rows.map(r => ['M' + r.Mouse, r.Genotype, 'block ' + r.Block, r.Infection_Status === 'Y' ? 'yes' : 'no', r.WBC_count])),
      meta: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'strain', holds: 'Group' }, { what: 'study repeat', holds: '' }, { what: 'infection', holds: '' }, { what: 'white blood cells', holds: 'Measurement', unit: '10³/µL' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, { role: 'given', compare: 'allow' }, { role: 'given', compare: 'allow' }, M('10³/µL')] }, planned: { control: 'C57' },
      answers: { org: 'mouse', measure: 'White blood cells', groups: ['C57', '129', 'PWK'], flow: { rows: {}, choice: { id: 'additive', k: 3, factors: 'one', blocks: true } } } } }); }
{ const SUG = { LS: 'low sugar', HS: 'high sugar' };
  const rows = ds('drosophila-transgenerational-diet-longevity.csv').filter((_, i) => i % 5 === 0);
  add('cox3', { title: 'Lifespan of fruit flies by own diet, sex and grandmother\'s diet', question: 'Do flies on a high-sugar diet die sooner than flies on a low-sugar diet, and does that depend on sex and on the diet of their grandmother?', source: 'Camilleri, Piper, Robker and Dowling, Sex-specific transgenerational effects of diet on offspring life history and physiology; Zenodo 10836193 (Dryad). CC0 1.0.', licence: 'CC0',
    rows: 'Every 5th fly of the file (second-generation flies), 566 flies; every fly was followed until it died, so none is censored. Flies of one vial share conditions, so the P values are optimistic.',
    spec: { id: 'cox3', csv: csvText(['Fly', 'Own diet', 'Sex', 'Grandmother\'s diet', 'Age at death (days)', 'Died'], rows.map((r, i) => ['F' + String(i + 1).padStart(3, '0'), SUG[r.own_diet], r.sex === 'F' ? 'female' : 'male', SUG[r.gdam_diet], r.age, 'yes'])),
      meta: [{ what: 'one fly', holds: 'Animal code' }, { what: 'own diet', holds: 'Group' }, { what: 'sex', holds: '' }, { what: 'grandmother\'s diet', holds: '' }, { what: 'age at death', holds: 'Measurement', unit: 'day (d)' }, { what: 'died', holds: '' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, GIVEN, GIVEN, M('d', { sort: 'time' }), { role: 'event', sort: 'yesno' }] }, planned: { control: 'low sugar' },
      answers: { org: 'fly', measure: 'Age at death', groups: ['low sugar', 'high sugar'], flow: { rows: {}, choice: { id: 'cox3', k: 2, factors: 'two', f3: true } } } } }); }
/* ---- the six models wired on 5 Dec 2026 (job dead-ends): logistic, proportional-odds and negative binomial with two or three factors.
   One CC0 file (tally/docs/research/2026-12-05-onepager-datasets.md); noise kept at its two ends, silent and 70 dBA, so each factor has two levels ---- */
{ const CRICKET = 'Welsh et al., Consistent traffic noise impacts few fitness-related traits in a field cricket, BMC Ecology and Evolution; Zenodo 10426209 (Dryad doi:10.5061/dryad.9w0vt4bnx). CC0 1.0.';
  const NOISE = { silent: 'silent', 70: '70 dBA' }, SEX = { F: 'female', M: 'male' };
  /* silent first in each factor, then females, so the tables read from the control; the file's order within a combination */
  const rank = r => (r.adult_treatment === 'silent' ? 0 : 4) + (r.juv_treatment === 'silent' ? 0 : 2) + (r.sex === 'F' ? 0 : 1);
  const ALL = ds('cricket-traffic-noise.csv').filter(r => NOISE[r.adult_treatment] && NOISE[r.juv_treatment]).map((r, i) => [r, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
  const SHARED = ' Crickets were reared in shared boxes, so they are not fully independent and the P values are optimistic.';
  const FAILS = 'nights without mating before the first mating, 0 to 4 (4: did not mate in the four nights tried)';
  const crickets = (rows, y, yName, yRole, three, yMeta) => ({
    csv: csvText(['Cricket', 'Adult noise', 'Juvenile noise'].concat(three ? ['Sex'] : [], yName), rows.map(r => ['C' + r.id, NOISE[r.adult_treatment], NOISE[r.juv_treatment]].concat(three ? [SEX[r.sex]] : [], y(r)))),
    meta: [{ what: 'one cricket', holds: 'Animal code' }, { what: 'noise as an adult', holds: 'Group' }, { what: 'noise as a juvenile', holds: '' }].concat(three ? [{ what: 'sex', holds: '' }] : [], Object.assign({ holds: 'Measurement', unit: '' }, yMeta)),
    labels: { sheet: { layout: 'long', differs: 'given', together: false }, cols: [ID, GIVEN, GIVEN].concat(three ? [GIVEN] : [], yRole) }, planned: { control: 'silent' } });
  const ask = (id, org, measure, three) => ({ org, measure, groups: ['silent', '70 dBA'], flow: { rows: {}, choice: Object.assign({ id, k: 2, factors: 'two' }, three ? { f3: true } : {}) } });
  const has = k => r => r[k] !== 'NA' && r[k] !== '';
  const both = ALL.filter(has('num_fails')), females = both.filter(r => r.sex === 'F'), f2 = ALL.filter(r => r.sex === 'F' && has('num_f2')(r));
  const first = r => (r.num_fails === '0' ? 'yes' : 'no');
  const YN = { role: 'measure', sort: 'yesno' }, SCORE = { role: 'measure', sort: 'score' }, COUNT = { role: 'measure', sort: 'count' };
  const rowsBoth = `All ${both.length} crickets reared silent or at 70 dBA as juveniles and kept silent or at 70 dBA as adults, with a mating trial (the 50 and 60 dBA groups left out).`;
  const rowsF = `The ${females.length} females of those crickets.`;
  add('logit3', { title: 'Mating on the first night by adult noise, juvenile noise and sex in field crickets', question: 'Does traffic noise heard as an adult change the chance that a cricket mates on the first night it is offered a partner, and does that depend on the noise it heard as a juvenile and on its sex?', source: CRICKET, licence: 'CC0',
    rows: rowsBoth + ' Yes when the cricket mated on the first night.' + SHARED,
    spec: Object.assign({ id: 'logit3' }, crickets(both, first, 'Mated on the first night', YN, true, { what: 'mated on the first night' }), { answers: ask('logit3', 'cricket', 'Mated on the first night', true) }) });
  add('logit2', { title: 'Mating on the first night by adult and juvenile noise in female field crickets', question: 'Does traffic noise heard as an adult change the chance that a female cricket mates on the first night, and does that depend on the noise she heard as a juvenile?', source: CRICKET, licence: 'CC0',
    rows: rowsF + ' Yes when she mated on the first night.' + SHARED,
    spec: Object.assign({ id: 'logit2' }, crickets(females, first, 'Mated on the first night', YN, false, { what: 'mated on the first night' }), { answers: ask('logit2', 'cricket', 'Mated on the first night', false) }) });
  add('ordinal3', { title: 'Nights before mating by adult noise, juvenile noise and sex in field crickets', question: 'Does traffic noise heard as an adult change how many nights a cricket goes without mating, and does that depend on the noise it heard as a juvenile and on its sex?', source: CRICKET, licence: 'CC0',
    rows: rowsBoth + ' The score is the ' + FAILS + '.' + SHARED,
    spec: Object.assign({ id: 'ordinal3' }, crickets(both, r => r.num_fails, 'Nights without mating (0 to 4)', SCORE, true, { what: 'nights without mating' }), { answers: ask('ordinal3', 'cricket', 'Nights without mating', true) }) });
  add('ordinal2', { title: 'Nights before mating by adult and juvenile noise in female field crickets', question: 'Does traffic noise heard as an adult change how many nights a female cricket goes without mating, and does that depend on the noise she heard as a juvenile?', source: CRICKET, licence: 'CC0',
    rows: rowsF + ' The score is the ' + FAILS + '.' + SHARED,
    spec: Object.assign({ id: 'ordinal2' }, crickets(females, r => r.num_fails, 'Nights without mating (0 to 4)', SCORE, false, { what: 'nights without mating' }), { answers: ask('ordinal2', 'cricket', 'Nights without mating', false) }) });
  add('nbthreeway', { title: 'Nights without mating by adult noise, juvenile noise and sex in field crickets', question: 'Does traffic noise heard as an adult change the number of nights a cricket goes without mating, and does that depend on the noise it heard as a juvenile and on its sex?', source: CRICKET, licence: 'CC0',
    rows: rowsBoth + ' The count is the ' + FAILS + ', so it stops at 4.' + SHARED,
    spec: Object.assign({ id: 'nbthreeway' }, crickets(both, r => r.num_fails, 'Nights without mating', COUNT, true, { what: 'nights without mating' }), { answers: ask('nbthreeway', 'cricket', 'Nights without mating', true) }) });
  add('nbtwoway', { title: 'Offspring hatched by adult and juvenile noise in female field crickets', question: 'Does traffic noise heard as an adult change the number of offspring a female cricket has, and does that depend on the noise she heard as a juvenile?', source: CRICKET, licence: 'CC0',
    rows: `All ${f2.length} females reared silent or at 70 dBA as juveniles and kept silent or at 70 dBA as adults whose eggs were followed: offspring hatched in the five weeks after laying.` + SHARED,
    spec: Object.assign({ id: 'nbtwoway' }, crickets(f2, r => r.num_f2, 'Offspring hatched', COUNT, false, { what: 'offspring hatched' }), { answers: ask('nbtwoway', 'cricket', 'Offspring hatched', false) }) });
}
/* ---- survival extras (job survival extras, 5 Dec 2026): fly lifespans with the vial shared; two CC0 Zenodo files (tally/docs/research/2026-12-05-onepager-datasets.md) ---- */
{ const Y = 'Griffin, Le Gall, Schielzeth and Friberg, Within-population Y-linked genetic variation for lifespan in Drosophila melanogaster, J Evol Biol (2015); Zenodo 4969114 (Dryad doi:10.5061/dryad.kc33b). CC0 1.0.';
  /* block 3, the two Y lines with the most vials there (301 and 304, seven vials each); every fly died, so none is censored */
  const rows = ds('drosophila-y-lifespan.txt', ' ').filter(r => r.Block === '3' && (r.Line === '301' || r.Line === '304'));
  add('vialfrailty', { title: 'Lifespan of male fruit flies of two Y-chromosome lines kept in shared vials', question: 'Do males carrying one Y chromosome die sooner than males carrying another, when about 30 males share each vial?', source: Y, licence: 'CC0',
    rows: `Every fly of Y lines 301 and 304 in block 3 of the study, the two lines with the most vials there: ${rows.length} males in 14 vials. Every fly was followed until it died, so none is censored.`,
    spec: { id: 'vialfrailty', csv: csvText(['Fly', 'Vial', 'Y line', 'Age at death (days)', 'Died'], rows.map((r, i) => ['F' + String(i + 1).padStart(3, '0'), r.Line + '-' + r.Vial, 'line ' + r.Line, r.Age, 'yes'])),
      meta: [{ what: 'one fly', holds: 'Animal code' }, { what: 'vial', holds: '' }, { what: 'Y line', holds: 'Group' }, { what: 'age at death', holds: 'Measurement', unit: 'day (d)' }, { what: 'died', holds: '' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: true }, cols: [ID, { role: 'holder' }, GIVEN, M('d', { sort: 'time' }), { role: 'event', sort: 'yesno' }] }, planned: { control: 'line 301' },
      answers: { org: 'fly', measure: 'Age at death', groups: ['line 301', 'line 304'], flow: { rows: {}, choice: { id: 'vialfrailty', k: 2, factors: 'one', cluster: true } } } } }); }
{ const LH = 'Remolina, Chang, Leips, Nuzhdin and Hughes, Genomic basis of aging and life-history evolution in Drosophila melanogaster, Evolution 66 (2012); Zenodo 4940390 (Dryad doi:10.5061/dryad.94pv0). CC0 1.0.';
  const LINE = { C: 'control', S: 'selected' }, SEX = { fem: 'female', mal: 'male' };
  /* replicate 1 of the three; deaths were counted once a week, so the day is the week's day and many times are tied; the vials held one sex */
  /* replicate 1, the odd-numbered vials: about 200 vials and 1,000 deaths, within the size where the engine's robust test gives its exact df
     (engine/survival/survival.mjs CENTRING_WORK_MAX; with all of replicate 1 the df is its documented approximation) */
  const rows = ds('drosophila-life-history-life50Long.csv').filter(r => r.replicate === '1' && Number(r.Vial) % 2 === 1), vial = r => `${r.Line}-${r.sex}-${r.Vial}`;
  add('coxinteraction', { title: 'Lifespan of fruit flies selected for late reproduction, by sex', question: 'Do flies from populations selected for late reproduction live longer than control flies, and is the difference the same in females and males?', source: LH, licence: 'CC0',
    rows: `Every fly in the odd-numbered vials of replicate 1 of the three: ${rows.length} flies in ${new Set(rows.map(vial)).size} single-sex vials (the file numbers the vials within each regime and sex). Deaths were counted once a week, so many times are tied; every fly was followed until it died.`,
    spec: { id: 'coxinteraction', csv: csvText(['Fly', 'Vial', 'Regime', 'Sex', 'Age at death (days)', 'Died'], rows.map((r, i) => ['F' + String(i + 1).padStart(4, '0'), vial(r), LINE[r.Line], SEX[r.sex], r.day, r.censor === '0' ? 'yes' : 'no'])),
      meta: [{ what: 'one fly', holds: 'Animal code' }, { what: 'vial', holds: '' }, { what: 'selection regime', holds: 'Group' }, { what: 'sex', holds: '' }, { what: 'age at death', holds: 'Measurement', unit: 'day (d)' }, { what: 'died', holds: '' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: true }, cols: [ID, { role: 'holder' }, GIVEN, GIVEN, M('d', { sort: 'time' }), { role: 'event', sort: 'yesno' }] }, planned: { control: 'control' },
      answers: { org: 'fly', measure: 'Age at death', groups: ['control', 'selected'], flow: { rows: {}, choice: { id: 'coxinteraction', k: 2, factors: 'two', f2: 'sex', cluster: true } } } } }); }
/* ---- catslope (job survival extras, 5 Dec 2026): itchiness after each session of the floatation-REST trial, a CC0 Zenodo workbook read by Tally's own
   Excel reader (source/web/excel-xlsx.js), tally/docs/research/2026-12-05-onepager-datasets-2.md ---- */
{ const FR = 'Garland, Wilson, Thompson, Stein, Paulus, Feinstein and Khalsa, A randomized controlled safety and feasibility trial of floatation-REST in anxious and depressed individuals; Zenodo 10639669 (Dryad doi:10.5061/dryad.0k6djhb75). CC0 1.0.';
  await import(pathToFileURL(path.join(WEB, 'excel-xlsx.js')).href);
  const wb = await globalThis.TallyExcel.readXlsx(new Uint8Array(fs.readFileSync(path.join(DS, 'floatation-rest-trial.xlsx'))), { name: 'floatation-rest-trial.xlsx' });
  const table = name => { const sh = wb.sheets.find(q => q.name === name), out = []; for (const c of sh.cells) { (out[c.row] = out[c.row] || [])[c.col] = c.value; } const h = out[0]; return out.slice(1).filter(Boolean).map(r => Object.fromEntries(h.map((k, j) => [k, r[j]]))); };
  const cond = Object.fromEntries(table('Demographics').map(r => [r.ID, r.Condition]));
  /* the itchiness item, every answer that is a number: 0 none, below 0 unpleasant (no pleasant itchiness was reported); Control first */
  const ORDER = ['Control', 'Pool', 'Pool Preferred'], R0 = table('Event Checklist').filter(r => r.SideEffect === 'Itchiness' && typeof r.Response === 'number' && cond[r.ID]);
  const rows = ORDER.flatMap(g => R0.filter(r => cond[r.ID] === g));
  add('catslope', { title: 'Itchiness after each floatation session, by condition', question: 'Does the share of people reporting unpleasant itchiness change from one session to the next differently in the two floatation conditions than with the chair?', source: FR, licence: 'CC0',
    rows: `Every answer to the itchiness item of the side-effect checklist after sessions 1 to 6: ${rows.length} answers from ${new Set(rows.map(r => r.ID)).size} people (those who missed a session have fewer). No answer called itchiness pleasant, so the categories are none and unpleasant.`,
    spec: { id: 'catslope', csv: csvText(['Person', 'Condition', 'Session', 'Itchiness'], rows.map(r => [r.ID, cond[r.ID], r.Visit, r.Response === 0 ? 'none' : 'unpleasant'])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'condition', holds: 'Group' }, { what: 'session', holds: '' }, { what: 'itchiness', holds: 'Measurement', unit: '' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: false }, cols: [ID, GIVEN, { role: 'date' }, { role: 'measure', sort: 'category' }] }, planned: { control: 'Control' },
      answers: { org: 'person', measure: 'Itchiness', groups: ORDER, flow: { rows: {}, choice: { id: 'catslope', k: 3, factors: 'one', slope: true } } } } }); }
/* ---- clusteredcat (job survival extras, 5 Dec 2026): tobacco use at the end of a school-randomised trial, each school one arm; CC BY 4.0
   (tally/docs/research/2026-12-05-onepager-datasets-2.md, follow-up section) ---- */
{ const SK = 'Logo DD, Dataset for "School-Based Tobacco Prevention in the Upper East Region of Ghana: A Cluster Randomized Controlled Trial" (ClinicalTrials.gov NCT04891939); Zenodo 24159292, doi:10.5281/zenodo.24159292. CC BY 4.0.';
  const ARM = { 1: 'programme', 2: 'control' };
  /* every student with an endline answer; control first */
  const all = ds('smart-kids-ghana-tobacco.csv').filter(r => num(r.any_current_tobacco_e) === 0 || num(r.any_current_tobacco_e) === 1);
  const rows = ['2', '1'].flatMap(a => all.filter(r => r.study_arm === a));
  add('clusteredcat', { title: 'Tobacco use after a school prevention programme in Ghana', question: 'Do fewer students use tobacco at the end of the study in schools given the prevention programme than in control schools?', source: SK, licence: 'CC BY 4.0',
    rows: `Every student with an answer at the end of the study: ${rows.length} students in ${new Set(rows.map(r => r.cluster_id)).size} schools, each school given one arm by lot. Current use of any tobacco product (cigarettes, shisha, smokeless tobacco or e-cigarettes).`,
    spec: { id: 'clusteredcat', csv: csvText(['Student', 'School', 'Arm', 'Tobacco use'], rows.map(r => [r.participant_id, 'school ' + r.cluster_id, ARM[r.study_arm], num(r.any_current_tobacco_e) === 1 ? 'yes' : 'no'])),
      meta: [{ what: 'one student', holds: 'Animal code' }, { what: 'school', holds: '' }, { what: 'arm', holds: 'Group' }, { what: 'tobacco use', holds: 'Measurement', unit: '' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: true }, cols: [ID, { role: 'holder' }, GIVEN, { role: 'measure', sort: 'category' }] }, planned: { control: 'control' },
      answers: { org: 'person', measure: 'Tobacco use', groups: ['control', 'programme'], flow: { rows: {}, choice: { id: 'clusteredcat', k: 2, factors: 'one', cluster: true } } } } }); }
/* ---- the crossover tests and splitsex (job dead-ends, 5 Dec 2026): each one had every condition in turn, one row per one and period; open data
   downloaded from Zenodo (tally/docs/research/2026-12-05-onepager-datasets-2.md on claude/tally-onepager-data-2-2026-12-05); numbers checked by
   tools/one-pagers/check-crossover.py (statsmodels, SciPy) ---- */
{ const PERIOD = { role: 'date' };
  const turn = (rows, who, cond, y, yRole, yMeta, unitWord) => ({
    csv: csvText([who, cond, 'Period', y], rows.map(r => [r.u, r.c, r.p, r.y])),
    meta: [{ what: unitWord, holds: 'Animal code' }, { what: lcw(cond), holds: 'Group' }, { what: 'period', holds: '' }, Object.assign({ holds: 'Measurement', unit: '' }, yMeta)],
    labels: { sheet: { layout: 'long', differs: 'given', together: false }, cols: [ID, GIVEN, PERIOD, yRole] } });
  const ask = (id, org, measure, groups, extra) => ({ org, measure, groups, flow: { rows: {}, choice: Object.assign({ id, k: groups.length, factors: 'one', period: true }, extra || {}) } });
  function lcw(s) { return String(s).charAt(0).toLowerCase() + String(s).slice(1); }
  /* the two hydrogen-water studies: each participant drank hydrogen-rich water (HRW) in one session and placebo (Pla) in the other, the order in "First water" */
  const WATER = { HRW: 'hydrogen water', Pla: 'placebo' }, other = w => (w === 'HRW' ? 'Pla' : 'HRW');
  const sessions = (people, readings, pick) => { const first = Object.fromEntries(people.map(r => [r.Participant, r['First water']]));
    return readings.filter(pick).map(r => { const s = r.Testing === 'Testing 1' ? 1 : 2, w = s === 1 ? first[r.Participant] : other(first[r.Participant]); return { u: r.Participant.replace('Participant ', 'P'), c: WATER[w], p: s, r }; }); };
  const ATH = 'Botek M, Krejčí J, Sládečková B. Dataset for "Autonomic cardiac regulation in response to exercise and molecular hydrogen administration in well-trained athletes". Zenodo, doi:10.5281/zenodo.20492716. CC BY 4.0; the RMSSD and LF power of the standing position 30 min after the morning session, from the HRV sheet (labels filled down, units moved into the column names).';
  const athRows = sessions(ds('hydrogen-athletes-participants.csv'), ds('hydrogen-athletes-hrv.csv'), r => r.Phase === 'MS + 30 min');
  const fin = r => r.u && r.y !== '' && r.y !== undefined;
  const xo = athRows.map(q => ({ u: q.u, c: q.c, p: q.p, y: q.r['RMSSD sta (ms)'] })).filter(fin), lo = athRows.map(q => ({ u: q.u, c: q.c, p: q.p, y: q.r['LF sta (ms2)'] })).filter(fin);
  const both = rows => { const n = {}; rows.forEach(r => { n[r.u] = (n[r.u] || 0) + 1; }); return rows.filter(r => n[r.u] === 2); };
  add('xover', { title: 'Heart-rate variability after hydrogen-rich water and placebo in trained athletes', question: 'Does drinking hydrogen-rich water change RMSSD, a measure of heart-rate variability, compared with placebo, when each athlete has both in turn?', source: ATH, licence: 'CC BY 4.0',
    rows: `All ${both(xo).length / 2} athletes with a reading in both sessions: RMSSD standing, 30 min after the morning session. Each had both waters, a week apart, in an order drawn by lot.`,
    spec: Object.assign({ id: 'xover' }, turn(both(xo), 'Athlete', 'Water', 'RMSSD standing (ms)', M('ms'), { what: 'RMSSD standing', unit: 'millisecond (ms)' }, 'one athlete'), { answers: ask('xover', 'athlete', 'RMSSD standing', ['placebo', 'hydrogen water']) }) });
  add('logxover', { title: 'Low-frequency heart-rate power after hydrogen-rich water and placebo in trained athletes', question: 'By what factor does drinking hydrogen-rich water change the low-frequency power of heart-rate variability, compared with placebo?', source: ATH, licence: 'CC BY 4.0',
    rows: `All ${both(lo).length / 2} athletes with a reading in both sessions: LF power standing, 30 min after the morning session. Power is always positive and right-skewed, so it is compared as a ratio.`,
    spec: Object.assign({ id: 'logxover' }, turn(both(lo), 'Athlete', 'Water', 'LF power standing (ms2)', M('ms2'), { what: 'LF power standing', unit: 'ms2' }, 'one athlete'), { answers: ask('logxover', 'athlete', 'LF power standing', ['placebo', 'hydrogen water']) }) });
  const FIN = 'Sládečková B, Krejčí J, Bajgar R, Botek M. Dataset for "Hydrogen-rich water as a performance enhancing aid in national-level finswimmers: A randomized, double-blind, placebo-controlled crossover study". Zenodo, doi:10.5281/zenodo.18184954. CC BY 4.0; the RPE of the afternoon session, from the RPE sheet (labels filled down).';
  const rpe = both(sessions(ds('hydrogen-finswimmers-participants.csv'), ds('hydrogen-finswimmers-rpe.csv'), r => r.Phase === 'AS').map(q => ({ u: q.u, c: q.c, p: q.p, y: q.r['RPE (points)'] })).filter(fin));
  add('xoverrank', { title: 'Perceived exertion after hydrogen-rich water and placebo in finswimmers', question: 'Does drinking hydrogen-rich water change how hard finswimmers rate the afternoon session (Borg scale 1 to 10), compared with placebo?', source: FIN, licence: 'CC BY 4.0',
    rows: `All ${rpe.length / 2} finswimmers, each rating the afternoon session after each water (Borg scale 1 to 10), in an order drawn by lot.`,
    spec: Object.assign({ id: 'xoverrank' }, turn(rpe, 'Swimmer', 'Water', 'Exertion (1 to 10)', { role: 'measure', sort: 'score' }, { what: 'exertion', unit: '' }, 'one swimmer'), { answers: ask('xoverrank', 'swimmer', 'Exertion', ['placebo', 'hydrogen water']) }) });
  /* sildenafil for Raynaud phenomenon: n-of-1 blocks of three weeks (placebo, low dose, high dose in a random order); the first block of each patient, the mean daily score of each week */
  const PROFIL = 'Roustit M, Giai J, Gaget O, et al. Data from: On-demand sildenafil as a treatment for Raynaud phenomenon: a series of n-of-1 trials. Zenodo 4935051 (Dryad doi:10.5061/dryad.c670tq2). CC0 1.0.';
  const TTT = { 1: 'placebo', 2: 'low dose', 3: 'high dose' }, wk = {};
  for (const r of ds('sildenafil-raynaud-profil.tsv', '\t')) { if (r.cycle_patient !== '1' || num(r.rcs) === null) continue; const k = r.id_total + '|' + r.ttt; (wk[k] = wk[k] || { u: r.id_total, t: r.ttt, p: r.ordre, s: 0, n: 0 }); wk[k].s += num(r.rcs); wk[k].n++; }
  const per = {}; Object.values(wk).forEach(w => { (per[w.u] = per[w.u] || []).push(w); });
  const c3 = Object.keys(per).map(Number).sort((a, b) => a - b).filter(u => per[u].length === 3).flatMap(u => per[u].sort((a, b) => a.t - b.t).map(w => ({ u: 'R' + String(u).padStart(2, '0'), c: TTT[w.t], p: w.p, y: (w.s / w.n).toFixed(2) })));
  add('crossover3', { title: 'Raynaud attack score on placebo, low-dose and high-dose sildenafil', question: 'Does on-demand sildenafil lower the daily Raynaud score, when each patient has placebo, a low dose and a high dose, one week each, in a random order?', source: PROFIL, licence: 'CC0',
    rows: `The first three-week block of each of the ${c3.length / 3} patients: the mean daily Raynaud condition score (0 to 10) of each week, rounded to 2 decimals.`,
    spec: Object.assign({ id: 'crossover3' }, turn(c3, 'Patient', 'Treatment', 'Daily Raynaud score (0 to 10)', M(''), { what: 'daily Raynaud score', unit: '' }, 'one patient'), { answers: ask('crossover3', 'patient', 'Daily Raynaud score', ['placebo', 'low dose', 'high dose']) }) });
  /* the lung flute crossover: A video instruction only, B the Lung Flute ECO; sputum volume over 1 mL (yes or no) by a blinded reader in each period; one site */
  const FLUTE = 'Mbuli C, Vuchas C, Konso J, et al. Data from: Use of the lung flute ECO to assist in sputum collection for tuberculosis testing: a randomized crossover trial. Zenodo 10853589 (Dryad doi:10.5061/dryad.b8gtht7m7). CC0 1.0.';
  const ARM = { A: 'video only', B: 'lung flute' };
  const mg = ds('lung-flute-eco.csv').filter(r => r.SiteNum === '8' && r.screen_failure2 === '0' && ['0', '1'].includes(r.sputum_loc_vol1) && ['0', '1'].includes(r.sputum_loc_vol2))
    .flatMap(r => { const [a, b] = r.admin_seq.split('-'); return [{ u: 'L' + r.Number, c: ARM[a], p: 1, y: r.sputum_loc_vol1 === '1' ? 'yes' : 'no' }, { u: 'L' + r.Number, c: ARM[b], p: 2, y: r.sputum_loc_vol2 === '1' ? 'yes' : 'no' }]; });
  add('mainlandgart', { title: 'Sputum over 1 mL with and without the lung flute', question: 'Does the Lung Flute ECO make a sputum sample over 1 mL more likely than video instruction alone, when each person tries both, in a random order?', source: FLUTE, licence: 'CC0',
    rows: `All ${mg.length / 2} people at site 8 who were not screen failures and had both sputum volumes read by the blinded local reader. Yes when the sample was over 1 mL.`,
    spec: Object.assign({ id: 'mainlandgart' }, turn(mg, 'Person', 'Method', 'Sputum over 1 mL', { role: 'measure', sort: 'yesno' }, { what: 'sputum over 1 mL', unit: '' }, 'one person'), { answers: ask('mainlandgart', 'person', 'Sputum over 1 mL', ['video only', 'lung flute']) }) });
}
/* crossovertime: trained runners, time to exhaustion at maximal aerobic speed after hydrogen-rich water and after placebo, one test each (Test 1, 2 = the period);
   every runner reached exhaustion, so every time is an event (no censoring) */
{ const RUN = 'Valenta M, Botek M, Krejčí J, McKune A, Sládečková B, Neuls F, Bajgar R, Klimešová I (2022) Acute pre-exercise hydrogen rich water intake does not improve running performance at maximal aerobic speed in trained track and field runners: A randomized, double-blind, placebo-controlled crossover study. PLoS ONE 17(12): e0279307, doi:10.1371/journal.pone.0279307. S2 File. CC BY 4.0; time to exhaustion converted from the minutes:seconds Excel keeps as a time of day to seconds.';
  const W2 = { HRW: 'hydrogen water', Placebo: 'placebo' }, runs = ds('hydrogen-runners-tte.csv');
  add('crossovertime', { title: 'Time to exhaustion after hydrogen-rich water and placebo in trained runners', question: 'Does drinking hydrogen-rich water before running at maximal aerobic speed change how soon runners reach exhaustion, compared with placebo, when each runner has both in turn?', source: RUN, licence: 'CC BY 4.0',
    rows: `All ${new Set(runs.map(r => r.Participant)).size} runners, two tests each (the test number is the period). Every runner ran to exhaustion, so no time is censored.`,
    spec: { id: 'crossovertime', csv: csvText(['Runner', 'Water', 'Period', 'Time to exhaustion (s)', 'Exhausted'], runs.map(r => ['R' + String(r.Participant).padStart(2, '0'), W2[r.Water], r.Test, r['TTE (s)'], 'yes'])),
      meta: [{ what: 'one runner', holds: 'Animal code' }, { what: 'water', holds: 'Group' }, { what: 'period', holds: '' }, { what: 'time to exhaustion', holds: 'Measurement', unit: 'second (s)' }, { what: 'exhausted', holds: '' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: false }, cols: [ID, GIVEN, { role: 'date' }, M('s', { sort: 'time' }), { role: 'event', sort: 'yesno' }] },
      answers: { org: 'runner', measure: 'Time to exhaustion', groups: ['placebo', 'hydrogen water'], flow: { rows: {}, choice: { id: 'crossovertime', k: 2, factors: 'one', period: true } } } } });
}
/* splitsex: finishing pigs, five to a pen with both sexes in every pen, one diet per pen; the control diet and the highest ferrous-sulfate dose */
{ const PIGS = 'Qiao D, Li Y, Dong Y, Wang R, Chen G, Li J, Chen J, Liu X. Iron-Source and Graded Dietary Iron Supplementation in Finishing Pigs: Growth Performance, Iron Status, Muscle Myoglobin, and Meat Quality. Zenodo, doi:10.5281/zenodo.24283277. CC BY 4.0; DATA/02_Animal_Records_Deidentified.csv, the control and FS120 pens only.';
  const DIET = { CON: 'control', FS120: 'iron 120 mg/kg' }, SEXW = { Barrow: 'barrow', Gilt: 'gilt' };
  const pigs = ds('pigs-iron-animals.csv').filter(r => DIET[r.Treatment]).sort((a, b) => (a.Treatment === 'CON' ? 0 : 1) - (b.Treatment === 'CON' ? 0 : 1) || a.Pen_ID.localeCompare(b.Pen_ID) || a.Pig_ID.localeCompare(b.Pig_ID));
  add('splitsex', { title: 'Daily gain of finishing pigs on a control diet and on added iron, barrows and gilts in every pen', question: 'Does adding 120 mg/kg of iron (ferrous sulfate) to the diet change how fast finishing pigs grow, and does it act differently in barrows and gilts? The diet was given to whole pens.', source: PIGS, licence: 'CC BY 4.0',
    rows: `All ${pigs.length} pigs in the ${new Set(pigs.map(r => r.Pen_ID)).size} pens on the control diet or on 120 mg/kg ferrous sulfate: average daily gain from the start to the end of the trial. Every pen held both barrows and gilts.`,
    spec: { id: 'splitsex', csv: csvText(['Pig', 'Pen', 'Diet', 'Sex', 'Daily gain (kg/d)'], pigs.map(r => [r.Pig_ID, r.Pen_ID, DIET[r.Treatment], SEXW[r.Sex], r.ADG_kg_d])),
      meta: [{ what: 'one pig', holds: 'Animal code' }, { what: 'pen', holds: '' }, { what: 'diet', holds: 'Group' }, { what: 'sex', holds: '' }, { what: 'daily gain', holds: 'Measurement', unit: 'kilogram per day (kg/d)' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: true }, cols: [ID, { role: 'holder' }, GIVEN, { role: 'kind' }, M('kg/d')] },
      answers: { org: 'pig', measure: 'Daily gain', groups: ['control', 'iron 120 mg/kg'], flow: { rows: {}, choice: { id: 'splitsex', k: 2, factors: 'two', summary: 'mean', sexWithin: true } } } } });
}
/* ---- the strata tests (job allow-for, 6 Dec 2026): the groups compared inside each stratum of what is taken into account (labelled given,
   compare: 'allow', as the panel's C31 sets it). NHANES adults (CC0) and the transgenerational-diet flies (CC0); real rows only ---- */
{ const band = r => { const a = num(r.RIDAGEYR); return a < 40 ? '20 to 39' : a < 60 ? '40 to 59' : '60 or over'; };
  const ALLOW = { role: 'given', compare: 'allow' }, yn = v => (v === '1' ? 'yes' : 'no');
  const choice = (id, k) => ({ rows: {}, choice: { id, k, factors: 'one', blocks: 1, blockRoles: [{ col: 'other', role: 'block' }] } });
  const ht = every(NH.filter(r => r.any_ht === '0' || r.any_ht === '1'), 10, 400), cd = every(NH.filter(r => num(r.chronic_disease_count) !== null), 10, 400);
  const nhRows = 'Every 10th adult (20 years or older) in the 5,000-person sample with the value, at most 400. These are survey data: the groups were not given anything, so the result describes them and says nothing of cause.';
  add('cmh', { title: 'High blood pressure in women and men, by age band', question: 'Is high blood pressure more common in men than in women, once age is taken into account?', source: SRC.nhanes, licence: 'CC0', rows: nhRows,
    spec: { id: 'cmh', csv: csvText(['Person', 'Sex', 'Age band', 'High blood pressure'], ht.map(r => ['P' + r.SEQN, nhSex(r), band(r), yn(r.any_ht)])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'sex', holds: 'Group' }, { what: 'age band', holds: '' }, { what: 'high blood pressure', holds: 'Measurement' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, ALLOW, { role: 'measure', sort: 'yesno' }] }, planned: { control: 'female' },
      answers: { org: 'person', measure: 'High blood pressure', groups: ['female', 'male'], flow: choice('cmh', 2) } } });
  add('gcmh', { title: 'High blood pressure by age band, women and men apart', question: 'Does high blood pressure differ between three age bands, once sex is taken into account?', source: SRC.nhanes, licence: 'CC0', rows: nhRows,
    spec: { id: 'gcmh', csv: csvText(['Person', 'Age band', 'Sex', 'High blood pressure'], ht.map(r => ['P' + r.SEQN, band(r), nhSex(r), yn(r.any_ht)])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'age band', holds: 'Group' }, { what: 'sex', holds: '' }, { what: 'high blood pressure', holds: 'Measurement' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, ALLOW, { role: 'measure', sort: 'yesno' }] }, planned: { control: '20 to 39' },
      answers: { org: 'person', measure: 'High blood pressure', groups: ['20 to 39', '40 to 59', '60 or over'], flow: choice('gcmh', 3) } } });
  add('vanelteren', { title: 'Chronic diseases in women and men, by age band', question: 'Do men have more chronic diseases than women, once age is taken into account?', source: SRC.nhanes, licence: 'CC0', rows: nhRows,
    spec: { id: 'vanelteren', csv: csvText(['Person', 'Sex', 'Age band', 'Chronic disease count'], cd.map(r => ['P' + r.SEQN, nhSex(r), band(r), num(r.chronic_disease_count)])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'sex', holds: 'Group' }, { what: 'age band', holds: '' }, { what: 'chronic disease count', holds: 'Measurement' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, ALLOW, { role: 'measure', sort: 'count' }] }, planned: { control: 'female' },
      answers: { org: 'person', measure: 'Chronic disease count', groups: ['female', 'male'], flow: choice('vanelteren', 2) } } });
  add('vanelteren3', { title: 'Chronic diseases by age band, women and men apart', question: 'Does the number of chronic diseases differ between three age bands, once sex is taken into account?', source: SRC.nhanes, licence: 'CC0', rows: nhRows,
    spec: { id: 'vanelteren3', csv: csvText(['Person', 'Age band', 'Sex', 'Chronic disease count'], cd.map(r => ['P' + r.SEQN, band(r), nhSex(r), num(r.chronic_disease_count)])),
      meta: [{ what: 'one person', holds: 'Animal code' }, { what: 'age band', holds: 'Group' }, { what: 'sex', holds: '' }, { what: 'chronic disease count', holds: 'Measurement' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, ALLOW, { role: 'measure', sort: 'count' }] }, planned: { control: '20 to 39' },
      answers: { org: 'person', measure: 'Chronic disease count', groups: ['20 to 39', '40 to 59', '60 or over'], flow: choice('vanelteren3', 3) } } });
  const SUG = { LS: 'low sugar', HS: 'high sugar' }, fl = ds('drosophila-transgenerational-diet-longevity.csv').filter((_, i) => i % 5 === 0);
  add('stratlogrank', { title: 'Lifespan of fruit flies on two diets, females and males apart', question: 'Do flies on a high-sugar diet die sooner than flies on a low-sugar diet, once sex is taken into account?',
    source: 'Camilleri, Piper, Robker and Dowling, Sex-specific transgenerational effects of diet on offspring life history and physiology; Zenodo 10836193 (Dryad). CC0.', licence: 'CC0',
    rows: 'Every 5th fly of the file (second-generation flies), 566 flies; every fly was followed until it died, so none is censored. Flies of one vial share conditions, so the P value is optimistic.',
    spec: { id: 'stratlogrank', csv: csvText(['Fly', 'Own diet', 'Sex', 'Age at death (days)', 'Died'], fl.map((r, i) => ['F' + String(i + 1).padStart(3, '0'), SUG[r.own_diet], r.sex === 'F' ? 'female' : 'male', r.age, 'yes'])),
      meta: [{ what: 'one fly', holds: 'Animal code' }, { what: 'own diet', holds: 'Group' }, { what: 'sex', holds: '' }, { what: 'age at death', holds: 'Measurement', unit: 'day (d)' }, { what: 'died', holds: '' }],
      labels: { sheet: LONG, cols: [ID, GIVEN, ALLOW, M('d', { sort: 'time' }), { role: 'event', sort: 'yesno' }] }, planned: { control: 'low sugar' },
      answers: { org: 'fly', measure: 'Age at death', groups: ['low sugar', 'high sugar'], flow: choice('stratlogrank', 2) } } });
}
/* ---- icluster (job allow-for, 6 Dec 2026): deaths seen only at checks, flies sharing flasks; DGRP lifespan (CC0). Each fly's last check alive is the
   flask's previous recorded day (a death or a removal in that flask), 0 before the first; a fly removed before death has "Found dead" empty with the
   reason "Lost" (tally/QUESTIONS.md, 6 Dec 2026) ---- */
{ const L = ds('dgrp/drosophila-dgrp-diet-lifespan.csv'), cnt = {};
  for (const r of L) cnt[r.line] = (cnt[r.line] || 0) + 1;
  const lines = Object.entries(cnt).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2).map(x => x[0]), rows = L.filter(r => lines.includes(r.line));
  const days = {}, key = r => r.line + '-' + r.diet + '-' + r.rep;
  for (const r of rows) (days[key(r)] = days[key(r)] || new Set()).add(+r.age);
  const prev = r => { const d = [...days[key(r)]].filter(x => x < +r.age).sort((x, y) => y - x); return d.length ? d[0] : 0; };
  const DIET = { c: 'control', r: 'restricted' }, blanks = rows.map((r, row) => (r.event === '1' ? null : { row, why: 'lost_to_follow', text: '' })).filter(Boolean);
  add('icluster', { title: 'Lifespan of two fly lines on a control or restricted diet, deaths seen at checks', question: 'Does diet restriction change survival more in one fly line than in the other, when deaths are seen only at checks and flies share flasks?',
    source: 'Chen et al., The role of genetic variation in shaping phenotypic responses to diet in aging Drosophila melanogaster (2025); Dryad doi:10.5061/dryad.0zpc8679m. CC0.', licence: 'CC0',
    rows: `The two DGRP lines with the most flies (${lines.join(' and ')}), both diets, three flasks each (12 flasks, ${rows.length} flies). Each death was recorded at a check; the day last seen alive is the flask's previous recorded day, so an interval may be longer than the real one. Flies removed before death are "Lost".`,
    spec: { id: 'icluster', csv: csvText(['Fly', 'Flask', 'Diet', 'Line', 'Last seen alive (days)', 'Found dead (days)'], rows.map((r, i) => ['F' + String(i + 1).padStart(4, '0'), key(r), DIET[r.diet], 'line ' + r.line, r.event === '1' ? prev(r) : r.age, r.event === '1' ? r.age : ''])),
      meta: [{ what: 'one fly', holds: 'Animal code' }, { what: 'flask', holds: '' }, { what: 'diet', holds: 'Group' }, { what: 'line', holds: '' }, { what: 'last seen alive', holds: '', unit: 'day (d)' }, { what: 'found dead', holds: '', unit: 'day (d)' }],
      labels: { sheet: { layout: 'long', differs: 'given', together: true }, cols: [ID, { role: 'holder' }, GIVEN, GIVEN, { role: 'seenalive', unit: 'd' }, { role: 'founddead', unit: 'd', blanks }] }, planned: { control: 'control' },
      answers: { org: 'fly', measure: 'Lifespan', groups: ['control', 'restricted'], flow: { rows: {}, choice: { id: 'icluster', k: 2, factors: 'two', cluster: true, controls: 1 } } } } }); }
export default SPECS;
