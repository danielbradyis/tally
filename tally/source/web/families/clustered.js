// Categories from units that share holders, and categories read over time (job survival extras, 5 Dec 2026): `clusteredcat`, the
// shares in each category compared between groups when several units share each holder (engine/results/clusteredcat.mjs
// clusteredcat: baseline-category multinomial logit, CR2 variance by holder, t on the Bell-McCaffrey df, Holm across the relative risk
// ratios, the main P the smallest Holm P), and `catslope`, how fast a category changes over time compared between groups (the same
// model with group, time and group x time; CR2 by subject or holder; the ratio per unit of time of the relative risk ratios). Numbers
// come only from the engine; the figure (the share of each category in each group, or at each time in each group) is drawn here from
// the counts, as families/factormodels.js draws its own. The contract: families/registry.js. MIT License, Copyright (c) 2026 Daniel Brady.
(function (root) {
  'use strict';
  const R = root.TallyResultFamilies || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./registry.js') : null);
  if (!R) return;
  const TESTS = { clusteredcat: { input: { kind: 'variables' }, extra: [], report: true }, catslope: { input: { kind: 'variables' }, extra: [], report: true } };
  const NAMES = { clusteredcat: 'Multinomial model with a robust variance by holder (relative risk ratios)',
    catslope: 'Multinomial model of the change over time (ratio of relative risk ratios per unit of time)' };
  /* the chooser's own name for catslope (choice.js TEST_NAMES), longer than the list's; with ", the {holder} as the cluster" it is still run as chosen */
  const CHOSEN_CATSLOPE = 'Multinomial model with the time and its interaction with the sides, a robust variance by subject or holder (ratio of relative risk ratios per unit of time)';
  const NB = ' ';
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = (v, d) => { if (!fin(v)) return ''; const s = v.toFixed(d); return (/^-0\.?0*$/.test(s) ? s.slice(1) : s).replace('-', '−'); };
  const ratio = v => (!fin(v) ? '' : v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
  const colName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lower1 = s => { const w = String(s).split(/\s/)[0]; return w === w.toUpperCase() && /[A-Z]/.test(w) ? String(s) : String(s).charAt(0).toLowerCase() + String(s).slice(1); };
  const cap1 = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const pEq = t => R.P.bound(`P${NB}=${NB}${R.P.text(t.p, t.shown, t.belowFloor)}`);
  const pHolm = c => R.P.bound(`P${NB}=${NB}${R.P.text(c.pHolm, c.pHolmShown, false)}`);
  const hasCi = c => !!c && Array.isArray(c.ci) && c.ci.length === 2 && c.ci.every(fin);
  const ci = (c, tr) => `${ratio(c.ci[0])} ${tr('to')} ${ratio(c.ci[1])}`;

  /* ---------------- the datasheet: the group, category (and holder, date) of each row ---------------- */
  const roleAt = (labels, role) => (labels && Array.isArray(labels.cols) ? labels.cols.findIndex(c => c && c.role === role) : -1);
  function gather({ t, X, labels, groupNames }, { tr, PL, root: W }) {
    const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), need = { reason: tr('Mark a group column and a column of categories in the datasheet.') };
    const w = W.TallyHandover.find({ cols, labels, options: { order: groupNames } });
    if (!w.ok || w.group < 0 || w.measure < 0) return need;
    const jg = w.group, jy = w.measure, id = w.id, jh = w.holder >= 0 ? w.holder : -1, jd = roleAt(labels, 'date'), cell = (j, r) => String(t.cols[j].cells[r] == null ? '' : t.cols[j].cells[r]).trim(), rows = [];
    for (let r = 0; r < t.rows; r++) {
      const g = cell(jg, r), v = cell(jy, r);
      if (!g && !v) continue;
      const mk = X.mark(t, r, jy) || (id >= 0 ? X.mark(t, r, id) : null);
      rows.push({ row: r, id: id >= 0 ? cell(id, r) : String(r + 1), group: g, value: v, holder: jh >= 0 ? cell(jh, r) : '', mark: mk && (mk.kind === 'out' || mk.kind === 'died') ? mk : null });
    }
    const seen = [...new Set(rows.map(q => q.group).filter(Boolean))];
    const order = groupNames.length && groupNames.every(n => seen.includes(n)) && seen.every(n => groupNames.includes(n)) ? groupNames : seen;
    const head = X.header(t, jy);
    return { sheet: { cols, labels }, rows, order, measure: head[0], unit: head[3], unitShort: PL().unitShort(head[3]), groupCol: t.cols[jg].name, measureCol: t.cols[jy].name,
      decimals: 0, others: [], holder: jh >= 0 ? t.cols[jh].name : '', dateCol: jd >= 0 ? t.cols[jd].name : '' };
  }
  function screen(d, an, { tr, trn, list }) {
    const live = d.rows.filter(r => !r.mark && r.value !== ''), out = d.rows.filter(r => r.mark).length;
    const per = g => String(d.holder ? new Set(live.filter(r => r.group === g && r.holder).map(r => r.holder)).size : new Set(live.filter(r => r.group === g).map(r => r.id)).size);
    return { card: tr('Compare categories'), title: tr('Compare categories'),
      heads: [tr('Columns'), tr('Groups'), d.holder ? tr('{u}: how many per group', { u: d.holder }) : tr('Per group'), tr('Categories'), tr('Left out or died')],
      cells: [[d.groupCol, d.measureCol].concat(d.dateCol ? [d.dateCol] : [], d.holder ? [d.holder] : []).join(', '), d.order.join(', '), list(d.order.map(per)),
        [...new Set(live.map(r => r.value))].join(', '), out ? trn(out, '1 left out', '{n} left out') : tr('None')],
      checks: [[d.order.length >= 2, d.order.length === 2 ? tr('Two groups') : tr('{n} groups', { n: d.order.length })]] };
  }

  /* ---------------- the engine ---------------- */
  const fits = (id, input) => {
    const keys = id === 'catslope' ? ['group', 'time', 'outcome'] : ['group', 'holder', 'outcome'];
    if (!isRec(input) || !keys.every(k => Array.isArray(input[k]))) return 'bad_columns';
    if (!keys.every(k => input[k].length === input.outcome.length)) return 'columns_differ_in_length';
    return new Set(input.group.map(String)).size < 2 ? 'fewer_than_2_groups' : null;
  };
  /* what the result keeps of the input: each group's categories, times and units (the figure's counts, never a statistic) */
  function input(b) {
    const x = b.input, cl = b.columns || {}, names = Array.isArray(cl.names) ? cl.names.map(String) : [], order = [...new Set(x.group.map(String))];
    const groups = order.map(g => { const idx = x.group.map((v, i) => i).filter(i => String(x.group[i]) === g);
      return { name: g, values: idx.map(i => String(x.outcome[i])), times: Array.isArray(x.time) ? idx.map(i => x.time[i]) : undefined,
        holders: Array.isArray(x.holder) ? idx.map(i => String(x.holder[i])) : Array.isArray(x.subject) ? idx.map(i => String(x.subject[i])) : undefined, fac: names, hname: cl.holderName ? String(cl.holderName) : '' }; });
    return { groups, missing: groups.map(g => ({ name: g.name, count: 0 })) };
  }
  async function runs(A, id, inp, options, unit, call) { return { primary: await call(A, id, inp, options), robustness: [], power: null, means: [] }; }
  /* the engine ran the plan's model: Holm across the ratios at the planned level, or every P withheld with its reason */
  const plannedAs = (an, pr) => !!(pr && pr.ok && pr.effect && pr.effect.family && /^holm/.test(String(pr.effect.family.adjustment))
    && ((pr.test && (pr.test.alpha === undefined || pr.test.alpha === an.alpha)) || (!pr.test && !!pr.testReason)));

  /* each unit's rows are the test's own data (its model takes the holder or subject as the cluster): the rows per unit, so the Result page keeps
     every row and never replaces them by unit means (result.js run, registry.js perUnit); 1 for a list of groups */
  const perUnit = (id, x) => { const u = x && !Array.isArray(x) ? (Array.isArray(x.holder) ? x.holder : Array.isArray(x.subject) ? x.subject : null) : null; return u && u.length ? u.length / new Set(u.map(String)).size : 1; };

  /* ---------------- the plan ---------------- */
  const plans = (c, g) => { const k = c.k || g.length, bl = Array.isArray(c.blocks) ? c.blocks.length : Array.isArray(c.blockRoles) ? c.blockRoles.length : c.blocks;
    return k >= 2 && !bl && !c.summary && !c.start && !c.log && !c.reps && !c.mixed && !c.family && (c.id === 'clusteredcat' && c.inTurn ? true : !c.period && !c.inTurn) && (c.id === 'catslope' ? !!c.slope : !!c.cluster); };
  /* the chooser's names: catslope with ", the {holder} as the cluster" in the pack's own word for a holder */
  /* clusteredcat given in turn (choice.js: ", with the period, each {holder} having every condition in turn"; job last-routes, 6 Dec 2026) */
  const TURN_CAT = /^Multinomial model with a robust variance by holder \(relative risk ratios\), with the period, each \S+ having every condition in turn$/;
  const named = id => (id === 'catslope' ? Object.assign([], { includes: n => new RegExp('^' + CHOSEN_CATSLOPE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ', the \\S+ as the cluster$').test(String(n)) })
    : id === 'clusteredcat' ? Object.assign([], { includes: n => TURN_CAT.test(String(n)) }) : []);
  const planWords = (id, o, tr) => (id === 'catslope'
    ? tr('Multinomial model with the group, the time and their interaction, a robust variance by subject or holder (CR2): the ratio per unit of time of each relative risk ratio against the first group, Holm-adjusted, two-sided')
    : tr('Multinomial model with a robust variance by holder (CR2): relative risk ratios of each group against the first, each category against the first, Holm-adjusted, two-sided'));
  const planCompares = () => ({ control: '', pairs: 1 });
  const planCount = (id, { alpha }, tr) => ({ level: tr('Significance level {a}, the ratios Holm-adjusted', { a: alpha }), comparisons: tr('Each group against the first, for each category against the first, Holm-adjusted') });

  /* ---------------- the facts of a result ---------------- */
  function facts(p, kit) {
    const { tr, PL } = kit, R0 = p.result, D = R0.data, pr = R0.primary.result, id = R0.primary.test, a = p.plan.answers, s = PL().subj(a), g0 = D.groups[0] || {}, fac = Array.isArray(g0.fac) ? g0.fac : [];
    const alpha = (R0.planned && R0.planned.alpha) || a.alpha || (pr.test && pr.test.alpha) || 0.05, ef = pr.effect || {}, W = root.TallySheet;
    const turn = pr.design === 'crossover', slope = id === 'catslope', byHolder = !slope || pr.cluster === 'holder';
    const h1 = lower1(colName(D.holder || g0.hname || '') || (byHolder ? tr('holder') : s.one));
    return { id, slope, turn, R0, D, pr, s, ef, alpha, many: s.many, one: s.one, cons: ef.contrasts || [], held: !pr.test && !!pr.testReason,
      F: colName(fac[0] || D.groupCol) || tr('group'), T: colName(fac[1] || D.dateCol) || tr('time'), y: colName(D.measureCol) || D.measure || tr('category'),
      hOne: h1, hMany: byHolder ? (W && W.plural ? W.plural(h1) : h1 + 's') : s.many, levels: (pr.levels || []).map(String), ref: String(pr.reference), ctl: String(pr.control) };
  }
  /* the joint test of 3 or more conditions in turn (HTZ F) is the main test there (job last-routes, 6 Dec 2026) */
  const statOf = (T, tr) => (T.statistic === 'F' && Array.isArray(T.df) ? `F(${T.df[0]}, ${num(T.df[1], 1)})${NB}=${NB}${num(T.value, 2)}, ${pEq(T)}` : fin(T.value) && fin(T.df) ? `t(${num(T.df, 1)})${NB}=${NB}${num(T.value, 2)}, ${pEq(T)}` : tr('smallest Holm-adjusted {p}', { p: pEq(T) }));
  /* plain: the Result page's words (job plain-words, 6 Dec 2026): the finding with its P; the model, the robust variance, F or t and Holm
     are in All the details. The report keeps the full words. */
  function words(x, kit, plain) {
    const { tr } = kit, f = lower1(x.F), y = lower1(x.y), T = x.pr.test;
    const by = tr('a robust variance by {h} (CR2)', { h: x.hOne });
    const of0 = (x.cons[0] || {}).of || ['', ''], same = x.cons.every(c => c.of[0] === of0[0]);
    /* one ratio: its own P (nothing to adjust); several: Holm's */
    const one = x.cons.length === 1, pOf = c => (one ? pEq({ p: c.p, shown: c.shown, belowFloor: c.belowFloor }) : (plain ? tr('adjusted') : tr('Holm-adjusted')) + ' ' + pHolm(c));
    const item = c => `${hasCi(c) && fin(one ? c.p : c.pHolm) ? `${ratio(c.estimate)} (${tr('95%{nb}CI {r}; {p}', { nb: NB, r: ci(c, tr), p: pOf(c) })})` : `${ratio(c.estimate)} (${tr('estimate only')})`} ${tr('for {cat} versus {ref}', { cat: c.outcome[0], ref: x.ref })}${same ? '' : ' ' + tr('in {a} against {b}', { a: c.of[0], b: c.of[1] })}`;
    const ratios = x.slope ? tr('ratio of relative risk ratios per {t}', { t: lower1(x.T) }) : tr('relative risk ratio');
    const more = x.slope ? tr('above 1: rising faster than {ref}', { ref: x.ref }) : tr('above 1: more often than {ref}', { ref: x.ref });
    const head = tr(same ? 'Relative to {c}, the {r} ({more}{held}) for {a} was' : 'The {r} ({more}{held}) was', { r: ratios, c: of0[1], a: of0[0], more, held: x.held ? '; ' + tr('estimates only') : '' });
    let lead;
    if (x.held) lead = R.sciLine(x.slope ? tr('How {y} changed per {t}, by {f}', { y, t: lower1(x.T), f }) : tr('{y} by {f}', { y: x.y, f }),
      plain ? (x.turn ? tr('No P value or interval is given, because there are too few {hs} for the test', { hs: x.hMany }) : tr('No P value or interval is given, because a category was seen in fewer than 3 {hs} of a group', { hs: x.hMany }))
      : x.turn ? tr('Multinomial model with {f} and the period, {by}; no P value or interval is given, because there are too few {hs} for the robust test (fewer than 3 degrees of freedom)', { f, by, hs: x.hMany })
        : tr('Multinomial model with {by}; no P value or interval is given, because a category was seen in fewer than 3 {hs} of a group', { by, hs: x.hMany }));
    else { const sig = fin(T.p) && T.p < x.alpha;
      const say = x.slope ? (sig ? tr('The change in {y} per {t} differed by {f}', { y, t: lower1(x.T), f }) : tr('The change in {y} per {t} did not differ significantly by {f}', { y, t: lower1(x.T), f }))
        : (sig ? tr('The share with {y} differed by {f}', { y, f }) : tr('The share with {y} did not differ significantly by {f}', { y, f }));
      lead = plain ? R.P.bound(`${say} (${T.statistic === 'F' || (fin(T.value) && fin(T.df)) ? pEq(T) : tr('smallest adjusted {p}', { p: pEq(T) })}).`) : R.sciLine(say, `(${statOf(T, tr)})`); }
    return [lead, x.cons.length ? `${head} ${x.cons.map(item).join('; ')}.${plain || one || x.held ? '' : ' ' + tr('The 95% CIs are not adjusted for multiple comparisons.')}` : ''].filter(Boolean);
  }
  function checks(x, tr) {
    const ck = x.pr.checks || [], out = [], de = ck.find(c => c.id === 'design_effect'), size = ck.find(c => c.id === 'holder_size' || c.id === 'readings_per_cluster');
    if (de && fin(de.value)) out.push({ label: tr('Design effect'), text: tr('the robust variance is up to {v} times the variance the model expects if each row were independent', { v: num(de.value, 2) }) });
    if (size && fin(size.min)) out.push({ label: x.slope ? tr('Readings per {h}', { h: x.hOne }) : tr('Rows per {h}', { h: x.hOne }), text: size.min === size.max ? String(size.min) : tr('{lo} to {hi}', { lo: size.min, hi: size.max }) });
    return out;
  }
  /* each group: rows, units, and the count (%) of each category */
  function tableData(x, tr) {
    const units = x.slope ? (x.pr.cluster === 'holder' ? 'holders' : 'subjects') : 'holders';
    return { head: [x.F, x.slope ? tr('Readings') : 'n', cap1(x.hMany)].concat(x.levels.map(l => `${l} (%)`)),
      rows: (x.pr.groups || []).map(g => [String(g.name), String(g.n), String(g[units] != null ? g[units] : '')].concat((g.counts || []).map(k => `${k} (${num(g.n ? 100 * k / g.n : 0, 0)})`))) };
  }

  /* ---------------- the figure: stacked shares of each category, one bar for each group (or each time, a panel for each group) ---------------- */
  const esc = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const INK = '#1d2b3a', PAL = ['#0072B2', '#D55E00', '#009E73', '#E69F00', '#56B4E9', '#CC79A7', '#F0E442', '#999999'];
  const TX = (x0, y0, t, o) => `<text x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" font-size="13" fill="${INK}"${o || ''}>${esc(t)}</text>`;
  const LN = (x1, y1, x2, y2) => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>`;
  function chart(x, tr) {
    const gs = x.D.groups || [], L = x.levels;
    if (!gs.length || !L.length) return null;
    /* the panels: one with a bar for each group, or (catslope) one for each group with a bar for each time */
    const panels = x.slope ? gs.map(g => { const ts = [...new Set((g.times || []).filter(fin))].sort((a, b) => a - b);
      return { title: g.name, bars: ts.map(t => ({ label: String(+t.toFixed(4)), vals: g.values.filter((v, i) => g.times[i] === t) })) }; }) : [{ title: '', bars: gs.map(g => ({ label: g.name, vals: g.values })) }];
    const most = Math.max(...panels.map(p => p.bars.length)), PW = 40 + 34 * most, PH = 170, L0 = 60, T0 = x.slope ? 30 : 14, legend = 120, W = L0 + PW * panels.length + legend, H = T0 + PH + 52;
    let s = '';
    panels.forEach((p, pi) => {
      const x0 = L0 + pi * PW, yb = T0 + PH, Y = v => yb - (PH - 10) * v, gap = (PW - 20) / Math.max(1, p.bars.length);
      if (p.title) s += TX(x0 + PW / 2, T0 - 10, cut(`${x.F} ${p.title}`, 30), ' text-anchor="middle"');
      s += LN(x0 + 6, T0, x0 + 6, yb) + LN(x0 + 6, yb, x0 + PW - 6, yb);
      if (pi === 0) for (let v = 0; v <= 1.0001; v += 0.25) s += LN(x0 + 2, Y(v), x0 + 6, Y(v)) + TX(x0, Y(v) + 4, String(Math.round(v * 100)), ' text-anchor="end"');
      p.bars.forEach((b, i) => { const u = x0 + 12 + gap * (i + 0.5), w = Math.min(26, gap * 0.7); let acc = 0;
        L.forEach((l, j) => { const v = b.vals.length ? b.vals.filter(q => q === l).length / b.vals.length : 0;
          s += `<rect x="${(u - w / 2).toFixed(1)}" y="${Y(acc + v).toFixed(1)}" width="${w.toFixed(1)}" height="${(Y(acc) - Y(acc + v)).toFixed(1)}" fill="${PAL[j % PAL.length]}" stroke="#fff" stroke-width="0.6"/>`; acc += v; });
        s += TX(u, yb + 16, cut(b.label, 8), ' text-anchor="middle"'); });
    });
    s += TX(L0 + PW * panels.length / 2, T0 + PH + 40, x.slope ? x.T : x.F, ' text-anchor="middle"');
    s += `<text transform="translate(16 ${(T0 + PH / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="13" fill="${INK}">${esc(tr('Share (%)'))}</text>`;
    L.slice(0, 8).forEach((o, j) => { const lx = L0 + PW * panels.length + 14; s += `<rect x="${lx}" y="${T0 + j * 20}" width="12" height="12" fill="${PAL[j % PAL.length]}"/>` + TX(lx + 18, T0 + j * 20 + 11, cut(o, 12)); });
    return { svg: s, w: W, h: H };
  }
  function legendOf(x, tr) {
    const gs = x.pr.groups || [], units = x.slope && x.pr.cluster !== 'holder' ? 'subjects' : 'holders';
    const n = gs.map(g => tr('{g}: {n} in {h} {hs}', { g: g.name, n: g.n, h: g[units], hs: x.hMany })).join('; ');
    return x.slope ? tr('Share of readings in each category of {y} at each {t}, for each {f} group ({n}).', { y: lower1(x.y), t: lower1(x.T), f: lower1(x.F), n })
      : tr('Share of {many} in each category of {y}, by {f} ({n}).', { many: x.many, y: lower1(x.y), f: lower1(x.F), n });
  }
  const svgOf = (x, tr, sized) => { const c = chart(x, tr); if (!c) return null;
    const lab = esc(legendOf(x, tr)), wMm = Math.round(c.w * 25.4 / 96 * 10) / 10, hMm = Math.round(c.h * 25.4 / 96 * 10) / 10;
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg"${sized ? ` width="${wMm}mm" height="${hMm}mm"` : ''} viewBox="0 0 ${c.w.toFixed(1)} ${c.h.toFixed(1)}" font-family="Lexend,sans-serif" role="img" aria-label="${lab}">${c.svg}</svg>`, w: wMm, h: hMm }; };
  function drawn(kit, x) {
    const { el, tr } = kit, g = svgOf(x, tr, false);
    if (!g) return el('div', { class: 'rfig' }, el('p', { class: 'qerr', text: R.figureWords('no-data', tr) }));
    return el('figure', { class: 'rfig' }, el('div', { class: 'svgbox', svg: g.svg }), el('figcaption', {}, el('b', { text: tr('Figure 1.') + ' ' }), legendOf(x, tr)), kit.editLink ? kit.editLink() : null);
  }

  /* ---------------- the Result page and All the details ---------------- */
  function view(p, kit) {
    const { el, tr } = kit, x = facts(p, kit), t = tableData(x, tr), ck = checks(x, tr);
    const table = el('table', { class: 'rtab' }, el('thead', {}, el('tr', {}, t.head.map(h => el('th', { text: h })))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((c, i) => el('td', { text: c, class: i < 1 ? 'lv' : null }))))));
    const box = el('div', { class: 'ftab' }, table, ck.length ? el('h3', { class: 'ckh', text: tr('Checks') }) : null, ck.length ? el('ul', { class: 'chk' }, ck.map(c => el('li', {}, el('b', { text: c.label + ': ' }), c.text))) : null);
    return { words: words(x, kit, true), table: box, figure: drawn(kit, x) };
  }
  const effects = (x, tr) => x.cons.map(c => [tr('{r}, {a} against {b}, {o} against {ref}', { r: x.slope ? tr('Ratio of relative risk ratios per {t}', { t: lower1(x.T) }) : tr('Relative risk ratio'), a: c.of[0], b: c.of[1], o: c.outcome[0], ref: c.outcome[1] }),
    `${ratio(c.estimate)}` + (hasCi(c) ? `, 95% CI ${ci(c, tr)}` : ` (${tr('estimate only')})`) + (fin(c.t) && fin(c.df) ? `; t(${num(c.df, 1)}) = ${num(c.t, 2)}` : '') + (x.cons.length > 1 && fin(c.pHolm) ? `; ${tr('P (Holm) = {p}', { p: R.P.text(c.pHolm, c.pHolmShown, false) })}` : fin(c.p) ? `; P = ${R.P.text(c.p, c.shown, c.belowFloor)}` : '')]);
  function details(p, kit) {
    const { tr, trn, kv, el } = kit, x = facts(p, kit), pr = x.pr, T = pr.test, J = pr.joint;
    const rows = [[tr('Test'), x.turn ? tr('Baseline-category multinomial logit with {f} and the period, each {h} having every {f} in turn; CR2 robust variance by {h}, t on the Bell-McCaffrey degrees of freedom; Holm across the ratios; {main}; two-sided', { f: x.F, h: x.hOne, main: T && T.statistic === 'F' ? tr('the P for {f} is the joint test of them all (HTZ)', { f: x.F }) : tr('the P for {f} is the smallest Holm P', { f: x.F }) }) : x.slope ? tr('Baseline-category multinomial logit with {f}, {t} (linear) and their interaction; CR2 robust variance by {h}, t on the Bell-McCaffrey degrees of freedom; Holm across the ratios; two-sided', { f: x.F, t: x.T, h: x.hOne })
      : tr('Baseline-category multinomial logit with {f}; CR2 robust variance by {h}, t on the Bell-McCaffrey degrees of freedom; Holm across the ratios; two-sided', { f: x.F, h: x.hOne })],
      [tr('Reference category'), x.ref], [cap1(x.hMany), String(pr.counts && (pr.counts.holders || pr.counts.subjects) || '')],
      T ? [tr('Result'), statOf(T, tr)] : [tr('Result'), tr('no P value or interval (a category in fewer than 3 {hs} of a group)', { hs: x.hMany })], [tr('Significance level'), String((T && T.alpha) || x.alpha)]];
    if (J && J.ok && fin(J.p) && J.information !== false) rows.push([tr('Joint test of the groups (information only)'), `F(${J.df[0]}, ${num(J.df[1], 1)}) = ${num(J.value, 2)}, ${pEq(J)}`]);
    return { data: [], test: [el('h3', { text: tr('Test') }), kv(rows), el('h3', { text: tr('Effect sizes') }), kv(effects(x, tr))], analysed: trn(pr.counts.total, '1 row', '{n} rows', {}) };
  }

  /* ---------------- the report's words ---------------- */
  function ofReport(c, kit) {
    const m = (c.measures || (c.plan && c.plan.measures) || [])[0], r = m && c.results[m.key], pr = r && r.primary && r.primary.result;
    if (!pr || !pr.ok || !r.input || !Array.isArray(r.input.groups)) return null;
    const tr = kit.tr, D = { groups: r.input.groups, measure: m.name, measureCol: m.unit ? `${m.name} (${m.unit})` : m.name, decimals: 0, groupCol: '' };
    const PL = () => ({ subj: () => ({ one: c.one || tr('unit'), many: c.many || tr('units') }) });
    const p = { result: { data: D, primary: { test: r.primary.test, result: pr }, planned: { alpha: c.alpha || (pr.test && pr.test.alpha) }, robustness: [] }, plan: { answers: {} } };
    return Object.assign(facts(p, { tr, PL }), { m, r });
  }
  const report = {
    about: (tid, prim, groups, { tr }) => ({ rank: false, control: '', testThe: tr('the multinomial model'), testName: tid === 'catslope' ? tr('Multinomial model of the change over time') : tr('Multinomial model with a robust variance by holder') }),
    pairs: () => [],
    rankWay: () => undefined,
    overall: () => [],
    testRow(c, nP, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return '';
      return (x.slope ? tr('Baseline-category multinomial logistic model of the category on {f}, {t} (a straight line on each log odds) and their interaction; the effect is the ratio, per unit of {t}, of the relative risk ratio of each group against {ctl} (each category against {ref}).', { f: lower1(x.F), t: lower1(x.T), ctl: x.ctl, ref: x.ref })
        : tr('Baseline-category multinomial logistic model of the category on {f}; the effect is the relative risk ratio of each group against {ctl}, each category against {ref}.', { f: lower1(x.F), ctl: x.ctl, ref: x.ref }))
        + ' ' + tr("The variance is cluster-robust by {h} with the small-sample correction CR2 and t on the Bell-McCaffrey degrees of freedom, Wald 95% CIs not adjusted; P adjusted by Holm's method across the ratios, the smallest adjusted P the main result; two-sided. The ratios are population-averaged", { h: x.hOne });
    },
    shapeRow: () => '',
    effectRows: () => [],
    checkName: () => null,
    checkShort: () => null,
    checkOverall: () => [],
    figure: () => ({ rank: false, welchPairs: false }),
    methodsFirst(c, kit) {
      const { tr, rich, list } = kit, x = ofReport(c, kit); if (!x) return null;
      const pl = c.plan, gs = x.pr.groups || [], units = x.slope && x.pr.cluster !== 'holder' ? 'subjects' : 'holders';
      /* catslope: the subjects counted, each with its readings (the rows are readings, not subjects) */
      const v = { n: x.slope ? (x.pr.counts.subjects || c.total + c.missing) : c.total + c.missing, who: c.who, latin: pl.latin ? kit.I(pl.latin) : '', ids: c.data.ids || '',
        groups: list(gs.map(g => (x.slope ? tr('{g}, {h} {hs} ({n} readings)', { g: g.name, n: g.n, h: g[units], hs: x.hMany }) : tr('{g}, {n} in {h} {hs}', { g: g.name, n: g.n, h: g[units], hs: x.hMany })))) };
      const lead = pl.latin && c.data.ids ? '{n} {who} ({latin}), {ids}: ' : pl.latin ? '{n} {who} ({latin}): ' : c.data.ids ? '{n} {who}, {ids}: ' : '{n} {who}: ';
      return rich(lead + '{groups}.', v);
    },
    how(c, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return null;
      return { question: x.slope ? tr('Whether how fast {y} changes over {t} differs between the {f} groups', { y: lower1(x.y), t: lower1(x.T), f: lower1(x.F) }) : tr('Whether the shares of {y} differ between the {f} groups', { y: lower1(x.y), f: lower1(x.F) }),
        unit: [tr('Groups and unit'), tr('{k} groups. The {u} is the unit of the robust variance: rows of one {u} are not counted as independent.', { k: (x.pr.groups || []).length, u: x.hOne })] };
    },
    checkRows(c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit); if (!x) return [];
      return [row(tr('Independence'), tr('The rows of one {u} are not independent; the robust variance by {u} allows for that', { u: x.hOne }))].concat(checks(x, tr).map(q => row(q.label, q.text)),
        [row(tr('Several comparisons'), x.cons.length > 1 ? tr("{n} ratios are given, so a small P can arise by chance. Holm's adjustment was applied to the P of each ratio; an overall P is not adjusted", { n: kit.cap(kit.word(x.cons.length)) }) : tr('Only one ratio is given, so no adjustment was needed'))]);
    },
    draw(c, pageW, { tr }) {
      const x = ofReport(c, { tr }); if (!x) return { ok: false, reason: tr('no figure is drawn for this test') };
      const g = svgOf(x, tr, true);
      return g ? { ok: true, svg: g.svg, page: { w: g.w, h: g.h } } : { ok: false, reason: R.figureWords('no-data', tr) };
    },
    section(id, c, kit) {
      const { tr, row } = kit, x = ofReport(c, kit);
      if (!x) return null;
      if (id === 'results') { const t = tableData(x, tr); return { id: 'results', heading: tr('Results'), tables: [{ columns: t.head, rows: t.rows }], paragraphs: [words(x, { tr }).join(' '), tr('How the test was chosen, the checks and the methods are in the supplementary information.')] }; }
      if (id === 'figure') return { label: tr('Figure 1.'), caption: legendOf(x, tr) };
      if (id === 'methods') {
        const first = report.methodsFirst(c, kit) || [], used = x.slope ? (c.missing ? tr('{used} of {all} readings were used; the others are described in the supplementary information.', { used: c.total, all: c.total + c.missing }) : tr('All {n} readings were used.', { n: c.total })) : c.missing ? tr('{used} of {all} values were used; the others are described in the supplementary information.', { used: c.total, all: c.total + c.missing }) : tr('All {n} values were used.', { n: c.total });
        const unitS = tr('The rows of one {u} are not independent, so the {u} is the cluster of the robust variance.', { u: x.hOne });
        return { id: 'methods', heading: tr('Methods'), paragraphs: [kit.merge([...first, ' ' + [unitS, used, kit.runsLine ? kit.runsLine(c.data.runs) : ''].filter(Boolean).join(' ')])] };
      }
      if (id === 'robust') return { id: 'robust', heading: tr('Extra checks, not planned in advance'), rows: [row(kit.withUnit(x.m), tr('None were run.'))] };
      if (id === 'effect') return { id: 'effect', heading: tr('Effect sizes'), rows: effects(x, tr).map(([a, b]) => row(a, b)) };
      return null;
    },
  };

  R.register({ id: 'clustered', tests: TESTS, names: NAMES, fits, runs, view, details, input, plans, named, perUnit, planWords, planCompares, planCount, plannedAs, gather, screen, report, describeRefusal: true, ownCluster: true });
})(typeof window !== 'undefined' ? window : globalThis);
