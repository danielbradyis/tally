// icluster as a datasheet (job allow-for, 6 Dec 2026): the R reference case daily_20vials of engine/results/test/refs-icluster.json (198 flies in
// 20 vials, line wt or mut, food std or yeast), never invented. A fly still alive at the end has "Found dead" empty with the reason
// "Still alive at the end" (blank reason alive_at_end). MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const T = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'results', 'test');
export const IC = JSON.parse(fs.readFileSync(path.join(T, 'refs-icluster.json'), 'utf8')).cases[0];
export const RR = JSON.parse(fs.readFileSync(path.join(T, 'refs-icluster-cr2-r.json'), 'utf8')).cases[0];
export function icCase() {
  const d = IC.data, n = d.lastAlive.length, ids = Array.from({ length: n }, (_, i) => 'F' + String(i + 1).padStart(3, '0'));
  const blanks = d.foundDead.map((v, row) => (v === null ? { row, why: 'alive_at_end', text: '' } : null)).filter(Boolean);
  return { id: 'icluster', order: ['std', 'yeast'],
    cols: [{ name: 'Fly', cells: ids }, { name: 'Vial', cells: d.cluster.slice() }, { name: 'Food', cells: d.treatment.slice() }, { name: 'Line', cells: d.within.slice() },
      { name: 'Last seen alive (days)', cells: d.lastAlive.map(String) }, { name: 'Found dead (days)', cells: d.foundDead.map(v => (v === null ? '' : String(v))) }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'given' }, { role: 'seenalive', unit: 'days' }, { role: 'founddead', unit: 'days', blanks }],
    sheet: { layout: 'long', differs: 'given', together: true }, choice: { factors: 'two', cluster: true, controls: 1 } };
}
