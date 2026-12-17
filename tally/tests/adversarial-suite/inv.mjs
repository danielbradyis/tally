// The invariants of the adversarial suite, as functions that return failure messages (never throw), and the zip and XML readers the Word check needs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { createRequire } from 'node:module';
import path from 'node:path';
import { WEB, H, A, F, labelsOf, runLedgers, runReport, expectedCounts, brief, isBlank, norm, nRows, clone, buildOpts } from './lib.mjs';

const require = createRequire(import.meta.url);
export const Docx = require(path.join(WEB, 'report-docx.js'));

/* ---------------- text ---------------- */
const W1 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], W10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const WORDNUM = new Map(); W1.forEach((w, i) => WORDNUM.set(w, i)); W10.forEach((w, i) => { if (w) { WORDNUM.set(w, i * 10); for (let u = 1; u < 10; u++) WORDNUM.set(w + '-' + W1[u], i * 10 + u); } });
const WORDRE = new RegExp('\\b(' + [...WORDNUM.keys()].sort((a, b) => b.length - a.length).join('|') + ')\\b', 'gi');
export const digits = s => String(s).replace(WORDRE, w => String(WORDNUM.get(w.toLowerCase())));
export const flat = x => { if (x === null || x === undefined) return ''; if (typeof x === 'string' || typeof x === 'number') return String(x); if (Array.isArray(x)) return x.map(flat).join(' '); if (typeof x === 'object') { if (x.png || x.svg) return flat(x.caption || '') + ' ' + flat(x.descr || ''); return Object.values(x).map(flat).join(' '); } return ''; };
export const nums = s => new Set((digits(s).replace(/(\d),(\d{3})\b/g, '$1$2').match(/\d+/g) || []).map(Number));
const SAYS = /\b(undefined|NaN|\[object Object\]|Infinity)\b/;
/* a number is stated, alone or inside "a to b" (a caption's "n = 3 to 11 per group" states every size from 3 to 11) */
export const states = (text, n) => nums(text).has(n) || [...digits(text).matchAll(/(\d+)\s*(?:to|-)\s*(\d+)/g)].some(m => Number(m[1]) <= n && n <= Number(m[2]));
export const badWords = s => { const m = SAYS.exec(s); return m ? m[1] : null; };

/* ---------------- the zip of a Word file (entries stored, never compressed) and a plain well-formedness check of its XML ---------------- */
export function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = new Map(); let p = 0;
  if (u8.length < 4 || u8[0] !== 0x50 || u8[1] !== 0x4b) throw new Error('not a zip: bad signature');
  while (p + 30 <= u8.length && dv.getUint32(p, true) === 0x04034b50) {
    const method = dv.getUint16(p + 8, true), csize = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), xl = dv.getUint16(p + 28, true);
    const name = new TextDecoder().decode(u8.subarray(p + 30, p + 30 + nl)), start = p + 30 + nl + xl;
    if (method !== 0) throw new Error('entry ' + name + ' is compressed (method ' + method + ')');
    out.set(name, u8.subarray(start, start + csize)); p = start + csize;
  }
  if (!out.size) throw new Error('not a zip: no entries');
  if (!u8.subarray(Math.max(0, u8.length - 66000)).includes(0x06) && false) throw new Error('no end record');
  return out;
}
export function xmlProblem(xml) {
  const stack = [], re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<\?[^?]*\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g;
  let m, last = 0;
  while ((m = re.exec(xml))) {
    if (m.index !== last) return 'gap at ' + last; last = re.lastIndex;
    if (m[2] === undefined) { if (m[0][0] === '<' && !/^<(\?|!--|!\[CDATA\[)/.test(m[0])) return 'bad tag ' + m[0].slice(0, 60); if (m[0][0] !== '<' && /&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(m[0])) return 'bad entity near ' + m[0].slice(0, 40); continue; }
    if (m[1]) { const top = stack.pop(); if (top !== m[2]) return 'mismatched </' + m[2] + '> (open ' + top + ')'; } else if (!m[4]) stack.push(m[2]);
  }
  if (last !== xml.length) return 'trailing text';
  return stack.length ? 'unclosed ' + stack.join('>') : null;
}
export function docxCheck(blocks, title = 't') {
  const bytes = Docx.build(blocks.map(b => (b && typeof b.png === 'string' ? Object.assign({}, b, { png: new Uint8Array([137, 80, 78, 71]) }) : b)), { title }), parts = unzip(bytes), bad = [], texts = [];
  for (const need of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml']) if (!parts.has(need)) bad.push('missing part ' + need);
  for (const [name, u8] of parts) if (/\.(xml|rels)$/.test(name)) { const x = new TextDecoder().decode(u8), pr = xmlProblem(x); if (pr) bad.push(name + ': ' + pr); if (name === 'word/document.xml') texts.push(x); }
  const doc = texts[0] || '';
  const text = (doc.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(s => s.replace(/<[^>]+>/g, '')).join('\n');
  const tcells = (doc.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map(c => (c.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map(s => s.replace(/<[^>]+>/g, '')).join(''));
  const rows = (doc.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []).length;
  return { bad, text, rows, tcells };
}

/* ---------------- the engine's own numbers for each outcome ---------------- */
export function engineOf(x) {
  const inp = x && x.input, gs = Array.isArray(inp) ? inp : inp && Array.isArray(inp.groups) ? inp.groups : inp && inp.name !== undefined && Array.isArray(inp.values) ? [inp] : [];
  const groups = gs.filter(g => g && Array.isArray(g.values)).map(g => ({ name: String(g.name), n: g.values.length }));
  const un = x && x.unit && Number.isInteger(x.unit.n) ? x.unit.n : null;
  return { groups, total: un !== null ? un : groups.length ? (new Set(groups.map(g => g.n)).size === 1 && x && x.unit === undefined ? groups[0].n : groups.reduce((s, g) => s + g.n, 0)) : null, within: groups.length > 1 && un !== null && groups.every(g => g.n === un) };
}
export const outcomeNames = c => c.plan.measures.map(m => ({ key: m.key, name: String(m.name) }));

/* ---------------- invariant 1 and 4: the ledger itself ---------------- */
export function checkLedger(sc, runs, F_, tag, opts = {}) {
  const bad = [], note = (inv, m) => bad.push([inv, tag + ': ' + m]);
  let refused = 0, ok = 0;
  for (const r of runs) {
    if (r.threw) { note('crash', 'H.build threw ' + r.threw.split('\n').slice(0, 2).join(' | ')); continue; }
    const b = r.b;
    if (!b || b.ok !== true) { refused++; if (!b || (typeof b.reason !== 'string' || !b.reason)) note('refusal-reason', 'a refusal without a reason: ' + JSON.stringify(b).slice(0, 120)); continue; }
    ok++;
    const led = b.ledger;
    if (!led || led.error) { note('ledger-1', 'no ledger on an ok run' + (led && led.error ? ': ' + led.error : '')); continue; }
    const o = led.omitted, sum = o.excluded + o.unassigned + o.incomplete + o.blank, who = r.name ? ' [' + r.name + ']' : '';
    if (led.entered !== led.analysed + o.total) note('ledger-1', `entered ${led.entered} !== analysed ${led.analysed} + omitted ${o.total}` + who);
    if (o.total !== sum) note('ledger-1', `omitted.total ${o.total} !== excluded ${o.excluded} + unassigned ${o.unassigned} + incomplete ${o.incomplete} + blank ${o.blank}` + who);
    if (led.omittedUnits.length !== o.total) note('ledger-1', `omittedUnits ${led.omittedUnits.length} !== omitted.total ${o.total}` + who);
    const rows = led.omittedUnits.flatMap(u => u.rows); if (new Set(rows).size !== rows.length) note('ledger-1', 'a row is in two omitted units: ' + JSON.stringify(rows) + who);
    if (opts.consistent !== false && led.consistent !== true) note('ledger-1', `consistent=${led.consistent} (engineN ${led.engineN}, analysed ${led.analysed}, disagree ${JSON.stringify(led.disagree)})` + who);
    if (b.unit && Number.isInteger(b.unit.n) && b.unit.n !== led.analysed) note('ledger-1', `run.unit.n ${b.unit.n} !== ledger.analysed ${led.analysed}` + who);
    const e = expectedCounts(sc, r.ms);
    if (opts.model !== false && (e.entered !== led.entered || e.analysed !== led.analysed)) note('ledger-4', `independent count entered/analysed ${e.entered}/${e.analysed}, ledger ${led.entered}/${led.analysed}` + who);
  }
  return { bad, refused, ok };
}

/* ---------------- invariant 3: reversing the outcome columns changes nothing ---------------- */
export async function checkReverse(sc, tag, wantReport) {
  const bad = [], note = m => bad.push(['reverse-3', tag + ': ' + m]);
  if (sc.idx.measures.length < 2) return bad;
  const rev = clone(sc), ms = sc.idx.measures, order = ms.slice().reverse(), cols = sc.cols.map(c => clone(c));
  order.forEach((j, q) => { rev.cols[ms[q]] = cols[j]; });
  const roles = sc.roles.slice(); order.forEach((j, q) => { roles[ms[q]] = sc.roles[j]; }); rev.roles = roles;
  rev.marks = sc.marks.map(m => (ms.includes(m.col) ? Object.assign({}, m, { col: ms[order.indexOf(m.col)] }) : m));
  const A1 = runLedgers(sc), B1 = runLedgers(rev), byName = rs => new Map(rs.map(r => [r.name, r]));
  const a = byName(A1), b = byName(B1);
  for (const [name, ra] of a) {
    const rb = b.get(name); if (!rb || ra.threw || rb.threw) { if (rb && (ra.threw || rb.threw)) note('threw on ' + name); continue; }
    if ((ra.b.ok === true) !== (rb.b.ok === true)) { note(`${name}: ok ${ra.b.ok} vs reversed ${rb.b.ok}`); continue; }
    if (ra.b.ok !== true) continue;
    const la = ra.b.ledger, lb = rb.b.ledger, k = x => JSON.stringify([x.entered, x.analysed, x.omitted, x.perGroup]);
    if (k(la) !== k(lb)) note(`${name}: ledger differs ${k(la)} vs reversed ${k(lb)}`);
    const ia = JSON.stringify(ra.b.input), ib = JSON.stringify(rb.b.input); if (ia !== ib) note(`${name}: engine input differs when columns are reversed`);
  }
  if (wantReport) {
    const ra = await runReport(sc), rb = await runReport(rev);
    if (!!ra.refused !== !!rb.refused) note('report refuses one way only: ' + (ra.refused ? ra.reason : rb.reason).slice(0, 100));
    else if (!ra.refused) {
      const oa = outcomeNames(ra.c), ob = outcomeNames(rb.c);
      for (const m of oa) { const o2 = ob.find(x => x.name === m.name); if (!o2) { note('outcome ' + m.name + ' missing when reversed'); continue; }
        const pa = JSON.stringify(ra.c.results[m.key].primary && ra.c.results[m.key].primary.result), pb = JSON.stringify(rb.c.results[o2.key].primary && rb.c.results[o2.key].primary.result);
        if (pa !== pb) note(`${m.name}: estimate, CI or P differs when the columns are reversed`);
        const ea = engineOf(ra.c.results[m.key]), eb = engineOf(rb.c.results[o2.key]); if (JSON.stringify(ea) !== JSON.stringify(eb)) note(`${m.name}: n differs when reversed ${JSON.stringify(ea.groups)} vs ${JSON.stringify(eb.groups)}`);
        const colOf = (res, nm) => { const t = res.report.sections.find(s => s.id === 'results').tables[0]; const j = t.columns.findIndex(c => flat(c).split('\n')[0].trim().toLowerCase() === nm.toLowerCase()); return j < 0 ? null : t.rows.map(r => flat(r[j])); };
        const ca = colOf(ra, m.name), cb = colOf(rb, m.name); if (ca && cb && JSON.stringify(ca) !== JSON.stringify(cb)) note(`${m.name}: Table 1 column differs when reversed ${JSON.stringify(ca)} vs ${JSON.stringify(cb)}`);
      }
    }
  }
  return bad;
}

/* ---------------- invariants 2, 5, 6, 7 on a written report ---------------- */
const claimAll = /\ball (\d+)(?: [\w-]+)?(?: (?:values|measurements|readings|results|data points|[a-z]+))? (?:were|was) (?:used|analysed|included)/gi;
export async function checkReport(sc, rep, ledgers, tag, o = {}) {
  const bad = [], note = (inv, m) => bad.push([inv, tag + ': ' + m]);
  const { c, W, report, si, ar, d, p, rctx } = rep;
  const methods = flat(report.sections.find(s => s.id === 'methods') || {}), resSec = report.sections.find(s => s.id === 'results') || { tables: [], paragraphs: [] };
  const copyR = rctx.TallyReport.copyText(d, 'report'), copySi = rctx.TallyReport.copyText(d, 'si'), arText = flat(ar.map(x => x.text)), allText = [copyR, copySi, arText, methods].join('\n');
  for (const [nm, t] of [['report', copyR], ['SI', copySi], ['ARRIVE', arText]]) { const w = badWords(t); if (w) note('text-undefined', nm + ' text contains "' + w + '"'); }
  /* what the engine counted, for each outcome, and what the ledger of that outcome says (made independently by the hand-over) */
  const oc = outcomeNames(c).map(m => { const L = ledgers.find(l => l.name === m.name || l.name === null || (l.name && norm(l.name).replace(/\s*\([^)]*\)$/, '').toLowerCase() === m.name.toLowerCase())) || null; return Object.assign({}, m, { eng: engineOf(c.results[m.key]), led: L && L.b && L.b.ok === true ? L.b.ledger : null }); });
  if (o.checkN !== false) {
    const t1 = resSec.tables[0], si3c = ar.find(x => x.id === '3c'), si3b = ar.find(x => x.id === '3b'), siText = flat(si.sections) , mset = nums(methods), cset = nums(siText), a3c = nums(si3c ? si3c.text : ''), a3b = nums(si3b ? si3b.text : '');
    for (const m of oc) {
      const N = m.eng.total, gs = m.eng.groups;
      if (m.led && N !== null && m.led.analysed !== N) note('n-2', `${m.name}: engine n ${N} but ledger analysed ${m.led.analysed}`);
      if (N === null) continue;
      if (!mset.has(N) && !(m.led && mset.has(m.led.analysed))) note('n-2', `Methods never states ${m.name}'s n (${N}); Methods numbers ${[...mset].join(',')}: "${methods.slice(0, 220)}"`);
      const nHead = t1 && t1.columns.some(cn => { const h = norm(flat(cn).split('\n')[0]).toLowerCase(); return h === 'n' || h === String(sc.subj[1]).toLowerCase() || ['cages', 'pairs', 'units', 'observations', 'samples'].includes(h); });
      if (t1 && nHead && gs.length) for (const g of gs) {
        const row = t1.rows.find(r => norm(flat(r[0])).toLowerCase() === norm(g.name).toLowerCase());
        if (row && !states(flat(row), g.n)) note('n-2', `Table 1 row "${g.name}" does not show ${m.name}'s n ${g.n}: ${JSON.stringify(row).slice(0, 160)}`);
      }
      if (gs.length && si3c && si3c.status === 'filled') for (const g of gs) if (!states(si3c.text, g.n)) note('n-2', `ARRIVE 3c lacks ${m.name}'s n ${g.n} for "${g.name}": "${String(si3c.text).slice(0, 160)}"`);
      if (gs.length) for (const g of gs) if (!states(siText, g.n) && !cset.has(N)) note('n-2', `SI lacks ${m.name}'s n ${g.n} for "${g.name}"`);
      if (m.led && m.led.omitted.total > 0 && si3b && si3b.status === 'filled' && !(a3b.size)) note('n-2', `ARRIVE 3b says nothing numeric though ${m.led.omitted.total} unit(s) of ${m.name} were left out: "${String(si3b.text).slice(0, 160)}"`);
    }
    /* each statement "X of E ... were used" in Methods must be one outcome's own analysed of entered */
    for (const mm of digits(methods).matchAll(/(\d+) of (\d+) [\w -]*?(?:were|was) used/gi)) if (!oc.some(m => m.led && m.led.analysed === Number(mm[1]) && m.led.entered === Number(mm[2]))) note('n-2', `Methods says "${mm[0]}" which no outcome's ledger gives (${oc.map(m => m.led && m.name + ' ' + m.led.analysed + ' of ' + m.led.entered).join('; ')})`);
  }
  /* invariant 7: false claims */
  for (const mm of digits(allText).matchAll(claimAll)) {
    const N = Number(mm[1]), before = digits(allText).slice(Math.max(0, mm.index - 60), mm.index), named = /For ([A-Za-z][A-Za-z ]*?),\s*$/.exec(before.replace(/[.;]\s+(?=For )/, '. ')), who = named ? oc.filter(m => m.name.toLowerCase() === named[1].trim().toLowerCase()) : oc;
    const hit = who.find(m => m.led && m.led.omitted.total > 0 && (m.led.analysed === N || m.led.entered === N)); if (hit) note('claim-7', `"${mm[0]}" while ${hit.name} left out ${hit.led.omitted.total} of ${hit.led.entered}`);
  }
  if (/approved by/i.test(allText)) note('claim-7', 'text says "Approved by" with no approval given');
  if (/before the data|sealed before/i.test(allText) && !(p.plan && p.plan.sealed)) note('claim-7', 'text says the plan was sealed "before the data" though nothing is sealed');
  /* invariant 5: the figure and its caption */
  try {
    const f1 = rctx.TallyReport.figure1(d, 170);
    if (f1 && f1.svg) {
      const js = String(f1.svg).replace(/^<svg>|<\/svg>$/g, ''); let parsed = null; try { parsed = JSON.parse(js); } catch (e) { /* a real svg: nothing to compare */ }
      if (parsed && parsed[1] && Array.isArray(parsed[1].groups) && oc.length) {
        const m0 = oc[0], drawn = parsed[1].groups, tested = m0.eng.groups;
        for (const g of tested) { const q = drawn.find(x => String(x.name) === g.name); if (!q) note('figure-5', `${m0.name}: group "${g.name}" is tested (n ${g.n}) but not drawn`); else if (Array.isArray(q.values) && q.values.length !== g.n) note('figure-5', `${m0.name}: group "${g.name}" drawn with ${q.values.length} points, tested with ${g.n}`); }
        for (const q of drawn) if (tested.length && !tested.some(g => g.name === String(q.name))) note('figure-5', `${m0.name}: group "${q.name}" is drawn but not in the test`);
      }
    }
    const wb = await rctx.TallyReport.wordBlocks(d, 'report', p), fig = wb.find(b => b.kind === 'figure');
    if (fig && oc.length) { const cap = flat(fig.caption), m0 = oc[0]; for (const g of m0.eng.groups) if (!states(cap, g.n) && !states(cap, m0.eng.total)) note('figure-5', `caption lacks ${m0.name}'s n ${g.n} for "${g.name}": "${flat(fig.caption).slice(0, 200)}"`); }
  } catch (e) { note('crash', 'figure check threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')); }
  /* invariant 6: the Word file */
  if (o.docx !== false) {
    try {
      const wr = await rctx.TallyReport.wordBlocks(d, 'report', p), ws = await rctx.TallyReport.wordBlocks(d, 'si', p);
      for (const [nm, bl] of [['report', wr], ['SI', ws]]) {
        const r = docxCheck(bl); for (const x of r.bad) note('docx-6', nm + ' .docx: ' + x);
        const w = badWords(r.text); if (w) note('docx-6', nm + ' .docx text contains "' + w + '"');
        if (nm === 'SI') {
          const tb = ws.find(b => b.kind === 'table' && /Table S1/.test(flat(b.title))), want = si.table ? si.table.rows.length : 0;
          if (si.table && !tb) note('docx-6', 'Table S1 missing from the .docx'); else if (tb && tb.rows.length !== want) note('docx-6', `Table S1 has ${tb.rows.length} row(s) in the .docx, ${want} on the page`);
          if (tb && tb.rows) { const cells = Array.isArray(tb.rows) ? tb.rows : []; const idc = sc.idx.id;
            if (idc >= 0) for (const row of cells) { const idv = norm(flat(row[0])); const srcRows = sc.cols[idc].cells.map((v, r) => (norm(v) === idv ? r : -1)).filter(r => r >= 0);
              if (srcRows.length === 1 && sc.idx.measures.length) { const r0 = srcRows[0], j = sc.idx.measures[0]; if (isBlank(sc.cols[j].cells[r0])) { const k = tb.columns.findIndex(cn => norm(flat(cn)).toLowerCase().startsWith(norm(sc.cols[j].name).replace(/\s*\([^)]*\)$/, '').toLowerCase())); const cell = k >= 0 ? norm(flat(row[k])) : ''; if (/^[-+]?0([.,]0+)?$/.test(cell)) note('docx-6', `Table S1 shows "${cell}" for the blank ${sc.cols[j].name} of ${idv}`); } } } }
        }
      }
    } catch (e) { note('crash', 'docx check threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')); }
  }
  return bad;
}
