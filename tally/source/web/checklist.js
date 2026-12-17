/* Tally "Study checklist" spacious pop-up modal with live Methods & Results sentence preview (Pass 9; Daniel, 13 Dec 2026).
   - Opens as a breathable 2-column pop-up dialog (no more squished right side panel).
   - Left:  All study, design, and conduct questions in one editable list with deterministic offline synonym smart-matching.
   - Right: Live "Methods preview" and "Here are the results" preview sentences where missing answers appear as clickable
            blue boxes that fill in word-for-word as the user types or picks an option.
   100% offline, deterministic, field-neutral (zero AI, zero network).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const doc = root.document;
  const tr = (x, v) => (root.TALLY_T ? root.TALLY_T.tr(x, v) : x);
  const A = () => root.TallyApp;
  const P = () => root.TallyProjects;
  const X = () => root.TallySheet;
  const Q = () => root.TallyQuick;

  const el = (tag, attrs, ...kids) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k === 'value') e.value = String(v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const k of kids.flat()) {
      if (k === null || k === undefined || k === false) continue;
      e.append(typeof k === 'string' ? doc.createTextNode(k) : k);
    }
    return e;
  };

  /* ---- Deterministic offline synonym matcher (no AI, <1 ms, auditable) ---- */
  const FIELDS = [
    /* Section 1: Study & Outcomes (field-neutral by default) */
    { id: 'title', sec: 'study', label: 'Project or study title', type: 'text', placeholder: 'e.g. Sales by store layout, Test scores by method, Lifespan by diet' },
    { id: 'org', sec: 'study', label: 'What is each row?', type: 'text', placeholder: 'e.g. person, student, customer, product batch, sample, animal' },
    { id: 'measure', sec: 'study', label: 'Main measurement / outcome', type: 'text', placeholder: 'e.g. Score, revenue, reaction time, blood pressure, yield' },
    { id: 'unit', sec: 'study', label: 'Unit', type: 'text', placeholder: 'e.g. %, ms, EUR, points, mmHg, g, days' },

    /* Section 2: Design & Independence (Tier 1: validity-critical) */
    {
      id: 'studyType', sec: 'design', tier1: true, label: 'Assigned vs observed grouping', type: 'choice',
      placeholder: 'Type or choose (e.g. "A/B test assigned randomly" or "existing groups")',
      options: [
        { val: 'treatment', label: 'Assigned on purpose (experiment / intervention / A/B test)', kw: ['treat', 'assign', 'random', 'a/b', 'ab test', 'drug', 'diet', 'dose', 'given', 'intervention', 'manipulat', 'expos', 'control', 'placebo', 'fed', 'inject', 'trial', 'new method', 'changed', 'campaign'] },
        { val: 'observed', label: 'Observed characteristic (existing groups, not assigned)', kw: ['observ', 'sex', 'male', 'female', 'age', 'natural', 'survey', 'wild', 'correlat', 'strain', 'species', 'cohort', 'existing', 'baseline', 'region', 'department', 'demographic', 'customer type', 'category'] },
      ],
    },
    {
      id: 'paired', sec: 'design', tier1: true, label: 'Independent vs repeated rows', type: 'choice',
      placeholder: 'Type or choose (e.g. "different people" or "same person before & after")',
      options: [
        { val: 'independent', label: 'Different individuals or items in each group (independent)', kw: ['indep', 'different', 'separate', 'between', 'once', 'distinct', 'unpaired', 'own group', 'different people', 'different customers', 'different students', 'different items'] },
        { val: 'paired', label: 'Same individual or item measured more than once (paired / repeated)', kw: ['pair', 'repeat', 'before', 'after', 'same subject', 'same animal', 'same person', 'same student', 'same customer', 'same item', 'same site', 'same machine', 'crossover', 'within', 'twice', 'longitudinal', 'over time', 'pre and post'] },
      ],
    },
    {
      id: 'share', sec: 'design', tier1: true, label: 'Grouped or clustered rows', type: 'choice',
      placeholder: 'Type or choose (e.g. "independent rows" or "same classroom / batch / cage")',
      options: [
        { val: 'no', label: 'Each row is independent (no shared cluster or container)', kw: ['alone', 'single', 'individual', 'solo', 'separate', '1 per', 'one per', 'own cage', 'own tube', 'own vial', 'own pot', 'no sharing', 'not shared', 'independent', 'no cluster', 'not grouped', 'own unit'] },
        { val: 'yes', label: 'Rows share a cluster, batch, site, or container (nested)', kw: ['share', 'together', 'cluster', 'group hous', 'co-hous', 'cohous', 'multiple', 'same class', 'classroom', 'same school', 'same team', 'same store', 'same clinic', 'same site', 'same batch', 'same lot', 'same factory', 'same machine', 'same cage', 'same tube', 'same vial', 'same box', 'per cage', 'per tube', 'per class', 'per batch', 'nested', 'litter', 'tray', 'tank'] },
      ],
    },

    /* Section 3: Conduct, Blinding & Reporting (Tier 2) */
    {
      id: 'measurers', sec: 'conduct', label: 'Who recorded the values', type: 'choice',
      placeholder: 'Type or choose (e.g. "one person" or "different teams per group")',
      options: [
        { val: 'one', label: 'One person or system recorded all values', kw: ['one person', 'single person', 'just me', 'only me', 'myself', 'same person', '1 person', 'sole', 'one system', 'same device', 'same sensor'] },
        { val: 'balanced', label: 'Several people, each recorded across all groups', kw: ['several', 'two people', 'multiple', 'team', 'balanced', 'all groups', 'each group', 'both groups', 'raters', 'reviewers'] },
        { val: 'confounded', label: 'Different people recorded different groups only', kw: ['one group only', 'split by group', 'control only', 'treated only', 'different groups', 'confound', 'separate team'] },
      ],
    },
    {
      id: 'blinding', sec: 'conduct', label: 'Did the recorder know which group each row was in?', type: 'choice',
      placeholder: 'Type or choose (e.g. "blinded / coded" or "automated log")',
      options: [
        { val: 'blinded', label: 'No, recorder was blinded (did not know the groups)', kw: ['blind', 'mask', 'coded', 'anonym', 'unaware', 'did not know', "didn't know", 'hidden', 'de-identified'] },
        { val: 'unblinded', label: 'Yes, recorder knew which group each row was in', kw: ['unblind', 'not blind', 'knew', 'aware', 'open', 'visible', 'no blind'] },
        { val: 'auto', label: 'Automated measurement or system log (no human judgement)', kw: ['auto', 'machine', 'sensor', 'software', 'automated', 'instrument', 'plate reader', 'scale', 'database', 'log', 'export', 'analytics'] },
      ],
    },
    { id: 'settle', sec: 'conduct', livingOnly: true, label: 'Settling-in / acclimation period', type: 'text', placeholder: 'e.g. 7 days in housing before start, or None (already in home housing)' },
    { id: 'notes', sec: 'conduct', label: 'Additional methods or context notes', type: 'text', placeholder: 'Optional conditions, dates, equipment, or limitation notes' },
  ];

  function matchAnswer(fieldId, text) {
    const f = FIELDS.find(x => x.id === fieldId);
    const raw = String(text || '').toLowerCase().trim();
    if (!f || !f.options || raw.length < 2) return null;
    let best = null, bestScore = 0;
    for (const opt of f.options) {
      let score = 0;
      const lblLow = opt.label.toLowerCase();
      if (raw === opt.val || raw === lblLow) score += 10;
      for (const kw of opt.kw) {
        if (raw.includes(kw)) score += kw.includes(' ') ? 4 : 2;
      }
      /* Negation guardrail: "not blind" / "unblind" must never match "blinded" */
      if (opt.val === 'blinded' && /\b(unblind|not blind|no blind)\b/.test(raw)) score = 0;
      if (opt.val === 'yes' && fieldId === 'share' && /\b(not share|no shar|1 per|one per)\b/.test(raw)) score = 0;
      if (score > bestScore) { bestScore = score; best = opt; }
    }
    return bestScore >= 2 ? best : null;
  }

  let open = false;
  let dlg = null;

  /* Read basic real stats from the current datasheet so the live Results preview reflects the user's real numbers */
  function sheetSnapshot() {
    const t = A() && A().table ? A().table() : null;
    if (!t || !t.cols || !t.cols.length) return null;
    if (root.TallyIdentify && root.TallyIdentify.inspectColumns) {
      const cols = root.TallyIdentify.inspectColumns(t, null);
      if (!cols.length) return null;
      const numCol = cols.find(c => c.role === 'outcome' || c.role === 'ratio') || null;
      const grpCol = cols.find(c => c.role === 'group' && c.uniq.length >= 2) || null;
      const totalN = Math.max(...cols.map(c => c.nStr));
      let groups = [];
      if (numCol && grpCol) {
        const m = new Map();
        for (let r = 0; r < t.rows; r++) {
          const g = grpCol.strs[r], y = numCol.nums[r];
          if (!g || !Number.isFinite(y)) continue;
          if (!m.has(g)) m.set(g, []);
          m.get(g).push(y);
        }
        groups = [...m.entries()].map(([name, vals]) => {
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          return { name, n: vals.length, mean };
        });
      }
      return { totalN, numCol, grpCol, groups };
    }
    return null;
  }

  function fmtNum(v) {
    if (!Number.isFinite(v)) return '';
    const a = Math.abs(v);
    if (a >= 100) return v.toFixed(1);
    return v.toFixed(2);
  }
  function pluralise(w) {
    const s = String(w || '').trim();
    if (!s) return '';
    if (X() && X().plural) return X().plural(s);
    return s.endsWith('s') ? s : s + 's';
  }

  function readValues() {
    const p = P() && P().project ? P().project() : null;
    const t = A() && A().table ? A().table() : null;
    const ans = (p && p.plan && p.plan.answers) || {};
    const S = (t && t.meta && t.meta.labels && t.meta.labels.sheet) || {};
    const snap = sheetSnapshot();
    const rawTitle = (p && (p.title || p.name)) || '';
    const isGeneric = /^(Quick analysis|New project|New experiment)$/i.test(rawTitle.trim());
    return {
      title: isGeneric ? '' : rawTitle,
      org: ans.org || '',
      measure: ans.measure || (snap && snap.numCol ? snap.numCol.base : ''),
      unit: ans.unit || (snap && snap.numCol ? snap.numCol.unit : ''),
      studyType: ans.studyType || (typeof S.differs === 'boolean' ? (S.differs ? 'treatment' : 'observed') : ''),
      paired: ans.paired || (typeof S.paired === 'boolean' ? (S.paired ? 'paired' : 'independent') : ''),
      share: ans.share === 'yes' || ans.share === 'no' ? ans.share : (typeof S.together === 'boolean' ? (S.together ? 'yes' : 'no') : ''),
      measurers: ans.measurers || '',
      blinding: ans.blinding || '',
      settle: ans.settle || '',
      notes: ans.methodNotes || '',
    };
  }

  function saveValues(vals) {
    const p = P() && P().project ? P().project() : null;
    const t = A() && A().table ? A().table() : null;
    if (p) {
      if (vals.title && vals.title.trim()) { p.title = vals.title.trim(); p.name = vals.title.trim(); }
      p.plan = p.plan || { answers: {}, sealed: null };
      p.plan.answers = p.plan.answers || {};
      const a = p.plan.answers;
      if (vals.org !== undefined) a.org = vals.org.trim();
      if (vals.measure !== undefined) a.measure = vals.measure.trim();
      if (vals.unit !== undefined) a.unit = vals.unit.trim();
      if (vals.studyType) a.studyType = vals.studyType; else delete a.studyType;
      if (vals.paired) a.paired = vals.paired; else delete a.paired;
      if (vals.share) a.share = vals.share; else delete a.share;
      if (vals.measurers) a.measurers = vals.measurers; else delete a.measurers;
      if (vals.blinding) a.blinding = vals.blinding; else delete a.blinding;
      if (vals.settle !== undefined) a.settle = vals.settle.trim();
      if (vals.notes !== undefined) a.methodNotes = vals.notes.trim();
      P().save();
    }
    if (t) {
      if (X() && X().ensure) X().ensure(t);
      t.meta.labels = t.meta.labels || { cols: [], sheet: {} };
      t.meta.labels.sheet = t.meta.labels.sheet || {};
      const S = t.meta.labels.sheet;
      if (vals.studyType === 'treatment' || vals.studyType === 'observed') S.differs = vals.studyType === 'treatment';
      if (vals.paired === 'paired' || vals.paired === 'independent') S.paired = vals.paired === 'paired';
      if (vals.share === 'yes' || vals.share === 'no') S.together = vals.share === 'yes';
    }
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
    if (Q() && Q().state && Q().pick) {
      const qs = Q().state();
      if (qs && qs.test) Q().pick(qs.test);
    }
    if (A() && A().say) A().say(tr('Study checklist saved and synced with your analysis.'));
  }

  function isLivingProject() {
    if (root.TallyField && root.TallyField.living && root.TallyField.living()) return true;
    const p = P() && P().project ? P().project() : null;
    if (p && p.example && /^(flies|mice|silkworm|plants|silkdays)$/i.test(String(p.example))) return true;
    return false;
  }

  function render() {
    if (!dlg) return;
    const vals = readValues();
    const draft = Object.assign({}, vals);
    const living = isLivingProject();
    const visibleFields = FIELDS.filter(f => !f.livingOnly || living);
    const snap = sheetSnapshot();
    const fieldInputs = new Map();

    const focusField = fid => {
      const target = fieldInputs.get(fid);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus();
      const row = target.closest('.chk-row');
      if (row) {
        row.classList.remove('chk-flash');
        void row.offsetWidth;
        row.classList.add('chk-flash');
      }
    };

    const headSub = el('span', { class: 'idm-sub' });
    const head = el('div', { class: 'idm-head' },
      el('div', { class: 'idm-htitle' },
        el('h2', { text: tr('Study checklist') }),
        headSub),
      el('button', { type: 'button', class: 'id-close', 'aria-label': tr('Close'), onclick: close, text: '\u00d7' }));

    const prevMethods = el('p', { class: 'chk-prose' });
    const prevResults = el('p', { class: 'chk-prose' });
    const prevBarFill = el('div', { class: 'chk-prog-fill' });
    const prevBarTxt = el('span', { class: 'chk-prog-txt' });
    const prevMissing = el('div', { class: 'chk-miss-list' });

    function slot(fid, value, blankLabel, changedId) {
      const clean = String(value || '').trim();
      if (!clean) {
        return el('button', {
          type: 'button', class: 'chk-blank', title: tr('Click to fill in on the left'),
          onclick: () => focusField(fid), text: blankLabel,
        });
      }
      return el('span', {
        class: 'chk-filled' + (changedId === fid ? ' just' : ''),
        title: tr('Click to edit on the left'),
        onclick: () => focusField(fid), text: clean,
      });
    }

    function updatePreview(changedId) {
      const answeredCount = visibleFields.filter(f => Boolean(draft[f.id] && String(draft[f.id]).trim())).length;
      const reqLeft = visibleFields.filter(f => f.tier1 && !(draft[f.id] && String(draft[f.id]).trim())).length;
      headSub.textContent = tr('{a} of {n} fields filled. Type on the left and watch your Methods and Results text update live on the right.', { a: answeredCount, n: visibleFields.length });
      const pct = visibleFields.length ? Math.round((answeredCount / visibleFields.length) * 100) : 0;
      prevBarFill.style.width = pct + '%';
      prevBarTxt.textContent = reqLeft
        ? tr('{p}% complete ({r} required design {w} left)', { p: pct, r: reqLeft, w: reqLeft === 1 ? tr('check') : tr('checks') })
        : tr('{p}% complete (all required checks answered)', { p: pct });

      /* 1. Live Methods sentence */
      const studyTypePhrase = draft.studyType === 'treatment'
        ? tr('assigned on purpose to groups')
        : draft.studyType === 'observed'
          ? tr('grouped by an existing observed characteristic')
          : draft.studyType;
      const pairedPhrase = draft.paired === 'independent'
        ? tr('Each group contained different individuals or items (independent observations).')
        : draft.paired === 'paired'
          ? tr('Each individual or item was measured more than once (paired or repeated observations).')
          : draft.paired;
      const sharePhrase = draft.share === 'no'
        ? tr('Rows did not share a cluster, batch, or container.')
        : draft.share === 'yes'
          ? tr('Rows were nested within shared clusters, batches, or containers, which the analysis must account for.')
          : draft.share;
      const measPhrase = draft.measurers === 'one'
        ? tr('one person or system')
        : draft.measurers === 'balanced'
          ? tr('several recorders working across all groups')
          : draft.measurers === 'confounded'
            ? tr('different recorders per group (a potential source of bias)')
            : draft.measurers;
      const blindPhrase = draft.blinding === 'blinded'
        ? tr('blinded to group identity')
        : draft.blinding === 'unblinded'
          ? tr('aware of group identity (unblinded)')
          : draft.blinding === 'auto'
            ? tr('recorded automatically without human judgement')
            : draft.blinding;

      const mNodes = [
        tr('In '), slot('title', draft.title, tr('study title'), changedId),
        tr(', we recorded '), slot('measure', draft.measure, tr('main outcome'), changedId),
        tr(' (in '), slot('unit', draft.unit, tr('unit'), changedId),
        tr(') for each '), slot('org', draft.org, tr('row / unit'), changedId),
        tr('. Subjects or items were '), slot('studyType', studyTypePhrase, tr('assigned or observed?'), changedId),
        tr('. '), slot('paired', pairedPhrase, tr('independent or paired rows?'), changedId),
        tr(' '), slot('share', sharePhrase, tr('shared cluster or independent?'), changedId),
        tr(' Values were recorded by '), slot('measurers', measPhrase, tr('who recorded values?'), changedId),
        tr(', '), slot('blinding', blindPhrase, tr('blinded or unblinded?'), changedId),
        tr('.'),
      ];
      if (living) {
        mNodes.push(tr(' Settling-in period: '), slot('settle', draft.settle, tr('acclimation period'), changedId), tr('.'));
      }
      if (draft.notes && draft.notes.trim()) {
        mNodes.push(tr(' Note: '), slot('notes', draft.notes, tr('notes'), changedId), tr('.'));
      }
      prevMethods.replaceChildren(...mNodes);

      /* 2. Live "Here are the results" preview sentence */
      const uTxt = String(draft.unit || '').trim();
      const orgMany = draft.org && draft.org.trim() ? pluralise(draft.org) : '';
      const testWord = draft.paired === 'paired'
        ? tr('a paired comparison')
        : draft.share === 'yes'
          ? tr('a nested / clustered comparison')
          : draft.paired === 'independent'
            ? (snap && snap.groups && snap.groups.length > 2 ? tr("Welch's ANOVA") : tr("Welch's t-test"))
            : '';
      const claimWord = draft.studyType === 'treatment'
        ? tr('an effect of the assigned condition')
        : draft.studyType === 'observed'
          ? tr('an observed difference between groups')
          : '';

      if (snap && snap.groups && snap.groups.length >= 2) {
        const gA = snap.groups[0], gB = snap.groups[1];
        const rNodes = [
          tr('Across {n} ', { n: snap.totalN }), slot('org', orgMany, tr('rows / subjects'), changedId),
          tr(' ({a}: n = {na}; {b}: n = {nb}), mean ', { a: gA.name, na: gA.n, b: gB.name, nb: gB.n }),
          slot('measure', draft.measure, tr('outcome'), changedId),
          tr(' was {ma} ', { ma: fmtNum(gA.mean) }), slot('unit', uTxt, tr('unit'), changedId),
          tr(' in {a} and {mb} ', { a: gA.name, mb: fmtNum(gB.mean) }), slot('unit', uTxt, tr('unit'), changedId),
          tr(' in {b}. Tally will frame this as ', { b: gB.name }),
          slot('studyType', claimWord, tr('causal effect or observed difference?'), changedId),
          tr(' and run '), slot('paired', testWord, tr('choose design check'), changedId), tr('.'),
        ];
        prevResults.replaceChildren(...rNodes);
      } else {
        const rNodes = [
          tr('Results for '), slot('measure', draft.measure, tr('main outcome'), changedId),
          tr(' ('), slot('unit', uTxt, tr('unit'), changedId),
          tr(') across '), slot('org', orgMany, tr('rows / subjects'), changedId),
          tr(' will be framed as '), slot('studyType', claimWord, tr('causal effect or observed difference?'), changedId),
          tr(' using '), slot('paired', testWord, tr('independent or paired test?'), changedId), tr('.'),
        ];
        prevResults.replaceChildren(...rNodes);
      }

      /* Quick jump chips for any remaining unanswered fields */
      const missing = visibleFields.filter(f => f.id !== 'notes' && !(draft[f.id] && String(draft[f.id]).trim()));
      if (missing.length) {
        prevMissing.replaceChildren(
          el('span', { class: 'chk-miss-lbl', text: tr('Still blank (click to jump):') }),
          ...missing.map(f => el('button', {
            type: 'button', class: 'chk-mchip' + (f.tier1 ? ' req' : ''),
            onclick: () => focusField(f.id), text: tr(f.label),
          })));
      } else {
        prevMissing.replaceChildren(el('span', { class: 'chk-allok', text: tr('All study checklist fields are filled.') }));
      }
    }

    const secs = [
      ['study', tr('1. Project & outcomes')],
      ['design', tr('2. Design & independence (required for valid tests)')],
      ['conduct', tr('3. Recording, blinding & context')],
    ];

    const leftPane = el('div', { class: 'chk-left' }, secs.map(([secId, secTitle]) => {
      const items = visibleFields.filter(f => f.sec === secId);
      return el('div', { class: 'chk-sec' },
        el('div', { class: 'chk-shd', text: secTitle }),
        ...items.map(f => {
          const curVal = draft[f.id] || '';
          const filled = Boolean(curVal && String(curVal).trim());
          const dot = el('span', { class: 'chk-dot' + (filled ? ' ok' : (f.tier1 ? ' req' : ' unans')), title: filled ? tr('Answered') : tr('Not answered yet') });
          const rowKids = [el('div', { class: 'chk-rlbl' }, dot, el('label', { text: tr(f.label) }), f.tier1 ? el('span', { class: 'chk-req', text: tr('Required') }) : null)];

          if (f.type === 'choice') {
            const sel = el('select', { class: 'chk-sel', 'aria-label': tr(f.label) },
              el('option', { value: '', text: tr('Not answered yet...') }),
              ...f.options.map(o => el('option', { value: o.val, text: tr(o.label) })));
            const isKnown = f.options.some(o => o.val === curVal);
            sel.value = isKnown ? curVal : '';
            const sugg = el('div', { class: 'chk-sugg', hidden: true });
            const inp = el('input', {
              type: 'text', class: 'chk-in chk-free', value: isKnown ? '' : curVal,
              placeholder: tr(f.placeholder), 'aria-label': tr('Or type your own answer for {f}', { f: f.label }),
            });
            fieldInputs.set(f.id, sel);
            const updateDot = v => {
              const has = Boolean(v && String(v).trim());
              dot.className = 'chk-dot' + (has ? ' ok' : (f.tier1 ? ' req' : ' unans'));
            };
            sel.addEventListener('change', () => {
              draft[f.id] = sel.value;
              if (sel.value) { inp.value = ''; sugg.hidden = true; }
              updateDot(draft[f.id]);
              updatePreview(f.id);
            });
            inp.addEventListener('input', () => {
              const txt = inp.value;
              const hit = matchAnswer(f.id, txt);
              if (hit) {
                sugg.hidden = false;
                sugg.replaceChildren(
                  el('span', { text: tr('Matches: "{lbl}"', { lbl: tr(hit.label) }) }),
                  el('button', {
                    type: 'button', class: 'chk-use', text: tr('Use this'),
                    onclick: () => {
                      sel.value = hit.val; draft[f.id] = hit.val; inp.value = ''; sugg.hidden = true;
                      updateDot(hit.val); updatePreview(f.id);
                    },
                  }));
              } else {
                sugg.hidden = true;
              }
              if (txt.trim()) { sel.value = ''; draft[f.id] = txt.trim(); }
              else if (!sel.value) draft[f.id] = '';
              updateDot(draft[f.id]);
              updatePreview(f.id);
            });
            rowKids.push(sel, inp, sugg);
          } else {
            const inp = el('input', {
              type: 'text', class: 'chk-in', value: curVal, placeholder: tr(f.placeholder || ''), 'aria-label': tr(f.label),
              oninput: e => {
                draft[f.id] = e.target.value;
                const has = Boolean(e.target.value.trim());
                dot.className = 'chk-dot' + (has ? ' ok' : ' unans');
                updatePreview(f.id);
              },
            });
            fieldInputs.set(f.id, inp);
            rowKids.push(inp);
          }
          return el('div', { class: 'chk-row', 'data-field': f.id }, ...rowKids);
        }));
    }));

    const rightPane = el('div', { class: 'chk-right' },
      el('div', { class: 'chk-prog' },
        el('div', { class: 'chk-prog-bar' }, prevBarFill),
        prevBarTxt),
      el('div', { class: 'chk-card' },
        el('div', { class: 'chk-ctitle', text: tr('Live preview: Methods') }),
        prevMethods),
      el('div', { class: 'chk-card chk-card-res' },
        el('div', { class: 'chk-ctitle', text: tr('Here are the results (live preview)') }),
        prevResults),
      el('div', { class: 'chk-hint', text: tr('Blue boxes show missing words. Click any blue box to jump to that question and watch the sentence fill in as you type.') }),
      prevMissing);

    const savedNote = el('span', { class: 'chk-saved', 'aria-live': 'polite' });
    const foot = el('div', { class: 'chk-foot' },
      el('button', {
        type: 'button', class: 'btn primary',
        onclick: () => { saveValues(draft); savedNote.textContent = tr('Saved and synced.'); },
        text: tr('Save & update analysis'),
      }),
      savedNote,
      el('button', { type: 'button', class: 'btn chk-close', onclick: close, text: tr('Close') }));

    const split = el('div', { class: 'chk-split' }, leftPane, rightPane);
    dlg.replaceChildren(head, split, foot);
    updatePreview(null);
  }

  function show() {
    if (!doc || !doc.body) return;
    if (!doc.body.classList.contains('ondata') && A() && A().show) A().show('data');
    if (Q() && Q().guide) Q().guide(false);
    if (root.TallyIdentify && root.TallyIdentify.close) root.TallyIdentify.close();
    if (root.TallyIdentify && root.TallyIdentify.closeSummary) root.TallyIdentify.closeSummary();
    if (!dlg) {
      dlg = el('dialog', { class: 'dlg chk-dlg', 'aria-label': tr('Study checklist') });
      dlg.addEventListener('mousedown', e => {
        if (e.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      });
      dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
      doc.body.append(dlg);
    }
    open = true;
    render();
    if (!dlg.open) dlg.showModal();
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
  }

  function close() {
    open = false;
    if (dlg) {
      if (dlg.open) dlg.close();
      dlg.remove();
      dlg = null;
    }
    if (root.TallyShell && root.TallyShell.renderRail) root.TallyShell.renderRail();
  }

  function toggle() { if (open) close(); else show(); }

  root.TallyChecklist = { show, close, toggle, isOpen: () => open, matchAnswer, FIELDS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
