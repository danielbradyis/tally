/* Tally session tester: the result the tester shows comes from the statistics engine (tally/engine/results/index.mjs),
   19 November 2026. The page packs the engine into one script (engine-pack.mjs) and sets window.TallyEngineA once it has
   loaded; in Node a test sets globalThis.TallyEngineA from `await load()`. This file turns the tester's dataset into the
   input each engine function takes (input()), and the result object into the numbered lines the tester shows (lines()).
   The units are made exactly as analyse.js makes them (its prepare, units and pairedValues): one value per experimental
   unit; with holders, one per holder (the vial is the unit, faults.md L31 and L42). The effect is the side named second
   minus the side named first, as analyse.js.
   A design this file does not map yet keeps analyse.js's own lines, marked plainly as not from the engine.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function () {
  'use strict';
  const G = typeof window !== 'undefined' ? window : globalThis;
  const col = (d, name) => d.columns.indexOf(name);
  // A log id whose values analyse.js has already put on the log scale (one rate per subject from log readings) runs the
  // raw-scale function on them: the effect is then a difference of log rates.
  const RAW_OF = { logwelch: 'welch', logwelchanova: 'welchanova', logtwoway: 'twoway', logpairedt: 'pairedt', logxover: 'xover', logrmanova: 'rmanova' };
  const GROUPS = ['welch', 'logwelch', 'mannwhitney', 'welchanova', 'logwelchanova', 'kruskal', 'student', 'anova', 'fisher', 'chisq'];
  const PAIRED = ['pairedt', 'logpairedt', 'wilcoxon', 'friedman', 'rmanova', 'logrmanova', 'cochranq', 'mcnemar'];
  const XOVER = ['xover', 'logxover', 'xoverrank', 'mainlandgart'];
  const THREE = ['nbthreeway', 'ordinal3', 'logit3', 'logit2', 'cox3'];
  // A yes or no as the engine takes it (chooser audits A F2 and B5, 19 November 2026): 1 or 0; a blank is missing
  // (null), never "no"; any other value (a category, a typing slip) is undefined, and the analysis is refused with the
  // value named, never read as "no".
  const YES = ['yes', 1, true, '1'], NO = ['no', 0, false, '0'];
  const blank = v => v == null || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
  const yn = v => (blank(v) ? null : YES.includes(v) ? 1 : NO.includes(v) ? 0 : undefined);
  // rows with a blank in any of the columns cs are left out; a value that is not yes or no refuses: { rows, lost } or { why }
  function ynRows(rows, cs, what) {
    for (const q of rows) for (const c of cs) if (yn(q[c]) === undefined) return { why: `${what}: the value "${String(q[c]).slice(0, 40)}" is neither yes nor no, so it is not read as either` };
    const kept = rows.filter(q => cs.every(c => yn(q[c]) !== null));
    return { rows: kept, lost: rows.length - kept.length };
  }
  // A count, score or time as the engine takes it (guard 6, 19 November 2026; the rule of guard 3, pipeline/tally-v1/
  // QUESTIONS.md): a number; a blank is missing (null), never 0; any other text is undefined, and the analysis is refused
  // with the value named, never read as 0 or as not a number.
  const NUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
  const numOf = v => (blank(v) ? null : typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : typeof v === 'string' && NUM.test(v) ? Number(v) : undefined);
  // rows with a blank in any of the columns cs are left out (or, with refuse, the analysis is refused: a blank survival
  // time is not censoring, guard 3); a value that is not a number refuses: { rows, lost } or { why }
  function numRows(rows, cs, what, refuse) {
    for (const q of rows) for (const c of cs) if (numOf(q[c]) === undefined) return { why: `${what}: the value "${String(q[c]).slice(0, 40)}" is not a number, so it is not read as one` };
    const kept = rows.filter(q => cs.every(c => numOf(q[c]) !== null));
    if (refuse && kept.length < rows.length) return { why: `${what}: ${rows.length - kept.length} blank; a missing time is not censoring and is never read as 0, so fill them in, or leave those ones out of the file and say so` };
    return { rows: kept, lost: rows.length - kept.length };
  }
  const no = why => ({ ok: false, why });

  /* The engine input for a tester choice: { ok, id, input, options, notes } or { ok: false, why } when this design is
     not mapped. d is the dataset as analyse.run receives it. */
  function input(d0, sides, ch, f2) {
    const An = G.TrialAnalyse;
    if (!ch || !ch.id) return no('no test was chosen');
    if (ch.describe || ch.family) return no('a description or a family of results');
    let id = ch.id, d = d0, notes = [];
    const blocks = (ch.blocks || []).map(b => b.col), covBlocks = (ch.blocks || []).filter(b => b.covariate).map(b => b.col);
    if (id === 'catslope') {
      // tester wiring 4b part 2: a category read at several times (d.times: { col, t }), one engine row per reading; a blank
      // reading is left out and counted; with shared holders the holder is the cluster and each subject is given inside it
      const si0 = col(d, 'side'), ii = col(d, 'id'), hi = ch.cluster ? col(d, ch.unitCol || 'holder') : -1;
      if (si0 < 0 || ii < 0 || (ch.cluster && hi < 0)) return no('a category over time without its side, id or holder columns');
      const blankId = q => q[ii] == null || String(q[ii]).trim() === '' || (ch.cluster && (q[hi] == null || String(q[hi]).trim() === ''));
      if (d.rows.some(q => sides.includes(q[si0]) && blankId(q))) return { ok: true, id, refused: 'a row has no id' + (ch.cluster ? ' or no holder' : ''), notes };
      const ts = (d.times || []).map(x => ({ i: col(d, x.col), t: x.t == null || String(x.t).trim() === '' ? NaN : Number(x.t), c: x.col })).filter(x => x.i >= 0);
      const bt = ts.find(x => !Number.isFinite(x.t));
      if (bt) return { ok: true, id, refused: `the readings in ${bt.c} have no time, or one that is not a number`, notes };
      if (ts.length < 2) return { ok: true, id, refused: 'a category over time needs readings at two or more times, and the dataset has fewer', notes };
      const data = { group: [], time: [], subject: [], outcome: [], ...(ch.cluster ? { holder: [] } : {}) };
      let lost = 0;
      d.rows.filter(q => sides.includes(q[si0])).forEach(q => ts.forEach(x => {
        const v = q[x.i]; if (v == null || String(v).trim() === '') { lost++; return; }
        data.group.push(q[si0]); data.time.push(x.t); data.subject.push(String(q[ii])); data.outcome.push(String(v));
        if (ch.cluster) data.holder.push(String(q[hi]));
      }));
      if (lost) notes.push(['readings left out: blank', lost]);
      notes.push(['readings at times', ts.map(x => x.t)]);
      return { ok: true, id, input: data, options: { group: 'group', time: 'time', subject: 'subject', outcome: 'outcome', control: sides[0], ...(ch.cluster ? { holder: 'holder' } : {}) }, notes };
    }
    if (ch.reps || ch.slope) {
      // analyse.js's prepare, without the log transform where the engine takes logs itself
      const P = An.prepare(d0, sides, ch); if (!P.ok) return { ok: true, id, refusedBefore: P.message };
      d = P.d; notes = P.lines;
      if (ch.slope && ch.log) { if (!RAW_OF[id]) return no('rates of log readings for this test'); id = RAW_OF[id]; notes.push(['the rates are of the natural-log readings, so the effect is a difference of log rates', 'scale note']); }
    }
    const si = col(d, 'side');
    if (GROUPS.includes(id)) {
      if (blocks.length || ch.start) return no('allowing for something with this test');
      const U = An.units(d, sides, ch);
      return { ok: true, id, input: sides.map((s, i) => ({ name: s, values: U[i].map(o => o.y) })), options: {}, notes };
    }
    if (id === 'twoway' || id === 'logtwoway') {
      // with sex as the second question and each sex its own spread, analyse.js runs its by-sex model (twowayBySex), which
      // the engine's ordinary least squares does not match (science review round 1): that design keeps analyse.js
      // engine wiring 3: sex as the second question with each sex its own spread is the engine's twowayvar (generalised
      // least squares, a residual spread for each sex: analyse.js's by-sex model is its saturated 2 x 2 case); the start
      // value with nothing else allowed for is ancova2. The start value with each sex its own spread stays with analyse.js.
      const spread = !!ch.sexSpread && f2 === 'sex';
      if (!f2 || covBlocks.length || blocks.length > 1 || ch.sexWithin || (ch.start && (blocks.length || spread)) || (spread && blocks.length)) return no('this two-way design');
      const U = An.units(d, sides, ch, f2);
      if (U.some(g => g.some(o => o.mixed))) return no('a holder holding both levels of the second question');
      const lv = o => String(o.lv != null ? o.lv : o.row[col(d, f2)]), lg = id === 'logtwoway';
      // science review (wiring 3): with holders, analyse.js takes each holder's mean of the logs (the log of its geometric
      // mean), while the engine would log the holder's plain mean; until the input carries the logged means, that case
      // keeps analyse.js (logtwoway, logtwowayvar and logancova2 alike)
      if (lg && ch.summary) return no('log values with one value per holder');
      if (ch.start) {
        const data = { y: [], group: [], by: [], x: [] };
        U.forEach((g, i) => g.forEach(o => { data.y.push(o.y); data.group.push(sides[i]); data.by.push(lv(o)); data.x.push(o.x); }));
        return { ok: true, id: lg ? 'logancova2' : 'ancova2', input: data, options: { response: 'y', group: 'group', by: 'by', covariate: 'x', control: sides[0] }, notes };
      }
      if (spread) {
        const data = { response: [], factor: [], by: [] };
        U.forEach((g, i) => g.forEach(o => { data.response.push(o.y); data.factor.push(sides[i]); data.by.push(lv(o)); }));
        return { ok: true, id: lg ? 'logtwowayvar' : 'twowayvar', input: data, options: { response: 'response', factor: 'factor', by: 'by', control: sides[0] }, notes };
      }
      const data = { response: [], factor: [], by: [] }; if (blocks.length) data.block = [];
      U.forEach((g, i) => g.forEach(o => { data.response.push(o.y); data.factor.push(sides[i]); data.by.push(String(o.lv != null ? o.lv : o.row[col(d, f2)])); if (blocks.length) data.block.push(String(o.b[blocks[0]])); }));
      return { ok: true, id, input: data, options: { response: 'response', factor: 'factor', by: 'by', control: sides[0], ...(blocks.length ? { block: 'block' } : {}) }, notes };
    }
    if (PAIRED.includes(id)) {
      if (blocks.length) return no('allowing for something in a paired design');
      if ((id === 'cochranq' || id === 'mcnemar') && ch.summary) return no('shares per holder with this test');
      const { m } = An.pairedValues(d, sides, ch);
      return { ok: true, id, input: sides.map((s, j) => ({ name: s, values: m.map(rw => rw[j]) })), options: {}, notes };
    }
    if (id === 'crossover3') {
      const oi = col(d, 'order'), cs = sides.map(s => col(d, s));
      if (oi < 0) return no('a crossover without its order column');
      if (ch.summary) { // tester wiring 4a: one value per holder and period (analyse.js turnRows), the holder as the one
        const R = An.turnRows(d, sides, ch);
        return { ok: true, id, input: sides.map((s, c) => ({ name: s, values: R.map(o => o.y[c]) })), options: { order: R.map(o => o.order) }, notes: notes.concat([['one value per holder under each condition (' + ch.summary + '), holders', R.length]]) };
      }
      const rows = d.rows.filter(q => { const o = String(q[oi]).split(', ').map(s => sides.indexOf(s)); return o.length === sides.length && o.every(k => k >= 0) && new Set(o).size === sides.length; });
      return { ok: true, id, input: sides.map((s, c) => ({ name: s, values: rows.map(q => q[cs[c]]) })), options: { order: rows.map(q => String(q[oi]).split(', ').map(s => sides.indexOf(s))) }, notes };
    }
    if (XOVER.includes(id)) {
      const fi = col(d, 'first'), cs = sides.map(s => col(d, s));
      if (fi < 0 || sides.length !== 2) return no('a crossover without its order column');
      let rows = d.rows.filter(q => q[fi] === sides[0] || q[fi] === sides[1]);
      if (rows.length < d.rows.length) notes.push(['subjects left out: which came first is not one of the two', d.rows.length - rows.length]);
      if (id === 'mainlandgart') {
        // as analyse.js: a subject without a yes or no in both periods is left out and counted
        const Y = ynRows(rows, cs, 'a yes or no in turn'); if (Y.why) return { ok: true, id, refused: Y.why, notes };
        if (Y.lost) notes.push(['subjects left out for want of an answer', Y.lost]);
        rows = Y.rows;
      }
      const v = id === 'mainlandgart' ? yn : x => x;
      return { ok: true, id, input: sides.map((s, c) => ({ name: s, values: rows.map(q => v(q[cs[c]])) })), options: { first: rows.map(q => (q[fi] === sides[1] ? 1 : 0)) }, notes };
    }
    const ix = blocks.map(c => col(d, c)), keyR = r => ix.map(i => r[i]).join(' | ');
    if (id === 'gcmh' && ch.inTurn) { // tester wiring 4a: each one a stratum, one value under each condition
      const cs = sides.map(s => col(d, s)); if (cs.some(c => c < 0)) return no('conditions in turn without their columns');
      return { ok: true, id, input: d.rows.map(q => ({ groups: sides.map((s, c) => ({ name: s, values: [q[cs[c]]] })) })), options: {}, notes };
    }
    if (id === 'clusteredcat' && ch.inTurn) { // tester wiring 4a: one row per one and period, from the wide rows of each one
      const hi = col(d, ch.unitCol || 'holder'), oi = col(d, 'order'), fi = col(d, 'first'), cs = sides.map(s => col(d, s));
      if (hi < 0 || (oi < 0 && fi < 0) || cs.some(c => c < 0)) return no('a category in turn without its holder, order or condition columns');
      const data = { group: [], holder: [], outcome: [], period: [] };
      d.rows.forEach(q => {
        const ord = oi >= 0 ? String(q[oi]).split(', ') : sides.length === 2 && sides.includes(q[fi]) ? [q[fi], sides.find(s => s !== q[fi])] : [];
        ord.forEach((s, p) => { const c = sides.indexOf(s); if (c < 0) return; data.group.push(s); data.holder.push(String(q[hi])); data.outcome.push(String(q[cs[c]])); data.period.push(String(p + 1)); });
      });
      return { ok: true, id, input: data, options: { group: 'group', holder: 'holder', outcome: 'outcome', period: 'period', control: sides[0] }, notes };
    }
    if (id === 'crossovertime') {
      // tester wiring 4a: one row per one and period (dummy.js); with shared holders the holder column, and the one left
      // out when the ones cannot be told apart from one period to the next (strata by holder)
      const c = { id: col(d, 'id'), period: col(d, 'period'), cond: col(d, 'condition'), time: col(d, 'time'), event: col(d, 'event'), holder: col(d, ch.unitCol || 'holder') };
      if ([c.id, c.period, c.cond, c.time, c.event].some(i => i < 0) || (ch.cluster && c.holder < 0)) return no('times in turn without their period, condition or holder columns');
      const Y = ynRows(d.rows.filter(q => sides.includes(q[c.cond])), [c.event], 'the event column'); if (Y.why) return { ok: true, id, refused: Y.why, notes };
      if (Y.lost) notes.push(['periods left out: the event is blank', Y.lost]);
      const Z = numRows(Y.rows, [c.time, c.period], 'the time or period column', true); if (Z.why) return { ok: true, id, refused: Z.why, notes };
      const di = col(d, 'died');
      if (di >= 0) {   // guard 6: a blank "died" is refused, never read as "did not die"
        const W = ynRows(Z.rows, [di], 'the died column'); if (W.why) return { ok: true, id, refused: W.why, notes };
        if (W.lost) return { ok: true, id, refused: `the died column: ${W.lost} blank; a missing death is never read as "did not die", so fill them in`, notes };
      }
      const rows = Z.rows, data = { time: rows.map(q => numOf(q[c.time])), event: rows.map(q => yn(q[c.event])), condition: rows.map(q => q[c.cond]), period: rows.map(q => numOf(q[c.period])) };
      if (!ch.cluster || ch.recognisable !== false) data.subject = rows.map(q => String(q[c.id]));
      if (ch.cluster) data.holder = rows.map(q => String(q[c.holder]));
      if (di >= 0) data.died = rows.map(q => yn(q[di]));
      return { ok: true, id, input: data, options: { order: sides.slice(), ...(ch.cluster ? { subjectsRecognisable: ch.recognisable !== false } : {}) }, notes };
    }
    if (id === 'cmh' || id === 'gcmh') {
      if (!blocks.length || ix.some(i => i < 0)) return no('strata without their columns');
      const vi = col(d, 'value'), keys = [...new Set(d.rows.map(keyR))];
      return { ok: true, id, input: keys.map(k => ({ groups: sides.map(s => ({ name: s, values: d.rows.filter(q => keyR(q) === k && q[si] === s).map(q => q[vi]) })) })), options: {}, notes };
    }
    if (id === 'vanelteren' || id === 'vanelteren3') {
      if (!blocks.length) return no('strata without their columns');
      const U = An.units(d, sides, ch), k = o => blocks.map(c => o.b[c]).join(' | '), keys = [...new Set(U.flat().map(k))];
      if (ch.summary && U.some(g => g.some(o => o.split))) return no('a stratum that varies inside a holder');
      return { ok: true, id, input: keys.map(key => ({ groups: sides.map((s, i) => ({ name: s, values: U[i].filter(o => k(o) === key).map(o => o.y) })) })), options: {}, notes };
    }
    if (id === 'kaplanmeier' || id === 'stratlogrank') {
      const ti = col(d, 'time'), ei = col(d, 'event'); if (ti < 0 || ei < 0) return no('times without their event column');
      if (ch.summary) return no('times with shared holders');
      const Y = ynRows(d.rows.filter(q => sides.includes(q[si])), [ei], 'the event column'); if (Y.why) return { ok: true, id, refused: Y.why, notes };
      if (Y.lost) notes.push(['subjects left out: the event is blank', Y.lost]);
      const Z = numRows(Y.rows, [ti], 'the time column', true); if (Z.why) return { ok: true, id, refused: Z.why, notes };
      const rows = Z.rows;
      const data = { time: rows.map(q => numOf(q[ti])), event: rows.map(q => yn(q[ei])), group: rows.map(q => q[si]) };
      if (id === 'stratlogrank') { if (!blocks.length || ix.some(i => i < 0)) return no('strata without their columns'); data.strata = rows.map(keyR); }
      return { ok: true, id, input: data, options: { order: sides.slice() }, notes };
    }
    if (id === 'nbreg') {
      const vi = col(d, 'value'), xi = col(d, 'exposure'); if (xi < 0 || ix.some(i => i < 0)) return no('counts without their exposure column');
      if (vi < 0) return no('counts without their column');
      const Z = numRows(d.rows.filter(q => sides.includes(q[si])), [vi, xi].concat(ix.filter((_, j) => covBlocks.includes(blocks[j]))), 'the count, exposure or a number to adjust for');
      if (Z.why) return { ok: true, id, refused: Z.why, notes };
      if (Z.lost) notes.push(['left out: the count, exposure or a number to adjust for is blank', Z.lost]);
      const rows = Z.rows;
      return { ok: true, id, input: { sides: sides.slice(), y: rows.map(q => numOf(q[vi])), exposure: rows.map(q => numOf(q[xi])), side: rows.map(q => sides.indexOf(q[si])),
        covariates: Object.fromEntries(blocks.map((c, j) => [c, rows.map(q => (covBlocks.includes(c) ? numOf(q[ix[j]]) : String(q[ix[j]])))])) }, options: {}, notes };
    }
    if (id === 'splitsex') {
      const hi = col(d, ch.unitCol || 'holder'), sx = col(d, 'sex'), vi = col(d, ch.valueCol || 'value'); if (hi < 0 || sx < 0) return no('holders or sex missing');
      return { ok: true, id, input: { sides: sides.slice(), rows: d.rows.filter(q => sides.includes(q[si])).map(q => ({ side: q[si], holder: q[hi], sex: q[sx], value: q[vi] })) }, options: {}, notes };
    }
    if (id === 'ancova' || id === 'additive') {
      const U = An.units(d, sides, ch), data = { y: [], group: [] }, start = ch.start ? 'start' : null;
      if (id === 'ancova' && (blocks.length || !start)) return no('this design with the start value');
      if (start) data.start = [];
      blocks.forEach(c => { data[c] = []; });
      U.forEach((g, i) => g.forEach(o => { data.y.push(o.y); data.group.push(sides[i]); if (start) data.start.push(o.x); blocks.forEach(c => data[c].push(covBlocks.includes(c) ? o.c[c] : String(o.b[c]))); }));
      if (id === 'ancova') return { ok: true, id, input: data, options: { response: 'y', group: 'group', covariate: 'start' }, notes };
      const opt = { response: 'y', group: 'group', blocks: blocks.filter(c => !covBlocks.includes(c)) };
      if (start) opt.start = 'start'; if (covBlocks.length) opt.covariates = covBlocks;
      return { ok: true, id, input: data, options: opt, notes };
    }
    // engine wiring 2 (19 November 2026): the tests only the engine computes. The holder (vial) is the cluster, one row
    // per individual; the line is the second column (strain), its first level the control line.
    if (id === 'vialfrailty' || id === 'coxinteraction' || id === 'icluster' || id === 'clusteredcat') {
      const hc = ch.unitCol || 'holder', hi = col(d, hc), e0 = col(d, 'event');
      let rows = d.rows.filter(q => sides.includes(q[si]));
      if ((id === 'vialfrailty' || id === 'coxinteraction') && e0 >= 0) {
        const Y = ynRows(rows, [e0], 'the event column'); if (Y.why) return { ok: true, id, refused: Y.why, notes };
        if (Y.lost) notes.push(['subjects left out: the event is blank', Y.lost]);
        rows = Y.rows;
      }
      if (ch.cluster && hi < 0) return no('shared holders without their column');
      const cl = ch.cluster ? { cluster: rows.map(q => String(q[hi])) } : {};
      if (id === 'clusteredcat') {
        const vi = col(d, 'value'); if (vi < 0) return no('categories without their column');
        return { ok: true, id, input: { group: rows.map(q => q[si]), holder: rows.map(q => String(q[hi])), outcome: rows.map(q => String(q[vi])) }, options: { group: 'group', holder: 'holder', outcome: 'outcome', control: sides[0] }, notes };
      }
      if (id === 'vialfrailty') {
        const ti = col(d, 'time'), ei = col(d, 'event'); if (ti < 0 || ei < 0) return no('times without their event column');
        const Z = numRows(rows, [ti], 'the time column', true); if (Z.why) return { ok: true, id, refused: Z.why, notes };
        return { ok: true, id, input: { time: rows.map(q => numOf(q[ti])), event: rows.map(q => yn(q[ei])), group: rows.map(q => q[si]), ...cl }, options: { order: sides.slice() }, notes };
      }
      const fi = col(d, f2 || 'strain'); if (fi < 0) return no('the line without its column');
      // engine wiring 3: the control line is the reference level by name (ch.f2names: the controls, then the line), not by
      // the sorted labels; with two or more controls, one engine input per control (the line and that control only)
      const levels = [...new Set(rows.map(q => String(q[fi])))];
      const nmd = Array.isArray(ch.f2names) && ch.f2names.length >= 2 ? ch.f2names.map(String) : null;
      if (!nmd && levels.length !== 2) return no('a line with more than one control and no names for them');
      const lineL = nmd ? nmd[nmd.length - 1] : null, ctrls = nmd ? nmd.slice(0, -1) : [levels.slice().sort()[0]];
      if (nmd && !nmd.every(x => levels.includes(x))) return no('the line names do not match the data');
      const la = col(d, 'last seen alive'), fd = col(d, 'found dead'), ti = col(d, 'time'), ei = col(d, 'event');
      if (id === 'icluster' && (la < 0 || fd < 0)) return no('deaths seen at checks without their columns');
      if (id === 'coxinteraction' && (ti < 0 || ei < 0)) return no('times without their event column');
      if (blocks.length && ix.some(i => i < 0)) return no('strata without their columns');
      // guard 6: a blank time or last check alive is refused (guard 3); a found-dead check left blank is censored (null)
      // only the rows of the lines the runs use (review round 1)
      const used = rows.filter(q => (nmd || levels).includes(String(q[fi])));
      const Z = id === 'icluster' ? numRows(used, [la], 'the last check seen alive', true) : numRows(used, [ti], 'the time column', true);
      if (Z.why) return { ok: true, id, refused: Z.why, notes };
      if (id === 'icluster') { const bad = used.find(q => numOf(q[fd]) === undefined); if (bad) return { ok: true, id, refused: `the check found dead: the value "${String(bad[fd]).slice(0, 40)}" is not a number, so it is not read as one`, notes }; }
      const one = ctrl => {
        const lv = [ctrl, lineL || levels.find(x => x !== ctrl)], rs = rows.filter(q => lv.includes(String(q[fi])));
        const base = { treatment: rs.map(q => q[si]), within: rs.map(q => String(q[fi])), ...(ch.cluster ? { cluster: rs.map(q => String(q[hi])) } : {}) };
        const opt = { treatmentLevels: sides.slice(), withinLevels: lv };
        if (id === 'icluster') return { control: ctrl, input: { lastAlive: rs.map(q => numOf(q[la])), foundDead: rs.map(q => numOf(q[fd])), ...base }, options: opt };
        return { control: ctrl, input: { time: rs.map(q => numOf(q[ti])), event: rs.map(q => yn(q[ei])), ...base, ...(blocks.length ? { strata: rs.map(keyR) } : {}) }, options: opt };
      };
      if (ctrls.length === 1) { const o = one(ctrls[0]); return { ok: true, id, input: o.input, options: o.options, notes }; }
      return { ok: true, id, each: ctrls.map(one), line: lineL, notes };
    }
    if (id === 'ordinal2' || id === 'nbtwoway') {
      const vi = col(d, 'value'), fi = col(d, f2 || 'second'); if (vi < 0 || fi < 0) return no('two questions without their columns');
      const Z = numRows(d.rows.filter(q => sides.includes(q[si])), [vi], 'the result'); if (Z.why) return { ok: true, id, refused: Z.why, notes };
      if (Z.lost) notes.push(['left out: the result is blank', Z.lost]);
      const rows = Z.rows;
      return { ok: true, id, input: { response: rows.map(q => numOf(q[vi])), factor: rows.map(q => q[si]), by: rows.map(q => String(q[fi])) }, options: { response: 'response', factor: 'factor', by: 'by', control: sides[0] }, notes };
    }
    // wiring 4b (threefactor.mjs): three things varied (what is given and two more, every interaction) for counts,
    // scores, yes/no and times, and the two-factor logistic model (logit2); one row per individual or pool
    if (THREE.includes(id)) {
      const two = id === 'logit2', f3 = two ? null : ch.f3, byc = two ? [f2] : [f2, f3];
      if (!f2 || (!two && !f3) || byc.some(c => col(d, c) < 0)) return no('the questions without their columns');
      let rows = d.rows.filter(q => sides.includes(q[si]));
      const bi = byc.map(c => col(d, c)), data = { factor: [] }, by = two ? byc[0] : byc.slice();
      byc.forEach(c => { data[c] = []; });
      let fill;
      if (id === 'cox3') {
        const ti = col(d, 'time'), ei = col(d, 'event'); if (ti < 0 || ei < 0) return no('times without their event column');
        const Y = ynRows(rows, [ei], 'the event column'); if (Y.why) return { ok: true, id, refused: Y.why, notes };
        if (Y.lost) notes.push(['subjects left out: the event is blank', Y.lost]);
        // a blank time is refused, never left out or read as 0: a missing time is not censoring (guard 3)
        const Z = numRows(Y.rows, [ti], 'the time column', true); if (Z.why) return { ok: true, id, refused: Z.why, notes };
        rows = Z.rows;
        data.time = []; data.event = [];
        fill = q => { data.time.push(numOf(q[ti])); data.event.push(yn(q[ei])); };
      } else {
        const vi = col(d, 'value'); if (vi < 0) return no('the result without its column');
        // a blank count or score is missing, never 0 (wiring 4b review)
        // and other text is refused, naming the value (guard 6)
        if (id !== 'logit3' && id !== 'logit2') { const Z = numRows(rows, [vi], 'the result'); if (Z.why) return { ok: true, id, refused: Z.why, notes }; if (Z.lost) notes.push(['left out: the result is blank', Z.lost]); rows = Z.rows; }
        if (id === 'logit3' || id === 'logit2') {
          const Y = ynRows(rows, [vi], 'the result'); if (Y.why) return { ok: true, id, refused: Y.why, notes };
          if (Y.lost) notes.push(['left out: the result is blank', Y.lost]);
          rows = Y.rows;
        }
        data.response = [];
        fill = q => data.response.push(id === 'logit3' || id === 'logit2' ? yn(q[vi]) : numOf(q[vi]));
      }
      rows.forEach(q => { fill(q); data.factor.push(q[si]); byc.forEach((c, j) => data[c].push(String(q[bi[j]]))); });
      const options = { response: id === 'cox3' ? 'time' : 'response', factor: 'factor', by, control: sides[0] };
      if (id === 'cox3') options.event = 'event';
      return { ok: true, id, input: data, options, notes };
    }
    return no('this test is not mapped to the engine yet');
  }

  // Refusal codes in words (results/README.md, "Every result object"); any other code is shown with its words spaced.
  const WORDS = {
    wrong_number_of_groups: 'the number of groups does not suit this test', values_not_numbers: 'some values are not numbers',
    log_needs_positive_values: 'a value of zero or below cannot go on the log scale', fewer_than_2_units: 'a group has fewer than 2 units',
    no_spread: 'the values do not vary', a_group_has_no_spread: 'every value in one group is the same',
    fewer_than_2_groups_with_2_units: 'fewer than 2 groups have 2 or more units', empty_group: 'a group is empty',
    empty_cell: 'a combination of the two questions has no units', fewer_than_2_per_cell: 'a combination has fewer than 2 units',
    a_factor_has_one_level: 'one question has only one level in the data', bad_columns: 'a column the test needs is missing or repeated',
    missing_values: 'some values are missing', units_differ_in_length: 'the conditions have different numbers of units',
    fewer_than_3_units: 'fewer than 3 units', a_pair_has_no_spread: 'the differences do not vary', no_events: 'no events happened',
    bad_order: 'which came first is missing for some units', needs_both_orders: 'every unit had the conditions in the same order',
    values_not_binary: 'some answers are not yes or no', values_not_counts: 'some values are not whole counts of zero or more',
    exposure_not_positive: 'an exposure is zero or below', nothing_to_allow_for: 'nothing was given to allow for', fit_failed: 'the model could not be fitted',
  };
  const word = code => WORDS[code] || String(code || 'not given').replace(/_/g, ' ');
  const CLASS = { C1: 'clear difference, larger than the smallest that matters', C2: 'difference, may or may not matter', C3: 'difference, smaller than matters',
    C4: 'no difference that matters', C5: 'inconclusive', C0_difference: 'difference (no smallest difference that matters was set)', C0_inconclusive: 'inconclusive (no smallest difference that matters was set)', C7: 'too few units to compute' };
  const EFFECT = { difference: 'difference', ratio: 'ratio', shift: 'shift (Hodges-Lehmann)', correlation: 'correlation', kappa: 'kappa' };
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const flag = (res, key) => res.unvalidated === true || (Array.isArray(res.unvalidated) && res.unvalidated.includes(key));
  const UNV = ' [UNVALIDATED: not compared with an independent tool]';

  /* The numbered lines for one engine result object. Every number comes from the object as it is. */
  function lines(res, sides) {
    const out = [], L = (l, v) => out.push([l, v]);
    if (!res) return out;
    if (res.unvalidated === true) L('UNVALIDATED', 'this whole result has not been compared with an independent tool; read it with care');
    if (!res.ok) { L('the engine refused this analysis', word(res.reason)); if (res.resultClass) L('result class', `${res.resultClass} (${CLASS[res.resultClass] || ''})`); return out; }
    if (res.scale === 'log') L('scale', 'natural log of each value; the effect is turned back into a ratio');
    if (Array.isArray(res.groups) && res.groups.length) {
      const by = f => Object.fromEntries(res.groups.map(g => [g.name, f(g)]));
      L('n by group', by(g => g.n));
      if (res.groups.some(g => num(g.mean))) L('mean by group', by(g => g.mean));
      if (res.groups.some(g => num(g.geometricMean))) L('geometric mean by group', by(g => g.geometricMean));
      if (res.groups.some(g => num(g.median))) L('median by group', by(g => g.median));
    }
    const e = res.effect;
    if (e && num(e.estimate)) {
      const of = Array.isArray(e.of) ? `, ${e.of.join(' against ')}` : '';
      L(`effect: ${EFFECT[e.kind] || e.kind || 'estimate'}${of}${e.method ? ` (${e.method})` : ''}${flag(res, 'effect') || flag(e, 'estimate') ? UNV : ''}`, e.estimate);
      if (Array.isArray(e.ci)) L(`${Math.round((e.level || 0.95) * 100)}% interval${flag(res, 'ci') || flag(e, 'ci') ? UNV : ''}`, e.ci);
      else if (e.intervalReason) L('no interval', word(e.intervalReason));
    }
    if (e && Array.isArray(e.contrasts) && res.analysis !== 'category_slope') {
      if (e.report) L('effect reported', `${String(e.report).replace(/_/g, ' ')}${e.reason ? ` (${word(e.reason)})` : ''}${e.family ? `; ${e.family.adjustment || ''} over ${e.family.size || ''}` : ''}`);
      for (const k of e.contrasts) {
        if (!k || !num(k.estimate)) continue;
        const nm = `effect: ${(k.of || []).join(' against ')}${k.at ? ` at ${typeof k.at === 'object' ? Object.values(k.at).join(', ') : k.at}` : ''}`;
        L(nm, k.estimate); if (Array.isArray(k.ci)) L(`${nm}: 95% interval`, k.ci); if (Array.isArray(k.simultaneousCi)) L(`${nm}: simultaneous interval`, k.simultaneousCi);
        const kp = num(k.pAdjusted) ? k.pAdjusted : num(k.adjustedP) ? k.adjustedP : null;
        if (num(k.p)) L(`${nm}: p`, k.p); if (kp != null) L(`${nm}: adjusted p`, kp);
      }
    }
    if (res.analysis === 'clustered_categorical_in_turn') { // tester wiring 4a
      if (res.testReason) L('no test', word(res.testReason));
      const c = res.counts || {}; if (Array.isArray(c.holdersByOrder)) L('holders by order', Object.fromEntries(c.holdersByOrder.map(o => [(o.order || []).join(', '), o.holders])));
      for (const k of (res.effect && res.effect.contrasts) || []) if (k && num(k.pHolm)) L(`effect: ${(k.of || []).join(' against ')}, ${Array.isArray(k.outcome) ? k.outcome.join(' against ') : k.outcome}: Holm-adjusted p`, k.pHolm);
      (res.warnings || []).forEach(x => L('warning', word(typeof x === 'string' ? x : x.id)));
      (res.cautions || []).forEach(x => L('caution', word(typeof x === 'string' ? x : x.id)));
    }
    if (res.analysis === 'category_slope') { // tester wiring 4b part 2: each group against the control, each category against the reference
      L('reference category', res.reference);
      if (e && e.family) L('effects reported', `each group against ${e.family.control}, each category against ${e.family.reference}; Holm over ${e.family.size}`);
      for (const k of (e && e.contrasts) || []) {
        if (!k || !num(k.estimate)) continue;
        const nm = `effect: ratio of relative risk ratios per unit of time, ${(k.of || []).join(' against ')}, ${(k.outcome || []).join(' against ')}`;
        L(nm, k.estimate); if (Array.isArray(k.ci)) L(`${nm}: ${Math.round((e.level || 0.95) * 100)}% interval (not adjusted)`, k.ci); else if (k.reason) L(`${nm}: no interval`, word(k.reason));
        if (num(k.t)) L(`${nm}: t, df`, [k.t, k.df]); if (num(k.p)) L(`${nm}: p`, k.p); if (num(k.pHolm)) L(`${nm}: Holm-adjusted p`, k.pHolm);
      }
      for (const v of res.slopes || []) L(`relative risk ratio per unit of time in ${v.group}, ${(v.outcome || []).join(' against ')} (information, no interval)`, v.estimate);
      if (res.testReason) L('no test', word(res.testReason));
      (res.warnings || []).forEach(x => L('warning', word(typeof x === 'string' ? x : x.id)));
      (res.cautions || []).forEach(x => L('caution', word(typeof x === 'string' ? x : x.id)));
    }
    if (res.analysis === 'crossovertime') { // tester wiring 4a: each condition against the first, and what only this result carries
      const nm = Array.isArray(res.order) ? res.order : sides || [];
      if (e && Array.isArray(e.each)) for (const k of e.each) {
        if (!k || !num(k.estimate)) continue;
        const n = `effect: hazard ratio, ${nm[k.of[0]]} against ${nm[k.of[1]]}`;
        L(n, k.estimate); if (Array.isArray(k.ci)) L(`${n}: 95% interval (not adjusted)`, k.ci);
        if (num(k.p)) L(`${n}: p`, k.p); if (num(k.pHolm)) L(`${n}: Holm-adjusted p`, k.pHolm);
      }
      if (res.testReason) L('no test', word(res.testReason));
      const c = res.counts || {}, u = c.uninformative || {};
      L(`strata (${c.unit === 'holder' ? 'one per holder' : 'one per individual'}): carrying no information (one period only, no event)`, [u.onePeriod, u.noEvent]);
      if (num(c.holders)) L('holders by order', Object.fromEntries((c.holdersByOrder || []).map(o => [o.order.join(', '), o.holders])));
      if (res.deaths) L('deaths during a period, in all', res.deaths.total);
      (res.warnings || []).forEach(x => L('warning', word(x)));
      (res.cautions || []).forEach(x => L('caution (worded with the choice above)', word(x.id)));
    }
    if (Array.isArray(res.cells) && res.cells.length) L('n and mean by combination', Object.fromEntries(res.cells.map(c => [Object.values(c.levels || {}).join(', '), [c.n, c.mean]])));
    const t = res.test;
    if (t && Array.isArray(t.rows)) for (const row of t.rows) if (num(row.F) || num(row.p)) L(`${row.term}: F, df, p (P to 2 significant figures: ${row.shown})`, [row.F, row.df, row.p]);
    if (t && (num(t.value) || num(t.p))) {
      if (num(t.value)) L(`${t.statistic || 'statistic'}${t.df != null ? ', df' : ''}`, t.df != null ? [t.value].concat(t.df) : t.value);
      if (num(t.p)) { L('p', t.p); L('P to 2 significant figures', t.belowFloor ? `below ${t.shown}` : t.shown); }
    }
    if (res.analysis === 'crossover3') { // tester crossover3-gg: Greenhouse-Geisser df, each pair on its own error, the pooled figures as information
      if (t && t.correction) L(`correction of the df: ${String(t.correction).replace(/_/g, '-')}, epsilon`, t.epsilon);
      if (t && Array.isArray(t.dfUncorrected)) L('df without the correction', t.dfUncorrected);
      const nm = i => (res.groups && res.groups[i] && res.groups[i].name) || (sides || [])[i] || String(i);
      for (const k of (e && e.pairs) || []) {
        if (!k || !num(k.estimate)) continue;
        const n = `effect: ${EFFECT[e.kind] || e.kind}, ${(k.of || []).map(nm).join(' against ')}`;
        L(n, k.estimate); if (Array.isArray(k.ci)) L(`${n}: 95% interval (this pair's own spread)`, k.ci); if (Array.isArray(k.simultaneousCi)) L(`${n}: simultaneous interval (${k.simultaneous || ''})`, k.simultaneousCi);
        if (num(k.p)) L(`${n}: t, df, p`, [k.t, k.df, k.p]); if (num(k.pHolm)) L(`${n}: Holm-adjusted p`, k.pHolm);
        const q = k.pooled; if (q && num(q.p)) L(`${n}: with the pooled error, information only: t, df, p`, [q.t, q.df, q.p]);
      }
      (res.cautions || []).forEach(x => L(`caution${x.on ? ' (on the ' + x.on + ')' : ''}`, word(typeof x === 'string' ? x : x.id)));
    }
    for (const k of ['interaction', 'main']) {
      const q = res[k]; if (!q || typeof q !== 'object') continue;
      const qv = num(q.value) ? q.value : q.F, qs = q.statistic || (num(q.F) ? 'F' : 'statistic');
      if (num(qv)) L(`${k}${q.term ? ' (' + q.term + ')' : ''}: ${qs}${q.df != null ? ', df' : ''}`, q.df != null ? [qv].concat(q.df) : qv);
      if (num(q.p)) { L(`${k}: p`, q.p); if (q.shown) L(`${k}: P to 2 significant figures`, q.belowFloor ? `below ${q.shown}` : q.shown); }
      if (q.effect && num(q.effect.estimate)) { L(`${k}: effect`, q.effect.estimate); if (Array.isArray(q.effect.ci)) L(`${k}: 95% interval`, q.effect.ci); }
    }
    if (res.resultClass) L('result class', `${res.resultClass} (${CLASS[res.resultClass] || 'see policy 4.2'})`);
    for (const c of res.checks || []) {
      if (c.id === 'residual_shape' || c.method === 'shapiro_wilk') L(`residual check (${c.method || c.id}${c.on ? ', on ' + c.on : ''}; does not change the test)`, `${String(c.outcome || '').replace(/_/g, ' ')}${num(c.p) ? `, p = ${c.p.toPrecision(2)}` : ''}`);
      else if (c.id === 'uncorrected_f') L('check: F without the correction, df, p (does not change the test)', [c.value].concat(c.df || [], [c.p]));
      else L(`check: ${String(c.id).replace(/_/g, ' ')}`, `${String(c.outcome || '').replace(/_/g, ' ')}${num(c.value) ? ` (${c.value})` : ''}`);
    }
    const s = res.sensitivity;
    if (s && s.id) {
      const se = s.result && s.result.effect, sp = s.result && s.result.test;
      L(`sensitivity fixed in advance: ${String(s.id).replace(/_/g, ' ')}${s.basis ? ` (${String(s.basis).replace(/_/g, ' ')})` : ''}${flag(res, 'sensitivity') ? UNV : ''}`,
        `${se && num(se.estimate) ? `effect ${se.estimate.toPrecision(4)}` : 'run'}${sp && num(sp.p) ? `, p ${sp.p.toPrecision(2)}` : ''}${s.sameClass === true ? ', same class' : s.sameClass === false ? ', different class' : ''}`);
    } else if (s && s.reason) L('sensitivity fixed in advance', 'not run: ' + word(s.reason));
    const c = res.counts;
    if (c) {
      if (Array.isArray(c.byGroup) && sides && c.byGroup.length === sides.length) L('units by group (counts)', Object.fromEntries(sides.map((x, i) => [x, c.byGroup[i]])));
      if (num(c.total)) L('units in total', c.total);
      if (c.missing != null) L('missing units', c.missing);
    }
    if (Array.isArray(res.unvalidated)) L('UNVALIDATED parts of this result', res.unvalidated.join(', '));
    return out;
  }

  /* What the tester shows: analyse.run's result object with its lines replaced by the engine's, or analyse.js's own lines
     marked as not from the engine. */
  function shown(d, sides, ch, f2) {
    const An = G.TrialAnalyse, r = An.run(d, sides, ch, f2), A = G.TallyEngineA;
    if (!r || !ch || !ch.id || ch.describe) return r;
    // On the page (the engine pack present) a result not from the engine says so in its first line; Node runs without
    // the engine keep analyse.js's result unchanged.
    const mark = why => { if (G.TallyEngine && Array.isArray(r.lines) && !r.engineWhy) r.lines.unshift(['NOT FROM THE STATISTICS ENGINE (computed by the tester\'s own analyse.js)', why]); return Object.assign(r, { source: 'analyse', engineWhy: why }); };
    if (!A) return mark('the statistics engine has not loaded');
    const q = input(d, sides, ch, f2);
    if (!q.ok) return mark(q.why);
    if (q.refusedBefore) return mark(q.refusedBefore);
    // a value the analysis cannot read (a yes or no that is neither): no number at all, from the engine or analyse.js
    if (q.refused) return Object.assign(r, { ok: false, message: 'Not analysed: ' + q.refused + '.', lines: q.notes.concat([['not analysed', q.refused]]), engine: null, engineId: q.id, source: 'refused' });
    if (typeof A[q.id] !== 'function') return mark('the engine has no function for ' + q.id);
    if (q.each) return eachControl(r, A, q, sides);
    let res;
    try { res = A[q.id](q.input, q.options); } catch (e) { return mark('the engine stopped: ' + String(e && e.message)); }
    const ls = q.notes.concat(lines(res, sides));
    if (!res || res.ok === false) return Object.assign(r, { ok: false, message: 'The statistics engine refused this analysis: ' + word(res && res.reason) + '.', lines: ls, engine: res, engineId: q.id, source: 'engine' });
    return Object.assign(r, { ok: true, message: undefined, lines: ls, engine: res, engineId: q.id, source: 'engine', two: 'two-sided, 5% level, 95% intervals; computed by the Tally statistics engine' });
  }

  /* engine wiring 3: the line against each of its controls in turn (the engine's two-level test on the line and that
     control only). The intersection-union rule (Berger 1982; catalogue row 9, "each of"; as models.mjs iut): the line
     counts as reacting differently only if every interaction P is below 0.05, unadjusted, with every ratio of hazard
     ratios on the same side of 1; its P is the largest. Science review round 1 (wiring 3) replaced Holm here. */
  function eachControl(r, A, q, sides) {
    const runs = q.each.map(o => { let res; try { res = A[q.id](o.input, o.options); } catch (e) { res = { ok: false, reason: 'the engine stopped: ' + String(e && e.message) }; } return { control: o.control, res }; });
    const okP = runs.every(x => x.res && x.res.ok && x.res.test && num(x.res.test.p));
    const pMax = okP ? Math.max(...runs.map(x => x.res.test.p)) : null;
    const ls = q.notes.slice();
    runs.forEach((x, i) => {
      ls.push([`line ${q.line || ''} against control ${x.control}`.replace(/\s+/g, ' '), x.res && x.res.ok ? 'engine result below' : 'refused: ' + word(x.res && x.res.reason)]);
      lines(x.res, sides).forEach(l => ls.push(['  ' + l[0], l[1]]));
    });
    const engine = { ok: okP, each: runs.map(x => ({ control: x.control, result: x.res })), adjustment: 'none_intersection_union', p: pMax, line: q.line };
    if (!okP) return Object.assign(r, { ok: false, message: 'The statistics engine gave no P for at least one control (it refused, or the fit gave no test), so the line cannot be judged against each control.', lines: ls, engine, engineId: q.id, source: 'engine' });
    const est = runs.map(x => x.res.effect && x.res.effect.estimate), side = est.every(e => num(e) && e > 1) ? 1 : est.every(e => num(e) && e < 1) ? -1 : 0;
    const all = pMax < 0.05 && side !== 0;
    engine.called = all;
    ls.push(['P for the line against every control (the largest of the ' + runs.length + ' P values, intersection-union rule, no adjustment)', Number(pMax.toPrecision(2))]);
    ls.push(['the line against each control' + UNV, all ? 'differs from every control, the same way (every P below 0.05, every ratio of hazard ratios on the same side of 1)' : 'was not shown to differ from every control in the same way, so it does not count as reacting differently']);
    return Object.assign(r, { ok: true, message: undefined, lines: ls, engine, engineId: q.id, source: 'engine', two: 'two-sided, 5% level, 95% intervals; computed by the Tally statistics engine, once for each control' });
  }

  const api = { input, lines, shown, word, WORDS, yn, ynRows };
  if (typeof window !== 'undefined') window.TrialResults = api;
  if (typeof globalThis !== 'undefined') globalThis.TrialResults = api;
})();
