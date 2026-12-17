// One value for each unit (job stats-g7-s1, 10 Dec 2026; rows 7.1, 7.2 and 7.17 of docs/STATS-PROGRESS.md), each picked from the list. Each test id is
// the engine's own front-door id (engine/results/index.mjs):
//   cluster-summary  7.1: one mean for each holder (the unit of the design: the cage, pot or dish, or the one measured several times), then the
//                    groups compared on those means by least squares, every holder counting the same (engine/mixed/fallback.mjs clusterSummary,
//                    Hayes and Moulton 2017, ch. 10). Before it, 7.17: the engine's check that averaging is allowed (engine/results/designcheck.mjs
//                    unitAveraging, plan 'average'): a holder holding more than one group is refused, since its mean would mix the groups
//   auc              7.2: the area under each subject's curve over time (linear trapezoid), or the incremental area above its first reading, chosen
//                    on the "You chose" page before the run (designSummary), then the groups compared on one area per unit by Welch's t-test (two
//                    groups) or Welch's ANOVA with Holm pairs (engine/results/auc.mjs). The unit is the subject, or the holder when the design
//                    says the holder is the unit (each holder the plain mean of its subjects' areas)
// The hand-over (handover.js g7Run) reads the sheet and names the unit; numbers come only from the engine; the figures draw the engine's values.
// MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['cluster-summary', 'auc'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { 'cluster-summary': 'Cluster summary (one mean per holder)', auc: 'Area under the curve per subject' };
  const NB = ' ', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const bg = R.big(v, k - 1); if (bg) return bg; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  const plural = (n, one, many) => (n === 1 ? one : many);
  /* the engine's refusals, under codes the adapter words (engine-adapter.js) */
  const REASONS = {
    'cluster-summary': { averaging_across_within_unit_factor: 'g7_averaging_across_groups', 'predictor-varies-within-cluster': 'g7_averaging_across_groups', 'too-few-clusters': 'g7_too_few_clusters',
      'no-variation-between-clusters': 'g7_no_variation', 'effects-not-estimable': 'g7_layout', 'no-residual-variation': 'g7_no_variation', 'estimate-not-finite': 'g7_layout', 'cluster-is-a-fixed-term': 'g7_layout' },
    auc: { duplicate_times_in_subject: 'g7_time_repeats', subject_in_two_groups: 'g7_subject_two_groups', subject_in_two_holders: 'g7_subject_two_holders', holder_in_two_groups: 'g7_averaging_across_groups',
      no_subject_with_2_time_points: 'g7_too_few_times', time_not_numbers: 'g7_layout', values_not_numbers: 'g7_layout', missing_values: 'g7_layout', bad_columns: 'g7_layout', columns_differ_in_length: 'g7_layout' },
  };
  const mapReason = (id, q) => (q && q.ok === false && REASONS[id] && REASONS[id][q.reason] ? Object.assign({}, q, { reason: REASONS[id][q.reason], engineReason: q.reason }) : q);

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = rec(options) ? options : {};
    if (id === 'cluster-summary') {
      /* 7.17 first: averaging the rows of each holder is allowed only when each holder holds one group (plan 'average'); the counts per holder go with the result */
      const chk = await call(A, 'unit_averaging_check', { unit: input.data.c.slice(), group: input.data.g.slice() }, { plan: 'average' }), q = chk.result;
      if (q && q.ok === false) return { primary: { test: id, result: mapReason(id, q) }, robustness: [], power: null, means: [] };
      const primary = Object.assign(await call(A, id, { model: input.model, data: input.data }, {}), { test: id });
      primary.result = mapReason(id, primary.result);
      if (primary.result && primary.result.ok && q && q.ok) primary.result = Object.assign({}, primary.result, { averaging: { summary: q.summary, code: q.code, warnings: q.warnings || [] } });
      return { primary, robustness: [], power: null, means: [] };
    }
    const primary = Object.assign(await call(A, id, input.data, o), { test: id });
    primary.result = mapReason(id, primary.result);
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input) || !rec(input.data) || !Array.isArray(input.data.y)) return 'test_not_in_adapter';
    return id === 'cluster-summary' ? (rec(input.model) && Array.isArray(input.data.c) ? null : 'test_not_in_adapter') : (Array.isArray(input.data.t) && Array.isArray(input.data.s) ? null : 'test_not_in_adapter');
  }
  /* what the adapter's result keeps: the readings of each group (the Result page counts them) */
  function input(b) {
    const d = b.input.data, order = [...new Set(d.g)];
    return { groups: order.map(g => ({ name: g, values: d.y.filter((_, i) => d.g[i] === g) })), missing: order.map(g => ({ name: g, count: 0 })) };
  }
  /* how many readings one unit gives (result.js run): every reading goes to the engine, so the page never averages a unit's rows again */
  const perUnit = (id, x) => (rec(x) && rec(x.data) && Array.isArray(x.data.y) && fin(x.units) && x.units > 0 ? Math.max(1, x.data.y.length / x.units) : 1);
  const plans = c => !c.family && !c.reps;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, the groups compared on one value per unit', { a: alpha }), comparisons: tr('The groups') });
  const ASKS = ['g7_time_missing', 'design_roles_repeat'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  function gather({ t, X, a, labels, picks, test, groupNames }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const y = w.measure, jg = w.group, idc = w.id, jh = w.holder >= 0 ? w.holder : -1, jd = roleAt(labels, 'date'), c = Object.assign({}, choiceOf(a), picks || {});
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    /* the columns a time can be chosen from: any other column with a name (not the measurement, the group, the id or the holder) */
    const cand = t.cols.map((_, j) => j).filter(j => ![y, jg, idc, jh].includes(j) && nm(j));
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    const jt = id === 'auc' ? (at(c.designTime) !== undefined ? at(c.designTime) : jd >= 0 && cand.includes(jd) ? jd : -1) : -1;
    const rows = [], left = new Map();
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), v = cell(y, r);
      if (!g && !v) continue;
      const lab = (left.get(r) || []).find(q => q.col === undefined || q.col === null || q.col === y || (idc >= 0 && q.col === idc));
      const mk0 = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: g, value: jt >= 0 && !cell(jt, r) ? '' : v, holder: jh >= 0 ? cell(jh, r) : '', at: jt >= 0 ? [cell(jt, r)] : [],
        mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const times = cand.map(j => ({ name: nm(j), numeric: rows.filter(q => !q.mark && cell(j, q.row)).every(q => NUMERIC.test(cell(j, q.row))) && rows.some(q => cell(j, q.row)) }));
    /* the unit the hand-over will send (rule 1), counted from its own labels, so this page and the result say the same unit and n (G7-S1 fix round 1) */
    const H = W.TallyHandover, units = H.g7Units ? H.g7Units({ cols, labels, chosen: { id, factors: 'one', k: order.length, designTime: jt >= 0 ? nm(jt) : c.designTime, designSummary: c.designSummary, designSlope: c.designSlope }, options: { order } }) : null;
    const head = X.header(t, y);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: jh >= 0 ? nm(jh) : '', idCol: idc >= 0 ? nm(idc) : '', times, time: jt >= 0 ? nm(jt) : '', units,
      summary: c.designSummary === 'incremental' ? 'incremental' : 'auc' };
  }

  /* the one plural of the datasheet (sheet.js plural: mouse, mice), a plain s where the sheet is not loaded */
  const manyOf = w => (root.TallySheet && typeof root.TallySheet.plural === 'function' ? root.TallySheet.plural(w) : w + 's');
  /* ---------------- the "You chose" page ---------------- */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'pu-chk-' + h.toString(36); };
  function problems(d, id, tr) {
    const out = [];
    if (id !== 'auc') return out;
    if (!d.idCol) out.push(['id', tr('Mark the column that names each subject in the datasheet.')]);
    if (!d.time) { out.push(['time', tr('Choose the column of the times.')]); return out; }
    const tc = d.times.find(q => q.name === d.time);
    if (tc && !tc.numeric) out.push(['time', tr('{f} has times that are not numbers.', { f: d.time })]);
    return out;
  }
  function screen(d, an, { tr, trn, el, list }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([k, t]) => [k, t, rowId(k, t)]);
    const errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    /* the unit and its n are the hand-over's own (d.units, rule 1): the room above the cage, the mouse in a shared cage, the cage of an area (G7-S1 fix round 1) */
    const U = d.units, holderWord = U && U.column ? U.column : d.holder || d.idCol || tr('Holder');
    const per = g => { if (U) { const q = U.per.find(z => z.group === g); return String(q ? q.n : 0); } const xs = live.filter(r => r.group === g); return String(new Set(xs.map(r => (id === 'cluster-summary' ? (d.holder ? r.holder : r.id) : r.id))).size); };
    /* the n of units and the n in each group, said once on the unit's own check row (brief: n of units and n per group shown before the run) */
    const counted = w => tr('{n} {w}, {parts}', { w: manyOf(w), n: U ? U.n : new Set(live.map(r => (id === 'cluster-summary' ? (d.holder ? r.holder : r.id) : r.id))).size, parts: list(d.order.map(g => tr('{k} in {g}', { k: per(g), g }))) });
    const areaWord = bare(U && U.column ? U.column : tr('subject')).toLowerCase();
    const more = id !== 'auc' ? null : save => {
      const tErr = errKey('time');
      return el('div', { 'data-design': 'auc' },
        el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Time') }), ' ',
          el('select', { 'aria-label': tr('Time'), 'data-field': 'designTime', 'aria-invalid': tErr ? 'true' : null, 'aria-describedby': tErr, onchange: e => save({ designTime: e.currentTarget.value || null }) },
            [el('option', { value: '', text: tr('Choose a column') })].concat(d.times.map(q => el('option', { value: q.name, text: q.name, selected: d.time === q.name ? true : null })))))),
        el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Value for each subject') }), ' ',
          el('select', { 'aria-label': tr('Value for each subject'), 'data-field': 'designSummary', onchange: e => save({ designSummary: e.currentTarget.value === 'incremental' ? 'incremental' : 'auc' }) },
            [['auc', tr('Area under the curve')], ['incremental', tr('Area above the first reading')]].map(([v, t]) => el('option', { value: v, text: t, selected: d.summary === v ? true : null }))))));
    };
    const heads = id === 'auc' ? [tr('Columns'), tr('Groups'), tr('{u}: how many per group', { u: bare(U && U.column ? U.column : d.idCol || tr('Subject')) }), tr('Readings')]
      : [tr('Columns'), tr('Groups'), tr('{u}: how many per group', { u: bare(holderWord) }), tr('Rows')];
    const cells = [[d.groupCol, d.measureCol].concat(id === 'auc' && d.time ? [d.time] : [], d.holder ? [d.holder] : [], d.idCol && id === 'auc' ? [d.idCol] : []).join(', '), d.order.join(', '), list(d.order.map(per)), String(live.length)];
    const checks = [[d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })]]
      .concat(bad.map(b => [false, b[1], b[2], 'alert']))
      .concat(id === 'cluster-summary' ? [[!!(d.holder || d.idCol), tr('One mean for each {h}: {c}', { h: bare(holderWord).toLowerCase(), c: counted(bare(holderWord).toLowerCase()) })]]
        : !bad.length ? [[true, d.summary === 'incremental' ? tr('One area above the first reading for each {s}: {c}', { s: areaWord, c: counted(areaWord) }) : tr('One area under the curve for each {s}: {c}', { s: areaWord, c: counted(areaWord) })]] : [])
      .concat([[live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]]);
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready: !bad.length, checks };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H);
  }
  function facts(D, pr, T, alpha, unit) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '', tu = unitIn(g.time);
    const holderName = bare(g.cluster || g.holder || unit.column || '');
    return { D, pr, T, alpha, unit: unit || {}, g, u, ut: u ? (u === '%' ? '%' : NB + u) : '', tu, m: R.lowName(bare(D.measure || g.measure || '')), area: u && tu ? u + '·' + tu : u || tu,
      h: holderName ? R.lowName(holderName) : 'holder', hs: manyOf(holderName ? R.lowName(holderName) : 'holder'), n: unit && fin(unit.n) ? unit.n : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 };
  }
  /* cluster summary: the coefficient of each group against the first, by the model's names (lm: the term name, then the level) */
  /* the groups in the model's order: the first (the intercept's) is the one with no coefficient of its own, then the others as the model names them */
  function orderOf(x) {
    const lv = x.pr.data && Array.isArray(x.pr.data.g) ? [...new Set(x.pr.data.g.map(String))] : [], names = x.pr.names || [];
    const rest = names.filter(n => n.charAt(0) === 'g' && lv.includes(n.slice(1))).map(n => n.slice(1)), base = lv.filter(g => !rest.includes(g));
    return base.concat(rest);
  }
  function csRows(x) {
    const pr = x.pr, names = pr.names || [];
    return orderOf(x).slice(1).map(g => { const j = names.indexOf('g' + g); return j < 0 ? null : { g, est: pr.coefficients[j], se: pr.se[j], t: pr.t[j], p: pr.p[j] }; }).filter(Boolean);
  }
  const clustersIn = (x, g) => (x.pr.data && Array.isArray(x.pr.data.g) ? x.pr.data.g.filter(v => String(v) === g).length : 0);
  const aucOf = x => (x.pr.measure === 'incremental' ? 'incremental' : 'auc');
  /* the area of each unit, by group: the holders' areas when the holder is the unit, else the subjects compared */
  const unitAreas = x => { const k = aucOf(x), pr = x.pr;
    return pr.unit === 'holder' && Array.isArray(pr.holders) ? pr.holders.map(h => ({ unit: h.holder, group: h.group, value: h[k] })) : (pr.subjects || []).filter(s => s.compared).map(s => ({ unit: s.subject, group: s.group, value: s[k] })); };

  /* what the engine reports beside the result: each caution in one plain sentence */
  function noteLines(x, tr) {
    const out = [], pr = x.pr;
    if (x.T === 'cluster-summary') {
      const a = pr.averaging && pr.averaging.summary;
      if (pr.averaging && (pr.averaging.warnings || []).includes('averaging_unequal_counts')) out.push(tr('The {hs} held from {lo} to {hi} rows, so their means are not equally exact; each counts the same.', { h: x.h, hs: x.hs || manyOf(x.h), lo: a.min, hi: a.max }));
      if ((pr.warnings || []).includes('few_clusters')) out.push(tr('With {df} degrees of freedom the test has little power; more {hs} would help.', { df: dfTxt(pr.dfResidual), h: x.h, hs: x.hs || manyOf(x.h) }));
    }
    if (x.T === 'auc') {
      const w = pr.warnings || [], c = pr.counts || {};
      if (w.includes('subjects_left_out_fewer_than_2_time_points')) out.push(tr('{k} subjects had fewer than 2 readings, so no area, and were left out.', { k: (c.leftOut || []).filter(q => q.reason === 'fewer_than_2_time_points').length }));
      if (w.includes('subjects_with_fewer_time_points_gap_bridged')) out.push(tr('{k} subjects missed a reading between two others; the area bridges the gap, and nothing is filled in.', { k: c.fewerPointsThanFullest || 0 }));
      if (w.includes('subjects_left_out_time_span_differs')) out.push(tr('{k} subjects were read over another span of time, so their areas are not comparable and were left out of the comparison.', { k: c.shorterSpan || 0 }));
      if (w.includes('holders_left_out_no_subject_with_an_area')) out.push(tr('Some {hs} had no subject with an area and were left out.', { h: x.h, hs: x.hs || manyOf(x.h) }));
    }
    return out;
  }

  /* ---------------- the words ---------------- */
  function wordsOf(x, tr) {
    const { pr, T, m } = x;
    if (T === 'cluster-summary') {
      const order = orderOf(x), aov = (pr.anova || []).find(q => q.term === 'g'), rows = csRows(x), base = { m, h: x.h, hs: x.hs || manyOf(x.h), n: pr.n, df: dfTxt(pr.dfResidual) };
      if (order.length === 2 && rows.length === 1) {
        const q = rows[0], v = Object.assign({ a: order[0], b: order[1], d: sig(Math.abs(q.est)) + x.ut, se: sig(q.se), t: sig(q.t, 3), p: R.P.text(q.p, '', false) }, base);
        if (fin(q.p) && q.p >= x.alpha) return [R.sciLine(tr('With one mean for each {h} ({n} {hs}), {m} did not differ significantly between {a} and {b}', v), R.P.bound(tr('(mean difference, {b} minus {a}: {sd}, t({df}) = {t}, P = {p})', Object.assign({ sd: sig(q.est) + x.ut }, v))))];
        const lead = q.est >= 0 ? tr('With one mean for each {h} ({n} {hs}), {m} was {d} higher in {b} than in {a}', v) : tr('With one mean for each {h} ({n} {hs}), {m} was {d} lower in {b} than in {a}', v);
        return [R.sciLine(lead, R.P.bound(tr('(t({df}) = {t}, P = {p})', v)))];   /* the SE is in the table: said once; the line never starts with a lower-case t */
      }
      if (!aov) return [tr('The groups were not compared, because no comparison could be worked out.')];
      const v = Object.assign({ k: order.length, F: sig(aov.F, 3), d1: dfTxt(aov.df), p: R.P.text(aov.p, '', false) }, base);
      return [R.sciLine(fin(aov.p) && aov.p >= x.alpha ? tr('With one mean for each {h} ({n} {hs}), {m} did not differ significantly among the {k} groups', v) : tr('With one mean for each {h} ({n} {hs}), {m} differed significantly among the {k} groups', v), R.P.bound(tr('(F({d1}, {df}) = {F}, P = {p})', v)))];
    }
    const what = aucOf(x) === 'incremental' ? tr('the area above the first reading') : tr('the area under the curve'), unitWord = pr.unit === 'holder' ? x.h : tr('subject');
    const at = x.area ? NB + x.area : '', te = pr.test, ef = pr.effect;
    if (!te || !ef) return [tr('The groups were not compared on {w}, because no test could be worked out.', { w: what })];
    const gs = (pr.groups || []).map(g => g.name);
    if (gs.length === 2 && fin(ef.estimate)) {
      const v = { w: what, u: unitWord, a: gs[0], b: gs[1], d: sig(Math.abs(ef.estimate)) + at, lo: sig(ef.ci[0]), hi: sig(ef.ci[1]), t: sig(te.value, 3), df: dfTxt(te.df), p: R.P.text(te.p, te.shown, te.belowFloor), lvl: Math.round((ef.level || 0.95) * 100) };
      if (fin(te.p) && te.p >= x.alpha) return [R.sciLine(tr('With one value for each {u}, {w} did not differ significantly between {a} and {b}', v), R.P.bound(tr("(mean difference, {b} minus {a}: {sd}, {lvl}% CI {lo} to {hi}, Welch's t({df}) = {t}, P = {p})", Object.assign({ sd: sig(ef.estimate) + at }, v))))];
      const lead = ef.estimate >= 0 ? tr('With one value for each {u}, {w} was {d} larger in {b} than in {a}', v) : tr('With one value for each {u}, {w} was {d} smaller in {b} than in {a}', v);
      return [R.sciLine(lead, R.P.bound(tr("({lvl}% CI {lo} to {hi}, Welch's t({df}) = {t}, P = {p})", v)))];
    }
    const v = { w: what, u: unitWord, k: gs.length, F: sig(te.value, 3), d1: dfTxt(Array.isArray(te.df) ? te.df[0] : NaN), d2: dfTxt(Array.isArray(te.df) ? te.df[1] : NaN), p: R.P.text(te.p, te.shown, te.belowFloor) };
    return [R.sciLine(fin(te.p) && te.p >= x.alpha ? tr('With one value for each {u}, {w} did not differ significantly among the {k} groups', v) : tr('With one value for each {u}, {w} differed significantly among the {k} groups', v), R.P.bound(tr("(Welch's F({d1}, {d2}) = {F}, P = {p})", v)))];
  }

  /* ---------------- the tables ---------------- */
  function tableOf(x, tr) {
    const { pr, T } = x;
    if (T === 'cluster-summary') {
      const order = orderOf(x), names = pr.names || [], j0 = names.indexOf('(Intercept)'), un = x.u ? ' (' + x.u + ')' : '';
      /* the first group's mean of its holder means, then each other group's difference from it: one row each, every number the engine's */
      const rows = [[tr('{a}: mean', { a: order[0] }), String(clustersIn(x, order[0])), sig(pr.coefficients[j0]), sig(pr.se[j0]), '', '']]
        .concat(csRows(x).map(q => [q.g + ' − ' + order[0], String(clustersIn(x, q.g)), sig(q.est), sig(q.se), sig(q.t, 3), R.P.cell(q.p, '', false)]));
      /* three or more groups: the joint F is the test (in the words); a P for each group against the first would be unadjusted, so none is shown */
      if (order.length > 2) return { head: [tr('Group'), tr('{hs}', { hs: R.cap1(x.hs || manyOf(x.h)) }), tr('Estimate{u}', { u: un }), tr('SE{u}', { u: un })], rows: rows.map(r => r.slice(0, 4)) };
      return { head: [tr('Group'), tr('{hs}', { hs: R.cap1(x.hs || manyOf(x.h)) }), tr('Estimate{u}', { u: un }), tr('SE{u}', { u: un }), 't', 'P'], rows };
    }
    const k = aucOf(x), ua = x.area ? ' (' + x.area + ')' : '', unitWord = pr.unit === 'holder' ? R.cap1(x.h) + 's' : tr('Subjects');
    return { head: [tr('Group'), unitWord, tr('Mean{u}', { u: ua }), tr('SD{u}', { u: ua })],
      rows: (pr.groups || []).map(g => [String(g.name), String(g[k] ? g[k].n : g.n), sig(g[k] && g[k].mean), sig(g[k] && g[k].sd)]) };
  }
  /* the pairs of three or more groups (AUC: Welch's ANOVA pairs, Holm-adjusted) */
  function pairsTable(x, tr) {
    const ef = x.pr.effect, gs = (x.pr.groups || []).map(g => g.name);
    if (x.T !== 'auc' || !ef || !Array.isArray(ef.pairs) || gs.length < 3) return null;
    const ua = x.area ? ' (' + x.area + ')' : '';
    return { head: [tr('Comparison'), tr('Difference{u}', { u: ua }), tr('95% CI'), tr('P (Holm)')],
      rows: ef.pairs.map(q => [gs[q.of[0]] + ' − ' + gs[q.of[1]], sig(q.estimate), Array.isArray(q.ci) ? sig(q.ci[0]) + ' ' + tr('to') + ' ' + sig(q.ci[1]) : '', fin(q.pHolm) ? R.P.cell(q.pHolm, q.pHolmShown, false) : R.P.cell(q.p, q.shown, q.belowFloor)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figure: the value of each unit, by group ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function capOf(x, tr) {
    if (x.T === 'cluster-summary') return tr('Mean {m}{u} of each {h}, by group, with the mean and SD of the {h} means (n = {n} {hs}, {r} rows).', { m: x.m, u: x.u ? ' (' + x.u + ')' : '', h: x.h, hs: x.hs || manyOf(x.h), n: x.pr.n, r: x.pr.nValues });
    const unitWord = x.pr.unit === 'holder' ? x.h : 'subject', n = unitAreas(x).length;
    return aucOf(x) === 'incremental' ? tr('Area above the first reading{u} of each {w}, by group, with the mean and SD (n = {n} {ws}).', { u: x.area ? ' (' + x.area + ')' : '', w: unitWord, ws: manyOf(unitWord), n })
      : tr('Area under the curve{u} of each {w}, by group, with the mean and SD (n = {n} {ws}).', { u: x.area ? ' (' + x.area + ')' : '', w: unitWord, ws: manyOf(unitWord), n });
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    let groups;
    if (x.T === 'cluster-summary') { const d = x.pr.data || {}; groups = orderOf(x).map(g => ({ name: g, values: (d.y || []).filter((_, i) => String(d.g[i]) === g), ids: (d.c || []).filter((_, i) => String(d.g[i]) === g) })); }
    else { const a = unitAreas(x); groups = (x.pr.groups || []).map(g => ({ name: String(g.name), values: a.filter(q => q.group === g.name && fin(q.value)).map(q => q.value), ids: a.filter(q => q.group === g.name && fin(q.value)).map(q => String(q.unit)) })); }
    if (!groups.length || groups.every(g => !g.values.length)) return null;
    const yTitle = x.T === 'cluster-summary' ? x.D.measure + (x.u ? ' (' + x.u + ')' : '') : (aucOf(x) === 'incremental' ? tr('Area above the first reading') : tr('Area under the curve')) + (x.area ? ' (' + x.area + ')' : '');
    return { svg: C.dotPlot(groups, th, w, h, { summary: 'mean-sd', yTitle, caption: false, label: yTitle }).svg || '', caption: capOf(x, tr) };
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (!r || !r.svg) return r && r.error ? el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error })) : null;
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr), pt = pairsTable(x, tr);
    return { words: wordsOf(x, tr).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr)), pt ? tableEl(el, pt) : null,
      ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  function how(x, tr) {
    if (x.T === 'cluster-summary') return tr('Cluster summary: one mean for each {h}, each {h} counting the same, then the groups compared on those means by least squares', { h: x.h, hs: x.hs || manyOf(x.h) });
    const what = aucOf(x) === 'incremental' ? tr('the area above the first reading (signed trapezoid)') : tr('the area under the curve (linear trapezoid)');
    return (x.pr.groups || []).length > 2 ? tr("One value for each unit, {w}, then Welch's ANOVA with Holm-adjusted pairs", { w: what }) : tr("One value for each unit, {w}, then Welch's t-test", { w: what });
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), { pr, T } = x, rows = [[tr('Test'), how(x, tr)]];
    if (T === 'cluster-summary') {
      const a = pr.averaging && pr.averaging.summary;
      if (a) rows.push([tr('Rows per {h}', { h: x.h, hs: x.hs || manyOf(x.h) }), tr('{lo} to {hi} (median {md})', { lo: a.min, hi: a.max, md: sig(a.median, 3) })]);
      rows.push([tr('Residual SD'), sig(pr.sigma) + x.ut + ' (' + dfTxt(pr.dfResidual) + ' df)'], [tr('Weights'), tr('Each {h} the same', { h: x.h, hs: x.hs || manyOf(x.h) })]);
    } else {
      const c = pr.counts || {};
      rows.push([tr('Value for each subject'), aucOf(x) === 'incremental' ? tr('Area above the first reading') : tr('Area under the curve')]);
      if (Array.isArray(c.commonSpan)) rows.push([tr('Time span compared'), sig(c.commonSpan[0], 6) + ' ' + tr('to') + ' ' + sig(c.commonSpan[1], 6) + (x.tu ? NB + x.tu : '')]);
      rows.push([tr('Subjects'), tr('{k} with an area, of {n}', { k: c.subjectsWithArea || 0, n: c.subjects || 0 })]);
      if (pr.unit === 'holder') rows.push([R.cap1(x.h) + 's', String(c.holders || 0)]);
    }
    rows.push([tr('Significance level'), String(x.alpha)]);
    const units = T === 'cluster-summary' ? trn(pr.n, '1 ' + x.h, '{n} ' + (x.hs || manyOf(x.h))) : trn(unitAreas(x).length, '1 unit', '{n} units');
    const entered = fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined, pt = pairsTable(x, tr);
    return { data: [el('h3', { text: T === 'cluster-summary' ? tr('Means of the {hs}', { h: x.h, hs: x.hs || manyOf(x.h) }) : tr('Areas') }), tableEl(el, tableOf(x, tr))].concat(pt ? [tableEl(el, pt)] : []),
      test: [el('h3', { text: tr('Test') }), kv(rows)], entered, analysed: units, unit: x.unit.column ? bare(x.unit.column) : R.cap1(x.h) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    return facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, c.test, c.alpha || 0.05, r.unit || {});
  }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), pt = pairsTable(x, tr);
      const body = wordsOf(x, tr).concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }].concat(pt ? [{ columns: pt.head, rows: pt.rows }] : []),
        paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), v = { m: c.measures[0].name, n: x.n, h: x.h, hs: x.hs || manyOf(x.h), rows: x.unit.rows || 0, t: bare(x.g.time || ''), s: x.g.subjects || x.n };
      return x.T === 'cluster-summary' ? rich('{m} was measured in {rows} rows from {n} {hs}.', v) : rich('{m} was read at the times in {t} on each of {s} subjects ({rows} readings).', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), rows = x.unit.rows || 0;
      return x.left ? tr('{used} of {all} rows had every value and were used; the others are described in the supplementary information.', { used: rows, all: rows + x.left }) : tr('All {n} rows had every value and were used.', { n: rows });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      if (x.T === 'cluster-summary') return tr('Each {h} was one unit of analysis: its rows were averaged to one mean, and the {n} {h} means were compared ({r} rows).', { h: x.h, hs: x.hs || manyOf(x.h), n: x.pr.n, r: x.pr.nValues });
      return x.pr.unit === 'holder' ? tr('Each {h} was one unit of analysis: the plain mean of the areas of its subjects ({n} {hs}).', { h: x.h, hs: x.hs || manyOf(x.h), n: unitAreas(x).length })
        : tr('Each subject was one unit of analysis, with one area from all its readings ({n} subjects).', { n: unitAreas(x).length });
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit), tr = kit.tr, gs = x.T === 'cluster-summary' ? orderOf(x) : (x.pr.groups || []).map(g => g.name);
      return x.T === 'cluster-summary' ? tr('{k} groups; {n} {hs}, the {h} the unit.', { k: gs.length, n: x.pr.n, h: x.h, hs: x.hs || manyOf(x.h) }) : tr('{k} groups; {n} units, one area each.', { k: gs.length, n: unitAreas(x).length }); },
    unitWords(c, kit) { const x = ofReport(c, kit); return x.T === 'cluster-summary' || x.pr.unit === 'holder' ? { one: x.h, many: x.hs || manyOf(x.h) } : { one: kit.tr('subject'), many: kit.tr('subjects') }; },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), v = { m: R.lowName(bare(c.measures[0].name)) };
      return x.T === 'cluster-summary' ? tr('Whether {m} differed between the groups, with one mean for each holder', v)
        : aucOf(x) === 'incremental' ? tr('Whether the area above the first reading of {m} differed between the groups', v) : tr('Whether the area under the curve of {m} differed between the groups', v);
    },
    methodName(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      if (x.T === 'cluster-summary') return tr('a cluster summary: one mean for each {h}, each counting the same, compared by least squares (Hayes and Moulton 2017)', { h: x.h, hs: x.hs || manyOf(x.h) });
      const w = aucOf(x) === 'incremental' ? tr('the signed area above the first reading') : tr('the area under the curve by the linear trapezoid rule');
      return (x.pr.groups || []).length > 2 ? tr("{w} of each subject (Matthews et al. 1990), compared by Welch's ANOVA with Holm-adjusted pairs", { w }) : tr("{w} of each subject (Matthews et al. 1990), compared by Welch's t-test", { w });
    },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const ind = x.T === 'cluster-summary' ? tr('{n} {hs}, taken as independent of each other; the rows of a {h} were averaged, never counted as units', { n: x.pr.n, h: x.h, hs: x.hs || manyOf(x.h) })
        : x.pr.unit === 'holder' ? tr('{n} {hs}, taken as independent of each other; the subjects of a {h} were averaged, never counted as units', { n: unitAreas(x).length, h: x.h, hs: x.hs || manyOf(x.h) })
          : tr('{n} subjects, taken as independent of each other', { n: unitAreas(x).length });
      const shape = x.T === 'cluster-summary' ? tr('The P values assume the {h} means are roughly normal with the same spread in every group', { h: x.h, hs: x.hs || manyOf(x.h) }) : tr("Welch's test assumes the areas are roughly normal; it does not assume equal spread");
      return [row(tr('Independence'), ind), row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      if (x.T === 'cluster-summary') return csRows(x).map(q => row(tr('{b} − {a}', { a: orderOf(x)[0], b: q.g }), sig(q.est) + x.ut + ' (SE ' + sig(q.se) + ')'));
      const ef = x.pr.effect;
      return ef && fin(ef.estimate) ? [row(tr('Difference in area'), tr('{d}; 95% CI {lo} to {hi}', { d: sig(ef.estimate) + (x.area ? NB + x.area : ''), lo: sig(ef.ci[0]), hi: sig(ef.ci[1]) }))] : [];
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, r.primary.test, 0.05, r.unit || {});
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error || !fg.svg) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'perunit', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines,
    listOnly: true, ownCluster: true });
})(typeof window !== 'undefined' ? window : globalThis);
