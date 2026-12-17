/* Tally Analyse (Oscail Office): the statistics wizard. It asks the question, the design and what kind of
   numbers these are, checks each assumption of the test against the data, recommends a test and says why,
   and runs it. The recommendation follows from the question and how the data were made (the rule table in
   recommend(), version RULES); a normality test never switches the test (tally/docs/log.md).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const S = root.Stats, C = root.Charts, D = root.TallyData, U = root.UI, { el, md } = U;
  const f = C.num, pT = C.pText, pEq = (p, bound) => { const s = pT(p); return s.startsWith('<') ? `p ${s}` : bound ? `p < ${s}` : `p = ${s}`; };   /* bound: p is only known to be below this (pBound) */
  const RULES = 'tally-rules/2';
  const ALPHA = 0.05;
  let T = null, app = null, box = null;

  const st = {
    question: null, design: null, layout: null, value: null, group: null, subject: null, filters: [], levels: null, wide: [], x: null, y: null,
    average: true, kind: null, growth: null, focus: null, chosen: null, plot: 'dots', summary: 'mean-sd', mu: null, muText: '', contrast: 'pairs', control: null, yes: null, ratio: '', factorB: null,
    ownRows: null, repeats: null,   /* ownRows: the user ticked that each row is a different individual; repeats: their answer about repeat rows */
    shared: null,   /* the user said the IDs found in more than one group label different individuals (the key it was given on) */
  };
  const reset = (...keys) => { for (const k of keys) st[k] = Array.isArray(st[k]) ? [] : k === 'average' ? true : k === 'contrast' ? 'pairs' : null; };

  /* ---------- repeats of one individual (audit C1, C2 and H4, 12 November 2026; the rule was agreed by two
     independent advisers, pipeline/tally-v1/QUESTIONS.md) ---------- */
  /* The tick "Each row is a different individual" holds only for the columns, filters and groups it was given on. */
  const selKey = () => JSON.stringify([st.question, st.design, st.layout, st.value, st.group, st.factorB, st.x, st.y, st.wide, st.filters, st.levels]);
  /* ... and on what Tally found in the rows, so an edit that makes a column repeat also withdraws it */
  const rowsKey = d => selKey() + '|' + (d && d.likelyId ? d.likelyId.col : '');
  const ownRows = d => st.ownRows === rowsKey(d);
  /* The same ID in more than one group of an independent comparison: the test waits until the user says whether
     these are the same individuals (Tally moves to "The same individuals in each condition") or different
     individuals that share a label (the test runs). Agreed by two independent advisers, 12 November 2026
     (pipeline/tally-v1/QUESTIONS.md). The answer holds only for the selection and IDs it was given on. */
  const sharedKey = d => selKey() + '|' + st.subject + '|' + (d.sharedList || []).join('\u0000');
  const sharedOk = d => st.shared === sharedKey(d);
  const usedCols = () => new Set([st.value, st.group, st.subject, st.x, st.y, st.factorB, ...st.wide, ...st.filters.map(x => x.col)].filter(j => j != null));
  /* With no Individuals column: an unused column that looks like one (at least 3 different values, each on 2 or
     more of the rows used, and each inside one group). Found, the test waits until the user chooses it or ticks
     that each row is a different individual. Not found, independence is a caution, never a tick. */
  function likelyId(t, rows, groupOf) {
    const u = usedCols();
    for (let j = 0; j < t.cols.length; j++) {
      if (u.has(j)) continue;
      const where = new Map(); let nested = true;
      for (const i of rows) {
        const v = String(t.cols[j].cells[i]).trim(); if (!v) continue;
        const g = groupOf ? groupOf(i) : '', w = where.get(v);
        if (!w) where.set(v, { n: 1, g }); else { w.n++; if (w.g !== g) { nested = false; break; } }
      }
      if (!nested || where.size < 3 || ![...where.values()].every(w => w.n >= 2)) continue;
      const [example, w] = where.entries().next().value;
      return { col: t.cols[j].name, example, times: w.n };
    }
    return null;
  }
  /* Repeat rows of one individual (reps: their row numbers, one list per individual and group). Unused columns
     whose values differ between the repeats, leaving out a column that labels every row differently. */
  function repeatDiffers(t, reps, rows) {
    const u = usedCols(), out = [];
    for (let j = 0; j < t.cols.length; j++) {
      if (u.has(j)) continue;
      const c = t.cols[j], vals = rows.map(i => String(c.cells[i]).trim()).filter(Boolean);
      if (new Set(vals).size === vals.length) continue;
      if (reps.some(rs => new Set(rs.map(i => String(c.cells[i]).trim())).size > 1)) out.push(c.name);
    }
    return out;
  }
  /* Whether to average each individual's repeats: by default only when the repeats are the same in every other
     column (repeat readings of one sample). When they differ (for example in day), the user is asked. */
  function repeatMode(t, reps, rows, out) {
    if (!reps.length) return false;
    out.differ = repeatDiffers(t, reps, rows);
    if (!out.differ.length) return st.average;
    out.repeatAns = st.repeats && st.repeats.key === out.differ.join('\u0000') ? st.repeats.ans : null;
    return out.repeatAns === 'same';
  }
  /* After repeatMode: unanswered, the analysis waits; "separate readings", it is refused with a way forward. */
  function repeatStop(out) {
    if (!out.differ || !out.differ.length || out.repeatAns === 'same') return null;
    const d = out.differ[0];
    if (out.repeatAns === 'separate') return { error: `Averaging would merge readings taken at different values of "${d}". Keep one ${d} with a filter ("Only rows where" above), or make "${d}" part of the question (for example as the groups, or as a second factor).`, dupIds: out.dupIds, differ: out.differ, repeatAns: out.repeatAns, allLevels: out.allLevels };
    return { pending: true, dupIds: out.dupIds, differ: out.differ, repeatAns: null, allLevels: out.allLevels };
  }

  /* ---------- reading the chosen data ---------- */

  function extract(t) {
    const out = { groups: [], notes: [], dupIds: 0, pairsLeftOut: 0 };
    const num = D.parseNumber, kindOf = D.cellKind;
    if (st.question === 'relate') {
      if (st.x == null || st.y == null) return null;
      const rows = D.rowsWhere(t, st.filters), xs = [], ys = [], ids = [];
      let skipped = 0;
      const used = [];
      for (const i of rows) { const a = num(t.cols[st.x].cells[i]), b = num(t.cols[st.y].cells[i]); if (a === null || b === null) { skipped++; continue; } xs.push(a); ys.push(b); used.push(i); ids.push((st.subject != null && String(t.cols[st.subject].cells[i]).trim()) || `row ${i + 2}`); }
      if (skipped) out.notes.push(`${skipped} row${skipped === 1 ? '' : 's'} left out: a blank or text where a number was needed.`);
      out.x = xs; out.y = ys; out.ids = ids; out.xName = t.cols[st.x].name; out.yName = t.cols[st.y].name;
      if (st.subject == null) { out.likelyId = likelyId(t, used, null); return out; }
      /* one individual on several rows: never a correlation across its repeats (audit C2) */
      const byId = new Map();
      ids.forEach((id, k) => { if (!byId.has(id)) byId.set(id, []); byId.get(id).push(k); });
      const reps = [...byId.values()].filter(a => a.length > 1);
      if (!reps.length) return out;
      out.dupIds = reps.length;
      const moving = reps.find(a => new Set(a.map(k => xs[k])).size > 1);
      if (moving) {
        const d = repeatDiffers(t, reps.map(a => a.map(k => used[k])), used)[0];
        return { error: `Each individual appears more than once with different values of "${out.xName}" (for example ${ids[moving[0]]}, ${moving.length} times), so these points are not separate individuals. Keep one row per individual with a filter${d ? ` (for example one ${d})` : ''}.`, dupIds: out.dupIds };
      }
      const avg = repeatMode(t, reps.map(a => a.map(k => used[k])), used, out), stop = repeatStop(out);
      if (stop) return stop;
      if (avg) {
        const keepK = [...byId.values()].map(a => a[0]);
        out.y = [...byId.values()].map(a => S.mean(a.map(k => ys[k]))); out.x = keepK.map(k => xs[k]); out.ids = [...byId.keys()]; out.averaged = true;
      }
      return out;
    }
    if (st.layout === 'wide') {
      const cols = st.wide.filter(j => t.cols[j]);
      if (cols.length < 2) return null;
      if (st.design === 'paired') {
        /* each row is one individual; only rows with a value in every chosen column are used */
        const vals = cols.map(() => []), ids = [], used = [];
        for (let i = 0; i < t.rows; i++) {
          const v = cols.map(j => num(t.cols[j].cells[i])), have = v.filter(x => x !== null).length;
          if (have < cols.length) { out.pairsLeftOut += have; continue; }
          v.forEach((x, c) => vals[c].push(x)); ids.push(`row ${i + 2}`); used.push(i);
        }
        out.likelyId = likelyId(t, used, null);
        out.groups = cols.map((j, c) => ({ name: t.cols[j].name, values: vals[c], ids }));
        out.paired = true;
      } else {
        out.groups = cols.map(j => {
          const g = { name: t.cols[j].name, values: [], ids: [], blank: 0, text: 0 };
          t.cols[j].cells.forEach((c, i) => { const v = num(c); if (v === null) { if (kindOf(c) === 'text') g.text++; else g.blank++; } else { g.values.push(v); g.ids.push(`row ${i + 2}`); } });
          g.blank = 0;   /* blanks below a shorter column are not missing values */
          return g;
        });
      }
      return out;
    }
    if (st.value == null || (st.group == null && st.question !== 'known')) return null;
    const rows = D.rowsWhere(t, st.filters), vc = t.cols[st.value], sc = st.subject != null ? t.cols[st.subject] : null;
    const gc = st.question === 'known' ? { cells: t.cols[st.value].cells.map(() => vc.name) } : t.cols[st.group];
    const by = new Map();
    for (const i of rows) {
      const g = String(gc.cells[i]).trim();
      if (!g) continue;
      if (!by.has(g)) by.set(g, { name: g, raw: [], blank: 0, text: 0 });
      const v = num(vc.cells[i]), G = by.get(g);
      if (v === null) { if (kindOf(vc.cells[i]) === 'text') G.text++; else G.blank++; continue; }
      G.raw.push({ v, i, id: (sc && String(sc.cells[i]).trim()) || `row ${i + 2}` });   /* a blank ID is its own individual */
    }
    out.allLevels = [...by.keys()];
    let levels = st.levels && st.question !== 'known' ? st.levels.filter(l => by.has(l)) : out.allLevels;
    const groups = levels.map(l => by.get(l));
    /* the same individual more than once in a group: repeat readings of one sample, or readings on different
       occasions (which are not averaged unless the user says they are repeats) */
    const reps = [];
    for (const G of groups) {
      const byId = new Map();
      for (const r of G.raw) { if (!byId.has(r.id)) byId.set(r.id, []); byId.get(r.id).push(r.i); }
      G.dups = [...byId.values()].filter(a => a.length > 1).length;
      if (sc) for (const a of byId.values()) if (a.length > 1) reps.push(a);
    }
    const avg = sc ? repeatMode(t, reps, groups.flatMap(G => G.raw.map(r => r.i)), out) : false;
    if (!sc && st.design !== 'paired') out.likelyId = likelyId(t, groups.flatMap(G => G.raw.map(r => r.i)), st.question === 'known' ? null : i => String(gc.cells[i]).trim());
    for (const G of groups) {
      out.dupIds += sc ? G.dups : 0;
      if (sc && G.dups && avg) {
        const acc = new Map();
        for (const r of G.raw) { if (!acc.has(r.id)) acc.set(r.id, []); acc.get(r.id).push(r.v); }
        G.raw = [...acc.entries()].map(([id, vs]) => ({ v: S.mean(vs), id }));
      }
      G.values = G.raw.map(r => r.v); G.ids = G.raw.map(r => r.id);
    }
    out.averaged = avg;
    const stop = repeatStop(out);
    if (stop) return stop;
    /* the same ID in more than one group of an independent comparison: the groups are not independent,
       or the IDs are reused for different individuals; either way the analysis must not pretend */
    if (sc && st.design !== 'paired' && st.question !== 'known') {
      const seen = new Map();
      groups.forEach((G, gi) => { for (const id of new Set(G.raw.map(r => r.id))) seen.set(id, (seen.get(id) || 0) + 1); });
      out.sharedIds = [...seen.values()].filter(c => c > 1).length;
      out.sharedList = [...seen.keys()].filter(id => seen.get(id) > 1); out.sharedEx = out.sharedList[0];
    }
    if (st.design === 'paired') {
      if (!sc) return { error: 'Paired data need the column that names each individual, so Tally can match each one\'s measurements.', allLevels: out.allLevels };
      if (groups.length < 2) return { error: 'Tick at least two conditions below.', allLevels: out.allLevels };
      /* repeat measurements of one individual in one condition cannot be paired unless they are averaged first */
      const dupsHere = groups.reduce((acc, G) => acc + G.dups, 0);
      if (dupsHere && !avg) return { error: `${dupsHere} individual${dupsHere === 1 ? ' has' : 's have'} more than one value in a condition, so they cannot be matched. Tick "Average each individual first", or remove the repeats.`, allLevels: out.allLevels, dupIds: dupsHere };
      /* individuals measured in every chosen condition, in the order of the first */
      const maps = groups.map(G => new Map(G.raw.map(r => [r.id, r.v])));
      const ids = groups[0].raw.map(r => r.id).filter(id => maps.every(mp => mp.has(id)));
      out.pairsLeftOut = groups.reduce((acc, G) => acc + G.raw.length, 0) - groups.length * ids.length;
      out.groups = groups.map((G, c) => ({ name: G.name, values: ids.map(id => maps[c].get(id)), ids, blank: G.blank, text: G.text }));
      out.paired = true;
      const dups = groups.reduce((acc, G) => acc + G.dups, 0);
      if (dups) out.dupIds = dups;
    } else out.groups = groups;
    return out;
  }

  /* Two factors: the values in every combination of the levels of two columns. Repeat values of one
     individual in a combination are averaged when asked; an empty combination is refused. */
  function extractTwo(t) {
    if (st.value == null || st.group == null || st.factorB == null) return null;
    if (st.group === st.factorB) return { error: 'Choose two different columns for the two factors.' };
    const rows = D.rowsWhere(t, st.filters), vc = t.cols[st.value], ac = t.cols[st.group], bc = t.cols[st.factorB], sc = st.subject != null ? t.cols[st.subject] : null;
    const out = { groups: [], notes: [], dupIds: 0 }, label = (c, i) => String(c.cells[i]).trim(), aL = [], bL = [], by = new Map();
    for (const i of rows) {
      const a = label(ac, i), b = label(bc, i), v = D.parseNumber(vc.cells[i]);
      if (!a || !b || v === null) continue;
      if (!aL.includes(a)) aL.push(a);
      if (!bL.includes(b)) bL.push(b);
      const key = a + '\u0000' + b;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push({ v, i, id: (sc && label(sc, i)) || `row ${i + 2}` });   /* a blank ID is its own individual */
    }
    if (aL.length < 2 || bL.length < 2) return { error: 'Each factor needs at least two levels (after any filters).' };
    const allRows = [...by.values()].flat().map(r => r.i), reps = [];
    if (sc) for (const raw of by.values()) { const m = new Map(); for (const r of raw) { if (!m.has(r.id)) m.set(r.id, []); m.get(r.id).push(r.i); } for (const a of m.values()) if (a.length > 1) reps.push(a); }
    const avg = sc ? repeatMode(t, reps, allRows, out) : false;
    if (!sc) out.likelyId = likelyId(t, allRows, i => label(ac, i) + '\u0000' + label(bc, i));
    const missing = [], seen = new Map();
    out.cells = aL.map(a => bL.map(b => {
      let raw = by.get(a + '\u0000' + b) || [];
      if (!raw.length) { missing.push(`${a} with ${b}`); return []; }
      const count = new Map();
      for (const r of raw) count.set(r.id, (count.get(r.id) || 0) + 1);
      const dups = [...count.values()].filter(c => c > 1).length;
      out.dupIds += sc ? dups : 0;
      if (sc && dups && avg) { const acc = new Map(); for (const r of raw) { if (!acc.has(r.id)) acc.set(r.id, []); acc.get(r.id).push(r.v); } raw = [...acc.entries()].map(([id, vs]) => ({ v: S.mean(vs), id })); }
      for (const id of new Set(raw.map(r => r.id))) seen.set(id, (seen.get(id) || 0) + 1);
      out.groups.push({ name: `${a} · ${b}`, values: raw.map(r => r.v), ids: raw.map(r => r.id) });
      return raw.map(r => r.v);
    }));
    out.averaged = avg;
    const stop = repeatStop(out);
    if (stop) return stop;
    if (missing.length) return { error: `No values for ${missing.join('; ')}. Two-way ANOVA needs every combination of the two factors.` };
    if (sc) { out.sharedIds = [...seen.values()].filter(c => c > 1).length; out.sharedList = [...seen.keys()].filter(id => seen.get(id) > 1); out.sharedEx = out.sharedList[0]; }
    if (out.cells.flat().reduce((acc, c) => acc + c.length, 0) <= aL.length * bL.length) return { error: 'At least one combination needs two or more values, so the spread within combinations can be estimated.' };
    Object.assign(out, { aLevels: aL, bLevels: bL, aName: ac.name, bName: bc.name });
    return out;
  }

  /* ---------- dose-response ---------- */

  function extractDose(t) {
    if (st.x == null || st.y == null) return null;
    if (st.x === st.y) return { error: 'Choose two different columns.' };
    const rows = D.rowsWhere(t, st.filters), conc = [], resp = [];
    let left = 0, negative = 0;
    for (const i of rows) { const c = D.parseNumber(t.cols[st.x].cells[i]), r = D.parseNumber(t.cols[st.y].cells[i]); if (c === null || r === null) { left++; continue; } if (c < 0) { negative++; continue; } conc.push(c); resp.push(r); }
    if (negative) return { error: `${negative} concentration${negative === 1 ? ' is' : 's are'} below zero. Concentrations cannot be negative; if these are log values, give the concentrations themselves.` };
    return { dose: true, conc, resp, left, zeros: conc.filter(c => c === 0).length, xName: t.cols[st.x].name, yName: t.cols[st.y].name, n: conc.length };
  }

  function renderDose(parts, keep, t) {
    const infos = t.cols.map(D.columnInfo), step = [el('div', { class: 'row' },
      colSelect('Concentration (not its logarithm)', t, st.x, v => { st.x = v; render(); }, i => i.numbers > 0),
      colSelect('Response', t, st.y, v => { st.y = v; render(); }, i => i.numbers > 0))];
    const fl = el('div', { class: 'filters' }, el('span', { class: 'lbl', text: 'Only rows where' }));
    st.filters.forEach((fi, k) => {
      const levels = D.columnInfo(t.cols[fi.col]).levels;
      fl.append(el('span', { class: 'filter' }, el('b', { text: t.cols[fi.col].name }), ' is ',
        U.select({ ariaLabel: `${t.cols[fi.col].name}: the value to keep`, options: levels.map(l => [l, l]), value: fi.value, onChange: v => { fi.value = v; render(); } }), U.button('Remove', () => { st.filters.splice(k, 1); render(); }, 'link')));
    });
    const used = new Set([st.x, st.y, ...st.filters.map(x => x.col)]);
    const cand = t.cols.map((c, j) => [j, c.name]).filter(([j]) => !used.has(j) && infos[j].levels.length > 1 && infos[j].levels.length <= 50);
    if (cand.length) fl.append(U.select({ ariaLabel: 'Add a filter', options: [['', st.filters.length ? 'and another column…' : 'Add a filter (for example one compound)…'], ...cand], value: '', onChange: v => { if (v !== '') { const lv = infos[+v].levels; st.filters.push({ col: +v, value: lv[lv.length - 1] }); render(); } } }));
    step.push(fl);
    const data = extractDose(t);
    if (data && data.error) step.push(el('div', { class: 'msg warn', text: data.error }));
    if (data && !data.error) {
      if (data.left) step.push(el('p', { class: 'note', text: `${data.left} row${data.left === 1 ? '' : 's'} left out: a blank or text where a number was needed.` }));
      if (data.zeros) step.push(el('p', { class: 'note', text: `${data.zeros} value${data.zeros === 1 ? '' : 's'} at concentration 0 (controls) cannot go on a log scale and ${data.zeros === 1 ? 'is' : 'are'} left out of the fit. Use them to check the plateau.` }));
      step.push(el('div', { class: 'preview' }, U.kv([['Points', String(data.n - data.zeros)], ['Different concentrations above zero', String(new Set(data.conc.filter(c => c > 0)).size)]])));
    }
    parts.push(card('2. Your data', ...step));
    if (!data || data.error || data.n - data.zeros < 5) { if (data && !data.error) parts.push(el('p', { class: 'note', text: 'At least 5 points at concentrations above zero are needed.' })); return finish(parts, keep); }
    const rec = recommendFor({ question: 'dose', kind: 'continuous' }, { k: 1 });
    const [recCard, testId, blocked] = recommendation(rec, data, '3. Recommended analysis, and its assumptions');
    parts.push(recCard);
    if (blocked) { parts.push(el('div', { class: 'msg warn', text: 'This analysis cannot run on these data: see the assumption marked ×.' })); return finish(parts, keep); }
    parts.push(doseResult(testId, data, t));
    finish(parts, keep);
  }

  function doseResult(testId, data, t) {
    const th = app.th(), tdef = T.tests[testId], r = S.fourPL(data.conc, data.resp);
    if (!r.ok) return card('4. Result', el('div', { class: 'msg warn', text: `No curve is reported: ${r.message}` }));
    const name = r.hill < 0 ? 'IC50' : 'EC50', tq = S.tInv(0.975, r.df), ci = (v, e) => `${f(v)} (${f(v - tq * e)} to ${f(v + tq * e)})`;
    const line = `${name} = ${f(r.ec50)} (95% CI ${f(r.ciEC50[0])} to ${f(r.ciEC50[1])}); Hill slope ${f(r.hill, 3)}; R² = ${f(r.r2, 3)}`;
    const kids = [el('p', { class: 'stat', text: line }),
      el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, ['Parameter', 'Estimate (95% CI)'].map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, [['Bottom', ci(r.bottom, r.se.bottom)], ['Top', ci(r.top, r.se.top)], ['Hill slope', ci(r.hill, r.se.hill)], [`log10 ${name}`, ci(r.logEC50, r.se.logEC50)], [name, `${f(r.ec50)} (${f(r.ciEC50[0])} to ${f(r.ciEC50[1])})`]]
          .map(([a, b]) => el('tr', {}, el('th', { scope: 'row', text: a }), el('td', { text: b })))))];
    const interp = `Half of the change from bottom (${f(r.bottom)}) to top (${f(r.top)}) is reached at a concentration of ${f(r.ec50)}${r.hill < 0 ? ', where the response has fallen halfway' : ''}. The interval is calculated on the log scale, so it is not symmetric around the ${name}. ${r.n} points from ${new Set(r.x).size} concentrations; ${r.df} degrees of freedom.`;
    kids.push(el('p', { class: 'interp', text: interp }));
    for (const w of r.warnings) kids.push(el('div', { class: 'msg warn', text: w }));
    const fig = th2 => C.doseResponse(r, th2, 560, 340, { xTitle: data.xName, yTitle: data.yName });
    const exportFig = (kind, dpi) => { const svg = fig(C.THEMES.light).svg.replace(/ data-tip="[^"]*"/g, '').replace(/<circle [^>]*fill="transparent"[^>]*\/>/g, ''); if (kind === 'svg') app.saveFile('Tally figure.svg', svg, 'image/svg+xml'); else app.savePng('Tally figure.png', svg, dpi); };
    kids.push(el('div', { class: 'figwrap' }, U.chartBox(fig(th)), el('div', { class: 'btns' }, U.button('Save figure as SVG', () => exportFig('svg')), U.button('PNG, 300 dpi', () => exportFig('png', 300)), U.button('PNG, 600 dpi', () => exportFig('png', 600)))));
    const where = st.filters.map(x => `${t.cols[x.col].name} ${x.value}`).join(', ');
    const names = `${data.yName} against ${data.xName}${where ? ` (${where})` : ''}, ${r.n} points`;
    const methods = tdef.methods.replace('{groups}', () => names).replace(/\{name\}/g, name).replace('{alpha}', String(ALPHA)) + ` Analysed in Tally ${S.VERSION} (Oscail Office).`;
    kids.push(el('div', { class: 'methods' }, el('h4', { text: 'For your methods section' }), el('p', { text: methods }), U.button('Copy the result and methods', () => app.copy(`${line}\n${interp}\n\n${methods}`))));
    kids.push(el('p', { class: 'note', text: `Decision rules ${RULES}; engine ${r.method}.` }));
    return card('4. Result', ...kids);
  }

  /* ---------- agreement ---------- */

  /* Two columns rating or measuring the same individuals (rows). Measurements and counts become numbers for
     Bland-Altman; categories and scores become a square table of the two raters' counts for kappa. */
  function extractAgreement(t) {
    if (st.x == null || st.y == null || !st.kind) return null;
    if (st.x === st.y) return { error: 'Choose two different columns.' };
    const rows = D.rowsWhere(t, st.filters), A = t.cols[st.x], B = t.cols[st.y], out = { agree: true, aName: A.name, bName: B.name, left: 0 };
    if (st.kind === 'continuous' || st.kind === 'counts') {
      const a = [], b = [], ids = [];
      for (const i of rows) { const u = D.parseNumber(A.cells[i]), v = D.parseNumber(B.cells[i]); if (u === null || v === null) { out.left++; continue; } a.push(u); b.push(v); ids.push(`row ${i + 2}`); }
      out.groups = [{ name: A.name, values: a, ids }, { name: B.name, values: b, ids }];
      out.n = a.length;
      return out;
    }
    const a = [], b = [];
    for (const i of rows) { const u = String(A.cells[i]).trim(), v = String(B.cells[i]).trim(); if (!u || !v) { out.left++; continue; } a.push(u); b.push(v); }
    let levels = [...new Set([...a, ...b])];
    const numeric = levels.every(l => D.parseNumber(l) !== null);
    if (st.kind === 'ordinal' && !numeric) return { error: `Weighted kappa needs scores written as numbers, so their order is certain. These include ${levels.filter(l => D.parseNumber(l) === null).slice(0, 4).join(', ')}. Recode them as numbers, or choose "Categories".` };
    if (numeric) levels = levels.sort((p, q) => D.parseNumber(p) - D.parseNumber(q));
    if (levels.length < 2) return { error: 'The two columns use only one category between them, so there is nothing to agree or disagree on.' };
    if (levels.length > 30) return { error: `The two columns hold ${levels.length} different values. Kappa is for a small number of categories; for measurements, choose "Measurements".` };
    out.levels = levels;
    out.table = levels.map(r => levels.map(c => a.filter((u, i) => u === r && b[i] === c).length));
    out.n = a.length;
    return out;
  }

  function renderAgreement(parts, keep, t) {
    const step = [el('div', { class: 'row' },
      colSelect('First method or rater', t, st.x, v => { st.x = v; render(); }, i => i.kind !== 'empty'),
      colSelect('Second method or rater', t, st.y, v => { st.y = v; render(); }, i => i.kind !== 'empty'))];
    step.push(el('p', { class: 'q', text: 'What kind of values are these?' }), choice('k', [
      ['continuous', 'Measurements', 'Two instruments or methods measuring the same thing (weight, concentration).'],
      ['counts', 'Counts', 'Two people counting the same thing (colonies, cells).'],
      ['ordinal', 'Scores', 'Two raters scoring on an ordered scale (damage 0 to 5).'],
      ['categories', 'Categories', 'Two raters sorting into categories with no order (cell type, phenotype).'],
    ], st.kind, v => { st.kind = v; st.chosen = null; render(); }));
    const data = extractAgreement(t);
    if (data && data.error) step.push(el('div', { class: 'msg warn', text: data.error }));
    if (data && !data.error) {
      if (data.left) step.push(el('p', { class: 'note', text: `${data.left} row${data.left === 1 ? '' : 's'} left out: a value missing from one of the two columns${data.groups ? ', or not a number' : ''}.` }));
      if (data.table) step.push(el('div', { class: 'preview' }, el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, [`${data.aName} \\ ${data.bName}`, ...data.levels].map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, data.table.map((r, i) => el('tr', {}, el('th', { scope: 'row', text: data.levels[i] }), ...r.map(v => el('td', { text: String(v) }))))))));
      else step.push(el('div', { class: 'preview' }, U.kv([['Individuals measured by both', String(data.n)]])));
    }
    parts.push(card('2. Your data', ...step));
    if (!data || data.error || data.n < 3) { if (data && !data.error) parts.push(el('p', { class: 'note', text: 'At least 3 individuals measured by both are needed.' })); return finish(parts, keep); }
    const rec = recommendFor({ question: 'agree', kind: st.kind }, { k: 2 });
    const [recCard, testId, blocked] = recommendation(rec, data, '3. Recommended analysis, and its assumptions');
    parts.push(recCard);
    if (blocked) { parts.push(el('div', { class: 'msg warn', text: 'This analysis cannot run on these data: see the assumption marked ×.' })); return finish(parts, keep); }
    parts.push(agreementResult(testId, data, t));
    finish(parts, keep);
  }

  function agreementResult(testId, data, t) {
    const th = app.th(), tdef = T.tests[testId], kids = [];
    const where = st.filters.map(x => `${t.cols[x.col].name} ${x.value}`).join(', '), names = `${data.aName} and ${data.bName} (${where ? where + '; ' : ''}n = ${data.n})`;
    let line, interp, fig = null;
    if (testId === 'blandaltman') {
      const r = S.blandAltman(data.groups[0].values, data.groups[1].values);
      if (!r.ok) return card('4. Result', el('div', { class: 'msg warn', text: r.message }));
      line = `Bias ${f(r.bias)} (95% CI ${f(r.biasCi[0])} to ${f(r.biasCi[1])}); 95% limits of agreement ${f(r.loa[0])} (${f(r.loaCi[0][0])} to ${f(r.loaCi[0][1])}) to ${f(r.loa[1])} (${f(r.loaCi[1][0])} to ${f(r.loaCi[1][1])})`;
      interp = `On average ${data.bName} read ${f(Math.abs(r.bias))} ${r.bias >= 0 ? 'higher' : 'lower'} than ${data.aName}. For about 95% of individuals, ${data.bName} minus ${data.aName} is expected to lie between ${f(r.loa[0])} and ${f(r.loa[1])}. Whether that is close enough is a scientific judgement: compare the limits with the largest difference that would not matter for your purpose.`
        + (r.trend && r.trend.p < ALPHA ? ` The difference changes with the size of the measurement (slope ${f(r.trend.slope, 3)}, ${pEq(r.trend.p)}), so a single bias and pair of limits describe the agreement poorly; consider the ratio of the methods (log scale) instead.` : '');
      const mk = th2 => C.blandAltmanPlot(r, th2, 560, 340, { tips: data.groups[0].ids, yTitle: `${data.bName} − ${data.aName}` });
      fig = mk;
    } else {
      const r = S.cohenKappa(data.table, { weights: testId === 'wkappa' ? 'linear' : 'none', scores: data.levels.map(D.parseNumber).every(v => v !== null) ? data.levels.map(D.parseNumber) : null });
      if (!r.ok) return card('4. Result', el('div', { class: 'msg warn', text: r.message }));
      line = `${r.name}: κ = ${f(r.kappa, 3)} (95% CI ${f(r.ci[0], 3)} to ${f(r.ci[1], 3)}), z = ${f(r.z, 2)}, ${pEq(r.p)}`;
      interp = `The raters agreed on ${f(100 * r.observed, 1)}% ${testId === 'wkappa' ? '(counting near misses as partial agreement) ' : ''}where chance alone would give ${f(100 * r.expected, 1)}%. Kappa rescales this so 0 is chance and 1 is perfect agreement: ${f(r.kappa, 2)}. If the raters really agreed only by chance, kappa at least this far from 0 would arise in ${r.p < 0.001 ? 'fewer than 1 in 1,000 studies' : `about ${f(100 * r.p, 1)}% of studies`} like this (${pEq(r.p)}); a p value says nothing about whether the agreement is good enough.`;
    }
    kids.push(el('p', { class: 'stat', text: line }), el('p', { class: 'interp', text: interp }));
    if (fig) {
      const exportFig = (kind, dpi) => { const svg = fig(C.THEMES.light).svg.replace(/ data-tip="[^"]*"/g, '').replace(/<circle [^>]*fill="transparent"[^>]*\/>/g, ''); if (kind === 'svg') app.saveFile('Tally figure.svg', svg, 'image/svg+xml'); else app.savePng('Tally figure.png', svg, dpi); };
      kids.push(el('div', { class: 'figwrap' }, U.chartBox(fig(th)), el('div', { class: 'btns' }, U.button('Save figure as SVG', () => exportFig('svg')), U.button('PNG, 300 dpi', () => exportFig('png', 300)), U.button('PNG, 600 dpi', () => exportFig('png', 600)))));
    }
    const methods = tdef.methods.replace('{groups}', names).replace('{alpha}', String(ALPHA)) + ` Analysed in Tally ${S.VERSION} (Oscail Office).`;
    kids.push(el('div', { class: 'methods' }, el('h4', { text: 'For your methods section' }), el('p', { text: methods }), U.button('Copy the result and methods', () => app.copy(`${line}\n${interp}\n\n${methods}`))));
    kids.push(el('p', { class: 'note', text: `Decision rules ${RULES}.` }));
    return card('4. Result', ...kids);
  }

  /* ---------- survival ---------- */

  /* Times, event markers and groups from one row per individual. st.value: time; st.x: event column; st.yes:
     the value that means the event happened (every other value is censored); st.group: optional groups. */
  function extractSurvival(t) {
    if (st.value == null || st.x == null) return null;
    const rows = D.rowsWhere(t, st.filters), tc = t.cols[st.value], ec = t.cols[st.x], gc = st.group != null ? t.cols[st.group] : null;
    const label = (c, i) => String(c.cells[i]).trim(), levels = [...new Set(rows.map(i => label(ec, i)).filter(Boolean))];
    if (levels.length < 1) return { error: 'The event column is empty.' };
    if (levels.length > 2) return { error: `The event column needs two values (the event, and censored), but it has ${levels.length} (${levels.slice(0, 6).join(', ')}).` };
    /* the event value is the one chosen, or an unmistakable one (1, yes, dead, died, death, event); otherwise the user must choose */
    const obvious = levels.find(l => ['1', 'yes', 'dead', 'died', 'death', 'event'].includes(l.toLowerCase()));
    const yes = levels.includes(st.yes) ? st.yes : obvious || null;
    const out = { surv: true, eventLevels: levels, yes, groups: [], left: 0, negative: 0 }, by = new Map();
    if (yes === null) return Object.assign(out, { needsEvent: true });
    for (const i of rows) {
      const time = D.parseNumber(tc.cells[i]), e = label(ec, i), g = gc ? label(gc, i) : tc.name;
      if (time === null || !e || !g) { out.left++; continue; }
      if (time < 0) { out.negative++; continue; }
      if (!by.has(g)) by.set(g, { name: g, times: [], events: [] });
      by.get(g).times.push(time); by.get(g).events.push(e === yes ? 1 : 0);
    }
    if (out.negative) return { error: `${out.negative} time${out.negative === 1 ? ' is' : 's are'} below zero. Times must be measured from the start, so they cannot be negative.` };
    out.allLevels = [...by.keys()];
    const keep = st.levels ? st.levels.filter(l => by.has(l)) : out.allLevels;
    out.groups = keep.map(l => by.get(l));
    return out;
  }

  function renderSurvival(parts, keep, t) {
    const step = [], infos = t.cols.map(D.columnInfo);
    step.push(el('div', { class: 'row' },
      colSelect('Time (to the event, or to the last check)', t, st.value, v => { st.value = v; render(); }, i => i.numbers > 0),
      colSelect('Event or censored', t, st.x, v => { st.x = v; st.yes = null; render(); }, i => i.kind !== 'empty' && i.levels.length <= 10),
      colSelect('Groups (optional)', t, st.group, v => { st.group = v; st.levels = null; render(); }, i => i.kind !== 'empty' && i.levels.length <= 50, 'None: one group')));
    const fl = el('div', { class: 'filters' }, el('span', { class: 'lbl', text: 'Only rows where' }));
    st.filters.forEach((fi, k) => {
      const levels = D.columnInfo(t.cols[fi.col]).levels;
      fl.append(el('span', { class: 'filter' }, el('b', { text: t.cols[fi.col].name }), ' is ',
        U.select({ ariaLabel: `${t.cols[fi.col].name}: the value to keep`, options: levels.map(l => [l, l]), value: fi.value, onChange: v => { fi.value = v; render(); } }), U.button('Remove', () => { st.filters.splice(k, 1); render(); }, 'link')));
    });
    const used = new Set([st.value, st.x, st.group, ...st.filters.map(x => x.col)]);
    const cand = t.cols.map((c, j) => [j, c.name]).filter(([j]) => !used.has(j) && infos[j].levels.length > 1 && infos[j].levels.length <= 50);
    if (cand.length) fl.append(U.select({ ariaLabel: 'Add a filter', options: [['', st.filters.length ? 'and another column…' : 'Add a filter…'], ...cand], value: '', onChange: v => { if (v !== '') { const lv = infos[+v].levels; st.filters.push({ col: +v, value: lv[lv.length - 1] }); render(); } } }));
    step.push(fl);
    const data = extractSurvival(t);
    if (data && data.error) step.push(el('div', { class: 'msg warn', text: data.error }));
    if (data && !data.error) {
      step.push(U.select({ label: 'The value that means the event happened (every other value is censored)', options: [...(data.yes === null ? [['', 'Choose…']] : []), ...data.eventLevels.map(o => [o, o])], value: data.yes === null ? '' : data.yes, onChange: v => { st.yes = v || null; render(); } }));
      if (data.needsEvent) { parts.push(card('2. Your data', ...step)); parts.push(el('p', { class: 'note', text: 'Choose the value that means the event happened.' })); return finish(parts, keep); }
      if (st.group != null) {
        const chosen = st.levels || data.allLevels;
        step.push(el('div', { class: 'ctl' }, el('span', { class: 'lbl', text: 'Groups to include' }),
          el('div', { class: 'ticks' }, data.allLevels.map(l => U.check({ label: l, checked: chosen.includes(l), onChange: on => { const cur = st.levels || data.allLevels.slice(); st.levels = on ? data.allLevels.filter(x => cur.includes(x) || x === l) : cur.filter(x => x !== l); render(); } })))));
      }
      if (data.left) step.push(el('p', { class: 'note', text: `${data.left} row${data.left === 1 ? '' : 's'} left out: a blank or text time, or a blank event or group.` }));
      step.push(el('div', { class: 'preview' }, U.kv(data.groups.map(g => [g.name, `n = ${g.times.length}; ${g.events.reduce((p, q) => p + q, 0)} events, ${g.events.filter(e => !e).length} censored`]))));
    }
    parts.push(card('2. Your data', ...step));
    if (!data || data.error || !data.groups.length || data.groups.some(g => !g.times.length)) { if (data && !data.error) parts.push(el('p', { class: 'note', text: 'Choose the time and event columns.' })); return finish(parts, keep); }
    const rec = recommendFor({ question: 'surv', kind: 'time' }, { k: data.groups.length });
    const [recCard, testId, blocked] = recommendation(rec, data, '3. Recommended analysis, and its assumptions');
    parts.push(recCard);
    if (blocked) { parts.push(el('div', { class: 'msg warn', text: 'This analysis cannot run on these data: see the assumption marked ×.' })); return finish(parts, keep); }
    parts.push(survivalResult(testId, data, t));
    finish(parts, keep);
  }

  const timeText = v => (v === Infinity ? 'not reached' : Number.isNaN(v) ? 'not estimable' : f(v));
  function survivalResult(testId, data, t) {
    const th = app.th(), tdef = T.tests[testId], unit = t.cols[st.value].name;
    const km = data.groups.map(g => ({ g, r: S.kaplanMeier(g.times, g.events) })), lr = data.groups.length > 1 ? S.logRank(data.groups) : null;
    const bad = km.find(x => !x.r.ok);
    if (bad) return card('4. Result', el('div', { class: 'msg warn', text: bad.r.message }));
    const kids = [];
    if (lr) kids.push(el('p', { class: 'stat', text: lr.ok ? `Log-rank test: χ² = ${f(lr.chi2, 3)}, df = ${lr.df}, ${pEq(lr.p)}` : lr.message }));
    kids.push(el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, ['Group', 'Individuals', 'Events', 'Median time (95% CI)', ...(lr && lr.ok ? ['Observed', 'Expected'] : [])].map(h => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, km.map(({ g, r }, i) => el('tr', {}, el('th', { scope: 'row', text: g.name }), el('td', { text: String(r.n) }), el('td', { text: String(r.nEvents) }),
        el('td', { text: `${timeText(r.median)} (${timeText(r.medianCi[0])} to ${timeText(r.medianCi[1])})` }),
        ...(lr && lr.ok ? [el('td', { text: String(lr.observed[i]) }), el('td', { text: f(lr.expected[i], 2) })] : []))))));
    const pWords = p => `If the groups really had the same survival, a difference at least this large would arise in ${p < 0.001 ? 'fewer than 1 in 1,000 experiments' : `about ${f(100 * p, p < 0.01 ? 2 : 1)}% of experiments`} like this (${pEq(p)}).`;
    const interp = (lr && lr.ok ? `Observed against expected events (if survival were the same): ${km.map(({ g }, i) => `${g.name} ${lr.observed[i]} against ${f(lr.expected[i], 1)}`).join('; ')}. ` + pWords(lr.p) : '')
      + ` The median is the estimated time by which half would have had the event; "not reached" means fewer than half had it by the end of follow-up.`;
    kids.push(el('p', { class: 'interp', text: interp.trim() }));
    const curves = light => km.map(({ g, r }) => ({ name: g.name, steps: r.steps, censored: r.censored, end: C.maxOf(g.times), tip: `${g.name}: median ${timeText(r.median)}` }));
    const exportFig = (kind, dpi) => { const svg = C.survival(curves(), C.THEMES.light, 560, 340, { xTitle: unit }).svg.replace(/ data-tip="[^"]*"/g, ''); if (kind === 'svg') app.saveFile('Tally figure.svg', svg, 'image/svg+xml'); else app.savePng('Tally figure.png', svg, dpi); };
    kids.push(el('div', { class: 'figwrap' }, U.chartBox(C.survival(curves(), th, 560, 340, { xTitle: unit })),
      el('div', { class: 'btns' }, U.button('Save figure as SVG', () => exportFig('svg')), U.button('PNG, 300 dpi', () => exportFig('png', 300)), U.button('PNG, 600 dpi', () => exportFig('png', 600)))));
    const where = st.filters.map(x => `${t.cols[x.col].name} ${x.value}`).join(', ');
    const names = `${unit} in ${km.map(({ g, r }) => `${g.name} (n = ${r.n}, ${r.nEvents} events)`).join(', ')}${where ? ` (${where})` : ''}`;
    const base = lr ? tdef.methods.replace('{test}', () => 'Groups were compared with the log-rank test (chi-square approximation)') : tdef.methods.replace(/\s*\{test\} \(α = \{alpha\}\)\./, '');
    const methods = base.replace('{groups}', () => names).replace('{alpha}', String(ALPHA)) + ` Analysed in Tally ${S.VERSION} (Oscail Office).`;
    kids.push(el('div', { class: 'methods' }, el('h4', { text: 'For your methods section' }), el('p', { text: methods }),
      U.button('Copy the result and methods', () => app.copy(`${lr && lr.ok ? `Log-rank test: χ² = ${f(lr.chi2, 3)}, df = ${lr.df}, ${pEq(lr.p)}\n` : ''}${interp.trim()}\n\n${methods}`))));
    kids.push(el('p', { class: 'note', text: `Decision rules ${RULES}; engine ${km[0].r.method}${lr ? ', ' + lr.method : ''}.` }));
    return card('4. Result', ...kids);
  }

  /* ---------- yes-or-no and category outcomes ---------- */

  /* A table of counts (groups by outcomes), from one row per individual or from typed counts. For paired data,
     each individual's outcome in each condition. For an expected ratio, one count per category. */
  function extractCounts(t) {
    const out = { counts: true, notes: [] };
    const label = (c, i) => String(c.cells[i]).trim();
    if (st.layout === 'counts') {
      if (st.group == null || !st.wide.length) return null;
      const rows = D.rowsWhere(t, st.filters).filter(i => label(t.cols[st.group], i));
      const names = rows.map(i => label(t.cols[st.group], i)), counts = rows.map(i => st.wide.map(j => D.parseNumber(t.cols[j].cells[i])));
      if (counts.some(r => r.some(v => v === null || !Number.isInteger(v) || v < 0))) return { error: 'Every count must be a whole number of zero or more. Check the count columns for blanks, text or decimals.' };
      if (new Set(names).size !== names.length) return { error: 'Each group needs exactly one row of counts, but some names appear more than once. Add a filter, or combine the rows.' };
      if (st.question === 'expected') { if (st.wide.length !== 1) return { error: 'Choose one column of counts.' }; out.categories = names; out.observed = counts.map(r => r[0]); return out; }
      out.groupNames = names; out.outcomes = st.wide.map(j => t.cols[j].name); out.table = counts;
      return yesFirst(out);
    }
    if (st.value == null) return null;
    const rows = D.rowsWhere(t, st.filters).filter(i => label(t.cols[st.value], i)), oc = t.cols[st.value];
    if (st.question === 'expected') {
      const m = new Map();
      for (const i of rows) { const v = label(oc, i); m.set(v, (m.get(v) || 0) + 1); }
      out.categories = [...m.keys()]; out.observed = [...m.values()];
      return out;
    }
    if (st.group == null) return null;
    const gc = t.cols[st.group], sc = st.subject != null ? t.cols[st.subject] : null;
    out.allLevels = [...new Set(rows.map(i => label(gc, i)).filter(Boolean))];
    const levels = st.levels ? st.levels.filter(l => out.allLevels.includes(l)) : out.allLevels, keep = rows.filter(i => levels.includes(label(gc, i)));
    const outcomes = [...new Set(keep.map(i => label(oc, i)))];
    out.outcomes = outcomes;
    if (st.design === 'paired') {
      if (!sc) return { error: 'Paired yes-or-no data need the column that names each individual, so Tally can match each one\'s outcomes.', allLevels: out.allLevels };
      if (outcomes.length !== 2) return { error: `Paired outcomes must be yes or no, but this column has ${outcomes.length} different values (${outcomes.slice(0, 6).join(', ')}).`, allLevels: out.allLevels };
      const by = new Map();
      for (const i of keep) {
        const id = label(sc, i), g = label(gc, i);
        if (!id) continue;
        if (!by.has(id)) by.set(id, new Map());
        if (by.get(id).has(g)) return { error: `Individual ${id} has more than one outcome in ${g}. Each individual needs one outcome per condition.`, allLevels: out.allLevels };
        by.get(id).set(g, label(oc, i));
      }
      const yes = outcomes.includes(st.yes) ? st.yes : outcomes[0];
      const complete = [...by.entries()].filter(([, m]) => levels.every(l => m.has(l)));
      out.left = by.size - complete.length;
      out.matrix = complete.map(([, m]) => levels.map(l => (m.get(l) === yes ? 1 : 0)));
      out.ids = complete.map(([id]) => id);
      out.groupNames = levels; out.outcomes = [yes, outcomes.find(o => o !== yes)];
      out.table = levels.map((_, j) => { const y = out.matrix.reduce((acc, r) => acc + r[j], 0); return [y, out.matrix.length - y]; });
      if (levels.length === 2) { const c = (u, v) => out.matrix.filter(r => r[0] === u && r[1] === v).length; out.pairs = [[c(1, 1), c(1, 0)], [c(0, 1), c(0, 0)]]; }
      out.paired = true;
      return out;
    }
    out.groupNames = levels;
    out.table = levels.map(l => outcomes.map(o => keep.filter(i => label(gc, i) === l && label(oc, i) === o).length));
    if (!sc) out.likelyId = likelyId(t, keep, i => label(gc, i));
    if (sc) {
      const seen = new Map(), dup = new Set(), shared = new Set();
      for (const i of keep) { const id = label(sc, i), g = label(gc, i); if (!id) continue; if (seen.has(id)) { if (seen.get(id).has(g)) dup.add(id); else shared.add(id); seen.get(id).add(g); } else seen.set(id, new Set([g])); }
      if (shared.size) { out.sharedIds = shared.size; out.sharedList = [...shared]; out.sharedEx = out.sharedList[0]; }
      if (dup.size) return { error: `${dup.size} individual${dup.size === 1 ? ' appears' : 's appear'} more than once in a group. Each individual must be counted once; add a filter (for example one day).`, allLevels: out.allLevels };
    }
    return yesFirst(out);
  }
  /* The outcome counted as "yes" comes first, so proportions and odds ratios are of that outcome. */
  function yesFirst(out) {
    if (out.outcomes.length !== 2) return out;
    const j = out.outcomes.indexOf(st.yes);
    if (j === 1) { out.outcomes = [out.outcomes[1], out.outcomes[0]]; out.table = out.table.map(r => [r[1], r[0]]); }
    return out;
  }
  /* "3:1", "9 : 3 : 3 : 1" or "1/1" as shares, or null. */
  const parseRatio = text => { const v = String(text || '').split(/[:/,\s]+/).filter(Boolean).map(D.parseNumber); return v.length >= 2 && v.every(x => x !== null && x > 0) ? v : null; };

  function countsPreview(data) {
    if (st.question === 'expected') {
      return el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, ['Category', 'Count'].map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, data.categories.map((c, i) => el('tr', {}, el('th', { scope: 'row', text: c }), el('td', { text: String(data.observed[i]) })))));
    }
    const tot = data.table.map(r => r.reduce((p, q) => p + q, 0));
    return el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, [st.design === 'paired' ? 'Condition' : 'Group', ...data.outcomes, 'Total'].map(h => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, data.table.map((r, i) => el('tr', {}, el('th', { scope: 'row', text: data.groupNames[i] }),
        ...r.map(v => el('td', { text: `${v}${tot[i] ? ` (${f(100 * v / tot[i], 1)}%)` : ''}` })), el('td', { text: String(tot[i]) })))));
  }

  /* Steps 3 to 6 for proportions and expected ratios: the outcome is chosen from the data, so there is no
     "what kind of numbers" step. */
  function renderCounts(parts, keep, t) {
    const step3 = [], infos = t.cols.map(D.columnInfo), exp = st.question === 'expected';
    if (st.layout === null) st.layout = 'long';
    if (st.design !== 'paired') step3.push(U.segmented({ label: 'How the table is laid out', options: [['long', 'One row per individual, with its outcome'], ['counts', exp ? 'One row per category, with its count' : 'One row per group, a column of counts per outcome']], value: st.layout,
      onChange: v => { st.layout = v; st.wide = []; st.value = null; st.chosen = null; render(); } }));
    if (st.layout === 'long') {
      step3.push(el('div', { class: 'row' },
        colSelect('Outcome (for example alive or dead)', t, st.value, v => { st.value = v; st.yes = null; render(); }, i => i.kind !== 'empty' && i.levels.length <= 50),
        exp ? null : colSelect(st.design === 'paired' ? 'Conditions (the column naming them)' : 'Groups (the column naming them)', t, st.group, v => { st.group = v; st.levels = null; render(); }, i => i.kind !== 'empty' && i.levels.length <= 50),
        exp ? null : colSelect(st.design === 'paired' ? 'Individuals (ID column, needed to pair)' : 'Individuals (ID column, optional)', t, st.subject, v => { st.subject = v; render(); }, i => i.kind !== 'empty', 'None')));
    } else {
      step3.push(el('div', { class: 'row' }, colSelect(exp ? 'Categories (the column naming them)' : 'Groups (the column naming them)', t, st.group, v => { st.group = v; render(); }, i => i.kind !== 'empty')));
      if (exp) step3.push(el('div', { class: 'row' }, colSelect('Counts', t, st.wide[0] === undefined ? null : st.wide[0], v => { st.wide = v === null ? [] : [v]; render(); }, i => i.numbers > 0)));
      else step3.push(el('div', { class: 'ctl' }, el('span', { class: 'lbl', text: 'Count columns (one per outcome)' }),
        el('div', { class: 'ticks' }, t.cols.map((c, j) => infos[j].numbers ? U.check({ label: c.name, checked: st.wide.includes(j), onChange: on => { st.wide = on ? [...st.wide, j] : st.wide.filter(x => x !== j); st.yes = null; render(); } }) : null))));
    }
    const fl = el('div', { class: 'filters' }, el('span', { class: 'lbl', text: 'Only rows where' }));
    st.filters.forEach((fi, k) => {
      const levels = D.columnInfo(t.cols[fi.col]).levels;
      fl.append(el('span', { class: 'filter' }, el('b', { text: t.cols[fi.col].name }), ' is ',
        U.select({ ariaLabel: `${t.cols[fi.col].name}: the value to keep`, options: levels.map(l => [l, l]), value: fi.value, onChange: v => { fi.value = v; render(); } }), U.button('Remove', () => { st.filters.splice(k, 1); render(); }, 'link')));
    });
    const used = new Set([st.value, st.group, st.subject, ...st.wide, ...st.filters.map(x => x.col)]);
    const cand = t.cols.map((c, j) => [j, c.name]).filter(([j]) => !used.has(j) && infos[j].levels.length > 1 && infos[j].levels.length <= 50);
    if (cand.length) fl.append(U.select({ ariaLabel: 'Add a filter', options: [['', st.filters.length ? 'and another column…' : 'Add a filter (for example one day)…'], ...cand], value: '', onChange: v => { if (v !== '') { const lv = infos[+v].levels; st.filters.push({ col: +v, value: lv[lv.length - 1] }); render(); } } }));
    step3.push(fl);
    const data = extractCounts(t);
    if (data && data.allLevels && st.layout === 'long') {
      const chosen = st.levels || data.allLevels;
      step3.push(el('div', { class: 'ctl' }, el('span', { class: 'lbl', text: st.design === 'paired' ? 'Conditions to include' : 'Groups to include' }),
        el('div', { class: 'ticks' }, data.allLevels.map(l => U.check({ label: l, checked: chosen.includes(l), onChange: on => { const cur = st.levels || data.allLevels.slice(); st.levels = on ? data.allLevels.filter(x => cur.includes(x) || x === l) : cur.filter(x => x !== l); st.chosen = null; render(); } })))));
    }
    if (!exp && st.design !== 'paired' && st.layout === 'long') step3.push(...repeatsBlock(data));
    if (data && data.error) step3.push(el('div', { class: 'msg warn', text: data.error }));
    let ratio = null;
    if (data && !data.error) {
      if (!exp && data.outcomes.length === 2) step3.push(U.select({ label: 'The outcome counted as "yes" (the one whose proportion is reported)', options: data.outcomes.map(o => [o, o]), value: data.outcomes[0], onChange: v => { st.yes = v; render(); } }));
      if (exp) {
        step3.push(el('p', { class: 'note', text: `Categories, in this order: ${data.categories.join(', ')}.` }),
          U.field({ label: 'The expected ratio, in the same order', value: st.ratio, placeholder: 'for example 3:1', onChange: v => { st.ratio = v; st.chosen = null; render(); } }));
        ratio = parseRatio(st.ratio);
        if (st.ratio && (!ratio || ratio.length !== data.categories.length)) step3.push(el('div', { class: 'msg warn', text: `Give one positive number per category (${data.categories.length}), separated by colons, for example ${data.categories.map(() => '1').join(':')}.` }));
      }
      if (data.left) step3.push(el('p', { class: 'note', text: `${data.left} individual${data.left === 1 ? ' was' : 's were'} not scored in every condition and ${data.left === 1 ? 'is' : 'are'} left out.` }));
      step3.push(el('div', { class: 'preview' }, countsPreview(data)));
    }
    parts.push(card(`${sn(3)}. Your data`, ...step3));
    const ready = data && !data.error && (exp ? data.categories.length >= 2 && ratio && ratio.length === data.categories.length
      : data.groupNames.length >= 2 && data.outcomes.length >= 2 && (!data.paired || data.matrix.length >= 1));
    if (!ready) { if (data && !data.error) parts.push(el('p', { class: 'note', text: exp ? 'Choose the outcome column (at least two categories) and type the expected ratio.' : 'Choose at least two groups and an outcome with at least two values.' })); return finish(parts, keep); }
    data.ratio = ratio;
    const outcomes = exp ? data.categories.length : data.outcomes.length;
    const rec = recommendFor(Object.assign({}, st, { kind: outcomes > 2 ? 'categories' : 'binary' }), { k: exp ? 1 : data.groupNames.length, outcomes });
    if (rec.unsupported) { parts.push(card(`${sn(4)}. Recommended test`, el('div', { class: 'msg warn', text: rec.unsupported }))); return finish(parts, keep); }
    const [recCard, testId, blocked] = recommendation(rec, data, `${sn(4)}. Recommended test, and its assumptions`);
    parts.push(recCard);
    if (blocked) { parts.push(el('div', { class: 'msg warn', text: 'This test cannot run on these data: see the assumption marked ×.' })); return finish(parts, keep); }
    parts.push(countsResult(testId, runCounts(testId, data), data, t));
    finish(parts, keep);
  }

  function runCounts(testId, data) {
    const names = data.groupNames;
    switch (testId) {
      case 'fisher': return { r: S.fisherExact(data.table) };
      case 'chisq': {
        const r = S.chiSquare(data.table), pairs = [];
        if (r.ok && data.outcomes.length === 2 && names.length > 2) {
          for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) pairs.push({ a: names[i], b: names[j], r: S.fisherExact([data.table[j], data.table[i]]) });   /* odds of yes in b relative to a, as the row reads */
          const adj = S.holm(pairs.map(p => (p.r.ok ? p.r.p : 1)));
          pairs.forEach((p, i) => { p.adj = adj[i]; });
        }
        return { r, pairs };
      }
      case 'mcnemar': return { r: S.mcnemar(data.pairs) };
      case 'cochranq': {
        const r = S.cochranQ(data.matrix), pairs = [];
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
          const c = (u, v) => data.matrix.filter(m => m[i] === u && m[j] === v).length;
          pairs.push({ a: names[i], b: names[j], r: S.mcnemar([[c(1, 1), c(1, 0)], [c(0, 1), c(0, 0)]]), pa: c(1, 1) + c(1, 0), pb: c(1, 1) + c(0, 1) });
        }
        const adj = S.holm(pairs.map(p => (p.r.ok ? p.r.p : 1)));
        pairs.forEach((p, i) => { p.adj = adj[i]; });
        return { r, pairs };
      }
      case 'binomial': { const tot = data.ratio.reduce((p, q) => p + q, 0); return { r: S.binomialTest(data.observed[0], data.observed[0] + data.observed[1], data.ratio[0] / tot) }; }
      case 'chisqgof': return { r: S.chiSquareGof(data.observed, data.ratio) };
    }
    return { r: { ok: false, message: 'Not built.' } };
  }
  const pct = v => `${f(100 * v, 1)}%`;
  function countsInterpret(testId, res, data) {
    const r = res.r;
    if (!r.ok) return r.message;
    const pWords = (p, what) => `If ${what}, a result at least this far from it would arise in ${p < 0.001 ? 'fewer than 1 in 1,000 experiments' : `about ${f(100 * p, p < 0.01 ? 2 : 1)}% of experiments`} like this (${pEq(p)}).`;
    const [g1, g2] = data.groupNames || [], yes = data.outcomes ? data.outcomes[0] : '';
    switch (testId) {
      case 'fisher': return `${pct(r.p1)} of ${g1} (95% CI ${pct(r.ci1[0])} to ${pct(r.ci1[1])}) and ${pct(r.p2)} of ${g2} (${pct(r.ci2[0])} to ${pct(r.ci2[1])}) were ${yes}: a difference of ${f(100 * r.diff, 1)} percentage points (95% CI ${f(100 * r.diffCi[0], 1)} to ${f(100 * r.diffCi[1], 1)}). The odds of ${yes} in ${g1} relative to ${g2}: odds ratio ${Number.isFinite(r.oddsRatio) ? f(r.oddsRatio, 3) : 'infinite'} (95% CI ${f(r.ci[0], 3)} to ${Number.isFinite(r.ci[1]) ? f(r.ci[1], 3) : 'infinity'}). ` + pWords(r.p, 'the proportion were really the same in both groups');
      case 'chisq': return `The outcomes ${r.p < ALPHA ? 'differ' : 'do not clearly differ'} between the groups (Cramér's V = ${f(r.cramersV, 2)}). ` + pWords(r.p, 'group made no difference to the outcome') + (res.pairs && res.pairs.length ? ' The table compares each pair of groups with Fisher\'s exact test, corrected for the number of comparisons.' : '');
      case 'mcnemar': return r.discordant ? `Of ${r.pairs} individuals, ${r.b} changed from ${yes} in ${g1} to not ${yes} in ${g2}, and ${r.c} changed the other way; the rest did not change. ` + pWords(r.p, 'changes either way were equally likely') : r.note;
      case 'cochranq': return `The proportion ${yes} was ${data.groupNames.map((g, j) => `${pct(r.proportions[j])} in ${g}`).join(', ')} (${r.n} individuals scored in every condition). ` + pWords(r.p, 'the conditions really made no difference') + ' The table compares each pair of conditions with McNemar\'s test, corrected for the number of comparisons.';
      case 'binomial': return `${r.k} of ${r.n} (${pct(r.estimate)}, 95% CI ${pct(r.ci[0])} to ${pct(r.ci[1])}) were ${data.categories[0]}, against ${pct(r.p0)} expected from the ratio ${data.ratio.join(' : ')}. ` + pWords(r.p, 'the true ratio were the expected one');
      case 'chisqgof': return `Observed against expected (ratio ${data.ratio.join(' : ')}): ${data.categories.map((c, i) => `${c} ${data.observed[i]} against ${f(r.expected[i], 1)}`).join('; ')}. ` + pWords(r.p, 'the true ratio were the expected one');
    }
    return '';
  }
  function countsStat(testId, r) {
    if (!r.ok) return r.message;
    if (r.chi2 !== undefined) return `χ² = ${f(r.chi2, 3)}, df = ${r.df}, ${pEq(r.p)}`;
    if (r.Q !== undefined) return `Q = ${f(r.Q, 3)}, df = ${r.df}, ${pEq(r.p)}`;
    if (testId === 'mcnemar') return `${r.b} against ${r.c} discordant pairs, ${pEq(r.p)} (exact)`;
    if (testId === 'binomial') return `${r.k} of ${r.n}, expected proportion ${f(r.p0, 4)}, ${pEq(r.p)} (exact)`;
    return `${pEq(r.p)} (exact)`;
  }
  function countsResult(testId, res, data, t) {
    const th = app.th(), tdef = T.tests[testId], r = res.r;
    const kids = [el('p', { class: 'stat', text: `${tdef.name}: ${countsStat(testId, r)}` }), el('p', { class: 'interp', text: countsInterpret(testId, res, data) })];
    if (r.ok && r.smallExpected) kids.push(el('div', { class: 'msg warn', text: `${r.smallExpected} of ${r.cells || r.expected.length} expected counts ${r.smallExpected === 1 ? 'is' : 'are'} below 5 (smallest ${f(r.minExpected, 2)}). The chi-square p value is an approximation that is less reliable with expected counts this small${r.minExpected < 1 ? '; below 1 it can be badly wrong' : ''}. Collecting more individuals, or combining categories that belong together, makes it dependable.` }));
    if (res.pairs && res.pairs.length) {
      kids.push(el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, ['Comparison', testId === 'cochranq' ? 'Changed from yes to no, from no to yes (first condition to second)' : 'Odds ratio, first named to second (95% CI)', 'p', 'p, Holm-corrected'].map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, res.pairs.map(p => el('tr', {}, el('th', { scope: 'row', text: `${p.b} vs ${p.a}` }),
          el('td', { text: !p.r.ok ? p.r.message : testId === 'cochranq' ? `${p.r.b} and ${p.r.c}` : `${Number.isFinite(p.r.oddsRatio) ? f(p.r.oddsRatio, 3) : '∞'} (${f(p.r.ci[0], 3)} to ${Number.isFinite(p.r.ci[1]) ? f(p.r.ci[1], 3) : '∞'})` }),
          el('td', { text: p.r.ok ? pT(p.r.p) : '–' }), el('td', { class: p.adj < ALPHA ? 'sig' : '', text: pT(p.adj) }))))));
    }
    /* figure: the proportion of the first outcome in each group, with Wilson intervals */
    const bars = () => (st.question === 'expected' ? data.categories.map((c, i) => { const n = data.observed.reduce((p, q) => p + q, 0), w = S.wilson(data.observed[i], n); return { name: c, est: w.estimate, lo: w.ci[0], hi: w.ci[1], tip: `${c}: ${data.observed[i]} of ${n}` }; })
      : data.groupNames.map((g, i) => { const n = data.table[i].reduce((p, q) => p + q, 0), w = S.wilson(data.table[i][0], n); return { name: g, est: w.estimate, lo: w.ci[0], hi: w.ci[1], tip: `${g}: ${data.table[i][0]} of ${n} ${data.outcomes[0]}` }; }));
    const yTitle = st.question === 'expected' ? 'Percent of all' : `Percent ${data.outcomes[0]}`, w = Math.max(360, 110 * bars().length + 140);
    const exportFig = (kind, dpi) => { const svg = C.propBars(bars(), C.THEMES.light, w, 340, { yTitle }).svg.replace(/ data-tip="[^"]*"/g, ''); if (kind === 'svg') app.saveFile('Tally figure.svg', svg, 'image/svg+xml'); else app.savePng('Tally figure.png', svg, dpi); };
    kids.push(el('div', { class: 'figwrap' }, U.chartBox(C.propBars(bars(), th, w, 340, { yTitle })),
      el('div', { class: 'btns' }, U.button('Save figure as SVG', () => exportFig('svg')), U.button('PNG, 300 dpi', () => exportFig('png', 300)), U.button('PNG, 600 dpi', () => exportFig('png', 600)))));
    const where = st.filters.map(x => `${t.cols[x.col].name} ${x.value}`).join(', ');
    const names = st.question === 'expected' ? `Counts of ${data.categories.join(', ')} (${where ? where + '; ' : ''}n = ${data.observed.reduce((p, q) => p + q, 0)})`
      : `${data.outcomes.join(' or ')} in ${data.groupNames.join(', ')} (${where ? where + '; ' : ''}${data.table.map((row, i) => `${data.groupNames[i]} n = ${row.reduce((p, q) => p + q, 0)}`).join(', ')})`;
    const methods = tdef.methods.replace('{groups}', names).replace('{alpha}', String(ALPHA)).replace('{ratio}', data.ratio ? data.ratio.join(' : ') : '') + ` Analysed in Tally ${S.VERSION} (Oscail Office).`;
    kids.push(el('div', { class: 'methods' }, el('h4', { text: 'For your methods section' }), el('p', { text: methods }),
      U.button('Copy the result and methods', () => app.copy(`${tdef.name}: ${countsStat(testId, r)}\n${countsInterpret(testId, res, data)}\n\n${methods}`))));
    kids.push(el('p', { class: 'note', text: `Decision rules ${RULES}; engine ${r.method || ''}.` }));
    return card(`${sn(5)}. Result`, ...kids);
  }

  /* ---------- the rule table ---------- */
  /* The decision tree (decide, recommendFor, BUILT) lives in test-chooser.js, loaded before this file. */
  const { decide, recommendFor, BUILT } = root.TestChooser;
  /* Returns { id, why, cautions, alternatives } or { unsupported } from the wizard's answers and the data. */
  function recommend(data) {
    const all = st.question === 'relate' ? [] : (data.groups || []).flatMap(g => g.values);
    if (st.question === 'multi') return recommendFor(Object.assign({}, st, { question: 'compare', factors: 'two' }), { k: data.groups.length, positive: data.groups.every(g => g.values.every(v => v > 0)) });
    if (st.kind === 'binary') return { unsupported: 'Yes-or-no outcomes are compared as proportions, not as numbers: choose "Compare proportions" in step 1 (or "Compare counts with an expected ratio").' };
    const k = st.question === 'relate' ? 2 : st.question === 'known' ? 1 : data.groups.length;
    return recommendFor(st, { k, positive: all.length > 0 && all.every(v => v > 0) && (st.question !== 'known' || st.mu > 0), outcomes: 2 });
  }
  const WHEN = {
    welch: 'Choose it if the averages are what matter. With small groups that look strongly skewed, consider whether a log scale or the ranks fit your question better.',
    student: 'Only if you had a reason before seeing the data to expect equally variable groups; otherwise its false-alarm rate can drift (see Equal spread).',
    logwelch: 'Choose it if the measurement grows or shrinks by percentages (growth, concentration, expression) and every value is above zero. The answer is a ratio.',
    mannwhitney: 'Choose it if your question is whether one group tends to have larger values, or if the values are scores. Not because a normality test gave p < 0.05.',
    welchanova: 'Choose it if the averages of the groups are what matter.',
    anova: 'The classic ANOVA. Only if you expect equally variable groups; Welch\'s version does not need that.',
    logwelchanova: 'Choose it if the measurement grows or shrinks by percentages and every value is above zero.',
    kruskal: 'Choose it if your question is whether some groups tend to have larger values, or if the values are scores.',
    pairedt: 'Choose it if the average change within individuals is what matters.',
    logpairedt: 'Choose it if the change is by percentages (a fold change) and every value is above zero.',
    wilcoxon: 'Choose it if the values are scores, or the question is whether changes are mostly upward or mostly downward, taking their sizes into account.',
    onesample: 'Choose it if the average is what matters and the values are measurements.',
    logonesample: 'Choose it if the measurement changes by percentages (for example a fold change compared with 1) and every value is above zero.',
    wilcoxon1: 'Choose it if the values are scores, or the question is whether values lie mostly above or mostly below the known value, taking distances into account.',
    pearson: 'Choose it for a straight-line relationship between two measurements.',
    spearman: 'Choose it for any steady rise or fall, or for scores and counts.',
  };

  /* ---------- checking assumptions ---------- */

  const swOf = v => (v.length >= 3 ? S.shapiroWilk(v) : null);
  const iqrFlags = (v, ids) => { if (v.length < 4) return []; const d = S.describe(v); return v.map((x, i) => [x, ids ? ids[i] : '']).filter(([x]) => x < d.q1 - 1.5 * d.iqr || x > d.q3 + 1.5 * d.iqr); };

  /* status: 'ok' (met by design or answer), 'info' (information to judge), 'warn' (caution), 'stop' (cannot run) */
  function checkAssumption(key, ctx) {
    const { data, testId } = ctx, groups = data.groups || [], logScale = testId.startsWith('log');
    const tv = v => (logScale ? v.map(Math.log) : v);
    switch (key) {
      case 'independence':
        if (data.categories) return ['info', 'Each count should be a separate individual. Check that no individual was counted twice.'];
        if (data.dupIds && !data.averaged) return ['stop', `${data.dupIds} individual${data.dupIds === 1 ? ' appears' : 's appear'} more than once${st.question === 'relate' ? '' : ' in a group'}, and each value would be counted as a separate individual, which makes the result look more certain than it is. Tick "Average each individual's repeat readings first" above.`];
        if (data.sharedIds && !data.paired) return sharedOk(data) ? ['ok', `You said the ID${data.sharedIds === 1 ? '' : 's'} found in more than one ${st.question === 'multi' ? 'combination' : 'group'} label${data.sharedIds === 1 ? 's' : ''} different individuals.`]
          : ['stop', `${data.sharedIds} ID${data.sharedIds === 1 ? ' appears' : 's appear'} in more than one ${st.question === 'multi' ? 'combination' : 'group'} (for example "${data.sharedEx}"). If ${data.sharedIds === 1 ? 'it is the same individual' : 'they are the same individuals'} measured again, the test would treat them as different ones, so answer the question above.`];
        if (data.dupIds) return ['ok', data.repeatAns === 'same' ? `You said the repeat rows are the same sample measured again, so each of ${data.dupIds} individual${data.dupIds === 1 ? ' was' : 's was'} averaged to one value first.` : `${data.dupIds} individual${data.dupIds === 1 ? '' : 's'} had repeat readings that are the same in every other column; each was averaged to one value first.`];
        if (data.counts && st.layout === 'counts') return ['info', 'Each count should be a separate individual. Check that no individual was counted twice.'];
        if (st.subject != null) return ['ok', st.question === 'relate' ? 'Each individual appears on one row only (checked with the Individuals column).' : 'Each individual appears once in its group (checked with the Individuals column).'];
        if (st.question === 'surv') return ['warn', 'Tally cannot tell whether each row is a different individual. Check that each animal or plant is on one row only; otherwise the result will look more certain than it is.'];
        if (data.likelyId && !ownRows(data)) return ['stop', `Values in "${data.likelyId.col}" repeat (for example ${data.likelyId.example} is on ${data.likelyId.times} rows), so some rows may come from the same individual. If they do, choose "${data.likelyId.col}" as the Individuals column; if each row is a different individual, tick "Each row is a different individual" above.`];
        if (ownRows(data)) return ['ok', 'You ticked that each row is a different individual.'];
        return ['warn', 'Tally cannot tell whether each row is a different individual. If some rows come from the same animal, plant or sample, choose that column as Individuals, or the result will look more certain than it is.'];
      case 'sphericity': {
        const vals = groups.map(g => (logScale ? g.values.map(Math.log) : g.values)), r = S.rmAnova(vals[0].map((_, i) => vals.map(v => v[i])));
        if (!r.ok) return ['stop', r.message];
        return [r.epsilon < 0.75 ? 'warn' : 'ok', `Greenhouse-Geisser ε = ${f(r.epsilon, 3)} (1 means the differences between every pair of conditions are equally variable; the lowest possible is ${f(1 / (groups.length - 1), 3)}). Tally always applies it, so the p value allows for this.${r.epsilon < 0.75 ? ' The differences between conditions vary a lot in spread, so the test has lost some power.' : ''}`];
      }
      case 'independent-points': case 'paired-units':
        if (data.dose) return ['info', `${data.n - data.zeros} points. Each replicate is used as its own point; if replicates are technical (the same well read twice), average them first.`];
        if (data.agree) return ['ok', `${data.n} individuals measured by both methods, matched by row${data.left ? `; ${data.left} row${data.left === 1 ? '' : 's'} left out` : ''}.`];
        if (st.layout === 'wide' && data.likelyId && !ownRows(data)) return ['stop', `Values in "${data.likelyId.col}" repeat (for example ${data.likelyId.example} is on ${data.likelyId.times} rows), so some rows may be repeat readings of one individual. If they are, average them first (one row per individual); if each row is a different individual, tick "Each row is a different individual" above.`];
        if (st.layout === 'wide' && !ownRows(data)) return ['warn', `${groups[0] ? groups[0].values.length : 0} rows matched. Tally cannot tell whether each row is a different individual: check that no individual is on more than one row, or the result will look more certain than it is.`];
        if (data.counts) return ['ok', `${data.matrix.length} individuals matched by ID${data.left ? `; ${data.left} left out (not scored in every condition)` : ''}.`];
        return ['ok', `${groups[0] ? groups[0].values.length : 0} individuals matched${st.layout === 'wide' ? ' by row' : ' by ID'}${data.pairsLeftOut ? `; ${data.pairsLeftOut} value${data.pairsLeftOut === 1 ? '' : 's'} left out (not measured in every condition)` : ''}.`];
      case 'continuous': return data.dose ? ['info', 'Check that the response is a measurement on a continuous scale (for example absorbance or percent of control).'] : ['ok', 'You said these are measurements on a continuous scale.'];   /* the dose path never asks (audit M1) */
      case 'ordered': return ['ok', 'Your values can be put in order.'];
      case 'positive': {
        const bad = groups.flatMap(g => g.values).filter(v => !(v > 0)).length;
        if (testId === 'logonesample' && !(st.mu > 0)) return ['stop', `The known value (${f(st.mu)}) must be above zero to be compared on a log scale.`];
        return bad ? ['stop', `${bad} value${bad === 1 ? ' is' : 's are'} zero or less, so a log scale cannot be used.`] : ['ok', 'Every value is above zero.'];
      }
      case 'normal-groups': case 'lognormal-groups': {
        const lines = groups.map(g => { const r = swOf(tv(g.values)); return `${g.name} (n = ${g.values.length}): ${r ? root.Learn.swText(r) : 'too few values to test'}`; });
        const small = groups.some(g => g.values.length < 15), dep = groups.some(g => { const r = swOf(tv(g.values)); return r && r.ok && r.p < 0.05; });
        const skewed = groups.filter(g => { const d = S.describe(tv(g.values)); return d.skewness !== null && Math.abs(d.skewness) > 1; }).map(g => g.name);
        let note = small ? ' With fewer than about 15 per group these tests cannot confirm a bell shape and often miss a departure: how the data were made is better evidence.' : ' With groups this size the t test is fairly robust to moderate departures.';
        if (skewed.length) note += ` ${skewed.join(' and ')} look${skewed.length === 1 ? 's' : ''} skewed${logScale ? ' even on the log scale' : ''}.`;
        return [dep && small ? 'warn' : 'info', lines.join('. ') + '.' + note, 'qq'];
      }
      case 'normal-differences': {
        const d = groups[1] ? (logScale ? groups[1].values.map((v, i) => Math.log(v) - Math.log(groups[0].values[i])) : groups[1].values.map((v, i) => v - groups[0].values[i])) : [];
        const r = swOf(d);
        return [r && r.ok && r.p < 0.05 && d.length < 15 ? 'warn' : 'info', `Differences (n = ${d.length}): ${r ? root.Learn.swText(r) : 'too few to test'}.`, 'qqdiff'];
      }
      case 'symmetric-differences': return ['info', 'Tally does not draw the differences: plot each individual\'s change yourself. They should spread about evenly on both sides of their middle value (not of zero). A long tail on one side means the result is not about the median change.'];
      case 'equal-spread': {
        const sds = groups.map(g => S.sd(g.values)).filter(Number.isFinite), ratio = Math.max(...sds) / Math.min(...sds);
        const bf = groups.every(g => g.values.length >= 2) ? S.brownForsythe(groups.map(g => g.values)) : null;
        return [ratio > 2 ? 'warn' : 'info', `Largest SD ÷ smallest SD = ${f(ratio, 2)}.${bf && bf.ok ? ` Brown-Forsythe test: ${pEq(bf.p)}.` : ''}${ratio > 2 ? ' The groups differ in spread: Welch\'s version of the test is safer.' : ''}`];
      }
      case 'outliers': {
        const fl = groups.flatMap(g => iqrFlags(tv(g.values), g.ids).map(([v, id]) => `${id} in ${g.name} (${f(logScale ? Math.exp(v) : v)})`));
        return fl.length ? ['warn', `Beyond 1.5 × IQR from the quartiles: ${fl.join('; ')}. Check each one is not an error. Nothing has been removed.`] : ['ok', 'No value lies beyond 1.5 × IQR from its group\'s quartiles.'];
      }
      case 'same-shape': return ['info', 'Compare the shapes of the groups in the plot. If they differ, describe the result as one group tending to have larger values, not as a difference in medians.'];
      case 'min-p': {
        const n1 = groups[0] ? groups[0].values.length : 0, n2 = groups[1] ? groups[1].values.length : 0;
        /* signed-rank tests drop zero differences, so only the non-zero ones count */
        const nz = testId === 'wilcoxon' ? S.differences(groups[1].values, groups[0].values).filter(v => v !== 0).length : testId === 'wilcoxon1' ? S.differences(groups[0].values, null, st.mu).filter(v => v !== 0).length : 0;
        const minP = testId === 'wilcoxon' || testId === 'wilcoxon1' ? 2 / Math.pow(2, nz) : 2 / S.choose(n1 + n2, n1);
        return minP > ALPHA ? ['warn', `With these numbers of individuals the smallest p this test can ever give is ${pT(minP)}, which is above ${ALPHA}: it cannot show a difference whatever the data. Collect more individuals.`] : ['ok', `The smallest possible p for these group sizes is ${pT(Math.min(1, minP))}, well below ${ALPHA}.`];
      }
      case 'linear': return ['info', 'Check in the scatter plot that the points follow a straight line rather than a curve.'];
      case 'monotonic': return ['info', 'Check in the scatter plot that the points rise (or fall) steadily.'];
      case 'normal-pairs': {
        const a = swOf(data.x), b = swOf(data.y);
        return ['info', `${data.xName}: ${a ? root.Learn.swText(a) : '–'}. ${data.yName}: ${b ? root.Learn.swText(b) : '–'}. Each measurement looking bell-shaped is a partial check only: judge the oval shape of the cloud in the scatter plot.`];
      }
      case 'multiplicity': { const k = groups.length, how = testId === 'anova' ? 'the Tukey-Kramer procedure' : ['kruskal', 'rmanova', 'logrmanova', 'friedman'].includes(testId) ? 'Holm\'s method' : 'the Games-Howell procedure'; return ['ok', st.contrast === 'control' ? `${k - 1} comparisons, each group against ${controlName(data)}, corrected with ${testId === 'anova' ? 'Dunnett\'s method' : 'Holm\'s method'}.` : `${k * (k - 1) / 2} pairwise comparisons, corrected with ${how}.`]; }
      case 'sigmoid': {
        const r = S.fourPL(data.conc, data.resp);
        if (!r.ok) return ['stop', r.message];
        return r.warnings.length ? ['warn', r.warnings.join(' ')] : ['ok', `The curve reaches both plateaus within the concentrations tested (R² = ${f(r.r2, 3)}). Check in the plot that the points follow it.`];
      }
      case 'proportional-bias': {
        const r = S.blandAltman(groups[0].values, groups[1].values);
        if (!r.ok) return ['stop', r.message];
        return r.trend && r.trend.p < ALPHA ? ['warn', `The difference grows or shrinks with the size of the measurement (slope ${f(r.trend.slope, 3)}, ${pEq(r.trend.p)}). One bias and one pair of limits will not fit every size.`, 'ba']
          : ['ok', `No clear trend of the difference with the size of the measurement${r.trend ? ` (slope ${f(r.trend.slope, 3)}, ${pEq(r.trend.p)})` : ''}.`];
      }
      case 'independent-ratings': return ['info', `${data.n} individuals rated by both. Check that each rater worked without seeing the other's answers.`];
      case 'censoring': {
        const c = data.groups.reduce((acc, g) => acc + g.events.filter(e => !e).length, 0), n = data.groups.reduce((acc, g) => acc + g.times.length, 0);
        return ['info', `${c} of ${n} individuals are censored (${data.yes === '1' ? 'event marker other than 1' : `not "${data.yes}"`}). Check that censoring had nothing to do with how soon the event was coming: an animal removed because it looked ill is not censored at random.`];
      }
      case 'crossing': {
        if (data.groups.length < 2) return ['ok', 'One group: no curves to compare.'];
        const km = data.groups.map(g => S.kaplanMeier(g.times, g.events));
        if (km.some(r => !r.ok)) return ['info', ''];
        const at = tm => km.map(r => { let v = 1; for (const s of r.steps) { if (s.t > tm) break; v = s.surv; } return v; });
        const end = Math.min(...data.groups.map(g => C.maxOf(g.times)));   /* compare only while both curves are followed */
        const times = [...new Set(km.flatMap(r => r.steps.map(s => s.t)))].filter(tm => tm <= end).sort((a, b) => a - b);
        let crossed = false;
        if (km.length === 2) { let sign = 0; for (const tm of times) { const [a, b] = at(tm), d = Math.sign(Math.round((a - b) * 1e9)); if (d && sign && d !== sign) crossed = true; if (d) sign = d; } }
        return crossed ? ['warn', 'The two curves cross. The log-rank test weighs all times equally and can miss a difference when one group does better early and worse later; describe the curves, not only the p value.']
          : ['ok', km.length === 2 ? 'The curves do not cross.' : 'Check in the plot that no curve crosses another.'];
      }
      case 'yes-no': {
        const unsure = !data.paired && st.subject == null && !ownRows(data);   /* never a tick the user did not give */
        if (data.categories) return [unsure ? 'info' : 'ok', `Each row is counted once, in one of ${data.categories.length} categories${unsure ? '; check that each row is a different individual' : ''}.`];
        return [unsure ? 'info' : 'ok', `Each ${unsure ? 'row' : 'individual'} counted once as ${data.outcomes.join(' or ')}${unsure ? '; see above on whether each row is a different individual' : ''}.`];
      }
      case 'expected-counts': {
        const r = data.categories ? S.chiSquareGof(data.observed, data.ratio || data.observed.map(() => 1)) : S.chiSquare(data.table);
        if (!r.ok) return ['stop', r.message];
        return r.minExpected < 1 || r.smallExpected / (r.cells || r.expected.length) > 0.2 ? ['warn', `Smallest expected count ${f(r.minExpected, 2)}; ${r.smallExpected} of ${r.cells || r.expected.length} below 5. The chi-square approximation may be poor.`]
          : ['ok', `Smallest expected count ${f(r.minExpected, 2)}${r.smallExpected ? `; ${r.smallExpected} of ${r.cells || r.expected.length} below 5, within the usual rule (no more than 20%, none below 1)` : ', every one at least 5'}.`];
      }
      default: return ['info', ''];
    }
  }

  /* ---------- running the test ---------- */

  let postHocMemo = null;   /* the studentized range takes a moment, so the last post hoc table is kept while only the plot changes */
  /* one-way ANOVA, each group against a control (job stats-g5-s2 phase 2): Dunnett's test (Dunnett 1955; Hsu 1996), exact and more powerful than
     Holm on Student's t-tests, from the engine's dunnett routine (engine/results/index.mjs posthocs, lm/emm.mjs), the same control rule as the
     Result page (the group the user chose, else the first). The engine answers later, so the last answer is kept and the page drawn again */
  let dunnettMemo = null;
  function dunnettFor(key, vals, nm, c) {
    if (dunnettMemo && dunnettMemo.key === key) return dunnettMemo;
    const memo = dunnettMemo = { key, pending: true, pr: null }, E = root.TallyEngine;
    const done = pr => { memo.pending = false; memo.pr = pr || { ok: false }; if (dunnettMemo === memo && st.question) render(); };
    if (!E || !E.ready) { memo.pending = false; memo.pr = { ok: false }; return memo; }
    Promise.resolve(E.ready).then(A => (A && typeof A.dunnett === 'function' ? A.dunnett(vals.map((v, i) => ({ name: nm[i], values: v.slice() })), { control: c }) : null)).then(done, () => done(null));
    return memo;
  }
  function run(testId, data) {
    const g = data.groups, lg = v => v.map(Math.log);
    const nm = g.map(x => x.name);
    switch (testId) {
      case 'welch': case 'student': { const r = (testId === 'welch' ? S.welch : S.studentT)(g[1].values, g[0].values); return { r, kind: 'diff', a: nm[0], b: nm[1] }; }
      case 'logwelch': { const r = S.welch(lg(g[1].values), lg(g[0].values)); return { r, kind: 'ratio', a: nm[0], b: nm[1] }; }
      case 'mannwhitney': return { r: S.mannWhitney(g[1].values, g[0].values), kind: 'rank', a: nm[0], b: nm[1] };
      case 'pairedt': return { r: S.pairedT(g[1].values, g[0].values), kind: 'pdiff', a: nm[0], b: nm[1] };
      case 'logpairedt': return { r: S.pairedT(lg(g[1].values), lg(g[0].values)), kind: 'pratio', a: nm[0], b: nm[1] };
      case 'wilcoxon': return { r: S.wilcoxon(g[1].values, g[0].values), kind: 'prank', a: nm[0], b: nm[1] };
      case 'onesample': return { r: S.oneSampleT(g[0].values, { mu: st.mu }), kind: 'one', a: nm[0] };
      case 'logonesample': return { r: S.oneSampleT(lg(g[0].values), { mu: Math.log(st.mu) }), kind: 'oneratio', a: nm[0] };
      case 'wilcoxon1': return { r: S.wilcoxon(g[0].values, null, { mu: st.mu }), kind: 'onerank', a: nm[0] };
      case 'twoway': case 'logtwoway': {
        const cells = data.cells.map(r => r.map(c => (testId === 'logtwoway' ? lg(c) : c)));
        return { r: S.twoWayAnova(cells), kind: 'twoway', log: testId === 'logtwoway', aName: data.aName, bName: data.bName };
      }
      case 'rmanova': case 'logrmanova': case 'friedman': {
        const vals = g.map(x => (testId === 'logrmanova' ? lg(x.values) : x.values)), matrix = vals[0].map((_, i) => vals.map(v => v[i]));
        const omni = testId === 'friedman' ? S.friedman(matrix) : S.rmAnova(matrix), pairs = [];
        for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
          if (testId === 'friedman') { const r = S.wilcoxon(vals[j], vals[i]); pairs.push({ a: nm[i], b: nm[j], r: r.ok ? Object.assign({}, r, { median: S.median(S.differences(vals[j], vals[i])) }) : r }); }   /* the median of every change, zeros included */
          else { const r = S.pairedT(vals[j], vals[i]); pairs.push({ a: nm[i], b: nm[j], r: r.ok ? Object.assign({}, r, { diff: r.meanDiff }) : r }); }
        }
        const adj = S.holm(pairs.map(p => (p.r.ok ? p.r.p : 1)));
        pairs.forEach((p, i) => { p.adj = adj[i]; });
        return { r: omni, kind: 'omnibus', pairs, adjust: 'Holm', log: testId === 'logrmanova', rank: false, prank: testId === 'friedman', repeated: true, control: null };
      }
      case 'welchanova': case 'anova': case 'logwelchanova': case 'kruskal': {
        const vals = g.map(x => (testId === 'logwelchanova' ? lg(x.values) : x.values));
        const omni = testId === 'kruskal' ? S.kruskal(vals) : testId === 'anova' ? S.anova(vals) : S.welchAnova(vals);
        const c = st.contrast === 'control' ? controlIndex(data) : -1;
        /* every pair after an ANOVA: Games-Howell (Welch) or Tukey-Kramer (pooled), adjusted through the studentized range */
        if (c < 0 && testId !== 'kruskal') {
          const key = testId + JSON.stringify(vals);
          if (!postHocMemo || postHocMemo.key !== key) postHocMemo = { key, ph: testId === 'anova' ? S.tukeyHSD(vals) : S.gamesHowell(vals) };
          const ph = postHocMemo.ph;
          const pairs = ph.ok ? ph.pairs.map(q => ({ a: nm[q.i], b: nm[q.j], r: { ok: true, diff: q.diff, ci: q.ci, p: q.p }, adj: q.p })) : [];
          return { r: omni, kind: 'omnibus', pairs, posthoc: ph, adjust: testId === 'anova' ? 'Tukey-Kramer' : 'Games-Howell', log: testId === 'logwelchanova', rank: false, control: null };
        }
        if (c >= 0 && testId === 'anova') {
          const dn = dunnettFor('dunnett' + c + JSON.stringify(vals), vals, nm, c), pr = dn.pr;
          const pairs = pr && pr.ok ? pr.comparisons.map(q => ({ a: nm[c], b: q.of[0], r: { ok: true, diff: q.difference, ci: q.ci, p: q.pAdjusted }, adj: q.pAdjusted })) : [];
          return { r: omni, kind: 'omnibus', pairs, adjust: 'Dunnett', log: false, rank: false, control: nm[c], pending: dn.pending, failed: !dn.pending && !(pr && pr.ok) };
        }
        const pairs = [];
        for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
          if (c >= 0 && i !== c && j !== c) continue;
          const r = testId === 'kruskal' ? S.mannWhitney(vals[j], vals[i]) : testId === 'anova' ? S.studentT(vals[j], vals[i]) : S.welch(vals[j], vals[i]);
          pairs.push({ a: nm[i], b: nm[j], r });
        }
        const adj = S.holm(pairs.map(p => (p.r.ok ? p.r.p : 1)));
        pairs.forEach((p, i) => { p.adj = adj[i]; });
        if (c >= 0) for (const p of pairs) if (p.b === nm[c]) { [p.a, p.b] = [p.b, p.a]; p.r = flip(p.r); }
        return { r: omni, kind: 'omnibus', pairs, adjust: 'Holm', log: testId === 'logwelchanova', rank: testId === 'kruskal', control: c >= 0 ? nm[c] : null };
      }
      case 'pearson': return { r: S.pearson(data.x, data.y), fit: S.linreg(data.x, data.y), kind: 'corr' };
      case 'spearman': return { r: S.spearman(data.x, data.y), kind: 'corr' };
    }
    return null;
  }

  /* The control group for "each against a control": the one the user chose, else the first. A choice that is no longer a group is stale
     (-1): the page says so beside an invalid box and runs nothing, never a silent first group (as families/posthoc.js screen) */
  const controlIndex = data => (st.control === null || st.control === undefined || st.control === '' ? 0 : data.groups.findIndex(g => g.name === st.control));
  const staleControl = data => st.contrast === 'control' && !!data && Array.isArray(data.groups) && data.groups.length > 2 && controlIndex(data) < 0;
  /* the page's words through the shared tr() when it is loaded (i18n.js), else as written */
  const trw = (s, v) => (root.TALLY_T && root.TALLY_T.tr ? root.TALLY_T.tr(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m)));
  const controlName = data => (data.groups[controlIndex(data)] || {}).name || 'the control';
  /* A two-group result with the groups swapped, so every row of a table against the control reads "group vs control". */
  function flip(r) {
    if (!r.ok) return r;
    const o = Object.assign({}, r);
    if (o.diff !== undefined) { o.diff = -o.diff; if (o.t !== undefined) o.t = -o.t; if (o.ci) o.ci = [-o.ci[1], -o.ci[0]]; }
    if (o.ps !== undefined) o.ps = 1 - o.ps;
    for (const [x, y] of [['mean1', 'mean2'], ['sd1', 'sd2'], ['n1', 'n2'], ['U1', 'U2'], ['median1', 'median2']]) if (x in o) [o[x], o[y]] = [o[y], o[x]];
    return o;
  }

  /* The result in words: what it estimates, then what p means, never "proves". */
  function interpret(testId, res, unit) {
    const r = res.r, u = unit ? ' ' + unit : '';
    if (!r.ok) return r.message;
    const pWords = p => `If there were really no difference, a result at least this far from "no difference" would arise in ${p < 0.001 ? 'fewer than 1 in 1,000 experiments' : `about ${f(100 * p, p < 0.01 ? 2 : 1)}% of experiments`} like this (${pEq(p)}).`;
    switch (res.kind) {
      case 'diff': return `${res.b} was on average ${f(Math.abs(r.diff))}${u} ${r.diff >= 0 ? 'higher' : 'lower'} than ${res.a} (95% CI for the difference: ${f(r.ci[0])} to ${f(r.ci[1])}${u}). ` + pWords(r.p);
      case 'ratio': { const q = Math.exp(r.diff), lo = Math.exp(r.ci[0]), hi = Math.exp(r.ci[1]); return `Typical ${res.b} values were ${f(q, 3)} times those of ${res.a} (ratio of geometric means; 95% CI ${f(lo, 3)} to ${f(hi, 3)}). ` + pWords(r.p); }
      case 'rank': return `A randomly chosen ${res.b} value was larger than a randomly chosen ${res.a} value with probability ${f(r.ps, 2)}, counting ties as half (0.5 would mean no tendency either way). ` + pWords(r.p);
      case 'pdiff': return `Within individuals, ${res.b} was on average ${f(Math.abs(r.meanDiff))}${u} ${r.meanDiff >= 0 ? 'higher' : 'lower'} than ${res.a} (95% CI ${f(r.ci[0])} to ${f(r.ci[1])}${u}; ${r.n} individuals). ` + pWords(r.p);
      case 'pratio': { const q = Math.exp(r.meanDiff); return `Within individuals, ${res.b} was typically ${f(q, 3)} times ${res.a} (geometric mean ratio; 95% CI ${f(Math.exp(r.ci[0]), 3)} to ${f(Math.exp(r.ci[1]), 3)}). ` + pWords(r.p); }
      case 'prank': return `Of ${r.n} individuals with a change${r.zeros ? ` (${r.zeros} with none, left out)` : ''}, the changes leaned ${r.Wplus >= r.Wminus ? 'upwards' : 'downwards'} (W+ = ${f(r.Wplus, 1)}, W− = ${f(r.Wminus, 1)}). ` + pWords(r.p);
      case 'one': return `The mean of ${res.a} was ${f(r.mean)}${u}, ${f(Math.abs(r.diff))}${u} ${r.diff >= 0 ? 'above' : 'below'} ${f(st.mu)} (95% CI for the difference: ${f(r.ci[0])} to ${f(r.ci[1])}${u}; n = ${r.n}). ` + pWords(r.p);
      case 'oneratio': { const q = Math.exp(r.diff); return `The typical (geometric mean) value of ${res.a} was ${f(Math.exp(r.mean), 3)}, ${f(q, 3)} times ${f(st.mu)} (95% CI ${f(Math.exp(r.ci[0]), 3)} to ${f(Math.exp(r.ci[1]), 3)} times; n = ${r.n}). ` + pWords(r.p); }
      case 'onerank': return `Of ${r.n} values different from ${f(st.mu)}${r.zeros ? ` (${r.zeros} equal to it, left out)` : ''}, they leaned ${r.Wplus >= r.Wminus ? 'above' : 'below'} it (W+ = ${f(r.Wplus, 1)}, W− = ${f(r.Wminus, 1)}). ` + pWords(r.p);
      case 'twoway': {
        const w = (e, what) => `${what}: ${e.p < ALPHA ? 'a clear effect' : 'no clear effect'} (F = ${f(e.F, 3)}, df = ${e.df} and ${r.residual.df}, ${pEq(e.p)})`;
        return `Read the interaction first. ${w(r.AB, `Whether the effect of ${res.aName} depends on ${res.bName} (interaction)`)}. ${w(r.A, `${res.aName}, averaged over ${res.bName}`)}. ${w(r.B, `${res.bName}, averaged over ${res.aName}`)}. Where the interaction is clear, describe the effect of each factor at each level of the other (see the plot), because an average effect can hide opposite effects.${res.log ? ' On the log scale, an interaction means the fold change caused by one factor differs between levels of the other.' : ''}${r.balanced ? '' : ' The combinations have different numbers of values, so Type III sums of squares are used: each effect is tested after the others.'}`;
      }
      case 'omnibus': return (res.rank ? (r.p < ALPHA ? 'Some groups tend to have larger values than others' : 'No group clearly tends to have larger values than the others') : res.prank ? (r.p < ALPHA ? 'Within individuals, some conditions tend to have larger values than others' : 'Within individuals, no condition clearly tends to have larger values than the others') : `${res.repeated ? 'The condition means' : 'The group means'} ${r.p < ALPHA ? 'differ' : 'do not clearly differ'}`) + '. ' + pWords(r.p) + (res.control ? ` The table compares each group with ${res.control}, after correcting for the number of comparisons.` : ` The pairwise table shows which pairs differ, corrected for the number of comparisons (${res.adjust === 'Holm' ? 'Holm' : res.adjust}).`);
      case 'corr': { const v = r.r !== undefined ? r.r : r.rho; return `The correlation is ${f(v, 2)}${r.ci ? ` (95% CI ${f(r.ci[0], 2)} to ${f(r.ci[1], 2)})` : ''}: ${Math.abs(v) < 0.1 ? 'essentially none' : Math.abs(v) < 0.3 ? 'weak' : Math.abs(v) < 0.6 ? 'moderate' : 'strong'}, ${v >= 0 ? 'rising together' : 'one falling as the other rises'}. If there were really no association, a correlation at least this strong would arise in ${r.pBound || r.p < 0.001 ? 'fewer than 1 in 1,000 samples' : `about ${f(100 * r.p, 1)}% of samples`} like this (${pEq(r.p, r.pBound)}).`; }
    }
    return '';
  }
  function statLine(res) {
    const r = res.r;
    if (!r.ok) return r.message;
    if (r.t !== undefined && r.df !== undefined && res.kind !== 'corr') return `t = ${f(r.t, 3)}, df = ${f(r.df, r.df % 1 ? 2 : 0)}, ${pEq(r.p)}`;
    if (r.U1 !== undefined) return `U = ${f(r.U1, r.U1 % 1 ? 1 : 0)}, ${pEq(r.p)} (${r.how})`;
    if (r.Wplus !== undefined) return `W+ = ${f(r.Wplus, 1)}, ${pEq(r.p)} (${r.how})`;
    if (r.AB !== undefined) return `Interaction F = ${f(r.AB.F, 3)}, df = ${r.AB.df} and ${r.residual.df}, ${pEq(r.AB.p)}`;
    if (r.epsilon !== undefined) return `F = ${f(r.F, 3)}, df = ${f(r.dfGG[0], 2)} and ${f(r.dfGG[1], 2)} (Greenhouse-Geisser ε = ${f(r.epsilon, 3)}), ${pEq(r.p)}`;
    if (r.chi2 !== undefined) return `χ² = ${f(r.chi2, 3)}, df = ${r.df}, ${pEq(r.p)} (${r.how})`;
    if (r.H !== undefined) return `H = ${f(r.H, 3)}, df = ${r.df}, ${pEq(r.p)}`;
    if (r.F !== undefined) return `F = ${f(r.F, 3)}, df = ${f(r.df1, 0)} and ${f(r.df2, r.df2 % 1 ? 2 : 0)}, ${pEq(r.p)}`;
    if (r.rho !== undefined) return `ρ = ${f(r.rho, 3)}, n = ${r.n}, ${pEq(r.p, r.pBound)}`;
    if (r.r !== undefined) return `r = ${f(r.r, 3)}, n = ${r.n}, ${pEq(r.p)}`;
    return '';
  }

  /* ---------- rendering ---------- */

  /* the step number for questions that have no "Who is in the groups?" step (known value, relate, expected ratio) */
  const sn = k => k - (['known', 'relate', 'expected'].includes(st.question) ? 1 : 0);
  const card = (title, ...kids) => el('section', { class: 'step' }, el('h3', { text: title }), ...kids);
  const choice = (name, options, value, onPick) => el('div', { class: 'choices', role: 'radiogroup' }, options.map(([v, t, sub, disabled]) => el('label', { class: 'choice' + (disabled ? ' disabled' : '') + (value === v ? ' on' : ''), title: disabled || null },
    el('input', { type: 'radio', name, value: v, checked: value === v, disabled: !!disabled, onchange: () => onPick(v) }),
    el('span', {}, el('b', { text: t }), sub ? el('small', { text: disabled ? `${sub} ${disabled}` : sub }) : null))));
  const colSelect = (label, t, value, onPick, filter = () => true, none = null) => U.select({ label,
    options: [['', none || 'Choose a column'], ...t.cols.map((c, j) => [j, c.name]).filter(([j]) => filter(D.columnInfo(t.cols[j])))], value: value === null ? '' : value,
    onChange: v => onPick(v === '' ? null : +v) });
  function explain(kind, id) {
    const x = T[kind][id];
    return el('div', { class: 'explain' }, md(x.plain, 'p'), el('details', {}, el('summary', { text: 'In statistical terms' }), md(x.formal, 'p')));
  }
  const learnLink = id => U.button(`Learn: ${T.lessons.find(l => l.id === id).title}`, () => app.openLesson(id), 'link');

  /* Step 3 notes on repeats: the average tick for repeat readings, the question when repeats differ in another
     column, and, with no Individuals column, the tick that each row is a different individual. */
  function repeatsBlock(data) {
    const out = [];
    if (!data) return out;
    const n = data.dupIds, who = `**${n} individual${n === 1 ? '' : 's'}** appear${n === 1 ? 's' : ''} more than once${st.question === 'relate' ? '' : ' in a group'}`;
    if (n && data.differ && data.differ.length) {
      const d = data.differ[0], key = data.differ.join('\u0000');
      out.push(el('div', { class: 'msg warn' }, md(`${who}, and their rows differ in **${d}**. Are these the same sample measured again, or separate readings at different values of ${d}?`, 'p'),
        choice('rp', [['same', 'The same sample measured again', 'Tally averages each individual\'s readings to one value.'], ['separate', `Separate readings, one for each ${d}`, 'They are not averaged.']], data.repeatAns, v => { st.repeats = { key, ans: v }; st.chosen = null; render(); }),
        learnLink('independence')));
    } else if (n && data.differ) {
      out.push(el('div', { class: 'msg warn' }, md(`${who}, with rows that are the same in every other column, so they look like repeat readings of one sample. Each individual should count once.`, 'p'),
        U.check({ label: 'Average each individual\'s repeat readings first (recommended)', checked: st.average, onChange: v => { st.average = v; render(); } }), learnLink('independence')));
    }
    if (data.sharedIds && !data.paired && st.design !== 'paired') {
      const n = data.sharedIds, where = st.question === 'multi' ? 'combination' : 'group';
      out.push(el('div', { class: 'msg warn' }, md(`**${n} ID${n === 1 ? '' : 's'}** (for example "${String(data.sharedEx).replace(/\*/g, '\u2217')}") appear${n === 1 ? 's' : ''} in more than one ${where}. Is each the same individual measured again, or different individuals that share a label?`, 'p'),
        choice('sh', [['same', 'The same individual measured again', 'Tally moves to "The same individuals in each condition".'], ['different', 'Different individuals that share a label', 'Tally runs the test as chosen.']], sharedOk(data) ? 'different' : null,
          v => { st.shared = v === 'different' ? sharedKey(data) : null; if (v === 'same') { st.design = 'paired'; st.layout = 'long'; } st.chosen = null; render(); }),
        learnLink('independence')));
    }
    if (st.subject == null && (st.design !== 'paired' || st.layout === 'wide') && !(st.question === 'multi' && st.design === 'paired')) {
      if (data.likelyId) out.push(el('div', { class: 'msg warn' }, md(`Values in **${data.likelyId.col}** repeat (for example ${data.likelyId.example} is on ${data.likelyId.times} rows), so some rows may come from the same individual. ${st.layout === 'wide' ? 'Average the repeat rows first (one row per individual)' : 'Choose it as the Individuals column'}, or tick below if each row really is a different individual.`, 'p')));
      out.push(U.check({ label: 'Each row is a different individual', checked: ownRows(data), onChange: v => { st.ownRows = v ? rowsKey(data) : null; render(); } }));
    }
    return out;
  }
  function render() {
    if (!box) return;
    const keep = box.scrollTop, t = app.table();
    const parts = [el('header', { class: 'wizhead' }, el('h2', { text: 'Choose and run a test' }),
      el('p', { text: 'Answer a few questions. Tally checks each assumption against your data, recommends a test, says why, and shows the other options.' }))];
    if (!t || !t.cols.length || !t.rows) {
      parts.push(el('p', { class: 'empty' }, 'There is no data yet. Type or paste your own on the Data page, or open a file.'));
      box.replaceChildren(...parts); return;
    }
    /* new data not yet confirmed in the right panel (sheet.js arrive): nothing is offered or calculated (29 Nov 2026) */
    if (root.TallySheet && root.TallySheet.pending && root.TallySheet.pending(t)) { parts.push(el('p', { class: 'empty', text: root.TALLY_T ? root.TALLY_T.tr('Confirm the column names first.') : 'Confirm the column names first.' })); box.replaceChildren(...parts); return; }
    parts.push(card('1. What do you want to find out?', choice('q', [
      ['compare', 'Compare groups', 'Is there a difference between groups or conditions?'],
      ['known', 'Compare one group with a known value', 'For example percent of control against 100, or a fold change against 1.'],
      ['relate', 'Relate two measurements', 'Do two measurements on the same individuals rise and fall together?'],
      ['prop', 'Compare proportions', 'Yes-or-no or category outcomes in groups (survived or not, infected or not).'],
      ['expected', 'Compare counts with an expected ratio', 'For example offspring against 3\u00a0:\u00a01 or 9\u00a0:\u00a03\u00a0:\u00a03\u00a0:\u00a01.'],
      ['surv', 'Survival over time', 'Time until an event (death, pupation), with some individuals still event-free at the end: Kaplan-Meier curves and the log-rank test.'],
      ['dose', 'Dose-response curve', 'EC50 or IC50 from a four-parameter logistic curve fitted to responses at several concentrations.'],
      ['agree', 'Agreement between two methods', 'Two methods or two raters measuring the same individuals: Bland-Altman limits of agreement, or Cohen\'s kappa.'],
      ['multi', 'Two factors at once', 'For example diet and sex together: each factor, and whether the effect of one depends on the other. (Several days in the same individuals: Compare groups.)'],
    ], st.question, v => { st.question = v; reset('design', 'chosen', 'contrast', 'control', 'yes', 'layout', 'value', 'group', 'levels', 'factorB', 'x', 'y', 'ownRows', 'repeats', 'shared'); st.wide = []; if (v === 'known') st.layout = 'long'; render(); })));
    if (!st.question) return finish(parts, keep);

    if (st.question === 'prop') {
      parts.push(card('2. Who is in the groups?', choice('d', [
        ['independent', 'Different individuals in each group', 'For example treated and untreated larvae, each scored alive or dead.'],
        ['paired', 'The same individuals in each condition', 'For example each plant scored infected or not before and after spraying.'],
      ], st.design, v => { st.design = v; st.chosen = null; if (v === 'paired') st.layout = 'long'; render(); }), el('div', { class: 'aside' }, learnLink('independence'))));
      if (!st.design) return finish(parts, keep);
    }
    if (st.question === 'prop' || st.question === 'expected') return renderCounts(parts, keep, t);
    if (st.question === 'surv') return renderSurvival(parts, keep, t);
    if (st.question === 'agree') return renderAgreement(parts, keep, t);
    if (st.question === 'dose') return renderDose(parts, keep, t);
    if (st.question === 'multi') {
      parts.push(card('2. Who is in the groups?', choice('d', [
        ['independent', 'Different individuals in every combination', 'For example separate larvae for each diet and sex.'],
        ['paired', 'The same individuals measured more than once', 'For example each larva weighed on several days, on two diets.'],
      ], st.design, v => { st.design = v; st.chosen = null; st.layout = 'long'; render(); }), el('div', { class: 'aside' }, learnLink('independence'))));
      if (!st.design) return finish(parts, keep);
      st.layout = 'long';
    }
    if (st.question === 'compare') {
      parts.push(card('2. Who is in the groups?', choice('d', [
        ['independent', 'Different individuals in each group', 'For example Control larvae and Compound X larvae.'],
        ['paired', 'The same individuals in each condition', 'For example each larva weighed on Day 6 and on Day 12.'],
      ], st.design, v => { st.design = v; st.chosen = null; render(); }), el('div', { class: 'aside' }, learnLink('independence'))));
      if (!st.design) return finish(parts, keep);
    }
    /* 3. the data */
    const step3 = [];
    const infos = t.cols.map(D.columnInfo);
    if (st.question === 'known') {
      step3.push(el('div', { class: 'row' },
        colSelect('Values (the measurement)', t, st.value, v => { st.value = v; render(); }, i => i.numbers > 0),
        colSelect('Individuals (ID column, optional)', t, st.subject, v => { st.subject = v; render(); }, i => i.kind !== 'empty', 'None'),
        U.field({ label: 'The known value to compare with', value: st.muText, placeholder: 'for example 100 or 1', onChange: v => { st.muText = v; st.mu = D.parseNumber(v); st.chosen = null; render(); } })));
      if (st.muText.trim() && st.mu === null) step3.push(el('div', { class: 'msg warn', text: `"${st.muText}" is not a number Tally can read. Type it with a point for decimals, for example 1.5.` }));
    } else if (st.question === 'multi') {
      step3.push(el('div', { class: 'row' },
        colSelect('Values (the measurement)', t, st.value, v => { st.value = v; render(); }, i => i.numbers > 0),
        colSelect('First factor (for example diet)', t, st.group, v => { st.group = v; render(); }, i => i.kind !== 'empty' && i.levels.length <= 50),
        colSelect('Second factor (for example sex)', t, st.factorB, v => { st.factorB = v; render(); }, i => i.kind !== 'empty' && i.levels.length <= 50),
        colSelect('Individuals (ID column, optional)', t, st.subject, v => { st.subject = v; render(); }, i => i.kind !== 'empty', 'None')));
    } else if (st.question === 'compare') {
      if (st.layout === null) st.layout = infos.some(i => i.kind === 'text') && infos.some(i => i.kind === 'numbers') ? 'long' : 'wide';
      step3.push(U.segmented({ label: 'How the table is laid out', options: [['long', 'One column of values, one naming the group'], ['wide', 'Each group in its own column']], value: st.layout, onChange: v => { st.layout = v; st.chosen = null; render(); } }));
      if (st.layout === 'long') {
        step3.push(el('div', { class: 'row' },
          colSelect('Values (the measurement)', t, st.value, v => { st.value = v; render(); }, i => i.numbers > 0),
          colSelect('Groups (the column naming them)', t, st.group, v => { st.group = v; st.levels = null; render(); }, i => i.kind !== 'empty'),
          colSelect(st.design === 'paired' ? 'Individuals (ID column, needed to pair)' : 'Individuals (ID column, optional)', t, st.subject, v => { st.subject = v; render(); }, i => i.kind !== 'empty', 'None')));
      } else {
        step3.push(el('div', { class: 'ctl' }, el('span', { class: 'lbl', text: st.design === 'paired' ? 'Two columns to pair (each row is one individual)' : 'Columns to compare (one per group)' }),
          el('div', { class: 'ticks' }, t.cols.map((c, j) => infos[j].numbers ? U.check({ label: c.name, checked: st.wide.includes(j), onChange: on => { st.wide = on ? [...st.wide, j] : st.wide.filter(x => x !== j); render(); } }) : null))));
      }
    } else {
      step3.push(el('div', { class: 'row' },
        colSelect('X (first measurement)', t, st.x, v => { st.x = v; render(); }, i => i.numbers > 0),
        colSelect('Y (second measurement)', t, st.y, v => { st.y = v; render(); }, i => i.numbers > 0),
        colSelect('Individuals (ID column, optional)', t, st.subject, v => { st.subject = v; render(); }, i => i.kind !== 'empty', 'None')));
    }
    /* filters: compare one subgroup at a time */
    if (st.layout !== 'wide' || st.question !== 'compare') {
      const fl = el('div', { class: 'filters' }, el('span', { class: 'lbl', text: 'Only rows where' }));
      st.filters.forEach((fi, k) => {
        const levels = D.columnInfo(t.cols[fi.col]).levels;
        fl.append(el('span', { class: 'filter' }, el('b', { text: t.cols[fi.col].name }), ' is ',
          U.select({ ariaLabel: `${t.cols[fi.col].name}: the value to keep`, options: levels.map(l => [l, l]), value: fi.value, onChange: v => { fi.value = v; render(); } }),
          U.button('Remove', () => { st.filters.splice(k, 1); render(); }, 'link')));
      });
      const used = new Set([st.value, st.group, st.subject, st.x, st.y, st.factorB, ...st.filters.map(x => x.col)]);
      const cand = t.cols.map((c, j) => [j, c.name]).filter(([j]) => !used.has(j) && infos[j].levels.length > 1 && infos[j].levels.length <= 50);
      if (cand.length) fl.append(U.select({ ariaLabel: 'Add a filter', options: [['', st.filters.length ? 'and another column…' : 'Add a filter (for example one day or one sex)…'], ...cand], value: '', onChange: v => { if (v !== '') { const lv = infos[+v].levels; st.filters.push({ col: +v, value: lv[lv.length - 1] }); render(); } } }));
      step3.push(fl);
    }
    const data = st.question === 'multi' ? extractTwo(t) : extract(t);
    if (data && data.allLevels && st.layout === 'long' && st.question === 'compare') {
      const chosen = st.levels || data.allLevels;
      step3.push(el('div', { class: 'ctl' }, el('span', { class: 'lbl', text: 'Groups to include' }),
        el('div', { class: 'ticks' }, data.allLevels.map(l => U.check({ label: l, checked: chosen.includes(l), onChange: on => { const cur = st.levels || data.allLevels.slice(); st.levels = on ? data.allLevels.filter(x => cur.includes(x) || x === l) : cur.filter(x => x !== l); st.chosen = null; render(); } })))));
    }
    step3.push(...repeatsBlock(data));
    if (data && data.error) step3.push(el('div', { class: 'msg warn', text: data.error }));
    /* three or more independent groups: every pair, or each against a control */
    if (data && !data.error && !data.pending && st.question === 'compare' && st.design === 'independent' && data.groups.length > 2) {
      step3.push(U.segmented({ label: 'Which comparisons matter', options: [['pairs', 'Every pair of groups'], ['control', 'Each group against a control']], value: st.contrast, onChange: v => { st.contrast = v; st.chosen = null; render(); } }));
      if (st.contrast === 'control') {
        const bad = staleControl(data), box = U.select({ label: 'The control group', options: (bad ? [['', '']] : []).concat(data.groups.map(g => [g.name, g.name])), value: bad ? '' : controlName(data), onChange: v => { st.control = v || null; render(); } });
        if (bad) { box.input.setAttribute('aria-invalid', 'true'); box.input.setAttribute('aria-describedby', 'wz-ctl-msg'); }
        step3.push(box);
        if (bad) step3.push(el('p', { class: 'qerr', id: 'wz-ctl-msg', role: 'alert', text: trw('{c} is not a group in this datasheet. Choose the control.', { c: st.control }) }));
      }
    }
    const ready = data && !data.error && !data.pending && (st.question === 'relate' ? data.x.length >= 3 : st.question === 'multi' ? !!data.cells : st.question === 'known' ? data.groups.length === 1 && data.groups[0].values.length >= 2 && st.mu !== null
      : data.groups.length >= 2 && data.groups.every(g => g.values.length >= 2)) && !(st.question === 'compare' && st.design === 'independent' && staleControl(data));
    if (data && !data.error && !data.pending) step3.push(preview(data));
    parts.push(card(`${sn(3)}. Your data`, ...step3));
    if (!ready) { if (data && !data.error && !data.pending && !(st.question === 'compare' && staleControl(data))) parts.push(el('p', { class: 'note', text: st.question === 'relate' ? 'Choose two columns with at least 3 complete rows.' : st.question === 'known' ? 'Choose a column with at least 2 values, and type the known value.' : 'Choose at least two groups with at least 2 values each.' })); return finish(parts, keep); }

    /* 4. the kind of numbers */
    const step4 = [el('p', { class: 'q', text: 'What kind of numbers are these?' }), choice('k', [
      ['continuous', 'Measurements', 'Weight, length, concentration, time: the gap from 10 to 20 means the same as from 20 to 30.'],
      ['ordinal', 'Scores or ratings', 'A set order, but steps that may not be equal (damage score 0 to 5).'],
      ['counts', 'Counts', 'Whole numbers of things (eggs laid, colonies).'],
      ['binary', 'Yes or no', 'Survived or died, infected or not.'],
    ], st.kind, v => { st.kind = v; st.chosen = null; render(); })];
    if (st.kind === 'continuous') {
      if (st.question !== 'relate') step4.push(el('p', { class: 'q', text: 'Does the measurement grow or shrink by percentages, so a few values can be several times larger than the rest?' }),
        el('div', { class: 'aside' }, md('Typical of growth, body weight over development, concentrations, gene expression and times. Such data are often skewed and often close to bell-shaped on a log scale.', 'small'), learnLink('generate')),
        choice('gr', [['yes', 'Yes, by percentages'], ['no', 'No, by fixed amounts'], ['unsure', 'Not sure']], st.growth, v => { st.growth = v; st.chosen = null; render(); }));
      step4.push(el('p', { class: 'q', text: 'What do you want to know?' }),
        choice('fo', [['means', st.question === 'relate' ? 'How closely they follow a straight line' : st.question === 'known' ? 'Whether the average (mean) differs from the value' : 'Whether the averages (means) differ'],
          ['ranks', st.question === 'relate' ? 'Whether one tends to rise with the other' : st.question === 'known' ? 'Whether values lie mostly above or mostly below it' : 'Whether values in one group tend to be larger'], ['unsure', 'Not sure: recommend for me']], st.focus, v => { st.focus = v; st.chosen = null; render(); }),
        el('div', { class: 'aside' }, learnLink('param')));
    }
    parts.push(card(`${sn(4)}. About your numbers`, ...step4));
    if (!st.kind || (st.kind === 'continuous' && (!st.focus || (st.question !== 'relate' && !st.growth)))) return finish(parts, keep);

    const rec = recommend(data);
    if (rec.unsupported) { parts.push(card(`${sn(5)}. Recommended test`, el('div', { class: 'msg warn', text: rec.unsupported }))); return finish(parts, keep); }
    const [recCard, testId, blocked] = recommendation(rec, data, `${sn(5)}. Recommended test, and its assumptions`);
    parts.push(recCard);
    if (blocked) { parts.push(el('div', { class: 'msg warn', text: 'This test cannot run on these data: see the assumption marked ×.' })); return finish(parts, keep); }

    /* 6. result */
    const res = run(testId, data);
    const unit = st.question !== 'relate' && st.layout === 'long' && /mg|_mg$/.test(t.cols[st.value].name) ? 'mg' : '';
    parts.push(resultCard(testId, res, data, t, unit));
    finish(parts, keep);
  }
  /* The recommended (or chosen) test, why, each assumption checked against the data, and the other options. */
  const FAMILY = { parametric: 'Parametric', nonparametric: 'Nonparametric', counts: 'Counts' };
  function recommendation(rec, data, title) {
    const testId = st.chosen && (st.chosen === rec.id || rec.alternatives.includes(st.chosen)) ? st.chosen : rec.id;
    /* 5. recommendation and assumptions */
    const tdef = T.tests[testId];
    const recBox = el('div', { class: 'rec' },
      el('div', { class: 'rechead' }, el('span', { class: 'badge ' + tdef.family, text: FAMILY[tdef.family] }), el('h4', { text: tdef.name }),
        testId === rec.id ? el('span', { class: 'tag', text: 'Recommended' }) : el('span', { class: 'tag alt', text: 'Your choice' })),
      el('p', { class: 'answers', text: tdef.answers }),
      testId === rec.id ? el('div', { class: 'why' }, el('b', { text: 'Why this test: ' }), md(rec.why)) : el('div', { class: 'why' }, el('b', { text: 'When to choose it: ' }), WHEN[testId] || ''),
      explain('tests', testId), el('div', { class: 'aside' }, learnLink(tdef.lesson)));
    for (const c of rec.cautions) recBox.append(el('div', { class: 'msg warn', text: c }));
    const checks = el('ul', { class: 'checks' });
    let blocked = false;
    for (const key of tdef.assumptions) {
      const a = T.assumptions[key], [status, text, fig] = checkAssumption(key, { data, testId });
      if (status === 'stop') blocked = true;
      const li = el('li', { class: 'check ' + status },
        el('span', { class: 'icon', 'aria-hidden': 'true', text: { ok: '✓', info: 'i', warn: '!', stop: '×' }[status] }),
        el('div', {}, el('b', { text: a.title }), el('span', { class: 'sr', text: ` (${{ ok: 'met', info: 'information', warn: 'caution', stop: 'not met' }[status]})` }),
          el('p', { class: 'yours', text: text }), md(a.plain, 'p'),
          el('details', {}, el('summary', { text: 'In statistical terms, and how Tally checks it' }), md(a.formal, 'p'), el('p', { class: 'how', text: a.check })),
          fig ? qqRow(data, testId, fig) : null, el('div', { class: 'aside' }, learnLink(a.lesson))));
      checks.append(li);
    }
    const altIds = [rec.id, ...rec.alternatives].filter(id => id !== testId);
    const others = !altIds.length ? null : el('div', { class: 'alts' }, el('h4', { text: 'Other options' }),
      [rec.id, ...rec.alternatives].filter(id => id !== testId).map(id => el('div', { class: 'alt' }, el('div', {}, el('b', { text: T.tests[id].name }), el('span', { class: 'badge small ' + T.tests[id].family, text: T.tests[id].family }),
        el('p', { text: id === rec.id ? 'Tally\'s recommendation for your answers.' : WHEN[id] || '' })), U.button(id === rec.id ? 'Use the recommended test' : 'Use this test instead', () => { st.chosen = id; render(); }))));
    return [card(title, recBox, el('h4', { class: 'sub', text: 'Assumptions, checked against your data' }), checks, others), testId, blocked];

  }
  /* Every answer redraws the wizard, so the control that had keyboard focus is found again in the new page:
     a radio by its group and value, anything else by its position among the controls of the same kind. */
  function finish(parts, keep) {
    const tb = app.table(); if (tb) bind(tb);
    const a = document.activeElement, had = a && box.contains(a) && a !== box;
    let key = null;
    if (had) { const same = [...box.querySelectorAll(a.tagName)]; key = { tag: a.tagName, type: a.type, name: a.name, value: a.value, i: same.indexOf(a), text: a.tagName === 'BUTTON' ? a.textContent : null }; }
    box.replaceChildren(...parts); box.scrollTop = keep;
    if (!key) return;
    let target = null;
    if (key.type === 'radio') target = [...box.querySelectorAll('input[type="radio"]')].find(r => r.name === key.name && r.value === key.value);
    if (!target && key.text !== null) target = [...box.querySelectorAll('button')].find(b => b.textContent === key.text);
    if (!target) target = box.querySelectorAll(key.tag)[key.i];
    if (target) target.focus({ preventScroll: true });
  }

  function preview(data) {
    const th = app.th();
    if (st.question === 'relate') {
      return el('div', { class: 'preview' }, U.chartBox(C.scatter(data.x.map((x, i) => ({ x, y: data.y[i], tip: `${data.ids[i]}: (${f(x)}, ${f(data.y[i])})` })), th, 420, 280, { xTitle: data.xName, yTitle: data.yName })),
        U.kv([['Complete rows', String(data.x.length)], ...data.notes.map(n => ['Note', n])]));
    }
    const rows = data.groups.map(g => { const d = S.describe(g.values); return [g.name, `n = ${d.n}${g.text ? `, ${g.text} text cell${g.text === 1 ? '' : 's'} left out` : ''}${g.blank ? `, ${g.blank} blank` : ''}; mean ${f(d.mean)}, SD ${f(d.sd)}, median ${f(d.median)}`]; });
    if (data.paired && data.pairsLeftOut) rows.push(['Not paired', `${data.pairsLeftOut} value${data.pairsLeftOut === 1 ? '' : 's'} from individuals measured in only one condition`]);
    const groups = data.groups.map(g => ({ name: g.name, values: g.values, ids: g.ids }));
    return el('div', { class: 'preview' }, U.chartBox(C.dotPlot(groups, th, Math.max(320, 120 * groups.length + 120), 260, { summary: 'mean-sd' })), U.kv(rows));
  }
  function qqRow(data, testId, which) {
    const th = app.th(), logScale = testId.startsWith('log'), tv = v => (logScale ? v.map(Math.log) : v);
    if (which === 'qqdiff') {
      const g = data.groups, d = logScale ? g[1].values.map((v, i) => Math.log(v) - Math.log(g[0].values[i])) : g[1].values.map((v, i) => v - g[0].values[i]);
      return el('div', { class: 'qqrow' }, U.chartBox(C.qq(d, th, 230, 200, { yTitle: logScale ? 'Difference of logs' : 'Difference' }), 'Differences'));
    }
    return el('div', { class: 'qqrow' }, data.groups.map((g, i) => U.chartBox(C.qq(tv(g.values), th, 220, 200, { yTitle: logScale ? 'log value' : 'Value', color: th.series[i % th.series.length] }), g.name)));
  }

  function resultCard(testId, res, data, t, unit) {
    const th = app.th(), tdef = T.tests[testId], r = res.r;
    const kids = [el('p', { class: 'stat', text: `${tdef.name}: ${statLine(res)}` }), el('p', { class: 'interp', text: interpret(testId, res, unit) })];
    if (res.kind === 'twoway' && r.ok) {
      kids.push(el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, ['Source', res.log ? 'Sum of squares (ln scale)' : 'Sum of squares', 'df', 'Mean square', 'F', 'p'].map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, [[res.aName, r.A], [res.bName, r.B], [`${res.aName} × ${res.bName}`, r.AB], ['Residual', r.residual]].map(([name, e]) => el('tr', {}, el('th', { scope: 'row', text: name }),
          el('td', { text: f(e.ss, 4) }), el('td', { text: String(e.df) }), el('td', { text: f(e.ms, 4) }), el('td', { text: e.F !== undefined ? f(e.F, 3) : '' }), el('td', { class: e.p < ALPHA ? 'sig' : '', text: e.p !== undefined ? pT(e.p) : '' }))))));
    }
    if (res.kind === 'omnibus') {
      const simul = res.adjust !== 'Holm', est = res.rank ? 'Mann-Whitney P(larger), ties as half' : res.prank ? 'Median change (the Wilcoxon test compares ranked changes)' : (res.log ? (res.repeated ? 'Geometric mean ratio' : 'Ratio') + (simul ? ' (simultaneous 95% CI)' : ' (95% CI)') : (res.repeated ? 'Mean change' : 'Difference') + ' (' + (unit ? unit + ', ' : '') + (simul ? 'simultaneous 95% CI)' : '95% CI)'));
      const tb = el('table', { class: 'pairs' }, el('thead', {}, el('tr', {}, (simul ? ['Comparison', est, `p, ${res.adjust}`] : ['Comparison', est, 'p', 'p, Holm-corrected']).map(h => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, res.pairs.map(p => el('tr', {}, el('th', { scope: 'row', text: `${p.b} vs ${p.a}` }),
          el('td', { text: !p.r.ok ? p.r.message : res.rank ? `P(larger) ${f(p.r.ps, 2)}` : res.prank ? f(p.r.median) : res.log ? `${f(Math.exp(p.r.diff), 3)} (${f(Math.exp(p.r.ci[0]), 3)} to ${f(Math.exp(p.r.ci[1]), 3)})` : `${f(p.r.diff)} (${f(p.r.ci[0])} to ${f(p.r.ci[1])})` }),
          simul ? null : el('td', { text: p.r.ok ? pT(p.r.p) : '–' }), el('td', { class: p.adj < ALPHA ? 'sig' : '', text: pT(p.adj) })))));
      /* Dunnett's test comes from the engine a moment later (dunnettFor): nothing is shown until it is in; a refusal is said in one line */
      kids.push(res.pending ? el('p', { class: 'note', role: 'status', text: trw('Working…') }) : res.failed ? el('p', { class: 'note', role: 'alert', text: trw('Dunnett\'s test could not be run on these groups.') }) : tb);
    }
    /* figure */
    const figOpts = el('div', { class: 'row' });
    let fig;
    if (st.question === 'relate') {
      fig = C.scatter(data.x.map((x, i) => ({ x, y: data.y[i], tip: `${data.ids[i]}: (${f(x)}, ${f(data.y[i])})` })), th, 480, 340, { xTitle: data.xName, yTitle: data.yName, fit: testId === 'pearson' });
    } else {
      const groups = data.groups.map(g => ({ name: g.name, values: g.values, ids: g.ids })), yT = st.layout === 'long' ? t.cols[st.value].name : 'Value';
      const w = Math.max(360, 110 * groups.length + 140), o = { yTitle: yT, summary: st.summary, unit };
      fig = st.plot === 'box' ? C.boxPlot(groups, th, w, 340, o) : st.plot === 'violin' ? C.violin(groups, th, w, 340, o) : C.dotPlot(groups, th, w, 340, Object.assign(o, { bar: st.plot === 'bar' }));
      figOpts.append(U.segmented({ label: 'Plot', options: [['dots', 'Dots'], ['bar', 'Bar and dots'], ['box', 'Box'], ['violin', 'Violin']], value: st.plot, onChange: v => { st.plot = v; render(); } }));
      if (st.plot === 'dots' || st.plot === 'bar') figOpts.append(U.segmented({ label: 'Lines', options: [['mean-sd', 'Mean ± SD'], ['mean-sem', 'Mean ± SEM'], ['mean-ci', 'Mean, 95% CI'], ['median-iqr', 'Median, IQR']], value: st.summary, onChange: v => { st.summary = v; render(); } }));
    }
    const exportFig = (kind, dpi) => {
      const light = C.THEMES.light;
      let chart;
      if (st.question === 'relate') chart = C.scatter(data.x.map((x, i) => ({ x, y: data.y[i] })), light, 480, 340, { xTitle: data.xName, yTitle: data.yName, fit: testId === 'pearson' });
      else {
        const groups = data.groups.map(g => ({ name: g.name, values: g.values })), yT = st.layout === 'long' ? t.cols[st.value].name : 'Value', w = Math.max(360, 110 * groups.length + 140), o = { yTitle: yT, summary: st.summary, unit };   /* as on screen (audit L9) */
        chart = st.plot === 'box' ? C.boxPlot(groups, light, w, 340, o) : st.plot === 'violin' ? C.violin(groups, light, w, 340, o) : C.dotPlot(groups, light, w, 340, Object.assign(o, { bar: st.plot === 'bar' }));
      }
      const svg = chart.svg.replace(/ data-tip="[^"]*"/g, '').replace(/<circle [^>]*fill="transparent"[^>]*\/>/g, '');
      if (kind === 'svg') app.saveFile('Tally figure.svg', svg, 'image/svg+xml'); else app.savePng('Tally figure.png', svg, dpi);
    };
    kids.push(el('div', { class: 'figwrap' }, figOpts, U.chartBox(fig),
      el('div', { class: 'btns' }, U.button('Save figure as SVG', () => exportFig('svg')), U.button('PNG, 300 dpi', () => exportFig('png', 300)), U.button('PNG, 600 dpi', () => exportFig('png', 600)))));
    /* methods and copy */
    const names = st.question === 'relate' ? `${data.xName} and ${data.yName} (n = ${data.x.length})` : describeGroups(data, t);
    let methods = tdef.methods.replace('{groups}', names).replace('{alpha}', String(ALPHA)).replace('{how}', r.how || '').replace(/\{mu\}/g, f(st.mu));
    if (res.control) methods = tdef.methodsControl ? tdef.methodsControl.replace('{groups}', names).replace('{alpha}', String(ALPHA)).replace('{control}', res.control)
      : methods.replace(/pairwise (.+?) with Holm's correction/, `$1 of each group against ${res.control}, with Holm's correction`);
    methods += ` Analysed in Tally ${S.VERSION} (Oscail Office).`;
    kids.push(el('div', { class: 'methods' }, el('h4', { text: 'For your methods section' }), el('p', { text: methods }),
      U.button('Copy the result and methods', () => app.copy(`${tdef.name}: ${statLine(res)}\n${interpret(testId, res, unit)}\n\n${methods}`))));
    kids.push(el('p', { class: 'note', text: `Decision rules ${RULES}; engine ${r.method || ''}.` }));
    return card(`${sn(6)}. Result`, ...kids);
  }
  function describeGroups(data, t) {
    const where = st.filters.map(x => `${t.cols[x.col].name} ${x.value}`).join(', ');
    const ns = data.groups.map(g => g.values.length), same = ns.every(n => n === ns[0]);
    const list = data.groups.map(g => g.name), joined = list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0];
    if (st.question === 'multi') return `${t.cols[st.value].name} by ${t.cols[st.group].name} and ${t.cols[st.factorB].name} (${where ? where + '; ' : ''}${data.groups.map(g => `${g.name} n = ${g.values.length}`).join(', ')})`;
    const what = st.question === 'known' ? t.cols[st.value].name : st.layout === 'long' ? `${t.cols[st.value].name} of ${joined}` : joined;
    const sizes = ns.length === 1 ? `n = ${ns[0]}` : same ? `n = ${ns[0]} per group` : data.groups.map(g => `${g.name} n = ${g.values.length}`).join(', ');
    return `${what} (${where ? where + '; ' : ''}${sizes})`;
  }

  function mount(container, lessonsText, appApi) { T = lessonsText; app = appApi; box = container; render(); }
  /* Answers point at columns by position, so each render notes which column (the object, and its name) each
     answer points at. When columns are inserted, deleted or the table is replaced, every answer follows its own
     column; an answer whose column has gone is cleared, never moved to a neighbour (audit H1, 12 November). */
  const COLKEYS = ['value', 'group', 'subject', 'x', 'y', 'factorB'];
  let bound = null;
  function bind(t) {
    const at = j => (j != null && t.cols[j] ? { o: t.cols[j], n: t.cols[j].name } : null);
    bound = { keys: Object.fromEntries(COLKEYS.map(k => [k, at(st[k])])), filters: st.filters.map(x => at(x.col)), wide: st.wide.map(at) };
  }
  function refind(t, b) {
    if (!b) return null;
    const j = t.cols.indexOf(b.o); if (j >= 0) return j;
    const same = t.cols.flatMap((c, i) => (c.name === b.n ? [i] : []));   /* after undo the columns are new objects: match by a unique name */
    return same.length === 1 ? same[0] : null;
  }
  /* Called when the table changes: keep the answers that still fit it. */
  function tableChanged() {
    const t = app.table(); if (!t) return;
    if (bound) {
      const group = st.group;
      for (const k of COLKEYS) st[k] = refind(t, bound.keys[k]);
      st.filters = st.filters.map((x, i) => ({ col: refind(t, bound.filters[i]), value: x.value })).filter(x => x.col !== null);
      st.wide = bound.wide.map(b => refind(t, b)).filter(j => j !== null);
      if (st.group === null && group !== null) reset('levels', 'control', 'chosen');
    } else {
      const n = t.cols.length, bad = j => j !== null && j >= n;
      for (const k of COLKEYS) if (bad(st[k])) st[k] = null;
      st.filters = st.filters.filter(x => x.col < n); st.wide = st.wide.filter(j => j < n);
    }
    render();
  }
  /* The silkworm walk-through: Day 12 males, Control against Compound X. */
  function presetSilkworm() {
    const t = app.table(), c = name => t.cols.findIndex(x => x.name === name);
    Object.assign(st, { question: 'compare', design: 'independent', layout: 'long', value: c('weight_mg'), group: c('diet'), subject: c('subject'),
      filters: [{ col: c('day'), value: '12' }, { col: c('sex'), value: 'Male' }], levels: null, wide: [], kind: null, growth: null, focus: null, chosen: null });
    render();
  }
  root.Wizard = { mount, render, tableChanged, presetSilkworm, recommend, recommendFor, decide, BUILT, extract, state: st, RULES, statLine, interpret };
})(typeof globalThis !== 'undefined' ? globalThis : this);
