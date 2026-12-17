/* Tally Help menu extras (Oscail Office), job name-help (2 Dec 2026): the entries both Help menus share beyond the old ones:
   Trial guide (the shipped text of docs/TRIAL-GUIDE.md, embedded by build.mjs), Trial data and Probability calculator (shown only when
   the function that opens them is in the page: other jobs build those). An entry whose function is missing is left out.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const { el } = root.UI, { tr } = root.TALLY_T;
  const clean = s => String(s).replace(/\*\*/g, '').replace(/`/g, '');
  /* the guide is plain text from the build: headings, list lines and paragraphs, always set as text, never as markup */
  function guideBody(text) {
    const out = []; let list = null;
    for (const raw of String(text || '').split('\n')) {
      const t = raw.trim(), li = /^(?:[-*]|\d+\.)\s+(.*)$/.exec(t);
      if (li) { if (!list) { list = el('ul', {}); out.push(list); } list.append(el('li', { text: clean(li[1]) })); continue; }
      list = null;
      if (!t) continue;
      const h = /^(#{1,3})\s+(.*)$/.exec(t);
      out.push(h ? el(h[1].length === 1 ? 'h2' : 'h3', { text: clean(h[2]) }) : el('p', { text: clean(t) }));
    }
    return out;
  }
  function guide() {
    const d = el('dialog', { class: 'dlg guide', 'aria-label': tr('Trial guide') }, ...guideBody(root.TALLY_TRIAL_GUIDE),
      el('div', { class: 'btns end' }, el('button', { type: 'button', class: 'btn primary', text: tr('Close'), onclick: () => d.close() })));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }
  function arriveGuidelines() {
    const hasProj = !!(root.TallyProjects && root.TallyProjects.project && root.TallyProjects.project());
    const btns = [];
    if (hasProj && root.TallyPlan && typeof root.TallyPlan.openArriveNotes === 'function') {
      btns.push(el('button', { type: 'button', class: 'btn primary', text: tr('Open ARRIVE 2.0 notes on this plan'), onclick: () => { d.close(); root.TallyPlan.openArriveNotes(); } }));
    }
    btns.push(el('button', { type: 'button', class: hasProj ? 'btn' : 'btn primary', text: tr('Close'), onclick: () => d.close() }));
    const d = el('dialog', { class: 'dlg guide', 'aria-label': tr('ARRIVE 2.0 guidelines') },
      el('h2', { text: tr('ARRIVE 2.0 reporting guidelines') }),
      el('p', { text: tr('ARRIVE 2.0 (Animal Research: Reporting of In Vivo Experiments; Percie du Sert et al. 2020, PLOS Biology 18:e3000410) is a reporting checklist specifically for studies using live animals.') }),
      el('p', { text: tr('Tally includes ARRIVE 2.0 notes automatically on animal study plans (such as mice, fruit flies, silkworms, or wildlife), collapsed by default so you can skip them for now and fill them in later if needed.') }),
      el('p', { text: tr('For cell biology (such as HeLa viability assays), microbiology, plants, chemistry, physics, business, and human studies, ARRIVE 2.0 is hidden by default because it does not apply. If your work involves live animals or a reviewer asks for ARRIVE 2.0 fields, you can open them here at any time.') }),
      el('div', { class: 'btns end' }, ...btns));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }
  /* the menu rows: [label, action] */
  function items() {
    const rows = [];
    if (root.TALLY_TRIAL_GUIDE && String(root.TALLY_TRIAL_GUIDE).trim()) rows.push([tr('Trial guide'), guide]);
    if (root.TallyTrialData && typeof root.TallyTrialData.open === 'function') rows.push([tr('Trial data'), () => root.TallyTrialData.open()]);
    if (root.TallyCalc && typeof root.TallyCalc.open === 'function') rows.push([tr('Probability calculator'), () => root.TallyCalc.open()]);
    rows.push([tr('ARRIVE 2.0 guidelines (animal studies)'), arriveGuidelines]);
    if (root.TallyPatches && typeof root.TallyPatches.open === 'function') rows.push([tr('Tally Patches\u2026'), () => root.TallyPatches.open()]);
    return rows;
  }
  root.TallyHelpExtra = { items, guide, guideBody, arriveGuidelines };
})(typeof window !== 'undefined' ? window : globalThis);
