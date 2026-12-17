/* Tally session tester: session files. A session file is the question file format plus a "settings" block and,
   optionally, its own "packs". It is untrusted: it is parsed as JSON only, checked here, and every text from it is
   escaped by the engine before it reaches the page. Runs before engine.js and swaps in the stored session file.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const STORE = 'tally.tester.session.v1';
  const STATE = 'tally.tester.v1';
  const MAX_BYTES = 2 * 1024 * 1024;
  const TYPES = ['choice', 'multi', 'text', 'number', 'form', 'names', 'nod', 'summary', 'picture', 'number_can_do', 'stamp'];
  const RESERVED = ['start', 'sus', 'finish', 'end', 'saved', 'general', 'numbers'];
  const ID = /^(?!(?:__proto__|constructor|prototype)$)[A-Za-z0-9_-]{1,60}$/;
  const SETTINGS = { version: 80, title: 120, notice: 4000, last: 4000, email: 200, numbers: 3 };
  const EMAIL = /^[^\s@<>"'`?&=#%]+@[^\s@<>"'`?&=#%]+\.[^\s@<>"'`?&=#%]+$/;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const isStr = v => typeof v === 'string';
  // Security C (19 November 2026): every name Object.prototype carries (toString, valueOf, hasOwnProperty, ...), as a
  // key or as an "id", is refused, so no lookup by a name from the file can reach a built-in function.
  const BAD_KEYS = ['prototype'].concat(Object.getOwnPropertyNames(Object.prototype));
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // FNV-1a: a short fingerprint that tells one session file from another (not a security check).
  function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }

  // Every field of a session-file pack, by type and size (audit U, finding 3). A field not listed here is refused,
  // so nothing the engine does not expect reaches it; the built-in packs all pass (test/session-pack.test.mjs).
  const LINE = (v, max) => isStr(v) && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
  // obs_groups and obs_pairs are lists the engine works out (engine.js, options()); without them the built-in
  // questions could not be opened as a session file (make-pack-session.mjs, 18 November 2026).
  const LIST_NAME = /^(?:usual_for_form|chosen_measures|sampled_measures|typed_measures|aim_options|obs_groups|obs_pairs|other_lines|measures|given_forms|[A-Za-z0-9_-]{1,52}_options)$/;
  const UNITS_NAME = /^[A-Za-z0-9_-]{1,54}_units$/;
  const KINDS = ['number', 'count', 'score', 'time', 'yesno', 'category', 'ask'];
  // format and version: the versioned field pack format (source/web/field.js, 28 Nov 2026)
  const PACK_NUMS = { format: [1, 1000], version: [1, 1000000000], default_per_holder: [1, 1000], default_per_origin: [1, 1000], large_n: [1, 1000000], max_one_origin: [1, 1000000] };
  const PACK_TEXTS = { name: 200, field: 200, social_why: 2000, social_more: 2000, records_more: 2000 };
  const optList = (v, max) => Array.isArray(v) && v.length <= max && v.every(o => isObj(o) && LINE(o.id, 60) && LINE(o.label, 200) && Object.keys(o).every(k => k === 'id' || k === 'label' || (k === 'note' && LINE(o.note, 400)) || (k === 'made' && typeof o.made === 'boolean')));
  function checkPack(p, say) {
    const bad = (k, what) => say(`In pack "${p.id}", "${k}" ${what}.`);
    for (const [k, v] of Object.entries(p)) {
      if (k === 'id' || k === 'words') continue;
      if (own(PACK_TEXTS, k)) { if (!isStr(v) || v.length > PACK_TEXTS[k]) bad(k, `must be text (up to ${PACK_TEXTS[k]} characters)`); }
      else if (/_note$/.test(k) && k.length <= 60) { if (!isStr(v) || v.length > 2000) bad(k, 'must be text (up to 2000 characters)'); }
      else if (own(PACK_NUMS, k)) { const [lo, hi] = PACK_NUMS[k]; if (!Number.isInteger(v) || v < lo || v > hi) bad(k, `must be a whole number from ${lo} to ${hi}`); }
      else if (k === 'features') {
        if (Object.keys(v).length > 40) bad(k, 'has too many entries (up to 40)');
        for (const [f, x] of Object.entries(v)) if (!ID.test(f) || (typeof x !== 'boolean' && !(f === 'housing' && ['always', 'choice', 'none'].includes(x)))) { bad(k, `has a bad entry "${f}": each is true or false, and "housing" is "always", "choice" or "none"`); break; }
      }
      else if (/_options$/.test(k) && ID.test(k)) { if (!optList(v, 50)) bad(k, 'must be a list of up to 50 options, each with an "id" and a "label" (one line each)'); }
      else if (/_units$/.test(k) && ID.test(k)) { if (!Array.isArray(v) || !v.length || v.length > 20 || !v.every(u => LINE(u, 40))) bad(k, 'must be a list of 1 to 20 units, each one line of up to 40 characters'); }
      else if (k === 'measures') {
        if (!Array.isArray(v) || v.length > 50 || !v.every(m => isObj(m) && LINE(m.id, 60) && LINE(m.label, 200) && KINDS.includes(m.kind) && (m.unit === undefined || LINE(m.unit, 40)) && (m.noun === undefined || LINE(m.noun, 200)) && (m.auto === undefined || typeof m.auto === 'boolean') && (m.event === undefined || LINE(m.event, 60)) && (m.all_reach === undefined || typeof m.all_reach === 'boolean') && (m.sample === undefined || typeof m.sample === 'boolean') && (m.sample_of === undefined || LINE(m.sample_of, 60)) && (m.usual_change === undefined || (isObj(m.usual_change) && LINE(m.usual_change.text, 200) && LINE(m.usual_change.source, 200) && Object.keys(m.usual_change).every(x => ['text', 'source'].includes(x)))) && Object.keys(m).every(x => ['id', 'label', 'kind', 'unit', 'noun', 'auto', 'sample', 'sample_of', 'usual_change', 'event', 'all_reach'].includes(x))))
          bad(k, `must be a list of up to 50 measures, each with an "id", a "label" and a "kind" (${KINDS.join(', ')}), and optionally a "unit", a "noun", "auto", an "event" and "all_reach" (true or false)`);
      }
      else if (k === 'given_forms') {
        if (!Array.isArray(v) || v.length > 50 || !v.every(g => isObj(g) && LINE(g.id, 60) && LINE(g.label, 200) && (g.usual === undefined || (Array.isArray(g.usual) && g.usual.length <= 20 && g.usual.every(u => LINE(u, 200)))) && Object.entries(g).every(([x, y]) => ['id', 'label', 'usual'].includes(x) || (['made', 'vehicle', 'reach', 'food', 'replaces', 'live'].includes(x) && typeof y === 'boolean') || (['replaces_eg', 'usual_name', 'give_q'].includes(x) && LINE(y, 200)) || (x === 'vehicle_is' && ['food', 'water'].includes(y)))))
          bad(k, 'must be a list of up to 50 forms, each with an "id" and a "label", optionally "usual" (a list of one-line texts), made, vehicle, reach, food, replaces, live (true or false), replaces_eg, usual_name, give_q (one line each) and vehicle_is ("food" or "water")');
      }
      else if (k === 'overrides') {
        if (!isObj(v) || Object.keys(v).length > 2000) { bad(k, 'must be a block of screen ids'); continue; }
        for (const [sid, o] of Object.entries(v)) {
          const fine = ID.test(sid) && isObj(o) && (o.text === undefined || (isStr(o.text) && o.text.length <= 4000)) && (o.options === undefined || (isObj(o.options) && Object.keys(o.options).length <= 50 && Object.entries(o.options).every(([oid, l]) => ID.test(oid) && LINE(l, 200)))) && (o.text_done === undefined || (isStr(o.text_done) && o.text_done.length <= 4000)) && (o.options_done === undefined || (isObj(o.options_done) && Object.keys(o.options_done).length <= 50 && Object.entries(o.options_done).every(([oid, l]) => ID.test(oid) && LINE(l, 200)))) && Object.keys(o).every(x => ['text', 'options', 'text_done', 'options_done'].includes(x));
          if (!fine) { bad(k, `has a bad entry "${String(sid).slice(0, 60)}": each screen id holds an optional "text" (up to 4000 characters) and optional "options" (option id: one-line label), and for a finished study "text_done" and "options_done" the same way`); break; }
        }
      }
      else say(`In pack "${p.id}", "${String(k).slice(0, 60)}" is not a pack field.`);
    }
    if (Object.keys(p.words).length > 200) bad('words', 'has too many entries (up to 200)');
    for (const [k, v] of Object.entries(p.words)) if (!ID.test(k) || !LINE(v, 200)) { say(`In pack "${p.id}", the word "${String(k).slice(0, 60)}" must be one line of text (up to 200 characters).`); break; }
  }
  // Size in UTF-8 bytes, as a file on disk is counted (audit U, finding 9): the engine checks the file's size first.
  function bytes(s) { if (s.length > MAX_BYTES) return s.length; let b = 0; for (const ch of s) { const c = ch.codePointAt(0); b += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return b; }

  // Returns { ok, problems, data }. Problems are plain sentences for the trialist; the first is shown.
  function check(text) {
    const problems = [], say = p => { if (problems.length < 20) problems.push(p); };
    if (!isStr(text)) return { ok: false, problems: ['The file could not be read.'] };
    if (bytes(text) > MAX_BYTES) return { ok: false, problems: ['The file is too large for a session file (over 2 MB).'] };
    let data, badKey = '';
    try { data = JSON.parse(text, (k, v) => { if (BAD_KEYS.includes(k) || (k === 'id' && BAD_KEYS.includes(v))) badKey = k === 'id' ? v : k; return v; }); }
    catch (e) { return { ok: false, problems: ['The file is not a session file: it is not valid JSON.'] }; }
    if (badKey) return { ok: false, problems: [`The file uses a name that is not allowed ("${badKey}").`] };
    if (!isObj(data)) return { ok: false, problems: ['The file is not a session file: it has no sections or screens.'] };
    const sections = data.sections, screens = data.screens;
    if (!Array.isArray(sections) || !sections.length) say('The file has no sections.');
    if (!Array.isArray(screens) || !screens.length) say('The file has no screens.');
    if (problems.length) return { ok: false, problems };
    if (sections.length > 30) say('The file has more than 30 sections.');
    if (screens.length > 2000) say('The file has more than 2000 screens.');
    if (data.unit_names !== undefined && !(isObj(data.unit_names) && Object.keys(data.unit_names).length <= 200 && Object.entries(data.unit_names).every(([k, v]) => k.length <= 40 && !BAD_KEYS.includes(k) && isStr(v) && v.length <= 60 && !/[\r\n]/.test(v)))) say('"unit_names" must map each unit (up to 40 characters) to its name in words (one line, up to 60).');
    const secIds = new Set();
    sections.forEach((s, i) => {
      const n = `Section ${i + 1}`;
      if (!isObj(s)) return say(`${n} is not written as a section.`);
      if (!isStr(s.id) || !ID.test(s.id)) return say(`${n} needs an "id" of letters, digits, _ or - (up to 60).`);
      if (secIds.has(s.id)) say(`Two sections share the id "${s.id}".`);
      secIds.add(s.id);
      if (!isStr(s.title) || !s.title.trim() || s.title.length > 200) say(`Section "${s.id}" needs a "title" (up to 200 characters).`);
      for (const k of ['opening', 'sub', 'before', 'done']) if (s[k] !== undefined && (!isStr(s[k]) || s[k].length > 2000)) say(`In section "${s.id}", "${k}" must be text (up to 2000 characters).`);
      for (const k of ['dashboard', 'stop', 'lock']) if (s[k] !== undefined && typeof s[k] !== 'boolean') say(`In section "${s.id}", "${k}" must be true or false.`);
    });
    const ids = new Set(), used = new Set();
    screens.forEach((q, i) => {
      const n = `Screen ${i + 1}`;
      if (!isObj(q)) return say(`${n} is not written as a screen.`);
      if (!isStr(q.id) || !ID.test(q.id)) return say(`${n} needs an "id" of letters, digits, _ or - (up to 60).`);
      if (RESERVED.includes(q.id) || /^(open_|dash_|sus_)/.test(q.id)) say(`The screen id "${q.id}" is kept for the tester itself.`);
      if (ids.has(q.id)) say(`Two screens share the id "${q.id}".`);
      ids.add(q.id);
      if (!secIds.has(q.section)) say(`Screen "${q.id}" names a section that is not in the file.`); else used.add(q.section);
      if (!TYPES.includes(q.type)) say(`Screen "${q.id}" has an unknown type. Use one of: ${TYPES.join(', ')}.`);
      if (!isStr(q.text) || q.text.length > 4000) say(`Screen "${q.id}" needs a "text" (up to 4000 characters).`);
      // past forms (25 Nov 2026): the finished-study wording beside the planned one, checked like the planned one
      if (q.text_done !== undefined && !(isStr(q.text_done) && q.text_done.length <= 4000)) say(`Screen "${q.id}": "text_done" must be a text of up to 4000 characters.`);
      for (const k of ['nd_done', 'why_done', 'typein_done']) if (q[k] !== undefined && !(isStr(q[k]) && q[k].length <= 1000)) say(`Screen "${q.id}": "${k}" must be a text of up to 1000 characters.`);
      if (Array.isArray(q.options) && q.options.some(o => isObj(o) && ((o.label_done !== undefined && !isStr(o.label_done)) || (o.typein_done !== undefined && !isStr(o.typein_done))))) say(`Screen "${q.id}": an option's "label_done" and "typein_done" must be texts.`);
      if ((q.type === 'choice' || q.type === 'multi')) {
        if (Array.isArray(q.options)) { if (!q.options.length) say(`Screen "${q.id}" has an empty list of options.`); q.options.forEach(o => { if (!isObj(o) || !isStr(o.id) || !isStr(o.label)) say(`Screen "${q.id}": every option needs an "id" and a "label".`); }); }
        else if (!isStr(q.options)) say(`Screen "${q.id}" needs "options".`);
      }
      // A screen may name a pack list by its field name (audit U review): only list fields, so the engine never maps text.
      if (isStr(q.options) && !LIST_NAME.test(q.options)) say(`Screen "${q.id}": "options" must be a list or the name of a pack list (usual_for_form, chosen_measures, sampled_measures, typed_measures, aim_options, obs_groups, obs_pairs, measures, given_forms or a name ending in _options).`);
      if (q.units !== undefined && !(isStr(q.units) && UNITS_NAME.test(q.units))) say(`Screen "${q.id}": "units" must name a pack list ending in _units.`);
      if (q.units_more !== undefined && !(Array.isArray(q.units_more) && q.units_more.length <= 50 && q.units_more.every(u => LINE(u, 40)))) say(`Screen "${q.id}": "units_more" must be a list of up to 50 units, each one line of up to 40 characters.`);
      if (Array.isArray(q.fields) && q.fields.some(f => isObj(f) && ((f.units !== undefined && !(isStr(f.units) && UNITS_NAME.test(f.units))) || (f.options !== undefined && !(isStr(f.options) && /^[A-Za-z0-9_-]{1,52}_options$/.test(f.options)))))) say(`Screen "${q.id}": a field's "units" must name a pack list ending in _units, and its "options" one ending in _options.`);
      if (q.extra !== undefined && (!Array.isArray(q.extra) || q.extra.some(o => !isObj(o) || !isStr(o.id) || !isStr(o.label)))) say(`Screen "${q.id}": every extra option needs an "id" and a "label".`);
      if (q.type === 'form' && (!Array.isArray(q.fields) || q.fields.some(f => !isObj(f) || !isStr(f.id) || !isStr(f.kind) || !isStr(f.label)))) say(`Screen "${q.id}" needs "fields", each with an "id", a "kind" and a "label".`);
      if (q.type === 'names' && (!isStr(q.none) || !isStr(q.later))) say(`Screen "${q.id}" needs "none" and "later" texts.`);
      if (q.max !== undefined && !(Number.isInteger(q.max) && q.max >= 1 && q.max <= 1000)) say(`Screen "${q.id}": "max" must be a whole number from 1 to 1000.`);
      if (q.when !== undefined && (!Array.isArray(q.when) || q.when.some(c => !isObj(c)))) say(`Screen "${q.id}": "when" must be a list of conditions.`);
      // trial 6 fixes 2 and 14 (ported 19 November 2026): a screen asked once for each chosen measure, and the measure's unit or per cent
      if (q.each !== undefined && q.each !== 'measure') say(`Screen "${q.id}": "each" can only be "measure".`);
      if (q.unit_from !== undefined && !['measure', 'measure_pct'].includes(q.unit_from)) say(`Screen "${q.id}": "unit_from" must be "measure" or "measure_pct".`);
      if (q.nd_show !== undefined && !(isStr(q.nd_show) && q.nd_show.length <= 1000)) say(`Screen "${q.id}": "nd_show" must be a text of up to 1000 characters.`);
      if (q.recommend !== undefined && (!Array.isArray(q.recommend) || q.recommend.some(r => !isObj(r) || !isStr(r.pick) || !isStr(r.why)))) say(`Screen "${q.id}": each "recommend" rule needs a "pick" and a "why".`);
    });
    secIds.forEach(id => { if (!used.has(id)) say(`Section "${id}" has no screens.`); });
    if (data.settings !== undefined) {
      if (!isObj(data.settings)) say('"settings" must be a block of named values.');
      else for (const [k, v] of Object.entries(data.settings)) {
        if (!own(SETTINGS, k)) { say(`"${k}" is not a setting. Settings are: ${Object.keys(SETTINGS).join(', ')}.`); continue; }
        if (!isStr(v) || v.length > SETTINGS[k]) say(`The setting "${k}" must be text (up to ${SETTINGS[k]} characters).`);
        else if (k === 'email' && v && !EMAIL.test(v)) say('The setting "email" is not an email address.');
        else if (k === 'numbers' && v !== 'on' && v !== 'off') say('The setting "numbers" must be "on" or "off".');
      }
    }
    if (data.packs !== undefined) {
      const list = Array.isArray(data.packs) ? data.packs : isObj(data.packs) ? Object.values(data.packs) : null;
      if (!list || !list.length) say('"packs" must hold at least one pack.');
      else if (list.length > 30) say('"packs" may hold up to 30 packs.');
      else { const pids = new Set(); list.forEach((p, i) => {
        if (!isObj(p) || !isStr(p.id) || !ID.test(p.id) || !isStr(p.name) || !isObj(p.words) || !isObj(p.features)) return say(`Pack ${i + 1} needs an "id", a "name", "words" and "features".`);
        if (pids.has(p.id)) say(`Two packs share the id "${p.id}".`); pids.add(p.id);
        checkPack(p, say);
      }); }
    }
    // kinds (D2, 1 Dec 2026): the feature switches the screen n_kind's answer gives the plain words, by answer id; the same rules as a pack's features
    if (data.kinds !== undefined) {
      if (!isObj(data.kinds) || Object.keys(data.kinds).length > 30) say('"kinds" must be a block of up to 30 kinds of field.');
      else for (const [id, k] of Object.entries(data.kinds)) {
        if (!ID.test(id) || id in Object.prototype || !isObj(k) || !isObj(k.features) || Object.keys(k.features).length > 40) { say(`The kind "${String(id).slice(0, 60)}" needs "features", a block of up to 40 switches.`); continue; }
        if (k.species !== undefined && typeof k.species !== 'boolean') say(`In kind "${id}", "species" must be true or false.`);
        if (k.from !== undefined && !LINE(k.from, 60)) say(`In kind "${id}", "from" must be one line of text.`);
        for (const [f, x] of Object.entries(k.features)) if (!ID.test(f) || f in Object.prototype || (typeof x !== 'boolean' && !(f === 'housing' && ['always', 'choice', 'none'].includes(x)))) { say(`In kind "${id}", "features" has a bad entry "${String(f).slice(0, 60)}": each is true or false, and "housing" is "always", "choice" or "none".`); break; }
      }
    }
    for (const k of ['version', 'about']) if (data[k] !== undefined && !isStr(data[k])) say(`"${k}" must be text.`);
    return problems.length ? { ok: false, problems } : { ok: true, problems: [], data };
  }

  function packsOf(data) {
    if (!data.packs) return null;
    const list = Array.isArray(data.packs) ? data.packs : Object.values(data.packs), out = {};
    list.forEach(p => { out[p.id] = Object.assign({ measures: [], given_forms: [] }, p); }); return out;
  }

  // The stored session file, if any, replaces the built-in questions before the engine starts.
  const builtIn = { questions: window.TRIAL_QUESTIONS, packs: window.TRIAL_PACKS };
  let current = null, storedProblem = '';
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const o = JSON.parse(raw), r = o && isStr(o.text) ? check(o.text) : { ok: false, problems: ['The stored session file is damaged.'] };
      if (r.ok) current = { name: isStr(o.name) ? o.name.slice(0, 200) : 'session file', key: hash(o.text), data: r.data };
      else storedProblem = r.problems[0] + ' The built-in questions are used instead.';
    }
  } catch (e) { storedProblem = 'The stored session file could not be read. The built-in questions are used instead.'; }
  if (current) {
    window.TRIAL_QUESTIONS = current.data;
    const p = packsOf(current.data); if (p) window.TRIAL_PACKS = p;
  }
  const s = (current && current.data.settings) || {};
  const settings = {
    version: s.version || (current ? current.data.version : builtIn.questions.version) || '',
    title: s.title || 'Tally question trial',
    notice: s.notice || '',
    last: s.last || 'Thank you. Please save your results and send the file back.',
    email: s.email || '',
    numbers: s.numbers === 'off' ? 'off' : 'on', // "off": the numbers screen keeps only the two file buttons (numbers.js)
  };
  const key = current ? 's' + current.key : 'default';

  // Opens a new session file: stored, its own run started fresh, then the page reloads to use it.
  // A file opened before carries on with its own run (Save results writes every file's run); a new one starts with the
  // participant code already typed (code).
  function open(name, text, code) {
    const r = check(text); if (!r.ok) return r;
    const k = 's' + hash(text);
    if (k === key) return { ok: false, same: true, problems: ['This session file is already open.'] };
    try {
      if (!localStorage.getItem(STATE + '.' + k) && isStr(code) && code.trim()) localStorage.setItem(STATE + '.' + k, JSON.stringify({ visits: [], participant: code.slice(0, 40) }));
      localStorage.setItem(STORE, JSON.stringify({ name: String(name || 'session file').slice(0, 200), text }));
    } catch (e) { return { ok: false, problems: ['The browser would not keep this session file (not enough room).'] }; }
    return { ok: true, problems: [] };
  }

  // The run saved in this browser, type-checked (audit U, finding 8): a top-level field of the wrong type is replaced
  // by its fresh value, answers and notes of the wrong shape are dropped, and the pack must be one in use.
  function cleanState(o, base) {
    if (!isObj(o) || !Array.isArray(o.visits)) return base;
    const out = Object.assign({}, base), int = v => Number.isInteger(v) && v >= 0 && v < 1e6;
    const objs = ['answers', 'notes', 'rec', 'visitN', 'sus'], strs = ['general', 'participant'];
    if (o.pack === null || (isStr(o.pack) && ID.test(o.pack) && Object.prototype.hasOwnProperty.call(window.TRIAL_PACKS || {}, o.pack))) out.pack = o.pack;
    if (int(o.at)) out.at = o.at;
    // by shape (security C): a key Object.prototype carries is dropped; marks are true, visit counts whole numbers,
    // usability ratings 1 to 5
    const keep = (v, fine) => Object.fromEntries(Object.entries(v).filter(([k, x]) => !BAD_KEYS.includes(k) && fine(x)));
    const shape = { answers: () => true, notes: () => true, rec: x => typeof x === 'boolean', visitN: int, sus: x => Number.isInteger(x) && x >= 1 && x <= 5 };
    for (const k of objs) if (isObj(o[k])) out[k] = keep(o[k], shape[k]);
    // Answers the engine reads by shape: ids a list of texts; id, text and unit texts. Any other shape is dropped.
    const textish = v => v === undefined || isStr(v) || Number.isFinite(v);
    if (isObj(o.answers)) out.answers = Object.fromEntries(Object.entries(out.answers).filter(([, a]) => a === null || isStr(a) || Number.isFinite(a) || typeof a === 'boolean' || (isObj(a) && (a.ids === undefined || (Array.isArray(a.ids) && a.ids.every(isStr))) && textish(a.id) && textish(a.text) && textish(a.unit) && textish(a.v))));
    if (isObj(o.notes)) out.notes = Object.fromEntries(Object.entries(out.notes).filter(([, v]) => isStr(v)));
    for (const k of strs) if (isStr(o[k])) out[k] = o[k].slice(0, 100000);
    if (typeof o.stopped === 'boolean') out.stopped = o.stopped;
    if (Array.isArray(o.history)) out.history = o.history.filter(int);
    if (Array.isArray(o.known)) out.known = o.known.filter(v => isStr(v) && ID.test(v)).slice(0, 50); // screens the way in answered (faults.md E task 2)
    out.visits = o.visits.filter(isObj);
    const c = o.cur;
    if (isObj(c) && isStr(c.screen) && ['start', 'last', 'active', 'idle'].every(k => Number.isFinite(c[k])) && ['back', 'next', 'anyway', 'rage'].every(k => c[k] === undefined || Number.isFinite(c[k])) && ['vals', 'rageOn', 'unclear', 'confusing'].every(k => Array.isArray(c[k]))) out.cur = c;
    if (o.returnTo === null || int(o.returnTo)) out.returnTo = o.returnTo;
    if (o.advice === null || isStr(o.advice)) out.advice = o.advice;
    if (typeof o.moreUnits === 'boolean') out.moreUnits = o.moreUnits;
    if (Number.isFinite(o.susAt)) out.susAt = o.susAt;
    if (int(o.flowV)) out.flowV = o.flowV;   // the flow's version a saved place belongs to (engine.js remap, 8 December 2026): kept, so a place is moved once
    // Earlier runs' usability scales (Start again) and the run number: anything of another shape is dropped.
    if (Number.isInteger(o.run) && o.run >= 1 && o.run < 1e6) out.run = o.run;
    const rating = v => Number.isInteger(v) && v >= 1 && v <= 5;
    if (Array.isArray(o.susRuns)) out.susRuns = o.susRuns.filter(r => isObj(r) && Number.isInteger(r.run) && isObj(r.sus) && Object.values(r.sus).every(rating) && (r.at === undefined || Number.isFinite(r.at))).slice(0, 1000);
    return out;
  }

  window.TrialSession = {
    check, hash, open, settings, storedProblem, maxBytes: MAX_BYTES, cleanState,
    isOpen: text => 's' + hash(String(text)) === key,
    stateKey: STATE + '.' + key, statePrefix: STATE + '.',
    fileName: current ? current.name : 'Built-in questions',
    custom: !!current,
  };
})();
