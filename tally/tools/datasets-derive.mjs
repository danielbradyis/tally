// Derives the small, consistent files Tally's tests and lessons use from the data sets recorded in docs/reference/datasets.md.
// Every derived file names its source here. Run from tally/: node tools/datasets-derive.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../test-samples/datasets/', import.meta.url);
const read = f => { const t = readFileSync(new URL(f, dir), 'utf8').trim().split('\n'); const h = t[0].split(','); return { h, rows: t.slice(1).map(l => l.split(',')) }; };
const write = (f, h, rows) => writeFileSync(new URL(f, dir), [h.join(','), ...rows.map(r => r.join(','))].join('\n') + '\n');

// 1. NHANES: 5,000 people drawn with a fixed seed from nhanes-1999-2006.csv (41,474), so trials stay small and the same every time.
{ const { h, rows } = read('nhanes-1999-2006.csv'); let x = 20261104; const rnd = () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const picked = rows.map((r, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).slice(0, 5000).map(p => p[1]).sort((a, b) => a - b).map(i => rows[i]);
  write('nhanes-1999-2006-sample-5000.csv', h, picked); console.log('nhanes sample', picked.length); }

// 2. Mice, strain survey Shockley1: one row per mouse with its diet as a column, from the wide file (chow columns, then the same measures with _fat for the high-fat diet).
{ const { h, rows } = read('mice-strain-diet-blood-chemistry.csv'); const measures = ['BW', 'BUN', 'CA', 'GLDH', 'GLU', 'CHOL', 'HDL', 'NEFA', 'TG', 'T4'];
  const names = { BW: 'body_weight_g', BUN: 'urea_nitrogen_mg_dl', CA: 'calcium_mg_dl', GLDH: 'gldh_u_l', GLU: 'glucose_mg_dl', CHOL: 'cholesterol_mg_dl', HDL: 'hdl_mg_dl', NEFA: 'free_fatty_acids_meq_l', TG: 'triglycerides_mg_dl', T4: 'thyroxine_ug_dl' };
  const out = []; rows.forEach(r => { const g = k => r[h.indexOf(k)]; const chow = measures.some(m => g(m) !== ''), fat = measures.some(m => g(m + '_fat') !== '');
    if (chow) out.push([g('strain'), g('sex') === 'f' ? 'female' : 'male', 'chow', g('animal_id'), ...measures.map(m => g(m))]);
    if (fat) out.push([g('strain'), g('sex') === 'f' ? 'female' : 'male', 'high fat', g('animal_id'), ...measures.map(m => g(m + '_fat'))]); });
  write('mice-strain-diet-long.csv', ['strain', 'sex', 'diet', 'mouse', ...measures.map(m => names[m])], out); console.log('mice long', out.length); }
