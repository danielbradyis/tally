// Prompt 1 must be blind (Daniel, 12 November 2026): above the ignore line it names no test, no row label (row N,
// C32, C35, C38, C43), no model or method, no result, no p value and no power, and quotes no number from prompt 2's
// results (numbered 1, 2, ...), its conduct figures (L1, ...) or its power figures (P1, ...).
import { load } from './load.mjs';
const { C } = load();
// Every test name Tally knows, and the words that would give a test away.
export const BANNED = [...Object.values(C.TEST_NAMES), ...Object.values(C.NAMES), 't test', 't-test', 'ANOVA', 'ANCOVA', 'covariance', 'Welch', 'Student', 'Mann', 'Whitney', 'Wilcoxon', 'Kruskal', 'Fisher', 'chi-square', 'McNemar', 'Kaplan', 'log-rank', 'Cochran', 'Friedman', 'regression', 'one value per', 'decision table', 'coverage', 'C35', 'C38', 'additive model', 'no interaction', 'made-up effect as well', 'default of this tester'];
const lower = BANNED.map(b => b.toLowerCase());
// "C32" is looked for as a word: the generator's name, sfc32, holds the same letters.
export function blindProblems(text) { const t = text.split('==== IGNORE')[0].toLowerCase(); return lower.filter(b => t.includes(b)).concat(/\bc32\b/.test(t) ? ['C32'] : []); }
const WORDS = [...BANNED, 'p value', 'p-value', 'p below', 'power', 'simulat', 'significan', 'model', 'method', 'false-alarm', 'monte carlo', 'interval', 'tally\'s choice', 'tally chose', 'gives no test', 'can show a change', 'times in 10'].map(b => b.toLowerCase());
const head = t => t.split('==== IGNORE')[0];
const noData = t => t.replace(/<<< DATASET\n[\s\S]*?\n>>>/, '');
// The figures prompt 2 gives as results: every number with a decimal point and 3 or more significant digits, and every
// percentage, on its numbered lines. Integers and short numbers are left out: they are counts and sizes the study states.
export function figures(two) {
  const out = new Set();
  for (const line of two.split('\n')) {
    const m = /^(?:\d+|L\d+|P\d+)\. (.*)$/.exec(line); if (!m) continue;
    for (const x of m[1].matchAll(/(?<![\w.])-?\d+\.\d+(?:e-?\d+)?%?|(?<![\w.])\d+%/g)) {
      const v = x[0], digits = v.replace(/[^0-9]/g, '').replace(/^0+/, '');
      if (v.endsWith('%') || digits.length >= 3) out.add(v);
    }
  }
  return [...out];
}
export function leaks(one, two) {
  const h = head(one), t = h.toLowerCase(), found = WORDS.filter(w => t.includes(w));
  for (const re of [/\bc3[258]\b/i, /\bc43\b/i, /\brow \d+\b/i]) { const m = re.exec(h); if (m) found.push(m[0]); }
  const label = (/^Row: ([^(\n]+)/m.exec(two) || [])[1]; if (label && h.includes(label.trim())) found.push('row label ' + label.trim());
  // A figure prompt 2 also gives under THE DATASET is the trialist's own number (a spread, say), not a result.
  const prose = noData(h), given = noData(two.slice(two.lastIndexOf('THE DATASET (made up')));
  const at = f => new RegExp(`(?<![\\w.])${f.replace(/[.%+-]/g, '\\$&')}(?![\\w]|\\.\\d)`);
  for (const f of figures(two)) if (!at(f).test(given) && at(f).test(prose)) found.push('figure ' + f);
  return found;
}
