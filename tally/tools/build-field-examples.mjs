// Builds source/web/examples/field-*.csv from the stored open data (test-samples/datasets/), one small example per field.
// Real rows only, taken in file order by a fixed rule; nothing is made up. Run from tally/: node tools/build-field-examples.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), D = join(here, '..', 'test-samples', 'datasets'), OUT = join(here, '..', 'source', 'web', 'examples');
const split = (line, d) => { const o = []; let c = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === d && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
const read = (f, d = ',') => { const L = readFileSync(join(D, f), 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean); const h = split(L[0], d).map(s => s.trim()); return L.slice(1).map(l => Object.fromEntries(split(l, d).map((v, i) => [h[i], v]))); };
const csv = (cols, rows) => [cols.join(','), ...rows.map(r => r.join(','))].join('\n') + '\n';
const first = (rows, keyf, n) => { const seen = {}; return rows.filter(r => { const k = keyf(r); seen[k] = (seen[k] || 0) + 1; return seen[k] <= n; }); };

/* mice: CFW outbred males, tibia length (mm) and gastrocnemius weight (mg); mice not flagged discard or mixup with both values, every 25th, then the first 40 */
{ const r = read('cfw-mice-phenotypes.csv').filter(x => x.discard !== 'yes' && x.mixup !== 'yes' && x.tibia && x.tibia !== 'NA' && x.gastroc && x.gastroc !== 'NA');
  const rows = r.filter((_, i) => i % 25 === 0).slice(0, 40);
  writeFileSync(join(OUT, 'field-mice.csv'), csv(['Mouse', 'Tibia length (mm)', 'Gastrocnemius weight (mg)'], rows.map(x => ['M' + x.id, x.tibia, x.gastroc]))); }
/* flies: the control lineage (grandparents on low sugar through the dam), first 10 flies per sex and own diet */
{ const r = read('drosophila-transgenerational-diet-longevity.csv').filter(x => x.grand_diet === 'LSLS' && x['parent'] === 'dam');
  const rows = first(r, x => x.sex + x.own_diet, 10), nm = { HS: 'high sugar', LS: 'low sugar' }, sx = { F: 'female', M: 'male' };
  writeFileSync(join(OUT, 'field-flies.csv'), csv(['Fly', 'Sex', 'Diet', 'Age at death (days)'], rows.map((x, i) => ['F' + String(i + 1).padStart(2, '0'), sx[x.sex], nm[x.own_diet], x.age]))); }
/* people: NHANES adults with age and systolic pressure, every 40th such person of the 5,000-person sample, then the first 40 */
{ const r = read('nhanes-1999-2006-sample-5000.csv').filter(x => +x.RIDAGEYR >= 20 && x.MSYS && x.MSYS !== 'NA' && x.RIDAGEYR !== 'NA');
  const rows = r.filter((_, i) => i % 40 === 0).slice(0, 40);
  writeFileSync(join(OUT, 'field-people.csv'), csv(['Person', 'Age (years)', 'Sex', 'Systolic pressure (mmHg)'], rows.map(x => ['P' + x.SEQN, x.RIDAGEYR, x.female === '1' ? 'female' : 'male', String(+(+x.MSYS).toFixed(1))]))); }
/* sport: maximal voluntary contraction at the post time point (time 3), caffeine and placebo, one row per person and substance */
{ const r = read('sports/caffeine-nmes/Data_caffeine_Data.csv', ';').filter(x => x.Time === '3' && x.MVC);
  const rows = r.sort((a, b) => +a.Participant - +b.Participant || a.Substance.localeCompare(b.Substance));
  writeFileSync(join(OUT, 'field-sport.csv'), csv(['Participant', 'Substance', 'MVC'], rows.map(x => ['S' + String(x.Participant).padStart(2, '0'), x.Substance, x.MVC.replace(',', '.')]))); }
