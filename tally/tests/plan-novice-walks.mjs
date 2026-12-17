// Job plan-novice, lane L6 (10 Dec 2026): the scenarios of the novice walk (D1) and the field walks (D2). Data only; the tests are
// plan-novice-walk-page.test.mjs and plan-novice-field-page.test.mjs. A scenario names only FACTS (what is studied, how many groups,
// what the unit is, the numbers a person knows). Every design decision is answered "Not sure", "Not decided yet" or with Tally's
// recommendation, so the expected sizes are the conventions of the job's START-PROMPT ("THE SAME RULE FOR EVERY NOT SURE"), computed
// by engine/results/test/walk-refs.py (SciPy), never by Tally. `steer` options are the screen ids of tools/session-tester/questions.json
// at 351d6f4378; lane L4 may rename screens, in which case a scenario that no longer reaches its design fails and is fixed here.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const REFS = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'walk-refs.json'), 'utf8'));
const tap = o => ({ tap: `#main [data-opt=${o}]` });
const tapType = (o, sel, v) => ({ tap: `#main [data-opt=${o}]`, fill2: { [sel]: v } });
const num = v => ({ fill: { '#n-in': v } });
/* two measures on the same subjects, the first going with the second (L4c: the routes to a correlation are q_aim "pair", n_pair, n_same) */
const pair = (a, b) => ({ o_measures: { tap: [`#main [data-opt=${a}]`, `#main [data-opt=${b}]`] }, q_main: tap(a), q_aim: tap('pair'), n_pair: tap('p_' + b), n_same: tap('diff') });

/** A walk whose answers need a sheet that does not exist yet (emptySheet): the open sheet is emptied before the questions, as a person
 *  starts a plan with nothing entered; otherwise the sheet seeded with the project (one group per subject) contradicts a crossover. */
export const emptySheet = p => p.evaluate(() => { const t = window.TallyApp.table(); t.rows = 0; });

/* a measure the person names and reads from a sample (L6d: s_sample is asked only for a typed measure): pooled and read three times */
const sampleRead = { o_measures: { fill: { '#main [data-typed]': 'Expression' } }, o_kind: tap('number'), q_aim: tap('m_typed0'), s_sample: tap('typed0'), s_pool_any: tap('yes'), s_repeat_any: tap('yes'), s_repeat_n: tap('three') };

/** What every walk knows: a plan, plants, one amount measured, some subjects get something, a second option stays "not decided". */
export const BASE = {
  g_data: tap('plan'), n_kind: tap('else'), o_measures: tap('amount'), q_main: tap('amount'), o_summary: tap('right'),
  o_differs: tap('yes'), o_form: tap('added'), o_given: { fill: { '#t-in': 'Fertiliser' } }, q_aim: tap('m_amount'),
};

/** Design families (D1). `design` is the design id of tally/docs/jobs/plan-novice-2026-12-10/CONTRACTS.md (existing ids: groups, paired,
 *  holders, one, proportions, survival, correlation); `lane` owns a failure of the sizing; `steer` is the facts that make the Plan
 *  describe that design. */
export const FAMILIES = [
  { design: 'groups', lane: 'L2', steer: {} },
  { design: 'paired', lane: 'L2', steer: { o_cross: tap('matched') } },
  { design: 'holders', lane: 'L2', steer: { o_form: tap('shared'), o_together: tap('together'), o_per_holder: num(4), s_holders: num(30), o_reach: tap('shared') } },
  { design: 'one', lane: 'L2', steer: { o_differs: tap('no'), n_fixed: tapType('yes', '[data-typein]', '10') } },
  { design: 'proportions', lane: 'L2', steer: { o_measures: tap('yesno'), q_aim: tap('m_yesno'), q_main: tap('yesno') } },
  { design: 'survival', lane: 'L2', steer: { o_length_event: tap('all'), o_when_event: tap('daily'), o_measures: tap('time'), q_main: tap('time'), q_aim: tap('m_time') } },
  { design: 'correlation', lane: 'L2', steer: { o_differs: tap('no'), ...pair('amount', 'amount2') } },
  /* L3a: means, linear and nested designs */
  { design: 'anova', lane: 'L3a', steer: { o_amounts: tapType('amounts', '[data-typein]', '2') } },
  { design: 'many_vs_control', lane: 'L3a', steer: { o_amounts: tapType('amounts', '[data-typein]', '3'), q_dir: tap('either'), o_usual: tapType('u1', '[data-typein]', 'Control') } },
  { design: 'factorial', lane: 'L3a', steer: { q_second: tap('yes'), q_second_n: num(2), q_second_mix: tap('yes') } },
  { design: 'interaction', lane: 'L3a', steer: { o_line: { tap: ['#main [data-opt=l0]', '#main [data-opt=l1]'] }, q_line: tap('yes') } },
  { design: 'repeated', lane: 'L3a', steer: { o_when: tap('weekly'), q_course: tap('course') } },
  { design: 'crossover', lane: 'L3a', emptySheet: true, steer: { o_cross: tap('both') } },
  /* l4l (lane l3h's routing): nested is each reading one mixed sample of 4 subjects, a measure the person names and reads from a sample,
     and no holders named */
  { design: 'nested', lane: 'L3a', steer: { o_measures: { fill: { '#main [data-typed]': 'Expression' } }, o_kind: tap('number'), q_aim: tap('m_typed0'), s_sample: tap('typed0'), s_pool_any: tap('yes'), s_pool_n: num(4) } },
  { design: 'three_level', lane: 'L3a', steer: { o_form: tap('shared'), o_reach: tap('shared'), o_together: tap('together'), o_per_holder: num(4), s_holders: num(30), ...sampleRead } },
  /* regression: something given at amounts typed as numbers, and the question is whether the result rises or falls steadily with the
     amount (q_trend, l4l). partial_cor: two measures and one more thing written down as a number for each subject (n_allow, l4l). */
  { design: 'regression', lane: 'L3a', steer: { o_amounts: tapType('amounts', '[data-typein]', '0, 10, 20 and 40 g'), q_trend: tap('line') } },
  { design: 'partial_cor', lane: 'L3a', steer: { o_differs: tap('no'), ...pair('amount', 'amount2'), n_allow: tapType('one', '[data-typein]', 'Temperature') } },
  { design: 'log_ratio', lane: 'L3a', steer: { q_zero: tap('no') } },
  { design: 'variance', lane: 'L3a', steer: { q_purpose: tap('variance') } },
  /* L3b: counts, categorical, rank, survival, equivalence, agreement */
  { design: 'rank2', lane: 'L3b', steer: { o_kind: tap('score'), o_measures: tap('score'), q_main: tap('score'), q_aim: tap('m_score') } },
  { design: 'spearman', lane: 'L3b', steer: { o_differs: tap('no'), ...pair('score', 'amount') } },
  { design: 'counts', lane: 'L3b', steer: { q_exposure: tap('varies'), o_measures: tap('count'), q_aim: tap('m_count'), q_main: tap('count') } },
  { design: 'chisq', lane: 'L3b', steer: { o_measures: tap('kind'), q_aim: tap('m_kind'), q_main: tap('kind'), o_amounts: tapType('amounts', '[data-typein]', '2') } },
  { design: 'survival_k', lane: 'L3b', steer: { o_length_event: tap('all'), o_when_event: tap('daily'), o_measures: tap('time'), q_main: tap('time'), q_aim: tap('m_time'), o_amounts: tapType('amounts', '[data-typein]', '2') } },
  { design: 'survival_nph', lane: 'L3b', steer: { o_length_event: tapType('typed', '[data-typein]', '2 years'), o_when_event: tap('daily'), o_measures: tap('time'), q_main: tap('time'), q_aim: tap('m_time'), q_nph: tap('yes') } },
  { design: 'survival_accrual', lane: 'L3b', steer: { o_length_event: tap('all'), o_when_event: tap('daily'), o_measures: tap('time'), q_main: tap('time'), q_aim: tap('m_time'), s_start: tap('several') } },
  { design: 'equivalence', lane: 'L3b', steer: { q_purpose: tap('equivalence'), q_dir: tap('either') } },
  { design: 'noninferiority', lane: 'L3b', steer: { q_purpose: tap('noninferiority'), q_dir: tap('up') } },
  { design: 'kappa', lane: 'L3b', steer: { o_differs: tap('no'), o_measures: tap('kind'), q_aim: tap('pair'), n_pair: tap('rate') } },
  { design: 'cluster_prop', lane: 'L3b', steer: { o_form: tap('shared'), o_reach: tap('shared'), o_together: tap('together'), o_per_holder: num(25), s_holders: num(30), o_measures: tap('yesno'), q_aim: tap('m_yesno'), q_main: tap('yesno') } },
  /* l4l: equal exposure (q_exposure not steered): counts over unequal exposure in shared holders stay refused (nbreg ignores the clustering; lane l3h) */
  { design: 'cluster_counts', lane: 'L3b', steer: { o_form: tap('shared'), o_reach: tap('shared'), o_together: tap('together'), o_per_holder: num(10), s_holders: num(30), o_measures: tap('count'), q_aim: tap('m_count'), q_main: tap('count') } },
];

/** Field walks (D2). `ref` names the entry of walk-refs.json; `steer` as above; `checks` are extra assertions the end state must meet. */
export const WALKS = [
  { name: 'holders on shelves', design: 'holders', ref: 'holders', steer: { o_form: tap('shared'), o_together: tap('together'), o_per_holder: num(4), s_holders: num(60), o_reach: tap('shared') }, place: 'shelf' },
  { name: 'qPCR on a 96-well plate across two runs with 3 technical wells per sample', design: 'groups', ref: 'groups', steer: { o_measures: { fill: { '#main [data-typed]': 'Expression' } }, o_kind: tap('number'), q_aim: tap('m_typed0'), s_sample: tap('typed0'), s_pool_any: tap('no'), s_repeat_any: tap('yes'), s_repeat_n: tap('three'), s_runs: tapType('more', '[data-typein]', '2') }, checks: ['n counts biological samples, never wells'] },
  { name: 'classroom study: classes randomised, proportions with the design effect', design: 'cluster_prop', ref: 'cluster_prop', designEffect: true, pack: 'education', steer: { o_form: tap('teach'), o_reach: tap('shared'), o_given: { fill: { '#t-in': 'A new reading scheme' } }, o_together: tap('together'), o_per_holder: num(25), s_holders: num(30), o_measures: { fill: { '#main [data-typed]': 'Passed the test' } }, o_kind: tap('yesno'), q_aim: tap('m_typed0') }, checks: ['classes are randomised and counted'] },
  { name: 'batch study: batches and days as blocks, paired', design: 'paired', ref: 'paired', steer: { n_kind: tap('things'), o_cross: tap('matched'), s_prep: tap('no'), s_batch: tap('more'), s_lot_all: tap('all'), s_mday: tap('several') }, checks: ['batches and days are blocks'] },
  { name: 'genotype by treatment factorial, interaction sized', design: 'interaction', ref: 'interaction', steer: { o_line: { tap: ['#main [data-opt=l0]', '#main [data-opt=l1]'] }, q_line: tap('yes') } },
  { name: 'dose-response regression', design: 'regression', ref: 'regression', steer: { o_given: { fill: { '#t-in': 'Nitrogen feed' } }, o_amounts: tapType('amounts', '[data-typein]', '0, 25, 50 and 100 mg'), q_trend: tap('line') } },
  { name: 'counts per unit time', design: 'counts', ref: 'counts', steer: { q_exposure: tap('varies'), o_measures: tap('count'), q_aim: tap('m_count'), q_main: tap('count') } },
  { name: 'repeated measures over time', design: 'repeated', ref: 'repeated', steer: { o_when: tap('weekly'), q_course: tap('course') } },
  { name: 'crossover', design: 'crossover', ref: 'crossover', emptySheet: true, steer: { o_cross: tap('both') } },
  { name: 'three or more groups against one control', design: 'many_vs_control', ref: 'many_vs_control', steer: { o_amounts: tapType('amounts', '[data-typein]', 'Low dose, High dose'), o_usual: tapType('u1', '[data-typein]', 'Control') } },
  { name: 'survival with three groups', design: 'survival_k', ref: 'survival_k', steer: { o_length_event: tap('all'), o_when_event: tap('daily'), o_measures: tap('time'), q_main: tap('time'), q_aim: tap('m_time'), o_amounts: tapType('amounts', '[data-typein]', '2') } },
  { name: 'survival with staggered entry', design: 'survival_accrual', ref: 'survival_accrual', steer: { o_length_event: tap('all'), o_when_event: tap('daily'), o_measures: tap('time'), q_main: tap('time'), q_aim: tap('m_time'), s_start: tap('several') } },
  { name: 'equivalence study', design: 'equivalence', ref: 'equivalence', steer: { q_purpose: tap('equivalence') } },
  { name: 'own place word: fume hood', design: 'holders', ref: 'holders', steer: { o_form: tap('shared'), o_together: tap('together'), o_per_holder: num(4), s_holders: num(60), o_reach: tap('shared') }, place: 'fume hood', checks: ['no "cage" or "shelf" anywhere'] },
  /* a paper's numbers typed on the sizing page: the reference SD and n of walk-refs.json "paper" (walk-refs.py sizes them for a
     smallest difference of 5 units, so the person names 5; L6c) */
  { name: 'paper: mean and SE with n', design: 'groups', steer: { r_smallest: num(5) }, paper: 'paper_mean_se', paperEntry: { mean: '20', se: '1.5', n: '16' } },
  { name: 'paper: 95% CI with n', design: 'groups', steer: { r_smallest: num(5) }, paper: 'paper_ci', paperEntry: { lo: '14.2', hi: '25.8', n: '16' } },
  { name: 'paper: median and IQR with n', design: 'groups', steer: { r_smallest: num(5) }, paper: 'paper_median_iqr', paperEntry: { median: '20', q1: '14', q3: '26', n: '25' } },
];
