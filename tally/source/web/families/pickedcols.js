// Tests whose columns are picked on the "You chose" page (job stats-g3-s5, 10 Dec 2026; rows 3.20, 3.27 and 3.29 of docs/STATS-PROGRESS.md), each
// picked from the list; the measurement is the sheet's marked measurement column.
//   audps               the area under the progress stairs and curve of each unit, read at the times of a picked column (designTime), with the
//                       standardised and, given the largest possible reading (designMax), the relative areas (Simko and Piepho 2012); engine door audps
//   dispersion_effects  which two-level factors (designFactors) change the spread: ln s of the repeats of each run, or with no repeats Box and
//                       Meyer's F* on the residuals of the main-effect model (Box and Meyer 1986); engine door dispersion_effects
//   conjoint            rating-based conjoint analysis: the part-worth of each level of the attributes picked (designFactors), effects coded, and
//                       each attribute's importance; with the sheet's id column, the respondent, each respondent's importances averaged too (Orme
//                       2010); engine door conjoint
// The hand-over (handover.js audpsFamily, dispersionFamily, conjointFamily) reads the sheet. Numbers come only from the engine; the figures
// draw the engine's numbers and the values read. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['audps', 'dispersion_effects', 'conjoint'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { audps: 'Area under the progress curve', dispersion_effects: 'Dispersion effects', conjoint: 'Conjoint analysis' };
  const NB = ' ', NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const bare = s => String(s == null ? '' : s).replace(/\s*\([^)]*\)\s*$/, '').trim();
  const unitIn = s => { const m = /\(([^)]*)\)\s*$/.exec(String(s == null ? '' : s)); return m ? m[1].trim() : ''; };
  /* four significant figures, a real minus sign */
  const sig = (v, k = 4) => { if (!fin(v)) return ''; if (v === 0) return '0'; const bg = R.big(v, k - 1); if (bg) return bg; const a = Math.abs(v); return (a >= 1e-4 && a < 1e15 ? String(Number(v.toPrecision(k))) : v.toPrecision(k)).replace(/-/g, '−'); };
  const dfTxt = v => (fin(v) && Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : sig(v, 3));
  const joinNames = (xs, tr) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + tr('and') + ' ' + xs[xs.length - 1]);
  /* the engine's refusals, under codes the adapter words (engine-adapter.js) */
  const REASONS = {
    audps: { value_above_max: 'audpc_above_max', times_not_increasing: 'audpc_layout', fewer_than_2_times: 'audpc_too_few_times', values_length_differs: 'audpc_layout', bad_max: 'audpc_layout' },
    dispersion_effects: { no_spread: 'disp_no_spread', term_one_level: 'disp_layout', location_saturated: 'disp_too_few_runs', too_few_replicates: 'disp_layout', bad_design: 'disp_layout',
      too_large: 'disp_layout', bad_term: 'disp_layout', bad_names: 'disp_layout', duplicate_names: 'disp_layout', lengths_differ: 'disp_layout' },
    conjoint: { ratings_constant: 'cj_ratings_constant', attributes_confounded: 'cj_confounded', attribute_has_one_level: 'cj_one_level', too_many_levels: 'cj_too_many_levels',
      too_many_respondents: 'cj_too_many_respondents', too_many_attributes: 'cj_too_many', too_much_work: 'cj_layout', bad_levels: 'cj_layout', levels_differ_only_by_rounding: 'cj_layout',
      bad_respondent: 'cj_layout', bad_name: 'cj_layout', lengths_differ: 'cj_layout' },
  };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const o = rec(options) ? options : {};
    const data = id === 'audps' ? { times: input.times, units: input.units } : id === 'dispersion_effects' ? { design: input.design, y: input.y, names: input.names }
      : Object.assign({ ratings: input.ratings, attributes: input.attributes }, input.respondent ? { respondent: input.respondent } : {});
    const opt = id === 'audps' && fin(o.max) && o.max > 0 ? { max: o.max } : {};
    const primary = Object.assign(await call(A, id, data, opt), { test: id }), q = primary.result, map = REASONS[id] || {};
    if (q && q.ok === false && map[q.reason]) primary.result = Object.assign({}, q, { reason: map[q.reason], engineReason: q.reason });
    return { primary, robustness: [], power: null, means: [] };
  }
  function fits(id, input) {
    if (!rec(input)) return 'test_not_in_adapter';
    if (id === 'audps') return Array.isArray(input.times) && Array.isArray(input.units) ? null : 'test_not_in_adapter';
    if (id === 'dispersion_effects') return Array.isArray(input.design) && Array.isArray(input.y) ? null : 'test_not_in_adapter';
    return Array.isArray(input.ratings) && rec(input.attributes) ? null : 'test_not_in_adapter';
  }
  /* what the adapter's result keeps: the values read as one set (the Result page counts them), each unit's readings for a progress curve */
  function input(b) {
    const q = b.input, id = b.id, nm = (b.unit && b.unit.design && b.unit.design.measure) || '';
    if (id === 'audps') return { groups: q.units.map(u => ({ name: u.name, values: u.values.slice() })), times: q.times.slice(), missing: q.units.map(u => ({ name: u.name, count: 0 })) };
    const values = id === 'dispersion_effects' ? q.y.flatMap(v => (Array.isArray(v) ? v : [v])) : q.ratings.slice();
    return { groups: [{ name: nm, values }], missing: [{ name: nm, count: 0 }] };
  }
  /* how many values one unit gives in the hand-over's input (result.js run): its reading at each time, a run's repeats, a respondent's ratings; the
     engine reads them as they are, so the page never averages them again. Any other shape (the list's group names, the adapter's kept input): 1. */
  function perUnit(id, x) {
    if (!x || Array.isArray(x) || Array.isArray(x.groups)) return 1;
    if (id === 'audps' && Array.isArray(x.times)) return Math.max(1, x.times.length);
    if (id === 'dispersion_effects' && Array.isArray(x.y)) return Math.max(1, ...x.y.map(v => (Array.isArray(v) ? v.length : 1)));
    if (id === 'conjoint' && Array.isArray(x.ratings)) return Array.isArray(x.respondent) && x.respondent.length ? x.ratings.length / new Set(x.respondent.map(String)).size : 1;
    return 1;
  }
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => (id === 'audps' ? { level: tr('No test: one area for each unit'), comparisons: tr('The areas') }
    : id === 'dispersion_effects' ? { level: tr('No test: each factor’s effect on the spread, judged by size'), comparisons: tr('The factors') }
      : { level: tr('Significance level {a}, each part-worth tested', { a: alpha }), comparisons: tr('The attributes') });
  const ASKS = ['audpc_time_missing', 'audpc_time_repeats', 'audpc_too_few_times', 'audpc_times_differ', 'design_roles_repeat', 'doe_factors_missing', 'doe_factors_repeat', 'doe_not_two_levels',
    'doe_too_many_factors', 'disp_some_repeated', 'disp_too_few_runs', 'cj_attributes_missing', 'cj_too_many'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  /* the rows as the hand-over reads them (handover.js readRows), so the rows shown are the rows the test reads */
  function gather({ t, X, a, labels, picks, test }, { tr, PL, root: W }) {
    const id = test, cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) }));
    const w = W.TallyHandover.find({ cols, labels, options: {} });
    if (!w.ok) return { reason: tr('Mark a measurement column in the datasheet.') };
    const y = w.measure, idc = w.id, c = Object.assign({}, choiceOf(a), picks || {});
    const cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim();
    const cand = t.cols.map((_, j) => j).filter(j => j !== y && j !== idc && nm(j));
    /* no other column to choose: never listed as a test that can run, so a sheet of one column keeps its plain page (tests/j6-110.test.mjs) */
    if (!cand.length) return { reason: tr('Mark a group column and a measurement column in the datasheet.') };
    const at = n => cand.find(j => nm(j) === String(n == null ? '' : n).trim());
    const picked = id === 'audps' ? [at(c.designTime)].filter(j => j !== undefined) : (Array.isArray(c.designFactors) ? c.designFactors.map(at) : []).filter(j => j !== undefined);
    const left = new Map(), rows = [];   /* the left-out labels by row, in their order, so each row looks up only its own */
    for (const q of labels.sheet.left || []) { if (!left.has(q.row)) left.set(q.row, []); left.get(q.row).push(q); }
    for (let r = 0; r < t.rows; r++) {
      if ([y, ...picked].concat(idc >= 0 ? [idc] : []).every(j => !cell(j, r))) continue;
      const lab = (left.get(r) || []).find(q => (q.col === undefined || q.col === null || q.col === y || (idc >= 0 && q.col === idc)));
      const mk0 = [y].concat(idc >= 0 ? [idc] : []).map(j => X.mark(t, r, j)).find(Boolean), mk = mk0 || (lab ? { kind: 'out', text: lab.text || '' } : null);
      const full = !!cell(y, r) && picked.every(j => cell(j, r)) && (idc < 0 || !!cell(idc, r));
      rows.push({ row: r, id: idc >= 0 ? cell(idc, r) : String(r + 1), group: '', value: full ? cell(y, r) : '', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null,
        at: picked.map(j => cell(j, r)) });
    }
    const live = rows.filter(q => !q.mark && q.value !== '');
    const factors = cand.map(j => { const v = live.map(q => cell(j, q.row)).filter(Boolean), u = [...new Set(v)]; return { name: nm(j), levels: u, numeric: u.length > 0 && u.every(x => NUMERIC.test(x)) }; }).filter(f => f.levels.length);
    const head = X.header(t, y), max = typeof c.designMax === 'number' && Number.isFinite(c.designMax) && c.designMax > 0 ? c.designMax : null;
    return { sheet: { cols, labels }, rows, order: [], measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: '', measureCol: t.cols[y].name,
      decimals: R.places(X, t, y), others: [], holder: '', factors, chosen: picked.map(nm), unitCol: idc >= 0 ? nm(idc) : '', max };
  }

  /* ---------------- the "You chose" page ---------------- */
  /* the problems of what is picked, each tied to its field: [[field key ('' for the count), words]]; none before anything is picked */
  function problems(d, id, tr) {
    const out = [], live = d.rows.filter(r => !r.mark && r.value !== ''), f = n => d.factors.find(q => q.name === n), k = d.chosen.length;
    if (!k) return out;
    if (id === 'audps') {
      const tc = f(d.chosen[0]);
      if (tc && !tc.numeric) { out.push(['time', tr('{f} has times that are not numbers.', { f: d.chosen[0] })]); return out; }
      if (d.max !== null && live.some(r => NUMERIC.test(r.value) && Number(r.value) > d.max)) out.push(['max', tr('A reading is above the largest possible value, {m}.', { m: sig(d.max, 6) })]);
      const by = new Map();
      for (const r of live) { const u = d.unitCol ? r.id : ''; if (!by.has(u)) by.set(u, []); by.get(u).push(Number(r.at[0])); }
      const first = [...by.values()][0] || [], key = v => v.slice().sort((a, b) => a - b).join('|');
      for (const [u, ts] of by) { if (new Set(ts).size !== ts.length) { out.push(['time', u ? tr('{u} has two readings at the same time.', { u }) : tr('Two readings are at the same time.')]); break; }
        if (key(ts) !== key(first)) { out.push(['time', tr('{u} was not read at the same times as the first unit.', { u })]); break; } }
      if (!out.length && new Set(first).size < 2) out.push(['time', tr('The area needs readings at 2 or more times.')]);
      return out;
    }
    if (k > 20) out.push(['', tr('Choose at most {n} columns.', { n: 20 })]);
    if (id === 'dispersion_effects') {
      if (k < 2) out.push(['', tr('Choose at least 2 factors.')]);
      for (const n of d.chosen) { const q = f(n); if (q && q.levels.length !== 2) out.push([n, tr('{f} has {k} settings; each factor needs exactly 2.', { f: n, k: q.levels.length })]); }
      if (!out.length) {
        const runs = new Map(); for (const r of live) { const key = r.at.join('\u0001'); runs.set(key, (runs.get(key) || 0) + 1); }
        const reps = [...runs.values()].filter(v => v > 1).length;
        if (reps && reps < runs.size) out.push(['', tr('{k} of the {n} runs are repeated and the others are not; repeat every run, or none.', { k: reps, n: runs.size })]);
        else if (!reps && runs.size < k + 2) out.push(['', tr('There are {n} runs, and these factors need at least {m} with no repeats.', { n: runs.size, m: k + 2 })]);
      }
      return out;
    }
    for (const n of d.chosen) { const q = f(n); if (q && q.levels.length < 2) out.push([n, tr('{f} has one level; each attribute needs at least 2.', { f: n })]);
      else if (q && q.levels.length > 20) out.push([n, tr('{f} has {k} levels; each attribute takes at most 20.', { f: n, k: q.levels.length })]); }
    return out;
  }
  /* each problem's check row has an id of its own words, so a new problem in an old row's place is announced (as families/mixture.js) */
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'pc-chk-' + h.toString(36); };
  function screen(d, an, { tr, el }) {
    const id = an && an.id, live = d.rows.filter(r => !r.mark && r.value !== ''), bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]);
    const general = bad.find(b => !b[0]), errKey = key => { const b = bad.find(q => q[0] === key); return b ? b[2] : null; };
    const errOf = (n, set) => { const b = bad.find(q => q[0] === n) || (set.includes(n) ? general : null); return b ? b[2] : null; };
    const more = save => {
      if (id === 'audps') {
        const tErr = errKey('time'), mErr = errKey('max');
        return el('div', { 'data-design': 'progress' },
          el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Time') }), ' ',
            el('select', { 'aria-label': tr('Time'), 'data-field': 'designTime', 'aria-invalid': tErr ? 'true' : null, 'aria-describedby': tErr, onchange: e => save({ designTime: e.currentTarget.value || null }) },
              [el('option', { value: '', text: tr('Choose a column') })].concat(d.factors.map(q => el('option', { value: q.name, text: q.name, selected: d.chosen[0] === q.name ? true : null })))))),
          el('p', {}, el('label', { class: 'doeo' }, el('span', { text: tr('Largest possible reading{u}', { u: d.unitShort ? ' (' + d.unitShort + ')' : '' }) }), ' ',
            el('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal', 'data-field': 'designMax', 'aria-label': tr('Largest possible reading{u}', { u: d.unitShort ? ' (' + d.unitShort + ')' : '' }), value: d.max === null ? '' : String(d.max),
              placeholder: d.unitShort === '%' ? '100' : tr('none'), 'aria-invalid': mErr ? 'true' : null, 'aria-describedby': mErr,
              onchange: e => { const v = e.currentTarget.value.trim(), n = Number(v); save({ designMax: v === '' || !(Number.isFinite(n) && n > 0) ? null : n }); } }))));
      }
      return el('div', { 'data-design': id === 'conjoint' ? 'conjoint' : 'dispersion' }, el('fieldset', {}, el('legend', { text: id === 'conjoint' ? tr('Attributes') : tr('Factors') }),
        d.factors.map(q => el('label', { class: 'doef' },
          el('input', { type: 'checkbox', 'data-field': 'designFactors', 'data-col': q.name, checked: d.chosen.includes(q.name) ? true : null, 'aria-invalid': errOf(q.name, d.chosen) ? 'true' : null, 'aria-describedby': errOf(q.name, d.chosen),
            onchange: e => { const fs = e.currentTarget.closest('fieldset'); save({ designFactors: [...fs.querySelectorAll('input[data-field="designFactors"]')].filter(x => x.checked).map(x => x.getAttribute('data-col')) }); } }),
          ' ', el('span', { text: q.name })))));
    };
    const k = d.chosen.length, ready = id === 'dispersion_effects' ? k >= 2 : k >= 1;
    const heads = id === 'audps' ? [tr('Measurement'), tr('Units'), tr('Readings')] : id === 'conjoint' ? [tr('Rating'), tr('Attributes'), tr('Ratings')] : [tr('Measurement'), tr('Factors'), tr('Rows')];
    const nUnits = d.unitCol ? new Set(live.map(r => r.id)).size : 1;
    const cells = id === 'audps' ? [d.measureCol, String(nUnits), String(live.length)] : [d.measureCol, String(k), String(live.length)];
    const okLine = id === 'audps' ? tr('Time: {f}', { f: d.chosen[0] }) : id === 'conjoint' ? tr('Attributes: {f}', { f: d.chosen.join(', ') }) : tr('Factors: {f}', { f: d.chosen.join(', ') });
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: (ready && !bad.length ? [[true, okLine]] : bad.map(b => [false, b[1], b[2]]))
        .concat(id === 'audps' ? [[true, d.unitCol ? tr('One curve for each {u}', { u: bare(d.unitCol) }) : tr('One curve: the datasheet has no id column')]] : [])
        .concat(id === 'conjoint' ? [[true, d.unitCol ? tr('Ratings grouped by {u}', { u: bare(d.unitCol) }) : tr('No respondent column: the ratings are pooled')]] : [])
        .concat([[live.length > 0 && live.every(r => NUMERIC.test(r.value)), tr('Numeric values')]]) };
  }

  /* ---------------- the facts of a result ---------------- */
  function read(p) {
    const Rs = p.result, D = Rs.data, H = (Rs.handover && Rs.handover.unit) || {};
    return facts(D, Rs.primary.result, Rs.primary.test, (Rs.planned && Rs.planned.alpha) || 0.05, H, D.groups || []);
  }
  function facts(D, pr, T, alpha, unit, groups) {
    const g = (unit && unit.design) || {}, u = D.unitShort || '', tu = unitIn(g.time);
    return { D, pr, T, alpha, unit: unit || {}, g, u, ut: u ? (u === '%' ? '%' : NB + u) : '', tu, groups, m: R.lowName(bare(D.measure || '')), time: bare(g.time || ''),
      area: u && tu ? u + '·' + tu : u || tu, coding: Array.isArray(g.coding) ? g.coding : [], n: unit && fin(unit.n) ? unit.n : 0, left: unit && fin(unit.leftMissing) ? unit.leftMissing : 0 };
  }
  const letterName = (x, t) => { const c = x.coding.find(q => q.letter === t); return c ? bare(c.name) : String(t); };
  const effectsOf = x => (x.T === 'dispersion_effects' && Array.isArray(x.pr.effects) ? x.pr.effects : []);
  /* each effect's size on one scale: ln s difference (repeats) or F* (Box-Meyer) */
  const sizeOf = (x, e) => (x.pr.method === 'replicated' ? e.effect : e.fStar);
  const lvl = v => String(v == null ? '' : v).replace(/^-(?=\.?\d)/, '−');   /* a level that is a negative number gets a true minus */
  const relOf = x => x.pr.max !== null && x.pr.max !== undefined && fin(x.pr.max);   /* relative areas when the largest reading was given, else standardised */
  const lnRange = (x, key) => { const v = x.pr.units.map(q => q[key]).filter(fin); return v.length ? [Math.min(...v), Math.max(...v)] : [NaN, NaN]; };

  /* what the engine reports beside the result: each caution in one plain sentence, for the page and the Report */
  function noteLines(x, tr) {
    const out = [], { pr, T } = x;
    if (T === 'audps') {
      if (pr.spacing === 'unequal') out.push(tr('The readings were unequally spaced, so the first and last steps are the average interval wide (Simko and Piepho 2012).'));
    }
    if (T === 'dispersion_effects') {
      out.push(tr('These effects have no P value; judge them by their size against each other.'));
      const z = effectsOf(x).filter(e => e.reason === 'zero_residuals').map(e => letterName(x, e.term));
      if (z.length) out.push(tr('{list} left no residual at one setting, so its effect could not be worked out.', { list: joinNames(z, tr) }));
    }
    if (T === 'conjoint') {
      if (pr.seReason) out.push(tr('The model fits the ratings exactly, so the part-worths have no standard errors or P values.'));
      if (Array.isArray(pr.respondents)) { const off = pr.respondents.filter(q => q.importance === null).length;
        if (off) out.push(tr('{k} respondents gave too few ratings, or the same rating every time, and were left out of the average importances.', { k: off })); }
    }
    return out;
  }

  /* ---------------- the words: a plain sentence, then the scientific one ---------------- */
  function wordsOf(x, tr, P) {
    const { pr, T, m } = x;
    if (T === 'audps') {
      const rel = relOf(x), one = pr.units.length === 1, at = x.area ? NB + x.area : '', [lo, hi] = lnRange(x, 'audps'), [clo, chi] = lnRange(x, 'audpc'), [slo, shi] = lnRange(x, rel ? 'rAudps' : 'sAudps');
      const v = { m, n: pr.units.length, k: pr.times.length, a: sig(lo), b: sig(hi), c: sig(clo), d: sig(chi), sa: sig(slo, rel ? 3 : 4), sb: sig(shi, rel ? 3 : 4), at, ut: rel ? '' : x.ut };
      const last = rel ? (one ? tr('relative AUDPS {sa}', v) : tr('relative AUDPS {sa} to {sb}', v)) : (one ? tr('standardised AUDPS {sa}{ut}', v) : tr('standardised AUDPS {sa} to {sb}{ut}', v));
      return [one ? R.sciLine(tr('The area under the progress steps (AUDPS) of {m} over {k} readings was {a}{at}', v), tr('(AUDPC {c}{at}, {s})', Object.assign({ s: last }, v)))
        : R.sciLine(tr('Across {n} units, the area under the progress steps (AUDPS) of {m} over {k} readings ranged from {a} to {b}{at}', v), tr('(AUDPC {c} to {d}{at}, {s})', Object.assign({ s: last }, v)))];
    }
    if (T === 'dispersion_effects') {
      const es = effectsOf(x).filter(e => fin(sizeOf(x, e))).slice().sort((a, b) => Math.abs(sizeOf(x, b)) - Math.abs(sizeOf(x, a)));
      if (!es.length) return [tr('No effect on the spread could be worked out.')];
      const e = es[0], s = sizeOf(x, e), name = letterName(x, e.term), c = x.coding.find(q => q.letter === e.term) || {};
      const v = { f: name, hi: lvl(c.high), lo: lvl(c.low), r: sig(x.pr.method === 'replicated' ? e.sdRatio : Math.exp(s / 2), 3), s: sig(s, 3) };
      const lead = s > 0 ? tr('The largest effect on the spread of {m} was {f}: the spread was larger at {hi} than at {lo}', Object.assign({ m }, v)) : tr('The largest effect on the spread of {m} was {f}: the spread was smaller at {hi} than at {lo}', Object.assign({ m }, v));
      return [R.sciLine(lead, x.pr.method === 'replicated' ? tr('(SD ratio {r}, difference in log spread {s})', v) : tr('(F*\u00a0=\u00a0{s}, ratio of residual SDs about {r})', v))];
    }
    const im = (pr.importance || []).filter(q => fin(q.importance)).slice().sort((a, b) => b.importance - a.importance);
    if (!im.length) return [tr('The importance of the attributes could not be worked out.')];
    const top = im[0], v = { a: top.attribute, i: sig(top.importance, 3), r2: sig(pr.rSquared, 3), m };
    const rest = im.slice(1, 3).map(q => tr('{a} ({i}%)', { a: q.attribute, i: sig(q.importance, 3) }));
    const up = t => t.charAt(0).toUpperCase() + t.slice(1);   /* the sentence starts with the attribute's name */
    return [R.sciLine(up(tr('{a} counted most towards the {m}, with {i}% of the importance', v)) + (rest.length ? tr(', then {list}', { list: joinNames(rest, tr) }) : ''), tr('(R²\u00a0=\u00a0{r2})', v))];
  }

  /* ---------------- the tables ---------------- */
  function tableOf(x, tr) {
    const un = x.u ? ' (' + x.u + ')' : '', ua = x.area ? ' (' + x.area + ')' : '', { pr, T } = x;
    if (T === 'audps') {
      const rel = relOf(x);
      return { head: [tr('Unit'), tr('AUDPS{u}', { u: ua }), tr('AUDPC{u}', { u: ua }), rel ? tr('Relative AUDPS') : tr('Standardised AUDPS{u}', { u: un })],
        rows: pr.units.map((q, i) => [String(q.name == null ? i + 1 : q.name), sig(q.audps), sig(q.audpc), rel ? sig(q.rAudps, 3) : sig(q.sAudps)]) };
    }
    if (T === 'dispersion_effects') {
      if (pr.method === 'replicated') return { head: [tr('Factor'), tr('Effect on log spread (ln s)'), tr('SD ratio, high over low')], rows: effectsOf(x).map(e => [letterName(x, e.term), sig(e.effect, 3), sig(e.sdRatio, 3)]) };
      return { head: [tr('Factor'), 'F*', tr('Residual SS, high{u}', { u: x.u ? ' (' + x.u + '²)' : '' }), tr('Residual SS, low{u}', { u: x.u ? ' (' + x.u + '²)' : '' })],
        rows: effectsOf(x).map(e => [letterName(x, e.term), fin(e.fStar) ? sig(e.fStar, 3) : '', sig(e.ssPlus), sig(e.ssMinus)]) };
    }
    const hasP = pr.seReason === null || pr.seReason === undefined;
    return { head: [tr('Attribute'), tr('Level'), tr('Part-worth{u}', { u: un })].concat(hasP ? [tr('SE{u}', { u: un }), 'P'] : []),
      rows: (pr.partWorths || []).map(q => [String(q.attribute), String(q.level), sig(q.estimate)].concat(hasP ? [sig(q.se), fin(q.p) ? R.P.two(q.p, '', false) : ''] : [])) };
  }
  /* each attribute's importance: pooled, and the mean of the respondents' own when there are respondents */
  function importanceTable(x, tr) {
    const pr = x.pr, mean = Array.isArray(pr.meanImportance) ? pr.meanImportance : null;
    return { head: [tr('Attribute'), tr('Importance (%)')].concat(mean ? [tr('Mean across respondents (%)')] : []),
      rows: (pr.importance || []).map((q, i) => [String(q.attribute), sig(q.importance, 3)].concat(mean ? [sig(mean[i].importance, 3)] : [])) };
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the figures ---------------- */
  const chartTheme = (kit, light) => { const C = kit.root.Charts, dark = !light && !!(kit.root.document && kit.root.document.documentElement.dataset.theme === 'dark'); return { C, th: C ? C.THEMES[dark ? 'dark' : 'light'] : null }; };
  const r1 = v => Math.round(v * 10) / 10;
  const short = (s, k) => (String(s).length > k ? String(s).slice(0, k - 1) + '…' : String(s));
  /* the progress curve of each unit: its readings joined in time order */
  function curvesOf(x, tr, C, th, w, h) {
    const T = x.pr.times, gs = x.groups.length ? x.groups : x.pr.units.map(() => null);
    const list = gs.map((g, i) => (g && Array.isArray(g.values) && g.values.length === T.length ? { pts: T.map((t, k) => [t, g.values[k]]), color: th.series[i % th.series.length], name: g.name == null ? '' : String(g.name) } : null)).filter(Boolean);
    if (!list.length) return null;
    /* each curve named at its end, in its own colour, when there are few enough to read (up to 8) and more than one */
    const named = list.length > 1 && list.length <= 8, labels = named ? list.map(c => short(c.name, 10)) : [], right = named ? 14 + 7 * Math.max(...labels.map(t => t.length)) : 14;
    list.forEach(c => { if (c.name) c.tip = c.name; });
    const ys = list.flatMap(c => c.pts.map(p => p[1])), hi = Math.max(...ys, x.pr.max || 0);
    const r = C.curves(list, th, w, h, { xTitle: x.time + (x.tu ? ' (' + x.tu + ')' : ''), yTitle: x.D.measure + (x.u ? ' (' + x.u + ')' : ''), yDomain: [Math.min(0, ...ys), hi * 1.05 || 1], margin: { l: 64, r: right }, label: tr('Progress curves') });
    if (!named) return { svg: r.svg, caption: capOf(x, tr) };
    /* the labels at the last reading, nudged apart so they never overlap */
    const at = list.map((c, i) => ({ i, y: r.y(c.pts[c.pts.length - 1][1]), x: r.x(c.pts[c.pts.length - 1][0]) })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < at.length; k++) if (at[k].y - at[k - 1].y < 13) at[k].y = at[k - 1].y + 13;
    const text = at.map(q => `<text x="${r1(q.x + 5)}" y="${r1(q.y + 4)}" fill="${C.esc(list[q.i].color)}" font-size="11.5">${C.esc(labels[q.i])}</text>`).join('');
    return { svg: r.svg.replace(/<\/svg>$/, text + '</svg>'), caption: capOf(x, tr) };
  }
  /* one row per factor or attribute: a dot at its size, a dashed line at no effect (dispersion) or a bar of its importance (conjoint) */
  function barsOf(x, tr, C, th, w, h) {
    const disp = x.T === 'dispersion_effects';
    const items = disp ? effectsOf(x).filter(e => fin(sizeOf(x, e))).map(e => ({ name: letterName(x, e.term), v: sizeOf(x, e) })) : (x.pr.importance || []).filter(q => fin(q.importance)).map(q => ({ name: String(q.attribute), v: q.importance }));
    if (!items.length) return null;
    const esc = C.esc, names = items.map(q => short(q.name, 18)), left = Math.min(150, 16 + 7 * Math.max(...names.map(n => n.length))), top = 12, bottom = 44, rowH = (h - top - bottom) / items.length;
    const vals = items.map(q => q.v).concat([0]), lo = disp ? Math.min(...vals) : 0, hi = Math.max(...vals), sp = (hi - lo) * 0.06 || 1, x0 = left, x1 = w - 14;
    const X = v => x0 + (v - (lo - (disp ? sp : 0))) / ((hi + sp) - (lo - (disp ? sp : 0))) * (x1 - x0), tk = C.ticks(lo - (disp ? sp : 0), hi + sp, 4);
    const title = disp ? (x.pr.method === 'replicated' ? tr('Effect on log spread') : 'F*') : tr('Importance (%)');
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(disp ? tr('Effects on the spread') : tr('Importance of each attribute'))}" font-family="${esc(th.font)}" font-size="12"><rect width="${w}" height="${h}" fill="${th.surface}"/>`;
    s += `<line x1="${r1(x0)}" x2="${r1(x1)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom)}" stroke="${th.muted}"/>`;
    for (const v of tk.values) { const px = X(v); if (px < x0 - 0.5 || px > x1 + 0.5) continue; s += `<line x1="${r1(px)}" x2="${r1(px)}" y1="${r1(h - bottom)}" y2="${r1(h - bottom + 4)}" stroke="${th.muted}"/><text x="${r1(px)}" y="${r1(h - bottom + 17)}" text-anchor="middle" fill="${th.muted}" font-size="11">${esc(String(Number(v.toPrecision(4))).replace('-', '−'))}</text>`; }
    if (disp) s += `<line x1="${r1(X(0))}" x2="${r1(X(0))}" y1="${top}" y2="${r1(h - bottom)}" stroke="${th.muted}" stroke-dasharray="3 3"/>`;
    s += `<text x="${r1((x0 + x1) / 2)}" y="${r1(h - 6)}" text-anchor="middle" fill="${th.ink}" font-size="12">${esc(title)}</text>`;
    items.forEach((q, i) => { const cy = top + rowH * (i + 0.5);
      s += `<text x="${r1(x0 - 8)}" y="${r1(cy + 4)}" text-anchor="end" fill="${th.ink}" font-size="12">${esc(names[i])}</text>`;
      s += disp ? `<circle cx="${r1(X(q.v))}" cy="${r1(cy)}" r="4.5" fill="${th.series[0]}"/>` : `<rect x="${r1(X(0))}" y="${r1(cy - Math.min(9, rowH * 0.3))}" width="${r1(Math.max(0, X(q.v) - X(0)))}" height="${r1(Math.min(18, rowH * 0.6))}" fill="${th.series[0]}"/>`; });
    return { svg: s + '</svg>', caption: capOf(x, tr) };
  }
  function capOf(x, tr) {
    if (x.T === 'audps') return tr('{m}{u} of each unit at each reading, joined in time order (n = {n} units, {k} readings each).', { m: x.D.measure, u: x.u ? ' (' + x.u + ')' : '', n: x.pr.units.length, k: x.pr.times.length });
    if (x.T === 'dispersion_effects') return x.pr.method === 'replicated' ? tr('Effect of each factor on the log spread of the repeats of each run, high setting minus low; the dashed line is no effect (n = {n} runs, {r} rows).', { n: x.n, r: x.unit.rows || 0 })
      : tr("Box and Meyer's F* for each factor: the log of the ratio of the residual sums of squares at its high and low settings; the dashed line is no effect (n = {n} runs).", { n: x.n });
    return x.pr.respondents ? tr('Importance of each attribute: the range of its part-worths as a share of all the ranges, from the pooled model (n = {r} ratings from {n} respondents).', { r: x.pr.n, n: x.pr.respondents.length })
      : tr('Importance of each attribute: the range of its part-worths as a share of all the ranges (n = {r} ratings).', { r: x.pr.n });
  }
  function figureOf(x, tr, C, th, w, h) {
    if (!C) return { error: tr('The figure code is not in this page.') };
    return x.T === 'audps' ? curvesOf(x, tr, C, th, w, h) : barsOf(x, tr, C, th, w, h);
  }
  function figure(x, kit) {
    const { el, tr } = kit, { C, th } = chartTheme(kit), r = figureOf(x, tr, C, th, 420, 300);
    if (!r) return null;
    if (r.error) return el('div', { class: 'rfig' }, el('p', { class: 'later-note', text: r.error }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: r.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), r.caption), kit.editLink());
  }

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr), eqP = q => R.P.eq(q, '', false);
    const imp = x.T === 'conjoint' ? [el('h3', { class: 'ckh', text: tr('Importance') }), tableEl(el, importanceTable(x, tr))] : [];
    return { words: wordsOf(x, tr, eqP).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, tableOf(x, tr)), ...imp, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(t => el('li', { text: t }))) : null), figure: figure(x, kit) };
  }
  /* how the data were analysed, in one line: the Test row of All the details and of the Report */
  function how(x, tr) {
    if (x.T === 'audps') return relOf(x) ? tr('Area under the progress steps (AUDPS) and curve (AUDPC) of each unit, with the relative AUDPS') : tr('Area under the progress steps (AUDPS) and curve (AUDPC) of each unit, with the standardised AUDPS');
    if (x.T === 'dispersion_effects') return x.pr.method === 'replicated' ? tr('Dispersion effects: the log spread of the repeats of each run, high setting minus low, for each factor')
      : tr("Dispersion effects: Box and Meyer's F* on the residuals of the main-effect model");
    return tr('Conjoint analysis: part-worths by least squares with effects coding, and the importance of each attribute') + (x.pr.respondents ? tr(', one intercept per respondent') : '');
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), { pr, T } = x, rows = [[tr('Test'), how(x, tr)]];
    if (T === 'audps') {
      rows.push([tr('Times'), pr.times.map(v => sig(v, 6)).join(', ') + (x.tu ? ' ' + x.tu : '')], [tr('Duration'), sig(pr.duration, 6) + (x.tu ? ' ' + x.tu : '')],
        [tr('Spacing'), pr.spacing === 'equal' ? tr('equal') : tr('unequal')]);
      if (pr.max) rows.push([tr('Largest possible reading'), sig(pr.max, 6) + x.ut]);
    }
    if (T === 'dispersion_effects') {
      for (const c of x.coding) rows.push([bare(c.name), tr('low {lo}, high {hi}', { lo: lvl(c.low), hi: lvl(c.high) })]);
      if (pr.method === 'box_meyer') rows.push([tr('Location model'), joinNames((pr.location || []).map(t => letterName(x, t)), tr)], [tr('Residual df'), dfTxt(pr.residualDf)]);
    }
    if (T === 'conjoint') {
      rows.push([tr('R²'), sig(pr.rSquared, 4)]);
      if (fin(pr.sigma)) rows.push([tr('Residual SD'), sig(pr.sigma) + x.ut + ' (' + dfTxt(pr.residualDf) + ' df)']);
      if (pr.respondents) rows.push([tr('Respondents in the average importances'), tr('{k} of {n}', { k: pr.respondentsInMean, n: pr.respondents.length })]);
      rows.push([tr('Significance level'), String(x.alpha)]);
    }
    /* Your data: the rows entered (the hand-over's unit.rows), what was analysed, and the unit by its own column's name (Analysed says the count once) */
    const col = x.unit.column ? bare(x.unit.column) : '', resp = T === 'conjoint' && Array.isArray(pr.respondents) && pr.respondents.length;
    const units = T === 'audps' ? trn(x.n, '1 unit', '{n} units') : T === 'dispersion_effects' ? trn(x.n, '1 run', '{n} runs')
      : resp ? tr('{r} from {k}', { r: trn(pr.n, '1 rating', '{n} ratings'), k: trn(pr.respondents.length, '1 respondent', '{n} respondents') }) : trn(pr.n, '1 rating', '{n} ratings');
    const entered = fin(x.unit.rows) ? trn(x.unit.rows, '1 row', '{n} rows') : undefined;
    const data = [el('h3', { text: T === 'audps' ? tr('Areas') : T === 'dispersion_effects' ? tr('Effects') : tr('Part-worths') }), tableEl(el, tableOf(x, tr))]
      .concat(T === 'conjoint' ? [el('h3', { text: tr('Importance') }), tableEl(el, importanceTable(x, tr))] : []);
    return { data, test: [el('h3', { text: tr('Test') }), kv(rows)], entered, analysed: units,
      unit: T === 'dispersion_effects' ? tr('Run') : col || (T === 'audps' ? tr('Unit') : tr('Rating')) };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  const italicP = s => String(s).split(/(\bP)(?=[\s ][=<>])/).map((t, i) => (i % 2 ? { text: t, italic: true } : t)).filter(t => t !== '');
  function ofReport(c, kit) {
    const m = c.measures[0], r = kit.R(c, m), pr = r.primary.result;
    return facts({ measure: m.name, unitShort: m.unit || '', decimals: m.decimals }, pr, c.test, c.alpha || 0.05, r.unit || {}, r.input.groups || []);
  }
  const METHOD = {
    audps: (tr, x) => (relOf(x) ? tr('the area under the progress steps, or stairs (AUDPS), and curve (AUDPC) of each unit, with the relative AUDPS (Simko and Piepho 2012)')
      : tr('the area under the progress steps, or stairs (AUDPS), and curve (AUDPC) of each unit, with the standardised AUDPS (Simko and Piepho 2012)')),
    dispersion_effects: tr => tr('dispersion effects of two-level factors (Box and Meyer 1986; Bartlett and Kendall 1946)'),
    conjoint: tr => tr('rating-based conjoint analysis, part-worths by least squares with effects coding and importance as the range of each attribute’s part-worths (Green and Srinivasan 1990; Orme 2010)'),
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), P = q => R.P.eq(q, '', false);
      const body = wordsOf(x, tr, P).concat(noteLines(x, tr), x.left ? [tr('{k} rows were left out because a value was missing.', { k: x.left })] : []).join(' ');
      const tables = [{ columns: t.head, rows: t.rows }].concat(x.T === 'conjoint' ? [(it => ({ columns: it.head, rows: it.rows }))(importanceTable(x, tr))] : []);
      return { tables, paragraphs: [italicP(R.P.main(body)), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), names = joinNames((x.g.factors || []).map(bare), kit.tr), v = { n: x.n, k: (x.g.factors || []).length, names, m: c.measures[0].name, t: x.time, r: x.g.readings || (x.pr.times || []).length, rows: x.unit.rows || 0 };
      if (x.T === 'audps') return rich('{m} was read {r} times on each of {n} units, at the times in {t}.', v);
      if (x.T === 'dispersion_effects') return rich('{k} factors ({names}) were each set at two levels in {n} runs ({rows} rows), and {m} was measured in each.', v);
      return x.g.respondents ? rich('{rows} ratings of {m} were given by {n} respondents to profiles made of {k} attributes ({names}).', v) : rich('{rows} ratings of {m} were given to profiles made of {k} attributes ({names}).', v);
    },
    usedSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), rows = x.unit.rows || 0;
      return x.left ? tr('{used} of {all} rows had every value and were used; the others are described in the supplementary information.', { used: rows, all: rows + x.left }) : tr('All {n} rows had every value and were used.', { n: rows });
    },
    figure(c, kit) { return { label: kit.tr('Figure 1.'), caption: capOf(ofReport(c, kit), kit.tr) }; },
    unitSentence(c, kit) {
      const { tr } = kit, x = ofReport(c, kit);
      if (x.T === 'audps') return tr('Each unit was one unit of analysis, with one area from all its readings ({n} units).', { n: x.n });
      if (x.T === 'dispersion_effects') return tr('Each run was one unit of analysis ({n} runs); the rows of a run with the same settings are its repeats.', { n: x.n });
      return x.g.respondents ? tr('Each rating was one row of the model, with one intercept for each respondent ({n} respondents).', { n: x.n }) : tr('Each rating was one row of the model ({n} ratings).', { n: x.n });
    },
    groupsUnit(c, kit) { const x = ofReport(c, kit), tr = kit.tr;
      return x.T === 'audps' ? tr('{n} units, {k} readings each.', { n: x.n, k: (x.pr.times || []).length }) : x.T === 'dispersion_effects' ? tr('{k} factors; {n} runs, the run the unit.', { k: x.coding.length, n: x.n })
        : tr('{k} attributes; {r} ratings.', { k: (x.g.factors || []).length, r: x.unit.rows || 0 }); },
    unitWords(c, kit) { const T = c.test; return T === 'audps' ? { one: kit.tr('unit'), many: kit.tr('units') } : T === 'dispersion_effects' ? { one: kit.tr('run'), many: kit.tr('runs') } : { one: kit.tr('rating'), many: kit.tr('ratings') }; },
    question(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), v = { m: R.lowName(bare(c.measures[0].name)), names: joinNames((x.g.factors || []).map(bare), tr) };
      return x.T === 'audps' ? tr('How much {m} built up over time in each unit', v) : x.T === 'dispersion_effects' ? tr('Which of {names} change the spread of {m}', v) : tr('How much each of {names} counts towards {m}', v);
    },
    methodName(c, kit) { return (METHOD[c.test] || (t => nameOf(c.test, t)))(kit.tr, c.test === 'audps' ? ofReport(c, kit) : null); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      const ind = x.T === 'audps' ? tr('{n} units, each read at every time; the units are taken as independent of each other', { n: x.n })
        : x.T === 'dispersion_effects' ? tr('{n} runs, taken as independent of each other', { n: x.n })
          : x.g.respondents ? tr('The ratings of one respondent share that respondent’s intercept; the respondents are taken as independent of each other') : tr('Each rating is taken as independent of the others');
      const shape = x.T === 'audps' ? tr('The areas are sums of the readings, so no shape is assumed')
        : x.T === 'dispersion_effects' ? tr('The effects assume the location model is right; an effect on the mean left out of it can look like an effect on the spread')
          : x.g.respondents ? tr('The P values assume the errors are roughly normal with the same spread for every profile; the pooled P values assume every respondent has the same part-worths')
            : tr('The P values assume the errors are roughly normal with the same spread for every profile');
      return [row(tr('Independence'), ind), row(tr('Shape of the data'), shape)].concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), pr = x.pr;
      if (x.T === 'audps') { const rel = relOf(x), [a, b] = lnRange(x, rel ? 'rAudps' : 'sAudps');
        return [rel ? row(tr('Relative AUDPS'), tr('{a} to {b}: the area as a share of the largest possible area', { a: sig(a, 3), b: sig(b, 3) }))
          : row(tr('Standardised AUDPS'), tr('{a} to {b}{ut}: the area divided by the period, the average reading over it', { a: sig(a), b: sig(b), ut: x.ut }))]; }
      if (x.T === 'dispersion_effects') return effectsOf(x).filter(e => fin(sizeOf(x, e))).map(e => row(letterName(x, e.term), pr.method === 'replicated' ? tr('SD ratio {r}, high over low', { r: sig(e.sdRatio, 3) }) : tr('F*\u00a0=\u00a0{s}', { s: sig(e.fStar, 3) })));
      return [row(tr('R²'), sig(pr.rSquared, 4))].concat((pr.importance || []).map(q => row(tr('Importance of {a}', { a: q.attribute }), sig(q.importance, 3) + '%')));
    },
    draw(inp, pageW, kit) {
      const { tr } = kit, m = inp.plan.measures[0], r = m && inp.results[m.key], pr = r && r.primary && r.primary.result;
      if (!pr || !pr.ok) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      const x = facts({ measure: m.name, unitShort: m.unit || '', decimals: 2 }, pr, r.primary.test, 0.05, r.unit || {}, r.input.groups || []);
      const { C, th } = chartTheme(kit, true), w = Math.min(pageW, 120), h = Math.round(w * 300 / 420 * 10) / 10, fg = C ? figureOf(x, tr, C, th, 420, 300) : null;
      if (!fg || fg.error) return { ok: false, none: true, reason: tr('no figure is drawn for this test') };
      return { ok: true, svg: fg.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `).replace(/ width="420" height="300"/, ''), page: { w, h } };
    },
  };

  R.register({ id: 'pickedcols', tests: TESTS, names: NAMES, fits, runs, view, details, input, perUnit, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);
