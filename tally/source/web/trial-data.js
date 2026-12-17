/* Tally trial data (Oscail Office; job trial-data, 2 Dec 2026; Daniel, 2 Dec: practice data sets, one or several for
   different tests, labelled as trial data and not sitting in projects). One plain list under the label "Trial data":
   each set's name and the test it is good for. Choosing a set makes one project (app.js addFieldExample); nothing
   is made until the user chooses. The sets are the field examples (examples/field-examples.json, TALLY_FIELD_EXAMPLES).
   root.TallyTrialData.open() shows the list; the Help menu entry is wired by the job name-help.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : x);
  /* the test each set is good for, in plain words (the id is the choice the example's plan carries) */
  const GOOD_FOR = {
    pearson: 'Correlation: do two measurements rise together?',
    twoway: 'Two-way ANOVA: two factors on one measurement',
    pairedt: 'Paired t-test: the same people measured twice',
  };
  /* the sets in order: { id, name, goodFor } */
  function sets() {
    return (root.TALLY_FIELD_EXAMPLES || []).map(x => ({ id: x.id, name: tr(x.title), goodFor: tr(GOOD_FOR[x.choice && x.choice.id] || x.question) }));
  }
  function open() {
    const A = root.TallyApp, U = root.UI;
    if (!A || !U) return null;
    const { el } = U, list = sets();
    let d = null;
    const rows = list.map(s => el('button', { type: 'button', class: 'startcard', 'data-trial-set': s.id, onclick: () => { d.close(); A.addFieldExample(s.id, { raw: true }); } },
      el('b', { text: s.name }), el('span', { text: s.goodFor })));
    d = A.dialog(tr('Sample datasets'), el('div', { class: 'starts', 'data-trial-data': '' }, ...rows));
    return d;
  }
  root.TallyTrialData = { open, sets };
})(typeof globalThis !== 'undefined' ? globalThis : this);
