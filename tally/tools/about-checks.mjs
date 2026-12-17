// What the About section says Tally's answers were checked against. One line per test: add a pair to CHECKED to add a test.
// Names, tools, versions and case counts are read from engine/reference/cases/<row>.json at build time; nothing is typed by hand.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const CASES = join(dirname(fileURLToPath(import.meta.url)), '..', 'engine', 'reference', 'cases');
/* [test id, catalogue row]; the log version of Welch ANOVA (logwelchanova) has no outside case, so it is not listed */
export const CHECKED = [['welcht', '2.1'], ['welchanova', '3.1']];
export function aboutChecks(dir = CASES, list = CHECKED) {
  return list.map(([id, row]) => {
    const f = JSON.parse(readFileSync(join(dir, row + '.json'), 'utf8'));
    const per = new Map(); /* each tool and version with the number of cases that name it */
    for (const c of f.cases) for (const t of String((c.reference && c.reference.version) || '').split(', ').filter(Boolean)) per.set(t, (per.get(t) || 0) + 1);
    const tools = [...per].map(([tool, cases]) => ({ tool, cases }));
    if (!tools.length) throw new Error('about-checks: no reference version in cases/' + row + '.json');
    return { id, row, name: f.statistic.name, tools, cases: f.cases.length };
  });
}
