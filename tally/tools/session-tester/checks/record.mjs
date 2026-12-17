// Adds one row to checks/log.md from the outside AI's two replies, so nothing is typed by hand (plan step 8).
// Run from tally/:
//   node tools/session-tester/checks/record.mjs <tally-CODE-prompt2.txt> <reply1.txt> <reply2.txt> --ai "<name version>" [--action "..."] [--log file]
// The replies are untrusted text: only the fixed fields are read, each cut to 200 characters, with | and line breaks removed.
import { readFileSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const ai = opt('ai'), action = opt('action') || '', log = resolve(opt('log') || resolve(import.meta.dirname, 'log.md'));
const [p2, r1, r2] = args;
if (!p2 || !r1 || !r2 || !ai) { console.error('Usage: record.mjs <tally-CODE-prompt2.txt> <reply1.txt> <reply2.txt> --ai "<name version>" [--action "..."]'); process.exit(2); }
const rd = f => readFileSync(f, 'utf8').replace(/\r/g, '');
const cell = s => String(s == null ? '' : s).replace(/[|\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
const field = (t, name) => { const m = t.match(new RegExp('^\\s*\\**' + name + '\\**\\s*:\\s*(.*)$', 'mi')); return m ? m[1] : ''; };
const prompt = rd(p2), one = rd(r1), two = rd(r2);
const code = (prompt.match(/Participant ([A-Za-z0-9_-]+)/) || [])[1] || '';
const pack = (prompt.match(/^Kind of study: (.*)$/m) || [])[1] || '';
const row = (prompt.match(/^Row: (.*?) \("row N"/m) || [])[1] || '';
const test = (prompt.match(/^Test: (.*)$/m) || [])[1] || '';
const numbered = [...two.matchAll(/^\s*(\d+)\.\s*(agree|disagree)\b/gmi)];
const agreeN = numbered.filter(m => /^agree$/i.test(m[2])).length;
const choice = field(two, 'Choice');
const line = [new Date().toISOString().slice(0, 10), code, pack, `${row}: ${test}`, ai, field(one, 'Test'), /^\s*agree\b/i.test(choice) ? 'yes' : /^\s*disagree\b/i.test(choice) ? 'no' : '?',
  `${agreeN} of ${numbered.length} agree; ${field(two, 'Largest difference found')}${field(two, 'Power') ? '; power: ' + field(two, 'Power') : ''}`, field(two, 'Verdict'), action].map(cell);
appendFileSync(log, '| ' + line.join(' | ') + ' |\n');
console.log('added:', line.join(' | '));
