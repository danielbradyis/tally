/* Tally planned n (Oscail Office), user-want gap 1 (2 Dec 2026): the number of units the sealed plan names, per group, set
   beside the units the analysis counted (Statistics policy 4.3 units line: "planned and analysed"). The unit is the one the
   analysis counted (a cage, not the larvae in it): the result's groups hold one value per unit. One plain neutral line,
   never a warning and never red (Q205); nothing here changes a number or stops a test.
   check(planned, groups): null when there is nothing to compare, else { ok, kind: 'same' | 'fewer' | 'more', planned, by: [{ name, n }] }.
   line(p, R, D, tr, subj): the words, or '' (no sealed plan with a planned n, or no groups to count).
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const whole = v => { const n = Number(v); return /^\d+$/.test(String(v == null ? '' : v).trim()) && n >= 1 ? n : null; };
  function check(planned, groups) {
    const n = whole(planned); if (n === null || !Array.isArray(groups) || !groups.length) return null;
    const by = groups.map(g => ({ name: String(g && g.name != null ? g.name : ''), n: g && Array.isArray(g.values) ? g.values.length : 0 }));
    const less = by.some(x => x.n < n), more = by.some(x => x.n > n);
    return { ok: !less && !more, kind: less ? 'fewer' : more ? 'more' : 'same', planned: n, by };
  }
  /* the planned n is the sealed plan's own, never an answer changed after the seal */
  const sealedN = p => {
    const s = p && p.plan && p.plan.sealed, r = s && s.record, a = r && r.answers;
    if (!a) return null;
    if (whole(a.n) !== null) return a.n;
    const tot = Number(a.total), k = Array.isArray(a.groups) && a.groups.length >= 1 ? a.groups.length : 0;
    if (Number.isFinite(tot) && tot >= 1 && k >= 1) {
      const PLh = typeof TallyPlan !== 'undefined' && TallyPlan.unitIsHolder && TallyPlan.unitIsHolder(a);
      const per = Number(a.per);
      if (PLh && Number.isFinite(per) && per >= 2) return Math.round(tot / (k * per));
      return Math.round(tot / k);
    }
    return null;
  };
  function line(p, R, D, tr, subj) {
    const c = check(sealedN(p), D && D.groups); if (!c) return '';
    const a = (p.plan && p.plan.answers) || {}, s = subj(a), rawH = D.holder ? String(D.holder).replace(/[\s_-]+id$/i, '').trim().toLowerCase() : '', h = (a.holder && String(a.holder).trim().toLowerCase()) || rawH, PLh = typeof TallyPlan !== 'undefined' && TallyPlan.unitIsHolder && TallyPlan.unitIsHolder(a), many = h ? (/(s|mice|people|children|fish|sheep)$/.test(h) ? h : h + 's') : PLh ? tr('cages') : s.many, one = h || (PLh ? tr('cage') : s.one);   /* the holder's column names one (Cage) */
    const units = c.planned === 1 ? one : many;
    if (c.ok) return tr('As planned: {n} {units} per group.', { n: c.planned, units });
    const per = c.by.map(x => x.name + ' ' + x.n).join(', ');
    return tr('Planned {n} {units} per group; counted in the analysis: {per}.', { n: c.planned, units, per });
  }
  root.TallyPlannedN = { check, line, sealedN };
}(typeof window !== 'undefined' ? window : globalThis));
