/* The layouts of the Result figure (job figure-layouts-build, 1 Dec 2026; design FL-1, released by Daniel 1 Dec).
   All four keep the ordinary x and y axes; they differ only in how the data are grouped: by the main column (Tally's own
   figure), by a second grouping column, and one within the other (both ways round). A layout is offered only when the
   sheet's columns allow it: exactly one second grouping column (a column labelled as a group or a difference besides the
   main one, or whose "This column holds" says Group), one value a row (no unit made of several rows), every value the
   Result counted found again in the layout. Nothing is computed here but regrouping the values the test used; the
   brackets above the dots are for the main groups only, so they are not drawn for another grouping.
   TallyFigureLayouts.resolve({ t, X, H, labels, order, named }) -> { groupName, secondName, rows: [{ g, s, v }] } | null
   TallyFigureLayouts.layouts(res, groups) -> [{ id, label, by, groups }] (the first is always 'group', the test's own)
   TallyFigureLayouts.draw(layout, F, yTitle) -> F.make's answer; caption(layout, yTitle, tr, one, many) -> text
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (s, v) => (root.TALLY_T && root.TALLY_T.tr ? root.TALLY_T.tr(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const IDS = ['group', 'second', 'groupSecond', 'secondGroup'];
  const MAX_LEVELS = 6, MAX_BARS = 12;
  const bare = n => String(n === undefined || n === null ? '' : n).replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
  const NUM = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;

  /* the rows of the one measure analysed with each row's main group and second grouping, read as the hand-over reads
     the sheet (same labels, same marks); null where a layout cannot be offered */
  function resolve(a) {
    const o = isRec(a) ? a : {}, t = o.t, X = o.X, H = o.H, labels = o.labels;
    if (!t || !t.meta || !Array.isArray(t.cols) || !H || !X || !isRec(labels) || !Array.isArray(labels.cols)) return null;
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), named = String(o.named || '').trim();
    let w = H.find({ cols, labels, options: named ? { order: o.order || [], measure: named } : { order: o.order || [] } });
    if (!w.ok && w.reason === 'measure_not_found') w = H.find({ cols, labels, options: { order: o.order || [] } });
    if (!w.ok || w.wide || w.group < 0 || w.measure < 0 || w.holder >= 0) return null;
    if (!named && (w.measures || []).length > 1) return null;   /* several measures and none named: this is not the one measure of the result */
    const g = w.group, y = w.measure, mc = Array.isArray(t.meta.cols) ? t.meta.cols : [];
    const role = j => (isRec(labels.cols[j]) ? labels.cols[j].role : 'none');
    const second = cols.map((_, j) => j).filter(j => j !== g && j !== y && (role(j) === 'given' || role(j) === 'kind' || (role(j) === 'none' && isRec(mc[j]) && isRec(mc[j].info) && mc[j].info.holds === 'group')));
    if (second.length !== 1) return null;
    const s = second[0], cell = (j, r) => String(cols[j].cells[r] === null || cols[j].cells[r] === undefined ? '' : cols[j].cells[r]).trim();
    const left = (labels.sheet && labels.sheet.left) || [], rows = [];
    for (let r = 0; r < t.rows; r++) {
      const gv = cell(g, r), v = cell(y, r);
      if (!gv || !NUM.test(v)) continue;
      const mk = X.mark(t, r, y);
      if ((mk && (mk.kind === 'out' || mk.kind === 'died')) || left.some(x => x.row === r && (x.col === undefined || x.col === y))) continue;
      rows.push({ g: gv, s: cell(s, r), v: Number(v) });
    }
    return { measureCol: y, groupName: bare(cols[g].name), secondName: bare(cols[s].name), rows };
  }

  const sameValues = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i]);
  const cap1 = w => w.charAt(0).toUpperCase() + w.slice(1);
  const low = w => w.charAt(0).toLowerCase() + w.slice(1);

  /* groups: the test's own groups [{ name, values }] (the Result's data). Only the layouts the data allow */
  function layouts(res, groups) {
    const own = { id: 'group', label: res ? cap1(res.groupName) : tr('Group'), by: res ? res.groupName : '', groups: groups.map(x => ({ name: String(x.name), values: x.values.slice() })) };
    if (!res || !Array.isArray(groups) || groups.length < 1) return [own];
    /* every value the test used is found again here, group by group: otherwise (a value left out, a unit made of rows) only the test's own */
    for (const x of groups) if (!sameValues(x.values, res.rows.filter(r => r.g === String(x.name)).map(r => r.v))) return [own];
    if (res.rows.some(r => !r.s)) return [own];
    const order = groups.map(x => String(x.name)), levels = [...new Set(res.rows.map(r => r.s))];
    if (levels.length < 2 || levels.length > MAX_LEVELS) return [own];
    const vals = (g, s) => res.rows.filter(r => (g === null || r.g === g) && (s === null || r.s === s)).map(r => r.v);
    const mk = (id, label, by, list) => ({ id, label, by, groups: list.filter(x => x.values.length) });
    const A = res.groupName, B = res.secondName;
    const out = [own,
      mk('second', cap1(B), B, levels.map(s => ({ name: s, values: vals(null, s) }))),
      mk('groupSecond', tr('{b} within {a}', { b: cap1(B), a: low(A) }), tr('{a} and {b}', { a: A, b: B }), order.flatMap(g => levels.map(s => ({ name: g + ' ' + s, values: vals(g, s) })))),
      mk('secondGroup', tr('{a} within {b}', { a: cap1(A), b: low(B) }), tr('{b} and {a}', { a: A, b: B }), levels.flatMap(s => order.map(g => ({ name: s + ' ' + g, values: vals(g, s) }))))];
    return out.filter(l => l.groups.length >= 1 && l.groups.length <= MAX_BARS);
  }

  /* the figure of a layout: the dots, the mean and its interval, no brackets (the test compares the main groups) */
  function draw(layout, F, yTitle, extra) {
    if (!F || !F.make) return { ok: false, reason: 'no-figure-code' };
    /* the x title is the column the layout groups by, as on the test's own figure (trial-gaps b, 5 Dec 2026) */
    return F.make(Object.assign({ graph: 'dots', key: { show: false }, comparisons: 'none', titles: { x: layout.by ? String(layout.by) : null } }, extra || null), { groups: layout.groups, yTitle });
  }
  /* the column's name inside a sentence: "by batch", but an abbreviation kept ("by BMI") (job figure-words, 5 Dec 2026) */
  const lowBy = t => { const w = String(t || '').split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(t) : String(t || '').charAt(0).toLowerCase() + String(t || '').slice(1); };
  /* the legend under a layout's figure, in the words of the Result figure's own */
  function caption(layout, yTitle, one, many) {
    const n = layout.groups.map(g => g.values.length), same = n.every(x => x === n[0]);
    return tr('{y} of {many} by {by}. Each dot is one {one} ({n}). Bracket: mean and 95% CI.', {
      y: yTitle, many, by: lowBy(layout.by), one, n: same ? tr('n = {n} per {g}', { n: n[0], g: lowBy(layout.by) }) : layout.groups.map((g, i) => `${g.name} n = ${n[i]}`).join(', ') });
  }
  const valid = id => IDS.includes(id);
  /* the layout saved with the project (p.figures.layout), if the data still allow it, else the test's own */
  const pick = (list, id) => list.find(l => l.id === id) || list[0];

  const api = { resolve, layouts, draw, caption, valid, pick, IDS };
  root.TallyFigureLayouts = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
