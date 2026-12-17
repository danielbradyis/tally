// A yes or no from units that share holders (flies in vials), which the chooser summarises as a share of yes per holder, where the design
// has a clustered model (job dead-paths-e2, 6 Dec 2026; two science checks, tally/QUESTIONS.md 6 Dec 2026): Welch's t-test, Welch's ANOVA
// and the additive model chosen on the holder shares run as the engine's GEE logistic model on every row (engine/results/gee.mjs clustered:
// the holder the cluster, exchangeable working correlation, Mancl-DeRouen variance, t on G - p; each thing allowed for a main effect).
// A route (families/registry.js routes): the plan's test stays the chooser's, the hand-over runs engine id `clustered` (handover.js
// shareGee). Effect: the odds ratio of each group against the first with its 95% CI (Holm with 3 or more groups; the joint test as
// information). The page says G, the method, the df, that it can be conservative with few holders of equal size, and the engine's warnings.
// Numbers come only from the engine. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const OF = ['welch', 'welchanova', 'additive'];
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : Math.abs(v) >= 100 ? String(Math.round(v)) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const cap1 = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const pOf = (p, shown, below) => R.P.bound(`P${NB}=${NB}${R.P.text(p, shown, below)}`);
  const ci = (c, tr) => `${ratio(c.ci[0])} ${tr('to')} ${ratio(c.ci[1])}`;
  const hasCi = c => !!c && Array.isArray(c.ci) && c.ci.length === 2 && c.ci.every(fin);
  const list = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);

  /* ---------------- the engine ---------------- */
  const fits = (id, x) => (!isRec(x) || !Array.isArray(x.groups) || !Array.isArray(x.rows) ? 'bad_columns' : x.groups.length < 2 ? 'fewer_than_2_groups' : null);
  async function runs(A, id, inp, options, unit, call) {
    const primary = await call(A, 'clustered', inp, options), pr = primary.result, rho = pr && pr.ok && pr.model ? pr.model.alpha : null;
    /* job stats-g6-s1 (row 6.9): two groups, the Cox index (ln odds ratio / 1.65, a d-scale effect for a yes or no) of the second group against
       the first, its variance times the design effect of these holders (the engine's cox_index, WWC handbook 5.0 E.36 and E.37, the design effect WWC E.38 generalised to unequal sizes), with the
       exchangeable correlation the model just estimated as the ICC; the counts are of the rows the model used (1 yes, 0 no) */
    /* a working correlation below 0 is taken as 0, the usual floor of an ICC: no design effect then (decision 13, two independent reviewers,
       tally/docs/STATS-DECISIONS.md 10 Dec 2026); the index needs at least two holders, one yes and one no in each group, or the record says why */
    if (inp.groups.length === 2 && fin(rho) && rho < 1) {
      const icc = Math.max(0, rho);
      const arm = g => { const rs = inp.rows.filter(r => String(r.group) === String(g) && (r.value === 0 || r.value === 1)), by = new Map();
        for (const r of rs) by.set(String(r.holder), (by.get(String(r.holder)) || 0) + 1);
        return { events: rs.filter(r => r.value === 1).length, n: rs.length, sizes: [...by.values()] }; };
      const t = arm(inp.groups[1]), c = arm(inp.groups[0]);
      const few = (pr.checks || []).some(k => k && k.id === 'few_holders' && k.outcome === 'below');
      if (![t, c].every(q => q.sizes.length >= 2)) primary.coxIndex = { skipped: 'fewer_than_2_holders_in_a_group' };
      else if (![t, c].every(q => q.events >= 1 && q.events < q.n)) primary.coxIndex = { skipped: 'a_group_all_yes_or_all_no' };
      else primary.coxIndex = Object.assign(await call(A, 'cox_index', { treatment: { events: t.events, n: t.n }, control: { events: c.events, n: c.n } }, { cluster: { icc, sizes: [t.sizes, c.sizes] } }), { icc, rho, few });
    }
    return { primary, robustness: [], power: null, means: [] };
  }
  /* the Cox index with its interval, or null (prim: the planned run) */
  const coxOf = prim => { const k = prim && prim.coxIndex, q = k && k.result; return q && q.ok === true && fin(q.estimate) ? Object.assign({ icc: k.icc, rho: k.rho, few: k.few === true }, q) : null; };
  const coxText = (q, tr) => (hasCi(q) ? tr('{d} (95% CI {lo} to {hi})', { d: num(q.estimate, 2), lo: num(q.ci[0], 2), hi: num(q.ci[1], 2) }) : num(q.estimate, 2));
  /* one sentence for each fact: what the index is, the ICC (estimated here, treated as known; a negative estimate taken as 0), the design
     effect when the ICC is above 0, and, with an ICC of 0 or few holders, that the interval assumes this ICC */
  const coxHow = (q, x, tr) => {
    const v = { hs: x.hMany, de: num(q.designEffect, 2), icc: num(q.icc, 3), rho: num(q.rho, 3) }, neg = fin(q.rho) && q.rho < 0;
    /* shortened in fix round 1, the settled meaning kept: the ICC is this study's working correlation, a negative one taken as 0, and the interval assumes it */
    const icc = neg ? tr('ICC estimated at {rho}, taken as 0', v) : tr('ICC estimated at {icc}, treated as known', v),
      de = q.icc > 0 ? tr('the interval is widened by the design effect of the {hs} ({de})', v) : '',
      narrow = q.few ? tr('with few {hs}, the interval assumes this ICC and is likely too narrow', v) : q.icc === 0 ? tr('the interval assumes it and is likely too narrow') : '';
    return [tr('Log odds ratio over 1.65 (Cox 1970).'), [icc, de, narrow].filter(Boolean).join('; ') + '.',
      (q.warnings || []).includes('zero_cell_half_added_to_every_cell') ? tr('0.5 added to every count, as one is zero.') : ''].filter(Boolean).join(' ');
  };
  const COX_SKIP = { fewer_than_2_holders_in_a_group: 'Not given: it needs at least two {hs} in each group.', a_group_all_yes_or_all_no: 'Not given: it needs at least one yes and one no in each group.' };
  /* the Cox index row for All the details and the Report, the same words in both, or null when the route has none (more than two groups) */
  const coxRow = (prim, x, tr) => {
    const k = prim && prim.coxIndex, name = tr('Cox index, {a} against {b}', { a: x.names[1], b: x.names[0] });
    if (k && COX_SKIP[k.skipped]) return [name, tr(COX_SKIP[k.skipped], { hs: x.hMany })];
    const cx = coxOf(prim);
    return cx ? [name, coxText(cx, tr) + '. ' + coxHow(cx, x, tr)] : null;
  };
  /* what the result keeps of the input: each group's rows (1 yes, 0 no) and their holders, for the table and the figure */
  function input(b) {
    const x = b.input, cl = b.columns || {};
    const groups = x.groups.map(g => { const rs = x.rows.filter(r => String(r.group) === String(g));
      return { name: String(g), values: rs.map(r => r.value), holders: rs.map(r => String(r.holder)), hname: cl.holderName ? String(cl.holderName) : '' }; });
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  /* every row is the model's own data (the holder is its cluster): the rows per holder, so the Result page keeps them and never averages */
  const perUnit = (id, x) => { const h = x && Array.isArray(x.rows) ? x.rows.map(r => String(r.holder)) : []; return h.length ? h.length / new Set(h).size : 1; };
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.analysis === 'clustered' && pr.test && pr.test.alpha === an.alpha && pr.test.sided === 'two'
    && (an.k < 3 || (!!pr.effect.family && pr.effect.family.adjustment === 'holm' && pr.effect.pairs.length === an.pairs)));

  /* the page before the run: the columns, the groups, the holders per group, the answers (yes or no) and those left out */
  function screen(d, an, { tr, trn, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark).length, yn = v => /^(yes|no|y|n|true|false|1|0)$/i.test(String(v).trim());
    const per = g => String(new Set(live.filter(r => r.group === g && r.holder).map(r => r.holder)).size);
    return { card: tr('Compare a yes or no'), title: tr('Compare a yes or no'),
      heads: [tr('Columns'), tr('Groups'), d.holder ? tr('{u}: how many per group', { u: d.holder }) : tr('Per group'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol].concat(d.holder ? [d.holder] : []).join(', '), d.order.join(', '), list(d.order.map(per)), out ? trn(out, '1 left out', '{n} left out') : tr('None')],
      checks: [[!!d.holder, d.holder ? tr('Every row with its {h}: the {h} is the cluster', { h: d.holder.toLowerCase() }) : tr('A column of holders')],
        [d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })], [live.length > 0 && live.every(r => yn(r.value)), tr('Answers yes or no')]] };
  }

  /* ---------------- the plan ---------------- */
  const blocksOf = c => (Array.isArray(c.blockRoles) ? c.blockRoles.filter(b => b && b.role !== 'covariate').length : Number.isInteger(c.blocks) ? c.blocks : 0);
  /* a share of yes per holder, one thing compared, nothing else changed; the additive model with its things allowed for; with 3 or more groups each
     against the control the user named, else every pair (engine option pairs 'all'), Holm-adjusted */
  const plans = (c, g) => { const k = c.k || g.length, bl = blocksOf(c);
    return OF.includes(c.id) && c.summary === 'share' && c.factors === 'one' && k >= 2 && k === g.length && (c.id === 'additive' || (c.id === 'welch') === (k === 2))
      && (c.id === 'additive' ? bl >= 1 : !bl) && !c.start && !c.log && !c.reps && !c.slope && !c.period && !c.inTurn && !c.mixed && !c.family && !c.sexWithin; };
  /* pairs: how many the plan compares (plan.js gives it for a route), so two groups read as one odds ratio */
  const planWords = (id, { control, pairs }, tr) => (control
    ? tr('Logistic model with the holder as the cluster (GEE, exchangeable, Mancl-DeRouen variance, t on the holders less the coefficients): the odds ratio of each group against {c}, Holm-adjusted, two-sided', { c: control })
    : pairs > 1 ? tr('Logistic model with the holder as the cluster (GEE, exchangeable, Mancl-DeRouen variance, t on the holders less the coefficients): the odds ratio of every pair of groups, Holm-adjusted, two-sided')
      : tr('Logistic model with the holder as the cluster (GEE, exchangeable, Mancl-DeRouen variance, t on the holders less the coefficients): the odds ratio, two-sided'));
  const planCompares = (c, g, k, canRun) => { const control = canRun && k > 2 && c.follow === 'control' && c.controlNamed !== false ? g[0] : '';
    return { control, pairs: k > 2 ? (control ? k - 1 : k * (k - 1) / 2) : 1 }; };
  /* every pair (3 or more groups and no control named): the plan's own count words */

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, a = p.plan.answers, s = PL().subj(a);
    return Object.assign(core(pr, D, s, colName(D.measureCol) || D.measure, colName(D.groupCol), tr), { R0 });
  }
  /* the facts the Result page and the report share: the engine's result pr, the groups' rows D.groups, the words for one s, the measure y and the factor F */
  function core(pr, D, s, y, F, tr) {
    const g0 = (D.groups || [])[0] || {}, W = root.TallySheet, h1 = lower1(colName(D.holder || g0.hname || '') || tr('holder')), md = pr.model || {};
    const pairs = pr.effect.pairs || [Object.assign({}, pr.effect, { t: pr.test.value, df: pr.test.df, p: pr.test.p, shown: pr.test.shown, belowFloor: pr.test.belowFloor })];
    return { D, pr, s, one: s.one, many: s.many, hOne: h1, hMany: W && W.plural ? W.plural(h1) : h1 + 's', y: y || tr('yes'), F: F || tr('group'),
      names: (pr.groups || []).map(g => String(g.name)), pairs, md, blocks: Array.isArray(md.blocks) ? md.blocks.map(colName) : [], alpha: (pr.test && pr.test.alpha) || 0.05 };
  }
  /* "the share of flies that climbed" (a measure named by what happened), else "the share of flies with {y}" (review round 1) */
  const shareOf = (x, tr) => { const y = lower1(x.y); return /ed$/.test(y) ? tr('share of {many} that {y}', { many: x.many, y }) : tr('share of {many} with {y}', { many: x.many, y }); };
  const methodOf = (x, tr) => tr('GEE logistic model with the {h} as the cluster (exchangeable, Mancl-DeRouen variance; {G} {hs}, t on {df} degrees of freedom)',
    { h: x.hOne, hs: x.hMany, G: x.md.G, df: x.md.df });
  const allowed = (x, tr) => (x.blocks.length ? tr('allowing for {b} (main effects, no interaction)', { b: list(x.blocks.map(lower1), tr) }) : '');
  /* the engine's warnings in words: few holders (MD can be conservative), unequal holder sizes, a configuration not checked */
  function cautions(x, tr) {
    const out = [], ck = x.pr.checks || [], w = x.pr.warnings || [];
    out.push(tr('The robust variance can be conservative with few {hs} of equal size', { hs: x.hMany }));
    if (w.includes('unequal_cluster_sizes')) out.push(tr('{Hs} differ in size (coefficient of variation {cv}), which makes the interval less exact', { Hs: cap1(x.hMany), cv: num(x.md.clusterSizeCV, 2) }));
    if (x.pr.validated !== 'reference') out.push(tr('This form of the model is not checked against a reference tool'));
    return out;
  }
  /* the Result paragraph (job share-figure-build, 6 Dec 2026; readability rules, tally/docs/jobs/readability-2026-12-06): the finding first in the
     user's words with the model's estimated share of each group in %, then the odds ratio with its 95% CI and P; the model, t, the joint test and
     the cautions are in All the details */
  const pct = v => (fin(v) ? num(100 * v, 0) + '%' : '');
  function words(x, kit) {
    const { tr } = kit, T = x.pr.test, k = x.names.length, ctl = x.names[0], G = x.pr.groups || [], est = G.map(g => g.marginal), has = est.every(fin);
    const allPairs = x.pairs.some(q => q.of[1] !== 0), S = shareOf(x, tr), by = x.blocks.length ? ', ' + allowed(x, tr).replace(/ \(main effects, no interaction\)$/, '') : '';
    const ciP = (q, p) => (hasCi(q) ? tr('95%{nb}CI {r}; {p}', { nb: NB, r: ci(q, tr), p }) : p);
    if (k === 2) {
      const q = x.pairs[0], sig = fin(T.p) && T.p < x.alpha, up = q.estimate > 1, v = { s: S, a: x.names[1], c: ctl, by, pa: pct(est[1]), pc: pct(est[0]) };
      const first = has ? (sig && up ? tr('The {s} was higher in the {a} group than in the {c} group{by}: an estimated {pa} against {pc}.', v) : sig ? tr('The {s} was lower in the {a} group than in the {c} group{by}: an estimated {pa} against {pc}.', v)
        : tr('The {s} did not differ significantly between the {a} and {c} groups{by}: an estimated {pa} and {pc}.', v))
        : (sig && up ? tr('The {s} was higher in the {a} group than in the {c} group{by}.', v) : sig ? tr('The {s} was lower in the {a} group than in the {c} group{by}.', v) : tr('The {s} did not differ significantly between the {a} and {c} groups{by}.', v));
      const r = { or: ratio(q.estimate), rest: ciP(q, pOf(T.p, T.shown, T.belowFloor)) };
      return [R.P.bound(first + ' ' + (sig && up ? tr('The odds were {or} times as high ({rest}).', r) : tr('Odds ratio {or} ({rest}).', r)))];
    }
    const sig = x.pairs.some(q => fin(q.pHolm) && q.pHolm < x.alpha), each = list(x.names.map((n, i) => tr('{p} in {g}', { p: pct(est[i]), g: n })), tr);
    const first = sig ? (has ? tr('The {s} differed between the groups{by}: an estimated {each}.', { s: S, by, each }) : tr('The {s} differed between the groups{by}.', { s: S, by }))
      : (has ? tr('The {s} did not differ significantly between the groups{by}: an estimated {each}.', { s: S, by, each }) : tr('The {s} did not differ significantly between the groups{by}.', { s: S, by }));
    const item = q => `${allPairs ? tr('{a} against {b}', { a: x.names[q.of[0]], b: x.names[q.of[1]] }) : x.names[q.of[0]]} ${ratio(q.estimate)}`
      + (hasCi(q) ? ` (${ciP(q, fin(q.pHolm) ? pOf(q.pHolm, q.pHolmShown, false) : '')})` : ` (${tr('estimate only')})`);
    const ors = (allPairs ? tr('Odds ratios for every pair of groups (P adjusted for several comparisons)') : tr('Odds ratios against {c} (P adjusted for several comparisons)', { c: ctl })) + ': ' + x.pairs.map(item).join('; ') + '.';
    return [R.P.bound(first + ' ' + ors)];
  }
  /* each group: the rows, the holders and the yes (%) */
  function tableData(x, tr) {
    const gs = x.D.groups || [];
    return { head: [x.F, cap1(x.many), cap1(x.hMany), tr('{y} (%)', { y: cap1(x.y) })],   /* the rows are the subjects (flies), n is the holders: never headed n */
      rows: gs.map(g => { const yes = g.values.filter(v => v === 1).length; return [g.name, String(g.values.length), String(new Set(g.holders).size), `${yes} (${num(g.values.length ? 100 * yes / g.values.length : 0, 0)})`]; }) };
  }

  /* ---------------- the figure: each holder's share (dots) and each group's estimated share (a bar), in % ----------------
     job share-figure-build (6 Dec 2026; mockup two-groups A, then the evidence check and the manager's decision of 6 Dec 2026, tally/QUESTIONS.md):
     one dot of one size per holder, tied shares side by side, the bold bar the model's estimated share of each group (engine groups[j].marginal),
     no interval on it and no effect panel (the odds ratio is in the words). marksOf is the one place that says what the bar is. */
  const marksOf = x => (x.pr.groups || []).map(g => (fin(g.marginal) ? { at: g.marginal } : null));
  const holdersOf = g => { const by = new Map(); g.values.forEach((v, i) => { const h = g.holders[i]; if (!by.has(h)) by.set(h, { yes: 0, n: 0 }); const q = by.get(h); q.n++; if (v === 1) q.yes++; });
    return [...by.values()].map(q => ({ share: q.yes / q.n, n: q.n })); };
  const legendOf = (x, tr) => { const gs = x.D.groups || [], hs = gs.map(g => new Set(g.holders).size), same = hs.every(h => h === hs[0]);
    const n = same ? tr('n = {k} {hs} a group: {list}', { k: hs[0], hs: x.hMany, list: gs.map(g => tr('{g} {n} {many}', { g: g.name, n: g.values.length, many: x.many })).join(', ') })
      : gs.map((g, i) => tr('{g}: {k} {hs}, {n} {many}', { g: g.name, k: hs[i], hs: x.hMany, n: g.values.length, many: x.many })).join('; ');
    /* no bar without the model's estimate (science review, 6 Dec 2026) */
    const v = { s: cap1(shareOf(x, tr)), h: x.hOne, n };
    return marksOf(x).some(Boolean) ? tr('{s} (%) in each {h} ({n}); tied dots sit side by side. Bar: estimated share (model).', v) : tr('{s} (%) in each {h} ({n}); tied dots sit side by side.', v); };
  /* sized: with its width and height in mm (the report's Word file and export; job report-routes), w and h in mm */
  const svgOf = (x, tr, sized) => { const F = root.TallyShareFigure, gs = x.D.groups || []; if (!F || !gs.length) return null;
    const g = F.groups({ groups: gs.map(g => ({ name: g.name, holders: holdersOf(g) })), marks: marksOf(x), yTitle: cap1(shareOf(x, tr)) + ' (%)', label: legendOf(x, tr) });
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(g.svg), mm = v => Math.round(v * 25.4 / 96 * 10) / 10, w = vb ? mm(Number(vb[1])) : null, h = vb ? mm(Number(vb[2])) : null;
    return { svg: sized && w ? g.svg.replace('<svg xmlns="http://www.w3.org/2000/svg"', `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm"`) : g.svg, w, h }; };

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), t = tableData(x, tr), g = svgOf(x, tr);
    const table = el('div', { class: 'ftab' }, el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))),
      el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el('td', { text: c, class: i < 1 ? 'lv' : null })))))));
    const figure = g ? el('figure', { class: 'rfig', 'data-share': 'groups' }, el('div', { class: 'svgbox', svg: g.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legendOf(x, tr)), kit.editLink ? kit.editLink() : null)
      : el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
    return { words: words(x, kit), table, figure };
  }
  const testWords = (x, tr) => methodOf(x, tr) + (x.blocks.length ? '; ' + allowed(x, tr) : '') + '; ' + tr('two-sided');
  const refTool = (x, tr) => (x.pr.validated !== 'reference' ? tr('no') : x.blocks.length || x.pairs.some(q => q.of[1] !== 0) ? tr('statsmodels') : tr('R (gee, geepack)'));
  const effOf = (x, tr) => x.pairs.map(q => [tr('Odds ratio, {a} against {b}', { a: x.names[q.of[0]], b: x.names[q.of[1]] }), `${ratio(q.estimate)}` + (hasCi(q) ? `, 95% CI ${ci(q, tr)}` : ` (${tr('estimate only')})`)
    + (fin(q.t) ? `; t(${x.md.df}) = ${num(q.t, 2)}` : '') + (fin(q.pHolm) ? `; ${tr('P (Holm) = {p}', { p: R.P.text(q.pHolm, q.pHolmShown, false) })}` : fin(q.p) ? `; P = ${R.P.text(q.p, q.shown, q.belowFloor)}` : '')]);
  function details(p, kit) {
    const { tr, kv } = kit, x = facts(p, kit), pr = x.pr, sens = pr.sensitivity || {};
    const rows = [[tr('Test'), testWords(x, tr)],
      [tr('Planned as'), tr('a share of yes per {h}, compared by the model of every {one} with the {h} as the cluster (decided 6 Dec 2026)', { h: x.hOne, one: x.one })],
      [cap1(x.hMany), String(x.md.G)], [tr('Working correlation'), num(x.md.alpha, 3)], [tr('Dispersion'), num(x.md.dispersion, 3)], [tr('Significance level'), String(x.alpha)],
      /* the base model is checked against R (engine/gee/NOTES.md); things allowed for and every pair only against statsmodels (tests/dead-paths-e2-refs.py) */
      [tr('Checked against a reference tool'), refTool(x, tr)]];
    const same = (pr.checks || []).find(c => c.id === 'holders_all_one_outcome');
    if (same && same.value > 0) rows.push([tr('{Hs} with one answer for every {one}', { Hs: cap1(x.hMany), one: x.one }), tr('{n} of {N}', { n: same.value, N: same.of })]);
    if (sens.result && Array.isArray(sens.result.pairs)) rows.push([tr('Sensitivity model, independence working correlation (fixed in advance)'), sens.result.pairs.map(q => `${x.names[q.of[0]]} ${ratio(q.estimate)}` + (hasCi(q) ? ` (${ci(q, tr)})` : '')).join('; ')]);
    /* moved from the Result paragraph (job share-figure-build): the estimated shares, the joint test and the cautions */
    if (pr.groups && pr.groups.every(g => fin(g.marginal))) { const sv = pr.groups.map(g => `${g.name} ${num(100 * g.marginal, 1)}%`).join('; ');
      /* with things allowed for, the share is averaged over the rows' own levels of them (science review, 6 Dec 2026) */
      rows.push([tr('Estimated share (model)'), x.blocks.length ? tr('{v} (averaged over the rows’ {b})', { v: sv, b: list(x.blocks.map(lower1), tr) }) : sv]); }
    const T = pr.test;
    if (x.names.length > 2 && T && T.statistic === 'F' && fin(T.p)) rows.push([tr('Joint test of the groups (information only)'), `F(${T.df[0]}, ${T.df[1]}) = ${num(T.value, 2)}, ${pOf(T.p, T.shown, T.belowFloor)}`]);
    if (x.names.length > 2) rows.push([tr('Several comparisons'), tr('P Holm-adjusted; intervals not adjusted')]);
    rows.push([tr('Cautions'), cautions(x, tr).join('. ') + '.']);
    const eff = effOf(x, tr), cx = coxRow(x.R0.primary, x, tr);
    if (cx) eff.push(cx);
    return { data: [], test: [kit.el('h3', { text: tr('Test') }), kv(rows), kit.el('h3', { text: tr('Effect sizes') }), kv(eff)], analysed: kit.trn(pr.counts.total, '1 row', '{n} rows', {}) };
  }

  /* ---------------- the report and the Word file (registry.js reportDoc; job report-routes, 6 Dec 2026): the Result page's words and numbers ---------------- */
  /* the facts from the writer's context c: the engine's result and the rows with their holders (input above), the report's words for one */
  const ofReport = (c, kit) => { const m = c.measures[0], r = kit.R(c, m); return core(r.primary.result, { groups: r.input.groups }, { one: c.one, many: c.many }, colName(m.name), c.fOne ? cap1(c.fOne) : '', kit.tr); };
  const italicP = t => String(t).split(/(\bP)(?=[\s\u00a0]?[=<(])/).map((q, i) => (i % 2 ? { text: q, italic: true } : q)).filter(q => q !== '');
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableData(x, tr);
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [italicP(words(x, kit).join(' ')), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    figure: (c, kit) => ({ label: kit.tr('Figure 1.'), caption: legendOf(ofReport(c, kit), kit.tr) }),
    testRow: (c, kit) => testWords(ofReport(c, kit), kit.tr),
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), same = (x.pr.checks || []).find(q => q.id === 'holders_all_one_outcome');
      return [row(tr('Independence'), tr('The {many} in one {h} are not independent of each other, so the model takes the {h} as the cluster: {G} {hs}, each {one} analysed with its {h}', { many: x.many, one: x.one, h: x.hOne, hs: x.hMany, G: x.md.G })),
        row(tr('Working correlation'), num(x.md.alpha, 3)), row(tr('Dispersion'), num(x.md.dispersion, 3))]
        .concat(same && same.value > 0 ? [row(tr('{Hs} with one answer for every {one}', { Hs: cap1(x.hMany), one: x.one }), tr('{n} of {N}', { n: same.value, N: same.of }))] : [])
        .concat([row(tr('Cautions'), cautions(x, tr).join('. ')), row(tr('Checked against a reference tool'), refTool(x, tr))]);
    },
    effectRows: (c, kit) => { const x = ofReport(c, kit), cx = coxRow(kit.R(c, c.measures[0]).primary, x, kit.tr);
      return effOf(x, kit.tr).map(r => kit.row(r[0], r[1])).concat(cx ? [kit.row(cx[0], cx[1])] : []); },
    /* the Methods and the first rows of the supplementary information: the {many} shared {hs}, the {h} the cluster, never "how they were housed is not known" */
    unitSentence: (c, kit) => { const x = ofReport(c, kit); return kit.tr('The {n} {many} shared {G} {hs}; the model takes the {h} as the cluster, so n is the number of {hs}.', { n: c.total, many: x.many, G: x.md.G, hs: x.hMany, h: x.hOne }); },
    groupsUnit: (c, kit) => { const x = ofReport(c, kit); return kit.tr('{k} {fs}: {per}. The {h} is the cluster of the model', { k: c.k, fs: c.fMany, h: x.hOne,
      per: (x.D.groups || []).map(g => kit.tr('{g} {n} {many} in {k} {hs}', { g: g.name, n: g.values.length, many: x.many, k: new Set(g.holders).size, hs: x.hMany })).join(', ') }); },
    methodName: (c, kit) => kit.tr('GEE logistic model with the {h} as the cluster', { h: ofReport(c, kit).hOne }),
    question: (c, kit) => kit.tr('Whether the {s} differs between the {fs}', { s: shareOf(ofReport(c, kit), kit.tr), fs: c.fMany }),
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok || !r.input) return { ok: false, reason: tr('no figure is drawn for this test') };
      const f = inp.plan.factor || {}, u = inp.plan.unit || {}, x = core(pr, { groups: r.input.groups }, { one: u.one || tr('unit'), many: u.many || tr('units') }, colName(m.name), f.one ? cap1(f.one) : '', tr);
      const g = svgOf(x, tr, true); if (!g) return { ok: false, reason: tr('no figure is drawn for this test') };
      const w = Math.min(pageW || g.w, g.w), h = Math.round(g.h * w / g.w * 10) / 10;
      return { ok: true, svg: g.svg.replace(/ width="[^"]*mm" height="[^"]*mm"/, ` width="${w}mm" height="${h}mm"`), page: { w, h } };
    },
  };

  R.register({ id: 'clusteredyn', tests: {}, routes: { clustered: { input: { kind: 'variables' }, report: true, of: OF } }, names: { clustered: 'Logistic model with the holder as the cluster (odds ratio)' },
    fits, runs, view, details, input, perUnit, screen, plans, planWords, planCompares, plannedAs, reportDoc, ownCluster: true });
})(typeof window !== 'undefined' ? window : globalThis);
