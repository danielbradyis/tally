/* Tally plan: the parts of the sample-size screens that help someone who does not know the numbers (plan-novice M1, M3, M9, 10 Dec 2026).
   Spread from what a paper prints (engine id planpaper, engine/planning/papers.mjs), the "Not sure" tables (engine id plannovice,
   engine/planning/novice.mjs) and the small 'i' notes. Loaded before plan-seal.js, which calls these; every visible word goes through tr();
   every typed or pasted value is read as a number and shown only as text (UI.el text).
   Global: TallySizing { note, paperCard, shareCard, pickTable, call, numOf, LOSS_NOT_SURE }. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr } = root.TALLY_T, I = root.TallyIcons;
  const LOSS_NOT_SURE = 10;   // percent: "Not sure" about the losses (NOTES.md)
  const numOf = v => { const t = String(v == null ? '' : v).trim().replace(/,/g, '.'); if (!/^-?\d+(\.\d+)?$/.test(t)) return null; const x = Number(t); return Number.isFinite(x) ? x : null; };
  /* one engine call by front-door id; a refusal comes back as { ok: false, reason } */
  async function call(id, o) { try { const A = await root.TallyEngine.ready; return await A[id](o); } catch (e) { return { ok: false, reason: String(e && e.message || e) }; } }
  const fmt = (v, d) => Number.isFinite(v) ? String(Number(v.toPrecision(d || 4))) : '';

  /* the short plain explanations behind the 'i' (shown in the empty space beside, closed until asked) */
  const NOTES = {
    power: 'Power is the chance that the study finds a difference when there really is one of the size you named. 80% means 8 times in 10; 90% is safer and needs more.',
    alpha: 'The 5% threshold is how often a study would claim a difference when there is none. Five in a hundred is the usual limit; asking for less needs more {many}.',
    pairedr: 'The same {one} measured twice gives two values that tend to move together. The closer they move together (r near 1), the smaller the spread of the differences and the fewer {many} you need. 0.5 is a middling guess.',
    icc: 'The likeness within a {holder} (ICC) says how alike {many} in the same {holder} are, from 0 (no more alike than strangers) to 1 (identical). Alike {many} count for less than separate ones. 0.2 is a common middle value.',
    deff: 'The design effect is how many times more {many} you need because they share a {holder}: 1 + (the number per {holder} minus 1) x the likeness. Adding more {many} to each {holder} helps less and less.',
    loss: 'Some {many} are usually lost before the end (dropouts, failed samples, spoiled batches). Tally starts with more, so that enough are left: the number needed divided by the share expected to stay, rounded up.',
    convention: 'A convention is a common starting size, not evidence from your field. Studies sized this way find only differences at least that large. A small pilot or a published study gives a better number.',
    sdse: 'SD (standard deviation) says how far apart single values typically are. SE (standard error) says how precisely a mean is known: it is the SD divided by the square root of the number of values. Papers print either one after a ±.',
    browne: 'A small earlier study can underestimate the spread by chance. Tally plans with a safety limit (the upper 80% limit of the spread, Browne 1995) so the study is not too small.',
  };
  /* a small (i) that opens its note below it; the note is plain text */
  function note(key, vars) {
    const box = el('p', { class: 'szn', role: 'note', hidden: true, text: tr(NOTES[key] || '', vars || {}) });
    const b = el('button', { type: 'button', class: 'opi', 'aria-expanded': 'false', 'aria-label': tr('About this'), title: tr('About this'),
      onclick: () => { box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); } }, el('span', { class: 'i', svg: I.svg('info') }));
    return el('span', { class: 'szni' }, b, box);
  }

  const WARN = {
    pm_not_marked: 'The paper does not say whether the number after the ± is an SD or an SE, so Tally read it as an SE, the safer reading. If it is an SD, the spread is the number itself.',
    interval_not_symmetric: 'This interval is not symmetric about its estimate, which usually means it was worked out on log values.',
    sds_differ_size_with_larger: 'The groups differ in spread by more than two times, so Tally plans with the largest spread.',
    log_scale_may_suit: 'A log scale may suit these data better.',
    r_assumed: 'No correlation was given, so Tally used 0.5.',
    higher_r_needs_fewer: 'If the true correlation is higher, fewer pairs are needed.',
    paper_n_counted_wells: 'The paper\'s n counted wells, cells or readings, not separate {many}. Its spread is too small to plan with. Type how many separate {many} it had.',
    range_poor_for_large_n: 'A range is a poor guide to the spread when there are more than 50 values.',
    share_from_few: 'A share from fewer than 20 {many} is a rough guide.',
    older_method_wan_preferred: 'An older method was used.',
  };
  const QUALITY = {
    exact: 'Worked out from what the paper prints.',
    rough: 'A rough estimate: it assumes the values are roughly bell-shaped.',
    guess: 'A guess from what the paper prints.',
    too_small: 'Too small to use until the number of separate units is known.',
  };
  const REFUSE = {
    interval_not_symmetric: 'This interval is not symmetric, so it was probably worked out on log values. Tally cannot read a spread from it; plan the comparison of ratios on the log scale instead.',
    n: 'Type the number of {many} (at least 2).', input: 'Fill in every number above.', r: 'The correlation must be between -1 and 1.',
    no_spread_of_differences: 'These numbers give no spread of the differences.', share_outside_0_1: 'The share must be between 0 and 100%.',
  };
  const words = (map, k, v) => tr(map[k] || '', v || {});

  /* ---------- a spread from what a paper prints (M1) ---------- */
  const FORMS = {
    pm: { label: 'A mean with a ± after it', keys: [['mean', 'The average'], ['pm', 'The ± number'], ['n', 'From how many']] },
    ci: { label: 'An interval (usually 95%) around one mean', keys: [['lower', 'Lower end'], ['upper', 'Upper end'], ['n', 'From how many']] },
    diff_ci: { label: 'An interval (usually 95%) of the difference between two groups', keys: [['lower', 'Lower end'], ['upper', 'Upper end'], ['n1', 'How many in the first group'], ['n2', 'How many in the second group']] },
    median_iqr: { label: 'A median with the quartiles', keys: [['q1', 'Lower quartile (25%)'], ['median', 'Median'], ['q3', 'Upper quartile (75%)'], ['n', 'From how many']] },
    median_range: { label: 'A median with the smallest and largest values', keys: [['min', 'Smallest'], ['median', 'Median'], ['max', 'Largest'], ['n', 'From how many']] },
    pooled: { label: 'The SD of each group', keys: [] },
    paired_t: { label: 'The mean difference and its t value', keys: [['meanDiff', 'Mean difference'], ['t', 't value'], ['n', 'How many pairs']] },
    paired_r: { label: 'The SD before and the SD after', keys: [['sd1', 'SD before'], ['sd2', 'SD after'], ['r', 'Correlation (leave empty if not given)']] },
  };
  const PAPER_ATTR = { mean: 'mean', pm: 'se', n: 'n', lower: 'lo', upper: 'hi', median: 'median', q1: 'q1', q3: 'q3' };
  /* o: { a, s (subject words), u (unit), paired (the target is the SD of differences), done(sd, source) } */
  function paperCard(o) {
    const a = o.a, E = a.earlier || {}, u = o.u ? ' ' + o.u : '';
    const forms = o.paired ? ['paired_t', 'paired_r', 'pm', 'ci'] : ['pm', 'ci', 'diff_ci', 'median_iqr', 'median_range', 'pooled'];
    let form = forms[0], kind = E.pmkind === 'sd' || E.pmkind === 'se' ? E.pmkind : '', seq = 0;
    const vals = {};
    if (E.mean !== null && E.mean !== undefined) vals.mean = E.mean; if (E.pm !== null && E.pm !== undefined) vals.pm = E.pm; if (E.n !== null && E.n !== undefined) vals.n = E.n;
    const sel = el('select', { 'aria-label': tr('What the paper gives'), class: 'szsel', onchange: () => { form = sel.value; draw(); } }, forms.map(f => el('option', { value: f, text: tr(FORMS[f].label) })));
    const kindSel = el('select', { 'aria-label': tr('What the ± is'), class: 'szsel', onchange: () => { kind = kindSel.value; run(); } },
      [['', 'Choose'], ['sd', 'SD'], ['se', 'SE or SEM'], ['none', 'Not marked, or not sure']].map(([v, t]) => el('option', { value: v, text: tr(t), ...(v === '' ? { disabled: true } : {}) })));
    kindSel.value = kind;
    const countSel = el('select', { 'aria-label': tr('What the paper\'s n counted'), class: 'szsel', onchange: () => { counted = countSel.value; unitsRow.hidden = counted === 'subjects'; run(); } },
      [['subjects', o.s.many], ['wells', 'Wells, cells or readings']].map(([v, t]) => el('option', { value: v, text: v === 'subjects' ? tr('Separate {many}', { many: t }) : tr(t) })));
    let counted = 'subjects';
    const unitsIn = el('input', { class: 'sz', 'data-key': 'unitsN', inputmode: 'decimal', 'aria-label': tr('How many separate {many}', { many: o.s.many }), onchange: () => { vals.unitsN = unitsIn.value; run(); } });
    const unitsRow = el('label', { class: 'szf', hidden: true }, el('b', { text: tr('How many separate {many}', { many: o.s.many }) }), el('span', { class: 'szb' }, unitsIn));
    const fields = el('div', { class: 'szpf' }), out = el('div', { class: 'pdl', 'aria-live': 'polite' });
    const poolTa = el('textarea', { class: 'szta', rows: '3', 'aria-label': tr('One group per line: how many, then the SD'), spellcheck: 'false', placeholder: tr('10, 2.1'), onchange: () => { vals.pool = poolTa.value; run(); } });
    function draw() {
      const f = FORMS[form], kids = [];
      if (form === 'pm') kids.push(el('label', { class: 'szf' }, el('b', { text: tr('The ± is') }), note('sdse'), kindSel));
      for (const [k, label] of f.keys) {
        const inp = el('input', { class: 'sz', 'data-key': k, 'data-paper': PAPER_ATTR[k] || null, inputmode: 'decimal', 'aria-label': tr(label), value: vals[k] == null ? '' : String(vals[k]), onchange: () => { vals[k] = inp.value; run(); } });
        kids.push(el('label', { class: 'szf' }, el('b', { text: tr(label) }), el('span', { class: 'szb' }, inp)));
      }
      if (form === 'pooled') kids.push(el('label', { class: 'szf' }, el('b', { text: tr('One group per line: how many, then the SD') }), poolTa));
      if (!o.paired && ['pm', 'ci', 'median_iqr', 'median_range'].includes(form)) kids.push(el('label', { class: 'szf' }, el('b', { text: tr('The paper\'s n counted') }), countSel), unitsRow);
      fields.replaceChildren(...kids); run();
    }
    const V = k => numOf(vals[k]);
    function request() {
      const mean = V('mean') ?? (E.mean == null ? 0 : numOf(E.mean) ?? 0), n = V('n');
      const base = counted === 'wells' ? { counted: 'wells', unitsN: V('unitsN') ?? undefined } : {};
      switch (form) {
        case 'pm': return V('pm') === null || kind === '' ? null : kind === 'sd' ? { form: 'sd', mean, sd: V('pm'), n: n ?? undefined, ...base } : kind === 'se' ? { form: 'se', mean, se: V('pm'), n, ...base } : { form: 'pm_unmarked', mean, pm: V('pm'), n, ...base };
        case 'ci': return V('lower') === null || V('upper') === null ? null : { form: 'ci', lower: V('lower'), upper: V('upper'), n, ...base };
        case 'diff_ci': return V('lower') === null || V('upper') === null ? null : { form: 'diff_ci', lower: V('lower'), upper: V('upper'), n1: V('n1'), n2: V('n2') };
        case 'median_iqr': return { form: 'median_iqr', q1: V('q1'), median: V('median'), q3: V('q3'), n, ...base };
        case 'median_range': return { form: 'median_range', min: V('min'), median: V('median'), max: V('max'), n, ...base };
        case 'paired_t': return { form: 'paired_t', meanDiff: V('meanDiff'), n, t: V('t') };
        case 'paired_r': return V('sd1') === null || V('sd2') === null ? null : { form: 'paired_r', sd1: V('sd1'), sd2: V('sd2'), ...(V('r') === null ? {} : { r: V('r') }) };
        case 'pooled': {
          const g = String(vals.pool || '').split(/\n+/).map(l => l.split(/[,;\t ]+/).map(numOf)).filter(r => r.length >= 2 && r[0] !== null && r[1] !== null).map(r => ({ n: r[0], sd: r[1] }));
          return g.length >= 2 ? { form: 'pooled', groups: g } : null;
        }
      }
      return null;
    }
    async function run() {
      const my = ++seq, q = request();
      if (!q) { out.replaceChildren(); return; }
      const r = await call('planpaper', q);
      if (my !== seq) return;
      if (!r || !r.ok) { out.replaceChildren(el('p', { class: 'qerr', role: 'status', text: words(REFUSE, r && r.reason, { many: o.s.many }) || tr('Fill in every number above.') })); return; }
      const kids = [], sd = r.sd, upper = r.browne ? r.browne.upper : null, unitW = u;
      kids.push(el('p', { class: 'pdl', text: tr('Spread found: {x}{u}', { x: fmt(sd), u: unitW }) + (r.quality ? '. ' + words(QUALITY, r.quality) : '') }));
      for (const w of r.warnings || []) kids.push(el('p', { class: 'pdnote', text: words(WARN, w, { many: o.s.many }) }));
      if (r.askUnitN) { out.replaceChildren(...kids); return; }
      const use = (v, browne) => () => o.done(v, { form: r.form, method: r.method, quality: r.quality, browne, sd, upper });
      if (upper) {
        kids.push(el('p', { class: 'pdl' }, tr('Planned with {x}{u}, the upper 80% limit for a study of {n}', { x: fmt(upper), u: unitW, n: r.browne.n }), note('browne')));
        kids.push(el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn primary big', 'data-act': 'paper-use', text: tr('Use {x}', { x: fmt(upper) }), onclick: use(upper, true) }),
          el('button', { type: 'button', class: 'lnk', 'data-act': 'paper-plain', text: tr('Use {x} instead', { x: fmt(sd) }), onclick: use(sd, false) })));
      } else kids.push(el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn primary big', 'data-act': 'paper-use', text: tr('Use {x}', { x: fmt(sd) }), onclick: use(sd, false) })));
      out.replaceChildren(...kids);
    }
    draw();
    return el('div', { class: 'q sd pdpaper' }, el('h2', { class: 'fup', text: tr('Use numbers printed in a paper') }),
      el('label', { class: 'szf' }, el('b', { text: tr('What the paper gives') }), sel), fields, out);
  }

  /* a share from a paper (proportions, survival): a percentage with n, a median survival, or an event share at a time point; done(percent, source) */
  function shareCard(o) {
    const forms = o.survival ? ['survival_median', 'survival_share', 'pct'] : ['pct'];
    const L = { pct: ['A percentage with n', [['percent', 'Percentage with the event or yes'], ['n', 'From how many']]], survival_median: ['A median survival time', [['median', 'Median time'], ['at', 'The study will follow them for']]],
      survival_share: ['A percentage with the event by a time', [['percent', 'Percentage with the event'], ['at', 'By what time']]] };
    let form = forms[0], seq = 0; const vals = {};
    const sel = el('select', { class: 'szsel', 'aria-label': tr('What the paper gives'), onchange: () => { form = sel.value; draw(); } }, forms.map(f => el('option', { value: f, text: tr(L[f][0]) })));
    const fields = el('div', { class: 'szpf' }), out = el('div', { class: 'pdl', 'aria-live': 'polite' });
    function draw() {
      fields.replaceChildren(...L[form][1].map(([k, label]) => { const inp = el('input', { class: 'sz', 'data-key': 's_' + k, inputmode: 'decimal', 'aria-label': tr(label), value: vals[k] == null ? '' : String(vals[k]), onchange: () => { vals[k] = inp.value; run(); } });
        return el('label', { class: 'szf' }, el('b', { text: tr(label) }), el('span', { class: 'szb' }, inp)); })); run();
    }
    async function run() {
      const my = ++seq, V = k => numOf(vals[k]); let q = null;
      if (form === 'pct' && V('percent') !== null) q = { form: 'pct', percent: V('percent'), n: V('n') ?? undefined };
      else if (form === 'survival_median' && V('median') !== null && V('at') !== null) q = { form: 'survival_median', median: V('median'), at: V('at') };
      else if (form === 'survival_share' && V('percent') !== null && V('at') !== null) q = { form: 'survival_share', share: V('percent') / 100, at: V('at') };
      if (!q) { out.replaceChildren(); return; }
      const r = await call('planpaper', q); if (my !== seq) return;
      if (!r.ok) { out.replaceChildren(el('p', { class: 'qerr', role: 'status', text: words(REFUSE, r.reason) || tr('Fill in every number above.') })); return; }
      const pct = Math.round((r.p !== undefined ? r.p : r.share) * 1000) / 10;
      const kids = [el('p', { class: 'pdl', text: tr('A share of {x}% in the comparison group', { x: pct }) })];
      for (const w of r.warnings || []) kids.push(el('p', { class: 'pdnote', text: words(WARN, w, { many: o.s.many }) }));
      kids.push(el('button', { type: 'button', class: 'btn primary big', 'data-act': 'share-use', text: tr('Use {x}%', { x: pct }), onclick: () => o.done(String(pct), { form: r.form, method: r.method, quality: r.quality, browne: false }) }));
      out.replaceChildren(...kids);
    }
    draw();
    return el('div', { class: 'q sd pdpaper' }, el('h2', { class: 'fup', text: tr('Use a number printed in a paper') }), el('label', { class: 'szf' }, el('b', { text: tr('What the paper gives') }), sel), fields, out);
  }

  /* ---------- a "Not sure" table (M3): n over a range, one value marked, never preselected ---------- */
  /* o: { res (plannovice result), head: [value column title, n column title], cells(row) -> text, onPick(row, marked), planningText } */
  function pickTable(o) {
    const res = o.res, col = String(o.head[1] || '').toLowerCase();
    const rows = res.table.map((row, i) => el('tr', { class: i === res.marked ? 'szmk' : null }, el('td', { text: o.cells(row) }), el('td', { text: String(row.n) }),
      el('td', { class: 'szact' }, i === res.marked ? el('span', { class: 'szpv', text: tr('Planning value: a convention, not your field\'s evidence') }) : null, i === res.marked ? note('convention') : null,
        el('button', { type: 'button', class: 'lnk', 'data-pick': String(i), 'aria-label': tr('Use {n} {col} for {x}', { n: row.n, col, x: o.cells(row) }), text: tr('Use this'), onclick: () => o.onPick(row, i === res.marked) }))));
    const planning = res.table[res.marked];
    return el('div', { class: 'szconv' },
      el('table', { class: 'pdt' }, el('thead', {}, el('tr', {}, el('th', { text: tr(o.head[0]) }), el('th', { text: tr(o.head[1]) }), el('th', { text: tr('Choose') }))), el('tbody', {}, rows)),
      el('div', { class: 'acts' }, el('button', { type: 'button', class: 'btn primary big', 'data-act': 'use-convention', text: tr('Use the planning value'), onclick: () => o.onPick(planning, true) })));
  }

  root.TallySizing = { note, paperCard, shareCard, pickTable, call, numOf, fmt, LOSS_NOT_SURE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
