// Token audit: where a session's context went (Daniel, 3 Dec 2026:
// tally/docs/design/raw/2026-12-03-daniel-hiding-something-make-an-officer-police-where-my-tokens-go-session_01UZiJVALG4mbL1ZXM2x1WTC.txt).
// Plain Node, no AI, costs nothing. Reads the session's own transcript (one JSON line per message) and prints how many
// characters each kind of content added, and the largest single items. Tokens are estimated as characters / 4 (guess;
// the exact count is the session's context_usage). The app's own instructions and tool list are not in the transcript;
// they are the difference between context_usage and the total printed here.
// Run: node tally/tools/token-audit.mjs [path/to/session.jsonl]   (default: newest transcript of this checkout)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let file = process.argv[2];
if (!file) {
  const dir = '/root/.claude/projects/-home-user-Oscail';
  file = readdirSync(dir).filter(f => f.endsWith('.jsonl')).map(f => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}
const kinds = new Map(), big = [], names = new Map();
const add = (k, n, what) => { kinds.set(k, (kinds.get(k) || 0) + n); if (n > 2000) big.push([n, k, what.replace(/\s+/g, ' ').slice(0, 90)]); };
const text = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => x.text || (typeof x.content === 'string' ? x.content : JSON.stringify(x.content || ''))).join('') : JSON.stringify(c || '');
for (const line of readFileSync(file, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.isSidechain) continue;                         // helpers' own work: their tokens, not this context
  const m = e.message; if (!m || !m.content) continue;
  const parts = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
  for (const p of parts) {
    if (p.type === 'tool_use') { names.set(p.id, p.name); add('my tool calls (' + p.name + ')', JSON.stringify(p.input).length, JSON.stringify(p.input)); }
    else if (p.type === 'tool_result') { const t = text(p.content); add('tool results (' + (names.get(p.tool_use_id) || '?') + ')', t.length, t); }
    else if (p.type === 'text') add(m.role === 'assistant' ? 'my replies to Daniel' : 'Daniel, hooks and system notes', p.text.length, p.text);
    else if (p.type === 'thinking') add('my thinking', (p.thinking || '').length, p.thinking || '');
  }
}
const total = [...kinds.values()].reduce((a, b) => a + b, 0);
console.log(`Transcript: ${file}`);
console.log(`Total in the conversation: ${total} characters, about ${Math.round(total / 4)} tokens (guess, characters / 4)`);
for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(8)}  ${k}`);
console.log('Largest single items (characters, kind, start):');
for (const [n, k, w] of big.sort((a, b) => b[0] - a[0]).slice(0, 12)) console.log(`${String(n).padStart(8)}  ${k}: ${w}`);
