/* Tally: the ARRIVE 2.0 checklist, filled from what the user has told Tally. Design study, not program code yet.
   MIT License, Copyright (c) 2026 Daniel Brady.
   ARRIVE 2.0: Percie du Sert N, et al. (2020) PLOS Biology 18(7): e3000410, doi:10.1371/journal.pbio.3000410,
   dedicated to the public domain (CC0 1.0). The short titles below are Tally's own plain-word summaries of each
   sub-item, not the published wording; see ARRIVE-MAP.md, section 1.
   No dependencies. Exposes globalThis.TallyArrive = { items, fill, questions, docx }. */
(function (root) {
'use strict';

/* ---------------- small helpers ---------------- */
const empty = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
const at = (o, path) => path.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
/* first non-empty value among several field names: keeps the reader tolerant of renamed or missing fields */
const get = (o, ...paths) => { for (const p of paths) { const v = at(o, p); if (!empty(v)) return v; } return undefined; };
const list = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const factorWord = n => n === 'operator' ? 'the person doing the work' : n;   /* stored id 'operator'; the Plan screen says person */
const str = v => v == null ? '' : Array.isArray(v) ? list(v.map(str).filter(Boolean)) : typeof v === 'object' ? str(v.label || v.text || v.value || v.name || '') : String(v);
/* a proper plural (shelf, shelves; box, boxes; batch, batches; fly, flies); a word that already ends in a single s is left as typed */
const plural = w => {
  w = String(w);
  if (/(ss|x|z|ch|sh)$/i.test(w)) return w + 'es';
  if (/s$/i.test(w)) return w;
  if (/[^aeiou]y$/i.test(w)) return w.slice(0, -1) + 'ies';
  if (/(lf|eaf|oaf|[^f]fe)$/i.test(w)) return w.replace(/fe?$/i, 'ves');
  return w + 's';
};
const pct1 = x => String(Math.round(x * 10) / 10);
/* words of an item for a study that is not on animals: the checklist's own animal words are replaced */
const plainWords = t => String(t || '').replace(/Experimental animals/g, 'Experimental units').replace(/Animal care and monitoring/g, 'Care and monitoring').replace(/Housing and husbandry, including enrichment/g, 'Conditions the units were kept in').replace(/Housing and husbandry/g, 'Conditions').replace(/genetic modification, genotype and/g, 'genetic modification and').replace(/\banimals\b/g, 'units').replace(/cage position/g, 'position');
const end = s => { s = String(s).trim(); return !s ? '' : /[.!?]$/.test(s) ? s : s + '.'; };
const num = v => Number.isFinite(+v) && v !== '' && v != null ? +v : null;
const f2 = x => Number.isFinite(x) ? x.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : '';

const SPECIES = { mouse: ['mouse', 'mice'], rat: ['rat', 'rats'], zebrafish: ['zebrafish', 'zebrafish'], 'guinea pig': ['guinea pig', 'guinea pigs'], rabbit: ['rabbit', 'rabbits'] };
const FACTORS = {
  fed: { word: 'diet', words: 'diets', give: 'fed', verb: 'given' },
  given: { word: 'treatment', words: 'treatments', give: 'given', verb: 'given' },
  genotype: { word: 'genotype', words: 'genotypes', give: '', verb: '' },
  environment: { word: 'condition', words: 'conditions', give: 'kept in', verb: 'applied' },
};

/* everything fill() and questions() need, read once from whatever shape the state has */
function context(state) {
  state = state || {};
  const A = state.A || (state.groups || state.species || state.strain ? state : {});
  const D = state.design || state.D || {};
  const seals = state.seals || {};
  const answers = Object.assign({}, A.arrive || {}, state.arrive || {});
  const results = state.results || null;
  const stage = state.stage || (results ? 'end' : 'plan');
  const past = state.tense ? state.tense === 'past' : stage === 'end';
  const future = state.tense === 'future' || state.stage === 'plan';   /* said outright: a plan; with neither given these two sentences keep the past, as the report writer always gives it (review R9) */
  /* an animal study only on a positive sign (species, housing, animals per cage, cages as the unit, or the animals option): ARRIVE numbering and animal words only then; a plain study is "units" */
  const animal = A.animal === false ? false : !!(A.animal === true || A.species || A.housing || A.perCage || D.unit === 'cage' || (Array.isArray(A.orgs) && A.orgs.includes('animals')));
  const alloc = A.allocation && typeof A.allocation === 'object' && !Array.isArray(A.allocation) ? A.allocation : null;
  const made = !!(alloc && Array.isArray(alloc.list) && alloc.list.length);   /* Tally made a list: the only time a sentence may say Tally allocated */
  const placeWord = (str(A.placeWord) || (alloc ? str(alloc.placeWord) : '')).trim().replace(/\s+/g, ' ').slice(0, 60);
  const sp = SPECIES[A.species] || (A.species ? [String(A.species), plural(String(A.species))] : animal ? ['animal', 'animals'] : ['unit', 'units']);
  const fac = FACTORS[A.factor] || { word: 'group treatment', words: 'group treatments', give: 'given', verb: 'given' };
  const groups = (Array.isArray(A.groups) ? A.groups : []).map(str).filter(Boolean);
  const ms = get(A, 'measures'), m1 = typeof A.measure === 'string' ? A.measure.trim() : '';
  const measures = (Array.isArray(ms) ? ms : m1 ? [m1] : []).map(m => typeof m === 'object' ? str(m.name || m.label) : str(m)).filter(Boolean);
  return { A, D, seals, answers, results, stage, past, future, power: state.power, engine: state.engine, one: sp[0], many: sp[1], fac, groups, measures,
    animal, alloc, made, place: placeWord || 'place', places: placeWord ? plural(placeWord) : 'places', hasPlaceWord: !!placeWord,
    T: (fut, pst) => past ? pst : fut, ans: id => answers[id] };
}

/* ---------------- the checklist: 21 items, 38 sub-items ----------------
   when: 'now' Tally can know it before the study; 'end' only once the study has ended; 'author' Tally never fills it. */
const ITEMS = [
  ['1a', 1, 'E10', 'Study design', 'Groups compared, including any control (or why there is none)', 'now'],
  ['1b', 1, 'E10', 'Study design', 'The experimental unit', 'now'],
  ['2a', 2, 'E10', 'Sample size', 'Number of experimental units per group and in total, and number of animals', 'now'],
  ['2b', 2, 'E10', 'Sample size', 'How the sample size was decided', 'now'],
  ['3a', 3, 'E10', 'Inclusion and exclusion criteria', 'Criteria for including and excluding animals and data points, and whether they were set in advance', 'now'],
  ['3b', 3, 'E10', 'Inclusion and exclusion criteria', 'What was left out of the analysis in each group, and why', 'end'],
  ['3c', 3, 'E10', 'Inclusion and exclusion criteria', 'The exact n in each group for each analysis', 'end'],
  ['4a', 4, 'E10', 'Randomisation', 'Whether allocation was random, and how the sequence was made', 'now'],
  ['4b', 4, 'E10', 'Randomisation', 'How confounders (order, cage position) were kept in check', 'now'],
  ['5', 5, 'E10', 'Blinding', 'Who knew the groups at allocation, during the experiment, at measurement and at analysis', 'now'],
  ['6a', 6, 'E10', 'Outcome measures', 'Every outcome measure, defined', 'now'],
  ['6b', 6, 'E10', 'Outcome measures', 'The primary outcome measure', 'now'],
  ['7a', 7, 'E10', 'Statistical methods', 'Statistical methods for each analysis, with software', 'now'],
  ['7b', 7, 'E10', 'Statistical methods', 'How the assumptions were checked, and what was done if not met', 'now'],
  ['8a', 8, 'E10', 'Experimental animals', 'Species, strain and substrain, sex, age, and weight if relevant', 'now'],
  ['8b', 8, 'E10', 'Experimental animals', 'Source, health status, genetic modification, genotype and previous procedures', 'now'],
  ['9a', 9, 'E10', 'Experimental procedures', 'What was done, how, and with what', 'now'],
  ['9b', 9, 'E10', 'Experimental procedures', 'When and how often', 'now'],
  ['9c', 9, 'E10', 'Experimental procedures', 'Where, including acclimatisation', 'now'],
  ['9d', 9, 'E10', 'Experimental procedures', 'Why (rationale for the procedures)', 'now'],
  ['10a', 10, 'E10', 'Results', 'Summary statistics for each group, with a measure of variability', 'end'],
  ['10b', 10, 'E10', 'Results', 'Effect size with a confidence interval', 'end'],
  ['11', 11, 'RS', 'Abstract', 'Summary of objectives, animals, methods, findings and conclusions', 'author'],
  ['12a', 12, 'RS', 'Background', 'Scientific background and why the study was needed', 'author'],
  ['12b', 12, 'RS', 'Background', 'Why this species and model were chosen', 'now'],
  ['13', 13, 'RS', 'Objectives', 'Primary and secondary objectives, and the hypotheses', 'now'],
  ['14', 14, 'RS', 'Ethical statement', 'Ethics review body, and licence or approval numbers', 'now'],
  ['15', 15, 'RS', 'Housing and husbandry', 'Housing and husbandry, including enrichment', 'now'],
  ['16a', 16, 'RS', 'Animal care and monitoring', 'Steps taken to reduce pain, suffering and distress', 'now'],
  ['16b', 16, 'RS', 'Animal care and monitoring', 'Expected or unexpected adverse events', 'end'],
  ['16c', 16, 'RS', 'Animal care and monitoring', 'Humane endpoints, signs monitored and how often', 'now'],
  ['17a', 17, 'RS', 'Interpretation and scientific implications', 'Interpretation in the light of the objectives and current evidence', 'author'],
  ['17b', 17, 'RS', 'Interpretation and scientific implications', 'Limitations, including sources of bias and imprecision', 'author'],
  ['18', 18, 'RS', 'Generalisability and translation', 'Whether the findings are likely to apply to other species, conditions or people', 'author'],
  ['19', 19, 'RS', 'Protocol registration', 'Whether a protocol was prepared in advance, and where it was registered', 'now'],
  ['20', 20, 'RS', 'Data access', 'Whether and where the data are available', 'now'],
  ['21a', 21, 'RS', 'Declaration of interests', 'Competing interests', 'now'],
  ['21b', 21, 'RS', 'Declaration of interests', 'Funding sources and the funders\' role', 'now'],
].map(([id, item, set, title, sub, when]) => ({ id, item, set, title, sub, when }));

/* ---------------- the Finish ARRIVE questions: one fact each, future and past ----------------
   Words in the questions come from earlier answers: the species, the factor's word, the measure. */
const choice = (...o) => o.map(x => Array.isArray(x) ? { label: x[0], value: x[1], other: !!x[2] } : { label: x, value: x });
const Q = {
  noControlWhy: { item: '1a', kind: 'text', ask: c => c.A.noControl === true,
    q: c => c.T('Why will the experiment have no control group?', 'Why did the experiment have no control group?') },
  howN: { item: '2b', kind: 'choice',
    q: c => c.T(`How will the number of ${c.many} be decided?`, `How was the number of ${c.many} decided?`),
    options: () => choice(['By a power calculation', 'power'], ['It is a pilot study, for estimates only', 'pilot'], ['From earlier experiments of the same kind', 'earlier'], ['By the number available', 'available'], ['Something else (type it)', 'other', true]) },
  exclusion: { item: '3a', kind: 'choice', multiple: true,
    q: c => c.T(`${c.animal ? 'Apart from the humane endpoints, w' : 'W'}hat would stop you using a ${c.one}'s value?`, 'What did you decide, before the data, would stop you using a value?'),
    options: c => choice('Sample damaged', 'Measurement fault', `Wrong ${c.fac.word} given`, 'Illness, by a rule set now', ['Something else (type it)', 'other', true], ['Nothing else', 'none'], ...(c.past ? [['Nothing was decided in advance', 'notset']] : [])) },
  inclusion: { item: '3a', kind: 'choice',
    q: c => c.T(`What must a ${c.one} meet to be included in the experiment?`, `What did a ${c.one} have to meet to be included in the experiment?`),
    options: c => choice([`Every ${c.one} that arrives healthy is included`, 'healthy'], ['A weight range (type it)', 'weight', true], ['Something else (type it)', 'other', true]) },
  excluded: { item: '3b', kind: 'text', when: 'end',
    q: c => `Was any ${c.one} or value left out of the analysis? If so, say which, from which ${c.fac.word}, and why.` },
  order: { item: '4b', kind: 'choice',
    q: c => c.T(`In what order will the ${c.many} be measured?`, `In what order were the ${c.many} measured?`),
    options: c => choice(['In a random order', 'random'], [`${cap(unitWord(c))} by ${unitWord(c)}, taking the ${c.fac.words} in turn`, 'alternate'], [`One ${c.fac.word} after another`, 'grouped'], ['Not decided yet', 'unknown']) },
  howAlloc: { item: '4a', kind: 'choice',
    q: c => c.T(`How will the ${c.many} be put into groups?`, `How were the ${c.many} put into groups?`),
    options: () => choice(['By hand: I choose', 'hand'], ['At random, by me (dice, a random-number table or a spreadsheet)', 'random'], ['By where or when they come (a class, a day, a batch)', 'set'], ['Something else (type it)', 'other', true]) },
  blindConduct: { item: '5', kind: 'choice',
    q: c => c.T(`Will the people who look after the ${c.many} know which ${c.fac.word} each ${unitWord(c)} gets?`, `Did the people who looked after the ${c.many} know which ${c.fac.word} each ${unitWord(c)} had?`),
    options: c => choice([c.T('No, they will not know', 'No, they did not know'), 'no'], [c.T('Yes, they will know', 'Yes, they knew'), 'yes'], [c.T('Not decided yet', 'Not recorded'), 'unknown']) },
  blindAssess: { item: '5', kind: 'choice',
    q: c => c.T(`Will the person who measures ${c.measures[0] || 'the outcome'} know which ${c.fac.word} each ${c.one} had?`, `Did the person who measured ${c.measures[0] || 'the outcome'} know which ${c.fac.word} each ${c.one} had?`),
    options: c => choice([c.T('No, they will not know', 'No, they did not know'), 'no'], [c.T('Yes, they will know', 'Yes, they knew'), 'yes'], [c.T('Not decided yet', 'Not recorded'), 'unknown']) },
  primary: { item: '6b', kind: 'choice', ask: c => c.measures.length > 1,
    q: c => c.T(`You will measure ${list(c.measures)}. Which one is the experiment designed to test?`, `You measured ${list(c.measures)}. Which one did you set out to test?`),
    options: c => choice(...c.measures) },
  age: { item: '8a', kind: 'text',
    q: c => c.T(`How old will the ${c.many} be when the ${c.fac.words} start?`, `How old were the ${c.many} when the ${c.fac.words} started?`) },
  source: { item: '8b', kind: 'choice',
    q: c => c.T(`Where will the ${c.many} come from?`, `Where did the ${c.many} come from?`),
    options: () => choice(['One delivery from a supplier', 'supplier'], ['Several deliveries', 'deliveries'], ['Bred in your own facility', 'bred'], ['Not decided yet', 'unknown']) },
  supplier: { item: '8b', kind: 'text',
    q: c => c.T(`Which supplier or facility will the ${c.many} come from?`, `Which supplier or facility did the ${c.many} come from?`) },
  health: { item: '8b', kind: 'choice',
    q: c => c.T(`What health status will the ${c.many} have when they arrive?`, `What health status did the ${c.many} have when they arrived?`),
    options: () => choice(['Specific pathogen free (SPF)', 'SPF'], ['Germ-free', 'germ-free'], ['Conventional', 'conventional'], ['Not known yet', 'unknown']) },
  gm: { item: '8b', kind: 'choice', ask: c => c.A.factor !== 'genotype',
    q: c => c.T(`Will the ${c.many} be genetically modified?`, `Were the ${c.many} genetically modified?`),
    options: () => choice(['No', 'no'], ['Yes (type the modification)', 'yes', true]) },
  previous: { item: '8b', kind: 'choice',
    q: c => c.T(`Will the ${c.many} have had any procedures before this experiment?`, `Had the ${c.many} had any procedures before this experiment?`),
    options: c => choice([c.T('No, none', 'No, none'), 'none'], ['Yes (type which)', 'yes', true]) },
  detail: { item: '9a', kind: 'text',
    q: c => ({ fed: c.T('What is in each diet? Give the supplier and product code, or the recipe.', 'What was in each diet? Give the supplier and product code, or the recipe.'),
      given: c.T(`What dose of each ${c.fac.word} will each ${c.one} get?`, `What dose of each ${c.fac.word} did each ${c.one} get?`),
      genotype: c.T('How was each genetic line made, and where does it come from?', 'How was each genetic line made, and where did it come from?'),
      environment: c.T('What exactly differs between the conditions?', 'What exactly differed between the conditions?') })[c.A.factor] || c.T(`What exactly will each group be ${c.fac.verb}?`, `What exactly was each group ${c.fac.verb}?`) },
  route: { item: '9a', kind: 'choice', ask: c => c.A.factor === 'given',
    q: c => c.T(`How will the ${c.fac.words} be given?`, `How were the ${c.fac.words} given?`),
    options: () => choice(['By mouth (gavage)', 'gavage'], ['In the drinking water', 'water'], ['Injection under the skin', 'sc'], ['Injection into the abdomen', 'ip'], ['Injection into a vein', 'iv'], ['Something else (type it)', 'other', true]) },
  duration: { item: '9b', kind: 'text', ask: c => c.A.factor !== 'genotype',
    q: c => c.T(`For how long will the ${c.many} be ${c.fac.give || 'kept on'} the ${c.fac.words}?`, `For how long were the ${c.many} ${c.fac.give || 'kept on'} the ${c.fac.words}?`) },
  place: { item: '9c', kind: 'choice',
    q: c => c.T(`Where will the ${c.many} be measured?`, `Where were the ${c.many} measured?`),
    options: c => choice([c.animal ? `In the ${c.one === 'mouse' || c.one === 'rat' ? 'animal' : 'holding'} room, in the home cage` : 'In the room where they were kept', 'home'], ['In a separate procedure room', 'procedure'], ['Something else (type it)', 'other', true]) },
  acclim: { item: '9c', kind: 'text',
    q: c => c.T(`How long will the ${c.many} settle in the facility before the ${c.fac.words} start?`, `How long did the ${c.many} settle in the facility before the ${c.fac.words} started?`) },
  why: { item: '9d', kind: 'text',
    q: c => c.T(`Why will the ${c.fac.words} be ${c.fac.verb || 'set up'} in this way?`, `Why were the ${c.fac.words} ${c.fac.verb || 'set up'} in this way?`) },
  whySpecies: { item: '12b', kind: 'text', ask: c => c.animal,
    q: c => c.T(`Why is the ${c.one} the right animal for this question?`, `Why was the ${c.one} the right animal for this question?`) },
  committee: { item: '14', kind: 'text',
    q: c => c.T('Which ethics committee or body will approve the experiment?', 'Which ethics committee or body approved the experiment?') },
  licence: { item: '14', kind: 'text',
    q: c => c.T('What is the licence or approval number?', 'What was the licence or approval number?') },
  enrichment: { item: '15', kind: 'text', ask: c => c.animal,
    q: c => c.T('Besides bedding, food and water, what will each cage hold?', 'Besides bedding, food and water, what did each cage hold?') },
  temperature: { item: '15', kind: 'text', ask: c => c.animal,
    q: c => c.T('What temperature will the room be kept at?', 'What temperature was the room kept at?') },
  humidity: { item: '15', kind: 'text', ask: c => c.animal,
    q: c => c.T('What humidity will the room be kept at?', 'What humidity was the room kept at?') },
  light: { item: '15', kind: 'text', ask: c => c.animal,
    q: c => c.T('What light schedule will the room have (hours of light and dark)?', 'What light schedule did the room have (hours of light and dark)?') },
  access: { item: '15', kind: 'choice', ask: c => c.animal,
    q: c => c.T(`Will the ${c.many} have food and water at all times?`, `Did the ${c.many} have food and water at all times?`),
    options: () => choice(['Yes', 'yes'], ['No (type the schedule)', 'no', true]) },
  pain: { item: '16a', kind: 'text', ask: c => c.animal,
    q: c => c.T('What will be done to reduce pain, suffering or distress?', 'What was done to reduce pain, suffering or distress?') },
  adverse: { item: '16b', kind: 'text', ask: c => c.animal, when: 'end',
    q: c => `Did anything harmful happen to any ${c.one}, expected or not?` },
  endpoints: { item: '16c', kind: 'text', ask: c => c.animal,
    q: c => c.T('Which humane endpoints will you use?', 'Which humane endpoints did you set?') },
  checks: { item: '16c', kind: 'choice', ask: c => c.animal,
    q: c => c.T(`How often will the ${c.many} be checked?`, `How often were the ${c.many} checked?`),
    options: () => choice(['Once a day', 'daily'], ['Twice a day', 'twice'], ['More often (type it)', 'more', true], ['Something else (type it)', 'other', true]) },
  register: { item: '19', kind: 'choice',
    q: c => c.T('Will the plan also be registered in a public registry?', 'Was the plan also registered in a public registry?'),
    options: () => choice(['No', 'no'], ['Yes (type the registry and number)', 'yes', true]) },
  data: { item: '20', kind: 'choice',
    q: c => c.T('Where will the data be shared?', 'Where are the data shared?'),
    options: () => choice(['In a public repository (type which)', 'repository', true], ['With the paper, as a supplementary file', 'supplement'], ['On request', 'request'], ['Not decided yet', 'unknown']) },
  interests: { item: '21a', kind: 'choice',
    q: c => c.T('Does anyone in the study have a competing interest to declare?', 'Did anyone in the study have a competing interest to declare?'),
    options: () => choice(['No', 'none'], ['Yes (type it)', 'yes', true]) },
  funders: { item: '21b', kind: 'text',
    q: c => c.T('Which funders will pay for the study? Give the grant numbers.', 'Which funders paid for the study? Give the grant numbers.') },
  funderRole: { item: '21b', kind: 'choice',
    q: c => c.T('Will the funders have any part in the design, analysis or decision to publish?', 'Did the funders have any part in the design, analysis or decision to publish?'),
    options: () => choice(['No', 'no'], ['Yes (type which part)', 'yes', true]) },
};

/* answer text: a choice answer may be a value, {value, text}, or an array of either */
function answerText(c, qid) {
  const a = c.ans(qid); if (empty(a)) return '';
  const def = Q[qid], opts = def && def.options ? def.options(c) : [];
  const one = x => { if (x && typeof x === 'object') return str(x.text || x.label || x.value); const o = opts.find(o => o.value === x); return o ? o.label.replace(/\s*\((type[^)]*)\)$/, '') : str(x); };
  return Array.isArray(a) ? list(a.map(one).filter(Boolean)) : one(a);
}
const has = (c, qid) => !empty(c.ans(qid));
/* a plan stamped before the data: the only time a sentence may say sealed, stamped, declared or chosen in advance */
const sealedPlan = c => !!c.seals.plan && !c.seals.planAfterData;
/* an answer that says nothing was decided: shown as written, never counted as a completed part */
const decided = (c, qid) => has(c, qid) && c.ans(qid) !== 'unknown';
/* a stored choice value (from a trial field) shown with its question's wording */
const labelOf = (c, qid, v) => { const o = Q[qid] && Q[qid].options ? Q[qid].options(c).find(o => o.value === v) : null; return o ? o.label.replace(/\s*\((type[^)]*)\)$/, '').toLowerCase() : str(v); };

/* ---------------- what Tally knows, item by item ----------------
   Each returns { parts: [[known?, sentence]], src: [...field names], q: [qids still open] } */
const family = c => (c.D.G || c.groups.length) === 2 ? 'pair' : c.A.noControl ? 'all' : 'control';
const logScale = c => Array.isArray(c.A.unit) && c.A.unit[0] !== '%' && c.A.unit[0] !== 'a.u.';
const unitSym = c => Array.isArray(c.A.unit) ? c.A.unit[0] : str(c.A.unit);
const unitWord = c => c.animal && c.D.unit === 'cage' ? 'cage' : c.one;
const expUnit = c => c.D.unit === 'cage' ? 'cage' : c.D.unit ? c.one : null;

/* the sample-size sentence from a.sizing: design, method, every assumed value, any convention and the loss allowance */
const DESIGN_WORDS = { groups: 'two groups', paired: 'paired', holders: 'groups of holders', one: 'one group', proportions: 'proportions', survival: 'survival', correlation: 'correlation', anova: 'several groups', many_vs_control: 'many against one control', factorial: 'factorial', interaction: 'interaction', repeated: 'repeated measures', crossover: 'crossover', nested: 'nested', three_level: 'three-level', regression: 'regression', partial_cor: 'partial correlation', log_ratio: 'ratio on a log scale', variance: 'variance comparison', rank2: 'rank-based two groups', spearman: 'rank correlation', counts: 'counts', chisq: 'table of counts', survival_k: 'survival, several groups', survival_nph: 'survival, hazards not proportional', survival_accrual: 'survival with staggered entry', equivalence: 'equivalence', noninferiority: 'non-inferiority', kappa: 'agreement', cluster_prop: 'clustered proportions', cluster_counts: 'clustered counts' };
function sizingText(c, z) {
  const w = v => DESIGN_WORDS[str(v)] || str(v).split('_').join(' ');
  const unit = ({ subjects: c.many, holders: 'holders', events: 'events', pairs: 'pairs' })[z.unit] || c.many;
  const asm = (Array.isArray(z.assumes) ? z.assumes : []).map(x => x && typeof x === 'object' ? `${w(x.label || x.id || x.what)}${x.value != null ? ` ${str(x.value)}` : ''}` : w(x)).filter(Boolean);
  const cv = z.convention && typeof z.convention === 'object' ? z.convention : null;
  const sd = z.sdSource && typeof z.sdSource === 'object' ? z.sdSource : null;
  const out = [`${c.T('The number is', 'The number was')} set by a sample size calculation for a ${w(z.design)} design (${w(z.method) || 'method not named'}): ${num(z.perGroup) != null ? `${z.perGroup} per group, ` : ''}${z.total} ${unit} in all.`];
  if (asm.length) out.push(`Values assumed: ${list(asm)}.`);
  if (sd) out.push(`The spread was taken from ${w(sd.form)}${sd.method ? `, read by the ${w(sd.method)} method` : ''}${sd.quality ? ` (quality: ${w(sd.quality)})` : ''}.`);
  if (cv) out.push(`${cap(w(cv.what))}${cv.value != null ? `, ${str(cv.value)},` : ''} is a convention, not field evidence${cv.ref ? ` (${str(cv.ref)})` : ''}; the study can only find effects at least that large.`);
  const lo = num(z.loss), fin = num(z.totalFinal);
  if (lo != null && lo > 0 && fin != null) out.push(`Allowing for ${lo <= 1 ? pct1(lo * 100) : pct1(lo)}% expected to be lost, the plan is for ${fin} ${unit} in all.`);
  return out.join(' ');
}

const FILL = {
  '1a': c => {
    if (c.groups.length < 2) return { parts: [], q: [] };
    const g = c.A.noControl ? `${c.groups.length} ${c.fac.words} compared with each other: ${list(c.groups)}. There ${c.T('will be', 'was')} no control group.`
      : c.A.noControl === false ? `${c.groups.length} groups: ${list(c.groups.slice(1))}, compared with the control, ${c.groups[0]}.`
      : `${c.groups.length} groups: ${list(c.groups)}.`;   /* whether one is a control was never said: none is named */
    const why = c.A.noControl ? [[has(c, 'noControlWhy'), end(answerText(c, 'noControlWhy'))]] : [];
    return { parts: [[true, g], ...why], src: ['groups', 'noControl'], q: c.A.noControl ? ['noControlWhy'] : [] };
  },
  '1b': c => {
    const u = expUnit(c); if (!u || (!c.A.species && !c.A.housing && !c.A.unit)) return { parts: [], q: [] };   /* with no species, housing or unit said, "the individual animal" is a guess (arrive-export test, 1 Dec 2026) */
    return { parts: [[true, u === 'cage' ? `The cage, because each ${c.fac.word} ${c.T('is', 'was')} given to whole cages (${c.D.k} ${c.many} per cage); the ${c.many} in a cage ${c.T('are', 'were')} averaged to one value.` : `The individual ${c.one}${c.A.housing === 'single' ? ', housed alone' : c.A.housing === 'mixed' ? `, with ${c.fac.words} mixed within cages` : ''}.`]], src: ['housing', 'perCage', 'design.unit'], q: [] };
  },
  '2a': c => {
    const D = c.D; if (!D.perGroup || !D.G) return { parts: [], q: [] };
    if (D.nested) {
      const hMany = D.holderMany || 'cages', iMany = D.insideMany || c.many;
      const totalHolders = D.cages != null ? D.cages : (D.perGroup * D.G);
      const ent = D.enteredInside, meas = D.measuredInside;
      const byG = Array.isArray(D.insideByGroup) && D.insideByGroup.length ? D.insideByGroup : null;
      const insideTxt = byG
        ? `${ent} ${iMany} entered (${byG.map(q => `${q.planned} ${q.name}`).join(', ')}); ${meas} measured (${byG.map(q => `${q.analysed} ${q.name}`).join(', ')})`
        : (ent != null && meas != null && ent !== meas ? `${ent} ${iMany} entered; ${meas} measured` : (meas != null ? `${meas} ${iMany} in total` : ''));
      const s = `${D.perGroup} ${hMany} per ${c.fac.word}, ${totalHolders} ${hMany} in all` + (insideTxt ? `; ${insideTxt}.` : '.');
      return { parts: [[true, c.T('Planned: ', '') + s]], src: ['design.perGroup', 'design.cages', 'design.used'], q: [] };
    }
    const cage = D.unit === 'cage';
    const totalCages = D.cages != null ? D.cages : (D.perGroup * D.G);
    const s = cage ? `${D.perGroup} cages per ${c.fac.word} (${D.perGroup * D.k} ${c.many}), ${totalCages} cages in all; ${D.used} ${c.many} in total.`
      : `${D.perGroup} ${c.many} per ${c.fac.word}; ${D.used} ${c.many} in total.`;
    return { parts: [[true, c.T('Planned: ', '') + s]], src: ['design.perGroup', 'design.cages', 'design.used'], q: [] };
  },
  '2b': c => {
    const sm = num(get(c.A, 'smallest')), pw = get(c, 'power') || get(c.A, 'power');
    const how = c.ans('howN');
    if (has(c, 'howN') && how !== 'power') return { parts: [[true, end(cap(answerText(c, 'howN')))]], src: ['Finish ARRIVE'], q: [] };
    const sz = c.A.sizing && typeof c.A.sizing === 'object' ? c.A.sizing : null;
    if (sz && sz.design && num(sz.total) != null) return { parts: [[true, sizingText(c, sz)]], src: ['sizing'], q: [] };
    if (sm != null) return { parts: [[true, `The number ${c.T('is', 'was')} set by a power calculation in Tally to detect a difference of ${sm}% in ${c.measures[0] || 'the primary outcome'}${pw ? `, with ${Math.round((+pw.power || +pw) * 100)}% power at a significance level of ${pw.alpha || 0.05}` : ''}, using the typical spread from Tally's value library${c.D.unit === 'cage' ? ' at the cage level' : ''}.`]], src: ['smallest', 'power'], q: [] };
    return { parts: [], q: ['howN'] };
  },
  '3a': c => {
    const rules = get(c.A, 'exclusion.rules', 'exclusionRules', 'exclusion');
    const exAns = c.ans('exclusion'), notset = exAns === 'notset' || (Array.isArray(exAns) && exAns.length === 1 && exAns[0] === 'notset');
    const exWhen = sealedPlan(c) ? ', set before the experiment and sealed in the plan' : c.seals.planAfterData ? ', written in the plan' : '';
    const ex = rules ? `Values ${c.T('will be', 'were')} excluded only for these reasons${exWhen}: ${str(rules)}.` : notset ? 'No exclusion rules were decided in advance.' : has(c, 'exclusion') ? `Exclusion rules${sealedPlan(c) ? ' set in advance' : ''}: ${answerText(c, 'exclusion')}.` : '';
    const ep = get(c.A, 'endpoints') ? ` ${cap(c.many)} reaching a humane endpoint ${c.T('will be', 'were')} removed and reported.` : '';
    const inc = has(c, 'inclusion') ? `Inclusion: ${answerText(c, 'inclusion').replace(/^./, ch => ch.toLowerCase())}.` : '';
    return { parts: [[!!ex, ex + ep], [!!inc, inc]], src: ['exclusion.rules', 'endpoints'], q: [rules ? null : 'exclusion', 'inclusion'].filter(Boolean) };
  },
  '3b': c => {
    const x = c.results && get(c.results, 'excluded');
    if (x != null && !empty(x)) return { parts: [[true, end(str(x))]], src: ['results.excluded'], q: [] };
    if (c.results && Array.isArray(c.results.excluded)) return { parts: [[true, 'No animals, units or values were excluded.']], src: ['results.excluded'], q: [] };
    if (has(c, 'excluded')) return { parts: [[true, end(answerText(c, 'excluded'))]], src: ['Finish ARRIVE'], q: [] };
    return { parts: [], q: ['excluded'] };
  },
  '3c': c => {
    const n = c.results && get(c.results, 'n');
    if (!Array.isArray(n)) return { parts: [], q: [] };
    /* outcomes with their own n per group: each by name (results.nBy, from the analysis ledger), never the first outcome's n for all */
    const by = c.results && get(c.results, 'nBy');
    if (Array.isArray(by) && by.length > 1 && by.every(q => q && Array.isArray(q.n))) return { parts: [[true, `n per ${c.fac.word} (${expUnit(c) === 'cage' ? 'cages' : c.many}): ${by.map(q => `${q.name}: ${c.groups.map((g, i) => `${g}, ${q.n[i]}`).join(', ')}`).join('; ')}.`]], src: ['results.n', 'results.nBy'], q: [] };
    return { parts: [[true, `n per ${c.fac.word} (${expUnit(c) === 'cage' ? 'cages' : c.many}): ${c.groups.map((g, i) => `${g}, ${n[i]}`).join('; ')}.`]], src: ['results.n'], q: [] };
  },
  '4a': c => {
    const be = c.T('will be', 'were'), pw = c.hasPlaceWord ? c.places : 'positions';
    const to = c.animal && c.D.unit === 'cage' ? 'whole cages' : c.alloc && c.alloc.unitLevel === 'holders' ? 'whole holders' : c.many;
    if (c.A.factor === 'genotype') {
      const t = 'Genotype cannot be allocated at random.';
      return { parts: [[true, t], [c.made, c.made ? `${cap(c.many)} of each genotype ${be} assigned to ${c.animal && c.D.cages ? 'cages and ' : ''}${pw} by Tally.` : '']], src: ['factor', 'allocation'], q: [] };
    }
    if (c.made) {
      const m = str(c.alloc.method), random = !m || /^(random|simple|block|stratif|permut|constrain|latin|crd|rcbd|crossover|factorial)/i.test(m);
      const how = random ? `at random${c.alloc.constrained ? ', within the balance limits set in the plan,' : ''} by Tally's random number generator` : `by Tally, using the ${m.split('_').join(' ')} method`;
      const varied = Array.isArray(c.alloc.varies) ? c.alloc.varies.map(str) : [];   /* l1i: blocks lists the balanced factor first, then the varying ones (also in varies, reported as not balanced) */
      const blocks = (Array.isArray(c.alloc.blocks) ? c.alloc.blocks : []).map(str).filter(n => n && !varied.includes(n)).map(n => n === 'place' ? c.places : factorWord(n));
      const fp = c.alloc.keyFingerprint ? `; the plan holds the blinded list and the fingerprint of the Key (${String(c.alloc.keyFingerprint).slice(0, 12)}), which is kept apart` : c.alloc.fingerprint ? `; the list has fingerprint ${String(c.alloc.fingerprint).slice(0, 12)}` : '';
      const blk = blocks.length ? ` ${cap(list(blocks))} ${blocks.length > 1 ? be : c.T('will be', 'was')} used to form blocks, so the analysis should include ${blocks.length > 1 || (c.alloc.blocks || []).includes('place') ? 'them' : 'it'}.` : '';
      return { parts: [[true, `Yes. ${cap(c.fac.words)} ${be} allocated to ${to} ${how}; the allocation ${c.alloc.keyFingerprint ? 'is recorded in' : 'list is part of'} the ${sealedPlan(c) ? 'stamped plan' : 'plan'}${c.seals.plan ? ` (fingerprint ${String(c.seals.plan).slice(0, 12)})` : ''}${fp}.${blk}`]], src: ['allocation', 'seals.plan'], q: [] };
    }
    const m = typeof c.A.allocation === 'string' ? c.A.allocation : c.alloc && Array.isArray(c.alloc.list) ? null : get(c.A, 'allocation.method');
    if (m && m !== 'tally') return { parts: [[true, end(cap(str(m)))]], src: ['allocation.method'], q: [] };
    if (c.groups.length < 2) return { parts: [], q: [] };
    if (has(c, 'howAlloc')) {
      const v = c.ans('howAlloc'), pick = `${cap(c.many)} ${be}`;
      const t = v === 'hand' ? `${pick} put into groups by hand, not drawn at random and not by Tally.` : v === 'random' ? `${pick} put into groups at random by the researcher, not by Tally.` : v === 'set' ? `${pick} put into groups by where or when they came, not drawn at random.` : end(cap(answerText(c, 'howAlloc')));
      return { parts: [[true, t]], src: ['Finish ARRIVE'], q: [] };
    }
    return { parts: [[false, '']], src: ['allocation'], q: ['howAlloc'] };
  },
  '4b': c => {
    const be = c.T('will be', 'were'), is = c.T('is', 'was'), al = c.alloc;
    let pos = '';
    const listed = c.made ? al.list.filter(r => r && r.place != null && r.place !== '') : [];
    if (listed.length) {
      const places = new Set(listed.map(r => String(r.place)));
      let every = null;   /* computed from the list when it names groups; a blinded plan carries the answer instead (it holds no group) */
      if (listed.every(r => r.group != null)) { const groups = new Set(listed.map(r => String(r.group))); every = [...places].every(p => [...groups].every(g => listed.some(r => String(r.place) === p && String(r.group) === g))); }
      else if (al.balance && typeof al.balance.allGroupsEveryPlace === 'boolean') every = al.balance.allGroupsEveryPlace;
      if (every !== null) pos = every ? `${cap(c.many)} ${be} spread so that every ${c.fac.word} ${is} in every ${c.place} used.` : `${cap(c.many)} ${be} spread over ${places.size} ${places.size === 1 ? c.place : c.places}, but not every ${c.fac.word} ${is} in every ${c.place}.`;
    }
    const varies = c.made && Array.isArray(al.varies) ? al.varies.map(str).filter(Boolean).map(factorWord) : [];
    if (varies.length) pos += `${pos ? ' ' : ''}${cap(list(varies))} ${varies.length > 1 ? 'vary' : 'varies'} and ${varies.length > 1 ? 'are' : 'is'} not balanced; the analysis should include ${varies.length > 1 ? 'them' : 'it'}.`;
    const mo = c.A.measureOrder && typeof c.A.measureOrder === 'object' && !Array.isArray(c.A.measureOrder) ? c.A.measureOrder : null;
    const moMade = !!(mo && Array.isArray(mo.list) && mo.list.length);
    const ord = moMade || get(c.A, 'order') || c.ans('order');
    let ordT = '';
    if (moMade) ordT = `Order of measurement: ${/^(random|simple|permut|block|constrain)/i.test(str(mo.method)) || !mo.method ? `a random order made by Tally` : /^balanced/i.test(str(mo.method)) ? 'an order made by Tally with each group once in every round' : /^by_block/i.test(str(mo.method)) ? `an order made by Tally, one ${c.place} after another` : `set by Tally (${str(mo.method).split('_').join(' ')})`}.`;
    else if (ord) { const v = c.ans('order'); ordT = v === 'random' ? `Order of measurement: a random order ${c.T('is', 'was')} intended; the plan holds no order list made by Tally.` : `Order of measurement: ${has(c, 'order') ? answerText(c, 'order') : str(get(c.A, 'order'))}.`; }
    const who = get(c.A, 'operator') ? ` Measured by: ${str(c.A.operator)}.` : '';
    return { parts: [...(pos ? [[true, pos]] : []), [!!ord && c.ans('order') !== 'unknown', ordT + who]], src: ['allocation', 'measureOrder', 'operator'], q: ord ? [] : ['order'] };
  },
  '5': c => {
    const b = get(c.A, 'blinding');
    const conduct = get(c.A, 'blinding.conduct') || (typeof b === 'string' ? b : null) || c.ans('blindConduct');
    const assess = get(c.A, 'blinding.assess') || (typeof b === 'string' ? b : null) || c.ans('blindAssess');
    if (c.groups.length < 2) return { parts: [], q: ['blindConduct', 'blindAssess'] };
    const cd = c.A.codes && typeof c.A.codes === 'object' ? c.A.codes : null;
    const coded = cd && cd.perUnit ? ` (each ${unitWord(c)} ${c.future ? 'will carry' : 'carried'} its own code)` : '';
    const said = v => v === 'no' ? c.T('will not know the groups', 'did not know the groups') + coded : v === 'yes' ? c.T('will know the groups', 'knew the groups') : c.T('not decided yet', 'not recorded');
    let alloc;
    if (c.made) alloc = c.A.factor === 'genotype' ? 'Allocation: genotype is fixed by birth; Tally assigned the places, so no person chose them.' : 'Allocation: done by Tally, so no person chose the groups.';
    else if (has(c, 'howAlloc')) alloc = `Allocation: ${{ hand: `groups ${c.T('will be', 'were')} chosen by hand by the person running the study.`, random: `groups ${c.T('will be', 'were')} drawn at random by the researcher, not by Tally.`, set: `groups ${c.T('will follow', 'followed')} where or when the units ${c.T('come', 'came')}.` }[c.ans('howAlloc')] || end(answerText(c, 'howAlloc'))}`;
    else alloc = c.A.factor === 'genotype' ? 'Allocation: genotype is fixed by birth.' : '';
    const grp = cd && cd.groupCodeForPreparations ? (cd.perUnit ? (c.future ? 'A group code, as well as a code for each unit, will hide which preparation is which.' : 'A group code, as well as a code for each unit, hid which preparation was which.') : (c.future ? 'A group code will hide which preparation is which; the individual units will not be coded.' : 'A group code hid which preparation was which; the individual units were not coded.')) : '';
    return { parts: [
      [!!alloc, alloc],
      [!!conduct && str(conduct) !== 'unknown', conduct ? `During the experiment: the people caring for the ${c.many} ${said(str(conduct))}.` : ''],
      [!!assess && str(assess) !== 'unknown', assess ? `Outcome assessment: the person measuring ${said(str(assess))}.` : ''],
      ...(grp ? [[true, grp]] : []),
      [!!c.seals.plan, c.seals.planAfterData ? `Analysis: ${c.T('to be run', 'run')} by Tally as stated in the plan${c.seals.planAt ? ` written on ${c.seals.planAt}` : ''}.` : sealedPlan(c) ? `Analysis: ${c.T('to be run', 'run')} by Tally exactly as stated in the plan stamped before the data, so no analysis choice ${c.T('can be', 'was')} made after seeing the groups.` : `Analysis: ${c.T('to be run', 'run')} by Tally as stated in the plan.`],
    ], src: ['blinding', 'codes', 'seals.plan'], q: [conduct ? null : 'blindConduct', assess ? null : 'blindAssess', alloc ? null : 'howAlloc'].filter(Boolean) };
  },
  '6a': c => {
    if (!c.measures.length) return { parts: [], q: [] };
    const u = unitSym(c);
    return { parts: [[true, `${cap(list(c.measures))}${u && c.measures.length === 1 ? ` (${u})` : ''}, measured ${str(get(c.A, 'when')) === 'end' ? 'once, at the end of the experiment' : str(get(c.A, 'timepoints', 'when')) || 'as planned'}${c.A.whenDetail ? ` (${c.A.whenDetail})` : ''}.`]], src: ['measure', 'measures', 'unit', 'when'], q: [] };
  },
  '6b': c => {
    if (!c.measures.length) return { parts: [], q: [] };
    const p = get(c.A, 'primary') || (c.measures.length === 1 ? c.measures[0] : null) || answerText(c, 'primary');
    return { parts: [[!!p, p ? `${cap(str(p))}; it ${c.T('decides', 'decided')} the sample size${c.measures.length > 1 ? '. The others are secondary' : ''}.` : '']], src: ['primary', 'measure'], q: p ? [] : ['primary'] };
  },
  '7a': c => {
    if (!c.D.G || !c.measures.length) return { parts: [], q: [] };
    const fam = family(c), w = c.fac.word;
    const test = fam === 'pair' ? "Welch's t test" : fam === 'control' ? `Welch's t tests of each ${w} against ${c.groups[0]}, with Holm's correction for ${c.D.G - 1} comparisons` : 'the Games-Howell method for every pair of groups';
    const dir = c.A.direction === 'up' || c.A.direction === 'down' ? (sealedPlan(c) ? 'one-sided, as declared before the data' : 'one-sided, as stated in the plan') : 'two-sided';
    const eng = get(c, 'engine') || get(c.seals, 'engine');
    return { parts: [[true, `${c.D.unit === 'cage' ? `One value per cage (the ${logScale(c) ? 'geometric ' : ''}mean of its ${c.many}). ` : ''}${logScale(c) ? `Values ${c.T('will be', 'were')} analysed on the log scale and reported as ratios of geometric means with 95% confidence intervals, using ${test}` : `Groups ${c.T('will be', 'were')} compared using ${test}`}; tests ${dir}. Software: Tally${eng ? ` (statistics engine ${eng})` : ''}.`]], src: ['design', 'unit', 'direction', 'noControl'], q: [] };
  },
  '7b': c => {
    if (!c.D.G) return { parts: [], q: [] };
    return { parts: [[true, `Welch's methods do not assume equal variances. ${logScale(c) ? `The log scale ${sealedPlan(c) ? c.T('is', 'was') + ' chosen in advance' : c.T('is', 'was') + ' used'} because positive measures change by proportions. ` : ''}Residual plots ${c.T('will be', 'were')} reported; no normality or variance pre-test ${c.T('is', 'was')} used to switch the test.${c.D.G === 2 && logScale(c) ? ` A check on the original scale (${unitSym(c)}) ${c.T('is', 'was')} fixed in the plan.` : ''}`]], src: ['design', 'unit'], q: [] };
  },
  '8a': c => {
    const age = get(c.A, 'age.start', 'ageStart', 'age');
    const wt = get(c.A, 'weight');
    const known = [c.A.species && c.A.strain, !!c.A.sex];
    const s = `${cap(c.A.species ? c.many : '')}${c.A.strain ? `, ${c.A.strain}` : ''}${c.A.sex ? `, ${c.A.sex === 'both' ? 'female and male' : c.A.sex}` : ''}${age ? `, aged ${str(age)} at the start` : ''}${wt ? `, weighing ${str(wt)}` : ''}.`;
    if (!c.A.species && !c.A.strain && !c.A.sex && !age) return { parts: [], q: ['age'] };
    return { parts: [[known[0], s], [known[1], ''], [!!age, '']], src: ['species', 'strain', 'sex', 'age.start'], q: age ? [] : ['age'] };
  },
  '8b': c => {
    const src = get(c.A, 'source') || c.ans('source');
    const parts = [
      [!!src && str(src) !== 'unknown', src ? `Source: ${has(c, 'source') ? answerText(c, 'source') : labelOf(c, 'source', src)}${has(c, 'supplier') ? ` (${answerText(c, 'supplier')})` : ''}.` : ''],
      [decided(c, 'health'), has(c, 'health') ? `Health status: ${answerText(c, 'health')}.` : ''],
      [c.A.factor === 'genotype' ? c.groups.length > 1 : has(c, 'gm'), c.A.factor === 'genotype' ? `Genotypes: ${list(c.groups)}.` : has(c, 'gm') ? `Genetically modified: ${answerText(c, 'gm')}.` : ''],
      [has(c, 'previous'), has(c, 'previous') ? `Previous procedures: ${answerText(c, 'previous')}.` : ''],
    ];
    const q = [src ? null : 'source', has(c, 'supplier') || src === 'bred' ? null : 'supplier', has(c, 'health') ? null : 'health', c.A.factor === 'genotype' || has(c, 'gm') ? null : 'gm', has(c, 'previous') ? null : 'previous'].filter(Boolean);
    return { parts, src: ['source', 'factor', 'groups'], q };
  },
  '9a': c => {
    if (c.groups.length < 2) return { parts: [], q: [] };
    const what = c.A.factor === 'genotype' ? `Groups differ by genotype: ${list(c.groups)}.` : `${cap(c.many)} ${c.T('will be', 'were')} ${c.fac.give} ${list(c.groups)}${c.D.unit === 'cage' ? ', one per cage' : ''}. ${cap(list(c.measures)) || 'The outcome'} ${c.T('will be', 'was')} measured on each ${c.one}.`;
    const det = answerText(c, 'detail'), rt = answerText(c, 'route');
    const needRoute = c.A.factor === 'given';
    return { parts: [[true, what], [!!det, det ? end(det) : ''], ...(needRoute ? [[!!rt, rt ? `Route: ${rt}.` : '']] : [])], src: ['factor', 'groups', 'measure', 'Finish ARRIVE'], q: [det ? null : 'detail', needRoute && !rt ? 'route' : null].filter(Boolean) };
  },
  '9b': c => {
    const dur = get(c.A, 'duration') || c.ans('duration');
    const when = str(get(c.A, 'when')) === 'end' ? `${cap(c.measures[0] || 'the outcome')} ${c.T('will be', 'was')} measured once, at the end${c.A.whenDetail ? ` (${c.A.whenDetail})` : ''}.` : get(c.A, 'timepoints') ? `Measured at: ${str(c.A.timepoints)}.` : '';
    const needDur = c.A.factor !== 'genotype';
    return { parts: [[!needDur || !!dur, dur ? `${cap(c.fac.words)} ${c.T('will be', 'were')} ${c.fac.verb || 'applied'} for ${str(dur)}.` : ''], [!!when, when]], src: ['duration', 'when', 'whenDetail'], q: needDur && !dur ? ['duration'] : [] };
  },
  '9c': c => {
    const placed = c.A.placed && Object.keys(c.A.placed).length;
    const room = get(c.A, 'room');
    const home = placed ? `Cages ${c.T('will be', 'were')} kept in one climate chamber${room ? `, ${str(room)}` : ''}.` : room ? `Rooms: ${str(room)}.` : '';
    const pl = answerText(c, 'place'), ac = answerText(c, 'acclim');
    return { parts: [[!!(home || pl), [home, pl ? `Measurements ${c.T('will take', 'took')} place ${pl.charAt(0).toLowerCase() + pl.slice(1)}.` : ''].filter(Boolean).join(' ')], [!!ac, ac ? `Acclimatisation: ${ac}.` : '']], src: ['placed', 'room', 'Finish ARRIVE'], q: [pl ? null : 'place', ac ? null : 'acclim'].filter(Boolean) };
  },
  '9d': c => has(c, 'why') ? { parts: [[true, end(answerText(c, 'why'))]], src: ['Finish ARRIVE'], q: [] } : { parts: [], q: ['why'] },
  '10a': c => {
    const d = c.results && get(c.results, 'desc');
    if (!Array.isArray(d)) return { parts: [], q: [] };
    const u = unitSym(c);
    return { parts: [[true, d.map((x, i) => `${c.groups[i] || 'Group ' + (i + 1)}: mean ${f2(x.mean != null ? x.mean : x.m)}${x.sd != null ? `, SD ${f2(x.sd)}` : ''}${u ? ' ' + u : ''}${x.n != null ? `, n = ${x.n}` : ''}`).join('; ') + '.']], src: ['results.desc'], q: [] };
  },
  '10b': c => {
    const k = c.results && get(c.results, 'comps');
    if (!Array.isArray(k)) return { parts: [], q: [] };
    const lg = c.results.lg != null ? c.results.lg : logScale(c);
    const fx = v => lg ? `${v >= 1 ? '+' : '−'}${f2(Math.abs((v - 1) * 100))}%` : `${v < 0 ? '−' : ''}${f2(Math.abs(v))} ${unitSym(c)}`;
    return { parts: [[true, k.map(x => `${c.groups[x.a] || x.a} vs ${c.groups[x.b] || x.b}: ${fx(x.est)} (95% CI ${fx(x.lo)} to ${fx(x.hi)})`).join('; ') + '.']], src: ['results.comps'], q: [] };
  },
  '11': () => ({ parts: [], q: [] }),
  '12a': c => get(c.A, 'background') ? { parts: [[true, end(String(get(c.A, 'background')))]], src: ['plan'], q: [] } : { parts: [], q: [] },
  '12b': c => has(c, 'whySpecies') ? { parts: [[true, end(answerText(c, 'whySpecies'))]], src: ['Finish ARRIVE'], q: [] } : { parts: [], q: ['whySpecies'] },
  '13': c => {
    const m = c.measures[0], t = c.A.noControl ? c.groups : c.groups.slice(1);
    const aims = get(c.A, 'aims') ? [[true, 'Aims: ' + end(String(get(c.A, 'aims')))]] : [];   /* the user's own words from the plan, first */
    if (!m || c.groups.length < 2) return aims.length ? { parts: aims, src: ['plan'], q: [] } : { parts: [], q: [] };
    const dir = c.A.direction === 'up' ? 'increases' : c.A.direction === 'down' ? 'decreases' : 'changes';
    const h = c.A.noControl ? `Primary objective: to test whether ${c.fac.words} ${list(t)} differ in ${m} in ${c.A.strain || ''} ${c.many}.` : `Primary objective: to test whether ${list(t)} ${t.length > 1 ? dir.replace(/s$/, '') : dir} ${m} in ${c.A.strain ? c.A.strain + ' ' : ''}${c.many}, compared with ${c.groups[0]}.`;
    const sec = c.measures.length > 1 ? ` Secondary: ${list(c.measures.slice(1))}.` : '';
    return { parts: [...aims, [true, h.replace(/\s+/g, ' ') + sec]], src: [...(aims.length ? ['plan'] : []), 'groups', 'measure', 'direction'], q: [] };
  },
  '14': c => {
    const cm = answerText(c, 'committee'), li = answerText(c, 'licence');
    const explicitApproved = (c.A && c.A.arrive && (c.A.arrive.approved === true || c.A.arrive.decision === 'approved')) || get(c.A, 'ethicsApproved') === true || get(c.A, 'approved') === true;
    const hold = s => /^\s*(pending|tbc|tba|n\/?a|none|unknown|submitted|applied( for)?|awaiting.*|to be .*|not yet.*|in progress|waiting.*)\s*[.!?]?\s*$/i.test(s) || /\b(refus\w*|reject\w*|denied|not granted|not approved|declined|withdrawn|revoked)\b/i.test(s);
    const okCm = !!cm && !hold(cm) && explicitApproved, okLi = !!li && !hold(li) && explicitApproved;
    if (!explicitApproved && (cm || li)) {
      const note = [cm ? `Committee recorded: ${end(cm)}` : '', li ? `Reference recorded: ${end(li)}` : '', 'Approval status needs confirmation.'].filter(Boolean).join(' ');
      return { parts: [[true, note], [false, '']], src: ['Finish ARRIVE'], q: [cm ? null : 'committee', li ? null : 'licence'].filter(Boolean) };
    }
    return { parts: [[okCm, cm ? (okCm ? c.T(`To be approved by ${end(cm)}`, `Approved by ${end(cm)}`) : `Committee recorded: ${end(cm)} Approval status needs confirmation.`) : ''], [okLi, li ? (okLi ? `${c.T('Planned licence or approval number', 'Licence or approval number')}: ${end(li)}` : `Reference recorded: ${end(li)}`) : '']], src: ['Finish ARRIVE'], q: [cm ? null : 'committee', li ? null : 'licence'].filter(Boolean) };
  },
  '15': c => {
    const D = c.D, env = get(c.A, 'environment') || {};
    const cage = c.A.housing ? (c.A.housing === 'single' ? `Housed singly.` : `Housed ${c.A.perCage || D.k} per cage${c.A.housing === 'mixed' ? ', different groups sharing a cage' : ''}.`) : '';
    const st = { yes: ` Cage groups ${c.T('stay', 'stayed')} the same from arrival to the end.`, moved: ' Housed together first, then moved into the study cages.' }[c.A.stable] || '';
    const pick = (k, q) => str(env[k]) || answerText(c, q);
    const t = pick('temperature', 'temperature'), h = pick('humidity', 'humidity'), l = pick('light', 'light');
    const en = answerText(c, 'enrichment'), ac = answerText(c, 'access');
    return { parts: [[!!cage, cage + st], [!!en, en ? `Cage contents besides bedding, food and water: ${en}.` : ''], [!!t, t ? `Temperature ${t}.` : ''], [!!h, h ? `Humidity ${h}.` : ''], [!!l, l ? `Light schedule ${l}.` : ''], [!!ac, ac ? `Food and water at all times: ${ac}.` : '']],
      src: ['housing', 'perCage', 'stable', 'environment', 'Finish ARRIVE'], q: [en ? null : 'enrichment', t ? null : 'temperature', h ? null : 'humidity', l ? null : 'light', ac ? null : 'access'].filter(Boolean) };
  },
  '16a': c => has(c, 'pain') ? { parts: [[true, end(answerText(c, 'pain'))]], src: ['Finish ARRIVE'], q: [] } : { parts: [], q: ['pain'] },
  '16b': c => {
    const e = c.results ? (c.results.adverse != null ? c.results.adverse : c.results.events) : undefined;
    if (e != null) return { parts: [[true, empty(e) ? 'No adverse events.' : end(str(e))]], src: ['results.events'], q: [] };
    return has(c, 'adverse') ? { parts: [[true, end(answerText(c, 'adverse'))]], src: ['Finish ARRIVE'], q: [] } : { parts: [], q: ['adverse'] };
  },
  '16c': c => {
    const ep = get(c.A, 'endpoints') || c.ans('endpoints'), ch = answerText(c, 'checks');
    return { parts: [[!!ep, ep ? `Humane endpoints: ${str(ep)}.` : ''], [!!ch, ch ? `Checked: ${ch.toLowerCase()}.` : '']], src: ['endpoints', 'Finish ARRIVE'], q: [ep ? null : 'endpoints', ch ? null : 'checks'].filter(Boolean) };
  },
  '17a': () => ({ parts: [], q: [] }),
  '17b': () => ({ parts: [], q: [] }),
  '18': () => ({ parts: [], q: [] }),
  '19': c => {
    const s = c.seals.plan, r = c.ans('register');
    const reg = r ? (r === 'no' ? ` It ${c.T('will not be', 'was not')} registered elsewhere.` : ` Registered: ${answerText(c, 'register')}.`) : '';
    const rid = c.seals.recordId || c.A.recordId;
    /* a plan made when the data were already entered (seals.planAfterData): only "Plan written on [date]", never "before the experiment" and never "after the data were collected" (Daniel, 28 Nov 2026; TS-D-14) */
    if (s && c.seals.planAfterData) return { parts: [[true, `Plan written${c.seals.planAt ? ` on ${c.seals.planAt}` : ''} (question, design and analysis plan)${rid ? `; Tally Token ${rid}` : ''}; fingerprint ${String(s).slice(0, 24)}.` + reg], [!!r, '']], src: ['seals.plan', 'Finish ARRIVE'], q: r ? [] : ['register'] };
    return { parts: [[!!s, s ? `A protocol (question, design and analysis plan) was prepared before the experiment and stamped by Tally${c.seals.planAt ? ` on ${c.seals.planAt}` : ''}${rid ? `, Tally Token ${rid}` : ''}; fingerprint ${String(s).slice(0, 24)}.` + reg : ''], [!!r, '']], src: ['seals.plan', 'Finish ARRIVE'], q: r ? [] : ['register'] };
  },
  '20': c => has(c, 'data') ? { parts: [[c.ans('data') !== 'unknown', `Data: ${answerText(c, 'data')}.${c.seals.data ? ` The data set is sealed (fingerprint ${String(c.seals.data).slice(0, 24)}).` : ''}`]], src: ['Finish ARRIVE', 'seals.data'], q: [] } : { parts: [], q: ['data'] },
  '21a': c => has(c, 'interests') ? { parts: [[true, c.ans('interests') === 'none' ? 'The authors declare no competing interests.' : end(answerText(c, 'interests'))]], src: ['Finish ARRIVE'], q: [] } : { parts: [], q: ['interests'] },
  '21b': c => {
    const f = answerText(c, 'funders'), r = c.ans('funderRole');
    return { parts: [[!!f, f ? `Funding: ${end(f)}` : ''], [!!r, r ? (r === 'no' ? c.T('The funders will have no role in the design, analysis or decision to publish.', 'The funders had no role in the design, analysis or decision to publish.') : `Role of the funders: ${answerText(c, 'funderRole')}.`) : '']], src: ['Finish ARRIVE'], q: [f ? null : 'funders', r ? null : 'funderRole'].filter(Boolean) };
  },
};

const NOTE = { now: 'Not answered yet: see Finish ARRIVE in Tally.', end: 'To complete after the study.', author: 'For the authors to write in the manuscript.' };

function fill(state) {
  const c = context(state);
  return ITEMS.map(it => {
    let r;
    try { r = FILL[it.id](c) || { parts: [] }; } catch (e) { r = { parts: [] }; }
    const parts = r.parts || [];
    const known = parts.filter(p => p[0]).length;
    const status = !parts.length || !known ? 'missing' : known === parts.length ? 'filled' : 'partly';
    const text = parts.map(p => p[1]).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const source = status === 'missing' ? (it.when === 'author' ? 'authors' : it.when === 'end' && c.stage !== 'end' ? 'after the study' : 'asked in Finish ARRIVE')
      : (r.src || []).join(', ');
    const pw = c.animal ? (x => x) : plainWords;
    return { id: it.id, numbered: c.animal, item: it.item, set: it.set, title: pw(it.title), sub: pw(it.sub), when: it.when, status, text: text || (status === 'missing' ? (NOTE[it.when] || '') : ''), source, open: r.q || [] };
  });
}

/* the open questions, in checklist order; end-of-study questions only once the study has ended */
function questions(state) {
  const c = context(state), out = [], seen = new Set();
  for (const f of fill(state)) {
    if (f.status === 'filled' || f.when === 'author') continue;
    for (const id of f.open) {
      const d = Q[id]; if (!d || seen.has(id) || has(c, id)) continue;
      if (d.ask && !d.ask(c)) continue;
      if ((d.when || f.when) === 'end' && c.stage !== 'end') continue;
      seen.add(id);
      const o = { id, item: d.item, q: d.q(c), kind: d.kind };
      if (d.kind === 'choice') { o.options = d.options(c); if (d.multiple) o.multiple = true; }
      out.push(o);
    }
  }
  return out;
}

/* ---------------- .docx: WordprocessingML in a store-only ZIP ---------------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let x = n; for (let k = 0; k < 8; k++) x = x & 1 ? 0xEDB88320 ^ (x >>> 1) : x >>> 1; t[n] = x >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files, when) {
  const enc = new TextEncoder(), d = when || new Date();
  const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosD = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const chunks = [], central = []; let off = 0;
  for (const [name, content] of files) {
    const nb = enc.encode(name), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
    chunks.push(new Uint8Array(h.buffer), nb, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
    cd.setUint16(12, dosT, true); cd.setUint16(14, dosD, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
    cd.setUint16(28, nb.length, true); cd.setUint32(42, off, true);
    central.push(new Uint8Array(cd.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((s, b) => s + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  const all = [...chunks, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let p = 0; for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}

/* XML text: escaped, and stripped of characters XML 1.0 forbids (text from files is untrusted) */
const x = s => String(s == null ? '' : s).replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const run = (t, o = {}) => `<w:r>${o.b || o.i || o.color || o.sz ? `<w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/>` : ''}</w:rPr>` : ''}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const para = (runs, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${runs}</w:p>`;
const W1 = 3000, W2 = 6638;
const cell = (w, body, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.span ? `<w:gridSpan w:val="${o.span}"/>` : ''}${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}</w:tcPr>${body}</w:tc>`;

function docx(filled, meta) {
  meta = meta || {};
  filled = Array.isArray(filled) ? filled : fill(filled);
  const rows = [];
  rows.push(`<w:tr><w:trPr><w:tblHeader/></w:trPr>${cell(W1, para(run('Item', { b: true })), { fill: 'E7ECEA' })}${cell(W2, para(run('What the study reports', { b: true })), { fill: 'E7ECEA' })}</w:tr>`);
  let set = null;
  for (const f of filled) {
    if (f.set !== set) { set = f.set; rows.push(`<w:tr>${cell(W1 + W2, para(run(filled[0] && filled[0].numbered === false ? (set === 'E10' ? 'Essential items' : 'Further items') : set === 'E10' ? 'The ARRIVE Essential 10' : 'The Recommended Set', { b: true })), { span: 2, fill: 'F3F5F4' })}</w:tr>`); }
    const left = para(run(`${f.numbered === false ? '' : f.id + '. '}${f.title}`, { b: true })) + para(run(f.sub || '', { color: '555555', sz: 18 }));
    const lines = String(f.text || '').split(/\n+/);
    const status = f.status === 'filled' ? '' : f.status === 'partly' ? 'Partly filled. ' : '';
    const right = lines.map((l, i) => para((i === 0 && status ? run(status, { i: true, color: '8A5A00' }) : '') + run(l, f.status === 'missing' ? { i: true, color: '777777' } : {}))).join('');
    rows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(W1, left)}${cell(W2, right)}</w:tr>`);
  }
  const b = 'w:val="single" w:sz="4" w:space="0" w:color="A0A8A4"';
  const table = `<w:tbl><w:tblPr><w:tblW w:w="${W1 + W2}" w:type="dxa"/><w:tblBorders><w:top ${b}/><w:left ${b}/><w:bottom ${b}/><w:right ${b}/><w:insideH ${b}/><w:insideV ${b}/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid><w:gridCol w:w="${W1}"/><w:gridCol w:w="${W2}"/></w:tblGrid>${rows.join('')}</w:tbl>`;
  const head = [
    para(run(meta.title || 'ARRIVE 2.0 checklist'), 'Title'),
    meta.study ? para(run(meta.study)) : '',
    para(run([meta.recordId ? `Tally Token ${meta.recordId}` : '', meta.date ? `Prepared ${meta.date}` : ''].filter(Boolean).join(' · ') || 'Prepared with Tally', { color: '555555' })),
    para(run('Filled in by Tally from the study plan. Check every row and edit it as needed; rows in grey are still to complete.', { color: '555555' })),
  ].join('');
  const credit = para(run('Checklist items: the ARRIVE guidelines 2.0, Percie du Sert N, et al. (2020) PLOS Biology 18(7): e3000410, doi:10.1371/journal.pbio.3000410, dedicated to the public domain (CC0 1.0). The short item summaries are Tally\'s own wording; consult the published guidelines for the full text. Tally is not affiliated with or endorsed by the ARRIVE authors or the NC3Rs.', { color: '555555', sz: 16 }));
  const body = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${head}${table}<w:p/>${credit}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const now = meta.when instanceof Date ? meta.when : new Date();
  const iso = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(meta.title || 'ARRIVE 2.0 checklist')}</dc:title><dc:creator>Tally</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  return zip([['[Content_Types].xml', types], ['_rels/.rels', rels], ['docProps/core.xml', core], ['word/document.xml', body], ['word/_rels/document.xml.rels', docRels], ['word/styles.xml', styles]], now);
}

/* the sample-size sentence of a plan's answers alone (a drafted or sealed plan before any data); '' when no calculation is recorded */
function sizing(answers) {
  const A = answers && typeof answers === 'object' ? answers : {}, z = A.sizing && typeof A.sizing === 'object' ? A.sizing : null;
  return z && z.design && num(z.total) != null ? sizingText(context({ A, tense: 'future' }), z) : '';
}
root.TallyArrive = { items: ITEMS, questionBank: Q, fill, questions, docx, crc32, sizing };
})(typeof globalThis !== 'undefined' ? globalThis : this);
