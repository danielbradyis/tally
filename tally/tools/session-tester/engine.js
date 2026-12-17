/* Tally session tester (copied from the trial player on 10 November 2026, independent of it): runs the questions
   of a session file (or the built-in questions.json) with one field's vocabulary pack, and records each screen visit.
   A trial tool, not the program. Wording lives in the data files; this file never names a field.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const Q = window.TRIAL_QUESTIONS, PACKS = window.TRIAL_PACKS, S = window.Stats, SES = window.TrialSession;
  const KEY = SES.stateKey;
  // A host page (Tally itself: source/web/qflow.js) may give window.TRIAL_HOST with any of: load() and save(st) to keep
  // the run somewhere of its own, shown(screen, st) called after every redraw, and tr(text) for the words. Without
  // it (this trial page) nothing below changes. Additive only (22 November 2026).
  const HOST = window.TRIAL_HOST || null;
  const hostFlag = k => { const v = HOST && HOST[k]; return typeof v === 'function' ? !!v() : !!v; };
  const autoAdv = () => hostFlag('autoAdvance');
  const inlineUnits = () => hostFlag('inlineUnits');
  const foldPower = () => hostFlag('foldPower');
  const compactAbout = () => hostFlag('compactAbout');
  const pruneRedundant = () => hostFlag('pruneRedundant');
  const unsureFirst = () => hostFlag('unsureFirst');
  const richGiven = () => hostFlag('richGiven');
  const isUnsureOpt = o => !!o && (['nd', 'ns', 'dk', 'unsure', 'dontknow'].includes(o.id) || /^(not sure|not decided|don'?t know|i don'?t know|unsure|no,\s*i don'?t know)/i.test(String(o.label || '').trim()));
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  // A capital is kept when the first word holds another capital or a digit ("Canton-S", "GAL4", "W1118"): a name, not a sentence start.
  const low = s => s && !/^[A-Z0-9]{2}|^[A-Z]-|^[A-Z]\S*[A-Z0-9]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
  // "a" or "an" by the sound of the word that follows ("an incubator", "a unit", "an MRI"); fly faults, 18 November 2026.
  const aan = w => {
    const s = String(w == null ? '' : w).replace(/^[^A-Za-z0-9]+/, '');
    if (/^[A-Z]{2}|^[A-Z](\d|$|[-\s])/.test(s)) return /^[AEFHILMNORSX]/.test(s) ? 'an' : 'a';
    if (/^(hour|honest|honou?r|heir)/i.test(s)) return 'an';
    if (/^(uni|use|usu|ura|ure|uti|ewe|eu|one\b|once)/i.test(s)) return 'a';
    if (/^(8|11\b|18\b)/.test(s)) return 'an';
    return /^[aeiou]/i.test(s) ? 'an' : 'a';
  };

  // One run per session file: the answers, the comments and every screen visit, kept in this browser.
  let st = fresh(null);
  function fresh(pack) { return { pack, at: 0, answers: {}, notes: {}, history: [], rec: {}, stopped: false, general: '', participant: '', visits: [], visitN: {}, cur: null, sus: {}, known: [] }; }
  function save() { try { if (cur) { account(Date.now()); st.cur = cur; } st.file = SES.fileName; st.ver = SES.settings.version; if (HOST && HOST.save) HOST.save(st); else localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } }
  // A run kept by a page built before 18 November 2026 has no "file": it is moved aside (still kept, and still in
  // Save results) and the page starts fresh, so a trialist's round-2 page never opens at a round-1 run (Opus review).
  function load() {
    try {
      const s = HOST && HOST.load ? HOST.load() : localStorage.getItem(KEY); if (!s) return fresh(null);
      const o = JSON.parse(s);
      if (o && Array.isArray(o.visits) && o.visits.length && typeof o.file !== 'string') {
        // If the copy cannot be written (storage full), the old run is resumed rather than overwritten.
        try { localStorage.setItem(SES.statePrefix + 'earlier.' + Date.now(), s); localStorage.removeItem(KEY); return fresh(null); } catch (e) { }
      }
      return SES.cleanState(o, fresh(null));
    } catch (e) { }
    return fresh(null);
  }
  /* The word list in use. With the plain words (the pack "neutral", for a field that has no word list of its own) and an answer to "What are you
     studying?" (screen n_kind), its feature switches are those of that kind (the file's `kinds`, copied from the nearest word list); the words stay plain.
     Runtime domain overlays (business, social, engineering, ecology, microbes) give natural domain words when selected after n_kind without adding new
     localStorage keys or modifying the 12 pinned disk pack files. */
  const NEUTRAL_PACK = 'neutral';
  const DOMAIN_OVERLAYS = {
    business: {
      name: 'Business and economics',
      words: { subject: 'customer', subjects: 'customers', holder: 'store or cohort', holders: 'stores or cohorts', place: 'region or channel', places: 'regions or channels', line: 'segment', line_one: 'segment', line_q: 'Which segments or markets are in the study?', line_all: 'the segments', line_each: 'in each segment', together: 'in one cohort', alone: 'individually', live: 'belong', live_done: 'belonged', drop_word: 'drop out or churn', welfare_check: 'Routine performance checks' },
      features: { sexes: false, housing: 'choice', social: false, origin: false, age: false, reuse: false, crossover: true, endpoint: false, consent: false, length: true },
      measures: [
        { id: 'rev', label: 'Revenue or spend', kind: 'number', unit: 'USD' },
        { id: 'conv', label: 'Conversion or purchase (yes or no)', kind: 'yesno' },
        { id: 'rate', label: 'Rate or margin', kind: 'number', unit: '%' },
        { id: 'orders', label: 'Number of orders or visits', kind: 'count' },
        { id: 'sat', label: 'Satisfaction or NPS score', kind: 'score', unit: 'points' },
        { id: 'churn', label: 'Time to churn or event', kind: 'time', event: 'churns' },
      ],
      given_forms: [
        { id: 'price', label: 'A price, offer, or discount', usual: ['The standard price or offer', 'No offer', 'Something else (type it)'], give_q: 'Who will apply {given}?' },
        { id: 'campaign', label: 'A campaign, message, or design', usual: ['The current version', 'No message or campaign', 'Something else (type it)'], give_q: 'Who will run {given}?' },
        { id: 'policy', label: 'A process or policy change', usual: ['The existing process', 'No change', 'Something else (type it)'], give_q: 'Who will apply {given}?' },
      ],
      line_options: [{ id: 'b2c', label: 'Retail or consumer' }, { id: 'b2b', label: 'Business accounts' }, { id: 'new', label: 'New vs returning' }],
      length_units: ['days', 'weeks', 'months'], default_per_holder: 10, large_n: 500,
      holder_diff_options: [{ id: 'none', label: 'Nothing' }, { id: 'place', label: 'Region or market' }, { id: 'time', label: 'Week or season' }, { id: 'channel', label: 'Channel' }],
    },
    social: {
      name: 'Social science and policy',
      words: { subject: 'participant', subjects: 'participants', holder: 'group or site', holders: 'groups or sites', place: 'site or community', places: 'sites or communities', line: 'subgroup', line_one: 'subgroup', line_q: 'Which groups or demographics are in the study?', line_all: 'the subgroups', line_each: 'in each subgroup', together: 'in groups', alone: 'individually', live: 'take part', live_done: 'took part', drop_word: 'drop out', welfare_check: 'Routine check-ins' },
      features: { sexes: true, sexes_apart: false, housing: 'choice', social: false, origin: false, age: true, reuse: false, crossover: true, endpoint: false, consent: true, length: true },
      measures: [
        { id: 'scale', label: 'Survey score or rating', kind: 'score', unit: 'points' },
        { id: 'total', label: 'Questionnaire total', kind: 'number', unit: 'points' },
        { id: 'yesno', label: 'Yes or no response', kind: 'yesno' },
        { id: 'choice', label: 'Choice or category', kind: 'category' },
        { id: 'count', label: 'Count of behaviours or events', kind: 'count' },
        { id: 'time', label: 'Time taken', kind: 'number', unit: 'min' },
      ],
      given_forms: [
        { id: 'prog', label: 'A programme, policy, or message', usual: ['Standard information or usual practice', 'Nothing at all', 'Something else (type it)'], give_q: 'Who will deliver {given}?' },
        { id: 'prompt', label: 'A framing, prompt, or task', usual: ['Neutral prompt or control task', 'No prompt', 'Something else (type it)'], give_q: 'Who will deliver {given}?' },
      ],
      line_options: [{ id: 'urban', label: 'Urban vs rural' }, { id: 'cohort', label: 'Different cohorts or sites' }],
      age_units: ['years'], length_units: ['days', 'weeks', 'months'], default_per_holder: 10, large_n: 300,
      holder_diff_options: [{ id: 'none', label: 'Nothing' }, { id: 'place', label: 'Site or region' }, { id: 'time', label: 'Day or time' }, { id: 'interviewer', label: 'Interviewer or facilitator' }],
    },
    engineering: {
      name: 'Engineering and manufacturing',
      words: { subject: 'part', subjects: 'parts', holder: 'batch', holders: 'batches', place: 'machine or line', places: 'machines or lines', line: 'material or grade', line_one: 'material', line_q: 'Which materials or designs are you testing?', line_all: 'the materials', line_each: 'for each material', together: 'in one batch', alone: 'one at a time', live: 'be tested', live_done: 'were tested', drop_word: 'fail or be discarded', welfare_check: 'Routine quality checks' },
      features: { sexes: false, housing: 'choice', social: false, origin: false, age: false, reuse: false, crossover: true, endpoint: false, consent: false, length: true },
      measures: [
        { id: 'strength', label: 'Strength or stress', kind: 'number', unit: 'MPa' },
        { id: 'force', label: 'Force or load', kind: 'number', unit: 'N' },
        { id: 'dim', label: 'Dimension or thickness', kind: 'number', unit: 'mm' },
        { id: 'temp', label: 'Temperature', kind: 'number', unit: '\u00b0C' },
        { id: 'pass', label: 'Pass or fail', kind: 'yesno' },
        { id: 'defects', label: 'Defect count', kind: 'count' },
        { id: 'life', label: 'Time to failure', kind: 'time', event: 'fails' },
      ],
      given_forms: [
        { id: 'setting', label: 'A process setting or parameter', usual: ['Standard setting', 'Something else (type it)'], give_q: 'Who will set {given}?' },
        { id: 'design', label: 'A material, coating, or design change', usual: ['Standard material or design', 'No coating', 'Something else (type it)'], give_q: 'Who will prepare {given}?' },
      ],
      line_options: [{ id: 'std', label: 'Standard grade' }, { id: 'alt', label: 'Alternative grade or supplier' }],
      length_units: ['minutes', 'hours', 'days'], default_per_holder: 5, large_n: 200,
      holder_diff_options: [{ id: 'none', label: 'Nothing' }, { id: 'place', label: 'Machine or production line' }, { id: 'time', label: 'Shift or day' }, { id: 'operator', label: 'Operator' }],
    },
    ecology: {
      name: 'Ecology and fieldwork',
      words: { subject: 'organism', subjects: 'organisms', holder: 'site or quadrat', holders: 'sites or quadrats', place: 'field site', places: 'field sites', line: 'species or habitat', line_one: 'species', line_q: 'Which species or habitats are in the study?', line_all: 'the species', line_each: 'in each species', together: 'within one site or quadrat', alone: 'separately', live: 'be sampled', live_done: 'were sampled', drop_word: 'be lost or damaged', welfare_check: 'Routine site checks' },
      features: { sexes: false, housing: 'choice', social: false, origin: false, age: false, reuse: false, crossover: false, endpoint: false, consent: false, length: true },
      measures: [
        { id: 'abund', label: 'Abundance or count', kind: 'count' },
        { id: 'rich', label: 'Species richness', kind: 'count' },
        { id: 'cover', label: 'Percentage cover', kind: 'number', unit: '%' },
        { id: 'mass', label: 'Biomass', kind: 'number', unit: 'g' },
        { id: 'size', label: 'Length or size', kind: 'number', unit: 'cm' },
        { id: 'pres', label: 'Presence or absence', kind: 'yesno' },
      ],
      given_forms: [
        { id: 'manip', label: 'A habitat or plot treatment', reach: true, usual: ['Untreated control plot', 'Nothing at all', 'Something else (type it)'], give_q: 'Who will apply {given}?' },
        { id: 'add', label: 'A nutrient, exclusion, or disturbance', reach: true, usual: ['Untreated control', 'Sham control', 'Something else (type it)'], give_q: 'Who will apply {given}?' },
      ],
      line_options: [{ id: 'nat', label: 'Native habitat' }, { id: 'dist', label: 'Disturbed habitat' }],
      length_units: ['days', 'weeks', 'months'], default_per_holder: 5, large_n: 200,
      holder_diff_options: [{ id: 'none', label: 'Nothing' }, { id: 'place', label: 'Field site or transect' }, { id: 'time', label: 'Season or sampling day' }, { id: 'observer', label: 'Field observer' }],
    },
    microbes: {
      name: 'Microbes and cultures',
      words: { subject: 'culture', subjects: 'cultures', holder: 'plate or flask', holders: 'plates or flasks', place: 'incubator', places: 'incubators', line: 'strain', line_one: 'strain', line_q: 'Which strains are you working with?', line_all: 'the strains', line_each: 'in each strain', together: 'on one plate or rack', alone: 'in separate flasks or tubes', live: 'grow', live_done: 'grew', drop_word: 'be contaminated or lost', welfare_check: 'Routine contamination checks' },
      features: { sexes: false, housing: 'choice', social: false, origin: false, age: false, reuse: false, crossover: false, endpoint: false, consent: false, length: true },
      measures: [
        { id: 'od', label: 'Optical density (OD600)', kind: 'number', unit: 'OD' },
        { id: 'cfu', label: 'Colony count (CFU)', kind: 'count', unit: 'CFU/mL' },
        { id: 'growth', label: 'Growth rate', kind: 'number', unit: 'h\u207b\u00b9' },
        { id: 'zone', label: 'Zone of inhibition', kind: 'number', unit: 'mm' },
        { id: 'surv', label: 'Survival or viability', kind: 'number', unit: '%' },
        { id: 'yesno', label: 'Growth present (yes or no)', kind: 'yesno' },
      ],
      given_forms: [
        { id: 'antibiotic', label: 'An antibiotic, drug, or compound', made: true, vehicle: true, usual: ['Vehicle or solvent only', 'Untreated control', 'Something else (type it)'], give_q: 'Who will add {given}?' },
        { id: 'media', label: 'A different medium or nutrient', made: true, usual: ['Standard medium', 'Something else (type it)'], give_q: 'Who will prepare {given}?' },
        { id: 'temp', label: 'A temperature or growth condition', reach: true, usual: ['Standard condition', 'Something else (type it)'], give_q: 'Who will set {given}?' },
      ],
      line_options: [{ id: 'wt', label: 'Wild-type strain' }, { id: 'mut', label: 'Mutant or engineered strain', made: true }],
      length_units: ['hours', 'days'], default_per_holder: 3, large_n: 200,
      holder_diff_options: [{ id: 'none', label: 'Nothing' }, { id: 'place', label: 'Incubator or shaker' }, { id: 'time', label: 'Day or passage' }, { id: 'media', label: 'Media batch' }],
    },
  };
  let kindPack = null;   // the last pack made: [the pack, key, the result]
  const P0 = () => {
    const p = PACKS[st.pack]; if (!p) return p;
    if (st.pack === NEUTRAL_PACK) {
      const dom = st.answers && st.answers.n_domain && typeof st.answers.n_domain.id === 'string' && Object.prototype.hasOwnProperty.call(DOMAIN_OVERLAYS, st.answers.n_domain.id) ? st.answers.n_domain.id : '';
      if (dom) {
        const key = 'dom:' + dom;
        if (!kindPack || kindPack[0] !== p || kindPack[1] !== key) {
          const d = DOMAIN_OVERLAYS[dom];
          kindPack = [p, key, Object.assign({}, p, d, { id: NEUTRAL_PACK, domain: dom, words: Object.assign({}, p.words, d.words), features: Object.assign({}, p.features, d.features) })];
        }
        return kindPack[2];
      }
      const a = st.answers && st.answers.n_kind;
      if (!a || typeof a.id !== 'string' || !Q.kinds || !Object.prototype.hasOwnProperty.call(Q.kinds, a.id)) return p;
      const key = 'kind:' + a.id;
      if (!kindPack || kindPack[0] !== p || kindPack[1] !== key) kindPack = [p, key, Object.assign({}, p, { features: Object.assign({}, p.features, Q.kinds[a.id].features) })];
      return kindPack[2];
    }
    if (st.pack === 'silkworms' && !(p.features && p.features.sexes)) {
      if (!kindPack || kindPack[0] !== p || kindPack[1] !== 'silkworms') kindPack = [p, 'silkworms', Object.assign({}, p, { features: Object.assign({}, p.features, { sexes: true, sexes_apart: false }) })];
      return kindPack[2];
    }
    if (st.pack === 'psychology' && !Array.isArray(p.holder_diff_options)) {
      if (!kindPack || kindPack[0] !== p || kindPack[1] !== 'psychology') kindPack = [p, 'psychology', Object.assign({}, p, { holder_diff_options: [{ id: 'none', label: 'Nothing' }, { id: 'place', label: 'Site or room' }, { id: 'time', label: 'Time of day' }, { id: 'exp', label: 'Experimenter' }] })];
      return kindPack[2];
    }
    if (st.pack === 'plants' && !(p.overrides && p.overrides.o_together)) {
      if (!kindPack || kindPack[0] !== p || kindPack[1] !== 'plants') kindPack = [p, 'plants', Object.assign({}, p, { overrides: Object.assign({}, p.overrides, { o_together: { text: 'Will each plant be in its own pot, or several plants together in one pot?', text_done: 'Was each plant in its own pot, or several plants together in one pot?', options: { alone: 'One plant per pot', together: 'Several plants per pot' } } }) })];
      return kindPack[2];
    }
    return p;
  };
  /* the user's own word for a place (s_place_word, a.placeWord): used from then on, with a plain plural */
  let placePack = null;
  /* the word an answer gives: a tapped word (its id), the typed one (Something else), or none (the pack's own word, Not sure); an older run saved a typed string */
  const placeWordOf = a => (typeof a === 'string' ? a : a && typeof a === 'object' && typeof a.id === 'string' ? (a.id === 'other' ? String(a.text || '') : ['pack', 'ns', 'nd'].includes(a.id) ? '' : a.id) : '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const plural = w => /(s|x|z|ch|sh)$/i.test(w) ? w + 'es' : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + 'ies' : w + 's';
  const P = () => {
    const p = P0(), w = placeWordOf(st.answers && st.answers.s_place_word);
    if (!p || !w || !p.words || !p.words.place) return p;
    if (!placePack || placePack[0] !== p || placePack[1] !== w) placePack = [p, w, Object.assign({}, p, { words: Object.assign({}, p.words, { place: w, places: plural(w) }) })];
    return placePack[2];
  };
  const hasKey = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const pick = (o, k) => (hasKey(o, k) ? o[k] : undefined); // a lookup by an answer's id or unit (security C)
  // A pack list named by a screen: only an own field that is a list, else none (audit U review).
  const plist = name => (hasKey(P(), name) && Array.isArray(P()[name]) ? P()[name] : []);
  const A = id => (hasKey(st.answers, id) ? st.answers[id] : undefined); // own answers only (security C)
  // Past forms (job past-forms, 25 Nov 2026): the study already has results (g_data collected or seen). Screens then
  // show their finished-study wording (tense(), below) and the plan's sentences read in the past tense (will()).
  const finished = () => ['collected', 'seen'].includes((A('g_data') || {}).id), will = (plan, done) => (finished() ? done : plan);
  const scr = id => Q.screens.find(x => x.id === id) || {};
  const secOf = id => Q.sections.find(x => x.id === id);

  // ---------- the flow: a tile before each section, then its screens, then the end ----------
  // The session file sets the sections, their order and screens, and after each section whether a dashboard shows
  // ("dashboard": false hides it), whether it offers to stop ("stop": false) and whether its answers lock ("lock").
  const FLOW = [{ id: 'start', type: 'start', section: '_start' }], EACH_MAX = 8;
  Q.sections.forEach((s, i) => {
    const last = i === Q.sections.length - 1;
    if (s.opening) FLOW.push({ id: 'open_' + s.id, type: 'open', section: s.id });
    Q.screens.filter(q => q.section === s.id).forEach(q => {
      if (q.each !== 'measure') return FLOW.push(q);
      // One copy per chosen measure (trial 6 fix 2, ported from the trial player on 19 November 2026): {each_x} becomes
      // {eachN_x}, and every Tally fact in "when" gets the measure's place.
      for (let k = 0; k < EACH_MAX; k++) {
        const sw = t => typeof t === 'string' ? t.replace(/\{(E|e)ach_/g, (m, e) => '{' + e + 'ach' + k + '_') : t;
        FLOW.push(Object.assign({}, q, { id: q.id + '_' + k, base: q.id, text: sw(q.text), text_done: sw(q.text_done), lead: sw(q.lead), when: (q.when || []).map(c => c.c ? Object.assign({}, c, { i: k }) : c), options: Array.isArray(q.options) ? q.options.map(o => Object.assign({}, o, { label: sw(o.label), typein: sw(o.typein), label_done: sw(o.label_done), typein_done: sw(o.typein_done) })) : q.options }));
      }
    });
    if (s.dashboard !== false) FLOW.push({ id: last ? 'end' : 'dash_' + s.id, type: 'dash', section: s.id, last });
  });
  FLOW.push({ id: 'sus', type: 'sus', section: '_end' });
  // The optional numbers screen and the two files for the outside check (numbers.js, 11 November 2026).
  FLOW.push({ id: 'numbers', type: 'numbers', section: '_end', when: [{ c: 'has_measure' }] });
  FLOW.push({ id: 'finish', type: 'finish', section: '_end' });
  // A saved place is a position in FLOW (at, the way back, the return point). Screens added later shift those positions, so a run saved
  // before them is moved onto the same screens once, by id, and marked with the flow's version (flowV) (8 December 2026: o_mname).
  const ADDED = [{ v: 1, base: ['o_mname'] }, { v: 2, base: ['s_place_word', 's_loss'] }, { v: 3, base: ['q_trend', 'n_allow'] /* plan-novice l4l */ }], FLOW_V = ADDED[ADDED.length - 1].v;
  /* the position map for a saved run (identity for a run of this flow's version) */
  function placeMap(o) {
    const v = o && Number.isInteger(o.flowV) ? o.flowV : 0, add = ADDED.filter(a => a.v > v).flatMap(a => a.base);
    if (!add.length) return h => h;
    const old = FLOW.map((f, i) => i).filter(i => !add.includes(FLOW[i].base || FLOW[i].id));
    return h => (Number.isInteger(h) && h >= 0 && h < old.length ? old[h] : h);
  }
  function remap() {
    if (st.at > 0) { const m = placeMap(st); st.at = m(st.at); st.history = (Array.isArray(st.history) ? st.history : []).map(m); if (Number.isInteger(st.returnTo)) st.returnTo = m(st.returnTo); }
    st.flowV = FLOW_V;
  }
  const lastOf = sid => { let j = -1; FLOW.forEach((f, i) => { if (f.section === sid) j = i; }); return j; };
  // A locked section cannot be returned to once the trialist has gone past its end.
  const locked = i => { const f = FLOW[i], s = f && secOf(f.section); return !!(s && s.lock && st.at > lastOf(s.id)); };

  // ---------- facts Tally works out ----------
  const about = () => (A('o_about') || {});
  const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const CELLS_EXTRA_FORMS = [
    { id: 'temp', label: 'A different temperature (e.g. heat shock or hypothermia)', reach: true, autoGiven: 'temperature', autoContrast: 'level', unitEg: '37 \u00b0C vs 42 \u00b0C', units: ['\u00b0C', 'K', '\u00b0F'], defUnit: '\u00b0C', usual: ['The usual incubator temperature (37 \u00b0C)', 'Something else (type it)', "Don't know yet"] },
    { id: 'hypoxia', label: 'A different oxygen or CO2 level (e.g. hypoxia)', reach: true, autoGiven: 'oxygen or CO2 level', autoContrast: 'level', unitEg: '21% O2 vs 1% O2 (or 5% vs 10% CO2)', units: ['% O2', '% CO2'], defUnit: '% O2', usual: ['The usual incubator gas (21% O2, 5% CO2)', 'Something else (type it)', "Don't know yet"] },
    { id: 'light', label: 'A different light cycle, photoperiod, or UV exposure', reach: true, autoGiven: 'light cycle', autoContrast: 'level', unitEg: 'dark vs 12 h light', units: ['h light', 'lux', 'J/m\u00b2'], defUnit: 'h light', usual: ['The usual dark incubator conditions', 'Something else (type it)', "Don't know yet"] },
    { id: 'media_env', label: 'A different media composition, pH, or serum level', reach: true, usual: ['The usual complete medium', 'Something else (type it)', "Don't know yet"] },
  ];
  function autoGivenFor(f) {
    if (!f) return null;
    if (f.autoGiven) return f;
    const id = String(f.id || ''), lbl = String(f.label || '');
    const pid = P() ? P().id : '';
    const isIncub = pid === 'cells' || (A('n_domain') || {}).id === 'microbes';
    if (id === 'temp' || /^a different temperature\b/i.test(lbl) || /^temperature\b/i.test(lbl)) {
      return { autoGiven: 'temperature', autoContrast: 'level', unitEg: isIncub ? '37 \u00b0C vs 42 \u00b0C' : '20 \u00b0C vs 60 \u00b0C', units: ['\u00b0C', 'K', '\u00b0F'], defUnit: '\u00b0C' };
    }
    if (id === 'hypoxia' || /^a different (oxygen|co2)\b/i.test(lbl)) {
      return { autoGiven: 'oxygen or CO2 level', autoContrast: 'level', unitEg: '21% O2 vs 1% O2 (or 5% vs 10% CO2)', units: ['% O2', '% CO2'], defUnit: '% O2' };
    }
    if (id === 'light' || /^a different (light|photoperiod)\b/i.test(lbl)) {
      return { autoGiven: 'light cycle', autoContrast: 'level', unitEg: 'dark vs 12 h light', units: ['h light', 'lux', 'J/m\u00b2'], defUnit: 'h light' };
    }
    if (id === 'ph' || /^a different ph\b/i.test(lbl)) {
      return { autoGiven: 'pH', autoContrast: 'level', unitEg: 'pH 7.4 vs pH 6.5', units: ['pH'], defUnit: 'pH' };
    }
    if (id === 'humidity' || /^a different humidity\b/i.test(lbl)) {
      return { autoGiven: 'humidity', autoContrast: 'level', unitEg: '50% RH vs 80% RH', units: ['% RH'], defUnit: '% RH' };
    }
    return null;
  }
  const MEASURE_QUALIFY = {
    'cells:expr': ['Which gene?', 'e.g. IL6, TP53', (l, t) => `${t} gene expression (qPCR)`],
    'cells:prot': ['Which protein?', 'e.g. p53, AKT', (l, t) => `${t} protein level (western blot)`],
    'cells:elisa': ['Which cytokine?', 'e.g. TNF-a, IL-6', (l, t) => `${t} cytokine (ELISA)`],
    'chemistry:conc': ['Of what?', 'e.g. glucose, NaCl', (l, t) => `Concentration of ${t}`],
    'chemistry:yield': ['Of what?', 'e.g. product A', (l, t) => `Yield of ${t}`],
    'chemistry:purity': ['Of what?', 'e.g. product A', (l, t) => `Purity of ${t}`],
    'chemistry:abs': ['Target / nm', 'e.g. 280 nm', (l, t) => `Absorbance (${t})`],
    'chemistry:rt': ['Compound', 'e.g. peak A', (l, t) => `Retention time (${t})`],
    'mice:act': ['Which activity?', 'e.g. open field', (l, t) => `${t} activity`],
    'flies:act': ['Which activity?', 'e.g. locomotor', (l, t) => `${t} activity`],
    'plants:yld': ['Of what?', 'e.g. grain, fruit', (l, t) => `${t} yield`],
    'psychology:rating': ['Of what?', 'e.g. mood, anxiety', (l, t) => `${t} rating`],
    'psychology:total': ['Which scale?', 'e.g. PHQ-9', (l, t) => `${t} score`],
    'psychology:choice': ['Of what?', 'e.g. option A/B', (l, t) => `${t} choice`],
    'education:test': ['Which subject?', 'e.g. maths', (l, t) => `${t} test score`],
    'education:survey': ['Which scale?', 'e.g. wellbeing', (l, t) => `${t} questionnaire total`],
    'silk-materials:rel': ['Of what?', 'e.g. BSA, drug X', (l, t) => `${t} release over time`],
    'sports:power': ['Which test?', 'e.g. Wingate peak', (l, t) => `${t} power`],
    'sports:skill': ['Which skill?', 'e.g. passing', (l, t) => `${t} skill score`],
  };
  const GENERIC_MEASURE_QUALIFY = [
    [/\b(dissect|organ|tissue)\b/i, ['Which tissue? (1 per entry)', 'e.g. liver (add extra tissues separately)', (l, t) => `${t} (dissected tissue)`]],
    [/\bconcentration\b/i, ['Of what?', 'e.g. glucose, NaCl', (l, t) => `Concentration of ${t}`]],
    [/\b(gene expression|qpcr|mrna|transcript)\b/i, ['Which gene?', 'e.g. IL6, TP53', (l, t) => `${t} ${low(l)}`]],
    [/\bprotein\b/i, ['Which protein?', 'e.g. p53, AKT', (l, t) => `${t} ${low(l)}`]],
    [/\b(cytokine|elisa)\b/i, ['Which cytokine?', 'e.g. TNF-a, IL-6', (l, t) => `${t} ${low(l)}`]],
    [/\babsorbance\b/i, ['Target / nm', 'e.g. 280 nm, 595 nm', (l, t) => `${l} (${t})`]],
    [/\b(yield|purity|retention time)\b/i, ['Of what?', 'e.g. product A', (l, t) => `${l} of ${t}`]],
    [/\b(questionnaire|survey)\b/i, ['Which scale?', 'e.g. PHQ-9, wellbeing', (l, t) => `${t} (${low(l)})`]],
    [/\b(rating|score)\b/i, ['Of what?', 'e.g. pain, mood, maths', (l, t) => `${t} (${low(l)})`]],
    [/\bactivity\b/i, ['Which assay?', 'e.g. open field, enzyme', (l, t) => `${t} ${low(l)}`]],
  ];
  function measureQualSpec(packId, m) {
    if (!m) return null;
    const exact = packId ? MEASURE_QUALIFY[packId + ':' + m.id] : null;
    if (exact) return exact;
    const lbl = String(m.baseLabel || m.label || '');
    for (const [re, spec] of GENERIC_MEASURE_QUALIFY) {
      if (re.test(lbl)) return spec;
    }
    return null;
  }
  const ANIMAL_TISSUE_MEASURE = {
    id: 'organ_tissue',
    label: 'Dissected organ or tissue measurement',
    kind: 'number',
    unit: 'g',
    sample: true,
    sample_of: 'tissue',
  };
  function isAnimalPack(pk) {
    if (!pk) return false;
    if (['mice', 'flies', 'silkworms'].includes(pk.id)) return true;
    return !!(pk.features && pk.features.endpoint);
  }
  function packMeasures() {
    const pk = P();
    const base = (pk && Array.isArray(pk.measures)) ? pk.measures.slice() : [];
    if (pruneRedundant() && isAnimalPack(pk) && !base.some(m => m.id === 'organ_tissue')) {
      base.push(ANIMAL_TISSUE_MEASURE);
    }
    return base;
  }
  function packForms() {
    const pid = P() ? P().id : '';
    const base = (P() && Array.isArray(P().given_forms) ? P().given_forms : []).map(f => {
      const meta = autoGivenFor(f);
      let out = meta && meta !== f ? Object.assign({}, f, meta) : f;
      if (pruneRedundant() && pid === 'cells' && out.id === 'drug' && !out.reach) {
        out = Object.assign({}, out, { reach: true });
      }
      return out;
    });
    if (pruneRedundant() && P() && P().id === 'cells') {
      const ids = new Set(base.map(f => f.id));
      for (const ef of CELLS_EXTRA_FORMS) if (!ids.has(ef.id)) base.push(ef);
    }
    return base;
  }
  const form = () => { const a = A('o_form'); return a && packForms().find(f => f.id === a.id); };
  function measures(raw) {
    const a = A('o_measures'); if (!a) return [];
    const quals = (a && a.quals && typeof a.quals === 'object') ? a.quals : {};
    const pm = packMeasures();
    const list = (a.ids || []).map(id => pm.find(m => m.id === id)).filter(Boolean).map(m => {
      const qSpec = measureQualSpec(P() ? P().id : '', m), qTxt = clean(quals[m.id]);
      const label = qSpec && qTxt ? qSpec[2](m.label, qTxt) : m.label;
      return { id: m.id, label, baseLabel: m.label, qual: qTxt, kind: m.kind, unit: m.unit, packUnit: m.unit, auto: !!m.auto, sample: !!m.sample, sample_of: m.sample_of, usual_change: m.usual_change, event: m.event };
    });
    if (a.text) a.text.split(/,| and /).map(s => s.trim()).filter(Boolean).forEach((t, i) => list.push({ id: 'typed' + i, label: t, kind: 'ask', typed: true }));
    // trial 6 fix 11: a typed measure is from a sample when s_sample says so; fix 2: the unit confirmed or typed for it
    const ts = A('s_sample'); list.forEach(m => { if (m.typed && ts && (ts.ids || []).includes(m.id)) m.sample = true; });
    if (raw) return list;
    list.forEach((m, i) => {
      const u = A('o_unit_' + i), w = A('o_unitask_' + i);
      if (m.packUnit && u && u.id === 'other' && clean(u.text)) m.unit = clean(u.text);
      if (!m.packUnit && w && w.id === 'unit' && clean(w.text)) m.unit = clean(w.text);
      /* the user's own name for a measure that has only the plain words ("an amount or a size"), used from then on (Daniel, 8 Dec 2026) */
      const nm = A('o_mname_' + i); if (!m.typed && nm && nm.id === 'name' && clean(nm.text)) m.label = clean(nm.text);
    });
    return typedUnits(list);
  }
  // o_units: a unit typed for the measures tapped as wrong is the unit from then on (fly faults, 18 November 2026).
  // One measure tapped: the whole text, less a leading "Label:". Several: "Label: unit" parts by label, else parts in
  // the order tapped when there are as many parts (split at ";", else ","); anything else is left as the pack has it.
  function typedUnits(list) {
    const u = A('o_units'), t = u && String(u.text || '').trim(); if (!t) return list; // o_units shows whenever there is a measure, so no `when` check (it would loop back here)
    const ids = (u.ids || []).filter(id => list.some(m => m.id === id)); if (!ids.length) return list;
    const lab = m => String(m.label).toLowerCase(), strip = (m, x) => { const i = x.indexOf(':'); return i > 0 && lab(m) === x.slice(0, i).trim().toLowerCase() ? x.slice(i + 1).trim() : x; };
    const set = Object.create(null); // keyed by measure id (security C)
    if (ids.length === 1) { const m = list.find(x => x.id === ids[0]); set[m.id] = strip(m, t); }
    else {
      const parts = (t.includes(';') ? t.split(';') : t.split(',')).map(x => x.trim()).filter(Boolean);
      parts.forEach(x => { const m = list.find(y => ids.includes(y.id) && strip(y, x) !== x); if (m) set[m.id] = strip(m, x); });
      if (!Object.keys(set).length && parts.length === ids.length) ids.forEach((id, i) => { set[id] = parts[i]; });
    }
    return list.map(m => set[m.id] ? Object.assign({}, m, { unit: clean(set[m.id]) }) : m);
  }
  function mainMeasure() {
    const ms = measures(); if (!ms.length) return null;
    const m = A('q_main'); if (m && m.id !== 'several' && ok(scr('q_main').when)) { const f = ms.find(x => x.id === m.id); if (f) return f; }
    const am = aimInfo().measure; if (am) { const f = ms.find(x => x.id === am); if (f) return f; }
    return aimText() ? aimMeasure() : ms[0];
  }
  // The aim: one of the likely questions Tally built from earlier answers, or the user's own words.
  function aimInfo() {
    const a = A('q_aim');
    if (!a) {
      if (differs() && A('o_given') && firstMeasure() && !C.aim_ask()) {
        const m = firstMeasure();
        return { text: `Does ${A('o_given')} change ${low(m.label)}?`, measure: m.id };
      }
      return {};
    }
    if (typeof a === 'string') return { text: a, own: true };
    if (a.id === 'own') return { text: a.text || '', own: true };
    const o = aimOptions().find(o => o.id === a.id); return o ? { text: o.label, measure: o.measure, all: o.id === 'all' } : {};
  }
  const aimText = () => aimInfo().text || '';
  function aimOptions() {
    const ms = measures().slice(0, 3), g = A('o_given');
    if (!ms.length) return [];
    if (differs() && g) {
      const list = ms.map(m => ({ id: 'm_' + m.id, measure: m.id, label: `Does ${g} change ${low(m.label)}?` }));
      if (ms.length > 1) list.push({ id: 'all', label: `${ms.length > 2 ? 'Any' : 'Either'} of these: does ${g} change ${andList(ms.map(m => low(m.label))).replace(/ and ([^,]*)$/, ' or $1')}?` });   // faults task 5: fault 20, "they're all my questions"
      return list.concat([{ id: 'nd', label: 'Not sure' }]);
    }
    // Nothing given on purpose (job K, 12 November 2026): the routes, from the facts (observed.js; choice-map.md,
    // "Nothing given on purpose"). Every option is about the main result; the follow-ups (n_fixed, n_share, n_same,
    // n_share_nod, n_same) are the fact register's lines F72 to F74 (F75 is not asked: nothing is set on this route).
    if (A('o_differs') && A('o_differs').id === 'no') return obsOptions(ms);
    return ms.map(m => ({ id: 'm_' + m.id, measure: m.id, label: `How much does ${low(m.label)} vary between ${P().words.subjects}?` })).concat([{ id: 'nd', label: 'Not sure' }]);
  }
  // The main result without the aim (the aim's options are built from it): q_main when answered, else the first.
  function firstMeasure() { const ms = measures(); const a = A('q_main'); if (a && a.id !== 'several' && ok(scr('q_main').when)) { const f = ms.find(x => x.id === a.id); if (f) return f; } return ms[0] || null; }
  /* "Not sure" at o_kind is the same as no answer yet: the plain-number route (L4, 10 Dec 2026) */
  const kindAnswer = () => { const i = (A('o_kind') || {}).id; return i && i !== 'nd' ? i : 'ask'; };
  const kindOf = m => !m ? 'number' : m.kind === 'ask' ? (m.id === (firstMeasure() || {}).id ? kindAnswer() : 'ask') : m.kind;
  // Fly rows 3 to 6 (18 November 2026): the made line (a pack line option with made: true) is named at o_line_name;
  // the other lines ticked or typed at o_line are its controls ({control}, {control_b}, {control_c}).
  const madeOpt = () => { const a = A('o_line'); if (!a || !ok((scr('o_line') || {}).when)) return null; return (P().line_options || []).find(o => o.made && (a.ids || []).includes(o.id)) || null; };
  const lineName = () => (madeOpt() && ok((scr('o_line_name') || {}).when) ? clean(A('o_line_name')) : '') || '';
  // Fly row 4 (decided 19 November 2026): with two or more other lines, o_controls says which are compared with the line.
  function otherLines() { const m = madeOpt(); if (!m) return []; const L = lineNames(); const n = lineName(); return L.filter(x => x !== n && x !== m.label).slice(0, 3); }
  function controlNames() { const L = otherLines(), q = scr('o_controls'), a = A('o_controls'); if (q && L.length >= 2 && ok(q.when) && a && (a.ids || []).length) { const k = L.filter((x, i) => a.ids.includes('c' + i)); if (k.length) return k; } return L; }
  // Fly rows 7 and 11: a named mutant or transgenic line with a control is the comparison itself, given or not.
  const lineCase = () => !!lineName() && controlNames().length >= 1;
  // Fly row 9: a line made by a cross (GAL4>UAS, written with ">") with two or more controls counts only if it differs from each.
  const crossLine = () => lineCase() && /[>]/.test(lineName()) && controlNames().length >= 2;
  // Fly rows 13 to 18: the main measure is a time until an event (survival, lifespan); auto: logged by a machine.
  const mainEvent = () => { const m = mainMeasure(); return !!m && m.kind === 'time' && !!m.event; };
  const mainAuto = () => !!(mainMeasure() && mainMeasure().auto);
  const endText = () => { const q = scr('o_length_event'), a = A('o_length_event'); return q && ok(q.when) && a && a.id === 'typed' ? clean(a.text) : ''; };
  // an event every subject reaches (Lifespan: every fly dies; decision, rows 16 and 17): the pack's all_reach flag
  const allReach = m => !!m && m.kind === 'time' && (!!m.all_reach || /lifespan/i.test(m.label || ''));
  // shared holders and a time some subjects never reach: Not sure on the end stays open (L4k, 10 Dec 2026)
  const endNeeded = () => !!design().unitsShared && measures().some(m => m.kind === 'time' && !allReach(m));
  const survEnd = () => mainEvent() && !!endText() && !allReach(mainMeasure());
  const isGmOpt = o => !!(o && (/genetically modified|mutant|transgenic|knock[- ]?(out|in)/i.test(o.label || '') || o.made));
  function lineNames() {
    const a = A('o_line'); if (!a || !ok(scr('o_line').when)) return [];
    const opts = P().line_options || [], ids = (a.ids || []).filter(id => id !== 'nd');
    const gmPicked = ids.some(id => isGmOpt(opts.find(o => o.id === id)));
    const L = [];
    if (gmPicked && (clean(a.mutant) || clean(a.wt))) {
      const mt = clean(a.mutant), wt = clean(a.wt);
      if (mt && wt) L.push(`${mt} (wild-type: ${wt})`);
      else if (mt) L.push(mt);
      else if (wt) L.push(`${wt} (genetically modified line)`);
    }
    ids.forEach(id => {
      const o = opts.find(x => x.id === id) || {};
      if (isGmOpt(o)) {
        if (clean(a.mutant) || clean(a.wt)) return;
        const lbl = o.made && lineName() ? lineName() : o.label;
        if (lbl) L.push(lbl);
      } else if (o.label) {
        if (gmPicked && clean(a.wt) && clean(a.wt).toLowerCase() === o.label.toLowerCase()) return;
        L.push(o.label);
      }
    });
    if (a.text) a.text.split(/,| and /).map(t => clean(t)).filter(Boolean).forEach(t => L.push(t));
    return L;
  }
  // Fly rows 12 and 19 (18 November 2026): the first ticked time measure whose pack entry names its event ("dies").
  const eventMeasure = () => { const a = A('o_measures'); if (!a) return null; return (a.ids || []).map(id => (P().measures || []).find(m => m.id === id)).find(m => m && m.kind === 'time' && m.event) || null; };
  // Fly row 8, blinding part only: groups that differ by nature (lines or typed groups, two or more; not the sexes,
  // which the person measuring sees anyway) also ask who knows which is which.
  function natureGroups() { if (differs()) return false; const r = obsRoute(); if (r.route !== 'groups' || r.aim === 'sex') return false; const L = r.aim === 'lines' ? lineNames() : String((A('n_groups') || {}).text || '').split(/,| and /).map(x => clean(x)).filter(Boolean); return L.length >= 2; }
  // Bench words: the pack's labels without a leading article ("A rating" reads "rating").
  const bare = l => low(String(l || '')).replace(/^(a|an) /i, '');
  // A name the person typed (a line at o_line, a group at n_groups) is shown as typed: its case is never changed.
  function typedNames() { const out = new Set(); for (const id of ['o_line', 'n_groups']) { const t = (A(id) || {}).text; if (t) String(t).split(/,| and /).map(x => clean(x)).filter(Boolean).forEach(x => out.add(x)); } if (lineName()) out.add(lineName()); return out; }
  const nameOf = l => typedNames().has(l) ? l : bare(l);
  function obsOptions(ms) {
    // at most five answers (P66): the follow-ups n_groups and n_pair say which; the register's description branch
    // (F72, F73) follows "how much it varies" (UI review, round 2)
    const m = firstMeasure(); if (!m) return [];
    const W = P().words, ml = bare(m.label), k = kindOf(m);
    const pair = k !== 'time' || measures().length > 1;
    return [{ id: 'groups', measure: m.id, label: `Do some of your ${W.subjects} differ from others in ${ml}?` }].concat(pair ? [{ id: 'pair', measure: m.id, label: `Does ${ml} go with something else measured on the same ${W.subjects}?` }] : []).concat([

      { id: 'm_' + m.id, measure: m.id, label: k === 'yesno' ? `How often is ${ml} a yes?` : k === 'category' ? `How are the ${W.subjects} spread over ${ml}?` : k === 'time' ? (/surviv/i.test(ml) ? `How long do the ${W.subjects} survive?` : `How long does it take until ${ml}?`) : `How much does ${ml} vary between ${W.subjects}?` },
      { id: 'nd', measure: m.id, label: 'Not sure yet' }]);
  }
  // n_groups: which groups (strains or lines, the sexes, or typed); life stages are the same subjects over time, so never groups
  function obsGroups() {
    const W = P().words, out = [], lines = /stage|instar|phase/i.test(W.line_q || '') ? [] : lineNames().map(nameOf);
    if (lines.length >= 2) out.push({ id: 'lines', label: cap(andList(lines.slice(0, 3))) });
    if ((A('o_sex') || {}).id === 'both') out.push({ id: 'sex', label: 'Females and males' });
    out.push({ id: 'other', label: 'Other groups (type them)', typein: 'Which ones? (put a comma between them)', check: 'list' }, { id: 'ns', label: 'Not sure' });
    return out;
  }
  // n_pair: what the main result goes with: another measure, a second person's reading, several together
  function obsPairs() {
    const m = firstMeasure(); if (!m) return [];
    const W = P().words, others = measures().filter(x => x.id !== m.id), out = others.slice(0, 3).map(x => ({ id: 'p_' + x.id, label: cap(bare(x.label)) }));
    if (kindOf(m) !== 'time') out.push({ id: 'rate', label: `A second person's reading of ${bare(m.label)} on the same ${W.subject}` });
    if (others.length >= 2) out.push({ id: 'explain', label: 'Several of these together' });
    out.push({ id: 'ns', label: 'Not sure' });
    return out;
  }
  // The route of a study where nothing is given on purpose, from the aim and the follow-ups (observed.js).
  function obsRoute() {
    if (lineCase() && !differs()) return { route: 'groups', aim: 'lines' };
    const a = A('q_aim'), id = a && typeof a === 'object' ? a.id : 'own', ans = q => (ok(scr(q).when) ? (A(q) || {}).id : null);
    if (!id || id === 'own') return { route: 'own' };
    if (id === 'nd') return { route: 'describe', why: 'not sure' };
    if (id === 'groups') { const g = ans('n_groups'); return g === 'lines' || g === 'sex' || g === 'other' ? { route: 'groups', aim: g } : { route: 'describe', why: 'not sure' }; }
    if (id === 'pair') {
      const p = ans('n_pair');
      if (p && p.startsWith('p_')) { const sm = (A('n_same') || {}).id; /* read directly: n_same's own condition asks this route */ return { route: sm === 'same' ? 'agree' : 'relate', pair: p.slice(2), sameNs: sm === 'ns' }; }
      if (p === 'rate') return { route: 'agree', rate: true };
      if (p === 'explain') return { route: 'explain' };
      return { route: 'describe', why: 'not sure' };
    }
    if (id.startsWith('m_')) {
      const k = kindOf(firstMeasure());
      if (['number', 'count', 'score', 'ask'].includes(k)) { const f = ans('n_fixed'); return f === 'yes' ? { route: 'fixed' } : { route: 'describe', why: f === 'ns' ? 'not sure value' : '' }; }
      if (['yesno', 'category'].includes(k)) { const f = ans('n_share'); return f === 'yes' ? { route: 'share' } : { route: 'describe', why: f === 'ns' ? 'not sure share' : '' }; }
      return { route: 'describe' };
    }
    return { route: 'own' };
  }
  function pairMeasure() { const r = obsRoute(); return r.pair ? measures().find(x => x.id === r.pair) || null : null; }
  // A typed answer that must be read (option check: number, share or list): the problem in plain words, or ''.
  function typeinProblem(q, a) {
    if (!a || !a.id) return '';
    const o = options(q).find(x => x.id === a.id); if (!o || !o.check) return '';
    const t = String(a.text || '').trim();
    if (!t) return o.check === 'list' ? 'Type which ones.' : o.check === 'share' ? 'Type the share.' : o.check === 'text' ? 'Type it.' : 'Type the value.';
    if (o.check === 'number') { const v = window.TrialNumbers.read(t); return v.bad ? `The value ${v.bad}.` : ''; }
    if (o.check === 'share') { const p = window.TrialObserved.parseShare(t); return p.ok ? '' : p.why; }
    if (o.check === 'list') { const L = [...new Set(t.split(/,| and /).map(x => clean(x).toLowerCase()).filter(Boolean))]; return L.length < 2 ? 'Type at least two groups, with a comma between them.' : L.length > 3 ? 'Type at most three groups: Tally compares up to three.' : ''; }
    return '';
  }
  const STRONG = ['number', 'count', 'score'], WEAK = ['time', 'yesno', 'category'];
  function numberMeasure() {
    const ms = measures(), strong = ms.filter(m => STRONG.includes(m.kind));
    return strong.length === 1 && ms.length > 1 && ms.every(m => m === strong[0] || WEAK.includes(m.kind)) ? strong[0] : null;
  }
  // What the study can show, in the user's facts: the number on each side, and how to say it.
  function strength() {
    const d = design(), W = P().words;
    if (!d.n || !differs()) return null;
    if (d.placeLv) { const pn = d.placeLv[0] + d.placeLv[1]; return { k: d.k, cross: false, per: Math.max(1, Math.round(d.n / pn)), say: `your ${d.n} ${W.subjects} in ${pn} ${W.places}`, d }; }
    if (d.unit && (d.unit.assumed || d.unit.mUnknown)) return null; // the number of units is not known yet
    const per = d.unit ? d.unit.per : d.unitsShared ? Math.max(1, Math.round(d.n / Math.max(1, d.H))) : 1;
    const say = d.unit ? `your ${d.n} ${W.subjects}, ${d.unit.assumed ? 'about ' : ''}${d.unit.U} ${d.unit.many}` : d.unitsShared ? (d.Hassumed ? `your ${d.n} ${W.subjects}, about ${per} to ${aan(W.holder)} ${W.holder}` : `your ${d.n} ${W.subjects} in ${d.H} ${W.holders}`) : `your ${d.n} ${W.subjects}`;
    return { k: d.k, cross: d.cross, per, say, d };
  }
  // Extra subjects needed for a question tested at a stricter level to keep the same strength.
  function extraFor(alpha) {
    const s = strength(); if (!s || s.k < 2) return null;
    if (s.d.placeLv) return null; // the places are the unit: more subjects in a place add little; not worked out here
    const d0 = detectable(s.k, s.cross, 0.05); let k2 = s.k;
    while (k2 < s.k * 3 && detectable(k2, s.cross, alpha) > d0) k2++;
    const units = s.cross ? k2 - s.k : 2 * (k2 - s.k);
    return { more: units * s.per, all: s.d.n + units * s.per };
  }
  // Smallest difference in how a two-level treatment acts in females and males (the difference of the two changes),
  // in units of the usual spread: balanced 2 x 2, k on each side, half of each sex; SE = 2 x the main one.
  function sexDetectable() {
    const s = strength(); if (!s || s.cross || s.k < 4) return NaN;
    return detectableDS(2 * s.k - 4, Math.sqrt(s.k / 8), 0.05);
  }
  // What "the usual spread" is measured in, for the sizes from detectable(): the standard deviation of the unit
  // that the test counts (the holder averages when the given reaches a whole holder; the differences within one
  // subject when each has both). Review fix, 11 November 2026: without it the size read as the spread of single readings.
  function spreadIn(d) {
    const W = P().words;
    if (d.unit && !d.cross) return d.unit.kind === 'pool' ? 'the usual spread between pooled readings' : d.unit.kind === 'whole' ? `the usual spread between readings of whole ${W.holders}` : `the usual spread between the averages of the ${d.unit.many}`;
    return d.cross ? `the usual spread of the differences within one ${W.subject}` : d.placeLv ? `the usual spread between the averages of the ${W.places}` : d.unitsShared ? `the usual spread between the averages of the ${W.holders}` : `the usual spread between ${W.subjects}`;
  }
  function aimMeasure() {
    const ms = measures(), aim = aimText().toLowerCase();
    return ms.find(m => aim.includes(m.label.toLowerCase())) || ms.find(m => m.label.toLowerCase().split(/\s+/).some(w => w.length > 3 && aim.includes(w))) || ms[0];
  }
  const differs = () => (A('o_differs') || {}).id === 'yes';
  const sampled = () => measures().filter(m => m.sample);
  // how many strains, lines, kinds of cell or stages were ticked at o_line (a typed one counts as one more)
  const lineCount = () => { if (!ok((scr('o_line') || {}).when)) return 0; const a = A('o_line') || {}; return (a.ids || []).filter(id => id !== 'nd').length + (String(a.text || '').trim() ? 1 : 0); };
  const cross = () => (A('o_cross') || {}).id === 'both';
  const together = () => P().features.housing === 'always' || (A('o_together') || {}).id === 'together';
  // Faults task 3 (data quality, 19 November 2026): where the pack says so (flies), the {subjects} kept together in a
  // {holder} share it, whatever reaches them, so the {holder} is the unit: one value per vial, n counted in vials.
  // o_reach "Not sure" counts each {holder} as one (plan-novice L4d, tally/QUESTIONS.md 10 Dec 2026): the safe unit when unsure
  const reachNotSure = () => (shownA('o_reach') || {}).id === 'nd';
  const shared = () => (A('o_reach') || {}).id === 'shared' || reachNotSure() || (P().features.housing === 'always' && !!P().words.holder && (A('o_reach') || {}).id !== 'each') || (!!P().features.holder_unit && (A('o_together') || {}).id === 'together');
  function design() {
    const ab = about(), n = num(ab.n), nf = num(ab.nf), nm = num(ab.nm);
    const sides = differs() && !cross() ? 2 : 1;
    let nGiven = Math.floor(n / 2); const sp = A('o_split'); if (sp && sp.id === 'other' && num(sp.text)) nGiven = Math.min(n, num(sp.text));
    const hv = A('s_holders'); let H = hv && num(hv.v) ? num(hv.v) : 0;
    const ph = A('o_per_holder'); if (!H && ph && num(ph.v) && n) H = Math.ceil(n / num(ph.v));
    const grouped = (together() || shared()) && !!P().words.holder;
    const Hassumed = grouped && !H;
    if (grouped && !H) H = Math.max(1, Math.ceil(n / (P().default_per_holder || 4)));
    const unitsShared = differs() && grouped && shared();
    let k;
    if (cross()) k = n;
    else if (unitsShared) k = Math.floor(H / sides);
    else k = sides === 2 ? Math.min(nGiven, n - nGiven) : n;
    // several places on each side, each with one side only: the place is the unit (job D, 12 November 2026)
    const pl = sides === 2 && !cross() ? placeLevels() : null, placeLv = pl && Math.min(...pl) >= 2 ? pl : null;
    if (placeLv) k = Math.min(...placeLv);
    const unit = placeLv ? null : unitOf({ n, sides, H, Hassumed, grouped, unitsShared, cross: cross() });
    if (unit && !unit.assumed && !unit.mUnknown) k = Math.floor(unit.U / sides); // 0 or 1 a side: no test, said on the screens
    return { n, nf, nm, sides, nGiven, H, Hassumed, grouped, unitsShared, k, cross: cross(), placeLv, unit, byUnit: unitsShared || !!unit };
  }
  // Audit items 2 and 3 (12 November 2026): who counts as one when it is not each subject or each shared holder.
  // A parent treated: the litter (mother, or both parents) or the father. A reading for a whole holder: the holder.
  // Pooled readings: the pool, or the holder when the pools sit inside shared holders. The rule, the evidence and the
  // two reviewers' choices: choice-map.md, "Litters, pools and readings for a whole holder".
  // Returns null (the subject or the shared holder, as before) or { kind, one, many, U (units in all, 0 when not
  // known), per (subjects in each unit), rows (readings in each unit), assumed, col, m (subjects in a pool) }.
  const shownA = id => { const q = scr(id); return q.id && ok(q.when) ? A(id) : undefined; };
  // r_order's answer, read by outsideFacts and conductFacts alike: "Not sure" (ns) is offered only for a finished
  // study, so one left over after going back to planning is not read (review round 1, 26 Nov 2026)
  const orderId = () => { const v = (shownA('r_order') || {}).id; return v === 'ns' && !finished() ? undefined : v; };
  function parentOf() { const v = (shownA('s_parent') || {}).id; return ['mother', 'father', 'both'].includes(v) ? v : null; }
  function poolOf() {
    if ((shownA('s_pool_any') || {}).id !== 'yes') return null;
    const w = shownA('s_pool_which'), m = mainMeasure();
    // several measures and the main one not ticked: its readings are not pooled (unanswered: taken as pooled, the safer way)
    if (w && Array.isArray(w.ids) && w.ids.length && m && !w.ids.includes(m.id)) return null;
    if (!w && m && !m.sample) return null; // one measure from a sample, and it is not the main one (fix 11)
    const a = shownA('s_pool_n'), b = shownA('s_pool_per'), mm = a && !a.nd ? Math.round(num(a.v)) : 0;
    if (a && !a.nd && mm < 2) return null; // one to a pool is no pool
    return { m: mm || 0, per: b && !b.nd && num(b.v) >= 1 ? Math.round(num(b.v)) : 0 };
  }
  function wholeOf() { const v = (shownA('s_groupmeas') || {}).id; return v === 'whole' || v === 'ns' ? v : null; }
  const POOL_GUESS = 3;
  function unitOf(b) {
    if (!differs() || b.cross || !b.n) return null;
    const W = P().words, par = parentOf(), pool = poolOf(), wh = wholeOf(), n = b.n, sides = b.sides;
    if (par) {
      const one = par === 'father' ? 'father' : W.origin || 'litter', many = par === 'father' ? 'fathers' : W.origins || 'litters';
      const pn = shownA('s_parent_n'), given = pn && !pn.nd ? Math.round(num(pn.v)) : 0;
      // never more parents than offspring (a mistyped or hostile number would otherwise freeze the picture)
      const U = given ? Math.min(given, Math.max(1, Math.floor(n / sides))) * sides : Math.max(sides, Math.floor(n / (P().default_per_origin || 4))), per = Math.max(1, Math.round(n / U));
      // a pool larger than what is measured in one litter takes whole litters: the pool is then the unit
      if (pool && pool.m && pool.m > per) return { kind: 'pool', one: 'pool', many: 'pools', U: sides * Math.floor(n / sides / pool.m), per: pool.m, rows: 1, m: pool.m, col: 'pool', over: one };
      const rows = wh ? 1 : pool ? Math.min(pool.per || 1, per) : per;
      return { kind: 'parent', par, one, many, U, per, rows, assumed: !given, col: one, pool: !!pool && !wh, m: pool ? pool.m : 0, whole: !!wh };
    }
    if (wh && b.grouped) return { kind: 'whole', one: W.holder, many: W.holders, U: b.H, per: Math.max(1, Math.round(n / Math.max(1, b.H))), rows: 1, assumed: b.Hassumed, col: W.holder, ns: wh === 'ns' };
    if (pool) {
      const perH = Math.max(1, Math.round(n / Math.max(1, b.H)));
      if (b.unitsShared && !(pool.m && pool.m >= perH)) return { kind: 'poolheld', one: W.holder, many: W.holders, U: b.H, per: perH, rows: Math.min(pool.per || 1, perH), assumed: b.Hassumed, col: 'holder', m: pool.m };
      const m = pool.m || POOL_GUESS;
      return { kind: 'pool', one: 'pool', many: 'pools', U: sides * Math.floor(n / sides / m), per: m, rows: 1, m, mUnknown: !pool.m, col: 'pool', over: b.unitsShared ? W.holder : null };
    }
    return null;
  }
  // Whether the number of units is known (not a default litter size, not a guessed pool size).
  const unitsKnown = d => !(d.unit && (d.unit.assumed || d.unit.mUnknown));
  // The words for what counts as one in the read-back.
  function unitWords(d) { const W = P().words; return d.unit ? [d.unit.one, d.unit.many] : d.unitsShared ? [W.holder, W.holders] : [W.subject, W.subjects]; }
  // Power of a two-sided t test at level alpha, noncentral t, by integrating over the chi-square of the spread.
  // Job L (science review, 12 November 2026): integrated over s = the square root of the chi-square value, so the
  // integrand is finite at 0 for every df (with v itself, Simpson's rule left out an end that is infinite at df 1 and
  // 0.5 at df 2: 15% and 0.4% off). Simpson's rule with both ends.
  function power(d, df, scale, alpha) {
    const c = S.tInv(1 - alpha / 2, df), delta = d * scale, lg = S.lnGamma(df / 2);
    const top = Math.sqrt(df + 12 * Math.sqrt(2 * df) + 40), N = 4000, h = top / N; let sum = 0;
    const g = sv => {
      // the density of s: 2 s times the chi-square density at s squared
      const dens = sv > 0 ? Math.exp(Math.LN2 + (df - 1) * Math.log(sv) - sv * sv / 2 - (df / 2) * Math.LN2 - lg) : df === 1 ? Math.exp(Math.LN2 - 0.5 * Math.LN2 - lg) : 0;
      const r = c * sv / Math.sqrt(df);
      return dens * (S.normSf(r - delta) + S.normSf(r + delta));
    };
    for (let i = 0; i <= N; i++) sum += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * g(i * h);
    return sum * h / 3;
  }
  function detectable(k, paired, alpha) {
    const df = paired ? k - 1 : 2 * k - 2; if (df < 1) return NaN;
    return detectableDS(df, paired ? Math.sqrt(k) : Math.sqrt(k / 2), alpha);
  }
  // with different numbers of places on the two sides (job D science review): the two-sample t on n1 + n2 - 2 df
  function detectD(d) { if (d.placeLv && d.placeLv[0] !== d.placeLv[1]) { const [a, b] = d.placeLv; return detectableDS(a + b - 2, 1 / Math.sqrt(1 / a + 1 / b), 0.05); } return detectable(d.k, d.cross, 0.05); }
  // Kept by its three numbers: each answer costs 60 power integrals, and the files ask for the same few many times
  // (engine.js 93 alone tries up to 2k of them). The same inputs always give the same answer, so nothing changes.
  const dsKept = new Map();
  function detectableDS(df, scale, alpha) {
    if (df < 1) return NaN;
    const key = df + '|' + scale + '|' + alpha;
    if (dsKept.has(key)) return dsKept.get(key);
    let lo = 0.01, hi = 20;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (power(mid, df, scale, alpha) < 0.8) lo = mid; else hi = mid; }
    if (dsKept.size > 2000) dsKept.clear();
    dsKept.set(key, (lo + hi) / 2);
    return (lo + hi) / 2;
  }
  window.TrialPower = { power, detectable, detectableDS };

  // Curated built-in pack measures whose linear/raw scale is deterministic (never user-typed or raw unit strings).
  const KNOWN_SCALE_RAW = new Set([
    'cells:viab',
    'chemistry:yield', 'chemistry:purity', 'chemistry:ph', 'chemistry:mp',
    'education:test', 'education:att', 'education:survey',
    'flies:bw', 'flies:sleep',
    'medicine:sbp', 'medicine:wt',
    'mice:bw', 'mice:food',
    'physics:voltage', 'physics:current', 'physics:temperature',
    'plants:ht', 'plants:fw', 'plants:dw', 'plants:yld',
    'psychology:total',
    'silk-materials:swell', 'silk-materials:via',
    'silkworms:lw', 'silkworms:cw', 'silkworms:sw', 'silkworms:sr', 'silkworms:fl',
    'sports:jump', 'sports:power',
  ]);
  function inferredLoss() {
    const d = scr('s_drop');
    if (!(d && ok(d.when))) return null;
    const a = A('s_drop') || {};
    if (a.id === 'none') return { none: true };
    if (a.id === 'ns') return { nd: true };
    if (a.id === 'some' && num(a.text) > 0 && design().n > 0) {
      const pct = (100 * num(a.text)) / design().n;
      const v = pct < 1 ? String(Math.max(0.1, Math.round(pct * 10) / 10)) : String(Math.min(99, Math.round(pct)));
      return { v };
    }
    return null;
  }

  const C = {
    has_n: () => num(about().n) > 0,
    kind_unknown: () => { const m = mainMeasure(); return !!m && m.kind === 'ask'; },
    has_measure: () => measures().length > 0,
    // trial 6 fixes 1, 2, 6 and 11 (ported from the trial player, 19 November 2026)
    no_holder: () => !P().words.holder,
    typed_measure: () => measures().some(m => m.typed),
    has_sample: () => sampled().length > 0,
    many_sampled: () => sampled().length > 1,
    form_replaces: () => differs() && (((A('o_contrast') || {}).id === 'replace') || (!!form() && !!form().replaces)),
    not_replaces: () => !(differs() && (((A('o_contrast') || {}).id === 'replace') || (!!form() && !!form().replaces))),
    form_live: () => differs() && !!form() && !!form().live,
    excl_any: () => { const a = A('r_other_excl'); return !!a && (((a.ids || []).some(x => x !== 'none')) || !!clean(a.text)); },
    each_unit_known: i => { const m = measures()[i]; return !!m && !!m.packUnit; },
    each_generic: i => { const m = measures(true)[i]; return !!m && !m.typed && (!P() || P().id === 'neutral'); },   // only the plain words can be named (o_mname)
    each_unit_unknown: i => { const m = measures()[i]; return !!m && !m.packUnit && ['number', 'ask'].includes(m.kind); },
    reach_asked: () => differs() && form() && form().reach && !!P().words.holder && P().features.housing !== 'none' && (A('o_together') || {}).id !== 'alone',
    not_cross: () => !cross(),
    // o_cross 'before' already says there is a reading before and one after: o_when then offers neither start and end nor
    // once at the end, and offers 'beforeafter' (one value under each condition, no readings over time) instead (B3)
    before_after: () => ok((scr('o_cross') || {}).when) && (A('o_cross') || {}).id === 'before',
    not_before_after: () => !C.before_after(),
    many_measures: () => measures().length > 1,
    both_sexes: () => P().features.sexes && num(about().nf) > 0 && num(about().nm) > 0,
    aim_names_sex: () => /\b(female|male|females|males|sex|sexes|women|men|girls|boys)\b/i.test(aimText()),
    aim_open: () => { const a = aimInfo(); return !a.measure; },
    one_number_measure: () => !!numberMeasure(),
    // job J: the main result is a number read off (the scale questions q_zero and q_zero_what)
    main_number: () => outsideKind() === 'number' && !!mainMeasure(),
    main_count: () => outsideKind() === 'count' && !!mainMeasure(),
    sex_can_ask: () => { const x = sexDetectable(); return Number.isFinite(x) && x <= 1; },
    repeated: () => ['startend', 'daily', 'weekly', 'logged', 'set'].includes((A('o_when') || {}).id),
    aim_names_speed: () => /\b(fast|faster|rate|speed|quick|quickly)\b/i.test(aimText()),
    together: () => together() && !!P().words.holder,
    related_known: () => { const r = about().related; return !!r && r !== 'dk'; },
    form_made: () => differs() && !!form() && !!form().made,
    form_in_food: () => differs() && !!form() && !!form().food,
    form_vehicle: () => differs() && !!form() && !!form().vehicle,
    measure_auto: () => !!(mainMeasure() && mainMeasure().auto),
    n_large: () => num(about().n) >= (P().large_n || 200),
    n_small: () => num(about().n) < (P().large_n || 200),
    usual_not_matched: () => { const u = A('o_usual'); const o = u && options(scr('o_usual')).find(o => o.id === u.id); return !(o && /looks|same pill|same tablet|same procedure/.test(o.label)); },
    // job L: more than one strain, line, kind of cell or stage ticked; age or a typed thing to allow for
    several_lines: () => lineCount() >= 2,
    event_ask: () => !!eventMeasure(),
    given_death: () => differs() && !!eventMeasure() && (A('o_event') || {}).id === 'yes',
    sleep_auto: () => !!P().features.sleep_rule && measures().some(m => m.auto),
    given_or_groups: () => differs() || natureGroups(),
    elig_age: () => ((A('o_elig') || {}).ids || []).includes('age'),
    line_made: () => !!madeOpt(),
    // fly rows decided by agents 19 November 2026 (faults task 3)
    controls_ask: () => !!lineName() && otherLines().length >= 2,
    not_gal4: i => !/>/.test(lineName()) && !/>/.test(otherLines()[i] || ''),
    not_line_case: () => !lineCase(),
    /* plan-novice l4l: two different measures on the same ones, nothing given on purpose (n_allow) */
    relate_pair: () => !differs() && obsRoute().route === 'relate',
    /* plan-novice l4l: amounts given as numbers, three or more values with the side given none (q_trend) */
    amounts_numbers: () => { const l = amountNums(); return noneSide() && !!l && l.length > 0 && new Set([0, ...l]).size >= 3; },
    not_line_plain: () => !(lineCase() && !differs()),
    given: () => differs(),
    given_or_line: () => differs() || lineCase(),
    main_event: () => mainEvent(),
    // tester wiring 4a: o_again and o_recognise (a time result, from the pack or typed and answered as a time)
    main_time: () => outsideKind() === 'time',
    units_shared: () => design().unitsShared,
    not_event: () => !mainEvent(),
    /* s_loss (M9): asked unless s_drop already settles it (none, ns, or a number with total n) */
    loss_ask: () => {
      const d = scr('s_drop');
      if (!(d && ok(d.when))) return true;
      const a = A('s_drop') || {};
      if (a.id === 'none' || a.id === 'ns') return false;
      if (a.id === 'some' && num(a.text) > 0 && design().n > 0) return false;
      return true;
    },
    main_auto: () => mainAuto(),
    not_event_or_auto: () => !mainEvent() && !mainAuto(),
    settle_ask: () => { const q = scr('q_days'); return !(q && ok(q.when) && (A('q_days') || {}).id === 'notfirst'); },
    surv_end: () => survEnd(),
    not_surv_end: () => !survEnd(),
    no_earlier_numbers: () => ['nohave', 'no', 'dk'].includes((A('o_earlier') || {}).id),
    form_inj: () => differs() && !!form() && form().id === 'inj',
    sleep_chosen: () => !!P().features.sleep_rule && ((A('o_measures') || {}).ids || []).includes('sleep'),
    two_groups: () => differs() || natureGroups(),
    line_named: () => !!madeOpt() && !!lineName(),
    control_1: () => !!lineName() && otherLines().length >= 1,
    control_2: () => !!lineName() && otherLines().length >= 2,
    control_3: () => !!lineName() && otherLines().length >= 3,
    allow_age: () => ((A('q_allow') || {}).ids || []).includes('age'),
    allow_typed: () => !!clean((A('q_allow') || {}).text),
    aim_groups: () => !differs() && !lineCase() && (A('q_aim') || {}).id === 'groups',
    aim_pairpick: () => !differs() && !lineCase() && (A('q_aim') || {}).id === 'pair',
    aim_fixed: () => !differs() && !lineCase() && /^m_/.test((A('q_aim') || {}).id || '') && ['number', 'count', 'score', 'ask'].includes(kindOf(firstMeasure())),
    aim_share: () => !differs() && !lineCase() && /^m_/.test((A('q_aim') || {}).id || '') && ['yesno', 'category'].includes(kindOf(firstMeasure())),
    aim_pair: () => !differs() && !lineCase() && (A('q_aim') || {}).id === 'pair' && /^p_/.test((A('n_pair') || {}).id || '') && !!pairMeasure(),
    share_nod: () => { if (differs() || lineCase() || !/^m_/.test((A('q_aim') || {}).id || '') || kindOf(firstMeasure()) !== 'yesno') return false; const s = A('n_share'); if (!s || s.id !== 'yes') return false; const p = window.TrialObserved.parseShare(s.text); return p.ok && !p.pct && p.parts.length === 2 && p.parts[0] !== p.parts[1]; },
    one_per_holder: () => { const d = design(); return d.grouped && !d.Hassumed && d.n > 0 && d.H >= d.n; },
    // job D (12 November 2026): how many places on each side, asked only when what is given needs a place of its own
    two_sides: () => differs() && !cross() && outsideSidesK() === 2,
    /* two things compared, side by side or in turn (q_purpose: equivalence and non-inferiority are sized for two only; L4c, 10 Dec 2026) */
    two_compared: () => differs() && outsideSidesK() === 2,
    // job W (lot rule, two statisticians agreed): more than one lot or batch in a plan, so ask who gets which lot
    lots_vary: () => { const l = (shownA('s_lot') || {}).id, b = (shownA('s_batch') || {}).id; return l === 'week' || l === 'day' || b === 'more'; },
    // a real 1 on a side, or "Not decided yet" while the question still applies, leads to x_s_place (UI reviews, job D)
    // faults.md E task 2 (19 November 2026; L23, L24; P5, P9, P16, P17, P63; requirements rule 8): a screen whose answer
    // the way in or an earlier answer already gives is never shown, and an answer that cannot apply is never offered.
    // st.known: screens the way in answered (the prototype's buttons); the field is always chosen before the questions.
    data_unknown: () => !(st.known || []).includes('g_data'),
    live_unknown: () => { const id = (A('o_live') || {}).id; return !id || id === 'unsure'; },   // decision A: r3_replace only when o_live gave no answer
    org_unknown: () => !st.pack && !(st.known || []).includes('o_org'),
    // D2 (1 Dec 2026): no ticked field has a word list, so the plain words stand in; the screen n_kind asks what is studied (job chooser-b)
    no_word_list: () => st.pack === NEUTRAL_PACK,
    not_injected: () => !(differs() && !!form() && form().id === 'inj'),
    amount_open: () => !(ok((scr('o_amounts') || {}).when) && ['one', 'amounts'].includes((A('o_amounts') || {}).id)),
    age_not_set: () => !C.elig_age(),
    runs_once: () => !(ok((scr('s_runs') || {}).when) && (A('s_runs') || {}).id === 'more'),
    not_startend: () => (A('o_when') || {}).id !== 'startend',
    holders_unknown: () => !(ok((scr('o_per_holder') || {}).when) && A('o_per_holder') && num(A('o_per_holder').v) > 0),
    scale_ask: () => { const m = mainMeasure(); if (!m) return false; return !(!m.typed && P() && KNOWN_SCALE_RAW.has(P().id + ':' + m.id)); },
    aim_ask: () => !(pruneRedundant() && differs() && measures().length >= 1 && !!A('o_given')),
    prep_folded: () => !!(HOST && typeof HOST.skip === 'function' && HOST.skip('s_prep')),
    prep_who_ask: () => C.prep_folded() ? true : (A('s_prep') || {}).id === 'yes',
    not_self_report: () => (A('o_who') || {}).id !== 'self_online',
    // fly row 15: no measuring day, time or place for a measure a machine logs or a time until an event
    measured_by_hand: () => { const ms = measures(), a = A('q_main'), one = a && a.id !== 'several' && ok((scr('q_main') || {}).when) ? ms.filter(m => m.id === a.id) : []; const pick = one.length ? one : ms; return !pick.length || pick.some(m => !m.auto && kindOf(m) !== 'time'); },
    // the other side gets the carrier, nothing, or not decided: the strain question cannot apply
    live_other_strain: () => { const q = scr('o_usual'), u = A('o_usual'); if (!q || !ok(q.when) || !u) return true; const o = options(q).find(x => x.id === u.id); return !!o && !!o.typein; },
    live_not_fresh: () => (A('s_live_start') || {}).id !== 'fresh',
    // problem row 4, fault 49: with both sexes the total is females plus males, worked out, never typed
    n_typed: () => !(ok((scr('o_sex') || {}).when) && (A('o_sex') || {}).id === 'both'),
    place_one_side: () => { const q = scr('s_place_n'), a = A('s_place_n') || {}, l = placeLevels(); return (!!q && ok(q.when) && !!a.nd) || (!!l && Math.min(...l) < 2); },
  };
  // How many places on each side, [without, with], from s_place_n or s_place_n_done; null when not asked, blank or not
  // whole numbers. Read by choice.js as the levels of the tied place: 2 or more on each side makes the place the unit.
  // what the place counts mean, on the screen (P7, P9); state: ok, nd, bad (typed but not whole numbers from 1 to 1000) or blank
  function placeState(q) { const a = A(q.id) || {}; if (a.nd) return 'nd'; const t = [a.with, a.without].map(v => String(v == null ? '' : v).trim()); const good = v => /^\d{1,4}$/.test(v) && +v >= 1 && +v <= 1000; if (t.some(v => v !== '' && !good(v))) return 'bad'; return t.every(good) ? 'ok' : 'blank'; }
  function placeSay(q) {
    const W = P().words, s = placeState(q), l = placeLevels(), g = esc(slot('given'));
    if (s === 'bad') return `<p class="soft small">Type a whole number from 1 to 1000 in each box.</p>`;
    if (s === 'nd') return /_done$/.test(q.id) ? `<p class="soft small">Tally then takes one ${esc(W.place)} on each side, so the ${esc(W.place)} and ${g} cannot be told apart.</p>` : `<p class="soft small">Until you know, Tally takes one ${esc(W.place)} on each side.</p>`;
    if (s !== 'ok' || !l) return '';
    if (Math.min(...l) >= 2) return `<p class="soft small">Each ${esc(W.place)} then counts as one: ${l[1]} with ${g}, ${l[0]} without.</p>`;
    return /_done$/.test(q.id) ? `<p class="soft small">With one ${esc(W.place)} on a side, the ${esc(W.place)} and ${g} cannot be told apart.</p>` : '';
  }
  function placeLevels() {
    if (!differs() || cross() || outsideSidesK() !== 2) return null;
    const q = ['s_place_n', 's_place_n_done'].find(x => scr(x) && ok(scr(x).when) && A(x)); if (!q) return null;
    const a = A(q); if (a.nd) return null; const w = num(a.with), o = num(a.without);
    return w && o && Number.isInteger(w) && Number.isInteger(o) && w <= 1000 && o <= 1000 ? [o, w] : null;
  }
  function ok(conds) {
    return (conds || []).every(c => {
      if (c.f) { const v = P().features[c.f]; return c.is !== undefined ? v === c.is : !!v; }
      if (c.w) return !!P().words[c.w];
      if (c.p) return Array.isArray(P()[c.p]) && P()[c.p].length > 0;
      // g_data: no answer, or one of an odd shape, counts as planning, as tense() reads it (S5, 26 Nov 2026), so the
      // plan-only screens (r_analyst, s_interim, r_codes) are still asked
      if (c.a === 'g_data') return c.is.includes(finished() ? A('g_data').id : 'plan');
      if (c.a) { const v = A(c.a); return !!v && c.is.includes(v.id); }
      if (c.c) return !!(C[c.c] && C[c.c](c.i));
      if (c.fv) return c.is.includes((A('o_about') || {})[c.fv]);
      return true;
    });
  }
  /* a host may leave out a screen it never shows (Tally leaves out the trial's second 3Rs page, Daniel 8 Dec 2026); the tester page has no skip.
     Intermediate part dashboards (dash_s1..3) still show holdScreen when any required question in that part is open or clashes with the sheet. */
  const shown = q => {
    const fNow = form(), fId = fNow ? fNow.id : '';
    if (pruneRedundant() && fNow && fNow.autoGiven && ['o_given', 's_prep_who', 's_lot', 's_batch'].includes(q.id)) return false;
    if (pruneRedundant() && q.id === 's_batch' && ((A('o_who') || {}).id === 'self_online' || ['cond', 'teach', 'class', 'prog', 'prompt', 'campaign', 'policy', 'price', 'method', 'proc', 'process', 'field', 'setting'].includes(fId))) return false;
    if (pruneRedundant() && q.id === 'o_reach' && ok((scr('o_together') || {}).when) && (A('o_together') || {}).id === 'together' && (A('o_reach') || {}).id) return false;
    if (q.type === 'dash' && !q.last && HOST && typeof HOST.skip === 'function' && HOST.skip(q.base || q.id)) {
      return openRequired(q.section).length > 0 || mismatches(q.section).length > 0;
    }
    return !(HOST && typeof HOST.skip === 'function' && HOST.skip(q.base || q.id)) && (q.type === 'open' || q.type === 'dash' || ok(q.when));
  };
  /* No guessing (job no-guessing, 4 Dec 2026; Daniel: a fact that can change the test or the result is never settled by
     a default). A screen marked "required" in questions.json is open while it is on the path and has no answer, or only
     "Not sure", "Not decided yet" or "I don't know". upTo: the last part to look in (its id; left out: every part);
     passed: only screens already gone past (the facts while the questions are still running). */
  function openRequired(upTo, passed) {
    const last = upTo == null ? Q.sections.length - 1 : sectionIndex(upTo);
    const far = Math.max(st.at, ...(st.history || []));   // the furthest screen reached: after "Tap to change" st.at is an earlier one (review, 4 Dec 2026)
    return FLOW.filter((q, i) => q.required && (!passed || i < far) && sectionIndex(q.section) >= 0 && sectionIndex(q.section) <= last && !(HOST && typeof HOST.skip === 'function' && HOST.skip(q.base || q.id)) && ok(q.when) && window.TrialChoice.isOpenAnswer(A(q.id), q.unsure_ok && !(q.id === 'o_length_event' && endNeeded())));
  }
  /* An answer the sheet contradicts (the same ID in two groups after "each has one or the other"; several to a holder
     after "alone") is kept, and raised at the end of the part that asked it. The host reads the sheet (Tally: qflow.js,
     TallyHandover.clash); the tester page has none. -> [{ screen, text, examples }] */
  const CLASH = {
    id_in_two_groups: 'In your sheet the same {subject} is in more than one group. Your answer was that each {subject} has one or the other.',
    id_one_group: 'In your sheet no {subject} is in more than one group. Your answer was that each {subject} has both, one after the other.',
    holder_shared: 'In your sheet more than one {subject} is in a {holder}. Your answer was that each lives alone.',
  };
  function mismatches(upTo) {
    if (!HOST || typeof HOST.clash !== 'function') return [];
    const id = q => { const s = scr(q); return s && s.id && ok(s.when) ? (A(q) || {}).id : undefined; };
    let r = []; try { r = HOST.clash({ cross: id('o_cross'), together: P().features.housing === 'always' ? 'together' : id('o_together') }) || []; } catch (e) { r = []; }
    const last = upTo == null ? Q.sections.length - 1 : sectionIndex(upTo);
    return (Array.isArray(r) ? r : []).filter(x => x && hasKey(CLASH, x.code) && scr(x.screen).id && sectionIndex(scr(x.screen).section) <= last)
      .map(x => ({ screen: x.screen, text: fill(CLASH[x.code]), examples: (Array.isArray(x.examples) ? x.examples : []).slice(0, 3).map(String) }));
  }
  /* the end of a part while something is open or does not match: what is left, each a link back to its question; the
     part is not done until it is settled. Nothing here says what an answer would do to the analysis. */
  function holdScreen(q, open, mm) {
    const link = (id, words, more) => `<li><span class="part" data-goto="${esc(id)}" title="${esc(fill('Tap to change'))}">${esc(words)}</span>${more ? ` <span class="soft">${esc(more)}</span>` : ''}</li>`;
    const a = open.length ? `<p>${esc(fill('Still to answer:'))}</p><ul class="planlist" data-open>${open.map(s => link(s.id, fill(ov(s).text))).join('')}</ul>` : '';
    const b = mm.length ? `<p>${esc(fill('Your answers and your sheet do not match. Change the answer or the sheet to go on:'))}</p><ul class="planlist" data-clash>${mm.map(m => link(m.screen, m.text, m.examples.length ? m.examples.join(', ') : '')).join('')}</ul>` : '';
    const advNote = open.length && pruneRedundant()
      ? `<div class="say soft adv-hold"><p><b>Need to ask your advisor?</b> Save your progress, talk to your advisor to find answers for these questions, and come back when you are ready.</p></div>`
      : '';
    const advBtn = open.length && pruneRedundant()
      ? `<span class="grow"></span><button class="btn primary" data-act="advisor">${esc(fill('Save & get advisor questions'))}</button>`
      : '';
    return `<div class="qbody"><div class="dash" data-hold><div><h1>${esc(fill('Before this part is done'))}</h1>${a}${b}${advNote}</div></div></div><div class="qfoot"><div class="row"><button class="btn ghost" data-act="back"${canBack() ? '' : ' disabled'}>${esc(fill('Back'))}</button>${advBtn}</div></div>`;
  }

  // ---------- words ----------
  function slot(name) {
    const W = P().words, d = design();
    if (Object.prototype.hasOwnProperty.call(W, name) && W[name] !== undefined) return W[name];
    switch (name) {
      case 'social_why': return P().social_why || '';
      case 'second': { const t = clean((A('q_second') || {}).text); return t || 'the other thing'; }
      case 'allow_other': { const t = clean((A('q_allow') || {}).text); return t || 'it'; }
      case 'given': return A('o_given') || 'it';
      case 'line_name': return lineName() || 'the line';
      case 'event_measure': { const m = eventMeasure(); return m ? low(m.label) : 'it'; }
      case 'event': { const o = A('o_event'), t = o && o.id === 'other' ? clean(o.text) : ''; return t || (eventMeasure() || {}).event || 'dies'; }
      case 'control': case 'control_b': case 'control_c': return otherLines()[{ control: 0, control_b: 1, control_c: 2 }[name]] || 'the other line';
      case 'age_eg': case 'line_name_q': case 'line_name_eg': case 'end_eg': return '';
      case 'end': return endText() || 'the end';
      case 'control_or_usual': return lineCase() ? controlNames()[0] : (usualText() || 'the usual');
      case 'controls': return andList(controlNames());
      case 'pick_bias': return 'the most promising-looking ' + W.subjects;
      case 'other_name': { const u = usualText(); return u || 'without ' + (A('o_given') || 'it'); }
      case 'measure': { const m = mainMeasure(); return m ? low(m.label) : 'what you measure'; }
      case 'aim_measure': { const m = aimMeasure(); return m ? m.label : ''; }
      case 'related': { const r = about().related, o = (P().related_options || []).find(x => x.id === r); return o ? low(o.label) : ''; }
      case 'pickwhat': return d.placeLv ? W.places : d.unit && d.unit.kind === 'parent' ? PARENT_WORDS[d.unit.par][1] : d.unit && (d.unit.kind === 'whole' || d.unit.kind === 'poolheld') ? W.holders : d.unitsShared ? W.holders : W.subjects; // job X: the places first, when they are the unit
      case 'parents': { const v = parentOf(); return v ? PARENT_WORDS[v][1] : 'parents'; }
      case 'n': return String(d.n);
      case 'your_n': return d.n ? `${d.n} ${W.subjects}` : W.subjects;
      // Daniel's decision A (19 November 2026): the answer to o_live fills the Replacement part of the 3Rs page
      case 'replace_note': return C.live_unknown() ? `For example, not with cells, tissue or a computer model.` : '';
      case 'replace_said': case 'replace_said_b': {
        const id = ok((scr('o_live') || {}).when) && (A('o_live') || {}).id;
        const R = { measure: `live ${W.subjects} are essential, because you measure something only a living ${W.subject} shows`, rule: `live ${W.subjects} are essential, because a regulator requires tests in live ${W.subjects}`, part: `you could use cells, tissue or a computer model for some of the question, and you have checked what could be replaced`, tissue: `no live ${W.subjects} are used: you take tissue or cells from them`, no: `you could use cells, tissue or a computer model instead of live ${W.subjects}, and you have checked whether live ${W.subjects} are needed` }[id];
        if (name === 'replace_said') return 'Replace: ' + (R || `this question cannot be answered without live ${W.subjects}`);
        return R ? `Replace, from your answer at the start: ${R}.` : '';
      }
      case 'social_more': return P().social_more || '';
      case 'records_more': return P().records_more || '';
      case 'vehicle': return vehicleText();
      case 'counts_as_one': return countsAsOne();
      case 'number_measure': { const m = numberMeasure(); return m ? m.label : ''; }
      case 'weak_measures': { const m = numberMeasure(); return andList(measures().filter(x => !m || x.id !== m.id).map(x => low(x.label))); }
      case 'sex_numbers': return sexNumbers();
      case 'course_example': return courseExample();
      case 'more_cost': return moreCost();
      case 'pair_a': { const m = firstMeasure(); return m ? bare(m.label) : 'the first measure'; }
      case 'pair_b': { const m = pairMeasure(); return m ? bare(m.label) : 'the other measure'; }
      case 'unit_in': { const m = firstMeasure(); return m && m.unit ? `, in ${m.unit}` : ''; }
      case 'share_a': case 'share_b': { const s = A('n_share'), p = window.TrialObserved.parseShare(s && s.text); return p.ok ? String(p.parts[name === 'share_a' ? 0 : 1]) : '?'; }
      // trial 6 fixes, ported from the trial player (19 November 2026)
      case 'one_not_other': { const ms = measures(); if (ms.length < 2) return low((ms[0] || {}).label || 'it'); return ms.length === 2 ? `${low(ms[0].label)} but not ${low(ms[1].label)}` : `${low(ms[0].label)} but not the others`; }
      case 'both_all': return measures().length > 2 ? 'all' : 'both';
      case 'allow_eg': {
        const e = [];
        if (!(C.repeated() || C.before_after())) e.push('starting ' + slot('measure'));
        if (P().features.age && !C.elig_age()) e.push('age');
        if (!e.length && W.origin) e.push('which ' + W.origin + ' they come from');
        if (!e.length) e.push('another baseline trait');
        return e.join(' or ');
      }
      case 'excl_picked': {
        const a = A('r_other_excl');
        if (!a) return 'these exclusions';
        const qx = scr('r_other_excl'), opts = Array.isArray(qx.options) ? qx.options : [];
        const picked = (a.ids || []).filter(id => id !== 'none').map(id => {
          if (id === 'other' && clean(a.text)) return clean(a.text);
          if (id === 'ill') return `a ${W.subject || 'subject'} falling ill`;
          const o = opts.find(x => x.id === id);
          return o ? low(fill(o.label)) : '';
        }).filter(Boolean);
        if (clean(a.text) && !(a.ids || []).includes('other')) picked.push(clean(a.text));
        return picked.length ? andList(picked) : 'these exclusions';
      }
      case 'sample_measures': return andList(sampled().map((m, i) => i ? low(m.label) : m.label));
      case 'sample_of': { const s = sampled(); return s.length === 1 && s[0].sample_of ? s[0].sample_of : 'sample'; }
      case 'giver_q': { const f = differs() && form(); return f && f.give_q ? f.give_q : 'Who will give {given} to the {subjects}?'; }
      case 'repeat_eg': return 'in duplicate wells';
      case 'repeat_head': { const s = sampled(); return s.length === 1 ? s[0].label + ': ' : ''; }   // "Liver: " so the question is seen to be about that tissue or measure
      // a pack with no word for what can be spoiled or lost (plants, people, sport): the neutral pack's own word (source/web/field.js),
      // never the raw slot (job field-words, fault 9 of docs/jobs/trial-walk/FAULTS.md, 3 Dec 2026)
      case 'lost_item': return 'sample';
      case 'apart_given': return differs() ? `, apart from ${slot('given')}` : '';
      case 'welfare_line': return W.welfare_check ? `${W.welfare_check} does not count.` : '';
      case 'compare_what': return differs() ? `the ${W.subjects} with and without ${slot('given')}` : 'the results';
      case 'usual_change': { const m = mainMeasure(); return m && m.usual_change ? `${m.usual_change.text} (${m.usual_change.source})` : `Tally has no usual value for ${m ? low(m.label) : 'this'} with a source yet, so it shows none. You can go on and come back to this later.`; }
      case 'replaces_eg': { const f = form(); return f && f.replaces_eg ? 'For example ' + f.replaces_eg : ''; }
      case 'usual_name': { const f = form(); return f && f.usual_name ? f.usual_name : 'the usual'; }
      case 'replaces': return clean(A('o_replaces')) || 'it';
      // faults task 5 (19 November 2026): o_amounts says "amount" for a dose, "version" for anything else (Problem questions row 9);
      // s_drop says how the field loses its {subjects}, never "lose" (row 40; a pack's own drop_word wins, above)
      case 'amount_word': { const f = A('o_form'); if (!f || ['food', 'mixed', 'add_water', 'pill', 'inj', 'live', 'drug', 'take', 'supp', 'added', 'leaf', 'diet', 'feed', 'water', 'spray', 'dose', 'reagent', 'solvent', 'nutrient', 'antibiotic', 'price'].includes(f.id)) return 'amount'; return ['gas', 'env', 'proc', 'process', 'temp', 'hypoxia', 'light', 'media_env', 'field', 'setting'].includes(f.id) ? 'level' : 'version'; }
      case 'drop_word': return P().features.consent ? 'drop out' : P().features.origin ? 'die or be removed' : 'be spoiled or discarded';
      default: {
        const e = /^each(\d+)_(\w+)$/.exec(name);
        if (e) { const m = measures()[Number(e[1])]; if (!m) return ''; if (e[2] === 'measure') return low(m.label); if (e[2] === 'measure_or_it') { const nm = A('o_mname_' + Number(e[1])); return !m.typed && (!P() || P().id === 'neutral') && !(nm && nm.id === 'name' && clean(nm.text)) ? 'it' : low(m.label); } if (e[2] === 'unit') return m.packUnit || ''; if (e[2] === 'unit_name') { const un = Q.unit_names || {}; return (hasKey(un, m.packUnit) && typeof un[m.packUnit] === 'string' ? un[m.packUnit] : m.packUnit) || ''; } }
        return '{' + name + '}';
      }
    }
  }
  function fill(s) { if (HOST && HOST.tr) s = HOST.tr(String(s || '')); let t = fill1(s); for (let i = 0; i < 2 && /\{[A-Za-z0-9_]+\}/.test(t); i++) t = fill1(t); return t; }
  function fill1(s) {
    return String(s || '').replace(/(\b([Aa])n? )?\{([A-Za-z0-9_]+)\}/g, (m, art, a, name) => {
      const isCap = /^[A-Z]/.test(name); let v = slot(isCap ? name.charAt(0).toLowerCase() + name.slice(1) : name); if (isCap) v = cap(v);
      // the article before a slot follows the word put in it ("a {place}" with "incubator" reads "an incubator")
      if (!art) return v;
      return v && !/^\{/.test(v) ? (a === 'A' ? cap(aan(v)) : aan(v)) + ' ' + v : art + v;
    });
  }
  function sexNumbers() {
    const s = strength(), x = sexDetectable(), W = P().words;
    if (!s) return '';
    if (!Number.isFinite(x)) return `With ${s.say}, there are too few on each side to split by sex.`;
    const main = detectable(s.k, false, 0.05);
    return x <= 1 ? `With ${s.say}, you can ask it. It can show a difference between the change in females and the change in males of about ${x.toFixed(1)} times ${spreadIn(s.d)}; the main question can show about ${main.toFixed(1)}.` : `With ${s.say}, the change in females and the change in males would have to differ by about ${x.toFixed(1)} times ${spreadIn(s.d)} to show, which is very large; the main question can show about ${main.toFixed(1)}.`;
  }
  const DAYS = { minutes: 1 / 1440, hours: 1 / 24, days: 1, weeks: 7, months: 30.44, years: 365.25 };
  function readingsCount() {
    const w = (A('o_when') || {}).id, le = A('o_length'); if (!le || !num(le.v) || !pick(DAYS, le.unit)) return 0;
    const days = num(le.v) * pick(DAYS, le.unit), step = pick({ daily: 1, weekly: 7 }, w);
    if (w === 'startend') return 2;
    return step && days >= step ? Math.floor(days / step) + 1 : 0;
  }
  function courseExample() {
    const r = readingsCount(), le = A('o_length'), W = P().words, m = slot('measure');
    if (!r || r < 3) return '';
    return `For you: about ${r} readings of ${m} for each ${W.subject} over ${le.v} ${le.unit}. The last reading compares the final one, allowing for the first. How fast it changes draws one line through all ${r} for each ${W.subject}. The whole course compares them reading by reading.`;
  }
  function moreCost() {
    const s = strength(), W = P().words, x = extraFor(0.025);
    const base = 'Your main question keeps its full strength. A second question costs a little strength of its own: two questions is fine, three is pushing it.';
    if (!s || !x) return base;
    return `${base} With ${s.say}, a third question would need about ${x.more} more ${W.subjects} (${x.all} in all) to keep the same strength.`;
  }
  const PARENT_WORDS = { mother: ['mother', 'mothers'], father: ['father', 'fathers'], both: ['pair of parents', 'pairs of parents'] };
  // The read-back line for a litter, a pool or a reading for a whole holder: what counts as one, and how many.
  function unitLine(d) {
    const W = P().words, u = d.unit, g = slot('given'), k = d.k, n1 = k === 1 ? u.one : u.many;
    if (u.kind === 'parent') {
      const pw = PARENT_WORDS[u.par], who = u.par === 'father' ? `their father gets ${g}` : u.par === 'both' ? `both their parents get ${g}` : `their mother gets ${g}`;
      return `The ${W.subjects} do not get ${g} themselves: ${who}, so each ${u.one} counts as one. ${u.assumed ? `Once you know how many ${pw[1]} get it, Tally will say how many ${u.many} there are; until then about ${u.per} ${W.subjects} to ${aan(u.one)} ${u.one} is used` : `You ${will('will have', 'had')} ${k} ${n1} with ${g} and ${k} without`}`;
    }
    if (u.kind === 'whole') return `${cap(slot('measure'))} is taken for each whole ${W.holder}, so each ${W.holder} counts as one. ${u.assumed ? `Once you know how many ${W.holders} there are, Tally will say how many have ${g}` : `You ${will('will have', 'had')} ${k} ${n1} with ${g} and ${k} without`}`;
    if (u.kind === 'poolheld') return `The readings are pooled inside each ${W.holder}, and the ${W.subjects} in ${aan(W.holder)} ${W.holder} share ${g}, so each ${W.holder} counts as one. ${u.assumed ? `Once you know how many ${W.holders} there are, Tally will say how many have ${g}` : `You ${will('will have', 'had')} ${k} ${n1} with ${g} and ${k} without`}`;
    if (!u.mUnknown && k < 2) return `Each pooled reading counts as one: ${u.m} ${W.subjects} to a pool leaves ${k} pooled ${k === 1 ? 'reading' : 'readings'} on each side, too few to compare`;
    return u.mUnknown ? `Each pooled reading counts as one. How many ${W.subjects} go into one is not decided, so Tally cannot yet say how many pooled readings ${will('there will be', 'there were')}` : `Each pooled reading counts as one: ${u.m} ${W.subjects} to a pool, so you ${will('will have', 'had')} ${k} pooled ${k === 1 ? 'reading' : 'readings'} with ${g} and ${k} without`;
  }
  function usualText() {
    const r = A('o_usual_replace');
    if (C.form_replaces() && r) return r.id === 'u0' ? fill('{usual_name}, with {replaces}') : clean(r.text);
    const u = A('o_usual'); if (!u) return '';
    if (u.text) return u.text;
    const o = options(scr('o_usual')).find(o => o.id === u.id);
    return o ? low(o.label.replace(/ \(type it\)/, '')) : '';
  }
  function vehicleText() {
    // a form that is itself a carrier ("Something added to the water"): no carrier question, the carrier is known (fix 6)
    const f = differs() && form(); if (f && f.vehicle_is) return { food: 'food', water: 'drinking water' }[f.vehicle_is] || f.vehicle_is;
    const v = A('o_vehicle'); if (!v || v.id === 'none' || v.id === 'nd') return '';
    if (v.id === 'other') return v.text || 'the same carrier';
    // The pack may relabel the carriers for its field (job Q, 11 November 2026): read the label shown, without its article.
    const o = (ov(scr('o_vehicle')).options || []).find(x => x.id === v.id); if (!o) return '';
    const s = o.label.replace(/^(The|A|An) /, ''); return /^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
  }
  // Three groups (Daniel, 22 November 2026: "yes, change the sentences for three groups"): their names in order, the
  // usual one first, as the user typed them; null for two groups, or when each one has every thing in turn. The plan's
  // sentences then name every group, where the two-group ones would say "half" and "with and without".
  // the two names typed on "More than one {amount_word}" ("Blend, Formula"; "Blend and Formula"), kept as the groups' names in place of
  // "{given} (lower version)" (Daniel's four-persona test, 9 Dec 2026, item 3); null unless exactly two names are typed
  function typedVersions() {
    const a = ok((scr('o_amounts') || {}).when) ? A('o_amounts') || {} : {};
    if (a.id !== 'amounts') return null;
    const xs = String(a.text || '').split(/\s*(?:,|;|\/|&|\band\b)\s*/i).map(clean).filter(Boolean);
    return xs.length === 2 && xs[0].toLowerCase() !== xs[1].toLowerCase() ? xs : null;
  }
  function armNames() {
    if (!differs() || cross() || outsideSidesK() !== 3) return null;
    const g = slot('given'), a = ok((scr('o_amounts') || {}).when) ? A('o_amounts') || {} : {}, w = slot('amount_word');
    const usual = usualText() || 'no ' + g;
    if (a.id === 'others') return [usual, g, clean(a.text) || 'something else'];
    if (a.id !== 'amounts' && (A('q_second') || {}).id === 'yes' && (A('q_second_mix') || {}).id === 'no' && ok((scr('q_second_mix') || {}).when)) return [usual, g, `${g} with ${clean(slot('second')) || 'the other thing'}`];
    const tv = typedVersions(); if (tv) return [usual, tv[0], tv[1]];
    return [usual, `${g} (lower ${w})`, `${g} (higher ${w})`];
  }
  function armSizes(d, arms) {
    const W = P().words, total = d.unitsShared ? d.H : d.n, k = arms.length, w = d.unitsShared ? [W.holder, W.holders] : [W.subject, W.subjects];
    const sz = arms.map((x, i) => Math.floor(total / k) + (i < total % k ? 1 : 0));
    return sz.every(v => v === sz[0]) ? `You ${will('will have', 'had')} ${sz[0]} ${sz[0] === 1 ? w[0] : w[1]} in each group` : `You ${will('will have', 'had')} ${andList(sz)} ${w[1]} in the groups, in that order`;
  }
  function countsAsOne() {
    const d = design(), W = P().words, arms = armNames();
    if (arms && !d.placeLv && !d.unit) return d.unitsShared && d.Hassumed ? `Once you know how many ${W.holders} there are, Tally will say how many are in each group` : armSizes(d, arms);
    if (d.cross) return `Each ${W.subject} is set against itself: ${d.n} ${W.subjects}, each with and without ${slot('given')}`;
    if (d.placeLv) return `You ${will('will have', 'had')} ${d.placeLv[1]} ${W.places} with ${slot('given')} and ${d.placeLv[0]} without`;
    if (d.unit) return unitLine(d);
    if (d.unitsShared && d.Hassumed) return `Once you know how many ${W.holders} there are, Tally will say how many have ${slot('given')}`;
    if (d.unitsShared) return `You ${will('will have', 'had')} ${d.k} ${d.k === 1 ? W.holder : W.holders} with ${slot('given')} and ${d.k} without`;
    return `You ${will('will have', 'had')} ${d.k} ${d.k === 1 ? W.subject : W.subjects} with ${slot('given')} and ${d.k} without`;
  }

  // ---------- options ----------
  function options(q) {
    let list;
    if (Array.isArray(q.options)) list = q.options;
    else if (q.options === 'usual_for_form') {
      const f = form();
      list = (f && Array.isArray(f.usual) ? f.usual : ['The same, with nothing added', 'Nothing at all', 'Something else (type it)', "Don't know yet"]).map((l, i) => /type it/i.test(l)
        ? { id: 'u' + i, label: 'A placebo, saline, vehicle, or different dose/comparator (type it)', note: 'For example, sterile saline, vehicle control, standard food with placebo, or a lower dose.', typein: 'What do they get? (e.g. Saline, Vehicle, Placebo, Low_Dose)' }
        : { id: 'u' + i, label: l });
      if (!list.some(o => o.typein)) list.push({ id: 'u' + list.length, label: 'A placebo, saline, vehicle, or different dose/comparator (type it)', note: 'For example, sterile saline, vehicle control, standard food with placebo, or a lower dose.', typein: 'What do they get? (e.g. Saline, Vehicle, Placebo, Low_Dose)' });
      if (!list.some(o => /placebo|saline|vehicle/i.test(o.label) && !o.typein)) {
        const at = list.findIndex(o => o.typein);
        const vehOpt = { id: 'u_placebo', label: 'The same carrier with a placebo, saline, or vehicle' };
        if (at >= 0) list.splice(at, 0, vehOpt); else list.push(vehOpt);
      }
    }
    else if (q.options === 'chosen_measures') list = measures(true).map(m => ({ id: m.id, label: q.option_label ? q.option_label.replace('{m}', low(m.label)).replace('{M}', cap(m.label)).replace('{u}', m.unit || 'not named yet') : m.label }));
    else if (q.options === 'sampled_measures' || q.options === 'typed_measures') list = (q.options === 'sampled_measures' ? sampled() : measures(true).filter(m => m.typed)).map(m => ({ id: m.id, label: q.option_label ? q.option_label.replace('{m}', low(m.label)).replace('{M}', cap(m.label)).replace('{u}', m.unit || 'not named yet') : m.label }));
    else if (q.options === 'aim_options') list = aimOptions();
    else if (q.options === 'obs_groups') list = obsGroups();
    else if (q.options === 'other_lines') list = otherLines().map((x, i) => ({ id: 'c' + i, label: x }));
    else if (q.options === 'obs_pairs') list = obsPairs();
    else if (q.options === 'given_forms') list = packForms().map(o => ({ id: o.id, label: o.label }));
    else if (q.options === 'measures') list = packMeasures().map(o => ({ id: o.id, label: o.label }));
    else list = plist(q.options).map(o => ({ id: o.id, label: o.label }));
    if (q.options === 'usual_for_form' && vehicleText()) list = [{ id: 'veh', label: `The same ${vehicleText()}, without ${slot('given')}` }].concat(list);
    if (q.options === 'usual_for_form' && richGiven()) {
      const ct = (A('o_contrast') || {}).id, f = form();
      if (f && f.autoGiven) {
        const eg = f.unitEg || `e.g. standard ${f.autoGiven}`;
        const cleanEg = eg.replace(/^e\.g\.\s*/i, '');
        list = list.map(o => o.typein
          ? Object.assign({}, o, { label: `A specific baseline ${f.autoGiven} (type it)`, note: `For example: ${cleanEg}.`, typein: `Baseline ${f.autoGiven} (${eg})` })
          : o);
      } else if (ct === 'level') list = [{ id: 'u_level', label: 'A lower or baseline level of {given} (type it)', note: 'For example, low sugar vs high sugar, or a baseline dose.', typein: 'What level do the comparison {subjects} get?' }].concat(list.filter(o => !o.typein));
      else if (ct === 'remove') list = [{ id: 'u_keep', label: 'The usual complete version, with {given} included' }].concat(list);
      else if (ct === 'replace') {
        const pid = P() ? P().id : '';
        const rep = isAnimalPack(P())
          ? { label: 'Saline, vehicle, or the original ingredient (type it)', note: 'For example, saline, wheat flour, or the standard diet ingredient.' }
          : pid === 'plants'
            ? { label: 'The standard soil, nutrient, or untreated control (type it)', note: 'For example, standard potting mix or baseline nutrient solution.' }
            : pid === 'education'
              ? { label: 'The usual teaching method or standard programme (type it)', note: 'For example, standard lectures or the current curriculum.' }
              : { label: 'The standard method, compound, or baseline setting (type it)', note: 'For example, the existing protocol, solvent, or reference material.' };
        list = [{ id: 'u_rep', label: rep.label, note: rep.note, typein: 'What do the comparison {subjects} get instead?' }].concat(list.filter(o => !o.typein));
      }
    }
    if (q.options === 'holder_diff_options' && ok(scr('s_place').when)) list = list.filter(o => o.id !== 'place'); // the place is asked on s_place (job D), never twice (P16)
    if (q.id === 'q_allow' && pruneRedundant()) {
      list = list.filter(o => {
        if (o.id === 'start' && (C.repeated() || C.before_after())) return false;
        if (o.id === 'sex' && ok((scr('q_sex') || {}).when)) return false;
        return true;
      });
    }
    if (q.id === 'r_other_excl' && pruneRedundant() && P().features.endpoint && !C.has_sample()) {
      list = list.filter(o => o.id !== 'spoiled');
    }
    list = list.filter(o => !o.when || ok(o.when));
    const out = list.concat(q.extra || []).map(o => {
      let note = o.note ? fill(o.note) : undefined;
      if (pruneRedundant() && note && /Until you decide, Tally plans as if every (side|treatment group)/i.test(note)) {
        note = 'Lets you keep going for now. Tally assumes groups are balanced across this factor and flags it to confirm before sealing.';
      }
      return Object.assign({}, o, { label: fill(o.label), typein: o.typein ? fill(o.typein) : undefined, note });
    });
    /* q.unique: an option whose words repeat an earlier one's (the pack's own word is also offered) is shown once */
    return q.unique ? out.filter((o, i) => out.findIndex(x => String(x.label).toLowerCase() === String(o.label).toLowerCase()) === i) : out;
  }
  function recommendation(q) {
    if (!q.recommend) return null;
    const r = q.recommend.find(r => ok(r.when)); if (!r) return null;
    const opts = options(q); let pick = r.pick;
    if (pick === '#0') pick = opts[0] && opts[0].id;
    if (pick === '@aim_measure') { const m = aimMeasure(); pick = m && m.id; }
    if (pick === '@number_measure') { const m = numberMeasure(); pick = m && m.id; }
    const o = opts.find(o => o.id === pick); if (!o) return null;
    return { pick, label: o.label, why: fill(r.why) };
  }

  // ---------- summaries ----------
  function lbl(qid, list) { const a = A(qid); if (!a) return ''; const o = (list || []).find(o => o.id === a.id); return o ? o.label : ''; }
  function andList(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : (a[0] || ''); }
  function studyParts() {
    const W = P().words, ab = about(), d = design(), parts = [], ms = measures();
    const pt = finished();
    const lineTxt = ab.line || andList(lineNames().filter(x => !/^an? /i.test(x)));   // faults task 5: name the strain the user ticked (fault 19, Problem questions row 5)
    const what = `${d.n ? d.n + ' ' : ''}${lineTxt ? lineTxt + ' ' : ''}${W.subjects}`;
    const src = (A('o_source') || {}).id;
    const opening = (pt ? { buy: `You bought ${what} from a supplier.`, have: `You used ${what} from your own ${W.stock || 'stocks'}.`, breed: `You bred ${what}.` } : { buy: `You will buy ${what} from a supplier.`, have: `You will use ${what} from your own ${W.stock || 'stocks'}.`, breed: `You will breed ${what}.` })[src] || `The study uses ${what}.`;
    parts.push([opening, src && src !== 'nd' ? 'o_source' : 'o_about']);
    const rec = A('o_records'); if (rec && rec.ids && rec.ids.length && !rec.ids.includes('none') && !rec.ids.includes('dk')) { const L = (P().records_options || []).filter(o => rec.ids.includes(o.id)).map(o => low(o.label)); if (L.length) parts.push([`Records for each ${W.subject}: ${andList(L)}.`, 'o_records']); }
    if (d.nf || d.nm) parts.push([d.nf === d.nm ? `Half are female and half male, ${d.nf} of each.` : `Of these, ${d.nf} are female and ${d.nm} male.`, 'o_about']);
    const r = ab.related, kn = ab.related_known, O = W.origin || 'origin', Os = W.origins || 'origins';
    const known = kn === 'known' ? `, and you know which ${O} each is from` : kn === 'unknown' ? `, and which ${O} each is from is not known` : '';
    const rel = { one: `They all come from one ${O}.`, same: `They come from the same parents, over several ${Os}${known}.`, several: `They come from several ${Os}${known}.`, some: `Some are related and some are not${known}.`, none: 'They are not related.' }[r];
    if (rel) parts.push([rel, 'o_about']);
    if (num(ab.age)) { const u = ab.age_unit || ((P().age_units || []).length === 1 ? P().age_units[0] : ''); parts.push([u ? `They ${will('will be', 'were')} ${ab.age} ${u} old at the start.` : `They ${will('will be', 'were')} aged ${ab.age} at the start.`, 'o_about']); }
    // fly rows 1, 2, 3, 5 and 6 (18 November 2026): read back into the plan and the methods
    const shownId = q => (scr(q) && ok(scr(q).when) ? A(q) : null);
    const ag = shownId('o_age_set'); if (ag && ag.id && ag.id !== 'nd') { const t = ag.id === 'typed' ? clean(ag.text) : ((ov(scr('o_age_set')).options || []).find(o => o.id === ag.id) || {}).label; if (t) parts.push([`Age at the start: ${t}${ag.id === 'typed' || !P().words.age_eg ? '' : ' (' + low(P().words.age_eg) + ')'}.`, 'o_age_set']); }
    const mt = (shownId('o_mated') || {}).id; if (mt && mt !== 'nd') parts.push([(pt ? { mated: 'The females were mated.', virgin: 'The females were virgin.', some: 'Some of the females were mated and some virgin.' } : { mated: 'The females will be mated.', virgin: 'The females will be virgin.', some: 'Some of the females will be mated and some virgin.' })[mt], 'o_mated']);
    const ln = lineName(); if (ln && madeOpt()) {
      parts.push([`${ln} is the ${low(madeOpt().label).replace(/^(a|an) /, '')}.`, 'o_line_name']);
      otherLines().forEach((c, i) => { const b = shownId('o_backcross_' + (i + 1)); if (!b || !controlNames().includes(c)) return; const g = Number(String(b.text || '').trim()), other = `, so a difference could come from other genes, not ${ln}`;
        if (b.id === 'made') parts.push([`${ln} was made in ${c}.`, 'o_backcross_' + (i + 1)]);
        else if (b.id === 'n' && Number.isFinite(g)) parts.push([`${ln} was crossed into ${c} for ${g} generation${g === 1 ? '' : 's'}${g < 5 ? `, fewer than 5${other}` : ''}.`, 'o_backcross_' + (i + 1)]);
        else if (b.id === 'ns') parts.push([`How many generations ${ln} was crossed into ${c} is not known${other}.`, 'o_backcross_' + (i + 1)]); });
      const lm = shownId('o_line_more'); if (lm) { const ids = (lm.ids || []).filter(x => x !== 'none'), L = ids.map(x => ({ rescue: 'a rescue', allele: 'a second allele or RNAi line' }[x])).filter(Boolean);
        if (L.length) parts.push([`You ${will('will also use', 'also used')} ${andList(L)} of ${ln}.`, 'o_line_more']);
        else if ((lm.ids || []).includes('none')) parts.push([`There is no rescue or second allele of ${ln}, so a difference cannot be tied to ${ln} alone.`, 'o_line_more']);
        else if ((lm.ids || []).includes('nd')) parts.push([`Whether to use a rescue or a second allele of ${ln} is not decided yet.`, 'o_line_more']); }
      if (controlNames().length === 1 && otherLines().length === 1) parts.push([`${ln} is compared with ${controlNames()[0]}.`, 'o_line']);
    }
    // fly rows 12, 19, 20 and 21 (18 November 2026): the event recorded and the rules sealed before the data
    const em = eventMeasure(), ev = shownId('o_event'), one = W.subject || 'subject';
    if (em && ev) { const t = clean(ev.text); if (ev.id === 'yes') parts.push([`For ${low(em.label)}, you record when each ${one} ${em.event}.`, 'o_event']); else if (ev.id === 'other' && t) parts.push([`For ${low(em.label)}, you record: ${t}.`, 'o_event']); }
    const sr = shownId('o_sleep_rule'); if (sr) { const t = clean(sr.text); parts.push([sr.id === 'five' ? `A ${one} counts as asleep after 5 minutes without moving.` : sr.id === 'other' && t ? `A ${one} counts as asleep after ${t} without moving.` : `A ${one} counts as asleep after 5 minutes without moving, the usual rule (Shaw and others 2000).`, 'o_sleep_rule']); }
    const dr = shownId('o_dead_rule'); if (dr) { const t = clean(dr.text); parts.push([dr.id === 'h24' ? `A ${one} with no movement in the last 24 hours counts as dead, not asleep, and is left out.` : dr.id === 'other' && t ? `A ${one} counts as dead, not asleep, when: ${t}.` : `How a dead ${one} is told from one asleep is not decided yet.`, 'o_dead_rule']); }
    const mo = shownId('o_monitor'), lc = shownId('o_light');
    if (mo) parts.push([mo.id === 'one' ? 'Monitors with one beam per tube.' : mo.id === 'several' ? 'Monitors with several beams per tube.' : `Monitors: ${clean(mo.text) || 'not named'}.`, 'o_monitor']);
    if (lc) parts.push([lc.id === 'ld' ? '12 hours light, 12 dark.' : lc.id === 'dd' ? 'Constant dark.' : `Light cycle: ${clean(lc.text) || 'not named'}.`, 'o_light']);
    const le = shownId('o_length_event'), we = shownId('o_when_event');
    if (we && we.id !== 'nd') parts.push([`The ${W.holders || 'holders'} are checked ${pick({ several: 'several times a day', daily: 'once a day', days23: 'every 2 or 3 days' }, we.id)}.`, 'o_when_event']);
    if (le) parts.push([le.id === 'typed' && clean(le.text) ? `Checking stops at ${clean(le.text)}; every ${one} still alive then counts as alive at the end.` : le.id === 'all' ? `Checking goes on until every ${one} has died.` : 'When checking stops is not decided yet; no stop time is assumed.', 'o_length_event']);
    const de = shownId('s_dead_early'); if (de) { const h = Number(String(de.text || '').trim()), g = slot('given'), sub = W.subjects || 'subjects';
      if (de.id === 'yes' && Number.isFinite(h) && h > 0) parts.push([`${cap(sub)} that die within ${h} hour${h === 1 ? '' : 's'} of the injection or prick are left out, a rule set before the data; the results will say how many were left out in each group.`, 's_dead_early']);
      else if (de.id === 'no') parts.push([`Every death counts, including deaths soon after the injection or prick.`, 's_dead_early']);
      else if (de.id === 'nd') parts.push([`Whether ${sub} that die soon after the injection or prick are left out is not decided yet.`, 's_dead_early']); }
    const tg = (A('o_together') || {}).id, ph = A('o_per_holder');
    if (tg === 'together') parts.push([`They ${will('will ' + (W.live || 'live'), W.live_done || 'lived')} ${W.together || 'together'}${ph && num(ph.v) ? `, ${ph.v} to ${aan(W.holder)} ${W.holder}` : ''}.`, ph && num(ph.v) ? 'o_per_holder' : 'o_together']);
    if (tg === 'alone') parts.push([`Each ${will('will ' + (W.live || 'live'), W.live_done || 'lived')} ${W.alone || 'alone'}.`, 'o_together']);
    if (differs()) {
      const f = form(), veh = vehicleText(), arms = armNames();
      const vid = (f && f.vehicle_is) || (A('o_vehicle') || {}).id, how = veh ? ((ov(scr('o_vehicle')) === scr('o_vehicle') && { food: ', mixed into the food', water: ', in the drinking water' }[vid]) || `, in ${veh}`) : f ? ` (${low(f.label)})` : '';
      if (d.cross) parts.push([`Each ${W.subject} ${will('will have', 'had')} ${slot('given')} at one time and ${will('go', 'went')} without it at another.`, 'o_cross']);
      else if (arms) { parts.push([`The ${W.subjects} ${will('will be', 'were')} in ${arms.length} groups: ${andList(arms)}.`, ['amounts', 'others'].includes((A('o_amounts') || {}).id) ? 'o_amounts' : 'o_given']); if (veh) parts.push([`${cap(slot('given'))} ${will('will be', 'was')} given${how.replace(/^,/, '')}.`, 'o_vehicle']); }
      else if ((A('o_split') || {}).id !== 'nd') {
        const am1 = A('o_amounts'), qty = am1 && am1.id === 'one' && clean(am1.text) ? ` (${clean(am1.text)})` : '';
        parts.push([`${d.nGiven === d.n - d.nGiven ? 'Half the ' + slot('pickwhat') : d.nGiven + ' ' + W.subjects} ${will('will get', 'got')} ${slot('given')}${qty}${how}.`, 'o_split']);
      }
      const ut = usualText(); if (ut && !d.cross && !arms) parts.push([`The others ${will('will get', 'got')} ${low(ut)}.`, C.form_replaces() ? 'o_usual_replace' : 'o_usual']);
      const rc = (A('o_reach') || {}).id; if (rc === 'shared') parts.push([W.shared_say ? `${cap(W.shared_say)}.` : `The ${W.subjects} in ${aan(W.holder)} ${W.holder} share one portion.`, 'o_reach']); if (rc === 'each') parts.push([`Each ${W.subject} gets its own portion.`, 'o_reach']);
    } else if ((A('o_differs') || {}).id === 'no') parts.push([`All the ${W.subjects} are treated the same.`, 'o_differs']);
    if (ms.length) {
      const w = A('o_when'), wo = w && w.id !== 'nd' ? low(lbl('o_when', scr('o_when').options)) : '';
      const le = A('o_length'), len = le && num(le.v) && le.unit ? ` for ${le.v} ${le.unit}` : '';
      // job X (job G2's prompt fault 7): "once, at the end of 8 weeks", not "once, at the end for 8 weeks"
      const atEnd = /^once, at the end$/.test(wo) && len;
      parts.push([`You ${will('will measure', 'measured')} ${andList(ms.map(m => low(m.label)))}${atEnd ? ` once, at the end of ${le.v} ${le.unit}` : `${wo ? ' ' + wo : ''}${len}`}.`, 'o_measures']);
    }
    const who = shownA('o_who'); if (who && who.ids && who.ids.length && !who.ids.includes('nd')) { const m = { me: 'You', team: 'Others on the study', out: 'Someone outside the study' }; const list = who.ids.map(i => m[i]); parts.push([`${andList(list.map((x, i) => i ? low(x) : x))} ${will('will do', 'did')} the measuring.`, 'o_who']); }
    // job X (job G2's prompt fault 7): the answers the cautions rest on are read back too, so a checker sees them
    const runIs = (q, id) => (A(q) || {}).id === id && ok((scr(q) || {}).when);
    if (runIs('o_who', 'all')) parts.push([`Several people ${will('will measure', 'measured')} every ${W.subject}.`, 'o_who']);
    if (runIs('o_who', 'part')) parts.push([`Several people ${will('will each measure', 'each measured')} some of the ${W.subjects}.`, 'o_who']);
    if (runIs('s_mday', 'several')) parts.push([`The ${W.subjects} ${will('will be', 'were')} measured over several days.`, 's_mday']);
    if (runIs('s_mtime', 'several')) parts.push([`They ${will('will be', 'were')} measured at different times of day.`, 's_mtime']);
    if (runIs('s_mplace', 'more')) parts.push([`They ${will('will be', 'were')} measured in more than one place.`, 's_mplace']);
    if (runIs('s_morder', 'own')) parts.push([`You ${will('will set', 'set')} the order of measuring yourselves.`, 's_morder']);
    if (runIs('s_prep_who', 'both') || runIs('s_prep_who', 'turns')) parts.push([`More than one person ${will('will prepare', 'prepared')} ${slot('given')}.`, 's_prep_who']);
    if (runIs('s_lot', 'week') || runIs('s_lot', 'day')) parts.push([`${cap(slot('given'))} ${will('will be', 'was')} made in a new lot every ${A('s_lot').id}.`, 's_lot']);
    const pe = A('o_people'); if (pe && pe.names && pe.names.filter(Boolean).length) { const n = pe.names.filter(Boolean); parts.push([`${andList(n)} also ${n.length > 1 ? 'work' : 'works'} on the study.`, 'o_people']); }
    const et = (A('o_ethics') || {}).id; if (et) parts.push([{ yes: 'An ethics committee has approved the study.', wait: 'You have applied for ethics approval.', not: 'Ethics approval is still to be sought.', dk: 'Whether the study needs ethics approval is still to be checked.' }[et], 'o_ethics']);
    const nd = Q.screens.filter(q => q.topic && q.id !== 'o_reach' && ok(q.when) && A(q.id) && (A(q.id).id === 'nd' || A(q.id).nd)).map(q => fill(q.topic));
    if (nd.length) parts.push([`Not decided yet: ${andList(nd)}.`, (Q.screens.find(q => q.topic && fill(q.topic) === nd[0]) || {}).id]);
    return parts;
  }
  function questionParts() {
    const W = P().words, parts = [], ms = measures(), m = mainMeasure(), ai = aimInfo();
    const mainShown = ok(scr('q_main').when);
    if (ai.own && ai.text) parts.push([`In your words: "${ai.text}"`, 'q_aim']);
    if (differs() && m) {
      // Job M, audit 13 (two independent subagents, pipeline/tally-v1/QUESTIONS.md; Statistics policy 4.5): the
      // direction is the expectation; the test stays two-sided, and the read-back says so.
      const dir = (A('q_dir') || {}).id, one = dir === 'up' || dir === 'down';
      const dw = one ? `You expect ${dir === 'up' ? 'a rise' : 'a fall'}. The test is two-sided, so ${dir === 'up' ? 'a fall' : 'a rise'} would also be reported.` : dir === 'dk' ? 'which way is not decided yet.' : 'either way?';
      parts.push([`Does ${slot('given')} change ${low(m.label)} in ${W.subjects}${one ? '?' : ','}`, mainShown && A('q_main') ? 'q_main' : 'q_aim']);
      parts.push([dw, 'q_dir']);
    } else if (ai.text && !ai.own && !((A('o_differs') || {}).id === 'no' && obsHead())) parts.push([ai.text, 'q_aim']);
    if ((A('o_differs') || {}).id === 'no' && m) obsParts().forEach(p => parts.push(p));
    if (ms.length > 1 && (A('o_differs') || {}).id === 'no' && m) parts.push([`The main result is ${bare(m.label)}.`, ok(scr('q_main').when) ? 'q_main' : 'q_aim']); else if (ms.length > 1) { const main = A('q_main'); const go = mainShown ? 'q_main' : 'q_aim'; if (mainShown && main && main.id === 'several') parts.push([`${andList(ms.map(x => x.label))} are all main results (${(A('q_both') || {}).id === 'all' ? 'all must change' : 'one is enough'}).`, 'q_main']); else if (m) parts.push([`${m.label} comes first. Also shown: ${andList(ms.filter(x => x.id !== m.id).map(x => low(x.label)))}.`, go]); }
    // fly rows 9 and 11 (decided by agents 19 November 2026)
    // built from what choose() returns, never from the kind of measure (science review round 2, faults task 3): a yes
    // or no in shared vials is tested by two-way ANOVA on the vial shares; a count is not tested
    if (lineCase() && differs() && m) { let ch11 = null; try { ch11 = window.TrialChoice.choose(outsideFacts()); } catch (e) { ch11 = null; } const t11 = !!ch11 && ((['twoway', 'logtwoway'].includes(ch11.id) && ch11.factors === 'two') || ['coxinteraction', 'icluster'].includes(ch11.id) || ['coxinteraction', 'icluster'].includes(ch11.plannedTest)); parts.push(t11 ? [`Does ${lineName()} react differently to ${slot('given')} than ${andList(controlNames())}? This needs about four times as many ${W.subjects} as asking whether ${slot('given')} changes ${low(m.label)}, when the difference is as big as the effect itself.`, 'o_line_name'] : [`Whether ${lineName()} reacts differently to ${slot('given')} is not tested for these answers; ${slot('given')} is compared on its own.`, 'o_line_name']); }
    if (crossLine()) parts.push([`${lineName()} counts as different only if it differs from each of ${andList(controlNames())}, the same way. The session tester does not yet test each one apart; it compares them all together.`, 'o_controls']);
    const s = ok((scr('q_sex') || {}).when) ? (A('q_sex') || {}).id : undefined; if (s === 'allow') parts.push(['Sex is taken into account.', 'q_sex']); if (s === 'yes') parts.push([differs() ? `It also asks whether ${slot('given')} acts differently in females and males.` : `It also asks whether the difference between ${lineName()} and ${controlNames()[0] || 'the other line'} differs between females and males.`, 'q_sex']); if (s === 'ns') parts.push(['Whether to ask about females and males is not decided yet.', 'q_sex']);
    // job L: the read-back of the new screens (proposed words, for Daniel)
    { const W2 = P().words, L = (A('q_line') || {}).id; if (ok((scr('q_line') || {}).when) && L) parts.push([L === 'yes' ? `It also asks whether ${slot('given')} acts differently ${W2.line_each || 'in each strain'}.` : L === 'allow' ? `${cap(W2.line_all || 'the strains')} are taken into account.` : `Whether to ask about ${W2.line_all || 'the strains'} is not decided.`, 'q_line']); }
    if ((A('q_second') || {}).id === 'yes' && ok((scr('q_second_n') || {}).when)) { const n = secondLevels(), mx = (A('q_second_mix') || {}).id; parts.push([`${cap(slot('second'))} also differs on purpose${n >= 2 ? `, in ${n} versions` : ''}${mx === 'yes' ? ', in every combination with ' + slot('given') : mx === 'no' ? ', in only some combinations with ' + slot('given') : ''}.`, 'q_second_n']); }
    if (ok((scr('q_allow_age') || {}).when)) { const g = (A('q_allow_age') || {}).id; if (g === 'rec') parts.push(['Each one\'s age at the start is written down.', 'q_allow_age']); else if (g === 'same') parts.push([will('All will be the same age.', 'All were the same age.'), 'q_allow_age']); }
    if (ok((scr('q_allow_other') || {}).when)) { const g = (A('q_allow_other') || {}).id; if (g === 'num' || g === 'kinds') parts.push([`${cap(slot('allow_other'))} is recorded for each one${g === 'num' ? ' as a number' : ' as one of a few kinds'}.`, 'q_allow_other']); }
    if (ok((scr('s_amount_who') || {}).when)) { const g = (A('s_amount_who') || {}).id, M = { self: `The ${P().words.subjects || 'subjects'} take as much of ${slot('given')} as they take.`, rule: `The amount of ${slot('given')} is set by a rule, such as body weight.`, purpose: `Different amounts of ${slot('given')} are given on purpose.`, judge: `The amount of ${slot('given')} is decided for each one as the study goes.` }; if (M[g]) parts.push([M[g], 's_amount_who']); }
    const c = (A('q_course') || {}).id; if (c) parts.push([c === 'last' ? 'The last reading counts, allowing for where each started.' : c === 'speed' ? 'How fast it changes counts.' : c === 'course' ? 'The whole course counts.' : 'What counts over time is not decided yet.', 'q_course']);
    // job J: the scale, in the plan's own words (both reviewers: no extra "Right?" screen; it is changed here)
    const sc = m ? outsideScale() : undefined; if (sc === 'log') parts.push([`${m.label} is always above zero, so the change is given as a percentage (for example 10% higher).`, 'q_zero']); else if (sc === 'ns') parts.push([`Whether ${low(m.label)} can be zero is not decided yet; its values are compared as they are.`, 'q_zero']);
    const mo = A('q_more'); if (mo && (mo.id === 'yes' || mo.id === 'two') && mo.text) parts.push([`${mo.id === 'two' ? 'More questions' : 'A second question'}, tested after the main one: ${mo.text.replace(/[.\s]+$/, '')}.`, 'q_more']);
    return parts;
  }
  // Job K: what the answer means, for a study where nothing is given on purpose (P7), never claiming cause.
  // The headline of the question for a study where nothing is given on purpose: what the trialist picked, in full
  // (UI review, round 3); null to keep the aim's own words.
  function obsHead() {
    const r = obsRoute(), m = firstMeasure(); if (!m) return null;
    const W = P().words, ml = bare(m.label), pm = pairMeasure(), u = m.unit ? (m.unit === '%' ? '%' : ' ' + m.unit) : '';
    if ((A('q_aim') || {}).id === 'nd' || r.why === 'not sure') return ['', 'q_aim'];
    if (r.route === 'groups' && lineCase()) return [`Does ${lineName()} differ from ${andList(controlNames())} in ${ml}?`, 'o_line_name'];
    if (r.route === 'groups') { const o = outsideFacts().obs || {}, g = o.groups || {}, L = (g.labels || []).map(nameOf); return L.length >= 2 ? [`Do ${g.by === 'sex' ? 'females and males' : andList(L.slice(0, 3))} differ in ${ml}?`, 'n_groups'] : null; }
    if (r.route === 'relate' && pm) return [`Does ${ml} go with ${bare(pm.label)}?`, 'n_pair'];
    if (r.route === 'agree') return r.rate ? [`Do two people measuring ${ml} on the same ${W.subject} get the same reading?`, 'n_pair'] : pm ? [`Do ${ml} and ${bare(pm.label)} give the same reading?`, 'n_pair'] : null;
    if (r.route === 'fixed') { const v = window.TrialNumbers.read((A('n_fixed') || {}).text); return v.v != null && !v.bad ? [`Is the average ${ml} different from ${v.v}${u}?`, 'n_fixed'] : null; }
    if (r.route === 'share') { const f = A('n_share'), p = f && window.TrialObserved.parseShare(f.text); return p && p.ok ? [`Does ${ml} come out in the share you expect?`, 'n_share'] : null; }
    if (r.route === 'explain') return [`Can several measures together predict ${ml}?`, 'n_pair'];
    return null;
  }
  function obsParts() {
    const r = obsRoute(), W = P().words, out = [], m = firstMeasure(), pm = pairMeasure(), u = m && m.unit ? ' ' + m.unit : '';
    if (!m) return out;
    const hd = obsHead(); if (hd && hd[0]) out.push(hd);
    const ml = bare(m.label), WHY = { 'not sure': ['The question is not settled yet, so Tally describes ' + ml + '.', 'q_aim'], 'not sure value': [`Whether there is a value to hold ${ml} against is not settled yet, so Tally describes ${ml} for now.`, 'n_fixed'], 'not sure share': [`Whether a set share is expected is not settled yet, so Tally describes ${ml} for now.`, 'n_share'] };
    if (r.route === 'describe' && WHY[r.why]) out.push(WHY[r.why]);
    if (r.route === 'groups' && !lineCase()) out.push(['Nothing is given on purpose, so a difference would show that the groups differ, not what makes them differ.', 'n_groups']);
    if (r.route === 'share') { const f = A('n_share'), p = f && window.TrialObserved.parseShare(f.text); if (p && p.ok) { const nod = ok(scr('n_share_nod').when) ? (A('n_share_nod') || {}).id : null, q = nod === 'swap' ? [p.parts[1], p.parts[0]] : p.parts; out.push([`The expected share is ${q.join(' to ')}${kindOf(m) === 'yesno' && q.length === 2 ? (nod === 'ns' ? ' (which part is the yes is not settled; taken in the order typed)' : ' (yes to no)') : ''}.`, 'n_share']); } }
    if (r.route === 'relate' && pm) out.push([r.sameNs ? `Whether ${ml} and ${bare(pm.label)} measure the same thing is not settled; Tally takes them as two different things, and asks whether they rise and fall together, not which comes first.` : 'Both are measured: the question is whether they rise and fall together, not which comes first.', 'n_same']);
    if (r.route === 'agree' && !(hd && hd[0])) out.push([r.rate ? `The question is whether two people measuring the same ${W.subject} get the same reading.` : 'The question is whether the two ways give the same reading.', r.rate ? 'n_pair' : 'n_same']);
    if (r.route === 'explain') out.push([`Tally does not answer this question yet; it describes ${ml}.`, 'n_pair']);
    return out;
  }
  // Job M, audit 19: who the result applies to (scope.js; agreed by two independent subagents)
  function scopeOf() {
    const W = P().words, ab = about(), sh = q => (scr(q) && ok(scr(q).when) ? A(q) : null), d = design();
    const el = sh('o_elig'), ln = sh('o_line');
    let line = '';
    if (ln && /strain/i.test(W.line || '')) { const ids = (ln.ids || []).filter(i => i !== 'nd'); const L = (P().line_options || []).filter(o => ids.includes(o.id)); if (ids.length === 1 && L.length === 1) line = /genetically modified/i.test(L[0].label) ? 'genetically modified' : L[0].label; else if (!ids.length && ln.text) line = String(ln.text).slice(0, 40); }
    const AU = P().age_units || [], u = AU.includes(ab.age_unit) ? ab.age_unit : AU.length === 1 ? AU[0] : '';
    return window.TrialScope.appliesTo({ sex: (sh('o_sex') || {}).id, donor: (sh('o_donor_sex') || {}).id, elig: (el && el.ids) || [], ageText: (() => { const g = sh('o_age_set'); return g && g.id === 'typed' && clean(g.text) ? clean(g.text) + ' when measured' : num(ab.age) ? `${ab.age}${u ? ' ' + u : ''} at the start` : ''; })(), line, reuse: (sh('o_reuse') || {}).id, chosen: (sh('o_chosen') || {}).id, n: d.n, source: (sh('o_source') || {}).id }, W);
  }
  function measuringOf() {
    const h = q => (scr(q) && ok(scr(q).when) ? (A(q) || {}).id : null);
    return window.TrialScope.measuring({ who: h('o_who'), morder: h('s_morder'), morderDone: h('s_morder_done'), mtime: h('s_mtime'), prepWho: h('s_prep_who'), giver: h('s_giver'), lot: h('s_lot'), batch: h('s_batch'), lotDone: h('s_lot_done'), lotAll: h('s_lot_all') || h('s_lot_all_done'), shared: !!design().unitsShared, kind: outsideKind(), given: 'what is given' }, P().words); // never the typed name: cautions sit outside the fenced block of file 2
  }
  function planParts() {
    const out = studyParts().concat(questionParts()); const d = design(), W = P().words;
    if (differs()) out.push([countsAsOne() + '.', 's_picture']);
    if (differs() && d.unitsShared && (reachNotSure() || (shownA('o_reach') || {}).id === 'shared')) {
      if (reachNotSure()) out.push([`Each ${W.holder} counts as one, so n is the number of ${W.holders}; if each ${W.subject} had its own portion, change this answer for more power.`, 'o_reach']);
      const arms = armNames(), few = d.Hassumed ? null : arms ? Math.floor(d.H / arms.length) : d.k;
      if (few !== null && few < 2) out.push([`With ${few} ${few === 1 ? W.holder : W.holders} in a group, there are too few ${W.holders} to compare: each group needs at least 2.`, 'o_reach']);
    }
    const p = shownA('r_pick'), arms = armNames(); if (p && arms) out.push([p.id === 'tally' ? `Tally picks at random which ${slot('pickwhat')} go in each group.` : `You choose which ${slot('pickwhat')} go in each group.`, 'r_pick']);
    else if (p) out.push([p.id === 'tally' ? `Tally picks at random which ${slot('pickwhat')} get ${slot('given')}.` : `You choose which ${slot('pickwhat')} get ${slot('given')}.`, 'r_pick']);
    const c = shownA('r_codes'); if (c) out.push([c.id === 'codes' ? 'The person measuring sees only a code for each, until the end.' : c.id === 'partly' ? will('The person measuring will know which treatment group some of them are in.', 'The person measuring knew which treatment group some of them were in.') : c.id === 'other' ? 'Someone else codes the labels.' : c.id === 'yes' ? (differs() ? will('The person measuring will know who had what.', 'The person measuring knew who had what.') : will('The person measuring will know which treatment group each is in.', 'The person measuring knew which treatment group each was in.')) : will('Whether the person measuring will know is not decided yet.', 'Whether the person measuring knew is not known.'), 'r_codes']);
    const sc = scopeOf(); if (sc.sentence) out.push([sc.sentence, (A('o_sex') || {}).id === 'female' || (A('o_sex') || {}).id === 'male' ? 'o_sex' : A('o_chosen') ? 'o_chosen' : 'o_about']);
    const tn = tiedNames();
    // job X (job G2's prompt fault 6): say what a place is and how it goes with the side
    const plW = P().words.place || 'place', plTied = tn && new RegExp(`(^|, )the ${plW.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`).test(tn);
    if (tn && differs()) out.push([`Tally gives no test: ${tn} belongs to one side only${plTied ? ` (${slot('given')} needs ${aan(plW)} ${plW} of its own, ${aan(plW)} ${plW} being where the ${P().words.subjects || 'subjects'} take part: all on one side are at one ${plW} and all on the other side at another, though each is picked at random)` : ''}, so the readings are described for each side, not compared.`, 'r_number']);
    else if (d.n && differs() && unitsKnown(d)) { const dd = detectD(d); if (Number.isFinite(dd)) out.push([`It can show a change of about ${dd.toFixed(1)} times ${spreadIn(d)}.`, 'r_number']); }
    return out;
  }

  // ---------- the picture ----------
  function picCols(H, armCount) {
    if (H <= 4) return H;
    if (armCount >= 2 && H % armCount === 0) {
      const perArm = H / armCount;
      if (perArm >= 2 && perArm <= 6) return perArm;
      if (perArm > 6 && perArm % 4 === 0) return 4;
      if (perArm > 6 && perArm % 3 === 0) return 3;
    }
    if (H % 4 === 0 && H <= 20) return 4;
    if (H % 3 === 0 && H <= 18) return 3;
    if (H % 5 === 0 && H <= 25) return 5;
    if (H <= 12) return 4;
    return Math.min(6, Math.ceil(Math.sqrt(H)));
  }
  function picture() {
    const d = design(), W = P().words, n = Math.min(d.n || 0, 400);
    if (!n) return `<p class="soft">The picture appears once I know how many ${esc(W.subjects)} there are.</p>`;
    const apart = P().features.sexes_apart && d.nf > 0 && d.nm > 0;
    const arms = armNames();
    const armCount = arms ? arms.length : (d.sides === 2 ? 2 : 1);
    const armSide = i => (arms ? 'a' + i : (d.sides === 2 ? (i === 0 ? 'g' : 'u') : 'one'));
    let boxes = [];
    const litters = d.unit && d.unit.kind === 'parent' && !d.cross;
    if (litters) {
      // a parent treated: one box for each litter (or father), the litter being what counts as one
      const H = Math.max(1, d.unit.U), per = Math.ceil(n / H);
      for (let i = 0; i < Math.min(H, n); i++) boxes.push({ m: Math.max(0, Math.min(per, n - i * per)) });
      boxes = boxes.filter(b => b.m > 0);
    } else if (d.grouped && apart) {
      const H = Math.max(2, d.H), per = Math.ceil(n / H);
      for (const [cnt, sx] of [[d.nf, 'f'], [d.nm, 'm']]) for (let left = cnt; left > 0; left -= per) boxes.push({ m: Math.min(per, left), sex: sx });
    } else if (d.grouped) {
      const H = Math.max(1, d.H), per = Math.ceil(n / H);
      for (let i = 0; i < Math.min(H, n); i++) boxes.push({ m: Math.max(0, Math.min(per, n - i * per)) });
      boxes = boxes.filter(b => b.m > 0);
    } else boxes = Array.from({ length: n }, () => ({ m: 1, solo: true }));

    // Assign treatment arms cleanly and order grouped holders arm-by-arm so rows match treatment groups
    const byHolder = d.grouped && (d.unitsShared || litters);
    if (byHolder && armCount >= 2) {
      if (apart && !litters) {
        const fList = boxes.filter(b => b.sex === 'f'), mList = boxes.filter(b => b.sex === 'm');
        const buckets = Array.from({ length: armCount }, () => []);
        fList.forEach((b, i) => buckets[i % armCount].push(b));
        mList.forEach((b, i) => buckets[i % armCount].push(b));
        boxes = [];
        buckets.forEach((list, ai) => {
          const sd = armSide(ai);
          list.forEach(b => {
            b.side = sd;
            b.armIdx = ai;
            b.dots = Array.from({ length: b.m }, () => ({ side: sd, sex: b.sex }));
            boxes.push(b);
          });
        });
      } else {
        let fLeft = d.nf;
        boxes.forEach((b, i) => {
          const ai = Math.min(armCount - 1, Math.floor(i * armCount / Math.max(1, boxes.length)));
          b.side = armSide(ai);
          b.armIdx = ai;
          b.dots = Array.from({ length: b.m }, () => ({ side: b.side, sex: (d.nf || d.nm) ? (fLeft-- > 0 ? 'f' : 'm') : null }));
        });
      }
    } else {
      let gCount = 0, fLeft = d.nf;
      const totalDots = boxes.reduce((s, b) => s + b.m, 0);
      boxes.forEach(b => {
        b.side = armCount === 1 ? 'one' : null;
        b.dots = [];
        for (let j = 0; j < b.m; j++) {
          let side = b.side;
          if (side === null) {
            if (arms) side = 'a' + Math.min(armCount - 1, Math.floor(gCount * armCount / Math.max(1, totalDots)));
            else side = gCount < d.nGiven ? 'g' : 'u';
            gCount++;
          }
          const sex = b.sex || ((d.nf || d.nm) ? (fLeft-- > 0 ? 'f' : 'm') : null);
          b.dots.push({ side, sex });
        }
        if (b.solo && b.dots[0]) b.side = b.dots[0].side;
      });
    }

    const legend = [];
    if (arms) {
      arms.forEach((nm, i) => legend.push(`<span><i class="k a${i}"></i>${esc(nm)}</span>`));
    } else if (d.sides === 2) {
      legend.push(`<span><i class="k g"></i>${esc(slot('given'))}</span><span><i class="k u"></i>${esc(slot('other_name'))}</span>`);
    }
    if (d.nf || d.nm) legend.push(`<span><i class="k f"></i>female</span><span><i class="k m"></i>male</span>`);

    const boxClass = sd => (sd === 'g' ? 'bg' : sd === 'u' ? 'bu' : sd && sd.startsWith('a') ? 'b' + sd : '');
    const isGrid = d.grouped && boxes.length > 0;
    const cols = isGrid ? picCols(boxes.length, armCount) : 0;
    const hPref = cap((W.holder || 'C').charAt(0));
    const html = isGrid
      ? boxes.map((b, i) => `<div class="box card ${boxClass(b.side)}"><span class="box-id">${esc(hPref + (i + 1))}</span><div class="box-dots">${b.dots.map(x => `<i class="dot ${x.side} ${x.sex || ''}"></i>`).join('')}</div></div>`).join('')
      : boxes.map(b => `<div class="box solo ${boxClass(b.side)}">${b.dots.map(x => `<i class="dot ${x.side} ${x.sex || ''}"></i>`).join('')}</div>`).join('');
    const picCls = isGrid ? `pic pic-grid" style="--cols:${cols}` : 'pic pic-solo';
    let line = '';
    if (litters) line = '';
    else if (d.grouped) {
      const perBox = Math.ceil(n / Math.max(1, d.H));
      const grpNote = arms && boxes.length >= arms.length ? ` (${arms.length} groups, ${Math.floor(boxes.length / arms.length)} per group)` : '';
      line = d.Hassumed ? `Drawn with about ${perBox} ${W.subjects} in each ${W.holder}, until you know how many ${W.holders} there are.` : `${boxes.length} ${boxes.length === 1 ? W.holder : W.holders}, ${perBox} ${W.subjects} in each${grpNote}.`;
    } else if (P().features.housing === 'choice') line = `Each ${W.subject} on its own.`;
    if (d.cross) line += ` Each ${W.subject} has ${slot('given')} at one time and goes without it at another.`;
    let warn = '';
    const [u1, uN] = unitWords(d), uKnown = d.unit ? !d.unit.assumed && !d.unit.mUnknown : !d.Hassumed;
    if (d.unit) line = (line ? line + ' ' : '') + unitLine(d) + '.';
    if (differs() && !d.cross && d.unit && uKnown && d.k < 2) warn = `<div class="say">With ${d.k} ${esc(d.k === 1 ? u1 : uN)} on each side, a difference between the ${esc(uN)} and a difference from ${esc(slot('given'))} look the same. More ${esc(uN)} on each side lets the study answer the question. Tap "Change something" to try it.</div>`;
    else if (differs() && !d.cross && d.unit && uKnown && d.k < 4) warn = `<div class="say soft">Each side has ${d.k} ${esc(uN)}. More ${esc(uN)} would let the study show a smaller change, if you can use them.</div>`;
    else if (differs() && !d.cross && d.unitsShared && !d.Hassumed && d.k < 2) warn = `<div class="say">With one ${esc(W.holder)} on each side, a difference between the ${esc(W.holders)} and a difference from ${esc(slot('given'))} look the same. Spreading the ${esc(W.subjects)} over more ${esc(W.holders)}, a few in each, lets the study answer the question. Tap "Change something" to try it.</div>`;
    else if (differs() && !d.cross && d.unitsShared && !d.Hassumed && d.k < 4) warn = `<div class="say soft">Each side has ${d.k} ${esc(W.holders)}. More ${esc(W.holders)} with fewer ${esc(W.subjects)} in each would let the same ${esc(W.subjects)} show a smaller change, if you can use them.</div>`;
    const lineClean = line.replace(/\.\s*$/, '');
    const figCap = lineClean ? `${lineClean} (${n} ${n === 1 ? W.subject : W.subjects} in all).` : `${n} ${n === 1 ? W.subject : W.subjects} in all.`;
    return `<figure class="study-fig"><figcaption class="study-fig-cap"><b>Figure.</b> ${esc(figCap)}</figcaption><div class="${picCls}">${html}</div><div class="legend">${legend.join('')}</div></figure>${warn}`;
  }

  // ---------- rendering ----------
  function sectionIndex(id) { return Q.sections.findIndex(s => s.id === id); }
  function render() {
    const main = $('#main'), ae = document.activeElement, key = ae && ae !== main && main.contains(ae) ? focusKey(ae) : null;
    draw(main);
    const h = main.querySelector('h1'); if (h) { h.id = 'qh'; h.tabIndex = -1; }
    renderSide(); bind(); keyable(document.body); focusAfter(main, key);
    if (HOST && HOST.shown) HOST.shown(FLOW[st.at], st);
    { const ti = document.querySelector('[data-typein]'), row = ti && document.querySelector('[data-act=next]'); const band = document.querySelector('#band'); if (row && row.scrollIntoView && band && row.getBoundingClientRect().bottom > band.getBoundingClientRect().top) { row.style.scrollMarginBottom = ((document.querySelector('#band') || {}).offsetHeight || 0) + 16 + 'px'; row.scrollIntoView({ block: 'nearest' }); } }
  }
  function draw(main) {
    const q = FLOW[st.at];
    if (q.type !== 'start' && !st.pack) { main.innerHTML = choosePack(); return; }
    if (st.stopped) { main.innerHTML = `<div class="fade"><h1>Saved.</h1><p class="soft">You can stop here and come back. Everything you said is saved locally in Tally.</p><div class="row"><button class="btn primary" data-act="resume">Carry on</button></div></div>`; return; }
    let h = '';
    try {
      if (q.type === 'start') h = startScreen();
      else if (q.type === 'sus') h = susScreen();
      else if (q.type === 'finish') h = finishScreen();
      else if (q.type === 'numbers') h = numbersScreen();
      else if (q.type === 'open') h = opening(q);
      else if (q.type === 'dash') h = dashboard(q);
      else h = screen(q);
    } catch (e) { h = '<h1>This screen could not be shown.</h1><p class="soft">The session file may have a mistake here. Use Next anyway to move on.</p>'; }
    main.innerHTML = `<div class="fade">${h}</div>`;
  }
  function choosePack() {
    return `<div class="fade"><h1>Which study would you like to try?</h1><p class="soft">The same questions, in the words of each field.</p>${Object.values(PACKS).map(p => `<div class="ans" data-pack="${esc(p.id)}"><b>${esc(p.name)}</b><span class="soft"> · ${esc(p.field)}</span></div>`).join('')}</div>`;
  }
  function opening(q) {
    const sec = Q.sections[sectionIndex(q.section)];
    return `<h1>${esc(fill(sec.opening))}</h1>${sec.sub ? `<p class="lead late">${esc(fill(sec.sub))}</p>` : ''}<div class="row"><button class="btn primary" data-act="next">Start</button></div>`;
  }
  // The stamp in one slice per section: each finished part stamps one slice.
  function stamp(done) {
    const n = Q.sections.length;
    if (n === 1) return `<svg class="stampq" viewBox="0 0 100 100" role="img" aria-label="${done} of 1 part done"><circle cx="50" cy="50" r="44" class="${done ? 'qon' : 'qoff'}"/><circle cx="50" cy="50" r="44" class="ring"/><text x="50" y="55" text-anchor="middle">Tally</text></svg>`;
    const q = i => { const a0 = -Math.PI / 2 + i * 2 * Math.PI / n, a1 = a0 + 2 * Math.PI / n, r = 44, c = 50; const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1); return `<path d="M${c},${c} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" class="${i < done ? 'qon' : 'qoff'}"/>`; };
    return `<svg class="stampq" viewBox="0 0 100 100" role="img" aria-label="${done} of ${n} parts done">${Array.from({ length: n }, (x, i) => q(i)).join('')}<circle cx="50" cy="50" r="44" class="ring"/><text x="50" y="55" text-anchor="middle">Tally</text></svg>`;
  }
  function dashboard(q) {
    { const open = openRequired(q.section), mm = mismatches(q.section); if (open.length || mm.length) return holdScreen(q, open, mm); }
    const done = sectionIndex(q.section) + 1, sec = Q.sections[done - 1], nxt = Q.sections[done];
    const total = Q.sections.length;
    const tiles = Q.sections.map((s, i) => `<div class="tile ${i < done ? 'done' : i === done ? 'on' : ''}"><b>${i < done ? '✓ ' : ''}${esc(s.title)}</b><span class="soft">${esc(fill(s.before))}</span></div>`).join('');
    const push = total > 1 && done === total - 1 ? `<p class="push">${Math.round(100 * done / total)}% complete. One part left.</p>` : '';
    const grid = `<div class="tiles" style="--n:${Math.min(total, 4)}">${tiles}</div>`;
    if (q.last) return `<div class="dash">${stamp(total)}<div><p class="signoff">${esc(sec.done || '')}</p><h1>Your plan is complete.</h1><p class="soft">In the program you seal it here, before the study starts: the plan is fixed with its date, and the stamp shows on your dashboard. This trial seals nothing.</p></div></div>${grid}<div class="row"><button class="btn" data-act="seal">Seal the plan</button><button class="btn ghost" data-act="restart">Start again</button><span class="grow"></span><button class="btn primary" data-act="next">Go on</button></div><div id="extra"></div>`;
    const canStop = sec.stop !== false;
    return `<div class="dash">${stamp(done)}<div><p class="signoff">${esc(sec.done || '')}</p>${push}${canStop ? '<p class="soft">You can stop here and come back later.</p>' : ''}</div></div>${grid}<div class="row">${canStop ? '<button class="btn" data-act="stop">Stop here for now</button>' : ''}<span class="grow"></span>${nxt ? `<button class="btn primary" data-act="next">Go on: ${esc(nxt.title)}</button>` : '<button class="btn primary" data-act="next">Go on</button>'}</div>`;
  }
  /* the i button: one plain sentence (info), the lead and the longer note (more), shown in the right-hand space, closed until asked */
  const INFO_TYPES = ['choice', 'multi', 'text', 'number', 'form'];
  const INFO_FALLBACK = {
    g_data: 'Are you planning a new study before collecting data, or analysing data you already have? Planning ahead lets you lock in your design and seal it with a date stamp.',
    n_kind: 'Pick what you are studying so Tally speaks your field language (cages, wells, pots, or participants) and loads the right units.',
    o_live: 'Part of the 3Rs (Replacement, Reduction, Refinement): before using live {subjects}, ethics committees and funders ask whether cells, tissues, or models could answer the question instead.',
    o_sex: 'Including both females and males makes your findings apply more broadly, and lets Tally balance both sexes fairly across groups.',
    o_line: 'Different strains or lines respond differently. If you use a genetically modified line, recording both the wild-type background and the mutant name keeps your comparison fair.',
    o_source: 'Where your {subjects} come from (supplier, in-house colony, or bred for this study) can affect baseline variation and belongs in your Methods.',
    o_measures: 'Tick everything you plan to measure on each {subject}, and check or edit the unit beside each one so your Datasheet matches.',
    o_differs: 'Tell Tally whether one group gets a treatment or change while another does not, or whether you are observing existing groups or trends.',
    o_form: 'How the treatment is given decides whether {subjects} share a single portion (which changes your sample size) and what kind of control group makes a fair match.',
    o_given: 'Just type the name of the treatment, diet change, or compound itself (for example: protein, sugar, caffeine). You can enter doses on the next screen.',
    o_usual: 'What do the control {subjects} get so the only real difference between groups is {given}? Matching food texture, liquid carrier, or handling prevents false signals.',
    o_amounts: 'Testing one level compares two groups (treated vs control). Testing several levels lets Tally plan a multi-group or dose-response analysis.',
    o_elig: 'Deciding up front which {subjects} can enter the study keeps groups comparable and avoids arguments later about who was left out.',
    o_age_set: 'Starting at a consistent age keeps baseline {measure} tighter, making real effects of {given} easier to spot.',
    o_length: 'How long the study runs helps plan check-ins, repeated readings, and realistic dropout rates.',
    o_when: 'Measuring {measure} at the start as well as the end lets Tally compare each {subject} against its own starting point, which boosts statistical power.',
    q_allow: 'Any starting measurement you tick or type here becomes a baseline column in your analysis model (ANCOVA), removing background noise so the effect of {given} stands out.',
    q_second: 'If you are deliberately changing a second thing at the same time (such as temperature or genotype), Tally plans a two-factor analysis.',
    q_sex: 'Checking sex alongside the main test needs no extra {subjects}. Formally proving that females and males react differently needs about 4 times as many {subjects}.',
    q_dir: 'Writing down which way you expect {measure} to move keeps your plan honest, while Tally still checks both directions so a surprise reverse effect is never missed.',
    q_purpose: 'Most studies test whether groups differ. Equivalence and non-inferiority are specialist designs for proving two treatments are practically the same within a pre-set margin.',
    o_together: 'Knowing whether {subjects} share a {holder} is essential whenever food, water, or environment is shared, because shared {subjects} are not statistically independent.',
    o_per_holder: 'When {subjects} share a {holder} and treatment, they are not independent. The {holder} average counts as 1 experimental unit (avoiding pseudoreplication).',
    o_reach: 'If {subjects} in one {holder} share the same treated food or water, the {holder} (not the individual {subject}) is the independent unit for statistics.',
    s_groupmeas: 'If you record one combined reading for the whole {holder} (such as total food eaten per cage), the number of {holders} is your sample size.',
    s_place: 'Putting all treated {subjects} in one {place} and controls in another mixes up treatment effects with room light, noise, or temperature.',
    s_runs: 'Running the study in waves or batches works well as long as every batch includes both groups, and Tally accounts for the batch.',
    s_delivery: 'Different supplier deliveries can start at slightly different weights or stress levels, so splitting every delivery across both groups prevents bias.',
    s_start: 'Starting treated {subjects} on Monday and controls on Friday mixes day effects with {given}. Start both groups together in each wave.',
    o_who: 'If Person A measures only treated {subjects} and Person B measures only controls, differences between the two people look like a treatment effect.',
    s_interim: 'Checking the p-value repeatedly and stopping as soon as it looks significant raises false alarms sharply unless stopping rules are planned up front.',
    o_earlier: 'Earlier {measure} numbers from your lab or a published paper tell Tally how variable {subjects} naturally are, which powers the sample-size estimate.',
    s_e_mean: 'The typical average from earlier data lets Tally turn a percentage target (like 10% or 20%) into real units.',
    s_e_pm: 'Enter the ± error number reported beside the average in the paper or table. On the next step Tally checks whether it is SD or SEM.',
    s_e_n: 'A small published study (such as n = 6) gives a shaky spread estimate, so Tally automatically applies a safety margin (upper 80% CI / 1.5x paper floor) rather than trusting it blindly.',
    o_about: 'Enter how many {subjects} you plan to use in your own study so Tally can draw your layout and calculate statistical power.',
    r_smallest: 'The smallest change in {measure} that would actually matter biologically in your field. If you are unsure, ask your supervisor before locking this in.',
    s_drop: 'Expecting a few losses up front lets you plan a slight buffer so the study still has enough complete data at the end.',
    s_prep_who: 'Knowing who prepares {given} helps set up coded diets or solutions so measurers stay blinded.',
    s_lot: 'Making fresh batches for only one group introduces hidden batch differences; making shared batches or balancing them keeps groups fair.',
    s_giver: 'Knowing who feeds or doses each day clarifies whether care staff need coded labels.',
    s_mday: 'Measuring all treated {subjects} on one day and controls on another mixes day-to-day drift with {given}.',
    s_mtime: 'Many biological readings shift across the day (circadian rhythm), so measuring groups across the same time window avoids drift bias.',
    s_mplace: 'Different rooms, benches, or instruments can have slight offsets; balancing groups across places prevents hidden bias.',
    s_morder: 'Generating a random measuring order ahead of time stops morning-vs-afternoon fatigue or instrument drift from favouring one group.',
    r_pick: 'Letting Tally assign {pickwhat} at random stops unconscious picking bias (such as putting slightly heavier or calmer {subjects} into one group).',
    r_conceal: 'Hiding the upcoming group assignment until each {subject} is placed stops anyone from nudging specific {subjects} into a particular group.',
    r_codes: 'Using coded labels (like A and B) while measuring stops unconscious expectation bias when reading {measure}.',
    r_carers: 'Where practical, keeping care staff blinded prevents subtle differences in daily handling between groups.',
    r_analyst: 'Keeping groups coded in Tally until after the analysis is finished avoids bias when inspecting outliers. Tally saves a private Key file so you can unblind afterwards.',
    r_leave: 'Agreeing humane stopping rules from your licence before starting protects animal welfare and keeps your study compliant.',
    r_removed: 'Recording what happens after an early removal keeps animal welfare reporting clear and transparent.',
    r_removed_data: 'Deciding before the study how partial readings are handled avoids biased decisions after seeing the data.',
    s_checks: 'Regular welfare checks protect animal wellbeing and are reported cleanly in Methods.',
    r_other_excl: 'Writing down genuine technical or health exclusion rules ahead of time protects your results from accusations of cherry-picking.',
    r_excl_link: 'If exclusions happen more often in the {given} group than in controls, simply dropping them can hide a real treatment effect or side effect.',
  };
  function infoOf(q) {
    const out = [q.info, typeof q.more === 'string' ? q.more : ''].map(t => (t ? fill(t) : '')).filter(t => String(t).trim());
    if (!out.length && pruneRedundant()) {
      const fb = INFO_FALLBACK[q.base || q.id];
      if (fb) out.push(fill(fb));
    }
    return out;
  }
  /* Suggest as you type (L4, 10 Dec 2026). A unit box offers real units through TallySheet.unitSuggest (the Analyse my data list, with the
     pack's own units first); any other typed box offers the pack's words and the user's own earlier answers. Picking fills the box and runs its handler. */
  /* Smart unit catalog matching TallySheet headers (1-character trigger + friendly labels like "grams (g)"). */
  const UNIT_CATALOG = [
    ['g', 'grams (g)', 'gram grams weight mass'],
    ['mg', 'milligrams (mg)', 'milligram milligrams'],
    ['\u00b5g', 'micrograms (\u00b5g)', 'ug microgram micrograms'],
    ['kg', 'kilograms (kg)', 'kilogram kilograms'],
    ['mL', 'millilitres (mL)', 'ml millilitre milliliters volume'],
    ['\u00b5L', 'microlitres (\u00b5L)', 'ul microlitre microliters'],
    ['L', 'litres (L)', 'litre liters'],
    ['%', 'percent (%)', 'pct percentage per cent'],
    ['mm', 'millimetres (mm)', 'millimetre'],
    ['cm', 'centimetres (cm)', 'centimetre'],
    ['m', 'metres (m)', 'metre meter'],
    ['nm', 'nanometres (nm)', 'nanometre'],
    ['ms', 'milliseconds (ms)', 'millisecond'],
    ['s', 'seconds (s)', 'sec second'],
    ['min', 'minutes (min)', 'minute'],
    ['hours', 'hours', 'hr h hour'],
    ['days', 'days', 'd day'],
    ['weeks', 'weeks', 'wk week'],
    ['months', 'months', 'mo month'],
    ['years', 'years', 'yr year'],
    ['\u00b0C', 'degrees Celsius (\u00b0C)', 'c celsius deg temperature'],
    ['K', 'kelvin (K)', 'k kelvin temperature'],
    ['mmol/L', 'mmol/L (glucose / molarity)', 'mmoll glucose'],
    ['mM', 'millimolar (mM)', 'mm molar'],
    ['\u00b5M', 'micromolar (\u00b5M)', 'um molar'],
    ['pg/mL', 'pg/mL (picograms per mL)', 'pgml'],
    ['ng/mL', 'ng/mL (nanograms per mL)', 'ngml'],
    ['mmHg', 'mmHg (blood pressure)', 'mmhg pressure'],
    ['mmol/mol', 'mmol/mol (HbA1c)', 'mmolmol'],
    ['points', 'points (score)', 'pts score rating'],
    ['fold change', 'fold change (qPCR / expression)', 'fc qpcr'],
    ['AU', 'absorbance units (AU)', 'au absorbance'],
    ['OD', 'optical density (OD)', 'od600'],
    ['V', 'volts (V)', 'volt voltage'],
    ['mA', 'milliamps (mA)', 'ma current'],
    ['ohm', 'ohms (\u03a9)', 'resistance'],
    ['Hz', 'hertz (Hz)', 'hz frequency'],
    ['W', 'watts (W)', 'watt power'],
    ['N', 'newtons (N)', 'newton force'],
    ['kPa', 'kilopascals (kPa)', 'kpa'],
    ['MPa', 'megapascals (MPa)', 'mpa'],
    ['cells per mL', 'cells per mL', 'cells count'],
    ['CFU/mL', 'CFU/mL (colony count)', 'cfu'],
    ['USD', 'US dollars (USD)', 'dollar $'],
    ['EUR', 'euros (EUR)', 'euro \u20ac'],
    ['GBP', 'pounds (GBP)', 'pound \u00a3'],
  ];
  const UNIT_LABEL = Object.fromEntries(UNIT_CATALOG.map(([u, l]) => [u.toLowerCase(), l]));
  function packUnits() { const p = P() || {}; return [].concat((p.measures || []).map(m => m.unit), p.age_units || [], p.length_units || []).filter(u => typeof u === 'string' && u.trim()); }
  function packWords() {
    const p = P() || {}, w = new Set(), add = t => { t = typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : ''; if (t && t.length <= 60) w.add(t); };
    Object.values(p.words || {}).forEach(add); [p.measures, p.given_forms, p.line_options, p.source_options, p.holder_diff_options].forEach(l => (l || []).forEach(o => add(o && o.label)));
    Object.keys(st.answers || {}).forEach(k => { const a = st.answers[k]; if (typeof a === 'string') add(a); else if (a && typeof a === 'object' && typeof a.text === 'string' && !/[,;]/.test(a.text)) add(a.text); });
    return [...w];
  }
  function suggestions(kind, text) {
    const t = String(text || '').trim(), lo = t.toLowerCase();
    if (kind === 'unit') {
      const out = [], seen = new Set();
      const add = (val, label) => {
        if (!val) return;
        const k = val.toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        out.push({ val, label: label || UNIT_LABEL[k] || val });
      };
      if (!t) {
        packUnits().forEach(u => add(u));
        ['g', 'mg', 'mL', '%', 'days', 'weeks'].forEach(u => add(u));
        return out.slice(0, 8);
      }
      const isBiz = !!(P() && P().domain === 'business');
      const curOk = u => isBiz || !/^(USD|EUR|GBP)$/.test(u) || lo.length >= 2;
      // 1. Exact symbol match first (e.g. "g" -> "grams (g)")
      UNIT_CATALOG.filter(([u]) => u.toLowerCase() === lo).forEach(([u, l]) => add(u, l));
      // 2. Pack units starting with query
      packUnits().filter(u => u.toLowerCase().startsWith(lo)).forEach(u => add(u));
      // 3. Catalog entries whose symbol or friendly name starts with query
      UNIT_CATALOG.filter(([u, l]) => curOk(u) && (u.toLowerCase().startsWith(lo) || l.toLowerCase().startsWith(lo))).forEach(([u, l]) => add(u, l));
      // 4. Datasheet unitSuggest fallback
      const S0 = typeof window !== 'undefined' && window.TallySheet;
      if (S0 && S0.unitSuggest) S0.unitSuggest(t, 8).forEach(u => add(u));
      // 5. Catalog entries whose symbol contains query (e.g. "g" -> mg, ug, kg)
      UNIT_CATALOG.filter(([u]) => curOk(u) && u.toLowerCase().includes(lo)).forEach(([u, l]) => add(u, l));
      // 6. Substring match on friendly name or aliases (2+ chars to avoid noise like "%" matching "g" in "percentage")
      if (lo.length >= 2) UNIT_CATALOG.filter(([u, l, al]) => curOk(u) && (l + ' ' + al).toLowerCase().includes(lo)).forEach(([u, l]) => add(u, l));
      return out.slice(0, 8);
    }
    if (t.length < 2) return [];
    return packWords().filter(x => { const l = x.toLowerCase(); return l !== lo && l.split(/\s+/).some(wd => wd.startsWith(lo)); }).slice(0, 6).map(x => ({ val: x, label: x }));
  }
  function attachSuggest(input, kind) {
    if (!input || input.dataset.sug) return; input.dataset.sug = '1';
    const list = document.createElement('ul'); list.className = 'lsug'; list.setAttribute('role', 'listbox'); list.hidden = true; list.setAttribute('aria-label', fill('Suggestions'));
    input.parentNode.classList.add('sugpar'); input.after(list); input.setAttribute('autocomplete', 'off'); input.setAttribute('aria-autocomplete', 'list');
    let at = -1; const items = () => [...list.querySelectorAll('li')];
    const mark = () => items().forEach((n, i) => { n.classList.toggle('on', i === at); n.setAttribute('aria-selected', String(i === at)); });
    const close = () => { list.hidden = true; at = -1; };
    const pickIt = v => { input.value = v; close(); input.dispatchEvent(new Event('input', { bubbles: true })); };
    const show = () => {
      const sug = suggestions(kind, input.value); at = -1;
      list.replaceChildren(...sug.map(item => {
        const val = typeof item === 'string' ? item : item.val, label = typeof item === 'string' ? item : item.label;
        const li = document.createElement('li'); li.setAttribute('role', 'option'); li.dataset.u = val; li.textContent = label;
        li.addEventListener('pointerdown', e => { e.preventDefault(); pickIt(val); });
        return li;
      }));
      list.hidden = !sug.length;
    };
    input.addEventListener('input', show);
    if (kind === 'unit') input.addEventListener('focus', show);
    input.addEventListener('blur', () => setTimeout(close, 0));
    input.addEventListener('keydown', e => {
      if (list.hidden) return; const n = items().length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at += e.key === 'ArrowDown' ? 1 : -1; if (at >= n) at = -1; if (at < -1) at = n - 1; mark(); }
      else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); e.stopPropagation(); pickIt(items()[at].dataset.u); }
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    }, true);
  }
  function wireSuggest(q) {
    const unitScreen = /^o_unit/.test(q.base || q.id);
    attachSuggest(document.getElementById('u-in'), 'unit');
    document.querySelectorAll('[data-typein]').forEach(e => {
      if (unitScreen || /unit/i.test(e.getAttribute('placeholder') || '')) attachSuggest(e, 'unit');
    });
    document.querySelectorAll('[data-munit-i]').forEach(e => attachSuggest(e, 'unit'));
  }
  function typedMeasUnitsHtml() {
    if (!inlineUnits()) return '';
    const ms = measures();
    const rows = ms.map((m, i) => {
      if (!m.typed) return '';
      return `<label class="mu-row"><span class="mu-name">${esc(m.label)}</span><span class="mu-box"><input class="in unit mu-in" data-munit-i="${i}" aria-label="${esc('Unit for ' + m.label)}" placeholder="unit (e.g. g, %, days)" value="${esc(m.unit || '')}"></span></label>`;
    }).filter(Boolean);
    if (!rows.length) return '';
    return `<div class="mu-wrap"><span class="mu-head">Units for custom measures</span><div class="mu-list">${rows.join('')}</div><div class="mu-tip-row"><span class="mu-tip">Want these measures ready for future studies?</span><button type="button" class="mu-save-btn" data-act="buildpatch">+ Save as Field Patch</button></div></div>`;
  }
  function contrastHtml(givenRaw) {
    if (!richGiven()) return '';
    const g = clean(givenRaw);
    if (!g) return '';
    const f = form(), fid = f ? f.id : '', ct = (A('o_contrast') || {}).id || '';
    const isFood = !!(f && (f.food || ['food', 'mixed', 'diet', 'feed', 'leaf'].includes(fid)));
    const isWater = fid === 'add_water' || !!(f && f.vehicle_is === 'water');
    const isInj = fid === 'inj';
    const isCond = ['gas', 'env', 'proc', 'process', 'field', 'setting', 'media_env', 'solvent', 'method', 'recipe', 'teach', 'class', 'cond', 'prog', 'exercise', 'kit'].includes(fid);
    const curCt = ct || (isCond ? 'level' : 'add');
    let heading = `How will ${g} change across groups?`;
    let ctOpts = [
      ['add', `Add or include ${g} (none in control)`],
      ['level', `Compare higher vs lower ${g}`],
      ['remove', `Remove or exclude ${g}`],
      ['replace', `Replace ${g} with something else`],
      ['nd', 'Not sure yet'],
    ];
    if (isCond) {
      heading = `How will ${g} differ across groups?`;
      ctOpts = [
        ['level', `Compare ${g} against the usual baseline condition`],
        ['replace', `Replace the usual condition with ${g}`],
        ['add', `Apply ${g} to one group only`],
        ['nd', 'Not sure yet'],
      ];
    } else if (isFood) {
      heading = `How will ${g} differ across groups?`;
      ctOpts = [
        ['add', 'Added vs not added'],
        ['level', 'Different amounts (e.g. low vs high)'],
        ['remove', 'Removed from one diet'],
        ['replace', 'Replaced with something else'],
        ['nd', 'Not sure yet'],
      ];
    } else if (isWater) {
      heading = `How will ${g} in the water change across groups?`;
      ctOpts = [
        ['add', `Add ${g} to the water (plain water in control)`],
        ['level', `Compare higher vs lower ${g} concentration`],
        ['remove', `Remove ${g} from the water`],
        ['replace', `Replace ${g} with another solute or vehicle`],
        ['nd', 'Not sure yet'],
      ];
    } else if (isInj) {
      heading = `How will ${g} injections differ across groups?`;
      ctOpts = [
        ['add', `Inject ${g} vs vehicle or saline control`],
        ['level', `Compare higher vs lower dose of ${g}`],
        ['replace', `Compare ${g} with another compound`],
        ['nd', 'Not sure yet'],
      ];
    }
    return `<label class="contrast-row"><span class="fl">${esc(heading)}</span><select class="in contrast-sel" data-contrast-sel="1" aria-label="${esc(heading)}">${ctOpts.map(([cid, lab]) => `<option value="${esc(cid)}"${curCt === cid ? ' selected' : ''}>${esc(lab)}</option>`).join('')}</select></label>`;
  }
  function bindContrast(root) {
    if (!root) return;
    root.querySelectorAll('[data-contrast-sel]').forEach(sel => sel.onchange = () => {
      setA('o_contrast', { id: sel.value });
    });
    root.querySelectorAll('[data-contrast]').forEach(e => e.onclick = () => {
      const prev = (A('o_contrast') || {}).id, id = e.dataset.contrast;
      if (prev === id) { delete st.answers.o_contrast; save(); }
      else setA('o_contrast', { id });
      render();
    });
  }
  function bindMeasUnits(main) {
    if (!main || !inlineUnits()) return;
    main.querySelectorAll('.mu-inline').forEach(box => {
      ['click', 'mousedown'].forEach(ev => box.addEventListener(ev, e => e.stopPropagation()));
    });
    main.querySelectorAll('[data-mqual-id]').forEach(inp => {
      inp.oninput = () => {
        const mid = inp.dataset.mqualId;
        const a = Object.assign({}, A('o_measures') || { ids: [] });
        a.quals = Object.assign({}, a.quals || {});
        if (clean(inp.value)) a.quals[mid] = inp.value;
        else delete a.quals[mid];
        setA('o_measures', a);
      };
    });
    main.querySelectorAll('[data-munit-i]').forEach(inp => {
      attachSuggest(inp, 'unit');
      inp.oninput = () => {
        const i = Number(inp.dataset.munitI), m = measures(true)[i];
        if (!m) return;
        const val = clean(inp.value);
        if (m.packUnit) {
          setA('o_unit_' + i, val && val !== m.packUnit ? { id: 'other', text: val } : { id: 'ok' });
        } else {
          setA('o_unitask_' + i, val ? { id: 'unit', text: val } : { id: 'none' });
        }
      };
    });
  }
  /* Collect every open, unsure, or "need to check" question on the current path so a student can save and take a clear document to their advisor */
  const CHECK_IDS = new Set(['nd', 'ns', 'dk', 'unsure', 'dontknow', 'check', 'nohave']);
  function pendingQuestions(opts) {
    const o = opts || {};
    if (!P()) return [];
    const seen = new Set(), out = [];
    const reqIds = new Set(openRequired(null, false).map(s => s.id));
    const pushQ = (q, status, required, extraNote) => {
      if (!q || seen.has(q.id)) return;
      seen.add(q.id);
      const qEff = ov(q);
      const sIdx = sectionIndex(q.section), sTitle = (secOf(q.section) || {}).title || '';
      const secLabel = sIdx >= 0 ? `Part ${sIdx + 1} of ${Q.sections.length}: ${sTitle}` : sTitle;
      const optList = (qEff.type === 'choice' || qEff.type === 'multi')
        ? options(qEff).filter(x => !isUnsureOpt(x) && !CHECK_IDS.has(x.id)).map(x => x.label).slice(0, 5)
        : [];
      const infoList = infoOf(qEff);
      const why = infoList[0] || (qEff.why ? fill(qEff.why) : '');
      out.push({
        id: q.id,
        section: secLabel,
        topic: SUBTOPIC[q.id] || sTitle || 'Study design',
        question: fill(qEff.text),
        status: extraNote ? `${status} (${extraNote})` : status,
        why,
        required: !!required,
        optionsHint: optList,
      });
    };

    const far = Math.max(st.at, ...(st.history || []));
    FLOW.forEach((q, idx) => {
      if (!q || NOTQ.includes(q.type) || q.type === 'stamp' || q.type === 'summary' || q.type === 'picture' || q.type === 'nod' || q.type === 'number_can_do') return;
      if (HOST && typeof HOST.skip === 'function' && HOST.skip(q.base || q.id)) return;
      if (!ok(q.when)) return;
      const a = A(q.id), qEff = ov(q), isReq = reqIds.has(q.id);
      if (isReq && idx <= far) {
        let stLbl = 'Not decided yet';
        if (a && a.id && (qEff.type === 'choice' || qEff.type === 'multi')) {
          const hit = options(qEff).find(x => x.id === a.id);
          if (hit) stLbl = hit.label;
        } else if (a === undefined) stLbl = 'Not answered yet';
        pushQ(q, stLbl, true);
        return;
      }
      if (a === undefined || a === null) return;
      if (qEff.type === 'choice') {
        if (CHECK_IDS.has(a.id)) {
          const hit = options(qEff).find(x => x.id === a.id);
          pushQ(q, hit ? hit.label : 'Not sure', isReq);
        }
      } else if (qEff.type === 'multi') {
        const ids = Array.isArray(a.ids) ? a.ids : (a.id ? [a.id] : []);
        const flagged = ids.find(id => CHECK_IDS.has(id));
        if (flagged) {
          const hit = options(qEff).find(x => x.id === flagged);
          const extra = q.id === 'r_leave' && a.text ? `also noted: ${a.text}` : '';
          pushQ(q, hit ? hit.label : 'Need to check', isReq, extra);
        }
      } else if (qEff.type === 'number') {
        if (a.nd && q.id !== 's_e_pm') pushQ(q, qEff.nd || 'Not sure', isReq);
      } else if (qEff.type === 'text') {
        if (qEff.nd_text && a === qEff.nd_text) pushQ(q, fill(qEff.nd || 'Not sure'), isReq);
      } else if (qEff.type === 'form') {
        if (q.id === 'o_about') {
          const hasCount = num(a.n) > 0 || num(a.nf) > 0 || num(a.nm) > 0;
          if (a.nd || !hasCount) pushQ(q, 'Not sure how many', false);
          else if (a.related === 'dk') pushQ(q, `Which ${P().words.origins || 'origins'} they come from: Don't know`, false);
        } else if (a.nd) {
          pushQ(q, qEff.nd || 'Not sure', isReq);
        }
      } else if (qEff.type === 'names' && a.later) {
        pushQ(q, qEff.later || 'To add later', false);
      }
    });

    if (o.includeCurrent) {
      const cq = FLOW[st.at];
      if (cq && !NOTQ.includes(cq.type) && !['stamp', 'summary', 'picture', 'nod', 'number_can_do'].includes(cq.type) && ok(cq.when)) {
        const ca = A(cq.id);
        const empty = ca === undefined || (cq.id === 'o_about' && !num(ca.n) && !num(ca.nf) && !num(ca.nm));
        if (empty) pushQ(cq, 'Paused here (not answered yet)', !!cq.required);
      }
    }
    return out;
  }

  function actions(q, canNext) {
    const rec = recommendation(q);
    const pend = pruneRedundant() ? pendingQuestions().length : 0;
    const advBtn = pruneRedundant() && !['nod', 'picture', 'summary'].includes(q.type)
      ? `<button class="btn ghost adv-btn" data-act="advisor">${pend ? `Ask advisor (${pend})` : 'Save & ask advisor'}</button>`
      : '';
    const showLegacyMore = !pruneRedundant() && q.more && !(INFO_TYPES.includes(q.type) && typeof q.more === 'string') && String(q.more === true ? 'x' : fill(q.more)).trim();
    const showLegacyWhy = !pruneRedundant() && q.why;
    return `<div class="row">
      <button class="btn ghost" data-act="back"${canBack() ? '' : ' disabled'}>Back</button>
      ${['nod', 'picture', 'summary'].includes(q.type) ? '' : '<button class="btn ghost" data-act="change">Change something</button>'}
      ${advBtn}
      ${showLegacyMore ? '<button class="btn ghost" data-act="more">More details</button>' : ''}
      ${showLegacyWhy ? '<button class="btn ghost" data-act="why">Why?</button>' : ''}
      ${q.skip ? '<button class="btn ghost" data-act="skip">Skip</button>' : ''}
      ${rec ? '<button class="btn rec" data-act="rec">Recommend</button>' : ''}
      <span class="grow"></span>
      ${st.returnTo != null && st.returnTo !== st.at ? '<button class="btn" data-act="return">Back to where I was</button>' : ''}
      ${canNext === null ? '' : `<button class="btn primary" data-act="next" ${canNext ? '' : 'disabled'}>Next</button>`}
    </div>
    <div id="extra">${st.rec[q.id] && rec ? recBox(rec) : ''}${st.advice === q.id && q.advice ? `<div class="say soft advice">${esc(fill(q.advice))}</div>` : ''}</div>`;
  }
  const recBox = r => `<div class="say rec"><b>Tally recommends: ${esc(r.label)}.</b> ${esc(r.why)} <span class="soft">You choose.</span></div>`;
  // Past forms (job past-forms, 25 Nov 2026; Daniel: "yes, put the wording into the question engine"): a screen may carry
  // its finished-study wording beside the planned one: text_done, nd_done, why_done, typein_done, and per option
  // label_done and typein_done. When the study already has results (g_data collected or seen) they are shown; the
  // screen id and the answer ids stored are the same in both tenses, so every reader of an answer still finds it.
  const DONE = ['text', 'nd', 'why', 'typein'], optDone = o => o.label_done !== undefined || o.typein_done !== undefined;
  function tense(q) {
    const opts = Array.isArray(q.options) && q.options.some(optDone);
    if (!finished() || !(opts || DONE.some(k => q[k + '_done'] !== undefined))) return q;
    const r = Object.assign({}, q); DONE.forEach(k => { if (q[k + '_done'] !== undefined) r[k] = q[k + '_done']; });
    if (opts) r.options = q.options.map(o => optDone(o) ? Object.assign({}, o, o.label_done !== undefined ? { label: o.label_done } : {}, o.typein_done !== undefined ? { typein: o.typein_done } : {}) : o);
    return r;
  }
  // A pack may reword one screen for its field: overrides[screenId] = { text, options: { optionId: label } }, and for a
  // finished study text_done and options_done (past forms); a pack text with no text_done is shown in both tenses.
  function ov(q) {
    q = tense(q);
    if (!P()) return q;
    if (q.if_none && !differs()) { const n = q.if_none, tl = n.text_lines && obsRoute().aim === 'lines'; q = Object.assign({}, q, tl ? { text: n.text_lines } : n.text ? { text: n.text } : {}); if (Array.isArray(q.options)) q.options = q.options.map(x => Object.assign({}, x, (n.options || {})[x.id] ? { label: n.options[x.id] } : {}, (n.notes || {})[x.id] ? { note: n.notes[x.id] } : {}));
      if (q.id === 'q_course' && !natureGroups() && Array.isArray(q.options)) q.options = q.options.map(x => x.id === 'speed' || x.id === 'course' ? Object.assign({}, x, { note: undefined }) : x); }
    if (richGiven() && q.id === 'o_given') {
      const f = form(), fid = f ? f.id : '', past = finished();
      const basePatch = { lead: '' };
      if (P().id === 'plants' && fid === 'feed') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which fertiliser or nutrient did you test?' : 'Which fertiliser or nutrient are you testing?',
          placeholder: 'e.g. nitrogen fertiliser, compost, NPK 10-10-10',
        });
      } else if (f && (f.food || (P().id !== 'plants' && ['food', 'mixed', 'diet', 'feed', 'leaf'].includes(fid)))) {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'What did you feed or change in the diet?' : 'What are you feeding or changing in the diet?',
          placeholder: 'e.g. protein, sugar, high-fat diet, vitamin D',
        });
      } else if (fid === 'add_water' || (f && f.vehicle_is === 'water')) {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'What did you add or change in the water?' : 'What are you adding or changing in the water?',
          placeholder: 'e.g. sucrose, drug X, saline',
        });
      } else if (fid === 'inj') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'What did you inject?' : 'What are you injecting?',
          placeholder: 'e.g. drug A, peptide X, vaccine',
        });
      } else if (['pill', 'drug', 'supp', 'dose'].includes(fid)) {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which drug, compound, or supplement did they get?' : 'Which drug, compound, or supplement are you testing?',
          placeholder: 'e.g. doxorubicin, caffeine, compound X',
        });
      } else if (fid === 'knock') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which gene was knocked down or switched off?' : 'Which gene are you knocking down or switching off?',
          placeholder: 'e.g. TP53, BRCA1, siRNA target',
        });
      } else if (fid === 'live') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which cells, bacteria, or yeast did they get?' : 'Which cells, bacteria, or yeast are you giving?',
          placeholder: 'e.g. L. rhamnosus, strain K12',
        });
      } else if (fid === 'reagent') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which catalyst or reagent did you test?' : 'Which catalyst or reagent are you testing?',
          placeholder: 'e.g. Pd/C catalyst, NaOH, reagent X',
        });
      } else if (fid === 'solvent') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which solvent did you test?' : 'Which solvent are you testing?',
          placeholder: 'e.g. ethanol, DMSO, methanol, water',
        });
      } else if (fid === 'method' || fid === 'proc' || fid === 'process') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which method or procedure did you test?' : 'Which method or procedure are you testing?',
          placeholder: 'e.g. heat shock, sonication, reflux, microwave synthesis',
        });
      } else if (fid === 'gas' || fid === 'env' || fid === 'media_env') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which growing or environmental condition did you change?' : 'Which growing or environmental condition are you changing?',
          placeholder: 'e.g. hypoxia (1% O2), photoperiod, media pH, serum starvation',
        });
      } else if (fid === 'field' || fid === 'setting') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which electrical, field, or apparatus setting did you vary?' : 'Which electrical, field, or apparatus setting are you varying?',
          placeholder: 'e.g. voltage, magnetic field, laser power',
        });
      } else if (fid === 'recipe') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'Which formulation or concentration did you vary?' : 'Which formulation or concentration are you varying?',
          placeholder: 'e.g. silk fibroin %, crosslinker ratio',
        });
      } else if (fid === 'teach' || fid === 'class') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'What teaching approach or class change did you test?' : 'What teaching approach or class change are you testing?',
          placeholder: 'e.g. spaced practice, peer tutoring, smaller groups',
        });
      } else if (fid === 'prog' || fid === 'exercise') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'What training or exercise programme did you test?' : 'What training or exercise programme are you testing?',
          placeholder: 'e.g. interval training, resistance programme',
        });
      } else if (fid === 'cond') {
        q = Object.assign({}, q, basePatch, {
          text: past ? 'What task or experimental condition did you test?' : 'What task or experimental condition are you testing?',
          placeholder: 'e.g. sleep deprivation, cognitive load, priming',
        });
      } else {
        q = Object.assign({}, q, basePatch);
      }
    }
    if (richGiven() && q.id === 'o_usual') {
      const ct = (A('o_contrast') || {}).id, f = form(), past = finished();
      if (f && f.autoGiven) {
        q = Object.assign({}, q, {
          text: past ? `What baseline or control ${f.autoGiven} did you compare against?` : `What baseline or control ${f.autoGiven} will you compare against?`,
          lead: '',
        });
      } else if (ct === 'level') {
        q = Object.assign({}, q, {
          text: past ? 'What level of {given} did the comparison {subjects} get?' : 'What level of {given} do the comparison {subjects} get?',
          lead: '',
        });
      } else if (ct === 'remove') {
        q = Object.assign({}, q, {
          text: past ? 'What did the comparison {subjects} keep?' : 'What do the comparison {subjects} keep?',
          lead: '',
        });
      } else if (ct === 'replace') {
        q = Object.assign({}, q, {
          text: past ? 'What did {given} replace in the comparison {subjects}?' : 'What does {given} replace in the comparison {subjects}?',
          lead: '',
        });
      } else {
        q = Object.assign({}, q, {
          text: past ? 'What did the comparison {subjects} get?' : 'What do the comparison {subjects} get?',
          lead: '',
        });
      }
    }
    if (richGiven() && q.id === 'o_amounts' && Array.isArray(q.options)) {
      const aw = slot('amount_word'), qtyWord = aw === 'amount' ? 'quantity' : aw, f = form();
      if (f && f.autoGiven) {
        const eg = f.unitEg || `e.g. test ${f.autoGiven}`;
        q = Object.assign({}, q, {
          text: finished() ? `How many ${f.autoGiven} levels did you compare?` : `How many ${f.autoGiven} levels will you compare?`,
          options: q.options.map(o => o.id === 'one'
            ? Object.assign({}, o, { label: `Two ${f.autoGiven} levels (baseline vs one test level)`, typein: `What test ${f.autoGiven}? (optional, ${eg})`, optional_typein: true })
            : o.id === 'amounts'
              ? Object.assign({}, o, { label: `Three or more ${f.autoGiven} levels` })
              : o),
        });
      } else {
        q = Object.assign({}, q, {
          text: finished() ? `Did you test more than one ${qtyWord} of {given}?` : `Will you test more than one ${qtyWord} of {given}?`,
          options: q.options.map(o => o.id === 'one'
            ? Object.assign({}, o, { label: `One ${qtyWord} of {given}`, typein: `What ${qtyWord} and unit? (optional, e.g. 5% w/w, 10 mg/kg)`, optional_typein: true })
            : o.id === 'amounts'
              ? Object.assign({}, o, { label: `More than one ${qtyWord} of {given}` })
              : o),
        });
      }
    }
    if (pruneRedundant()) {
      const past = finished(), fromPaper = (A('o_earlier') || {}).id === 'paper';
      const fCur = form(), ag = fCur && fCur.autoGiven ? fCur.autoGiven : '';
      const mClean = slot('measure').replace(/^an?\s+/i, '');
      const samePersonAll = (A('s_prep_who') || {}).id === 'me' && (A('s_giver') || {}).id === 'me' && (A('o_who') || {}).id === 'me';
      if (q.id === 'o_line') {
        const rawQ = fill(q.text || '');
        if (rawQ && !/\b(use|work|study|test|have|include|did|will|are)\b/i.test(rawQ)) {
          q = Object.assign({}, q, { text: rawQ.replace(/\?\s*$/, '') + (past ? ' did you use?' : ' will you use?') });
        }
      } else if (q.id === 'o_cross' && ag) {
        q = Object.assign({}, q, {
          text: past
            ? `Did you test the same {subject} at more than one ${ag} (e.g. both baseline and test level)?`
            : `Will you test the same {subject} at more than one ${ag} (e.g. both baseline and test level)?`,
        });
      } else if (q.id === 'n_groups' && !differs()) {
        q = Object.assign({}, q, { text: past ? 'Which groups did you compare?' : 'Which groups do you want to compare?' });
      } else if (q.id === 's_interim' && ag) {
        q = Object.assign({}, q, {
          text: past
            ? `Did you compare the ${ag} groups before the end of the study?`
            : `Will you compare the ${ag} groups before the end of the study?`,
        });
      } else if (q.id === 's_giver' && ag) {
        q = Object.assign({}, q, {
          text: past ? `Who set or controlled the ${ag}?` : `Who will set or control the ${ag}?`,
        });
      } else if (q.id === 's_giver' && (A('o_who') || {}).id === 'self_online') {
        q = Object.assign({}, q, {
          text: past ? 'Who or what delivered {given}?' : 'Who or what will deliver {given} (e.g. researcher or online software)?',
        });
      } else if ((q.id === 's_place' || q.id === 's_start') && P().id === 'chemistry' && (A('o_together') || {}).id === 'alone') {
        q = Object.assign({}, q, { text: String(q.text || '').replace(/\bbatches\b/gi, 'samples') });
      } else if (q.id === 'r3_replace') {
        q = Object.assign({}, q, {
          text: String(q.text || '').replace(/\s*\(?1 of 3\)?:?\s*/gi, ' ').trim(),
          lead: q.lead ? String(q.lead).replace(/\s*\(?1 of 3\)?:?\s*/gi, ' ').trim() : q.lead,
        });
      } else if (q.id === 'r_smallest' && mainMeasure() && mainMeasure().unit === '%') {
        q = Object.assign({}, q, {
          lead: 'Since {measure} is already in %, note whether your target is percentage points (e.g. 60% to 75% is +15 percentage points) or a relative % change.',
        });
      } else if (q.id === 'q_allow') {
        const hasBase = C.repeated() || C.before_after();
        const opts = (Array.isArray(q.options) ? q.options : []).map(o => {
          if (o.id === 'start') return Object.assign({}, o, { label: `Starting ${mClean} (before the study)` });
          return o;
        }).filter(o => !(hasBase && o.id === 'start'));
        q = Object.assign({}, q, {
          text: hasBase
            ? `Starting ${mClean} is already included. Should the analysis also adjust for anything else measured at the start?`
            : `Should the analysis adjust for anything measured at the start (such as starting ${mClean})?`,
          options: opts,
          recommend: hasBase
            ? [{ pick: 'none', why: `Starting ${mClean} is already included. Leave everything else unticked unless another baseline measurement strongly affects ${mClean} and you will record it for every {subject}.` }]
            : null,
        });
      } else if (q.id === 'q_purpose' && Array.isArray(q.options)) {
        q = Object.assign({}, q, {
          options: q.options.map(o => ({
            difference: Object.assign({}, o, { label: 'Whether the groups differ' }),
            equivalence: Object.assign({}, o, { label: 'That the groups are effectively the same (within a margin I set now)' }),
            noninferiority: Object.assign({}, o, { label: 'That {given} is at least as good as the comparison (no worse by more than a margin I set now)' }),
            variance: Object.assign({}, o, { label: 'Whether the spread (variability) differs between groups' }),
          }[o.id] || o)),
        });
      } else if (q.id === 'o_together' && Array.isArray(q.options) && P().id !== 'plants') {
        q = Object.assign({}, q, {
          text: past ? 'Did some {subjects} live together, or were all {subjects} housed alone?' : 'Will some {subjects} live together, or will all {subjects} be housed alone?',
          options: q.options.map(o => ({
            together: Object.assign({}, o, { label: past ? 'Some lived together' : 'Some will live together' }),
            alone: Object.assign({}, o, { label: past ? 'All were housed alone' : 'All will be housed alone' }),
          }[o.id] || o)),
        });
      } else if (q.id === 'o_reach' && Array.isArray(q.options)) {
        const rc = reachCopy();
        q = Object.assign({}, q, {
          text: rc.text,
          options: q.options.map(o => ({
            shared: Object.assign({}, o, { label: rc.shared }),
            each: Object.assign({}, o, { label: rc.each }),
          }[o.id] || o)),
        });
      } else if (q.id === 'q_sex' && Array.isArray(q.options)) {
        q = Object.assign({}, q, {
          text: 'With both females and males, do you want to formally test whether {given} works differently by sex?',
          options: q.options.map(o => o.id === 'allow'
            ? Object.assign({}, o, { label: 'Account for sex alongside the main test', note: 'No extra {subjects} needed. Sex is accounted for and female and male results are reported separately.' })
            : o.id === 'yes'
              ? Object.assign({}, o, { label: 'Formally test whether the effect differs by sex', note: 'Testing an interaction needs a much larger study (often roughly four times as many {subjects}).' })
              : o),
        });
      } else if (q.id === 'o_earlier' && Array.isArray(q.options)) {
        q = Object.assign({}, q, {
          text: `Do you have earlier ${mClean} numbers for {subjects} like these (from your lab or a published paper)?`,
          options: q.options.map(o => ({
            have: Object.assign({}, o, { label: 'Yes, from our own lab (I have the numbers)' }),
            nohave: Object.assign({}, o, { label: 'Yes, from our own lab (I need to look them up)' }),
            paper: Object.assign({}, o, { label: 'Yes, from a published paper' }),
            no: Object.assign({}, o, { label: 'No earlier numbers' }),
            dk: Object.assign({}, o, { label: 'Not sure' }),
          }[o.id] || o)),
        });
      } else if (q.id === 's_e_mean' && fromPaper) {
        q = Object.assign({}, q, { text: `In that published paper, what was the average ${mClean}?` });
      } else if (q.id === 's_e_pm') {
        q = Object.assign({}, q, { text: fromPaper ? 'In that published paper, what was the reported error (\u00b1 value)?' : 'In your earlier numbers, what was the reported error (\u00b1 value)?' });
      } else if (q.id === 's_e_n') {
        q = Object.assign({}, q, { text: fromPaper ? 'In that published paper, how many {subjects} were in that group (for that average)?' : 'In your earlier numbers, how many {subjects} were in that group (for that average)?' });
      } else if (q.id === 'o_about') {
        q = Object.assign({}, q, { text: past ? 'Now for your study: how many {subjects} were included?' : 'Now for your planned study: how many {subjects} will you use?' });
      } else if (q.id === 's_morder' && Array.isArray(q.options)) {
        q = Object.assign({}, q, {
          text: 'Before you start measuring {measure}, would you like a random measuring order generated for you?',
          options: q.options.map(o => ({
            tally: Object.assign({}, o, { label: 'Yes, generate a random order' }),
            own: Object.assign({}, o, { label: 'No, we will set the order ourselves' }),
            nd: Object.assign({}, o, { label: 'Not decided yet' }),
          }[o.id] || o)),
        });
      } else if (q.id === 'r_pick' && Array.isArray(q.options)) {
        q = Object.assign({}, q, {
          text: ag
            ? `Would you like {pickwhat} randomly assigned to each ${ag} level?`
            : 'Would you like {pickwhat} randomly assigned to receive {given}?',
          options: q.options.map(o => ({
            tally: Object.assign({}, o, { label: 'Yes, assign them at random' }),
            me: Object.assign({}, o, { label: 'No, we will assign them ourselves' }),
          }[o.id] || o)),
        });
      } else if (q.id === 'r_conceal' && Array.isArray(q.options)) {
        q = Object.assign({}, q, {
          text: ag
            ? `When setting up the {subjects}, will the person assigning them know in advance which {pickwhat} get each ${ag} level?`
            : 'When setting up the {subjects}, will the person assigning them know in advance which {pickwhat} get {given}?',
          options: q.options.map(o => ({
            no: Object.assign({}, o, { label: 'No, they will be blinded until each assignment is made' }),
            yes: Object.assign({}, o, { label: 'Yes, they will see the full list in advance' }),
            ns: Object.assign({}, o, { label: 'Not sure' }),
          }[o.id] || o)),
        });
      } else if (q.id === 'r_codes' && Array.isArray(q.options)) {
        const map = {
          codes: { id: 'codes', label: 'No, they will be blinded (codes only)' },
          partly: { id: 'partly', label: 'Partly, some groups can be told apart' },
          yes: { id: 'yes', label: 'Yes, they will know' },
          ns: { id: 'ns', label: 'Not sure' },
        };
        const ordered = ['codes', 'partly', 'yes', 'ns'].filter(id => q.options.some(x => x.id === id)).map(id => Object.assign({}, q.options.find(x => x.id === id), map[id]));
        q = Object.assign({}, q, {
          text: differs()
            ? (ag ? `When measuring ${mClean}, will the people taking measurements know which ${ag} level each {subject} got?` : `When measuring ${mClean}, will the people taking measurements know which {subjects} received {given}?`)
            : q.text,
          lead: samePersonAll && differs() ? 'Note: you answered that you will prepare, give, and measure yourself. True blinding requires a colleague to code or relabel the {pickwhat} before you measure.' : q.lead,
          options: ordered,
        });
      } else if (q.id === 'r_carers' && Array.isArray(q.options)) {
        const map = {
          codes: { id: 'codes', label: 'No, they will be blinded (codes only)' },
          no: { id: 'no', label: 'No, they will not know' },
          yes: { id: 'yes', label: 'Yes, they will know' },
          ns: { id: 'ns', label: 'Not sure' },
        };
        const ordered = ['codes', 'no', 'yes', 'ns'].filter(id => q.options.some(x => x.id === id)).map(id => Object.assign({}, q.options.find(x => x.id === id), map[id]));
        q = Object.assign({}, q, {
          text: differs()
            ? (ag ? `Will the people caring for the {subjects} know which ${ag} level each {subject} got?` : 'Will the people caring for the {subjects} know which ones received {given}?')
            : q.text,
          lead: samePersonAll && differs() ? 'Note: if the same person prepares, gives, and cares for the {subjects}, someone else must code the groups first for true blinding.' : q.lead,
          options: ordered,
        });
      } else if (q.id === 'r_analyst' && Array.isArray(q.options)) {
        const map = {
          codes: { id: 'codes', label: 'Yes, keep groups coded through the whole experiment and analysis' },
          yes: { id: 'yes', label: 'No, show the real group names during analysis' },
          ns: { id: 'ns', label: 'Not sure' },
        };
        const ordered = ['codes', 'yes', 'ns'].filter(id => q.options.some(x => x.id === id)).map(id => Object.assign({}, q.options.find(x => x.id === id), map[id]));
        q = Object.assign({}, q, {
          text: past
            ? 'Did group names stay coded (e.g. Group A and Group B) for the whole experiment, including during data analysis?'
            : 'Will group names stay coded (e.g. Group A and Group B) for the whole experiment, including during data analysis in Tally?',
          options: ordered,
        });
      } else if (q.id === 'r_leave') {
        q = Object.assign({}, q, { type: 'multi' });
      } else if (q.id === 'r_other_excl') {
        q = Object.assign({}, q, {
          text: P().features.endpoint
            ? 'Besides humane endpoints, which pre-planned reasons could cause a {subject} or reading to be excluded?'
            : 'Which pre-planned reasons could cause a {subject} or reading to be excluded?',
          recommend: null,
        });
      } else if (q.id === 'r_excl_link') {
        q = Object.assign({}, q, {
          text: differs() ? 'Could {excl_picked} happen more often with {given} than without it?' : q.text,
        });
      }
    }
    const o = (P().overrides || {})[q.id];
    if (!o && q.id === 'o_age_set' && Array.isArray(P().age_units) && P().age_units.includes('weeks') && P().id !== 'flies' && Array.isArray(q.options)) {
      const wk = { a13: '4 to 6 weeks', a35: '6 to 8 weeks', a57: '8 to 12 weeks' };
      return Object.assign({}, q, { options: q.options.map(x => wk[x.id] ? Object.assign({}, x, { label: wk[x.id] }) : x) });
    }
    if (!o && q.id === 'o_age_set' && ((Array.isArray(P().age_units) && P().age_units.includes('years')) || (P().features && P().features.consent)) && Array.isArray(q.options)) {
      const yr = P().id === 'education' ? { a13: '5 to 11 years', a35: '11 to 16 years', a57: '16 to 18 years' } : { a13: '18 to 40 years', a35: '40 to 65 years', a57: '65 or over' };
      return Object.assign({}, q, { options: q.options.map(x => yr[x.id] ? Object.assign({}, x, { label: yr[x.id] }) : x) });
    }
    if (!o) return q;
    const past = finished(), r = Object.assign({}, q); if (o.text) r.text = (past && o.text_done) || o.text;
    if (pruneRedundant() && (q.id === 's_place' || q.id === 's_start') && P().id === 'chemistry' && (A('o_together') || {}).id === 'alone' && r.text) {
      r.text = String(r.text).replace(/\bbatches\b/gi, 'samples').replace(/\{holders\}/g, '{subjects}');
    }
    const lab = id => past && o.options_done && hasKey(o.options_done, id) ? o.options_done[id] : o.options && hasKey(o.options, id) ? o.options[id] : null;
    if ((o.options || (past && o.options_done)) && Array.isArray(q.options)) r.options = q.options.map(x => lab(x.id) !== null ? Object.assign({}, x, { label: lab(x.id) }) : x);
    return r;
  }
  const SUBTOPIC = {
    s_e_mean: 'Earlier data', s_e_pm: 'Earlier data', s_e_pmkind: 'Earlier data', s_e_n: 'Earlier data', s_e_dead: 'Earlier data',
    o_about: 'Your study size', r_smallest: 'Target effect', s_drop: 'Dropouts & losses', s_picture: 'Layout & power',
    s_prep_who: 'Preparation', s_lot: 'Preparation', s_giver: 'Dosing & feeding',
    s_mday: 'Measuring', s_mtime: 'Measuring', s_mplace: 'Measuring', s_morder: 'Measuring',
    r_pick: 'Randomisation', r_conceal: 'Blinding', r_codes: 'Blinding', r_carers: 'Blinding', r_analyst: 'Blinding',
    r_leave: 'Welfare & endpoints', r_removed: 'Welfare & endpoints', r_removed_data: 'Welfare & endpoints', s_checks: 'Welfare & endpoints',
    r_other_excl: 'Exclusions', r_excl_link: 'Exclusions',
  };
  function screen(q) {
    q = ov(q);
    const sIdx = sectionIndex(q.section), sTitle = (secOf(q.section) || {}).title || '';
    const sub = pruneRedundant() ? SUBTOPIC[q.id] : '';
    const where = `<div class="where-bar"><span class="where">${sIdx >= 0 ? `Part ${sIdx + 1} of ${Q.sections.length} \u00b7 ` : ''}${esc(sTitle)}</span>${sub ? `<span class="where-sub">${esc(sub)}</span>` : ''}</div>`;
    let ctxBadge = '';
    if (pruneRedundant()) {
      const ear = (A('o_earlier') || {}).id;
      if (['s_e_mean', 's_e_pm', 's_e_pmkind', 's_e_n', 's_e_dead'].includes(q.id)) {
        ctxBadge = ear === 'paper'
          ? '<span class="ctx-badge ctx-paper">From earlier published paper</span>'
          : '<span class="ctx-badge ctx-lab">From your earlier lab data</span>';
      } else if (q.id === 'o_about') {
        ctxBadge = `<span class="ctx-badge ctx-yours">${finished() ? 'Now for your study' : 'Now for your planned study'}</span>`;
      }
    }
    const notes = INFO_TYPES.includes(q.type) ? infoOf(q) : [];
    const title = notes.length ? `<div class="qhead"><h1>${esc(fill(q.text))}</h1><button type="button" class="ibtn" data-act="info" aria-expanded="false" aria-controls="ibox" aria-label="${esc(fill('About this question'))}" title="${esc(fill('Show guide on the right'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button></div><div class="ibox" id="ibox" role="note" hidden>${notes.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : `<h1>${esc(fill(q.text))}</h1>`;
    const wrap = (body, actHtml) => `<div class="qbody">${body}</div><div class="qfoot">${actHtml}</div>`;
    const a = A(q.id); const rec = st.rec[q.id] ? recommendation(q) : null;
    if (q.type === 'choice' || q.type === 'multi') {
      const multi = q.type === 'multi', opts = options(q), sel = multi ? ((a && a.ids) || (a && a.id ? [a.id] : [])) : (a ? [a.id] : []);
      const dispOpts = unsureFirst()
        ? opts.filter(isUnsureOpt).concat(opts.filter(o => !isUnsureOpt(o)))
        : opts.filter(o => !isUnsureOpt(o)).concat(opts.filter(isUnsureOpt));
      const isMeas = q.id === 'o_measures' && inlineUnits();
      const rawMs = isMeas ? measures() : [];
      const pills = dispOpts.map(o => {
        let unitInline = '';
        if (isMeas && sel.includes(o.id)) {
          const mIdx = rawMs.findIndex(m => !m.typed && m.id === o.id);
          const mObj = mIdx >= 0 ? rawMs[mIdx] : null;
          const qSpec = mObj ? measureQualSpec(P() ? P().id : '', mObj) : null;
          const qualPart = qSpec
            ? `<span class="mu-lbl">${esc(qSpec[0])}</span><input class="in mu-qual" data-mqual-id="${esc(mObj.id)}" aria-label="${esc(o.label + ': ' + qSpec[0])}" placeholder="${esc(qSpec[1])}" value="${esc(mObj.qual || '')}">`
            : '';
          const unitPart = mObj && (mObj.packUnit || ['number', 'ask'].includes(mObj.kind)) && !(P() && P().id === 'chemistry' && mObj.id === 'ph')
            ? `<span class="mu-lbl">Unit</span><span class="mu-box"><input class="in unit mu-in" data-munit-i="${mIdx}" aria-label="${esc('Unit for ' + o.label)}" placeholder="unit" value="${esc(mObj.unit || '')}"></span>`
            : '';
          if (qualPart || unitPart) {
            unitInline = `<span class="mu-inline">${qualPart}${unitPart}</span>`;
          }
        }
        let typeinHtml = '';
        if (q.id === 'o_line' && pruneRedundant() && isGmOpt(o) && sel.includes(o.id)) {
          const wtVal = (a && a.wt) || '';
          const mutVal = (a && a.mutant) || '';
          typeinHtml = `<div class="gm-fields"><label class="gm-f"><span class="gm-lbl">Wild-type (background) strain or line</span><input class="in gm-in" data-gm="wt" placeholder="e.g. C57BL/6J or CD-1" value="${esc(wtVal)}"></label><label class="gm-f"><span class="gm-lbl">Genetically modified / mutant line name</span><input class="in gm-in" data-gm="mutant" placeholder="e.g. Apoe-/-, Tg2576, knock-in name" value="${esc(mutVal)}"></label></div>`;
        } else if (o.typein && sel.includes(o.id)) {
          if (q.id === 'r_leave' && o.id === 'weight' && pruneRedundant()) {
            const wVal = (a && a.texts && a.texts.weight != null) ? a.texts.weight : String((a && a.text) || '').replace(/\s*(%|g)\s*$/i, '');
            const wUnit = (a && a.weightUnit) || (/\bg\b/i.test(String((a && a.text) || '')) ? 'g' : '%');
            typeinHtml = `<div class="leave-row"><input class="in num" data-typein="weight" inputmode="decimal" placeholder="e.g. 20" value="${esc(wVal)}"><span class="pills" role="radiogroup" aria-label="Weight loss unit">${['%', 'g'].map(u => `<span class="pill ${wUnit === u ? 'on' : ''}" data-leave-unit="${esc(u)}">${esc(u)}</span>`).join('')}</span></div>`;
          } else if ((q.id === 'o_usual' || q.id === 'o_amounts') && pruneRedundant() && form() && Array.isArray(form().units) && form().units.length) {
            const fCond = form(), cUnits = fCond.units, defU = fCond.defUnit || cUnits[0];
            const cUnit = (a && a.condUnit) || cUnits.find(u => String((a && a.text) || '').includes(u)) || defU;
            const rawVal = (a && a.rawVal != null) ? a.rawVal : String((a && a.text) || '').replace(new RegExp('\\s*(?:' + cUnits.map(u => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\s*$', 'i'), '').trim();
            const ph = fCond.autoGiven === 'temperature' ? 'e.g. 37' : fCond.autoGiven === 'oxygen level' ? 'e.g. 21' : 'e.g. 12';
            typeinHtml = `<div class="leave-row"><input class="in num" data-typein="${esc(o.id)}" data-cond-in="1" inputmode="decimal" placeholder="${esc(ph)}" value="${esc(rawVal)}"><span class="pills" role="radiogroup" aria-label="${esc(cap(fCond.autoGiven) + ' unit')}">${cUnits.map(u => `<span class="pill ${cUnit === u ? 'on' : ''}" data-cond-unit="${esc(u)}">${esc(u)}</span>`).join('')}</span></div>`;
          } else {
            const tv = multi && a && a.texts && a.texts[o.id] != null ? a.texts[o.id] : ((a && a.text) || '');
            typeinHtml = `<input class="in typein" data-typein="${esc(o.id)}" placeholder="${esc(o.typein)}" value="${esc(tv)}">${o.check ? `<p class="soft small" id="ti-msg" aria-live="polite">${esc(typeinProblem(q, a))}</p>` : ''}`;
          }
        }
        const optNote = o.note && !(pruneRedundant() && isUnsureOpt(o)) ? `<span class="onote">${esc(o.note)}</span>` : '';
        return `<div class="ans ${unitInline ? 'has-inline-unit ' : ''}${isUnsureOpt(o) ? 'ans-unsure ' : ''}${sel.includes(o.id) ? 'on' : ''} ${rec && rec.pick === o.id ? 'recd' : ''}" data-opt="${esc(o.id)}"><span class="ans-main">${esc(o.label)}${rec && rec.pick === o.id ? '<span class="tag">Recommended</span>' : ''}${optNote}</span>${unitInline}</div>${typeinHtml}`;
      }).join('');
      const inlineReach = q.id === 'o_together' && pruneRedundant() && sel.includes('together') && C.reach_asked();
      let inlineReachHtml = '';
      if (inlineReach) {
        const rc = reachCopy(), rAns = (A('o_reach') || {}).id || '';
        const rOpts = [
          { id: 'shared', label: fill(rc.shared), badge: rc.likelyShared ? 'Typical' : '' },
          { id: 'each', label: fill(rc.each), badge: '' },
          { id: 'nd', label: fill('Not sure: count each {holder} as one'), badge: '', unsure: true },
        ];
        inlineReachHtml = `<div class="inline-sub" id="inline-reach"><div class="inline-sub-q">${esc(fill(rc.text))}</div><div class="answers" role="radiogroup" aria-label="${esc(fill(rc.text))}">${rOpts.map(o => `<div class="ans ${o.unsure ? 'ans-unsure ' : ''}${rAns === o.id ? 'on' : ''}" data-inline-reach="${esc(o.id)}"><span class="ans-main">${esc(o.label)}${o.badge ? `<span class="tag">${esc(o.badge)}</span>` : ''}</span></div>`).join('')}</div></div>`;
      }
      const typed = multi && q.typein ? `<input class="in typein" data-typed="1" placeholder="${esc(fill(q.typein))}" value="${esc((a && a.text) || '')}">` : '';
      const prob = multi ? '' : typeinProblem(q, a);
      const can = multi ? (sel.length > 0 || !!(a && a.text)) : sel.length > 0 && !prob && (!inlineReach || !!(A('o_reach') || {}).id);
      const selOpt = !multi && sel.length ? opts.find(o => o.id === sel[0]) : null;
      const canBtn = !multi && autoAdv() && !sel.length && !(selOpt && selOpt.typein) && !inlineReach ? null : can;
      const lead = q.lead ? fill(q.lead) : '';
      const typedUnits = isMeas ? `<div id="o-typed-units">${typedMeasUnitsHtml()}</div>` : '';
      const multiHint = q.id === 'o_measures' && pruneRedundant()
        ? (isAnimalPack(P())
          ? `<p class="soft small">Tap every measurement or sample you plan to log from each ${esc(P().words.subject || 'subject')} (including any organs or tissues dissected at the end).</p>`
          : `<p class="soft small">Tap every measurement you plan to log from each ${esc(P().words.subject || 'subject')}.</p>`)
        : (multi ? '<p class="soft small">Tap all that apply.</p>' : '');
      return wrap(where + ctxBadge + title + (lead ? `<p class="soft qlead">${esc(lead)}</p>` : '') + multiHint + `<div class="answers${isMeas ? ' meas-wide' : ''}" role="${multi ? 'group' : 'radiogroup'}" aria-labelledby="qh">${pills}${typed}</div>${inlineReachHtml}${typedUnits}`, actions(q, canBtn));
    }
    if (q.type === 'text') {
      const lead = q.lead ? fill(q.lead) : '';
      const ndBox = q.nd && q.nd_text ? `<div class="answers${unsureFirst() ? ' nd-first' : ''}"><div class="ans ans-unsure ${a === q.nd_text ? 'on' : ''}" data-nd="1">${esc(fill(q.nd))}</div></div>` : '';
      const ctInner = q.id === 'o_given' && richGiven() ? contrastHtml(a) : '';
      const ctBlock = q.id === 'o_given' && richGiven() ? `<div class="contrast-wrap" id="o-contrast-wrap"${ctInner ? '' : ' hidden'}>${ctInner}</div>` : '';
      return wrap(where + ctxBadge + title + (lead ? `<p class="soft qlead">${esc(lead)}</p>` : '') + (unsureFirst() ? ndBox : '') + `<input type="text" class="in big" id="t-in" aria-labelledby="qh" maxlength="${Math.min(1000, Math.max(1, Math.floor(Number(q.max)) || 120))}" placeholder="${esc(fill(q.placeholder || ''))}" value="${esc(a || '')}">${ctBlock}${unsureFirst() ? '' : ndBox}`, actions(q, !!a));
    }
    if (q.type === 'number') {
      const allU = st.moreUnits && q.units_more ? q.units_more : null;
      const units = allU || (Array.isArray(q.units) && q.units.length ? q.units : null) || (q.units && plist(q.units).length ? plist(q.units) : null) || (q.unit_from === 'measure' && mainMeasure() && mainMeasure().unit ? [mainMeasure().unit] : null)
        || (q.unit_from === 'measure_pct' && mainMeasure() && mainMeasure().unit ? (mainMeasure().unit !== '%' ? [mainMeasure().unit, '%'] : ['%']) : null); // fix 14: the measure's unit or per cent; with no unit, the unit box (nothing chosen in advance, P5)
      const v = a || {};
      if (units && units.length === 1 && !v.unit) v.unit = units[0];
      const canN = !!((v.v && (!units || v.unit)) || v.nd);
      const ndHtml = q.nd ? `<div class="answers${unsureFirst() ? ' nd-first' : ''}"><div class="ans ans-unsure ${v.nd ? 'on' : ''}" data-nd="1">${esc(q.nd)}</div></div>` : '';
      return wrap(where + ctxBadge + title + (unsureFirst() ? ndHtml : '') + `<div class="numrow"><input class="in num" id="n-in" aria-labelledby="qh" inputmode="decimal" value="${esc(v.v || '')}">${units ? `<span class="pills" role="radiogroup" aria-label="Unit">${units.map(u => `<span class="pill ${v.unit === u ? 'on' : ''}" data-unit="${esc(u)}">${esc(u)}</span>`).join('')}</span>` : (q.unit_from ? `<input class="in unit" id="u-in" aria-label="Unit" placeholder="unit" value="${esc(v.unit || '')}">` : '')}${q.units_more && !st.moreUnits ? '<span class="pill" data-act="moreunits">Other units</span>' : ''}</div>${units && units.length > 1 ? '<p class="soft small">Tap the unit too.</p>' : ''}${unsureFirst() ? '' : ndHtml}${q.nd && v.nd && q.nd_show ? `<div class="say soft">${esc(fill(q.nd_show))}</div>` : ''}`, actions(q, canN));
    }
    if (q.type === 'form') {
      const v = a || {};
      if (q.id === 'o_about' && compactAbout()) {
        const active = q.fields.filter(x => ok(x.when) && x.id !== 'related_known');
        const hasBoth = active.some(x => x.id === 'nf') && active.some(x => x.id === 'nm');
        const nfF = active.find(x => x.id === 'nf'), nmF = active.find(x => x.id === 'nm'), nF = active.find(x => x.id === 'n');
        const rest = active.filter(x => !['n', 'nf', 'nm'].includes(x.id));
        const ndPill = q.nd ? `<span class="pill ${v.nd ? 'on' : ''}" data-nd="1">Not sure how many</span>` : '';
        const orderPills = arr => (unsureFirst() ? arr.filter(isUnsureOpt).concat(arr.filter(o => !isUnsureOpt(o))) : arr.filter(o => !isUnsureOpt(o)).concat(arr.filter(isUnsureOpt)));
        let countsHtml = '';
        if (hasBoth) {
          const sumN = num(v.nf) + num(v.nm);
          countsHtml = `${unsureFirst() && ndPill ? `<div class="about-nd-row">${ndPill}</div>` : ''}<div class="numpair"><label class="field"><span class="fl">${esc(fill(nfF.label))}</span><input class="in num" data-f="nf" inputmode="numeric" value="${esc(v.nf || '')}"></label><label class="field"><span class="fl">${esc(fill(nmF.label))}</span><input class="in num" data-f="nm" inputmode="numeric" value="${esc(v.nm || '')}"></label><div class="numpair-side">${sumN > 0 ? `<span class="soft small" id="about-sum">${sumN} in all</span>` : '<span class="soft small" id="about-sum"></span>'}${unsureFirst() ? '' : ndPill}</div></div>`;
        } else if (nF) {
          countsHtml = `<div class="field"><span class="fl">${esc(fill(nF.label))}</span><div class="numrow">${unsureFirst() ? ndPill : ''}<input class="in num" data-f="n" inputmode="numeric" value="${esc(v.n || '')}">${unsureFirst() ? '' : ndPill}</div></div>`;
        }
        const restHtml = rest.map(x => {
          const lab = `<span class="fl">${esc(fill(x.label))}</span>`;
          if (x.kind === 'pills') return `<div class="field">${lab}<div class="pills" role="radiogroup" aria-label="${esc(fill(x.label))}">${orderPills(plist(x.options)).map(o => `<span class="pill ${v[x.id] === o.id ? 'on' : ''}" data-fpill="${esc(x.id)}" data-v="${esc(o.id)}">${esc(o.label)}</span>`).join('')}</div></div>`;
          if (x.kind === 'number') return `<label class="field">${lab}<span class="numrow"><input class="in num" data-f="${esc(x.id)}" inputmode="numeric" value="${esc(v[x.id] || '')}"></span></label>`;
          return `<label class="field">${lab}<input class="in" data-f="${esc(x.id)}" value="${esc(v[x.id] || '')}"></label>`;
        }).join('');
        const nVal = num(v.n), limId = (A('o_limit') || {}).id || '';
        const limOpts = orderPills([{ id: 'more', label: 'Yes, I could get more' }, { id: 'all', label: 'No, this is the most available' }, { id: 'ns', label: 'Not sure' }]);
        const limHtml = !finished() ? `<div class="field" id="about-limit"${nVal > 0 ? '' : ' hidden'}><span class="fl">Could you include more ${esc(P().words.subjects)} if needed?</span><div class="pills" role="radiogroup" aria-label="Availability">${limOpts.map(o => `<span class="pill ${limId === o.id ? 'on' : ''}" data-about-limit="${esc(o.id)}">${esc(o.label)}</span>`).join('')}</div></div>` : '';
        let note = '';
        if (v.related === 'one' && P().max_one_origin && nVal > P().max_one_origin) note += `<div class="say">That is a lot of ${esc(P().words.subjects)} for one ${esc(P().words.origin)}. Do you mean the same parents, over several ${esc(P().words.origins)}? If so, tap that answer instead.</div>`;
        const canAbout = !!(v.nd || (hasBoth ? (num(v.nf) > 0 && num(v.nm) > 0) : nVal > 0));
        return wrap(where + ctxBadge + title + `<div class="form compact-about">${countsHtml}${restHtml}${limHtml}</div>${note}`, actions(q, canAbout));
      }
      const f = q.fields.filter(x => ok(x.when)).map(x => {
        const lab = `<span class="fl">${esc(fill(x.label))}</span>`;
        if (x.kind === 'text') return `<label class="field">${lab}<input class="in" data-f="${esc(x.id)}" placeholder="${esc(fill(x.placeholder || ''))}" value="${esc(v[x.id] || '')}"></label>`;
        if (x.kind === 'number') return `<label class="field">${lab}<span class="numrow"><input class="in num" data-f="${esc(x.id)}" inputmode="numeric" value="${esc(v[x.id] || '')}">${x.units ? `<span class="pills" role="radiogroup" aria-label="${esc(fill(x.label))}: unit">${plist(x.units).map(u => `<span class="pill ${v[x.id + '_unit'] === u ? 'on' : ''}" data-funit="${esc(x.id)}" data-u="${esc(u)}">${esc(u)}</span>`).join('')}</span>` : ''}</span></label>`;
        if (x.kind === 'pills') return `<div class="field">${lab}<div class="pills" role="radiogroup" aria-label="${esc(fill(x.label))}">${plist(x.options).map(o => `<span class="pill ${v[x.id] === o.id ? 'on' : ''}" data-fpill="${esc(x.id)}" data-v="${esc(o.id)}">${esc(o.label)}</span>`).join('')}</div></div>`;
        return '';
      }).join('');
      const ab = v, n = num(ab.n), sum = num(ab.nf) + num(ab.nm);
      let note = P().features.sexes && n && sum && sum !== n ? `<p class="soft small">${sum} female and male together, ${n} in all.</p>` : '';
      // P7: the consequence of the place counts, in the user's own facts (job D, 12 November 2026)
      if (!q.whole && q.nd) note += `<div class="answers"><div class="ans ${v.nd ? 'on' : ''}" data-nd="1">${esc(fill(q.nd))}</div></div>`;
      if (q.whole) note += `${q.nd ? `<div class="answers"><div class="ans ${v.nd ? 'on' : ''}" data-nd="1">${esc(q.nd)}</div></div>` : ''}<div id="place-say">${placeSay(q)}</div>`;
      if (ab.related === 'one' && P().max_one_origin && n > P().max_one_origin) note += `<div class="say">That is a lot of ${esc(P().words.subjects)} for one ${esc(P().words.origin)}. Do you mean the same parents, over several ${esc(P().words.origins)}? If so, tap that answer instead.</div>`;
      return wrap(where + title + `<div class="form">${f}</div>${note}<div class="mini">${n && n <= 60 ? picture() : ''}</div>`, actions(q, q.whole ? ['ok', 'nd'].includes(placeState(q)) : true));
    }
    if (q.type === 'names') {
      const v = a || { names: [] }; const names = v.names.length ? v.names : [''];
      return wrap(where + title + `<div class="names">${names.map((nm, i) => `<input class="in" data-name="${i}" aria-label="Name ${i + 1}" placeholder="Name" value="${esc(nm)}">`).join('')}<span class="pill" data-act="addname">+ another</span></div><div class="answers"><div class="ans ${v.none ? 'on' : ''}" data-flag="none">${esc(q.none)}</div><div class="ans ${v.later ? 'on' : ''}" data-flag="later">${esc(q.later)}</div></div>`, actions(q, !!(v.names.some(Boolean) || v.none || v.later)));
    }
    if (q.type === 'nod') {
      return wrap(where + title + `<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Correct</div><div class="ans" data-act="nodchange">Change something</div></div>`, actions(q, autoAdv() ? null : !!a));
    }
    if (q.type === 'summary') {
      const parts = q.build === 'study' ? studyParts() : q.build === 'question' ? questionParts() : planParts();
      const body = q.build === 'plan' ? `<ul class="planlist">${parts.map(p => `<li><span class="part" data-goto="${esc(p[1])}" title="Tap to change">${esc(p[0])}</span></li>`).join('')}</ul>` : `<div class="summary">${parts.map(p => `<span class="part" data-goto="${esc(p[1])}" title="Tap to change">${esc(p[0])}</span>`).join(' ')}</div>`;
      return wrap(where + title + body + `${q.build === 'question' ? '' : '<p class="soft small">Tap any sentence to change it.</p>'}<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Correct</div></div>`, actions(q, autoAdv() ? null : !!a));
    }
    if (q.type === 'picture') {
      const showPow = q.id === 's_picture' && foldPower() && C.given_or_groups();
      const powBlock = showPow ? `<div class="pic-power"><h2 class="pic-power-h">What your study can show</h2>${canDo()}</div>` : '';
      const qAct = showPow ? Object.assign({}, q, { more: true }) : q;
      return wrap(where + title + picture() + powBlock + `<div class="answers pic-acts"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">${showPow ? 'Continue' : 'Correct'}</div><div class="ans" data-act="change">Change something</div></div>`, actions(qAct, autoAdv() ? null : !!a));
    }
    if (q.type === 'number_can_do') return wrap(where + title + canDo() + `<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Go on</div></div>`, actions(Object.assign({}, q, { more: true }), autoAdv() ? null : !!a));
    if (q.type === 'stamp') return wrap(where + `<div class="stamp"><div class="seal">Tally<br><small>${esc(new Date().toISOString().slice(0, 10))}</small></div><div><h1>${esc(q.text)}</h1><p class="soft">In the program, the plan is sealed here with its date and fingerprint, before any data, and the stamp shows on your dashboard. In this trial nothing is sealed.</p></div></div>`, actions(q, true));
    return wrap(where + title, actions(q, true));
  }
  // Tied to one side (12 November 2026): what belongs to one side only and cannot be split, as choice.js reads it.
  function tiedNames() { try { const ch = window.TrialChoice.choose(outsideFacts()); return ch.describe ? ch.tied.map(t => t.label).join(', ') : ''; } catch (e) { return ''; } }
  const sizeWord = dd => dd >= 2 ? 'a very large difference clearly; smaller ones could be missed' : dd >= 1.2 ? 'a large difference clearly; smaller ones could be missed' : dd >= 0.8 ? 'a medium to large difference clearly' : 'a medium difference clearly';
  function canDoTied(tn, d, W, more) {
    W = Object.assign({ place: 'place', places: 'places' }, W);
    const ch = window.TrialChoice.choose(outsideFacts()), kept = ch.tied.some(t => t.kept), g = esc(slot('given')), units = unitWords(d)[1];
    const dd = d.cross ? detectable(d.k, true, 0.05) : detectableDS(2 * d.k - 3, Math.sqrt(d.k / 2), 0.05);
    // Only what can be done in practice, in Daniel's order (11 November 2026): several places a side by lot; the
    // rooms, times or people swapped between the sides by lot (never two groups in one room at one time); for
    // individuals, who gets it drawn by lot within each; then starting one after another.
    const can = d.n && unitsKnown(d) && Number.isFinite(dd) ? ` With your ${d.cross ? d.n + ' ' + esc(W.subjects) : d.k + ' ' + esc(units) + ' on each side'}, that study could show ${sizeWord(dd)}.` : '';
    const ways = [];
    // 4 places a side: detectable(4) is in SDs of place averages; turned into SDs between subjects with the tester's
    // default share between places (0.05) and the trialist's own number spread over the 8 places.
    const per4 = Math.floor((d.n || 0) / 8), d4 = !d.byUnit && per4 >= 2 ? detectable(4, false, 0.05) * Math.sqrt(PLACE_ICC[1] + (1 - PLACE_ICC[1]) / per4) : NaN;
    if (kept && !d.cross) ways.push(`Use several ${esc(W.places)} on each side, and draw by lot which ${esc(W.places)} get ${g}. Each ${esc(W.place)} then counts as one.` + (Number.isFinite(d4) ? ` With your ${d.n} ${esc(W.subjects)} spread over 4 ${esc(W.places)} on each side, the study could show ${sizeWord(d4)}.` : ''));
    ways.push((d.cross ? `Use ${esc(tn)} both with and without ${g}, not one for each, and draw by lot, for each ${esc(W.subject)}, which comes first.` : d.unitsShared ? `Swap ${esc(tn)} between the sides, by lot, so that each is used by ${esc(W.holders)} with ${g} and by ${esc(W.holders)} without it, one after the other if they cannot be there together.` : `Draw by lot which ${esc(W.subjects)} get ${g} within each one, so that ${esc(tn)} is shared by both sides.`) + can);
    if (kept && !d.cross && P().features.consent) ways.push(`If every ${esc(W.place)} must have ${g} in the end, let the ${esc(W.places)} start it one after another, in an order drawn by lot. Tally cannot plan that kind of study yet.`);
    const fix = `${ways.length > 1 ? 'Set-ups' : 'A set-up'} that can answer the question:<ol>${ways.map(x => `<li>${x}</li>`).join('')}</ol>`;
    return `<div class="say">Tally cannot give a fair comparison of ${g} here: ${esc(tn)} belongs to one side only, so a difference could come from ${esc(tn)} alone. No test is given. Your readings will be described for each side (how many, the average, the spread, and the difference between the sides), marked as not separable from ${esc(tn)}.</div><div class="say soft">${fix}</div>`
      + more(`With one of each on a side, nothing shows how much two of them differ when the same thing is given, so no test can separate the two.` + (unitsKnown(d) && Number.isFinite(dd) ? ` In the set-up where both sides share it, a difference of about ${dd.toFixed(1)} times ${esc(spreadIn(d))} (the standard deviation, taken inside one level of what is shared) is found 80 times in 100 (power 80%), with a two-sided test at the 5% level. Worked out from the noncentral t distribution, with one term for what is shared.` : '') + (Number.isFinite(d4) ? ` With 4 ${esc(W.places)} on each side of ${per4} ${esc(W.subjects)} each: about ${d4.toFixed(1)} times the usual spread between ${esc(W.subjects)}, if a twentieth of the variation lies between ${esc(W.places)} (a default of this trial, not your number).` : ''));
  }
  /* Job M, audit 20 (two independent subagents agreed, pipeline/tally-v1/QUESTIONS.md): with the smallest change that
     matters and a spread from the earlier answers, the screen speaks in the trialist's unit: how often that change is
     found, and how many on each side find it 8 times in 10, from the noncentral t (two-sided, 5%). With an n behind the
     spread, at the upper 80% limit of the SD (Browne 1995), the power at the spread itself beside it. File 2 checks it by
     simulation. Holders and two readings of one use the defaults of the earlier numbers draft, said in "more". */
  // ex (job L, audit item 16, merged with job M): the exact sizes of the two sides, the model's df and the scale of
  // the comparison, from canDo(); when given, the figure for the study as planned uses them in place of the smaller side twice
  function canDoOwn(d, sm, units, ex) {
    if (!sm || !num(sm.v) || d.Hassumed) return null;
    const kind = outsideKind(); if (!['number', 'count', 'score'].includes(kind)) return null;
    const nums = window.TrialNumbers.resolve(kind, {}, A); if (!nums.used.sd || /illustrative/.test(nums.from.sd || '')) return null;
    const sp = window.TrialNumbers.spreadPlan(nums), m = mainMeasure() || {}, def = window.TrialNumbers.defaults(st.pack, m.id), W = P().words;
    const per = d.unitsShared ? Math.max(1, Math.round(d.n / Math.max(1, d.H))) : 1;
    let start = false; try { start = !!window.TrialChoice.choose(outsideFacts()).start; } catch (e) { start = false; }
    // the spread of what is compared, in SDs: holder means; with a start value, the end given the start, on the same
    // level (the holder part sits in both readings, so at the holder level the link is (icc + rho (1 - icc) / per) / vs;
    // science review, job M); differences within one for a crossover
    const vs = d.unitsShared ? def.icc + (1 - def.icc) / per : 1, cv = d.unitsShared ? def.icc + def.rho * (1 - def.icc) / per : def.rho;
    // with a start value the slope is estimated from a start that differs by chance between the sides: the variance
    // grows by about 1 + 1 / (N - 4), N the units on both sides (the random-covariate correction: E[1 / chi2(N - 2)] = 1 / (N - 4);
    // the 1 - rho^2 design factor after Borm, Fransen and Lemmens 2007, J Clin Epidemiol 60:1234)
    const f0 = d.cross ? Math.sqrt(2 * (1 - def.rho)) : start ? Math.sqrt(vs - cv * cv / vs) : Math.sqrt(vs);
    const fOf = k => start && !d.cross && 2 * k > 4 ? f0 * Math.sqrt(1 + 1 / (2 * k - 4)) : f0;
    // trial 6 fix 14: a change typed in per cent is read against the typical value, and only a typical value given by the user
    const pct = sm.unit === '%'; if (pct && !(nums.used.typical > 0 && !/illustrative/.test(nums.from.typical || ''))) return null;
    const delta = pct ? num(sm.v) / 100 * nums.used.typical : num(sm.v), u = pct ? (m.unit || '') : (sm.unit || m.unit || ''), fmt = x => Number(x.toPrecision(3));
    const pw = (sd, k) => { const df = d.cross ? k - 1 : 2 * k - 2 - (start ? 1 : 0); return df < 1 ? NaN : power(delta / (sd * fOf(k)), df, d.cross ? Math.sqrt(k) : Math.sqrt(k / 2), 0.05); };
    const need = (sd, target = 0.8) => { let lo = 2, hi = 2; while (pw(sd, hi) < target && hi < 4000) hi *= 2; if (hi >= 4000) return null; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pw(sd, mid) >= target) hi = mid; else lo = mid; } return hi; };
    const k = d.cross ? d.n : d.k, nk = need(sp.lead, 0.8), nk90 = need(sp.lead, 0.9);
    const pwEx = sd => power(delta / (sd * (start && ex.n1 + ex.n2 > 4 ? f0 * Math.sqrt(1 + 1 / (ex.n1 + ex.n2 - 4)) : f0)), ex.df, ex.scale, 0.05);
    const p = ex ? pwEx(sp.lead) : pw(sp.lead, k); if (!Number.isFinite(p)) return null;
    const pPct = Math.min(99, Math.max(1, Math.round(100 * p)));
    const times = x => { const t = Math.round(10 * x); return t < 1 ? 'fewer than 1 time in 10' : `about ${t} time${t === 1 ? '' : 's'} in 10`; };
    const unitWord = d.cross ? W.subjects : units;
    const grpA = slot('given'), grpB = slot('other_name');
    const setupSay = d.cross
      ? `${k} ${unitWord}`
      : ex && ex.n1 !== ex.n2
        ? `${ex.n1} ${unitWord} on ${grpB} and ${ex.n2} on ${grpA} (${d.n} ${W.subjects} in all)`
        : d.unitsShared
          ? `${k} ${unitWord} on ${grpA} and ${k} on ${grpB} (${2 * k} ${unitWord}, ${d.n} ${W.subjects} in all)`
          : `${k} ${unitWord} on ${grpA} and ${k} on ${grpB} (${2 * k} ${unitWord} in all)`;
    const deltaStr = pct
      ? `${fmt(delta)}${u ? ' ' + u : ''} (${num(sm.v)}% of ${fmt(nums.used.typical)}${u ? ' ' + u : ''})`
      : `${fmt(delta)}${u ? ' ' + u : ''}`;
    const miss = Math.max(1, 10 - Math.round(10 * p));
    const lead = p >= 0.8
      ? `Good news: with ${setupSay}, a change of ${deltaStr} in ${slot('measure')} has ${pPct}% statistical power (found ${times(p)}), above the standard 80% minimum.`
      : `With ${setupSay}, a change of ${deltaStr} in ${slot('measure')} has ${pPct}% statistical power (found ${times(p)}). That leaves about a ${miss} in 10 chance of missing a real difference (most studies aim for at least 80% power, or 90% for a stronger margin).`;
    const fmtNeed = (nVal, label) => {
      if (nVal == null) return '';
      const saved = d.cross ? Math.max(0, d.n - nVal) : (d.unitsShared ? Math.max(0, d.n - 2 * nVal * per) : Math.max(0, d.n - 2 * nVal));
      const saveNote = nVal < k && saved > 0 ? `, saving ${saved} ${W.subjects}` : '';
      if (d.cross) return `${label}: ${nVal} ${unitWord} in all${saveNote}.`;
      if (d.unitsShared) return `${label}: ${nVal} ${unitWord} per group (${2 * nVal} ${unitWord} x ${per} ${W.subjects} = ${2 * nVal * per} ${W.subjects} in all${saveNote}).`;
      return `${label}: ${nVal} ${unitWord} per group (${2 * nVal} ${unitWord} in all${saveNote}).`;
    };
    const line80 = fmtNeed(nk, '80% power (standard minimum, finding a real effect 8 in 10 times)');
    const line90 = fmtNeed(nk90, '90% power (stronger safety margin, 9 in 10 times)');
    const soft = [line80, line90].filter(Boolean).join(' ');
    let tip = '';
    if (nk != null && nk > k && d.unitsShared && !d.cross) {
      tip = `<div class="say soft pow-tip"><b>Ways to strengthen power:</b> Because shared ${esc(W.holders)} drive statistical power, increasing the number of independent ${esc(W.holders)} (within local welfare guidelines on group size and sex) helps more than crowding extra ${esc(W.subjects)} into fewer ${esc(W.holders)}. You can also explore options live in the Power Explorer on the right.</div>`;
    }
    const centre = sp.centre ? ` With the spread exactly as found before (SD ${fmt(sp.centre)}), it is found ${times(ex ? pwEx(sp.centre) : pw(sp.centre, k))}.` : '';
    const more = `Worked out from the noncentral t distribution, two-sided at the 5% level, with a standard deviation of ${fmt(sp.lead)}${u ? ' ' + esc(u) : ''}${sp.centre ? ` (the upper 80% limit of the ${fmt(sp.centre)} found before, since a spread from few ${esc(W.subjects)} is more often too small than too large)` : ''}${d.cross ? `, and a link of ${def.rho} between the two readings of one (a default)` : d.unitsShared ? `, ${per} ${esc(W.subjects)} to ${aan(esc(W.holder))} ${esc(W.holder)} and a share of ${def.icc} of the variation between ${esc(W.holders)} (a default)` : ''}${start && !d.cross ? `, allowing for the start value with a link of ${def.rho} between start and end (a default), the variance raised by 1 + 1 / (N - 4) for a slope estimated from the data (the usual correction for a start value that differs by chance)` : ''}.${centre} The file for the outside check works it out again by simulation.`;
    return { lead, soft, tip, more };
  }
  function canDo() {
    const d = design(), W = P().words;
    const more = t => `<div id="moretext" hidden class="say soft">${t}</div>`;
    const tn = differs() ? tiedNames() : ''; if (tn) return canDoTied(tn, d, W, more);
    if (!d.n) return `<p class="soft">I need the number of ${esc(W.subjects)} first.</p>` + more('Nothing to work out yet.');
    if (d.unit && (d.unit.assumed || d.unit.mUnknown)) return `<div class="say">${esc(unitLine(d))}. Tally works out what your study can show once it knows.</div>` + more(`The number of ${esc(d.unit.many)} sets what the study can show, not the number of ${esc(W.subjects)}.`);
    if (d.unitsShared && !d.unit && d.Hassumed && !d.placeLv) return `<div class="say">Once you know how many ${esc(W.holders)} there are, Tally works out what your study can show.</div>` + more(`The ${esc(W.subjects)} in ${aan(esc(W.holder))} ${esc(W.holder)} share ${esc(slot('given'))}, so the number of ${esc(W.holders)} sets what the study can show.`);
    const [unit1, units] = d.placeLv ? [W.place, W.places] : unitWords(d);
    if (!d.cross && d.k < 2) return `<div class="say">With ${d.k} ${esc(d.k === 1 ? unit1 : units)} on each side, a difference between them and a difference from ${esc(slot('given'))} look the same, so no test can separate them. Your readings can still be described and drawn in full. More ${esc(units)} on each side would let the study answer the question.</div>` + more('A test needs at least two on each side to see how much they differ when nothing else changes.');
    // Audit item 16 (job L, 12 November 2026; two independent subagents agreed): with different ones on each side the
    // exact noncentral t for the two sizes as they are (n1 and n2), not the smaller side twice; each further term of
    // the model (sex, a block, a strain, a covariate, the start value) takes one degree of freedom per level beyond the first.
    let dd = detectD(d), n12 = null;
    const arms = armNames();
    const armK = arms && !d.placeLv && !d.unit && !d.cross ? Math.floor((d.unitsShared ? d.H : d.n) / arms.length) : null;
    if (armK !== null && armK < 2) return `<div class="say">With ${armK} ${esc(armK === 1 ? unit1 : units)} in each group, a difference between them and a difference between groups look the same, so no test can separate them. More ${esc(units)} in each group would let the study answer the question.</div>` + more('A test needs at least two in each group to see how much they differ when nothing else changes.');
    if (armK !== null) dd = detectable(armK, false, 0.05);
    // the places as the unit (job D) keep their own figure
    if (!armK && !d.placeLv && !d.unit && !d.cross && !d.unitsShared && d.sides === 2 && d.n - d.nGiven >= 2 && d.nGiven >= 2) {
      let extra = 0; try { const ch = window.TrialChoice.choose(outsideFacts()); extra = window.TrialChoice.extraTerms(ch); } catch (e) { extra = 0; }
      const n1 = d.n - d.nGiven, n2 = d.nGiven, df = n1 + n2 - 2 - extra;
      // two things varied (science review): the result is the effect averaged over the L levels with equal weight, whose
      // variance is the spread squared times (1 / L squared) times the sum over the cells of 1 / n; the cells as the
      // made-up data place them (sexes in proportion on each side, other levels in equal runs)
      let scale = 1 / Math.sqrt(1 / n1 + 1 / n2);
      try {
        const ch = window.TrialChoice.choose(outsideFacts());
        if (ch.id === 'twoway' && ch.f2levels >= 2) {
          const Lv = ch.f2levels, cellsOf = n => { if (ch.f2 === 'sex' && d.nf > 0 && d.nm > 0) return window.TrialDummy.largestRemainder(n, [d.nf, d.nm]); return Array.from({ length: Lv }, (_, j) => Math.floor((j + 1) * n / Lv) - Math.floor(j * n / Lv)); };
          const cl = cellsOf(n1).concat(cellsOf(n2));
          scale = cl.every(x => x > 0) ? 1 / Math.sqrt(cl.reduce((a, x) => a + 1 / x, 0) / (Lv * Lv)) : NaN;
        }
      } catch (e) { /* the plain figure stands */ }
      if (df >= 1 && Number.isFinite(scale)) { dd = detectableDS(df, scale, 0.05); n12 = [n1, n2, df, scale]; }
    }
    const size = sizeWord(dd);
    const lead = d.cross ? `With ${d.n} ${W.subjects}, each tested both ways, your study can show ${size}.` : armK !== null ? `With ${armK} ${units} in each of your ${arms.length} groups (${d.unitsShared ? d.H + ' ' + units + ', ' : ''}${d.n} ${W.subjects} in all), your study can show ${size}.` : d.placeLv && d.placeLv[0] !== d.placeLv[1] ? `With ${d.placeLv[1]} ${units} with ${slot('given')} and ${d.placeLv[0]} without, your study can show ${size}.` : n12 && n12[0] !== n12[1] ? `With ${n12[0]} ${units} on ${slot('other_name')} and ${n12[1]} on ${slot('given')}, your study can show ${size}.` : `With ${d.k} ${units} on ${slot('given')} and ${d.k} on ${slot('other_name')} (${d.n} ${W.subjects} in all), your study can show ${size}.`;
    const limit = (A('o_limit') || {}).id || pick({ plan: 'all' }, (A('o_limit_big') || {}).id);
    const tail = limit === 'all' ? `That is what your ${d.n} ${W.subjects} can do.` : '';
    const sm = A('r_smallest'), earlier = (A('o_earlier') || {}).id;
    let sm2 = '';
    const own = armK !== null ? null : canDoOwn(d, sm, units, n12 ? { n1: n12[0], n2: n12[1], df: n12[2], scale: n12[3] } : null);
    if (own) return `<div class="say">${esc(own.lead)}</div><p class="soft">${esc(tail)} ${esc(own.soft)}</p>${own.tip || ''}` + more(own.more);
    if (sm && num(sm.v)) sm2 = earlier === 'have' ? `Your earlier numbers will show how the ${sm.v} ${sm.unit || ''} that matters to you compares.` : `To compare this with the ${sm.v} ${sm.unit || ''} that matters to you, Tally needs to know how much ${slot('measure')} usually varies: from earlier numbers, a paper, or a small first study.`;
    else if (sm && sm.nd) sm2 = `With no smallest change named, Tally cannot yet say whether fewer ${W.subjects} would do.`;
    return `<div class="say">${esc(lead)}</div><p class="soft">${esc(tail)} ${esc(sm2)}</p>` + more(`A difference of about ${dd.toFixed(1)} times ${esc(spreadIn(d))} (the standard deviation) is found 80 times in 100 (power 80%), with a two-sided test at the 5% level, ${d.cross ? 'each ' + esc(W.subject) + ' set against itself' : armK !== null ? armK + ' ' + esc(units) + ' in each group' : d.placeLv && d.placeLv[0] !== d.placeLv[1] ? d.placeLv[1] + ' ' + esc(units) + ' with ' + esc(slot('given')) + ' and ' + d.placeLv[0] + ' without' : n12 ? (n12[0] === n12[1] ? n12[0] + ' ' + esc(units) + ' on each side' : n12[0] + ' and ' + n12[1] + ' ' + esc(units) + ' on the two sides') : d.k + ' ' + esc(units) + ' on each side'}. Worked out from the noncentral t distribution${n12 ? ', with ' + n12[2] + ' degrees of freedom' : ''}.`);
  }
  const NOTQ = ['open', 'dash', 'start', 'sus', 'finish'];
  function renderSide() {
    const q = FLOW[st.at];
    const id = st.stopped || !q ? 'saved' : q.id;
    const cur = !q ? 0 : q.section === '_end' ? Q.sections.length : Math.max(0, sectionIndex(q.section));
    const change = Object.keys(PACKS).length > 1 ? ' <span class="link" data-act="switch">change</span>' : '';
    const name = st.pack ? `<div class="packname">${esc(P().name)}${change}</div>` : '';
    $('#secs').innerHTML = st.pack && q && (q.type === 'dash' || q.section === '_end') ? Q.sections.map((s, i) => `<div class="sec ${i < cur ? 'done' : i === cur ? 'on' : ''}">${i < cur ? '✓ ' : ''}${esc(s.title)}</div>`).join('') + name : name;
    $('#note').value = st.notes[id] || ''; $('#note').dataset.id = id;
    $('#note-id').textContent = id;
    renderBand();
  }
  function renderBand() {
    const q = FLOW[st.at];
    document.querySelectorAll('[data-tap]').forEach(b => { const on = !!cur && cur.tap === b.dataset.tap; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    const na = $('#next-anyway'); if (na) na.hidden = !q || q.type === 'finish' || st.stopped || (q.type !== 'start' && !st.pack);
    const rs = $('#restart'); if (rs) rs.hidden = !q || q.type === 'start' || q.type === 'finish' || q.last || !st.pack; // the last screens have their own
    const m = $('#band-msg'); if (m) m.textContent = '';
  }

  // ---------- moving ----------
  let advTimer = null;
  function clearAdv() { if (advTimer) { clearTimeout(advTimer); advTimer = null; } }
  function smoothNext(el) {
    clearAdv();
    if (typeof window === 'undefined' || !window.requestAnimationFrame) return next();
    if (el) {
      const grp = el.closest && el.closest('.answers');
      if (grp) grp.querySelectorAll('.ans.on').forEach(x => x.classList.remove('on'));
      el.classList.add('on', 'picked');
    }
    advTimer = setTimeout(() => { advTimer = null; next(); }, 240);
  }
  function canBack() { return st.history.length > 0 && !locked(st.history[st.history.length - 1]); }
  function go(i, how) { clearAdv(); endVisit(how || 'other'); st.at = i; beginVisit(); save(); render(); window.scrollTo(0, 0); }
  function next(how) { clearAdv(); { const q = FLOW[st.at]; if (q && q.type === 'dash' && how !== 'anyway' && (openRequired(q.section).length || mismatches(q.section).length)) return render(); }
    st.advice = null; if (st.returnTo === st.at) st.returnTo = null; let i = st.at + 1; if (st.pack) while (i < FLOW.length - 1 && !shown(FLOW[i])) i++; st.history.push(st.at); go(Math.min(i, FLOW.length - 1), how || 'next'); }
  function back() { clearAdv(); if (canBack()) { endVisit('back'); st.at = st.history.pop(); beginVisit(); save(); render(); } }
  function goto(id, fromSummary) { clearAdv(); const i = FLOW.findIndex(f => f.id === id); if (i >= 0 && !locked(i)) { if (st.returnTo == null) st.returnTo = st.at; st.advice = fromSummary ? id : null; st.history.push(st.at); go(i); } }
  function changeList() {
    const seen = [...new Set(st.history.concat([st.at]))].filter(i => !locked(i)).map(i => FLOW[i]).filter(q => q && !NOTQ.includes(q.type) && A(q.id) !== undefined);
    const old = document.getElementById('qf-change-modal');
    if (old) old.remove();
    const ovl = document.createElement('div');
    ovl.id = 'qf-change-modal';
    ovl.setAttribute('role', 'dialog');
    ovl.setAttribute('aria-modal', 'true');
    ovl.setAttribute('aria-label', 'What would you like to change?');
    ovl.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;padding:1rem;';
    const close = () => { ovl.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ovl.onclick = e => { if (e.target === ovl) close(); };
    ovl.innerHTML = `<div style="background:var(--nl-card,#fff);color:var(--nl-ink,#0f172a);border:1px solid var(--nl-line,#cbd5e1);border-radius:1rem;width:min(92vw,38rem);max-height:80vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.22);">`
      + `<div style="display:flex;align-items:center;justify-content:space-between;padding:1rem 1.25rem;border-bottom:1px solid var(--nl-line,#e2e8f0);"><b style="font-size:1.05rem;">What would you like to change?</b><button type="button" class="btn ghost" id="qf-change-close" style="min-height:2.2rem;">Close</button></div>`
      + `<div style="padding:1rem 1.25rem;overflow:auto;display:flex;flex-direction:column;gap:.5rem;">${seen.map(q => `<button type="button" class="ans small" data-goto="${esc(q.id)}" style="text-align:left;width:100%;">${esc(fill(ov(q).text))}</button>`).join('') || '<span class="soft">Nothing answered yet.</span>'}</div></div>`;
    document.body.appendChild(ovl);
    const cb = ovl.querySelector('#qf-change-close');
    if (cb) cb.onclick = close;
    ovl.querySelectorAll('[data-goto]').forEach(el => {
      el.onclick = () => { const id = el.getAttribute('data-goto'); close(); goto(id); };
    });
  }

  // ---------- the first screen, the usability scale and the last screen ----------
  function paras(t, cls) { return String(t || '').split(/\n\s*\n/).filter(x => x.trim()).map(x => `<p class="${cls}">${esc(x)}</p>`).join(''); }
  function startScreen() {
    const T = SES.settings;
    return `<h1>${esc(T.title)}</h1>${paras(T.notice, 'notice')}
      <label class="field pcode"><span class="fl">Participant code</span><input class="in" id="p-code" maxlength="40" autocomplete="off" spellcheck="false" value="${esc(st.participant)}"></label>
      <p class="soft small">The code you were given, not your name.</p>
      <div class="row"><button class="btn primary" data-act="next"${st.participant.trim() ? '' : ' disabled'}>Start</button></div>
      ${fileBox()}${KEPT}`;
  }
  // Opening a session file: on the first screen, and on the last screen for the next session file Daniel sends.
  // No file filter: on a Mac a filter greys out a session file whose name lost ".json"; SES.check checks every file.
  function fileBox() {
    const T = SES.settings;
    return `<div class="sessionbox"><p class="soft small">Session file: <b>${esc(SES.fileName)}</b>${T.version ? ' (' + esc(T.version) + ')' : ''}</p>
      <button class="btn" data-act="openfile">Open a session file</button><input type="file" id="file-in" hidden>
      <div id="file-msg" aria-live="polite">${SES.storedProblem ? `<div class="say">${esc(SES.storedProblem)}</div>` : ''}</div></div>`;
  }
  // Where the run is kept (Stefan's trial, 17 November 2026: nobody could tell how to come back to it).
  const KEPT = '<p class="soft small" id="kept">Your answers are saved locally on this computer. To carry on later, reopen Tally.</p>';
  // System Usability Scale: the standard ten statements (Brooke 1996), rated 1 to 5, scored 0 to 100. Item 8 says
  // "awkward" for "cumbersome" (Finstad 2006; Bangor, Kortum and Miller 2008): Stefan had to ask what it meant. Each row
  // names its two ends, since his ratings (1,5,1,5,...) looked reversed with the labels only at the top.
  const SUS = ['I think that I would like to use this system frequently.', 'I found the system unnecessarily complex.', 'I thought the system was easy to use.', 'I think that I would need the support of a technical person to be able to use this system.', 'I found the various functions in this system were well integrated.', 'I thought there was too much inconsistency in this system.', 'I would imagine that most people would learn to use this system very quickly.', 'I found the system very awkward to use.', 'I felt very confident using the system.', 'I needed to learn a lot of things before I could get going with this system.'];
  function susScore(s = st.sus) { let t = 0; for (let i = 1; i <= 10; i++) { const v = s[i]; if (!v) return null; t += i % 2 ? v - 1 : 5 - v; } return t * 2.5; }
  function susScreen() {
    const rows = SUS.map((t, i) => `<div class="sus"><p id="sus-p${i + 1}">${i + 1}. ${esc(t)}</p><div class="pills" role="radiogroup" aria-labelledby="sus-p${i + 1}"><span class="soft small susend">Strongly disagree</span>${[1, 2, 3, 4, 5].map(v => `<span class="pill ${st.sus[i + 1] === v ? 'on' : ''}" data-sus="${i + 1}" data-v="${v}">${v}</span>`).join('')}<span class="soft small susend">Strongly agree</span></div></div>`).join('');
    return `<h1>Last, please rate each statement about this page.</h1><p class="soft small">1 = strongly disagree, 5 = strongly agree.</p>${rows}<div class="row"><button class="btn ghost" data-act="back"${canBack() ? '' : ' disabled'}>Back</button><span class="grow"></span><button class="btn primary" data-act="next"${susScore() === null ? ' disabled' : ''}>Next</button></div>`;
  }
  function finishScreen() {
    const T = SES.settings, parts = String(T.last).split(/\n\s*\n/).filter(x => x.trim());
    const mail = T.email ? `<p>Email: <a href="mailto:${esc(T.email)}">${esc(T.email)}</a></p>` : '';
    return `<h1>${esc(parts[0] || '')}</h1>${paras(parts.slice(1).join('\n\n'), 'soft')}<div class="row"><button class="btn primary" data-act="save">Save results</button><button class="btn" data-act="copyall">Copy all</button></div><p class="soft small" id="copy-msg" aria-live="polite"></p>${mail}
      <div class="sessionbox"><p class="soft small">To answer the questions again with the same participant code, click Start again. This run stays in your results: the next Save results holds every run.</p><button class="btn" data-act="restart">Start again</button></div>${fileBox()}${KEPT}`;
  }

  // ---------- silent recording: one row per screen visit ----------
  // Active and idle time (idle: no mouse or keyboard input for 30 s or more, or the page hidden), how the visit
  // ended, the answer and whether it changed, repeated clicks (3 or more on the same button within 2 s), the tap,
  // the words marked unclear or confusing, and the comment. Nothing else from the mouse.
  const IDLE_MS = 30000, RAGE_N = 3, RAGE_MS = 2000, clicks = {};
  let cur = null, hidden = false;
  const ansKey = id => { const a = A(id); return a === undefined ? '' : JSON.stringify(a); };
  function beginVisit() {
    const q = FLOW[st.at]; if (!q) return;
    const now = Date.now(); st.visitN[q.id] = (st.visitN[q.id] || 0) + 1;
    for (const k of Object.keys(clicks)) delete clicks[k]; // repeated clicks count within one screen visit only
    cur = { screen: q.id, visit: st.visitN[q.id], start: now, last: now, active: 0, idle: 0, back: 0, next: 0, anyway: 0, before: ansKey(q.id), vals: [], rage: 0, rageOn: [], tap: '', unclear: [], confusing: [], noteBefore: st.notes[q.id] || '' };
  }
  function account(now) { if (!cur) return; const gap = now - cur.last; if (gap > 0) { if (hidden || gap >= IDLE_MS) cur.idle += gap; else cur.active += gap; } cur.last = Math.max(cur.last, now); }
  function endVisit(how) {
    if (!cur) return;
    account(Date.now());
    if (how === 'back' || how === 'next' || how === 'anyway') cur[how]++;
    st.visits.push(visitRow(cur)); cur = null; st.cur = null;
  }
  function sectionName(q) { return q.section === '_start' ? 'Start' : q.section === '_end' ? (q.type === 'sus' ? 'Usability scale' : 'End') : ((secOf(q.section) || {}).title || ''); }
  function visitRow(v) {
    const q = FLOW.find(f => f.id === v.screen) || {}, after = ansKey(v.screen), note = st.notes[v.screen] || '';
    const changed = (v.before !== '' && after !== v.before) || (q.type === 'choice' && new Set(v.vals).size > 1);
    return { screen: v.screen, section: sectionName(q), visit: v.visit, time: v.start, active: Math.round(v.active / 1000), idle: Math.round(v.idle / 1000), back: v.back, next: v.next, anyway: v.anyway, answer: answerText(q, A(v.screen)), changed: changed ? 'yes' : 'no', rage: v.rage, rageOn: v.rageOn.join('; '), tap: v.tap, unclear: v.unclear.join(' | '), confusing: v.confusing.join(' | '), comment: note !== v.noteBefore ? note : '' };
  }
  function answerText(q, a) {
    if (a === undefined || a === null) return '';
    try {
      if (typeof a === 'string') return a;
      const qt = ov(q).type;
      if (qt === 'multi') { const o = options(ov(q)); return (a.ids || []).map(id => (o.find(x => x.id === id) || { label: id }).label).concat(a.text ? [a.text] : []).join('; '); }
      if (q.type === 'number') return a.nd ? (ov(q).nd || 'not known') :[a.v, a.unit].filter(Boolean).join(' ');
      if (q.type === 'names') return a.none ? q.none : a.later ? q.later : (a.names || []).filter(Boolean).join('; ');
      if (q.type === 'form' || q.type === 'numbers') return Object.entries(a).filter(([k, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${v}`).join('; ');
      if (a.id !== undefined) { const o = q.type === 'choice' ? options(ov(q)).find(x => x.id === a.id) : null; return (o ? o.label : a.id === 'right' ? 'Correct' : String(a.id)) + (a.text ? ': ' + a.text : ''); }
    } catch (e) { }
    return JSON.stringify(a);
  }
  function selectedWords() {
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    if (!$('#main').contains(sel.getRangeAt(0).commonAncestorContainer)) return '';
    return sel.toString().replace(/\s+/g, ' ').trim().slice(0, 300);
  }

  // ---------- results: one CSV file for Excel ----------
  const COLS = ['participant', 'session_file', 'session_version', 'date_time', 'section', 'screen', 'visit', 'active_seconds', 'idle_seconds', 'back', 'next', 'next_anyway', 'answer', 'answer_changed', 'repeated_clicks', 'repeated_click_buttons', 'tap', 'unclear_words', 'confusing_words', 'comment'];
  // A cell that starts like a formula is prefixed with ' so Excel shows it as text and never runs it.
  // sep is ',' for the saved file and a tab for Copy all, since Excel splits a pasted text into columns only at tabs.
  function cell(v, sep = ',') { let t = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /["\r\n]/.test(t) || t.includes(sep) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  function when(ms) { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; }
  // The results: this session file's run, or with all, every session file's run kept in this browser, oldest first, so
  // one file holds everything a trialist did (Daniel, 18 November 2026: "one file, not a file for every test").
  function resultsCSV(o = {}) {
    const sep = o.sep || ',', out = [COLS.join(sep)];
    const rows = st.visits.slice(); if (cur) { account(Date.now()); rows.push(visitRow(cur)); }
    if (HOST && HOST.rows) rows.push(...HOST.rows());   // a host's own rows (Tally: the tests run, with their versions, project and experiment)
    const runs = [{ s: st, rows, file: SES.fileName, ver: SES.settings.version }];
    if (o.all) {
      runs.push(...otherRuns());
      const first = r => r.rows.length ? Math.min(...r.rows.map(v => Number(v.time) || 0)) : Infinity;
      runs.sort((a, b) => first(a) - first(b));
    }
    runs.forEach(r => runRows(r, out, sep));
    return out.join('\r\n') + '\r\n';
  }
  function runRows(r, out, sep) {
    const s = r.s, base = [s.participant || st.participant, r.file, r.ver];
    const line = a => out.push(base.concat(a).map(v => cell(v, sep)).join(sep));
    r.rows.forEach(v => line([when(v.time), v.section, v.screen, v.visit, v.active, v.idle, v.back, v.next, v.anyway, v.answer, v.changed, v.rage, v.rageOn, v.tap, v.unclear, v.confusing, v.comment]));
    // One usability-scale block per run (Stefan's trial: a second run's ratings were never kept apart). With a single
    // run the block is labelled as before; after Start again each block names its run (a run left unrated has none).
    const blank = n => Array(n).fill(''), sr = susRuns(s), many = sr.length > 1 || (s.run || 1) > 1;
    sr.forEach(x => {
      const t = when(x.at || Date.now()), sec = many ? 'Usability scale, run ' + x.run : 'Usability scale';
      for (let i = 1; i <= 10; i++) line([t, sec, 'sus_' + i, ''].concat(blank(5), [x.sus[i] || ''], blank(7)));
      const sc = susScore(x.sus); line([t, sec, 'sus_score', ''].concat(blank(5), [sc === null ? '' : sc], blank(7)));
    });
  }
  // The runs of the other session files opened in this browser, read from storage. Only runs with a visit are kept.
  function otherRuns() {
    const out = [];
    let n = 0; try { n = localStorage.length; } catch (e) { }
    for (let i = 0; i < n; i++) {
      try { // one damaged run is skipped, never the rest
        const k = localStorage.key(i);
        if (!k || k === KEY || !k.startsWith(SES.statePrefix)) continue;
        const o = JSON.parse(localStorage.getItem(k));
        if (!o || !Array.isArray(o.visits) || !o.visits.length) continue;
        const s = SES.cleanState(o, fresh(null));
        out.push({ s, rows: s.visits, file: typeof o.file === 'string' ? o.file : 'an earlier session file', ver: typeof o.ver === 'string' ? o.ver : '' });
      } catch (e) { }
    }
    return out;
  }
  // The scale of each earlier run (kept by Start again) and of this run; this run's block is written even when blank,
  // as before, so a results file always has one.
  function susRuns(s = st) {
    const done = (s.susRuns || []).filter(r => r && Object.keys(r.sus || {}).length);
    const now = { run: s.run || 1, sus: s.sus || {}, at: s.susAt };
    return done.length && !Object.keys(now.sus).length ? done : done.concat([now]);
  }
  function saveResults() {
    const code = (st.participant || 'no-code').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'no-code';
    const b = new Blob(['﻿' + resultsCSV({ all: true })], { type: 'text/csv;charset=utf-8' }), u = URL.createObjectURL(b), l = document.createElement('a');
    l.href = u; l.download = `tally-results-${code}-${when(Date.now()).replace(/[: ]/g, '-').slice(0, 16)}.csv`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  function copyAll() {
    const t = resultsCSV({ all: true, sep: '\t' }), msg = $('#copy-msg');
    const fallback = () => { $('#exp').hidden = false; const x = $('#exp-text'); x.value = t; x.select(); $('#exp-copy').textContent = 'Copy'; if (msg) msg.textContent = 'Selected below: press Ctrl+C.'; };
    try { navigator.clipboard.writeText(t).then(() => { if (msg) msg.textContent = 'Copied. Paste it into an email or Excel.'; }, fallback); } catch (e) { fallback(); }
  }

  // ---------- opening a session file ----------
  function fileMsg(html) { const m = $('#file-msg'); if (m) m.innerHTML = html; }
  function openFile() {
    const f = $('#file-in'); if (!f) return; f.value = '';
    f.onchange = () => {
      const file = f.files && f.files[0]; if (!file) return;
      if (file.size > SES.maxBytes) return fileMsg('<div class="say">This file cannot be used: it is too large for a session file (over 2 MB). The current session is kept.</div>');
      const r = new FileReader();
      r.onload = () => tryOpen(file.name, String(r.result));
      r.onerror = () => fileMsg('<div class="say">The file could not be read. The current session is kept.</div>');
      r.readAsText(file);
    };
    f.click();
  }
  function tryOpen(name, text) {
    const c = SES.check(text);
    if (!c.ok) return fileMsg(`<div class="say">This file cannot be used. ${esc(c.problems[0])} The current session is kept.</div>`);
    if (SES.isOpen(text)) return fileMsg('<div class="say soft">This session file is already open.</div>');
    const swap = () => { const ran = st.visits.length > 0 || (!!cur && cur.screen !== 'start'); if (ran) { endVisit('other'); save(); } const r = SES.open(name, text, st.participant); if (!r.ok) { if (ran) { beginVisit(); save(); } return fileMsg(`<div class="say">This file cannot be used. ${esc(r.problems[0])} The current session is kept.</div>`); } location.reload(); };
    // Opening another session file loses nothing: each file's run stays in this browser under its own fingerprint and
    // Save results writes them all, so the file opens at once and keeps the code (Stefan's trial, 17 November 2026:
    // he never got past the old offer to save first).
    return swap();
  }

  function exportText() {
    const lines = [`# Tally trial: ${P().name} (${Q.version})`, `Date: ${new Date().toISOString()}`, ''];
    if (st.notes.general) lines.push('General: ' + st.notes.general, '');
    FLOW.forEach(q => {
      if (NOTQ.includes(q.type)) { if (st.notes[q.id]) lines.push(`## ${q.id}`, 'Comment: ' + st.notes[q.id], ''); return; }
      const a = A(q.id), n = st.notes[q.id]; if (a === undefined && !n) return;
      lines.push(`## ${q.id}: ${fill(ov(q).text)}`); if (a !== undefined) lines.push('Answer: ' + JSON.stringify(a)); if (st.rec[q.id]) lines.push('Opened Recommend'); if (n) lines.push('Comment: ' + n); lines.push('');
    });
    return lines.join('\n');
  }
  function exportObject() {
    const screens = [];
    FLOW.forEach(q => {
      const a = A(q.id), n = st.notes[q.id];
      if (NOTQ.includes(q.type)) { if (n) screens.push({ id: q.id, comment: n }); return; }
      if (a === undefined && !n) return;
      screens.push({ id: q.id, question: fill(ov(q).text), answer: a === undefined ? null : a, recommendOpened: !!st.rec[q.id], comment: n || '' });
    });
    return JSON.parse(JSON.stringify({ trial: Q.version, pack: st.pack, packName: P().name, date: new Date().toISOString(), general: st.notes.general || '', screens, text: exportText() }));
  }

  // ---------- keyboard and screen readers (job P, 11 November 2026: WCAG 2.2 AA 2.1.1, 2.4.3, 2.4.7, 4.1.2) ----------
  // Tiles and pills are drawn as plain elements, so this gives each a role, a state and a place in the Tab order after
  // every drawing. A single choice is an ARIA radio group (Tab reaches the chosen one, or the first; the arrow keys move
  // and choose); "tap all that apply" answers are checkboxes; every other tile, pill or link is a button. Space or
  // Enter chooses. Group names are in the markup (the question heading, or the field's label).
  const RADIO = '[data-unit],[data-funit],[data-fpill],[data-about-limit],[data-contrast],[data-leave-unit],[data-sus]', NATIVE = /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/;
  let kbd = false, lastScreen = null, arrowPick = false;
  function role(e, r, on) {
    e.setAttribute('role', r); if (r === 'button' && e.tabIndex < 0) e.tabIndex = 0;
    if (on === null) return;
    if (r === 'button') e.setAttribute('aria-pressed', on ? 'true' : 'false'); else e.setAttribute('aria-checked', on ? 'true' : 'false');
    if (r === 'checkbox') e.tabIndex = 0;
  }
  function keyable(root) {
    if (!root) return;
    const q = FLOW[st.at], t = q && (P() ? ov(q).type : q.type);
    root.querySelectorAll('[data-opt]').forEach(e => role(e, t === 'choice' && e.closest('[role=radiogroup]') ? 'radio' : t === 'multi' ? 'checkbox' : 'button', e.classList.contains('on')));
    root.querySelectorAll(RADIO).forEach(e => role(e, e.closest('[role=radiogroup]') ? 'radio' : 'button', e.classList.contains('on')));
    root.querySelectorAll('[data-flag],[data-nd]').forEach(e => role(e, 'button', e.classList.contains('on')));
    root.querySelectorAll('[data-pack],[data-goto],[data-act]').forEach(e => { if (!NATIVE.test(e.tagName)) role(e, 'button', null); });
    // Roving focus: one radio of each group is in the Tab order.
    root.querySelectorAll('[role=radiogroup]').forEach(g => {
      const rs = [...g.querySelectorAll('[role=radio]')]; const on = rs.find(r => r.getAttribute('aria-checked') === 'true') || rs[0];
      rs.forEach(r => { r.tabIndex = r === on ? 0 : -1; });
    });
  }
  function onKey(ev) {
    const e = ev.target, r = e && e.getAttribute && e.getAttribute('role');
    if (!r || NATIVE.test(e.tagName) || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if ((ev.key === 'Enter' || ev.key === ' ') && /^(button|radio|checkbox)$/.test(r)) {
      ev.preventDefault(); if (ev.repeat || (r === 'radio' && e.getAttribute('aria-checked') === 'true' && !autoAdv())) return; e.click(); return;
    }
    if (r === 'radio' && /^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(ev.key)) {
      const g = e.closest('[role=radiogroup]'); if (!g) return;
      const rs = [...g.querySelectorAll('[role=radio]')], i = rs.indexOf(e), n = rs.length;
      const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? n - 1 : /Up|Left/.test(ev.key) ? (i - 1 + n) % n : (i + 1) % n;
      ev.preventDefault(); if (j === i) return; rs[j].focus(); arrowPick = true; try { rs[j].click(); } finally { arrowPick = false; }
    }
  }
  // Which element had the focus, so the same one has it again after a redraw of the same screen.
  const FKEYS = ['data-opt', 'data-unit', 'data-funit', 'data-u', 'data-fpill', 'data-v', 'data-contrast', 'data-contrast-sel', 'data-gm', 'data-mqual-id', 'data-munit-i', 'data-sus', 'data-flag', 'data-nd', 'data-act', 'data-goto', 'data-pack', 'data-name', 'data-typein', 'data-typed', 'id'];
  function focusKey(e) { const k = FKEYS.filter(a => e.hasAttribute(a)).map(a => `[${a}="${CSS.escape(e.getAttribute(a))}"]`).join(''); return k || null; }
  // A new screen: focus its first empty box, else its heading, so a screen reader reads the new question. The same
  // screen redrawn after a key press: focus goes back where it was.
  function focusAfter(main, key) {
    const sk = `${st.at}|${st.pack || ''}|${st.stopped ? 1 : 0}`, isNew = sk !== lastScreen; lastScreen = sk;
    if (!isNew && key && kbd) { const el = main.querySelector(key); if (el && !el.disabled) { el.focus(); return; } }
    const first = main.querySelector('input:not([type=hidden]):not([hidden]),textarea'); if (first && !first.value) { first.focus(); return; }
    if (!isNew && (!key || !kbd)) return;
    // A dashboard has no heading: its sign-off line is read instead.
    const h = [...main.querySelectorAll('h1,.signoff')].find(e => e.textContent.trim()) || main.querySelector('button:not([disabled])');
    if (h) { if (!NATIVE.test(h.tagName)) h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }

  // ---------- events ----------
  function setA(id, v) {
    st.answers[id] = v;
    if (id === 'o_form' && v && typeof v === 'object' && pruneRedundant()) {
      const f = packForms().find(x => x.id === v.id);
      const autoVals = new Set(['temperature', 'oxygen level', 'oxygen or CO2 level', 'light cycle', 'pH', 'humidity']);
      if (f && f.autoGiven) {
        st.answers.o_given = f.autoGiven;
        if (f.autoContrast) st.answers.o_contrast = { id: f.autoContrast };
      } else if (typeof st.answers.o_given === 'string' && autoVals.has(st.answers.o_given)) {
        delete st.answers.o_given;
        delete st.answers.o_contrast;
      }
    }
    if (id === 's_prep_who' && v && typeof v === 'object' && C.prep_folded()) {
      if (v.id === 'ready') st.answers.s_prep = { id: 'no' };
      else if (['me', 'else', 'both', 'turns'].includes(v.id)) st.answers.s_prep = { id: 'yes' };
      else if (v.id === 'nd') st.answers.s_prep = { id: 'nd' };
    }
    if (cur && cur.screen === id) cur.vals.push(JSON.stringify(v));
    save();
  }
  function bindGoto() { const m = $('#main') || document; m.querySelectorAll('[data-goto]').forEach(e => e.onclick = () => goto(e.dataset.goto, e.classList.contains('part'))); }
  function bind() {
    const main = $('#main') || document, secs = $('#secs');
    const nextBtn = () => main.querySelector('[data-act=next]');
    const onEnterNext = e => {
      if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const nb = nextBtn();
      if (nb && !nb.disabled) { e.preventDefault(); nb.click(); }
    };
    main.querySelectorAll('[data-pack]').forEach(e => e.onclick = () => {
      st.pack = e.dataset.pack; let i = st.at; while (i < FLOW.length - 1 && !shown(FLOW[i])) i++;
      if (i !== st.at) { if (cur) st.visitN[cur.screen]--; st.at = i; beginVisit(); }
      save(); render();
    });
    const q = FLOW[st.at];
    const qEff = q && P() ? ov(q) : q;
    main.querySelectorAll('[data-act]').forEach(e => e.onclick = () => act(e.dataset.act, q));
    if (secs) secs.querySelectorAll('[data-act]').forEach(e => e.onclick = () => act(e.dataset.act, q));
    bindGoto();
    if (!q) return;
    const pc = main.querySelector('#p-code'); if (pc) { pc.oninput = () => { st.participant = pc.value.slice(0, 40); save(); const b = nextBtn(); if (b) b.disabled = !st.participant.trim(); }; pc.addEventListener('keydown', onEnterNext); }
    main.querySelectorAll('[data-sus]').forEach(e => e.onclick = () => { st.sus[e.dataset.sus] = Number(e.dataset.v); st.susAt = Date.now(); save(); render(); });
    main.querySelectorAll('[data-opt]').forEach(e => e.onclick = ev => {
      if (ev && ev.target && ev.target.closest && ev.target.closest('.mu-inline')) return;
      const id = e.dataset.opt;
      if (qEff.type === 'multi') {
        const a = A(q.id) || { ids: [] }, excl = q.id === 'r_leave' ? ['no'] : ['none', 'any'];
        const curIds = Array.isArray(a.ids) ? a.ids : (a.id ? [a.id] : []);
        if (excl.includes(id)) {
          const had = curIds.includes(id), otherPicked = curIds.some(x => !excl.includes(x)) || !!String(a.text || '').trim();
          const ids = had ? [] : [id];
          setA(q.id, q.id === 'r_leave' ? { id: ids[0], ids } : { ids });
          if (autoAdv() && !arrowPick && q.id !== 'o_measures' && q.id !== 'r_leave' && !had && !otherPicked) return smoothNext(e);
        } else {
          const baseIds = curIds.filter(x => !excl.includes(x));
          const ids = baseIds.includes(id) ? baseIds.filter(x => x !== id) : baseIds.concat(id);
          const extra = q.id === 'r_leave' ? { id: ids[0], ids } : { ids };
          if (q.id === 'o_line' && pruneRedundant()) {
            const opts = P().line_options || [];
            const gmNow = ids.some(x => isGmOpt(opts.find(o => o.id === x)));
            if (gmNow && !clean(a.wt)) {
              const bgOpt = ids.map(x => opts.find(o => o.id === x)).find(o => o && !isGmOpt(o) && o.id !== 'nd');
              if (bgOpt) extra.wt = bgOpt.label;
            }
          }
          setA(q.id, Object.assign({}, a, extra));
        }
      } else {
        const prev = A(q.id) || {};
        setA(q.id, { id, text: prev.id === id ? prev.text : undefined });
        if (['summary', 'picture', 'nod', 'number_can_do'].includes(qEff.type) && id === 'right' && autoAdv() && !arrowPick) return smoothNext(e);
        if (qEff.type === 'choice') {
          const opt = options(qEff).find(o => o.id === id);
          const holdForReach = q.id === 'o_together' && pruneRedundant() && id === 'together' && C.reach_asked();
          if (!holdForReach && ((autoAdv() && !arrowPick && opt && !opt.typein) || (main.querySelectorAll('[data-opt]').length === 1 && !main.querySelector('[data-typein]')))) return smoothNext(e);
        }
      }
      render();
    });
    main.querySelectorAll('[data-inline-reach]').forEach(e => e.onclick = () => {
      setA('o_reach', { id: e.dataset.inlineReach });
      if (autoAdv() && !arrowPick) return smoothNext(e);
      render();
    });
    main.querySelectorAll('[data-gm]').forEach(e => { e.oninput = () => {
      const a = Object.assign({}, A(q.id) || { ids: [] });
      a[e.dataset.gm] = e.value;
      setA(q.id, a);
    }; e.addEventListener('keydown', onEnterNext); });
    main.querySelectorAll('[data-typein]').forEach(e => { e.oninput = () => {
      const a = Object.assign({}, A(q.id) || {}), tid = e.dataset.typein;
      if (q.id === 'r_leave' && pruneRedundant()) {
        a.texts = Object.assign({}, a.texts || {}, { [tid]: e.value });
        const wUnit = a.weightUnit || '%';
        const parts = [];
        if (a.texts.weight && clean(a.texts.weight)) parts.push(clean(a.texts.weight) + (/[%g]$/i.test(clean(a.texts.weight)) ? '' : wUnit));
        if (a.texts.signs && clean(a.texts.signs)) parts.push(clean(a.texts.signs));
        a.text = parts.join('; ');
        setA(q.id, a);
      } else if (e.dataset.condIn && form() && Array.isArray(form().units) && form().units.length) {
        const fCond = form(), cUnit = a.condUnit || fCond.defUnit || fCond.units[0];
        a.condUnit = cUnit;
        a.rawVal = e.value;
        const cv = clean(e.value);
        a.text = cv ? (fCond.units.some(u => cv.toLowerCase().includes(u.toLowerCase())) ? cv : `${cv} ${cUnit}`) : '';
        setA(q.id, a);
        const pr = typeinProblem(qEff, a), nb = nextBtn(), mm = main.querySelector('#ti-msg');
        if (nb) nb.disabled = !!pr; if (mm) mm.textContent = pr;
      } else {
        a.text = e.value; setA(q.id, a);
        const pr = typeinProblem(qEff, a), nb = nextBtn(), mm = main.querySelector('#ti-msg');
        if (nb) nb.disabled = !!pr; if (mm) mm.textContent = pr;
      }
    }; e.addEventListener('keydown', onEnterNext); });
    main.querySelectorAll('[data-cond-unit]').forEach(e => e.onclick = () => {
      const fCond = form(); if (!fCond || !Array.isArray(fCond.units)) return;
      const a = Object.assign({}, A(q.id) || {});
      a.condUnit = e.dataset.condUnit;
      const cv = clean(a.rawVal != null ? a.rawVal : String(a.text || '').replace(new RegExp('\\s*(?:' + fCond.units.map(u => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\s*$', 'i'), ''));
      a.rawVal = cv;
      a.text = cv ? `${cv} ${a.condUnit}` : '';
      setA(q.id, a);
      render();
    });
    main.querySelectorAll('[data-leave-unit]').forEach(e => e.onclick = () => {
      const a = Object.assign({}, A(q.id) || {});
      a.weightUnit = e.dataset.leaveUnit;
      const wv = clean((a.texts && a.texts.weight) || String(a.text || '').replace(/\s*(%|g)\s*$/i, ''));
      a.texts = Object.assign({}, a.texts || {}, { weight: wv });
      const parts = [];
      if (wv) parts.push(wv + a.weightUnit);
      if (a.texts.signs && clean(a.texts.signs)) parts.push(clean(a.texts.signs));
      a.text = parts.join('; ');
      setA(q.id, a);
      render();
    });
    main.querySelectorAll('[data-typed]').forEach(e => { e.oninput = () => { const a = A(q.id) || { ids: [] }; a.text = e.value; setA(q.id, a); const nb = nextBtn(); if (nb) nb.disabled = !(a.ids.length || a.text); if (q.id === 'o_measures' && inlineUnits()) { const mu = main.querySelector('#o-typed-units'); if (mu) { mu.innerHTML = typedMeasUnitsHtml(); bindMeasUnits(mu); } } }; e.addEventListener('keydown', onEnterNext); });
    const t = main.querySelector('#t-in'); if (t) { t.oninput = () => {
      setA(q.id, t.value.trim() ? t.value : undefined);
      if (!t.value.trim()) delete st.answers[q.id];
      const nb = nextBtn(); if (nb) nb.disabled = !t.value.trim();
      const ndb = main.querySelector('[data-nd]'); if (ndb) ndb.classList.remove('on');
      if (q.id === 'o_given' && richGiven()) {
        const cw = main.querySelector('#o-contrast-wrap');
        if (cw) {
          const h = contrastHtml(t.value);
          cw.innerHTML = h;
          cw.hidden = !h;
          if (h) bindContrast(cw);
        }
      }
    }; t.addEventListener('keydown', onEnterNext); }
    const n = main.querySelector('#n-in'); if (n) { n.oninput = () => { const a = A(q.id) || {}; a.v = n.value; a.nd = false; const one = main.querySelectorAll('[data-unit]'); if (one.length === 1 && !a.unit) a.unit = one[0].dataset.unit; setA(q.id, a); const nb = nextBtn(); if (nb) nb.disabled = !(n.value && (a.unit || !one.length)); const ndb = main.querySelector('[data-nd]'); if (ndb) ndb.classList.remove('on'); }; n.addEventListener('keydown', onEnterNext); }
    wireSuggest(q);
    if (q.id === 'o_measures' && inlineUnits()) bindMeasUnits(main);
    bindContrast(main);
    const u = main.querySelector('#u-in'); if (u) { u.oninput = () => { const a = A(q.id) || {}; a.unit = u.value; setA(q.id, a); }; u.addEventListener('keydown', onEnterNext); }
    main.querySelectorAll('[data-unit]').forEach(e => e.onclick = () => { const a = A(q.id) || {}; a.unit = e.dataset.unit; setA(q.id, a); render(); });
    main.querySelectorAll('[data-nd]').forEach(e => { e.onclick = () => {
      if (q.id === 'o_about' && compactAbout()) {
        const a = Object.assign({}, A(q.id) || {});
        if (a.nd) { a.nd = false; } else { a.nd = true; a.n = ''; a.nf = ''; a.nm = ''; }
        setA(q.id, a); return render();
      }
      setA(q.id, q.type === 'text' && q.nd_text ? q.nd_text : { nd: true });
      if (autoAdv() && !arrowPick && !q.nd_show && (q.type === 'text' || q.type === 'number')) return smoothNext(e);
      render();
    }; });
    main.querySelectorAll('[data-f]').forEach(e => { e.oninput = () => {
      const a = A(q.id) || {};
      a[e.dataset.f] = e.value;
      if (q.id === 'o_about' && ['n', 'nf', 'nm'].includes(e.dataset.f)) a.nd = false;
      if ((e.dataset.f === 'nf' || e.dataset.f === 'nm') && (q.fields || []).some(x => x.id === 'n' && !ok(x.when))) a.n = String(a.nf || '').trim() && String(a.nm || '').trim() && num(a.nf) + num(a.nm) > 0 ? String(num(a.nf) + num(a.nm)) : '';
      setA(q.id, a);
      const sumEl = main.querySelector('#about-sum');
      if (sumEl) { const s = num(a.nf) + num(a.nm); sumEl.textContent = s > 0 ? `${s} in all` : ''; }
      const limEl = main.querySelector('#about-limit');
      if (limEl) limEl.hidden = !(num(a.n) > 0);
      const ndb = main.querySelector('[data-nd]'); if (ndb && q.id === 'o_about' && ['n', 'nf', 'nm'].includes(e.dataset.f)) ndb.classList.remove('on');
      if (q.id === 'o_about' && compactAbout()) {
        const nb = nextBtn(), hasBoth = !!main.querySelector('[data-f="nf"]') && !!main.querySelector('[data-f="nm"]');
        if (nb) nb.disabled = !(a.nd || (hasBoth ? (num(a.nf) > 0 && num(a.nm) > 0) : num(a.n) > 0));
      }
      const m = main.querySelector('.mini'); if (m && e.dataset.f === 'n') m.innerHTML = num(e.value) && num(e.value) <= 60 ? picture() : '';
      if (q.whole) { a.nd = false; setA(q.id, a); const ps = document.getElementById('place-say'); if (ps) ps.innerHTML = placeSay(q); const nb = nextBtn(); if (nb) nb.disabled = placeState(q) !== 'ok'; if (ndb) ndb.classList.remove('on'); }
    }; e.addEventListener('keydown', onEnterNext); });
    main.querySelectorAll('[data-about-limit]').forEach(e => e.onclick = () => {
      const v = e.dataset.aboutLimit;
      setA('o_limit', { id: v });
      if (num(about().n) >= (P().large_n || 200)) setA('o_limit_big', { id: v === 'all' ? 'plan' : v === 'more' ? 'max' : 'ns' });
      render();
    });
    main.querySelectorAll('[data-funit]').forEach(e => e.onclick = () => { const a = A(q.id) || {}; a[e.dataset.funit + '_unit'] = e.dataset.u; setA(q.id, a); render(); });
    main.querySelectorAll('[data-fpill]').forEach(e => e.onclick = () => { const a = A(q.id) || {}; a[e.dataset.fpill] = e.dataset.v; setA(q.id, a); render(); });
    main.querySelectorAll('[data-name]').forEach(e => { e.oninput = () => { const a = A(q.id) || { names: [] }; a.names[Number(e.dataset.name)] = e.value; a.none = false; a.later = false; setA(q.id, a); const nb = nextBtn(); if (nb) nb.disabled = !a.names.some(Boolean); }; e.addEventListener('keydown', onEnterNext); });
    main.querySelectorAll('[data-flag]').forEach(e => e.onclick = () => { const f = e.dataset.flag; setA(q.id, { names: [], none: f === 'none', later: f === 'later' }); if (autoAdv() && !arrowPick) return smoothNext(e); render(); });
    if (q.type === 'numbers') window.TrialNumbers.bind(() => A('numbers'), v => setA('numbers', v), v => outsideNumbers(v).problems);
  }
  function act(a, q) {
    if (a === 'moreunits') { st.moreUnits = true; return render(); }
    if (a === 'return') { const r = st.returnTo; st.returnTo = null; st.advice = null; st.history.push(st.at); return go(r); }
    if (a === 'seal') { $('#extra').innerHTML = '<div class="say soft">In the program, this fixes the plan with its date and fingerprint before any data are collected. In this trial nothing is sealed.</div>'; return; }
    if (a === 'next') {
      if (q && q.id === 'o_measures' && inlineUnits()) {
        measures(true).forEach((m, i) => { if (m.packUnit && !A('o_unit_' + i)) st.answers['o_unit_' + i] = { id: 'ok' }; });
        save();
      }
      if (q && q.type === 'stamp' && !A(q.id)) setA(q.id, { id: 'seen' });
      if (q && q.type === 'form' && !A(q.id)) setA(q.id, {});
      return next();
    }
    if (a === 'back') return back();
    if (a === 'skip') { delete st.answers[q.id]; return next(); }
    if (a === 'change' || a === 'nodchange') { if (q.change && a === 'nodchange') return goto(q.change); return changeList(); }
    if (a === 'rec') { st.rec[q.id] = true; save(); return render(); }
    if (a === 'info') {
      if (pruneRedundant() && typeof window !== 'undefined' && window.TallyQuestions && typeof window.TallyQuestions.expandGuide === 'function') {
        window.TallyQuestions.expandGuide();
        return;
      }
      const b = $('#ibox'), btn = document.querySelector('[data-act=info]'); if (b) { b.hidden = !b.hidden; if (btn) btn.setAttribute('aria-expanded', String(!b.hidden)); } return;
    }
    if (a === 'more') { const m = $('#moretext'); if (m) { m.hidden = !m.hidden; return; } if (typeof q.more !== 'string') return; $('#extra').innerHTML = `<div class="say soft">${esc(fill(q.more))}</div>`; return; }
    if (a === 'why') { $('#extra').innerHTML = `<div class="say soft">${esc(fill(ov(q).why || ''))}</div>`; return; }
    if (a === 'stop') { st.stopped = true; save(); return render(); }
    if (a === 'resume') { st.stopped = false; save(); return render(); }
    if (a === 'addname') { const v = A(q.id) || { names: [] }; v.names.push(''); setA(q.id, v); render(); const ns = document.querySelectorAll('[data-name]'); if (ns.length) ns[ns.length - 1].focus(); return; }
    if (a === 'openfile') return openFile();
    if (a === 'save') return saveResults();
    if (a === 'copyall') return copyAll();
    if (a === 'file1' || a === 'file2') return saveOutside(a === 'file1' ? 'one' : 'two');
    if (a === 'restart') { if (window.confirm(RESTART_ASK)) newRun({}); return; }
    if (a === 'advisor') {
      save();
      if (typeof window !== 'undefined' && window.TallyQuestions && typeof window.TallyQuestions.openAdvisorDialog === 'function') {
        window.TallyQuestions.openAdvisorDialog({ includeCurrent: true });
      }
      return;
    }
    if (a === 'buildpatch') {
      if (typeof window !== 'undefined' && window.TallyQuestions && typeof window.TallyQuestions.openFieldPatchBuilder === 'function') {
        const ms = measures().map(m => m.unit ? `${m.label} (${m.unit})` : m.label).join(', ');
        const W = P().words || {};
        window.TallyQuestions.openFieldPatchBuilder({ fromPlan: { name: P().name || '', subject: W.subject, subjects: W.subjects, holder: W.holder, holders: W.holders, place: W.place, places: W.places, measures: ms } });
      }
      return;
    }
    if (a === 'switch') return newRun({ pack: null });
  }
  // Starting again or changing the field keeps the participant code and every visit recorded so far, and starts a new
  // run: its own answers, comments and usability scale (the earlier scale is kept in st.susRuns for the results).
  const RESTART_ASK = 'Start the questions again from the beginning?\n\nYour participant code is kept, and everything so far stays in your results. The new run starts with blank answers.';
  function newRun(extra) {
    endVisit('other');
    const runs = (st.susRuns || []).concat(Object.keys(st.sus).length ? [{ run: st.run || 1, sus: st.sus, at: st.susAt }] : []);
    const notes = st.notes.general ? { general: st.notes.general } : {};
    Object.assign(st, { answers: {}, notes, history: [], rec: {}, returnTo: null, advice: null, moreUnits: false, stopped: false, at: 1, sus: {}, susAt: undefined, susRuns: runs, run: (st.run || 1) + 1 }, extra);
    beginVisit(); save(); render(); window.scrollTo(0, 0);
  }
  // ---------- the outside check (11 November 2026): the numbers screen and the two files ----------
  // Kept apart from the rest of the engine. choice.js picks the test, dummy.js makes the dataset, analyse.js runs
  // Tally's test on it and prompts.js writes the two files. Nothing here changes what is recorded.
  const clean = s => String(s == null ? '' : s).replace(/[\t\r\n\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 60);
  function outsideKind() { const m = mainMeasure(); if (!m) return 'number'; return m.kind === 'ask' ? kindAnswer() : m.kind; }
  function outsideNumbers(box) { return window.TrialNumbers.resolve(outsideKind() === 'ask' ? 'number' : outsideKind(), box === undefined ? A('numbers') : box, A); }
  function outsideSidesK(notInTurn) { // notInTurn: the sides if each had one thing only (guard 5)
    // job N: three or more in turn as well; job L: different amounts on purpose, or only some combinations of the second thing
    const am = (A('o_amounts') || {}).id, purpose = ok((scr('s_amount_who') || {}).when) && (A('s_amount_who') || {}).id === 'purpose';
    const mix = ok((scr('q_second_mix') || {}).when) && (A('q_second') || {}).id === 'yes' && (A('q_second_mix') || {}).id === 'no';
    return am === 'amounts' || am === 'others' || ((notInTurn || (A('o_cross') || {}).id !== 'both') && (purpose || mix)) ? 3 : 2;
  }
  // C32 (11 November 2026): what the answers say varies besides what is given, with every side at each level, so
  // that Tally can allow for it. Planned studies: Tally would arrange it so; done studies: only when the answer says
  // both were in every one. cant: recorded, but each level had one side only.
  // The column for the place: a place word that is already a column name (side, value, sex ...) gets " (place)" added
  // (security review, job D: a duplicate column broke the analysis or counted subjects as places).
  const TAKEN = ['id', 'side', 'sex', 'value', 'start', 'end', 'time', 'event', 'holder', 'second', 'level 1', 'level 2'];
  function placeCol() { const c = clean(P().words.place || 'place'), o = clean(P().words.origin || ''); return TAKEN.includes(c.toLowerCase()) || (o && c.toLowerCase() === o.toLowerCase()) ? c + ' (place)' : c; }
  function outsideBlocks() {
    const W = P().words, id = q => (ok((scr(q) || {}).when) ? (A(q) || {}).id : null), blocks = [], cant = [];
    const add = (yes, no, col, label, extra) => { if (yes) blocks.push({ col: clean(col), label: clean(label) }); else if (no) cant.push(Object.assign({ col: clean(col), label: clean(label) }, extra)); };
    // plan: "needs one of its own" is tied to one side unless the trialist took the way round it (x_ question: "We can do that")
    const own = (q, x) => id(q) === 'own' && id(x) !== 'fix', fixed = (q, x) => id(q) === 'own' && id(x) === 'fix';
    add(id('s_delivery') === 'more' || fixed('s_delivery', 'x_s_delivery') || id('s_delivery_done') === 'yes', own('s_delivery', 'x_s_delivery') || id('s_delivery_done') === 'no', 'delivery', 'the delivery');
    add(id('s_runs') === 'more' || fixed('s_runs', 'x_s_runs') || id('s_runs_done') === 'both', own('s_runs', 'x_s_runs') || id('s_runs_done') === 'split', 'repeat', 'the repeat of the experiment');
    { const rp = blocks.find(b => b.col === 'repeat'), rn = num((A('s_runs') || {}).text); if (rp && id('s_runs') === 'more' && rn >= 2) rp.levels = Math.min(6, Math.round(rn)); }   // the number of repeats typed (19 November 2026)
    add(id('s_start') === 'several' || fixed('s_start', 'x_s_start') || id('s_start_done') === 'yes', own('s_start', 'x_s_start') || id('s_start_done') === 'no', 'start day', 'the start day');
    add(id('s_place') === 'more' || fixed('s_place', 'x_s_place') || id('s_place_done') === 'yes', own('s_place', 'x_s_place') || id('s_place_done') === 'no', placeCol(), 'the ' + (W.place || 'place'), Object.assign({ kept: true }, placeLevels() ? { levels: placeLevels() } : {}));
    add(id('o_who') === 'part' || fixed('o_who', 'x_o_who') || id('s_meas_split') === 'yes', own('o_who', 'x_o_who') || id('s_meas_split') === 'no', 'measured by', 'the person measuring');
    add(id('s_mday') === 'several' || fixed('s_mday', 'x_s_mday') || id('s_mday_done') === 'yes', own('s_mday', 'x_s_mday') || id('s_mday_done') === 'no', 'measuring day', 'the measuring day');
    add(id('s_mplace') === 'more' || fixed('s_mplace', 'x_s_mplace') || id('s_mplace_done') === 'yes', own('s_mplace', 'x_s_mplace') || id('s_mplace_done') === 'no', 'measuring place', 'the measuring place');
    add(false, own('s_mtime', 'x_s_mtime') || id('s_mtime_done') === 'no', '', 'the time of day of measuring');
    add(false, own('s_lot', 'x_s_lot'), '', 'the lot of what is given', { nested: true });
    // job M, audit 18 (agreed): measured holder by holder, each holder on one side: the order goes with the side
    const mo = measuringOf(); add(false, mo.tiedOrder, '', mo.tiedLabel);
    // job W (lot rule, agreed): lots that go to different groups of subjects on one side are a hidden group there; not sure is taken the safer way
    const la = id('s_lot_all') || id('s_lot_all_done'); add(false, la === 'split' || la === 'ns', '', la === 'ns' ? 'the lot of what is given (who got which lot is not known)' : 'the lot of what is given (shared by some of them)');
    // job W (finding 7, two statisticians agreed, 12 November 2026): "Not sure" (finished) or "Not decided yet" (plan)
    // on a tie question is neither a block nor tied: the usual test, with the assumption stated and a caution
    const unsure = [];
    [['s_delivery', 'the delivery'], ['s_runs', 'the repeat of the experiment'], ['s_start', 'the start day'], ['s_place', 'the ' + clean(W.place || 'place')],
      ['o_who', 'the person measuring', 's_meas_split'], ['s_mday', 'the measuring day'], ['s_mplace', 'the measuring place'], ['s_mtime', 'the time of day of measuring']]
      .forEach(([q, label, done]) => { if (id(q) === 'nd') unsure.push({ label: clean(label), how: 'plan', screen: q }); else if (id(done || q + '_done') === 'ns') unsure.push({ label: clean(label), how: 'done', screen: done || q + '_done' }); });
    const al = ok((scr('q_allow') || {}).when) ? A('q_allow') : null;
    if (al && (al.ids || []).includes('origin') && W.origin && !parentOf()) blocks.push({ col: clean(W.origin), label: 'the ' + clean(W.origin) });
    // job L, audit item 10: age, or a typed thing, recorded for each one: as a number, a straight-line term; as one of a
    // few kinds, a block (2 levels, stated). Not recorded, or the same for all: no term, and the file says why.
    const covariates = [], covariatesNot = [], S1 = W.subject || 'subject', Sn = W.subjects || 'subjects';
    if (al && (al.ids || []).includes('age')) {
      const r = C.elig_age() ? 'set' : id('q_allow_age');
      if (r === 'rec') covariates.push({ col: 'age', label: 'age' });
      else if (r === 'same') covariatesNot.push(`Age: all the ${Sn} will be the same age, so it cannot differ between the sides and needs no term.`);
      else if (r === 'set') covariatesNot.push(`Age: only ${Sn} of a set age take part, so it needs no term.`);
      else covariatesNot.push(`Age: ${r === 'no' ? 'not written down' : 'whether it is written down is not decided'} for each ${S1}, so it cannot be allowed for; random allocation balances it on average. Writing down each one's age before they are allocated would let Tally allow for it.`);
    }
    const other = al ? clean(al.text) : '';
    if (other) {
      const r = id('q_allow_other');
      if (r === 'num') covariates.push({ col: 'other', label: other });
      else if (r === 'kinds') blocks.push({ col: 'other', label: other });
      else covariatesNot.push(`${other}: ${r === 'none' ? 'not recorded' : 'how it is recorded is not decided'} for each ${S1}, so it cannot be allowed for; random allocation balances it on average.`);
    }
    return { blocks, cant, covariates, covariatesNot, unsure };
  }
  // the number of versions of the second thing: 0 when not given, -1 when not decided
  function secondLevels() { const v = A('q_second_n'); if (!v) return 0; if (v.nd) return -1; const n = num(v.v); return n >= 1 ? Math.round(n) : 0; }
  // Job J (11 November 2026; choices by two independent subagents, pipeline/tally-v1/QUESTIONS.md).
  // The scale of the main result: logs only after "always above zero" and "none of these" (Statistics policy 9.2).
  function outsideScale() {
    const m = mainMeasure();
    if (m && !m.typed && P() && KNOWN_SCALE_RAW.has(P().id + ':' + m.id) && !A('q_zero')) return 'raw';
    if (!ok((scr('q_zero') || {}).when)) return undefined;
    const z = (A('q_zero') || {}).id, w = (A('q_zero_what') || {}).id;
    if (z === 'yes') return 'raw'; if (z !== 'no') return z ? 'ns' : undefined;
    return w === 'neither' ? 'log' : w ? 'raw' : 'ns';
  }
  // Repeat readings at one go of the main result: how many, and how many must work (r_minread).
  function outsideReps() {
    if ((shownA('s_repeat_any') || {}).id !== 'yes') return null;
    const wh = scr('s_repeat_which'), m = mainMeasure();
    if (wh && ok(wh.when) && !((A('s_repeat_which') || {}).ids || []).includes(m && m.id)) return null;
    if (!(wh && ok(wh.when)) && m && !m.sample) return null; // fix 11: only a measure from a sample is read more than once
    const nId = (A('s_repeat_n') || {}).id, n = { two: 2, three: 3, more: 4 }[nId] || 2, o = { n };
    if (nId === 'more') o.nAssumed = 'How many readings at one go: "more"; 4 used.';
    else if (!nId || nId === 'nd') o.nAssumed = 'How many readings at one go: not decided; 2 used.';
    const mId = (A('r_minread') || {}).id;
    o.min = { one: 1, two: 2, all: n }[mId] || Math.min(2, n);
    if (!mId || mId === 'nd') o.minAssumed = `How many repeat readings are enough: not decided; at least ${o.min} of ${n} used (the default of Statistics policy 5.2, 2 of 3).`;
    return o;
  }
  // Readings over time for one rate per subject: evenly spaced over the study, at most 20 (both reviewers).
  function slopeTimes() {
    const w = (A('o_when') || {}).id, le = A('o_length'), days = le && num(le.v) && pick(DAYS, le.unit) ? num(le.v) * pick(DAYS, le.unit) : 0;
    const step = pick({ daily: 1, weekly: 7, logged: 1 }, w);
    if (step && days >= step) {
      const unit = step === 7 ? 'weeks' : 'days', last = Math.floor(days / step), m = Math.min(20, last + 1);
      const times = Array.from({ length: m }, (_, i) => Math.round(i * last / (m - 1)));
      return { times, unit, note: `${m} readings ${w === 'logged' ? '(the machine log reduced to one value a day) ' : ''}at ${unit} ${times.join(', ')}${last + 1 > 20 ? ' (at most 20 are simulated, spread evenly)' : ''}.` };
    }
    if (days > 0) { const L = num(le.v), times = [0, 1, 2, 3, 4].map(i => Number((i * L / 4).toPrecision(4))); return { times, unit: le.unit, note: `When the readings are taken: ${w === 'set' ? 'at set times' : 'not decided'}; 5 readings evenly over the ${L} ${le.unit} used.` }; }
    return { times: [0, 1, 2, 3, 4], unit: 'weeks', note: 'How long the study runs, or when the readings are taken: not given; 5 readings a week apart used.' };
  }
  /* Several results (audit item 4, 11 November 2026). The main result first; with "I need more than one of them"
     every ticked measure is a main result, otherwise the others are shown as well (secondary). In the dataset and
     the files each has a neutral code (result 1, result 2, also 1, ...); the names appear only inside a fence.
     A typed measure other than the main one has no kind asked: a number is used, and file 2 says so. */
  function severalInfo() {
    const ms = measures(), m = mainMeasure(); if (!m || ms.length < 2) return null;
    const sev = ok(scr('q_main').when) && (A('q_main') || {}).id === 'several';
    const rest = ms.filter(x => x.id !== m.id), kindOf = x => (x.kind === 'ask' ? 'number' : x.kind);
    const items = [{ label: 'result 1', name: m.label, kind: outsideKind(), role: 'main' }];
    let r = 1, a = 0;
    rest.forEach(x => items.push(sev ? { label: 'result ' + (++r), name: x.label, kind: kindOf(x), role: 'main', typedKind: x.kind === 'ask', allReach: allReach(x) } : { label: 'also ' + (++a), name: x.label, kind: kindOf(x), role: 'secondary', typedKind: x.kind === 'ask', allReach: allReach(x) }));
    const both = (A('q_both') || {}).id;
    return { rule: sev ? (both === 'all' ? 'all' : both === 'one' ? 'one' : 'ns') : 'one', items };
  }
  // both sexes are in every place, so when the places are the unit the sexes are not kept apart between units
  function placeAreUnit() { const l = placeLevels(); return !!l && Math.min(...l) >= 2; }
  /* plan-novice l4l: the amounts typed on o_amounts, as numbers, or null, by the same rule as outsideFacts' amountLevels (job dose-route),
     for the condition amounts_numbers (q_trend). Only while o_amounts is on the path. */
  /* l4m: the {subjects} without {given} really get none of it (so they sit at 0 on a line or a curve over the amounts): o_usual answered with
     the carrier or the same without it, nothing, or a look-alike with none in it. "Something else" (typed), "Don't know yet", the usual
     treatment or diet (which may be something else), or a replacement (o_usual_replace) are not none. */
  function noneSide() {
    const ct = (A('o_contrast') || {}).id;
    if (ct === 'level' || ct === 'remove') return false;
    const q = scr('o_usual'), u = A('o_usual');
    if (!q || !ok(q.when) || !u) return false;
    const o = options(q).find(x => x.id === u.id);
    if (!o || o.typein || /don.t know/i.test(o.label)) return false;
    return o.id === 'veh' || /\b(nothing|without|none|only|placebo|dummy|looks the same|looks and tastes|blank|saline|carrier|untreated|targets nothing)\b/i.test(o.label);
  }
  function amountNums() {
    if (!ok((scr('o_amounts') || {}).when) || (A('o_amounts') || {}).id !== 'amounts' || slot('amount_word') === 'level') return null;
    return window.TrialChoice.amountLevels((A('o_amounts') || {}).text, slot('amount_word') !== 'amount');
  }
  function outsideFacts() {
    const d = design(), k = outsideSidesK(), H = d.H || 0, ob = outsideBlocks();
    // only answers to screens still on the path (job W, finding 6: going back does not clear later answers)
    const cur = q => (ok((scr(q) || {}).when) ? (A(q) || {}).id : undefined);
    const am0 = cur('o_amounts'), purpose = ok((scr('s_amount_who') || {}).when) && (A('s_amount_who') || {}).id === 'purpose' && am0 !== 'others';
    return Object.assign({ differs: (A('o_differs') || {}).id, kind: outsideKind(), allReach: allReach(mainMeasure()), cross: cur('o_cross'), again: cur('o_again'), recognisable: cur('o_recognise'), amounts: purpose ? 'amounts' : am0, noneSide: noneSide(), amountLevels: am0 === 'amounts' && slot('amount_word') !== 'level' ? window.TrialChoice.amountLevels((A('o_amounts') || {}).text, slot('amount_word') !== 'amount') : null /* job dose-route: the amounts typed, as numbers, or null; never the levels of a gas, a setting or a procedure (a temperature or a pH has no true zero), and where the screen says version only with a unit */, trend: cur('q_trend'), sexQ: cur('q_sex'), second: cur('q_second'),
      when: cur('o_when'), checks: cur('o_when_event'), endLen: cur('o_length_event'), course: cur('q_course') || (cur('o_when') === 'startend' ? 'last' : undefined), unsure: ob.unsure, holders: { shared: !!d.unitsShared, alone: !d.grouped || (!d.Hassumed && d.n > 0 && d.H >= d.n), H, perSide: Math.floor(H / k), assumed: !!d.Hassumed, nUnknown: !d.n, per: d.n && H ? Math.max(1, Math.round(d.n / H)) : (P().default_per_holder || 4) },
      words: Object.assign({ measure: slot('measure') }, P().words), positive: true, sexApart: !!P().features.sexes_apart && !placeAreUnit(), blocks: ob.blocks, tied: ob.cant, several: severalInfo(), obs: (A('o_differs') || {}).id === 'no' ? obsFacts() : null,
      sexesBoth: (d.nf > 0 && d.nm > 0) || (A('o_sex') || {}).id === 'both', scale: outsideScale(), exposure: ok((scr('q_exposure') || {}).when) ? (A('q_exposure') || {}).id : undefined, reps: outsideReps(), order: orderId(),
      lines: lineCase() && differs() ? { count: 1 + controlNames().length, q: 'yes', named: true, each: crossLine(), names: [lineName()].concat(controlNames()) } : { count: lineCount(), q: ok((scr('q_line') || {}).when) ? (A('q_line') || {}).id || 'ns' : null }, covariates: ob.covariates, covariatesNot: ob.covariatesNot,
      secondInfo: { name: clean((A('q_second') || {}).text), levels: secondLevels(), crossed: (A('q_second_mix') || {}).id || 'nd' }, unsureOk: FLOW.filter(q => q.unsure_ok).map(q => q.base || q.id), open: openRequired(null, true).map(q => ({ screen: q.base || q.id, what: fill(ov(q).text) })), amountWho: ok((scr('s_amount_who') || {}).when) ? (A('s_amount_who') || {}).id || 'nd' : null }, d.placeLv ? {} : outsideUnit(d, k));
  }
  // Job K: the facts of a study where nothing is given on purpose (observed.js, choose()).
  function obsFacts() {
    const r = obsRoute(), m = mainMeasure(), pm = pairMeasure(), d = design(), W = P().words;
    const k = outsideKind(), kind = k === 'ask' ? 'number' : k, k2 = pm ? kindOf(pm) : null;
    const o = { route: r.route, kind, rate: !!r.rate, labelA: m ? m.label : '', labelB: pm ? pm.label : '', kind2: k2 === 'ask' ? 'number' : k2, kind2Assumed: k2 === 'ask',
      holders: { grouped: !!d.grouped && !!W.holder, H: d.H || 0, per: d.n && d.H ? Math.max(1, Math.round(d.n / d.H)) : (P().default_per_holder || 4), assumed: !!d.Hassumed } };
    if (pm) o.sameNs = !!r.sameNs;
    /* plan-novice l4l: one more thing written down as a number for each, to allow for (n_allow): choice.js gives the partial correlation */
    if (r.route === 'relate' && ok((scr('n_allow') || {}).when) && (A('n_allow') || {}).id === 'one') o.allow = clean((A('n_allow') || {}).text);
    if (r.route === 'fixed') { const v = window.TrialNumbers.read((A('n_fixed') || {}).text); o.fixed = v.v == null || v.bad ? null : v.v; }
    if (r.route === 'share') { const sh = window.TrialObserved.parseShare((A('n_share') || {}).text); o.share = Object.assign({}, sh, { swap: ok(scr('n_share_nod').when) && (A('n_share_nod') || {}).id === 'swap', nodNs: ok(scr('n_share_nod').when) && (A('n_share_nod') || {}).id === 'ns' }); }
    if (r.route === 'groups') {
      if (r.aim === 'lines') o.groups = { labels: lineCase() ? [lineName()].concat(controlNames()) : lineNames(), by: 'line', mixed: false };
      else if (r.aim === 'sex') o.groups = { labels: ['female', 'male'], by: 'sex', mixed: !P().features.sexes_apart };
      else { const t = String(((A('n_groups') || {}).text) || ''); o.groups = { labels: t.split(/,| and /).map(x => clean(x)).filter(Boolean), by: 'other', mixed: true }; }
    }
    return o;
  }
  // Audit items 2 and 3: the facts for choice.js when a litter, a father, a pool or a whole holder counts as one.
  function outsideUnit(d, k) {
    const u = d.unit, W = P().words, out = { unitAssumed: [], unitCautions: [] };
    const parNd = (shownA('s_parent') || {}).id === 'nd', gm = wholeOf();
    if (parNd) out.unitAssumed.push(`Whether the ${W.subjects} get it themselves or a parent does: not decided; taken as themselves. If a parent gets it, each ${W.origin || 'litter'} counts as one and the study has far fewer ${W.origins || 'litters'} than ${W.subjects}${d.unit ? '' : ' (see the power)'}.`);
    if ((shownA('s_pool_any') || {}).id === 'ns') out.unitAssumed.push(`Whether any reading is pooled: not sure; taken as none. If readings are pooled, each pool counts as one and the study has fewer pools than the ${W.subjects} stated here.`);
    // Guard 5 (19 November 2026; QUESTIONS.md "guard 5", two independent subagents agreed): unitOf() gives no unit for
    // a design given in turn (d.unit feeds the power, the words and the made-up data, which stay as they are), so the
    // facts carried no rowUnit and choice.js could not refuse a pooled yes or no, category or repeatable time given in
    // turn. For the facts only: a pooled reading given in turn carries rowUnit.pooled, as the chooser grid assumes.
    // Readings for a whole holder or a litter without pooling carry none (the holder or litter is the unit in turn).
    if (d.cross && !u) {
      const c = unitOf({ n: d.n, sides: d.sides, H: d.H, Hassumed: d.Hassumed, grouped: d.grouped, unitsShared: d.unitsShared, cross: false });
      const pooled = c && (c.kind === 'pool' || c.kind === 'poolheld' || (c.kind === 'parent' && c.pool));
      // perSide: the pools on each side if each had one thing only (the sides that design would have) (Fable review: with 0, the "different ones on each
      // side" answer dropped out of the blocker list, as that retry then had fewer than 2 pools a side)
      if (pooled) out.rowUnit = { kind: c.kind, one: c.one, many: c.many, perSide: Math.floor(c.U / outsideSidesK(true)), label: 'one value per pool', pooled: true, mixedSex: false, m: c.mUnknown ? 0 : c.m || 0, U: c.U, inTurn: true };
      return out;
    }
    if (!u) return out;
    const per = Math.floor(u.U / k), g = clean(slot('given')) || 'what was given';
    if (u.kind === 'parent') {
      const pw = PARENT_WORDS[u.par];
      out.unitNote = `The ${W.subjects} measured do not get ${g} themselves: ${u.par === 'father' ? 'their father does' : u.par === 'both' ? 'both their parents do' : 'their mother does'}. Every ${W.subject} of one ${u.par === 'father' ? 'father' : u.one} shares that treatment${u.par === 'father' ? '' : ' and the same womb or clutch'}, so the ${u.one} is what was given ${g}, and each ${u.one} counts as one; the ${W.subjects} in it are not separate units (Lazic and Essioux 2013, BMC Neurosci 14:37: "the sample size is the number of litters"; Holson and Pearce 1992, Neurotoxicol Teratol 14:221).`;
      if (u.assumed) out.unitAssumed.push(`How many ${pw[1]} get it: not given; about ${u.per} ${W.subjects} measured from each ${u.one} used (${P().default_per_origin || 4}, a default of this tester with no measured source), the same number on each side.`);
      else out.unitAssumed.push(`How many ${pw[1]} go without: not asked; the same number as get it (${per} on each side).`);
      if (u.par === 'father') out.unitAssumed.push(`Each father sires one litter. If a father sires several, his value should be the mean of his litters' means, so that a large litter does not count for more.`);
      out.unitCautions.push(`Each ${u.one} is taken to be kept apart from the others, or with its own ${W.holders || 'holders'} only. ${cap(W.holders || 'holders')} that mix ${u.many} of one side make those ${u.many} alike, and the test then finds differences too often; ${W.holders || 'holders'} that mix the sides make the comparison unfair. ${cap(u.many)} moved to a foster mother (cross-fostering) need a model with both the birth ${u.one} and the foster mother, which Tally does not have.`);
      if (shownA('o_when') && ['startend', 'daily', 'weekly', 'logged', 'set'].includes((A('o_when') || {}).id)) out.unitCautions.push(`The start reading is taken to come before anything was given. When the ${u.par === 'father' ? 'father' : 'mother'} was given it before the ${W.subjects} were born, their first reading already follows it, and allowing for it can take away part of the effect. The simulated data also take the difference between ${u.many} to last from start to end.`);
      if (u.whole) out.unitCautions.push(`${cap(slot('measure'))} is taken for a whole ${W.holder}: each ${W.holder} is taken to hold one ${u.one}, so one reading for each ${u.one}.`);
      if (u.pool) out.unitAssumed.push(`The pooled readings: each pool holds ${W.subjects} of one ${u.one} and one sex only; ${u.rows} pooled reading${u.rows > 1 ? 's' : ''} from each ${u.one}${(shownA('s_pool_per') || {}).nd || !shownA('s_pool_per') ? ' (not given, so 1)' : ''}.`);
      if (u.rows > 1) return Object.assign(out, { sexApart: false, holders: { shared: true, H: u.U, perSide: per, assumed: false, per: u.rows }, words: Object.assign({}, W, { holder: u.one, holders: u.many }) });
      return Object.assign(out, { sexApart: false, holders: { shared: false }, rowUnit: { kind: 'parent', one: u.one, many: u.many, perSide: per, label: 'C38', mixedSex: true, pooled: !!u.pool } });
    }
    if (u.kind === 'whole') {
      out.unitNote = `${cap(slot('measure'))} is taken for each whole ${W.holder}, not for each ${W.subject}, so there is one reading for each ${W.holder} and each ${W.holder} counts as one (coverage row 43). Every ${W.subject} in ${aan(W.holder)} ${W.holder} must then be on the same side.`;
      if (u.ns) out.unitAssumed.push(`Whether ${slot('measure')} is taken for each ${W.subject} or for the whole ${W.holder}: not sure; taken as the whole ${W.holder} (the safer way: fewer ${W.holders} than ${W.subjects}). If it is taken for each ${W.subject}, see the power.`);
      if (u.assumed) out.unitAssumed.push(`How many ${W.holders}: not given; about ${u.per} ${W.subjects} to ${aan(W.holder)} ${W.holder} used.`);
      return Object.assign(out, { holders: { shared: false }, rowUnit: { kind: 'whole', one: W.holder, many: W.holders, perSide: per, label: 'C43', coverage: 'C43', mixedSex: !P().features.sexes_apart } });
    }
    if (u.kind === 'poolheld') {
      out.unitNote = `Readings are pooled inside each ${W.holder}${u.m ? `, ${u.m} ${W.subjects} to a pool` : ''}, and the ${W.subjects} in ${aan(W.holder)} ${W.holder} share ${g}, so the ${W.holder} still counts as one: its value is the mean of its pooled readings.`;
      if (!u.m) out.unitAssumed.push(`How many ${W.subjects} go into one pooled reading: not decided; it does not change the number of ${W.holders}, which count.`);
      out.unitAssumed.push(`Pooled readings from each ${W.holder}: ${u.rows}${(shownA('s_pool_per') || {}).nd || !shownA('s_pool_per') ? ' (not given, so 1)' : ''}. Each pool holds ${W.subjects} of one ${W.holder} and one sex only.`);
      return Object.assign(out, u.rows > 1 ? { holders: { shared: true, H: u.U, perSide: per, assumed: !!u.assumed, per: u.rows } } : { holders: { shared: false }, rowUnit: { kind: 'poolheld', one: W.holder, many: W.holders, perSide: per, label: 'C38', mixedSex: !P().features.sexes_apart, pooled: true } });
    }
    // the pool is the unit
    out.unitNote = `Each reading is from ${u.m} ${W.subjects} put together, so there is one reading for each pool and each pool counts as one: the ${W.subjects} in it are not separate units. Each ${W.subject} is in one pool only, and a pool holds ${W.subjects} of one side and one sex${u.over ? ` (and, here, of one ${u.over})` : ''}.`;
    if (u.mUnknown) out.unitAssumed.push(`How many ${W.subjects} go into one pooled reading: not decided; ${POOL_GUESS} used for the simulated data only. It sets the number of units, so no power is given for the study as planned; see the power for pools of 2, 3 and 5.`);
    const left = d.n - u.U * u.m; if (left > 0) out.unitAssumed.push(`${left} ${left === 1 ? W.subject : W.subjects} left over after making whole pools ${left === 1 ? 'is' : 'are'} not used.`);
    if (u.over && u.over !== W.holder) out.unitCautions.push(`A pool takes whole ${W.origins || 'litters'} here, so it is the unit; ${aan(W.origin || 'litter')} ${W.origin || 'litter'} split between pools would make those pools alike, which the test does not allow for.`);
    else if (u.over) out.unitCautions.push(`The ${W.subjects} of one ${W.holder} are alike; a pool that takes part of one ${W.holder} and part of another is tied to both, which the test does not allow for. Pools that each take whole ${W.holders} avoid it.`);
    out.unitCautions.push('A pooled reading averages the differences between the subjects in it, not the error of measuring: pooling more subjects narrows the spread only so far (Kendziorski and others 2005, PNAS 102:4252).');
    return Object.assign(out, { holders: { shared: false }, rowUnit: { kind: 'pool', one: 'pool', many: 'pools', perSide: per, label: 'one value per pool', pooled: true, mixedSex: false, m: u.m || 0, U: u.U } });
  }
  // Build job F (12 November 2026): how the study is run, as answered: an early look, losses and exclusions, how the
  // sides were formed and who knew (audit items 7, 8 and 9). Only the answers to screens that were shown; conduct.js
  // says what each changes. Typed text is never passed on, only the number of losses read from it.
  function conductFacts() {
    const id = q => (ok((scr(q) || {}).when) ? (A(q) || {}).id || null : null);
    const typed = q => (ok((scr(q) || {}).when) ? String((A(q) || {}).text || '') : '');
    return window.TrialConduct.facts({ plan: !finished(), interim: id('s_interim'), interimWhat: id('s_interim_what'),
      drop: id('s_drop'), dropText: typed('s_drop'), linked: id('r_missing'), otherExcl: ok((scr('r_other_excl') || {}).when) && A('r_other_excl') ? (C.excl_any() ? 'yes' : 'no') : null, exclLink: id('r_excl_link'),
      removedData: id('r_removed_data'), stop: id('r_stop'), pick: id('r_pick'), pickDone: id('r_pick_done'), order: orderId() || null,
      conceal: id('r_conceal') || id('r_conceal_done'), codes: id('r_codes') || id('r_codes_done'), analyst: id('r_analyst'),
      carers: id('r_carers') || id('r_carers_done'), aware: id('r_aware'), chosen: id('o_chosen'), cross: (A('o_cross') || {}).id === 'both',
      people: !!P().features.consent, words: P().words });
  }
  function numbersScreen() { const m = mainMeasure() || {}; return window.TrialNumbers.screen({ kind: outsideKind(), box: A('numbers'), unit: m.unit, measure: slot('measure'), given: slot('given'), on: SES.settings.numbers !== 'off', canBack: canBack(), problems: outsideNumbers().problems, sexAsk: sexAsk() }, esc); }
  // job 2c: the question on one sex varying more is asked when the made-up data have a sex column (and no crossover)
  function sexAsk() { try { const s = outsideContext().sim.spec; return !!(s.sexes && !s.cross && !s.slope && (s.kind === 'number' || s.kind === 'score')); } catch (e) { console.warn('sexAsk:', e); return false; } }
  function outsideContext() {
    const hid = q => (scr(q) && ok(scr(q).when) ? (A(q) || {}).id : null);
    const ch = window.TrialChoice.choose(outsideFacts()), d = design(), m = mainMeasure() || { label: 'the main result', id: 'none' };
    const nums = outsideNumbers(SES.settings.numbers === 'off' ? {} : undefined), u = nums.used, notes = [];
    if (ch.observed && (ch.route !== 'groups' || ch.mixed)) return obsContext(ch, d, m, nums);
    const kind = nums.kind, k = ch.unsupported && !ch.k ? ((A('o_differs') || {}).id === 'yes' ? 2 : 1) : (ch.k || 2), xid = ok((scr('o_cross') || {}).when) ? (A('o_cross') || {}).id : undefined;   // on the path only, as facts.cross
    // B3: a before and after study ('before') and matched partners ('matched') are laid out as a crossover is, one row per
    // one (or per matched pair or set) and a column per condition, which pairedValues reads; 'before' in one fixed order
    const cross = ['both', 'before', 'matched'].includes(xid), fixed = xid === 'before' || xid === 'matched' ? xid : null;
    const given = clean(slot('given')) || 'given', other = clean(slot('other_name')) || 'not given', am = (A('o_amounts') || {}).id;
    const mixOnly = k === 3 && ch.factors === 'one' && (A('q_second') || {}).id === 'yes' && (A('q_second_mix') || {}).id === 'no';
    let sides = ch.observed && ch.groupNames ? ch.groupNames.slice(0, k) : k === 1 ? ['all'] : k === 3 ? (mixOnly ? [other, given, given + ' with ' + (clean(slot('second')) || 'the other thing')] : am === 'others' ? [other, given, 'the other thing'] : typedVersions() ? [other].concat(typedVersions()) : [other, given + ', lower amount', given + ', higher amount']) : [other, given];
    // In the files and the dataset the sides carry neutral codes; the typed names appear only inside a fenced block.
    const sideNames = k === 1 ? [] : sides.map((s, i) => ['side ' + 'ABC'[i], s]);
    if (k > 1) sides = sideNames.map(x => x[0]);
    const sign = (A('q_dir') || {}).id === 'down' ? -1 : 1, sm = (u.smallest || 0) * sign;
    // Job J: on the log scale the typical value is the geometric mean, the spread the SD of the logs, and the smallest
    // difference a log ratio, ln((typical + smallest) / typical), the cautious direction (both reviewers). One rate per
    // subject: the smallest difference spread over the study, per unit of time.
    let lg = !!ch.log && kind === 'number', sdUse = u.sd, sm1 = sm;
    if (lg && !(u.typical > 0)) { lg = false; notes.push('The typical value is not above zero, so the simulated data cannot be on the log scale; they are made as they are.'); }
    if (lg) {
      sdUse = u.lowest > 0 && u.highest > u.lowest ? (Math.log(u.highest) - Math.log(u.lowest)) / 4 : Math.sqrt(Math.log(1 + (u.sd / u.typical) ** 2));
      sm1 = sign * Math.log((u.typical + (u.smallest || 0)) / u.typical);
      notes.push(`On the log scale: the typical value ${u.typical} taken as the geometric mean; the SD of the natural-log values ${Number(sdUse.toPrecision(4))}, ${u.lowest > 0 && u.highest > u.lowest ? `(ln ${u.highest} - ln ${u.lowest}) / 4` : `from the SD ${Number(u.sd.toPrecision(4))} as the square root of ln(1 + (SD / typical) squared) (approximate: the formula wants the arithmetic mean, and the typical value is taken as the geometric mean)`}; the smallest difference ${u.smallest} as the ratio (typical + smallest) / typical = ${Number(Math.exp(Math.abs(sm1)).toPrecision(4))}${sign < 0 ? ', downwards' : ''}.`);
    }
    const slT = ch.slope ? slopeTimes() : null;
    if (slT) { const T = slT.times[slT.times.length - 1] - slT.times[0]; sm1 = sm1 / T; notes.push(slT.note, `The smallest difference in rate: the smallest difference${lg ? ' (as a log ratio)' : ''} over the ${T} ${slT.unit} from the first reading to the last, ${Number(sm1.toPrecision(4))} per ${slT.unit.replace(/s$/, '')}.`); }
    // three sides: each side with what is given at the smallest difference that matters (both reviewers, 11 November
    // 2026: power is planned at that difference for every planned comparison, Statistics policy 3.2)
    const effects = k === 3 ? [0, sm1, sm1] : k === 2 ? [0, sm1] : [0];
    let n = d.n; if (!n) { n = 8 * k; notes.push(`How many: not given; ${8} on each side used (illustrative).`); }
    let sizes = cross ? [fixed === 'matched' ? Math.floor(n / k) : n] : ch.observed && ch.groupNames && ch.groupNames[0] === 'female' && d.nf > 0 && d.nm > 0 ? [d.nf, d.nm] : k === 2 ? [n - (d.nGiven || Math.floor(n / 2)), d.nGiven || Math.floor(n / 2)] : Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
    let holders = null, per = 0;
    const def = window.TrialNumbers.defaults(st.pack, m.id);
    const U = d.unit && !cross && !ch.describe ? d.unit : null, UW = P().words;
    let holderCol = 'holder', holderPrefix = 'H', idPrefix = 'S', icc = def.icc, iccRange = def.iccRange;
    // several places on each side, the place the unit (job D, 12 November 2026): the places are the holders of the made-up data
    const placeUnit = !!(ch.summary && ch.unitCol && d.placeLv && k === 2);
    if (placeUnit) { const pn = d.placeLv[0] + d.placeLv[1]; per = Math.max(1, Math.floor(n / pn)); holders = d.placeLv.slice(); if (n % pn && n > pn) notes.push(`${n % pn} of the ${n} do not fit evenly into the ${pn} groups and are left out of the simulated data.`); if (n < pn) notes.push(`Fewer subjects (${n}) than groups (${pn}): one in each group used.`); }
    else if (U && U.rows > 1) {
      // a litter (or father) with several readings, or a holder with several pooled readings: the unit is the holder of the dataset
      holders = sides.map(() => Math.floor(U.U / k)); per = U.rows;
      if (U.kind === 'parent') { holderCol = clean(U.one); holderPrefix = U.par === 'father' ? 'F' : 'L'; icc = LITTER_ICC; iccRange = LITTER_RANGE; if (ch.summary) ch.unitCol = holderCol; (ch.family ? ch.family.items : []).forEach(it => { if (it.choice && it.choice.summary) it.choice.unitCol = holderCol; }); }
      if (U.U % k) notes.push(`${U.U % k} of the ${U.U} ${U.many} do not fit evenly on the sides and are left out of the simulated data.`);
      notes.push(U.kind === 'parent' ? (U.pool ? `Each row is one pooled reading; each ${U.one} gives ${U.rows}.` : `Each row is one ${UW.subject}; the column ${holderCol} says which ${U.one} it comes from.`) : `Each row is one pooled reading; each ${UW.holder} gives ${U.rows}.`);
    } else if (U && U.kind === 'pool' && ch.poolShare) {
      // a yes or no scored for each subject inside its pool (19 November 2026, Daniel's climbing assay): one row per subject, the pool its holder
      holders = sides.map(() => Math.floor(U.U / k)); per = U.m || 2; holderCol = 'pool'; holderPrefix = 'P';
      notes.push(`Each row is one ${UW.subject}, scored on its own inside its pool of ${per}; the column pool says which pool it is in. Each pool counts as one: its value is the share of its ${UW.subjects} with a yes, or the mean of a number.`);
    } else if (U) {
      // one reading for each unit: a row of the dataset is a pool, a whole holder, or a litter
      sizes = sides.map(() => Math.floor(U.U / k));
      idPrefix = U.kind === 'pool' ? 'P' : U.kind === 'parent' ? (U.par === 'father' ? 'F' : 'L') : 'H';
      if (U.kind === 'parent') { icc = LITTER_ICC; iccRange = LITTER_RANGE; }
      notes.push(U.kind === 'pool' ? `Each row is one pooled reading of ${U.m} ${UW.subjects}${U.mUnknown ? ` (${POOL_GUESS}: the pool size is not decided, so this is illustrative)` : ''}; a pooled reading has no values for single ${UW.subjects}. The SD stated is taken as that of the pooled readings.` : U.kind === 'whole' ? `Each row is one reading for a whole ${UW.holder}; there are no readings for single ${UW.subjects}. The SD stated is taken as that of these readings.` : `Each row is one reading for a whole ${U.one}.`);
    } else if (ch.summary || ch.cluster) { const H = d.H || Math.ceil(n / 4); per = Math.max(1, Math.round(n / H)); holders = cross ? [fixed === 'matched' ? Math.floor(H / k) : H] : sides.map(() => Math.floor(H / k)); if (H % k && !cross) notes.push(`${H % k} of the ${H} holders do not fit evenly on the sides and are left out of the simulated data.`); }
    const total = holders ? holders.reduce((a, b) => a + b, 0) * per : sizes.reduce((a, b) => a + b, 0);
    if (total > 2000) { const f = 2000 / total; sizes = sizes.map(x => Math.max(2, Math.floor(x * f))); if (holders) holders = holders.map(x => Math.max(2, Math.floor(x * f))); notes.push(`The simulated data are cut to about 2,000 rows (the study has ${total}).`); }
    const onPath = q => (ok((scr(q) || {}).when) ? (A(q) || {}).id : undefined);
    const sexQ = ch.f2 === 'sex' || (onPath('q_sex') === 'yes' && !cross && !ch.f2), second = ch.f2 === 'second' || ch.f2 === 'strain';
    // job L: the second thing has its levels; the strain asked about is a second thing in a column of its own
    const f2col = ch.f2 === 'strain' ? 'strain' : sexQ ? 'sex' : 'second', f2n = ch.f2levels >= 2 ? ch.f2levels : 2;
    // C32: the made-up data give sex, and each block allowed for, a real effect, so that ignoring it and allowing for
    // it give different answers. The sizes are defaults of this tester, not the trialist's, and are stated in file 2.
    const usesSex = !cross && (ch.sexWithin || (ch.blocks || []).some(b => b.col === 'sex')), bl = (ch.blocks || []).filter(b => b.col !== 'sex' && !b.covariate), cvs = ch.id === 'additive' ? (ch.blocks || []).filter(b => b.covariate) : [];
    const hasSex = (d.nf > 0 && d.nm > 0) || sexQ || usesSex, fxKind = ['number', 'count', 'score', 'yesno', 'time', 'category'].includes(kind) && !cross;
    const spec = { kind: ['number', 'count', 'score', 'yesno', 'category', 'time'].includes(kind) ? kind : 'number', sides, effects, sizes, holders, per, sexes: hasSex, sexesApart: !!P().features.sexes_apart && !!holders && !(U && U.kind === 'parent') && !placeUnit, holderMany: U && U.rows > 1 ? clean(U.many) : undefined, holderCol: placeUnit ? ch.unitCol : holderCol, holderPrefix, idPrefix,
      sexShare: hasSex && fxKind ? SEX_SHARE : 0, blocks: fxKind ? bl.map(b => ({ col: b.col, share: b.line ? LINE_SHARE : BLOCK_SHARE, levels: b.levels || 2 })) : [], covariates: fxKind ? cvs.map(c => ({ col: c.col, share: COV_SHARE })) : [],
      factor2: second && !sexQ && ch.id ? (Array.isArray(ch.f2names) && ch.f2names.length === f2n ? ch.f2names.slice() : Array.from({ length: f2n }, (_, i) => (f2col === 'strain' ? 'strain ' : 'level ') + (i + 1))) : null, factor2col: f2col, sexCounts: hasSex && d.nf > 0 && d.nm > 0 && !cross ? [d.nf, d.nm] : null, start: !!ch.start, cross, fixedOrder: fixed === 'before', noPeriod: !!fixed, typical: u.typical, sd: sdUse, log: lg, slope: slT ? { times: slT.times, unit: slT.unit } : null,
      reps: ch.reps ? { n: ch.reps.n, fail: REP_FAIL, tech: REP_TECH } : null, period: 0, lowest: u.lowest, highest: u.highest, icc: placeUnit ? PLACE_ICC[1] : icc, rho: def.rho, followUp: kind === 'time' ? 2 * u.typical : undefined, checks: kind === 'time' && ch.id === 'icluster' ? ch.checks : undefined, seed: window.TrialDummy.seedFrom(st.participant), tiedCols: (ch.tied || []).filter(t => t.col).map(t => t.col) };
    if (sm) notes.push(`The simulated ${ch.observed ? 'difference' : 'effect'}: ${sides.slice(1).map((s, i) => `${s} ${effects[i + 1] > 0 ? '+' : ''}${Number(effects[i + 1].toPrecision(6))}`).join(', ')} against ${sides[0]}${kind === 'time' ? ' (in the typical time until it happens)' : kind === 'yesno' ? ' (out of 100)' : slT ? (lg ? ' (in the rate of the natural-log values per ' : ' (in the rate per ') + slT.unit.replace(/s$/, '') + ')' : lg ? ' (natural-log ratio)' : ''}.${spec.sexShare || spec.blocks.length || (spec.covariates || []).length ? '' : ' Nothing else has an effect.'}`);
    const notes2 = [], sdU = kind === 'yesno' || kind === 'category' ? 'SDs of the hidden bell-shaped value' : 'SDs';
    if (spec.sexShare) notes2.push(`Sex has a simulated effect as well: ${SEX_SHARE} of the variation lies between the sexes, so males are ${Number((2 * Math.sqrt(SEX_SHARE)).toPrecision(3))} ${sdU} above females on every side (${lg ? 'a ratio of ' + Number(Math.exp(2 * Math.sqrt(SEX_SHARE) * sdUse).toPrecision(3)) + ' in the main result, as the data are on the log scale; ' : kind === 'number' || kind === 'score' ? Number((2 * Math.sqrt(SEX_SHARE) * u.sd).toPrecision(3)) + ' in the unit of the main result; ' : ''}A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, with no measured source for its size: sex changes more than half of the numeric traits of mice (Karp and others 2017, Nat Commun 8:15475), so an effect of sex is the realistic case, and a clear one shows whether sex is handled).${!spec.start ? '' : ch.sexWithin ? ' The shift is in the start and the end reading of each one; each holder\'s value averages its two sexes, so the sex difference is removed there, start or no start.' : ` The shift is in the start reading as well as the end reading of each one, so the start value already carries part of it: allowing for the start takes out a share of the sex difference equal to the slope of the end on the start within each sex, ${spec.holders ? 'on the holder means, (icc + rho (1 - icc) / n) / (icc + (1 - icc) / n) with n in each holder' : 'rho'} (${Number((spec.holders ? (spec.icc + (spec.rho || 0) * (1 - spec.icc) / spec.per) / (spec.icc + (1 - spec.icc) / spec.per) : (spec.rho || 0)).toPrecision(2))} here), and sex as a further term takes out the rest.`}`);
    const bl2 = spec.blocks.filter(b => (b.levels || 2) === 2), blL = spec.blocks.filter(b => (b.levels || 2) > 2);
    if (bl2.length) notes2.push(`Each of ${bl2.map(b => b.col).join(', ')} has two levels and a simulated effect: ${bl2.map(b => `${b.col}: ${b.share} of the variation lies between its levels, so level 2 is ${Number((2 * Math.sqrt(b.share)).toPrecision(3))} ${sdU} above level 1`).join('; ')} (A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, with no measured source).`);
    blL.forEach(b => notes2.push(`${b.col} has ${b.levels} levels, in shares as equal as the numbers allow on every side, and a simulated effect: ${b.share} of the variation lies between its levels, equally spaced from level 1 (lowest) to level ${b.levels} (highest), ${Number(Math.sqrt(12 * b.share / (b.levels * b.levels - 1)).toPrecision(3))} ${sdU} apart (A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, with no measured source).`));
    (spec.covariates || []).forEach(c => notes2.push(`${c.col} is simulated, standardised (0 is the average, 1 is one SD; the trialist's own range was not asked, and the analysis does not depend on it), drawn bell-shaped for each one, and has a simulated effect: ${c.share} of the variation follows it in a straight line (A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, with no measured source).${spec.holders ? ' With holders, the analysis uses each holder\'s mean of it.' : ''}`));
    if (spec.factor2 && spec.factor2col !== 'sex') notes2.push(`${spec.factor2col} has ${spec.factor2.length} levels, crossed with the sides in equal shares; it has no simulated effect of its own, and no interaction is simulated.`);
    // job N: what "above" means for a time until or a category (dummy.js)
    if ((spec.sexShare || spec.blocks.length) && (kind === 'time' || kind === 'category')) notes2.push(kind === 'time' ? 'For a time until it happens, "above" means sooner: the typical time of each one is multiplied by exp(-x/2), where x is its position in SDs as above (half the gap either way), so males and level 2 reach it sooner.' : 'For a category, the hidden value sets the type: males and level 2 lean to the later types.');
    if (spec.sexShare || spec.blocks.length || (spec.covariates || []).length) notes2.push('These shares come out of the stated spread first, so the spread of the whole dataset stays as stated; the share between holders and the link between two readings of one apply to what is left. No interaction is simulated: the effect of what was given is the same at every level.');
    // job X (job G2's prompt fault 2): the holder's share is one draw, shared by the start and the end
    if (holders && spec.start) notes2.push('A holder\'s own share of the variation is one value for each holder, the same in its start and its end readings (not drawn again at the end); the link between the two readings above is within holders.');
    if (holders) notes2.push(`Here a holder is ${(h => aan(h) + ' ' + h)(clean(placeUnit ? P().words.place || 'place' : P().words.holder || 'holder'))}: every line that says "holder" means one ${clean(placeUnit ? P().words.place || 'place' : P().words.holder || 'holder')}.`);
    if (placeUnit) notes2.push(`The ${clean(P().words.places || 'places')} are the unit: ${d.placeLv[1]} with what is given and ${d.placeLv[0]} without, each with one side only (the trialist's answer). In the dataset they are the groups of the column "${ch.unitCol}" (codes H01, H02, ...), with ${per} in each. Share of the variation between them: ${PLACE_ICC[1]}, with ${PLACE_ICC[0]} and ${PLACE_ICC[2]} for the range in the power (A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, with no measured source for studies of this kind).${d.unitsShared ? ` The ${clean(P().words.holders || 'holders')} inside each are not simulated: the one value for each ${clean(P().words.place || 'place')} is taken from all its ${clean(P().words.subjects || 'subjects')}, as the test above says.` : ''}`);
    if (hasSex && !cross && holders && !spec.sexCounts) notes2.push(spec.sexesApart ? 'How the sexes are spread: each holder holds one sex, the holders alternating female, male.' : `How the sexes are spread: they alternate female, male through the subjects in the order they are made, across the holders, so a holder of an even number holds as many of each, and a holder of an odd number one more of one sex, the extra one alternating between holders. ${ch.sexWithin ? 'The one value of a holder is the mean of each sex in it, then the plain mean of the two.' : 'The one value of a holder is the plain mean of all in it; sex is not in the analysis.'}`);
    else if (hasSex && !cross && spec.sexShare && !spec.sexCounts) notes2.push('How the sexes are spread: they alternate female, male through all the subjects in the order they are made, the first side first.');
    if (hasSex && d.nf > 0 && d.nm > 0 && d.nf !== d.nm && !cross) notes2.push(`The study has ${d.nf} females and ${d.nm} males. The simulated data hold the same proportion of each sex on every side, rounded to whole ${spec.sexesApart ? (P().words.holders || 'holders') + ' (each holds one sex)' : P().words.subjects || 'subjects'} (largest remainder), as an allocation drawn within each sex would place them; the power by simulation uses the same numbers.${ch.sexWithin ? ' Inside each holder the smaller sex is spread evenly; a holder left with one sex only stops the analysis, as said under the test.' : ''}`);
    if (kind === 'time') notes.push(`Each is followed for ${Number((2 * u.typical).toPrecision(6))} (twice the typical time); event 1 means it happened, 0 means still not at the end.`);
    if (kind === 'count') notes.push(u.sd * u.sd > u.typical ? 'Counts: negative binomial with the typical value as mean and the spread as SD.' : `Counts: the spread asked for is no more than counts allow, so they are Poisson, with SD about ${Number(Math.sqrt(Math.max(0, u.typical)).toPrecision(4))} (not the spread above).`);
    if (kind === 'score') notes.push(`Scores: whole numbers from ${spec.lowest} to ${spec.highest}.`);
    if (kind === 'yesno' || kind === 'category' || cross) notes.push(kind === 'category' ? 'Categories: the shares of type 1, 2 and 3 are fixed and simulated.' : 'Yes or no: drawn from a hidden bell-shaped value below a cut-off.');
    if (!ch.start && !ch.slope && REPEATED_OUT.includes((A('o_when') || {}).id) && !cross) notes.push('value is the last reading; the earlier readings are not simulated.');
    if (spec.reps) notes2.push(`Each reading is taken ${spec.reps.n} times at one go. ${spec.slope ? 'A fifth of the part of each reading that is neither the level of the ' + (P().words.subject || 'subject') + ' nor its own rate (about 0.05 of the spread of a reading)' : 'A fifth of the part of a reading that is the ' + (P().words.subject || 'subject') + '\'s own'} is technical noise, new for each repeat, and each repeat fails (a blank) with chance ${REP_FAIL}: DEFAULTS OF THIS TESTER, NOT THE TRIALIST'S, with no measured source (both reviewers). The analysis averages the valid ones within each ${P().words.subject || 'subject'} and needs at least ${ch.reps.min}.`);
    if (fixed === 'before') notes2.push('Every one is measured without it first and with it after, in that order; no change over time is simulated.');
    else if (fixed === 'matched') notes2.push(`The ${n} are taken as ${Math.floor(n / k)} matched ${k > 2 ? 'sets' : 'pairs'}, one row each, one of each ${k > 2 ? 'set' : 'pair'} under each condition; the "first" column is not used.`);
    else if (cross) notes2.push('No period effect is simulated in the dataset (the second reading is no higher or lower than the first would be); the power is also given with one of half an SD.');
    // Job 2c (12 November 2026; choices by two independent subagents, pipeline/tally-v1/QUESTIONS.md): one sex more
    // variable. The made-up data take the larger of Drobniak and others' two ratios, 1.73, with the average variance
    // of the two sexes kept at the stated spread; the two-way model then gives each sex a spread of its own; the
    // additive model is unchanged (about the same share of each sex on every side keeps its pooled spread right).
    const sexMore = nums.sexsd && spec.sexes && !cross && !spec.slope && (spec.kind === 'number' || spec.kind === 'score') ? (nums.sexsd === 'male' ? 'male' : 'female') : null;
    if (sexMore) {
      const fxAll = (spec.sexShare || 0) + spec.blocks.reduce((a, b) => a + b.share, 0), keepFx = Math.sqrt(Math.max(0.05, 1 - fxAll)) * (spec.holders ? Math.sqrt(1 - Math.min(0.9, Math.max(0, spec.icc || 0))) : 1);
      spec.sexSd = window.TrialPowerSim.sexSdOf(SEX_SD_RATIO, true, sexMore);
      if (ch.id === 'twoway' && sexQ && k === 2) ch.sexSpread = true;
      const other = sexMore === 'male' ? 'female' : 'male';
      notes2.push(`One sex varies more (asked on the numbers screen: ${nums.sexsd === 'either' ? 'not known which, so females are taken; in these simulated data both sides hold about as many of each sex, so which one makes little difference to the comparison of the sides' : sexMore + 's'}): within each sex, the spread of the ${sexMore}s is ${SEX_SD_RATIO} times that of the ${other}s (the larger of the two ratios in Drobniak and others 2024, Biol Sex Differ, which they say may be the more extreme cases), with the average of the two variances kept at the stated spread. It applies to the part of each reading that varies from one ${P().words.subject || 'subject'} to the next${spec.holders ? ' (not to the share between holders)' : ''}: SD ${Number((spec.sexSd[sexMore] * sdUse * keepFx).toPrecision(3))} for ${sexMore}s and ${Number((spec.sexSd[other] * sdUse * keepFx).toPrecision(3))}${lg ? ' (of the natural logs)' : ''} for ${other}s${spec.kind === 'score' ? ' (on the hidden scale, before rounding to scores)' : ''}${keepFx < 1 ? `, once ${spec.holders ? 'the share between holders' : ''}${spec.holders && fxAll ? ' and ' : ''}${fxAll ? 'the shares of what is allowed for' : ''} ${spec.holders && !fxAll ? 'is' : 'are'} taken out` : ''}. ${ch.sexSpread ? 'The two-way analysis therefore gives each sex a spread of its own (see the test above).' : ch.id === 'additive' ? 'The analysis is unchanged: each side holds about the same share of each sex, so its pooled spread is right for the comparison of the sides (checked by simulation: false alarms 3% to 6% at 4 to 15 a side with ratios up to 3, with and without a start value, equal and unequal sizes; not simulated with holders).' : 'The analysis is unchanged.'}`);
    }
    // Job M (audit 17, 18, 19, 20; agreed by two independent subagents, pipeline/tally-v1/QUESTIONS.md)
    nums.notes = (nums.notes || []).map(t => fill(t));
    const ms = measuringOf(); ms.cautions.forEach(t => { if (!ch.cautions.includes(t)) ch.cautions.push(t); });
    if ((A('o_who') || {}).id === 'all' && ok((scr('o_who') || {}).when) && !cross && !spec.start && (spec.kind === 'number' || spec.kind === 'score')) { spec.raters = 2; ch.assumed.push('How many people measure every one: not asked; 2 used.'); }
    const sdPlan = nums.illustrative ? null : window.TrialNumbers.spreadPlan(nums);
    const fewer = (A('r3_reduce') || {}).id === 'show' && ok((scr('r3_reduce') || {}).when);
    // several results: one column for each, with the same standardised effect as the main result (a default of this
    // tester for the results with no numbers, labelled illustration only), linked with correlation R_OUT
    let resultNames = [];
    if (ch.family) {
      const sv = outsideFacts().several, ILL = window.TrialNumbers.ILLUSTRATIVE, z = x => window.Stats.normInv(Math.min(0.99, Math.max(0.01, x / 100)));
      // job J: on the log scale, or for a rate, the effect in SDs is taken from the log SD, over the whole study for a rate
      const Tsl = slT ? slT.times[slT.times.length - 1] - slT.times[0] : 0;
      const dStd = kind === 'yesno' ? z(u.typical + sm) - z(u.typical) : (lg || slT) && sdUse > 0 ? (slT ? sm1 * Tsl : sm1) / sdUse : ['number', 'count', 'score'].includes(kind) && u.sd > 0 ? sm / u.sd : null;
      spec.rOut = R_OUT;
      spec.outcomes = ch.family.items.map(it => {
        const x = sv.items[it.j], kd = it.choice ? (it.choice.summary === 'share' || x.kind === 'yesno' ? 'yesno' : x.kind) : x.kind;
        if (it.j === 0) return { col: it.label, role: 'main', kind: spec.kind, typical: spec.typical, sd: spec.sd, lowest: spec.lowest, highest: spec.highest, effects: spec.effects, start: spec.start, log: spec.log, slope: spec.slope, reps: spec.reps };
        // the same standardised effect, in the direction of the question (science review, 11 November 2026): a yes or
        // no moves by the same distance on the probit scale; a time has no spread, so it takes its illustrative
        // smallest difference, labelled as such; a category has none
        const il = ILL[kd] || ILL.number, sgn = sm < 0 ? -1 : 1, steps = e => (e ? 1 : 0);
        let eff;
        if (kd === 'category') eff = 0;
        else if (dStd == null || kd === 'time') eff = sgn * (il.smallest || 0);
        else if (kd === 'yesno') eff = 100 * window.Stats.normCdf(z(il.typical) + sgn * Math.abs(dStd)) - il.typical;
        else eff = sgn * Math.abs(dStd) * (il.sd || 1);
        return { col: it.label, role: it.role, kind: kd, typical: il.typical, sd: il.sd, lowest: il.lowest, highest: il.highest, followUp: kd === 'time' ? 2 * il.typical : undefined, start: !!(it.choice && it.choice.start), log: false, reps: null, slope: it.choice && it.choice.slope ? spec.slope : null, effects: effects.map(e => steps(e) * (it.choice && it.choice.slope && Tsl ? eff / Tsl : eff)) };
      });
      // Job X (12 November 2026): the per-sex spread reaches every result of the family that the two-way model
      // analyses as a number or score (the family's choices were copied before ch.sexSpread was set, so they
      // took the pooled ANOVA while the prompt and the power said a spread for each sex; job G2)
      if (ch.sexSpread) ch.family.items.forEach((it, i) => { if (it.choice && it.choice.id === 'twoway' && ['number', 'score'].includes(spec.outcomes[i].kind)) it.choice = Object.assign({}, it.choice, { sexSpread: true }); });
      resultNames = ch.family.items.map(it => [it.label, sv.items[it.j].name]);
      notes2.push(`Several results: ${ch.family.items.map(it => it.label).join(', ')}. Only the main result's numbers come from the trialist; each of the others is made with the tester's illustrative numbers for its kind and the same standardised effect as the main result${dStd == null ? ' (here its illustrative smallest difference, as the main result has no spread)' : ` (${Number(Math.abs(dStd).toPrecision(3))} SDs; for a yes or no, SDs of the hidden bell-shaped value)`}, in the direction of the question; a time takes its illustrative smallest difference instead, as it has no spread; two results of one ${P().words.subject || 'subject'} are linked with correlation ${R_OUT} between readings taken at the same time (when one result is allowed for its start value and another is not, the values the analysis uses correlate somewhat less, about 0.75 x r / sqrt(1 - rho + rho^2); for a count less again, as its own noise is not bell-shaped; times are made independently): A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, ILLUSTRATION ONLY.`);
      sv.items.filter(x => x.typedKind && ch.family.items.some(it => sv.items[it.j] === x)).forEach(x => notes2.push(`${ch.family.items.find(it => sv.items[it.j] === x).label}: typed by the trialist, so its kind was not asked; a number is used.`));
    }
    // Build job F: an early look, losses, how the sides were formed and who knew (conduct.js). Planned units on each
    // side: subjects, holders, or pairs; the losses are of subjects (rows).
    const CD = window.TrialConduct, cf = conductFacts();
    const unitsBySide = cross ? [sizes[0]] : holders ? holders.slice() : sizes.slice(), rowsBySide = cross ? [sizes[0]] : holders ? holders.map(h => h * per) : sizes.slice();
    // several main results (job E): the tester puts no losses and no stopping look into their made-up data or power
    let rule = CD.lookRule(cf, ch, unitsBySide), loss = ch.family ? null : CD.lossPlan(cf, rowsBySide);
    if (ch.family && rule && rule.kind === 'sequential') rule = { kind: 'unavailable', test: 'family' };
    if (loss || (cf.drop && cf.drop.unsure) || (rule && rule.kind === 'sequential')) spec.conduct = { lost: loss ? loss.per : null, oneEach: !!(cf.drop && cf.drop.unsure), look: rule && rule.kind === 'sequential' ? rule : null };
    const ds = ch.family ? window.TrialDummy.makeSeveral(spec) : CD.prepare(window.TrialDummy.make(spec), spec);
    if (loss) notes.push(`status: "lost" marks the ${loss.per.reduce((a, b) => a + b, 0)} ${P().words.subjects || 'subjects'} expected to be lost (${kind === 'time' ? 'followed to the time shown, then censored' : 'their reading is blank'}); they were chosen at random, apart from the values.`);
    // Fly row 18 (decided by agents 19 November 2026): no question; a time until an event always gets these words on the data sheet
    if (kind === 'time' && mainEvent()) notes.push(`The data sheet's status column takes: died, escaped, killed by accident, alive at the end. Each ${P().words.subject || 'subject'} counts until last seen alive.`);
    // weaker: see the labelled weaker comparison below
    ch.weaker = !!(ch.describe && ch.start && P().features.consent && !cross && k === 2 && (ch.tied || []).length === 1 && ch.tied[0].kept);
    const cdo = ch.family ? { primary: window.TrialAnalyse.runSeveral(ds, sides, ch.family, f2col), lines: [], notes: [] } : CD.analyse({ d: ds, sides, ch, f2: f2col, rule, linked: CD.linkedOf(cf), smallest: sm1, sd: slT ? undefined : sdUse, spec });
    const analysis = cdo.primary;
    if (ch.family && (cf.look || cf.drop || CD.linkedOf(cf))) cdo.notes.push('With several main results the tester puts no losses and no stopping look into the simulated data or the power, and runs no sensitivity analysis; the words above still apply.');
    const conduct = { lines: cdo.lines, notes: cdo.notes, words: CD.words(cf, { rule, loss, sides, ch, isTime: kind === 'time', family: !!ch.family }) };
    // Tied to one side (12 November 2026): no test. The better set-ups, each with the trialist's own numbers, for the
    // power code: (i) every side inside each level (the choice Tally would make then); (ii) for the place they are
    // kept in, several places on each side with the place as the unit, the total number of subjects unchanged.
    const better = [], betterNotes = [];
    // The labelled weaker comparison (12 November 2026; was a stub), from the table in section 8.3 of
    // tally/docs/research/2026-11-11 sex and gender/Report.md, row "Before and after with one comparison site":
    // a study with people, two sides with different people on each, a start value on both, and the place the only
    // thing tied. Two figures, no test and no interval (the report: none is valid). Anything else: description only.
    if (ch.describe && ch.start) {
      const W = P().words, pl = W.place || 'place';
      if (ch.weaker) betterNotes.push(`A LABELLED WEAKER COMPARISON, with the label "${window.TrialSexGender.WEAKER_LABEL}". Both sides have a start value, so two figures use it; both are in the numbered lines above, described, not tested: the difference in mean change, and the end-value difference allowing for the start value. What the difference in mean change buys: a difference between the two ${W.places || 'places'} that stays the same from start to end cancels in it (in the other figure it cancels only in part). What neither buys: anything else that changed at one ${pl} between start and end cannot be told from what was given, and with one ${pl} on each side nothing can check that. No test and no interval are valid for this layout, so none is given (What Works Clearinghouse Handbook 5.0: does not meet its standards; Cochrane EPOC leaves such studies out). The two figures rest on different assumptions: for groups that existed beforehand they cannot both be unbiased and can disagree (Van Breukelen 2006), and nothing in this layout says which to trust. The numbered line "difference at the start" says how far apart the sides began: the What Works Clearinghouse asks for 0.25 SDs or less before it accepts a comparison of groups that existed beforehand, and only with two or more ${W.places || 'places'} on each side (the line here is the plain figure). If the ${pl} was chosen because its earlier results were poor, part of any change is the usual drift back towards the average.`);
      else betterNotes.push(`NO LABELLED WEAKER COMPARISON HERE. Both sides have a start value, but the research behind Tally gives a weaker, labelled comparison only for a study with people, two sides with different people on each, and one ${pl} on each side as the only thing tied. For what is tied to one session, day or person it gives a description only, so the numbered lines above are all there is.`);
    }
    if (ch.describe) {
      const names = ch.tied.map(t => t.label).join(', '), kept = ch.tied.find(t => t.kept), W = P().words;
      if ((ch.tied || []).length) notes2.push(`Tied to one side: ${names}. ${spec.tiedCols.length ? `The column${spec.tiedCols.length > 1 ? 's' : ''} ${spec.tiedCols.join(', ')} follow${spec.tiedCols.length > 1 ? '' : 's'} the side exactly. ` : ''}Whether it has an effect of its own cannot be seen in any dataset of this shape; none was simulated.`);
      // Only what can be done in practice (Daniel, 11 November 2026): never two groups in one room at one time. With
      // shared holders the rooms, times or people are swapped between the sides by lot; with individuals, who gets
      // it is drawn by lot within each. Either way every level then holds both sides, and it is a term of the model.
      const swap = ch.summary ? `${names} alternated or swapped between the sides by lot, so that each one has some ${W.holders || 'holders'} with it and some without, one after the other where they cannot be there together (counterbalancing)` : fixed === 'before' ? `${names} the same before and after, not one for each` : fixed === 'matched' ? `${names} the same for ${k > 2 ? 'every member of each set' : 'both members of each pair'}, not one for each` : cross ? `${names} used for both conditions, not one each, with the order drawn by lot for each ${W.subject || 'subject'} (drawing the order alone does not undo a room, person or lot that stays with one condition)` : `who gets it drawn by lot within each level of ${names} (each room, session, day or person then has both sides)`;
      const addWithin = () => { if (ch.better) better.push({ key: 'within', title: `${swap}; Tally's choice would then be ${ch.better.label}: ${ch.better.name}`, choice: ch.better,
        spec: Object.assign({}, spec, { tiedCols: [], start: !!ch.better.start, blocks: fxKind ? ch.better.blocks.filter(b => b.col !== 'sex').map(b => ({ col: b.col, share: BLOCK_SHARE })) : [] }) });
      else betterNotes.push(`${swap.charAt(0).toUpperCase() + swap.slice(1)}: Tally has no test for that design with this kind of result, so no figure is given.`);
      if (ch.better) betterNotes.push(`In the simulated studies of "${swap}", ${names} has two levels, given in turn on each side: counting the ${ch.summary ? W.holders || 'holders' : W.subjects || 'subjects'} of a side from 0 as j, the level of the first thing allowed for is floor(j / 2^s) mod 2 + 1, of the second floor(j / 2^(s + 1)) mod 2 + 1, of the third floor(j / 2^(s + 2)) mod 2 + 1, and so on, where s is 1 when there is sex and ${ch.summary ? 'each holder is one sex' : 'the subjects alternate in sex'}, otherwise 0. With few on a side a level can hold one side or one sex only; the numbered lines say how many each level has.`); };
      if (!(kept && !cross && k === 2)) addWithin();
      if (kept && !cross && k === 2) {
        if (ch.summary) { betterNotes.push(`Several ${W.places || 'places'} on each side, drawn by lot, with the ${W.place || 'place'} as the unit: no figure, because the simulated data have one level of holder and this study already has ${W.holders || 'holders'} inside each ${W.place || 'place'}.`); addWithin(); }
        else {
          const f0 = outsideFacts(), tot = sizes.reduce((a, b) => a + b, 0);
          const unit = (m, icc, tag) => { const per = Math.floor(tot / (2 * m)); if (per < 2) return; const chU = window.TrialChoice.chooseInner(Object.assign({}, f0, { tied: [], holders: { shared: true, perSide: m, assumed: false, per } })); if (!chU.id || !chU.summary) return;
            better.push({ key: tag || 'unit' + m, title: `${m} ${W.places || 'places'} on each side, drawn by lot, ${per} ${W.subjects} in each (${2 * m * per} in all), the ${W.place || 'place'} as the unit, one value for each (${chU.summary === 'share' ? 'the share' : 'the mean'} of its ${W.subjects}${chU.sexWithin ? ', each sex first' : ''}) (${chU.label}); share of the variation between ${W.places || 'places'} ${icc} (a default)`, choice: chU, spec: Object.assign({}, spec, { tiedCols: [], blocks: [], start: !!chU.start, holders: [m, m], per, sexesApart: false, icc }) }); };
          [2, 4, 6, 8, 10].forEach(m => unit(m, PLACE_ICC[1])); unit(4, PLACE_ICC[0], 'unit4lo'); unit(4, PLACE_ICC[2], 'unit4hi');
          addWithin();
          betterNotes.push(`The share of the variation between ${W.places || 'places'} is not known: ${PLACE_ICC[1]} is used, with ${PLACE_ICC[0]} and ${PLACE_ICC[2]} at 4 a side (A DEFAULT OF THIS TESTER, NOT THE TRIALIST'S, with no measured source for studies of this kind; Murray, Varnell and Blitstein 2004, Am J Public Health 94:423, say only that most such trials have small values). With 2 or 3 on each side the test is weak and rests on the ${W.places || 'places'} being alike; 4 or more is the usual advice.`);
          // job X (job G2's prompt fault 2)
          if (spec.start) betterNotes.push(`${cap(aan(W.place || 'place'))} ${W.place || 'place'}'s own share of the variation is one value for each ${W.place || 'place'}, the same in the start and the end readings of its ${W.subjects || 'subjects'} (not drawn again at the end).`);
        }
        if (P().features.consent) betterNotes.push(`If every ${W.place || 'place'} must have it in the end: a stepped wedge, in which the ${W.places || 'places'} start it one after another in an order drawn at random. No figure is given: its analysis must allow for the ${W.places || 'places'} and for time together, which Tally does not do; the effect can be mixed up with any change over time; and when ${W.places || 'places'} differ little, giving it to some and not to others at the same time finds more with the same numbers (Hemming and others 2015, BMJ 350:h391). Ask a statistician.`);
      }
    }
    return { code: st.participant, date: new Date().toISOString().slice(0, 10), packName: P().name, plan: planParts().map(p => p[0]), planIds: planParts().map(p => p[1]), measure: { label: m.label, unit: m.unit || '', kind },
      sides, sideNames, resultNames, choice: ch, numbers: nums, dataset: ds, datasetNotes: notes, datasetNotes2: notes2, table: window.TrialDummy.table(ds), analysis, recording: resultsCSV(),
      sexGender: window.TrialSexGender.summary({ people: !!P().features.consent, concept: hid('h_concept'), age: hid('h_age'), form: hid('h_form'), seen: hid('h_seen'), donor: hid('o_donor_sex') }),
      betterNotes, conduct, reporting: scopeOf().report, holderWord: clean(P().words.holders || ''), sim: { spec, f2: f2col, icc: placeUnit ? [PLACE_ICC[0], PLACE_ICC[2]] : iccRange, rho: def.rhoRange, unit: m.unit || '', better, sexMore, sdPlan, fewer, alts: outsideAlts(d, ch, spec, sides, k, n), noMain: U && U.kind === 'pool' && U.mUnknown ? `No power statement for the study as planned: how many ${UW.subjects} go into one pooled reading is not decided, and it sets how many units there are. The figures below give the power for pools of 2, 3 and 5.` : '' } };
  }
  // Further power figures for an answer that was not given (audit items 2 and 3, the two reviewers' advice): each is
  // the study as it would be, made by the same generator and run through the test Tally would choose then.
  function outsideAlts(d, ch, spec, sides, k, n) {
    const alts = [], W = P().words, f0 = outsideFacts(), U = d.unit, cross = (A('o_cross') || {}).id === 'both';
    if (ch.describe || cross || !n || !ch.id && !(U && U.mUnknown)) return alts;
    const add = (key, title, facts, sp) => { const c = window.TrialChoice.choose(facts); if (!c.id || c.describe) return; if (sp.holderCol && c.summary) c.unitCol = sp.holderCol; alts.push({ key, title, choice: c, spec: sp }); };
    const plain = { unitAssumed: [], unitCautions: [], unitNote: '', rowUnit: null };
    // a parent not decided: if a parent gets it, the litter counts as one
    if ((shownA('s_parent') || {}).id === 'nd' && !U) {
      const per = P().default_per_origin || 4, L = Math.max(2 * k, Math.floor(n / per)), ps = Math.floor(L / k), w1 = W.origin || 'litter', wN = W.origins || 'litters';
      add('parent', `if a parent gets it: each ${w1} counts as one, ${ps} ${wN} of ${per} on each side, share of the variation between ${wN} ${LITTER_ICC} (a default)`, Object.assign({}, f0, plain, { sexApart: false, holders: { shared: true, H: ps * k, perSide: ps, per, assumed: true }, blocks: (f0.blocks || []).filter(b => b.col !== clean(w1)), words: Object.assign({}, W, { holder: w1, holders: wN }) }),
        Object.assign({}, spec, { holders: sides.map(() => ps), per, holderCol: clean(w1), holderMany: clean(wN), holderPrefix: 'L', icc: LITTER_ICC, sexesApart: false, blocks: (spec.blocks || []).filter(b => b.col !== clean(w1)) }));
    }
    if (!U) return alts;
    // not sure whether the reading is for each subject: if it is, the subjects (or the shared holders) count
    const base = () => { const H = d.H || 0; return d.grouped ? { holders: { shared: true, H, perSide: Math.floor(H / k), assumed: !!d.Hassumed, per: Math.max(1, Math.round(n / Math.max(1, H))) } } : { holders: { shared: false } }; };
    const baseSpec = () => d.grouped ? { holders: sides.map(() => Math.floor((d.H || 0) / k)), per: Math.max(1, Math.round(n / Math.max(1, d.H))), sizes: spec.sizes, idPrefix: 'S', sexesApart: !!P().features.sexes_apart } : { holders: null, sizes: k === 2 ? [n - (d.nGiven || Math.floor(n / 2)), d.nGiven || Math.floor(n / 2)] : sides.map((x, i) => Math.floor(n / k) + (i < n % k ? 1 : 0)), idPrefix: 'S' };
    if (U.kind === 'whole' && U.ns) add('each', `if ${slot('measure')} is taken for each ${W.subject}: ${d.grouped ? `the ${W.holders} are still what is drawn, so they still count, one mean each (share of the variation between ${W.holders} ${spec.icc}, a default)` : `each ${W.subject} counts as one`}`, Object.assign({}, f0, plain, base()), Object.assign({}, spec, baseSpec()));
    const sdKind = ['number', 'count', 'score'].includes(spec.kind);
    if (U.kind === 'pool' && U.mUnknown) [2, 3, 5].forEach(m => { const ps = Math.floor(n / k / m); if (ps < 2) return; add('pool' + m, `with pools of ${m}: ${ps} pooled readings on each side`, Object.assign({}, f0, { rowUnit: Object.assign({}, f0.rowUnit, { perSide: ps }) }), Object.assign({}, spec, { sizes: sides.map(() => ps) })); });
    else if ((U.kind === 'pool' || U.kind === 'poolheld' || U.pool) && U.m >= 2 && sdKind) add('poolsd', `if the SD stated is that of single ${W.subjects}, not of pooled readings: pooled readings then vary less (SD ${Number((spec.sd / Math.sqrt(U.m)).toPrecision(3))}, the SD over the square root of ${U.m}). OPTIMISTIC: it takes the error of measuring to be nil, and that error does not shrink by pooling (Kendziorski and others 2005)`, f0, Object.assign({}, spec, { sd: spec.sd / Math.sqrt(U.m) }));
    return alts;
  }
  // Job K: a study where nothing is given on purpose, other than groups compared through the usual route.
  function obsContext(ch, d, m, nums) {
    const u = nums.used, notes = [], W = P().words, def = window.TrialNumbers.defaults(st.pack, m.id), O = window.TrialObserved;
    const kind = nums.kind, o = outsideFacts().obs || {}, hid = q => (scr(q) && ok(scr(q).when) ? (A(q) || {}).id : null);
    let n = d.n; if (!n) { n = O.DEF.nIllustrative; notes.push(`How many: not given; ${n} used (illustrative).`); }
    const route = ch.refused || ch.describeOnly ? 'describe' : ch.route;
    let holders = null;
    if (d.grouped && W.holder && route !== 'relate') { const H = d.H || Math.ceil(n / 4); holders = { H, per: Math.max(1, Math.round(n / H)) }; if (H * holders.per !== n) notes.push(`The simulated data hold ${H} ${W.holders} of ${holders.per} (${H * holders.per} in all).`); }
    if (holders && holders.H * holders.per > 2000) holders = { H: Math.max(2, Math.floor(2000 / holders.per)), per: holders.per };
    if (!holders && n > 2000) { notes.push(`The simulated data are cut to 2,000 rows (the study has ${n}).`); n = 2000; }
    const typedTypical = nums.from.typical && !/illustrative/.test(nums.from.typical);
    const spec = { route, kind, kind2: o.kind2 || kind, n, holders, icc: def.icc, typical: u.typical, sd: u.sd, lowest: u.lowest, highest: u.highest, seed: window.TrialDummy.seedFrom(st.participant), rate: !!o.rate };
    let sides = ['all'], sideNames = [], sideTitle = '', relNote = '';
    if (route === 'fixed') {
      Object.assign(spec, { fixed: ch.fixed, delta: u.smallest || 0 });
      // D2 (a tie after three rounds; both reasons met): the trialist's own typical value when they gave it, else the fixed value plus the smallest difference
      spec.centre = typedTypical ? u.typical : ch.fixed + (u.smallest || 0);
      notes.push(typedTypical ? `The values are centred on the typical value given (${u.typical}); the fixed value is ${ch.fixed}.` : `No typical value was given, so the values are centred on the fixed value plus the smallest difference that would matter (${ch.fixed} + ${u.smallest}).`);
    }
    if (route === 'share') {
      Object.assign(spec, { probs: ch.probs, delta: kind === 'yesno' ? (u.smallest || 0) : 0, shift: 0, shiftCat: 0 });
      if (kind === 'yesno') { if (typedTypical) { spec.shift = u.typical / 100 - ch.probs[0]; notes.push(`The simulated share with a yes is the one given (${u.typical} out of 100); the expected share is ${Number((100 * ch.probs[0]).toPrecision(4))} out of 100.`); } else { spec.shift = (u.smallest || 0) / 100; notes.push(`No share was given, so the simulated share with a yes is the expected share plus the smallest difference that would matter.`); } }
      else notes.push(`The simulated categories follow the expected shares exactly (${ch.probs.map(p => Number(p.toFixed(4))).join(', ')}).`);
    }
    if (route === 'relate') { spec.r = O.r80(n) || 0.5; spec.set = ch.set; sides = ['measure A', 'measure B']; sideNames = [['measure A', o.labelA], ['measure B', o.labelB]]; sideTitle = 'Columns in the dataset:'; relNote = (`The simulated correlation is the one a study of ${n} pairs finds 8 times in 10 (${Number(spec.r.toFixed(3))}, by Fisher's z); there is no smallest correlation that matters to aim at.`); }
    if (route === 'agree') { Object.assign(spec, { copy: O.DEF.agreeCopy, diffSd: O.DEF.diffSd }); const c = o.rate ? ['person 1', 'person 2'] : ['method 1', 'method 2']; sides = c; sideNames = o.rate ? [] : [['method 1', o.labelA], ['method 2', o.labelB]]; sideTitle = o.rate ? '' : 'Columns in the dataset:'; }
    if (ch.mixed) { spec.route = 'groups'; spec.mixed = { labels: ['group A', 'group B'], delta: u.smallest || 0 }; spec.delta = u.smallest || 0; sides = ['group A', 'group B']; sideNames = [['group A', ch.groupNames[0]], ['group B', ch.groupNames[1]]]; sideTitle = 'Groups in the dataset:'; ch.groupNames = ['group A', 'group B']; }
    const ds = O.make(spec), analysis = O.run(ds, ch);
    // the tester's own defaults stay out of the blind file 1 (prompts.test: prompt 1 never gives the test away)
    const notes2 = ds.notes.filter(x => /default of this tester/.test(x)); ds.notes = ds.notes.filter(x => !notes2.includes(x)); if (relNote) notes2.push(relNote);
    return { code: st.participant, date: new Date().toISOString().slice(0, 10), packName: P().name, plan: planParts().map(p => p[0]), planIds: planParts().map(p => p[1]), measure: { label: m.label, unit: m.unit || '', kind },
      sides, sideNames, sideTitle, choice: ch, numbers: nums, dataset: ds, datasetNotes: notes, datasetNotes2: notes2, table: window.TrialDummy.table(ds), analysis, recording: resultsCSV(), observed: true,
      sexGender: window.TrialSexGender.summary({ people: !!P().features.consent, concept: hid('h_concept'), age: hid('h_age'), form: hid('h_form'), seen: hid('h_seen'), donor: hid('o_donor_sex') }), betterNotes: [], reporting: scopeOf().report,
      sim: { spec, observed: true, iccRange: def.iccRange, unit: m.unit || '', better: [] } };
  }
  // The defaults of C32's made-up effects: the share of the variation between the sexes, and between the two levels of a block.
  const SEX_SHARE = 0.2, BLOCK_SHARE = 0.1, SEX_SD_RATIO = 1.73;
  // job L (two independent subagents agreed): a strain allowed for, and a covariate recorded as a number
  const LINE_SHARE = 0.2, COV_SHARE = 0.1;
  // Job J: repeat readings, defaults agreed by both reviewers with no measured source: 5% fail, a fifth technical.
  const REP_FAIL = 0.05, REP_TECH = 0.2;
  // The correlation between two results of one subject in the made-up data (illustration only; power tries 0 and 0.8).
  const R_OUT = 0.5;
  // The share of the variation between litters, when a parent is treated: litters explained 30 to 60% of the
  // variation (Jimenez and Zylka 2021, J Neurodev Disord 13:2; 23 to 61% of what other terms left in Lazic and
  // Essioux 2013): 0.45 as the default, 0.2 to 0.6 as the range. Mouse litters; used for silkworm egg batches too, with no source of their own.
  const LITTER_ICC = 0.45, LITTER_RANGE = [0.2, 0.6];
  // The share of the variation between places when the place is the unit of a better set-up: low, default, high.
  const PLACE_ICC = [0.01, 0.05, 0.2];
  const REPEATED_OUT = ['startend', 'daily', 'weekly', 'logged', 'set'];
  // Power by simulation (power.js) is planned from the numbers and the design, never from the dataset's result.
  // Power for several results: the main results only (the secondary ones get no power, both reviewers); with one main
  // result left, the plain power of its test, exactly as with one result.
  function powerParts(c) {
    const ch = c.choice, sp = c.sim.spec;
    if (!ch.family) return { choice: ch, spec: sp };
    const mains = ch.family.items.filter(it => it.role === 'main');
    const base = Object.assign({}, sp, { outcomes: undefined, rOut: undefined });
    if (mains.length < 2) { const one = Object.assign({}, ch); delete one.family; return { choice: one, spec: base }; }
    return { choice: Object.assign({}, ch, { family: { rule: ch.family.rule, items: mains.map((it, j) => Object.assign({}, it, { j })) } }), spec: Object.assign({}, sp, { outcomes: mains.map(it => sp.outcomes[it.j]) }) };
  }
  const powerPlan = c => { if (c.sim.observed) return window.TrialObserved.plan({ spec: c.sim.spec, choice: c.choice, illustrative: c.numbers.illustrative, iccRange: c.sim.iccRange }); const pp = powerParts(c); return window.TrialPowerSim.plan({ spec: pp.spec, sides: c.sides, choice: pp.choice, f2: c.sim.f2, illustrative: c.numbers.illustrative, analysisOk: c.analysis.ok, icc: c.sim.icc, rho: c.sim.rho, better: c.sim.better, sexMore: c.sim.sexMore, sdPlan: c.sim.sdPlan, fewer: c.sim.fewer, alts: c.sim.alts, noMain: c.sim.noMain }); };
  // power: the finished power result; left out, it is worked out here in one go (the tester's own tests do that).
  function outsideFiles(power) {
    const c = outsideContext(), nm = window.TrialPrompts.names(st.participant);
    c.power = power || (c.sim.observed ? window.TrialObserved.run2(powerPlan(c)) : window.TrialPowerSim.run(powerPlan(c)));
    return { names: nm, one: window.TrialPrompts.prompt1(c), two: window.TrialPrompts.prompt2(c), context: JSON.parse(JSON.stringify(c)) };
  }
  // File 2 needs the power runs, which take seconds: they are done in short slices so the page stays responsive,
  // and kept, so that saving again with the same answers is immediate.
  let powerKept = null, powerBusy = false;
  function saveOutside(which) {
    const msg = t => { const m = $('#nb-msg'); if (m) m.textContent = t; };
    if (which === 'two') {
      if (powerBusy) return;
      let c, key; try { c = outsideContext(); key = JSON.stringify([c.sim, c.sides, c.choice.id, c.choice.summary, c.numbers.illustrative, c.analysis.ok]); } catch (e) { return msg('The file could not be made: ' + String(e && e.message || e)); }
      if (!powerKept || powerKept.key !== key) {
        let job; try { job = c.sim.observed ? window.TrialObserved.job(powerPlan(c)) : window.TrialPowerSim.job(powerPlan(c)); } catch (e) { return msg('The file could not be made: ' + String(e && e.message || e)); }
        powerBusy = true;
        // Each part is its own task (the slices, the check below, the writing), so the page is never held for long.
        const slice = () => {
          let done; try { done = job.step(40); } catch (e) { powerBusy = false; return msg('The file could not be made: ' + String(e && e.message || e)); }
          if (!done) { msg(`Working out how often a study like this would find the difference: ${Math.round(100 * job.progress())}%`); return setTimeout(slice, 0); }
          setTimeout(finish, 0);
        };
        const finish = () => {
          // Answers changed while it worked: the figures would no longer fit the file, so nothing is saved.
          let now = ''; try { const c2 = outsideContext(); now = JSON.stringify([c2.sim, c2.sides, c2.choice.id, c2.choice.summary, c2.numbers.illustrative, c2.analysis.ok]); } catch (e) { /* falls through to the message */ }
          if (now !== key) { powerBusy = false; return msg('The answers changed meanwhile. Press Save file 2 again.'); }
          try { powerKept = { key, result: job.result() }; } catch (e) { powerBusy = false; return msg('The file could not be made: ' + String(e && e.message || e)); }
          msg('File 2 is ready. If it was not saved, press Save file 2 again.');
          // still busy until the file is written, so a second press in between does not save it twice
          setTimeout(() => { try { writeOutside('two', powerKept.result); } finally { powerBusy = false; } }, 0);
        };
        return setTimeout(slice, 0);
      }
      return writeOutside('two', powerKept.result);
    }
    writeOutside(which);
  }
  function writeOutside(which, power) {
    let f; try { f = outsideFiles(power || { ok: false, why: '' }); } catch (e) { const m = $('#nb-msg'); if (m) m.textContent = 'The file could not be made: ' + String(e && e.message || e); return; }
    const b = new Blob([f[which]], { type: 'text/plain;charset=utf-8' }), u = URL.createObjectURL(b), l = document.createElement('a');
    l.href = u; l.download = f.names[which]; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  function init() {
    document.title = SES.settings.title;
    $('#note').oninput = e => { st.notes[e.target.dataset.id] = e.target.value; save(); };
    $('#exp-close').onclick = () => { $('#exp').hidden = true; };
    $('#exp-copy').onclick = () => { const t = $('#exp-text'); t.select(); const done = () => { $('#exp-copy').textContent = 'Copied'; }; try { navigator.clipboard.writeText(t.value).then(done, () => { t.select(); $('#exp-copy').textContent = 'Selected: press Ctrl+C'; }); } catch (err) { t.select(); $('#exp-copy').textContent = 'Selected: press Ctrl+C'; } };
    // The lower band: comment, Next anyway, the optional tap, Unclear and Confusing, Save results.
    $('#save-res').onclick = saveResults;
    $('#restart').onclick = () => act('restart');
    $('#next-anyway').onclick = () => { const q = FLOW[st.at]; if (!q || q.type === 'finish' || st.stopped || (q.type !== 'start' && !st.pack)) return; next('anyway'); };
    document.querySelectorAll('[data-tap]').forEach(b => b.onclick = () => { if (!cur) return; cur.tap = cur.tap === b.dataset.tap ? '' : b.dataset.tap; save(); renderBand(); });
    let picked = '';
    [['#mark-unclear', 'unclear'], ['#mark-confusing', 'confusing']].forEach(([sel, kind]) => {
      const b = $(sel);
      b.addEventListener('mousedown', e => { picked = selectedWords(); e.preventDefault(); });
      // By keyboard: words highlighted with Shift and the arrows are kept when Tab reaches the button.
      b.addEventListener('focus', () => { const w = selectedWords(); if (w) picked = w; });
      b.onclick = () => {
        const w = picked || selectedWords(); picked = ''; const m = $('#band-msg');
        if (!w) { m.textContent = 'Highlight the words in the question first.'; return; }
        if (cur) { cur[kind].push(w); save(); }
        m.textContent = `Noted as ${kind}: "${w.length > 60 ? w.slice(0, 60) + '…' : w}"`;
        const s = window.getSelection(); if (s) s.removeAllRanges();
      };
    });
    // Recording listens for input only to tell active time from idle time; it keeps no positions or keys.
    const touch = () => account(Date.now());
    ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(t => window.addEventListener(t, touch, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', () => { account(Date.now()); hidden = document.hidden; save(); });
    window.addEventListener('pagehide', save);
    document.addEventListener('keydown', onKey);
    document.addEventListener('keydown', () => { kbd = true; }, true);
    document.addEventListener('pointerdown', () => { kbd = false; }, true);
    document.addEventListener('pointerdown', e => {
      const el = e.target && e.target.closest && e.target.closest('button,.ans,.pill,.link,a,[data-act]'); if (!el || !cur) return;
      const label = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const k = [el.id, el.dataset.act, el.dataset.opt, el.dataset.tap, el.dataset.sus, el.dataset.v, label].join('|'), now = Date.now();
      const list = (clicks[k] = (clicks[k] || []).filter(t => now - t <= RAGE_MS)); list.push(now);
      if (list.length >= RAGE_N) { cur.rage++; cur.rageOn.push(label || el.id || 'button'); clicks[k] = []; }
    }, true);
    st = load(); remap();
    const want = new URLSearchParams(location.search).get('pack'), ks = Object.keys(PACKS);
    if (st.pack && !hasKey(PACKS, st.pack)) st.pack = null;
    if (!st.pack) { if (want && hasKey(PACKS, want)) st.pack = want; else if (ks.length === 1) st.pack = ks[0]; }
    if (!(st.at >= 0 && st.at < FLOW.length)) st.at = 0;
    if (st.pack && st.at > 0) { while (st.at < FLOW.length - 1 && !shown(FLOW[st.at])) st.at++; }
    // Reopened: the visit on view carries on, and the time the page was closed counts as idle.
    if (st.cur && st.cur.screen === FLOW[st.at].id) { cur = st.cur; hidden = true; account(Date.now()); hidden = document.hidden; } else beginVisit();
    save(); render();
  }
  // For a host page only: the run the host now gives (another project) replaces the one on view, as at start-up.
  function reopen() {
    cur = null; st = load(); remap();
    if (st.pack && !hasKey(PACKS, st.pack)) st.pack = null;
    if (!(st.at >= 0 && st.at < FLOW.length)) st.at = 0;
    if (st.pack && st.at > 0) { while (st.at < FLOW.length - 1 && !shown(FLOW[st.at])) st.at++; }
    if (st.cur && st.cur.screen === FLOW[st.at].id) cur = st.cur; else beginVisit();
    save(); render();
  }
  function reachCopy() {
    const f = form() || {}, fid = String(f.id || ''), flab = String(f.label || ''), veh = String(f.vehicle_is || '');
    const past = finished();
    const isFood = fid === 'food' || fid === 'diet' || veh === 'food' || /\b(food|diet|feed)\b/i.test(flab);
    const isWater = fid === 'water' || veh === 'water' || /\bwater\b/i.test(flab);
    if (isFood) {
      return {
        likelyShared: true,
        text: past
          ? 'Since {given} was in the food, did {subjects} in the same {holder} share one food source, or was each {subject} fed separately?'
          : 'Since {given} is in the food, will {subjects} in the same {holder} share one food source, or will each {subject} be fed separately?',
        shared: past ? 'They shared the food in their {holder}' : 'They share the food in their {holder}',
        each: past ? 'Each {subject} was fed its own portion separately' : 'Each {subject} is fed its own portion separately',
      };
    }
    if (isWater) {
      return {
        likelyShared: true,
        text: past
          ? 'Since {given} was in the water, did {subjects} in the same {holder} share one water bottle, or did each {subject} drink separately?'
          : 'Since {given} is in the water, will {subjects} in the same {holder} share one water bottle, or will each {subject} drink separately?',
        shared: past ? 'They shared the water in their {holder}' : 'They share the water in their {holder}',
        each: past ? 'Each {subject} drank its own portion separately' : 'Each {subject} drinks its own portion separately',
      };
    }
    return {
      likelyShared: false,
      text: past
        ? 'Did {subjects} in the same {holder} share {given}, or did each {subject} get its own separate portion?'
        : 'Will {subjects} in the same {holder} share {given}, or will each {subject} get its own separate portion?',
      shared: 'The {subjects} in a {holder} share it',
      each: 'Each {subject} gets its own portion',
    };
  }
  function powerExplorer() {
    if (!P()) return null;
    const d = design(), W = P().words || {};
    if (!d || !d.n || d.Hassumed) return null;
    const kind = outsideKind();
    if (!['number', 'count', 'score'].includes(kind)) return null;
    const m = mainMeasure() || {}, sm = A('r_smallest') || {};
    const nums = window.TrialNumbers ? window.TrialNumbers.resolve(kind, {}, A) : null;
    const sp = nums && nums.used && nums.used.sd && !/illustrative/.test(nums.from.sd || '') ? window.TrialNumbers.spreadPlan(nums) : null;
    const def = window.TrialNumbers ? window.TrialNumbers.defaults(st.pack, m.id) : { icc: 0.2, rho: 0.5 };
    const perNow = d.unitsShared ? Math.max(1, Math.round(d.n / Math.max(1, d.H))) : 1;
    let start = false; try { start = !!window.TrialChoice.choose(outsideFacts()).start; } catch (e) { start = false; }
    const f0Of = pPer => {
      const pp = Math.max(1, Math.round(pPer || 1));
      const vs = d.unitsShared ? def.icc + (1 - def.icc) / pp : 1;
      const cv = d.unitsShared ? def.icc + def.rho * (1 - def.icc) / pp : def.rho;
      return d.cross ? Math.sqrt(2 * (1 - def.rho)) : start ? Math.sqrt(Math.max(1e-6, vs - cv * cv / vs)) : Math.sqrt(vs);
    };
    const fOf = (k, pPer) => {
      const f0 = f0Of(pPer);
      return start && !d.cross && 2 * k > 4 ? f0 * Math.sqrt(1 + 1 / (2 * k - 4)) : f0;
    };
    const typical = nums && nums.used && nums.used.typical > 0 && !/illustrative/.test(nums.from.typical || '') ? nums.used.typical : 0;
    const hasSd = !!(sp && sp.lead > 0);
    const pct = !!(hasSd && sm.unit === '%' && typical > 0);
    const sdLead = hasSd ? sp.lead : 1;
    const unit = hasSd ? (pct ? (m.unit || '') : (sm.unit || m.unit || '')) : 'SD';
    const smVal = hasSd ? (num(sm.v) || (pct ? 15 : Number((sdLead).toPrecision(2)))) : 0.8;
    const deltaFromVal = v => (hasSd ? (pct ? (v / 100) * typical : v) : v);
    const arms = d.cross ? 1 : Math.max(2, outsideSidesK());
    const dropAns = A('s_drop') || {};
    const dropN = dropAns.id === 'some' ? Math.min(Math.max(0, num(dropAns.text)), Math.max(0, d.n - 2)) : 0;
    const dropPctNow = d.n > 0 ? Math.min(50, Math.max(0, Math.round((dropN / d.n) * 100))) : 0;
    const expectedFinish = Math.max(2, d.n - dropN);
    const kRaw = d.cross ? expectedFinish : (d.unitsShared ? Math.floor(d.H / arms) : Math.floor(expectedFinish / arms));
    const kNow = Math.max(1, kRaw);
    const canApply = !!(hasSd && (d.cross || arms === 2) && kRaw >= 2);
    const unitWord = d.cross ? (W.subjects || 'subjects') : unitWords(d)[1];
    const social = !!(P().features && P().features.social);
    const minPer = d.unitsShared && !d.cross ? (social ? 2 : 1) : 1;
    const evalPw = (kVal, val, pPer) => {
      const k = Math.max(2, Math.round(kVal));
      const del = Math.max(1e-9, deltaFromVal(val));
      const df = d.cross ? k - 1 : 2 * k - 2 - (start ? 1 : 0);
      if (df < 1) return NaN;
      return power(del / (sdLead * fOf(k, pPer)), df, d.cross ? Math.sqrt(k) : Math.sqrt(k / 2), 0.05);
    };
    const needFor = (val, target, pPer) => {
      let lo = 2, hi = 2;
      while (evalPw(hi, val, pPer) < target && hi < 2000) hi *= 2;
      if (hi >= 2000) return null;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (evalPw(mid, val, pPer) >= target) hi = mid; else lo = mid;
      }
      return hi;
    };
    const enrollCounts = (baseUnits, pPer, dPct) => {
      const pp = d.unitsShared && !d.cross ? Math.max(1, Math.round(pPer || perNow)) : 1;
      const baseSubj = d.cross ? baseUnits : (d.unitsShared ? baseUnits * pp : baseUnits);
      const frac = Math.min(0.5, Math.max(0, (Number(dPct) || 0) / 100));
      let enrollSubj = frac > 0 ? Math.ceil(baseSubj / (1 - frac)) : baseSubj;
      let enrollUnits = baseUnits;
      if (d.unitsShared && !d.cross && frac > 0) {
        enrollUnits = Math.ceil(enrollSubj / pp);
        enrollSubj = enrollUnits * pp;
      } else if (!d.unitsShared && !d.cross && frac > 0) {
        enrollUnits = enrollSubj;
      }
      return { baseUnits, baseSubj, enrollUnits, enrollSubj, extraDrop: Math.max(0, enrollSubj - baseSubj) };
    };
    const optimize = (val, dPct) => {
      const v = Math.max(pct ? 1 : (hasSd ? sdLead * 0.1 : 0.2), Number(val) || smVal);
      const candidates = d.unitsShared && !d.cross ? [minPer, minPer + 1, minPer + 2, minPer + 3] : [1];
      const rows = candidates.map(pp => {
        const k80 = needFor(v, 0.80, pp);
        const k90 = needFor(v, 0.90, pp);
        const e80 = k80 != null ? enrollCounts(d.cross ? k80 : arms * k80, pp, dPct) : null;
        const e90 = k90 != null ? enrollCounts(d.cross ? k90 : arms * k90, pp, dPct) : null;
        return {
          per: pp,
          k80, totalUnits80: e80 ? e80.enrollUnits : null, totalSubj80: e80 ? e80.enrollSubj : null,
          k90, totalUnits90: e90 ? e90.enrollUnits : null, totalSubj90: e90 ? e90.enrollSubj : null,
        };
      });
      const valid80 = rows.filter(r => r.totalSubj80 != null).sort((a, b) => a.totalSubj80 - b.totalSubj80 || a.totalUnits80 - b.totalUnits80);
      const valid90 = rows.filter(r => r.totalSubj90 != null).sort((a, b) => a.totalSubj90 - b.totalSubj90 || a.totalUnits90 - b.totalUnits90);
      return { minPer, rows, best80: valid80[0] || null, best90: valid90[0] || null };
    };
    const evalAt = (kVal, val, opts) => {
      const o = opts || {};
      const k = Math.max(2, Math.round(kVal));
      const pPer = d.unitsShared && !d.cross ? Math.max(1, Math.min(12, Math.round(o.per != null ? o.per : perNow))) : 1;
      const dPct = o.dropPct != null ? Math.min(50, Math.max(0, Number(o.dropPct) || 0)) : dropPctNow;
      const v = Math.max(pct ? 1 : (hasSd ? sdLead * 0.1 : 0.2), Number(val) || smVal);
      const p = evalPw(k, v, pPer);
      const k80 = needFor(v, 0.80, pPer);
      const k90 = needFor(v, 0.90, pPer);
      const baseUnits = d.cross ? k : arms * k;
      const enr = enrollCounts(baseUnits, pPer, dPct);
      const kMax = Math.max(12, k + 4, (k90 || k80 || k) + 4);
      const step = Math.max(1, Math.ceil((kMax - 2) / 14));
      const curve = [];
      for (let kk = 2; kk <= kMax; kk += step) curve.push({ k: kk, p: evalPw(kk, v, pPer) });
      if (curve[curve.length - 1].k !== kMax) curve.push({ k: kMax, p: evalPw(kMax, v, pPer) });
      const opt = optimize(v, dPct);
      return {
        k, per: pPer, dropPct: dPct, val: v, delta: deltaFromVal(v), power: p, k80, k90,
        totalUnits: enr.baseUnits, totalSubjects: enr.baseSubj,
        enrollUnits: enr.enrollUnits, enrollSubjects: enr.enrollSubj, extraDrop: enr.extraDrop,
        kMax, curve, opt,
      };
    };
    const apply = (kNew, valNew, opts) => {
      if (!canApply) return;
      const o = opts || {};
      const k = Math.max(2, Math.round(kNew));
      const pPer = d.unitsShared && !d.cross ? Math.max(1, Math.min(12, Math.round(o.per != null ? o.per : perNow))) : 1;
      const useDropPct = o.dropPct != null ? Math.min(50, Math.max(0, Number(o.dropPct) || 0)) : null;
      const baseUnits = d.cross ? k : arms * k;
      const baseSubj = d.cross ? k : (d.unitsShared ? baseUnits * pPer : baseUnits);
      let totalSubj, totalUnits, finalDropN;
      if (useDropPct !== null) {
        const enr = enrollCounts(baseUnits, pPer, useDropPct);
        totalSubj = enr.enrollSubj;
        totalUnits = enr.enrollUnits;
        finalDropN = enr.extraDrop;
      } else {
        finalDropN = dropN;
        totalSubj = baseSubj + dropN;
        totalUnits = baseUnits;
        if (d.unitsShared && !d.cross && dropN > 0) {
          totalUnits = Math.ceil(totalSubj / pPer);
          totalSubj = totalUnits * pPer;
        }
      }
      const ab = Object.assign({}, A('o_about') || {});
      delete ab.nd;
      if ((A('o_sex') || {}).id === 'both') {
        const curF = num(ab.nf), curM = num(ab.nm);
        const fracF = (curF + curM > 0) ? (curF / (curF + curM)) : 0.5;
        const fN = Math.max(1, Math.min(totalSubj - 1, Math.round(totalSubj * fracF)));
        const mN = Math.max(1, totalSubj - fN);
        ab.n = String(totalSubj); ab.nf = String(fN); ab.nm = String(mN);
      } else {
        ab.n = String(totalSubj);
      }
      setA('o_about', ab);
      if (d.unitsShared && !d.cross) {
        setA('o_per_holder', { v: String(pPer), nd: false });
        if (A('s_holders')) setA('s_holders', Object.assign({}, A('s_holders'), { v: String(totalUnits), nd: false }));
      }
      if (useDropPct !== null) {
        setA('s_drop', finalDropN > 0 ? { id: 'some', text: String(finalDropN) } : { id: 'none' });
      }
      if (hasSd && Number(valNew) > 0) {
        setA('r_smallest', Object.assign({}, A('r_smallest') || {}, { v: String(Number(Number(valNew).toPrecision(3))), unit: pct ? '%' : unit, nd: false }));
      }
      render();
    };
    const init = evalAt(Math.max(2, kNow), smVal);
    return {
      hasSd, canApply, pct, sdLead, sdCentre: sp ? sp.centre : 0, typical, unit, smVal,
      arms, dropN, dropPctNow, enrolledTotal: d.n, expectedFinish,
      kNow, kRaw, per: perNow, minPer, unitsShared: !!d.unitsShared, cross: !!d.cross, start,
      unitWord, subjWord: W.subjects || 'subjects', holderOne: W.holder || 'container', holderWord: W.holders || 'containers',
      measureLabel: slot('measure'), social,
      k80: init.k80, k90: init.k90, pNow: init.power,
      evalAt, optimize, apply,
    };
  }
  window.TrialPlayer = { copyAll: () => copyAll(), outsideFiles: () => outsideFiles(), saveOutside: w => saveOutside(w), outsideFacts: () => outsideFacts(), conductFacts: () => conductFacts(), state: () => st, design, detectable, powerExplorer, fill: s => fill(s), exportText: () => exportText(), exportObject: () => exportObject(), measures, inferredLoss, suggestions, resultsCSV: o => resultsCSV(o), susScore: () => susScore(), canBack: () => canBack(), flow: () => FLOW.map(f => f.id),
    // past-forms tests (25 Nov 2026): a screen's wording as it would be shown now, after the tense, the pack and the slots
    shown: id => { const f = FLOW.find(x => x.id === id); if (!f) return null; const q = ov(f), o = Array.isArray(q.options) || typeof q.options === 'string' ? options(q) : []; return { text: fill(q.text), nd: q.nd ? fill(q.nd) : null, why: q.why ? fill(q.why) : null, typein: q.typein ? fill(q.typein) : null, options: o.map(x => ({ id: x.id, label: x.label, typein: x.typein || null })) }; },
    // host page only (see HOST above)
    reopen, redraw: () => render(), goto: id => goto(id, true), parts: () => ({ study: studyParts(), question: questionParts(), plan: planParts() }), shownIds: () => FLOW.filter(f => shown(f)).map(f => f.id), pendingQuestions: o => pendingQuestions(o),
    context: () => outsideContext(), placeOf: o => (o && Number.isInteger(o.at) ? placeMap(o)(o.at) : 0), /* a saved run's place in this flow (remap), for a host reading runs it has not loaded */ about: () => ({ main: mainMeasure(), aim: aimText(), pack: P() ? { id: P().id, name: P().name, words: P().words } : null }) };
  document.addEventListener('DOMContentLoaded', init);
})();
