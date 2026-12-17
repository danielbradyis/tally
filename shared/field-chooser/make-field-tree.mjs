// The field tree of the field chooser, made from the research files (job chooser-a, step 1, 1 Dec 2026).
//   node shared/field-chooser/make-field-tree.mjs           writes shared/field-chooser/field-tree.json
//   node shared/field-chooser/make-field-tree.mjs --check   exits 1 when the file is not what the research files give
// The folder that holds tally/ and shared/ is TALLY_ROOT, else the one above this script. Names and the 403 group names
// come from tally/docs/research/2026-11-field-statistics.md and its data folder; study names from the word lists
// (tally/tools/session-tester/packs) or, for a study with no word list yet, from STUDIES below. Placements are Tally's
// decisions (tally/docs/jobs/chooser-network/TICKS.md, "Placements"). The ERC codes stay in the data as ids and are never shown.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FILE = path.join(here, 'field-tree.json');
const DOMAIN_ORDER = ['LS', 'PE', 'SH'];   // fixed order of the three domains (Daniel, 1 Dec 2026); everything below is alphabetical

/* study id (the word list's id where there is one) -> the ERC group it sits under, and its name when no word list has one yet.
   chemistry, physics and medicine are word lists on another branch and biochemistry is not written: they are rows all the
   same and use the plain words until their list arrives (Daniel, 1 Dec 2026: nothing greyed out). */
const STUDIES = [
  ['mice', 'LS4_2'], ['flies', 'LS2_1'], ['silkworms', 'LS9_10'], ['plants', 'LS9_8'], ['cells', 'LS3_1'],
  ['psychology', 'SH4_2'], ['education', 'SH3_9'], ['sports', 'LS4_7'], ['silk-materials', 'PE11_1'],
  ['biochemistry', 'LS1_2', 'Biochemistry'], ['chemistry', 'PE4_5', 'Chemistry in the lab'],
  ['physics', 'PE3_1', 'Physics experiments'], ['medicine', 'LS7_12', 'Patients and clinics'],
];

const byName = (a, b) => a.name.localeCompare(b.name, 'en');
const lines = file => fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');

/* -> the tree as a plain object */
export function build(root = process.env.TALLY_ROOT || path.resolve(here, '..', '..')) {
  const T = (...p) => path.join(root, 'tally', ...p);
  const md = lines(T('docs/research/2026-11-field-statistics.md')).split('\n').slice(151, 517);
  const domainName = {}, panelName = {};
  for (const line of md) {
    const d = line.match(/^### (.+?) \((LS|PE|SH)\d+ to /); if (d) domainName[d[2]] = d[1];
    const p = line.match(/^\*\*((?:LS|PE|SH)\d+) (.+?)\*\*/); if (p && !panelName[p[1]]) panelName[p[1]] = p[2];
  }
  if (DOMAIN_ORDER.some(d => !domainName[d]) || Object.keys(panelName).length !== 28) throw new Error('the ERC headings were not found: 3 domains and 28 panels are expected');
  const words = {};   // panel -> the group names, hidden search words
  let n = 0; const group = {};
  for (const f of DOMAIN_ORDER) {
    const rows = lines(T('docs/research/2026-11-field-statistics-data/map_' + f + '.tsv')).split('\n').filter(Boolean).slice(1);
    for (const r of rows) { const c = r.split('\t'); const name = c[1].trim(); group[c[0]] = name; (words[c[0].split('_')[0]] ||= []).push(name); n++; }
  }
  if (n !== 403) throw new Error('403 groups are expected, found ' + n);
  const studies = {};   // panel -> [study]
  for (const [id, erc, own] of STUDIES) {
    if (!group[erc]) throw new Error('no ERC group ' + erc + ' for ' + id);
    const file = T('tools/session-tester/packs', id + '.json');
    const name = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).name : own;
    if (!name) throw new Error('study ' + id + ' has no word list and no name');
    (studies[erc.split('_')[0]] ||= []).push({ id, name, erc });
  }
  return {
    v: 1,
    domains: DOMAIN_ORDER.map(d => ({
      id: d, name: domainName[d],
      panels: Object.keys(panelName).filter(p => p.startsWith(d) && /^\d+$/.test(p.slice(d.length))).map(id => ({
        id, name: panelName[id],
        studies: (studies[id] || []).sort(byName),
        words: Array.from(new Set(words[id] || [])).sort((a, b) => a.localeCompare(b, 'en')),
      })).sort(byName),
    })),
  };
}

/* the group names of a panel on one line and each study on one line, so a change is easy to read in a review */
export function text(tree) {
  const j = JSON.stringify(tree, null, 1).replace(/\[\s*("(?:[^"\\]|\\.)*"(?:,\s*"(?:[^"\\]|\\.)*")*)\s*\]/g, (m, inner) => '[' + inner.replace(/",\s+"/g, '", "') + ']');
  return j.replace(/\{\s*("id": "[^"]*"),\s*("name": "[^"]*"),\s*("erc": "[^"]*")\s*\}/g, '{ $1, $2, $3 }') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = text(build());
  if (process.argv.includes('--check')) {
    const have = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8').replace(/\r\n?/g, '\n') : '';
    if (have !== want) { console.error('shared/field-chooser/field-tree.json is out of date: run node shared/field-chooser/make-field-tree.mjs'); process.exit(1); }
    console.log('field-tree.json is up to date');
  } else { fs.writeFileSync(FILE, want); console.log('wrote ' + FILE + ' (' + want.length + ' bytes)'); }
}
