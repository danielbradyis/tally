import { SPECS } from './specs.mjs';
import { runSpec } from './lib.mjs';
import fs from 'node:fs';
const out = '/tmp/claude-0/-home-user-Oscail/ff3aa4f3-4872-5fa4-bde6-51426f34015a/scratchpad/one-pagers/';
for (const id of process.argv.slice(2)) {
  const s = SPECS[id]; const r = await runSpec(s.spec);
  console.log('==', id, r.ok, r.reason || '', r.figure && (r.figure.ok ? 'fig ok' : 'fig: ' + r.figure.reason));
  if (r.ok) { console.log(r.text.split('\n').slice(4, 14).join('\n')); if (r.figure.ok) fs.writeFileSync(out + id + '.svg', r.figure.svg); }
}
