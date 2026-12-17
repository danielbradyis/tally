// Sheet columns to the statistics engine, by test id. One thin layer: it turns a group column and a measure column
// (one row per unit, e.g. one worm) into the engine's groups input, calls the engine's front door (window.TallyEngine,
// packed by build.mjs from tally/engine/results/index.mjs) and hands back each result object unchanged with its test id.
// No statistics are computed here.
// The screens come in through run(A, built), where built is what TallyHandover.build gave (handover.js: the labelled
// columns plus the chosen test); it adds { unit, left, notes, warnings } to the result below. analyse (columns in) is kept
// for its callers and tests.
//   const A = await window.TallyEngine.ready;
//   const r = await TallyEngineAdapter.analyse(A, { groups: ['Leaf', ...], values: [12.1, ...], order: ['Leaf', 'Blend', 'Pellet'] });
// r = { ok: true, input: { groups: [{name, values}], missing: [{name, count}] },
//       primary: { test, result }, robustness: [{ test, result }], power: { test, result }, means: [{ name, test, result }] }
//   primary: 'welchanova' (Welch ANOVA, Holm on the pairwise Welch t) for 3 or more groups, 'welch' for 2; or the
//   planned test given as `test` ('welch', 'mannwhitney', 'welchanova', 'kruskal'), with `control` (a group's name);
//   robustness: 'kruskal' (or 'mannwhitney' for 2) and 'permutation', without the planned test itself; power: 'power';
//   means: 'onesample' against 0 per group, so result.effect.ci is that group's mean with its 95% t interval.
// An id the engine's front door does not have gives { test, result: null, reason: 'not_in_engine_front_door' }.
// Bad input gives { ok: false, reason, row } (row: 0-based row of the first bad cell). An empty measure cell is a
// missing value: left out and counted per group in input.missing. Labels and reasons are data: escape before showing.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const empty = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const num = v => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (typeof v !== 'string' || !/^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v)) return NaN;
    return Number(v);
  };
  const refuse = (reason, extra) => Object.assign({ ok: false, reason }, extra || {});

  // groups column + measure column -> { ok, groups: [{name, values}], missing: [{name, count}] } in `order` (or first appearance)
  function toGroups(groupCol, valueCol, order) {
    if (!Array.isArray(groupCol) || !Array.isArray(valueCol)) return refuse('columns_not_lists');
    if (groupCol.length !== valueCol.length) return refuse('columns_differ_in_length');
    const by = new Map();
    for (let i = 0; i < groupCol.length; i++) {
      const g = groupCol[i], v = valueCol[i];
      if (empty(g)) { if (empty(v)) continue; return refuse('missing_group', { row: i }); }
      const name = String(g).trim();
      if (!by.has(name)) by.set(name, { values: [], missing: 0 });
      if (empty(v)) { by.get(name).missing++; continue; }
      const x = num(v);
      if (Number.isNaN(x)) return refuse('values_not_numbers', { row: i });
      by.get(name).values.push(x);
    }
    let names = [...by.keys()];
    if (order !== undefined) {
      if (!Array.isArray(order) || order.length !== names.length || !names.every(n => order.includes(n))) return refuse('order_not_the_groups');
      names = order.slice();
    }
    return { ok: true, groups: names.map(name => ({ name, values: by.get(name).values })), missing: names.map(name => ({ name, count: by.get(name).missing })) };
  }

  async function call(A, test, input, options) {
    if (!A || typeof A[test] !== 'function') return { test, result: null, reason: 'not_in_engine_front_door' };
    return { test, result: await A[test](input, options) };
  }

  // A: the object window.TallyEngine.ready gives (in Node: await load() from engine/results/index.mjs)
  /* the tests, their fit to the groups and what is run with them come from the family files (families/registry.js;
     families/independent.js: welch, mannwhitney, welchanova, kruskal, the extra checks, the power and the group means) */
  const families = () => root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./families/registry.js') : null);
  const family = id => { const R = families(); return R ? R.of(id) : null; };
  async function runs(A, id, input, options, unit, rows) { return family(id).runs(A, id, input, options, unit, call, rows); }
  /* whether the input fits the test is the family's (fewer_than_2_groups, test_does_not_fit_the_groups, ...) */
  const fits = (id, input) => {
    const F = family(id); if (!F) return refuse('test_not_in_adapter');
    const no = F.fits(id, input); return no ? refuse(no) : null;
  };
  /* The screens' way in: b is what TallyHandover.build gave (handover.js). A refusal is handed back as it is; a run is
     run exactly as built (id, input, options), with the extra checks, and keeps the hand-over's unit, left, notes and warnings. */
  async function run(A, b) {
    if (!b || b.ok !== true) return b && b.ok === false ? b : refuse('no_run');
    const no = fits(b.id, b.input); if (no) return no;
    const F = family(b.id), r = await runs(A, b.id, b.input, b.options && Object.keys(b.options).length ? b.options : undefined, b.unit, Array.isArray(b.rows) ? b.rows : undefined);
    return Object.assign({ ok: true, input: F.input ? F.input(b) : { groups: b.input, missing: b.missing || b.input.map(x => ({ name: x.name, count: 0 })) } }, r,
      { unit: b.unit, left: b.left || [], notes: b.notes || [], warnings: b.warnings || [] });
  }
  /* Columns in (kept for its callers and tests; the screens use run): a group column and a measure column, one row per unit.
     test: the planned test (one a family file registers); left out, the Welch family by the number of groups. A planned test is run as
     planned or refused, never replaced. control: the name of the group every other group is compared with (3 or more
     groups; left out, every pair). The extra checks never repeat the planned test. */
  async function analyse(A, { groups, values, order, test, control } = {}) {
    const g = toGroups(groups, values, order);
    if (!g.ok) return g;
    const k = g.groups.length, input = g.groups, R = families();
    /* left out: the test for a plan from before the question flow (the Welch family by the number of groups) */
    const id = test === undefined ? (R ? R.oldPlan(k) : null) : test;
    const no = fits(id, input); if (no) return no;
    let options;
    if (control !== undefined) {
      const at = input.findIndex(x => x.name === control);
      if (k < 3 || at < 0) return refuse('control_not_a_group');
      options = { control: at };
    }
    return Object.assign({ ok: true, input: { groups: input, missing: g.missing } }, await runs(A, id, input, options, null));
  }

  /* The plain line a page shows for each warning the hand-over gives of how the study was run (handover.js conduct:
     codes only, it words nothing), one per code, written as text by the Result page and the Report page.
     The words are listed for Daniel in docs/jobs/panel-reads-labels/WORDS-NOT-HIS.md. */
  const WARNING_WORDS = Object.freeze({
    rooms_confounded_with_groups: 'Each room held one treatment group only: a difference between the treatment groups may come from the rooms.',
    room_holds_one_group: 'Some rooms held one treatment group only: a difference between the treatment groups may come partly from the rooms.',
    /* reworded in job polish-1 (28 Nov 2026; docs/jobs/polish-1/WORDS-NOT-HIS.md): "They" had nothing before it */
    rooms_not_allowed_for: 'More than one room was used, and the result does not allow for the rooms.',
    /* says no consequence; new words wait for Daniel, since a page test holds these (docs/jobs/polish-1/REVIEW.md) */
    room_conditions_differed: 'The conditions in the rooms were not the same.',
    groups_kept_together_in_place: 'Each group was kept together in its own place: a difference between the groups may come from where they were kept.',
    start_days_not_allowed_for: 'The experiment started on more than one day, and the result does not allow for the start days.',
    start_day_confounded_with_comparison: 'Each column compared has its own start day: a difference may come from the day.',
    measurer_confounded_with_comparison: 'Each column compared was measured by a different person: a difference may come from who measured.',
    /* groups in rows (job panel-reads-labels-gaps; docs/jobs/panel-reads-labels-gaps/WORDS-NOT-HIS.md) */
    measurer_confounded_with_groups: 'Each person measured one group only: a difference between the groups may come from who measured.',
    measurer_holds_one_group: 'Some people measured one group only: a difference between the groups may come partly from who measured.',
    /* job dead-paths-3a (6 Dec 2026; two science checks): holder means and rates per unit, each counted the same */
    holder_readings_differ: 'Some containers gave more than twice as many readings as others; each container\'s mean counts the same.',
    stratum_few_events: 'Some strata had fewer than 5 events; the result rests mostly on the other strata.',
    unit_readings_differ: 'Some gave more than twice as many readings over time as others; each one\'s rate counts the same.',
    /* job stats-g13-s1 (handover.js g13Rate): the rows of one unit added up before the rate */
    rate_rows_added_within_units: 'Some {many} had more than one row; the counts and amounts of each {one} were added up first.',   /* {one} and {many}: the plan's noun, filled where it is said (result.js, report-page.js) */
  });
  /* The plain line for each of the hand-over's notes of how the study was run that belongs with the result (handover.js
     conduct), said after the warnings, as text, by the Result page and the Report page (job polish-1, 28 Nov 2026;
     the words are listed for Daniel in docs/jobs/polish-1/WORDS-NOT-HIS.md) */
  const NOTE_WORDS = Object.freeze({
    placing_not_known: 'It is not known whether the places on the shelf were chosen using a random design.',
    several_people_measured: 'More than one person took the measurements, and the result does not allow for who measured.',
    room_conditions_not_known: 'It is not known whether the conditions in the rooms were the same.',
    /* a share of yes per holder given to a test of numbers (job dead-paths-e2, two science checks, 6 Dec 2026) */
    /* the Report page only: the Result page says it in All the details (job share-figure-build, 6 Dec 2026), in % */
    values_are_holder_shares: 'Each container counts once, as the share with a yes in it (%). Each held at least 2, the largest no more than twice the smallest, and no share was 0% or 100%.',
  });
  /* why nothing was run when a group has fewer than 2 to count (the hand-over's refusal fewer_than_2_units_per_group): {g} the group, {n} how many it has */
  const TOO_FEW = 'No test was run: "{g}" has only {n} to count, and a comparison needs at least 2 in each group.';
  /* Why the hand-over's answer cannot be run, in words, for the Result page (result.js explain) and the Report page
     (report-page.js inputs) alike, so the two never say different things of one sheet (job walk-fix-b, 29 Nov 2026;
     moved here unchanged from result.js). tr: the page's own tr. Cell text and names are data: shown as text only. */
  const SHARED_NO_COLUMN = 'Your answers say that some shared a container, and the datasheet no longer says which. Open the datasheet: the question is asked again there. Nothing was run.';
  const SHARED_NOT_ASKED = 'The datasheet does not say yet whether any shared a container. Open the datasheet and answer the questions beside it. Nothing was run.';
  /* the sheet's own words for the code that names each row, from the name of its column (handover.js idName): "Plant" is a plant code,
     "Animal code" and "Participant ID" stay as they are; no column, a code */
  function idWords(n, tr) {
    const w = String(n || '').replace(/\s*\([^)]*\)\s*$/, '').trim().slice(0, 40); if (!w) return tr('code');
    const low = /^[A-Z][a-z]/.test(w) ? w[0].toLowerCase() + w.slice(1) : w;
    return /\b(code|ID|id|number|no\.?|tag|label|name)$/i.test(low) ? low : tr('{what} code', { what: low });
  }
  /* a value the hand-over left out because its row has no animal code, no group or no cage: which rows (counted from 1, as the datasheet shows them); null when none */
  function leftWords(b, tr) {
    const rowList = rs => { const a = rs.slice(0, 10).map(r => String(r + 1)).join(', '); return rs.length > 10 ? tr('{rows} and {n} more', { rows: a, n: rs.length - 10 }) : a; };
    const at = why => ((b && b.left) || []).filter(x => x.why === why).flatMap(x => x.rows), parts = [];
    if (at('no_id').length) parts.push(tr('Rows with a value but no {what}: {r}.', { what: idWords(b && b.idName, tr), r: rowList(at('no_id')) }));
    if (at('no_group').length) parts.push(tr('Rows with a value but no group: {r}.', { r: rowList(at('no_group')) }));
    if (at('no_holder').length) parts.push(tr('Rows with a value but no cage: {r}.', { r: rowList(at('no_holder')) }));
    return parts.length ? parts.concat(tr('Tally does not count these rows, so nothing was run. Fill them in, or mark them as left out.')).join(' ') : null;
  }
  /* A refusal or a failure code in plain words, for any screen that would otherwise show it (job result-words, 2 Dec 2026: a
     code with underscores never reaches a page; the words say what happened and what to do). Codes with no words of their own
     get the general sentence, never the code. */
  const REASON_WORDS = Object.freeze({
    /* job stats-g12-s1, 11 Dec 2026: the log-rank test for trend, the weighted log-rank test, the life table and the parametric survival model (families/survivaltests.js; handover.js g12Surv) */
    sv_groups_marked: 'No test was run: this test describes one sample, and the sheet has a group column. Remove the group mark, or compare the groups with the Kaplan-Meier test.',
    sv_rows_share_units: 'No test was run: some {many} have more than one row. Repeated events of one {one} are not independent, and Tally does not choose one of them for you; give each a single row, for example its first event, and run it again.',
    sv_no_rows: 'No test was run: no row has a time and an answer to whether the event happened.',
    sv_time_not_positive: 'No model was fitted: every time must be above zero, and a row has a zero or negative time. This model works on the log of the time. Correct it, or mark the row as left out.',
    sv_time_negative: 'No test was run: every time must be zero or above, and a row has a negative time. Correct it, or mark the row as left out.',
    sv_no_events: 'No test was run: no {one} had the event, so there is nothing to estimate.',
    sv_one_group: 'No test was run: the sheet has only one group, and this test compares groups.',
    sv_too_many_groups: 'No test was run: there are more than 30 groups, beyond the range this test is checked for.',
    sv_order_missing: 'No test was run: choose the order of the groups, from lowest to highest.',
    sv_order_not_the_groups: 'No test was run: the order must list every group once, and it does not match the groups in the datasheet.',
    sv_weight_missing: 'No test was run: choose the weighting. Each puts the weight on different times, so Tally does not choose it for you.',
    sv_width_missing: 'No test was run: choose the width of each interval.',
    sv_width_too_wide: 'No test was run: the interval is wider than the longest time, so there would be only one interval. Choose a narrower width.',
    sv_too_many_intervals: 'No test was run: that width gives more than 100 intervals. Choose a wider one.',
    sv_family_missing: 'No test was run: choose the distribution to fit.',
    sv_share_missing: 'No test was run: choose the share whose time you want.',
    sv_group_never_at_risk: 'No test was run: a group was never at risk when an event happened, so it cannot be compared.',
    sv_not_computable: 'No test was run: the groups give no variation to test, for example because the events and the times leave nothing to compare.',
    sv_too_few_rows: 'No test was run: there are too few rows.',
    sv_too_few_events: 'No model was fitted: at least 2 {many} must have had the event.',
    sv_times_all_equal: 'No model was fitted: every time is the same, so no distribution can be fitted.',
    sv_not_converged: 'No model was fitted: the fit did not settle on an answer, which can happen when there are very few events or the times follow no pattern this distribution can describe. Try another distribution.',
    /* job stats-g12-s2, 11 Dec 2026: competing risks and interval-censored checks (families/survivalrisks.js; handover.js g12Risk) */
    cr_cause_missing: 'No test was run: choose the event of interest. Each status value is a different event, so Tally does not guess which one you are asking about.',
    cr_censored_missing: 'No test was run: choose which status means censored, still without any event when last seen. Tally does not assume it is 0.',
    cr_cause_not_present: 'No test was run: the event of interest you chose does not appear in the status column.',
    cr_censored_not_present: 'No test was run: the censored status you chose does not appear in the status column.',
    cr_cause_is_censoring: 'No test was run: the event of interest and the censored status are the same value. Choose two different ones.',
    cr_status_look_alike: 'No test was run: two status values look like the same status written two ways. Make them one before running.',
    cr_too_many_statuses: 'No test was run: the status column has more than 20 different values, so it may not be a status column.',
    cr_no_events_of_cause: 'No test was run: no {one} had the event of interest, so there is nothing to estimate.',
    cr_horizon_not_positive: 'No test was run: the time to read the incidence at must be above zero. Choose a later time or leave it blank.',
    cr_status_is_sentinel: 'No test was run: a status in the sheet is the text "~no-censoring", which Tally keeps to mean that no row is censored, so it cannot be used as a status. Rename it.',
    cr_horizon_beyond: 'No test was run: the time you chose is later than the end of the shortest follow-up of a group, where its incidence is no longer observed. Choose an earlier time or leave it blank.',
    cr_clusters: 'No test was run: some {many} share a holder, or sit in a larger unit, and this test treats every row as independent. Tally cannot allow for that here; give each holder one row if you can.',
    cr_stratum_few: 'No test was run: a stratum has too few {many} to be compared. Use fewer strata, or none.',
    iv_layout_missing: 'No test was run: choose how the sheet gives the times: the day last seen alive and the day found dead, or the left and right ends of each interval.',
    iv_left_blank: 'No test was run: a row has no earlier time (the time last seen alive, or the left end). One already dead at the first check is entered as 0.',
    iv_right_blank: 'No test was run: a row has no later time (the time found dead, or the right end) and no reason. Give the time, or the reason "Still alive at the end" or "Lost".',
    iv_not_after: 'No test was run: a time found dead is not later than the time last seen alive on the same row.',
    iv_right_before_left: 'No test was run: a row has a right end before its left end. An interval cannot end before it starts.',
    iv_units_differ: 'No test was run: the two time columns are headed with different units. Give both the same unit.',
    iv_no_events: 'No test was run: no {one} was found dead, so there is nothing to estimate.',
    iv_too_few_rows: 'No test was run: there are too few rows.',
    /* job stats-g9-s1, 11 Dec 2026: random against fixed effects, instrumental variables, propensity scores and the E-value (families/causalmodels.js; handover.js g9Panel, g9Iv, g9Propensity, g9Evalue) */
    g9_column_gone: 'No test was run: a column you chose is no longer in the datasheet. Choose the columns again.',
    g9_roles_repeat: 'No test was run: a column is chosen for two jobs, or is the id or holder column. Each job needs a column of its own.',
    g9_too_many: 'No test was run: more than 20 columns are chosen, beyond what this test is checked for.',
    g9_no_rows: 'No test was run: no row has a value in every column chosen.',
    g9_rows_share_unit: 'No test was run: some {many} have more than one row. The rows of one {one} are not independent, so give each a single row and run it again.',
    pan_outcome_missing: 'No test was run: choose the outcome.',
    pan_unit_missing: 'No test was run: choose the column that names the unit followed over time, such as a firm, a patient or a region.',
    pan_regressors_missing: 'No test was run: choose at least one regressor.',
    pan_duplicate_unit_time: 'No test was run: one unit has two rows at the same time. Each unit needs one row for each time.',
    pan_units_do_not_repeat: 'No test was run: no unit has more than one row. This test follows each unit over time, so each needs rows from several times.',
    pan_one_unit: 'No test was run: there is only one unit, and this test compares units.',
    pan_regressor_constant: 'No test was run: a regressor has the same value in every row.',
    pan_response_constant: 'No test was run: the outcome has the same value in every row.',
    pan_none_varies: 'No test was run: no regressor changes within a unit over time, so fixed effects cannot be estimated and there is nothing to compare.',
    pan_too_few_rows: 'No test was run: there are too few rows for the number of units and regressors.',
    pan_too_few_units: 'No test was run: there are too few units for the number of regressors.',
    pan_collinear: 'No test was run: one regressor follows exactly from the others, or from the unit.',
    pan_no_residual: 'No test was run: the model fits every row exactly, so there is no spread left to compare estimates with.',
    pan_layout: 'No test was run: the columns do not have the layout this test needs.',
    tsls_outcome_missing: 'No test was run: choose the outcome.',
    tsls_endogenous_missing: 'No test was run: choose the variable the instrument stands in for.',
    tsls_instruments_missing: 'No test was run: choose at least one instrument.',
    tsls_under_identified: 'No test was run: there are fewer instruments than variables to instrument. Each such variable needs an instrument of its own.',
    tsls_collinear: 'No test was run: a column follows exactly from the others, or two columns repeat each other.',
    tsls_not_identified: 'No test was run: the instruments do not move the variable at all, so nothing can be estimated.',
    tsls_too_few_rows: 'No test was run: there are too few rows for the number of columns.',
    tsls_too_large: 'No test was run: the data are too large for this test here.',
    tsls_layout: 'No test was run: the columns do not have the layout this test needs.',
    ps_treatment_missing: 'No test was run: choose the treatment column.',
    ps_treated_missing: 'No test was run: choose which value of the treatment column is the treated group.',
    ps_covariates_missing: 'No test was run: choose at least one covariate.',
    ps_estimand_missing: 'No test was run: choose who the weights are for, everyone or the treated.',
    ps_treatment_levels: 'No test was run: the treatment column must have exactly 2 different values.',
    ps_treated_not_present: 'No test was run: the value you chose as treated does not appear in the treatment column.',
    ps_too_few_units: 'No test was run: each group needs at least 2 units.',
    ps_separation: 'No test was run: the covariates separate the treated from the comparison rows, perfectly or for part of the data. Some rows could only ever be in one group, so they have no weight; the groups do not overlap there.',
    ps_constant_covariate: 'No test was run: a covariate has the same value in every row, so it cannot make the groups alike.',
    ps_collinear: 'No test was run: the covariates repeat each other, so one follows exactly from the others.',
    ps_failed: 'No test was run: the propensity score could not be worked out from these columns.',
    ev_measure_missing: 'No test was run: choose what the number you have is: a risk ratio, an odds ratio, a hazard ratio or a standardised mean difference.',
    ev_estimate_missing: 'No test was run: type the estimate.',
    ev_se_missing: 'No test was run: type the standard error of the standardised mean difference, a number above zero.',
    ev_one_limit: 'No test was run: type both limits of the confidence interval, or neither.',
    ev_ratio_not_positive: 'No test was run: a ratio and its limits must be above zero.',
    ev_interval_not_around: 'No test was run: the estimate must lie between the two limits, with the lower limit first.',
    ev_rare_missing: 'No test was run: say whether the outcome is rare, under 15% of the units. An odds ratio or a hazard ratio is read differently when it is not.',
    ev_out_of_range: 'No test was run: these numbers give a risk ratio too large or too small to work with. Check what you typed.',
    /* job stats-g11-s1, 11 Dec 2026: colony counts, most probable number, cell counts and the calibration line (families/labcounts.js; handover.js g11Cfu, g11Mpn, g11Cell, g11Od) */
    g11_both: 'No test was run: columns are chosen and rows are typed. Use one or the other.',
    g11_no_rows: 'No test was run: no row has a value in every column chosen.',
    g11_too_many_rows: 'No test was run: there are more rows than this test is checked for.',
    g11_typed_row: 'No test was run: a typed line does not have the items it needs, or an item is not a number.',
    g11_too_large: 'No test was run: there are more rows than this test is checked for.',
    g11_out_of_range: 'No test was run: a whole number is outside the size this test allows (tubes from 1, counts up to the limit of the test).',
    g11_typed_too_long: 'No test was run: the typed text is too long. Keep it to 5000 characters.',
    cc_decimal_comma: 'No test was run: a comma between digits in the typed counts looks like a decimal comma. Counts are whole numbers: write a space after each comma, or use a point for decimals.',
    od_decimal_comma: 'No test was run: a typed line looks like a number with a decimal comma. Use a point for decimals; to name a sample with a number, separate the name and the reading with a semicolon or a tab.',
    g11_not_whole: 'No test was run: a value that must be a whole number is not one, or is outside the size allowed.',
    cf_range_missing: 'No test was run: choose the countable range of colonies on a plate.',
    cf_unit_missing: 'No test was run: choose whether the result is per mL or per g of the sample.',
    cf_rows_missing: 'No test was run: choose the columns of the plates, or type one line for each plate.',
    cf_dilution_column_missing: 'No test was run: choose the column of the dilutions.',
    cf_counts_column_missing: 'No test was run: choose the column of the colony counts.',
    cf_volume_missing: 'No test was run: give the amount plated on each plate, as a column or as one number.',
    cf_volume_twice: 'No test was run: the amount plated is given as a column and as a number. Use one of them.',
    cf_plated_bad: 'No test was run: the amount plated must be above zero.',
    cf_dilution_above_one: 'No test was run: a dilution is the fraction of the sample in the liquid plated, so it cannot be above 1. Write 1 in 1000 as 0.001 or 1/1000.',
    cf_dilution_form: 'No test was run: a dilution written with a colon can mean two things. Write 1 in 1000 as 0.001 or 1/1000.',
    cf_count_form: 'No test was run: a colony count is a whole number, or TNTC for too many to count.',
    cf_all_tntc: 'No test was run: every plate was too many to count, so there is no count to work from. Use plates of a higher dilution.',
    cf_layout: 'No test was run: the plates do not have the layout this test needs.',
    mp_unit_missing: 'No test was run: choose whether the result is per mL or per g of the sample.',
    mp_rows_missing: 'No test was run: choose the columns of the tubes, or type one line for each dilution.',
    mp_column_missing: 'No test was run: choose all three columns: tubes, positive tubes and the sample in each tube.',
    mp_positive_above_tubes: 'No test was run: a dilution has more positive tubes than tubes.',
    mp_too_many_tubes: 'No test was run: there are more tubes in all than this test is checked for.',
    mp_all_positive: 'No test was run: every tube was positive, so the most probable number has no upper end. Use tubes of a higher dilution, where some are negative.',
    mp_layout: 'No test was run: the tubes do not have the layout this test needs.',
    cc_nothing: 'No test was run: give the counts of the squares and a dilution factor, the live and dead cells, or two counts at two times.',
    cc_squares_missing: 'No test was run: a dilution factor is given with no counts of squares. Choose the column or type the counts.',
    cc_dilution_missing: 'No test was run: type the dilution factor (1 if the cells were not diluted).',
    cc_dilution_bad: 'No test was run: the dilution factor must be above zero.',
    cc_live_dead_bad: 'No test was run: give both the live and the dead cells counted, as whole numbers, with at least one cell in all.',
    cc_counts_incomplete: 'No test was run: the doubling time needs both counts and both times.',
    cc_time_unit_missing: 'No test was run: choose the unit of the times: minutes, hours or days.',
    cc_times_order: 'No test was run: the second time must be later than the first.',
    cc_counts_bad: 'No test was run: both counts must be above zero.',
    cc_counts_equal: 'No test was run: the two counts are equal, so the count did not rise and there is no doubling time.',
    cc_layout: 'No test was run: the numbers do not have the layout this test needs.',
    od_scale_missing: 'No test was run: choose whether the line is against the concentration or against its log.',
    od_x_missing: 'No test was run: choose the column of the concentrations of the standards.',
    od_y_missing: 'No test was run: choose the column of the readings.',
    od_too_few: 'No test was run: a line needs at least 3 standards.',
    od_no_spread: 'No test was run: the standards all have the same concentration, so no line can be drawn.',
    od_log_not_positive: 'No test was run: a line against the log of the concentration needs every concentration above zero. Leave a blank out, or use the straight line.',
    od_slope_zero: 'No test was run: the readings do not change with the concentration, so nothing can be read back.',
    od_layout: 'No test was run: the standards do not have the layout this test needs.',
    /* job stats-g10-s1, 14 Dec 2026: binding and receptor curves (families/receptor.js; handover.js g10bFamily) */
    rc_x_missing: 'No test was run: choose the column of concentrations, times or doses.',
    rc_y_missing: 'No test was run: choose the column of responses.',
    rc_curve_missing: 'No test was run: choose the column that says which curve each row belongs to.',
    rc_model_missing: 'No test was run: say whether to fit specific binding alone or with a non-specific part.',
    rc_xkind_missing: 'No test was run: say whether the column holds the concentration or its log10.',
    rc_antagonist_missing: 'No test was run: choose the column of antagonist concentrations.',
    rc_sc_from_missing: 'No test was run: say whether you have the dose ratios or the EC50 of each concentration.',
    rc_sc_value_missing: 'No test was run: choose the column of dose ratios or EC50 values.',
    rc_unit_missing: 'No test was run: say which unit the antagonist concentration is in, so that pA2 and pKB are of mol/L.',
    rc_control_missing: 'No test was run: type the EC50 of the agonist without antagonist.',
    rc_typed_number: 'No test was run: a number you typed is missing or not a positive number.',
    rc_pair_needed: 'No test was run: type both numbers or neither.',
    rc_not_positive: 'No test was run: every concentration, dose ratio or EC50 here must be above zero.',
    rc_few_values: 'No test was run: there are too few values for the curve to be fitted.',
    rc_x_negative: 'No test was run: a time or concentration is below zero.',
    rc_fit_failed: 'No curve could be fitted to these data. Check that the responses rise or fall with the concentration or time as the curve expects.',
    rc_not_decaying: 'No test was run: the binding does not fall over time, so there is no dissociation rate to find.',
    rc_ratio_not_above_1: 'No test was run: a dose ratio is not above 1, so the antagonist shifted nothing there. Leave that row out.',
    rc_ratio_too_close: 'No test was run: a dose ratio is too close to 1 for the Schild plot.',
    rc_antagonist_constant: 'No test was run: the antagonist concentration is the same in every row.',
    rc_few_doses: 'No test was run: there are too few different doses for this curve (at least 6 for one curve with two parts, 3 for each curve of the operational model).',
    rc_y_constant: 'No test was run: the responses are the same in every row.',
    rc_exact_fit: 'No test was run: the curve passes through every point exactly, so no standard errors can be worked out.',
    rc_not_identifiable: 'No curve was reported: these data do not show two parts. One simple curve describes them about as well, so the two-part curve cannot be told apart from it.',
    rc_budget: 'No curve was reported: the search for the best two-part curve did not finish. Add doses or replicates, or use a simpler curve.',
    rc_not_converged: 'No curve was reported: the fit did not settle on one answer.',
    rc_em_needed: 'No test was run: one curve cannot give both the system maximum and the affinity. Type the maximum of the system, or give several curves.',
    rc_curve_name: 'No test was run: a curve name is not allowed or is repeated.',
    rc_too_many_curves: 'No test was run: there are more curves than this test is checked for (10).',
    rc_bad_dose: 'No test was run: a dose is below zero.',
    rc_doses_rounding: 'No test was run: some doses differ only by rounding. Write the same dose the same way.',
    rc_too_large: 'No test was run: the data are larger than this test is checked for.',
    rc_layout: 'No test was run: a column chosen holds values that are not numbers, or the columns differ in length.',
    /* job stats-g10-s2, 14 Dec 2026: curves of one response against one number (families/curveforms.js; handover.js g10cFamily) */
    cf_x_missing: 'No test was run: choose the column of times, ages, amounts or doses.',
    cf_z_missing: 'No test was run: choose the column of inhibitor concentrations.',
    cf_y_missing: 'No test was run: choose the column of responses.',
    cf_form_missing: 'No test was run: choose the curve to fit.',
    cf_equation_missing: 'No test was run: type the equation to fit.',
    cf_equation_long: 'No test was run: the equation is longer than 1,000 characters.',
    cf_starts_missing: 'No test was run: type a starting value for every parameter of the equation, such as a = 8, k = 0.2.',
    cf_start_form: 'No test was run: write each starting value as a name, an equals sign and a number, separated by commas, such as a = 8, k = 0.2.',
    cf_curve_layout: 'No test was run: a column chosen holds values that are not numbers, or the columns differ in length.',
    cf_few_values: 'No test was run: there are too few readings to fit this curve; it needs more readings than it has parameters, and enough different values in the first column.',
    cf_few_doses: 'No test was run: there are too few different doses; at least 5 are needed.',
    cf_no_spread: 'No test was run: the readings are the same in every row, or the first column holds one value only, so no curve can be fitted.',
    cf_x_domain: 'No test was run: a number in the first column is outside what this curve allows, such as zero or a negative number where a logarithm or a ratio is taken.',
    cf_inhibition_data: 'No test was run: every substrate concentration must be above zero, no inhibitor concentration may be below zero, and there must be at least 3 different inhibitor concentrations and 3 different substrate concentrations.',
    cf_fit_failed: 'No curve could be fitted to these data. Check that the readings follow the shape of the curve chosen, or try another curve or other starting values.',
    cf_not_converged: 'No curve was reported: the fit did not settle on one answer. Try other starting values or a simpler curve.',
    cf_not_identifiable: 'No curve was reported: these data cannot tell the parameters of this curve apart. Fewer parameters, or readings that cover the whole curve, are needed.',
    cf_exact_fit: 'No test was run: the curve passes through every point exactly, so no standard errors can be worked out.',
    cf_no_plateau: 'No curve was reported: the best curve does not level off within the readings, so there is no plateau to find.',
    cf_equation_bad: 'No test was run: the equation could not be read. Write it with x, parameter names of your own, numbers, the signs + - * / ^, brackets and the functions exp, ln, log, log10, sqrt, abs, sin, cos, tan, pow, min and max.',
    cf_equation_start: 'No test was run: the starting values do not match the equation. Give a number for every parameter in the equation and for no other name, and check that the equation gives a number at the starting values.',
    cf_too_large: 'No test was run: the data are larger than this test is checked for.',
    /* job stats-g10-s3, 14 Dec 2026: IC50 rules, residual tests, robust and Poisson curves, a parameter against a stated value (families/curvetests.js; handover.js g10dFamily) */
    ct_x_missing: 'No test was run: choose the column of concentrations, times, amounts or IC50 values.',
    ct_y_missing: 'No test was run: choose the column of responses or counts.',
    ct_form_missing: 'No test was run: choose the curve to fit.',
    ct_unit_missing: 'No test was run: choose the unit of the IC50 values.',
    ct_resp_missing: 'No test was run: type the response at which the absolute IC50 is read, on the scale of the response column.',
    ct_typed_number: 'No test was run: the response level or the stated value you typed is missing or not a number.',
    ct_param_missing: 'No test was run: choose the parameter of the curve to test.',
    ct_value_missing: 'No test was run: type the stated value to test the parameter against.',
    ct_q_missing: 'No test was run: choose how strict the outlier threshold is (Q of 1% or 5%).',
    ct_no_bend: 'No relative IC50 is reported: fewer than 2 concentrations lie beyond each bend point of the curve, so the data do not define both plateaus. The absolute IC50 may still be reported.',
    ct_no_sides: 'No absolute IC50 is reported: fewer than 2 concentrations have a predicted response on each side of the response asked for.',
    ct_not_reached: 'No absolute IC50 is reported: the fitted curve does not reach the response asked for.',
    ct_outside: 'No IC50 is reported: it would lie outside the concentrations tested, and an IC50 is never read beyond them.',
    ct_fixed_plateaus: 'No relative IC50 is reported: a plateau of the curve was held fixed, so the rule on the plateaus cannot be applied.',
    ct_unit_not_molar: 'No result: the unit of an IC50 must be molar (M, mM, uM, nM, pM or fM) for pIC50 to be worked out.',
    ct_value_not_positive: 'No result: every IC50 must be above zero.',
    ct_several_runs: 'No result: several values were given for one run. Give one IC50 for each run, averaging replicates of a run first.',
    ct_param_unknown: 'No test was run: that parameter is not part of the curve chosen.',
    ct_mean_not_positive: 'No test was run: the curve gives a mean of zero or less at the starting values, which a Poisson count cannot have. Try another curve.',
    ct_counts_whole: 'No test was run: every count must be a whole number of 0 or more.',
    ct_all_zero: 'No test was run: every count is zero, so there is nothing to fit.',
    ct_bad_exposure: 'No test was run: every exposure must be a number above zero.',
    ct_robust_spread: 'No test was run: the readings follow the curve so closely that the robust spread is zero, so nothing can be flagged.',
    ct_form_not_offered: 'No test was run: this curve cannot be fitted by this test. Choose another curve.',
    /* job stats-g9-s2, 14 Dec 2026: the interaction with its interval, conjoint AMCE and mediation (families/interactions.js; handover.js g9bInteraction, g9bAmce, g9bMediation) */
    ix_outcome_missing: 'No test was run: choose the outcome column.',
    ix_outcome_kind_missing: 'No test was run: say whether the outcome is a measurement or has two outcomes.',
    ix_x_missing: 'No test was run: choose the variable whose effect is studied.',
    ix_x_kind_missing: 'No test was run: say whether that variable is a number or two groups.',
    ix_mod_missing: 'No test was run: choose the column the effect may depend on.',
    ix_mod_kind_missing: 'No test was run: say whether the effect may depend on groups or on a number.',
    ix_event_missing: 'No test was run: choose the value of the outcome that counts as the event.',
    ix_xref_missing: 'No test was run: choose the reference group of the variable whose effect is studied.',
    ix_outcome_levels: 'No test was run: an outcome with two outcomes must have exactly 2 different values.',
    ix_x_levels: 'No test was run: a variable given as two groups must have exactly 2 different values.',
    ix_group_levels: 'No test was run: the column the effect may depend on has fewer than 2 different values.',
    ix_x_constant_in_group: 'No test was run: the variable whose effect is studied does not vary within one of the groups, so its effect there cannot be worked out.',
    ix_aliased: 'No test was run: two of the columns chosen carry the same information, so the effects cannot be told apart. Leave one out.',
    ix_separation: 'No test was run: the two outcomes are predicted perfectly by the columns chosen, so the effects cannot be estimated. Leave a column out or use more units.',
    ix_not_converged: 'No test was run: the fit of the two outcomes did not settle. Use more units or fewer columns.',
    ix_layout: 'No test was run: the columns chosen do not have the layout this test needs.',
    g9b_at_form: 'No test was run: the values to work the effect out at must be numbers, separated by commas or spaces, at most 20.',
    g9b_too_few_rows: 'No test was run: there are too few rows for the number of columns chosen.',
    g9b_too_large: 'No test was run: the data are larger than this test is checked for.',
    g9b_no_spread: 'No test was run: one of the columns chosen has the same value in every row.',
    g9b_perfect_fit: 'No test was run: the outcome is fitted without any error, so no standard errors can be worked out.',
    g9b_layout: 'No test was run: a column chosen holds values that are not numbers, or the columns differ in length.',
    cj_outcome_missing: 'No test was run: choose the outcome column (1 or 0 for chosen, or a rating).',
    cj_respondent_missing: 'No test was run: choose the column that says which respondent gave each answer.',
    amce_attributes_missing: 'No test was run: choose at least one attribute column.',
    cj_baseline_column: 'No test was run: a baseline is chosen for a column that is not one of the attributes.',
    cj_baseline_level: 'No test was run: a baseline level chosen does not appear in its column.',
    cj_restricted_pair: 'No test was run: the restricted pair must be two different attribute columns.',
    cj_few_respondents: 'No test was run: there are fewer than 2 respondents, so answers cannot be clustered by respondent.',
    amce_confounded: 'No test was run: two attributes carry the same information in these profiles, so their effects cannot be told apart.',
    amce_one_level: 'No test was run: an attribute has only one level.',
    amce_too_many_levels: 'No test was run: an attribute has more than 30 levels.',
    cj_levels_rounding: 'No test was run: two levels of a numeric attribute differ only by rounding.',
    amce_layout: 'No test was run: the columns chosen do not have the layout this test needs.',
    md_x_missing: 'No test was run: choose the cause column.',
    md_outcome_missing: 'No test was run: choose the outcome column.',
    md_mediators_count: 'No test was run: the number of mediators chosen does not fit this test.',
    md_moderator_missing: 'No test was run: choose the moderator column.',
    md_collinear: 'No test was run: the mediators carry the same information (one is a copy or a rescaling of another, or of the cause), so their effects cannot be told apart. Leave one out.',
    md_bootstrap_failed: 'No test was run: too many bootstrap resamples could not be fitted. Use more rows or fewer columns.',
    md_layout: 'No test was run: the columns chosen do not have the layout this test needs.',
    /* job stats-g11-s2, 11 Dec 2026: plate quality, B-score, qPCR efficiency and qPCR normalisation (families/assays.js; handover.js g11bPlate, g11bEff, g11bNorm) */
    g11b_decimal_comma: 'No test was run: a typed line has a comma between two digits, which may be a decimal comma. Use a point for decimals, and put a space after each comma that separates items, or use tabs or semicolons.',
    pl_grid_empty: 'No test was run: the plate typed here has no lines.',
    pl_grid_big: 'No test was run: the plate typed here is larger than 32 lines of 48 items.',
    pl_grid_shape: 'No test was run: the lines of the plate typed here have different numbers of items.',
    pl_grid_item: 'No test was run: an item of the plate typed here is not a number. Write NA, or leave the item empty between tabs, for an empty well.',
    pl_rows_missing: 'No test was run: choose the columns of the plate, or type the plate as a grid.',
    pl_well_column_missing: 'No test was run: choose the column of the well names, such as A1 or H12.',
    pl_value_column_missing: 'No test was run: choose the column of the values.',
    pl_one_plate: 'No test was run: this test reads one plate at a time. Leave the rows of the other plates out and run it again for each.',
    pl_role_column_missing: 'No test was run: choose the column that says which wells are positive controls, negative controls and samples.',
    pl_size_missing: 'No test was run: choose the size of the plate, so that its outer wells are known.',
    pl_role_label_twice: 'No test was run: one word of the role column is given two meanings.',
    pl_control_labels_missing: 'No test was run: choose the word of the role column that means a positive control and the word that means a negative control.',
    pl_sample_label_missing: 'No test was run: choose the word of the role column that means a sample.',
    pl_well_form: 'No test was run: a well name is a letter and a number, such as A1 or H12.',
    pl_role_unknown: 'No test was run: a word of the role column has no meaning chosen. Say what it is, or mark its rows as left out.',
    pl_well_outside: 'No test was run: a well is outside the plate size chosen.',
    pl_well_repeated: 'No test was run: a well of a plate is given twice.',
    pl_range_form: 'No test was run: wells are typed as cells or blocks, such as A1 or A1:H1.',
    pl_range_outside: 'No test was run: a block of wells typed here lies outside the plate typed.',
    pl_role_twice: 'No test was run: a well is given two roles.',
    pl_rest_missing: 'No test was run: say what the wells not listed are: samples, or not used.',
    pl_controls_few: 'No test was run: Z′ needs at least 3 positive and 3 negative control wells with a value.',
    pl_controls_same: 'No test was run: the positive and negative controls have the same mean, so no signal can be told from the background.',
    bs_scale_missing: 'No test was run: choose the scale of the B-score: the median absolute deviation as it is, or multiplied by 1.4826.',
    bs_controls_missing: 'No test was run: say which wells are controls or blanks, so that they are left out of the median polish, or say that the plates have none.',
    bs_plate_small: 'No test was run: a plate needs scored wells in at least 3 rows and 3 columns for the row and column effects to be worked out.',
    bs_too_empty: 'No test was run: too many wells of a plate have no value (more than 1 in 5), so its row and column effects could not be told from the gaps.',
    bs_no_spread: 'No test was run: after the row and column effects are removed, every well of a plate has the same value, so a B-score cannot be worked out.',
    qe_scale_missing: 'No test was run: say whether the first column is the amount of template or its log10.',
    qe_qty_column_missing: 'No test was run: choose the column of the amounts.',
    qe_cq_column_missing: 'No test was run: choose the column of the Cq values.',
    qe_rows_missing: 'No test was run: choose the columns, or type one line for each well: amount, Cq.',
    qe_amount_not_positive: 'No test was run: an amount of template must be above zero. If the column holds logs, choose that.',
    qe_cq_range: 'No test was run: a Cq is a number above 0 and at most 100. Write Undetermined for a well with no Cq; it is left out, never counted as 0.',
    qe_dilutions_few: 'No test was run: a line needs a Cq at 3 different amounts at least.',
    qe_slope_not_negative: 'No test was run: the Cq does not fall as the amount rises, so no efficiency can be worked out. If the column holds dilution factors (10, 100, 1000), give the amount instead (1, 0.1, 0.01).',
    qe_quantity_constant: 'No test was run: every well has the same amount, so no line can be drawn.',
    qe_layout: 'No test was run: the wells do not have the layout this test needs.',
    qn_target_missing: 'No test was run: choose the gene to be compared.',
    qn_refs_missing: 'No test was run: choose at least one reference gene.',
    qn_control_missing: 'No test was run: choose the group the others are compared with (the calibrator).',
    qn_eff_missing: 'No test was run: say whether the efficiencies are taken as 100% or typed here.',
    qn_reference_twice: 'No test was run: a reference gene is chosen twice.',
    qn_target_is_reference: 'No test was run: the gene to be compared is also a reference gene.',
    qn_columns_missing: 'No test was run: choose the columns of the sample, the group, the gene and the Cq.',
    qn_rows_missing: 'No test was run: choose the columns, or type one line for each well: sample, group, gene, Cq.',
    qn_eff_rows_missing: 'No test was run: type one line for each gene: its name and its efficiency in per cent.',
    qn_eff_range: 'No test was run: an efficiency is typed in per cent, between 50 and 200 (98 for 98%).',
    qn_eff_twice: 'No test was run: an efficiency is typed twice for one gene.',
    qn_eff_missing_gene: 'No test was run: an efficiency is needed for each gene used.',
    qn_gene_not_present: 'No test was run: a gene chosen does not appear in the gene column.',
    qn_control_not_present: 'No test was run: the group chosen as the calibrator does not appear in the group column.',
    qn_too_many_groups: 'No test was run: there are more groups than this test is checked for (12).',
    qn_sample_two_groups: 'No test was run: a sample is in two groups. Each sample belongs to one group here.',
    qn_sample_gene_missing: 'No test was run: a sample has no Cq for a gene that is needed, so its quantity cannot be worked out. A gene that was not detected is not set to a late cycle.',
    qn_layout: 'No test was run: the wells do not have the layout this test needs.',
    pl_layout: 'No test was run: the wells do not have the layout this test needs.',
    /* job stats-g11-s3, 13 Dec 2026: plate normalisation, a standard curve, and the area, smoothing and slope of one curve (families/platecurve.js; handover.js g11c*) */
    pn_summary_missing: 'No test was run: say whether the 100% and 0% signals of each plate are the mean or the median of its control and blank wells.',
    pn_value_column_missing: 'No test was run: choose the column of the readings.',
    pn_role_column_missing: 'No test was run: choose the column that says which wells are controls, blanks and samples.',
    pn_control_label_missing: 'No test was run: choose the word of the role column that means a control well (the 100% signal).',
    pn_sample_label_missing: 'No test was run: choose the word of the role column that means a sample.',
    pn_blank_missing: 'No test was run: choose the word of the role column that means a blank well (the 0% signal), or say that the plates have none and 0 is the 0% signal.',
    pn_role_label_twice: 'No test was run: one word of the role column is given two meanings.',
    pn_role_unknown: 'No test was run: a word of the role column has no meaning chosen.',
    pn_rows_missing: 'No test was run: choose the columns, or type one line for each well: plate, role (control, blank or sample), reading.',
    pn_control_missing: 'No test was run: a plate has no control wells, so its 100% signal is not known.',
    pn_too_many_groups: 'No test was run: there are more well groups than this test draws (12).',
    pn_controls_same: 'No test was run: the control and blank wells of a plate have the same value, so its readings cannot be set between 0% and 100%.',
    pn_layout: 'No test was run: the wells do not have the layout this test needs.',
    sc_model_missing: 'No test was run: choose the curve: four parameters (LL4) or five (LL5).',
    sc_lloq_bad: 'No test was run: the lower limit of quantification must be a number above 0.',
    sc_uloq_bad: 'No test was run: the upper limit of quantification must be a number above 0.',
    sc_x_missing: 'No test was run: choose the column of the standards\' concentrations.',
    sc_y_missing: 'No test was run: choose the column of the readings.',
    sc_x_negative: 'No test was run: a concentration cannot be below 0.',
    sc_rows_missing: 'No test was run: choose the columns, or type one line for each standard: concentration, reading.',
    sc_unknowns_missing: 'No test was run: there are no unknowns. Give a reading with no concentration (named in the name column if you choose one), or type the unknowns.',
    sc_standards_few: 'No test was run: the curve needs at least 5 different concentrations (6 for the five-parameter curve), with one above 0.',
    sc_limits_bad: 'No test was run: the lower limit must be below the upper limit.',
    sc_not_identifiable: 'No test was run: the standards do not show both ends of a curve, so the fit is not identified. Add standards at the low and high ends, or use fewer parameters.',
    sc_fit_failed: 'No test was run: the curve could not be fitted to the standards.',
    sc_layout: 'No test was run: the standards and unknowns do not have the layout this test needs.',
    ca_baseline_missing: 'No test was run: type the baseline the area is measured from (0 for the area under the curve itself).',
    ca_baseline_bad: 'No test was run: the baseline must be a number.',
    ca_minheight_bad: 'No test was run: the smallest peak height must be a number, 0 or more.',
    cs_neighbours_missing: 'No test was run: type how many neighbouring points on each side are averaged.',
    cs_neighbours_bad: 'No test was run: the number of neighbours is a whole number from 1 up to 10000.',
    cd_order_missing: 'No test was run: choose the first or the second slope.',
    cv_x_missing: 'No test was run: choose the column of the x values.',
    cv_y_missing: 'No test was run: choose the column of the y values.',
    cv_rows_missing: 'No test was run: choose the columns, or type one line for each point: x, y.',
    cv_x_repeated: 'No test was run: an x value is given twice. Smoothing and slopes need one point at each x.',
    cv_sem_with_replicates: 'No test was run: repeated x values are replicates, which give their own spread; leave the SEM column out.',
    cv_sem_negative: 'No test was run: a standard error cannot be below 0.',
    cv_few: 'No test was run: the curve needs at least 2 points (3 for the second slope).',
    cv_layout: 'No test was run: the points do not have the layout this test needs.',
    /* job stats-g10-s4, 13 Dec 2026: a benchmark dose, parallel-line and slope-ratio assays and the synergy of two drugs (families/bioassay.js; handover.js g10d*) */
    g10d_dose_negative: 'No test was run: a dose cannot be below 0.',
    bd_kind_missing: 'No test was run: say whether the response is a count of subjects affected (quantal) or a measurement on each subject (continuous).',
    bd_bmr_missing: 'No test was run: type the benchmark response, the size of effect the benchmark dose is the dose for (for example 0.1 or 10%).',
    bd_bmr_bad: 'No test was run: the benchmark response must be above 0 and below 1 (or 100%).',
    bd_dose_missing: 'No test was run: choose the column of the doses.',
    bd_n_missing: 'No test was run: choose the column of the number of subjects in each group.',
    bd_affected_missing: 'No test was run: choose the column of the number of subjects affected.',
    bd_response_missing: 'No test was run: choose the column of the measurements.',
    bd_rows_missing: 'No test was run: choose the columns, or type one line for each group (dose, subjects, affected) or each subject (dose, measurement).',
    bd_affected_above_n: 'No test was run: a group has more subjects affected than subjects.',
    bd_doses_few: 'No test was run: the model needs at least 3 different doses (4 for a measurement on each subject), and one of them above 0.',
    bd_no_change: 'No test was run: the response does not change with dose, so no benchmark dose can be found.',
    bd_bmr_not_reached: 'No test was run: the fitted curve never reaches the benchmark response, so there is no benchmark dose.',
    bd_not_converged: 'No test was run: the curve could not be fitted reliably to these data.',
    bd_layout: 'No test was run: the doses and responses do not have the layout this test needs.',
    al_standard_missing: 'No test was run: choose which preparation is the standard.',
    al_prep_missing: 'No test was run: choose the column that names the preparation of each row.',
    al_dose_missing: 'No test was run: choose the column of the doses.',
    al_response_missing: 'No test was run: choose the column of the responses.',
    al_rows_missing: 'No test was run: choose the columns, or type one line for each reading (preparation, dose, response).',
    al_two_preps: 'No test was run: an assay compares exactly two preparations, a standard and a test.',
    al_standard_not_in_data: 'No test was run: the standard chosen is not one of the preparations in the data.',
    al_dose_not_positive: 'No test was run: the parallel-line assay works on the logarithm of the dose, so every dose must be above 0.',
    al_doses_few: 'No test was run: each preparation needs at least 2 different doses.',
    al_no_replicates: 'No test was run: the assay needs more than one reading at some dose, to measure the scatter.',
    al_no_variance: 'No test was run: the readings at each dose are all the same, so their scatter cannot be measured.',
    al_slope_zero: 'No test was run: the common slope is 0, so no potency can be worked out.',
    al_not_fitted: 'No test was run: the lines could not be fitted to these data.',
    al_layout: 'No test was run: the readings do not have the layout this test needs.',
    ds_response_is_missing: 'No test was run: say whether the response is the percent inhibition (0 for no effect, 100 for full) or the percent viability (100 for no effect).',
    ds_a_missing: 'No test was run: choose the column of the doses of the first drug.',
    ds_b_missing: 'No test was run: choose the column of the doses of the second drug.',
    ds_response_missing: 'No test was run: choose the column of the responses.',
    ds_rows_missing: 'No test was run: choose the columns, or type one line for each well (dose of the first drug, dose of the second drug, response).',
    ds_untreated_missing: 'No test was run: the grid needs the untreated wells (both doses 0).',
    ds_mono_missing: 'No test was run: each drug needs wells on its own (the other dose 0) at 2 or more doses above 0.',
    ds_no_combinations: 'No test was run: the grid has no wells with both drugs above 0.',
    ds_too_many_doses: 'No test was run: there are more than 30 doses of one drug.',
    ds_layout: 'No test was run: the wells do not have the layout this test needs.',
    bs_layout: 'No test was run: the wells do not have the layout this test needs.',
    /* job stats-g13-s2, 11 Dec 2026: ROC, the difference of two AUCs, the decision curve and a prediction model's performance (families/diagnostic.js; handover.js g13Diag) */
    dx_scores_missing: 'No test was run: choose the column of scores (two columns for a comparison of two areas).',
    dx_risk_missing: 'No test was run: choose the column of predicted risks.',
    dx_direction_missing: 'No test was run: choose whether a higher or a lower score points to the condition.',
    dx_positive_missing: 'No test was run: choose which outcome is the condition.',
    dx_positive_not_present: 'No test was run: the outcome you chose as the condition does not appear in the datasheet.',
    dx_outcome_levels: 'No test was run: the outcome has more than 2 different values; these tests need exactly 2.',
    dx_one_class: 'No test was run: every row has the same outcome, so there is nothing to tell apart; both outcomes are needed.',
    dx_rows_share_units: 'No test was run: some {many} have more than one row. The rows of one {one} are not independent, so give each a single row and run it again.',
    dx_no_rows: 'No test was run: no row has an outcome and every score or risk chosen.',
    dx_scores_no_spread: 'No test was run: every value of a score is the same, so it cannot tell the outcomes apart.',
    dx_scores_not_numbers: 'No test was run: each score must be a number.',
    dx_missing_values: 'No test was run: a score or an outcome is missing in some row.',
    dx_too_few_per_class: 'No test was run: each outcome needs at least 2 {many}.',
    dx_difference_no_spread: 'No test was run: the two scores rank the {many} identically, so their areas cannot be compared.',
    dx_risk_range: 'No test was run: each risk must be a share from 0 to 1, not a percentage; Tally does not rescale it.',
    dx_risk_open: 'No test was run: each risk must lie strictly between 0 and 1; a risk of exactly 0 or 1, for example one rounded to 0 or 1, cannot be used.',
    dx_not_yes_no: 'No test was run: the outcome must be yes or no.',
    dx_separation: 'No test was run: the risks separate the outcomes perfectly, so the calibration cannot be estimated.',
    dx_not_converged: 'No test was run: the calibration model did not settle on an answer.',
    dx_too_large: 'No test was run: there are more than 1 million rows, beyond the range this test is checked for.',
    /* job stats-g13-s1, 10 Dec 2026: counts and shares (families/pairedshare.js, symmetry.js, countpicks.js; handover.js g13Rate, g13Reri) */
    pp_no_pairs: 'No test was run: no {one} has an answer under both conditions.',
    pp_not_yes_no: 'No test was run: each answer must be yes or no.',
    pp_bad_level: 'No test was run: the interval needs a level between 0 and 1.',
    sym_no_change: 'No test was run: every {one} was in the same category both times, so there is no change to test.',
    sym_one_category: 'No test was run: the two ratings use only one category between them; these tests need 2 or more.',
    sym_layout: 'No test was run: the two ratings could not be set out as one table with the same categories in its rows and columns.',
    more_than_12_categories: 'No test was run: the two ratings use more than 12 categories between them; these tests take at most 12.',
    rate_amount_missing: 'No test was run: choose the column of the amount observed, such as the time, area or volume of each row.',
    rate_count_not_whole: 'No test was run: each count must be a whole number of 0 or more.',
    rate_amount_not_positive: 'No test was run: each amount observed must be a number above 0.',
    rate_no_rows: 'No test was run: no row has both a count and an amount observed.',
    rate_count_too_large: 'No test was run: the total count is above 100 million, beyond the range the exact interval is checked for.',
    rate_amount_too_large: 'No test was run: the amounts observed add up to more than a number can hold.',
    reri_covariate_few_values: 'No test was run: a covariate holds only 3 to 10 whole numbers, which the model would read as a straight line; turn it into yes-or-no columns, one per value, or leave it out.',
    reri_two_exposures: 'No test was run: choose exactly 2 exposure columns, each yes or no.',
    reri_covariate_missing: 'No test was run: a covariate chosen is no longer in the datasheet; choose the covariates again.',
    reri_too_many_covariates: 'No test was run: choose at most 20 covariates.',
    reri_rows_share_units: 'No test was run: some {many} have more than one row. The model takes each row as a separate {one}, so give each a single row and run it again.',
    reri_no_rows: 'No test was run: no row has an outcome, both exposures and every covariate.',
    reri_not_yes_no: 'No test was run: the outcome and both exposures must each be yes or no.',
    reri_cell_empty: 'No test was run: one of the four groups by exposure (neither, each alone, both) has no {many}, or none with the outcome.',
    reri_covariate_one_value: 'No test was run: a covariate has the same value in every row, so there is nothing to adjust for; leave it out.',
    reri_separation: 'No test was run: a group or covariate predicts the outcome perfectly, so the odds ratios have no finite value.',
    reri_not_converged: 'No test was run: the logistic model did not settle on an answer in 100 steps.',
    reri_too_few_rows: 'No test was run: there are too few rows for a model with both exposures, their product and these covariates.',
    /* job stats-g5-s3, 10 Dec 2026: comparing group means by design, multiple t tests and hypotheses set in the plan (families/meanscompare.js, multit.js,
       pfamily.js; handover.js g5s3Groups, g5s3PRun, g5s3TRun) */
    trend_direction_missing: 'No test was run: choose whether values rise or fall with dose.',
    best_missing: 'No test was run: choose whether the largest or the smallest mean is best.',
    trend_level_outside: 'No test was run: the trend test takes a one-sided level from 0.001 to 0.2, and the level of this plan falls outside it.',
    anom_level_too_small: 'No test was run: the analysis of means takes a significance level of 0.0001 or more.',
    letters_too_many_groups: 'No test was run: the letter display takes at most 10 groups.',
    anom_too_many_groups: 'No test was run: the analysis of means takes at most 10 groups.',
    values_not_0_or_1: 'No test was run: each value must be 1 for yes or 0 for no.',
    pairs_not_found: 'No test was run: the comparisons of the pairs could not be worked out for these data.',
    multit_two_groups_needed: 'No test was run: multiple t tests need a group column with exactly 2 groups.',
    multit_one_column: 'No test was run: multiple t tests need 2 or more measurement columns; for one, choose Welch\'s t-test.',
    pv_group_column: 'No test was run: a list of P values has one row for each hypothesis and no group column.',
    pv_missing: 'No test was run: every hypothesis needs a P value, and a row has none.',
    pv_not_number: 'No test was run: each P value must be a number from 0 to 1.',
    pv_outside_0_1: 'No test was run: each P value must be a number from 0 to 1.',
    pv_too_few: 'No test was run: this needs at least 2 hypotheses.',
    gate_family_column_missing: 'No test was run: gatekeeping needs a group column naming the family of each hypothesis.',
    gate_family_missing: 'No test was run: every hypothesis needs its family in the group column.',
    gate_one_family: 'No test was run: gatekeeping needs 2 or more families.',
    gate_family_rows_apart: 'No test was run: keep the rows of each family together, the families in the order they are tested.',
    g5s3_not_sealed: 'No test was run: this procedure is set before the data, so type it on the page where you choose the test, then seal the plan before entering the data.',
    g5s3_seal_mismatch: 'No test was run: the sealed plan does not match its fingerprint, so it cannot set this procedure.',
    g5s3_sealed_after_data: 'No test was run: the plan was sealed after the data were entered, so it cannot set this procedure.',
    g5s3_seal_unchecked: 'No test was run: the sealed plan has not yet been checked against its fingerprint; run the test again.',
    graph_sealed_without: 'No test was run: the sealed plan holds no graph of weights and transitions.',
    gate_sealed_without: 'No test was run: the sealed plan holds no kind of gatekeeping.',
    graph_weights_not_numbers: 'No test was run: each weight of the graph must be a number from 0 to 1.',
    graph_transitions_not_numbers: 'No test was run: each transition of the graph must be a number from 0 to 1.',
    graph_transitions_not_square: 'No test was run: the graph needs one line of transitions for each hypothesis, each with one number for every hypothesis.',
    graph_too_large: 'No test was run: the graph takes at most 200 hypotheses.',
    graph_size_differs: 'No test was run: the sealed graph has a different number of hypotheses from the column of P values.',
    weights_add_to_more_than_1: 'No test was run: the weights of the graph add up to more than 1.',
    transitions_add_to_more_than_1: 'No test was run: a line of transitions adds up to more than 1.',
    transition_to_itself: 'No test was run: a hypothesis cannot pass its alpha to itself.',
    weights_all_zero: 'No test was run: every weight of the graph is 0.',
    rounding_noise: 'No test was run: a weight or transition is so close to 0 that it is a rounding error; type 0.',
    units_with_more_than_one_row_not_run_yet: 'No test was run: some {many} appear on more than one row. A survival test counts each one once, with one time and one outcome, so give each a single row and run it again.',
    /* a factor wholly tied to what is compared (handover.js tieOf; J6 point 6, 4 Dec 2026) */
    rooms_tied_to_groups: 'No test was run: every room held one treatment group only, so a difference between the groups cannot be told from a difference between the rooms.',
    groups_tied_to_place: 'No test was run: each group was kept together in a place of its own, so a difference between the groups cannot be told from a difference between the places.',
    start_day_tied_to_comparison: 'No test was run: each column compared was started on a day of its own, so a difference cannot be told from a difference between the days.',
    start_batch_tied_to_groups: 'No test was run: each start batch held one group only, so a difference between the groups cannot be told from a difference between the batches.',
    measurer_tied_to_comparison: 'No test was run: each column compared was measured by a different person, so a difference cannot be told from who measured.',
    measurer_tied_to_groups: 'No test was run: each person measured one group only, so a difference between the groups cannot be told from who measured.',
    units_sharing_a_holder_not_run_yet: 'No test was run: some units share a cage or other holder, and Tally does not yet take that into account for survival over time. It does not run the rows as if they were independent.',
    fewer_than_2_groups: 'No test was run: there are fewer than 2 groups to compare.',
    fewer_than_3_conditions: 'No test was run: this test needs at least 3 conditions.',
    all_differences_zero: 'No test was run: the two readings are the same for every pair, so there is no difference to test.',
    no_spread: 'No test was run: every value is the same, so there is no spread to work from.',
    too_few_values: 'No test was run: there are too few values for this test.',   /* shared by several doors with different minimums, so no number */
    too_few_values_after_trimming: 'No test was run: after trimming 20% at each end, a group has fewer than 2 values left.',
    no_spread_after_winsorising: 'No test was run: after the extreme values are pulled in, every value in a group is the same, so there is no spread to work from.',
    trim_leaves_fewer_than_2_controls: 'No test was run: the control group is too small to trim its extreme values; it needs at least 4 values.',
    /* job stats-g2-s2, 10 Dec 2026: the Brunner-Munzel test, the z-test with a known SD, the nested tests and the tests from summary statistics */
    /* job stats-g5-s2, 10 Dec 2026: the post hoc tests (families/posthoc.js) */
    no_spread_within_groups: 'No test was run: every value in each group is the same, so there is no spread within the groups to work from.',
    fewer_than_2_per_group: 'No test was run: a group has fewer than 2 values; this test works out each group\'s own spread, which needs at least 2.',
    fewer_than_3_groups: 'No test was run: this test compares 3 or more groups.',
    too_many_groups: 'No test was run: there are too many groups for this test to compare every pair.',
    fewer_than_2_units_measured: 'No test was run: this test needs at least 2 {many} measured under every condition.',   /* Nemenyi (engine nemenyi, b < 2) */
    could_not_compute: 'No test was run: the adjusted P values could not be worked out for these data.',
    not_computable: 'No test was run: the adjusted P values could not be worked out for these data.',
    no_placement_spread: 'No test was run: the values of the two groups do not overlap, or are all the same, so the Brunner-Munzel test has no spread to work from. The Mann-Whitney test gives an exact P for groups that do not overlap.',
    no_known_sd: 'No test was run: enter the known SD first.',
    sigma_not_positive: 'No test was run: the known SD must be above zero.',
    no_fixed_value: 'No test was run: enter the reference value first.',
    fewer_than_2_holders: 'No test was run: each group needs at least 2 cages, pots or other holders.',
    a_factor_has_one_level: 'No test was run: there are fewer than 2 groups to compare.',
    contrasts_not_computed: 'No test was run: the model could not work out the difference between the groups.',
    no_summary_numbers: 'No test was run: enter the mean, SD and n of each group first.',
    /* job stats-g3-s1, 10 Dec 2026: the block designs (families/blocks.js; handover.js designFamily; engine doors rcbd, latin_square, split_plot, strip_plot) */
    design_roles_missing: 'No test was run: choose the column for each part of the design first.',
    design_roles_repeat: 'No test was run: each part of the design needs a column of its own, other than the treatment and the measurement.',
    design_unbalanced: 'No test was run: the design is not complete, with one value in every cell of it. A mixed model is the analysis for an incomplete design.',
    design_repeated: 'No test was run: a plot of the design has more than one value. Give one value per plot.',
    trial_blocks_nested: 'No test was run: an entry appears twice in one group of plots; if groups are numbered within each replicate, choose the replicate column, or give each plot its own code.',
    design_unit: 'No test was run: a plot is given more than one treatment, block, row or column.',
    design_layout: 'No test was run: the datasheet does not have the layout this design needs: at least 2 blocks and 2 levels of each factor, every treatment in every block, and in a Latin square each treatment once in every row and every column.',
    /* job stats-g3-s2, 10 Dec 2026: the designed experiments (families/doe.js; handover.js doeFamily; engine doors factorial_effects, lenth, fractional_factorial, plackett_burman, response_surface) */
    doe_factors_missing: 'No test was run: choose the columns of the factors first, at least 2.',
    doe_factors_repeat: 'No test was run: a factor needs a column of its own, other than the measurement and the run code.',
    doe_not_two_levels: 'No test was run: each factor of a two-level design needs exactly 2 settings.',
    doe_levels_not_numbers: 'No test was run: the settings of each factor of a response surface must be numbers.',
    doe_surface_levels: 'No test was run: each factor needs more settings for this model: at least 3 for a second-order model, 2 for a first-order one.',
    doe_too_many_factors: 'No test was run: there are more factors than this analysis takes.',
    doe_runs_repeat: 'No test was run: some rows share a run code. Give each run its own row and code.',
    doe_too_few_runs: 'No test was run: there are too few runs for this design.',
    doe_too_few_effects: "No test was run: Lenth's method needs at least 3 effects.",
    doe_surface_aliased: 'No test was run: the runs cannot tell every term of this model apart. A second-order model needs each factor at 3 or more settings and enough runs.',
    doe_layout: 'No test was run: the runs do not have the layout this analysis needs.',
    /* job stats-g5-s1, 10 Dec 2026: a family of P values (families/padjust.js; handover.js padjRun; engine/multiplicity) */
    padj_group_column: 'No test was run: a list of P values has one row for each test and no group column.',
    padj_not_number: 'No test was run: each P value must be a number from 0 to 1.',
    padj_outside_0_1: 'No test was run: each P value must be a number from 0 to 1.',
    padj_too_few: 'No test was run: adjusting needs at least 2 P values.',
    padj_too_many: 'No test was run: there are more P values than this method takes.',
    padj_not_screening: 'No test was run: this method controls the false discovery rate, so mark the family as screening and seal the plan before running it.',
    padj_sealed_not_screening: 'No test was run: this method controls the false discovery rate, and the sealed plan did not mark this family as screening.',
    /* fix round 1 of job stats-g5-s1: a seal that does not match its fingerprint, or one made after the data, marks nothing (families/padjust.js sealState) */
    padj_seal_mismatch: 'No test was run: the sealed plan does not match its fingerprint, so it cannot mark this family as screening.',
    padj_sealed_after_data: 'No test was run: the plan was sealed after the data were entered, so it cannot mark this family as screening; use a familywise method such as Holm.',
    padj_seal_unchecked: 'No test was run: the sealed plan has not yet been checked against its fingerprint; run the test again.',
    padj_sequence_no_start: 'No test was run: the fixed sequence starts at a row with no P value, so no test in it can be tested.',
    /* job stats-g8-s1, 10 Dec 2026: a model of an outcome on picked columns (families/models.js; handover.js modelFamily; engine doors regression,
       partial_correlation, tweedie) */
    model_outcome_missing: 'No test was run: choose the outcome column first.',
    model_no_columns: 'No test was run: the datasheet has no other column to choose as a predictor.',
    model_predictor_missing: 'No test was run: choose the predictor column first.',
    model_one_predictor: 'No test was run: this test takes one predictor.',
    model_covariates_missing: 'No test was run: choose at least 1 column to allow for.',
    model_roles_repeat: 'No test was run: choose different columns for the outcome, the predictors and the columns allowed for.',
    model_too_many: 'No test was run: more columns were chosen than this model takes.',
    model_power_missing: 'No test was run: type the variance power first, a number between 1 and 2.',
    model_power_bad: 'No test was run: the variance power must be between 1 and 2.',
    model_negative: 'No test was run: a Tweedie model needs an outcome of 0 or above.',
    model_one_level: 'No test was run: a predictor of categories needs at least 2 of them.',
    model_too_many_levels: 'No test was run: a predictor of categories takes at most 50 of them.',
    model_rows_share_unit: 'No test was run: some rows share a {one}, and this test takes one row for each {one}.',
    model_too_few_rows: 'No test was run: there are too few complete rows for this model.',
    model_no_spread: 'No test was run: the outcome or the predictor has the same value in every row.',
    model_collinear: 'No test was run: a predictor or a column allowed for follows exactly from the others, so their effects cannot be told apart.',
    model_x_explained: 'No test was run: the predictor follows exactly from the columns allowed for, so nothing of it is left to relate.',
    model_y_explained: 'No test was run: the outcome follows exactly from the columns allowed for, so nothing of it is left to relate.',
    model_all_zero: 'No test was run: every value of the outcome is 0.',
    model_boundary: 'No test was run: a group or setting has an outcome of 0 in every row, so its ratio runs to 0 and cannot be estimated.',
    model_not_converged: 'No test was run: the model could not be fitted to these data.',
    model_layout: 'No test was run: the datasheet does not have the layout this model needs.',
    /* job stats-g7-s1, 10 Dec 2026: several values from each unit (families/perunit.js, families/mixedmodels.js; handover.js g7Run) */
    g7_time_missing: 'No test was run: choose the column of the times first.',
    g7_no_values: 'No test was run: no row has every value this test needs.',
    g7_one_group: 'No test was run: this test compares 2 or more groups, and the datasheet has one.',
    g7_ladder_two_groups: 'No test was run: this model compares 2 groups; with 3 or more, use the mixed model with the holder as a random effect.',
    g7_no_clusters: 'No test was run: each holder has one row, so there is nothing to summarise; compare the groups with Welch\'s t-test or Welch\'s ANOVA.',
    g7_one_reading_each: 'No test was run: each subject has one reading, so there is no change over time to analyse.',
    g7_unit_above_holder: 'No test was run: in your design the unit stands above the holder, and this model would count each holder as a unit; use the cluster summary.',
    g7_readings_repeat: 'No test was run: each subject has several rows here, and this model would count every reading as independent; use the cluster summary, which takes one mean for each subject, or a model of the change over time.',
    g7_unit_is_holder: 'No test was run: the holders are the units of this design, and this model takes each subject as the unit; use the area under the curve per subject or the cluster summary.',
    g7_not_counts: 'No test was run: this model takes yes-or-no answers or counts (whole numbers, 0 or more).',
    g7_averaging_across_groups: 'No test was run: a holder holds more than one group, so averaging its rows would mix the groups; a model with the holder as a random effect is needed.',
    g7_too_few_clusters: 'No test was run: there are too few holders for the number of groups; each group needs at least 2.',
    g7_no_variation: 'No test was run: the values do not vary enough for this analysis.',
    g7_layout: 'No test was run: the data do not have the layout this analysis needs.',
    g7_not_fitted: 'No test was run: the mixed model could not be fitted to these data.',
    g7_time_repeats: 'No test was run: one subject has two readings at the same time.',
    g7_too_few_times: 'No test was run: this analysis needs readings at 2 or more times in every group.',
    g7_subject_two_groups: 'No test was run: one subject appears in two groups; each subject belongs to one group.',
    g7_subject_two_holders: 'No test was run: one subject appears in two holders.',
    g7_gee_too_few: 'No test was run: this model needs at least 5 subjects, with at least 2 in each group and more subjects than the model has parameters.',
    g7_gee_separation: 'No test was run: in one group every answer is the same, so its rate of change cannot be estimated.',
    hommel_too_many: "No test was run: Hommel's method takes at most 10000 P values.",
    fdr_needs_screening_family: 'No test was run: this method controls the false discovery rate, so it runs only for a family marked as screening in a sealed plan.',
    pi0_zero: "No test was run: Storey's method needs at least one P value of 0.5 or more to estimate the share of tests with no effect.",
    /* job stats-g3-s3, 10 Dec 2026: mixtures, robust parameter design and optimal designs (families/mixture.js; handover.js mixFamily, freeRun) */
    mix_components_missing: 'No test was run: choose the columns of the components first, at least 2.',
    mix_columns_repeat: 'No test was run: each column can be chosen once only, and not the measurement or the run code.',
    mix_too_many: 'No test was run: more columns were chosen than this analysis takes.',
    mix_model_needs_three: 'No test was run: a cubic model needs at least 3 components.',
    mix_not_numbers: 'No test was run: the proportions of each component must be numbers.',
    mix_negative: 'No test was run: a proportion cannot be below zero.',
    mix_not_proportions: 'No test was run: the components of each row must add up to 1, or to 100 as percentages.',
    mix_too_few_runs: 'No test was run: there are too few runs for this model.',
    mix_layout: 'No test was run: the runs do not have the layout this analysis needs.',
    /* blends that cannot fit every term of the model, the model named (families/mixture.js call1; fix round 1) */
    mix_cannot_fit_linear: 'No test was run: these blends cannot fit every term of the linear model; use blends that vary every component.',
    mix_cannot_fit_quadratic: 'No test was run: these blends cannot fit every term of the quadratic model; choose a smaller model.',
    mix_cannot_fit_special_cubic: 'No test was run: these blends cannot fit every term of the special cubic model; choose a smaller model.',
    mix_cannot_fit_cubic: 'No test was run: these blends cannot fit every term of the full cubic model; choose a smaller model.',
    mix_exact_fit: 'No test was run: the model fits the runs exactly, so nothing is left to measure the error. Add runs or choose a smaller model.',
    rpd_confounded: 'No test was run: the settings of two factors move together in every run, so their effects cannot be told apart.',
    rpd_factors_missing: 'No test was run: choose the columns of the factors first.',
    rpd_responses_missing: 'No test was run: choose at least 2 columns of results for each run.',
    rpd_levels_not_numbers: 'No test was run: the settings of each factor must be numbers.',
    rpd_too_few_runs: 'No test was run: there are too few runs for this many factors.',
    opt_factors_missing: 'No design was made: choose the columns of the factors first.',
    opt_levels_not_numbers: 'No design was made: the settings of each factor must be numbers.',
    opt_one_level: 'No design was made: each factor needs at least 2 settings.',
    opt_too_many_candidates: 'No design was made: there are more than 50,000 candidate runs. Choose fewer factors or settings.',
    opt_runs_bad: 'No design was made: the number of runs must be a whole number from 1 to 500.',
    opt_too_few_runs: 'No design was made: there are fewer runs than terms in the model.',
    opt_layout: 'No design was made: the candidate runs cannot fit every term of this model. Choose a smaller model or more settings.',
    /* job stats-g3-s4, 14 Dec 2026: the rest of row 3.14 (families/mixture.js; handover.js typedMixDesign, mixProcDesign, dynamicRun, mixFamily) */
    mxd_components_bad: 'No design was made: the number of components must be a whole number from 2 to 12.',
    mxd_degree_bad: 'No design was made: the degree of a lattice must be a whole number from 1 to 6.',
    mxd_too_many: 'No design was made: this design has more than 5,000 runs. Choose fewer components or a lower degree.',
    mxd_names: 'No design was made: the component names must be different from one another.',
    xv_bounds_missing: 'No design was made: type the lowest and highest proportion of each component first, one line for each.',
    xv_components_bad: 'No design was made: a design takes from 2 to 12 components, one line for each.',
    xv_line_bad: 'No design was made: each line needs a name, a lowest proportion and a highest proportion.',
    xv_bounds_not_numbers: 'No design was made: the lowest and highest proportions must be numbers.',
    xv_bounds_not_proportions: 'No design was made: each proportion must be from 0 to 1.',
    xv_names_repeat: 'No design was made: each component needs a name of its own.',
    xv_faces_bad: 'No design was made: the faces to add must be a whole number from 0 up to 2 fewer than the number of components.',
    xv_upper_not_above: 'No design was made: the highest proportion of each component must be above its lowest.',
    xv_lower_sum: 'No design was made: the lowest proportions add up to 1 or more, so no blend is possible.',
    xv_upper_sum: 'No design was made: the highest proportions add up to 1 or less, so no blend is possible.',
    xv_too_many: 'No design was made: this region has too many vertices or faces. Choose fewer components or no face centroids.',
    mxp_process_missing: 'No design was made: choose the columns of the process variables first, at least 1.',
    mxp_process_not_numbers: 'No design was made: the settings of each process variable must be numbers.',
    mxpf_process_missing: 'No test was run: choose the columns of the process variables first, at least 1.',
    mxpf_process_not_numbers: 'No test was run: the settings of each process variable must be numbers.',
    mxp_not_proportions: 'No design was made: the components of each row must add up to 1, or to 100 as percentages.',
    mxp_levels: 'No design was made: each process variable needs from 2 to 10 different settings.',
    mxp_too_many_runs: 'No design was made: this design has more than 100,000 runs. Choose fewer blends or settings.',
    mxp_interaction_needs_two: 'No test was run: interactions between process variables need at least 2 process variables.',
    mxp_process_constant: 'No test was run: a process variable has the same setting in every run, so its effect cannot be estimated.',
    mxp_y_constant: 'No test was run: the measurement is the same in every run.',
    mxp_cannot_fit: 'No test was run: these runs cannot fit every term of the model. Choose a smaller model or runs that vary every component and process variable.',
    mxp_too_many_terms: 'No test was run: this model has too many terms. Choose a smaller model or fewer process variables.',
    dyn_signals_missing: 'No test was run: type the signal level of each result column, in the order of the columns.',
    dyn_signals_count: 'No test was run: there are fewer or more signal levels than result columns.',
    dyn_signals_not_numbers: 'No test was run: the signal levels must be numbers.',
    dyn_too_few_runs: 'No test was run: there are too few complete runs.',
    dyn_one_level: 'No test was run: a factor has one setting in every run, and each factor needs at least 2.',
    dyn_signal_two: 'No test was run: the signal needs at least 2 different levels.',
    dyn_too_few_responses: 'No test was run: each run needs more results than the equation has terms; add result columns or use the zero-point equation.',
    dyn_too_many_levels: 'No test was run: a factor has more than 50 different settings.',
    /* job stats-g3-s5, 10 Dec 2026: Brown-Forsythe, trend contrasts and Tukey's non-additivity (families/groupmeans.js); the area under the progress
       curve, dispersion effects and conjoint analysis (families/pickedcols.js); handover.js tukeyFamily, audpsFamily, dispersionFamily, conjointFamily */
    bf_no_spread: 'No test was run: the values do not vary within the groups, so the spread the test needs is zero.',
    trend_too_few_groups: 'No test was run: a trend needs at least 3 groups.',
    trend_scores_repeat: 'No test was run: two groups have the same number, so they cannot be placed in order.',
    trend_no_residual: 'No test was run: each group needs at least 2 values somewhere, so the variation within the groups can be measured.',
    trend_no_spread: 'No test was run: every value equals its group mean, so there is no variation within the groups to test against.',
    trend_layout: 'No test was run: the groups do not have the layout this analysis needs.',
    tukey_cell_repeats: 'No test was run: a combination of the two factors has more than one value, and this test takes one; with repeats, a two-way ANOVA with the interaction tests it directly.',
    tukey_cell_missing: 'No test was run: a combination of the two factors has no value, and this test needs one in every combination.',
    tukey_one_level: 'No test was run: the second factor needs at least 2 levels.',
    tukey_too_small: 'No test was run: the table is too small, with fewer than 2 levels of a factor or only 2 of each.',
    tukey_no_effect: 'No test was run: one factor makes no difference at all, so there is nothing for the two factors to multiply.',
    tukey_no_residual: 'No test was run: the values fit the two factors exactly, so nothing is left to test.',
    tukey_layout: 'No test was run: the table does not have the layout this test needs.',
    audpc_time_missing: 'No test was run: choose the column of the times first.',
    audpc_time_repeats: 'No test was run: one unit has two readings at the same time.',
    audpc_too_few_times: 'No test was run: the area needs readings at 2 or more times.',
    audpc_times_differ: 'No test was run: every unit must be read at the same times.',
    audpc_above_max: 'No test was run: a reading is above the largest possible value given.',
    audpc_layout: 'No test was run: the readings do not have the layout this analysis needs.',
    disp_some_repeated: 'No test was run: some runs are repeated and others are not; repeat every run, or none.',
    disp_too_few_runs: 'No test was run: with no repeats, the runs must outnumber the factors by at least 2.',
    disp_no_spread: 'No test was run: the repeats of a run are all the same, so its spread is zero and its log cannot be taken.',
    disp_layout: 'No test was run: the runs do not have the layout this analysis needs: each factor at both settings, with enough runs.',
    cj_attributes_missing: 'No test was run: choose the attribute columns first.',
    cj_too_many: 'No test was run: more attribute columns were chosen than this analysis takes.',
    cj_ratings_constant: 'No test was run: every rating is the same, so nothing can be learned from them.',
    cj_confounded: 'No test was run: two attributes change together in every profile, so their effects cannot be told apart.',
    cj_one_level: 'No test was run: an attribute has only one level; each needs at least 2.',
    cj_too_many_levels: 'No test was run: an attribute has more than 20 levels.',
    cj_too_many_respondents: 'No test was run: there are too many respondents for the ratings: each needs at least 2 ratings, and at most 500 respondents are taken.',
    cj_layout: 'No test was run: the ratings do not have the layout this analysis needs.',
    /* job stats-g3-s4, 10 Dec 2026: trials of many entries (families/trials.js; handover.js trialFamily; engine doors incomplete_block_analysis,
       augmented_analysis, heritability, finlay_wilkinson, stability_statistics, ammi, gge_biplot, waasb) */
    trial_too_few_entries: 'No test was run: there are too few entries for this analysis.',
    trial_too_few_sites: 'No test was run: this analysis needs at least 3 sites or environments.',
    trial_too_few_blocks: 'No test was run: this analysis needs at least 2 blocks, replicates or sites.',
    trial_missing_cells: 'No test was run: every entry must be measured at every site, and at least one entry is missing from a site.',
    trial_unbalanced: 'No test was run: AMMI needs the same number of plots of every entry at every site, and each entry once in every replicate.',
    trial_no_variation: 'No test was run: the values do not vary enough for this analysis.',
    trial_no_replicates: 'No test was run: this analysis needs more than one plot of some entries, to separate the error from the differences between entries.',
    trial_no_checks: 'No test was run: no entry is in more than one block, so there are no checks to adjust the new entries by.',
    trial_new_repeated: 'No test was run: a new entry is in more than one plot. In an augmented design only the checks are repeated.',
    trial_not_connected: 'No test was run: the blocks do not link all the entries together, or no degrees of freedom are left for the error.',
    trial_fit_failed: 'No test was run: the mixed model could not be fitted to these data.',
    trial_too_large: 'No test was run: the trial is larger than this analysis takes.',
    trial_layout: 'No test was run: the datasheet does not have the layout this analysis needs.',
    /* job stats-g3-s4 phase 2: layouts of trials (families/trialplan.js; handover.js planRun; engine doors alpha_design, augmented_design) */
    plan_entries_missing: 'No layout was made: choose the column of the entries first.',
    plan_checks_missing: 'No layout was made: choose the column of the checks first.',
    plan_columns_repeat: 'No layout was made: choose different columns for the new entries and the checks.',
    plan_too_few_entries: 'No layout was made: an alpha design needs at least 4 entries.',
    plan_too_many_entries: 'No layout was made: a layout takes at most 5,000 entries.',
    plan_no_block_size: 'No layout was made: the entries cannot be split into equal blocks of 2 or more plots. Add entries, such as extra checks.',
    plan_too_few_checks: 'No layout was made: an augmented design needs at least 2 checks, so the error can be measured.',
    plan_too_many_checks: 'No layout was made: an augmented design takes at most 50 checks.',
    plan_check_is_entry: 'No layout was made: a name is both a check and a new entry.',
    plan_name_too_long: 'No layout was made: a name is longer than 100 characters.',
    plan_blocks_missing: 'No layout was made: choose the number of blocks.',
    plan_blocks_bad: 'No layout was made: the number of blocks must be a whole number from 2 to 200, and no more than the new entries.',
    plan_layout: 'No layout was made: these choices cannot make this design.',
    n_not_stated_as_independent_units: 'No test was run: confirm that each n counts independent units, not repeated readings of the same ones.',
    n_not_whole_number: 'No test was run: each n must be a whole number of 1 or more.',
    negative_sd: 'No test was run: an SD cannot be below zero.',
    wrong_number_of_groups: 'No test was run: this test does not fit the number of groups.',
    no_claimed_sd: 'No test was run: enter the claimed SD first.',
    needs_one_group: 'No test was run: this test takes one group, and the datasheet has several.',
    group_too_small: 'No test was run: a group needs more units than there are measurements, so its covariance matrix cannot be worked out.',
    claimed_value_not_positive: 'No test was run: the claimed value must be above zero.',
    flat_counts: 'No test was run: the histogram is flat, so there is no bell to fit.',
    singular_fit: 'No test was run: the bell curve could not be fitted to the histogram.',
    no_events: 'No test was run: the event did not happen in any group, so there is no difference in survival to test.',
    values_not_numbers: 'No test was run: some values are not numbers.',
    fewer_than_2_pairs: 'No test was run: a paired test needs at least 2 complete pairs.',
    fewer_than_3_pairs: 'No test was run: this test needs at least 3 complete pairs.',
    fewer_than_2_units: 'No test was run: each group needs at least 2 to count.',
    no_pairs: 'No test was run: there are no complete pairs.',
    no_values: 'No test was run: there are no values.',
    differences_do_not_vary: 'No test was run: the differences are all the same, so there is no spread to work from.',
    a_group_has_no_spread: 'No test was run: every value in a group is the same, so there is no spread to work from.',
    no_residual_variation: 'No test was run: the values leave no variation beyond the groups, so the test cannot be worked out.',
    mad_is_zero: 'No test was run: more than half the values are identical, so the spread cannot be worked out.',
    no_follow_up: 'No test was run: nothing was followed up after the start.',
    too_few_holders: 'No test was run: there are too few cages or other holders to compare.',
    units_differ: 'No test was run: the two columns are in different units, so they cannot be compared.',
    columns_differ_in_length: 'No test was run: the columns of the datasheet do not have the same number of rows.',
    columns_not_lists: 'No test was run: the datasheet columns could not be read.',
    unaligned_pairs: 'No test was run: the two readings of each pair could not be matched up.',
    group_without_answers: 'No test was run: a group has no values.',
    test_does_not_fit_the_groups: 'No test was run: this test does not fit the groups in the datasheet.',
    test_needs_dose_and_response: 'No test was run: this test needs a dose column and a response column.',
    test_needs_time_event_and_group: 'No test was run: this test needs a time column, an event column and a group column.',
    test_needs_two_variables: 'No test was run: this test needs two columns of values.',
    test_not_in_adapter: 'Tally cannot run this test yet.',
    not_in_engine_front_door: 'Tally cannot run this test yet.',
    not_built_yet: 'Tally cannot run this test yet.',
    test_not_in_handover: 'Tally cannot run this test yet.',
    engine_needed: 'Tally cannot run this test yet.',
    /* ancova, additive and cox3 (job wire-three, 5 Dec 2026; the words are listed for Daniel in docs/jobs/wire-three-2026-12-05/NOTES.md) */
    aliased_terms: 'No test was run: something to allow for went with one group only, so a difference between the groups cannot be told from it.',
    covariate_has_no_spread: 'No test was run: every start value is the same, so the start value cannot be allowed for.',
    test_needs_a_start_value: 'No test was run: this test needs a start value for each one.',
    nothing_to_allow_for: 'No test was run: this test needs something to allow for, such as sex, batch or the start value.',
    empty_cell: 'No test was run: a combination of the factors has no values.',
    cell_without_events: 'No test was run: in a combination of the factors no event happened, so its hazard ratio cannot be worked out.',
    too_few_events_per_coefficient: 'No test was run: there are fewer than 5 events for each part of the model, too few for a model with every interaction.',
    monotone_likelihood: 'No test was run: in some combination every event came before, or after, every event of another, so the hazard ratio has no finite value.',
    /* the three-factor models of counts, scores and yes or no (job dead-ends, 5 Dec 2026) */
    all_zero_cell: 'No test was run: in a combination of the factors every count is zero, so its rate ratio cannot be worked out.',
    values_not_counts: 'No test was run: this test needs counts (whole numbers, none below zero), and some values are not.',
    values_not_scores: 'No test was run: some values are not scores.',
    values_not_yes_no: 'No test was run: this test needs answers that are yes or no, and some of yours are not.',
    levels_needed: 'No test was run: the order of the scores, lowest to highest, is not known.',
    value_not_in_levels: 'No test was run: a value is not one of the scores listed.',
    separation: 'No test was run: a combination had only yes or only no answers.',
    theta_at_boundary: 'No test was run: the model could not be fitted to these counts.',
    units_repeated: 'No test was run: some units have more than one row, and this test takes one value for each.',
    /* categories over time and in shared holders (job survival extras, 5 Dec 2026): the same code in two groups is refused, never merged or split by guess */
    subject_in_two_groups: 'No test was run: the same code is given to a unit in two groups. Give each unit its own code (for example A-s1 and B-s1) and run it again.',
    holder_in_two_groups: 'No test was run: the same holder code is given in two groups. Give each holder its own code and run it again.',
    subject_in_two_holders: 'No test was run: a unit is given in two holders. Each unit must stay in one holder.',
    times_not_numbers: 'No test was run: some dates or times are not numbers or dates.',
    time_has_no_variation: 'No test was run: in some group every reading was on the same date, so no change over time can be worked out.',
    test_needs_three_factors: 'No test was run: this test needs three columns to compare and a measurement column.',
    /* crossover3 (job last-routes, 6 Dec 2026): every one, or every holder, had the conditions in the same order */
    condition_confounded_with_period: 'No test was run: the conditions came in the same order every time, so a difference between the conditions cannot be told from a change over the periods. Check the dates or periods in the datasheet; if they are right, next time draw the order by lot for each one, using every order.',
    test_needs_two_factors: 'No test was run: this test needs two columns to compare and a measurement column.',
    /* job stats-g4-s1, 10 Dec 2026: equivalence, average bioequivalence and the washout check (families/equivalence.js; engine tost.mjs, abe.mjs, washout.mjs) */
    no_margins: 'No test was run: enter the lower and upper equivalence margins first.',
    'no-sealed-margin': 'No test was run: enter the lower and upper equivalence margins first.',
    margins_not_numbers: 'No test was run: the equivalence margins must be numbers.',
    margins_not_ordered: 'No test was run: the lower margin must be below the upper margin.',
    margins_exclude_null: 'No test was run: the margins must lie either side of no difference, one below 0 and one above it, or one below 1 and one above it for ratios.',
    ratio_margin_not_positive: 'No test was run: ratio margins must be above zero.',
    log_needs_positive_values: 'No test was run: every value must be above zero to work on log values.',
    'zero-variance': 'No test was run: every value in each group is the same, so there is no spread to work from.',
    bad_limits: 'No test was run: the limits must be one ratio below 1 and one above 1.',
    needs_both_orders: 'No test was run: every {one} had the conditions in the same order, and a crossover needs some {many} with each order.',
    too_few_units: 'No test was run: fewer than 3 {many} have a value under both conditions.',
    not_positive: 'No test was run: every value must be above zero for this test.',
    bad_order: 'No test was run: the order in which each {one} had the conditions could not be read from the periods.',
    /* job stats-g7-s2, 10 Dec 2026: more mixed models (families/mixedmore.js; handover.js g7s2Run) */
    g7s2_time_missing: 'No test was run: choose the column of the visits first.',
    g7s2_bad_pattern: 'No test was run: the covariance pattern is not one Tally knows; choose it again.',
    g7s2_family_missing: 'No test was run: choose the distribution first.',
    g7s2_trials_missing: 'No test was run: choose the column of the number of trials first.',
    g7s2_no_values: 'No test was run: no row has every value this test needs.',
    g7s2_one_group: 'No test was run: this test compares 2 or more groups, and the datasheet has one.',
    g7s2_two_groups: 'No test was run: this model compares exactly 2 groups.',
    g7s2_unit_is_holder: 'No test was run: the holders are the units of this design, and this model takes each {one} as the unit; choose a test that takes the holder as the unit.',
    g7s2_one_reading_each: 'No test was run: each {one} has one reading, so there is nothing to model within a {one}.',
    g7s2_no_slope: 'No test was run: neither the group nor any covariate changes within a {one}, so there is no random slope to fit.',
    g7s2_no_clusters: 'No test was run: each unit has one row, so there is no grouping for a random effect.',
    g7s2_not_counts: 'No test was run: this model takes counts (whole numbers, 0 or more).',
    g7s2_not_trials: 'No test was run: each count of successes must be a whole number from 0 up to its number of trials, and each number of trials a whole number of 1 or more.',
    g7s2_subject_two_groups: 'No test was run: one {one} appears in two groups; each {one} belongs to one group.',
    g7s2_time_repeats: 'No test was run: one {one} has two readings at the same visit.',
    g7s2_too_few_times: 'No test was run: this analysis needs readings at 2 or more visits.',
    g7s2_too_few_subjects: 'No test was run: each group needs at least 2 {many}.',
    g7s2_empty_cell: 'No test was run: one group has no reading at one visit.',
    g7s2_exponential_times: 'No test was run: the spatial exponential pattern needs visits that are numbers, such as days.',
    g7s2_not_converged: 'No test was run: the model did not converge. The model was chosen before the data, so it is not changed to make it fit.',
    g7s2_not_fitted: 'No test was run: the model could not be fitted to these data.',
    g7s2_no_variation: 'No test was run: the values do not vary enough for this analysis.',
    g7s2_separation: 'No test was run: in one group every answer is the same, so its odds cannot be estimated.',
    g7s2_level_all_zero: 'No test was run: every count in one group is zero, so its rate cannot be estimated.',
    g7s2_too_few_units: 'No test was run: this model needs at least 3 units for the random effect.',
    g7s2_unit_one_row: 'No test was run: one unit has a single row; this model needs 2 or more rows from every unit.',
    g7s2_too_large: 'No test was run: the data are too large for this model to be fitted here.',
    g7s2_collinear: 'No test was run: one column of the model follows exactly from the others, or does not vary.',
    g7s2_layout: 'No test was run: the data do not have the layout this analysis needs.',
    g7s2_covariate_varies: 'No test was run: a covariate of this model must have one value for each {one}, taken before the first visit, and one changes from visit to visit.',
    g7s2_rows_within_subject: 'No test was run: the holder is the unit, and one {one} gives several rows; this model takes one level of grouping only.',
  });
  const REASON_GENERAL = 'Tally could not work out a result from these data, so nothing was run.';
  /* a code with its own words, else null */
  function reasonWords(code, tr, s) { return Object.prototype.hasOwnProperty.call(REASON_WORDS, code) ? tr(REASON_WORDS[code], { many: (s && s.many) || tr('units'), one: (s && s.one) || tr('unit') }) : null; }
  /* any code, always a sentence (never the code) */
  function reasonSentence(code, tr, s) { return reasonWords(code, tr, s) || tr(REASON_GENERAL); }
  /* a refusal of the hand-over, or a run with rows it could not count: the words; null when it can be run */
  function stopWords(b, tr, s) {
    if (!b || b.ok !== true) {
      const d = (b && b.detail) || {}, cut = v => String(v).slice(0, 40);
      switch (b && b.reason) {
        case 'values_not_numbers': return tr('Row {r}: "{v}" is not a number.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) });
        /* job stats-g12-s1 (handover.js g12Surv): the column and the value, as typed */
        case 'sv_rows_share_units': return d.column ? tr('No test was run: some {many} have more than one row in {c}. Repeated events of one {one} are not independent, and Tally does not choose one of them for you; give each a single row, for example its first event, and run it again.', { c: cut(d.column), one: (s && s.one) || tr('unit'), many: (s && s.many) || tr('units') }) : reasonWords(b.reason, tr, s);
        case 'sv_time_not_positive': return d.value !== undefined ? tr('No model was fitted: every time must be above zero, and row {r} has {v}. This model works on the log of the time. Correct it, or mark the row as left out.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'sv_time_negative': return d.value !== undefined ? tr('No test was run: every time must be zero or above, and row {r} has {v}. Correct it, or mark the row as left out.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'sv_too_many_groups': return d.groups ? tr('No test was run: there are {k} groups, and this test is checked for up to {m}.', { k: d.groups, m: d.most }) : reasonWords(b.reason, tr, s);
        /* job stats-g12-s2 (handover.js g12Risk): the value, the group and the column, as typed */
        case 'cr_cause_not_present': return d.value !== undefined ? tr('No test was run: "{v}", chosen as the event of interest, does not appear in the status column.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'cr_censored_not_present': return d.value !== undefined ? tr('No test was run: "{v}", chosen as the censored status, does not appear in the status column.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'cr_status_look_alike': return d.a !== undefined ? tr('No test was run: "{a}" and "{b}" look like the same status written two ways. Make them one before running.', { a: cut(d.a), b: cut(d.b) }) : reasonWords(b.reason, tr, s);
        case 'cr_no_events_of_cause': return d.value !== undefined ? tr('No test was run: no {one} had "{v}", the event of interest, so there is nothing to estimate.', { v: cut(d.value), one: (s && s.one) || tr('unit') }) : reasonWords(b.reason, tr, s);
        case 'cr_horizon_beyond': return d.horizon !== undefined ? tr('No test was run: the time {h} you chose is later than {l}, the end of the shortest follow-up of a group. Choose an earlier time or leave it blank.', { h: cut(d.horizon), l: cut(d.last) }) : reasonWords(b.reason, tr, s);
        case 'iv_units_differ': return d.a !== undefined ? tr('No test was run: the two time columns are headed with different units ({a} and {b}). Give both the same unit.', { a: cut(d.a || tr('none')), b: cut(d.b || tr('none')) }) : reasonWords(b.reason, tr, s);
        case 'iv_left_blank': return b.rows && b.rows.length ? tr('No test was run: row {r} has no earlier time (the time last seen alive, or the left end). One already dead at the first check is entered as 0.', { r: b.rows[0] + 1 }) : reasonWords(b.reason, tr, s);
        case 'iv_right_blank': return b.rows && b.rows.length ? tr('No test was run: row {r} has no later time (the time found dead, or the right end) and no reason. Give the time, or the reason "Still alive at the end" or "Lost".', { r: b.rows[0] + 1 }) : reasonWords(b.reason, tr, s);
        case 'iv_not_after': return b.rows && b.rows.length ? tr('No test was run: on row {r} the time found dead ({f}) is not later than the time last seen alive ({a}).', { r: b.rows[0] + 1, f: cut(d.right), a: cut(d.left) }) : reasonWords(b.reason, tr, s);
        case 'iv_right_before_left': return b.rows && b.rows.length ? tr('No test was run: on row {r} the right end ({f}) is before the left end ({a}). An interval cannot end before it starts.', { r: b.rows[0] + 1, f: cut(d.right), a: cut(d.left) }) : reasonWords(b.reason, tr, s);
        /* job stats-g9-s1 (handover.js g9Panel, g9Iv, g9Propensity): the column, the value and the counts, as typed */
        case 'g9_column_gone': return d.column ? tr('No test was run: the column "{c}" you chose is no longer in the datasheet. Choose the columns again.', { c: cut(d.column) }) : reasonWords(b.reason, tr, s);
        case 'g9_too_many': return d.most ? tr('No test was run: {k} columns are chosen, and this test is checked for up to {m}.', { k: d.chosen, m: d.most }) : reasonWords(b.reason, tr, s);
        case 'g9_rows_share_unit': return d.column ? tr('No test was run: some {many} have more than one row in {c}. The rows of one {one} are not independent, and Tally does not choose one of them or average them for you; give each a single row and run it again.', { c: cut(d.column), one: (s && s.one) || tr('unit'), many: (s && s.many) || tr('units') }) : reasonWords(b.reason, tr, s);
        case 'pan_duplicate_unit_time': return b.rows && b.rows.length && d.unit !== undefined ? tr('No test was run: row {r} repeats the unit "{u}" at the time "{t}". Each unit needs one row for each time.', { r: b.rows[0] + 1, u: cut(d.unit), t: cut(d.time) }) : reasonWords(b.reason, tr, s);
        case 'pan_units_do_not_repeat': return d.column ? tr('No test was run: no unit in {c} has more than one row. This test follows each unit over time, so each needs rows from several times.', { c: cut(d.column) }) : reasonWords(b.reason, tr, s);
        case 'tsls_under_identified': return d.instruments !== undefined ? tr('No test was run: there are {i} instruments for {e} variables to instrument. Each such variable needs an instrument of its own.', { i: d.instruments, e: d.endogenous }) : reasonWords(b.reason, tr, s);
        case 'ps_treatment_levels': return d.levels !== undefined ? tr('No test was run: {c} has {k} different values after the rows left out; the treatment column must have exactly 2.', { c: cut(d.column), k: d.levels }) : reasonWords(b.reason, tr, s);
        case 'ps_treated_not_present': return d.value !== undefined ? tr('No test was run: "{v}", chosen as the treated group, does not appear in the treatment column.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        /* job stats-g11-s1 (handover.js g11*): the row, the line and the value, as typed */
        case 'g11_typed_row': return d.line !== undefined ? tr('No test was run: typed line {l} needs {k} items separated by commas, and each must be a number.', { l: d.line, k: d.items }) : reasonWords(b.reason, tr, s);
        case 'g11_too_many_rows': return d.most ? tr('No test was run: there are more than {m} rows, which this test is checked for.', { m: d.most }) : reasonWords(b.reason, tr, s);
        case 'g11_out_of_range': return d.value !== undefined ? (d.line !== undefined ? tr('No test was run: typed line {l} holds "{v}", which is outside the size this test allows.', { l: d.line, v: cut(d.value) }) : tr('No test was run: row {r} holds "{v}", which is outside the size this test allows.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) })) : reasonWords(b.reason, tr, s);
        case 'od_decimal_comma': return d.line !== undefined ? tr('No test was run: typed line {l} looks like a number with a decimal comma. Use a point for decimals; to name a sample with a number, separate the name and the reading with a semicolon or a tab.', { l: d.line }) : reasonWords(b.reason, tr, s);
        case 'g11_not_whole': return d.value !== undefined ? (d.line !== undefined ? tr('No test was run: typed line {l} holds "{v}", which must be a whole number of the size this test allows.', { l: d.line, v: cut(d.value) }) : tr('No test was run: row {r} holds "{v}", which must be a whole number of the size this test allows.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) })) : reasonWords(b.reason, tr, s);
        case 'cf_count_form': return d.value !== undefined ? (d.line !== undefined ? tr('No test was run: typed line {l} holds the count "{v}"; a colony count is a whole number, or TNTC for too many to count.', { l: d.line, v: cut(d.value) }) : tr('No test was run: row {r} holds the count "{v}"; a colony count is a whole number, or TNTC for too many to count.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) })) : reasonWords(b.reason, tr, s);
        case 'cf_dilution_above_one': return d.value !== undefined ? (d.line !== undefined ? tr('No test was run: typed line {l} holds the dilution "{v}", which is above 1. A dilution is the fraction of the sample in the liquid plated: write 1 in 1000 as 0.001 or 1/1000.', { l: d.line, v: cut(d.value) }) : tr('No test was run: row {r} holds the dilution "{v}", which is above 1. A dilution is the fraction of the sample in the liquid plated: write 1 in 1000 as 0.001 or 1/1000.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) })) : reasonWords(b.reason, tr, s);
        case 'mp_positive_above_tubes': return d.tubes !== undefined ? tr('No test was run: row {r} has {p} positive tubes out of {t}.', { r: (b.rows[0] || 0) + 1, p: d.positive, t: d.tubes }) : reasonWords(b.reason, tr, s);
        /* job stats-g11-s2 (handover.js g11b*): the row or line, the value and the name, as typed */
        case 'g11b_decimal_comma': return d.line !== undefined ? tr('No test was run: typed line {l} has a comma between two digits, which may be a decimal comma. Use a point for decimals, and put a space after each comma that separates items, or use tabs or semicolons.', { l: d.line }) : reasonWords(b.reason, tr, s);
        case 'pl_grid_shape': return d.line !== undefined ? tr('No test was run: typed line {l} of the plate does not have {k} items, as the first line has.', { l: d.line, k: d.items }) : reasonWords(b.reason, tr, s);
        case 'pl_grid_item': return d.line !== undefined ? tr('No test was run: typed line {l} of the plate holds "{v}", which is not a number. Write NA, or leave the item empty between tabs, for an empty well.', { l: d.line, v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'pl_range_form': case 'pl_range_outside': case 'pl_role_twice': return d.value !== undefined ? tr(b.reason === 'pl_range_form' ? 'No test was run: "{v}" is not a well or a block of wells, such as A1 or A1:H1.' : b.reason === 'pl_range_outside' ? 'No test was run: "{v}" lies outside the plate typed.' : 'No test was run: the well {v} is given two roles.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'pl_well_form': case 'pl_role_unknown': case 'pl_well_outside': case 'pl_well_repeated': return d.value !== undefined ? tr(b.reason === 'pl_well_form' ? 'No test was run: row {r} holds "{v}", which is not a well name such as A1 or H12.' : b.reason === 'pl_role_unknown' ? 'No test was run: row {r} has the role "{v}", which has no meaning chosen. Say what it is, or mark the row as left out.' : b.reason === 'pl_well_outside' ? 'No test was run: row {r} holds the well "{v}", which is outside the plate size chosen.' : 'No test was run: row {r} holds the well "{v}", which is already given for this plate.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'pl_role_label_twice': return d.value !== undefined ? tr('No test was run: the word "{v}" of the role column is given two meanings.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'pl_controls_few': return d.positive !== undefined ? tr('No test was run: Z′ needs at least 3 positive and 3 negative control wells with a value, and there are {p} positive and {n}.', { p: d.positive, n: d.negative }) : reasonWords(b.reason, tr, s);
        case 'bs_plate_small': return d.plate ? tr('No test was run: plate "{p}" needs scored wells in at least 3 rows and 3 columns.', { p: cut(d.plate) }) : reasonWords(b.reason, tr, s);
        case 'bs_too_empty': return d.empty !== undefined ? (d.plate ? tr('No test was run: plate "{p}" has {e} wells with no value out of {k}, more than 1 in 5, so its row and column effects could not be told from the gaps.', { p: cut(d.plate), e: d.empty, k: d.of }) : tr('No test was run: the plate has {e} wells with no value out of {k}, more than 1 in 5, so its row and column effects could not be told from the gaps.', { e: d.empty, k: d.of })) : reasonWords(b.reason, tr, s);
        case 'qe_amount_not_positive': case 'qe_cq_range': return d.value !== undefined ? tr(b.reason === 'qe_cq_range' ? 'No test was run: {at} holds the Cq "{v}". A Cq is a number above 0 and at most 100; write Undetermined for a well with no Cq (it is left out, never counted as 0).' : 'No test was run: {at} holds the amount "{v}". An amount of template must be above zero; if the column holds logs, choose that.', { at: d.line !== undefined ? tr('typed line {l}', { l: d.line }) : tr('row {r}', { r: (b.rows[0] || 0) + 1 }), v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'qe_dilutions_few': return d.levels !== undefined ? tr('No test was run: a line needs a Cq at 3 different amounts at least, and there are {k}.', { k: d.levels }) : reasonWords(b.reason, tr, s);
        case 'qn_eff_range': return d.value !== undefined ? tr('No test was run: {at} holds the efficiency "{v}". Type it in per cent, between 50 and 200 (98 for 98%).', { at: d.line !== undefined ? tr('typed line {l}', { l: d.line }) : tr('row {r}', { r: (b.rows[0] || 0) + 1 }), v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'qn_target_is_reference': case 'qn_eff_twice': case 'qn_eff_missing_gene': case 'qn_gene_not_present': case 'qn_control_not_present': return d.value !== undefined ? tr({ qn_target_is_reference: 'No test was run: "{v}" is chosen as the gene to be compared and as a reference gene.', qn_eff_twice: 'No test was run: an efficiency is typed twice for "{v}".', qn_eff_missing_gene: 'No test was run: an efficiency is needed for "{v}", which is used.', qn_gene_not_present: 'No test was run: the gene "{v}" does not appear in the gene column.', qn_control_not_present: 'No test was run: the group "{v}", chosen as the calibrator, does not appear in the group column.' }[b.reason], { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'qn_sample_two_groups': return d.sample !== undefined ? tr('No test was run: the sample "{s}" is in two groups, "{a}" and "{b}". Each sample belongs to one group here.', { s: cut(d.sample), a: cut(d.a), b: cut(d.b) }) : reasonWords(b.reason, tr, s);
        case 'qn_sample_gene_missing': return d.sample !== undefined ? tr('No test was run: the sample "{s}" has no Cq for the gene "{v}", so its quantity cannot be worked out. A gene that was not detected is not set to a late cycle.', { s: cut(d.sample), v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'qn_too_many_groups': return d.most ? tr('No test was run: there are more than {m} groups, which this test is checked for.', { m: d.most }) : reasonWords(b.reason, tr, s);
        /* job stats-g9-s2 (handover.js g9b*): the value or the number, as chosen */
        case 'ix_event_not_present': case 'ix_xref_not_present': case 'ix_groupref_not_present': return d.value !== undefined ? tr({ ix_event_not_present: 'No test was run: "{v}", chosen as the event, does not appear in the outcome column.', ix_xref_not_present: 'No test was run: "{v}", chosen as the reference group, does not appear in its column.', ix_groupref_not_present: 'No test was run: "{v}", chosen as the group the others are compared with, does not appear in its column.' }[b.reason], { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'ix_outcome_levels': case 'ix_x_levels': case 'ix_group_levels': return d.levels !== undefined ? tr(b.reason === 'ix_group_levels' ? 'No test was run: {c} has {k} different values; the effect needs at least 2 groups.' : 'No test was run: {c} has {k} different values; this test needs exactly 2.', { c: cut(d.column), k: d.levels }) : reasonWords(b.reason, tr, s);
        case 'g9b_at_form': return d.value !== undefined ? tr('No test was run: "{v}" is not a number. Type the values to work the effect out at as numbers, separated by commas or spaces.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'md_mediators_count': return d.chosen !== undefined ? tr({ mediation: 'No test was run: choose exactly 1 mediator for this test ({k} chosen).', mediation_parallel: 'No test was run: choose 2 to 10 mediators for this test ({k} chosen).', mediation_serial: 'No test was run: choose exactly 2 mediators for this test, in causal order ({k} chosen).', moderated_mediation: 'No test was run: choose 1 to 10 mediators for this test ({k} chosen).', moderated_mediation_second: 'No test was run: choose 1 to 10 mediators for this test ({k} chosen).' }[d.id] || 'No test was run: the number of mediators chosen does not fit this test ({k} chosen).', { k: d.chosen }) : reasonWords(b.reason, tr, s);
        case 'cj_baseline_level': return d.value !== undefined ? tr('No test was run: "{v}", chosen as the baseline of {c}, does not appear in its column.', { v: cut(d.value), c: cut(d.column) }) : reasonWords(b.reason, tr, s);
        /* job stats-g10-s1 (handover.js g10bFamily): the number typed */
        case 'rc_typed_number': return d.what ? tr('No test was run: the {w} you typed is missing or not a positive number.', { w: cut(d.what) }) : reasonWords(b.reason, tr, s);
        case 'rc_pair_needed': return d.what ? tr('No test was run: type both the {w}, or neither.', { w: cut(d.what) }) : reasonWords(b.reason, tr, s);
        /* job stats-g11-s3 (handover.js g11c*): the row and the value, as given */
        case 'pn_role_unknown': return d.value !== undefined ? tr('No test was run: row {r} has the role "{v}", which has no meaning chosen. Say what it is, or mark the row as left out.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'pn_role_label_twice': return d.value !== undefined ? tr('No test was run: the word "{v}" of the role column is given two meanings.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'pn_control_missing': return d.plate !== undefined ? tr('No test was run: plate "{p}" has no control wells, so its 100% signal is not known.', { p: cut(d.plate) }) : reasonWords(b.reason, tr, s);
        case 'sc_x_negative': return d.value !== undefined ? tr('No test was run: {at} holds the concentration "{v}". A concentration cannot be below 0.', { at: d.line !== undefined ? tr('typed line {l}', { l: d.line }) : tr('row {r}', { r: (b.rows[0] || 0) + 1 }), v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'cv_x_repeated': return d.value !== undefined ? tr('No test was run: the x value {v} is given twice. Smoothing and slopes need one point at each x.', { v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'cv_sem_negative': return d.value !== undefined ? tr('No test was run: row {r} holds the standard error "{v}", which cannot be below 0.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        /* job stats-g13-s2 (handover.js g13Diag): the outcome's own words */
        case 'dx_positive_not_present': return d.level ? tr('No test was run: "{v}", chosen as the condition, does not appear in the outcome column.', { v: cut(d.level) }) : reasonWords(b.reason, tr, s);
        case 'dx_outcome_levels': return d.levels ? tr('No test was run: the outcome has {k} different values; these tests need exactly 2.', { k: d.levels }) : reasonWords(b.reason, tr, s);
        case 'dx_one_class': return d.level ? tr('No test was run: every row has the outcome "{v}", so there is nothing to tell apart; both outcomes are needed.', { v: cut(d.level) }) : reasonWords(b.reason, tr, s);
        case 'dx_rows_share_units': return d.column ? tr('No test was run: some {many} have more than one row in {c}. The rows of one {one} are not independent, so give each a single row and run it again.', { c: cut(d.column), one: (s && s.one) || tr('unit'), many: (s && s.many) || tr('units') }) : reasonWords(b.reason, tr, s);
        /* job stats-g13-s1 (handover.js g13Rate): the row and the value, as typed */
        case 'reri_covariate_one_value': return tr('No test was run: {c} has the same value in every row, so there is nothing to adjust for; leave it out.', { c: cut(d.column) });
        case 'reri_covariate_few_values': return tr('No test was run: {c} holds only {k} different whole numbers, which the model would read as a straight line; turn it into yes-or-no columns, one per value, or leave it out.', { c: cut(d.column), k: d.distinct });
        case 'rate_count_not_whole': return tr('No test was run: row {r} holds "{v}", and each count must be a whole number of 0 or more.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) });
        case 'rate_amount_not_positive': return tr('No test was run: row {r} holds "{v}", and each amount observed must be a number above 0.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) });
        /* job stats-g5-s3: the row of a hypothesis named, by its name when the sheet gives one (handover.js g5s3PRun) */
        case 'pv_missing': { const v = { r: (Number(d.row) || 0) + 1, n: cut(d.name || '') };
          return d.name ? tr('No test was run: row {r} ({n}) has no P value, and every hypothesis needs one.', v) : tr('No test was run: row {r} has no P value, and every hypothesis needs one.', v); }
        case 'pv_not_number': case 'pv_outside_0_1': { const v = { r: (b.rows[0] || 0) + 1, n: cut(d.name || ''), v: cut(d.value) };
          return d.name ? tr('No test was run: row {r} ({n}) holds "{v}", and a P value must be a number from 0 to 1.', v) : tr('No test was run: row {r} holds "{v}", and a P value must be a number from 0 to 1.', v); }
        /* job stats-g7-s2: the column named (handover.js g7s2Run) */
        case 'g7s2_covariate_varies': if (d.column) return tr('No test was run: {c} changes from visit to visit within one {one}, and this model takes only covariates measured once, before the first visit. Leave {c} out of the covariates, or choose the mixed model with random slopes.', { c: cut(d.column), one: (s && s.one) || tr('unit') }); return reasonWords(b.reason, tr, s);
        case 'g7s2_rows_within_subject': if (d.column) return tr('No test was run: {h} is the unit, and one {one} gives several rows; this model takes one level of grouping only. Average each {one} first, or take the {one} as the unit.', { h: cut(d.column), one: (s && s.one) || tr('unit') }); return reasonWords(b.reason, tr, s);
        case 'names_differ_only_in_case': return tr('"{a}" and "{b}" differ only in capital letters.', { a: cut(d.names[0]), b: cut(d.names[1]) });
        case 'order_not_the_groups': case 'control_not_a_group': return tr('The treatment groups in the datasheet are not the treatment groups of your plan.');
        /* the chi-square goodness-of-fit test: a kind in the file without an expected part (handover.js, o.levels) */
        case 'value_not_paired': return tr('Row {r}: "{v}" has no expected part.', { r: (b.rows[0] || 0) + 1, v: cut(d.value) });
        /* a score typed as words: a word that is not one of the column's words in order (handover.js scoreNum) */
        /* icluster (handover.js intervalTimes; tally/QUESTIONS.md, 6 Dec 2026) */
        case 'last_seen_alive_blank': return tr('Row {r}: the day last seen alive is empty. One already dead at the first check is entered as 0, the start.', { r: (b.rows[0] || 0) + 1 });
        case 'found_dead_blank': return tr('Row {r}: the day found dead is empty and has no reason. Give the day, or the reason "Still alive at the end" or "Lost".', { r: (b.rows[0] || 0) + 1 });
        case 'found_dead_not_after_seen_alive': return tr('Row {r}: the day found dead ({f}) is not later than the day last seen alive ({a}).', { r: (b.rows[0] || 0) + 1, f: cut(d.found), a: cut(d.seen) });
        case 'value_not_a_level': return tr('Row {r}: "{v}" is not one of the words of {c} in order.', { r: (b.rows[0] || 0) + 1, v: cut(d.value), c: cut(d.column) });
        /* coxinteraction (job last-routes, 6 Dec 2026): the line's column, with the line against one or several controls */
        case 'design_not_mapped':
          if (d.what === 'which_level_is_the_line') return tr('{c} has {n} kinds, and Tally cannot tell which one is the line and which are its controls. Give the line and its controls by name in the questions, the line last, and run it again.', { c: cut(d.column), n: Number(d.found) || 0 });
          if (d.what === 'two_levels_needed') return tr('{c} has {n} kinds, which is not the line and the number of controls in your plan. Make the kinds in {c} the line and its controls only, or change the number of controls in the questions, and run it again.', { c: cut(d.column), n: Number(d.found) || 0 });
          return tr('The datasheet and your plan do not fit together, so nothing was run.');
        /* a share of yes per holder (handover.js shareCheck; job dead-paths-e2, two science checks, 6 Dec 2026): what to change, and the model that needs none of it */
        case 'holder_share_too_few': return tr('No test was run: holder {h}{c} has {n} analysed, and a share per holder needs at least 2 in each. Put at least 2 in every holder, or leave that holder out with its reason; a model of every one with the holder as the cluster, which takes holders of any size, is the alternative.', { h: cut(d.holder), c: d.condition ? ' (' + cut(d.condition) + ')' : '', n: Number(d.n) || 0 });
        case 'holder_sizes_differ': return tr('No test was run: the holders hold from {lo} to {hi} analysed, more than twice as many in one as in another, so their shares are not equally exact. Keep holder sizes within twice each other, or use a model of every one with the holder as the cluster, which allows for unequal sizes.', { lo: Number(d.min) || 0, hi: Number(d.max) || 0 });
        case 'holder_share_0_or_1': return tr('No test was run: in holder {h}{c} {k} of {n} had a yes, a share of {s}, and a test of shares is not fair with a share of 0 or 1. A model of every one with the holder as the cluster is needed for these data.', { h: cut(d.holder), c: d.condition ? ' (' + cut(d.condition) + ')' : '', k: Number(d.yes) || 0, n: Number(d.n) || 0, s: d.yes ? '1' : '0' });
        /* gcmh given in turn (handover.js gcmhInTurn, job dead-paths-3a) */
        case 'unit_missing_condition': return tr((Number(d.count) || 1) === 1 ? '{u} has no value under {c}; each one needs a value under every condition.' : '{n} lack a value under one or more conditions ({u}); each one needs a value under every condition.',
          { u: (Array.isArray(d.units) ? d.units : []).map(cut).join(', '), c: (Array.isArray(d.conditions) ? d.conditions : []).map(cut).join(', '), n: Number(d.count) || 0 });
        case 'unit_condition_repeated': return tr((Number(d.count) || 1) === 1 ? '{u} has two rows under one condition; each one needs one value under each condition.' : '{n} have two rows under one condition ({u}); each one needs one value under each condition.',
          { u: (Array.isArray(d.units) ? d.units : []).map(cut).join(', '), n: Number(d.count) || 0 });
        case 'levels_not_the_expected': return tr('Each kind needs one expected part.');
        case 'parts_differ_from_sealed_plan': return tr('The expected parts are not those of your sealed plan, so nothing was run.');
        /* the summary numbers typed for the tests from summary statistics (handover.js summaryCheck; job stats-g2-s2) */
        case 'summary_name_missing': return tr('No test was run: row {r} of the summary numbers has no group name.', { r: Number(d.row) || 1 });
        case 'summary_names_repeat': return tr('No test was run: two groups are called "{g}"; each group needs a name of its own.', { g: cut(d.group) });
        case 'summary_mean_missing': return tr('No test was run: the mean of "{g}" is missing or is not a number.', { g: cut(d.group) });
        case 'summary_sd_missing': return tr('No test was run: the SD of "{g}" is missing or is not a number.', { g: cut(d.group) });
        case 'negative_sd': return d.group !== undefined ? tr('No test was run: the SD of "{g}" is below zero, and an SD cannot be.', { g: cut(d.group) }) : reasonWords(b.reason, tr, s);
        case 'n_not_whole_number': return d.group !== undefined ? tr('No test was run: the n of "{g}" must be a whole number of 1 or more.', { g: cut(d.group) }) : reasonWords(b.reason, tr, s);
        /* designed experiments (handover.js doeFamily; job stats-g3-s2): the factor named */
        case 'doe_not_two_levels': return tr('No test was run: {c} has {n} settings, and each factor of a two-level design needs exactly 2.', { c: cut(d.column), n: Number(d.levels) || 0 });
        case 'doe_levels_not_numbers': return tr('No test was run: "{v}" in {c} is not a number, and the settings of a response surface must be numbers.', { c: cut(d.column), v: cut(d.value) });
        case 'doe_surface_levels': return tr('No test was run: {c} has {n} settings, and this model needs at least {m}.', { c: cut(d.column), n: Number(d.levels) || 0, m: Number(d.needed) || 3 });
        case 'doe_too_many_factors': return tr('No test was run: {n} factors were chosen, and this analysis takes at most {m}.', { n: Number(d.factors) || 0, m: Number(d.most) || 0 });
        /* a family of P values (handover.js padjRun; job stats-g5-s1): the row named, by its name when the sheet gives one */
        case 'padj_not_number': case 'padj_outside_0_1': {
          const r = (b.rows[0] || 0) + 1, v = { r, n: cut(d.name || ''), v: cut(d.value) };
          if (b.reason === 'padj_not_number') return d.name ? tr('No test was run: row {r} ({n}) holds "{v}", which is not a number; type each P value as a number from 0 to 1.', v) : tr('No test was run: row {r} holds "{v}", which is not a number; type each P value as a number from 0 to 1.', v);
          return d.name ? tr('No test was run: row {r} ({n}) holds {v}, and a P value must be from 0 to 1.', v) : tr('No test was run: row {r} holds {v}, and a P value must be from 0 to 1.', v);
        }
        /* job stats-g7-s1 rulings: the holder models with the unit above the holder or the start, the unit named (handover.js g7Run) */
        case 'g7_unit_above_holder': if (d.column) { const u = cut(String(d.column).replace(/\s*\([^)]*\)\s*$/, '')).toLowerCase();
          return tr('No test was run: in your design each {u} is the unit, and this model would count each holder as a unit; use the cluster summary, which takes one mean for each {u}.', { u }); } break;
        /* G7-S1 fix round 1: several rows of one subject, each subject its own unit; the subject column named (handover.js g7Run) */
        case 'g7_readings_repeat': if (d.column) { const u = cut(String(d.column).replace(/\s*\([^)]*\)\s*$/, '')).toLowerCase();
          return tr('No test was run: each {u} has several rows here, and this model would count every reading as independent; use the cluster summary, which takes one mean for each {u}, or a model of the change over time.', { u }); } break;
        case 'padj_group_column': return tr('No test was run: a list of P values has no group column, and {c} is marked as one.', { c: cut(d.column) });
        case 'padj_too_few': return tr('No test was run: adjusting needs at least 2 P values, and the column has {n}.', { n: Number(d.tests) || 0 });
        case 'padj_sequence_no_start': { const v = { r: (Number(d.row) || 0) + 1, n: cut(d.name || '') };
          return d.name ? tr('No test was run: the fixed sequence starts at row {r} ({n}), which has no P value, so no test in it can be tested.', v) : tr('No test was run: the fixed sequence starts at row {r}, which has no P value, so no test in it can be tested.', v); }
        case 'padj_too_many': return tr('No test was run: there are {n} P values, and this method takes at most {m}.', { n: Number(d.tests) || 0, m: Number(d.most) || 0 });
        /* job stats-g8-s1 (handover.js modelFamily): the column or row named */
        case 'model_negative': return tr('No test was run: row {r} of {c} holds {v}, and a Tweedie model needs an outcome of 0 or above.', { r: (b.rows[0] || 0) + 1, c: cut(d.column), v: cut(d.value) });
        case 'model_one_level': return tr('No test was run: {c} has one category, and a predictor of categories needs at least 2.', { c: cut(d.column) });
        case 'model_too_many_levels': return tr('No test was run: {c} has {n} categories, and a predictor takes at most {m}.', { c: cut(d.column), n: Number(d.levels) || 0, m: Number(d.most) || 0 });
        case 'model_rows_share_unit': return tr('No test was run: some rows share one {c}, and this test takes one row for each.', { c: cut(d.column) });
        case 'model_too_many': return tr('No test was run: {n} columns were chosen, and this model takes at most {m}.', { n: Number(d.chosen) || 0, m: Number(d.most) || 0 });
        case 'doe_too_few_runs': return tr('No test was run: there are {n} runs, and this analysis needs at least 4.', { n: Number(d.runs) || 0 });
        /* mixtures, robust parameter design and optimal designs (handover.js mixFamily, freeRun; job stats-g3-s3): the column or row named */
        case 'mix_components_missing': return tr('No test was run: {n} of at least 2 component columns are chosen.', { n: Number(d.chosen) || 0 });
        case 'mix_too_many': return tr('No test was run: {n} columns were chosen, and this analysis takes at most {m}.', { n: Number(d.factors) || 0, m: Number(d.most) || 0 });
        case 'mix_not_numbers': return tr('No test was run: "{v}" in {c} is not a number.', { c: cut(d.column), v: cut(d.value) });
        case 'mix_negative': return tr('No test was run: "{v}" in {c} is below zero, and a proportion cannot be.', { c: cut(d.column), v: cut(d.value) });
        case 'mix_not_proportions': return d.mixed ? tr('No test was run: some rows are percentages and others proportions (row {r} adds up to {s}); use one scale.', { r: (b.rows[0] || 0) + 1, s: cut(d.sum) })
          : tr('No test was run: the components of row {r} add up to {s}, not to {t}.', { r: (b.rows[0] || 0) + 1, s: cut(d.sum), t: d.target === 100 ? 100 : 1 });
        case 'mix_too_few_runs': return tr('No test was run: there are {n} runs, and this model needs at least {m}.', { n: Number(d.runs) || 0, m: Number(d.needed) || 0 });
        case 'rpd_responses_missing': return tr('No test was run: {n} result columns are chosen, and each run needs at least 2.', { n: Number(d.chosen) || 0 });
        case 'rpd_levels_not_numbers': return tr('No test was run: "{v}" in {c} is not a number, and the settings of each factor must be numbers.', { c: cut(d.column), v: cut(d.value) });
        case 'rpd_too_few_runs': return tr('No test was run: there are {n} runs, and this many factors need at least {m}.', { n: Number(d.runs) || 0, m: Number(d.needed) || 0 });
        case 'opt_levels_not_numbers': return tr('No design was made: "{v}" in {c} is not a number.', { c: cut(d.column), v: cut(d.value) });
        case 'mxd_too_many': return tr('No design was made: this design has {n} runs, and a design takes at most {m}. Choose fewer components or a lower degree.', { n: Number(d.runs) || 0, m: Number(d.most) || 0 });
        case 'xv_components_bad': return d.lines ? tr('No design was made: {n} lines were typed, and a design takes from 2 to 12 components, one line for each.', { n: Number(d.lines) || 0 }) : reasonWords(b.reason, tr, s);
        case 'xv_line_bad': return tr('No design was made: line {r} needs a name, a lowest proportion and a highest proportion.', { r: Number(d.line) || 0 });
        case 'xv_bounds_not_numbers': return tr('No design was made: the lowest and highest proportions of line {r} must be numbers.', { r: Number(d.line) || 0 });
        case 'xv_bounds_not_proportions': return tr('No design was made: the proportions of line {r} must be from 0 to 1.', { r: Number(d.line) || 0 });
        case 'xv_faces_bad': return tr('No design was made: the faces to add must be a whole number from 0 to {m}.', { m: Number(d.most) || 0 });
        case 'mxp_process_not_numbers': return d.column !== undefined ? tr('No design was made: "{v}" in {c} is not a number, and the settings of a process variable must be numbers.', { c: cut(d.column), v: cut(d.value) }) : reasonWords(b.reason, tr, s);
        case 'mxpf_process_not_numbers': return tr('No test was run: "{v}" in {c} is not a number, and the settings of a process variable must be numbers.', { c: cut(d.column), v: cut(d.value) });
        case 'dyn_signals_count': return tr('No test was run: {n} signal levels were given, and there are {m} result columns.', { n: Number(d.given) || 0, m: Number(d.needed) || 0 });
        case 'dyn_too_few_runs': return tr('No test was run: there are {n} complete runs, and at least 2 are needed.', { n: Number(d.runs) || 0 });
        case 'opt_one_level': return tr('No design was made: {c} has one setting, and each factor needs at least 2.', { c: cut(d.column) });
        case 'opt_too_few_runs': return tr('No design was made: {n} runs were asked for, and this model needs at least {m}.', { n: Number(d.runs) || 0, m: Number(d.needed) || 0 });
        /* job stats-g3-s5 (handover.js tukeyFamily, audpsFamily, dispersionFamily, conjointFamily): the cell, unit or column named */
        case 'tukey_cell_repeats': return tr('No test was run: {r} with {g} has more than one value, and this test takes one; with repeats, a two-way ANOVA with the interaction tests it directly.', { r: cut(d.row), g: cut(d.group) });
        case 'tukey_cell_missing': return tr('No test was run: {r} with {g} has no value, and this test needs one in every combination.', { r: cut(d.row), g: cut(d.group) });
        case 'tukey_one_level': return tr('No test was run: {c} has one level, and the second factor needs at least 2.', { c: cut(d.column) });
        case 'audpc_time_repeats': return tr('No test was run: {u} has two readings at time {t}.', { u: cut(d.unit), t: cut(d.time) });
        case 'audpc_times_differ': return tr('No test was run: {u} was not read at the same times as {f}; every unit must be read at the same times.', { u: cut(d.unit), f: cut(d.first) });
        case 'disp_some_repeated': return tr('No test was run: {k} of the {n} runs are repeated and the others are not; repeat every run, or none.', { k: Number(d.repeated) || 0, n: Number(d.runs) || 0 });
        case 'disp_too_few_runs': return tr('No test was run: there are {n} runs, and these factors need at least {m} with no repeats.', { n: Number(d.runs) || 0, m: Number(d.needed) || 0 });
        case 'cj_attributes_missing': return tr('No test was run: choose at least 1 attribute column.');
        case 'cj_too_many': return tr('No test was run: {n} attribute columns were chosen, and this analysis takes at most {m}.', { n: Number(d.factors) || 0, m: Number(d.most) || 0 });
        case 'summary_n_below_2': return tr('No test was run: "{g}" has an n of 1, and each group needs at least 2.', { g: cut(d.group) });
        case 'fewer_than_2_units_per_group': return tr(TOO_FEW, { g: cut(d.group), n: Number(d.units) || 0 });
        case 'label_missing': if (b.detail === 'holder' || b.detail === 'together') return tr(b.detail === 'holder' ? SHARED_NO_COLUMN : SHARED_NOT_ASKED);
        // falls through
        case 'labels_and_choice_disagree': if (d.missing === 'holder') return tr('Your plan counts cages, and the datasheet does not say which cage each value came from.');
        // falls through
        default: return reasonWords(b && b.reason, tr, s) || tr('The datasheet and your plan do not fit together, so nothing was run.');
      }
    }
    return leftWords(b, tr);
  }
  /* The engine gave no result for the test (primary result not ok): the words, for the Result page (result.js run) and the
     report (report-page.js compute) alike. Too few complete units once those with a missing value are left out (repeated
     measures, results-r-1 round 3): how many have a value under every condition, and how many were left out.
     b: the hand-over's run; x: the adapter's answer; s: { one, many } the subjects' words; tr, trn: the page's own. */
  function noResultWords(b, x, s, tr, trn) {
    const pr = x && x.ok && x.primary ? x.primary.result : null;
    if (pr && pr.ok === false && pr.reason === 'fewer_than_3_units') {
      const n = Number(b && b.unit && b.unit.n) || 0, k = Number(b && b.unit && b.unit.leftMissing) || 0;
      const lead = tr('No test was run: only {n} {many} have a value under every condition, and this test needs at least 3.', { n, many: n === 1 ? s.one : s.many });
      return lead + (k ? ' ' + trn(k, '1 {one} was left out for a missing value.', '{n} {many} were left out for a missing value.', { one: s.one, many: s.many }) : '');
    }
    /* groups over time (mixedanova) with fewer units than the occasions need (N - g < k - 1): the engine's counts, after those
       with a missing value are left out (job mixed-route fix, 30 Nov 2026) */
    if (pr && pr.ok === false && pr.reason === 'too_few_units_for_occasions' && pr.counts) {
      const c = pr.counts, n = Number(c.units) || 0, k = Math.max(Number(b && b.unit && b.unit.leftMissing) || 0, Number(c.leftOut && c.leftOut.units) || 0);
      const lead = tr('No test was run: with {n} {many} in {g} groups, Tally cannot test the change over {k} occasions, which needs at least {need} {many}.',
        { n, many: s.many, g: Number(c.groups) || 0, k: Number(c.occasions) || 0, need: Number(c.unitsNeeded) || 0 });
      return lead + (k ? ' ' + trn(k, '1 {one} was left out for a missing value.', '{n} {many} were left out for a missing value.', { one: s.one, many: s.many }) : '');
    }
    /* repeated measures (rmanova) with fewer complete units than conditions (n < k): no epsilon, as R (job mixed-route fix 2) */
    if (pr && pr.ok === false && pr.reason === 'too_few_units_for_conditions' && pr.counts) {
      const c = pr.counts, n = Number(c.total) || 0, k = Number(b && b.unit && b.unit.leftMissing) || 0;
      const lead = tr('No test was run: with {n} {many}, Tally cannot test the change over {k} conditions, which needs at least {need} {many}.',
        { n, many: n === 1 ? s.one : s.many, k: Number(c.conditions) || 0, need: Number(c.unitsNeeded) || 0 });
      return lead + (k ? ' ' + trn(k, '1 {one} was left out for a missing value.', '{n} {many} were left out for a missing value.', { one: s.one, many: s.many }) : '');
    }
    /* one condition or occasion follows exactly from the others (rmanova, mixedanova): the covariance is singular, R gives NA */
    if (pr && pr.ok === false && pr.reason === 'covariance_singular')
      return pr.analysis === 'box_m' ? tr('No test was run: some measurements follow exactly, or almost exactly, from the others, so a covariance matrix cannot be worked out.') : pr.analysis === 'mixed_anova' ? tr('No test was run: the readings at one occasion follow exactly, or almost exactly, from the others, so the change over occasions cannot be tested.')
        : tr('No test was run: the readings under one condition follow exactly, or almost exactly, from the others, so the change between conditions cannot be tested.');
    /* the averaging check before a cluster summary (job stats-g7-s1; engine unit_averaging_check, 7.17): how many units hold more than one group, of how many */
    if (pr && pr.ok === false && pr.reason === 'g7_averaging_across_groups' && pr.summary && Number(pr.unitsWithSeveralGroups) > 0) {
      /* the id column is the cluster (rule 1 level 'one'): the units are subjects measured under several groups, so a test within each one is the way on (G7-S1 rulings) */
      if (b && b.unit && b.unit.level === 'one')
        return tr('No test was run: {k} of the {n} {many} were measured in more than one group, so averaging each one’s rows would mix the groups; use a paired or repeated-measures test, which compares the groups within each {one}.',
          { k: Number(pr.unitsWithSeveralGroups) || 0, n: Number(pr.summary.units) || 0, many: s.many, one: s.one });
      return tr('No test was run: {k} of the {n} holders hold more than one group, so averaging their rows would mix the groups; a model with the holder as a random effect is needed.',
        { k: Number(pr.unitsWithSeveralGroups) || 0, n: Number(pr.summary.units) || 0 }); }
    return reasonSentence((pr && pr.reason) || (x && x.primary && x.primary.reason) || (x && x.reason) || '', tr, s);
  }
  /* how to set the study up next time, one sentence for each wholly tied factor (J6 point 6) */
  const TIE_FIX = Object.freeze({
    rooms_tied_to_groups: 'Next time, put some of every group in each room.',
    groups_tied_to_place: 'Next time, place the groups mixed among each other, in an order drawn at random.',
    start_day_tied_to_comparison: 'Next time, start some of every group on each start day.',
    start_batch_tied_to_groups: 'Next time, start some of every group in each batch.',
    measurer_tied_to_comparison: 'Next time, have each person measure some of every column compared.',
    measurer_tied_to_groups: 'Next time, have each person measure some of every group.',
  });
  const api = Object.freeze({ tieFix: TIE_FIX, toGroups, analyse, run, warningWords: WARNING_WORDS, noteWords: NOTE_WORDS, tooFewWords: TOO_FEW, stopWords, leftWords, noResultWords, reasonWords, reasonSentence });
  root.TallyEngineAdapter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
