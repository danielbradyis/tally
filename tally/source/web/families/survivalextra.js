// Survival extras (job survival extras, 5 Dec 2026): `coxinteraction`, the Cox model with what is given, a second two-level factor
// (sex, the line) and their interaction (engine/results/survival.mjs coxinteraction: Efron ties, the ratio of hazard ratios with its
// profile-likelihood interval and likelihood-ratio test, then the hazard ratio of what is given within each level, Holm; with shared
// holders the engine's few-cluster rule), and `vialfrailty`, the times of units that share holders (engine/results/survival2.mjs
// vialfrailty: the hazard ratio of each group against the first, by the holder-level score t test under 30 holders a group, the gamma
// frailty Wald test from 30, the frailty variance with its mixture test). Numbers come only from the engine; the figure is the
// engine's Kaplan-Meier curves drawn by the figure code's 'survival' graph (as families/survival.js and coxfactors.js).
// The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  /* icluster (job allow-for, 6 Dec 2026): the same question as coxinteraction for deaths seen only at checks, flies sharing vials (engine
     results/icluster.mjs: piecewise proportional hazards on the intervals, GEE with the vial as the cluster, CR2 and Bell-McCaffrey df) */
  const inter = id => id === 'coxinteraction' || id === 'icluster';
  /* the times for the curves and the counts: a death at the check it was found, one still alive (or lost) censored at the last check alive */
  const te = x => (Array.isArray(x.lastAlive) ? { time: x.lastAlive.map((a, i) => (x.foundDead[i] === null ? a : x.foundDead[i])), event: x.foundDead.map(f => (f === null ? 0 : 1)) } : { time: x.time, event: x.event });
  const TESTS = { icluster: { input: { kind: 'variables' }, extra: [], report: true }, coxinteraction: { input: { kind: 'variables' }, extra: [], report: true }, vialfrailty: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { icluster: 'Hazard model for deaths seen at checks, with the line and what is given (ratio of hazard ratios)', coxinteraction: 'Cox model with the line, what is given and their interaction (ratio of hazard ratios)', vialfrailty: 'Cox model with a shared frailty for each holder (hazard ratio)' };
  const NB = ' ', TIMES = '×';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const ALPHA = 0.05;   /* each control tested at 5%, no adjustment (intersection-union) */
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  /* a ratio: two decimals, or two significant digits below 0.1 (as survival.js) */
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pHolm = c => R.P.bound(`P${NB}=${NB}${R.P.text(c.pHolm, c.pHolmShown, false)}`);
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */
  const cellName = lv => lv.join(', ');
  const ci = (c, tr) => `${c.open && c.open[0] ? '0' : ratio(c.ci[0])} ${tr('to')} ${c.open && c.open[1] ? '∞' : ratio(c.ci[1])}`;
  const hasCi = c => !!c && Array.isArray(c.ci) && c.ci.length === 2 && c.ci.every(v => fin(v) || v === null);
  /* a test's statistic as written: LR χ²(1) = 9.62, t(18) = 1.07, z = 1.60 */
  const stat = (t, tr) => (t.statistic === 't' ? `t(${num(t.df, fin(t.df) && t.df % 1 ? 1 : 0)})${NB}=${NB}${num(t.value, 2)}` : t.statistic === 'z' ? `z${NB}=${NB}${num(t.value, 2)}`
    : tr('LR χ²({d}){nb}={nb}{v}', { d: t.df, v: num(t.value, 2), nb: NB }));

  /* ---------------- the datasheet: the group, time, event (and holder) of each unit (coxfactors.js gather) ---------------- */
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  function gather({ t, X, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark a group column, a time column and a column that says whether the event happened.') };
    /* icluster: the day found dead stands for the event column; an empty one (still alive or lost, with its reason) is a row still used */
    const jf = roleAt(labels, 'founddead'), w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } }), je = jf >= 0 ? jf : roleAt(labels, 'event');
    if (!w.ok || w.group < 0 || w.measure < 0 || je < 0) return need;
    const jg = w.group, jt = w.measure, id = w.id, jh = w.holder >= 0 ? w.holder : -1, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), x = cell(jt, r), e = cell(je, r);
      if (!g && !x && !e) continue;
      const lab = ((labels.sheet && labels.sheet.left) || []).find(q => q.row === r && (q.col === undefined || q.col === jt || q.col === je || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jt) || X.mark(t, r, je) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: x && (e || jf >= 0) ? x + '\t' + e : '', num: x && (e || jf >= 0) ? x : '', event: jf >= 0 ? !!e : /^(yes|1|true)$/i.test(e), holder: jh >= 0 ? cell(jh, r) : '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jt);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jt].name,
      decimals: X.decimals(t, jt), others: [], holder: jh >= 0 ? t.cols[jh].name : '', eventCol: t.cols[je].name, timeToEvent: true, checks: jf >= 0 };
  }
  const YN = ['yes', 'no', '1', '0', 'true', 'false'];
  function screen(d, an, { tr, trn, PL, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), vs = live.map(r => r.value.split('\t'));
    const isNum = v => /^\s*(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v);
    const times = vs.every(v => isNum(v[0])), answers = d.checks ? vs.every(v => v[1] === '' || (isNum(v[1]) && Number(v[1]) > Number(v[0]))) : vs.every(v => YN.includes(v[1].toLowerCase()));
    const per = g => (d.holder ? new Set(live.filter(r => r.group === g && r.holder).map(r => r.holder)).size : live.filter(r => r.group === g).length);
    return { card: tr('Compare the time to an event'), title: tr('Compare the time to an event'),
      heads: [tr('Columns'), tr('Groups'), d.holder ? tr('{u}: how many per group', { u: d.holder }) : tr('Per group'), tr('Values'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol, d.eventCol].concat(d.holder ? [d.holder] : []).join(', '), d.order.join(', '), list(d.order.map(g => String(per(g)))), d.checks ? tr('Days last seen alive and found dead') : tr('Times, and whether the event happened'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })],
        [times, tr('Times that are numbers, none below zero')], [answers, d.checks ? tr('Each day found dead later than the day last seen alive') : tr('The event answered yes or no')]].concat(d.holder ? [[true, tr('The {h} is the unit', { h: lower1(d.holder) })]] : [[new Set(live.map(r => r.id)).size === live.length, tr('One row per {one}', { one: s.one })]]) };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    const keys = id === 'icluster' ? ['lastAlive', 'foundDead', 'treatment', 'within', 'cluster'] : id === 'coxinteraction' ? ['time', 'event', 'treatment', 'within'] : ['time', 'event', 'group', 'cluster'];
    if (!isRec(input) || !keys.every(k => Array.isArray(input[k]))) return id === 'vialfrailty' && isRec(input) && !input.cluster ? 'no_cluster' : 'test_needs_time_event_and_group';
    if (!keys.every(k => input[k].length === input[keys[0]].length)) return 'columns_differ_in_length';
    return new Set(input[keys[2]].map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* each group (vialfrailty) or each combination of what is given and the second factor (coxinteraction), the second outermost */
  function cellsOf(x) {
    const two = Array.isArray(x.within), A = [...new Set((two ? x.treatment : x.group).map(String))], B = two ? [...new Set(x.within.map(String))] : [null], out = [];
    for (const b of B) for (const a of A) {
      const idx = te(x).time.map((_, i) => i).filter(i => String(two ? x.treatment[i] : x.group[i]) === a && (b === null || String(x.within[i]) === b));
      if (idx.length) out.push({ lv: b === null ? [a] : [a, b], idx });
    }
    return out;
  }
  function input(b) {
    const x = Object.assign({}, b.input, te(b.input)), names = b.columns && Array.isArray(b.columns.names) ? b.columns.names.map(String) : [], hname = b.columns && b.columns.holderName ? String(b.columns.holderName) : '';
    const strat = b.columns && Array.isArray(b.columns.strata) ? b.columns.strata.map(String) : [];   /* what each stratum is (job dead-paths-3a) */
    const groups = cellsOf(x).map(c => ({ name: cellName(c.lv), values: c.idx.map(i => x.time[i]), events: c.idx.map(i => (x.event[i] ? 1 : 0)), lv: c.lv, fac: names, hname, ...(strat.length ? { strat } : {}),
      holders: Array.isArray(x.cluster) ? c.idx.map(i => String(x.cluster[i])) : undefined }));
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  /* the test, and the engine's Kaplan-Meier curves of each group or combination for the figure and the table's medians */
  /* the line against each of several controls in turn (job last-routes, 6 Dec 2026; two science checks, tally/QUESTIONS.md): the
     engine's two-level coxinteraction on the line and one control at a time, each at the 5% level with no adjustment; the line
     differs only if every ratio is clear and all go the same way (intersection-union, Berger 1982), and the P is the largest */
  async function eachControl(A, inp, options, call) {
    const lv = options.withinLevels.map(String), line = lv[lv.length - 1], runs1 = [];
    for (const c of lv.slice(0, -1)) {
      const idx = inp.within.map((v, i) => (String(v) === c || String(v) === line ? i : -1)).filter(i => i >= 0);
      const sub = {}; for (const k of Object.keys(inp)) sub[k] = Array.isArray(inp[k]) && inp[k].length === inp.within.length ? idx.map(i => inp[k][i]) : inp[k];
      const r = await call(A, 'coxinteraction', sub, Object.assign({}, options, { withinLevels: [c, line] }));
      if (!r || !r.result || !r.result.ok) return r;
      runs1.push({ control: c, result: r.result });
    }
    const ok = runs1.every(q => q.result.test && fin(q.result.test.p) && fin(q.result.effect.estimate));
    const ways = new Set(runs1.map(q => Math.sign(Math.log(q.result.effect.estimate)))), sameWay = ok && ways.size === 1 && !ways.has(0);
    const worst = ok ? runs1.reduce((a, b) => (b.result.test.p > a.result.test.p ? b : a)) : runs1[0];
    const groups = []; runs1.forEach(q => (q.result.groups || []).forEach(g => { if (!groups.some(h => h.treatment === g.treatment && h.within === g.within)) groups.push(g); }));
    const clear = sameWay && worst.result.test.p < ALPHA;
    const result = Object.assign({}, worst.result, { groups, test: ok ? Object.assign({}, worst.result.test) : null, ...(ok ? {} : { testReason: 'not_every_control_tested' }),
      iut: { line, controls: lv.slice(0, -1), each: runs1.map(q => ({ control: q.control, effect: q.result.effect, test: q.result.test, follow: q.result.follow })), sameWay, largestP: ok ? worst.result.test.p : null, of: worst.control },
      resultClass: !ok ? 'C7' : clear ? worst.result.resultClass : 'C0_inconclusive' });
    return { test: 'coxinteraction', result };
  }
  async function runs(A, id, inp, options, unit, call) {
    const several = id === 'coxinteraction' && Array.isArray(options && options.withinLevels) && options.withinLevels.length > 2;
    const primary = several ? await eachControl(A, inp, options, call) : await call(A, id, inp, options), cells = cellsOf(inp), g = [], tt = te(inp);
    cells.forEach(c => c.idx.forEach(i => { g[i] = cellName(c.lv); }));
    const km = await call(A, 'kaplanmeier', { time: tt.time, event: tt.event, group: g }, { order: cells.map(c => cellName(c.lv)), curve: true });
    const keep = km.result && km.result.ok ? { test: 'kaplanmeier', result: { ok: true, groups: km.result.groups.map(q => ({ name: q.name, n: q.n, events: q.events, median: q.median, medianCi: q.medianCi, medianReached: q.medianReached, curve: q.curve })) } } : km;
    return { primary, robustness: [keep], power: null, means: [] };
  }
  /* the engine ran the plan's test at the planned level (vialfrailty: or withheld the test, with its reason) */
  const plannedAs = (an, pr) => !!(pr && pr.ok && ((pr.test && (pr.test.alpha === undefined || pr.test.alpha === an.alpha)) || (pr.test === null && !!pr.testReason)));

  /* each holder's rows are the test's own data (its model takes the holder as the cluster): the rows per holder, so the Result page keeps
     every row and never replaces them by holder means (result.js run, registry.js perUnit); 1 without holders */
  const perUnit = (id, x) => (x && !Array.isArray(x) && Array.isArray(x.cluster) && x.cluster.length ? x.cluster.length / new Set(x.cluster.map(String)).size : 1);

  /* ---------------- the plan ---------------- */
  /* run as chosen: nothing allowed for (a column to allow for is not kept by the saved datasheet yet), no summary, start value or period */
  /* coxinteraction stratified by what is allowed for (job dead-paths-3a, 6 Dec 2026; two science checks: coxph(A * B + strata(s)), the
     likelihood-ratio test of the interaction, a warning when a stratum has few events): each stratum its own baseline hazard */
  const plans = (c, g) => { const k = c.k || g.length, bl = Array.isArray(c.blocks) ? c.blocks.length : Array.isArray(c.blockRoles) ? c.blockRoles.length : c.blocks;
    return k >= 2 && (!bl || (c.id === 'coxinteraction' && !(Array.isArray(c.blockRoles) ? c.blockRoles : []).some(b => b && b.role === 'covariate'))) && !c.summary && !c.start && !c.log && !c.reps && !c.period && !c.mixed && !c.family && !c.inTurn && (!inter(c.id) || k === 2) && (c.id !== 'vialfrailty' || !!c.cluster) && (c.id !== 'icluster' || (!!c.cluster && !(c.controls > 1))); };
  /* the chooser's other name for coxinteraction (choice.js, a time with sex or a second thing asked, two levels: "F8, by the engine") */
  const F8 = /^Cox model with what is given, .+ and their interaction \(ratio of hazard ratios\)(?:, stratified by [^()]+)?$/;
  /* stratified by what is allowed for (choice.js: ", stratified by sex"; job dead-paths-3a) */
  const LINE_S = /^Cox model with the line, what is given and their interaction \(ratio of hazard ratios\), stratified by [^()]+$/;
  /* fly row 11 against several controls in turn (choice.js eachName; job last-routes, 6 Dec 2026) */
  const EACH = /^Cox model with the line, what is given and their interaction \(ratio of hazard ratios\)(?:, stratified by [^()]+)?, against each of \d+ controls in turn \(every one must differ, the same way\)$/;
  const named = id => (id === 'coxinteraction' ? Object.assign([], { includes: n => F8.test(String(n)) || EACH.test(String(n)) || LINE_S.test(String(n)) }) : []);
  const planWords = (id, o, tr) => (id === 'icluster' ? tr('Proportional-hazards model on the intervals between checks, with what is given, the line and their interaction, the holder as the cluster (CR2, t test), the ratio of hazard ratios, then the hazard ratio within each line, Holm-adjusted, two-sided')
    : id === 'coxinteraction'
    ? tr('Cox model with what is given, the second factor and their interaction (likelihood-ratio test), the ratio of hazard ratios, then the hazard ratio within each level, Holm-adjusted, two-sided')
    : tr('Cox model with the holder as the unit (holder-level score t test, or the gamma frailty Wald test from 30 holders a group), hazard ratios against the first group, two-sided'));
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (inter(id)
    ? { level: tr('Significance level {a}, the interaction first, then the hazard ratios, Holm-adjusted', { a: alpha }), comparisons: tr('The ratio of hazard ratios, then the hazard ratio within each level') }
    : { level: tr('Significance level {a}, the hazard ratio of each group against the first', { a: alpha }), comparisons: tr('Hazard ratios against the first group') });

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, id = R0.primary.test, a = p.plan.answers, s = PL().subj(a), g0 = D.groups[0] || {}, fac = Array.isArray(g0.fac) ? g0.fac : [];
    const um = /\(([^)]*)\)\s*$/.exec(String(D.measureCol || ''));
    const km = (R0.robustness || []).find(r => r && r.test === 'kaplanmeier');
    const alpha = (R0.planned && R0.planned.alpha) || a.alpha || (pr.test && pr.test.alpha) || 0.05, ef = pr.effect || {};
    const x = { id, R0, D, pr, s, ef, alpha, many: s.many, one: s.one, time: id === 'icluster' ? tr('time to death') : colName(D.measureCol) || D.measure, unit: um ? um[1] : '', dec: Math.min(3, Math.max(0, D.decimals || 0)),
      km: km && km.result && km.result.ok ? km.result : null, F: colName(fac[0] || D.groupCol) || tr('group'), B: colName(fac[1]) || tr('second factor'),
      strat: Array.isArray(g0.strat) ? g0.strat.map(v => lower1(colName(v))) : [], ks: pr.counts && fin(pr.counts.strata) ? pr.counts.strata : 0 };
    /* the holder in the user's own word (the holder column's name: Vial, vials) */
    const h1 = lower1(colName(D.holder || g0.hname || '') || tr('holder')), W = root.TallySheet;
    Object.assign(x, { hOne: h1, hMany: W && W.plural ? W.plural(h1) : h1 + 's' });
    if (inter(id)) {
      const of = ef.of || [[], []];
      Object.assign(x, { wl: [of[0][1], of[0][0]].map(String), tl: [of[1][1], of[1][0]].map(String), each: (pr.follow && pr.follow.effects) || [] });
    } else {
      const names = (pr.groups || []).map(q => String(q.name));
      x.cons = (Array.isArray(ef.each) ? ef.each : ef.kind ? [ef] : []).map(c => Object.assign({}, c, { a: names[c.of[0]], b: names[c.of[1]] }));
      x.held = pr.test === null;
      x.holders = (pr.counts && pr.counts.clusters) || 0;
    }
    return x;
  }
  /* the method of vialfrailty's main test, in words */
  const methodOf = (m, tr) => (m === 'holder_score_t' ? tr('holder-level score t test') : /frailty/.test(String(m)) ? tr('Cox model with a gamma frailty for each holder, Wald test') : tr('Cox model with a robust variance by holder'));
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): each finding with its estimate, CI and P; the model, its statistic and
     Holm are in All the details. The report keeps the full words. */
  function words(x, kit, plain) {
    const { tr } = kit, f = lower1(x.F), t = lower1(x.time);
    if (x.pr.iut) return iutWords(x, tr);
    if (inter(x.id)) {
      const T = x.pr.test, e = x.ef, b = lower1(x.B), clear = fin(T.p) && T.p < x.alpha, term = `${x.F}${NB}${TIMES}${NB}${x.B}`;
      const rr = `${tr('ratio of hazard ratios')} ${ratio(e.estimate)}` + (hasCi(e) ? `, ${tr('95%{nb}CI {r}', { nb: NB, r: ci(e, tr) })}` : '');
      const sci = plain ? R.P.bound(tr('({term} interaction: {rr}; {p})', { term, rr, p: pEq(T) }))
        : x.id === 'icluster' ? R.P.bound(tr('({term} interaction in a proportional-hazards model with the {h} as the cluster: {rr}; {s}, {p})', { term, rr, s: stat(T, tr), p: pEq(T), h: x.hOne }))
        : R.P.bound(tr('({term} interaction: {rr}; {s}, {p})', { term, rr, s: stat(T, tr), p: pEq(T) }));
      const lead = R.sciLine(clear ? tr('The effect of {f} on {t} depended on {b}', { f, t, b }) : tr('There was no significant interaction between {f} and {b}', { f, b }), sci);
      /* one sentence for each subgroup: "Within line 427, the hazard was higher for B than for A (hazard ratio 2.35, 95% CI 1.2 to 4.6; Holm-adjusted P = 0.01)." */
      const adjW = x.each.length > 1 ? (plain ? tr('adjusted') : tr('Holm-adjusted')) + ' ' : '';
      const item = c => { const a = x.tl[1], o = x.tl[0], sg = hasCi(c) && fin(c.pHolm) ? c.pHolm < x.alpha : null;
        const core = sg === null ? tr('the hazard ratio for {a} compared with {c} was {r}', { a, c: o, r: ratio(c.estimate) }) : sg ? (c.estimate > 1 ? tr('the hazard was higher for {a} than for {c}', { a, c: o }) : tr('the hazard was lower for {a} than for {c}', { a, c: o })) : tr('the hazard did not differ significantly between {a} and {c}', { a, c: o });
        const num = sg === null ? '' : ' (' + tr('hazard ratio {r}, 95%{nb}CI {ci}; {adj}{p}', { r: ratio(c.estimate), nb: NB, ci: ci(c, tr), adj: adjW, p: pHolm(c) }) + ')';
        return tr('Within {l}, ', { l: c.within }) + core + num + '.'; };
      /* stratified (job dead-paths-3a): what the strata are, said once */
      const st = x.strat.length && plain ? tr('Stratified by {s}.', { s: x.strat.join(' ' + tr('and') + ' ') }) : x.strat.length ? tr('Stratified by {s}: each stratum had its own baseline hazard, and the effects were assumed to be shared by all strata.', { s: x.strat.join(' ' + tr('and') + ' ') }) : '';
      return [lead, x.each.length ? `${x.each.map(item).join(' ')}${plain || x.each.length < 2 ? '' : ' ' + tr('The 95% CIs are not adjusted for multiple comparisons.')}` : '', st].filter(Boolean);
    }
    const T = x.pr.test, sig = !x.held && x.cons.some(c => fin(c.p) ? c.p < x.alpha : fin(T.p) && T.p < x.alpha);
    /* one sentence for each comparison: "The hazard was higher for B than for A (hazard ratio 1.41, 95% CI 1.02 to 1.93)." */
    const item = c => { const sgc = fin(c.p) ? c.p < x.alpha : !x.held && fin(T.p) && T.p < x.alpha;
      const core = !hasCi(c) ? tr('the hazard ratio for {a} compared with {b} was {r}', { a: c.a, b: c.b, r: ratio(c.estimate) }) : !sgc ? tr('the hazard did not differ significantly between {a} and {b}', { a: c.a, b: c.b }) : c.estimate > 1 ? tr('the hazard was higher for {a} than for {b}', { a: c.a, b: c.b }) : tr('the hazard was lower for {a} than for {b}', { a: c.a, b: c.b });
      const t1 = core.charAt(0).toUpperCase() + core.slice(1);
      return hasCi(c) ? t1 + ' (' + tr('hazard ratio {r}, 95%{nb}CI {ci}', { r: ratio(c.estimate), nb: NB, ci: ci(c, tr) }) + ').' : t1 + ' (' + tr('estimate only') + ').'; };
    if (x.held) return [R.sciLine(tr('{t} by {f}, with the {h} as the unit', { t: x.time, f, h: x.hOne }), tr('no test was run: the {h} sizes differ between the groups, and with so few {hs} no test of this design has been checked', { h: x.hOne, hs: x.hMany })),
      x.cons.map(item).join(' ')];
    const lead = plain ? R.P.bound(`${sig ? tr('{t} differed between the {f} groups', { t: x.time, f }) : tr('{t} did not differ significantly between the {f} groups', { t: x.time, f })} (${pEq(T)}).`)
      : R.sciLine(sig ? tr('{t} differed between the {f} groups', { t: x.time, f }) : tr('{t} did not differ significantly between the {f} groups', { t: x.time, f }),
      tr('({m}, {s}, {p})', { m: methodOf(T.method, tr), s: stat(T, tr), p: pEq(T) }));
    return [lead, x.cons.length ? x.cons.map(item).join(' ') : ''].filter(Boolean);
  }
  /* the line against each control in turn (job last-routes, 6 Dec 2026): one ratio of hazard ratios per control, each at 5% */
  function iutWords(x, tr) {
    const U = x.pr.iut, f = lower1(x.F), t = lower1(x.time), b = lower1(x.B), T = x.pr.test, term = `${x.F}${NB}${TIMES}${NB}${x.B}`;
    const clear = !!T && U.sameWay && fin(U.largestP) && U.largestP < x.alpha;
    const item = q => `${tr('against {c}', { c: q.control })} ${ratio(q.effect.estimate)}` + (hasCi(q.effect) ? ` (${tr('95%{nb}CI {r}; {s}, {p}', { nb: NB, r: ci(q.effect, tr), s: stat(q.test, tr), p: pEq(q.test) })})` : '');
    const res = !T ? tr('no P value: the comparison with one of the controls could not be tested')
      : !U.sameWay ? tr('not significant: the effects went in different directions')
      : tr('largest P of the {n} comparisons {p}', { n: U.each.length, p: pEq({ p: U.largestP, shown: T.shown, belowFloor: T.belowFloor }) });
    const lead = R.sciLine(clear ? tr('The effect of {f} on {t} in {line} differed from that in every control, in the same direction', { f, t, line: U.line })
      : tr('The effect of {f} on {t} in {line} did not differ significantly from that in all controls in the same direction', { f, t, line: U.line }),
      tr('(Cox model, {term} interaction, {line} against each of {n} controls in turn, each at the 5% level without adjustment; intersection-union test, {res})', { term, line: U.line, n: U.each.length, res }));
    return [lead, `${tr('Ratios of hazard ratios of {a} against {c}, {line} against each control', { a: x.tl[1], c: x.tl[0], line: U.line })}: ${U.each.map(item).join('; ')}.`,
      tr('Each control added is one more test the line must pass, so the chance of finding a real difference falls as controls are added.')];
  }
  function checks(x, tr) {
    const ck = x.pr.checks || [], ph = ck.find(c => c.id === 'proportional_hazards'), out = [];
    if (ph) out.push({ label: tr('Proportional hazards'), text: !fin(ph.p) ? tr('not judged') : (ph.outcome === 'departure' ? tr('a hazard ratio changed over time, so it is an average over the follow-up') : tr('the hazard ratios did not change significantly over time'))
      + ` (${tr('χ²({d}){nb}={nb}{v}, {p}', { d: ph.df, v: num(ph.value, 2), p: pCheck(ph.p), nb: NB })})` });
    const fr = x.pr.frailty;
    if (fr && fin(fr.theta)) out.push({ label: tr('Difference between {hs}', { hs: x.hMany }), text: (fr.boundary ? tr('none found (frailty variance 0)') : tr('frailty variance {v}', { v: num(fr.theta, 2) }))
      + (fr.test && fin(fr.test.p) ? ` (${tr('mixture χ² test, {p}', { p: pCheck(fr.test.p) })})` : '') });
    /* vialfrailty: the holders of each group are in the table once, not again here */
    if (inter(x.id) && x.pr.counts && x.pr.counts.clusters) out.push({ label: tr('Clusters'), text: tr('{n} {hs}: the {h} is the cluster (robust variance)', { n: x.pr.counts.clusters, hs: x.hMany, h: x.hOne }) });
    return out;
  }
  /* each group or combination: n, events (holders), median time with its 95% CI (the engine's Kaplan-Meier) */
  function tableData(x, tr) {
    const time = v => (fin(v) ? String(+v.toFixed(Math.min(4, x.dec + 1))) : tr('not reached'));
    const what = `${tr('Median {t}, 95% CI', { t: lower1(x.time) })}${x.unit ? ` (${x.unit})` : ''}`;
    const med = name => { const k = x.km && x.km.groups.find(q => q.name === name); return k ? `${k.medianReached ? time(k.median) : tr('not reached')} (${time((k.medianCi || [])[0])} ${tr('to')} ${time((k.medianCi || [])[1])})` : ''; };
    if (inter(x.id)) {
      return { head: [x.F, x.B, 'n', tr('Events'), what], lv: 2, rows: (x.pr.groups || []).map(c => [String(c.treatment), String(c.within), String(c.n), String(c.events !== undefined ? c.events : c.deaths), med(cellName([c.treatment, c.within]))]) };
    }
    return { head: [x.F, 'n', lower1(x.hMany).replace(/^./, ch => ch.toUpperCase()), tr('Events'), what], lv: 1, rows: (x.pr.groups || []).map(c => [String(c.name), String(c.n), String(c.clusters), String(c.events), med(String(c.name))]) };
  }

  /* ---------------- the figure: the Kaplan-Meier curves (the figure code's 'survival' graph) ---------------- */
  function curveData(groups, F) {
    const gs = groups.filter(g => g.curve && Array.isArray(g.curve.time));
    if (!gs.length || gs.length !== groups.length) return null;
    const max = Math.max(0, ...gs.map(g => g.curve.time[g.curve.time.length - 1])), at = F && F.relate && F.relate.times ? F.relate.times(max) : [];
    return { groups: gs.map(g => {
      const c = g.curve, steps = [], censorMarks = [];
      c.time.forEach((t, j) => {
        if (c.events[j] > 0) steps.push({ t, s: c.survival[j], lo: fin(c.lower[j]) ? c.lower[j] : null, hi: fin(c.upper[j]) ? c.upper[j] : null });
        if (c.censored[j] > 0) censorMarks.push({ t, s: c.survival[j] });
      });
      const end = c.time.length - 1;
      if (!steps.length || steps[steps.length - 1].t < c.time[end]) steps.push({ t: c.time[end], s: c.survival[end], lo: fin(c.lower[end]) ? c.lower[end] : null, hi: fin(c.upper[end]) ? c.upper[end] : null, end: true });
      const risk = t => { const j = c.time.findIndex(v => v >= t); return j < 0 ? 0 : c.atRisk[j]; };
      return { group: g.name, steps, censorMarks, atRisk: at.length ? at.map(t => ({ t, nRisk: risk(t) })) : null };
    }) };
  }
  /* the panels: one for vialfrailty (a curve per group), one for each level of the second factor for coxinteraction (a curve per level of what is given) */
  function itemsOf(x, F, tr, size) {
    if (!x.km) return { bad: 'no-data' };
    const xTitle = x.unit ? `${x.time} (${x.unit})` : x.time, yTitle = tr('Proportion event-free');
    if (!inter(x.id)) { const curve = curveData(x.km.groups, F);
      return curve ? { items: [{ title: '', description: Object.assign({ graph: 'survival', key: { show: false }, words: { atRisk: tr('Number at risk') } }, size ? { size } : {}), data: { curve, xTitle, yTitle } }] } : { bad: 'no-data' }; }
    const tmax = Math.max(0, ...x.km.groups.map(g => (g.curve && g.curve.time.length ? g.curve.time[g.curve.time.length - 1] : 0)));
    const raw = (tmax || 1) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 2.5 ? 2.5 : raw / mag <= 5 ? 5 : 10) * mag;
    const xAxis = { from: 0, to: Math.ceil(tmax / step - 1e-9) * step || step, step }, items = [];
    for (const [i, b] of x.wl.entries()) {
      const sub = x.tl.map(a => { const q = x.km.groups.find(g => g.name === cellName([a, b])); return q ? Object.assign({}, q, { name: a }) : null; }).filter(Boolean), curve = curveData(sub, F);
      if (!curve) return { bad: 'no-data' };
      items.push({ title: `${x.B} ${b}`, description: { graph: 'survival', key: { show: false }, survival: { band: false, atRisk: false }, size: size || { w: 80, h: 55 }, xAxis }, data: { curve, xTitle, yTitle: i === 0 ? yTitle : '' } });
    }
    return { items };
  }
  function legendOf(x, tr) {
    if (inter(x.id)) { const ns = (x.pr.groups || []).map(g => g.n), lo = Math.min(...ns), hi = Math.max(...ns);
      return tr(x.id === 'icluster' ? 'Kaplan-Meier curves of {a} at each level of {b} ({n}), each death placed at the check it was found (the test uses the interval since the last check alive). Each tick is one or more {many} still alive or lost at their last check.'
        : 'Kaplan-Meier curves of {a} at each level of {b} ({n}). Each step down is an event; each tick is one or more {many} censored at that time.',
        { a: lower1(x.F), b: lower1(x.B), many: x.many, n: lo === hi ? tr('n = {n} {many} per group', { n: lo, many: x.many }) : tr('n = {lo} to {hi} {many} per group', { lo, hi, many: x.many }) }); }
    return tr('Kaplan-Meier curves of the {k} groups ({n}). Each step down is an event; each tick is one or more {many} censored at that time. Shaded: 95% CI.',
      { k: (x.pr.groups || []).length, many: x.many, n: (x.pr.groups || []).map(g => tr('{g}: n = {n} {many} in {h} {hs}', { g: g.name, n: g.n, many: x.many, h: g.clusters, hs: x.hMany })).join('; ') });
  }
  function drawn(kit, x) {
    const { el, tr } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const got = itemsOf(x, F, tr);
    if (got.bad) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(got.bad, tr) }));
    const made = got.items.map(it => ({ title: it.title, r: F.make(it.description, it.data) })), bad = made.find(m => !m.r.ok);
    if (bad) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(bad.r.reason, tr) }));
    const body = made.length === 1 ? el('div', { class: 'svgbox', svg: made[0].r.svg }) : el('div', { class: 'fpanels' }, ...made.map(m => el('div', { class: 'fpanel' }, el('p', { class: 'fpt', text: m.title }), el('div', { class: 'svgbox', svg: m.r.svg }))));
    return el('figure', { class: 'rfig' }, body, el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legendOf(x, tr)), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), t = tableData(x, tr), ck = checks(x, tr);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el('td', { text: c, class: i < t.lv ? 'lv' : null }))))));
    const box = el('div', { class: 'ftab' }, table, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text))) : null);
    return { words: words(x, kit, true), table: box, figure: drawn(kit, x) };
  }
  /* the effect sizes, each with its interval: [label, value] */
  function effects(x, tr) {
    const v = (c, extra) => `${ratio(c.estimate)}` + (hasCi(c) ? `, 95% CI ${ci(c, tr)}` : ` (${tr('estimate only')})`) + (extra || '');
    if (x.pr.iut) return x.pr.iut.each.map(q => [tr('Ratio of hazard ratios, {a} against {c}, {line} against {b1}', { a: x.tl[1], c: x.tl[0], line: x.pr.iut.line, b1: q.control }), v(q.effect, fin(q.test.p) ? `; P = ${R.P.text(q.test.p, q.test.shown, q.test.belowFloor)}` : '')]);
    if (inter(x.id)) return [[tr('Ratio of hazard ratios, {a} against {c}, {b2} against {b1}', { a: x.tl[1], c: x.tl[0], b2: x.wl[1], b1: x.wl[0] }), v(x.ef)]]
      .concat(x.each.map(c => [tr('Hazard ratio, {a} against {c}, in {l}', { a: c.of[0], c: c.of[1], l: c.within }), v(c, fin(c.pHolm) ? `; ${tr('P (Holm) = {p}', { p: R.P.text(c.pHolm, c.pHolmShown, false) })}` : '')]));
    return x.cons.map(c => [tr('Hazard ratio, {a} against {b}', { a: c.a, b: c.b }), v(c)]);
  }
  function details(p, kit) {
    const { tr, trn, kv } = kit, x = facts(p, kit), pr = x.pr, n = pr.counts.total, T = pr.test;
    const fw = pr.frailtyWald && pr.frailtyWald.effects && pr.frailtyWald.effects[0];
    const model = x.id === 'icluster' ? tr('Proportional-hazards model on the intervals between checks (a baseline constant within bins, GEE with the {h} as the cluster), with {a}, {b} and their interaction; CR2 variance, t test on the Bell-McCaffrey df; two-sided', { a: x.F, b: x.B, h: x.hOne })
      : inter(x.id) ? tr('Cox model (Efron ties) with {a}, {b} and their interaction; likelihood-ratio test of the interaction, profile-likelihood intervals; two-sided', { a: x.F, b: x.B })
      : tr('Cox model with the {h} as the unit: {m}; two-sided', { h: x.hOne, m: methodOf(T ? T.method : '', tr) });
    const rows = [[tr('Test'), pr.iut ? model + '; ' + tr('{line} against each of {n} controls in turn, each at the 5% level with no adjustment; the largest P counts, and only if every ratio goes the same way (intersection-union test)', { line: pr.iut.line, n: pr.iut.each.length }) : model], [tr('Events'), String((pr.counts.events || []).reduce((s0, v) => s0 + v, 0))]];
    if (x.id === 'vialfrailty') rows.push([lower1(x.hMany).replace(/^./, ch => ch.toUpperCase()), String(x.holders)]);
    rows.push(pr.iut ? [tr('Result'), !T ? tr('no P value: the comparison with one of the controls could not be tested') : !pr.iut.sameWay ? tr('not significant: the effects went in different directions')
      : tr('largest P of the {n} comparisons {p}', { n: pr.iut.each.length, p: pEq({ p: pr.iut.largestP, shown: T.shown, belowFloor: T.belowFloor }) })] : T ? [tr('Result'), `${stat(T, tr)}, ${pEq(T)}`] : [tr('Result'), tr('no test ({h} sizes differ between the groups)', { h: x.hOne })], [tr('Significance level'), String((T && T.alpha) || x.alpha)]);
    if (fw) rows.push([tr('Frailty Wald test (information only, under 30 {hs} a group)', { hs: x.hMany }), `${ratio(fw.estimate)}, 95% CI ${ci(fw, tr)}; ${pEq(fw)}`]);
    /* stratified (science review, 6 Dec 2026): what the strata are, off the Result page since plain words */
    if (x.strat && x.strat.length) rows.push([tr('Strata'), tr('{s}: each stratum had its own baseline hazard; the effects were assumed to be shared by all strata', { s: x.strat.join(' ' + tr('and') + ' ') })]);
    const test = [kit.el('h3', { text: tr('Test') }), kv(rows), kit.el('h3', { text: tr('Effect sizes') }), kv(effects(x, tr))];
    return { data: [], test, analysed: trn(n, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the report's words (as coxfactors.js) ---------------- */
  function ofReport(c, kit) {
    const m = (c.measures || (c.plan && c.plan.measures) || [])[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !r.input || !Array.isArray(r.input.groups)) return null;
    const tr = kit.tr, D = { groups: r.input.groups, measure: m.name, measureCol: m.unit ? `${m.name} (${m.unit})` : m.name, decimals: m.decimals, groupCol: '' };
    const PL = () => ({ subj: () => ({ one: c.one || tr('unit'), many: c.many || tr('units') }) });
    const p = { result: { data: D, primary: { test: r.primary.test, result: pr }, planned: { alpha: c.alpha || (pr.test && pr.test.alpha) }, robustness: r.robustness || [] }, plan: { answers: {} } };
    return Object.assign(facts(p, { tr, PL }), { m, r });
  }
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the Cox model'), testName: tid === 'icluster' ? tr('Proportional-hazards model for deaths seen at checks') : tid === 'coxinteraction' ? tr('Cox model with an interaction') : tr('Cox model with the holder as the unit') }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return '';
      if (x.id === 'icluster') return tr("Each death was known only to lie between the last check at which a {one} was seen alive and the check at which it was found dead; one still alive at the end, or lost, counted until its last check. A proportional-hazards model was fitted to those intervals (baseline hazard constant within bins of check times) with {a}, {b} and their interaction, using GEE with the {h} as the cluster. The interaction was expressed as the ratio of hazard ratios, with its 95% CI from the CR2 variance and a t test on the Bell-McCaffrey degrees of freedom, and the hazard ratio of {a} was estimated within each level of {b}, with two-sided Holm-adjusted P values", { one: c.one, a: lower1(x.F), b: lower1(x.B), h: x.hOne });
      if (x.pr.iut) return tr("A Cox proportional-hazards model (Efron's method for tied times) with {a}, {b} and their interaction was fitted for {line} against each of its {n} controls in turn (that line and that control only). Each interaction was tested with a likelihood-ratio test at the 5% level, without adjustment, and expressed as the ratio of hazard ratios with its profile-likelihood 95% CI. {line} was counted as different only if it differed from every control in the same direction (intersection-union test, Berger 1982), and the largest P is reported. Each control added is one more test to pass, so power falls as controls are added.",
        { a: lower1(x.F), b: lower1(x.B), line: x.pr.iut.line, n: x.pr.iut.each.length });
      if (inter(x.id)) return tr("A Cox proportional-hazards model (Efron's method for tied times) with {a}, {b} and their interaction was fitted. The interaction was tested with a likelihood-ratio test and expressed as the ratio of hazard ratios with its profile-likelihood 95% CI; the hazard ratio of {a} within each level of {b} was estimated with an unadjusted profile-likelihood 95% CI and a two-sided Holm-adjusted P value. Each {one} contributed for as long as it was followed; one still without the event when last seen was censored, not left out. Each hazard ratio was assumed to be constant over the follow-up",
        { a: lower1(x.F), b: lower1(x.B), one: c.one });
      return tr("The {many} in one {h} shared what was given, so the {h} was the unit. With under 30 {hs} a group, the hazard ratio of each group against the first was tested with the holder-level score t test (the mean martingale residual of each {h} from a Cox model without the group, compared between the groups by a t test, with the limits where the test stops rejecting); from 30, with the Wald test of a Cox model with a gamma frailty for each {h} (Efron ties). The frailty variance was tested with the mixture likelihood-ratio test. Tests were two-sided. Each hazard ratio was assumed to be constant over the follow-up",
        { many: c.many, h: x.hOne, hs: x.hMany });
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    names(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x || !inter(x.id)) return {};
      const v = { a: lower1(x.F), b: lower1(x.B) };
      return { fOne: tr('combination of {a} and {b}', v), fMany: tr('combinations of {a} and {b}', v) };
    },
    /* the first sentence of Methods: the levels of each factor (coxinteraction), or the groups in their holders (vialfrailty) */
    methodsFirst(c, kit) {
      const { tr, rich, list } = kit, x = ofReport(c, kit); if (!x) return null;
      const pl = c.plan, gs = x.pr.groups || [], ns = gs.map(g => g.n), lo = Math.min(...ns), hi = Math.max(...ns);
      const v = { n: c.total + c.missing, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', per: lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }), k: gs.length };
      const pick = (a, b) => (pl.latin && c.data.ids ? '{n} {who} ({latin}), {ids}, ' : pl.latin ? '{n} {who} ({latin}), ' : c.data.ids ? '{n} {who}, {ids}, ' : '{n} {who}, ') + (a || b);
      if (inter(x.id)) return rich(pick('{per} in each of {k} combinations of {fac}.'), Object.assign(v, { fac: list([[x.F, x.tl], [x.B, x.wl]].map(([f, l]) => tr('{f} ({levels})', { f: lower1(f), levels: l.join(', ') }))) }));
      return rich(pick('in {h} {hs}: {groups}.'), Object.assign(v, { h: x.holders, hs: x.hMany, groups: list(gs.map(g => tr('{g}, {n} in {m} {hs}', { g: g.name, n: g.n, m: g.clusters, hs: x.hMany }))) }));
    },
    how(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return null;
      if (inter(x.id)) return { question: tr('Whether the effect of {a} on the time to the event depends on {b}', { a: lower1(x.F), b: lower1(x.B) }),
        unit: [tr('Groups and unit'), tr('{k} {many}. The {t} of each {one} and whether the event happened were recorded.', { k: (x.pr.groups || []).length, many: c.fMany, t: lower1(x.time), one: c.one })] };
      return { question: tr('Whether the time to the event differs between the {a} groups', { a: lower1(x.F) }),
        unit: [tr('Groups and unit'), tr('{k} groups, {n} {hs} in all. The {t} of each {one} and whether the event happened were recorded; the {many} of one {h} share it, so the {h} is the unit.', { k: (x.pr.groups || []).length, n: x.holders, hs: x.hMany, h: x.hOne, t: lower1(x.time), one: c.one, many: c.many })] };
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      const shared = x.id === 'vialfrailty' || !!(x.pr.counts && x.pr.counts.clusters);
      const indep = row(tr('Independence'), shared ? tr('The {many} of one {h} share it, so the {h} is the unit of the test', { many: c.many, h: x.hOne })
        : c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
          : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
      const cens = x.km ? x.km.groups.reduce((s0, g) => s0 + (g.n - g.events), 0) : null;
      return [indep].concat(cens === null ? [] : [row(tr('Censoring'), tr('{n} of {all} {many} were censored. The method assumes that being censored says nothing about when the event would have happened', { n: cens, all: x.pr.counts.total, many: c.many }))],
        checks(x, tr).map(q => row(q.label, q.text)),
        x.pr.iut ? [row(tr('Several comparisons'), tr('One test for each control, each at the 5% level with no adjustment: the line must pass every one, so no adjustment is needed (intersection-union test)'))] : inter(x.id) ? [row(tr('Several comparisons'), tr("Two hazard ratios are given after the interaction, so a small P can arise by chance. Holm's adjustment was applied to the P of each hazard ratio; the P of the interaction is not adjusted"))] : []);
    },
    draw(c, pageW, kit) {
      const { tr, panel } = kit, F = kit.root && kit.root.TallyFigures, x = ofReport(c, { tr });
      if (!x || !F || typeof panel !== 'function') return { ok: false, reason: tr('no figure is drawn for this test') };
      const got = itemsOf(x, F, tr, inter(x.id) ? { w: 80, h: 55 } : { h: 70, w: 116 });
      if (got.bad) return { ok: false, reason: R.figureWords(got.bad, tr) };
      if (!inter(x.id)) return panel(got.items.map(it => ({ description: it.description, data: it.data })));
      /* a titled panel for each level of the second factor, side by side, in points as the figure code draws (as coxfactors.js) */
      if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
      const made = got.items.map(it => ({ title: it.title, r: F.make(it.description, it.data) })), bad = made.find(m => !m.r.ok);
      if (bad) return { ok: false, reason: R.figureWords(bad.r.reason, tr) };
      const PT = 72 / 25.4, pw = 80 * PT, ph = 55 * PT, th = 16, w = pw * made.length, h = ph + th, wMm = 80 * made.length, hMm = Math.round(h / PT * 10) / 10;
      const body = made.map((m, i) => `<text x="${(i * pw + pw / 2).toFixed(1)}" y="11" text-anchor="middle" font-size="11" fill="#1d2b3a">${esc(m.title)}</text>`
        + m.r.svg.replace(/^<svg\b[^>]*?\swidth="[^"]*"/, m0 => m0.replace(/\swidth="[^"]*"/, ` x="${(i * pw).toFixed(2)}" y="${th}" width="${pw.toFixed(2)}"`)).replace(/^(<svg\b[^>]*?)\sheight="[^"]*"/, `$1 height="${ph.toFixed(2)}"`)).join('');
      return { ok: true, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${wMm}mm" height="${hMm}mm" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" font-family="Lexend,sans-serif">${body}</svg>`, page: { w: wMm, h: hMm } };
    },
    section(id, c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'results') { const t = tableData(x, tr);
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [words(x, { tr }).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')] }; }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: legendOf(x, tr) };
      /* vialfrailty: the unit sentence says the holder is in the model (the writer's own says how the units were housed, or that each was alone) */
      if (id === 'methods' && x.id === 'vialfrailty') {
        const first = report.methodsFirst(c, kit) || [], used = c.missing ? tr('{used} of {all} values were used; the others are described in the supplementary information.', { used: c.total, all: c.total + c.missing }) : tr('All {n} values were used.', { n: c.total });
        const unitS = tr('The {many} of one {h} shared what was given, so the {h} is the unit: the test compares the {hs}, and each {one} counts within its {h}.', { many: c.many, one: c.one, h: x.hOne, hs: x.hMany });
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used, kit.runsLine ? kit.runsLine(c.data.runs) : ''].filter(Boolean).join(' ')])] };
      }
      if (id === 'robust') return { id: 'robust', heading: tr('Extra checks, not planned in advance'), rows: [row(kit.withUnit(x.m), tr('None were run.'))] };
      if (id === 'effect') return { id: 'effect', heading: tr('Effect sizes'), rows: effects(x, tr).map(([a, b]) => row(a, b)) };
      return null;
    },
  };

  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  R.register({ id: 'survivalextra', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, perUnit, planWords, planCompares, planCount, plannedAs, gather, screen, report, describeRefusal: true, ownCluster: true });
})(typeof window !== 'undefined' ? window : globalThis);
