// Builds docs/jobs/external-check-2026-12-04/BLIND-CHECK-FIXTURE.json: for each of the 203 cases (CASES.csv) and 33 datasets
// (DATA/S*/README.md) the facts that TrialChoice.choose() needs, or "not encoded" with the reason. Facts come only from
// design_facts, the case text, or the dataset README sentence; a case whose aim/route has no chooser fact yet is not encoded.
// Run from tally/: node tools/blind-check-fixture.mjs   (writes the fixture; tests/blind-check.test.mjs only reads it).
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const DIR = path.join(import.meta.dirname, '..', 'docs', 'jobs', 'external-check-2026-12-04');
const csv = (txt) => { const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) { const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; r.push(c); c = ''; if (r.length > 1 || r[0] !== '') rows.push(r); r = []; } else c += ch; }
  if (c !== '' || r.length) { r.push(c); rows.push(r); }
  const h = rows.shift(); return rows.map((x) => Object.fromEntries(h.map((k, i) => [k, x[i] ?? ''])));
};
const NOUN = { 'animals': ['mice', 'mouse'], 'people': ['participants', 'participant'], 'plants': ['plants', 'plant'], 'cultured cells': ['cells', 'cell'], 'materials or objects': ['samples', 'sample'], 'small organisms (flies, larvae, fish)': ['larvae', 'larva'], 'eggs or sperm': ['eggs', 'egg'] };
const KIND = { 'a number on a scale': 'number', 'counts': 'count', 'ranked grades': 'score', 'yes or no': 'yesno', 'unordered categories': 'category', 'time until an event': 'time' };
const wordsOf = (s) => { const [subjects, subject] = NOUN[s] || ['subjects', 'subject']; return { subjects, subject, holder: 'holder', holders: 'holders', measure: 'the measure' }; };

const W = (s, p, m) => ({ subjects: p, subject: s, holder: 'holder', holders: 'holders', measure: m });
const plants = W('plant', 'plants', 'height'), people = W('participant', 'participants', 'the rating'), athletes = W('athlete', 'athletes', 'the skill');
const nogroup = { grouped: false };
const cmp = (extra, words = plants) => ({ route: 'compare', facts: { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', second: 'no', sexQ: 'no', scale: 'raw', positive: true, words, ...extra } });
const obs = (o, words, kind) => ({ route: 'obs', facts: { differs: 'no', words, kind, obs: { holders: nogroup, ...o } } });

// Hand-encoded designs where the case text states what belongs to one side only (J6: a treatment wholly tied to a place, run, time, batch or person).
// levels [1,1]: one level on each side, none shared. Each entry cites the words of the case it rests on.
const TIED = {
  C064: ['incubator', [1, 1], 0, 'drug in incubator A and control in incubator B'],
  C065: ['shelf', [1, 1], 0, 'drug always on the top shelf'],
  C070: ['measurer', [1, 1], 0, 'one measures all drug mice and the other all controls'],
  C072: ['flask', [1, 1], 0, 'drug cells from one flask and control cells from another'],
  C073: ['rack', [1, 1], 0, 'diet A on the top rack and B on the bottom', { holders: { shared: true, perSide: 6, per: 4, H: 12 } }],
  C090: ['shelf', [1, 1], 0, 'all boxes of diet A on the top shelf and all of diet B on the bottom shelf', { holders: { shared: true, perSide: 6, per: 10, H: 12 } }],
  C094: ['oven', [1, 1], 0, 'all drug-loaded gels cured in oven A and all plain gels in oven B'],
  C096: ['paint lot', [1, 1], 0, 'each coating made from its own paint lot'],
  C097: ['room', [1, 1], 0, 'room A for the drug and room B for the control'],
  C099: ['recruitment period', [1, 1], 0, 'the drug group recruited first'],
  C115: ['delivery batch', [1, 1], 0, 'diet A from the first batch and diet B from the second'],
  C116: ['time of day', [1, 1], 0, 'drug in the morning to one group and in the afternoon to the other'],
  C119: ['preparation day', [1, 1], 0, 'one culture reused, strains prepared on different days'],
  C121: ['measurement day', [1, 1], 0, 'a different measurement day for each group'],
  C130: ['run', [1, 1], 0, 'drug in run 1 and control in run 2'],
  C131: ['room', [1, 1], 0, 'the drug always in room A'],
  C132: ['time of day', [1, 1], 0, 'drug in the mornings and control in the afternoons'],
  C133: ['bench', [1, 1], 0, 'one treatment per bench, two benches'],
  C176: ['building', [1, 1], 0, 'classes in two buildings, one building per method', { holders: { shared: true, perSide: 6, per: 20, H: 12 } }],
};

// Explicit encodings for cases whose design_facts + description specify holders, blocks, pools, repeats, covariates,
// second factors, sex, exposure, crossover, repeated times, or observed/agreement/relate/predict/fixed routes.
const blk = (col, label, levels = 2) => ({ blocks: [{ col, label, levels }] });
const hld = (perSide = 6, per = 4) => ({ holders: { shared: true, perSide, per, H: perSide * 2 } });
const pool = (one = 'pool') => ({ rowUnit: { one, pooled: true } });
const unit = (one) => ({ rowUnit: { one, pooled: false } });

const SPECIAL = {
  // One-group against fixed value / expected share (obs routes)
  C001: (w) => ({ ...obs({ route: 'fixed', kind: 'number', fixed: 100 }, w, 'number'), evidence: 'one steel batch against specified value' }),
  C041: (w) => ({ ...obs({ route: 'share', kind: 'yesno', share: { ok: true, parts: [90, 10] } }, w, 'yesno'), evidence: 'seed germination share against 90%' }),
  // Trends across ordered levels (compared as 3+ amounts with B2 caution in chooser)
  C008: (w) => ({ ...cmp({ amounts: 'amounts' }, w), evidence: 'four increasing temperatures, looking for trend' }),
  C019: (w) => ({ ...cmp({ kind: 'yesno', amounts: 'amounts' }, w), evidence: 'tumour yes/no at four increasing doses' }),
  // Two-factor, repeated, mixed, blocked, exposure, covariate
  C010: (w) => ({ ...cmp({ second: 'yes', secondInfo: { name: 'pressure', levels: 2, crossed: 'yes' } }, w), evidence: '2 temperatures x 2 pressures, every combination' }),
  C011: (w) => ({ ...cmp({ cross: 'before', amounts: 'others' }, w), evidence: 'same volunteers at four times after a dose' }),
  C012: (w) => ({ ...cmp({ when: 'set', course: 'course' }, w), evidence: 'two training groups, each volunteer tested at three times' }),
  C014: (w) => ({ ...cmp({ amounts: 'others', ...blk('strip', 'field strip', 5) }, w), evidence: 'three wheat varieties in five field strips' }),
  C015: (w) => ({ ...cmp(hld(6, 20), w), evidence: 'whole classes allocated to two programmes' }),
  C020: (w) => ({ ...cmp({ kind: 'yesno', cross: 'before', amounts: 'others' }, w), evidence: 'pass/fail under three conditions, same volunteers' }),
  C021: (w) => ({ ...cmp({ kind: 'score', cross: 'before', amounts: 'others' }, w), evidence: 'preference rank of three feeds, same animals' }),
  C022: (w) => ({ ...cmp({ kind: 'category', amounts: 'others' }, w), evidence: 'four bird species across three bait types' }),
  C023: (w) => ({ ...cmp({ kind: 'count', amounts: 'others', exposure: 'varies' }, w), evidence: 'insects per trap over different numbers of nights' }),
  C024: (w) => ({ ...cmp({ kind: 'time' }, w), evidence: 'time to death of mice on two diets' }),
  C025: (w) => ({ ...cmp({ kind: 'time', covariate: true }, w), evidence: 'time to relapse allowing for age' }),
  // Relate / dose-response / predict / agree / observed
  C026: (w) => ({ ...obs({ route: 'relate', kind: 'number', kind2: 'number', labelA: 'leaf size', labelB: 'altitude' }, w, 'number'), evidence: 'leaf size and altitude across sampled plants' }),
  C027: (w) => ({ ...cmp({ amounts: 'amounts', amountLevels: [1, 2, 3, 4, 5] }, w), evidence: 'enzyme activity at five doses set by experimenter' }),
  C028: (w) => ({ ...obs({ route: 'explain', kind: 'number', explainers: 4 }, w, 'number'), evidence: 'predict lung function from four facts' }),
  C029: (w) => ({ ...obs({ route: 'explain', kind: 'yesno', explainers: 5 }, w, 'yesno'), evidence: 'predict surgical complication from five facts' }),
  C030: (w) => ({ ...obs({ route: 'explain', kind: 'score', explainers: 3 }, w, 'score'), evidence: 'predict injury grade from three measurements' }),
  C031: (w) => ({ ...obs({ route: 'agree', kind: 'number', kind2: 'number' }, w, 'number'), evidence: 'two instruments measuring the same blood glucose' }),
  C033: (w) => ({ ...obs({ route: 'agree', kind: 'yesno', kind2: 'yesno', rate: true }, w, 'yesno'), evidence: 'two pathologists calling each slide malignant or not' }),
  C035: (w) => ({ ...obs({ route: 'agree', kind: 'score', kind2: 'score', rate: true }, w, 'score'), evidence: 'two clinicians grading each x-ray mild/moderate/severe' }),
  C039: (w) => ({ ...obs({ route: 'groups', kind: 'yesno', groups: { labels: ['case', 'control'], by: 'other', mixed: false } }, w, 'yesno'), evidence: 'case-control past solvent exposure' }),
  C040: (w) => ({ ...cmp({ kind: 'yesno', cross: 'matched' }, w), evidence: 'matched case-control pairs, binary exposure' }),
  C042: (w) => ({ ...cmp({ kind: 'yesno', ...hld(6, 20) }, w), evidence: 'villages allocated to water programme, diarrhoea yes/no' }),
  C043: (w) => ({ ...obs({ route: 'groups', kind: 'yesno', groups: { labels: ['exposed', 'unexposed'], by: 'other', mixed: false } }, w, 'yesno'), evidence: 'cohort workers exposed vs unexposed, lung complaint' }),
  C045: (w) => ({ ...cmp({ several: { rule: 'ns', items: [{ label: 'outcome 1', kind: 'number', role: 'main' }, { label: 'outcome 2', kind: 'number', role: 'main' }, { label: 'outcome 3', kind: 'number', role: 'main' }] } }, w), evidence: 'three equally important outcomes, multiplicity rule unstated' }),
  C046: (w) => ({ ...obs({ route: 'relate', kind: 'number', kind2: 'number', labelA: 'body mass', labelB: 'age' }, w, 'number'), evidence: 'body mass and age in wildlife database' }),
  C047: (w) => ({ ...obs({ route: 'relate', kind: 'score', kind2: 'number', labelA: 'symptom grade', labelB: 'pollutant level' }, w, 'score'), evidence: 'symptom grade against pollutant level' }),
  C048: (w) => ({ ...cmp({ cross: 'before' }, w), evidence: 'one half of each leaf sprayed, the other half not' }),
  C049: (w) => ({ ...cmp({ kind: 'yesno', amounts: 'amounts' }, w), evidence: 'sex ratio in three incubation regimes vs usual' }),
  C050: (w) => ({ ...cmp({ kind: 'count' }, w), evidence: 'colonies per plate under two media, same area and time' }),
  C053: (w) => ({ ...cmp({ cross: 'both' }, w), evidence: 'same patients get both treatments, half in each order' }),
  C054: (w) => ({ ...cmp({ ...hld(6, 4), second: 'yes', secondInfo: { name: 'drug', levels: 2, crossed: 'yes' } }, w), evidence: 'diet per cage, drug per mouse (split-plot)' }),
  C057: (w) => ({ ...cmp(blk('class', 'class', 6), w), evidence: 'pupils allocated singly but taught in shared classes' }),
  C058: (w) => ({ ...cmp({ cross: 'both', amounts: 'amounts' }, w), evidence: 'reaction time after three doses, same volunteers, three sessions' }),
  C059: (w) => ({ ...obs({ route: 'explain', kind: 'yesno', explainers: 3 }, w, 'yesno'), evidence: 'prediction model for complication, external validation' }),
  // Sex, pools, repeats, blocks, holders, three-way
  C060: (w) => ({ ...cmp({ sexQ: 'allow' }, w), evidence: 'mice of both sexes, sex as a block' }),
  C061: (w) => ({ ...cmp({ sexQ: 'yes' }, w), evidence: 'mice of both sexes, does drug effect differ by sex' }),
  C062: (w) => ({ ...cmp(pool('tube'), w), evidence: 'flies pooled 20 per tube, drug per tube' }),
  C063: (w) => ({ ...cmp({ reps: { n: 3 } }, w), evidence: 'western blot read three times, one value per mouse' }),
  C066: (w) => ({ ...cmp(blk('run', 'run', 3), w), evidence: 'cells, both treatments in every run, positions at random' }),
  C067: (w) => ({ ...cmp(hld(6, 6), w), evidence: 'pups measured, drug given to dams (litters)' }),
  C068: (w) => ({ ...cmp(unit('cage'), w), evidence: 'food intake measured for whole cage, diet per cage' }),
  C069: (w) => ({ ...cmp(blk('measurer', 'measurer', 2), w), evidence: 'two measurers, each measuring half of both treatments' }),
  C071: (w) => ({ ...cmp(blk('day', 'start day', 3), w), evidence: 'cells from one culture per start day, both treatments each day' }),
  C074: (w) => ({ ...cmp(hld(2, 4), w), evidence: 'cages allocated to two diets, only two cages per diet' }),
  C075: (w) => ({ ...cmp({}, w), evidence: 'mice drug or control, 20 ordered (underpowered planning)' }),
  C076: (w) => ({ ...cmp({ reps: { n: 3 } }, w), evidence: 'three raters each score tumour of every mouse' }),
  C077: (w) => ({ ...cmp({ sexQ: 'yes', second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' } }, w), evidence: 'drug x diet x sex three-way factorial' }),
  C078: (w) => ({ ...cmp(pool('pool'), w), evidence: 'blood serum pooled from five mice per sample, diet per pool' }),
  C079: (w) => ({ ...cmp({ sexQ: 'allow', second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' } }, w), evidence: 'drug and diet crossed, sex as a block' }),
  C080: (w) => ({ ...obs({ route: 'groups', kind: 'number', groups: { labels: ['G1', 'G2', 'G3'], by: 'line', mixed: false } }, w, 'number'), evidence: 'body weight across three mouse genotypes' }),
  C081: (w) => ({ ...cmp({ sexQ: 'nd' }, w), evidence: 'mice, sex not decided yet' }),
  C082: (w) => ({ ...cmp(hld(6, 2), w), evidence: 'serum pooled within each cage, diet per cage' }),
  C083: (w) => ({ ...cmp({ ...hld(6, 4), reps: { n: 3 } }, w), evidence: 'three raters score every mouse, mice in cages, diet per cage' }),
  C084: (w) => ({ ...cmp({ ...hld(6, 4), reps: { n: 3 } }, w), evidence: 'western blot read three times per mouse, mice in cages, diet per cage' }),
  C085: (w) => ({ ...cmp({ ...hld(6, 2), reps: { n: 4 } }, w), evidence: 'serum pooled within cages, read twice by two raters, diet per cage' }),
  C086: (w) => ({ ...cmp(pool('pool'), w), evidence: 'pooled serum from three mice per sample, diet per pool' }),
  C087: (w) => ({ ...cmp(pool('lane'), w), evidence: 'western blot on pooled mouse tissue, diet per lane' }),
  C089: (w) => ({ ...cmp({ ...hld(6, 10), ...blk('shelf', 'shelf', 2) }, w), evidence: 'silkworm boxes on two shelves, every diet on both shelves' }),
  C091: (w) => ({ ...cmp({}, w), evidence: 'zebrafish larvae one per well, wells at random on one plate' }),
  C092: (w) => ({ ...cmp({ ...pool('vial'), ...blk('incubator', 'incubator', 2) }, w), evidence: 'flies pooled per vial across two incubators, every diet in both' }),
  C093: (w) => ({ ...cmp(blk('oven', 'oven', 2), w), evidence: 'hydrogels cured in two ovens, both formulations in each oven' }),
  C095: (w) => ({ ...cmp(blk('day', 'batch day', 4), w), evidence: 'steel coupons heat-treated in one batch per day, both treatments each day' }),
  C098: (w) => ({ ...cmp(blk('room', 'room', 2), w), evidence: 'people tested in two rooms, each condition in both rooms' }),
  C100: (w) => ({ ...cmp(blk('day', 'day', 4), w), evidence: 'people measured on several days, every treatment on every day' }),
  C101: (w) => ({ ...cmp({ reps: { n: 3 } }, w), evidence: 'qPCR three wells per sample, one value per sample used' }),
  C102: (w) => ({ ...cmp({ ...pool('pool'), reps: { n: 2 } }, w), evidence: 'ELISA on pooled serum, two wells per pool, diet per pool' }),
  C103: (w) => ({ ...cmp({ sexQ: 'allow' }, w), evidence: 'cell culture from donors of both sexes, sex as block' }),
  C104: (w) => ({ ...cmp({}, w), evidence: 'cell culture from one female donor' }),
  C105: (w) => ({ ...cmp({}, w), evidence: 'cell line of unknown donor sex' }),
  C106: (w) => ({ ...cmp({}, w), evidence: 'oocytes drug or control' }),
  C107: (w) => ({ ...cmp({ ...hld(6, 4), ...unit('cage'), second: 'yes', secondInfo: { name: 'drug', levels: 2, crossed: 'yes' } }, w), evidence: 'diet per cage, drug per mouse, food intake per cage' }),
  C108: (w) => ({ ...cmp({ ...hld(6, 4), second: 'yes', secondInfo: { name: 'drug', levels: 2, crossed: 'yes' } }, w), evidence: 'mice in cages, diet and drug both given per cage' }),
  C109: (w) => ({ ...cmp({}, w), evidence: 'mice on two treatments, one planned interim look' }),
  C110: (w) => ({ ...obs({ route: 'groups', kind: 'yesno', groups: { labels: ['case', 'control'], by: 'other', mixed: false } }, w, 'yesno'), evidence: 'case-control 1:3 solvent exposure' }),
  C113: (w) => ({ ...cmp(blk('run', 'run', 3), w), evidence: 'mice in three independent runs, drug and control in every run' }),
  C114: (w) => ({ ...cmp(blk('batch', 'delivery batch', 2), w), evidence: 'mice delivered in two batches, every diet in both' }),
  C117: (w) => ({ ...cmp({ ...hld(6, 4), unsure: [{ label: 'room', how: 'study', screen: 'r_check' }] }, w), evidence: 'mice in cages in two rooms with different temperatures, allocation unstated' }),
  C120: (w) => ({ ...obs({ route: 'agree', kind: 'number', kind2: 'number' }, w, 'number'), evidence: 'two methods on the same blood samples (agreement)' }),
  C122: (w) => ({ ...cmp({}, w), evidence: 'tumour weight in mice, already collected' }),
  C123: (w) => ({ ...cmp({}, w), evidence: 'systolic pressure in finished trial' }),
  C124: (w) => ({ ...cmp({}, w), evidence: 'hydrogel stiffness, already made' }),
  C125: (w) => ({ ...cmp({}, w), evidence: 'cell viability, results already looked at' }),
  C126: (w) => ({ ...cmp(unit('box'), w), evidence: 'leaf eaten per silkworm box, already collected' }),
  C127: (w) => ({ ...cmp(hld(6, 10), w), evidence: 'shoot length of seedlings ten per pot, already collected' }),
  C128: (w) => ({ ...obs({ route: 'groups', kind: 'yesno', groups: { labels: ['case', 'control'], by: 'other', mixed: false } }, w, 'yesno'), evidence: 'case-control 1:3 solvent exposure, already collected' }),
  C129: (w) => ({ ...cmp({}, w), evidence: 'mice already measured, a fifth lost before end' }),
  // New-study blocked plans (both treatments in every block)
  C134: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'mice measured morning and afternoon, both available' }),
  C135: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'people tested morning and afternoon, new study' }),
  C136: (w) => ({ ...cmp(blk('part', 'time of day', 2), w), evidence: 'seedlings read at two times of day, new study' }),
  C137: (w) => ({ ...cmp(blk('period', 'recruitment period', 3), w), evidence: 'people recruited over three periods, new study' }),
  C138: (w) => ({ ...cmp(blk('lot', 'paint lot', 2), w), evidence: 'coatings made from two paint lots, new study' }),
  C139: (w) => ({ ...cmp(blk('room', 'growth room', 2), w), evidence: 'seedlings measured in two growth rooms, new study' }),
  C140: (w) => ({ ...cmp(blk('incubator', 'incubator', 2), w), evidence: 'cells with two incubators available, new study' }),
  C141: (w) => ({ ...cmp(blk('run', 'run', 3), w), evidence: 'mice in three independent runs, new study' }),
  C142: (w) => ({ ...cmp(blk('batch', 'delivery batch', 2), w), evidence: 'mice delivered in two batches, new study' }),
  C143: (w) => ({ ...cmp(blk('day', 'start day', 3), w), evidence: 'cells grown on three start days, new study' }),
  C144: (w) => ({ ...cmp(blk('day', 'day', 2), w), evidence: 'people measured on two days, new study' }),
  C145: (w) => ({ ...cmp(blk('measurer', 'measurer', 2), w), evidence: 'two measurers each measuring every treatment' }),
  C146: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'mice measured in two parts of day, every treatment in both' }),
  C147: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'people tested in two parts of day, every treatment in both' }),
  C148: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'cells read in two parts of day, every treatment in both' }),
  C149: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'hydrogels tested in two parts of day, every treatment in both' }),
  // Pools & survival & clusters (C150-C203)
  C150: (w) => ({ ...cmp(pool('plate'), w), evidence: 'arabidopsis seedlings weighed in pools of ten, genotype per plate' }),
  C151: (w) => ({ ...cmp(pool('tube'), w), evidence: 'oocytes pooled twenty per tube, drug per tube' }),
  C152: (w) => ({ ...cmp(pool('pool'), w), evidence: 'saliva pooled from five people, treatment per pool' }),
  C153: (w) => ({ ...cmp(pool('pool'), w), evidence: 'cells from six wells pooled for RNA, drug per pool' }),
  C154: (w) => ({ ...cmp(pool('pool'), w), evidence: 'powder from five coupons pooled, coating per pool' }),
  C159: (w) => ({ ...cmp({ kind: 'time' }, w), evidence: 'time to death of mice on two diets' }),
  C160: (w) => ({ ...cmp({ kind: 'time' }, w), evidence: 'time to flowering of plants on two light regimes' }),
  C162: (w) => ({ ...cmp(hld(6, 25), w), evidence: 'pupils in classes of 25, method per class' }),
  C163: (w) => ({ ...cmp(hld(6, 10), w), evidence: 'seedlings ten to a pot, treatment per pot' }),
  C164: (w) => ({ ...cmp(hld(6, 12), w), evidence: 'wells on plates, one drug for all wells of a plate' }),
  C165: (w) => ({ ...cmp(hld(6, 5), w), evidence: 'coupons in furnace batches, coating per batch' }),
  C166: (w) => ({ ...cmp(hld(6, 10), w), evidence: 'larvae in boxes, diet per box, weight of each larva' }),
  C167: (w) => ({ ...cmp(unit('box'), w), evidence: 'leaf eaten per silkworm box, diet per box' }),
  C168: (w) => ({ ...cmp(unit('class'), w), evidence: 'mean test score per class, teaching method per class' }),
  C169: (w) => ({ ...cmp(unit('tray'), w), evidence: 'yield per tray, treatment per tray' }),
  C170: (w) => ({ ...cmp(unit('flask'), w), evidence: 'medium pH per flask, drug per flask' }),
  C171: (w) => ({ ...cmp(unit('batch'), w), evidence: 'density per furnace batch, coating per batch' }),
  C172: (w) => ({ ...cmp(hld(6, 2), w), evidence: 'infants measured, supplement given to mothers' }),
  C173: (w) => ({ ...cmp(hld(6, 5), w), evidence: 'seedlings measured, treatment given to parent plants' }),
  C174: (w) => ({ ...cmp(hld(6, 10), w), evidence: 'offspring of treated flies measured' }),
  C175: (w) => ({ ...cmp({ ...hld(6, 10), unsure: [{ label: 'growth room', how: 'study', screen: 'r_check' }] }, w), evidence: 'trays of seedlings in two growth rooms, allocation unstated' }),
  C177: (w) => ({ ...cmp(hld(2, 20), w), evidence: 'villages allocated to programme, two villages per arm' }),
  C185: (w) => ({ ...cmp({ kind: 'time' }, w), evidence: 'time to death of mice on two diets, planned' }),
  C186: (w) => ({ ...cmp({ amounts: 'amounts', amountLevels: [1, 2, 3, 4, 5] }, w), evidence: 'enzyme activity at five doses, planned' }),
  C187: (w) => ({ ...cmp(hld(6, 4), w), evidence: 'mice in cages, diet per cage, planned' }),
  C189: (w) => ({ ...cmp({ reps: { n: 3 } }, w), evidence: 'western blot read three times per mouse, planned' }),
  C190: (w) => ({ ...cmp({ reps: { n: 3 } }, w), evidence: 'three raters each score every mouse, planned' }),
  C192: (w) => ({ ...obs({ route: 'explain', kind: 'number', explainers: 4 }, w, 'number'), evidence: 'predict lung function from four facts, planned' }),
  C193: (w) => ({ ...cmp({ sexQ: 'allow' }, w), evidence: 'mice of both sexes, sex as block, planned' }),
  C194: (w) => ({ ...cmp(hld(6, 10), w), evidence: 'plants in pots, treatment per pot, planned' }),
  C195: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'seedlings read in two parts of day, every treatment in both' }),
  C196: (w) => ({ ...cmp(blk('part', 'part of day', 2), w), evidence: 'larvae weighed in two parts of day, every treatment in both' }),
  C197: (w) => ({ ...cmp({ ...hld(6, 10), ...blk('batch', 'delivery batch', 2) }, w), evidence: 'silkworm boxes delivered in two batches, new study' }),
  C200: (w) => ({ ...cmp(hld(6, 25), w), evidence: 'pupils in classes of 25, method per class, planned' }),
  C201: (w) => ({ ...cmp(pool('pool'), w), evidence: 'cells from six wells pooled for RNA, planned' }),
  C202: (w) => ({ ...cmp(hld(6, 10), w), evidence: 'larvae in boxes, diet per box, planned' }),
  C203: (w) => ({ ...cmp(hld(6, 5), w), evidence: 'coupons in furnace batches, coating per batch, planned' }),
};

const CASE_NE = {
  C032: 'agreement among three or more raters on a continuous scale (ICC): Tally observed.js agree route currently covers two raters/instruments only',
  C034: 'agreement among four observers on unordered categories (Fleiss/Conger kappa): Tally observed.js agree route currently covers two raters only',
  C036: 'equivalence (TOST) within a stated limit: v1.1 route, not yet in the v1 chooser fact schema',
  C037: 'non-inferiority in cure rate within a stated margin: v1.1 route, not yet in the v1 chooser fact schema',
  C038: 'non-inferiority in time to relapse within a stated margin: v1.1 route, not yet in the v1 chooser fact schema',
  C051: 'precision-target estimation of a single prevalence: no precision-estimation aim in the v1 chooser fact schema',
  C052: 'precision-target estimation of a mean difference: no precision-estimation aim in the v1 chooser fact schema',
  C055: 'interval-censored survival on individual subjects (checked monthly): chooser interval-censoring route (icluster) applies to shared holders only',
  C056: 'competing-risks survival (relapse with competing death): no competing-risks fact key in the v1 chooser',
  C161: 'arithmetic contradiction in the case description (3 pools of 4 mice = 12 mice per cage, but cages hold only 8 mice): input validation error, not a chooser route',
};

export function caseFacts(c) {
  const f = Object.fromEntries(c.design_facts.split('; ').map((p) => { const i = p.indexOf(': '); return i < 0 ? [p, true] : [p.slice(0, i), p.slice(i + 2)]; }));
  const flags = Object.keys(f).filter((k) => f[k] === true);
  const NE = (why) => ({ id: c.case_id, kind: 'case', facts: null, route: null, notEncoded: why });
  const w = wordsOf(f.subjects);
  if (CASE_NE[c.case_id]) return NE(CASE_NE[c.case_id]);
  if (TIED[c.case_id]) {
    const [label, levels, shared, quote, extra] = TIED[c.case_id];
    if (f.measure !== 'a number on a scale' || f.groups !== 'two groups or conditions') return NE('hand-encoded tie but not a two-group number');
    return { id: c.case_id, kind: 'case', route: 'tied', evidence: `design_facts + "${quote}"`,
      facts: { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', second: 'no', sexQ: 'no', scale: 'raw', positive: true, words: w, ...(extra || {}), tied: [{ label, levels, shared }] } };
  }
  if (SPECIAL[c.case_id]) {
    const sp = SPECIAL[c.case_id](w);
    return { id: c.case_id, kind: 'case', route: sp.route, facts: sp.facts, evidence: sp.evidence };
  }
  if (f.aim !== 'compare groups or conditions') return NE(`aim "${f.aim}": not mapped`);
  const kind = KIND[f.measure];
  if (!kind) return NE(`measure "${f.measure}" unknown`);
  const text = c.description;
  const three = f.groups === 'three or more groups or conditions';
  let cross = 'one';
  const who = f['who is in each condition'];
  if (who === 'subjects matched in pairs') cross = 'matched';
  else if (who === 'the same subjects in every condition') {
    if (/before and after|before\b.*\bafter\b/i.test(text)) cross = 'before';
    else if (/crossover|cross-over|in turn|each .* both/i.test(text)) cross = 'both';
    else return NE('same subjects in every condition: the case text does not say before-and-after or crossover');
  }
  let amounts = 'one';
  if (three) { if (/control|\bdoses?\b|against the/i.test(text)) amounts = 'amounts'; else amounts = 'others'; }
  const facts = { differs: 'yes', kind, cross, amounts, when: flags.includes('a baseline value was measured before treatment') ? 'startend' : 'end', second: 'no', sexQ: 'no', scale: 'raw', positive: true, words: w };
  if (facts.when === 'startend') facts.course = 'last';
  return { id: c.case_id, kind: 'case', route: 'compare', facts, evidence: `design_facts${three ? '; ' + amounts + ' from the case text' : ''}${cross !== 'one' ? '; ' + cross + ' from the case text' : ''}` };
}

// the 33 datasets, one per README sentence (the sentence is quoted in "evidence")
export const DATASETS = {
  S01: cmp({}), S02: cmp({}), S03: cmp({ scale: 'log' }), S04: cmp({ kind: 'score' }, people),
  S05: cmp({ amounts: 'others' }), S06: cmp({ amounts: 'others' }), S07: cmp({ amounts: 'others', scale: 'log' }), S08: cmp({ kind: 'score', amounts: 'others' }, people),
  S09: cmp({ cross: 'before', when: 'beforeafter' }, people), S10: cmp({ cross: 'before', when: 'beforeafter', scale: 'log' }, people), S11: cmp({ kind: 'score', cross: 'before', when: 'beforeafter' }, people),
  S12: cmp({ kind: 'score', cross: 'before', when: 'beforeafter', amounts: 'others' }, people), S13: cmp({ cross: 'before', when: 'beforeafter', amounts: 'others' }, people), S14: cmp({ cross: 'before', when: 'beforeafter', amounts: 'others', scale: 'log' }, people),
  S15: cmp({ when: 'daily', course: 'course', scale: 'log' }, W('larva', 'larvae', 'weight')),
  S16: cmp({ sexQ: 'yes' }, W('fly', 'flies', 'response')),
  S17: cmp({ sexQ: 'yes', scale: 'log' }, W('fly', 'flies', 'response')),
  S18: obs({ route: 'relate', kind: 'number', kind2: 'number', labelA: 'height', labelB: 'fresh weight' }, plants, 'number'),
  S19: obs({ route: 'relate', kind: 'score', kind2: 'number', labelA: 'rating', labelB: 'questionnaire total' }, people, 'score'),
  S20: cmp({ kind: 'category', amounts: 'others' }, people), S21: cmp({ kind: 'yesno' }),
  S22: cmp({ kind: 'yesno', cross: 'before', when: 'beforeafter' }, athletes), S23: cmp({ kind: 'yesno', cross: 'before', when: 'beforeafter', amounts: 'others' }, athletes),
  S24: obs({ route: 'share', kind: 'yesno', share: { ok: true, parts: [3, 1] } }, plants, 'yesno'),
  S25: obs({ route: 'share', kind: 'category', share: { ok: true, parts: [9, 3, 3, 1] } }, plants, 'category'),
  S26: obs({ route: 'fixed', kind: 'number', fixed: 100 }, plants, 'number'),
  S27: { ...obs({ route: 'fixed', kind: 'number', fixed: 2 }, plants, 'number'), scale: 'log' },
  S28: obs({ route: 'fixed', kind: 'score', fixed: 5 }, people, 'score'),
  S29: obs({ route: 'agree', kind: 'yesno', kind2: 'yesno', rate: true }, W('slide', 'slides', 'the call'), 'yesno'),
  S30: obs({ route: 'agree', kind: 'score', kind2: 'score', rate: true }, W('lesion', 'lesions', 'the score'), 'score'),
  S31: obs({ route: 'agree', kind: 'number', kind2: 'number' }, W('mouse', 'mice', 'blood glucose'), 'number'),
  S32: cmp({ amounts: 'amounts', amountLevels: [0.1, 0.3, 1, 3, 10, 30, 100] }, W('well', 'wells', 'response')),
  S33: cmp({ kind: 'time', cross: 'one' }, W('patient', 'patients', 'time in remission')),
};
const DS_NE = {};

export function build() {
  const cases = csv(fs.readFileSync(path.join(DIR, 'CASES.csv'), 'utf8')).map(caseFacts);
  const ds = Object.entries(DATASETS).map(([id, d]) => {
    if (!d) return { id, kind: 'dataset', facts: null, route: null, notEncoded: DS_NE[id] };
    const readme = fs.readFileSync(path.join(DIR, 'DATA', id, 'README.md'), 'utf8').split('\n')[2];
    const { scale, ...rest } = d;
    const facts = { ...rest.facts }; if (scale) facts.scale = scale;
    return { id, kind: 'dataset', route: d.route, facts, evidence: 'README: ' + readme };
  });
  return [...cases, ...ds];
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = build();
  fs.writeFileSync(path.join(DIR, 'BLIND-CHECK-FIXTURE.json'), JSON.stringify(out, null, 1) + '\n');
  const enc = out.filter((x) => x.facts);
  console.log('wrote', out.length, 'entries;', enc.length, 'encoded;', out.length - enc.length, 'not encoded');
}
