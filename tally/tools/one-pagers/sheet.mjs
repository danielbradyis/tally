// Builds one sheet's record from an example spec: words from lessons.json, numbers and figure from Tally's own engine and figure code.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WEB, runSpec, plain } from './lib.mjs';
import { NOT_FOR } from './not-for.mjs';
import { methodsText, resultsText, contextOf } from './methods.mjs';

export const OUT = path.join(WEB, 'one-pagers');
export const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const LESSONS = JSON.parse(fs.readFileSync(path.join(WEB, 'lessons.json'), 'utf8'));
const clean = s => String(s).replace(/\s+$/, '');

/* the report text of Tally: its Results paragraph, its table and Figure 1's legend */
function parts(text) {
  const lines = text.split('\n'), at = lines.findIndex(l => l === 'Results'), end = lines.findIndex(l => l.startsWith('How the test was chosen'));
  /* the report's closing citation ("See Figure 1 and Table 1.", Part B numbering) is left out: a one-pager has one figure and one table, unnumbered */
  const words = lines.slice(at + 1, end).join(' ').trim().replace(/ See (?:Figures?|Tables?) [^.]*\./, '');
  const rest = lines.slice(end + 1), cap = rest.findIndex(l => /^Figure 1\./.test(l));
  const table = rest.slice(0, cap < 0 ? rest.length : cap).filter(l => l.includes('\t')).map(l => l.split('\t'));
  return { words, head: table[0] || [], rows: table.slice(1), legend: cap < 0 ? '' : rest.slice(cap).join(' ').replace(/^Figure 1\.\s*/, '').trim() };
}
export async function buildSheet(id, spec) {
  const t = LESSONS.tests[id];
  if (!t) throw new Error('no lessons entry for ' + id);
  const r = await runSpec(spec.spec);
  if (!r.ok) throw new Error(id + ': ' + r.reason);
  if (!r.figure.ok) throw new Error(id + ': no figure: ' + r.figure.reason);
  const p = parts(r.text), svg = r.figure.svg, cx = contextOf(spec, r.primary);
  /* the table's row of P: headed "P", not "<measure>, P"; for one pair the P as the engine shows it, as in the sentence */
  const tp = r.primary && r.primary.test, onePair = ['pairedt', 'logpairedt'].includes(id);
  p.rows = p.rows.map((row, i, all) => (row.length === 2 && /, P$/.test(row[1]) ? [row[0], 'P'] : onePair && i > 0 && all[i - 1].length === 2 && /, P$/.test(all[i - 1][1]) && tp && tp.shown ? [row[0], tp.belowFloor ? '< 1e-15' : tp.shown] : row));
  const sheet = {
    id, test: (globalThis.TallyResultFamilies && globalThis.TallyResultFamilies.testName(id)) || t.name, family: t.family,   /* the name the test list shows */
    for: t.answers, plain: t.plain,
    needs: t.assumptions.map(a => ({ id: a, title: LESSONS.assumptions[a].title, plain: LESSONS.assumptions[a].plain })),
    notFor: NOT_FOR[id],
    example: { title: spec.title, question: spec.question, source: spec.source, licence: spec.licence, rows: spec.rows, dataSha: sha(spec.spec.csv), n: r.d.inputs.plan ? undefined : undefined },
    result: { words: resultsText(id, plain(r.primary), cx, p.words), head: p.head, rows: p.rows, engine: plain(r.primary) },
    report: { methods: methodsText(id, plain(r.primary), cx), results: resultsText(id, plain(r.primary), cx, p.words) },
    figure: { file: id + '.svg', legend: p.legend, svgSha: sha(svg) },
    madeBy: 'tools/one-pagers/make.mjs',
  };
  delete sheet.example.n;
  return { sheet, svg };
}

export function write(id, { sheet, svg }) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, id + '.svg'), svg);
  fs.writeFileSync(path.join(OUT, id + '.json'), JSON.stringify(sheet, null, 1) + '\n');
}
