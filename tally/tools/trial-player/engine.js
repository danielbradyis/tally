/* Tally trial player: runs the general questions (questions.json) with one field's vocabulary pack.
   A trial tool, not the program. Wording lives in the data files; this file never names a field.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const Q = window.TRIAL_QUESTIONS, PACKS = window.TRIAL_PACKS, S = window.Stats;
  const KEY = 'tally.trial.v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const low = s => s && !/^[A-Z0-9]{2}|^[A-Z]-/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;

  let st = fresh(null);
  function fresh(pack) { return { pack, at: -1, answers: {}, notes: {}, history: [], rec: {}, stopped: false, general: '' }; }
  function save() { try { localStorage.setItem(KEY + '.' + st.pack, JSON.stringify(st)); localStorage.setItem(KEY + '.last', st.pack); } catch (e) { } }
  function load(pack) { try { const s = localStorage.getItem(KEY + '.' + pack); if (s) { const o = JSON.parse(s); if (o && o.pack === pack) return o; } } catch (e) { } return fresh(pack); }
  const P = () => PACKS[st.pack];
  const A = id => st.answers[id];

  // ---------- the flow: a tile before each section, then its screens, then the end ----------
  const FLOW = [], EACH_MAX = 8;
  Q.sections.forEach((s, i) => {
    FLOW.push({ id: 'open_' + s.id, type: 'open', section: s.id });
    Q.screens.filter(q => q.section === s.id).forEach(q => {
      if (q.each !== 'measure') return FLOW.push(q);
      // One copy per chosen measure: {each_x} becomes {eachN_x}, and every Tally fact in "when" gets the measure's place.
      for (let i = 0; i < EACH_MAX; i++) {
        const sw = t => typeof t === 'string' ? t.replace(/\{(E|e)ach_/g, (m, e) => '{' + e + 'ach' + i + '_') : t;
        FLOW.push(Object.assign({}, q, { id: q.id + '_' + i, base: q.id, text: sw(q.text), lead: sw(q.lead), when: (q.when || []).map(c => c.c ? Object.assign({}, c, { i }) : c), options: Array.isArray(q.options) ? q.options.map(o => Object.assign({}, o, { label: sw(o.label), typein: sw(o.typein) })) : q.options }));
      }
    });
    FLOW.push({ id: i === Q.sections.length - 1 ? 'end' : 'dash_' + s.id, type: 'dash', section: s.id, last: i === Q.sections.length - 1 });
  });

  // ---------- facts Tally works out ----------
  const about = () => (A('o_about') || {});
  const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const form = () => { const a = A('o_form'); return a && P().given_forms.find(f => f.id === a.id); };
  function measures() {
    const a = A('o_measures'); if (!a) return [];
    const list = (a.ids || []).map(id => P().measures.find(m => m.id === id)).filter(Boolean).map(m => ({ id: m.id, label: m.label, kind: m.kind, unit: m.unit, packUnit: m.unit, auto: !!m.auto, sample: !!m.sample, sample_of: m.sample_of, usual_change: m.usual_change }));
    if (a.text) a.text.split(/,| and /).map(s => s.trim()).filter(Boolean).forEach((t, i) => list.push({ id: 'typed' + i, label: t, kind: 'ask', typed: true }));
    const ts = A('s_sample'); list.forEach(m => { if (m.typed && ts && (ts.ids || []).includes(m.id)) m.sample = true; });
    // The unit the user confirmed or typed on the unit screen for that measure (fix 2).
    list.forEach((m, i) => {
      const u = A('o_unit_' + i), w = A('o_unitask_' + i);
      if (m.packUnit && u && u.id === 'other' && u.text && u.text.trim()) m.unit = u.text.trim();
      if (!m.packUnit && w && w.id === 'unit' && w.text && w.text.trim()) m.unit = w.text.trim();
    });
    return list;
  }
  function mainMeasure() {
    const ms = measures(); if (!ms.length) return null;
    const m = A('q_main'); if (m && m.id !== 'several' && ok(Q.screens.find(s => s.id === 'q_main').when)) { const f = ms.find(x => x.id === m.id); if (f) return f; }
    const am = aimInfo().measure; if (am) { const f = ms.find(x => x.id === am); if (f) return f; }
    return aimText() ? aimMeasure() : ms[0];
  }
  // The aim: one of the likely questions Tally built from earlier answers, or the user's own words.
  function aimInfo() {
    const a = A('q_aim'); if (!a) return {};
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
      if (ms.length > 1) list.push({ id: 'all', label: `Does ${g} change ${andList(ms.map(m => low(m.label))).replace(/ and ([^,]*)$/, ' or $1')}?` });
      return list;
    }
    return ms.map(m => ({ id: 'm_' + m.id, measure: m.id, label: `How much does ${low(m.label)} vary between ${P().words.subjects}?` }));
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
    const per = d.unitsShared ? Math.max(1, Math.round(d.n / Math.max(1, d.H))) : 1;
    const say = d.unitsShared ? (d.Hassumed ? `your ${d.n} ${W.subjects}, about ${per} to a ${W.holder}` : `your ${d.n} ${W.subjects} in ${d.H} ${W.holders}`) : `your ${d.n} ${W.subjects}`;
    return { k: d.k, cross: d.cross, per, say, d };
  }
  // Extra subjects needed for a question tested at a stricter level to keep the same strength.
  function extraFor(alpha) {
    const s = strength(); if (!s || s.k < 2) return null;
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
  function aimMeasure() {
    const ms = measures(), aim = aimText().toLowerCase();
    return ms.find(m => aim.includes(m.label.toLowerCase())) || ms.find(m => m.label.toLowerCase().split(/\s+/).some(w => w.length > 3 && aim.includes(w))) || ms[0];
  }
  const sampled = () => measures().filter(m => m.sample);
  const differs = () => (A('o_differs') || {}).id === 'yes';
  const cross = () => (A('o_cross') || {}).id === 'both';
  const together = () => P().features.housing === 'always' || (A('o_together') || {}).id === 'together';
  const shared = () => ['shared', 'nd'].includes((A('o_reach') || {}).id) ||   /* Not sure: each holder counts as one (plan-novice L4d) */
    (P().features.housing === 'always' && !!P().words.holder && (A('o_reach') || {}).id !== 'each');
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
    return { n, nf, nm, sides, nGiven, H, Hassumed, grouped, unitsShared, k, cross: cross() };
  }
  // Power of a two-sided t test at level alpha, noncentral t, by integrating over the chi-square of the spread.
  function power(d, df, scale, alpha) {
    const c = S.tInv(1 - alpha / 2, df), delta = d * scale, lg = S.lnGamma(df / 2);
    const top = df + 12 * Math.sqrt(2 * df) + 40, N = 4000, h = top / N; let sum = 0;
    for (let i = 1; i < N; i++) {
      const v = i * h, w = (i % 2 ? 4 : 2);
      const dens = Math.exp((df / 2 - 1) * Math.log(v) - v / 2 - (df / 2) * Math.LN2 - lg);
      const r = c * Math.sqrt(v / df);
      sum += w * dens * (S.normSf(r - delta) + S.normSf(r + delta));
    }
    return sum * h / 3;
  }
  function detectable(k, paired, alpha) {
    const df = paired ? k - 1 : 2 * k - 2; if (df < 1) return NaN;
    return detectableDS(df, paired ? Math.sqrt(k) : Math.sqrt(k / 2), alpha);
  }
  function detectableDS(df, scale, alpha) {
    if (df < 1) return NaN;
    let lo = 0.01, hi = 20;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (power(mid, df, scale, alpha) < 0.8) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  window.TrialPower = { power, detectable, detectableDS };

  const C = {
    has_n: () => num(about().n) > 0,
    kind_unknown: () => { const m = mainMeasure(); return !!m && m.kind === 'ask'; },
    has_measure: () => measures().length > 0,
    reach_asked: () => differs() && form() && form().reach && !!P().words.holder && P().features.housing !== 'none' && (A('o_together') || {}).id !== 'alone',
    not_cross: () => !cross(),
    many_measures: () => measures().length > 1,
    both_sexes: () => P().features.sexes && num(about().nf) > 0 && num(about().nm) > 0,
    aim_names_sex: () => /\b(female|male|females|males|sex|sexes|women|men|girls|boys)\b/i.test(aimText()),
    aim_open: () => { const a = aimInfo(); return !a.measure; },
    one_number_measure: () => !!numberMeasure(),
    sex_can_ask: () => { const x = sexDetectable(); return Number.isFinite(x) && x <= 1; },
    repeated: () => ['startend', 'daily', 'weekly', 'logged', 'other'].includes((A('o_when') || {}).id),
    aim_names_speed: () => /\b(fast|faster|rate|speed|quick|quickly)\b/i.test(aimText()),
    together: () => together() && !!P().words.holder,
    related_known: () => { const r = about().related; return !!r && r !== 'dk'; },
    form_made: () => differs() && !!form() && !!form().made,
    form_in_food: () => differs() && !!form() && !!form().food,
    form_vehicle: () => differs() && !!form() && !!form().vehicle,
    measure_auto: () => !!(mainMeasure() && mainMeasure().auto),
    n_large: () => num(about().n) >= (P().large_n || 200),
    n_small: () => num(about().n) < (P().large_n || 200),
    usual_not_matched: () => { const u = A('o_usual'); const o = u && options(Q.screens.find(s => s.id === 'o_usual')).find(o => o.id === u.id); return !(o && /looks|same pill|same procedure/.test(o.label)); },
    one_per_holder: () => { const d = design(); return d.grouped && !d.Hassumed && d.n > 0 && d.H >= d.n; },
    no_holder: () => !P().words.holder,
    not_together: () => !(together() && !!P().words.holder),
    has_sample: () => sampled().length > 0,
    many_sampled: () => sampled().length > 1,
    typed_measure: () => measures().some(m => m.typed),
    form_replaces: () => differs() && !!form() && !!form().replaces,
    not_replaces: () => !(differs() && !!form() && !!form().replaces),
    form_live: () => differs() && !!form() && !!form().live,
    excl_any: () => { const a = A('r_other_excl'); return !!a && (((a.ids || []).some(x => x !== 'none')) || !!(a.text && a.text.trim())); },
    each_unit_known: i => { const m = measures()[i]; return !!m && !!m.packUnit; },
    each_unit_unknown: i => { const m = measures()[i]; return !!m && !m.packUnit && ['number', 'ask'].includes(m.kind); },
  };
  function ok(conds) {
    return (conds || []).every(c => {
      if (c.f) { const v = P().features[c.f]; return c.is !== undefined ? v === c.is : !!v; }
      if (c.w) return !!P().words[c.w];
      if (c.p) return Array.isArray(P()[c.p]) && P()[c.p].length > 0;
      if (c.a) { const v = A(c.a); return !!v && c.is.includes(v.id); }
      if (c.c) return !!(C[c.c] && C[c.c](c.i));
      if (c.fv) return c.is.includes((A('o_about') || {})[c.fv]);
      return true;
    });
  }
  const shown = q => q.type === 'open' || q.type === 'dash' || ok(q.when);

  // ---------- words ----------
  function slot(name) {
    const W = P().words, d = design();
    if (W[name] !== undefined) return W[name];
    switch (name) {
      case 'social_why': return P().social_why || '';
      case 'given': return A('o_given') || 'it';
      case 'pick_bias': return 'the most promising-looking ' + W.subjects;
      case 'other_name': { const u = usualText(); return u || 'without ' + (A('o_given') || 'it'); }
      case 'measure': { const m = mainMeasure(); return m ? low(m.label) : 'what you measure'; }
      case 'aim_measure': { const m = aimMeasure(); return m ? m.label : ''; }
      case 'related': { const r = about().related, o = (P().related_options || []).find(x => x.id === r); return o ? low(o.label) : ''; }
      case 'pickwhat': return d.unitsShared ? W.holders : W.subjects;
      case 'n': return String(d.n);
      case 'your_n': return d.n ? `${d.n} ${W.subjects}` : W.subjects;
      case 'social_more': return P().social_more || '';
      case 'records_more': return P().records_more || '';
      case 'vehicle': return vehicleText();
      case 'counts_as_one': return countsAsOne();
      case 'number_measure': { const m = numberMeasure(); return m ? m.label : ''; }
      case 'weak_measures': { const m = numberMeasure(); return andList(measures().filter(x => x !== m).map(x => low(x.label))); }
      case 'sex_numbers': return sexNumbers();
      case 'course_example': return courseExample();
      case 'more_cost': return moreCost();
      case 'one_not_other': { const ms = measures(); if (ms.length < 2) return low((ms[0] || {}).label || 'it'); return ms.length === 2 ? `${low(ms[0].label)} but not ${low(ms[1].label)}` : `${low(ms[0].label)} but not the others`; }
      case 'both_all': return measures().length > 2 ? 'all' : 'both';
      case 'allow_eg': { const e = ['starting ' + slot('measure')]; if (P().features.age) e.push('age'); else if (W.origin) e.push('which ' + W.origin + ' they come from'); return e.join(' or '); }
      case 'sample_measures': return andList(sampled().map((m, i) => i ? low(m.label) : m.label));
      case 'sample_of': { const s = sampled(); return s.length === 1 && s[0].sample_of ? s[0].sample_of : 'sample'; }
      case 'repeat_eg': return 'in duplicate wells';
      case 'welfare_line': return W.welfare_check ? `${W.welfare_check} does not count.` : '';
      case 'compare_what': return differs() ? `the ${W.subjects} with and without ${slot('given')}` : 'the results';
      case 'giver_q': { const f = form(); return f && f.give_q ? f.give_q : 'Who will give {given} to the {subjects}?'; }
      case 'apart_given': return differs() ? `, apart from ${slot('given')}` : '';
      case 'usual_change': { const m = mainMeasure(); return m && m.usual_change ? `${m.usual_change.text} (${m.usual_change.source})` : `Tally has no usual value for ${m ? low(m.label) : 'this'} with a source yet, so it shows none. You can go on and come back to this later.`; }
      case 'replaces_eg': { const f = form(); return f && f.replaces_eg ? 'For example ' + f.replaces_eg : ''; }
      case 'usual_name': { const f = form(); return f && f.usual_name ? f.usual_name : 'the usual'; }
      case 'replaces': return A('o_replaces') || 'it';
      case 'lost_item': return 'reading';
      default: {
        const e = /^each(\d+)_(\w+)$/.exec(name);
        if (e) { const m = measures()[Number(e[1])]; if (!m) return ''; if (e[2] === 'measure') return low(m.label); if (e[2] === 'unit') return m.packUnit || ''; if (e[2] === 'unit_name') return (Q.unit_names || {})[m.packUnit] || m.packUnit || ''; }
        return '{' + name + '}';
      }
    }
  }
  function fill(s) { let t = fill1(s); for (let i = 0; i < 2 && /\{[A-Za-z0-9_]+\}/.test(t); i++) t = fill1(t); return t; }
  function fill1(s) { return String(s || '').replace(/\{([A-Za-z0-9_]+)\}/g, (m, name) => { const isCap = /^[A-Z]/.test(name); const v = slot(isCap ? low(name) : name); return isCap ? cap(v) : v; }); }
  function sexNumbers() {
    const s = strength(), x = sexDetectable(), W = P().words;
    if (!s) return '';
    if (!Number.isFinite(x)) return `With ${s.say}, there are too few on each side to split by sex.`;
    const main = detectable(s.k, false, 0.05);
    return x <= 1 ? `With ${s.say}, you can ask it. It can show a difference between the change in females and the change in males of about ${x.toFixed(1)} times the usual spread; the main question can show about ${main.toFixed(1)}.` : `With ${s.say}, the change in females and the change in males would have to differ by about ${x.toFixed(1)} times the usual spread to show, which is very large; the main question can show about ${main.toFixed(1)}.`;
  }
  const DAYS = { minutes: 1 / 1440, hours: 1 / 24, days: 1, weeks: 7, months: 30.44, years: 365.25 };
  function readingsCount() {
    const w = (A('o_when') || {}).id, le = A('o_length'); if (!le || !num(le.v) || !DAYS[le.unit]) return 0;
    const days = num(le.v) * DAYS[le.unit], step = { daily: 1, weekly: 7 }[w];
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
  // What the others get, from the usual-food read-back (fix 6) or the list of usual answers.
  function usualText() {
    const r = A('o_usual_replace');
    if (C.form_replaces() && r) return r.id === 'u0' ? fill('{usual_name}, with {replaces}') : (r.text || '');
    const u = A('o_usual'); if (!u) return '';
    if (u.text) return u.text;
    const o = options(Q.screens.find(s => s.id === 'o_usual')).find(o => o.id === u.id);
    return o ? low(o.label.replace(/ \(type it\)/, '')) : '';
  }
  const vehId = () => { const f = differs() && form(); return f && f.vehicle_is ? f.vehicle_is : (A('o_vehicle') || {}).id; };
  function vehicleText() {
    const f = differs() && form(); if (f && f.vehicle_is) return { food: 'food', water: 'drinking water' }[f.vehicle_is] || f.vehicle_is;
    const v = A('o_vehicle'); if (!v || v.id === 'none' || v.id === 'nd') return '';
    return v.id === 'other' ? (v.text || 'the same carrier') : { food: 'food', water: 'drinking water', saline: 'saline' }[v.id];
  }
  function countsAsOne() {
    const d = design(), W = P().words;
    if (d.cross) return `Each ${W.subject} is set against itself: ${d.n} ${W.subjects}, each with and without ${slot('given')}`;
    if (d.unitsShared && d.Hassumed) return `Once you know how many ${W.holders} there are, Tally will say how many have ${slot('given')}`;
    if (d.unitsShared) return `You will have ${d.k} ${d.k === 1 ? W.holder : W.holders} with ${slot('given')} and ${d.k} without`;
    return `You will have ${d.k} ${d.k === 1 ? W.subject : W.subjects} with ${slot('given')} and ${d.k} without`;
  }

  // ---------- options ----------
  function options(q) {
    let list;
    if (Array.isArray(q.options)) list = q.options;
    else if (q.options === 'usual_for_form') { const f = form(); list = (f ? f.usual : ['The same, with nothing added', 'Nothing at all', "Don't know yet"]).map((l, i) => ({ id: 'u' + i, label: l, typein: /type it/.test(l) ? 'What is it?' : undefined })); }
    else if (['chosen_measures', 'sampled_measures', 'typed_measures'].includes(q.options)) list = (q.options === 'sampled_measures' ? sampled() : q.options === 'typed_measures' ? measures().filter(m => m.typed) : measures()).map(m => ({ id: m.id, label: q.option_label ? q.option_label.replace('{m}', low(m.label)).replace('{M}', cap(m.label)).replace('{u}', m.unit || 'not named yet') : m.label }));
    else if (q.options === 'aim_options') list = aimOptions();
    else list = (P()[q.options] || []).map(o => ({ id: o.id, label: o.label }));
    if (q.options === 'usual_for_form' && vehicleText()) list = [{ id: 'veh', label: `The same ${vehicleText()}, without ${slot('given')}` }].concat(list);
    list = list.filter(o => !o.when || ok(o.when));
    return list.concat(q.extra || []).map(o => Object.assign({}, o, { label: fill(o.label), typein: o.typein ? fill(o.typein) : undefined, note: o.note ? fill(o.note) : undefined }));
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
    const what = `${d.n ? d.n + ' ' : ''}${ab.line ? ab.line + ' ' : ''}${W.subjects}`;
    const src = (A('o_source') || {}).id;
    const opening = { buy: `You will buy ${what} from a supplier.`, have: `You already have ${what}.`, breed: `You will breed ${what}.` }[src] || `The study uses ${what}.`;
    parts.push([opening, src && src !== 'nd' ? 'o_source' : 'o_about']);
    const rec = A('o_records'); if (rec && rec.ids && rec.ids.length && !rec.ids.includes('none') && !rec.ids.includes('dk')) { const L = (P().records_options || []).filter(o => rec.ids.includes(o.id)).map(o => low(o.label)); if (L.length) parts.push([`Records for each ${W.subject}: ${andList(L)}.`, 'o_records']); }
    if (d.nf || d.nm) parts.push([d.nf === d.nm ? `Half are female and half male, ${d.nf} of each.` : `Of these, ${d.nf} are female and ${d.nm} male.`, 'o_about']);
    const r = ab.related, kn = ab.related_known, O = W.origin || 'origin', Os = W.origins || 'origins';
    const known = kn === 'known' ? `, and you know which ${O} each is from` : kn === 'unknown' ? `, and which ${O} each is from is not known` : '';
    const rel = { one: `They all come from one ${O}.`, same: `They come from the same parents, over several ${Os}${known}.`, several: `They come from several ${Os}${known}.`, some: `Some are related and some are not${known}.`, none: 'They are not related.' }[r];
    if (rel) parts.push([rel, 'o_about']);
    if (num(ab.age)) { const u = ab.age_unit || ((P().age_units || []).length === 1 ? P().age_units[0] : ''); parts.push([u ? `They will be ${ab.age} ${u} old at the start.` : `They will be aged ${ab.age} at the start.`, 'o_about']); }
    const tg = (A('o_together') || {}).id, ph = A('o_per_holder');
    if (tg === 'together') parts.push([`They will ${W.live || 'live'} ${W.together || 'together'}${ph && num(ph.v) ? `, ${ph.v} to a ${W.holder}` : ''}.`, ph && num(ph.v) ? 'o_per_holder' : 'o_together']);
    if (tg === 'alone') parts.push([`Each will ${W.live || 'live'} ${W.alone || 'alone'}.`, 'o_together']);
    if (differs()) {
      const f = form(), veh = vehicleText();
      const vid = vehId(), how = veh ? ({ food: ', mixed into the food', water: ', in the drinking water' }[vid] || `, in ${veh}`) : f ? ` (${low(f.label)})` : '';
      if (d.cross) parts.push([`Each ${W.subject} will have ${slot('given')} at one time and go without it at another.`, 'o_cross']);
      else if ((A('o_split') || {}).id !== 'nd') parts.push([`${d.nGiven === d.n - d.nGiven ? 'Half the ' + slot('pickwhat') : d.nGiven + ' ' + W.subjects} will get ${slot('given')}${how}.`, 'o_split']);
      const ut = usualText(); if (ut && !d.cross) parts.push([`The others will get ${low(ut)}.`, C.form_replaces() ? 'o_usual_replace' : 'o_usual']);
      const rc = (A('o_reach') || {}).id; if (rc === 'shared') parts.push([`The ${W.subjects} in a ${W.holder} share one portion.`, 'o_reach']); if (rc === 'each') parts.push([`Each ${W.subject} gets its own portion.`, 'o_reach']);
    } else if ((A('o_differs') || {}).id === 'no') parts.push([`All the ${W.subjects} are treated the same.`, 'o_differs']);
    if (ms.length) {
      const w = A('o_when'), wo = w && w.id !== 'nd' ? (w.id === 'other' ? (w.text ? low(w.text.trim()) : '') : low(lbl('o_when', Q.screens.find(s => s.id === 'o_when').options))) : '';
      const le = A('o_length'), len = le && num(le.v) && le.unit ? ` for ${le.v} ${le.unit}` : '';
      parts.push([`You will measure ${andList(ms.map(m => low(m.label)))}${wo ? ' ' + wo.replace(/^once, at the end$/, 'once, at the end') : ''}${len}.`, 'o_measures']);
    }
    const who = A('o_who'); if (who && who.ids && who.ids.length && !who.ids.includes('nd')) { const m = { me: 'You', team: 'Others on the study', out: 'Someone outside the study' }; const list = who.ids.map(i => m[i]); parts.push([`${andList(list.map((x, i) => i ? low(x) : x))} will do the measuring.`, 'o_who']); }
    const pe = A('o_people'); if (pe && pe.names && pe.names.filter(Boolean).length) { const n = pe.names.filter(Boolean); parts.push([`${andList(n)} also ${n.length > 1 ? 'work' : 'works'} on the study.`, 'o_people']); }
    const et = (A('o_ethics') || {}).id; if (et) parts.push([{ yes: 'An ethics committee has approved the study.', wait: 'You have applied for ethics approval.', not: 'Ethics approval is still to be sought.', dk: 'Whether the study needs ethics approval is still to be checked.' }[et], 'o_ethics']);
    const nd = Q.screens.filter(q => q.topic && ok(q.when) && A(q.id) && (A(q.id).id === 'nd' || A(q.id).nd)).map(q => fill(q.topic));
    if (nd.length) parts.push([`Not decided yet: ${andList(nd)}.`, Q.screens.find(q => q.topic && fill(q.topic) === nd[0]).id]);
    return parts;
  }
  function questionParts() {
    const W = P().words, parts = [], ms = measures(), m = mainMeasure(), ai = aimInfo();
    const mainShown = ok(Q.screens.find(s => s.id === 'q_main').when);
    // Fix 9: the question read back in short lines.
    if (ai.own && ai.text) parts.push([`Your question, in your words: "${ai.text}"`, 'q_aim']);
    if (differs() && m) {
      const sx = (A('o_sex') || {}).id, who = sx === 'both' ? `female and male ${W.subjects}` : sx === 'female' ? `female ${W.subjects}` : sx === 'male' ? `male ${W.subjects}` : W.subjects;
      if (!ai.own) parts.push([`Your question: does ${slot('given')} change ${low(m.label)} in ${who}?`, 'q_aim']);
      const le = A('o_length'), at = le && num(le.v) && le.unit ? ` at ${le.v} ${le.unit}` : '', c0 = (A('q_course') || {}).id;
      parts.push([`Main result: ${c0 === 'speed' ? 'how fast ' + low(m.label) + ' changes' : c0 === 'course' ? low(m.label) + ' over the whole study' : low(m.label) + at}.`, mainShown && A('q_main') ? 'q_main' : 'q_aim']);
      const dir = (A('q_dir') || {}).id;
      parts.push([dir === 'up' ? 'Only a rise counts.' : dir === 'down' ? 'Only a fall counts.' : dir === 'dk' ? 'Which way is not decided yet.' : 'A change either way counts.', 'q_dir']);
    } else if (ai.text && !ai.own) parts.push([`Your question: ${low(ai.text)}`, 'q_aim']);
    if (ms.length > 1) { const main = A('q_main'); const go = mainShown ? 'q_main' : 'q_aim'; if (mainShown && main && main.id === 'several') parts.push([`${andList(ms.map(x => x.label))} are all main results (${(A('q_both') || {}).id === 'all' ? 'all must change' : 'one is enough'}).`, 'q_main']); else if (m) parts.push([`${m.label} comes first. Also shown: ${andList(ms.filter(x => x.id !== m.id).map(x => low(x.label)))}.`, go]); }
    const s = (A('q_sex') || {}).id; if (s === 'allow') parts.push(['Tally checks the effect is similar in females and males.', 'q_sex']); if (s === 'yes') parts.push([`Whether ${slot('given')} acts differently in females and males is a question of its own.`, 'q_sex']); if (s === 'ns') parts.push(['Whether to test females and males as a question of its own is not decided yet.', 'q_sex']);
    const c = (A('q_course') || {}).id; if (c) parts.push([c === 'last' ? 'The last reading counts, allowing for where each started.' : c === 'speed' ? 'How fast it changes counts.' : c === 'course' ? 'The whole course counts.' : 'What counts over time is not decided yet.', 'q_course']);
    const mo = A('q_more'); if (mo && (mo.id === 'yes' || mo.id === 'two') && mo.text) parts.push([`${mo.id === 'two' ? 'More questions' : 'A second question'}, tested after the main one: ${mo.text.replace(/[.\s]+$/, '')}.`, 'q_more']);
    return parts;
  }
  function planParts() {
    const out = studyParts().concat(questionParts()); const d = design(), W = P().words;
    if (differs()) out.push([countsAsOne() + '.', 's_picture']);
    const p = A('r_pick'); if (p) out.push([p.id === 'tally' ? `Tally picks at random which ${slot('pickwhat')} get ${slot('given')}.` : `You choose which ${slot('pickwhat')} get ${slot('given')}.`, 'r_pick']);
    const c = A('r_codes'); if (c) out.push([c.id === 'codes' ? 'The person measuring sees only a code for each, until the end.' : c.id === 'other' ? 'Someone else codes the labels.' : c.id === 'yes' ? 'The person measuring will know who had what.' : 'Whether the person measuring will know is not decided yet.', 'r_codes']);
    if (d.n && differs()) { const dd = detectable(d.k, d.cross, 0.05); if (Number.isFinite(dd)) out.push([`It can show a change of about ${dd.toFixed(1)} times the usual spread.`, 's_picture']); }
    return out;
  }

  // ---------- the picture ----------
  function picture() {
    const d = design(), W = P().words, n = Math.min(d.n || 0, 400);
    if (!n) return `<p class="soft">The picture appears once I know how many ${esc(W.subjects)} there are.</p>`;
    const apart = P().features.sexes_apart && d.nf > 0 && d.nm > 0;
    let boxes = [];
    if (d.grouped && apart) {
      const H = Math.max(2, d.H), per = Math.ceil(n / H);
      for (const cnt of [d.nf, d.nm]) for (let left = cnt; left > 0; left -= per) boxes.push({ m: Math.min(per, left) });
    } else if (d.grouped) {
      const H = Math.max(1, d.H), per = Math.ceil(n / H);
      for (let i = 0; i < H; i++) boxes.push({ m: Math.max(0, Math.min(per, n - i * per)) });
      boxes = boxes.filter(b => b.m > 0);
    } else boxes = Array.from({ length: n }, () => ({ m: 1, solo: true }));
    // sides: given first half; sexes: females first half within each side when kept apart
    const half = d.sides === 2 ? (d.unitsShared ? Math.ceil(boxes.length / 2) : null) : null;
    let idx = 0, gCount = 0;
    boxes.forEach((b, i) => { b.side = d.sides === 2 ? (half !== null ? (i < half ? 'g' : 'u') : null) : 'one'; });
    const dots = []; let fLeft = d.nf;
    boxes.forEach(b => { b.dots = []; for (let j = 0; j < b.m; j++) { let side = b.side; if (side === null) { side = gCount < d.nGiven ? 'g' : 'u'; gCount++; } const sex = (d.nf || d.nm) ? (fLeft-- > 0 ? 'f' : 'm') : null; b.dots.push({ side, sex }); idx++; } });
    if (apart && d.grouped && d.unitsShared && d.sides === 2) {
      // Females and males live apart: share each sex's {holders} between the two sides, starting from opposite sides.
      let fi = 0, mi = 0;
      boxes.forEach(b => { const sex = b.dots[0] && b.dots[0].sex; const i = sex === 'f' ? fi++ : mi++; const startG = sex === 'f'; b.side = (i % 2 === 0) === startG ? 'g' : 'u'; b.dots.forEach(x => x.side = b.side); });
    }
    const legend = [];
    if (d.sides === 2) legend.push(`<span><i class="k g"></i>${esc(slot('given'))}</span><span><i class="k u"></i>${esc(slot('other_name'))}</span>`);
    if (d.nf || d.nm) legend.push(`<span><i class="k f"></i>female</span><span><i class="k m"></i>male</span>`);
    const html = boxes.map(b => `<div class="box ${b.solo ? 'solo' : ''} ${b.side === 'g' ? 'bg' : b.side === 'u' ? 'bu' : ''}">${b.dots.map(x => `<i class="dot ${x.side} ${x.sex || ''}"></i>`).join('')}</div>`).join('');
    let line = '';
    if (d.grouped) line = d.Hassumed ? `Drawn with about ${Math.ceil(n / Math.max(1, d.H))} ${W.subjects} in each ${W.holder}, until you know how many ${W.holders} there are.` : `${boxes.length} ${boxes.length === 1 ? W.holder : W.holders}, about ${Math.ceil(n / Math.max(1, d.H))} ${W.subjects} in each.`;
    else if (P().features.housing === 'choice') line = `Each ${W.subject} on its own.`;
    if (d.cross) line += ` Each ${W.subject} has ${slot('given')} at one time and goes without it at another.`;
    let warn = '';
    if (differs() && !d.cross && d.unitsShared && !d.Hassumed && d.k < 2) warn = `<div class="say">With one ${esc(W.holder)} on each side, a difference between the ${esc(W.holders)} and a difference from ${esc(slot('given'))} look the same. Spreading the ${esc(W.subjects)} over more ${esc(W.holders)}, a few in each, lets the study answer the question. Tap "Change something" to try it.</div>`;
    else if (differs() && !d.cross && d.unitsShared && !d.Hassumed && d.k < 4) warn = `<div class="say soft">Each side has ${d.k} ${esc(W.holders)}. More ${esc(W.holders)} with fewer ${esc(W.subjects)} in each would let the same ${esc(W.subjects)} show a smaller change, if you can use them.</div>`;
    return `<div class="pic">${html}</div><p class="soft">${esc(line)}</p><div class="legend">${legend.join('')}</div>${warn}`;
  }

  // ---------- rendering ----------
  function sectionIndex(id) { return Q.sections.findIndex(s => s.id === id); }
  function render() {
    const main = $('#main');
    if (!st.pack) { main.innerHTML = choosePack(); bind(); return; }
    if (st.stopped) { main.innerHTML = `<div class="fade"><h1>Saved.</h1><p class="soft">You can stop here and come back. Everything you said is kept in this browser.</p><div class="row"><button class="btn primary" data-act="resume">Carry on</button></div></div>`; renderSide(); bind(); return; }
    const q = FLOW[st.at]; let h = '';
    if (q.type === 'open') h = opening(q);
    else if (q.type === 'dash') h = dashboard(q);
    else h = screen(q);
    main.innerHTML = `<div class="fade">${h}</div>`;
    renderSide(); bind();
    const first = main.querySelector('input:not([type=hidden]),textarea'); if (first && !first.value) first.focus();
  }
  function choosePack() {
    return `<div class="fade"><h1>Which study would you like to try?</h1><p class="soft">The same questions, in the words of each field.</p>${Object.values(PACKS).map(p => `<div class="ans" data-pack="${esc(p.id)}"><b>${esc(p.name)}</b><span class="soft"> · ${esc(p.field)}</span></div>`).join('')}</div>`;
  }
  function opening(q) {
    const sec = Q.sections[sectionIndex(q.section)];
    return `<h1>${esc(fill(sec.opening))}</h1>${sec.sub ? `<p class="lead late">${esc(fill(sec.sub))}</p>` : ''}<div class="row"><button class="btn primary" data-act="next">Start</button></div>`;
  }
  // The stamp in four quarters: each finished part stamps one quarter.
  function stamp(done) {
    const q = i => { const a0 = -Math.PI / 2 + i * Math.PI / 2, a1 = a0 + Math.PI / 2, r = 44, c = 50; const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1); return `<path d="M${c},${c} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" class="${i < done ? 'qon' : 'qoff'}"/>`; };
    return `<svg class="stampq" viewBox="0 0 100 100" role="img" aria-label="${done} of 4 parts done">${[0, 1, 2, 3].map(q).join('')}<circle cx="50" cy="50" r="44" class="ring"/><text x="50" y="55" text-anchor="middle">Tally</text></svg>`;
  }
  function dashboard(q) {
    const done = sectionIndex(q.section) + 1, sec = Q.sections[done - 1], nxt = Q.sections[done];
    const tiles = Q.sections.map((s, i) => `<div class="tile ${i < done ? 'done' : i === done ? 'on' : ''}"><b>${i < done ? '✓ ' : ''}${esc(s.title)}</b><span class="soft">${esc(fill(s.before))}</span></div>`).join('');
    const push = done === 3 ? '<p class="push">75% complete. One part left.</p>' : '';
    if (q.last) return `<div class="dash">${stamp(4)}<div><p class="signoff">${esc(sec.done || '')}</p><h1>Your plan is complete.</h1><p class="soft">In the program you seal it here, before the study starts: the plan is fixed with its date, and the stamp shows on your dashboard. This trial seals nothing.</p></div></div><div class="tiles">${tiles}</div><div class="row"><button class="btn primary" data-act="seal">Seal the plan</button><button class="btn" data-act="export">Your comments</button><button class="btn ghost" data-act="restart">Start again</button></div><div id="extra"></div>`;
    return `<div class="dash">${stamp(done)}<div><p class="signoff">${esc(sec.done || '')}</p>${push}<p class="soft">You can stop here and come back later.</p></div></div><div class="tiles">${tiles}</div><div class="row"><button class="btn" data-act="stop">Stop here for now</button><span class="grow"></span><button class="btn primary" data-act="next">Go on: ${esc(nxt.title)}</button></div>`;
  }
  function actions(q, canNext) {
    const rec = recommendation(q);
    return `<div class="row">
      <button class="btn ghost" data-act="back">Back</button>
      ${['nod', 'picture', 'summary'].includes(q.type) ? '' : '<button class="btn ghost" data-act="change">Change something</button>'}
      ${q.more ? '<button class="btn ghost" data-act="more">More details</button>' : ''}
      ${q.why ? '<button class="btn ghost" data-act="why">Why?</button>' : ''}
      ${q.skip ? '<button class="btn ghost" data-act="skip">Skip</button>' : ''}
      ${rec ? '<button class="btn rec" data-act="rec">Recommend</button>' : ''}
      <span class="grow"></span>
      ${st.returnTo != null && st.returnTo !== st.at ? '<button class="btn" data-act="return">Back to where I was</button>' : ''}
      ${canNext === null ? '' : `<button class="btn primary" data-act="next" ${canNext ? '' : 'disabled'}>Next</button>`}
    </div>
    <div id="extra">${st.rec[q.id] && rec ? recBox(rec) : ''}${st.advice === q.id && q.advice ? `<div class="say soft advice">${esc(fill(q.advice))}</div>` : ''}</div>`;
  }
  const recBox = r => `<div class="say rec"><b>Tally recommends: ${esc(r.label)}.</b> ${esc(r.why)} <span class="soft">You choose.</span></div>`;
  // A pack may reword one screen for its field: overrides[screenId] = { text, options: { optionId: label } }.
  function ov(q) {
    const o = (P().overrides || {})[q.id]; if (!o) return q;
    const r = Object.assign({}, q); if (o.text) r.text = o.text;
    if (o.options && Array.isArray(q.options)) r.options = q.options.map(x => o.options[x.id] ? Object.assign({}, x, { label: o.options[x.id] }) : x);
    return r;
  }
  function screen(q) {
    q = ov(q);
    const where = `<span class="where">${esc(Q.sections[sectionIndex(q.section)].title)}</span>`;
    const title = `<h1>${esc(fill(q.text))}</h1>`;
    const a = A(q.id); const rec = st.rec[q.id] ? recommendation(q) : null;
    if (q.type === 'choice' || q.type === 'multi') {
      const multi = q.type === 'multi', opts = options(q), sel = multi ? ((a && a.ids) || []) : (a ? [a.id] : []);
      const pills = opts.map(o => `<div class="ans ${sel.includes(o.id) ? 'on' : ''} ${rec && rec.pick === o.id ? 'recd' : ''}" data-opt="${esc(o.id)}">${esc(o.label)}${rec && rec.pick === o.id ? '<span class="tag">Recommended</span>' : ''}${o.note ? `<span class="onote">${esc(o.note)}</span>` : ''}</div>${o.typein && sel.includes(o.id) ? `<input class="in typein" data-typein="${esc(o.id)}" placeholder="${esc(o.typein)}" value="${esc((a && a.text) || '')}">` : ''}`).join('');
      const typed = multi && q.typein ? `<input class="in typein" data-typed="1" placeholder="${esc(fill(q.typein))}" value="${esc((a && a.text) || '')}">` : '';
      const can = multi ? (sel.length > 0 || !!(a && a.text)) : sel.length > 0;
      const lead = q.lead ? fill(q.lead) : '';
      return where + title + (lead ? `<p class="soft qlead">${esc(lead)}</p>` : '') + (multi ? '<p class="soft small">Tap all that apply.</p>' : '') + `<div class="answers">${pills}${typed}</div>` + actions(q, can);
    }
    if (q.type === 'text') return where + title + `<input class="in big" id="t-in" maxlength="${q.max || 120}" placeholder="${esc(fill(q.placeholder || ''))}" value="${esc(a || '')}">` + actions(q, !!a);
    if (q.type === 'number') {
      const allU = st.moreUnits && q.units_more ? q.units_more : null;
      const mu = mainMeasure() && mainMeasure().unit;
      const units = allU || (q.units ? P()[q.units] : null) || (q.unit_from === 'measure' && mu ? [mu] : null) || (q.unit_from === 'measure_pct' ? (mu && mu !== '%' ? [mu, '%'] : ['%']) : null);
      const v = a || {};
      if (units && units.length === 1 && !v.unit) v.unit = units[0];
      const canN = !!((v.v && (!units || v.unit)) || v.nd);
      return where + title + `<div class="numrow"><input class="in num" id="n-in" inputmode="decimal" value="${esc(v.v || '')}">${units ? units.map(u => `<span class="pill ${v.unit === u ? 'on' : ''}" data-unit="${esc(u)}">${esc(u)}</span>`).join('') : (q.unit_from ? `<input class="in unit" id="u-in" placeholder="unit" value="${esc(v.unit || '')}">` : '')}${q.units_more && !st.moreUnits ? '<span class="pill" data-act="moreunits">Other units</span>' : ''}</div>${units && units.length > 1 ? '<p class="soft small">Tap the unit too.</p>' : ''}${q.nd ? `<div class="ans ${v.nd ? 'on' : ''}" data-nd="1">${esc(q.nd)}</div>` : ''}${q.nd && v.nd && q.nd_show ? `<div class="say soft">${esc(fill(q.nd_show))}</div>` : ''}` + actions(q, canN);
    }
    if (q.type === 'form') {
      const v = a || {};
      const f = q.fields.filter(x => ok(x.when)).map(x => {
        const lab = `<span class="fl">${esc(fill(x.label))}</span>`;
        if (x.kind === 'text') return `<label class="field">${lab}<input class="in" data-f="${esc(x.id)}" placeholder="${esc(fill(x.placeholder || ''))}" value="${esc(v[x.id] || '')}"></label>`;
        if (x.kind === 'number') return `<label class="field">${lab}<span class="numrow"><input class="in num" data-f="${esc(x.id)}" inputmode="numeric" value="${esc(v[x.id] || '')}">${x.units ? P()[x.units].map(u => `<span class="pill ${v[x.id + '_unit'] === u ? 'on' : ''}" data-funit="${esc(x.id)}" data-u="${esc(u)}">${esc(u)}</span>`).join('') : ''}</span></label>`;
        if (x.kind === 'pills') return `<div class="field">${lab}<div class="pills">${P()[x.options].map(o => `<span class="pill ${v[x.id] === o.id ? 'on' : ''}" data-fpill="${esc(x.id)}" data-v="${esc(o.id)}">${esc(o.label)}</span>`).join('')}</div></div>`;
        return '';
      }).join('');
      const ab = v, n = num(ab.n), sum = num(ab.nf) + num(ab.nm);
      let note = P().features.sexes && n && sum && sum !== n ? `<p class="soft small">${sum} female and male together, ${n} in all.</p>` : '';
      if (ab.related === 'one' && P().max_one_origin && n > P().max_one_origin) note += `<div class="say">That is a lot of ${esc(P().words.subjects)} for one ${esc(P().words.origin)}. Do you mean the same parents, over several ${esc(P().words.origins)}? If so, tap that answer instead.</div>`;
      return where + title + `<div class="form">${f}</div>${note}<div class="mini">${n && n <= 60 ? picture() : ''}</div>` + actions(q, true);
    }
    if (q.type === 'names') {
      const v = a || { names: [] }; const names = v.names.length ? v.names : [''];
      return where + title + `<div class="names">${names.map((nm, i) => `<input class="in" data-name="${i}" placeholder="Name" value="${esc(nm)}">`).join('')}<span class="pill" data-act="addname">+ another</span></div><div class="answers"><div class="ans ${v.none ? 'on' : ''}" data-flag="none">${esc(q.none)}</div><div class="ans ${v.later ? 'on' : ''}" data-flag="later">${esc(q.later)}</div></div>` + actions(q, !!(v.names.some(Boolean) || v.none || v.later));
    }
    if (q.type === 'nod') {
      return where + title + `<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Correct</div><div class="ans" data-act="nodchange">Change something</div></div>` + actions(q, !!a);
    }
    if (q.type === 'summary') {
      const parts = q.build === 'study' ? studyParts() : q.build === 'question' ? questionParts() : planParts();
      const body = q.build !== 'study' ? `<ul class="planlist">${parts.map(p => `<li><span class="part" data-goto="${esc(p[1])}" title="Tap to change">${esc(p[0])}</span></li>`).join('')}</ul>` : `<div class="summary">${parts.map(p => `<span class="part" data-goto="${esc(p[1])}" title="Tap to change">${esc(p[0])}</span>`).join(' ')}</div>`;
      return where + title + body + `${q.build === 'question' ? '' : '<p class="soft small">Tap any sentence to change it.</p>'}<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Correct</div>${q.build === 'question' ? '<div class="ans" data-act="change">Change something</div>' : ''}</div>` + actions(q, !!a);
    }
    if (q.type === 'picture') {
      return where + title + picture() + `<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Correct</div><div class="ans" data-act="change">Change something</div></div>` + actions(q, !!a);
    }
    if (q.type === 'number_can_do') return where + title + canDo() + `<div class="answers"><div class="ans ${a && a.id === 'right' ? 'on' : ''}" data-opt="right">Go on</div></div>` + actions(Object.assign({}, q, { more: true }), !!a);
    if (q.type === 'stamp') return where + `<div class="stamp"><div class="seal">Tally<br><small>${esc(new Date().toISOString().slice(0, 10))}</small></div><div><h1>${esc(q.text)}</h1><p class="soft">In the program, the plan is sealed here with its date and fingerprint, before any data, and the stamp shows on your dashboard. In this trial nothing is sealed.</p></div></div>` + actions(q, true);
    return where + title + actions(q, true);
  }
  function canDo() {
    const d = design(), W = P().words;
    const more = t => `<div id="moretext" hidden class="say soft">${t}</div>`;
    if (!d.n) return `<p class="soft">I need the number of ${esc(W.subjects)} first.</p>` + more('Nothing to work out yet.');
    if (d.unitsShared && d.Hassumed) return `<div class="say">Once you know how many ${esc(W.holders)} there are, Tally works out what your study can show.</div>` + more(`The ${esc(W.subjects)} in a ${esc(W.holder)} share ${esc(slot('given'))}, so the number of ${esc(W.holders)} sets what the study can show.`);
    const units = d.unitsShared ? W.holders : W.subjects;
    if (!d.cross && d.k < 2) return `<div class="say">With ${d.k} ${esc(d.unitsShared ? W.holder : W.subject)} on each side, a difference between them and a difference from ${esc(slot('given'))} look the same, so no test can separate them. Your readings can still be described and drawn in full. More ${esc(units)} on each side would let the study answer the question.</div>` + more('A test needs at least two on each side to see how much they differ when nothing else changes.');
    const dd = detectable(d.k, d.cross, 0.05);
    const size = dd >= 2 ? 'a very large difference clearly; smaller ones could be missed' : dd >= 1.2 ? 'a large difference clearly; smaller ones could be missed' : dd >= 0.8 ? 'a medium to large difference clearly' : 'a medium difference clearly';
    const lead = d.cross ? `With ${d.n} ${W.subjects}, each tested both ways, your study can show ${size}.` : `With ${d.k} ${units} on each side, your study can show ${size}.`;
    const limit = (A('o_limit') || {}).id || ({ plan: 'all' })[(A('o_limit_big') || {}).id];
    const tail = limit === 'all' ? `That is what your ${d.n} ${W.subjects} can do.` : '';
    const sm = A('r_smallest'), earlier = (A('o_earlier') || {}).id;
    let sm2 = '';
    if (sm && num(sm.v)) sm2 = earlier === 'have' ? `Your earlier numbers will show how the ${sm.v} ${sm.unit || ''} that matters to you compares.` : `To compare this with the ${sm.v} ${sm.unit || ''} that matters to you, Tally needs to know how much ${slot('measure')} usually varies: from earlier numbers, a paper, or a small first study.`;
    else if (sm && sm.nd) sm2 = `With no smallest change named, Tally cannot yet say whether fewer ${W.subjects} would do.`;
    return `<div class="say">${esc(lead)}</div><p class="soft">${esc(tail)} ${esc(sm2)}</p>` + more(`A difference of about ${dd.toFixed(1)} times the usual spread between ${esc(units)} (the standard deviation) is found 80 times in 100 (power 80%), with a two-sided test at the 5% level, ${d.cross ? 'each ' + esc(W.subject) + ' set against itself' : d.k + ' ' + esc(units) + ' on each side'}. Worked out from the noncentral t distribution.`);
  }
  function renderSide() {
    const q = FLOW[st.at];
    const id = st.stopped || !q ? 'saved' : q.id;
    const cur = q ? sectionIndex(q.section) : 0;
    $('#secs').innerHTML = st.pack && (!q || q.type === 'dash') ? Q.sections.map((s, i) => `<div class="sec ${i < cur ? 'done' : i === cur ? 'on' : ''}">${i < cur ? '✓ ' : ''}${esc(s.title)}</div>`).join('') + `<div class="packname">${esc(P().name)} <span class="link" data-act="switch">change</span></div>` : (st.pack ? `<div class="packname">${esc(P().name)} <span class="link" data-act="switch">change</span></div>` : '');
    $('#note').value = st.notes[id] || ''; $('#note').dataset.id = id;
    $('#note-id').textContent = id;
    const nn = Object.values(st.notes).filter(Boolean).length; $('#ncount').textContent = nn ? `(${nn})` : '';
  }

  // ---------- moving ----------
  function go(i) { st.at = i; save(); render(); window.scrollTo(0, 0); }
  function next() { st.advice = null; if (st.returnTo === st.at) st.returnTo = null; let i = st.at + 1; while (i < FLOW.length && !shown(FLOW[i])) i++; st.history.push(st.at); go(Math.min(i, FLOW.length - 1)); }
  function back() { if (st.history.length) { st.at = st.history.pop(); save(); render(); } }
  function goto(id, fromSummary) { const i = FLOW.findIndex(f => f.id === id); if (i >= 0) { if (st.returnTo == null) st.returnTo = st.at; st.advice = fromSummary ? id : null; st.history.push(st.at); go(i); } }
  function changeList() {
    const seen = [...new Set(st.history.concat([st.at]))].map(i => FLOW[i]).filter(q => q && q.type !== 'open' && q.type !== 'dash' && A(q.id) !== undefined);
    $('#extra').innerHTML = `<div class="say"><b>What would you like to change?</b><div class="answers">${seen.map(q => `<div class="ans small" data-goto="${esc(q.id)}">${esc(fill(ov(q).text))}</div>`).join('') || '<span class="soft">Nothing answered yet.</span>'}</div></div>`;
    bindGoto();
  }
  function exportText() {
    const lines = [`# Tally trial: ${P().name} (${Q.version})`, `Date: ${new Date().toISOString()}`, ''];
    if (st.notes.general) lines.push('General: ' + st.notes.general, '');
    FLOW.forEach(q => {
      if (q.type === 'open' || q.type === 'dash') { if (st.notes[q.id]) lines.push(`## ${q.id}`, 'Comment: ' + st.notes[q.id], ''); return; }
      const a = A(q.id), n = st.notes[q.id]; if (a === undefined && !n) return;
      lines.push(`## ${q.id}: ${fill(ov(q).text)}`); if (a !== undefined) lines.push('Answer: ' + JSON.stringify(a)); if (st.rec[q.id]) lines.push('Opened Recommend'); if (n) lines.push('Comment: ' + n); lines.push('');
    });
    return lines.join('\n');
  }
  function exportObject() {
    const screens = [];
    FLOW.forEach(q => {
      const a = A(q.id), n = st.notes[q.id];
      if (q.type === 'open' || q.type === 'dash') { if (n) screens.push({ id: q.id, comment: n }); return; }
      if (a === undefined && !n) return;
      screens.push({ id: q.id, question: fill(ov(q).text), answer: a === undefined ? null : a, recommendOpened: !!st.rec[q.id], comment: n || '' });
    });
    return JSON.parse(JSON.stringify({ trial: Q.version, pack: st.pack, packName: P().name, date: new Date().toISOString(), general: st.notes.general || '', screens, text: exportText() }));
  }
  async function setupSend() {
    const b = $('#send-now'), msg = $('#send-msg'); if (!b) return;
    let db = null;
    try { if (window.claude && typeof window.claude.use === 'function') db = await window.claude.use('db'); } catch (e) { db = null; }
    if (!db) return;
    b.hidden = false;
    b.onclick = async () => {
      if (!st.pack) { msg.textContent = 'Choose a study first.'; return; }
      b.disabled = true; msg.textContent = 'Sending…';
      try { await db.collection('submissions').doc(String(Date.now())).set({ sentAt: new Date().toISOString(), export: exportObject() }); msg.textContent = 'Sent'; }
      catch (e) { msg.textContent = 'Not sent: ' + ((e && (e.message || e.code)) || 'something went wrong') + '. You can still use Your comments to copy them.'; }
      b.disabled = false;
    };
  }
  function showExport() {
    $('#extra') && ($('#extra').innerHTML = '');
    const t = exportText();
    $('#exp').hidden = false; $('#exp-text').value = t;
  }

  // ---------- events ----------
  function setA(id, v) { st.answers[id] = v; save(); }
  function bindGoto() { document.querySelectorAll('[data-goto]').forEach(e => e.onclick = () => goto(e.dataset.goto, e.classList.contains('part'))); }
  function bind() {
    document.querySelectorAll('[data-pack]').forEach(e => e.onclick = () => { st = load(e.dataset.pack); if (st.at < 0) st.at = 0; save(); render(); });
    const q = FLOW[st.at];
    document.querySelectorAll('[data-act]').forEach(e => e.onclick = () => act(e.dataset.act, q));
    bindGoto();
    if (!q) return;
    document.querySelectorAll('[data-opt]').forEach(e => e.onclick = () => {
      const id = e.dataset.opt;
      if (q.type === 'multi') { const a = A(q.id) || { ids: [] }; const ids = a.ids.includes(id) ? a.ids.filter(x => x !== id) : a.ids.concat(id); setA(q.id, Object.assign({}, a, { ids })); }
      else { const prev = A(q.id) || {}; setA(q.id, { id, text: prev.id === id ? prev.text : undefined }); }
      render();
    });
    document.querySelectorAll('[data-typein]').forEach(e => e.oninput = () => { const a = A(q.id) || {}; a.text = e.value; setA(q.id, a); });
    document.querySelectorAll('[data-typed]').forEach(e => e.oninput = () => { const a = A(q.id) || { ids: [] }; a.text = e.value; setA(q.id, a); const nb = document.querySelector('[data-act=next]'); if (nb) nb.disabled = !(a.ids.length || a.text); });
    const t = $('#t-in'); if (t) t.oninput = () => { setA(q.id, t.value.trim() ? t.value : undefined); if (!t.value.trim()) delete st.answers[q.id]; document.querySelector('[data-act=next]').disabled = !t.value.trim(); };
    const n = $('#n-in'); if (n) n.oninput = () => { const a = A(q.id) || {}; a.v = n.value; a.nd = false; const one = document.querySelectorAll('[data-unit]'); if (one.length === 1 && !a.unit) a.unit = one[0].dataset.unit; setA(q.id, a); document.querySelector('[data-act=next]').disabled = !(n.value && (a.unit || !one.length)); const ndb = document.querySelector('[data-nd]'); if (ndb) ndb.classList.remove('on'); };
    const u = $('#u-in'); if (u) u.oninput = () => { const a = A(q.id) || {}; a.unit = u.value; setA(q.id, a); };
    document.querySelectorAll('[data-unit]').forEach(e => e.onclick = () => { const a = A(q.id) || {}; a.unit = e.dataset.unit; setA(q.id, a); render(); });
    document.querySelectorAll('[data-nd]').forEach(e => e.onclick = () => { setA(q.id, { nd: true }); render(); });
    document.querySelectorAll('[data-f]').forEach(e => e.oninput = () => { const a = A(q.id) || {}; a[e.dataset.f] = e.value; setA(q.id, a); const m = document.querySelector('.mini'); if (m && e.dataset.f === 'n') m.innerHTML = num(e.value) && num(e.value) <= 60 ? picture() : ''; });
    document.querySelectorAll('[data-funit]').forEach(e => e.onclick = () => { const a = A(q.id) || {}; a[e.dataset.funit + '_unit'] = e.dataset.u; setA(q.id, a); render(); });
    document.querySelectorAll('[data-fpill]').forEach(e => e.onclick = () => { const a = A(q.id) || {}; a[e.dataset.fpill] = e.dataset.v; setA(q.id, a); render(); });
    document.querySelectorAll('[data-name]').forEach(e => e.oninput = () => { const a = A(q.id) || { names: [] }; a.names[Number(e.dataset.name)] = e.value; a.none = false; a.later = false; setA(q.id, a); document.querySelector('[data-act=next]').disabled = !a.names.some(Boolean); });
    document.querySelectorAll('[data-flag]').forEach(e => e.onclick = () => { const f = e.dataset.flag; setA(q.id, { names: [], none: f === 'none', later: f === 'later' }); render(); });
  }
  function act(a, q) {
    if (a === 'moreunits') { st.moreUnits = true; return render(); }
    if (a === 'return') { const r = st.returnTo; st.returnTo = null; st.advice = null; st.history.push(st.at); return go(r); }
    if (a === 'seal') { $('#extra').innerHTML = '<div class="say soft">In the program, this fixes the plan with its date and fingerprint before any data are collected. In this trial nothing is sealed.</div>'; return; }
    if (a === 'next') { if (q && q.type === 'stamp' && !A(q.id)) setA(q.id, { id: 'seen' }); if (q && q.type === 'form' && !A(q.id)) setA(q.id, {}); return next(); }
    if (a === 'back') return back();
    if (a === 'skip') { delete st.answers[q.id]; return next(); }
    if (a === 'change' || a === 'nodchange') { if (q.change && a === 'nodchange') return goto(q.change); return changeList(); }
    if (a === 'rec') { st.rec[q.id] = true; save(); return render(); }
    if (a === 'more') { const m = $('#moretext'); if (m) { m.hidden = !m.hidden; return; } if (typeof q.more !== 'string') return; $('#extra').innerHTML = `<div class="say soft">${esc(fill(q.more))}</div>`; return; }
    if (a === 'why') { $('#extra').innerHTML = `<div class="say soft">${esc(fill(q.why))}</div>`; return; }
    if (a === 'stop') { st.stopped = true; save(); return render(); }
    if (a === 'resume') { st.stopped = false; save(); return render(); }
    if (a === 'addname') { const v = A(q.id) || { names: [] }; v.names.push(''); setA(q.id, v); return render(); }
    if (a === 'export') return showExport();
    if (a === 'restart') { const p = st.pack; st = fresh(p); st.at = 0; save(); return render(); }
    if (a === 'switch') { st = fresh(null); return render(); }
  }
  function init() {
    $('#note').oninput = e => { st.notes[e.target.dataset.id] = e.target.value; save(); const nn = Object.values(st.notes).filter(Boolean).length; $('#ncount').textContent = nn ? `(${nn})` : ''; };
    $('#open-exp').onclick = () => { if (st.pack) showExport(); };
    $('#exp-close').onclick = () => { $('#exp').hidden = true; };
    $('#exp-copy').onclick = () => { const t = $('#exp-text'); t.select(); const done = () => { $('#exp-copy').textContent = 'Copied'; }; try { navigator.clipboard.writeText(t.value).then(done, () => { t.select(); $('#exp-copy').textContent = 'Selected: press Ctrl+C'; }); } catch (err) { t.select(); $('#exp-copy').textContent = 'Selected: press Ctrl+C'; } };
    if ($('#exp-dl')) $('#exp-dl').onclick = () => { const b = new Blob([$('#exp-text').value], { type: 'text/markdown' }); const u = URL.createObjectURL(b); const l = document.createElement('a'); l.href = u; l.download = `tally-trial-${st.pack}.md`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
    const row = $('#open-exp') && $('#open-exp').parentNode;
    if (row) { const b = document.createElement('button'); b.className = 'btn primary'; b.id = 'send-now'; b.type = 'button'; b.hidden = true; b.textContent = 'Send now'; row.appendChild(b); const m = document.createElement('p'); m.id = 'send-msg'; m.className = 'soft small sendmsg'; m.setAttribute('aria-live', 'polite'); row.parentNode.appendChild(m); setupSend(); }
    const want = new URLSearchParams(location.search).get('pack');
    if (want && PACKS[want]) { st = load(want); if (st.at < 0) st.at = 0; }
    render();
  }
  window.TrialPlayer = { state: () => st, design, detectable, fill: s => fill(s), exportText: () => exportText(), exportObject: () => exportObject(), measures };
  document.addEventListener('DOMContentLoaded', init);
})();
