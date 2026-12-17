/* Tally plan: the sample-size route for every design the Plan can describe beyond the seven of plan-seal.js (plan-novice L7, 10 Dec 2026).
   routeOf(a, an) names the sizing design id (engine/results/samplesize-means.mjs and samplesize-other.mjs) from the planned test and the
   Plan's answers; page() asks only the fields that design needs, takes every number the Plan already has, offers "Not sure" last on every
   field (never preselected; it leaves the planning value to the engine, which reports it as a convention) and records a.sizing
   (docs/jobs/plan-novice-2026-12-10/CONTRACTS.md). Every visible word goes through tr(); every typed value is read as a number and shown as text.
   Global: TallyRouting { routeOf, page, DESIGN_WORDS }. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr } = root.TALLY_T;
  const PL = () => root.TallyPlan, TS = () => root.TallySizing;
  const cap = w => w.charAt(0).toUpperCase() + w.slice(1);
  const ansId = (a, q) => { const x = a.flow && a.flow.answers && a.flow.answers[q]; return x && typeof x.id === 'string' ? x.id : ''; };
  const ansNum = (a, q) => { const x = a.flow && a.flow.answers && a.flow.answers[q]; if (!x) return null; const v = TS().numOf(x.v !== undefined ? x.v : x.text !== undefined ? x.text : typeof x === 'object' ? '' : x); return v; };

  /* l3h: {many} per {holder}: the person's own answer (o_per_holder) before a.per, which the flow fills from n / holders or the pack's default */
  const perOf = a => { const v = ansNum(a, 'o_per_holder'); return Number.isInteger(v) && v >= 1 ? v : Number(a.per); };
  /* the kind of the main measure (number, count, yesno, score, time, category): the pack's kind, or o_kind for a typed measure; '' unknown */
  const mainKind = a => {
    const f = a.flow || {}, ans = f.answers || {}, om = ans.o_measures || {}, ids = Array.isArray(om.ids) ? om.ids : [];
    let m = ansId(a, 'q_main'); if (!m || m === 'several') { const aim = ansId(a, 'q_aim'); m = aim.indexOf('m_') === 0 ? aim.slice(2) : ''; }
    if (!m) m = ids[0] || (om.text ? 'typed0' : '');
    if (/^typed/.test(m)) { const k = ansId(a, 'o_kind'); return k && k !== 'nd' ? k : ''; }
    const packs = root.TRIAL_PACKS || {}, pk = packs[f.pack], list = pk && Array.isArray(pk.measures) ? pk.measures : [];
    const x = list.find(y => y && y.id === m); return x && typeof x.kind === 'string' ? x.kind : '';
  };

  /* ---------- which design: the planned test and the answers ---------- */
  function routeOf(a, an) {
    if (!an || !an.id) return null;
    const c = (a.flow && a.flow.choice) || {}, g = PL().groupsOf(a), id = an.id, k = an.k || c.k || g.length, hold = PL().unitIsHolder(a);
    const purpose = ansId(a, 'q_purpose');   /* only the user's own aim: never a one-sided direction */
    const layout = ['pairedt', 'wilcoxon', 'logpairedt'].includes(id) ? 'paired' : ['xover', 'logxover', 'xoverrank', 'crossover3'].includes(id) ? 'crossover' : 'parallel';
    if (['equivalence', 'noninferiority'].includes(purpose) && ['welch', 'student', 'pairedt', 'xover', 'onesample', 'logwelch'].includes(id)) return { design: purpose, k: 2, layout: layout === 'crossover' ? 'crossover' : layout };
    if (purpose === 'variance' && ['welch', 'student', 'logwelch', 'mannwhitney'].includes(id)) return { design: 'variance', k: 2 };
    /* L9: sized for the comparisons reported (QUESTIONS.md, "sizing 3+ groups when the analysis compares pairs"): each against one control by
       Dunnett; every pair at alpha / m (mult 'holm'); the overall F only when the analysis is the F test alone */
    /* additive (groups with blocks such as runs or batches, no interaction; QUESTIONS.md, 2026-12-10 plan-novice): sized as the comparison of the
       treatment factor alone (k 2 and k 3 or more alike): the SD is the SD within blocks and the block degrees of freedom are ignored
       (negligible unless blocks are many and n small) */
    /* l3h: two groups with blocks are the two-group comparison itself (plan-seal.js sizes 'groups', the same n as the omnibus F with 1 df) */
    if (id === 'additive' && k === 2) return null;
    if (['anova', 'welchanova', 'logwelchanova', 'additive'].includes(id) && k >= 3) {
      if (an.control || (c.follow === 'control' && c.controlNamed !== false)) return { design: 'many_vs_control', k };
      const all = k * (k - 1) / 2, overall = an.pairs === 0 || c.follow === 'overall';
      return overall ? { design: 'anova', k, mult: 'omnibus' } : { design: 'anova', k, mult: 'holm', pairs: Number.isInteger(an.pairs) && an.pairs >= 1 && an.pairs <= all ? an.pairs : all };
    }
    if (id === 'kruskal' && k >= 3) return { design: 'rank2', k };
    if (id === 'mannwhitney' && !hold) return { design: 'rank2', k: 2 };
    if (id === 'logwelch') return { design: 'log_ratio', k: 2 };
    if (['twoway', 'logtwoway'].includes(id)) {
      const second = Math.max(2, Math.round(ansNum(a, 'q_second_n') || 2)), first = k % second === 0 && k / second >= 2 ? k / second : Math.max(2, k);
      return { design: ansId(a, 'q_line') === 'yes' ? 'interaction' : 'factorial', levels: [first, second], k: first * second };
    }
    if (['rmanova', 'logrmanova', 'friedman'].includes(id)) return { design: 'repeated', times: Math.max(2, k), groups: 1, k: 1 };
    if (id === 'mixedanova') return { design: 'repeated', times: null, groups: Math.max(2, k), k: Math.max(2, k) };
    if (['xover', 'logxover', 'xoverrank', 'crossover3'].includes(id)) return { design: 'crossover', treatments: Math.max(2, id === 'crossover3' ? k : 2), k: 1 };
    /* l3h (QUESTIONS.md, 2026-12-10 plan-novice l3h): whole holders treated and a yes or no outcome (one share per holder) or a count
       (one mean per holder, then ranks) are sized as proportions or counts in holders, with the design effect */
    if (hold && (c.summary === 'share' || mainKind(a) === 'yesno') && ['welch', 'student', 'welchanova', 'anova', 'fisher', 'chisq'].includes(id)) return { design: 'cluster_prop', k: Math.max(2, k) };
    if (hold && mainKind(a) === 'count' && ['mannwhitney', 'kruskal', 'welch', 'student', 'welchanova', 'anova'].includes(id)) return { design: 'cluster_counts', k: Math.max(2, k) };
    if (hold && (c.reps || ansId(a, 's_pool_any') === 'yes') && ['welch', 'student', 'welchanova', 'anova'].includes(id)) return { design: 'three_level', k: Math.max(2, k) };
    /* l3h: nested: each reading is one mixed sample of several {many} (s_pool_any yes, s_pool_n of them) and the treatment is not given to
       whole holders: the mixed samples are counted, sized on their means by the design effect (QUESTIONS.md, 2026-12-10 plan-novice l3h) */
    if (!hold && ansId(a, 's_pool_any') === 'yes' && ['welch', 'student', 'welchanova', 'anova'].includes(id)) {
      const m = ansNum(a, 's_pool_n');
      return { design: 'nested', k: Math.max(2, k), pool: true, ...(Number.isInteger(m) && m >= 1 ? { m } : {}) };
    }
    if (id === 'pearson' && Number(c.blocks) > 0) return { design: 'partial_cor', q: Number(c.blocks), k: 1 };
    if (id === 'pearson' && ansId(a, 'o_amounts') === 'amounts') return { design: 'regression', p: 1 + Number(c.blocks || 0), k: 1 };
    if (id === 'spearman') return { design: 'spearman', k: 1 };
    if (['kappa', 'wkappa'].includes(id)) return { design: 'kappa', k: 1 };
    if (['chisq', 'chisqgof'].includes(id)) return { design: 'chisq', k: Math.max(2, k), goodness: id === 'chisqgof' };
    if (id === 'nbreg') return hold ? { design: 'cluster_counts', k: Math.max(2, k) } : { design: 'counts', k: 2 };
    if (['kaplanmeier', 'stratlogrank', 'icluster', 'vialfrailty'].includes(id)) {
      if (k > 2) return { design: 'survival_k', k };
      if (k === 2 && ansId(a, 'q_nph') === 'yes') return { design: 'survival_nph', k: 2 };
      if (k === 2 && ansId(a, 's_start') === 'several') return { design: 'survival_accrual', k: 2 };
    }
    if (['coxinteraction', 'cox3'].includes(id)) return { design: 'survival_k', k: Math.max(2, k) };
    return null;
  }

  /* the one convention a.sizing names: a table or planning value before the losses allowance (losses come after the table's value) */
  const primaryConv = all => all.find(c => c && c.what !== 'loss') || all[0] || null;

  /* ---------- the fields each design asks ---------- */
  /* kind: 'num' (above zero), 'int' (whole number), 'share' (percentage, 0 to 100 exclusive), 'prob' (0 to 1 exclusive).
     ns: 'omit' leaves the field to the engine's own planning value; { send, what, ref } sends that value and records it as a convention */
  const CONV = 'a convention, not your field\'s evidence';
  const F = {
    difference: { label: 'Smallest difference that matters', unit: 'u', kind: 'num', pair: 'sd' },
    margin: { label: 'The largest difference you would still call no difference', unit: 'u', kind: 'num', pair: 'sd' },
    sd: { label: 'Spread between {many} (SD)', unit: 'u', kind: 'num', note: 'sdse', pair: true },
    r: { label: 'How alike two measurements of the same {one} are (correlation)', kind: 'prob', note: 'pairedr', plan: 'r' },
    icc: { label: 'Likeness within a {holder} (ICC)', kind: 'prob', note: 'icc' },
    r2: { label: 'Share of the variation the predictors explain (%)', unit: '%', kind: 'share', plan: 'r2', scale: 100 },
    pcor: { label: 'Smallest correlation that matters, allowing for the other measures', kind: 'prob', plan: 'r' },
    corr: { label: 'Smallest correlation that matters', kind: 'prob', plan: 'r' },
    ratio: { label: 'Smallest ratio between the groups that matters (for example 1.5)', kind: 'num', plan: 'ratio' },
    cv: { label: 'Spread between {many} as a share of the average (%)', unit: '%', kind: 'share', plan: 'cv', scale: 100, ns: { send: 0.5, what: 'cv', ref: CONV } },
    varianceRatio: { label: 'Smallest ratio between the two spreads that matters', kind: 'num', plan: 'varianceRatio' },
    rate1: { label: 'Average count per {one} in the comparison group', kind: 'num', plan: 'rate1', ns: { send: 5, what: 'rate1', ref: CONV } },
    rateRatio: { label: 'Smallest ratio between the two average counts that matters', kind: 'num', plan: 'rateRatio' },
    cols: { label: 'How many different outcomes there are', kind: 'int', min: 2, plan: 'cols', ns: { send: 2, what: 'cols', ref: CONV } },
    hazardRatio: { label: 'Smallest ratio of the chance of the event that matters (for example 0.5)', kind: 'num', plan: 'hazardRatio' },
    controlDead: { label: 'With the event by the end, comparison group', unit: '%', kind: 'share', plan: 'controlDead', scale: 100 },   /* l3h: the comparison group's share (QUESTIONS.md, "survival defaults") */
    duration: { label: 'How long each {one} is followed', kind: 'num', plan: 'duration', ns: { send: 24, what: 'duration', ref: CONV } },
    controlMedian: { label: 'Typical time to the event in the comparison group (same unit of time)', kind: 'num', plan: 'controlMedian', ns: { send: 12, what: 'controlMedian', ref: CONV } },
    accrual: { label: 'Time over which {many} join (same unit of time)', kind: 'num', plan: 'accrual', ns: { send: 12, what: 'accrual', ref: CONV } },
    delay: { label: 'Time before the treatment starts to work (same unit of time)', kind: 'num', plan: 'delay', ns: { send: 3, what: 'delay', ref: CONV, with: [{ key: 'accrual', send: 12, what: 'accrual' }, { key: 'hazardRatio', send: 0.5, what: 'hazard ratio after the delay' }] } },
    kappa1: { label: 'Agreement you expect between the raters (kappa)', kind: 'prob', plan: 'kappa1', ns: { send: 0.6, what: 'kappa1', ref: CONV, with: [{ key: 'kappa0', send: 0.4, what: 'kappa0' }] } },
    unitsPerSubcluster: { label: 'Readings per {one}', kind: 'int', plan: 'unitsPerSubcluster', ns: { send: 3, what: 'unitsPerSubcluster', ref: CONV } },
    m: { label: '{many} per {holder}', kind: 'int', plan: 'm', note: 'deff', ns: { send: 5, what: 'm', ref: CONV } },
    times: { label: 'How many times each {one} is measured', kind: 'int', min: 2, plan: 'times', ns: { send: 3, what: 'times', ref: CONV } },
    loss: { label: 'Expected losses before the end (%)', unit: '%', kind: 'share', zero: true, note: 'loss', ns: { send: 10, what: 'loss', ref: 'Not sure: 10%' } },
  };
  const EFFECT = ['difference', 'sd'];
  const FIELDS = {
    anova: [...EFFECT], many_vs_control: [...EFFECT], factorial: [...EFFECT], interaction: [...EFFECT],
    repeated: [...EFFECT, 'r'], crossover: [...EFFECT, 'r'], nested: [...EFFECT, 'm', 'icc'], three_level: [...EFFECT, 'unitsPerSubcluster'],
    regression: ['r2'], partial_cor: ['pcor'], log_ratio: ['ratio', 'cv'], variance: ['varianceRatio'],
    rank2: [...EFFECT], spearman: ['corr'], counts: ['rate1', 'rateRatio'], chisq: ['cols'], survival_k: ['hazardRatio', 'controlDead'],
    survival_nph: ['duration', 'controlMedian', 'delay'], survival_accrual: ['duration', 'controlMedian', 'accrual', 'hazardRatio'],
    equivalence: ['margin', 'sd'], noninferiority: ['margin', 'sd'], kappa: ['kappa1'], cluster_prop: ['m', 'icc'], cluster_counts: ['m', 'rate1', 'rateRatio', 'icc'],
  };
  const DESIGN_WORDS = {
    anova: 'Several groups compared', many_vs_control: 'Each group against one control', factorial: 'Two things varied together', interaction: 'Whether one thing changes the effect of another',
    repeated: 'The same {many} measured several times', crossover: 'Each {one} gets every treatment in turn', nested: '{holders} given the treatment', three_level: '{holders}, with repeated readings of each {one}',
    regression: 'How a measurement changes with another', partial_cor: 'A correlation allowing for other measures', log_ratio: 'A ratio between the groups', variance: 'A difference in spread',
    rank2: 'A comparison of ranks', spearman: 'A rank correlation', counts: 'Counts compared', chisq: 'Outcomes compared between groups', survival_k: 'Time to an event in several groups',
    survival_nph: 'Time to an event when the effect starts late or fades', survival_accrual: 'Time to an event when {many} join over time', equivalence: 'Showing there is no important difference',
    noninferiority: 'Showing the new one is not worse than the old', kappa: 'Agreement between raters', cluster_prop: 'Yes or no outcomes in {holders}', cluster_counts: 'Counts in {holders}',
  };
  const NO_HOLDER = new Set(['anova', 'many_vs_control', 'factorial', 'interaction', 'repeated', 'crossover', 'regression', 'partial_cor', 'log_ratio', 'variance', 'spearman', 'counts', 'chisq', 'survival_k', 'survival_nph', 'survival_accrual', 'equivalence', 'noninferiority', 'kappa']);

  /* the fields of a route: those the Plan does not already give (never asked twice) */
  function fieldsFor(z, a) {
    let list = FIELDS[z.design].slice();
    if (z.times) list = list.filter(x => x !== 'times');
    if (z.design === 'repeated' && !z.times) list.unshift('times');
    const per = perOf(a);
    if (z.pool) { if (z.m) list = list.filter(x => x !== 'm'); }   /* l3h: mixed samples: m is the {many} in one sample (s_pool_n), never a.per */
    else if (['nested', 'cluster_prop', 'cluster_counts'].includes(z.design) && Number.isInteger(per) && per >= 1) list = list.filter(x => x !== 'm');
    if (z.design === 'rank2' && PL().unitIsHolder(a)) { if (!(per >= 1)) list.push('m'); list.push('icc'); }
    return list;
  }
  const readVal = (f, v) => {
    const t = String(v || '').trim().replace(/,/g, '.'); if (!/^\d+(\.\d+)?$/.test(t)) return null; const x = Number(t);
    if (f.kind === 'int') return Number.isInteger(x) && x >= (f.min || 1) ? x : null;
    if (f.kind === 'share') return (f.zero ? x >= 0 : x > 0) && x < 100 ? x : null;   /* L8: losses may be 0 */
    if (f.kind === 'prob') return x > 0 && x < 1 ? x : null;
    return x > 0 ? x : null;
  };

  /* the plan for the engine from the values: null while a field is still empty */
  function planFor(z, a, list, state) {
    const o = { design: z.design, alpha: Number(a.alpha || 0.05), power: Number(a.power || 90) / 100 };
    if (z.k >= 2) o.k = z.k;
    if (z.mult) { o.multiplicity = z.mult; if (z.mult === 'holm') o.comparisons = z.pairs; }   /* L9 */
    if (z.levels) o.levels = z.levels;
    if (z.design === 'repeated') { o.groups = z.groups; if (z.times) o.times = z.times; }
    if (z.design === 'crossover') o.treatments = z.treatments;
    if (z.design === 'regression') o.p = z.p;
    if (z.design === 'partial_cor') o.q = z.q;
    if (z.design === 'chisq') o.rows = z.k;
    if (z.layout && z.layout !== 'parallel') o.layout = z.layout;
    if (PL().unitIsHolder(a) && !NO_HOLDER.has(z.design)) o.unit = 'holders';
    /* L6c: ranks are sized per holder only when the holder is the unit (a.per alone, from housing, made a subject-level plan count holders) */
    /* survival_accrual: the engine's default scale, the log hazard ratio (l3h round 2, two science reviewers; QUESTIONS.md) */
    if (z.pool) { if (z.m) o.m = z.m; }
    else if (['nested', 'cluster_prop', 'cluster_counts', 'rank2', 'three_level'].includes(z.design) && (z.design !== 'rank2' || PL().unitIsHolder(a))) { const per = perOf(a); if (Number.isInteger(per) && per >= 1) { if (z.design === 'three_level') o.subclustersPerCluster = per; else o.m = per; } }
    const used = [], pend = [];
    for (const key of list) {
      const f = F[key], st = state[key]; if (!st) return null;
      if (st.ns) { if (f.ns && f.ns.send !== undefined) { put(o, key, f.ns.send, f); used.push(key); for (const w of f.ns.with || []) if (o[w.key] === undefined) o[w.key] = w.send; } continue; }
      const v = readVal(f, st.v); if (v === null) return null;
      put(o, key, f.scale ? v / f.scale : v, f);
    }
    /* an effect needs its spread too: a "Not sure" on either leaves both to the engine's convention (f, d or 0.5 SD) */
    for (const [d, s] of [['difference', 'sd'], ['margin', 'sd']]) if (list.includes(d) && list.includes(s) && (o[pk(d)] === undefined || o.sd === undefined)) { delete o[pk(d)]; if (d === 'difference' || d === 'margin') delete o.sd; }
    if (list.includes('sd') && !list.includes('difference') && !list.includes('margin')) { /* sd alone is never sent */ delete o.sd; }
    return o;
  }
  const pk = key => key === 'pcor' || key === 'corr' ? 'r' : key === 'r2' ? 'r2' : key;
  function put(o, key, v, f) { o[pk(key)] = v; if (key === 'm' && o.design === 'rank2') o.m = v; }

  /* ---------- the page ---------- */
  function page(host, ctx, back0, z) {
    const p = ctx.project, a = p.plan.answers, s = PL().subj(a), holder = PL().holderName(a), holders = PL().holdersName(a), u = a.standardised ? tr('SD') : PL().diffUnit(a.unit);
    const NV = { many: s.many, one: s.one, holder, holders };
    const T = TS(), startFinal = a.nPlan ? a.n : null; let kept = false;
    const back = () => { back0(); };
    const list = fieldsFor(z, a).concat(['loss']);
    const state = {}; for (const k of list) state[k] = { v: '', ns: false };
    if (state.difference && readVal(F.difference, a.smallest) !== null) state.difference.v = String(a.smallest);   /* L8: the Plan's own smallest difference */
    state.loss = a.flowLoss ? (a.flowLoss === 'ns' ? { v: '', ns: true } : { v: String(a.flowLoss), ns: false }) : state.loss;
    const power = el('input', { class: 'sz', 'data-key': 'power', value: String(a.power || '90'), inputmode: 'decimal', 'aria-label': tr('Power') });
    power.addEventListener('change', () => { const v = power.value.trim(); if (/^\d+(\.\d+)?$/.test(v) && Number(v) > 0 && Number(v) < 100) { a.power = v; ctx.save(); draw(); } else power.value = String(a.power || '90'); });
    if (!a.power) a.power = '90';
    /* L9: plans of 3 or more groups sized by their comparisons get the spread table of "Not sure" and the paper card (plan-sizing.js) */
    const tabled = z.design === 'many_vs_control' || (z.design === 'anova' && z.mult === 'holm'), syncs = {};
    let pick = null, sdSrc = null;
    if (tabled && !a.standardised && readVal(F.sd, a.sd) !== null) { state.sd.v = String(a.sd); sdSrc = a.sdSource && a.sdSource.form !== 'raw' ? JSON.parse(JSON.stringify(a.sdSource)) : null; }
    const nsBox = el('div', { class: 'szx' });
    const paperBox = tabled ? T.paperCard({ a, s, u: PL().diffUnit(a.unit), paired: false, done: (v, src) => { state.sd.v = root.TallyPlanSeal.sdText(v); state.sd.ns = false; sdSrc = { ...src }; pick = null; syncs.sd(); draw(); } }) : null;
    const say = el('div', { class: 'szsay', 'aria-live': 'polite' }), conv = el('div', { class: 'szconvs' }), use = el('button', { type: 'button', class: 'btn primary big', 'data-act': 'route-use', hidden: true });
    const rows = list.map(key => {
      const f = F[key], st = state[key];
      const lab = key === 'm' && z.pool ? '{many} in one mixed sample' : f.label;
      const inp = el('input', { class: 'sz', 'data-key': key, value: st.v, inputmode: 'decimal', 'aria-label': tr(lab, NV) });
      const nsb = el('button', { type: 'button', class: 'lnk', 'data-ns': key, 'aria-pressed': String(st.ns), text: tr('Not sure') });
      const sync = () => { inp.value = st.ns ? tr('Not sure') : st.v; inp.readOnly = st.ns; nsb.setAttribute('aria-pressed', String(st.ns)); };
      const fresh = () => { if (key === 'sd' || key === 'difference') { pick = null; if (key === 'sd') sdSrc = null; } };
      inp.addEventListener('change', () => { st.v = inp.value.trim(); st.ns = false; fresh(); sync(); draw(); });
      inp.addEventListener('focus', () => { if (st.ns) { st.ns = false; st.v = ''; fresh(); sync(); } });
      nsb.addEventListener('click', () => { st.ns = true; st.v = ''; fresh(); sync(); draw(); });
      sync(); syncs[key] = sync;
      const unit = f.unit === 'u' ? u : f.unit || '';
      return el('label', { class: 'szf' }, el('b', { text: tr(lab, NV) }), ...(f.note ? [T.note(f.note, NV)] : []), el('span', { class: 'szb' }, inp, unit ? el('u', { text: unit }) : null), nsb);
    });
    const panel = el('div', { class: 'szp' }, ...rows, el('label', { class: 'szf' }, el('b', { text: tr('Power') }), T.note('power'), T.note('alpha', NV), el('span', { class: 'szb' }, power, el('u', { text: '%' }))), use);
    host.replaceChildren(el('div', { class: 'pg plan size', 'data-route': z.design },
      el('h1', { text: tr('Sample size (power analysis)') }),
      el('p', { class: 'szq', text: tr('How many do you need? {w}', { w: tr(z.pool ? 'Mixed samples, each from several {many}' : DESIGN_WORDS[z.design], NV) }) }),
      el('div', { class: 'szrow' }, el('div', { class: 'szl' }, say, conv), panel), nsBox, paperBox,
      el('div', { class: 'nextrow' }, el('button', { type: 'button', class: 'lnk', text: tr('Back to the plan'), onclick: back }))));
    let seq = 0;
    /* L9: "Not sure" on the difference or the spread: the table of plan-sizing.js, each n from this page's own sizing; the marked row
       (or the one picked) is used. Returns { plan, conv }, or null (no table) */
    async function nsTable(o, my) {
      /* each against a control: Dunnett takes seconds per n, so its "Not sure" keeps the engine's d 0.5 without a table */
      if (!tabled || z.design === 'many_vs_control' || !(state.difference.ns || state.sd.ns)) { nsBox.replaceChildren(); return null; }
      const diff = state.difference.ns ? null : readVal(F.difference, state.difference.v), kind = diff === null ? 'd' : 'sd';
      const base = { ...o }; delete base.difference; delete base.sd; delete base.d; delete base.loss;
      const res = kind === 'sd' ? await T.call('plannovice', { op: 'sdTable', design: 'groups', k: z.k, difference: diff, sds: [diff, 2 * diff, 3 * diff], alpha: o.alpha, power: o.power })
        : await T.call('plannovice', { op: 'convention', family: 'two_groups', k: z.k, alpha: o.alpha, power: o.power });
      if (!res || !res.ok || my !== seq) return null;
      const val = r => kind === 'sd' ? r.sd : r.value, at = r => kind === 'sd' ? { difference: diff, sd: r.sd } : { d: r.value };
      for (const r of res.table) { const x = await T.call('samplesize', { ...base, ...at(r) }); if (!x || !x.ok || my !== seq) return null; r.n = x.perGroup; }
      const i = pick && pick.kind === kind ? res.table.findIndex(r => val(r) === pick.value) : -1, row = res.table[i >= 0 ? i : res.marked], marked = i < 0 || i === res.marked;
      const unitW = PL().diffUnit(a.unit), per = tr('{many} per group', { many: cap(s.many) });
      nsBox.replaceChildren(T.pickTable({ res, head: kind === 'sd' ? [unitW ? tr('Spread, SD ({u})', { u: unitW }) : tr('Spread (SD)'), per] : [tr('Smallest difference (SD)'), per],
        cells: r => String(val(r)), onPick: r => { pick = { kind, value: val(r) }; draw(); } }));
      return { plan: at(row), conv: { what: kind, value: val(row), ref: marked ? res.ref : tr('chosen from a table of values'), marked } };
    }
    async function draw() {
      const o = planFor(z, a, list, state), my = ++seq;
      if (paperBox) paperBox.hidden = !!(state.sd.v && !state.sd.ns);
      if (!o) nsBox.replaceChildren();
      if (!o) { say.replaceChildren(el('span', { text: tr('Fill in every number, or choose "Not sure", to see the sample size.') })); conv.replaceChildren(); use.hidden = true; return; }
      const loss = state.loss.ns ? 0.1 : (readVal(F.loss, state.loss.v) || 0) / 100;
      if (loss > 0) o.loss = loss; delete o.loss_;
      say.replaceChildren(el('span', { class: 'later-note', text: tr('Working it out…') }));
      const tab = await nsTable(o, my); if (my !== seq) return;
      if (tab) Object.assign(o, tab.plan);
      let r = await T.call('samplesize', o);
      if (my !== seq) return;
      /* L3f: a crossover is sized per sequence by the engine, but every subject takes every treatment: the number to recruit is the subjects in all (QUESTIONS.md, 2026-12-10 plan-novice) */
      if (r && r.ok && (z.design === 'crossover' || z.layout === 'crossover')) r = { ...r, perGroup: r.total, perGroupFinal: r.totalFinal !== undefined ? r.totalFinal : r.total };
      if (!r || !r.ok) { say.replaceChildren(el('span', { class: 'qerr', text: tr('Tally could not work this out from these numbers.') })); conv.replaceChildren(); use.hidden = true; return; }
      const unitW = r.unit === 'holders' ? (z.pool ? tr('mixed samples') : holders) : r.unit === 'pairs' ? s.many : s.many, single = r.total === r.perGroup;
      const fin = r.perGroupFinal !== undefined ? r.perGroupFinal : r.perGroup, tot = r.totalFinal !== undefined ? r.totalFinal : r.total;
      const words = [single ? tr('{n} {many} are needed.', { n: r.perGroup, many: unitW }) : tr('{n} {many} per group, {t} in all.', { n: r.perGroup, many: unitW, t: r.total })];
      if (r.events) words.push(tr('About {e} events are needed.', { e: Math.ceil(r.events) }));
      if (loss > 0) words.push(single ? tr('Allowing for {l}% lost before the end: start with {n} {many}.', { l: Math.round(loss * 1000) / 10, n: fin, many: unitW }) : tr('Allowing for {l}% lost before the end: start with {n} {many} per group.', { l: Math.round(loss * 1000) / 10, n: fin, many: unitW }));
      if (z.mult === 'holm' && z.pairs > 1) words.push(tr('Each of the {n} comparisons is made at {a} divided by {n}.', { n: z.pairs, a: o.alpha }));
      for (const w of r.warnings || []) if (typeof w === 'string' && /few/.test(w)) words.push(tr('With so few {many} the result rests on very few numbers.', { many: unitW }));
      say.replaceChildren(el('span', { 'data-route-n': String(r.perGroup), 'data-route-total': String(r.total), text: words.join(' ') }));
      const cs = r.conventions && r.conventions.length ? r.conventions : r.convention ? [r.convention] : [];
      /* L3f: "Not sure" on the ratio leaves the effect to the engine's own standardised d, in which the spread cancels: it is sent (the engine needs one) but not recorded as a planning value */
      const own = list.filter(k => state[k].ns && F[k].ns && F[k].ns.send !== undefined && !(k === 'cv' && z.design === 'log_ratio' && state.ratio.ns)).flatMap(k => [{ what: F[k].ns.what, value: F[k].ns.send, ref: F[k].ns.ref }, ...(F[k].ns.with || []).map(w => ({ what: w.what, value: w.send, ref: F[k].ns.ref }))]);
      const all = []; for (const c of [...cs, ...own, ...(tab ? [tab.conv] : [])]) if (c && !all.some(x => x.what === c.what)) all.push(c);
      conv.replaceChildren(...(all.length ? [el('p', { class: 'pdl' }, el('span', { text: tr('Planning values used: {x}. A convention, not your field\'s evidence.', { x: all.map(c => tr('{w} {v}', { w: tr(WHATW[c.what] || c.what), v: c.value })).join('; ') }) }), T.note('convention'))] : []));
      use.hidden = false;
      use.textContent = single ? tr('Use {n} {many}', { n: fin, many: unitW }) : tr('Use {n} {many} per group', { n: fin, many: unitW });
      use.onclick = () => {
        a.n = String(fin); if (loss > 0) a.nPlan = String(r.perGroup); else delete a.nPlan;
        a.sizeDesign = z.design; a.sizeTotal = String(tot); a.sizeSubjects = r.totalSubjects !== undefined ? String(r.totalSubjects) : ''; a.detect = ''; kept = true;
        const cv = {}; for (const c of all) cv[c.what] = { what: c.what, value: c.value, ref: c.ref || tr(CONV), ...(c.marked !== undefined ? { marked: c.marked } : {}) };
        /* L9: the spread and where it came from, as plan-seal.js keeps them */
        if (tabled) {
          const sdUsed = tab && tab.conv.what === 'sd' ? tab.conv.value : !state.sd.ns && readVal(F.sd, state.sd.v) !== null ? Number(state.sd.v) : null;
          if (sdUsed !== null) { if (String(sdUsed) !== String(a.sd)) delete a.paperData; a.sd = String(sdUsed); delete a.standardised; }
          const src = tab && tab.conv.what === 'sd' ? { form: 'guess', method: 'sd_table', quality: 'guess', browne: false, sd: sdUsed } : sdSrc;
          if (src) a.sdSource = JSON.parse(JSON.stringify(src)); else if (!a.paperData) delete a.sdSource;
        }
        if (state.loss.ns) cv.loss = { what: 'loss', value: 10, ref: tr('Not sure: 10%') };
        if (Object.keys(cv).length) a.conventions = cv; else delete a.conventions;
        const assumes = (r.assumes || []).map(id => ({ id, label: root.TallyPlanSeal ? root.TallyPlanSeal.assumeLabel(id, a) : tr('an assumption of the method'), value: null }));
        if (z.id === 'additive') assumes.push({ id: 'blocks_within', label: tr('SD within blocks; block df ignored (negligible unless blocks are many and n small)'), value: null });
        for (const c of all) assumes.push({ id: c.what, label: tr(WHATW[c.what] || c.what), value: c.value });
        a.sizing = { design: z.design, method: r.method, unit: r.unit === 'subjects' && (z.design === 'crossover' || z.design === 'repeated') ? 'subjects' : r.unit, perGroup: r.perGroup, total: r.total, loss, perGroupFinal: fin, totalFinal: tot, assumes,
          convention: all.length ? (pc => ({ what: pc.what, value: pc.value, ref: pc.ref || CONV }))(primaryConv(all)) : null, ...(all.length ? { conventions: JSON.parse(JSON.stringify(cv)) } : {}), sdSource: tabled && a.sdSource ? JSON.parse(JSON.stringify(a.sdSource)) : null };
        const Q = root.TallyQuestions; if (Q && Q.chosenTotal && r.unit !== 'holders') Q.chosenTotal(tot);
        ctx.save(); back0();
      };
    }
    const WHATW = { sd: 'SD', f: 'f', d: 'd', f2: 'f2', r: 'r', icc: 'ICC', cv: 'spread as a share', rate1: 'average count', cols: 'outcomes', duration: 'follow-up time', controlMedian: 'typical time', accrual: 'joining time', delay: 'time before it works', kappa0: 'kappa to test against', 'hazard ratio after the delay': 'hazard ratio after the delay',
      kappa1: 'kappa', unitsPerSubcluster: 'readings per unit', m: 'per holder', times: 'times measured', paired_r: 'correlation', interaction_difference_of_differences_sd: 'difference of differences (SD)', variance_ratio: 'variance ratio', 'rate ratio': 'rate ratio',
      'hazard ratio': 'hazard ratio', 'share with the event': 'share with the event', "Cohen's w": 'w', "Cohen's h": 'h', 'equivalence margin': 'margin (SD)', 'equivalence margin (non-inferiority)': 'margin (SD)', 'standardised difference d': 'd', 'correlation r': 'r', 'share rated yes': 'share rated yes', 'share in the comparison group': 'share in the comparison group', loss: 'losses' };
    draw();
  }

  root.TallyRouting = { routeOf, primaryConv, page, DESIGN_WORDS, FIELDS, planFor };
})(typeof globalThis !== 'undefined' ? globalThis : this);
