// walk33-check.mjs: the harness verdict for job walk-33 (brief: tally/docs/jobs/walk-33/BRIEF.md).
// The agent's PASS never counts on its own: a test passes only if every step the agent marks PASS has its evidence
// files present, and every number copied from the page agrees with the engine's number to the digits shown.
//   node walk33-check.mjs <folder holding results.json and the evidence files>   (writes check.json and CHECK.md there)
// results.json: [{ id, family, answers, lastStep, message, steps: { result, sentence, table, figure, details, report, a4, word }
//   (each "PASS" | "FAIL" | "BLOCKED"), evidence: { <step>: [file names] }, pageText: { <step>: "copied text" },
//   numbers: [{ name, page: "text as shown", engine: number }], waits: "reason" (only for a test marked as waiting) }]
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || '.');
const rows = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
const STEPS = ['result', 'sentence', 'table', 'figure', 'details', 'report', 'a4', 'word'];
const exists = f => { try { return fs.statSync(path.join(dir, f)).size > 0; } catch { return false; } };

// a number as shown on the page agrees with the engine's if it equals the engine value rounded to the digits shown
function agrees(shown, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, why: 'no engine number' };
  const s = String(shown).replace(/−/g, '-').replace(/,/g, '').trim();
  if (/[<>]/.test(s)) {                                   // "P < 0.001": the bound must hold
    const b = parseFloat(s.replace(/[^0-9.eE-]/g, ''));
    return { ok: s.includes('<') ? value < b : value > b, why: 'bound' };
  }
  const m = s.match(/^-?\d+(\.\d+)?$/);
  if (!m) return { ok: false, why: `not a plain number: "${shown}"` };
  const dp = m[1] ? m[1].length - 1 : 0;
  const tol = 0.5 * 10 ** -dp * (1 + 1e-9);
  return { ok: Math.abs(parseFloat(s) - value) <= tol, why: `${s} vs ${value}` };
}

const out = rows.map(r => {
  const v = { id: r.id, family: r.family, agent: r.steps || {}, steps: {}, problems: [] };
  const dflt = Object.values(r.steps || {}).includes('BLOCKED') ? 'BLOCKED' : 'FAIL';   // steps after a block are blocked too
  for (const st of STEPS) {
    const a = (r.steps || {})[st] || dflt;
    if (a !== 'PASS') { v.steps[st] = a; continue; }
    const files = (r.evidence || {})[st] || [];
    const text = (r.pageText || {})[st] || '';
    if (!files.length || !files.every(exists) || !text.trim()) { v.steps[st] = 'FAIL'; v.problems.push(`${st}: PASS without evidence (files ${files.join(', ') || 'none'}, text ${text.trim() ? 'present' : 'missing'})`); }
    else v.steps[st] = 'PASS';
  }
  const nums = r.numbers || [];
  if (v.steps.result === 'PASS' && !nums.length) { v.steps.result = 'FAIL'; v.problems.push('result: no page numbers compared with the engine'); }
  for (const n of nums) {
    const a = agrees(n.page, n.engine);
    if (!a.ok) { v.steps.result = 'FAIL'; v.problems.push(`number ${n.name}: page ${n.page}, engine ${n.engine} (${a.why})`); }
  }
  v.verdict = STEPS.every(s => v.steps[s] === 'PASS') ? 'PASS' : STEPS.some(s => v.steps[s] === 'BLOCKED') && !STEPS.some(s => v.steps[s] === 'FAIL') ? 'BLOCKED' : 'FAIL';
  /* a test marked as waiting (walk-tests.mjs row "waits"): counted apart, with its reason; its own verdict (FAIL, BLOCKED or PASS) kept in
     "underlying" and printed in the summary; if it passes after all, it says so */
  if (r.waits) { v.waits = r.waits; v.underlying = v.verdict; v.verdict = v.verdict === 'PASS' ? 'PASS (marked waiting: remove the mark)' : 'WAITING'; }
  v.message = r.message || '';
  v.lastStep = r.lastStep || '';
  return v;
});

fs.writeFileSync(path.join(dir, 'check.json'), JSON.stringify(out, null, 1));
const md = ['| id | family | ' + STEPS.join(' | ') + ' | verdict | problems or message |', '|' + '---|'.repeat(STEPS.length + 4)];
for (const v of out) md.push(`| ${v.id} | ${v.family} | ${STEPS.map(s => v.steps[s]).join(' | ')} | ${v.verdict} | ${[...v.problems, v.message].filter(Boolean).join('; ').replace(/\|/g, '/')} |`);
const tot = k => out.filter(v => v.verdict === k).length, waiting = out.filter(v => v.waits), runnable = out.length - waiting.length;
md.push('', `PASS ${tot('PASS')}, FAIL ${tot('FAIL')}, BLOCKED ${tot('BLOCKED')} of ${runnable}${waiting.length ? ' runnable' : ''}.`
  + (waiting.length ? ` Waiting ${waiting.length}: ${waiting.map(v => `${v.id} (${v.verdict}, walk ${v.underlying}${v.lastStep ? ' at ' + v.lastStep : ''}; ${v.waits})`).join('; ')}.` : ''));
fs.writeFileSync(path.join(dir, 'CHECK.md'), md.join('\n') + '\n');
console.log(md.at(-1));
