// Trials of many entries (job stats-g3-s4, 10 Dec 2026; rows 3.15, 3.16 and 3.26 of docs/STATS-PROGRESS.md): entries (varieties, lines or treatments)
// laid out in incomplete groups of plots, augmented with repeated checks, or grown at several sites or environments; the plot the unit.
//   incomplete_block_analysis  entries adjusted for blocks nested in replicates (alpha designs; Patterson and Williams 1976): blocks random by REML
//                              with Kenward-Roger df (the default) or fixed; adjusted means, SEDs, the F test of the entries. Door incomplete_block_analysis
//   augmented_analysis         checks repeated in every block, new entries grown once (Federer 1956): fixed blocks, adjusted means and the four SEDs
//   heritability               broad-sense heritability on an entry-mean basis: standard, Cullis et al. (2006) and Piepho and Mohring (2007); BLUEs
//                              (entries fixed) and BLUPs (entries random). Door heritability (mixed/heritability.mjs)
//   finlay_wilkinson           slope of each entry's site means on the site mean (Finlay and Wilkinson 1963)
//   stability_statistics       Eberhart-Russell slope and deviation, Wricke's ecovalence, Shukla's variance, the AMMI stability value
//   ammi                       the AMMI ANOVA and its interaction axes (Gauch 1988; Gollob 1968), the AMMI1 biplot
//   gge_biplot                 the GGE biplot (Yan et al. 2000), symmetric partitioning
//   waasb                      WAASB and WAASBY from the REML mixed model (Olivoto et al. 2019)
// The group column of the sheet is the entry. The other parts are columns picked on the "You chose" page (screen more), kept on the plan's choice by
// name (designBlock, designRep, designEnv, designRandom, designBetter); the hand-over (handover.js trialFamily) reads them. Every number comes from
// the engine; the page only sorts, picks the largest and smallest, and counts. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const G3 = { input: { kind: 'groups', groups: 3 }, extra: [], report: true };
  const IDS = ['incomplete_block_analysis', 'augmented_analysis', 'heritability', 'finlay_wilkinson', 'stability_statistics', 'ammi', 'gge_biplot', 'waasb'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, G3]));
  const NAMES = { incomplete_block_analysis: 'Incomplete-block analysis (alpha designs)', augmented_analysis: 'Augmented design analysis', heritability: 'Heritability with BLUEs and BLUPs',
    finlay_wilkinson: 'Finlay-Wilkinson regression', stability_statistics: 'Stability statistics', ammi: 'AMMI analysis', gge_biplot: 'GGE biplot', waasb: 'WAASB stability index' };
  const GXE = new Set(['finlay_wilkinson', 'stability_statistics', 'ammi', 'gge_biplot', 'waasb']);
  /* the parts each analysis asks for on the "You chose" page: [choice key, label, needed] (the entry is the sheet's group column) */
  const ROLES = {
    incomplete_block_analysis: [['designBlock', 'Block', true], ['designRep', 'Replicate', false]],
    augmented_analysis: [['designBlock', 'Block', true]],
    heritability: [['designBlock', 'Block or replicate', true], ['designRep', 'Replicate holding the blocks', false], ['designEnv', 'Site or environment', false]],   /* or "None: a one-way layout", chosen on purpose (decision b) */
    finlay_wilkinson: [['designEnv', 'Site or environment', true]], stability_statistics: [['designEnv', 'Site or environment', true]], gge_biplot: [['designEnv', 'Site or environment', true]],
    ammi: [['designEnv', 'Site or environment', true], ['designRep', 'Replicate within each site', false]],
    waasb: [['designEnv', 'Site or environment', true], ['designRep', 'Replicate within each site', false]],
  };
  const minK = id => (GXE.has(id) ? 3 : 2);
  const NB = ' ', SHOWN = 10;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  /* four significant figures (brief of job stats-g3-s4), a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace('-', '−'); };
  const pct = v => (fin(v) ? sig(v * 100, 3) + '%' : '');
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const eqP = p => R.P.eq(p, '', false);
  const lowF = s => R.lowName(s);
  /* the engine's refusals, under codes of their own (engine-adapter.js words them) */
  const REASONS = {
    too_few_treatments: 'trial_too_few_entries', too_few_genotypes: 'trial_too_few_entries', needs_at_least_two_genotypes: 'trial_too_few_entries',
    too_few_environments: 'trial_too_few_sites', too_few_blocks: 'trial_too_few_blocks', random_term_has_one_level: 'trial_too_few_blocks',
    missing_cells: 'trial_missing_cells', unbalanced: 'trial_unbalanced',
    no_variation: 'trial_no_variation', no_residual_variation: 'trial_no_variation', all_values_equal_no_variation: 'trial_no_variation', no_genotype_variation: 'trial_no_variation',
    environment_without_spread: 'trial_no_variation', no_environment_spread: 'trial_no_variation',
    no_replicates: 'trial_no_replicates', no_genotype_has_more_than_one_plot_noise_cannot_be_separated: 'trial_no_replicates',
    no_checks: 'trial_no_checks', new_entry_repeated: 'trial_new_repeated', design_not_connected_or_no_residual_df: 'trial_not_connected',
    fit_failed: 'trial_fit_failed', model_could_not_be_fitted: 'trial_fit_failed',
    too_large: 'trial_too_large', too_many_rows: 'trial_too_large', too_many_treatments: 'trial_too_large', trial_too_large: 'trial_too_large',
  };
  const OTHER = 'trial_layout';   /* any other refusal of the data's layout: one plain sentence, no code */
  const KNOWN = new Set(['values_not_numbers', 'design_repeated', 'design_roles_missing', 'design_roles_repeat', 'trial_blocks_nested']);   /* worded already (engine-adapter.js) */

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = Object.assign(await call(A, id, input.data, options || {}), { test: id });
    const pr = primary.result;
    if (pr && pr.ok === false && !KNOWN.has(pr.reason)) primary.result = Object.assign({}, pr, { reason: REASONS[pr.reason] || OTHER, engineReason: pr.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!input || typeof input !== 'object' || !Array.isArray(input.groups) || !input.data) return 'test_not_in_adapter';
    return input.groups.length < 2 ? 'fewer_than_2_groups' : input.groups.length < minK(id) ? 'test_does_not_fit_the_groups' : null;
  };
  /* what the adapter's result keeps: each entry's values with the plot of each (the Result page counts plots by them) */
  function input(b) {
    const q = b.input;
    return { groups: q.groups.map(n => { const at = q.trt.map((g, i) => (g === n ? i : -1)).filter(i => i >= 0); return { name: n, values: at.map(i => q.y[i]), holders: at.map(i => q.plots[i]) }; }),
      missing: q.groups.map(n => ({ name: n, count: 0 })) };
  }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  /* chosen from the list, never by the questions: the choice's own name passes plan.js's name check (as families/blocks.js) */
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}', { a: alpha }), comparisons: id === 'incomplete_block_analysis' || id === 'augmented_analysis' ? tr('The F test') : tr('Estimates for each entry') });
  const asks = code => code === 'design_roles_missing' || code === 'design_roles_repeat' || code === 'trial_blocks_nested';
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the "You chose" page: the parts of the trial, picked from the sheet's columns ---------------- */
  /* the plan's choice over the parts picked with no plan (result.js picksOf, job stats-g3-s2) */
  const choiceOf = (W, id) => { try { const p = W.TallyProjects && W.TallyProjects.project(), f = p && p.plan && p.plan.answers && p.plan.answers.flow, Rs = W.TallyResult;
    return Object.assign({}, Rs && Rs.picksOf && id ? Rs.picksOf(p, id) : {}, (f && f.choice) || {}); } catch (e) { return {}; } };
  /* an augmented design's checks as the sheet shows them: the entries in more than one block (as the engine finds them; a count only) */
  function checksIn(d, blockName) {
    const cols = (d.sheet && d.sheet.cols) || [], g = cols.find(x => String(x.name == null ? '' : x.name).trim() === d.groupCol), b = cols.find(x => String(x.name == null ? '' : x.name).trim() === blockName);
    if (!g || !b) return null;
    const seen = new Map();
    g.cells.forEach((e, i) => { const t = String(e == null ? '' : e).trim(), k = String(b.cells[i] == null ? '' : b.cells[i]).trim(); if (!t || !k) return; if (!seen.has(t)) seen.set(t, new Set()); seen.get(t).add(k); });
    const checks = [...seen].filter(([, s]) => s.size > 1).map(([t]) => t);
    return { checks, news: seen.size - checks.length };
  }
  function screen(d, an, { tr, el, root: W }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), c = choiceOf(W, id), k = d.order.length, roles = ROLES[id] || [];
    const names = ((d.sheet && d.sheet.cols) || []).map(x => String(x.name == null ? '' : x.name).trim()).filter(n => n && n !== d.groupCol && n !== d.measureCol);
    const isSet = key => typeof c[key] === 'string' && c[key] !== '';
    /* heritability: "None: a one-way layout" in the block box, chosen on purpose (decision b; as handover.js trialFamily) */
    const oneWay = id === 'heritability' && c.designOneWay === true && !isSet('designBlock');
    const ok = key => names.includes(c[key]) || (oneWay && key === 'designBlock');
    const used = roles.filter(([key]) => isSet(key)).map(([key]) => c[key]), distinct = new Set(used).size === used.length;
    /* a needed box not yet chosen, a chosen column no longer in the sheet, or one column given to two parts: invalid, naming its failing check row */
    const bad = (key, need) => ((need || isSet(key)) && !ok(key) ? 'tr-chk-' + key : isSet(key) && !distinct && used.filter(u => u === c[key]).length > 1 ? 'tr-chk-distinct' : null);
    const pick = (save, key, label, need) => el('label', {}, el('span', { text: tr(label) }), ' ',
      el('select', { 'aria-label': tr(label), 'data-field': key, 'aria-invalid': bad(key, need) ? 'true' : null, 'aria-describedby': bad(key, need), onchange: e => { const s = e.currentTarget, o = s.options && s.options[s.selectedIndex];
          save(o && o.hasAttribute && o.hasAttribute('data-oneway') ? { [key]: null, designOneWay: true } : Object.assign({ [key]: s.value || null }, id === 'heritability' && key === 'designBlock' ? { designOneWay: null } : {})); } },
        [el('option', { value: '', text: need ? tr('Choose a column') : tr('None') })].concat(id === 'heritability' && key === 'designBlock' ? [el('option', { value: '', 'data-oneway': '', text: tr('None: a one-way layout'), selected: oneWay ? true : null })] : [],
          names.map(n => el('option', { value: n, text: n, selected: c[key] === n ? true : null })))));
    /* incomplete blocks: random by default (recovery of information between blocks; John and Williams 1995), fixed on request; only this test's own
       setting, never one a randomised block or Latin square run left on the plan's choice (decision c; as handover.js trialFamily) */
    const fixed = c.designRandom === false && c.designRandomOf === id;
    const rnd = save => el('label', {}, el('span', { text: tr('Treat blocks as') }), ' ',
      el('select', { 'aria-label': tr('Treat blocks as'), 'data-field': 'designRandom', onchange: e => save({ designRandom: e.currentTarget.value === 'random', designRandomOf: id }) },
        el('option', { value: 'random', text: tr('Random'), selected: fixed ? null : true }), el('option', { value: 'fixed', text: tr('Fixed'), selected: fixed ? true : null })));
    const better = save => el('label', {}, el('span', { text: tr('Better values are') }), ' ',
      el('select', { 'aria-label': tr('Better values are'), 'data-field': 'designBetter', onchange: e => save({ designBetter: e.currentTarget.value === 'lower' ? 'lower' : 'higher' }) },
        el('option', { value: 'higher', text: tr('Higher'), selected: c.designBetter === 'lower' ? null : true }), el('option', { value: 'lower', text: tr('Lower'), selected: c.designBetter === 'lower' ? true : null })));
    const more = save => el('div', { 'data-design': 'trials' }, ...roles.map(([key, label, need]) => el('p', {}, pick(save, key, label, need))),
      id === 'incomplete_block_analysis' ? el('p', {}, rnd(save)) : null, id === 'waasb' ? el('p', {}, better(save)) : null);
    const rows = [[k >= minK(id), tr('Entries: {c}, {k} levels', { c: d.groupCol, k })]];
    /* a needed part: a cross until chosen; an optional one: a row only once chosen */
    roles.forEach(([key, label, need]) => { if (oneWay && key === 'designBlock') rows.push([true, tr('{r}: none, a one-way layout', { r: tr(label) }), 'tr-chk-' + key]);
      else if (need) rows.push([ok(key), ok(key) ? tr('{r}: {c}', { r: tr(label), c: c[key] }) : tr('{r}: choose its column', { r: tr(label) }), 'tr-chk-' + key]);
      else if (isSet(key)) rows.push([ok(key), ok(key) ? tr('{r}: {c}', { r: tr(label), c: c[key] }) : tr('{r}: choose its column', { r: tr(label) }), 'tr-chk-' + key]); });
    if (used.length > 1) rows.push([distinct, tr('A different column for each part'), 'tr-chk-distinct']);
    /* checks and new entries, said plainly once the block is chosen */
    if (id === 'augmented_analysis' && ok('designBlock')) {
      const q = checksIn(d, c.designBlock);
      if (q && q.checks.length) rows.push([true, tr('Checks: {c}', { c: q.checks.join(', ') }), 'tr-chk-checks'], [true, tr('New entries: {n}', { n: q.news }), 'tr-chk-news']);
      else if (q) rows.push([false, tr('No entry is in more than one block, so there are no checks'), 'tr-chk-checks']);
    }
    rows.push([live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('Entries'), tr('Levels'), tr('Values')], cells: [d.groupCol, String(k), String(live.length)], more, checks: rows };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p, kit) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, D.groups || []);
  }
  function facts(D, pr, T, alpha, unit, groups) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '', cn = (unit && unit.counts) || {};
    const nm = k => bare(g[k]) || '';
    return { D, pr, T, alpha, unit: unit || {}, u, ut: u ? (u === '%' ? '%' : NB + u) : '', u2: u && u !== '%' ? NB + u + '²' : '', g: groups,
      names: { trt: nm('trt'), block: nm('block'), rep: nm('rep'), env: nm('env') }, counts: cn,
      plots: unit && fin(unit.n) ? unit.n : pr && pr.n, rows: unit && fin(unit.rows) ? unit.rows : pr && pr.n, k: fin(cn.trt) ? cn.trt : (groups || []).length };
  }
  const entriesOf = x => fin(x.k) ? x.k : x.g.length;

  /* each entry's row of numbers, as the engine gives them: [name, { key: value }], highest mean first (the page only sorts) */
  function entryRows(x) {
    const pr = x.pr, T = x.T;
    let rows = [];
    if (T === 'incomplete_block_analysis' || T === 'augmented_analysis') rows = (pr.adjustedMeans || []).map(m => ({ name: m.treatment, check: m.check, mean: m.mean, se: m.se }));
    else if (T === 'heritability') rows = (pr.genotypes || []).map((n, i) => ({ name: n, plots: (pr.nPerGenotype || [])[i], mean: (pr.blue || [])[i], se: (pr.blueSe || [])[i], blup: (pr.blup || [])[i] }));
    else if (T === 'finlay_wilkinson') rows = (pr.genotypes || []).map(q => ({ name: q.genotype, mean: q.mean, slope: q.slope, se: q.seSlope, p: q.pSlopeIs1, r2: q.r2 }));
    else if (T === 'stability_statistics') rows = (pr.genotypes || []).map(q => ({ name: q.genotype, mean: q.mean, slope: q.slope, p: q.pSlopeIs1, dev: q.s2d === null || q.s2d === undefined ? q.devMs : q.s2d, w: q.ecovalenceShare, shukla: q.shukla, asv: q.asv }));
    else if (T === 'ammi') { const sc = new Map((pr.genotypeScores || []).map(q => [q.genotype, q.scores]));
      rows = (pr.genotypeMeans || []).map(q => ({ name: q.genotype, mean: q.mean, a1: (sc.get(q.genotype) || [])[0], a2: (sc.get(q.genotype) || [])[1] })); }
    else if (T === 'gge_biplot') rows = (pr.genotypeCoordinates || []).map(q => ({ name: q.genotype, mean: q.coordinates[0], a1: q.coordinates[0], a2: q.coordinates[1] }));
    else if (T === 'waasb') rows = (pr.genotypes || []).map(q => ({ name: q.genotype, mean: q.mean, blup: q.blup, waasb: q.waasb, waasby: q.waasby }));
    return rows.slice().sort((a, b) => (fin(b.mean) ? b.mean : -Infinity) - (fin(a.mean) ? a.mean : -Infinity));
  }
  /* the table of the entries: its head (units in brackets) and rows, all of them (the Report) or the first few (the page) */
  function entryTable(x, tr) {
    const T = x.T, U = s => (x.u ? tr('{s} ({u})', { s: tr(s), u: x.u }) : tr(s)), U2 = s => (x.u2 ? tr('{s} ({u})', { s: tr(s), u: x.u2.trim() }) : tr(s)), pc = p => (fin(p) ? R.P.two(p, '', false) : '');
    const spec = {
      incomplete_block_analysis: [[U('Adjusted mean'), r => sig(r.mean)], [U('SE'), r => sig(r.se)]],
      augmented_analysis: [[tr('Kind'), r => (r.check ? tr('Check') : tr('New'))], [U('Adjusted mean'), r => sig(r.mean)], [U('SE'), r => sig(r.se)]],
      heritability: [[tr('Plots'), r => String(r.plots)], [U('BLUE'), r => sig(r.mean)], [U('SE of BLUE'), r => sig(r.se)], [U('BLUP'), r => sig(r.blup)]],
      finlay_wilkinson: [[U('Mean'), r => sig(r.mean)], [tr('Slope'), r => sig(r.slope)], [tr('SE'), r => sig(r.se)], [tr('P (slope = 1)'), r => pc(r.p)], [tr('R²'), r => sig(r.r2, 3)]],
      stability_statistics: [[U('Mean'), r => sig(r.mean)], [tr('Slope'), r => sig(r.slope)], [tr('P (slope = 1)'), r => pc(r.p)], [x.pr.errorMs === null || x.pr.errorMs === undefined ? U2('Deviation MS') : U2('S²d'), r => sig(r.dev)],
        [tr('Ecovalence (%)'), r => (fin(r.w) ? sig(r.w * 100, 3) : '')], [U2('Shukla σ²'), r => sig(r.shukla)], [tr('ASV'), r => sig(r.asv)]],
      ammi: [[U('Mean'), r => sig(r.mean)], [tr('IPCA1'), r => sig(r.a1)], [tr('IPCA2'), r => sig(r.a2)]],
      gge_biplot: [[tr('PC1'), r => sig(r.a1)], [tr('PC2'), r => sig(r.a2)]],
      waasb: [[U('Mean'), r => sig(r.mean)], [U('BLUP'), r => sig(r.blup)], [tr('WAASB'), r => sig(r.waasb)], [tr('WAASBY'), r => sig(r.waasby, 3)]],
    }[T] || [];
    return { head: [tr('Entry')].concat(spec.map(s => s[0])), rows: entryRows(x).map(r => [String(r.name)].concat(spec.map(s => s[1](r)))) };
  }

  /* the ANOVA of AMMI and the components of the GGE biplot (the Result page's own table for these two) */
  function ammiTable(x, tr) {
    const n = x.names, src = { environments: n.env, replicates_within_environments: tr('{r} within {e}', { r: n.rep || tr('Replicate'), e: n.env }), genotypes: n.trt,
      interaction: tr('{a} × {b}', { a: n.trt, b: n.env }), error: tr('Error'), total: tr('Total') };
    const pc = p => (fin(p) ? R.P.two(p, '', false) : '');
    const rows = (x.pr.anova || []).filter(r => r.source !== 'total').map(r => [src[r.source] || r.source, dfTxt(r.df), sig(r.ss), sig(r.ms), fin(r.F) ? sig(r.F, 3) : '', pc(r.p), '']);
    const at = rows.findIndex(r => r[0] === src.interaction) + 1;
    /* each axis named alone, its share of the interaction in a column of its own (fix round 1, finding 6) */
    const ax = (x.pr.ipca || []).map(a => [tr('IPCA{k}', { k: a.axis }), dfTxt(a.df), sig(a.ss), sig(a.ms), fin(a.F) ? sig(a.F, 3) : '', pc(a.p), fin(a.share) ? sig(a.share * 100, 3) : '']);
    if (at > 0) rows.splice(at, 0, ...ax);
    return { head: [tr('Source'), tr('df'), tr('Sum of squares'), tr('Mean square'), tr('F'), tr('P'), tr('Share of interaction (%)')], rows };
  }
  const ggeTable = (x, tr) => ({ head: [tr('Component'), tr('Singular value'), tr('Share (%)')], rows: (x.pr.components || []).map(c => ['PC' + c.component, sig(c.singularValue), sig(c.share * 100, 3)]) });
  const h2Table = (x, tr) => { const h = x.pr.heritability || {};
    return { head: [tr('Definition'), tr('Heritability')], rows: [[tr('Standard (entry-mean)'), sig(h.entryMean, 3)], [tr('Cullis'), fin(h.cullis) ? sig(h.cullis, 3) : tr('not defined')], [tr('Piepho-Möhring'), sig(h.piephoMohring, 3)]] }; };
  /* the Result page's one table: the ANOVA (AMMI), the components (GGE), the heritabilities, else the entries */
  const mainTable = (x, tr) => (x.T === 'ammi' ? ammiTable(x, tr) : x.T === 'gge_biplot' ? ggeTable(x, tr) : x.T === 'heritability' ? h2Table(x, tr) : entryTable(x, tr));

  /* ---------------- what the engine reports beside the result: each caution one plain sentence (lesson c) ---------------- */
  const H2W = {
    rows_with_missing_values_left_out: 'Rows with a missing value were left out.',
    rows_of_the_same_plot_averaged: 'Some plots had more than one row; the rows of each plot were averaged first, so n is the number of plots ({n}).',
    no_genotype_variance_found_heritability_is_zero: 'No variance between the entries was found, so heritability is 0 and every BLUP is 0; the Cullis heritability is not defined.',
    a_variance_was_estimated_as_zero: 'A variance component other than the entries was estimated as 0.',
    /* the bias of the standard formula is said once, in the lead sentence (fix round 1, finding 4): the checks state the fact only */
    unequal_replication_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring: 'The entries do not all have the same number of plots.',
    genotypes_not_spread_evenly_over_blocks_entry_mean_heritability_is_biased_use_cullis_or_piepho_mohring: 'The entries are not spread evenly over the blocks or sites.',
    a_genotype_has_one_plot: 'At least one entry has only one plot.',
    cullis_heritability_below_zero: 'The Cullis heritability is below 0: the variance between the entries is small beside the error of comparing their BLUPs.',
  };
  function noteLines(x, tr) {
    const { pr, T } = x, out = [], n = x.plots;
    const ws = Array.isArray(pr.warnings) ? pr.warnings : [];
    for (const w of ws) {
      const code = w && typeof w === 'object' ? w.code : String(w);
      if (T === 'heritability' && H2W[code]) out.push(tr(H2W[code], { n }));
      else if (code) out.push(tr('The analysis flagged the layout of the trial; check the column chosen for each part.'));
    }
    if (T === 'incomplete_block_analysis') {
      const t = pr.treatmentTest || {};
      if (t.reason) out.push(tr('The F test of the entries could not be worked out for this design.'));
      else if (t.fallback) out.push(tr('The degrees of freedom are by Satterthwaite\'s method, as the Kenward-Roger ones could not be worked out.'));
      if (pr.singular === true) out.push(tr('The variance between blocks was estimated as 0, so the blocks add no information between them.'));
    }
    if (T === 'waasb') {
      if (pr.singular === true) out.push(tr('A variance component was estimated as 0.'));
      if (pr.waasbyReason) out.push(tr('The entry × site variance was estimated as 0, so every entry is equally stable and WAASBY is not given.'));
    }
    if (T === 'ammi') {
      if (pr.ipcaReason) out.push(tr('The entries ranked the same at every site, so there is no interaction to split into axes.'));
      else if ((pr.anova || []).some(r => r.fReason === 'no_replicates') || (pr.ipca || []).some(a => a.fReason === 'no_replicates')) out.push(tr('With one value per entry at each site there is no error term, so no F tests were made.'));
    }
    if (T === 'stability_statistics') {
      const g = pr.genotypes || [];
      if (g.some(q => q.s2dReason === 'no_replicates')) out.push(tr('With one value per entry at each site, the Eberhart and Russell deviation cannot be corrected for the error, so the deviation mean square is given in place of S²d.'));
      if (g.some(q => q.ecovalenceReason === 'no_interaction')) out.push(tr('The entries ranked the same at every site, so the ecovalence is 0 for every entry.'));
      const t = g.filter(q => q.tReason === 'no_deviation_from_line').length;
      if (t) out.push(tr('{k} entries lie exactly on their line, so their slope has no test.', { k: t }));
    }
    if (T === 'finlay_wilkinson') { const t = (pr.genotypes || []).filter(q => q.tReason === 'no_deviation_from_line').length; if (t) out.push(tr('{k} entries lie exactly on their line, so their slope has no test.', { k: t })); }
    return [...new Set(out)];
  }

  /* ---------------- the words of the result ---------------- */
  /* the extremes of a list of rows by one number (a pick of the engine's own numbers, not a statistic) */
  const ends = (rows, key) => { const ok = rows.filter(r => fin(r[key])); if (!ok.length) return null; let lo = ok[0], hi = ok[0]; for (const r of ok) { if (r[key] < lo[key]) lo = r; if (r[key] > hi[key]) hi = r; } return { lo, hi }; };
  function wordsOf(x, tr, P) {
    const { pr, T } = x, m = R.lowName(x.D.measure), out = [], v0 = { m, ut: x.ut, u2: x.u2 };
    const fLine = (t, lead) => R.sciLine(lead, tr('(F({d1}, {d2}) = {F}, {pp})', { d1: dfTxt(t.df1), d2: dfTxt(t.df2), F: sig(t.F, 3), pp: P(t.p) }));
    if (T === 'incomplete_block_analysis' || T === 'augmented_analysis') {
      const t = pr.treatmentTest || {};
      if (fin(t.F)) out.push(fLine(t, t.p < x.alpha ? tr('The adjusted mean of {m} differed between the entries', v0) : tr('The adjusted mean of {m} did not differ significantly between the entries', v0)));
      const rows = entryRows(x).filter(r => T === 'incomplete_block_analysis' || !r.check), e = ends(rows, 'mean');
      if (e) out.push(tr(T === 'augmented_analysis' ? 'The adjusted means of the new entries ranged from {lo}{ut} ({a}) to {hi}{ut} ({b})' : 'The adjusted means ranged from {lo}{ut} ({a}) to {hi}{ut} ({b})', Object.assign({ lo: sig(e.lo.mean), a: e.lo.name, hi: sig(e.hi.mean), b: e.hi.name }, v0)) + '.');
      if (T === 'incomplete_block_analysis' && pr.sed && fin(pr.sed.mean)) out.push(tr('The mean standard error of a difference between two entries was {s}{ut}.', Object.assign({ s: sig(pr.sed.mean) }, v0)));
      if (T === 'augmented_analysis' && pr.sed && fin(pr.sed.differentBlocks)) out.push(tr('The standard error of a difference between two new entries in different blocks was {s}{ut}.', Object.assign({ s: sig(pr.sed.differentBlocks) }, v0)));
      return out;
    }
    if (T === 'heritability') {
      const h = pr.heritability || {}, vc = pr.varianceComponents || {};
      if (!(vc.genotype > 0)) out.push(tr('No variance between the entries was found, so the broad-sense heritability of {m} is 0', v0) + '.');
      else if (h.toReport === 'entryMean') out.push(tr('The broad-sense heritability of {m} on an entry-mean basis was {h} (standard definition; in this balanced trial the Cullis and Piepho-Möhring values are the same)', Object.assign({ h: sig(h.entryMean, 3) }, v0)) + '.');
      else out.push(tr('The broad-sense heritability of {m} on an entry-mean basis was {c} by the Cullis definition and {p} by the Piepho-Möhring definition; the trial is not balanced, so the standard formula ({e}) is biased', Object.assign({ c: fin(h.cullis) ? sig(h.cullis, 3) : tr('not defined'), p: sig(h.piephoMohring, 3), e: sig(h.entryMean, 3) }, v0)) + '.');
      out.push(tr('The variance between entries was {g}{u2} and the residual variance {e}{u2}.', Object.assign({ g: sig(vc.genotype), e: sig(vc.residual) }, v0)));
      return out;
    }
    if (T === 'finlay_wilkinson' || T === 'stability_statistics') {
      const rows = entryRows(x), e = ends(rows, 'slope');
      if (e) out.push(tr('The slopes on the site mean ranged from {lo} ({a}) to {hi} ({b}); a slope above 1 means an entry gains more than the average entry at better sites', { lo: sig(e.lo.slope, 3), a: e.lo.name, hi: sig(e.hi.slope, 3), b: e.hi.name }) + '.');
      const tested = rows.filter(r => fin(r.p)), k = tested.filter(r => r.p < x.alpha).length;
      if (tested.length) out.push(k ? tr('{k} of {n} entries had a slope that differed from 1 (P < {a}).', { k, n: tested.length, a: x.alpha }) : tr('No entry had a slope that differed significantly from 1 (all P ≥ {a}).', { a: x.alpha }));
      if (T === 'stability_statistics') { const w = ends(rows, 'w'); if (w && w.hi.w > 0) out.push(tr('By Wricke\'s ecovalence, {a} was the most stable entry ({lo} of the interaction) and {b} the least stable ({hi}).', { a: w.lo.name, lo: pct(w.lo.w), b: w.hi.name, hi: pct(w.hi.w) })); }
      return out;
    }
    if (T === 'ammi') {
      const by = k => (pr.anova || []).find(r => r.source === k), lead = (r, yes, no) => (fin(r.F) ? R.sciLine(r.p < x.alpha ? yes : no, tr('(F({d1}, {d2}) = {F}, {pp})', { d1: dfTxt(r.df), d2: dfTxt(fin(r.dfError) ? r.dfError : errDf(x)), F: sig(r.F, 3), pp: P(r.p) })) : '');
      const v = Object.assign({ t: lowF(x.names.trt), e: lowF(x.names.env) }, v0);
      const g = by('genotypes'), ge = by('interaction');
      if (g) out.push(lead(g, tr('The mean of {m} differed between the entries', v), tr('The mean of {m} did not differ significantly between the entries', v)));
      if (ge) out.push(lead(ge, tr('The differences between the entries depended on the {e}', v), tr('The differences between the entries did not depend significantly on the {e}', v)));
      const a1 = (pr.ipca || [])[0];
      if (a1) out.push(fin(a1.F) ? R.sciLine(tr('The first interaction axis (IPCA1) took {s} of the interaction', { s: pct(a1.share) }), tr('F({d1}, {d2}) = {F}, {pp}', { d1: dfTxt(a1.df), d2: dfTxt(errDf(x)), F: sig(a1.F, 3), pp: P(a1.p) })) : tr('The first interaction axis (IPCA1) took {s} of the interaction.', { s: pct(a1.share) }));
      return out.filter(Boolean);
    }
    if (T === 'gge_biplot') {
      const c = pr.components || [];
      if (c.length >= 2) out.push(tr('The first two components took {a} and {b} of the variation of the entries and their interaction with the {e} ({c} together).', { a: pct(c[0].share), b: pct(c[1].share), c: pct(c[0].share + c[1].share), e: lowF(x.names.env) }));
      return out;
    }
    if (T === 'waasb') {
      const vc = pr.variance || {}, rows = entryRows(x), w = ends(rows, 'waasb'), y = ends(rows, 'waasby');
      out.push(tr('The variance between entries was {g}{u2}, the entry × site variance {i}{u2} and the residual variance {e}{u2}.', Object.assign({ g: sig(vc.genotype), i: sig(vc.interaction), e: sig(vc.residual) }, v0)));
      if (w && !pr.waasbyReason) out.push(tr('By WAASB, {a} was the most stable entry.', { a: w.lo.name }));
      if (y) out.push(tr('By WAASBY ({r}% weight on the mean, {s}% on stability), {b} ranked first.', { r: dfTxt(pr.weightResponse), s: dfTxt(100 - pr.weightResponse), b: y.hi.name }));
      return out;
    }
    return out;
  }
  const errDf = x => { const e = (x.pr.anova || []).find(r => r.source === 'error'); return e ? e.df : NaN; };

  /* ---------------- the figure ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root && kit.root.Charts, dark = !light && !!(kit.root && kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  const r1 = v => Math.round(v * 10) / 10;
  const yOf = (x, tr) => x.D.measure + (x.D.unitShort ? ' (' + x.D.unitShort + ')' : '');
  /* the points of the figure: { x, y, name, site } and the axes' titles; null when nothing can be drawn */
  function pointsOf(x, tr) {
    const pr = x.pr, T = x.T, yt = yOf(x, tr), rows = entryRows(x);
    if (T === 'incomplete_block_analysis' || T === 'augmented_analysis' || T === 'heritability') {
      const pts = rows.map((r, i) => ({ x: i + 1, y: r.mean, name: r.name, site: !!r.check }));
      return { pts, xTitle: tr('Rank of entry (1 = highest)'), yTitle: T === 'heritability' ? tr('BLUE of {y}', { y: yt }) : tr('Adjusted mean of {y}', { y: yt }), xd: [0.5, pts.length + 0.5] };
    }
    if (T === 'finlay_wilkinson') return { pts: rows.map(r => ({ x: r.mean, y: r.slope, name: r.name })), xTitle: tr('Mean {y}', { y: yt }), yTitle: tr('Slope on the site mean'), line: 1 };
    if (T === 'stability_statistics') return { pts: rows.filter(r => fin(r.w)).map(r => ({ x: r.mean, y: r.w * 100, name: r.name })), xTitle: tr('Mean {y}', { y: yt }), yTitle: tr('Ecovalence (% of the interaction)') };
    if (T === 'waasb') return { pts: rows.map(r => ({ x: r.mean, y: r.waasb, name: r.name })), xTitle: tr('Mean {y}', { y: yt }), yTitle: tr('WAASB (lower is more stable)') };
    if (T === 'ammi') {
      if (!(pr.ipca || []).length) return null;
      const em = new Map((pr.environmentMeans || []).map(q => [q.environment, q.mean]));
      return { pts: rows.map(r => ({ x: r.mean, y: r.a1, name: r.name })).concat((pr.environmentScores || []).map(q => ({ x: em.get(q.environment), y: q.scores[0], name: q.environment, site: true }))),
        xTitle: tr('Mean {y}', { y: yt }), yTitle: tr('IPCA1 score'), line: 0 };
    }
    if (T === 'gge_biplot') {
      const c = pr.components || [];
      if (c.length < 2) return null;
      return { pts: rows.map(r => ({ x: r.a1, y: r.a2, name: r.name })).concat((pr.environmentCoordinates || []).map(q => ({ x: q.coordinates[0], y: q.coordinates[1], name: q.environment, site: true }))),
        xTitle: tr('PC1 ({s})', { s: pct(c[0].share) }), yTitle: tr('PC2 ({s})', { s: pct(c[1].share) }), vectors: true };
    }
    return null;
  }
  /* which points carry their name: every site, then the entries farthest from the middle (all of them when 15 or fewer) */
  function labelled(F) {
    const sites = F.pts.filter(q => q.site && !F.xd), ents = F.pts.filter(q => !sites.includes(q));
    if (sites.length + ents.length <= 15) return sites.concat(ents);
    if (F.xd) return ents.slice(0, 3).concat(ents.slice(-3));   /* ranked: the three highest and the three lowest */
    const mx = ents.reduce((s, q) => s + q.x, 0) / ents.length, my = ents.reduce((s, q) => s + q.y, 0) / ents.length;
    const sx = Math.max(1e-12, Math.max(...ents.map(q => Math.abs(q.x - mx)))), sy = Math.max(1e-12, Math.max(...ents.map(q => Math.abs(q.y - my))));
    return sites.slice(0, 15).concat(ents.slice().sort((a, b) => Math.hypot((b.x - mx) / sx, (b.y - my) / sy) - Math.hypot((a.x - mx) / sx, (a.y - my) / sy)).slice(0, 5));
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const F = pointsOf(x, tr);
    if (!F) return { none: true };
    F.pts = F.pts.filter(q => fin(q.x) && fin(q.y));
    if (F.pts.length < 2) return { none: true };
    const xs = F.pts.map(q => q.x), ys = F.pts.map(q => q.y).concat(F.line === undefined ? [] : [F.line]).concat(F.vectors ? [0] : []);
    const xd = F.xd || C.domainOf(F.vectors ? xs.concat([0]) : xs), yd = C.domainOf(ys);
    const tk = C.ticks(yd[0], yd[1], 5), dg = Math.max(0, -Math.floor(Math.log10(tk.step) + 1e-9)), l = Math.max(60, 34 + 7 * Math.max(...tk.values.map(v => C.num(v, dg).length)));
    const sc = C.scatter(F.pts.filter(q => !q.site).map(q => ({ x: q.x, y: q.y, tip: q.name + ': ' + sig(q.x) + ', ' + sig(q.y) })), th, w, h, { xDomain: xd, yDomain: yd, xTitle: F.xTitle, yTitle: F.yTitle, margin: { l, r: 16, t: 14, b: 40 } });
    const X = sc.x, Y = sc.y, esc = C.esc, left = X(xd[0]), right = X(xd[1]), top = Y(yd[1]), bottom = Y(yd[0]);
    let s = '';
    if (F.line !== undefined) s += `<line x1="${r1(left)}" x2="${r1(right)}" y1="${r1(Y(F.line))}" y2="${r1(Y(F.line))}" stroke="${th.muted}" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    /* the sites and an augmented design's checks: squares (and, on a GGE biplot, a line from the origin to each site) */
    for (const q of F.pts.filter(p => p.site)) {
      const px = X(q.x), py = Y(q.y);
      if (F.vectors) s += `<line x1="${r1(X(0))}" y1="${r1(Y(0))}" x2="${r1(px)}" y2="${r1(py)}" stroke="${th.series[1]}" stroke-width="1"/>`;
      s += `<rect x="${r1(px - 4.5)}" y="${r1(py - 4.5)}" width="9" height="9" fill="${th.series[1]}" stroke="${th.surface}" stroke-width="1.5"><title>${esc(q.name + ': ' + sig(q.x) + ', ' + sig(q.y))}</title></rect>`;
    }
    /* names beside their points (each 11 px), inside the plot, never over another name, a dot or square, or a site's line; tried at eight places
       around the point, near then farther; a name with no room is left out and the legend says so (fix round 1, finding 5) */
    const placed = [], marks = F.pts.map(q => { const px = X(q.x), py = Y(q.y); return [px - 5, py - 5, px + 5, py + 5]; });
    const segs = F.vectors ? F.pts.filter(q => q.site).map(q => [X(0), Y(0), X(q.x), Y(q.y)]) : [];
    const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const cuts = (b, [x1, y1, x2, y2]) => { const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 2)); for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return true; } return false; };
    const want = labelled(F);
    for (const q of want) {
      const px = X(q.x), py = Y(q.y), lab = String(q.name), wd = 6.2 * lab.length + 2, tries = [];
      for (const d of [7, 14, 22]) tries.push([px + d, py + 4, 'start'], [px - d, py + 4, 'end'], [px + d, py - d + 3, 'start'], [px - d, py - d + 3, 'end'], [px + d, py + d + 6, 'start'], [px - d, py + d + 6, 'end'], [px - wd / 2, py - d - 1, 'start'], [px - wd / 2, py + d + 11, 'start']);
      for (const [tx, ty, an] of tries) {
        const x0 = an === 'start' ? tx : tx - wd, box = [x0, ty - 10, x0 + wd, ty + 2];
        if (box[0] < left || box[2] > right || box[1] < top - 2 || box[3] > bottom + 2) continue;
        if (placed.some(b => meet(box, b)) || marks.some(b => meet(box, b)) || segs.some(g => cuts(box, g))) continue;
        placed.push(box); s += `<text x="${r1(tx)}" y="${r1(ty)}" text-anchor="${an}" fill="${th.ink}" font-size="11">${esc(lab)}</text>`; break;
      }
    }
    F.crowded = placed.length < want.length;
    return { svg: sc.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr, F), w, h };
  }
  /* n in the legend: entries, sites and plots (each fact once) */
  function capOf(x, tr, F) {
    const k = entriesOf(x), s = x.counts.env, v = { k, s, n: x.plots, y: yOf(x, tr), e: lowF(x.names.env) || tr('site') };
    const shown = F ? labelled(F).filter(q => !q.site || F.xd).length : 0, some = F && F.crowded ? ' ' + tr('Names with no room beside their point are left out; every entry is in the table.')
      : F && shown < F.pts.filter(q => !q.site || F.xd).length ? ' ' + (F.xd ? tr('Only the three highest and the three lowest are named; every entry is in the table.') : tr('Only the entries farthest out are named; every entry is in the table.')) : '';
    if (x.T === 'augmented_analysis') { const c = (x.pr.checks || []).length; return tr('{y}: the adjusted mean of each entry, highest first; squares are the {c} checks (n\u00a0=\u00a0{k} entries, {n} plots).', Object.assign({ c }, v)) + some; }
    if (x.T === 'incomplete_block_analysis') return tr('{y}: the adjusted mean of each entry, highest first (n\u00a0=\u00a0{k} entries, {n} plots).', v) + some;
    if (x.T === 'heritability') return tr('{y}: the BLUE of each entry, highest first (n\u00a0=\u00a0{k} entries, {n} plots).', v) + some;
    if (x.T === 'finlay_wilkinson') return tr('Each dot is one entry: its mean and its slope on the {e} mean; the dashed line is a slope of 1 (n\u00a0=\u00a0{k} entries, {s} sites, {n} plots).', v) + some;
    if (x.T === 'stability_statistics') return tr('Each dot is one entry: its mean and its share of the interaction (Wricke\'s ecovalence); lower is more stable (n\u00a0=\u00a0{k} entries, {s} sites, {n} plots).', v) + some;
    if (x.T === 'waasb') return tr('Each dot is one entry: its mean and its WAASB (n\u00a0=\u00a0{k} entries, {s} sites, {n} plots).', v) + some;
    if (x.T === 'ammi') return tr('AMMI1 biplot: dots are entries, squares are sites, by their mean and their first interaction score (n\u00a0=\u00a0{k} entries, {s} sites, {n} plots).', v) + some;
    return tr('GGE biplot: dots are entries, squares are sites with a line from the origin (n\u00a0=\u00a0{k} entries, {s} sites, {n} plots).', v) + some;
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 460, 320);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    if (r.none) return null;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  /* a long table of entries: the first ten, and where the rest are */
  function shortEl(el, t, tr) {
    if (t.rows.length <= SHOWN) return [tableEl(el, t)];
    return [tableEl(el, { head: t.head, rows: t.rows.slice(0, SHOWN) }), el('p', { class: 'noteline', 'data-more-rows': String(t.rows.length), text: tr('The {s} highest of {n} entries; see the table in the Report.', { s: SHOWN, n: t.rows.length }) })];
  }
  function view(p, kit) {
    const { el, tr } = kit, x = read(p, kit), ck = noteLines(x, tr), t = mainTable(x, tr);
    return { words: wordsOf(x, tr, eqP).map(w => R.P.main(w)), table: el('div', {}, ...shortEl(el, t, tr), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(s => el('li', { text: s }))) : null), figure: figure(x, kit) };
  }
  /* how the trial was analysed, in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    const n = x.names, pr = x.pr, v = { t: n.trt, b: n.block, r: n.rep, e: n.env };
    if (x.T === 'incomplete_block_analysis') return pr.blocks === 'fixed' ? (n.rep ? tr('Entries and {b} within {r} as fixed effects (least squares); F test of the entries adjusted for blocks', v) : tr('Entries and {b} as fixed effects (least squares); F test of the entries adjusted for blocks', v))
      : (n.rep ? tr('Entries fixed, {b} within {r} random (REML), {r} fixed; F test of the entries with Kenward-Roger degrees of freedom', v) : tr('Entries fixed, {b} random (REML); F test of the entries with Kenward-Roger degrees of freedom', v));
    if (x.T === 'augmented_analysis') return tr('Entries and {b} as fixed effects (least squares); new entries adjusted by the checks in their block', v);
    if (x.T === 'heritability') return tr('REML with entries random for the variances and BLUPs; entries fixed, with the same variances, for the BLUEs; {terms}', { terms: termWords(x, tr) });
    if (x.T === 'finlay_wilkinson') return tr('Least-squares regression of each entry\'s mean at each {e} on the {e} mean', { e: lowF(n.env) });
    if (x.T === 'stability_statistics') return tr('On the entry × {e} means: Eberhart-Russell slope and deviation, Wricke\'s ecovalence, Shukla\'s variance, AMMI stability value', { e: lowF(n.env) });
    if (x.T === 'ammi') return tr('Two-way ANOVA of entries and {e}, the interaction split by singular value decomposition; axes tested by Gollob\'s F', { e: lowF(n.env) });
    if (x.T === 'gge_biplot') return tr('Singular value decomposition of the entry × {e} means centred on each {e} mean; symmetric scaling', { e: lowF(n.env) });
    return tr('REML with {e} fixed and entries and entry × {e} random; WAASB from the interaction BLUPs; WAASBY with {r}% weight on the mean', { e: lowF(n.env), r: dfTxt(pr.weightResponse) });
  }
  /* the random terms of the heritability model, in words */
  function termWords(x, tr) {
    const n = x.names, out = [tr('random: entries')];
    if (n.env) out.push(n.env, tr('{a} × {b}', { a: tr('entries'), b: n.env }));
    const w = (a, b) => tr('{b} within {e}', { b: a, e: b }), rep = n.rep ? (n.env ? w(n.rep, n.env) : n.rep) : '';
    if (rep) out.push(rep);
    if (n.block) out.push(rep ? w(n.block, rep) : n.env ? w(n.block, n.env) : n.block);
    return out.join(', ');
  }
  /* the plots of each stratum in words (n per stratum, said the same way everywhere) */
  function countWords(x, tr) {
    const c = x.counts, out = [tr('{n} plots', { n: x.plots }), tr('{k} entries', { k: entriesOf(x) })];
    /* blocks are counted within their replicate or site (the hand-over's counts) */
    /* replicates with sites are counted within each site: "2 replicates at each of 4 sites", never the total (fix round 1) */
    const each = fin(c.rep) && fin(c.env) && c.rep % c.env === 0, reps = !fin(c.rep) ? '' : each ? tr('{r} replicates at each of {s} sites', { r: c.rep / c.env, s: c.env }) : tr('{r} replicates', { r: c.rep });
    if (fin(c.block)) out.push(reps ? tr('{b} blocks in {w}', { b: c.block, w: reps }) : tr('{b} blocks', { b: c.block }));
    else if (reps) out.push(reps);
    if (fin(c.env) && !each) out.push(tr('{s} sites', { s: c.env }));
    return out.join(', ');
  }
  function testRows(x, tr) {
    const pr = x.pr, rows = [], T = x.T, ut = x.ut, u2 = x.u2;
    const fRow = (name, t, d2) => [name, 'F(' + dfTxt(t.df1 !== undefined ? t.df1 : t.df) + ', ' + dfTxt(d2 !== undefined ? d2 : t.df2) + ') = ' + sig(t.F, 4) + ', ' + R.P.text(t.p, '', false)];
    if (T === 'incomplete_block_analysis' || T === 'augmented_analysis') {
      const t = pr.treatmentTest || {};
      if (fin(t.F)) rows.push(fRow(tr('Entries'), t));
      if (T === 'incomplete_block_analysis' && pr.sed) rows.push([tr('SED of two entries'), tr('mean {m}{ut}, smallest {a}{ut}, largest {b}{ut}', { m: sig(pr.sed.mean), a: sig(pr.sed.min), b: sig(pr.sed.max), ut })]);
      if (T === 'augmented_analysis' && pr.sed) [['checks', 'SED of two checks'], ['sameBlock', 'SED of two new entries in one block'], ['differentBlocks', 'SED of two new entries in different blocks'], ['newVsCheck', 'SED of a new entry and a check']]
        .forEach(([k, l]) => { if (fin(pr.sed[k])) rows.push([tr(l), sig(pr.sed[k]) + ut]); });
      if (T === 'augmented_analysis') rows.push([tr('Checks'), (pr.checks || []).join(', ')], [tr('New entries'), String(pr.newEntries)]);
      if (fin(pr.blockVariance)) rows.push([tr('Variance between blocks'), sig(pr.blockVariance) + u2]);
      if (fin(pr.residualVariance)) rows.push([tr('Residual variance'), sig(pr.residualVariance) + u2 + (fin(pr.residualDf) ? ' (' + dfTxt(pr.residualDf) + ' df)' : '')]);
    } else if (T === 'heritability') {
      const h = pr.heritability || {}, vc = pr.varianceComponents || {};
      rows.push([tr('Heritability to report'), h.toReport === 'entryMean' ? tr('standard (entry-mean); the trial is balanced') : tr('Cullis or Piepho-Möhring; the trial is not balanced')]);
      rows.push([tr('Standard (entry-mean)'), sig(h.entryMean, 4)], [tr('Standard, harmonic mean of replicates'), sig(h.entryMeanHarmonic, 4)], [tr('Cullis'), fin(h.cullis) ? sig(h.cullis, 4) : tr('not defined')], [tr('Piepho-Möhring'), sig(h.piephoMohring, 4)]);
      rows.push([tr('Variance between entries'), sig(vc.genotype) + u2]);
      (vc.terms || []).forEach(t => rows.push([tr('Variance of {t}', { t: termName(x, t.term, tr) }), sig(t.variance) + u2]));
      rows.push([tr('Residual variance'), sig(vc.residual) + u2], [tr('Overall mean'), sig(pr.mu) + ut], [tr('Mean variance of a BLUE difference'), sig(pr.meanVarBlueDifference) + u2], [tr('Mean PEV of a BLUP difference'), sig(pr.meanPevDifference) + u2]);
    } else if (T === 'ammi' || T === 'gge_biplot') {
      if (T === 'ammi' && fin(pr.replicates)) rows.push([tr('Plots per entry at each site'), String(pr.replicates)]);
      if (T === 'gge_biplot') rows.push([tr('Scaling'), tr('symmetric singular value partitioning, sites not scaled by their SD')]);
    } else if (T === 'stability_statistics') {
      if (fin(pr.errorMs)) rows.push([tr('Pooled error mean square'), sig(pr.errorMs) + u2 + ' (' + dfTxt(pr.errorDf) + ' df)'], [tr('Plots per entry at each site'), sig(pr.replicates, 3)]);
      rows.push([tr('Slope df'), dfTxt(pr.slopeDf)]);
    } else if (T === 'finlay_wilkinson') rows.push([tr('Slope df'), dfTxt(pr.df)]);
    else if (T === 'waasb') {
      const vc = pr.variance || {};
      rows.push([tr('Variance between entries'), sig(vc.genotype) + u2], [tr('Entry × site variance'), sig(vc.interaction) + u2], [tr('Residual variance'), sig(vc.residual) + u2]);
      rows.push([tr('Better values are'), pr.higherIsBetter === false ? tr('lower') : tr('higher')], [tr('Weight on the mean'), dfTxt(pr.weightResponse) + '%']);
      (pr.ipca || []).forEach(a => rows.push([tr('IPCA{k} share', { k: a.axis }), pct(a.share)]));
    }
    return rows;
  }
  const termName = (x, t, tr) => { const n = x.names, w = (a, b) => tr('{b} within {e}', { b: a, e: b });
    return t === 'E' ? n.env : t === 'G:E' ? tr('{a} × {b}', { a: tr('entries'), b: n.env }) : t === 'B' || t === 'R' ? (t === 'B' ? n.block : n.rep) : t === 'E:B' ? w(n.block, n.env) : t === 'E:R' ? w(n.rep, n.env)
      : t === 'R:B' ? w(n.block, n.rep) : t === 'E:R:B' ? w(n.block, w(n.rep, n.env)) : t; };
  function details(p, kit) {
    const { el, tr, kv } = kit, x = read(p, kit), rows = [[tr('Test'), how(x, tr)]].concat(testRows(x, tr));
    rows.push([tr('Plots counted'), countWords(x, tr)], [tr('Significance level'), String(x.alpha)]);
    const t = entryTable(x, tr), main = x.T === 'ammi' || x.T === 'gge_biplot' || x.T === 'heritability';
    return { data: [el('h3', { text: tr('Entries') })].concat(shortEl(el, t, tr)), test: [el('h3', { text: tr('Test') }), kv(rows)].concat(main ? [el('h3', { text: x.T === 'ammi' ? tr('Analysis of variance') : x.T === 'gge_biplot' ? tr('Components') : tr('Heritability') }), tableEl(el, mainTable(x, tr))] : []),
      unit: tr('Plot'), analysed: tr('{n} plots', { n: x.plots }), entered: tr('{n} rows', { n: fin(p.result.data.entered) ? p.result.data.entered : x.rows }) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals, groups: r.input.groups }, pr, c.test, c.alpha || 0.05, r.unit || {}, r.input.groups);
    x.m = m; x.left = r.unit && fin(r.unit.leftMissing) ? r.unit.leftMissing : 0;
    return x;
  }
  /* the exact method and its reference in Methods (brief of job stats-g3-s4) */
  const METHOD = {
    incomplete_block_analysis: x => (x.pr.blocks === 'fixed' ? 'an incomplete-block analysis with entries and blocks as fixed effects (intra-block analysis; John and Williams 1995) of a resolvable incomplete-block (alpha) design (Patterson and Williams 1976)'
      : 'an incomplete-block analysis with entries fixed and blocks random, fitted by REML (Patterson and Thompson 1971) with Kenward-Roger degrees of freedom (Kenward and Roger 1997), of a resolvable incomplete-block (alpha) design (Patterson and Williams 1976)'),
    augmented_analysis: () => 'the analysis of an augmented design with fixed blocks, the new entries adjusted by the checks repeated in every block (Federer 1956; Federer and Raghavarao 1975)',
    heritability: () => 'broad-sense heritability on an entry-mean basis by the standard formula, by Cullis, Smith and Coombes (2006) and by Piepho and Möhring (2007), with the variances fitted by REML with entries random, BLUEs with entries fixed and BLUPs with entries random (Henderson 1975; Schmidt et al. 2019)',
    finlay_wilkinson: () => 'Finlay-Wilkinson regression of each entry\'s mean at each site on the site mean (Finlay and Wilkinson 1963)',
    stability_statistics: () => 'stability statistics on the entry-by-site means: the Eberhart and Russell (1966) slope and deviation, Wricke\'s (1962) ecovalence, Shukla\'s (1972) stability variance and the AMMI stability value (Purchase, Hatting and van Deventer 2000)',
    ammi: () => 'the additive main effects and multiplicative interaction (AMMI) model (Gauch 1988; Zobel, Wright and Gauch 1988), each interaction axis tested by Gollob\'s (1968) F test',
    gge_biplot: () => 'a GGE biplot of the entry-by-site means centred on each site mean, with symmetric singular value partitioning (Yan, Hunt, Ma and Szlavnics 2000; Yan 2002)',
    waasb: () => 'the WAASB and WAASBY stability indices from a mixed model fitted by REML with entries and the entry × site interaction random (Olivoto et al. 2019)',
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), P = p => R.P.eq(p, '', false);
      const body = wordsOf(x, tr, P).concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      const t = entryTable(x, tr), tables = [];
      if (x.T === 'ammi' || x.T === 'gge_biplot' || x.T === 'heritability') { const m = mainTable(x, tr); tables.push({ columns: m.head, rows: m.rows }); }
      tables.push({ title: tr('Entries, highest mean first'), columns: t.head, rows: t.rows });
      return { tables, paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), cn = x.counts, n = x.names;
      const v = { n: x.plots, k: entriesOf(x), m: x.m.name, t: n.trt, b: n.block, r: n.rep, e: n.env, nb: cn.block, nr: cn.rep, ns: cn.env, nc: (x.pr.checks || []).length };
      const design = x.T === 'incomplete_block_analysis' ? (n.rep ? '{n} plots of {k} entries ({t}) were laid out in {nr} replicates, each split into incomplete blocks ({b}). ' : '{n} plots of {k} entries ({t}) were laid out in {nb} incomplete blocks ({b}). ')
        : x.T === 'augmented_analysis' ? '{n} plots were laid out in {nb} blocks ({b}): {nc} checks in every block and the other entries ({t}) once each. '
          : x.T === 'heritability' ? (n.env ? (n.block ? '{n} plots of {k} entries ({t}) were grown at {ns} sites ({e}), in blocks ({b}) within each. ' : '{n} plots of {k} entries ({t}) were grown at {ns} sites ({e}). ') : n.block ? '{n} plots of {k} entries ({t}) were laid out in {nb} blocks ({b}). ' : '{n} plots of {k} entries ({t}) were grown. ')
            : '{n} plots of {k} entries ({t}) were grown at {ns} sites or environments ({e}). ';
      return rich(design + '{m} was measured on each.', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{used} of {all} rows had a value and were used; the others are described in the supplementary information.', { used: x.rows, all: x.rows + x.left }) : tr('All {n} rows had a value and were used.', { n: x.rows });
    },
    figure(c, kit) { const x = ofReport(c, kit), F = pointsOf(x, kit.tr); if (!F) return null;
      const { C, th } = chartTheme(kit, true), fg = C ? figureOf(x, kit.tr, C, th, 460, 320) : null;   /* drawn, so the legend knows which names had room */
      return { label: kit.tr('Figure 1.'), caption: fg && fg.caption ? fg.caption : capOf(x, kit.tr, F) }; },
    /* the plot is the unit; which effects were fixed and which random (BLUE against BLUP) */
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), avg = x.rows > x.plots;
      const base = avg ? tr('The plot was the unit of analysis ({n} plots); the rows of a plot were averaged first.', { n: x.plots }) : tr('The plot was the unit of analysis ({n} plots).', { n: x.plots });
      /* heritability with no block, replicate or site column: the layout said (decision b) */
      const oneWay = x.T === 'heritability' && !x.names.block && !x.names.env ? ' ' + tr('There was no block, replicate or site column, so the plots of each entry were taken as its replicates (a one-way layout).') : '';
      const fx = x.T === 'incomplete_block_analysis' ? (x.pr.blocks === 'fixed' ? tr('The entries and the blocks were taken as fixed effects.') : tr('The entries were taken as fixed effects and the blocks as random effects.'))
        : x.T === 'augmented_analysis' ? tr('Checks are entries repeated in every block; they measure the differences between blocks, by which each new entry, grown once, is adjusted. Entries and blocks were taken as fixed effects.')
          : x.T === 'heritability' ? tr('The BLUEs take the entries as fixed effects; the BLUPs and the variances take them as random effects, so the BLUPs are drawn towards the overall mean. Heritability is on an entry-mean basis.')
            : x.T === 'waasb' ? tr('The entries and their interaction with the sites were taken as random effects, the sites as fixed.')
              : tr('Each statistic was worked out on the mean of each entry at each site.');
      return base + oneWay + ' ' + fx;
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return kit.tr('{w}; the plot the unit.', { w: countWords(x, kit.tr) }); },
    unitWords(c, kit) { return { one: kit.tr('plot'), many: kit.tr('plots') }; },
    methodName(c, kit) { const x = ofReport(c, kit); return kit.tr((METHOD[c.test] || (() => nameOf(c.test, kit.tr)))(x)); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const shape = GXE.has(x.T) && x.T !== 'waasb' ? tr('The statistics describe the entry × site means; the tests assume the deviations are normally distributed with the same spread for every entry')
        : tr('The analysis assumes the residuals are normally distributed with the same spread for every entry');
      return [row(tr('Independence'), tr('{w}. The plot is the unit', { w: countWords(x, tr) })), row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    tableTitle(c, kit, { rows, what }) { return what ? kit.tr('The {r} rows of the trial: {what}.', { r: rows, what }) : kit.tr('The {r} rows of the trial.', { r: rows }); },
    missingLine(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      return x.left ? tr('{k} rows were left out because a value was missing; nothing was filled in or estimated', { k: x.left }) : tr('None: all {n} rows have a value, and all were used', { n: x.rows });
    },
    effectRows(c, kit) {
      const { row, tr } = kit, x = ofReport(c, kit);
      return testRows(x, tr).map(([k, v]) => row(k, v));
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2, groups: r.input.groups }, pr, r.primary.test, 0.05, r.unit || {}, r.input.groups);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 320 / 460 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 460, 320) : null;
      if (!fg || fg.error || fg.none) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="460" height="320"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'trials', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, screen, reportDoc, ownCluster: true,
    noteLines, entryTable, mainTable, wordsOf, figureOf, capOf, pointsOf, labelled, countWords, termWords, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);
