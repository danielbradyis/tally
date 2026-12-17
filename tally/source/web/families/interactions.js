// Seven tests of how an effect differs or is carried, each picked from the list (listOnly; job stats-g9-s2, 14 Dec 2026; rows 9.13, 9.14 and 8.23 of docs/STATS-LIST.md):
//   interaction_interval          the effect of one variable on an outcome in each group, or at chosen values of a number, with the interval of the difference (engine door interaction_interval)
//   conjoint_amce                 average marginal component effects of the levels of the attributes of profiles, standard errors clustered by respondent (engine door conjoint_amce)
//   mediation                     the indirect effect through one mediator, by the product of paths with a seeded bootstrap interval; the Sobel z is shown beside it (engine door mediation)
//   mediation_parallel            two to ten mediators side by side: each specific indirect effect, their total and their contrasts (engine door mediation_parallel)
//   mediation_serial              two mediators in causal order: three indirect paths, their total and contrasts (engine door mediation_serial)
//   moderated_mediation           the first stage (X to mediator) depends on a moderator: the index of moderated mediation and the conditional indirect effects (engine door moderated_mediation)
//   moderated_mediation_second    the second stage (mediator to Y) depends on a moderator (engine door moderated_mediation_second)
// The hand-over (handover.js g9bInteraction, g9bAmce, g9bMediation) reads named columns: every column, level and number is the user's, chosen on the "You chose" page and never read from
// the data or defaulted; a row with a missing value leaves out and is counted; rows that share a unit refuse. The bootstrap is seed 1 with 5000 resamples, always, and the page says so.
// Numbers come only from the engine; the one figure of each test (a forest plot of what the table lists) is drawn here, the same drawing on the Result page and in the Report.
// Decisions: docs/jobs/g9-s2/DECISIONS.md. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['interaction_interval', 'conjoint_amce', 'mediation', 'mediation_parallel', 'mediation_serial', 'moderated_mediation', 'moderated_mediation_second'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { interaction_interval: 'Effect in each group, or at chosen values, with the interval of the difference', conjoint_amce: 'Conjoint profiles: average marginal component effects', mediation: 'Mediation through one mediator',
    mediation_parallel: 'Mediation through several mediators side by side', mediation_serial: 'Mediation through two mediators in a chain', moderated_mediation: 'Mediation moderated at the first stage', moderated_mediation_second: 'Mediation moderated at the second stage' };
  const MEDIATION = IDS.slice(2), MOST = 20, TYPED_MOST = 200, MOST_FOREST = 60, MOST_TABLE = 60, FEW_RESPONDENTS = 30;
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i, NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const grp = t => String(t).replace(/^(-?)(\d{4,})(?=\.|$)/, (m, sg, d) => sg + d.replace(/\B(?=(\d{3})+$)/g, ','));
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? grp(String(Number(v.toPrecision(k)))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const whole = v => grp(String(v));
  const hasCi = c => Array.isArray(c) && c.length === 2 && c.every(fin);
  const ciTxt = (c, tr, k = 3) => (hasCi(c) ? sig(c[0], k) + ' ' + tr('to') + ' ' + sig(c[1], k) : '');
  const lvlOf = (l, tr) => (fin(l) ? tr('{l}% CI', { l: String(Number((l * 100).toPrecision(3))) }) : tr('95% CI'));
  const lvlBoot = (l, tr) => (fin(l) ? tr('{l}% bootstrap CI', { l: String(Number((l * 100).toPrecision(3))) }) : tr('95% bootstrap CI'));
  const pCell = p => (fin(p) ? R.P.cell(p) : '');
  const pEq = p => (fin(p) ? R.P.eq(p) : '');
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const cnt = (n, one, many, tr) => (n === 1 ? tr(one, { n }) : tr(many, { n }));
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const nb = (a, b) => a + ' ' + b;

  /* the engine's refusals, under codes the adapter words (engine-adapter.js); a code not here gets its test's general one */
  const COMMON = { too_few_rows: 'g9b_too_few_rows', too_large: 'g9b_too_large', no_spread: 'g9b_no_spread', perfect_fit: 'g9b_perfect_fit', lengths_differ: 'g9b_layout', values_not_numbers: 'g9b_layout', values_missing: 'g9b_layout' };
  const REASONS = {
    interaction_interval: Object.assign({}, COMMON, { x_constant_in_group: 'ix_x_constant_in_group', aliased_columns: 'ix_aliased', separation: 'ix_separation', not_converged: 'ix_not_converged', y_not_binary: 'ix_outcome_levels', x_not_two_levels: 'ix_x_levels' }),
    conjoint_amce: Object.assign({}, COMMON, { too_few_respondents: 'cj_few_respondents', outcome_constant: 'g9b_no_spread', attributes_confounded: 'amce_confounded', attribute_has_one_level: 'amce_one_level', too_many_levels: 'amce_too_many_levels', levels_differ_only_by_rounding: 'cj_levels_rounding',
      too_much_work: 'g9b_too_large', too_many_rows: 'g9b_too_large', bad_restricted: 'cj_restricted_pair', bad_baseline: 'cj_baseline_level' }),
    mediation: Object.assign({}, COMMON, { bootstrap_failed: 'md_bootstrap_failed' }),
  };
  for (const id of MEDIATION.slice(1)) REASONS[id] = Object.assign({}, REASONS.mediation, { mediators_collinear: 'md_collinear', mediators_needed: 'md_mediators_count' });
  REASONS.mediation.mediators_collinear = 'md_collinear';
  const GENERAL = { interaction_interval: 'ix_layout', conjoint_amce: 'amce_layout', mediation: 'md_layout', mediation_parallel: 'md_layout', mediation_serial: 'md_layout', moderated_mediation: 'md_layout', moderated_mediation_second: 'md_layout' };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input, options || {}), { test: id }), q = primary.result;
    if (q && q.ok === false) primary.result = Object.assign({}, q, { reason: REASONS[id][q.reason] || GENERAL[id], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'interaction_interval') return Array.isArray(input.y) && Array.isArray(input.x) ? null : 'test_not_in_adapter';
    if (id === 'conjoint_amce') return Array.isArray(input.outcome) && rec(input.attributes) && Array.isArray(input.respondent) ? null : 'test_not_in_adapter';
    return Array.isArray(input.x) && Array.isArray(input.y) && (Array.isArray(input.m) || rec(input.m)) ? null : 'test_not_in_adapter';
  }
  const input = b => ({ groups: [{ name: ((b.unit && b.unit.design && b.unit.design.outcome) || ''), values: [] }], missing: [{ name: '', count: 0 }] });
  const perUnit = () => 1;
  const plans = c => (c.factors === 'one' || !c.factors) && !c.summary && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const planWords = (id, o, tr) => ({ interaction_interval: tr('The effect of one variable on an outcome in each group, or at chosen values of a number, and whether it differs, with an interval'),
    conjoint_amce: tr('The average effect of each level of each attribute on the choice or rating of a profile, with standard errors clustered by respondent'),
    mediation: tr('How much of the effect of one variable on an outcome runs through a mediator, with a bootstrap interval'),
    mediation_parallel: tr('How much of the effect of one variable on an outcome runs through each of several mediators, with bootstrap intervals'),
    mediation_serial: tr('How much of the effect of one variable on an outcome runs through two mediators in a chain, with bootstrap intervals'),
    moderated_mediation: tr('Whether the indirect effect through a mediator depends on a moderator of its first stage, with bootstrap intervals'),
    moderated_mediation_second: tr('Whether the indirect effect through a mediator depends on a moderator of its second stage, with bootstrap intervals') }[id] || '');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: id === 'interaction_interval' || id === 'conjoint_amce' ? tr('Significance level {a}, each estimate with its interval', { a: o.alpha }) : tr('{l}% bootstrap interval, no P value for the indirect effect', { l: String(Number(((1 - o.alpha) * 100).toPrecision(3))) }),
    comparisons: id === 'interaction_interval' ? tr('The effect in each group or at each value, and their difference') : id === 'conjoint_amce' ? tr('Each level of each attribute against its baseline') : tr('The indirect effects listed') });
  const ASKS = ['g11_no_rows', 'g9_column_gone', 'g9_roles_repeat', 'g9_too_many', 'g9_no_rows', 'g9_rows_share_unit', 'g9b_at_form',
    'ix_outcome_missing', 'ix_outcome_kind_missing', 'ix_x_missing', 'ix_x_kind_missing', 'ix_mod_kind_missing', 'ix_mod_missing', 'ix_event_missing', 'ix_xref_missing', 'ix_outcome_levels', 'ix_event_not_present', 'ix_x_levels', 'ix_xref_not_present', 'ix_group_levels', 'ix_groupref_not_present',
    'cj_outcome_missing', 'cj_respondent_missing', 'amce_attributes_missing', 'cj_baseline_column', 'cj_baseline_level', 'cj_restricted_pair',
    'md_x_missing', 'md_outcome_missing', 'md_mediators_count', 'md_moderator_missing'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the picks ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const nameOne = v => (typeof v === 'string' && v.trim() && v.length <= 200 ? v : '');
  const textOne = v => (typeof v === 'string' && v.trim() && v.length <= TYPED_MOST ? v : '');
  const nameList = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim() && x.length <= 200).slice(0, 30) : []);
  const pairList = v => (Array.isArray(v) ? v.filter(p => Array.isArray(p) && p.length === 2 && p.every(x => typeof x === 'string' && x.trim() && x.length <= 200)).slice(0, 30) : []);
  const NAMEP = ['ixOutcome', 'ixX', 'ixMod', 'ixEvent', 'ixXRef', 'ixGroupRef', 'cjOutcome', 'cjRespondent', 'mdX', 'mdOutcome', 'mdFirst', 'mdSecond', 'mdModerator'];
  const LISTP = ['ixCovariates', 'cjAttributes', 'mdMediators', 'mdCovariates'], PAIRP = ['cjBaselines', 'cjRestricted'], TEXTP = ['ixAt', 'mdAt'];
  const WORDS = { ixOutcomeKind: ['continuous', 'binary'], ixXKind: ['numbers', 'two'], ixModKind: ['groups', 'number'] };
  const PICKS = NAMEP.concat(LISTP, PAIRP, TEXTP, Object.keys(WORDS));
  function picked(c) {
    const P = {};
    for (const k of NAMEP) P[k] = nameOne(c[k]);
    for (const k of LISTP) P[k] = nameList(c[k]);
    for (const k of PAIRP) P[k] = pairList(c[k]);
    for (const k of TEXTP) P[k] = textOne(c[k]);
    for (const k of Object.keys(WORDS)) P[k] = WORDS[k].includes(c[k]) ? c[k] : '';
    return P;
  }
  const chosenOf = (id, P) => { const o = { id, factors: 'one', k: 0 }; for (const k of PICKS) { const v = P[k]; if (v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) o[k] = v; } return o; };

  /* ---------------- the datasheet ---------------- */
  const spaced = s => String(s).normalize('NFC').trim().replace(/\s+/g, ' ');
  function gather({ t, labels, picks, a, test }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), c = Object.assign({}, picks || {}, choiceOf(a)), P = picked(c), s = PL().subj(a);
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const columns = [];
    for (let j = 0; j < t.cols.length; j++) {
      if (!nm(j)) continue;
      const seen = new Set(), vals = []; let numeric = true, any = false;
      for (let r = 0; r < t.rows; r++) { const x = spaced(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]); if (!x || MISSING.test(x)) continue; any = true; if (!NUMERIC.test(x)) numeric = false; if (!seen.has(x) && x.length <= 200 && vals.length < 60) { seen.add(x); vals.push(x); } }
      if (!any) continue;
      columns.push({ name: nm(j), numeric: any && numeric, levels: seen.size, values: vals });
    }
    /* the hand-over reads the marked measurement column to find the rows (not used as a role); conjoint profiles need none */
    let measureCol = '';
    if (test !== 'conjoint_amce') { const w = W.TallyHandover.find({ cols, labels, options: {} }); if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') }; measureCol = nm(w.measure); }
    return { sheet: { cols, labels }, rows: [], order: [], measure: tr('Reading'), unit: '', unitShort: '', groupCol: '', measureCol, decimals: 2, others: [], holder: '', test, columns, picks: P, one: s.one, many: s.many, unitCol: '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'in-chk-' + h.toString(36); };
  const sel = (el, label, field, value, opts, describe, save, blank) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': describe ? 'true' : null, 'aria-describedby': describe, onchange: e => save({ [field]: e.currentTarget.value || null }) },
      [el('option', { value: '', text: blank })].concat(opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === value ? true : null }))))));
  const boxes = (el, legend, field, chosen, opts, describe, save) => el('fieldset', {}, el('legend', { text: legend }),
    opts.map(n => el('label', { class: 'doef' }, el('input', { type: 'checkbox', 'data-field': field, 'data-col': n, checked: chosen.includes(n) ? true : null, 'aria-describedby': describe,
      onchange: e => { const fs = e.currentTarget.closest('fieldset'); save({ [field]: [...fs.querySelectorAll('input[data-field="' + field + '"]')].filter(x => x.checked).map(x => x.getAttribute('data-col')) }); } }), ' ', el('span', { text: n }))));
  const txtBox = (el, label, field, value, save, eg) => el('p', {}, el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
    el('input', { type: 'text', 'data-field': field, 'aria-label': label, placeholder: eg || null, maxlength: String(TYPED_MOST), value: value || '', onchange: e => { const v = e.currentTarget.value; save({ [field]: v.trim() ? v.slice(0, TYPED_MOST) : null }); } })));
  function verdict(d, id, W) {
    const H = W.TallyHandover; let b = null;
    try { b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: chosenOf(id, d.picks), options: {} }); } catch (e) { b = null; }
    return b;
  }
  const opts = (names, drop, keep) => names.filter(n => !drop.includes(n) || n === keep).map(n => [n, n]);
  function screen(d, an, kit) {
    const { tr, trn, el, root: W } = kit, id = (an && an.id) || d.test, P = d.picks, dash = '-', b = verdict(d, id, W), ok = !!b && b.ok === true, u = ok ? b.unit : null, g = u ? u.design : {};
    const names = d.columns.map(q => q.name), col = n => d.columns.find(q => q.name === n) || { values: [], numeric: false, levels: 0 }, one = d.one, many = d.many;
    let more, heads, cells;
    const blank = tr('Choose a column');
    if (id === 'interaction_interval') {
      const used = [P.ixOutcome, P.ixX, P.ixMod].concat(P.ixCovariates).filter(Boolean), levs = n => col(n).values.slice(0, 60).map(v => [v, cut(v, 40)]);
      more = save => el('div', { 'data-design': 'interaction' },
        sel(el, tr('Outcome'), 'ixOutcome', P.ixOutcome, opts(names, used, P.ixOutcome), null, save, blank),
        sel(el, tr('The outcome is'), 'ixOutcomeKind', P.ixOutcomeKind, [['continuous', tr('A measurement (a number)')], ['binary', tr('Two outcomes (yes or no)')]], null, save, tr('Choose')),
        P.ixOutcomeKind === 'binary' ? sel(el, tr('The value counted as the event'), 'ixEvent', P.ixEvent, levs(P.ixOutcome), null, save, tr('Choose a value')) : null,
        sel(el, tr('The variable whose effect is studied'), 'ixX', P.ixX, opts(names, used, P.ixX), null, save, blank),
        sel(el, tr('It is'), 'ixXKind', P.ixXKind, [['numbers', tr('A number (the effect is a slope)')], ['two', tr('Two groups (the effect is a difference)')]], null, save, tr('Choose')),
        P.ixXKind === 'two' ? sel(el, tr('The reference group'), 'ixXRef', P.ixXRef, levs(P.ixX), null, save, tr('Choose a value')) : null,
        sel(el, tr('The effect may depend on'), 'ixMod', P.ixMod, opts(names, used, P.ixMod), null, save, blank),
        sel(el, tr('It is'), 'ixModKind', P.ixModKind, [['groups', tr('Groups (the effect is worked out in each)')], ['number', tr('A number (the effect is worked out at chosen values)')]], null, save, tr('Choose')),
        P.ixModKind === 'groups' ? sel(el, tr('The group the others are compared with (optional)'), 'ixGroupRef', P.ixGroupRef, levs(P.ixMod), null, save, tr('The first in alphabetical order')) : null,
        P.ixModKind === 'number' ? txtBox(el, tr('Values of it to work the effect out at (optional; left empty: the mean and one SD below and above it, as Hayes 2013 does)'), 'ixAt', P.ixAt, save, '10, 20, 30') : null,
        boxes(el, tr('Allow for (optional)'), 'ixCovariates', P.ixCovariates, names.filter(n => !used.filter(x => !P.ixCovariates.includes(x)).includes(n)), null, save));
      heads = [tr('Outcome'), tr('Effect of'), tr('Depends on'), tr('Allowed for'), many.charAt(0).toUpperCase() + many.slice(1)];
      cells = [P.ixOutcome || dash, P.ixX || dash, P.ixMod || dash, P.ixCovariates.join(', ') || dash, u ? whole(u.n) : dash];
    } else if (id === 'conjoint_amce') {
      const used = [P.cjOutcome, P.cjRespondent].concat(P.cjAttributes).filter(Boolean), pairs = P.cjRestricted, p0 = pairs[0] || ['', ''], levs = n => col(n).values.slice(0, 60).map(v => [v, cut(v, 40)]);
      const setBase = (save, attr, lv) => save({ cjBaselines: P.cjBaselines.filter(q => q[0] !== attr).concat(lv ? [[attr, lv]] : []) });
      more = save => el('div', { 'data-design': 'conjoint' },
        sel(el, tr('Outcome (1 or 0 for chosen, or a rating)'), 'cjOutcome', P.cjOutcome, opts(names, used, P.cjOutcome), null, save, blank),
        sel(el, tr('Respondent (who gave each answer)'), 'cjRespondent', P.cjRespondent, opts(names, used, P.cjRespondent), null, save, blank),
        boxes(el, tr('Attributes of the profiles'), 'cjAttributes', P.cjAttributes, names.filter(n => !used.filter(x => !P.cjAttributes.includes(x)).includes(n)), null, save),
        ...P.cjAttributes.map(a => sel(el, tr('Baseline level of {a}', { a }), 'cjBaseline', (P.cjBaselines.find(q => q[0] === a) || ['', ''])[1], levs(a), null, (o) => setBase(save, a, o.cjBaseline), tr('The first level seen in the sheet'))),
        P.cjAttributes.length >= 2 ? sel(el, tr('Two attributes whose combinations were restricted in the design (optional)'), 'cjRestricted', p0[0], opts(P.cjAttributes, [p0[1]], p0[0]), null, o => save({ cjRestricted: o.cjRestricted ? [[o.cjRestricted, p0[1] || '']].filter(q => q[1]) : [] }), tr('None')) : null,
        P.cjAttributes.length >= 2 && p0[0] ? sel(el, tr('and'), 'cjRestricted2', p0[1], opts(P.cjAttributes, [p0[0]], p0[1]), null, o => save({ cjRestricted: o.cjRestricted2 ? [[p0[0], o.cjRestricted2]] : [] }), tr('Choose an attribute')) : null);
      heads = [tr('Outcome'), tr('Respondent'), tr('Attributes'), tr('Profiles'), tr('Respondents')];
      cells = [P.cjOutcome || dash, P.cjRespondent || dash, P.cjAttributes.join(', ') || dash, u ? whole(u.rows) : dash, u ? whole(u.n) : dash];
    } else {
      const serial = id === 'mediation_serial', moderated = id === 'moderated_mediation' || id === 'moderated_mediation_second', ms = serial ? [P.mdFirst, P.mdSecond].filter(Boolean) : P.mdMediators;
      const used = [P.mdX, P.mdOutcome, P.mdModerator].concat(ms, P.mdCovariates).filter(Boolean);
      more = save => el('div', { 'data-design': 'mediation' },
        sel(el, tr('The cause (X)'), 'mdX', P.mdX, opts(names, used, P.mdX), null, save, blank),
        sel(el, tr('The outcome (Y)'), 'mdOutcome', P.mdOutcome, opts(names, used, P.mdOutcome), null, save, blank),
        serial ? el('div', {}, sel(el, tr('First mediator'), 'mdFirst', P.mdFirst, opts(names, used, P.mdFirst), null, save, blank), sel(el, tr('Second mediator (X acts through the first, then this)'), 'mdSecond', P.mdSecond, opts(names, used, P.mdSecond), null, save, blank))
          : boxes(el, id === 'mediation' ? tr('Mediator (choose one)') : id === 'mediation_parallel' ? tr('Mediators (choose 2 to 10)') : tr('Mediators (choose 1 to 10)'), 'mdMediators', P.mdMediators, names.filter(n => !used.filter(x => !P.mdMediators.includes(x)).includes(n)), null, save),
        moderated ? sel(el, id === 'moderated_mediation' ? tr('Moderator of the path from X to the mediator') : tr('Moderator of the path from the mediator to Y'), 'mdModerator', P.mdModerator, opts(names, used, P.mdModerator), null, save, blank) : null,
        moderated ? txtBox(el, tr('Values of the moderator to work the indirect effect out at (optional; left empty: the mean and one SD below and above it, as Hayes 2013 does)'), 'mdAt', P.mdAt, save, '10, 20, 30') : null,
        boxes(el, tr('Allow for (optional)'), 'mdCovariates', P.mdCovariates, names.filter(n => !used.filter(x => !P.mdCovariates.includes(x)).includes(n)), null, save));
      heads = [tr('Cause'), tr('Mediators'), tr('Outcome'), moderated ? tr('Moderator') : tr('Allowed for'), many.charAt(0).toUpperCase() + many.slice(1)];
      cells = [P.mdX || dash, ms.join(serial ? ' ' + tr('then') + ' ' : ', ') || dash, P.mdOutcome || dash, moderated ? P.mdModerator || dash : P.mdCovariates.join(', ') || dash, u ? whole(u.n) : dash];
    }
    const checks = [];
    if (b && !b.ok) { const t = W.TallyEngineAdapter ? W.TallyEngineAdapter.stopWords(b, tr, kit.PL().subj({})) : tr('This cannot be run yet.'); checks.push([false, t, rowId('run', t)]); }
    if (ok) {
      const left = u.leftMissing || 0, t = id === 'conjoint_amce' ? tr('Every row is one profile; the standard errors count each respondent once') : u.column ? tr('{c}: one row for each {one}', { c: bare(u.column), one }) : tr('Each row assumed to be a separate {one}', { one });
      checks.push([true, t, rowId('unit', t)]);
      if (left) checks.push([true, tr('Rows left out for a missing value: {k}', { k: left }), rowId('left', 'l')]);
      if (MEDIATION.includes(id)) { const t2 = tr('The interval is a bootstrap of {b} resamples with seed {s}, the same every time', { b: whole(g.B), s: g.seed }); checks.push([true, t2, rowId('boot', t2)]); }
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: ok, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function facts(pr, T, unit) { const g = (unit && unit.design) || {}; return { pr, T, unit: unit || {}, g, n: unit && fin(unit.n) ? unit.n : 0, rows: unit && fin(unit.rows) ? unit.rows : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 }; }
  function read(p) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); }
  const tableEl = (el, t, many) => el('table', { class: 'rtab cm' }, (many || t.showTitle) && t.title ? el('caption', { text: t.title }) : null, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
    el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c, class: i ? (/ to /.test(c) ? 'nw ci' : 'nw') : null }))))));
  const checkList = (el, tr, ck) => (ck.length ? [el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t })))] : []);
  const wrap = (w, s, tr) => (s ? tr('{w} ({u})', { w, u: s }) : w);

  /* ---------------- 9.13: the interaction with its interval ---------------- */
  function ixModel(x, tr) {
    const pr = x.pr, g = x.g, bin = pr.outcome === 'binary', stat = bin ? 'z' : 't', yN = bare(g.outcome), xN = bare(g.x), mN = bare(g.modifier), ci = lvlOf(pr.level, tr), uY = bin ? tr('log odds') : unitIn(g.outcome), lead = tr('Effect');
    const effH = wrap(lead, uY, tr), orH = tr('Odds ratio ({l})', { l: lvlOf(pr.level, tr) });
    const out = { words: [], tables: [], cautions: [], est: [], forest: { rows: [], axis: wrap(tr('Effect of {x}', { x: xN }), uY, tr) } };
    const xs = g.xKind === 'two' ? tr('moving from {r} to {c}', { r: g.xReference, c: g.xCompared }) : tr('a one-unit rise');
    if (pr.modifier === 'group') {
      const E = pr.effects, D = pr.differences, j = pr.interaction, k = E.length, n = pr.counts || [];
      const lo = E.reduce((a, q) => (q.estimate < a.estimate ? q : a), E[0]), hi = E.reduce((a, q) => (q.estimate > a.estimate ? q : a), E[0]);
      out.words.push(tr('The effect of {x} ({xs}) on {y} was worked out in each of {k} groups: it ranged from {a} in {ga} to {b} in {gb}.', { x: xN, xs, y: yN, k, a: sig(lo.estimate), ga: lo.group, b: sig(hi.estimate), gb: hi.group }));
      out.words.push(bin ? tr('The test of whether the effect differs between the groups gave chi-square({d}) = {c}, {p}.', { d: j.df, c: sig(j.chi2), p: pEq(j.p) }) : tr('The test of whether the effect differs between the groups gave F({d1}, {d2}) = {f}, {p}.', { d1: j.df1, d2: sig(j.df2, 4), f: sig(j.F), p: pEq(j.p) }));
      if (D.length === 1) out.words.push(tr('The effect in {g} minus the effect in {r} is {d} ({ci} {c}).', { g: D[0].group, r: D[0].reference, d: sig(D[0].estimate), ci, c: ciTxt(D[0].ci, tr) }));
      if ((pr.warnings || []).includes('one_group_only_not_an_interaction')) out.cautions.push(tr('The effect is clearly different from 0 in some groups and not in others, but the groups were not shown to differ from each other: a difference in significance is not a significant difference (Gelman and Stern 2006).'));
      out.tables.push({ title: tr('Effect of {x} in each group', { x: xN }), head: [tr('Group'), tr('n')].concat([effH, ci], bin ? [orH] : [], ['P']), rows: E.map((q, i) => [cut(q.group, 30), whole(n[i] || 0), sig(q.estimate), ciTxt(q.ci, tr), ...(bin ? [sig(q.oddsRatio) + ' (' + ciTxt(q.oddsRatioCi, tr) + ')'] : []), pCell(q.p)]) });
      out.tables.push({ title: tr('Difference of each group from {r}', { r: pr.reference }), head: [tr('Group'), wrap(tr('Difference'), uY, tr), ci].concat(bin ? [tr('Ratio of odds ratios')] : [], ['P']), rows: D.map(q => [cut(q.group, 30), sig(q.estimate), ciTxt(q.ci, tr), ...(bin ? [sig(q.oddsRatio) + ' (' + ciTxt(q.oddsRatioCi, tr) + ')'] : []), pCell(q.p)]) });
      out.tables.push({ title: tr('Test of the interaction'), head: bin ? [tr('Statistic'), tr('df'), 'P'] : [tr('Statistic'), tr('df'), 'P'], rows: [bin ? ['χ²', String(j.df), pCell(j.p)] : ['F', j.df1 + ', ' + sig(j.df2, 4), pCell(j.p)]] });
      out.forest.rows = E.map(q => ({ label: q.group, est: q.estimate, lo: q.ci[0], hi: q.ci[1] }));
      out.est = E.map(q => [tr('Effect in {g}', { g: q.group }), sig(q.estimate, 4) + ' (' + ciTxt(q.ci, tr, 4) + ')']).concat(D.map(q => [tr('Difference, {g} minus {r}', { g: q.group, r: q.reference }), sig(q.estimate, 4) + ' (' + ciTxt(q.ci, tr, 4) + ')']));
    } else {
      const S = pr.slopes, I = pr.interaction, jn = pr.johnsonNeyman, def = !g.at;
      out.words.push(tr('The effect of {x} on {y} depends on {m}: it changes by {i} ({ci} {c}, {p}) for each unit of {m}.', { x: xN, y: yN, m: mN, i: sig(I.estimate), ci, c: ciTxt(I.ci, tr), p: pEq(I.p) }));
      out.words.push(def ? tr('The effect was worked out at the mean of {m} and one standard deviation below and above it: {l}.', { m: mN, l: S.map(q => tr('{e} at {v}', { e: sig(q.estimate), v: sig(q.at) })).join('; ') })
        : tr('The effect was worked out at the values of {m} chosen: {l}.', { m: mN, l: S.map(q => tr('{e} at {v}', { e: sig(q.estimate), v: sig(q.at) })).join('; ') }));
      const rg = jn.observedRange || [];
      out.words.push(jn.always ? tr('The effect differs from 0 at every value of {m}.', { m: mN }) : jn.never ? tr('The effect is not shown to differ from 0 at any value of {m}.', { m: mN })
        : tr('The effect differs from 0 {w} {a} to {b} of {m} (Johnson-Neyman values; the values of {m} observed run from {lo} to {hi}).', { w: jn.significantOutside ? tr('outside') : tr('between'), a: sig(jn.lower), b: sig(jn.upper), m: mN, lo: sig(rg[0]), hi: sig(rg[1]) }));
      out.tables.push({ title: tr('Effect of {x} at values of {m}', { x: xN, m: mN }), head: [wrap(mN, unitIn(g.modifier), tr), effH, ci].concat(bin ? [orH] : [], ['P']), rows: S.map(q => [sig(q.at), sig(q.estimate), ciTxt(q.ci, tr), ...(bin ? [sig(q.oddsRatio) + ' (' + ciTxt(q.oddsRatioCi, tr) + ')'] : []), pCell(q.p)]) });
      out.tables.push({ title: tr('Change in the effect of {x} for each unit of {m}', { x: xN, m: mN }), head: [wrap(tr('Change'), uY, tr), ci, 'P'], rows: [[sig(I.estimate), ciTxt(I.ci, tr), pCell(I.p)]] });
      out.forest.rows = S.map(q => ({ label: mN + ' = ' + sig(q.at), est: q.estimate, lo: q.ci[0], hi: q.ci[1] }));
      out.est = S.map(q => [tr('Effect at {v}', { v: sig(q.at, 4) }), sig(q.estimate, 4) + ' (' + ciTxt(q.ci, tr, 4) + ')']).concat([[tr('Change per unit of {m}', { m: mN }), sig(I.estimate, 4) + ' (' + ciTxt(I.ci, tr, 4) + ')'], [tr('Johnson-Neyman values'), jn.lower === null || jn.lower === undefined ? (jn.always ? tr('differs everywhere') : tr('not shown to differ at any value')) : sig(jn.lower, 4) + ' ' + tr('and') + ' ' + sig(jn.upper, 4)]]);
    }
    if (bin) out.cautions.push(tr('The effects are on the log-odds scale; the odds ratio is shown beside each.'));
    out.cautions.push(tr('The interaction is a difference between effects; a separate P for each group is not a test of whether the groups differ.'));
    if (g.covariates && g.covariates.length) out.cautions.push(tr('Allowed for: {c}.', { c: g.covariates.join(', ') }));
    return out;
  }

  /* ---------------- 9.14: conjoint profiles ---------------- */
  const keyName = (x, k) => { const i = (x.g.keys || []).indexOf(k); return i >= 0 ? bare(x.g.attributes[i]) : k; };
  function cjModel(x, tr) {
    const pr = x.pr, g = x.g, A = pr.amce || [], ci = lvlOf(pr.level, tr), bin = g.binary, uY = bin ? tr('probability') : unitIn(g.outcome), yN = bare(g.outcome), none = A.some(q => q.estimate === null);
    const out = { words: [], tables: [], cautions: [], est: [], forest: { rows: [], axis: wrap(tr('Average marginal component effect'), uY, tr) } };
    const pos = A.filter(q => fin(q.estimate)), top = pos.reduce((a, q) => (a === null || Math.abs(q.estimate) > Math.abs(a.estimate) ? q : a), null);
    out.words.push(tr('The effects of {k} attribute levels on {y} were estimated from {n} profiles judged by {r} respondents, with standard errors clustered by respondent.', { k: A.length, y: yN, n: whole(x.rows), r: whole(x.n) }));
    if (top) out.words.push(tr('The largest effect is that of {l} ({a}) against {b}: {e} ({ci} {c}, {p}).', { l: top.level, a: keyName(x, top.attribute), b: top.baseline, e: sig(top.estimate), ci, c: ciTxt(top.interval, tr), p: pEq(top.p) }));
    out.tables.push({ title: tr('Average marginal component effects'), head: [tr('Attribute'), tr('Level'), wrap(tr('AMCE'), uY, tr), ci, 'P'],
      rows: A.slice(0, MOST_TABLE).map(q => [cut(keyName(x, q.attribute), 24), cut(String(q.level), 24), fin(q.estimate) ? sig(q.estimate) : tr('not defined'), hasCi(q.interval) ? ciTxt(q.interval, tr) : '', pCell(q.p)]) });
    out.forest.rows = A.filter(q => fin(q.estimate) && hasCi(q.interval)).slice(0, MOST_FOREST).map(q => ({ label: cut(keyName(x, q.attribute), 14) + ': ' + cut(String(q.level), 16), est: q.estimate, lo: q.interval[0], hi: q.interval[1] }));
    out.est = [[tr('Respondents'), whole(x.n)], [tr('Profiles'), whole(x.rows)], [tr('Degrees of freedom'), whole(pr.df) + ' (' + tr('respondents minus 1') + ')'], [tr('R²'), sig(pr.rSquared, 3)]].concat(A.slice(0, MOST_TABLE).map(q => [keyName(x, q.attribute) + ' = ' + q.level, fin(q.estimate) ? sig(q.estimate, 4) + (hasCi(q.interval) ? ' (' + ciTxt(q.interval, tr, 4) + ')' : '') : tr('not defined')]));
    if ((pr.warnings || []).includes('few_respondents')) out.cautions.push(tr('There are fewer than {k} respondents, so the clustered standard errors are likely too small and the intervals too narrow (Cameron and Miller 2015).', { k: FEW_RESPONDENTS }));
    if (pr.seReason) out.cautions.push(tr('The outcome is fitted without residual variation, so no standard errors, intervals or P values are given.'));
    if (none) out.cautions.push(tr('A level with no estimate was never shown with a level of its restricting attribute that the baseline also had.'));
    for (const q of pr.restricted || []) out.cautions.push(tr('{a} and {b} were restricted in the design: {k} combinations never appeared.', { a: keyName(x, q.attributes[0]), b: keyName(x, q.attributes[1]), k: (q.missingCombinations || []).length }));
    out.cautions.push(tr('Each effect is the average change in {y} from showing the level instead of its baseline, whatever the other attributes show; it does not say which levels respondents like best, only how much the level changes the answer (Hainmueller, Hopkins and Yamamoto 2014).', { y: yN }));
    { const seenB = new Map(); for (const q of A) if (!seenB.has(q.attribute)) seenB.set(q.attribute, q.baseline); out.cautions.push(tr('Each effect is against the baseline level: {l}.', { l: [...seenB].map(([k, v]) => keyName(x, k) + ' ' + cut(String(v), 24)).join('; ') })); }
    if (!x.g.baselines.length) out.cautions.push(tr('Each baseline is the first level of its attribute seen in the sheet; choose one on the "You chose" page to change it.'));
    return out;
  }

  /* ---------------- 8.23: mediation ---------------- */
  const mName = (x, k) => { const names = x.g.mediators || [], i = /^m(\d+)$/.exec(String(k)); return bare(names[i ? Number(i[1]) - 1 : 0] || String(k)); };
  const pathRow = (q, label) => [label, sig(q.estimate), fin(q.se) ? sig(q.se) : '', pCell(q.p)];
  function mdModel(x, tr) {
    const pr = x.pr, g = x.g, id = x.T, bi = lvlBoot(pr.level, tr), xN = bare(g.x), yN = bare(g.outcome), mN = k => mName(x, k), B = (pr.bootstrap && pr.bootstrap.B) || g.B, seed = (pr.bootstrap && pr.bootstrap.seed) || g.seed;
    const out = { words: [], tables: [], cautions: [], est: [], forest: { rows: [], axis: tr('Indirect effect on {y}', { y: yN }) } };
    const eff = (name, q) => ({ name, est: q.estimate, lo: q.interval[0], hi: q.interval[1], se: q.bootstrapSe });
    const effRows = []; let paths = [];
    const toTable = rows => ({ title: tr('Indirect effects (bootstrap, {b} resamples)', { b: whole(B) }), head: [tr('Effect'), tr('Estimate'), bi, tr('Excludes 0')], rows: rows.map(r => [r.name, sig(r.est), ciTxt([r.lo, r.hi], tr), r.zero ? tr('yes') : tr('no')]) });
    if (id === 'mediation') {
      const ind = pr.indirect, m = mN('m'); effRows.push(Object.assign(eff(tr('{x} through {m}', { x: xN, m }), ind), { zero: ind.excludesZero }));
      paths = [pathRow(pr.a, tr('{x} to {m} (a)', { x: xN, m })), pathRow(pr.b, tr('{m} to {y}, allowing for {x} (b)', { m, y: yN, x: xN })), pathRow(pr.direct, tr('{x} to {y}, allowing for {m} (direct, c′)', { x: xN, y: yN, m })), pathRow(pr.total, tr('{x} to {y} (total, c)', { x: xN, y: yN }))];
      out.words.push(tr('The indirect effect of {x} on {y} through {m} is {e} ({bi} {c}); the interval {z} 0.', { x: xN, y: yN, m, e: sig(ind.estimate), bi, c: ciTxt(ind.interval, tr), z: ind.excludesZero ? tr('excludes') : tr('includes') }));
      out.words.push(tr('The direct effect is {d} and the total effect is {t}; the indirect effect is the product of the path from {x} to {m} ({a}) and the path from {m} to {y} ({b}).', { d: sig(pr.direct.estimate), t: sig(pr.total.estimate), x: xN, m, y: yN, a: sig(pr.a.estimate), b: sig(pr.b.estimate) }));
      if (pr.sobel) out.est.push([tr('Sobel z (not the test)'), sig(pr.sobel.z, 4) + ', ' + pEq(pr.sobel.p)], [tr('Sobel standard error'), sig(pr.sobel.se, 4)]);
    } else if (id === 'mediation_parallel') {
      const ms = pr.mediators.map(mN);
      pr.indirect.forEach((q, i) => effRows.push(Object.assign(eff(tr('{x} through {m}', { x: xN, m: ms[i] }), q), { zero: q.excludesZero }))); effRows.push(Object.assign(eff(tr('Total indirect'), pr.totalIndirect), { zero: pr.totalIndirect.excludesZero }));
      pr.contrasts.forEach(q => effRows.push(Object.assign(eff(tr('{a} minus {b}', { a: mN(q.mediators[0]), b: mN(q.mediators[1]) }), q), { zero: q.excludesZero })));
      pr.a.forEach((q, i) => paths.push(pathRow(q, tr('{x} to {m} (a)', { x: xN, m: ms[i] })))); pr.b.forEach((q, i) => paths.push(pathRow(q, tr('{m} to {y} (b)', { m: ms[i], y: yN })))); paths.push(pathRow(pr.direct, tr('Direct (c′)')), pathRow(pr.total, tr('Total (c)')));
      const sp = pr.indirect.filter(q => q.excludesZero).length;
      out.words.push(tr('The total indirect effect of {x} on {y} through {k} mediators is {e} ({bi} {c}).', { x: xN, y: yN, k: ms.length, e: sig(pr.totalIndirect.estimate), bi, c: ciTxt(pr.totalIndirect.interval, tr) }));
      out.words.push(sp ? tr('{k} of the {n} specific indirect effects have an interval that excludes 0: {l}.', { k: sp, n: ms.length, l: joinNames(pr.indirect.map((q, i) => (q.excludesZero ? ms[i] : null)).filter(Boolean), tr) }) : tr('No specific indirect effect has an interval that excludes 0.'));
    } else if (id === 'mediation_serial') {
      const m1 = mN('m1'), m2 = mN('m2'), nm = p => (p.length === 1 ? tr('{x} through {m}', { x: xN, m: mN(p[0]) }) : tr('{x} through {a} then {b}', { x: xN, a: mN(p[0]), b: mN(p[1]) }));
      pr.indirect.forEach(q => effRows.push(Object.assign(eff(nm(q.path), q), { zero: q.excludesZero }))); effRows.push(Object.assign(eff(tr('Total indirect'), pr.totalIndirect), { zero: pr.totalIndirect.excludesZero }));
      const lab = p => (p.length === 1 ? mN(p[0]) : mN(p[0]) + ' ' + tr('then') + ' ' + mN(p[1]));
      pr.contrasts.forEach(q => effRows.push(Object.assign(eff(tr('{a} minus {b}', { a: lab(q.paths[0]), b: lab(q.paths[1]) }), q), { zero: q.excludesZero })));
      const P0 = pr.paths; paths = [pathRow(P0.a1, tr('{x} to {m} (a1)', { x: xN, m: m1 })), pathRow(P0.a2, tr('{x} to {m} (a2)', { x: xN, m: m2 })), pathRow(P0.d21, tr('{a} to {b} (d21)', { a: m1, b: m2 })), pathRow(P0.b1, tr('{m} to {y} (b1)', { m: m1, y: yN })), pathRow(P0.b2, tr('{m} to {y} (b2)', { m: m2, y: yN })), pathRow(pr.direct, tr('Direct (c′)')), pathRow(pr.total, tr('Total (c)'))];
      const ch = pr.indirect[2];
      out.words.push(tr('The total indirect effect of {x} on {y} through {a} and {b} is {e} ({bi} {c}).', { x: xN, y: yN, a: m1, b: m2, e: sig(pr.totalIndirect.estimate), bi, c: ciTxt(pr.totalIndirect.interval, tr) }));
      out.words.push(tr('The path through {a} then {b} is {e} ({bi} {c}); the interval {z} 0.', { a: m1, b: m2, e: sig(ch.estimate), bi, c: ciTxt(ch.interval, tr), z: ch.excludesZero ? tr('excludes') : tr('includes') }));
    } else {
      const first = id === 'moderated_mediation', wN = bare(g.moderator), ms = pr.mediators.map(mN), at = pr.at || [];
      pr.index.forEach((q, i) => effRows.push(Object.assign(eff(tr('Index of moderated mediation, {m}', { m: ms[i] }), q), { zero: q.excludesZero, fl: tr('Index, {m}', { m: ms[i] }) })));
      pr.conditional.forEach((c, i) => c.effects.forEach(q => effRows.push(Object.assign(eff(tr('Indirect effect through {m} at {w} = {v}', { m: ms[i], w: wN, v: sig(q.w) }), q), { zero: q.excludesZero, fl: tr('{m} at {w} = {v}', { m: ms[i], w: wN, v: sig(q.w) }) }))));
      if (first) { pr.a.forEach((q, i) => { paths.push(pathRow(q.x, tr('{x} to {m}', { x: xN, m: ms[i] })), pathRow(q.w, tr('{w} to {m}', { w: wN, m: ms[i] })), pathRow(q.xw, tr('{x} by {w} to {m}', { x: xN, w: wN, m: ms[i] }))); }); pr.b.forEach((q, i) => paths.push(pathRow(q, tr('{m} to {y} (b)', { m: ms[i], y: yN })))); }
      else { pr.a.forEach((q, i) => paths.push(pathRow(q, tr('{x} to {m} (a)', { x: xN, m: ms[i] })))); pr.b.forEach((q, i) => paths.push(pathRow({ estimate: q.mAtMeanW.estimate, se: q.mAtMeanW.se, p: q.mAtMeanW.p }, tr('{m} to {y} at the mean of {w}', { m: ms[i], y: yN, w: wN })), pathRow(q.mw, tr('{m} by {w} to {y}', { m: ms[i], w: wN, y: yN })))); paths.push(pathRow(pr.wAtMeanM, tr('{w} to {y} at the means of the mediators', { w: wN, y: yN }))); }
      paths.push(pathRow(pr.direct, tr('{x} to {y} (direct, c′)', { x: xN, y: yN })));
      const q0 = pr.index[0];
      out.words.push(tr('The index of moderated mediation through {m} is {e} ({bi} {c}); the interval {z} 0, so the indirect effect {d} {w}.', { m: ms[0], e: sig(q0.estimate), bi, c: ciTxt(q0.interval, tr), z: q0.excludesZero ? tr('excludes') : tr('includes'), d: q0.excludesZero ? tr('depends on') : tr('is not shown to depend on'), w: wN }));
      out.words.push(g.at ? tr('The indirect effects were worked out at the values of {w} chosen: {l}.', { w: wN, l: at.map(v => sig(v)).join(', ') }) : tr('The indirect effects were worked out at the mean of {w} and one standard deviation below and above it: {l}.', { w: wN, l: at.map(v => sig(v)).join(', ') }));
      if (pr.mediators.length > 1) out.cautions.push(tr('Each mediator has its own index; the table lists them separately and the intervals are not adjusted for their number.'));
    }
    out.tables.push(toTable(effRows), { title: tr('Paths (least squares)'), head: [tr('Path'), tr('Estimate'), tr('SE'), 'P'], rows: paths });
    out.forest.rows = effRows.map(r => ({ label: r.fl || r.name, est: r.est, lo: r.lo, hi: r.hi }));
    out.est = effRows.map(r => [r.name, sig(r.est, 4) + ' (' + ciTxt([r.lo, r.hi], tr, 4) + '), ' + tr('bootstrap SE {s}', { s: sig(r.se, 3) })]).concat(out.est, [[tr('Bootstrap'), tr('{b} resamples of whole rows, seed {s}; resamples left out: {f}', { b: whole(B), s: seed, f: (pr.bootstrap && pr.bootstrap.failed) || pr.indirect && pr.indirect.bootstrapFailed || 0 })]]);
    out.cautions.push(tr('The mediator was not randomised, so the indirect effect is causal only if nothing unmeasured affects both the mediator and the outcome.'));
    if (id === 'mediation') out.cautions.push(tr('The Sobel z is shown beside the bootstrap interval in the details, never as the test: the product of two estimates is not normally distributed.'));
    if (g.covariates && g.covariates.length) out.cautions.push(tr('Allowed for: {c}.', { c: g.covariates.join(', ') }));
    out.cautions.push(tr('The paths are least-squares fits and the intervals are a bootstrap of whole rows; the P values of the paths are for each path alone.'));
    return out;
  }
  const modelOf = (x, tr) => (x.T === 'interaction_interval' ? ixModel(x, tr) : x.T === 'conjoint_amce' ? cjModel(x, tr) : mdModel(x, tr));
  const drawable = x => !!x.pr && x.pr.ok === true && modelOf(x, s => s).forest.rows.some(r => fin(r.est));

  /* ---------------- the figure: a forest plot of what the table lists ---------------- */
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const INK = '#1d2b3a', BLUE = '#0072B2';
  const T = (px, py, t, o, fs) => '<text x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '" font-size="' + (fs || 12) + '" fill="' + INK + '"' + (o || '') + '>' + esc(t) + '</text>';
  function ticks(lo, hi) {
    if (!fin(lo) || !fin(hi) || !fin(hi - lo)) return [];
    if (!(hi > lo)) hi = lo + 1;
    const raw = (hi - lo) / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(v => v >= raw) || mag, out = [];
    if (!fin(step) || !(step > 0)) return [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9 && out.length < 11; k++) out.push(Number((k * step).toPrecision(12)));
    return out;
  }
  const axisTxt = v => grp(String(v)).replace('-', '−');
  function forestSvg(model, tr) {
    const rows = model.forest.rows.filter(r => fin(r.est)).slice(0, MOST_FOREST), W = 520, Lm = 210, Rm = 16, Tp = 12, rh = 22, B = 46, H = Tp + rows.length * rh + B;
    const all = rows.flatMap(r => [r.est, r.lo, r.hi].filter(fin)).concat([0]), lo0 = Math.min(...all), hi0 = Math.max(...all), pad = (hi0 - lo0 || 1) * 0.06, a = lo0 - pad, b = hi0 + pad;
    const px = v => Lm + ((v - a) / (b - a)) * (W - Lm - Rm), py = i => Tp + i * rh + rh / 2;
    let s = '<line x1="' + Lm + '" x2="' + (W - Rm) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="' + INK + '"/>';
    for (const t of ticks(a, b)) s += '<line x1="' + px(t).toFixed(1) + '" x2="' + px(t).toFixed(1) + '" y1="' + (H - B) + '" y2="' + (H - B + 5) + '" stroke="' + INK + '"/>' + T(px(t), H - B + 19, axisTxt(t), ' text-anchor="middle"');
    s += '<line x1="' + px(0).toFixed(1) + '" x2="' + px(0).toFixed(1) + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="' + INK + '" stroke-dasharray="3 3"/>';
    rows.forEach((r, i) => {
      s += T(Lm - 8, py(i) + 4, cut(r.label, 28), ' text-anchor="end"');
      if (fin(r.lo) && fin(r.hi)) s += '<line x1="' + px(r.lo).toFixed(1) + '" x2="' + px(r.hi).toFixed(1) + '" y1="' + py(i).toFixed(1) + '" y2="' + py(i).toFixed(1) + '" stroke="' + INK + '" stroke-width="1.6" data-row="' + i + '"/>';
      s += '<circle cx="' + px(r.est).toFixed(1) + '" cy="' + py(i).toFixed(1) + '" r="4.5" fill="' + BLUE + '" stroke="#fff" data-est="' + r.est + '" data-lo="' + (fin(r.lo) ? r.lo : '') + '" data-hi="' + (fin(r.hi) ? r.hi : '') + '"/>';
    });
    s += T((Lm + W - Rm) / 2, H - 6, R.cap1(model.forest.axis), ' text-anchor="middle"');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Lexend,sans-serif" role="img" aria-label="' + esc(tr('Each estimate with its interval, against 0')) + '">' + s + '</svg>';
  }
  function capOf(x, model, tr) {
    const k = model.forest.rows.length, shown = Math.min(k, MOST_FOREST), more = k > shown ? ' ' + tr('The first {m} of {k} are drawn.', { m: shown, k }) : '';
    if (x.T === 'interaction_interval') return tr('Effect with its {l}% interval, from {n} {u}. Dots: estimates; lines: intervals; the dashed line marks 0.', { l: String(Number(((x.pr.level || 0.95) * 100).toPrecision(3))), n: whole(x.n), u: x.n === 1 ? tr('row') : tr('rows') }) + more;
    if (x.T === 'conjoint_amce') return tr('Average marginal component effects with {l}% intervals from {n} profiles by {r} respondents. Dots: estimates; lines: intervals clustered by respondent; the dashed line marks 0.', { l: String(Number(((x.pr.level || 0.95) * 100).toPrecision(3))), n: whole(x.rows), r: whole(x.n) }) + more;
    return tr('Indirect effects with {l}% bootstrap intervals ({b} resamples of {n} rows, seed {s}). Dots: estimates; lines: intervals; the dashed line marks 0.', { l: String(Number(((x.pr.level || 0.95) * 100).toPrecision(3))), b: whole((x.pr.bootstrap && x.pr.bootstrap.B) || x.g.B), n: whole(x.n), s: (x.pr.bootstrap && x.pr.bootstrap.seed) || x.g.seed }) + more;
  }
  function figure(x, kit) {
    const { el, tr } = kit;
    if (!drawable(x)) return el('p', { class: 'later-note', text: tr('The figure could not be drawn.') });
    const m = modelOf(x, tr);
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: forestSvg(m, tr) }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), capOf(x, m, tr)), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), m = modelOf(x, tr);
    return { words: m.words, table: el('div', {}, ...m.tables.map(t => tableEl(el, t, m.tables.length > 1)), ...checkList(el, tr, m.cautions)), figure: figure(x, kit) };
  }
  const HOW = {
    interaction_interval: 'Least squares (or logistic maximum likelihood for two outcomes) of the outcome on the variable, the groups or the moderator, and their product, with the other columns allowed for (Aiken and West 1991); the effect in each group is the variable\'s coefficient plus the product\'s, with its standard error from the coefficient covariance; the joint test of every product is the Wald F test (chi-square for logistic); for a number, simple slopes at the values chosen and the Johnson-Neyman values (Bauer and Curran 2005)',
    conjoint_amce: 'Least squares of the outcome on dummies of the non-baseline levels of every attribute, with the variance clustered by respondent (CR1, G − 1 degrees of freedom; Cameron and Miller 2015); each coefficient is the average marginal component effect (Hainmueller, Hopkins and Yamamoto 2014); for two restricted attributes, the effect of a level is averaged over the levels of the other attribute allowed with both it and the baseline, each weighted by the share of all profiles with that level and renormalised over the shared levels',
    mediation: 'Paths by least squares: the mediator on the cause, then the outcome on the cause and the mediator; the indirect effect is their product, with a percentile bootstrap interval of whole rows (Efron and Tibshirani 1993; MacKinnon, Fairchild and Fritz 2007); the Sobel z is given beside it, never as the test',
    mediation_parallel: 'Each mediator on the cause, then the outcome on the cause and all the mediators (Preacher and Hayes 2008); specific indirect effects a × b, their total and the differences between them, with percentile bootstrap intervals of whole rows',
    mediation_serial: 'Two mediators in causal order (Hayes 2013, model 6): the first on the cause, the second on the cause and the first, the outcome on all three; indirect effects through the first, through the second and through both in turn, their total and their differences, with percentile bootstrap intervals of whole rows',
    moderated_mediation: 'The mediator on the cause, the moderator and their product, the outcome on the cause and the mediators (Hayes 2013, model 7); the index of moderated mediation is the product coefficient times b (Hayes 2015); conditional indirect effects at the values of the moderator, with percentile bootstrap intervals of whole rows',
    moderated_mediation_second: 'The mediators on the cause, the outcome on the cause, the moderator, the mediators and their products with the moderator (Hayes 2013, model 14; the products use centred values, an exact reparametrisation); the index of moderated mediation is a × b3 (Hayes 2015); conditional indirect effects at the values of the moderator, with percentile bootstrap intervals of whole rows' };
  const UNIT = { interaction_interval: 'Row', conjoint_amce: 'Respondent', mediation: 'Row', mediation_parallel: 'Row', mediation_serial: 'Row', moderated_mediation: 'Row', moderated_mediation_second: 'Row' };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), pr = x.pr, g = x.g, id = x.T, m = modelOf(x, tr), data = [];
    const rows = [[tr('Method'), tr(HOW[id])], [tr('Rows from'), tr('the datasheet')]];
    if (id === 'interaction_interval') {
      rows.push([tr('Outcome'), g.outcome + (g.outcomeKind === 'binary' ? ' (' + tr('event: {e}', { e: g.event }) + ')' : '')], [tr('Effect of'), g.x + (g.xKind === 'two' ? ' (' + tr('{c} against {r}', { c: g.xCompared, r: g.xReference }) + ')' : '')], [tr('Depends on'), g.modifier]);
      if (g.modKind === 'number') rows.push([tr('Values of {m}', { m: bare(g.modifier) }), g.at ? g.at.map(v => sig(v, 4)).join(', ') : tr('the mean and one standard deviation below and above it (n − 1), as Hayes (2013) does')]);
      if (g.covariates.length) rows.push([tr('Allowed for'), g.covariates.join(', ')]);
    } else if (id === 'conjoint_amce') {
      rows.push([tr('Outcome'), g.outcome], [tr('Respondent'), g.respondent], [tr('Attributes'), g.attributes.join(', ')], [tr('Baselines'), g.baselines.length ? g.baselines.map(q => q[0] + ': ' + q[1]).join('; ') : tr('the first level of each attribute seen in the sheet')]);
      if (g.restricted.length) rows.push([tr('Restricted pairs'), g.restricted.map(q => q.join(' ' + tr('and') + ' ')).join('; ')]);
      data.push(el('h3', { text: tr('Marginal means') }), tableEl(el, { head: [tr('Attribute'), tr('Level'), tr('Profiles'), tr('Mean'), tr('SE')], rows: (pr.marginalMeans || []).slice(0, MOST_TABLE).map(q => [cut(keyName(x, q.attribute), 24), cut(String(q.level), 24), whole(q.n), sig(q.estimate, 4), fin(q.se) ? sig(q.se, 3) : '']) }, false));
    } else {
      rows.push([tr('Cause'), g.x], [tr('Outcome'), g.outcome], [tr('Mediators'), g.mediators.join(id === 'mediation_serial' ? ' → ' : ', ')]);
      if (g.moderator) rows.push([tr('Moderator'), g.moderator], [tr('Values of the moderator'), g.at ? g.at.map(v => sig(v, 4)).join(', ') : tr('the mean and one standard deviation below and above it (n − 1), as Hayes (2013) does')]);
      if (g.covariates.length) rows.push([tr('Allowed for'), g.covariates.join(', ')]);
      rows.push([tr('Bootstrap'), tr('{b} resamples of whole rows, seed {s}', { b: whole(g.B), s: g.seed })]);
    }
    return { died: false, unit: tr(UNIT[id]), data, test: [el('h3', { text: tr('Method') }), kv(rows), el('h3', { text: tr('Estimate') }), kv(m.est)].concat(m.cautions.length ? [el('h3', { text: tr('Checks') }), el('ul', { class: 'chk' }, m.cautions.map(t => el('li', { text: t })))] : []),
      analysed: id === 'conjoint_amce' ? trn(x.n, '1 respondent', '{n} respondents') : trn(x.n, '1 row', '{n} rows'), entered: fin(x.unit.rows) ? trn(x.unit.rows + x.left, '1 row', '{n} rows') : undefined };
  }

  /* ---------------- the report ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return Object.assign(facts(r.primary.result, r.primary.test, r.unit || {}), { mm: m }); }
  const wrapHead = h => String(h).split(' ').reduce((ls, w) => { const l = ls[ls.length - 1]; if (l && (l + ' ' + w).length <= 18) ls[ls.length - 1] = l + ' ' + w; else ls.push(w); return ls; }, []).join('\n');
  const NOUN = { interaction_interval: ['row', 'rows'], conjoint_amce: ['profile', 'profiles'] };
  const reportDoc = {
    unitWords(c, kit) { const n = NOUN[c.test] || ['row', 'rows']; return { one: kit.tr(n[0]), many: kit.tr(n[1]) }; },
    methodSentence(c, kit, version) {
      const tr = kit.tr, v = { t: version }, id = c.test;
      const s = { interaction_interval: [tr('The effect of one variable in each group, or at chosen values of another, was estimated with the interval of its difference in Tally {t}.', v), tr('The effect of one variable in each group, or at chosen values of another, was estimated with the interval of its difference in Tally.')],
        conjoint_amce: [tr('Average marginal component effects of conjoint profiles were estimated with standard errors clustered by respondent in Tally {t}.', v), tr('Average marginal component effects of conjoint profiles were estimated with standard errors clustered by respondent in Tally.')] }[id]
        || [tr('Indirect effects were estimated by the product of paths with a percentile bootstrap interval in Tally {t}.', v), tr('Indirect effects were estimated by the product of paths with a percentile bootstrap interval in Tally.')];
      return version ? s[0] : s[1];
    },
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), m = modelOf(x, tr), notes = m.cautions;
      return { tables: m.tables.map(t => ({ title: t.title, columns: t.head.map(wrapHead), rows: t.rows })), paragraphs: [kit.bound(m.words.join(' '))].concat(notes, [tr('How the test was chosen, the checks and the methods are in the supplementary information.')]), screenOnly: [notes.length + 1] };
    },
    unitSentence(c, kit) {
      const tr = kit.tr;
      return c.test === 'conjoint_amce' ? tr('Each row is one profile shown to a respondent; the answers of one respondent are not independent, so the standard errors count each respondent once.') : tr('Each row was taken as one independent unit.');
    },
    question(c, kit) { const tr = kit.tr; return { interaction_interval: tr('Whether the effect of one variable differs between groups or across the values of another, and by how much'), conjoint_amce: tr('How much each level of each attribute changes the choice or rating of a profile'),
      mediation: tr('How much of the effect of the cause on the outcome runs through the mediator'), mediation_parallel: tr('How much of the effect of the cause on the outcome runs through each mediator'), mediation_serial: tr('How much of the effect of the cause on the outcome runs through the mediators in turn'),
      moderated_mediation: tr('Whether the indirect effect depends on a moderator of the first stage'), moderated_mediation_second: tr('Whether the indirect effect depends on a moderator of the second stage') }[c.test] || ''; },
    groupsUnit(c, kit) {
      const x = ofReport(c, kit), tr = kit.tr;
      return x.T === 'conjoint_amce' ? tr('{p} from {r}; standard errors clustered by respondent', { p: cnt(x.rows, '1 profile', '{n} profiles', tr), r: cnt(x.n, '1 respondent', '{n} respondents', tr) }) : cnt(x.n, '1 row', '{n} rows', tr);
    },
    methodsFirst(c, kit) { const x = ofReport(c, kit), tr = kit.tr; return kit.rich('{t}', { t: x.T === 'conjoint_amce' ? cnt(x.rows, '1 profile was read.', '{n} profiles were read.', tr) : cnt(x.n, '1 row was read.', '{n} rows were read.', tr) }); },
    usedSentence(c, kit) { const x = ofReport(c, kit); return x.left ? (x.rows === 1 ? kit.tr('1 row with all the values chosen was used.') : kit.tr('{n} rows with all the values chosen were used.', { n: x.rows })) : kit.tr('Every row with all the values chosen was used.'); },
    missingLine(c, kit) { const x = ofReport(c, kit); return x.left ? (x.left === 1 ? kit.tr('1 row was left out because a value was missing; nothing was filled in or estimated.') : kit.tr('{k} rows were left out because a value was missing; nothing was filled in or estimated.', { k: x.left })) : kit.tr('None: every row had all the values chosen, and all were used.'); },
    figure(c, kit) { const x = ofReport(c, kit); return { label: kit.tr('Figure 1.'), caption: drawable(x) ? capOf(x, modelOf(x, kit.tr), kit.tr) : kit.tr('No figure could be drawn.') }; },
    methodName(c, { tr }) { return nameOf(c.test, tr); },
    testRow(c, kit) { return kit.tr(HOW[ofReport(c, kit).T]); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      return [row(tr('Independence'), x.T === 'conjoint_amce' ? tr('Profiles of one respondent are clustered; respondents are taken as independent') : tr('Each row is taken as one independent unit'))].concat(modelOf(x, tr).cautions.map(t => row(tr('Caution'), t)));
    },
    effectRows(c, kit) { return modelOf(ofReport(c, kit), kit.tr).est.map(r => kit.row(r[0], r[1])); },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !IDS.includes(r.primary.test)) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(pr, r.primary.test, r.unit || {});
      if (!drawable(x)) return { ok: false, reason: tr('no figure is drawn for this test') };
      const svg = forestSvg(modelOf(x, tr), tr), vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), w = Math.min(pageW, 130), h = Math.round(w * vb[2] / vb[1] * 10) / 10;
      return { ok: true, svg: svg.replace('<svg viewBox', '<svg width="' + w + 'mm" height="' + h + 'mm" viewBox'), page: { w, h } };
    },
  };

  R.register({ id: 'interactions', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, listOnly: true, unitOfPlan: true, forestSvg, modelOf });
})(typeof window !== 'undefined' ? window : globalThis);
