/* The ARRIVE 2.0 checklist and the ethics statement as files (Oscail Institute, Tally). Daniel, 1 Dec 2026: "ARRIVE checklist
   and ethics go directly to the project dashboard for export files."
   Rows come from the report writer's arrive(plan, results, data) (report-writer.js), the one place that words them.
   The Word file is made by TallyReportDocx.build (report-docx.js), the report's own writer: no new ZIP or XML code here.
   Anything Tally cannot fill reads "Not stated"; nothing is invented. Every text goes into the file through the Word
   writer's escaping or the CSV quoting below (AGENTS.md rule 6).
   TallyArriveExport.rowsFor(project) -> Promise<{ rows, from }>   from: 'result' (plan and result) or 'plan'
   .count(rows) -> { done, total }   .blocks(rows, meta) / .ethicsBlocks(rows, meta) -> blocks for TallyReportDocx
   .csv(rows) -> string   .fileName(project, what) -> string
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const tr = (s, v) => (root.TALLY_T && root.TALLY_T.tr ? root.TALLY_T.tr(s, v) : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
  const NOT = () => tr('Not stated');
  const str = v => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  const mod = n => root[n] || (typeof require === 'function' ? require('./' + { TallyReportWriter: 'report-writer', TallyArrive: 'arrive' }[n] + '.js') : null);

  /* the plan as far as the answers go, when no result exists to read the rest from */
  function planOnly(p) {
    const a = (p && p.plan && p.plan.answers) || {}, s = p && p.plan && p.plan.sealed;
    const groups = (Array.isArray(a.groups) ? a.groups : []).map(g => str(g && g.name != null ? g.name : g)).filter(Boolean);
    return { title: str(p && p.name), groups, measures: [], housing: a.share === 'no' ? 'alone' : a.share === 'yes' ? 'shared' : undefined,
      smallest: a.smallest && a.smallest !== '?' ? a.smallest : undefined,
      sealed: s && s.at ? { at: s.at, fingerprint: s.sha256, dataEntered: s.record && s.record.dataEntered != null ? s.record.dataEntered : null } : undefined };
  }
  /* item 14 reads what the plan holds about approval (answers.arrive.committee / .licence) and nothing else */
  function withEthics(rows, p) {
    const ar = (p && p.plan && p.plan.answers && p.plan.answers.arrive) || {}, cm = str(ar.committee), li = str(ar.licence);
    return rows.map(r => {
      if (r.id !== '14' || (!cm && !li)) return r;
      const end = s => (/[.!?]$/.test(s) ? s : s + '.');
      /* free-text committee/reference fields alone never establish approval (e.g. "Pending", "Approval refused", "Not granted"); require an explicit approval decision */
      const explicitApproved = ar.approved === true || ar.decision === 'approved';
      const holder = /^\s*(pending|tbc|tba|n\/?a|none|unknown|submitted|applied( for)?|awaiting.*|to be .*|not yet.*|in progress|waiting.*)\s*[.!?]?\s*$/i;
      const refused = /\b(refus\w*|reject\w*|denied|not granted|not approved|declined|withdrawn|revoked)\b/i;
      if (!explicitApproved || (cm && (holder.test(cm) || refused.test(cm))) || (li && (holder.test(li) || refused.test(li)))) {
        return Object.assign({}, r, { status: 'partly', text: [cm ? 'Committee recorded: ' + end(cm) : '', li ? 'Reference recorded: ' + end(li) : '', 'Approval status needs confirmation.'].filter(Boolean).join(' '), source: 'plan' });
      }
      return Object.assign({}, r, { status: cm && li ? 'filled' : 'partly', text: [cm ? 'Approved by ' + end(cm) : '', li ? 'Licence or approval number: ' + end(li) : ''].filter(Boolean).join(' '), source: 'plan' });
    });
  }
  async function rowsFor(p) {
    const W = mod('TallyReportWriter'); if (!W) return { rows: [], from: 'plan' };
    let from = 'plan', plan = planOnly(p), results, data;
    try {
      const Rp = root.TallyReport, A = root.TallyEngine && await root.TallyEngine.ready, D = root.TallyData, X = root.TallySheet;
      if (Rp && Rp.compute && A && D && X && p && (p.sheet && p.sheet.csv || p.example)) {
        const t = p.sheet && p.sheet.csv ? D.tableFromText(p.sheet.csv, p.name, { header: true }) : D.example(p.example);
        t.name = p.name;
        if (p.sheet && p.sheet.meta) X.applyMeta(t, p.sheet.meta); else if (p.example) X.exampleMeta(t, p.example);
        const c = await Rp.compute(t, p, A, root.TallyEngineAdapter, X);
        if (c && !c.reason) { plan = c.plan; results = c.results; data = c.data; from = 'result'; }
      }
    } catch (e) { /* the plan alone is still written */ }
    return { rows: withEthics(W.arrive(plan, results, data) || [], p), from };
  }
  const count = rows => ({ done: rows.filter(r => r.status === 'filled').length, total: rows.length });
  /* what a row says in a file: its words, or "Not stated"; never a hint to the user (the screen's grey notes are not data) */
  const said = r => (r.status === 'missing' ? NOT() : (r.status === 'partly' ? tr('Partly stated. ') : '') + str(r.text));
  const head = (meta, what) => [{ kind: 'title', text: what }, { kind: 'subtitle', text: str(meta && meta.name) }];
  const blocks = (rows, meta) => head(meta, tr('ARRIVE 2.0 checklist')).concat([{ kind: 'table', columns: [tr('Item'), tr('Answer')],
    rows: rows.map(r => [r.id + '. ' + str(r.title) + ': ' + str(r.sub), said(r)]) },
    { kind: 'para', runs: tr('Checklist items: the ARRIVE guidelines 2.0, Percie du Sert N, et al. (2020) PLOS Biology 18(7): e3000410, doi:10.1371/journal.pbio.3000410 (CC0 1.0). Tally is not affiliated with the ARRIVE authors or the NC3Rs.') }]);
  const ethicsBlocks = (rows, meta) => {
    const r = rows.find(x => x.id === '14') || { status: 'missing' };
    return head(meta, tr('Ethical statement')).concat([{ kind: 'rows', rows: [{ label: tr('ARRIVE 2.0 item 14'), value: said(r) }] }]);
  };
  /* CSV: every field quoted; a field a spreadsheet would read as a formula (starting = + - @) gets a leading apostrophe */
  const cell = v => { let s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = rows => [[tr('Item'), tr('Title'), tr('Status'), tr('Answer')]].concat(rows.map(r => [r.id, str(r.title), r.status === 'filled' ? tr('Stated') : r.status === 'partly' ? tr('Partly stated') : NOT(), r.status === 'missing' ? NOT() : str(r.text)]))
    .map(l => l.map(cell).join(',')).join('\r\n') + '\r\n';
  const fileName = (p, what) => `${String((p && p.name) || 'Tally').replace(/[\\/:*?"<>|\u0000-\u001f؜‎‏‪-‮⁦-⁩]+/g, ' ').trim().slice(0, 80) || 'Tally'} - ${what}`;
  root.TallyArriveExport = { rowsFor, count, blocks, ethicsBlocks, csv, fileName, said, withEthics, planOnly };
  if (typeof module === 'object' && module.exports) module.exports = root.TallyArriveExport;
})(typeof globalThis !== 'undefined' ? globalThis : this);
