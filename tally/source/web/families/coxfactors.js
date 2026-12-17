// The Cox model with three factors (job wire-three, 5 Dec 2026): `cox3`, the hazards compared with all three questions and
// every interaction (engine/results/threefactor.mjs cox3: Efron ties, Type III likelihood-ratio tests in the sum-to-zero
// coding, the highest interaction read first; where it is present, the treatment's hazard ratio is given at each level of
// the factors it depends on, otherwise averaged; profile-likelihood intervals, Holm across the ratios). Numbers come only
// from the engine; the figure is the survival family's (families/survival.js): the engine's Kaplan-Meier curves of each
// combination, drawn by the figure code's 'survival' graph. The data are read from the sheet by gather (as survival.js).
// The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  const decimalsOf = (X, t, j) => R.places(X, t, j);   /* counts 4e-3 as 3 decimals (registry.js; trial-gaps c) */
  if (!R) return;
  const TESTS = { cox3: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { cox3: 'Cox model with all three questions and every interaction (hazard ratios)' };
  const NB = ' ', TIMES = '×';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  /* a ratio: two decimals, or two significant digits below 0.1 (as survival.js) */
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pEqC = (...a) => R.P.main(pEq(...a));   /* a check on the Result page: P < 0.001 alone, the exact value is in All the details (wording job, 7 Dec 2026) */
  const pHolm = c => R.P.bound(`P${NB}=${NB}${R.P.text(c.pHolm, c.pHolmShown, false)}`);
  const pCheck = p => R.P.eq(p).replace(/\u00a0/g, NB);   /* one formatter for the checks: 2 significant figures, < 0.001 alone (wording job, 7 Dec 2026) */
  const cellName = lv => lv.join(', ');

  /* ---------------- the datasheet: the treatment, time and event of each unit (survival.js gather) ---------------- */
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  function gather({ t, X, a, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark a group column, a time column and a column that says whether the event happened.') };
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } }), je = roleAt(labels, 'event');
    if (!w.ok || w.group < 0 || w.measure < 0 || je < 0) return need;
    const jg = w.group, jt = w.measure, id = w.id, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), x = cell(jt, r), e = cell(je, r);
      if (!g && !x && !e) continue;
      const lab = ((labels.sheet && labels.sheet.left) || []).find(q => q.row === r && (q.col === undefined || q.col === jt || q.col === je || (id >= 0 && q.col === id)));
      const mk = X.mark(t, r, jt) || X.mark(t, r, je) || (id >= 0 ? X.mark(t, r, id) : null) || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: x && e ? x + '\t' + e : '', num: x && e ? x : '', event: /^(yes|1|true)$/i.test(e), holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jt);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jt].name,
      decimals: decimalsOf(X, t, jt), others: [], holder: '', eventCol: t.cols[je].name, timeToEvent: true };
  }
  const YN = ['yes', 'no', '1', '0', 'true', 'false'];
  function screen(d, an, { tr, trn, PL, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark && r.mark.kind === 'out').length, died = d.rows.filter(r => r.mark && r.mark.kind === 'died').length;
    const s = PL().subj({}), ids = live.map(r => r.id), unique = new Set(ids).size === ids.length, vs = live.map(r => r.value.split('\t'));
    const times = vs.every(v => /^\s*(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v[0])), answers = vs.every(v => YN.includes(v[1].toLowerCase()));
    return { card: tr('Compare the time to an event'), title: tr('Compare the time to an event'),
      heads: [tr('Columns'), tr('Groups'), tr('Per group'), tr('Values'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol, d.eventCol].join(', '), d.order.join(', '), list(d.order.map(g => String(live.filter(r => r.group === g).length))), tr('Times, and whether the event happened'),
        [out ? trn(out, '1 left out', '{n} left out') : '', died ? trn(died, '1 died', '{n} died') : ''].filter(Boolean).join(', ') || tr('None')],
      checks: [[unique, tr('One row per {one}', { one: s.one })], [d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })],
        [times, tr('Times that are numbers, none below zero')], [answers, tr('The event answered yes or no')]] };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    if (!isRec(input) || ![input.time, input.event, input.factor, input.B, input.C].every(Array.isArray)) return 'test_needs_time_event_and_group';
    const n = input.time.length;
    if (![input.event, input.factor, input.B, input.C].every(a => a.length === n)) return 'columns_differ_in_length';
    if (input.cluster || input.strata) return 'units_sharing_a_holder_not_run_yet';
    return new Set(input.factor.map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* each combination of the three factors (the first outermost), in the order of the engine's levels: its times and events, the columns' names */
  function cellsOf(x) {
    const lv = k => [...new Set(x[k].map(String))], A = lv('factor'), B = lv('B'), C = lv('C'), out = [];
    for (const a of A) for (const b of B) for (const c of C) {
      const idx = x.time.map((_, i) => i).filter(i => String(x.factor[i]) === a && String(x.B[i]) === b && String(x.C[i]) === c);
      if (idx.length) out.push({ lv: [a, b, c], idx });
    }
    return out;
  }
  function input(b) {
    const x = b.input, names = b.columns && Array.isArray(b.columns.names) ? b.columns.names.map(String) : [];
    const groups = cellsOf(x).map(c => ({ name: cellName(c.lv), values: c.idx.map(i => x.time[i]), events: c.idx.map(i => (x.event[i] ? 1 : 0)), lv: c.lv, fac: names }));
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  /* the test, and the Kaplan-Meier curves of each combination for the figure (the engine's own) */
  async function runs(A, id, inp, options, unit, call) {
    if (unit && Number.isFinite(unit.rows) && unit.rows !== unit.n) return { ok: false, reason: 'units_with_more_than_one_row_not_run_yet' };
    const primary = await call(A, id, inp, options), cells = cellsOf(inp), g = [];
    cells.forEach(c => c.idx.forEach(i => { g[i] = cellName(c.lv); }));
    const km = await call(A, 'kaplanmeier', { time: inp.time, event: inp.event, group: g }, { order: cells.map(c => cellName(c.lv)), curve: true });
    const keep = km.result && km.result.ok ? { test: 'kaplanmeier', result: { ok: true, groups: km.result.groups.map(q => ({ name: q.name, n: q.n, events: q.events, median: q.median, medianCi: q.medianCi, medianReached: q.medianReached, curve: q.curve })) } } : km;
    return { primary, robustness: [keep], power: null, means: [] };
  }
  /* the engine ran the plan's test: Type III likelihood ratio at the planned level, Holm over each level against the control */
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.test && pr.test.alpha === an.alpha && pr.test.type === 3 && pr.effect && pr.effect.family
    && /^holm/.test(String(pr.effect.family.adjustment)) && pr.effect.family.rule === 'each_against_control');

  /* ---------------- the plan ---------------- */
  /* the question flow's three-question route (choice.js) names the third factor as a block marked factor: true, which the plan keeps
     (qflow.js chosen) as a count of blocks and blockRoles with the column f3 names: it is the model's third factor, not something allowed
     for, so it is not counted; any other block (something allowed for) is refused as before (job wiring-followups, 5 Dec 2026) */
  const third = (c, b) => !!b && (b.factor === true || (c.factors === 'three' && !!c.f3 && b.col === c.f3));
  const plans = (c, g) => { const k = c.k || g.length, list = Array.isArray(c.blocks) ? c.blocks : Array.isArray(c.blockRoles) ? c.blockRoles : null,
      blocks = list ? list.filter(b => !third(c, b)).length : c.blocks;
    return k >= 2 && !blocks && !c.cluster && !c.summary && !c.start && !c.log && !c.reps && !c.period && !c.mixed && !c.family; };
  const planWords = (id, o, tr) => tr('Cox model with the three factors and every interaction (likelihood-ratio tests), hazard ratios against the first group, Holm-adjusted, two-sided');
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, the highest interaction first, then the hazard ratios, Holm-adjusted', { a: alpha }), comparisons: tr('Hazard ratios against the first group, Holm-adjusted') });

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, a = p.plan.answers, s = PL().subj(a), g0 = D.groups[0] || {}, fac = Array.isArray(g0.fac) ? g0.fac : [];
    const F = colName(fac[0] || D.groupCol) || tr('first factor'), B = colName(fac[1]) || tr('second factor'), C = colName(fac[2]) || tr('third factor');
    const key = { factor: F, A: F, B, C }, term = t => String(t).split(':').map(k => key[k] || k).join(NB + TIMES + NB);
    const um = /\(([^)]*)\)\s*$/.exec(String(D.measureCol || ''));
    const alpha = (R0.planned && R0.planned.alpha) || a.alpha || pr.test.alpha || 0.05, ef = pr.effect || {};
    const km = (R0.robustness || []).find(r => r && r.test === 'kaplanmeier');
    return { R0, D, pr, s, F, B, C, term, ef, cons: ef.contrasts || [], inter: pr.interaction || {}, alpha, many: s.many, one: s.one, time: colName(D.measureCol) || D.measure, unit: um ? um[1] : '',
      dec: Math.min(3, Math.max(0, D.decimals || 0)), km: km && km.result && km.result.ok ? km.result : null, ctl: ef.family ? String(ef.family.control) : '' };
  }
  /* "in f and x": the levels a ratio is given at */
  /* a level is named with its factor when the bare name could be read as another factor's level ("in female and grandmother's diet
     high sugar", where own diet also has a level "high sugar"); otherwise the level alone ("in f and x") */
  const atList = (x, c, tr) => {
    const lv = x.pr.levels || {}, fk = x.pr.factors || {}, by = Array.isArray(fk.by) ? fk.by : [], name = { B: x.B, C: x.C }, key = { B: by[0], C: by[1] };
    const clash = k => { const v = String(c.at[k]); return [fk.factor, ...by].some(f => f !== key[k] && (lv[f] || []).map(String).includes(v)); };
    const at = c.at ? ['B', 'C'].filter(k => c.at[k] !== undefined).map(k => (clash(k) ? `${lower1(name[k])} ${c.at[k]}` : String(c.at[k]))) : [];
    return at.join(' ' + tr('and') + ' '); };
  const atWords = (x, c, tr) => { const l = atList(x, c, tr); return l ? tr('in {l}', { l }) : ''; };
  const ci = (c, tr) => `${c.ciOpen && c.ciOpen[0] ? '0' : ratio(c.ci[0])} ${tr('to')} ${c.ciOpen && c.ciOpen[1] ? '∞' : ratio(c.ci[1])}`;
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): each finding with its P; the Cox model, LR χ² and Holm are in All the
     details. The report keeps the full words. */
  function words(x, kit, plain) {
    const { tr } = kit, i = x.inter, f = lower1(x.F), t = lower1(x.time), byWhat = (x.ef.at || []).map(k => lower1(k === 'B' ? x.B : x.C));
    const lrOf = r => tr('LR χ²({d}){nb}={nb}{v}, {p}', { d: r.df, v: num(r.value, 2), p: pEq(r), nb: NB });
    /* a term of the treatment: the engine names it 'factor:B' (its input's keys); 'A:B' is the same term in the references' names */
    const rowOf = t => (x.pr.test.rows || []).find(r => r.term === t || r.term === t.replace(/^A(?=:)/, 'factor'));
    const three = `${x.F}${NB}${TIMES}${NB}${x.B}${NB}${TIMES}${NB}${x.C}`, reason = x.ef.reason;
    /* the interactions that decided where the ratios are given (threefactor.mjs decide): cited, never the three-way term in their place (science review, 5 Dec 2026) */
    const twoWays = ['A:B', 'A:C'].filter(t => (x.ef.at || []).includes(t === 'A:B' ? 'B' : 'C')).map(rowOf).filter(Boolean);
    let lead;
    const bw = byWhat.join(' ' + tr('and') + ' ');
    if (plain) {
      if (x.ef.report === 'simple_effects' && byWhat.length && reason === 'three_way_interaction_present') lead = tr('The effect of {f} on {t} depended on {b} and {c} together ({p}).', { f, t, b: lower1(x.B), c: lower1(x.C), p: pEq(i) });   /* the P is the three-way term's (science review, 6 Dec 2026) */
      else if (x.ef.report === 'simple_effects' && byWhat.length && reason !== 'asked_each_level' && twoWays.length) {
        const nm = r => (/:B$/.test(r.term) ? lower1(x.B) : lower1(x.C));
        lead = tr('The effect of {f} on {t} depended on {list}.', { f, t, list: twoWays.map(r => tr('{w} ({p})', { w: nm(r), p: pEq(r) })).join(' ' + tr('and on') + ' ') })
          + ' ' + tr('There was no significant interaction between {f}, {b} and {c} ({p}).', { f, b: lower1(x.B), c: lower1(x.C), p: pEq(i) });
      } else if (x.ef.report === 'simple_effects' && byWhat.length) lead = tr('The effect of {f} on {t} is given in each combination of {bw} ({f} × {b} × {c} interaction, {p}).', { f, t, bw, b: lower1(x.B), c: lower1(x.C), p: pEq(i) });
      else { const sig = x.cons.some(c => c.pHolm < x.alpha);
        lead = (sig ? tr('{t} differed between the {f} groups.', { t: x.time, f }) : tr('{t} did not differ significantly between the {f} groups.', { t: x.time, f })) + ' ' + tr('There was no significant interaction between {f}, {b} and {c} ({p}).', { f, b: lower1(x.B), c: lower1(x.C), p: pEq(i) }); }
      lead = R.P.bound(lead);
    } else if (x.ef.report === 'simple_effects' && byWhat.length && reason === 'three_way_interaction_present') lead = R.sciLine(tr('The effect of {f} on {t} depended on {b}', { f, t, b: byWhat.join(' ' + tr('and') + ' ') }), tr('(Cox model, {term} interaction: {lr})', { term: three, lr: lrOf(i) }));
    else if (x.ef.report === 'simple_effects' && byWhat.length && reason !== 'asked_each_level' && twoWays.length)
      lead = R.sciLine(tr('The effect of {f} on {t} depended on {b}', { f, t, b: byWhat.join(' ' + tr('and') + ' ') }),
        tr('(Cox model; {term} interaction not significant: {lr}; {two})', { term: three, lr: lrOf(i), two: twoWays.map(r => tr('{term} interaction: {lr}', { term: x.term(r.term), lr: lrOf(r) })).join('; ') }));
    else if (x.ef.report === 'simple_effects' && byWhat.length)
      lead = R.sciLine(tr('The effect of {f} on {t}, in each combination of {b}', { f, t, b: byWhat.join(' ' + tr('and') + ' ') }), tr('(Cox model, {term} interaction: {lr})', { term: three, lr: lrOf(i) }));
    else { const sig = x.cons.some(c => c.pHolm < x.alpha);
      lead = R.sciLine(sig ? tr('{t} differed between the {f} groups', { t: x.time, f }) : tr('{t} did not differ significantly between the {f} groups', { t: x.time, f }),
        tr('(Cox model; {term} interaction not significant: {lr})', { term: three, lr: lrOf(i) })); }
    /* one sentence for each comparison, the subgroup named first: "In the female and high sugar subgroup, the hazard was higher for A than for B (hazard ratio 6.63, 95% CI 4.65 to 9.49; Holm-adjusted P < 0.001)." */
    const adjW = x.cons.length > 1 ? (plain ? tr('adjusted') : tr('Holm-adjusted')) + ' ' : '';
    const avg = x.ef.report !== 'simple_effects' ? tr('Across the levels of {b} and {c}, ', { b: lower1(x.B), c: lower1(x.C) }) : '';
    const sentence = (c, first) => {
      const a = c.of[0], b = c.of[1], at = atList(x, c, tr), sg = fin(c.pHolm) ? c.pHolm < x.alpha : false;
      const where = at ? tr('In the {l} subgroup, ', { l: at }) : avg;
      const num = tr('hazard ratio {r}, 95% CI {ci}; {adj}{p}', { r: ratio(c.estimate), ci: ci(c, tr), adj: adjW, p: pHolm(c) });
      const core = sg ? (c.estimate > 1 ? tr('the hazard was higher for {a} than for {b}', { a, b }) : tr('the hazard was lower for {a} than for {b}', { a, b })) : tr('the hazard did not differ significantly between {a} and {b}', { a, b });
      const s1 = where + core + ' (' + num + ').';
      return where ? s1 : s1.charAt(0).toUpperCase() + s1.slice(1);
    };
    const body = x.cons.map((c, i) => sentence(c, i === 0)).join(' ');
    return [lead, x.cons.length ? `${body}${plain || x.cons.length < 2 ? '' : ' ' + tr('The 95% CIs are not adjusted for multiple comparisons.')}` : ''].filter(Boolean);
  }
  function checks(x, tr) {
    const ck = x.pr.checks || [], ph = ck.find(c => c.id === 'proportional_hazards'), epc = ck.find(c => c.id === 'events_per_coefficient'), size = ck.find(c => c.id === 'units_per_cell'), out = [];
    if (ph) out.push({ label: tr('Proportional hazards'), text: !fin(ph.p) ? tr('not judged') : (ph.outcome === 'departure' ? tr('a hazard ratio changed over time, so it is an average over the follow-up') : tr('the hazard ratios did not change significantly over time'))
      + ` (${tr('χ²({d}){nb}={nb}{v}, {p}', { d: ph.df, v: num(ph.value, 2), p: pCheck(ph.p), nb: NB })})` });
    if (epc) out.push({ label: tr('Events per coefficient'), text: epc.outcome === 'few' ? tr('{v} ({e} events, {c} coefficients): fewer than 10, so treat the intervals as approximate', { v: num(epc.value, 1), e: epc.events, c: epc.coefficients })
      : tr('{v} ({e} events, {c} coefficients)', { v: num(epc.value, 1), e: epc.events, c: epc.coefficients }) });
    if (size) { const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns);
      out.push({ label: tr('Group sizes'), text: lo === hi ? tr('equal, {n} {many} in each', { n: lo, many: x.many }) : tr('unequal, from {lo} to {hi} {many} per group', { lo, hi, many: x.many }) }); }
    const sens = x.pr.sensitivity;
    if (sens && sens.id === 'type_2' && sens.result) {
      const r = (sens.result.rows || []).find(q => q.term === x.inter.term), clear = r && r.p < x.alpha, was = !!x.inter.present;
      if (r) out.push({ id: 'type2', label: tr('Type II tests'), text: clear === was ? tr('the same conclusion on the {t} interaction ({p})', { t: x.term(x.inter.term), p: pEqC(r) }) : tr('a different conclusion on the {t} interaction ({p}), so it is uncertain', { t: x.term(x.inter.term), p: pEqC(r) }) });
    }
    return out;
  }
  /* each combination: n, events, median time with its 95% CI (the engine's Kaplan-Meier) */
  function tableData(x, tr) {
    const time = v => (fin(v) ? String(+v.toFixed(Math.min(4, x.dec + 1))) : tr('not reached'));
    const what = `${tr('Median {t}, 95% CI', { t: lower1(x.time) })}${x.unit ? ` (${x.unit})` : ''}`;
    const fk = x.pr.factors || {}, keys = [fk.factor].concat(Array.isArray(fk.by) ? fk.by : []);
    const rows = (x.pr.cells || []).map(c => { const lv = keys.map(k => String(c.levels[k])), k = x.km && x.km.groups.find(q => q.name === cellName(lv));
      return lv.concat([String(c.n), String(c.events), k ? `${k.medianReached ? time(k.median) : tr('not reached')} (${time((k.medianCi || [])[0])} ${tr('to')} ${time((k.medianCi || [])[1])})` : '']); });
    return { head: [x.F, x.B, x.C, 'n', tr('Events'), what], rows };
  }

  /* ---------------- the figure: the Kaplan-Meier curves of each combination (the figure code's 'survival' graph, as survival.js) ---------------- */
  function curveData(km, F) {
    const gs = km.groups.filter(g => g.curve && Array.isArray(g.curve.time));
    if (!gs.length || gs.length !== km.groups.length) return null;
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
  /* the figure's legend, the same words on the Result page and in the report */
  function legendOf(x, tr) {
    const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns);
    return tr('Kaplan-Meier curves of {a} in each combination of {b} and {c} ({n}). Each step down is an event; each tick is one or more {many} censored at that time.',
      { a: lower1(x.F), b: lower1(x.B), c: lower1(x.C), many: x.many, n: lo === hi ? tr('n = {n} {many} per group', { n: lo, many: x.many }) : tr('n = {lo} to {hi} {many} per group', { lo, hi, many: x.many }) });
  }
  /* the small panels: one for each combination of the second and third factors, [{ title, svg }], or { bad } (the Result page and the report) */
  function panelsOf(x, F, tr) {
    const fk = x.pr.factors || {}, by = Array.isArray(fk.by) ? fk.by : [], lv = x.pr.levels || {}, A = lv[fk.factor] || [], Bs = lv[by[0]] || [], Cs = lv[by[1]] || [];
    const xTitle = x.unit ? `${x.time} (${x.unit})` : x.time, out = [];
    if (!x.km) return { bad: 'no-data' };
    /* one time axis for every panel, about three steps of a round size; each axis title once (the left column, the bottom row) */
    const tmax = Math.max(0, ...x.km.groups.map(g => (g.curve && g.curve.time.length ? g.curve.time[g.curve.time.length - 1] : 0)));
    const raw = (tmax || 1) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = (raw / mag <= 1 ? 1 : raw / mag <= 2 ? 2 : raw / mag <= 2.5 ? 2.5 : raw / mag <= 5 ? 5 : 10) * mag;
    const xAxis = { from: 0, to: Math.ceil(tmax / step - 1e-9) * step || step, step };
    /* every panel at the sizes of the bottom-left one, which has both titles and so the sizes they were fitted to (the figure code
       shrinks a title that does not fit, and a panel with one title only would keep the full size: two sizes in one figure) */
    let text = null;
    const one = (bi, ci, extra) => { const b = Bs[bi], c = Cs[ci], sub = { groups: A.map(a => { const q = x.km.groups.find(g => g.name === cellName([a, b, c])); return q ? Object.assign({}, q, { name: a }) : null; }).filter(Boolean) }, curve = sub.groups.length ? curveData(sub, F) : null;
      return curve ? F.make(Object.assign({ graph: 'survival', key: { show: false }, survival: { band: false, atRisk: false }, size: { w: 80, h: 50 }, xAxis }, extra),
        { curve, xTitle: bi === Bs.length - 1 ? xTitle : '', yTitle: ci === 0 ? tr('Proportion event-free') : '' }) : { ok: false, reason: 'no-data' }; };
    if (Bs.length && Cs.length) {
      const r0 = one(Bs.length - 1, 0, {}), size = el => { const m = r0.ok ? new RegExp(`data-el="${el}"[^]*?font-size="([\\d.]+)"`).exec(r0.svg) : null; return m ? +m[1] : null; };
      const ts = size('x-title'), ls = size('y-labels');
      if (ts && ls) text = { tick: ls, group: ts, title: ts, p: 10 };   /* the curves' names at the titles' size, not over the curves */
    }
    for (const [bi, b] of Bs.entries()) for (const [ci, c] of Cs.entries()) {
      const r = one(bi, ci, text ? { text } : {});
      if (!r.ok) return { bad: r.reason };
      out.push({ title: `${x.B} ${b}, ${lower1(x.C)} ${c}`, svg: r.svg, row: bi, col: ci });
    }
    return out.length ? { panels: out, rows: Bs.length, cols: Cs.length } : { bad: 'no-data' };
  }
  /* one small panel for each combination of the second and third factors, with a curve for each level of the first: the
     treatment's curves side by side where its effect is read (eight curves in one plot cannot be told apart) */
  function drawn(kit, x) {
    const { el, tr } = kit, F = kit.root.TallyFigures;
    if (!F || !F.make) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: tr('The figure code is not in this page.') }));
    if (!F.make.preset && kit.root.TALLY_FIGURE_PRESET) F.make.preset = kit.root.TALLY_FIGURE_PRESET;
    const got = panelsOf(x, F, tr);
    if (got.bad) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords(got.bad, tr) }));
    const panels = got.panels.map(q => el('div', { class: 'fpanel' }, el('p', { class: 'fpt', text: q.title }), el('div', { class: 'svgbox', svg: q.svg })));
    return el('figure', { class: 'rfig' }, el('div', { class: 'fpanels' }, ...panels), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legendOf(x, tr)), kit.editLink());
  }

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), t = tableData(x, tr), ck = checks(x, tr);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el('td', { text: c, class: i < 3 ? 'lv' : null }))))));
    const box = el('div', { class: 'ftab' }, table, el('h3', { class: 'ckh', text: tr('Checks') }), el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text))));
    return { words: words(x, kit, true), table: box, figure: drawn(kit, x) };
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = facts(p, kit), pr = x.pr, n = pr.counts.total;
    const lrTable = rows => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, [tr('Term'), 'df', tr('LR χ²'), 'P'].map(h => el('th', { text: h })))),
      el('tbody', {}, rows.map(r => el('tr', {}, [x.term(r.term), String(r.df), num(r.value, 2), R.P.cell(r.p, r.shown, r.belowFloor)].map(c => el('td', { text: c }))))));
    const sens = pr.sensitivity && pr.sensitivity.id === 'type_2' && pr.sensitivity.result ? pr.sensitivity.result.rows : null;
    const hr = x.cons.map(c => [tr('{a} against {b}', { a: c.of[0], b: c.of[1] }) + (atWords(x, c, tr) ? ' ' + atWords(x, c, tr) : ''),
      `${ratio(c.estimate)}, 95% CI ${ci(c, tr)}; LR χ²(${c.df}) = ${num(c.value, 2)}; ${tr('P (Holm) = {p}', { p: R.P.text(c.pHolm, c.pHolmShown, false) })}`]);
    const data = [el('h3', { text: tr('Type III likelihood-ratio tests') }), lrTable(pr.test.rows)].concat(sens ? [el('h3', { text: tr('Type II likelihood-ratio tests') }), lrTable(sens)] : []);
    const test = [el('h3', { text: tr('Test') }),
      kv([[tr('Test'), tr('Cox model (Efron ties) with {a}, {b}, {c} and every interaction; Type III likelihood-ratio tests, sum-to-zero coding; two-sided', { a: x.F, b: x.B, c: x.C })],
        [tr('Interaction read first'), `${x.term(x.inter.term)}: LR χ²(${x.inter.df}) = ${num(x.inter.value, 2)}, ${pEq(x.inter)}`],
        [tr('Events'), String(pr.model.events)], [tr('Significance level'), String(pr.test.alpha)]]),
      el('h3', { text: tr('Hazard ratios') }),
      kv([...hr, hr.length ? [tr('Interval'), tr('profile likelihood; P values Holm-adjusted across the {n} ratios', { n: hr.length })] : null])];
    return { data, test, analysed: trn(n, '1 {one}', '{n} {many}', { one: x.one, many: x.many }) };
  }

  /* ---------------- the report's words (report-writer.js, report-page.js; families/registry.js report) ---------------- */
  /* the facts of the report's own result c, through facts() above, so the report says what the Result page says.
     c is the writer's context, or (Figure 1) the report page's inputs, whose measures are the plan's */
  function ofReport(c, kit) {
    const m = (c.measures || (c.plan && c.plan.measures) || [])[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !r.input || !Array.isArray(r.input.groups)) return null;
    const tr = kit.tr, D = { groups: r.input.groups, measure: m.name, measureCol: m.unit ? `${m.name} (${m.unit})` : m.name, decimals: m.decimals, groupCol: '' };
    /* the subject word: the writer's (c.one, c.many), else the report inputs' own (c.plan.unit, the sheet's subject), never "units" when a word is known (trial-gaps, 5 Dec 2026) */
    const pu = (c.plan && c.plan.unit) || {}, PL = () => ({ subj: () => ({ one: c.one || pu.one || tr('unit'), many: c.many || pu.many || tr('units') }) });
    const p = { result: { data: D, primary: { test: r.primary.test, result: pr }, planned: { alpha: c.alpha || pr.test.alpha }, robustness: r.robustness || [] }, plan: { answers: {} } };
    return Object.assign(facts(p, { tr, PL }), { m, r });
  }
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the Cox model'), testName: tr('Cox model with three factors') }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    /* the Test row of "How the test was chosen": the model, how its terms are tested, the order they are read in and the ratios' adjustment */
    testRow(c, nP, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return '';
      return tr("Cox proportional-hazards model (Efron's method for tied times) with {a}, {b}, {c} and every interaction; each term tested by a Type III likelihood-ratio test in the sum-to-zero coding, the highest interaction first. Where an interaction with {a} is found, the hazard ratio of {a} is given at each level of the factor it depends on, otherwise averaged; profile-likelihood 95% CIs, not adjusted, and Holm's adjustment of P across the ratios, two-sided. Each {one} counts for as long as it was followed; one still without the event when last seen is censored, not left out. It assumes that each hazard ratio is the same over the follow-up",
        { a: lower1(x.F), b: lower1(x.B), c: lower1(x.C), one: c.one });
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    /* what a "group" is: each combination of the three factors */
    names(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return {};
      const v = { a: lower1(x.F), b: lower1(x.B), c: lower1(x.C) };
      return { fOne: tr('combination of {a}, {b} and {c}', v), fMany: tr('combinations of {a}, {b} and {c}', v) };
    },
    /* the first sentence of Methods: the units and the levels of each factor, never the combinations' names run together ("ctl, f, x, ctl, f, z") */
    methodsFirst(c, kit) {
      const { tr, rich, list } = kit, x = ofReport(c, kit); if (!x) return null;
      const fk = x.pr.factors || {}, lv = x.pr.levels || {}, keys = [fk.factor].concat(Array.isArray(fk.by) ? fk.by : []), names = [x.F, x.B, x.C];
      const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns), pl = c.plan;
      const v = { n: c.total + c.missing, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '', per: lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }), k: ns.length,
        fac: list(keys.map((k, i) => tr('{f} ({levels})', { f: lower1(names[i]), levels: (lv[k] || []).join(', ') }))) };
      return rich(pl.latin && c.data.ids ? '{n} {who} ({latin}; {ids}) were studied, {per} in each of {k} combinations of {fac}.' : pl.latin ? '{n} {who} ({latin}) were studied, {per} in each of {k} combinations of {fac}.'
        : c.data.ids ? '{n} {who} ({ids}) were studied, {per} in each of {k} combinations of {fac}.' : '{n} {who} were studied, {per} in each of {k} combinations of {fac}.', v);
    },
    how(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return null;
      const ns = x.pr.counts.byCell, lo = Math.min(...ns), hi = Math.max(...ns);
      return { question: tr('Whether the time to the event differs between the {a} groups, and whether that depends on {b} and {c}', { a: lower1(x.F), b: lower1(x.B), c: lower1(x.C) }),
        unit: [tr('Groups and unit'), tr('{k} {many}, {per} {units} each. The {t} of each {one} and whether the event happened were recorded.', { k: ns.length, many: c.fMany, per: lo === hi ? String(lo) : tr('{lo} to {hi}', { lo, hi }), units: c.many, t: lower1(x.time), one: c.one }) + ' ' +
          (c.alone ? tr('Each {one} was {kept} alone; thus, each {one} is the experimental unit', { one: c.one, kept: c.kept }) : tr('How the {many} were housed is not known, so whether one could affect another is not known', { many: c.many }))] };
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      const indep = row(tr('Independence'), c.alone ? tr('Each {one} was {kept} alone. No averaging was needed; the {one} is the unit', { one: c.one, kept: c.kept })
        : tr('Not known: how the {many} were housed was not entered. The analysis treats each {one} as one independent value; if they shared a container, the container should be the unit', { many: c.many, one: c.one }));
      const cens = x.km ? x.km.groups.reduce((s0, g) => s0 + (g.n - g.events), 0) : null;
      const n = x.cons.length;
      return [indep].concat(cens === null ? [] : [row(tr('Censoring'), tr('{n} of {all} {many} were censored. The method assumes that being censored says nothing about when the event would have happened', { n: cens, all: x.pr.counts.total, many: c.many }))],
        checks(x, tr).filter(q => q.id !== 'type2').map(q => row(q.label, q.text)),
        [row(tr('Several comparisons'), n > 1 ? tr("{n} hazard ratios are given, so a small P can arise by chance. Holm's adjustment was applied to the P of each hazard ratio; the P of the main effects and of the interactions is not adjusted", { n: kit.cap(kit.word(n)) }) : tr('Only one hazard ratio is given, so no adjustment was needed'))]);
    },
    /* Figure 1 of the report: the Result page's small panels (panelsOf above), each titled, in the same rows and columns */
    draw(c, pageW, { tr, root: W }) {
      const F = W && W.TallyFigures, x = ofReport(c, { tr });
      if (!x || !F || !F.make) return { ok: false, reason: tr('no figure is drawn for this test') };
      if (!F.make.preset && W.TALLY_FIGURE_PRESET) F.make.preset = W.TALLY_FIGURE_PRESET;
      const got = panelsOf(x, F, tr);
      if (got.bad) return { ok: false, reason: R.figureWords(got.bad, tr) };
      /* in points, as the figure code draws: each panel 80 x 50 mm under its title, the title at the axis numbers' size or smaller to fit */
      const PT = 72 / 25.4, pw = 80 * PT, ph = 50 * PT, th = 16, w = pw * got.cols, h = (ph + th) * got.rows, wMm = 80 * got.cols, hMm = Math.round(h / PT * 10) / 10;
      const fit = t => { let s = 11; while (s > 6 && F.text && F.text.width && F.text.width(t, s) > pw - 4) s -= 0.5; return s; };
      const body = got.panels.map(q => `<text x="${(q.col * pw + pw / 2).toFixed(1)}" y="${(q.row * (ph + th) + 11).toFixed(1)}" text-anchor="middle" font-size="${fit(q.title)}" fill="#1d2b3a">${esc(q.title)}</text>`
        + q.svg.replace(/^<svg\b[^>]*?\swidth="[^"]*"/, m0 => m0.replace(/\swidth="[^"]*"/, ` x="${(q.col * pw).toFixed(2)}" y="${(q.row * (ph + th) + th).toFixed(2)}" width="${pw.toFixed(2)}"`)).replace(/^(<svg\b[^>]*?)\sheight="[^"]*"/, `$1 height="${ph.toFixed(2)}"`)).join('');
      return { ok: true, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${wMm}mm" height="${hMm}mm" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" font-family="Lexend,sans-serif">${body}</svg>`, page: { w: wMm, h: hMm } };
    },
    section(id, c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'results') {
        const t = tableData(x, tr);
        const t2 = { columns: [tr('Term'), tr('df'), tr('LR χ²'), tr('P')], rows: (x.pr.test.rows || []).map(r => [x.term(r.term), String(r.df), num(r.value, 2), kit.fmtCell(r.p)]) };
        return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }, t2], paragraphs: [words(x, { tr }).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
      }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: legendOf(x, tr) };
      if (id === 'robust') {
        /* the Type II tests, said here once (not again among the checks) */
        const t2 = checks(x, tr).find(q => q.id === 'type2');
        return { id: 'robust', heading: tr('Extra checks, not planned in advance'), rows: [row(t2 ? t2.label : kit.withUnit(x.m), t2 ? t2.text : tr('None were run.'))] };
      }
      if (id === 'effect') {
        const rows = x.cons.map(q => row(tr('Hazard ratio, {a} against {b}', { a: q.of[0], b: q.of[1] }) + (atWords(x, q, tr) ? ' ' + atWords(x, q, tr) : ''), `${ratio(q.estimate)} (${tr('95% CI {r}', { r: ci(q, tr) })})`));
        return { id: 'effect', heading: tr('Effect sizes'), rows };
      }
      return null;
    },
  };
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  R.register({ id: 'coxfactors', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, planWords, planCompares, planCount, plannedAs, gather, screen, report, describeRefusal: true });
})(typeof window !== 'undefined' ? window : globalThis);
