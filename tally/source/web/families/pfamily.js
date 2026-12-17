// Primary and key secondary hypotheses (job stats-g5-s3, 10 Dec 2026; rows 5.11 and 5.17 of docs/STATS-PROGRESS.md). One row of the sheet is one
// hypothesis: its P value in the column marked as the measurement, its name in the id column (else its row number). Each test id is the engine's
// own front-door id (engine/results/graphical.mjs, via engine/results/index.mjs):
//   co_primary            co-primary endpoints (5.11): the study succeeds only when every endpoint succeeds, each tested at the full alpha with no
//                         adjustment (the intersection-union test; Berger 1982; FDA 2022), so the overall P is the largest
//   graphical_procedure   the graphical procedure of Bretz et al. (2009) (5.17): each hypothesis starts with a weight, and a rejected hypothesis
//                         passes its alpha on along the transitions; weights and transitions are typed on the "You chose" page and read only from
//                         a plan sealed before the data (its fingerprint checked), as the screening mark of job stats-g5-s1 (families/padjust.js)
//   gatekeeping           multistage gatekeeping (Dmitrienko, Tamhane and Wiens 2008) (5.17): families of hypotheses (the group column) tested in the
//                         order of their rows; serial or parallel, set in the sealed plan as above
// Every hypothesis named must have a P value: a gap refuses (handover.js g5s3PRun), since a procedure set before the data cannot pass one over.
// Every number is the engine's. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const IDS = ['co_primary', 'graphical_procedure', 'gatekeeping'];
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { co_primary: 'Co-primary endpoints: every one must succeed', graphical_procedure: 'Graphical procedure for several hypotheses', gatekeeping: 'Gatekeeping across families of hypotheses' };
  const ALPHA = 0.05;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const MISSING = /^(na|n\/a|#n\/a|nan|-|\.)$/i;
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);

  /* ---------------- the sealed plan (as families/padjust.js of job stats-g5-s1) ---------------- */
  const CHECKED = new Map();
  const sealKey = s => (rec(s) && typeof s.sha256 === 'string' ? s.sha256 + '\u0000' + JSON.stringify(s.record === undefined ? null : s.record) : null);
  async function verify(s) {
    const k = sealKey(s); if (!k) return false;
    if (CHECKED.has(k)) return CHECKED.get(k);
    let ok = false;
    try { ok = !!root.TallySeal && rec(s.record) && (await root.TallySeal.fingerprint(s.record)).sha256 === s.sha256; } catch { ok = false; }
    if (CHECKED.size > 50) CHECKED.clear();
    CHECKED.set(k, ok);
    return ok;
  }
  const checkSeal = p => { const s = p && p.plan && p.plan.sealed, k = sealKey(s); return !k || CHECKED.has(k) ? null : verify(s); };
  function sealState(s) {
    if (!s) return { sealed: false, ok: false, issue: '' };
    const k = sealKey(s), v = k && CHECKED.has(k) ? CHECKED.get(k) : k ? null : false;
    if (v === null) { verify(s); return { sealed: true, ok: false, issue: 'unchecked' }; }
    if (!v) return { sealed: true, ok: false, issue: 'fingerprint' };
    if (s.record.dataEntered) return { sealed: true, ok: false, issue: 'after_data' };
    const c = s.record.answers && s.record.answers.flow && s.record.answers.flow.choice;
    return { sealed: true, ok: true, issue: '', choice: rec(c) ? { graphWeights: c.graphWeights, graphTransitions: c.graphTransitions, gateKind: c.gateKind } : {} };
  }
  function buildOptions(p) {
    const P = root.TallyPlan, a = p && p.plan && p.plan.answers, an = P && P.analysis && a && a.flow ? P.analysis(a) : null;
    return { alpha: an && fin(an.alpha) && an.alpha > 0 && an.alpha < 0.5 ? an.alpha : ALPHA, g5s3Seal: sealState(p && p.plan && p.plan.sealed) };
  }

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = options || {}, q = id === 'gatekeeping' ? { families: input.families.map(f => f.slice()) }
      : id === 'graphical_procedure' ? { p: input.p.slice(), weights: input.weights.slice(), transitions: input.transitions.map(r => r.slice()) } : { p: input.p.slice() };
    const opt = id === 'gatekeeping' ? { alpha: o.alpha, kind: o.kind } : { alpha: o.alpha };
    return { primary: await call(A, id, q, opt), robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'gatekeeping') return Array.isArray(input.families) && input.families.length >= 2 ? null : 'test_not_in_adapter';
    return Array.isArray(input.p) && input.p.length >= 2 ? null : 'test_not_in_adapter';
  };
  /* what the adapter's result keeps: the P values as one set; each hypothesis's name, row and family go with the unit (handover.js g5s3PRun) */
  function input(b) { const q = b.input, p = Array.isArray(q.families) ? q.families.flat() : q.p.slice(); return { groups: [{ name: 'P', values: p }], missing: [{ name: 'P', count: 0 }] }; }
  const plans = c => !c.family && !c.slope && !c.reps;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'co_primary' ? { level: tr('Significance level {a} for each endpoint, with no adjustment', { a: alpha }), comparisons: tr('Every endpoint must succeed') }
    : { level: tr('Family-wise error rate {a}, across the hypotheses', { a: alpha }), comparisons: id === 'gatekeeping' ? tr('The families, in the order set in the plan') : tr('The hypotheses, along the graph set in the plan') });
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;
  /* the page asks for the graph or the kind, and its own check rows say what is wrong with the values (as families/padjust.js) */
  const ASKS = ['g5s3_not_sealed', 'graph_sealed_without', 'gate_sealed_without', 'pv_not_number', 'pv_outside_0_1', 'pv_missing', 'pv_too_few'];
  const asks = code => ASKS.includes(code);
  const SEAL_CODES = ['g5s3_not_sealed', 'g5s3_seal_mismatch', 'g5s3_sealed_after_data', 'g5s3_seal_unchecked', 'graph_sealed_without', 'gate_sealed_without', 'graph_size_differs'];
  const links = code => (SEAL_CODES.includes(code) ? ['plan'] : []);

  /* ---------------- the datasheet: one column of P values (and, for gatekeeping, the family of each) ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  function gather({ t, X, a, labels, picks, sealed, test }, { tr, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named0 = String(a.measure || '').trim();
    let w = W.TallyHandover.find({ cols, labels, options: named0 ? { measure: named0 } : {} });
    if (!w.ok && w.reason === 'measure_not_found') w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark the column of P values as the measurement in the datasheet.') };
    const y = w.measure, idc = w.id, gc = w.wide ? -1 : w.group, cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const v = cell(y, r), fam = gc >= 0 ? cell(gc, r) : '', mk = X.mark(t, r, y) || (idc >= 0 ? X.mark(t, r, idc) : null);
      if (!v && !mk && !(idc >= 0 && cell(idc, r)) && !fam) continue;
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), name: idc >= 0 ? cell(idc, r) : '', group: fam, value: MISSING.test(v) ? '' : v, holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const head = X.header(t, y), c = Object.assign({}, picks || {}, choiceOf(a));
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: '', groupCol: gc >= 0 ? t.cols[gc].name : '', measureCol: t.cols[y].name, decimals: 4, others: [], holder: '',
      wide: !!w.wide, choice: { graphWeights: c.graphWeights, graphTransitions: c.graphTransitions, gateKind: c.gateKind }, seal: sealState(sealed), test: test || '' };
  }

  /* ---------------- the "You chose" page ---------------- */
  const ROW = { values: 'pf-chk-values', missing: 'pf-chk-missing', count: 'pf-chk-count', graph: 'pf-chk-graph', kind: 'pf-chk-kind', fams: 'pf-chk-families' };
  function firstBad(d, tr) {
    const q = d.rows.find(r => !r.mark && r.value !== '' && !(NUMERIC.test(r.value) && Number(r.value) >= 0 && Number(r.value) <= 1));
    if (!q) return '';
    const v = { r: q.row + 1, n: q.name, v: q.value };
    return q.name ? tr('Row {r} ({n}) holds "{v}", which is not a P value from 0 to 1.', v) : tr('Row {r} holds "{v}", which is not a P value from 0 to 1.', v);
  }
  /* why the sealed plan cannot give what this test needs before the data; '' when it can */
  function sealWords(st, tr) {
    if (st.issue === 'fingerprint') return tr('The sealed plan does not match its fingerprint, so it cannot set this.');
    if (st.issue === 'after_data') return tr('The plan was sealed after the data were entered, so it cannot set this; co-primary endpoints need no such setting.');
    if (st.issue === 'unchecked') return tr('Checking the sealed plan against its fingerprint');
    return '';
  }
  const graphOf = (W, wt, tt, m) => (W && W.TallyHandover && W.TallyHandover.g5s3Graph ? W.TallyHandover.g5s3Graph(wt, tt, m) : { reason: 'graph_weights_not_numbers' });
  const GRAPH_WORDS = { graph_weights_not_numbers: 'Graph: each weight a number from 0 to 1, such as 0.5 or 1/3', graph_transitions_not_numbers: 'Graph: each transition a number from 0 to 1',
    graph_transitions_not_square: 'Graph: one line of transitions for each hypothesis, each with one number for every hypothesis', graph_too_large: 'Graph: at most 200 hypotheses' };
  function screen(d, an, { tr, el, root: W }) {
    const id = (an && an.id) || d.test, live = d.rows.filter(r => !r.mark && r.value !== ''), m = d.rows.length, gaps = d.rows.filter(r => r.mark || r.value === ''), bad = firstBad(d, tr), st = d.seal || { sealed: false };
    const checks = [[!bad, bad || tr('Each P value a number from 0 to 1'), ROW.values, 'alert'],
      [!gaps.length, gaps.length ? tr('Row {r} has no P value; every hypothesis needs one.', { r: gaps[0].row + 1 }) : tr('A P value for every hypothesis'), ROW.missing]];
    if (live.length < 2) checks.push([false, tr('At least 2 hypotheses'), ROW.count]);
    let more = null;
    const go = (bad || gaps.length ? ['data'] : []);
    if (id === 'co_primary') checks.push([true, tr('Each endpoint at the full level, with no adjustment; success only if every endpoint succeeds')]);
    if (id === 'graphical_procedure') {
      const sw = st.ok && st.choice, sealedGraph = sw && typeof sw.graphWeights === 'string' && typeof sw.graphTransitions === 'string' ? graphOf(W, sw.graphWeights, sw.graphTransitions, m) : null;
      if (st.sealed) {
        const why = sealWords(st, tr);
        checks.push(why ? [false, why, ROW.graph] : !sealedGraph ? [false, tr('The sealed plan holds no graph, so this procedure cannot run.'), ROW.graph]
          : sealedGraph.reason ? [false, sealedGraph.reason === 'graph_size_differs' ? tr('The sealed graph has {w} hypotheses and the column has {m}.', { w: sealedGraph.detail.w, m }) : tr(GRAPH_WORDS[sealedGraph.reason]), ROW.graph]
            : [true, tr('Graph: set in the sealed plan, {m} hypotheses', { m }), ROW.graph]);
        if (!checks[checks.length - 1][0]) go.push('plan');
      } else {
        /* typed before sealing; the check says whether it reads as a graph for these rows, then what to do */
        const c = d.choice || {}, typed = typeof c.graphWeights === 'string' && c.graphWeights.trim() !== '', g = typed ? graphOf(W, c.graphWeights, c.graphTransitions || '', m) : null;
        checks.push(!typed ? [false, tr('Graph: type the weights and transitions'), ROW.graph] : g.reason ? [false, g.reason === 'graph_size_differs' ? tr('Graph: {w} weights typed for {m} hypotheses', { w: g.detail.w, m }) : tr(GRAPH_WORDS[g.reason]), ROW.graph]
          : [false, tr('Graph: seal the plan before the data are entered'), ROW.graph]);
        go.push('plan');
        /* no grey example in the box: it looks like a typed value (polish round); the transitions' label gives one short example of the format */
        const area = (save, key, label) => el('p', {}, el('label', {}, el('span', { text: tr(label) }), ' ',
          el('textarea', { 'data-field': key, rows: key === 'graphWeights' ? '1' : '4', cols: '40', maxlength: '20000', 'aria-label': tr(label), 'aria-invalid': !typed || g.reason ? 'true' : null, 'aria-describedby': ROW.graph,
            text: typeof c[key] === 'string' ? c[key] : '', onchange: e => save({ [key]: String(e.currentTarget.value).slice(0, 20000) }) })));
        more = save => el('div', { 'data-pfamily': '1' },
          area(save, 'graphWeights', 'Starting weights, one per hypothesis in the order of the rows'),
          area(save, 'graphTransitions', 'Transitions, one line per hypothesis: the share of its alpha passed to each (for 2 hypotheses: 0 1; 1 0)'));   /* the check row says to seal the plan: said once */
      }
    }
    if (id === 'gatekeeping') {
      const order = []; for (const r of d.rows) if (r.group && !order.includes(r.group)) order.push(r.group);
      const apart = d.rows.some((r, i) => i > 0 && r.group !== d.rows[i - 1].group && order.indexOf(r.group) < order.indexOf(d.rows[i - 1].group));
      checks.push(!d.groupCol ? [false, tr('Mark the column that names the family of each hypothesis as the group column.'), ROW.fams]
        : order.length < 2 ? [false, tr('At least 2 families'), ROW.fams] : apart ? [false, tr('The rows of each family together, families in the order they are tested'), ROW.fams]
          : [true, tr('{n} families, tested in this order: {list}', { n: order.length, list: order.join(', ') }), ROW.fams]);
      const sk = st.ok && st.choice && (st.choice.gateKind === 'serial' || st.choice.gateKind === 'parallel') ? st.choice.gateKind : null, KIND = { serial: tr('Serial'), parallel: tr('Parallel') };
      if (st.sealed) {
        const why = sealWords(st, tr);
        checks.push(why ? [false, why, ROW.kind] : sk ? [true, tr('Kind: {k}, set in the sealed plan', { k: KIND[sk] }), ROW.kind] : [false, tr('The sealed plan holds no kind of gatekeeping, so this procedure cannot run.'), ROW.kind]);
        if (!checks[checks.length - 1][0]) go.push('plan');
      } else {
        const v = d.choice && (d.choice.gateKind === 'serial' || d.choice.gateKind === 'parallel') ? d.choice.gateKind : '';
        checks.push([false, v ? tr('Kind: {k}; seal the plan before the data are entered', { k: KIND[v] }) : tr('Kind: not chosen'), ROW.kind]);
        go.push('plan');
        more = save => el('div', { 'data-pfamily': '1' }, el('p', {}, el('label', {}, el('span', { text: tr('Kind of gatekeeping') }), ' ',
          el('select', { 'data-field': 'gateKind', 'aria-label': tr('Kind of gatekeeping'), 'aria-invalid': v ? null : 'true', 'aria-describedby': ROW.kind, onchange: e => save({ gateKind: ['serial', 'parallel'].includes(e.currentTarget.value) ? e.currentTarget.value : null }) },
            el('option', { value: '', text: tr('Choose before the data'), selected: v ? null : true }),
            el('option', { value: 'serial', text: tr('Serial: the next family only when every hypothesis before it is rejected'), selected: v === 'serial' ? true : null }),
            el('option', { value: 'parallel', text: tr('Parallel: the alpha of each rejected hypothesis passes on'), selected: v === 'parallel' ? true : null })))),
          el('p', { class: 'padj-do', text: tr('Choose the kind, then seal the plan before the data are entered.') }));
      }
    }
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads: [tr('Column'), tr('Hypotheses')].concat(d.groupCol && id === 'gatekeeping' ? [tr('Families')] : []),
      cells: [d.measureCol, String(m)].concat(d.groupCol && id === 'gatekeeping' ? [d.groupCol] : []), more, links: [...new Set(go)], checks };
  }

  /* ---------------- the facts of a result ---------------- */
  const famOf = unit => (unit && rec(unit.family) ? unit.family : {});
  function read(p) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, famOf(Rs.handover && Rs.handover.unit)); }
  /* one item per hypothesis, in the order of the rows: its P, the line it had to reach, its adjusted P (graphical) and the decision */
  function facts(pr, T, fam) {
    const names = Array.isArray(fam.names) ? fam.names : [], rows = Array.isArray(fam.rows) ? fam.rows : [], gs = Array.isArray(fam.groups) ? fam.groups : [], alpha = fin(pr.alpha) ? pr.alpha : ALPHA;
    let items = [];
    if (T === 'co_primary') items = pr.endpoints.map((e, i) => ({ p: e.p, line: alpha, reject: e.success === true, tested: true }));
    else if (T === 'graphical_procedure') items = pr.p.map((v, i) => ({ p: v, adj: pr.adjusted[i], w: pr.weights[i], line: null, reject: pr.rejected[i] === true, tested: true }));
    else pr.families.forEach((f, fi) => f.p.forEach((v, j) => items.push({ p: v, line: f.line[j], reject: f.rejected[j] === true, tested: f.tested && f.line[j] !== null, fam: fi, famAlpha: f.alpha })));
    items.forEach((q, i) => { q.i = i; q.name = names[i] || ''; q.row = fin(rows[i]) ? rows[i] + 1 : i + 1; q.group = gs[i] || ''; });
    return { pr, T, items, m: items.length, alpha, k: items.filter(q => q.reject).length, order: Array.isArray(fam.order) ? fam.order : [] };
  }
  const label = (q, tr) => q.name || tr('Row {r}', { r: q.row });
  const listed = (xs, tr) => { const n = xs.map(q => label(q, tr)); return n.length <= 5 ? joinNames(n, tr) : tr('{list} and {n} more', { list: n.slice(0, 5).join(', '), n: n.length - 5 }); };
  const decision = (q, tr) => (!q.tested ? tr('Not tested') : q.reject ? tr('Significant') : tr('Not significant'));

  /* ---------------- the words ---------------- */
  function wordsOf(x, tr) {
    const v = { m: x.m, k: x.k, a: x.alpha };
    if (x.T === 'co_primary') {
      const fail = x.items.filter(q => !q.reject);
      return fail.length ? tr('Not every co-primary endpoint succeeded at α = {a} ({list} did not), so the study did not meet its co-primary aim.', Object.assign(v, { list: listed(fail, tr) }))
        : tr('All {m} co-primary endpoints succeeded at α = {a}, so the study met its co-primary aim.', v);
    }
    if (x.T === 'graphical_procedure') return x.k ? tr('Following the graph set in the plan before the data, {k} of {m} hypotheses were rejected at a family-wise α of {a}: {list}.', Object.assign(v, { list: listed(x.items.filter(q => q.reject), tr) }))
      : tr('Following the graph set in the plan before the data, none of the {m} hypotheses was rejected at a family-wise α of {a}.', v);
    const parts = x.pr.families.map((f, fi) => { const name = x.order[fi] || tr('Family {n}', { n: fi + 1 }), r = f.rejected.filter(Boolean).length;
      return f.tested ? tr('{f}, tested at α = {fa}: {r} of {n} rejected', { f: name, fa: Number(f.alpha.toPrecision(4)), r, n: f.p.length }) : tr('{f}: not tested', { f: name }); });
    return tr('In the gatekeeping set in the plan (family-wise α = {a}): {list}.', Object.assign(v, { list: parts.join('; ') }));
  }
  function howLines(x, tr) {
    if (x.T === 'co_primary') return [tr('Each endpoint was tested at the full α = {a} with no adjustment; the study succeeds only if every endpoint does, so the overall result is the largest P: {p}.', { a: x.alpha, p: R.P.eq(x.pr.p) })];
    if (x.T === 'graphical_procedure') return [];   /* the headline says the graph was set in the plan before the data: said once */
    return [x.pr.kind === 'parallel' ? tr('Parallel gatekeeping: the alpha of each rejected hypothesis passes to the next family; the plan, sealed before the data, set the kind and the order.')
      : tr('Serial gatekeeping: a family is tested only when every hypothesis before it is rejected; the plan, sealed before the data, set the kind and the order.')];
  }
  function tableOf(x, tr, cell) {
    const c = v => (fin(v) ? cell(v) : '');
    if (x.T === 'co_primary') return { head: [tr('Endpoint'), 'P', tr('Succeeded')], rows: x.items.map(q => [label(q, tr), c(q.p), q.reject ? tr('Yes') : tr('No')]) };
    if (x.T === 'graphical_procedure') return { head: [tr('Hypothesis'), tr('Starting weight'), 'P', tr('Adjusted P'), tr('Decision')], rows: x.items.map(q => [label(q, tr), String(Number(q.w.toPrecision(4))), c(q.p), c(q.adj), decision(q, tr)]) };
    return { head: [tr('Hypothesis'), tr('Family'), 'P', tr('Line'), tr('Decision')], rows: x.items.map(q => [label(q, tr), q.group || String(q.fam + 1), c(q.p), fin(q.line) ? String(Number(q.line.toPrecision(3))) : '', decision(q, tr)]) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));
  const two = v => R.P.two(v, '', false);

  /* ---------------- the figure: each hypothesis, and the line it had to reach ---------------- */
  const r1 = v => Math.round(v * 10) / 10;
  const lg = v => -Math.log10(Math.max(1e-16, v));
  function capOf(x, tr) {
    const v = { m: x.m, a: x.alpha };
    if (x.T === 'graphical_procedure') return tr('The adjusted P of each hypothesis in the order of the rows (n = {m} hypotheses). The dashed line is α = {a}; hypotheses above it were rejected.', v);
    if (x.T === 'co_primary') return tr('The P of each endpoint (n = {m} endpoints). The dashed line is α = {a}; every endpoint must lie above it.', v);
    return tr('The P of each hypothesis in the order of the rows (n = {m} hypotheses). Each dash is the line its P had to reach; hypotheses above their dash were rejected.', v);
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    const yv = q => (x.T === 'graphical_procedure' ? q.adj : q.p), ln = q => (x.T === 'gatekeeping' ? q.line : x.alpha);
    const pts = x.items.map((q, k) => ({ x: k + 1, y: lg(yv(q)), color: q.reject ? th.series[0] : th.muted, tip: label(q, tr) + ': ' + two(yv(q)) }));
    const lines = x.items.map(ln).filter(v => fin(v) && v > 0), ymax = Math.max(...lines.map(lg), ...pts.map(q => q.y)) * 1.1 || 1;
    const r = C.scatter(pts, th, w, h, { xDomain: [0, x.m + 1], yDomain: [0, ymax], xTitle: tr('Order of the rows'), xWhole: true, yTitle: x.T === 'graphical_procedure' ? tr('−log₁₀ adjusted P') : '−log₁₀ P', margin: { l: 60 } });
    let s = '';
    if (x.T === 'gatekeeping') x.items.forEach((q, k) => { if (fin(q.line) && q.line > 0) { const yy = r.y(lg(q.line)), xx = r.x(k + 1); s += `<line x1="${r1(xx - 10)}" x2="${r1(xx + 10)}" y1="${r1(yy)}" y2="${r1(yy)}" stroke="${th.muted}" stroke-width="1.4" stroke-dasharray="4 3"/>`; } });
    else { const ya = r.y(lg(x.alpha)); s = `<line x1="${r1(r.x(0))}" x2="${r1(r.x(x.m + 1))}" y1="${r1(ya)}" y2="${r1(ya)}" stroke="${th.muted}" stroke-width="1.2" stroke-dasharray="4 3"/>`; }
    return { svg: r.svg.replace(/<\/svg>\s*$/, s + '</svg>'), caption: capOf(x, tr) };
  }
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = howLines(x, tr);
    return { words: [wordsOf(x, tr)], table: el('div', {}, tableEl(el, tableOf(x, tr, two)), ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  const HOW = {
    co_primary: 'Co-primary endpoints: the intersection-union test, each endpoint at the full α (Berger 1982); success only when every endpoint succeeds',
    graphical_procedure: 'Graphical sequentially rejective Bonferroni procedure (Bretz, Maurer, Brannath and Posch 2009)',
    gatekeeping: 'Multistage gatekeeping with the truncated Holm procedure (Dmitrienko, Tamhane and Wiens 2008)',
  };
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), pr = x.pr, rows = [[tr('Method'), tr(HOW[x.T])], [tr('Significance level'), String(x.alpha)], [tr('Hypotheses'), String(x.m)]];
    if (x.T === 'co_primary') rows.push([tr('Overall P (the largest)'), R.P.exact(pr.p, '', false)]);
    if (x.T === 'gatekeeping') rows.push([tr('Kind'), pr.kind === 'parallel' ? tr('Parallel') : tr('Serial')]);
    const out = [el('h3', { text: tr('Test') }), kv(rows)];
    if (x.T === 'graphical_procedure') {
      /* the graph as set: who passes how much to whom */
      const names = x.items.map(q => label(q, tr));
      out.push(el('h3', { text: tr('Transitions') }), tableEl(el, { head: [tr('From')].concat(names), rows: pr.transitions.map((r, i) => [names[i]].concat(r.map(v => String(Number(v.toPrecision(4)))))) }));
    }
    return { data: [el('h3', { text: tr('P values') }), tableEl(el, tableOf(x, tr, v => R.P.exact(v, '', false)))], test: out,
      entered: trn(p.result.data.entered || x.m, '1 hypothesis', '{n} hypotheses'), analysed: trn(x.m, '1 hypothesis', '{n} hypotheses'), unit: tr('Hypothesis') };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) { const r = kit.R(c, c.measures[0]); return facts(r.primary.result, c.test, famOf(r.unit)); }
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr, v => R.P.cell(v, '', false));
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [[wordsOf(x, tr)].concat(howLines(x, tr)).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const x = ofReport(c, kit);
      return kit.rich(x.T === 'co_primary' ? '{n} co-primary endpoints were tested, each with its own P value. ' : x.T === 'gatekeeping' ? '{n} hypotheses in {f} families, set in the plan before the data, were tested. ' : '{n} hypotheses, with a graph set in the plan before the data, were tested. ', { n: x.m, f: x.pr.families ? x.pr.families.length : 0 });
    },
    usedSentence() { return ''; },   /* every hypothesis is used (a gap refuses), and the count is said once, in the first sentence */
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    unitSentence(c, kit) { return kit.tr('Each row was one hypothesis.'); },
    groupsUnit(c, kit) { return kit.tr('{n} hypotheses, the hypothesis the unit.', { n: ofReport(c, kit).m }); },
    unitWords(c, kit) { return { one: kit.tr('hypothesis'), many: kit.tr('hypotheses') }; },
    methodName(c, kit) { return kit.tr(HOW[c.test] || NAMES[c.test] || c.test); },
    testRow(c, kit) { return kit.tr(HOW[c.test]) + '. ' + (c.test === 'co_primary' ? kit.tr('No adjustment: each endpoint must succeed at the full α') : kit.tr('Controls the family-wise error rate: the chance of even one false positive among the hypotheses')); },
    checkRows(c, kit) {
      const { tr, row } = kit;
      if (c.test === 'co_primary') return [row(tr('Set before the data'), tr('The co-primary endpoints should be named in the plan before the data are seen; each row is one endpoint'))];
      return [row(tr('Set before the data'), c.test === 'gatekeeping' ? tr('The kind of gatekeeping and the order of the families were read from the plan, sealed before the data were entered')
        : tr('The weights and transitions of the graph were read from the plan, sealed before the data were entered')), row(tr('Dependence between the tests'), tr('This method holds under any dependence between the tests'))];
    },
    effectRows() { return []; },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts(pr, r.primary.test, famOf(r.unit)), { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'pfamily', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc,
    buildOptions, listOnly: true, idHead: 'Test', checkSeal, links, wordsOf, sealState });
})(typeof window !== 'undefined' ? window : globalThis);
