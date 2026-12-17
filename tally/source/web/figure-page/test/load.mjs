// Loads stats.js, the figures module and the figure page's plain files into one context (no screen).
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const web = path.join(here, '..');
import { FIGURES } from '../parts.mjs';
const OWN = ['silkworm.js', 'graph-table.js', 'xy.js', 'page-model.js', 'looks.js'];   // graph-table.js and xy.js: job figure-fix, 5 Dec 2026 (the new defaults are drawn here too)
export function load(opts) {
  const ctx = {};
  vm.createContext(ctx);
  const run = p => vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: path.basename(p) });
  run(path.join(web, 'stats.js'));
  run(path.join(web, 'i18n.js'));
  run(path.join(web, 'species.js'));   // species names in legends (polish, 5 Dec 2026)
  for (const f of FIGURES) run(path.join(web, 'figures', f));
  ctx.TallyFigures.make.preset = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  if (opts && opts.families) for (const f of ['registry.js', 'paired.js', 'repeated.js', 'crossover.js']) run(path.join(web, 'families', f));   // the Result page's own looks (sweep, 7 Dec 2026)
  for (const f of OWN) run(path.join(here, f));
  return { F: ctx.TallyFigures, P: ctx.TallyFigurePage, S: ctx.TALLY_SILKWORM, T: ctx.TALLY_T, ctx };
}
