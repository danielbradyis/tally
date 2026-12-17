/* Tally plan (Oscail Office), design plan P2 (released 22 Nov 2026): the summary after the last question of the
   question flow (rows with a tick when answered and a pencil that opens the question), and "Review and seal".
   The test is the one the question flow's own chooser picked (TrialChoice.choose, tools/session-tester/choice.js; map:
   choice-map.md) from what the user said, never asked of the user. Question wording follows the question set
   (tools/session-tester/questions.json: o_org, o_measures, n_groups, o_reach) and plan P2.
   Sample size (power) and the seal are in TallyPlanSeal (plan-seal.js); this file only shows their rows.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr, trn } = root.TALLY_T, I = root.TallyIcons;
  const ic = (n, cls) => el('span', { class: 'i' + (cls ? ' ' + cls : ''), svg: I.svg(n) });

  /* words for the thing each row is about, from the answers */
  /* every plural through the sheet's one rule (sheet.js plural: "fly", "flies"); a simple s only where the sheet is not loaded (job report-routes) */
  const plural = w => (root.TallySheet && typeof root.TallySheet.plural === 'function' ? root.TallySheet.plural(w) : w.endsWith('s') ? w : w + 's');
  const subj = a => {
    if (a.subject) return { one: String(a.subject), many: String(a.subjects || plural(String(a.subject))) };   /* the field pack's own words (question flow) */
    const o = String(a.org || '').trim().toLowerCase();
    if (!o) return { one: tr('subject'), many: tr('subjects') };   /* the neutral pack's own words (field.js), never a guess at animals */
    if (/silkworm/.test(o)) return { one: tr('larva'), many: tr('larvae') };
    if (/mouse|mice/.test(o)) return { one: tr('mouse'), many: tr('mice') };
    return { one: o, many: plural(o) };
  };
  const list = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1];
  const unitShort = u => { const m = /\(([^)]+)\)/.exec(u || ''); return m ? m[1] : (u || ''); };
  /* a difference between percentages is in percentage points */
  const diffUnit = u => unitShort(u) === '%' ? tr('percentage points') : unitShort(u);
  const groupsOf = a => Array.isArray(a.groups) ? a.groups : [];

  /* the unit of analysis follows from sharing: a treatment given to a whole cage makes the cage the unit; "Not sure" on o_reach
     counts each holder as one (plan-novice L4d, tally/QUESTIONS.md 10 Dec 2026) */
  const reachNotSure = a => { const f = a.flow && a.flow.answers; return !!(f && f.o_reach && f.o_reach.id === 'nd' && ((f.o_differs && f.o_differs.id === 'yes') || a.differs === 'yes')); };   // o_reach is asked only when something is given on purpose
  const unitIsHolder = a => a.share === 'yes' && (a.whole === 'yes' || reachNotSure(a));
  /* the user's own word for what holds the units; "cage" only while no word of theirs (a.holder, or a place word) says otherwise */
  const holderName = a => String(a.holder || '').trim() || (a.placeWord ? tr('holder') : tr('cage'));
  const holdersName = a => String(a.holders || '').trim() || (a.holder ? plural(String(a.holder)) : a.placeWord ? tr('holders') : tr('cages'));
  /* The planned analysis.
     From the question flow: the test the flow's own chooser picked (a.flow.choice, written by qflow.js from
     TrialChoice.choose; decision of 22 Nov 2026, pipeline/tally-v2/QUESTIONS.md). The row, the seal and the result
     page all read this one object, so they cannot name different tests. canRun says whether this trial version can run
     exactly that test: a test a family file registers (families/registry.js), as the chooser names it, that the family
     says it runs as chosen (its plans: for the independent groups, nothing added: no start value, no further terms, no
     holder means, no repeats, one main result). Otherwise the result page says so and runs nothing in its place.
     Without the flow (a plan from before it): the chooser's table for the number of groups, as before. */
  const fams = () => root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./families/registry.js') : null);
  const famOf = id => { const R = fams(); return R ? R.of(id) : null; };
  /* the extra checks the plan lists for a test: its family's */
  const extra = id => { const F = famOf(id); return F ? F.tests[id].extra.slice() : undefined; };
  const ALPHA = 0.05;   /* the chooser plans every test two-sided at the 5% level, Holm for the follow-up comparisons */
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  /* the planned comparisons (the control group, if any, and how many): the test's family's; a test no family runs is
     counted as the family of plans made before the question flow counts it */
  function compares(id, c, g, k, canRun) {
    const R = fams(), F = (R && R.of(id)) || (R && R.of(R.oldPlan(k)));
    return F && F.planCompares ? F.planCompares(c, g, k, canRun) : { control: '', pairs: 0 };
  }
  function wording(id, control, on) {
    const F = famOf(id);
    return F && F.planWords ? F.planWords(id, { control, on }, tr) : '';
  }
  function finish(o) {
    /* a family whose one test is not "one comparison" says what it is (families/registry.js planCount): two factors, one correlation, one table test */
    /* a family whose comparisons against a control carry its own adjustment (families/posthoc.js Dunnett: ownControl) words them itself, never Holm */
    const F = o.id ? famOf(o.id) : null, own = F && F.planCount && ((!o.control && o.pairs === 1) || (!!o.control && F.ownControl === true)) ? F.planCount(o.id, { alpha: o.alpha, control: o.control }, tr) : null;
    const level = o.control ? tr('Significance level {a}, {n} comparisons against {c}', { a: o.alpha, n: o.pairs, c: o.control })
      : trn(o.pairs, 'Significance level {a}, one comparison', 'Significance level {a}, {n} pairwise comparisons', { a: o.alpha });
    o.comparisons = o.control ? tr('{n} comparisons against {c}, Holm-adjusted', { n: o.pairs, c: o.control }) : trn(o.pairs, 'One comparison', '{n} pairs, Holm-adjusted', {});
    if (own) { o.comparisons = own.comparisons; }
    o.lines = o.canRun ? [o.test, own ? own.level : level, tr('A value is left out only with a recorded reason')] : [o.test, tr('This version of Tally cannot run this test yet')];
    return o;
  }
  /* the test's own name after the unit the chooser names before it (job dead-paths, 6 Dec 2026); the name unchanged when the unit does not match the
     choice (a value per holder without a holder summary, a reading per row with one, or a rate, whose words differ) */
  function bareName(c) {
    /* something allowed for, as the chooser names it (", allowing for sex (no interaction with it)"): the family's plans() then says whether it takes
       the blocks (job dead-paths-3b, 6 Dec 2026) */
    const n = String(c.name || '').replace(c.blocks ? /, allowing for [^()]+ \(no interaction with (?:it|them)\)$/ : /$^/, ''), m = /^One (reading|value) per [^,()]+?(?: under each condition)?, then (.+)$/.exec(n);
    if (!m || c.slope || (m[1] === 'reading' ? !!c.summary : c.summary !== 'mean' && c.summary !== 'share')) return n;   /* a share: the family's plans() or its route's say whether it runs (job dead-paths-e2) */
    return m[2];
  }
  /* several results (choice.js chooseCore; the rule decided 11 Nov 2026 by two reviewers): each result by its own test, as its own choice plans
     it; the main results Holm-adjusted across them ('holm': one change is enough) or each at 5% with every one needed ('all': the
     intersection-union test, Berger 1982); results shown as well tested, Holm among themselves, supporting only. The plan runs only when
     every result with a test runs as chosen and the main ones all have one; a plan saved before each result's choice was kept cannot run.
     The analysis is the first main result's, with the others listed (job dead-paths, 6 Dec 2026) */
  function severalPlan(a, c, g) {
    const S = c.several, items = S && Array.isArray(S.items) ? S.items : [];
    const done = items.map(it => ({ it, an: it && it.choice && it.choice.id && !it.choice.family ? analysis(Object.assign({}, a, { flow: Object.assign({}, a.flow, { choice: it.choice }) })) : null }));
    const main = done[0] && done[0].it.role === 'main' ? done[0].an : null;
    const ok = !!main && items.length >= 2 && done.every(x => (x.an ? x.an.canRun : x.it.role !== 'main'));
    const nm = it => String(it.name || it.label || '');
    if (!ok) {
      const N = (root.TrialChoice && root.TrialChoice.TEST_NAMES) || {};
      return finish({ id: c.id, canRun: false, test: cap1(String(c.name || N[c.id] || c.id)), alpha: ALPHA, sided: 'two', pairs: 0, k: c.k || g.length, control: '', robustness: [] });
    }
    const mains = done.filter(x => x.it.role === 'main'), secs = done.filter(x => x.it.role !== 'main');
    const rule = S.rule === 'all' ? 'all' : 'holm';
    const o = Object.assign({}, main, { several: { rule, items: done.map(x => ({ role: x.it.role, label: String(x.it.label || ''), name: nm(x.it), id: x.an ? x.an.id : null, pairs: x.an ? x.an.pairs : 0, test: x.an ? x.an.test : '', choice: x.it.choice })) } });
    o.lines = [].concat(done.map(x => (x.an ? tr('{r}: {t}', { r: nm(x.it), t: x.an.test }) + (x.it.role === 'main' ? '' : ' ' + tr('(secondary)')) : tr('{r}: described only, no test', { r: nm(x.it) }))),
      mains.length > 1 ? [rule === 'all' ? tr('All {n} main results must change: each at the 5% level, no adjustment (intersection-union test)', { n: mains.length })
        : tr('One change is enough: Holm across the {n} main results', { n: mains.length })] : [],
      secs.some(x => x.an) ? [tr('Results shown as well: Holm among themselves, supporting only')] : [],
      [tr('A value is left out only with a recorded reason')]);
    return o;
  }
  /* "Tally picks at random which ..." is frozen into the flow's rows (engine.js r_pick); Tally says it only once its own allocation list exists (plan-novice L7) */
  const pickWords = f => (line) => { const m = /^Tally picks at random which (.*)$/.exec(line); return m && !(planAnswers && planAnswers.allocation && Array.isArray(planAnswers.allocation.list) && planAnswers.allocation.list.length) ? f(tr('You plan to pick at random which {x}', { x: m[1] })) : line; };
  let planAnswers = null;
  function analysis(a) {
    if (a.flow && a.flow.rows) {
      const c = a.flow.choice, g = groupsOf(a);
      if (!c) return null;
      if (!c.id) {
        const test = c.describe ? tr('No test is planned: the values are described') : tr('No test is planned for these answers');
        return { id: null, none: true, describe: !!c.describe, canRun: false, test, alpha: null, pairs: 0, k: c.k || g.length, control: '', robustness: [], comparisons: tr('None'), lines: [test], tied: (Array.isArray(c.tied) ? c.tied : []).map(t => String(t && t.label || '')).filter(Boolean) };   /* tied: what went with one group only (J6 point 6) */
      }
      if (c.family) return severalPlan(a, c, g);
      /* one rate per unit (job dead-paths-3a, 6 Dec 2026): the slope of each unit's readings over time is worked out first (handover.js rateRun),
         so the test runs as on any one value per unit: the plan is that test's, under the words after "One rate per {unit} (...), then " */
      if (c.slope && !c.reps) {
        const m = /^One rate per [^()]+ \(the slope of its (?:log )?readings over time\), then (.+)$/.exec(String(c.name || ''));
        if (m) {
          const r = analysis(Object.assign({}, a, { flow: Object.assign({}, a.flow, { choice: Object.assign({}, c, { slope: false, log: /^log/.test(c.id) ? c.log : false, name: cap1(m[1]) }) }) }));
          if (r && r.canRun) { r.test = tr('{t}, on each one\'s slope over time', { t: r.test }); r.lines[0] = r.test; r.rate = true; }
          return r;
        }
      }
      const N = (root.TrialChoice && root.TrialChoice.TEST_NAMES) || {}, k = c.k || g.length;
      /* one-way ANOVA with a named control (G5-S2 fix round 1, 10 Dec 2026): Dunnett's test of each group against it (families/posthoc.js,
         engine dunnett), the control the user named (g[0], as independent.js planCompares), as the Analyse page does; never a dead end.
         Welch's ANOVA, its log form and Kruskal-Wallis keep Holm */
      if (c.id === 'anova' && c.follow === 'control' && c.controlNamed !== false && k > 2 && g.length > 2 && famOf('dunnett')) {
        return analysis(Object.assign({}, a, { flow: Object.assign({}, a.flow, { choice: Object.assign({}, c, { id: 'dunnett', name: N.dunnett || c.name, follow: null, dunnettControl: String(g[0]) }) }) }));
      }
      /* the chooser's name, or another its family says it runs as chosen (registry.js named); either after the unit the chooser names first
         (choice.js unitName), which says only what one value is: "One reading per {pool}, then " (a row is the unit, no summary), "One value per
         {holder}[ under each condition], then " (each holder's mean, summary mean); the family's plans() then says whether it takes that summary */
      const F = famOf(c.id), isName = n => n === N[c.id] || (!!F && !!F.named && F.named(c.id, c).includes(n)), named = isName(c.name) || isName(bareName(c));
      /* a share of yes per holder runs by the family's route where the design has one (Welch, Welch ANOVA, the additive model: the GEE logistic
         model with the holder as the cluster; job dead-paths-e2, two science checks, 6 Dec 2026): the route's family plans and words it */
      const R0 = fams(), via = c.summary === 'share' && R0 && R0.routeOf ? R0.routeOf(c.id) : null, RF = via ? famOf(via) : F;
      const canRun = !!F && named && !!RF && !!RF.plans && RF.plans(c, g);
      const { control, pairs } = compares(via || c.id, c, g, k, canRun);
      return finish({ id: c.id, ...(via ? { via } : {}), canRun, test: canRun ? (via ? RF.planWords(via, { control, on: '', pairs }, tr) : wording(c.id, control, '')) : cap1(String(c.name || N[c.id] || c.id)), alpha: ALPHA, sided: 'two',
        pairs, k, control, robustness: canRun && !via ? extra(c.id) : [] });
    }
    const k = groupsOf(a).length;
    if (k < 2 || !root.TrialChoice) return null;
    const r = root.TrialChoice.decide({ question: 'compare', kind: 'continuous', design: 'independent', factors: 'one', growth: 'no', focus: 'means', contrast: 'pairs' }, { k, positive: true });
    const on = unitIsHolder(a) ? tr(' on {holder} means', { holder: holderName(a) }) : '';
    return finish({ id: r.id, why: r.why, canRun: !!famOf(r.id), test: wording(r.id, '', on) || root.TrialChoice.TEST_NAMES[r.id] || r.id, alpha: a.alpha || ALPHA, sided: 'two',
      pairs: compares(r.id, {}, groupsOf(a), k, false).pairs, k, control: '', robustness: extra(r.id) || [] });
  }

  /* the confirmatory family (row 5.10, Simmons, Nelson and Simonsohn 2011): every planned primary comparison, counted as the plan counts them
     (analysis().pairs, the family's planCompares), with the correction used. Several results: the main ones, each with its own comparisons.
     Anything run outside it is exploratory (the disclosure, report-writer.js). null when there is no plan. */
  function family(an) {
    if (!an) return null;
    if (an.none || !an.id) return { n: 0, text: tr('None: the values are described, so nothing is confirmatory') };
    const S = an.several, mains = S ? S.items.filter(x => x.role === 'main' && x.id) : null;
    const n = mains ? mains.reduce((t, x) => t + Math.max(1, x.pairs || 0), 0) : Math.max(1, an.pairs || 0);
    const how = S ? (S.rule === 'all' ? tr('every main result must change, each at the 5% level') : tr('Holm across the main results'))
      : /Holm/.test(an.comparisons || '') ? tr('Holm-adjusted') : /Dunnett/i.test(an.comparisons || '') ? tr("Dunnett's test") : tr('adjusted as the test states');
    return { n, text: (n === 1 && !S ? tr('One planned primary comparison, so no adjustment') : tr('Planned primary comparisons: {n}, {how}', { n, how })) + '. ' + tr('Any analysis outside it is exploratory.') };
  }

  /* the plan's rows: [id, name, lines (empty when not answered), cards] */
  function rows(p) {
    const a = p.plan.answers, s = subj(a), g = groupsOf(a), an = analysis(a), u = unitShort(a.unit);
    const sex = { both: tr('female and male'), female: tr('female'), male: tr('male'), unknown: tr('sex not known') }[a.sex] || '';
    const holder = a.share === 'yes' ? (a.whole === 'yes' ? tr('{n} per {holder}, {given} given per {holder}', { n: a.per || '?', given: a.given || tr('treatment'), holder: holderName(a) }) : tr('{n} per {holder}', { n: a.per || '?', holder: holderName(a) }))
      : a.share === 'no' ? tr('each {one} kept alone', { one: s.one }) : a.share === 'unknown' ? tr('housing not known yet') : '';
    const size = root.TallyPlanSeal ? root.TallyPlanSeal.sizeLine(p) : '';
    planAnswers = a;
    /* from the question flow (qflow.js): the flow's own sentences, each with the question it came from */
    if (a.flow && a.flow.rows) {
      const oneGroup = !!(a.flow.answers && a.flow.answers.o_differs && a.flow.answers.o_differs.id === 'no');
      const F = a.flow.rows, L = k => (Array.isArray(F[k]) ? F[k] : []).map(x => String(x[0])), first = k => { const x = (Array.isArray(F[k]) ? F[k] : [])[0]; return x ? [String(x[1])] : []; };
      return [
        ['work', tr('What you work with'), L('work'), first('work')],
        ['question', tr('Your question'), L('question'), first('question')],
        ['groups', tr('Your groups'), L('groups').length ? L('groups').map(pickWords(x => x)) : oneGroup ? [tr('One group')] : [], first('groups')],   /* one group: nothing to name, so the row is answered (plan-novice L4e) */   /* L7 hunk: the allocation sentence */
        ['size', tr('Sample size'), size ? [size] : [], ['size']],
        ['analysis', tr('Your analysis'), an ? an.lines : [], []],
      ].filter(r => !(r[0] === 'size' && an && an.describe));   /* no comparison: nothing to work a sample size out for */
    }
    return [
      ['work', tr('What you work with'), a.org ? [[a.org, sex].filter(Boolean).join(', ')] : [], ['org']],
      ['question', tr('Your question'), a.goal && a.measure ? [a.goal === '?' ? tr('Not decided yet') : a.goal, [a.measure + (u ? ` (${u})` : ''), a.when].filter(Boolean).join(', '),
        a.smallest === '?' ? tr('Smallest difference that matters: not decided yet') : tr('Smallest difference that matters: {x} {u}', { x: a.smallest, u: diffUnit(a.unit) })] : [], ['goal', 'measure', 'smallest']],
      ['groups', tr('Your groups'), g.length >= 2 && a.share ? [`${list(g)}, ${holder}`] : [], ['groups', 'housing']],
      ['size', tr('Sample size'), size ? [size] : [], ['size']],
      ['analysis', tr('Your analysis'), an ? an.lines : [], ['alpha']],
    ];
  }
  /* the two optional written parts (Daniel, 28 Nov and 1 Dec 2026: the background and aims on the plan, "ready for the reports"):
     the user's own text, kept in the plan's answers (so a sealed plan holds them inside its fingerprint), never changed by Tally.
     A plan with neither has no such key, so a plan sealed before they existed gives the same record and the same fingerprint. */
  const STORY_MAX = 2000;
  const story = a => { const t = k => { const v = a && typeof a[k] === 'string' ? a[k].replace(/\s+$/, '').replace(/^\s+/, '').slice(0, STORY_MAX) : ''; return v; }; return { background: t('background'), aims: t('aims') }; };
  /* the two optional approval fields (Daniel, 1 Dec 2026: ethics goes to the ARRIVE export): the ethics committee or body and
     the licence or approval number, kept in answers.arrive.committee and .licence (the names ARRIVE item 14 reads). Never
     blocking; left out when empty, and answers.arrive with them, so a plan without them has the record and fingerprint it always had. */
  const APPROVAL = [['committee', 300], ['licence', 100]];
  const approval = a => { const ar = a && a.arrive && typeof a.arrive === 'object' ? a.arrive : {}, o = {}; for (const [k, n] of APPROVAL) o[k] = typeof ar[k] === 'string' ? ar[k].trim().slice(0, n) : ''; return o; };
  const setApproval = (a, k, v) => {
    const ar = a.arrive && typeof a.arrive === 'object' ? a.arrive : (a.arrive = {}), n = (APPROVAL.find(x => x[0] === k) || [0, 300])[1];
    v = String(v || '').trim().slice(0, n); if (v) ar[k] = v; else delete ar[k];
    if (!Object.keys(ar).length) delete a.arrive;
  };
  /* Optional experimental layout (shared/layout-grid): shelves, racks or multi-well plates with group assignments.
     Left out of answers when empty (no assigned cells), so existing sealed plans keep the exact same record and fingerprint. */
  const LG = () => root.OscailLayoutGrid || null;
  function layoutGroups(a) {
    const names = groupsOf(a).map(x => String(x || '').trim()).filter(Boolean);
    const list = names.length ? [...new Set(names)] : [tr('Group 1'), tr('Group 2')];
    return list.map(name => ({ id: name, name }));
  }
  function layoutOf(a) {
    const G = LG();
    if (!G || !a || !a.layout || typeof a.layout !== 'object') return null;
    const clean = G.createState(a.layout);
    return Object.keys(clean.cells).length ? clean : null;
  }
  function setLayout(a, state) {
    const G = LG();
    if (!a || !G) return null;
    if (!state || typeof state !== 'object') { delete a.layout; return null; }
    const clean = G.createState(state);
    if (!Object.keys(clean.cells).length) { delete a.layout; return null; }
    a.layout = clean;
    return clean;
  }
  function layoutSummary(a) {
    const G = LG(), st = layoutOf(a);
    if (!G || !st) return '';
    const rep = G.analyse(st);
    if (!rep.totalAssigned) return '';
    const byName = st.groups.filter(g => rep.countsByGroup[g.id]).map(g => `${g.name} ${rep.countsByGroup[g.id]}`);
    const w = G.placeWords(st, tr), layersWord = st.layers === 1 ? `1 ${w.one}` : `${st.layers} ${w.many}`;
    const notes = [`${layersWord} (${st.rows} × ${st.cols}), ${rep.totalAssigned} ${tr('positions assigned')}${byName.length ? ` (${byName.join(', ')})` : ''}.`, ...G.statusNotes(st, rep, tr).slice(1)];
    return notes.join(' ');
  }
  /* the user's own word for a place (a.placeWord) names the layout's places; a plate stays a plate */
  const placePrefix = a => { const w = String((a && a.placeWord) || '').replace(/\s+/g, ' ').trim().slice(0, 30); return w ? w[0].toUpperCase() + w.slice(1) : ''; };
  const presetOf = (name, a) => LG().preset(name, Object.assign({ groups: layoutGroups(a) }, name === 'shelf' && placePrefix(a) ? { layerPrefix: placePrefix(a) } : {}));
  function layoutSection(p, ctx) {
    const G = LG();
    if (!G) return null;
    const saved = layoutOf(p.plan.answers);
    let cur = saved ? G.createState(Object.assign({}, saved, { groups: layoutGroups(p.plan.answers) }))
      : presetOf('shelf', p.plan.answers);
    const mount = el('div', { class: 'laymount' });
    const presetSel = el('select', { class: 'layctl', 'aria-label': tr('Layout preset') },
      el('option', { value: 'shelf', text: placePrefix(p.plan.answers) ? tr('{place} (3 × 4)', { place: placePrefix(p.plan.answers) }) : tr('Shelf (3 × 4)') }),
      el('option', { value: 'plate96', text: tr('96-well plate (8 × 12)') }),
      el('option', { value: 'plate24', text: tr('24-well plate (4 × 6)') }),
      el('option', { value: 'plate12', text: tr('12-well plate (3 × 4)') }),
      el('option', { value: 'plate6', text: tr('6-well plate (2 × 3)') }));
    const numInp = (val, min, max, label) => el('input', { type: 'number', class: 'laynum', value: String(val), min: String(min), max: String(max), 'aria-label': label });
    const inLayers = numInp(cur.layers, 1, G.LIMITS.maxLayers, tr('Places'));
    const inRows = numInp(cur.rows, 1, G.LIMITS.maxRows, tr('Rows'));
    const inCols = numInp(cur.cols, 1, G.LIMITS.maxCols, tr('Columns'));
    let widget = null;
    let manualMode = !!saved;
    const syncInputs = () => { inLayers.value = String(cur.layers); inRows.value = String(cur.rows); inCols.value = String(cur.cols); };
    const persist = next => { cur = next; setLayout(p.plan.answers, cur); ctx.save(); };
    /* a layout with groups already placed is the user's work: changing its shape or clearing it asks first (review C1)   // plan-allocation hook */
    const placed = () => Object.keys(cur.cells || {}).length > 0;
    const sure = async () => !placed() || !ctx.A || typeof ctx.A.ask !== 'function' || !!(await ctx.A.ask(tr('Change the layout?'), tr('This will clear the groups you have placed on the layout. Continue?'), tr('Continue')));
    const rebuild = next => {
      if (widget) widget.destroy();
      cur = G.createState(Object.assign({}, next, { groups: layoutGroups(p.plan.answers) }));
      p.plan.layoutShape = { layers: cur.layers, rows: cur.rows, cols: cur.cols, rowStyle: cur.rowStyle, layerPrefix: cur.layerPrefix, layerNames: cur.layerNames };   // plan-allocation hook
      syncInputs();
      widget = manualMode ? G.create({ state: cur, tr, onChange: persist }) : G.create({ state: cur, tr, readOnly: true, onChange: persist });
      mount.replaceChildren(widget.el);
    };
    let shown = presetSel.value;
    presetSel.addEventListener('change', async () => {   // plan-allocation hook
      if (!(await sure())) { presetSel.value = shown; return; }
      shown = presetSel.value;
      const next = presetOf(presetSel.value, p.plan.answers);
      rebuild(next);
      persist(next);
    });
    const resize = async () => {   // plan-allocation hook
      if (!(await sure())) { syncInputs(); return; }
      const next = G.createState(Object.assign({}, cur, { layers: Number(inLayers.value), rows: Number(inRows.value), cols: Number(inCols.value) }));
      rebuild(next);
      persist(next);
    };
    inLayers.addEventListener('change', resize);
    inRows.addEventListener('change', resize);
    inCols.addEventListener('change', resize);
    const goAllocBtn = el('button', { type: 'button', class: 'btn', 'data-act': 'layout-to-alloc', text: tr('Assign at random in Allocation below'), onclick: () => {
      const alloc = root.document && root.document.querySelector('#plan details.alloc');
      if (alloc) {
        alloc.open = true;
        if (typeof alloc.scrollIntoView === 'function') alloc.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const b = alloc.querySelector('[data-act="allocate"]');
        if (b && typeof b.focus === 'function') b.focus();
      }
    } });
    const manualBtn = el('button', { type: 'button', class: 'lnk', 'data-act': 'layout-manual', text: manualMode ? tr('Lock grid (shape only)') : tr('Place fixed positions by hand'), onclick: () => {
      manualMode = !manualMode;
      manualBtn.textContent = manualMode ? tr('Lock grid (shape only)') : tr('Place fixed positions by hand');
      rebuild(cur);
    } });
    const guide = el('div', { class: 'layguide' },
      el('p', { class: 'layhelp', text: tr('Set the physical shape of your shelves, racks, or plates here. Tally assigns groups at random with blinded codes and a sealed Key in Allocation below.') }),
      el('div', { class: 'layguide-acts' }, goAllocBtn, manualBtn));
    const removeBtn = el('button', { type: 'button', class: 'lnk', text: tr('Clear saved layout'), onclick: async () => {   // plan-allocation hook
      if (!(await sure())) return;
      const empty = G.createState(Object.assign({}, cur, { cells: {} }));
      rebuild(empty);
      setLayout(p.plan.answers, null);
      ctx.save();
    } });
    const bar = el('div', { class: 'laybar' },
      el('label', { class: 'layf' }, el('span', { text: tr('Layout') }), presetSel),
      el('label', { class: 'layf' }, el('span', { text: tr('Places') }), inLayers),
      el('label', { class: 'layf' }, el('span', { text: tr('Rows') }), inRows),
      el('label', { class: 'layf' }, el('span', { text: tr('Columns') }), inCols),
      removeBtn);
    rebuild(cur);
    const details = el('details', { class: 'laybox', ...(saved ? { open: '' } : {}) },
      el('summary', { class: 'laysum', text: tr('Experimental layout') }),
      guide, bar, mount);
    return details;
  }
  /* ready to seal: every row answered, and a test planned or (no comparison) the values described */
  const done = p => { const an = analysis(p.plan.answers); return rows(p).every(r => r[2].length) && !!an && (!an.none || an.describe); };

  /* ARRIVE 2.0 (Percie du Sert et al. 2020, PLOS Biology 18:e3000410) applies specifically to in vivo animal research.
     Gate it automatically so cell culture (e.g. HeLa assays), plants, chemistry, physics, business, and human studies
     never show irrelevant animal-care guidelines by default, while keeping an explicit opt-in and Help menu access. */
  const ANIMAL_PACKS = new Set(['mice', 'flies', 'silkworms']);
  const HUMAN_PACKS = new Set(['medicine', 'psychology', 'education', 'sports']);
  const arriveOptIn = new Set();
  function studyScope(a) {
    const fl = a && a.flow && typeof a.flow === 'object' ? a.flow : {};
    const packId = String(fl.pack || '');
    const fa = fl.answers && typeof fl.answers === 'object' ? fl.answers : {};
    const nk = fa.n_kind && fa.n_kind.id ? String(fa.n_kind.id) : '';
    const dom = fa.n_domain && fa.n_domain.id ? String(fa.n_domain.id) : '';
    const pk = packId && root.TallyField && typeof root.TallyField.pack === 'function' ? root.TallyField.pack(packId) : null;
    if (ANIMAL_PACKS.has(packId) || dom === 'ecology' || (pk && pk.features && pk.features.endpoint === true)) return 'animal';
    if (HUMAN_PACKS.has(packId) || dom === 'social' || (pk && pk.features && pk.features.consent === true)) return 'human';
    if (nk === 'animals' && !dom && (!packId || packId === 'neutral')) return 'animal';
    if (nk === 'people' && !dom && (!packId || packId === 'neutral')) return 'human';
    return 'other';
  }
  function hasArrive(p) {
    if (!p || !p.plan) return false;
    const ap = approval(p.plan.answers);
    return studyScope(p.plan.answers) === 'animal' || arriveOptIn.has(p.id) || !!(ap.committee || ap.licence);
  }
  function openArriveNotes() {
    const P0 = root.TallyProjects, p = P0 && P0.project && P0.project();
    if (!p) return false;
    arriveOptIn.add(p.id);
    if (root.TallyApp && typeof root.TallyApp.show === 'function') root.TallyApp.show('plan');
    const d = root.document && root.document.querySelector('#plan .story-box');
    if (d) { d.open = true; if (typeof d.scrollIntoView === 'function') d.scrollIntoView({ block: 'nearest' }); }
    return true;
  }

  /* The questions are asked by the question flow (qflow.js: the locked flow, one question per screen). This page is
     only the summary after the last question (Daniel, 22 Nov 2026): the plan P2 rows, a pencil that opens the
     question a row came from, the sample size page and "Review and seal". */
  function render(host, ctx) {
    const p = ctx.project; if (!p) return;
    if (root.TallyPlanSeal && p.plan.sealed) return root.TallyPlanSeal.sealedPage(host, ctx, rows(p));
    const Q = root.TallyQuestions;
    if (Q) {
      if (Q.finished(p.id)) { if (!p.plan.answers.flow) Q.handOver(); }
      else if (Q.started(p.id) || !done(p)) return Q.open();   /* not at the end yet: the questions, where the user left them */
    }
    const R = rows(p);
    const scope = studyScope(p.plan.answers);
    const optIn = arriveOptIn.has(p.id);
    const showArrive = scope === 'animal' || optIn;
    const stVals = story(p.plan.answers), apVals = approval(p.plan.answers);
    const hasFilledNotes = !!(stVals.background || stVals.aims || apVals.committee || apVals.licence);
    const box = (key, label, ph) => {
      const t = el('textarea', { class: 'sty', 'data-key': key, 'aria-label': label, rows: '3', maxlength: String(STORY_MAX), placeholder: ph || '' });
      t.value = stVals[key];
      t.addEventListener('change', () => { const v = t.value.trim().slice(0, STORY_MAX); if (v) p.plan.answers[key] = v; else delete p.plan.answers[key]; ctx.save(); });
      return el('label', { class: 'stl' }, el('b', { text: label }), t);
    };
    const field = (key, label, ph) => {
      const t = el('input', { type: 'text', class: 'sty', 'data-key': key, 'aria-label': label, maxlength: String(APPROVAL.find(x => x[0] === key)[1]), placeholder: ph || '' });
      t.value = apVals[key];
      t.addEventListener('change', () => { setApproval(p.plan.answers, key, t.value); ctx.save(); });
      return el('label', { class: 'stl' }, el('b', { text: label }), t);
    };
    const open = r => {
      if (r[0] === 'size' && root.TallyPlanSeal) return root.TallyPlanSeal.sizePage(host, ctx, () => render(host, ctx));
      if (Q && r[3][0]) Q.goto(r[3][0]);
    };

    const sumText = showArrive
      ? tr('ARRIVE 2.0 report notes (optional, skip for now)')
      : scope === 'human'
        ? tr('Optional study notes and ethics approval (skip for now)')
        : tr('Optional study notes (skip for now)');
    const bgPh = showArrive
      ? tr('e.g. Earlier studies suggest dietary protein may increase weight gain, but dose effects in adult mice are untested.')
      : scope === 'human'
        ? tr('e.g. Earlier studies suggest this intervention improves scores, but effects in this group are untested.')
        : tr('e.g. Why this experiment is needed and what earlier work found.');
    const aimsPh = showArrive
      ? tr('e.g. Whether a low or high protein supplement changes body weight compared with standard diet.')
      : scope === 'human'
        ? tr('e.g. Whether the new programme changes the outcome score compared with usual practice.')
        : tr('e.g. What comparison or effect you want to test.');
    const notesChildren = [
      el('summary', { class: 'story-sum', text: sumText }),
      showArrive ? el('p', { class: 'story-note', text: tr('ARRIVE 2.0 covers in vivo animal studies. Leave blank to skip for now, or fill in what you want included in your report.') }) : null,
      el('div', { class: 'story' },
        box('background', tr('Why is this study needed?'), bgPh),
        box('aims', tr('What do you want to find out?'), aimsPh)),
    ];
    if (showArrive || scope === 'human' || apVals.committee || apVals.licence) {
      notesChildren.push(el('div', { class: 'story approval' },
        field('committee', showArrive ? tr('Animal ethics committee or body, if your study needed approval') : tr('Ethics committee or review board, if your study needed approval'), showArrive ? tr('e.g. Institutional Animal Care Committee') : tr('e.g. University Research Ethics Committee')),
        field('licence', showArrive ? tr('Licence or approval number') : tr('Ethics approval or protocol number'), showArrive ? tr('e.g. Protocol 2026-04') : tr('e.g. REC-2026-04'))));
    }
    if (scope !== 'animal') {
      notesChildren.push(el('button', {
        type: 'button', class: 'story-toggle', 'data-act': 'arrive-toggle',
        text: optIn ? tr('Hide ARRIVE 2.0 animal guidelines') : tr('Using live animals? Show ARRIVE 2.0 / ethics fields'),
        onclick: () => { if (optIn) arriveOptIn.delete(p.id); else arriveOptIn.add(p.id); render(host, ctx); },
      }));
    }
    const notesDrawer = el('details', { class: 'story-box', 'data-scope': showArrive ? 'arrive' : scope, ...(hasFilledNotes || optIn ? { open: '' } : {}) }, ...notesChildren);

    const advItems = Q && typeof Q.pendingQuestions === 'function' ? Q.pendingQuestions({ includeCurrent: false }) : [];
    const advState = Q && typeof Q.state === 'function' ? Q.state(p.id) : null;
    const advNotesObj = (advState && advState.advisorNotes && typeof advState.advisorNotes === 'object') ? advState.advisorNotes : {};
    const advNoteEntries = Object.entries(advNotesObj).filter(([, v]) => typeof v === 'string' && v.trim());
    const advPendIds = new Set(advItems.map(it => it.id));
    const advAllMap = advNoteEntries.length && Q && typeof Q.allStudyQuestions === 'function'
      ? new Map(Q.allStudyQuestions().map(q => [q.id, q]))
      : new Map();
    const advExtraNotes = advNoteEntries.filter(([qid]) => !advPendIds.has(qid));
    const advMsg = el('span', { class: 'adv-plan-msg', role: 'status' });
    const advCard = (advItems.length || advNoteEntries.length) ? el('div', { class: 'adv-plan-card' },
      el('div', { class: 'adv-plan-head' },
        el('b', { text: advItems.length ? tr('Questions to check with your advisor ({n})', { n: advItems.length }) : tr('Advisor review notes ({n})', { n: advNoteEntries.length }) }),
        el('p', { text: tr('Send a Tally review file (.tally-review.json) to your advisor so they can answer directly in Tally and return it, or export a Word handout.') })),
      advItems.length ? el('ul', { class: 'adv-plan-list' }, advItems.map(it => el('li', {},
        el('button', { type: 'button', class: 'adv-qlink', text: it.question, onclick: () => Q.goto && Q.goto(it.id) }),
        el('span', { class: 'adv-qstat', text: ` (${it.status})` }),
        advNotesObj[it.id] ? el('span', { class: 'adv-qnote', text: ` - ${tr('Advisor note')}: ${advNotesObj[it.id]}` }) : null))) : null,
      advExtraNotes.length ? el('div', { class: 'adv-plan-notes' },
        el('b', { text: tr('Advisor notes from imported review') }),
        el('ul', { class: 'adv-plan-nlist' }, advExtraNotes.map(([qid, txt]) => {
          const hit = advAllMap.get(qid);
          return el('li', {},
            el('button', { type: 'button', class: 'adv-qlink', text: (hit && hit.question) || qid, onclick: () => Q.goto && Q.goto(qid) }),
            el('span', { class: 'adv-qnote', text: `: ${txt}` }));
        }))) : null,
      el('div', { class: 'adv-plan-acts' },
        el('button', { type: 'button', class: 'btn primary', 'data-act': 'advisor-review-save', text: tr('Save Tally review (.tally-review.json)'), onclick: async () => { const r = await Q.downloadAdvisorReview(advItems, 'student-request'); advMsg.textContent = tr('Saved "{f}". Send it to your advisor to open in Tally.', { f: r.fileName }); } }),
        el('button', { type: 'button', class: 'btn', 'data-act': 'advisor-review-import', text: tr('Import advisor reply'), onclick: () => Q.pickAndImportAdvisorReview(res => { if (!res.ok) { advMsg.textContent = res.error || tr('Could not import review file.'); return; } render(host, ctx); }) }),
        el('button', { type: 'button', class: 'btn', 'data-act': 'advisor-docx', text: tr('Download Word document (.docx)'), onclick: async () => { await Q.downloadAdvisorDocx(advItems); advMsg.textContent = tr('Word handout downloaded.'); } }),
        el('button', { type: 'button', class: 'btn', 'data-act': 'advisor-copy', text: tr('Copy for email'), onclick: async () => {
          try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(Q.advisorMarkdown(advItems)); advMsg.textContent = tr('Copied. Paste into an email or message to your advisor.'); return; } } catch {}
          advMsg.textContent = tr('Use Save Tally review or Download Word document (.docx) to share with your advisor.');
        } }),
        advMsg)) : null;

    const fpSaveCard = Q && typeof Q.openFieldPatchBuilder === 'function' ? el('div', { class: 'fp-plan-card' },
      el('div', { class: 'fp-plan-txt' },
        el('b', { text: tr('Reuse or share this setup as a Field Patch') }),
        el('p', { text: tr('Save your field words, measures, and units as a reusable Field Patch (.json) for future studies or colleagues, or send it to Oscail to develop into a full specialist Tally Patch with field-specific statistical tests.') })),
      el('button', { type: 'button', class: 'btn', 'data-act': 'save-field-patch', text: tr('Save as Field Patch\u2026'), onclick: () => Q.openFieldPatchBuilder({ fromPlan: p.plan.answers }) })) : null;

    host.replaceChildren(el('div', { class: 'pg plan' },
      el('h1', { text: p.title }),
      advCard,
      el('div', { class: 'secs' }, R.map(r => el('div', { class: 'sec', 'data-row': r[0] },
        el('div', { class: 'sn' }, r[2].length ? ic('tick', 'ck') : el('span', { class: 'ck todo', 'aria-hidden': 'true' }), el('span', { text: r[1] })),
        el('div', { class: 'ln' }, r[2].length ? r[2].map(t => el('span', { text: t })) : el('span', { class: 'none', text: tr('Not answered yet') })),
        r[3].length ? el('button', { type: 'button', class: 'pen', 'aria-label': tr('Change {row}', { row: r[1] }), onclick: () => open(r) }, ic('pencil')) : el('span')))),
      notesDrawer,
      layoutSection(p, ctx),
      root.TallyPlanAllocation ? root.TallyPlanAllocation.section(p, ctx, host) : null,   // plan-allocation hook
      fpSaveCard,
      /* always there and always does something (Daniel, 8 Dec 2026: "Seal / Stamp plan button clearly visible and working"): with a row
         still open it says which, in place, instead of disappearing */
      root.TallyPlanSeal ? el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn primary big', 'data-act': 'seal', text: tr('Review and seal'), onclick: () => {
        if (done(p)) return root.TallyPlanSeal.confirm(host, ctx, R);
        const open = R.filter(r => !r[2].length).map(r => r[1]), msg = host.querySelector('.plan .acts .seal-why');
        if (msg) msg.textContent = open.length ? tr('Answer these first: {rows}.', { rows: open.join(', ') }) : tr('Choose a test in Your analysis first.');
      } }), el('p', { class: 'seal-why', role: 'status', text: root.TallyPlanAllocation && root.TallyPlanAllocation.sealShort ? root.TallyPlanAllocation.sealShort(p.plan.answers) : '' })) : null));   // plan-allocation hook: why sealing is refused, before it is pressed
  }

  root.TallyPlan = { story, approval, setApproval, studyScope, hasArrive, openArriveNotes, layoutOf, setLayout, layoutGroups, layoutSummary, render, rows, analysis, family, subj, unitShort, diffUnit, done, unitIsHolder, groupsOf, holderName, holdersName };
})(typeof globalThis !== 'undefined' ? globalThis : this);
