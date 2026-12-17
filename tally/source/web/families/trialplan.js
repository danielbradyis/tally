// Layouts of trials of many entries (job stats-g3-s4 phase 2, 10 Dec 2026; rows 3.15 and 3.26 of docs/STATS-PROGRESS.md). A design, not a test:
// the names of the entries are read from a column picked on the "You chose" page; nothing is measured yet. One plot is one unit.
//   alpha_design      a resolvable incomplete-block (alpha) design (Patterson and Williams 1976): v entries in r replicates, each replicate split
//                     into s blocks of k plots (v = k s, k <= s); the alpha(0,1) array when s is prime, else a seeded search. Door alpha_design
//   augmented_design  an augmented design (Federer 1956): 2 or more checks in every block, each new entry once, spread evenly; the order in each
//                     block random. Door augmented_design
// The hand-over (handover.js planRun) reads the sheet; the engine numbers the entries 1 to v (alpha) and the page puts the sheet's names back.
// Seed 1, so the same choices give the same layout. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const V = { input: { kind: 'variables' }, extra: [], report: true };
  const IDS = ['alpha_design', 'augmented_design'];
  const TESTS = Object.fromEntries(IDS.map(id => [id, V]));
  const NAMES = { alpha_design: 'Alpha design layout', augmented_design: 'Augmented design layout' };
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const rec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const sig = (v, k = 3) => { if (!fin(v)) return ''; if (v === 0) return '0'; return String(Number(v.toPrecision(k))).replace('-', '−'); };
  const NUMERIC = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
  const SHOWN = 200;   /* plots on the Result page; Copy runs and the Report have them all */
  const LOW_DF = 10;   /* an augmented design's error df below this is said (decision 27): Mead (1988, The Design of Experiments), about 10 to 20 error df */
  /* block sizes that split v entries into equal blocks: k divides v, 2 <= k <= v / k (engine alpha.mjs), k <= 100 */
  const sizesOf = v => { const out = []; for (let k = 2; k <= 100 && k * k <= v; k++) if (v % k === 0) out.push(k); return out; };
  /* the default block size: the largest that fits, nearest the square root (a square lattice when v is a square) */
  const sizeFor = (v, asked) => { const s = sizesOf(v); return s.includes(asked) ? asked : s.length ? s[s.length - 1] : null; };
  const nextV = v => { for (let w = v + 1; w <= 5000; w++) if (sizesOf(w).length) return w; return null; };
  const intOr = (x, lo, hi) => (Number.isInteger(x) && x >= lo && x <= hi ? x : null);
  /* the engine's refusals, under the page's own code */
  const call1 = async (call, A, id, input) => { const r = Object.assign(await call(A, id, input, {}), { test: id }); const q = r.result;
    if (q && q.ok === false && !String(q.reason || '').startsWith('plan_')) r.result = Object.assign({}, q, { reason: 'plan_layout', engineReason: q.reason });
    return r; };

  /* ---------------- the engine ---------------- */
  async function runs(A, id, input, options, unit, call) {
    const primary = id === 'alpha_design' ? await call1(call, A, id, { v: input.entries.length, k: input.k, r: input.r, seed: 1, randomise: true })
      : await call1(call, A, id, { checks: input.checks, entries: input.entries, blocks: input.blocks, seed: 1 });
    return { primary, robustness: [], power: null, means: [] };
  }
  const fits = (id, input) => (rec(input) && Array.isArray(input.entries) ? null : 'test_not_in_adapter');
  /* a layout keeps no values */
  const input = () => ({ groups: [{ name: '', values: [] }], missing: [{ name: '', count: 0 }] });
  const plans = c => (c.factors === 'one' || !c.factors) && (!c.summary || c.summary === 'mean') && !c.slope && !c.start && !c.sexWithin && !c.log && !c.reps && !c.period && !c.mixed && !c.family;
  const named = (id, c) => [String((c && c.name) || '')];
  const nameOf = (id, tr) => (NAMES[id] ? tr(NAMES[id]) : '');
  const planWords = (id, o, tr) => nameOf(id, tr);
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, o, tr) => ({ level: tr('A layout of plots, no test'), comparisons: tr('The layout') });
  const ASKS = ['plan_entries_missing', 'plan_checks_missing', 'plan_columns_repeat', 'plan_too_few_entries', 'plan_too_many_entries', 'plan_no_block_size', 'plan_too_few_checks',
    'plan_too_many_checks', 'plan_check_is_entry', 'plan_name_too_long', 'plan_blocks_missing', 'plan_blocks_bad'];
  const asks = code => ASKS.includes(code);
  const plannedAs = (an, pr) => !!pr && pr.ok === true && !!an && pr.analysis === an.id;

  /* ---------------- the datasheet ---------------- */
  const choiceOf = a => (a && a.flow && a.flow.choice) || {};
  /* the names in a column as the hand-over reads them (handover.js planRun): rows marked left out skipped, blanks skipped, each name once in sheet order */
  function gather({ t, X, a, labels, picks, test }, { tr }) {
    /* each cell as the hand-over reads it: NFC, spaces collapsed, NA, N/A, #N/A, NaN, - and . blank (handover.js norm, MISSING_TEXT) */
    const id = test, c = Object.assign({}, choiceOf(a), picks || {}), cell = (j, r) => { const v = String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).normalize('NFC').trim().replace(/\s+/g, ' '); return /^(na|n\/a|#n\/a|nan|-|\.)$/i.test(v) ? '' : v; };
    const nm = j => String(t.cols[j].name == null ? '' : t.cols[j].name).trim(), cand = t.cols.map((_, j) => j).filter(j => nm(j) && t.cols[j].cells.slice(0, t.rows).some(v => String(v == null ? '' : v).trim()));
    const at = n => (typeof n === 'string' ? cand.find(j => nm(j) === n.trim()) : undefined), je = at(c.designEntries), jc = id === 'augmented_design' ? at(c.designChecks) : undefined;
    /* each name once, a Set beside the list; collecting stops at 5,001 names, so the 5,000 cap is said early (fix round 1, finding 2) */
    const read = [je, jc].filter(j => j !== undefined), rows = [], names = j => { const out = [], seen = new Set();
      for (let r = 0; r < t.rows && out.length <= 5000; r++) { const v = cell(j, r), mk = X.mark(t, r, j); if (v && !(mk && (mk.kind === 'out' || mk.kind === 'died')) && !seen.has(v)) { seen.add(v); out.push(v); } } return out; };
    for (let r = 0; r < t.rows; r++) {
      if (!read.length || read.every(j => !cell(j, r))) continue;
      const mk = read.map(j => X.mark(t, r, j)).find(Boolean);
      rows.push({ row: r, id: String(r + 1), group: '', value: '1', holder: '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    return { sheet: { cols: t.cols.map(q => ({ name: q.name, cells: q.cells.slice(0, t.rows) })), labels }, rows, order: [], measure: '', unit: '', unitShort: '', groupCol: '', measureCol: '',
      decimals: 0, others: [], holder: '', columns: cand.map(nm), entriesCol: je === undefined ? '' : nm(je), checksCol: jc === undefined ? '' : nm(jc),
      entries: je === undefined ? [] : names(je), checks: jc === undefined ? [] : names(jc), k: c.designBlockSize, r: c.designReplicates, blocks: c.designBlockCount };
  }

  /* ---------------- the "You chose" page ---------------- */
  /* the problems of what is picked, each tied to its field: [[field key ('' for the whole), words]]; none before a column is picked */
  function problems(d, id, tr) {
    const out = [], v = d.entries.length;
    if (!d.entriesCol) return out;
    const long = xs => xs.find(n => n.length > 100);
    if (id === 'alpha_design') {
      if (v < 4) out.push(['entries', tr('An alpha design needs at least 4 entries; {c} has {v}.', { c: d.entriesCol, v })]);
      else if (v > 5000) out.push(['entries', tr('An alpha design takes at most 5,000 entries; {c} has more than 5,000.', { c: d.entriesCol })]);
      else if (!sizesOf(v).length) { const w = nextV(v); out.push(['entries', w ? tr('{v} entries cannot be split into equal blocks of 2 or more plots; {w} entries can, so add entries, such as extra checks, to reach it.', { v, w })
        : tr('{v} entries cannot be split into equal blocks of 2 or more plots.', { v })]); }
      return out;
    }
    if (!d.checksCol) return out;
    const c = d.checks.length;
    if (d.checksCol === d.entriesCol) { out.push(['', tr('Choose different columns for the new entries and the checks.')]); return out; }
    if (c < 2) out.push(['checks', tr('An augmented design needs at least 2 checks, so the error can be measured; {c} has {n}.', { c: d.checksCol, n: c })]);
    if (c > 50) out.push(['checks', tr('An augmented design takes at most 50 checks; {c} has {n}.', { c: d.checksCol, n: c })]);
    if (v > 5000) out.push(['entries', tr('An augmented design takes at most 5,000 new entries; {c} has more than 5,000.', { c: d.entriesCol })]);
    const both = d.checks.find(n => d.entries.includes(n));
    if (both) out.push(['', tr('{n} is both a check and a new entry.', { n: both })]);
    if (long(d.entries)) out.push(['entries', tr('A name in {c} is longer than 100 characters.', { c: d.entriesCol })]);
    if (long(d.checks)) out.push(['checks', tr('A name in {c} is longer than 100 characters.', { c: d.checksCol })]);
    const b = d.blocks;
    if (b !== undefined && b !== null && b !== '') {
      if (intOr(b, 2, 200) === null) out.push(['blocks', tr('The number of blocks must be a whole number from 2 to 200.')]);
      else if (b > v) out.push(['blocks', tr('There are more blocks than new entries ({v}); choose {v} blocks or fewer.', { v })]);
    }
    return out;
  }
  const rowId = (key, t) => { let h = 5381; for (const ch of key + '|' + t) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return 'tp-chk-' + h.toString(36); };
  function screen(d, an, { tr, el }) {
    const id = an && an.id, bad = problems(d, id, tr).map(([n, t]) => [n, t, rowId(n, t)]), v = d.entries.length;
    const errKey = key => { const b = bad.find(q => q[0] === key) || (key && bad.find(q => !q[0])); return b ? b[2] : null; };
    let save = () => {};
    const select = (field, label, opts, now, key, num) => el('label', { class: 'doeo' }, el('span', { text: label }), ' ',
      el('select', { 'aria-label': label, 'data-field': field, 'aria-invalid': key && errKey(key) ? 'true' : null, 'aria-describedby': key ? errKey(key) : null,
        onchange: e => { const x = e.currentTarget.value; save({ [field]: x === '' ? null : num ? Number(x) : x }); } },
        opts.map(([val, t]) => el('option', { value: String(val), text: t, selected: String(val) === String(now == null ? '' : now) ? true : null }))));
    const cols = (field, label, now, key) => select(field, label, [['', tr('Choose a column')]].concat(d.columns.map(n => [n, n])), now, key);
    const k = id === 'alpha_design' ? sizeFor(v, d.k) : null, r = intOr(d.r, 2, 10) || 2, s = k ? v / k : 0;
    const more = sv => { save = sv;
      if (id === 'alpha_design') return el('div', { 'data-design': 'trialplan' }, cols('designEntries', tr('Entries'), d.entriesCol, 'entries'),
        k ? select('designBlockSize', tr('Plots in each block'), sizesOf(v).map(q => [q, tr('{k} ({s} blocks in each replicate)', { k: q, s: v / q })]), k, null, true) : null,
        select('designReplicates', tr('Replicates'), [2, 3, 4, 5, 6, 7, 8, 9, 10].map(q => [q, String(q)]), r, null, true));
      const bErr = errKey('blocks');
      return el('div', { 'data-design': 'trialplan' }, cols('designEntries', tr('New entries'), d.entriesCol, 'entries'), cols('designChecks', tr('Checks'), d.checksCol, 'checks'),
        el('label', { class: 'doeo' }, el('span', { text: tr('Blocks') }), ' ', el('input', { type: 'number', min: '2', max: '200', step: '1', inputmode: 'numeric', 'data-field': 'designBlockCount', 'aria-label': tr('Blocks'),
          value: d.blocks === undefined || d.blocks === null ? '' : String(d.blocks), 'aria-invalid': bErr ? 'true' : null, 'aria-describedby': bErr,
          onchange: e => { const x = e.currentTarget.value.trim(), n = Number(x); save({ designBlockCount: x === '' || !Number.isFinite(n) ? null : Math.round(n) }); } })));
    };
    const blocksSet = intOr(d.blocks, 2, 200) !== null;
    const ready = id === 'alpha_design' ? !!d.entriesCol && !!k : !!d.entriesCol && !!d.checksCol && blocksSet;
    const okLine = id === 'alpha_design' ? (k ? tr('{v} entries: {r} replicates of {s} blocks of {k} plots ({n} plots)', { v, r, s, k, n: v * r }) : '')
      : tr('{c} checks in every block and {v} new entries once each', { c: d.checks.length, v });
    const heads = id === 'alpha_design' ? [tr('Entries')] : [tr('New entries'), tr('Checks')], cells = id === 'alpha_design' ? [String(v)] : [String(v), String(d.checks.length)];
    return { card: nameOf(id, tr), title: nameOf(id, tr), heads, cells, more, ready,
      checks: ready && !bad.length ? [[true, okLine]] : bad.map(b => [false, b[1], b[2]]) };
  }

  /* ---------------- the facts of a layout ---------------- */
  function read(p) { const Rs = p.result; return facts(Rs.primary.result, Rs.primary.test, (Rs.handover && Rs.handover.unit) || {}); }
  function facts(pr, T, unit) {
    const g = (unit && unit.design) || {}, entries = Array.isArray(g.entries) ? g.entries : [];
    return { pr, T, g, entries, checks: Array.isArray(g.checks) ? g.checks : [], ecol: g.entriesCol || '', ccol: g.checksCol || '', plots: Array.isArray(pr.plots) ? pr.plots.length : 0, rows: unit && fin(unit.rows) ? unit.rows : 0 };
  }
  /* the layout as a table, each entry by its own name: the engine numbers the entries of an alpha design 1 to v, in the sheet's order */
  function tableOf(x, tr) {
    const ps = Array.isArray(x.pr.plots) ? x.pr.plots : [];
    if (x.T === 'alpha_design') return { head: [tr('Replicate'), tr('Block'), tr('Plot'), x.ecol || tr('Entry')], rows: ps.map(q => [String(q.replicate), String(q.block), String(q.plot), String(x.entries[q.treatment - 1] == null ? q.treatment : x.entries[q.treatment - 1])]) };
    return { head: [tr('Block'), tr('Plot'), tr('Entry'), tr('Type')], rows: ps.map(q => [String(q.block), String(q.plot), String(q.treatment), q.check ? tr('Check') : tr('New entry')]) };
  }
  function noteLines(x, tr) {
    const out = [], { pr } = x;
    if (x.T === 'alpha_design') {
      if (pr.method === 'search' && pr.maxConcurrence > 1 && pr.r * (pr.k - 1) <= pr.v - 1) out.push(tr('No layout was found in which every pair of entries shares a block at most once; in the best one found, some pairs share a block {m} times.', { m: pr.maxConcurrence }));
      if (!fin(pr.efficiencyFactor)) out.push(tr('The efficiency factor is worked out for 600 entries or fewer.'));
    } else if (fin(pr.errorDf) && pr.errorDf < LOW_DF) out.push(tr('The error will have {df} degrees of freedom, fewer than {m}, so comparisons will be imprecise; more checks or more blocks add degrees of freedom.', { df: pr.errorDf, m: LOW_DF }));
    return out;
  }
  function wordsOf(x, tr) {
    const { pr } = x;
    if (x.T === 'alpha_design') {
      const lead = tr('{n} plots: {v} entries in {r} replicates, each split into {s} blocks of {k} plots', { n: x.plots, v: pr.v, r: pr.r, s: pr.s, k: pr.k });
      const meet = pr.maxConcurrence <= 1 ? tr('each pair of entries shares a block at most once') : tr('each pair of entries shares a block at most {m} times', { m: pr.maxConcurrence });
      return [fin(pr.efficiencyFactor) ? R.sciLine(lead, tr('efficiency factor {e} (closer to 1 is better); {meet}', { e: sig(pr.efficiencyFactor), meet })) : R.sciLine(lead, meet)];
    }
    const sz = pr.blockSizes || [], lo = Math.min(...sz), hi = Math.max(...sz);
    const lead = tr('{n} plots in {b} blocks: the {c} checks in every block and {e} new entries once each', { n: x.plots, b: pr.blocks, c: pr.checks.length, e: pr.entries });
    return [R.sciLine(lead, (lo === hi ? tr('{a} plots in each block', { a: lo }) : tr('{a} to {b} plots in each block', { a: lo, b: hi })) + '; ' + tr('{df} degrees of freedom for the error', { df: pr.errorDf }))];
  }
  const tableEl = (el, t) => el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el(i ? 'td' : 'th', { text: c }))))));

  /* ---------------- the Result page ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = read(p), ck = noteLines(x, tr), t = tableOf(x, tr), cut = t.rows.length > SHOWN;
    const shown = cut ? { head: t.head, rows: t.rows.slice(0, SHOWN) } : t;
    const text = R.of('d_optimal_design').runsText(t);   /* the guarded copy text (families/mixture.js: tabs and line breaks removed, formulas made text) */
    /* what to do with the layout, in one line, and its plots to copy as tab-separated text (as the optimal design, families/mixture.js) */
    const use = el('div', { class: 'runuse' }, el('p', { text: tr('Lay out the plots as listed, in this order within each block, then enter the results in the datasheet.') }),
      el('button', { type: 'button', class: 'btn', 'data-copy-runs': '', text: tr('Copy runs'), onclick: e => copy(e.currentTarget, text, kit) }), el('span', { role: 'status', class: 'copied' }));
    return { words: wordsOf(x, tr).map(w => R.P.main(w)), table: el('div', {}, tableEl(el, shown), cut ? el('p', { text: tr('The first {m} of {n} plots; Copy runs copies them all.', { m: SHOWN, n: t.rows.length }) }) : null, use,
      ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(s => el('li', { text: s }))) : null), figure: null };
  }
  async function copy(btn, text, { tr, root: W }) {
    const st = btn.parentNode && btn.parentNode.querySelector('[role="status"]'), say = s => { if (st) st.textContent = s; };
    try { await W.navigator.clipboard.writeText(text); say(tr('Copied.')); return; } catch { /* no clipboard permission: a hidden text box instead */ }
    try { const d = W.document, ta = d.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; d.body.append(ta); ta.select(); const ok = d.execCommand('copy'); ta.remove(); say(ok ? tr('Copied.') : tr('Copying is not allowed here.')); }
    catch { say(tr('Copying is not allowed here.')); }
  }
  function how(x, tr) {
    if (x.T === 'alpha_design') return x.pr.method === 'alpha_0_1' ? tr('Alpha design from the alpha(0,1) array, randomised') : tr('Alpha design from a searched array, randomised');
    return tr('Augmented design, the checks in every block, randomised within blocks');
  }
  function details(p, kit) {
    const { el, tr, trn, kv } = kit, x = read(p), { pr } = x, rows = [[tr('Test'), how(x, tr)]];
    if (x.T === 'alpha_design') {
      rows.push([tr('Entries'), tr('{v}, from {c}', { v: pr.v, c: x.ecol })], [tr('Design'), tr('{r} replicates, {s} blocks of {k} plots in each', { r: pr.r, s: pr.s, k: pr.k })]);
      if (fin(pr.efficiencyFactor)) rows.push([tr('Efficiency factor (closer to 1 is better)'), sig(pr.efficiencyFactor, 4)]);
      rows.push([tr('Pairs of entries by blocks shared'), Object.keys(pr.concurrences || {}).map(c => tr('{n} pairs share {c}', { n: pr.concurrences[c], c })).join('; ')]);
    } else {
      rows.push([tr('New entries'), tr('{v}, from {c}', { v: pr.entries, c: x.ecol })], [tr('Checks'), x.checks.join(', ') + ' (' + x.ccol + ')'], [tr('Blocks'), String(pr.blocks)], [tr('Error degrees of freedom'), String(pr.errorDf)]);
    }
    rows.push([tr('Seed'), String(pr.seed)]);
    const units = trn(x.plots, '1 plot', '{n} plots');
    rows.push([tr('Units counted'), units]);
    return { data: [el('h3', { text: tr('Layout') }), tableEl(el, tableOf(x, tr))], test: [el('h3', { text: tr('Test') }), kv(rows)],
      entered: trn(x.rows, '1 row', '{n} rows'), enteredLabel: tr('Names read'), analysed: units, unit: tr('Plot') };
  }

  /* ---------------- the report (families/registry.js reportDoc) ---------------- */
  function ofReport(c, kit) { const m = c.measures[0], r = kit.R(c, m); return facts(r.primary.result, c.test, r.unit || {}); }
  const METHOD = {
    alpha_design: () => 'resolvable incomplete-block (alpha) design (Patterson and Williams 1976)',
    augmented_design: () => 'augmented design (Federer 1956; Federer and Raghavarao 1975)',
  };
  const reportDoc = {
    results(c, kit) {
      const { tr } = kit, x = ofReport(c, kit), t = tableOf(x, tr), body = wordsOf(x, tr).concat(noteLines(x, tr)).join(' ');
      return { tables: [{ columns: t.head, rows: t.rows }], paragraphs: [R.P.main(body), tr('How the test was chosen, the checks and the methods are in the supplementary information.')], screenOnly: [1] };
    },
    methodsFirst(c, kit) {
      const { rich } = kit, x = ofReport(c, kit), pr = x.pr;
      if (x.T === 'alpha_design') return rich('A layout was made for {v} entries ({t}): {r} replicates, each split into {s} blocks of {k} plots ({n} plots).', { v: pr.v, t: x.ecol, r: pr.r, s: pr.s, k: pr.k, n: x.plots });
      return rich('A layout was made for {e} new entries ({t}) and {c} checks ({cc}) in {b} blocks ({n} plots).', { e: pr.entries, t: x.ecol, c: x.checks.length, cc: x.ccol, b: pr.blocks, n: x.plots });
    },
    usedSentence() { return ''; },
    figure() { return null; },
    unitSentence(c, kit) { const x = ofReport(c, kit); return kit.tr('Each plot of the layout holds one entry ({n} plots).', { n: x.plots }); },
    groupsUnit(c, kit) { const x = ofReport(c, kit); return x.T === 'alpha_design' ? kit.tr('{v} entries; {n} plots in the layout.', { v: x.pr.v, n: x.plots }) : kit.tr('{e} new entries and {c} checks; {n} plots in the layout.', { e: x.pr.entries, c: x.checks.length, n: x.plots }); },
    unitWords(c, kit) { return { one: kit.tr('plot'), many: kit.tr('plots') }; },
    question(c, kit) { const x = ofReport(c, kit); return x.T === 'alpha_design' ? kit.tr('How to lay out {v} entries in small blocks within each replicate', { v: x.pr.v }) : kit.tr('How to lay out {e} new entries with {c} checks', { e: x.pr.entries, c: x.checks.length }); },
    methodName(c, kit) { return kit.tr(METHOD[c.test] ? METHOD[c.test]() : nameOf(c.test, kit.tr)); },
    testRow(c, kit) { return how(ofReport(c, kit), kit.tr); },
    /* a layout is not an analysis of a measurement: its own Methods sentence (report-writer.js testLine) */
    methodSentence(c, kit, version) {
      const v = { m: kit.tr(METHOD[c.test]()), t: version };
      return version ? kit.tr('The layout was made as a {m} in Tally {t}, randomised with seed 1.', v) : kit.tr('The layout was made as a {m} in Tally, randomised with seed 1.', v);
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), notes = noteLines(x, tr);
      return [row(tr('Randomisation'), x.T === 'alpha_design' ? tr('Entries, blocks within each replicate and plots within each block in random order, seed 1') : tr('New entries to blocks and plots within each block in random order, seed 1'))]
        .concat(notes.length ? [row(tr('Notes'), notes.join(' '))] : []);
    },
    missingLine(c, kit) { const x = ofReport(c, kit); return kit.tr('None: a layout reads only the names of the entries ({n} rows)', { n: x.rows }); },
    effectRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit), pr = x.pr;
      if (x.T === 'alpha_design') return fin(pr.efficiencyFactor) ? [row(tr('Efficiency factor'), tr('{v}: how precisely entries are compared, against a layout with every entry in every block; closer to 1 is better', { v: sig(pr.efficiencyFactor, 4) }))] : [];
      return [row(tr('Error degrees of freedom'), tr('{v}: (checks − 1) × (blocks − 1); more give more precise comparisons', { v: pr.errorDf }))];
    },
    draw(inp, pageW, kit) { return { ok: false, none: true, reason: kit.tr('no figure is drawn for this test') }; },
  };

  R.register({ id: 'trialplan', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, planWords, planCompares, planCount, plannedAs, asks, gather, screen, reportDoc, noteLines, tableOf, wordsOf, facts, problems, listOnly: true });
})(typeof window !== 'undefined' ? window : globalThis);
