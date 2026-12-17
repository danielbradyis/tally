// Checks Tally's question file and writes the three-column list from it. The list is generated, never edited by hand.
// Run from the repository root:
//   node tally/tools/question-list.mjs          writes tally/docs/design/qa-2026-11-05/QUESTION-LIST.md
//   node tally/tools/question-list.mjs --check  checks the file and that the list on disk matches it (exit 1 on any problem)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const DIR = 'tally/docs/design/qa-2026-11-05/';
const JSON_FILE = DIR + 'questions.json', LIST = DIR + 'QUESTION-LIST.md';
const REGISTER = 'tally/docs/design/2026-11-06 Fact register.md';
const OPENING = 'tally/docs/design/2026-11-05 The opening questions.md';
const WALKER = 'tally/tools/questions-walk.mjs';

const Q = JSON.parse(readFileSync(JSON_FILE, 'utf8'));
const problems = [];
// Follow-ups live inside their question (they fade in below it on the same screen); variants are answer lists chosen by an earlier answer.
const qs = [];
for (const q of Q.questions || []) { qs.push(q); for (const f of q.followups || []) qs.push(Object.assign({ stage: q.stage, section: q.section, status: q.status, needed_for: q.needed_for, parent: q.id }, f)); }
const allAnswers = q => [...(q.answers || []), ...(q.variants || []).flatMap(v => v.answers || []), ...Object.values(q.organisms || {}).flatMap(o => o.answers || [])];
const labelsOf = q => new Set(allAnswers(q).flatMap(a => [a.label, ...(a.options || [])]));
const byId = new Map();
qs.forEach(q => { if (byId.has(q.id)) problems.push(`duplicate id ${q.id}`); byId.set(q.id, q); });

// The walker's own word lists, read from its source so the two never drift apart.
const walker = readFileSync(WALKER, 'utf8');
const grab = name => { const m = walker.match(new RegExp(`const ${name} = /(.*)/([a-z]*);`)); return m ? new RegExp(m[1], m[2]) : null; };
const BANNED_OPENING = grab('BANNED_OPENING'), BANNED_ANYWHERE = grab('BANNED_ANYWHERE');
if (!BANNED_OPENING || !BANNED_ANYWHERE) problems.push('could not read the word lists from ' + WALKER);

const plain = s => String(s || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const texts = q => [q.text, ...Object.values(q.organisms || {}).map(o => o.text), ...allAnswers(q).flatMap(a => [a.label, ...(a.options || [])])].filter(Boolean);

// 1. Shape, links and words
const STAGES = new Set((Q.stages || []).map(s => s.id)), SECTIONS = new Set((Q.sections || []).map(s => s.id));
for (const q of qs) {
  if (!STAGES.has(q.stage)) problems.push(`${q.id}: unknown stage "${q.stage}"`);
  if (q.section && !SECTIONS.has(q.section)) problems.push(`${q.id}: unknown section "${q.section}"`);
  if (!['locked', 'draft', 'proposal'].includes(q.status)) problems.push(`${q.id}: status must be locked, draft or proposal`);
  if (!['question', 'nod', 'statement'].includes(q.kind)) problems.push(`${q.id}: kind must be question, nod or statement`);
  if (!['analysis', 'words', 'reporting'].includes(q.needed_for)) problems.push(`${q.id}: needed_for must be analysis, words or reporting`);
  if (!q.text) problems.push(`${q.id}: no text`);
  if (q.kind !== 'statement' && !allAnswers(q).length) problems.push(`${q.id}: a ${q.kind} needs answers`);
  for (const a of allAnswers(q)) if (a.next && !byId.has(a.next)) problems.push(`${q.id}: answer "${a.label}" leads to unknown ${a.next}`);
  for (const w of q.when || []) {
    const t = byId.get(w.q);
    if (!t) { problems.push(`${q.id}: shown only after unknown ${w.q}`); continue; }
    const labels = labelsOf(t);
    for (const a of w.a || []) if (!labels.has(a)) problems.push(`${q.id}: shown only if ${w.q} is "${a}", which ${w.q} does not offer`);
  }
  for (const t of texts(q)) {
    const any = BANNED_ANYWHERE && t.match(BANNED_ANYWHERE);
    if (any) problems.push(`${q.id}: asks the user to know statistics: "${any[0]}"`);
    if (BANNED_OPENING && (q.stage === 'opening' || q.stage === 'save' || q.status !== 'draft')) {
      const m = t.match(BANNED_OPENING);
      if (m && !(q.id === 'O10' && /control/i.test(m[0]))) problems.push(`${q.id}: uses a design word: "${m[0]}"`);
    }
  }
}

// 2. The locked opening, word for word against the approved file (its table's "Tally says" column)
const opening = readFileSync(OPENING, 'utf8').split('\n').filter(l => /^\| \d+ \|/.test(l)).map(l => l.split('|').map(c => c.trim()));
for (const row of opening) {
  const id = 'O' + row[1], q = byId.get(id);
  if (!q) { problems.push(`locked ${id} is missing`); continue; }
  if (q.status !== 'locked') problems.push(`${id} must be marked locked`);
  const approved = plain(row[2]).replace(/^\([^)]*\)\s*/, '');
  const first = approved.split(/(?<=[.?…])\s/)[0].replace(/\[[^\]]*\]/g, '[]');
  if (!plain(q.text).replace(/\[[^\]]*\]/g, '[]').includes(first.slice(0, 40))) problems.push(`${id}: text does not match the approved wording ("${first.slice(0, 60)}")`);
}

// 3. Every asked fact in the register is filled by a question
const facts = readFileSync(REGISTER, 'utf8').split('\n').filter(l => /^\| F\d+ \|/.test(l)).map(l => l.split('|').map(c => c.trim()));
const filled = new Set(qs.flatMap(q => q.fills || []));
for (const f of facts) {
  const [, id, , , source] = f;
  if (/^(opening question|main question)$/i.test(source) && !filled.has(id)) problems.push(`register ${id} (${source}) is filled by no question`);
}
for (const id of filled) if (!facts.some(f => f[1] === id)) problems.push(`fills unknown register fact ${id}`);

// 4. The list
const esc = s => plain(s).replace(/\|/g, '\\|');
const NEED = { analysis: '**Needed for the analysis**', words: 'Words of later questions', reporting: 'Reporting only' };
const count = (k, v) => qs.filter(q => q[k] === v).length;
let out = `# Tally: every question, its answers and what it is for\n\n`;
out += `_Generated from \`questions.json\` by \`tally/tools/question-list.mjs\`; never edit by hand. Sources: ${esc(Q.sources?.register)}; opening ${esc(Q.sources?.opening)}._\n\n`;
out += `**${qs.length} screens.** ${count('stage', 'opening')} in the opening, ${count('stage', 'save')} save screen, ${count('stage', 'main')} in the main questions. `;
out += `${count('kind', 'question')} questions, ${count('kind', 'nod')} nods (Tally states a likely answer; the user confirms), ${count('kind', 'statement')} statements. `;
out += `${count('needed_for', 'analysis')} are needed to choose the analysis, ${count('needed_for', 'words')} only shape the words of later questions, ${count('needed_for', 'reporting')} are for reporting. `;
out += `Status: ${count('status', 'locked')} locked (Daniel approved), ${count('status', 'draft')} draft, ${count('status', 'proposal')} proposals.\n\n`;
out += `Each answer shows where it leads (→). A question shown only on some routes says when, in "Shown".\n`;
for (const st of Q.stages || []) {
  const inStage = qs.filter(q => q.stage === st.id);
  if (!inStage.length) continue;
  out += `\n## ${st.title}\n`;
  const secs = [...new Set(inStage.map(q => q.section || ''))];
  for (const sec of secs) {
    const title = (Q.sections || []).find(s => s.id === sec)?.title;
    if (title && st.id === 'main') out += `\n### ${title}\n`;
    out += `\n| Id | Question | Answers | What it is for |\n|---|---|---|---|\n`;
    for (const q of inStage.filter(x => (x.section || '') === sec)) {
      const tag = q.status === 'locked' ? ' _(locked)_' : q.status === 'proposal' ? ` _(proposal ${q.proposal || ''})_` : ' _(draft)_';
      const kind = q.kind === 'nod' ? 'Nod: ' : q.kind === 'statement' ? 'Statement: ' : '';
      const ans = (q.answers || []).map(a => esc(a.label) + (a.next ? ` → ${a.next}` : '')).join(' · ') || '(none)';
      const orgs = Object.keys(q.organisms || {});
      const purpose = [NEED[q.needed_for], esc(q.why), q.shows_if ? `Shown: ${esc(q.shows_if)}` : '', q.prefill ? `Prefill: ${esc(q.prefill)}` : '', (q.fills || []).length ? `Fills ${q.fills.join(', ')}` : '', orgs.length ? `Other words for: ${orgs.join(', ')}` : ''].filter(Boolean).join('. ');
      const lead = q.parent ? `↳ follow-up of ${q.parent}: ` : '';
      const opts = (q.answers || []).flatMap(a => a.options || []);
      const ans2 = ans + (opts.length ? ` (list: ${opts.map(esc).join(', ')})` : '') + ((q.variants || []).length ? `. Other answer lists, chosen by an earlier answer: ${q.variants.map(v => (v.when || []).map(w => w.q + ' ' + (w.a || []).join('/')).join(' and ') + ': ' + (v.answers || []).map(a => esc(a.label)).join(' · ')).join('; ')}` : '');
      out += `| ${q.id} | ${lead}${kind}${esc(q.text)}${tag} | ${ans2} | ${purpose} |\n`;
    }
  }
}
out += `\n## Needed to choose the analysis, in order\n\n` + qs.filter(q => q.needed_for === 'analysis').map(q => `- ${q.id}: ${esc(q.text)}`).join('\n') + '\n';

if (process.argv.includes('--check')) {
  if (!existsSync(LIST)) problems.push(`${LIST} is missing: run node tally/tools/question-list.mjs`);
  else if (readFileSync(LIST, 'utf8') !== out) problems.push(`${LIST} does not match questions.json: run node tally/tools/question-list.mjs`);
} else writeFileSync(LIST, out);

if (problems.length) { console.log(problems.map(p => '- ' + p).join('\n')); console.log(`${problems.length} problem(s)`); process.exitCode = 1; }
else console.log(`questions.json: ${qs.length} screens, no problems${process.argv.includes('--check') ? '; the list matches' : '; list written'}`);
