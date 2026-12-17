// Helpers for the page checks of the list of tests (job browse-all-tests, 1 Dec 2026): a datasheet opened through the file
// input as a user opens one, labelled and given a plan as the question flow leaves them, then the Result page.
// Not a test file itself. MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
export const { chromium } = createRequire(import.meta.url)('playwright');

/* two groups of plants, five each (long sheet: Plant, Group, Height (cm)) */
const PLANTS = [['Control', [10.1, 11.2, 9.8, 10.9, 10.4]], ['Fertiliser', [12.5, 13.1, 12.2, 13.8, 12.9]]];
const longCsv = (name, unit, groups) => { let n = 0; return ['Plant,Group,' + name + ' (' + unit + ')'].concat(groups.flatMap(([g, vs]) => vs.map(v => 'P' + (++n) + ',' + g + ',' + v))).join('\n') + '\n'; };
/* larvae in cages: two diets, four cages each, three larvae in a cage (the cage is the unit: one value for each cage) */
const CAGES = ['Chow', 'High-fat'].flatMap((d, i) => [0, 1, 2, 3].flatMap(c => [0, 1, 2].map(l => ['L' + i + c + l, 'C' + (i * 4 + c + 1), d, (3 + i * 0.9 + c * 0.1 + l * 0.05 + ((c * 7 + l * 3) % 5) * 0.04).toFixed(2)])));
export const SHEETS = {
  plants: { csv: longCsv('Height', 'cm', PLANTS), groups: PLANTS.map(g => g[0]), unit: 'cm', measureCol: 2,
    labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false } }, subject: ['plant', 'plants'] },
  /* before and after: one row for each plant, one column for each condition (a wide sheet, paired) */
  paired: { csv: 'Plant,Before,After\n' + [[10.1, 11.4], [11.2, 12.0], [9.8, 11.1], [10.9, 11.5], [10.4, 12.2], [9.9, 10.8]].map((r, i) => 'P' + (i + 1) + ',' + r.join(',')).join('\n') + '\n', groups: ['Before', 'After'], unit: 'cm',
    labels: { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true, together: false } }, subject: ['plant', 'plants'] },
  nested: { csv: 'Larva,Cage,Diet,Weight (g)\n' + CAGES.map(r => r.join(',')).join('\n') + '\n', groups: ['Chow', 'High-fat'], unit: 'g', measureCol: 3, subject: ['larva', 'larvae'],
    labels: { cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } } },
  /* three groups of plants, five each */
  three: { csv: longCsv('Height', 'cm', [...PLANTS, ['Both', [13.5, 14.2, 13.9, 14.8, 14.1]]]), groups: ['Control', 'Fertiliser', 'Both'], unit: 'cm', measureCol: 2,
    labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false } }, subject: ['plant', 'plants'] },
};

/* a page on the Result page of a project holding the sheet. choice: what the question flow's chooser left in the plan
   (a.flow.choice); null for no test planned (the flow is there, the choice is not). */
export async function openResult(browser, sheet, choice, { width = 1366, height = 900, dark = false, groups = null } = {}) {
  const p = await browser.newPage({ viewport: { width, height } }), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  p.errors = errors;
  await (await dashFirst(p)).goto(PAGE);
  if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await p.setInputFiles('#fileIn', { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from(sheet.csv) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  /* an opened sheet first asks which row holds the column names (PR 1208): the first row does */
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(([s, c, g]) => {
    const t = TallyApp.table(); t.meta.labels = s.labels; if (s.unit && s.measureCol !== undefined) t.meta.cols[s.measureCol].unit = s.unit; TallyApp.changed();
    const a = TallyProjects.project().plan.answers; a.groups = g || s.groups; a.measure = ''; a.subject = s.subject[0]; a.subjects = s.subject[1];
    a.flow = { rows: c ? [['Test', c.id]] : [], choice: c ? Object.assign({ name: TrialChoice.TEST_NAMES[c.id], factors: 'one', k: s.groups.length }, c) : { id: '', name: '', k: s.groups.length, factors: 'one' } };
    TallyProjects.save(); TallyApp.show('result');
  }, [sheet, choice, groups]);
  return p;
}
export const text = (p, sel = '#result') => p.evaluate(s => document.querySelector(s).innerText, sel);
